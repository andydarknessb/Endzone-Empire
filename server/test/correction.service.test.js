const test = require('node:test');
const assert = require('node:assert/strict');
const util = require('node:util');
const {
  CORRECTION_WINDOW_ERROR,
  CorrectionWindowError,
  assertManualCorrectionWindow,
  diffMatchupScores,
  isCorrectionDay,
} = require('../services/correction.service');

const matchup = (id, home, away, overrides = {}) => ({
  id,
  week: 3,
  final: true,
  is_playoff: false,
  home_score: home,
  away_score: away,
  ...overrides,
});

test('identical scores before and after produce no changes', () => {
  const rows = [matchup(1, 100.5, 90.25), matchup(2, 80, 80)];
  assert.deepEqual(diffMatchupScores(rows, rows), []);
});

test('a moved score is reported with before/after values', () => {
  const before = [matchup(1, 100, 90)];
  const after = [matchup(1, 97.5, 90)];
  const changes = diffMatchupScores(before, after);
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].before, { home: 100, away: 90 });
  assert.deepEqual(changes[0].after, { home: 97.5, away: 90 });
  assert.equal(changes[0].winnerFlipped, false);
});

test('a correction that changes the winner sets winnerFlipped', () => {
  const changes = diffMatchupScores([matchup(1, 100, 99)], [matchup(1, 98, 99)]);
  assert.equal(changes[0].winnerFlipped, true);
});

test('win becoming a tie counts as a flipped result', () => {
  const changes = diffMatchupScores([matchup(1, 100, 99)], [matchup(1, 99, 99)]);
  assert.equal(changes[0].winnerFlipped, true);
});

// A playoff level score goes to the home Team (bracketAdvancing), so the flip is
// the advancing Team changing, not the sign of the margin.
test('a final playoff matchup moving from a level score to a home lead is not a flipped result', () => {
  const changes = diffMatchupScores(
    [matchup(1, 100, 100, { is_playoff: true })],
    [matchup(1, 101, 100)]
  );
  assert.equal(changes[0].winnerFlipped, false);
});

test('a final playoff matchup moving from a home lead to a level score is not a flipped result', () => {
  const changes = diffMatchupScores(
    [matchup(1, 101, 100, { is_playoff: true })],
    [matchup(1, 100, 100)]
  );
  assert.equal(changes[0].winnerFlipped, false);
});

test('a final playoff matchup moving from a level score to an away lead is a flipped result', () => {
  const changes = diffMatchupScores(
    [matchup(1, 100, 100, { is_playoff: true })],
    [matchup(1, 100, 101)]
  );
  assert.equal(changes[0].winnerFlipped, true);
});

test('a final playoff matchup moving from an away lead to a level score is a flipped result', () => {
  const changes = diffMatchupScores(
    [matchup(1, 99, 100, { is_playoff: true })],
    [matchup(1, 100, 100)]
  );
  assert.equal(changes[0].winnerFlipped, true);
});

test('both scores moving without changing the winner is not a flip', () => {
  const changes = diffMatchupScores([matchup(1, 100, 90)], [matchup(1, 102, 95)]);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].winnerFlipped, false);
});

test('finality and playoff flags pass through from the before rows', () => {
  const before = [matchup(1, 50, 60, { final: true, is_playoff: true })];
  const after = [matchup(1, 65, 60)];
  const changes = diffMatchupScores(before, after);
  assert.equal(changes[0].final, true);
  assert.equal(changes[0].isPlayoff, true);
  assert.equal(changes[0].winnerFlipped, true);
});

test('matchups missing from the after set are skipped, not crashed on', () => {
  const changes = diffMatchupScores([matchup(1, 10, 5)], []);
  assert.deepEqual(changes, []);
});

test('multiple matchups: only the changed ones are reported', () => {
  const before = [matchup(1, 100, 90), matchup(2, 70, 75), matchup(3, 60, 50)];
  const after = [matchup(1, 100, 90), matchup(2, 77, 75), matchup(3, 60, 50)];
  const changes = diffMatchupScores(before, after);
  assert.deepEqual(changes.map((c) => c.matchupId), [2]);
  assert.equal(changes[0].winnerFlipped, true); // 70-75 loss became 77-75 win
});

test('isCorrectionDay uses exact UTC Tuesday/Wednesday boundaries', () => {
  assert.equal(isCorrectionDay('2026-07-06T23:59:59.999Z'), false);
  assert.equal(isCorrectionDay('2026-07-07T00:00:00.000Z'), true);
  assert.equal(isCorrectionDay('2026-07-08T23:59:59.999Z'), true);
  assert.equal(isCorrectionDay('2026-07-09T00:00:00.000Z'), false);
});

test('manual correction allows only the immediate past week during the UTC window', () => {
  const result = assertManualCorrectionWindow({
    requestedSeason: 2026,
    requestedWeek: 8,
    activeSeason: 2026,
    activeWeek: 9,
    timestamp: '2026-10-06T00:00:00.000Z',
  });

  assert.equal(result.correctionWeek, 8);
  assert.equal(result.checkedAt.toISOString(), '2026-10-06T00:00:00.000Z');
});

test('manual correction blocks a week older than the immediate past week', () => {
  assert.throws(
    () => assertManualCorrectionWindow({
      requestedSeason: 2026,
      requestedWeek: 7,
      activeSeason: 2026,
      activeWeek: 9,
      timestamp: '2026-10-06T12:00:00.000Z',
    }),
    (error) =>
      error instanceof CorrectionWindowError &&
      error.statusCode === 403 &&
      error.code === CORRECTION_WINDOW_ERROR.code &&
      error.message === CORRECTION_WINDOW_ERROR.message
  );
});

test('manual correction blocks the immediate past week outside Tuesday/Wednesday UTC', () => {
  for (const timestamp of ['2026-10-05T23:59:59.999Z', '2026-10-08T00:00:00.000Z']) {
    assert.throws(
      () => assertManualCorrectionWindow({
        requestedSeason: 2026,
        requestedWeek: 8,
        activeSeason: 2026,
        activeWeek: 9,
        timestamp,
      }),
      CorrectionWindowError
    );
  }
});

test('manual correction fails closed for cross-season, week-one, and ambiguous timestamps', () => {
  const attempts = [
    { requestedSeason: 2025, requestedWeek: 18, activeSeason: 2026, activeWeek: 1, timestamp: '2026-09-08T12:00:00Z' },
    { requestedSeason: 2026, requestedWeek: 8, activeSeason: 2026, activeWeek: 9, timestamp: '2026-10-06T12:00:00' },
    { requestedSeason: 2026, requestedWeek: 8, activeSeason: 2026, activeWeek: 9, timestamp: 'not-a-date' },
  ];
  for (const attempt of attempts) {
    assert.throws(() => assertManualCorrectionWindow(attempt), CorrectionWindowError);
  }
});

// ---- scheduled corrections spend no Tank01 quota -----------------------------

const poolModule = require('../modules/pool');
const correctionSvc = require('../services/correction.service');
const settleSvc = require('../services/settle.service');
const feedSyncRuns = require('../services/feedSyncRuns.service');
const matchupScoring = require('../services/matchupScoring.service');
const nflverse = require('../services/nflverseSync.service');
const recapSvc = require('../services/recap.service');
const montecarlo = require('../services/montecarlo.service');
const trophySvc = require('../services/trophy.service');
const settleFollowUpSvc = require('../services/settleFollowUp.service');
const { createFakePool } = require('./helpers/fakePool');
const { installRecordingBroadcast } = require('./helpers/recordingBroadcast');

/**
 * The scoring seam's two halves, stubbed: a test whose subject is the
 * correction's own work does not drive the re-score itself (spec #2602).
 */
function stubScoring(t, { announce = async () => {} } = {}) {
  t.mock.method(matchupScoring, 'scoreMatchupsInTransaction', async () => ({
    league: null, scored: [], openMatchups: [],
  }));
  t.mock.method(matchupScoring, 'announceScored', announce);
}

