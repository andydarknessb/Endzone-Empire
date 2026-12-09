const pool = require('../modules/pool');
const { leagueWrite } = require('../modules/leagueWrite');
const { lockTwoKeyXact } = require('../modules/advisoryLock');
const { getDraftRoomBroadcast } = require('../modules/draftRoomBroadcast');
const { logTransaction, notify, notifyLeague } = require('./activity.service');
const {
  materializeLineup,
  benchLaterIrStashes,
  parseLineupSettings,
  validateLineup,
  entriesForLineupValidation,
  spentStartingSlots,
} = require('./lineup.service');
const { computeStandings } = require('./season.service');
const { placeOnWaiversUndoable } = require('./waiver.service');
const { loadIdentityIdsFor } = require('./playerIdentity.service');
const { assertManualCorrectionWindow } = require('./correction.service');
const settleFollowUpSvc = require('./settleFollowUp.service');
const { deleteAvatarObjects } = require('./avatar.service');
const { commissionerPredicate } = require('./leagueRole.service');
const { isIrEligible } = require('./irPolicy.service');
// The one write-time roster gate (#940). forceTransaction runs through it with
// COMMISSIONER_OVERRIDE, the explicit bypass set that reproduces exactly what
// this path did before it had a gate (#964).
const { COMMISSIONER_OVERRIDE } = require('./rosterGate.service');
// The one writer of a single-player Roster move (#2535).
const rosterMove = require('./rosterMove.service');
const lineupService = require('./lineup.service');
const { isPickemOnly } = require('./leagueType');
const { removability, removeRefusalMessage } = require('./leaguePhase');
const { emailBanHash } = require('./leagueMembership.service');
const { teamForPick } = require('./draftOrder.service');
const { getStandings: getPickemStandings, getSeasonSlate } = require('./pickem.service');
const { OUTCOME: PICKEM_RESULT_OUTCOME, resultOf: pickemSeasonResultOf } = require('./pickemSeasonResult.service');
const { decideChampion } = require('./seasonChampion');

class CommissionerError extends Error {
  constructor(statusCode, message, { code, ...details } = {}) {
    super(message);
    this.statusCode = statusCode;
    if (code) this.code = code;
    Object.assign(this, details);
  }
}

/**
 * The commissioner gate for every commissioner-only operation: the league
 * owner, or anyone the owner made a co-commissioner. New commissioner powers
 * should route through here (or leagueRole.service directly) rather than
 * comparing owner_id, so co-commissioners aren't silently excluded. It runs on a
 * League write's client (leagueWrite, ADR 0070), which already holds the League
 * row, so it takes no lock of its own.
 */
async function requireCommissioner(client, { leagueId, userId }) {
  const result = await client.query(
    `SELECT *, ${commissionerPredicate(2)} AS "is_commissioner"
       FROM "leagues" WHERE "id" = $1`,
    [leagueId, userId]
  );
  const league = result.rows[0];
  if (!league) throw new CommissionerError(404, 'league not found');
  if (!league.is_commissioner) {
    throw new CommissionerError(403, 'only the commissioner can do this');
  }
  return league;
}

/**
 * Remove a team from the league. Refused unless the league is **Removable**
 * (CONTEXT.md): a league with a fantasy side is removable only while pre-draft,
 * because a hard DELETE cascades the team's draft picks, rosters, lineups and
 * matchups, and once the draft has started those are the record of the league
 * and removing a team would silently rewrite it (#195). A pick'em-only league
 * has no draft and stays removable in every phase, its picks and chat referencing
 * users and surviving the removal. On refusal nothing is deleted and no one is
 * notified. Three separate rules refuse a removal; each answers a separate
 * question, so each carries its own message:
 *
 * - The league is past pre-draft (fantasy only). That reads the phase off the
 *   league row `requireCommissioner` already loaded, and refuses before any
 *   team is even looked up. The message is `removeRefusalMessage`.
 * - No commissioner of either kind may remove their own team. That compares
 *   the target against the CALLER (`userId`), never against the league
 *   owner: a co-commissioner is a commissioner, and removing their team
 *   would delete their `league_commissioners` grant on the way past.
 * - The league creator's team cannot be removed by anyone, a co-commissioner
 *   included. That compares against `leagues.owner_id`, and it is one of the
 *   three direct owner_id comparisons leagueRole.service sanctions.
 *
 * The phase rule is checked first: it is a property of the league, not of any
 * team, so a request that also fails a per-team rule gets the phase 409, which
 * is acceptable (a request that fails more than one rule gets one 409, either
 * reason). Between the two per-team rules the self rule answers first, because
 * the caller is being told about themselves.
 *
 * - A co-commissioner cannot remove a PEER co-commissioner's team (#2274):
 *   revoking a grant is creator-only, and removing the team would revoke it.
 *
 * Every other removal proceeds, including revoking the removed manager's
 * co-commissioner grant.
 */
/**
 * The team a commissioner is removing (or banning), after the three per-team
 * rules removeTeam documents: not the caller's own, not the creator's, and a
 * co-commissioner may not act on a peer co-commissioner's team. Shared so
 * Remove and Remove & ban can never disagree about whose team is protected.
 */
async function loadTeamToRemove(client, { league, userId, teamId }) {
  const teamResult = await client.query(
    `SELECT * FROM "teams" WHERE "id" = $1 AND "league_id" = $2`,
    [teamId, league.id]
  );
  const team = teamResult.rows[0];
  if (!team) throw new CommissionerError(404, 'team not found in this league');
  if (team.owner_id === userId) {
    throw new CommissionerError(409, "you can't remove your own team");
  }
  if (team.owner_id === league.owner_id) {
    throw new CommissionerError(409, "the league creator's team can't be removed");
  }
  if (userId !== league.owner_id) {
    const peerGrant = await client.query(
      `SELECT 1 FROM "league_commissioners" WHERE "league_id" = $1 AND "user_id" = $2`,
      [league.id, team.owner_id]
    );
    if (peerGrant.rows.length > 0) {
      throw new CommissionerError(409, "only the league creator can remove a co-commissioner's team");
    }
  }
  return team;
}

