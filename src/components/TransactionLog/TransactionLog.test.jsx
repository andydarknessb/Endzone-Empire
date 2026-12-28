import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { useNavigate } from 'react-router-dom';
import TransactionLog from './TransactionLog';
import { clearLeagueCache } from '../../hooks/useLeague';
import { invalidate } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';

// Records the Decision card's props while rendering the real card (a plain
// function, so restoreAllMocks in afterEach cannot blank it).
const mockCardProps = [];
jest.mock('../../widgets/player-decision-card', () => {
  const actual = jest.requireActual('../../widgets/player-decision-card');
  const Recording = (props) => {
    mockCardProps.push(props);
    return actual.default(props);
  };
  return { ...actual, __esModule: true, default: Recording };
});

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// Wed 2026-07-15 12:00 local — fixed "now" so Today/Yesterday/short-date
// boundaries in the day grouping aren't at the mercy of when the suite runs.
const NOW = new Date(2026, 6, 15, 12, 0, 0).getTime();

const renderScreen = (leagueId = 1) =>
  renderWithProviders(<TransactionLog />, {
    path: '/league/:leagueId/activity',
    route: `/league/${leagueId}/activity`,
  });

// The page waits for the league row (useLeague) before it shows the filter
// bar; the default fixture is a fantasy league.
const mockTransactions = (data, league = { id: 1, name: 'Sunday Ballers', pickem_only: false }) => {
  apiClient.get.mockImplementation((url) => {
    if (url.includes('/transactions')) return Promise.resolve({ data });
    if (/\/api\/league\/\d+$/.test(url)) return Promise.resolve({ data: { league, teams: [] } });
    return new Promise(() => {}); // the Decision card's /card read: never resolves
  });
};

const txn = (overrides = {}) => ({
  id: 1,
  type: 'waiver',
  team_name: "Alice's Team",
  player_name: 'Breece Hall',
  dropped_player_name: null,
  detail: { playerId: 7, bid: 12 },
  created_at: new Date(NOW - 60 * 60 * 1000).toISOString(),
  ...overrides,
});

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  // useLeague's module cache would otherwise carry one test's league row
  // (permanently fresh under the pinned Date.now) into the next.
  clearLeagueCache();
  invalidate(['league-transactions'], { reload: false });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test('shows skeleton placeholders before data arrives', () => {
  apiClient.get.mockReturnValue(new Promise(() => {}));
  renderScreen();
  expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
});

test('fetches transactions for the league on mount', async () => {
  mockTransactions([]);
  renderScreen(5);

  await screen.findByText(/The league is quiet/);
  expect(apiClient.get).toHaveBeenCalledWith('/api/league/5/transactions');
});

test('shows an empty state when there is no activity', async () => {
  mockTransactions([]);
  renderScreen();

  expect(
    await screen.findByText(
      'The league is quiet. Recent transactions, trades, and commissioner actions will appear here.'
    )
  ).toBeInTheDocument();
});

test('shows an error alert when the fetch fails', async () => {
  apiClient.get.mockRejectedValue({
    response: { data: { error: 'transactions unavailable' } },
  });
  renderScreen();

  expect(await screen.findByText('transactions unavailable')).toBeInTheDocument();
});

test('groups rows under Today, Yesterday, and short-date headers', async () => {
  mockTransactions([
    txn({ id: 1, created_at: new Date(NOW - 60 * 60 * 1000).toISOString() }), // today
    txn({ id: 2, created_at: new Date(2026, 6, 14, 9, 0, 0).toISOString() }), // yesterday
    txn({ id: 3, created_at: new Date(2026, 6, 5, 9, 0, 0).toISOString() }), // same-year short date
    txn({ id: 4, created_at: new Date(2025, 6, 1, 9, 0, 0).toISOString() }), // prior-year short date
  ]);
  renderScreen();

  await screen.findByTestId('txn-1');
  const headers = screen.getAllByTestId('day-header').map((el) => el.textContent);
  expect(headers).toEqual(['Today', 'Yesterday', 'Jul 5', 'Jul 1, 2025']);
});

