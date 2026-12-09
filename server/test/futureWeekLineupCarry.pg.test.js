/**
 * Disposable-Postgres test for a future week that was only looked at: a read
 * of week N+1 must not freeze week N's lineup into it. Before the fix the
 * read materialized week N+1's rows, the manager's later saves wrote week N
 * alone, and the week advance found a row for every player and copied
 * nothing, so the stale rows became the current lineup: a recovered player
 * was back in IR and benched starters were starting again.
 *
 * Real rows and real WHERE clauses are the point: the copy-forward source is
 * a MAX("week") subquery and the bug lives in which rows already exist, which
 * a matcher fake cannot hold.
 *
 * Gated like kickoffWaiverHold.pg.test.js: PG_TESTS=1 and no DATABASE_URL*.
 * scripts/run-pg-tests.js discovers this file by its *.pg.test.js name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.PG_TESTS === '1' || process.env.FUTURE_WEEK_LINEUP_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('future-week lineup PG tests (skipped: set PG_TESTS=1 or FUTURE_WEEK_LINEUP_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('future-week lineup PG tests refuse to run with DATABASE_URL* set', () => {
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
  const { getLineup, setLineup } = require('../services/lineup.service');
  const { getMatchupDetail } = require('../services/matchupDetail.service');
  const modulePool = require('../modules/pool');

  const SEASON = 2094;
  const WEEK = 5;

  let ownerId = null;
  let rivalId = null;
  let leagueId = null;
  let teamId = null;
  let rivalTeamId = null;
  const players = {};

  async function slots(week) {
    const result = await pool.query(
      `SELECT "player_id", "slot" FROM "lineup_entries"
       WHERE "team_id" = $1 AND "season" = $2 AND "week" = $3`,
      [teamId, SEASON, week]
    );
    const nameById = Object.fromEntries(Object.entries(players).map(([name, id]) => [id, name]));
    return Object.fromEntries(result.rows.map((row) => [nameById[row.player_id], row.slot]));
  }

  /** Week 5 as the manager left it; no later week exists yet. */
  async function resetTo(weekFive, injuryByName = {}) {
    await pool.query(`DELETE FROM "lineup_entries" WHERE "team_id" = $1`, [teamId]);
    await pool.query(`DELETE FROM "projection_runs" WHERE "season" = $1`, [SEASON]);
    await pool.query(`UPDATE "leagues" SET "current_week" = $2 WHERE "id" = $1`, [leagueId, WEEK]);
    for (const [name, id] of Object.entries(players)) {
      await pool.query(`UPDATE "players" SET "injury_status" = $2 WHERE "id" = $1`, [id, injuryByName[name] || null]);
      await pool.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [leagueId, teamId, id, SEASON, WEEK, weekFive[name]]
      );
    }
  }

  async function advanceWeek() {
    await pool.query(`UPDATE "leagues" SET "current_week" = $2 WHERE "id" = $1`, [leagueId, WEEK + 1]);
    // The new week's first touch, as the advance and every lineup read make it.
    await getLineup({ leagueId, userId: ownerId });
  }

  test.before(async () => {
    const users = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('fwl_owner', 'fwl-owner@example.invalid', 'x') RETURNING "id"`
    );
    ownerId = users.rows[0].id;
    const league = await pool.query(
      `INSERT INTO "leagues"
         ("name", "owner_id", "invite_code", "current_season", "current_week",
          "roster_limit", "ir_slots", "waiver_period_hours", "draft_status")
       VALUES ('PG Future Week Lineup', $1, 'fwl001', $2, $3, 10, 1, 24, 'complete')
       RETURNING "id"`,
      [ownerId, SEASON, WEEK]
    );
    leagueId = league.rows[0].id;
    const team = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Future Week') RETURNING "id"`,
      [leagueId, ownerId]
    );
    teamId = team.rows[0].id;
    // The other side of a Matchup; it holds no Players.
    const rival = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('fwl_rival', 'fwl-rival@example.invalid', 'x') RETURNING "id"`
    );
    rivalId = rival.rows[0].id;
    const rivalTeam = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Future Week Rival') RETURNING "id"`,
      [leagueId, rivalId]
    );
    rivalTeamId = rivalTeam.rows[0].id;
    const inserted = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team")
       VALUES ('FWL Stash', 'RB', 'SEA'), ('FWL First QB', 'QB', 'KC'), ('FWL Second QB', 'QB', 'BUF')
       RETURNING "id"`
    );
    [players.stash, players.firstQb, players.secondQb] = inserted.rows.map((row) => row.id);
    for (const id of Object.values(players)) {
      await pool.query(
        `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
        [leagueId, teamId, id]
      );
    }
  });

  test.after(async () => {
    await pool.query(`DELETE FROM "projection_runs" WHERE "season" = $1`, [SEASON]);
    if (leagueId != null) await pool.query(`DELETE FROM "leagues" WHERE "id" = $1`, [leagueId]);
    const ids = Object.values(players);
    if (ids.length > 0) await pool.query(`DELETE FROM "players" WHERE "id" = ANY($1::int[])`, [ids]);
    await pool.query(`DELETE FROM "users" WHERE "id" = ANY($1::int[])`, [[ownerId, rivalId].filter((id) => id != null)]);
    await pool.end();
    await modulePool.end();
  });

  test('looking at next week keeps none of its lineup rows, and keeps the projection run the read wrote', async () => {
    await resetTo({ stash: 'BENCH', firstQb: 'QB', secondQb: 'BENCH' });

    const lineup = await getLineup({ leagueId, userId: ownerId, week: WEEK + 1 });

    assert.equal(lineup.entries.length, 3, 'the read still shows the carried-forward lineup');
    assert.deepEqual(await slots(WEEK + 1), {});
    // The run is written on the same connection after the lineup rows are read:
    // undoing the rows must not undo it, or every look at a later week prices it again.
    const runs = await pool.query(
      `SELECT 1 FROM "projection_runs" WHERE "season" = $1 AND "week" = $2`,
      [SEASON, WEEK + 1]
    );
    assert.equal(runs.rows.length, 1);
  });

  test("looking at next week's Matchup keeps none of its lineup rows, and still counts its starters", async () => {
    await resetTo({ stash: 'BENCH', firstQb: 'QB', secondQb: 'BENCH' });
    const matchup = await pool.query(
      `INSERT INTO "matchups" ("league_id", "season", "week", "home_team_id", "away_team_id")
       VALUES ($1, $2, $3, $4, $5) RETURNING "id"`,
      [leagueId, SEASON, WEEK + 1, teamId, rivalTeamId]
    );

    const client = await pool.connect();
    let detail;
    try {
      detail = await getMatchupDetail({ leagueId, matchupId: matchup.rows[0].id, viewerUserId: ownerId, client });
    } finally {
      client.release();
    }

    assert.deepEqual(detail.home.starters.map((row) => row.id), [players.firstQb]);
    // The decorator reads the week's rows too: a preview that undid them first would count nobody.
    assert.equal(detail.home.playersRemaining, 1);
    // The what-if reads after the rows are gone, on purpose: a week with no stats has no move to advise.
    assert.deepEqual(
      { delta: detail.viewerWhatIf.delta, swaps: detail.viewerWhatIf.swaps },
      { delta: 0, swaps: [] }
    );
    assert.deepEqual(await slots(WEEK + 1), {});
  });

  test('a player moved out of IR is not back in IR after the week advances, though next week was looked at first', async () => {
    await resetTo({ stash: 'IR', firstQb: 'QB', secondQb: 'BENCH' }, { stash: 'O' });

    await getLineup({ leagueId, userId: ownerId, week: WEEK + 1 });
    await pool.query(`UPDATE "players" SET "injury_status" = NULL WHERE "id" = $1`, [players.stash]);
    await setLineup({ leagueId, userId: ownerId, week: WEEK, moves: [{ playerId: players.stash, slot: 'BENCH' }] });
    await advanceWeek();

    assert.equal((await slots(WEEK + 1)).stash, 'BENCH');
  });

  test('a starter swap carries into the next week, though next week was looked at first', async () => {
    await resetTo({ stash: 'BENCH', firstQb: 'QB', secondQb: 'BENCH' });

    await getLineup({ leagueId, userId: ownerId, week: WEEK + 1 });
    await setLineup({
      leagueId,
      userId: ownerId,
      week: WEEK,
      moves: [{ playerId: players.firstQb, slot: 'BENCH' }, { playerId: players.secondQb, slot: 'QB' }],
    });
    await advanceWeek();

    assert.deepEqual(await slots(WEEK + 1), { stash: 'BENCH', firstQb: 'BENCH', secondQb: 'QB' });
  });

  test('a player who leaves IR leaves it in the weeks saved ahead of time, and nothing else there moves', async () => {
    await resetTo({ stash: 'IR', firstQb: 'QB', secondQb: 'BENCH' }, { stash: 'O' });
    // Week 4 is history: he was stashed then, and that row is the record of it.
    await pool.query(
      `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
       VALUES ($1, $2, $3, $4, $5, 'IR')`,
      [leagueId, teamId, players.stash, SEASON, WEEK - 1]
    );
    // Week 6 saved ahead with him still stashed; week 7 saved ahead with him already on the bench.
    await setLineup({
      leagueId,
      userId: ownerId,
      week: WEEK + 1,
      moves: [{ playerId: players.firstQb, slot: 'BENCH' }, { playerId: players.secondQb, slot: 'QB' }],
    });
    await setLineup({ leagueId, userId: ownerId, week: WEEK + 2, moves: [{ playerId: players.stash, slot: 'BENCH' }] });

    await pool.query(`UPDATE "players" SET "injury_status" = NULL WHERE "id" = $1`, [players.stash]);
    await setLineup({ leagueId, userId: ownerId, week: WEEK, moves: [{ playerId: players.stash, slot: 'BENCH' }] });

    assert.deepEqual(await slots(WEEK + 1), { stash: 'BENCH', firstQb: 'BENCH', secondQb: 'QB' });
    assert.deepEqual(await slots(WEEK + 2), { stash: 'BENCH', firstQb: 'BENCH', secondQb: 'QB' });
    assert.deepEqual(await slots(WEEK - 1), { stash: 'IR' });
  });

  test('a week the manager saved ahead of time keeps that lineup through the advance', async () => {
    await resetTo({ stash: 'BENCH', firstQb: 'QB', secondQb: 'BENCH' });

    await setLineup({
      leagueId,
      userId: ownerId,
      week: WEEK + 1,
      moves: [{ playerId: players.firstQb, slot: 'BENCH' }, { playerId: players.secondQb, slot: 'QB' }],
    });
    await advanceWeek();

    assert.deepEqual(await slots(WEEK + 1), { stash: 'BENCH', firstQb: 'BENCH', secondQb: 'QB' });
    assert.deepEqual(await slots(WEEK), { stash: 'BENCH', firstQb: 'QB', secondQb: 'BENCH' });
  });
}
