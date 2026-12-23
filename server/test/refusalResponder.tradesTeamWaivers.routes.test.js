'use strict';

// ADR 0032 (2026-12-22 amendment) at the trades, waivers and team routers: a thrown
// error reaches the responder the router mounts last. A pick'em refusal answers
// { code, message } with no error key; a plain Error answers the one 500 sentence,
// with its request id, and is reported once. Route-level, over the real routers.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { logger } = require('../modules/logger');
const { getErrorStats } = require('../modules/sentry');
const { createFakePool } = require('./helpers/fakePool');
const trades = require('../services/trade.service');
const waivers = require('../services/waiver.service');
const { PickemOnlyLeagueError } = require('../services/leagueType');
const sharp = require('sharp');
const supabaseAdminModule = require('../modules/supabaseAdmin');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'refusal-responder-routes-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const authed = () => `Bearer ${signToken({ id: 9, username: 'u9' })}`;
const INTERNAL = { code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.id = 'req-routes';
  next();
});
app.use('/api/trades', require('../routes/trades.router'));
app.use('/api/team', require('../routes/team.router'));
app.use('/api/waivers', require('../routes/waivers.router'));

test("GET /api/waivers/claim-target for a pick'em-only League answers 409 { code, message } with no error key", async (t) => {
  t.mock.method(waivers, 'claimTarget', async () => {
    throw new PickemOnlyLeagueError();
  });
  const res = await request(app)
    .get('/api/waivers/claim-target?leagueId=1&playerId=8')
    .set('Authorization', authed());
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.deepEqual(res.body, {
    code: 'PICKEM_ONLY_LEAGUE',
    message: "this is a pick'em league; it has no draft, rosters, or matchups",
  });
  assert.equal('error' in res.body, false);
});

test('a trades route whose module throws a plain Error answers 500 INTERNAL_ERROR with its request id, reported once', async (t) => {
  t.mock.method(logger, 'error', () => {});
  t.mock.method(trades, 'cancelTrade', async () => {
    throw new Error('connection to db.internal refused');
  });
  const before = getErrorStats().errorsSinceBoot;
  const res = await request(app).post('/api/trades/9/cancel').set('Authorization', authed());
  assert.equal(res.status, 500, JSON.stringify(res.body));
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-routes' });
  assert.equal(getErrorStats().errorsSinceBoot - before, 1);
});

test('a waivers route whose module throws a plain Error answers 500 INTERNAL_ERROR with its request id, reported once', async (t) => {
  t.mock.method(logger, 'error', () => {});
  t.mock.method(waivers, 'cancelClaim', async () => {
    throw new Error('connection to db.internal refused');
  });
  const before = getErrorStats().errorsSinceBoot;
  const res = await request(app)
    .delete('/api/waivers/claim/5?leagueId=1')
    .set('Authorization', authed());
  assert.equal(res.status, 500, JSON.stringify(res.body));
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-routes' });
  assert.equal(getErrorStats().errorsSinceBoot - before, 1);
});

test('a team route whose query throws a plain Error answers 500 INTERNAL_ERROR with its request id, reported once', async (t) => {
  t.mock.method(logger, 'error', () => {});
  createFakePool([
    [/^UPDATE "teams" SET "name"/, () => {
      throw new Error('connection to db.internal refused');
    }],
  ]).install(t);
  const before = getErrorStats().errorsSinceBoot;
  const res = await request(app)
    .put('/api/team/41')
    .set('Authorization', authed())
    .send({ name: 'Team Nine' });
  assert.equal(res.status, 500, JSON.stringify(res.body));
  assert.deepEqual(res.body, { ...INTERNAL, requestId: 'req-routes' });
  assert.equal(getErrorStats().errorsSinceBoot - before, 1);
});

// An upstream-status fault keeps its status and sentence (ADR 0032): storage off is a 503 from the avatar service.
test('a team avatar upload with storage off answers 503 with its sentence and request id, reported once', async (t) => {
  t.mock.method(logger, 'error', () => {});
  const previousStorage = supabaseAdminModule.supabaseAdmin;
  supabaseAdminModule.supabaseAdmin = null;
  t.after(() => {
    supabaseAdminModule.supabaseAdmin = previousStorage;
  });
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 5, g: 5, b: 200 } } })
    .png()
    .toBuffer();
  const before = getErrorStats().errorsSinceBoot;
  const res = await request(app)
    .post('/api/team/41/avatar')
    .set('Authorization', authed())
    .attach('avatar', png, 'logo.png');
  assert.equal(res.status, 503, JSON.stringify(res.body));
  assert.deepEqual(res.body, {
    code: 'INTERNAL_ERROR',
    message: 'avatar storage is not configured on this server',
    requestId: 'req-routes',
  });
  assert.equal(getErrorStats().errorsSinceBoot - before, 1);
});
