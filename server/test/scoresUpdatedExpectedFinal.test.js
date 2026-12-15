const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, select, update } = require('./helpers/fakePool');
const { installRecordingBroadcast } = require('./helpers/recordingBroadcast');
const { setDraftRoomBroadcast, peekDraftRoomBroadcast } = require('../modules/draftRoomBroadcast');
const { scoreMatchups } = require('../services/matchupScoring.service');
const expectedFinalService = require('../services/expectedFinal.service');
const { normalCdf } = require('../services/winProbability');

/**
 * The live score pass emits `scores:updated` with each matchup's fresh
 * scores. Each side's expected final and players remaining ride the same
 * event, computed after the pass commits (from the stats it just wrote),
 * only for matchups still open, and best-effort: a producer miss leaves the
 * four fields null and the scores still go out.
 */

const LEAGUE_ID = 5;
const SEASON = 2026;
const WEEK = 8;
const LEAGUE = { id: LEAGUE_ID, scoring_preset: 'half_ppr', best_ball: false, roster_positions: null };

const OPEN = { id: 70, league_id: LEAGUE_ID, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false };
const DONE = { id: 71, league_id: LEAGUE_ID, season: SEASON, week: WEEK, home_team_id: 30, away_team_id: 40, final: true };

function scoringPool({ matchups, extra = [] }) {
  return createFakePool([
    ...extra,
    [select('leagues'), () => ({ rows: [{ ...LEAGUE }] })],
    [select('matchups'), () => ({ rows: matchups.map((m) => ({ ...m })) })],
    // Every team scores 0 this pass: no starter rows with stats.
    [/FROM "lineup_entries"/, () => ({ rows: [] })],
    [/FROM "roster_tenures"/, () => ({ rows: [] })],
    [update('matchups'), () => ({ rows: [], rowCount: 1 })],
  ]);
}

// The pass now emits through the one Draft room broadcast adapter (#765), read
// via getDraftRoomBroadcast(); the recording broadcast captures each adapter
// call as { method, leagueId, payload }. `scoresUpdated` is the method, and the
// wire name `scores:updated` is now the adapter's secret, so the service test
// asserts by MEANING (the method) rather than by wire name.
function captureEmits(t) {
  return installRecordingBroadcast(t).calls;
}

test('scores:updated carries each open side\'s expected final and players remaining; a final matchup carries null', async (t) => {
  const producerCalls = [];
  const fake = scoringPool({ matchups: [OPEN, DONE] }).install(t);
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async (args) => {
    // The producer reads on the pool. By the time it runs, the pass has
    // committed and handed its own connection back, so a pass never holds
    // two connections at once.
    fake.assertClean();
    producerCalls.push(args);
    // starters carry the per-game classification the status is read from: a
    // game in progress on the home side makes this matchup live.
    return new Map([
      [10, { expectedFinal: 112.6, playersRemaining: 3, yetToPlay: 1, varianceRemaining: 100, uncertainStartersWithoutInterval: 0, starters: [{ gameState: 'in_progress' }, { gameState: 'final' }, { gameState: 'scheduled' }] }],
      [20, { expectedFinal: 88.05, playersRemaining: 1, yetToPlay: 0, varianceRemaining: 44, uncertainStartersWithoutInterval: 0, starters: [{ gameState: 'final' }] }],
    ]);
  });
  const emitted = captureEmits(t);

  const { scored } = await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK });

  const open = scored.find((s) => s.matchupId === 70);
  assert.equal(open.homeExpectedFinal, 112.6);
  assert.equal(open.awayExpectedFinal, 88.05);
  assert.equal(open.homePlayersRemaining, 3);
  assert.equal(open.awayPlayersRemaining, 1);
  assert.equal(open.homeYetToPlay, 1);
  assert.equal(open.awayYetToPlay, 0);
  assert.equal(open.status, 'live');
  // Win probability v2 rides the same entry: Phi(margin / sigma), sigma the root of the two variances left.
  assert.equal(open.homeWinProbability, normalCdf((112.6 - 88.05) / 12));
  const done = scored.find((s) => s.matchupId === 71);
  assert.equal(done.homeWinProbability, null);
  assert.equal(done.homeExpectedFinal, null);
  assert.equal(done.awayExpectedFinal, null);
  assert.equal(done.homePlayersRemaining, null);
  assert.equal(done.awayPlayersRemaining, null);
  assert.equal(done.homeYetToPlay, null);
  assert.equal(done.awayYetToPlay, null);
  // A final matchup is settled: its status is final, not a phase of open play.
  assert.equal(done.status, 'final');
  // The producer was asked once, for the open matchup's teams only, under the league row.
  assert.equal(producerCalls.length, 1);
  assert.deepEqual(producerCalls[0].teamIds, [10, 20]);
  assert.equal(producerCalls[0].league.id, LEAGUE_ID);
  assert.equal(producerCalls[0].week, WEEK);
  // The same entries went out on the socket, now through the adapter's
  // scoresUpdated method (the wire name is the adapter's secret). status rides
  // each emitted entry, asserted by adapter METHOD, never the wire name (ADR 0025).
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].method, 'scoresUpdated');
  assert.deepEqual(emitted[0].payload.scored, scored);
  const emittedOpen = emitted[0].payload.scored.find((s) => s.matchupId === 70);
  const emittedDone = emitted[0].payload.scored.find((s) => s.matchupId === 71);
  assert.equal(emittedOpen.status, 'live');
  assert.equal(emittedDone.status, 'final');
});

