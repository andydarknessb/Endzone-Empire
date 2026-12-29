import { renderHook, act, waitFor } from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import supabase from '../../../api/supabaseClient';
import { useMatchup } from './useMatchup';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../../lib/deviceCopy';
import { invalidate } from '../../../lib/resourceCache';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The anon Supabase client, the entity's one reader of live_game_states (#885):
// the same test double the per-game hook used to be driven through.
jest.mock('../../../api/supabaseClient', () => ({
  __esModule: true,
  default: {
    from: jest.fn(),
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

// `rows` answer the initial read (filtered to the asked ids, as the query
// would); `push` delivers one realtime UPDATE payload to the channel handler.
function installLiveGames(rows) {
  const inFn = jest.fn().mockImplementation((column, ids) => Promise.resolve({
    data: rows.filter((r) => ids.includes(String(r.tank01_game_id))),
    error: null,
  }));
  supabase.from.mockReturnValue({ select: jest.fn().mockReturnValue({ in: inFn }) });
  let handler = null;
  const channelObj = {
    on: jest.fn((_event, _filter, cb) => { handler = cb; return channelObj; }),
    subscribe: jest.fn((cb) => { cb?.('SUBSCRIBED'); return channelObj; }),
  };
  supabase.channel.mockReturnValue(channelObj);
  return { inFn, channelObj, push: (payload) => act(() => { handler?.(payload); }) };
}

const game = (id, game_status, extra = {}) => ({ tank01_game_id: id, game_status, ...extra });

// Drive the live feed through the app's own socket factory hook
// (window.__ENDZONE_TEST_SOCKET_FACTORY__, src/api/socket.js): the entity's
// score feed builds its socket through createDraftSocket, so installing this
// factory hands the feed a controllable fake, exactly as the Game Center page
// test does (src/pages/game-center).
function makeFakeSocket() {
  const handlers = {};
  const ioHandlers = {};
  return {
    emit: jest.fn(),
    on: jest.fn((event, cb) => { handlers[event] = cb; }),
    io: {
      on: jest.fn((event, cb) => { ioHandlers[event] = cb; }),
      off: jest.fn(),
    },
    disconnect: jest.fn(),
    fire: (event, payload) => handlers[event]?.(payload),
    reconnect: () => ioHandlers.reconnect?.(),
  };
}

let socket;

// The detail body: { matchup, home, away }, score on the matchup, identity and
// figures on the per-side objects (the shape matchupFromDetailBody reads).
const detailBody = () => ({
  data: {
    viewerTeamId: 10,
    matchup: { id: 9, season: 2026, week: 3, final: false, status: 'live', home_score: 41.2, away_score: 55.9 },
    home: { teamId: 10, name: 'Home Town', expectedFinal: 104.6, playersRemaining: 5, starters: [], bench: [] },
    away: { teamId: 20, name: 'Away Days', expectedFinal: 131.3, playersRemaining: 4, starters: [], bench: [] },
  },
});

beforeEach(() => {
  window.__ENDZONE_TEST_SOCKET_FACTORY__ = () => {
    socket = makeFakeSocket();
    return socket;
  };
  installLiveGames([]);
});

afterEach(() => {
  delete window.__ENDZONE_TEST_SOCKET_FACTORY__;
  jest.clearAllMocks();
});

test('fetches the single-matchup detail body and never the list', async () => {
  apiClient.get.mockResolvedValue(detailBody());

  const { result } = renderHook(() => useMatchup(1, 9));

  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  // The one read is the detail body, mapped to the model's one shape.
  expect(apiClient.get).toHaveBeenCalledWith('/api/league/1/matchups/9');
  expect(result.current.matchup.home.score).toBe(41.2);
  expect(result.current.matchup.status).toBe('live');
  // A single-Matchup surface never reads the league's whole list.
  const readList = apiClient.get.mock.calls.some(
    ([u]) => /\/matchups$/.test(u) || u.includes('/matchups?')
  );
  expect(readList).toBe(false);
});

test('a reconnect resync refetches the detail body', async () => {
  apiClient.get.mockResolvedValue(detailBody());

  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  const before = apiClient.get.mock.calls.length;

  act(() => { socket.reconnect(); });

  await waitFor(() => expect(apiClient.get.mock.calls.length).toBeGreaterThan(before));
  expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/1/matchups/9');
});

test('when an earlier detail answers last, the later one stays on screen', async () => {
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
  };
  const detailScored = (homeScore) => ({
    data: { ...detailBody().data, matchup: { ...detailBody().data.matchup, home_score: homeScore } },
  });
  const earlier = deferred();
  const later = deferred();
  apiClient.get.mockReturnValueOnce(earlier.promise).mockReturnValueOnce(later.promise);

  const { result } = renderHook(() => useMatchup(1, 9));
  await act(async () => { result.current.refetch(); });

  await act(async () => { later.resolve(detailScored(55.9)); });
  await waitFor(() => expect(result.current.matchup.home.score).toBe(55.9));

  await act(async () => { earlier.resolve(detailScored(7)); });
  expect(result.current.matchup.home.score).toBe(55.9);
});

// A detail body carrying real starters, so the paired-row behaviour has
// something to pair.
const detailWithStarters = () => ({
  data: {
    viewerTeamId: 10,
    matchup: { id: 9, season: 2026, week: 3, final: false, status: 'live', home_score: 41.2, away_score: 55.9 },
    home: {
      teamId: 10, name: 'Home Town', expectedFinal: 104.6, playersRemaining: 5,
      starters: [
        { id: 1, name: 'Josh Allen', slot: 'QB', points: 20 },
        { id: 2, name: 'Myles Garrett', slot: 'DL', points: 8 },
      ],
      bench: [],
    },
    away: {
      teamId: 20, name: 'Away Days', expectedFinal: 131.3, playersRemaining: 4,
      starters: [
        { id: 3, name: 'Jalen Hurts', slot: 'QB', points: 18 },
      ],
      bench: [],
    },
  },
});

// #1210: the hook stops pairing (ADR 0029 - pairing is a Roster/Lineup fact,
// so it moved up to pages/matchup/model/useMatchupPage.js, which pairs with
// entities/roster's pairStartersBySlot). The hook now exposes each side's
// starters unpaired and hands the `slotOrder` option straight back, so a
// reader has both halves of the pair without re-deriving the order itself.
test("exposes each side's starters unpaired, and hands the slot order option back unmodified", async () => {
  apiClient.get.mockResolvedValue(detailWithStarters());

  const { result } = renderHook(() => useMatchup(1, 9, { slotOrder: ['QB', 'DL'] }));

  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  expect(result.current.homeStarters.map((s) => s.name)).toEqual(['Josh Allen', 'Myles Garrett']);
  expect(result.current.awayStarters.map((s) => s.name)).toEqual(['Jalen Hurts']);
  expect(result.current.slotOrder).toEqual(['QB', 'DL']);
});

test('with no slotOrder option, starters still load and slotOrder comes back undefined (the hook pairs nothing, so it refuses nothing)', async () => {
  apiClient.get.mockResolvedValue(detailWithStarters());

  const { result } = renderHook(() => useMatchup(1, 9));

  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  expect(result.current.homeStarters).toHaveLength(2);
  expect(result.current.awayStarters).toHaveLength(1);
  expect(result.current.slotOrder).toBeUndefined();
});

test('an optimistic per-starter bump reaches homeStarters without a refetch', async () => {
  apiClient.get.mockResolvedValue(detailWithStarters());

  const { result } = renderHook(() => useMatchup(1, 9, { slotOrder: ['QB', 'DL'] }));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  const before = apiClient.get.mock.calls.length;

  act(() => {
    socket.fire('scores:updated', {
      week: 3,
      scored: [{ matchupId: 9, homeScore: 47.2, awayScore: 55.9 }],
      plays: [{ playerId: 1, pointsDelta: 6 }],
    });
  });

  const qb = result.current.homeStarters.find((s) => s.id === 1);
  expect(qb.points).toBe(26);
  expect(apiClient.get.mock.calls.length).toBe(before);
});

// Regression: one `scores:updated` event can carry plays from MORE THAN ONE
// live sync for the same player - liveBoxPoll's rescore gate (createRescoreGate)
// buckets a league's plays across 30s engine ticks and flushes on a 60s floor.
// Each play's pointsDelta is that sync's own marginal share (server's
// attributePlayPoints), not the player's whole change repeated, so the client
// MUST keep summing per player - deduping to "first play wins" silently drops
// the later sync's points. Do not "fix" this back to a dedupe.
test('two plays for the same starter with different deltas in one event still sum (rescore-gate plays are incremental, not repeated)', async () => {
  apiClient.get.mockResolvedValue(detailWithStarters());

  const { result } = renderHook(() => useMatchup(1, 9, { slotOrder: ['QB', 'DL'] }));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());

  act(() => {
    socket.fire('scores:updated', {
      week: 3,
      scored: [{ matchupId: 9, homeScore: 47.2, awayScore: 55.9 }],
      plays: [
        { playerId: 1, pointsDelta: 3 },
        { playerId: 1, pointsDelta: 1 },
      ],
    });
  });

  const qb = result.current.homeStarters.find((s) => s.id === 1);
  expect(qb.points).toBe(24);
});

// The week guard: a settled week's Matchup Detail must not move while a later
// week's games are live.
test('a scores event stamped for a different week leaves every starter unchanged; a same-week event bumps the right one', async () => {
  apiClient.get.mockResolvedValue(detailWithStarters());

  const { result } = renderHook(() => useMatchup(1, 9, { slotOrder: ['QB', 'DL'] }));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  const pointsOf = () => [...result.current.homeStarters, ...result.current.awayStarters].map((s) => s.points);
  const before = pointsOf();

  act(() => {
    socket.fire('scores:updated', {
      week: 4,
      scored: [],
      plays: [{ playerId: 1, pointsDelta: 6 }, { playerId: 3, pointsDelta: 2 }],
    });
  });
  expect(pointsOf()).toEqual(before);

  act(() => {
    socket.fire('scores:updated', { week: 3, scored: [], plays: [{ playerId: 1, pointsDelta: 6 }] });
  });
  expect(result.current.homeStarters.find((s) => s.id === 1).points).toBe(26);
  expect(result.current.homeStarters.find((s) => s.id === 2).points).toBe(8);
});

// #1683: the week guard also gates the onScores callback, so the page's
// cutscenes, toasts, ticker and retro field never see a later week's plays.
test('onScores is not called for an event stamped for another week or for no week; a same-week event receives its plays', async () => {
  apiClient.get.mockResolvedValue(detailWithStarters());
  const onScores = jest.fn();

  const { result } = renderHook(() => useMatchup(1, 9, { slotOrder: ['QB', 'DL'], onScores }));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  const plays = [{ playerId: 1, pointsDelta: 6, isTouchdown: true }];

  act(() => { socket.fire('scores:updated', { week: 4, scored: [], plays }); });
  act(() => { socket.fire('scores:updated', { scored: [], plays }); });
  expect(onScores).not.toHaveBeenCalled();

  act(() => { socket.fire('scores:updated', { week: 3, scored: [], plays }); });
  expect(onScores).toHaveBeenCalledTimes(1);
  expect(onScores.mock.calls[0][0].plays).toHaveLength(1);
});

test('a live score event for this matchup moves the model without a refetch', async () => {
  apiClient.get.mockResolvedValue(detailBody());

  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  const before = apiClient.get.mock.calls.length;

  act(() => {
    socket.fire('scores:updated', {
      scored: [{ matchupId: 9, homeScore: 60, awayScore: 58, status: 'played', homePlayersRemaining: 0 }],
    });
  });

  expect(result.current.matchup.home.score).toBe(60);
  expect(result.current.matchup.status).toBe('played');
  // The model moved from the event alone; no second fetch was needed.
  expect(apiClient.get.mock.calls.length).toBe(before);
});

// ---------------------------------------------------------------------------
// #885: one realtime subscription for the games a Matchup spans.
// ---------------------------------------------------------------------------

const detailWithGames = (nflGameIds) => {
  const body = detailBody();
  body.data.nflGameIds = nflGameIds;
  return body;
};

// Red-tell: opening one channel per id turns this case red and no other.
test('one channel is opened for two in-progress games, not two', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['g1', 'g2']));
  const { inFn, channelObj } = installLiveGames([game('g1', 'in_progress'), game('g2', 'in_progress')]);

  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup?.games).toHaveLength(2));

  // One initial read of every listed game, one channel over both.
  expect(inFn).toHaveBeenCalledTimes(1);
  expect(inFn).toHaveBeenCalledWith('tank01_game_id', ['g1', 'g2']);
  expect(supabase.channel).toHaveBeenCalledTimes(1);
  expect(channelObj.on).toHaveBeenCalledTimes(1);
  expect(channelObj.on).toHaveBeenCalledWith(
    'postgres_changes',
    expect.objectContaining({ table: 'live_game_states', filter: 'tank01_game_id=in.(g1,g2)' }),
    expect.any(Function)
  );
  expect(result.current.matchup.games.map((g) => g.tank01_game_id)).toEqual(['g1', 'g2']);
});

