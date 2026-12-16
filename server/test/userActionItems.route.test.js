const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const userRouter = require('../routes/user.router');
const clock = require('../modules/clock');
const projectionService = require('../services/projection.service');

/**
 * GET /api/user/action-items (Home v2, contract A): the caller's to-do list
 * across every league they belong to. Nine item types, each built from a
 * read the app already runs, ordered blocking > timed > untimed > info
 * (deadline ascending, then newest first), capped at 20 with the true
 * total, and a `partial` list naming any type whose builder threw. Driven
 * through the real route over the fake pool at a pinned instant.
 */

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'user-action-items-route-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/user', userRouter);

const USER_ID = 7;
const authed = () => `Bearer ${signToken({ id: USER_ID, username: 'member' })}`;
// Sunday of week 4, 11:00 in Chicago.
const NOW = '2026-10-04T16:00:00.000Z';

const base = {
  pickem_only: false, best_ball: false, draft_status: 'complete', season_status: 'regular',
  current_season: 2026, current_week: 4, max_teams: 12, draft_date: null, draft_timezone: null,
  join_approval: false, is_owner: false, is_commissioner: false, team_count: 12,
  roster_slots: [{ key: 'QB', count: 1 }, { key: 'FLEX', count: 1 }],
};
const LEAGUES = {
  fantasy: { ...base, id: 71, name: 'Winsconsota', my_team_id: 11 },
  pickem: { ...base, id: 72, name: 'Office Pool', pickem_only: true, draft_status: 'pending', my_team_id: 21 },
  preDraft: {
    ...base, id: 73, name: 'Draft Soon', draft_status: 'pending', current_week: 1, my_team_id: 31,
    team_count: 9, draft_date: '2026-10-11T00:00:00.000Z', draft_timezone: 'America/Chicago',
    join_approval: true, is_owner: true, is_commissioner: true,
  },
  drafting: { ...base, id: 74, name: 'Live Now', draft_status: 'active', current_week: 1, my_team_id: 41 },
};

const LINEUP_ROWS = [
  { team_id: 11, slot: 'QB', name: 'Quarterback', injury_status: null, ir_attested: false, nfl_team: 'KC', on_bye: false },
];
const KICKOFF_ROWS = [
  { season: 2026, week: 4, nfl_team: 'KC', kickoff_at: '2026-10-04T17:00:00.000Z' },
  { season: 2026, week: 4, nfl_team: 'LV', kickoff_at: '2026-10-04T17:00:00.000Z' },
  { season: 2026, week: 4, nfl_team: 'GB', kickoff_at: '2026-10-05T00:20:00.000Z' },
  { season: 2026, week: 4, nfl_team: 'MIN', kickoff_at: '2026-10-05T00:20:00.000Z' },
];
const SLATE_ROWS = [
  { week: 4, nfl_team: 'KC', opponent: 'LV', kickoff_at: '2026-10-04T17:00:00.000Z', game_key: 'g1', roof: null, home_away: 'home' },
  { week: 4, nfl_team: 'LV', opponent: 'KC', kickoff_at: '2026-10-04T17:00:00.000Z', game_key: 'g1', roof: null, home_away: 'away' },
  { week: 4, nfl_team: 'GB', opponent: 'MIN', kickoff_at: '2026-10-05T00:20:00.000Z', game_key: 'g2', roof: null, home_away: 'home' },
  { week: 4, nfl_team: 'MIN', opponent: 'GB', kickoff_at: '2026-10-05T00:20:00.000Z', game_key: 'g2', roof: null, home_away: 'away' },
];
const TRADE_ROWS = [
  {
    id: 501, league_id: 71, status: 'pending', review_ends_at: null, created_at: '2026-10-04T15:48:00.000Z',
    proposing_team_name: 'Frozen Tundra FC', receiving_team_name: 'Cheese Curds',
  },
  {
    id: 502, league_id: 71, status: 'accepted', review_ends_at: '2026-10-05T12:00:00.000Z', created_at: '2026-10-03T12:00:00.000Z',
    proposing_team_name: 'Lake Effect', receiving_team_name: 'Supper Club',
  },
];
const JOIN_ROWS = [
  { league_id: 73, pending: 2, newest_at: '2026-10-04T09:00:00.000Z', team_names: ['Late Arrivals', 'Walk Ons'] },
];
const WAIVER_ROWS = [
  { league_id: 71, pending: 2, player_ids: [901], newest_at: '2026-10-04T14:00:00.000Z' },
];
// The stored waiver rows (a drop's, or the kickoff tick's) that the Availability hold read answers.
const WAIVER_PLAYERS = [{ player_id: 901, available_at: '2026-10-07T08:00:00.000Z' }];
const PICKEM_ON = [/FROM "pickem_settings"/, (text, params) => ({
  rows: params[1].map((id) => ({ league_id: id, enabled: true })),
})];

