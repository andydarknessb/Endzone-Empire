#!/usr/bin/env node
/**
 * Wait for Netlify's production client build of the promoted commit (#3498).
 *
 * Why this exists: the client build hook answers 200 as soon as Netlify accepts
 * the POST, whatever the build then does. A failed production build (the bundle
 * guard, #3494) left the client on the previous build while the deploy run
 * reported success. The API side already waits on Render (wait-for-render-deploy.js);
 * this is the client side.
 *
 * What it does: polls the site's deploy list, which is readable without a token,
 * and selects the production deploy of --sha created at or after --since (the
 * hook POST time, less 60 s of clock skew). The newest such deploy decides:
 *   - `ready` with `published_at` exits 0; a ready deploy without it is not live, so it keeps waiting;
 *   - `error` exits 1 within one poll, naming the id, state, commit and the build log
 *     (under admin_url), and error_message when the entry carries one;
 *   - anything else keeps waiting, and exits 1 at the ceiling with the last state.
 *
 * Deliberate limits: a deploy of the sha from before the hook is ignored, so an
 * earlier failed build cannot fail a later rebuild that succeeds. Deploy previews
 * and other shas are ignored. A failed call or malformed body is one spent poll.
 * fetch, sleep and the clock are injected, as in wait-for-render-deploy.js.
 */

// The Netlify site id for the production client (endzone-empire).
const SITE_ID = 'ea3367a7-ed0d-425c-94a5-1171c892d8bb';
const API = 'https://api.netlify.com/api/v1';
const PER_PAGE = 20;
const SKEW_MS = 60 * 1000;
const MINUTE = 60 * 1000;

// The newest production deploy of the sha created since the hook decides.
function selectDeploy(page, sha, sinceMs) {
  if (!Array.isArray(page)) return null;
  const matches = page.filter(
    (d) => d && d.context === 'production' && d.commit_ref === sha && Date.parse(d.created_at) >= sinceMs - SKEW_MS,
  );
  matches.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return matches[0] ?? null;
}

// No token: the list is public, and the Authorization header is deliberately absent.
async function fetchDeploys({ fetch, siteId, log }) {
  const url = `${API}/sites/${siteId}/deploys?per_page=${PER_PAGE}`;
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      log(`deploys API returned HTTP ${res.status}; counting as one spent poll`);
      return [];
    }
    const body = await res.json();
    if (!Array.isArray(body)) {
      log('deploys API body was not an array; counting as one spent poll');
      return [];
    }
    return body;
  } catch (err) {
    log(`deploys API call failed (${err.message}); counting as one spent poll`);
    return [];
  }
}

function failureText(deploy) {
  const lines = [
    `Netlify production deploy ${deploy.id} of ${deploy.commit_ref} ended in ${deploy.state}`,
    `build log: ${deploy.admin_url}/deploys/${deploy.id}`,
  ];
  if (deploy.error_message) lines.push(`error_message: ${deploy.error_message}`);
  return lines.join('\n');
}

function defaultIo() {
  return {
    fetch: (...args) => fetch(...args),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    log: (m) => console.log(m),
  };
}

// Returns 0 (ready at the sha) or 1 (error, or the ceiling passed). Never throws for an expected outcome.
async function waitForNetlifyDeploy(opts, io = defaultIo()) {
  const { siteId, sha, sinceMs, ceilingMs, intervalMs } = opts;
  const { log, now, sleep } = io;
  const start = now();
  let last = 'none';
  for (let attempt = 1; ; attempt += 1) {
    const elapsedS = Math.round((now() - start) / 1000);
    const deploy = selectDeploy(await fetchDeploys({ fetch: io.fetch, siteId, log }), sha, sinceMs);
    if (deploy) {
      last = deploy.state;
      if (deploy.state === 'ready' && deploy.published_at) {
        log(`attempt ${attempt}: production deploy ${deploy.id} of ${sha} is ready and published`);
        return 0;
      }
      if (deploy.state === 'error') {
        log(failureText(deploy));
        return 1;
      }
      if (deploy.state === 'ready') {
        // Auto-publish can be locked: the build is ready but never goes live, so keep polling.
        last = 'ready (not published)';
        log(`attempt ${attempt} (${elapsedS}s): production deploy ${deploy.id} is ready but not published; still waiting`);
      } else {
        log(`attempt ${attempt} (${elapsedS}s): production deploy ${deploy.id} state=${deploy.state}`);
      }
    } else {
      log(`attempt ${attempt} (${elapsedS}s): no production deploy of ${sha} since the hook yet`);
    }
    if (now() - start >= ceilingMs) {
      log(`ceiling of ${Math.round(ceilingMs / 1000)}s reached; last observed state=${last}`);
      return 1;
    }
    await sleep(intervalMs);
  }
}

// A value flag (`--x v`) takes the next token; a flag with no value parses as `true`.
function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

// A missing flag takes the fallback, or throws when there is none. A flag with no value, an empty or
// non-numeric value, or a non-positive one throws rather than becoming a hot poll loop.
function numFlag(args, name, fallback) {
  const raw = args[name];
  if (raw === undefined) {
    if (fallback === undefined) throw new Error(`--${name} is required`);
    return fallback;
  }
  const n = Number(raw);
  if (raw === true || !Number.isFinite(n) || n <= 0) throw new Error(`--${name} must be a positive number`);
  return n;
}

async function main({ argv = process.argv.slice(2), env = process.env, io } = {}) {
  const args = parseArgs(argv);
  const sha = args.sha || env.GITHUB_SHA;
  if (!sha) throw new Error('--sha or GITHUB_SHA is required');
  return waitForNetlifyDeploy(
    {
      siteId: typeof args.site === 'string' ? args.site : SITE_ID,
      sha,
      sinceMs: numFlag(args, 'since'),
      ceilingMs: numFlag(args, 'ceiling-ms', 10 * MINUTE),
      intervalMs: numFlag(args, 'interval-ms', 15 * 1000),
    },
    io,
  );
}

if (require.main === module) {
  main().then(
    (exitCode) => {
      process.exitCode = exitCode;
    },
    (err) => {
      console.error(err.message);
      process.exitCode = 1;
    },
  );
}

module.exports = { SITE_ID, selectDeploy, fetchDeploys, waitForNetlifyDeploy, main };
