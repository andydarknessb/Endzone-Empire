const test = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../modules/pool');
const projection = require('../services/projection.service');
const poolProjection = require('../services/poolProjection');
const features = require('../services/projectionFeatures');
const model = require('../services/projectionModel');
const { unavailableFor } = require('../services/unavailable');
const { SCORING_PRESETS, SCORING_RULES, calculateFantasyPoints } = require('../services/scoringRules');
const { createFakePool } = require('./helpers/fakePool');

// #3266: the statement allowance both writers issue inside their transaction.
const ALLOWANCE = 'SET LOCAL statement_timeout = 120000';

/**
 * These tests drive the real engine against a mocked `pool`, so the SQL the
 * engine actually issues (the input-cutoff filter, the batched reads, the
 * versioned cache lookup) is part of what is under test rather than something
 * re-implemented in the test file.
 */

const SEASON = 2026;

/** A league row; `scoring_rules` null means the app defaults (half-PPR). */
const league = (scoringRules = null, id = 1) => ({ id, scoring_rules: scoringRules, best_ball: false });

const player = (id, position, overrides = {}) => ({
  id,
  name: `p${id}`,
  position,
  nfl_team: 'BUF',
  team_key: 'BUF',
  injury_status: null,
  injury_detail: null,
  adp: null,
  ...overrides,
});

const weeklyRow = (playerId, week, stats, season = SEASON) => ({
  player_id: playerId, season, week, stats,
});

/**
 * Dispatch pool.query by SQL fragment. Every table the engine touches has an
 * entry, so an unexpected query fails loudly instead of silently returning
 * empty rows and making a broken feature look like a missing-data case.
 */
function mockPool(t, {
  players = [],
  weeklyStats = [],
  seasonStats = [],
  targetSchedule = [],
  priorSchedule = [],
  leagueScan = [],
  defenseGames = [],
  // #1443: `{ week, scoring_team, points }` rows of the defenses' points-allowed
  // read; only a v3.2 `kicker` block issues it.
  teamScoring = [],
  // #1485: the prior-season opponent seed. Routed separately from
  // `leagueScan`/`defenseGames` because the query text is deliberately
  // disjoint from theirs (aliased "pps" / "prior_games") so both scans can
  // run in the same request without one mock swallowing the other's query.
  priorSeasonScan = [],
  priorDefenseGames = [],
  byeRows = [],
  // #1924: `{ player_id, rank }` rows of each player's latest depth chart
  // capture; only a Challenger's constants ever issue the read.
  depthChartRows = [],
  runRow = null,
  // #1403: the weeks that HAVE a run under the batch (`"week" = ANY`) shape;
  // null means every requested week does (the single-week shape ignores it).
  runWeeks = null,
  cachedRows = [],
  leagueRow = null,
  // #1767: `{ player_id, nfl_roster_status }` rows for the live cache path's
  // NFL roster status read.
  rosterStatusRows = [],
  // #1790: when set, the roster status query throws this instead of
  // returning `rosterStatusRows`, so a test can drive completeRun's degrade
  // path without faking a whole failing table.
  rosterStatusError = null,
  // #2776: when set, the projection cache write throws this, so a test can drive
  // completeRun's cache-write catch on a transaction client.
  cacheWriteError = null,
  // Start verdict (spec #2042): `player_practice_observations` rows and the
  // players' kickoff rows for the single-week reader's Practice participation read.
  practiceRows = [],
  kickoffRows = [],
  // #1441 (v3.2): `{ player_id, week }` weeks a scheduled holdout capture recorded
  // the player at active probability 0; read only under the Appearance rate switch.
  capturedOut = [],
  // #1442: the census of every player with his prior-season row, read only when
  // the draft-market prior serves the week.
  adpCensus = [],
  onQuery = null,
} = {}) {
  const calls = [];
  t.mock.method(pool, 'query', async (sql, params) => {
    const text = String(sql);
    calls.push({ text, params });
    if (onQuery) onQuery(text, params);
    if (text.includes('FROM "projection_snapshot_players"')) return { rows: capturedOut };
    if (text.includes('FROM "leagues" WHERE "id" = $1')) return { rows: leagueRow ? [leagueRow] : [] };
    if (text.includes('FROM "projection_runs"')) {
      if (text.includes('"week" = ANY')) {
        const weeks = (params[1] || []).filter((week) => !runWeeks || runWeeks.includes(week));
        return { rows: runRow ? weeks.map((week) => ({ ...runRow, week })) : [] };
      }
      return { rows: runRow ? [runRow] : [] };
    }
    if (text.includes('INSERT INTO "projection_runs"')) {
      return { rows: [{ id: 99, generated_at: new Date('2026-09-10T00:00:00Z'), input_cutoff: params[4] }] };
    }
    if (text.includes('FROM "player_week_projections"')) {
      if (text.includes('"run_id" = ANY')) {
        return { rows: cachedRows.map((row) => ({ run_id: runRow ? runRow.id : null, ...row })) };
      }
      return { rows: cachedRows };
    }
    if (text.includes('INSERT INTO "player_week_projections"')) {
      if (cacheWriteError) throw cacheWriteError;
      return { rows: [], rowCount: 1 };
    }
    if (text.includes('FROM "players" WHERE "id" = ANY')) return { rows: players };
    if (text.includes('FROM "player_nfl_roster_status"')) {
      if (rosterStatusError) throw rosterStatusError;
      return { rows: rosterStatusRows };
    }
    if (text.includes('FROM "player_depth_chart"')) return { rows: depthChartRows };
    if (text.includes('FROM "player_practice_observations"')) return { rows: practiceRows };
    if (text.includes('MIN("g"."kickoff_at")')) return { rows: kickoffRows };
    if (text.includes('LEFT JOIN "player_season_stats" "pss"')) return { rows: adpCensus };
    if (text.includes('FROM "player_season_stats"')) return { rows: seasonStats };
    if (text.includes('AS "scoring_team"')) return { rows: teamScoring };
    if (text.includes('"player_stats" "pps"')) return { rows: priorSeasonScan };
    if (text.includes('FROM "player_stats" "ps"')) return { rows: leagueScan };
    if (text.includes('FROM "player_stats"')) return { rows: weeklyStats };
    if (text.includes('AS "prior_games"')) return { rows: priorDefenseGames };
    if (text.includes('COUNT(*)::int AS "games"')) return { rows: defenseGames };
    if (text.includes('JOIN unnest(')) return { rows: byeRows };
    if (text.includes('FROM "nfl_games"') && text.includes('"week" = $2')) return { rows: targetSchedule };
    // The completed-week schedule read spans the whole history window, so it is
    // the one bounded by "season" >= $1 rather than by a bare week comparison.
    if (text.includes('FROM "nfl_games"') && text.includes('"season" >= $1')) return { rows: priorSchedule };
    if (text.includes('FROM "game_weather_snapshots"')) return { rows: [] };
    throw new Error(`unexpected query: ${text.slice(0, 120)}`);
  });
  return calls;
}

const run = (options) =>
  projection.getWeeklyProjections({ weatherService: false, ...options });

// ---------------------------------------------------------------------------
// Baseline, fallbacks, and the "missing is not zero" rule
// ---------------------------------------------------------------------------

test('a No NFL team player projects a number but reads hard-unavailable (no_team)', async (t) => {
  mockPool(t, {
    players: [player(1, 'QB', { nfl_team: null, team_key: null })],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { passingYards: 250, passingTDs: 2 })),
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  const projected = result.projections.get(1);
  assert.equal(projected.factors.availability.reason, 'no_team');
  assert.equal(projected.factors.availability.available, false);
  assert.equal(projected.factors.availability.activeProbability, 0);
  assert.ok(projected.median > 0, 'the pace still reads');
});

// #2144: a projection is priced under a league's rules, so a read with no
// league refuses; a reader with none by design says PUBLIC.
test('#2144 getWeeklyProjections without a league rejects instead of pricing under standard rules', async (t) => {
  const calls = mockPool(t, { players: [player(1, 'RB')] });

  await assert.rejects(run({ season: SEASON, week: 5, playerIds: [1] }), /requires a league/);
  await assert.rejects(run({ season: SEASON, week: 5, league: null, playerIds: [1] }), /requires a league/);
  assert.equal(calls.length, 0, 'the refusal comes before any read');
});

test('#2144 league: PUBLIC prices under standard rules, the scoring hash of no league scope', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70, rushingTDs: 1 })),
  });

  const result = await run({ season: SEASON, week: 5, league: projection.PUBLIC, playerIds: [1] });

  assert.equal(result.scoringHash, model.scoringHash(SCORING_RULES));
  assert.notEqual(result.scoringHash, model.scoringHash(SCORING_PRESETS.ppr), 'a PPR league is a different run');
  assert.ok(result.projections.get(1).median > 0);
});

// #1767: the live cache path reads the NFL roster status and a fresh Practice
// squad row makes the player hard-unavailable without moving any projected
// number (the #1589 precedent).
test('a Practice squad player reads hard-unavailable (practice_squad) with the same mean and median as without the status', async (t) => {
  const stats = Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70, rushingTDs: 1 }));
  mockPool(t, { players: [player(1, 'RB')], weeklyStats: stats });
  const baseline = (await run({ season: SEASON, week: 5, league: league(), playerIds: [1] })).projections.get(1);
  t.mock.restoreAll();

  const nflRosterStatus = { status: 'practice_squad', capturedAt: new Date(Date.now() - 3600 * 1000).toISOString() };
  mockPool(t, {
    players: [player(1, 'RB')], weeklyStats: stats, rosterStatusRows: [{ player_id: 1, nfl_roster_status: nflRosterStatus }],
  });
  const projected = (await run({ season: SEASON, week: 5, league: league(), playerIds: [1] })).projections.get(1);

  assert.equal(projected.factors.availability.reason, 'practice_squad');
  assert.equal(projected.factors.availability.available, false);
  assert.equal(projected.activeProbability, 0);
  assert.equal(baseline.activeProbability, 1);
  assert.equal(projected.mean, baseline.mean);
  assert.equal(projected.median, baseline.median);
  assert.equal(projected.p10, baseline.p10);
  assert.equal(projected.p90, baseline.p90);
});

// DEVIATIONS entry 4: only the live cache path reads it. A direct
// generateProjections call (the holdout capture, backtest replays, the
// successor evaluator) issues no roster-status query and reads Active.
test('generateProjections called directly issues no NFL roster status read and reads every player Active', async (t) => {
  const calls = mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
    rosterStatusRows: [{ player_id: 1, nfl_roster_status: { status: 'practice_squad', capturedAt: new Date().toISOString() } }],
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
  });
  assert.equal(calls.some((call) => call.text.includes('"player_nfl_roster_status"')), false);
  assert.equal(generated.projections.get(1).factors.availability.available, true);
});

// #1790: completeRun's roster-status read degrades to "every player Active"
// on failure, the same shape the weather/odds reads degrade to "no context"
// - but ONLY on the POOL is that degrade actually safe with no bracket: the
// pool has no transaction for a failed statement to abort. (The weather, odds
// and expert reads carry the same 25P02 hazard on a TRANSACTION client;
// #1813 brackets them in their own savepoints too, tested below.)
test('completeRun degrades to every player Active when the roster status read fails on the pool, issuing no SAVEPOINT', async (t) => {
  const calls = mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
    rosterStatusError: new Error('roster status table unavailable'),
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  const projected = result.projections.get(1);
  assert.equal(projected.factors.availability.available, true, 'a failed read reads every player Active');
  assert.equal(calls.some((call) => call.text.includes('SAVEPOINT')), false, 'the pool needs no savepoint bracket');
});

/**
 * #1790: a client that behaves like a real Postgres connection mid
 * transaction - any failed query aborts it (25P02), and every later query on
 * it keeps failing until a `ROLLBACK TO SAVEPOINT` clears the abort. Built
 * on top of `mockPool`'s dispatch so every OTHER query completeRun issues
 * (the player read, the run upsert, the cache write...) is served exactly as
 * it is on the pool; only the roster-status query and the transaction-control
 * statements are handled here. A distinct object from `pool` itself, which is
 * what completeRun's SAVEPOINT bracket keys its decision on.
 */
function txAbortClient(t, options) {
  mockPool(t, options);
  let aborted = false;
  const statements = [];
  return {
    statements,
    query: async (sql, params) => {
      const text = String(sql).trim();
      statements.push(text);
      if (/^SAVEPOINT\b/.test(text)) return { rows: [] };
      if (/^RELEASE SAVEPOINT\b/.test(text)) return { rows: [] };
      if (/^ROLLBACK TO SAVEPOINT\b/.test(text)) {
        aborted = false;
        return { rows: [] };
      }
      if (aborted) {
        const err = new Error('current transaction is aborted, commands ignored until end of transaction block');
        err.code = '25P02';
        throw err;
      }
      try {
        return await pool.query(sql, params);
      } catch (err) {
        aborted = true;
        throw err;
      }
    },
  };
}

test('completeRun on a transaction client leaves the transaction usable and generates the run after a failed roster status read (#1790)', async (t) => {
  const client = txAbortClient(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
    rosterStatusError: new Error('roster status table unavailable'),
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], client });
  const projected = result.projections.get(1);
  assert.equal(projected.factors.availability.available, true, 'the failed read still degrades to Active');
  assert.ok(client.statements.includes('SAVEPOINT nfl_roster_status'), 'the read is wrapped in a savepoint');
  assert.ok(
    client.statements.includes('ROLLBACK TO SAVEPOINT nfl_roster_status'),
    'the failed read rolls back to it, clearing the 25P02 abort'
  );
  // The run upsert is a LATER query on this same client; without the
  // savepoint bracket it would fail with 25P02 (the transaction stays
  // aborted) and this whole call would reject instead of returning a result.
  assert.ok(
    client.statements.some((s) => s.includes('INSERT INTO "projection_runs"')),
    'a later query on the same client still ran'
  );
});

// #1790 f2: `client !== pool` only says the caller did not hand us the pool
// itself - a checked-out `pool.connect()` client used in AUTOCOMMIT (no
// BEGIN) is exactly that shape, and Postgres refuses a bare SAVEPOINT
// outside a transaction block with 25P01. completeRun must not let THAT
// failure reject the whole call (worse than the pre-#1790 behaviour); it
// reads 25P01 as "no transaction to protect" and proceeds with no bracket at
// all, which is exactly as safe as the pool path since autocommit cannot be
// left aborted by one failed statement.
test('completeRun still generates projections when SAVEPOINT itself fails with 25P01 (a checked-out client not in a transaction) (#1790 f2)', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
  });
  const statements = [];
  const client = {
    query: async (sql, params) => {
      const text = String(sql).trim();
      statements.push(text);
      if (/^SAVEPOINT\b/.test(text)) {
        const err = new Error('SAVEPOINT can only be used in transaction blocks');
        err.code = '25P01';
        throw err;
      }
      return pool.query(sql, params);
    },
  };

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], client });
  const projected = result.projections.get(1);
  assert.equal(projected.factors.availability.available, true, 'the read still ran and reads Active');
  assert.equal(statements.filter((s) => /^SAVEPOINT nfl_roster_status\b/.test(s)).length, 1, 'the savepoint was attempted once');
  assert.equal(
    statements.some((s) => /^(RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)\b/.test(s)),
    false,
    'no close is attempted for a savepoint that never opened'
  );
});

// #1790 f2 nit: a SAVEPOINT failure that is NOT 25P01 is a broken connection,
// not "no transaction here" - it must propagate rather than be swallowed the
// way 25P01 is, exactly as holdout.service.js's own SAVEPOINT loop treats a
// failed transaction-control statement as unrecoverable. Silently proceeding
// would run the rest of completeRun (the player/stats reads, the run upsert)
// against a client that may already be dead.
test('completeRun rejects when SAVEPOINT fails with a code other than 25P01 (#1790 f2)', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
  });
  const client = {
    query: async (sql, params) => {
      const text = String(sql).trim();
      if (/^SAVEPOINT\b/.test(text)) {
        const err = new Error('connection terminated unexpectedly');
        err.code = '57P01';
        throw err;
      }
      return pool.query(sql, params);
    },
  };

  await assert.rejects(
    run({ season: SEASON, week: 5, league: league(), playerIds: [1], client }),
    /connection terminated unexpectedly/
  );
});

// #1813: the weather, odds and expert-consensus reads in generateProjections
// degrade to "no context" on failure, but on a TRANSACTION client a failed
// read aborts the transaction (25P02) unless it runs inside its own SAVEPOINT.
// Each read is driven through a client whose failing query aborts it, and the
// proof the transaction is still usable is a LATER query on the same client.
const vegasProvider = require('../services/vegasOdds.provider');
const expertProviderModule = require('../services/expertProjection.provider');

const tx1813Options = () => ({
  players: [player(1, 'RB')],
  weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
});

const generateOnTx = (client, extra = {}) => projection.generateProjections({
  season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', client, weatherService: false, ...extra,
});

async function assertTxUsable(client, name) {
  assert.ok(client.statements.includes(`SAVEPOINT ${name}`), `the ${name} read is wrapped in a savepoint`);
  assert.ok(client.statements.includes(`ROLLBACK TO SAVEPOINT ${name}`), 'the failed read rolls back to it');
  // Without the rollback this is the 25P02 the transaction would be left in.
  await client.query('SELECT 1 FROM "player_season_stats"');
}

test('a failing weather read on a transaction client leaves the transaction usable (#1813)', async (t) => {
  const client = txAbortClient(t, tx1813Options());
  const weatherService = {
    getForecastsForGames: async ({ client: c }) => { await c.query('SELECT weather_boom'); },
  };
  const generated = await generateOnTx(client, { weatherService });
  assert.equal(generated.projections.get(1).factors.availability.available, true, 'weather degrades to none');
  await assertTxUsable(client, 'projection_weather');
});

test('a failing odds read on a transaction client leaves the transaction usable (#1813)', async (t) => {
  const client = txAbortClient(t, tx1813Options());
  try {
    vegasProvider.setVegasOddsProvider({
      name: 'boom-book',
      available: true,
      getWeeklyOdds: async ({ client: c }) => { await c.query('SELECT odds_boom'); },
    });
    const generated = await generateOnTx(client);
    assert.equal(generated.projections.get(1).factors.availability.available, true, 'odds degrade to none');
    await assertTxUsable(client, 'projection_odds');
  } finally {
    vegasProvider.setVegasOddsProvider();
  }
});

test('a failing expert-consensus read on a transaction client leaves the transaction usable (#1813)', async (t) => {
  const client = txAbortClient(t, tx1813Options());
  try {
    expertProviderModule.setExpertProvider({
      name: 'boom-expert',
      available: true,
      getWeeklyProjections: async ({ client: c }) => { await c.query('SELECT expert_boom'); },
    });
    const generated = await generateOnTx(client);
    assert.equal(generated.projections.get(1).factors.availability.available, true, 'expert degrades to none');
    await assertTxUsable(client, 'projection_expert');
  } finally {
    expertProviderModule.setExpertProvider();
  }
});

test('a successful weather/odds/expert read releases its savepoint and a 25P01 SAVEPOINT failure is tolerated (#1813)', async (t) => {
  mockPool(t, tx1813Options());
  const statements = [];
  const client = {
    query: async (sql, params) => {
      const text = String(sql).trim();
      statements.push(text);
      if (/^SAVEPOINT\b/.test(text)) {
        const err = new Error('SAVEPOINT can only be used in transaction blocks');
        err.code = '25P01';
        throw err;
      }
      return pool.query(sql, params);
    },
  };
  const weatherService = {
    getForecastsForGames: async () => { throw new Error('weather down'); },
  };
  const generated = await generateOnTx(client, { weatherService });
  assert.equal(generated.projections.get(1).factors.availability.available, true);
  assert.equal(statements.some((s) => /^(RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)\b/.test(s)), false);
});

// #2776: completeRun writes the projection cache on the caller's client. On a
// transaction client a failed cache INSERT aborts the transaction (25P02), and
// the next lineup query on it fails the request. The write runs inside its own
// SAVEPOINT: rolled back when it fails, released when it succeeds.
test('a failed projection cache write on a transaction client leaves the transaction usable (#2776)', async (t) => {
  const client = txAbortClient(t, {
    ...tx1813Options(),
    cacheWriteError: new Error('cache table unavailable'),
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], client });
  assert.equal(result.projections.get(1).factors.availability.available, true, 'the generated projection still returns');
  assert.ok(client.statements.includes('SAVEPOINT projection_cache_write'), 'the cache write is wrapped in a savepoint');
  assert.ok(
    client.statements.includes('ROLLBACK TO SAVEPOINT projection_cache_write'),
    'the failed write rolls back to it, clearing the 25P02 abort'
  );
  await client.query('SELECT 1 FROM "player_season_stats"');
});

test('a successful projection cache write on a transaction client runs inside its savepoint and releases it (#2776)', async (t) => {
  const client = txAbortClient(t, tx1813Options());

  await run({ season: SEASON, week: 5, league: league(), playerIds: [1], client });
  const open = client.statements.indexOf('SAVEPOINT projection_cache_write');
  const write = client.statements.findIndex((s) => s.includes('INSERT INTO "player_week_projections"'));
  const release = client.statements.indexOf('RELEASE SAVEPOINT projection_cache_write');
  assert.ok(open !== -1 && open < write && write < release, 'the cache write sits between the savepoint and its release');
  assert.equal(client.statements.includes('ROLLBACK TO SAVEPOINT projection_cache_write'), false);
});

test('Week 1 veteran falls back to prior-season production instead of an empty map', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [], // nothing played yet this season
    seasonStats: [{
      player_id: 1, season: 2025, games_played: 16,
      stats: { rushingYards: 1280, rushingTDs: 8, receptions: 40, receivingYards: 300 },
      fantasy_points: null,
    }],
  });

  const result = await run({ season: SEASON, week: 1, league: league(), playerIds: [1] });
  const projected = result.projections.get(1);
  assert.ok(projected.mean > 0, 'a veteran must project in Week 1');
  assert.equal(projected.sampleSize, 0);
  assert.equal(projected.factors.recentProduction.usedPriorSeason, true);
  assert.equal(projected.confidence, 'low', 'prior-season-only evidence is not a strong sample');
});

test('a player with no history at all projects null, never zero', async (t) => {
  mockPool(t, { players: [player(1, 'WR')], weeklyStats: [], seasonStats: [] });

  const result = await run({ season: SEASON, week: 1, league: league(), playerIds: [1] });
  const projected = result.projections.get(1);
  assert.equal(projected.mean, null);
  assert.equal(projected.median, null);
  assert.equal(projected.unavailableReason, 'no evidence');
  assert.equal(projected.confidence, 'low');

  assert.equal(projection.toWeeklyProjectionResult(result).pointsFor(1), null, 'the accessor must not invent a 0');
});

// ---------------------------------------------------------------------------
// League scoring
// ---------------------------------------------------------------------------

test('league scoring rules can change the ORDER of two players', async (t) => {
  // A possession receiver (lots of catches, modest yards) against a deep
  // threat (few catches, big yards). PPR should flip them.
  const possession = Array.from({ length: 4 }, (_, i) =>
    weeklyRow(1, i + 1, { receptions: 10, receivingYards: 70 }));
  const deep = Array.from({ length: 4 }, (_, i) =>
    weeklyRow(2, i + 1, { receptions: 3, receivingYards: 110 }));
  const setup = () => ({
    players: [player(1, 'WR'), player(2, 'WR')],
    weeklyStats: [...possession, ...deep],
    seasonStats: [],
  });

  mockPool(t, setup());
  const standard = await run({
    season: SEASON, week: 5, league: league(SCORING_PRESETS.standard), playerIds: [1, 2],
  });
  t.mock.restoreAll();

  mockPool(t, setup());
  const ppr = await run({
    season: SEASON, week: 5, league: league(SCORING_PRESETS.ppr, 2), playerIds: [1, 2],
  });

  assert.ok(
    standard.projections.get(2).mean > standard.projections.get(1).mean,
    'standard scoring favors the deep threat'
  );
  assert.ok(
    ppr.projections.get(1).mean > ppr.projections.get(2).mean,
    'full PPR favors the possession receiver'
  );
  assert.notEqual(standard.scoringHash, ppr.scoringHash);
});

test('IDP production is priced under the league IDP rules, not the defaults', async (t) => {
  const stats = { soloTackle: 8, assistedTackle: 4, idpSack: 1 };
  const setup = () => ({
    players: [player(1, 'ILB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, stats)),
    seasonStats: [],
  });

  mockPool(t, setup());
  const base = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  t.mock.restoreAll();

  mockPool(t, setup());
  const bigTackleLeague = await run({
    season: SEASON, week: 5, league: league({ idp: { soloTackle: 3 } }, 2), playerIds: [1],
  });

  // 8 solo tackles at 1 -> 3 points each is +16 per game before any factor.
  assert.ok(
    bigTackleLeague.projections.get(1).mean > base.projections.get(1).mean + 15,
    'tripling the solo-tackle rate must move an IDP projection'
  );
});

test('team-defense tier scoring is applied per game under the league rules', async (t) => {
  const stats = { sack: 3, interceptionReturn: 1, pointsAllowed: 10, yardsAllowed: 280 };
  const setup = () => ({
    players: [player(1, 'DEF', { nfl_team: 'Buffalo Bills', team_key: 'BUF' })],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, stats)),
    seasonStats: [],
  });

  mockPool(t, setup());
  const base = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  t.mock.restoreAll();

  mockPool(t, setup());
  const generous = await run({
    season: SEASON,
    week: 5,
    league: league({ teamDefense: { pointsAllowed: [{ min: 0, max: 13, points: 20 }, { min: 14, max: null, points: 0 }] } }, 2),
    playerIds: [1],
  });

  assert.ok(generous.projections.get(1).mean > base.projections.get(1).mean + 10);
});

// ---------------------------------------------------------------------------
// Input cutoff
// ---------------------------------------------------------------------------

test('the stats query can only ever select weeks before the target week', async (t) => {
  let statsParams = null;
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 3, { rushingYards: 80, rushingTDs: 1 })],
    onQuery: (text, params) => {
      if (text.includes('FROM "player_stats"') && !text.includes('"ps"') && !text.includes('"pps"')) {
        statsParams = { text, params };
      }
    },
  });

  await run({ season: SEASON, week: 7, league: league(), playerIds: [1] });
  assert.ok(statsParams, 'the engine must read prior weekly stats');
  assert.match(statsParams.text, /"season" < \$3 OR \("season" = \$3 AND "week" < \$4\)/);
  assert.deepEqual(statsParams.params.slice(2), [SEASON, 7]);
});

test('a future stat row leaking into the feature set is a hard error, not a silent leak', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    // A row for the very week being predicted: this must never be usable.
    weeklyStats: [weeklyRow(1, 7, { rushingYards: 200, rushingTDs: 3 })],
  });

  await assert.rejects(
    () => run({ season: SEASON, week: 7, league: league(), playerIds: [1] }),
    /input cutoff violated/
  );
});

test('the widened schedule read spans earlier seasons but never the target week', async (t) => {
  let scheduleQuery = null;
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 3, { rushingYards: 80 })],
    onQuery: (text, params) => {
      if (text.includes('FROM "nfl_games"') && text.includes('"season" >= $1')) {
        scheduleQuery = { text, params };
      }
    },
  });

  await run({ season: SEASON, week: 7, league: league(), playerIds: [1] });
  assert.ok(scheduleQuery, 'the engine must read the completed-week schedule');
  // Same cutoff clause the stats query uses, so the window can be widened
  // backwards without a second, weaker spelling of "before week W".
  assert.match(scheduleQuery.text, /"season" < \$2 OR \("season" = \$2 AND "week" < \$3\)/);
  assert.deepEqual(
    scheduleQuery.params,
    [SEASON - features.HISTORY_SEASONS, SEASON, 7],
    'the window starts at the history horizon and stops strictly before week 7'
  );
});

test('the opponent scan and defense-game counts are also limited to earlier weeks', async (t) => {
  const seen = [];
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 60 })],
    onQuery: (text, params) => {
      if (text.includes('FROM "player_stats" "ps"')) seen.push({ kind: 'scan', params });
      if (text.includes('COUNT(*)::int AS "games"')) seen.push({ kind: 'defense', params });
    },
  });

  await run({ season: SEASON, week: 6, league: league(), playerIds: [1] });
  const scan = seen.find((s) => s.kind === 'scan');
  assert.deepEqual(scan.params.slice(0, 2), [SEASON, 6], 'scan is bounded by week < 6');
});

test('the league scan orders deterministically BEFORE its LIMIT', async (t) => {
  // The scan's row order is not cosmetic: it becomes the pooled residual array,
  // and simulateDistribution samples residuals by index. Postgres promises no
  // order without an ORDER BY, so an unordered LIMIT makes both WHICH rows
  // survive truncation and WHAT ORDER they arrive in a property of the query
  // plan. Two identical databases could then serve two different medians.
  let scanSql = null;
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 60 })],
    onQuery: (text) => {
      if (text.includes('FROM "player_stats" "ps"')) scanSql = text;
    },
  });

  await run({ season: SEASON, week: 6, league: league(), playerIds: [1] });

  assert.ok(scanSql, 'the league scan ran');
  const orderAt = scanSql.indexOf('ORDER BY');
  const limitAt = scanSql.indexOf('LIMIT');
  assert.notEqual(orderAt, -1, 'the scan must carry an ORDER BY');
  assert.notEqual(limitAt, -1, 'the scan is still bounded');
  assert.ok(orderAt < limitAt, 'ORDER BY must precede LIMIT or the limit truncates an arbitrary subset');
  // The exact key, not merely "some ordering": (player_id, week) is a unique
  // key of this scan, so it is a TOTAL order. Ordering by week alone would
  // leave players within a week free to permute, which is the same bug.
  assert.match(
    scanSql.slice(orderAt, limitAt),
    /ORDER BY\s+"ps"\."player_id",\s*"ps"\."week"/,
    'ordering must be total, not just by week'
  );
});

// ---------------------------------------------------------------------------
// Prior-season opponent seed (#1485)
// ---------------------------------------------------------------------------

