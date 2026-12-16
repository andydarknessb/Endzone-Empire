/**
 * #3418: GET /api/league/:id/bracket returns both brackets of the League's
 * current season. Over HTTP on the fake pool, as scoringStandings.route.test.js
 * does. The fake answers each matcher as the database would: a matchup or seed
 * read whose SQL scopes by season gets only that season's rows.
 */
const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const leagueRouter = require('../routes/league.router');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'league-bracket-route-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/league', leagueRouter);

const authed = `Bearer ${signToken({ id: 9, username: 'member' })}`;
const SEASON = 2026;
const REGULAR_WEEKS = 3;
const NAMES = {
  1: 'Alpha', 2: 'Bravo', 3: 'Charlie', 4: 'Delta', 5: 'Echo',
  6: 'Foxtrot', 7: 'Golf', 8: 'Hotel', 9: 'India', 10: 'Juliet',
};
const TEAMS = Object.entries(NAMES).map(([id, name]) => ({ id: Number(id), name }));

const league = (over = {}) => ({
  id: 1,
  current_season: SEASON,
  regular_season_weeks: REGULAR_WEEKS,
  playoff_teams: 6,
  playoff_consolation: false,
  season_status: 'playoffs',
  ...over,
});

// A playoff Matchup row as the matchups table holds it; round N is week REGULAR_WEEKS + N.
const game = (id, round, home, away, {
  scores = [0, 0], final = false, consolation = false, season = SEASON, week = REGULAR_WEEKS + round,
} = {}) => ({
  id, season, week, playoff_round: round, home_team_id: home, away_team_id: away,
  home_score: scores[0], away_score: scores[1], final,
  is_playoff: true, is_consolation: consolation,
});

// Stored seeds for the given Teams, in order: the first is seed 1.
const seedRows = (teamIds, season = SEASON) => teamIds.map((team_id, i) => ({ team_id, seed: i + 1, season }));

function bracketWorld(t, { row = league(), teams = TEAMS, matchups = [], playoffSeeds = [], consolationSeeds = [], trophies = [], member = true } = {}) {
  const scoped = (text, rows) => (
    text.includes('"leagues"."current_season"') ? rows.filter((r) => r.season === row.current_season) : rows
  );
  return createFakePool([
    [/^SELECT 1 FROM "teams" WHERE "league_id" = \$1 AND "owner_id" = \$2/, () => ({ rows: member ? [{ 1: 1 }] : [] })],
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1$/, () => ({ rows: [row] })],
    [/^SELECT "id", "name" FROM "teams"/, () => ({ rows: teams })],
    [/FROM "matchups"/, (text, params) => ({
      rows: text.includes('"season" = $2') ? matchups.filter((m) => m.season === params[1]) : matchups,
    })],
    [/FROM "playoff_seeds"/, (text) => ({ rows: scoped(text, playoffSeeds) })],
    [/FROM "consolation_seeds"/, (text) => ({ rows: scoped(text, consolationSeeds) })],
    [/FROM "trophies"/, (text, params) => ({
      rows: text.includes('"season" = $2') ? trophies.filter((r) => r.season === params[1]) : trophies,
    })],
  ]).install(t);
}

async function fetchBracket(t, world) {
  bracketWorld(t, world);
  return request(app).get('/api/league/1/bracket').set('Authorization', authed);
}

// The six-Team bracket: seeds 1 and 2 bye; 3v6 and 4v5 in round one; round two pairs 1 and 2 with the survivors.
const SIX_SEEDS = seedRows([1, 2, 3, 4, 5, 6]);
const roundOne = (scores = { a: [100, 90], b: [80, 95] }) => [
  game(1, 1, 3, 6, { scores: scores.a, final: true }),
  game(2, 1, 4, 5, { scores: scores.b, final: true }),
];

