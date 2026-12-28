/**
 * A reload paints League Activity from the device copy before any API response (ADR 0074, spec #3633). Route-mocked
 * like the other activity specs: the activity fixture answers the reads and the device-copy harness answers the session
 * refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID } from './fixtures/layoutGuardFixtures';
import { ACTIVITY_URL, ROWS, setupActivityFixture } from './fixtures/wave5ActivityFixtures';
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

const TRANSACTIONS = `/api/league/${LEAGUE_ID}/transactions`;
const FEED_KEY = `["league-transactions","${LEAGUE_ID}"]`;
const RENAMED = 'Renamed After Reload';
// Row 1 is the first row the page draws: an add of Jahmyr Gibbs.
const CHANGED = ROWS.map((row) => (row.id === 1 ? { ...row, player_name: RENAMED } : row));

test('a reload paints the last visit before any API response, then takes the new rows', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupActivityFixture(p, { theme: 'dark' }));
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(TRANSACTIONS));
  await page.goto(ACTIVITY_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: 'League Activity' });
  const firstRow = page.getByTestId('txn-1');
  await expect(heading).toBeVisible();
  await expect(firstRow).toContainText('Jahmyr Gibbs');
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    `["league","${LEAGUE_ID}"]`,
    FEED_KEY,
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload; the feed answers with row 1 renamed.
  state.bodies.set(TRANSACTIONS, CHANGED);
  hold(state);
  await page.reload();

  // While held: the heading and the last visit's row are on screen, no skeleton, and no response has been delivered.
  await expect(heading).toBeVisible();
  await expect(firstRow).toContainText('Jahmyr Gibbs');
  await expect(page.getByTestId('page-skeleton')).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the new row lands and replaces the copy's text.
  release(state);
  await expect(firstRow).toContainText(RENAMED);
  await expect(firstRow).not.toContainText('Jahmyr Gibbs');
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, FEED_KEY)) as { data: Array<{ player_name: string }> } | null;
    return copy?.data[0]?.player_name;
  }).toBe(RENAMED);
});
