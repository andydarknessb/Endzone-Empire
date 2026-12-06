import { renderHook, act } from '@testing-library/react';
import { useLiveScores } from './useLiveScores';

/**
 * #1241 AC2: live points via the existing scores socket. Drives the feed
 * through the app's own socket factory hook
 * (window.__ENDZONE_TEST_SOCKET_FACTORY__, src/api/socket.js), the same
 * seam useMatchup.test.js and the page tests use, rather than a real
 * socket.io-client connection.
 *
 * #3185: the Lineup's points deltas moved to the Roster entity's
 * useLineupResource (its own test owns them). This hook hands each whole event
 * to `onScores` and a reconnect to `onResync`, and records the event for the strip.
 */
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

beforeEach(() => {
  socket = undefined;
  window.__ENDZONE_TEST_SOCKET_FACTORY__ = () => {
    socket = makeFakeSocket();
    return socket;
  };
});

afterEach(() => {
  delete window.__ENDZONE_TEST_SOCKET_FACTORY__;
});

const scored = { week: 4, scored: [{ matchupId: 55, homeScore: 7, awayScore: 0 }], plays: [{ playerId: 2, pointsDelta: 6 }] };

test('every event goes to onScores whole, and is recorded as scoreEvent', () => {
  const onScores = jest.fn();
  const { result } = renderHook(() => useLiveScores({ leagueId: 1, onScores }));

  act(() => socket.fire('scores:updated', scored));

  expect(onScores).toHaveBeenCalledWith(scored);
  expect(result.current.scoreEvent).toEqual(scored);
});

test('a reconnect resync clears scoreEvent and calls onResync, not onScores', () => {
  const onScores = jest.fn();
  const onResync = jest.fn();
  const { result } = renderHook(() => useLiveScores({ leagueId: 1, onScores, onResync }));

  act(() => socket.fire('scores:updated', scored));
  expect(result.current.scoreEvent).not.toBeNull();

  act(() => socket.reconnect());

  expect(onResync).toHaveBeenCalledTimes(1);
  expect(onScores).toHaveBeenCalledTimes(1);
  expect(result.current.scoreEvent).toBeNull();
});

test('onScores and onResync are optional: an event still records scoreEvent', () => {
  const { result } = renderHook(() => useLiveScores({ leagueId: 1 }));

  act(() => socket.fire('scores:updated', scored));
  expect(result.current.scoreEvent).toEqual(scored);

  act(() => socket.reconnect());
  expect(result.current.scoreEvent).toBeNull();
});

test('no leagueId subscribes to nothing', () => {
  renderHook(() => useLiveScores({ leagueId: null }));
  expect(socket).toBeUndefined();
});
