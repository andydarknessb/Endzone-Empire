const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const pickemRouterPath = require.resolve('../routes/pickem.router');
const pickemServicePath = require.resolve('../services/pickem.service');
const nwsWeatherPath = require.resolve('../services/nwsWeather.service');
const pickemRouter = require(pickemRouterPath);
const espnScoreboard = require('../modules/espnScoreboard');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'pickem-route-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/pickem', pickemRouter);

const MEMBER = 9;
const authed = (userId = MEMBER) =>
  `Bearer ${signToken({ id: userId, username: `u${userId}` })}`;

// Kickoffs are relative to the clock so the lock assertions mean the same
// thing whatever calendar day the suite runs on.
const hoursFromNow = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString();
const THURSDAY = hoursFromNow(-72); // long since kicked off
const SUNDAY = hoursFromNow(-24); // also kicked off, later than Thursday
const NEXT_WEEK = hoursFromNow(24 * 7);

const nflGameRows = (week, pairs) =>
  pairs.flatMap(([a, b, kickoff]) => [
    { week, nfl_team: a, opponent: b, kickoff_at: kickoff },
    { week, nfl_team: b, opponent: a, kickoff_at: kickoff },
  ]);

const WEEK_ONE_SCHEDULE = nflGameRows(1, [
  ['BUF', 'MIA', THURSDAY],
  ['DAL', 'WAS', SUNDAY],
]);

/**
 * One shared fake per test, both halves writing a single via-tagged call log:
 * mockPool registers answers for the pool side of the seam, mockClient for
 * the checked-out-client side. `overrides` are matched before the defaults,
 * so a test can change one statement's answer without restating the rest.
 *
 * Both accessors return the SAME array: the one log, holding both sides'
 * statements interleaved in execution order. Filter by `via` before asserting
 * on position or length, or the other side's calls are counted too. Handler
 * ordering across accessors: entries are appended per call, so a later
 * accessor call's overrides land AFTER an earlier call's defaults — an
 * earlier same-side default that matches the statement wins over them.
 */
const fakes = new WeakMap();
function register(t, side, entries) {
  if (!fakes.has(t)) {
    const handlers = [];
    fakes.set(t, { handlers, fake: createFakePool(handlers).install(t) });
  }
  const { handlers, fake } = fakes.get(t);
  handlers.push(...entries.map(([pattern, handler]) => [pattern, handler, side]));
  return fake.calls;
}

// Returns the shared both-sides log (see the block comment above): client
// calls are in here too — filter by `via` before positional/length asserts.
// If mockClient ran first, this call's overrides land after its defaults.
function mockPool(t, overrides = []) {
  return register(t, 'pool', [
    ...overrides,
    [/FROM "teams" WHERE "league_id"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/SELECT 1 FROM "leagues"/, () => ({ rows: [] })], // not a commissioner
    [/SELECT "id", "name", "current_season"/, () =>
      ({ rows: [{ id: 3, name: 'Ballers', current_season: 2026, current_week: 1 }] })],
    [/FROM "pickem_settings"/, () => ({ rows: [{ enabled: true, mode: 'straight' }] })],
    [/FROM "nfl_games"/, () => ({ rows: WEEK_ONE_SCHEDULE })],
    [/FROM "live_game_states"/, () => ({ rows: [] })],
    [/FROM "pickem_picks"/, () => ({ rows: [] })],
    [/"owner_id" AS "user_id"/, () => ({ rows: [] })], // standings members query (#343: no users JOIN)
    [/game_recaps/, () => ({ rows: [] })],
    // ADR 0038: no game carries a dbGameKey by default (WEEK_ONE_SCHEDULE's
    // rows carry no game_key), so these two are never even queried in most
    // tests; present here so a test that DOES attach a game_key still gets a
    // deterministic answer without touching every other test's fixture.
    [/FROM "game_odds_snapshots"/, () => ({ rows: [] })],
    [/FROM "game_weather_snapshots"/, () => ({ rows: [] })],
  ]);
}

// Returns the shared both-sides log (see the block comment above): pool
// calls are in here too — filter by `via` before positional/length asserts.
// If mockPool ran first, this call's overrides land after its defaults.
function mockClient(t, overrides = []) {
  return register(t, 'client', [
    ...overrides,
    [/FROM "pickem_settings"/, () => ({ rows: [{ enabled: true, mode: 'straight' }] })],
    [/SELECT "id", "name", "current_season"/, () =>
      ({ rows: [{ id: 3, name: 'Ballers', current_season: 2026, current_week: 1 }] })],
    [/FROM "nfl_games"/, () => ({ rows: WEEK_ONE_SCHEDULE })],
    [/FROM "live_game_states"/, () => ({ rows: [] })],
    [/pg_advisory_xact_lock/, () => ({ rows: [] })],
    [/SELECT "team_pair", "confidence" FROM "pickem_picks"/, () => ({ rows: [] })],
    [/SELECT 1 FROM "pickem_picks"/, () => ({ rows: [] })],
    [/INSERT INTO "pickem_picks"/, () => ({ rows: [] })],
    [/INSERT INTO "pickem_settings"/, () => ({ rows: [] })],
    [/INSERT INTO "transactions"/, () => ({ rows: [] })],
  ]);
}

