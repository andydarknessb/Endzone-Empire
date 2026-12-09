const pool = require('../modules/pool');
const { leagueWrite } = require('../modules/leagueWrite');
const { assertFantasyLeagueRow } = require('./leagueType');
const { requireMember } = require('./leagueMembership.service');
const { logTransaction, notify } = require('./activity.service');
const { fantasySeasonLiveWhereSql } = require('./leaguePhase');
const { normalizeNflTeam } = require('./nflTeam');
// Module object, not destructured: the seam tests mock benchAcquiredPlayer.
const lineupService = require('./lineup.service');
// The Availability module answers "is he on waivers" for the roster gate and both
// claim checks; it sits below this module, so no circular require (#944).
const { availabilityFor, STATE, HOLD, CLEAR_TIME_SQL } = require('./availability.service');
const { assertRosterWriteAllowed, isLeagueFrozen, ROSTER_GATE } = require('./rosterGate.service');
const { rosterFit } = require('./rosterFit.service');
const { loadIdentityIdsFor, rosteredTwinId } = require('./playerIdentity.service');
// The one writer of a single-player Roster move (#2535).
const rosterMove = require('./rosterMove.service');

class WaiverError extends Error {
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    if (code) this.code = code;
  }
}

/**
 * Pure: the ONE ordering of due pending claims for a whole league, best first
 * (ADR 0048). Processing walks this list front to back; there is no second
 * ordering.
 * - 'faab': highest bid first, then the keys below.
 * - Waiver priority (lower = better). The order itself is reset to reverse
 *   standings on every week finalize (season.service resetWaiverPriorities); a
 *   winner's move to the back lasts only until that reset.
 * - the claiming team's Claim order (lower = earlier), which ranks a manager's
 *   claims against each other only: it sits below Waiver priority, so it never
 *   lifts a claim over another team's.
 * - created_at, then id.
 * claims: [{ id, team_id, bid, claim_order, created_at }]
 * priorities: Map(team_id -> waiver_priority)
 */
function orderClaims(claims, priorities, waiverType) {
  const byPriority = (a, b) =>
    (priorities.get(a.team_id) || 999) - (priorities.get(b.team_id) || 999) ||
    (a.claim_order || 0) - (b.claim_order || 0) ||
    new Date(a.created_at) - new Date(b.created_at) ||
    a.id - b.id;
  const sorted = [...claims];
  if (waiverType === 'faab') {
    sorted.sort((a, b) => (b.bid || 0) - (a.bid || 0) || byPriority(a, b));
  } else {
    sorted.sort(byPriority);
  }
  return sorted;
}

/**
 * When a player leaves a roster he goes on waivers for the league's waiver
 * period. Runs inside the caller's transaction. `droppedByTeamId` (when the
 * waiver hold originates from a roster drop rather than a waiver-claim swap)
 * records which team can undo it — see `undoDrop` in draft.service.js.
 *
 * `interruptedSlot` / `interruptedIrAttested` record what the drop
 * interrupted: the slot and attestation the player held in the current week
 * at the moment he was dropped (#197). The undo replays that record rather
 * than reading a leftover lineup row, because the drop deletes the row. The
 * hold is the right home for it: it already names the dropping team, it
 * already gates undo, and its `created_at` is the instant the two-minute undo
 * window is measured from (#2546) - the latest drop's write, see ON CONFLICT.
 *
 * `availableAt` (#1375, ADR 0043) is an absolute-instant override for a
 * caller that already knows the clear time itself - the kickoff hold job,
 * whose clear is the week's last kickoff plus the waiver period, an instant
 * with no fixed relationship to "now". Left null (every existing caller),
 * the clear is `waiverPeriodHours` from now, exactly as before.
 *
 * ON CONFLICT, the clear time moves only upward: `GREATEST` keeps whichever
 * of the existing row and this write clears later, both directions (#1375
 * ADR 0043 - a drop's own clear can be later than a kickoff hold's week
 * clear, or the reverse). A drop also rewrites the row's dropping team,
 * `created_at` and interrupted stash (#3260): the Player's latest drop is the
 * one that can undo it, so a re-drop by another Team names that Team and
 * starts the undo window again. The two hold placements that are not drops
 * set `keepExistingDrop` - the kickoff tick and a claim's hold (submitClaim) -
 * so a hold they find keeps the team, clock and stash its first write set,
 * and their null dropping team can never blank a real drop's record.
 *
 * One statement text serves one player and a whole league's pool
 * (`placeOnWaiversForPlayers`, #2602): the player list is an array either
 * way, so the conflict rule above is written once and cannot drift between
 * the two forms.
 *
 * `created_at` is written explicitly as `clock_timestamp()`, not left to its
 * column default: the default is `now()`, which is the TRANSACTION's start, and
 * a drop that waited on the league lock before inserting would then carry a
 * first write older than the write itself. The two-minute undo window is
 * measured from this column (#2546), so it must be the instant of the write.
 */
const PLACE_ON_WAIVERS_SQL = `
  INSERT INTO "waiver_players" ("league_id", "player_id", "available_at", "dropped_by_team_id",
                                "interrupted_slot", "interrupted_ir_attested", "created_at")
  SELECT $1::int, "held"."player_id",
         COALESCE($3::timestamptz, now() + make_interval(hours => $4::int)),
         $5::int, $6::text, $7::boolean, clock_timestamp()
  FROM unnest($2::int[]) AS "held"("player_id")
  ON CONFLICT ("league_id", "player_id")
  DO UPDATE SET "available_at" = GREATEST("waiver_players"."available_at", EXCLUDED."available_at"),
                "dropped_by_team_id" = CASE WHEN $8::boolean THEN "waiver_players"."dropped_by_team_id" ELSE EXCLUDED."dropped_by_team_id" END,
                "created_at" = CASE WHEN $8::boolean THEN "waiver_players"."created_at" ELSE EXCLUDED."created_at" END,
                "interrupted_slot" = CASE WHEN $8::boolean THEN "waiver_players"."interrupted_slot" ELSE EXCLUDED."interrupted_slot" END,
                "interrupted_ir_attested" = CASE WHEN $8::boolean THEN "waiver_players"."interrupted_ir_attested" ELSE EXCLUDED."interrupted_ir_attested" END,
                "updated_at" = now()`;

