const test = require('node:test');
const assert = require('node:assert/strict');
const athleteProfileFixture = require('./fixtures/espn/athlete-profile.json');
const athleteOverviewFixture = require('./fixtures/espn/athlete-overview.json');
const teamDepthChartFixture = require('./fixtures/espn/team-depth-chart.json');
const fantasyPlayerInfoFixture = require('./fixtures/espn/fantasy-player-info.json');
const {
  profile,
  overview,
  normalizeFantasyNews,
  parseRotowirePublished,
  teamDepthChart,
  ownership,
  normalizeBio,
  normalizeEspnNews,
  normalizeInjuryFacts,
  normalizeDepthChart,
  normalizeOwnership,
  refId,
  ESPN_TEAM_NUMERIC_ID,
} = require('../modules/espnAthleteClient');
const espnAthleteClient = require('../modules/espnAthleteClient');
const { createFakePool } = require('./helpers/fakePool');
const projectionService = require('../services/projection.service');
const lineupService = require('../services/lineup.service');
const byeService = require('../services/bye.service');
const decisionCardContextService = require('../services/decisionCardContext.service');
const irPolicy = require('../services/irPolicy.service');
const { getPlayerCard } = require('../services/playerCard.service');

/** A fake axios-like transport: resolves/rejects per call, and counts calls. */
function fakeTransport(handler) {
  const calls = [];
  return {
    calls,
    get: async (url, config) => {
      calls.push({ url, config });
      return handler(url, config);
    },
  };
}

function okResponse(data) {
  return { data };
}

function httpError(status) {
  const err = new Error(`Request failed with status code ${status}`);
  err.response = { status };
  return err;
}

// --- pure normalizers, against the real captured fixtures -------------------

test('normalizeBio: athlete-profile.json maps to bio', () => {
  const bio = normalizeBio(athleteProfileFixture);
  assert.equal(bio.age, 24);
  assert.equal(bio.height, `6' 4"`);
  assert.equal(bio.weight, '225 lbs');
  assert.equal(bio.college, 'North Carolina');
  assert.equal(bio.experience, '3rd Season');
  assert.equal(bio.draft, '2024: Rd 1, Pk 3 (NE)');
});

test('normalizeEspnNews: athlete-overview.json maps to news[] ordered newest first', () => {
  const news = normalizeEspnNews({ news: athleteOverviewFixture.news });
  assert.ok(news.length > 0);
  assert.equal(news[0].source, 'espn');
  assert.ok(typeof news[0].headline === 'string' && news[0].headline.length > 0);
  const timestamps = news.map((n) => new Date(n.publishedAt).getTime());
  const sorted = [...timestamps].sort((a, b) => b - a);
  assert.deepEqual(timestamps, sorted, 'ESPN already orders news newest-first; we must not reorder it');
});

test('normalizeEspnNews: every item keeps the ESPN story url (links.web.href) so the card can link the headline', () => {
  const news = normalizeEspnNews({ news: athleteOverviewFixture.news });
  assert.ok(news.length > 0);
  for (const item of news) {
    assert.ok(String(item.url).startsWith("https://www.espn.com/"), `expected an espn.com url, got ${item.url}`);
  }
  assert.equal(news[0].url, athleteOverviewFixture.news[0].links.web.href);
});

test('normalizeEspnNews: an item with no links block gets url null, never undefined', () => {
  const [item] = normalizeEspnNews({ news: [{ headline: 'No link here' }] });
  assert.equal(item.url, null);
});

test('normalizeEspnNews: a non-http(s) web href (deep link, javascript:, relative) becomes url null', () => {
  const news = normalizeEspnNews({ news: [
    { headline: 'a', links: { web: { href: 'sportscenter://x-callback-url/showStory?id=1' } } },
    { headline: 'b', links: { web: { href: ['javascript', ':alert(1)'].join('') } } },
    { headline: 'c', links: { web: { href: '/nfl/story/_/id/1' } } },
    { headline: 'd', links: { web: { href: 'http://www.espn.com/nfl/story/_/id/1' } } },
  ] });
  assert.deepEqual(news.map((n) => n.url), [null, null, null, 'http://www.espn.com/nfl/story/_/id/1']);
});

test('normalizeInjuryFacts: no injuries[] entry on the fixture -> null (healthy player)', () => {
  assert.equal(normalizeInjuryFacts(athleteOverviewFixture), null);
});

test('normalizeInjuryFacts: a synthetic injuries[] entry maps to type/practiceNote/expectedReturn', () => {
  const facts = normalizeInjuryFacts({
    injuries: [{
      status: 'Questionable',
      shortComment: 'Limited in practice Thursday.',
      details: { type: 'Ankle', returnDate: '2026-09-21' },
    }],
  });
  assert.deepEqual(facts, {
    type: 'Ankle',
    practiceNote: 'Limited in practice Thursday.',
    expectedReturn: '2026-09-21',
  });
});

test('normalizeInjuryFacts: absent injuries key -> null', () => {
  assert.equal(normalizeInjuryFacts({}), null);
  assert.equal(normalizeInjuryFacts(null), null);
});

test('refId: parses the trailing numeric id off a core-API $ref', () => {
  assert.equal(refId({ $ref: 'https://.../seasons/2025/athletes/4372030?lang=en&region=us' }), '4372030');
  assert.equal(refId('https://.../athletes/99'), '99');
  assert.equal(refId(null), null);
  assert.equal(refId({}), null);
});

