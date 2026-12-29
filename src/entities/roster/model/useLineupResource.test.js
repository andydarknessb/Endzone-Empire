import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { claimDevice, releaseDevice, saveDeviceCopy, startDeviceSession } from '../../../lib/deviceCopy';
import { deviceCopyOf, invalidate, read, setResource } from '../../../lib/resourceCache';
import { settlePendingMoves } from './lineupResource';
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

test('a read that lands while a move is pending keeps the moved slots on every reader', async () => {
  apiClient.get.mockResolvedValue({ data: body() });
  const { result: first } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  const { result: second } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  await waitFor(() => expect(first.current.lineup).not.toBeNull());
  await waitFor(() => expect(second.current.lineup).not.toBeNull());

  let pending;
  act(() => {
    pending = first.current.applyMoves([{ playerId: 2, slot: 'BENCH' }], { on: first.current.lineup });
  });
  // The save is still pending: a read lands with the server's slots, which do not hold the move yet.
  await act(async () => {
    await first.current.refetch({ silent: true });
  });

  expect(slotOf(first.current.lineup, 2)).toBe('BENCH');
  expect(slotOf(second.current.lineup, 2)).toBe('BENCH');

  // The save lands: the server holds the move now, and the readers keep it.
  act(() => {
    settlePendingMoves(pending);
  });
  expect(slotOf(first.current.lineup, 2)).toBe('BENCH');
  expect(slotOf(second.current.lineup, 2)).toBe('BENCH');
});