// Expired holds are taken in player_id order, the order PLACE_ON_WAIVERS_SQL
// inserts in, so the two statements lock the same rows in the same order (#3260).
const DELETE_EXPIRED_HOLDS_SQL = `DELETE FROM "waiver_players" WHERE "id" IN (
  SELECT "id" FROM "waiver_players"
  WHERE "league_id" = $1 AND "available_at" <= now()
  ORDER BY "player_id" FOR UPDATE)`;

/**
 * The array form of a hold: one statement for the whole list. The kickoff
 * tick uses it for a league's kicked-off pool (~900 players at a Sunday
 * early window) so it issues one round trip instead of one per player.
 * Returns how many rows were asked for, not how many changed.
 */
async function placeOnWaiversForPlayers(client, {
  leagueId,
  playerIds,
  waiverPeriodHours,
  availableAt = null,
  droppedByTeamId = null,
  interruptedSlot = null,
  interruptedIrAttested = false,
  keepExistingDrop = false,
}) {
  if (playerIds.length === 0) return 0;
  // A repeated id would abort the one statement ("ON CONFLICT DO UPDATE
  // cannot affect row a second time"), which the per-player loop never did:
  // one write per distinct player is the behaviour both forms keep (#2606).
  // Sorted so the rows lock in the order DELETE_EXPIRED_HOLDS_SQL takes them (#3260).
  const ids = [...new Set(playerIds)].sort((a, b) => a - b);
  await client.query(PLACE_ON_WAIVERS_SQL, [
    leagueId, ids, availableAt, waiverPeriodHours,
    droppedByTeamId, interruptedSlot, interruptedIrAttested, keepExistingDrop,
  ]);
  return ids.length;
}

async function placeOnWaivers(client, { playerId, ...hold }) {
  await placeOnWaiversForPlayers(client, { ...hold, playerIds: [playerId] });
}

/**
 * `placeOnWaivers` for an undoable drop: names the team that may undo it, and
 * records what the drop interrupted on the hold.
 *
 * The interrupted stash is not read here. It comes from the roster move module
 * (#2535), which reads his current-week row BEFORE it removes the entries and
 * hands the record back as `stash` - the one place that ordering has to be
 * right, so it is written once there rather than repeated at each drop site.
 *
 * **Two callers, and a third that must not become one.** `draft.service`'s
 * manager drop and `commissioner.service`'s forced drop are both undoable
 * and both belong here. The waiver-claim drop in `processWaivers` below is
 * not: a claim's drop leaves no undo to offer, so it records no interrupted
 * stash and names no dropping team, and it calls `placeOnWaivers` directly.
 * That is a deliberate difference, not an oversight - hence the name.
 */
async function placeOnWaiversUndoable(client, { league, teamId, playerId, stash }) {
  await placeOnWaivers(client, {
    leagueId: league.id,
    playerId,
    waiverPeriodHours: league.waiver_period_hours,
    droppedByTeamId: teamId,
    interruptedSlot: stash ? stash.slot : null,
    interruptedIrAttested: stash ? stash.irAttested : false,
  });
}

/**
 * The Availability answer when a claim may name this Player: the `waivers` state,
 * every hold included, the kickoff hold too, so a Player the list labels waivers
 * can be claimed (a Free agent is added, never claimed). Null otherwise.
 */
async function onWaivers(client, { league, teamId, playerId }) {
  // The identity set, on the same client: a hold on a twin's id is this Player's hold (#3255).
  const ids = (await loadIdentityIdsFor([playerId], client)).get(playerId);
  const answer = (await availabilityFor(client, {
    league,
    teamId,
    players: [{ id: playerId, ids }],
  })).get(playerId);
  return answer.state === STATE.WAIVERS ? answer : null;
}

/**
 * The single player a manager selected from Player Browser to claim. This is
 * intentionally a targeted read rather than a second waiver list: a blanket
 * waiver window applies to every unrostered player and must not turn the
 * Waiver Wire into the entire player catalog.
 */
async function claimTarget({ leagueId, userId, playerId }) {
  const leagueResult = await pool.query(`SELECT * FROM "leagues" WHERE "id" = $1`, [leagueId]);
  const league = leagueResult.rows[0];
  if (!league) throw new WaiverError(404, 'league not found');
  assertFantasyLeagueRow(league);
  // An entry gate: tells the manager before he fills in a claim. The actual
  // award still runs the write-time gate below, in submitClaim/processWaivers;
  // this delegates to the gate's own fail-closed freeze read (#966) so the
  // two cannot drift on what the column means.
  if (isLeagueFrozen(league)) {
    throw new WaiverError(409, 'transactions are locked by the commissioner');
  }

  const team = await requireMember(pool, { leagueId, userId });
  if (team.locked) throw new WaiverError(409, 'your team is locked by the commissioner');

  const playerResult = await pool.query(
    `SELECT "id", "name", "position", "nfl_team" FROM "players" WHERE "id" = $1`,
    [playerId]
  );
  const player = playerResult.rows[0];
  if (!player) throw new WaiverError(404, 'player not found');

  const rostered = await pool.query(
    `SELECT 1 FROM "team_players" WHERE "league_id" = $1 AND "player_id" = $2`,
    [leagueId, playerId]
  );
  if (rostered.rows[0]) throw new WaiverError(409, 'player is already rostered in this league');
  if (!(await onWaivers(pool, { league, teamId: team.id, playerId }))) {
    throw new WaiverError(409, 'player is not on waivers');
  }
  return player;
}