async function removeTeam({ leagueId, userId, teamId }) {
  let ended = null;
  const result = await leagueWrite(
    { leagueId, label: 'removeTeam' },
    async ({ client }) => {
      const league = await requireCommissioner(client, { leagueId, userId });
      const { removable, reason } = removability(league);
      if (!removable) {
        throw new CommissionerError(409, removeRefusalMessage(reason));
      }
      const team = await loadTeamToRemove(client, { league, userId, teamId });
      await client.query(`DELETE FROM "teams" WHERE "id" = $1`, [teamId]);
      // Leaving the league gives up commissioner powers with it.
      await client.query(
        `DELETE FROM "league_commissioners" WHERE "league_id" = $1 AND "user_id" = $2`,
        [leagueId, team.owner_id]
      );
      await logTransaction(client, {
        leagueId,
        teamId: null,
        type: 'commissioner',
        detail: { action: 'remove_team', teamId, teamName: team.name },
      });
      await notify(client, {
        userId: team.owner_id,
        leagueId,
        type: 'league',
        message: `Your team was removed from ${league.name} by the commissioner`,
      });
      ended = { managerId: team.owner_id, leagueName: league.name };
      return { leagueId, removedTeamId: teamId };
    }
  );
  // After COMMIT, never inside the transaction: a rollback must not evict anyone.
  await endMembership(leagueId, ended);
  return result;
}

/** Tell the removed manager's open pages and drop them from the league room. Only
 *  after the transaction committed. An unowned (CPU) team has no one to tell. */
async function endMembership(leagueId, { managerId, leagueName }) {
  if (managerId == null) return;
  await getDraftRoomBroadcast().membershipEnded(leagueId, managerId, { leagueName });
}

/**
 * Commissioner force-sets any team's lineup for a week. Bypasses ownership
 * and lineup locks, but still validates slot counts and eligibility so the
 * result is a legal lineup.
 *
 * A week before the league's current week is settled and refused outright
 * (409), mirroring the manager path's own past-week guard: once a matchup is
 * final its lineups are the record of the week as played, never a working
 * lineup, so the force path may not edit one. matchups.final has a single
 * writer that advances current_week in the same transaction, so
 * `week < current_week` is equivalent to "settled" here and needs no matchup
 * lookup of its own.
 */
