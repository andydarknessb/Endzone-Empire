/**
 * The public Rankings paints the public copy from the device on a reload (ADR 0075, spec #3633). Route-mocked like the
 * other public specs: mockAnonymousApi (fixtures/anonymousApi.ts) answers the public read, and the device-copy harness
 * (fixtures/deviceCopyHarness.ts) holds it and answers the session refresh. Logical, not timed: it holds responses and
 * asserts what is on screen while they are out.
 */
import { expect, test } from '@playwright/test';
import { mockAnonymousApi } from './fixtures/anonymousApi';
import { deviceKeys, hold, openWithSession, release } from './fixtures/deviceCopyHarness';

const RANKINGS_URL = '/rankings';
const RANKINGS = '/api/public/rankings';
const RENAMED = 'Renamed After Reload';

test('a reload paints the rankings from the public copy before any API response, then takes the new answer', async ({ page }) => {
  const state = await openWithSession(page, mockAnonymousApi);
  const firstResponse = page.waitForResponse((r) => r.url().includes(RANKINGS));
  await page.goto(RANKINGS_URL);
  const firstBody = (await (await firstResponse).json()) as { rankings: Array<{ playerId: number; name: string }> };
  const [{ name: firstName }] = firstBody.rankings;

  const table = page.getByRole('table', { name: 'NFL player rankings' });
  await expect(table).toContainText(firstName);
  await expect.poll(() => deviceKeys(page)).toContain('["public","rankings","ALL","latest"]');

  // Hold every API response on the reload, and answer the rankings with its first player renamed.
  state.bodies.set(RANKINGS, {
    rankings: firstBody.rankings.map((r) => (r.playerId === firstBody.rankings[0].playerId ? { ...r, name: RENAMED } : r)),
  });
  hold(state);
  await page.reload();

  // While held: the table is the copy from the first visit, and no loading rows show.
  await expect(table).toContainText(firstName);
  await expect(page.getByTestId('loading-rows')).toHaveCount(0);

  // Release: the answer replaces the copy on screen.
  release(state);
  await expect(table).toContainText(RENAMED);
  await expect(table).not.toContainText(firstName);
});
