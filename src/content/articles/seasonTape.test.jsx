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

test('SeasonTape hides every dot and number from the accessibility tree', () => {
  drawTape();
  const visuals = [
    ...screen.getAllByTestId('tape-dot'), ...screen.getAllByTestId('tape-count'), ...screen.getAllByTestId('tape-week'),
  ];
  // eslint-disable-next-line testing-library/no-node-access
  for (const node of visuals) expect(node.closest('[aria-hidden="true"]')).not.toBeNull();
});
