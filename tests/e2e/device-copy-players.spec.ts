/**
 * A reload paints the Players list from the device copy before any API response (ADR 0074, spec #3633). Route-mocked
 * like the other players specs: the layout guard's fixture answers the reads and the device-copy harness answers the
 * session refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { PLAYERS_URL, playersResponse, setupPlayersListLayoutGuard } from './fixtures/playersListFixtures';
import { hold, openWithSession, release, REFRESH } from './fixtures/deviceCopyHarness';

const PLAYERS = '/api/players';
const FREE_AGENT = 'Jaylen Warren';
const RENAMED = 'Renamed After Reload';
// The copy's row is the free agent's: the same body, that one player renamed.
const CHANGED = {
  ...playersResponse(),
  players: playersResponse().players.map((player) => (player.name === FREE_AGENT ? { ...player, name: RENAMED } : player)),
};

test('a reload paints the last visit before any API response, then takes the new rows', async ({ page }) => {
  const state = await openWithSession(page, setupPlayersListLayoutGuard);
  const firstResponse = page.waitForResponse((r) => new URL(r.url()).pathname === PLAYERS);
  await page.goto(PLAYERS_URL);
  await firstResponse;

  const heading = page.getByRole('heading', { level: 1, name: 'Players' });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('button', { name: `Add ${FREE_AGENT}` })).toBeEnabled();

  // Hold every API response on the reload; the list answers with the free agent renamed.
  state.bodies.set(PLAYERS, CHANGED);
  hold(state);
  await page.reload();

  // While held: the heading and the last visit's row are on screen, no skeleton, and its action is disabled.
  await expect(heading).toBeVisible();
  await expect(page.getByText(FREE_AGENT, { exact: true })).toBeVisible();
  await expect(page.getByTestId('player-pool-loading')).toHaveCount(0);
  await expect(page.getByText('Log in to continue to this page.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Add ${FREE_AGENT}` })).toBeDisabled();
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the new row lands, and its action is as the first visit had it.
  release(state);
  await expect(page.getByText(RENAMED, { exact: true })).toBeVisible();
  await expect(page.getByText(FREE_AGENT, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Add ${RENAMED}` })).toBeEnabled();
});