async function forceSetLineup({ leagueId, userId, teamId, week, moves }) {
  if (!Array.isArray(moves) || moves.length === 0) {
    throw new CommissionerError(400, 'moves must be a non-empty array of { playerId, slot }');
  }
  return leagueWrite(
    { leagueId, label: 'forceSetLineup' },
    async ({ client }) => {
      // League row first, then Team (#2545).
      const league = await requireCommissioner(client, { leagueId, userId });
      const teamResult = await client.query(
        `SELECT * FROM "teams" WHERE "id" = $1 AND "league_id" = $2 FOR UPDATE`,
        [teamId, leagueId]
      );
      if (!teamResult.rows[0]) throw new CommissionerError(404, 'team not found in this league');
      const season = league.current_season;
      const targetWeek = week || league.current_week;
      if (targetWeek < league.current_week) {
        throw new CommissionerError(409, 'cannot edit a settled week');
      }

      await materializeLineup(client, { leagueId, teamId, season, week: targetWeek, league });
      const entriesResult = await client.query(
        `SELECT "lineup_entries"."player_id", "lineup_entries"."slot",
                "lineup_entries"."ir_attested",
                "players"."position", "players"."injury_status"
         FROM "lineup_entries"
         JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
         JOIN "team_players" ON "team_players"."team_id" = "lineup_entries"."team_id"
           AND "team_players"."player_id" = "lineup_entries"."player_id"
         WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2
           AND "lineup_entries"."week" = $3`,
        [teamId, season, targetWeek]
      );
      const byPlayer = new Map(entriesResult.rows.map((r) => [r.player_id, r]));
      // Pre-save snapshot for the validation below: like the manager path, a
      // force-set is refused only for overflow it creates, never for overflow
      // the lineup already carried — otherwise a commissioner could not even
      // rescue a team whose roster cannot fill every starting slot.
      const baseline = entriesResult.rows.map((r) => ({ player_id: r.player_id, slot: r.slot }));
      const changed = [];
      for (const move of moves) {
        const entry = byPlayer.get(move.playerId);
        if (!entry) throw new CommissionerError(404, `player ${move.playerId} is not on that roster`);
        // The force path is the attestation's one writer (#100): stashing a
        // player the feed calls ineligible attests him; an eligible stash needs
        // none, and any forced move elsewhere ends whatever attestation stood.
        // A same-slot force-set still lands when it changes the attestation:
        // re-stashing an already-stashed player is exactly how a standing stash
        // gets attested after the feed wrongly clears its occupant.
        const irAttested = move.slot === 'IR' && !isIrEligible(entry.injury_status);
        if (entry.slot === move.slot && Boolean(entry.ir_attested) === irAttested) continue;
        entry.slot = move.slot;
        entry.ir_attested = irAttested;
        changed.push(entry);
      }
      // A slot a surviving as-played row occupies is spent (#627), on the force
      // path exactly as on the manager's: the row will settle, so it counts
      // against the cap even though the roster-joined read above cannot see it.
      // Fetched after that read for the order `setLineup` explains. A
      // commissioner repairing an inherited overflow moves rostered players OUT
      // of the spent slot, which lowers its count - though where they land is
      // still capped, so a full bench can leave dropping a player as the only
      // repair.
      const spent = league.best_ball
        ? []
        : await spentStartingSlots(client, { teamId, season, week: targetWeek });
      const entriesToValidate = entriesForLineupValidation(byPlayer.values(), league);
      const errors = validateLineup(
        entriesToValidate.map((e) => ({ playerId: e.player_id, position: e.position, slot: e.slot })),
        { ...parseLineupSettings(league), baseline: entriesForLineupValidation(baseline, league), spent }
      );
      if (errors.length > 0) throw new CommissionerError(400, errors.join('; '));
      for (const entry of changed) {
        await client.query(
          `UPDATE "lineup_entries" SET "slot" = $1, "ir_attested" = $2, "updated_at" = now()
           WHERE "team_id" = $3 AND "season" = $4 AND "week" = $5 AND "player_id" = $6`,
          [entry.slot, entry.ir_attested, teamId, season, targetWeek, entry.player_id]
        );
      }
      // Like the manager path, a force-set governs this week FORWARD: weeks
      // materialized ahead of time already carry copies of the old state, so
      // the new state propagates - a granted attestation is planted into rows
      // still holding the stash (what the weekly copy-forward would have done
      // had those weeks materialized later), an ended one is swept out.
      // Earlier weeks keep their history.
      const attestedIds = [...new Set(changed
        .filter((entry) => entry.slot === 'IR' && entry.ir_attested)
        .map((entry) => entry.player_id))];
      const endedIds = [...new Set(changed
        .filter((entry) => !(entry.slot === 'IR' && entry.ir_attested))
        .map((entry) => entry.player_id))];
      if (attestedIds.length > 0) {
        await client.query(
          `UPDATE "lineup_entries" SET "ir_attested" = true, "updated_at" = now()
           WHERE "team_id" = $1 AND "season" = $2 AND "week" > $3
             AND "player_id" = ANY($4::int[]) AND "slot" = 'IR' AND NOT "ir_attested"`,
          [teamId, season, targetWeek, attestedIds]
        );
      }
      if (endedIds.length > 0) {
        await client.query(
          `UPDATE "lineup_entries" SET "ir_attested" = false, "updated_at" = now()
           WHERE "team_id" = $1 AND "season" = $2 AND "week" > $3
             AND "player_id" = ANY($4::int[]) AND "ir_attested"`,
          [teamId, season, targetWeek, endedIds]
        );
      }
      // A forced move out of IR leaves it in later weeks too, like the
      // manager's (#3377): a later week saved ahead of time still holds the
      // stash and would put him back in IR when it arrives.
      await benchLaterIrStashes(client, {
        teamId,
        season,
        week: targetWeek,
        playerIds: baseline
          .filter((before) => before.slot === 'IR' && byPlayer.get(before.player_id).slot !== 'IR')
          .map((before) => before.player_id),
      });
      await logTransaction(client, {
        leagueId,
        teamId,
        type: 'commissioner',
        detail: { action: 'force_set_lineup', teamId, week: targetWeek, updated: changed.length },
      });
      return { leagueId, teamId, week: targetWeek, updated: changed.length };
    }
  );
}

/** Manually override a matchup's scores (logged to the transaction log). */
async function adjustMatchupScore({ leagueId, userId, matchupId, homeScore, awayScore }) {
  return leagueWrite(
    { leagueId, label: 'adjustMatchupScore' },
    async ({ client, afterCommit }) => {
      const league = await requireCommissioner(client, { leagueId, userId });
      const matchupResult = await client.query(
        `SELECT "season", "week" FROM "matchups"
         WHERE "id" = $1 AND "league_id" = $2 FOR UPDATE`,
        [matchupId, leagueId]
      );
      const matchup = matchupResult.rows[0];
      if (!matchup) throw new CommissionerError(404, 'matchup not found in this league');
      assertManualCorrectionWindow({
        requestedSeason: matchup.season,
        requestedWeek: matchup.week,
        activeSeason: league.current_season,
        activeWeek: league.current_week,
        timestamp: new Date(),
      });
      const result = await client.query(
        `UPDATE "matchups" SET "home_score" = $1, "away_score" = $2, "score_overridden" = true
         WHERE "id" = $3 AND "league_id" = $4 RETURNING *`,
        [homeScore, awayScore, matchupId, leagueId]
      );
      await logTransaction(client, {
        leagueId,
        teamId: null,
        type: 'commissioner',
        detail: { action: 'adjust_score', matchupId, homeScore, awayScore },
      });
      // The weekly high score and the Recap follow a corrected final week, so queue them once the score has committed (#2750).
      afterCommit(() => settleFollowUpSvc.settleFollowUp({
        leagueId, season: matchup.season, week: matchup.week, mode: 'correction',
      }));
      return result.rows[0];
    }
  );
}

/** Freeze or unfreeze all roster transactions (adds, drops, waivers, trades). */
async function setTransactionsLocked({ leagueId, userId, locked }) {
  return leagueWrite(
    { leagueId, label: 'setTransactionsLocked' },
    async ({ client }) => {
      await requireCommissioner(client, { leagueId, userId });
      await client.query(
        `UPDATE "leagues" SET "transactions_locked" = $1, "updated_at" = now() WHERE "id" = $2`,
        [locked, leagueId]
      );
      await logTransaction(client, {
        leagueId,
        teamId: null,
        type: 'commissioner',
        detail: { action: locked ? 'lock_transactions' : 'unlock_transactions' },
      });
      return { leagueId, transactionsLocked: locked };
    }
  );
}

