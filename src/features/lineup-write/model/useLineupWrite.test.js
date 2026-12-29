import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import { clearWeekMatchupsCache } from '../../../entities/matchup';
import {
  LINEUP_MUTATION_REJECTED_EVENT,
  LINEUP_MUTATION_REPLAYED_EVENT,
  PENDING_LINEUP_MUTATIONS_KEY,
  readPendingLineupMutations,
} from '../../../lib/pendingLineupMutations';
import { applySlotMoves, useLineupResource } from '../../../entities/roster';
import { invalidate } from '../../../lib/resourceCache';
import { useLineupWrite } from './useLineupWrite';
import { useSwapPlayers } from './useSwapPlayers';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { put: jest.fn(), get: jest.fn() },
}));

jest.mock('../../../entities/matchup', () => ({ clearWeekMatchupsCache: jest.fn() }));

const mockNotify = jest.fn();
jest.mock('../../../components/Snackbar/SnackbarProvider', () => ({
  useSnackbar: () => mockNotify,
}));

afterEach(() => {
  jest.clearAllMocks();
  window.localStorage.removeItem(PENDING_LINEUP_MUTATIONS_KEY);
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });
});

const RAW = { week: 4, teamId: 9, entries: [{ id: 1, slot: 'BENCH' }, { id: 2, slot: 'WR' }] };
const MOVES = [
  { playerId: 1, slot: 'WR' },
  { playerId: 2, slot: 'BENCH' },
];

// The page's built Lineup for a wire body: the feature reads only `week`, `teamId` and each entry's playerId and slot.
const wireLineup = (raw) => ({
  week: raw.week,
  teamId: raw.teamId,
  entries: raw.entries.map((e) => ({ playerId: e.id, slot: e.slot })),
});

// The Roster resource's write, held in a plain variable: `applyMoves` is the resource's own slot rule.
function setup(raw = RAW) {
  let currentRaw = raw;
  const setRaw = jest.fn((updater) => {
    currentRaw = typeof updater === 'function' ? updater(currentRaw) : updater;
  });
  const applyMoves = (moves, opts) => setRaw((prev) => applySlotMoves(prev, moves, opts));
  const { result } = renderHook(() => useLineupWrite({ leagueId: 7, lineup: wireLineup(currentRaw), applyMoves }));
  return { result, setRaw, getRaw: () => currentRaw };
}

const refused = (status = 409) => ({ response: { status, data: { error: 'locked' } } });
// An online request that never got a response: axios's own text, with no server message to show.
const networkFailure = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
// A save is queued only while the browser reports offline (navigator.onLine), never on a failed request alone.
const goOffline = () => Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
const replayed = (detail) =>
  act(() => {
    window.dispatchEvent(new CustomEvent(LINEUP_MUTATION_REPLAYED_EVENT, { detail }));
  });
const LINEUP_REPLAY = { intent: { endpoint: '/api/team/lineup' }, status: 200, data: { undoable: true, irreversible: [] } };

test('a save while the Lineup on screen is a device copy sends nothing and patches nothing', async () => {
  const applyMoves = jest.fn();
  const { result } = renderHook(() => useLineupWrite({ leagueId: 7, lineup: wireLineup(RAW), applyMoves, onDeviceCopy: true }));
  await act(async () => {
    await result.current.submit(MOVES);
  });
  expect(apiClient.put).not.toHaveBeenCalled();
  expect(applyMoves).not.toHaveBeenCalled();
});

test('sends the moves as one write and patches the slots before it resolves', () => {
  apiClient.put.mockReturnValue(new Promise(() => {}));
  const { result, getRaw } = setup();

  act(() => {
    result.current.submit(MOVES);
  });

  expect(apiClient.put).toHaveBeenCalledWith('/api/team/lineup', { leagueId: 7, week: 4, moves: MOVES });
  expect(getRaw().entries).toEqual([{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }]);
});

