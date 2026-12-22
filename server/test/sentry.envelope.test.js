process.env.SENTRY_DSN = 'https://public@example.test/1';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
// Before the SDK initialises, as server.js loads it: that order decides which Sentry path captures a route error.
const express = require('express');
const realSentry = require('@sentry/node');
const sentryModule = require('../modules/sentry');

// Every envelope the real SDK would have sent, recorded instead of posted.
const captured = [];
const makeStubTransport = () => ({
  send: async (envelope) => { captured.push(envelope); return { statusCode: 200 }; },
  flush: async () => true,
});

// The repo's options reach the real init untouched; only the transport and the sample rate change.
const wrapper = Object.create(realSentry);
wrapper.init = (options) => realSentry.init({ ...options, tracesSampleRate: 1, transport: makeStubTransport });

const PLANTED = [
  'PASSWORD-SECRET-VALUE',
  'BODY-SECRET-VALUE',
  'planted-user@example.com',
  'COOKIE-SECRET-VALUE',
  'COOKIETOKEN-SECRET-VALUE',
  'AUTH-SECRET-VALUE',
  'QUERY-SECRET-VALUE',
  'HEADER-SECRET-VALUE',
  '203.0.113.7',
  '198.51.100.9',
  'PRESENTER-TOKEN-SECRET-VALUE',
  'UPPER-TOKEN-SECRET-VALUE',
];

test('no planted secret reaches a Sentry envelope', async (t) => {
  sentryModule.initSentry(wrapper);
  const app = express();
  app.use(express.json());
  app.post('/boom', () => { throw new Error('envelope test boom'); });
  app.post('/ok', (req, res) => res.json({ ok: true }));
  app.get('/api/draft/board/:token', (req, res) => res.json({ ok: true }));
  app.get('/api/draft/board/:token/activity', () => { throw new Error('envelope test boom'); });
  sentryModule.setupSentryErrorHandler(app);
  app.use((err, req, res, next) => res.status(500).json({ error: 'x' }));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.close();
    delete process.env.SENTRY_DSN;
    await realSentry.close(2000);
    sentryModule.initSentry(null);
  });

  const body = JSON.stringify({ email: 'planted-user@example.com', password: 'PASSWORD-SECRET-VALUE', note: 'BODY-SECRET-VALUE' });
  const send = (method, path) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: server.address().port,
      path,
      method,
      headers: {
        Cookie: 'theme=COOKIE-SECRET-VALUE; refresh_token=COOKIETOKEN-SECRET-VALUE',
        Authorization: 'Bearer AUTH-SECRET-VALUE',
        'X-Forwarded-For': '203.0.113.7, 198.51.100.9',
        'X-Custom-Header': 'HEADER-SECRET-VALUE',
        'Content-Type': 'application/json',
      },
    }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(method === 'POST' ? body : undefined);
  });

  assert.equal(await send('POST', '/boom?season=QUERY-SECRET-VALUE'), 500);
  assert.equal(await send('POST', '/ok?season=QUERY-SECRET-VALUE'), 200);
  // The presenter token (#3566): a 200 span, a 500 event, and the upper-cased path Express routes to the same handler.
  assert.equal(await send('GET', '/api/draft/board/PRESENTER-TOKEN-SECRET-VALUE'), 200);
  assert.equal(await send('GET', '/api/draft/board/PRESENTER-TOKEN-SECRET-VALUE/activity?season=QUERY-SECRET-VALUE'), 500);
  assert.equal(await send('GET', '/API/DRAFT/BOARD/UPPER-TOKEN-SECRET-VALUE/activity'), 500);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await sentryModule.flushSentry(5000);

  const wire = JSON.stringify(captured);
  const items = captured.flatMap(([, envelopeItems]) => envelopeItems);
  assert.ok(items.some(([header, payload]) => header.type === 'event' && payload.exception),
    'positive control: an error event was captured');
  assert.ok(wire.includes('http.server'), 'positive control: an http.server span was captured');
  assert.ok(wire.includes('envelope test boom'), 'positive control: the thrown error is the one captured');
  assert.ok(wire.includes('/api/draft/board/:token'), 'positive control: the board route is still named, with the token redacted');

  const leaked = PLANTED.filter((secret) => wire.includes(secret));
  assert.deepEqual(leaked, [], 'planted strings found in a Sentry envelope');
});
