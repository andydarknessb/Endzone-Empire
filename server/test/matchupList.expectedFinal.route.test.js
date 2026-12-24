const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool, select } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const leagueRouter = require('../routes/league.router');
const projectionService = require('../services/projection.service');
const clock = require('../modules/clock');

/**
 * GET /api/league/:id/matchups carries each side's expected final and
 * players remaining (`home_expected_final`, `away_expected_final`,
 * `home_players_remaining`, `away_players_remaining`; number or null) so
 * Game Center can show them without one detail fetch per matchup. The
 * numbers come from expectedFinal.service, the one producer shared with the
 * detail route and the live-score socket; this suite drives the real route
 * and the real producer over the fake pool, mocking only the projection
 * run, and checks the route's contract: the league row is fetched only when
 * an open matchup exists, rows are decorated in place, and a projection
 * outage still answers 200 with nulls.
 */

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'matchup-list-expected-final-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/league', leagueRouter);

const LEAGUE_ID = 1;
const LEAGUE = { id: LEAGUE_ID, scoring_preset: 'half_ppr', best_ball: false, current_season: 2026 };
const authed = (userId) => `Bearer ${signToken({ id: userId, username: `u${userId}` })}`;

const row = (overrides = {}) => ({
  id: 7,
  league_id: LEAGUE_ID,
  season: 2026,
  week: 2,
  home_team_id: 11,
  away_team_id: 12,
  home_score: '0',
  away_score: '0',
  final: false,
  home_team_name: 'Gridiron Ghosts',
  away_team_name: 'Sunday Scaries',
  home_team_avatar_url: null,
  away_team_avatar_url: null,
  home_team_avatar_static_url: null,
  away_team_avatar_static_url: null,
  ...overrides,
});

const OPEN = row({ id: 7, week: 2 });
const FINAL = row({ id: 6, week: 1, final: true, home_score: '90', away_score: '80' });

// Answers the list's Matchups query the way Postgres would for the season and
// week predicates the route binds: `"matchups"."season" = $n` names the bound
// parameter, so the fake filters on what the SQL asks, not on the fixture.
function matchupsFor(matchups, text, params) {
  const season = /"matchups"\."season" = \$(\d+)/.exec(text);
  const week = /"matchups"\."week" = \$(\d+)/.exec(text);
  return matchups
    .filter((m) => !season || m.season === params[season[1] - 1])
    .filter((m) => !week || m.week === params[week[1] - 1])
    .map((m) => ({ ...m }));
}

// Home has two starters not yet kicked off (projections 20.25 + 30.1);
// away has one whose game is final at 5.0 actual (50 rushing yards).
const STARTERS = [
  { team_id: 11, player_id: 101, nfl_team: 'KC', injury_status: null, stats: null },
  { team_id: 11, player_id: 102, nfl_team: 'BUF', injury_status: null, stats: null },
  { team_id: 12, player_id: 201, nfl_team: 'DAL', injury_status: null, stats: { rushingYards: 50 } },
];
const PROJECTIONS = new Map([
  [101, { points: 20.25 }],
  [102, { points: 30.1 }],
  [201, { points: 12 }],
]);
const SCHEDULE = [
  { nfl_team: 'KC', kickoff_at: '2026-09-13T17:00:00.000Z' },
  { nfl_team: 'BUF', kickoff_at: '2026-09-13T17:00:00.000Z' },
  { nfl_team: 'DAL', kickoff_at: '2026-09-10T00:20:00.000Z' },
];
const LIVE = [{ home_team: 'DAL', away_team: 'PHI', game_status: 'final' }];
const BYE_ROWS = [];
for (let w = 1; w <= 18; w++) for (const team of ['KC', 'BUF', 'DAL']) BYE_ROWS.push({ nfl_team: team, week: w });

// The route reads its clock through the clock module, so this suite pins a
// fixed instant (before the fixture's 2026-09-13 kickoffs) and the numbers
// are deterministic whenever it runs.
const FIXED_NOW = '2026-09-13T16:00:00.000Z';
const HEALTHY = { outcome: 'recommendable', reason: null, numberTrusted: true };