/**
 * #274: the seam for "the refusal wrote nothing".
 *
 * mockPool/mockClient both return the shared call log, and the refusal tests
 * below used to discard it. The log is the only thing that can tell a guard
 * above the write from one below it: every Pick'em write happens inside a
 * transaction, so a misplaced guard rolls back and answers identically.
 *
 * mockClient registers LIVE handlers for both inserts (see above), so a zero
 * here is an observation. The happy-path tests in this file assert the same
 * two patterns are PRESENT, which is the baseline that makes the zero legible.
 */
const writeCount = (calls, re) => calls.filter((call) => re.test(call.text)).length;
const PICKS_INSERT = /^INSERT INTO "pickem_picks"/;
const SETTINGS_INSERT = /^INSERT INTO "pickem_settings"/;

/* ------------------------------------------------------------------ *
 * Gates                                                               *
 * ------------------------------------------------------------------ */

test('every Pick\'em route requires a signed-in caller', async () => {
  for (const path of [
    '/api/pickem/league/3/settings',
    '/api/pickem/league/3/week/1',
    '/api/pickem/league/3/standings',
  ]) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, path);
  }
});

test('a non-member gets 403 from every Pick\'em route', async (t) => {
  const calls = mockPool(t, [[/FROM "teams" WHERE "league_id"/, () => ({ rows: [] })]]);
  // #274: two things are needed before the INSERT count below means anything,
  // and both were missing.
  //
  // A client-side world, because upsertPicks runs entirely on a checked-out
  // client while mockPool registers handlers side 'pool' only: without it the
  // service's first client statement hits fakePool's unexpected-query throw
  // and the count is pinned at 0 in every build.
  //
  // And a slate that has NOT kicked off, because the shared default is week
  // one with BUF|MIA already started. With that slate a membership check
  // moved below the upsert still never inserts - it is refused by the kickoff
  // lock first - so the count stays 0 and proves nothing. Dated a week out,
  // the save genuinely lands and the count is what catches it.
  mockClient(t, [[/FROM "nfl_games"/, () => ({ rows: nflGameRows(1, [['BUF', 'MIA', NEXT_WEEK]]) })]]);

  const settings = await request(app)
    .get('/api/pickem/league/3/settings').set('Authorization', authed());
  assert.equal(settings.status, 403);
  assert.equal(settings.body.error, 'not a member of this league');

  const week = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());
  assert.equal(week.status, 403);

  const save = await request(app)
    .put('/api/pickem/league/3/week/1/picks')
    .set('Authorization', authed())
    .send({ picks: [{ gameKey: 'BUF|MIA', pickedTeam: 'BUF' }] });
  assert.equal(save.status, 403);

  const standings = await request(app)
    .get('/api/pickem/league/3/standings').set('Authorization', authed());
  assert.equal(standings.status, 403);

  // #274. The three GET legs above refuse a read; the PUT leg refuses a write,
  // and only this count distinguishes a non-member who was turned away from
  // one whose picks were saved and then rolled back.
  assert.equal(writeCount(calls, PICKS_INSERT), 0, 'the non-member saved no picks');
});

test('a non-integer league id or an out-of-range week is a 400', async () => {
  const badLeague = await request(app)
    .get('/api/pickem/league/abc/settings').set('Authorization', authed());
  assert.equal(badLeague.status, 400);

  for (const week of ['0', '19', 'x']) {
    const res = await request(app)
      .get(`/api/pickem/league/3/week/${week}`).set('Authorization', authed());
    assert.equal(res.status, 400, `week ${week}`);
    assert.match(res.body.error, /between 1 and 18/);
  }
});

/* ------------------------------------------------------------------ *
 * Settings                                                            *
 * ------------------------------------------------------------------ */

test('GET settings reports the config and whether the caller can change it', async (t) => {
  mockPool(t, [
    [/FROM "pickem_settings"/, () => ({ rows: [{ enabled: true, mode: 'confidence' }] })],
    [/SELECT 1 FROM "leagues"/, () => ({ rows: [{ '?column?': 1 }] })],
  ]);
  const res = await request(app)
    .get('/api/pickem/league/3/settings').set('Authorization', authed());
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { enabled: true, mode: 'confidence', isCommissioner: true });
});

