/**
 * Disposable-Postgres test for `placeOnWaivers`'s ON CONFLICT clause (#1375,
 * ADR 0043, review f1): the greater-of clear time and the never-touched
 * dropping-team/interrupted-stash columns are both encoded in the SQL text
 * itself (`waiver.service.js`), not in application logic, so a mocked unit
 * test can only prove that some function it trusts to implement the rule
 * behaves as expected - the fake pool's own handler re-implements the rule
 * in JS and is blind to the real SET clause. Only a real conflict on a real
 * Postgres row proves the SQL does what the docblock says.
 *
 * What it proves, in order:
 *   1. Two writes to the SAME (league, player) row, in EITHER order, leave
 *      `available_at` at the LATER of the two instants - never the more
 *      recent WRITE, the greater VALUE.
 *   2. A kickoff tick's write (`keepExistingDrop`), conflicting with a row a
 *      drop already wrote, leaves the dropping team, `created_at` and the
 *      interrupted stash exactly as the drop set them.
 *   3. A drop on a row another drop wrote rewrites all of them: the second
 *      Team names the row, its `created_at` moves forward, and the first
 *      drop's stash does not survive (#3260).
 *   4. A re-drop by another Team takes the undo through the real `undoDrop`:
 *      the first Team is refused, the second Team's undo succeeds, and a
 *      kickoff tick between the two leaves the second Team's row alone (#3260).
 *
 * Red-tell (verified by hand while writing this file, not automated here):
 * making the tick's write take EXCLUDED for the drop columns (the flag ignored)
 * turns test 2 red; making a drop keep the existing row (the flag always true)
 * turns tests 3 and 4 red. The pre-#1375 base (`"dropped_by_team_id" =
 * EXCLUDED."dropped_by_team_id"`, no CASE) also turns test 1 red, since it
 * always takes EXCLUDED.
 *
 * Runs ONLY where a disposable Postgres is available, gated twice: PG_TESTS=1
 * (or its own PLACE_ON_WAIVERS_PG_TESTS=1) must be set to exactly '1', and
 * every DATABASE_URL* variable must be ABSENT - this file's own pool and the
 * service pool (server/modules/pool) both build their connection from PG*
 * variables only when no DATABASE_URL is present, so a stray local run can
 * never touch the shared production database. Mirrors
 * rosterDropLockOrder.pg.test.js's gating exactly.
 *
 * Discovery is by glob: scripts/run-pg-tests.js runs every
 * server/test/*.pg.test.js, so naming this file *.pg.test.js is the whole of
 * the wiring. It seeds and deletes its own league (a CASCADE removes its
 * teams and waiver_players rows) and its own players, since the players
 * table is global and the league CASCADE does not reach it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.PLACE_ON_WAIVERS_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('placeOnWaivers ON CONFLICT PG tests (skipped: set PG_TESTS=1 or PLACE_ON_WAIVERS_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('placeOnWaivers ON CONFLICT PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else {
  const pg = require('pg');
  const pool = new pg.Pool({
    host: process.env.PGHOST || '127.0.0.1',
    port: Number(process.env.PGPORT) || 5432,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    max: 2,
  });
  // The real code under test, connecting through server/modules/pool, which
  // reads the same PG* variables when no DATABASE_URL is present.
  const { placeOnWaivers, placeOnWaiversForPlayers } = require('../services/waiver.service');
  const { undoDrop } = require('../services/draft.service');
  const modulePool = require('../modules/pool');

  // A season of its own: nothing here reads nfl_games, but the undo's bench
  // writes lineup entries for this season, so the value must not collide with
  // another suite's seed rows.
  const SEASON = 2096;
  const CURRENT_WEEK = 2;

  let ownerId = null;
  let leagueId = null;
  let teamId = null;
  let playerId = null;
  let secondOwnerId = null;

  // node-pg hands back created_at as a millisecond Date; the ordering checks compare microsecond text.
  async function currentRow() {
    const result = await pool.query(
      `SELECT "available_at", "dropped_by_team_id", "created_at", "interrupted_slot", "interrupted_ir_attested", to_char("created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS "created_at_us"
       FROM "waiver_players" WHERE "league_id" = $1 AND "player_id" = $2`,
      [leagueId, playerId]
    );
    return result.rows[0] || null;
  }

  async function clearHold() {
    await pool.query(`DELETE FROM "waiver_players" WHERE "league_id" = $1 AND "player_id" = $2`, [leagueId, playerId]);
  }

  test.before(async () => {
    const users = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('pow_owner', 'pow-owner@example.invalid', 'x')
       RETURNING "id"`
    );
    ownerId = users.rows[0].id;

    const league = await pool.query(
      `INSERT INTO "leagues"
         ("name", "owner_id", "invite_code", "current_season", "current_week",
          "roster_limit", "ir_slots", "waiver_period_hours", "draft_status")
       VALUES ('PG Place On Waivers', $1, 'pow001', $2, $3, 10, 0, 24, 'complete')
       RETURNING "id"`,
      [ownerId, SEASON, CURRENT_WEEK]
    );
    leagueId = league.rows[0].id;

    const team = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Dropper') RETURNING "id"`,
      [leagueId, ownerId]
    );
    teamId = team.rows[0].id;

    const player = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team")
       VALUES ('PG Waiver Player', 'RB', 'POW') RETURNING "id"`
    );
    playerId = player.rows[0].id;
  });

  test.afterEach(clearHold);

  test.after(async () => {
    await clearHold();
    if (leagueId != null) await pool.query(`DELETE FROM "leagues" WHERE "id" = $1`, [leagueId]);
    if (playerId != null) await pool.query(`DELETE FROM "players" WHERE "id" = $1`, [playerId]);
    if (ownerId != null) await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [ownerId]);
    if (secondOwnerId != null) await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [secondOwnerId]);
    await pool.end();
    await modulePool.end();
  });

  test('ON CONFLICT keeps the greater of two clears, whichever order they are written in', async () => {
    const earlier = new Date('2026-09-14T18:00:00Z');
    const later = new Date('2026-09-16T23:15:00Z');

    // Later write first, then an earlier one: the earlier write must not
    // move the clear backward.
    await placeOnWaivers(pool, { leagueId, playerId, waiverPeriodHours: 24, availableAt: later });
    await placeOnWaivers(pool, { leagueId, playerId, waiverPeriodHours: 24, availableAt: earlier });
    let row = await currentRow();
    assert.equal(row.available_at.toISOString(), later.toISOString(), 'an earlier write never moves the clear backward');

    await clearHold();

    // Earlier write first, then a later one: the later write must move the
    // clear forward.
    await placeOnWaivers(pool, { leagueId, playerId, waiverPeriodHours: 24, availableAt: earlier });
    await placeOnWaivers(pool, { leagueId, playerId, waiverPeriodHours: 24, availableAt: later });
    row = await currentRow();
    assert.equal(row.available_at.toISOString(), later.toISOString(), 'a later write moves the clear forward');
  });

  test('ON CONFLICT: a kickoff tick keeps a drop\'s dropping team, clock and interrupted stash', async () => {
    const dropClear = new Date('2026-09-14T18:00:00Z');
    const weekClear = new Date('2026-09-16T23:15:00Z');

    // A drop writes first: names the dropping team, records the interrupted
    // stash.
    await placeOnWaivers(pool, {
      leagueId, playerId, waiverPeriodHours: 24, availableAt: dropClear,
      droppedByTeamId: teamId, interruptedSlot: 'IR', interruptedIrAttested: true,
    });
    const dropped = await currentRow();
    // The kickoff hold job's own call conflicts: no dropping team, a later
    // clear, and it keeps the drop's record.
    await placeOnWaivers(pool, { leagueId, playerId, waiverPeriodHours: 24, availableAt: weekClear, keepExistingDrop: true });

    const row = await currentRow();
    assert.equal(row.available_at.toISOString(), weekClear.toISOString(), 'the clear time moved to the later write');
    assert.equal(row.dropped_by_team_id, teamId, 'the dropping team survives the tick');
    assert.equal(row.created_at.getTime(), dropped.created_at.getTime(), 'the undo clock survives the tick');
    assert.equal(row.interrupted_slot, 'IR', 'the interrupted slot survives the tick');
    assert.equal(row.interrupted_ir_attested, true, 'the IR attestation survives the tick');
  });

  test('ON CONFLICT: a re-drop by another Team names that Team, restarts the undo clock and takes its own stash (#3260)', async () => {
    const clear = new Date('2026-09-14T18:00:00Z');
    // A CPU-managed Team (no owner): one owner may hold one Team per League.
    const second = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, NULL, 'PG Second Dropper') RETURNING "id"`,
      [leagueId]
    );
    const secondTeamId = second.rows[0].id;

    await placeOnWaivers(pool, {
      leagueId, playerId, waiverPeriodHours: 24, availableAt: clear,
      droppedByTeamId: teamId, interruptedSlot: 'IR', interruptedIrAttested: true,
    });
    const first = await currentRow();
    await placeOnWaivers(pool, { leagueId, playerId, waiverPeriodHours: 24, availableAt: clear, droppedByTeamId: secondTeamId });

    const row = await currentRow();
    assert.equal(row.dropped_by_team_id, secondTeamId, 'the row names the Team that dropped him last');
    assert.ok(row.created_at_us > first.created_at_us, 'the undo window runs from the re-drop');
    assert.equal(row.interrupted_slot, null, 'the first drop\'s stash does not survive the re-drop');
    assert.equal(row.interrupted_ir_attested, false, 'nor its attestation');
    assert.equal(row.available_at.toISOString(), clear.toISOString(), 'the clear time is still greater-of');
  });

  test('a re-drop by another Team takes the undo: t2 is refused, t3 undoes it, and a tick between leaves t3\'s row alone (#3260)', async () => {
    const second = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('pow_owner2', 'pow-owner2@example.invalid', 'x') RETURNING "id"`
    );
    secondOwnerId = second.rows[0].id;
    const t3 = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Second Dropper') RETURNING "id"`,
      [leagueId, secondOwnerId]
    );
    const t3Id = t3.rows[0].id;
    const weekClear = new Date('2026-09-16T23:15:00Z');

    // t2 drops him, interrupting an IR stash; t3 then drops him again.
    await placeOnWaivers(pool, {
      leagueId, playerId, waiverPeriodHours: 24,
      droppedByTeamId: teamId, interruptedSlot: 'IR', interruptedIrAttested: true,
    });
    const firstDrop = await currentRow();
    await placeOnWaivers(pool, {
      leagueId, playerId, waiverPeriodHours: 24,
      droppedByTeamId: t3Id,
    });
    const reDrop = await currentRow();
    assert.equal(reDrop.dropped_by_team_id, t3Id, 'the row names t3');
    assert.ok(reDrop.created_at_us > firstDrop.created_at_us, 't3\'s drop restarts the undo clock');

    // The kickoff tick runs after the re-drop and leaves t3's row alone.
    await placeOnWaiversForPlayers(pool, {
      leagueId, playerIds: [playerId], waiverPeriodHours: 24, availableAt: weekClear, keepExistingDrop: true,
    });
    const afterTick = await currentRow();
    assert.equal(afterTick.dropped_by_team_id, t3Id, 'a tick leaves t3\'s row alone');
    assert.equal(afterTick.created_at.getTime(), reDrop.created_at.getTime(), 'and its undo clock');

    // t2's undo is refused; t3's undo of its own drop goes through.
    await assert.rejects(
      undoDrop({ leagueId, userId: ownerId, playerId }),
      { statusCode: 409, message: /too late to undo/ }
    );
    await undoDrop({ leagueId, userId: secondOwnerId, playerId });
    assert.equal(await currentRow(), null, 't3\'s undo takes the hold');
  });
}