async function listMatchups(t, { matchups, starters = STARTERS, projections = PROJECTIONS, live = LIVE, narratives = [], league = LEAGUE, query = '', schedule = SCHEDULE }) {
  t.mock.method(clock, 'now', () => new Date(FIXED_NOW));
  t.mock.method(projectionService, 'getWeeklyProjections', async () => {
    if (projections instanceof Error) throw projections;
    // A minimal stand-in for the real result object (#1703): the accessors
    // `expectedFinalsForWeek` calls, reading this file's legacy-shaped
    // `{ points }` fixtures. Every fixture player is Recommendable (ADR 0061).
    return {
      modelVersion: 'test',
      projections,
      pointsFor(id) {
        const entry = projections.get(id);
        if (entry == null) return null;
        const raw = typeof entry === 'object' ? entry.points : entry;
        return Number.isFinite(Number(raw)) ? Number(raw) : null;
      },
      startVerdictFor: () => HEALTHY,
    };
  });
  const fake = createFakePool([
    [/^SELECT 1 FROM "teams"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/FROM "matchups" JOIN "teams" home/, (text, params) => ({ rows: matchupsFor(matchups, text, params) })],
    [select('leagues'), () => ({ rows: [{ ...league }] })],
    [/FROM "league_analytics"/, () => ({ rows: narratives })],
    [/FROM "lineup_entries"/, () => ({ rows: starters })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: BYE_ROWS })],
    [/FROM "live_game_states"/, () => ({ rows: live })],
    [/FROM "nfl_games" WHERE/, () => ({ rows: schedule })],
  ]);
  fake.install(t);

  const res = await request(app)
    .get(`/api/league/${LEAGUE_ID}/matchups${query}`)
    .set('Authorization', authed(42));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(fake.matching(/view_matchup_nfl_games/).length, 1);
  return { body: res.body, fake };
}

test('an open matchup carries both sides; a final one carries null; the projection run is scored under the league row', async (t) => {
  const { body, fake } = await listMatchups(t, { matchups: [OPEN, FINAL] });
  const open = body.find((m) => m.id === 7);
  const done = body.find((m) => m.id === 6);
  // At the pinned instant, before kickoff and with no live row, the two home
  // starters are their full projection and the home side sums to 50.35.
  assert.equal(open.home_expected_final, 50.35);
  assert.equal(open.away_expected_final, 5);
  assert.equal(open.home_players_remaining, 2);
  assert.equal(open.away_players_remaining, 0);
  // Before kickoff nothing has started, so every remaining starter is yet to play.
  assert.equal(open.home_yet_to_play, 2);
  assert.equal(open.away_yet_to_play, 0);
  for (const key of ['home_expected_final', 'away_expected_final', 'home_players_remaining', 'away_players_remaining', 'home_yet_to_play', 'away_yet_to_play']) {
    assert.equal(done[key], null);
  }
  // The shipped contract carries no projected-total field any more.
  assert.equal('home_projected_total' in open, false);
  // One projection run, for every starter, under this league.
  const calls = projectionService.getWeeklyProjections.mock.calls;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].arguments[0].league.id, LEAGUE_ID);
  assert.deepEqual([...calls[0].arguments[0].playerIds].sort(), [101, 102, 201]);
  // The league row was read exactly once.
  assert.equal(fake.matching(/FROM "leagues"/).length, 1);
  // Everything the row carried before still rides along.
  assert.equal(open.home_team_name, 'Gridiron Ghosts');
  assert.equal(done.home_score, '90');
});

test('each row carries its stored preview Narrative, null where none is written', async (t) => {
  const narratives = [{ season: 2026, week: 2, data: { matchups: { 7: { preview: { narrative: 'A close one.' } } } } }];
  const { body } = await listMatchups(t, { matchups: [OPEN, FINAL], narratives });
  assert.equal(body.find((m) => m.id === 7).narrative, 'A close one.');
  assert.equal(body.find((m) => m.id === 6).narrative, null);
  assert.equal(body.find((m) => m.id === 7).postgame, null);
});

test('a stored postgame comes back as postgame, the preview stays in narrative, none stored is null for both', async (t) => {
  const narratives = [{ season: 2026, week: 1, data: { matchups: { 6: { preview: { narrative: 'Pre.' }, postgame: { narrative: 'A rout.' } } } } }];
  const { body } = await listMatchups(t, { matchups: [OPEN, FINAL], narratives });
  const final = body.find((m) => m.id === 6);
  assert.equal(final.postgame, 'A rout.');
  assert.equal(final.narrative, 'Pre.');
  const none = (await listMatchups(t, { matchups: [FINAL] })).body[0];
  assert.equal(none.postgame, null);
  assert.equal(none.narrative, null);
});

test('a team with no starter rows stays null, not zero', async (t) => {
  const { body } = await listMatchups(t, {
    matchups: [OPEN],
    starters: STARTERS.filter((s) => s.team_id === 11),
  });
  assert.equal(body[0].home_expected_final, 50.35);
  assert.equal(body[0].away_expected_final, null);
  assert.equal(body[0].away_players_remaining, null);
});

test('a projection outage leaves the four fields null and the list still answers', async (t) => {
  const { body } = await listMatchups(t, {
    matchups: [OPEN],
    projections: new Error('projection store down'),
  });
  assert.equal(body.length, 1);
  assert.equal(body[0].home_expected_final, null);
  assert.equal(body[0].away_expected_final, null);
});

