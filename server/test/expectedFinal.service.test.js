const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const projectionService = require('../services/projection.service');
const {
  expectedFinalForStarter,
  gameStateFor,
  expectedFinalsForWeek,
  statusForMatchup,
  attachExpectedFinals,
} = require('../services/expectedFinal.service');
const { winProbabilityV2 } = require('../services/winProbability');

/**
 * Expected final (CONTEXT.md): projection before kickoff, points plus the
 * projection times the game time left while in progress, points alone once
 * final; a team's is
 * the sum over its starters; players remaining counts starters whose game
 * has not finished. The service is the one producer behind the matchup
 * list, the matchup detail and the live-score socket event.
 */

// ---------------------------------------------------------------------------
// Pure rules
// ---------------------------------------------------------------------------

test('a starter is his projection before kickoff, his points plus his projection for the time left in progress, his points when final', () => {
  assert.equal(expectedFinalForStarter({ projection: 18.4, points: 0, gameState: 'scheduled' }), 18.4);
  // Quiet at the half: half his projection is still to come, not all of it.
  assert.equal(expectedFinalForStarter({ projection: 18.4, points: 6.1, gameState: 'in_progress', gameFraction: 0.5 }), 15.3);
  // Exploded early: the time left still adds its share.
  assert.equal(expectedFinalForStarter({ projection: 18.4, points: 27.3, gameState: 'in_progress', gameFraction: 0.25 }), 31.9);
  // #1999, matchup 128: Bo Nix at Q2 14:21 (44.35 of 60 minutes left), 2.4
  // points on a 17.54 projection, no longer counts the whole 17.54.
  assert.equal(
    expectedFinalForStarter({ projection: 17.54, points: 2.4, gameState: 'in_progress', gameFraction: 44.35 / 60 }),
    Math.round((2.4 + 17.54 * (44.35 / 60)) * 100) / 100,
  );
  // An in-progress game with no fraction given reads as half left, the
  // least-committal guess (gameFractionRemaining's own default).
  assert.equal(expectedFinalForStarter({ projection: 10, points: 2, gameState: 'in_progress' }), 7);
  // Final: whatever he scored, even below projection.
  assert.equal(expectedFinalForStarter({ projection: 18.4, points: 9.9, gameState: 'final' }), 9.9);
  // A starter ruled out (projection 0) and not yet final contributes nothing.
  assert.equal(expectedFinalForStarter({ projection: 0, points: 0, gameState: 'scheduled' }), 0);
});

test('game state: the live table wins, kickoff decides with no row, points prove a game began, bye is final', () => {
  const now = '2026-10-25T18:00:00.000Z';
  const before = '2026-10-25T20:15:00.000Z';
  const past = '2026-10-25T17:00:00.000Z';
  assert.equal(gameStateFor({ liveStatus: 'final', kickoffAt: before, onBye: false, points: 0, now }), 'final');
  assert.equal(gameStateFor({ liveStatus: 'in_progress', kickoffAt: before, onBye: false, points: 0, now }), 'in_progress');
  assert.equal(gameStateFor({ liveStatus: 'scheduled', kickoffAt: past, onBye: false, points: 0, now }), 'scheduled');
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: before, onBye: false, points: 0, now }), 'scheduled');
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: past, onBye: false, points: 0, now }), 'in_progress');
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: null, onBye: false, points: 0, now }), 'scheduled');
  // Points on the board with a stale 'scheduled' row: the game began.
  assert.equal(gameStateFor({ liveStatus: 'scheduled', kickoffAt: before, onBye: false, points: 4.2, now }), 'in_progress');
  // A bye has no game to wait for.
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: null, onBye: true, points: 0, now }), 'final');
  // No live row and kickoff long past: the game is over, whatever the
  // points say. Five hours is the bound; four hours fifty-nine is still on.
  const longAgo = '2026-10-25T12:59:00.000Z';
  const justUnder = '2026-10-25T13:00:01.000Z';
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: longAgo, onBye: false, points: 0, now }), 'final');
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: longAgo, onBye: false, points: 17.2, now }), 'final');
  assert.equal(gameStateFor({ liveStatus: null, kickoffAt: justUnder, onBye: false, points: 0, now }), 'in_progress');
  // A live row saying in progress outranks the schedule's clock.
  assert.equal(gameStateFor({ liveStatus: 'in_progress', kickoffAt: longAgo, onBye: false, points: 0, now }), 'in_progress');
});

// ---------------------------------------------------------------------------
// expectedFinalsForWeek against the fake pool
// ---------------------------------------------------------------------------

const SEASON = 2026;
const WEEK = 8;
const NOW = '2026-10-25T18:30:00.000Z'; // Sunday, after the 17:00Z kickoffs
const LEAGUE = { id: 5, scoring_preset: 'half_ppr', best_ball: false };

