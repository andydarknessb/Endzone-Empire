const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const leagueRouter = require('../routes/league.router');
const userRouter = require('../routes/user.router');
const expectedFinalService = require('../services/expectedFinal.service');
const clock = require('../modules/clock');

/**
 * GET /api/league?include=status (Home v2, contract B): each league row the
 * caller belongs to gains a `status` block (phase, week, record, standing,
 * this week's matchup, lineup, pick'em, draft; each key only where it
 * applies) and a `statusError` flag. Driven through the real route over the
 * fake pool; only the expected-final producer is mocked, at the seam the
 * matchup list suites already use. Without the flag the response is exactly
 * today's list.
 */

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'league-list-status-route-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/league', leagueRouter);
// The to-do list, to prove a card and its to-do row agree.
app.use('/api/user', userRouter);

const USER_ID = 7;
const authed = () => `Bearer ${signToken({ id: USER_ID, username: 'member' })}`;
// Sunday of week 4, before the early games.
const NOW = '2026-10-04T16:00:00.000Z';

const LEAGUES = {
  fantasy: {
    id: 71, name: 'Winsconsota', pickem_only: false, best_ball: false,
    draft_status: 'complete', season_status: 'regular',
    current_season: 2026, current_week: 4,
    roster_slots: [{ key: 'QB', count: 1 }, { key: 'FLEX', count: 1 }],
    scoring_preset: 'half_ppr', max_teams: 12, draft_date: null, draft_timezone: null,
    my_team_id: 11, my_team_name: 'Cheese Curds', team_count: 4,
    is_owner: true, is_commissioner: true,
  },
  pickem: {
    id: 72, name: 'Office Pool', pickem_only: true, best_ball: false,
    draft_status: 'pending', season_status: 'regular',
    current_season: 2026, current_week: 4,
    max_teams: 20, draft_date: null, draft_timezone: null,
    my_team_id: 21, my_team_name: 'Picker', team_count: 8,
    is_owner: false, is_commissioner: false,
  },
  preDraft: {
    id: 73, name: 'Draft Soon', pickem_only: false, best_ball: false,
    draft_status: 'pending', season_status: 'regular',
    current_season: 2026, current_week: 1,
    max_teams: 12, draft_date: '2026-10-11T00:00:00.000Z', draft_timezone: 'America/Chicago',
    my_team_id: 31, my_team_name: 'Early Bird', team_count: 9,
    is_owner: true, is_commissioner: true,
  },
};

const TEAMS = [
  { id: 11, league_id: 71, name: 'Cheese Curds' },
  { id: 12, league_id: 71, name: 'Frozen Tundra FC' },
  { id: 13, league_id: 71, name: 'Lake Effect' },
  { id: 14, league_id: 71, name: 'Supper Club' },
];

const matchup = (id, week, home, away, hs, as, final = true) => ({
  id, league_id: 71, season: 2026, week, home_team_id: home, away_team_id: away,
  home_score: String(hs), away_score: String(as), final, is_playoff: false,
});
// Cheese Curds (11), Frozen Tundra (12) and Supper Club (14) all go 2-1 and
// split their head to heads, so points for orders them: 12 (331), 11 (318),
// 14 (264). computeStandings' own order, so Cheese Curds are 2 of 4.
const MATCHUPS = [
  matchup(901, 1, 11, 12, 110, 100),
  matchup(902, 1, 13, 14, 90, 95),
  matchup(903, 2, 13, 11, 80, 120),
  matchup(904, 2, 12, 14, 130, 70),
  matchup(905, 3, 11, 14, 88, 99),
  matchup(906, 3, 12, 13, 101, 97),
  matchup(912, 4, 12, 11, 71.2, 87.4, false),
  matchup(913, 4, 13, 14, 0, 0, false),
];

// Team 11's week 4 lineup: a KC quarterback and no FLEX.
const LINEUP_ROWS = [
  { team_id: 11, slot: 'QB', name: 'Quarterback', injury_status: null, ir_attested: false, nfl_team: 'KC', on_bye: false },
  { team_id: 11, slot: 'BENCH', name: 'Late Back', injury_status: null, ir_attested: false, nfl_team: 'GB', on_bye: false },
];
const KICKOFF_ROWS = [
  { season: 2026, week: 4, nfl_team: 'KC', kickoff_at: '2026-10-04T17:00:00.000Z' },
  { season: 2026, week: 4, nfl_team: 'LV', kickoff_at: '2026-10-04T17:00:00.000Z' },
  { season: 2026, week: 4, nfl_team: 'GB', kickoff_at: '2026-10-05T00:20:00.000Z' },
  { season: 2026, week: 4, nfl_team: 'MIN', kickoff_at: '2026-10-05T00:20:00.000Z' },
];
// The pick'em slate reads nfl_games itself (both rows of a pair).
const SLATE_ROWS = [
  { week: 4, nfl_team: 'KC', opponent: 'LV', kickoff_at: '2026-10-04T17:00:00.000Z', game_key: 'g1', roof: null, home_away: 'home' },
  { week: 4, nfl_team: 'LV', opponent: 'KC', kickoff_at: '2026-10-04T17:00:00.000Z', game_key: 'g1', roof: null, home_away: 'away' },
  { week: 4, nfl_team: 'GB', opponent: 'MIN', kickoff_at: '2026-10-05T00:20:00.000Z', game_key: 'g2', roof: null, home_away: 'home' },
  { week: 4, nfl_team: 'MIN', opponent: 'GB', kickoff_at: '2026-10-05T00:20:00.000Z', game_key: 'g2', roof: null, home_away: 'away' },
];

