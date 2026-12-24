import { useWeekMatchups } from './useWeekMatchups';
import { unsettledMatchupLabels } from './allWeekSettled';

/**
 * The Advance week control's gate for `week` (#3268), shared by the commissioner strip and the console. When
 * `applies`, it reads the week's Matchups and returns either why the control is disabled (`disabledReason`) or the
 * games not final (`notFinal`), which Advance forces past. A failed read is its own reason with a `retry`; a read in
 * flight disables the control until it lands. A week whose first kickoff is still to come (#3625) disables it with
 * the server's sentence and no games-not-final list, so no confirm opens that the server would refuse. A week with a
 * game still to kick off (#3624) does the same with its own sentence. The server still gates an unforced advance either way.
 */
export function useAdvanceGate(leagueId, week, applies) {
  const weekMatchups = useWeekMatchups(applies ? leagueId : null, week);
  const checkFailed = applies && !weekMatchups.loading && !!weekMatchups.error && weekMatchups.matchups.length === 0;
  const landed = applies && !checkFailed && !weekMatchups.loading;
  const notKicked = landed && weekKickoffAhead(weekMatchups.matchups, 'weekFirstKickoffAt');
  const labels = landed && !notKicked ? unsettledMatchupLabels(weekMatchups.matchups, week) : [];
  const stillToKickOff = labels.length > 0 && weekKickoffAhead(weekMatchups.matchups, 'weekLastKickoffAt');
  let disabledReason = null;
  if (applies && checkFailed) disabledReason = `Couldn't check Week ${week} games`;
  else if (applies && weekMatchups.loading) disabledReason = `Checking Week ${week} games`;
  else if (notKicked) disabledReason = `Week ${week} has not kicked off yet. Advance it after its games are played.`;
  else if (stillToKickOff) disabledReason = `Week ${week} still has games to kick off. Advance it after its games are played.`;
  const notFinal = stillToKickOff ? [] : labels;
  return { disabledReason, notFinal, retry: checkFailed ? weekMatchups.refetch : undefined };
}

// Every open row of the week carries the same kickoff, and a final row carries none (#3625, #3624), so the first one read is the week's.
function weekKickoffAhead(matchups, field) {
  const kickoff = matchups.find((m) => m[field])?.[field];
  return !!kickoff && Date.parse(kickoff) > Date.now();
}