test('normalizeDepthChart: team-depth-chart.json maps to flat {athleteId, teamCode, positionGroup, rank} rows', () => {
  const rows = normalizeDepthChart(teamDepthChartFixture, 'NE');
  assert.ok(rows.length > 0);
  for (const row of rows) {
    assert.equal(row.teamCode, 'NE');
    assert.match(row.athleteId, /^\d+$/);
    assert.ok(row.positionGroup === null || typeof row.positionGroup === 'string');
    assert.ok(row.rank === null || typeof row.rank === 'number');
  }
});

test('normalizeOwnership: fantasy-player-info.json maps to {athleteId, percentOwned, percentStarted, percentChange}, no projection field reaches it', () => {
  const rows = normalizeOwnership(fantasyPlayerInfoFixture);
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.equal(row.athleteId, '4431452');
  assert.equal(typeof row.percentOwned, 'number');
  assert.equal(typeof row.percentStarted, 'number');
  assert.equal(typeof row.percentChange, 'number');
  assert.deepEqual(Object.keys(row).sort(), ['athleteId', 'percentChange', 'percentOwned', 'percentStarted']);
});

test('ESPN_TEAM_NUMERIC_ID: NE is 17, all 32 our-canonical codes are present', () => {
  assert.equal(ESPN_TEAM_NUMERIC_ID.NE, 17);
  assert.equal(Object.keys(ESPN_TEAM_NUMERIC_ID).length, 32);
  assert.equal(ESPN_TEAM_NUMERIC_ID.WAS, 28); // our canonical code, not ESPN's own WSH
});

// --- profile()/overview(): failure resolution + caching ---------------------

test('profile: a 403 resolves null, not a throw', async () => {
  const transport = fakeTransport(() => { throw httpError(403); });
  const bio = await profile('9990001', { transport });
  assert.equal(bio, null);
});

test('profile: a timeout resolves null, not a throw', async () => {
  const transport = fakeTransport(() => { throw new Error('timeout of 10000ms exceeded'); });
  const bio = await profile('9990002', { transport });
  assert.equal(bio, null);
});

test('profile: a missing id resolves null with no transport call', async () => {
  const transport = fakeTransport(() => okResponse({ athlete: {} }));
  assert.equal(await profile(null, { transport }), null);
  assert.equal(await profile(undefined, { transport }), null);
  assert.equal(transport.calls.length, 0);
});

test('profile: two calls for the same athlete inside six hours make one transport call', async () => {
  const transport = fakeTransport(() => okResponse(athleteProfileFixture));
  const first = await profile('9990003', { transport });
  const second = await profile('9990003', { transport });
  assert.deepEqual(first, second);
  assert.equal(transport.calls.length, 1);
});

test('profile: two calls after a 403 inside five minutes make one transport call (negative cache)', async () => {
  const transport = fakeTransport(() => { throw httpError(403); });
  const first = await profile('9990004', { transport });
  const second = await profile('9990004', { transport });
  assert.equal(first, null);
  assert.equal(second, null);
  assert.equal(transport.calls.length, 1);
});

test('profile: two CONCURRENT calls for the same cold athlete make exactly one transport call (in-flight dedupe, #1308 risk review)', async () => {
  let resolveGet;
  const transport = fakeTransport(() => new Promise((resolve) => { resolveGet = resolve; }));
  const firstCall = profile('9990010', { transport });
  const secondCall = profile('9990010', { transport });
  resolveGet(okResponse(athleteProfileFixture));
  const [first, second] = await Promise.all([firstCall, secondCall]);
  assert.deepEqual(first, second);
  assert.equal(transport.calls.length, 1, 'both callers shared the one in-flight fetch');
});

test('profile: two concurrent calls where the shared fetch fails both resolve null from one transport call, and the negative cache then stands undisturbed (#1308 risk review)', async () => {
  // Before in-flight dedupe, two concurrent callers for the same cold id each
  // issued their own fetch, and whichever settled LAST won the cache write -
  // a slow failure could overwrite a fresh success moments after it landed,
  // cutting its 6h life down to 5 minutes. With dedupe there is only ever one
  // fetch per key in flight, so there is nothing left to race: both callers
  // await the SAME settled outcome, and the one write that follows is final.
  let rejectGet;
  const transport = fakeTransport(() => new Promise((resolve, reject) => { rejectGet = reject; }));
  const firstCall = profile('9990011', { transport });
  const secondCall = profile('9990011', { transport });
  rejectGet(httpError(403));
  const [first, second] = await Promise.all([firstCall, secondCall]);
  assert.equal(first, null);
  assert.equal(second, null);
  assert.equal(transport.calls.length, 1, 'one shared fetch, not two');

  // The negative cache it wrote stands: a later call in the same five-minute
  // window makes no further transport call.
  const third = await profile('9990011', { transport });
  assert.equal(third, null);
  assert.equal(transport.calls.length, 1);
});

test('overview: a 403 resolves null, not a throw, and getPlayerCard-facing shape is {news, injuryFacts} on success', async () => {
  const failing = fakeTransport(() => { throw httpError(403); });
  assert.equal(await overview('9990005', { transport: failing }), null);

  const ok = fakeTransport(() => okResponse(athleteOverviewFixture));
  const result = await overview('9990006', { transport: ok });
  assert.ok(Array.isArray(result.news));
  assert.equal(result.injuryFacts, null);
});

