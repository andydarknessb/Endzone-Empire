import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import apiClient from '../../../api/apiClient';
import { invalidate } from '../../../lib/resourceCache';
import RecentActivity from '../index';

/**
 * recent-activity slice tests (ticket #1105). The widget's one read is the
 * league transactions endpoint, via `entities/activity`'s
 * `useLeagueTransactions`, itself over the shared resource cache (`useResource`) -
 * `apiClient.get` is the whole seam to mock (mirrors
 * useLeagueTransactions.test.js and every other widget slice test).
 */
jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// useMediaQuery needs window.matchMedia, which jsdom does not implement.
// `mobile` flips the one 'max-width' query the widget's `down('sm')` check
// resolves to; every other query (e.g. prefers-reduced-motion, read by MUI
// internals) answers false. Mirrors ScoringFeed.test.jsx's own mock.
let mobile;
beforeEach(() => {
  // The feed is a shared cached read (ADR 0004): a never-answered request from one test would be joined by the next.
  invalidate(undefined, { reload: false });
  mobile = false;
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: /max-width/.test(query) ? mobile : false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
});

afterEach(() => {
  jest.clearAllMocks();
});

const NOW = new Date('2026-09-09T18:00:00.000Z').getTime();

// An 8-row fixture spanning every badge-bearing type plus a commissioner
// (team-less) row, each with a distinct, assertable sentence and timestamp.
const row = (overrides) => ({
  id: overrides.id,
  type: overrides.type,
  // `'team' in overrides`, not `??`: a commissioner fixture passes
  // `team: null` deliberately (a row with no Team), and `??` would silently
  // replace that null with the default.
  team_name: 'team' in overrides ? overrides.team : 'MyBallsHurts',
  player_name: overrides.player ?? 'Justin Jefferson',
  detail: overrides.detail ?? {},
  created_at: new Date(NOW - overrides.agoMs).toISOString(),
});

const EIGHT_ROWS = [
  row({ id: 1, type: 'add', team: 'MyBallsHurts', player: 'Tank Bigsby', agoMs: 2 * 60 * 60 * 1000 }),
  row({ id: 2, type: 'drop', team: 'Terrific T', player: 'Kenny Pickett', agoMs: 3 * 60 * 60 * 1000 }),
  row({
    id: 3,
    type: 'waiver',
    team: 'Sunday Scaries',
    player: 'Rashid Shaheed',
    detail: { bid: 12, droppedPlayerId: 9, },
    agoMs: 5 * 60 * 60 * 1000,
  }),
  row({
    id: 4,
    type: 'trade',
    team: 'Lakeshore Lions',
    detail: {
      proposingTeamId: 3,
      receivingTeamName: 'Iron Curtain',
      items: [
        { fromTeamId: 3, toTeamId: 4, playerName: 'Josh Jacobs', playerId: 11 },
        { fromTeamId: 4, toTeamId: 3, playerName: 'David Montgomery', playerId: 12 },
      ],
    },
    agoMs: 26 * 60 * 60 * 1000,
  }),
  row({ id: 5, type: 'commissioner', team: null, agoMs: 30 * 60 * 60 * 1000 }),
  row({ id: 6, type: 'add', team: 'Iron Curtain', player: 'Minnesota Vikings D/ST', agoMs: 4 * 24 * 60 * 60 * 1000 }),
  row({ id: 7, type: 'waiver', team: 'Prime Time', player: 'J.K. Dobbins', agoMs: 5 * 24 * 60 * 60 * 1000 }),
  row({ id: 8, type: 'drop', team: 'End Zone Elite', player: 'Zach Wilson', agoMs: 6 * 24 * 60 * 60 * 1000 }),
];

// Seventeen rows: the card's fetch limit, and what a 20-team league's rail shows
// beside its standings at md (#1993: ceil(20 * 5 / 6)).
const SEVENTEEN_ROWS = [
  ...EIGHT_ROWS,
  ...Array.from({ length: 9 }, (_, i) =>
    row({
      id: 9 + i,
      type: i % 2 === 0 ? 'add' : 'drop',
      team: 'Prime Time',
      player: `Depth Player ${i + 1}`,
      agoMs: (7 + i) * 24 * 60 * 60 * 1000,
    })
  ),
];

