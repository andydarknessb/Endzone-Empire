const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const encryptLib = require('../modules/encryption');
const account = require('../services/account.service');
const tokens = require('../services/token.service');
const { createFakePool, insert, update } = require('./helpers/fakePool');
const { withheld, NEXT_QUARTER } = require('./helpers/payloadShape');
const { installRecordingBroadcast } = require('./helpers/recordingBroadcast');

/**
 * The payload contract of every unauthenticated /api/auth/* route (#201).
 *
 * auth.router.js has no `requireAuth` at its root - it cannot: it is where a
 * session comes from - so seven of its eight routes are reachable with no
 * credentials at all. Their payloads are public in the sense that matters:
 * whatever they carry is what a caller obtains by presenting credentials, and
 * a field added to any of them is published the day it lands.
 *
 * `/login` was the one delete-list this audit found outside the presenter
 * board. Its query must SELECT the password hash to compare it, and it used
 * to answer `result.rows[0]` with the hash `delete`d off afterwards: exactly
 * the default-publish shape #173 removed from the presenter board, with a
 * bcrypt hash one moved line away from the wire. It now builds the response
 * from a named allowlist, and these tests pin the exact key set of all three
 * account payloads plus every acknowledgement and refusal on the router.
 *
 * Every fixture row is WIDER than the contract - the password hash, account
 * flags, and a stand-in for a column added next quarter - so the assertions
 * bite on the router's allowlist rather than on the fixture's shape.
 */

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'auth-payload-shape-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const authRouter = require('../routes/auth.router');

const app = express();
app.use(express.json());
app.use('/api/auth', authRouter);

const HASH = '$2a$10$notarealbcrypthashbutlongenoughtolooklikeone';

/**
 * Everything on a `users` row that must NOT reach the wire, kept in one object
 * with the assertion that checks for it. A forbidden-key loop can only prove
 * what the fixture actually supplied, so the decoys are spread into the row
 * rather than merely named in the assertion.
 */
const { decoys: SECRETS, assertWithheld } = withheld({
  password: HASH,
  deleted_at: null,
  email_verified: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  a_column_added_next_quarter: NEXT_QUARTER,
});

/** Everything a `users` row can hand these routes today, plus tomorrow's column. */
const wideUserRow = (over = {}) => ({
  id: 42,
  username: 'alice',
  email: 'alice@example.com',
  ...SECRETS,
  ...over,
});

/** The account object, in full. A field appears here only because someone published it. */
const USER_KEYS = ['email', 'id', 'username'];

/** The account payload is `{ token, user }`, and `user` is exactly USER_KEYS. */
function assertAccountPayload(res) {
  assert.equal(res.status < 400, true, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body).sort(), ['token', 'user']);
  assert.deepEqual(Object.keys(res.body.user).sort(), USER_KEYS);
  assert.equal(typeof res.body.token, 'string');
  assertWithheld(res.body);
}

function stubTokens(t) {
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true }));
}

// ---------------------------------------------------------------------------
// POST /api/auth/register
// ---------------------------------------------------------------------------

function registerPool(row = wideUserRow()) {
  return createFakePool([
    [/^SELECT 1 FROM "users"/, () => ({ rows: [] })],
    [/^INSERT INTO "users"/, () => ({ rows: [row] })],
  ]);
}

const registerBody = { username: 'alice', email: 'alice@example.com', password: 'correct horse' };

test('POST /register publishes exactly a token and the account allowlist', async (t) => {
  const fake = registerPool().install(t);
  stubTokens(t);
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  const res = await request(app).post('/api/auth/register').send(registerBody);

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assertAccountPayload(res);
  assert.deepEqual(res.body.user, { id: 42, username: 'alice', email: 'alice@example.com' });
  fake.assertClean();
});

