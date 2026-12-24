import {
  capClass, lookRootProps, playoffMatchup, playoffRound, viewerPlayoffScore,
} from './playoffLook';

const L4 = { regular_season_weeks: 14, playoff_teams: 4 };
const L6 = { regular_season_weeks: 14, playoff_teams: 6 };
const L2 = { regular_season_weeks: 14, playoff_teams: 2 };
const FALLBACK = { title: 'Playoffs', stakes: null, final: false };

describe('playoffRound', () => {
  test('names the semifinal and the Final of a four-team bracket', () => {
    expect(playoffRound(15, L4)).toEqual({ title: 'Semifinals', stakes: 'Winners reach the Final', final: false });
    expect(playoffRound(16, L4)).toEqual({ title: 'Final', stakes: 'For the champion Trophy', final: true });
  });

  test('names an earlier round of a six-team bracket', () => {
    expect(playoffRound(15, L6)).toEqual({ title: 'Round 1', stakes: 'Winners advance', final: false });
    expect(playoffRound(16, L6).title).toBe('Semifinals');
    expect(playoffRound(17, L6)).toMatchObject({ title: 'Final', final: true });
  });

  test('a two-team bracket is all Final', () => {
    expect(playoffRound(15, L2)).toEqual({ title: 'Final', stakes: 'For the champion Trophy', final: true });
  });

  test('a string week counts as a number', () => {
    expect(playoffRound('15', L4).title).toBe('Semifinals');
  });

  test.each([
    [14, L4],
    [17, L4],
    [15, null],
    [15, undefined],
    [15, { regular_season_weeks: 14 }],
    [15, { playoff_teams: 4 }],
    ['All', L4],
    [15, { regular_season_weeks: 14, playoff_teams: 1 }],
  ])('week %s with league %j falls back to Playoffs', (week, league) => {
    expect(playoffRound(week, league)).toEqual(FALLBACK);
  });
});

describe('playoffMatchup', () => {
  test('returns the first non-consolation playoff Matchup, skipping nulls', () => {
    const matchups = [
      null,
      { id: 1, isPlayoff: false },
      { id: 2, isPlayoff: true, isConsolation: true },
      { id: 3, isPlayoff: true, isConsolation: false },
      { id: 4, isPlayoff: true, isConsolation: false },
    ];
    expect(playoffMatchup(matchups)).toBe(matchups[3]);
  });

  test('is null when there is none', () => {
    expect(playoffMatchup([{ id: 2, isPlayoff: true, isConsolation: true }])).toBeNull();
    expect(playoffMatchup([])).toBeNull();
    expect(playoffMatchup(undefined)).toBeNull();
    expect(playoffMatchup(null)).toBeNull();
  });
});

describe('viewerPlayoffScore', () => {
  const M = {
    id: 9,
    isPlayoff: true,
    isConsolation: false,
    home: { teamId: 5, score: 61.2 },
    away: { teamId: 7, score: 58.9 },
  };

  test("reads the viewer's side", () => {
    expect(viewerPlayoffScore(M, 5)).toBe(61.2);
    expect(viewerPlayoffScore(M, 7)).toBe(58.9);
  });

  test('is null without a viewer side, a viewer, or a Matchup', () => {
    expect(viewerPlayoffScore(M, 8)).toBeNull();
    expect(viewerPlayoffScore(M, null)).toBeNull();
    expect(viewerPlayoffScore(null, 5)).toBeNull();
  });

  test('is null for a consolation or regular-season Matchup', () => {
    expect(viewerPlayoffScore({ ...M, isConsolation: true }, 5)).toBeNull();
    expect(viewerPlayoffScore({ ...M, isPlayoff: false }, 5)).toBeNull();
  });

  test('coerces a numeric string and rejects a missing or non-numeric score', () => {
    expect(viewerPlayoffScore({ ...M, home: { teamId: 5, score: '61.2' } }, 5)).toBe(61.2);
    expect(viewerPlayoffScore({ ...M, home: { teamId: 5, score: null } }, 5)).toBeNull();
    expect(viewerPlayoffScore({ ...M, home: { teamId: 5, score: 'x' } }, 5)).toBeNull();
    expect(viewerPlayoffScore({ ...M, home: { teamId: 5, score: '' } }, 5)).toBeNull();
  });
});

describe('lookRootProps', () => {
  const look = { round: { title: 'Semifinals', stakes: 'Winners reach the Final', final: false }, snowOn: true, bump: 0 };

  test('is the plain root when the look is off', () => {
    expect(lookRootProps(null)).toEqual({ className: 'ps-root' });
  });

  test('adds the look class with no data attributes for a Semifinal with snow on', () => {
    const props = lookRootProps(look);
    expect(props.className).toBe('ps-root po-look');
    expect(props['data-po-final']).toBeUndefined();
    expect(props['data-po-snow']).toBeUndefined();
  });

  test('marks a Final', () => {
    expect(lookRootProps({ ...look, round: { ...look.round, final: true } })['data-po-final']).toBe('');
  });

  test('marks snow off', () => {
    expect(lookRootProps({ ...look, snowOn: false })['data-po-snow']).toBe('off');
  });
});

describe('capClass', () => {
  const look = {
    round: { title: 'Semifinals', stakes: null, final: false }, snowOn: true, bump: 0, knock: null,
  };

  test('is undefined when the look is off', () => {
    expect(capClass(null, 'board')).toBeUndefined();
  });

  test('gives each kind its base class with no knock', () => {
    expect(capClass(look, 'board')).toBe('po-cap po-board');
    expect(capClass(look, 'frame')).toBe('po-cap');
    expect(capClass(look, 'rule')).toBe('po-cap po-cap-2');
    expect(capClass(look)).toBe('po-cap');
  });

  test('the board knocks a or b while its rise plays, then holds still', () => {
    expect(capClass({ ...look, knock: 'a' }, 'board')).toBe('po-cap po-board po-knock-a');
    expect(capClass({ ...look, knock: 'b' }, 'board')).toBe('po-cap po-board po-knock-b');
    expect(capClass({ ...look, knock: 'still' }, 'board')).toBe('po-cap po-board po-cap-still');
  });

  test('the frame and the rule ignore the knock', () => {
    expect(capClass({ ...look, knock: 'a' }, 'frame')).toBe('po-cap');
    expect(capClass({ ...look, knock: 'a' }, 'rule')).toBe('po-cap po-cap-2');
  });

  test('a count alone never knocks', () => {
    expect(capClass({ ...look, bump: 3, knock: null }, 'board')).toBe('po-cap po-board');
  });
});
