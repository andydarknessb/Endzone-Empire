/**
 * The Commissioner console's header paints from the device copy on a refresh, and its controls wait for the answer (ADR
 * 0074, spec #3633, #3665). Route-mocked like the other console specs: the commissioner fixture answers the console's
 * reads and the device-copy harness answers the session refresh. The guard is logical, not timed: it holds responses
 * and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID } from './fixtures/layoutGuardFixtures';
import { COMMISSIONER_URL, setupCommissionerFixture } from './fixtures/wave5CommissionerFixtures';
import {
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const LEAGUE = `/api/league/${LEAGUE_ID}`;
const LEAGUE_KEY = `["league","${LEAGUE_ID}"]`;

test('a reload paints the console header before any API response, and the controls take the answer', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupCommissionerFixture(p, { theme: 'dark', pending: true }));
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(LEAGUE));
  await page.goto(COMMISSIONER_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: 'Commissioner console' });
  await expect(heading).toBeVisible();
  await expect(page.getByTestId('commissioner-tabs')).toBeVisible();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', LEAGUE_KEY]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload.
  hold(state);
  await page.reload();

  // While held: the heading is on screen with no skeleton, and the tools, the join requests and the Advance control are not mounted.
  await expect(heading).toBeVisible();
  await expect(page.getByTestId('commissioner-console-loading')).toHaveCount(0);
  await expect(page.getByTestId('commissioner-tabs')).toHaveCount(0);
  await expect(page.getByTestId('join-requests-row-11')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Advance to Week/ })).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answer mounts the tools, the join requests and the Advance control.
  release(state);
  await expect(page.getByTestId('commissioner-tabs')).toBeVisible();
  await expect(page.getByTestId('join-requests-row-11')).toBeVisible();
  await expect(page.getByRole('button', { name: /Advance to Week/ })).toBeVisible();
});
