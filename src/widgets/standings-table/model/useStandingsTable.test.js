import { renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../../../lib/deviceCopy';
import { invalidate } from '../../../lib/resourceCache';
import { useStandingsTable } from './useStandingsTable';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The widget's model under ADR 0074: a page that passes persist paints the league row and the standings from the device
// while their requests are out; a caller that does not pass it sees neither copy and saves none.
const leagueBody = () => ({
  league: { id: 7, current_week: 4, season_status: 'regular', draft_status: 'complete' },
  teams: [{ teamId: 1, teamName: 'Copy One' }, { teamId: 2, teamName: 'Copy Two' }],
  viewerTeamId: 1,
});
const standingsBody = (pf) => ({
  league: { current_week: 4, season_status: 'regular' },
  standings: [{ teamId: 1, wins: 3, losses: 1, ties: 0, pf, pa: 90, rank: 1 }],
});

beforeEach(() => {
  releaseDevice();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
  apiClient.get.mockReset();
  saveDeviceCopy(['league', '7'], leagueBody());
  saveDeviceCopy(['standings', '7', '4'], standingsBody(100));
  apiClient.get.mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  releaseDevice();
  invalidate(undefined, { reload: false });
  jest.clearAllMocks();
});

test('with persist, the copies of the league row and the standings are the table while the requests are out', () => {
  const { result } = renderHook(() => useStandingsTable(7, { persist: true }));

  expect(result.current.status).toBe('ready');
  expect(result.current.teamCount).toBe(2);
  expect(result.current.rows[0]).toMatchObject({ teamId: 1, teamName: 'Copy One', isViewer: true });
});

test('without persist, neither copy shows: the table is loading with no rows and no teams', () => {
  const { result } = renderHook(() => useStandingsTable(7));

  expect(result.current.status).toBe('loading');
  expect(result.current.rows).toEqual([]);
  expect(result.current.teamCount).toBe(0);
});

test('without persist, the answers save no copy: the copies a persisted visit left stay as they were', async () => {
  apiClient.get.mockImplementation((url) => Promise.resolve({
    data: url.includes('/standings') ? standingsBody(200) : leagueBody(),
  }));
  const { result } = renderHook(() => useStandingsTable(7));

  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(readDeviceCopy(['standings', '7', '4'])?.data.standings[0].pf).toBe(100);
});