test('the prior-season scan runs even at week 1, when the current-season scan does not', async (t) => {
  const seen = [];
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [],
    onQuery: (text) => {
      if (text.includes('"player_stats" "ps"')) seen.push('current');
      if (text.includes('"player_stats" "pps"')) seen.push('prior');
    },
  });

  await features.loadFeatureBundle({
    season: SEASON, week: 1, playerIds: [1], rules: SCORING_RULES, constants: model.MODEL_CONSTANTS_V3_2,
  });
  assert.ok(!seen.includes('current'), 'week 1 has no completed current-season week to scan');
  assert.ok(seen.includes('prior'), 'the prior-season scan must still run at week 1, under constants that want it');
});

test('the prior-season scan queries season - 1 and orders before its LIMIT', async (t) => {
  let priorSql = null;
  let priorParams = null;
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [],
    onQuery: (text, params) => {
      if (text.includes('"player_stats" "pps"')) {
        priorSql = text;
        priorParams = params;
      }
    },
  });

  await features.loadFeatureBundle({
    season: SEASON, week: 1, playerIds: [1], rules: SCORING_RULES, constants: model.MODEL_CONSTANTS_V3_2,
  });
  assert.ok(priorSql, 'the prior-season scan ran');
  assert.equal(priorParams[0], SEASON - 1, 'the prior scan reads last season, not the current one');
  const orderAt = priorSql.indexOf('ORDER BY');
  const limitAt = priorSql.indexOf('LIMIT');
  assert.notEqual(orderAt, -1);
  assert.notEqual(limitAt, -1);
  assert.ok(orderAt < limitAt, 'ORDER BY must precede LIMIT');
});

test('under MODEL_CONSTANTS (the default) the prior-season queries are never issued, at week 1 or week 5', async (t) => {
  for (const week of [1, 5]) {
    const seen = [];
    mockPool(t, {
      players: [player(1, 'RB')],
      weeklyStats: week > 1 ? [weeklyRow(1, 1, { rushingYards: 60 })] : [],
      onQuery: (text) => {
        if (text.includes('"player_stats" "pps"')) seen.push('pps');
        if (text.includes('AS "prior_games"')) seen.push('prior_games');
      },
    });

    const bundle = await features.loadFeatureBundle({
      season: SEASON, week, playerIds: [1], rules: SCORING_RULES, constants: model.MODEL_CONSTANTS,
    });
    assert.deepEqual(seen, [], `week ${week}: neither prior-season query may run under MODEL_CONSTANTS`);
    assert.deepEqual(bundle.priorSeasonContext, new Map(), `week ${week}: no prior-season context is built`);
  }
});

test('under MODEL_CONSTANTS (the default) week 1 keeps the pre-#1485 "no opponent data" shape', async (t) => {
  const target = [
    { team_key: 'BUF', opponent_key: 'NE', nfl_team: 'BUF', opponent: 'NE', kickoff_at: '2026-09-10T17:00:00Z', game_key: 'k1', home_away: 'home', roof: 'outdoors', latitude: null, longitude: null },
  ];
  mockPool(t, {
    players: [player(1, 'WR')],
    weeklyStats: [],
    seasonStats: [{
      player_id: 1, season: 2025, games_played: 16,
      stats: { receivingYards: 900, receptions: 70 }, fantasy_points: null,
    }],
    targetSchedule: target,
  });

  const generated = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS,
  });
  assert.equal(generated.projections.get(1).factors.opponent.reason, 'no opponent data');
});

test('under MODEL_CONSTANTS_V3_2 both prior-season queries are issued, at week 1 and week 5', async (t) => {
  for (const week of [1, 5]) {
    const seen = [];
    mockPool(t, {
      players: [player(1, 'RB')],
      weeklyStats: week > 1 ? [weeklyRow(1, 1, { rushingYards: 60 })] : [],
      onQuery: (text) => {
        if (text.includes('"player_stats" "pps"')) seen.push('pps');
        if (text.includes('AS "prior_games"')) seen.push('prior_games');
      },
    });

    await features.loadFeatureBundle({
      season: SEASON, week, playerIds: [1], rules: SCORING_RULES, constants: model.MODEL_CONSTANTS_V3_2,
    });
    assert.deepEqual(seen.sort(), ['pps', 'prior_games'], `week ${week}: both prior-season queries must run`);
  }
});

test('a week-1 bundle exposes the prior season allowance by defense from stored gameOpponent', async (t) => {
  mockPool(t, {
    players: [player(1, 'WR')],
    weeklyStats: [],
    // `defense` is stated directly here the way the real SQL would compute it
    // (fn_normalize_nfl_team applied to the STORED "gameOpponent" key), since
    // the mock returns fixture rows verbatim rather than executing SQL.
    priorSeasonScan: [
      { player_id: 10, week: 1, position: 'WR', defense: 'NE', stats: { receivingYards: 90, receptions: 6, gameTeam: 'BUF', gameOpponent: 'NE' } },
      { player_id: 10, week: 2, position: 'WR', defense: 'MIA', stats: { receivingYards: 70, receptions: 5, gameTeam: 'BUF', gameOpponent: 'MIA' } },
      { player_id: 11, week: 1, position: 'WR', defense: 'NE', stats: { receivingYards: 110, receptions: 8, gameTeam: 'BUF', gameOpponent: 'NE' } },
    ],
    priorDefenseGames: [{ team: 'NE', prior_games: 2 }, { team: 'MIA', prior_games: 1 }],
  });

  const bundle = await features.loadFeatureBundle({
    season: SEASON, week: 1, playerIds: [1], rules: SCORING_RULES, constants: model.MODEL_CONSTANTS_V3_2,
  });
  const wr = bundle.priorSeasonContext.get('WR');
  assert.ok(wr, 'a WR prior-season context must exist');
  const ne = wr.allowedByDefense.get('NE');
  assert.ok(ne, 'NE must have a prior-season allowance');
  assert.equal(ne.games, 2);
  assert.ok(ne.allowedPerGame > 0);
});

test('a week-1 run seeds the opponent factor from the prior season, with no rank (#1485)', async (t) => {
  const target = [
    { team_key: 'BUF', opponent_key: 'NE', nfl_team: 'BUF', opponent: 'NE', kickoff_at: '2026-09-10T17:00:00Z', game_key: 'k1', home_away: 'home', roof: 'outdoors', latitude: null, longitude: null },
  ];
  mockPool(t, {
    players: [player(1, 'WR')],
    weeklyStats: [],
    seasonStats: [{
      player_id: 1, season: 2025, games_played: 16,
      stats: { receivingYards: 900, receptions: 70 }, fantasy_points: null,
    }],
    targetSchedule: target,
    priorSeasonScan: [
      { player_id: 20, week: 1, position: 'WR', defense: 'NE', stats: { receivingYards: 120, receptions: 9, gameTeam: 'BUF', gameOpponent: 'NE' } },
      { player_id: 20, week: 2, position: 'WR', defense: 'NE', stats: { receivingYards: 110, receptions: 8, gameTeam: 'BUF', gameOpponent: 'NE' } },
      { player_id: 21, week: 1, position: 'WR', defense: 'MIA', stats: { receivingYards: 40, receptions: 3, gameTeam: 'BUF', gameOpponent: 'MIA' } },
      { player_id: 21, week: 2, position: 'WR', defense: 'MIA', stats: { receivingYards: 30, receptions: 2, gameTeam: 'BUF', gameOpponent: 'MIA' } },
    ],
    priorDefenseGames: [{ team: 'NE', prior_games: 2 }, { team: 'MIA', prior_games: 2 }],
  });

  // getWeeklyProjections (the public cache-aware entry point `run()` calls)
  // does not accept a modelConstants override; generateProjections is the
  // seam that does (see the existing swept-constants tests above).
  const generated = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const factors = generated.projections.get(1).factors;
  assert.equal(factors.opponent.available, true);
  assert.equal(factors.opponent.seededFromPriorSeason, true);
  assert.equal(factors.opponent.rank, undefined, 'no current-season allowedByDefense map exists yet at week 1');
  assert.equal(factors.opponent.of, undefined);
});

test('the same week-1 fixture under MODEL_CONSTANTS (the default) reports insufficient opponent sample', async (t) => {
  const target = [
    { team_key: 'BUF', opponent_key: 'NE', nfl_team: 'BUF', opponent: 'NE', kickoff_at: '2026-09-10T17:00:00Z', game_key: 'k1', home_away: 'home', roof: 'outdoors', latitude: null, longitude: null },
  ];
  mockPool(t, {
    players: [player(1, 'WR')],
    weeklyStats: [],
    seasonStats: [{
      player_id: 1, season: 2025, games_played: 16,
      stats: { receivingYards: 900, receptions: 70 }, fantasy_points: null,
    }],
    targetSchedule: target,
    priorSeasonScan: [
      { player_id: 20, week: 1, position: 'WR', defense: 'NE', stats: { receivingYards: 120, receptions: 9, gameOpponent: 'NE' } },
      { player_id: 20, week: 2, position: 'WR', defense: 'NE', stats: { receivingYards: 110, receptions: 8, gameOpponent: 'NE' } },
      { player_id: 21, week: 1, position: 'WR', defense: 'MIA', stats: { receivingYards: 40, receptions: 3, gameOpponent: 'MIA' } },
      { player_id: 21, week: 2, position: 'WR', defense: 'MIA', stats: { receivingYards: 30, receptions: 2, gameOpponent: 'MIA' } },
    ],
    priorDefenseGames: [{ team: 'NE', prior_games: 2 }, { team: 'MIA', prior_games: 2 }],
  });

  // getWeeklyProjections (the public cache-aware entry point `run()` calls)
  // does not accept a modelConstants override; generateProjections is the
  // seam that does (see the existing swept-constants tests above).
  const generated = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS,
  });
  const factors = generated.projections.get(1).factors;
  assert.equal(factors.opponent.available, false);
  // No current-season league scan exists yet at week 1 (leagueContext is
  // empty), and MODEL_CONSTANTS (the shipped default) has no
  // priorSeasonPseudoGames key to seed from, so this is the same "no opponent
  // data" v3.1 has always reported at week 1 - not the seeded "insufficient
  // opponent sample" gate.
  assert.equal(factors.opponent.reason, 'no opponent data');
  assert.equal(factors.opponent.seededFromPriorSeason, undefined);
});

test('a week-1 run truncates p10 at the prior-season position floor (#1483)', async (t) => {
  // Only the prior-season scan has rows at week 1 (the current-season
  // leagueContext is empty), so the WR floor of -4 here can only come from
  // `priorSeasonContext.minObservedPoints`. Player 30's -4 (0 rushing yards,
  // two fumbles lost) is the group minimum; player 31's 20 is well above it.
  const priorSeasonScan = [
    { player_id: 30, week: 1, position: 'WR', defense: 'NE', stats: { rushingYards: 0, fumbles: 2, gameTeam: 'BUF', gameOpponent: 'NE' } },
    { player_id: 31, week: 1, position: 'WR', defense: 'MIA', stats: { rushingYards: 200, gameTeam: 'BUF', gameOpponent: 'MIA' } },
  ];
  const priorDefenseGames = [{ team: 'NE', prior_games: 1 }, { team: 'MIA', prior_games: 1 }];
  // Player 1's OWN history (a prior season, since week 1 has no in-season
  // weeks before it) is wide enough that the untruncated p10 lands below -4:
  // this is what proves the truncation actually fires, not merely that the
  // floor was computed.
  const weeklyStats = [
    weeklyRow(1, 1, { rushingYards: 300, gameTeam: 'BUF' }, SEASON - 1),
    weeklyRow(1, 2, { rushingYards: 20, gameTeam: 'BUF' }, SEASON - 1),
    weeklyRow(1, 3, { rushingYards: 250, gameTeam: 'BUF' }, SEASON - 1),
    weeklyRow(1, 4, { rushingYards: 100, gameTeam: 'BUF' }, SEASON - 1),
    // A fifth game keeps the pool ODD: under v3.2 an even pool is re-centred on
    // its median residual (#1769), which lifts this fixture's p10 clear of the
    // floor and stops it proving the truncation fires.
    weeklyRow(1, 5, { rushingYards: 0, gameTeam: 'BUF' }, SEASON - 1),
  ];

  mockPool(t, {
    players: [player(1, 'WR')], weeklyStats, priorSeasonScan, priorDefenseGames,
  });
  const v32 = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const v32Projection = v32.projections.get(1);
  assert.equal(v32Projection.p10, -4, 'p10 is pinned to the -4 position floor');
  assert.equal(v32Projection.factors.dataQuality.positionFloor, -4);
  assert.equal(v32Projection.factors.dataQuality.floorTruncated, true);

  mockPool(t, {
    players: [player(1, 'WR')], weeklyStats, priorSeasonScan, priorDefenseGames,
  });
  const shipped = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS,
  });
  const shippedProjection = shipped.projections.get(1);
  assert.ok(shippedProjection.p10 < -4, 'the shipped v3.1 constants have no truncateAtPositionFloor key, so the floor never applies');
  assert.equal('positionFloor' in shippedProjection.factors.dataQuality, false);
});

test('an even own-residual pool is re-centred on its median residual, then truncated at the position floor (#1769, #1782)', async (t) => {
  // Player 30's 100 rushing yards is the WR group minimum, so the floor sits
  // well ABOVE where the widened, re-centred p10 lands: the truncation still
  // fires after the re-centring, which is the order this pins end to end.
  const priorSeasonScan = [
    { player_id: 30, week: 1, position: 'WR', defense: 'NE', stats: { rushingYards: 100, gameTeam: 'BUF', gameOpponent: 'NE' } },
    { player_id: 31, week: 1, position: 'WR', defense: 'MIA', stats: { rushingYards: 200, gameTeam: 'BUF', gameOpponent: 'MIA' } },
  ];
  const priorDefenseGames = [{ team: 'NE', prior_games: 1 }, { team: 'MIA', prior_games: 1 }];
  const floor = calculateFantasyPoints({ rushingYards: 100 }, SCORING_RULES);

  // FOUR own games: an EVEN pool whose two middle values differ, so the two
  // middle support points sit far apart and re-centring is observable.
  const yards = [300, 20, 250, 100];
  const weeklyStats = yards.map((y, i) => weeklyRow(1, i + 1, { rushingYards: y, gameTeam: 'BUF' }, SEASON - 1));
  const points = yards.map((y) => calculateFantasyPoints({ rushingYards: y }, SCORING_RULES));
  // playerResidualsFrom: per-game points around their unweighted mean.
  const pointsMean = points.reduce((s, p) => s + p, 0) / points.length;
  const sortedResiduals = points.map((p) => p - pointsMean).sort((a, b) => a - b);
  const medianResidual = (sortedResiduals[1] + sortedResiduals[2]) / 2;
  assert.ok(sortedResiduals[2] - sortedResiduals[1] > 1, 'the two middle residuals differ');

  mockPool(t, {
    players: [player(1, 'WR')], weeklyStats, priorSeasonScan, priorDefenseGames,
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const result = generated.projections.get(1);
  assert.equal(result.factors.dataQuality.positionFloor, floor);
  assert.equal(result.p10, floor, 'p10 is still pinned to the floor after re-centring');
  assert.equal(result.factors.dataQuality.floorTruncated, true);
  // 0.011: both `mean` and `median` are rounded to two places.
  assert.ok(
    Math.abs(result.median - (result.mean + medianResidual)) <= 0.011,
    `median ${result.median} sits at mean ${result.mean} + median residual ${medianResidual}`
  );
});

// ---------------------------------------------------------------------------
// #1440: under v3.2, production averages over Appearances only. An Appearance
// is a row carrying `gameTeam` (the nflverse writer's key), whatever the stat
// line; the live/final box writes a row for every rostered player with no
// gameTeam, and those rows are not games.
// ---------------------------------------------------------------------------

test('under MODEL_CONSTANTS_V3_2 a row with no gameTeam leaves the recency mean (#1440)', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [
      weeklyRow(1, 1, { rushingYards: 100, gameTeam: 'BUF' }),
      weeklyRow(1, 2, { rushingYards: 0, rushingTDs: 0 }),
    ],
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 3, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const production = generated.projections.get(1).factors.recentProduction;
  assert.equal(production.games, 1, 'the unlabelled all-zero row is not a game');
  assert.equal(production.perGame, 10, 'the mean is the 100-yard game alone');
});

test('under MODEL_CONSTANTS_V3_2 a zero-stat row with gameTeam is still an Appearance (#1440)', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [
      weeklyRow(1, 1, { rushingYards: 100, gameTeam: 'BUF' }),
      weeklyRow(1, 2, { rushingYards: 0, rushingTDs: 0, gameTeam: 'BUF' }),
    ],
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 3, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const production = generated.projections.get(1).factors.recentProduction;
  assert.equal(production.games, 2, 'he dressed and scored zero: a real game');
  // 4.84: the zero counts. Recency-weighted mean of 10 (two weeks back) and 0
  // (one week back), blended 25% with the flat mean, is 4.837, not 10.
  assert.equal(production.perGame, 4.84);
});

test('MODEL_CONSTANTS (v3.1) still counts rows with no gameTeam as games (#1440)', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [
      weeklyRow(1, 1, { rushingYards: 100, gameTeam: 'BUF' }),
      weeklyRow(1, 2, { rushingYards: 0, rushingTDs: 0 }),
    ],
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 3, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS,
  });
  const production = generated.projections.get(1).factors.recentProduction;
  assert.equal(production.games, 2, 'the shipped version is unchanged');
  assert.equal(production.perGame, 4.84, 'the unlabelled row still drags the mean down');
});

// #1440 amended 2026-10-27: an Appearance is a `gameTeam` label OR a non-zero
// stat line. The box writes no gameTeam, so a box row with a real line is a game.
async function gamesUnderV32(t, stats) {
  mockPool(t, { players: [player(1, 'RB')], weeklyStats: [weeklyRow(1, 1, stats)] });
  const generated = await projection.generateProjections({
    season: SEASON, week: 2, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const production = generated.projections.get(1).factors.recentProduction;
  return production ? production.games : 0; // no counted game leaves no production factor
}

test('under MODEL_CONSTANTS_V3_2 a row with no gameTeam and a non-zero stat is a game (#1440)', async (t) => {
  assert.equal(await gamesUnderV32(t, { rushingYards: 30 }), 1);
});

test('under MODEL_CONSTANTS_V3_2 a row with no gameTeam whose only non-zero stat is snaps is a game (#1440)', async (t) => {
  assert.equal(await gamesUnderV32(t, { rushingYards: 0, usageOffenseSnaps: 42 }), 1);
});

test('under MODEL_CONSTANTS_V3_2 an all-zero row is a game only with gameTeam (#1440)', async (t) => {
  assert.equal(await gamesUnderV32(t, { rushingYards: 0, usageOffenseSnaps: 0 }), 0);
  assert.equal(await gamesUnderV32(t, { rushingYards: 0, usageOffenseSnaps: 0, gameTeam: 'BUF' }), 1);
});

// The league scans read the run's constants: an all-zero row with no gameTeam
// is no Appearance under v3.2 and a game under v3.1, so the baseline and the
// position floor they seed differ between the two.
test('the current-season league scan honours the run constants (#1440)', async (t) => {
  const leagueScan = [
    { player_id: 2, week: 1, position: 'RB', defense: 'NYJ', home_away: 'home', stats: { rushingYards: 100, gameTeam: 'MIA' } },
    { player_id: 3, week: 1, position: 'RB', defense: 'NYJ', home_away: 'home', stats: { rushingYards: 0 } },
  ];
  const baselineUnder = async (modelConstants) => {
    mockPool(t, { players: [player(1, 'RB')], leagueScan });
    const generated = await projection.generateProjections({
      season: SEASON, week: 2, rules: SCORING_RULES, playerIds: [1],
      hashValue: 'h', weatherService: false, modelConstants,
    });
    return generated.projections.get(1).mean;
  };
  const v32 = await baselineUnder(model.MODEL_CONSTANTS_V3_2);
  const v31 = await baselineUnder(model.MODEL_CONSTANTS);
  assert.notEqual(v32, v31, 'the zero row counts in v3.1 only, so the position baseline differs');
});

test('the prior-season league scan honours the run constants (#1440)', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    // Own history is what makes the engine report a distribution, and with it the floor.
    weeklyStats: [300, 20, 250, 100, 0].map((y, i) => weeklyRow(1, i + 1, { rushingYards: y, gameTeam: 'BUF' }, SEASON - 1)),
    priorSeasonScan: [
      { player_id: 2, week: 1, position: 'RB', defense: 'NYJ', stats: { rushingYards: 100, gameTeam: 'MIA', gameOpponent: 'NYJ' } },
      { player_id: 3, week: 1, position: 'RB', defense: 'NYJ', stats: { rushingYards: 0, gameOpponent: 'NYJ' } },
    ],
    priorDefenseGames: [{ team: 'NYJ', prior_games: 2 }],
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 1, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants: model.MODEL_CONSTANTS_V3_2,
  });
  const floor = calculateFantasyPoints({ rushingYards: 100 }, SCORING_RULES);
  assert.equal(
    generated.projections.get(1).factors.dataQuality.positionFloor, floor,
    'the zero row with no gameTeam is no Appearance, so the floor is the 100-yard game, not 0'
  );
});

// ---------------------------------------------------------------------------
// Opponent / schedule factors through the full engine
// ---------------------------------------------------------------------------

test('a soft opponent raises the projection and appears in the explanation', async (t) => {
  const target = [
    { team_key: 'BUF', opponent_key: 'NYJ', nfl_team: 'BUF', opponent: 'NYJ', kickoff_at: '2026-10-11T17:00:00Z', game_key: '2026_06_NYJ_BUF', home_away: 'home', roof: 'outdoors', latitude: null, longitude: null },
  ];
  // Five weeks of results, in which every RB torched NYJ and nobody else.
  const leagueScan = [];
  for (let week = 1; week <= 5; week++) {
    leagueScan.push({ player_id: 1, week, stats: { rushingYards: 90, rushingTDs: 1 }, position: 'RB', defense: 'NYJ', home_away: 'home' });
    leagueScan.push({ player_id: 2, week, stats: { rushingYards: 20 }, position: 'RB', defense: 'MIA', home_away: 'away' });
  }
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 5 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 60, rushingTDs: 0 })),
    targetSchedule: target,
    priorSchedule: Array.from({ length: 5 }, (_, i) => ({ season: SEASON, week: i + 1, team_key: 'BUF', opponent_key: 'NYJ', home_away: 'home' })),
    leagueScan,
    defenseGames: [{ team: 'NYJ', games: 5 }, { team: 'MIA', games: 5 }],
  });

  const result = await run({ season: SEASON, week: 6, league: league(), playerIds: [1] });
  const factors = result.projections.get(1).factors;
  assert.equal(factors.opponent.available, true);
  assert.equal(factors.opponent.opponentTeam, 'NYJ');
  assert.ok(factors.opponent.pointsContribution > 0);
  assert.ok(
    factors.opponent.effect <= model.MODEL_CONSTANTS.opponent.maxEffect,
    'the opponent effect stays capped even against an extreme sample'
  );
});

/**
 * A directly-built bundle (like the onPreHomeAwayBaseline tests above) rather
 * than a league-scan reconstruction: the #1342 Ruling's rank is read straight
 * off `context.allowedByDefense`, so the fixture states that map's contents
 * exactly instead of deriving them through the scan SQL.
 */
function bundleWithAllowedByDefense(allowedByDefense, { opponentTeam = 'B', group = 'WR' } = {}) {
  return {
    players: new Map([[1, player(1, group, { team_key: 'BUF' })]]),
    leagueContext: new Map([[group, {
      baselinePerGame: 12, // avoids projectPlayer's "no evidence" early return
      allowedByDefense,
      leagueAllowedPerGame: 20,
      homeAway: { homeMean: null, homeGames: 0, awayMean: null, awayGames: 0 },
      residuals: [],
      efficiencyPerOpportunity: null,
    }]]),
    priorStatsByPlayer: new Map(),
    opponentByTeamWeek: new Map(),
    targetGames: new Map([['BUF', { opponent_key: opponentTeam, game_key: null, roof: null, home_away: null }]]),
    byeByTeam: new Map(),
    seasonRowsByPlayer: new Map(),
  };
}

test('#1342: the opponent Factor carries rank/of, 1 = fewest points allowed (toughest)', () => {
  const minGames = model.MODEL_CONSTANTS.opponent.minGames;
  const allowedByDefense = new Map([
    ['A', { allowedPerGame: 10, games: minGames }],
    ['B', { allowedPerGame: 20, games: minGames }],
    ['C', { allowedPerGame: 30, games: minGames }],
  ]);
  const bundle = bundleWithAllowedByDefense(allowedByDefense, { opponentTeam: 'B' });

  const result = projection.projectFromBundle({
    playerId: 1, bundle, rules: SCORING_RULES, season: SEASON, week: 6, hashValue: 'h',
  });

  assert.equal(result.factors.opponent.available, true);
  assert.equal(result.factors.opponent.rank, 2);
  assert.equal(result.factors.opponent.of, 3);
  assert.deepEqual(
    result.factors.opponent.effect,
    model.opponentEffect({
      allowedPerGame: 20, leagueAveragePerGame: 20, games: minGames, opponentTeam: 'B',
      constants: model.MODEL_CONSTANTS.opponent,
    }).effect,
    'ranking is a read-side annotation; the effect itself is untouched'
  );
});

test('#1342 f1: the opponent allowing the FEWEST points ranks 1, not last (pins the sort direction)', () => {
  // The rank-2-of-3 case above is symmetric under a descending sort too (the
  // middle value is always rank 2 either way), so it cannot by itself catch a
  // flipped comparator. Anchoring on the extreme value can: only an ASCENDING
  // sort puts the softest defense (fewest points allowed) at rank 1.
  const minGames = model.MODEL_CONSTANTS.opponent.minGames;
  const allowedByDefense = new Map([
    ['A', { allowedPerGame: 10, games: minGames }],
    ['B', { allowedPerGame: 20, games: minGames }],
    ['C', { allowedPerGame: 30, games: minGames }],
  ]);
  const bundle = bundleWithAllowedByDefense(allowedByDefense, { opponentTeam: 'A' });

  const result = projection.projectFromBundle({
    playerId: 1, bundle, rules: SCORING_RULES, season: SEASON, week: 6, hashValue: 'h',
  });

  assert.equal(result.factors.opponent.rank, 1);
  assert.equal(result.factors.opponent.of, 3);
});

test('#1342 f1: a tie shares the lower rank (10/20/20/30, the opponent at 20 is rank 2 of 4)', () => {
  // Pins "ties share the lower rank" against BOTH a rank that ignores ties
  // entirely (indexOf and lastIndexOf disagree here: lastIndexOf would put
  // this opponent at rank 3) and a dense-rank reading (which would also give
  // 2 here, but only because this is the first tie group — the `of` on the
  // same fixture is what a dense-rank implementation gets wrong, since dense
  // ranking is silent on `of` yet a reviewer confusing the two ranking rules
  // is exactly what this case exists to catch).
  const minGames = model.MODEL_CONSTANTS.opponent.minGames;
  const allowedByDefense = new Map([
    ['A', { allowedPerGame: 10, games: minGames }],
    ['B', { allowedPerGame: 20, games: minGames }],
    ['C', { allowedPerGame: 20, games: minGames }],
    ['D', { allowedPerGame: 30, games: minGames }],
  ]);
  const bundle = bundleWithAllowedByDefense(allowedByDefense, { opponentTeam: 'B' });

  const result = projection.projectFromBundle({
    playerId: 1, bundle, rules: SCORING_RULES, season: SEASON, week: 6, hashValue: 'h',
  });

  assert.equal(result.factors.opponent.rank, 2);
  assert.equal(result.factors.opponent.of, 4);
});

test('#1342 f1: `of` counts every defense in the map, including one below minGames itself', () => {
  // The opponent (B) clears minGames and gets ranked; C never would on its
  // own (it is below minGames), but it still occupies a slot in
  // allowedByDefense and must still count toward `of` and toward B's rank -
  // `of` is the size of the map, never a count restricted to ranked defenses.
  const minGames = model.MODEL_CONSTANTS.opponent.minGames;
  const allowedByDefense = new Map([
    ['A', { allowedPerGame: 10, games: minGames }],
    ['B', { allowedPerGame: 20, games: minGames }],
    ['C', { allowedPerGame: 5, games: minGames - 1 }],
  ]);
  const bundle = bundleWithAllowedByDefense(allowedByDefense, { opponentTeam: 'B' });

  const result = projection.projectFromBundle({
    playerId: 1, bundle, rules: SCORING_RULES, season: SEASON, week: 6, hashValue: 'h',
  });

  assert.equal(result.factors.opponent.available, true);
  assert.equal(result.factors.opponent.rank, 3, 'C (5, sub-minGames) still sorts ahead of B (20)');
  assert.equal(result.factors.opponent.of, 3, 'of counts C even though C itself is never rankable');
});

test('#1342: an insufficient sample against the opponent yields no rank or of key', () => {
  const minGames = model.MODEL_CONSTANTS.opponent.minGames;
  const allowedByDefense = new Map([
    ['A', { allowedPerGame: 10, games: minGames }],
    ['B', { allowedPerGame: 20, games: minGames - 1 }],
    ['C', { allowedPerGame: 30, games: minGames }],
  ]);
  const bundle = bundleWithAllowedByDefense(allowedByDefense, { opponentTeam: 'B' });

  const result = projection.projectFromBundle({
    playerId: 1, bundle, rules: SCORING_RULES, season: SEASON, week: 6, hashValue: 'h',
  });

  assert.equal(result.factors.opponent.available, false);
  assert.equal('rank' in result.factors.opponent, false);
  assert.equal('of' in result.factors.opponent, false);
});

test('home/away stays neutral while the schedule carries no orientation', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
    // Existing nfl_games rows predate the game-context columns: home_away null.
    targetSchedule: [{ team_key: 'BUF', opponent_key: 'NYJ', home_away: null, kickoff_at: '2026-10-11T17:00:00Z', game_key: null, roof: null, latitude: null, longitude: null }],
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  const homeAway = result.projections.get(1).factors.homeAway;
  assert.equal(homeAway.available, false);
  assert.equal(homeAway.pointsContribution, null, 'unknown must not render as an evaluated zero');
  // This is the branch every live projection takes, and the exact payload it
  // has always carried. A change here is a change to every cached factor blob
  // in production for a factor that did not move.
  assert.equal(homeAway.reason, 'home/away unknown');
});

// ---------------------------------------------------------------------------
// Neutral-site games
// ---------------------------------------------------------------------------

