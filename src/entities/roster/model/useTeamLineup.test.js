import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { invalidate } from '../../../lib/resourceCache';
import {
  claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy,
} from '../../../lib/deviceCopy';
import { useTeamLineup } from './useTeamLineup';
import { useLineupResource } from './useLineupResource';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The read is a shared cached resource (ADR 0004), module state that outlives a
// test, so it is cleared whole.
beforeEach(() => {
  invalidate(undefined, { reload: false });
  // A device copy is read and written only while a viewer holds the device (ADR 0074).
  claimDevice({ id: 1 });
});

afterEach(() => {
  jest.clearAllMocks();
  releaseDevice();
});

const body = {
  leagueId: 7,
  teamId: 3,
  season: 2026,
  week: 4,
  currentWeek: 4,
  entries: [
    { id: 1, name: 'Josh Allen', position: 'QB', nfl_team: 'BUF', slot: 'QB', projected_points: 24.3, injury_status: null },
  ],
};

// #3715: a copy is the lineup only for a mount that asks for persist (ADR 0074); without it the lineup waits for its read.
test('with persist a device copy is the lineup while its read is out, flagged fromDevice', async () => {
  saveDeviceCopy(['team-lineup', '7'], body);
  apiClient.get.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useTeamLineup(7, null, { persist: true }));

  expect(result.current.lineup).not.toBeNull();
  expect(result.current.fromDevice).toBe(true);
  expect(result.current.loading).toBe(false);
});

test('without persist a device copy is not shown', () => {
  saveDeviceCopy(['team-lineup', '7'], body);
  apiClient.get.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useTeamLineup(7, null));

  expect(result.current.lineup).toBeNull();
  expect(result.current.loading).toBe(true);
});

test('without persist an answer is not written to the device', async () => {
  apiClient.get.mockResolvedValue({ data: body });
  const { result } = renderHook(() => useTeamLineup(7, null));

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(readDeviceCopy(['team-lineup', '7'])).toBeUndefined();
});

test('fetches GET /api/team/lineup with leagueId and week, mapped through lineupModel', async () => {
  apiClient.get.mockResolvedValue({ data: body });

  const { result } = renderHook(() => useTeamLineup(7, 4));

  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  expect(apiClient.get).toHaveBeenCalledWith('/api/team/lineup?leagueId=7&week=4');
  expect(result.current.lineup.starters).toHaveLength(1);
  expect(result.current.lineup.week).toBe(4);
});

const sectionsBody = {
  ...body,
  rosterSlots: [{ key: 'QB', count: 1 }, { key: 'WR', count: 2 }],
  benchSlots: 2,
  irSlots: 1,
  entries: [
    { id: 1, name: 'Josh Allen', position: 'QB', nfl_team: 'BUF', slot: 'QB', projected_points: 24.3, injury_status: null },
    { id: 2, name: 'Bench Guy', position: 'WR', nfl_team: 'NYJ', slot: 'BENCH', projected_points: 8, injury_status: null },
    { id: 3, name: 'Hurt Guy', position: 'WR', nfl_team: 'MIA', slot: 'IR', projected_points: 0, injury_status: 'O' },
  ],
};

test('returns the built Ledger sections: starters, bench and IR rows for the lineup', async () => {
  apiClient.get.mockResolvedValue({ data: sectionsBody });

  const { result } = renderHook(() => useTeamLineup(7, 4));

  await waitFor(() => expect(result.current.sections).not.toBeNull());
  const { starters, bench, ir } = result.current.sections;
  expect(starters.map((row) => row.slotLabel)).toEqual(['QB', 'WR 1', 'WR 2']);
  expect(starters[0].entry.playerId).toBe(1);
  expect(bench.map((row) => row.entry?.playerId ?? null)).toEqual([2, null]);
  expect(ir.map((row) => row.entry?.playerId ?? null)).toEqual([3]);
});

test('the IR entry is what fills the IR row: without it the IR row is empty', async () => {
  apiClient.get.mockResolvedValue({
    data: { ...sectionsBody, entries: sectionsBody.entries.filter((e) => e.slot !== 'IR') },
  });

  const { result } = renderHook(() => useTeamLineup(7, 4));

  await waitFor(() => expect(result.current.sections).not.toBeNull());
  expect(result.current.sections.ir).toHaveLength(1);
  expect(result.current.sections.ir[0].entry).toBeNull();
});