function stubOneInSeasonLeague(t) {
  t.mock.method(poolModule, 'query', async (sql) => {
    if (String(sql).includes('FROM "leagues"')) {
      return { rows: [{ id: 42, current_season: 2026, current_week: 4 }] };
    }
    return { rows: [] };
  });
  // The cache wipe checks a client out of the pool (#3266); these cases test the correction's own work.
  t.mock.method(projectionSvc, 'invalidateWeeklyProjectionRuns', async () => ({ deletedRuns: 0 }));
}

test('resyncPriorWeeks defaults to nflverse and never calls Tank01', async (t) => {
  stubOneInSeasonLeague(t);
  let tankCalls = 0;
  let nflverseArgs = null;
  t.mock.method(feedSyncRuns, 'syncWeekStats', async () => {
    tankCalls += 1;
    return { plays: [] };
  });
  t.mock.method(nflverse, 'correctWeekFromNflverse', async (args) => {
    nflverseArgs = args;
    return { playersUpdated: 10 };
  });
  t.mock.method(settleSvc, 'correctWeek', async () => ({ leagueId: 42, changes: [] }));

  await correctionSvc.resyncPriorWeeks();

  assert.equal(tankCalls, 0, 'no quota spent on a scheduled correction');
  // Prior week of a league sitting on week 4, and league re-scoring is handled
  // by the per-league loop below it, not twice.
  assert.deepEqual(nflverseArgs, { season: 2026, week: 3, rescoreLeagues: false });
});

test('resyncPriorWeeks can still be asked for the Tank01 source explicitly', async (t) => {
  stubOneInSeasonLeague(t);
  let tankArgs = null;
  t.mock.method(feedSyncRuns, 'syncWeekStats', async (args) => {
    tankArgs = args;
    return { plays: [] };
  });
  t.mock.method(settleSvc, 'correctWeek', async () => ({ leagueId: 42, changes: [] }));

  const prevKey = process.env.RAPID_API_KEY;
  const prevHost = process.env.RAPID_API_HOST;
  process.env.RAPID_API_KEY = 'test-key';
  process.env.RAPID_API_HOST = 'test-host';
  try {
    await correctionSvc.resyncPriorWeeks({ source: 'tank01' });
  } finally {
    if (prevKey === undefined) delete process.env.RAPID_API_KEY;
    else process.env.RAPID_API_KEY = prevKey;
    if (prevHost === undefined) delete process.env.RAPID_API_HOST;
    else process.env.RAPID_API_HOST = prevHost;
  }
  assert.deepEqual(tankArgs, { season: 2026, week: 3 });
});

test('resyncPriorWeeks skips the Tank01 source without credentials', async () => {
  const prevKey = process.env.RAPID_API_KEY;
  delete process.env.RAPID_API_KEY;
  try {
    const out = await correctionSvc.resyncPriorWeeks({ source: 'tank01' });
    assert.match(out.skipped, /RapidAPI credentials/);
  } finally {
    if (prevKey !== undefined) process.env.RAPID_API_KEY = prevKey;
  }
});

// ---- corrections invalidate BOTH projection caches ---------------------------

/**
 * A stat correction rewrites the history the following week's projections were
 * computed from. Two caches hold those numbers and they need opposite
 * treatment: the legacy pool-wide `player_projections` cache is refreshed, and
 * the versioned `projection_runs` cache (per scoring profile, per player) is
 * invalidated and rebuilt lazily. Before this, only the first happened, so the
 * start/sit engine kept serving pre-correction numbers indefinitely.
 */
const projectionSvc = require('../services/projection.service');

/**
 * Stubs the pool and records the per-league matchup reads.
 *
 * `correctWeek` is not mocked here: it runs for real and short-circuits on the
 * empty `matchups` read. That read is therefore the honest observation point
 * for "the per-league loop was still entered".
 */
function stubLeagues(t, leagues) {
  const correctedLeagueIds = [];
  async function dispatch(sql, params) {
    const text = String(sql);
    if (text.includes('FROM "leagues"')) return { rows: leagues };
    if (text.includes('FROM "matchups"')) correctedLeagueIds.push(params[0]);
    return { rows: [] };
  }
  t.mock.method(poolModule, 'query', dispatch);
  // #2602: the re-score now shares the caller's transaction, so the
  // short-circuiting matchup read arrives on a client, not the pool.
  t.mock.method(poolModule, 'connect', async () => ({ query: dispatch, release: () => {} }));
  return correctedLeagueIds;
}

/** Mocks the two cache-maintenance calls and records their arguments. */
function stubCaches(t, { onLegacy, onInvalidate } = {}) {
  const legacy = [];
  const invalidated = [];
  t.mock.method(nflverse, 'correctWeekFromNflverse', async () => ({ playersUpdated: 1 }));
  t.mock.method(projectionSvc, 'getWeekProjections', async (args) => {
    legacy.push(args);
    if (onLegacy) return onLegacy(args);
    return new Map();
  });
  t.mock.method(projectionSvc, 'invalidateWeeklyProjectionRuns', async (args) => {
    invalidated.push(args);
    if (onInvalidate) return onInvalidate(args);
    return { deletedRuns: 2 };
  });
  return { legacy, invalidated };
}

test('a corrected week refreshes the legacy cache AND invalidates the versioned one', async (t) => {
  stubLeagues(t, [{ id: 42, current_season: 2026, current_week: 4 }]);
  const seen = stubCaches(t);

  await correctionSvc.resyncPriorWeeks();

  assert.equal(seen.legacy.length, 1, 'the legacy refresh must not be dropped');
  assert.equal(seen.legacy[0].season, 2026);
  assert.equal(seen.legacy[0].week, 4, 'the week AFTER the corrected week 3');
  assert.equal(seen.legacy[0].refresh, true);

  assert.equal(seen.invalidated.length, 1, 'the versioned cache must be invalidated too');
  assert.deepEqual(seen.invalidated[0], { season: 2026, fromWeek: 4 });
  // The corrected week itself is history now; what went stale is every week
  // whose projections were computed FROM it — week 4 onward, which is what
  // fromWeek (as opposed to an exact week) hands the helper.
  assert.notEqual(seen.invalidated[0].fromWeek, 3, 'starting at week 3 would clear the wrong cache');
});

test('invalidation runs once per corrected season/week, not once per league', async (t) => {
  // Three leagues share week 3; a fourth is a week ahead, so it corrects week 4.
  const correctedLeagueIds = stubLeagues(t, [
    { id: 1, current_season: 2026, current_week: 4 },
    { id: 2, current_season: 2026, current_week: 4 },
    { id: 3, current_season: 2026, current_week: 4 },
    { id: 4, current_season: 2026, current_week: 5 },
  ]);
  const seen = stubCaches(t);

  await correctionSvc.resyncPriorWeeks();

  assert.deepEqual(correctedLeagueIds.sort(), [1, 2, 3, 4], 'every league is still re-scored');
  assert.equal(
    seen.invalidated.length,
    2,
    'one invalidation per distinct (season, week), not one per league'
  );
  assert.deepEqual(
    seen.invalidated.map((a) => a.fromWeek).sort(),
    [4, 5],
    'each corrected week invalidates from the week after it onward'
  );
  assert.equal(seen.legacy.length, 2, 'the legacy refresh is also per-week, not per-league');
});

test('one cache-maintenance failure does not prevent attempting the other', async (t) => {
  const logs = [];
  t.mock.method(console, 'error', (...args) => { logs.push(args); });

  const correctedLeagueIds = stubLeagues(t, [{ id: 42, current_season: 2026, current_week: 4 }]);
  const seen = stubCaches(t, {
    onLegacy: () => { throw new Error('legacy cache exploded'); },
  });

  await assert.rejects(
    correctionSvc.resyncPriorWeeks(),
    /cache maintenance operation\(s\) failed/,
    'the pass must surface the failure so the scheduler retries instead of stamping the day'
  );

  assert.equal(
    seen.invalidated.length,
    1,
    'a legacy refresh failure must not skip the versioned invalidation'
  );
  assert.deepEqual(correctedLeagueIds, [42], 'nor must it skip re-scoring the leagues');
  const logged = logs.find((l) => util.format(...l).includes('legacy projection refresh failed'));
  assert.ok(logged, 'the failure is logged');
  assert.deepEqual(logged.slice(1, 3), [2026, 4], 'with season and week context');
});