test('POST /register refusals publish exactly an error', async (t) => {
  const issued = t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true }));
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  // A missing field, a short password, and a name already taken.
  const taken = createFakePool([
    [/^SELECT 1 FROM "users"/, () => ({ rows: [{ '?column?': 1 }] })],
    // #274: answer the account write, so the count below observes an absence.
    [/^INSERT INTO "users"/, () => ({ rows: [wideUserRow()] })],
  ]).install(t);
  for (const body of [{}, { ...registerBody, password: 'short' }, registerBody]) {
    const res = await request(app).post('/api/auth/register').send(body);
    assert.ok(res.status >= 400, JSON.stringify(res.body));
    assert.deepEqual(Object.keys(res.body), ['error']);
  }
  // #274. `res.status >= 400` is a deliberately loose assertion about the
  // shape of the body, which means it cannot distinguish the intended 409
  // from a 500 thrown after the row was written. These two counts are what
  // make the loose status safe: no account row, and no session minted for one.
  assert.equal(taken.matching(insert('users')).length, 0, 'no account was created');
  assert.equal(issued.mock.callCount(), 0, 'and no refresh token was issued');
  taken.assertClean();
});

test('POST /register answers the 409 sentence for a name already taken', async (t) => {
  const fake = createFakePool([
    [/^SELECT 1 FROM "users"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/^INSERT INTO "users"/, () => ({ rows: [wideUserRow()] })],
  ]).install(t);
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  const res = await request(app).post('/api/auth/register').send(registerBody);

  assert.equal(res.status, 409);
  assert.deepEqual(res.body, { error: 'username or email already in use' });
  assert.equal(fake.matching(insert('users')).length, 0, 'no account was created');
  fake.assertClean();
});

test('POST /register answers the same 409 sentence when the unique index refuses a racing insert', async (t) => {
  const fake = createFakePool([
    [/^SELECT 1 FROM "users"/, () => ({ rows: [] })],
    [/^INSERT INTO "users"/, () => {
      throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
    }],
  ]).install(t);
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  const res = await request(app).post('/api/auth/register').send(registerBody);

  assert.equal(res.status, 409);
  assert.deepEqual(res.body, { error: 'username or email already in use' });
  fake.assertClean();
});

// #3559: a register email is one mailbox or the route refuses it before any write.
// Every shape here reached the INSERT with a 201 before the route checked its shape.
const NOT_ONE_MAILBOX = [
  'a@b.com,c@d.com',
  'a,b@example.com',
  'a@example.com;b@example.com',
  'a;b@example.com',
  'user@evil.com @company.com',
  'a@example.com b@example.com',
  'user(x)name@example.com',
  'a@b@c.com',
  '<a@example.com>',
  'Bob <a@example.com>',
  '.user@example.com',
  'user.@example.com',
  'notanemail',
  '@example.com',
  'user@',
  'victim:attacker@evil.com',
  '"victim@example.com',
  'a\\b@example.com',
  'a\u0000b@x.com',
];
const ONE_MAILBOX = ['Bob+Tag@Example.com', 'user@münchen.de', 'user@xn--mnchen-3ya.de'];

test('POST /register refuses every email that is not exactly one mailbox, before any write', async (t) => {
  const fake = registerPool().install(t);
  const issued = t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true }));
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  for (const email of NOT_ONE_MAILBOX) {
    const res = await request(app).post('/api/auth/register').send({ ...registerBody, email });
    assert.equal(res.status, 400, `${email}: ${JSON.stringify(res.body)}`);
    assert.deepEqual(Object.keys(res.body), ['error'], email);
    assert.equal(fake.matching(insert('users')).length, 0, `${email}: no account was created`);
    assert.equal(issued.mock.callCount(), 0, `${email}: no refresh token was issued`);
  }
  fake.assertClean();
});

