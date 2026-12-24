/**
 * The playoff look (#3621) on Game Center and Matchup Detail: the round sign, the snow ground, the Final's gold tier
 * and fireworks, reduced motion, and the Snow switch. The fixture's week 18 is a playoff week: round 1 of 2 with 17
 * regular weeks ('semis'), or the Final with 16 ('final'). jsdom lays none of this out, so the geometry and the
 * computed styles are read here in headless Chromium.
 */
import { expect, test, type Page } from '@playwright/test';
import { GAME_CENTER_URL, MATCHUP_URL, setupLayoutGuard } from './fixtures/layoutGuardFixtures';

const PAGES = [
  { name: 'Game Center', url: GAME_CENTER_URL },
  { name: 'Matchup Detail', url: MATCHUP_URL },
];

// Install the harness, size the viewport and open the page. The look draws only once the week's Matchups have read,
// so the sign is the readiness signal on both pages.
async function open(page: Page, url: string, width: number, playoff: 'semis' | 'final') {
  await setupLayoutGuard(page, { playoff });
  await page.setViewportSize({ width, height: 900 });
  await page.goto(url);
  await expect(page.getByTestId('playoff-round-sign')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

for (const { name, url } of PAGES) {
  for (const width of [390, 1280]) {
    test(`${name} @ ${width}: the semifinal sign, the snow and the opaque head stay inside the page`, async ({ page }) => {
      await open(page, url, width, 'semis');
      await expect(page.getByTestId('playoff-round-sign')).toContainText('Semifinals');

      const sides = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(sides.scroll, 'the document must not scroll sideways').toBeLessThanOrEqual(sides.client);

      const ground = await page.getByTestId('playoff-snow-ground').evaluate((el) => {
        const style = getComputedStyle(el);
        return { position: style.position, zIndex: style.zIndex, pointerEvents: style.pointerEvents };
      });
      expect(ground).toEqual({ position: 'sticky', zIndex: '-1', pointerEvents: 'none' });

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

test('the Snow switch stays off across a reload, on Game Center at 390', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 390, 'semis');
  await page.getByRole('button', { name: 'Snow: On' }).click();
  await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
  await expect(page.getByTestId('playoff-snow-ground')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
  await expect(page.getByTestId('playoff-snow-ground')).toHaveCount(0);
});