test('overview: two calls inside six hours make one transport call', async () => {
  const transport = fakeTransport(() => okResponse(athleteOverviewFixture));
  await overview('9990007', { transport });
  await overview('9990007', { transport });
  assert.equal(transport.calls.length, 2, 'one overview call + one fantasy-feed call (#1641), both from the single cached fetch');
});

// --- fantasy player-news feed (#1641) ---------------------------------------

const FANTASY_FEED = {
  feed: [
    { playerId: 1, type: 'Story', headline: 'Roundup', story: '<p>Shared</p>', published: '2026-09-21T10:00:00Z' },
    { playerId: 1, type: 'Rotowire', headline: 'Older', description: 'Old desc', story: '<p>Older &amp; <b>wiser</b></p><p>Second.</p>', published: '2026-09-20T10:00:00Z', lastModified: '2026-09-20T11:00:00Z', links: { web: { href: 'https://www.espn.com/a' } } },
    { playerId: 1, type: 'Rotowire', headline: 'Newer', story: '<p>Newest</p>', published: '2026-09-22T10:00:00Z', lastModified: '2026-09-22T11:00:00Z' },
    { playerId: 1, type: 'Rotowire', headline: '', story: 'no headline' },
  ],
};

test('normalizeFantasyNews: keeps only Rotowire items, newest first, HTML story stripped to a blurb', () => {
  const news = normalizeFantasyNews(FANTASY_FEED);
  assert.deepEqual(news.map((n) => n.headline), ['Newer', 'Older']);
  assert.equal(news[0].source, 'rotowire');
  assert.equal(news[0].blurb, 'Newest');
  assert.equal(news[0].publishedAt, '2026-09-22T10:00:00Z');
  assert.equal(news[1].blurb, 'Older & wiser Second.');
  assert.equal(news[1].url, 'https://www.espn.com/a');
  assert.equal(news[0].url, null);
});

test('normalizeFantasyNews: falls back to description when story is absent; unusable shapes give []', () => {
  const [item] = normalizeFantasyNews({ feed: [{ type: 'Rotowire', headline: 'H', description: 'D', published: '2026-09-22T10:00:00Z' }] });
  assert.equal(item.blurb, 'D');
  assert.deepEqual(normalizeFantasyNews(null), []);
  assert.deepEqual(normalizeFantasyNews({ feed: 'nope' }), []);
  assert.deepEqual(normalizeFantasyNews({}), []);
});

test('parseRotowirePublished: parses the non-ISO "Sun Sep 20 13:57:33 PDT 2026" form to ISO', () => {
  assert.equal(parseRotowirePublished('Sun Sep 20 13:57:33 PDT 2026'), '2026-09-20T20:57:33.000Z');
  assert.equal(parseRotowirePublished('Mon Dec 07 09:00:00 EST 2026'), '2026-12-07T14:00:00.000Z');
  assert.equal(parseRotowirePublished('2026-09-20T13:57:33Z'), '2026-09-20T13:57:33.000Z');
  assert.equal(parseRotowirePublished('garbage'), null);
  assert.equal(parseRotowirePublished(null), null);
});

test('normalizeEspnNews: the overview rotowire object is a fallback step - when present, news[] is not listed beside it', () => {
  const news = normalizeEspnNews({
    rotowire: { headline: 'RW', description: 'Blurb', story: 'Long story', published: 'Sun Sep 20 13:57:33 PDT 2026' },
    news: [{ headline: 'Generic', lastModified: '2026-09-01T00:00:00Z' }],
  });
  assert.equal(news.length, 1);
  assert.equal(news[0].source, 'rotowire');
  assert.equal(news[0].headline, 'RW');
  assert.equal(news[0].publishedAt, '2026-09-20T20:57:33.000Z');
  assert.equal(news[0].blurb, 'Long story', 'story first, description second - same precedence as the fantasy feed');
  assert.equal(normalizeEspnNews({ news: [{ headline: 'Generic' }] })[0].headline, 'Generic');
});

test('normalizeFantasyNews: numeric decimal and hex entities decode in the blurb', () => {
  const [item] = normalizeFantasyNews({ feed: [{ type: 'Rotowire', headline: 'H', story: '<p>Jeudy&#8217;s 2&#x2013;26 line &#128077;</p>' }] });
  assert.equal(item.blurb, 'Jeudy’s 2–26 line 👍');
});

test('overview: card news is the fantasy Rotowire feed when it has items, one extra call, cached together', async () => {
  const transport = fakeTransport((url) => okResponse(String(url).includes('/fantasy/') ? FANTASY_FEED : athleteOverviewFixture));
  const result = await overview('9990021', { transport });
  assert.deepEqual(result.news.map((n) => n.headline), ['Newer', 'Older']);
  const feedCall = transport.calls.find((c) => String(c.url).includes('/fantasy/v2/games/ffl/news/players'));
  assert.deepEqual(feedCall.config.params, { playerId: '9990021', limit: 20 });
  await overview('9990021', { transport });
  assert.equal(transport.calls.length, 2);
});