test('renders an add transaction row with the team name and player link', async () => {
  mockTransactions([
    txn({ id: 1, type: 'add', team_name: "Bob's Team", player_name: 'Justin Jefferson', detail: { playerId: 1 } }),
  ]);
  renderScreen();

  const row = await screen.findByTestId('txn-1');
  expect(within(row).getByTestId('txn-desc')).toHaveTextContent("Bob's Team added Justin Jefferson");
  expect(within(row).getByText('Add')).toBeInTheDocument();
});

test('renders a drop transaction row', async () => {
  mockTransactions([
    txn({ id: 2, type: 'drop', team_name: "Bob's Team", player_name: 'Zach Wilson', detail: { playerId: 2 } }),
  ]);
  renderScreen();

  const row = await screen.findByTestId('txn-2');
  expect(within(row).getByTestId('txn-desc')).toHaveTextContent("Bob's Team dropped Zach Wilson");
});

test('renders a waiver claim with the bid and a dropped-player suffix', async () => {
  mockTransactions([
    txn({
      id: 3,
      type: 'waiver',
      team_name: "Alice's Team",
      player_name: 'Breece Hall',
      dropped_player_name: 'Zach Wilson',
      detail: { playerId: 7, droppedPlayerId: 9, bid: 12 },
    }),
  ]);
  renderScreen();

  const row = await screen.findByTestId('txn-3');
  expect(within(row).getByTestId('txn-desc')).toHaveTextContent(
    "Alice's Team claimed Breece Hall · $12 FAAB, dropped Zach Wilson"
  );
});

test('renders a rich trade description with both team names and player links', async () => {
  mockTransactions([
    txn({
      id: 4,
      type: 'trade',
      team_name: "Alice's Team",
      player_name: null,
      detail: {
        tradeId: 1,
        proposingTeamId: 10,
        receivingTeamId: 20,
        proposingTeamName: "Alice's Team",
        receivingTeamName: "Bob's Team",
        items: [
          { playerId: 1, playerName: 'Player A', fromTeamId: 10, toTeamId: 20 },
          { playerId: 2, playerName: 'Player B', fromTeamId: 20, toTeamId: 10 },
        ],
      },
    }),
  ]);
  renderScreen();

  const row = await screen.findByTestId('txn-4');
  expect(within(row).getByTestId('txn-desc')).toHaveTextContent(
    "Alice's Team traded Player A to Bob's Team for Player B"
  );
});

test('falls back to a generic sentence for trade rows logged before rich detail existed', async () => {
  mockTransactions([
    txn({ id: 5, type: 'trade', team_name: 'Team A', player_name: null, detail: {} }),
  ]);
  renderScreen();

  const row = await screen.findByTestId('txn-5');
  expect(within(row).getByTestId('txn-desc')).toHaveTextContent('Team A completed a trade');
});

test('renders commissioner and stat-correction descriptions', async () => {
  mockTransactions([
    txn({ id: 6, type: 'commissioner', team_name: 'Team B', player_name: null, detail: {} }),
    txn({
      id: 7,
      type: 'stat_correction',
      team_name: null,
      player_name: null,
      detail: { season: 2026, week: 4, changes: [{ matchupId: 9 }, { matchupId: 11 }] },
    }),
  ]);
  renderScreen();

  expect(await screen.findByText('commissioner action')).toBeInTheDocument();
  expect(
    screen.getByText('NFL stat correction updated 2 matchup scores in week 4')
  ).toBeInTheDocument();
});

// #1134: a `recap` row (league-wide, no team) reads its own sentence rather
// than the blank description it used to fall through to.
test('renders a recap description', async () => {
  mockTransactions([
    txn({ id: 8, type: 'recap', team_name: null, player_name: null, detail: { season: 2026, week: 4 } }),
  ]);
  renderScreen();

  const row = await screen.findByTestId('txn-8');
  expect(within(row).getByTestId('txn-desc')).toHaveTextContent('Week 4 recap published');
});