test('a failed invalidation surfaces AFTER the leagues are corrected', async (t) => {
  const logs = [];
  t.mock.method(console, 'error', (...args) => { logs.push(args); });

  const correctedLeagueIds = stubLeagues(t, [{ id: 42, current_season: 2026, current_week: 4 }]);
  const seen = stubCaches(t, {
    onInvalidate: () => { throw new Error('delete failed'); },
  });

  const rejection = await correctionSvc.resyncPriorWeeks().then(
    () => assert.fail('a failed invalidation must reject, or the scheduler stamps the day'),
    (err) => err
  );

  assert.equal(seen.legacy.length, 1, 'the legacy refresh still happened');
  assert.deepEqual(correctedLeagueIds, [42], 'and the correction itself ran to completion first');
  assert.deepEqual(
    rejection.cacheFailures,
    [{ op: 'run invalidation', season: 2026, week: 4, message: 'delete failed' }],
    'the aggregate error carries the exact failed operations'
  );
  const logged = logs.find((l) => util.format(...l).includes('invalidation failed'));
  assert.ok(logged, 'the failure is also logged as it happens');
  assert.deepEqual(logged.slice(1, 3), [2026, 4], 'with season and week context');
});

test('a failure in one corrected week does not skip cache maintenance for the next', async (t) => {
  // Silences the deliberate 'stat correction: weekly projection cache invalidation failed' log (correction.service), not a Settle follow-up step failure.
  t.mock.method(console, 'error', () => {});

  // Two distinct corrected weeks: leagues on week 4 (correcting week 3) and
  // week 5 (correcting week 4). Week 4's invalidation fails; week 5's whole
  // maintenance pass and every league correction must still run before the
  // aggregate error is thrown.
  const correctedLeagueIds = stubLeagues(t, [
    { id: 1, current_season: 2026, current_week: 4 },
    { id: 2, current_season: 2026, current_week: 5 },
  ]);
  const seen = stubCaches(t, {
    onInvalidate: ({ fromWeek }) => {
      if (fromWeek === 4) throw new Error('first week delete failed');
      return { deletedRuns: 1 };
    },
  });

  const rejection = await correctionSvc.resyncPriorWeeks().then(
    () => assert.fail('the aggregate failure must still reject'),
    (err) => err
  );

  assert.equal(seen.legacy.length, 2, 'both weeks got their legacy refresh');
  assert.deepEqual(
    seen.invalidated.map((a) => a.fromWeek).sort(),
    [4, 5],
    'both weeks got their invalidation ATTEMPT'
  );
  assert.deepEqual(correctedLeagueIds.sort(), [1, 2], 'every league was still corrected');
  assert.equal(rejection.cacheFailures.length, 1, 'only the one real failure is reported');
  assert.equal(rejection.cacheFailures[0].week, 4);
});

// ---- #1409: a stat correction rebuilds the stored weekly recap --------------
//
// correctWeek is the one place BOTH the scheduled Tuesday/Wednesday
// pass and the manual commissioner correction route (scoring.router.js'
// POST /league/:id/correct-week) land, so a rebuild wired in here covers both
// with no separate code path. The recap is rebuilt SILENTLY: only
// `computeAndStoreWeeklyRecap` is called, never `announceWeeklyRecap` - the
// correction's own "scores were updated" notice is the one announcement.

/**
 * A one-matchup, two-team world wired for: an initial `generateWeeklyRecap`
 * seed (the advance-week path, pre-correction score), then
 * correctWeek's own before/after snapshots and
 * computeAndStoreWeeklyRecap's rebuild queries. `scoring.scoreMatchups` is
 * mocked to a no-op (as commissionerAlertFanout.test.js does) and the
 * "after" snapshot rows stand in for what it would have written. The
 * matchups+teams join is called twice - once by the seed, once by the
 * rebuild - and answers with the pre-correction score the first time, the
 * corrected score every time after.
 */
function correctionRecapWorld({ beforeHome, beforeAway, afterHome, afterAway, final = true, isPlayoff = false }) {
  let matchupsJoinCalls = 0;
  return createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final, is_playoff: isPlayoff, home_score: beforeHome, away_score: beforeAway }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: afterHome, away_score: afterAway }],
    })],
    [/^SELECT "matchups"\.\*/, () => {
      matchupsJoinCalls += 1;
      const corrected = matchupsJoinCalls > 1;
      return {
        rows: [{
          id: 1, final, home_team_id: 1, away_team_id: 2,
          home_team_name: 'Team A', away_team_name: 'Team B',
          home_score: corrected ? afterHome : beforeHome,
          away_score: corrected ? afterAway : beforeAway,
        }],
      };
    }],
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [{ id: 7, scoring_rules: null }] })],
    [/^INSERT INTO "league_analytics"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 101 }] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
}

test('#1409: a correction rebuilds the stored recap from the corrected scores, with no second announcement', async (t) => {
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);

  // Seed: the advance-week path already computed, stored AND announced the
  // recap from the pre-correction score - exactly what production looks like
  // right before Tuesday's correction runs.
  await recapSvc.generateWeeklyRecap({ leagueId: 7, season: 2026, week: 5 });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1);
  const stored = fake.matching(/INSERT INTO "league_analytics"/);
  assert.equal(stored.length, 2, 'the seed store, then the rebuild');
  const rebuilt = JSON.parse(stored[1].params[3]);
  assert.equal(rebuilt.facts.highestScorer.team, 'Team A');
  assert.equal(
    rebuilt.facts.highestScorer.points,
    115,
    'the rebuilt recap reflects the corrected score, not the pre-correction one'
  );

  // Exactly the ORIGINAL feed entry and member notification survive - the
  // correction rebuilt the recap silently, not a second "week N recap is
  // in" announcement.
  const recapFeedEntries = fake.matching(/INSERT INTO "transactions"/).filter((c) => c.params[2] === 'recap');
  const recapNotifications = fake.matching(/INSERT INTO "notifications"/).filter((c) => c.params[2] === 'recap');
  assert.equal(recapFeedEntries.length, 1, 'the original recap feed entry, not a second one');
  assert.equal(recapNotifications.length, 1, 'the original recap notification, not a second one');
  // The correction's own notice is the one announcement for the correction
  // itself, and it still fires exactly once.
  const correctionFeedEntries = fake.matching(/INSERT INTO "transactions"/)
    .filter((c) => c.params[2] === 'stat_correction');
  assert.equal(correctionFeedEntries.length, 1);
});

test('#1409: the recap rebuild runs AFTER the stat_correction log/notify, not before', async (t) => {
  // formal-001-f1: the rebuild makes several pool queries and awaits an
  // un-timed-out llmNarrative call, so it must not sit between the scores
  // committing and the correction being logged/announced - a crash there
  // would leave the correction with no record at all, and a later run's
  // "before" snapshot (already post-correction) would never re-detect it to
  // retry. The log/notify transaction is the one thing that has to land
  // first.
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  const statCorrectionIdx = fake.calls.findIndex(
    (c) => /INSERT INTO "transactions"/.test(c.text) && c.params[2] === 'stat_correction'
  );
  const recapStoreIdx = fake.calls.findIndex((c) => /INSERT INTO "league_analytics"/.test(c.text));
  assert.ok(statCorrectionIdx >= 0, 'the stat_correction feed entry was written');
  assert.ok(recapStoreIdx >= 0, 'the recap was rebuilt');
  assert.ok(
    statCorrectionIdx < recapStoreIdx,
    'the correction is logged and announced before the recap rebuild runs'
  );
});

