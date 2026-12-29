import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { invalidate } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import AdminDashboard from './AdminDashboard';

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

afterEach(() => {
  jest.clearAllMocks();
  // The overview lives in the shared resource store, so a test must not see the last test's answer.
  invalidate(undefined, { reload: false });
});

const overviewResponse = (overrides = {}) => ({
  users: { total: 42, signupsLast7Days: 3, signupsLast30Days: 11 },
  leagues: [
    { draft_status: 'completed', season_status: 'in_progress', count: 4 },
    { draft_status: 'pending', season_status: 'not_started', count: 2 },
  ],
  recentSignups: [
    { id: 1, username: 'alice', created_at: '2026-07-10T12:00:00.000Z' },
    { id: 2, username: 'bob', created_at: '2026-07-11T09:30:00.000Z' },
  ],
  sync: {
    scheduler: {
      lastTickAt: '2026-07-12T10:00:00.000Z',
      lastTickError: null,
      lastSyncAt: '2026-07-12T09:00:00.000Z',
    },
    statsCoverage: { season: 2026, week: 3, rows: 1500 },
    rapidApiConfigured: true,
  },
  errors: {
    sentryConfigured: true,
    errorsSinceBoot: 0,
    lastErrorAt: null,
    lastErrorMessage: null,
  },
  uptimeSec: 13320, // 3h 42m
  ...overrides,
});

const renderScreen = () => renderWithProviders(<AdminDashboard />, { route: '/admin', path: '/admin' });

test('shows skeleton placeholders before data arrives', () => {
  apiClient.get.mockReturnValue(new Promise(() => {}));
  renderScreen();
  expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
});

test('renders stat tiles, leagues table, sync health, and recent signups from a mocked overview', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  renderScreen();

  expect(await screen.findByRole('heading', { name: 'Admin Dashboard' })).toBeInTheDocument();

  // Stat tiles
  expect(screen.getByText('Total Users')).toBeInTheDocument();
  expect(screen.getByText('42')).toBeInTheDocument();
  expect(screen.getByText('3 / 11')).toBeInTheDocument();
  expect(screen.getByText('3h 42m')).toBeInTheDocument();
  expect(screen.getByText('Errors Since Boot')).toBeInTheDocument();
  expect(screen.getByText(/Sentry: configured/)).toBeInTheDocument();

  // Leagues table
  expect(screen.getByText('completed')).toBeInTheDocument();
  expect(screen.getByText('in_progress')).toBeInTheDocument();
  expect(screen.getByText('pending')).toBeInTheDocument();

  // Sync health
  expect(screen.getByText(/1500 stat rows through season 2026 week 3/)).toBeInTheDocument();
  expect(screen.getByText('RapidAPI configured')).toBeInTheDocument();

  // Recent signups
  expect(screen.getByText('alice')).toBeInTheDocument();
  expect(screen.getByText('bob')).toBeInTheDocument();
});

test('a red-tinted error tile shows the last error message and time when errorsSinceBoot > 0', async () => {
  apiClient.get.mockResolvedValue({
    data: overviewResponse({
      errors: {
        sentryConfigured: false,
        errorsSinceBoot: 4,
        lastErrorAt: '2026-07-12T08:00:00.000Z',
        lastErrorMessage: 'ECONNREFUSED',
      },
    }),
  });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  expect(screen.getByTestId('errors-since-boot-tile')).toHaveTextContent('4');
  expect(screen.getByText(/ECONNREFUSED/)).toBeInTheDocument();
  expect(screen.getByText(/Sentry: not configured/)).toBeInTheDocument();
});

test('shows a scheduler error and a warning RapidAPI chip when creds are missing', async () => {
  apiClient.get.mockResolvedValue({
    data: overviewResponse({
      sync: {
        scheduler: { lastTickAt: null, lastTickError: 'timeout', lastSyncAt: null },
        statsCoverage: { season: null, week: null, rows: 0 },
        rapidApiConfigured: false,
      },
    }),
  });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  expect(screen.getByText(/Last tick error: timeout/)).toBeInTheDocument();
  expect(screen.getByText('No stats synced yet')).toBeInTheDocument();
  expect(screen.getByText('RapidAPI missing')).toBeInTheDocument();
});