/** Submit a waiver claim (optionally dropping a player, optionally a FAAB bid). */
async function submitClaim({ leagueId, userId, playerId, dropPlayerId, bid = 0 }) {
  // leagueWrite owns connect/BEGIN/the League lock/COMMIT-or-guarded-ROLLBACK
  // (ADR 0033, 0070). Every refusal throws a WaiverError inside work,
  // which the wrapper rolls back and rethrows untouched, so there is no
  // catch-side mapping to move outward.
  return leagueWrite(
    { leagueId, label: 'waiver-claim' },
    async ({ client, league }) => {
    // The League write locks the row first, which serialises max(claim_order)+1
    // per league and matches processWaivers' lock order (league row first, team
    // rows after). Not the team row alone: processWaivers holds the league row then
    // updates team rows, so a team-first lock would invert the order. No advisory lock (#839).
    if (!league) throw new WaiverError(404, 'league not found');
    assertFantasyLeagueRow(league); // no waivers in a pick'em-only league
    // An entry gate (#966): the award itself runs through processWaivers's
    // own write-time gate; this delegates to the gate's fail-closed freeze
    // read so the two cannot drift on what the column means.
    if (isLeagueFrozen(league)) {
      throw new WaiverError(409, 'transactions are locked by the commissioner');
    }

    const team = await requireMember(client, { leagueId, userId });
    if (league.draft_status !== 'complete') throw new WaiverError(409, 'the draft is not complete');
    if (team.locked) throw new WaiverError(409, 'your team is locked by the commissioner');

    if (league.waiver_type === 'faab') {
      if (!Number.isInteger(bid) || bid < 0) throw new WaiverError(400, 'bid must be a non-negative integer');
      if (bid > team.faab_remaining) {
        throw new WaiverError(409, `bid exceeds your remaining FAAB budget (${team.faab_remaining})`);
      }
    }

    const rostered = await client.query(
      `SELECT 1 FROM "team_players" WHERE "league_id" = $1 AND "player_id" = $2`,
      [leagueId, playerId]
    );
    if (rostered.rows[0]) throw new WaiverError(409, 'player is already rostered in this league');
    const answer = await onWaivers(client, { league, teamId: team.id, playerId });
    if (!answer) throw new WaiverError(409, 'player is not on waivers');

    if (dropPlayerId) {
      const onMyTeam = await client.query(
        `SELECT 1 FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`,
        [team.id, dropPlayerId]
      );
      if (!onMyTeam.rows[0]) throw new WaiverError(404, 'drop player is not on your roster');
    }

    // Submit and processing ask the same fit question, so a manager hears "choose a drop" now.
    const overflow = await rosterFit(client, {
      league, teamId: team.id, adds: [playerId], drops: dropPlayerId ? [dropPlayerId] : [],
    });
    if (overflow) throw new WaiverError(409, `${overflow}; choose a player to drop`);

    const dupe = await client.query(
      `SELECT 1 FROM "waiver_claims"
       WHERE "team_id" = $1 AND "player_id" = $2 AND "status" = 'pending'`,
      [team.id, playerId]
    );
    if (dupe.rows[0]) throw new WaiverError(409, 'you already have a pending claim on this player');

    // Besides the kickoff tick, only this write places the row, so a claim made after
    // kickoff would be due now at processing. Write the row the tick would: the week clear.
    // A waiver row held by a twin (#3255) is the same case: the claimed id has no row of
    // its own, so the claim would be due now too. Its clear time is the one the label shows.
    if ((answer.holds.includes(HOLD.KICKOFF) || answer.holds.includes(HOLD.WAIVER_ROW)) && answer.clearAt) {
      // A hold placement, not a drop: it keeps the dropping Team and undo clock already on the row (#3260).
      await placeOnWaiversForPlayers(client, {
        leagueId, playerIds: [playerId], waiverPeriodHours: league.waiver_period_hours, availableAt: answer.clearAt,
        keepExistingDrop: true,
      });
    }

    // A new claim joins the team's Claim order last, from any surface.
    const nextOrder = await client.query(
      `SELECT COALESCE(MAX("claim_order"), 0) + 1 AS "next" FROM "waiver_claims"
       WHERE "team_id" = $1 AND "status" = 'pending'`,
      [team.id]
    );
    const claimResult = await client.query(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "drop_player_id", "bid", "claim_order")
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [leagueId, team.id, playerId, dropPlayerId || null, league.waiver_type === 'faab' ? bid : 0, nextOrder.rows[0].next]
    );
    return claimResult.rows[0];
    }
  );
}

/**
 * Edit the caller's own pending claim in place (#1580): `bid` (FAAB leagues
 * only) and/or `dropPlayerId` (null clears it; undefined leaves it). The claim
 * keeps its id, `claim_order` and `created_at`: an edit is never a re-queue.
 * FAAB is deducted only when a claim wins, so `faab_remaining` already
 * excludes nothing this claim's own current bid holds: the bid is checked
 * against it directly. The league is read from the claim (the route carries
 * only the claim id), and its row lock is taken like every other claim write.
 */
async function editClaim({ userId, claimId, bid, dropPlayerId }) {
  // Ownership rides the first read, so every refusal for a claim that is not
  // the caller's own pending one is the same 404 (as cancelClaim); nothing
  // about another user's claim or league leaks through a different code. It runs
  // before the League write, which needs the claim's League to take its lock; the
  // body re-reads the claim under that lock (FOR UPDATE), so a race is refused there.
  const found = await pool.query(
        `SELECT "waiver_claims"."league_id" FROM "waiver_claims"
         JOIN "teams" ON "teams"."id" = "waiver_claims"."team_id"
         WHERE "waiver_claims"."id" = $1 AND "waiver_claims"."status" = 'pending'
           AND "teams"."owner_id" = $2`,
        [claimId, userId]
  );
  if (!found.rows[0]) throw new WaiverError(404, 'pending claim not found');
  const leagueId = found.rows[0].league_id;
  return leagueWrite({ leagueId, label: 'waiver-claim-edit' }, async ({ client, league }) => {
      if (!league) throw new WaiverError(404, 'league not found');
      assertFantasyLeagueRow(league);
      if (isLeagueFrozen(league)) throw new WaiverError(409, 'transactions are locked by the commissioner');

      const team = await requireMember(client, { leagueId, userId });
      if (team.locked) throw new WaiverError(409, 'your team is locked by the commissioner');

      const claimResult = await client.query(
        `SELECT * FROM "waiver_claims"
         WHERE "id" = $1 AND "team_id" = $2 AND "status" = 'pending' FOR UPDATE`,
        [claimId, team.id]
      );
      const current = claimResult.rows[0];
      if (!current) throw new WaiverError(404, 'pending claim not found');

      let nextBid = current.bid;
      if (bid !== undefined && bid !== null) {
        if (league.waiver_type !== 'faab') {
          throw new WaiverError(409, 'this league has no FAAB bids', 'BID_NOT_ALLOWED');
        }
        if (!Number.isInteger(bid) || bid < 0) throw new WaiverError(400, 'bid must be a non-negative integer');
        if (bid > team.faab_remaining) {
          throw new WaiverError(
            409,
            `bid exceeds your remaining FAAB budget (${team.faab_remaining})`,
            'BID_OVER_BUDGET'
          );
        }
        nextBid = bid;
      }

      let nextDrop = current.drop_player_id;
      if (dropPlayerId !== undefined) {
        nextDrop = dropPlayerId || null;
        if (nextDrop) {
          const onMyTeam = await client.query(
            `SELECT 1 FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`,
            [team.id, nextDrop]
          );
          if (!onMyTeam.rows[0]) {
            throw new WaiverError(409, 'drop player is not on your roster', 'DROP_NOT_ON_ROSTER');
          }
        }
        // A different drop (an IR stash grants no credit) or a cleared one can
        // leave no room, and the roster may have grown since submit.
        const overflow = await rosterFit(client, {
          league, teamId: team.id, adds: [current.player_id], drops: nextDrop ? [nextDrop] : [],
        });
        if (overflow) throw new WaiverError(409, `${overflow}; choose a player to drop`);
      }

      const updated = await client.query(
        `UPDATE "waiver_claims" SET "bid" = $1, "drop_player_id" = $2, "updated_at" = now()
         WHERE "id" = $3 RETURNING *`,
        [nextBid, nextDrop, claimId]
      );
      return updated.rows[0];
    });
}

