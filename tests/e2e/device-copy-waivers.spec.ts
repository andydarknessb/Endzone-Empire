/**
 * A reload paints the Waivers head and the last visit's player list from the device copy before any API response
 * (ADR 0074, spec #3633). Route-mocked like the other Waivers specs: the layout-guard fixture answers the reads and the
 * device-copy harness answers the session refresh. The guard is logical, not timed: it holds responses and asserts what
 * is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { setupWaiversLayoutGuard, WAIVERS_URL } from './fixtures/waiversFixtures';
import {
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const LEAGUE_KEY = '["league","4400"]';
const PLAYERS_KEY = /^\["players","4400",/;
const FIRST_ROW = 'Jaylen Warren';

test('a reload paints the head and the last visit\'s list before any API response, and holds Claim until both answers land', async ({ page }) => {
  const state = await openWithSession(page, setupWaiversLayoutGuard);
  const firstResponse = page.waitForResponse((r) => r.url().includes('/api/players'));
  await page.goto(WAIVERS_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: 'Waivers' });
  const claim = page.getByRole('button', { name: `Claim ${FIRST_ROW}` });
  await expect(heading).toBeVisible();
  await expect(claim).toBeEnabled();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    LEAGUE_KEY,
    expect.stringMatching(PLAYERS_KEY),
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload.
  hold(state);
  await page.reload();

  // While held: the head and the last visit's row are on screen, no loading state, and the row's Claim is held.
  await expect(heading).toBeVisible();
  await expect(page.getByText(FIRST_ROW)).toBeVisible();
  await expect(page.getByRole('status', { name: 'Loading league' })).toHaveCount(0);
  await expect(page.getByText('Loading players')).toHaveCount(0);
  await expect(page.getByTestId('player-pool-loading')).toHaveCount(0);
  await expect(claim).toBeDisabled();
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: both answers land and Claim is as it is today.
  release(state);
  await expect(claim).toBeEnabled();
});