test('a 403 response shows the "Admin access required" message instead of crashing', async () => {
  apiClient.get.mockRejectedValue({ response: { status: 403 } });
  renderScreen();

  expect(await screen.findByText('Admin access required')).toBeInTheDocument();
  expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
});

test('clicking Sync Players POSTs the correct URL and body and renders the result', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockResolvedValue({ data: { playersUpserted: 250 } });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  await userEvent.click(screen.getByRole('button', { name: 'Sync Players' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/admin/sync/players', {})
  );
  expect(await screen.findByText(/playersUpserted/)).toBeInTheDocument();
});

test('typing a season includes it in the Sync Schedule request body', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockResolvedValue({ data: { gamesUpserted: 16 } });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  await userEvent.type(screen.getByLabelText('Season'), '2026');
  await userEvent.click(screen.getByRole('button', { name: 'Sync Schedule' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/admin/sync/schedule', { season: 2026 })
  );
  expect(await screen.findByText(/gamesUpserted/)).toBeInTheDocument();
});

test('a sync failure renders the server error in an error alert', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockRejectedValue({ response: { data: { error: 'RapidAPI request failed' } } });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  await userEvent.click(screen.getByRole('button', { name: 'Sync Injuries' }));

  expect(await screen.findByText('RapidAPI request failed')).toBeInTheDocument();
});

test('the Sync Stats button is disabled until a week is entered, then POSTs season+week', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockResolvedValue({ data: { playersUpdated: 30 } });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  const statsButton = screen.getByRole('button', { name: 'Sync Stats' });
  expect(statsButton).toBeDisabled();

  await userEvent.type(screen.getByLabelText('Season'), '2026');
  await userEvent.type(screen.getByLabelText('Week'), '3');
  expect(statsButton).toBeEnabled();

  await userEvent.click(statsButton);

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/admin/sync/stats', { season: 2026, week: 3 })
  );
  expect(await screen.findByText(/playersUpdated/)).toBeInTheDocument();
});

test('all sync buttons are disabled with a hint when rapidApiConfigured is false', async () => {
  apiClient.get.mockResolvedValue({
    data: overviewResponse({
      sync: {
        scheduler: { lastTickAt: null, lastTickError: null, lastSyncAt: null },
        statsCoverage: { season: null, week: null, rows: 0 },
        rapidApiConfigured: false,
      },
    }),
  });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  expect(screen.getByText(/RapidAPI credentials are not configured/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sync Players' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Sync Schedule' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Sync Injuries' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Sync Stats' })).toBeDisabled();
  // Free-source enrichment jobs don't need RapidAPI, so they stay enabled.
  expect(screen.getByRole('button', { name: /Sync ADP/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Sync Season Stats/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Sync Team Defenses' })).toBeEnabled();
});

test('clicking Sync Team Defenses POSTs to its admin sync route (no season/week needed)', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockResolvedValue({ data: { teamsInserted: 30, totalDefTeams: 32 } });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  await userEvent.click(screen.getByRole('button', { name: 'Sync Team Defenses' }));

  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/api/admin/sync/defenses', {}));
  expect(await screen.findByText(/teamsInserted/)).toBeInTheDocument();
});

test('clicking an enrichment job POSTs to its admin sync route', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockResolvedValue({ data: { format: 'half-ppr', playersUpdated: 161 } });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  await userEvent.click(screen.getByRole('button', { name: /Sync ADP/ }));

  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/api/admin/sync/adp', {}));
  expect(await screen.findByText(/playersUpdated/)).toBeInTheDocument();
});

test('a 503 from the server while syncing is surfaced as an error alert', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  apiClient.post.mockRejectedValue({
    response: { status: 503, data: { error: 'RapidAPI credentials are not set' } },
  });
  renderScreen();

  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  await userEvent.click(screen.getByRole('button', { name: 'Sync Players' }));

  expect(await screen.findByText('RapidAPI credentials are not set')).toBeInTheDocument();
});