test('a refused save rolls the optimistic state back to the exact snapshot and shows the server message', async () => {
  apiClient.put.mockRejectedValue(refused());
  const { result, getRaw } = setup();

  await act(async () => {
    await result.current.submit(MOVES);
  });

  expect(getRaw()).toEqual(RAW);
  expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' });
});

test('an online save that gets no response rolls back and shows house copy, never axios text or the offline toast', async () => {
  apiClient.put.mockRejectedValue(networkFailure());
  const { result, getRaw } = setup();

  await act(async () => {
    await result.current.submit(MOVES);
  });

  expect(getRaw()).toEqual(RAW);
  expect(mockNotify).toHaveBeenCalledWith("Couldn't save your lineup. Try again.", { severity: 'error' });
  expect(mockNotify).not.toHaveBeenCalledWith(expect.stringContaining('Network Error'), expect.anything());
  expect(mockNotify).not.toHaveBeenCalledWith(expect.stringContaining('saved offline'), expect.anything());
});

describe('Matchups cache invalidation (#1881)', () => {
  test('a save whose PUT resolves clears the league\'s cache once', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(1);
    expect(clearWeekMatchupsCache).toHaveBeenCalledWith(7);
  });

  test('a save refused with an HTTP error never clears it', async () => {
    apiClient.put.mockRejectedValue(refused());
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(clearWeekMatchupsCache).not.toHaveBeenCalled();
  });

  test('a save queued offline clears it only once the replay lands', async () => {
    goOffline();
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    expect(readPendingLineupMutations()).toHaveLength(1);
    expect(clearWeekMatchupsCache).not.toHaveBeenCalled();

    replayed(LINEUP_REPLAY);
    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(1);
  });
});

describe('onLanded (#2262)', () => {
  const setupLanded = () => {
    const onLanded = jest.fn();
    const { result } = renderHook(() => useLineupWrite({ leagueId: 7, lineup: wireLineup(RAW), applyMoves: jest.fn(), onLanded }));
    return { result, onLanded };
  };

  test('is called once when the save resolves unqueued', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result, onLanded } = setupLanded();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(onLanded).toHaveBeenCalledTimes(1);
    expect(onLanded).toHaveBeenCalledWith();
  });

  test('is not called when the save is refused', async () => {
    apiClient.put.mockRejectedValue(refused());
    const { result, onLanded } = setupLanded();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(onLanded).not.toHaveBeenCalled();
  });

  test('is not called when the save is queued offline', async () => {
    goOffline();
    const { result, onLanded } = setupLanded();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(readPendingLineupMutations()).toHaveLength(1);
    expect(onLanded).not.toHaveBeenCalled();
  });

  test('is called once when the queued save replays', async () => {
    goOffline();
    const { result, onLanded } = setupLanded();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    replayed(LINEUP_REPLAY);

    expect(onLanded).toHaveBeenCalledTimes(1);
    expect(onLanded).toHaveBeenCalledWith();
  });
});

// One replay subscriber (spec #2042): the page mounts the write once, with swap
// feeding it, and a replayed save must toast once.
describe('a replayed offline save', () => {
  const mountPage = (onRejected) => {
    const raw = { ...RAW, rosterSlots: undefined };
    return renderHook(() => {
      const { submit } = useLineupWrite({ leagueId: 7, lineup: wireLineup(raw), applyMoves: jest.fn(), onRejected });
      return {
        swap: useSwapPlayers({ submit, raw, entries: [] }),
      };
    });
  };

  test('with swap mounted, fires one toast and one invalidation', () => {
    mountPage();

    replayed(LINEUP_REPLAY);

    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith('Lineup saved', { severity: 'success' });
    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(1);
  });

  test('carries the same disclosures as an online save, and no Undo', () => {
    mountPage();

    replayed({ ...LINEUP_REPLAY, data: { undoable: false, irreversible: ['ir_override', 'called_shot'] } });

    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith(
      'Lineup saved. This move ended a commissioner IR override and voided your called shot. It cannot be undone',
      { severity: 'success' }
    );
  });

  test('a replayed voided shot alone is named and offers no Undo', () => {
    mountPage();

    replayed({ ...LINEUP_REPLAY, data: { undoable: false, irreversible: ['called_shot'] } });

    expect(mockNotify).toHaveBeenCalledWith('Lineup saved. Your called shot was voided', { severity: 'success' });
  });

  test('a replayed /correct-week intent says "Week corrected" and still clears the cache', () => {
    mountPage();

    replayed({ intent: { endpoint: '/api/scoring/league/7/correct-week' }, status: 200, data: {} });

    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith('Week corrected', { severity: 'success' });
    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(1);
  });

  test('a queued save the server refuses on replay toasts the server message as an error and calls onRejected', () => {
    const onRejected = jest.fn();
    mountPage(onRejected);

    act(() => {
      window.dispatchEvent(
        new CustomEvent(LINEUP_MUTATION_REJECTED_EVENT, {
          detail: { intent: { endpoint: '/api/team/lineup' }, status: 409, data: { error: 'Lineup is locked' } },
        })
      );
    });

    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith('Offline lineup change not saved: Lineup is locked', { severity: 'error' });
    expect(onRejected).toHaveBeenCalledTimes(1);
  });
});