test('overview: empty or failed feed falls back to the overview news; both failing is null', async () => {
  const emptyFeed = fakeTransport((url) => okResponse(String(url).includes('/fantasy/') ? { feed: [] } : athleteOverviewFixture));
  const a = await overview('9990022', { transport: emptyFeed });
  assert.deepEqual(a.news, normalizeEspnNews(athleteOverviewFixture));

  const failedFeed = fakeTransport((url) => { if (String(url).includes('/fantasy/')) throw httpError(500); return okResponse(athleteOverviewFixture); });
  const b = await overview('9990023', { transport: failedFeed });
  assert.deepEqual(b.news, normalizeEspnNews(athleteOverviewFixture));

  const overviewDown = fakeTransport((url) => { if (!String(url).includes('/fantasy/')) throw httpError(403); return okResponse(FANTASY_FEED); });
  const c = await overview('9990024', { transport: overviewDown });
  assert.deepEqual(c.news.map((n) => n.headline), ['Newer', 'Older']);
  assert.equal(c.injuryFacts, null);

  const bothDown = fakeTransport(() => { throw httpError(500); });
  assert.equal(await overview('9990025', { transport: bothDown }), null);
});

test('overview: a feed FAILURE (overview ok) is held five minutes, not six hours; an EMPTY feed is a real answer held six hours (#1641 review f1)', async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  let feedOk = false;
  const transport = fakeTransport((url) => {
    if (!String(url).includes('/fantasy/')) return okResponse(athleteOverviewFixture);
    if (!feedOk) throw new Error('timeout');
    return okResponse(FANTASY_FEED);
  });
  const first = await overview('9990031', { transport });
  assert.deepEqual(first.news, normalizeEspnNews(athleteOverviewFixture));
  feedOk = true;
  now += 6 * 60 * 1000; // past the 5 minute failure TTL
  const second = await overview('9990031', { transport });
  assert.deepEqual(second.news.map((n) => n.headline), ['Newer', 'Older'], 'the failed feed was retried');

  const empty = fakeTransport((url) => okResponse(String(url).includes('/fantasy/') ? { feed: [] } : athleteOverviewFixture));
  await overview('9990032', { transport: empty });
  now += 6 * 60 * 1000;
  await overview('9990032', { transport: empty });
  assert.equal(empty.calls.length, 2, 'an empty feed is cached at the success TTL');
});

// --- teamDepthChart()/ownership(): never cached, resolve null on failure ----
// (Ruling item 4: every client export resolves null on 403/timeout/missing
// id, formal review f3 - espnFactsSync.js is what tells "ESPN failed" (null)
// apart from "ESPN answered, nothing here" ([]).)

test('teamDepthChart: an unknown team code resolves null with no transport call', async () => {
  const transport = fakeTransport(() => okResponse(teamDepthChartFixture));
  const rows = await teamDepthChart('ZZ', { transport });
  assert.equal(rows, null);
  assert.equal(transport.calls.length, 0);
});

test('teamDepthChart: a fetch failure resolves null rather than throwing', async () => {
  const transport = fakeTransport(() => { throw httpError(403); });
  const rows = await teamDepthChart('NE', { transport });
  assert.equal(rows, null);
});

test('teamDepthChart: NE resolves real rows from the fixture and is never cached (two calls, two transport hits)', async () => {
  const transport = fakeTransport(() => okResponse(teamDepthChartFixture));
  const first = await teamDepthChart('NE', { transport });
  const second = await teamDepthChart('NE', { transport });
  assert.ok(first.length > 0);
  assert.deepEqual(first, second);
  assert.equal(transport.calls.length, 2);
});

test('ownership: a fetch failure resolves null rather than throwing', async () => {
  const transport = fakeTransport(() => { throw httpError(403); });
  assert.equal(await ownership({ transport }), null);
});

test('ownership: a 404 on the season URL resolves { seasonNotOpen: true }; any other failure (403, 500) still resolves null', async () => {
  const notOpen = fakeTransport(() => { throw httpError(404); });
  assert.deepEqual(await ownership({ transport: notOpen, season: 2027 }), { seasonNotOpen: true });
  const forbidden = fakeTransport(() => { throw httpError(403); });
  assert.equal(await ownership({ transport: forbidden }), null);
  const broken = fakeTransport(() => { throw httpError(500); });
  assert.equal(await ownership({ transport: broken }), null);
});

test('ownership: resolves real rows from the fixture and is never cached (two calls, two transport hits)', async () => {
  const transport = fakeTransport(() => okResponse(fantasyPlayerInfoFixture));
  const first = await ownership({ transport });
  const second = await ownership({ transport });
  assert.equal(first.length, 1);
  assert.deepEqual(first, second);
  assert.equal(transport.calls.length, 2);
});

test('ownership: the request carries view=kona_player_info AND the x-fantasy-filter header - dropping either means ESPN answers with no players key at all (formal review f1, verified live)', async () => {
  const transport = fakeTransport(() => okResponse(fantasyPlayerInfoFixture));
  await ownership({ transport, season: 2026 });
  assert.equal(transport.calls.length, 1);
  const [{ url, config }] = transport.calls;
  assert.match(url, /\/seasons\/2026\/segments\/0\/leaguedefaults\/1$/);
  assert.equal(config.params && config.params.view, 'kona_player_info');
  assert.ok(config.headers && typeof config.headers['x-fantasy-filter'] === 'string' && config.headers['x-fantasy-filter'].length > 0);
});

