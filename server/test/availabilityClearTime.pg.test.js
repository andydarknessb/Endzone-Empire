/**
 * Disposable-Postgres proof that the shared Clear time expression (#3196) equals
 * the clearAt the Availability module (#3194) returns for the same pending claim.
 *
 * A pending claim's Clear time is the later of his own unexpired waiver row and
 * the League's blanket window while he is unrostered (CONTEXT.md, Clear time;
 * availability.service.js latestOf). The due-claim read takes it from CLEAR_TIME_SQL
 * and the Waivers route from availabilityFor, so this runs the real expression and the
 * real availabilityFor on the same rows and asserts they agree in four cases.
 *
 * Gated exactly like the other *.pg.test.js files: PG_TESTS=1 (or
 * AVAILABILITY_CLEAR_TIME_PG_TESTS=1) must be set and every DATABASE_URL* variable
 * must be ABSENT, so a stray local run can never touch the shared database.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.AVAILABILITY_CLEAR_TIME_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('availability clear time PG tests (skipped: set PG_TESTS=1 or AVAILABILITY_CLEAR_TIME_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('availability clear time PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else {
  const pool = require('../modules/pool');
  const { availabilityFor, CLEAR_TIME_SQL } = require('../services/availability.service');

  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const at = (days) => new Date(now + days * DAY);

  let userId = null;
  let leagueId = null;
  let teamId = null;
  let playerId = null;
  let claimId = null;
  let otherUserId = null;
  let otherTeamId = null;

  const one = async (text, params) => (await pool.query(text, params)).rows[0];

  test.before(async () => {
    userId = (await one(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('avail_clear_pg', 'avail-clear-pg@example.invalid', 'x') RETURNING "id"`
    )).id;
    leagueId = (await one(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week",
                              "roster_limit", "ir_slots", "waiver_period_hours", "draft_status", "waiver_type")
       VALUES ('PG Availability Clear Time', $1, 'avclear1', 2026, 1, 10, 0, 24, 'complete', 'faab') RETURNING "id"`,
      [userId]
    )).id;
    teamId = (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority", "faab_remaining")
       VALUES ($1, $2, 'PG Clear T1', 1, 100) RETURNING "id"`,
      [leagueId, userId]
    )).id;
    playerId = (await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ('PG Clear Player', 'RB', 'WPR') RETURNING "id"`
    )).id;
    claimId = (await one(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "drop_player_id", "bid", "claim_order")
       VALUES ($1, $2, $3, NULL, 5, 1) RETURNING "id"`,
      [leagueId, teamId, playerId]
    )).id;
    otherUserId = (await one(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('avail_clear_pg_2', 'avail-clear-pg-2@example.invalid', 'x') RETURNING "id"`
    )).id;
    otherTeamId = (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority", "faab_remaining")
       VALUES ($1, $2, 'PG Clear T2', 2, 100) RETURNING "id"`,
      [leagueId, otherUserId]
    )).id;
  });

  test.after(async () => {
    if (leagueId) await pool.query('DELETE FROM "leagues" WHERE "id" = $1', [leagueId]);
    if (playerId) await pool.query('DELETE FROM "players" WHERE "id" = $1', [playerId]);
    if (userId) await pool.query('DELETE FROM "users" WHERE "id" = $1', [userId]);
    if (otherUserId) await pool.query('DELETE FROM "users" WHERE "id" = $1', [otherUserId]);
    await pool.end();
  });

  // Each case seeds the League's blanket window, the Player's own waiver row and whether
  // another team rosters him, then asserts the expression's value on the pending claim
  // equals the module's clearAt (null when he has no Clear time).
  const cases = [
    { name: 'his own waiver row only', row: at(1), blanket: null, rostered: false, expected: at(1), state: 'waivers' },
    { name: 'the blanket window only', row: null, blanket: at(2), rostered: false, expected: at(2), state: 'waivers' },
    { name: 'a row earlier than the blanket: the later, the blanket', row: at(1), blanket: at(3), rostered: false, expected: at(3), state: 'waivers' },
    { name: 'a row later than the blanket: the later, the row', row: at(4), blanket: at(2), rostered: false, expected: at(4), state: 'waivers' },
    { name: 'an expired row and a live blanket: the blanket', row: at(-1), blanket: at(2), rostered: false, expected: at(2), state: 'waivers' },
    { name: 'an expired row alone: no Clear time', row: at(-1), blanket: null, rostered: false, expected: null, state: 'waivers' },
    { name: 'another team rostering him: no Clear time, row or blanket', row: at(1), blanket: at(2), rostered: true, expected: null, state: 'rostered' },
  ];

  cases.forEach((scenario) => {
    test(`the Clear time of a pending claim with ${scenario.name} is the module's clearAt`, async () => {
      await pool.query('DELETE FROM "waiver_players" WHERE "league_id" = $1', [leagueId]);
      await pool.query('DELETE FROM "team_players" WHERE "league_id" = $1', [leagueId]);
      if (scenario.row) {
        await pool.query(
          `INSERT INTO "waiver_players" ("league_id", "player_id", "available_at") VALUES ($1, $2, $3)`,
          [leagueId, playerId, scenario.row]
        );
      }
      if (scenario.rostered) {
        await pool.query(
          `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
          [leagueId, otherTeamId, playerId]
        );
      }
      await pool.query('UPDATE "leagues" SET "waivers_clear_at" = $2 WHERE "id" = $1', [leagueId, scenario.blanket]);

      const league = await one('SELECT * FROM "leagues" WHERE "id" = $1', [leagueId]);
      const answer = (await availabilityFor(pool, {
        league,
        teamId,
        players: [{ id: playerId }],
        now: new Date(),
      })).get(playerId);
      const sql = await one(
        `SELECT ${CLEAR_TIME_SQL} AS "clear_at"
         FROM "waiver_claims"
         JOIN "leagues" ON "leagues"."id" = "waiver_claims"."league_id"
         LEFT JOIN "waiver_players" ON "waiver_players"."league_id" = "waiver_claims"."league_id"
           AND "waiver_players"."player_id" = "waiver_claims"."player_id"
         LEFT JOIN "team_players" ON "team_players"."league_id" = "waiver_claims"."league_id"
           AND "team_players"."player_id" = "waiver_claims"."player_id"
         WHERE "waiver_claims"."id" = $1`,
        [claimId]
      );

      const expectedTime = scenario.expected ? scenario.expected.getTime() : null;
      assert.equal(answer.state, scenario.state, 'the module answers the Player\'s state');
      assert.equal(answer.clearAt ? answer.clearAt.getTime() : null, expectedTime, 'the module answers the Clear time');
      assert.equal(sql.clear_at ? new Date(sql.clear_at).getTime() : null, expectedTime, 'the shared expression equals the module');
    });
  });
}