test('bracket: seeds in order, round two paired from the survivors, byes, and round three present with no games', async (t) => {
  const res = await fetchBracket(t, {
    playoffSeeds: SIX_SEEDS,
    matchups: [
      ...roundOne(),
      game(3, 2, 1, 5),
      game(4, 2, 2, 3),
    ],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.season, SEASON);
  assert.equal(res.body.created, true);
  assert.equal(res.body.regularSeasonWeeks, REGULAR_WEEKS);
  assert.equal(res.body.championTeamId, null);
  assert.equal(res.body.consolation, null);
  const { playoff } = res.body;
  assert.deepEqual(playoff.seeds, [1, 2, 3, 4, 5, 6].map((id) => ({ teamId: id, seed: id, teamName: NAMES[id] })));
  assert.equal(playoff.rounds.length, 3);
  const [r1, r2, r3] = playoff.rounds;
  assert.deepEqual(r1.games.map((g) => [g.homeTeamId, g.awayTeamId]), [[3, 6], [4, 5]]);
  assert.deepEqual(r1.byeTeamIds, [1, 2]);
  assert.deepEqual(r2.games.map((g) => [g.homeTeamId, g.awayTeamId]), [[1, 5], [2, 3]]);
  assert.deepEqual(r2.byeTeamIds, []);
  assert.deepEqual(r3, { round: 3, week: REGULAR_WEEKS + 3, games: [], byeTeamIds: [] });
});

test('bracket: a final game advances the Team that plays later, not the higher stored score', async (t) => {
  // 4v5 is stored with the away Team (5) ahead, but Advance week built round two around 4.
  const res = await fetchBracket(t, {
    playoffSeeds: SIX_SEEDS,
    matchups: [
      ...roundOne({ a: [100, 90], b: [80, 95] }),
      game(3, 2, 4, 1),
      game(4, 2, 2, 3),
    ],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [r1] = res.body.playoff.rounds;
  assert.equal(r1.games[0].advancedTeamId, 3);
  assert.equal(r1.games[1].advancedTeamId, 4);
});

// A complete six-Team season: the final is week REGULAR_WEEKS + 3, Team 1 hosts Team 3.
const COMPLETE_BRACKET = [
  ...roundOne({ a: [100, 90], b: [80, 95] }),
  game(3, 2, 1, 5, { scores: [90, 85], final: true }),
  game(4, 2, 2, 3, { scores: [70, 77], final: true }),
];

test('bracket: a level final with no champion Trophy row goes to the home Team', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ season_status: 'complete' }),
    playoffSeeds: SIX_SEEDS,
    matchups: [...COMPLETE_BRACKET, game(5, 3, 1, 3, { week: REGULAR_WEEKS + 3, scores: [100, 100], final: true })],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  const final = res.body.playoff.rounds[2].games[0];
  assert.equal(final.advancedTeamId, 1);
  assert.equal(res.body.championTeamId, 1);
});

test('bracket: a champion Trophy row decides a level final over the home Team', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ season_status: 'complete' }),
    playoffSeeds: SIX_SEEDS,
    trophies: [{ team_id: 3, season: SEASON }],
    matchups: [...COMPLETE_BRACKET, game(5, 3, 1, 3, { week: REGULAR_WEEKS + 3, scores: [100, 100], final: true })],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  const final = res.body.playoff.rounds[2].games[0];
  assert.equal(final.advancedTeamId, 3);
  assert.equal(res.body.championTeamId, 3);
});

test('bracket: a game that is not final has no advancedTeamId, and the champion waits for the final', async (t) => {
  const res = await fetchBracket(t, {
    playoffSeeds: SIX_SEEDS,
    matchups: [...COMPLETE_BRACKET, game(5, 3, 1, 3, { week: REGULAR_WEEKS + 3 })],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.playoff.rounds[2].games[0].advancedTeamId, null);
  assert.equal(res.body.championTeamId, null);
});

const CONSOLATION_GAMES = [
  game(10, 1, 7, 10, { consolation: true, scores: [60, 50], final: true }),
  game(11, 1, 8, 9, { consolation: true, scores: [70, 65], final: true }),
];

test('bracket: consolation is its own bracket, and the championship rounds carry none of its games', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ playoff_consolation: true }),
    playoffSeeds: SIX_SEEDS,
    consolationSeeds: seedRows([7, 8, 9, 10]),
    matchups: [...roundOne(), ...CONSOLATION_GAMES],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  const { consolation, playoff } = res.body;
  assert.deepEqual(consolation.seeds.map((s) => s.teamId), [7, 8, 9, 10]);
  assert.equal(consolation.rounds.length, 2);
  assert.deepEqual(consolation.rounds[0].games.map((g) => g.matchupId), [10, 11]);
  assert.deepEqual(playoff.rounds[0].games.map((g) => g.matchupId), [1, 2]);
  assert.deepEqual(playoff.rounds.flatMap((r) => r.games).map((g) => g.matchupId), [1, 2]);
});

