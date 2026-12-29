import { renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../../../lib/deviceCopy';
import { invalidate } from '../../../lib/resourceCache';
import { useLeagueStandings } from './useLeagueStandings';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The standings read the entity wraps (ADR 0074): a page that opts in paints its copy while the request is out, and a
// caller that does not pass persist sees no copy and saves none.
const body = (pf) => ({
  league: { current_week: 4, season_status: 'regular' },
  standings: [{ teamId: 1, wins: 3, losses: 1, ties: 0, pf, pa: 90, rank: 1 }],
});

beforeEach(() => {
  releaseDevice();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
  apiClient.get.mockReset();
});

afterEach(() => {
  releaseDevice();
  invalidate(undefined, { reload: false });
  jest.clearAllMocks();
});

test('with persist, the device copy is the status and the rows while the request is out', () => {
  saveDeviceCopy(['standings', '7', '4'], body(100));
  apiClient.get.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useLeagueStandings(7, 4, { persist: true }));

  expect(result.current.status).toBe('ready');
  expect(result.current.rows.map((row) => row.teamId)).toEqual([1]);
});

test('without persist, a device copy is not shown: the status is loading and no rows show', () => {
  saveDeviceCopy(['standings', '7', '4'], body(100));
  apiClient.get.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useLeagueStandings(7, 4));

  expect(result.current.status).toBe('loading');
  expect(result.current.rows).toEqual([]);
});

test('without persist, the answer saves no device copy', async () => {
  saveDeviceCopy(['standings', '7', '4'], body(100));
  apiClient.get.mockResolvedValue({ data: body(200) });
  const { result } = renderHook(() => useLeagueStandings(7, 4));

  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(result.current.rows.map((row) => row.teamId)).toEqual([1]);
  // The copy is the one a persisted visit left: the answer did not replace it.
  expect(readDeviceCopy(['standings', '7', '4'])?.data.standings[0].pf).toBe(100);
});

test('with persist, the answer replaces the copy on the device', async () => {
  saveDeviceCopy(['standings', '7', '4'], body(100));
  apiClient.get.mockResolvedValue({ data: body(200) });
  renderHook(() => useLeagueStandings(7, 4, { persist: true }));

  await waitFor(() => expect(readDeviceCopy(['standings', '7', '4'])?.data.standings[0].pf).toBe(200));
});