const figures = (expectedFinal, playersRemaining, yetToPlay) => ({
  expectedFinal,
  playersRemaining,
  yetToPlay,
  statusReliable: true,
  firstKickoffAt: '2026-10-04T17:00:00.000Z',
  syncedAt: null,
  starters: [{ gameState: 'in_progress', availability: { available: true, reason: null } }],
  bench: [],
});

function world(t, { leagues = Object.values(LEAGUES), overrides = [], matchups = MATCHUPS, now = NOW } = {}) {
  t.mock.method(clock, 'now', () => new Date(now));
  t.mock.method(expectedFinalService, 'expectedFinalsForWeek', async () => new Map([
    [11, figures(118.6, 4, 2)],
    [12, figures(104.1, 3, 1)],
  ]));
  const fake = createFakePool([
    ...overrides,
    [/AS "is_commissioner" FROM "leagues"/, () => ({ rows: leagues.map((l) => ({ ...l })) })],
    [/^SELECT "teams"\."id", "teams"\."league_id", "teams"\."name" FROM "teams"/, () => ({ rows: TEAMS })],
    [/FROM "matchups"/, () => ({ rows: matchups })],
    [/FROM "source"/, () => ({ rows: LINEUP_ROWS })],
    [/FROM "nfl_games" JOIN unnest/, () => ({ rows: KICKOFF_ROWS })],
    [/FROM "pickem_settings"/, () => ({ rows: [] })],
    [/fn_normalize_nfl_team\("opponent"\)/, () => ({ rows: SLATE_ROWS })],
    [/FROM "live_game_states"/, () => ({ rows: [] })],
    [/FROM "pickem_picks"/, () => ({ rows: [{ league_id: 72, user_id: USER_ID, week: 4, team_pair: 'KC|LV', picked_team: 'KC', confidence: 1 }] })],
    // The season standings: the members of each pick'em league, no recaps yet.
    [/^SELECT "league_id", "owner_id", "name" FROM "teams"/, () => ({ rows: [
      { league_id: 72, owner_id: USER_ID, name: 'Picker' },
      { league_id: 72, owner_id: 8, name: 'Rival' },
      { league_id: 71, owner_id: USER_ID, name: 'Cheese Curds' },
    ] })],
    [/FROM "private"."game_recaps"/, () => ({ rows: [] })],
  ]);
  fake.install(t);
  return fake;
}

test('without include=status the list is today\'s response byte for byte, from its one query', async (t) => {
  const fake = world(t);
  const res = await request(app).get('/api/league').set('Authorization', authed());
  assert.equal(res.status, 200);
  assert.equal(res.text, JSON.stringify(Object.values(LEAGUES)));
  assert.equal(fake.calls.length, 1);
  assert.deepEqual(fake.calls[0].params, [USER_ID]);
});

// #2274: the anonymous presenter-board credential rides on the leagues row but
// belongs to no member-facing list, on either path.
test('the list never carries the draft share token, with or without include=status', async (t) => {
  const leagues = Object.values(LEAGUES).map((l) => ({ ...l, draft_share_token: 'secret-token' }));
  world(t, { leagues });
  for (const path of ['/api/league', '/api/league?include=status']) {
    const res = await request(app).get(path).set('Authorization', authed());
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.length > 0);
    assert.equal(res.text.includes('secret-token'), false, path);
    assert.ok(res.body.every((l) => !('draft_share_token' in l)), path);
  }
});

