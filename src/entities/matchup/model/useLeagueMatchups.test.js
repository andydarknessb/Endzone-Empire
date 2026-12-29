import { renderHook, waitFor, act } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import supabase from '../../../api/supabaseClient';
import { useLeagueMatchups } from './useLeagueMatchups';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../../lib/deviceCopy';
import { invalidate } from '../../../lib/resourceCache';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// No live game is on the list in these cases, so the live-state reader is
// inert; the mock keeps it off the real Supabase client.
jest.mock('../../../api/supabaseClient', () => ({
  __esModule: true,
  default: { from: jest.fn(), channel: jest.fn(), removeChannel: jest.fn() },
}));

// The score feed has its own tests (useMatchup, Game Center); this one is the
// list load, so the feed is a no-op here.
jest.mock('../../../shared/lib', () => ({
  ...jest.requireActual('../../../shared/lib'),
  subscribeToScoreFeed: jest.fn(() => () => {}),
}));

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

const listRow = (id, homeName) => ({ id, season: 2026, week: 3, home_team_name: homeName });

beforeEach(() => {
  invalidate(undefined, { reload: false });
  startDeviceSession();
  supabase.from.mockReturnValue({
    select: jest.fn().mockReturnValue({ in: jest.fn().mockResolvedValue({ data: [], error: null }) }),
  });
});

afterEach(() => jest.clearAllMocks());

test('when an earlier load answers last, the later answer stays on screen', async () => {
  const earlier = deferred();
  const later = deferred();
  apiClient.get.mockReturnValueOnce(earlier.promise).mockReturnValueOnce(later.promise);

  const { result } = renderHook(() => useLeagueMatchups(1));
  await act(async () => { result.current.refetch(); });

  await act(async () => { later.resolve({ data: [listRow(1, 'Later')] }); });
  await waitFor(() => expect(result.current.matchups[0]?.home.name).toBe('Later'));

  await act(async () => { earlier.resolve({ data: [listRow(1, 'Earlier')] }); });
  expect(result.current.matchups[0].home.name).toBe('Later');
});

const LIST_KEY = ['league-matchups-list', '1'];

test('persist: the device copy of the list is on screen while its request is out', () => {
  claimDevice({ id: 1 });
  saveDeviceCopy(LIST_KEY, [listRow(1, 'Copied')]);
  apiClient.get.mockReturnValue(new Promise(() => {}));

  const { result } = renderHook(() => useLeagueMatchups(1, { persist: true }));

  expect(result.current.matchups[0].home.name).toBe('Copied');
  expect(result.current.hasData).toBe(true);
  expect(result.current.loading).toBe(true);
});

test('persist: the answer replaces the copy and the device copy holds the answer', async () => {
  claimDevice({ id: 1 });
  saveDeviceCopy(LIST_KEY, [listRow(1, 'Copied')]);
  const answer = deferred();
  apiClient.get.mockReturnValue(answer.promise);

  const { result } = renderHook(() => useLeagueMatchups(1, { persist: true }));
  await act(async () => { answer.resolve({ data: [listRow(1, 'Answered')] }); });

  expect(result.current.matchups[0].home.name).toBe('Answered');
  expect(result.current.loading).toBe(false);
  expect(readDeviceCopy(LIST_KEY).data[0].home_team_name).toBe('Answered');
});

test('without persist no device copy is read and none is kept', async () => {
  claimDevice({ id: 1 });
  saveDeviceCopy(LIST_KEY, [listRow(1, 'Copied')]);
  const answer = deferred();
  apiClient.get.mockReturnValue(answer.promise);

  const { result } = renderHook(() => useLeagueMatchups(1));
  expect(result.current.matchups).toEqual([]);
  await act(async () => { answer.resolve({ data: [listRow(1, 'Answered')] }); });

  expect(result.current.matchups[0].home.name).toBe('Answered');
  expect(readDeviceCopy(LIST_KEY).data[0].home_team_name).toBe('Copied');
});

test('persist: a 500 takes the copy off the screen and keeps it on the device', async () => {
  claimDevice({ id: 1 });
  saveDeviceCopy(LIST_KEY, [listRow(1, 'Copied')]);
  apiClient.get.mockImplementation(() => Promise.reject({ response: { status: 500, data: { error: 'down' } } }));

  const { result } = renderHook(() => useLeagueMatchups(1, { persist: true }));
  await waitFor(() => expect(result.current.error).toBe('down'));

  expect(result.current.matchups).toEqual([]);
  expect(readDeviceCopy(LIST_KEY)).toBeDefined();
});

test('persist: a 403 takes the copy off the screen and removes it from the device', async () => {
  claimDevice({ id: 1 });
  saveDeviceCopy(LIST_KEY, [listRow(1, 'Copied')]);
  apiClient.get.mockImplementation(() => Promise.reject({ response: { status: 403, data: { error: 'no' } } }));

  const { result } = renderHook(() => useLeagueMatchups(1, { persist: true }));
  await waitFor(() => expect(result.current.error).toBe('no'));

  expect(result.current.matchups).toEqual([]);
  expect(readDeviceCopy(LIST_KEY)).toBeUndefined();
});
