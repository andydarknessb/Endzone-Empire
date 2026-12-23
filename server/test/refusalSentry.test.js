process.env.SENTRY_DSN = 'https://public@example.test/1';
process.env.SENTRY_TRACES_SAMPLE_RATE = '0';

// ADR 0032 (2026-12-22 amendment): the responder's captureError is the only report
// on the request path. The real SDK runs here; a stub transport records what it
// would send, so nothing leaves the process.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const realSentry = require('@sentry/node');
const sentryModule = require('../modules/sentry');
const { handleUnhandledError } = require('../modules/errorHandler');
const { LeagueBusyError } = require('../modules/leagueWrite');

const sent = [];
const makeStubTransport = () => ({
  send: async (envelope) => { sent.push(envelope); return { statusCode: 200 }; },
  flush: async () => true,
});
const wrapper = Object.create(realSentry);
wrapper.init = (options) => realSentry.init({ ...options, transport: makeStubTransport });

const errorEvents = () =>
  sent.flatMap(([, items]) => items).filter(([header]) => header.type === 'event');

test('a refusal produces no Sentry event and a fault produces exactly one', { timeout: 15000 }, async (t) => {
  sentryModule.initSentry(wrapper);
  const app = express();
  app.use((req, _res, next) => {
    req.id = 'req-sentry';
    next();
  });
  app.get('/refuse', async () => {
    throw new LeagueBusyError();
  });
  app.get('/fault', async () => {
    throw new Error('connection to db.internal refused');
  });
  app.use(handleUnhandledError);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.close();
    delete process.env.SENTRY_DSN;
    await realSentry.close(2000);
    sentryModule.initSentry(null);
  });

  const get = (path) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });

  assert.equal(await get('/refuse'), 503);
  await sentryModule.flushSentry(5000);
  assert.equal(errorEvents().length, 0, 'a refusal produces no event');

  assert.equal(await get('/fault'), 500);
  await sentryModule.flushSentry(5000);
  assert.equal(errorEvents().length, 1, 'a fault produces exactly one event');
});

// The SDK's own Express capture stays off. expressIntegration() is a default
// integration whose gate is the >= 500 default, so it is set to false, and the
// deprecated mount is not re-added. Source pins: re-adding either fails here.
test('the SDK Express capture is off: no deprecated mount, and expressIntegration is shouldHandleError false', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const sentry = fs.readFileSync(path.join(__dirname, '..', 'modules', 'sentry.js'), 'utf8');
  assert.doesNotMatch(server, /setupExpressErrorHandler|setupSentryErrorHandler/);
  assert.doesNotMatch(sentry, /setupExpressErrorHandler|setupSentryErrorHandler/);
  assert.match(sentry, /expressIntegration\(\{ shouldHandleError: false \}\)/);
});
