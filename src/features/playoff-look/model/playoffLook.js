import { roundName } from '../../../shared/lib';

const FALLBACK = { title: 'Playoffs', stakes: null, final: false };
const STAKES = { Final: 'For the champion Trophy', Semifinals: 'Winners reach the Final' };
const CAP_CLASS = { board: 'po-cap po-board', rule: 'po-cap po-cap-2' };
// a and b alternate so a second rise restarts the CSS knock without remounting the scoreboard.
const KNOCK_CLASS = { a: ' po-knock-a', b: ' po-knock-b', still: ' po-cap-still' };

/**
 * The round a playoff week names, from the League row. Falls back to
 * { title: 'Playoffs', stakes: null, final: false } when the week is outside the
 * bracket or the League settings do not describe one.
 */
export function playoffRound(week, league) {
  const round = Number(week) - Number(league?.regular_season_weeks);
  const teams = Number(league?.playoff_teams);
  const count = teams >= 2 ? Math.ceil(Math.log2(teams)) : 0;
  if (!Number.isInteger(round) || round < 1 || round > count) return FALLBACK;
  const title = roundName(round, count);
  return { title, stakes: STAKES[title] ?? 'Winners advance', final: title === 'Final' };
}

/** The first non-consolation playoff Matchup in a list that may hold nulls, or null. */
export function playoffMatchup(matchups) {
  return matchups?.find((m) => m?.isPlayoff && !m.isConsolation) ?? null;
}

/** The viewer's side's score in a non-consolation playoff Matchup, as a finite number, else null. */
export function viewerPlayoffScore(matchup, viewerTeamId) {
  if (!matchup?.isPlayoff || matchup.isConsolation || viewerTeamId == null) return null;
  const side = [matchup.home, matchup.away].find((s) => s?.teamId === viewerTeamId);
  // An empty string is a missing score (the Matchup entity reads it the same way), never a zero.
  if (side?.score == null || side.score === '') return null;
  const score = Number(side.score);
  return Number.isFinite(score) ? score : null;
}

/** The page root's props: the plain root when the look is off, else the look class and its two data attributes. */
export function lookRootProps(look) {
  if (!look) return { className: 'ps-root' };
  return {
    className: 'ps-root po-look',
    'data-po-final': look.round.final ? '' : undefined,
    'data-po-snow': look.snowOn ? undefined : 'off',
  };
}

/**
 * The drift class for a frame: undefined when the look is off. kind is 'board',
 * 'frame' or 'rule'. Only the board takes the knock the hook sets for its current
 * rise (a, b, or still once it has played); a count alone never knocks.
 */
export function capClass(look, kind = 'frame') {
  if (!look) return undefined;
  const base = CAP_CLASS[kind] ?? 'po-cap';
  return kind === 'board' ? base + (KNOCK_CLASS[look.knock] ?? '') : base;
}
