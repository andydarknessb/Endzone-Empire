/**
 * Disposable-Postgres test for ADR 0072's Appearance read: the SQL's non-zero
 * figure test answers `madeAppearance` line by line. Each line is written on
 * two weeks of one player, so the player is thin exactly when the line is not
 * an Appearance. A non-zero line is the positive control.
 *
 * Runs only in the CI migration-smoke job (PG_TESTS=1, PG* connection vars,
 * every DATABASE_URL* absent), like playerStatsIntegrity.pg.test.js. Uses a
 * far-future season and deletes its rows afterwards.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.UPGRADEAPPEARANCE_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('upgrade Appearance PG tests (skipped: set PG_TESTS=1 or UPGRADEAPPEARANCE_PG_TESTS=1; CI migration-smoke runs these)',
    { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('upgrade Appearance PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else if (!process.env.PGDATABASE) {
  test('upgrade Appearance PG tests refuse to run without PGDATABASE set', () => {
    assert.fail('set PGDATABASE (and the other PG* connection vars) to a disposable database');
  });
} else {
  const pool = require('../modules/pool');
  const { thinHistoryIds } = require('../services/upgrade.service');
  const { madeAppearance } = require('../services/madeAppearance');

  const SEASON = 2097;
  const WEEK = 13;
  const LINES = {
    'all zeros': { rec: 0, rec_yd: 0 },
    'snaps only': { off_snaps: 12 },
    'a string value': { note: '5' },
    'a nested object': { usage: { targets: 4 } },
    'a negative number': { rec_yd: -3 },
    'null stats': null,
    'a non-zero figure': { rec: 3 },
  };
  const players = new Map();

  test.before(async () => {
    for (const label of Object.keys(LINES)) {
      const inserted = await pool.query(
        `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ($1, 'WR', 'IND') RETURNING "id"`,
        [`PG Appearance ${label}`]
      );
      players.set(label, inserted.rows[0].id);
    }
    for (const [label, stats] of Object.entries(LINES)) {
      for (const week of [1, 2]) {
        await pool.query(
          `INSERT INTO "player_stats" ("player_id", "season", "week", "stats") VALUES ($1, $2, $3, $4::jsonb)`,
          [players.get(label), SEASON, week, JSON.stringify(stats)]
        );
      }
    }
  });

  test.after(async () => {
    await pool.query(`DELETE FROM "player_stats" WHERE "player_id" = ANY($1::int[])`, [[...players.values()]]);
    await pool.query(`DELETE FROM "players" WHERE "id" = ANY($1::int[])`, [[...players.values()]]);
    await pool.end();
  });

  test('the Appearance read answers each line the way madeAppearance does', async () => {
    const ids = [...players.values()];
    const thin = await thinHistoryIds({
      season: SEASON, week: WEEK, currentWeek: WEEK, candidateIds: ids,
      identityIdsById: new Map(), positionById: new Map(ids.map((id) => [id, 'WR'])),
    });
    for (const [label, stats] of Object.entries(LINES)) {
      assert.equal(thin.has(players.get(label)), !madeAppearance(stats), label);
    }
  });
}