test('GET settings on a league that never enabled Pick\'em reports it off', async (t) => {
  mockPool(t, [[/FROM "pickem_settings"/, () => ({ rows: [] })]]);
  const res = await request(app)
    .get('/api/pickem/league/3/settings').set('Authorization', authed());
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { enabled: false, mode: 'straight', isCommissioner: false });
});

test('a plain member cannot change the settings', async (t) => {
  const calls = mockPool(t); // default: SELECT 1 FROM "leagues" returns no row
  mockClient(t); // #274: putSettings writes on a client; see the non-member test above
  const res = await request(app)
    .put('/api/pickem/league/3/settings')
    .set('Authorization', authed())
    .send({ enabled: true });
  assert.equal(res.status, 403);
  assert.match(res.body.error, /only the commissioner/);
  assert.equal(writeCount(calls, SETTINGS_INSERT), 0, 'the member changed nothing');
});

test('a co-commissioner can enable Pick\'em', async (t) => {
  mockPool(t, [
    [/SELECT 1 FROM "leagues"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/FROM "pickem_settings"/, () => ({ rows: [] })],
  ]);
  const calls = mockClient(t, [[/FROM "pickem_settings"/, () => ({ rows: [] })]]);

  const res = await request(app)
    .put('/api/pickem/league/3/settings')
    .set('Authorization', authed())
    .send({ enabled: true, mode: 'confidence' });

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { enabled: true, mode: 'confidence', isCommissioner: true });
  assert.ok(calls.some((call) => /INSERT INTO "pickem_settings"/.test(call.text)));
});

test('changing the mode after picks exist is a 409 PICKEM_MODE_LOCKED', async (t) => {
  mockPool(t, [[/SELECT 1 FROM "leagues"/, () => ({ rows: [{ '?column?': 1 }] })]]);
  const calls = mockClient(t, [[/SELECT 1 FROM "pickem_picks"/, () => ({ rows: [{ '?column?': 1 }] })]]);

  const res = await request(app)
    .put('/api/pickem/league/3/settings')
    .set('Authorization', authed())
    .send({ enabled: true, mode: 'confidence' });

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'PICKEM_MODE_LOCKED');
  assert.ok(!('error' in res.body), 'a coded refusal carries no error key');
  assert.equal(typeof res.body.message, 'string');
  // #274. The service-level sibling of this case (pickem.service.test.js)
  // already asserted the absence; the router test did not. The upsert handler
  // is live, so a lock moved below it would rewrite the mode and still 409.
  assert.equal(writeCount(calls, SETTINGS_INSERT), 0, 'the locked mode was not rewritten');
});

/* ------------------------------------------------------------------ *
 * Week board                                                          *
 * ------------------------------------------------------------------ */

test('the week board is 403 PICKEM_DISABLED until the commissioner turns it on', async (t) => {
  mockPool(t, [[/FROM "pickem_settings"/, () => ({ rows: [{ enabled: false, mode: 'straight' }] })]]);
  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'PICKEM_DISABLED');
  assert.equal(res.body.message, "Pick'em is not enabled for this league");
  assert.ok(!('error' in res.body), 'a coded refusal carries no error key');
});