/**
 * Season rollover: archive final standings and the champion into
 * league_history, then reset the league for a new season. Rosters, draft picks,
 * draft queues, keepers, waivers, pending claims, trades and the draft schedule
 * all go; a new season opens with no draft date, so the scheduler cannot start
 * an empty draft. Historical matchups, lineups, and stats stay (keyed by season).
 */
async function rolloverSeason({ leagueId, userId }) {
  return leagueWrite(
    { leagueId, label: 'rolloverSeason' },
    async ({ client }) => {
      const league = await requireCommissioner(client, { leagueId, userId });
      if (league.season_status !== 'complete') {
        throw new CommissionerError(409, 'the season must be complete before rolling over');
      }
      const pickemOnly = isPickemOnly(league);
      const pickemResult = pickemOnly
        ? await pickemSeasonResultOf({ db: client, leagueId, season: league.current_season })
        : null;
      if (pickemResult?.outcome === PICKEM_RESULT_OUTCOME.MISSING) {
        throw new CommissionerError(
          409,
          `Pick'em season result is missing for league ${leagueId}, season ${league.current_season}`,
          {
            code: 'PICKEM_SEASON_RESULT_MISSING',
            leagueId,
            season: Number(league.current_season),
          }
        );
      }

      const teamsResult = await client.query(
        `SELECT "id", "name", "owner_id" FROM "teams" WHERE "league_id" = $1`,
        [leagueId]
      );

      let standings;
      let rosters;
      let championTeamId;
      let championUserId;
      let championAwarded = false;
      if (pickemOnly) {
        // A pick'em-only league has no matchups or rosters. Its current table is
        // archived as standings, while the immutable season result supplies the
        // complete historical champion set. Trophies remain display projections
        // and never participate in this decision.
        // The season's games are read on the pool, not this client: the recap
        // probe inside getSeasonSlate swallows a missing-table error, which
        // inside an open transaction would poison every statement after it.
        const seasonGames = await getSeasonSlate({ season: league.current_season });
        const final = await getPickemStandings({
          leagueId, season: league.current_season, db: client, games: seasonGames,
        });
        const teamByOwner = new Map(teamsResult.rows.map((team) => [team.owner_id, team]));
        // Build each archived row explicitly from Team identity plus the scoring
        // totals. Do NOT spread the pick'em standings row: it carries the manager
        // account join key (userId) and Team display fields (teamName/avatars)
        // that would freeze account identity into a member-visible snapshot
        // (#342, #115). A member whose Team is gone at rollover archives with
        // teamId/name null, which the client renders as "Former manager".
        standings = final.standings.map((row) => {
          const team = teamByOwner.get(row.userId);
          return {
            teamId: team ? team.id : null,
            name: team ? team.name : null,
            points: row.points,
            correct: row.correct,
            incorrect: row.incorrect,
            pushes: row.pushes,
            pending: row.pending,
            made: row.made,
            weekly: row.weekly,
            rank: row.rank,
          };
        });
        rosters = [];
        const firstChampion = pickemResult.outcome === PICKEM_RESULT_OUTCOME.CHAMPIONS
          ? pickemResult.champions[0]
          : null;
        const currentChampionTeam = firstChampion
          ? teamsResult.rows.find((team) => team.id === firstChampion.teamId)
          : null;
        championTeamId = currentChampionTeam ? currentChampionTeam.id : null;
        championUserId = currentChampionTeam ? currentChampionTeam.owner_id : null;
      } else {
        const matchupsResult = await client.query(
          `SELECT * FROM "matchups" WHERE "league_id" = $1 AND "season" = $2`,
          [leagueId, league.current_season]
        );
        standings = computeStandings(teamsResult.rows, matchupsResult.rows);
        const rostersResult = await client.query(
          `SELECT "team_players"."team_id", "team_players"."player_id",
                  "players"."name" AS "player_name", "players"."position",
                  "players"."nfl_team"
           FROM "team_players"
           JOIN "players" ON "players"."id" = "team_players"."player_id"
           WHERE "team_players"."league_id" = $1
           ORDER BY "team_players"."team_id", "team_players"."player_id"`,
          [leagueId]
        );
        rosters = rostersResult.rows;

        // The champion stands once Advance week settles the final: the champion
        // Trophy its follow-up awarded is the season's record, and rollover keeps
        // it. Only a season whose follow-up never ran decides from the final.
        // The award takes this lock before its reads and writes, so waiting here
        // reads the Trophy it committed, or decides first and the award reads
        // league_history and names the same Team. No cycle: the League row is taken
        // FOR NO KEY UPDATE and the award's FK check takes FOR KEY SHARE.
        const decided = decideChampion(matchupsResult.rows);
        if (decided) {
          await lockTwoKeyXact(client, leagueId, (league.current_season * 100) + decided.week);
        }
        const awardedChampion = await client.query(
          `SELECT "team_id" FROM "trophies"
           WHERE "league_id" = $1 AND "season" = $2 AND "week" = 0 AND "type" = 'champion'`,
          [leagueId, league.current_season]
        );
        if (awardedChampion.rows[0]) {
          championAwarded = true;
          championTeamId = Number(awardedChampion.rows[0].team_id);
        } else {
          // Champion: the decided final, else the top of the standings
          championTeamId = decided ? decided.teamId : (standings[0] ? standings[0].teamId : null);
        }
        championUserId =
          teamsResult.rows.find((team) => team.id === championTeamId)?.owner_id || null;
      }

      // The fantasy champion trophy is singular; pick'em champions are
      // multi-recipient rows already written by season completion, so they are
      // left exactly as they are. An awarded champion Trophy already stands.
      if (championTeamId && !pickemOnly && !championAwarded) {
        // The weekly trophy index is team-aware so both closest-game teams can
        // share a type. Champion remains singular: reached only with no champion
        // Trophy awarded, so this clears only a row a concurrent award wrote.
        await client.query(
          `DELETE FROM "trophies"
           WHERE "league_id" = $1 AND "season" = $2 AND "week" = 0 AND "type" = 'champion'`,
          [leagueId, league.current_season]
        );
        await client.query(
          `INSERT INTO "trophies" ("league_id", "team_id", "season", "week", "type", "label", "data")
           VALUES ($1, $2, $3, 0, 'champion', $4, '{}')
           ON CONFLICT ("league_id", "season", "week", "team_id", "type")
           DO UPDATE SET "team_id" = EXCLUDED."team_id", "label" = EXCLUDED."label"`,
          [leagueId, championTeamId, league.current_season, `${league.current_season} League Champion`]
        );
      }
      const awardsResult = await client.query(
        `SELECT "team_id", "season", "week", "type", "label", "data", "awarded_at"
         FROM "trophies" WHERE "league_id" = $1 AND "season" = $2
         ORDER BY "week", "type"`,
        [leagueId, league.current_season]
      );

      await client.query(
        `INSERT INTO "league_history"
           ("league_id", "season", "champion_team_id", "champion_user_id", "standings", "rosters", "awards", "pickem_result")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT ("league_id", "season")
         DO UPDATE SET "champion_team_id" = EXCLUDED."champion_team_id",
                       "champion_user_id" = EXCLUDED."champion_user_id",
                       "standings" = EXCLUDED."standings",
                       "rosters" = EXCLUDED."rosters",
                       "awards" = EXCLUDED."awards",
                       "pickem_result" = EXCLUDED."pickem_result"`,
        [
          leagueId,
          league.current_season,
          championTeamId,
          championUserId,
          JSON.stringify(standings),
          JSON.stringify(rosters),
          JSON.stringify(awardsResult.rows),
          pickemResult ? JSON.stringify(pickemResult) : null,
        ]
      );

      // Roster wipe plus the rest of the fantasy reset.
      // A pick'em-only league has none of it (ADR 0002: no roster-shaped writes).
      //
      // EXEMPT from the write gate, deliberately (#964). The gate answers "may
      // this Team acquire or release this player right now" - a question about
      // one Team and one player. The rollover's roster write is a single
      // league-wide statement that ends one season and begins another, not a
      // roster move by anybody: it deletes every roster row in the league in
      // one DELETE, with no per-player decision to gate. Every gate the release
      // direction has would also have to be bypassed to preserve today's
      // behaviour - the freeze most of all, since this same UPDATE clears
      // `transactions_locked` a few statements below, so a commissioner who froze
      // the league to close out a season would find the rollover refusing the
      // very write that unfreezes it. Gating it would therefore mean either
      // changing behaviour or adding a call that checks nothing, per player, over
      // a whole league's rosters. Neither is worth it, so this stays outside the
      // gate and the reason is recorded here rather than left as an omission.
      if (!pickemOnly) {
        await client.query(`DELETE FROM "team_players" WHERE "league_id" = $1`, [leagueId]);

        // The lineup follows the roster (#197). This is the one removal path
        // that prunes in a single bulk statement rather than player by player,
        // so the pairs it removed are derived from the roster read above
        // rather than being at hand. A path modelled on the other five - one
        // call beside one delete - would silently clean nothing here.
        //
        // It runs against the season being ARCHIVED (the league row is still
        // pre-rollover), which is the season those rows belong to. In practice
        // it removes little: a completed season's current week has played, so
        // the kickoff guard keeps its rows, and there is rarely a later week.
        for (const row of rosters) {
          await lineupService.removeLineupEntries(client, {
            league, teamId: row.team_id, playerId: row.player_id,
          });
        }

        // Teams lock before draft_queue rows, the order the queue save takes them
        // (PUT /api/draft/queue), so the two cannot deadlock. Autodraft is a
        // manager's setting and goes with the manager; a CPU-managed team
        // (owner_id NULL) keeps it. Ready and the timeout streak reset for all.
        await client.query(
          `UPDATE "teams"
           SET "faab_remaining" = $1, "draft_ready" = false, "consecutive_timeouts" = 0,
               "autodraft" = CASE WHEN "owner_id" IS NULL THEN "autodraft" ELSE false END,
               "updated_at" = now()
           WHERE "league_id" = $2`,
          [league.faab_budget, leagueId]
        );
        await client.query(`DELETE FROM "draft_picks" WHERE "league_id" = $1`, [leagueId]);
        await client.query(`DELETE FROM "draft_queue" WHERE "league_id" = $1`, [leagueId]);
        await client.query(`DELETE FROM "keepers" WHERE "league_id" = $1`, [leagueId]);
        await client.query(`DELETE FROM "waiver_players" WHERE "league_id" = $1`, [leagueId]);
        await client.query(
          `UPDATE "waiver_claims" SET "status" = 'cancelled', "updated_at" = now()
           WHERE "league_id" = $1 AND "status" = 'pending'`,
          [leagueId]
        );
        await client.query(
          `UPDATE "trades" SET "status" = 'cancelled', "updated_at" = now()
           WHERE "league_id" = $1 AND "status" IN ('pending', 'accepted')`,
          [leagueId]
        );
      }
      const newSeason = league.current_season + 1;
      await client.query(
        `UPDATE "leagues"
         SET "current_season" = $1, "current_week" = 1, "season_status" = 'regular',
             "draft_status" = 'pending', "current_pick" = 0, "draft_paused" = false,
             "pick_deadline_at" = NULL, "waivers_clear_at" = NULL,
             "transactions_locked" = false, "draft_date" = NULL, "draft_timezone" = NULL,
             "keeper_lock_at" = NULL, "draft_order_overrides" = NULL, "draft_reminder_stage" = 0,
             "draft_autostart_failed" = false, "updated_at" = now()
         WHERE "id" = $2`,
        [newSeason, leagueId]
      );
      await logTransaction(client, {
        leagueId,
        teamId: null,
        type: 'commissioner',
        detail: { action: 'season_rollover', archivedSeason: league.current_season, championTeamId },
      });
      await notifyLeague(client, {
        leagueId,
        type: 'season',
        message: pickemOnly
          ? "A new season has begun! Pick'em opens with the new NFL schedule."
          : 'A new season has begun! the draft is open to be scheduled.',
      });
      return { leagueId, archivedSeason: league.current_season, newSeason, championTeamId, championUserId };
    }
  );
}

