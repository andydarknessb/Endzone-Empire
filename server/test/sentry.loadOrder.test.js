const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');

// #3719: pg must load after Sentry has instrumented it, or Sentry makes no
// Postgres spans. Every case runs in a child process (process.execPath): a test
// process that has loaded pg cannot show the order.

const REPO_ROOT = path.join(__dirname, '..', '..');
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
      cwd: REPO_ROOT,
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
// not yet loaded.
function probeCode(entry) {
  return `
    const sentry = require(${JSON.stringify(SENTRY_MODULE)});
    const pgDir = ${JSON.stringify(PG_DIR)};
    const pgLoaded = () => Object.keys(require.cache).some((file) => file.toLowerCase().startsWith(pgDir));
    const seen = { initSentryCalled: false, pgLoadedAtInit: null };
    sentry.initSentry = () => { seen.initSentryCalled = true; seen.pgLoadedAtInit = pgLoaded(); };
    require(${JSON.stringify(entry)});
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
  assert.deepEqual(await probe(SERVER_ENTRY), { initSentryCalled: true, pgLoadedAtInit: false });
});

test('worker.js calls initSentry while it loads, before pg is loaded', async () => {
  assert.deepEqual(await probe(WORKER_ENTRY), { initSentryCalled: true, pgLoadedAtInit: false });
});

// ---- Stand-ins: a Postgres wire-protocol server and a Sentry envelope endpoint.

const int32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const cstr = (s) => Buffer.concat([Buffer.from(s, 'utf8'), Buffer.alloc(1)]);
const frame = (type, body = Buffer.alloc(0)) => Buffer.concat([Buffer.from(type, 'ascii'), int32(body.length + 4), body]);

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
// with no rows. `bound` collects every bound parameter value the client sends.
function startPgStandIn(bound) {
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    let buf = Buffer.alloc(0);
    let started = false;
    const handle = (type, body) => {
      if (type === 'P') socket.write(frame('1'));
      else if (type === 'B') { bound.push(...bindValues(body)); socket.write(frame('2')); }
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

// Splits an envelope into its items: a header line, then the payload (length-framed or one line).
function envelopeItems(body) {
  const items = [];
  let pos = body.indexOf(10) + 1;
  while (pos < body.length) {
    const end = body.indexOf(10, pos);
    const lineEnd = end === -1 ? body.length : end;
    const line = body.toString('utf8', pos, lineEnd);
    pos = lineEnd + 1;
    if (!line.trim()) continue;
    const header = JSON.parse(line);
    let payload;
    if (typeof header.length === 'number') {
      payload = body.subarray(pos, pos + header.length);
      pos += header.length + 1;
    } else {
      const next = body.indexOf(10, pos);
      const stop = next === -1 ? body.length : next;
      payload = body.subarray(pos, stop);
      pos = stop + 1;
    }
    items.push(payload.toString('utf8'));
  }
  return items;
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

function postgresSpans(bodies) {
  const spans = [];
  for (const body of bodies) {
    for (const payload of envelopeItems(body)) {
      let parsed;
      try { parsed = JSON.parse(payload); } catch { continue; }
      for (const node of walk(parsed)) {
        if (attr(node, 'db.system.name') === 'postgresql') spans.push(node);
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

test('the web process records Postgres spans for a sampled request, with no parameter value or password in them', { timeout: 120000 }, async (t) => {
  const bound = [];
  const pgStandIn = await startPgStandIn(bound);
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
  assert.deepEqual(probeLine(stdout), { status: 401 }, stdout);

  const queries = postgresSpans(sentryEndpoint.bodies)
    .map((span) => attr(span, 'db.query.text'))
    .filter((text) => typeof text === 'string');
  assert.ok(
    queries.some((text) => /\busers\b/.test(text) && text.includes('$1')),
    `no Postgres span names users with $1; queries: ${JSON.stringify(queries)}`
  );

  const sent = sentryEndpoint.bodies.map((body) => body.toString('utf8')).join('\n');
  for (const secret of [PLANTED_USER, PLANTED_PASSWORD, DB_PASSWORD]) {
    assert.ok(!sent.includes(secret), `a secret reached Sentry: ${secret}`);
  }
  assert.ok(bound.includes(PLANTED_USER), 'positive control: the stand-in received the planted username as a bound value');
});
