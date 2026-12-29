process.env.SENTRY_DSN = 'https://public@example.test/1';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const dns = require('node:dns');
const http = require('node:http');
const net = require('node:net');
// Before the SDK initialises, as server.js loads it.
const express = require('express');
const axios = require('axios');
const realSentry = require('@sentry/node');
const sentryModule = require('../modules/sentry');
const { handleUnhandledError } = require('../modules/errorHandler');

// Every envelope the real SDK would have sent, recorded instead of posted.
const captured = [];
const makeStubTransport = () => ({
  send: async (envelope) => { captured.push(envelope); return { statusCode: 200 }; },
  flush: async () => true,
});

// The repo's options reach the real init untouched; only the transport and the sample rate change.
const wrapper = Object.create(realSentry);
wrapper.init = (options) => realSentry.init({ ...options, tracesSampleRate: 1, transport: makeStubTransport });

const SPORTSDB_KEY = 'SPORTSDB-KEY-SECRET-VALUE';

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
  'secretname',
  'GOOGLE-ENDPOINT-TOKEN-SECRET',
  'MOZILLA-ENDPOINT-TOKEN-SECRET',
  'APPLE-ENDPOINT-TOKEN-SECRET',
  'MICROSOFT-ENDPOINT-TOKEN-SECRET',
  SPORTSDB_KEY,
];

const PUSH_ENDPOINTS = [
  'https://fcm.googleapis.com/fcm/send/GOOGLE-ENDPOINT-TOKEN-SECRET',
  'https://updates.push.services.mozilla.com/wpush/v2/MOZILLA-ENDPOINT-TOKEN-SECRET',
  'https://web.push.apple.com/APPLE-ENDPOINT-TOKEN-SECRET',
  'https://wns2-par02p.notify.windows.com/w/?token=MICROSOFT-ENDPOINT-TOKEN-SECRET',
];

// A RESP server that answers the commands the limiters send and keeps every command it was given.
function startFakeRedis() {
  const commands = [];
  const counts = new Map();
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let parsed = parseCommand(buffer);
      while (parsed) {
        buffer = buffer.slice(parsed.length);
        commands.push(parsed.args);
        socket.write(answer(parsed.args, counts));
        parsed = parseCommand(buffer);
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      server,
      commands,
      url: `redis://127.0.0.1:${server.address().port}`,
    }));
  });
}

function parseCommand(buffer) {
  if (!buffer.startsWith('*')) return null;
  let pos = buffer.indexOf('\r\n');
  if (pos === -1) return null;
  const count = Number(buffer.slice(1, pos));
  pos += 2;
  const args = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer[pos] !== '$') return null;
    const end = buffer.indexOf('\r\n', pos);
    if (end === -1) return null;
    const length = Number(buffer.slice(pos + 1, end));
    const start = end + 2;
    if (buffer.length < start + length + 2) return null;
    args.push(buffer.slice(start, start + length));
    pos = start + length + 2;
  }
  return { args, length: pos };
}

function answer([name, key], counts) {
  switch (name.toUpperCase()) {
    case 'INCR': {
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      return `:${n}\r\n`;
    }
    case 'PEXPIRE': return ':1\r\n';
    case 'PTTL': return ':60000\r\n';
    default: return '+OK\r\n';
  }
}

// Every name outside this machine resolves to 127.0.0.1, where nothing listens: nothing leaves,
// and a refused connection still makes a span and a breadcrumb.
function stubOutsideLookup() {
  const realLookup = dns.lookup;
  dns.lookup = (host, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'function' ? {} : options;
    if (host === 'localhost' || net.isIP(host)) return realLookup(host, opts, cb);
    if (opts.all) return cb(null, [{ address: '127.0.0.1', family: 4 }]);
    return cb(null, '127.0.0.1', 4);
  };
  return () => { dns.lookup = realLookup; };
}

// Span attributes are {value, type} on the wire; a hook may see them bare. Read either.
const attr = (span, key) => {
  const v = span.attributes?.[key];
  return v && typeof v === 'object' && 'value' in v ? v.value : v;
};