test('POST /register accepts plus tags and unicode or IDN domains, and stores the address lowercased', async (t) => {
  const fake = registerPool().install(t);
  stubTokens(t);
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  for (const email of ONE_MAILBOX) {
    const res = await request(app).post('/api/auth/register').send({ ...registerBody, email });
    assert.equal(res.status, 201, `${email}: ${JSON.stringify(res.body)}`);
  }
  assert.deepEqual(
    fake.matching(insert('users')).map((call) => call.params[1]),
    ['bob+tag@example.com', 'user@münchen.de', 'user@xn--mnchen-3ya.de']
  );
  fake.assertClean();
});

// #2837: a registration replaces the cookie the browser holds, so it revokes
// the family that cookie presents. The revoke sits after the commit.
test('POST /register revokes the presented refresh family after the commit and before the new cookie', async (t) => {
  const fake = registerPool().install(t);
  const order = [];
  const commitsAtRevoke = [];
  t.mock.method(tokens, 'issueRefreshToken', async () => {
    order.push('issue');
    return 'raw-refresh-token';
  });
  const revoke = t.mock.method(tokens, 'revokeRefreshToken', async () => {
    order.push('revoke');
    commitsAtRevoke.push(fake.matching(/^COMMIT$/).length);
    return { ok: true, userId: null };
  });
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  const res = await request(app)
    .post('/api/auth/register')
    .set('Cookie', 'endzone_refresh=old-token')
    .send(registerBody);

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(revoke.mock.calls.map((call) => call.arguments[0]), [{ token: 'old-token' }]);
  assert.deepEqual(order, ['issue', 'revoke'], 'the token is issued inside the transaction; the revoke follows it');
  assert.deepEqual(commitsAtRevoke, [1], 'the revoke runs after the account write has committed');
  fake.assertClean();
});

test('POST /register refused as taken revokes nothing', async (t) => {
  const revoke = t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true, userId: null }));
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);
  const taken = createFakePool([
    [/^SELECT 1 FROM "users"/, () => ({ rows: [{ '?column?': 1 }] })],
    [/^INSERT INTO "users"/, () => ({ rows: [wideUserRow()] })],
  ]).install(t);

  const res = await request(app)
    .post('/api/auth/register')
    .set('Cookie', 'endzone_refresh=old-token')
    .send(registerBody);

  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(revoke.mock.callCount(), 0, 'a refused registration leaves the presented family alone');
  taken.assertClean();
});

test('POST /register still succeeds, and sets the new cookie, when the revoke throws', async (t) => {
  const fake = registerPool().install(t);
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => {
    throw new Error('revoke failed');
  });
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);

  const res = await request(app)
    .post('/api/auth/register')
    .set('Cookie', 'endzone_refresh=old-token')
    .send(registerBody);

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.ok((res.headers['set-cookie'] || []).some((c) => c.startsWith('endzone_refresh=raw-refresh-token;')));
  fake.assertClean();
});

test('POST /register ends no draft-room sessions: the overwritten cookie is not a logout', async (t) => {
  const fake = registerPool().install(t);
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true, userId: 42 }));
  t.mock.method(encryptLib, 'encryptPassword', async () => HASH);
  const recorder = installRecordingBroadcast(t);

  const res = await request(app)
    .post('/api/auth/register')
    .set('Cookie', 'endzone_refresh=old-token')
    .send(registerBody);

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(recorder.calls, []);
  fake.assertClean();
});

// ---------------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------------

function loginPool(row = wideUserRow()) {
  return createFakePool([
    [/^SELECT .* FROM "users"/, () => ({ rows: row ? [row] : [] })],
  ]);
}

test('the login query still selects the password hash, which is why the response is an allowlist', async (t) => {
  // The reason this contract exists. If the query ever stops selecting the
  // hash the allowlist can be reconsidered; until then it is the only thing
  // between a bcrypt hash and an anonymous caller who guessed a password.
  const fake = loginPool().install(t);
  stubTokens(t);
  t.mock.method(encryptLib, 'comparePassword', async () => true);

  await request(app).post('/api/auth/login').send({ username: 'alice', password: 'correct horse' });

  assert.ok(
    fake.calls.some((call) => /^SELECT .*"password".* FROM "users"/.test(call.text)),
    'login reads the password hash in order to compare it'
  );
  fake.assertClean();
});

