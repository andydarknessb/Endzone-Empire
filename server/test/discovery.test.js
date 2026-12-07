const test = require('node:test');
const assert = require('node:assert/strict');
const {
  VALID_SCORING_PRESETS,
  validateCreateOptions,
  buildDiscoverQuery,
  VALID_DISCOVER_TYPES,
} = require('../services/discovery.service');
const { joinableWhereSql } = require('../services/leaguePhase');
const { createFakePool } = require('./helpers/fakePool');

// ---------------------------------------------------------------------------
// validateCreateOptions
// ---------------------------------------------------------------------------

test('validateCreateOptions: defaults everything when nothing is given', () => {
  const { value, error } = validateCreateOptions();
  assert.equal(error, undefined);
  assert.deepEqual(value, {
    isPublic: false,
    joinApproval: false,
    bestBall: false,
    scoringPreset: null,
    scoringRules: null,
    draftDate: null,
    draftTimezone: null,
    pickemOnly: false,
    pickemEnabled: false,
    pickemMode: 'straight',
  });
});

test('validateCreateOptions: accepts booleans for isPublic/joinApproval/bestBall', () => {
  const { value, error } = validateCreateOptions({ isPublic: true, joinApproval: true, bestBall: true });
  assert.equal(error, undefined);
  assert.equal(value.isPublic, true);
  assert.equal(value.joinApproval, true);
  assert.equal(value.bestBall, true);
});

test('validateCreateOptions: rejects non-boolean isPublic/joinApproval/bestBall', () => {
  assert.match(validateCreateOptions({ isPublic: 'yes' }).error, /isPublic must be a boolean/);
  assert.match(validateCreateOptions({ joinApproval: 1 }).error, /joinApproval must be a boolean/);
  assert.match(validateCreateOptions({ bestBall: 'true' }).error, /bestBall must be a boolean/);
});

for (const preset of ['standard', 'half_ppr', 'ppr']) {
  test(`validateCreateOptions: accepts scoringPreset '${preset}' and sets scoringRules`, () => {
    const { value, error } = validateCreateOptions({ scoringPreset: preset });
    assert.equal(error, undefined);
    assert.equal(value.scoringPreset, preset);
    assert.ok(value.scoringRules && typeof value.scoringRules === 'object');
  });
}

test('validateCreateOptions: rejects an unknown scoringPreset', () => {
  const { error } = validateCreateOptions({ scoringPreset: 'custom' });
  assert.match(error, /scoringPreset must be one of/);
  for (const preset of VALID_SCORING_PRESETS) assert.match(error, new RegExp(preset));
});

test('validateCreateOptions: missing draftDate is fine (stays null)', () => {
  const { value, error } = validateCreateOptions({});
  assert.equal(error, undefined);
  assert.equal(value.draftDate, null);
});

test('validateCreateOptions: accepts a future draftDate', () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { value, error } = validateCreateOptions({ draftDate: future });
  assert.equal(error, undefined);
  assert.ok(value.draftDate instanceof Date);
  assert.equal(value.draftDate.toISOString(), future);
});

test('validateCreateOptions: rejects a past draftDate', () => {
  const past = new Date(Date.now() - 60 * 1000).toISOString();
  const { error } = validateCreateOptions({ draftDate: past });
  assert.match(error, /draftDate must be in the future/);
});

test('validateCreateOptions: rejects an unparseable draftDate', () => {
  const { error } = validateCreateOptions({ draftDate: 'not-a-date' });
  assert.match(error, /draftDate must be a valid ISO date string/);
});

// --- draft timezone (#116) --------------------------------------------

test('validateCreateOptions: missing draftTimezone is fine (stays null)', () => {
  const { value, error } = validateCreateOptions({});
  assert.equal(error, undefined);
  assert.equal(value.draftTimezone, null);
});

test('validateCreateOptions: accepts a draftTimezone alongside a future draftDate', () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { value, error } = validateCreateOptions({ draftDate: future, draftTimezone: 'America/New_York' });
  assert.equal(error, undefined);
  assert.equal(value.draftTimezone, 'America/New_York');
});

test('validateCreateOptions: rejects an unrecognized draftTimezone', () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = validateCreateOptions({ draftDate: future, draftTimezone: 'Not/AZone' });
  assert.match(error, /draftTimezone must be a valid IANA time zone name/);
});