// Team 10: QB (Chiefs, final, 22.5 actual), RB (Bills, in progress, 4.0 so
// far, proj 14.0), WR (Eagles, not kicked off, proj 11.3).
// Team 20: RB on bye (proj 9.0 counts 0, final), K ruled Out (proj 8.0
// counts 0, game in progress with no points).
const STARTERS = [
  { team_id: 10, player_id: 1, position: 'QB', nfl_team: 'KC', injury_status: null, stats: { passingYards: 562.5 } }, // 22.5
  { team_id: 10, player_id: 2, position: 'RB', nfl_team: 'BUF', injury_status: 'Q', stats: { rushingYards: 40 } }, // 4.0
  { team_id: 10, player_id: 3, position: 'WR', nfl_team: 'Philadelphia Eagles', injury_status: null, stats: null },
  { team_id: 20, player_id: 4, position: 'RB', nfl_team: 'Ghosts', injury_status: null, stats: null }, // no game this week
  { team_id: 20, player_id: 5, position: 'K', nfl_team: 'DAL', injury_status: 'O', stats: null },
];
// ADR 0061: availability is the Weekly projection result's Start verdict, never
// a fact of the lineup row. A fixture entry carries the run's stored
// Availability input (`availability`), and the stand-in result derives the
// verdict from it the way the real read does.
const BYE = { available: false, activeProbability: 0, reason: 'bye', status: null };
const OUT = { available: false, activeProbability: 0, reason: 'out', status: 'O' };
const SUSPENDED = { available: false, activeProbability: 0, reason: 'suspended', status: null };
const NO_TEAM = { available: false, activeProbability: 0, reason: 'no_team', status: null };
const PRACTICE_SQUAD = { available: false, activeProbability: 0, reason: 'practice_squad', status: null };
const PROJECTIONS = new Map([
  [1, { points: 19.0 }],
  [2, { points: 14.0 }],
  [3, { points: 11.3 }],
  [4, { points: 9.0, availability: BYE }],
  [5, { points: 8.0, availability: OUT }],
]);
const LIVE = [
  { home_team: 'KC', away_team: 'LV', game_status: 'final' },
  { home_team: 'BUF', away_team: 'MIA', game_status: 'in_progress' },
  { home_team: 'DAL', away_team: 'NYG', game_status: 'in_progress' },
  // Eagles: no live row yet; the schedule's 20:25Z kickoff decides.
];
const SCHEDULE = [
  { nfl_team: 'KC', kickoff_at: '2026-10-25T17:00:00.000Z' },
  { nfl_team: 'BUF', kickoff_at: '2026-10-25T17:00:00.000Z' },
  { nfl_team: 'DAL', kickoff_at: '2026-10-25T17:00:00.000Z' },
  { nfl_team: 'PHI', kickoff_at: '2026-10-25T20:25:00.000Z' },
];
// computeByeWeeks reads the whole regular season and answers in the
// caller's own team vocabulary. Every team plays every week except the
// Ghosts, who sit out WEEK: a bye must come from a real one-week gap.
const BYE_ROWS = [];
for (let w = 1; w <= 18; w++) {
  for (const team of ['KC', 'BUF', 'DAL', 'Philadelphia Eagles']) BYE_ROWS.push({ nfl_team: team, week: w });
  if (w !== WEEK) BYE_ROWS.push({ nfl_team: 'Ghosts', week: w });
}

/**
 * `starters` may be an array or a (text, params) => rows function so one
 * fake can answer differently per queried week.
 */
function weekPool(t, { starters = STARTERS, live = LIVE, schedule = SCHEDULE, projections = PROJECTIONS, notHeld = [] } = {}) {
  t.mock.method(projectionService, 'getWeeklyProjections', async () => {
    if (projections instanceof Error) throw projections;
    // A minimal stand-in for the real result object (#1703): just the one
    // accessor `expectedFinalsForWeek` actually calls, `pointsFor`, reading
    // this file's legacy-shaped `{ points }` fixtures.
    return {
      modelVersion: 'test',
      projections,
      pointsFor(id) {
        const entry = projections.get(id);
        if (entry == null) return null;
        const raw = typeof entry === 'object' ? entry.points : entry;
        return Number.isFinite(Number(raw)) ? Number(raw) : null;
      },
      // The distribution accessor win probability v2 reads; fixtures without
      // a band answer none, as a run entry without one would.
      detailFor(id) {
        const entry = projections.get(id);
        if (entry == null || typeof entry !== 'object' || entry.p10 == null) return null;
        return { mean: entry.points, median: entry.points, p10: entry.p10, p90: entry.p90 };
      },
      // The Start verdict, derived from the fixture's stored Availability input
      // by the real read's own accessor.
      startVerdictFor(id) {
        const entry = projections.get(id);
        const availability = (entry && typeof entry === 'object' && entry.availability) || {};
        return projectionService
          .toWeeklyProjectionResult({ projections: new Map([[id, { factors: { availability } }]]) })
          .startVerdictFor(id);
      },
      // #1775: the read-path marker for a Position-baseline row (fixture flag).
      positionBaselineFor(id) {
        const entry = projections.get(id);
        return !!(entry && typeof entry === 'object' && entry.positionBaseline);
      },
    };
  });
  return createFakePool([
    // The fake answers the read's slot predicate the way the table would: a
    // statement that still excludes BENCH rows gets none. This is what binds
    // the #883 WHERE clause change (`!= 'IR'` for every league): restoring the
    // old NOT IN ('BENCH', 'IR') predicate turns the bench cases red.
    [/FROM "lineup_entries"/, (text, params) => {
      const rows = (typeof starters === 'function' ? starters(text, params) : starters).map((r) => ({ on_roster: true, ...r }));
      const excludesBench = /NOT IN \('BENCH'/.test(text);
      return { rows: excludesBench ? rows.filter((r) => r.slot !== 'BENCH') : rows };
    }],
    [/FROM "nfl_games" "ng"/, () => ({ rows: BYE_ROWS })],
    [/FROM "live_game_states"/, () => ({ rows: live })],
    [/FROM "nfl_games" WHERE/, () => ({ rows: schedule })],
    // playersNotHeldAtKickoff's tenure read: the ids settle's filter excludes (#2391).
    [/FROM unnest/, () => ({ rows: notHeld.map((player_id) => ({ player_id })) })],
  ]);
}

// One definition of players remaining (RULINGS Critique 9, spec #2334 AC 6l, ADR 0061): a starter whose NFL game is not
// final and whose availability verdict is not unavailable (Out, IR, suspension, practice squad). Yet to play is the
// narrower count whose game has not started. The client helpers in entities/matchup read the same rule.
test('players remaining and yet to play skip every unavailable starter, whatever the reason, and count the rest', async (t) => {
  const starters = [
    { team_id: 10, player_id: 1, position: 'QB', nfl_team: 'KC', injury_status: null, stats: { passingYards: 562.5 } }, // final
    { team_id: 10, player_id: 2, position: 'RB', nfl_team: 'BUF', injury_status: null, stats: null }, // live
    { team_id: 10, player_id: 3, position: 'WR', nfl_team: 'DAL', injury_status: 'O', stats: null }, // live, Out
    { team_id: 10, player_id: 8, position: 'TE', nfl_team: 'PHI', injury_status: null, stats: null }, // not started, suspended
    { team_id: 10, player_id: 9, position: 'WR', nfl_team: 'PHI', injury_status: 'Q', stats: null }, // not started, Questionable
    { team_id: 10, player_id: 10, position: 'WR', nfl_team: 'DAL', injury_status: null, stats: null }, // live, Out by the verdict alone
  ];
  const projections = new Map([
    [1, { points: 19 }], [2, { points: 14 }], [3, { points: 11.3, availability: OUT }],
    [8, { points: 6, availability: SUSPENDED }], [9, { points: 7 }], [10, { points: 5, availability: OUT }],
  ]);
  const fake = weekPool(t, { starters, projections });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW,
  });
  const home = byTeam.get(10);
  assert.equal(home.playersRemaining, 2); // BUF live, PHI Questionable not started
  assert.equal(home.yetToPlay, 1); // only the Questionable PHI starter has not kicked off
  assert.equal(home.starters.every((s) => !('rawOut' in s)), true);
});