// ---------------------------------------------------------------------------
// getPlayerCard's ESPN wiring (formal review f2) - the three Red-tell clauses
// the Ruling places in THIS file: a failed ESPN read still returns a whole
// card with bio: null; the feed sync's injury.designation/.detail are
// unchanged by whatever ESPN's injuries[] says, which lands only in the new
// injury.facts sibling; and no key of the fantasy fixture's projection/
// ranking blocks reaches the card. Each assertion below was proven red once
// during review by seeding the wrong mapping (facts.type onto designation,
// or spreading the raw fantasy player object into ownership) before being
// trusted green against the real implementation.
// ---------------------------------------------------------------------------

const CARD_LEAGUE = {
  id: 3, current_season: 2026, current_week: 1, best_ball: false, waiver_type: 'faab',
  regular_season_weeks: 14, playoff_teams: 4, waivers_clear_at: null,
};
const CARD_TEAM = { id: 10, league_id: 3, owner_id: 7, name: 'My Team', faab_remaining: 50, waiver_priority: 3 };

function cardPlayer(overrides) {
  return {
    id: 55, name: 'Test Player', position: 'QB', nfl_team: 'NE', jersey_number: '10', photo_url: null,
    injury_status: null, injury_detail: null, news: 'Feed note', adp: null, external_id: 4431452,
    ...overrides,
  };
}

/** The exact set of pool queries getPlayerCard issues for a single, otherwise
 * empty player - card-shaped stand-ins for playerCard.service.test.js's own
 * `buildHandlers`, plus the two ESPN-facts table reads that file's fixture
 * (no `external_id`) never triggers. `ownershipRow`/`depthRow` default to
 * "no row yet" but can be supplied so a test actually exercises the mapping
 * rather than trivially passing on a null field. */
function cardPoolHandlers(player, { ownershipRow = null, depthRow = null, rosterRow = null } = {}) {
  return [
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1$/, () => ({ rows: [CARD_LEAGUE] })],
    [/^SELECT \* FROM "teams" WHERE "league_id" = \$1 AND "owner_id" = \$2$/, () => ({ rows: [CARD_TEAM] })],
    [/^SELECT \* FROM "players" WHERE "id" = \$1$/, () => ({ rows: [player] })],
    [/^SELECT "week", "opponent" FROM "nfl_games"/, () => ({ rows: [] })],
    // #1667: the player's own game this week (line/weather); no game here.
    [/^SELECT "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({ rows: [] })],
    // #1910: the kickoff read behind the Upgrade's pinned players; an empty schedule locks nobody.
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^WITH "target" AS \(/, () => ({ rows: [{ id: player.id }] })],
    [/^SELECT "player_id" FROM "team_players" WHERE "team_id" = \$1$/, () => ({ rows: [] })],
    [/^SELECT "id", "position", "nfl_team" FROM "players" WHERE "id" = ANY/, () => ({ rows: [{ id: player.id, position: player.position }] })],
    [/^SELECT "team_players"\."team_id", "team_players"\."player_id", "teams"\."name"/, () => ({ rows: [] })],
    // The Availability module's roster and hold reads (#3195): the card's state and Clear time come from there.
    [/^SELECT "team_id", "player_id" FROM "team_players"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS "roster_count" FROM "team_players"/, () => ({ rows: [{ roster_count: 0 }] })],
    [/^SELECT "week", "stats" FROM "player_stats"/, () => ({ rows: [] })],
    [/^SELECT "season", "week", "stats" FROM "player_stats"/, () => ({ rows: [] })],
    [/^SELECT "season", "games_played", "stats" FROM "player_season_stats"/, () => ({ rows: [] })],
    [/^SELECT "pss"\."player_id"/, () => ({ rows: [] })],
    [/^SELECT "team_code", "position_group", "rank", "captured_date" FROM "player_depth_chart"/, () => ({ rows: depthRow ? [depthRow] : [] })],
    [/^SELECT "percent_owned", "percent_started", "percent_change", "captured_date" FROM "player_ownership"/, () => ({ rows: ownershipRow ? [ownershipRow] : [] })],
    [/^SELECT "roster_status", "captured_date" FROM "player_nfl_roster_status"/, () => ({ rows: rosterRow ? [rosterRow] : [] })],
  ];
}

function mockCardServices(t) {
  t.mock.method(projectionService, 'getWeekProjections', async (options) => {
    const map = new Map();
    for (const id of options.playerIds) map.set(id, { points: 0 });
    return map;
  });
  t.mock.method(projectionService, 'getWeeklyProjections', async ({ playerIds }) => projectionService.toWeeklyProjectionResult({
    projections: new Map(playerIds.map((id) => [id, { median: 5, factors: { availability: { available: true } } }])),
  }));
  t.mock.method(projectionService, 'getWeeklyProjectionsForWeeks', async ({ weeks, playerIds }) => new Map(
    weeks.map((week) => [week, projectionService.toWeeklyProjectionResult({
      week,
      projections: new Map(playerIds.map((id) => [id, { median: 5, factors: { availability: { available: true } } }])),
    })]),
  ));
  t.mock.method(projectionService, 'getRestOfSeason', async (playerIds) => new Map(playerIds.map((id) => [id, { total: 0, perGame: 0 }])));
  t.mock.method(byeService, 'computeByeWeek', async () => null);
  t.mock.method(decisionCardContextService, 'loadUsage', async () => null);
  t.mock.method(lineupService, 'materializeLineup', async () => {});
  t.mock.method(irPolicy, 'rosterCapacity', async () => 16);
}

