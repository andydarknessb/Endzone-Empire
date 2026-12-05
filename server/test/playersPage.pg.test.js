/**
 * Disposable-Postgres proof of the Players page's Availability (#3193).
 *
 * CONTEXT.md's Free agent: "no waiver hold is open on him and no Waiver claim
 * is waiting on him". A Player whose hold has expired but who has one pending
 * Waiver claim is on waivers: the label and both Availability filters must
 * give that one answer.
 *
 * Seed (a League past its post-draft hold, so waivers_clear_at is null):
 *   player Z: unrostered, waiver_players row expired an hour ago, one pending
 *             claim by the viewer's team
 *
 * Gated like the other *.pg.test.js files: PG_TESTS=1 (or PLAYERS_PAGE_PG_TESTS=1)
 * must be set and every DATABASE_URL* variable must be ABSENT.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.PLAYERS_PAGE_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('players page PG tests (skipped: set PG_TESTS=1 or PLAYERS_PAGE_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('players page PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else {
  const pool = require('../modules/pool');
  const { readPlayersPage } = require('../services/playersPage.service');

  const userIds = [];
  const playerIds = [];
  let leagueId = null;
  const world = {};

  const one = async (text, params) => (await pool.query(text, params)).rows[0];

  test.before(async () => {
    const user = await one(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('pp_pg_owner', 'pp-pg-owner@example.invalid', 'x') RETURNING "id"`
    );
    userIds.push(user.id);
    leagueId = (await one(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week",
                              "roster_limit", "ir_slots", "waiver_period_hours", "draft_status", "waiver_type")
       VALUES ('PG Players Page', $1, 'pplay01', 2026, 1, 10, 0, 24, 'complete', 'priority') RETURNING "id"`,
      [user.id]
    )).id;
    const teamId = (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "waiver_priority", "faab_remaining")
       VALUES ($1, $2, 'PP Team', 1, 100) RETURNING "id"`,
      [leagueId, user.id]
    )).id;
    const playerId = (await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ('Zq Pending Claim Player', 'RB', 'WPR') RETURNING "id"`
    )).id;
    playerIds.push(playerId);
    await pool.query(
      `INSERT INTO "waiver_players" ("league_id", "player_id", "available_at")
       VALUES ($1, $2, now() - interval '1 hour')`,
      [leagueId, playerId]
    );
    await pool.query(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "bid", "claim_order", "status")
       VALUES ($1, $2, $3, 0, 1, 'pending')`,
      [leagueId, teamId, playerId]
    );
    world.playerId = playerId;
    // The search narrows the read to this one Player, so a shared test
    // database's other rows cannot push him off the page.
    world.query = {
      userId: user.id,
      page: 1,
      leagueId: String(leagueId),
      search: 'Zq Pending Claim Player',
    };

    // #3194: a kicked-off, unrostered Player with no waiver row. His team kicked off
    // an hour ago in this League's week, so the kickoff hold is open until the week
    // clear (the week's last kickoff plus the League's 24-hour waiver period).
    const kickedId = (await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ('Zq Kicked Off Player', 'RB', 'ZKO') RETURNING "id"`
    )).id;
    playerIds.push(kickedId);
    await pool.query(
      `INSERT INTO "nfl_games" ("season", "week", "nfl_team", "opponent", "kickoff_at")
       VALUES (2026, 1, 'ZKO', 'ZKX', now() - interval '1 hour')`
    );
    world.kickedPlayerId = kickedId;
    world.kickedQuery = {
      userId: user.id,
      page: 1,
      leagueId: String(leagueId),
      search: 'Zq Kicked Off Player',
    };
  });

  test.after(async () => {
    await pool.query(`DELETE FROM "nfl_games" WHERE "season" = 2026 AND "week" = 1 AND "nfl_team" = 'ZKO'`);
    if (leagueId) await pool.query('DELETE FROM "leagues" WHERE "id" = $1', [leagueId]);
    if (playerIds.length) await pool.query('DELETE FROM "players" WHERE "id" = ANY($1)', [playerIds]);
    if (userIds.length) await pool.query('DELETE FROM "users" WHERE "id" = ANY($1)', [userIds]);
    await pool.end();
  });

  const idsOf = (result) => result.players.map((p) => p.id);

  test('availability=free_agent does not list a Player with a pending Waiver claim', async () => {
    const result = await readPlayersPage({ ...world.query, availability: 'free_agent' }, { db: pool });
    assert.deepEqual(idsOf(result), []);
  });

  test('availability=waivers lists a Player with a pending Waiver claim', async () => {
    const result = await readPlayersPage({ ...world.query, availability: 'waivers' }, { db: pool });
    assert.deepEqual(idsOf(result), [world.playerId]);
  });

  test('his row is labelled availability.state waivers', async () => {
    const result = await readPlayersPage({ ...world.query }, { db: pool });
    const row = result.players.find((p) => p.id === world.playerId);
    assert.equal(row.availability.state, 'waivers');
  });

  // #3194: the kickoff hold reaches the Players page. A kicked-off Player with no
  // waiver row is on waivers, and the label, the free_agent filter and the waivers
  // filter agree on it. Red on integration: its label is free_agent, the list reads no kickoff.
  test('a kicked-off unrostered Player is labelled waivers, with the week clear as his Clear time', async () => {
    const result = await readPlayersPage({ ...world.kickedQuery }, { db: pool });
    const row = result.players.find((p) => p.id === world.kickedPlayerId);
    assert.equal(row.availability.state, 'waivers');
    const [{ clear }] = (await pool.query(
      `SELECT MAX("kickoff_at") + interval '24 hours' AS "clear" FROM "nfl_games" WHERE "season" = 2026 AND "week" = 1`
    )).rows;
    assert.equal(new Date(row.availability.availableAt).getTime(), new Date(clear).getTime());
  });

  test('availability=free_agent leaves a kicked-off Player out', async () => {
    const result = await readPlayersPage({ ...world.kickedQuery, availability: 'free_agent' }, { db: pool });
    assert.deepEqual(idsOf(result), []);
  });

  test('availability=waivers returns a kicked-off Player', async () => {
    const result = await readPlayersPage({ ...world.kickedQuery, availability: 'waivers' }, { db: pool });
    assert.deepEqual(idsOf(result), [world.kickedPlayerId]);
  });
}