test('bracket: consolation is null when the League has no Consolation bracket', async (t) => {
  const res = await fetchBracket(t, {
    playoffSeeds: SIX_SEEDS,
    matchups: roundOne(),
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.consolation, null);
});

test('bracket: before Advance week creates it, created is false and both brackets are null', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ season_status: 'regular', regular_season_weeks: 13 }),
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.created, false);
  assert.equal(res.body.regularSeasonWeeks, 13);
  assert.equal(res.body.playoff, null);
  assert.equal(res.body.consolation, null);
  assert.equal(res.body.championTeamId, null);
});

test('bracket: only the current season: a previous season\'s playoff games and seeds stay out', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ playoff_consolation: true }),
    playoffSeeds: [...SIX_SEEDS, ...seedRows([6, 5, 4, 3, 2, 1], 2025)],
    consolationSeeds: [...seedRows([7, 8, 9, 10]), ...seedRows([1, 2, 3, 4], 2025)],
    matchups: [
      ...roundOne(),
      game(90, 1, 1, 2, { season: 2025, scores: [70, 60], final: true }),
      game(91, 1, 3, 4, { season: 2025, scores: [50, 55], final: true }),
    ],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.playoff.seeds.map((s) => s.seed), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(res.body.consolation.seeds.map((s) => s.teamId), [7, 8, 9, 10]);
  assert.deepEqual(res.body.playoff.rounds.flatMap((r) => r.games).map((g) => g.matchupId), [1, 2]);
});

test('bracket: a League with fewer Teams than playoff slots plays a bracket of its own size', async (t) => {
  // Four Teams in a six-slot League: Advance week plays two rounds, so the bracket has two.
  const res = await fetchBracket(t, {
    row: league({ season_status: 'complete' }),
    teams: TEAMS.slice(0, 4),
    playoffSeeds: seedRows([1, 2, 3, 4]),
    matchups: [
      game(1, 1, 1, 4, { scores: [90, 80], final: true }),
      game(2, 1, 2, 3, { scores: [70, 60], final: true }),
      game(3, 2, 1, 2, { scores: [100, 100], final: true }),
    ],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.playoff.rounds.length, 2);
  assert.equal(res.body.championTeamId, 1);
});

test('bracket: a previous season\'s champion Trophy does not decide this season\'s final', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ season_status: 'complete' }),
    playoffSeeds: SIX_SEEDS,
    trophies: [{ team_id: 3, season: SEASON - 1 }],
    matchups: [...COMPLETE_BRACKET, game(5, 3, 1, 3, { week: REGULAR_WEEKS + 3, scores: [100, 100], final: true })],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.championTeamId, 1);
});

test('bracket: a pick\'em-only League never has a bracket, even once complete', async (t) => {
  const res = await fetchBracket(t, { row: league({ season_status: 'complete', pickem_only: true }) });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.created, false);
  assert.equal(res.body.playoff, null);
  assert.equal(res.body.consolation, null);
});

test('bracket: a legacy Consolation bracket with no seed rows still shows its games', async (t) => {
  const res = await fetchBracket(t, {
    row: league({ playoff_consolation: true }),
    playoffSeeds: SIX_SEEDS,
    matchups: [...roundOne(), ...CONSOLATION_GAMES],
  });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.consolation.seeds, []);
  assert.deepEqual(res.body.consolation.rounds[0].games.map((g) => g.matchupId), [10, 11]);
});

test('bracket: a non-member gets a 403 before any League data is read', async (t) => {
  const fake = bracketWorld(t, { member: false, playoffSeeds: SIX_SEEDS, matchups: roundOne() });
  const res = await request(app).get('/api/league/1/bracket').set('Authorization', authed);

  assert.equal(res.status, 403, JSON.stringify(res.body));
  assert.equal(fake.calls.length, 1);
  assert.match(fake.calls[0].text, /^SELECT 1 FROM "teams"/);
});

test('bracket: a non-numeric league id is a 400', async (t) => {
  bracketWorld(t);
  const res = await request(app).get('/api/league/abc/bracket').set('Authorization', authed);

  assert.equal(res.status, 400, JSON.stringify(res.body));
});
