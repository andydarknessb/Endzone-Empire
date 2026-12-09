const test = require('node:test');
const assert = require('node:assert/strict');
const {
  mulberry32,
  normalSample,
  meanAndStddev,
  buildTeamModel,
  runSimulation,
  simulateBracketFrom,
  playoffAliveEntrants,
  powerRankings,
  withRankChange,
  computeLeagueOdds,
} = require('../services/montecarlo.service');
const { createFakePool, select, insert } = require('./helpers/fakePool');
const projectionService = require('../services/projection.service');
const { optimalLineup } = require('../services/lineupOptimizer');
const { parseLineupSettings } = require('../services/lineup.service');

test('mulberry32 is deterministic for a given seed and in [0, 1)', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 100; i++) {
    const va = a();
    assert.equal(va, b());
    assert.ok(va >= 0 && va < 1);
  }
});

test('normalSample clusters around the mean and never goes negative', () => {
  const rng = mulberry32(7);
  const samples = Array.from({ length: 2000 }, () => normalSample(rng, 100, 20));
  const { mean } = meanAndStddev(samples);
  assert.ok(Math.abs(mean - 100) < 3, `sample mean ${mean} too far from 100`);
  assert.ok(samples.every((s) => s >= 0));
  const low = normalSample(mulberry32(1), 1, 50);
  assert.ok(low >= 0); // clamped
});

