/**
 * Layout guard for the Waivers page (#1613, ADR 0049), measured in Chromium at
 * 320, 390, 768 and 1280: no document overflow, every control at least 44px (the table head's sort buttons 36px from md, DESIGN.md:287),
 * cards below `sm`, tabs below `md` and the side panel from `md`. jsdom has no
 * layout engine, so this follows the players-list spec rig (`page.route` API
 * stubs, `scrollWidth`/`clientWidth` and tap-target probes). It runs in the
 * `browser-security` job, which collects every spec under tests/e2e.
 */
import { expect, test } from '@playwright/test';
import { setupWaiversLayoutGuard, WAIVERS_URL, CLAIMED_PLAYER_NAME, playersResponse } from './fixtures/waiversFixtures';

const WIDTHS = [320, 390, 768, 1280];
const HEIGHT = 900;
// MUI breakpoints: sm 600, md 900.
const SM = 600;
const MD = 900;

const MIN_TARGET = 44;
// DESIGN.md:287: buttons inside dense desktop tables may be 36px. Applies to the table head's sort buttons from md only; below md they are 44px (#3098).
const DENSE_TABLE_HEAD_TARGET = 36;

function probeDocument() {
  const el = document.documentElement;
  return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
}

/** Every visible tappable control's box, smallest first, scoped to `main`. */
function probeTapTargets() {
  const root = document.querySelector('main');
  if (!root) return [] as Array<{ name: string; width: number; height: number; head: boolean }>;
  const controls = Array.from(
    root.querySelectorAll('button, a[href], [role="button"], [role="combobox"], [role="radio"], input, select, textarea')
  ) as HTMLElement[];
  return controls
    .filter((el) => getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0)
    .filter((el) => (el as HTMLInputElement).type !== 'hidden' && el.getAttribute('aria-hidden') !== 'true' && el.tabIndex >= 0)
    .map((el) => {
      const r = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 40) || el.tagName.toLowerCase();
      return { name, width: Math.round(r.width), height: Math.round(r.height), head: !!el.closest('thead') };
    })
    .sort((a, b) => Math.min(a.width, a.height) - Math.min(b.width, b.height));
}

for (const width of WIDTHS) {
  test(`the Waivers page at ${width}px: no overflow, controls at least 44px (table head 36px from md), the right layout`, async ({ page }) => {
    await setupWaiversLayoutGuard(page);
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto(WAIVERS_URL);

    await expect(page.getByRole('heading', { name: 'Waivers' })).toBeVisible();
    await expect(page.getByText(CLAIMED_PLAYER_NAME).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));

    const doc = await page.evaluate(probeDocument);
    // eslint-disable-next-line no-console
    console.log(`WAIVERS_WIDTH ${JSON.stringify({ width, ...doc })}`);
    expect(doc.scrollWidth, `document @ ${width}: scrollWidth=${doc.scrollWidth} clientWidth=${doc.clientWidth}`).toBeLessThanOrEqual(doc.clientWidth + 1);

    // Cards below sm, the table from sm.
    if (width < SM) {
      await expect(page.getByTestId('player-row-card').first()).toBeVisible();
      await expect(page.getByTestId('player-row')).toHaveCount(0);
    } else {
      await expect(page.getByTestId('player-row').first()).toBeVisible();
      await expect(page.getByTestId('player-row-card')).toHaveCount(0);
    }

    // Tabs below md, the side panel from md.
    const tabs = page.getByRole('radiogroup', { name: 'Waivers view' });
    const side = page.getByRole('complementary', { name: 'Waivers side panel' });
    if (width < MD) {
      await expect(tabs).toBeVisible();
      await expect(side).toBeHidden();
      await tabs.getByRole('radio', { name: 'My claims' }).click();
      await expect(side).toBeVisible();
      await expect(page.getByTestId('bye-cluster-grid')).toBeVisible();
      await tabs.getByRole('radio', { name: 'On waivers' }).click();
      await expect(side).toBeHidden();
    } else {
      await expect(tabs).toBeHidden();
      await expect(side).toBeVisible();
      await expect(page.getByTestId('bye-cluster-grid')).toBeVisible();
    }

    const targets = await page.evaluate(probeTapTargets);
    expect(targets.length, 'the page must expose tappable controls').toBeGreaterThan(0);
    const small = targets.filter((t) => Math.min(t.width, t.height) < (t.head && width >= MD ? DENSE_TABLE_HEAD_TARGET : MIN_TARGET - 1));
    expect(small, `controls under ${MIN_TARGET}px (table head under ${DENSE_TABLE_HEAD_TARGET}px) @ ${width}: ${JSON.stringify(small)}`).toEqual([]);
  });
}

