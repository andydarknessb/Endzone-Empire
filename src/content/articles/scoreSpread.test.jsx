import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { ScoreSpread } from './darkness-report-parts';

const ROWS = [
  ['Justin Herbert', 'QB', [5.0, 32.6, 22.4]],
  ['Gunnar Helm', 'TE', [0.0, 10.3, 13.6]],
  ['Anthony Richardson Sr.', 'QB', [41.0, 12.0, 8.0]],
];

const LABEL = 'Game scores: oldest, middle and latest';
const SENTENCES = [
  'Justin Herbert, QB: 5.0, 32.6, 22.4, latest last. Range 5.0 to 32.6.',
  'Gunnar Helm, TE: 0.0, 10.3, 13.6, latest last. Range 0.0 to 13.6.',
  'Anthony Richardson Sr., QB: 41.0, 12.0, 8.0, latest last. Range 8.0 to 41.0.',
];

function drawSpread(rows = ROWS) {
  render(<ScoreSpread label={LABEL} latestLabel="Week 15" rows={rows} />);
  return screen.getByRole('list', { name: LABEL });
}

// Rows come back in the order given, so a test finds a row by its position.
function drawRows() {
  return within(drawSpread()).getAllByRole('listitem');
}

const dotsOf = (item) => within(item).getAllByTestId('spread-dot');
const latestOf = (item) => dotsOf(item).filter((dot) => dot.dataset.latest === 'true');

test('ScoreSpread is a named list with one item per row, in given order', () => {
  const list = drawSpread();
  const items = within(list).getAllByRole('listitem');
  expect(items).toHaveLength(3);
  ['Justin Herbert', 'Gunnar Helm', 'Anthony Richardson Sr.'].forEach((name, i) => {
    expect(within(items[i]).getByText(name, { exact: true })).toBeInTheDocument();
  });
});

test('ScoreSpread rows carry no aria-label, so the row reads its own text', () => {
  for (const item of drawRows()) expect(item).not.toHaveAttribute('aria-label');
});

test('ScoreSpread puts each row sentence in text outside any hidden element', () => {
  drawRows().forEach((item, i) => {
    const node = within(item).getByText(SENTENCES[i]);
    // eslint-disable-next-line testing-library/no-node-access
    expect(node.closest('[aria-hidden="true"]')).toBeNull();
  });
});

test('ScoreSpread prints the range of a row as min to max', () => {
  const [herbert] = drawRows();
  expect(within(herbert).getByText('5.0 to 32.6', { exact: true })).toBeInTheDocument();
});

test('ScoreSpread puts one latest dot per row at the last score, not the max', () => {
  const items = drawRows();
  for (const item of items) {
    expect(dotsOf(item)).toHaveLength(3);
    expect(latestOf(item)).toHaveLength(1);
  }
  expect(latestOf(items[0])[0]).toHaveStyle({ left: '64%' });
});

test('ScoreSpread places every dot, the range bar and the axis labels on the 0 to 35 scale', () => {
  const at = (score) => (Math.min(35, score) / 35) * 100;
  const leftOf = (node) => parseFloat(getComputedStyle(node).left);
  drawRows().forEach((item, i) => {
    const scores = ROWS[i][2];
    dotsOf(item).forEach((dot, j) => {
      expect(leftOf(dot)).toBeCloseTo(at(scores[j]), 3);
      expect(dot).toHaveAttribute('title', scores[j].toFixed(1));
    });
    const bar = within(item).getByTestId('spread-bar');
    expect(leftOf(bar)).toBeCloseTo(at(Math.min(...scores)), 3);
    expect(parseFloat(getComputedStyle(bar).width)).toBeCloseTo(at(Math.max(...scores)) - at(Math.min(...scores)), 3);
  });
  for (const tick of [0, 10, 20, 30]) expect(leftOf(screen.getByText(String(tick)))).toBeCloseTo(at(tick), 3);
});

test('ScoreSpread sits a zero score at the left edge and prints it as 0.0', () => {
  const [, helm] = drawRows();
  expect(within(helm).getByText('0.0 to 13.6', { exact: true })).toBeInTheDocument();
  expect(dotsOf(helm)[0]).toHaveStyle({ left: '0%' });
});

test('ScoreSpread clamps a score above 35 to the right edge', () => {
  const [, , anthony] = drawRows();
  expect(dotsOf(anthony)[0]).toHaveStyle({ left: '100%' });
});

// Forced-colours mode repaints a plain background in the page colour. A mark keeps
// its colour only through a (forced-colors: active) rule that sets CanvasText.
function forcedColoursRules() {
  const rules = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule.media && rule.media.mediaText.includes('forced-colors')) rules.push(...rule.cssRules);
    }
  }
  return rules;
}
const keepsCanvasText = (node) => forcedColoursRules().some(
  (rule) => node.matches(rule.selectorText) && rule.style.getPropertyValue('background-color').toLowerCase() === 'canvastext'
);

test('ScoreSpread marks keep a CanvasText fill in forced colours: the key swatch, and each row bar, position dot and latest dot', () => {
  const items = drawRows();
  const marks = [
    screen.getByTestId('spread-key-range'),
    ...items.flatMap((item) => [within(item).getByTestId('spread-bar'), within(item).getByTestId('spread-pos'), ...latestOf(item)]),
  ];
  expect(marks).toHaveLength(10);
  for (const mark of marks) expect(keepsCanvasText(mark)).toBe(true);
});

test('ScoreSpread earlier-game dots stay open rings in forced colours, so the latest dot is the only filled one', () => {
  for (const item of drawRows()) {
    const earlier = dotsOf(item).filter((dot) => dot.dataset.latest !== 'true');
    expect(earlier).toHaveLength(2);
    for (const dot of earlier) expect(keepsCanvasText(dot)).toBe(false);
  }
});
