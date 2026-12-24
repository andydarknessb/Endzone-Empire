'use strict';

// ADR 0032 (2026-12-22 amendment) at the draft router: a thrown error reaches the
// error responder the router mounts last. A refusal answers its own envelope; a
// fault answers the one 500 sentence with its request id. A SQLSTATE 23503 keeps
// its 400 sentence on the two routes that map it. Route-level, over the real router.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { logger } = require('../modules/logger');
const { createFakePool, select, insert, remove } = require('./helpers/fakePool');
const { DraftError } = require('../services/draftError');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'draft-refusal-responder-routes-test-secret';
require('node:test').after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const authed = () => `Bearer ${signToken({ id: 9, username: 'u9' })}`;
const INTERNAL = { code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.id = 'req-draft';
  next();
});
app.use('/api/draft', require('../routes/draft.router'));

const pickemGate = [/SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })];

// The queue replace runs in one transaction: DELETE the slate, then INSERT the
// new one. A refusal or fault must leave it uncommitted and rolled back once.
function queueWrite(insertError) {
  return createFakePool([
    pickemGate,
    [select('teams'), () => ({ rows: [{ id: 11 }] })],
    [remove('draft_queue'), () => ({ rows: [], rowCount: 0 })],
    [insert('draft_queue'), () => {
      throw insertError;
    }],
  ]);
}

const putQueue = () => request(app)
  .put('/api/draft/queue')
  .set('Authorization', authed())
  .send({ leagueId: 3, playerIds: [100] });

test('PUT queue: an unknown player (SQLSTATE 23503) still answers its 400 sentence', async (t) => {
  const fake = queueWrite(Object.assign(new Error('insert or update violates foreign key constraint'), { code: '23503' })).install(t);
  const res = await putQueue();
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.deepEqual(res.body, { error: 'unknown player in queue' });
  assert.equal(fake.matching(/^COMMIT$/).length, 0, 'the queue replace did not commit');
  assert.equal(fake.matching(/^ROLLBACK$/).length, 1, 'the transaction rolled back once');
  fake.assertClean();
});

test('PUT queue: a plain fault answers the responder 500 with its request id, not the route sentence', async (t) => {
  t.mock.method(logger, 'error', () => {});
  const fake = queueWrite(new Error('connection to db.internal refused')).install(t);
  const res = await putQueue();
  assert.equal(res.status, 500, JSON.stringify(res.body));
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-draft' });
  assert.equal(fake.matching(/^COMMIT$/).length, 0, 'the queue replace did not commit');
  assert.equal(fake.matching(/^ROLLBACK$/).length, 1, 'the transaction rolled back once');
  fake.assertClean();
});

test('GET mine: a DraftError 500 with a code answers INTERNAL_ERROR and the one sentence; its code and message stay out of the body', async (t) => {
  t.mock.method(logger, 'error', () => {});
  const internal = 'roster gate cannot read the freeze state; refusing';
  createFakePool([
    [/^SELECT "id", "name", "draft_status"/, () => {
      throw new DraftError(500, internal, 'ROSTER_GATE_INDETERMINATE');
    }],
  ]).install(t);
  const res = await request(app).get('/api/draft/mine').set('Authorization', authed());
  assert.equal(res.status, 500, JSON.stringify(res.body));
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-draft' });
  assert.equal(JSON.stringify(res.body).includes(internal), false);
  assert.equal(JSON.stringify(res.body).includes('ROSTER_GATE_INDETERMINATE'), false);
});

test('POST correct-pick: a league id that is not a positive integer answers { code, message } with no error key', async (t) => {
  const fake = createFakePool([pickemGate]).install(t);
  const res = await request(app)
    .post('/api/draft/league/0/correct-pick')
    .set('Authorization', authed())
    .send({ pickNumber: 3, reason: 'wrong team entered, correcting now' });
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.deepEqual(res.body, { code: 'INVALID_REQUEST', message: 'league id must be a positive integer' });
  fake.assertClean();
});

test('POST correct-pick: an invalid pickNumber answers { code, message } with no error key', async (t) => {
  createFakePool([pickemGate]).install(t);
  const res = await request(app)
    .post('/api/draft/league/3/correct-pick')
    .set('Authorization', authed())
    .send({ pickNumber: 'x', reason: 'wrong team entered, correcting now' });
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.deepEqual(res.body, { code: 'INVALID_REQUEST', message: 'pickNumber must be an integer' });
});
