/**
 * Disposable-Postgres proof that Autopick never offers a twin of a rostered Player (#3212).
 *
 * A twin of a Player already on a roster in the League (same normalized name, position
 * and Team code, a different `players` id) is refused by rosterMove.add with a 409 (#3203).
 * Autopick's candidate query must exclude the twin before landPick is called, so no
 * refused transaction is spent on it. The fast suites route SQL by substring and cannot
 * show which ids reach landPick, nor which statement carries the identity key, so this
 * gets a real Postgres.
 *
 * Gated like pickClockTurnaround.pg.test.js: PG_TESTS=1 (or the per-file
 * PICK_CLOCK_TWIN_EXCLUSION_PG_TESTS=1) must be set, and every DATABASE_URL* variable
 * must be ABSENT, so a stray local run can never touch shared production. It self-skips
 * on a developer machine and EXECUTES in CI's migration-smoke job.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.PICK_CLOCK_TWIN_EXCLUSION_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('pick clock twin exclusion PG tests (skipped: set PG_TESTS=1 or PICK_CLOCK_TWIN_EXCLUSION_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('pick clock twin exclusion PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} - these tests must only ever see a disposable PG* database`);
  });
} else {
  // autoPick uses the module-level pool singleton; with DATABASE_URL* absent it reads the
  // standard PG* variables - the disposable database. CI migrates before test:pg.
  const pool = require('../modules/pool');
  const pickService = require('../services/pick.service');
  const { autoPick } = require('../services/pickClock.service');
  const { registerRecordingBroadcast } = require('./helpers/recordingBroadcast');
  // landPick fans the committed Pick out to the Draft room; the room is not the subject here.
  registerRecordingBroadcast();

  let owners = null;
  let leagueSeq = 0;
  // Every row a case seeds, removed when the case ends so the next case's candidate
  // pool holds only its own Players (plus whatever the database already had).
  let caseLeagues = [];
  let casePlayers = [];
  // An adp below every Player the database already holds: the twins and C are offered
  // first, so the expected pick never depends on rows another file leaves behind.
  let below = 0;

  async function seedUser(username) {
    const res = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ($1, $2, 'x') RETURNING "id"`,
      [username, `${username}@example.invalid`]
    );
    return res.rows[0].id;
  }

  async function seedPlayer(name, position, nflTeam, adp) {
    const res = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team", "adp") VALUES ($1, $2, $3, $4) RETURNING "id"`,
      [name, position, nflTeam, adp]
    );
    casePlayers.push(res.rows[0].id);
    return res.rows[0].id;
  }

  // One League with Team 1 (draft position 1, on the clock at pick 0 with an elapsed
  // deadline) and Team 2, and `rostered` Players on Team 2.
  async function seedLeague(rostered = []) {
    leagueSeq += 1;
    const league = await pool.query(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code") VALUES ($1, $2, $3) RETURNING "id"`,
      [`Twin Exclusion ${leagueSeq}`, owners[0], `pctwin${Date.now().toString(36)}${leagueSeq}`]
    );
    const leagueId = league.rows[0].id;
    caseLeagues.push(leagueId);
    await pool.query(
      `UPDATE "leagues"
       SET "draft_status" = 'active', "draft_paused" = false, "draft_type" = 'snake',
           "draft_rotation" = 'snake', "current_pick" = 0, "pick_time_seconds" = 90,
           "autodraft_delay_seconds" = 5, "roster_limit" = 10, "ir_slots" = 0,
           "current_season" = 2026, "current_week" = 1,
           "pick_deadline_at" = now() - make_interval(secs => 1)
       WHERE "id" = $1`,
      [leagueId]
    );
    const teamIds = [];
    for (const [name, owner, position] of [['Alpha', owners[0], 1], ['Bravo', owners[1], 2]]) {
      const res = await pool.query(
        `INSERT INTO "teams" ("league_id", "owner_id", "name", "draft_position", "consecutive_timeouts", "autodraft")
         VALUES ($1, $2, $3, $4, 0, false) RETURNING "id"`,
        [leagueId, owner, name, position]
      );
      teamIds.push(res.rows[0].id);
    }
    for (const playerId of rostered) {
      await pool.query(
        `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
        [leagueId, teamIds[1], playerId]
      );
    }
    return { leagueId, team1Id: teamIds[0] };
  }

  async function rosterOf(leagueId, teamId) {
    const res = await pool.query(
      `SELECT "player_id" FROM "team_players" WHERE "league_id" = $1 AND "team_id" = $2 ORDER BY "player_id"`,
      [leagueId, teamId]
    );
    return res.rows.map((row) => row.player_id);
  }

  // Runs the real autoPick with the real landPick behind a recording wrapper, and
  // records every statement autoPick sends before the first landPick call. autoPick
  // reads landPick off the module at call time, so the wrapper is what it reaches.
  async function autopickWithSpies(leagueId) {
    const realLandPick = pickService.landPick;
    const realQuery = pool.query;
    const landPickIds = [];
    const beforeLandPick = [];
    pickService.landPick = (args) => {
      landPickIds.push(args.playerId);
      return realLandPick(args);
    };
    pool.query = (...args) => {
      if (landPickIds.length === 0) beforeLandPick.push(String(args[0]));
      return realQuery.apply(pool, args);
    };
    try {
      const outcome = await autoPick({ leagueId });
      return { outcome, landPickIds, beforeLandPick };
    } finally {
      pickService.landPick = realLandPick;
      pool.query = realQuery;
    }
  }

  async function clearCase() {
    if (caseLeagues.length > 0) await pool.query('DELETE FROM "leagues" WHERE "id" = ANY($1::int[])', [caseLeagues]);
    if (casePlayers.length > 0) await pool.query('DELETE FROM "players" WHERE "id" = ANY($1::int[])', [casePlayers]);
    caseLeagues = [];
    casePlayers = [];
  }

  test.before(async () => {
    owners = [await seedUser('twin_exclusion_a'), await seedUser('twin_exclusion_b')];
    const res = await pool.query(`SELECT MIN("adp") AS "lowest" FROM "players"`);
    below = Number(res.rows[0].lowest ?? 0) - 100;
  });

  test.after(async () => {
    await clearCase();
    for (const ownerId of owners || []) await pool.query('DELETE FROM "users" WHERE "id" = $1', [ownerId]);
    await pool.end();
  });

  // The rostered Player is WR KC on Team 2. The twin is the same name, WR, KC, a
  // different id, and the best-ranked candidate. C is unrostered and ranked after it.
  async function twinWorld({ twinPosition = 'WR', twinTeam = 'KC' } = {}) {
    const rostered = await seedPlayer('Twin Receiver', 'WR', 'KC', below - 2);
    const twin = await seedPlayer('Twin Receiver', twinPosition, twinTeam, below - 3);
    const other = await seedPlayer('Unrostered Back', 'RB', 'DAL', below - 1);
    const { leagueId, team1Id } = await seedLeague([rostered]);
    return { leagueId, team1Id, rostered, twin, other };
  }

  test('Autopick never offers a twin of a Player already rostered in the League (case 1)', async () => {
    try {
      const { leagueId, team1Id, twin, other } = await twinWorld();

      const { outcome, landPickIds } = await autopickWithSpies(leagueId);

      assert.ok(outcome, 'the Autopick landed');
      assert.ok(!landPickIds.includes(twin), `the twin was offered to landPick: ${landPickIds.join(', ')}`);
      assert.deepEqual(await rosterOf(leagueId, team1Id), [other], 'the pick landed is the unrostered Player');
    } finally {
      await clearCase();
    }
  });

  test('a same-name, same-Team-code twin at a different position is still offered (case 2)', async () => {
    try {
      const { leagueId, team1Id, twin } = await twinWorld({ twinPosition: 'RB' });

      const { outcome, landPickIds } = await autopickWithSpies(leagueId);

      assert.ok(outcome, 'the Autopick landed');
      assert.equal(landPickIds[0], twin, `the first offered id is the different-position twin: ${landPickIds.join(', ')}`);
      assert.deepEqual(await rosterOf(leagueId, team1Id), [twin], 'the different-position twin is picked');
    } finally {
      await clearCase();
    }
  });

  test('a same-name, same-position twin with a different Team code is still offered (case 3)', async () => {
    try {
      const { leagueId, team1Id, twin } = await twinWorld({ twinTeam: 'LV' });

      const { outcome, landPickIds } = await autopickWithSpies(leagueId);

      assert.ok(outcome, 'the Autopick landed');
      assert.equal(landPickIds[0], twin, `the first offered id is the different-Team-code twin: ${landPickIds.join(', ')}`);
      assert.deepEqual(await rosterOf(leagueId, team1Id), [twin], 'the different-Team-code twin is picked');
    } finally {
      await clearCase();
    }
  });

  test('a twin rostered only in a second League is still offered (case 4)', async () => {
    try {
      const drafting = await seedPlayer('Twin Receiver', 'WR', 'KC', below - 3);
      const rostered = await seedPlayer('Twin Receiver', 'WR', 'KC', below - 2);
      await seedLeague([rostered]);
      const { leagueId, team1Id } = await seedLeague([]);

      const { outcome, landPickIds } = await autopickWithSpies(leagueId);

      assert.ok(outcome, 'the Autopick landed');
      assert.equal(landPickIds[0], drafting, `the first offered id is the twin not rostered here: ${landPickIds.join(', ')}`);
      assert.deepEqual(await rosterOf(leagueId, team1Id), [drafting], 'the twin rostered elsewhere does not block the pick');
    } finally {
      await clearCase();
    }
  });

  test('the candidate statement carries the shared identity key and is the only one that does (case 5)', async () => {
    try {
      const { leagueId } = await twinWorld();

      const { beforeLandPick } = await autopickWithSpies(leagueId);

      const keyed = beforeLandPick.filter((sql) => sql.includes('fn_normalize_nfl_team'));
      assert.equal(keyed.length, 1, `exactly one statement before landPick carries the identity key, found ${keyed.length}`);
      assert.ok(
        keyed[0].includes('"draft_queue"."rank"'),
        'the keyed statement is the candidate SELECT, one statement for the whole pool (no per-candidate read)'
      );
    } finally {
      await clearCase();
    }
  });
}
