import { useCallback, useEffect, useRef, useState } from 'react';
import apiClient from '../../../api/apiClient';
import { readHttpFailure } from '../../../lib/httpFailure';
import { deviceCopyOf, invalidate, load as loadResource } from '../../../lib/resourceCache';

/**
 * One week of Pick'em: the slate, my picks, and the picks of everyone else
 * that have already been revealed by kickoff.
 *
 * `savePicks` never throws — a rejected save comes back as
 * `{ ok: false, message, code, gameKeys }`, because the board needs to name the
 * exact games the server refused (a game that kicked off between render and
 * save, or a duplicate confidence value). A pick saves the moment it is made
 * (ADR 0067 wave 2), so a successful save patches `myPicks` in place from what
 * was sent (an entry with `pickedTeam: null` removes that game's pick) and
 * refreshes the week in the background: the board never drops to its loading
 * state under a tap, and a background result that lands while another save is
 * in flight is dropped rather than rolling that save's pick back. A successful
 * save leaves the standings cache (`entities/pickem-standings`)
 * stale, since saved picks change the standings' made/pending counts, but
 * clearing it is NOT this hook's job: sibling entities do not import each
 * other (ADR 0029), so the composer that reads both entities -
 * `pages/pickem` (#1267), via `widgets/pickem-board`'s `onSaved` callback -
 * clears it when `savePicks` resolves `{ ok: true }`.
 *
 * `persist` (ADR 0074) keeps the week's response on the device through the resource cache, and a mount that
 * opted in shows that copy while its first read is out. `fromDevice` is true while `data` is that copy: a control
 * built on the picks waits for it. Without `persist` the hook reads as it always has.
 */