test('with no projection run both counts are null, never a guessed number', async (t) => {
  const fake = weekPool(t, { projections: new Error('projection store down') });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  assert.equal(byTeam.get(10).playersRemaining, null);
  assert.equal(byTeam.get(10).yetToPlay, null);
});

// Win probability v2 (shadow): each team carries the variance its starters
// still have to play, sigma_i^2 (from the p10..p90 band) times the fraction of
// his game left. Final, bye and unavailable starters add none.
test('a team carries its remaining variance: band sigma squared times game time left, starter by starter', async (t) => {
  const band = (points) => ({ points, p10: points - 9, p90: points + 9 }); // 18-point band
  const projections = new Map([[1, band(19)], [2, band(14)], [3, band(11.3)], [4, { ...band(9), availability: BYE }], [5, { ...band(8), availability: OUT }]]);
  const live = [
    { home_team: 'KC', away_team: 'LV', game_status: 'final', quarter: 'Final', time_remaining: null },
    { home_team: 'BUF', away_team: 'MIA', game_status: 'in_progress', quarter: 'Q3', time_remaining: '7:30' },
    { home_team: 'DAL', away_team: 'NYG', game_status: 'in_progress', quarter: 'Q2', time_remaining: '1:00' },
  ];
  const fake = weekPool(t, { projections, live });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  const sigmaSquared = (18 / 2.5631) ** 2;
  // QB final (0) + RB with Q3 7:30 left (22.5 of 60 minutes) + WR not started (all of it).
  const expected = sigmaSquared * (22.5 / 60) + sigmaSquared;
  assert.ok(Math.abs(byTeam.get(10).varianceRemaining - expected) < 1e-9, `home variance ${byTeam.get(10).varianceRemaining}`);
  // Bye starter is final; the Out kicker is unavailable: neither can move the score.
  assert.equal(byTeam.get(20).varianceRemaining, 0);
});

// #1999: the live clock reaches the Expected final, not just the variance. A
// slow starter deep in his game no longer counts his whole projection.
test('an in-progress starter adds only his projection for the game time his live clock says is left', async (t) => {
  const live = [
    { home_team: 'KC', away_team: 'LV', game_status: 'final', quarter: 'Final', time_remaining: null },
    { home_team: 'BUF', away_team: 'MIA', game_status: 'in_progress', quarter: 'Q3', time_remaining: '7:30' },
    { home_team: 'DAL', away_team: 'NYG', game_status: 'in_progress', quarter: 'Q2', time_remaining: '1:00' },
  ];
  const fake = weekPool(t, { live });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  const home = byTeam.get(10);
  // RB: 4.0 so far + 14.0 x 22.5/60 left = 9.25, not his whole 14.0.
  assert.equal(home.starters.find((s) => s.playerId === 2).expectedFinal, 9.25);
  // 22.5 (final) + 9.25 + 11.3 (not started) = 43.05
  assert.equal(home.expectedFinal, 43.05);
});

// #2789: a moved game leaves an orphan row for the same pair, and Postgres may
// return it last. The newest row by last_updated must still set the KC
// starter's status and clock, in either arrival order.
const ORPHAN_KC = { home_team: 'KC', away_team: 'LV', game_status: 'scheduled', quarter: null, time_remaining: null, last_updated: '2026-10-25T16:00:00.000Z' };
const LIVE_KC = { home_team: 'KC', away_team: 'LV', game_status: 'in_progress', quarter: 'Q3', time_remaining: '7:30', last_updated: '2026-10-25T18:00:00.000Z' };
for (const [order, rows] of [['orphan last', [LIVE_KC, ORPHAN_KC]], ['live last', [ORPHAN_KC, LIVE_KC]]]) {
  test(`an orphan live row for the KC game, ${order}, does not set the QB's clock (#2789)`, async (t) => {
    const fake = weekPool(t, { live: rows });
    const byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW });
    const qb = byTeam.get(10).starters.find((s) => s.playerId === 1);
    assert.equal(qb.gameState, 'in_progress');
    assert.equal(qb.gameClock, 'Q3 7:30');
  });
}

test('an available starter with game time left but no projection interval is counted, not silently treated as certain', async (t) => {
  // Player 3 (WR, not kicked off) has a point estimate but no p10/p90; the
  // final QB without one is not counted (nothing left to play), nor are the
  // bye RB and the Out kicker on team 20.
  const projections = new Map([[1, { points: 19 }], [2, { points: 14, p10: 5, p90: 23 }], [3, { points: 11.3 }], [4, { points: 9, availability: BYE }], [5, { points: 8, availability: OUT }]]);
  const fake = weekPool(t, { projections });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  assert.equal(byTeam.get(10).uncertainStartersWithoutInterval, 1);
  assert.equal(byTeam.get(20).uncertainStartersWithoutInterval, 0);
});

test('with no projection run a team carries no remaining variance', async (t) => {
  const fake = weekPool(t, { projections: new Error('projection store down') });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  assert.equal(byTeam.get(10).varianceRemaining, null);
});