// #1964: a save that lands right away offers Undo on its toast; the undo
// writes each moved player back to the slot the pre-move snapshot held.
describe('Undo on the Lineup saved toast (#1964)', () => {
  test('a landed save notifies with an Undo action', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(mockNotify).toHaveBeenCalledWith('Lineup saved', {
      severity: 'success',
      actionLabel: 'Undo',
      onAction: expect.any(Function),
    });
  });

  test('invoking Undo saves the inverse moves, then notifies Lineup restored with no Undo', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    expect(getRaw().entries).toEqual([{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }]);
    const { onAction } = mockNotify.mock.calls[0][1];

    await act(async () => {
      await onAction();
    });

    expect(apiClient.put).toHaveBeenLastCalledWith('/api/team/lineup', {
      leagueId: 7,
      week: 4,
      moves: [
        { playerId: 1, slot: 'BENCH' },
        { playerId: 2, slot: 'WR' },
      ],
    });
    expect(mockNotify).toHaveBeenLastCalledWith('Lineup restored', { severity: 'success' });
    expect(getRaw().entries).toEqual(RAW.entries);
    expect(clearWeekMatchupsCache).toHaveBeenCalledTimes(2);
  });

  // The Undo toast keeps the submit of the render that saved, so a copy shown since then must hold it too (ADR 0074).
  test('an Undo pressed once the Lineup is a device copy sends no second write', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result, rerender } = renderHook(
      ({ onDeviceCopy }) => useLineupWrite({ leagueId: 7, lineup: wireLineup(RAW), applyMoves: jest.fn(), onDeviceCopy }),
      { initialProps: { onDeviceCopy: false } }
    );
    await act(async () => {
      await result.current.submit(MOVES);
    });
    expect(apiClient.put).toHaveBeenCalledTimes(1);
    const { onAction } = mockNotify.mock.calls[0][1];

    rerender({ onDeviceCopy: true });
    await act(async () => {
      await onAction();
    });

    expect(apiClient.put).toHaveBeenCalledTimes(1);
  });

  // #1969: the save's answer says which side effects an Undo cannot reverse.
  test('a save that ended an IR override offers no Undo', async () => {
    apiClient.put.mockResolvedValue({ data: { undoable: false, irreversible: ['ir_override'] } });
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    expect(mockNotify).toHaveBeenCalledWith(
      'Lineup saved. This move ended a commissioner IR override and cannot be undone',
      { severity: 'success' }
    );
  });

  test('a save that voided a called shot says so; its Undo restores and says the shot stays void', async () => {
    apiClient.put.mockResolvedValue({ data: { undoable: false, irreversible: ['called_shot'] } });
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    expect(mockNotify).toHaveBeenCalledWith('Lineup saved. Your called shot was voided', {
      severity: 'success',
      actionLabel: 'Undo',
      onAction: expect.any(Function),
    });

    await act(async () => {
      await mockNotify.mock.calls[0][1].onAction();
    });

    expect(mockNotify).toHaveBeenLastCalledWith('Lineup restored. Your called shot is still void', { severity: 'success' });
  });

  test('a refused Undo rolls back to the moved lineup and carries no Undo', async () => {
    apiClient.put.mockResolvedValueOnce({ data: {} });
    const { result, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    const { onAction } = mockNotify.mock.calls[0][1];
    apiClient.put.mockRejectedValue(refused());

    await act(async () => {
      await onAction();
    });

    expect(mockNotify).toHaveBeenLastCalledWith(expect.any(String), { severity: 'error' });
    expect(getRaw().entries).toEqual([{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }]);
  });

  // Newer fields a live score tick or silent refetch lands mid-request.
  const refreshed = (prev) => ({
    ...prev,
    entries: prev.entries.map((e) => (e.id === 1 ? { ...e, actualPoints: 12.5, locked: true } : e)),
  });

  test('a refused save rolls back only the moved slots, keeping newer fields', async () => {
    let reject;
    apiClient.put.mockReturnValue(new Promise((_, rej) => { reject = rej; }));
    const { result, setRaw, getRaw } = setup();

    let submitted;
    act(() => { submitted = result.current.submit(MOVES); });
    act(() => setRaw(refreshed));
    await act(async () => {
      reject(refused());
      await submitted;
    });

    expect(getRaw().entries).toEqual([
      { id: 1, slot: 'BENCH', actualPoints: 12.5, locked: true },
      { id: 2, slot: 'WR' },
    ]);
  });

  test('a refused Undo re-applies the moved slots over newer fields', async () => {
    apiClient.put.mockResolvedValueOnce({ data: {} });
    const { result, setRaw, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    const { onAction } = mockNotify.mock.calls[0][1];
    let reject;
    apiClient.put.mockReturnValue(new Promise((_, rej) => { reject = rej; }));

    let undone;
    act(() => { undone = onAction(); });
    act(() => setRaw(refreshed));
    await act(async () => {
      reject(refused());
      await undone;
    });

    expect(getRaw().entries).toEqual([
      { id: 1, slot: 'WR', actualPoints: 12.5, locked: true },
      { id: 2, slot: 'BENCH' },
    ]);
  });

  test('Undo never patches or rolls back a different lineup, but still writes to the moved week', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result, setRaw, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    const { onAction } = mockNotify.mock.calls[0][1];
    const week5 = { week: 5, teamId: 9, entries: [{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }] };
    act(() => setRaw(() => week5));

    await act(async () => {
      await onAction();
    });

    expect(apiClient.put).toHaveBeenLastCalledWith('/api/team/lineup', expect.objectContaining({ week: 4 }));
    expect(getRaw()).toBe(week5);
  });

  test('Undo never patches a different team lineup in the same week', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { result, setRaw, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });
    const { onAction } = mockNotify.mock.calls[0][1];
    const otherTeam = { week: 4, teamId: 10, entries: [{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }] };
    act(() => setRaw(() => otherTeam));

    await act(async () => {
      await onAction();
    });

    expect(getRaw()).toBe(otherTeam);
  });

  test('a refused save leaves a slot a newer write has since moved, and reverts the rest', async () => {
    let reject;
    apiClient.put.mockReturnValue(new Promise((_, rej) => { reject = rej; }));
    const { result, setRaw, getRaw } = setup();

    let submitted;
    act(() => { submitted = result.current.submit(MOVES); });
    act(() => setRaw((prev) => ({ ...prev, entries: prev.entries.map((e) => (e.id === 2 ? { ...e, slot: 'FLEX' } : e)) })));
    await act(async () => {
      reject(refused());
      await submitted;
    });

    expect(getRaw().entries).toEqual([{ id: 1, slot: 'BENCH' }, { id: 2, slot: 'FLEX' }]);
  });

  test('a save queued offline says so and has no Undo', async () => {
    goOffline();
    const { result } = setup();

    await act(async () => {
      await result.current.submit(MOVES);
    });

    await waitFor(() => expect(readPendingLineupMutations()).toHaveLength(1));
    expect(mockNotify).toHaveBeenCalledWith(expect.stringContaining('saved offline'), { severity: 'info' });
  });
});