test('filters rows by transaction type', async () => {
  mockTransactions([
    txn({ id: 1, type: 'add', team_name: "Alice's Team", detail: { playerId: 1 } }),
    txn({ id: 2, type: 'drop', team_name: "Alice's Team", detail: { playerId: 2 } }),
    txn({ id: 3, type: 'waiver', team_name: "Alice's Team", detail: { playerId: 3 } }),
  ]);
  renderScreen();

  await screen.findByTestId('txn-1');
  expect(screen.getByTestId('txn-2')).toBeInTheDocument();
  expect(screen.getByTestId('txn-3')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('radio', { name: 'Adds' }));

  expect(screen.getByTestId('txn-1')).toBeInTheDocument();
  expect(screen.queryByTestId('txn-2')).not.toBeInTheDocument();
  expect(screen.queryByTestId('txn-3')).not.toBeInTheDocument();
});

test('filters rows by team', async () => {
  mockTransactions([
    txn({ id: 1, type: 'add', team_name: "Alice's Team", detail: { playerId: 1 } }),
    txn({ id: 2, type: 'add', team_name: "Bob's Team", detail: { playerId: 2 } }),
  ]);
  renderScreen();

  await screen.findByTestId('txn-1');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Team' }), "Bob's Team");

  expect(screen.queryByTestId('txn-1')).not.toBeInTheDocument();
  expect(screen.getByTestId('txn-2')).toBeInTheDocument();
});

test('shows a filtered-empty message distinct from the true empty state', async () => {
  mockTransactions([txn({ id: 1, type: 'add', detail: { playerId: 1 } })]);
  renderScreen();

  await screen.findByTestId('txn-1');
  await userEvent.click(screen.getByRole('radio', { name: 'Trades' }));

  expect(screen.getByText('No activity matches these filters')).toBeInTheDocument();
});

