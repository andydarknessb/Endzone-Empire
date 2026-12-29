const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');

// #3719: pg must load after Sentry has instrumented it, or Sentry makes no
// Postgres spans. Every case runs in a child process (process.execPath): a test
// process that has loaded pg cannot show the order. The span-hook cases before the
// stand-ins are the exception: they run in-process, drive the hook with a double,
// and load no pg.

const SERVER_ENTRY = path.join(__dirname, '..', 'server.js');
const WORKER_ENTRY = path.join(__dirname, '..', 'worker.js');
const SENTRY_MODULE = path.join(__dirname, '..', 'modules', 'sentry.js');
const PG_DIR = (path.join(path.dirname(require.resolve('pg')), '..') + path.sep).toLowerCase();

const PLANTED_USER = 'planted-user-3719';
const PLANTED_PASSWORD = 'planted-pass-3719';
const DB_PASSWORD = 'db-pass-3719';

// The child gets no database, Sentry or Redis setting from the developer's shell:
// the test sets exactly what each case needs, so nothing reaches a real database.
function childEnv(extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DATABASE_URL|PG|SENTRY_|REDIS_URL|DB_SSL)/.test(key)) continue;
    env[key] = value;
  }
  return { ...env, NODE_ENV: 'test', JWT_SECRET: 'jwt-secret-3719-test', ...extra };
}

function runChild(code, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', code], {
      // dotenv reads .env from the cwd; server/test has none, so a child cannot refill the keys stripped above.
      cwd: __dirname,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => child.kill(), 90000);
    child.on('error', reject);
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr });
    });
  });
}

function probeLine(stdout) {
  const line = stdout.split('\n').find((text) => text.startsWith('PROBE '));
  return line ? JSON.parse(line.slice('PROBE '.length)) : null;
}

// Requires the entry point with initSentry replaced by a note of whether pg is
// already in require.cache. Both entry points must call it while loading, with pg
// not yet loaded, and pg must be loaded once the entry point is required (the
// positive control: a wrong path to pg would otherwise pass the other two).
function probeCode(entry) {
  return `
    const sentry = require(${JSON.stringify(SENTRY_MODULE)});
    const pgDir = ${JSON.stringify(PG_DIR)};
    const pgLoaded = () => Object.keys(require.cache).some((file) => file.toLowerCase().startsWith(pgDir));
    const seen = { initSentryCalled: false, pgLoadedAtInit: null, pgLoadedAfter: null };
    sentry.initSentry = () => { seen.initSentryCalled = true; seen.pgLoadedAtInit = pgLoaded(); };
    require(${JSON.stringify(entry)});
    seen.pgLoadedAfter = pgLoaded();
    process.stdout.write('PROBE ' + JSON.stringify(seen) + '\\n', () => process.exit(0));
  `;
}

async function probe(entry) {
  const { exitCode, stdout, stderr } = await runChild(probeCode(entry), childEnv());
  assert.equal(exitCode, 0, stderr);
  const seen = probeLine(stdout);
  assert.ok(seen, `no probe line; stdout:\n${stdout}\nstderr:\n${stderr}`);
  return seen;
}

test('server.js calls initSentry before pg is loaded', async () => {
  assert.deepEqual(await probe(SERVER_ENTRY), { initSentryCalled: true, pgLoadedAtInit: false, pgLoadedAfter: true });
});

test('worker.js calls initSentry while it loads, before pg is loaded', async () => {
  assert.deepEqual(await probe(WORKER_ENTRY), { initSentryCalled: true, pgLoadedAtInit: false, pgLoadedAfter: true });
});

// ---- Span hook (#3718, #3719), in-process. The hook is reached through the options
// initSentry hands to the SDK, so a Sentry-shaped double captures it: no network, no pg.
process.env.SENTRY_DSN = 'https://public@example.test/1';
let spanHook = null;
require(SENTRY_MODULE).initSentry({ init: (options) => { spanHook = options.beforeSendSpan; } });
delete process.env.SENTRY_DSN;

const span = (attributes) => ({ name: 'span', status: 'error', attributes: { ...attributes } });