test('validateCreateOptions: rejects a draftTimezone without a draftDate (#116 AC2 — one coherent scheduling change)', () => {
  const { error } = validateCreateOptions({ draftTimezone: 'America/New_York' });
  assert.match(error, /draftTimezone requires a scheduled draftDate/);
});

test('validateCreateOptions: null draftTimezone stays acceptable with no draftDate', () => {
  const { value, error } = validateCreateOptions({ draftTimezone: null });
  assert.equal(error, undefined);
  assert.equal(value.draftTimezone, null);
});

// leagueType matrix: absent and 'fantasy' derive no pick'em, 'both' keeps the
// fantasy side with pick'em on, 'pickem' is pick'em-only (and pick'em on).
for (const [given, pickemOnly, pickemEnabled] of [
  [undefined, false, false],
  ['fantasy', false, false],
  ['both', false, true],
  ['pickem', true, true],
]) {
  test(`validateCreateOptions: leagueType ${given === undefined ? 'absent' : `'${given}'`} derives pickemOnly=${pickemOnly}, pickemEnabled=${pickemEnabled}`, () => {
    const { value, error } = validateCreateOptions(given === undefined ? {} : { leagueType: given });
    assert.equal(error, undefined);
    assert.equal(value.pickemOnly, pickemOnly);
    assert.equal(value.pickemEnabled, pickemEnabled);
  });
}

test('validateCreateOptions: rejects an unknown leagueType', () => {
  const { error } = validateCreateOptions({ leagueType: 'dynasty' });
  assert.match(error, /leagueType must be one of fantasy, pickem, both/);
});

test('validateCreateOptions: rejects fantasy-only fields for a pick\'em league, naming the field', () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  assert.match(validateCreateOptions({ leagueType: 'pickem', bestBall: true }).error, /bestBall/);
  assert.match(validateCreateOptions({ leagueType: 'pickem', bestBall: false }).error, /bestBall/);
  assert.match(validateCreateOptions({ leagueType: 'pickem', scoringPreset: 'ppr' }).error, /scoringPreset/);
  assert.match(validateCreateOptions({ leagueType: 'pickem', draftDate: future }).error, /draftDate/);
  assert.match(validateCreateOptions({ leagueType: 'pickem', draftTimezone: 'America/New_York' }).error, /draftTimezone/);
});

test('validateCreateOptions: null scoringPreset/draftDate/draftTimezone stay acceptable for a pick\'em league', () => {
  const { value, error } = validateCreateOptions({
    leagueType: 'pickem', scoringPreset: null, draftDate: null, draftTimezone: null,
  });
  assert.equal(error, undefined);
  assert.equal(value.pickemOnly, true);
});

test('validateCreateOptions: fantasy-only fields stay valid alongside leagueType \'both\'', () => {
  const { value, error } = validateCreateOptions({ leagueType: 'both', bestBall: true, scoringPreset: 'ppr' });
  assert.equal(error, undefined);
  assert.equal(value.bestBall, true);
  assert.equal(value.scoringPreset, 'ppr');
  assert.equal(value.pickemEnabled, true);
});

test('validateCreateOptions: pickemMode is validated against the pick\'em modes', () => {
  assert.equal(validateCreateOptions({ leagueType: 'pickem', pickemMode: 'confidence' }).value.pickemMode, 'confidence');
  assert.equal(validateCreateOptions({ leagueType: 'both', pickemMode: 'straight' }).value.pickemMode, 'straight');
  assert.equal(validateCreateOptions({ leagueType: 'pickem' }).value.pickemMode, 'straight'); // default
  assert.match(validateCreateOptions({ leagueType: 'pickem', pickemMode: 'chaos' }).error, /pickemMode must be one of/);
  assert.match(validateCreateOptions({ pickemMode: 5 }).error, /pickemMode must be one of/);
});

test('validateCreateOptions: pickemMode is rejected, not dropped, when the type has no pick\'em side', () => {
  assert.match(validateCreateOptions({ leagueType: 'fantasy', pickemMode: 'confidence' }).error, /pickemMode/);
  assert.match(validateCreateOptions({ pickemMode: 'confidence' }).error, /pickemMode/); // absent type defaults to fantasy
  assert.equal(validateCreateOptions({ leagueType: 'fantasy', pickemMode: null }).error, undefined); // null = absent
});

// ---------------------------------------------------------------------------
// buildDiscoverQuery
// ---------------------------------------------------------------------------

