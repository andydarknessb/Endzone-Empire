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

for (const { name, url, column } of PAGES) {
  test(`${name} @ 1280: a layer inside the column still paints over one on the body`, async ({ page }) => {
    await open(page, url, 1280, 'semis');
    const probe = await page.evaluate((columnSelector: string) => {
      const col = document.querySelector(columnSelector) as HTMLElement;
      const inside = document.createElement('div');
      inside.id = 'probe-in';
      inside.setAttribute('style', 'position:fixed;inset:0;z-index:20000');
      col.appendChild(inside);
      const outside = document.createElement('div');
      outside.id = 'probe-out';
      outside.setAttribute('style', 'position:fixed;inset:0;z-index:1300');
      document.body.appendChild(outside);
      const rootStyle = getComputedStyle(document.querySelector('.ps-root') as Element);
      return {
        hit: document.elementFromPoint(100, 100)?.id,
        columnZ: getComputedStyle(col).zIndex,
        rootOverflowX: rootStyle.overflowX,
        rootIsolation: rootStyle.isolation,
      };
    }, column);
    // This is the touchdown cutscene over a dialog: a stacking context on the root or the column would put probe-out on top.
    expect(probe.hit, 'a layer in the column paints over one on the body').toBe('probe-in');
    expect(probe.columnZ).toBe('auto');
    expect(probe.rootOverflowX).toBe('visible');
    expect(probe.rootIsolation).toBe('auto');
  });
}

test('Game Center @ 1280: the knock rules apply to the board', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'semis');
  const states = await page.locator('[data-testid="matchup-hero"]').evaluate((el) => {
    const animation = () => getComputedStyle(el, '::after').animationName;
    el.classList.add('po-knock-a');
    const a = animation();
    el.classList.replace('po-knock-a', 'po-knock-b');
    const b = animation();
    el.classList.replace('po-knock-b', 'po-cap-still');
    const still = animation();
    el.classList.remove('po-cap-still');
    const grow = animation();
    return {
      a, b, still, grow,
    };
  });
  expect(states.a, 'po-knock-a plays the a knock').toBe('po-cap-knock-a');
  expect(states.b, 'po-knock-b plays the b knock').toBe('po-cap-knock-b');
  expect(states.still, 'po-cap-still stops the knock').toBe('none');
  expect(states.grow, 'the board rests on its grow animation').toBe('po-cap-grow');
});

test('Game Center @ 1280 on a page shorter than the viewport: the ground adds no height', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'semis', 2600);
  // The root's vertical clip is what keeps the viewport-tall ground from spilling under a short root.
  const before = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.getByRole('button', { name: 'Snow: On' }).click();
  await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
  const after = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(Math.abs(after - before), 'the ground adds no height to a short page').toBeLessThanOrEqual(1);
});

for (const width of [1280, 390]) {
  test(`Game Center @ ${width}: every snow tile loops without a seam`, async ({ page }) => {
    await open(page, GAME_CENTER_URL, width, 'semis');
    const layers = ['far', 'mid', 'near'];
    const tiles = await page.evaluate((names: string[]) => names.map((x) => {
      const style = getComputedStyle(document.querySelector(`.po-ground .po-${x}`) as Element);
      const size = (style.getPropertyValue('mask-size') || style.getPropertyValue('-webkit-mask-size')).split(' ').map((v) => parseFloat(v));
      return {
        x,
        left: style.left,
        top: style.top,
        w: size[0],
        h: size[1],
        animationName: style.animationName,
      };
    }), layers);
    const keyNames = width === 1280
      ? layers.flatMap((x) => [`po-drift-${x}`, `po-fall-wide-${x}`])
      : layers.map((x) => `po-fall-${x}`);
    const keyframes = await page.evaluate((names: string[]) => {
      const find = (name: string) => {
        let found: CSSKeyframesRule | null = null;
        const walk = (rules: CSSRuleList) => {
          Array.from(rules).forEach((rule) => {
            if (found) return;
            if (rule instanceof CSSKeyframesRule && rule.name === name) found = rule;
            else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
          });
        };
        Array.from(document.styleSheets).forEach((sheet) => {
          try { walk(sheet.cssRules); } catch { /* a sheet the browser will not read */ }
        });
        return found;
      };
      return Object.fromEntries(names.map((name) => {
        const rule = find(name);
        if (!rule) return [name, null];
        const frames = Array.from(rule.cssRules) as CSSKeyframeRule[];
        const last = frames[frames.length - 1].style;
        return [name, { translate: last.getPropertyValue('translate'), transform: last.getPropertyValue('transform') }];
      }));
    }, keyNames) as Record<string, { translate: string; transform: string } | null>;

    for (const t of tiles) {
      expect(-parseFloat(t.left), `${t.x} starts one tile off the left edge`).toBe(t.w);
      expect(-parseFloat(t.top), `${t.x} starts one tile above`).toBe(t.h);
      if (width === 1280) {
        expect(t.animationName).toBe(`po-fall-wide-${t.x}, po-drift-${t.x}`);
        const drift = keyframes[`po-drift-${t.x}`];
        const fall = keyframes[`po-fall-wide-${t.x}`];
        expect((drift?.translate ?? '').startsWith(`${t.w}px`), `po-drift-${t.x} steps one tile across`).toBe(true);
        expect((fall?.transform ?? '').includes(`${t.h}px`), `po-fall-wide-${t.x} steps one tile down`).toBe(true);
      } else {
        expect(t.animationName).toBe(`po-fall-${t.x}`);
        const fall = keyframes[`po-fall-${t.x}`];
        expect((fall?.transform ?? '').includes(`${t.w}px`), `po-fall-${t.x} steps one tile across`).toBe(true);
        expect((fall?.transform ?? '').includes(`${t.h}px`), `po-fall-${t.x} steps one tile down`).toBe(true);
      }
    }

    const readTransforms = () => page.evaluate(() => ['far', 'mid', 'near'].map((x) => (
      getComputedStyle(document.querySelector(`.po-ground .po-${x}`) as Element).transform
    )));
    const first = await readTransforms();
    await page.waitForTimeout(1200);
    const second = await readTransforms();
    first.forEach((transform, i) => {
      expect(second[i], `${layers[i]} tile is moving`).not.toBe(transform);
    });
  });
}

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