test('a team is the sum of its starters across all three phases, with players remaining counted', async (t) => {
  const fake = weekPool(t);
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  const home = byTeam.get(10);
  // 22.5 (final) + 11.0 (4.0 so far + 14.0 x the half a clockless live row reads as left) + 11.3 (not started) = 44.8
  assert.equal(home.expectedFinal, 44.8);
  assert.equal(home.playersRemaining, 2);
  assert.deepEqual(home.starters.map((s) => [s.playerId, s.gameState, s.expectedFinal]), [
    [1, 'final', 22.5],
    [2, 'in_progress', 11],
    [3, 'scheduled', 11.3],
  ]);
  const away = byTeam.get(20);
  // Bye counts 0 and is final; Out counts 0 in progress, nothing to add, and is not remaining.
  assert.equal(away.expectedFinal, 0);
  assert.equal(away.playersRemaining, 0);
  assert.deepEqual(away.starters.map((s) => [s.playerId, s.gameState, s.projection]), [
    [4, 'final', 0],
    [5, 'in_progress', 0],
  ]);
});

// #1775: a Position-baseline projection is never auto-recommended by Start/sit
// advice, but a manager who started him gets his number in the Expected final:
// the verdict is not "unavailable", so nothing zeroes him.
test('a started Position-baseline player counts at his number in the Expected final', async (t) => {
  const projections = new Map(PROJECTIONS);
  projections.set(3, { points: 11.3, positionBaseline: true });
  const fake = weekPool(t, { projections });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  const home = byTeam.get(10);
  assert.equal(home.expectedFinal, 44.8, 'same total as the run without the marker');
  const wr = home.starters.find((s) => s.playerId === 3);
  assert.equal(wr.expectedFinal, 11.3);
  assert.equal(wr.projection, 11.3);
  assert.equal(wr.availability.available, true);
  assert.equal(wr.availability.reason, null);
});

// #883: bench rows are priced by the same rule as starters and ride on the
// team's entry, but never enter the Expected final or Players remaining.
// Red-tell: adding a bench row's figure into the sum turns the sum case red
// and no other.
test('bench rows are priced alongside the starters, with the availability rule, and never summed', async (t) => {
  const bench = [
    // An available bench RB, in progress at 3.0 with a 10.0 projection, half left: 8.0.
    { team_id: 10, player_id: 6, slot: 'BENCH', position: 'RB', nfl_team: 'BUF', injury_status: null, stats: { rushingYards: 30 } },
    // A bench WR ruled Out: priced zero, and the row says why.
    { team_id: 10, player_id: 7, slot: 'BENCH', position: 'WR', nfl_team: 'DAL', injury_status: 'O', stats: null },
  ];
  const projections = new Map([...PROJECTIONS, [6, { points: 10.0 }], [7, { points: 12.0, availability: OUT }]]);
  const fake = weekPool(t, { starters: [...STARTERS, ...bench], projections });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW,
  });
  const home = byTeam.get(10);
  // The sum and the count are the starters' alone: 44.8 and 2, as above.
  assert.equal(home.expectedFinal, 44.8);
  assert.equal(home.playersRemaining, 2);
  assert.deepEqual(home.starters.map((s) => s.playerId), [1, 2, 3]);
  assert.deepEqual(home.bench.map((b) => [b.playerId, b.projection, b.gameState, b.expectedFinal, b.availability]), [
    [6, 10, 'in_progress', 8, { available: true, reason: null }],
    [7, 0, 'in_progress', 0, { available: false, reason: 'out' }],
  ]);
  // Starters carry the same verdict shape; the Out kicker on team 20 says so,
  // and the Questionable RB on team 10 carries no reason at all (Q and D are
  // available). Red-tell: carrying the rule's raw reason turns this red.
  assert.deepEqual(byTeam.get(20).starters.map((s) => [s.playerId, s.availability.reason]), [[4, 'bye'], [5, 'out']]);
  assert.deepEqual(home.starters.find((s) => s.playerId === 2).availability, { available: true, reason: null });
  assert.deepEqual(byTeam.get(20).bench, []);
  // One projection read covers starters and bench together.
  const [call] = projectionService.getWeeklyProjections.mock.calls;
  assert.deepEqual([...call.arguments[0].playerIds].sort(), [1, 2, 3, 4, 5, 6, 7]);
});

// #2391: an off-roster standard starter (a row spared after kickoff, #627) is counted only when settle's
// rowsHeldAsPlayed would keep him, so live never counts a row settle takes off.
test('an off-roster standard starter counts only while settle would hold him (#2391)', async (t) => {
  const spared = { team_id: 10, player_id: 11, position: 'WR', nfl_team: 'KC', injury_status: null, stats: { receivingYards: 100 }, on_roster: false };
  const projections = new Map([...PROJECTIONS, [11, { points: 5 }]]);
  const starterIds = async (notHeld) => {
    const fake = weekPool(t, { starters: [...STARTERS, spared], projections, notHeld });
    const byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW });
    return byTeam.get(10).starters.map((s) => s.playerId);
  };
  assert.deepEqual(await starterIds([]), [1, 2, 3, 11]);
  assert.deepEqual(await starterIds([11]), [1, 2, 3]);
});

test('the projection run is asked once for the union of every starter under the league', async (t) => {
  const fake = weekPool(t);
  await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW });
  const calls = projectionService.getWeeklyProjections.mock.calls;
  assert.equal(calls.length, 1);
  const args = calls[0].arguments[0];
  assert.equal(args.league, LEAGUE);
  assert.equal(args.season, SEASON);
  assert.equal(args.week, WEEK);
  assert.deepEqual([...args.playerIds].sort(), [1, 2, 3, 4, 5]);
});