const mockGet = (result) => {
  apiClient.get.mockImplementation(() => {
    if (result && result.reject) return Promise.reject(result.reject);
    if (result && result.pending) return new Promise(() => {});
    return Promise.resolve(result);
  });
};

const renderWidget = (props = {}) => renderWithProviders(<RecentActivity leagueId={42} now={NOW} {...props} />);

test('the loading state holds seventeen skeleton rows and marks the card busy', async () => {
  mockGet({ pending: true });
  renderWidget();

  const card = await screen.findByTestId('recent-activity');
  expect(card).toHaveAttribute('aria-busy', 'true');
  expect(await screen.findAllByTestId('recent-activity-skeleton-row')).toHaveLength(17);
});

test('an eight-row fixture renders eight rows with the product kind tag per type, Team names and sentences', async () => {
  mockGet({ data: EIGHT_ROWS });
  renderWidget();

  const card = await screen.findByTestId('recent-activity');
  await screen.findAllByTestId('recent-activity-row');
  expect(card).toHaveAttribute('aria-busy', 'false');

  const rows = screen.getAllByTestId('recent-activity-row');
  expect(rows).toHaveLength(8);
  expect(screen.getByText('8 moves')).toBeInTheDocument(); // the plain meta count

  const byKind = {
    add: 'Add',
    drop: 'Drop',
    trade: 'Trade',
    waiver: 'Waiver',
  };

  Object.entries(byKind).forEach(([type, kind]) => {
    const typeRow = rows.find((r) => r.getAttribute('data-type') === type);
    expect(within(typeRow).getByTestId('recent-activity-kind')).toHaveTextContent(kind);
  });

  // Team names and sentences render verbatim from the entity's read model.
  expect(within(rows[0]).getByTestId('recent-activity-team')).toHaveTextContent('MyBallsHurts');
  expect(within(rows[0]).getByTestId('recent-activity-sentence')).toHaveTextContent('added Tank Bigsby');
  expect(within(rows[1]).getByTestId('recent-activity-sentence')).toHaveTextContent('dropped Kenny Pickett');
});

test('a commissioner row reads "Commissioner" and the Settings tag', async () => {
  mockGet({ data: EIGHT_ROWS });
  renderWidget();

  const rows = await screen.findAllByTestId('recent-activity-row');
  const commissionerRow = rows.find((r) => r.getAttribute('data-type') === 'commissioner');

  expect(within(commissionerRow).getByTestId('recent-activity-team')).toHaveTextContent('Commissioner');
  expect(within(commissionerRow).getByTestId('recent-activity-kind')).toHaveTextContent('Settings');
});

test('a row\'s relative time follows the widget\'s own helper (2h ago / Yesterday)', async () => {
  mockGet({ data: EIGHT_ROWS });
  renderWidget();

  const rows = await screen.findAllByTestId('recent-activity-row');
  const addRow = rows.find((r) => r.getAttribute('data-type') === 'add' && within(r).queryByText('added Tank Bigsby'));
  expect(within(addRow).getByTestId('recent-activity-time')).toHaveTextContent('2h ago');

  const commissionerRow = rows.find((r) => r.getAttribute('data-type') === 'commissioner');
  expect(within(commissionerRow).getByTestId('recent-activity-time')).toHaveTextContent('Yesterday');
});

test('the heading level follows headingLevel (ADR 0021)', async () => {
  mockGet({ data: EIGHT_ROWS });
  renderWidget({ headingLevel: 3 });

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getByRole('heading', { level: 3, name: 'Recent activity' })).toBeInTheDocument();
});

test('the tail links to /league/42/activity', async () => {
  mockGet({ data: EIGHT_ROWS });
  renderWidget();

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getByRole('link', { name: 'All activity' })).toHaveAttribute('href', '/league/42/activity');
});

test('below the sm breakpoint the card shows three rows, not seventeen', async () => {
  mobile = true;
  mockGet({ data: SEVENTEEN_ROWS });
  renderWidget();

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getAllByTestId('recent-activity-row')).toHaveLength(3);
  expect(screen.getByText('3 moves')).toBeInTheDocument(); // the count follows what's shown
  expect(screen.getByRole('link', { name: 'All activity' })).toBeInTheDocument();
});

