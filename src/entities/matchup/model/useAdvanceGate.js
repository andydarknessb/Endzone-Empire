import { useWeekMatchups } from './useWeekMatchups';
import { unsettledMatchupLabels } from './allWeekSettled';

/**
 * The Advance week control's gate for `week` (#3268), shared by the commissioner strip and the console. When
 * `applies`, it reads the week's Matchups and returns either why the control is disabled (`disabledReason`) or the
 * games not final (`notFinal`), which Advance forces past. A failed read is its own reason with a `retry`; a read in
 * flight disables the control until it lands. The server still gates an unforced advance either way.
 */
export function useAdvanceGate(leagueId, week, applies) {
  const weekMatchups = useWeekMatchups(applies ? leagueId : null, week);
  const checkFailed = applies && !weekMatchups.loading && !!weekMatchups.error && weekMatchups.matchups.length === 0;
  let disabledReason = null;
  if (applies && checkFailed) disabledReason = `Couldn't check Week ${week} games`;
  else if (applies && weekMatchups.loading) disabledReason = `Checking Week ${week} games`;
  const notFinal = applies && !checkFailed && !weekMatchups.loading
    ? unsettledMatchupLabels(weekMatchups.matchups, week)
    : [];
  return { disabledReason, notFinal, retry: checkFailed ? weekMatchups.refetch : undefined };
}