test('a pushed update moves the game row, and the channel closes after the last listed game reports final', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['g1', 'g2']));
  const { push } = installLiveGames([game('g1', 'in_progress'), game('g2', 'in_progress')]);

  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup?.games).toHaveLength(2));

  push({ new: game('g1', 'in_progress', { current_score_home: 7 }) });
  expect(result.current.matchup.games[0].current_score_home).toBe(7);
  expect(supabase.removeChannel).not.toHaveBeenCalled();

  push({ new: game('g1', 'final') });
  expect(supabase.removeChannel).not.toHaveBeenCalled();

  push({ new: game('g2', 'final') });
  expect(result.current.matchup.games.map((g) => g.game_status)).toEqual(['final', 'final']);
  expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
});

test('the channel filters on every listed id, including a game already final at the read', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['done', 'live']));
  const { channelObj } = installLiveGames([game('done', 'final'), game('live', 'in_progress')]);

  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup?.games).toHaveLength(2));

  expect(supabase.channel).toHaveBeenCalledTimes(1);
  expect(channelObj.on).toHaveBeenCalledWith(
    'postgres_changes',
    expect.objectContaining({ filter: 'tank01_game_id=in.(done,live)' }),
    expect.any(Function)
  );
});

test('the channel closes once the read shows every listed game final', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['a', 'b']));
  installLiveGames([game('a', 'final'), game('b', 'final')]);
  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup?.games).toHaveLength(2));
  expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
});