test('meanAndStddev handles empty, single, and known inputs', () => {
  assert.deepEqual(meanAndStddev([]), { mean: 0, stddev: 0 });
  assert.deepEqual(meanAndStddev([10]), { mean: 10, stddev: 0 });
  const { mean, stddev } = meanAndStddev([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(mean, 5);
  assert.equal(stddev, 2);
});

test('buildTeamModel blends history and projection once 3+ weeks exist', () => {
  const model = buildTeamModel([100, 110, 120], 90);
  assert.ok(Math.abs(model.mean - (0.6 * 110 + 0.4 * 90)) < 1e-9);
  assert.ok(model.sigma >= 8);
});

test('buildTeamModel leans on projection with thin history and prior with none', () => {
  assert.equal(buildTeamModel([100], 90).mean, 90);
  assert.equal(buildTeamModel([], null).mean, 100); // league prior
  assert.equal(buildTeamModel([105], null).mean, 105);
});

const team = (id) => ({ id, name: `Team ${id}` });
const finalMatchup = (id, home, away, hs, as, week) => ({
  id, week, final: true, is_playoff: false,
  home_team_id: home, away_team_id: away, home_score: hs, away_score: as,
});

test('runSimulation: a dominant team gets near-certain playoff odds, a hopeless one near zero', () => {
  const teams = [team(1), team(2), team(3), team(4)];
  // Team 1 has crushed everyone; team 4 has lost everything, huge gaps
  const played = [
    finalMatchup(1, 1, 2, 150, 80, 1), finalMatchup(2, 3, 4, 100, 60, 1),
    finalMatchup(3, 1, 3, 150, 85, 2), finalMatchup(4, 2, 4, 100, 60, 2),
    finalMatchup(5, 1, 4, 150, 60, 3), finalMatchup(6, 2, 3, 95, 100, 3),
  ];
  const remaining = [
    { home_team_id: 1, away_team_id: 2, week: 4 },
    { home_team_id: 3, away_team_id: 4, week: 4 },
  ];
  const models = new Map([
    [1, { mean: 150, sigma: 10 }],
    [2, { mean: 95, sigma: 10 }],
    [3, { mean: 95, sigma: 10 }],
    [4, { mean: 60, sigma: 10 }],
  ]);
  const odds = runSimulation({
    teams, playedMatchups: played, remainingMatchups: remaining,
    models, playoffTeams: 2, runs: 500, seed: 3,
  });
  assert.ok(odds.get(1).playoffOdds > 0.95, `team 1 odds ${odds.get(1).playoffOdds}`);
  assert.ok(odds.get(4).playoffOdds < 0.05, `team 4 odds ${odds.get(4).playoffOdds}`);
  assert.ok(odds.get(1).titleOdds > odds.get(4).titleOdds);
});

test('runSimulation: title odds sum to ~1 and playoff slots are always filled', () => {
  const teams = [team(1), team(2), team(3), team(4)];
  const remaining = [
    { home_team_id: 1, away_team_id: 2, week: 1 },
    { home_team_id: 3, away_team_id: 4, week: 1 },
  ];
  const models = new Map(teams.map((t) => [t.id, { mean: 100, sigma: 15 }]));
  const odds = runSimulation({
    teams, playedMatchups: [], remainingMatchups: remaining,
    models, playoffTeams: 2, runs: 400, seed: 11,
  });
  let titleSum = 0;
  let playoffSum = 0;
  for (const t of teams) {
    titleSum += odds.get(t.id).titleOdds;
    playoffSum += odds.get(t.id).playoffOdds;
  }
  assert.ok(Math.abs(titleSum - 1) < 0.01, `title odds sum ${titleSum}`);
  assert.ok(Math.abs(playoffSum - 2) < 0.01, `playoff odds sum ${playoffSum}`);
});

test('runSimulation is reproducible for the same seed', () => {
  const teams = [team(1), team(2)];
  const remaining = [{ home_team_id: 1, away_team_id: 2, week: 1 }];
  const models = new Map(teams.map((t) => [t.id, { mean: 100, sigma: 20 }]));
  const args = {
    teams, playedMatchups: [], remainingMatchups: remaining,
    models, playoffTeams: 2, runs: 100, seed: 99,
  };
  assert.deepEqual(runSimulation(args), runSimulation(args));
});

test('simulateBracketFrom anchors round 1 to the real pending pairings', () => {
  // 3 alive: seed 1 has the bye, the pending real game is 2v3
  const aliveEntrants = [
    { teamId: 1, seed: 1 },
    { teamId: 2, seed: 2 },
    { teamId: 3, seed: 3 },
  ];
  const fixedGames = [{ home: 2, away: 3 }];
  // Team 3 always wins its games; team 1 always beats 2 but loses to 3
  const models = new Map([
    [1, { mean: 100, sigma: 0.001 }],
    [2, { mean: 50, sigma: 0.001 }],
    [3, { mean: 200, sigma: 0.001 }],
  ]);
  const champion = simulateBracketFrom({
    aliveEntrants,
    fixedGames,
    models,
    rng: mulberry32(5),
  });
  assert.equal(champion, 3); // wins 2v3, then beats the seed-1 bye team
});

test('simulateBracketFrom: an eliminated team can never be champion', () => {
  // Only alive entrants are passed in — an eliminated team simply isn't there
  const aliveEntrants = [
    { teamId: 1, seed: 1 },
    { teamId: 2, seed: 2 },
  ];
  const models = new Map([
    [1, { mean: 100, sigma: 20 }],
    [2, { mean: 100, sigma: 20 }],
  ]);
  const rng = mulberry32(9);
  for (let i = 0; i < 50; i++) {
    const champ = simulateBracketFrom({ aliveEntrants, fixedGames: [], models, rng });
    assert.ok(champ === 1 || champ === 2);
  }
});

test('simulateBracketFrom handles a lone survivor and empty entrants', () => {
  assert.equal(
    simulateBracketFrom({
      aliveEntrants: [{ teamId: 7, seed: 1 }],
      fixedGames: [],
      models: new Map(),
      rng: mulberry32(1),
    }),
    7
  );
  assert.equal(
    simulateBracketFrom({ aliveEntrants: [], fixedGames: [], models: new Map(), rng: mulberry32(1) }),
    null
  );
});

test('powerRankings orders by blended score and assigns dense ranks', () => {
  const standings = [
    { teamId: 1, name: 'A', winPct: 1.0 },
    { teamId: 2, name: 'B', winPct: 0.5 },
    { teamId: 3, name: 'C', winPct: 0.0 },
  ];
  const models = new Map([
    [1, { mean: 130 }], [2, { mean: 110 }], [3, { mean: 80 }],
  ]);
  const odds = new Map([
    [1, { playoffOdds: 0.99, titleOdds: 0.6 }],
    [2, { playoffOdds: 0.5, titleOdds: 0.25 }],
    [3, { playoffOdds: 0.01, titleOdds: 0.0 }],
  ]);
  const ranked = powerRankings(standings, models, odds);
  assert.deepEqual(ranked.map((r) => r.teamId), [1, 2, 3]);
  assert.deepEqual(ranked.map((r) => r.rank), [1, 2, 3]);
  assert.ok(ranked[0].score > ranked[1].score);
});

test('withRankChange computes movement vs the previous week, null when new', () => {
  const rankings = [
    { teamId: 1, rank: 1 }, { teamId: 2, rank: 2 }, { teamId: 3, rank: 3 },
  ];
  const previous = [
    { teamId: 2, rank: 1 }, { teamId: 1, rank: 2 },
  ];
  const withChange = withRankChange(rankings, previous);
  assert.deepEqual(withChange.map((r) => r.change), [1, -1, null]);
});

test('withRankChange treats a missing previous week as all-new', () => {
  const rankings = [{ teamId: 1, rank: 1 }, { teamId: 2, rank: 2 }];
  assert.deepEqual(withRankChange(rankings, null).map((r) => r.change), [null, null]);
  assert.deepEqual(withRankChange(rankings, []).map((r) => r.change), [null, null]);
});

const playoffRow = (home, away, final, extra = {}) => ({
  home_team_id: home, away_team_id: away, home_score: 0, away_score: 0,
  final, is_playoff: true, is_consolation: false, ...extra,
});

test('playoffAliveEntrants: a corrected round keeps who advanced, never who scored higher', () => {
  const seeds = [{ teamId: 1, seed: 1 }, { teamId: 2, seed: 2 }, { teamId: 3, seed: 3 }, { teamId: 4, seed: 4 }];
  // Round one: A over D, then a correction gives B 90-80 over C. C advanced when
  // Advance built round two (A v C), so C stays alive and B is out.
  const playoffRows = [
    playoffRow(1, 4, true, { home_score: 120, away_score: 90 }),
    playoffRow(2, 3, true, { home_score: 90, away_score: 80 }),
    playoffRow(1, 3, false),
  ];
  const result = playoffAliveEntrants({ seeds, playoffRows });
  assert.deepEqual(result.qualifiers, new Set([1, 2, 3, 4]));
  assert.deepEqual(result.aliveEntrants, [{ teamId: 1, seed: 1 }, { teamId: 3, seed: 3 }]);
  assert.deepEqual(result.fixedGames, [{ home: 1, away: 3 }]);
});

test('playoffAliveEntrants: round-one byes stay alive and unpaired', () => {
  const seeds = [1, 2, 3, 4, 5, 6].map((teamId) => ({ teamId, seed: teamId }));
  const playoffRows = [playoffRow(3, 6, false), playoffRow(4, 5, false)];
  const result = playoffAliveEntrants({ seeds, playoffRows });
  assert.deepEqual(result.aliveEntrants.map((e) => e.teamId), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(result.fixedGames, [{ home: 3, away: 6 }, { home: 4, away: 5 }]);
});

test('playoffAliveEntrants: consolation rows never decide who is alive', () => {
  const seeds = [1, 2, 3, 4].map((teamId) => ({ teamId, seed: teamId }));
  const playoffRows = [
    playoffRow(1, 4, true, { home_score: 80, away_score: 60 }),
    playoffRow(2, 3, true, { home_score: 70, away_score: 65 }),
    playoffRow(1, 2, false),
    playoffRow(3, 4, false, { is_consolation: true }),
  ];
  const result = playoffAliveEntrants({ seeds, playoffRows });
  assert.deepEqual(result.aliveEntrants, [{ teamId: 1, seed: 1 }, { teamId: 2, seed: 2 }]);
  assert.deepEqual(result.fixedGames, [{ home: 1, away: 2 }]);
});

test('playoffAliveEntrants: alive entrants come out in seed order, whatever order the seeds arrive in', () => {
  const seeds = [{ teamId: 3, seed: 3 }, { teamId: 1, seed: 1 }, { teamId: 2, seed: 2 }];
  const result = playoffAliveEntrants({ seeds, playoffRows: [] });
  assert.deepEqual(result.aliveEntrants, [{ teamId: 1, seed: 1 }, { teamId: 2, seed: 2 }, { teamId: 3, seed: 3 }]);
});

test('computeLeagueOdds reads the stored seeds: after a flipped round the advanced Team keeps its title odds', async (t) => {
  const league = {
    id: 1, season_status: 'playoffs', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 4,
  };
  const teams = [1, 2, 3, 4].map((id) => ({ id, name: `Team ${id}` }));
  const matchup = (week, home, away, hs, as, final) => ({
    week, home_team_id: home, away_team_id: away, home_score: hs, away_score: as,
    is_playoff: true, is_consolation: false, final,
  });
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('playoff_seeds'), () => ({ rows: teams.map((t) => ({ team_id: t.id, seed: t.id })) })],
    // Round one: Team 2 beat Team 3 90-80 after a correction; Team 3 advanced to the pending round two.
    [select('matchups'), () => ({ rows: [
      matchup(2, 1, 4, 120, 90, true),
      matchup(2, 2, 3, 90, 80, true),
      matchup(3, 1, 3, 0, 0, false),
    ] })],
    [/^/, () => ({ rows: [] })], // projections, rosters and the analytics write: nothing to model
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  const odds = new Map(data.rankings.map((r) => [r.teamId, r]));
  assert.ok(odds.get(3).titleOdds > 0, 'advanced Team 3 keeps its title odds');
  assert.equal(odds.get(2).titleOdds, 0, 'beaten Team 2 is out');
});

test('computeLeagueOdds reads the stored bracket, not the live standings: stored seed 4 can be Team 5', async (t) => {
  const league = {
    id: 1, season_status: 'playoffs', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 4,
  };
  const teams = [1, 2, 3, 4, 5].map((id) => ({ id, name: `Team ${id}` }));
  // No regular-season Matchups, so the live standings would seed Teams 1-4.
  // The stored bracket seeds Teams 1, 2, 3 and 5 and leaves Team 4 out.
  const storedSeeds = [1, 2, 3, 5].map((team_id, i) => ({ team_id, seed: i + 1 }));
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('playoff_seeds'), () => ({ rows: storedSeeds })],
    [select('matchups'), () => ({ rows: [] })],
    [/^/, () => ({ rows: [] })], // projections, rosters and the analytics write: nothing to model
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  const odds = new Map(data.rankings.map((r) => [r.teamId, r]));
  assert.equal(odds.get(5).playoffOdds, 1, 'stored seed 4 is in the bracket');
  assert.equal(odds.get(4).playoffOdds, 0, 'standings seed 4 is not in the stored bracket');
});

test('computeLeagueOdds falls back to live standings when no playoff_seeds rows exist', async (t) => {
  const league = {
    id: 1, season_status: 'playoffs', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 4,
  };
  const teams = [1, 2, 3, 4, 5].map((id) => ({ id, name: `Team ${id}` }));
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('playoff_seeds'), () => ({ rows: [] })],
    [select('matchups'), () => ({ rows: [] })],
    [/^/, () => ({ rows: [] })], // projections, rosters and the analytics write: nothing to model
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  const odds = new Map(data.rankings.map((r) => [r.teamId, r]));
  // No Matchups: the standings tie breaks by team id, so Teams 1-4 seed.
  for (const id of [1, 2, 3, 4]) assert.equal(odds.get(id).playoffOdds, 1, `Team ${id} seeds from standings`);
  assert.equal(odds.get(5).playoffOdds, 0, 'Team 5 is out');
  assert.equal(data.runs, 200, 'a playoffs season still runs its bracket simulation');
});