test('POST /login publishes exactly a token and the account allowlist, hash and all excluded', async (t) => {
  const fake = loginPool().install(t);
  stubTokens(t);
  t.mock.method(encryptLib, 'comparePassword', async () => true);

  const res = await request(app).post('/api/auth/login').send({ username: 'alice', password: 'correct horse' });

  assertAccountPayload(res);
  assert.deepEqual(res.body.user, { id: 42, username: 'alice', email: 'alice@example.com' });
  fake.assertClean();
});

test('the login key set is the allowlist, not the row: a narrower row still answers every field', async (t) => {
  // The other half of the contract. A query that stops selecting `email`
  // answers null for it; it never drops the key from a payload the client
  // reads unconditionally.
  const fake = loginPool({ id: 42, username: 'alice', password: HASH }).install(t);
  stubTokens(t);
  t.mock.method(encryptLib, 'comparePassword', async () => true);

  const res = await request(app).post('/api/auth/login').send({ username: 'alice', password: 'correct horse' });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body.user).sort(), USER_KEYS);
  assert.equal(res.body.user.email, null, 'a column the query stopped selecting answers null');
  assertWithheld(res.body);
  fake.assertClean();
});

test('POST /login refusals publish exactly an error, and never say which half was wrong', async (t) => {
  // #274: capture the handle stubTokens throws away. A refusal that mints a
  // session is the failure this endpoint exists to prevent, and issuing a
  // refresh token is what minting one looks like at the closest seam.
  const issued = t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true }));

  const missing = loginPool(null).install(t);
  const unknown = await request(app).post('/api/auth/login').send({ username: 'nobody', password: 'x' });
  assert.equal(unknown.status, 401);
  assert.deepEqual(Object.keys(unknown.body), ['error']);
  missing.assertClean();

  const wrong = loginPool().install(t);
  t.mock.method(encryptLib, 'comparePassword', async () => false);
  const badPassword = await request(app).post('/api/auth/login').send({ username: 'alice', password: 'wrong' });
  assert.equal(badPassword.status, 401);
  assert.deepEqual(Object.keys(badPassword.body), ['error']);
  assert.equal(badPassword.body.error, unknown.body.error);
  assertWithheld(badPassword.body);
  wrong.assertClean();

  const blank = await request(app).post('/api/auth/login').send({});
  assert.equal(blank.status, 400);
  assert.deepEqual(Object.keys(blank.body), ['error']);
  // All three refusals, one count: an unknown user, a wrong password and a
  // blank body must none of them mint a session. A comparePassword check moved
  // below issueRefreshToken would answer the same 401 having already issued
  // one, and the refresh cookie would go out with it.
  assert.equal(issued.mock.callCount(), 0, 'no refused login minted a session');
  assert.equal(badPassword.headers['set-cookie'], undefined, 'and none set a refresh cookie');
});

// #2837: a login replaces the cookie the browser holds, so it revokes the
// family that cookie presents, after the password check and before the new token.
test('POST /login revokes the presented refresh family before it issues the new one', async (t) => {
  const fake = loginPool().install(t);
  const order = [];
  t.mock.method(tokens, 'issueRefreshToken', async () => {
    order.push('issue');
    return 'raw-refresh-token';
  });
  const revoke = t.mock.method(tokens, 'revokeRefreshToken', async () => {
    order.push('revoke');
    return { ok: true, userId: null };
  });
  t.mock.method(encryptLib, 'comparePassword', async () => true);

  const res = await request(app)
    .post('/api/auth/login')
    .set('Cookie', 'endzone_refresh=old-token')
    .send({ username: 'alice', password: 'correct horse' });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(revoke.mock.calls.map((call) => call.arguments[0]), [{ token: 'old-token' }]);
  assert.deepEqual(order, ['revoke', 'issue']);
  fake.assertClean();
});