// The viewer's Team 11 has a Matchup in week 4 by default: a lineup item needs one (CONTEXT.md, Action item).
const WEEK_FOUR_MATCHUPS = [{
  id: 901, league_id: 71, season: 2026, week: 4, home_team_id: 11, away_team_id: 12,
  home_score: null, away_score: null, final: false, is_playoff: false, is_consolation: false,
}];

function world(t, {
  leagues = Object.values(LEAGUES), overrides = [], lineupRows = LINEUP_ROWS, trades = TRADE_ROWS,
  claims = WAIVER_ROWS, waiverPlayers = WAIVER_PLAYERS, matchups = WEEK_FOUR_MATCHUPS, now = NOW,
} = {}) {
  t.mock.method(clock, 'now', () => new Date(now));
  const fake = createFakePool([
    // The Availability reads a pending claim's Clear time makes, once per League with a claim:
    // no roster row, no NFL team kicked off, and the hold read answers the stored waiver rows
    // and the League's own claims. Ahead of the overrides, whose claims matcher would catch it too.
    [/^SELECT "team_id", "player_id" FROM "team_players"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE/, () => ({ rows: [] })],
    [/FROM "waiver_players"/, (text, [leagueId, ids]) => ({ rows: [
      ...waiverPlayers.filter((row) => ids.includes(row.player_id))
        .map((row) => ({ player_id: row.player_id, available_at: row.available_at, claim: false })),
      ...claims.filter((c) => c.league_id === leagueId).flatMap((c) => c.player_ids)
        .filter((id) => ids.includes(id)).map((id) => ({ player_id: id, available_at: null, claim: true })),
    ] })],
    ...overrides,
    [/AS "is_commissioner" FROM "leagues"/, () => ({ rows: leagues.map((l) => ({ ...l })) })],
    [/FROM "source"/, () => ({ rows: lineupRows })],
    [/FROM "nfl_games" JOIN unnest/, () => ({ rows: KICKOFF_ROWS })],
    [/FROM "pickem_settings"/, () => ({ rows: [] })],
    [/fn_normalize_nfl_team\("opponent"\)/, () => ({ rows: SLATE_ROWS })],
    [/FROM "live_game_states"/, () => ({ rows: [] })],
    [/FROM "pickem_picks"/, () => ({ rows: [{ league_id: 72, team_pair: 'KC|LV' }] })],
    [/FROM "trades"/, () => ({ rows: trades })],
    [/FROM "join_requests"/, () => ({ rows: JOIN_ROWS })],
    [/FROM "waiver_claims"/, () => ({ rows: claims })],
    // advance_week's readiness read: no open Matchups anywhere unless a test says so.
    [/^SELECT "matchups"\."league_id", "matchups"\."final" FROM "matchups"/, () => ({ rows: [] })],
    // The season's Matchups of the viewer's Leagues (loadSeasonMatchups).
    [/^SELECT "matchups"\."id", "matchups"\."league_id"/, () => ({ rows: matchups })],
  ]);
  fake.install(t);
  return fake;
}

// get() asks in Chicago; get(undefined) sends no tz at all.
const get = (...args) => {
  const tz = args.length ? args[0] : 'America/Chicago';
  const req = request(app).get('/api/user/action-items').set('Authorization', authed());
  return tz === undefined ? req : req.query({ tz });
};