// #1614: the My claims tab (Claim order and Results) at the two phone widths.
for (const width of [320, 390]) {
  test(`My claims at ${width}px: no overflow, controls at least 44px (table head 36px from md)`, async ({ page }) => {
    await setupWaiversLayoutGuard(page);
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto(`${WAIVERS_URL}?tab=claims`);

    const side = page.getByRole('complementary', { name: 'Waivers side panel' });
    await expect(side).toBeVisible();
    await expect(page.getByRole('button', { name: `Move ${CLAIMED_PLAYER_NAME} down` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Edit claim on ${CLAIMED_PLAYER_NAME}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Cancel claim on ${CLAIMED_PLAYER_NAME}` })).toBeVisible();
    // #1616: the two pending claims name the same drop; ruling 5: the note is drawn once per group.
    await expect(page.getByText(/Only one of these can go through: #1 and #2 both drop/)).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Week 2' })).toBeVisible();
    await expect(page.getByText(/Lost to The Extraordinarily Long Team Name FC · won at \$17/)).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));

    const doc = await page.evaluate(probeDocument);
    expect(doc.scrollWidth, `document @ ${width}: scrollWidth=${doc.scrollWidth} clientWidth=${doc.clientWidth}`).toBeLessThanOrEqual(doc.clientWidth + 1);

    // The full result line fits: a clipped or ellipsized line has scrollWidth > clientWidth.
    const lines = await page.getByTestId('claim-result-line').evaluateAll((els) =>
      els.map((el) => ({ text: el.textContent || '', scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, right: Math.round(el.getBoundingClientRect().right) }))
    );
    expect(lines.some((l) => l.text.includes('Lost to The Extraordinarily Long Team Name FC · won at $17 · your bid $5'))).toBe(true);
    for (const l of lines) {
      expect(l.scrollWidth, `result line clipped @ ${width}: ${l.text}`).toBeLessThanOrEqual(l.clientWidth + 1);
      expect(l.right, `result line off-screen @ ${width}: ${l.text}`).toBeLessThanOrEqual(width);
    }

    const targets = await page.evaluate(probeTapTargets);
    expect(targets.some((t) => t.name.startsWith('Move '))).toBe(true);
    expect(targets.some((t) => t.name.startsWith('Edit claim on '))).toBe(true);
    expect(targets.some((t) => t.name.startsWith('Cancel claim on '))).toBe(true);
    const small = targets.filter((t) => Math.min(t.width, t.height) < (t.head && width >= MD ? DENSE_TABLE_HEAD_TARGET : MIN_TARGET - 1));
    expect(small, `controls under ${MIN_TARGET}px (table head under ${DENSE_TABLE_HEAD_TARGET}px) @ ${width}: ${JSON.stringify(small)}`).toEqual([]);
  });
}

// #1615: the claim sheet is full height on a phone, with no overflow and 44px controls.
test('the claim sheet at 390px: full height, no overflow, controls at least 44px', async ({ page }) => {
  await setupWaiversLayoutGuard(page);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  await page.goto(WAIVERS_URL);
  await page.getByRole('button', { name: `Claim ${CLAIMED_PLAYER_NAME}` }).or(page.getByRole('button', { name: `Claim #1 ${CLAIMED_PLAYER_NAME}` })).first().click();

  const sheet = page.getByRole('dialog', { name: new RegExp(`Claim ${CLAIMED_PLAYER_NAME}`) });
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId('claim-sheet-swap')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));

  const box = await sheet.boundingBox();
  expect(box?.height, 'the sheet fills the phone height').toBeGreaterThanOrEqual(HEIGHT - 1);
  const overflow = await sheet.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  const doc = await page.evaluate(probeDocument);
  expect(doc.scrollWidth).toBeLessThanOrEqual(doc.clientWidth + 1);

  const small = await sheet.locator('button, label:has(input[type="radio"]), input[type="number"]').evaluateAll((els) =>
    els
      .filter((el) => el.getClientRects().length > 0 && (el as HTMLInputElement).type !== 'radio')
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30), h: Math.round(r.height), w: Math.round(r.width) };
      })
      .filter((t) => t.h < 43 || (t.w < 43 && t.name !== ''))
  );
  expect(small, `sheet controls under 44px: ${JSON.stringify(small)}`).toEqual([]);
});

// #1975 review: the Players page's sticky head needs `overflow: visible` from
// lg, which must not reach this page. The 960px table is wider than its column
// next to the My claims aside, so it has to scroll inside its TableContainer
// rather than paint over the aside. A table inside a scrolling container always
// reports a box past the container's edge, so the assertion is on what is
// painted: the table's right edge, clipped by the container unless the
// container's overflow-x lets it show.
test('the Waivers table is clipped to its container at 1280px, not painted over the aside', async ({ page }) => {
  await setupWaiversLayoutGuard(page);
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(WAIVERS_URL);
  await expect(page.getByTestId('player-row').first()).toBeVisible();

  const edges = await page.evaluate(() => {
    const table = document.querySelector('table[aria-label="Players"]') as HTMLElement | null;
    const container = table?.parentElement as HTMLElement | null;
    if (!table || !container) return null;
    const overflowX = getComputedStyle(container).overflowX;
    const tableRight = table.getBoundingClientRect().right;
    const containerRight = container.getBoundingClientRect().right;
    const clipped = overflowX !== 'visible';
    return { overflowX, tableRight, containerRight, paintedRight: clipped ? Math.min(tableRight, containerRight) : tableRight };
  });
  // eslint-disable-next-line no-console
  console.log(`WAIVERS_TABLE_EDGES ${JSON.stringify(edges)}`);
  expect(edges, 'the player table and its container must render').not.toBeNull();
  expect(
    edges!.paintedRight,
    `table paints to ${edges!.paintedRight} past its container's ${edges!.containerRight} (overflow-x ${edges!.overflowX})`,
  ).toBeLessThanOrEqual(edges!.containerRight + 1);
});