test('POST /login refused on a wrong password revokes nothing', async (t) => {
  const fake = loginPool().install(t);
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  const revoke = t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true, userId: null }));
  t.mock.method(encryptLib, 'comparePassword', async () => false);

  const res = await request(app)
    .post('/api/auth/login')
    .set('Cookie', 'endzone_refresh=old-token')
    .send({ username: 'alice', password: 'wrong' });

  assert.equal(res.status, 401, JSON.stringify(res.body));
  assert.equal(revoke.mock.callCount(), 0, 'a refused login cannot sign out the cookie owner');
  fake.assertClean();
});

test('POST /login still signs in, and sets the new cookie, when the revoke throws', async (t) => {
  const fake = loginPool().install(t);
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => {
    throw new Error('revoke failed');
  });
  t.mock.method(encryptLib, 'comparePassword', async () => true);

  const res = await request(app)
    .post('/api/auth/login')
    .set('Cookie', 'endzone_refresh=old-token')
    .send({ username: 'alice', password: 'correct horse' });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok((res.headers['set-cookie'] || []).some((c) => c.startsWith('endzone_refresh=raw-refresh-token;')));
  fake.assertClean();
});

test('POST /login ends no draft-room sessions: the overwritten cookie is not a logout', async (t) => {
  const fake = loginPool().install(t);
  t.mock.method(tokens, 'issueRefreshToken', async () => 'raw-refresh-token');
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true, userId: 42 }));
  t.mock.method(encryptLib, 'comparePassword', async () => true);
  const recorder = installRecordingBroadcast(t);

  const res = await request(app)
    .post('/api/auth/login')
    .set('Cookie', 'endzone_refresh=old-token')
    .send({ username: 'alice', password: 'correct horse' });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(recorder.calls, []);
  fake.assertClean();
});

// ---------------------------------------------------------------------------
// POST /api/auth/refresh and /logout
// ---------------------------------------------------------------------------

test('POST /refresh publishes exactly a token and the account allowlist', async (t) => {
  const fake = createFakePool([
    [/^SELECT .* FROM "users"/, () => ({ rows: [wideUserRow()] })],
  ]).install(t);
  t.mock.method(tokens, 'rotateRefreshToken', async () => ({
    userId: 42,
    refreshToken: 'new-raw-refresh-token',
    authenticatedAt: '2026-06-01T00:00:00.000Z',
  }));

  const res = await request(app)
    .post('/api/auth/refresh')
    .set('Cookie', 'endzone_refresh=old-raw-refresh-token');

  assertAccountPayload(res);
  // The rotated refresh token travels in an httpOnly cookie, never the body.
  assert.ok(!JSON.stringify(res.body).includes('new-raw-refresh-token'));
  fake.assertClean();
});

test('POST /refresh refusals publish exactly an error', async (t) => {
  const fake = createFakePool([
    [/^SELECT .* FROM "users"/, () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(tokens, 'rotateRefreshToken', async () => ({
    userId: 42, refreshToken: 'x', authenticatedAt: '2026-06-01T00:00:00.000Z',
  }));

  const res = await request(app).post('/api/auth/refresh').set('Cookie', 'endzone_refresh=old-raw-refresh-token');
  assert.equal(res.status, 401);
  assert.deepEqual(Object.keys(res.body), ['error']);
  // #274, and the seam here is the COOKIE, not SQL. The DB mutation on this
  // path (rotateRefreshToken's UPDATE) runs BEFORE the guard by design, so a
  // statement count would be asserting the wrong thing. What the refusal
  // protects is setRefreshCookie: a guard moved below it hands a deleted
  // account a live refresh cookie, and the body assertion above cannot see it
  // because the token never travels in the body.
  const cookies = res.headers['set-cookie'] || [];
  assert.equal(
    cookies.filter((c) => /endzone_refresh=.+/.test(c) && !/endzone_refresh=;/.test(c)).length,
    0,
    'no live refresh cookie was handed out'
  );
  fake.assertClean();
});

test('POST /logout publishes exactly an acknowledgement', async (t) => {
  stubTokens(t);
  installRecordingBroadcast(t);
  const res = await request(app).post('/api/auth/logout');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body), ['ok']);
  assert.equal(res.body.ok, true);
});

test('POST /logout ends the logged-out user\'s draft-room sessions, and only theirs', async (t) => {
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true, userId: 42 }));
  const recorder = installRecordingBroadcast(t);

  const res = await request(app).post('/api/auth/logout');

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(recorder.calls, [{ method: 'sessionEnded', userId: 42 }]);
});