/** Freeze or unfreeze a single team's roster moves (adds, drops, waivers, trades). */
async function setTeamLocked({ leagueId, userId, teamId, locked }) {
  return leagueWrite(
    { leagueId, label: 'setTeamLocked' },
    async ({ client }) => {
      // League row first, then Team (#2545).
      await requireCommissioner(client, { leagueId, userId });
      const result = await client.query(
        `UPDATE "teams" SET "locked" = $1, "updated_at" = now()
         WHERE "id" = $2 AND "league_id" = $3 RETURNING "id", "owner_id"`,
        [locked, teamId, leagueId]
      );
      if (!result.rows[0]) throw new CommissionerError(404, 'team not found in this league');
      await logTransaction(client, {
        leagueId,
        teamId,
        type: 'commissioner',
        detail: { action: locked ? 'lock_team' : 'unlock_team' },
      });
      await notify(client, {
        userId: result.rows[0].owner_id,
        leagueId,
        type: 'league',
        message: locked
          ? 'Your team was locked by the commissioner; roster moves are frozen until it is unlocked'
          : 'Your team was unlocked by the commissioner',
      });
      return { leagueId, teamId, locked };
    }
  );
}

/** Directly set a team's remaining FAAB budget (bypasses the normal only-decreases-on-win path). */
async function setTeamFaab({ leagueId, userId, teamId, faabRemaining }) {
  return leagueWrite(
    { leagueId, label: 'setTeamFaab' },
    async ({ client }) => {
      // League row first, then Team: the order the waiver run takes them (#2545).
      await requireCommissioner(client, { leagueId, userId });
      const result = await client.query(
        `UPDATE "teams" SET "faab_remaining" = $1, "updated_at" = now()
         WHERE "id" = $2 AND "league_id" = $3 RETURNING "id"`,
        [faabRemaining, teamId, leagueId]
      );
      if (!result.rows[0]) throw new CommissionerError(404, 'team not found in this league');
      await logTransaction(client, {
        leagueId,
        teamId,
        type: 'commissioner',
        detail: { action: 'set_faab', faabRemaining },
      });
      return { leagueId, teamId, faabRemaining };
    }
  );
}

