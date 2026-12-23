'use strict';

// ADR 0032 (2026-12-22 amendment) at the scoring router: a thrown error reaches the
// responder the router mounts last. A plain Error answers the one 500 sentence with
// its request id and is reported once. Route-level, over the real router.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { logger } = require('../modules/logger');
const { getErrorStats } = require('../modules/sentry');
const { createFakePool } = require('./helpers/fakePool');
const settleSvc = require('../services/settle.service');
const feedSyncRuns = require('../services/feedSyncRuns.service');
const { QuotaExhaustedError } = require('../modules/tank01Client');

const previousSecret = process.env.JWT_SECRET;
const previousAdmins = process.env.PLATFORM_ADMIN_IDS;
process.env.JWT_SECRET = 'refusal-responder-scoring-routes-test-secret';
process.env.PLATFORM_ADMIN_IDS = '9';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
  if (previousAdmins === undefined) delete process.env.PLATFORM_ADMIN_IDS;
  else process.env.PLATFORM_ADMIN_IDS = previousAdmins;
});

const authed = () => `Bearer ${signToken({ id: 9, username: 'u9' })}`;
const INTERNAL = { code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.id = 'req-scoring';
  next();
});
app.use('/api/scoring', require('../routes/scoring.router'));

test('a scoring route whose module throws a plain Error answers 500 INTERNAL_ERROR with its request id, reported once', async (t) => {
  t.mock.method(logger, 'error', () => {});
  createFakePool([
    [/^SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })],
    [/^SELECT 1 FROM "leagues"/, () => ({ rows: [{ '?column?': 1 }] })],
  ]).install(t);
  t.mock.method(settleSvc, 'unsettledMatchupCount', async () => 0);
  const settleWeek = t.mock.method(settleSvc, 'settleWeek', async () => {
    throw new Error('connection to db.internal refused');
  });
  const before = getErrorStats().errorsSinceBoot;
  const res = await request(app)
    .post('/api/scoring/league/1/advance-week')
    .set('Authorization', authed())
    .send({ week: 3 });
  assert.equal(settleWeek.mock.callCount(), 1, 'the route reached settleWeek once');
  assert.equal(res.status, 500, JSON.stringify(res.body));
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-scoring' });
  assert.equal(getErrorStats().errorsSinceBoot - before, 1);
});

test('a sync route whose module throws a QuotaExhaustedError answers 503 with its code, sentence and request id', async (t) => {
  t.mock.method(logger, 'error', () => {});
  const sentence = 'the Tank01 quota is spent for this period';
  t.mock.method(feedSyncRuns, 'syncWeekStats', async () => {
    throw new QuotaExhaustedError(sentence, { mode: 'hard', used: 10, budget: 10, hardCeiling: 10, priority: 'low' });
  });
  const res = await request(app)
    .post('/api/scoring/sync')
    .set('Authorization', authed())
    .send({ season: 2026, week: 3 });
  assert.equal(res.status, 503, JSON.stringify(res.body));
  assert.deepEqual(res.body, { code: 'TANK01_QUOTA_EXHAUSTED', message: sentence, requestId: 'req-scoring' });
});