test('#3271 computeLeagueOdds on a complete season names the final winner champion, without simulating', async (t) => {
  const league = {
    id: 1, season_status: 'complete', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 2,
  };
  const teams = [1, 2, 3].map((id) => ({ id, name: `Team ${id}` }));
  // Team 2 won the final 95-80. Team 1 ranks first on the tie-break, so the champion is not rankings[0].
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('matchups'), () => ({ rows: [
      { week: 3, home_team_id: 1, away_team_id: 2, home_score: 80, away_score: 95, is_playoff: true, is_consolation: false, final: true },
    ] })],
    [/^/, () => ({ rows: [] })], // projections, rosters and the analytics write: nothing to model
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  const odds = new Map(data.rankings.map((r) => [r.teamId, r]));
  assert.equal(odds.get(2).titleOdds, 1, 'the final winner is the champion');
  assert.equal(odds.get(1).titleOdds, 0, 'the losing finalist has no title odds');
  assert.equal(odds.get(3).titleOdds, 0, 'a Team that never reached the final has no title odds');
  assert.equal(odds.get(1).playoffOdds, 1, 'a finalist played a playoff Matchup');
  assert.equal(odds.get(2).playoffOdds, 1, 'the champion played a playoff Matchup');
  assert.equal(odds.get(3).playoffOdds, 0, 'a Team with no playoff Matchup is out');
  assert.equal(data.runs, 0, 'a complete season simulated nothing');
});

