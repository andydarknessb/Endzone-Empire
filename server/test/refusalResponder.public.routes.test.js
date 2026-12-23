process.env.SENTRY_DSN = 'https://public@example.test/1';
process.env.SENTRY_TRACES_SAMPLE_RATE = '0';

// A public route whose module throws a statusCode-500 error with a message of its
// own answers the responder's one sentence: the message stays out of the body, and
// the responder's captureError is the one report (ADR 0032 amendment, spec #3561).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const realSentry = require('@sentry/node');
const sentryModule = require('../modules/sentry');
const pool = require('../modules/pool');
const publicRouter = require('../routes/public.router');

const sent = [];
const makeStubTransport = () => ({
  send: async (envelope) => { sent.push(envelope); return { statusCode: 200 }; },
  flush: async () => true,
});
const wrapper = Object.create(realSentry);
wrapper.init = (options) => realSentry.init({ ...options, transport: makeStubTransport });

const errorEvents = () =>
  sent.flatMap(([, items]) => items).filter(([header]) => header.type === 'event');

test('a public route whose module throws a 500 with its own message answers the one sentence and is reported once', { timeout: 15000 }, async (t) => {
  sentryModule.initSentry(wrapper);
  t.mock.method(pool, 'query', async () => {
    throw Object.assign(new Error('internal detail from db.internal'), { statusCode: 500 });
  });
  const app = express();
  app.use('/api/public', publicRouter);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.close();
    delete process.env.SENTRY_DSN;
    await realSentry.close(2000);
    sentryModule.initSentry(null);
  });

  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/public/draft-pool`);
  const text = await res.text();

  assert.equal(res.status, 500);
  assert.deepEqual(JSON.parse(text), { code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.' });
  assert.doesNotMatch(text, /internal detail/, 'the module message is not in the body');
  await sentryModule.flushSentry(5000);
  assert.equal(errorEvents().length, 1, 'the fault is reported exactly once');
});
