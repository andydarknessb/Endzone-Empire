/**
 * A reload paints Draft Settings from the device copy before any API response (ADR 0074, spec #3633). Route-mocked
 * like the other device-copy specs: the wave 5 Draft settings fixture answers the reads and the device-copy harness
 * answers the session refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while
 * they are held.
 */
import { expect, test } from '@playwright/test';
import { DRAFT_SETTINGS_URL, LEAGUE_ID, setupDraftSettings } from './fixtures/wave5DraftSettingsFixtures';
import {
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const LEAGUE_URL = `/api/league/${LEAGUE_ID}`;
const LEAGUE_KEY = `["league","${LEAGUE_ID}"]`;

test('a reload paints Draft Settings from the device copy, and Save draft type waits for the answer', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupDraftSettings(p, 'dark'));
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(LEAGUE_URL));
  await page.goto(DRAFT_SETTINGS_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: 'Draft Settings' });
  const save = page.getByRole('button', { name: 'Save draft type' });
  await expect(heading).toBeVisible();
  await expect(save).toBeEnabled();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', LEAGUE_KEY]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload: the page must paint from the copy alone.
  hold(state);
  await page.reload();

  // While held: the heading and the Draft type panel are on screen, with no loading status, and the save control waits.
  await expect(heading).toBeVisible();
  await expect(page.getByRole('radiogroup')).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(page.getByRole('status', { name: 'Loading league' })).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answer lands and the button is as the first visit had it.
  release(state);
  await expect(save).toBeEnabled();
});