// A playoff week in which four Teams each start a Player who is Out and have an empty FLEX.
// Team 11 lost its round-one game, Team 12 is outside the bracket with no consolation game,
// Team 13 is a seeded Team on a bye, and Team 14 has a Matchup this week.
test('a playoff Team with no Matchup this week gets no lineup_problem item; a Team with a Matchup still gets one (CONTEXT.md, Action item)', async (t) => {
  const playoffLeague = (id, myTeamId) => ({ ...base, id, name: `Bracket ${id}`, season_status: 'playoffs', my_team_id: myTeamId });
  const leagues = [playoffLeague(81, 11), playoffLeague(82, 12), playoffLeague(83, 13), playoffLeague(84, 14)];
  const lineupRows = [11, 12, 13, 14].map((team_id) => ({
    team_id, player_id: 901, slot: 'QB', name: 'Quarterback', injury_status: 'Out', ir_attested: false, nfl_team: 'KC', on_bye: false,
  }));
  const matchups = [
    { id: 911, league_id: 81, season: 2026, week: 3, home_team_id: 11, away_team_id: 15, home_score: '90.00', away_score: '95.00', final: true, is_playoff: true, is_consolation: false },
    { id: 914, league_id: 84, season: 2026, week: 4, home_team_id: 14, away_team_id: 16, home_score: null, away_score: null, final: false, is_playoff: true, is_consolation: false },
  ];
  const seeds = [{ league_id: 83, season: 2026, team_id: 13, seed: 1, consolation: false }];
  t.mock.method(projectionService, 'getWeeklyProjections', async () => ({
    startVerdictFor: (playerId) => (playerId === 901
      ? { outcome: 'unavailable', reason: 'out', numberTrusted: true }
      : { outcome: 'recommendable', reason: null, numberTrusted: true }),
  }));
  world(t, { leagues, lineupRows, matchups, claims: [], overrides: [[/FROM "playoff_seeds"/, () => ({ rows: seeds })]] });
  const res = await get();
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ids = res.body.items.filter((item) => item.type === 'lineup_problem').map((item) => item.id);
  assert.deepEqual(ids, ['lineup_problem:84:2026-4']);
});

test('every item type, in severity order and by deadline within a tier', async (t) => {
  world(t);
  const res = await get();
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.generatedAt, NOW);
  assert.deepEqual(res.body.partial, []);
  assert.deepEqual(res.body.items.map((i) => i.id), [
    'draft_live:74',
    'lineup_problem:71:2026-4',
    'picks_open:72:2026-4',
    'trade_review:71:502',
    'seats_open:73',
    'trade_offer:71:501',
    'join_requests:73',
    'waiver_claims:71',
  ]);
  assert.deepEqual(res.body.items.map((i) => i.severity), [
    'blocking', 'timed', 'timed', 'timed', 'timed', 'untimed', 'untimed', 'info',
  ]);
  // The info row (waiver claims) is listed but not counted.
  assert.equal(res.body.counts.total, 7);
});

test('each item carries its league, copy, deadline, call to action and progress', async (t) => {
  world(t);
  const { body } = await get();
  const byType = new Map(body.items.map((i) => [i.type, i]));
  assert.deepEqual(byType.get('lineup_problem'), {
    id: 'lineup_problem:71:2026-4',
    type: 'lineup_problem',
    leagueId: 71,
    leagueName: 'Winsconsota',
    title: 'Fill your empty FLEX slot',
    detail: '1 empty FLEX slot',
    severity: 'timed',
    deadlineAt: '2026-10-04T17:00:00.000Z',
    cta: { label: 'Set lineup', to: '/league/71/lineup' },
    progress: null,
  });
  assert.deepEqual(byType.get('picks_open').progress, { done: 1, total: 2, open: 1 });
  assert.equal(byType.get('picks_open').deadlineAt, '2026-10-05T00:20:00.000Z');
  assert.equal(byType.get('picks_open').cta.to, '/league/72/pickem');
  assert.equal(byType.get('draft_live').deadlineAt, NOW);
  assert.equal(byType.get('draft_live').cta.to, '/league/74/draft');
  assert.equal(byType.get('trade_review').deadlineAt, '2026-10-05T12:00:00.000Z');
  assert.equal(byType.get('trade_review').cta.to, '/league/71/trades');
  assert.deepEqual(byType.get('seats_open').progress, { done: 9, total: 12 });
  assert.equal(byType.get('seats_open').deadlineAt, '2026-10-11T00:00:00.000Z');
  assert.equal(byType.get('seats_open').cta.to, '/league/73');
  // Offers have no expiry column: untimed, no deadline.
  assert.equal(byType.get('trade_offer').deadlineAt, null);
  assert.match(byType.get('trade_offer').title, /Frozen Tundra FC/);
  assert.equal(byType.get('join_requests').deadlineAt, null);
  assert.match(byType.get('join_requests').title, /^2 join requests/);
  assert.equal(byType.get('waiver_claims').deadlineAt, '2026-10-07T08:00:00.000Z');
  assert.equal(byType.get('waiver_claims').cta.to, '/league/71/waivers');
  // No em-dash in any user-facing string (house style).
  for (const item of body.items) {
    for (const text of [item.title, item.detail, item.cta.label]) assert.doesNotMatch(String(text), /—/);
  }
});