test('POST /logout for an unknown token ends no sessions and still answers ok', async (t) => {
  t.mock.method(tokens, 'revokeRefreshToken', async () => ({ ok: true, userId: null }));
  const recorder = installRecordingBroadcast(t);

  const res = await request(app).post('/api/auth/logout');

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(recorder.calls, []);
});

// ---------------------------------------------------------------------------
// The account-recovery routes.
// ---------------------------------------------------------------------------

test('POST /forgot-password publishes exactly ok and a message, the same one either way', async (t) => {
  // The message must not vary with whether the address exists: the key set is
  // pinned here, and the value is pinned because it is the account-enumeration
  // guard.
  t.mock.method(account, 'requestPasswordReset', async () => ({ delivered: 'smtp' }));
  const known = await request(app).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });
  assert.equal(known.status, 200, JSON.stringify(known.body));
  assert.deepEqual(Object.keys(known.body).sort(), ['message', 'ok']);

  t.mock.method(account, 'requestPasswordReset', async () => ({ delivered: 'suppressed' }));
  const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
  assert.deepEqual(Object.keys(unknown.body).sort(), ['message', 'ok']);
  assert.deepEqual(unknown.body, known.body, 'an unknown address is indistinguishable from a known one');
});

test('POST /reset-password publishes exactly an acknowledgement, and its refusal exactly an error', async (t) => {
  // The refusal runs FIRST, against the real service: a missing token is
  // rejected before any database call, so mocking would only hide it.
  //
  // #274: "before any database call" was the claim and nothing checked it.
  // The three writes behind this route (the password itself, the auth token
  // burn and the refresh-token revocation) all live in one transaction in
  // account.service; a guard moved below them resets a password on a request
  // that carried no token at all. A recording fake makes the claim testable
  // instead of asserted in a comment.
  const refusalPool = createFakePool([
    [/^SELECT .* FROM "auth_tokens"/, () => ({ rows: [] })],
    [update('users'), () => ({ rows: [], rowCount: 1 })],
    [update('auth_tokens'), () => ({ rows: [], rowCount: 1 })],
    [update('refresh_tokens'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);
  const refused = await request(app).post('/api/auth/reset-password').send({});
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.deepEqual(Object.keys(refused.body), ['error']);
  assert.deepEqual(refusalPool.calls, [], 'the refusal issued no statement at all');

  t.mock.method(account, 'resetPassword', async () => ({ ok: true }));
  const done = await request(app).post('/api/auth/reset-password').send({ token: 't', password: 'correct horse' });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.deepEqual(Object.keys(done.body), ['ok']);
});

// An email-delivery outage is an upstream fault (503), so it takes the responder's
// { code, message } envelope with its status and sentence kept.
test('POST /forgot-password answers a delivery outage 503 with its sentence in the { code, message } envelope', async (t) => {
  t.mock.method(account, 'requestPasswordReset', async () => {
    throw new account.AccountError(503, 'email delivery is temporarily unavailable');
  });

  const res = await request(app).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });

  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { code: 'INTERNAL_ERROR', message: 'email delivery is temporarily unavailable' });
});