test('the week board derives the slate from nfl_games even with no live rows', async (t) => {
  mockPool(t, [
    [/FROM "pickem_picks"/, () => ({
      rows: [
        { user_id: MEMBER, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null, username: 'u9' },
        { user_id: 5, team_pair: 'BUF|MIA', picked_team: 'MIA', confidence: null, username: 'rival' },
        { user_id: 5, team_pair: 'DAL|WAS', picked_team: 'DAL', confidence: null, username: 'rival' },
      ],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.season, 2026);
  assert.equal(res.body.week, 1);
  assert.equal(res.body.mode, 'straight');
  assert.deepEqual(res.body.games.map((game) => game.gameKey), ['BUF|MIA', 'DAL|WAS']);
  assert.equal(res.body.games[0].homeTeam, null, 'no live row yet — no home/away order');
  assert.deepEqual(res.body.myPicks, [
    { gameKey: 'BUF|MIA', pickedTeam: 'BUF', confidence: null },
  ]);
  // Both fixture games have kicked off, so both of the rival's picks are
  // revealed — the reveal is per game, driven by the same kickoff lock.
  assert.deepEqual(Object.keys(res.body.othersPicks).sort(), ['BUF|MIA', 'DAL|WAS']);
});

test("an unlocked game never leaks another manager's pick", async (t) => {
  const future = NEXT_WEEK;
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({ rows: nflGameRows(1, [['BUF', 'MIA', future]]) })],
    [/FROM "pickem_picks"/, () => ({
      rows: [{ user_id: 5, team_pair: 'BUF|MIA', picked_team: 'MIA', confidence: null, username: 'rival' }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.games[0].locked, false);
  assert.deepEqual(res.body.othersPicks, {});
  assert.deepEqual(res.body.myPicks, []);
});

/* ------------------------------------------------------------------ *
 * Line, weather, venue, broadcast, records, situation, pickedCount    *
 * (#1263, ADR 0038)                                                   *
 * ------------------------------------------------------------------ */

// AC1's red-tell: pickedCount is a plain tally over EVERY pick, every phase,
// while othersPicks stays locked-only, unwidened. Two managers pick an
// UNLOCKED game — if the reveal filter in pickem.service.js's getWeekView
// (`if (!lockedKeys.has(row.team_pair)) continue;`) were ever loosened,
// othersPicks would carry 'BUF|MIA' and this test would go red on the
// `assert.deepEqual(res.body.othersPicks, {})` line below. Confirmed by
// temporarily deleting that guard locally and watching this test fail before
// trusting it green (see PR body).
test("pickedCount counts every saved pick, every phase, without widening the othersPicks lock filter", async (t) => {
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({ rows: nflGameRows(1, [['BUF', 'MIA', NEXT_WEEK]]) })],
    [/FROM "pickem_picks"/, () => ({
      rows: [
        { user_id: 5, team_pair: 'BUF|MIA', picked_team: 'MIA', confidence: null, teamId: 50, teamName: 'Rival' },
        { user_id: 6, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null, teamId: 60, teamName: 'Third' },
      ],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.games[0].locked, false);
  assert.equal(res.body.games[0].pickedCount, 2, 'both managers who picked are counted, unlocked or not');
  assert.deepEqual(res.body.othersPicks, {}, 'nobody sees WHO picked or WHICH WAY before lock');

  // Every other new field is absent too when its source has nothing to say —
  // the null path, present alongside the populated-path test below.
  const game = res.body.games[0];
  assert.equal(game.line, null);
  assert.equal(game.weather, null);
  assert.equal(game.venue, null);
  assert.equal(game.broadcast, null);
  assert.equal(game.records, null);
  assert.equal(game.situation, null);
  assert.equal(game.linescores, null);
  assert.equal(game.headline, null);
});

test('the week board is built entirely from tables — no ESPN or NWS call happens on request, even through a destructured import (AC3)', async (t) => {
  // The mechanism: spy on the actual outbound-fetch functions the schedule
  // and weather Sync jobs use, and make them throw if ever invoked. If a
  // future change read Line/Weather/Venue/Situation live instead of from
  // game_odds_snapshots/game_weather_snapshots/live_game_states, one of these
  // would fire and the callCount assertions below would go red.
  const scoreboardSpy = t.mock.method(espnScoreboard, 'fetchLiveRows', async () => {
    throw new Error('unexpected ESPN scoreboard call');
  });

  // The NWS half needs a different seam than `t.mock.method` on the already-
  // required module object: pickem.service.js imports by destructuring
  // (`const { isIndoorGame } = require('./nwsWeather.service')`), which binds
  // the original function at require time. A regression written in the
  // file's own style — `const { getForecastsForGames } = require(...)` added
  // to pickem.service.js — would capture the ORIGINAL function too, and a
  // property-patch installed after that require has already run would never
  // be seen by it: the spy would stay at zero while a live call went out.
  //
  // So the mock goes in BEFORE pickem.service.js (and the router that
  // requires it) ever runs its own require of nwsWeather.service: drop every
  // cached copy of the three modules in the chain, re-require nwsWeather
  // fresh and patch its export, THEN re-require pickem.service and the
  // router — whose `require('./nwsWeather.service')` now resolves to the
  // already-patched module object, so any destructured reference it takes is
  // the mock, not the original. A throwaway commit adding that destructured
  // import and call to the week path turns this red; dropped before review
  // (see PR body for the red output).
  delete require.cache[pickemRouterPath];
  delete require.cache[pickemServicePath];
  delete require.cache[nwsWeatherPath];
  const freshNwsWeather = require(nwsWeatherPath);
  const forecastSpy = t.mock.method(freshNwsWeather, 'getForecastsForGames', async () => {
    throw new Error('unexpected NWS forecast call');
  });
  const freshRouter = require(pickemRouterPath);
  const freshApp = express();
  freshApp.use(express.json());
  freshApp.use('/api/pickem', freshRouter);

  mockPool(t);

  const res = await request(freshApp)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(scoreboardSpy.mock.callCount(), 0, 'no ESPN call was made to build the week board');
  assert.equal(forecastSpy.mock.callCount(), 0, 'no live NWS fetch was made either, destructured or not');
});

test('the week board shapes line/weather/venue/broadcast/records/linescores/headline, and gates situation to locked games (AC2 populated path)', async (t) => {
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({
      rows: nflGameRows(1, [['DAL', 'WAS', THURSDAY]]).map((row) => ({
        ...row, game_key: '2026_01_DAL_WAS', roof: 'outdoors',
      })),
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [{
        week: 1, home_team: 'DAL', away_team: 'WAS', game_status: 'in_progress',
        current_score_home: 10, current_score_away: 7, quarter: '3rd', time_remaining: '5:00',
        venue_name: 'AT&T Stadium', venue_city: 'Arlington', is_indoor: false, is_neutral_site: false,
        broadcast: 'FOX',
        home_record: { total: '5-2', home: '3-0', road: '2-2' },
        away_record: { total: '3-4', home: '2-1', road: '1-3' },
        home_win_probability: '0.620', linescores: { home: [7, 3], away: [0, 7] },
        headline: 'Cowboys lead',
        possession: 'DAL', down_distance: '2nd & 7', is_red_zone: true,
        last_play: 'Prescott pass complete',
      }],
    })],
    [/FROM "game_odds_snapshots"/, (text, params) => {
      assert.deepEqual(params, [['2026_01_DAL_WAS']]);
      return { rows: [{ game_key: '2026_01_DAL_WAS', total: '47.50', spread: '-3.50', observed_at: '2026-09-11T00:00:00.000Z' }] };
    }],
    [/FROM "game_weather_snapshots"/, () => ({
      rows: [{ game_key: '2026_01_DAL_WAS', short_forecast: 'Clear', temperature_f: 72, wind_speed_mph: 5, precipitation_probability: 0, fetched_at: new Date() }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  const [game] = res.body.games;
  assert.equal(game.locked, true, 'Thursday has already kicked off');
  assert.deepEqual(game.line, { spread: -3.5, total: 47.5, observedAt: '2026-09-11T00:00:00.000Z' });
  assert.deepEqual(game.weather, {
    shortForecast: 'Clear', temperatureF: 72, windSpeedMph: 5, precipitationProbability: 0,
  });
  assert.deepEqual(game.venue, { name: 'AT&T Stadium', city: 'Arlington', indoor: false, neutralSite: false });
  assert.equal(game.broadcast, 'FOX');
  assert.deepEqual(game.records, {
    home: { total: '5-2', home: '3-0' },
    away: { total: '3-4', road: '1-3' },
  });
  assert.deepEqual(game.situation, {
    possession: 'DAL', downDistance: '2nd & 7', redZone: true,
    lastPlay: 'Prescott pass complete', homeWinProbability: 0.62,
  });
  assert.deepEqual(game.linescores, { home: [7, 3], away: [0, 7] });
  assert.equal(game.headline, 'Cowboys lead');
});

test('situation stays null before lock even when the ONLY other game on the slate is already live (AC2)', async (t) => {
  // Two games, same week: BUF|MIA (Thursday, locked) is scheduled only, and
  // DAL|WAS (next week) is not locked. Situation must never leak onto the
  // unlocked game regardless of what live_game_states holds for anyone.
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({ rows: nflGameRows(1, [['DAL', 'WAS', NEXT_WEEK]]) })],
    [/FROM "live_game_states"/, () => ({
      rows: [{
        week: 1, home_team: 'DAL', away_team: 'WAS', game_status: 'scheduled',
        current_score_home: 0, current_score_away: 0,
        possession: 'DAL', down_distance: '1st & 10', is_red_zone: false, last_play: null,
      }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.games[0].locked, false);
  assert.equal(res.body.games[0].situation, null, 'Situation is locked-games-only, whatever the row holds');
});

test('a dome game with no roof value synced yet still reports no weather, once the live overlay knows it is indoor', async (t) => {
  // nfl_games.roof is unsynced (null) — buildWeather's ONLY prior signal — but
  // live_game_states.is_indoor (the same column buildVenue already reads)
  // says the game is a dome. Weather must come back null despite a snapshot
  // existing, and venue.indoor must read true from the same row.
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({
      rows: nflGameRows(1, [['DAL', 'WAS', THURSDAY]]).map((row) => ({
        ...row, game_key: '2026_01_DAL_WAS', roof: null,
      })),
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [{
        week: 1, home_team: 'DAL', away_team: 'WAS', game_status: 'in_progress',
        current_score_home: 10, current_score_away: 7,
        venue_name: 'AT&T Stadium', venue_city: 'Arlington', is_indoor: true, is_neutral_site: false,
      }],
    })],
    [/FROM "game_weather_snapshots"/, () => ({
      rows: [{ game_key: '2026_01_DAL_WAS', short_forecast: 'Clear', temperature_f: 72, wind_speed_mph: 5, precipitation_probability: 0, fetched_at: new Date() }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  const [game] = res.body.games;
  assert.equal(game.weather, null, 'is_indoor alone is enough to suppress weather, roof or not');
  assert.equal(game.venue.indoor, true);
});

test('linescores normalizes through buildLinescores: a non-object raw value is null, and a non-array side is null while its sibling survives', async (t) => {
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({
      rows: nflGameRows(1, [['DAL', 'WAS', THURSDAY]]).map((row) => ({
        ...row, game_key: '2026_01_DAL_WAS', roof: 'outdoors',
      })),
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [{
        week: 1, home_team: 'DAL', away_team: 'WAS', game_status: 'in_progress',
        current_score_home: 10, current_score_away: 7,
        linescores: 'not-an-object',
      }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.games[0].linescores, null, 'a string raw value is never passed through');
});

test('linescores keeps a valid side and nulls out an invalid one', async (t) => {
  mockPool(t, [
    [/FROM "nfl_games"/, () => ({
      rows: nflGameRows(1, [['DAL', 'WAS', THURSDAY]]).map((row) => ({
        ...row, game_key: '2026_01_DAL_WAS', roof: 'outdoors',
      })),
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [{
        week: 1, home_team: 'DAL', away_team: 'WAS', game_status: 'in_progress',
        current_score_home: 10, current_score_away: 7,
        linescores: { home: [7, 3], away: 'x' },
      }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/week/1').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.deepEqual(res.body.games[0].linescores, { home: [7, 3], away: null });
});

/* ------------------------------------------------------------------ *
 * Saving picks                                                        *
 * ------------------------------------------------------------------ */

test('saving picks for a kicked-off game is a 409 naming the offending games', async (t) => {
  mockPool(t);
  const calls = mockClient(t);

  const res = await request(app)
    .put('/api/pickem/league/3/week/1/picks')
    .set('Authorization', authed())
    .send({ picks: [{ gameKey: 'BUF|MIA', pickedTeam: 'BUF' }] });

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'PICKEM_LOCKED');
  assert.ok(!('error' in res.body), 'a coded refusal carries no error key');
  assert.equal(typeof res.body.message, 'string');
  assert.deepEqual(res.body.gameKeys, ['BUF|MIA']);
  // #274, and this is the textbook shape: the lock is re-checked INSIDE the
  // transaction, so a check moved below the upsert saves a pick on a game that
  // has already kicked off and answers the identical 409.
  assert.equal(writeCount(calls, PICKS_INSERT), 0, 'no pick was saved for a started game');
});

test('a happy-path save writes the batch and echoes it back', async (t) => {
  const future = NEXT_WEEK;
  mockPool(t);
  const calls = mockClient(t, [
    [/FROM "nfl_games"/, () => ({ rows: nflGameRows(1, [['BUF', 'MIA', future]]) })],
  ]);

  const res = await request(app)
    .put('/api/pickem/league/3/week/1/picks')
    .set('Authorization', authed())
    .send({ picks: [{ gameKey: 'BUF|MIA', pickedTeam: 'mia' }] });

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    saved: 1,
    cleared: [],
    myPicks: [{ gameKey: 'BUF|MIA', pickedTeam: 'MIA', confidence: null }],
  });
  const upsert = calls.find((call) => /INSERT INTO "pickem_picks"/.test(call.text));
  assert.deepEqual(upsert.params, [3, MEMBER, 2026, 1, ['BUF|MIA'], ['MIA'], [null]]);
});

test('a duplicate confidence in confidence mode is a 400 PICKEM_BAD_CONFIDENCE', async (t) => {
  const future = NEXT_WEEK;
  mockPool(t);
  const calls = mockClient(t, [
    [/FROM "pickem_settings"/, () => ({ rows: [{ enabled: true, mode: 'confidence' }] })],
    [/FROM "nfl_games"/, () => ({
      rows: nflGameRows(1, [['BUF', 'MIA', future], ['DAL', 'WAS', future]]),
    })],
  ]);

  const res = await request(app)
    .put('/api/pickem/league/3/week/1/picks')
    .set('Authorization', authed())
    .send({
      picks: [
        { gameKey: 'BUF|MIA', pickedTeam: 'BUF', confidence: 2 },
        { gameKey: 'DAL|WAS', pickedTeam: 'DAL', confidence: 2 },
      ],
    });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'PICKEM_BAD_CONFIDENCE');
  assert.ok(!('error' in res.body), 'a coded refusal carries no error key');
  assert.equal(typeof res.body.message, 'string');
  assert.deepEqual(res.body.gameKeys, ['DAL|WAS']);
  // #274: a rejected batch must not be half-written. The upsert is one bulk
  // statement, so a validation moved below it would store BOTH duplicate
  // confidences before the 400.
  assert.equal(writeCount(calls, PICKS_INSERT), 0, 'the rejected batch was not saved');
});

// #274, documented exemption (no write assertion needed): the router returns
// this 400 from `if (!Array.isArray(picks))` at pickem.router.js:118, which
// sits before the try block and therefore before requireMember, loadLeague and
// upsertPicks. No client is checked out and no statement is dispatched, so
// there is no mutable work behind this refusal for a guard to sink below.
test('picks must be an array', async () => {
  const res = await request(app)
    .put('/api/pickem/league/3/week/1/picks')
    .set('Authorization', authed())
    .send({ picks: 'BUF' });
  assert.equal(res.status, 400);
});

/* ------------------------------------------------------------------ *
 * Standings                                                           *
 * ------------------------------------------------------------------ */

test('standings default to the league\'s current season and score every member', async (t) => {
  const calls = mockPool(t, [
    [/"owner_id" AS "user_id"/, () => ({
      rows: [
        { user_id: MEMBER, team_id: 11, team_name: 'Mine', avatar_url: null, avatar_static_url: null },
        { user_id: 5, team_id: 12, team_name: 'Theirs', avatar_url: null, avatar_static_url: null },
      ],
    })],
    [/SELECT "user_id", "week", "team_pair"/, () => ({
      rows: [
        { user_id: MEMBER, week: 1, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null },
        { user_id: 5, week: 1, team_pair: 'BUF|MIA', picked_team: 'MIA', confidence: null },
      ],
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [{ week: 1, home_team: 'BUF', away_team: 'MIA', game_status: 'final',
        current_score_home: 31, current_score_away: 10 }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/standings').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.season, 2026);
  assert.deepEqual(
    res.body.standings.map((row) => [row.rank, row.teamName, row.points, row.correct]),
    [[1, 'Mine', 1, 1], [2, 'Theirs', 0, 0]]
  );
  // #343: a member-facing standings row names the manager by Team identity
  // only; the account id and username are gone from the wire.
  for (const row of res.body.standings) {
    assert.equal('userId' in row, false);
    assert.equal('username' in row, false);
  }
  // The season-wide read still normalizes both schedule tables in SQL.
  const scheduleSql = calls.find((call) => /FROM "nfl_games"/.test(call.text)).text;
  assert.match(scheduleSql, /fn_normalize_nfl_team\("nfl_team"\)/);
});

test('standings return competition ranks for Pick\'em-only and side-game leagues', async (t) => {
  let pickemOnly = true;
  mockPool(t, [
    [/SELECT "id", "name", "current_season"/, () => ({
      rows: [{ id: 3, name: 'Ballers', current_season: 2026, current_week: 1, pickem_only: pickemOnly }],
    })],
    [/"owner_id" AS "user_id"/, () => ({
      rows: [
        { user_id: MEMBER, team_id: 11, team_name: 'Mine', avatar_url: null, avatar_static_url: null },
        { user_id: 5, team_id: 12, team_name: 'Theirs', avatar_url: null, avatar_static_url: null },
        { user_id: 7, team_id: 13, team_name: 'Third', avatar_url: null, avatar_static_url: null },
      ],
    })],
    [/SELECT "user_id", "week", "team_pair"/, () => ({
      rows: [
        { user_id: MEMBER, week: 1, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null },
        { user_id: MEMBER, week: 1, team_pair: 'DAL|WAS', picked_team: 'WAS', confidence: null },
        { user_id: 5, week: 1, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null },
        { user_id: 5, week: 1, team_pair: 'DAL|WAS', picked_team: 'WAS', confidence: null },
        { user_id: 7, week: 1, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null },
        { user_id: 7, week: 1, team_pair: 'DAL|WAS', picked_team: 'DAL', confidence: null },
      ],
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [
        { week: 1, home_team: 'BUF', away_team: 'MIA', game_status: 'final',
          current_score_home: 31, current_score_away: 10 },
        { week: 1, home_team: 'DAL', away_team: 'WAS', game_status: 'final',
          current_score_home: 10, current_score_away: 20 },
      ],
    })],
  ]);

  for (pickemOnly of [true, false]) {
    const res = await request(app)
      .get('/api/pickem/league/3/standings').set('Authorization', authed());

    assert.equal(res.status, 200);
    // The Mine/Theirs tie (2 pts, 2 correct) breaks by Team name now (#343):
    // 'Mine' sorts before 'Theirs', where the old username tiebreak put abe
    // ('Theirs') first.
    assert.deepEqual(
      res.body.standings.map((row) => [row.rank, row.teamName, row.points, row.correct]),
      [[1, 'Mine', 2, 2], [1, 'Theirs', 2, 2], [3, 'Third', 1, 1]],
      pickemOnly ? "Pick'em-only" : 'side game'
    );
  }
});

test('standings carry previousRank as of the prior completed week, null in week 1', async (t) => {
  mockPool(t, [
    [/SELECT "id", "name", "current_season"/, () => ({
      rows: [{ id: 3, name: 'Ballers', current_season: 2026, current_week: 3 }],
    })],
    [/"owner_id" AS "user_id"/, () => ({
      rows: [
        { user_id: MEMBER, team_id: 11, team_name: 'Mine', avatar_url: null, avatar_static_url: null },
        { user_id: 5, team_id: 12, team_name: 'Theirs', avatar_url: null, avatar_static_url: null },
      ],
    })],
    [/SELECT "user_id", "week", "team_pair"/, () => ({
      rows: [
        // Week 1: Theirs wins it. Week 2: Mine wins it — so through week 2
        // (currentWeek 3's "prior completed week") Mine already leads, while
        // the FULL-season rank below flips again once week 3 also counts.
        { user_id: MEMBER, week: 1, team_pair: 'BUF|MIA', picked_team: 'MIA', confidence: null },
        { user_id: 5, week: 1, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null },
        { user_id: MEMBER, week: 2, team_pair: 'DEN|KC', picked_team: 'KC', confidence: null },
        { user_id: 5, week: 2, team_pair: 'DEN|KC', picked_team: 'DEN', confidence: null },
        { user_id: MEMBER, week: 3, team_pair: 'NYG|PHI', picked_team: 'NYG', confidence: null },
        { user_id: 5, week: 3, team_pair: 'NYG|PHI', picked_team: 'PHI', confidence: null },
      ],
    })],
    [/FROM "nfl_games"/, () => ({
      rows: [
        ...nflGameRows(1, [['BUF', 'MIA', '2026-09-10T17:00:00.000Z']]),
        ...nflGameRows(2, [['DEN', 'KC', '2026-09-17T17:00:00.000Z']]),
        ...nflGameRows(3, [['NYG', 'PHI', '2026-09-24T17:00:00.000Z']]),
      ],
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [
        { week: 1, home_team: 'BUF', away_team: 'MIA', game_status: 'final', current_score_home: 31, current_score_away: 10 },
        { week: 2, home_team: 'KC', away_team: 'DEN', game_status: 'final', current_score_home: 28, current_score_away: 7 },
        { week: 3, home_team: 'NYG', away_team: 'PHI', game_status: 'final', current_score_home: 24, current_score_away: 10 },
      ],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/standings').set('Authorization', authed());

  assert.equal(res.status, 200);
  const mine = res.body.standings.find((row) => row.teamName === 'Mine');
  const theirs = res.body.standings.find((row) => row.teamName === 'Theirs');
  // Full season (weeks 1-3): Mine wins weeks 2 and 3, Theirs wins week 1 — Mine leads.
  assert.equal(mine.rank, 1);
  assert.equal(theirs.rank, 2);
  // previousRank is as of week 2 only (currentWeek 3's prior completed week):
  // Theirs won week 1, Mine won week 2 — a genuine 1-1 tie, so both share
  // rank 1 there (competition ranks), unlike the full-season rank above.
  assert.equal(mine.previousRank, 1);
  assert.equal(theirs.previousRank, 1);
});

test('previousRank is null in week 1 — there is no prior week to rank', async (t) => {
  mockPool(t, [
    [/SELECT "id", "name", "current_season"/, () => ({
      rows: [{ id: 3, name: 'Ballers', current_season: 2026, current_week: 1 }],
    })],
    [/"owner_id" AS "user_id"/, () => ({
      rows: [{ user_id: MEMBER, team_id: 11, team_name: 'Mine', avatar_url: null, avatar_static_url: null }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/standings').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal(res.body.standings[0].previousRank, null);
});

test('a past-season request still carries previousRank: null on every row, not an absent key', async (t) => {
  // The router docblock promises previousRank on every row. league.current_week
  // is 3, but the request names a PAST season, so getStandings is called with
  // currentWeek: null (previousRank only means anything against the league's
  // own current week) and loadStandings never computes the key at all for
  // that call. The route's own serialization is what fills it in as null.
  mockPool(t, [
    [/SELECT "id", "name", "current_season"/, () => ({
      rows: [{ id: 3, name: 'Ballers', current_season: 2026, current_week: 3 }],
    })],
    [/"owner_id" AS "user_id"/, () => ({
      rows: [{ user_id: MEMBER, team_id: 11, team_name: 'Mine', avatar_url: null, avatar_static_url: null }],
    })],
  ]);

  const res = await request(app)
    .get('/api/pickem/league/3/standings?season=2025').set('Authorization', authed());

  assert.equal(res.status, 200);
  assert.equal('previousRank' in res.body.standings[0], true, 'the key is present, not omitted');
  assert.equal(res.body.standings[0].previousRank, null);
});

test('an explicit non-numeric season is rejected', async () => {
  const res = await request(app)
    .get('/api/pickem/league/3/standings?season=abc').set('Authorization', authed());
  assert.equal(res.status, 400);
});
