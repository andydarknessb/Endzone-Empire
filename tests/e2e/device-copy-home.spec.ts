/**
 * A reload paints Home from the device copy before any API response (ADR 0074, spec #3633, ticket #3656). Route-mocked
 * like the other Home specs: the Home fixture answers the reads and the device-copy harness answers the session
 * refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { HOME_URL, homeBodies, setupHome } from './fixtures/homePlayselectFixtures';
import {
  deviceCopy,
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const LEAGUES = '/api/league';
const LEAGUES_KEY = '["leagues","status"]';
const RENAMED = 'Renamed After Reload';

test('a reload paints the last visit before any API response, then takes the renamed league', async ({ page }) => {
  const myLeagues = page.getByRole('region', { name: 'My leagues' });
  const now = Date.now();
  const [first, ...rest] = homeBodies('main', now).leagues as Array<{ name: string }>;
  const FIRST = first.name;
  const state = await openWithSession(page, async (p) => { await setupHome(p, 'main', { now }); });
  const firstResponse = page.waitForResponse((r) => new URL(r.url()).pathname === LEAGUES);
  await page.goto(HOME_URL);
  await firstResponse;

  await expect(myLeagues.getByText(FIRST)).toBeVisible();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', LEAGUES_KEY, '["notifications"]']));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload; the leagues answer with the first league renamed.
  state.bodies.set(LEAGUES, [{ ...first, name: RENAMED }, ...rest]);
  hold(state);
  await page.reload();

  // While held: the greeting, the leagues and the plays are on screen from the copy, with no skeleton.
  await expect(page.getByRole('heading', { level: 1, name: /Welcome back/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'My leagues' })).toBeVisible();
  await expect(myLeagues.getByText(FIRST)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Call your plays' })).toBeVisible();
  await expect(page.getByTestId('action-queue-skeleton')).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answer lands and replaces the copy's name, on screen and on the device.
  release(state);
  await expect(myLeagues.getByText(RENAMED)).toBeVisible();
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, LEAGUES_KEY)) as { data: Array<{ name: string }> } | null;
    return copy?.data[0]?.name;
  }).toBe(RENAMED);
});
