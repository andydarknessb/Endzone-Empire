import { renderHook, waitFor } from '@testing-library/react';
import { dropSessionCaches } from './sessionCaches';
import { useLeague } from './hooks/useLeague';
import { usePickemStandings } from './entities/pickem-standings';
import { invalidate, setResource } from './lib/resourceCache';
import { claimDevice, releaseDevice, saveDeviceCopy } from './lib/deviceCopy';
import apiClient from './api/apiClient';

jest.mock('./api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// Warms the shared league entry the way a visited page would.
const primeLeagueForTest = (leagueId, league) =>
  setResource(['league', leagueId], { league, teams: [] });

beforeEach(() => {
  // A never-settling request is the default here: it keeps the assertions
  // about the emptied caches unambiguous.
  apiClient.get.mockImplementation(() => new Promise(() => {}));
});

afterEach(() => {
  invalidate(undefined, { reload: false });
  jest.clearAllMocks();
});

test('drops every in-memory resource cache in one call', async () => {
  primeLeagueForTest(1, { id: 1, name: 'Previous account row', is_commissioner: true });

  dropSessionCaches();

  const { result } = renderHook(() => useLeague(1));
  expect(result.current.league).toBeNull();
  const { result: standings } = renderHook(() => usePickemStandings(1, 2026));
  expect(standings.current.data).toBeNull();
});

// A session drop forgets; it never reloads. login.saga drops caches while the
// outgoing session's token is still installed, so a reload from here would
// refill the store with that account's viewer-scoped rows; on logout the token
// is already cleared, so it would be an unauthenticated request.
test('does not make a mounted hook refetch (a session drop forgets, it never reloads)', async () => {
  apiClient.get.mockResolvedValue({ data: { league: { id: 1, name: 'Signed-in row' }, teams: [] } });
  const { result } = renderHook(() => useLeague(1));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(apiClient.get).toHaveBeenCalledTimes(1);

  dropSessionCaches();

  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

// A session drop leaves nothing on the device: the viewer copy and every data copy go, so the next account starts from nothing (ADR 0074).
test('X1 a session drop removes every device copy, the viewer copy included, and a later save stores nothing', () => {
  releaseDevice();
  localStorage.clear();
  claimDevice({ id: 7 });
  saveDeviceCopy(['league', '7'], { a: 1 });

  dropSessionCaches();
  saveDeviceCopy(['league', '7'], { a: 2 });

  const deviceKeys = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    if (localStorage.key(i).startsWith('ee:device:')) deviceKeys.push(localStorage.key(i));
  }
  expect(deviceKeys).toEqual([]);
});
