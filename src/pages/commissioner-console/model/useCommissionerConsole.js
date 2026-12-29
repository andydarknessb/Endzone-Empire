import { useEffect } from 'react';
import { useLeague } from '../../../hooks/useLeague';
import {
  commissionerFacts,
  isPickemOnly,
  isLeagueCreator,
  deriveLeaguePhase,
  isSeasonLive,
  LEAGUE_PHASE,
  LEAGUE_PHASE_META,
} from '../../../shared/lib';
import { applyTeamProfileUpdate, subscribeToTeamProfileUpdates } from '../../../lib/teamProfileEvents';
import { useAdvanceGate } from '../../../entities/matchup';

/**
 * Data model for the `commissioner-console` page slice (ADR 0034, #1107). It
 * reads the shared league cache (useLeague / ADR 0004) - the same entry the
 * League Dashboard warmed, so the hop from there costs no request - and
 * derives what the page's header and facts strip need. `facts` is the one
 * function (`shared/lib` `commissionerFacts`) both this console and the
 * dashboard's commissioner strip read, so the two surfaces cannot state the
 * league's settled facts differently.
 *
 * `isCommissioner` and `isOwner` mirror the pair `useCommissionerPanel`
 * already derives, by the same two fields (`league.is_commissioner`, Team
 * identity via `isLeagueCreator`), so the two commissioner gates in the
 * island do not drift. `showAdvance` mirrors the panel's own gate for the
 * advance-week control: a pick'em-only league advances on the NFL calendar,
 * and a league with no current week has no week to advance from.
 *
 * `showJoinQueue` (#1109) is the same three-clause gate `useCommissionerPanel`
 * states for the League Dashboard strip's copy of this queue
 * (`is_commissioner && is_public && join_approval`): it decides whether the
 * page mounts the `join-requests` widget at all, above the tools column, and
 * it is computed - like the redirect just above it - before this page has
 * confirmed anything about the viewer, which is why `is_commissioner` is
 * still one of its three clauses rather than two. The widget's own model
 * re-derives the identical three-clause expression for its read (see
 * `useJoinRequests`'s docblock, which is also where the narrower, two-clause
 * gate CommissionerTools' GeneralSettingsPanel checks - correctly, given
 * where IT is composed - is explained).
 *
 * The phase chip label is the same derivation `LeagueDashboardPage` uses:
 * "Week N · <phase label>" while the season is being played, the bare phase
 * label otherwise, from the client League-phase helper and never a stored
 * status field.
 *
 * Live Team identity (#1172): while the console is mounted it owns its own
 * League-scoped subscription to Team-profile updates, patching a rename or
 * re-avatar into the shared league membership with no request, the same way
 * `LeagueDashboardPage` does for its own mount
 * (`src/pages/league-dashboard/LeagueDashboardPage.jsx`). That page's
 * subscription only covers the dashboard being on screen; once the viewer is
 * on this console instead, the dashboard's effect is unmounted and its cache
 * writes stop, so the console has to keep the row current itself rather than
 * ride the dashboard's leftover freshness. `CommissionerTools` composes off
 * this hook's `teams` as-is and renders the raw `name` column (the
 * removable-Teams row, the `Remove <name>` control's accessible name), so -
 * exactly as the dashboard's own comment explains for its widgets - BOTH the
 * raw `name` key and the canonical `teamName` key are patched, not just the
 * one CommissionerTools happens to read today. The two-call shape (default
 * key map, then `name: 'teamName'`) duplicates the dashboard's effect on
 * purpose rather than sharing a helper: settled on #1172 rather than
 * extracting one in the same change that landed the dashboard's own guard.
 *
 * The league row paints from the device on a refresh (`persist`, ADR 0074,
 * #3665). `fromDevice` is passed on: while it holds, the page shows the header
 * alone. The Advance gate, the join requests and the tools wait for the answer,
 * and so does the redirect, because a device copy never sends a viewer away.
 */
export function useCommissionerConsole(leagueId) {
  const {
    league, teams, viewerTeamId, loading, error, refetch, updateTeams, fromDevice,
  } = useLeague(leagueId, { persist: true });

  useEffect(
    () =>
      subscribeToTeamProfileUpdates((update) => {
        if (Number(update.leagueId) !== Number(leagueId)) return;
        updateTeams((prev) =>
          prev.map((team) => {
            const withRawName = applyTeamProfileUpdate(team, update, {
              id: 'teamId',
              avatarUrl: 'avatar_url',
              avatarStaticUrl: 'avatar_static_url',
            });
            return applyTeamProfileUpdate(withRawName, update, {
              id: 'teamId',
              name: 'teamName',
              avatarUrl: 'avatar_url',
              avatarStaticUrl: 'avatar_static_url',
            });
          })
        );
      }),
    [leagueId, updateTeams]
  );

  const pickemOnly = isPickemOnly(league);
  const currentWeek = league?.current_week ?? null;
  const phase = league ? deriveLeaguePhase(league) : null;
  const phaseLabel = phase ? LEAGUE_PHASE_META[phase]?.label ?? '' : '';
  const seasonLive = league ? isSeasonLive(league) : false;
  const phaseChipLabel = seasonLive && currentWeek != null ? `Week ${currentWeek} · ${phaseLabel}` : phaseLabel;
  const showAdvance = !pickemOnly && currentWeek != null;
  // The Advance control's gate (#3268): the same week read and reasons the commissioner strip states.
  // The week's Matchups are read once the league row is the server's answer (ADR 0074): a device copy starts no read.
  const advance = useAdvanceGate(leagueId, currentWeek, showAdvance && seasonLive && !fromDevice);
  // Before the draft completes the server refuses the advance (settleWeek), so the control says why (#3297).
  const draftUnfinished = phase === LEAGUE_PHASE.PRE_DRAFT || phase === LEAGUE_PHASE.DRAFTING;
  const advanceDisabledReason =
    showAdvance && draftUnfinished ? 'Opens when the draft is complete' : advance.disabledReason;

  return {
    league,
    teams,
    viewerTeamId,
    loading,
    error,
    refetch,
    fromDevice,
    isCommissioner: !!league?.is_commissioner,
    isOwner: isLeagueCreator(league, viewerTeamId),
    pickemOnly,
    currentWeek,
    showAdvance,
    advanceDisabledReason,
    advanceNotFinal: advance.notFinal,
    advanceRetry: advance.retry,
    showJoinQueue: !!league?.is_commissioner && !!league?.is_public && !!league?.join_approval,
    seasonLive,
    phaseChipLabel,
    // The creator plus every co-commissioner grant, the same count
    // `useCommissionerPanel` states in its tail badge.
    commissionerCount: (Array.isArray(league?.co_commissioners) ? league.co_commissioners.length : 0) + 1,
    facts: commissionerFacts(league, teams),
  };
}

export default useCommissionerConsole;
