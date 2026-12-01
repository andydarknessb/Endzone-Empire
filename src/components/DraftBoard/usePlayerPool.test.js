import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import apiClient from '../../api/apiClient';
import { DEFAULT_ROSTER_SLOTS } from '../../lib/draftSim/templates';
import usePlayerPool from './usePlayerPool';

// Roster templates a league's `roster_slots` can carry (#1420), mirroring
// the shapes CommissionerTools.jsx's own LINEUP_TEMPLATES stamp into a real
// league and templates.js's own IDP_LINEUP.
const IDP_SLOTS = [
  ...DEFAULT_ROSTER_SLOTS,
  { key: 'DL', count: 1, eligiblePositions: ['DL'] },
  { key: 'LB', count: 1, eligiblePositions: ['LB'] },
  { key: 'DB', count: 1, eligiblePositions: ['DB'] },
];

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const playersPage = (players = [], totalPages = 1) => ({ data: { players, totalPages } });

/** Renders a probe alongside the hook so tests can read the mirrored URL. */
function makeWrapper(initialEntry = '/league/1/draft') {
  const searchRef = { current: '' };
  function SearchProbe() {
    const [params] = useSearchParams();
    searchRef.current = params.toString();
    return null;
  }
  function Wrapper({ children }) {
    return (
      <MemoryRouter initialEntries={[initialEntry]} useTransitions={false}>
        {children}
        <SearchProbe />
      </MemoryRouter>
    );
  }
  return { Wrapper, searchRef };
}

beforeEach(() => {
  apiClient.get.mockResolvedValue(playersPage());
});

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

test('a load more superseded by a newer request still clears loadingMore when it lands (#2765 7)', async () => {
  let resolveMore;
  apiClient.get
    .mockResolvedValueOnce(playersPage([{ id: 1 }], 3))
    .mockImplementationOnce(() => new Promise((resolve) => { resolveMore = resolve; }))
    .mockResolvedValue(playersPage([{ id: 2 }], 3));
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  act(() => result.current.controls.loadMore());
  expect(result.current.controls.loadingMore).toBe(true);

  act(() => result.current.controls.onSort('name')); // a newer request supersedes the load more
  await act(async () => resolveMore(playersPage([{ id: 3 }], 3)));

  expect(result.current.controls.loadingMore).toBe(false);
});

test('fetches page 1 on mount and clears the initial loading flag', async () => {
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });

  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
    params: { page: 1, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true },
  });
});

test('returns exactly the four room-facing fields, with every control folded into controls (#792 ruling 1)', async () => {
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  // The room reads only these three plus the controls handoff - never a filter,
  // sort, search or paging field off the top level. Adding one back here (so the
  // interface widens again) turns this red.
  expect(Object.keys(result.current).sort()).toEqual(['availablePlayers', 'controls', 'loading', 'refetch']);
  expect(Object.keys(result.current.controls).sort()).toEqual([
    'byeWeeksFilter', 'chips', 'dir', 'hasMore', 'hideDrafted', 'loadMore', 'loadingMore',
    'onByeWeeksFilterChange', 'onPositionFilterChange', 'onSort', 'positionFilter',
    'search', 'searchInput', 'setHideDrafted', 'setSearchInput', 'sort',
  ]);
});

test('a bogus or legacy ?sort= value falls back to the default (adp) rather than being trusted verbatim', async () => {
  const { Wrapper, searchRef } = makeWrapper('/league/1/draft?sort=not_a_real_field');
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });

  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.controls.sort).toBe('adp');
  expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
    params: { page: 1, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true },
  });
  // The mirror effect drops `sort` from the URL once it equals the default,
  // so the bogus value never gets written back either.
  await waitFor(() => expect(searchRef.current).toBe(''));
});

test('maps the projection URL sort to the server global projection sort', async () => {
  const { Wrapper } = makeWrapper('/league/1/draft?sort=proj&dir=desc');
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });

  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
    params: {
      page: 1,
      leagueId: 1,
      sort: 'projected_points',
      available: true,
      nullTeamLast: true,
      dir: 'desc',
    },
  });
});

test('debounces the search box 300ms before committing and refetching', async () => {
  jest.useFakeTimers();
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  apiClient.get.mockClear();

  act(() => result.current.controls.setSearchInput('mahomes'));
  expect(result.current.controls.search).toBe(''); // not committed yet
  expect(apiClient.get).not.toHaveBeenCalled();

  act(() => {
    jest.advanceTimersByTime(299);
  });
  expect(apiClient.get).not.toHaveBeenCalled();

  await act(async () => {
    jest.advanceTimersByTime(1);
  });
  expect(result.current.controls.search).toBe('mahomes');

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
      params: { page: 1, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true, search: 'mahomes' },
    })
  );
});