/**
 * Force an add or drop on any team's behalf. The override is now an EXPLICIT
 * bypass set handed to the one write gate (#964), never the absence of a check
 * (#940 story 8): `COMMISSIONER_OVERRIDE` is `{freeze, team lock, waiver hold,
 * position cap}`, and roster capacity is deliberately NOT in it, so a forced
 * add gets no more room than any other add site (#97).
 *
 * That set was read out of this path's CODE, not out of the comment that used
 * to sit here. The old comment named the waiver hold, the league-wide lock and
 * the per-team lock and did not mention the position cap - which this path also
 * never enforced. Reproducing the comment rather than the code would have
 * silently ADDED a gate to the commissioner's override, so the position cap is
 * in the bypass set and there is a test per entry proving the set equals what
 * this path did before.
 *
 * A forced add also clears any pending waiver hold and claims for that player
 * so it can't be won out from under the new roster spot.
 *
 * Lock order is League then Team, the one order on every roster path:
 * the League write takes the League row FOR NO KEY UPDATE, the teams read takes
 * the Team row, and the gate's own re-check reads the row the write already holds.
 */
async function forceTransaction({ leagueId, userId, teamId, action, playerId }) {
  if (action !== 'add' && action !== 'drop') {
    throw new CommissionerError(400, "action must be 'add' or 'drop'");
  }
  return leagueWrite(
    { leagueId, label: 'forceTransaction' },
    async ({ client }) => {
      const league = await requireCommissioner(client, { leagueId, userId });
      // A forced move is a Roster move too: it waits for the draft (CONTEXT.md, #2748).
      if (league.draft_status !== 'complete') throw new CommissionerError(409, 'the draft is not complete');
      const teamResult = await client.query(
        `SELECT * FROM "teams" WHERE "id" = $1 AND "league_id" = $2 FOR UPDATE`,
        [teamId, leagueId]
      );
      const team = teamResult.rows[0];
      if (!team) throw new CommissionerError(404, 'team not found in this league');

      // "position" rides along for the gate's position-cap check - which this
      // path bypasses, but the argument is passed anyway so that removing
      // POSITION_CAP from the override set is a one-token change that works,
      // rather than one that silently checks a cap against `undefined`.
      const playerResult = await client.query(
        `SELECT "id", "name", "position" FROM "players" WHERE "id" = $1`,
        [playerId]
      );
      if (!playerResult.rows[0]) throw new CommissionerError(404, 'player not found');
      const playerName = playerResult.rows[0].name;

      if (action === 'add') {
        // The one Roster move writer with the explicit commissioner override
        // (#2535). Capacity is the one gate it does NOT bypass, so this call is
        // also what enforces the roster limit that used to be checked inline
        // right here - same question, same 409, same message, now asked by the
        // module that owns it.
        try {
          await rosterMove.add(client, {
            league,
            teamId,
            playerId,
            position: playerResult.rows[0].position,
            bypass: COMMISSIONER_OVERRIDE,
          });
        } catch (error) {
          if (error.code === '23505') {
            throw new CommissionerError(409, 'player is already rostered in this league; drop them first');
          }
          throw error;
        }
        await client.query(
          `DELETE FROM "waiver_players" WHERE "league_id" = $1 AND "player_id" = $2`,
          [leagueId, playerId]
        );
        const identityIds = (await loadIdentityIdsFor([playerId], client)).get(Number(playerId));
        const withdrawn = await client.query(
          `UPDATE "waiver_claims" SET "status" = 'cancelled', "updated_at" = now()
           FROM "teams"
           WHERE "teams"."id" = "waiver_claims"."team_id"
             AND "waiver_claims"."league_id" = $1 AND "waiver_claims"."player_id" = ANY($2)
             AND "waiver_claims"."status" = 'pending'
           RETURNING "waiver_claims"."id", "waiver_claims"."player_id", "teams"."owner_id"`,
          [leagueId, identityIds]
        );
        // The same notice an Undo drop gives: a claimant hears why his claim is gone.
        for (const claim of withdrawn.rows) {
          await notify(client, {
            userId: claim.owner_id,
            leagueId,
            type: 'waiver_result',
            message: 'Your waiver claim was withdrawn: the commissioner added the player to a roster.',
            data: { claimId: claim.id, playerId: claim.player_id },
          });
        }
      } else {
        // The release side runs through the same module with the same explicit
        // override. Every release-direction gate (the freeze and the Team lock)
        // is in that set, so this call refuses nothing today - and that is the
        // point: the override is stated in code rather than being the absence of
        // a check, and a release rule added to the module later is inherited here
        // by a deliberate decision instead of by an omission nobody notices.
        // A forced drop is undoable on the same hold as a manager drop, so the
        // module hands back what it interrupted and the hold records it (#197).
        const { stash, removed } = await rosterMove.drop(client, {
          league, teamId, playerId, undoable: true, bypass: COMMISSIONER_OVERRIDE,
        });
        if (removed === 0) throw new CommissionerError(404, 'player is not on that roster');
        await placeOnWaiversUndoable(client, { league, teamId, playerId, stash });
      }

      await logTransaction(client, {
        leagueId,
        teamId,
        type: 'commissioner',
        detail: { action: `force_${action}`, playerId, playerName },
      });
      await notify(client, {
        userId: team.owner_id,
        leagueId,
        type: 'league',
        message: action === 'add'
          ? `The commissioner added ${playerName} to your roster`
          : `The commissioner dropped ${playerName} from your roster`,
      });
      return { leagueId, teamId, action, playerId, playerName };
    }
  );
}

