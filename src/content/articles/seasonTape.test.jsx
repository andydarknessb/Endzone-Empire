import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { SeasonTape } from './darkness-report-parts';

const WEEKS = [
  { week: 4, names: 18, hits: 4, best: 'Kirk Cousins', bestPts: 22.6 },
  { week: 5, names: 21, hits: 6, best: 'Jameis Winston', bestPts: 25.7 },
  { week: 9, names: 25, hits: 2, best: 'Michael Penix Jr.', bestPts: 20 },
];
const LABEL = 'Season tape: names with 13 or more points on each weekly board';
const SENTENCES = [
  'Week 4: 4 of 18 names with 13 or more points. Best: Kirk Cousins, 22.6.',
  'Week 5: 6 of 21 names with 13 or more points. Best: Jameis Winston, 25.7.',
  'Week 9: 2 of 25 names with 13 or more points. Best: Michael Penix Jr., 20.0.',
];

function drawTape() {
  render(<SeasonTape label={LABEL} hitLabel="13 or more points" weeks={WEEKS} />);
  return screen.getByRole('list', { name: LABEL });
}

const itemsOf = (list) => within(list).getAllByRole('listitem');
const dotsOf = (item) => within(item).getAllByTestId('tape-dot');
const fill = (names, hits) => [...Array(hits).fill(true), ...Array(names - hits).fill(false)];
// jsdom keeps no style text, so the emitted CSS is read from the sheet's rules, with whitespace removed.
const sheetRules = () => [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]);
const strip = (text) => text.replace(/\s+/g, '');
const ruleFor = (rules, cls) => rules.find((rule) => rule.selectorText === `.${cls}`);
const classOf = (el) => [...el.classList].find((name) => name.startsWith('css-'));

test('SeasonTape is a named list with one item per week, in given order', () => {
  const items = itemsOf(drawTape());
  expect(items).toHaveLength(3);
  expect(items.map((item) => within(item).getByTestId('tape-week').textContent)).toEqual(['4', '5', '9']);
});

test('SeasonTape items carry no aria-label, so the item reads its own text', () => {
  for (const item of itemsOf(drawTape())) expect(item).not.toHaveAttribute('aria-label');
});

test('SeasonTape puts each week sentence in text outside any hidden element', () => {
  itemsOf(drawTape()).forEach((item, i) => {
    const node = within(item).getByText(SENTENCES[i]);
    // eslint-disable-next-line testing-library/no-node-access
    expect(node.closest('[aria-hidden="true"]')).toBeNull();
  });
});

test('SeasonTape draws one dot per name and fills the first hits of them', () => {
  itemsOf(drawTape()).forEach((item, i) => {
    const { names, hits } = WEEKS[i];
    expect(dotsOf(item).map((dot) => dot.dataset.hit === 'true')).toEqual(fill(names, hits));
  });
});

test("SeasonTape prints each week's hit count above its stack", () => {
  drawTape();
  expect(screen.getAllByTestId('tape-count').map((node) => node.textContent)).toEqual(['4', '6', '2']);
});

test('SeasonTape totals the season in its headline', () => {
  drawTape();
  expect(screen.getByTestId('tape-total').textContent).toBe('12 of 64');
});

test('SeasonTape legend names the hit and the miss', () => {
  const { rerender } = render(<SeasonTape label={LABEL} hitLabel="13 or more points" weeks={WEEKS} />);
  // eslint-disable-next-line testing-library/no-node-access
  expect(screen.getByText('13 or more points').closest('[aria-hidden="true"]')).not.toBeNull();
  // eslint-disable-next-line testing-library/no-node-access
  expect(screen.getByText('Fewer').closest('[aria-hidden="true"]')).not.toBeNull();
  rerender(<SeasonTape label={LABEL} hitLabel="hits" weeks={WEEKS} />);
  expect(screen.getByText('Hits')).toBeInTheDocument();
});

test('SeasonTape legend pairs the filled swatch with the hit label and the hollow one with Fewer', () => {
  drawTape();
  const hitEntry = screen.getByText('13 or more points', { exact: true });
  const fewerEntry = screen.getByText('Fewer', { exact: true });
  expect(within(hitEntry).getByTestId('tape-swatch')).toHaveAttribute('data-hit', 'true');
  expect(within(fewerEntry).getByTestId('tape-swatch')).not.toHaveAttribute('data-hit');
});

test('SeasonTape hides every dot and number from the accessibility tree', () => {
  drawTape();
  const visuals = [
    ...screen.getAllByTestId('tape-dot'), ...screen.getAllByTestId('tape-count'), ...screen.getAllByTestId('tape-week'),
  ];
  // eslint-disable-next-line testing-library/no-node-access
  for (const node of visuals) expect(node.closest('[aria-hidden="true"]')).not.toBeNull();
});