test('a refused save, after a read landed over it, puts the server\'s slots back and keeps the refused move off later reads', async () => {
  apiClient.get.mockResolvedValue({ data: body() });
  const { result: first } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  const { result: second } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  await waitFor(() => expect(first.current.lineup).not.toBeNull());
  await waitFor(() => expect(second.current.lineup).not.toBeNull());

  const snapshot = first.current.lineup;
  let pending;
  act(() => {
    pending = first.current.applyMoves([{ playerId: 2, slot: 'BENCH' }], { on: snapshot });
  });
  await act(async () => {
    await first.current.refetch({ silent: true });
  });

  // The save is refused: the move settles and rolls back to the slot the snapshot held.
  act(() => {
    settlePendingMoves(pending);
    first.current.applyMoves([{ playerId: 2, slot: 'WR' }], { owned: [{ playerId: 2, slot: 'BENCH' }], on: snapshot });
  });
  expect(slotOf(first.current.lineup, 2)).toBe('WR');
  expect(slotOf(second.current.lineup, 2)).toBe('WR');

  // A later read lands with the server's slots, and the refused move is not put back on top of them.
  await act(async () => {
    await first.current.refetch({ silent: true });
  });
  expect(slotOf(first.current.lineup, 2)).toBe('WR');
  expect(slotOf(second.current.lineup, 2)).toBe('WR');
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

test('a delta for a player not in the lineup leaves the body as it was', async () => {
  const { result } = await mountLanded();
  const before = result.current.lineup;

  act(() => {
    result.current.applyScoreEvent({ week: 4, plays: [{ playerId: 99, pointsDelta: 5 }] });
  });
  expect(result.current.lineup).toBe(before);
});

test('a delta lands rounded to two decimals', async () => {
  const { result } = await mountLanded();

  act(() => {
    result.current.applyScoreEvent({ week: 4, plays: [{ playerId: 1, pointsDelta: 0.333 }] });
  });
  expect(pointsOf(result.current.lineup, 1)).toBe(10.33);
});

test('a delta on a player with no actualPoints yet starts from zero', async () => {
  apiClient.get.mockResolvedValueOnce({ data: body({ entries: [{ ...body().entries[0], actualPoints: null }] }) });
  const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  await waitFor(() => expect(result.current.lineup).not.toBeNull());

  act(() => {
    result.current.applyScoreEvent({ week: 4, plays: [{ playerId: 1, pointsDelta: 3.5 }] });
  });
  expect(pointsOf(result.current.lineup, 1)).toBe(3.5);
});

test('a load in flight when the League goes null writes nothing', async () => {
  const read = deferred();
  apiClient.get.mockReturnValueOnce(read.promise);
  const { result, rerender } = renderHook(({ leagueId }) => useLineupResource({ leagueId, week: 4 }), {
    initialProps: { leagueId: 7 },
  });

  rerender({ leagueId: null });
  await act(async () => {
    read.resolve({ data: body() });
  });

  expect(result.current.lineup).toBeNull();
  expect(result.current.loading).toBe(true);
});

test('an error from a League the page left is never shown for the next', async () => {
  apiClient.get.mockRejectedValueOnce(new Error('league 7 down'));
  const { result, rerender } = renderHook(({ leagueId }) => useLineupResource({ leagueId, week: 4 }), {
    initialProps: { leagueId: 7 },
  });
  await waitFor(() => expect(result.current.error).toBeTruthy());

  const next = deferred();
  apiClient.get.mockReturnValueOnce(next.promise);
  rerender({ leagueId: 8 });
  expect(result.current.error).toBeNull();

  await act(async () => {
    next.resolve({ data: body({ leagueId: 8, teamId: 5 }) });
  });
  await waitFor(() => expect(result.current.lineup).not.toBeNull());
  expect(result.current.error).toBeNull();
});

test('an error from week 2 is not shown on any render after the week changes to 3', async () => {
  apiClient.get.mockRejectedValueOnce(new Error('week 2 down'));
  const errors = [];
  const { rerender } = renderHook(
    ({ week }) => {
      const hook = useLineupResource({ leagueId: 7, week });
      errors.push(hook.error);
      return hook;
    },
    { initialProps: { week: 2 } }
  );
  await waitFor(() => expect(errors.at(-1)).toBeTruthy());

  apiClient.get.mockReturnValueOnce(deferred().promise);
  errors.length = 0;
  rerender({ week: 3 });
  expect(errors.length).toBeGreaterThan(0);
  expect(errors.every((error) => error === null)).toBe(true);
});

test('a silent resync clears a failed read\'s error at once', async () => {
  apiClient.get.mockRejectedValueOnce(new Error('down'));
  const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
  await waitFor(() => expect(result.current.error).toBeTruthy());

  apiClient.get.mockReturnValueOnce(deferred().promise);
  act(() => {
    result.current.refetch({ silent: true });
  });
  expect(result.current.error).toBeNull();
});

describe('a refresh paints the device copy while the read is out (ADR 0074)', () => {
  const CURRENT = ['team-lineup', '7'];
  const copyOnDevice = () => deviceCopyOf(CURRENT)?.data;

  beforeEach(() => {
    startDeviceSession();
    claimDevice({ id: 41 });
    saveDeviceCopy(CURRENT, body());
  });

  afterEach(() => {
    releaseDevice();
  });

  test('shows the copy, flagged, in the first render while the read is pending', () => {
    apiClient.get.mockReturnValueOnce(deferred().promise);
    const seen = [];
    renderHook(() => {
      const hook = useLineupResource({ leagueId: 7, week: null, persist: true });
      seen.push(hook);
      return hook;
    });

    expect(seen[0].lineup).not.toBeNull();
    expect(slotOf(seen[0].lineup, 2)).toBe('WR');
    expect(seen[0].loading).toBe(true);
    expect(seen[0].fromDevice).toBe(true);
    expect(apiClient.get).toHaveBeenCalledWith('/api/team/lineup?leagueId=7');
  });

  test('takes the read when it lands: the response is the view and the device holds it', async () => {
    const answer = deferred();
    apiClient.get.mockReturnValueOnce(answer.promise);
    const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: null, persist: true }));
    const landed = body({ entries: [] });
    answer.resolve({ data: landed });
    await waitFor(() => expect(result.current.fromDevice).toBe(false));

    expect(result.current.loading).toBe(false);
    expect(result.current.lineup.entries).toEqual([]);
    expect(copyOnDevice()).toEqual(landed);
  });

  test('takes no move while the view is the copy: applyMoves returns null and nothing changes', () => {
    apiClient.get.mockReturnValueOnce(deferred().promise);
    const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: null, persist: true }));
    const before = copyOnDevice();

    let token;
    act(() => {
      token = result.current.applyMoves([{ playerId: 2, slot: 'BENCH' }], { on: result.current.lineup });
    });

    expect(token).toBeNull();
    expect(slotOf(result.current.lineup, 2)).toBe('WR');
    expect(read(CURRENT)?.data).toBeUndefined();
    expect(copyOnDevice()).toEqual(before);
  });

  test('a failed read leaves no body, only its error, and the copy stays on the device', async () => {
    apiClient.get.mockRejectedValueOnce(Object.assign(new Error('down'), { response: { status: 500 } }));
    const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: null, persist: true }));
    await waitFor(() => expect(result.current.error).toBeTruthy());

    expect(result.current.lineup).toBeNull();
    expect(result.current.fromDevice).toBe(false);
    expect(copyOnDevice()).toEqual(body());
  });

  test('a refusal (403) takes the copy off the device as well', async () => {
    apiClient.get.mockRejectedValueOnce(Object.assign(new Error('forbidden'), { response: { status: 403 } }));
    const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: null, persist: true }));
    await waitFor(() => expect(result.current.error).toBeTruthy());

    expect(result.current.lineup).toBeNull();
    expect(deviceCopyOf(CURRENT)).toBeUndefined();
  });

  test('after the read lands, a move changes the view and the device copy alike', async () => {
    apiClient.get.mockResolvedValueOnce({ data: body() });
    const { result } = renderHook(() => useLineupResource({ leagueId: 7, week: null, persist: true }));
    await waitFor(() => expect(result.current.fromDevice).toBe(false));

    act(() => {
      result.current.applyMoves([{ playerId: 2, slot: 'BENCH' }], { on: result.current.lineup });
    });

    expect(slotOf(result.current.lineup, 2)).toBe('BENCH');
    expect(copyOnDevice().entries.find((e) => e.id === 2).slot).toBe('BENCH');
  });

  test('without persist the copy is not shown, and none is saved when the read lands', async () => {
    const answer = deferred();
    apiClient.get.mockReturnValueOnce(answer.promise);
    const seen = [];
    const { result } = renderHook(() => {
      const hook = useLineupResource({ leagueId: 7, week: null });
      seen.push(hook);
      return hook;
    });
    expect(seen.every((hook) => hook.lineup === null && hook.fromDevice === false)).toBe(true);

    answer.resolve({ data: body({ entries: [] }) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(copyOnDevice()).toBeUndefined();
  });
});
