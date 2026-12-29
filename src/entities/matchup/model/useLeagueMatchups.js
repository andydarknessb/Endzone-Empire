import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import apiClient from '../../../api/apiClient';
import { useResource } from '../../../hooks/useResource';
import { subscribeToScoreFeed } from '../../../shared/lib';
import { subscribeToTeamProfileUpdates } from '../../../lib/teamProfileEvents';
import { readHttpFailure } from '../../../lib/httpFailure';
import { matchupFromListRow, applyScoreEvent, applyIdentityPatch } from './matchupModel';
import { playsFromScoreEvent } from './play';
import { useLiveGameStates } from './useLiveGameStates';

/**
 * A league's Matchups as read models (ADR 0029: the thin hook on the entity's
 * index that composes a fetch with the live feeds over the pure module).
 *
 * It composes the score and identity sources onto the one model, and exposes
 * the league's real NFL game-state feed alongside it:
 *   - a fetch of the Matchup list, mapped through `matchupFromListRow`: a plain
 *     fetch by default (NOT the resource cache: this is the only mount of this
 *     URL on the page, so ADR 0004's admission rule is not met), or through the
 *     resource cache under `persist` (ADR 0074, see below);
 *   - the live score feed (shared/lib), applied through `applyScoreEvent`, with
 *     a full refetch on the feed's `resync`; and
 *   - the Team identity feed (teamProfileEvents), applied through
 *     `applyIdentityPatch`, scoped to this league.
 *
 * The score event, its `plays` run through the entity's Play model
 * (`playsFromScoreEvent`, #1137), is handed to an optional `onScores`
 * callback so a reader can keep its own concern - Game Center's league-wide
 * play ticker filters by the week on screen - without a second socket. The
 * callback is read through a ref so passing a fresh one never re-subscribes
 * the feed.
 *
 * `persist` (ADR 0074) reads the list through the resource cache so the last
 * visit's list paints while its request is out; live patches still land in
 * component state, and the next read replaces the copy. Without it the list is a
 * plain fetch with no device copy, as before.
 *
 * @param {number|string} leagueId
 * @param {{ onScores?: (event: object) => void, persist?: boolean }} [options]
 * @returns {{ matchups: object[], loading: boolean, error: string|null, refetch: () => void, hasData: boolean, answered: boolean }}
 *   `answered` is true once a list read has succeeded in this mount. Rows painted before it (a device copy, a stored
 *   entry) are older than that answer (ADR 0074, #3693).
 */
export function useLeagueMatchups(leagueId, { onScores, persist } = {}) {
  const [matchups, setMatchups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const onScoresRef = useRef(onScores);
  onScoresRef.current = onScores;

  const cached = useResource(
    persist && leagueId != null ? ['league-matchups-list', leagueId] : null,
    () => apiClient.get(`/api/league/${leagueId}/matchups`).then((res) => res.data),
    { persist }
  );
  // The rows the store holds (a copy, then the answer) become the rows on screen. Adjusted during render, so the
  // first commit already shows the copy; a live patch stays in `matchups` until the next read lands.
  const [adopted, setAdopted] = useState(undefined);
  if (persist && cached.data !== adopted) {
    setAdopted(cached.data);
    setMatchups(Array.isArray(cached.data) ? cached.data.map(matchupFromListRow) : []);
  }
  // The first list read that succeeds in this mount, held as the league it was for, so a new league starts unanswered.
  // A copy, a stored entry or a failed read is not an answer (ADR 0074, #3693).
  const [answeredFor, setAnsweredFor] = useState(null);
  useEffect(() => {
    if (persist && leagueId != null && !cached.loading && !cached.error) setAnsweredFor(leagueId);
  }, [persist, leagueId, cached.loading, cached.error]);

  const gameIds = useMemo(
    () => Array.from(new Set(matchups.flatMap((matchup) => matchup.nflGameIds || []))),
    [matchups]
  );
  const liveGames = useLiveGameStates(`league-${leagueId}`, gameIds);

  // `silent` separates the first load from a background refresh. The first load
  // drives `loading`, which Game Center renders as a full-page skeleton; a
  // resync (a reconnect refetch) must NOT, or every reconnect would blank the
  // live scoreboard until the fetch resolves. A silent refresh replaces the
  // models in place and leaves the rendered scoreboard on screen.
  // Each load supersedes the one before it (the useResource guard): a slower,
  // older answer must not replace the list a later load already showed.
  const requestSeq = useRef(0);
  const loadMatchups = useCallback(async ({ silent = false } = {}) => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const current = () => requestSeq.current === seq;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const res = await apiClient.get(`/api/league/${leagueId}/matchups`);
      const rows = Array.isArray(res.data) ? res.data : [];
      if (current()) {
        setMatchups(rows.map(matchupFromListRow));
        setLoaded(true);
      }
    } catch (err) {
      if (current()) setError(readHttpFailure(err).message || err.message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [leagueId]);

  useEffect(() => {
    if (!persist) loadMatchups();
  }, [loadMatchups, persist]);

  // A reconnect re-reads the list silently: under persist the store's read does it, and the rows on screen stay up.
  const resyncRef = useRef(null);
  resyncRef.current = persist ? () => cached.refetch() : () => loadMatchups({ silent: true });

  useEffect(() => {
    const unsubscribe = subscribeToScoreFeed(leagueId, {
      onScores: (event) => {
        const scored = (event && event.scored) || [];
        if (scored.length) {
          setMatchups((prev) => prev.map((model) => {
            const entry = scored.find((s) => s.matchupId === model.id);
            return entry ? applyScoreEvent(model, entry) : model;
          }));
        }
        onScoresRef.current?.({ ...event, plays: playsFromScoreEvent(event) });
      },
      // A reconnect refetches to recover the deltas missed while offline, but
      // silently: the scoreboard already on screen stays up (F1).
      resync: () => resyncRef.current(),
    });
    return unsubscribe;
  }, [leagueId]);

  useEffect(() => subscribeToTeamProfileUpdates((update) => {
    if (Number(update.leagueId) !== Number(leagueId)) return;
    setMatchups((prev) => prev.map((model) => applyIdentityPatch(model, update)));
  }), [leagueId]);

  const answered = persist ? answeredFor != null && answeredFor === leagueId : loaded;
  return persist
    ? {
      matchups, liveGames, loading: cached.loading, error: cached.error, refetch: cached.refetch, hasData: cached.data != null, answered,
    }
    : {
      matchups, liveGames, loading, error, refetch: loadMatchups, hasData: loaded, answered,
    };
}

export default useLeagueMatchups;