test('a list with only final matchups reads the league row for its season, never the lineups or projections', async (t) => {
  const { body, fake } = await listMatchups(t, { matchups: [FINAL] });
  assert.equal(body.length, 1);
  assert.equal(body[0].home_expected_final, null);
  // The league row is read for its current_season; attachExpectedFinals scores open rows only.
  assert.equal(fake.matching(/FROM "leagues"/).length, 1);
  assert.equal(fake.matching(/lineup_entries/).length, 0);
  assert.equal(projectionService.getWeeklyProjections.mock.calls.length, 0);
});

// ---------------------------------------------------------------------------
// #3269: after a rollover the list reads the League's current season only. The
// League is at 2027 with no 2027 Matchups yet, so last season's week 1 must not
// come back as this season's. Red on the old list: it had no season predicate.
// ---------------------------------------------------------------------------

const LEAGUE_2027 = { ...LEAGUE, current_season: 2027 };
const LAST_SEASON_WEEK_1 = row({ id: 5, season: 2026, week: 1, final: true, home_score: '97', away_score: '101' });
const NEW_SEASON_WEEK_1 = row({ id: 8, season: 2027, week: 1 });

test('after a rollover, a week request returns no Matchups of the old season', async (t) => {
  const { body } = await listMatchups(t, { matchups: [LAST_SEASON_WEEK_1], league: LEAGUE_2027, query: '?week=1' });
  assert.deepEqual(body, []);
});

test('after a rollover, the no-week list returns no Matchups of the old season either', async (t) => {
  const { body } = await listMatchups(t, { matchups: [LAST_SEASON_WEEK_1], league: LEAGUE_2027 });
  assert.deepEqual(body, []);
});

test('after a rollover, only the new season\'s Matchups come back beside the old ones', async (t) => {
  const matchups = [LAST_SEASON_WEEK_1, NEW_SEASON_WEEK_1];
  const { body } = await listMatchups(t, { matchups, league: LEAGUE_2027, query: '?week=1' });
  assert.deepEqual(body.map((m) => m.id), [8]);
  assert.equal(body[0].season, 2027);
  assert.ok(body[0].status, 'the list row keeps its status');
  const { body: noWeek } = await listMatchups(t, { matchups, league: LEAGUE_2027 });
  assert.deepEqual(noWeek.map((m) => m.id), [8]);
});

// ---------------------------------------------------------------------------
// status on the list row, one row for each of the four values, at a fixed
// instant driven through the route with the real producer over the fake pool.
// ---------------------------------------------------------------------------

test('each list row carries its status: scheduled, live, played and final at a fixed instant', async (t) => {
  const NOW = '2026-09-13T18:00:00.000Z'; // Sunday afternoon
  t.mock.method(clock, 'now', () => new Date(NOW));
  t.mock.method(projectionService, 'getWeeklyProjections', async () => ({
    modelVersion: 'test',
    projections: new Map([21, 22, 23, 24, 25, 26].map((tid) => [tid * 100 + 1, { points: 10 }])),
    pointsFor() { return 10; },
    startVerdictFor: () => HEALTHY,
  }));

  const M = (id, home, away, extra = {}) => row({ id, week: 2, home_team_id: home, away_team_id: away, ...extra });
  const matchups = [
    M(31, 21, 22), // both pre-kickoff, no live row -> scheduled
    M(32, 23, 24), // a game in progress -> live
    M(33, 25, 26), // every game over -> played
    M(34, 27, 28, { final: true, home_score: '100', away_score: '90' }), // settled -> final
  ];
  const starter = (tid, team) => ({ team_id: tid, player_id: tid * 100 + 1, nfl_team: team, injury_status: null, stats: null });
  const starters = [
    starter(21, 'KC'), starter(22, 'BUF'),
    starter(23, 'DAL'), starter(24, 'LAC'),
    starter(25, 'NYG'), starter(26, 'PHI'),
  ];
  const live = [
    { home_team: 'DAL', away_team: 'LAC', game_status: 'in_progress' },
    { home_team: 'NYG', away_team: 'WSH', game_status: 'final' },
    { home_team: 'PHI', away_team: 'NYG', game_status: 'final' },
  ];
  const schedule = [
    { nfl_team: 'KC', kickoff_at: '2026-09-14T00:20:00.000Z' },
    { nfl_team: 'BUF', kickoff_at: '2026-09-14T00:20:00.000Z' },
    { nfl_team: 'DAL', kickoff_at: '2026-09-13T17:00:00.000Z' },
    { nfl_team: 'LAC', kickoff_at: '2026-09-13T17:00:00.000Z' },
    { nfl_team: 'NYG', kickoff_at: '2026-09-13T17:00:00.000Z' },
    { nfl_team: 'PHI', kickoff_at: '2026-09-13T17:00:00.000Z' },
  ];
  const byes = [];
  for (let w = 1; w <= 18; w++) for (const team of ['KC', 'BUF', 'DAL', 'LAC', 'NYG', 'PHI']) byes.push({ nfl_team: team, week: w });

  const fake = createFakePool([
    [/^SELECT 1 FROM "teams"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/FROM "matchups" JOIN "teams" home/, () => ({ rows: matchups.map((m) => ({ ...m })) })],
    [select('leagues'), () => ({ rows: [{ ...LEAGUE }] })],
    [/FROM "lineup_entries"/, () => ({ rows: starters })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: byes })],
    [/FROM "live_game_states"/, () => ({ rows: live })],
    [/FROM "nfl_games" WHERE/, () => ({ rows: schedule })],
  ]);
  fake.install(t);

  const res = await request(app).get(`/api/league/${LEAGUE_ID}/matchups`).set('Authorization', authed(42));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const byId = new Map(res.body.map((m) => [m.id, m]));
  assert.equal(byId.get(31).status, 'scheduled');
  assert.equal(byId.get(32).status, 'live');
  assert.equal(byId.get(33).status, 'played');
  assert.equal(byId.get(34).status, 'final');
});

