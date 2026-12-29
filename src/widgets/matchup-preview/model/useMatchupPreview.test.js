import { renderHook } from '@testing-library/react';
import { useMatchupPreview } from './useMatchupPreview';
import { useLeague } from '../../../hooks/useLeague';
import { useWeekMatchups } from '../../../entities/matchup';

jest.mock('../../../hooks/useLeague', () => ({ useLeague: jest.fn() }));
jest.mock('../../../shared/lib', () => ({
  ...jest.requireActual('../../../shared/lib'),
  useEndpoint: () => ({ status: 'loading', data: null }),
}));
jest.mock('../../../entities/matchup', () => ({
  ...jest.requireActual('../../../entities/matchup'),
  useWeekMatchups: jest.fn(),
}));

const row = (week, overrides = {}) => ({
  id: week, season: 2026, week, final: false, status: 'upcoming', narrative: null, postgame: null,
  home: { teamId: 3, expectedFinal: null }, away: { teamId: 7, expectedFinal: null }, ...overrides,
});

const setup = (currentWeek, byWeek) => {
  useLeague.mockReturnValue({ teams: [], viewerTeamId: 3, league: { current_season: 2026, current_week: currentWeek } });
  useWeekMatchups.mockImplementation((leagueId, week) => ({
    matchups: byWeek[week] ?? [], loading: false, error: null, refetch: jest.fn(),
  }));
  return renderHook(() => useMatchupPreview(1)).result.current;
};

afterEach(() => jest.clearAllMocks());

describe('useMatchupPreview lastWeek', () => {
  test('a final matchup with a postgame gives its text', () => {
    const model = setup(3, { 3: [row(3)], 2: [row(2, { final: true, postgame: 'A rout.' })] });
    expect(model.lastWeek).toEqual({ narrative: 'A rout.' });
  });

  test('not final, or no postgame, gives null', () => {
    expect(setup(3, { 2: [row(2, { final: false, postgame: 'Early.' })] }).lastWeek).toBeNull();
    expect(setup(3, { 2: [row(2, { final: true })] }).lastWeek).toBeNull();
  });

  // The ?week= list read is not season-scoped: after a rollover, a viewer on a bye last week
  // would otherwise match last season's same-week row and print its postgame.
  test('a previous season\'s row for that week gives null', () => {
    const model = setup(3, { 2: [row(2, { season: 2025, final: true, postgame: 'Last year.' })] });
    expect(model.lastWeek).toBeNull();
  });

  test('week 1 gives null and never enables a previous-week read', () => {
    const model = setup(1, { 1: [row(1)] });
    expect(model.lastWeek).toBeNull();
    const enabled = useWeekMatchups.mock.calls.filter(([, , opts]) => opts?.enabled !== false);
    expect(enabled.every(([, week]) => week === 1)).toBe(true);
  });
});

describe('useMatchupPreview viewer first', () => {
  test('an away viewer is the viewer: their figures lead and the home Team is the opponent', () => {
    useLeague.mockReturnValue({
      teams: [{ teamId: 3, teamName: 'Home Heroes' }, { teamId: 7, teamName: 'Away Aces' }],
      viewerTeamId: 7,
      league: { current_season: 2026, current_week: 3 },
    });
    useWeekMatchups.mockImplementation(() => ({
      matchups: [row(3, {
        status: 'live',
        home: { teamId: 3, score: 82.2, expectedFinal: 110.5, playersRemaining: 4 },
        away: { teamId: 7, score: 77, expectedFinal: 123.9, playersRemaining: 6 },
      })],
      loading: false,
      error: null,
      refetch: jest.fn(),
    }));
    const model = renderHook(() => useMatchupPreview(1)).result.current;
    expect(model.viewer).toMatchObject({ name: 'Away Aces', score: '77.0', expectedFinal: '123.9', playersRemaining: 6 });
    expect(model.opponent).toMatchObject({ name: 'Home Heroes', score: '82.2', expectedFinal: '110.5', playersRemaining: 4 });
    expect(model.game.winProbability.viewerPct).toBeGreaterThan(50);
  });
});

