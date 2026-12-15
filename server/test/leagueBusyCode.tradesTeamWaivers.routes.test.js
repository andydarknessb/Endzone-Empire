'use strict';

// ADR 0032 at the trades, team and waivers routers: a refused write answers
// { code, message } with no error key, and a codeless refusal keeps { error }.
// Route-level, over the real routers and the shared fake pool.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { createFakePool } = require('./helpers/fakePool');

const previousSecret = process.env.JWT_SECRET;
const previousTimeout = process.env.LEAGUE_LOCK_TIMEOUT_MS;
process.env.JWT_SECRET = 'league-busy-code-routes-test-secret';
process.env.LEAGUE_LOCK_TIMEOUT_MS = '3000';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
  if (previousTimeout === undefined) delete process.env.LEAGUE_LOCK_TIMEOUT_MS;
  else process.env.LEAGUE_LOCK_TIMEOUT_MS = previousTimeout;
});

const CALLER = 9;
const authed = () => `Bearer ${signToken({ id: CALLER, username: 'u9' })}`;
const BUSY = { code: 'LEAGUE_BUSY', message: 'This League is busy. Try again in a moment.' };
const LEAGUE = {
  id: 1,
  transactions_locked: false,
  pickem_only: false,
  league_type: 'fantasy',
  draft_status: 'complete',
  draft_type: 'live',
  trade_deadline: null,
  trade_veto_votes: 1,
  current_season: 2026,
  current_week: 8,
  roster_limit: 16,
  position_caps: null,
};
const TEAM = { id: 41, league_id: 1, owner_id: CALLER, name: 'Team 9', locked: false };

const app = express();
app.use(express.json());
app.use('/api/trades', require('../routes/trades.router'));
app.use('/api/team', require('../routes/team.router'));
app.use('/api/waivers', require('../routes/waivers.router'));

// The League write's lock outlives LEAGUE_LOCK_TIMEOUT_MS: SQLSTATE 55P03 (leagueBusy.errorHandler.test.js).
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

// The reads each route runs before its League write: the Trade and Team lookups,
// the commissioner probe and the kicked-off hold.
const PRE_LOCK_READS = [
  [/^SELECT 1 FROM "leagues" WHERE "id" = \$1 AND /, () => ({ rows: [{ '?column?': 1 }] })],
  [/^SELECT "id", "current_season"/, () => ({ rows: [] })],
  [/^SELECT "league_id" FROM "trades" WHERE "id" = \$1$/, () => ({ rows: [{ league_id: 1 }] })],
  [/FROM "teams" WHERE "league_id" = \$1 AND "owner_id" = \$2/, () => ({ rows: [TEAM] })],
  [/FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [LEAGUE] })],
];

const BUSY_CASES = [
  ['trade propose', 'post', '/api/trades', { leagueId: 1, receivingTeamId: 2, playerIds: [3] }],
  ['trade respond', 'post', '/api/trades/9/respond', { action: 'accept' }],
  ['trade counter', 'post', '/api/trades/9/counter', { playerIds: [3] }],
  ['trade cancel', 'post', '/api/trades/9/cancel'],
  ['trade veto', 'post', '/api/trades/9/veto'],
  ['trade decide', 'post', '/api/trades/9/decide', { approve: true }],
  ['team add', 'post', '/api/team/roster/9', { leagueId: 1 }],
  ['team drop', 'delete', '/api/team/roster/20?leagueId=1'],
  ['team undo-drop', 'post', '/api/team/roster/20/undo-drop', { leagueId: 1 }],
  ['waiver claim', 'post', '/api/waivers/claim', { leagueId: 1, playerId: 5 }],
  ['waiver process', 'post', '/api/waivers/process', { leagueId: 1 }],
];

for (const [name, method, path, body] of BUSY_CASES) {
  test(`${name}: a busy League answers 503 { code, message } with no error key (ADR 0032)`, async (t) => {
    const fake = createFakePool([...LOCK_TIMES_OUT, ...PRE_LOCK_READS]).install(t);
    const res = await request(app)[method](path).set('Authorization', authed()).send(body);
    assert.equal(res.status, 503, JSON.stringify(res.body));
    assert.deepEqual(res.body, BUSY);
    fake.assertClean();
  });
}

// A coded refusal that is not LEAGUE_BUSY: the fix must key on error.code, not on LeagueBusyError.
test('team drop on a frozen League answers 409 { code: TRANSACTIONS_LOCKED, message } (ADR 0032)', async (t) => {
  createFakePool([
    [/^SET LOCAL lock_timeout = /, () => ({ rows: [] }), 'client'],
    [/^UPDATE "leagues" SET "board_version"/, () => ({ rows: [LEAGUE] }), 'client'],
    [
      /^SELECT "id", "transactions_locked",.* FROM "leagues" WHERE "id" = \$1$/,
      () => ({ rows: [{ id: 3, transactions_locked: true }] }),
    ],
    [/FROM "teams" WHERE "league_id" = \$1 AND "owner_id" = \$2/, () => ({ rows: [{ ...TEAM, league_id: 3 }] })],
  ]).install(t);
  const res = await request(app).delete('/api/team/roster/1?leagueId=3').set('Authorization', authed());
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.deepEqual(res.body, {
    code: 'TRANSACTIONS_LOCKED',
    message: 'transactions are locked by the commissioner',
  });
});

// A refusal with no code keeps the codeless { error } envelope: the fix must not widen it to every statusCode error.
test('trade respond with a bad action keeps the codeless { error } envelope (ADR 0032)', async (t) => {
  createFakePool([]).install(t);
  const res = await request(app)
    .post('/api/trades/9/respond')
    .set('Authorization', authed())
    .send({ action: 'bogus' });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, { error: 'action must be accept or reject' });
});
