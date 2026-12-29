import { useCallback, useEffect, useRef, useState } from 'react';
import apiClient from '../api/apiClient';
import { readHttpFailure } from '../lib/httpFailure';
import {
  deviceCopyOf,
  invalidate,
  isFresh,
  load as loadResource,
  persistKey,
  read,
  serializeKey,
  subscribe,
} from '../lib/resourceCache';

// A function is the caller's own request (ADR 0074); anything else is the url of an apiClient GET.
const runRequest = (request) => (
  typeof request === 'function' ? request() : apiClient.get(request).then((res) => res.data)
);

/**
 * Binds one mount to a cached GET (ADR 0004). `key` is an array such as
 * ['league', 7]; a null key never fetches. `url` is the endpoint, or a function
 * returning a promise of the response body for a request that needs more than
 * a url. Returns { data, loading, error, errorStatus, refetch, fetchedAt,
 * fromDevice }. errorStatus is the HTTP status of a failed request, null when
 * there was no response. `persist` keeps the response as a device copy for the
 * next page load's first paint (ADR 0074). Only a mount that passes `persist`
 * sees a device copy, and only while its request is out: a failure takes it off
 * the screen, and a copy is never taken as fresh. fromDevice is true while
 * `data` is that device copy.
 *
 * The store handles what is shared between mounts (one entry per key, one
 * in-flight request, the generation guard). This hook handles what is per
 * mount: which key it is showing, which of its own loads is the newest, and
 * keeping data, error and loading consistent with them.
 */
