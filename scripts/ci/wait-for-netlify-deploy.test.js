const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SITE_ID, selectDeploy, waitForNetlifyDeploy, main } = require('./wait-for-netlify-deploy');

// The commit the run promoted, the commit an earlier build of another sha
// shipped, and the time the client build hook was POSTed.
const WANT = 'sha-new-1234567';
const OTHER = 'sha-old-7654321';
const HOOK_AT = Date.parse('2026-12-17T12:30:00Z');
const AFTER = '2026-12-17T12:30:20Z';
const BEFORE = '2026-12-17T12:12:00Z';
const PUBLISHED = '2026-12-17T12:31:00Z';
const ADMIN_URL = 'https://app.netlify.com/projects/endzone';

const deploy = (overrides) => ({
  id: 'd-1',
  state: 'building',
  context: 'production',
  commit_ref: WANT,
  created_at: AFTER,
  published_at: null,
  admin_url: ADMIN_URL,
  deploy_url: 'https://fixture--endzone.netlify.app',
  ...overrides,
});

// ---------------------------------------------------------------------------
// Deterministic harness: fetch, sleep and now are injected. sleep only moves a
// fake clock, so a 10-minute ceiling runs in microseconds. `pages` is the
// deploys-list response per poll; a spec is an array (JSON body) or one of
// 'THROW' (fetch rejects), 'HTTP500' (res.ok false) or 'MALFORMED' (200 with a
// non-array body). The last entry repeats.
// ---------------------------------------------------------------------------
function toResponse(spec) {
  if (spec === 'THROW') throw new Error('network down');
  if (spec === 'HTTP500') return { ok: false, status: 500 };
  if (spec === 'MALFORMED') return { ok: true, async json() { return { not: 'an array' }; } };
  return { ok: true, async json() { return spec; } };
}

function harness({ pages, intervalMs = 15000, ceilingMs = 10 * 60 * 1000 }) {
  const logs = [];
  const calls = [];
  let clock = 0;
  const io = {
    async fetch(url, opts) {
      calls.push({ url: String(url), opts });
      return toResponse(pages[Math.min(calls.length - 1, pages.length - 1)]);
    },
    async sleep(ms) {
      clock += ms;
    },
    now() {
      return clock;
    },
    log: (m) => logs.push(String(m)),
  };
  return { io, logs, calls, intervalMs, ceilingMs, clock: () => clock, polls: () => calls.length };
}

function run(h, extra = {}) {
  return waitForNetlifyDeploy(
    { siteId: SITE_ID, sha: WANT, sinceMs: HOOK_AT, ceilingMs: h.ceilingMs, intervalMs: h.intervalMs, ...extra },
    h.io,
  );
}

test('a production deploy of the sha built after the hook: building, then ready, exits 0', async () => {
  const h = harness({ pages: [[deploy({ state: 'building' })], [deploy({ state: 'ready', published_at: PUBLISHED })]] });
  assert.equal(await run(h), 0);
  assert.equal(h.polls(), 2);
});

test('an error production deploy fails the run within one poll, naming id, state and the deploy build-log link', async () => {
  const h = harness({ pages: [[deploy({ id: 'd-err', state: 'error' })]] });
  assert.equal(await run(h), 1);
  assert.equal(h.polls(), 1, 'failed fast: no sleep');
  const text = h.logs.join('\n');
  assert.match(text, /d-err/);
  assert.match(text, /error/);
  assert.ok(text.includes(`${ADMIN_URL}/deploys/d-err`), 'links the deploy, not the site');
  assert.ok(text.includes(`of ${WANT}`), 'names the commit the deploy was built from');
});

test('an error deploy prints its error_message when the entry carries one', async () => {
  const h = harness({ pages: [[deploy({ state: 'error', error_message: 'check:bundle over budget' })]] });
  assert.equal(await run(h), 1);
  assert.ok(h.logs.some((l) => l.includes('check:bundle over budget')));
});

test('a deploy that stays building to the ceiling exits 1, naming the last state', async () => {
  const h = harness({ pages: [[deploy({ state: 'building' })]], ceilingMs: 30000 });
  assert.equal(await run(h), 1);
  assert.ok(h.logs.some((l) => /ceiling/i.test(l) && /building/.test(l)));
});

test('a ready deploy without published_at keeps waiting and fails at the ceiling', async () => {
  const h = harness({ pages: [[deploy({ id: 'd-locked', state: 'ready', published_at: null })]], ceilingMs: 30000 });
  assert.equal(await run(h), 1);
  assert.ok(h.polls() > 1, 'kept polling');
  assert.ok(h.logs.some((l) => /d-locked/.test(l) && /ready but not published/.test(l)));
  assert.ok(h.logs.some((l) => /ceiling/i.test(l) && l.includes('ready (not published)')));
});

test('a ready deploy that gains published_at on a later poll exits 0', async () => {
  const h = harness({
    pages: [[deploy({ state: 'ready', published_at: null })], [deploy({ state: 'ready', published_at: PUBLISHED })]],
  });
  assert.equal(await run(h), 0);
  assert.equal(h.polls(), 2);
});

test('an error of the sha from before the hook does not fail a later ready rebuild', async () => {
  const early = deploy({ id: 'd-early', state: 'error', created_at: BEFORE });
  const h = harness({ pages: [[early], [deploy({ id: 'd-late', state: 'ready', published_at: PUBLISHED }), early]] });
  assert.equal(await run(h), 0);
  assert.equal(h.polls(), 2);
});

