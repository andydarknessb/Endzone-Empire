/**
 * The playoff look (#3621) on Game Center and Matchup Detail: the round sign, the snow ground, the Final's gold tier
 * and fireworks, the drifts, reduced motion, the Snow switch and the phone widths. The fixture's week 18 is a playoff
 * week: round 1 of 2 with 17 regular weeks ('semis'), or the Final with 16 ('final'). jsdom lays none of this out, so
 * the geometry and the computed styles are read here in headless Chromium.
 */
import { expect, test, type Page } from '@playwright/test';
import { GAME_CENTER_URL, MATCHUP_URL, setupLayoutGuard } from './fixtures/layoutGuardFixtures';

const PAGES = [
  { name: 'Game Center', url: GAME_CENTER_URL, column: '[data-testid="game-center-column"]', board: '[data-testid="matchup-hero"]' },
  { name: 'Matchup Detail', url: MATCHUP_URL, column: '[data-testid="matchup-column"]', board: '[data-testid="scoreboard-strip"]' },
];

// Install the harness, size the viewport and open the page. The look draws only once the week's Matchups have read,
// so the sign is the readiness signal on both pages.
async function open(page: Page, url: string, width: number, playoff: 'semis' | 'final', height = 900) {
  await setupLayoutGuard(page, { playoff });
  await page.setViewportSize({ width, height });
  await page.goto(url);
  await expect(page.getByTestId('playoff-round-sign')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

type Rect = { x: number; y: number; width: number; height: number };

function intersects(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return false;
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

for (const { name, url, column } of PAGES) {
  for (const width of [390, 1280]) {
    test(`${name} @ ${width}: the semifinal sign, the snow and the opaque head stay inside the page`, async ({ page }) => {
      await open(page, url, width, 'semis');
      await expect(page.getByTestId('playoff-round-sign')).toContainText('Semifinals');

      const sides = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(sides.scroll, 'the document must not scroll sideways').toBeLessThanOrEqual(sides.client);

      // The look adds no stacking context: the ground is sticky under the page with no z-index, the root stays static,
      // and the column is the positioned element the head and the scoreboard sit in.
      const ground = await page.getByTestId('playoff-snow-ground').evaluate((el) => {
        const style = getComputedStyle(el);
        return { position: style.position, zIndex: style.zIndex, pointerEvents: style.pointerEvents };
      });
      expect(ground).toEqual({ position: 'sticky', zIndex: 'auto', pointerEvents: 'none' });
      const root = await page.locator('.ps-root').evaluate((el) => {
        const style = getComputedStyle(el);
        return { position: style.position, zIndex: style.zIndex };
      });
      expect(root).toEqual({ position: 'static', zIndex: 'auto' });
      const columnPosition = await page.locator(column).evaluate((el) => getComputedStyle(el).position);
      expect(columnPosition).toBe('relative');

      const headBackground = await page.locator('.po-clear').first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(headBackground, 'the head sits on an opaque band over the snow').not.toBe('rgba(0, 0, 0, 0)');

      const snow = await page.getByRole('button', { name: 'Snow: On' }).boundingBox();
      expect(snow?.height ?? 0, 'the Snow switch is a 44px touch target').toBeGreaterThanOrEqual(44);

      // At the top of the page the ground sits inside the root, under the Nav, not over it.
      await page.evaluate(() => window.scrollTo(0, 0));
      const groundBox = await page.getByTestId('playoff-snow-ground').boundingBox();
      const rootBox = await page.locator('.ps-root').boundingBox();
      expect(Math.abs((groundBox?.y ?? NaN) - (rootBox?.y ?? NaN))).toBeLessThanOrEqual(1);
    });
  }
}

test('Game Center @ 1280: the Final wears the gold tier and its six fireworks', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'final');
  await expect(page.getByTestId('playoff-round-sign')).toContainText('Final');
  await expect(page.locator('.ps-root')).toHaveAttribute('data-po-final', '');
  await expect(page.locator('.po-fw')).toHaveCount(6);
});

test('Game Center @ 1280 under reduced motion: the snow stands still and the fireworks are gone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, GAME_CENTER_URL, 1280, 'final');
  const durations = await page.locator('.po-l').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationDuration));
  expect(durations.length, 'the snow layers are drawn').toBeGreaterThan(0);
  expect(durations).toEqual(durations.map(() => '0s'));
  const display = await page.locator('.po-fw').evaluateAll((els) => els.map((el) => getComputedStyle(el).display));
  expect(display).toEqual(Array(6).fill('none'));
});

// The control for the reduced-motion case above: with motion allowed, the flakes animate, the fireworks show and the
// two knock keyframes exist in the page's stylesheets.
test('Game Center @ 1280: the flakes move, the fireworks show and both knock keyframes are in the page', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'final');
  const names = await page.locator('.po-l').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
  expect(names.length, 'the snow layers are drawn').toBeGreaterThan(0);
  expect(names.filter((n) => n === 'none')).toEqual([]);
  const durations = await page.locator('.po-l').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationDuration));
  expect(durations.filter((d) => d === '0s')).toEqual([]);
  const display = await page.locator('.po-fw').evaluateAll((els) => els.map((el) => getComputedStyle(el).display));
  expect(display).toHaveLength(6);
  expect(display.filter((d) => d === 'none')).toEqual([]);
  const keyframes = await page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList) => {
      Array.from(rules).forEach((rule) => {
        if (rule instanceof CSSKeyframesRule) found.push(rule.name);
        else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
      });
    };
    Array.from(document.styleSheets).forEach((sheet) => {
      try { walk(sheet.cssRules); } catch { /* a sheet the browser will not read */ }
    });
    return found;
  });
  expect(keyframes).toContain('po-cap-knock-a');
  expect(keyframes).toContain('po-cap-knock-b');
});