test('dueToday counts deadlines on today\'s date in the caller\'s zone', async (t) => {
  world(t);
  // In Chicago it is 11:00 on the 4th: the draft (now), the 12:00 lineup lock
  // and the 19:20 pick'em lock are all today.
  assert.equal((await get('America/Chicago')).body.counts.dueToday, 3);
  // In UTC the 00:20Z pick'em lock is already tomorrow.
  assert.equal((await get('UTC')).body.counts.dueToday, 2);
});

// Advance week (spec #3412): a Commissioner's fantasy League whose current week is ready to advance.
const COMMISSIONED = {
  ...LEAGUES.fantasy, is_commissioner: true, is_owner: true, regular_season_weeks: 14, playoff_teams: 4,
};
const WEEK5_KICKOFFS = [
  { season: 2026, week: 5, nfl_team: 'KC', kickoff_at: '2026-10-08T17:00:00.000Z' },
  { season: 2026, week: 5, nfl_team: 'GB', kickoff_at: '2026-10-08T23:00:00.000Z' },
];
// The week's kickoffs for every (season, week) the builders ask for: week 4's and week 5's.
const KICKOFFS_THROUGH_WEEK5 = [[/FROM "nfl_games" JOIN unnest/, (text, [seasons, weeks]) => ({
  rows: [...KICKOFF_ROWS, ...WEEK5_KICKOFFS].filter((r) => seasons.includes(r.season) && weeks.includes(r.week)),
})]];
// The current week's Matchups of a League, one per `final` flag: a final one is settled, a false one is still live.
const matchups = (league, finals) => finals.map((final, i) => ({
  id: 800 + i, league_id: league.id, season: league.current_season, week: league.current_week,
  home_team_id: 11 + 2 * i, away_team_id: 12 + 2 * i, final,
}));
// What the readiness read answers: every League's current-week Matchups in one read, and for a League
// with an open one, its own row and Matchups (settle.unsettledMatchupCount's reads).
const readiness = (league, finals) => [
  [/^SELECT "matchups"\."league_id", "matchups"\."final" FROM "matchups"/, () => ({ rows: matchups(league, finals) })],
  [/^SELECT \* FROM "leagues" WHERE "id" = \$1$/, () => ({ rows: [league] })],
  [/^SELECT \* FROM "matchups" WHERE "league_id" = \$1 AND/, () => ({ rows: matchups(league, finals) })],
];
const advanceItem = (body) => body.items.find((i) => i.type === 'advance_week');

test('a Commissioner whose week is final gets an advance_week item due at the next week\'s first kickoff', async (t) => {
  world(t, { leagues: [COMMISSIONED], overrides: [...readiness(COMMISSIONED, [true, true]), ...KICKOFFS_THROUGH_WEEK5] });
  const { body } = await get();
  assert.deepEqual(body.partial, []);
  assert.deepEqual(advanceItem(body), {
    id: 'advance_week:71:2026-4',
    type: 'advance_week',
    leagueId: 71,
    leagueName: 'Winsconsota',
    title: 'Week 4 is ready to advance',
    detail: 'Every matchup is final. Advance to open Week 5.',
    severity: 'timed',
    deadlineAt: '2026-10-08T17:00:00.000Z',
    cta: { label: 'Advance week', to: '/league/71?focus=advance-week' },
    progress: null,
  });
});

test('a week whose open Matchups are all played, not final, gets the item: the unsettledMatchupCount path', async (t) => {
  // settleWeek is the only writer of a final Matchup, and it advances the week in the same transaction, so a
  // finished but not yet advanced week has open Matchups whose starters' games are all final (status played).
  const expectedFinal = require('../services/expectedFinal.service');
  t.mock.method(expectedFinal, 'expectedFinalsForWeek', async ({ teamIds }) => new Map(
    teamIds.map((id) => [Number(id), { starters: [{ gameState: 'final', availability: {} }] }]),
  ));
  const fake = world(t, {
    leagues: [COMMISSIONED], overrides: [...readiness(COMMISSIONED, [false, false]), ...KICKOFFS_THROUGH_WEEK5],
  });
  const { body } = await get();
  assert.deepEqual(body.partial, []);
  assert.equal(advanceItem(body).title, 'Week 4 is ready to advance');
  // The per-League read ran: the all-final shortcut never reads the League row.
  assert.equal(fake.matching(/^SELECT \* FROM "leagues" WHERE "id" = \$1$/).length, 1);
});