test('a failed Redis span loses its command text and its error message, and keeps its name and status', () => {
  const out = spanHook(span({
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
  const out = spanHook(span({
    'db.system.name': 'postgresql',
    'db.query.text': query,
    'sentry.status.message': 'invalid input syntax for type integer: "planted"',
  }));
  assert.equal(out.attributes['db.query.text'], query);
  assert.ok(!('sentry.status.message' in out.attributes));
});

test('a span with no db system keeps its status message', () => {
  const out = spanHook(span({ 'http.route': '/api/x', 'sentry.status.message': 'invalid_argument' }));
  assert.equal(out.attributes['sentry.status.message'], 'invalid_argument');
});

// ---- Stand-ins: a Postgres wire-protocol server and a Sentry envelope endpoint.

const int32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const cstr = (s) => Buffer.concat([Buffer.from(s, 'utf8'), Buffer.alloc(1)]);
const frame = (type, body = Buffer.alloc(0)) => Buffer.concat([Buffer.from(type, 'ascii'), int32(body.length + 4), body]);
// ErrorResponse fields: severity, SQLSTATE code, message, then a zero terminator.
const errorBody = (code, message) => Buffer.concat([Buffer.from('SERROR\0'), Buffer.from(`C${code}\0`), Buffer.from(`M${message}\0`), Buffer.alloc(1)]);

// Bind message: portal cstring, statement cstring, format codes, then the parameter values.
function bindValues(body) {
  let off = 0;
  const readCstr = () => { const end = body.indexOf(0, off); const text = body.toString('utf8', off, end); off = end + 1; return text; };
  readCstr();
  readCstr();
  off += 2 + 2 * body.readInt16BE(off);
  const count = body.readInt16BE(off);
  off += 2;
  const values = [];
  for (let i = 0; i < count; i++) {
    const len = body.readInt32BE(off);
    off += 4;
    if (len === -1) { values.push(null); continue; }
    values.push(body.toString('utf8', off, off + len));
    off += len;
  }
  return values;
}

// Answers the startup, then parse, bind, describe, execute, sync and simple query
// with no rows. `bound` collects every bound parameter value the client sends. A
// bind that holds `refuse` gets a 22P02 error instead, and the messages after it are
// skipped until sync, as a server does.
function startPgStandIn(bound, refuse = null) {
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    let buf = Buffer.alloc(0);
    let started = false;
    let discarding = false;
    const handle = (type, body) => {
      if (discarding) {
        if (type === 'S') { discarding = false; socket.write(frame('Z', Buffer.from('I'))); }
        return;
      }
      if (type === 'P') socket.write(frame('1'));
      else if (type === 'B') {
        const values = bindValues(body);
        bound.push(...values);
        if (refuse && values.includes(refuse)) {
          socket.write(frame('E', errorBody('22P02', `invalid input syntax for type integer: "${refuse}"`)));
          discarding = true;
        } else socket.write(frame('2'));
      }
      else if (type === 'D') socket.write(frame('n'));
      else if (type === 'E') socket.write(frame('C', cstr('SELECT 0')));
      else if (type === 'S') socket.write(frame('Z', Buffer.from('I')));
      else if (type === 'Q') socket.write(Buffer.concat([frame('C', cstr('SELECT 0')), frame('Z', Buffer.from('I'))]));
      else if (type === 'C') socket.write(frame('3'));
      else if (type === 'X') socket.end();
    };
    const pump = () => {
      if (!started) {
        if (buf.length < 8) return;
        const len = buf.readInt32BE(0);
        if (buf.length < len) return;
        const code = buf.readInt32BE(4);
        buf = buf.subarray(len);
        if (code === 80877103) socket.write('N'); // SSLRequest: no TLS here
        else {
          started = true;
          socket.write(Buffer.concat([frame('R', int32(0)), frame('Z', Buffer.from('I'))]));
        }
        return pump();
      }
      while (buf.length >= 5) {
        const len = buf.readInt32BE(1);
        if (buf.length < 1 + len) return;
        const type = String.fromCharCode(buf[0]);
        const body = buf.subarray(5, 1 + len);
        buf = buf.subarray(1 + len);
        handle(type, body);
      }
    };
    socket.on('data', (chunk) => { buf = Buffer.concat([buf, chunk]); pump(); });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    port: server.address().port,
    close: () => { server.close(); for (const socket of sockets) socket.destroy(); },
  })));
}

// Keeps every envelope body (gunzipped) the SDK posts to the DSN.
function startSentryEndpoint() {
  const bodies = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      let body = Buffer.concat(chunks);
      if (req.headers['content-encoding'] === 'gzip') body = zlib.gunzipSync(body);
      else if (req.headers['content-encoding'] === 'deflate') body = zlib.inflateSync(body);
      bodies.push(body);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    bodies,
    port: server.address().port,
    close: () => { server.close(); server.closeAllConnections(); },
  })));
}

function* walk(node) {
  if (Array.isArray(node)) {
    for (const value of node) yield* walk(value);
  } else if (node && typeof node === 'object') {
    yield node;
    for (const value of Object.values(node)) yield* walk(value);
  }
}

// A span attribute is either a plain value (data) or { value, type } (attributes).
const attr = (node, key) => {
  const value = node[key];
  return value && typeof value === 'object' && 'value' in value ? value.value : value;
};

