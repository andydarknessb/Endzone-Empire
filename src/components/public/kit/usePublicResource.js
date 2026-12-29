import { useState, useEffect, useCallback } from 'react';
import { readPublicCopy, removePublicCopy, savePublicCopy } from '../../../lib/deviceCopy';

/**
 * Minimal async-resource hook standardizing the loading / error / retry cycle
 * every public data view needs. `fetcher` returns a promise; `deps` re-runs it.
 * A `retry()` re-fetches (used by the ErrorState button). Guards against setting
 * state after unmount.
 *
 * `copy` (key parts) opts the read into the public copy (ADR 0075): the first
 * render paints the copy saved under those parts while the request is out, a
 * response is saved as it, and a 4xx other than 429 removes it.
 */
export function usePublicResource(fetcher, deps = [], { copy } = {}) {
  const copyKey = copy ? JSON.stringify(copy) : null;
  const painted = () => (copy ? readPublicCopy(copy)?.data ?? null : null);
  const [state, setState] = useState(() => ({ key: copyKey, loading: true, error: false, data: painted() }));
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    setState({ key: copyKey, loading: true, error: false, data: painted() });
    Promise.resolve()
      .then(fetcher)
      .then((data) => {
        if (copy) savePublicCopy(copy, data);
        if (alive) setState({ key: copyKey, loading: false, error: false, data });
      })
      .catch((error) => {
        // The server no longer answers this key (gone, or refused); a 5xx, a rate limit or a network failure keeps the copy.
        const status = error?.response?.status;
        if (copy && status >= 400 && status < 500 && status !== 429) removePublicCopy(copy);
        if (alive) setState({ key: copyKey, loading: false, error: true, data: null });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, copyKey, nonce]);

  // The first render on a new copy key paints that key's copy, never the previous key's data.
  if (copyKey !== state.key) return { loading: true, error: false, data: painted(), retry };
  return { loading: state.loading, error: state.error, data: state.data, retry };
}

export default usePublicResource;