test('a fantasy league in season carries phase, week, record, standing, matchup and lineup, and nothing else', async (t) => {
  world(t);
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const row = res.body.find((l) => l.id === 71);
  // Every column the list already carried still rides along.
  assert.equal(row.name, 'Winsconsota');
  assert.equal(row.my_team_id, 11);
  assert.equal(row.statusError, false);
  assert.deepEqual(row.status, {
    phase: 'in-season',
    week: 4,
    record: { wins: 2, losses: 1, ties: 0 },
    standing: { rank: 2, of: 4 },
    matchup: {
      id: 912,
      status: 'live',
      kickoffAt: '2026-10-04T17:00:00.000Z',
      opponent: { teamId: 12, name: 'Frozen Tundra FC' },
      my: { score: 87.4, expectedFinal: 118.6, playersRemaining: 4, yetToPlay: 2 },
      opp: { score: 71.2, expectedFinal: 104.1, playersRemaining: 3, yetToPlay: 1 },
      winProbability: null,
      isPlayoff: false,
      isConsolation: false,
      viewerIsHome: false,
    },
    lineup: {
      emptySlots: ['FLEX'],
      problems: ['1 empty FLEX slot'],
      nextLockAt: '2026-10-04T17:00:00.000Z',
    },
  });
});

test('a pick\'em-only league carries only its pick\'em week; a pre-draft league only its draft', async (t) => {
  world(t);
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  const pickem = res.body.find((l) => l.id === 72);
  // No points exist yet, so there is no season standing to show (not a rank by Team name).
  assert.deepEqual(pickem.status, {
    phase: 'in-season',
    week: 4,
    pickem: {
      made: 1, total: 2, missing: 1, nextLockAt: '2026-10-05T00:20:00.000Z',
      weekPoints: 0, finals: 0, inProgress: false,
    },
  });
  const preDraft = res.body.find((l) => l.id === 73);
  assert.deepEqual(preDraft.status, {
    phase: 'pre-draft',
    draft: { date: '2026-10-11T00:00:00.000Z', timezone: 'America/Chicago', seatsFilled: 9, maxTeams: 12 },
  });
  assert.equal(preDraft.statusError, false);
});

test('a fantasy league with pick\'em on carries both; a bye week carries matchup null', async (t) => {
  world(t, {
    leagues: [LEAGUES.fantasy],
    matchups: MATCHUPS.filter((m) => m.id !== 912),
    overrides: [[/FROM "pickem_settings"/, () => ({ rows: [{ league_id: 71, enabled: true }] })]],
  });
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  const { status } = res.body[0];
  assert.equal(status.matchup, null);
  assert.deepEqual(status.pickem, {
    made: 0, total: 2, missing: 2, nextLockAt: '2026-10-04T17:00:00.000Z',
    weekPoints: 0, finals: 0, inProgress: false,
  });
  assert.equal('standing' in status, true); // the fantasy standing, untouched by the pick'em rank
  assert.deepEqual(status.standing, { rank: 2, of: 4 });
  assert.deepEqual(status.record, { wins: 2, losses: 1, ties: 0 });
});

test('a league whose status fails reads status null and statusError true; the rest of the list still answers', async (t) => {
  world(t, {
    overrides: [[/FROM "nfl_games" JOIN unnest/, () => { throw new Error('schedule read failed'); }]],
  });
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  assert.equal(res.status, 200);
  const fantasy = res.body.find((l) => l.id === 71);
  assert.equal(fantasy.status, null);
  assert.equal(fantasy.statusError, true);
  assert.equal(fantasy.name, 'Winsconsota');
  assert.equal(res.body.find((l) => l.id === 72).statusError, false);
  assert.equal(res.body.find((l) => l.id === 73).status.phase, 'pre-draft');
});

test('pickem.missing is the to-do list\'s number: a missed game that already locked is not missing', async (t) => {
  // 18:00Z: KC-LV (17:00Z) has locked with no pick; GB-MIN, the one open
  // game, is picked. One pick of two made, yet nothing is left to do.
  world(t, {
    leagues: [LEAGUES.pickem],
    now: '2026-10-04T18:00:00.000Z',
    overrides: [[/FROM "pickem_picks"/, () => ({ rows: [{ league_id: 72, team_pair: 'GB|MIN' }] })]],
  });
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body[0].status.pickem, {
    made: 1, total: 2, missing: 0, nextLockAt: null,
    weekPoints: 0, finals: 0, inProgress: true,
  });
  const todo = await request(app).get('/api/user/action-items').query({ tz: 'America/Chicago' }).set('Authorization', authed());
  assert.equal(todo.status, 200, JSON.stringify(todo.body));
  assert.deepEqual(todo.body.partial, []);
  assert.equal(todo.body.items.some((i) => i.type === 'picks_open' && i.leagueId === 72), false);
});

