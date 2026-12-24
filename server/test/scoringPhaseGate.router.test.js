/**
 * #194: the scoring router's write routes refuse a fantasy league whose draft
 * has not finished, BEFORE they do any work.
 *
 * The advance-week route is the reason this check exists at the route and not
 * only in the settle service: a pre-draft league must be refused before the route
 * reaches settleWeek, so no scoring transaction is ever opened for it. These
 * tests assert that absence directly rather than inferring it from the status code.
 */
const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { createFakePool, insert, update } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const scoring = require('../services/matchupScoring.service');
const season = require('../services/season.service');
const settle = require('../services/settle.service');
const expectedFinal = require('../services/expectedFinal.service');
const { SEASON_BEFORE_DRAFT_MESSAGE } = require('../services/leaguePhase');
const { PICKEM_ONLY_CODE } = require('../services/leagueType');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'scoring-phase-gate-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const scoringRouter = require('../routes/scoring.router');

const app = express();
app.use(express.json());
app.use('/api/scoring', scoringRouter);

const COMMISSIONER = 7;
const authed = `Bearer ${signToken({ id: COMMISSIONER, username: 'commish' })}`;

const league = (over = {}) => ({
  id: 1,
  pickem_only: false,
  draft_status: 'pending',
  season_status: 'regular',
  current_season: 2026,
  current_week: 1,
  regular_season_weeks: 1,
  ...over,
});

/**
 * The router's own reads: the pick'em type check (router-level middleware),
 * the commissioner probe, and whatever league columns the handler selects.
 */
function routerPool(row, extra = []) {
  return createFakePool([
    ...extra,
    // The Advance gate's Matchup read: no Matchups unless a case routes some (gateMatchups).
    [/^SELECT \* FROM "matchups"/, () => ({ rows: [] })],
    [/^SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: row.pickem_only }] })],
    [/^SELECT 1 FROM "leagues"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/^(?:SELECT .* FROM "leagues"|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*)/, () => ({ rows: [row] })],
  ]);
}

/** Records every call so "it was never reached" is provable, not inferred. */
function spy(t, mod, name, impl = async () => ({})) {
  const calls = [];
  t.mock.method(mod, name, async (...args) => {
    calls.push(args);
    return impl(...args);
  });
  return calls;
}

/* ------------------------------------------------------------------ *
 * POST /league/:id/advance-week                                       *
 * ------------------------------------------------------------------ */

for (const draftStatus of ['pending', 'active']) {
  test(`advance-week: refuses a league whose draft is ${draftStatus} without scoring the week`, async (t) => {
    const fake = routerPool(league({ draft_status: draftStatus })).install(t);
    const scored = spy(t, scoring, 'scoreMatchups');

    const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed);

    assert.equal(res.status, 409);
    assert.equal(res.body.error, SEASON_BEFORE_DRAFT_MESSAGE);
    assert.equal(scored.length, 0, 'no scores were written');
    assert.equal(fake.matching(update('matchups')).length, 0);
    assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0);
    fake.assertClean();
  });
}

test('advance-week: a league whose draft is complete scores and advances as before', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' })).install(t);
  const scored = spy(t, scoring, 'scoreMatchups');
  // The route calls settleWeek (spec #2693), which owns the score, the finalize and the follow-up.
  const finalized = spy(t, settle, 'settleWeek', async () => ({
    scored: 2,
    advance: { advancedTo: 2, seasonStatus: 'regular' },
    followUp: new Promise(() => {}), // never settles: the route must not await it
  }));

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed);

  assert.equal(res.status, 200);
  assert.equal(scored.length, 0, 'the settle pass scores inside its own League write, not a separate scoreMatchups transaction');
  assert.equal(finalized.length, 1);
  assert.equal(res.body.scored, 2);
  fake.assertClean();
});

