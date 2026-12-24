'use strict';

// ADR 0032 (2026-12-22 amendment): the last error middleware is the one writer of
// a failure answer. A refusal answers its status and is neither logged nor
// reported; a fault is logged once, reported once and answered.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { handleUnhandledError } = require('../modules/errorHandler');
const { logger } = require('../modules/logger');
const { getErrorStats } = require('../modules/sentry');
const { LeagueBusyError } = require('../modules/leagueWrite');

const INTERNAL = { code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.' };

function failure(message, props = {}) {
  return Object.assign(new Error(message), props);
}

function answer(t, err, req = { id: 'req-1', method: 'POST', originalUrl: '/api/x?y=1' }) {
  const errorLog = t.mock.method(logger, 'error', () => {});
  const warnLog = t.mock.method(logger, 'warn', () => {});
  const before = getErrorStats().errorsSinceBoot;
  const res = {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  handleUnhandledError(err, req, res, () => {
    throw new Error('the responder must answer, not pass the error on');
  });
  return {
    res,
    logged: errorLog.mock.calls.length,
    logCall: errorLog.mock.calls[0],
    warned: warnLog.mock.calls.length,
    warnCall: warnLog.mock.calls[0],
    reported: getErrorStats().errorsSinceBoot - before,
  };
}

test('a codeless refusal answers its status with { error }, logs nothing and reports nothing', (t) => {
  const { res, logged, reported } = answer(t, failure('League name is taken', { statusCode: 409 }));
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { error: 'League name is taken' });
  assert.equal(logged, 0);
  assert.equal(reported, 0);
});

test('a coded refusal answers { code, message } plus its extras, with no requestId', (t) => {
  const { res, logged, reported } = answer(
    t,
    failure('Roster is full', { statusCode: 409, code: 'ROSTER_FULL', extras: { leagueId: 7 } })
  );
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { code: 'ROSTER_FULL', message: 'Roster is full', leagueId: 7 });
  assert.equal(logged, 0);
  assert.equal(reported, 0);
});

test('a LeagueBusyError answers 503 { code, message } and reports nothing', (t) => {
  const { res, logged, reported } = answer(t, new LeagueBusyError());
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, {
    code: 'LEAGUE_BUSY',
    message: 'This League is busy. Try again in a moment.',
  });
  assert.equal(logged, 0);
  assert.equal(reported, 0);
});

test('a plain Error is a fault: 500 INTERNAL_ERROR with the one sentence and requestId, logged once with method and path, reported once', (t) => {
  const { res, logged, logCall, reported } = answer(t, new Error('connection to db.internal refused'));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-1' });
  assert.equal(logged, 1);
  assert.equal(logCall.arguments[0].method, 'POST');
  assert.equal(logCall.arguments[0].path, '/api/x');
  assert.equal(reported, 1);
});

test('a 500 with its own code and message answers INTERNAL_ERROR and the one sentence, one log and one report', (t) => {
  const { res, logged, reported } = answer(
    t,
    failure('row 12 violates check constraint', { statusCode: 500, code: 'PAYROLL_SYNC_FAILED' })
  );
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-1' });
  assert.equal(logged, 1);
  assert.equal(reported, 1);
});

test('a fault with a Node errno and no status answers INTERNAL_ERROR, never the raw code', (t) => {
  const { res, logged, reported } = answer(t, failure('connect ECONNREFUSED 10.0.0.4:5432', { code: 'ECONNREFUSED' }));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-1' });
  assert.equal(logged, 1);
  assert.equal(reported, 1);
});

test('a fault with a SQLSTATE answers INTERNAL_ERROR, never the raw code', (t) => {
  const { res, logged, reported } = answer(t, failure('terminating connection due to administrator command', { code: '57P01' }));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-1' });
  assert.equal(logged, 1);
  assert.equal(reported, 1);
});

test('a 23505 unique violation is a fault: INTERNAL_ERROR, one log and one report', (t) => {
  const { res, logged, reported } = answer(t, failure('duplicate key value violates unique constraint', { code: '23505' }));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-1' });
  assert.equal(logged, 1);
  assert.equal(reported, 1);
});