test('getPlayerCard: ESPN failing entirely still returns a whole card - bio: null, news falls back to the feed note, injury.facts: null (Red-tell)', async (t) => {
  createFakePool(cardPoolHandlers(cardPlayer())).install(t);
  mockCardServices(t);
  t.mock.method(espnAthleteClient, 'profile', async () => null);
  t.mock.method(espnAthleteClient, 'overview', async () => null);

  const card = await getPlayerCard({ leagueId: 3, userId: 7, playerId: 55 });

  assert.equal(card.bio, null);
  assert.deepEqual(card.news, [{ headline: 'Feed note', source: 'feed', publishedAt: null, url: null }]);
  assert.equal(card.player.injury.facts, null);
});

test('getPlayerCard: injury.designation/.detail stay the feed sync\'s no matter what ESPN\'s injuries[] says; ESPN lands only in injury.facts (Red-tell + 2026-09-14 owner ruling)', async (t) => {
  const player = cardPlayer({ injury_status: 'Questionable', injury_detail: 'Ankle per the weekly report' });
  createFakePool(cardPoolHandlers(player)).install(t);
  mockCardServices(t);
  t.mock.method(espnAthleteClient, 'profile', async () => null);
  t.mock.method(espnAthleteClient, 'overview', async () => ({
    news: [],
    // A synthetic ESPN entry that DISAGREES with the feed sync on purpose -
    // proving the two never merge. (A wrong implementation that maps
    // facts.type onto designation, or facts.practiceNote onto detail, fails
    // this assertion; that mutation was checked red before this was trusted.)
    injuryFacts: { type: 'Knee', practiceNote: 'ESPN: DNP Thursday', expectedReturn: '2026-09-30' },
  }));

  const card = await getPlayerCard({ leagueId: 3, userId: 7, playerId: 55 });

  assert.equal(card.player.injury.designation, 'Questionable');
  assert.equal(card.player.injury.detail, 'Ankle per the weekly report');
  assert.deepEqual(card.player.injury.facts, { type: 'Knee', practiceNote: 'ESPN: DNP Thursday', expectedReturn: '2026-09-30' });
});

/** Every key name reachable anywhere inside `value`, recursing through plain
 * objects and arrays. */
function collectKeys(value, out = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
  } else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      out.add(key);
      collectKeys(value[key], out);
    }
  }
  return out;
}

test('getPlayerCard: no key of the fantasy fixture\'s projection/ranking blocks reaches the card payload (Red-tell)', async (t) => {
  // Run the REAL client normalizer over the real fixture, exactly as the
  // daily Sync run would, then hand the card a DB row shaped the way that
  // sync's own INSERT writes one (server/modules/espnFactsSync.js) - so this
  // test exercises the actual ownership mapping (a non-null value) rather
  // than trivially passing on a null field.
  const [normalized] = normalizeOwnership(fantasyPlayerInfoFixture);
  const ownershipRow = {
    percent_owned: normalized.percentOwned,
    percent_started: normalized.percentStarted,
    percent_change: normalized.percentChange,
    captured_date: '2026-09-15',
  };
  createFakePool(cardPoolHandlers(cardPlayer(), { ownershipRow })).install(t);
  mockCardServices(t);
  t.mock.method(espnAthleteClient, 'profile', async () => null);
  t.mock.method(espnAthleteClient, 'overview', async () => null);

  const card = await getPlayerCard({ leagueId: 3, userId: 7, playerId: 55 });
  assert.ok(card.ownership, 'the ownership mapping actually ran on a real row, not a null short-circuit');
  const cardKeys = collectKeys(card);

  // Enumerated from the real fixture, not a hand list (formal review f2).
  // `ownership` is the one key that's SUPPOSED to flow through, transformed
  // (percentOwned/percentStarted/change, never this raw block); `id` is
  // excluded because it is our own row-identity convention's key name
  // (card.player.id), not a projection/ranking field - its presence in both
  // objects is coincidence of vocabulary, not a leak.
  const fantasyPlayer = fantasyPlayerInfoFixture.players[0].player;
  const forbiddenKeys = Object.keys(fantasyPlayer).filter((key) => key !== 'ownership' && key !== 'id');
  assert.ok(forbiddenKeys.includes('draftRanksByRankType'));
  assert.ok(forbiddenKeys.includes('rankings'));

  for (const key of forbiddenKeys) {
    assert.equal(cardKeys.has(key), false, `card payload must never carry fantasy-fixture key "${key}"`);
  }
});

// --- NFL roster status (#1766): team roster groups -> Active/Practice squad/Reserve ----

const teamRosterNygFixture = require('./fixtures/espn/team-roster-nyg.json');
const { normalizeTeamRoster, teamRoster } = require('../modules/espnAthleteClient');

test('normalizeTeamRoster: the recorded NYG roster stores Mafah (4431562) as practice_squad, offense/defense/specialTeam as active, injuredReserveOrOut as reserve', () => {
  const rows = normalizeTeamRoster(teamRosterNygFixture, 'NYG');
  const byId = new Map(rows.map((r) => [r.athleteId, r]));
  assert.equal(byId.get('4431562').rosterStatus, 'practice_squad');
  assert.equal(byId.get('4431562').teamCode, 'NYG');

  const groups = new Map(teamRosterNygFixture.athletes.map((g) => [g.position, g.items.map((i) => String(i.id))]));
  for (const group of ['offense', 'defense', 'specialTeam']) {
    assert.ok(groups.get(group).length > 0, `${group} has athletes in the fixture`);
    for (const id of groups.get(group)) assert.equal(byId.get(id).rosterStatus, 'active', `${group} ${id}`);
  }
  assert.ok(groups.get('injuredReserveOrOut').length > 0);
  for (const id of groups.get('injuredReserveOrOut')) assert.equal(byId.get(id).rosterStatus, 'reserve', `reserve ${id}`);
  for (const id of groups.get('practiceSquad')) assert.equal(byId.get(id).rosterStatus, 'practice_squad', `ps ${id}`);
});

