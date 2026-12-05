/**
 * Disposable-Postgres proof that both waiver due reads take the shared Clear time
 * (#3218, the #3196 Ruling).
 *
 * A pending claim is due once its Player's Clear time has passed. The Clear time is
 * the later of his own unexpired waiver row and the League's blanket window while he
 * is unrostered, and null for a rostered Player (CLEAR_TIME_SQL). Until #3218 both
 * due reads took COALESCE(own row, blanket, now()), so an expired row won over a
 * later blanket and the claim was awarded at the row.
 *
 * Each case is its own League, so one case's expired rows and blanket windows never
 * reach another case's due read:
 *   1a  processWaivers: row expired, blanket later -> pending; blanket past -> won
 *   1b  processAllDueWaivers (the scheduler entry): row expired, blanket later -> pending
 *   1c  guards: row later, blanket past -> pending; row and blanket past -> won
 *   1d  a Player another team rosters, blanket later: processAllDueWaivers resolves
 *       the claim invalid and he stays on that roster
 *
 * Gated exactly like the other *.pg.test.js files: PG_TESTS=1 (or
 * WAIVER_CLEAR_TIME_DUE_PG_TESTS=1) must be set and every DATABASE_URL* variable
 * must be ABSENT, so a stray local run can never touch the shared production
 * database. Players are global, so the after hook deletes this file's players by id.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.WAIVER_CLEAR_TIME_DUE_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('waiver clear time due PG tests (skipped: set PG_TESTS=1 or WAIVER_CLEAR_TIME_DUE_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('waiver clear time due PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else {
  const pool = require('../modules/pool');
  const waiver = require('../services/waiver.service');
  // processWaivers and processAllDueWaivers refresh roster availability through the
  // Draft room broadcast (#745), which throws when nothing is registered.
  const { registerRecordingBroadcast } = require('./helpers/recordingBroadcast');
  registerRecordingBroadcast();

  const userIds = [];
  const playerIds = [];
  const leagueIds = [];
  let seq = 0;

  const one = async (text, params) => (await pool.query(text, params)).rows[0];
  const claimOf = (claimId) => one(`SELECT "status" FROM "waiver_claims" WHERE "id" = $1`, [claimId]);
  const rosterTeamOf = async (leagueId, playerId) => (await one(
    `SELECT "team_id" FROM "team_players" WHERE "league_id" = $1 AND "player_id" = $2`,
    [leagueId, playerId]
  ))?.team_id ?? null;

  // One League with a claimant (priority 1) and another team (priority 2). The blanket
  // window and the Player's own row are SQL intervals from now(), or null for none.
  // The claim is inserted directly, not through submitClaim, so no kickoff row is written.
  async function world({ blanket, row = null, rostered = false, playerId: reuse = null }) {
    seq += 1;
    const leagueId = (await one(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week",
                              "roster_limit", "ir_slots", "waiver_period_hours", "draft_status",
                              "waiver_type", "waivers_clear_at")
       VALUES ($1, $2, $3, 2111, 5, 10, 0, 48, 'complete', 'priority', now() + $4::interval)
       RETURNING "id"`,
      [`PG Clear Time Due ${seq}`, userIds[0], `wcld${seq}`, blanket]
    )).id;
    leagueIds.push(leagueId);
    const claimant = (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority")
       VALUES ($1, $2, 'CTD Claimant', 1) RETURNING "id"`,
      [leagueId, userIds[0]]
    )).id;
    const other = (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority")
       VALUES ($1, $2, 'CTD Other', 2) RETURNING "id"`,
      [leagueId, userIds[1]]
    )).id;
    const playerId = reuse ?? (await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ($1, 'RB', 'WCD') RETURNING "id"`,
      [`WCLD Player ${seq}`]
    )).id;
    if (reuse === null) playerIds.push(playerId);
    if (row !== null) {
      await pool.query(
        `INSERT INTO "waiver_players" ("league_id", "player_id", "available_at") VALUES ($1, $2, now() + $3::interval)`,
        [leagueId, playerId, row]
      );
    }
    if (rostered) {
      await pool.query(
        `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
        [leagueId, other, playerId]
      );
    }
    const claimId = (await one(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "drop_player_id", "bid", "claim_order")
       VALUES ($1, $2, $3, NULL, 0, 1) RETURNING "id"`,
      [leagueId, claimant, playerId]
    )).id;
    return { leagueId, claimant, other, playerId, claimId };
  }

  test.before(async () => {
    for (const n of [1, 2]) {
      const u = await one(
        `INSERT INTO "users" ("username", "email", "password")
         VALUES ($1, $2, 'x') RETURNING "id"`,
        [`wcld_pg_${n}`, `wcld-pg-${n}@example.invalid`]
      );
      userIds.push(u.id);
    }
  });

  test.after(async () => {
    if (leagueIds.length) await pool.query('DELETE FROM "leagues" WHERE "id" = ANY($1)', [leagueIds]);
    if (playerIds.length) await pool.query('DELETE FROM "players" WHERE "id" = ANY($1)', [playerIds]);
    if (userIds.length) await pool.query('DELETE FROM "users" WHERE "id" = ANY($1)', [userIds]);
    await pool.end();
  });

  test('1a: a row earlier than a later blanket holds the claim in processWaivers until the blanket clears', async () => {
    const w = await world({ blanket: '1 hour', row: '-1 hour' });
    const manifest = await waiver.processWaivers({ leagueId: w.leagueId });
    assert.equal(manifest.processed, 0);
    assert.equal((await claimOf(w.claimId)).status, 'pending');
    assert.equal(await rosterTeamOf(w.leagueId, w.playerId), null);

    // The second half rules out a fix that holds the claim forever.
    await pool.query(`UPDATE "leagues" SET "waivers_clear_at" = now() - interval '1 minute' WHERE "id" = $1`, [w.leagueId]);
    await waiver.processWaivers({ leagueId: w.leagueId });
    assert.equal((await claimOf(w.claimId)).status, 'won');
    assert.equal(await rosterTeamOf(w.leagueId, w.playerId), w.claimant);
  });

  test('1b: the same seed through processAllDueWaivers, the scheduler entry, holds the claim', async () => {
    const w = await world({ blanket: '1 hour', row: '-1 hour' });
    await waiver.processAllDueWaivers();
    assert.equal((await claimOf(w.claimId)).status, 'pending');
    assert.equal(await rosterTeamOf(w.leagueId, w.playerId), null);
  });

  test('1c: a row later than an expired blanket holds the claim (blanket-wins is wrong)', async () => {
    const w = await world({ blanket: '-1 hour', row: '1 hour' });
    await waiver.processWaivers({ leagueId: w.leagueId });
    assert.equal((await claimOf(w.claimId)).status, 'pending');
  });

  test('1c: a row and a blanket both past award the claim (never-clears is wrong)', async () => {
    const w = await world({ blanket: '-1 hour', row: '-2 hours' });
    await waiver.processWaivers({ leagueId: w.leagueId });
    assert.equal((await claimOf(w.claimId)).status, 'won');
    assert.equal(await rosterTeamOf(w.leagueId, w.playerId), w.claimant);
  });

  test('1d: a Player another team rosters is due at once, so processAllDueWaivers resolves the claim invalid', async () => {
    const w = await world({ blanket: '1 hour', rostered: true });
    await waiver.processAllDueWaivers();
    assert.equal((await claimOf(w.claimId)).status, 'invalid');
    assert.equal(await rosterTeamOf(w.leagueId, w.playerId), w.other);
  });

  test('1e: a Player rostered in another League is not rostered here, so the claim here stays pending', async () => {
    const elsewhere = await world({ blanket: '1 hour', rostered: true });
    const here = await world({ blanket: '1 hour', playerId: elsewhere.playerId });
    await waiver.processAllDueWaivers();
    // Called directly too: the scheduler's list never reaches this League, so only this run reads its roster join.
    await waiver.processWaivers({ leagueId: here.leagueId });
    assert.equal((await claimOf(here.claimId)).status, 'pending');
    assert.equal(await rosterTeamOf(here.leagueId, here.playerId), null);
    assert.equal(await rosterTeamOf(elsewhere.leagueId, elsewhere.playerId), elsewhere.other);
  });
}
