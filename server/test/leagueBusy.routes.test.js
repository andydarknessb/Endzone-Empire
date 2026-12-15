'use strict';

const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { createFakePool, select } = require('./helpers/fakePool');
const { createSocketHarness } = require('./helpers/socketHarness');

/**
 * A refused League write (#3437). A League-row wait past LEAGUE_LOCK_TIMEOUT_MS
 * is LeagueBusyError (503, LEAGUE_BUSY) out of the real leagueWrite. The settings
 * save, the draft room's REST routes, the offline-picks body and the draft
 * socket's acks each answer it with the sentence; a lock failure that is not a
 * busy wait keeps its route's own generic 500, and a non-commissioner keeps the
 * refusal it already had.
 */

const previousSecret = process.env.JWT_SECRET;
const previousLockTimeout = process.env.LEAGUE_LOCK_TIMEOUT_MS;
process.env.JWT_SECRET = 'league-busy-routes-test-secret';
process.env.LEAGUE_LOCK_TIMEOUT_MS = '3000';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
  if (previousLockTimeout === undefined) delete process.env.LEAGUE_LOCK_TIMEOUT_MS;
  else process.env.LEAGUE_LOCK_TIMEOUT_MS = previousLockTimeout;
});

const SENTENCE = 'This League is busy. Try again in a moment.';
const LEAGUE_ID = 5;
const COMMISSIONER = 7;
const authed = (id) => `Bearer ${signToken({ id, username: `u${id}` })}`;
const busy = () => Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });

// The League-row lock statement (leagueWrite.js) raises `error`. SET LOCAL
// lock_timeout is the bound's own statement, answered on the checked-out client.
function lockFailing(error) {
  return [
    [/^SET LOCAL lock_timeout = /, () => ({ rows: [] }), 'client'],
    [/^UPDATE "leagues" SET "board_version"/, () => { throw error; }, 'client'],
  ];
}

const settingsApp = express();
settingsApp.use(express.json());
settingsApp.use('/api/league', require('../routes/league.router'));

const draftApp = express();
draftApp.use(express.json());
draftApp.use('/api/draft', require('../routes/draft.router'));

// The settings save's commissioner check runs before the lock, on the transaction client.
function settingsPool(t, lockError) {
  return createFakePool([
    [/^SELECT 1 FROM "leagues" WHERE "id" = \$1 AND/, (text, params) => ({
      rows: params[1] === COMMISSIONER ? [{ '?column?': 1 }] : [],
    })],
    ...lockFailing(lockError),
  ]).install(t);
}

test('PUT /api/league/:id: a refused League write answers 503 with the sentence and LEAGUE_BUSY', async (t) => {
  const fake = settingsPool(t, busy());
  const res = await request(settingsApp).put(`/api/league/${LEAGUE_ID}`).set('Authorization', authed(COMMISSIONER)).send({ maxTeams: 12 });
  assert.equal(res.status, 503, JSON.stringify(res.body));
  assert.deepEqual(res.body, { error: SENTENCE, code: 'LEAGUE_BUSY' });
  fake.assertClean();
});

test('PUT /api/league/:id: a plain lock error keeps the settings route generic 500', async (t) => {
  const fake = settingsPool(t, new Error('connection reset'));
  const res = await request(settingsApp).put(`/api/league/${LEAGUE_ID}`).set('Authorization', authed(COMMISSIONER)).send({ maxTeams: 12 });
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: 'failed to update league' });
  fake.assertClean();
});

test('PUT /api/league/:id: a serialization failure keeps the settings route generic 500', async (t) => {
  const fake = settingsPool(t, Object.assign(new Error('could not serialize access'), { code: '40001' }));
  const res = await request(settingsApp).put(`/api/league/${LEAGUE_ID}`).set('Authorization', authed(COMMISSIONER)).send({ maxTeams: 12 });
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: 'failed to update league' });
  fake.assertClean();
});

test('PUT /api/league/:id: a non-commissioner still gets the settings refusal, never the busy sentence', async (t) => {
  const fake = settingsPool(t, busy());
  const res = await request(settingsApp).put(`/api/league/${LEAGUE_ID}`).set('Authorization', authed(42)).send({ maxTeams: 12 });
  assert.equal(res.status, 403);
  assert.deepEqual(res.body, { error: 'league not found or you are not the commissioner' });
  fake.assertClean();
});