// The attribute bag of a span: streamed spans carry `attributes`, transaction spans `data`.
const spanBag = (span) => span.attributes ?? span.data;

// Each envelope line is JSON (JSON.stringify writes no raw newline); a binary line fails the parse.
function postgresSpans(bodies) {
  const spans = [];
  for (const body of bodies) {
    for (const line of body.toString('utf8').split('\n')) {
      let parsed;
      try { parsed = JSON.parse(line); } catch { continue; }
      for (const node of walk(parsed)) {
        const bag = spanBag(node);
        if (bag && typeof bag === 'object' && attr(bag, 'db.system.name') === 'postgresql') spans.push(node);
      }
    }
  }
  return spans;
}

function webCode() {
  return `
    const http = require('node:http');
    const { app } = require(${JSON.stringify(SERVER_ENTRY)});
    const sentry = require(${JSON.stringify(SENTRY_MODULE)});
    const server = http.createServer(app).listen(0, '127.0.0.1', () => {
      const body = JSON.stringify({ username: ${JSON.stringify(PLANTED_USER)}, password: ${JSON.stringify(PLANTED_PASSWORD)} });
      const req = http.request({
        host: '127.0.0.1',
        port: server.address().port,
        path: '/api/auth/login',
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
      }, (res) => {
        res.resume();
        res.on('end', async () => {
          server.close();
          await sentry.flushSentry();
          process.stdout.write('PROBE ' + JSON.stringify({ status: res.statusCode }) + '\\n', () => process.exit(0));
        });
      });
      req.end(body);
    });
  `;
}

// One login through the web process, against the stand-in Postgres (refusing the
// planted username when `refuse` is set) and a local Sentry endpoint.
async function runLogin(t, { refuse = null } = {}) {
  const bound = [];
  const pgStandIn = await startPgStandIn(bound, refuse);
  const sentryEndpoint = await startSentryEndpoint();
  t.after(() => { pgStandIn.close(); sentryEndpoint.close(); });

  const databaseUrl = `postgres://endzone_app:${DB_PASSWORD}@127.0.0.1:${pgStandIn.port}/endzone_empire`;
  const { exitCode, stdout, stderr } = await runChild(webCode(), childEnv({
    SENTRY_DSN: `http://public3719@127.0.0.1:${sentryEndpoint.port}/1`,
    SENTRY_TRACES_SAMPLE_RATE: '1',
    REDIS_URL: '',
    DATABASE_URL: databaseUrl,
    DATABASE_URL_RUNTIME: databaseUrl,
  }));
  assert.equal(exitCode, 0, stderr);
  return { bound, stdout, bodies: sentryEndpoint.bodies };
}

function assertNoSecrets(bodies) {
  const sent = bodies.map((body) => body.toString('utf8')).join('\n');
  for (const secret of [PLANTED_USER, PLANTED_PASSWORD, DB_PASSWORD]) {
    assert.ok(!sent.includes(secret), `a secret reached Sentry: ${secret}`);
  }
}

test('the web process records Postgres spans for a sampled request, with no parameter value or password in them', { timeout: 120000 }, async (t) => {
  const { bound, stdout, bodies } = await runLogin(t);
  assert.deepEqual(probeLine(stdout), { status: 401 }, stdout);

  const queries = postgresSpans(bodies)
    .map((span) => attr(spanBag(span), 'db.query.text'))
    .filter((text) => typeof text === 'string');
  assert.ok(
    queries.some((text) => /\busers\b/.test(text) && text.includes('$1')),
    `no Postgres span names users with $1; queries: ${JSON.stringify(queries)}`
  );
  assertNoSecrets(bodies);
  assert.ok(bound.includes(PLANTED_USER), 'positive control: the stand-in received the planted username as a bound value');
});

// A failed query copies the raw Postgres error into sentry.status.message, and a
// 22P02 quotes the bound value: the span must keep its error status and lose the message.
test('a failed Postgres query keeps its span and drops the raw error message, which can quote a bound value', { timeout: 120000 }, async (t) => {
  const { bound, stdout, bodies } = await runLogin(t, { refuse: PLANTED_USER });
  assert.deepEqual(probeLine(stdout), { status: 400 }, stdout);

  const failed = postgresSpans(bodies).filter((span) => span.status === 'error'
    && /\busers\b/.test(attr(spanBag(span), 'db.query.text') ?? ''));
  assert.ok(failed.length > 0, 'positive control: no failed span naming users was sent');
  for (const span of postgresSpans(bodies)) {
    assert.ok(!('sentry.status.message' in spanBag(span)), 'a Postgres span carries sentry.status.message');
  }
  assertNoSecrets(bodies);
  assert.ok(bound.includes(PLANTED_USER), 'positive control: the stand-in received the planted username as a bound value');
});
