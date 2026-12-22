const { leagueWrite } = require('../modules/leagueWrite');
const { meetsMinimum } = require('./leagueSize');
const { DraftError } = require('./draftError');
const { startPlan } = require('./draftValidation.service');
const { isLeagueCommissioner } = require('./leagueRole.service');
const { assertFantasyLeagueRow } = require('./leagueType');
const { MARKET_FLOOR } = require('./adp.service');
const { appendLifecycleActivity, DRAFT_START } = require('./draftActivity');
const { openingWeek } = require('./openingWeek.service');
// The one write-time roster gate (#940). The keeper pre-fill is a roster write
// like any other and asks the same module, with the bypasses that reproduce
// what it has always done stated as an exact set (#965).
const { assertRosterWriteAllowed, ROSTER_GATE } = require('./rosterGate.service');
const { rosteredTwinId } = require('./playerIdentity.service');
// The one Draft room adapter (#745), injected the same way the Pick clock reads
// it: in the WORKER (scheduled autostart) its transport is the Redis emitter, so
// the draft_start activity and the state refresh below are published rather than
// silently dropped the way the old null-`io` registry path dropped them (ADR 0018).
const { getDraftRoomBroadcast } = require('../modules/draftRoomBroadcast');
// The Pick clock module owns arming (ADR 0018): the draft-started event fixes
// draft_rounds and arms the first open pick's clock in one statement.
const pickClock = require('./pickClock.service');

/**
 * Start a league's draft — the single entry point for every "start" trigger
 * (the commissioner's Instant Start button, the socket start event, and the
 * scheduled auto-start) so behavior can't drift between three copies of this
 * logic. `userId: null` means the caller is the scheduler, which bypasses the
 * owner check (there's no acting user).
 *
 * Locks the league row, re-validates via startPlan() (auction and stale
 * order-overrides/keepers both 409), pre-inserts any keeper picks, and arms
 * the first open pick's clock. Broadcasts the resulting draft:state on success.
 */
