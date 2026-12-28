/**
 * A reload paints the last visit from the device copy before any API response (ADR 0074, spec #3633). Route-mocked
 * like the other Power rankings specs: the Power rankings fixture (fixtures/wave5PowerRankingsFixtures.ts) answers the
 * reads, and this spec answers the session refresh itself, since the layout-guard catch-all would 500 it. The 500 ms
 * figure is measured on the perf harness, not here: this guard is logical, not timed, so it holds responses and asserts order.
 */
import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import { json } from './fixtures/jsonRoute';
import { DASHBOARD_URL, LEAGUE_ID, VIEWER_TEAM_ID } from './fixtures/layoutGuardFixtures';
import { POWER_RANKINGS_URL, setupPowerRankingsFixture } from './fixtures/wave5PowerRankingsFixtures';

const REFRESH = '/api/auth/refresh';
const USER = '/api/user';
const LEAGUE = `/api/league/${LEAGUE_ID}`;
const RANKINGS = `/api/scoring/league/${LEAGUE_ID}/power-rankings`;
const STANDINGS = `/api/scoring/league/${LEAGUE_ID}/standings`;
const TOKEN = 'e2e-access-token';
const RENAMED = 'Renamed After Reload';

type RankingsBody = {
  season: number;
  week: number;
  viewerTeamId: number;
  data: { computedAt: string; runs: number; rankings: Array<{ teamId: number; name: string }> };
};
type Seen = { method: string; pathname: string; authorization: string | null };
type State = {
  held: boolean;
  gate: Promise<void>;
  release: () => void;
  refreshStatus: number;
  rankingsBody: RankingsBody | null;
  seen: Seen[];
};

// Registered after the fixture, so it runs first. While `held`, every API request waits on the gate.
async function openWithSession(page: Page): Promise<State> {
  await setupPowerRankingsFixture(page, 'dark');
  await page.setViewportSize({ width: 1280, height: 800 });
  const state: State = {
    held: false,
    gate: Promise.resolve(),
    release: () => {},
    refreshStatus: 200,
    rankingsBody: null,
    seen: [],
  };
  await page.route('**/api/**', async (route: Route) => {
    const request = route.request();
    const method = request.method();
    const { pathname } = new URL(request.url());
    const authorization = request.headers()['authorization'] ?? null;
    state.seen.push({ method, pathname, authorization });
    if (state.held) await state.gate;
    if (method === 'POST' && pathname === REFRESH) {
      return state.refreshStatus === 200
        ? json(route, 200, { token: TOKEN, user: { id: 41, username: 'layout-guard-viewer' } })
        : json(route, state.refreshStatus, { error: 'refused' });
    }
    // A real server refuses a bare request once the session is gone; the fixture would answer it 200.
    if (state.refreshStatus !== 200 && method === 'GET' && authorization === null) {
      return json(route, 401, { error: 'unauthorized' });
    }
    if (method === 'GET' && pathname === RANKINGS && state.rankingsBody) {
      return json(route, 200, state.rankingsBody);
    }
    return route.fallback();
  });
  return state;
}

const rawDeviceKeys = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('ee:device:')));

// Keys without their build segment, so the expectations hold whatever hash the compile carries.
const deviceKeys = async (page: Page) => (await rawDeviceKeys(page)).map((key) => key.replace(/^ee:device:[^:]*:/, ''));

// The parsed copy for one set of key parts (bare JSON, e.g. '["league","4200"]'), from whichever build wrote it; null when none.
const deviceCopy = (page: Page, parts: string) =>
  page.evaluate((suffix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('ee:device:') && k.endsWith(`:${suffix}`));
    const raw = key == null ? null : localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  }, parts);

const sessionHint = (page: Page) => page.evaluate(() => localStorage.getItem('endzone_session_hint'));

// The mark the app writes on login: any non-empty value but an older bundle's '1'.
const isSessionMark = (hint: string | null) => hint != null && hint !== '' && hint !== '1';

const isRefresh = (s: Seen) => s.method === 'POST' && s.pathname === REFRESH;

