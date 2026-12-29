/**
 * League Rules paints the last visit from the device copy on a refresh (ADR 0074, spec #3633). Route-mocked like the
 * other rules specs: setupRulesFixture (fixtures/wave5RulesFixtures.ts) answers the reads, and the device-copy harness
 * (fixtures/deviceCopyHarness.ts) holds them and answers the session refresh. Logical, not timed: it holds responses
 * and asserts what is on screen while they are out.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID } from './fixtures/layoutGuardFixtures';
import { RULES_URL, setupRulesFixture } from './fixtures/wave5RulesFixtures';
import { deviceKeys, hold, openWithSession, REFRESH, release } from './fixtures/deviceCopyHarness';

const SCORING = '/api/scoring/rules';

type ScoringBody = { defaults: { passing: { touchdowns: number } }; presets: unknown };

test('a reload paints the rules from the device before any API response, then takes a changed scoring value', async ({ page }) => {
  const state = await openWithSession(page, (p) => setupRulesFixture(p, { theme: 'dark' }));
  const firstScoring = page.waitForResponse((r) => r.url().endsWith(SCORING));
  await page.goto(RULES_URL);
  const changed = structuredClone((await (await firstScoring).json()) as ScoringBody);
  changed.defaults.passing.touchdowns = 6;

  const touchdown = page.getByRole('table', { name: 'Passing scoring' }).getByRole('row', { name: /Touchdown/ });
  await expect(touchdown).toContainText('4');
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([`["league","${LEAGUE_ID}"]`, '["scoring-rules"]']));

  // Hold every API response on the reload. The reads wait behind the session refresh, so the refresh is what goes out.
  hold(state);
  state.seen = [];
  await page.reload();
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'League Rules' })).toBeVisible();
  await expect(touchdown).toContainText('4');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);

  // Release with one scoring value changed: the answer replaces the copy on screen.
  state.bodies.set(SCORING, changed);
  release(state);
  await expect(touchdown).toContainText('6');
});