test('normalizeTeamRoster: suspended is its own roster status (#2150); an unknown group keeps its athletes with a null status (#2117); an athlete without an id is skipped; a repeated athlete keeps the first group', () => {
  const rows = normalizeTeamRoster({
    athletes: [
      { position: 'suspended', items: [{ id: '1' }] },
      { position: 'mystery', items: [{ id: '2' }] },
      { position: 'offense', items: [{ id: '3' }, {}, { id: '1' }] },
    ],
  }, 'NYG');
  assert.deepEqual(rows.map((r) => [r.athleteId, r.rosterStatus]), [['1', 'suspended'], ['2', null], ['3', 'active']]);
});

test("normalizeTeamRoster: an athlete filed under an active group whose roster injuries block says Suspension is suspended (James Pearce Jr., ATL, 2026-10-13: ESPN's suspended group was empty and he sat in defense with injuries[0].status 'Suspension')", () => {
  const rows = normalizeTeamRoster({
    athletes: [
      { position: 'defense', items: [
        { id: '5081394', fullName: 'James Pearce Jr.', injuries: [{ status: 'Suspension', date: '2026-08-19T12:07Z' }] },
        { id: '2', injuries: [{ status: 'Out' }] },
      ] },
      { position: 'suspended', items: [] },
    ],
  }, 'ATL');
  assert.deepEqual(rows.map((r) => [r.athleteId, r.rosterStatus, r.injuryStatus]), [
    ['5081394', 'suspended', 'Suspension'],
    ['2', 'active', 'Out'],
  ]);
});

test('normalizeTeamRoster (#2117): each row carries the athlete name, position, jersey and headshot, pinned against the recorded NYG roster', () => {
  const rows = normalizeTeamRoster(teamRosterNygFixture, 'NYG');
  const obj = rows.find((r) => r.athleteId === '16733');
  assert.deepEqual(obj, {
    athleteId: '16733',
    teamCode: 'NYG',
    rosterStatus: 'active',
    name: 'Odell Beckham Jr.',
    position: 'WR',
    jerseyNumber: '13',
    photoUrl: 'https://a.espncdn.com/i/headshots/nfl/players/full/16733.png',
    injuryStatus: null,
  });
  assert.ok(rows.every((r) => r.name && r.position), 'every recorded NYG athlete has a name and a position');
  assert.ok(rows.some((r) => r.jerseyNumber === null), 'an athlete with no jersey in the document reads null, not undefined');
});

test("normalizeTeamRoster (#2148): injuryStatus is ESPN's first injuries string, null without one", () => {
  const rows = normalizeTeamRoster(teamRosterNygFixture, 'NYG');
  const status = (id) => rows.find((r) => r.athleteId === id).injuryStatus;
  assert.equal(status('4689114'), 'Injured Reserve'); // Jaxson Dart, injuredReserveOrOut
  assert.equal(status('4428328'), 'Out'); // Deonte Banks, defense
  assert.equal(status('16733'), null); // Odell Beckham Jr., empty injuries array
  const odd = normalizeTeamRoster({ athletes: [{ position: 'offense', items: [{ id: '1', injuries: [{}] }, { id: '2' }] }] }, 'NYG');
  assert.deepEqual(odd.map((r) => r.injuryStatus), [null, null]);
});

test('normalizeTeamRoster (#2117): an athlete in an unmapped group listed before his mapped one still gets the mapped status', () => {
  const rows = normalizeTeamRoster({
    athletes: [
      { position: 'mystery', items: [{ id: '1', fullName: 'First Group Name' }, { id: '2' }] },
      { position: 'offense', items: [{ id: '1', fullName: 'Later Group Name' }] },
    ],
  }, 'NYG');
  assert.deepEqual(rows.map((r) => [r.athleteId, r.rosterStatus]), [['1', 'active'], ['2', null]]);
  assert.equal(rows[0].name, 'First Group Name', 'the first group still supplies the other fields');
});

test('normalizeTeamRoster (#2117): a bare item with only an id gets null name, position, jersey and photo', () => {
  const [row] = normalizeTeamRoster({ athletes: [{ position: 'offense', items: [{ id: '7' }] }] }, 'NYG');
  assert.deepEqual(row, {
    athleteId: '7', teamCode: 'NYG', rosterStatus: 'active', name: null, position: null, jerseyNumber: null, photoUrl: null,
    injuryStatus: null,
  });
});

test('normalizeTeamRoster: a reshaped or empty payload is an empty array, never a throw', () => {
  assert.deepEqual(normalizeTeamRoster(null, 'NYG'), []);
  assert.deepEqual(normalizeTeamRoster({ athletes: 'x' }, 'NYG'), []);
});

