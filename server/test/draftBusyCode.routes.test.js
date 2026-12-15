'use strict';

const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { createFakePool } = require('./helpers/fakePool');

/**
 * A refused League write on the seven draft REST catches that can receive it
 * (#3440). The League-row lock wait past LEAGUE_LOCK_TIMEOUT_MS is LeagueBusyError
 * (503, LEAGUE_BUSY) out of the real leagueWrite; each route answers the code
 * under `code` and the sentence under `message`, and `error` is absent (ADR 0032).
 */

const previousSecret = process.env.JWT_SECRET;
const previousLockTimeout = process.env.LEAGUE_LOCK_TIMEOUT_MS;
process.env.JWT_SECRET = 'draft-busy-code-routes-test-secret';
process.env.LEAGUE_LOCK_TIMEOUT_MS = '3000';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
  if (previousLockTimeout === undefined) delete process.env.LEAGUE_LOCK_TIMEOUT_MS;
  else process.env.LEAGUE_LOCK_TIMEOUT_MS = previousLockTimeout;
});

const LEAGUE_ID = 5;
const SENTENCE = 'This League is busy. Try again in a moment.';
const bearer = (id) => `Bearer ${signToken({ id, username: `u${id}` })}`;
const busy = () => Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });

const app = express();
app.use(express.json());
app.use('/api/draft', require('../routes/draft.router'));

// The requireFantasyLeague probe, then the League-row lock (leagueWrite.js), which raises 55P03.
function busyPool(t) {
  return createFakePool([
    [/SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })],
    [/^SET LOCAL lock_timeout = /, () => ({ rows: [] }), 'client'],
    [/^UPDATE "leagues" SET "board_version"/, () => { throw busy(); }, 'client'],
  ]).install(t);
}

const ROUTES = [
  ['order', 'post', `/api/draft/league/${LEAGUE_ID}/order`, { randomize: true }],
  ['pause', 'post', `/api/draft/league/${LEAGUE_ID}/pause`, { paused: true }],
  ['autodraft', 'post', `/api/draft/league/${LEAGUE_ID}/teams/7/autodraft`, { enabled: true }],
  ['clock', 'post', `/api/draft/league/${LEAGUE_ID}/clock`, { pickTimeSeconds: 90 }],
  ['reset', 'post', `/api/draft/league/${LEAGUE_ID}/reset`, undefined],
  ['ready', 'post', `/api/draft/league/${LEAGUE_ID}/ready`, { ready: true }],
  ['keepers', 'put', `/api/draft/league/${LEAGUE_ID}/keepers`, { keepers: [] }],
];

for (const [name, method, path, body] of ROUTES) {
  test(`${method.toUpperCase()} ${name}: a refused League write answers 503 with LEAGUE_BUSY under code and the sentence under message`, async (t) => {
    const fake = busyPool(t);
    const req = request(app)[method](path).set('Authorization', bearer(9));
    const res = await (body === undefined ? req : req.send(body));
    assert.equal(res.status, 503, JSON.stringify(res.body));
    assert.deepEqual(res.body, { code: 'LEAGUE_BUSY', message: SENTENCE });
    fake.assertClean();
  });
}