test('a ready production deploy of another sha does not end the wait', async () => {
  const h = harness({ pages: [[deploy({ commit_ref: OTHER, state: 'ready', published_at: PUBLISHED })]], ceilingMs: 30000 });
  assert.equal(await run(h), 1);
});

test('a ready deploy-preview of the sha does not end the wait', async () => {
  const h = harness({ pages: [[deploy({ context: 'deploy-preview', state: 'ready', published_at: PUBLISHED })]], ceilingMs: 30000 });
  assert.equal(await run(h), 1);
});

test('a transient HTTP error or malformed body is one spent poll, not the verdict', async () => {
  const h = harness({ pages: ['HTTP500', 'MALFORMED', [deploy({ state: 'ready', published_at: PUBLISHED })]] });
  assert.equal(await run(h), 0);
  assert.equal(h.polls(), 3);
});

test('polls the site deploys list with per_page and sends no Authorization header', async () => {
  const h = harness({ pages: [[deploy({ state: 'ready', published_at: PUBLISHED })]] });
  await run(h);
  assert.equal(h.calls[0].url, `https://api.netlify.com/api/v1/sites/${SITE_ID}/deploys?per_page=20`);
  assert.doesNotMatch(JSON.stringify(h.calls[0].opts ?? {}), /authorization/i);
});

test('selectDeploy: production deploys of the sha from 60 s before the hook on; the newest decides', () => {
  const page = [
    deploy({ id: 'early', state: 'error', created_at: BEFORE }),
    deploy({ id: 'skew', state: 'ready', created_at: '2026-12-17T12:29:30Z' }),
    deploy({ id: 'other', commit_ref: OTHER }),
    deploy({ id: 'preview', context: 'deploy-preview' }),
    null,
    {},
  ];
  assert.equal(selectDeploy(page, WANT, HOOK_AT).id, 'skew');
  const outside = [deploy({ id: 'outside', created_at: new Date(HOOK_AT - 61 * 1000).toISOString() })];
  assert.equal(selectDeploy(outside, WANT, HOOK_AT), null, 'a deploy 61 s before the hook is outside the skew window');
  const two = [
    deploy({ id: 'first', state: 'ready', created_at: AFTER }),
    deploy({ id: 'newer', state: 'error', created_at: '2026-12-17T12:31:00Z' }),
  ];
  assert.equal(selectDeploy(two, WANT, HOOK_AT).id, 'newer');
  assert.equal(selectDeploy(null, WANT, HOOK_AT), null);
});

test('main: --since is required and must be a positive number', async () => {
  await assert.rejects(main({ argv: ['--sha', WANT], env: {} }), /since/);
  await assert.rejects(main({ argv: ['--sha', WANT, '--since'], env: {} }), /since/);
  await assert.rejects(main({ argv: ['--sha', WANT, '--since', ''], env: {} }), /since/);
});

test('main: --sha is required', async () => {
  await assert.rejects(main({ argv: ['--since', String(HOOK_AT)], env: {} }), /sha/i);
});

test('main: parses --since, --site and the ceiling, and returns the poll exit code', async () => {
  const h = harness({ pages: [[deploy({ state: 'ready', published_at: PUBLISHED })]] });
  const code = await main({
    argv: ['--sha', WANT, '--since', String(HOOK_AT), '--site', 'site-x', '--ceiling-ms', '600000', '--interval-ms', '15000'],
    env: {},
    io: h.io,
  });
  assert.equal(code, 0);
  assert.match(h.calls[0].url, /sites\/site-x\/deploys/);
});

// Guard on the workflow text, as the #2763 guard does: no YAML parser is a dependency.
test('deploy.yml: the trigger step stamps the POST time before the hook; the wait runs after it, skipped on worker_only', () => {
  const yml = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'deploy.yml'), 'utf8');
  const trigger = yml.indexOf('- name: Trigger production client build');
  const wait = yml.indexOf('- name: Wait for production client deploy', trigger);
  const verify = yml.indexOf('- name: Verify production readiness', trigger);
  assert.notEqual(trigger, -1, 'deploy.yml has the client build step');
  assert.ok(wait > trigger && wait < verify, 'the wait step sits between the trigger and Verify steps');

  const at = (lines, re) => lines.findIndex((line) => re.test(line));
  const triggerLines = yml.slice(trigger, wait).split('\n');
  const stamp = at(triggerLines, /^\s*echo "NETLIFY_HOOK_POSTED_AT=\$\(date \+%s%3N\)" >> "\$GITHUB_ENV"\s*$/);
  const post = at(triggerLines, /^\s*curl .*--request POST "\$NETLIFY_HOOK"/);
  assert.notEqual(stamp, -1, 'the trigger step writes the POST time to GITHUB_ENV');
  assert.ok(stamp < post, 'the POST time is stamped before the hook is posted');

  const waitLines = yml.slice(wait, verify).split('\n');
  assert.ok(at(waitLines, /^\s*node scripts\/ci\/wait-for-netlify-deploy\.js/) !== -1, 'the wait step runs the script');
  assert.ok(at(waitLines, /^\s*--since "\$NETLIFY_HOOK_POSTED_AT"\s*\\?\s*$/) !== -1, 'the wait step passes the POST time');
  assert.ok(at(waitLines, /^\s*if: \$\{\{ !inputs\.worker_only \}\}\s*$/) !== -1, 'worker_only runs skip the wait');
});