/**
 * Commissioner-initiated avatar removal — moderation, not the owner's own
 * reset (that's avatar.service.js's removeTeamAvatar, called from
 * team.router.js). Unlike a silent self-reset, this privately notifies the
 * affected owner via `notify` (never `notifyLeague`, which would broadcast
 * the moderation action to the whole league).
 */
async function removeTeamAvatar({ leagueId, userId, teamId }) {
  const { priorAvatar } = await leagueWrite(
    { leagueId, label: 'removeTeamAvatar' },
    async ({ client }) => {
      await requireCommissioner(client, { leagueId, userId });
      const teamResult = await client.query(
        `SELECT "owner_id", "avatar_url", "avatar_static_url" FROM "teams"
         WHERE "id" = $1 AND "league_id" = $2 FOR UPDATE`,
        [teamId, leagueId]
      );
      const team = teamResult.rows[0];
      if (!team) throw new CommissionerError(404, 'team not found in this league');
      const priorAvatar = { avatar_url: team.avatar_url, avatar_static_url: team.avatar_static_url };
      await client.query(
        `UPDATE "teams" SET "avatar_url" = NULL, "avatar_static_url" = NULL, "updated_at" = now()
         WHERE "id" = $1`,
        [teamId]
      );
      await logTransaction(client, {
        leagueId,
        teamId,
        type: 'commissioner',
        detail: { action: 'remove_team_avatar' },
      });
      await notify(client, {
        userId: team.owner_id,
        leagueId,
        type: 'league',
        message: 'Your team avatar was removed by the commissioner',
      });
      return { priorAvatar };
    }
  );
  // Storage-object cleanup runs AFTER leagueWrite resolves, so the
  // connection is already back in the pool (Ruling 3).
  void deleteAvatarObjects(priorAvatar);
  return { leagueId, teamId };
}

/**
 * Remove & ban: the commissioner takes a manager out of the league for good.
 * The same per-team rules as removeTeam apply (loadTeamToRemove). A
 * `league_bans` row then refuses that account admission on every join path
 * (leagueMembership.assertAdmissible), and what happens to the team depends on
 * whether the league is Removable:
 *
 * - Removable (pre-draft, or pick'em-only): the team is deleted, exactly as
 *   removeTeam deletes it.
 * - Not removable (the draft has started): deleting would rewrite the draft,
 *   rosters and schedule, so the team stays and becomes CPU-managed instead
 *   (owner_id NULL). Its open trades and pending waiver claims are cancelled,
 *   since nobody is left to answer or own them, and from then on the CPU sets
 *   its lineup (cpuLineup.service, a scheduler job).
 *
 * The ban also records a hash of the manager's email (emailBanHash), so a new
 * account on the same inbox is refused too, including a re-signup after the
 * account is deleted. Either way the banned manager loses any co-commissioner grant
 * and is told once. A team that is already CPU-managed has no manager to ban (409).
 * Returns `{ leagueId, teamId, outcome: 'removed' | 'cpu' }`.
 */