test('buildDiscoverQuery: base case has no search/scoring/openSlots filters', () => {
  const { whereClause, havingClause, orderByClause, params } = buildDiscoverQuery({ userId: 42 });
  // Public, and joinable (the League phase rule: fantasy while pre-draft,
  // pick'em-only until the season completes); see leagueJoinability.test.js.
  assert.equal(whereClause, `"leagues"."is_public" = true AND ${joinableWhereSql('leagues')}`);
  assert.equal(havingClause, null);
  assert.equal(orderByClause, `"leagues"."created_at" DESC`);
  assert.deepEqual(params, [42]);
});

test('buildDiscoverQuery: search adds an ILIKE fragment with the value only in params', () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 1, search: "O'Brien" });
  assert.match(whereClause, /"leagues"\."name" ILIKE \$2$/);
  assert.equal(whereClause.includes("O'Brien"), false); // never interpolated into the SQL text
  assert.deepEqual(params, [1, "%O'Brien%"]);
});

test('buildDiscoverQuery: scoring adds an equality fragment with the value only in params', () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 1, scoring: 'ppr' });
  assert.match(whereClause, /"leagues"\."scoring_preset" = \$2$/);
  assert.equal(whereClause.includes('ppr'), false);
  assert.deepEqual(params, [1, 'ppr']);
});

test('buildDiscoverQuery: search + scoring both append params in order, with correct placeholders', () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 7, search: 'Empire', scoring: 'half_ppr' });
  assert.match(whereClause, /ILIKE \$2/);
  assert.match(whereClause, /scoring_preset" = \$3/);
  assert.deepEqual(params, [7, '%Empire%', 'half_ppr']);
});

test('buildDiscoverQuery: openSlots=true adds a HAVING clause comparing team count to max_teams', () => {
  const { havingClause } = buildDiscoverQuery({ userId: 1, openSlots: true });
  assert.equal(havingClause, `COUNT(DISTINCT "teams"."id") < "leagues"."max_teams"`);
});

test('buildDiscoverQuery: openSlots falsy leaves havingClause null', () => {
  assert.equal(buildDiscoverQuery({ userId: 1, openSlots: false }).havingClause, null);
  assert.equal(buildDiscoverQuery({ userId: 1 }).havingClause, null);
});

test('buildDiscoverQuery: sort=newest (default) orders by created_at desc', () => {
  assert.equal(buildDiscoverQuery({ userId: 1, sort: 'newest' }).orderByClause, `"leagues"."created_at" DESC`);
  assert.equal(buildDiscoverQuery({ userId: 1 }).orderByClause, `"leagues"."created_at" DESC`);
});

test('buildDiscoverQuery: sort=draft_date orders by draft_date ascending, nulls last', () => {
  assert.equal(buildDiscoverQuery({ userId: 1, sort: 'draft_date' }).orderByClause, `"leagues"."draft_date" ASC NULLS LAST`);
});

test('buildDiscoverQuery: sort=open_slots orders by remaining slots descending', () => {
  assert.equal(
    buildDiscoverQuery({ userId: 1, sort: 'open_slots' }).orderByClause,
    `("leagues"."max_teams" - COUNT(DISTINCT "teams"."id")) DESC`
  );
});

test('buildDiscoverQuery: unrecognized sort falls back to newest', () => {
  assert.equal(buildDiscoverQuery({ userId: 1, sort: 'bogus' }).orderByClause, `"leagues"."created_at" DESC`);
});

test('buildDiscoverQuery: userId is always the first param (used for alreadyMember/myRequestStatus joins)', () => {
  const { params } = buildDiscoverQuery({ userId: 99, search: 'x', scoring: 'ppr', openSlots: true, sort: 'open_slots' });
  assert.equal(params[0], 99);
});

// ---------------------------------------------------------------------------
// discoverLeagues
// ---------------------------------------------------------------------------

test("discoverLeagues: projects the league type so Discover can label a pick'em-only league", async (t) => {
  const pool = require('../modules/pool');
  const { discoverLeagues } = require('../services/discovery.service');
  let sql;
  t.mock.method(pool, 'query', async (text) => {
    sql = text;
    return { rows: [{ id: 5, name: 'Office Pool', maxTeams: 50, teamCount: 3, pickemOnly: true }] };
  });

  const rows = await discoverLeagues({ userId: 1 });

  assert.match(sql, /"leagues"\."pickem_only" AS "pickemOnly"/);
  assert.equal(rows[0].pickemOnly, true);
  assert.equal(rows[0].openSlots, true);
});

// ---------------------------------------------------------------------------
// buildDiscoverQuery: league type
// ---------------------------------------------------------------------------

