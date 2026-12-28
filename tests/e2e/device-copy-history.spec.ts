/**
 * League History paints the last visit's seasons on a refresh (ADR 0074, spec #3633). Route-mocked like the other
 * device-copy specs: the history fixture (fixtures/wave5HistoryFixtures.ts) answers the read, and the device-copy
 * harness (fixtures/deviceCopyHarness.ts) answers the session refresh and holds every API response on the reload.
 * Logical, not timed: the guard holds responses and asserts order.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID, TEAMS } from './fixtures/layoutGuardFixtures';
import { HISTORY_URL, setupHistoryFixture } from './fixtures/wave5HistoryFixtures';
import {
  deviceCopy,
  deviceKeys,
  hold,
  openWithSession,
  release,
  REFRESH,
} from './fixtures/deviceCopyHarness';
import type { Seen } from './fixtures/deviceCopyHarness';

const HISTORY = `/api/league/${LEAGUE_ID}/history`;
const COPY_PARTS = `["league-history","${LEAGUE_ID}"]`;

const isRefresh = (s: Seen) => s.method === 'POST' && s.pathname === REFRESH;

test("a reload paints the last visit's seasons before any API response, then takes the new champion", async ({ page }) => {
  const state = await openWithSession(page, (p) => setupHistoryFixture(p, { theme: 'dark' }));
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(HISTORY));
  await page.goto(HISTORY_URL);
  const firstBody = await (await firstResponse).json();
  await expect(page.getByTestId('season-panel-2026')).toBeVisible();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', COPY_PARTS]));

  // Hold every API response on the reload, and answer the read with the 2026 champion changed.
  const changed = structuredClone(firstBody);
  changed.seasons[0].champions = [{
    teamId: TEAMS[1].teamId, name: TEAMS[1].teamName, avatarUrl: null, avatarStaticUrl: null,
  }];
  state.bodies.set(HISTORY, changed);
  hold(state);
  state.seen = [];
  await page.reload();

  // While held: the seasons come from the device copy, and no API response has been delivered.
  await expect(page.getByRole('heading', { level: 1, name: 'League History' })).toBeVisible();
  await expect(page.getByTestId('season-panel-2026')).toBeVisible();
  await expect(page.getByTestId('champion-2026')).toContainText(TEAMS[0].teamName);
  await expect(page.getByTestId('page-skeleton')).toHaveCount(0);
  await expect.poll(() => state.seen.some(isRefresh)).toBe(true);

  // Release: the answer lands, the champion changes on screen and the device copy holds it.
  release(state);
  await expect(page.getByTestId('champion-2026')).toContainText(TEAMS[1].teamName);
  await expect(page.getByTestId('champion-2026')).not.toContainText(TEAMS[0].teamName);
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, COPY_PARTS)) as { data: { seasons: Array<{ champions: Array<{ name: string }> }> } } | null;
    return copy?.data.seasons[0]?.champions[0]?.name;
  }).toBe(TEAMS[1].teamName);
});
