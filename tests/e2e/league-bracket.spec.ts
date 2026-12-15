/**
 * The Bracket screen on Play-select (spec #3417, ticket 2/4). jsdom has no layout engine, so this mirrors
 * league-wave5-history.spec.ts: a `page.route` stub of the league row and the bracket read on the layout-guard
 * harness (fixtures/bracketFixtures.ts), headless Chromium, DOM probes.
 *
 * Every case runs at 1440 and 390, in both themes, and asserts:
 *  - zero `.cursor` and zero `[data-variant="fill"]` (the page has no cursor and no filled action);
 *  - no sideways scroll on the document.
 * At 390 one round shows, the one being played, and every link and control in the frame is at least 44px tall.
 * At 1440 every round's heading is visible at once.
 *
 * Not covered here: behaviour (LeagueBracketPage.test.jsx), colour pairs (src/theme/tokens.contrast.test.js).
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BRACKET_URL, setupBracketFixture } from './fixtures/bracketFixtures';

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  // The narrowest width the app supports (320): the round picker must still fit without widening the page.
  narrow: { width: 320, height: 640 },
} as const;
type ViewportName = keyof typeof VIEWPORTS;
type Theme = 'light' | 'dark';
const THEMES: Theme[] = ['dark', 'light'];

async function open(page: Page, viewport: ViewportName, theme: Theme) {
  await setupBracketFixture(page, { theme });
  await page.setViewportSize(VIEWPORTS[viewport]);
  await page.goto(BRACKET_URL);
  await expect(page.getByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

function probe(page: Page) {
  return page.evaluate(() => ({
    cursors: document.querySelectorAll('.cursor').length,
    filled: document.querySelectorAll('[data-variant="fill"]').length,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}

function expectPlaySelect(p: Awaited<ReturnType<typeof probe>>) {
  expect(p.cursors, 'The bracket draws no cursor').toBe(0);
  expect(p.filled, 'The bracket draws no filled action').toBe(0);
  expect(p.scrollWidth, `document scrollWidth ${p.scrollWidth} vs innerWidth ${p.innerWidth}`).toBeLessThanOrEqual(p.innerWidth);
}

for (const theme of THEMES) {
  for (const viewport of ['phone', 'narrow'] as const) {
  test(`Bracket ${viewport} ${theme}: one round, the one being played, targets at least 44px, no sideways scroll`, async ({ page }) => {
    await open(page, viewport, theme);

    const columns = page.locator('section[data-testid^="bracket-round-"]');
    await expect(columns).toHaveCount(1);
    await expect(columns.getByRole('heading', { level: 3, name: 'Semifinals', exact: true })).toBeVisible();

    const frame = page.getByTestId('bracket-frame');
    const controls = frame.locator('a, [role="radio"]');
    const count = await controls.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      const box = await controls.nth(i).boundingBox();
      expect(box?.height ?? 0, `control ${i} is ${box?.height}px tall`).toBeGreaterThanOrEqual(44);
    }

    expectPlaySelect(await probe(page));
  });
  }

  test(`Bracket desktop ${theme}: every round's heading visible at once, no sideways scroll`, async ({ page }) => {
    await open(page, 'desktop', theme);

    for (const name of ['Round 1', 'Semifinals', 'Final']) {
      await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
    }
    await expect(page.locator('section[data-testid^="bracket-round-"]')).toHaveCount(3);
    expectPlaySelect(await probe(page));
  });
}

// Permanent negative control: a sideways-scrolling element must trip the width predicate, so a green run above
// cannot come from a probe that can never go red.
test('negative control: an overwide element trips the scrollWidth predicate', async ({ page }) => {
  await open(page, 'phone', 'dark');
  await page.evaluate(() => {
    const wide = document.createElement('div');
    wide.style.cssText = 'width:2000px;height:1px';
    document.body.appendChild(wide);
  });
  const p = await probe(page);
  expect(p.scrollWidth).toBeGreaterThan(p.innerWidth);
});
