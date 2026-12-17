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
 * The stepped animations of a complete season (spec #3417, ticket 4/4) are checked at the bottom of this file.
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

// Every game and bye box, at this width: each row sits inside its box's border, and in each row the name and the
// marks-and-score sit inside the row's left and right edges (1px tolerance). The connectors, a game's hidden name
// span (#3501) and its state caption (#3505, above the box) are not rows and are skipped. Returns the boxes that fail.
function boxesThatDoNotFit(page: Page) {
  return page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="bracket-game-"], [data-testid^="bracket-bye-"]'));
    return boxes.flatMap((box) => {
      const edge = box.getBoundingClientRect();
      const rows = Array.from(box.children)
        .filter((child) => !child.hasAttribute('data-connector')
          && !child.dataset.testid?.startsWith('bracket-name-')
          && !child.dataset.testid?.startsWith('bracket-state-'))
        .map((child) => (child.dataset.testid?.startsWith('bracket-team-') ? child.firstElementChild : child) as HTMLElement);
      const failures: string[] = [];
      for (const row of rows) {
        const r = row.getBoundingClientRect();
        if (r.top < edge.top + 1.5 || r.bottom > edge.bottom - 1.5) failures.push(`${box.dataset.testid}: row ${Math.round(r.top)}-${Math.round(r.bottom)} outside ${Math.round(edge.top)}-${Math.round(edge.bottom)}`);
        const [, name, trailing] = Array.from(row.children) as HTMLElement[];
        for (const [part, el] of [['name', name], ['marks', trailing]] as const) {
          const p = el.getBoundingClientRect();
          if (p.left < r.left - 1 || p.right > r.right + 1) failures.push(`${box.dataset.testid}: ${part} runs past its row's edge`);
        }
      }
      return failures;
    });
  });
}

// Each vertical join line (2px wide, taller than a stub) sits on the gap centre, and meets exactly the two stubs out of
// the boxes it joins: their right edges are on that centre and their centres lie within the line's span.
function joinsThatMiss(page: Page) {
  return page.evaluate(() => {
    const rect = (el: Element) => el.getBoundingClientRect();
    const outs = Array.from(document.querySelectorAll('[data-connector="out"]')).map(rect);
    const verticals = Array.from(document.querySelectorAll('[data-connector="in"]')).map(rect).filter((r) => r.width < 3 && r.height > 3);
    return verticals.map((v) => {
      const cx = v.left + v.width / 2;
      const met = outs.filter((o) => Math.abs(o.right - cx) <= 1.5 && o.top + o.height / 2 >= v.top - 1 && o.top + o.height / 2 <= v.bottom + 1);
      return { met: met.length, height: v.height };
    });
  });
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

      // Four boxes feed round two: each draws one stub out, and the two round-two games each draw a join of two
      // lines: the vertical that meets both stubs, and the stub from the gap into the game.
      await expect(page.locator('[data-connector="out"]')).toHaveCount(4);
      await expect(page.locator('[data-connector="in"]')).toHaveCount(4);
      const joins = await joinsThatMiss(page);
      expect(joins).toHaveLength(2);
      for (const join of joins) {
        expect(join.met, `a join line of ${join.height}px meets ${join.met} stubs, not 2`).toBe(2);
      }

      const misfits = await boxesThatDoNotFit(page);
      expect(misfits, misfits.join('; ')).toEqual([]);

      expectPlaySelect(await probe(page));
    });
  }
}

// Permanent negative control: a marks span wider than its row must trip the containment check, and the failure must name
// its box, so a green run above cannot come from a check that never fires.
test('Bracket 1440 dark negative control: a marks span wider than its row is a misfit, named by its box', async ({ page }) => {
  await open(page, 'desktop', 'dark');
  await page.getByTestId('bracket-game-801').evaluate((box) => {
    const marks = box.querySelector<HTMLElement>('[data-testid^="bracket-team-"] > div > span:nth-child(3)');
    if (!marks) throw new Error('no marks span in game 801');
    marks.style.width = '600px';
  });

  const misfits = await boxesThatDoNotFit(page);
  expect(misfits.filter((m) => m.startsWith('bracket-game-801:'))).not.toEqual([]);
});

