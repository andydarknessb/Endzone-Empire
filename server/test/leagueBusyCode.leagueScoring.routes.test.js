'use strict';

/**
 * #3439: a refused League write (LeagueBusyError, 503, LEAGUE_BUSY) answers
 * { code, message } through the league and scoring routers, the coded-refusal
 * envelope ADR 0032 names (waivers.router.js is the model). The lock wait is
 * real: the client throws 55P03 on the League row's lock, so leagueWrite raises
 * LeagueBusyError itself and nothing here stubs the write.
 */
const { after, test } = require('node:test');
const assert = require('node:assert/strict');

const previousSecret = process.env.JWT_SECRET;
const previousLockTimeout = process.env.LEAGUE_LOCK_TIMEOUT_MS;
process.env.JWT_SECRET = 'league-busy-code-test-secret';
process.env.LEAGUE_LOCK_TIMEOUT_MS = '3000';
after(() => {
  restoreEnv('JWT_SECRET', previousSecret);
  restoreEnv('LEAGUE_LOCK_TIMEOUT_MS', previousLockTimeout);
});

const express = require('express');
const request = require('supertest');
const { createFakePool } = require('./helpers/fakePool');
const { signToken } = require('../modules/auth');
const leagueRouter = require('../routes/league.router');
const scoringRouter = require('../routes/scoring.router');

const app = express();
app.use(express.json());
app.use('/api/league', leagueRouter);
app.use('/api/scoring', scoringRouter);

const COMMISSIONER = 7;
const authed = `Bearer ${signToken({ id: COMMISSIONER, username: 'commish' })}`;
// A freshly signed token: a test that mocks the clock signs after the mock (correctionWindowGate.router.test.js:56-59).
const authedNow = () => `Bearer ${signToken({ id: COMMISSIONER, username: 'commish' })}`;

const BUSY = { code: 'LEAGUE_BUSY', message: 'This League is busy. Try again in a moment.' };

function restoreEnv(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

// The reads each route makes before it reaches the League lock.
const COMMISSIONER_CHECK = [/^SELECT 1 FROM "leagues" WHERE "id" = \$1 AND /, () => ({ rows: [{ '?column?': 1 }] })];
const PICKEM_PROBE = [/^SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })];
const OWNER_READ = [/^SELECT "owner_id" FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [{ owner_id: COMMISSIONER }] })];

// The League row's lock times out: SET LOCAL lock_timeout, then the UPDATE fails with SQLSTATE 55P03.
const LOCK_TIMES_OUT = [
  [/^SET LOCAL lock_timeout = /, () => ({ rows: [] }), 'client'],
  [
    /^UPDATE "leagues" SET "board_version"/,
    () => {
      throw Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
    },
    'client',
  ],
];

function busyPool(preLock) {
  return createFakePool([...preLock, ...LOCK_TIMES_OUT]);
}

function assertBusy(res, fake) {
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, BUSY);
  fake.assertClean();
}

test('POST /api/league/join answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([
    [/^SELECT "id" FROM "leagues" WHERE "invite_code" = \$1/, () => ({ rows: [{ id: 1 }] })],
  ]).install(t);
  const res = await request(app)
    .post('/api/league/join')
    .set('Authorization', authed)
    .send({ inviteCode: 'e402e816', teamName: 'X' });
  assertBusy(res, fake);
});

test('POST /api/league/1/join-public answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([]).install(t);
  const res = await request(app)
    .post('/api/league/1/join-public')
    .set('Authorization', authed)
    .send({ teamName: 'X' });
  assertBusy(res, fake);
});

test('POST /api/league/1/join-requests/3/decide answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([COMMISSIONER_CHECK]).install(t);
  const res = await request(app)
    .post('/api/league/1/join-requests/3/decide')
    .set('Authorization', authed)
    .send({ approve: true });
  assertBusy(res, fake);
});

test('POST /api/league/1/co-commissioners answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([OWNER_READ]).install(t);
  const res = await request(app)
    .post('/api/league/1/co-commissioners')
    .set('Authorization', authed)
    .send({ teamId: 11 });
  assertBusy(res, fake);
});

test('DELETE /api/league/1/co-commissioners/12 answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([OWNER_READ]).install(t);
  const res = await request(app)
    .delete('/api/league/1/co-commissioners/12')
    .set('Authorization', authed);
  assertBusy(res, fake);
});

test('POST /api/scoring/league/1/matchups answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([PICKEM_PROBE, COMMISSIONER_CHECK]).install(t);
  const res = await request(app)
    .post('/api/scoring/league/1/matchups')
    .set('Authorization', authed)
    .send({ season: 2026, week: 5 });
  assertBusy(res, fake);
});

test('POST /api/scoring/league/1/score answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([PICKEM_PROBE, COMMISSIONER_CHECK]).install(t);
  const res = await request(app)
    .post('/api/scoring/league/1/score')
    .set('Authorization', authed)
    .send({ season: 2026, week: 5 });
  assertBusy(res, fake);
});

test('POST /api/scoring/league/1/schedule answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([PICKEM_PROBE, COMMISSIONER_CHECK]).install(t);
  const res = await request(app)
    .post('/api/scoring/league/1/schedule')
    .set('Authorization', authed);
  assertBusy(res, fake);
});

test('POST /api/scoring/league/1/advance-week answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  const fake = busyPool([
    PICKEM_PROBE,
    COMMISSIONER_CHECK,
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1$/, () => ({ rows: [{ id: 1, current_season: 2026, current_week: 5 }] })],
    [/^SELECT \* FROM "matchups"/, () => ({ rows: [] })],
  ]).install(t);
  const res = await request(app)
    .post('/api/scoring/league/1/advance-week')
    .set('Authorization', authed)
    .send({ week: 5 });
  assertBusy(res, fake);
});

test('POST /api/scoring/league/1/correct-week answers a busy League 503 with code LEAGUE_BUSY', async (t) => {
  // Inside the correction window (2026-10-06 is a Tuesday), with current_week 9 making week 8 the correctable week.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-06T12:00:00.000Z') });
  const fake = busyPool([
    PICKEM_PROBE,
    [
      /^SELECT "current_season", "current_week"/,
      () => ({ rows: [{ current_season: 2026, current_week: 9, is_commissioner: true }] }),
    ],
  ]).install(t);
  const res = await request(app)
    .post('/api/scoring/league/1/correct-week')
    .set('Authorization', authedNow())
    .send({ season: 2026, week: 8 });
  assertBusy(res, fake);
});
