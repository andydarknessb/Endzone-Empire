/**
 * The Bracket page paints the last visit from the device copy before any API response (ADR 0074, spec #3633, ticket #3641).
 * Route-mocked: the bracket fixture (fixtures/bracketFixtures.ts) answers the league row and the bracket, the layout guard
 * answers the rest, and the device-copy harness (fixtures/deviceCopyHarness.ts) holds the responses and answers the session
 * refresh. The guard is logical, not timed: it holds responses and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { BRACKET, BRACKET_URL, setupBracketFixture } from './fixtures/bracketFixtures';
import { LEAGUE_ID } from './fixtures/layoutGuardFixtures';
import { deviceCopy, deviceKeys, hold, openWithSession, REFRESH, release } from './fixtures/deviceCopyHarness';

const BRACKET_API = `/api/league/${LEAGUE_ID}/bracket`;
const CURRENT_WEEK = 16;
// Round one's home side (Team 203, matchup 801): a final game, so the bracket read is the figure the page prints.
const GAME = 801;
const HOME = 203;
const OLD_SCORE = '112.4';
const NEW_SCORE = 130.7;

test('a reload paints the last visit\'s bracket before any API response, then takes the new score', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupBracketFixture(p, { theme: 'light' }));
  const firstResponse = page.waitForResponse((r) => r.url().endsWith(BRACKET_API));
  await page.goto(BRACKET_URL);
  await firstResponse;
  await expect(page.getByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeVisible();
  await expect(page.getByTestId(`bracket-team-${GAME}-${HOME}`)).toContainText(OLD_SCORE);

  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    `["league","${LEAGUE_ID}"]`,
    `["league-bracket","${LEAGUE_ID}"]`,
    `["league-matchups","${LEAGUE_ID}","${CURRENT_WEEK}"]`,
  ]));

  // Hold every API response on the reload: the bracket comes from the device copy, and no response has been delivered.
  const changed = structuredClone(BRACKET);
  changed.playoff.rounds[0].games[0].homeScore = NEW_SCORE;
  state.bodies.set(BRACKET_API, changed);
  hold(state);
  state.seen = [];
  await page.reload();

  await expect(page.getByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeVisible();
  await expect(page.locator('[data-testid^="bracket-game-"]').first()).toBeVisible();
  await expect(page.getByTestId(`bracket-team-${GAME}-${HOME}`)).toContainText(OLD_SCORE);
  await expect(page.getByTestId('page-skeleton')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Loading league' })).toHaveCount(0);
  // Game 804 is this week's and not final: its week's Matchups come from the copy, so its figure shows while held, not hidden.
  await expect(page.getByTestId('bracket-team-804-202').getByText('74.9')).toBeVisible();
  // The session refresh is the one request out while held: the reads wait for it, and the copy paints before they are sent.
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);
  expect(state.seen.some((s) => s.method === 'GET' && s.pathname === BRACKET_API), 'the bracket read is not sent while held').toBe(false);

  // Release: the answer's score replaces the copy's, and the copy keeps the new figure.
  release(state);
  await expect(page.getByTestId(`bracket-team-${GAME}-${HOME}`)).toContainText(String(NEW_SCORE));
  await expect(page.getByTestId(`bracket-team-${GAME}-${HOME}`)).not.toContainText(OLD_SCORE);
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, `["league-bracket","${LEAGUE_ID}"]`)) as {
      data: { playoff: { rounds: Array<{ games: Array<{ matchupId: number; homeScore: number }> }> } };
    } | null;
    return copy?.data.playoff.rounds[0].games.find((g) => g.matchupId === GAME)?.homeScore;
  }).toBe(NEW_SCORE);
});