test('a failed pick\'em settings read drops only pickem: fantasy and draft cards keep every other key', async (t) => {
  // 75 would have pick'em on, but the read that says so failed: its card
  // answers without the pickem key rather than failing.
  const pickemOnToo = { ...LEAGUES.fantasy, id: 75, name: 'Second Fantasy' };
  world(t, {
    leagues: [...Object.values(LEAGUES), pickemOnToo],
    overrides: [
      [/FROM "pickem_settings"/, () => { throw new Error('pickem settings down'); }],
      [/^SELECT "teams"\."id", "teams"\."league_id", "teams"\."name" FROM "teams"/, () => ({
        rows: [...TEAMS, ...TEAMS.map((team) => ({ ...team, league_id: 75 }))],
      })],
      [/FROM "matchups"/, () => ({ rows: [...MATCHUPS, ...MATCHUPS.map((m) => ({ ...m, league_id: 75 }))] })],
    ],
  });
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  for (const id of [71, 75]) {
    const row = res.body.find((l) => l.id === id);
    assert.equal(row.statusError, false, `league ${id}`);
    assert.deepEqual(Object.keys(row.status), ['phase', 'week', 'record', 'standing', 'matchup', 'lineup'], `league ${id}`);
    assert.deepEqual(row.status.record, { wins: 2, losses: 1, ties: 0 });
    assert.equal(row.status.matchup.id, 912);
    assert.deepEqual(row.status.lineup.emptySlots, ['FLEX']);
  }
  const preDraft = res.body.find((l) => l.id === 73);
  assert.equal(preDraft.statusError, false);
  assert.equal(preDraft.status.draft.maxTeams, 12);
  // A pick'em-only league never needed the settings read.
  const pickem = res.body.find((l) => l.id === 72);
  assert.equal(pickem.statusError, false);
  assert.equal(pickem.status.pickem.total, 2);
});

test('a failed season-standings read keeps the week figures on a pick\'em-only card and a fantasy card', async (t) => {
  world(t, {
    leagues: [LEAGUES.fantasy, LEAGUES.pickem],
    overrides: [
      [/FROM "pickem_settings"/, () => ({ rows: [{ league_id: 71, enabled: true }] })],
      [/^SELECT "league_id", "owner_id", "name" FROM "teams"/, () => { throw new Error('standings teams down'); }],
    ],
  });
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  const [fantasy, pickem] = [71, 72].map((id) => res.body.find((l) => l.id === id));
  assert.equal(pickem.statusError, false);
  assert.equal('standing' in pickem.status, false);
  assert.deepEqual(pickem.status.pickem, {
    made: 1, total: 2, missing: 1, nextLockAt: '2026-10-05T00:20:00.000Z', weekPoints: 0, finals: 0, inProgress: false,
  });
  assert.equal(fantasy.statusError, false);
  assert.equal(fantasy.status.pickem.total, 2);
  assert.equal('points' in fantasy.status.pickem, false);
});

test('a failed pick\'em week read drops pickem from a fantasy card; a pick\'em-only league takes statusError', async (t) => {
  world(t, {
    leagues: [LEAGUES.fantasy, LEAGUES.pickem],
    overrides: [
      [/FROM "pickem_settings"/, () => ({ rows: [{ league_id: 71, enabled: true }] })],
      [/FROM "pickem_picks"/, () => { throw new Error('picks read failed'); }],
    ],
  });
  const res = await request(app).get('/api/league?include=status').set('Authorization', authed());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const fantasy = res.body.find((l) => l.id === 71);
  assert.equal(fantasy.statusError, false);
  assert.equal('pickem' in fantasy.status, false);
  assert.equal(fantasy.status.matchup.id, 912);
  assert.deepEqual(fantasy.status.record, { wins: 2, losses: 1, ties: 0 });
  assert.deepEqual(fantasy.status.lineup.problems, ['1 empty FLEX slot']);
  // Pick'em is all a pick'em-only card has to show.
  const pickem = res.body.find((l) => l.id === 72);
  assert.equal(pickem.status, null);
  assert.equal(pickem.statusError, true);
});

test('status reads are batched: the query count does not grow with the number of leagues', async (t) => {
  const many = Array.from({ length: 10 }, (_, i) => ({ ...LEAGUES.fantasy, id: 100 + i, my_team_id: 11 }));
  const one = world(t, { leagues: [LEAGUES.fantasy] });
  await request(app).get('/api/league?include=status').set('Authorization', authed());
  const oneCount = one.calls.length;
  t.mock.restoreAll();
  const ten = world(t, { leagues: many });
  await request(app).get('/api/league?include=status').set('Authorization', authed());
  assert.equal(ten.calls.length, oneCount);
  // Every read of league data is scoped to the caller (the schedule and
  // slate reads are public NFL facts and carry no user).
  for (const call of ten.calls.filter((c) => /"(teams|matchups|lineup_entries|pickem_picks|pickem_settings)"/.test(c.text))) {
    assert.ok(call.params.includes(USER_ID), call.text);
  }
});
