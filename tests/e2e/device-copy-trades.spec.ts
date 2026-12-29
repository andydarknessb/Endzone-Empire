/**
 * A reload paints the Trade Center from the device copy before any API response (ADR 0074, spec #3633). Route-mocked
 * like the other trade specs: the trades fixture answers the reads and the device-copy harness answers the session
 * refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { setupTradesFixture, TRADES_URL } from './fixtures/wave3TradesFixtures';
import { hold, openWithSession, release, REFRESH } from './fixtures/deviceCopyHarness';

test('a reload paints the last visit before any API response, and Propose Trade waits for the answers', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupTradesFixture(p, { theme: 'dark' }));
  const firstResponse = page.waitForResponse((r) => r.url().includes('/api/trades?'));
  await page.goto(TRADES_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: 'Trade Center' });
  const firstCard = page.getByTestId('trade-12');
  const propose = page.getByRole('button', { name: 'Propose Trade' });
  await expect(heading).toBeVisible();
  await expect(firstCard).toBeVisible();
  await expect(propose).toBeEnabled();

  // Hold every API response on the reload: the first visit's trades paint from the device copy.
  hold(state);
  await page.reload();

  // While held: the heading and the last visit's card are on screen, with no skeleton and no league wait, and Propose Trade waits.
  await expect(heading).toBeVisible();
  await expect(firstCard).toBeVisible();
  await expect(page.getByTestId('page-skeleton')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Loading league' })).toHaveCount(0);
  await expect(propose).toBeDisabled();
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answers land and Propose Trade is live.
  release(state);
  await expect(propose).toBeEnabled();
});
