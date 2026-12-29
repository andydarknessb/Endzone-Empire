import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readHttpFailure } from '../../../lib/httpFailure';
import { deviceCopyOf, load, patchResource, read, serializeKey, setResource, subscribe } from '../../../lib/resourceCache';
import { deltasFor } from '../../../shared/lib';
import {
  applyLiveDeltas,
  applySlotMoves,
  fetchLineupBody,
  holdPendingMoves,
  lineupKey,
  toLineupView,
  withPendingMoves,
} from './lineupResource';

// The view a key starts from: its device copy when a mount that asks for `persist` has one (ADR 0074), else no body.
function firstViewOf(leagueId, week, persist) {
  const copy = persist && leagueId != null ? deviceCopyOf(lineupKey(leagueId, week)) : undefined;
  return { body: copy?.data ?? null, error: null, loading: true, fromDevice: copy?.data != null };
}

/**
 * The Lineup for one League and week, as one writable resource (#3185). It reads through the shared cache
 * (ADR 0004), so every mount of that League and week sees one copy: a move, a rollback and a live delta all
 * write that copy, and every mounted reader updates with it.
 *
 * What the Lineup page sees: no body until a fresh read of this key lands, except on a refresh with `persist`
 * (ADR 0074). Then the key's device copy is the body, flagged `fromDevice`, while the read is out, and `applyMoves`
 * returns null until the read lands: nothing is written from a copy. A failed read leaves no body, only its error,
 * and the copy stays on the device unless the server refused the key. A silent `refetch` keeps the body on screen;
 * a key change drops the previous body during render.
 *
 * `applyMoves(moves, { owned, on })` is the optimistic patch and the rollback (`owned` = the moves the failed
 * run wrote, `on` = the Lineup the move was made on). A move stays on top of any read that lands before its save
 * settles: `settlePendingMoves(token)`, with the token `applyMoves` returned, drops it (#3189).
 * `applyScoreEvent(event)` applies a `scores:updated` event's points deltas to the viewed week. The page feeds it
 * from the score subscription it already holds, so the Lineup adds no second score subscription.
 *
 * @param {{ leagueId: number|string|null, week: number|string|null, persist?: boolean }} args `persist` keeps the
 * key's response on the device for the next refresh (ADR 0074); a mount that does not pass it is unchanged.
 */
export function useLineupResource({ leagueId, week, persist = false }) {
  const serialized = leagueId == null ? null : serializeKey(lineupKey(leagueId, week));
  // The view names the key its body belongs to, so a body from another League or week never answers this one.
  const [view, setView] = useState(() => ({ key: serialized, ...firstViewOf(leagueId, week, persist) }));
  let state = view;
  if (view.key !== serialized) {
    state = { key: serialized, ...firstViewOf(leagueId, week, persist) };
    setView(state);
  }

  const keyRef = useRef(serialized);
  keyRef.current = serialized;
  const argsRef = useRef({ leagueId, week, persist });
  argsRef.current = { leagueId, week, persist };
  const bodyRef = useRef(null);
  bodyRef.current = state.body;
  // applyMoves reads this when it is called, so a move made over a device copy is refused (ADR 0074).
  const fromDeviceRef = useRef(false);
  fromDeviceRef.current = state.fromDevice;
  // Each read supersedes the one before it: a slower answer never lands over a newer one.
  const seqRef = useRef(0);

  const refetch = useCallback(({ silent = false } = {}) => {
    const requestKey = keyRef.current;
    if (requestKey == null) return Promise.resolve();
    const { leagueId: id, week: wk, persist: keep } = argsRef.current;
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    const stillCurrent = () => keyRef.current === requestKey && seqRef.current === seq;
    // A failed read's error clears on every read, silent or not, as the page's own read always cleared it (#3185).
    setView((s) => (s.key === requestKey ? { ...s, loading: silent ? s.loading : true, error: null } : s));
    return load(lineupKey(id, wk), () => fetchLineupBody(id, wk), { persist: keep }).then(
      (body) => {
        // One copy per League and week: a landed read is written through, so every mounted reader takes it, and a read
        // that lands over a pending move keeps the move (#3189).
        if (stillCurrent()) setResource(lineupKey(id, wk), withPendingMoves(id, body));
      },
      (err) => {
        if (stillCurrent()) {
          // A copy is on screen only while its request is out: a failure leaves the page where a failed first load leaves it.
          setView((s) => ({
            key: requestKey,
            body: s.key === requestKey && !s.fromDevice ? s.body : null,
            error: readHttpFailure(err).message || err.message,
            loading: false,
            fromDevice: false,
          }));
        }
      }
    );
  }, []);

  useEffect(() => {
    if (serialized == null) return undefined;
    refetch();
    return undefined;
  }, [serialized, refetch]);

  useEffect(() => {
    if (serialized == null) return undefined;
    return subscribe(serialized, (event) => {
      if (event.type === 'set') {
        seqRef.current += 1;
        setView({ key: serialized, body: event.data, error: null, loading: false, fromDevice: false });
        return;
      }
      // An invalidation: the body on screen stays until the reload lands.
      refetch({ silent: true });
    });
  }, [serialized, refetch]);

  // A move returns its pending token for settlePendingMoves once its save lands or is refused;
  // a rollback (`owned`) holds nothing.
  const applyMoves = useCallback((slotMoves, { owned, on } = {}) => {
    // Nothing is written from a device copy: the move waits for the read that lands over it (ADR 0074).
    if (serialized == null || fromDeviceRef.current) return null;
    const { leagueId: id, week: wk } = argsRef.current;
    const key = lineupKey(id, wk);
    const current = read(key)?.data ?? bodyRef.current;
    const next = applySlotMoves(current, slotMoves, { owned, on });
    if (next !== current) setResource(key, next);
    return owned ? null : holdPendingMoves(id, slotMoves, on);
  }, [serialized]);

  const applyScoreEvent = useCallback((event) => {
    if (serialized == null) return;
    const deltas = deltasFor(event, read(serialized)?.data?.week);
    if (deltas.size === 0) return;
    patchResource(serialized, (body) => applyLiveDeltas(body, deltas));
  }, [serialized]);

  const lineup = useMemo(() => (state.body ? toLineupView(state.body) : null), [state.body]);

  return {
    lineup, body: state.body, loading: state.loading, error: state.error, refetch, applyMoves, applyScoreEvent, fromDevice: state.fromDevice,
  };
}

export default useLineupResource;
