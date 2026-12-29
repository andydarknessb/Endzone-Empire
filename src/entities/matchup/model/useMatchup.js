import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import apiClient from '../../../api/apiClient';
import { subscribeToScoreFeed } from '../../../shared/lib';
import { subscribeToTeamProfileUpdates } from '../../../lib/teamProfileEvents';
import { readHttpFailure } from '../../../lib/httpFailure';
import {
  matchupFromDetailBody, applyScoreEvent, applyIdentityPatch,
} from './matchupModel';
import { playsFromScoreEvent, deltasFor } from './play';
import { useLiveGameStates } from './useLiveGameStates';
import { useResource } from '../../../hooks/useResource';

/**
 * Applies the score event's per-play point deltas to a side's starters,
 * returning a new lineup only when a delta actually lands (so an unaffected side
 * keeps its identity and never re-renders). This is the optimistic per-starter
 * bump that tracks the live score without a full refetch; a resync (reconnect)
 * re-seeds the lineups from the authoritative body and drops these deltas.
 */
function applyStarterDeltas(lineup, deltaById) {
  if (!lineup || !lineup.starters) return lineup;
  let touched = false;
  const starters = lineup.starters.map((s) => {
    const d = deltaById.get(s.id);
    if (!d) return s;
    touched = true;
    return { ...s, points: Math.round(((Number(s.points) || 0) + d) * 100) / 100 };
  });
  return touched ? { ...lineup, starters } : lineup;
}

/**
 * A single Matchup as a read model (ADR 0029: the thin hook on the entity's
 * index, the sibling of `useLeagueMatchups`). It composes the same three
 * sources onto the one model, for ONE matchup instead of a league's list:
 *   - a plain fetch of the Matchup DETAIL body
 *     (`GET /api/league/:id/matchups/:matchupId`), mapped through
 *     `matchupFromDetailBody`. It is never the list read: a Matchup Detail
 *     surface reads exactly its own matchup, never the whole week (AC: no list
 *     fetch);
 *   - the live score feed (shared/lib), applied through `applyScoreEvent`, with
 *     a full refetch on the feed's `resync` (a reconnect drift-recovery); and
 *   - the Team identity feed (teamProfileEvents), applied through
 *     `applyIdentityPatch`, scoped to this league.
 *
 * The score event, its `plays` run through the entity's Play model
 * (`playsFromScoreEvent`, #1137), is handed to an optional `onScores`
 * callback so a reader can keep its own play-driven concerns - Matchup
 * Detail's cutscenes, toasts, ticker, retro field and its optimistic
 * per-starter point bumps - without a second socket. The callback is read
 * through a ref so passing a fresh one never re-subscribes the feed.
 *
 * The raw detail body is returned alongside the model as `detail`: it carries
 * what the model deliberately does not (the two lineups' benches, the viewer's
 * own Team id, the viewer what-if, the matchup's `is_playoff` flag, and the
 * `nflGameIds` the live-game strip mounts from, #884), which a
 * box-score surface still needs. The model is the one spelling of the scoreboard
 * (totals, status, `final`, Expected final, Players remaining); `detail` is the
 * lineup payload beneath it.
 *
 * The two lineups' STARTERS are returned UNPAIRED, as `homeStarters` and
 * `awayStarters` (#1210: pairing starters by slot is a Roster/Lineup fact,
 * ADR 0029, and moved up to `pages/matchup/model/useMatchupPage.js`, which
 * pairs them with `entities/roster`'s `pairStartersBySlot` and the league's
 * `slotOrder` it already reads off the league row). This hook still accepts
 * `slotOrder` and hands it straight back unmodified, so a reader has both
 * halves of the pair in one place without re-deriving the order itself; the
 * hook itself pairs nothing, so no entity here imports another entity. The
 * optimistic per-starter point bumps still live here, applied to the lineup
 * state on each score event, so `homeStarters`/`awayStarters` track the live
 * score without a refetch; the score event, its `plays` run through
 * the entity's Play model, is still handed to an optional `onScores` callback
 * so a reader can keep its own play-driven concerns - cutscenes, toasts,
 * ticker, the retro field - without a second socket. The callback is read
 * through a ref so passing a fresh one never re-subscribes the feed.
 *
 * @param {number|string} leagueId
 * @param {number|string} matchupId
 * `persist` (ADR 0074) reads the detail through the resource cache under ['matchup-detail', leagueId, matchupId], the
 * request unchanged: the response is kept on the device, a later visit paints it while the request is out, and
 * `fromDevice` says so. A caller that does not pass it is unchanged and keeps no copy.
 *
 * @param {{ onScores?: (event: object) => void, slotOrder?: string[], persist?: boolean }} [options]
 * @returns {{ matchup: object|null, detail: object|null, homeStarters: object[]|undefined, awayStarters: object[]|undefined, slotOrder: string[]|undefined, loading: boolean, error: string|null, fromDevice: boolean, answered: boolean, refetch: () => void }}
 */