// #3189: the Lineup resource and this write wired as LineupPage.jsx wires them, with a second reader of the same Lineup.
describe('a move held pending while the Lineup resource reads (#3189)', () => {
  const WIRE = {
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
  };
  const slotOf = (lineup, playerId) => lineup.entries.find((e) => e.playerId === playerId)?.slot;
  // The server's Lineup after a later change moved player 2 to IR.
  const wireWithSlot = (slot) => ({ ...WIRE, entries: WIRE.entries.map((e) => (e.id === 2 ? { ...e, slot } : e)) });
  const rejected = (intent) =>
    act(() => {
      window.dispatchEvent(
        new CustomEvent(LINEUP_MUTATION_REJECTED_EVENT, { detail: { intent, status: 409, data: { error: 'Lineup is locked' } } })
      );
    });

  beforeEach(() => invalidate(undefined, { reload: false }));
  afterEach(() => apiClient.get.mockReset());

  async function mountPage() {
    apiClient.get.mockResolvedValue({ data: WIRE });
    const { result: pageResult } = renderHook(() => {
      const reader = useLineupResource({ leagueId: 7, week: 4 });
      const writer = useLineupWrite({
        leagueId: 7,
        lineup: reader.lineup,
        applyMoves: reader.applyMoves,
        onRejected: () => reader.refetch({ silent: true }),
      });
      return { reader, writer };
    });
    const { result: otherResult } = renderHook(() => useLineupResource({ leagueId: 7, week: 4 }));
    await waitFor(() => expect(pageResult.current.reader.lineup).not.toBeNull());
    await waitFor(() => expect(otherResult.current.lineup).not.toBeNull());
    return { page: pageResult, other: otherResult };
  }

  test('a save queued offline keeps its slots on every reader through a read that lands, and after its replay lands', async () => {
    goOffline();
    const { page, other } = await mountPage();

    await act(async () => {
      await page.current.writer.submit([{ playerId: 2, slot: 'BENCH' }]);
    });
    const [intent] = readPendingLineupMutations();
    await act(async () => {
      await page.current.reader.refetch({ silent: true });
    });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('BENCH');
    expect(slotOf(other.current.lineup, 2)).toBe('BENCH');

    // The replay takes the intent out of the queue before it answers, as the replay does.
    window.localStorage.removeItem(PENDING_LINEUP_MUTATIONS_KEY);
    replayed({ ...LINEUP_REPLAY, intent });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('BENCH');
    expect(slotOf(other.current.lineup, 2)).toBe('BENCH');

    // A read after the replay shows the server's Lineup, not the replayed move put back.
    apiClient.get.mockResolvedValue({ data: wireWithSlot('IR') });
    await act(async () => {
      await page.current.reader.refetch({ silent: true });
    });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('IR');
    expect(slotOf(other.current.lineup, 2)).toBe('IR');
  });

  test('a queued save the server refuses on replay puts the server\'s slots back on every reader', async () => {
    goOffline();
    const { page, other } = await mountPage();

    await act(async () => {
      await page.current.writer.submit([{ playerId: 2, slot: 'BENCH' }]);
    });
    const [intent] = readPendingLineupMutations();
    expect(slotOf(page.current.reader.lineup, 2)).toBe('BENCH');

    rejected(intent);
    await waitFor(() => expect(slotOf(page.current.reader.lineup, 2)).toBe('WR'));
    expect(slotOf(other.current.lineup, 2)).toBe('WR');
  });

  test('a save that lands is settled: a later read shows the server\'s slots, not the landed move put back', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    const { page, other } = await mountPage();

    await act(async () => {
      await page.current.writer.submit([{ playerId: 2, slot: 'BENCH' }]);
    });
    // The server moved the player again after our save landed.
    apiClient.get.mockResolvedValue({ data: wireWithSlot('IR') });
    await act(async () => {
      await page.current.reader.refetch({ silent: true });
    });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('IR');
    expect(slotOf(other.current.lineup, 2)).toBe('IR');
  });

  test('a refused save is settled: a later read shows the server\'s slots, not the refused move', async () => {
    apiClient.put.mockRejectedValue(refused());
    const { page, other } = await mountPage();

    await act(async () => {
      await page.current.writer.submit([{ playerId: 2, slot: 'BENCH' }]);
    });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('WR');
    await act(async () => {
      await page.current.reader.refetch({ silent: true });
    });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('WR');
    expect(slotOf(other.current.lineup, 2)).toBe('WR');
  });

  // Another tab replays the queued save: the queue empties there and this tab hears no event, so the move must stop
  // holding on this tab's reads by itself (#3189).
  test('a queued save replayed in another tab stops holding its move, so a later server change shows through', async () => {
    goOffline();
    const { page, other } = await mountPage();

    await act(async () => {
      await page.current.writer.submit([{ playerId: 2, slot: 'BENCH' }]);
    });
    expect(readPendingLineupMutations()).toHaveLength(1);
    window.localStorage.removeItem(PENDING_LINEUP_MUTATIONS_KEY);
    apiClient.get.mockResolvedValue({ data: wireWithSlot('IR') });
    await act(async () => {
      await page.current.reader.refetch({ silent: true });
    });
    expect(slotOf(page.current.reader.lineup, 2)).toBe('IR');
    expect(slotOf(other.current.lineup, 2)).toBe('IR');
  });

  // The gap the old comment named (two writes share a player, one refused) as the readers show it now: the first write
  // lands, the second is refused, and its rollback goes to the slot its own snapshot held (WR), not to the server's (BENCH).
  test('two writes on one player: the first lands, the second is refused, and the readers show the slot the refused write rolled back to', async () => {
    const { page, other } = await mountPage();
    const { submit } = page.current.writer;
    let land;
    let refuse;
    apiClient.put.mockReturnValueOnce(new Promise((resolve) => { land = resolve; }));
    apiClient.put.mockReturnValueOnce(new Promise((_, reject) => { refuse = reject; }));

    // Both writes are made from the same Lineup, so both snapshots hold WR for player 2.
    let landing;
    let refusing;
    act(() => {
      landing = submit([{ playerId: 2, slot: 'BENCH' }]);
    });
    act(() => {
      refusing = submit([{ playerId: 2, slot: 'FLEX' }]);
    });
    await act(async () => {
      land({ data: {} });
      await landing;
    });
    await act(async () => {
      refuse(refused());
      await refusing;
    });

    expect(slotOf(page.current.reader.lineup, 2)).toBe('WR');
    expect(slotOf(other.current.lineup, 2)).toBe('WR');
  });
});

// #2823: the try covers the save only. A throw after a landed save must not roll
// it back or toast a failed save.
describe('a landed save whose follow-up throws (#2823)', () => {
  test('a throwing success toast keeps the landed lineup, with no failure toast', async () => {
    apiClient.put.mockResolvedValue({ data: {} });
    mockNotify.mockImplementationOnce(() => {
      throw new Error('toast');
    });
    const { result, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES).catch(() => {});
    });

    expect(getRaw().entries).toEqual([{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }]);
    expect(mockNotify).not.toHaveBeenCalledWith("Couldn't save your lineup. Try again.", { severity: 'error' });
  });

  test('a describeOutcome that throws on the body keeps the landed lineup, with no failure toast', async () => {
    apiClient.put.mockResolvedValue({ data: { irreversible: 1 } });
    const { result, getRaw } = setup();

    await act(async () => {
      await result.current.submit(MOVES).catch(() => {});
    });

    expect(getRaw().entries).toEqual([{ id: 1, slot: 'WR' }, { id: 2, slot: 'BENCH' }]);
    expect(mockNotify).not.toHaveBeenCalledWith("Couldn't save your lineup. Try again.", { severity: 'error' });
  });
});
