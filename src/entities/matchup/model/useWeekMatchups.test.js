import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { invalidate } from '../../../lib/resourceCache';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../../../lib/deviceCopy';
import { clearWeekMatchupsCache, useWeekMatchups } from './useWeekMatchups';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// Thin on purpose: the caching machinery is pinned in resourceCache.test.js and
// useResource.test.js. What is week-matchups-specific is the null contract, the
// per-week key, the row mapping and the TTL that lets a late mount share the read.
const row = (overrides = {}) => ({ id: 11, season: 2026, week: 4, home_team_id: 3, away_team_id: 7, ...overrides });

// The League's score feed runs on the app's socket factory (src/api/socket.js): every socket the hook
// opens is kept here, so a test fires its events and reconnects on the one it opened.
let sockets;
const fakeSocket = () => {
  const handlers = {};
  const ioHandlers = {};
  return {
    emit: jest.fn(),
    on: jest.fn((event, cb) => { handlers[event] = cb; }),
    io: { on: jest.fn((event, cb) => { ioHandlers[event] = cb; }), off: jest.fn() },
    disconnect: jest.fn(),
    fire: (event, payload) => act(() => { handlers[event]?.(payload); }),
    reconnect: () => act(() => { ioHandlers.reconnect?.(); }),
  };
};

beforeEach(() => {
  invalidate(undefined, { reload: false });
  apiClient.get.mockReset();
  apiClient.get.mockResolvedValue({ data: [] });
  sockets = [];
  window.__ENDZONE_TEST_SOCKET_FACTORY__ = () => {
    const socket = fakeSocket();
    sockets.push(socket);
    return socket;
  };
});

afterEach(() => {
  invalidate(undefined, { reload: false });
  delete window.__ENDZONE_TEST_SOCKET_FACTORY__;
  jest.clearAllMocks();
});

test('reads the league week and returns the rows as read models', async () => {
  apiClient.get.mockResolvedValue({ data: [row()] });
  const { result } = renderHook(() => useWeekMatchups(1, 4));

  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(apiClient.get).toHaveBeenCalledWith('/api/league/1/matchups?week=4');
  expect(result.current.matchups).toHaveLength(1);
  expect(result.current.matchups[0]).toMatchObject({ id: 11, week: 4 });
  expect(result.current.error).toBeNull();
});

test.each([
  ['a null leagueId', null, 4],
  ['a null week', 1, null],
])('%s issues no GET and reports not loading', (_name, leagueId, week) => {
  const { result } = renderHook(() => useWeekMatchups(leagueId, week));

  expect(apiClient.get).not.toHaveBeenCalled();
  expect(result.current.loading).toBe(false);
  expect(result.current.matchups).toEqual([]);
});

test('enabled: false issues no GET', () => {
  const { result } = renderHook(() => useWeekMatchups(1, 4, { enabled: false }));

  expect(apiClient.get).not.toHaveBeenCalled();
  expect(result.current.loading).toBe(false);
});

test('a rejected GET sets error and leaves no matchups', async () => {
  apiClient.get.mockRejectedValue(new Error('boom'));
  const { result } = renderHook(() => useWeekMatchups(1, 4));

  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.error).toBeTruthy();
  expect(result.current.matchups).toEqual([]);
});

test('a week change issues a GET of the new URL', async () => {
  apiClient.get.mockResolvedValue({ data: [row()] });
  const { result, rerender } = renderHook(({ week }) => useWeekMatchups(1, week), {
    initialProps: { week: 4 },
  });
  await waitFor(() => expect(result.current.loading).toBe(false));

  rerender({ week: 5 });
  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith('/api/league/1/matchups?week=5')
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
});