// The path highlight (#3420) at 1440: a Tab into a game box lights the paths of both its Teams, and the focus ring
// stays on the box. Game 803 is Team 201 (the viewer) against Team 206, so 801 (Team 206's round one) lights with it,
// and 804 (Teams 202 and 205) stays dark.
test('Bracket 1440 dark: tabbing to a game box lights the paths of both its Teams and keeps the focus ring', async ({ page }) => {
  await open(page, 'desktop', 'dark');

  const target = page.getByTestId('bracket-game-803');
  for (let i = 0; i < 200 && !(await target.evaluate((el) => el === document.activeElement)); i += 1) {
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();

  await expect(target).toHaveAttribute('data-on-path', 'true');
  await expect(page.getByTestId('bracket-game-801')).toHaveAttribute('data-on-path', 'true');
  await expect(page.getByTestId('bracket-game-804')).not.toHaveAttribute('data-on-path', 'true');
  await expect(page.getByTestId('bracket-game-801').locator('[data-connector="out"]')).toHaveAttribute('data-on-path', 'true');

  const ring = await target.evaluate((el) => {
    const style = getComputedStyle(el);
    return { outline: style.outlineStyle, width: style.outlineWidth, halo: style.boxShadow };
  });
  expect(ring.outline).toBe('solid');
  expect(ring.width).toBe('3px');
  expect(ring.halo).not.toBe('none');

  expectPlaySelect(await probe(page));
});

// A mouse press focuses a game link too, but only keyboard focus lights a path (#3420). The press holds the focus and
// then leaves the box, so the pointer's hover is gone and only the focus could light it: 804 (Teams 202 and 205) stays
// dark.
test('Bracket 1440 dark: a mouse press focuses a game box and does not light its paths', async ({ page }) => {
  await open(page, 'desktop', 'dark');

  const game = page.getByTestId('bracket-game-804');
  // The taller rows (#3505) put game 804's centre just below the 900px fold; the press needs it on screen.
  await game.scrollIntoViewIfNeeded();
  const box = await game.boundingBox();
  if (!box) throw new Error('game 804 has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(0, 0);

  await expect(game).toBeFocused();
  await expect(game).not.toHaveAttribute('data-on-path', 'true');
  await expect(page.getByTestId('bracket-game-801')).not.toHaveAttribute('data-on-path', 'true');
});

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

// The three stepped animations (spec #3417, ticket 4/4) on a complete season. A fresh browser context has no CHAMPION
// record, so the moment plays on this first visit.
async function openComplete(page: Page, { reduced = false }: { reduced?: boolean } = {}) {
  await setupBracketFixture(page, { theme: 'dark', complete: true });
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(BRACKET_URL);
  await expect(page.getByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeVisible();
}

test('Bracket 1440 dark complete season: the CHAMPION banner and the connectors step in stepped frames', async ({ page }) => {
  await openComplete(page);

  const banner = page.getByTestId('bracket-champion');
  await expect(banner).toHaveAttribute('data-state', 'playing');
  expect(await banner.evaluate((el) => getComputedStyle(el).animationTimingFunction)).toMatch(/^steps/);
  const connector = page.locator('[data-connector]').first();
  expect(await connector.evaluate((el) => getComputedStyle(el).animationTimingFunction)).toMatch(/^steps/);
});

test('Bracket 1440 dark complete season, reduced motion: the connectors are drawn at once and the banner has no animation', async ({ page }) => {
  await openComplete(page, { reduced: true });

  await expect(page.getByTestId('bracket-champion')).toBeVisible();
  expect(await page.getByTestId('bracket-champion').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  const visibility = await page.locator('[data-connector]').evaluateAll((els) => els.map((el) => getComputedStyle(el).visibility));
  expect(visibility.length).toBeGreaterThan(0);
  expect(visibility.every((v) => v === 'visible')).toBe(true);
  const names = await page.locator('[data-connector]').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
  expect(names.every((name) => name === 'none')).toBe(true);
});

// The draw-in stays inside the one-second budget DESIGN.md states, one step per round, each round after the one before (#3470).
test('Bracket 1440 dark complete season: every connector draws its bracket-draw step inside one second, round by round', async ({ page }) => {
  await openComplete(page);

  const connectors = await page.locator('[data-connector]').evaluateAll((els) => els.map((el) => {
    const style = getComputedStyle(el);
    return {
      name: style.animationName,
      delay: parseFloat(style.animationDelay),
      duration: parseFloat(style.animationDuration),
      round: el.closest('[data-testid^="bracket-round-"]')?.getAttribute('data-testid') ?? 'none',
    };
  }));
  expect(connectors.length).toBeGreaterThan(0);
  expect(connectors.every((c) => c.name === 'bracket-draw')).toBe(true);
  expect(Math.max(...connectors.map((c) => c.delay + c.duration))).toBeLessThanOrEqual(1);

  const rounds = [...new Set(connectors.map((c) => c.round))]
    .sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')));
  expect(rounds).not.toContain('none');
  const delays = rounds.map((round) => {
    const own = new Set(connectors.filter((c) => c.round === round).map((c) => c.delay));
    expect(own.size).toBe(1);
    return [...own][0];
  });
  expect(new Set(delays).size).toBe(delays.length);
  expect(delays).toEqual([...delays].sort((a, b) => a - b));
  expect(Math.max(...delays)).toBeGreaterThan(0);
});

// The viewer's row flashes like any other Team's (#3470). The champion's box is the viewer's lit row (viewer 201). The
// init script pauses the flash the moment it starts, so the wash is read at set times, and the flash is ended after.
const FLASH_BOX = 'bracket-team-805-201';
test('Bracket 1440 dark complete season: the viewer\'s row shows the Score flash wash, and finishing it clears the box', async ({ page }) => {
  await page.addInitScript((box: string) => {
    const pause = () => {
      const animations = document.querySelector(`[data-testid="${box}"]`)?.getAnimations({ subtree: true }) ?? [];
      if (animations.length > 0) {
        animations.forEach((animation) => animation.pause());
        Object.assign(window, { flashPaused: true });
      } else {
        requestAnimationFrame(pause);
      }
    };
    requestAnimationFrame(pause);
  }, FLASH_BOX);
  await openComplete(page);
  await page.waitForFunction(() => Boolean((window as unknown as { flashPaused?: boolean }).flashPaused), undefined, { timeout: 10000 });

  const box = page.getByTestId(FLASH_BOX);
  await box.scrollIntoViewIfNeeded();
  const bounds = await box.boundingBox();
  if (!bounds) throw new Error(`${FLASH_BOX} has no bounds`);
  // Inset 2px so the 6px outline, which sits outside the box, stays out of the frame.
  const clip = { x: bounds.x + 2, y: bounds.y + 2, width: bounds.width - 4, height: bounds.height - 4 };

  const frames: Buffer[] = [];
  for (const time of [0, 100, 200]) {
    const count = await page.evaluate(({ box: id, time: t }: { box: string; time: number }) => {
      const animations = document.querySelector(`[data-testid="${id}"]`)?.getAnimations({ subtree: true }) ?? [];
      animations.forEach((animation) => { animation.currentTime = t; });
      return animations.length;
    }, { box: FLASH_BOX, time });
    expect(count).toBeGreaterThan(0);
    frames.push(await page.screenshot({ clip }));
  }
  // 0ms and 100ms are both before the 50% step (150ms), so the row is unwashed; 200ms is on.
  expect(frames[1].equals(frames[0])).toBe(true);
  expect(frames[2].equals(frames[0])).toBe(false);

  await page.evaluate((id: string) => {
    document.querySelector(`[data-testid="${id}"]`)?.getAnimations({ subtree: true }).forEach((animation) => animation.finish());
  }, FLASH_BOX);
  await expect(box).not.toHaveClass(/\bscored\b/);
});

// Nothing in the frame eases or slides: no element transitions transform or opacity for longer than 0s.
test('Bracket 1440 dark complete season: no element in the Bracket frame transitions transform or opacity', async ({ page }) => {
  await openComplete(page);
  await expect(page.getByTestId('bracket-champion')).toBeVisible();

  const offenders = await page.getByTestId('bracket-frame').evaluate((frame) => Array.from(frame.querySelectorAll('*')).flatMap((el) => {
    const style = getComputedStyle(el);
    const properties = style.transitionProperty.split(',').map((p) => p.trim());
    const durations = style.transitionDuration.split(',').map((d) => (d.trim().endsWith('ms') ? parseFloat(d) / 1000 : parseFloat(d)));
    return properties.flatMap((property, i) => (
      ['all', 'transform', 'opacity'].includes(property) && durations[i % durations.length] > 0 ? [`${el.tagName.toLowerCase()} ${property}`] : []
    ));
  }));
  expect(offenders).toEqual([]);
});