test('#3271 a tied complete-season final gives the title to the home Team', async (t) => {
  const league = {
    id: 1, season_status: 'complete', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 2,
  };
  const teams = [1, 2, 3].map((id) => ({ id, name: `Team ${id}` }));
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('matchups'), () => ({ rows: [
      { week: 3, home_team_id: 3, away_team_id: 1, home_score: 120, away_score: 120, is_playoff: true, is_consolation: false, final: true },
    ] })],
    [/^/, () => ({ rows: [] })],
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  const odds = new Map(data.rankings.map((r) => [r.teamId, r]));
  assert.equal(odds.get(3).titleOdds, 1, 'the home Team takes a tied final');
  assert.equal(odds.get(1).titleOdds, 0);
});

test('#3271 a complete season with no decided playoff final gives every Team zero title odds', async (t) => {
  const league = {
    id: 1, season_status: 'complete', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 2,
  };
  const teams = [1, 2, 3].map((id) => ({ id, name: `Team ${id}` }));
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('matchups'), () => ({ rows: [] })],
    [/^/, () => ({ rows: [] })],
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  assert.deepEqual(data.rankings.map((r) => r.titleOdds), [0, 0, 0]);
});

test('#3271 a consolation final never makes a Team a playoff qualifier or the champion', async (t) => {
  const league = {
    id: 1, season_status: 'complete', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 1, playoff_teams: 2,
  };
  const teams = [1, 2, 3, 4].map((id) => ({ id, name: `Team ${id}` }));
  // Same week: Team 2 wins the final 95-80; Team 3 wins the consolation game 100-90.
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('matchups'), () => ({ rows: [
      { week: 3, home_team_id: 1, away_team_id: 2, home_score: 80, away_score: 95, is_playoff: true, is_consolation: false, final: true },
      { week: 3, home_team_id: 3, away_team_id: 4, home_score: 100, away_score: 90, is_playoff: true, is_consolation: true, final: true },
    ] })],
    [/^/, () => ({ rows: [] })],
  ]);
  fake.install(t);
  const data = await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });
  const odds = new Map(data.rankings.map((r) => [r.teamId, r]));
  assert.equal(odds.get(1).playoffOdds, 1, 'a finalist played a playoff Matchup');
  assert.equal(odds.get(2).playoffOdds, 1, 'the champion played a playoff Matchup');
  assert.equal(odds.get(3).playoffOdds, 0, 'a consolation winner did not make the playoffs');
  assert.equal(odds.get(4).playoffOdds, 0, 'a consolation loser did not make the playoffs');
  assert.equal(odds.get(2).titleOdds, 1, 'the final winner is the champion');
  assert.equal(odds.get(3).titleOdds, 0, 'the consolation winner is not the champion');
});