/** Cancel one of the caller's pending claims. */
async function cancelClaim({ leagueId, userId, claimId }) {
  const result = await pool.query(
    `UPDATE "waiver_claims" SET "status" = 'cancelled', "updated_at" = now()
     FROM "teams"
     WHERE "waiver_claims"."id" = $1 AND "waiver_claims"."status" = 'pending'
       AND "teams"."id" = "waiver_claims"."team_id"
       AND "teams"."league_id" = $2 AND "teams"."owner_id" = $3
     RETURNING "waiver_claims".*`,
    [claimId, leagueId, userId]
  );
  if (!result.rows[0]) throw new WaiverError(404, 'pending claim not found');
  return result.rows[0];
}

/**
 * Set the caller's Claim order (ADR 0048): `claimIds` must be exactly the
 * caller's team's pending claim ids in this league, no more, no fewer, each
 * once; the write is claim_order 1..N in that sequence. Manager-only for their
 * own team (the team is the caller's membership row, never a passed id). Takes
 * the league row lock the claim insert and processWaivers also take, so a
 * reorder cannot interleave with either.
 */
async function reorderClaims({ leagueId, userId, claimIds }) {
  return leagueWrite(
    { leagueId, label: 'waiver-claim-order' },
    async ({ client, league }) => {
      if (!league) throw new WaiverError(404, 'league not found');
      assertFantasyLeagueRow(league);
      const team = await requireMember(client, { leagueId, userId });

      const pendingResult = await client.query(
        `SELECT "id" FROM "waiver_claims" WHERE "team_id" = $1 AND "status" = 'pending'`,
        [team.id]
      );
      const pending = new Set(pendingResult.rows.map((r) => r.id));
      const given = new Set(claimIds);
      const exact = given.size === claimIds.length && given.size === pending.size
        && claimIds.every((id) => pending.has(id));
      if (!exact) {
        throw new WaiverError(
          409,
          'claimIds must be exactly your pending claims in this league, each once',
          'CLAIM_ORDER_MISMATCH'
        );
      }
      if (claimIds.length > 0) {
        await client.query(
          `UPDATE "waiver_claims" SET "claim_order" = "o"."ord", "updated_at" = now()
           FROM unnest($1::int[], $2::int[]) AS "o"("id", "ord")
           WHERE "waiver_claims"."id" = "o"."id"`,
          [claimIds, claimIds.map((_, i) => i + 1)]
        );
      }
      return { claimIds };
    }
  );
}

/**
 * Resolve every DUE pending claim in a league (a claim is due once its
 * player's waiver window has expired). Claims are walked in ONE global order
 * (orderClaims: bid, Waiver priority, Claim order, ...) and each is
 * re-validated at its own turn; a winning claim executes the add (and
 * optional drop) atomically, deducts FAAB, and sends the winner to the back of
 * the priority order. Everything happens inside one transaction with the
 * league row locked, so the scheduler and a manual trigger can't
 * double-process.
 */
/**
 * The post-draft blanket window (leagues.waivers_clear_at) is spent once it
 * has expired and been processed, exactly like an expired waiver_players row.
 * Left in place, an expired window keeps the league in processAllDueWaivers'
 * due list on EVERY scheduler tick for the rest of the season, and every
 * listing re-runs the waiver-results email digest (NanaGoat's 66 copies of one
 * "WON" email, 2026-09-02). Every reader already treats a past window and a
 * NULL one identically (the Availability module's blanket hold, the Player Browser's window flag), so
 * NULLing it changes no read model. Guarded on `<= now()` because a
 * commissioner may trigger processing while the window is still open, and an
 * open window must survive that. Runs inside the caller's transaction, after
 * the league row's FOR NO KEY UPDATE lock.
 */
async function spendExpiredBlanketWindow(client, leagueId) {
  await client.query(
    `UPDATE "leagues" SET "waivers_clear_at" = NULL
     WHERE "id" = $1 AND "waivers_clear_at" <= now()`,
    [leagueId]
  );
}

/**
 * Open the post-draft blanket waiver window: every undrafted player sits on
 * waivers for one waiver period from now (leagues.waivers_clear_at). This is the
 * ONE spelling of that write (#789 ruling 3): column-based, so the interval
 * reads `waiver_period_hours` off the league row itself and binds no hours
 * parameter. Runs inside the caller's transaction (draftCompletion.completeDraft),
 * after the draft_status flip and under the league row's FOR NO KEY UPDATE lock. The
 * counterpart that spends the window is spendExpiredBlanketWindow above.
 */
async function openPostDraftWaiverWindow(client, { leagueId }) {
  await client.query(
    `UPDATE "leagues" SET "waivers_clear_at" = now() + make_interval(hours => "waiver_period_hours")
     WHERE "id" = $1`,
    [leagueId]
  );
}

/**
 * Seed the Waiver priority order when the draft completes: reverse draft order,
 * so the last pick claims first (CONTEXT.md, Waiver priority). Ranks every team
 * in the league in one statement, the same spelling the waivers migration used
 * for the leagues that existed then; the leagues created since had no seed at
 * all and started the season with NULL priorities, which orderClaims reads as
 * "worst" for everyone and processWaivers then hands out only the back slot.
 * The weekly reset (season.service resetWaiverPriorities) takes over from the
 * first finalized week. Runs inside the caller's transaction
 * (draftCompletion.completeDraft), after the draft_status flip.
 */
