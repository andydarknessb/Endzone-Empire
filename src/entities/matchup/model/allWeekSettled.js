import { matchupPhase } from './matchupBoard';

/**
 * True when `week` has at least one Matchup and every one of them is settled: `final` true, or a status
 * of 'played' or 'final'. The server marks a finished game 'played' until the commissioner advances
 * (only advancing writes 'final'), so 'played' is the state in which Advance week must open. The control
 * reads this: a week with a game still to play, or no games read yet, is not ready to advance.
 *
 * @param {Array<{ week: number|string|null, final?: boolean, status?: string|null }>} matchups
 * @param {number|string} week
 */
export function allWeekSettled(matchups, week) {
  const mine = thisWeek(matchups, week);
  return mine.length > 0 && mine.every(isSettled);
}

/**
 * The labels ("Eagles vs Giants") of the week's Matchups that are not settled, for the
 * Advance control to name before a Commissioner forces the week (#3268). A side with no name reads as Team.
 */
export function unsettledMatchupLabels(matchups, week) {
  return thisWeek(matchups, week)
    .filter((m) => !isSettled(m))
    .map((m) => `${m.home?.name ?? 'Team'} vs ${m.away?.name ?? 'Team'}`);
}

function thisWeek(matchups, week) {
  return (Array.isArray(matchups) ? matchups : []).filter((m) => Number(m.week) === Number(week));
}

function isSettled(m) {
  return m.final === true || matchupPhase(m.status).settled;
}