test('scheduleOrientation reads a neutral-site game as having no orientation', () => {
  // nflverse designates a nominal home team for London and Munich too, so the
  // bare home_away read would price a crowd that was never there. Kills the
  // "trust home_away on its own" mutant.
  assert.equal(features.scheduleOrientation({ home_away: 'home', neutral_site: true }), null);
  assert.equal(features.scheduleOrientation({ home_away: 'away', neutral_site: true }), null);
  // null is UNKNOWN, and unknown is not neutral: this is the shape of every
  // production row today, and it has to keep resolving exactly as it did.
  assert.equal(features.scheduleOrientation({ home_away: 'home', neutral_site: null }), true);
  assert.equal(features.scheduleOrientation({ home_away: 'away', neutral_site: null }), false);
  assert.equal(features.scheduleOrientation({ home_away: 'home', neutral_site: false }), true);
  assert.equal(features.scheduleOrientation({ home_away: 'away', neutral_site: false }), false);
  assert.equal(features.scheduleOrientation({ home_away: null, neutral_site: false }), null);
  assert.equal(features.scheduleOrientation(null), null);
});

test('a neutral-site target game reports unknown orientation, not the nominal home side', async (t) => {
  // One mock, one mutable schedule row: the engine re-reads it on every run, so
  // the three cases differ in exactly one column and nothing else.
  const targetSchedule = [{
    team_key: 'BUF', opponent_key: 'NYJ', home_away: 'home', neutral_site: null,
    kickoff_at: '2026-10-11T17:00:00Z', game_key: '2026_05_NYJ_BUF', roof: null,
    latitude: null, longitude: null,
  }];
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70 })),
    targetSchedule,
  });
  const factorFor = async (neutralSite) => {
    targetSchedule[0].neutral_site = neutralSite;
    const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
    return result.projections.get(1).factors.homeAway;
  };

  // The two reason strings are what makes this test discriminating: a neutral
  // game must land in "we do not know which side you are on", NOT in the gate.
  // Kills the "ignore neutral_site" mutant, which would report 'home/away
  // gated off' here because orientation would have resolved to home.
  assert.equal((await factorFor(true)).reason, 'home/away unknown');
  assert.equal((await factorFor(false)).reason, 'home/away gated off');
  assert.equal((await factorFor(null)).reason, 'home/away gated off');
  for (const neutral of [true, false, null]) {
    const factor = await factorFor(neutral);
    assert.equal(factor.available, false, `neutral_site=${neutral}`);
    assert.equal(factor.pointsContribution, null, `neutral_site=${neutral}`);
  }
});

test('neutral rows leave the home/away sample but stay in every other aggregate', () => {
  // One neutral blowout, deliberately far from the rest: if it leaked into a
  // side it would drag that side's mean visibly, and if it were dropped
  // outright the baseline and the residual pool would move too. Both mutants
  // are caught by the same fixture.
  const rows = [
    { player_id: 1, week: 1, position: 'RB', stats: { rushingYards: 100 }, defense: 'NYJ', home_away: 'home', neutral_site: false },
    { player_id: 1, week: 2, position: 'RB', stats: { rushingYards: 20 }, defense: 'MIA', home_away: 'away', neutral_site: null },
    { player_id: 1, week: 3, position: 'RB', stats: { rushingYards: 600 }, defense: 'NE', home_away: 'home', neutral_site: true },
  ];
  const context = features.buildLeagueContext({
    rows,
    rules: SCORING_RULES,
    defenseGamesByTeam: new Map([['NYJ', 1], ['MIA', 1], ['NE', 1]]),
  }).get('RB');

  assert.equal(context.homeAway.homeGames, 1, 'the neutral game is not a home game');
  assert.equal(context.homeAway.awayGames, 1);
  assert.equal(context.homeAway.homeMean, 10, 'the 60-point neutral blowout never touched the home side');
  assert.equal(context.homeAway.awayMean, 2);
  // Everything that is indifferent to WHERE the game was played still counts
  // it: the position baseline, the defense's allowance and the residual pool.
  assert.equal(context.playerGames, 3);
  assert.equal(context.baselinePerGame, (10 + 2 + 60) / 3);
  assert.deepEqual(context.allowedByDefense.get('NE'), { allowedPerGame: 60, games: 1 });
  assert.equal(context.residuals.length, 3, 'a neutral game still contributes dispersion');
});

test('both schedule reads carry neutral_site out of the database', async (t) => {
  // A column that is not SELECTed arrives as undefined, and undefined is not
  // true, so dropping either one would silently restore the nominal-home
  // reading with every guard above still passing. Kills the "forgot the
  // column" mutant at the only place it can be caught: the SQL text.
  const sql = String(features.loadFeatureBundle);
  // The league scan is the only query that aliases nfl_games as "ng"; its text
  // lives once (#1637), so read it off the statement the engine issues.
  let scanSql = '';
  mockPool(t, {
    players: [player(1, 'RB')],
    onQuery: (text) => {
      if (text.includes('FROM "player_stats" "ps"')) scanSql = text;
    },
  });
  await features.loadLeagueContext({ season: SEASON, week: 6, rules: SCORING_PRESETS.half_ppr, positions: ['RB'] });
  assert.match(scanSql, /"ng"\."neutral_site"/, 'the league scan must select neutral_site');
  // The prior-schedule read is the one bounded by "season" >= $1.
  const priorAt = sql.indexOf('"season" >= $1');
  assert.notEqual(priorAt, -1, 'the prior-schedule read is still there');
  const priorSelectAt = sql.lastIndexOf('SELECT', priorAt);
  assert.match(
    sql.slice(priorSelectAt, priorAt),
    /"home_away", "neutral_site"/,
    'the prior-schedule read must select neutral_site alongside home_away'
  );
});

test('a neutral prior-season game resolves an opponent but no orientation', async (t) => {
  // The orientation map is inert today (homeAway.useStoredHistory ships false),
  // so this asserts on the MAP the bundle builds rather than on a projection.
  // WHO he faced survives a neutral site; WHERE does not.
  mockPool(t, {
    players: [player(1, 'RB')],
    priorSchedule: [
      { season: SEASON, week: 1, team_key: 'BUF', opponent_key: 'NYJ', home_away: 'home', neutral_site: true },
      { season: SEASON, week: 2, team_key: 'BUF', opponent_key: 'MIA', home_away: 'away', neutral_site: null },
      { season: SEASON, week: 3, team_key: 'BUF', opponent_key: 'NE', home_away: 'home', neutral_site: false },
    ],
  });

  const bundle = await features.loadFeatureBundle({
    season: SEASON, week: 5, playerIds: [1], rules: SCORING_RULES,
  });
  assert.deepEqual(bundle.opponentByTeamWeek.get(`${SEASON}:1:BUF`), { opponent: 'NYJ', isHome: null });
  assert.deepEqual(bundle.opponentByTeamWeek.get(`${SEASON}:2:BUF`), { opponent: 'MIA', isHome: false });
  assert.deepEqual(bundle.opponentByTeamWeek.get(`${SEASON}:3:BUF`), { opponent: 'NE', isHome: true });
});

// ---------------------------------------------------------------------------
// Usage / opportunity features
// ---------------------------------------------------------------------------

test('buildPriorGames carries usage counts through, preserving null as null and 0 as 0', () => {
  const games = features.buildPriorGames({
    statRows: [
      // Enriched: an explicit 0 is a real measurement and must survive.
      { season: SEASON, week: 1, stats: { rushingYards: 50, usageCarries: 0, usageTargets: 4, usagePassAttempts: null } },
      // Pre-enrichment: the keys simply are not there.
      { season: SEASON, week: 2, stats: { rushingYards: 40 } },
      // Junk that a naive Number() would turn into a confident zero.
      { season: SEASON, week: 3, stats: { rushingYards: 60, usageCarries: '', usageTargets: false, usagePassAttempts: 'x' } },
      // A QB line: attempts present, no touch counts at all.
      { season: SEASON, week: 4, stats: { passingYards: 250, usagePassAttempts: 31 } },
    ],
    rules: SCORING_RULES,
    season: SEASON,
    week: 5,
    opponentByTeamWeek: new Map(),
    playerTeam: 'BUF',
  });
  // Newest first: week 4 is one week ago, week 1 is four.
  const byWeek = new Map(games.map((g) => [g.week, g]));
  assert.deepEqual(byWeek.get(1).usage, { passAttempts: null, carries: 0, targets: 4 });
  assert.deepEqual(byWeek.get(2).usage, { passAttempts: null, carries: null, targets: null });
  assert.deepEqual(byWeek.get(3).usage, { passAttempts: null, carries: null, targets: null },
    'empty string, false and non-numeric text are missing, never zero');
  assert.deepEqual(byWeek.get(4).usage, { passAttempts: 31, carries: null, targets: null });
  // The 0 really is distinguishable from the absence, which is the whole point.
  assert.notEqual(byWeek.get(1).usage.carries, byWeek.get(2).usage.carries);
  assert.equal(model.opportunitiesForGame(byWeek.get(1).usage, 'RB'), 4);
  assert.equal(model.opportunitiesForGame(byWeek.get(2).usage, 'RB'), null);
});

// ---------------------------------------------------------------------------
// Stored per-week game context (gameTeam / gameOpponent)
// ---------------------------------------------------------------------------

/**
 * The two flags that gate reading the backfilled per-week team keys. Both ship
 * false, so every combination below is a hypothetical the code has to answer
 * for before the sweep decides which, if any, to turn on.
 */
const historyConstants = ({ crossSeason = false, useStoredHistory = false } = {}) => ({
  ...model.MODEL_CONSTANTS,
  versusOpponent: { ...model.MODEL_CONSTANTS.versusOpponent, crossSeason },
  homeAway: { ...model.MODEL_CONSTANTS.homeAway, useStoredHistory },
});

const FLAG_COMBINATIONS = [
  { crossSeason: false, useStoredHistory: false },
  { crossSeason: true, useStoredHistory: false },
  { crossSeason: false, useStoredHistory: true },
  { crossSeason: true, useStoredHistory: true },
];

/** A schedule map shaped exactly as loadFeatureBundle builds it. */
const scheduleMap = (rows) => new Map(rows.map((r) => [
  `${r.season}:${r.week}:${r.team}`,
  { opponent: r.opponent, isHome: r.isHome },
]));

const priorGamesFor = (statRows, opponentByTeamWeek, flags, overrides = {}) =>
  features.buildPriorGames({
    statRows,
    rules: SCORING_RULES,
    season: SEASON,
    week: 5,
    opponentByTeamWeek,
    playerTeam: 'BUF',
    constants: historyConstants(flags),
    ...overrides,
  });

test('both stored-history gates ship off', () => {
  assert.equal(model.MODEL_CONSTANTS.versusOpponent.crossSeason, false);
  assert.equal(model.MODEL_CONSTANTS.homeAway.useStoredHistory, false);
});

test('with both gates off, stored per-week team keys change nothing', () => {
  // Enriched rows in BOTH seasons, and a schedule that could resolve every one
  // of them: the point is that the shipped configuration declines to look.
  const statRows = [
    { season: SEASON, week: 1, stats: { rushingYards: 50, gameTeam: 'BUF', gameOpponent: 'NYJ' } },
    { season: SEASON - 1, week: 9, stats: { rushingYards: 70, gameTeam: 'MIA', gameOpponent: 'NE' } },
  ];
  const schedule = scheduleMap([
    { season: SEASON, week: 1, team: 'BUF', opponent: 'NYJ', isHome: true },
    { season: SEASON - 1, week: 9, team: 'MIA', opponent: 'NE', isHome: false },
  ]);

  const games = priorGamesFor(statRows, schedule, {});
  const byKey = new Map(games.map((g) => [`${g.season}:${g.week}`, g]));
  // Pre-change behavior, spelled out rather than diffed against a copy of the
  // old code: the current season resolves through the player's team, and a
  // prior season is simply unknown.
  assert.deepEqual(
    { opponent: byKey.get(`${SEASON}:1`).opponent, isHome: byKey.get(`${SEASON}:1`).isHome },
    { opponent: 'NYJ', isHome: true }
  );
  assert.deepEqual(
    { opponent: byKey.get(`${SEASON - 1}:9`).opponent, isHome: byKey.get(`${SEASON - 1}:9`).isHome },
    { opponent: null, isHome: null }
  );
  // And the default-argument path (no constants at all) must agree with it,
  // since that is what the engine calls today.
  const shipped = features.buildPriorGames({
    statRows, rules: SCORING_RULES, season: SEASON, week: 5, opponentByTeamWeek: schedule, playerTeam: 'BUF',
  });
  assert.deepEqual(shipped, games);
});

test('a prior-season row with no stored team stays unknown under every flag combination', () => {
  // The mutant this kills: resolving a prior-season row through the player's
  // CURRENT team, which is a plausible-looking opponent for a game he may not
  // even have played for that franchise.
  const statRows = [{ season: SEASON - 1, week: 4, stats: { rushingYards: 90 } }];
  const schedule = scheduleMap([
    { season: SEASON - 1, week: 4, team: 'BUF', opponent: 'KC', isHome: true },
  ]);
  for (const flags of FLAG_COMBINATIONS) {
    const [game] = priorGamesFor(statRows, schedule, flags);
    assert.equal(game.opponent, null, JSON.stringify(flags));
    assert.equal(game.isHome, null, JSON.stringify(flags));
  }
});

test('a stored prior-season team resolves the opponent and orientation once its gate is on', () => {
  const statRows = [
    { season: SEASON - 1, week: 4, stats: { rushingYards: 90, gameTeam: 'MIA' } },
    { season: SEASON - 1, week: 6, stats: { rushingYards: 40, gameTeam: 'MIA' } },
  ];
  const schedule = scheduleMap([
    { season: SEASON - 1, week: 4, team: 'MIA', opponent: 'KC', isHome: true },
    { season: SEASON - 1, week: 6, team: 'MIA', opponent: 'NYJ', isHome: false },
  ]);

  const orientation = priorGamesFor(statRows, schedule, { useStoredHistory: true });
  const byWeek = new Map(orientation.map((g) => [g.week, g]));
  assert.equal(byWeek.get(4).isHome, true);
  assert.equal(byWeek.get(6).isHome, false, 'away must be false, not merely not-true');
  // The orientation gate says nothing about who he faced, which is the other
  // flag's question: the two arms of the sweep have to stay separable.
  assert.equal(byWeek.get(4).opponent, null);

  const meetings = priorGamesFor(statRows, schedule, { crossSeason: true });
  const byWeekMeetings = new Map(meetings.map((g) => [g.week, g]));
  assert.equal(byWeekMeetings.get(4).opponent, 'KC');
  assert.equal(byWeekMeetings.get(6).opponent, 'NYJ');
  assert.equal(byWeekMeetings.get(4).isHome, null);

  const both = priorGamesFor(statRows, schedule, { crossSeason: true, useStoredHistory: true });
  const byWeekBoth = new Map(both.map((g) => [g.week, g]));
  assert.deepEqual(
    { opponent: byWeekBoth.get(4).opponent, isHome: byWeekBoth.get(4).isHome },
    { opponent: 'KC', isHome: true }
  );
});

test('a stored opponent that contradicts the schedule nulls both fields, at any flag setting', () => {
  // Two records of who he played, disagreeing. Neither is trustworthy, so the
  // assertion is on the NULL: trusting the stored key would give NE, trusting
  // the schedule would give KC, and both of those are mutants this kills.
  const statRows = [
    { season: SEASON - 1, week: 4, stats: { rushingYards: 90, gameTeam: 'MIA', gameOpponent: 'NE' } },
    { season: SEASON, week: 2, stats: { rushingYards: 55, gameTeam: 'BUF', gameOpponent: 'DEN' } },
  ];
  const schedule = scheduleMap([
    { season: SEASON - 1, week: 4, team: 'MIA', opponent: 'KC', isHome: true },
    { season: SEASON, week: 2, team: 'BUF', opponent: 'NYJ', isHome: false },
  ]);

  for (const flags of FLAG_COMBINATIONS) {
    const games = priorGamesFor(statRows, schedule, flags);
    for (const game of games) {
      const where = `${game.season} week ${game.week} @ ${JSON.stringify(flags)}`;
      assert.equal(game.opponent, null, where);
      assert.equal(game.isHome, null, where);
    }
  }
});

test('a contradiction is a real disagreement, not a spelling of one', () => {
  // nflverse writes WAS, the schedule may hold WSH, and fn_normalize_nfl_team
  // folds them together in SQL. Reading the stored key without the same fold
  // would turn every Washington game into a contradiction and silently delete
  // the feature.
  assert.equal(features.normalizeTeamKey('WSH'), features.normalizeTeamKey('WAS'));
  assert.equal(features.normalizeTeamKey('LA'), 'LAR');
  assert.equal(features.normalizeTeamKey('Kansas City Chiefs'), 'KC');
  assert.equal(features.normalizeTeamKey(''), null);
  assert.equal(features.normalizeTeamKey(null), null);

  const [game] = priorGamesFor(
    [{ season: SEASON - 1, week: 4, stats: { rushingYards: 90, gameTeam: 'MIA', gameOpponent: 'WAS' } }],
    scheduleMap([{ season: SEASON - 1, week: 4, team: 'MIA', opponent: 'WSH', isHome: true }]),
    { crossSeason: true, useStoredHistory: true }
  );
  assert.equal(game.opponent, 'WSH', 'the schedule spelling is what the rest of the engine joins on');
  assert.equal(game.isHome, true);
});

test('cross-season meetings enter the head-to-head set only when the gate is on', () => {
  const statRows = [
    { season: SEASON, week: 1, stats: { rushingYards: 100, gameTeam: 'BUF', gameOpponent: 'NYJ' } },
    { season: SEASON, week: 2, stats: { rushingYards: 50, gameTeam: 'BUF', gameOpponent: 'MIA' } },
    { season: SEASON, week: 3, stats: { rushingYards: 70, gameTeam: 'BUF', gameOpponent: 'MIA' } },
    // No schedule row: this week's opponent is unknown either way.
    { season: SEASON, week: 4, stats: { rushingYards: 200 } },
    { season: SEASON - 1, week: 9, stats: { rushingYards: 120, gameTeam: 'BUF', gameOpponent: 'NYJ' } },
  ];
  const schedule = scheduleMap([
    { season: SEASON, week: 1, team: 'BUF', opponent: 'NYJ', isHome: true },
    { season: SEASON, week: 2, team: 'BUF', opponent: 'MIA', isHome: false },
    { season: SEASON, week: 3, team: 'BUF', opponent: 'MIA', isHome: true },
    { season: SEASON - 1, week: 9, team: 'BUF', opponent: 'NYJ', isHome: false },
  ]);
  const pointsFor = (games, season, week) =>
    games.find((g) => g.season === season && g.week === week).points;

  const closed = priorGamesFor(statRows, schedule, {});
  const closedMeetings = features.buildVersusOpponentMeetings({
    priorGames: closed, opponent: 'NYJ', season: SEASON, constants: historyConstants({}),
  });
  assert.equal(closedMeetings.length, 1, 'only this season counts by default');
  assert.deepEqual(closedMeetings.map((m) => m.seasonsAgo), [0]);
  // Baseline excludes the meeting and nothing else, including the week whose
  // opponent is unknown.
  const closedBaseline = (pointsFor(closed, SEASON, 2) + pointsFor(closed, SEASON, 3)
    + pointsFor(closed, SEASON, 4)) / 3;
  assert.ok(Math.abs(closedMeetings[0].baseline - closedBaseline) < 1e-9);

  const open = priorGamesFor(statRows, schedule, { crossSeason: true });
  const openMeetings = features.buildVersusOpponentMeetings({
    priorGames: open, opponent: 'NYJ', season: SEASON, constants: historyConstants({ crossSeason: true }),
  });
  assert.equal(openMeetings.length, 2, 'the prior-season meeting now counts');
  assert.deepEqual(
    openMeetings.map((m) => m.seasonsAgo), [0, 1],
    'seasonsAgo has to survive, or versusOpponentEffect cannot decay the old meeting'
  );
  // The exclusion baseline moved with the pool: opponent-known games only, so
  // the unknown-opponent week 4 drops out of it.
  const openBaseline = (pointsFor(open, SEASON, 2) + pointsFor(open, SEASON, 3)) / 2;
  assert.ok(Math.abs(openMeetings[0].baseline - openBaseline) < 1e-9);
  assert.notEqual(openMeetings[0].baseline, closedMeetings[0].baseline);

  // Default arguments must reproduce the closed set exactly.
  assert.deepEqual(
    features.buildVersusOpponentMeetings({ priorGames: closed, opponent: 'NYJ', season: SEASON }),
    closedMeetings
  );
});

/**
 * The wiring proof for the gates, in the same spirit as the efficiency-prior
 * test below: the flags live in MODEL_CONSTANTS, but they are READ inside the
 * feature builders, so a run's constants have to travel all the way there. A
 * build that dropped the argument would still project happily, just always at
 * the shipped defaults, and every sweep arm would score an identical row while
 * looking like it had been evaluated.
 */
test('the run constants reach both feature builders, not just projectPlayer', async (t) => {
  const seen = { priorGames: [], meetings: [] };
  const realBuildPriorGames = features.buildPriorGames;
  const realBuildMeetings = features.buildVersusOpponentMeetings;
  t.mock.method(features, 'buildPriorGames', (args) => {
    seen.priorGames.push(args);
    return realBuildPriorGames(args);
  });
  t.mock.method(features, 'buildVersusOpponentMeetings', (args) => {
    seen.meetings.push(args);
    return realBuildMeetings(args);
  });
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [1, 2, 3].map((week) => weeklyRow(1, week, {
      rushingYards: 60, gameTeam: 'BUF', gameOpponent: 'NYJ',
    })),
    targetSchedule: [{
      team_key: 'BUF', opponent_key: 'NYJ', nfl_team: 'BUF', opponent: 'NYJ',
      kickoff_at: '2026-10-11T17:00:00Z', game_key: null, home_away: 'home', roof: null,
      latitude: null, longitude: null,
    }],
    priorSchedule: [1, 2, 3].map((week) => ({
      season: SEASON, week, team_key: 'BUF', opponent_key: 'NYJ', home_away: 'home',
    })),
  });
  const generate = (modelConstants) => projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants,
  });

  await generate(undefined);
  assert.equal(seen.priorGames.at(-1).constants, model.MODEL_CONSTANTS,
    'a run with no override must build features under the shipped constants');
  assert.equal(seen.meetings.at(-1).constants, model.MODEL_CONSTANTS);

  const swept = historyConstants({ crossSeason: true, useStoredHistory: true });
  await generate(swept);
  assert.equal(seen.priorGames.at(-1).constants, swept,
    'a swept arm that never reaches buildPriorGames is an arm that was never evaluated');
  assert.equal(seen.meetings.at(-1).constants, swept);
});

// ---------------------------------------------------------------------------
// onPreHomeAwayBaseline (PHASE5_EXECUTION_SPEC.md section 6.5): full
// threading through generateProjections -> projectFromBundle -> projectPlayer
// ---------------------------------------------------------------------------

test('onPreHomeAwayBaseline threads unchanged from generateProjections through to projectPlayer', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [1, 2, 3].map((week) => weeklyRow(1, week, {
      rushingYards: 60, gameTeam: 'BUF', gameOpponent: 'NYJ',
    })),
    targetSchedule: [{
      team_key: 'BUF', opponent_key: 'NYJ', nfl_team: 'BUF', opponent: 'NYJ',
      kickoff_at: '2026-10-11T17:00:00Z', game_key: null, home_away: 'home', roof: null,
      latitude: null, longitude: null,
    }],
    priorSchedule: [1, 2, 3].map((week) => ({
      season: SEASON, week, team_key: 'BUF', opponent_key: 'NYJ', home_away: 'home',
    })),
  });
  const calls = [];
  const result = await projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false,
    onPreHomeAwayBaseline: (args) => calls.push(args),
  });
  assert.equal(calls.length, 1, 'exactly one qualifying player-week reached the semantic point');
  assert.equal(calls[0].playerId, 1);
  assert.equal(Number.isFinite(calls[0].baseline), true);
  assert.ok(result.projections.get(1).mean > 0, 'the projection is otherwise unaffected by the seam existing');

  // An empty playerIds list still validates the type, before the (empty) loop.
  await assert.rejects(
    projection.generateProjections({
      season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [],
      hashValue: 'h', weatherService: false, onPreHomeAwayBaseline: 'nope',
    }),
    /onPreHomeAwayBaseline must be undefined or a function/
  );

  // Every production call site omits the parameter, so behavior for them is unchanged.
  const unaffected = await projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
  });
  assert.equal(unaffected.projections.get(1).mean, result.projections.get(1).mean);
});

test('projectFromBundle validates onPreHomeAwayBaseline before its own !player early return, and never invokes it there', () => {
  const bundle = {
    players: new Map(), leagueContext: new Map(), priorStatsByPlayer: new Map(),
    opponentByTeamWeek: new Map(), targetGames: new Map(), byeByTeam: new Map(),
    seasonRowsByPlayer: new Map(),
  };
  assert.throws(
    () => projection.projectFromBundle({
      playerId: 999, bundle, rules: SCORING_RULES, season: SEASON, week: 5, hashValue: 'h',
      onPreHomeAwayBaseline: 'nope',
    }),
    /onPreHomeAwayBaseline must be undefined or a function/
  );
  const calls = [];
  const result = projection.projectFromBundle({
    playerId: 999, bundle, rules: SCORING_RULES, season: SEASON, week: 5, hashValue: 'h',
    onPreHomeAwayBaseline: (args) => calls.push(args),
  });
  assert.equal(result.unavailableReason, 'unknown player');
  assert.equal(calls.length, 0, 'the !player early return never reaches the semantic point');
});

/**
 * And the same wiring end to end, with no builder mocked: a prior-season
 * meeting has to be able to change a FACTOR, which is the only reason the
 * `xseason-vs` sweep arm is worth running. Shipped constants must leave that
 * factor exactly where it was before the stored keys existed.
 */
test('a cross-season meeting reaches the head-to-head factor only under the swept constants', async (t) => {
  const setup = () => ({
    players: [player(1, 'RB')],
    weeklyStats: [
      weeklyRow(1, 1, { rushingYards: 100, gameTeam: 'BUF', gameOpponent: 'NYJ' }),
      weeklyRow(1, 2, { rushingYards: 60, gameTeam: 'BUF', gameOpponent: 'MIA' }),
      weeklyRow(1, 3, { rushingYards: 55, gameTeam: 'BUF', gameOpponent: 'NE' }),
      weeklyRow(1, 9, { rushingYards: 120, gameTeam: 'BUF', gameOpponent: 'NYJ' }, SEASON - 1),
    ],
    targetSchedule: [{
      team_key: 'BUF', opponent_key: 'NYJ', nfl_team: 'BUF', opponent: 'NYJ',
      kickoff_at: '2026-10-11T17:00:00Z', game_key: null, home_away: 'home', roof: null,
      latitude: null, longitude: null,
    }],
    priorSchedule: [
      { season: SEASON, week: 1, team_key: 'BUF', opponent_key: 'NYJ', home_away: 'home' },
      { season: SEASON, week: 2, team_key: 'BUF', opponent_key: 'MIA', home_away: 'away' },
      { season: SEASON, week: 3, team_key: 'BUF', opponent_key: 'NE', home_away: 'home' },
      { season: SEASON - 1, week: 9, team_key: 'BUF', opponent_key: 'NYJ', home_away: 'away' },
    ],
  });
  const generate = (modelConstants) => projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants,
  });

  mockPool(t, setup());
  const shipped = await generate(model.MODEL_CONSTANTS);
  const sweptRun = await generate(historyConstants({ crossSeason: true }));

  const shippedFactor = shipped.projections.get(1).factors.versusOpponent;
  const sweptFactor = sweptRun.projections.get(1).factors.versusOpponent;
  // One current-season meeting is below minMeetings, so the shipped engine has
  // no head-to-head factor here at all, exactly as before this phase.
  assert.equal(shippedFactor.available, false);
  assert.equal(shippedFactor.meetings, 1);
  assert.equal(shippedFactor.pointsContribution, null);
  // The prior-season meeting, resolved through the stored per-week team, is the
  // second one.
  assert.equal(sweptFactor.available, true);
  assert.equal(sweptFactor.meetings, 2);
  assert.notEqual(shipped.projections.get(1).mean, sweptRun.projections.get(1).mean);
});

test('buildLeagueContext derives points per opportunity from the rows that have both halves', () => {
  const context = features.buildLeagueContext({
    rows: [
      // 100 rushing yards = 10 points on 15 + 5 = 20 opportunities.
      { player_id: 1, week: 1, position: 'RB', stats: { rushingYards: 100, usageCarries: 15, usageTargets: 5 }, defense: 'NYJ', home_away: 'home' },
      // 200 rushing yards = 20 points on 20 + 0 = 20 opportunities.
      { player_id: 2, week: 1, position: 'RB', stats: { rushingYards: 200, usageCarries: 20, usageTargets: 0 }, defense: 'MIA', home_away: 'away' },
      // Half-known: excluded from BOTH sides of the ratio, so its 50 points
      // cannot inflate the rate against the other rows' opportunities.
      { player_id: 3, week: 1, position: 'RB', stats: { rushingYards: 500, usageTargets: 6 }, defense: 'BUF', home_away: 'home' },
    ],
    rules: SCORING_RULES,
    defenseGamesByTeam: new Map(),
  });
  const rb = context.get('RB');
  assert.equal(rb.opportunityGames, 2);
  assert.equal(rb.efficiencyPerOpportunity, 30 / 40, '(10 + 20) points over (20 + 20) opportunities');
  // The points-per-GAME baseline still sees all three rows: the opportunity
  // gate narrows the efficiency rate, not the rest of the context.
  assert.equal(rb.playerGames, 3);
});