test("SeasonTape stacks each week's dots from the bottom up", () => {
  itemsOf(drawTape()).forEach((item) => {
    // eslint-disable-next-line testing-library/no-node-access
    expect(getComputedStyle(dotsOf(item)[0].parentElement).flexDirection).toBe('column-reverse');
  });
});

test('SeasonTape lays the weeks out as one row of equal columns on a shared baseline', () => {
  const { rerender } = render(<SeasonTape label={LABEL} hitLabel="13 or more points" weeks={WEEKS} />);
  const style = getComputedStyle(screen.getByRole('list', { name: LABEL }));
  expect([style.display, style.alignItems, style.gridTemplateColumns]).toEqual(['grid', 'end', 'repeat(3, minmax(0, 1fr))']);
  rerender(<SeasonTape label={LABEL} hitLabel="13 or more points" weeks={WEEKS.slice(0, 2)} />);
  expect(getComputedStyle(screen.getByRole('list', { name: LABEL })).gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
});

test('SeasonTape keeps each week sentence out of sight but in the tree', () => {
  itemsOf(drawTape()).forEach((item, i) => {
    const style = getComputedStyle(within(item).getByText(SENTENCES[i]));
    expect([style.position, style.overflow]).toEqual(['absolute', 'hidden']);
  });
});

test('SeasonTape captions the total and names the axis', () => {
  drawTape();
  const caption = screen.getByText('names with 13 or more points', { exact: true });
  const axis = screen.getByText('Board week', { exact: true });
  // eslint-disable-next-line testing-library/no-node-access
  expect(caption.closest('[aria-hidden="true"]')).toBeNull();
  // eslint-disable-next-line testing-library/no-node-access
  expect(axis.closest('[aria-hidden="true"]')).not.toBeNull();
});

test('SeasonTape motion is scroll-driven, runs once, and is off for reduced motion and print', () => {
  const list = drawTape();
  const rules = sheetRules();
  const supports = rules.filter((rule) => strip(rule.conditionText || '') === '(animation-timeline:view())');
  const reduced = rules.filter((rule) => rule.media && strip(rule.media.mediaText) === '(prefers-reduced-motion:reduce),print');
  const frames = rules.filter((rule) => rule.name && rule.cssRules);
  const dots = screen.getAllByTestId('tape-dot');
  const hitClasses = [...new Set(dots.filter((dot) => dot.dataset.hit === 'true').map(classOf))];
  const missClasses = [...new Set(dots.filter((dot) => dot.dataset.hit !== 'true').map(classOf))];
  const nestedSupports = supports.flatMap((rule) => [...rule.cssRules]);
  const nestedReduced = reduced.flatMap((rule) => [...rule.cssRules]);
  expect(supports.length).toBeGreaterThan(0);
  expect(reduced.length).toBeGreaterThan(0);
  expect(frames.length).toBeGreaterThan(0);
  // The list is the timeline subject, and every dot names it.
  expect(strip(ruleFor(rules, classOf(list)).cssText)).toContain('view-timeline-name:--season-tape;');
  for (const cls of hitClasses) expect(strip(ruleFor(nestedSupports, cls).cssText)).toContain('animation-range:entry50%entry100%;');
  for (const cls of missClasses) expect(strip(ruleFor(nestedSupports, cls).cssText)).toContain('animation-range:entry0%entry100%;');
  for (const cls of [...hitClasses, ...missClasses]) {
    const motion = strip(ruleFor(nestedSupports, cls).cssText);
    expect(motion).toContain('linearboth');
    expect(motion).toContain('animation-timeline:--season-tape;');
    expect(motion).not.toContain('animation-timeline:view()');
    expect(strip(ruleFor(nestedReduced, cls).cssText)).toContain('animation:none');
  }
  // Only the @supports block animates: a dot rule at the top level would run in browsers without view timelines.
  expect(rules.filter((rule) => rule.selectorText && /animation/.test(rule.cssText)).map((rule) => rule.cssText)).toEqual([]);
  expect(strip(rules.map((rule) => rule.cssText).join(''))).not.toContain('infinite');
  for (const frame of frames) expect([...frame.cssRules].map((step) => step.keyText)).toEqual(['from']);
});

test('SeasonTape keeps a hit visible in forced-colours mode', () => {
  drawTape();
  const dots = screen.getAllByTestId('tape-dot');
  const hit = classOf(dots.find((dot) => dot.dataset.hit === 'true'));
  const miss = classOf(dots.find((dot) => dot.dataset.hit !== 'true'));
  const forced = sheetRules()
    .filter((rule) => rule.media && strip(rule.media.mediaText) === '(forced-colors:active)')
    .flatMap((rule) => [...rule.cssRules]);
  expect(strip(ruleFor(forced, hit).cssText)).toMatch(/background-color:canvastext;/i);
  expect(ruleFor(forced, miss)).toBeUndefined();
});
