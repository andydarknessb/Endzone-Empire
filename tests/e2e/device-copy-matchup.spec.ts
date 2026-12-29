/**
 * A reload paints the Matchup from the device copy before any API response (ADR 0074, spec #3633). Route-mocked like the
 * other layout-guard specs: setupLayoutGuard answers the page's reads and the device-copy harness answers the session
 * refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID, MATCHUP_URL, setupLayoutGuard } from './fixtures/layoutGuardFixtures';
import {
  deviceCopy,
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';

const MATCHUP_ID = 918;
const DETAIL = `/api/league/${LEAGUE_ID}/matchups/${MATCHUP_ID}`;
const DETAIL_KEY = `["matchup-detail","${LEAGUE_ID}","${MATCHUP_ID}"]`;

test('a reload paints the last visit before any API response, then takes the new score', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupLayoutGuard(p, { liveStarters: true }));
  const firstDetail = page.waitForResponse((r) => r.url().endsWith(DETAIL));
  await page.goto(MATCHUP_URL);
  const body = await (await firstDetail).json();

  const header = page.getByTestId('matchup-header');
  const scores = page.getByTestId('scoreboard-strip').getByTestId('scoreboard-score');
  await expect(header).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: `Week ${body.matchup.week} Matchup` })).toBeVisible();
  const firstScores = await scores.allTextContents();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining(['viewer', DETAIL_KEY]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload; the detail answers with the home score moved on.
  const changed = structuredClone(body);
  changed.matchup.home_score = String(Number(body.matchup.home_score) + 10);
  state.bodies.set(DETAIL, changed);
  hold(state);
  await page.reload();

  // While held: the header and the last visit's scores are on screen, with no skeleton and no league loading status.
  await expect(header).toBeVisible();
  await expect(scores).toHaveText(firstScores);
  await expect(page.getByTestId('matchup-loading')).toHaveCount(0);
  // The route guard's status region carries the label, so this matches it by role and name (an aria-label is not text).
  await expect(page.getByRole('status', { name: 'Loading league' })).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answer's score replaces the copy's, and the device copy holds the answer.
  release(state);
  await expect.poll(() => scores.first().textContent()).not.toBe(firstScores[0]);
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, DETAIL_KEY)) as { data: { matchup: { home_score: string } } } | null;
    return copy?.data.matchup.home_score;
  }).toBe(changed.matchup.home_score);
});