test('buildLeagueContext reports no efficiency at all when no row qualifies', () => {
  const context = features.buildLeagueContext({
    rows: [
      // A pre-enrichment database: real rows, no usage keys anywhere.
      { player_id: 1, week: 1, position: 'WR', stats: { receivingYards: 90, receptions: 6 }, defense: 'NYJ', home_away: 'home' },
      // Groups with no opportunity denominator, stray keys and all.
      { player_id: 2, week: 1, position: 'K', stats: { extraPoint: 3, fieldGoalDistances: [42], usageCarries: 4, usageTargets: 4 }, defense: 'MIA', home_away: 'away' },
      { player_id: 3, week: 1, position: 'DEF', stats: { sack: 4, usageCarries: 2, usageTargets: 2 }, defense: 'BUF', home_away: 'home' },
    ],
    rules: SCORING_RULES,
    defenseGamesByTeam: new Map(),
  });
  for (const group of ['WR', 'K', 'DEF']) {
    assert.equal(context.get(group).efficiencyPerOpportunity, null, `${group} must report no rate, not 0`);
    assert.equal(context.get(group).opportunityGames, 0);
    assert.ok(context.get(group).baselinePerGame > 0, `${group} still has a points baseline`);
  }
});

test('buildLeagueContext reports the group minimum observed points, for the position floor (#1483)', () => {
  const context = features.buildLeagueContext({
    rows: [
      // 120 rushing yards = 12 points.
      { player_id: 1, week: 1, position: 'WR', stats: { rushingYards: 120 }, defense: 'NYJ', home_away: 'home' },
      // 10 rushing yards (1 point) minus two fumbles lost (-4) = -3 points,
      // the group minimum this test exists to catch.
      { player_id: 2, week: 1, position: 'WR', stats: { rushingYards: 10, fumbles: 2 }, defense: 'MIA', home_away: 'away' },
      // 400 rushing yards = 40 points.
      { player_id: 3, week: 1, position: 'WR', stats: { rushingYards: 400 }, defense: 'BUF', home_away: 'home' },
    ],
    rules: SCORING_RULES,
    defenseGamesByTeam: new Map(),
  });
  assert.equal(context.get('WR').minObservedPoints, -3, 'the lowest of 12, -3 and 40');
});

test('buildLeagueContext reports no minimum observed points for a group with no rows', () => {
  const context = features.buildLeagueContext({
    rows: [
      { player_id: 1, week: 1, position: 'WR', stats: { rushingYards: 120 }, defense: 'NYJ', home_away: 'home' },
    ],
    rules: SCORING_RULES,
    defenseGamesByTeam: new Map(),
  });
  assert.equal(context.get('RB'), undefined, 'a group that was never scanned has no bucket at all');
});

test('the shipped engine prices enriched usage and leaves bare rows on the points baseline', async (t) => {
  // Steady 17 touches a week, but wildly varying yardage on them. That is the
  // case the component exists for: the volume is the stable signal and the
  // efficiency is the noise, so the two estimators cannot agree and the blend
  // has something to do. (A perfectly flat fixture would make them identical
  // and this test would prove nothing.)
  const yards = { 1: 30, 2: 50, 3: 70, 4: 110 };
  const setup = (enriched) => ({
    players: [player(1, 'RB')],
    weeklyStats: [1, 2, 3, 4].map((week) => weeklyRow(1, week, enriched
      ? { rushingYards: yards[week], rushingTDs: 0, usageCarries: 14, usageTargets: 3 }
      : { rushingYards: yards[week], rushingTDs: 0 })),
  });

  mockPool(t, setup(true));
  const withUsage = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  t.mock.restoreAll();
  mockPool(t, setup(false));
  const withoutUsage = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });

  const enrichedProjection = withUsage.projections.get(1);
  const bareProjection = withoutUsage.projections.get(1);
  const enrichedRecent = enrichedProjection.factors.recentProduction;
  const bareRecent = bareProjection.factors.recentProduction;

  assert.equal(model.MODEL_CONSTANTS.usage.blendWeight, 0.25, 'the component ships enabled at v3');
  // Enriched: the component fires end to end, through the real feature builder.
  assert.equal(enrichedRecent.usageBlendWeight, 0.25);
  assert.equal(enrichedRecent.usageGames, 4, 'all four stored weeks carry both halves');
  assert.equal(enrichedRecent.expectedOpportunities, 17, '14 carries plus 3 targets, every week');
  assert.notEqual(enrichedProjection.mean, bareProjection.mean);

  // Bare: an un-enriched row is NOT blended against a fabricated stand-in. It
  // keeps the points baseline whole, which is the property that lets v3 ship
  // against a partially enriched table.
  assert.equal(bareRecent.opportunityValue, null);
  assert.equal(bareRecent.usageGames, 0);
  assert.equal(bareRecent.usageBlendWeight, 0, 'no opportunities means no weight applied');
  assert.equal(bareRecent.perGame, bareRecent.pointsBaselinePerGame);

  // Both still report the same evidence: the blend changes the estimate, not
  // the sample behind it.
  for (const field of ['sampleSize', 'effectiveGames', 'confidence']) {
    assert.equal(enrichedProjection[field], bareProjection[field], field);
  }
  // Usage keys are ALSO role signal (projectionFeatures.ROLE_KEYS), which
  // predates this component: that is why the bare row has no role factor.
  assert.equal(enrichedProjection.factors.role.available, true);
  assert.equal(bareProjection.factors.role, null);
});

/**
 * The wiring proof: the league-context efficiency prior must genuinely reach
 * `opportunityBaseline`. If it were dropped somewhere between
 * buildLeagueContext and projectPlayer the component would still produce a
 * number, just an unshrunk one, and no other test here would notice.
 *
 * Also the backtest's contract, from the other direction: `modelConstants`
 * alone has to be able to turn the component back OFF, which is the arm every
 * usage-* config was compared against.
 */
test('the league efficiency prior reaches the component, and modelConstants can switch it off', async (t) => {
  const weeklyStats = [1, 2, 3, 4, 5].map((week) =>
    weeklyRow(1, week, { rushingYards: 60, rushingTDs: 0, usageCarries: 14, usageTargets: 3 }));
  // Two league backdrops that differ ONLY in how efficient everyone else is:
  // 10 points per 20 touches against 10 points per 5 touches.
  const scan = (touches) => Array.from({ length: 5 }, (_, i) => ({
    player_id: 2, week: i + 1, position: 'RB',
    stats: { rushingYards: 100, usageCarries: touches, usageTargets: 0 },
    defense: 'MIA', home_away: 'away',
  }));
  const setup = (touches) => ({
    players: [player(1, 'RB')],
    weeklyStats,
    leagueScan: scan(touches),
    defenseGames: [{ team: 'MIA', games: 5 }],
  });
  const withUsage = (weight) => ({
    ...model.MODEL_CONSTANTS,
    usage: { ...model.MODEL_CONSTANTS.usage, blendWeight: weight },
  });
  const generate = (modelConstants) => projection.generateProjections({
    season: SEASON, week: 6, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false, modelConstants,
  });

  mockPool(t, setup(20));
  const offInefficientLeague = await generate(withUsage(0));
  const onInefficientLeague = await generate(model.MODEL_CONSTANTS);
  t.mock.restoreAll();
  mockPool(t, setup(5));
  const offEfficientLeague = await generate(withUsage(0));
  const onEfficientLeague = await generate(model.MODEL_CONSTANTS);

  const meanOf = (result) => result.projections.get(1).mean;
  const recent = (result) => result.projections.get(1).factors.recentProduction;

  // Switched off by an override: the league's efficiency becomes irrelevant,
  // because nothing consults it, and the explanation says nothing about it.
  assert.equal(meanOf(offInefficientLeague), meanOf(offEfficientLeague));
  assert.equal('opportunityValue' in recent(offEfficientLeague), false);

  // Shipped: the component fires, and the prior it shrinks toward is the one
  // the scan produced, so a more efficient league moves the projection up.
  assert.equal(recent(onEfficientLeague).usageBlendWeight, 0.25);
  assert.equal(recent(onEfficientLeague).usageGames, 5, 'all five enriched weeks carry opportunities');
  assert.equal(recent(onEfficientLeague).expectedOpportunities, 17, '14 carries plus 3 targets, every week');
  assert.notEqual(meanOf(onEfficientLeague), meanOf(offEfficientLeague), 'the blend must move the number');
  assert.ok(
    recent(onEfficientLeague).opportunityEfficiency > recent(onInefficientLeague).opportunityEfficiency,
    'the league efficiency prior is not reaching opportunityBaseline: ' +
    `${recent(onEfficientLeague).opportunityEfficiency} vs ${recent(onInefficientLeague).opportunityEfficiency}`
  );
  assert.ok(meanOf(onEfficientLeague) > meanOf(onInefficientLeague));
});

// ---------------------------------------------------------------------------
// Cache correctness
// ---------------------------------------------------------------------------

test('a run generated for another scoring profile is never reused', async (t) => {
  const lookups = [];
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 70 })],
    onQuery: (text, params) => {
      if (text.includes('FROM "projection_runs"')) lookups.push(params);
    },
  });

  await run({ season: SEASON, week: 5, league: league(SCORING_PRESETS.standard), playerIds: [1] });
  await run({ season: SEASON, week: 5, league: league(SCORING_PRESETS.ppr, 2), playerIds: [1] });

  assert.equal(lookups.length, 2);
  assert.notEqual(lookups[0][2], lookups[1][2], 'the scoring hash is part of the cache key');
  assert.equal(lookups[0][3], model.MODEL_VERSION, 'so is the model version');
});

test('the shipped model version is exactly free_baseline_v3.1', () => {
  // Pinned in the service too, not only in the model: this is the string the
  // cache key is built from, and the service re-exports it to callers.
  assert.equal(model.MODEL_VERSION, 'free_baseline_v3.1');
  assert.equal(projection.MODEL_VERSION, 'free_baseline_v3.1');
  assert.notEqual(model.MODEL_VERSION, 'free_baseline_v3', 'v3 rows were drawn from unordered residuals');
});

test('a v3 cached run cannot satisfy a v3.1 lookup', async (t) => {
  // v3 rows sampled their residuals in whatever order Postgres returned them,
  // so their medians and quantiles are numbers this code will not necessarily
  // reproduce. Serving one would be serving a different model under the
  // current model's name.
  const lookups = [];
  let regenerated = false;
  t.mock.method(pool, 'query', async (sql, params) => {
    const text = String(sql);
    if (text.includes('FROM "projection_runs"')) {
      lookups.push(params);
      // The database still holds a v3 run for this exact (season, week, hash).
      const stale = { id: 7, input_cutoff: new Date(), source_coverage: {}, generated_at: new Date() };
      return { rows: params[3] === 'free_baseline_v3' ? [stale] : [] };
    }
    if (text.includes('INSERT INTO "projection_runs"')) {
      return { rows: [{ id: 8, generated_at: new Date(), input_cutoff: params[4] }] };
    }
    if (text.includes('FROM "player_week_projections"')) {
      throw new Error('a v3.1 request must never read v3 child rows');
    }
    if (text.includes('INSERT INTO "player_week_projections"')) return { rows: [], rowCount: 1 };
    if (text.includes('FROM "player_depth_chart"')) return { rows: [] };
    if (text.includes('FROM "players" WHERE "id" = ANY')) {
      regenerated = true;
      return { rows: [player(1, 'RB')] };
    }
    if (text.includes('FROM "player_season_stats"')) return { rows: [] };
    if (text.includes('FROM "player_stats" "ps"')) return { rows: [] };
    if (text.includes('FROM "player_stats"')) return { rows: [weeklyRow(1, 1, { rushingYards: 70 })] };
    if (text.includes('COUNT(*)::int AS "games"')) return { rows: [] };
    if (text.includes('JOIN unnest(')) return { rows: [] };
    if (text.includes('FROM "nfl_games"')) return { rows: [] };
    if (text.includes('FROM "game_weather_snapshots"')) return { rows: [] };
    throw new Error(`unexpected query: ${text.slice(0, 120)}`);
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });

  assert.equal(lookups.length, 1);
  assert.equal(lookups[0][3], 'free_baseline_v3.1', 'the lookup asks for the CURRENT version');
  assert.equal(regenerated, true, 'the stale v3 run must be ignored and the week regenerated');
  assert.equal(result.projections.get(1).cached, undefined, 'nothing was served from the v3 cache');
  assert.equal(result.projections.get(1).modelVersion, 'free_baseline_v3.1');
});

test('one cached row is NOT a cache hit for a multi-player request', async (t) => {
  let generated = false;
  mockPool(t, {
    players: [player(1, 'RB'), player(2, 'WR')],
    weeklyStats: [
      weeklyRow(1, 1, { rushingYards: 70 }),
      weeklyRow(2, 1, { receivingYards: 80, receptions: 5 }),
    ],
    runRow: { id: 42, input_cutoff: new Date(), source_coverage: {}, generated_at: new Date() },
    // Only player 1 is cached; player 2's row is missing entirely.
    cachedRows: [{
      player_id: 1, mean: '11.00', median: '11.00', p10: '4.00', p25: '8.00', p75: '14.00',
      p90: '18.00', active_probability: '1.000', confidence: 'medium', sample_size: 4, factors: {},
    }],
    onQuery: (text) => {
      if (text.includes('FROM "players" WHERE "id" = ANY')) generated = true;
    },
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1, 2] });
  assert.equal(generated, true, 'the partial run must be completed, not returned partial');
  assert.equal(result.projections.size, 2);
  assert.equal(result.projections.get(1).cached, true, 'the cached player is reused as-is');
  assert.ok(result.projections.has(2));
});

test('a complete cached run is served without regenerating anything', async (t) => {
  let touchedPlayers = false;
  mockPool(t, {
    players: [player(1, 'RB')],
    runRow: { id: 42, input_cutoff: new Date('2026-10-11T17:00:00Z'), source_coverage: { weather: { status: 'unavailable' } }, generated_at: new Date('2026-10-08T00:00:00Z') },
    cachedRows: [{
      player_id: 1, mean: '11.00', median: '11.50', p10: '4.00', p25: '8.00', p75: '14.00',
      p90: '18.00', active_probability: '1.000', confidence: 'high', sample_size: 6, factors: { opponent: { available: true } },
    }],
    onQuery: (text) => {
      if (text.includes('FROM "players" WHERE "id" = ANY')) touchedPlayers = true;
    },
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  assert.equal(touchedPlayers, false);
  assert.equal(result.projections.get(1).median, 11.5);
  assert.equal(result.sourceCoverage.weather.status, 'unavailable');
});

test('refresh regenerates even when a complete run exists', async (t) => {
  let touchedPlayers = false;
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 70 })],
    runRow: { id: 42, input_cutoff: new Date(), source_coverage: {}, generated_at: new Date() },
    cachedRows: [{
      player_id: 1, mean: '1.00', median: '1.00', p10: null, p25: null, p75: null,
      p90: null, active_probability: '1.000', confidence: 'low', sample_size: 1, factors: {},
    }],
    onQuery: (text) => {
      if (text.includes('FROM "players" WHERE "id" = ANY')) touchedPlayers = true;
    },
  });

  await run({ season: SEASON, week: 5, league: league(), playerIds: [1], refresh: true });
  assert.equal(touchedPlayers, true);
});

// ---------------------------------------------------------------------------
// Batching and determinism
// ---------------------------------------------------------------------------

test('a 20-player request is batched, not one query per player', async (t) => {
  const ids = Array.from({ length: 20 }, (_, i) => i + 1);
  const calls = mockPool(t, {
    players: ids.map((id) => player(id, 'RB')),
    weeklyStats: ids.flatMap((id) => [weeklyRow(id, 1, { rushingYards: 50 + id })]),
  });

  await run({ season: SEASON, week: 5, league: league(), playerIds: ids });

  const statsReads = calls.filter(
    (c) => c.text.includes('FROM "player_stats"') && !c.text.includes('"ps"') && !c.text.includes('"pps"')
  );
  const writes = calls.filter((c) => c.text.includes('INSERT INTO "player_week_projections"'));
  assert.equal(statsReads.length, 1, 'one batched stats read for the whole roster');
  assert.equal(writes.length, 1, 'one batched cache write for the whole roster');
  assert.ok(calls.length < ids.length, `expected fewer queries than players, got ${calls.length}`);
});

test('the same request twice produces identical numbers', async (t) => {
  const setup = () => ({
    players: [player(1, 'RB')],
    weeklyStats: [
      weeklyRow(1, 1, { rushingYards: 70, rushingTDs: 1 }),
      weeklyRow(1, 2, { rushingYards: 45 }),
      weeklyRow(1, 3, { rushingYards: 110, rushingTDs: 2 }),
      weeklyRow(1, 4, { rushingYards: 30 }),
    ],
  });
  mockPool(t, setup());
  const first = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });
  t.mock.restoreAll();
  mockPool(t, setup());
  const second = await run({ season: SEASON, week: 5, league: league(), playerIds: [1] });

  assert.deepEqual(first.projections.get(1), second.projections.get(1));
});

test('an empty player list short-circuits without touching the database', async (t) => {
  const calls = mockPool(t, {});
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [] });
  assert.equal(calls.length, 0);
  assert.equal(result.projections.size, 0);
});

// ---------------------------------------------------------------------------
// Backward compatibility
// ---------------------------------------------------------------------------

test('getWeekProjections without a league keeps the original pool-wide behavior', async (t) => {
  const calls = mockPool(t, {});
  t.mock.restoreAll();
  t.mock.method(pool, 'query', async (sql) => {
    const text = String(sql);
    calls.push({ text });
    if (text.includes('FROM "player_projections"')) {
      return { rows: [{ player_id: 5, projected_points: '12.34', source: 'extrapolated' }] };
    }
    throw new Error(`unexpected query: ${text}`);
  });

  const result = await projection.getWeekProjections({ season: SEASON, week: 5 });
  assert.deepEqual([...result], [[5, { points: 12.34, source: 'extrapolated' }]]);
  assert.equal(
    calls.some((c) => c.text.includes('projection_runs')),
    false,
    'legacy callers must not be routed through the new engine'
  );
});

test('the legacy Weekly projection map is gone: no export, no toLegacyMap on the result, and getWeekProjections refuses league/playerIds (#1704)', async (t) => {
  assert.equal(projection.toLegacyProjectionMap, undefined);
  const result = projection.toWeeklyProjectionResult({ projections: new Map() });
  assert.equal(result.toLegacyMap, undefined);

  // getWeekProjections is the pool-wide extrapolator only: a leftover caller
  // passing league or playerIds is refused loudly, never silently downgraded
  // to default-scoring pool numbers, and never touches the database.
  const calls = mockPool(t, {});
  for (const extra of [{ league: league() }, { playerIds: [5] }, { league: league(), playerIds: [5] }]) {
    await assert.rejects(
      () => projection.getWeekProjections({ season: SEASON, week: 5, ...extra }),
      { name: 'TypeError', message: /getWeeklyProjections/ }
    );
  }
  assert.equal(calls.length, 0);
});

// ---------------------------------------------------------------------------
// pointEstimateFor / the result's pointsFor follow the RUN's constants, read
// back off the projection's own modelVersion (#1483's #1442 flip: v3.2's
// deltas, including the ranking statistic, live outside the shipped
// MODEL_CONSTANTS and only apply when a caller actually asks for them).
// ---------------------------------------------------------------------------

test('pointsFor prints the mean under a v3.2-stamped run and the median under a v3.1-stamped run (#1483 red-tell)', () => {
  // The #1483 ticket's own red-tell fixture: a skewed residual pool pushed
  // this player's median (10.06) above his mean (7.37), so which statistic is
  // printed is not a rounding difference, it flips which of two players looks
  // better.
  const buildRun = (modelVersion) => projection.toWeeklyProjectionResult({
    modelVersion,
    projections: new Map([
      [1, {
        playerId: 1, modelVersion, mean: 7.37, median: 10.06,
        confidence: 'medium', activeProbability: 1, factors: {},
      }],
    ]),
  });

  assert.equal(buildRun(model.SUCCESSOR_MODEL_VERSION).pointsFor(1), 7.37, 'v3.2 ranks and prints the mean');
  assert.equal(buildRun(model.MODEL_VERSION).pointsFor(1), 10.06, 'v3.1 ranks and prints the median');
});

test('generateProjections stamps every projection and the run itself with the requested successor version', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 70 })],
  });

  const result = await projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1],
    hashValue: 'h', weatherService: false,
    modelConstants: model.MODEL_CONSTANTS_V3_2, modelVersion: model.SUCCESSOR_MODEL_VERSION,
  });

  assert.equal(result.modelVersion, 'free_baseline_v3.2');
  assert.equal(result.projections.get(1).modelVersion, 'free_baseline_v3.2');
});

test('pointEstimateFor reads the median under MODEL_CONSTANTS (the shipped default) and the mean under MODEL_CONSTANTS_V3_2', () => {
  const p = { mean: 9.03, median: 8.21 };
  assert.equal(projection.pointEstimateFor(p, model.MODEL_CONSTANTS), 8.21);
  assert.equal(projection.pointEstimateFor(p, model.MODEL_CONSTANTS_V3_2), 9.03);
});

test('pointEstimateFor falls back to the other statistic whichever one is missing', () => {
  assert.equal(
    projection.pointEstimateFor({ mean: 9, median: null }, model.MODEL_CONSTANTS),
    9,
    'median ranking with no median falls back to the mean'
  );
  assert.equal(
    projection.pointEstimateFor({ mean: null, median: 5 }, model.MODEL_CONSTANTS_V3_2),
    5,
    'mean ranking with no mean falls back to the median'
  );
});

test('pointEstimateFor reads its constants off the projection\'s own modelVersion when none are given', () => {
  // (c): the display statistic follows the RUN that produced the row, never
  // the module default, so a caller need only stamp the projection.
  assert.equal(
    projection.pointEstimateFor({ mean: 9.03, median: 8.21, modelVersion: 'free_baseline_v3.2' }),
    9.03
  );
  assert.equal(
    projection.pointEstimateFor({ mean: 9.03, median: 8.21, modelVersion: 'free_baseline_v3.1' }),
    8.21
  );
  // A version this checkout cannot run, or no version at all, falls back to
  // HEAD's own constants (v3.1, median).
  assert.equal(
    projection.pointEstimateFor({ mean: 9.03, median: 8.21, modelVersion: 'free_baseline_v9.9' }),
    8.21
  );
  assert.equal(
    projection.pointEstimateFor({ mean: 9.03, median: 8.21 }),
    8.21
  );
});

// ---------------------------------------------------------------------------
// toWeeklyProjectionResult (#1702, unparked #1495): the Weekly projection
// result's six accessors, each defined over the raw run entry the engine
// emits - no producer emits a bare number, so there is no number branch to
// test here. The legacy map seam was removed by #1704 once #1703 migrated
// every caller onto these accessors.
// ---------------------------------------------------------------------------

test('toWeeklyProjectionResult: pointsFor is the Point estimate and never coerces a missing one to 0', () => {
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, { playerId: 1, mean: 12.2, median: 11.8, confidence: 'high', activeProbability: 1, factors: {} }],
      [2, { playerId: 2, mean: null, median: null, confidence: 'low', activeProbability: null, factors: {} }],
    ]),
  });
  assert.equal(result.pointsFor(1), 11.8, 'the median is the headline number under the shipped constants');
  assert.equal(result.pointsFor(2), null, 'no estimate either side is null, never a fabricated 0');
});

test('toWeeklyProjectionResult: classify matches classifyWeekProjection - unavailable+reason, or the Point estimate', () => {
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, { playerId: 1, mean: 9, median: 8, confidence: 'high', activeProbability: 1, factors: {} }],
      [2, {
        playerId: 2, mean: null, median: null, confidence: 'low', activeProbability: 0,
        factors: { availability: { available: false, reason: 'bye' } },
      }],
      [3, {
        playerId: 3, mean: null, median: null, confidence: 'low', activeProbability: 0,
        factors: { availability: { available: false } },
      }],
    ]),
  });
  assert.deepEqual(result.classify(1), { unavailable: false, points: 8 });
  assert.deepEqual(result.classify(2), { unavailable: true, reason: 'bye' });
  assert.deepEqual(result.classify(3), { unavailable: true, reason: 'out' }, 'defaults to out with no reason code');
});

test('toWeeklyProjectionResult: opponentRankFor reads { rank, of } off factors.opponent, null when the factor did not fire', () => {
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, { playerId: 1, mean: 9, median: 8, factors: { opponent: { available: true, rank: 3, of: 32 } } }],
      [2, { playerId: 2, mean: 9, median: 8, factors: { opponent: { available: false } } }],
      [3, { playerId: 3, mean: 9, median: 8, factors: {} }],
    ]),
  });
  assert.deepEqual(result.opponentRankFor(1), { rank: 3, of: 32 });
  assert.equal(result.opponentRankFor(2), null, 'an unavailable factor carries no rank');
  assert.equal(result.opponentRankFor(3), null, 'no opponent factor at all');
  assert.equal(result.opponentRankFor(999), null, 'no entry for the player at all');
});

test('toWeeklyProjectionResult: opponentAppliedFor is factors.opponent.available', () => {
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, { playerId: 1, factors: { opponent: { available: true, rank: 1, of: 32 } } }],
      [2, { playerId: 2, factors: { opponent: { available: false } } }],
    ]),
  });
  assert.equal(result.opponentAppliedFor(1), true);
  assert.equal(result.opponentAppliedFor(2), false);
  assert.equal(result.opponentAppliedFor(999), false, 'no entry for the player at all');
});

test('toWeeklyProjectionResult: factorsFor is the factors object as the engine produced it', () => {
  const factors = { opponent: { available: true, rank: 5, of: 32 }, usage: { value: 0.4 } };
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([[1, { playerId: 1, factors }]]),
  });
  assert.equal(result.factorsFor(1), factors);
  assert.equal(result.factorsFor(999), null, 'no entry for the player at all');
});

test('toWeeklyProjectionResult: positionBaselineFor, on rows with no game count, is true only when the stored reasons contain `position baseline`', () => {
  const dq = (reasons) => ({ dataQuality: { level: 'low', reasons } });
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, { playerId: 1, mean: 15, median: 15, factors: dq(['small sample', 'position baseline']) }],
      // Prior-season-only with sample size 0: gets 'prior season', never the marker.
      [2, { playerId: 2, mean: 9, median: 9, sampleSize: 0, factors: dq(['small sample', 'prior season']) }],
      [3, { playerId: 3, mean: 9, median: 9, factors: {} }],
      [4, { playerId: 4, mean: 9, median: 9, factors: { dataQuality: { level: 'none', reason: 'no prior games, prior season, or position baseline' } } }],
    ]),
  });
  assert.equal(result.positionBaselineFor(1), true);
  assert.equal(result.positionBaselineFor(2), false, 'a prior-season-only row is not a Position-baseline projection');
  assert.equal(result.positionBaselineFor(3), false, 'no dataQuality at all');
  assert.equal(result.positionBaselineFor(4), false, 'the no-evidence row has `reason`, not `reasons`');
  assert.equal(result.positionBaselineFor(999), false, 'no entry for the player at all');
});

// ADR 0053 as amended 2026-11-08: a Thin-history projection, read off the stored
// row's game count and its recency weight (`effectiveGames`, rounded to 2 places).
const NO_HISTORY_VERDICT = { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false };
const RECOMMENDABLE_VERDICT = { outcome: 'recommendable', reason: null, numberTrusted: true };
const storedGames = (games, effectiveGames) => ({
  mean: 9, median: 9,
  factors: {
    availability: { available: true },
    dataQuality: { level: 'low', reasons: ['small sample'] },
    recentProduction: { games, effectiveGames },
  },
});
const readWeek = (week, entry) => projection.toWeeklyProjectionResult({ week, projections: new Map([[1, entry]]) });

test('toWeeklyProjectionResult: one or two old games and none this season read as no history', () => {
  for (const entry of [storedGames(1, 0.21), storedGames(2, 0.4)]) {
    const result = readWeek(9, entry);
    assert.deepEqual(result.startVerdictFor(1), NO_HISTORY_VERDICT);
    assert.equal(result.positionBaselineFor(1), true, 'sorts with the Position-baseline rows');
    assert.equal(result.pointsFor(1), 9, 'the stored number is untouched');
    assert.equal(projection.isPositionBaselineEntry(entry), false, 'the backtests and holdout read the marker alone');
  }
});

test('toWeeklyProjectionResult: a third old game keeps the number', () => {
  // Weeks 1 to 3 of last season, as old as a game gets, so only the count keeps him out.
  assert.deepEqual(readWeek(9, storedGames(3, 0.17)).startVerdictFor(1), RECOMMENDABLE_VERDICT);
});

test('toWeeklyProjectionResult: a game this season keeps the number, even the oldest one a season can hold', () => {
  // A week 1 game weighs 0.5^((week - 1) / 8). Week 11 is the trap: its exact
  // weight 0.42045 is stored rounded down to 0.42.
  for (const [week, games, effectiveGames] of [[2, 1, 0.92], [9, 2, 0.71], [11, 1, 0.42], [18, 1, 0.23]]) {
    assert.deepEqual(readWeek(week, storedGames(games, effectiveGames)).startVerdictFor(1), RECOMMENDABLE_VERDICT, `week ${week}`);
  }
});

test('toWeeklyProjectionResult: the two heaviest old games still read as no history at either end of the season', () => {
  // Weeks 17 and 18 of last season, 26 recency weeks to a season.
  for (const [week, effectiveGames] of [[2, 0.81], [9, 0.44], [18, 0.2]]) {
    assert.deepEqual(readWeek(week, storedGames(2, effectiveGames)).startVerdictFor(1), NO_HISTORY_VERDICT, `week ${week}`);
  }
});

test('toWeeklyProjectionResult: a run with no week keeps the number, because "none this season" cannot be read', () => {
  // playerCard and the test helpers build runs with no `week`, and recencyWeight
  // reads a missing gap as 0, a threshold of 1 that one recent game falls under.
  assert.deepEqual(readWeek(undefined, storedGames(1, 0.92)).startVerdictFor(1), RECOMMENDABLE_VERDICT);
});

test('toWeeklyProjectionResult: the engine\'s own weights land on the right side of the line every week', () => {
  // The read rests on the engine's half-life, season span and rounding, so a
  // change to any of them has to fail here.
  const engineWeight = (week, games) => model.baselineProduction({
    priorGames: games.map(([gameSeason, gameWeek]) => ({
      points: 5,
      weeksAgo: features.weeksAgo({ gameSeason, gameWeek, season: 2026, week }),
    })),
    positionBaselinePerGame: 5,
  }).effectiveGames;

  for (let week = 1; week <= 18; week += 1) {
    const twoHeaviestOld = engineWeight(week, [[2025, 17], [2025, 18]]);
    assert.deepEqual(readWeek(week, storedGames(2, twoHeaviestOld)).startVerdictFor(1), NO_HISTORY_VERDICT, `old games, week ${week}`);
    if (week > 1) {
      const lightestThisSeason = engineWeight(week, [[2026, 1]]);
      assert.deepEqual(readWeek(week, storedGames(1, lightestThisSeason)).startVerdictFor(1), RECOMMENDABLE_VERDICT, `this season, week ${week}`);
    }
  }
});