async function seedWaiverPriorityFromDraftOrder(client, { leagueId }) {
  await client.query(
    `UPDATE "teams" SET "waiver_priority" = "ranked"."rank", "updated_at" = now()
     FROM (
       SELECT "id", ROW_NUMBER() OVER (ORDER BY "draft_position" DESC NULLS LAST, "id" DESC) AS "rank"
       FROM "teams" WHERE "league_id" = $1
     ) AS "ranked"
     WHERE "teams"."id" = "ranked"."id"`,
    [leagueId]
  );
}

async function processWaivers({ leagueId }) {
  // leagueWrite owns connect/BEGIN/the League lock/COMMIT-or-guarded-ROLLBACK
  // (ADR 0033, 0070). The no-due-claims branch returns inside work,
  // which COMMITs: it returns AFTER real writes (clearing expired
  // waiver_players and the blanket window), exactly as the hand-rolled early
  // COMMIT did - a committing early return, not a ROLLBACK-before-write, so
  // it is untouched by Ruling 2. Refusals (a frozen league from the roster gate)
  // throw and the wrapper rolls back; no catch-side mapping.
  const result = await leagueWrite(
    { leagueId, label: 'waiver-process' },
    async ({ client, league }) => {
    if (!league) throw new WaiverError(404, 'league not found');

    // Due = the Player's Clear time has passed (CLEAR_TIME_SQL: his waiver row and the blanket
    // window). A rostered Player has no Clear time, so his claim is due at once.
    // The row lock makes a cancelClaim that races this run wait, then see a non-pending claim.
    const dueResult = await client.query(
      `SELECT "waiver_claims".*
       FROM "waiver_claims"
       JOIN "leagues" ON "leagues"."id" = "waiver_claims"."league_id"
       LEFT JOIN "waiver_players" ON "waiver_players"."league_id" = "waiver_claims"."league_id"
         AND "waiver_players"."player_id" = "waiver_claims"."player_id"
       LEFT JOIN "team_players" ON "team_players"."league_id" = "waiver_claims"."league_id"
         AND "team_players"."player_id" = "waiver_claims"."player_id"
       WHERE "waiver_claims"."league_id" = $1 AND "waiver_claims"."status" = 'pending'
         AND COALESCE(${CLEAR_TIME_SQL}, now()) <= now()
       ORDER BY "waiver_claims"."player_id", "waiver_claims"."id"
       FOR UPDATE OF "waiver_claims"`,
      [leagueId]
    );
    if (dueResult.rows.length === 0) {
      await client.query(DELETE_EXPIRED_HOLDS_SQL, [leagueId]);
      await spendExpiredBlanketWindow(client, leagueId);
      // Returning COMMITs these writes (the DELETE and spend above), exactly as
      // the hand-rolled early COMMIT did. The scheduler also reaches this path
      // when an empty blanket window expires: no roster write is needed, but the
      // Player read model changed from waiver-only to free-agent and connected
      // managers must refetch. That broadcast is post-commit work and is hoisted
      // below the wrapper, shared with the full path (it runs in the WORKER, so
      // it rides the one Draft room adapter, #745).
      return { processed: 0, results: [] };
    }

    const teamsResult = await client.query(
      // No users join: a CPU-managed team (owner_id NULL) still holds a
      // waiver priority and counts toward teamCount; its user_id is null and
      // notify() skips it.
      `SELECT "teams".*, "teams"."owner_id" AS "user_id" FROM "teams"
       WHERE "teams"."league_id" = $1`,
      [leagueId]
    );
    const teams = new Map(teamsResult.rows.map((t) => [t.id, t]));
    const priorities = new Map(teamsResult.rows.map((t) => [t.id, t.waiver_priority]));
    const teamCount = teamsResult.rows.length;

    // Every terminal claim status goes through the write-time roster gate
    // (#990). A freeze must stop a claim being permanently invalidated, not
    // only stop it being awarded: `invalid` is terminal and nothing revives
    // it, so a batch in which every due claim independently fails
    // `claimFailureReason` used to destroy those claims inside the very
    // window the league was supposed to be standing still. Gating the helper
    // rather than the one `invalid` call site means a terminal status added
    // later inherits the refusal too. The League row is held FOR NO KEY UPDATE from
    // the top of this transaction, so the gate's League read sees the row we
    // already own, and the answer is the same at every point in the
    // loop - which is what lets the gate be asked here, per claim, with no
    // second read of the freeze and no batch-level check. Team id and player
    // id come off the claim row rather than the in-memory teams map, and the
    // bypass set is the award site's, so on this path the gate enforces the
    // freeze alone. The gate's DraftError propagates out unwrapped (409 and
    // its code intact); it is never caught per claim and converted into a
    // finish(claim, 'invalid'), which is the defect itself.
    // `winner` ({ teamId, bid }) is the claim that took the player, written on
    // the won claim itself and on every claim on that player that resolves
    // `lost` (#1611, ADR 0049). An `invalid` claim passes none: it lost to
    // nobody. `bid` is null in a non-FAAB league.
    const finish = async (claim, status, note, winner = null) => {
      await assertRosterWriteAllowed(client, {
        leagueId,
        teamId: claim.team_id,
        direction: 'acquire',
        playerId: claim.player_id,
        bypass: [ROSTER_GATE.TEAM_LOCK, ROSTER_GATE.WAIVER_HOLD],
        // A terminal status is no roster move: a win's add already happened, and a
        // lost or invalid claim never adds, so there is no pending move to fit-check.
        moves: { adds: [], drops: [] },
      });
      return client.query(
        `UPDATE "waiver_claims" SET "status" = $1, "note" = $2,
           "winning_team_id" = $3, "winning_bid" = $4,
           "processed_at" = now(), "updated_at" = now()
         WHERE "id" = $5`,
        [status, note || null, winner ? winner.teamId : null, winner ? winner.bid : null, claim.id]
      );
    };

    // ONE global walk over every due claim in the league (ADR 0048): bid (FAAB),
    // Waiver priority, the team's Claim order, then submission. Each claim is
    // re-validated at its own turn against the roster the earlier wins left.
    const results = [];
    const wonPlayers = new Set();
    const winnerByPlayer = new Map(); // player_id -> { teamId, bid } of the claim that won him
    const wonByTeam = new Map(); // team_id -> claims that team won this run, in order
    // Each team's PENDING claims by Claim order (due or not: due times are per
    // player, and Claim order ranks all of a manager's pending claims): a
    // claim's rank in a note is its position here, not the stored claim_order
    // (which keeps gaps).
    const pendingResult = await client.query(
      `SELECT "waiver_claims".* FROM "waiver_claims"
       WHERE "waiver_claims"."league_id" = $1 AND "waiver_claims"."status" = 'pending'`,
      [leagueId]
    );
    const rankOf = new Map();
    const byTeam = new Map();
    for (const c of orderClaims(pendingResult.rows, new Map(), 'priority')) {
      byTeam.set(c.team_id, [...(byTeam.get(c.team_id) || []), c]);
    }
    for (const list of byTeam.values()) list.forEach((c, i) => rankOf.set(c.id, i + 1));
    // The same comparator picks the next claim after every win, so a winner's
    // move to the back of the Waiver priority order (below) is seen by the
    // claims still to come, as it always was.
    // A locked Team's due claim is left pending, unfinished and unspent, for the first run after the lock lifts (CONTEXT.md, Roster lock).
    const due = dueResult.rows.filter((c) => !teams.get(c.team_id)?.locked);
    const remaining = [...due];
    // claim id -> was roster capacity already what blocked it before this team's
    // first win of the run? Read once, just before that first win, so a
    // capacity note can be causal (see siblingReason).
    const capacityBlockedBefore = new Map();
    // claim id -> the team's win after which it stopped fitting (the win that
    // took the slot, not merely the team's latest win).
    const capacityTakenBy = new Map();
    while (remaining.length > 0) {
      const claim = orderClaims(remaining, priorities, league.waiver_type)[0];
      remaining.splice(remaining.indexOf(claim), 1);
      const playerId = claim.player_id;
      const team = teams.get(claim.team_id);
      if (wonPlayers.has(playerId)) {
        const winner = winnerByPlayer.get(playerId);
        await finish(claim, 'lost', 'a higher claim won this player', winner);
        await notify(client, {
          userId: team.user_id,
          leagueId,
          type: 'waiver_result',
          message: 'Your waiver claim did not go through.',
          data: { claimId: claim.id, playerId },
        });
        results.push({ claimId: claim.id, playerId, status: 'lost', teamId: winner.teamId });
        continue;
      }
      const failure = await claimFailureReason(client, { league, team, claim });
      if (failure) {
        const note = await siblingReason(client, {
          failure, claim, won: wonByTeam.get(team.id) || [], rankOf, capacityBlockedBefore, capacityTakenBy,
        });
        await finish(claim, 'invalid', note);
        await notify(client, {
          userId: team.user_id,
          leagueId,
          type: 'waiver_result',
          message: 'Your waiver claim did not go through.',
          data: { claimId: claim.id, playerId },
        });
        results.push({ claimId: claim.id, playerId, status: 'invalid', reason: note });
        continue;
      }

      if (!wonByTeam.has(team.id)) {
        for (const other of remaining.filter((c) => c.team_id === team.id)) {
          const before = await claimFailureReason(client, { league, team, claim: other });
          capacityBlockedBefore.set(other.id, Boolean(before && before.startsWith('roster capacity')));
        }
      }

      // The write-time roster gate (#944) now runs inside `add` below, once per
      // claim immediately before this claim's write: a claim submitted before a
      // freeze must not land during it (#940 story 4). A frozen League throws,
      // the transaction rolls back, and every due claim stays pending for the
      // next tick rather than being awarded or permanently invalidated. The team
      // lock is bypassed there because the walk above never reaches a locked Team's
      // claim, and the add passes an empty move set: claimFailureReason already asked
      // the claim's net fit (its drop netted in) before any write above, so the add has
      // nothing left to fit. A waiver award IS a waiver, so the on-waivers gate does not apply.

      // Execute: optional drop (dropped player goes on waivers), then add.
      if (claim.drop_player_id) {
        // Not undoable, so nothing is recorded on the hold and no dropping team
        // is named; the module removes the lineup entries with the roster row
        // (#197, #2535). Team lock is bypassed: the walk above skips a locked Team's claims.
        await rosterMove.drop(client, {
          league,
          teamId: team.id,
          playerId: claim.drop_player_id,
          undoable: false,
          bypass: [ROSTER_GATE.TEAM_LOCK],
        });
        await placeOnWaivers(client, {
          leagueId,
          playerId: claim.drop_player_id,
          waiverPeriodHours: league.waiver_period_hours,
        });
      }
      // A won claim lands on the bench, never back in an old stash (#94).
      await rosterMove.add(client, {
        league,
        teamId: team.id,
        playerId,
        bypass: [ROSTER_GATE.TEAM_LOCK, ROSTER_GATE.WAIVER_HOLD],
        moves: { adds: [], drops: [] },
      });
      if (league.waiver_type === 'faab' && claim.bid > 0) {
        await client.query(
          `UPDATE "teams" SET "faab_remaining" = "faab_remaining" - $1, "updated_at" = now() WHERE "id" = $2`,
          [claim.bid, team.id]
        );
      }
      // Winner goes to the back of the waiver order
      const oldPriority = priorities.get(team.id);
      await client.query(
        `UPDATE "teams" SET "waiver_priority" = "waiver_priority" - 1, "updated_at" = now()
         WHERE "league_id" = $1 AND "waiver_priority" > $2`,
        [leagueId, oldPriority]
      );
      await client.query(
        `UPDATE "teams" SET "waiver_priority" = $1, "updated_at" = now() WHERE "id" = $2`,
        [teamCount, team.id]
      );
      // Keep the in-memory order consistent for later players in this run
      for (const [tid, p] of priorities) {
        if (tid === team.id) priorities.set(tid, teamCount);
        else if (p > oldPriority) priorities.set(tid, p - 1);
      }

      const winner = { teamId: team.id, bid: league.waiver_type === 'faab' ? claim.bid : null };
      winnerByPlayer.set(playerId, winner);
      await finish(claim, 'won', null, winner);
      await logTransaction(client, {
        leagueId,
        teamId: team.id,
        type: 'waiver',
        detail: {
          playerId,
          droppedPlayerId: claim.drop_player_id || null,
          bid: league.waiver_type === 'faab' ? claim.bid : undefined,
        },
      });
      await notify(client, {
        userId: team.user_id,
        leagueId,
        type: 'waiver_result',
        message: 'Your waiver claim was successful!',
        data: { claimId: claim.id, playerId },
      });
      wonPlayers.add(playerId);
      wonByTeam.set(team.id, [...(wonByTeam.get(team.id) || []), claim]);
      for (const other of remaining.filter((c) => c.team_id === team.id)) {
        if (capacityBlockedBefore.get(other.id) !== false || capacityTakenBy.has(other.id)) continue;
        const after = await claimFailureReason(client, { league, team, claim: other });
        if (after && after.startsWith('roster capacity')) capacityTakenBy.set(other.id, claim);
      }
      results.push({ claimId: claim.id, playerId, status: 'won', teamId: team.id });
    }

    // Expired waiver windows are spent — clear them so players become free agents
    await client.query(DELETE_EXPIRED_HOLDS_SQL, [leagueId]);
    await spendExpiredBlanketWindow(client, leagueId);

    return { processed: due.length, results };
    }
  );
  return result;
}