describe('useMatchupPreview tiebreakWinner (#3315)', () => {
  const level = (over = {}) => row(3, {
    status: 'final',
    final: true,
    isPlayoff: true,
    isConsolation: false,
    home: { teamId: 3, score: 80, expectedFinal: null },
    away: { teamId: 7, score: 80, expectedFinal: null },
    ...over,
  });

  test('a final level playoff Matchup names the home side, the viewer, first', () => {
    expect(setup(3, { 3: [level()] }).game.tiebreakWinner).toBe('first');
  });

  test('a regular-season level Matchup has no tiebreak winner', () => {
    expect(setup(3, { 3: [level({ isPlayoff: false })] }).game.tiebreakWinner).toBeNull();
  });

  test('a live level playoff has no tiebreak winner yet', () => {
    expect(setup(3, { 3: [level({ status: 'live', final: false })] }).game.tiebreakWinner).toBeNull();
  });

  test('a final playoff decided by 0.08 has no tiebreak winner', () => {
    const near = level({ home: { teamId: 3, score: 100.04, expectedFinal: null }, away: { teamId: 7, score: 99.96, expectedFinal: null } });
    expect(setup(3, { 3: [near] }).game.tiebreakWinner).toBeNull();
  });
});

describe('useMatchupPreview isFinal', () => {
  const scored = (status, final) => row(3, {
    status,
    final,
    home: { teamId: 3, score: 80, expectedFinal: null },
    away: { teamId: 7, score: 80, expectedFinal: null },
  });

  test('a final Matchup reads isFinal true', () => {
    expect(setup(3, { 3: [scored('final', true)] }).game.isFinal).toBe(true);
  });

  test('a played Matchup awaiting its final reads isFinal false', () => {
    expect(setup(3, { 3: [scored('played', false)] }).game.isFinal).toBe(false);
  });
});

describe('useMatchupPreview persist (ADR 0074)', () => {
  const loadingWithRows = () => {
    useLeague.mockReturnValue({ teams: [], viewerTeamId: 3, league: { current_season: 2026, current_week: 3 } });
    useWeekMatchups.mockImplementation(() => ({
      matchups: [row(3)], loading: true, error: null, refetch: jest.fn(), hasData: true,
    }));
  };

  test('passes persist to the league row and to both week reads', () => {
    loadingWithRows();
    renderHook(() => useMatchupPreview(1, { persist: true }));
    expect(useLeague).toHaveBeenCalledWith(1, { persist: true });
    expect(useWeekMatchups.mock.calls.length).toBeGreaterThan(0);
    expect(useWeekMatchups.mock.calls.every(([, , opts]) => opts?.persist === true)).toBe(true);
  });

  test('a mount without persist passes none, so it keeps no copy', () => {
    loadingWithRows();
    renderHook(() => useMatchupPreview(7));
    expect(useLeague.mock.calls[0][1]?.persist).toBeUndefined();
    expect(useWeekMatchups.mock.calls.every(([, , opts]) => opts?.persist === undefined)).toBe(true);
  });

  test('a persisted read with rows on screen is ready while its request is out', () => {
    loadingWithRows();
    const model = renderHook(() => useMatchupPreview(1, { persist: true })).result.current;
    expect(model.status).toBe('ready');
    expect(model.viewer).toMatchObject({ name: expect.any(String) });
  });

  test('without persist the same rows read as loading while the request is out, as before', () => {
    loadingWithRows();
    const model = renderHook(() => useMatchupPreview(1)).result.current;
    expect(model.status).toBe('loading');
  });
});

describe('useMatchupPreview fromDevice (ADR 0074)', () => {
  const copies = ({ leagueCopy, listCopy }) => {
    useLeague.mockReturnValue({
      teams: [], viewerTeamId: 3, league: { current_season: 2026, current_week: 3 }, fromDevice: leagueCopy,
    });
    useWeekMatchups.mockImplementation(() => ({
      matchups: [row(3)], loading: false, error: null, refetch: jest.fn(), fromDevice: listCopy,
    }));
  };
  const fromDeviceOf = () => renderHook(() => useMatchupPreview(1, { persist: true })).result.current.fromDevice;

  test('is true when only the League row is a device copy', () => {
    copies({ leagueCopy: true, listCopy: false });
    expect(fromDeviceOf()).toBe(true);
  });

  test('is true when only the week list is a device copy', () => {
    copies({ leagueCopy: false, listCopy: true });
    expect(fromDeviceOf()).toBe(true);
  });

  test('is false when neither is a device copy', () => {
    copies({ leagueCopy: false, listCopy: false });
    expect(fromDeviceOf()).toBe(false);
  });
});