test('sections are null while no lineup is held, and memoised across re-renders', async () => {
  apiClient.get.mockResolvedValue({ data: sectionsBody });

  const { result, rerender } = renderHook(() => useTeamLineup(7, 4));
  expect(result.current.sections).toBeNull();

  await waitFor(() => expect(result.current.sections).not.toBeNull());
  const first = result.current.sections;
  rerender();
  expect(result.current.sections).toBe(first);
});

test('a null leagueId binds no URL: the apiClient mock is never called', async () => {
  renderHook(() => useTeamLineup(null, 4));
  // There is nothing to await for (a null url idles forever), so a microtask
  // flush is enough to prove no fetch was ever scheduled.
  await Promise.resolve();
  expect(apiClient.get).not.toHaveBeenCalled();
});

test('a null week reads the current week: no week param, the entry the Lineup page keeps for it', async () => {
  apiClient.get.mockResolvedValue({ data: body });

  const { result } = renderHook(() => useTeamLineup(7, null));

  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  expect(apiClient.get).toHaveBeenCalledWith('/api/team/lineup?leagueId=7');
});

test('the three call sites read one entry: a move through the resource shows on each with no further GET', async () => {
  apiClient.get.mockResolvedValue({ data: sectionsBody });

  // The Waivers page, My team and Quick actions each read the current week with no week.
  const { result: waivers } = renderHook(() => useTeamLineup(7, null));
  const { result: myTeam } = renderHook(() => useTeamLineup(7, null));
  const { result: quickActions } = renderHook(() => useTeamLineup(7, null));
  // The Lineup page's writer applies a move through the same resource.
  const { result: lineupPage } = renderHook(() => useLineupResource({ leagueId: 7, week: null }));

  await waitFor(() => expect(lineupPage.current.lineup).not.toBeNull());
  await waitFor(() => expect(waivers.current.lineup).not.toBeNull());
  await waitFor(() => expect(myTeam.current.lineup).not.toBeNull());
  await waitFor(() => expect(quickActions.current.lineup).not.toBeNull());

  act(() => {
    lineupPage.current.applyMoves([{ playerId: 2, slot: 'WR' }], { on: lineupPage.current.lineup });
  });

  for (const reader of [waivers, myTeam, quickActions]) {
    expect(reader.current.lineup.entries.find((e) => e.playerId === 2).slot).toBe('WR');
  }
  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

test('two mounts of the same league and week share one GET', async () => {
  apiClient.get.mockResolvedValue({ data: body });

  const { result: first } = renderHook(() => useTeamLineup(7, 4));
  const { result: second } = renderHook(() => useTeamLineup(7, 4));

  await waitFor(() => expect(first.current.lineup).not.toBeNull());
  await waitFor(() => expect(second.current.lineup).not.toBeNull());
  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

test('a failed read reports error and no lineup', async () => {
  apiClient.get.mockRejectedValue({ response: { status: 500, data: { error: 'boom' } } });

  const { result } = renderHook(() => useTeamLineup(7, 4));

  await waitFor(() => expect(result.current.error).toBe(true));
  expect(result.current.lineup).toBeNull();
  expect(result.current.loading).toBe(false);
});

test('a settled read is not served to a later mount: it reads again (a saved lineup must show)', async () => {
  apiClient.get.mockResolvedValue({ data: body });

  const { result: first, unmount } = renderHook(() => useTeamLineup(7, 4));
  await waitFor(() => expect(first.current.lineup).not.toBeNull());
  unmount();

  const { result: second } = renderHook(() => useTeamLineup(7, 4));
  // The cached copy may paint, but the lineup is withheld while it reloads.
  expect(second.current.lineup).toBeNull();
  expect(second.current.loading).toBe(true);
  await waitFor(() => expect(second.current.loading).toBe(false));
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});

test('a re-read that fails returns no lineup, not the one the earlier read settled', async () => {
  apiClient.get.mockResolvedValueOnce({ data: body });
  const { result: first, unmount } = renderHook(() => useTeamLineup(7, 4));
  await waitFor(() => expect(first.current.lineup).not.toBeNull());
  unmount();

  apiClient.get.mockRejectedValueOnce({ response: { status: 500, data: { error: 'boom' } } });
  const { result: second } = renderHook(() => useTeamLineup(7, 4));

  await waitFor(() => expect(second.current.error).toBe(true));
  expect(second.current.lineup).toBeNull();
});