test('advance-week: with no body week, settleWeek is pinned to the current week read before the lock', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete', current_week: 3 })).install(t);
  const finalized = spy(t, settle, 'settleWeek', async () => ({
    scored: 2,
    advance: { advancedTo: 4, seasonStatus: 'regular' },
    followUp: new Promise(() => {}),
  }));

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed);

  assert.equal(res.status, 200);
  assert.equal(finalized.length, 1);
  assert.equal(finalized[0][0].expectedWeek, 3, 'the replay guard gets the week the League showed, not league id or undefined');
  fake.assertClean();
});

test('advance-week: the phase check runs BEFORE scoring, not after', async (t) => {
  // Ordering is the whole point of the route-level check. If the gate moved
  // below scoreMatchups the status would still be 409 and this would fail.
  const fake = routerPool(league({ draft_status: 'active' })).install(t);
  const scored = spy(t, scoring, 'scoreMatchups');

  await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed);

  assert.equal(scored.length, 0);
  assert.equal(fake.matching(/"player_stats"|"lineup_entries"/).length, 0, 'no scoring read happened either');
  fake.assertClean();
});

/**
 * The week's Matchups the Advance gate reads, one per status: the server's status
 * is stubbed through attachExpectedFinals so each case states it directly.
 */
function gateMatchups(t, statuses) {
  const rows = statuses.map((_, i) => ({ id: i + 1, league_id: 1, season: 2026, week: 1, final: false }));
  t.mock.method(expectedFinal, 'attachExpectedFinals', async (input) => input.map((row, i) => ({ ...row, status: statuses[i] })));
  return [[/^SELECT \* FROM "matchups"/, () => ({ rows })]];
}

const advanced = async () => ({ scored: 2, advance: { advancedTo: 2, seasonStatus: 'regular' }, followUp: new Promise(() => {}) });

test('advance-week: refuses while a game of the week is not final, and settles nothing', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, ['live', 'played'])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1 });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'Week 1 has 1 games not final');
  assert.equal(finalized.length, 0);
  fake.assertClean();
});

test('advance-week: every game played passes the gate and settles with no forced key', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, ['played', 'final'])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1 });

  assert.equal(res.status, 200);
  assert.equal(finalized.length, 1);
  assert.deepEqual(finalized[0][0], { leagueId: 1, expectedWeek: 1 });
  fake.assertClean();
});

test('advance-week: an unknown (null) status counts as not settled', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, ['played', null])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1 });

  assert.equal(res.status, 409);
  assert.equal(finalized.length, 0);
  fake.assertClean();
});

test('advance-week: a forced advance settles past the unfinished games and says how many', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, ['live', 'played'])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1, force: true });

  assert.equal(res.status, 200);
  assert.equal(finalized.length, 1);
  assert.deepEqual(finalized[0][0], { leagueId: 1, expectedWeek: 1, forced: { notFinal: 1 } });
  fake.assertClean();
});

test('advance-week: force on a week already final is ignored, so no forced key', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, ['played'])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1, force: true });

  assert.equal(res.status, 200);
  assert.deepEqual(finalized[0][0], { leagueId: 1, expectedWeek: 1 });
  fake.assertClean();
});

test('advance-week: force must be a boolean', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, ['live'])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1, force: 'true' });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, 'force must be a boolean');
  assert.equal(finalized.length, 0);
  fake.assertClean();
});

test('advance-week: a replayed week whose rows are already final passes the gate and answers in settleWeek', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete', current_week: 2 }), gateMatchups(t, ['final', 'final'])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1 });

  assert.equal(res.status, 200);
  assert.deepEqual(finalized[0][0], { leagueId: 1, expectedWeek: 1 });
  fake.assertClean();
});

test('advance-week: a week with no Matchups passes the gate to settleWeek', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), gateMatchups(t, [])).install(t);
  const finalized = spy(t, settle, 'settleWeek', advanced);

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1 });

  assert.equal(res.status, 200);
  assert.equal(finalized.length, 1);
  fake.assertClean();
});