async function startDraft({ leagueId, userId = null, within }) {
  // leagueWrite owns the League lock, the transaction close and the after-commit
  // queue (ADR 0070). `within` is the scheduled start's own League write: the start
  // then runs on that client and locks nothing itself, so the League row locks once.
  const { pickDeadlineAt } = await leagueWrite({ leagueId, label: 'draft-start', within }, async ({ client, league, afterCommit }) => {
    // The deadline the start armed, carried out to the caller (null for a
    // keeper-complete or untimed start). The WORKER's scheduled-autostart caller
    // arms an in-process expiry timer for it (#615); it is deliberately NOT armed
    // here, because startDraft also runs on the manual-start API path, where in
    // production no timer registry exists (ADR 0018).
    let pickDeadlineAt = null;

    if (!league) throw new DraftError(404, 'league not found');
    // A pick'em-only league has no draft. Checked here, under the lock, so
    // the socket start event and the scheduler cannot bypass the route guard.
    assertFantasyLeagueRow(league);
    if (userId != null && !(await isLeagueCommissioner(client, leagueId, userId))) {
      throw new DraftError(403, 'only the commissioner can start this draft');
    }
    if (league.draft_status !== 'pending') {
      throw new DraftError(409, 'draft already started');
    }

    const teamsResult = await client.query(
      // "name" rides along for the Draft-activity actor snapshot (#437): the
      // draft_start entry attributes the start to the acting commissioner's
      // Team, resolved from this already-loaded list rather than a second read.
      `SELECT "id", "name", "owner_id", "draft_position", "autodraft", "locked" FROM "teams"
       WHERE "league_id" = $1 ORDER BY "draft_position" NULLS LAST, "id"`,
      [leagueId]
    );
    const teams = teamsResult.rows;
    // The acting commissioner's Team, or null when there is no manager behind
    // the start (the scheduler passes userId null) or the commissioner holds no
    // team in this league. A null actor is recorded as null, never fabricated
    // (#437 AC5). Only the Team id + name are carried on, never the owner
    // account; activityEntryOf then shapes them under the frozen identity keys.
    const actorRow = userId == null ? null : teams.find((t) => t.owner_id === userId);
    const actorTeam = actorRow ? { id: actorRow.id, name: actorRow.name } : null;
    if (!meetsMinimum(teams.length, league.min_teams)) {
      throw new DraftError(409, `need at least ${league.min_teams} teams to start the draft (currently ${teams.length})`);
    }

    // The market gate (#747, decision 7): refuse to start when fewer than
    // MARKET_FLOOR players carry an ADP. Without a loaded market, autopicks
    // silently fall back to last season's points, so start is refused HERE -
    // where a human is present and can run the sync - for every trigger
    // (manual, socket, and, as a backstop, the scheduler). The scheduler
    // normally refuses earlier with its own 'no_market' action; this is the
    // invariant that also catches a market that thinned after that check.
    const market = await client.query(
      `SELECT COUNT(*)::int AS n FROM "players" WHERE "adp" IS NOT NULL`
    );
    const marketCount = market.rows[0].n;
    if (marketCount < MARKET_FLOOR) {
      throw new DraftError(
        409,
        `The player market has not loaded (${marketCount} of ${MARKET_FLOOR} players carry an ADP), `
          + "so autopicks would fall back to last season's points. "
          + 'Ask your admin to run the ADP sync, then start the draft.'
      );
    }

    let keepers = [];
    if (league.keepers_enabled) {
      const keepersResult = await client.query(
        `SELECT "team_id", "player_id", "draft_round" FROM "keepers" WHERE "league_id" = $1`,
        [leagueId]
      );
      keepers = keepersResult.rows;
    }

    const plan = startPlan(league, teams, keepers);
    if (plan.error) {
      throw new DraftError(plan.error.status, plan.error.message);
    }

    // Opening week (ADR 0071): a League whose every regular-season week has kicked off
    // has no week to open, so its draft waits for next season. Refused before any write.
    const opening = await openingWeek(client, { regularSeasonWeeks: league.regular_season_weeks });
    if (!opening.open) {
      throw new DraftError(409, "Every regular-season week of this NFL season has already kicked off. Schedule this League's draft for next season.");
    }

    // The Team count freezes with the draft, so a playoff Teams setting above it is lowered
    // to it in this write: every reader of the setting then agrees with the bracket (#3570).
    if (teams.length < league.playoff_teams) {
      await client.query(`UPDATE "leagues" SET "playoff_teams" = $1 WHERE "id" = $2`, [teams.length, leagueId]);
    }

    // The one roster-add site that skips rosterCapacity (#97): keepers are
    // bounded by validateKeepers (count and round within the draft roster
    // size, capacity's floor) and only run from draft_status 'pending', so
    // the pre-fill can never exceed capacity by construction.
    //
    // That skip is now an EXPLICIT bypass rather than an omission (#965), and
    // so is every other one. The set is all five, which is to say this call
    // refuses nothing today - deliberately, because a draft start must behave
    // exactly as it did:
    //
    // - CAPACITY, the documented skip above. Keeper validation is the bound.
    // - POSITION_CAP. Keepers are bounded by count and round, never by
    //   position; enforcing a cap here would refuse a keeper set a
    //   commissioner already approved, at draft start, with no way to proceed.
    // - WAIVER_HOLD, a no-op in any case: the gate only asks it of a completed
    //   draft, and this runs from 'pending'.
    // - TEAM_LOCK. A commissioner-locked team still gets its keepers; the lock
    //   stops that manager's own roster moves, not the league's draft starting.
    // - FREEZE. Same reading as the Pick commit (#965, pick.service.js): the
    //   freeze is the transaction lock and a draft-phase roster write is not a
    //   transaction. It matters more here, because startDraft is also the
    //   WORKER's scheduled autostart: a frozen league would silently fail to
    //   start its scheduled draft, once per tick, with nobody watching.
    //
    // The value of the call is that the decision is written down and a future
    // release-direction or acquire-direction rule is inherited here by choice.
    for (const keeperPick of plan.keeperPicks) {
      await assertRosterWriteAllowed(client, {
        leagueId,
        teamId: keeperPick.teamId,
        direction: 'acquire',
        playerId: keeperPick.playerId,
        bypass: [
          ROSTER_GATE.FREEZE,
          ROSTER_GATE.TEAM_LOCK,
          ROSTER_GATE.CAPACITY,
          ROSTER_GATE.POSITION_CAP,
          ROSTER_GATE.WAIVER_HOLD,
        ],
      });
      // The second-id guard (#3203). This loop writes the roster itself, not through
      // rosterMove.add, so it asks the guard here, before either insert (#3304).
      if ((await rosteredTwinId(client, { leagueId, playerId: keeperPick.playerId })) !== null) {
        throw new DraftError(409, 'player is already rostered in this league');
      }
      await client.query(
        `INSERT INTO "draft_picks" ("league_id", "team_id", "player_id", "pick_number", "is_keeper")
         VALUES ($1, $2, $3, $4, true)`,
        [leagueId, keeperPick.teamId, keeperPick.playerId, keeperPick.pickNumber + 1]
      );
      await client.query(
        `INSERT INTO "team_players" ("league_id", "team_id", "player_id")
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [leagueId, keeperPick.teamId, keeperPick.playerId]
      );
    }

    if (plan.autodraftAll) {
      await client.query(`UPDATE "teams" SET "autodraft" = true WHERE "league_id" = $1`, [leagueId]);
    }

    // The draft started: append the authoritative draft_start activity from
    // this same transaction (#437 AC1), attributed to the acting commissioner's
    // Team (null for a scheduler start, #437 AC5). Collected and broadcast after
    // COMMIT so a rolled-back start emits nothing.
    const activities = [];
    activities.push(await appendLifecycleActivity(client, { leagueId, kind: DRAFT_START, team: actorTeam }));

    if (plan.firstOpenPick === null) {
      // Every roster slot was pre-filled by keepers, so the draft is over before a
      // single live pick. The Pick clock step completes it (ADR 0018), the same step a
      // Pick ends on, and fixes draft_rounds too (ADR 0005).
      const slot = await pickClock.onSlotTaken(client, {
        leagueId,
        league,
        teams,
        rotationOpts: { rotation: league.draft_rotation, overrides: league.draft_order_overrides },
        fromInclusive: 0,
        rounds: plan.rounds,
      });
      pickDeadlineAt = slot.pickDeadlineAt;
      // The completion entry rides the start's activities, after the draft_start entry.
      activities.push(slot.completion);
    } else {
      // Fix draft_rounds once, from Draft roster size at this instant (ADR
      // 0005). commitPick's completion check and every other active/completed
      // read use this stored value from here on; none of them call
      // draftRosterSize() again for this league.
      pickDeadlineAt = await pickClock.onDraftStarted(client, {
        leagueId, currentPick: plan.firstOpenPick,
        clockSeconds: plan.firstClockSeconds, rounds: plan.rounds,
      });
    }

    // Broadcast only after COMMIT (queued on the write), through the one Draft room
    // adapter (#745), so the WORKER's scheduled autostart publishes these too. The
    // adapter reports its own failures and never throws, so a post-commit transport
    // blip cannot undo a started draft.
    afterCommit(async () => {
      const broadcast = getDraftRoomBroadcast();
      await broadcast.stateChanged(leagueId);
      for (const entry of activities) await broadcast.activityAppended(leagueId, entry);
    });
    return { activities, pickDeadlineAt };
  });

  return { leagueId, pickDeadlineAt };
}

module.exports = { startDraft };
