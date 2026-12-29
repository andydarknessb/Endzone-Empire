import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import renderWithProviders from '../../test-utils/renderWithProviders';
import { mockGetByUrl } from '../../test-utils/mockGetByUrl';
import apiClient from '../../api/apiClient';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import { invalidate } from '../../lib/resourceCache';
import LeagueTrophiesPage from './index';

// The page reads the trophies (useTrophies) and the league row (useLeague,
// for the champion avatar only) through the shared apiClient, so every GET is
// answered by the URL-keyed mockGetByUrl.
jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

beforeEach(() => {
  // Each test starts with no cached response and no device copy from the one before, and holds the device as viewer 1.
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
});

afterEach(() => {
  jest.clearAllMocks();
});


const leagueResponse = () => ({
  data: {
    viewerTeamId: 1,
    league: { id: 1, name: 'MinneApple' },
    teams: [
      { teamId: 1, id: 1, name: 'Team 1' },
      { teamId: 2, id: 2, name: 'Terrific T' },
    ],
  },
});

// Two seasons: 2026 (the newest, so the default view) and 2025. Champion labels carry their
// season, as trophy.service writes them, so a rendering that prefixes the season again would
// read "2026 2026 League Champion" and fail this file's heading assertions.
const trophiesResponse = () => ({
  data: [
    { id: 1, season: 2026, week: 0, type: 'champion', label: '2026 League Champion', team_id: 2, team_name: 'Terrific T' },
    { id: 2, season: 2026, week: 3, type: 'weekly_high', label: 'Weekly High', team_id: 2, team_name: 'Terrific T' },
    { id: 3, season: 2026, week: 2, type: 'closest_game', label: 'Closest Game', team_id: 1, team_name: 'Team 1' },
    { id: 4, season: 2025, week: 0, type: 'champion', label: '2025 League Champion', team_id: 1, team_name: 'Team 1' },
  ],
});

const renderTrophies = () =>
  renderWithProviders(<LeagueTrophiesPage />, {
    path: '/league/:leagueId/trophies',
    route: '/league/1/trophies',
  });

test('opens on the newest season, in the trophy room frame', async () => {
  mockGetByUrl({ '/api/league/1': leagueResponse(), '/api/league/1/trophies': trophiesResponse() });
  renderTrophies();

  expect(await screen.findByRole('heading', { level: 1, name: 'Trophy case' })).toBeInTheDocument();
  const room = await screen.findByTestId('trophy-case');
  expect(within(room).getByRole('heading', { level: 3, name: '2026 League Champion' })).toBeInTheDocument();
  expect(within(room).getByText('Weekly High')).toBeInTheDocument();
  expect(within(room).getByText('Closest Game')).toBeInTheDocument();
  expect(screen.queryByText('2025 League Champion')).not.toBeInTheDocument();
});

test('a season select appears, and switching it swaps the awards', async () => {
  mockGetByUrl({ '/api/league/1': leagueResponse(), '/api/league/1/trophies': trophiesResponse() });
  renderTrophies();

  const room = await screen.findByTestId('trophy-case');
  const select = await within(room).findByTestId('trophy-season-select');
  fireEvent.change(select, { target: { value: '2025' } });

  expect(within(room).getByRole('heading', { level: 3, name: '2025 League Champion' })).toBeInTheDocument();
  expect(within(room).queryByTestId('trophy-2')).not.toBeInTheDocument();
});

test('no trophies leaves a stated empty case rather than a blank page', async () => {
  mockGetByUrl({ '/api/league/1': leagueResponse(), '/api/league/1/trophies': { data: [] } });
  renderTrophies();

  const empty = await screen.findByTestId('trophies-empty');
  expect(empty).toHaveTextContent('No trophies yet');
  expect(empty).toHaveTextContent('Trophies appear here once they are awarded.');
  expect(screen.queryByTestId('trophy-case')).not.toBeInTheDocument();
});

test('a failed trophy read renders one alert with the failure message', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/trophies': { reject: new Error('trophies unavailable') },
  });
  renderTrophies();

  const error = await screen.findByTestId('league-trophies-error');
  expect(error).toHaveAttribute('role', 'alert');
  expect(error).toHaveTextContent('trophies unavailable');
  expect(screen.queryByTestId('trophy-case')).not.toBeInTheDocument();
});

describe('first paint from the device copy', () => {
  const deferred = () => {
    let resolve;
    const promise = new Promise((res) => { resolve = res; });
    return { promise, resolve };
  };
  const seedCopies = () => {
    saveDeviceCopy(['league-trophies', '1'], trophiesResponse().data);
    saveDeviceCopy(['league', '1'], leagueResponse().data);
  };

  test('paints the device copies of the trophies and the league while both requests are out', () => {
    seedCopies();
    apiClient.get.mockReturnValue(new Promise(() => {}));

    renderTrophies();

    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(screen.getByTestId('trophy-case')).toBeInTheDocument();
    expect(screen.getByTestId('trophy-2')).toHaveTextContent('Weekly High');
  });

  test('a response that lands on the copy replaces it in place, without a remount', async () => {
    seedCopies();
    const trophies = deferred();
    apiClient.get.mockImplementation((url) => (url.endsWith('/trophies') ? trophies.promise : new Promise(() => {})));
    renderTrophies();
    const room = screen.getByTestId('trophy-case');

    const fresh = trophiesResponse();
    fresh.data[1].label = 'Weekly High Renamed';
    await act(async () => { trophies.resolve({ data: fresh.data }); });

    expect(within(room).getByText('Weekly High Renamed')).toBeInTheDocument();
    expect(screen.getByTestId('trophy-case')).toBe(room);
    await waitFor(() => expect(readDeviceCopy(['league-trophies', '1']).data[1].label).toBe('Weekly High Renamed'));
  });

  test('a 500 while a copy is on screen shows the error alone and the copy stays on the device', async () => {
    seedCopies();
    apiClient.get.mockImplementation((url) => (url.endsWith('/trophies')
      ? Promise.reject({ response: { status: 500, data: { error: 'boom' } } })
      : new Promise(() => {})));

    renderTrophies();
    // The copy is on screen before the rejection lands: a page that stops opting in fails here.
    expect(screen.getByTestId('trophy-case')).toBeInTheDocument();

    expect(await screen.findByTestId('league-trophies-error')).toHaveTextContent('boom');
    expect(screen.queryByTestId('trophy-case')).not.toBeInTheDocument();
    expect(readDeviceCopy(['league-trophies', '1'])).toBeDefined();
  });

  test('a 403 while a copy is on screen shows the error alone and removes the copy', async () => {
    seedCopies();
    apiClient.get.mockImplementation((url) => (url.endsWith('/trophies')
      ? Promise.reject({ response: { status: 403, data: { error: 'no' } } })
      : new Promise(() => {})));

    renderTrophies();
    expect(screen.getByTestId('trophy-case')).toBeInTheDocument();

    expect(await screen.findByTestId('league-trophies-error')).toHaveTextContent('no');
    expect(screen.queryByTestId('trophy-case')).not.toBeInTheDocument();
    expect(readDeviceCopy(['league-trophies', '1'])).toBeUndefined();
  });

  test('a first visit leaves device copies of the trophies and the league row', async () => {
    mockGetByUrl({ '/api/league/1': leagueResponse(), '/api/league/1/trophies': trophiesResponse() });

    renderTrophies();

    await screen.findByTestId('trophy-case');
    await waitFor(() => expect(readDeviceCopy(['league', '1'])).toBeDefined());
    expect(readDeviceCopy(['league-trophies', '1'])).toBeDefined();
  });
});