test('no planted secret reaches a Sentry envelope', async (t) => {
  sentryModule.initSentry(wrapper);
  // Loaded after the SDK, as the server loads them, so the instrumented modules are the ones it sees.
  const { createCredentialLimiters } = require('../modules/rateLimit');
  const { sendPushToUsers } = require('../services/push.service');
  const { closeRedis } = require('../modules/redis');
  const pool = require('../modules/pool');
  const webPush = require('web-push');

  const redis = await startFakeRedis();
  const restoreLookup = stubOutsideLookup();
  const realQuery = pool.query;
  let server = null;
  // Registered before anything can fail, so a broken run still releases its sockets and handles.
  t.after(async () => {
    server?.close();
    redis.server.close();
    delete process.env.SENTRY_DSN;
    delete process.env.REDIS_URL;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    pool.query = realQuery;
    restoreLookup();
    await closeRedis();
    await realSentry.close(2000);
    sentryModule.initSentry(null);
  });
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const subscriptionKeys = {
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: crypto.randomBytes(16).toString('base64url'),
  };
  pool.query = async () => ({
    rows: PUSH_ENDPOINTS.map((endpoint, i) => ({ id: i + 1, user_id: 7, endpoint, keys: subscriptionKeys })),
  });
  const vapid = webPush.generateVAPIDKeys();
  process.env.REDIS_URL = redis.url;
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
  process.env.VAPID_SUBJECT = 'mailto:ops@example.test';
  const creds = createCredentialLimiters();

  const app = express();
  // The limiters key on req.ip, so the planted forwarded address must be the one Express reports.
  app.set('trust proxy', true);
  app.use(express.json());
  app.post('/boom', () => { throw new Error('envelope test boom'); });
  app.post('/ok', (req, res) => res.json({ ok: true }));
  app.get('/api/draft/board/:token', (req, res) => res.json({ ok: true }));
  app.get('/api/draft/board/:token/activity', () => { throw new Error('envelope test boom'); });
  app.post('/api/planted/register', creds.registerIp, creds.account, (req, res) => res.json({ ok: true }));
  app.post('/api/planted/forgot', creds.forgotEmail, (req, res) => res.json({ ok: true }));
  app.post('/api/planted/push', async (req, res, next) => {
    try {
      await sendPushToUsers([7], { title: 'Planted', body: 'Planted' });
      await axios.get(`https://www.thesportsdb.com/api/v1/json/${SPORTSDB_KEY}/searchplayers.php?p=Planted`).catch(() => {});
      await axios.get('https://api.sleeper.app/v1/state/nfl').catch(() => {});
      throw new Error('envelope test push boom');
    } catch (error) {
      next(error);
    }
  });
  app.use(handleUnhandledError);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const body = JSON.stringify({ email: 'planted-user@example.com', password: 'PASSWORD-SECRET-VALUE', note: 'BODY-SECRET-VALUE' });
  const send = (method, path, payload = body) => new Promise((resolve, reject) => {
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
    req.end(method === 'POST' ? payload : undefined);
  });

  assert.equal(await send('POST', '/boom?season=QUERY-SECRET-VALUE'), 500);
  assert.equal(await send('POST', '/ok?season=QUERY-SECRET-VALUE'), 200);
  // The presenter token (#3566): a 200 span, a 500 event, and the upper-cased path Express routes to the same handler.
  assert.equal(await send('GET', '/api/draft/board/PRESENTER-TOKEN-SECRET-VALUE'), 200);
  assert.equal(await send('GET', '/api/draft/board/PRESENTER-TOKEN-SECRET-VALUE/activity?season=QUERY-SECRET-VALUE'), 500);
  assert.equal(await send('GET', '/API/DRAFT/BOARD/UPPER-TOKEN-SECRET-VALUE/activity'), 500);
  // A Redis command with the IP, the typed name (its second word) and the email in its key (#3718).
  const registerBody = JSON.stringify({ username: 'Dana SecretName', password: 'PASSWORD-SECRET-VALUE' });
  assert.equal(await send('POST', '/api/planted/register', registerBody), 200);
  assert.equal(await send('POST', '/api/planted/forgot'), 200);
  // A push send to each service, a TheSportsDB URL with the key in its path, the Sleeper URL, then an error.
  assert.equal(await send('POST', '/api/planted/push'), 500);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await sentryModule.flushSentry(5000);

  const wire = JSON.stringify(captured);
  const items = captured.flatMap(([, envelopeItems]) => envelopeItems);
  const spans = items
    .filter(([header]) => header.type === 'span')
    .flatMap(([, payload]) => payload.items || [payload]);
  const events = items
    .filter(([header]) => header.type === 'event')
    .map(([, payload]) => payload);
  assert.ok(items.some(([header, payload]) => header.type === 'event' && payload.exception),
    'positive control: an error event was captured');
  assert.ok(wire.includes('http.server'), 'positive control: an http.server span was captured');
  assert.ok(wire.includes('envelope test boom'), 'positive control: the thrown error is the one captured');
  assert.ok(wire.includes('/api/draft/board/:token'), 'positive control: the board route is still named, with the token redacted');

  const redisKeys = redis.commands
    .filter(([name]) => name.toUpperCase() === 'INCR')
    .map(([, key]) => key);
  assert.ok(redisKeys.some((key) => key.includes('203.0.113.7')), 'positive control: Redis received the IP in an INCR');
  assert.ok(redisKeys.some((key) => key.includes('secretname')), 'positive control: Redis received the typed name in an INCR');
  assert.ok(redisKeys.some((key) => key.includes('planted-user@example.com')), 'positive control: Redis received the email in an INCR');
  assert.ok(spans.some((span) => attr(span, 'db.system.name') === 'redis' && attr(span, 'db.operation.name') === 'INCR'),
    'positive control: a redis INCR span was captured');
  assert.ok(spans.some((span) => String(attr(span, 'url.full') ?? '').startsWith('https://api.sleeper.app/v1/state/nfl')),
    'positive control: the Sleeper request kept its span, with its path');
  assert.ok(events.some((event) => (event.breadcrumbs ?? []).some((crumb) => String(crumb.data?.url ?? '').startsWith('https://api.sleeper.app/v1/state/nfl'))),
    'positive control: the Sleeper request kept its breadcrumb on the error thrown after it');

  const leaked = PLANTED.filter((secret) => wire.includes(secret));
  assert.deepEqual(leaked, [], 'planted strings found in a Sentry envelope');
});