test("buildDiscoverQuery: type 'pickem' splices the pick'em-only fragment, no value in params", () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 1, type: 'pickem' });
  assert.match(whereClause, /"leagues"\."pickem_only" = true$/);
  assert.deepEqual(params, [1]);
});

test("buildDiscoverQuery: type 'fantasy' splices the fantasy-side fragment, no value in params", () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 1, type: 'fantasy' });
  assert.match(whereClause, /"leagues"\."pickem_only" = false$/);
  assert.deepEqual(params, [1]);
});

test('buildDiscoverQuery: no type means no pickem_only type filter (both kinds listed)', () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 1, search: 'x' });
  // The joinable rule reads pickem_only too; what must be absent is the
  // type-driven fragment.
  assert.doesNotMatch(whereClause, /"pickem_only" = (true|false)$/);
  assert.deepEqual(params, [1, '%x%']);
});

test('buildDiscoverQuery: type composes with search and scoring, placeholders stay in order and carry no type value', () => {
  const { whereClause, params } = buildDiscoverQuery({ userId: 7, search: 'Empire', scoring: 'ppr', type: 'fantasy' });
  assert.match(whereClause, /"leagues"\."name" ILIKE \$2 AND "leagues"\."scoring_preset" = \$3 AND "leagues"\."pickem_only" = false$/);
  assert.deepEqual(params, [7, '%Empire%', 'ppr']);
});

test('VALID_DISCOVER_TYPES is fantasy and pickem', () => {
  assert.deepEqual(VALID_DISCOVER_TYPES, ['fantasy', 'pickem']);
});

// ---------------------------------------------------------------------------
// GET /api/league/discover: the type query param at the route seam
// ---------------------------------------------------------------------------

test('GET /discover: type is validated (400 on an unknown value) and picks the pick\'em-only fragment', async (t) => {
  const express = require('express');
  const request = require('supertest');
  const pool = require('../modules/pool');
  const { signToken } = require('../modules/auth');
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'discover-type-route-test-secret';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  const seen = [];
  t.mock.method(pool, 'query', async (sql, params) => { seen.push({ sql, params }); return { rows: [] }; });
  const app = express();
  app.use(express.json());
  app.use('/api/league', require('../routes/league.router'));
  const auth = `Bearer ${signToken({ id: 9, username: 'u9' })}`;

  const bad = await request(app).get('/api/league/discover?type=bogus').set('Authorization', auth);
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /type must be one of fantasy, pickem/);
  assert.equal(seen.length, 0);

  const ok = await request(app).get('/api/league/discover?type=pickem&sort=newest').set('Authorization', auth);
  assert.equal(ok.status, 200);
  const call = seen.find((c) => /FROM "leagues"/.test(c.sql));
  assert.ok(call, 'discover query ran');
  assert.match(call.sql, /"leagues"\."pickem_only" = true/);
  assert.deepEqual(call.params, [9]);
});

test('buildDiscoverQuery: an unvalidated type value adds no fragment (fails closed, not open)', () => {
  for (const bad of ['bogus', 'both', 'FANTASY', ['pickem']]) {
    const { whereClause, params } = buildDiscoverQuery({ userId: 1, type: bad });
    assert.doesNotMatch(whereClause, /"pickem_only" = (true|false)$/, `type=${JSON.stringify(bad)} must not filter`);
    assert.deepEqual(params, [1]);
  }
});

test("discoverLeagues: projects pickemEnabled so a fantasy league with pick'em on can be labelled", async (t) => {
  const pool = require('../modules/pool');
  const { discoverLeagues } = require('../services/discovery.service');
  let sql;
  t.mock.method(pool, 'query', async (text) => {
    sql = text;
    return { rows: [{ id: 5, name: 'Both League', maxTeams: 10, teamCount: 3, pickemOnly: false, pickemEnabled: true }] };
  });
  const rows = await discoverLeagues({ userId: 1 });
  assert.match(sql, /"pickem_settings"/);
  assert.match(sql, /AS "pickemEnabled"/);
  assert.equal(rows[0].pickemEnabled, true);
});

