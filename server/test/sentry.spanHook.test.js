const { test } = require('node:test');
const assert = require('node:assert/strict');

// #3718 and #3719: the span hook drops the text a db span can carry, Postgres and
// Redis alike. The hook is reached through the options initSentry hands to the SDK,
// so the test captures them from a Sentry-shaped double (no network, no pg).
process.env.SENTRY_DSN = 'https://public@example.test/1';
const sentryModule = require('../modules/sentry');
let hook = null;
sentryModule.initSentry({ init: (options) => { hook = options.beforeSendSpan; } });
delete process.env.SENTRY_DSN;

const span = (attributes) => ({ name: 'span', status: 'error', attributes: { ...attributes } });

test('a failed Redis span loses its command text and its error message, and keeps its name and status', () => {
  const out = hook(span({
    'db.system.name': 'redis',
    'db.query.text': 'GET rl:user:planted',
    'sentry.status.message': 'ERR planted',
  }));
  assert.equal(out.name, 'span');
  assert.equal(out.status, 'error');
  assert.ok(!('db.query.text' in out.attributes));
  assert.ok(!('sentry.status.message' in out.attributes));
});

test('a failed Postgres span loses its error message and keeps its query text', () => {
  const query = 'SELECT "users" WHERE lower("username") = lower($1)';
  const out = hook(span({
    'db.system.name': 'postgresql',
    'db.query.text': query,
    'sentry.status.message': 'invalid input syntax for type integer: "planted"',
  }));
  assert.equal(out.attributes['db.query.text'], query);
  assert.ok(!('sentry.status.message' in out.attributes));
});

test('a span with no db system keeps its status message', () => {
  const out = hook(span({ 'http.route': '/api/x', 'sentry.status.message': 'invalid_argument' }));
  assert.equal(out.attributes['sentry.status.message'], 'invalid_argument');
});