/**
 * The note for a claim that failed its turn. When an earlier claim of the SAME
 * team, won this run, is what made it fail, the note names that claim by its
 * Claim order ("your #1 claim already dropped X", "roster full after your #2
 * claim", "budget spent by your #1 claim"); otherwise the plain reason stands.
 * `won` is the team's claims already won this run, in the order they won.
 */
async function siblingReason(client, { failure, claim, won, rankOf, capacityBlockedBefore, capacityTakenBy }) {
  if (won.length === 0) return failure;
  if (claim.drop_player_id && failure.startsWith('the player you offered to drop')) {
    const sibling = won.find((w) => w.drop_player_id === claim.drop_player_id);
    if (sibling) {
      const named = await client.query(`SELECT "name" FROM "players" WHERE "id" = $1`, [claim.drop_player_id]);
      const name = named.rows[0] ? named.rows[0].name : 'that player';
      return `your #${rankOf.get(sibling.id)} claim already dropped ${name}`;
    }
  }
  if (failure.startsWith('bid exceeds remaining FAAB budget')) {
    const sibling = [...won].reverse().find((w) => w.bid > 0);
    if (sibling) return `budget spent by your #${rankOf.get(sibling.id)} claim`;
  }
  // Causal: only when the claim would have fit before this team's wins this
  // run. A swap on an already-full roster frees exactly the slot it takes, so
  // a claim blocked by capacity before and after keeps the plain reason.
  if (failure.startsWith('roster capacity') && capacityBlockedBefore.get(claim.id) === false) {
    const taker = capacityTakenBy.get(claim.id) || won[won.length - 1];
    return `roster full after your #${rankOf.get(taker.id)} claim`;
  }
  return failure;
}