// ---------------------------------------------------------------------------
// #892: the two week facts on the list row. Red-tell: taking the latest kickoff
// instead of the earliest turns the first case red and no other.
// ---------------------------------------------------------------------------

test('first_kickoff_at is the earliest kickoff among either side\'s starters', async (t) => {
  const { body } = await listMatchups(t, { matchups: [OPEN, FINAL] });
  const open = body.find((m) => m.id === 7);
  // Home starters kick off 2026-09-13T17:00Z; the away starter's game (DAL)
  // kicked off 2026-09-10T00:20Z, which is the matchup's first kickoff.
  assert.equal(open.first_kickoff_at, '2026-09-10T00:20:00.000Z');
  // A final matchup is not decorated: null, like its figures.
  assert.equal(body.find((m) => m.id === 6).first_kickoff_at, null);
});

test('synced_at is the newest live row update for the week, null with no live rows', async (t) => {
  const live = [
    { home_team: 'DAL', away_team: 'PHI', game_status: 'final', updated_at: '2026-09-13T15:58:00.000Z' },
    { home_team: 'KC', away_team: 'LV', game_status: 'scheduled', updated_at: '2026-09-13T15:42:00.000Z' },
  ];
  const { body } = await listMatchups(t, { matchups: [OPEN], live });
  assert.equal(body[0].synced_at, '2026-09-13T15:58:00.000Z');

  const { body: quiet } = await listMatchups(t, { matchups: [OPEN], live: [] });
  assert.equal(quiet[0].synced_at, null);
  // No live row: the schedule still names the first kickoff.
  assert.equal(quiet[0].first_kickoff_at, '2026-09-10T00:20:00.000Z');
});

test('week_first_kickoff_at is the earliest kickoff of the whole NFL week, not the starters\' (LV plays no starter)', async (t) => {
  // LV plays no starter in this League and kicks off a day before the first starter (DAL).
  const schedule = [...SCHEDULE, { nfl_team: 'LV', kickoff_at: '2026-09-09T00:20:00.000Z' }];
  const { body } = await listMatchups(t, { matchups: [OPEN, FINAL], schedule });
  const open = body.find((m) => m.id === 7);
  assert.equal(open.first_kickoff_at, '2026-09-10T00:20:00.000Z');
  assert.equal(open.week_first_kickoff_at, '2026-09-09T00:20:00.000Z');
  assert.equal(body.find((m) => m.id === 6).week_first_kickoff_at, null);
});

test('week_last_kickoff_at is the latest kickoff of the whole NFL week, null on a final row (#3624)', async (t) => {
  // SEA plays no starter in this League and kicks off a day after every other game of the week.
  const schedule = [...SCHEDULE, { nfl_team: 'SEA', kickoff_at: '2026-09-14T17:00:00.000Z' }];
  const { body } = await listMatchups(t, { matchups: [OPEN, FINAL], schedule });
  const open = body.find((m) => m.id === 7);
  assert.equal(open.week_first_kickoff_at, '2026-09-10T00:20:00.000Z');
  assert.equal(open.week_last_kickoff_at, '2026-09-14T17:00:00.000Z');
  assert.equal(body.find((m) => m.id === 6).week_last_kickoff_at, null);
});

test('a non-member gets 403 and the matchups are never read', async (t) => {
  const fake = createFakePool([
    [/^SELECT 1 FROM "teams"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const res = await request(app).get(`/api/league/${LEAGUE_ID}/matchups`).set('Authorization', authed(99));
  assert.equal(res.status, 403);
  assert.deepEqual(res.body, { error: 'not a member of this league' });
  assert.equal(fake.matching(/FROM "matchups"/).length, 0);
});