export default function usePickemWeek(leagueId, week, { enabled = true, persist = false } = {}) {
  const [seed] = useState(() => weekCopy(persist, enabled, leagueId, week));
  const [data, setData] = useState(seed?.data ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fromDevice, setFromDevice] = useState(seed != null);
  // Read by a failed read, which takes a copy on screen off it.
  const fromDeviceRef = useRef(fromDevice);
  fromDeviceRef.current = fromDevice;
  // `desiredKeyRef` is the (leagueId, week) the hook currently wants to
  // show. It is advanced only by the effect below, when those props
  // change — never by a load() call itself — because savePicks and the
  // PICKEM_LOCKED refetch close over the load() of whatever render they
  // were created on, not necessarily the current one: ordering load()
  // calls by a single counter (an earlier version of this fix did that)
  // still let one of those stale reloads win, since it can be *issued*
  // (and so claim the highest id) after the current week's request even
  // though it targets a week the hook has since left (formal-001-f1).
  // `latestIdByKeyRef` tracks, per (leagueId, week), the id of the most
  // recently issued request for that exact key — so two requests for the
  // same key (e.g. two reload() calls for the week still on screen) still
  // resolve newest-wins, independent of the cross-key desiredKeyRef check.
  const desiredKeyRef = useRef({ leagueId: null, week: null });
  const latestIdByKeyRef = useRef(new Map());
  const nextIdRef = useRef(0);
  const pendingSavesRef = useRef(0);

  // `silent` is the post-save refresh: no loading flag, no error, and no write
  // while a save is in flight (its result would predate that save).
  const load = useCallback(({ silent = false } = {}) => {
    if (!enabled || leagueId == null || week == null) {
      setLoading(false);
      return Promise.resolve();
    }

    const key = `${leagueId}:${week}`;
    const id = ++nextIdRef.current;
    latestIdByKeyRef.current.set(key, id);
    // A response applies only when it still belongs to the hook's current
    // (leagueId, week) AND is the freshest request issued for that key — so
    // a reload for a week/league the hook has since left neither applies
    // nor can it supersede the current week's request, no matter which
    // resolves first.
    const applies = () =>
      desiredKeyRef.current.leagueId === leagueId &&
      desiredKeyRef.current.week === week &&
      latestIdByKeyRef.current.get(key) === id;

    // A load for a key that isn't current writes no hook state at issue
    // time either: otherwise a save's reload for the week the manager just
    // left could flip `loading` back on (or wipe a current-week `error`)
    // for a request whose result `applies()` above can never let through
    // anyway (formal-002-f1).
    if (!silent && applies()) {
      setLoading(true);
      setError(null);
    }
    const fetchWeek = () => apiClient.get(`/api/pickem/league/${leagueId}/week/${week}`).then((res) => res.data);
    let request;
    if (persist) {
      // persist (ADR 0074): the read goes through the resource cache under the week's key, which keeps the response as the
      // device copy. A silent refresh after a save forgets the key first, so it never joins a request sent before that save.
      if (silent) invalidate(['pickem-week', leagueId, week], { reload: false });
      request = loadResource(['pickem-week', leagueId, week], fetchWeek, { persist: true });
    } else {
      request = fetchWeek();
    }
    return request
      .then((body) => {
        if (!applies()) return;
        // A refresh that lands while a save is pending is dropped, since its answer predates the save; the copy still
        // lets go, so the picks never wait on a request that is no longer out (ADR 0074).
        if (silent && pendingSavesRef.current > 0) {
          setFromDevice(false);
          return;
        }
        setData(body);
        setFromDevice(false);
      })
      .catch((requestError) => {
        if (!applies()) return;
        // A copy on screen leaves it with the read that failed, and that failure is an error even for a refresh; the
        // store keeps or drops the device copy by status (ADR 0074).
        const onCopy = fromDeviceRef.current;
        if (onCopy) {
          setData(null);
          setFromDevice(false);
        }
        if (silent && !onCopy) return;
        setError(readHttpFailure(requestError).message || requestError.message || 'Request failed');
      })
      .finally(() => {
        // The newest request settles the loading flag, including a refresh that superseded a read still out.
        if (!applies()) return;
        setLoading(false);
      });
  }, [leagueId, week, enabled, persist]);

  useEffect(() => {
    desiredKeyRef.current = { leagueId, week };
    // The week changed — drop the old board rather than showing last week's
    // picks against this week's games while the request is in flight. A persisted
    // week shows its device copy in that gap instead, until the read lands (ADR 0074).
    const copy = weekCopy(persist, enabled, leagueId, week);
    setData(copy?.data ?? null);
    setFromDevice(copy != null);
    load();
  }, [load, leagueId, week, persist, enabled]);

  const savePicks = useCallback(
    async (picks) => {
      pendingSavesRef.current += 1;
      let failure = null;
      try {
        await apiClient.put(`/api/pickem/league/${leagueId}/week/${week}/picks`, { picks });
        const still =
          desiredKeyRef.current.leagueId === leagueId && desiredKeyRef.current.week === week;
        if (still) {
          setData((prev) => (prev ? { ...prev, myPicks: applyPicks(prev.myPicks, picks) } : prev));
        }
      } catch (requestError) {
        const body = requestError?.response?.data || {};
        const readFailure = readHttpFailure(requestError);
        failure = {
          ok: false,
          message: readFailure.message || requestError.message || 'Request failed',
          // The HTTP status, or null when the request got no answer (a network error): the board
          // retries only those and 5xx.
          status: requestError?.response?.status ?? null,
          code: readFailure.code || body.code || null,
          gameKeys: Array.isArray(body.gameKeys) ? body.gameKeys : [],
        };
      }
      pendingSavesRef.current -= 1;
      if (!failure) {
        // The counts ("n of M managers have picked") come back with the refresh.
        load({ silent: true });
        return { ok: true };
      }
      // A lock rejection means the board is stale — pull the fresh slate so
      // the newly locked game renders as locked instead of still editable.
      if (failure.code === 'PICKEM_LOCKED') await load({ silent: true });
      return failure;
    },
    [leagueId, week, load]
  );

  const reload = useCallback(() => load(), [load]);

  return { data, loading, error, reload, savePicks, fromDevice };
}

// This week's device copy (ADR 0074): read only by a mount that opted in, and only for an enabled, known week.
function weekCopy(persist, enabled, leagueId, week) {
  return persist && enabled && leagueId != null && week != null ? deviceCopyOf(['pickem-week', leagueId, week]) : undefined;
}

// What the server now holds for this week after a save of `sent`: each entry
// replaces that game's pick, and `pickedTeam: null` removes it.
function applyPicks(myPicks, sent) {
  const byKey = new Map((myPicks || []).map((pick) => [pick.gameKey, pick]));
  for (const pick of sent) {
    if (pick.pickedTeam == null) byKey.delete(pick.gameKey);
    else byKey.set(pick.gameKey, { gameKey: pick.gameKey, pickedTeam: pick.pickedTeam, confidence: pick.confidence ?? null });
  }
  return [...byKey.values()];
}
