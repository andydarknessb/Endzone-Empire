const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const userRouter = require('../routes/user.router');

/**
 * The Postgame cutscene routes on the user router (ADR 0052): the due list
 * and the idempotent seen write. The service has its own suite; here the
 * concern is the HTTP contract: status codes, the body shape, and that the
 * routes are authenticated.
 */

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'user-router-postgame-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/user', userRouter);

const VIEWER = 7;
const authed = () => `Bearer ${signToken({ id: VIEWER, username: 'viewer' })}`;

const LEAGUE = { id: 71, name: 'Winsconsota', current_season: 2026, current_week: 5, my_team_id: 248, my_team_name: 'Crunchers' };
const MATCHUPS = {
  904: { id: 904, league_id: 71, season: 2026, week: 4, home_team_id: 248, away_team_id: 488, home_score: '114.50', away_score: '98.20', final: true, is_playoff: false },
  905: { id: 905, league_id: 71, season: 2026, week: 4, home_team_id: 488, away_team_id: 500, home_score: '101.00', away_score: '99.00', final: true, is_playoff: false },
  906: { id: 906, league_id: 71, season: 2026, week: 4, home_team_id: 248, away_team_id: 500, home_score: '90.00', away_score: '80.00', final: true, is_playoff: false },
  // Week 3 of a league on week 5 is already expired (ADR 0052): the next week's Kickoff has passed.
  907: { id: 907, league_id: 71, season: 2026, week: 3, home_team_id: 248, away_team_id: 500, home_score: '77.00', away_score: '70.00', final: true, is_playoff: false },
};

function mockPool(t, { league = LEAGUE, matchups = [MATCHUPS[904], MATCHUPS[905]], seeds = [], seen = [], prefs = null } = {}) {
  return createFakePool([
    [/FROM "notification_prefs"/, () => ({ rows: prefs ? [{ prefs }] : [] })],
    [/AS "my_team_id"/, () => ({ rows: [league] })],
    [/"avatar_static_url" FROM "teams"/, () => ({ rows: [] })],
    [/^SELECT "teams"."id", "teams"."league_id", "teams"."name" FROM "teams"/, () => ({
      rows: [
        { id: 248, league_id: 71, name: 'Crunchers' },
        { id: 488, league_id: 71, name: 'Hitmen' },
        { id: 500, league_id: 71, name: 'Third Wheels' },
      ],
    })],
    [/FROM "matchups" JOIN "leagues"/, () => ({ rows: matchups })],
    [/FROM "matchups" WHERE "id"/, (text, params) => ({ rows: matchups.filter((m) => m.id === Number(params[0])) })],
    [/FROM "postgame_cutscene_views"/, () => ({ rows: seen.map((matchup_id) => ({ matchup_id })) })],
    [/FROM "nfl_games"/, () => ({ rows: [] })],
    [/FROM "playoff_seeds"/, () => ({ rows: seeds })],
    [/FROM "trophies"/, () => ({ rows: [] })],
    [/FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^INSERT INTO "postgame_cutscene_views"/, () => ({ rows: [], rowCount: 1 })],
  ]).install(t);
}

test('GET /api/user/postgame-cutscenes answers { cutscenes } with the viewer\'s due Matchup', async (t) => {
  mockPool(t);
  const res = await request(app).get('/api/user/postgame-cutscenes').set('Authorization', authed());
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ['cutscenes']);
  assert.equal(res.body.cutscenes.length, 1);
  const [item] = res.body.cutscenes;
  assert.deepEqual(Object.keys(item), [
    'matchupId', 'leagueId', 'leagueName', 'season', 'week', 'playoff', 'outcome', 'me', 'opponent', 'record', 'standing', 'awards', 'narrative',
    'playoffScene', 'consolation', 'round', 'seed',
  ]);
  assert.equal(item.matchupId, 904);
  assert.equal(item.outcome, 'win');
  assert.equal(item.me.teamId, 248);
});

test('a playoff Matchup over HTTP carries its scene, consolation flag, round and seed', async (t) => {
  mockPool(t, {
    league: { ...LEAGUE, current_week: 6, regular_season_weeks: 4, playoff_teams: 4 },
    matchups: [{
      id: 906, league_id: 71, season: 2026, week: 6, home_team_id: 248, away_team_id: 488,
      home_score: '110.00', away_score: '100.00', final: true, is_playoff: true, is_consolation: false,
    }],
    seeds: [{ league_id: 71, season: 2026, team_id: 248, seed: 2 }],
  });
  const res = await request(app).get('/api/user/postgame-cutscenes').set('Authorization', authed());
  assert.equal(res.status, 200);
  assert.equal(res.body.cutscenes.length, 1);
  const [item] = res.body.cutscenes;
  assert.equal(item.matchupId, 906);
  assert.equal(item.playoffScene, 'champion');
  assert.equal(item.consolation, false);
  assert.deepEqual(item.round, { name: 'Final', next: null });
  assert.equal(item.seed, 2);
});