test('teamRoster: NYG hits the site.web.api roster URL for ESPN team id 19 and is never cached', async () => {
  const transport = fakeTransport(() => okResponse(teamRosterNygFixture));
  const first = await teamRoster('NYG', { transport });
  const second = await teamRoster('nyg', { transport });
  assert.ok(first.length > 0);
  assert.deepEqual(first, second);
  assert.equal(transport.calls.length, 2);
  assert.match(transport.calls[0].url, /site\.web\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/nfl\/teams\/19\/roster$/);
});

test('teamRoster: an unknown team code resolves null with no call; a failed fetch resolves null', async () => {
  const transport = fakeTransport(() => okResponse(teamRosterNygFixture));
  assert.equal(await teamRoster('ZZ', { transport }), null);
  assert.equal(transport.calls.length, 0);
  const failing = fakeTransport(() => { throw httpError(403); });
  assert.equal(await teamRoster('NYG', { transport: failing }), null);
});

// --- the league injuries document (#2115, ADR 0060) --------------------------

test('injuries: one uncached GET of the league document; the athlete id comes from the player-card link, else the headshot, never the entry id', async () => {
  const transport = fakeTransport(() => okResponse(require('./fixtures/espn/injuries.json')));
  const rows = await espnAthleteClient.injuries({ transport });
  assert.equal(transport.calls.length, 1);
  assert.match(transport.calls[0].url, /site\.web\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/nfl\/injuries$/);
  assert.deepEqual(rows.map((r) => [r.athleteId, r.status]).sort(), [
    ['3127287', 'Active'],
    ['4428991', 'Injured Reserve'],
    ['4870808', 'Questionable'], // link id; the entry id is 641386
    ['4873232', 'Doubtful'],
    ['5084939', 'Out'], // no link: the headshot filename
  ]);
});

test('injuries: a failed GET and a document with no team groups both resolve null; a repeated athlete keeps his first entry', async () => {
  assert.equal(await espnAthleteClient.injuries({ transport: fakeTransport(() => { throw httpError(403); }) }), null);
  assert.equal(await espnAthleteClient.injuries({ transport: fakeTransport(() => okResponse({ injuries: [] })) }), null);
  const twice = { injuries: [{ injuries: [
    { status: 'Out', shortComment: 'first', athlete: { links: [{ href: 'https://www.espn.com/nfl/player/_/id/7/x' }] } },
    { status: 'Active', athlete: { links: [{ href: 'https://www.espn.com/nfl/player/_/id/7/x' }] } },
    { status: 'Out', athlete: {} },
  ] }] };
  assert.deepEqual(espnAthleteClient.normalizeInjuries(twice), [{ athleteId: '7', status: 'Out', detail: 'first' }]);
});

// --- NFL roster status on the card (#1766) ----------------------------------

async function cardWithRosterRow(t, rosterRow) {
  createFakePool(cardPoolHandlers(cardPlayer(), { rosterRow })).install(t);
  mockCardServices(t);
  t.mock.method(espnAthleteClient, 'profile', async () => null);
  t.mock.method(espnAthleteClient, 'overview', async () => null);
  return getPlayerCard({ leagueId: 3, userId: 7, playerId: 55 });
}

test('getPlayerCard: a player whose latest roster row says practice_squad carries rosterStatus "Practice squad"; reserve carries "Reserve"', async (t) => {
  const ps = await cardWithRosterRow(t, { roster_status: 'practice_squad', captured_date: '2026-09-29' });
  assert.equal(ps.rosterStatus, 'Practice squad');
  t.mock.restoreAll();
  const reserve = await cardWithRosterRow(t, { roster_status: 'reserve', captured_date: '2026-09-29' });
  assert.equal(reserve.rosterStatus, 'Reserve');
  t.mock.restoreAll();
  const suspended = await cardWithRosterRow(t, { roster_status: 'suspended', captured_date: '2026-09-29' });
  assert.equal(suspended.rosterStatus, 'Suspended');
});

test('getPlayerCard: an Active latest row and a player with no row at all carry no rosterStatus (null)', async (t) => {
  const active = await cardWithRosterRow(t, { roster_status: 'active', captured_date: '2026-09-29' });
  assert.equal(active.rosterStatus, null);
  t.mock.restoreAll();
  const none = await cardWithRosterRow(t, null);
  assert.equal(none.rosterStatus, null);
});

test('getPlayerCard: a player with no ESPN id never reads the roster-status table', async (t) => {
  const fake = createFakePool(cardPoolHandlers(cardPlayer({ external_id: null }))).install(t);
  mockCardServices(t);
  const card = await getPlayerCard({ leagueId: 3, userId: 7, playerId: 55 });
  assert.equal(card.rosterStatus, null);
  assert.equal(fake.matching(/player_nfl_roster_status/).length, 0);
});

test('getPlayerCard: the roster-status read is bounded to the verdict 48 hours, so a released player last row ages out instead of showing forever (#1766 risk review, #1767)', async (t) => {
  const fake = createFakePool(cardPoolHandlers(cardPlayer())).install(t);
  mockCardServices(t);
  t.mock.method(espnAthleteClient, 'profile', async () => null);
  t.mock.method(espnAthleteClient, 'overview', async () => null);
  await getPlayerCard({ leagueId: 3, userId: 7, playerId: 55 });
  const [read] = fake.matching(/player_nfl_roster_status/);
  assert.ok(read.text.includes(`"updated_at" > now() - interval '48 hours'`), read.text);
});