test('a second mount of the same key inside the TTL issues no second GET', async () => {
  apiClient.get.mockResolvedValue({ data: [row()] });
  const { result: firstResult } = renderHook(() => useWeekMatchups(1, 4));
  await waitFor(() => expect(firstResult.current.loading).toBe(false));
  expect(apiClient.get).toHaveBeenCalledTimes(1);

  const { result: secondResult } = renderHook(() => useWeekMatchups(1, 4));

  expect(secondResult.current.loading).toBe(false);
  expect(secondResult.current.matchups).toHaveLength(1);
  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

describe('clearWeekMatchupsCache', () => {
  test('reloads a mounted read of that league, and leaves another league alone', async () => {
    apiClient.get.mockResolvedValue({ data: [row()] });
    const { result } = renderHook(() => useWeekMatchups(1, 4));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(apiClient.get).toHaveBeenCalledTimes(1);

    act(() => clearWeekMatchupsCache(2));
    expect(apiClient.get).toHaveBeenCalledTimes(1);

    act(() => clearWeekMatchupsCache(1));
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/1/matchups?week=4');
  });

  test('with no id it clears every league', async () => {
    apiClient.get.mockResolvedValue({ data: [row()] });
    const { result } = renderHook(() => useWeekMatchups(1, 4));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => clearWeekMatchupsCache());
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
  });
});

test('readAt is when the read completed, and a cached remount keeps that time', async () => {
  const clock = jest.spyOn(Date, 'now');
  clock.mockReturnValue(1000);
  apiClient.get.mockResolvedValue({ data: [row()] });
  const view = renderHook(() => useWeekMatchups(1, 4));
  expect(view.result.current.readAt).toBeNull();
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  expect(view.result.current.readAt).toBe(1000);
  view.unmount();

  clock.mockReturnValue(9000);
  const utils = renderHook(() => useWeekMatchups(1, 4));
  expect(apiClient.get).toHaveBeenCalledTimes(1);
  expect(utils.result.current.readAt).toBe(1000);
  clock.mockRestore();
});

describe('the League score feed', () => {
  const twoRows = () => [row({ home_score: '1.0' }), row({ id: 12, home_team_id: 9, away_team_id: 8 })];

  test('a scores:updated event moves the matched Matchup in every mount of that week, and keeps the read time', async () => {
    apiClient.get.mockResolvedValue({ data: twoRows() });
    const view = renderHook(() => useWeekMatchups(1, 4));
    const utils = renderHook(() => useWeekMatchups(1, 4));
    await waitFor(() => expect(view.result.current.loading).toBe(false));
    await waitFor(() => expect(utils.result.current.loading).toBe(false));
    const readAt = view.result.current.readAt;

    sockets[0].fire('scores:updated', { week: 4, scored: [{ matchupId: 11, homeScore: 21.5, awayScore: 14 }] });

    expect(view.result.current.matchups[0].home.score).toBe(21.5);
    expect(utils.result.current.matchups[0].home.score).toBe(21.5);
    expect(view.result.current.matchups[1].home.score).toBeNull();
    expect(view.result.current.readAt).toBe(readAt);
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });

  test('an event stamped for another week changes nothing', async () => {
    apiClient.get.mockResolvedValue({ data: twoRows() });
    const { result } = renderHook(() => useWeekMatchups(1, 4));
    await waitFor(() => expect(result.current.loading).toBe(false));

    sockets[0].fire('scores:updated', { week: 5, scored: [{ matchupId: 11, homeScore: 21.5 }] });

    expect(result.current.matchups[0].home.score).toBe('1.0');
  });

  test('two mounts on one League open one feed, so one league:join', () => {
    renderHook(() => useWeekMatchups(1, 4));
    renderHook(() => useWeekMatchups(1, 5));

    expect(sockets).toHaveLength(1);
    expect(sockets[0].emit.mock.calls.filter(([event]) => event === 'league:join')).toHaveLength(1);
  });

  test('the feed closes when its last mount leaves', () => {
    const view = renderHook(() => useWeekMatchups(1, 4));
    const utils = renderHook(() => useWeekMatchups(1, 4));
    view.unmount();
    expect(sockets[0].disconnect).not.toHaveBeenCalled();
    utils.unmount();
    expect(sockets[0].disconnect).toHaveBeenCalledTimes(1);
  });

  test('a reconnect resyncs the League once: its mounted week is read again, once', async () => {
    const view = renderHook(() => useWeekMatchups(1, 4));
    const utils = renderHook(() => useWeekMatchups(1, 4));
    await waitFor(() => expect(view.result.current.loading).toBe(false));
    await waitFor(() => expect(utils.result.current.loading).toBe(false));
    expect(apiClient.get).toHaveBeenCalledTimes(1);

    act(() => sockets.forEach((socket) => socket.reconnect()));

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/1/matchups?week=4');
  });

  test('an event that lands while the week loads is applied to the rows the load brings back', async () => {
    let answer;
    apiClient.get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useWeekMatchups(1, 4));

    sockets[0].fire('scores:updated', { week: 4, scored: [{ matchupId: 11, homeScore: 21.5, status: 'final' }] });
    await act(async () => answer({ data: twoRows() }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.matchups[0].home.score).toBe(21.5);
    expect(result.current.matchups[0].status).toBe('final');
    expect(result.current.matchups[1].home.score).toBeNull();
    expect(result.current.readAt).not.toBeNull();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });

  test('an event that lands during a reload with rows on screen is applied to the reloaded rows', async () => {
    apiClient.get.mockResolvedValueOnce({ data: twoRows() });
    const { result } = renderHook(() => useWeekMatchups(1, 4));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let answer;
    apiClient.get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    act(() => clearWeekMatchupsCache(1));
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));

    sockets[0].fire('scores:updated', { week: 4, scored: [{ matchupId: 11, homeScore: 21.5, status: 'final' }] });
    await act(async () => answer({ data: twoRows() }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.matchups[0].home.score).toBe(21.5);
    expect(result.current.matchups[0].status).toBe('final');
  });

  test('an event for another week that lands during a load of this week changes nothing in it', async () => {
    let answer;
    apiClient.get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useWeekMatchups(1, 4));

    sockets[0].fire('scores:updated', { week: 5, scored: [{ matchupId: 11, homeScore: 21.5 }] });
    await act(async () => answer({ data: twoRows() }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.matchups[0].home.score).toBe('1.0');
  });
});