test('a team with no lineup rows is absent; a team with only bench rows is present with null figures and a priced bench', async (t) => {
  // No rows of any slot: absent, as before.
  let fake = weekPool(t, { starters: STARTERS.filter((s) => s.team_id === 10) });
  let byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW });
  assert.ok(byTeam.has(10));
  assert.equal(byTeam.has(20), false);

  // Only bench rows (#883): present, so the route can read the priced bench,
  // but the figures stay null (a bench is never summed, and null is not a
  // forecast of zero) and the status cascade reads it as no starters.
  const benchOnly = [
    ...STARTERS.filter((s) => s.team_id === 10),
    { team_id: 30, player_id: 8, slot: 'BENCH', position: 'RB', nfl_team: 'BUF', injury_status: null, stats: null },
  ];
  fake = weekPool(t, { starters: benchOnly, projections: new Map([...PROJECTIONS, [8, { points: 5 }]]) });
  byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 30], db: fake, now: NOW });
  const team = byTeam.get(30);
  assert.ok(team, 'a bench-only team gets an entry');
  assert.equal(team.expectedFinal, null);
  assert.equal(team.playersRemaining, null);
  assert.deepEqual(team.starters, []);
  assert.deepEqual(team.bench.map((b) => [b.playerId, b.projection]), [[8, 5]]);
  assert.equal(statusForMatchup({ settled: false, home: byTeam.get(10), away: team, computed: true, unreliable: false }), 'live');
});

// Best-ball rows are materialized on BENCH (lineup.service never seeds a
// starting slot in best ball and refuses moves outside BENCH/IR), so these
// fixtures carry that shape. Red-tell (#883): dropping the best-ball keep in the
// producer's BENCH branch (`if (!league.best_ball) continue;` -> `continue;`)
// turns this case red (expectedFinal null, starters []) and the 'status in best
// ball' case red (status scheduled); F2 is an absence case and stays green.
test('best ball optimizes per-player expected finals rather than raw projections', async (t) => {
  const candidates = [
    { team_id: 10, player_id: 6, slot: 'BENCH', position: 'QB', nfl_team: 'BUF', injury_status: null, stats: { passingYards: 750 } },
    { team_id: 10, player_id: 7, slot: 'BENCH', position: 'QB', nfl_team: 'Philadelphia Eagles', injury_status: null, stats: null },
  ];
  const projections = new Map([[6, { points: 10 }], [7, { points: 20 }]]);
  const league = {
    ...LEAGUE,
    best_ball: true,
    roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
  };
  const fake = weekPool(t, { starters: candidates, projections });

  const byTeam = await expectedFinalsForWeek({ league, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW });
  const team = byTeam.get(10);

  // Player 6 already has 30 points in progress (35 with half his 10 still to
  // come). Raw projections would choose player 7 (20); expected finals choose player 6.
  assert.equal(team.expectedFinal, 35);
  assert.equal(team.playersRemaining, 1);
  assert.deepEqual(team.starters.map((starter) => starter.playerId), [6]);
  // Every best-ball row also rides in `bench`, chosen or not, so the detail
  // route reads a priced row for the one the optimizer left out.
  assert.deepEqual(team.bench.map((b) => b.playerId), [6, 7]);
  assert.deepEqual(projectionService.getWeeklyProjections.mock.calls[0].arguments[0].playerIds.sort(), [6, 7]);

  const decorated = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league, db: fake, now: NOW }
  );
  assert.equal(decorated[0].home_expected_final, 35);
  assert.equal(decorated[0].home_players_remaining, 1);
});

test('a projection outage withholds the figures but still classifies the game (no forecast of zero)', async (t) => {
  const fake = weekPool(t, { projections: new Error('run store down') });
  const byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW });
  // The pass still runs: teams with starters are present, but every figure is
  // null (a dash), never a points-only forecast of zero.
  const home = byTeam.get(10);
  assert.equal(home.expectedFinal, null);
  assert.equal(home.playersRemaining, null);
  for (const s of home.starters) assert.equal(s.projection, null, 'no per-player projection either');
  // The per-starter game state is real regardless of the projection outage,
  // so the Matchup status stays truthful (ADR 0030): this team has a game in
  // progress, so the matchup is live, not scheduled.
  assert.deepEqual(home.starters.map((s) => s.gameState), ['final', 'in_progress', 'scheduled']);
  assert.equal(statusForMatchup({ settled: false, home, away: byTeam.get(20) }), 'live');
});

test('on a projection outage the list row is null on figures but carries the true status', async (t) => {
  const fake = weekPool(t, { projections: new Error('run store down') });
  const out = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(out[0].home_expected_final, null);
  assert.equal(out[0].home_players_remaining, null);
  assert.equal(out[0].status, 'live');
});

test('attachExpectedFinals decorates open rows and leaves final rows and untouched weeks null', async (t) => {
  // Week 9 is open but nobody has a lineup yet.
  const fake = weekPool(t, { starters: (text, params) => (Number(params[2]) === WEEK ? STARTERS : []) });
  const rows = [
    { id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false },
    { id: 6, season: SEASON, week: WEEK - 1, home_team_id: 10, away_team_id: 20, final: true },
    { id: 8, season: SEASON, week: WEEK + 1, home_team_id: 20, away_team_id: 10, final: false },
  ];
  const out = await attachExpectedFinals(rows, { league: LEAGUE, db: fake, now: NOW });
  const open = out.find((m) => m.id === 7);
  assert.equal(open.home_expected_final, 44.8);
  assert.equal(open.away_expected_final, 0);
  assert.equal(open.home_players_remaining, 2);
  assert.equal(open.away_players_remaining, 0); // the bye starter is final and the Out kicker does not count
  // Yet to play: home has the final QB, the live RB and one not started WR (player 3, PHI).
  assert.equal(open.home_yet_to_play, 1);
  assert.equal(open.away_yet_to_play, 0);
  for (const id of [6, 8]) {
    const m = out.find((r) => r.id === id);
    assert.equal(m.home_expected_final, null);
    assert.equal(m.away_expected_final, null);
    assert.equal(m.home_players_remaining, null);
    assert.equal(m.away_players_remaining, null);
  }
  // One projection read: the open week with lineups. Week 9 had no starters.
  assert.equal(projectionService.getWeeklyProjections.mock.calls.length, 1);
  // The input rows are not mutated.
  assert.equal(Object.prototype.hasOwnProperty.call(rows[0], 'home_expected_final'), false);
});