test('a producer failure leaves the four fields null and the scores still go out', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async () => {
    throw new Error('run store down');
  });
  scoringPool({ matchups: [OPEN] }).install(t);
  const emitted = captureEmits(t);

  const { scored } = await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK });

  assert.equal(scored[0].homeScore, 0);
  assert.equal(scored[0].homeExpectedFinal, null);
  assert.equal(scored[0].awayPlayersRemaining, null);
  // The status could not be computed, so it is stated as unknown (null), never
  // asserted as scheduled beside a fresh score (ADR 0030, F1).
  assert.equal(scored[0].status, null);
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].payload.scored[0].status, null);
});

test('a settle pass never asks for expected finals: the week as played is its score', async (t) => {
  const producerCalls = [];
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async (args) => {
    producerCalls.push(args);
    return new Map();
  });
  scoringPool({ matchups: [OPEN] }).install(t);
  captureEmits(t);

  await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK, settle: true });

  assert.deepEqual(producerCalls, []);
});

test('scoreMatchups emits exactly one scoresUpdated carrying leagueId/season/week/scored/plays; plays pass through (#765)', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async () => new Map());
  scoringPool({ matchups: [OPEN] }).install(t);
  const emitted = captureEmits(t);

  const plays = [{ playerId: 3, type: 'passing', isTouchdown: true }];
  const { scored } = await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK, plays });

  assert.equal(emitted.length, 1);
  const rec = emitted[0];
  assert.equal(rec.method, 'scoresUpdated');
  assert.equal(rec.leagueId, LEAGUE_ID);
  assert.equal(rec.payload.leagueId, LEAGUE_ID);
  assert.equal(rec.payload.season, SEASON);
  assert.equal(rec.payload.week, WEEK);
  assert.deepEqual(rec.payload.scored, scored);
  assert.deepEqual(rec.payload.plays, plays);
});

test('scoreMatchups strips the server-side statsBefore/statsAfter from the plays it emits', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async () => new Map());
  scoringPool({ matchups: [OPEN] }).install(t);
  const emitted = captureEmits(t);

  const play = { playerId: 3, type: 'passing', isTouchdown: true };
  await scoreMatchups({
    leagueId: LEAGUE_ID, season: SEASON, week: WEEK,
    plays: [{ ...play, statsBefore: {}, statsAfter: { passingTDs: 1 } }],
  });

  assert.deepEqual(emitted[0].payload.plays, [play]);
});

test('scoreMatchups defaults plays to an empty array when the caller passes none (#765)', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async () => new Map());
  scoringPool({ matchups: [OPEN] }).install(t);
  const emitted = captureEmits(t);

  await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK });

  assert.equal(emitted.length, 1);
  assert.deepEqual(emitted[0].payload.plays, []);
});

test('with no broadcast registered, scoreMatchups rejects with the not-initialised error, not a silent drop (ruling 2, #765)', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async () => new Map());
  scoringPool({ matchups: [OPEN] }).install(t);
  // Explicitly clear the process registration for this pass and restore it after.
  // The scores are already committed when the emit runs, so the throw proves the
  // configuration error is loud (ADR 0025) rather than a quiet if-broadcast path.
  const prior = peekDraftRoomBroadcast();
  setDraftRoomBroadcast(null);
  t.after(() => setDraftRoomBroadcast(prior));

  await assert.rejects(
    scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK }),
    /not initialised/
  );
});

// ---------------------------------------------------------------------------
// Win probability v2's shadow record: the pass records v2 for its open
// matchups, best-effort, and only the home share rides the socket.
// ---------------------------------------------------------------------------

const liveProducer = async () => new Map([
  [10, { expectedFinal: 112.6, playersRemaining: 3, varianceRemaining: 150, starters: [{ gameState: 'in_progress' }] }],
  [20, { expectedFinal: 88.05, playersRemaining: 1, varianceRemaining: 50, starters: [{ gameState: 'final' }] }],
]);

test('a live pass records one shadow row for each open matchup, and the emit carries v2\'s home share and none of its workings', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', liveProducer);
  const inserts = [];
  scoringPool({
    matchups: [OPEN, DONE],
    extra: [[/INSERT INTO "win_probability_shadow"/, (text, params) => { inserts.push(params); return { rows: [] }; }]],
  }).install(t);
  const emitted = captureEmits(t);

  await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK });

  assert.equal(inserts.length, 1);
  // league_id and matchup_id lead the column list: the open matchup only.
  assert.deepEqual(inserts[0].slice(0, 2), [LEAGUE_ID, 70]);
  for (const entry of emitted[0].payload.scored) {
    assert.deepEqual(Object.keys(entry).filter((key) => /variance|probability|sigma/i.test(key)), ['homeWinProbability']);
  }
  const open = emitted[0].payload.scored.find((s) => s.matchupId === 70);
  assert.equal(open.homeWinProbability, normalCdf((112.6 - 88.05) / Math.sqrt(200)));
});

test('a shadow write failure never blocks the scores or the emit', async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', liveProducer);
  scoringPool({
    matchups: [OPEN],
    extra: [[/INSERT INTO "win_probability_shadow"/, () => { throw new Error('relation "win_probability_shadow" does not exist'); }]],
  }).install(t);
  const emitted = captureEmits(t);

  const { scored } = await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK });

  assert.equal(scored[0].homeExpectedFinal, 112.6);
  assert.equal(scored[0].status, 'live');
  assert.equal(emitted.length, 1);
});

test('a stalled shadow write never holds up the pass: scoreMatchups returns without waiting for it', { timeout: 5000 }, async (t) => {
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', liveProducer);
  scoringPool({
    matchups: [OPEN],
    extra: [[/INSERT INTO "win_probability_shadow"/, () => new Promise(() => {})]], // never settles
  }).install(t);
  const emitted = captureEmits(t);

  const { scored } = await scoreMatchups({ leagueId: LEAGUE_ID, season: SEASON, week: WEEK });

  assert.equal(scored[0].status, 'live');
  assert.equal(emitted.length, 1);
});