test('shows 30 rows initially and reveals more on demand', async () => {
  const many = Array.from({ length: 35 }, (_, i) =>
    txn({
      id: i + 1,
      type: 'add',
      detail: { playerId: i + 1 },
      created_at: new Date(NOW - i * 60 * 1000).toISOString(),
    })
  );
  mockTransactions(many);
  renderScreen();

  await screen.findByTestId('txn-1');
  expect(screen.getByTestId('txn-30')).toBeInTheDocument();
  expect(screen.queryByTestId('txn-31')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Show more' }));

  expect(screen.getByTestId('txn-35')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
});

test('clicking a player name opens the Decision card', async () => {
  mockTransactions([
    txn({ id: 1, type: 'add', team_name: "Bob's Team", player_name: 'Justin Jefferson', detail: { playerId: 1 } }),
  ]);
  renderScreen();

  await screen.findByTestId('txn-1');
  await userEvent.click(screen.getByRole('button', { name: 'Justin Jefferson' }));

  expect(await screen.findByTestId('decision-card')).toBeInTheDocument();
});

test('opening a player renders the Decision card', async () => {
  mockTransactions([
    txn({ id: 1, type: 'add', team_name: "Bob's Team", player_name: 'Justin Jefferson', detail: { playerId: 1 } }),
  ]);
  renderScreen();

  await screen.findByTestId('txn-1');
  await userEvent.click(screen.getByRole('button', { name: 'Justin Jefferson' }));

  await screen.findByTestId('decision-card');
  expect(mockCardProps[mockCardProps.length - 1]).toMatchObject({ open: true });
});

// #1311, ADR 0040 ruling (c): TransactionLog has no roster fact of its own
// to classify a segment's player by, so it passes `context={fromCard()}`
// (#1514) and the card's own `availability.state` decides which action bar
// renders.
test("the Decision card derives its context from the /card payload once it answers", async () => {
  apiClient.get.mockImplementation((url) => {
    if (url.includes('/transactions')) {
      return Promise.resolve({
        data: [txn({ id: 1, type: 'add', team_name: "Bob's Team", player_name: 'Justin Jefferson', detail: { playerId: 1 } })],
      });
    }
    if (/\/api\/league\/\d+$/.test(url)) {
      return Promise.resolve({ data: { league: { id: 1, name: 'Sunday Ballers', pickem_only: false }, teams: [] } });
    }
    if (url.includes('/card?')) {
      return Promise.resolve({ data: { availability: { state: 'rostered' } } });
    }
    return new Promise(() => {});
  });
  renderScreen();

  await screen.findByTestId('txn-1');
  await userEvent.click(screen.getByRole('button', { name: 'Justin Jefferson' }));

  expect(await screen.findByTestId('decision-card-propose-trade')).toBeInTheDocument();
  expect(screen.queryByTestId('decision-card-open-lineup')).not.toBeInTheDocument();
});

// Formal review round 1, f2: the sibling case - a log entry about the
// viewer's OWN player (availability.state 'my_team') renders the other
// branch, Open lineup, not Propose trade.
test("the Decision card renders Open lineup for a viewer's own player (availability my_team)", async () => {
  apiClient.get.mockImplementation((url) => {
    if (url.includes('/transactions')) {
      return Promise.resolve({
        data: [txn({ id: 1, type: 'add', team_name: "Bob's Team", player_name: 'Justin Jefferson', detail: { playerId: 1 } })],
      });
    }
    if (/\/api\/league\/\d+$/.test(url)) {
      return Promise.resolve({ data: { league: { id: 1, name: 'Sunday Ballers', pickem_only: false }, teams: [] } });
    }
    if (url.includes('/card?')) {
      return Promise.resolve({ data: { availability: { state: 'my_team' } } });
    }
    return new Promise(() => {});
  });
  renderScreen();

  await screen.findByTestId('txn-1');
  await userEvent.click(screen.getByRole('button', { name: 'Justin Jefferson' }));

  expect(await screen.findByTestId('decision-card-open-lineup')).toBeInTheDocument();
  expect(screen.queryByTestId('decision-card-propose-trade')).not.toBeInTheDocument();
});

// Regression (#1112): TransactionLog used to find a player's link position
// by matching its name against the flat sentence, which resolved the wrong
// player whenever one name prefixed another. A waiver claiming "Josh Allen"
// while dropping "Josh Allen Jr." must open the RIGHT player for each name.
test('a dropped player whose name prefixes the added player\'s name opens its own quick view', async () => {
  mockTransactions([
    txn({
      id: 1,
      type: 'waiver',
      team_name: "Alice's Team",
      player_name: 'Josh Allen',
      dropped_player_name: 'Josh Allen Jr.',
      detail: { playerId: 1, droppedPlayerId: 2, bid: 5 },
    }),
  ]);
  renderScreen();

  await screen.findByTestId('txn-1');

  await userEvent.click(screen.getByRole('button', { name: 'Josh Allen Jr.' }));
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/players/2/card?leagueId=1'));
  await userEvent.click(screen.getByTestId('decision-card-close'));
  await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());

  await userEvent.click(screen.getByRole('button', { name: 'Josh Allen' }));
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/players/1/card?leagueId=1'));
});

// --- Pick'em-only leagues ---

const pickemLeague = { id: 1, name: 'Office Pool', pickem_only: true };

test("a pick'em-only league gets no Adds/Drops/Waivers/Trades toggles and an honest empty state", async () => {
  mockTransactions([], pickemLeague);
  renderScreen();

  expect(await screen.findByText('The league is quiet. Commissioner actions will appear here.')).toBeInTheDocument();
  expect(screen.queryByText(/Recent transactions, trades/)).not.toBeInTheDocument();
  const group = screen.getByRole('radiogroup', { name: 'Filter by transaction type' });
  expect(within(group).getByRole('radio', { name: 'All' })).toBeInTheDocument();
  expect(within(group).getByRole('radio', { name: 'Commissioner' })).toBeInTheDocument();
  for (const name of ['Adds', 'Drops', 'Waivers', 'Trades']) {
    expect(within(group).queryByRole('radio', { name })).not.toBeInTheDocument();
  }
  // The Team filter still applies (commissioner actions name a team).
  expect(screen.getByLabelText('Team')).toBeInTheDocument();
});

test("a pick'em-only league still lists commissioner actions and the Team filter narrows them", async () => {
  mockTransactions([
    txn({ id: 1, type: 'commissioner', team_name: "Bob's Team", player_name: null, detail: { action: 'remove_team_avatar' } }),
    txn({ id: 2, type: 'commissioner', team_name: "Alice's Team", player_name: null, detail: { action: 'grant_co_commissioner' } }),
  ], pickemLeague);
  renderScreen();

  expect(await screen.findByTestId('txn-1')).toHaveTextContent("Bob's Team commissioner action");
  expect(screen.getByTestId('txn-2')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Team'), "Bob's Team");
  expect(screen.getByTestId('txn-1')).toBeInTheDocument();
  expect(screen.queryByTestId('txn-2')).not.toBeInTheDocument();
});

test('a fantasy league keeps every type toggle and the fantasy empty state', async () => {
  mockTransactions([]);
  renderScreen();

  expect(
    await screen.findByText('The league is quiet. Recent transactions, trades, and commissioner actions will appear here.')
  ).toBeInTheDocument();
  const group = screen.getByRole('radiogroup', { name: 'Filter by transaction type' });
  for (const name of ['All', 'Adds', 'Drops', 'Waivers', 'Trades', 'Commissioner']) {
    expect(within(group).getByRole('radio', { name })).toBeInTheDocument();
  }
});

test("the filter bar waits for the league row, so a pick'em league never flashes the roster-move toggles", async () => {
  let resolveLeague;
  apiClient.get.mockImplementation((url) => {
    if (url.includes('/transactions')) return Promise.resolve({ data: [] });
    if (/\/api\/league\/\d+$/.test(url)) return new Promise((resolve) => { resolveLeague = resolve; });
    return new Promise(() => {});
  });
  renderScreen();

  // Transactions are back but the row is not: still the skeleton, no toggles.
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/league/1/transactions'));
  expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  expect(screen.queryByRole('radio', { name: 'Adds' })).not.toBeInTheDocument();

  await act(async () => { resolveLeague({ data: { league: pickemLeague, teams: [] } }); });

  expect(await screen.findByText('The league is quiet. Commissioner actions will appear here.')).toBeInTheDocument();
  expect(screen.queryByRole('radio', { name: 'Adds' })).not.toBeInTheDocument();
});

// A hash edit from one league's Activity to another keeps this element
// mounted (same route, new param): filters, rows and the league row must all
// start over for the new league.
function SwitchLeagueButton() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate('/league/2/activity')}>go to league 2</button>;
}