// The draft room's clock route: the lock is the first statement the Draft act
// reaches after the pick'em gate, so a lock failure is the whole write.
function clockPool(t, lockError) {
  return createFakePool([
    [/SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })],
    ...lockFailing(lockError),
  ]).install(t);
}

test('POST /api/draft/league/:id/clock: a refused League write answers 503 with the sentence', async (t) => {
  const fake = clockPool(t, busy());
  const res = await request(draftApp)
    .post(`/api/draft/league/${LEAGUE_ID}/clock`)
    .set('Authorization', authed(9))
    .send({ pickTimeSeconds: 90 });
  assert.equal(res.status, 503, JSON.stringify(res.body));
  assert.deepEqual(res.body, { error: SENTENCE });
  fake.assertClean();
});

test('POST /api/draft/league/:id/clock: a plain lock error keeps the route generic 500', async (t) => {
  const fake = clockPool(t, new Error('connection reset'));
  const res = await request(draftApp)
    .post(`/api/draft/league/${LEAGUE_ID}/clock`)
    .set('Authorization', authed(9))
    .send({ pickTimeSeconds: 90 });
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: 'failed to set the pick clock' });
  fake.assertClean();
});

// A manager's Pick and a commissioner's offline Pick both reach commitPick's
// League lock first; the lock is the only statement that matters here.
function pickWorld(t, { lockError, draftType }) {
  const league = {
    id: LEAGUE_ID, draft_status: 'active', draft_paused: false, draft_type: draftType,
    draft_rotation: 'snake', draft_order_overrides: null, pickem_only: false,
    roster_limit: 4, ir_slots: 1, draft_rounds: 3, position_caps: {}, current_pick: 0,
    pick_time_seconds: 60, autodraft_delay_seconds: 10, waiver_period_hours: 24,
  };
  const teams = [
    { id: 11, name: 'Team Eleven', owner_id: 42, draft_position: 1, autodraft: false, locked: false },
    { id: 12, name: 'Team Twelve', owner_id: 43, draft_position: 2, autodraft: false, locked: false },
  ];
  return createFakePool([
    [/SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })],
    [/^SELECT "draft_status", "draft_type"/, () => ({
      rows: [{ draft_status: 'active', draft_type: draftType, is_commissioner: true }],
    })],
    [/^SELECT "id", "name" FROM "teams"/, () => ({ rows: [{ id: 11, name: 'Team Eleven' }] })],
    [/^SELECT 1 FROM "leagues"/, () => ({ rows: [] })],
    ...lockFailing(lockError),
    [select('leagues'), () => ({ rows: [{ ...league }] })],
    [select('teams'), () => ({ rows: teams.map((row) => ({ ...row })) })],
    [select('players'), (text, params) => ({ rows: [{ id: params[0], name: 'Pick Me', position: 'RB', nfl_team: 'KC' }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 0 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "lineup_entries"/, () => ({ rows: [{ n: 0 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "draft_picks"/, () => ({ rows: [{ n: 1 }] })],
    [/^SELECT "pick_number" FROM "draft_picks"/, () => ({ rows: [] })],
  ]).install(t);
}

const harness = createSocketHarness({ secret: 'league-busy-routes-socket-secret' });

test('draft:pick: a refused League write acks the sentence, not "pick failed"', async (t) => {
  pickWorld(t, { lockError: busy(), draftType: 'snake' });
  const picker = await harness.connectAs({ userId: 42, username: 'picker' }, t);
  const ack = await harness.emit(picker, 'draft:pick', { leagueId: LEAGUE_ID, playerId: 500 });
  assert.deepEqual(ack, { error: SENTENCE });
});

test('POST offline-picks: a refused first Pick answers 200 with the sentence and nothing applied', async (t) => {
  const fake = pickWorld(t, { lockError: busy(), draftType: 'offline' });
  const res = await request(draftApp)
    .post(`/api/draft/league/${LEAGUE_ID}/offline-picks`)
    .set('Authorization', authed(9))
    .send({ playerIds: [500, 501] });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, { applied: 0, error: SENTENCE, failedAtIndex: 0 });
  fake.assertClean();
});