// Win probability v2 is the server's fact on the list row since it left shadow.
// Red-tell: pricing with a fixed spread (v1), or dropping a side's variance,
// moves the open row's figure off v2's.
test('the list row states v2\'s home win probability for an open matchup, and none for a settled one', async (t) => {
  const band = (points) => ({ points, p10: points - 60, p90: points + 60 }); // 120-point band
  const projections = new Map([[1, band(19)], [2, band(14)], [3, band(11.3)], [4, { ...band(9), availability: BYE }], [5, { ...band(8), availability: OUT }]]);
  const rows = [
    { id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false },
    { id: 6, season: SEASON, week: WEEK - 1, home_team_id: 10, away_team_id: 20, final: true },
  ];
  const [open, settled] = await attachExpectedFinals(rows, { league: LEAGUE, db: weekPool(t, { projections }), now: NOW });
  // Home 44.8 v away 0; the variance left is the live RB's half game (no clock on the row) plus the WR's whole one.
  const expected = winProbabilityV2({
    homeExpectedFinal: 44.8, awayExpectedFinal: 0, homeVariance: (120 / 2.5631) ** 2 * 1.5, awayVariance: 0,
  }).home;
  assert.ok(expected > 0.7 && expected < 0.85, `fixture should price mid-curve, got ${expected}`);
  assert.ok(Math.abs(open.home_win_probability - expected) < 1e-9, `home win probability ${open.home_win_probability}`);
  assert.equal(settled.home_win_probability, null);
});

// Red-tell: without the Interval guard the band-less WR adds no variance and the row reads falsely sharper.
test('the list row states no win probability where a starter still to play has no Interval, or with no projection run', async (t) => {
  const row = { id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false };
  const [unsized] = await attachExpectedFinals([row], { league: LEAGUE, db: weekPool(t), now: NOW });
  assert.equal(unsized.home_expected_final, 44.8);
  assert.equal(unsized.home_win_probability, null);
});

test('on a projection outage the list row states no win probability', async (t) => {
  const row = { id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false };
  const [out] = await attachExpectedFinals([row], { league: LEAGUE, db: weekPool(t, { projections: new Error('projection store down') }), now: NOW });
  assert.equal(out.home_win_probability, null);
});

// #923, through the producer: the wiring that carries the bye verdict onto the
// starter row is what the pure rule above reads, so the false `live` is bound
// end to end. Red-tell: dropping `availability` from the starter row, or
// stopping the status rule from reading it, turns this red and the pure case
// with it.
test('a week nobody has kicked off in reads scheduled even when a starter is on bye', async (t) => {
  // PHI kicks off at 20:25Z, an hour and a half after NOW; the Ghosts sit out
  // WEEK entirely. Neither has played a down.
  const starters = [
    { team_id: 10, player_id: 3, slot: 'WR', position: 'WR', nfl_team: 'Philadelphia Eagles', injury_status: null, stats: null },
    { team_id: 10, player_id: 4, slot: 'RB', position: 'RB', nfl_team: 'Ghosts', injury_status: null, stats: null },
  ];
  const fake = weekPool(t, { starters, live: [] });
  const [row] = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(row.status, 'scheduled');
  // The bye starter is still final and still priced at zero: only the reading
  // of the status changed, not the Expected final rule.
  assert.equal(row.home_expected_final, 11.3);
  assert.equal(row.home_players_remaining, 1);
});

// ADR 0030 with ADR 0061: with the projection read down there is no verdict, but
// a bye is a schedule fact this module holds, so the status still does not count
// him as a game that finished. Red-tell: a null availability for him reads 'live'.
test('on a projection outage a bye starter still reads scheduled, never live, before any kickoff', async (t) => {
  const starters = [
    { team_id: 10, player_id: 3, slot: 'WR', position: 'WR', nfl_team: 'Philadelphia Eagles', stats: null },
    { team_id: 10, player_id: 4, slot: 'RB', position: 'RB', nfl_team: 'Ghosts', stats: null },
  ];
  const fake = weekPool(t, { starters, live: [], projections: new Error('run store down') });
  const [row] = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(row.status, 'scheduled');
});

// ---------------------------------------------------------------------------
// Matchup status
// ---------------------------------------------------------------------------

test('status is a pure cascade over the per-starter game states plus the settled flag', () => {
  const team = (...states) => ({ starters: states.map((gameState) => ({ gameState })) });
  assert.equal(statusForMatchup({ settled: true, home: team('in_progress'), away: null }), 'final');
  assert.equal(statusForMatchup({ settled: false, home: team('in_progress'), away: team('scheduled') }), 'live');
  assert.equal(statusForMatchup({ settled: false, home: team('final'), away: team('final') }), 'played');
  assert.equal(statusForMatchup({ settled: false, home: team('scheduled'), away: team('scheduled') }), 'scheduled');
  // No lineup rows on either side: scheduled (both team results absent).
  assert.equal(statusForMatchup({ settled: false, home: null, away: null }), 'scheduled');
});

// #923: every future week in which either manager started a player on a bye read
// as `live` before a single game had kicked off. A bye starter is classified
// `final` by the Expected final rule (nothing more is coming for him), and the
// status cascade read any `final` beside a `scheduled` as "a game has already
// been played", which a bye is not.
test('a starter on bye is not evidence a game kicked off', () => {
  const bye = { gameState: 'final', availability: { available: false, reason: 'bye' } };
  const playing = (gameState) => ({ gameState, availability: { available: true, reason: null } });
  // The reported shape: one bye starter, the rest yet to kick off.
  assert.equal(statusForMatchup({ settled: false, home: { starters: [bye, playing('scheduled')] }, away: null }), 'scheduled');
  // The bye on the other side reads the same.
  assert.equal(statusForMatchup({ settled: false, home: { starters: [playing('scheduled')] }, away: { starters: [bye] } }), 'scheduled');
  // A real game that has finished beside one still to come is still live.
  assert.equal(statusForMatchup({ settled: false, home: { starters: [bye, playing('final')] }, away: { starters: [playing('scheduled')] } }), 'live');
  // Byes never mask a game in progress, and never hold a finished slate open.
  assert.equal(statusForMatchup({ settled: false, home: { starters: [bye, playing('in_progress')] }, away: null }), 'live');
  assert.equal(statusForMatchup({ settled: false, home: { starters: [bye, playing('final')] }, away: null }), 'played');
  // Nobody has a game at all: nothing has kicked off, so scheduled, exactly as
  // a Matchup with no lineup rows reads, until the settle pass writes final.
  assert.equal(statusForMatchup({ settled: false, home: { starters: [bye] }, away: { starters: [bye] } }), 'scheduled');
});

