/**
 * The Bracket screen on Play-select (spec #3417, ticket 2/4). jsdom has no layout engine, so this mirrors
 * league-wave5-history.spec.ts: a `page.route` stub of the league row and the bracket read on the layout-guard
 * harness (fixtures/bracketFixtures.ts), headless Chromium, DOM probes.
 *
 * Every case asserts:
 *  - zero `.cursor` and zero `[data-variant="fill"]` (the page has no cursor and no filled action);
 *  - no sideways scroll on the document.
 * On a phone (390 and the 320 floor) one round shows, the one being played, and every link and control in the
 * frame is at least 44px tall. On the desktop (900, 1024 and 1440) every round's heading shows at once, the
 * connectors are drawn, and the viewer's row (Play blue, with its Advanced tag) does not run into its trailing
 * group.
 *
 * Not covered here: behaviour (LeagueBracketPage.test.jsx), colour pairs (src/theme/tokens.contrast.test.js).
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BRACKET_URL, setupBracketFixture } from './fixtures/bracketFixtures';

const VIEWPORTS = {
  // The breakpoint itself: 900 is the first desktop width, where the three-round columns are narrowest.
  breakpoint: { width: 900, height: 800 },
  tablet: { width: 1024, height: 768 },
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  // The narrowest width the app supports (320): the round picker must still fit without widening the page.
  narrow: { width: 320, height: 640 },
} as const;
type ViewportName = keyof typeof VIEWPORTS;
type Theme = 'light' | 'dark';
const THEMES: Theme[] = ['dark', 'light'];
const DESKTOPS: ViewportName[] = ['breakpoint', 'tablet', 'desktop'];
const PHONES: ViewportName[] = ['phone', 'narrow'];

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

// The viewer's own rows (a game's, and a bye) keep their name, their marks and their score apart and inside their
// box: at this width the marks and score wrap onto a line beneath the name, so the test is for rectangles that
// intersect, and for a row that runs past the box it sits in.
function viewerRows(page: Page) {
  return page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('[data-viewer="true"], [data-testid^="bracket-bye-201"]')).map((row) => {
    const box = (row.dataset.viewer ? row.parentElement : row) as HTMLElement;
    const grid = row.firstElementChild as HTMLElement;
    const [, name, trailing] = Array.from(grid.children) as HTMLElement[];
    const a = name.getBoundingClientRect();
    const b = trailing.getBoundingClientRect();
    const edge = box.getBoundingClientRect();
    return {
      text: (row.textContent ?? '').trim(),
      intersects: a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
      nameOverflows: name.scrollWidth > name.clientWidth + 1,
      leavesBox: grid.getBoundingClientRect().bottom > edge.bottom + 0.5,
    };
  }));
}

for (const theme of THEMES) {
  for (const viewport of PHONES) {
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

  for (const viewport of DESKTOPS) {
    test(`Bracket ${viewport} ${theme}: every round's heading shows, connectors are drawn, the viewer's row keeps its name clear, no sideways scroll`, async ({ page }) => {
      await open(page, viewport, theme);

      for (const name of ['Round 1', 'Semifinals', 'Final']) {
        await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
      }
      await expect(page.locator('section[data-testid^="bracket-round-"]')).toHaveCount(3);

      // Four boxes feed round two: each draws one stub out, and the two round-two games each draw a join.
      await expect(page.locator('[data-connector="out"]')).toHaveCount(4);
      await expect(page.locator('[data-connector="in"]')).toHaveCount(4);
      for (const line of await page.locator('[data-connector]').all()) {
        const box = await line.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThan(0);
        expect(box?.height ?? 0).toBeGreaterThan(0);
      }

      const rows = await viewerRows(page);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.intersects, `viewer row "${row.text}" has its name and marks on top of each other`).toBe(false);
        expect(row.nameOverflows, `viewer row "${row.text}" overflows its name`).toBe(false);
        expect(row.leavesBox, `viewer row "${row.text}" runs past its box`).toBe(false);
      }

      expectPlaySelect(await probe(page));
    });
  }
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