test('below the sm breakpoint the loading skeleton also caps at three rows, not seventeen', async () => {
  // The skeleton follows the same breakpoint cap as the loaded rows (should-
  // fix from the formal review on PR #1121): 8 placeholders collapsing to 5
  // real rows the instant a mobile read lands would itself be the re-flow
  // the card's docblock says this design avoids.
  mobile = true;
  mockGet({ pending: true });
  renderWidget();

  expect(await screen.findAllByTestId('recent-activity-skeleton-row')).toHaveLength(3);
});

// Red-tell (#1993): a fetch limit still at 12 turns the first case red (the
// rail of a 20-team league would stop five rows short of its 17); ignoring
// `rowLimit` turns the next two red; letting it exceed the 17 fetched rows, or
// beat the phone cap, turns the last two red.
test('at and above md the card shows all seventeen rows it fetches, and counts them', async () => {
  mockGet({ data: SEVENTEEN_ROWS });
  renderWidget();

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getAllByTestId('recent-activity-row')).toHaveLength(17);
  expect(screen.getByText('17 moves')).toBeInTheDocument();
});

test('rowLimit caps the rows and the count at and above md', async () => {
  mockGet({ data: SEVENTEEN_ROWS });
  renderWidget({ rowLimit: 6 });

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getAllByTestId('recent-activity-row')).toHaveLength(6);
  expect(screen.getByText('6 moves')).toBeInTheDocument();
});

test('rowLimit caps the loading skeleton too', async () => {
  mockGet({ pending: true });
  renderWidget({ rowLimit: 6 });

  expect(await screen.findAllByTestId('recent-activity-skeleton-row')).toHaveLength(6);
});

test('rowLimit never raises the cap above the seventeen rows the card fetches', async () => {
  mockGet({ data: SEVENTEEN_ROWS });
  renderWidget({ rowLimit: 30 });

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getAllByTestId('recent-activity-row')).toHaveLength(17);
});

test('rowLimit does not raise the phone cap of three', async () => {
  mobile = true;
  mockGet({ data: SEVENTEEN_ROWS });
  renderWidget({ rowLimit: 7 });

  await screen.findAllByTestId('recent-activity-row');
  expect(screen.getAllByTestId('recent-activity-row')).toHaveLength(3);
});

// #1998: the dashboard stacks the card under the standings when the feed cannot
// fill the rail, so the card reports whether it is short of `rowLimit` rows. The
// feed is read once, here; the page never makes a second read to find out.
// Red-tells: comparing against the shown count (mobile cap included) turns the
// phone case red; `<=` for `<` turns the exact-fill case red; reporting while
// loading turns the loading case red.
describe('onFeedShort', () => {
  const lastReport = (spy) => spy.mock.calls[spy.mock.calls.length - 1]?.[0];

  test('a feed with fewer rows than rowLimit reports short', async () => {
    const onFeedShort = jest.fn();
    mockGet({ data: EIGHT_ROWS.slice(0, 3) });
    renderWidget({ rowLimit: 10, onFeedShort });

    await screen.findAllByTestId('recent-activity-row');
    expect(lastReport(onFeedShort)).toBe(true);
  });

  test('a feed that fills rowLimit exactly reports not short', async () => {
    const onFeedShort = jest.fn();
    mockGet({ data: SEVENTEEN_ROWS });
    renderWidget({ rowLimit: 10, onFeedShort });

    await screen.findAllByTestId('recent-activity-row');
    expect(lastReport(onFeedShort)).toBe(false);
  });

  test('an empty feed and a failed read both report short', async () => {
    const empty = jest.fn();
    mockGet({ data: [] });
    const { unmount } = renderWidget({ rowLimit: 10, onFeedShort: empty });
    await screen.findByTestId('recent-activity-empty');
    expect(lastReport(empty)).toBe(true);
    unmount();

    const failed = jest.fn();
    mockGet({ reject: { response: { status: 500 } } });
    renderWidget({ rowLimit: 10, onFeedShort: failed });
    await screen.findByRole('alert');
    expect(lastReport(failed)).toBe(true);
  });

  test('while loading it never reports short', async () => {
    const onFeedShort = jest.fn();
    mockGet({ pending: true });
    renderWidget({ rowLimit: 10, onFeedShort });

    await screen.findAllByTestId('recent-activity-skeleton-row');
    expect(onFeedShort).not.toHaveBeenCalledWith(true);
  });

  test('on a phone the wide rowLimit still decides, not the phone cap of three', async () => {
    mobile = true;
    const onFeedShort = jest.fn();
    mockGet({ data: EIGHT_ROWS });
    renderWidget({ rowLimit: 10, onFeedShort });

    await screen.findAllByTestId('recent-activity-row');
    expect(lastReport(onFeedShort)).toBe(true);
  });

  test('without rowLimit the fetch limit of seventeen is the fill line', async () => {
    const onFeedShort = jest.fn();
    mockGet({ data: EIGHT_ROWS });
    renderWidget({ onFeedShort });

    await screen.findAllByTestId('recent-activity-row');
    expect(lastReport(onFeedShort)).toBe(true);
  });
});