// A caller-caused value is a 400, not a fault: no error log and no Sentry report.
for (const code of ['22003', '22P02']) {
  test(`a ${code} answers 400 INVALID_INPUT, warns once with the request id, logs no error and reports nothing`, (t) => {
    const { res, logged, reported, warned, warnCall } = answer(t, failure('invalid input value', { code }));
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { code: 'INVALID_INPUT', message: 'Invalid input', requestId: 'req-1' });
    assert.equal(logged, 0);
    assert.equal(reported, 0);
    assert.equal(warned, 1);
    assert.equal(warnCall.arguments[0].requestId, 'req-1');
  });
}

test('a 22003 after headers are sent warns once across both passes, logs and reports nothing, answers nothing', (t) => {
  const errorLog = t.mock.method(logger, 'error', () => {});
  const warnLog = t.mock.method(logger, 'warn', () => {});
  const before = getErrorStats().errorsSinceBoot;
  const err = failure('invalid input value', { code: '22003' });
  const req = { id: 'req-bad-after', method: 'GET', originalUrl: '/api/stream' };
  const res = {
    statusCode: null,
    body: null,
    headersSent: true,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  const passed = [];
  const next = (e) => passed.push(e);
  handleUnhandledError(err, req, res, next);
  handleUnhandledError(err, req, res, next);
  assert.deepEqual(passed, [err, err]);
  assert.equal(res.statusCode, null, 'headers are sent, so nothing is answered');
  assert.equal(errorLog.mock.calls.length, 0);
  assert.equal(warnLog.mock.calls.length, 1);
  assert.equal(getErrorStats().errorsSinceBoot - before, 0);
});

test('a 502 fault keeps its status, code and sentence, with one report', (t) => {
  const { res, reported } = answer(
    t,
    failure('Upstream feed is slow', { statusCode: 502, code: 'UPSTREAM_TIMEOUT' })
  );
  assert.equal(res.statusCode, 502);
  assert.deepEqual(res.body, {
    code: 'UPSTREAM_TIMEOUT',
    message: 'Upstream feed is slow',
    requestId: 'req-1',
  });
  assert.equal(reported, 1);
});

test('the log line for a fault on the presenter board path does not contain the share token', (t) => {
  const { logged, logCall } = answer(t, new Error('boom'), {
    id: 'req-2',
    method: 'GET',
    originalUrl: '/api/draft/board/SECRET-TOKEN-123/state?x=1',
  });
  assert.equal(logged, 1);
  const line = JSON.stringify(logCall.arguments);
  assert.equal(line.includes('SECRET-TOKEN-123'), false);
  assert.ok(line.includes('/api/draft/board/:token/state'));
});

test('a router that requires the responder first and mounts it last answers async throws without hanging', { timeout: 10000 }, async (t) => {
  t.mock.method(logger, 'error', () => {});
  const router = express.Router();
  router.get('/refuse', async () => {
    throw failure('taken', { statusCode: 409 });
  });
  router.get('/fault', async () => {
    throw new Error('boom');
  });
  router.use(handleUnhandledError);
  const app = express();
  app.use((req, _res, next) => {
    req.id = 'req-router';
    next();
  });
  app.use('/api/t', router);

  const refused = await request(app).get('/api/t/refuse');
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body, { error: 'taken' });

  const faulted = await request(app).get('/api/t/fault');
  assert.equal(faulted.status, 500);
  assert.deepEqual(faulted.body, { ...INTERNAL, requestId: 'req-router' });
});

// A router that has answered mounts the responder last and calls next(err): the same
// fault reaches the responder twice, and it must be logged and reported once.
test('a fault after headers are sent is logged and reported once, and a second pass repeats neither', (t) => {
  const errorLog = t.mock.method(logger, 'error', () => {});
  const before = getErrorStats().errorsSinceBoot;
  const err = new Error('stream broke');
  const req = { id: 'req-twice', method: 'GET', originalUrl: '/api/stream' };
  const res = {
    statusCode: null,
    body: null,
    headersSent: true,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  const passed = [];
  const next = (e) => passed.push(e);
  handleUnhandledError(err, req, res, next);
  handleUnhandledError(err, req, res, next);
  assert.deepEqual(passed, [err, err]);
  assert.equal(res.statusCode, null, 'headers are sent, so nothing is answered');
  assert.equal(errorLog.mock.calls.length, 1);
  assert.equal(getErrorStats().errorsSinceBoot - before, 1);
});