test('the same League after that kickoff gets the item with no deadline, untimed', async (t) => {
  world(t, {
    leagues: [COMMISSIONED], now: '2026-10-08T17:30:00.000Z',
    overrides: [...readiness(COMMISSIONED, [true, true]), ...KICKOFFS_THROUGH_WEEK5],
  });
  const item = advanceItem((await get()).body);
  assert.equal(item.deadlineAt, null);
  assert.equal(item.severity, 'untimed');
  assert.equal(item.detail, 'Every matchup is final. Advance to open Week 5.');
});

test('a League in its last playoff week gets it with no deadline, untimed and the season-ending detail', async (t) => {
  const ending = { ...COMMISSIONED, season_status: 'playoffs', current_week: 6, regular_season_weeks: 4, playoff_teams: 4 };
  world(t, { leagues: [ending], overrides: readiness(ending, [true, true]) });
  const item = advanceItem((await get()).body);
  assert.equal(item.title, 'Week 6 is ready to advance');
  assert.equal(item.detail, 'Every matchup is final. Advance to complete the season.');
  assert.equal(item.deadlineAt, null);
  assert.equal(item.severity, 'untimed');
});

test('a co-commissioner, a league_commissioners grant rather than the creator, gets the item too', async (t) => {
  const co = { ...COMMISSIONED, is_owner: false };
  world(t, { leagues: [co], overrides: [...readiness(co, [true, true]), ...KICKOFFS_THROUGH_WEEK5] });
  assert.equal(advanceItem((await get()).body).leagueId, 71);
});

test('a member who is not a Commissioner gets no advance_week item', async (t) => {
  const member = { ...COMMISSIONED, is_commissioner: false, is_owner: false };
  world(t, { leagues: [member], overrides: [...readiness(member, [true, true]), ...KICKOFFS_THROUGH_WEEK5] });
  const { body } = await get();
  assert.deepEqual(body.partial, []);
  assert.equal(advanceItem(body), undefined);
});

test('a week with one Matchup still live gets no advance_week item', async (t) => {
  world(t, { leagues: [COMMISSIONED], overrides: [...readiness(COMMISSIONED, [true, false]), ...KICKOFFS_THROUGH_WEEK5] });
  const { body } = await get();
  assert.deepEqual(body.partial, []);
  assert.equal(advanceItem(body), undefined);
});

test('a pick\'em-only League gets no advance_week item', async (t) => {
  const pickem = { ...LEAGUES.pickem, is_commissioner: true, is_owner: true };
  world(t, { leagues: [pickem], overrides: readiness(pickem, [true, true]) });
  const { body } = await get();
  assert.deepEqual(body.partial, []);
  assert.equal(advanceItem(body), undefined);
});

test('an info item due today is listed but leaves out of total and dueToday', async (t) => {
  world(t, { waiverPlayers: [{ player_id: 901, available_at: '2026-10-04T18:00:00.000Z' }] });
  const { body } = await get('America/Chicago');
  const waiver = body.items.find((i) => i.type === 'waiver_claims');
  assert.equal(waiver.severity, 'info');
  assert.ok(waiver.deadlineAt.startsWith('2026-10-04'));
  assert.equal(body.counts.total, 7);
  assert.equal(body.counts.dueToday, 3);
});

test('not shown: best ball starters, a league without pick\'em, seats for a non-commissioner', async (t) => {
  world(t, {
    leagues: [
      { ...LEAGUES.fantasy, best_ball: true },
      { ...LEAGUES.preDraft, is_owner: false, is_commissioner: false },
    ],
    trades: [],
  });
  const { body } = await get();
  // Best ball: an empty FLEX is the optimizer's, not a to-do; the fantasy
  // league has no pick'em; a member neither fills seats nor answers join
  // requests (even if a row came back, the builder only reads leagues the
  // caller runs).
  assert.deepEqual(body.items.map((i) => i.type), ['waiver_claims']);
});

