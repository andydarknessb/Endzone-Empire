'use strict';

// ADR 0032 amendment at the commissioner router: a thrown CommissionerError reaches the
// responder the router mounts last. A coded refusal answers { code, message } with its
// extras (leagueId, season) and no `error` key; a codeless one keeps { error }; a plain
// Error answers the one 500 with its request id and is reported once. Route-level.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { logger } = require('../modules/logger');
const commissioner = require('../services/commissioner.service');

const { CommissionerError } = commissioner;

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'refusal-responder-commissioner-routes-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const authed = () => `Bearer ${signToken({ id: 9, username: 'u9' })}`;
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.id = 'req-commissioner';
  next();
});
app.use('/api/commissioner', require('../routes/commissioner.router'));

const REMOVE = '/api/commissioner/league/3/teams/5';

test('a coded commissioner refusal answers { code, message } with its extras and no error key', async (t) => {
  t.mock.method(commissioner, 'removeTeam', async () => {
    throw new CommissionerError(409, 'season result is missing', {
      code: 'PICKEM_SEASON_RESULT_MISSING',
      leagueId: 3,
      season: 2026,
    });
  });
  const res = await request(app).delete(REMOVE).set('Authorization', authed());
  assert.equal(res.status, 409);
  assert.deepEqual(res.body, {
    code: 'PICKEM_SEASON_RESULT_MISSING',
    message: 'season result is missing',
    leagueId: 3,
    season: 2026,
  });
});

test('a codeless commissioner refusal keeps its { error } sentence', async (t) => {
  t.mock.method(commissioner, 'removeTeam', async () => {
    throw new CommissionerError(404, 'team not found in this league');
  });
  const res = await request(app).delete(REMOVE).set('Authorization', authed());
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: 'team not found in this league' });
});

test('a plain commissioner fault answers the responder 500 with its request id, reported once', async (t) => {
  const errorLog = t.mock.method(logger, 'error', () => {});
  t.mock.method(commissioner, 'removeTeam', async () => {
    throw new Error('connection to db.internal refused');
  });
  const res = await request(app).delete(REMOVE).set('Authorization', authed());
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, {
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong. Try again.',
    requestId: 'req-commissioner',
  });
  assert.equal(errorLog.mock.callCount(), 1);
});