/** Why can't this claim execute right now? null = it can. */
async function claimFailureReason(client, { league, team, claim }) {
  const rostered = await client.query(
    `SELECT 1 FROM "team_players" WHERE "league_id" = $1 AND "player_id" = $2`,
    [league.id, claim.player_id]
  );
  if (rostered.rows[0]) return 'player is no longer available';
  // A twin of a Player already rostered in this League is no longer available either (#3203).
  if ((await rosteredTwinId(client, { leagueId: league.id, playerId: claim.player_id })) !== null) {
    return 'player is no longer available';
  }

  if (league.waiver_type === 'faab') {
    const faab = await client.query(`SELECT "faab_remaining" FROM "teams" WHERE "id" = $1`, [team.id]);
    if (claim.bid > faab.rows[0].faab_remaining) return 'bid exceeds remaining FAAB budget';
  }

  let dropValid = false;
  if (claim.drop_player_id) {
    const onTeam = await client.query(
      `SELECT 1 FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`,
      [team.id, claim.drop_player_id]
    );
    dropValid = Boolean(onTeam.rows[0]);
    if (!dropValid) return 'the player you offered to drop is no longer on your roster';
  }
  const dropPlayerId = dropValid ? claim.drop_player_id : null;
  // rosterFit checks the Position cap before capacity, so a claim that never fit
  // its cap does not read as "roster full after your #n claim" (siblingReason).
  return rosterFit(client, {
    league, teamId: team.id, adds: [claim.player_id], drops: dropPlayerId ? [dropPlayerId] : [],
  });
}

/**
 * Kickoff hold (#1375, ADR 0043): the scheduler's kickoff tick. Writes the
 * same `waiver_players` row a drop writes, with no dropping team, for every
 * unrostered player on every kicked-off NFL team, in every league whose
 * draft is complete, until the week clear (nothing is written after it). It
 * uses the same `fantasySeasonLiveWhereSql` eligibility the other weekly
 * jobs already use, so a league still drafting or a
 * pick'em-only league (which never satisfies that fragment) sees nothing.
 * Runs once per scheduler tick, before claim processing, so a claim
 * submitted this tick already sees the hold.
 *
 * The week clear is the week's LAST kickoff - every game on the slate, not
 * only the kicked-off team's own - plus the league's `waiver_period_hours`.
 * `weekLastKickoff` is the same instant best ball's
 * `playersNotHeldAtLastKickoff` already computes (ADR 0022); `kickedOffTeams`
 * is the lineup lock's own per-team predicate (#228). Both are exposed from
 * lineup.service rather than recomputed here. Team codes go through the
 * shared NFL team normaliser (`normalizeNflTeam`) on the player side, so a
 * variant code (the WSH/WAS class) still matches the kicked-off set the
 * schedule side already normalised.
 *
 * The write is `placeOnWaiversForPlayers` with this caller's clear time
 * (#2602): the same statement every drop writes, given the whole league's
 * kicked-off pool at once - ~900 players at a Sunday early window, one
 * round trip instead of 900 inside the worker tick. Greater-of on conflict,
 * and the dropping team, clock and stash kept (`keepExistingDrop`), so a row
 * a drop already wrote survives a tick untouched apart from its clear time;
 * a later drop rewrites a tick's row (#3260).
 *
 * `leagueId` narrows the run to one League: the Commissioner's Process runs
 * it first (#3260), so a Player the round would award is already held.
 *
 * A league with no kicked-off team this tick, or no schedule for its current
 * week, is skipped with no query against `players` - the common case on
 * every tick between kickoffs. One league's failure is logged and does not
 * stop the rest, matching every other per-league duty the tick runs.
 *
 * The candidate query also excludes a player already held at or past this
 * week's clear (#1375 review f2): without it, every already-held player on a
 * kicked-off team is written back by the tick's statement - a no-op ON
 * CONFLICT write that still stamps `updated_at` - on EVERY tick from the
 * week's first kickoff until the week clear, across every complete-draft
 * league. The exclusion is a read filter, not a second copy of the conflict
 * rule: the placement statement stays the one place greater-of and the
 * untouched columns are decided; this only decides which players are worth
 * asking it about.
 *
 * The candidate SELECT and the league-wide upsert are separate statements
 * with no shared lock (#1375 review f3): a player rostered between the two
 * - a commissioner force, or a manager Add in the moment before his team's
 * kickoff - can end up with a waiver hold row while rostered. That row is
 * inert everywhere a rostered player's availability is read (every reader
 * checks `team_players` before `waiver_players`, see player.router.js), so
 * it is a stray row, not a wrong answer, until it expires or a later drop
 * overwrites it - EXCEPT the roster gate's waiver-hold check, which is
 * player-keyed and does not itself check current roster status, so a stray
 * row can refuse a trade for this player as "on waivers" until the row
 * clears. Left as a documented, narrow race rather than guarded: closing it
 * needs either an all-candidates single-transaction pass (an actual
 * transaction, which is what holds the whole league's unrostered pool
 * locked for the write) or a re-check inside the placement itself (which
 * would make the drop path pay for a check only this caller needs) - both a
 * larger change than this fix. The window runs from the league's candidate
 * SELECT to its one upsert statement, so it spans that statement's round
 * trip, not the whole tick.
 */