test('#2602: a correction whose log/notify step throws rebuilds nothing, because no score committed', async (t) => {
  // #1409 formal-001-f1 had the rebuild run even when the log/notify step
  // failed, because the scores were already committed by then. Since spec
  // #2602 the re-score commits WITH the log/notify, so that failure rolls the
  // scores back and there is nothing left to recap.
  const beforeHome = 90; const beforeAway = 80; const afterHome = 115; const afterAway = 80;
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: beforeHome, away_score: beforeAway }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: afterHome, away_score: afterAway }],
    })],
    [/^SELECT "matchups"\.\*/, () => ({
      rows: [{
        id: 1, final: true, home_team_id: 1, away_team_id: 2,
        home_team_name: 'Team A', away_team_name: 'Team B',
        home_score: afterHome, away_score: afterAway,
      }],
    })],
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [{ id: 7, scoring_rules: null }] })],
    [/^INSERT INTO "league_analytics"/, () => ({ rows: [] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => { throw new Error('owner lookup exploded'); }],
  ]);
  fake.install(t);
  stubScoring(t);

  await assert.rejects(
    settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 }),
    /owner lookup exploded/
  );

  assert.equal(
    fake.matching(/INSERT INTO "league_analytics"/).length,
    0,
    'no score reached the database, so no recap is rebuilt from one'
  );
  assert.equal(fake.calls.filter((c) => c.text === 'COMMIT').length, 0, 'the correction rolled back');
  fake.assertClean();
});

test('#1409: a correction that changes nothing leaves the stored recap untouched, including its generated-at stamp', async (t) => {
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: 90, away_score: 80 }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 90, away_score: 80 }], // unchanged
    })],
  ]);
  fake.install(t);
  stubScoring(t);

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.deepEqual(outcome.changes, []);
  assert.equal(
    fake.calls.some((c) => /league_analytics/.test(c.text)),
    false,
    'no score movement means the recap store is never even queried'
  );
  fake.assertClean();
});

test('#1409: a correction on a matchup that was not yet final never touches the recap', async (t) => {
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: false, is_playoff: false, home_score: 90, away_score: 80 }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 100, away_score: 80 }],
    })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [] })],
  ]);
  fake.install(t);
  stubScoring(t);

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1, 'the score change is still logged');
  assert.equal(
    fake.calls.some((c) => /league_analytics|FROM "leagues"(?! WHERE "id" = \$1 FOR NO KEY UPDATE)/.test(c.text)),
    false,
    'a non-final matchup change never rebuilds a recap - there is nothing finalized to recap yet'
  );
  fake.assertClean();
});

test('#1409: a recap rebuild failure is logged and never blocks the correction pass', async (t) => {
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => { throw new Error('recap boom'); });
  const logs = [];
  t.mock.method(console, 'error', (...args) => { logs.push(args); });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1, 'the correction pass still records its changes');
  assert.equal(
    fake.matching(/INSERT INTO "transactions"/).filter((c) => c.params[2] === 'stat_correction').length,
    1,
    'and still completes its own log/notify step'
  );
  const logged = logs.find((l) => util.format(...l).includes('recap rebuild failed'));
  assert.ok(logged, 'the recap rebuild failure is logged');
});

// ---- #1410: power rankings recompute before the post-correction recap rebuild --
//
// The Settle follow-up (settleFollowUp.service.js) runs
// montecarlo.computeLeagueOdds before building the recap, "odds first so the
// recap reads fresh playoff numbers" - the recap reads the latest stored
// `power_rankings` league_analytics row directly (recap.service.js), so odds
// must be stored before the rebuild for the recap to see them. The
// correction path matches that order on both the success path and the
// catch-before-rethrow path, without touching #1409's order (log/notify
// before any post-correction analytics work) or its rethrow.

/**
 * Extends correctionRecapWorld's one-matchup, two-team shape with the
 * league_analytics `power_rankings` read the recap's playoff-odds fact uses.
 * `rankingsInserts` records every power_rankings row written, in order (push
 * a pre-correction one onto it before running a test to simulate a
 * previously-stored row), so a test can assert the computed-at stamp moved
 * and that the recap read the LATEST row, not a stale one.
 */
function correctionPowerRankingsWorld({ beforeHome, beforeAway, afterHome, afterAway }) {
  let matchupsJoinCalls = 0;
  const rankingsInserts = [];
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: beforeHome, away_score: beforeAway }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: afterHome, away_score: afterAway }],
    })],
    [/^SELECT "matchups"\.\*/, () => {
      matchupsJoinCalls += 1;
      const corrected = matchupsJoinCalls > 1;
      return {
        rows: [{
          id: 1, final: true, home_team_id: 1, away_team_id: 2,
          home_team_name: 'Team A', away_team_name: 'Team B',
          home_score: corrected ? afterHome : beforeHome,
          away_score: corrected ? afterAway : beforeAway,
        }],
      };
    }],
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [{ id: 7, scoring_rules: null }] })],
    [/^SELECT "data" FROM "league_analytics"/, () => {
      const latest = rankingsInserts[rankingsInserts.length - 1];
      return { rows: latest ? [{ data: latest }] : [] };
    }],
    [/^INSERT INTO "league_analytics"/, (text, params) => {
      if (text.includes(`'power_rankings'`)) rankingsInserts.push(JSON.parse(params[3]));
      return { rows: [] };
    }],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 101 }] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.rankingsInserts = rankingsInserts;
  return fake;
}

test('#1410: a correction recomputes power rankings and the rebuilt recap reads the fresh row, not the pre-correction one', async (t) => {
  const fake = correctionPowerRankingsWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);

  // Seed: a power rankings row already on the books, same as production
  // before Tuesday's correction runs.
  fake.rankingsInserts.push({
    computedAt: '2026-10-05T00:00:00.000Z',
    rankings: [{ name: 'Team A', playoffOdds: 0.5, titleOdds: 0.2 }],
  });
  const mc = t.mock.method(montecarlo, 'computeLeagueOdds', async ({ leagueId }) => {
    const data = {
      computedAt: '2026-10-06T12:00:00.000Z',
      rankings: [{ name: 'Team A', playoffOdds: 0.9, titleOdds: 0.4 }],
    };
    await poolModule.query(
      `INSERT INTO "league_analytics" ("league_id", "season", "week", "type", "data")
       VALUES ($1, $2, $3, 'power_rankings', $4)`,
      [leagueId, 2026, 5, JSON.stringify(data)]
    );
    return data;
  });

  // Seed: a stored recap built from the pre-correction score and the
  // pre-correction power rankings row - exactly what production looks like
  // right before Tuesday's correction runs (mirrors #1409's own seed step).
  await recapSvc.generateWeeklyRecap({ leagueId: 7, season: 2026, week: 5 });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1);
  assert.equal(mc.mock.calls.length, 1, 'power rankings are recomputed exactly once');

  assert.equal(fake.rankingsInserts.length, 2, 'the seed row, then the rewrite');
  assert.notEqual(
    fake.rankingsInserts[1].computedAt,
    fake.rankingsInserts[0].computedAt,
    'the stored power rankings row was rewritten - its computed-at stamp moved'
  );

  const recapInserts = fake
    .matching(/INSERT INTO "league_analytics"/)
    .filter((c) => c.text.includes(`'weekly_recap'`));
  assert.equal(recapInserts.length, 2, 'the seed store, then the rebuild');
  const rebuilt = JSON.parse(recapInserts[1].params[3]);
  assert.deepEqual(
    rebuilt.facts.playoffOdds,
    [{ name: 'Team A', playoffOdds: 0.9, titleOdds: 0.4 }],
    'the rebuilt recap reflects the freshly stored power rankings, not the pre-correction ones'
  );
});

// The follow-up's step order and variants are the Settle follow-up module's
// own coverage (settleFollowUp.service.test.js); here only the hand-off.
test('#1410: a final-score correction hands the week to the Settle follow-up in correction mode, after the log/notify', async (t) => {
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);
  const followUp = t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {
    assert.ok(
      fake.calls.some((c) => /INSERT INTO "transactions"/.test(c.text) && c.params[2] === 'stat_correction'),
      'the correction is logged before the follow-up runs'
    );
  });

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.deepEqual(followUp.mock.calls.map((c) => c.arguments[0]), [
    { leagueId: 7, season: 2026, week: 5, mode: 'correction' },
  ]);
});

