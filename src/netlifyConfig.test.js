/**
 * Pin that the production API origin is allowed by connect-src, so a CSP
 * tightening cannot silently turn every API read into a hard network error.
 */
const fs = require('fs');
const path = require('path');

const toml = fs.readFileSync(path.join(__dirname, '..', 'netlify.toml'), 'utf8');

test("netlify.toml's CSP connect-src allows the production API origin the page fetches from", () => {
  const apiOrigin = /REACT_APP_API_ORIGIN\s*=\s*"([^"]+)"/.exec(toml)[1];
  const csp = /Content-Security-Policy\s*=\s*"([^"]+)"/.exec(toml)[1];
  const connectSrc = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src '));
  expect(connectSrc).toBeDefined();
  expect(connectSrc.split(/\s+/)).toContain(apiOrigin);
});

// A DSN's ingest host is o<org>.ingest[.region].sentry.io; a CSP wildcard matches any subdomain depth.
test("netlify.toml's CSP connect-src allows Sentry's ingest hosts, or the browser drops every error event", () => {
  const csp = /Content-Security-Policy\s*=\s*"([^"]+)"/.exec(toml)[1];
  const connectSrc = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src '));
  expect(connectSrc).toBeDefined();
  expect(connectSrc.split(/\s+/)).toContain('https://*.sentry.io');
});

test('netlify.toml keeps /service-worker.js uncached (Cache-Control: no-cache) so a new worker is picked up', () => {
  expect(toml).toMatch(/for = "\/service-worker\.js"[\s\S]*?Cache-Control = "no-cache"/);
});

// #stale-asset: a missing hashed asset must 404, not fall through to the SPA
// rewrite that answers index.html with 200 under the year-long immutable cache
// /static/* carries. Netlify applies redirect rules in order and, unforced,
// only when no file exists, so the /static/* 404 must come before /*.
test('netlify.toml answers a missing /static/* asset 404 before the SPA fallback can serve index.html', () => {
  const rules = toml.split('[[redirects]]').slice(1).map((block) => ({
    from: (/from\s*=\s*"([^"]+)"/.exec(block) || [])[1],
    status: Number((/status\s*=\s*(\d+)/.exec(block) || [])[1]),
    force: /force\s*=\s*true/.test(block),
  }));
  const staticRule = rules.findIndex((r) => r.from === '/static/*');
  const spaRule = rules.findIndex((r) => r.from === '/*');
  expect(staticRule).toBeGreaterThanOrEqual(0);
  expect(rules[staticRule].status).toBe(404);
  expect(rules[staticRule].force).toBe(false);
  expect(staticRule).toBeLessThan(spaRule);
});

// #3494: CI built without the production REACT_APP_* variables, so check:bundle measured a bundle smaller than Netlify's.
test("ci.yml's build step sets the production REACT_APP_* variables and a Sentry DSN, so check:bundle measures what ships", () => {
  const ci = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
  const productionBlock = toml.split('[context.production.environment]')[1].split(/\n(?=\[)/)[0];
  const pairs = [...productionBlock.matchAll(/^\s*(REACT_APP_\w+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]);
  expect(pairs.length).toBeGreaterThan(0);

  const lines = ci.split(/\r?\n/);
  const start = lines.indexOf('      - run: npm run build');
  expect(start).toBeGreaterThanOrEqual(0);
  const next = lines.findIndex((line, i) => i > start && line.startsWith('      - '));
  const step = lines.slice(start, next < 0 ? undefined : next).map((line) => line.trim());
  for (const [key, value] of pairs) expect(step).toContain(`${key}: "${value}"`);

  const dsn = /^REACT_APP_SENTRY_DSN: "([^"]+)"$/m.exec(step.join('\n'));
  expect(dsn).not.toBeNull();
  expect(dsn[1]).toMatch(/^https:\/\/[0-9a-f]+@o\d+\.ingest\.(us\.)?sentry\.io\/\d+$/);
});

// #3525: a push build of main publishes ahead of the API, so `ignore` cancels it. Only the production context holds the key:
// Netlify never applies `ignore` to a build hook's build, and that build is the one that must publish.
test('netlify.toml cancels push builds of main with ignore in [context.production] alone, never in [build]', () => {
  const header = /^\[context\.production\]\s*$/m.exec(toml);
  expect(header).not.toBeNull();
  const productionTable = toml.slice(header.index + header[0].length).split(/\n(?=\[)/)[0];
  const keys = productionTable.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  expect(keys).toEqual(['ignore = "exit 0"']);
  expect(toml.match(/^\s*ignore\s*=/gm)).toHaveLength(1);

  const buildTable = toml.split(/^\[build\]\s*$/m)[1].split(/\n(?=\[)/)[0];
  expect(buildTable).not.toMatch(/^\s*ignore\s*=/m);
});
