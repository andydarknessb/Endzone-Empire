import React from 'react';
import { screen, within } from '@testing-library/react';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import WaiverSummary from './WaiverSummary';

const NOW = new Date('2026-09-24T12:00:00Z');
const in_ = (ms) => new Date(NOW.getTime() + ms).toISOString();
const H = 3600 * 1000;

const base = {
  now: NOW,
  nextClear: null,
  pendingCount: 0,
  faab: null,
  waiverPriority: 7,
  roster: { count: 18, capacity: 20, atCapacity: false },
};

const renderStrip = (over) => renderWithProviders(<WaiverSummary {...base} {...over} />);

test('a per-player Clear time shows the countdown and names the player', () => {
  renderStrip({ nextClear: { at: in_(14 * H + 22 * 60000), kind: 'player', playerName: 'Tyjae Spears' } });
  const tile = screen.getByTestId('waiver-summary-next-clear');
  // The units are spelled (Pixel 24 makes "14h 22m" hard to read): "14 h 22 min", and a screen reader hears the words.
  expect(within(tile).getByText('14 h 22 min')).toBeInTheDocument();
  expect(within(tile).getByText('14 hours 22 minutes')).toBeInTheDocument();
  expect(within(tile).getByText(/Tyjae Spears clears/)).toBeInTheDocument();
});

test('while the blanket clear time runs it says waivers clear, with no player', () => {
  renderStrip({ nextClear: { at: in_(3 * H), kind: 'blanket', playerName: null }, pendingCount: 2 });
  const tile = screen.getByTestId('waiver-summary-next-clear');
  expect(within(tile).getByText('3 h 0 min')).toBeInTheDocument();
  expect(within(tile).getByText(/Waivers clear/)).toBeInTheDocument();
});

// The house style (spec #1737): no leading zero unit, the last minute reads
// Under 1m, and an arrived Clear time says so in the strip's own words.
test('under an hour drops the hours, the last minute reads Under 1m, and an arrived clear says clearing now', () => {
  const tileText = (ms) => {
    const { unmount } = renderStrip({ nextClear: { at: in_(ms), kind: 'blanket', playerName: null } });
    const text = screen.getByTestId('waiver-summary-next-clear').textContent;
    unmount();
    return text;
  };
  expect(tileText(59 * 60000 + 40000)).toContain('59\u00a0min');
  expect(tileText(59 * 60000 + 40000)).not.toContain('0\u00a0h');
  expect(tileText(30000)).toContain('Under 1\u00a0min');
  expect(tileText(-1000)).toContain('Clearing now');
});

test('no pending claims shows none', () => {
  renderStrip({});
  const tile = screen.getByTestId('waiver-summary-next-clear');
  expect(within(tile).getByText('None')).toBeInTheDocument();
  expect(within(tile).getByText('No pending claims')).toBeInTheDocument();
});

test('the copy never says claims process at a single time', () => {
  const { container } = renderStrip({ nextClear: { at: in_(H), kind: 'blanket', playerName: null } });
  expect(container.textContent).not.toMatch(/claims process at/i);
});

test('a two-day countdown spells days and hours, and Full at capacity is a word chip in Ink, not a colour', () => {
  renderStrip({ nextClear: { at: in_(64 * H), kind: 'blanket', playerName: null }, roster: { count: 15, capacity: 15, atCapacity: true } });
  expect(within(screen.getByTestId('waiver-summary-next-clear')).getByText('2 days 16 h')).toBeInTheDocument();
  expect(screen.getByText('Full')).toHaveStyle({ border: '2px solid var(--ps-ink)' });
});

test('a FAAB league shows FAAB left after pending bids, with Waiver priority as the tiebreaker', () => {
  renderStrip({ faab: { committed: 24, left: 62 }, pendingCount: 3 });
  const faab = screen.getByTestId('waiver-summary-faab');
  expect(within(faab).getByText('$62')).toBeInTheDocument();
  expect(within(faab).getByText('$24 bid on 3 pending claims')).toBeInTheDocument();
  const priority = screen.getByTestId('waiver-summary-priority');
  expect(within(priority).getByText('#7')).toBeInTheDocument();
  expect(within(priority).getByText(/Breaks equal bids/)).toBeInTheDocument();
});

test('a priority league shows Waiver priority and no FAAB tile', () => {
  renderStrip({});
  expect(screen.queryByTestId('waiver-summary-faab')).not.toBeInTheDocument();
  expect(within(screen.getByTestId('waiver-summary-priority')).getByText('#7')).toBeInTheDocument();
});

test('a team with no Waiver priority yet reads TBD', () => {
  renderStrip({ waiverPriority: null });
  expect(within(screen.getByTestId('waiver-summary-priority')).getByText('TBD')).toBeInTheDocument();
});

test('the roster count flags a required drop at Roster capacity', () => {
  renderStrip({ roster: { count: 20, capacity: 20, atCapacity: true } });
  const roster = screen.getByTestId('waiver-summary-roster');
  expect(within(roster).getByText('20/20')).toBeInTheDocument();
  expect(within(roster).getByText('Full')).toBeInTheDocument();
  expect(within(roster).getByText('Every claim needs a drop.')).toBeInTheDocument();
});

test('under capacity there is no drop flag, and an unknown count hides the tile', () => {
  const { unmount } = renderStrip({});
  expect(screen.queryByText('Full')).not.toBeInTheDocument();
  expect(within(screen.getByTestId('waiver-summary-roster')).getByText('18/20')).toBeInTheDocument();
  unmount();
  renderStrip({ roster: null });
  expect(screen.queryByTestId('waiver-summary-roster')).not.toBeInTheDocument();
});

test('a due claim with no Clear time reads clearing now and names the player', () => {
  renderStrip({ nextClear: { at: null, kind: 'due', playerName: 'Tyjae Spears' }, pendingCount: 1 });
  const tile = screen.getByTestId('waiver-summary-next-clear');
  expect(within(tile).getByText('Clearing now')).toBeInTheDocument();
  expect(within(tile).getByText('Tyjae Spears resolves at the next run')).toBeInTheDocument();
  expect(tile.textContent).not.toContain('No pending claims');
});

test('a due claim with no player name says your next claim', () => {
  renderStrip({ nextClear: { at: null, kind: 'due', playerName: null }, pendingCount: 1 });
  expect(within(screen.getByTestId('waiver-summary-next-clear')).getByText('Your next claim resolves at the next run')).toBeInTheDocument();
});
