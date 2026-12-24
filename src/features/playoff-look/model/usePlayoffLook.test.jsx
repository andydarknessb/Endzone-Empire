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