// #1775: the read attaches the Position-baseline verdict to a marked row; any
// stored Unavailable verdict (bye, No NFL team, Practice squad, Out, IR) wins.
test('toWeeklyProjectionResult: startVerdictFor returns the no_history verdict for a marked row, over its own stored facts', () => {
  const marked = (availability) => ({
    playerId: 0, mean: 15, median: 15,
    factors: { availability, dataQuality: { level: 'low', reasons: ['small sample', 'position baseline'] } },
  });
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, marked({ available: true, autoRecommend: true, status: null, reason: null })],
      [2, marked({ available: true, autoRecommend: false, status: 'D', reason: 'doubtful' })],
      [3, marked({ available: true, autoRecommend: true, status: 'Q', reason: 'questionable' })],
      [4, marked({ available: false, status: null, reason: 'bye' })],
      [5, marked({ available: false, status: null, reason: 'no_team' })],
      [6, marked({ available: false, status: 'O', reason: 'out' })],
      [7, marked({ available: false, status: 'IR', reason: 'ir' })],
      [9, marked({ available: false, status: null, reason: 'practice_squad' })],
      [10, marked({ available: false, status: 'O', reason: 'practice_squad' })],
      // Prior-season-only, sample size 0: no marker, no verdict from the read.
      [8, { playerId: 8, mean: 9, median: 9, sampleSize: 0, factors: { availability: { available: true, status: null, reason: null }, dataQuality: { level: 'low', reasons: ['small sample', 'prior season'] } } }],
    ]),
  });
  // no_history wins over a stored Doubtful (2) and Questionable (3).
  for (const id of [1, 2, 3]) {
    assert.deepEqual(result.startVerdictFor(id), { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, `player ${id}`);
  }
  assert.deepEqual([4, 5, 6, 7].map((id) => result.startVerdictFor(id).reason), ['bye', 'no_team', 'out', 'ir']);
  assert.deepEqual([4, 5, 6, 7].map((id) => result.startVerdictFor(id).outcome), Array(4).fill('unavailable'));
  assert.deepEqual([9, 10].map((id) => result.startVerdictFor(id).reason), ['practice_squad', 'practice_squad'],
    'a stored Practice squad verdict wins over no_history (and over a stored Out)');
  assert.deepEqual([9, 10].map((id) => result.startVerdictFor(id).outcome), ['unavailable', 'unavailable']);
  const unmarked = { outcome: 'recommendable', reason: null, numberTrusted: true };
  assert.deepEqual(result.startVerdictFor(8), unmarked, 'a prior-season-only row with sample size 0 is not marked');
  assert.deepEqual(result.startVerdictFor(999), unmarked, 'no entry for the player at all');
  assert.equal(result.projections.get(1).factors.availability.reason, null, 'derived on read, never written back to the row');
});

// #1775: the Position-baseline verdict is a READ-path verdict. The engine's own
// pre-projection unavailableFor call never receives `positionBaseline`, so a
// stored row's availability (and the active_probability derived from it) is
// exactly what it was before: Doubtful stays 'doubtful', a healthy player stays
// active_probability 1, and no row is ever stored with reason 'no_history'.
test('the engine never stores the Position-baseline verdict: availability and activeProbability are unchanged', async (t) => {
  mockPool(t, {
    players: [
      player(1, 'RB', { injury_status: 'D' }),
      player(2, 'RB'),
      player(3, 'RB', { injury_status: 'Q' }),
    ],
    weeklyStats: [],
    leagueScan: Array.from({ length: 5 }, (_, i) => ({
      player_id: 9, week: i + 1, position: 'RB',
      stats: { rushingYards: 100, rushingTDs: 1 },
      defense: 'MIA', home_away: 'away',
    })),
    defenseGames: [{ team: 'MIA', games: 5 }],
  });
  const result = await projection.generateProjections({
    season: SEASON, week: 6, rules: SCORING_RULES, playerIds: [1, 2, 3], hashValue: 'h', weatherService: false,
  });
  const rows = [1, 2, 3].map((id) => result.projections.get(id));
  for (const row of rows) {
    assert.ok(row.factors.dataQuality.reasons.includes('position baseline'), 'the fixture is a Position-baseline projection');
    assert.ok(row.mean > 0);
    assert.notEqual(row.factors.availability.reason, 'no_history');
  }
  assert.deepEqual(
    rows.map((r) => [r.factors.availability.reason, r.factors.availability.autoRecommend, r.activeProbability]),
    [['doubtful', false, null], [null, true, 1], ['questionable', true, null]]
  );
  // ... while the read path marks every one of them.
  const read = projection.toWeeklyProjectionResult(result);
  for (const id of [1, 2, 3]) assert.equal(read.positionBaselineFor(id), true, `player ${id}`);
});

// ADR 0056 (ruling R1): a Questionable player with no practice all week is a
// Start/sit advice verdict only. The engine never reads Practice participation,
// so his stored row (number, distribution, availability, active probability)
// is exactly what it was before the rule. Red if the engine's pre-projection
// unavailableFor call ever starts passing `practice` (or reading the table).
test('the engine never sees Practice participation: a Q player with no practice all week projects as plain Questionable', async (t) => {
  const touched = [];
  mockPool(t, {
    players: [player(1, 'RB', { injury_status: 'Q' }), player(2, 'RB', { injury_status: 'Q' })],
    weeklyStats: [],
    leagueScan: Array.from({ length: 5 }, (_, i) => ({
      player_id: 9, week: i + 1, position: 'RB',
      stats: { rushingYards: 100, rushingTDs: 1 },
      defense: 'MIA', home_away: 'away',
    })),
    defenseGames: [{ team: 'MIA', games: 5 }],
    onQuery: (text) => { if (text.includes('player_practice_observations')) touched.push(text); },
  });
  const result = await projection.generateProjections({
    season: SEASON, week: 6, rules: SCORING_RULES, playerIds: [1, 2], hashValue: 'h', weatherService: false,
  });
  for (const id of [1, 2]) {
    const row = result.projections.get(id);
    assert.equal(row.factors.availability.reason, 'questionable', `player ${id}`);
    assert.equal(row.factors.availability.autoRecommend, true);
    assert.equal(row.activeProbability, null);
    assert.ok(row.mean > 0);
  }
  assert.equal(
    JSON.stringify(result.projections.get(1)).replaceAll('"playerId":1', ''),
    JSON.stringify(result.projections.get(2)).replaceAll('"playerId":2', ''),
    'two identical Q players project to identical bytes'
  );
  assert.deepEqual(touched, [], 'the engine never queries the observations table');
});

test('the engine: every row built on the position baseline alone carries the `position baseline` reason', () => {
  // usedPositionFallback = baseline used, sampleSize 0, no prior season. With no
  // games the recency weight sum is 0, so effectiveGames (0) is always below
  // mediumEffectiveGames and the reason is never skipped.
  const positions = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
  const perGame = [0.5, 3, 9.75, 15.37, 30];
  for (const position of positions) {
    for (const positionBaselinePerGame of perGame) {
      for (const injury of [null, 'Q', 'D']) {
        const row = model.projectPlayer({
          playerId: 1, position, season: SEASON, week: 5, priorGames: [],
          priorSeasonPerGame: null, positionBaselinePerGame,
          availability: unavailableFor({ injuryStatus: injury }),
        });
        assert.equal(row.sampleSize, 0);
        assert.ok(
          row.factors.dataQuality.reasons.includes('position baseline'),
          `${position} ${positionBaselinePerGame} ${injury}: ${JSON.stringify(row.factors.dataQuality)}`
        );
      }
    }
  }
  // Prior-season-only with sample size 0 never gets it.
  const priorOnly = model.projectPlayer({
    playerId: 2, position: 'RB', season: SEASON, week: 5, priorGames: [],
    priorSeasonPerGame: 11, positionBaselinePerGame: null,
    availability: unavailableFor({}),
  });
  assert.ok(!priorOnly.factors.dataQuality.reasons.includes('position baseline'));
});

test('toWeeklyProjectionResult: detailFor is { mean, median, p10, p90, confidence, activeProbability }', () => {
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      [1, {
        playerId: 1, mean: 12.2, median: 11.8, p10: 4.1, p25: 8, p75: 15, p90: 20.6,
        confidence: 'high', activeProbability: 1, factors: {}, sampleSize: 6,
      }],
    ]),
  });
  assert.deepEqual(result.detailFor(1), {
    mean: 12.2, median: 11.8, p10: 4.1, p90: 20.6, confidence: 'high', activeProbability: 1,
  });
  assert.equal(result.detailFor(999), null, 'no entry for the player at all');
});

test('toWeeklyProjectionResult: every existing run field (.projections included) is still on the result', () => {
  const projections = new Map([[1, { playerId: 1, mean: 9, median: 8, factors: {} }]]);
  const result = projection.toWeeklyProjectionResult({
    season: SEASON, week: 5, modelVersion: model.MODEL_VERSION, scoringHash: 'h',
    generatedAt: '2026-10-08T00:00:00.000Z', inputCutoff: null, sourceCoverage: { opponent: {} }, projections,
  });
  assert.equal(result.season, SEASON);
  assert.equal(result.week, 5);
  assert.equal(result.projections, projections, 'the SAME Map, not a copy - existing readers keep working untouched');
});

test('toWeeklyProjectionResult: getWeeklyProjections returns a result whose accessors agree with the run for every player, including a no_team hard-unavailable', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB'), player(2, 'WR', { nfl_team: null, team_key: null })],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 90 }), weeklyRow(1, 2, { rushingYards: 60 })],
  });

  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1, 2] });
  for (const [playerId, entry] of result.projections) {
    assert.equal(result.pointsFor(playerId), projection.pointEstimateFor(entry));
    assert.deepEqual(result.factorsFor(playerId), entry.factors);
    assert.deepEqual(result.detailFor(playerId), {
      mean: entry.mean, median: entry.median, p10: entry.p10, p90: entry.p90,
      confidence: entry.confidence, activeProbability: entry.activeProbability,
    });
  }
  // player 2 has No NFL team -> hard-unavailable no_team, matching classifyWeekProjection.
  assert.deepEqual(result.classify(2), { unavailable: true, reason: 'no_team' });
});

// ---------------------------------------------------------------------------
// Cache invalidation after a stat correction
// ---------------------------------------------------------------------------

/**
 * A fake client that ACTUALLY APPLIES the delete predicate to an in-memory
 * table. It reads the `"column" <op> $n` pairs (`=` and `>=`) out of the
 * statement's WHERE clause and matches rows against the corresponding
 * parameters, so dropping or weakening a condition really does delete the
 * wrong rows here rather than merely changing a string this test would have
 * to know the exact spelling of. A statement with no WHERE at all matches
 * every row, which is precisely the mutant worth catching.
 */
function fakeRunStore(rows) {
  const table = rows.map((r) => ({ ...r }));
  const statements = [];
  return {
    table,
    statements,
    async query(sql, params = []) {
      const text = String(sql);
      statements.push({ text, params });
      if (text === ALLOWANCE) return { rowCount: 0, rows: [] };
      assert.match(text, /DELETE FROM "projection_runs"/, 'the helper deletes runs, not something else');
      const whereAt = text.indexOf('WHERE');
      const where = whereAt === -1 ? '' : text.slice(whereAt);
      const conditions = [...where.matchAll(/"(\w+)"\s*(>=|=)\s*\$(\d+)/g)].map(([, column, op, index]) => ({
        column,
        op,
        value: params[Number(index) - 1],
      }));
      const matches = (row, c) => (c.op === '>='
        ? Number(row[c.column]) >= Number(c.value)
        : String(row[c.column]) === String(c.value));
      const survivors = table.filter((row) => !conditions.every((c) => matches(row, c)));
      const rowCount = table.length - survivors.length;
      table.length = 0;
      table.push(...survivors);
      return { rowCount, rows: [] };
    },
  };
}

const runRowFor = (season, week, hash, version = model.MODEL_VERSION) =>
  ({ season, week, scoring_hash: hash, model_version: version });

test('invalidation clears every scoring profile from the stale week onward, and nothing else', async () => {
  const store = fakeRunStore([
    // Target: fromWeek and later, current model, three different scoring hashes.
    runRowFor(2026, 4, 'hash-half-ppr'),
    runRowFor(2026, 4, 'hash-standard'),
    runRowFor(2026, 4, 'hash-idp'),
    // ALSO targets: later weeks. The advice API caches arbitrary future weeks
    // (only past-week EDITS are rejected), so a run for week 7 requested before
    // the correction is exactly as stale as week 4's and must not survive it.
    runRowFor(2026, 5, 'hash-half-ppr'),
    runRowFor(2026, 7, 'hash-standard'),
    // Must survive: the corrected week and earlier (their inputs predate the
    // correction), another season, an older model.
    runRowFor(2026, 3, 'hash-half-ppr'),
    runRowFor(2025, 4, 'hash-half-ppr'),
    runRowFor(2026, 4, 'hash-half-ppr', 'free_baseline_v2.2'),
  ]);

  const out = await projection.invalidateWeeklyProjectionRuns({
    season: 2026, fromWeek: 4, client: store,
  });

  assert.equal(out.deletedRuns, 5, 'every profile for the stale week AND every later week');
  assert.equal(out.season, 2026);
  assert.equal(out.fromWeek, 4);
  assert.equal(out.modelVersion, model.MODEL_VERSION);
  assert.deepEqual(
    store.table.map((r) => `${r.season}:${r.week}:${r.scoring_hash}:${r.model_version}`).sort(),
    [
      '2025:4:hash-half-ppr:free_baseline_v3.1',
      '2026:3:hash-half-ppr:free_baseline_v3.1',
      '2026:4:hash-half-ppr:free_baseline_v2.2',
    ],
    'earlier weeks, other seasons and other model versions are untouched'
  );
});

test('invalidation is one parameterized statement that leans on ON DELETE CASCADE', async () => {
  const store = fakeRunStore([runRowFor(2026, 4, 'hash-a')]);
  await projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: store });

  assert.deepEqual(
    store.statements.map((s) => s.text.split(' ').slice(0, 2).join(' ')),
    ['SET LOCAL', 'DELETE FROM'],
    'the allowance, then exactly one indexed delete, not a per-profile loop',
  );
  const { text, params } = store.statements[1];
  assert.deepEqual(params, [2026, 4, model.MODEL_VERSION], 'season, fromWeek and model version, in order');
  assert.match(
    text, /"week"\s*>=\s*\$2/,
    'the week predicate must be >= — an exact match would let stale future-week runs survive'
  );
  assert.equal(text.includes('2026'), false, 'values are bound, never interpolated into the SQL');
  assert.equal(text.includes('scoring_hash'), false, 'the hash is deliberately NOT in the predicate');
  // Child rows go through the schema's ON DELETE CASCADE. Deleting them here
  // instead would be a second statement that could silently drift out of sync
  // with the parent predicate.
  assert.equal(
    text.includes('player_week_projections'), false,
    'children must cascade, not be deleted separately'
  );
});

test('invalidation defaults to the shipped model version but accepts an explicit one', async () => {
  const store = fakeRunStore([
    runRowFor(2026, 4, 'hash-a'),
    runRowFor(2026, 4, 'hash-a-old', 'free_baseline_v3'),
  ]);

  const current = await projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: store });
  assert.equal(current.deletedRuns, 1, 'the default scope is the CURRENT model only');
  assert.equal(store.statements.find((s) => s.text.startsWith('DELETE')).params[2], 'free_baseline_v3.1');

  const older = await projection.invalidateWeeklyProjectionRuns({
    season: 2026, fromWeek: 4, modelVersion: 'free_baseline_v3', client: store,
  });
  assert.equal(older.deletedRuns, 1, 'an explicit version reaches the predicate');
  assert.equal(store.table.length, 0);
});

test('invalidation reports zero rather than throwing when there is nothing cached', async () => {
  const store = fakeRunStore([]);
  const out = await projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 9, client: store });
  assert.equal(out.deletedRuns, 0);
});

test('invalidation uses the injected client and never the ambient pool', async (t) => {
  t.mock.method(pool, 'query', async () => {
    throw new Error('the injected client must be used');
  });
  const store = fakeRunStore([runRowFor(2026, 4, 'hash-a')]);
  const out = await projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: store });
  assert.equal(out.deletedRuns, 1);
});

// #3266: the pooler drops the startup statement_timeout, so the delete carries its
// own transaction-scoped allowance. On the pool it runs in a transaction it opens.
test('invalidation on the pool deletes inside one transaction under the allowance', async (t) => {
  const fake = createFakePool([
    [/^SET LOCAL statement_timeout\b/, () => ({ rows: [] })],
    [/^DELETE FROM "projection_runs"/, () => ({ rowCount: 2, rows: [] })],
  ]).install(t);
  const out = await projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: pool });
  assert.equal(out.deletedRuns, 2);
  const texts = fake.calls.map((c) => c.text);
  assert.deepEqual([texts[0], texts[1], texts.at(-1)], ['BEGIN', ALLOWANCE, 'COMMIT']);
  assert.match(texts[2], /^DELETE FROM "projection_runs"/);
  assert.deepEqual(fake.calls[2].params, [2026, 4, model.MODEL_VERSION]);
  assert.ok(fake.calls.every((c) => c.via === 'client'), 'nothing ran on the ambient pool');
  fake.assertClean();
});

test('invalidation on the pool rolls the delete back and returns the client clean when it fails', async (t) => {
  const fake = createFakePool([
    [/^SET LOCAL statement_timeout\b/, () => ({ rows: [] })],
    [/^DELETE FROM "projection_runs"/, () => { throw new Error('delete failed'); }],
  ]).install(t);
  await assert.rejects(
    projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: pool }),
    /delete failed/,
  );
  const texts = fake.calls.map((c) => c.text);
  assert.equal(texts.at(-1), 'ROLLBACK');
  assert.equal(texts.includes('COMMIT'), false);
  assert.deepEqual(fake.releaseArgs(), [undefined], 'released healthy, not destroyed');
  fake.assertClean();
});

// #3425: a failed ROLLBACK logs under the call's own label, so the line names the allowance wrapper.
test('invalidation whose ROLLBACK also fails logs under withLongStatementAllowance and destroys the client', async (t) => {
  const fake = createFakePool([
    [/^SET LOCAL statement_timeout\b/, () => ({ rows: [] })],
    [/^DELETE FROM "projection_runs"/, () => { throw new Error('delete failed'); }],
    [/^ROLLBACK$/, () => { throw new Error('rollback failed'); }],
  ]).install(t);
  const logged = [];
  const originalError = console.error;
  console.error = (...args) => { logged.push(args); };
  try {
    await assert.rejects(
      projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: pool }),
      /delete failed/,
    );
  } finally {
    console.error = originalError;
  }
  assert.ok(
    logged.some((args) => String(args[0]).startsWith('[withLongStatementAllowance] ROLLBACK failed')),
    `expected the rollback line under withLongStatementAllowance, got ${JSON.stringify(logged)}`,
  );
  assert.ok(fake.releaseArgs()[0] instanceof Error, 'the client is destroyed, not returned to the pool');
});

test('the invalidation allowance is exactly 120 s, on the pool path too', async (t) => {
  const fake = createFakePool([
    [/^SET LOCAL\b/, () => ({ rows: [] })],
    [/^DELETE FROM "projection_runs"/, () => ({ rowCount: 0, rows: [] })],
  ]).install(t);
  await projection.invalidateWeeklyProjectionRuns({ season: 2026, fromWeek: 4, client: pool });
  assert.deepEqual(fake.calls.filter((c) => /^SET LOCAL\b/.test(c.text)).map((c) => c.text), [ALLOWANCE]);
});

// ---------------------------------------------------------------------------
// getRestOfSeason (#1305): v2 rest-of-season totals over the Weekly
// projection cache, from a league's current week through its last playoff
// week.
// ---------------------------------------------------------------------------

test('getRestOfSeason: a bye in a covered week contributes zero, so the total equals the sum of the other covered weeks', async (t) => {
  const leagueRow = {
    id: 1, scoring_rules: null, best_ball: false,
    current_season: SEASON, current_week: 15, regular_season_weeks: 14, playoff_teams: 4,
  }; // lastPlayoffWeek = 16: weeks 15 (plays) and 16 (bye) are covered.
  const byeRows = Array.from({ length: 18 }, (_, i) => i + 1)
    .filter((week) => week !== 16)
    .map((week) => ({ nfl_team: 'BUF', week }));

  mockPool(t, {
    players: [player(1, 'RB')],
    leagueRow,
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 10, { rushingYards: 80, rushingTDs: 0 })),
    byeRows,
  });

  const result = await projection.getRestOfSeason([1], 1);

  // The same bundle, generated directly: week 15's own number, independent of
  // getRestOfSeason's loop, is what the total must equal since week 16
  // contributes nothing.
  const week15 = await projection.generateProjections({
    season: SEASON, week: 15, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
  });
  const week15Projection = week15.projections.get(1);
  const point = week15Projection.median != null ? week15Projection.median : week15Projection.mean;
  assert.ok(point > 0, 'week 15 must project a real number for this to be a meaningful check');

  const totals = result.get(1);
  assert.equal(totals.total, Math.round(point * 100) / 100);
  assert.equal(totals.perGame, totals.total, 'exactly one covered week actually counted');

  // Week 16 really was generated and is unavailable, not simply skipped.
  const week16 = await projection.generateProjections({
    season: SEASON, week: 16, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
  });
  assert.equal(week16.projections.get(1).factors.availability.available, false);
  assert.equal(week16.projections.get(1).factors.availability.reason, 'bye');
});

test('getRestOfSeason: a week every requested player already has cached is never regenerated', async (t) => {
  const leagueRow = {
    id: 1, scoring_rules: null, best_ball: false,
    current_season: SEASON, current_week: 16, regular_season_weeks: 14, playoff_teams: 4,
  }; // lastPlayoffWeek = 16: exactly one covered week.
  const cachedRow = {
    player_id: 1, mean: 12.34, median: 12.34, p10: 5, p25: 9, p75: 15, p90: 20,
    active_probability: 1, confidence: 'medium', sample_size: 4,
    factors: { availability: { available: true } },
  };
  const runRow = { id: 501, input_cutoff: null, source_coverage: {}, generated_at: new Date('2026-09-10T00:00:00Z') };

  const calls = mockPool(t, {
    players: [player(1, 'RB')],
    leagueRow,
    runRow,
    cachedRows: [cachedRow],
  });

  const result = await projection.getRestOfSeason([1], 1);
  assert.equal(result.get(1).total, 12.34);
  // Every requested player's row was already cached: loadFeatureBundle's
  // weekly-stats read (the signature of an actual generateProjections call)
  // never ran. (generateProjections is a bare in-module call, so spying on
  // the exported projection.generateProjections would not observe it; this
  // query-level fingerprint is the thing that is actually invoked.)
  const statsReads = () => calls.filter((c) => c.text.includes('FROM "player_stats"')).length;
  assert.equal(statsReads(), 0);

  const before = calls.length;
  const again = await projection.getRestOfSeason([1], 1);
  assert.equal(again.get(1).total, 12.34);
  assert.equal(statsReads(), 0, 'still zero generation reads after a second call');
  assert.ok(calls.length > before, 'the second call still issued its own league/cache reads');
});

test('getRestOfSeason: positionRank/groupSize rank total within the requested pool only, ties sharing a rank', async (t) => {
  const leagueRow = {
    id: 1, scoring_rules: null, best_ball: false,
    current_season: SEASON, current_week: 16, regular_season_weeks: 14, playoff_teams: 4,
  };
  const row = (playerId, points) => ({
    player_id: playerId, mean: points, median: points, p10: null, p25: null, p75: null, p90: null,
    active_probability: 1, confidence: 'medium', sample_size: 4,
    factors: { availability: { available: true } },
  });
  const runRow = { id: 9, input_cutoff: null, source_coverage: {}, generated_at: new Date('2026-09-10T00:00:00Z') };

  mockPool(t, {
    players: [player(1, 'RB'), player(2, 'RB'), player(3, 'RB'), player(4, 'WR')],
    leagueRow,
    runRow,
    cachedRows: [row(1, 20), row(2, 20), row(3, 10), row(4, 5)],
  });

  const result = await projection.getRestOfSeason([1, 2, 3, 4], 1);
  assert.equal(result.get(1).positionRank, 1, 'tied for the top RB score');
  assert.equal(result.get(2).positionRank, 1, 'ties share a rank, RANK() not ROW_NUMBER()');
  assert.equal(result.get(3).positionRank, 3, 'the next rank skips past the tie, same as RANK()');
  assert.equal(result.get(1).groupSize, 3, 'the WR in the pool never joins the RB group');
  assert.equal(result.get(4).positionRank, 1, 'the lone WR ranks first in a pool of one');
  assert.equal(result.get(4).groupSize, 1);
});

test('getRestOfSeason: an empty playerIds list short-circuits without querying anything', async (t) => {
  const calls = mockPool(t, {});
  assert.deepEqual(await projection.getRestOfSeason([], 1), new Map());
  assert.equal(calls.length, 0, 'no query is issued for an empty player list');
});

test('getRestOfSeason: an unknown league is a 404', async (t) => {
  mockPool(t, {}); // leagueRow defaults to null -> "FROM leagues" resolves empty
  await assert.rejects(
    () => projection.getRestOfSeason([1], 999),
    (err) => err.statusCode === 404
  );
});

// ---------------------------------------------------------------------------
// getWeeklyProjectionsForWeeks (#1403): the multi-week reader behind the
// Players list's weeks bar and getRestOfSeason. Two cache reads for the whole
// set, hit/miss decided per week, only the weeks with a missing row generated.
// ---------------------------------------------------------------------------

const cachedRowFor = (playerId, points = 12.34) => ({
  player_id: playerId, mean: points, median: points, p10: null, p25: null, p75: null, p90: null,
  active_probability: 1, confidence: 'medium', sample_size: 4,
  factors: { availability: { available: true } },
});
const runRowAt = (id = 501) => ({ id, input_cutoff: null, source_coverage: {}, generated_at: new Date('2026-09-10T00:00:00Z') });
const leagueAt = (currentWeek) => ({
  id: 1, scoring_rules: null, best_ball: false,
  current_season: SEASON, current_week: currentWeek, regular_season_weeks: 14, playoff_teams: 4,
});
const readsOf = (calls, fragment) => calls.filter((c) => c.text.includes(fragment)).length;

// #2185: the multi-week reader holds the same league contract as #2144's
// single-week one: no league rejects, before any read and before the empty-weeks return.
test('#2185 getWeeklyProjectionsForWeeks without a league rejects instead of pricing under standard rules', async (t) => {
  const calls = mockPool(t, { players: [player(1, 'RB')] });

  await assert.rejects(
    projection.getWeeklyProjectionsForWeeks({ season: SEASON, weeks: [5], playerIds: [1] }),
    /requires a league/,
  );
  await assert.rejects(
    projection.getWeeklyProjectionsForWeeks({ season: SEASON, weeks: [5], league: null, playerIds: [1] }),
    /requires a league/,
  );
  assert.equal(calls.length, 0, 'the refusal comes before any read');
});

test('#2190 getWeeklyProjectionsForWeeks league: PUBLIC prices under standard rules, the scoring hash of no league scope', async (t) => {
  mockPool(t, {
    players: [player(1, 'RB')],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 1, { rushingYards: 70, rushingTDs: 1 })),
  });

  const runs = await projection.getWeeklyProjectionsForWeeks({
    season: SEASON, weeks: [5, 6], league: projection.PUBLIC, playerIds: [1],
  });

  assert.deepEqual([...runs.keys()], [5, 6]);
  for (const run of runs.values()) {
    assert.equal(run.scoringHash, model.scoringHash(SCORING_RULES));
    assert.notEqual(run.scoringHash, model.scoringHash(SCORING_PRESETS.ppr), 'a PPR league is a different run');
    assert.ok(run.projections.get(1).median > 0);
  }
});

test('getWeeklyProjectionsForWeeks: five fully cached weeks cost ONE runs read and ONE rows read, never one per week', async (t) => {
  const calls = mockPool(t, {
    players: [player(1, 'RB'), player(2, 'WR')],
    runRow: runRowAt(),
    cachedRows: [cachedRowFor(1), cachedRowFor(2, 7.5)],
  });

  const runs = await projection.getWeeklyProjectionsForWeeks({
    season: SEASON, weeks: [10, 11, 12, 13, 14], league: leagueAt(10), playerIds: [1, 2],
  });

  assert.deepEqual([...runs.keys()], [10, 11, 12, 13, 14]);
  for (const [week, run] of runs) {
    assert.equal(run.week, week);
    assert.equal(run.projections.get(1).median, 12.34);
    assert.equal(run.projections.get(2).median, 7.5);
    assert.equal(run.projections.get(1).cached, true);
  }
  assert.equal(readsOf(calls, 'FROM "projection_runs"'), 1, 'one runs read for five weeks');
  assert.equal(readsOf(calls, 'FROM "player_week_projections"'), 1, 'one rows read for five weeks');
  assert.equal(readsOf(calls, 'FROM "player_stats"'), 0, 'nothing was generated');
  assert.equal(readsOf(calls, 'INSERT INTO "projection_runs"'), 0);
});

test('getWeeklyProjectionsForWeeks: only the week with no run is generated; the cached weeks are returned as hits', async (t) => {
  const calls = mockPool(t, {
    players: [player(1, 'RB')],
    runRow: runRowAt(),
    runWeeks: [10, 11],
    cachedRows: [cachedRowFor(1)],
    weeklyStats: Array.from({ length: 4 }, (_, i) => weeklyRow(1, i + 5, { rushingYards: 80, rushingTDs: 0 })),
  });

  const runs = await projection.getWeeklyProjectionsForWeeks({
    season: SEASON, weeks: [10, 11, 12], league: leagueAt(10), playerIds: [1],
  });

  assert.equal(runs.get(10).projections.get(1).cached, true);
  assert.equal(runs.get(11).projections.get(1).cached, true);
  assert.ok(runs.get(12).projections.has(1), 'the missing week was generated for the requested player');
  assert.notEqual(runs.get(12).projections.get(1).cached, true);
  const runWrites = calls.filter((c) => c.text.includes('INSERT INTO "projection_runs"'));
  assert.deepEqual(runWrites.map((c) => c.params[1]), [12], 'exactly one run written, for week 12 only');
  assert.equal(readsOf(calls, 'FROM "projection_runs"'), 1, 'still one batched runs read');
});

