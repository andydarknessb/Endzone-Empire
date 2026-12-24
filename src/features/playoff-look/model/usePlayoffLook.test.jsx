import { act, renderHook } from '@testing-library/react';
import { usePlayoffLook } from './usePlayoffLook';

const L4 = { regular_season_weeks: 14, playoff_teams: 4 };
const semi = {
  id: 9,
  week: 15,
  isPlayoff: true,
  isConsolation: false,
  home: { teamId: 5, score: 10 },
  away: { teamId: 7, score: 20 },
};

const props = (score, over = {}) => ({
  matchup: semi,
  league: L4,
  viewerMatchup: { ...semi, home: { teamId: 5, score } },
  viewerTeamId: 5,
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
});

test('is null without a matchup', () => {
  const { result } = renderHook(() => usePlayoffLook({
    matchup: null, league: L4, viewerMatchup: null, viewerTeamId: 5,
  }));
  expect(result.current).toBeNull();
});

test('starts on the round with snow on and no bumps', () => {
  const { result } = renderHook(() => usePlayoffLook(props(10)));
  expect(result.current.round).toEqual({ title: 'Semifinals', stakes: 'Winners reach the Final', final: false });
  expect(result.current.snowOn).toBe(true);
  expect(result.current.bump).toBe(0);
});

test("counts each rise in the viewer's score, not a fall or a repeat", () => {
  const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10) });
  rerender(props(16));
  expect(result.current.bump).toBe(1);
  rerender(props(16));
  expect(result.current.bump).toBe(1);
  rerender(props(12));
  expect(result.current.bump).toBe(1);
  rerender(props(18));
  expect(result.current.bump).toBe(2);
});

test('a first known score is not a rise', () => {
  const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(null) });
  rerender(props(7));
  expect(result.current.bump).toBe(0);
});

test('a change of Matchup id is not a rise', () => {
  const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10) });
  rerender(props(30, { viewerMatchup: { ...semi, id: 10, home: { teamId: 5, score: 30 } } }));
  expect(result.current.bump).toBe(0);
});

test('a consolation Matchup never counts', () => {
  const consolation = { ...semi, isConsolation: true };
  const { result, rerender } = renderHook(usePlayoffLook, {
    initialProps: props(10, { viewerMatchup: { ...consolation, home: { teamId: 5, score: 10 } } }),
  });
  rerender(props(16, { viewerMatchup: { ...consolation, home: { teamId: 5, score: 16 } } }));
  expect(result.current.bump).toBe(0);
});

test("only the viewer's side counts, not the other side's rise", () => {
  const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10, { viewerTeamId: 7 }) });
  rerender(props(16, { viewerTeamId: 7 }));
  expect(result.current.bump).toBe(0);
});

test('toggleSnow flips the switch and stores it', () => {
  const { result } = renderHook(() => usePlayoffLook(props(10)));
  act(() => result.current.toggleSnow());
  expect(result.current.snowOn).toBe(false);
  expect(window.localStorage.getItem('endzone_playoff_snow')).toBe('0');
  act(() => result.current.toggleSnow());
  expect(result.current.snowOn).toBe(true);
  expect(window.localStorage.getItem('endzone_playoff_snow')).toBe('1');
});

test('a stored 0 starts with snow off', () => {
  window.localStorage.setItem('endzone_playoff_snow', '0');
  const { result } = renderHook(() => usePlayoffLook(props(10)));
  expect(result.current.snowOn).toBe(false);
});

test('a Matchup in the Final is marked final', () => {
  const { result } = renderHook(() => usePlayoffLook(props(10, { matchup: { ...semi, week: 16 } })));
  expect(result.current.round.final).toBe(true);
});

describe('the League row', () => {
  test.each([null, undefined])('a League of %s turns the look off', (league) => {
    const { result } = renderHook(() => usePlayoffLook(props(10, { league })));
    expect(result.current).toBeNull();
  });

  test('a complete season turns the look off', () => {
    const { result } = renderHook(() => usePlayoffLook(props(10, { league: { ...L4, season_status: 'complete' } })));
    expect(result.current).toBeNull();
  });

  test.each(['playoffs', 'regular'])('a %s season shows the look', (season_status) => {
    const { result } = renderHook(() => usePlayoffLook(props(10, { league: { ...L4, season_status } })));
    expect(result.current.round.title).toBe('Semifinals');
  });

  test('a League with no season_status shows the look', () => {
    const { result } = renderHook(() => usePlayoffLook(props(10)));
    expect(result.current.round.title).toBe('Semifinals');
  });

  test('a League row without the settings shows the fallback round', () => {
    const { result } = renderHook(() => usePlayoffLook(props(10, { league: {} })));
    expect(result.current.round).toEqual({ title: 'Playoffs', stakes: null, final: false });
  });
});

describe('the knock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('is null on the first render', () => {
    const { result } = renderHook(() => usePlayoffLook(props(10)));
    expect(result.current.knock).toBeNull();
  });

  test('a rise knocks a, the next rise knocks b', () => {
    const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10) });
    rerender(props(16));
    expect(result.current.knock).toBe('a');
    rerender(props(18));
    expect(result.current.knock).toBe('b');
  });

  test('holds still after 7 seconds, and the next rise knocks a again', () => {
    const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10) });
    rerender(props(16));
    act(() => { jest.advanceTimersByTime(7000); });
    expect(result.current.knock).toBe('still');
    rerender(props(18));
    expect(result.current.knock).toBe('a');
  });

  test('a change of Matchup clears the knock and its timer', () => {
    const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10) });
    rerender(props(16));
    expect(result.current.knock).toBe('a');
    rerender(props(16, { viewerMatchup: { ...semi, id: 10, home: { teamId: 5, score: 16 } } }));
    expect(result.current.knock).toBeNull();
    act(() => { jest.advanceTimersByTime(7000); });
    expect(result.current.knock).toBeNull();
  });

  test('a second rise restarts the seven seconds', () => {
    const { result, rerender } = renderHook(usePlayoffLook, { initialProps: props(10) });
    rerender(props(16));
    act(() => { jest.advanceTimersByTime(6999); });
    expect(result.current.knock).toBe('a');
    rerender(props(18));
    expect(result.current.knock).toBe('b');
    act(() => { jest.advanceTimersByTime(6999); });
    expect(result.current.knock).toBe('b');
    act(() => { jest.advanceTimersByTime(1); });
    expect(result.current.knock).toBe('still');
  });

  test('unmounting mid-knock leaves no timer and no console error', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { result, rerender, unmount } = renderHook(usePlayoffLook, { initialProps: props(10) });
    rerender(props(16));
    expect(result.current.knock).toBe('a');
    unmount();
    expect(jest.getTimerCount()).toBe(0);
    act(() => { jest.advanceTimersByTime(7000); });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