test("previewLeagueByInviteCode: selects draft/season status and pickem_only under their own column names, feeds them to joinability untouched, and strips them from the preview", async (t) => {
  const pool = require('../modules/pool');
  const { previewLeagueByInviteCode } = require('../services/discovery.service');
  let sql;
  t.mock.method(pool, 'query', async (text) => {
    sql = text;
    return {
      rows: [{
        id: 7, name: 'Office Pick\'em', maxTeams: 12, teamCount: 3, pickemOnly: true, pickemEnabled: true,
        isPublic: false,
        draft_status: 'pending', season_status: 'regular', pickem_only: true,
      }],
    };
  });
  const preview = await previewLeagueByInviteCode({ code: 'e402e816', userId: 9 });

  // No manual snake_case<->camelCase translation: each column travels under
  // its own name from the SELECT straight into the row object.
  assert.match(sql, /"leagues"\."draft_status" AS "draft_status"/);
  assert.match(sql, /"leagues"\."season_status" AS "season_status"/);
  assert.match(sql, /"leagues"\."pickem_only" AS "pickem_only"/);

  // Fed straight to joinability (in-season pick'em-only pool accepts teams).
  assert.equal(preview.joinable, true);
  assert.equal(preview.joinReason, null);

  // The three joinability inputs are stripped from what the client receives;
  // the Discover card's own pickemOnly projection is untouched.
  assert.equal('draft_status' in preview, false);
  assert.equal('season_status' in preview, false);
  assert.equal('pickem_only' in preview, false);
  assert.equal(preview.pickemOnly, true);
});

// ---------------------------------------------------------------------------
// joinPublicLeague (#2558)
// ---------------------------------------------------------------------------

/**
 * What Postgres needs from the upsert for the `DO UPDATE` to fire: only a
 * denied or cancelled request is resubmitted, a pending one is left alone.
 * The fakes below answer the conflict FROM this filter rather than hardcoding
 * a row, so dropping the WHERE from the service turns both tests red instead
 * of silently re-notifying commissioners (#2558's exact regression).
 */
const REQUESTS_A_DENIED_OR_CANCELLED_ROW = /WHERE "join_requests"\."status" IN \('denied', 'cancelled'\)/;