export function useResource(key, url, { ttl, persist } = {}) {
  const serialized = key == null ? null : serializeKey(key);
  const initial = serialized == null ? undefined : read(serialized);
  // The device copy for this key, read once per key and only by a mount that opted in (ADR 0074).
  const deviceRef = useRef({ key: undefined, copy: undefined });
  if (deviceRef.current.key !== serialized) {
    deviceRef.current = { key: serialized, copy: persist && serialized != null ? deviceCopyOf(serialized) : undefined };
  }
  const device = deviceRef.current.copy;
  // Whether the data on screen is that device copy rather than a store entry's.
  const deviceShown = useRef(initial?.data == null && device != null);
  // What a key shows in its first commit, on mount and on a key change alike:
  // never the previous key's data, but a stale entry for this key, which is at
  // least the right resource.
  const initialData = initial?.data ?? device?.data ?? null;
  const initialLoading = serialized != null && !isFresh(initial, ttl);

  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(initialLoading);
  const [error, setError] = useState(null);
  const [errorStatus, setErrorStatus] = useState(null);

  // The key the state above describes. A new key resets it here, during render,
  // because a reader's effects run in the first commit on that key and must not
  // act on the previous key's data or loading flag.
  const [stateKey, setStateKey] = useState(serialized);
  if (stateKey !== serialized) {
    setStateKey(serialized);
    setData(initialData);
    setLoading(initialLoading);
    setError(null);
    setErrorStatus(null);
    deviceShown.current = initial?.data == null && device != null;
  }

  // The key this mount is currently showing. A response for a key the hook has
  // since navigated away from must not land as the current one: the route
  // guards in front of the league pages read this data for their verdict, so a
  // stale row would gate the wrong league.
  const keyRef = useRef(serialized);
  keyRef.current = serialized;
  // Each load supersedes the one before it: a slower, older response (the
  // fetch that was in flight when an invalidation or a write-through arrived)
  // must not land over the newer one in this mount's state.
  const requestSeq = useRef(0);
  // The newest load this mount started, so refetch() can hand back a promise
  // that settles once the data is on screen.
  const promiseRef = useRef(null);
  // Read at request time rather than closed over, so a url or request function
  // that changes without the key changing still runs the right one.
  const requestRef = useRef(url);
  requestRef.current = url;
  // Read at request time for the same reason as requestRef: persist is not a key.
  const persistRef = useRef(persist);
  persistRef.current = persist;
  // The last fetch time this mount showed, for fetchedAt below; the load's failure path clears it.
  const seen = useRef({ key: null, at: null });

  const load = useCallback(() => {
    if (serialized == null) return Promise.resolve();
    const requestKey = serialized;
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const stillCurrent = () => keyRef.current === requestKey && requestSeq.current === seq;
    setLoading(true);
    setError(null);
    setErrorStatus(null);
    const shared = loadResource(
      requestKey,
      () => runRequest(requestRef.current),
      { persist: persistRef.current }
    );
    const promise = shared
      // data/error and loading settle in the same tick so a consumer sees one
      // render per outcome, not a trailing loading flip.
      .then((next) => { if (stillCurrent()) { deviceShown.current = false; setData(next); setLoading(false); } })
      .catch((err) => {
        if (stillCurrent()) {
          setError(readHttpFailure(err).message || err?.message || 'Request failed');
          setErrorStatus(err?.response?.status ?? null);
          // A copy is on screen only while its request is out: a failure leaves the page where a failed first load leaves it.
          if (deviceShown.current) {
            setData(null);
            deviceShown.current = false;
            seen.current = { key: null, at: null };
          }
          setLoading(false);
        }
      });
    promiseRef.current = promise;
    return promise;
  }, [serialized]);

  useEffect(() => {
    if (serialized == null) return;
    // The first commit showed the store as of render. A write or a session drop
    // since then reached no subscription (the one below starts after this), so
    // the state catches up here.
    const entry = read(serialized);
    setData(entry?.data ?? deviceRef.current.copy?.data ?? null);
    deviceShown.current = entry?.data == null && deviceRef.current.copy != null;
    if (isFresh(entry, ttl)) {
      // A fresh entry answers the mount outright, and it supersedes a request
      // of this mount's still on the wire for this key.
      requestSeq.current += 1;
      setError(null);
      setErrorStatus(null);
      setLoading(false);
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  // Follows the option, not the mount: a route guard reused across sibling routes can gain persist without a new key.
  useEffect(() => {
    if (persist && serialized != null) persistKey(serialized);
  }, [persist, serialized]);

  useEffect(() => {
    if (serialized == null) return undefined;
    return subscribe(serialized, (event) => {
      if (event.type === 'set') {
        // A write-through is a completed load that supersedes any pending one:
        // bump the sequence so a response still on the wire cannot land after.
        requestSeq.current += 1;
        deviceShown.current = false;
        setData(event.data);
        setError(null);
        setErrorStatus(null);
        setLoading(false);
        return;
      }
      // Stale-while-revalidate: the current data stays on screen until the
      // reload lands.
      load();
    });
  }, [serialized, load]);

  const refetch = useCallback(() => {
    if (serialized == null) return Promise.resolve();
    const seqBefore = requestSeq.current;
    // refetch means "at least as fresh as now": the key is invalidated, so a
    // response already on the wire is superseded rather than reused, and a
    // new request goes out. Invalidating rather than reloading directly is
    // what makes sibling mounts on the same key reload too, sharing the one
    // request this starts. (A clear immediately before a refetch is therefore
    // redundant: a second invalidation, and a second request.)
    invalidate(serialized, { reload: true });
    // The subscription above normally starts this mount's load. Before that
    // effect has run (a refetch during the first render pass) nothing did, so
    // start it here instead of issuing a second request.
    if (requestSeq.current !== seqBefore) return promiseRef.current || Promise.resolve();
    return load();
  }, [serialized, load]);

  // When the response this mount shows was fetched. While a reload is in flight the store keeps that time as
  // dataAt, so a mount that arrives then shows it too; the last known one for this key stands otherwise.
  const entry = serialized == null ? undefined : read(serialized);
  // A device copy on screen is as old as its save, until the request lands.
  const live = entry?.fetchedAt ?? entry?.dataAt ?? (deviceShown.current ? device?.savedAt : undefined);
  if (live != null) seen.current = { key: serialized, at: live };
  const fetchedAt = seen.current.key === serialized ? seen.current.at : null;

  return { data, loading, error, errorStatus, refetch, fetchedAt, fromDevice: deviceShown.current };
}

export default useResource;