export function useMatchup(leagueId, matchupId, { onScores, slotOrder, persist = false } = {}) {
  const [matchup, setMatchup] = useState(null);
  const [detail, setDetail] = useState(null);
  // The two lineups (starters/bench per side) as the hook's own live state,
  // seeded from each fetch of the detail body and bumped optimistically on the
  // score feed's plays. Their starters are returned unpaired (#1210); a reader
  // pairs them with the league's slot order.
  const [home, setHome] = useState(null);
  const [away, setAway] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const onScoresRef = useRef(onScores);
  onScoresRef.current = onScores;
  // The week on screen, from the last fetched detail body's matchup.
  const weekRef = useRef(null);

  // ADR 0074: a persisted read is the resource cache's, the request unchanged. Its body seeds the lines below during render,
  // so the first commit already shows a device copy; a new body (the answer, a reconnect, a copy the failure took away)
  // resets them, and the live events move them after.
  const resource = useResource(
    persist ? ['matchup-detail', leagueId, matchupId] : null,
    `/api/league/${leagueId}/matchups/${matchupId}`,
    { persist },
  );
  const resourceRefetch = resource.refetch;
  const [seededBody, setSeededBody] = useState(null);
  // The first network answer of this mount: until it lands a copy or an earlier visit's entry is what is on screen (ADR 0074).
  const [answered, setAnswered] = useState(false);
  if (persist && !answered && !resource.loading && !resource.error && resource.data != null) setAnswered(true);
  if (persist && resource.data !== seededBody) {
    setSeededBody(resource.data);
    setDetail(resource.data);
    weekRef.current = resource.data?.matchup?.week ?? null;
    setMatchup(resource.data ? matchupFromDetailBody(resource.data) : null);
    setHome(resource.data?.home ?? null);
    setAway(resource.data?.away ?? null);
  }

  // `silent` separates the first load from a background refresh, exactly as the
  // league hook does: the first load drives `loading` (the page skeleton); a
  // resync (a reconnect refetch) must NOT, or every reconnect would blank the
  // live box score until the fetch resolves. A fetch also re-seeds the lineups
  // from the authoritative body, dropping any optimistic per-starter deltas in
  // favour of the real totals.
  // Each load supersedes the one before it (the useResource guard): a slower,
  // older detail body must not replace the box score a later load already set.
  const requestSeq = useRef(0);
  const loadMatchup = useCallback(async ({ silent = false } = {}) => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const current = () => requestSeq.current === seq;
    try {
      if (!silent) setLoading(true);
      setError(null);
      const res = await apiClient.get(`/api/league/${leagueId}/matchups/${matchupId}`);
      if (current()) {
        setDetail(res.data);
        weekRef.current = res.data?.matchup?.week ?? null;
        setMatchup(matchupFromDetailBody(res.data));
        setHome(res.data?.home ?? null);
        setAway(res.data?.away ?? null);
      }
    } catch (err) {
      if (current()) setError(readHttpFailure(err).message || err.message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [leagueId, matchupId]);

  useEffect(() => {
    if (!persist) loadMatchup();
  }, [persist, loadMatchup]);

  useEffect(() => {
    const unsubscribe = subscribeToScoreFeed(leagueId, {
      onScores: (event) => {
        const scored = (event && event.scored) || [];
        if (scored.length) {
          setMatchup((prev) => {
            if (!prev) return prev;
            const entry = scored.find((s) => s.matchupId === prev.id);
            return entry ? applyScoreEvent(prev, entry) : prev;
          });
        }
        // Optimistically bump the scoring players' displayed points by the
        // reported delta so the paired rows track the live score without a
        // refetch. Kept on the lineup state here (not the reader) so the rows the
        // hook exposes already carry the bump. The plays are read through the
        // entity's Play model (#1137) so a wire quirk (isTouchdown sent as
        // something other than a real boolean, say) never reaches the delta
        // math or the callback below.
        // The week guard (#1672): `deltasFor` is empty unless the event is
        // stamped for the week on screen, so a settled week never moves while a
        // later week's games are live.
        const plays = playsFromScoreEvent(event);
        const deltaById = deltasFor(event, weekRef.current);
        if (deltaById.size) {
          setHome((prev) => applyStarterDeltas(prev, deltaById));
          setAway((prev) => applyStarterDeltas(prev, deltaById));
        }
        // The same guard gates the callback (#1683): a week-less or other-week
        // event never reaches the page's cutscenes, toasts, ticker or retro field.
        if (event?.week == null || event.week !== weekRef.current) return;
        onScoresRef.current?.({ ...event, plays });
      },
      // A reconnect refetches to recover the deltas missed while offline, but
      // silently: the box score already on screen stays up.
      resync: () => (persist ? resourceRefetch() : loadMatchup({ silent: true })),
    });
    return unsubscribe;
  }, [leagueId, loadMatchup, persist, resourceRefetch]);

  useEffect(() => subscribeToTeamProfileUpdates((update) => {
    if (Number(update.leagueId) !== Number(leagueId)) return;
    setMatchup((prev) => (prev ? applyIdentityPatch(prev, update) : prev));
  }), [leagueId]);

  // The NFL games this Matchup spans (the detail body's `nflGameIds`) and their
  // live state, on the model as `games` (#885). One subscription for all of
  // them; the page renders a strip per row and opens nothing itself.
  const games = useLiveGameStates(matchupId, detail?.nflGameIds);
  const model = useMemo(() => (matchup ? { ...matchup, games } : matchup), [matchup, games]);

  return {
    matchup: model,
    detail,
    homeStarters: home?.starters,
    awayStarters: away?.starters,
    slotOrder,
    loading: persist ? resource.loading : loading,
    error: persist ? resource.error : error,
    fromDevice: persist && resource.fromDevice,
    answered: !persist || answered,
    refetch: persist ? resource.refetch : loadMatchup,
  };
}

export default useMatchup;