// A page opened before kickoff: every listed game is still scheduled, and the
// one channel opens over them so the first in-progress update reaches the
// strip without a reload. Red-tell: gating the channel on an in-progress row
// turns this red and no other.
test('a scheduled-only set opens the one channel over every listed game, and an update moves it to in progress', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['c', 'd']));
  const { channelObj, push } = installLiveGames([game('c', 'scheduled'), game('d', 'scheduled')]);
  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup?.games).toHaveLength(2));
  expect(supabase.channel).toHaveBeenCalledTimes(1);
  expect(channelObj.on).toHaveBeenCalledWith(
    'postgres_changes',
    expect.objectContaining({ filter: 'tank01_game_id=in.(c,d)' }),
    expect.any(Function)
  );
  push({ new: game('c', 'in_progress', { quarter: 'Q1', time_remaining: '14:52' }) });
  expect(result.current.matchup.games[0].game_status).toBe('in_progress');
});

test('a failed initial read leaves the games empty and logs a warning, never throws', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['x']));
  installLiveGames([]);
  const inFn = jest.fn().mockResolvedValue({ data: null, error: { message: 'permission denied' } });
  supabase.from.mockReturnValue({ select: jest.fn().mockReturnValue({ in: inFn }) });
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { result } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup).not.toBeNull());
  await waitFor(() => expect(warn).toHaveBeenCalled());
  expect(result.current.matchup.games).toEqual([]);
  warn.mockRestore();
});