test('advance-week: a forced advance of a week that has not kicked off is refused 409 and settles nothing (#3622)', async (t) => {
  // The real settleWeek runs here (not spied): its kickoff gate is what refuses the force.
  const fake = routerPool(league({ draft_status: 'complete' }), [
    ...gateMatchups(t, ['scheduled']),
    [/^SELECT MIN\("kickoff_at"\) > now\(\) AS "ahead", MAX\("kickoff_at"\) > now\(\) AS "open" FROM "nfl_games"/, () => ({ rows: [{ ahead: true, open: true }] })],
  ]).install(t);
  const scored = spy(t, scoring, 'scoreMatchupsInTransaction');

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1, force: true });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'Week 1 has not kicked off yet. Advance it after its games are played.');
  assert.equal(scored.length, 0, 'the settle pass never ran');
  assert.equal(fake.matching(update('matchups')).length, 0);
  assert.equal(fake.matching(insert('transactions')).length, 0);
  fake.assertClean();
});

/* ------------------------------------------------------------------ *
 * POST /league/:id/schedule                                           *
 * ------------------------------------------------------------------ */

test('schedule: refuses a pre-draft league and inserts no matchups', async (t) => {
  const fake = routerPool(league({ draft_status: 'pending' }), [
    [/FROM "teams"/, () => ({ rows: [{ id: 11 }, { id: 12 }] })],
    [/FROM "matchups"/, () => ({ rows: [] })],
    [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);

  const res = await request(app).post('/api/scoring/league/1/schedule').set('Authorization', authed);

  assert.equal(res.status, 409);
  assert.equal(res.body.error, SEASON_BEFORE_DRAFT_MESSAGE);
  assert.equal(fake.matching(insert('matchups')).length, 0);
  fake.assertClean();
});

/* ------------------------------------------------------------------ *
 * POST /league/:id/matchups (the legacy per-week pairings route)      *
 * ------------------------------------------------------------------ */

test('matchups: the legacy per-week route refuses a pre-draft league and inserts nothing', async (t) => {
  const fake = routerPool(league({ draft_status: 'pending' }), [
    [/^SELECT 1 FROM "matchups"/, () => ({ rows: [] })],
    [/FROM "teams"/, () => ({ rows: [{ id: 11 }, { id: 12 }] })],
    [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);

  const res = await request(app)
    .post('/api/scoring/league/1/matchups')
    .set('Authorization', authed)
    .send({ season: 2026, week: 1 });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, SEASON_BEFORE_DRAFT_MESSAGE);
  assert.equal(fake.matching(insert('matchups')).length, 0, 'no matchup was inserted');
  fake.assertClean();
});

test('matchups: a complete draft still generates the week exactly as before', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' }), [
    [/^SELECT 1 FROM "matchups"/, () => ({ rows: [] })],
    [/FROM "teams"/, () => ({ rows: [{ id: 11 }, { id: 12 }] })],
    [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);

  const res = await request(app)
    .post('/api/scoring/league/1/matchups')
    .set('Authorization', authed)
    .send({ season: 2026, week: 1 });

  assert.equal(res.status, 201);
  assert.equal(res.body.created, 1);
  assert.equal(fake.matching(insert('matchups')).length, 1);
  fake.assertClean();
});

for (const [label, body] of [
  ['a week past the regular season', { season: 2026, week: 15 }],
  ['another season', { season: 2025, week: 1 }],
]) {
  test(`matchups (#2750): ${label} answers 409 and inserts nothing`, async (t) => {
    const fake = routerPool(league({ draft_status: 'complete', regular_season_weeks: 14 }), [
      [/^SELECT 1 FROM "matchups"/, () => ({ rows: [] })],
      [/FROM "teams"/, () => ({ rows: [{ id: 11 }, { id: 12 }] })],
      [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
    ]).install(t);

    const res = await request(app)
      .post('/api/scoring/league/1/matchups')
      .set('Authorization', authed)
      .send(body);

    assert.equal(res.status, 409);
    assert.equal(fake.matching(insert('matchups')).length, 0, 'no matchup was inserted');
    fake.assertClean();
  });
}

/* ------------------------------------------------------------------ *
 * Pick'em-only leagues: refused UPSTREAM, not by this gate            *
 * ------------------------------------------------------------------ */

for (const route of ['advance-week', 'schedule', 'matchups']) {
  test(`${route}: a pickem-only league is still refused by requireFantasyLeague, unchanged`, async (t) => {
    // The protection is the router-level middleware, which runs before any
    // handler and therefore before the phase gate. Asserted so it stays true:
    // deriveLeaguePhase reports a pickem-only league in-season, so the phase
    // gate would wave it through if this middleware ever stopped firing.
    //
    // #274: the seam here is the COLLABORATOR, and only the collaborator.
    // scoring.router.js issues no INSERT, UPDATE or DELETE of its own - every
    // write on all three routes happens inside scoring.scoreMatchups,
    // scoring.generateMatchups, season.generateRegularSeason or
    // settle.settleWeek. Since all four are stubbed below, no code
    // path downstream of them can dispatch SQL at all, which means a
    // fake.matching(insert('matchups')) count here would be pinned at 0 in the
    // correct build AND in a mutated one. That is the unfalsifiable assertion
    // this ticket exists to remove, so it is deliberately not written.
    const fake = routerPool(league({ pickem_only: true, draft_status: 'pending' })).install(t);
    const scored = spy(t, scoring, 'scoreMatchups');
    const finalized = spy(t, settle, 'settleWeek');
    const scheduled = spy(t, season, 'generateRegularSeason');
    const generated = spy(t, scoring, 'generateMatchups');

    const res = await request(app)
      .post(`/api/scoring/league/1/${route}`)
      .set('Authorization', authed)
      .send({ season: 2026, week: 1 });

    assert.equal(res.status, 409);
    assert.equal(res.body.code, PICKEM_ONLY_CODE);
    assert.notEqual(res.body.error, SEASON_BEFORE_DRAFT_MESSAGE);
    // All four write-performing collaborators, counted. Between them they
    // cover every mutation the three routes can reach.
    assert.equal(scored.length, 0, 'no scores were written');
    assert.equal(finalized.length, 0, 'the week was never finalized');
    assert.equal(scheduled.length, 0, 'no season was scheduled');
    assert.equal(generated.length, 0, 'no week was generated');
    fake.assertClean();
  });
}

test('advance-week: a body week that is not a positive integer is refused 400 before any read', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' })).install(t);
  const scored = spy(t, scoring, 'scoreMatchups');
  for (const week of ['x', 1.5, 0, -2, null]) {
    const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week });
    assert.equal(res.status, 400, `week ${JSON.stringify(week)}`);
  }
  assert.equal(scored.length, 0);
  fake.assertClean();
});

test('advance-week: a body week that only coerces to a positive integer is refused 400 before any read (#2297)', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete' })).install(t);
  const scored = spy(t, scoring, 'scoreMatchups');
  for (const week of [true, '3', '0x3', ' 3 ', [3], 2.5, 0, -1]) {
    const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week });
    assert.equal(res.status, 400, `week ${JSON.stringify(week)}`);
    assert.equal(res.body.error, 'week must be a positive integer', `week ${JSON.stringify(week)}`);
  }
  assert.equal(scored.length, 0);
  fake.assertClean();
});

test('advance-week: a body week that is no longer the current week is refused 409 without scoring', async (t) => {
  const fake = routerPool(league({ draft_status: 'complete', current_week: 2 })).install(t);
  const scored = spy(t, scoring, 'scoreMatchups');

  const res = await request(app).post('/api/scoring/league/1/advance-week').set('Authorization', authed).send({ week: 1 });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'week 1 was already advanced');
  assert.equal(scored.length, 0);
  fake.assertClean();
});