test('joinPublicLeague: re-sending while the request is pending re-alerts no commissioner', async (t) => {
  const fake = createFakePool([
    [/(?:FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1)/, () => ({
      rows: [{
        id: 7, name: 'Curated League', owner_id: 100, is_public: true,
        join_approval: true, max_teams: 10, pickem_only: false,
        draft_status: 'pending', season_status: 'regular',
      }],
    })],
    [/SELECT 1 FROM "teams"/, () => ({ rows: [] })],
    [/FROM "league_bans"/, () => ({ rows: [] })],
    [/SELECT COUNT\(\*\)::int AS n FROM "teams"/, () => ({ rows: [{ n: 3 }] })],
    // The row already stands at 'pending'. With the filter the conflict is
    // left alone (no row); without it Postgres would hand the pending row
    // back, which the service would read as a fresh request.
    [/INSERT INTO "join_requests"/, (text) => ({
      rows: REQUESTS_A_DENIED_OR_CANCELLED_ROW.test(text)
        ? []
        : [{ id: 9, league_id: 7, user_id: 5, team_name: 'Eve Picks', status: 'pending' }],
    })],
    [/SELECT \* FROM "join_requests"/, () => ({
      rows: [{ id: 9, league_id: 7, user_id: 5, team_name: 'Eve Picks', status: 'pending' }],
    })],
    [/FROM "league_commissioners"/, () => ({ rows: [{ user_id: 202 }] })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const { joinPublicLeague } = require('../services/discovery.service');
  const result = await joinPublicLeague({
    leagueId: 7, userId: 5, teamName: 'Eve Picks',
  });

  assert.equal(result.pending, true);
  assert.equal(result.joinRequest.id, 9);
  // A re-send is not news: alerting every commissioner again buried the real
  // Trade and waiver alerts (up to 300 a minute).
  assert.deepEqual(fake.matching(/INSERT INTO "notifications"/), []);
  fake.assertClean();
});

test('joinPublicLeague: a resubmitted denied request still alerts every commissioner once', async (t) => {
  const fake = createFakePool([
    [/(?:FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1)/, () => ({
      rows: [{
        id: 7, name: 'Curated League', owner_id: 100, is_public: true,
        join_approval: true, max_teams: 10, pickem_only: false,
        draft_status: 'pending', season_status: 'regular',
      }],
    })],
    [/SELECT 1 FROM "teams"/, () => ({ rows: [] })],
    [/FROM "league_bans"/, () => ({ rows: [] })],
    [/SELECT COUNT\(\*\)::int AS n FROM "teams"/, () => ({ rows: [{ n: 3 }] })],
    // The row stands at 'denied': the filter lets the conflict flip it to
    // 'pending' and RETURNING hands it back.
    [/INSERT INTO "join_requests"/, (text, params) => ({
      rows: REQUESTS_A_DENIED_OR_CANCELLED_ROW.test(text)
        ? [{ id: 9, league_id: params[0], user_id: params[1], team_name: params[2], status: 'pending' }]
        : [],
    })],
    [/FROM "league_commissioners"/, () => ({ rows: [{ user_id: 202 }, { user_id: 303 }] })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const { joinPublicLeague } = require('../services/discovery.service');
  const result = await joinPublicLeague({
    leagueId: 7, userId: 5, teamName: 'Eve Picks',
  });

  assert.equal(result.pending, true);
  assert.deepEqual(
    fake.matching(/INSERT INTO "notifications"/).map((call) => call.params[0]).sort((a, b) => a - b),
    [100, 202, 303]
  );
  fake.assertClean();
});

// #2752: the join-request alert is read by every commissioner, so it names the
// proposed Team and never the requester's account.
test('joinPublicLeague: the commissioner alert names the proposed Team with no account id or username', async (t) => {
  const fake = createFakePool([
    [/(?:FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1)/, () => ({
      rows: [{
        id: 7, name: 'Curated League', owner_id: 100, is_public: true,
        join_approval: true, max_teams: 10, pickem_only: false,
        draft_status: 'pending', season_status: 'regular',
      }],
    })],
    [/SELECT 1 FROM "teams"/, () => ({ rows: [] })],
    [/FROM "league_bans"/, () => ({ rows: [] })],
    [/SELECT COUNT\(\*\)::int AS n FROM "teams"/, () => ({ rows: [{ n: 3 }] })],
    [/INSERT INTO "join_requests"/, (text, params) => ({
      rows: REQUESTS_A_DENIED_OR_CANCELLED_ROW.test(text)
        ? [{ id: 9, league_id: params[0], user_id: params[1], team_name: params[2], status: 'pending' }]
        : [],
    })],
    [/FROM "league_commissioners"/, () => ({ rows: [{ user_id: 202 }, { user_id: 303 }] })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const { joinPublicLeague } = require('../services/discovery.service');
  await joinPublicLeague({ leagueId: 7, userId: 5, teamName: 'Eve Picks' });

  const alerts = fake.matching(/INSERT INTO "notifications"/);
  assert.equal(alerts.length, 3);
  for (const call of alerts) {
    assert.equal(call.params[3], 'Eve Picks requested to join Curated League');
    assert.deepEqual(JSON.parse(call.params[4]), { requestId: 9 });
  }
  fake.assertClean();
});

// The Commissioner check runs again under the League lock (ADR 0070, 2026-12-04): a
// Commissioner stripped between the two checks is refused there, before any request is read.
test('decideJoinRequest: a Commissioner stripped between the check and the lock is refused under the lock', async (t) => {
  const answers = [[{ '?column?': 1 }], []];
  const fake = createFakePool([
    [/^SELECT 1 FROM "leagues" WHERE "id" = \$1 AND/, () => ({ rows: answers.shift() })],
    [/FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1/, () => ({
      rows: [{ id: 7, name: 'Curated League', owner_id: 100, pickem_only: false, draft_status: 'pending', season_status: 'regular', max_teams: 10 }],
    })],
  ]);
  fake.install(t);

  const { decideJoinRequest, DiscoveryError } = require('../services/discovery.service');
  await assert.rejects(
    decideJoinRequest({ leagueId: 7, ownerId: 100, requestId: 3, approve: true }),
    (error) => error instanceof DiscoveryError && error.statusCode === 403
      && error.message === 'league not found or you are not the commissioner'
  );

  const texts = fake.calls.map((call) => call.text);
  const checks = texts.flatMap((text, i) => (/^SELECT 1 FROM "leagues"/.test(text) ? [i] : []));
  const lock = texts.findIndex((text) => /^UPDATE "leagues" SET "board_version"/.test(text));
  assert.equal(checks.length, 2, 'checked before the lock and again under it');
  assert.ok(checks[0] < lock && lock < checks[1], 'the League lock sits between the two checks');
  assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
  assert.equal(fake.matching(/^COMMIT$/).length, 0);
  assert.equal(fake.matching(/"join_requests"|"teams"/).length, 0, 'no request was read or decided, and no Team written');
  fake.assertClean();
});
