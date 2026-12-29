import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import UserPage from './UserPage';
import { SnackbarProvider } from '../Snackbar/SnackbarProvider';
import userEvent from '@testing-library/user-event';
import { invalidate, setResource } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';

// Home's first paint from the device copy (ADR 0074, spec #3633, ticket #3656): each read paints the copy it saved
// last visit while its request is out, and the answer replaces it.

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));

// The zone the page keys its action items by.
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NEVER = new Promise(() => {});
const baseState = {
  user: { id: 1, username: 'alice' },
  errors: { loginMessage: '', registrationMessage: '' },
};

const league = (overrides = {}) => ({
  id: 1,
  name: 'Sunday Ballers',
  my_team_id: 10,
  my_team_name: "alice's Team",
  draft_status: 'pending',
  owner_id: 1,
  ...overrides,
});

const liveLeague = (overrides = {}) => league({
  draft_status: 'complete',
  season_status: 'regular',
  current_week: 4,
  status: { phase: 'in-season', week: 4, matchup: { id: 9, status: 'live' } },
  ...overrides,
});

const play = {
  id: 'lineup_problem:1:2026-6',
  type: 'lineup_problem',
  leagueId: 1,
  leagueName: 'Sunday Ballers',
  title: 'Fill your empty FLEX slot',
  detail: '3 bench players are still to play',
  severity: 'timed',
  deadlineAt: null,
  cta: { label: 'Set lineup', to: '/league/1/lineup' },
  progress: null,
};

const actionBody = () => ({
  generatedAt: new Date().toISOString(),
  counts: { total: 1, dueToday: 0 },
  partial: [],
  items: [play],
});

const NEWS_LINE = 'Bob traded for Justin Jefferson';
const notificationsBody = () => ({
  notifications: [{ id: 1, message: NEWS_LINE, league_name: 'Sunday Ballers', read: false }],
  unread: 1,
});

// Answers each read by its URL. A read left out never answers.
const answer = ({ leagues = NEVER, items = NEVER, bell = NEVER } = {}) => {
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/league') return leagues;
    if (url.startsWith('/api/user/action-items')) return items;
    if (url === '/api/notifications') return bell;
    return NEVER;
  });
};

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const renderPage = () => renderWithProviders(
  <SnackbarProvider><UserPage /></SnackbarProvider>,
  { state: baseState },
);

const leaguesSection = () => screen.getByRole('region', { name: 'My leagues' });
const queue = () => screen.getByRole('region', { name: /plays$/ });

beforeEach(() => {
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
});

afterEach(() => {
  jest.clearAllMocks();
});

test('paints the leagues, the plays and the news from the device while every read is pending', () => {
  saveDeviceCopy(['leagues', 'status'], [league({ name: 'Copy League' })]);
  saveDeviceCopy(['action-items', ZONE], actionBody());
  saveDeviceCopy(['notifications'], notificationsBody());
  answer();

  renderPage();

  expect(within(leaguesSection()).getByText('Copy League')).toBeInTheDocument();
  expect(within(queue()).getByText('Fill your empty FLEX slot')).toBeInTheDocument();
  expect(screen.getByText(NEWS_LINE)).toBeInTheDocument();
  expect(screen.queryByTestId('action-queue-skeleton')).not.toBeInTheDocument();
  expect(screen.queryByTestId('news-skeleton')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Loading a league')).not.toBeInTheDocument();
});

test('a leagues answer that lands replaces the copy without a remount, and the device holds it', async () => {
  saveDeviceCopy(['leagues', 'status'], [league({ name: 'Old Name' })]);
  const leagues = deferred();
  answer({ leagues: leagues.promise });
  renderPage();
  const section = leaguesSection();
  expect(within(section).getByText('Old Name')).toBeInTheDocument();

  await act(async () => { leagues.resolve({ data: [league({ name: 'New Name' })] }); });

  expect(within(section).getByText('New Name')).toBeInTheDocument();
  expect(leaguesSection()).toBe(section);
  expect(readDeviceCopy(['leagues', 'status']).data[0].name).toBe('New Name');
});

test('first run is not shown while there is no data and the leagues read is pending', () => {
  answer();

  renderPage();

  expect(screen.queryByTestId('leagues-empty-state')).not.toBeInTheDocument();
});

test('first run is shown from an empty copy while the leagues read is pending', () => {
  saveDeviceCopy(['leagues', 'status'], []);
  answer();

  renderPage();

  expect(screen.getByTestId('leagues-empty-state')).toBeInTheDocument();
});

test('a 500 on the leagues read while a copy is on screen: the error shows alone and the copy stays on the device', async () => {
  saveDeviceCopy(['leagues', 'status'], [league({ name: 'Old Name' })]);
  const leagues = deferred();
  answer({ leagues: leagues.promise });
  renderPage();
  expect(screen.getByText('Old Name')).toBeInTheDocument();

  await act(async () => { leagues.reject({ response: { status: 500, data: { error: 'boom' } } }); });

  expect(await screen.findByText("Couldn't load your leagues")).toBeInTheDocument();
  expect(screen.queryByText('Old Name')).not.toBeInTheDocument();
  expect(readDeviceCopy(['leagues', 'status'])).toBeDefined();
});

describe('the poll', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  test('still re-requests the leagues after 60 s while a copy is on screen', async () => {
    const leagueReads = () => apiClient.get.mock.calls.filter(([url]) => url === '/api/league').length;
    saveDeviceCopy(['leagues', 'status'], [liveLeague()]);
    answer({ leagues: Promise.resolve({ data: [liveLeague()] }) });
    renderPage();
    expect(leagueReads()).toBe(1);

    await act(async () => { jest.advanceTimersByTime(60 * 1000); });

    expect(leagueReads()).toBe(2);
  });
});

