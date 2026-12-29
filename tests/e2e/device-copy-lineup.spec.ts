/**
 * A reload paints the Lineup from the device copy before any API response, with its row held until the answers land (ADR 0074,
 * spec #3633). Route-mocked like the other Lineup specs: setupWave3Lineup answers the reads and the device-copy harness holds
 * them and answers the session refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while
 * they are held.
 */
import { expect, test } from '@playwright/test';
import { WAVE3_LINEUP_URL, setupWave3Lineup } from './fixtures/wave3LineupFixtures';
import {
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

test('a reload paints the last visit\'s Lineup before any API response, with its row held until the answers land', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupWave3Lineup(p, 'pre', 'dark'));
  const firstResponse = page.waitForResponse((r) => r.url().includes('/api/team/lineup'));
  await page.goto(WAVE3_LINEUP_URL);
  await firstResponse;

  const starters = page.getByTestId('ledger-starters');
  // The first Starter's row button: its select, which the Ledger disables while the Lineup is held.
  const firstRow = starters.locator('[data-testid$="-select"]').first();
  await expect(starters).toContainText('Josh Allen');
  await expect(firstRow).toBeEnabled();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    '["leagues"]',
    '["league","7"]',
    '["team-lineup","7"]',
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload: what is on screen can only come from the device.
  hold(state);
  await page.reload();

  // While held: the last visit's starters are on screen with no skeleton, and their row cannot take a move.
  await expect(starters).toContainText('Josh Allen');
  await expect(page.getByTestId('lineup-skeleton')).toHaveCount(0);
  await expect(firstRow).toBeDisabled();
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answers land and the row takes its controls back.
  release(state);
  await expect(firstRow).toBeEnabled();
});
