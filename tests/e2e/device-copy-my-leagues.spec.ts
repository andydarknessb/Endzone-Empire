/**
 * A reload paints My Leagues from the device copy before any API response (ADR 0074, spec #3633). Route-mocked like the
 * other device-copy specs: the layout fixture answers the reads and the device-copy harness answers the session refresh.
 * The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { leagueRow, MY_LEAGUES_URL, setupMyLeaguesLayout } from './fixtures/myLeaguesLayoutFixtures';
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
const LIST_KEY = '["leagues"]';
const RENAMED = 'Renamed After Reload';
// The first card the page draws is the commissioner's league (the fixture's first row).
const CHANGED = [leagueRow(4400, RENAMED, true), leagueRow(4401, 'Second League', false)];

test('a reload paints the last visit before any API response, then takes the new list', async ({ page }) => {
  const state = await openWithSession(page, setupMyLeaguesLayout);
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(LEAGUES));
  await page.goto(MY_LEAGUES_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { name: 'My Leagues' });
  const firstCard = page.getByTestId('shared-league-card').first();
  await expect(heading).toBeVisible();
  await expect(firstCard).toContainText('Layout Guard League');
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', LIST_KEY]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload; the list answers with the first league renamed.
  state.bodies.set(LEAGUES, CHANGED);
  hold(state);
  await page.reload();

  // While held: the heading and the last visit's card are on screen, no skeleton, and no response has been delivered.
  await expect(heading).toBeVisible();
  await expect(firstCard).toContainText('Layout Guard League');
  await expect(page.getByTestId('league-skeleton')).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the new list lands and replaces the copy's text.
  release(state);
  await expect(firstCard).toContainText(RENAMED);
  await expect(firstCard).not.toContainText('Layout Guard League');
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, LIST_KEY)) as { data: Array<{ name: string }> } | null;
    return copy?.data[0]?.name;
  }).toBe(RENAMED);
});
