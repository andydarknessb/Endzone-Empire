/**
 * Disposable-Postgres proof of the kickoff claim hold (#3215).
 *
 * A claim on a Player whose NFL team has kicked off is refused by no check, so
 * submitClaim accepts it. Until #3215 it wrote no waiver_players row, and the
 * only writer of that row is the scheduler's kickoff tick: processing then read
 * the claim as due now and awarded it before the week clear. submitClaim now
 * writes the row the tick would write (the week's last kickoff plus the waiver
 * period), so processing holds the claim on both entry points until the clear.
 *
 * One world, run in order:
 *   1. submit writes the hold row at the week clear, to the second
 *   2. processWaivers before the clear: claim still pending, P not rostered
 *   3. processAllDueWaivers (the scheduler's entry) before the clear: same
 *   4. after the clear: processing awards the claim
 *   5. a Player with no kickoff under a blanket window: no hold row at submit
 *
 * Gated exactly like the other *.pg.test.js files: PG_TESTS=1 (or
 * WAIVER_KICKOFF_CLAIM_HOLD_PG_TESTS=1) must be set and every DATABASE_URL*
 * variable must be ABSENT, so a stray local run can never touch the shared
 * production database. nfl_games and players are global tables that the League
 * CASCADE does not reach, so the after hook deletes this file's games by season
 * and its players by id.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.WAIVER_KICKOFF_CLAIM_HOLD_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('waiver kickoff claim hold PG tests (skipped: set PG_TESTS=1 or WAIVER_KICKOFF_CLAIM_HOLD_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('waiver kickoff claim hold PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else {
  const pool = require('../modules/pool');
  const waiver = require('../services/waiver.service');
  // processWaivers and processAllDueWaivers refresh roster availability through the
  // Draft room broadcast (#745), which throws when nothing is registered.
  const { registerRecordingBroadcast } = require('./helpers/recordingBroadcast');
  registerRecordingBroadcast();

  // A season no other pg file seeds games for: nfl_games is global.
  const SEASON = 2110;
  const CURRENT_WEEK = 5;
  const PERIOD_HOURS = 48;
  const KICKED_OFF = 'WKO'; // kicked off an hour ago: P's team
  const NO_GAME = 'WKN'; // no nfl_games row this week: P2's team

  const userIds = [];
  const playerIds = [];
  let leagueId = null;
  const world = {};

  const one = async (text, params) => (await pool.query(text, params)).rows[0];
  const seedPlayer = async (name, nflTeam) => {
    const row = await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ($1, 'RB', $2) RETURNING "id"`,
      [name, nflTeam]
    );
    playerIds.push(row.id);
    return row.id;
  };
  const holdRow = async (playerId) => (await one(
    `SELECT "available_at" FROM "waiver_players" WHERE "league_id" = $1 AND "player_id" = $2`,
    [leagueId, playerId]
  )) ?? null;
  const claimOf = (claimId) => one(`SELECT "status" FROM "waiver_claims" WHERE "id" = $1`, [claimId]);
  const rosterTeamOf = async (playerId) => (await one(
    `SELECT "team_id" FROM "team_players" WHERE "league_id" = $1 AND "player_id" = $2`,
    [leagueId, playerId]
  ))?.team_id ?? null;

  test.before(async () => {
    for (const n of [1, 2]) {
      const u = await one(
        `INSERT INTO "users" ("username", "email", "password")
         VALUES ($1, $2, 'x') RETURNING "id"`,
        [`wkch_pg_${n}`, `wkch-pg-${n}@example.invalid`]
      );
      userIds.push(u.id);
    }
    leagueId = (await one(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week",
                              "roster_limit", "ir_slots", "waiver_period_hours", "draft_status",
                              "waiver_type", "waivers_clear_at")
       VALUES ('PG Kickoff Claim Hold', $1, 'wkch01', $2, $3, 10, 0, $4, 'complete', 'priority', NULL)
       RETURNING "id"`,
      [userIds[0], SEASON, CURRENT_WEEK, PERIOD_HOURS]
    )).id;
    world.claimant = (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority")
       VALUES ($1, $2, 'PG Claimant', 1) RETURNING "id"`,
      [leagueId, userIds[0]]
    )).id;
    await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority")
       VALUES ($1, $2, 'PG Other', 2) RETURNING "id"`,
      [leagueId, userIds[1]]
    );
    world.p = await seedPlayer('WKCH Kicked Player', KICKED_OFF);
    world.p2 = await seedPlayer('WKCH Clear Player', NO_GAME);
    // The week's only kickoff: the week clear is this kickoff plus the waiver period.
    await pool.query(
      `INSERT INTO "nfl_games" ("season", "week", "nfl_team", "opponent", "kickoff_at")
       VALUES ($1, $2, $3, 'WKX', now() - interval '1 hour')`,
      [SEASON, CURRENT_WEEK, KICKED_OFF]
    );
  });

  test.after(async () => {
    if (leagueId) await pool.query('DELETE FROM "leagues" WHERE "id" = $1', [leagueId]);
    await pool.query('DELETE FROM "nfl_games" WHERE "season" = $1', [SEASON]);
    if (playerIds.length) await pool.query('DELETE FROM "players" WHERE "id" = ANY($1)', [playerIds]);
    if (userIds.length) await pool.query('DELETE FROM "users" WHERE "id" = ANY($1)', [userIds]);
    await pool.end();
  });

  test('submit writes the kickoff hold row at the week clear, so processing has a row to hold on', async () => {
    const claim = await waiver.submitClaim({
      leagueId, userId: userIds[0], playerId: world.p, dropPlayerId: null, bid: 0,
    });
    world.claim = claim.id;

    const kickoff = await one(
      `SELECT MAX("kickoff_at") AS "at" FROM "nfl_games" WHERE "season" = $1 AND "week" = $2`,
      [SEASON, CURRENT_WEEK]
    );
    const rows = (await pool.query(
      `SELECT "available_at" FROM "waiver_players" WHERE "league_id" = $1 AND "player_id" = $2`,
      [leagueId, world.p]
    )).rows;
    assert.equal(rows.length, 1);
    assert.equal(
      new Date(rows[0].available_at).getTime(),
      new Date(kickoff.at).getTime() + PERIOD_HOURS * 60 * 60 * 1000
    );
  });

  test('processWaivers before the clear leaves the claim pending and P unrostered', async () => {
    const manifest = await waiver.processWaivers({ leagueId });
    assert.equal(manifest.processed, 0);
    assert.equal((await claimOf(world.claim)).status, 'pending');
    assert.equal(await rosterTeamOf(world.p), null);
  });

  test('processAllDueWaivers before the clear, the scheduler entry, leaves the claim pending', async () => {
    await waiver.processAllDueWaivers();
    assert.equal((await claimOf(world.claim)).status, 'pending');
    assert.equal(await rosterTeamOf(world.p), null);
  });

  test('after the clear, processing awards the claim and P joins the claimant roster', async () => {
    await pool.query(
      `UPDATE "waiver_players" SET "available_at" = now() - interval '1 minute'
       WHERE "league_id" = $1 AND "player_id" = $2`,
      [leagueId, world.p]
    );
    await waiver.processWaivers({ leagueId });
    assert.equal((await claimOf(world.claim)).status, 'won');
    assert.equal(await rosterTeamOf(world.p), world.claimant);
  });

  test('a Player with no kickoff under a blanket window gets no hold row at submit', async () => {
    await pool.query(
      `UPDATE "leagues" SET "waivers_clear_at" = now() + interval '1 day' WHERE "id" = $1`,
      [leagueId]
    );
    const claim = await waiver.submitClaim({
      leagueId, userId: userIds[0], playerId: world.p2, dropPlayerId: null, bid: 0,
    });
    assert.equal(claim.status, 'pending');
    assert.equal(await holdRow(world.p2), null);
  });
}