async function banTeam({ leagueId, userId, teamId }) {
  let ended = null;
  const result = await leagueWrite(
    { leagueId, label: 'banTeam' },
    async ({ client }) => {
      const league = await requireCommissioner(client, { leagueId, userId });
      const team = await loadTeamToRemove(client, { league, userId, teamId });
      if (team.owner_id == null) {
        throw new CommissionerError(409, 'that team is already managed by the CPU');
      }
      const managerId = team.owner_id;
      const userResult = await client.query(`SELECT "email" FROM "users" WHERE "id" = $1`, [managerId]);
      await client.query(
        `INSERT INTO "league_bans" ("league_id", "user_id", "email_hash", "team_name", "banned_by")
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("league_id", "user_id") DO NOTHING`,
        [leagueId, managerId, emailBanHash(userResult.rows[0] && userResult.rows[0].email), team.name, userId]
      );
      await client.query(
        `DELETE FROM "league_commissioners" WHERE "league_id" = $1 AND "user_id" = $2`,
        [leagueId, managerId]
      );
      const outcome = await settleDepartedTeam(client, { league, teamId });
      const removable = outcome === 'removed';
      await logTransaction(client, {
        leagueId,
        teamId: removable ? null : teamId,
        type: 'commissioner',
        detail: { action: 'ban_team', teamId, teamName: team.name, outcome },
      });
      await notify(client, {
        userId: managerId,
        leagueId,
        type: 'league',
        message: `You were removed from ${league.name} by the commissioner and can't rejoin`,
      });
      ended = { managerId, leagueName: league.name };
      return { leagueId, teamId, outcome };
    }
  );
  await endMembership(leagueId, ended);
  return result;
}

/**
 * What becomes of a team whose manager is gone, on the caller's transaction
 * (ADR 0068): deleted while the league is Removable, otherwise kept as a
 * CPU-managed team with its open trades and pending claims cancelled. Shared by
 * banTeam and account deletion. `league` is the full, locked league row.
 * Returns 'removed' | 'cpu'.
 */
async function settleDepartedTeam(client, { league, teamId }) {
  if (removability(league).removable) {
    await client.query(`DELETE FROM "teams" WHERE "id" = $1`, [teamId]);
    return 'removed';
  }
  await client.query(
    `UPDATE "teams" SET "owner_id" = NULL, "autodraft" = true, "updated_at" = now() WHERE "id" = $1`,
    [teamId]
  );
  await client.query(
    `UPDATE "trades" SET "status" = 'cancelled', "updated_at" = now()
     WHERE "league_id" = $1 AND "status" IN ('pending', 'accepted')
       AND ($2 IN ("proposing_team_id", "receiving_team_id"))`,
    [league.id, teamId]
  );
  await client.query(
    `UPDATE "waiver_claims" SET "status" = 'cancelled', "updated_at" = now()
     WHERE "team_id" = $1 AND "status" = 'pending'`,
    [teamId]
  );
  // A departing Team on the clock of an active, unpaused Draft re-arms that clock on the
  // Autodraft delay, so an untimed Draft cannot freeze behind a CPU-managed Team (#2764).
  if (league.draft_status === 'active' && !league.draft_paused) {
    const teams = await client.query(
      `SELECT "id", "draft_position" FROM "teams" WHERE "league_id" = $1
       ORDER BY "draft_position" NULLS LAST, "id"`,
      [league.id]
    );
    const onClock = teamForPick(league.current_pick, teams.rows, {
      rotation: league.draft_rotation,
      overrides: league.draft_order_overrides,
    });
    if (onClock && onClock.id === teamId) {
      // Lazy: pickClock.service loads this module's peers, so a top-level require cycles.
      const pickClock = require('./pickClock.service');
      await pickClock.onAutodraftToggled(client, { leagueId: league.id });
    }
  }
  return 'cpu';
}

/**
 * The league's bans, for a commissioner. Each is shown by the Team name it was
 * made against (Team identity, CONTEXT.md); the account is never served.
 */
const BAN_FIELDS = ['id', 'team_name', 'created_at'];
async function listBans({ leagueId, userId }) {
  await requireCommissioner(pool, { leagueId, userId });
  const result = await pool.query(
    `SELECT "id", "team_name", "created_at" FROM "league_bans"
     WHERE "league_id" = $1 ORDER BY "created_at" DESC, "id" DESC`,
    [leagueId]
  );
  return result.rows.map((row) => Object.fromEntries(BAN_FIELDS.map((key) => [key, row[key]])));
}

/**
 * Lift a ban: the account may join again by the ordinary paths. A CPU team the
 * ban created stays CPU-managed; lifting a ban never hands a team back.
 */
async function unban({ leagueId, userId, banId }) {
  await requireCommissioner(pool, { leagueId, userId });
  const result = await pool.query(
    `DELETE FROM "league_bans" WHERE "id" = $1 AND "league_id" = $2 RETURNING "team_name"`,
    [banId, leagueId]
  );
  if (!result.rows[0]) throw new CommissionerError(404, 'ban not found in this league');
  await logTransaction(pool, {
    leagueId,
    teamId: null,
    type: 'commissioner',
    detail: { action: 'unban', banId, teamName: result.rows[0].team_name },
  });
  return { leagueId, banId };
}

module.exports = {
  CommissionerError,
  removeTeam,
  banTeam,
  settleDepartedTeam,
  listBans,
  unban,
  forceSetLineup,
  adjustMatchupScore,
  setTransactionsLocked,
  rolloverSeason,
  setTeamLocked,
  setTeamFaab,
  forceTransaction,
  removeTeamAvatar,
};