// --- Tank01 quota + live clock source on the Sync Health card ----------------
//
// The plan allows ~1,000 calls a MONTH, so a burn or an ESPN outage has to be
// visible here rather than in logs.

const withQuota = (quota, liveGameEngine) =>
  overviewResponse({
    sync: { ...overviewResponse().sync, quota, liveGameEngine },
  });

test('sync health shows quota usage, mode, and the active clock source', async () => {
  apiClient.get.mockResolvedValue({
    data: withQuota(
      { provider: 'tank01', used: 312, budget: 950, hardCeiling: 1000, mode: 'ok', cycleStart: '2026-09-01' },
      { clockSource: 'espn', configuredClockSource: 'espn', espnConsecutiveFailures: 0, lastRunAt: '2026-09-13T18:00:00.000Z', lastError: null }
    ),
  });
  renderScreen();

  expect(await screen.findByTestId('quota-usage')).toHaveTextContent(
    'Tank01 quota: 312 / 950 calls this cycle'
  );
  expect(screen.getByTestId('quota-usage')).toHaveTextContent('hard ceiling 1000');
  expect(screen.getByTestId('quota-mode-chip')).toHaveTextContent('Quota ok');
  expect(screen.getByTestId('clock-source-chip')).toHaveTextContent('Clock: espn');
});

test('sync health flags a quota block and an ESPN fallback', async () => {
  apiClient.get.mockResolvedValue({
    data: withQuota(
      { provider: 'tank01', used: 1002, budget: 950, hardCeiling: 1000, mode: 'blocked', cycleStart: '2026-09-01' },
      { clockSource: 'tank01', configuredClockSource: 'espn', espnConsecutiveFailures: 4, lastRunAt: null, lastError: 'ESPN scoreboard timeout' }
    ),
  });
  renderScreen();

  expect(await screen.findByTestId('quota-mode-chip')).toHaveTextContent('Quota blocked');
  expect(screen.getByTestId('clock-source-chip')).toHaveTextContent('Clock: tank01');
  expect(screen.getByText(/fallback: ESPN failed 4x/)).toBeInTheDocument();
  expect(screen.getByText(/Live clock error: ESPN scoreboard timeout/)).toBeInTheDocument();
});

test('sync health still renders on an older payload with no quota block', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  renderScreen();
  expect(await screen.findByTestId('sync-health-card')).toBeInTheDocument();
  expect(screen.queryByTestId('quota-usage')).not.toBeInTheDocument();
  expect(screen.queryByTestId('clock-source-chip')).not.toBeInTheDocument();
});

test("the leagues table names each row's league type, so pick'em-only leagues stand apart from fantasy leagues waiting on a draft", async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse({
    leagues: [
      { draft_status: 'completed', season_status: 'in_progress', pickem_only: false, count: 4 },
      { draft_status: 'pending', season_status: 'not_started', pickem_only: true, count: 3 },
      { draft_status: 'pending', season_status: 'not_started', pickem_only: false, count: 2 },
    ],
  }) });
  renderScreen();

  const panel = within(await screen.findByTestId('leagues-panel'));
  expect(panel.getByRole('columnheader', { name: 'League Type' })).toBeInTheDocument();
  const rows = panel.getAllByRole('row').slice(1); // drop the header row
  expect(rows).toHaveLength(3);
  expect(within(rows[0]).getByText('Fantasy')).toBeInTheDocument();
  expect(within(rows[1]).getByText("Pick'em")).toBeInTheDocument();
  expect(within(rows[1]).getByText('3')).toBeInTheDocument();
  expect(within(rows[2]).getByText('Fantasy')).toBeInTheDocument();
  expect(within(rows[2]).getByText('2')).toBeInTheDocument();
});