async function holdKickedOffPlayers({ now = new Date(), leagueId = null } = {}) {
  const leaguesResult = await pool.query(
    `SELECT "id", "current_season", "current_week", "waiver_period_hours"
     FROM "leagues" WHERE ${fantasySeasonLiveWhereSql()} AND ($1::int IS NULL OR "id" = $1)`,
    [leagueId]
  );
  let held = 0;
  for (const league of leaguesResult.rows) {
    try {
      held += await holdKickedOffPlayersForLeague(league, now);
    } catch (err) {
      // A Process run must not award a Player its League has not held (#3260): its failure is its own.
      if (leagueId != null) throw err;
      console.error('kickoff waiver hold failed for league %s:', league.id, err.message);
    }
  }
  return held;
}

/** One league's slice of `holdKickedOffPlayers`, above. */
async function holdKickedOffPlayersForLeague(league, now) {
  const {
    id: leagueId,
    current_season: season,
    current_week: week,
    waiver_period_hours: waiverPeriodHours,
  } = league;
  if (season == null || week == null) return 0;

  const kickedOff = await lineupService.kickedOffTeams(pool, { season, week, now });
  if (kickedOff.size === 0) return 0; // no team on this week's slate has kicked off yet

  const lastKickoff = await lineupService.weekLastKickoff(pool, { season, week });
  if (!lastKickoff) return 0; // no schedule rows for this week

  const availableAt = new Date(lastKickoff.getTime() + waiverPeriodHours * 60 * 60 * 1000);
  // Past the week clear the hold is over: a kicked-off player is a Free agent (ADR 0043 amendment).
  if (now >= availableAt) return 0;

  // A player already held at or past this week's clear (an earlier tick's own
  // write, or a drop's clear that is later still, per the greater-of rule)
  // needs no write this tick: `placeOnWaivers` would take the ON CONFLICT
  // branch and touch `updated_at` for no change, on every one of these per
  // league until the week clear (#1375 review f2). Excluding them here
  // keeps `placeOnWaivers` the one place the conflict rule lives - this is a
  // candidate filter, not a second copy of it.
  const candidatesResult = await pool.query(
    `SELECT "players"."id", "players"."nfl_team"
     FROM "players"
     WHERE "players"."nfl_team" IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM "team_players"
         WHERE "team_players"."league_id" = $1 AND "team_players"."player_id" = "players"."id"
       )
       AND NOT EXISTS (
         SELECT 1 FROM "waiver_players"
         WHERE "waiver_players"."league_id" = $1 AND "waiver_players"."player_id" = "players"."id"
           AND "waiver_players"."available_at" >= $2::timestamptz
       )`,
    [leagueId, availableAt]
  );

  const playerIds = [];
  for (const row of candidatesResult.rows) {
    if (kickedOff.has(normalizeNflTeam(row.nfl_team))) playerIds.push(row.id);
  }
  return placeOnWaiversForPlayers(pool, {
    leagueId, playerIds, waiverPeriodHours, availableAt, keepExistingDrop: true,
  });
}

/** Scheduler entry point: process every league whose waiver availability changed. */
async function processAllDueWaivers() {
  const due = await pool.query(
    `SELECT DISTINCT "waiver_claims"."league_id"
     FROM "waiver_claims"
     LEFT JOIN "waiver_players" ON "waiver_players"."league_id" = "waiver_claims"."league_id"
       AND "waiver_players"."player_id" = "waiver_claims"."player_id"
     LEFT JOIN "leagues" ON "leagues"."id" = "waiver_claims"."league_id"
     LEFT JOIN "team_players" ON "team_players"."league_id" = "waiver_claims"."league_id"
       AND "team_players"."player_id" = "waiver_claims"."player_id"
     WHERE "waiver_claims"."status" = 'pending'
       AND COALESCE(${CLEAR_TIME_SQL}, now()) <= now()
     UNION
     SELECT DISTINCT "league_id" FROM "waiver_players" WHERE "available_at" <= now()
     UNION
     SELECT "id" AS "league_id" FROM "leagues" WHERE "waivers_clear_at" <= now()`
  );
  const outcomes = [];
  for (const row of due.rows) {
    try {
      outcomes.push({ leagueId: row.league_id, ...(await processWaivers({ leagueId: row.league_id })) });
    } catch (err) {
      console.error('waiver processing failed for league %s:', row.league_id, err.message);
    }
  }
  return outcomes;
}

module.exports = {
  WaiverError,
  claimTarget,
  claimFailureReason,
  orderClaims,
  placeOnWaivers,
  placeOnWaiversForPlayers,
  placeOnWaiversUndoable,
  submitClaim,
  cancelClaim,
  editClaim,
  reorderClaims,
  processWaivers,
  processAllDueWaivers,
  holdKickedOffPlayers,
  openPostDraftWaiverWindow,
  seedWaiverPriorityFromDraftOrder,
};
