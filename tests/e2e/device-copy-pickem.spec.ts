/**
 * A reload paints the Pick'em board from the device copies before any API response, and its picks wait for the answer
 * (ADR 0074, spec #3633). Route-mocked like the other Pick'em specs: the wave 2 fixture answers the reads and the
 * device-copy harness answers the session refresh. The guard is logical, not timed: it holds responses and asserts what
 * is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID } from './fixtures/layoutGuardFixtures';
import { PICKEM_URL, setupPickem } from './fixtures/pickemWave2Fixtures';
import {
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const WEEK_READ = `/api/pickem/league/${LEAGUE_ID}/week/7`;
const WEEK_KEY = `["pickem-week","${LEAGUE_ID}","7"]`;

test("a reload paints the Pick'em board from the device copies, and the picks wait for the answer", async ({ page }) => {
  const state = await openWithSession(page, async (p) => { await setupPickem(p, { theme: 'dark' }); });
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(WEEK_READ));
  await page.goto(PICKEM_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: "Pick'em" });
  const card = page.getByRole('article', { name: /^ARI at SF/ });
  await expect(card).toBeVisible();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    `["league","${LEAGUE_ID}"]`,
    `["pickem-settings","${LEAGUE_ID}"]`,
    WEEK_KEY,
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload: the last visit's board is on screen with its picks waiting, and nothing has answered.
  hold(state);
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(card).toBeVisible();
  await expect(page.getByTestId('pickem-page-loading')).toHaveCount(0);
  await expect(page.getByTestId('game-card-skeleton')).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect(page.getByTestId('team-pick-ARI')).toBeDisabled();
  await expect(page.getByTestId('team-pick-SF')).toBeDisabled();
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answers land and the buttons of the unlocked game enable.
  release(state);
  await expect(page.getByTestId('team-pick-SF')).toBeEnabled();
});