test('the page has one h1 and a stat value is not a heading (#2635)', async () => {
  apiClient.get.mockResolvedValue({ data: overviewResponse() });
  renderScreen();
  await screen.findByRole('heading', { name: 'Admin Dashboard' });
  const h1s = screen.getAllByRole('heading', { level: 1 });
  expect(h1s).toHaveLength(1);
  expect(h1s[0]).toHaveTextContent('Admin Dashboard');
  expect(screen.queryByRole('heading', { name: '42' })).toBeNull();
});

describe('first paint from the device copy', () => {
  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  }

  beforeEach(() => {
    startDeviceSession();
    invalidate(undefined, { reload: false });
    window.localStorage.clear();
    claimDevice({ id: 1 });
  });

  test('paints the device copy of the overview while its request is pending', () => {
    saveDeviceCopy(['admin-overview'], overviewResponse());
    apiClient.get.mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.getByRole('heading', { name: 'Admin Dashboard' })).toBeInTheDocument();
    expect(screen.getByTestId('leagues-panel')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
  });

  test('every Sync and Backfill button is disabled while the copy is on screen, and Sync Players enables once the answer lands', async () => {
    saveDeviceCopy(['admin-overview'], overviewResponse());
    const answer = deferred();
    apiClient.get.mockReturnValue(answer.promise);
    renderScreen();

    const buttons = screen.getAllByRole('button', { name: /^(Sync|Backfill)/ });
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((button) => expect(button).toBeDisabled());

    await act(async () => { answer.resolve({ data: overviewResponse() }); });

    expect(screen.getByRole('button', { name: 'Sync Players' })).toBeEnabled();
  });

  test('the answer replaces the copy in place, without a remount, and the device copy holds it', async () => {
    saveDeviceCopy(['admin-overview'], overviewResponse());
    const answer = deferred();
    apiClient.get.mockReturnValue(answer.promise);
    renderScreen();
    const heading = screen.getByRole('heading', { name: 'Admin Dashboard' });
    expect(screen.getByText('42')).toBeInTheDocument();

    await act(async () => {
      answer.resolve({ data: overviewResponse({ users: { total: 43, signupsLast7Days: 3, signupsLast30Days: 11 } }) });
    });

    expect(screen.getByText('43')).toBeInTheDocument();
    expect(screen.queryByText('42')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Admin Dashboard' })).toBe(heading);
    await waitFor(() => expect(readDeviceCopy(['admin-overview']).data.users.total).toBe(43));
  });

  test('a 403 takes the copy off the screen and off the device', async () => {
    saveDeviceCopy(['admin-overview'], overviewResponse());
    const answer = deferred();
    apiClient.get.mockReturnValue(answer.promise);
    renderScreen();
    expect(screen.getByText('42')).toBeInTheDocument();

    await act(async () => { answer.reject({ response: { status: 403 } }); });

    expect(await screen.findByText('Admin access required')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Admin Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('leagues-panel')).not.toBeInTheDocument();
    expect(readDeviceCopy(['admin-overview'])).toBeUndefined();
  });

  test('a 500 while the copy is on screen shows the error alone and keeps the copy on the device', async () => {
    saveDeviceCopy(['admin-overview'], overviewResponse());
    const answer = deferred();
    apiClient.get.mockReturnValue(answer.promise);
    renderScreen();
    expect(screen.getByText('42')).toBeInTheDocument();

    await act(async () => { answer.reject({ response: { status: 500, data: { error: 'boom' } } }); });

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Admin Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('leagues-panel')).not.toBeInTheDocument();
    expect(readDeviceCopy(['admin-overview'])).toBeDefined();
  });

  test('a return visit whose overview fails shows the error alone, not the overview the store still holds', async () => {
    apiClient.get.mockResolvedValue({ data: overviewResponse() });
    const view = renderScreen();
    await screen.findByRole('heading', { name: 'Admin Dashboard' });
    view.unmount();

    const answer = deferred();
    apiClient.get.mockReturnValue(answer.promise);
    renderScreen();
    await act(async () => { answer.reject({ response: { status: 500, data: { error: 'boom' } } }); });

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Admin Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('leagues-panel')).not.toBeInTheDocument();
  });
});