test('mirrors position/search/sort/dir/hideDrafted into the URL (replace)', async () => {
  const { Wrapper, searchRef } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  act(() => result.current.controls.onPositionFilterChange('RB'));
  await waitFor(() => expect(searchRef.current).toBe('pos=RB'));

  act(() => result.current.controls.onSort('name'));
  await waitFor(() => expect(searchRef.current).toBe('pos=RB&sort=name'));

  act(() => result.current.controls.setHideDrafted(false));
  await waitFor(() => expect(searchRef.current).toBe('pos=RB&sort=name&showDrafted=1'));
});

test('loadMore appends the next page onto the existing list', async () => {
  apiClient.get.mockResolvedValueOnce(playersPage([{ id: 1, name: 'Page 1 Player' }], 2));
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.controls.hasMore).toBe(true);
  apiClient.get.mockResolvedValueOnce(playersPage([{ id: 2, name: 'Page 2 Player' }], 2));

  await act(async () => {
    result.current.controls.loadMore();
  });

  await waitFor(() => expect(result.current.availablePlayers).toHaveLength(2));
  expect(result.current.availablePlayers.map((p) => p.id)).toEqual([1, 2]);
  expect(apiClient.get).toHaveBeenLastCalledWith('/api/players', {
    params: { page: 2, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true },
  });
  expect(result.current.controls.hasMore).toBe(false);
});

test('changing the Bye-weeks filter refetches page 1 with a sorted, deduped byeWeeks param and mirrors it into the URL', async () => {
  const { Wrapper, searchRef } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  apiClient.get.mockClear();

  act(() => result.current.controls.onByeWeeksFilterChange([9, 6, 6]));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
      params: { page: 1, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true, byeWeeks: '6,9' },
    })
  );
  expect(result.current.controls.byeWeeksFilter).toEqual([6, 9]);
  await waitFor(() => expect(searchRef.current).toBe('byes=6%2C9'));
});

test('restores the Bye-weeks filter from the URL on mount', async () => {
  const { Wrapper } = makeWrapper('/league/1/draft?byes=6,9');
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.controls.byeWeeksFilter).toEqual([6, 9]);
  expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
    params: { page: 1, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true, byeWeeks: '6,9' },
  });
});

test('a pick landing (refetch) does not re-trigger the initial loading flag', async () => {
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  await act(async () => {
    result.current.refetch();
  });

  expect(result.current.loading).toBe(false);
});

// #1420: the position menu is derived from the draft's own roster template
// (league.roster_slots) rather than a hardcoded list of every position code.

test('RED before #1420: a non-IDP roster template offers no defender chips', async () => {
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1, DEFAULT_ROSTER_SLOTS), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.controls.chips.map((chip) => chip.key)).toEqual([
    'All', 'QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF',
  ]);
});

test('RED before #1420: an IDP roster template offers the DL/LB/DB group chips', async () => {
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1, IDP_SLOTS), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.controls.chips.map((chip) => chip.key)).toEqual([
    'All', 'QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'DL', 'LB', 'DB',
  ]);
});

test('RED before #1420: selecting the FLEX chip queries RB/WR/TE via the multi-position param, not a single `position`', async () => {
  const { Wrapper } = makeWrapper();
  const { result } = renderHook(() => usePlayerPool(1, DEFAULT_ROSTER_SLOTS), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  apiClient.get.mockClear();

  act(() => result.current.controls.onPositionFilterChange('FLEX'));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith('/api/players', {
      params: { page: 1, leagueId: 1, sort: 'adp', available: true, nullTeamLast: true, positions: 'RB,WR,TE' },
    })
  );
});

test('RED before #1420: a `pos` value the menu does not offer reads as All and is never sent to the server', async () => {
  // A legacy deep link to a granular defender code (`?pos=DE`) the menu never
  // offers as its own chip - only the DL/LB/DB group chips are ever offered.
  const { Wrapper, searchRef } = makeWrapper('/league/1/draft?pos=DE');
  const { result } = renderHook(() => usePlayerPool(1, IDP_SLOTS), { wrapper: Wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));

  // Never wired into the request, even on the very first fetch.
  const [, firstCallOptions] = apiClient.get.mock.calls[0];
  expect(firstCallOptions.params.position).toBeUndefined();
  expect(firstCallOptions.params.positions).toBeUndefined();

  // Corrected in state (and so the URL and the Select's displayed value).
  await waitFor(() => expect(result.current.controls.positionFilter).toBe('All'));
  await waitFor(() => expect(searchRef.current).toBe(''));
});