test('computeLeagueOdds prices each Team under the League scoring: one Weekly read for every rostered player, never the pool map', async (t) => {
  const league = {
    id: 1, season_status: 'regular', draft_status: 'complete', pickem_only: false,
    current_season: 2026, current_week: 3, regular_season_weeks: 14, playoff_teams: 2,
  };
  const teams = [1, 2].map((id) => ({ id, name: `Team ${id}` }));
  const roster = [
    { team_id: 1, player_id: 101, position: 'QB' }, { team_id: 1, player_id: 102, position: 'RB' },
    { team_id: 1, player_id: 103, position: 'RB' }, { team_id: 1, player_id: 104, position: 'WR' },
    { team_id: 1, player_id: 105, position: 'WR' }, { team_id: 1, player_id: 106, position: 'TE' },
    { team_id: 1, player_id: 107, position: 'K' }, { team_id: 1, player_id: 108, position: 'DEF' },
    { team_id: 2, player_id: 201, position: 'QB' }, { team_id: 2, player_id: 202, position: 'RB' },
    { team_id: 2, player_id: 203, position: 'WR' }, { team_id: 2, player_id: 204, position: 'WR' },
    { team_id: 2, player_id: 205, position: 'TE' }, { team_id: 2, player_id: 206, position: 'K' },
    { team_id: 2, player_id: 207, position: 'DEF' },
  ];
  const weekly = new Map(roster.map((r, i) => [r.player_id, 3 + i * 1.75]));
  const calls = [];
  t.mock.method(projectionService, 'getWeeklyProjections', async (args) => {
    calls.push(args);
    return { pointsFor: (playerId) => weekly.get(playerId) ?? null };
  });
  t.mock.method(projectionService, 'getWeekProjections', () => {
    throw new Error('the pool projection must not price a League');
  });
  let stored = null;
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: teams })],
    [select('matchups'), () => ({ rows: [] })],
    [select('team_players'), () => ({ rows: roster })],
    [insert('league_analytics'), (text, params) => {
      stored = JSON.parse(params[3]);
      return { rows: [] };
    }],
    [/^/, () => ({ rows: [] })],
  ]);
  fake.install(t);
  await computeLeagueOdds({ leagueId: 1, runs: 200, seed: 7 });

  assert.equal(calls.length, 1, 'one Weekly read prices the whole League');
  assert.deepStrictEqual(calls[0].league, league);
  assert.deepStrictEqual(new Set(calls[0].playerIds), new Set(roster.map((r) => r.player_id)));

  // Expected: the real optimalLineup total over the League's own slots, filled, rounded as powerRankings rounds.
  const { rosterSlots } = parseLineupSettings(league);
  const expectedAvg = (teamId) => {
    const candidates = roster
      .filter((r) => r.team_id === teamId)
      .map((r) => ({ playerId: r.player_id, position: r.position }));
    const total = optimalLineup({ rosterSlots, candidates, pointsFor: weekly, fillEverySlot: true }).total;
    return Math.round(total * 100) / 100;
  };
  const avg = new Map(stored.rankings.map((r) => [r.teamId, r.avgScore]));
  assert.equal(avg.get(1), expectedAvg(1), 'Team 1 Avg Score is its League-scored lineup');
  assert.equal(avg.get(2), expectedAvg(2), 'Team 2 Avg Score is its League-scored lineup');
});
