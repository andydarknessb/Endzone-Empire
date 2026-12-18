import { useEffect, useState } from 'react';
import apiClient from '../../../api/apiClient';
import { withoutStarted } from './sessionGuard';

/**
 * The Postgame cutscenes due for the viewer (ADR 0052): one
 * `GET /api/user/postgame-cutscenes` per mount of the surface that calls it,
 * which is Home and no other. Home starts it in the same effect pass as its own
 * reads, so it never waits on them, and a failure never reaches Home: a failed
 * or malformed response is an empty list and nothing renders.
 *
 * `matchupId` (a Playoff result push tap, ADR 0052 amendment) is sent as the
 * `matchupId` query, and that Matchup's item is kept even when the session guard
 * lists it. `settled` is true once the response for this `matchupId` has landed.
 *
 * Matchups whose cutscene already started this browser session are filtered out
 * of the response (`sessionGuard`).
 *
 * @returns {{ cutscenes: object[], settled: boolean }} the due items in the server order
 */
export function usePostgameCutscenes(matchupId) {
  const focus = matchupId ?? null;
  const [state, setState] = useState({ focus: undefined, cutscenes: [] });

  useEffect(() => {
    let cancelled = false;
    const url = focus === null
      ? '/api/user/postgame-cutscenes'
      : `/api/user/postgame-cutscenes?matchupId=${encodeURIComponent(focus)}`;
    // Issued synchronously in the effect so it goes out beside Home's own reads;
    // the try covers a client that throws before it returns a promise.
    let request;
    try {
      request = Promise.resolve(apiClient.get(url));
    } catch {
      request = Promise.resolve(null);
    }
    const settle = (list) => {
      if (!cancelled) setState({ focus, cutscenes: withoutStarted(list, focus) });
    };
    request
      .then((res) => settle(res && res.data && Array.isArray(res.data.cutscenes) ? res.data.cutscenes : []))
      .catch(() => settle([]));
    return () => { cancelled = true; };
  }, [focus]);

  return { cutscenes: state.cutscenes, settled: state.focus === focus };
}

export default usePostgameCutscenes;
