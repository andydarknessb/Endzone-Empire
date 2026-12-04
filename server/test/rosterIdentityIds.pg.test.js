/**
 * Disposable-Postgres guard for #3201 (spec #3178), reproduced by #3203: can a second id
 * of a Player already Rostered in a League be added to another Team in that League?
 *
 * Readers match a Player by his identity set (playerIdentity.service.js: the same
 * normalized name, position and Team code). Each write path below is driven through its
 * real service against a real Postgres:
 *   - the free-agent add (draft.service addFreeAgent, which writes via rosterMove.add);
 *   - the award of a Waiver claim (waiver.service processWaivers);
 *   - a Pick in a League still drafting (pick.service commitPick);
 *   - the trade leg (trade.service executeTrade), which moves a rostered Player and must
 *     still execute while a rostered twin sits on another Team.
 * A refusal is asserted by its status code and message, so the wrong fix (a check keyed
 * on the same id, a gate that throws inside the Waiver run) cannot pass.
 *
 * Gated like the other *.pg.test.js files: PG_TESTS=1 or ROSTER_IDENTITY_IDS_PG_TESTS=1
 * must be set, and every DATABASE_URL* variable must be ABSENT. CI migration-smoke runs it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.ROSTER_IDENTITY_IDS_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('roster identity ids PG test (skipped: set PG_TESTS=1 or ROSTER_IDENTITY_IDS_PG_TESTS=1; CI migration-smoke runs it)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('roster identity ids PG test refuses to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - this test must only ever see a disposable PG* database`);
  });
} else {
  const pool = require('../modules/pool');
  const { addFreeAgent } = require('../services/draft.service');
  const { commitPick } = require('../services/pick.service');
  const { executeTrade } = require('../services/trade.service');
  const waiver = require('../services/waiver.service');
  const { loadIdentityIdsFor } = require('../services/playerIdentity.service');
  // The free-agent add and processWaivers refresh through the Draft room broadcast (#745).
  const { registerRecordingBroadcast } = require('./helpers/recordingBroadcast');
  registerRecordingBroadcast();

  const userIds = [];
  const playerIds = [];
  const leagueIds = [];
  const one = async (text, params) => (await pool.query(text, params)).rows[0];

  async function seedUser(username) {
    const id = (await one(
      `INSERT INTO "users" ("username", "email", "password") VALUES ($1, $2, 'x') RETURNING "id"`,
      [username, `${username}@example.invalid`]
    )).id;
    userIds.push(id);
    return id;
  }
  async function seedPlayer(name, position, nflTeam = 'KC') {
    const id = (await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ($1, $2, $3) RETURNING "id"`,
      [name, position, nflTeam]
    )).id;
    playerIds.push(id);
    return id;
  }
  async function seedLeague({ name, inviteCode, owner, draftStatus }) {
    const id = (await one(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code") VALUES ($1, $2, $3) RETURNING "id"`,
      [name, owner, inviteCode]
    )).id;
    leagueIds.push(id);
    await pool.query(
      `UPDATE "leagues" SET "draft_status" = $2, "current_pick" = 0, "roster_limit" = 10, "ir_slots" = 0,
              "min_teams" = 2, "current_season" = 2026, "current_week" = 1,
              "waiver_type" = 'faab', "waiver_period_hours" = 24
       WHERE "id" = $1`,
      [id, draftStatus]
    );
    return id;
  }
  async function seedTeam(leagueId, owner, position) {
    return (await one(
      `INSERT INTO "teams" ("league_id", "owner_id", "name", "draft_position", "waiver_priority", "faab_remaining")
       VALUES ($1, $2, $3, $4, $4, 100) RETURNING "id"`,
      [leagueId, owner, `RII Team ${position}`, position]
    )).id;
  }
  // Rosters of one Team holding one player id: 0 or 1.
  async function rosterRows(teamId, playerId) {
    return (await one(
      'SELECT COUNT(*)::int AS "n" FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2',
      [teamId, playerId]
    )).n;
  }

  // The error a write rejects with, or null when it is allowed.
  async function refusalOf(run) {
    try {
      await run();
      return null;
    } catch (error) {
      return error;
    }
  }

  // Two players rows that share one identity set: same name, position and Team code.
  const TWIN_NAME = 'RII Twin Player';
  const ALREADY_ROSTERED = 'player is already rostered in this league';
  let ownerA = null;
  let ownerB = null;
  let playerA = null;
  let twin = null;
  const free = {};
  const waive = {};
  const pick = {};

  test.before(async () => {
    ownerA = await seedUser('rii_pg_a');
    ownerB = await seedUser('rii_pg_b');
    playerA = await seedPlayer(TWIN_NAME, 'WR');
    twin = await seedPlayer(TWIN_NAME, 'WR');

    // Free-agent league and Waiver league: a complete draft, Team A already rostered on A.
    free.league = await seedLeague({ name: 'RII PG Free Agent', inviteCode: 'riifa001', owner: ownerA, draftStatus: 'complete' });
    free.teamB = await seedTeam(free.league, ownerB, 2);
    await seedTeam(free.league, ownerA, 1);
    await addFreeAgent({ leagueId: free.league, userId: ownerA, playerId: playerA });

    waive.league = await seedLeague({ name: 'RII PG Waiver', inviteCode: 'riiwv001', owner: ownerA, draftStatus: 'complete' });
    waive.teamB = await seedTeam(waive.league, ownerB, 2);
    await seedTeam(waive.league, ownerA, 1);
    await addFreeAgent({ leagueId: waive.league, userId: ownerA, playerId: playerA });

    // Drafting league: Team A (position 1) is on the clock first and picks A; Team B is next.
    pick.league = await seedLeague({ name: 'RII PG Drafting', inviteCode: 'riidr001', owner: ownerA, draftStatus: 'active' });
    pick.teamB = await seedTeam(pick.league, ownerB, 2);
    await seedTeam(pick.league, ownerA, 1);
    await commitPick({ leagueId: pick.league, by: { kind: 'manager', userId: ownerA }, playerId: playerA });
  });

  test.after(async () => {
    for (const id of leagueIds) await pool.query('DELETE FROM "leagues" WHERE "id" = $1', [id]);
    for (const id of playerIds) await pool.query('DELETE FROM "players" WHERE "id" = $1', [id]);
    for (const id of userIds) await pool.query('DELETE FROM "users" WHERE "id" = $1', [id]);
    await pool.end();
  });

  test('the twin pair shares one identity set', async () => {
    const map = await loadIdentityIdsFor([playerA, twin]);
    const both = [playerA, twin].sort((x, y) => x - y);
    assert.deepEqual([...map.get(playerA)].sort((x, y) => x - y), both);
    assert.deepEqual([...map.get(twin)].sort((x, y) => x - y), both);
  });

  test('a free-agent add of a second id of a rostered Player is refused', async () => {
    const refusal = await refusalOf(() => addFreeAgent({ leagueId: free.league, userId: ownerB, playerId: twin }));
    assert.ok(refusal, 'the second id was allowed onto Team B');
    assert.equal(refusal.statusCode, 409);
    assert.equal(refusal.message, ALREADY_ROSTERED);
    assert.equal(await rosterRows(free.teamB, twin), 0);
  });

  test('the award of a Waiver claim for a second id is refused: the claim is invalid, and the run goes on', async () => {
    const claim = (await one(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "bid", "claim_order")
       VALUES ($1, $2, $3, 5, 1) RETURNING "id"`,
      [waive.league, waive.teamB, twin]
    )).id;
    await waiver.processWaivers({ leagueId: waive.league });
    const { status } = await one('SELECT "status" FROM "waiver_claims" WHERE "id" = $1', [claim]);
    assert.equal(status, 'invalid');
    assert.equal(await rosterRows(waive.teamB, twin), 0);
  });

  test('a Pick of a second id in a League still drafting is refused, and Team B stays on the clock', async () => {
    const clockBefore = (await one('SELECT "current_pick" FROM "leagues" WHERE "id" = $1', [pick.league])).current_pick;
    const refusal = await refusalOf(() => commitPick({ leagueId: pick.league, by: { kind: 'manager', userId: ownerB }, playerId: twin }));
    assert.ok(refusal, 'the second id was picked');
    assert.equal(refusal.statusCode, 409);
    assert.equal(refusal.message, ALREADY_ROSTERED);
    assert.equal(await rosterRows(pick.teamB, twin), 0);
    const clockAfter = (await one('SELECT "current_pick" FROM "leagues" WHERE "id" = $1', [pick.league])).current_pick;
    assert.equal(clockAfter, clockBefore);
  });

  test('negative control: a same-name player at another position is not a twin, so the free-agent add succeeds', async () => {
    const other = await seedPlayer(TWIN_NAME, 'RB');
    await addFreeAgent({ leagueId: free.league, userId: ownerB, playerId: other });
    assert.equal(await rosterRows(free.teamB, other), 1);
  });

  test('negative control: a same-name, same-position player with another Team code is not a twin, so the add succeeds', async () => {
    const other = await seedPlayer(TWIN_NAME, 'WR', 'DAL');
    await addFreeAgent({ leagueId: free.league, userId: ownerB, playerId: other });
    assert.equal(await rosterRows(free.teamB, other), 1);
  });

  test('League scope: the second id is allowed in a League where neither id is rostered', async () => {
    const scope = await seedLeague({ name: 'RII PG Scope', inviteCode: 'riisc001', owner: ownerA, draftStatus: 'complete' });
    const scopeTeamA = await seedTeam(scope, ownerA, 1);
    await seedTeam(scope, ownerB, 2);
    await addFreeAgent({ leagueId: scope, userId: ownerA, playerId: twin });
    assert.equal(await rosterRows(scopeTeamA, twin), 1);
  });

  test('same run: a twin claimed after a sibling win in that Waiver run ends invalid, and the win stands', async () => {
    const sibling = await seedPlayer('RII Same Run', 'TE');
    const siblingTwin = await seedPlayer('RII Same Run', 'TE');
    const ownerC = await seedUser('rii_pg_run_c');
    const run = await seedLeague({ name: 'RII PG Same Run', inviteCode: 'riirn001', owner: ownerA, draftStatus: 'complete' });
    const teamB = await seedTeam(run, ownerB, 2);
    const teamC = await seedTeam(run, ownerC, 3);
    const claimFor = (teamId, playerId, bid, order) => one(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "bid", "claim_order")
       VALUES ($1, $2, $3, $4, $5) RETURNING "id"`,
      [run, teamId, playerId, bid, order]
    );
    const winning = (await claimFor(teamB, sibling, 5, 1)).id;
    const twinClaim = (await claimFor(teamC, siblingTwin, 3, 2)).id;

    await waiver.processWaivers({ leagueId: run });

    const statusOf = async (claimId) => (await one('SELECT "status" FROM "waiver_claims" WHERE "id" = $1', [claimId])).status;
    assert.equal(await statusOf(winning), 'won');
    assert.equal(await statusOf(twinClaim), 'invalid');
    assert.equal(await rosterRows(teamB, sibling), 1);
    assert.equal(await rosterRows(teamC, siblingTwin), 0);
  });

  test('the trade leg moves a rostered Player past a rostered twin: no second id is added, so it executes', async () => {
    // Legacy data: playerA on Team A and the twin on Team C, both rostered in one League.
    const ownerC = await seedUser('rii_pg_c');
    const trd = await seedLeague({ name: 'RII PG Trade', inviteCode: 'riitr001', owner: ownerA, draftStatus: 'complete' });
    const teamA = await seedTeam(trd, ownerA, 1);
    const teamB = await seedTeam(trd, ownerB, 2);
    const teamC = await seedTeam(trd, ownerC, 3);
    await pool.query(
      'INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3), ($1, $4, $5)',
      [trd, teamA, playerA, teamC, twin]
    );
    const trade = await one(
      `INSERT INTO "trades" ("league_id", "proposing_team_id", "receiving_team_id", "status")
       VALUES ($1, $2, $3, 'accepted') RETURNING "id"`,
      [trd, teamA, teamB]
    );
    const items = [{ from_team_id: teamA, to_team_id: teamB, player_id: playerA }];
    await pool.query(
      'INSERT INTO "trade_items" ("trade_id", "player_id", "from_team_id", "to_team_id") VALUES ($1, $2, $3, $4)',
      [trade.id, playerA, teamA, teamB]
    );
    const league = await one('SELECT * FROM "leagues" WHERE "id" = $1', [trd]);
    const teams = new Map([
      [teamA, { id: teamA, name: 'RII Team 1', owner_id: ownerA }],
      [teamB, { id: teamB, name: 'RII Team 2', owner_id: ownerB }],
    ]);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await executeTrade(client, {
        trade: { id: trade.id, proposing_team_id: teamA, receiving_team_id: teamB }, league, items, teams,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    assert.equal(await rosterRows(teamA, playerA), 0);
    assert.equal(await rosterRows(teamB, playerA), 1);
    assert.equal(await rosterRows(teamC, twin), 1);
    assert.equal((await one('SELECT "status" FROM "trades" WHERE "id" = $1', [trade.id])).status, 'executed');
  });
}
