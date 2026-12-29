/**
 * A reload paints the Trophy case from the device copy before any API response (ADR 0074, spec #3633). Route-mocked
 * like the other device-copy specs: the layout-guard harness answers the league row, routeWeek17Trophies answers the
 * trophies read, and the device-copy harness (fixtures/deviceCopyHarness.ts) answers the session refresh and holds the
 * responses. This guard holds responses and asserts order; the 500 ms figure is measured on the perf harness.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID, setupLayoutGuard } from './fixtures/layoutGuardFixtures';
import { buildWeek17Trophies, routeWeek17Trophies } from './fixtures/trophyCaseFixtures';
import {
  deviceCopy,
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
  TOKEN,
} from './fixtures/deviceCopyHarness';
import type { Seen } from './fixtures/deviceCopyHarness';

const LEAGUE = `/api/league/${LEAGUE_ID}`;
const TROPHIES = `/api/league/${LEAGUE_ID}/trophies`;
const TROPHY_URL = `/#/league/${LEAGUE_ID}/trophies`;
const RENAMED = 'Longest Win Streak (Renamed)';

type Award = { id: number; type: string; label: string };
const streak = (buildWeek17Trophies() as Award[]).find((t) => t.type === 'win_streak');
if (!streak) throw new Error('the Week 17 fixture carries a win streak');

const isRefresh = (s: Seen) => s.method === 'POST' && s.pathname === REFRESH;

test('a reload paints the trophy case before any API response, then takes the new label', async ({ page }) => {
  const state = await openWithSession(page, async (p) => {
    await setupLayoutGuard(p);
    await routeWeek17Trophies(p);
  });
  await page.goto(TROPHY_URL);

  const room = page.getByTestId('trophy-case');
  const row = page.getByTestId(`trophy-${streak.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Trophy case' })).toBeVisible();
  await expect(room).toBeVisible();
  await expect(row).toContainText(streak.label);

  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    `["league","${LEAGUE_ID}"]`,
    `["league-trophies","${LEAGUE_ID}"]`,
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);
  const mark = await sessionHint(page);

  // Hold every API response on the reload, and answer the trophies with one label changed.
  const renamed = structuredClone(buildWeek17Trophies()) as Award[];
  for (const t of renamed) if (t.id === streak.id) t.label = RENAMED;
  state.bodies.set(TROPHIES, renamed);
  hold(state);
  state.seen = [];
  await page.reload();

  // While held: the room paints from the device copy, and no API response has been delivered.
  await expect(page.getByRole('heading', { level: 1, name: 'Trophy case' })).toBeVisible();
  await expect(row).toContainText(streak.label);
  await expect(page.getByTestId('page-skeleton')).toHaveCount(0);
  await expect.poll(() => state.seen.some(isRefresh)).toBe(true);

  // Release: the answer lands and replaces the label, and the copy follows it.
  release(state);
  await expect(row).toContainText(RENAMED);
  await expect(row).not.toContainText(streak.label);
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, `["league-trophies","${LEAGUE_ID}"]`)) as { data: Award[] } | null;
    return copy?.data.find((t) => t.id === streak.id)?.label;
  }).toBe(RENAMED);

  // One refresh, then each read once, each carrying the bearer token. No other request goes out bare.
  await expect.poll(() => state.seen.some((s) => s.method === 'GET' && s.pathname === TROPHIES)).toBe(true);
  expect(state.seen.filter(isRefresh), 'session refreshes after the reload').toHaveLength(1);
  for (const path of [LEAGUE, TROPHIES]) {
    const gets = state.seen.filter((s) => s.method === 'GET' && s.pathname === path);
    expect(gets.map((s) => s.authorization), `GETs of ${path} and their Authorization`).toEqual([`Bearer ${TOKEN}`]);
  }
  expect(state.seen.filter((s) => !isRefresh(s) && s.authorization === null), 'requests sent without Authorization').toEqual([]);
  expect(await sessionHint(page), 'the refresh keeps the session mark').toBe(mark);
});