test('the list is capped at 20 items; counts.total is the true number', async (t) => {
  const offers = Array.from({ length: 25 }, (_, i) => ({
    ...TRADE_ROWS[0], id: 600 + i, created_at: new Date(Date.parse(NOW) - i * 60000).toISOString(),
  }));
  world(t, { trades: offers });
  const { body } = await get();
  assert.equal(body.items.length, 20);
  assert.equal(body.counts.total, 30);
  // Untimed offers sort newest first among themselves.
  const offerIds = body.items.filter((i) => i.type === 'trade_offer').map((i) => i.id);
  assert.equal(offerIds[0], 'trade_offer:71:600');
});

test('a builder that throws is named in partial and every other item still returns', async (t) => {
  world(t, { overrides: [[/FROM "waiver_claims"/, () => { throw new Error('waivers down'); }]] });
  const res = await get();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.partial, ['waiver_claims']);
  assert.equal(res.body.items.length, 7);
  assert.equal(res.body.items.some((i) => i.type === 'waiver_claims'), false);
});

test('tz is required and must be a real IANA zone', async (t) => {
  world(t);
  for (const tz of ['Mars/Olympus_Mons', undefined]) {
    const res = await get(tz);
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: 'tz must be a valid IANA time zone' });
  }
});

// Every read of the caller's data carries USER_ID. A hold read is scoped by its League and by
// the Player ids the claims read returned for that League, so it is checked against those.
function assertScoped(fake, { leagues, claims }) {
  const claimIds = new Map(claims.map((c) => [c.league_id, c.player_ids]));
  const scoped = fake.calls.filter((c) => /"(teams|trades|join_requests|waiver_claims|lineup_entries|pickem_picks|pickem_settings)"/.test(c.text));
  for (const call of scoped) {
    if (/FROM "waiver_players"/.test(call.text)) {
      assert.ok(leagues.some((l) => l.id === call.params[0]), call.text);
      assert.deepEqual(call.params[1], claimIds.get(call.params[0]), call.text);
    } else {
      assert.ok(call.params.includes(USER_ID), call.text);
    }
  }
}

test('reads are batched and scoped: the query count is the same for 1 league and 10', async (t) => {
  // A commissioner league with join approval and pick'em on, so every read
  // runs (the slate included). No pending claim here: the next test adds one.
  const run = { ...LEAGUES.fantasy, is_commissioner: true, join_approval: true, regular_season_weeks: 14, playoff_teams: 4 };
  const many = Array.from({ length: 10 }, (_, i) => ({ ...run, id: 100 + i, my_team_id: 200 + i }));
  const one = world(t, { leagues: [run], overrides: [PICKEM_ON], claims: [] });
  await get();
  const oneCount = one.calls.length;
  t.mock.restoreAll();
  const ten = world(t, { leagues: many, overrides: [PICKEM_ON], claims: [] });
  await get();
  assert.equal(ten.calls.length, oneCount);
  // leagues, lineups, kickoffs, pick'em settings, the slate (games + live),
  // picks, trades, join requests, waiver claims, advance_week's two reads
  // (the current weeks' Matchups, the next week's kickoffs), and the season's
  // Matchups the lineup_problem rule reads (no Team with no Matchup this week).
  assert.equal(oneCount, 13);
  assertScoped(ten, { leagues: many, claims: [] });
  // Join requests only for leagues the caller runs.
  assert.match(ten.matching(/FROM "join_requests"/)[0].text, /"league_commissioners"/);
});

test('a pending claim costs three statements in its League, and none in the others', async (t) => {
  const run = { ...LEAGUES.fantasy, is_commissioner: true, join_approval: true, regular_season_weeks: 14, playoff_teams: 4 };
  const many = Array.from({ length: 10 }, (_, i) => ({ ...run, id: 100 + i, my_team_id: 200 + i }));
  // One claim per League, on its own Player, with the draft complete and no NFL team kicked off.
  const claimsFor = (leagues) => leagues.map((l, i) => ({ league_id: l.id, pending: 1, player_ids: [900 + i], newest_at: NOW }));
  const one = world(t, { leagues: [run], overrides: [PICKEM_ON], claims: claimsFor([run]), waiverPlayers: [] });
  await get();
  t.mock.restoreAll();
  const ten = world(t, { leagues: many, overrides: [PICKEM_ON], claims: claimsFor(many), waiverPlayers: [] });
  await get();
  assert.equal(one.calls.length, 13 + 3 * 1);
  assert.equal(ten.calls.length, 13 + 3 * 10);
  assert.equal(ten.matching(/FROM "waiver_players"/).length, 10, 'one hold read per League with a claim');
  assertScoped(ten, { leagues: many, claims: claimsFor(many) });
});
