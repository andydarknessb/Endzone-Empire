import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../../api/apiClient';
import { COLLAPSED_ROWS, isSeasonAward, orderAwards, useTrophies } from './TrophyCase';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import { invalidate } from '../../lib/resourceCache';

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

const trophy = (id, season, week) => ({
  id, type: 'weekly_high', label: 'Weekly High Score', season, week, team_id: id, team_name: `T${id}`,
});

test('a null or zero week is a season award', () => {
  expect(isSeasonAward({ week: null })).toBe(true);
  expect(isSeasonAward({ week: 0 })).toBe(true);
  expect(isSeasonAward({ week: 4 })).toBe(false);
  expect(COLLAPSED_ROWS).toBe(6);
});

test('season awards come first, then weekly awards newest week first', () => {
  const ordered = orderAwards([trophy(1, 2026, 2), trophy(2, 2026, null), trophy(3, 2026, 4)]);
  expect(ordered.map((t) => t.id)).toEqual([2, 3, 1]);
});

describe('useTrophies', () => {
  test('defaults to the newest season and switches seasons without another request', async () => {
    apiClient.get.mockResolvedValue({ data: [trophy(1, 2025, 1), trophy(2, 2026, 2)] });
    const { result } = renderHook(() => useTrophies(1));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.season).toBe(2026);
    expect(result.current.seasonOptions).toEqual([2026, 2025]);
    expect(result.current.visibleTrophies.map((t) => t.id)).toEqual([2]);
  });

  test('a fetch error leaves no trophies and reports the message', async () => {
    apiClient.get.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useTrophies(1));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.trophies).toEqual([]);
    expect(result.current.error).toBeTruthy();
  });

  const TROPHIES = [trophy(1, 2025, 1), trophy(2, 2026, 2)];

  test('a persisted read paints its device copy while the request is out', () => {
    saveDeviceCopy(['league-trophies', '1'], TROPHIES);
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useTrophies(1, { persist: true }));
    expect(result.current.loading).toBe(false);
    expect(result.current.visibleTrophies.map((t) => t.id)).toEqual([2]);
  });

  test('a persisted read leaves its answer on the device', async () => {
    apiClient.get.mockResolvedValue({ data: TROPHIES });
    renderHook(() => useTrophies(1, { persist: true }));
    await waitFor(() => expect(readDeviceCopy(['league-trophies', '1'])).toBeDefined());
    expect(readDeviceCopy(['league-trophies', '1']).data).toEqual(TROPHIES);
  });

  test('a read without persist ignores a device copy and keeps none', async () => {
    saveDeviceCopy(['league-trophies', '7'], TROPHIES);
    apiClient.get.mockResolvedValue({ data: [trophy(9, 2026, 1)] });
    const { result } = renderHook(() => useTrophies(7));
    expect(result.current.trophies).toEqual([]);
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    // The answer is not saved over the copy on the device: it stays as it was seeded.
    expect(readDeviceCopy(['league-trophies', '7']).data).toEqual(TROPHIES);
    expect(result.current.trophies.map((t) => t.id)).toEqual([9]);
  });

  // The season on screen of a persisted read, from a copy of seasons 2025 and 2026. The request waits until the test
  // answers it, so the copy is what shows first.
  describe('the season on screen (persisted read)', () => {
    const SEASONS = [trophy(1, 2025, 1), trophy(2, 2026, 2)];
    // Returns the answer for the read's one request: `answer(trophies)` resolves it.
    const holdRequest = () => {
      let resolve;
      apiClient.get.mockReturnValue(new Promise((r) => { resolve = r; }));
      return (trophies) => resolve({ data: trophies });
    };

    test('a season the viewer picked holds when the answer adds a newer one', async () => {
      saveDeviceCopy(['league-trophies', '1'], SEASONS);
      const answer = holdRequest();
      const { result } = renderHook(() => useTrophies(1, { persist: true }));
      act(() => { result.current.setSeason(2025); });
      await act(async () => { answer([...SEASONS, trophy(3, 2027, 1)]); });
      await waitFor(() => expect(result.current.seasonOptions).toEqual([2027, 2026, 2025]));
      expect(result.current.season).toBe(2025);
      expect(result.current.visibleTrophies.map((t) => t.id)).toEqual([1]);
    });

    test('with no season picked, the answer that adds a newer one shows that season', async () => {
      saveDeviceCopy(['league-trophies', '1'], SEASONS);
      const answer = holdRequest();
      const { result } = renderHook(() => useTrophies(1, { persist: true }));
      expect(result.current.season).toBe(2026);
      await act(async () => { answer([...SEASONS, trophy(3, 2027, 1)]); });
      await waitFor(() => expect(result.current.seasonOptions).toEqual([2027, 2026, 2025]));
      expect(result.current.season).toBe(2027);
    });

    test('a picked season the answer no longer lists falls back to the newest', async () => {
      saveDeviceCopy(['league-trophies', '1'], SEASONS);
      const answer = holdRequest();
      const { result } = renderHook(() => useTrophies(1, { persist: true }));
      act(() => { result.current.setSeason(2025); });
      await act(async () => { answer([trophy(2, 2026, 2)]); });
      await waitFor(() => expect(result.current.seasonOptions).toEqual([2026]));
      expect(result.current.season).toBe(2026);
      expect(result.current.visibleTrophies.map((t) => t.id)).toEqual([2]);
    });

    test('a season picked in one League does not hold in another', async () => {
      saveDeviceCopy(['league-trophies', '1'], SEASONS);
      saveDeviceCopy(['league-trophies', '2'], SEASONS);
      const answer = holdRequest();
      const { result, rerender } = renderHook(({ id }) => useTrophies(id, { persist: true }), { initialProps: { id: 1 } });
      act(() => { result.current.setSeason(2025); });
      rerender({ id: 2 });
      await act(async () => { answer(SEASONS); });
      expect(result.current.season).toBe(2026);
    });
  });
});