test('switching leagues in place resets the filters and re-shapes the page for the new league', async () => {
  const leagues = {
    1: { id: 1, name: 'Sunday Ballers', pickem_only: false },
    2: { id: 2, name: 'Office Pool', pickem_only: true },
  };
  apiClient.get.mockImplementation((url) => {
    const m = url.match(/\/api\/league\/(\d+)(\/transactions)?$/);
    if (m && m[2]) return Promise.resolve({ data: m[1] === '1' ? [txn({ id: 1, type: 'add' })] : [] });
    if (m) return Promise.resolve({ data: { league: leagues[m[1]], teams: [] } });
    return new Promise(() => {});
  });
  renderWithProviders(
    <>
      <TransactionLog />
      <SwitchLeagueButton />
    </>,
    { path: '/league/:leagueId/activity', route: '/league/1/activity' }
  );
  await screen.findByTestId('txn-1');
  await userEvent.click(screen.getByRole('radio', { name: 'Adds' }));
  expect(screen.getByRole('radio', { name: 'Adds' })).toHaveAttribute('aria-checked', 'true');

  await userEvent.click(screen.getByRole('button', { name: 'go to league 2' }));

  expect(await screen.findByText('The league is quiet. Commissioner actions will appear here.')).toBeInTheDocument();
  expect(screen.queryByTestId('txn-1')).not.toBeInTheDocument(); // league 1's rows are gone
  expect(screen.queryByRole('radio', { name: 'Adds' })).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
  expect(apiClient.get).toHaveBeenCalledWith('/api/league/2/transactions');
});

