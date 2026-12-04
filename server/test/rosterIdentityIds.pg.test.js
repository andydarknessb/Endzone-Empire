/**
 * Disposable-Postgres guard for #3201 (spec #3178): can a second id of a Player
 * already Rostered in a League be added to another Team in that League?
 *
 * Readers match a Player by his identity set (playerIdentity.service.js: the same
 * normalized name, position and Team code). The three write paths below match one
 * player id. Each is driven through its real service against a real Postgres:
 *   - the free-agent add (draft.service addFreeAgent, which writes via rosterMove.add);
 *   - the award of a Waiver claim (waiver.service processWaivers);
 *   - a Pick in a League still drafting (pick.service commitPick).
 * A path that refuses the second id asserts the refusal. A path that allows it is
 * marked `todo`: its reason records the outcome observed on the run that wrote this
 * file, the suite stays green, and the PR body links the bug issue. Remove the
 * `todo` when the path starts refusing.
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
  async function seedPlayer(name, position) {
    const id = (await one(
      `INSERT INTO "players" ("name", "position", "nfl_team") VALUES ($1, $2, 'KC') RETURNING "id"`,
      [name, position]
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

  // 'allowed', or 'refused: <message>' when the write rejects.
  async function outcomeOf(run) {
    try {
      await run();
      return 'allowed';
    } catch (error) {
      return `refused: ${error.message}`;
    }
  }

  // Two players rows that share one identity set: same name, position and Team code.
  const TWIN_NAME = 'RII Twin Player';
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

  test('a free-agent add of a second id of a rostered Player is refused', {
    todo: 'observed on 960b4cbf: free-agent add allowed, second id rostered on Team B beside Team A (bug #3203)',
  }, async () => {
    assert.match(
      await outcomeOf(() => addFreeAgent({ leagueId: free.league, userId: ownerB, playerId: twin })),
      /^refused/
    );
  });

  test('the award of a Waiver claim for a second id is refused', {
    todo: 'observed on 960b4cbf: Waiver claim for the second id won by Team B (bug #3203)',
  }, async () => {
    const claim = (await one(
      `INSERT INTO "waiver_claims" ("league_id", "team_id", "player_id", "bid", "claim_order")
       VALUES ($1, $2, $3, 5, 1) RETURNING "id"`,
      [waive.league, waive.teamB, twin]
    )).id;
    await waiver.processWaivers({ leagueId: waive.league });
    const { status } = await one('SELECT "status" FROM "waiver_claims" WHERE "id" = $1', [claim]);
    assert.notEqual(status, 'won', `the claim for the second id was awarded to Team B (status ${status})`);
  });

  test('a Pick of a second id in a League still drafting is refused', {
    todo: 'observed on 960b4cbf: Pick of the second id allowed, Team B on the clock (bug #3203)',
  }, async () => {
    assert.match(
      await outcomeOf(() => commitPick({ leagueId: pick.league, by: { kind: 'manager', userId: ownerB }, playerId: twin })),
      /^refused/
    );
  });
}