test('Game Center @ 1280 under reduced motion: the snow stands still and the fireworks are gone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, GAME_CENTER_URL, 1280, 'final');
  const durations = await page.locator('.po-l').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationDuration));
  expect(durations.length, 'the snow layers are drawn').toBeGreaterThan(0);
  expect(durations).toEqual(durations.map(() => '0s'));
  const display = await page.locator('.po-fw').evaluateAll((els) => els.map((el) => getComputedStyle(el).display));
  expect(display).toEqual(Array(6).fill('none'));
});

test('Game Center @ 1280: the Final wears the gold tier and its six fireworks', async ({ page }) => {
  await open(page, GAME_CENTER_URL, 1280, 'final');
  await expect(page.getByTestId('playoff-round-sign')).toContainText('Final');
  await expect(page.locator('.ps-root')).toHaveAttribute('data-po-final', '');
  await expect(page.locator('.po-fw')).toHaveCount(6);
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
  for (const width of [320, 360, 375, 390]) {
    test(`${name} @ ${width}: the sign stays one row on a phone`, async ({ page }) => {
      await open(page, url, width, 'semis');
      const sign = page.getByTestId('playoff-round-sign');
      await expect(sign).toContainText('Semifinals');
      const sides = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(sides.scroll, 'the document must not scroll sideways').toBeLessThanOrEqual(sides.client);

      const signBox = await sign.boundingBox();
      expect(signBox, 'the sign is drawn').not.toBeNull();
      expect(signBox?.height ?? Infinity, 'the sign is one row, at most 100px tall').toBeLessThanOrEqual(100);
      const titleBox = await page.locator('[data-testid="playoff-round-sign"] .po-title').boundingBox();
      expect(titleBox, 'the sign title is drawn').not.toBeNull();
      expect(titleBox?.height ?? Infinity, 'the title is one line').toBeLessThanOrEqual(30);
      const snowBox = await page.getByRole('button', { name: 'Snow: On' }).boundingBox();
      expect(snowBox, 'the Snow switch is drawn').not.toBeNull();
      expect(intersects(snowBox, titleBox), 'the Snow switch does not sit on the title').toBe(false);

      const picto = await page.locator('[data-testid="playoff-round-sign"] .po-picto').evaluate((el) => getComputedStyle(el).display);
      if (width < 375) expect(picto, 'the pictogram drops below 375px').toBe('none');
      else expect(picto, 'the pictogram stays from 375px').not.toBe('none');

      const beforeSign = await sign.boundingBox();
      const beforeSnow = await page.getByRole('button', { name: 'Snow: On' }).boundingBox();
      await page.getByRole('button', { name: 'Snow: On' }).click();
      await expect(page.getByRole('button', { name: 'Snow: Off' })).toBeVisible();
      const afterSign = await sign.boundingBox();
      const afterSnow = await page.getByRole('button', { name: 'Snow: Off' }).boundingBox();
      expect(Math.abs((afterSign?.height ?? NaN) - (beforeSign?.height ?? NaN)), 'the sign keeps its height on Snow Off').toBeLessThanOrEqual(1);
      expect(Math.abs((afterSnow?.width ?? NaN) - (beforeSnow?.width ?? NaN)), 'the Snow switch keeps its width on Snow Off').toBeLessThanOrEqual(1);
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