test('draws a PosTag inside the description for a player with a position, none without (#2463)', async () => {
  mockTransactions([
    txn({ id: 1, player_position: 'WR' }),
    txn({ id: 2 }),
  ]);
  renderScreen();

  const withPos = await screen.findByTestId('txn-1');
  expect(
    within(within(withPos).getByTestId('txn-desc')).getByText('WR')
  ).toHaveAttribute('data-position', 'wr');
  const withoutPos = within(screen.getByTestId('txn-2')).getByTestId('txn-desc');
  // eslint-disable-next-line testing-library/no-node-access
  expect(withoutPos.querySelector('[data-position]')).toBeNull();
});

// --- First paint from the device copy (ADR 0074, spec #3633) ---

const LEAGUE_ROW = { league: { id: 1, name: 'Sunday Ballers', pickem_only: false }, teams: [], viewerTeamId: null };

// Both reads answer from the test's own promises; the card's read never answers.
const routeReads = (league, feed) => {
  apiClient.get.mockImplementation((url) => {
    if (url.includes('/transactions')) return feed;
    if (/\/api\/league\/\d+$/.test(url)) return league;
    return new Promise(() => {});
  });
};

describe('first paint from the device copy', () => {
  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  }
  const addRow = (name) => txn({ id: 1, type: 'add', team_name: "Bob's Team", player_name: name, detail: { playerId: 1 } });

  beforeEach(() => {
    startDeviceSession();
    invalidate(undefined, { reload: false });
    window.localStorage.clear();
    claimDevice({ id: 1 });
  });

  test('paints the device copies of the league row and the feed while both requests are pending', () => {
    saveDeviceCopy(['league', '1'], LEAGUE_ROW);
    saveDeviceCopy(['league-transactions', '1'], [txn({ id: 1 })]);
    routeReads(new Promise(() => {}), new Promise(() => {}));

    renderScreen();

    expect(screen.getByTestId('txn-1')).toBeInTheDocument();
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
  });

  test('a feed that lands replaces the copy in place, without a remount, and the device copy holds the new rows', async () => {
    saveDeviceCopy(['league', '1'], LEAGUE_ROW);
    saveDeviceCopy(['league-transactions', '1'], [addRow('Old Name')]);
    const feed = deferred();
    routeReads(new Promise(() => {}), feed.promise);
    renderScreen();
    const row = screen.getByTestId('txn-1');
    expect(within(row).getByTestId('txn-desc')).toHaveTextContent('Old Name');

    await act(async () => { feed.resolve({ data: [addRow('New Name')] }); });

    expect(within(row).getByTestId('txn-desc')).toHaveTextContent('New Name');
    expect(screen.getByTestId('txn-1')).toBe(row);
    await waitFor(() => expect(readDeviceCopy(['league-transactions', '1']).data[0].player_name).toBe('New Name'));
  });

  test('a 500 on the feed while a copy is on screen: the error panel shows alone and the copy stays on the device', async () => {
    saveDeviceCopy(['league', '1'], LEAGUE_ROW);
    saveDeviceCopy(['league-transactions', '1'], [txn({ id: 1 })]);
    const feed = deferred();
    routeReads(new Promise(() => {}), feed.promise);
    renderScreen();
    expect(screen.getByTestId('txn-1')).toBeInTheDocument();

    await act(async () => { feed.reject({ response: { status: 500, data: { error: 'boom' } } }); });

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.getByText('League activity')).toBeInTheDocument();
    expect(screen.queryByTestId('txn-1')).not.toBeInTheDocument();
    expect(readDeviceCopy(['league-transactions', '1'])).toBeDefined();
  });

  test('a 403 on the feed takes the copy off the device', async () => {
    saveDeviceCopy(['league', '1'], LEAGUE_ROW);
    saveDeviceCopy(['league-transactions', '1'], [txn({ id: 1 })]);
    const feed = deferred();
    routeReads(new Promise(() => {}), feed.promise);
    renderScreen();
    await screen.findByTestId('txn-1');

    await act(async () => { feed.reject({ response: { status: 403, data: { error: 'forbidden' } } }); });

    expect(await screen.findByText('forbidden')).toBeInTheDocument();
    expect(readDeviceCopy(['league-transactions', '1'])).toBeUndefined();
  });

  test('a return visit whose feed fails shows the error alone, not the rows the store still holds', async () => {
    routeReads(Promise.resolve({ data: LEAGUE_ROW }), Promise.resolve({ data: [txn({ id: 1 })] }));
    const view = renderScreen();
    await screen.findByTestId('txn-1');
    view.unmount();

    const feed = deferred();
    routeReads(Promise.resolve({ data: LEAGUE_ROW }), feed.promise);
    renderScreen();
    await act(async () => { feed.reject({ response: { status: 500, data: { error: 'boom' } } }); });

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByTestId('txn-1')).not.toBeInTheDocument();
  });

  test('a first visit with no copies leaves device copies of the league row and the feed', async () => {
    routeReads(Promise.resolve({ data: LEAGUE_ROW }), Promise.resolve({ data: [txn({ id: 1 })] }));
    renderScreen();
    await screen.findByTestId('txn-1');

    await waitFor(() => expect(readDeviceCopy(['league', '1'])).toBeDefined());
    expect(readDeviceCopy(['league-transactions', '1'])).toBeDefined();
  });

  test('a player name opens nothing and requests nothing until the league row and the feed have both landed', async () => {
    saveDeviceCopy(['league', '1'], LEAGUE_ROW);
    saveDeviceCopy(['league-transactions', '1'], [addRow('Justin Jefferson')]);
    const league = deferred();
    const feed = deferred();
    routeReads(league.promise, feed.promise);
    renderScreen();
    await screen.findByTestId('txn-1');

    // Both requests pending: a click opens nothing and requests nothing.
    await userEvent.click(screen.getByText('Justin Jefferson'));
    expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/api/players/'));

    // The league row lands first: the feed is still out, so the name stays plain text.
    await act(async () => { league.resolve({ data: LEAGUE_ROW }); });
    expect(screen.queryByRole('button', { name: 'Justin Jefferson' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Justin Jefferson'));
    expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/api/players/'));

    await act(async () => { feed.resolve({ data: [addRow('Justin Jefferson')] }); });
    await userEvent.click(screen.getByRole('button', { name: 'Justin Jefferson' }));

    expect(await screen.findByTestId('decision-card')).toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledWith('/api/players/1/card?leagueId=1');
  });

  test('a player name stays plain text while the league row is pending, even once the feed has landed', async () => {
    saveDeviceCopy(['league', '1'], LEAGUE_ROW);
    saveDeviceCopy(['league-transactions', '1'], [addRow('Justin Jefferson')]);
    const league = deferred();
    const feed = deferred();
    routeReads(league.promise, feed.promise);
    renderScreen();
    await screen.findByTestId('txn-1');

    // The feed lands first: the league row is still out, so the name stays plain text.
    await act(async () => { feed.resolve({ data: [addRow('Justin Jefferson')] }); });
    expect(screen.queryByRole('button', { name: 'Justin Jefferson' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Justin Jefferson'));
    expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/api/players/'));

    await act(async () => { league.resolve({ data: LEAGUE_ROW }); });
    await userEvent.click(screen.getByRole('button', { name: 'Justin Jefferson' }));
    expect(await screen.findByTestId('decision-card')).toBeInTheDocument();
  });
});