test('getRestOfSeason: every covered week is read in ONE runs read and ONE rows read (#1403)', async (t) => {
  // current_week 10, 14 regular weeks + 2 rounds -> last playoff week 16: seven covered weeks.
  const calls = mockPool(t, {
    players: [player(1, 'RB')],
    leagueRow: leagueAt(10),
    runRow: runRowAt(),
    cachedRows: [cachedRowFor(1)],
  });

  const result = await projection.getRestOfSeason([1], 1);

  assert.equal(result.get(1).total, Math.round(12.34 * 7 * 100) / 100);
  assert.equal(result.get(1).perGame, 12.34);
  assert.equal(readsOf(calls, 'FROM "projection_runs"'), 1, 'one runs read for seven weeks');
  assert.equal(readsOf(calls, 'FROM "player_week_projections"'), 1, 'one rows read for seven weeks');
  assert.equal(readsOf(calls, 'FROM "player_stats"'), 0);
});

test('getRestOfSeason: a caller passing runsByWeek gets its total from those runs and no projection read happens (#1403)', async (t) => {
  const calls = mockPool(t, { players: [player(1, 'RB')], leagueRow: leagueAt(10) });
  const runsByWeek = new Map();
  for (let week = 10; week <= 18; week++) {
    runsByWeek.set(week, {
      week,
      projections: new Map([[1, { median: week === 16 ? null : 10, mean: 9, factors: { availability: { available: week !== 12 } } }]]),
    });
  }

  const result = await projection.getRestOfSeason([1], 1, { runsByWeek });

  // Weeks 10..16 covered: 12 is unavailable (skipped), 16 falls back to its mean 9.
  assert.equal(result.get(1).total, 10 * 5 + 9);
  assert.equal(result.get(1).perGame, Math.round(((10 * 5 + 9) / 6) * 100) / 100);
  assert.equal(readsOf(calls, 'FROM "projection_runs"'), 0);
  assert.equal(readsOf(calls, 'FROM "player_week_projections"'), 0);
});

test('loadLeagueContext issues the same scan and defense-games SQL loadFeatureBundle does (#1637)', async (t) => {
  const seen = { bundle: {}, league: {} };
  let sink = seen.bundle;
  const norm = (text) => text.replace(/\s+/g, ' ').trim();
  mockPool(t, {
    players: [player(1, 'WR')],
    weeklyStats: [weeklyRow(1, 1, { receivingYards: 60 })],
    // A current-season schedule row is what makes the bundle issue the count.
    priorSchedule: [{ season: SEASON, week: 1, team_key: 'BUF', opponent: 'DAL' }],
    onQuery: (text) => {
      if (text.includes('"player_stats" "pps"')) return;
      if (text.includes('FROM "player_stats" "ps"')) sink.scan = norm(text);
      if (text.includes('COUNT(*)::int AS "games"')) sink.games = norm(text);
    },
  });

  await features.loadFeatureBundle({
    season: SEASON, week: 6, playerIds: [1], rules: SCORING_PRESETS.half_ppr, positions: ['WR'],
  });
  sink = seen.league;
  await features.loadLeagueContext({
    season: SEASON, week: 6, rules: SCORING_PRESETS.half_ppr, positions: ['WR'],
  });

  assert.ok(seen.bundle.scan && seen.bundle.games, 'the bundle issued both statements');
  assert.equal(seen.league.scan, seen.bundle.scan, 'one scan statement, not a second aggregation');
  assert.equal(seen.league.games, seen.bundle.games, 'one defense-games statement');
});

// ---------------------------------------------------------------------------
// Pool projection accessor (#1705): every Pool reader reads the
// `getWeekProjections` (no league) map through `poolPointsFor` /
// `poolPointsMap` instead of indexing `.points` or testing `typeof` itself.
// Same convention as the Weekly result's `pointsFor` (#1702): `null` for no
// Pool projection value, never a coerced 0.
// ---------------------------------------------------------------------------

test('poolPointsFor reads the Pool map value as a number, null when there is no value', () => {
  const poolMap = new Map([
    [1, { points: 12.5, source: 'extrapolated' }],
    [2, { points: '7.25', source: 'external' }],
    [3, { points: 0, source: 'extrapolated' }],
    [4, { points: null, source: 'unavailable' }],
    [5, { points: Number.NaN, source: 'extrapolated' }],
  ]);
  assert.equal(poolProjection.poolPointsFor(poolMap, 1), 12.5);
  assert.equal(poolProjection.poolPointsFor(poolMap, 2), 7.25, 'a numeric string is read as its number');
  assert.equal(poolProjection.poolPointsFor(poolMap, 3), 0, 'a real zero is preserved, not treated as missing');
  assert.equal(poolProjection.poolPointsFor(poolMap, 4), null);
  assert.equal(poolProjection.poolPointsFor(poolMap, 5), null);
  assert.equal(poolProjection.poolPointsFor(poolMap, 99), null, 'an absent player has no estimate');
  assert.equal(poolProjection.poolPointsFor(new Map(), 1), null);
});

test('poolPointsMap is playerId -> points for every entry that has a value', () => {
  const poolMap = new Map([
    [1, { points: 12.5, source: 'extrapolated' }],
    [2, { points: 0, source: 'extrapolated' }],
    [3, { points: null, source: 'unavailable' }],
  ]);
  assert.deepEqual([...poolProjection.poolPointsMap(poolMap)], [[1, 12.5], [2, 0]]);
});

// ---------------------------------------------------------------------------
// reconcileAvailability / liveReconcileScope (#1789): the cached engine's
// availability verdict goes stale between generations (an injury sync, a
// roster-status move, the practice-squad 48h expiry), and this is the one
// place that patches it back onto a live run's rows WITHOUT moving any
// projected number. A dedicated mock, not `mockPool` above: the queries this
// pair issues (a plain "players" read, a "leagues" scope read, an UPDATE) are
// a different shape than the engine's own generation-time reads.
// ---------------------------------------------------------------------------

function mockReconcilePool(t, {
  players = [],
  leagueRows = null,
  updateHandler = null,
  // QA f4: reconcileByeAwareSignings runs whenever the players read above
  // includes at least one on-team player (almost every test) - `staleRows`
  // defaults empty, so it resolves { updated: 0 } after this one extra query
  // without ever reaching computeByeWeeks or the second UPDATE, unless a
  // test opts in with real rows.
  staleRows = [],
  scheduleRows = [],
  byeUpdateHandler = null,
  onQuery = null,
} = {}) {
  const calls = [];
  t.mock.method(pool, 'query', async (sql, params) => {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    // `raw` is the statement exactly as the engine sent it, for byte-level pins.
    calls.push({ text, params, raw: String(sql) });
    if (onQuery) onQuery(text, params);
    if (text.startsWith('SELECT "current_season", "current_week" FROM "leagues"')) {
      return { rows: leagueRows || [] };
    }
    if (text.startsWith('SELECT "id", "injury_status", "nfl_team"')) {
      return { rows: players };
    }
    if (text.startsWith('SELECT DISTINCT "p"."player_id" FROM "player_week_projections"')) {
      return { rows: staleRows };
    }
    if (text.startsWith('SELECT "t"."nfl_team", "ng"."week"')) {
      return { rows: scheduleRows };
    }
    if (text.startsWith('UPDATE "player_week_projections"') && text.includes('v."bye_week"')) {
      return byeUpdateHandler ? byeUpdateHandler(text, params) : { rowCount: 0 };
    }
    if (text.startsWith('UPDATE "player_week_projections"')) {
      return updateHandler ? updateHandler(text, params) : { rowCount: 0 };
    }
    throw new Error(`unexpected query: ${text.slice(0, 160)}`);
  });
  // The pool path checks a client out for its transaction (#3266). It forwards
  // every statement to the pool mock above, so `calls` still sees the whole sweep.
  t.mock.method(pool, 'connect', async () => ({
    query: (sql, params) => {
      const text = String(sql).replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK)$|^(RELEASE |ROLLBACK TO )?SAVEPOINT\b/.test(text) || text === ALLOWANCE) {
        return { rows: [] };
      }
      return pool.query(sql, params);
    },
    release: () => {},
  }));
  return calls;
}

/**
 * #1813: a transaction-shaped client over `mockReconcilePool`'s pool mock - a
 * failed query aborts it (25P02) until a ROLLBACK TO SAVEPOINT, like a real
 * connection inside injury sync's `SAVEPOINT reconcile_availability`.
 */
function reconcileTxClient() {
  let aborted = false;
  const statements = [];
  return {
    statements,
    query: async (sql, params) => {
      const text = String(sql).replace(/\s+/g, ' ').trim();
      statements.push(text);
      if (/^SAVEPOINT\b/.test(text) || /^RELEASE SAVEPOINT\b/.test(text)) {
        if (aborted && /^RELEASE/.test(text)) {
          const err = new Error('current transaction is aborted');
          err.code = '25P02';
          throw err;
        }
        return { rows: [] };
      }
      if (/^ROLLBACK TO SAVEPOINT\b/.test(text)) { aborted = false; return { rows: [] }; }
      if (aborted) {
        const err = new Error('current transaction is aborted, commands ignored until end of transaction block');
        err.code = '25P02';
        throw err;
      }
      if (text === ALLOWANCE) return { rows: [] };
      try {
        return await pool.query(sql, params);
      } catch (err) {
        aborted = true;
        throw err;
      }
    },
  };
}

// #1813: the bye-aware second pass is isolated from the main pass. A throw in
// either of its queries (the schedule read behind computeByeWeeks, or its
// UPDATE) is logged and swallowed inside reconcileAvailability, and on a
// transaction client it runs in its own SAVEPOINT so the abort cannot
// take the main pass's already-applied patches with it.
for (const [label, failing] of [
  ['the bye-week schedule read', 'lookup'],
  ['the bye-aware UPDATE', 'update'],
]) {
  test(`#1813: a second-pass failure in ${label} keeps the main pass's updates (transaction client)`, async (t) => {
    t.mock.method(console, 'error', () => {});
    mockReconcilePool(t, {
      players: [{ id: 5, injury_status: 'O', nfl_team: 'KC', nfl_roster_status: null }],
      updateHandler: () => ({ rowCount: 3 }),
      staleRows: [{ player_id: 5 }],
      scheduleRows: Array.from({ length: 17 }, (_, i) => ({ nfl_team: 'KC', week: i + (i >= 8 ? 2 : 1) })),
      byeUpdateHandler: () => { throw new Error('bye update failed'); },
      onQuery: (text) => {
        if (failing === 'lookup' && text.startsWith('SELECT "t"."nfl_team", "ng"."week"')) {
          throw new Error('schedule read failed');
        }
      },
    });
    const client = reconcileTxClient();

    const result = await projection.reconcileAvailability({
      season: 2026, fromWeek: 5, playerIds: [5], client, now: new Date('2026-09-29T00:00:00Z'),
    });

    assert.deepEqual(result, { checked: 1, updated: 3 }, "the main pass's rowCount survives");
    assert.ok(client.statements.some((s) => /^SAVEPOINT\b/.test(s)), 'the second pass runs in its own savepoint');
    assert.ok(client.statements.some((s) => /^ROLLBACK TO SAVEPOINT\b/.test(s)), 'the failed second pass rolls back to it');
    // The caller's outer savepoint is still releasable: the transaction is not aborted.
    await client.query('RELEASE SAVEPOINT reconcile_availability');
  });
}

test('#1813: a second-pass failure on the pool is logged and keeps the main pass result', async (t) => {
  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args.join(' ')));
  mockReconcilePool(t, {
    players: [{ id: 5, injury_status: 'O', nfl_team: 'KC', nfl_roster_status: null }],
    updateHandler: () => ({ rowCount: 2 }),
    staleRows: [{ player_id: 5 }],
    onQuery: (text) => {
      if (text.startsWith('SELECT "t"."nfl_team", "ng"."week"')) throw new Error('schedule read failed');
    },
  });

  const result = await projection.reconcileAvailability({ season: 2026, fromWeek: 5, playerIds: [5], client: pool });

  assert.deepEqual(result, { checked: 1, updated: 2 });
  assert.ok(errors.some((e) => e.includes('schedule read failed')), 'the failure is logged');
});

// #3266: the sweep runs in one transaction whose first statement is the allowance,
// so the pooler honours it (SET LOCAL is transaction-scoped).
test('reconcileAvailability on the pool runs the whole sweep on one checked-out transaction under the allowance', async (t) => {
  const fake = createFakePool([
    [/^SET LOCAL\b/, () => ({ rows: [] })],
    [/^(SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)\b/, () => ({ rows: [] })],
    [/^SELECT "id", "injury_status", "nfl_team"/, () => ({ rows: [{ id: 1, injury_status: 'O', nfl_team: 'BUF', nfl_roster_status: null }] })],
    [/^SELECT DISTINCT "p"\."player_id"/, () => ({ rows: [] })],
    [/^UPDATE "player_week_projections"/, () => ({ rowCount: 1 })],
  ]).install(t);

  const result = await projection.reconcileAvailability({
    season: 2026, fromWeek: 5, playerIds: [1], client: pool, now: new Date('2026-09-29T00:00:00Z'),
  });

  assert.deepEqual(result, { checked: 1, updated: 1 });
  const texts = fake.calls.map((c) => c.text);
  assert.equal(texts[0], 'BEGIN');
  assert.equal(texts[1], ALLOWANCE);
  assert.match(texts[2], /^SELECT "id", "injury_status"/, 'the first read follows the allowance');
  assert.ok(texts.some((s) => s.startsWith('UPDATE "player_week_projections"')));
  assert.equal(texts.at(-1), 'COMMIT');
  assert.ok(fake.calls.every((c) => c.via === 'client'), 'nothing ran on the ambient pool');
  fake.assertClean();
});

test('reconcileAvailability on an injected transaction client issues the allowance first and opens no transaction of its own', async (t) => {
  mockReconcilePool(t, {
    players: [{ id: 1, injury_status: 'O', nfl_team: 'BUF', nfl_roster_status: null }],
    updateHandler: () => ({ rowCount: 1 }),
  });
  const client = reconcileTxClient();

  await projection.reconcileAvailability({
    season: 2026, fromWeek: 5, playerIds: [1], client, now: new Date('2026-09-29T00:00:00Z'),
  });

  assert.equal(client.statements[0], ALLOWANCE);
  assert.equal(
    client.statements.some((s) => /^(BEGIN|COMMIT|ROLLBACK)$/.test(s)), false,
    'the caller owns the transaction',
  );
});

test('reconcileAvailability recomputes the verdict and patches only factors/active_probability/updated_at', async (t) => {
  let updateCall = null;
  const calls = mockReconcilePool(t, {
    players: [{ id: 1, injury_status: 'O', nfl_team: 'BUF', nfl_roster_status: null }],
    updateHandler: (text, params) => { updateCall = { text, params }; return { rowCount: 1 }; },
  });

  const result = await projection.reconcileAvailability({
    season: 2026, fromWeek: 5, playerIds: [1], client: pool, now: new Date('2026-09-29T00:00:00Z'),
  });

  assert.deepEqual(result, { checked: 1, updated: 1 });
  assert.ok(updateCall, 'one UPDATE issued');
  assert.match(updateCall.text, /SET "factors" = p\."factors" \|\| jsonb_build_object\('availability', v\."availability"\)/);
  assert.match(updateCall.text, /"active_probability" = v\."active_probability"/);
  assert.match(updateCall.text, /"updated_at" = \$7/);
  // Green-for-the-wrong-reason guard: seed a changed verdict, then assert the
  // statement never names a projected number or the model's own fields.
  for (const column of ['"mean"', '"median"', '"p10"', '"p25"', '"p75"', '"p90"', '"confidence"', '"sample_size"']) {
    assert.ok(!updateCall.text.includes(column), `the SET list never names ${column}`);
  }
  const [ids, availabilityJson, activeProbabilities, season, fromWeek, modelVersion] = updateCall.params;
  assert.deepEqual(ids, [1]);
  assert.deepEqual(JSON.parse(availabilityJson[0]), {
    available: false, activeProbability: 0, reason: 'out', status: 'O', locked: false, lockedSlot: null,
  });
  assert.deepEqual(activeProbabilities, [0]);
  assert.equal(season, 2026);
  assert.equal(fromWeek, 5);
  assert.equal(modelVersion, model.MODEL_VERSION);
  assert.equal(calls.filter((c) => c.text.includes('FROM "players"')).length, 1, 'one players read');
  assert.equal(calls.filter((c) => c.text.startsWith('UPDATE')).length, 1, 'one UPDATE');
});

test("reconcileAvailability's UPDATE guards a stored bye verdict in SQL - it never recomputes bye itself", async (t) => {
  let updateCall = null;
  mockReconcilePool(t, {
    players: [{ id: 1, injury_status: 'O', nfl_team: 'BUF', nfl_roster_status: null }],
    updateHandler: (text, params) => { updateCall = { text, params }; return { rowCount: 0 }; },
  });

  await projection.reconcileAvailability({ season: 2026, fromWeek: 5, playerIds: [1], client: pool });

  assert.match(updateCall.text, /"factors"->'availability'->>'reason' IS DISTINCT FROM 'bye'/);
  assert.match(updateCall.text, /"factors"->'availability' IS DISTINCT FROM v\."availability"/);
  // reconcileAvailability sends the non-bye verdict for an 'O' player (reason
  // 'out') regardless - it is this SQL guard, not JS, that keeps a stored
  // bye row untouched.
  assert.equal(JSON.parse(updateCall.params[1][0]).reason, 'out');
});

test("QA f1: reconcileAvailability's UPDATE also guards a stored no_team row once the player has a team again (undetectable bye-week risk)", async (t) => {
  let updateCall = null;
  mockReconcilePool(t, {
    // Signed mid-week: he now has a team, so the freshly computed verdict is
    // no longer no_team - but his cached rows (byeByTeam.get(null) at
    // generation time) carry no bye marker to tell his new team's bye week
    // apart from any other week.
    players: [{ id: 1, injury_status: null, nfl_team: 'KC', nfl_roster_status: null }],
    updateHandler: (text, params) => { updateCall = { text, params }; return { rowCount: 0 }; },
  });

  await projection.reconcileAvailability({ season: 2026, fromWeek: 5, playerIds: [1], client: pool });

  // The re-QA fix (was `NOT (a = 'no_team' AND b IS DISTINCT FROM
  // 'no_team')`, NULL-unsafe: a healthy stored row's NULL reason made the
  // whole term NULL, dropping every healthy row from the WHERE, not just
  // no_team ones - #1802 CI's own red). The OR form below is NULL-safe on
  // both arms (IS DISTINCT FROM and IS NOT DISTINCT FROM never themselves
  // evaluate to NULL).
  assert.match(
    updateCall.text,
    /\(\s*p\."factors"->'availability'->>'reason' IS DISTINCT FROM 'no_team'\s*OR v\."availability"->>'reason' IS NOT DISTINCT FROM 'no_team'\s*\)/,
  );
  // The freshly computed verdict really is non-no_team (healthy) - it is the
  // SQL guard, not JS, that defers a stored no_team row to regeneration.
  assert.equal(JSON.parse(updateCall.params[1][0]).reason, null);
});

test('QA f1: the no_team guard never blocks the OTHER direction - a stored non-no_team row still reconciles to no_team when the team clears', async (t) => {
  let updateCall = null;
  mockReconcilePool(t, {
    players: [{ id: 2, injury_status: null, nfl_team: null, nfl_roster_status: null }],
    updateHandler: (text, params) => { updateCall = { text, params }; return { rowCount: 1 }; },
  });

  await projection.reconcileAvailability({ season: 2026, fromWeek: 5, playerIds: [2], client: pool });

  // The guard's predicate only fires when the STORED reason is already
  // no_team; a departure (nfl_team newly null) is free to write no_team.
  assert.equal(JSON.parse(updateCall.params[1][0]).reason, 'no_team');
});

test('reconcileAvailability with playerIds: null sweeps every player - one read, no id filter, one UPDATE (no per-player loop)', async (t) => {
  let selectText = null;
  const calls = mockReconcilePool(t, {
    players: [
      { id: 1, injury_status: null, nfl_team: 'BUF', nfl_roster_status: null },
      { id: 2, injury_status: null, nfl_team: null, nfl_roster_status: null },
    ],
    onQuery: (text) => { if (text.startsWith('SELECT "id", "injury_status"')) selectText = text; },
    updateHandler: () => ({ rowCount: 1 }),
  });

  const result = await projection.reconcileAvailability({ season: 2026, fromWeek: 3, client: pool });

  assert.equal(result.checked, 2);
  // The correlated roster-status subquery carries its own WHERE clause
  // regardless (nflRosterStatusColumn), so the guard is against the OUTER id
  // filter specifically, not "WHERE" anywhere in the statement.
  assert.ok(!/FROM "players" WHERE "id" = ANY/.test(selectText), 'a full sweep carries no id filter');
  assert.equal(calls.filter((c) => c.text.includes('FROM "players"')).length, 1, 'the player facts are read once, never per player');
  assert.equal(calls.filter((c) => c.text.startsWith('UPDATE')).length, 1, 'one UPDATE covers every player');
});

test('reconcileAvailability scoped to an id list filters the read to exactly those ids', async (t) => {
  let selectCall = null;
  mockReconcilePool(t, {
    players: [{ id: 7, injury_status: null, nfl_team: 'KC', nfl_roster_status: null }],
    onQuery: (text, params) => { if (text.startsWith('SELECT "id", "injury_status"')) selectCall = { text, params }; },
    updateHandler: () => ({ rowCount: 0 }),
  });

  await projection.reconcileAvailability({ season: 2026, fromWeek: 3, playerIds: [7, 7, '7'], client: pool });

  assert.match(selectCall.text, /WHERE "id" = ANY\(\$1::int\[\]\)/);
  assert.deepEqual(selectCall.params, [[7]], 'the id list is de-duplicated and coerced to numbers');
});

test('reconcileAvailability with an empty playerIds array is a no-op: no queries issued', async (t) => {
  const calls = mockReconcilePool(t, {});
  const result = await projection.reconcileAvailability({ season: 2026, fromWeek: 3, playerIds: [], client: pool });
  assert.deepEqual(result, { checked: 0, updated: 0 });
  assert.equal(calls.length, 0);
});

test('a 49h-stale practice_squad roster status reconciles to Active under an injected now', async (t) => {
  // Deliberately far from any real wall-clock date (2020, not "today"): the
  // point of this test is that `now` is INJECTED, not defaulted, so picking
  // dates nowhere near the actual system clock is what keeps a dropped `now`
  // default from passing by coincidence.
  const capturedAt = new Date('2020-01-01T00:00:00Z');
  let updateCall = null;
  mockReconcilePool(t, {
    players: [{
      id: 9, injury_status: null, nfl_team: 'SEA',
      nfl_roster_status: { status: 'practice_squad', capturedAt: capturedAt.toISOString() },
    }],
    updateHandler: (text, params) => { updateCall = params; return { rowCount: 1 }; },
  });

  // 49h after the roster-status row's capturedAt: stale under the 48h rule.
  const now = new Date(capturedAt.getTime() + 49 * 60 * 60 * 1000);
  await projection.reconcileAvailability({ season: 2026, fromWeek: 5, playerIds: [9], client: pool, now });

  const verdict = JSON.parse(updateCall[1][0]);
  assert.equal(verdict.reason, null, 'a stale practice_squad row reads Active, not practice_squad');
  assert.equal(verdict.available, true);
  assert.equal(verdict.activeProbability, 1);
});

test('a 47h-old practice_squad roster status is still fresh under the same injected now', async (t) => {
  const capturedAt = new Date('2020-01-01T00:00:00Z');
  let updateCall = null;
  mockReconcilePool(t, {
    players: [{
      id: 9, injury_status: null, nfl_team: 'SEA',
      nfl_roster_status: { status: 'practice_squad', capturedAt: capturedAt.toISOString() },
    }],
    updateHandler: (text, params) => { updateCall = params; return { rowCount: 1 }; },
  });

  const now = new Date(capturedAt.getTime() + 47 * 60 * 60 * 1000); // still inside the 48h window
  await projection.reconcileAvailability({ season: 2026, fromWeek: 5, playerIds: [9], client: pool, now });

  const verdict = JSON.parse(updateCall[1][0]);
  assert.equal(verdict.reason, 'practice_squad', 'still fresh, one hour short of the 48h expiry');
  assert.equal(verdict.available, false);
  assert.equal(verdict.activeProbability, 0);
});

// ---------------------------------------------------------------------------
// QA f4: reconcileByeAwareSignings - an ex-no_team player who has signed
// with a real team gets a PER-WEEK verdict (his new team's bye week stays
// unavailable; every other week reconciles normally), rather than every
// week being deferred to regeneration.
// ---------------------------------------------------------------------------

/** Weeks 1..18 minus `byeWeek`, as `{ nfl_team, week }` rows - what
 * `computeByeWeeks`' own nfl_games query returns for a team with a single,
 * resolvable bye. */
function scheduleRowsFor(team, byeWeek) {
  const rows = [];
  for (let week = 1; week <= 18; week++) {
    if (week !== byeWeek) rows.push({ nfl_team: team, week });
  }
  return rows;
}

test('QA f4: an ex-no_team player who has signed gets a per-week verdict - his new team\'s bye week becomes bye, every other week reconciles normally', async (t) => {
  let byeUpdateCall = null;
  mockReconcilePool(t, {
    players: [{ id: 5, injury_status: null, nfl_team: 'KC', nfl_roster_status: null }],
    staleRows: [{ player_id: 5 }], // his cached rows still say no_team
    scheduleRows: scheduleRowsFor('KC', 6), // KC's bye is week 6
    updateHandler: () => ({ rowCount: 0 }), // the main UPDATE defers him (unchanged this pass)
    byeUpdateHandler: (text, params) => { byeUpdateCall = { text, params }; return { rowCount: 4 }; },
  });

  const result = await projection.reconcileAvailability({ season: 2026, fromWeek: 3, playerIds: [5], client: pool });

  assert.ok(byeUpdateCall, 'the second, bye-aware UPDATE was issued');
  assert.match(byeUpdateCall.text, /CASE WHEN r\."week" = v\."bye_week" THEN v\."bye_availability" ELSE v\."other_availability" END/);
  const [playerIds, byeWeeks, byeAvailability, byeActiveProbability, otherAvailability, otherActiveProbability] = byeUpdateCall.params;
  assert.deepEqual(playerIds, [5]);
  assert.deepEqual(byeWeeks, [6], 'KC\'s resolved bye week');
  const bye = JSON.parse(byeAvailability[0]);
  assert.equal(bye.reason, 'bye');
  assert.equal(bye.available, false);
  assert.equal(byeActiveProbability[0], 0);
  const other = JSON.parse(otherAvailability[0]);
  assert.equal(other.reason, null, 'a healthy player, off the bye week, reads Active');
  assert.equal(other.available, true);
  assert.equal(otherActiveProbability[0], 1);
  assert.equal(result.updated, 4, 'the bye-aware UPDATE\'s rowCount is folded into the total');
});

test('QA f4: a bye lookup failure (no synced schedule) defers the player instead of guessing - no second UPDATE is issued', async (t) => {
  let byeUpdateCalled = false;
  mockReconcilePool(t, {
    players: [{ id: 6, injury_status: null, nfl_team: 'ZZZ', nfl_roster_status: null }],
    staleRows: [{ player_id: 6 }],
    scheduleRows: [], // no schedule synced for 'ZZZ' - computeByeWeeks resolves null
    updateHandler: () => ({ rowCount: 0 }),
    byeUpdateHandler: () => { byeUpdateCalled = true; return { rowCount: 0 }; },
  });
  const originalError = console.error;
  let loggedFor = null;
  console.error = (...args) => { loggedFor = args; };
  try {
    const result = await projection.reconcileAvailability({ season: 2026, fromWeek: 3, playerIds: [6], client: pool });
    assert.equal(result.updated, 0);
  } finally {
    console.error = originalError;
  }
  assert.equal(byeUpdateCalled, false, 'no second UPDATE runs when the bye week cannot be resolved');
  assert.ok(loggedFor && String(loggedFor[0]).includes('could not resolve a bye week'), 'the failure is logged');
});

test('QA f4: a player with no stored no_team row is never treated as a signing - no computeByeWeeks read, no second UPDATE', async (t) => {
  const calls = mockReconcilePool(t, {
    players: [{ id: 7, injury_status: null, nfl_team: 'DAL', nfl_roster_status: null }],
    staleRows: [], // nothing stale - this player was never no_team
    updateHandler: () => ({ rowCount: 1 }),
  });

  await projection.reconcileAvailability({ season: 2026, fromWeek: 3, playerIds: [7], client: pool });

  assert.equal(calls.some((c) => c.text.startsWith('SELECT "t"."nfl_team"')), false, 'computeByeWeeks never runs');
  assert.equal(calls.some((c) => c.text.includes('v."bye_week"')), false, 'the second UPDATE never runs');
});

test('liveReconcileScope reads the lowest live league current_week, and the season off that same row', async (t) => {
  let queryText = null;
  mockReconcilePool(t, {
    leagueRows: [{ current_season: 2026, current_week: 4 }],
    onQuery: (text) => { queryText = text; },
  });

  const scope = await projection.liveReconcileScope(pool);
  assert.deepEqual(scope, { season: 2026, fromWeek: 4 });
  assert.match(queryText, /ORDER BY "current_season" DESC, "current_week" ASC LIMIT 1/);
});

// QA f5's rollover-overlap behavior (does Postgres actually return the
// newest season under this ORDER BY, not just "does the function trust
// row 0") is a real-Postgres claim, not a mockPool one - a fake trusts
// whatever rows the test hands it back, so it cannot tell a correct ORDER BY
// clause apart from an absent one the way a real sort can. See the pg test
// 'QA f5: liveReconcileScope picks the newest live season on a rollover
// overlap' in reconcileAvailability.pg.test.js.