test('the channel is closed on unmount', async () => {
  apiClient.get.mockResolvedValue(detailWithGames(['g1']));
  installLiveGames([game('g1', 'in_progress')]);

  const { result, unmount } = renderHook(() => useMatchup(1, 9));
  await waitFor(() => expect(result.current.matchup?.games).toHaveLength(1));
  expect(supabase.channel).toHaveBeenCalledTimes(1);

  unmount();
  expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
});

// ADR 0074: a caller that passes `persist` paints the device copy of its detail while the request is out; one that does
// not sees no copy and saves none.
describe('device copy (ADR 0074)', () => {
  const scored = (homeScore) => ({ data: { ...detailBody().data, matchup: { ...detailBody().data.matchup, home_score: homeScore } } });
  const copyKey = (leagueId, matchupId) => ['matchup-detail', String(leagueId), String(matchupId)];

  beforeEach(() => {
    startDeviceSession();
    invalidate(undefined, { reload: false });
    window.localStorage.clear();
    claimDevice({ id: 1 });
  });

  test('a persisted read paints the device copy while its request is out, and reports it as a copy', () => {
    saveDeviceCopy(copyKey(1, 9), detailBody().data);
    apiClient.get.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useMatchup(1, 9, { persist: true }));

    expect(result.current.matchup.home.score).toBe(41.2);
    expect(result.current.loading).toBe(true);
    expect(result.current.fromDevice).toBe(true);
  });

  test('the answer replaces the copy on screen, and the device copy holds the answer', async () => {
    saveDeviceCopy(copyKey(1, 9), detailBody().data);
    let answer;
    apiClient.get.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useMatchup(1, 9, { persist: true }));

    await act(async () => { answer(scored(50)); });

    await waitFor(() => expect(result.current.matchup.home.score).toBe(50));
    expect(result.current.fromDevice).toBe(false);
    expect(readDeviceCopy(copyKey(1, 9)).data.matchup.home_score).toBe(50);
  });

  test('a caller that does not pass persist sees no copy and saves none when its request lands', async () => {
    saveDeviceCopy(copyKey(7, 5), scored(1).data);
    let answer;
    apiClient.get.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useMatchup(7, 5));

    expect(result.current.matchup).toBeNull();
    expect(result.current.fromDevice).toBe(false);

    await act(async () => { answer(scored(50)); });
    await waitFor(() => expect(result.current.matchup.home.score).toBe(50));
    expect(readDeviceCopy(copyKey(7, 5)).data.matchup.home_score).toBe(1);
  });
});