// Permanent negative control (the players-list spec's own pattern): proves
// the width predicate can still go red.
test('negative control: the width predicate reports a forced overflow', async ({ page }) => {
  await setupWaiversLayoutGuard(page);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  await page.goto(WAIVERS_URL);
  await expect(page.getByRole('heading', { name: 'Waivers' })).toBeVisible();

  const before = await page.evaluate(probeDocument);
  expect(before.scrollWidth).toBeLessThanOrEqual(before.clientWidth + 1);
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.setAttribute('data-testid', 'forced-overflow');
    spacer.style.width = '2000px';
    spacer.style.height = '1px';
    document.body.appendChild(spacer);
  });
  const during = await page.evaluate(probeDocument);
  expect(during.scrollWidth).toBeGreaterThan(during.clientWidth + 1);
});

// #1617: the expanded row at a phone and a desktop width.
for (const width of [390, 1280]) {
  test(`an expanded row at ${width}px shows the swap, Rest of season, Clear time and News with no overflow`, async ({ page }) => {
    await setupWaiversLayoutGuard(page);
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto(WAIVERS_URL);

    const toggle = page.getByRole('button', { name: `Show details for ${CLAIMED_PLAYER_NAME}` });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const box = await toggle.boundingBox();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(MIN_TARGET - 1);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const panel = page.getByTestId('waiver-row-detail');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('claim-sheet-swap')).toBeVisible();
    await expect(panel.getByText('Rest of season')).toBeVisible();
    await expect(panel.getByTestId('waiver-row-detail-clear')).toBeVisible();
    await expect(panel.getByText(/A long headline about a depth chart move/)).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));

    const doc = await page.evaluate(probeDocument);
    expect(doc.scrollWidth, `document @ ${width}: scrollWidth=${doc.scrollWidth} clientWidth=${doc.clientWidth}`).toBeLessThanOrEqual(doc.clientWidth + 1);
    const panelBox = await panel.boundingBox();
    expect(panelBox!.x + panelBox!.width, `panel off-screen @ ${width}`).toBeLessThanOrEqual(width + 1);
  });
}

// #3098 (formal-002-f1): at the 950px table floor, with a two-digit week and the Ownership column shown, every
// head button's label stays inside its button and every button inside its column, sorted or not.
test('the sortable table head at the 950px floor: labels and buttons stay inside their columns', async ({ page }) => {
  await setupWaiversLayoutGuard(page);
  await page.route('**/api/players*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(playersResponse({ week: 13, ownership: true })) }),
  );
  await page.setViewportSize({ width: 1000, height: HEIGHT });
  await page.goto(WAIVERS_URL);
  await expect(page.getByRole('heading', { name: 'Waivers' })).toBeVisible();

  const heads = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('table thead th button')).map((b) => {
      const btn = b as HTMLElement;
      const cell = (btn.closest('th') as HTMLElement).getBoundingClientRect();
      const r = btn.getBoundingClientRect();
      return {
        text: (btn.textContent || '').replace(/[▲▼]/g, '').trim(),
        labelFits: btn.scrollWidth <= btn.clientWidth + 1,
        inCell: r.left >= cell.left && r.right <= cell.right,
      };
    }),
  );

  // Each press makes its column the sort with the ruled direction: descending, Player ascending (Upgrade is always descending).
  const presses: Array<[string, RegExp, 'ascending' | 'descending']> = [
    ['Proj Wk 13', /^Proj Wk 13/, 'descending'],
    ['Ownership', /^Ownership/, 'descending'],
    ['ROS', /^Rest of season/, 'descending'],
    ['Upgrade', /^Upgrade/, 'descending'],
    ['Player', /^Player/, 'ascending'],
  ];
  for (const [name, header, direction] of presses) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('columnheader', { name: header })).toHaveAttribute('aria-sort', direction);
    const all = await heads();
    expect(all.map((h) => h.text), 'the sortable head buttons').toEqual(expect.arrayContaining(['Proj Wk 13', 'Ownership', 'ROS', 'Upgrade', 'Player']));
    for (const h of all) {
      expect(h.labelFits, `${h.text} label fits its button after sorting ${name}`).toBe(true);
      expect(h.inCell, `${h.text} button inside its column after sorting ${name}`).toBe(true);
    }
  }
});