test('a reload paints the last visit before any API response, then takes the new figures', async ({ page }) => {
  const state = await openWithSession(page);
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(RANKINGS));
  await page.goto(POWER_RANKINGS_URL);
  const firstBody = (await (await firstResponse).json()) as RankingsBody;
  const oldName = firstBody.data.rankings.find((r) => r.teamId === VIEWER_TEAM_ID)?.name ?? '';
  expect(oldName, 'the viewer is in the first response').not.toBe('');

  const rows = page.locator('[data-testid^="power-ranking-row-"]');
  const viewerRow = page.getByTestId(`power-ranking-row-${VIEWER_TEAM_ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Power Rankings' })).toBeVisible();
  await expect(rows).toHaveCount(4);
  await expect(viewerRow).toContainText(oldName);

  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    '["league","4200"]',
    '["power-rankings","4200"]',
    '["standings","4200"]',
  ]));
  // Standings are read under the week-less key, so no copy is keyed by a week.
  expect((await deviceKeys(page)).filter((k) => k.startsWith('["standings","4200",')), 'no week-keyed standings copy').toEqual([]);
  const builds = new Set((await rawDeviceKeys(page)).map((key) => /^ee:device:([^:]*):/.exec(key)?.[1]));
  expect(builds.size, 'every device copy carries the same build segment').toBe(1);
  const [build] = builds;
  expect(build, 'the build segment is not the dev-server placeholder').not.toBe('dev');
  expect(build, 'the build segment is a hex hash').toMatch(/^[0-9a-f]{8,}$/);
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);
  const mark = await sessionHint(page);

  // Hold every API response on the reload, and answer the rankings with a renamed viewer.
  const renamed = structuredClone(firstBody);
  for (const r of renamed.data.rankings) if (r.teamId === VIEWER_TEAM_ID) r.name = RENAMED;
  state.rankingsBody = renamed;
  state.gate = new Promise<void>((resolve) => { state.release = () => resolve(); });
  state.held = true;
  state.seen = [];
  await page.reload();

  // While held: the rows come from the device copy, and no API response has been delivered.
  await expect(viewerRow).toContainText(oldName);
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId('page-skeleton')).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect.poll(() => state.seen.some(isRefresh)).toBe(true);

  // Release: the new figures land and replace the copy's name.
  state.held = false;
  state.release();
  await expect(viewerRow).toContainText(RENAMED);
  await expect(viewerRow).not.toContainText(oldName);
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, '["power-rankings","4200"]')) as { data: RankingsBody } | null;
    return copy?.data.data.rankings.find((r) => r.teamId === VIEWER_TEAM_ID)?.name;
  }).toBe(RENAMED);

  // One refresh, then each read once, each carrying the bearer token. No other request goes out bare.
  await expect.poll(() => state.seen.some((s) => s.method === 'GET' && s.pathname === STANDINGS)).toBe(true);
  expect(state.seen.filter(isRefresh), 'session refreshes after the reload').toHaveLength(1);
  for (const path of [USER, LEAGUE, RANKINGS, STANDINGS]) {
    const gets = state.seen.filter((s) => s.method === 'GET' && s.pathname === path);
    expect(gets.map((s) => s.authorization), `GETs of ${path} and their Authorization`).toEqual([`Bearer ${TOKEN}`]);
  }
  expect(state.seen.filter((s) => !isRefresh(s) && s.authorization === null), 'requests sent without Authorization').toEqual([]);
  expect(await sessionHint(page), 'the refresh keeps the session mark').toBe(mark);
});

test('a refused session on reload ends at the login screen and leaves no device copy', async ({ page }) => {
  const state = await openWithSession(page);
  await page.goto(POWER_RANKINGS_URL);
  await expect(page.locator('[data-testid^="power-ranking-row-"]')).toHaveCount(4);
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    '["power-rankings","4200"]',
    'viewer',
  ]));

  state.refreshStatus = 401;
  state.seen = [];
  await page.reload();

  await expect(page.getByText('Log in to continue to this page.')).toBeVisible();
  // Reads behind a refused refresh never go out, so any read that did would have no Authorization header.
  const bareReads = state.seen.filter((s) => s.method === 'GET' && !s.pathname.startsWith('/api/auth/') && s.authorization === null);
  expect(bareReads, 'reads sent without Authorization after the refused refresh').toEqual([]);
  expect(state.seen.filter(isRefresh).length, 'session refreshes after the refused one').toBeLessThanOrEqual(2);
  await expect(page.locator('[data-testid^="power-ranking-row-"]')).toHaveCount(0);
  await expect.poll(() => deviceKeys(page)).toEqual([]);
  await expect.poll(() => sessionHint(page)).toBeNull();
});

test('a page that has not opted in does not paint from the device', async ({ page }) => {
  const state = await openWithSession(page);
  await page.goto(POWER_RANKINGS_URL);
  await expect(page.locator('[data-testid^="power-ranking-row-"]')).toHaveCount(4);
  await expect.poll(() => deviceKeys(page)).toContain('["league","4200"]');

  // Hold every response, then hard-load the league dashboard (about:blank first, so the next goto is a full load).
  state.gate = new Promise<void>((resolve) => { state.release = () => resolve(); });
  state.held = true;
  await page.goto('about:blank');
  await page.goto(DASHBOARD_URL);

  // The dashboard's loaded body (dashboard-main) only mounts once the league row has landed; its loading state shows meanwhile.
  await expect(page.getByTestId('dashboard-loading')).toBeVisible();
  await expect(page.getByTestId('dashboard-main')).toHaveCount(0);

  state.held = false;
  state.release();
  await expect(page.getByTestId('dashboard-main')).toBeVisible();
});

test("an older bundle's logout and login leave nothing to paint from", async ({ page }) => {
  const state = await openWithSession(page);
  await page.goto(POWER_RANKINGS_URL);
  await expect(page.locator('[data-testid^="power-ranking-row-"]')).toHaveCount(4);
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', '["power-rankings","4200"]']));

  // An older bundle's logout removes the hint and its login writes '1': stand in for both, then reload with every response held.
  await page.evaluate(() => {
    localStorage.removeItem('endzone_session_hint');
    localStorage.setItem('endzone_session_hint', '1');
  });
  state.gate = new Promise<void>((resolve) => { state.release = () => resolve(); });
  state.held = true;
  state.seen = [];
  await page.reload();
  await expect.poll(() => state.seen.some(isRefresh)).toBe(true);
  // While held nothing paints from the device. Without a usable viewer copy the route gate waits on the session, so the login notice is what shows.
  // The notice is the settled held state: wait for it before the absence checks, since a count of 0 passes before the page has rendered.
  await expect(page.getByText('Log in to continue to this page.'), 'held: the login notice is on screen, not a device paint').toBeVisible();
  await expect(page.locator('[data-testid^="power-ranking-row-"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Power Rankings' })).toHaveCount(0);

  state.held = false;
  state.release();
  await expect(page.locator('[data-testid^="power-ranking-row-"]')).toHaveCount(4);
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', '["power-rankings","4200"]']));
});