test('an empty response renders the empty-state sentence', async () => {
  mockGet({ data: [] });
  renderWidget();

  expect(await screen.findByTestId('recent-activity-empty')).toHaveTextContent('No moves yet this season.');
  expect(screen.queryByTestId('recent-activity-row')).not.toBeInTheDocument();
});

// #1134: `recap` is a league-wide row, teamless like commissioner, but must
// not read as "Commissioner" - its Team column stays empty.
test('a recap row renders the recap sentence, the Recap tag, and an empty Team column', async () => {
  mockGet({
    data: [row({ id: 9, type: 'recap', team: null, detail: { season: 2026, week: 4 }, agoMs: 60 * 60 * 1000 })],
  });
  renderWidget();

  const rows = await screen.findAllByTestId('recent-activity-row');
  expect(rows).toHaveLength(1);
  const recapRow = rows[0];

  expect(within(recapRow).getByTestId('recent-activity-sentence')).toHaveTextContent(
    'Week 4 recap published'
  );
  expect(within(recapRow).getByTestId('recent-activity-team')).toHaveTextContent('');
  expect(within(recapRow).getByTestId('recent-activity-kind')).toHaveTextContent('Recap');
});

// #1144: a stat_correction row is a teamless NFL data correction, not a
// commissioner action - ratifying #1134's own generalisation with the
// pinning test it shipped without. Reads `teamLabel` off the entity's read
// model; the widget makes no transaction-type decision of its own.
test('a teamless stat_correction row renders a blank Team column, not "Commissioner"', async () => {
  mockGet({
    data: [
      row({
        id: 10,
        type: 'stat_correction',
        team: null,
        detail: { week: 4, changes: [{ matchupId: 9 }] },
        agoMs: 60 * 60 * 1000,
      }),
    ],
  });
  renderWidget();

  const rows = await screen.findAllByTestId('recent-activity-row');
  expect(rows).toHaveLength(1);
  const statCorrectionRow = rows[0];

  expect(within(statCorrectionRow).getByTestId('recent-activity-team')).toHaveTextContent('');
  expect(within(statCorrectionRow).getByTestId('recent-activity-kind')).toHaveTextContent('Stat correction');
});

test('a failed read renders one danger panel and no rows, and Try again reads again', async () => {
  mockGet({ reject: { response: { status: 500 } } });
  renderWidget();

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('We could not load recent activity right now.');
  expect(screen.queryByTestId('recent-activity-row')).not.toBeInTheDocument();

  const reads = apiClient.get.mock.calls.length;
  mockGet({ data: EIGHT_ROWS });
  await userEvent.click(screen.getByRole('button', { name: 'Try loading recent activity again' }));
  expect(await screen.findAllByTestId('recent-activity-row')).toHaveLength(8);
  expect(apiClient.get.mock.calls.length).toBeGreaterThan(reads);
});

test('a row with at: null has an empty time slot and contains neither "1969" nor "Invalid Date"', async () => {
  const rowWithoutTime = {
    id: 11,
    type: 'add',
    team_name: 'MyBallsHurts',
    player_name: 'Test Player',
    created_at: null,
    detail: {},
  };
  mockGet({ data: [rowWithoutTime] });
  renderWidget();

  const rows = await screen.findAllByTestId('recent-activity-row');
  expect(rows).toHaveLength(1);
  const timeSlot = within(rows[0]).getByTestId('recent-activity-time');
  expect(timeSlot.textContent).toBe('');
  expect(rows[0]).not.toHaveTextContent(/1969/);
  expect(rows[0]).not.toHaveTextContent(/Invalid Date/);
});