// The Playoff result push deep link (ADR 0052 amendment, #3512): ?matchupId=
// names one Matchup that plays even when seen, first in the list, until it expires.
const dueIds = async (t, query, options) => {
  mockPool(t, options);
  const res = await request(app).get(`/api/user/postgame-cutscenes${query}`).set('Authorization', authed());
  assert.equal(res.status, 200);
  return res.body.cutscenes.map((c) => c.matchupId);
};

test('a seen Matchup named by matchupId comes back first, ahead of the rest', async (t) => {
  const ids = await dueIds(t, '?matchupId=906', { matchups: [MATCHUPS[904], MATCHUPS[906]], seen: [906] });
  assert.deepEqual(ids, [906, 904]);
});

test('without matchupId a seen Matchup stays filtered out', async (t) => {
  const ids = await dueIds(t, '', { matchups: [MATCHUPS[904], MATCHUPS[906]], seen: [906] });
  assert.deepEqual(ids, [904]);
});

test('an expired Matchup named by matchupId does not come back', async (t) => {
  const ids = await dueIds(t, '?matchupId=907', { matchups: [MATCHUPS[904], MATCHUPS[907]], seen: [907] });
  assert.deepEqual(ids, [904]);
});

test("another Manager's Matchup named by matchupId adds nothing", async (t) => {
  const ids = await dueIds(t, '?matchupId=905');
  assert.deepEqual(ids, [904]);
});

test('with postgameCutscenes off the list is empty, even with matchupId', async (t) => {
  const ids = await dueIds(t, '?matchupId=906', { matchups: [MATCHUPS[906]], seen: [906], prefs: { postgameCutscenes: false } });
  assert.deepEqual(ids, []);
});

test('the routes require authentication', async (t) => {
  const fake = mockPool(t);
  assert.equal((await request(app).get('/api/user/postgame-cutscenes')).status, 401);
  assert.equal((await request(app).post('/api/user/postgame-cutscenes/904/seen')).status, 401);
  // A refusal that protects a mutation proves it wrote nothing (refusal-tests.md).
  assert.equal(fake.matching(/^INSERT INTO "postgame_cutscene_views"/).length, 0);
  assert.equal(fake.calls.length, 0);
});

test('POST .../:matchupId/seen answers 204 twice for the same Matchup (idempotent)', async (t) => {
  const fake = mockPool(t);
  for (let i = 0; i < 2; i += 1) {
    const res = await request(app).post('/api/user/postgame-cutscenes/904/seen').set('Authorization', authed());
    assert.equal(res.status, 204);
    assert.equal(res.text, '');
  }
  const inserts = fake.matching(/^INSERT INTO "postgame_cutscene_views"/);
  assert.equal(inserts.length, 2);
  assert.match(inserts[0].text, /ON CONFLICT DO NOTHING/);
  assert.deepEqual(inserts[0].params, [VIEWER, 904]);
});

test('POST .../:matchupId/seen answers 404 for a Matchup the viewer holds no Team in', async (t) => {
  const fake = mockPool(t);
  for (const id of ['905', '424242']) {
    const res = await request(app).post(`/api/user/postgame-cutscenes/${id}/seen`).set('Authorization', authed());
    assert.equal(res.status, 404);
  }
  assert.equal(fake.matching(/^INSERT INTO/).length, 0);
});

test('POST .../:matchupId/seen answers 400 for a non-integer id, before touching the database', async (t) => {
  const fake = mockPool(t);
  for (const id of ['abc', '1.5', '-3', '0', '99999999999']) {
    const res = await request(app).post(`/api/user/postgame-cutscenes/${id}/seen`).set('Authorization', authed());
    assert.equal(res.status, 400, `id ${id}`);
  }
  assert.equal(fake.calls.length, 0);
});

test('a failing read answers 500 without leaking the error', async (t) => {
  createFakePool([[/./, () => { throw new Error('boom: secret detail'); }]]).install(t);
  t.mock.method(console, 'error', () => {});
  const res = await request(app).get('/api/user/postgame-cutscenes').set('Authorization', authed());
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(res.body), /secret detail/);
});