test('liveReconcileScope returns null when no fantasy league is live', async (t) => {
  mockReconcilePool(t, { leagueRows: [] });
  assert.equal(await projection.liveReconcileScope(pool), null);
});

test('toWeeklyProjectionResult: weatherAppliedFor and marketAppliedFor read the Factors\' scored flag (#1853)', () => {
  const result = projection.toWeeklyProjectionResult({
    modelVersion: model.MODEL_VERSION,
    projections: new Map([
      // v3.1: both are available as context and neither is scored.
      [1, { playerId: 1, factors: { weather: { available: true, scored: false }, gameEnvironment: { available: true, scored: false } } }],
      // a future Model version that applies them.
      [2, { playerId: 2, factors: { weather: { available: true, scored: true }, gameEnvironment: { available: true, scored: true } } }],
      [3, { playerId: 3, factors: {} }],
    ]),
  });
  assert.equal(result.weatherAppliedFor(1), false);
  assert.equal(result.marketAppliedFor(1), false);
  assert.equal(result.weatherAppliedFor(2), true);
  assert.equal(result.marketAppliedFor(2), true);
  assert.equal(result.weatherAppliedFor(3), false);
  assert.equal(result.marketAppliedFor(999), false, 'no entry for the player at all');
});

// ---------------------------------------------------------------------------
// free_baseline_v3.2+depth (#1924): a rank-1 player shrinks toward the
// starter baseline of his group instead of the all-players one.
// ---------------------------------------------------------------------------

const DEPTH_CHALLENGER = model.constantsForVersion('free_baseline_v3.2+depth');
const depthScan = [
  { player_id: 10, week: 1, position: 'WR', defense: 'NE', stats: { receivingYards: 100, gameTeam: 'BUF' } },
  { player_id: 11, week: 1, position: 'WR', defense: 'NE', stats: { receivingYards: 20, gameTeam: 'BUF' } },
];
const depthRows = [
  { player_id: 1, rank: 1 }, { player_id: 2, rank: 2 }, { player_id: 10, rank: 1 }, { player_id: 11, rank: 3 },
];
const depthRun = (t, constants, extra = {}) => {
  mockPool(t, {
    players: [player(1, 'WR'), player(2, 'WR')], leagueScan: depthScan, depthChartRows: depthRows,
    targetSchedule: [{ team_key: 'BUF', opponent_key: 'NE', kickoff_at: '2026-10-04T17:00:00Z' }],
    ...extra,
  });
  return projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1, 2],
    hashValue: 'h', weatherService: false, modelConstants: constants,
  });
};

test('depth Challenger: a rank-1 player with no history projects at the starter baseline, rank 2 at the position baseline', async (t) => {
  const { projections } = await depthRun(t, DEPTH_CHALLENGER);
  const flat = await depthRun(t, model.MODEL_CONSTANTS_V3_2);
  assert.ok(projections.get(1).mean > flat.projections.get(1).mean, 'rank 1 is lifted');
  assert.equal(projections.get(2).mean, flat.projections.get(2).mean, 'rank 2 stays on the position baseline');
  assert.equal(projections.get(1).factors.dataQuality.depthChartRank, 1);
  assert.equal(projections.get(2).factors.dataQuality.depthChartRank, 2);
});

test('v3.1 and v3.2 are byte-identical with or without a depth map, and issue no depth query', async (t) => {
  for (const constants of [model.MODEL_CONSTANTS, model.MODEL_CONSTANTS_V3_2]) {
    const seen = [];
    const withDepth = await depthRun(t, constants, { onQuery: (text) => text.includes('player_depth_chart') && seen.push(text) });
    const without = await depthRun(t, constants, { depthChartRows: [] });
    assert.deepEqual(seen, []);
    assert.equal(JSON.stringify([...withDepth.projections]), JSON.stringify([...without.projections]));
    assert.equal('depthChartRank' in withDepth.projections.get(1).factors.dataQuality, false);
  }
});

test('depth Challenger: one read, as of the week earliest kickoff, exposed as depthRankByPlayer and starterBaselinePerGame', async (t) => {
  const reads = [];
  mockPool(t, {
    players: [player(1, 'WR')], leagueScan: depthScan, depthChartRows: depthRows,
    targetSchedule: [
      { team_key: 'BUF', opponent_key: 'NE', kickoff_at: '2026-10-04T17:00:00Z' },
      { team_key: 'KC', opponent_key: 'LV', kickoff_at: '2026-10-04T20:25:00Z' },
    ],
    onQuery: (text, params) => text.includes('player_depth_chart') && reads.push(params),
  });
  const bundle = await features.loadFeatureBundle({
    season: SEASON, week: 5, playerIds: [1], rules: SCORING_RULES, constants: DEPTH_CHALLENGER,
  });
  assert.equal(reads.length, 1);
  assert.equal(String(reads[0][0]), '2026-10-04');
  assert.equal(bundle.depthRankByPlayer.get(2), 2);
  assert.equal(bundle.leagueContext.get('WR').starterBaselinePerGame, 10);

  mockPool(t, { players: [player(1, 'WR')], leagueScan: depthScan });
  const v32 = await features.loadFeatureBundle({
    season: SEASON, week: 5, playerIds: [1], rules: SCORING_RULES, constants: model.MODEL_CONSTANTS_V3_2,
  });
  assert.equal(v32.depthRankByPlayer, undefined);
  assert.equal('starterBaselinePerGame' in v32.leagueContext.get('WR'), false);
});

test('depth Challenger: the capture cutoff bounds the read when it is earlier than the earliest kickoff (#1924)', async (t) => {
  const reads = [];
  mockPool(t, {
    players: [player(1, 'WR')], leagueScan: depthScan, depthChartRows: depthRows,
    targetSchedule: [{ team_key: 'BUF', opponent_key: 'NE', kickoff_at: '2026-10-04T17:00:00Z' }],
    onQuery: (text, params) => text.includes('player_depth_chart') && reads.push(params),
  });
  await features.loadFeatureBundle({
    season: SEASON, week: 5, playerIds: [1], rules: SCORING_RULES, constants: DEPTH_CHALLENGER,
    oddsObservedAtOrBefore: new Date('2026-09-29T23:00:00Z'),
  });
  assert.equal(String(reads[0][0]), '2026-09-29');
});

test('depth Challenger: generateProjections bounds the read at the capture cutoff day, strictly before it, within 7 days (#1924)', async (t) => {
  const reads = [];
  mockPool(t, {
    players: [player(1, 'WR')], leagueScan: depthScan, depthChartRows: depthRows,
    targetSchedule: [{ team_key: 'BUF', opponent_key: 'NE', kickoff_at: '2026-10-04T17:00:00Z' }],
    onQuery: (text, params) => text.includes('player_depth_chart') && reads.push({ text, params }),
  });
  await projection.generateProjections({
    season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1], hashValue: 'h',
    weatherService: false, modelConstants: DEPTH_CHALLENGER,
    oddsObservedAtOrBefore: new Date('2026-10-02T00:15:00Z'),
  });
  assert.equal(reads.length, 1);
  assert.equal(String(reads[0].params[0]), '2026-10-02');
  assert.ok(reads[0].text.includes('"captured_date" <'), 'strictly before the as-of day');
  assert.ok(!reads[0].text.includes('<='), 'never on the as-of day');
  // The mock routes on SQL text only, so the 7-day window is asserted on the clause.
  assert.ok(reads[0].text.includes('"captured_date" >= $1::date - 7'), 'a capture older than 7 days is outside the window');
});

test('depth Challenger: no kickoff and no capture cutoff means no depth read', async (t) => {
  const reads = [];
  mockPool(t, {
    players: [player(1, 'WR')], leagueScan: depthScan, depthChartRows: depthRows,
    onQuery: (text) => text.includes('player_depth_chart') && reads.push(text),
  });
  const bundle = await features.loadFeatureBundle({
    season: SEASON, week: 5, playerIds: [1], rules: SCORING_RULES, constants: DEPTH_CHALLENGER,
  });
  assert.deepEqual(reads, []);
  assert.equal(bundle.depthRankByPlayer.size, 0);
});

// ADR 0057: the Backup quarterback verdict. The predicate is pure; the read
// loads the QB depth charts once per call and attaches the Set to the result.
const CHART_NOW = new Date('2026-10-03T15:00:00Z');
const chartRow = (player_id, rank, over = {}) => ({
  player_id, rank, team_code: 'CHI', captured_date: '2026-10-03', nfl_team: 'CHI', injury_status: null, ...over,
});
const backups = (rows, now = CHART_NOW) => [...projection.backupQuarterbackIds(rows, now)].sort((a, b) => a - b);

test('backupQuarterbackIds: a QB behind an available teammate is a Backup; the starter is not', () => {
  assert.deepEqual(backups([chartRow(1, 1), chartRow(2, 2), chartRow(3, 3)]), [2, 3]);
});

test('backupQuarterbackIds: behind a Questionable or Doubtful QB still counts as behind; behind an Out or IR QB only does not', () => {
  assert.deepEqual(backups([chartRow(1, 1, { injury_status: 'Q' }), chartRow(2, 2)]), [2]);
  assert.deepEqual(backups([chartRow(1, 1, { injury_status: 'D' }), chartRow(2, 2)]), [2]);
  assert.deepEqual(backups([chartRow(1, 1, { injury_status: 'O' }), chartRow(2, 2)]), []);
  assert.deepEqual(backups([chartRow(1, 1, { injury_status: 'IR' }), chartRow(2, 2)]), []);
  // An Out QB1 does not shield QB3 from an available QB2.
  assert.deepEqual(backups([chartRow(1, 1, { injury_status: 'O' }), chartRow(2, 2), chartRow(3, 3)]), [3]);
});

test('backupQuarterbackIds: a teammate now on another NFL team is not ahead', () => {
  assert.deepEqual(backups([chartRow(1, 1, { nfl_team: 'DET' }), chartRow(2, 2)]), []);
  assert.deepEqual(backups([chartRow(1, 1, { nfl_team: null }), chartRow(2, 2)]), []);
});

test('backupQuarterbackIds: only each team\'s newest chart counts, and a chart older than 48 hours counts for nothing', () => {
  // Yesterday's chart had 2 behind 1; today's has 2 on top: not a Backup.
  assert.deepEqual(backups([
    chartRow(1, 1, { captured_date: '2026-10-02' }), chartRow(2, 2, { captured_date: '2026-10-02' }),
    chartRow(2, 1), chartRow(1, 2),
  ]), [1]);
  // Both charts below are older than 48 hours of now.
  assert.deepEqual(backups([chartRow(1, 1, { captured_date: '2026-09-30' }), chartRow(2, 2, { captured_date: '2026-09-30' })]), []);
  // The 48 hour edge: a chart captured exactly 48 hours before now still counts.
  const edge = new Date('2026-10-05T00:00:00Z');
  assert.deepEqual(backups([chartRow(1, 1), chartRow(2, 2)], edge), [2]);
  assert.deepEqual(backups([chartRow(1, 1), chartRow(2, 2)], new Date(edge.getTime() + 1)), []);
  // Another team's stale chart does not hide a fresh one, and vice versa.
  assert.deepEqual(backups([
    chartRow(1, 1, { team_code: 'DET', nfl_team: 'DET', captured_date: '2026-09-28' }),
    chartRow(2, 2, { team_code: 'DET', nfl_team: 'DET', captured_date: '2026-09-28' }),
    chartRow(3, 1, { team_code: 'KC', nfl_team: 'KC' }), chartRow(4, 2, { team_code: 'KC', nfl_team: 'KC' }),
  ]), [4]);
});

test('backupQuarterbackIds: a missing chart, a player absent from it, an unranked row and a lone QB are not Backups', () => {
  assert.deepEqual(backups([]), []);
  assert.deepEqual(backups([chartRow(1, 1)]), []);
  assert.deepEqual(backups([chartRow(1, 1), chartRow(2, null)]), []);
  assert.equal(projection.backupQuarterbackIds([chartRow(1, 1), chartRow(2, 2)], CHART_NOW).has(99), false);
  // Equal ranks are not "behind".
  assert.deepEqual(backups([chartRow(1, 1), chartRow(2, 1)]), []);
});

test('toWeeklyProjectionResult: startVerdictFor reads run.backupIds, and has no backup verdict without it', () => {
  const entry = { mean: 20, median: 20, factors: { availability: { available: true, status: null, reason: null } } };
  const projections = new Map([[1, entry], [2, entry]]);
  const result = projection.toWeeklyProjectionResult({ projections, backupIds: new Set([2]) });
  assert.equal(result.startVerdictFor(1).reason, null);
  assert.equal(result.startVerdictFor(2).reason, 'backup');
  assert.equal(result.startVerdictFor(999).reason, null);
  assert.equal(projection.toWeeklyProjectionResult({ projections }).startVerdictFor(2).reason, null);
});

test('toWeeklyProjectionResult: startVerdictFor returns the backup verdict, over Position-baseline, keeping the number', () => {
  const evidenced = (availability) => ({ mean: 20.25, median: 20.25, factors: { availability, dataQuality: { reasons: ['small sample'] } } });
  const baseline = { mean: 15, median: 15, factors: { availability: { available: true, status: null, reason: null }, dataQuality: { reasons: ['position baseline'] } } };
  const result = projection.toWeeklyProjectionResult({
    projections: new Map([
      [1, evidenced({ available: true, status: null, reason: null })],
      [2, evidenced({ available: true, status: 'D', reason: 'doubtful' })],
      [3, evidenced({ available: false, status: 'O', reason: 'out' })],
      [4, baseline],
      [5, evidenced({ available: true, status: null, reason: null })],
    ]),
    backupIds: new Set([1, 2, 3, 4]),
  });
  assert.deepEqual(result.startVerdictFor(1), { outcome: 'not_recommended', reason: 'backup', numberTrusted: false });
  assert.equal(result.startVerdictFor(2).reason, 'backup', 'backup wins over a stored Doubtful');
  assert.equal(result.startVerdictFor(3).reason, 'out', 'a stored Unavailable verdict wins over backup');
  assert.equal(result.startVerdictFor(3).outcome, 'unavailable');
  assert.equal(result.startVerdictFor(4).reason, 'backup', 'backup wins over Position-baseline (ADR 0057, amended 2026-10-07)');
  assert.equal(result.startVerdictFor(5).reason, null, 'not in backupIds: no backup verdict from the read');
  assert.equal(result.pointsFor(1), 20.25, 'his number stays');
});

test('getWeeklyProjections attaches backupIds from ONE QB depth chart query, on a cold run and on a cache hit', async (t) => {
  const reads = [];
  const chart = [chartRow(1, 1), chartRow(2, 2)];
  mockPool(t, {
    players: [player(1, 'QB', { nfl_team: 'CHI' }), player(2, 'QB', { nfl_team: 'CHI' })],
    weeklyStats: [weeklyRow(1, 1, { passingYards: 250 }), weeklyRow(2, 1, { passingYards: 250 })],
    depthChartRows: chart,
    onQuery: (text, params) => text.includes('FROM "player_depth_chart"') && reads.push({ text, params }),
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1, 2], now: CHART_NOW });
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0].params, [[1, 2], '2026-10-03']);
  assert.notEqual(result.startVerdictFor(1).reason, 'backup');
  assert.equal(result.startVerdictFor(2).reason, 'backup');

  // Every requested player cached: the same one read, the same verdict.
  reads.length = 0;
  mockPool(t, {
    players: [], runRow: runRowAt(), cachedRows: [cachedRowFor(1), cachedRowFor(2)],
    depthChartRows: chart,
    onQuery: (text, params) => text.includes('FROM "player_depth_chart"') && reads.push({ text, params }),
  });
  const cached = await run({ season: SEASON, week: 5, league: league(), playerIds: [1, 2], now: CHART_NOW });
  assert.equal(reads.length, 1);
  assert.equal(cached.startVerdictFor(2).reason, 'backup');
  assert.notEqual(cached.startVerdictFor(1).reason, 'backup');
});

test('getWeeklyProjectionsForWeeks loads the QB depth chart once for every week, and attaches it to each', async (t) => {
  const reads = [];
  mockPool(t, {
    players: [player(1, 'QB', { nfl_team: 'CHI' }), player(2, 'QB', { nfl_team: 'CHI' })],
    weeklyStats: [weeklyRow(1, 1, { passingYards: 250 }), weeklyRow(2, 1, { passingYards: 250 })],
    depthChartRows: [chartRow(1, 1), chartRow(2, 2)],
    onQuery: (text) => text.includes('FROM "player_depth_chart"') && reads.push(text),
  });
  const runs = await projection.getWeeklyProjectionsForWeeks({
    season: SEASON, weeks: [5, 6], league: league(), playerIds: [1, 2], weatherService: false, now: CHART_NOW,
  });
  assert.equal(reads.length, 1);
  for (const week of [5, 6]) {
    assert.equal(runs.get(week).startVerdictFor(2).reason, 'backup', `week ${week}`);
    assert.notEqual(runs.get(week).startVerdictFor(1).reason, 'backup', `week ${week}`);
  }
});

test('no stored projection row changes: a Backup quarterback\'s generated row carries no backup marker', async (t) => {
  mockPool(t, {
    players: [player(1, 'QB', { nfl_team: 'CHI' }), player(2, 'QB', { nfl_team: 'CHI' })],
    weeklyStats: [weeklyRow(2, 1, { passingYards: 250 })],
    depthChartRows: [chartRow(1, 1), chartRow(2, 2)],
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [2], now: CHART_NOW });
  assert.equal(result.startVerdictFor(2).reason, 'backup');
  assert.notEqual(result.projections.get(2).factors.availability.reason, 'backup');
  assert.equal(JSON.stringify(result.projections.get(2)).includes('backup'), false);
});

test('backupQuarterbackIds: Washington folds across ESPN WAS and Tank01 WSH, on either side', () => {
  const wsh = (id, rank, over = {}) => chartRow(id, rank, { team_code: 'WAS', nfl_team: 'WSH', ...over });
  assert.deepEqual(backups([wsh(1, 1), wsh(2, 2)]), [2]);
  assert.deepEqual(backups([chartRow(1, 1, { team_code: 'WSH', nfl_team: 'WAS' }), chartRow(2, 2, { team_code: 'WSH', nfl_team: 'WAS' })]), [2]);
  // A WSH chart row and a WAS chart row are one team's chart.
  assert.deepEqual(backups([wsh(1, 1), chartRow(2, 2, { team_code: 'WSH', nfl_team: 'WSH' })]), [2]);
  // An Out starter is still not ahead after the fold.
  assert.deepEqual(backups([wsh(1, 1, { injury_status: 'O' }), wsh(2, 2)]), []);
  // A blank team_code never matches a blank nfl_team.
  assert.deepEqual(backups([chartRow(1, 1, { team_code: null, nfl_team: null }), chartRow(2, 2, { team_code: null, nfl_team: null })]), []);
});

test('backupQuarterbackIds: freshness ages the chart text date from UTC midnight, whatever the server timezone', () => {
  const original = process.env.TZ;
  try {
    for (const tz of ['Pacific/Auckland', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      const rows = [chartRow(1, 1, { captured_date: '2026-10-03' }), chartRow(2, 2, { captured_date: '2026-10-03' })];
      assert.deepEqual(backups(rows, new Date('2026-10-05T00:00:00Z')), [2], `${tz}: 48h to the millisecond still counts`);
      assert.deepEqual(backups(rows, new Date('2026-10-05T00:00:00.001Z')), [], `${tz}: one millisecond past 48h does not`);
    }
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
});

test('the QB depth chart read casts captured_date to text, and only reads QBs on QB charts', async (t) => {
  const reads = [];
  mockPool(t, {
    players: [player(1, 'QB', { nfl_team: 'CHI' })],
    weeklyStats: [weeklyRow(1, 1, { passingYards: 250 })],
    onQuery: (text) => text.includes('FROM "player_depth_chart"') && reads.push(text),
  });
  await run({ season: SEASON, week: 5, league: league(), playerIds: [1], now: CHART_NOW });
  assert.equal(reads.length, 1);
  assert.ok(reads[0].includes('"dc"."captured_date"::text'), 'the date arrives as text, not a timezone-dependent Date');
  assert.ok(reads[0].includes(`"p"."position" = 'QB'`), 'ADR 0057 rule 4: QB only');
});

test('a failed QB depth chart read degrades to nobody being a Backup, logging it, with no SAVEPOINT on the pool', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const calls = mockPool(t, {
    players: [player(1, 'QB', { nfl_team: 'CHI' })],
    weeklyStats: [weeklyRow(1, 1, { passingYards: 250 })],
    onQuery: (text) => {
      if (text.includes('FROM "player_depth_chart"')) throw new Error('depth chart table unavailable');
    },
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], now: CHART_NOW });
  assert.notEqual(result.startVerdictFor(1).reason, 'backup');
  assert.equal(result.projections.get(1).factors.availability.available, true, 'the projection still serves');
  assert.ok(logged.mock.calls.some((c) => require('node:util').format(...c.arguments).includes('QB depth chart read failed')));
  assert.equal(calls.some((call) => call.text.includes('SAVEPOINT')), false);
});

test('a failed QB depth chart read on a transaction client rolls back to its savepoint, so later statements still run', async (t) => {
  t.mock.method(console, 'error', () => {});
  const failing = { depth: true };
  const client = txAbortClient(t, {
    players: [player(1, 'QB', { nfl_team: 'CHI' })],
    weeklyStats: [weeklyRow(1, 1, { passingYards: 250 })],
    onQuery: (text) => {
      if (failing.depth && text.includes('FROM "player_depth_chart"')) throw new Error('depth chart table unavailable');
    },
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], now: CHART_NOW, client });
  assert.notEqual(result.startVerdictFor(1).reason, 'backup');
  assert.ok(client.statements.includes('SAVEPOINT backup_chart'));
  assert.ok(client.statements.includes('ROLLBACK TO SAVEPOINT backup_chart'));
  assert.equal(result.projections.has(1), true, 'the run completed on the same client');
});

// Start verdict (spec #2042): the single-week reader loads this week's Practice
// participation, so the result holds every fact the verdict reads.
const SUNDAY_KICKOFF = new Date('2026-10-11T17:00:00Z');
const practiceRow = (player_id, observed_at) => ({
  player_id, practice_status: 'Did Not Participate In Practice', practice_primary_injury: 'Hamstring',
  report_primary_injury: 'Hamstring', observed_at: new Date(observed_at),
});
const questionableRow = (id) => ({
  ...cachedRowFor(id), active_probability: null,
  factors: { availability: { available: true, status: 'Q', reason: 'questionable', autoRecommend: true } },
});

test('getWeeklyProjections: a Questionable player with no practice all week reads startVerdictFor no_practice, on a cache hit', async (t) => {
  const calls = mockPool(t, {
    players: [], runRow: runRowAt(), cachedRows: [questionableRow(1), questionableRow(2)],
    practiceRows: [practiceRow(1, '2026-10-07T22:00:00Z'), practiceRow(1, '2026-10-08T22:00:00Z')],
    kickoffRows: [{ player_id: 1, kickoff_at: SUNDAY_KICKOFF }, { player_id: 2, kickoff_at: SUNDAY_KICKOFF }],
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1, 2], now: CHART_NOW });
  assert.deepEqual(result.startVerdictFor(1), { outcome: 'not_recommended', reason: 'no_practice', numberTrusted: true });
  assert.deepEqual(result.startVerdictFor(2), { outcome: 'recommendable', reason: 'questionable', numberTrusted: true }, 'no observation at all');
  assert.equal(readsOf(calls, 'FROM "player_practice_observations"'), 1, 'one batched read');
  assert.equal(readsOf(calls, 'MIN("g"."kickoff_at")'), 1, 'one kickoff read');
});

test('getWeeklyProjections: with no observations the verdict reads no kickoff, and a cold run attaches the same facts', async (t) => {
  const calls = mockPool(t, {
    players: [player(1, 'RB', { injury_status: 'Q' })],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 70 })],
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], now: CHART_NOW });
  assert.equal(result.startVerdictFor(1).reason, 'questionable');
  assert.equal(readsOf(calls, 'MIN("g"."kickoff_at")'), 0);

  mockPool(t, {
    players: [player(1, 'RB', { injury_status: 'Q' })],
    weeklyStats: [weeklyRow(1, 1, { rushingYards: 70 })],
    practiceRows: [practiceRow(1, '2026-10-07T22:00:00Z')],
    kickoffRows: [{ player_id: 1, kickoff_at: SUNDAY_KICKOFF }],
  });
  const cold = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], now: CHART_NOW });
  assert.equal(cold.startVerdictFor(1).reason, 'no_practice');
});

test('getWeeklyProjections: a failed Practice participation read degrades to plain Questionable, logging it', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  mockPool(t, {
    players: [], runRow: runRowAt(), cachedRows: [questionableRow(1)],
    onQuery: (text) => {
      if (text.includes('FROM "player_practice_observations"')) throw new Error('practice table unavailable');
    },
  });
  const result = await run({ season: SEASON, week: 5, league: league(), playerIds: [1], now: CHART_NOW });
  assert.equal(result.startVerdictFor(1).reason, 'questionable');
  assert.ok(logged.mock.calls.some((c) => require('node:util').format(...c.arguments).includes('Practice participation read failed')));
});

test('toWeeklyProjectionResult: startVerdictFor takes a stored Unavailable verdict as stored, then Backup over Position-baseline', () => {
  const stored = (availability, reasons = []) => ({ mean: 12, median: 12, factors: { availability, dataQuality: { reasons } } });
  const result = projection.toWeeklyProjectionResult({
    projections: new Map([
      [1, stored({ available: false, status: 'O', reason: 'out' })],
      [2, stored({ available: true, status: null, reason: null }, ['position baseline'])],
      [3, stored({ available: true, status: 'D', reason: 'doubtful' })],
    ]),
    backupIds: new Set([1, 2, 3]),
  });
  assert.deepEqual(result.startVerdictFor(1), { outcome: 'unavailable', reason: 'out', numberTrusted: true });
  assert.deepEqual(result.startVerdictFor(2), { outcome: 'not_recommended', reason: 'backup', numberTrusted: false });
  assert.deepEqual(result.startVerdictFor(3), { outcome: 'not_recommended', reason: 'backup', numberTrusted: false });
  assert.deepEqual(result.startVerdictFor(999), { outcome: 'recommendable', reason: null, numberTrusted: true }, 'no entry: basic facts only');
});

test('getStoredProjectionsForWeeks (#2490): holds only the stored player, issues no INSERT or UPDATE', async () => {
  const fake = createFakePool([
    [/FROM "projection_runs"/, () => ({ rows: [{ id: 9, week: 3 }] })],
    [/FROM "player_week_projections"/, () => ({
      rows: [{ run_id: 9, player_id: 1, mean: '7.5', median: '7', factors: { opponent: { rank: 2, of: 32 } } }],
    })],
  ]);
  const out = await projection.getStoredProjectionsForWeeks({
    season: 2026, weeks: [3, 4], league: projection.PUBLIC, playerIds: [1, 2], client: fake,
  });
  assert.deepEqual([...out.keys()], [3]);
  assert.deepEqual([...out.get(3).keys()], [1]);
  assert.equal(out.get(3).get(1).mean, 7.5);
  assert.equal(fake.calls.some((c) => /^\s*(INSERT|UPDATE)/i.test(c.text)), false);
});

// #2805: a count-only kicker rollup (no fieldGoalDistances) carries its field
// goals only in the stored fantasy_points, the same total the Player card reads.
test('priorSeasonPerGame prices a count-only kicker rollup at its stored season total (#2805)', () => {
  const rows = [{ season: 2025, games_played: 17, stats: { fieldGoal: 41, extraPoint: 48 }, fantasy_points: '171.00' }];
  assert.equal(projection.priorSeasonPerGame(rows, SCORING_RULES, SEASON), 171 / 17);
});

test('priorSeasonPerGame still re-scores a kicker rollup that carries fieldGoalDistances (#2805 control)', () => {
  const rows = [{ season: 2025, games_played: 17, stats: { fieldGoalDistances: [45, 30], fieldGoal: 2, extraPoint: 2 }, fantasy_points: '999.00' }];
  assert.equal(projection.priorSeasonPerGame(rows, SCORING_RULES, SEASON), 9 / 17);
});

// ---------------------------------------------------------------------------
// #1441 (v3.2): the Appearance rate reaches the projection row. BUF played
// weeks 1-4 and player 1 appeared in week 2 only; week 5 is the target.
// ---------------------------------------------------------------------------

const appearanceFixture = (t, {
  capturedOut = [], onQuery = null,
  weeklyStats = [weeklyRow(1, 2, { receivingYards: 50, receptions: 4, gameTeam: 'BUF' })],
  priorSchedule = [1, 2, 3, 4].map((week) => ({ season: SEASON, week, team_key: 'BUF', opponent_key: 'NE', home_away: 'home', neutral_site: false })),
} = {}) => mockPool(t, {
  players: [player(1, 'WR')],
  weeklyStats,
  targetSchedule: [{ team_key: 'BUF', opponent_key: 'NE', nfl_team: 'BUF', opponent: 'NE', kickoff_at: '2026-10-04T17:00:00Z', game_key: 'k5', home_away: 'home', roof: 'outdoors', latitude: null, longitude: null }],
  priorSchedule,
  capturedOut,
  onQuery,
});

const generateWeek5 = (constants) => projection.generateProjections({
  season: SEASON, week: 5, rules: SCORING_RULES, playerIds: [1],
  hashValue: 'h', weatherService: false, modelConstants: constants,
});

test('v3.2: the Appearance rate is 1 of the last four team games and reaches activeProbability (#1441)', async (t) => {
  appearanceFixture(t);
  const row = (await generateWeek5(model.MODEL_CONSTANTS_V3_2)).projections.get(1);
  assert.equal(row.factors.availability.appearanceRate, 0.25);
  assert.equal(row.activeProbability, 0.25);
});

test('v3.2: a week a holdout capture recorded him out leaves the window, so the rate is 1/3 (#1441)', async (t) => {
  appearanceFixture(t, { capturedOut: [{ player_id: 1, week: 3 }] });
  const row = (await generateWeek5(model.MODEL_CONSTANTS_V3_2)).projections.get(1);
  assert.equal(row.factors.availability.appearanceRate, 1 / 3);
  assert.equal(row.activeProbability, 1 / 3);
});