describe('a device copy of the week (ADR 0074)', () => {
  const COPY = ['league-matchups', '7', '4'];

  beforeEach(() => {
    releaseDevice();
    window.localStorage.clear();
    claimDevice({ id: 1 });
  });

  afterEach(() => releaseDevice());

  test('a mount with persist saves the week as a device copy', async () => {
    apiClient.get.mockResolvedValue({ data: [row()] });
    const { result } = renderHook(() => useWeekMatchups(7, 4, { persist: true }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(readDeviceCopy(COPY)?.data).toEqual([row()]);
  });

  test('a mount with persist paints the copy while its request is out, with no read time', () => {
    saveDeviceCopy(COPY, [row()]);
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useWeekMatchups(7, 4, { persist: true }));

    expect(result.current.hasData).toBe(true);
    expect(result.current.matchups).toHaveLength(1);
    expect(result.current.loading).toBe(true);
    expect(result.current.readAt).toBeNull();
  });

  test('a mount without persist paints no copy of its own week and saves none', async () => {
    const WEEK_FIVE = ['league-matchups', '7', '5'];
    saveDeviceCopy(WEEK_FIVE, [row({ id: 99, week: 5 })]);
    let answer;
    apiClient.get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useWeekMatchups(7, 5));

    // Pending: the copy of this very week is on the device, and it is not painted.
    expect(result.current.hasData).toBe(false);
    expect(result.current.matchups).toEqual([]);
    await act(async () => answer({ data: [row({ id: 12, week: 5 })] }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    // The answer is not saved either: the copy still holds the row it was saved with.
    expect(readDeviceCopy(WEEK_FIVE)?.data).toEqual([row({ id: 99, week: 5 })]);
  });
});
