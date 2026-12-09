/**
 * Disposable-Postgres test for the #3377 cleanup migration
 * (20261209000001_drop_unsaved_future_lineup_weeks.js). It must delete the
 * later-week team-week that a read materialized and no save touched, and keep
 * every other row.
 *
 * Gated like kickoffWaiverHold.pg.test.js: PG_TESTS=1 (or its own
 * DROP_UNSAVED_FUTURE_LINEUP_WEEKS_PG_TESTS=1) must be exactly '1', and every
 * DATABASE_URL* variable must be absent, so it only ever sees a disposable PG*
 * database. The migration's DELETE is not scoped to this League: it applies to
 * every League in that database. That is safe because scripts/run-pg-tests.js
 * runs these files one at a time.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ENABLED = process.env.PG_TESTS === '1' || process.env.DROP_UNSAVED_FUTURE_LINEUP_WEEKS_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('drop unsaved future lineup weeks PG test (skipped: set PG_TESTS=1 or DROP_UNSAVED_FUTURE_LINEUP_WEEKS_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('drop unsaved future lineup weeks PG test refuses to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - this test must only ever see a disposable PG* database`);
  });
} else {
  const pg = require('pg');
  const connection = {
    host: process.env.PGHOST || '127.0.0.1',
    port: Number(process.env.PGPORT) || 5432,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
  };
  const pool = new pg.Pool({ ...connection, max: 2 });
  const knex = require('knex')({
    client: 'pg',
    connection,
    migrations: { directory: path.join(__dirname, '..', 'db', 'migrations') },
  });
  const migration = require('../db/migrations/20261209000001_drop_unsaved_future_lineup_weeks.js');

  // Its own season, so a human scanning `lineup_entries` can tell whose seed
  // this is. PRIOR_SEASON is the other-season row the cleanup must not touch.
  const SEASON = 2093;
  const PRIOR_SEASON = 2092;
  const CURRENT_WEEK = 5;
  const CREATED = '2026-09-10T16:00:00Z';
  const SAVED = '2026-09-10T16:01:00Z'; // one minute later: a save touched this row

  // [season, week, player index, updated_at]; created_at is CREATED on every row.
  const ROWS = [
    [SEASON, 4, 0, CREATED], [SEASON, 4, 1, CREATED], // past week
    [SEASON, 5, 0, CREATED], [SEASON, 5, 1, CREATED], // current week
    [SEASON, 6, 0, CREATED], [SEASON, 6, 1, CREATED], // a read-made copy: nothing updated
    [SEASON, 7, 0, CREATED], [SEASON, 7, 1, SAVED], // a saved later week: one row updated
    [PRIOR_SEASON, 9, 0, CREATED], // another season
  ];

  let userId = null;
  let leagueId = null;
  let teamId = null;
  let playerIds = [];

  // The team's surviving rows as "season/week:count", in order.
  async function survivingWeeks() {
    const result = await pool.query(
      `SELECT "season", "week", COUNT(*)::int AS "rows"
         FROM "lineup_entries" WHERE "team_id" = $1
        GROUP BY "season", "week" ORDER BY "season", "week"`,
      [teamId]
    );
    return result.rows.map((row) => `${row.season}/${row.week}:${row.rows}`);
  }

  test.before(async () => {
    const users = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('ufl_owner', 'ufl-owner@example.invalid', 'x')
       RETURNING "id"`
    );
    userId = users.rows[0].id;

    const league = await pool.query(
      `INSERT INTO "leagues"
         ("name", "owner_id", "invite_code", "current_season", "current_week",
          "roster_limit", "ir_slots", "waiver_period_hours", "draft_status")
       VALUES ('PG Unsaved Future Weeks', $1, 'ufl001', $2, $3, 10, 1, 24, 'complete')
       RETURNING "id"`,
      [userId, SEASON, CURRENT_WEEK]
    );
    leagueId = league.rows[0].id;

    const team = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Unsaved Team') RETURNING "id"`,
      [leagueId, userId]
    );
    teamId = team.rows[0].id;

    const players = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team")
       VALUES ('UFL Starter', 'QB', 'KC'), ('UFL Bench', 'RB', 'BUF')
       RETURNING "id"`
    );
    playerIds = players.rows.map((row) => row.id);

    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id")
       SELECT $1, $2, unnest($3::int[])`,
      [leagueId, teamId, playerIds]
    );

    for (const [season, week, index, updatedAt] of ROWS) {
      await pool.query(
        `INSERT INTO "lineup_entries"
           ("league_id", "team_id", "player_id", "season", "week", "slot", "created_at", "updated_at")
         VALUES ($1, $2, $3, $4, $5, 'BENCH', $6, $7)`,
        [leagueId, teamId, playerIds[index], season, week, CREATED, updatedAt]
      );
    }
  });

  test.after(async () => {
    if (leagueId != null) await pool.query(`DELETE FROM "leagues" WHERE "id" = $1`, [leagueId]);
    if (playerIds.length > 0) await pool.query(`DELETE FROM "players" WHERE "id" = ANY($1::int[])`, [playerIds]);
    if (userId != null) await pool.query(`DELETE FROM "users" WHERE "id" = $1`, [userId]);
    await pool.end();
    await knex.destroy();
  });

  test('the cleanup removes a later week no save touched and nothing else (#3377)', async () => {
    const seeded = ['2092/9:1', '2093/4:2', '2093/5:2', '2093/6:2', '2093/7:2'];
    const kept = ['2092/9:1', '2093/4:2', '2093/5:2', '2093/7:2'];
    assert.deepEqual(await survivingWeeks(), seeded);

    await migration.up(knex);
    assert.deepEqual(await survivingWeeks(), kept);

    await migration.down(knex);
    assert.deepEqual(await survivingWeeks(), kept);
  });
}