// #2616: the announce runs first so the live score push is not queued behind
// the Monte Carlo run, but a throwing announce must not swallow the follow-up:
// the correction is already committed and a retry sees no change to rebuild.
test('#2616: a throwing scores:updated announce still hands a final-score correction to the Settle follow-up', async (t) => {
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  const announceError = new Error('draft room broadcast is not initialised for this process');
  stubScoring(t, { announce: async () => { throw announceError; } });
  const followUp = t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});

  // Contained (spec #2693): the announce failure is reported once and the call resolves.
  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.deepEqual(followUp.mock.calls.map((c) => c.arguments[0]), [
    { leagueId: 7, season: 2026, week: 5, mode: 'correction' },
  ]);
});

test('#1410: a power-rankings recompute failure is logged and never blocks the recap rebuild or the correction pass', async (t) => {
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => { throw new Error('power rankings boom'); });
  const logs = [];
  t.mock.method(console, 'error', (...args) => { logs.push(args); });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1, 'the correction pass still completes');
  const stored = fake.matching(/INSERT INTO "league_analytics"/);
  assert.equal(stored.length, 1, 'the recap rebuild still ran despite the power-rankings failure');
  assert.equal(
    fake.matching(/INSERT INTO "transactions"/).filter((c) => c.params[2] === 'stat_correction').length,
    1,
    'and the log/notify step still completed'
  );
  const logged = logs.find((l) => util.format(...l).includes('power rankings failed'));
  assert.ok(logged, 'the power-rankings failure is logged');
});

test('#1410: a correction that changes no scores never recomputes power rankings', async (t) => {
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: 90, away_score: 80 }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 90, away_score: 80 }], // unchanged
    })],
  ]);
  fake.install(t);
  stubScoring(t);
  const mc = t.mock.method(montecarlo, 'computeLeagueOdds', async () => {
    throw new Error('must not be called for a no-op correction');
  });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.deepEqual(outcome.changes, []);
  assert.equal(mc.mock.calls.length, 0, 'no score movement means no power-rankings recompute');
  fake.assertClean();
});

// ---- #1411: weekly high score trophy reconciles after a stat correction ----
//
// awardWeeklyTrophies' insert is ON CONFLICT DO NOTHING, keyed on (league,
// season, week, team, type) - safe to re-run when the leader is unchanged,
// but wrong once a correction moves the high score: the original recipient
// would keep a stale trophy and the new leader would get a second one, or
// (leader unchanged, points moved) the stored points would go stale forever.
// This reconcile runs after the recap rebuild, matching #1409/#1410's own
// placement and the advance-week order (odds, recap, trophies).
//
// A stateful "world" tracks the trophies table in JS (mirroring
// correctionPowerRankingsWorld's rankingsInserts) so a test can assert the
// FINAL shape of the table, including that a seeded season-level trophy
// never moves. The odds and recap steps of the Settle follow-up are stubbed to
// no-ops: their own ordering and failure handling are #1409/#1410's coverage,
// not this one's.

function trophyReconcileWorld({
  beforeHome, beforeAway, afterHome, afterAway,
  homeTeamId = 10, awayTeamId = 20, seedTrophies = [],
}) {
  const trophyRows = seedTrophies.map((row) => ({ ...row }));
  let nextId = Math.max(0, ...trophyRows.map((row) => row.id)) + 1;
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: beforeHome, away_score: beforeAway }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: afterHome, away_score: afterAway }],
    })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 101 }] })],
    [/^SELECT pg_advisory_xact_lock/, () => ({ rows: [] })],
    // The trophy reconcile's own week-final read: by the time it runs, the
    // corrected scores are already committed, so it always sees `after`.
    [/^SELECT \* FROM "matchups" WHERE "league_id" = \$1 AND "season" = \$2 AND "week" = \$3 AND "final" = true/, () => ({
      rows: [{
        id: 1, home_team_id: homeTeamId, away_team_id: awayTeamId,
        home_score: afterHome, away_score: afterAway,
      }],
    })],
    [/^SELECT "id", "team_id", "data" FROM "trophies"/, () => ({
      rows: trophyRows
        .filter((row) => row.type === 'top_scorer')
        .map((row) => ({ id: row.id, team_id: row.team_id, data: row.data })),
    })],
    [/^DELETE FROM "trophies" WHERE "id" = \$1/, (text, params) => {
      const idx = trophyRows.findIndex((row) => row.id === params[0]);
      if (idx >= 0) trophyRows.splice(idx, 1);
      return { rows: [] };
    }],
    [/^INSERT INTO "trophies"/, (text, params) => {
      const [, teamId, season, week, type, label, data] = params;
      const id = nextId++;
      trophyRows.push({ id, team_id: teamId, season, week, type, label, data: JSON.parse(data) });
      return { rows: [{ id }] };
    }],
    [/^UPDATE "trophies" SET "data" = "data" \|\| \$2::jsonb WHERE "id" = \$1/, (text, params) => {
      const row = trophyRows.find((r) => r.id === params[0]);
      if (row) row.data = { ...row.data, ...JSON.parse(params[1]) };
      return { rows: [] };
    }],
    [/^SELECT "owner_id" FROM "teams" WHERE "id" = \$1/, (text, params) => ({
      rows: [{ owner_id: 1000 + Number(params[0]) }],
    })],
  ]);
  fake.trophyRows = trophyRows;
  return fake;
}

test('#1411: a correction that moves the weekly high score removes the previous recipient\'s trophy and awards the new leader with the corrected points', async (t) => {
  // Team A (10) led at 100; the correction makes Team B (20) the leader at 115.
  const fake = trophyReconcileWorld({
    beforeHome: 100, beforeAway: 80, afterHome: 90, afterAway: 115,
    seedTrophies: [
      { id: 501, team_id: 10, season: 2026, week: 5, type: 'top_scorer', label: 'Top Scorer', data: { points: 100 } },
    ],
  });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => ({}));
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => ({}));

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  const topScorers = fake.trophyRows.filter((row) => row.type === 'top_scorer');
  assert.equal(topScorers.length, 1, 'exactly one team holds the weekly high score trophy');
  assert.equal(topScorers[0].team_id, 20, 'the new leader holds it');
  assert.equal(topScorers[0].data.points, 115, 'stored points match the corrected score');

  const ownerLookups = fake.matching(/^SELECT "owner_id" FROM "teams" WHERE "id" = \$1/);
  assert.deepEqual(ownerLookups.map((c) => c.params[0]), [20], 'only the new recipient is looked up for notification');
});

test('#1411: a correction that raises the leader\'s total without changing the leader updates the trophy in place, with no notification', async (t) => {
  // Team A (10) stays the leader; their total rises from 100 to 115.
  const fake = trophyReconcileWorld({
    beforeHome: 100, beforeAway: 80, afterHome: 115, afterAway: 80,
    seedTrophies: [
      { id: 501, team_id: 10, season: 2026, week: 5, type: 'top_scorer', label: 'Top Scorer', data: { points: 100 } },
    ],
  });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => ({}));
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => ({}));

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  const topScorers = fake.trophyRows.filter((row) => row.type === 'top_scorer');
  assert.equal(topScorers.length, 1, 'still exactly one trophy for the week');
  assert.equal(topScorers[0].id, 501, 'the SAME row was updated in place, not replaced');
  assert.equal(topScorers[0].team_id, 10);
  assert.equal(topScorers[0].data.points, 115, 'stored points match the corrected total');

  assert.equal(
    fake.matching(/^SELECT "owner_id" FROM "teams" WHERE "id" = \$1/).length,
    0,
    'an in-place points update is not a new award, so nobody is notified'
  );
});

/**
 * Like trophyReconcileWorld, but for a test whose whole point is proving a
 * DELETE (or INSERT) must NOT happen: it records every DELETE/INSERT it
 * receives (rather than throwing from inside the handler) and still applies
 * them, so the world's final state reflects whatever the reconcile actually
 * decided.
 *
 * formal-002 f1: a thrown guard is not a valid negative assertion here -
 * the Settle follow-up (settleFollowUp.service.js) catches and
 * console.errors every error out of the reconcile (by design: a reconcile
 * failure must never block the correction pass), so a handler that threw
 * only aborted the whole reconcile before ever reaching a wrong decision;
 * the seeded (already-correct) trophyRows state survived by accident, not
 * because the decision itself was checked. Recording calls and asserting
 * `deleteCalls.length === 0` / `insertCalls.length === 0` - alongside the
 * final-state assertions, which now actually exercise the buggy path if one
 * is reintroduced - closes that gap.
 */
