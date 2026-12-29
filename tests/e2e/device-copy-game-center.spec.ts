/**
 * A reload paints Game Center from the device copy before any API response (ADR 0074, spec #3633). Route-mocked like
 * the other device-copy specs: the layout guard answers the reads and the device-copy harness answers the session
 * refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import {
  GAME_CENTER_URL, LEAGUE_ID, VIEWER_TEAM_ID, setupLayoutGuard,
} from './fixtures/layoutGuardFixtures';
import {
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const MATCHUPS = `/api/league/${LEAGUE_ID}/matchups`;
const CHANGED_SCORE = '131.7';

test('a reload paints the last visit\'s Matchups before any API response, then takes the new score', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupLayoutGuard(p));
  const firstList = page.waitForResponse((r) => r.url().endsWith(MATCHUPS));
  await page.goto(GAME_CENTER_URL);
  // The served list with the viewer's Matchup in the current week (the hero's) carrying a new score.
  const served = (await (await firstList).json()) as Array<{ week: number; home_team_id: number }>;
  const current = Math.max(...served.map((row) => row.week));
  const changed = served.map((row) => (
    row.home_team_id === VIEWER_TEAM_ID && row.week === current ? { ...row, home_score: Number(CHANGED_SCORE) } : row
  ));

  const hero = page.getByTestId('matchup-hero');
  await expect(hero).toBeVisible();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    `["league","${LEAGUE_ID}"]`,
    `["league-matchups-list","${LEAGUE_ID}"]`,
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload; the list answers with the viewer's score changed.
  state.bodies.set(MATCHUPS, changed);
  hold(state);
  await page.reload();

  // While held: the h1 and the last visit's hero are on screen, with no loading region and no "Loading league" status.
  await expect(page.locator('#game-center-h1')).toBeVisible();
  await expect(hero).toBeVisible();
  await expect(page.getByTestId('game-center-loading')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Loading league' })).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answer lands and the hero shows the new score.
  release(state);
  await expect(hero).toContainText(CHANGED_SCORE);
});