test('status in best ball reads the optimizer\'s chosen lineup, not every candidate', async (t) => {
  // Chosen QB (KC) is final at 30; the benched candidate (BUF) is in progress.
  // Reading the chosen lineup gives played; reading every candidate would give live.
  const candidates = [
    { team_id: 10, player_id: 6, slot: 'BENCH', position: 'QB', nfl_team: 'KC', injury_status: null, stats: { passingYards: 750 } }, // 30, final
    { team_id: 10, player_id: 7, slot: 'BENCH', position: 'QB', nfl_team: 'BUF', injury_status: null, stats: { passingYards: 125 } }, // 5, in progress
  ];
  const projections = new Map([[6, { points: 10 }], [7, { points: 20 }]]);
  const league = { ...LEAGUE, best_ball: true, roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }] };
  const fake = weekPool(t, { starters: candidates, projections });
  const out = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league, db: fake, now: NOW }
  );
  assert.equal(out[0].home_expected_final, 30, 'the chosen QB is the final one at 30');
  assert.equal(out[0].status, 'played');
});

test('a matchup with no lineup rows on either side is scheduled', async (t) => {
  const fake = weekPool(t, { starters: [] });
  const out = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(out[0].home_expected_final, null);
  assert.equal(out[0].status, 'scheduled');
});

test('the settled flag wins as final and never reads the database', async () => {
  const fake = createFakePool([]);
  const out = await attachExpectedFinals(
    [{ id: 6, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: true }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(out[0].status, 'final');
  assert.equal(fake.calls.length, 0);
});

test('the five-hour no-live-row bound yields played when every starter is past it', async (t) => {
  const starters = [
    { team_id: 10, player_id: 1, position: 'QB', nfl_team: 'KC', injury_status: null, stats: null },
    { team_id: 10, player_id: 2, position: 'RB', nfl_team: 'BUF', injury_status: null, stats: null },
  ];
  const projections = new Map([[1, { points: 15 }], [2, { points: 12 }]]);
  // No live rows at all; both games kicked off eight hours before now, well
  // past the five-hour bound, so every starter is final and the matchup played.
  const schedule = [
    { nfl_team: 'KC', kickoff_at: '2026-10-25T10:30:00.000Z' },
    { nfl_team: 'BUF', kickoff_at: '2026-10-25T10:30:00.000Z' },
  ];
  const fake = weekPool(t, { starters, live: [], schedule, projections });
  const out = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(out[0].status, 'played');
});

test('a failed read states no status, never a false scheduled (F1)', async (t) => {
  t.mock.method(projectionService, 'getWeeklyProjections', async () => ({
    modelVersion: 'test',
    projections: PROJECTIONS,
    pointsFor(id) {
      const entry = PROJECTIONS.get(id);
      if (entry == null) return null;
      const raw = typeof entry === 'object' ? entry.points : entry;
      return Number.isFinite(Number(raw)) ? Number(raw) : null;
    },
  }));
  // The live-game read fails - the query most likely to fail transiently and
  // the one on the live path. The game classification cannot be produced, so
  // the status is unknown; it must not be asserted as scheduled beside a live
  // score (ADR 0030).
  const fake = createFakePool([
    [/FROM "lineup_entries"/, () => ({ rows: STARTERS.map((r) => ({ on_roster: true, ...r })) })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: BYE_ROWS })],
    [/FROM "live_game_states"/, () => { throw new Error('live table unavailable'); }],
    [/FROM "nfl_games" WHERE/, () => ({ rows: SCHEDULE })],
  ]);
  const out = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(out[0].status, null, 'a read failure is not a scheduled matchup');
  assert.equal(out[0].home_expected_final, null);
  assert.equal(out[0].home_players_remaining, null);
});

test('best ball without a projection run states no status, never a false played (F2)', async (t) => {
  // Chosen lineup needs expected finals to be ordered; without a projection run
  // there is no chosen lineup, so points-only ordering would pick the finished
  // player over the in-progress one and the matchup would read played mid-slate.
  const candidates = [
    { team_id: 10, player_id: 6, slot: 'BENCH', position: 'QB', nfl_team: 'KC', injury_status: null, stats: { passingYards: 750 } }, // final, 30 pts
    { team_id: 10, player_id: 7, slot: 'BENCH', position: 'QB', nfl_team: 'BUF', injury_status: null, stats: null }, // in progress, 0 pts
  ];
  const league = { ...LEAGUE, best_ball: true, roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }] };
  const fake = weekPool(t, { starters: candidates, projections: new Error('run store down') });
  const out = await attachExpectedFinals(
    [{ id: 7, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: false }],
    { league, db: fake, now: NOW }
  );
  assert.equal(out[0].status, null, 'no projection run means no chosen lineup, so status is unknown');
  assert.equal(out[0].home_expected_final, null);
});

test('a final-only list never touches the database', async () => {
  const fake = createFakePool([]);
  const out = await attachExpectedFinals(
    [{ id: 6, season: SEASON, week: WEEK, home_team_id: 10, away_team_id: 20, final: true }],
    { league: LEAGUE, db: fake, now: NOW }
  );
  assert.equal(out[0].home_expected_final, null);
  assert.equal(fake.calls.length, 0);
});