test('no cutscene comes from the device, and nothing is marked seen while every read is pending', async () => {
  saveDeviceCopy(['leagues', 'status'], [league()]);
  saveDeviceCopy(['action-items', ZONE], actionBody());
  saveDeviceCopy(['notifications'], notificationsBody());
  answer();

  renderPage();

  expect(screen.queryByTestId('postgame-title-card')).not.toBeInTheDocument();
  expect(apiClient.post.mock.calls.some(([url]) => String(url).includes('/seen'))).toBe(false);
});

test('a first visit leaves a copy of the leagues, the plays and the news on the device', async () => {
  answer({
    leagues: Promise.resolve({ data: [league()] }),
    items: Promise.resolve({ data: actionBody() }),
    bell: Promise.resolve({ data: notificationsBody() }),
  });

  renderPage();

  await waitFor(() => expect(readDeviceCopy(['leagues', 'status'])).toBeDefined());
  await waitFor(() => expect(readDeviceCopy(['action-items', ZONE])).toBeDefined());
  await waitFor(() => expect(readDeviceCopy(['notifications'])).toBeDefined());
});

test('a retry after a failed read over a device copy shows the plays skeleton, not the empty huddle', async () => {
  saveDeviceCopy(['action-items', ZONE], actionBody());
  const mountRead = deferred();
  let itemCalls = 0;
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/league') return Promise.resolve({ data: [league()] });
    if (url.startsWith('/api/user/action-items')) {
      itemCalls += 1;
      return itemCalls === 1 ? mountRead.promise : NEVER;
    }
    return NEVER;
  });
  renderPage();

  await act(async () => { mountRead.reject({ response: { status: 500, data: { error: 'boom' } } }); });
  await userEvent.click(await screen.findByRole('button', { name: 'Try checking your plays again' }));

  expect(itemCalls).toBe(2);
  expect(screen.getByTestId('action-queue-skeleton')).toBeInTheDocument();
  expect(screen.queryByText('All plays called')).not.toBeInTheDocument();
});

test('a copy shows its age in the plays stamp from the first commit', () => {
  saveDeviceCopy(['action-items', ZONE], actionBody());
  answer();

  renderPage();

  expect(screen.getByText(/updated just now/)).toBeInTheDocument();
});

test('a failed mount read over a list already in the store shows the error beside the list', async () => {
  setResource(['leagues', 'status'], [league({ name: 'Cached League' })]);
  apiClient.get.mockImplementation((url) => (
    url === '/api/league' ? Promise.reject({ response: { status: 500, data: { error: 'boom' } } }) : NEVER
  ));

  renderPage();

  expect(await screen.findByText("Couldn't load your leagues")).toBeInTheDocument();
  expect(screen.getByText('Cached League')).toBeInTheDocument();
});

describe('a background tick over an error on screen', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  test('keeps the error and the list while the tick is out and after it fails', async () => {
    setResource(['leagues', 'status'], [liveLeague({ name: 'Cached Live' })]);
    const tick = deferred();
    let leagueCalls = 0;
    apiClient.get.mockImplementation((url) => {
      if (url !== '/api/league') return NEVER;
      leagueCalls += 1;
      return leagueCalls === 1
        ? Promise.reject({ response: { status: 500, data: { error: 'boom' } } })
        : tick.promise;
    });
    renderPage();
    expect(await screen.findByText("Couldn't load your leagues")).toBeInTheDocument();

    await act(async () => { jest.advanceTimersByTime(60 * 1000); });
    expect(leagueCalls).toBe(2);
    expect(screen.getByText("Couldn't load your leagues")).toBeInTheDocument();
    expect(screen.getByText('Cached Live')).toBeInTheDocument();

    await act(async () => { tick.reject({ response: { status: 500, data: { error: 'boom' } } }); });
    expect(screen.getByText("Couldn't load your leagues")).toBeInTheDocument();
    expect(screen.getByText('Cached Live')).toBeInTheDocument();
  });
});