test('v3.1: the holdout ledger is never read and no rate is stored (#1441)', async (t) => {
  const queries = [];
  appearanceFixture(t, { capturedOut: [{ player_id: 1, week: 3 }], onQuery: (text) => queries.push(text) });
  const row = (await generateWeek5(model.MODEL_CONSTANTS)).projections.get(1);
  assert.equal(queries.some((text) => text.includes('"projection_snapshot_players"')), false);
  assert.equal('appearanceRate' in row.factors.availability, false);
});

test('v3.2: the ledger read counts only on-time captures that read him Unavailable (#1441)', async (t) => {
  const queries = [];
  appearanceFixture(t, { capturedOut: [{ player_id: 1, week: 3 }], onQuery: (text) => queries.push(text) });
  await generateWeek5(model.MODEL_CONSTANTS_V3_2);
  const ledger = queries.find((text) => text.includes('"projection_snapshot_players"'));
  assert.ok(ledger, 'the ledger query is issued under v3.2');
  assert.ok(ledger.includes('"sp"."factors"->\'availability\'->>\'available\' = \'false\''), 'an Unavailable verdict is required');
  assert.ok(ledger.includes('"s"."is_late" = false'), 'an on-time capture is required');
});

test('v3.2: a prior-season Appearance in a window week number is not an Appearance this season (#1441)', async (t) => {
  appearanceFixture(t, { weeklyStats: [weeklyRow(1, 3, { receivingYards: 50, gameTeam: 'BUF' }, 2025)] });
  const row = (await generateWeek5(model.MODEL_CONSTANTS_V3_2)).projections.get(1);
  assert.equal(row.factors.availability.appearanceRate, 0);
});

test('v3.2: prior-season schedule weeks for his team do not enter the window (#1441)', async (t) => {
  const priorWeeks2025 = [14, 15, 16, 17].map((week) => ({ season: 2025, week, team_key: 'BUF', opponent_key: 'NE', home_away: 'home', neutral_site: false }));
  const current = [1, 2, 3, 4].map((week) => ({ season: SEASON, week, team_key: 'BUF', opponent_key: 'NE', home_away: 'home', neutral_site: false }));
  appearanceFixture(t, { priorSchedule: [...priorWeeks2025, ...current] });
  const row = (await generateWeek5(model.MODEL_CONSTANTS_V3_2)).projections.get(1);
  assert.equal(row.factors.availability.appearanceRate, 0.25);
});

test('v3.2: an Appearance in a window week counts whichever team the row names (#1441)', async (t) => {
  appearanceFixture(t, { weeklyStats: [weeklyRow(1, 3, { receivingYards: 50, gameTeam: 'KC' })] });
  const row = (await generateWeek5(model.MODEL_CONSTANTS_V3_2)).projections.get(1);
  assert.equal(row.factors.availability.appearanceRate, 0.25);
});

test('v3.2 reconcile: the UPDATE keeps a stored rate and sends the takes-rate flag per player (#1441)', async (t) => {
  let updateCall = null;
  mockReconcilePool(t, {
    players: [
      { id: 1, injury_status: null, nfl_team: 'BUF', nfl_roster_status: null },
      { id: 2, injury_status: 'Q', nfl_team: 'BUF', nfl_roster_status: null },
      { id: 3, injury_status: 'D', nfl_team: 'BUF', nfl_roster_status: null },
      { id: 4, injury_status: 'O', nfl_team: 'BUF', nfl_roster_status: null },
    ],
    updateHandler: (text, params) => { updateCall = { text, params }; return { rowCount: 4 }; },
  });

  await projection.reconcileAvailability({
    season: 2026, fromWeek: 5, playerIds: [1, 2, 3, 4], client: pool, modelVersion: 'free_baseline_v3.2',
    now: new Date('2026-09-29T00:00:00Z'),
  });

  assert.ok(updateCall, 'one UPDATE issued');
  assert.match(updateCall.text, /'availability', v\."availability" \|\| CASE WHEN jsonb_typeof\(p\."factors"->'availability'->'appearanceRate'\) = 'number'/);
  assert.match(updateCall.text, /"active_probability" = CASE WHEN v\."takes_rate" AND jsonb_typeof\(p\."factors"->'availability'->'appearanceRate'\) = 'number' THEN/);
  assert.match(updateCall.text, /CASE WHEN jsonb_typeof\(p\."factors"->'availability'\) = 'object' THEN \(p\."factors"->'availability'\) - 'appearanceRate' ELSE p\."factors"->'availability' END IS DISTINCT FROM v\."availability"/);
  assert.deepEqual(updateCall.params[7], [true, true, false, false], 'undesignated and Questionable take the rate; Doubtful and Out do not');
  assert.equal(updateCall.params[5], 'free_baseline_v3.2');
});

test('v3.2 reconcile: the bye-aware pass also keeps the stored rate and sends the takes-rate flag (#1441)', async (t) => {
  let byeCall = null;
  mockReconcilePool(t, {
    players: [{ id: 5, injury_status: null, nfl_team: 'KC', nfl_roster_status: null }],
    updateHandler: () => ({ rowCount: 0 }),
    staleRows: [{ player_id: 5 }],
    scheduleRows: Array.from({ length: 17 }, (_, i) => ({ nfl_team: 'KC', week: i + (i >= 8 ? 2 : 1) })),
    byeUpdateHandler: (text, params) => { byeCall = { text, params }; return { rowCount: 1 }; },
  });

  await projection.reconcileAvailability({
    season: 2026, fromWeek: 5, playerIds: [5], client: pool, modelVersion: 'free_baseline_v3.2',
    now: new Date('2026-09-29T00:00:00Z'),
  });

  assert.ok(byeCall, 'the bye-aware UPDATE ran');
  assert.match(byeCall.text, /'availability', CASE WHEN r\."week" = v\."bye_week" THEN v\."bye_availability" ELSE v\."other_availability" END \|\| CASE WHEN/);
  assert.match(byeCall.text, /WHEN v\."other_takes_rate" AND jsonb_typeof\(p\."factors"->'availability'->'appearanceRate'\) = 'number' THEN/);
  assert.match(byeCall.text, /AND CASE WHEN jsonb_typeof\(p\."factors"->'availability'\) = 'object' THEN/);
  assert.deepEqual(byeCall.params[10], [true], 'an undesignated player takes the rate on every week but his bye');
});

// v3.1's reconcile SQL is frozen until the #1438 bump: these are the parent commit's statements, byte for byte.
test('v3.1 reconcile: the main and bye-aware UPDATEs are byte-identical to the parent commit (frozen until #1438)', async (t) => {
  const crypto = require('crypto');
  const calls = mockReconcilePool(t, {
    players: [
      { id: 1, injury_status: null, nfl_team: 'BUF', nfl_roster_status: null },
      { id: 2, injury_status: 'O', nfl_team: 'BUF', nfl_roster_status: null },
      { id: 5, injury_status: null, nfl_team: 'KC', nfl_roster_status: null },
    ],
    updateHandler: () => ({ rowCount: 2 }),
    staleRows: [{ player_id: 5 }],
    scheduleRows: Array.from({ length: 17 }, (_, i) => ({ nfl_team: 'KC', week: i + (i >= 8 ? 2 : 1) })),
    byeUpdateHandler: () => ({ rowCount: 1 }),
  });

  await projection.reconcileAvailability({
    season: 2026, fromWeek: 5, playerIds: [1, 2, 5], client: pool, now: new Date('2026-09-29T00:00:00Z'),
  });

  const updates = calls.filter((c) => c.text.startsWith('UPDATE "player_week_projections"'));
  assert.equal(updates.length, 2, 'the main UPDATE, then the bye-aware UPDATE');
  const [main, bye] = updates;
  const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
  assert.equal(sha256(main.raw), 'b1b30a3217c406706cfff72048d0fdc3d9ea39ab061b2dc36c62b405e9f966bf');
  assert.equal(sha256(bye.raw), '7f2233dbce28b5c60e9b4263c174e1e41398fa3c0f7863207eb3248cac03f7cb');
  assert.equal(main.params.length, 7);
  assert.equal(bye.params.length, 10);
  for (const update of updates) {
    assert.equal(update.raw.includes('takes_rate'), false);
    assert.equal(update.raw.includes('appearanceRate'), false);
  }
});

// ---------------------------------------------------------------------------
// #1442: the draft-market prior. A no-evidence player is priced from his ADP on
// last season's points-per-game curve. Fixtures are injected by season and
// format. The census stands in for the LEFT JOIN read: one row per player, with
// his prior-season row when he has one.
// ---------------------------------------------------------------------------

const adpFixture = (endDate, entries) => ({ meta: { end_date: endDate }, entries });
const PRIOR_FIXTURE = adpFixture('2025-09-01', [
  { nameKey: 'back one', position: 'RB', adp: 2 },
  { nameKey: 'back two', position: 'RB', adp: 6 },
  { nameKey: 'back three', position: 'RB', adp: 14 },
  { nameKey: 'back four', position: 'RB', adp: 30 },
  { nameKey: 'back five', position: 'RB', adp: 60 },
]);
// A census row for a player with last season's row.
const adpRow = (playerId, name, position, rushingYards) => ({
  player_id: playerId, name, position, season: SEASON - 1, games_played: 16, stats: { rushingYards }, fantasy_points: null,
});
// A census row for a player with no prior-season row.
const noSeasonRow = (playerId, name, position) => ({
  player_id: playerId, name, position, season: null, games_played: null, stats: null, fantasy_points: null,
});
const PRIOR_ROWS = [
  adpRow(10, 'Back One', 'RB', 1600), adpRow(11, 'Back Two', 'RB', 1300), adpRow(12, 'Back Three', 'RB', 1000),
  adpRow(13, 'Back Four', 'RB', 800), adpRow(14, 'Back Five', 'RB', 500),
];
const TARGET_ROW = noSeasonRow(1, 'Target Rookie', 'RB');
const targetFixture = (endDate, entries = [{ nameKey: 'target rookie', position: 'RB', adp: 24 }]) => adpFixture(endDate, entries);
// Week 2's first kickoff for BUF: a fixture ending by 2026-09-15 is closed before it.
const WEEK2_SCHEDULE = [{ team_key: 'BUF', opponent_key: 'NE', kickoff_at: '2026-09-17T17:00:00Z' }];
// The loader a run asks for each season; `calls` records every (year, format) it is asked for.
const fixtureLoader = (prior, target, calls = []) => (year, format) => {
  calls.push([year, format]);
  return year === SEASON - 1 ? prior : target;
};
const CENSUS_QUERY = 'LEFT JOIN "player_season_stats" "pss"';

const adpRun = (t, {
  prior = PRIOR_FIXTURE, target = targetFixture('2026-09-15'), census = [...PRIOR_ROWS, TARGET_ROW],
  players = [player(1, 'RB', { name: 'Target Rookie' })], leagueScan = [], rules = SCORING_RULES,
  calls = [], onQuery = null,
} = {}) => {
  mockPool(t, { players, targetSchedule: WEEK2_SCHEDULE, adpCensus: census, leagueScan, onQuery });
  return projection.generateProjections({
    season: SEASON, week: 2, rules, playerIds: players.map((p) => p.id), hashValue: 'h', weatherService: false,
    modelConstants: model.MODEL_CONSTANTS_V3_2, adpFixtureLoader: fixtureLoader(prior, target, calls),
  });
};

test('#1442 under v3.2 a no-history player listed in the target fixture takes the ADP prior, not the position baseline', async (t) => {
  const { projections } = await adpRun(t);
  const row = projections.get(1);
  assert.equal(typeof row.mean, 'number');
  assert.ok(row.confidenceReasons.includes('adp prior'));
  assert.equal(projection.isPositionBaselineEntry(row), false);
});

test('#1442 when the target window closes after the first kickoff, the player falls back to the position baseline', async (t) => {
  const leagueScan = [
    { player_id: 20, week: 1, position: 'RB', defense: 'NE', stats: { rushingYards: 80, gameTeam: 'BUF' } },
    { player_id: 21, week: 1, position: 'RB', defense: 'NE', stats: { rushingYards: 60, gameTeam: 'BUF' } },
  ];
  const { projections } = await adpRun(t, { target: targetFixture('2026-09-20'), leagueScan });
  const row = projections.get(1);
  assert.ok(row.confidenceReasons.includes('position baseline'));
  assert.ok(!row.confidenceReasons.includes('adp prior'));
  assert.equal(projection.isPositionBaselineEntry(row), true);
});

test('#1442 two namesakes at one position, both requested, take no ADP prior', async (t) => {
  const players = [player(1, 'RB', { name: 'Target Rookie' }), player(2, 'RB', { name: 'Target Rookie Jr.' })];
  const census = [...PRIOR_ROWS, TARGET_ROW, noSeasonRow(2, 'Target Rookie Jr.', 'RB')];
  const { projections } = await adpRun(t, { players, census });
  for (const id of [1, 2]) assert.ok(!projections.get(id).confidenceReasons.includes('adp prior'), `player ${id}`);
});

test('#1442 a namesake who is not requested still blocks the ADP prior: the census counts every player', async (t) => {
  const census = [...PRIOR_ROWS, TARGET_ROW, noSeasonRow(2, 'Target Rookie Jr.', 'RB')];
  const { projections } = await adpRun(t, { census });
  assert.ok(!projections.get(1).confidenceReasons.includes('adp prior'));
});

test('#1442 a drafted veteran with no prior-season row blocks his namesake\'s pair from the fit', async (t) => {
  // The namesake with a stats row is a 2600-yard outlier: if his pair entered the fit the curve would move.
  const withDupEntry = adpFixture('2025-09-01', [...PRIOR_FIXTURE.entries, { nameKey: 'dup name', position: 'RB', adp: 4 }]);
  const census = [...PRIOR_ROWS, TARGET_ROW, noSeasonRow(30, 'Dup Name', 'RB'), adpRow(31, 'Dup Name', 'RB', 2600)];
  const withDup = await adpRun(t, { prior: withDupEntry, census });
  t.mock.restoreAll();
  const without = await adpRun(t, { census });
  assert.ok(without.projections.get(1).confidenceReasons.includes('adp prior'), 'the curve must exist for the check to mean anything');
  assert.equal(withDup.projections.get(1).mean, without.projections.get(1).mean);
});

test('#1442 in a withheld week the census is never read; in a served week it is read once', async (t) => {
  const queries = [];
  const onQuery = (text) => { if (text.includes(CENSUS_QUERY)) queries.push(text); };
  await adpRun(t, { target: targetFixture('2026-09-20'), onQuery });
  assert.equal(queries.length, 0, 'the window closed after kickoff');
  t.mock.restoreAll();
  await adpRun(t, { onQuery });
  assert.equal(queries.length, 1, 'the window closed before kickoff');
});

test('#1442 the census read carries exactly last season as its parameter', async (t) => {
  const seen = [];
  await adpRun(t, { onQuery: (text, params) => { if (text.includes(CENSUS_QUERY)) seen.push(params); } });
  assert.deepEqual(seen, [[SEASON - 1]]);
});

test('#1442 the run asks the loader for the format its reception rate names, for last season and this one', async (t) => {
  for (const [reception, format] of [[0, 'standard'], [0.5, 'half-ppr'], [1, 'ppr'], [0.25, null]]) {
    const calls = [];
    const rules = { ...SCORING_RULES, receiving: { ...SCORING_RULES.receiving, reception } };
    await adpRun(t, { rules, calls });
    const expected = format ? [[SEASON - 1, format], [SEASON, format]] : [];
    assert.deepEqual(calls, expected, `reception ${reception}`);
    t.mock.restoreAll();
  }
});

const WR_ROWS = [
  adpRow(20, 'Wide One', 'WR', 1400), adpRow(21, 'Wide Two', 'WR', 1100), adpRow(22, 'Wide Three', 'WR', 900),
  adpRow(23, 'Wide Four', 'WR', 700), adpRow(24, 'Wide Five', 'WR', 400),
];
const WR_ENTRIES = [
  { nameKey: 'wide one', position: 'WR', adp: 3 }, { nameKey: 'wide two', position: 'WR', adp: 8 },
  { nameKey: 'wide three', position: 'WR', adp: 16 }, { nameKey: 'wide four', position: 'WR', adp: 35 },
  { nameKey: 'wide five', position: 'WR', adp: 70 },
];
const TWO_TARGETS = [{ nameKey: 'target rookie', position: 'RB', adp: 24 }, { nameKey: 'target wide', position: 'WR', adp: 30 }];
const TWO_PLAYERS = [player(1, 'RB', { name: 'Target Rookie' }), player(2, 'WR', { name: 'Target Wide' })];

test('#1442 two positions in one run each serve their own curve, and the WR curve never moves an RB', async (t) => {
  const both = await adpRun(t, {
    prior: adpFixture('2025-09-01', [...PRIOR_FIXTURE.entries, ...WR_ENTRIES]),
    target: targetFixture('2026-09-15', TWO_TARGETS),
    census: [...PRIOR_ROWS, ...WR_ROWS, TARGET_ROW, noSeasonRow(2, 'Target Wide', 'WR')],
    players: TWO_PLAYERS,
  });
  t.mock.restoreAll();
  const rbOnly = await adpRun(t, {
    target: targetFixture('2026-09-15', TWO_TARGETS),
    census: [...PRIOR_ROWS, TARGET_ROW, noSeasonRow(2, 'Target Wide', 'WR')],
    players: TWO_PLAYERS,
  });
  assert.ok(both.projections.get(1).confidenceReasons.includes('adp prior'));
  assert.ok(both.projections.get(2).confidenceReasons.includes('adp prior'));
  assert.equal(rbOnly.projections.get(1).mean, both.projections.get(1).mean, 'the RB mean does not depend on the WR curve');
  assert.ok(!rbOnly.projections.get(2).confidenceReasons.includes('adp prior'), 'the WR has no curve without its rows');
});

test('#1442 a position whose fit has fewer than 5 pairs falls back', async (t) => {
  const TE_ENTRIES = [
    { nameKey: 'tight one', position: 'TE', adp: 5 }, { nameKey: 'tight two', position: 'TE', adp: 12 },
    { nameKey: 'tight three', position: 'TE', adp: 25 }, { nameKey: 'tight four', position: 'TE', adp: 50 },
  ];
  const TE_ROWS = [
    adpRow(40, 'Tight One', 'TE', 900), adpRow(41, 'Tight Two', 'TE', 700),
    adpRow(42, 'Tight Three', 'TE', 500), adpRow(43, 'Tight Four', 'TE', 300),
  ];
  const { projections } = await adpRun(t, {
    prior: adpFixture('2025-09-01', [...PRIOR_FIXTURE.entries, ...TE_ENTRIES]),
    target: targetFixture('2026-09-15', [{ nameKey: 'target tight', position: 'TE', adp: 40 }]),
    census: [...PRIOR_ROWS, ...TE_ROWS, noSeasonRow(1, 'Target Tight', 'TE')],
    players: [player(1, 'TE', { name: 'Target Tight' })],
  });
  assert.ok(!projections.get(1).confidenceReasons.includes('adp prior'));
});

test('#1442 a player with no target-fixture entry falls back', async (t) => {
  const { projections } = await adpRun(t, { target: targetFixture('2026-09-15', []) });
  assert.ok(!projections.get(1).confidenceReasons.includes('adp prior'));
});

test('#1442 a namesake at another position does not join: the RB fit keeps only four pairs', async (t) => {
  const census = [adpRow(10, 'Back One', 'WR', 1600), ...PRIOR_ROWS.slice(1), TARGET_ROW];
  const { projections } = await adpRun(t, { census });
  assert.ok(!projections.get(1).confidenceReasons.includes('adp prior'));
});

test('#1442 a fixture key that appears twice is a missed join: the fit keeps only the other four', async (t) => {
  const prior = adpFixture('2025-09-01', [...PRIOR_FIXTURE.entries, { nameKey: 'back one', position: 'RB', adp: 2 }]);
  const { projections } = await adpRun(t, { prior });
  assert.ok(!projections.get(1).confidenceReasons.includes('adp prior'));
});

test('#1442 under v3.1 the census read and the fixture loader never run; under v3.2 both do', async (t) => {
  for (const [modelConstants, served] of [[model.MODEL_CONSTANTS, false], [model.MODEL_CONSTANTS_V3_2, true]]) {
    const queries = [];
    const calls = [];
    mockPool(t, {
      players: [player(1, 'RB', { name: 'Target Rookie' })],
      targetSchedule: WEEK2_SCHEDULE,
      adpCensus: [...PRIOR_ROWS, TARGET_ROW],
      onQuery: (text) => { if (text.includes(CENSUS_QUERY)) queries.push(text); },
    });
    const { projections } = await projection.generateProjections({
      season: SEASON, week: 2, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
      modelConstants, adpFixtureLoader: fixtureLoader(PRIOR_FIXTURE, targetFixture('2026-09-15'), calls),
    });
    assert.equal(queries.length, served ? 1 : 0, `${served ? 'v3.2' : 'v3.1'} census reads`);
    assert.equal(calls.length, served ? 2 : 0, `${served ? 'v3.2' : 'v3.1'} fixture loads`);
    assert.equal(projections.get(1).confidenceReasons.includes('adp prior'), served);
    t.mock.restoreAll();
  }
});

test('#1442 loadAdpFixture returns null for a season with no committed file', () => {
  assert.equal(features.loadAdpFixture(1999, 'standard'), null);
});

test('#1442 adpWindowClosedBefore reads the window end as 23:59:59 Eastern, in EST and in EDT', () => {
  // January is EST (UTC-5): the window closes at 04:59:59Z the next day.
  assert.equal(features.adpWindowClosedBefore('2026-01-10', '2026-01-11T04:30:00Z'), false);
  assert.equal(features.adpWindowClosedBefore('2026-01-10', '2026-01-11T05:00:00Z'), true);
  // September is EDT (UTC-4): the window closes at 03:59:59Z the next day.
  assert.equal(features.adpWindowClosedBefore('2026-09-15', '2026-09-16T03:30:00Z'), false);
  assert.equal(features.adpWindowClosedBefore('2026-09-15', '2026-09-16T04:00:00Z'), true);
  assert.equal(features.adpWindowClosedBefore('2026-09-15', null), false);
});

test('#1442 the committed 2026 fixtures first serve week 2 for standard and half-ppr, week 4 for ppr', () => {
  // captureNotAfter stands in for each week's first kickoff because the manifest carries no kickoff times.
  const { captureNotAfter } = require('../data/nfl-schedule-2026.json');
  for (const [format, firstServed] of [['standard', 2], ['half-ppr', 2], ['ppr', 4]]) {
    const { meta } = require(`../data/adp-2026-${format}.json`);
    const served = [];
    for (let week = 1; week <= 18; week += 1) {
      if (features.adpWindowClosedBefore(meta.end_date, captureNotAfter[String(week)])) served.push(week);
    }
    assert.equal(served[0], firstServed, format);
  }
});

// ---------------------------------------------------------------------------
// #1443: under a v3.2 `kicker` block the loader reads what each team scored off
// the opposing defenses, and a kicker is projected on his team's mean. A v3.1
// run issues no such read.
// ---------------------------------------------------------------------------

const KICKER_ON = { ...model.MODEL_CONSTANTS_V3_2, kicker: { w: 0.5, kickerPointsPerTeamPoint: 0.3 } };
const KICKER_TEAM_ONLY = { ...model.MODEL_CONSTANTS_V3_2, kicker: { w: 1, kickerPointsPerTeamPoint: 1 } };

/** Points by week for the kicker's team BUF, from week `startWeek` on. */
const teamWeeks = (points, startWeek = 1) =>
  points.map((p, i) => ({ week: startWeek + i, scoring_team: 'BUF', points: p, player_id: 9 }));

/** A kicker with five earlier weeks, projected for week 6 (BUF unless `players` says otherwise). */
async function kickerRun(t, {
  teamScoring = [], constants = KICKER_ON, onQuery = null,
  players = [player(1, 'K')], playerContextOverrideById = null,
} = {}) {
  mockPool(t, {
    players,
    weeklyStats: [1, 2, 3, 4, 5].map((week) => weeklyRow(1, week, { extraPoint: 2, fieldGoalDistances: [25] })),
    teamScoring,
    onQuery,
  });
  const generated = await projection.generateProjections({
    season: SEASON, week: 6, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
    modelConstants: constants, playerContextOverrideById,
  });
  return generated.projections.get(1);
}

const MIA_THREES = [1, 2, 3, 4, 5].map((week) => ({ week, scoring_team: 'MIA', points: 3, player_id: 9 }));

test('the kicker blend reads only the four most recent games of his own team (#1443)', async (t) => {
  const teamParams = [];
  const onQuery = (text, params) => { if (text.includes('AS "scoring_team"')) teamParams.push(params); };
  const scoring = [...teamWeeks([40, 20, 30, 10, 20]), ...MIA_THREES];
  const oldestHigh = await kickerRun(t, { teamScoring: scoring, onQuery });
  assert.deepEqual(teamParams, [[SEASON, 6]], 'the read is bound to exactly the season and the target week');
  t.mock.restoreAll();
  const oldestLow = await kickerRun(t, { teamScoring: [...teamWeeks([0, 20, 30, 10, 20]), ...MIA_THREES] });
  assert.equal(oldestHigh.mean, oldestLow.mean, 'week 1 is outside the four most recent');
  t.mock.restoreAll();
  const teamOnly = await kickerRun(t, { teamScoring: scoring, constants: KICKER_TEAM_ONLY });
  assert.equal(teamOnly.mean, 20, 'the mean of BUF weeks 2 to 5 alone; MIA never enters it');
});

test('a team with two earlier games uses both, and a non-numeric points row is skipped (#1443)', async (t) => {
  const projected = await kickerRun(t, {
    teamScoring: [...teamWeeks([20, 30]), { week: 3, scoring_team: 'BUF', points: 'n/a', player_id: 9 }],
    constants: KICKER_TEAM_ONLY,
  });
  assert.equal(projected.mean, 25);
});

test('a negative points figure is skipped like a non-numeric one (#1443)', async (t) => {
  const projected = await kickerRun(t, {
    teamScoring: [...teamWeeks([20]), { week: 2, scoring_team: 'BUF', points: -4, player_id: 9 }],
    constants: KICKER_TEAM_ONLY,
  });
  assert.equal(projected.mean, 20, 'only week 1 counts; the -4 would have pulled the mean to 8');
});

test('two defenses carrying one team-week give the same mean in either row order (#1443)', async (t) => {
  const week1 = { week: 1, scoring_team: 'BUF', points: 20, player_id: 9 };
  const low = { week: 2, scoring_team: 'BUF', points: 10, player_id: 9 };
  const high = { week: 2, scoring_team: 'BUF', points: 30, player_id: 4 };
  const forward = await kickerRun(t, { teamScoring: [week1, low, high], constants: KICKER_TEAM_ONLY });
  t.mock.restoreAll();
  const reversed = await kickerRun(t, { teamScoring: [high, low, week1], constants: KICKER_TEAM_ONLY });
  assert.equal(forward.mean, 25, 'the lowest player_id (4) keeps 30: (20 + 30) / 2');
  assert.equal(reversed.mean, forward.mean);
});

test('a DEF row that says WSH feeds a WAS kicker (#1443)', async (t) => {
  const projected = await kickerRun(t, {
    players: [player(1, 'K', { nfl_team: 'WAS', team_key: 'WAS' })],
    teamScoring: [
      { week: 1, scoring_team: 'WSH', points: 24, player_id: 9 },
      { week: 2, scoring_team: 'WSH', points: 30, player_id: 9 },
    ],
    constants: KICKER_TEAM_ONLY,
  });
  assert.equal(projected.mean, 27);
});

test('a kicker is projected on the team his stat row played for, not his team today (#1443)', async (t) => {
  const scoring = [...teamWeeks([20, 30, 40]), ...MIA_THREES.slice(0, 3).map((r) => ({ ...r, points: 10 }))];
  const players = [player(1, 'K', { nfl_team: 'MIA', team_key: 'MIA' })];
  const onBuf = await kickerRun(t, {
    players, teamScoring: scoring, constants: KICKER_TEAM_ONLY,
    playerContextOverrideById: new Map([[1, { nfl_team: 'BUF' }]]),
  });
  assert.equal(onBuf.mean, 30, "BUF's mean (20, 30, 40), not MIA's 10");
  t.mock.restoreAll();
  const liveTeam = await kickerRun(t, { players, teamScoring: scoring, constants: KICKER_TEAM_ONLY });
  assert.equal(liveTeam.mean, 10, 'without the override he is priced on his team today');
});

test('a v3.2 kicker block with no kicker on the run issues no team scoring query (#1443)', async (t) => {
  const texts = [];
  mockPool(t, {
    players: [player(1, 'WR')],
    weeklyStats: [1, 2, 3, 4, 5].map((week) => weeklyRow(1, week, { rushingYards: 70 })),
    onQuery: (text) => texts.push(text),
  });
  await projection.generateProjections({
    season: SEASON, week: 6, rules: SCORING_RULES, playerIds: [1], hashValue: 'h', weatherService: false,
    modelConstants: KICKER_ON,
  });
  assert.equal(texts.some((text) => text.includes('AS "scoring_team"')), false);
});

test('a kicker whose team has no earlier games carries "no team scoring" through generateProjections (#1443)', async (t) => {
  const absent = await kickerRun(t, { teamScoring: [], constants: KICKER_ON });
  assert.ok(absent.confidenceReasons.includes('no team scoring'));
  assert.ok(absent.factors.dataQuality.reasons.includes('no team scoring'));
  t.mock.restoreAll();
  const zeroWeight = await kickerRun(t, {
    teamScoring: [], constants: { ...KICKER_ON, kicker: { w: 0, kickerPointsPerTeamPoint: 0.3 } },
  });
  assert.equal(absent.mean, zeroWeight.mean, 'no team scoring leaves the baseline alone');
});

test('under MODEL_CONSTANTS the team scoring query is never issued (#1443)', async (t) => {
  const v31Texts = [];
  await kickerRun(t, { constants: model.MODEL_CONSTANTS, onQuery: (text) => v31Texts.push(text) });
  assert.equal(v31Texts.some((text) => text.includes('AS "scoring_team"')), false);

  t.mock.restoreAll();
  const v32Texts = [];
  await kickerRun(t, { onQuery: (text) => v32Texts.push(text) });
  assert.equal(v32Texts.some((text) => text.includes('AS "scoring_team"')), true, 'the control: v3.2 issues it');
});