for (const { name, url, board } of PAGES) {
  test(`${name} @ 1280: the Final's drift, gold rule and title backings`, async ({ page }) => {
    await open(page, url, 1280, 'final');
    const scoreboard = await page.locator(board).evaluate((el) => {
      const after = getComputedStyle(el, '::after');
      return {
        content: after.content,
        height: after.height,
        mask: after.maskImage,
        webkitMask: after.webkitMaskImage,
        borderTopColor: getComputedStyle(el).borderTopColor,
      };
    });
    expect(scoreboard.content, 'the drift is drawn').not.toBe('none');
    expect(scoreboard.height).toBe('12px');
    expect(scoreboard.mask !== 'none' || scoreboard.webkitMask !== 'none', 'the drift is masked').toBe(true);
    expect(scoreboard.borderTopColor, 'the Final takes the trophy-gold rule').toBe('rgb(240, 180, 41)');
    const pictogram = await page.locator('[data-testid="playoff-round-sign"] .po-picto svg').evaluate((el) => getComputedStyle(el).color);
    expect(pictogram, 'the Final pictogram is trophy gold').toBe('rgb(240, 180, 41)');
    for (const part of ['.po-title', '.po-stakes']) {
      const backing = await page.locator(`[data-testid="playoff-round-sign"] ${part}`).evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(backing, `${part} sits on a Field backing`).not.toBe('rgba(0, 0, 0, 0)');
    }
  });
}

test('Game Center @ 1280: the semifinal pictogram is Play ink', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'semis');
  const pictogram = await page.locator('[data-testid="playoff-round-sign"] .po-picto svg').evaluate((el) => getComputedStyle(el).color);
  expect(pictogram, 'the bracket pictogram is Play ink, not trophy gold').toBe('rgb(255, 255, 255)');
});

test('Game Center @ 1280: Snow Off stills the drifts and the ground takes no room', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'semis');
  const before = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.getByRole('button', { name: 'Snow: On' }).click();
  await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
  const motion = await page.evaluate(() => ({
    lights: getComputedStyle(document.querySelector('.po-lights') as Element, '::before').animationName,
    drift: getComputedStyle(document.querySelector('[data-testid="matchup-hero"]') as Element, '::after').animationName,
    height: document.documentElement.scrollHeight,
  }));
  expect(motion.lights, 'the sign lights stand still').toBe('none');
  expect(motion.drift, 'the scoreboard drift stands still').toBe('none');
  expect(Math.abs(motion.height - before), 'the ground takes no room').toBeLessThanOrEqual(1);
});

test('Game Center @ 390: the compact bar pins once the hero scrolls away', async ({ page }) => {
  // The fixture page is not tall enough to scroll the hero out of a 900px viewport, so this case uses a short one.
  await open(page, GAME_CENTER_URL, 390, 'semis', 500);
  // The page learns the hero has gone from an IntersectionObserver, which reports a change only: a hero that starts
  // below the fold has to come into view before it can be seen to leave. A manager scrolls through it; so does this.
  const hero = page.getByTestId('matchup-hero');
  await hero.scrollIntoViewIfNeeded();
  await expect(hero).toBeInViewport();
  const heroBottom = await hero.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
  await page.evaluate((y) => window.scrollTo(0, y), heroBottom + 100);
  const bar = page.getByTestId('game-center-compact-scoreboard');
  await expect(bar).toBeVisible();
  const top = await bar.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(top), 'the compact bar sits at the top of the viewport').toBeLessThanOrEqual(1);
});

for (const { name, url } of PAGES) {
  for (const width of [320, 360]) {
    test(`${name} @ ${width}: the Snow switch clears the sign's title and the page stays inside the width`, async ({ page }) => {
      await open(page, url, width, 'semis');
      const sides = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(sides.scroll, 'the document must not scroll sideways').toBeLessThanOrEqual(sides.client);
      const snow = await page.getByRole('button', { name: 'Snow: On' }).boundingBox();
      const title = await page.locator('[data-testid="playoff-round-sign"] .po-title').boundingBox();
      expect(snow, 'the Snow switch is drawn').not.toBeNull();
      expect(title, 'the sign title is drawn').not.toBeNull();
      expect(intersects(snow, title), 'the Snow switch does not sit on the title').toBe(false);
    });
  }
}

test('the Snow switch stays off across a reload, on Game Center at 390', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 390, 'semis');
  await page.getByRole('button', { name: 'Snow: On' }).click();
  await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
  await expect(page.getByTestId('playoff-snow-ground')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
  await expect(page.getByTestId('playoff-snow-ground')).toHaveCount(0);
});