function trophyDecisionWorld({ matchupId, beforeHome, beforeAway, afterHome, afterAway, weekMatchups, seedTrophies }) {
  const trophyRows = seedTrophies.map((row) => ({ ...row }));
  let nextId = Math.max(0, ...trophyRows.map((row) => row.id)) + 1;
  const deleteCalls = [];
  const insertCalls = [];
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: matchupId, week: 5, final: true, is_playoff: false, home_score: beforeHome, away_score: beforeAway }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: matchupId, home_score: afterHome, away_score: afterAway }],
    })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 101 }] })],
    [/^SELECT pg_advisory_xact_lock/, () => ({ rows: [] })],
    [/^SELECT \* FROM "matchups" WHERE "league_id" = \$1 AND "season" = \$2 AND "week" = \$3 AND "final" = true/, () => ({
      rows: weekMatchups,
    })],
    [/^SELECT "id", "team_id", "data" FROM "trophies"/, () => ({
      rows: trophyRows
        .filter((row) => row.type === 'top_scorer')
        .sort((a, b) => a.team_id - b.team_id)
        .map((row) => ({ id: row.id, team_id: row.team_id, data: row.data })),
    })],
    [/^DELETE FROM "trophies" WHERE "id" = \$1/, (text, params) => {
      deleteCalls.push(params[0]);
      const idx = trophyRows.findIndex((row) => row.id === params[0]);
      if (idx >= 0) trophyRows.splice(idx, 1);
      return { rows: [] };
    }],
    [/^INSERT INTO "trophies"/, (text, params) => {
      insertCalls.push(params);
      const [, teamId, season, week, type, label, data] = params;
      const id = nextId++;
      trophyRows.push({ id, team_id: teamId, season, week, type, label, data: JSON.parse(data) });
      return { rows: [{ id }] };
    }],
    [/^UPDATE "trophies" SET "data" = "data" \|\| \$2::jsonb WHERE "id" = \$1/, (text, params) => {
      const row = trophyRows.find((r) => r.id === params[0]);
      if (row) row.data = { ...row.data, ...JSON.parse(params[1]) };
      return { rows: [] };
    }],
    [/^SELECT "owner_id" FROM "teams" WHERE "id" = \$1/, (text, params) => ({
      rows: [{ owner_id: 1000 + Number(params[0]) }],
    })],
  ]);
  fake.trophyRows = trophyRows;
  fake.deleteCalls = deleteCalls;
  fake.insertCalls = insertCalls;
  return fake;
}

test('#1411: an exact tie for the week high score never moves the trophy off its current (still-tied) holder, regardless of matchup scan order', async (t) => {
  // Risk review (#1411): a single-pass, unordered `>` scan picks whichever
  // tied side the query happens to return last - and matchups are UPDATEd in
  // place every correction pass, so their physical scan order is not stable
  // run to run. Team 10 already holds the trophy at 152; the correction
  // drops them to 150, which exactly ties team 20's 150. Team 10 still ties
  // for the lead, so they must keep the trophy. (See the next test for the
  // mirror case: the incumbent at the HIGHER team_id keeps it too -
  // formal-001 f1.)
  const fake = trophyDecisionWorld({
    matchupId: 1, beforeHome: 152, beforeAway: 90, afterHome: 150, afterAway: 90,
    // Team 20's matchup listed FIRST, so a scan-order-dependent picker would
    // hand the tie to team 20 instead.
    weekMatchups: [
      { id: 2, home_team_id: 20, away_team_id: 21, home_score: 150, away_score: 80 },
      { id: 1, home_team_id: 10, away_team_id: 11, home_score: 150, away_score: 90 },
    ],
    seedTrophies: [
      { id: 501, team_id: 10, season: 2026, week: 5, type: 'top_scorer', label: 'Top Scorer', data: { points: 152 } },
    ],
  });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => ({}));
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => ({}));

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(fake.deleteCalls.length, 0, 'the tied, already-correct leader must never be deleted');
  const topScorers = fake.trophyRows.filter((row) => row.type === 'top_scorer');
  assert.equal(topScorers.length, 1);
  assert.equal(topScorers[0].team_id, 10, 'team 10 keeps it - it still ties for the corrected week high');
  assert.equal(topScorers[0].data.points, 150, 'stored points reflect the corrected (tied) total');
});

test('#1411 (formal-001 f1): the mirror case - an incumbent at the HIGHER team_id also keeps the trophy on a tie, never demoted for a fresh tiebreak', async (t) => {
  // formal-001 f1: awardWeeklyTrophies' own first-award tiebreak is unstable
  // scan order, not team_id - so the incumbent a tie produced is not
  // reliably the lower team_id. Team 20 already holds the trophy at 152; the
  // correction drops them to 150, tying team 10's 150. A tiebreak that always
  // resolved ties by team_id ASC (regardless of who already holds it) would
  // wrongly hand this to team 10 and DELETE team 20's still-correct trophy.
  const fake = trophyDecisionWorld({
    matchupId: 2, beforeHome: 152, beforeAway: 80, afterHome: 150, afterAway: 80,
    weekMatchups: [
      { id: 1, home_team_id: 10, away_team_id: 11, home_score: 150, away_score: 90 },
      { id: 2, home_team_id: 20, away_team_id: 21, home_score: 150, away_score: 80 },
    ],
    seedTrophies: [
      { id: 501, team_id: 20, season: 2026, week: 5, type: 'top_scorer', label: 'Top Scorer', data: { points: 152 } },
    ],
  });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => ({}));
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => ({}));

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(fake.deleteCalls.length, 0, 'the tied, already-correct leader must never be deleted');
  const topScorers = fake.trophyRows.filter((row) => row.type === 'top_scorer');
  assert.equal(topScorers.length, 1);
  assert.equal(topScorers[0].team_id, 20, 'team 20 (the higher team_id) keeps it - it still ties for the corrected week high');
  assert.equal(topScorers[0].data.points, 150, 'stored points reflect the corrected (tied) total');
});

test('#1411 (formal-001 f2): a team\'s week score is its highest single matchup appearance, never the sum across two appearances', async (t) => {
  // formal-001 f2: matchups' unique key is only per home_team_id, so a team
  // can legally appear in two final matchups the same week. awardWeeklyTrophies
  // takes each team's single highest side value, never a sum. Team 10 appears
  // twice at 110 each (sum 220, correct value 110); team 20 appears once at
  // 150 and already holds the trophy. A summing reconcile would treat team 10
  // as a fictitious 220 and DELETE team 20's still-correct trophy in team 10's
  // favor.
  const fake = trophyDecisionWorld({
    // An unrelated matchup in the same week is what the correction actually
    // changed - team 10 and team 20's own scores below are untouched by it.
    matchupId: 4, beforeHome: 90, beforeAway: 30, afterHome: 92, afterAway: 30,
    weekMatchups: [
      { id: 1, home_team_id: 10, away_team_id: 30, home_score: 110, away_score: 20 },
      { id: 2, home_team_id: 40, away_team_id: 10, home_score: 95, away_score: 110 },
      { id: 3, home_team_id: 20, away_team_id: 50, home_score: 150, away_score: 60 },
    ],
    seedTrophies: [
      { id: 501, team_id: 20, season: 2026, week: 5, type: 'top_scorer', label: 'Top Scorer', data: { points: 150 } },
    ],
  });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => ({}));
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => ({}));

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  // Unlike the tie tests (152 seeded -> 150 asserted, which only passes if
  // the UPDATE actually ran), this test's seed already equals every
  // assertion below - so it would pass just as well if the reconcile never
  // ran at all. Assert it actually read the trophies table once, so a future
  // change that made the reconcile a silent no-op couldn't turn this green
  // for the wrong reason (risk re-review nit).
  assert.equal(
    fake.matching(/^SELECT "id", "team_id", "data" FROM "trophies"/).length, 1,
    'the reconcile actually ran and read the existing trophy'
  );
  assert.equal(fake.deleteCalls.length, 0, 'team 20 still has the true (non-summed) week high and must never be deleted');
  assert.equal(fake.insertCalls.length, 0, 'no new award is due - team 20 already correctly holds it');
  const topScorers = fake.trophyRows.filter((row) => row.type === 'top_scorer');
  assert.equal(topScorers.length, 1);
  assert.equal(topScorers[0].team_id, 20, 'team 20 keeps it - team 10\'s true week score (110) never outranks it');
  assert.equal(topScorers[0].data.points, 150, 'stored points are team 20\'s real score, not team 10\'s summed 220');
});