// #892: each team entry carries the earliest of its starters' kickoffs and
// the newest live row update of the week; the decorator lifts both onto the
// matchup (the earlier side's kickoff). Red-tell: taking the latest kickoff
// instead of the earliest turns the first assertion red and no other.
test('team entries carry firstKickoffAt (earliest starter kickoff) and syncedAt (newest live update)', async (t) => {
  const live = [
    { home_team: 'KC', away_team: 'LV', game_status: 'final', updated_at: '2026-10-25T18:20:00.000Z' },
    { home_team: 'BUF', away_team: 'MIA', game_status: 'in_progress', quarter: 'Q3', time_remaining: '6:42', updated_at: '2026-10-25T18:29:30.000Z' },
    { home_team: 'DAL', away_team: 'NYG', game_status: 'in_progress', quarter: 'Q2', time_remaining: '0:48', updated_at: '2026-10-25T18:25:00.000Z' },
  ];
  const fake = weekPool(t, { live });
  const byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10, 20], db: fake, now: NOW });
  // Team 10: KC and BUF at 17:00Z, PHI at 20:25Z -> 17:00Z. Team 20: the Ghosts
  // are on bye (no kickoff), DAL at 17:00Z -> 17:00Z.
  assert.equal(byTeam.get(10).firstKickoffAt, '2026-10-25T17:00:00.000Z');
  assert.equal(byTeam.get(20).firstKickoffAt, '2026-10-25T17:00:00.000Z');
  assert.equal(byTeam.get(10).syncedAt, '2026-10-25T18:29:30.000Z');
  assert.equal(byTeam.get(20).syncedAt, '2026-10-25T18:29:30.000Z');
  // The clock rides only on an in-progress starter: the Bills RB, not the final QB.
  const clocks = byTeam.get(10).starters.map((s) => [s.playerId, s.gameClock]);
  assert.deepEqual(clocks, [[1, null], [2, 'Q3 6:42'], [3, null]]);
});

test('with no live rows syncedAt is null and a team of byes has no first kickoff', async (t) => {
  const fake = weekPool(t, {
    live: [],
    starters: [{ team_id: 20, player_id: 4, position: 'RB', nfl_team: 'Ghosts', injury_status: null, stats: null }],
  });
  const byTeam = await expectedFinalsForWeek({ league: LEAGUE, season: SEASON, week: WEEK, teamIds: [20], db: fake, now: NOW });
  assert.equal(byTeam.get(20).syncedAt, null);
  assert.equal(byTeam.get(20).firstKickoffAt, null);
});

// #1668: a released starter (nfl_team null) is Unavailable like a bye: zero,
// not remaining, and no evidence a game kicked off.
test('a released starter counts 0, is not remaining, and the status reads played once the rest are final', async (t) => {
  const starters = [
    { team_id: 10, player_id: 1, position: 'QB', nfl_team: 'KC', injury_status: null, stats: { passingYards: 562.5 } },
    { team_id: 10, player_id: 6, position: 'WR', nfl_team: null, injury_status: null, stats: null },
  ];
  const projections = new Map([[1, { points: 19.0 }], [6, { points: 12.0, availability: NO_TEAM }]]);
  const fake = weekPool(t, { starters, projections });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW,
  });
  const home = byTeam.get(10);
  assert.equal(home.expectedFinal, 22.5);
  assert.equal(home.playersRemaining, 0);
  assert.deepEqual(home.starters.map((s) => [s.playerId, s.gameState, s.expectedFinal]), [
    [1, 'final', 22.5],
    [6, 'final', 0],
  ]);
  assert.deepEqual(home.starters[1].availability, { available: false, reason: 'no_team' });
  assert.equal(statusForMatchup({ settled: false, home, away: null }), 'played');
});

// #1767: a starter whose fresh NFL roster status is Practice squad is
// Unavailable, counted as zero, the same as a released one. The verdict is the
// Weekly projection read's: this module reads no roster status of its own.
test('a Practice squad starter counts 0 and reads Unavailable practice_squad (#1767)', async (t) => {
  const starters = [
    { team_id: 10, player_id: 1, position: 'QB', nfl_team: 'KC', stats: { passingYards: 562.5 } },
    { team_id: 10, player_id: 6, position: 'WR', nfl_team: 'KC', stats: null },
  ];
  const projections = new Map([[1, { points: 19.0 }], [6, { points: 12.0, availability: PRACTICE_SQUAD }]]);
  const fake = weekPool(t, { starters, projections });
  const byTeam = await expectedFinalsForWeek({
    league: LEAGUE, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW,
  });
  const wr = byTeam.get(10).starters.find((s) => s.playerId === 6);
  assert.deepEqual(wr.availability, { available: false, reason: 'practice_squad' });
  assert.equal(wr.expectedFinal, 0);
});

// #2388: a standard league's live starter dropped after his kickoff keeps his
// spared row (#627) and counts in the Expected final until settle does the same;
// best ball and the bench keep the roster join. This fake does not run joins, so
// it pins the statement (LEFT JOIN, the guard text, the best-ball param); the
// real-Postgres test in lineupFollowsRoster.pg.test.js covers the semantics.
test('the candidate read LEFT JOINs the roster and lets only a standard starter through without it (#2388)', async (t) => {
  for (const bestBall of [false, true]) {
    const fake = weekPool(t);
    await expectedFinalsForWeek({
      league: { ...LEAGUE, best_ball: bestBall }, season: SEASON, week: WEEK, teamIds: [10], db: fake, now: NOW,
    });
    const read = fake.calls.find((c) => /FROM "lineup_entries"/.test(c.text));
    assert.match(read.text, /LEFT JOIN "team_players"/);
    assert.ok(
      read.text.includes(`("team_players"."player_id" IS NOT NULL OR (NOT $4::boolean AND "lineup_entries"."slot" != 'BENCH'))`),
      'only a rostered row, or a starter in a standard league, is a candidate'
    );
    assert.equal(read.params[3], bestBall);
  }
});
