import { useEffect } from 'react';
import { useResource } from '../../../hooks/useResource';
import { patchResource } from '../../../lib/resourceCache';
import { applyTeamProfileUpdate, subscribeToTeamProfileUpdates } from '../../../lib/teamProfileEvents';
import { isFrozenPickemSeason, allTimeFromResponse } from './seasonArchiveModel';

/**
 * A League's Season archive, read through the shared resource cache (ADR 0004)
 * and kept live (ADR 0029: the thin hook on the entity's index, on the Matchup
 * entity's `useMatchup` shape). `persist` opts the read in to a device copy
 * (ADR 0074): the page passes `{ persist: true }`, so a repeat visit paints the
 * last one while the read goes out. Its other callers, if any, keep no copy.
 *
 * A live Team-profile update (a rename or new avatar published by another
 * manager's session) patches straight into the held seasons and the all-time
 * roster, matched by Team id, through `patchResource`, so the page never
 * re-fetches for it and a device copy follows it. Per season this is guarded by
 * `isFrozenPickemSeason`: a declared pick'em result is frozen archive text and
 * is never patched, while every other season (a fantasy one, or a legacy
 * undeclared pick'em one) keeps patching through, as it always has. The all-time
 * roster is never frozen this way: it is current Team identity by definition
 * (CONTEXT.md "Team identity"), so every row patches.
 *
 * Returns:
 *   status   'loading' | 'error' | 'ready'. 'loading' only while the read is out
 *            with nothing to show: a device copy on screen is something to show.
 *   seasons  the archived seasons, newest first, exactly as the wire sends
 *            them (a caller reads one through the entity's `seasonView`).
 *   allTime  the League's all-time Team roster (entity's `allTimeRowFromRow`
 *            shape), in the order the server sends it.
 *   error    the read's failure message, or null.
 *   refetch  re-runs the read.
 */
const historyKey = (leagueId) => ['league-history', leagueId];

function patchSeason(season, update) {
  if (isFrozenPickemSeason(season)) return season;
  return {
    ...season,
    champions: Array.isArray(season.champions)
      ? season.champions.map((champion) => applyTeamProfileUpdate(champion, update))
      : season.champions,
    standings: Array.isArray(season.standings)
      ? season.standings.map((team) => applyTeamProfileUpdate(team, update))
      : season.standings,
    draftGrades: Array.isArray(season.draftGrades)
      ? season.draftGrades.map((team) => applyTeamProfileUpdate(team, update))
      : season.draftGrades,
  };
}

export function useLeagueHistory(leagueId, { persist } = {}) {
  // The store holds the response body, { seasons, allTime }.
  const { data, loading, error, refetch } = useResource(
    historyKey(leagueId),
    `/api/league/${leagueId}/history`,
    { persist }
  );

  useEffect(
    () =>
      subscribeToTeamProfileUpdates((update) => {
        if (Number(update.leagueId) !== Number(leagueId)) return;
        // Absolute (it sets a name), so a patch queued behind a read in flight lands the same once.
        patchResource(
          historyKey(leagueId),
          (body) => ({
            ...body,
            seasons: Array.isArray(body.seasons)
              ? body.seasons.map((season) => patchSeason(season, update))
              : body.seasons,
            allTime: Array.isArray(body.allTime)
              ? body.allTime.map((row) => applyTeamProfileUpdate(row, update))
              : body.allTime,
          }),
          { queue: true }
        );
      }),
    [leagueId]
  );

  const seasons = Array.isArray(data?.seasons) ? data.seasons : [];
  const allTime = allTimeFromResponse(data);
  const status = loading && data == null ? 'loading' : error ? 'error' : 'ready';
  return { status, seasons, allTime, error, refetch };
}

export default useLeagueHistory;
