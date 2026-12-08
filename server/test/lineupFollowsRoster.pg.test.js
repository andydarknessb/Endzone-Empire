/**
 * Disposable-Postgres test for "a lineup entry follows the roster" (#197):
 * the two claims the mocked unit tests state but cannot prove, because a
 * matcher fake has no rows and no WHERE clause.
 *
 * 1. The one-shot cleanup migration (20260823000002) deletes exactly the
 *    stale rows and nothing else - in particular it never touches a PAST
 *    week, which is the record of the week as played (#106), and it runs
 *    cleanly against a database that has no stale rows at all.
 * 2. The runtime operation `lineup.service.removeLineupEntries` deletes the
 *    same set, against real rows: current week and every future week for a
 *    player whose game has not kicked off, future weeks only once it has,
 *    and past weeks never.
 *
 * The two are asserted side by side deliberately. The migration exists
 * precisely to make the database agree with what the runtime will maintain
 * from now on; if they disagree where they are meant to agree, this file is
 * where that shows.
 *
 * THEY NO LONGER AGREE IN GENERAL, AND THE DIFFERENCE IS DELIBERATE (#228).
 * The runtime rule gained a second condition: the current-week row is spared
 * only if the game kicked off AND a tenure of this team covered that kickoff.
 * The one-shot migration keeps the kickoff-only rule it shipped with, so for
 * ONE input - a stale current-week row whose player's game kicked off but who
 * has no tenure covering it - the migration SPARES the row and the runtime
 * REMOVES it.
 *
 * That direction matters: the migration under-deletes rather than
 * over-deletes, and the next runtime departure takes the row anyway, so it is
 * self-correcting rather than data-losing. It is also not reachable in
 * production, where the migration matched zero rows (#205). It IS reachable
 * in the other environments this migration's own header names - a developer
 * database, a restored backup - which would get two different answers to the
 * same question.
 *
 * ONE CASE RUNS THE OTHER WAY, so "under-deletion, therefore self-correcting"
 * covers the divergence above but not the deploy straddle. The backfill opens
 * one tenure per CURRENT roster row (20260823000003), so a tenure already
 * CLOSED when it ran is unrecorded and is not reconstructed (ADR 0006): a
 * player held through his kickoff, dropped before the migration, then re-added
 * and dropped again after it, is judged on his new tenure alone, which begins
 * after the kickoff - so the spare does not fire and the runtime OVER-deletes
 * the row recording a week he did play (#106). Nothing puts that row back, but
 * it needs a drop predating the migration, so it cannot outlive the first week
 * starting after deploy - the boundary that migration's header calls history
 * starting here. Window long closed, production exposure nil at zero rows
 * (#205). Noted so the asymmetry reads as known, not as an oversight.
 *
 * So what these tests assert together is narrower than it was: the two agree
 * for every player whose tenure history is known, which is every player the
 * runtime will ever be called for from now on, because the trigger records
 * the tenure before `removeLineupEntries` is reached. The legacy row with no
 * tenure at all is where they part.
 *
 * Runs ONLY in the CI migration-smoke job (postgres:17 service), gated
 * twice: LINEUP_FOLLOWS_ROSTER_PG_TESTS=1 must be set explicitly, and every
 * DATABASE_URL* variable must be ABSENT -- connections are built from PG*
 * variables only, so a stray local run can never touch the shared
 * production database (server/knexfile.js loads .env; this file
 * deliberately does not). Mirrors teamNamesBackfill.pg.test.js's gating
 * exactly.
 *
 * Seeds and deletes its own far-future season in the single migration-smoke
 * database. See scripts/run-pg-tests.js for where this file sits in the run
 * order.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ENABLED = process.env.PG_TESTS === '1' || process.env.LINEUP_FOLLOWS_ROSTER_PG_TESTS === '1';
const URL_VARS = ['DATABASE_URL', 'DATABASE_URL_RUNTIME', 'DATABASE_URL_MIGRATIONS'];
const urlLeak = URL_VARS.filter((k) => process.env[k]);

if (!ENABLED) {
  test('lineup-follows-roster PG tests (skipped: set PG_TESTS=1 or LINEUP_FOLLOWS_ROSTER_PG_TESTS=1; CI migration-smoke runs these)', { skip: true }, () => {});
} else if (urlLeak.length > 0) {
  test('lineup-follows-roster PG tests refuse to run with DATABASE_URL* set', () => {
    assert.fail(`unset ${urlLeak.join(', ')} — these tests must only ever see a disposable PG* database`);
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

  const MIGRATION_NAME = '20260823000002_clean_stale_lineup_entries.js';
  // A season of its own, so nothing here can collide with another suite's
  // seed data in the shared disposable database.
  const SEASON = 2099;
  const PRIOR_SEASON = 2098;
  const CURRENT_WEEK = 10;
  const PAST_WEEK = 9;
  const FUTURE_WEEK = 11;

  let userId = null;
  const leagueIds = [];
  const playerIds = {};
  let latePlayerId = null;
  // teamA is the departing team, the one under test. teamB and teamC play
  // each other in a SETTLED week; teamA is deliberately not a party to that
  // matchup, or its own current week would be frozen and nothing would be
  // removed from it by either spelling of the rule.
  let teamA = null;
  let teamB = null;
  let teamC = null;

  /** Every lineup row this team still holds, as sorted "player/week" keys. */
  async function survivingRows(teamId, season = SEASON) {
    const result = await pool.query(
      `SELECT "player_id", "week" FROM "lineup_entries"
        WHERE "team_id" = $1 AND "season" = $2`,
      [teamId, season]
    );
    const nameById = Object.fromEntries(
      Object.entries(playerIds).map(([name, id]) => [id, name])
    );
    return result.rows.map((row) => `${nameById[row.player_id]}/${row.week}`).sort();
  }

  test.before(async () => {
    // The migrate/rollback/migrate smoke earlier in the CI job already left
    // every migration (including this one) applied. Roll THIS ONE back so
    // its up() can be re-run against seeded stale rows, exactly as it would
    // run against a real pre-#197 database.
    await knex.migrate.down({ name: MIGRATION_NAME });

    // Three managers, because a team is one per manager per league and the
    // settled matchup must be between two teams that are NOT the team under
    // test.
    const users = await pool.query(
      `INSERT INTO "users" ("username", "email", "password")
       VALUES ('lineup_follows_roster_pg1', 'lineup-follows-roster-pg1@example.invalid', 'x'),
              ('lineup_follows_roster_pg2', 'lineup-follows-roster-pg2@example.invalid', 'x'),
              ('lineup_follows_roster_pg3', 'lineup-follows-roster-pg3@example.invalid', 'x')
       RETURNING "id"`
    );
    userId = users.rows[0].id;

    const league = await pool.query(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week")
       VALUES ('PG Lineup Follows Roster', $1, 'pglfr1', $2, $3) RETURNING "id"`,
      [userId, SEASON, CURRENT_WEEK]
    );
    leagueIds.push(league.rows[0].id);

    const teams = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Departing'), ($1, $3, 'PG Settled'), ($1, $4, 'PG Settled Foe')
       RETURNING "id", "name"`,
      [league.rows[0].id, users.rows[0].id, users.rows[1].id, users.rows[2].id]
    );
    teamA = teams.rows.find((t) => t.name === 'PG Departing').id;
    teamB = teams.rows.find((t) => t.name === 'PG Settled').id;
    teamC = teams.rows.find((t) => t.name === 'PG Settled Foe').id;

    // KICKED's game has started, OPEN's has not, BYE has no game row at all
    // (a bye, or a week whose schedule was never synced). KEPT is still on
    // the roster and must be left alone whatever his schedule says.
    const players = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team")
       VALUES ('PG Kicked Off', 'RB', 'PGK'), ('PG Open', 'WR', 'PGO'),
              ('PG Bye', 'TE', 'PGB'), ('PG Kept', 'QB', 'PGQ')
       RETURNING "id", "name"`
    );
    for (const row of players.rows) {
      playerIds[row.name.replace('PG ', '').replace(/\s/g, '')] = row.id;
    }

    /*
     * A fifth player, deliberately NOT in `playerIds`, so he stays out of the
     * card `before` builds and out of `survivingRows`' vocabulary. The
     * post-kickoff-acquisition test needs a player with NO tenure history at
     * all, and every player in `playerIds` acquires one earlier in the file:
     * the runtime test drops each of them after backdating a tenure, which
     * leaves a CLOSED tenure covering kickoff. Re-adding such a player is the
     * #229 case and he is correctly spared, so reusing one would have proved
     * the opposite of what that test is for.
     */
    const late = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team")
       VALUES ('PG Late Pickup', 'RB', 'PGK') RETURNING "id"`
    );
    latePlayerId = late.rows[0].id;

    await pool.query(
      `INSERT INTO "nfl_games" ("season", "week", "nfl_team", "opponent", "kickoff_at")
       VALUES ($1, $2, 'PGK', 'PGO', now() - interval '3 hours'),
              ($1, $2, 'PGO', 'PGK', now() + interval '3 days'),
              ($1, $2, 'PGQ', 'PGK', now() - interval '3 hours')`,
      [SEASON, CURRENT_WEEK]
    );

    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
      [leagueIds[0], teamA, playerIds.Kept]
    );

    // Every player on a card for the past, current and future week. Three of
    // the four are no longer rostered, which is the whole defect.
    const rows = [];
    for (const week of [PAST_WEEK, CURRENT_WEEK, FUTURE_WEEK]) {
      for (const playerId of Object.values(playerIds)) {
        rows.push([leagueIds[0], teamA, playerId, SEASON, week]);
      }
    }
    for (const row of rows) {
      await pool.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
         VALUES ($1, $2, $3, $4, $5, 'BENCH')`,
        row
      );
    }

    // A stale row in a PAST SEASON, at a week number beyond the current one.
    // The season predicate is the only thing keeping it: `week >= 10` alone
    // would take it. Nothing in the current season can exercise that.
    await pool.query(
      `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
       VALUES ($1, $2, $3, $4, $5, 'BENCH')`,
      [leagueIds[0], teamA, playerIds.Open, PRIOR_SEASON, FUTURE_WEEK]
    );

    // Team B: a settled week, played against team C. Team A is deliberately
    // NOT a party to it - a matchup has two sides, and making team A the
    // away side would freeze team A's own current week and stop this suite
    // testing anything.
    await pool.query(
      `INSERT INTO "matchups" ("league_id", "season", "week", "home_team_id", "away_team_id", "final")
       VALUES ($1, $2, $3, $4, $5, true)`,
      [leagueIds[0], SEASON, CURRENT_WEEK, teamB, teamC]
    );
    await pool.query(
      `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
       VALUES ($1, $2, $3, $4, $5, 'BENCH')`,
      [leagueIds[0], teamB, playerIds.Bye, SEASON, CURRENT_WEEK]
    );
  });

  test.after(async () => {
    // Clean up the seeded rows and leave the schema fully migrated again
    // (knex_migrations row restored) so later CI steps in this job see the
    // same fully-migrated database the earlier `npm run migrate` produced.
    if (leagueIds.length > 0) {
      await pool.query(`DELETE FROM "leagues" WHERE "id" = ANY($1::int[])`, [leagueIds]);
    }
    const seededPlayerIds = Object.values(playerIds);
    if (seededPlayerIds.length > 0) {
      await pool.query(`DELETE FROM "players" WHERE "id" = ANY($1::int[])`, [seededPlayerIds]);
    }
    if (latePlayerId !== null) {
      await pool.query(`DELETE FROM "players" WHERE "id" = $1`, [latePlayerId]);
    }
    await pool.query(`DELETE FROM "nfl_games" WHERE "season" = $1`, [SEASON]);
    await pool.query(
      `DELETE FROM "users" WHERE "username" LIKE 'lineup_follows_roster_pg%'`
    );
    await knex.migrate.up({ name: MIGRATION_NAME });
    await pool.end();
    await knex.destroy();
  });

  test('the cleanup migration takes the stale unlocked rows and leaves every past week alone', async () => {
    assert.deepEqual(await survivingRows(teamA), [
      'KickedOff/9', 'Open/9', 'Bye/9', 'Kept/9',
      'KickedOff/10', 'Open/10', 'Bye/10', 'Kept/10',
      'KickedOff/11', 'Open/11', 'Bye/11', 'Kept/11',
    ].sort(), 'the pre-#197 state: every row stranded and still there');

    await knex.migrate.up({ name: MIGRATION_NAME });

    assert.deepEqual(await survivingRows(teamA), [
      // Past week: untouched in full, stale or not. This is the assertion
      // the acceptance criteria single out, and the one a careless
      // `week >= 1` predicate would break.
      'KickedOff/9', 'Open/9', 'Bye/9', 'Kept/9',
      // Current week: the kicked-off player keeps his row (he was on the
      // roster at kickoff and it carries his points), the still-rostered
      // player keeps his, and the two whose week is still open lose theirs.
      'KickedOff/10', 'Kept/10',
      // Future weeks: nothing but the rostered player survives.
      'Kept/11',
    ].sort());

    // A PAST SEASON is out of reach whatever its week number, which only the
    // season predicate can achieve: week 11 is >= the current week of 10.
    assert.deepEqual(await survivingRows(teamA, PRIOR_SEASON), ['Open/11']);
  });

  test('the cleanup migration leaves a settled week alone even where no game row answers', async () => {
    // Team B's own matchup for the current week is final. Its stale row is
    // for a player with no game that week, so the kickoff question alone
    // would have deleted it out of a week whose score is already settled -
    // and a settled week is scored from its entries with no roster join, so
    // that deletion would have moved the score.
    assert.deepEqual(await survivingRows(teamB), ['Bye/10']);
  });

  test('the cleanup migration matches nothing on a second pass', async () => {
    // The genuinely EMPTY-database case is the plain migrate/rollback/migrate
    // smoke that runs earlier in this same CI job, against a database with no
    // leagues at all. What this adds is the other end: run it again over rows
    // it has already cleaned and it must match nothing, throw nothing, and
    // take nothing else with it.
    //
    // up() first so this test does not depend on an earlier one having left
    // the migration applied; knex treats up() on an applied migration as a
    // no-op, and down() on an unapplied one as an error.
    await knex.migrate.up({ name: MIGRATION_NAME });
    const before = await pool.query(`SELECT COUNT(*)::int AS n FROM "lineup_entries"`);
    await knex.migrate.down({ name: MIGRATION_NAME });
    await knex.migrate.up({ name: MIGRATION_NAME });
    const after = await pool.query(`SELECT COUNT(*)::int AS n FROM "lineup_entries"`);

    assert.equal(after.rows[0].n, before.rows[0].n);
  });

  /**
   * A departure, as the six real callers actually perform one: the roster row
   * goes first, and `removeLineupEntries` cleans up after it inside the same
   * transaction. `acquiredAt` backdates the tenure the INSERT's trigger just
   * opened, which is the only way to express "he was already here last week"
   * against a live trigger that stamps `now()`.
   *
   * Doing it this way rather than calling the runtime operation for a player
   * who never had a roster row is what makes the tenure real: the DELETE's
   * trigger closes the tenure at `now()`, so what the spare predicate reads is
   * a genuinely closed tenure rather than a seeded row.
   */
  async function departAfterHolding(playerId, acquiredAt) {
    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
      [leagueIds[0], teamA, playerId]
    );
    await pool.query(
      `UPDATE "roster_tenures" SET "acquired_at" = $3
        WHERE "team_id" = $1 AND "player_id" = $2 AND "released_at" IS NULL`,
      [teamA, playerId, acquiredAt]
    );
    await pool.query(
      `DELETE FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`,
      [teamA, playerId]
    );
  }

  /** Every week's stale rows back on the card, so a departure has work to do. */
  async function reseedEntries(names) {
    for (const week of [PAST_WEEK, CURRENT_WEEK, FUTURE_WEEK]) {
      for (const name of names) {
        await pool.query(
          `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
           VALUES ($1, $2, $3, $4, $5, 'BENCH')
           ON CONFLICT ("team_id", "season", "week", "player_id") DO NOTHING`,
          [leagueIds[0], teamA, playerIds[name], SEASON, week]
        );
      }
    }
  }

  test('removeLineupEntries reaches the migration\'s rows for players whose tenure is known', async () => {
    const { removeLineupEntries } = require('../services/lineup.service');
    const league = { id: leagueIds[0], current_season: SEASON, current_week: CURRENT_WEEK };

    // Put the stale rows back, then let the runtime operation remove them
    // the way a drop would have, one departing player at a time.
    await reseedEntries(['KickedOff', 'Open', 'Bye']);

    for (const name of ['KickedOff', 'Open', 'Bye']) {
      // Each of them was on this roster well before his game (#228). Without
      // that the spare could not fire for anyone, because the trigger stamps
      // a tenure opened NOW, and now is after a kickoff three hours ago.
      await departAfterHolding(playerIds[name], new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
      const outcome = await removeLineupEntries(pool, {
        league, teamId: teamA, playerId: playerIds[name],
      });
      assert.equal(
        outcome.removedCurrentWeek,
        name !== 'KickedOff',
        `${name}: the current week goes unless his game has started and he was held for it`
      );
    }

    assert.deepEqual(await survivingRows(teamA), [
      'KickedOff/9', 'Open/9', 'Bye/9', 'Kept/9',
      'KickedOff/10', 'Kept/10',
      'Kept/11',
    ].sort(), 'exactly what the migration left, reached the other way, for players whose tenure is known');
  });

  test('a post-kickoff acquisition does not keep the row his game would have earned him (#228)', async () => {
    // The half of the rule no fake can prove, because it turns on a tenure
    // the DATABASE wrote: the trigger stamps `now()`, so a player acquired
    // after his game was played has a tenure that begins after kickoff.
    //
    // #197 made a surviving current-week row mean "he was on this roster at
    // kickoff". Kickoff alone cannot carry that: this player is locked by the
    // schedule while having been held for none of the game, so his row would
    // otherwise survive as evidence of a week he did not play here (#190).
    const { removeLineupEntries } = require('../services/lineup.service');
    const league = { id: leagueIds[0], current_season: SEASON, current_week: CURRENT_WEEK };

    // He is on team PGK, whose game kicked off three hours ago, and he has no
    // tenure history whatsoever.
    for (const week of [PAST_WEEK, CURRENT_WEEK, FUTURE_WEEK]) {
      await pool.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
         VALUES ($1, $2, $3, $4, $5, 'BENCH')`,
        [leagueIds[0], teamA, latePlayerId, SEASON, week]
      );
    }
    // Picked up NOW, after the game. No backdating: this is exactly what the
    // trigger writes on its own, which is the point of proving it here.
    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
      [leagueIds[0], teamA, latePlayerId]
    );
    const opened = await pool.query(
      `SELECT "acquired_at" > (SELECT "kickoff_at" FROM "nfl_games"
                                WHERE "season" = $3 AND "week" = $4 AND "nfl_team" = 'PGK')
              AS "after_kickoff"
         FROM "roster_tenures"
        WHERE "team_id" = $1 AND "player_id" = $2 AND "released_at" IS NULL`,
      [teamA, latePlayerId, SEASON, CURRENT_WEEK]
    );
    assert.equal(
      opened.rows[0].after_kickoff, true,
      'the trigger opened his tenure after his game had started, which is the premise of this test'
    );
    await pool.query(
      `DELETE FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`,
      [teamA, latePlayerId]
    );

    const outcome = await removeLineupEntries(pool, {
      league, teamId: teamA, playerId: latePlayerId,
    });

    assert.equal(
      outcome.removedCurrentWeek, true,
      'his game had kicked off, but no tenure covered it, so the row goes'
    );
    const weeks = await pool.query(
      `SELECT "week" FROM "lineup_entries"
        WHERE "team_id" = $1 AND "player_id" = $2 AND "season" = $3 ORDER BY "week"`,
      [teamA, latePlayerId, SEASON]
    );
    assert.deepEqual(
      weeks.rows.map((r) => r.week), [PAST_WEEK],
      'the current and future weeks went; the past week, the record of a week as played, did not'
    );
  });

  test('spentStartingSlots returns exactly the off-roster starting rows of the week (#627)', async () => {
    // The predicate no fake can prove: the anti-join against team_players and
    // the BENCH/IR and week scoping, against real rows. The unit tests assert
    // the query's text; this asserts what Postgres does with it.
    const { spentStartingSlots } = require('../services/lineup.service');

    const league = await pool.query(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week")
       VALUES ('PG Spent Slots', $1, 'pgspent', $2, $3) RETURNING "id"`,
      [userId, SEASON, CURRENT_WEEK]
    );
    leagueIds.push(league.rows[0].id);
    const spentLeagueId = league.rows[0].id;
    const team = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Spent Team') RETURNING "id"`,
      [spentLeagueId, userId]
    );
    const teamId = team.rows[0].id;

    // Kept is ROSTERED and starting; Kicked, Open and Bye hold rows with no
    // team_players behind them: a starter (the one the read is for), a bench
    // row and an IR row. A second off-roster starter row sits in the NEXT
    // week to pin the week predicate.
    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
      [spentLeagueId, teamId, playerIds.Kept]
    );
    const seed = [
      [playerIds.Kept, CURRENT_WEEK, 'QB'],
      [playerIds.KickedOff, CURRENT_WEEK, 'RB'],
      [playerIds.Open, CURRENT_WEEK, 'BENCH'],
      [playerIds.Bye, CURRENT_WEEK, 'IR'],
      [playerIds.KickedOff, FUTURE_WEEK, 'WR'],
    ];
    for (const [playerId, week, slot] of seed) {
      await pool.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [spentLeagueId, teamId, playerId, SEASON, week, slot]
      );
    }

    const spent = await spentStartingSlots(pool, { teamId, season: SEASON, week: CURRENT_WEEK });

    assert.deepEqual(
      spent, [{
        player_id: null,
        id: playerIds.KickedOff,
        name: 'PG Kicked Off',
        position: 'RB',
        nfl_team: 'PGK',
        injury_status: null,
        // #1235 (f2): injury_detail and week_stats ride along now, so this
        // entry gets an Edge line by the same rule as any other; neither
        // player has an injury_detail value or a player_stats row seeded
        // above, so both are null.
        injury_detail: null,
        // #1767: the latest NFL roster status row, for the Unavailable
        // verdict; none is seeded, so null.
        nfl_roster_status: null,
        photo_url: null,
        slot: 'RB',
        spent: true,
        week_stats: null,
      }],
      'the off-roster starter and nothing else: not the rostered starter, not the off-roster BENCH/IR rows, not another week'
    );
  });

  /**
   * #2388: a LIVE (non-final) week's readers against real rows. A standard
   * starter dropped after his kickoff keeps his spared row (#627): off
   * team_players, in a starting slot. settle scores that row, so the live
   * score, the card and the expected final must count it too; best ball and
   * the bench keep the current-roster join. The unit tests only pin which
   * statements join; this is where Postgres answers.
   */
  async function seedLiveLeague({ name, code, bestBall, heldAtKickoff = true }) {
    const users = await pool.query(
      `SELECT "id" FROM "users" WHERE "username" IN ('lineup_follows_roster_pg2', 'lineup_follows_roster_pg3') ORDER BY "username"`
    );
    const league = await pool.query(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week", "best_ball", "scoring_preset")
       VALUES ($1, $2, $3, $4, $5, $6, 'half_ppr') RETURNING "id"`,
      [name, userId, code, SEASON, CURRENT_WEEK, bestBall]
    );
    const leagueId = league.rows[0].id;
    leagueIds.push(leagueId);
    const teams = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Live Home'), ($1, $3, 'PG Live Away') RETURNING "id", "name"`,
      [leagueId, users.rows[0].id, users.rows[1].id]
    );
    const home = teams.rows.find((t) => t.name === 'PG Live Home').id;
    const away = teams.rows.find((t) => t.name === 'PG Live Away').id;
    // Kept is rostered and starts at QB. KickedOff (his game has started) is a
    // dropped starter at RB; Open is a dropped BENCH row. Neither is on team_players.
    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
      [leagueId, home, playerIds.Kept]
    );
    if (heldAtKickoff) {
      // #2391: a spared row exists only because a tenure covered his kickoff (#627),
      // and settle's rowsHeldAsPlayed asks for exactly that. Hold KickedOff from a day
      // ago, then drop him: the trigger closes the tenure now, after PGK's kickoff.
      await pool.query(
        `INSERT INTO "team_players" ("league_id", "team_id", "player_id") VALUES ($1, $2, $3)`,
        [leagueId, home, playerIds.KickedOff]
      );
      await pool.query(
        `UPDATE "roster_tenures" SET "acquired_at" = now() - interval '1 day'
          WHERE "team_id" = $1 AND "player_id" = $2 AND "released_at" IS NULL`,
        [home, playerIds.KickedOff]
      );
      await pool.query(`DELETE FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`, [home, playerIds.KickedOff]);
    }
    for (const [playerId, slot] of [[playerIds.Kept, 'QB'], [playerIds.KickedOff, 'RB'], [playerIds.Open, 'BENCH']]) {
      await pool.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [leagueId, home, playerId, SEASON, CURRENT_WEEK, slot]
      );
    }
    const matchup = await pool.query(
      `INSERT INTO "matchups" ("league_id", "season", "week", "home_team_id", "away_team_id", "final")
       VALUES ($1, $2, $3, $4, $5, false) RETURNING "id"`,
      [leagueId, SEASON, CURRENT_WEEK, home, away]
    );
    return { leagueId, home, matchupId: matchup.rows[0].id };
  }

  async function liveReaders(t, seeded) {
    const { installRecordingBroadcast } = require('./helpers/recordingBroadcast');
    const projectionService = require('../services/projection.service');
    const { scoreMatchups } = require('../services/matchupScoring.service');
    const { getMatchupDetail } = require('../services/matchupDetail.service');
    const { expectedFinalsForWeek } = require('../services/expectedFinal.service');
    installRecordingBroadcast(t);
    // The projection model is not under test: price everyone at 5 and keep the
    // real Start verdict accessor.
    t.mock.method(projectionService, 'getWeeklyProjections', async () => ({
      modelVersion: 'test',
      projections: new Map(),
      pointsFor: () => 5,
      detailFor: () => null,
      positionBaselineFor: () => false,
      startVerdictFor: (id) => projectionService
        .toWeeklyProjectionResult({ projections: new Map([[id, { factors: { availability: {} } }]]) })
        .startVerdictFor(id),
    }));
    const { scored } = await scoreMatchups({ leagueId: seeded.leagueId, season: SEASON, week: CURRENT_WEEK });
    const client = await pool.connect();
    let detail;
    try {
      detail = await getMatchupDetail({
        leagueId: seeded.leagueId, matchupId: seeded.matchupId, viewerUserId: userId, client,
      });
    } finally {
      client.release();
    }
    const league = (await pool.query(`SELECT * FROM "leagues" WHERE "id" = $1`, [seeded.leagueId])).rows[0];
    const expected = (await expectedFinalsForWeek({
      league, season: SEASON, week: CURRENT_WEEK, teamIds: [seeded.home], db: pool,
    })).get(seeded.home);
    const ids = (rows) => rows.map((r) => r.id ?? r.playerId);
    return {
      score: scored.find((m) => m.matchupId === seeded.matchupId).homeScore,
      detailStarters: ids(detail.home.starters),
      detailBench: ids(detail.home.bench),
      efStarters: ids(expected.starters),
      efBench: ids(expected.bench),
    };
  }

  test('a live standard week still counts a starter dropped after kickoff, and keeps a dropped bench row off (#2388)', async (t) => {
    const seeded = await seedLiveLeague({ name: 'PG Live Standard', code: 'pglivestd', bestBall: false });
    await pool.query(
      `INSERT INTO "player_stats" ("player_id", "season", "week", "stats")
       VALUES ($1, $2, $3, '{"rushingYards": 100}'), ($4, $2, $3, '{"rushingYards": 100}')
       ON CONFLICT ("player_id", "season", "week") DO UPDATE SET "stats" = EXCLUDED."stats"`,
      [playerIds.KickedOff, SEASON, CURRENT_WEEK, playerIds.Open]
    );
    const r = await liveReaders(t, seeded);
    assert.ok(r.score > 0, 'the live score counts the dropped starter (a)');
    assert.ok(r.detailStarters.includes(playerIds.KickedOff), 'the card lists him as a starter (b)');
    assert.ok(r.efStarters.includes(playerIds.KickedOff), 'the expected final prices him (c)');
    assert.equal(r.detailBench.includes(playerIds.Open), false, 'a dropped bench row is not on the card bench');
    assert.equal(r.efBench.includes(playerIds.Open), false, 'a dropped bench row is not in the expected final');
    assert.equal(r.efStarters.includes(playerIds.Open), false);
  });

  // #2391: the same dropped starter with NO tenure covering his kickoff is a row settle would
  // exclude, so the live readers must leave him out too.
  test('a live standard week leaves out a dropped starter no tenure covered at kickoff (#2391)', async (t) => {
    const seeded = await seedLiveLeague({ name: 'PG Live Unheld', code: 'pgliveunh', bestBall: false, heldAtKickoff: false });
    await pool.query(
      `INSERT INTO "player_stats" ("player_id", "season", "week", "stats")
       VALUES ($1, $2, $3, '{"rushingYards": 100}')
       ON CONFLICT ("player_id", "season", "week") DO UPDATE SET "stats" = EXCLUDED."stats"`,
      [playerIds.KickedOff, SEASON, CURRENT_WEEK]
    );
    const r = await liveReaders(t, seeded);
    assert.equal(r.score, 0, 'the live score leaves him out, as settle does');
    assert.equal(r.detailStarters.includes(playerIds.KickedOff), false);
    assert.equal(r.efStarters.includes(playerIds.KickedOff), false);
  });

  test('a live best-ball week keeps the roster join: the dropped starter is excluded from all three (#2388)', async (t) => {
    const seeded = await seedLiveLeague({ name: 'PG Live Best Ball', code: 'pglivebb', bestBall: true });
    const r = await liveReaders(t, seeded);
    assert.equal(r.score, 0, 'the dropped starter does not score');
    for (const list of [r.detailStarters, r.detailBench, r.efStarters, r.efBench]) {
      assert.equal(list.includes(playerIds.KickedOff), false);
    }
  });

  // #3259: a drop committed between getLineup's roster read and its lineup read.
  // The old fill re-inserted the dropped starter from that stale roster, and the
  // stray RB row held a seat, so the next save into RB was refused as 3/2.
  test('a drop committed mid-read leaves no current-week row for him, and the next starting save passes (#3259)', async (t) => {
    const lineupService = require('../services/lineup.service');
    const modulePool = require('../modules/pool');
    const league = await pool.query(
      `INSERT INTO "leagues" ("name", "owner_id", "invite_code", "current_season", "current_week")
       VALUES ('PG Fill Race', $1, 'pgfillrc', $2, $3) RETURNING "id"`,
      [userId, SEASON, CURRENT_WEEK]
    );
    const raceLeagueId = league.rows[0].id;
    leagueIds.push(raceLeagueId); // the after hook removes it even if seeding fails below
    const team = await pool.query(
      `INSERT INTO "teams" ("league_id", "owner_id", "name")
       VALUES ($1, $2, 'PG Fill Race Team') RETURNING "id"`,
      [raceLeagueId, userId]
    );
    const raceTeamId = team.rows[0].id;
    const players = await pool.query(
      `INSERT INTO "players" ("name", "position", "nfl_team")
       VALUES ('PG Race Dropped', 'RB', 'PGR'), ('PG Race Starter', 'RB', 'PGR'), ('PG Race Bench', 'RB', 'PGR')
       RETURNING "id", "name"`
    );
    const id = Object.fromEntries(players.rows.map((row) => [row.name.replace('PG Race ', ''), row.id]));
    // PGR plays PGS in a game that has not kicked off, so no lock applies to the save.
    await pool.query(
      `INSERT INTO "nfl_games" ("season", "week", "nfl_team", "opponent", "kickoff_at")
       VALUES ($1, $2, 'PGR', 'PGS', now() + interval '3 days'), ($1, $2, 'PGS', 'PGR', now() + interval '3 days')`,
      [SEASON, CURRENT_WEEK]
    );
    await pool.query(
      `INSERT INTO "team_players" ("league_id", "team_id", "player_id")
       VALUES ($1, $2, $3), ($1, $2, $4), ($1, $2, $5)`,
      [raceLeagueId, raceTeamId, id.Dropped, id.Starter, id.Bench]
    );
    // Dropped started last week, so the copy-forward would seat him at RB again.
    // This week he has no row: he is the Player the lineup read is missing.
    for (const [playerId, week, slot] of [
      [id.Dropped, PAST_WEEK, 'RB'], [id.Starter, PAST_WEEK, 'RB'], [id.Bench, PAST_WEEK, 'BENCH'],
      [id.Starter, CURRENT_WEEK, 'RB'], [id.Bench, CURRENT_WEEK, 'BENCH'],
    ]) {
      await pool.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [raceLeagueId, raceTeamId, playerId, SEASON, week, slot]
      );
    }

    let dropped = false;
    const connect = modulePool.connect.bind(modulePool);
    t.mock.method(modulePool, 'connect', async () => {
      const client = await connect();
      const query = client.query.bind(client);
      client.query = async (sql, params) => {
        const result = await query(sql, params);
        if (!dropped && /^SELECT "team_players"\."player_id"/.test(sql)) {
          dropped = true;
          // A second connection drops him and commits before getLineup reads the lineup.
          await pool.query(
            `DELETE FROM "team_players" WHERE "team_id" = $1 AND "player_id" = $2`,
            [raceTeamId, id.Dropped]
          );
        }
        return result;
      };
      return client;
    });

    try {
      await lineupService.getLineup({ leagueId: raceLeagueId, userId, week: CURRENT_WEEK });
      assert.equal(dropped, true, 'the drop committed between the roster read and the lineup read');
      const stray = await pool.query(
        `SELECT 1 FROM "lineup_entries"
          WHERE "team_id" = $1 AND "season" = $2 AND "week" = $3 AND "player_id" = $4`,
        [raceTeamId, SEASON, CURRENT_WEEK, id.Dropped]
      );
      assert.equal(stray.rows.length, 0, 'a Player no longer on the roster gets no current-week row');
      // RB is two seats: the starter holds one, so the bench player takes the other.
      await lineupService.setLineup({
        leagueId: raceLeagueId, userId, week: CURRENT_WEEK,
        moves: [{ playerId: id.Bench, slot: 'RB' }],
      });
    } finally {
      await pool.query(`DELETE FROM "leagues" WHERE "id" = $1`, [raceLeagueId]);
      await pool.query(`DELETE FROM "players" WHERE "id" = ANY($1::int[])`, [Object.values(id)]);
    }
  });
}