test('#1411: a correction that changes no scores leaves the trophies table untouched', async (t) => {
  const fake = createFakePool([
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({ rows: [{ owner_id: 101, season_status: 'regular' }] })],
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: 90, away_score: 80 }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 90, away_score: 80 }], // unchanged
    })],
  ]);
  fake.install(t);
  stubScoring(t);
  const reconcile = t.mock.method(trophySvc, 'reconcileWeeklyHighScoreTrophy', async () => {
    throw new Error('must not be called for a no-op correction');
  });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.deepEqual(outcome.changes, []);
  assert.equal(reconcile.mock.calls.length, 0, 'no score movement means no trophy reconcile');
  assert.equal(fake.calls.some((c) => /"trophies"/.test(c.text)), false);
  fake.assertClean();
});

test('#1411: season-level trophies for the league are unchanged by a weekly high score reconcile', async (t) => {
  const seasonTrophy = { id: 900, team_id: 10, season: 2026, week: 0, type: 'champion', label: '2026 League Champion', data: {} };
  const fake = trophyReconcileWorld({
    beforeHome: 100, beforeAway: 80, afterHome: 90, afterAway: 115,
    seedTrophies: [
      { id: 501, team_id: 10, season: 2026, week: 5, type: 'top_scorer', label: 'Top Scorer', data: { points: 100 } },
      seasonTrophy,
    ],
  });
  fake.install(t);
  stubScoring(t);
  t.mock.method(montecarlo, 'computeLeagueOdds', async () => ({}));
  t.mock.method(recapSvc, 'computeAndStoreWeeklyRecap', async () => ({}));

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  const stillThere = fake.trophyRows.find((row) => row.id === 900);
  assert.ok(stillThere, 'the season-level trophy row was never deleted');
  assert.deepEqual(stillThere, seasonTrophy, 'and never mutated');
});

test('#1411: a weekly high score trophy reconcile failure is logged and never blocks the correction pass', async (t) => {
  const fake = correctionRecapWorld({ beforeHome: 90, beforeAway: 80, afterHome: 115, afterAway: 80 });
  fake.install(t);
  stubScoring(t);
  t.mock.method(trophySvc, 'reconcileWeeklyHighScoreTrophy', async () => { throw new Error('trophy reconcile boom'); });
  const logs = [];
  t.mock.method(console, 'error', (...args) => { logs.push(args); });

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1, 'the correction pass still completes');
  assert.equal(
    fake.matching(/INSERT INTO "transactions"/).filter((c) => c.params[2] === 'stat_correction').length,
    1,
    'and the log/notify step still completed'
  );
  const logged = logs.find((l) => util.format(...l).includes('weekly high score trophy reconcile failed'));
  assert.ok(logged, 'the trophy reconcile failure is logged');
});

test('resyncPriorWeeks returns the weeks whose sync threw as failed and still corrects the others (#1674)', async (t) => {
  stubLeagues(t, [
    { id: 1, current_season: 2026, current_week: 4 },
    { id: 2, current_season: 2026, current_week: 5 },
  ]);
  stubCaches(t);
  t.mock.method(nflverse, 'correctWeekFromNflverse', async ({ week }) => {
    if (week === 3) throw new Error('nflverse 503');
    return { playersUpdated: 1 };
  });
  // Silences the logged week-3 nflverse 503 ('stat correction: sync failed', correction.service), not a Settle follow-up step failure.
  t.mock.method(console, 'error', () => {});

  const out = await correctionSvc.resyncPriorWeeks();

  assert.deepEqual(out.failed, [{ season: 2026, week: 3, error: 'nflverse 503' }]);
  assert.deepEqual(out.invalidated, [{ season: 2026, fromWeek: 5, deletedRuns: 2 }], 'the healthy week still ran');
});

test('resyncPriorWeeks reports no failed weeks on a clean pass (#1674)', async (t) => {
  stubLeagues(t, [{ id: 1, current_season: 2026, current_week: 4 }]);
  stubCaches(t);
  const out = await correctionSvc.resyncPriorWeeks();
  assert.deepEqual(out.failed, []);
});

// runStatCorrections is the Sync run body the scheduler gates (see
// scheduler.projectionRefill.test.js for the gate). Driven here against the
// fake pool: the recorded data_sync_runs row carries the outcome and
// detail.reason.
const NOW = new Date('2026-09-22T14:00:00Z');

function recordedRuns(t) {
  const runs = [];
  createFakePool([
    [/^INSERT INTO "data_sync_runs"/, (text, params) => {
      runs.push({ job: params[0], ok: params[2], detail: JSON.parse(params[3]) });
      return { rows: [] };
    }],
  ]).install(t);
  return runs;
}

test('runStatCorrections records an ok row with the UTC day and the summary', async (t) => {
  t.mock.method(correctionSvc, 'resyncPriorWeeks', async () => ({ corrected: [{ leagueId: 1 }], invalidated: [] }));
  const runs = recordedRuns(t);

  const result = await correctionSvc.runStatCorrections({ now: NOW });

  assert.deepEqual(result, { corrected: 1, invalidated: [] });
  assert.equal(runs.length, 1);
  assert.equal(runs[0].job, 'stat-corrections');
  assert.equal(runs[0].ok, true);
  assert.deepEqual(runs[0].detail, { day: '2026-09-22', corrected: 1, invalidated: [] });
});

test('runStatCorrections records write_failed and rethrows when the pass throws', async (t) => {
  t.mock.method(correctionSvc, 'resyncPriorWeeks', async () => { throw new Error('cache maintenance failed'); });
  const runs = recordedRuns(t);

  await assert.rejects(correctionSvc.runStatCorrections({ now: NOW }), /cache maintenance failed/);

  assert.equal(runs.length, 1);
  assert.equal(runs[0].ok, false);
  assert.equal(runs[0].detail.reason, 'write_failed');
});

test('runStatCorrections returns the partial result, with a write_failed row, when some weeks failed', async (t) => {
  const failedWeeks = [{ season: 2026, week: 3 }];
  t.mock.method(correctionSvc, 'resyncPriorWeeks', async () => ({ corrected: [], invalidated: [], failed: failedWeeks }));
  const runs = recordedRuns(t);

  const result = await correctionSvc.runStatCorrections({ now: NOW });

  assert.deepEqual(result, { corrected: 0, invalidated: [], failedWeeks });
  assert.equal(runs.length, 1);
  assert.equal(runs[0].ok, false);
  assert.equal(runs[0].detail.reason, 'write_failed');
  assert.deepEqual(runs[0].detail.failedWeeks, failedWeeks);
});

// ---- #2547: seeds are locked, so a regular-season correction mid-playoffs is told, not applied --

/** One final regular-season matchup whose score moves; the League's phase is the variable. */
function seededBracketCorrectionWorld(seasonStatus, seeded = true) {
  return createFakePool([
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 14, final: true, is_playoff: false, home_score: 90, away_score: 80 }],
    })],
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 70, away_score: 80 }],
    })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [] })],
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({
      rows: [{ owner_id: 100, season_status: seasonStatus }],
    })],
    [/^SELECT 1 FROM "playoff_seeds"/, () => ({ rows: seeded ? [{ '?column?': 1 }] : [] })],
    [/FROM "league_commissioners"/, () => ({
      rows: [{ user_id: 202, username: 'deputy', teamId: 42, teamName: 'Deputy FC' }],
    })],
    [/^INSERT INTO "(transactions|notifications)"/, () => ({ rows: [] })],
  ]);
}

