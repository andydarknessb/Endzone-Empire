import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { invalidate, setResource } from '../../../lib/resourceCache';
import { useLineupResource } from './useLineupResource';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The Lineup is one shared cached resource (ADR 0004): module state that outlives a test, so it is cleared whole.
beforeEach(() => {
  invalidate(undefined, { reload: false });
});

afterEach(() => {
  apiClient.get.mockReset();
});

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const body = (over = {}) => ({
  leagueId: 7,
  teamId: 3,
  season: 2026,
  week: 4,
  currentWeek: 4,
  rosterSlots: [{ key: 'QB', count: 1 }, { key: 'WR', count: 2 }],
  benchSlots: 1,
  irSlots: 1,
  entries: [
    { id: 1, name: 'Josh Allen', position: 'QB', nfl_team: 'BUF', slot: 'QB', projected_points: 24.3, actualPoints: 10, injury_status: null },
    { id: 2, name: 'Stefon Diggs', position: 'WR', nfl_team: 'HOU', slot: 'WR', projected_points: 15, actualPoints: 4, injury_status: null },
  ],
  ...over,
});

const slotOf = (lineup, playerId) => lineup.entries.find((e) => e.playerId === playerId)?.slot;
const pointsOf = (lineup, playerId) => lineup.entries.find((e) => e.playerId === playerId)?.points;

async function mountLanded(leagueId = 7, week = 4) {
  apiClient.get.mockResolvedValueOnce({ data: body() });
  const { result } = renderHook(() => useLineupResource({ leagueId, week }));
  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  return { result };
}

test('GET /api/team/lineup for the league and week; no lineup until that read lands', async () => {
  const read = deferred();
  apiClient.get.mockReturnValueOnce(read.promise);

  const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  expect(result.current.lineup).toBeNull();
  expect(result.current.loading).toBe(true);

  read.resolve({ data: body() });
  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  expect(apiClient.get).toHaveBeenCalledWith('/api/team/lineup?leagueId=7&week=4');
  expect(slotOf(result.current.lineup, 2)).toBe('WR');
  expect(result.current.loading).toBe(false);
});

test('a cached copy of the Lineup is not shown before a fresh read lands', async () => {
  setResource(['team-lineup', 7, 4], body());
  const read = deferred();
  apiClient.get.mockReturnValueOnce(read.promise);

  const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  expect(result.current.lineup).toBeNull();
  expect(result.current.loading).toBe(true);

  read.resolve({ data: body({ entries: [] }) });
  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  expect(result.current.lineup.entries).toEqual([]);
});

test('a move patches every mounted reader of that League and week in the same update', async () => {
  apiClient.get.mockResolvedValue({ data: body() });
  const { result: firstResult } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  const { result: secondResult } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  await waitFor(() => expect(firstResult.current.lineup).not.toBeNull());
  await waitFor(() => expect(secondResult.current.lineup).not.toBeNull());

  act(() => {
    firstResult.current.applyMoves([{ playerId: 2, slot: 'BENCH' }], { on: firstResult.current.lineup });
  });

  expect(slotOf(firstResult.current.lineup, 2)).toBe('BENCH');
  expect(slotOf(secondResult.current.lineup, 2)).toBe('BENCH');
});

test('a refused save rolls back only the slots that run wrote and that still hold them', async () => {
  const { result } = await mountLanded();
  const snapshot = result.current.lineup;

  act(() => {
    result.current.applyMoves([{ playerId: 1, slot: 'BENCH' }, { playerId: 2, slot: 'BENCH' }], { on: snapshot });
  });
  // A newer write moves player 2 again, so the failed run no longer owns his slot.
  act(() => {
    result.current.applyMoves([{ playerId: 2, slot: 'IR' }], { on: snapshot });
  });
  act(() => {
    result.current.applyMoves(
      [{ playerId: 1, slot: 'QB' }, { playerId: 2, slot: 'WR' }],
      { owned: [{ playerId: 1, slot: 'BENCH' }, { playerId: 2, slot: 'BENCH' }], on: snapshot }
    );
  });

  expect(slotOf(result.current.lineup, 1)).toBe('QB');
  expect(slotOf(result.current.lineup, 2)).toBe('IR');
});

test('a live delta for the viewed week changes actualPoints, and one for another week does not', async () => {
  const { result } = await mountLanded();

  act(() => {
    result.current.applyScoreEvent({ week: 4, plays: [{ playerId: 1, pointsDelta: 3.5 }] });
  });
  expect(pointsOf(result.current.lineup, 1)).toBe(13.5);

  act(() => {
    result.current.applyScoreEvent({ week: 5, plays: [{ playerId: 1, pointsDelta: 9 }] });
  });
  expect(pointsOf(result.current.lineup, 1)).toBe(13.5);
});

test('a slower, older read for the same week never lands over a newer write', async () => {
  const slow = deferred();
  apiClient.get.mockReturnValueOnce(slow.promise);
  const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));

  act(() => {
    setResource(['team-lineup', 7, 4], body({ entries: [{ ...body().entries[0], slot: 'BENCH' }] }));
  });
  slow.resolve({ data: body() });
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  expect(slotOf(result.current.lineup, 1)).toBe('BENCH');
});

test('a slower read for the week before never lands over the week on screen', async () => {
  const oldWeek = deferred();
  const newWeek = deferred();
  apiClient.get.mockReturnValueOnce(oldWeek.promise).mockReturnValueOnce(newWeek.promise);
  const { result, rerender } = renderHook(({ week }) => useLineupResource({ leagueId: 7, week }), {
    initialProps: { week: 4 },
  });

  rerender({ week: 5 });
  newWeek.resolve({ data: body({ week: 5, currentWeek: 5 }) });
  await waitFor(() => expect(result.current.lineup?.week).toBe(5));

  oldWeek.resolve({ data: body({ week: 4 }) });
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  expect(result.current.lineup.week).toBe(5);
});

test('after a League change no entry of the previous League is returned in any render', async () => {
  apiClient.get.mockResolvedValueOnce({ data: body() });
  const seen = [];
  const { result, rerender } = renderHook(
    ({ leagueId }) => {
      const hook = useLineupResource({ leagueId, week: 4 });
      seen.push(hook.lineup);
      return hook;
    },
    { initialProps: { leagueId: 7 } }
  );
  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  apiClient.get.mockReturnValueOnce(deferred().promise);
  seen.length = 0;

  rerender({ leagueId: 8 });
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((lineup) => lineup === null)).toBe(true);
  expect(result.current.loading).toBe(true);
});

test('a background resync keeps the Lineup on screen while the fresh read is in flight', async () => {
  const { result } = await mountLanded();
  const resync = deferred();
  apiClient.get.mockReturnValueOnce(resync.promise);

  act(() => {
    result.current.refetch({ silent: true });
  });
  expect(result.current.loading).toBe(false);
  expect(result.current.lineup).not.toBeNull();

  resync.resolve({ data: body({ entries: [{ ...body().entries[0], slot: 'BENCH' }] }) });
  await waitFor(() => expect(slotOf(result.current.lineup, 1)).toBe('BENCH'));
});