const lockedSeedAlerts = (fake) => fake.matching(/INSERT INTO "notifications"/)
  .filter((c) => /seeds are locked/.test(c.params[3]))
  .map((c) => c.params[0]);

test('#2547: a final regular-season correction during the playoffs alerts every commissioner', async (t) => {
  const fake = seededBracketCorrectionWorld('playoffs');
  fake.install(t);
  stubScoring(t);
  t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 14 });

  assert.deepEqual(lockedSeedAlerts(fake).sort((a, b) => a - b), [100, 202]);
  fake.assertClean();
});

test('#2547: the same correction before the bracket exists sends no seed alert', async (t) => {
  const fake = seededBracketCorrectionWorld('regular');
  fake.install(t);
  stubScoring(t);
  t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 14 });

  assert.deepEqual(lockedSeedAlerts(fake), []);
  fake.assertClean();
});

test('#2547: a League in its playoffs with no stored seeds gets no locked-seeds alert', async (t) => {
  const fake = seededBracketCorrectionWorld('playoffs', false);
  fake.install(t);
  stubScoring(t);
  t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 14 });

  assert.deepEqual(lockedSeedAlerts(fake), []);
  assert.equal(fake.matching(/SELECT 1 FROM "playoff_seeds"/).length, 1, 'the probe ran and found no seeds');
  fake.assertClean();
});

// ---- #2602: a Stat correction commits with its notice ----------------------
//
// The re-score, the stat_correction feed entry, the League notice and the
// commissioner alerts are ONE transaction, or none of them. These tests drive
// the REAL scoring seam - nothing here stubs scoreMatchupsInTransaction - so
// the Matchup score UPDATEs land in the same call log as the log/notice writes
// and a test can tell which transaction each one belongs to.

/**
 * One final matchup scored for real: empty lineups price both sides at 0, so
 * the re-score moves the before-snapshot's 90 to 0. `logInsert` is the
 * stat_correction feed write, so a test can make it throw and watch the whole
 * correction roll back.
 */
function correctionTransactionWorld({ before = 90, logInsert = () => ({ rows: [] }) } = {}) {
  return createFakePool([
    // The before snapshot: FOR UPDATE on the week's Matchup rows.
    [/^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 5, final: true, is_playoff: false, home_score: before, away_score: 80 }],
    })],
    // --- scoreMatchupsInTransaction ---------------------------------------
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1/, () => ({
      rows: [{ id: 7, scoring_preset: 'half_ppr', best_ball: false, roster_positions: null }],
    })],
    [/^SELECT \* FROM "matchups"/, () => ({
      rows: [{
        id: 1, league_id: 7, season: 2026, week: 5, final: true,
        home_team_id: 1, away_team_id: 2, home_score: '90', away_score: '80', score_overridden: false,
      }],
    })],
    [/FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^UPDATE "matchups" SET "home_score"/, () => ({ rows: [] })],
    // --- the after snapshot ------------------------------------------------
    [/^SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 0, away_score: 80 }],
    })],
    // --- the correction's own record ---------------------------------------
    [/^INSERT INTO "transactions"/, logInsert],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 101 }] })],
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/^SELECT "owner_id", "season_status" FROM "leagues"/, () => ({
      rows: [{ owner_id: 101, season_status: 'regular' }],
    })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
}

/** The calls between the first BEGIN and the statement that closes it. */
function openTransaction(fake) {
  const begin = fake.calls.findIndex((call) => call.text === 'BEGIN');
  const end = fake.calls.findIndex((call, index) => index > begin && /^(COMMIT|ROLLBACK)$/.test(call.text));
  return { begin, end, closing: fake.calls[end] ? fake.calls[end].text : null, inside: fake.calls.slice(begin + 1, end) };
}

test('#2602: a failed stat_correction log INSERT rolls the re-scored Matchups back with it', async (t) => {
  const fake = correctionTransactionWorld({ logInsert: () => { throw new Error('log insert failed'); } });
  fake.install(t);
  t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});
  installRecordingBroadcast(t);

  await assert.rejects(
    settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 }),
    /log insert failed/
  );

  const { begin, closing, inside } = openTransaction(fake);
  assert.ok(begin >= 0, 'the correction runs in a transaction');
  assert.equal(closing, 'ROLLBACK', 'the failed correction rolls back, never commits');
  assert.equal(fake.calls.filter((c) => c.text === 'COMMIT').length, 0, 'no COMMIT anywhere');
  assert.equal(
    fake.calls.filter((c) => c.text === 'BEGIN').length,
    1,
    'one BEGIN: the re-score shares the correction transaction'
  );

  const scoreWrites = inside.filter((c) => /^UPDATE "matchups" SET "home_score"/.test(c.text));
  const logWrites = inside.filter((c) => /^INSERT INTO "transactions"/.test(c.text));
  assert.equal(scoreWrites.length, 1, 'the Matchup score UPDATE is inside that transaction');
  assert.equal(logWrites.length, 1, 'and so is the failed log INSERT');
  assert.deepEqual(
    [...scoreWrites, ...logWrites].map((c) => c.via),
    ['client', 'client'],
    'both ride the transaction client'
  );
  fake.assertClean();
});

test('#2602: a committed correction writes the scores, the log and the notice in one transaction, and announces only after the COMMIT', async (t) => {
  const fake = correctionTransactionWorld();
  fake.install(t);
  t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});
  const recorder = installRecordingBroadcast(t);
  const record = recorder.scoresUpdated;
  let announcedAt = -1;
  recorder.scoresUpdated = (leagueId, payload) => {
    announcedAt = fake.calls.length;
    return record(leagueId, payload);
  };

  const outcome = await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  assert.equal(outcome.changes.length, 1, 'the moved score is reported');
  const { begin, end, closing, inside } = openTransaction(fake);
  assert.ok(begin >= 0, 'the correction runs in a transaction');
  assert.equal(closing, 'COMMIT');
  assert.equal(fake.calls.filter((c) => c.text === 'BEGIN').length, 1, 'one BEGIN for the whole correction');
  assert.equal(fake.calls.filter((c) => c.text === 'COMMIT').length, 1, 'one COMMIT for the whole correction');

  const written = (re) => inside.filter((c) => re.test(c.text));
  assert.equal(written(/^UPDATE "matchups" SET "home_score"/).length, 1, 'the re-scored Matchup is inside it');
  assert.equal(written(/^INSERT INTO "transactions"/).length, 1, 'so is the stat_correction feed entry');
  assert.equal(written(/^INSERT INTO "notifications"/).length, 1, 'and the League notice');
  assert.ok(
    [...written(/^UPDATE "matchups" SET "home_score"/), ...written(/^INSERT INTO "transactions"/), ...written(/^INSERT INTO "notifications"/)]
      .every((c) => c.via === 'client'),
    'all three ride the transaction client'
  );
  assert.ok(announcedAt > end, 'the scores:updated announcement waits for the COMMIT, never rides the transaction');
  assert.equal(recorder.calls.filter((c) => c.method === 'scoresUpdated').length, 1, 'exactly one announcement');
  fake.assertClean();
});

test('#2602: the before read takes FOR UPDATE on the week\'s Matchup rows inside that transaction', async (t) => {
  const fake = correctionTransactionWorld();
  fake.install(t);
  t.mock.method(settleFollowUpSvc, 'settleFollowUp', async () => {});
  installRecordingBroadcast(t);

  await settleSvc.correctWeek({ leagueId: 7, season: 2026, week: 5 });

  const { inside } = openTransaction(fake);
  const beforeRead = inside.find((c) => /^SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/.test(c.text));
  assert.ok(beforeRead, 'the snapshot is taken inside the transaction');
  assert.equal(beforeRead.via, 'client', 'on the transaction client, not the pool');
  assert.match(beforeRead.text, /FROM "matchups".*FOR UPDATE$/, 'and it row-locks the week so a live re-score cannot slip in behind it');
  fake.assertClean();
});
