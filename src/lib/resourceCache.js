/**
 * The React-free half of the shared resource cache (ADR 0004). The React
 * binding lives in src/hooks/useResource.js; sessionCaches.js talks to this
 * module directly, because dropping a session must not depend on React.
 *
 * Admission rule: a GET is cached through this module when it is on the
 * ADR 0059's list of read-only, viewer-safe GETs AND more than one
 * mount reads it in a typical navigation, or by the ADR 0074 rule below.
 * Everything else stays a plain fetch
 * in the component that needs it. The transaction log's feed is admitted by
 * the ADR 0074 rule: it sets no TTL, so the store never serves it without a request.
 *
 * ADR 0074 adds a second way in: a read a page needs for its first paint may be read with `persist: true`, whether or
 * not a second mount reads it. Its response is kept on the device (lib/deviceCopy.js) and the next page load's mount
 * shows that copy while its request is out. A device copy never enters this store and is never fresh: only a mount
 * that passes `persist` sees it, and only until its own request settles.
 *
 * Not every entry is a response. The Lineup resource's pending moves sit under ['team-lineup-pending', leagueId]
 * (#3189): the Lineup resource writes them, nothing fetches them, and a session drop clears them with the rest.
 *
 * Keys are arrays, e.g. ['league', 7] or ['pickem-standings', 7, 2026]. Each
 * element is stored under String(), so a route-param string and a numeric id
 * for the same resource share one entry, and a null or undefined element is
 * omitted, so "no season" is simply the shorter key that a prefix match
 * already covers. Elements are joined with a NUL, a character no id can
 * contain, so a serialized key splits back into exactly the elements it was
 * built from: prefix matching compares element against element rather than
 * running startsWith over the joined string, and ['pickem-standings', 7] can
 * never sweep away league 70.
 */

import { readDeviceCopy, removeDeviceCopies, removeDeviceCopy, saveDeviceCopy } from './deviceCopy';

const SEPARATOR = '\u0000';

function keyParts(key) {
  if (key == null) return [];
  if (Array.isArray(key)) return key.filter((part) => part != null).map(String);
  // A serialized key is itself a valid key: it splits back into the elements
  // it was built from. That is what lets useResource carry one string around
  // instead of rebuilding its key array on every render.
  if (typeof key === 'string') return key === '' ? [] : key.split(SEPARATOR);
  return [String(key)];
}

/** Array key -> the string the store is keyed by. Exported for tests and hooks. */
export function serializeKey(key) {
  return keyParts(key).join(SEPARATOR);
}

function matchesPrefix(serialized, prefix) {
  if (prefix.length === 0) return true; // no prefix means every entry
  const parts = keyParts(serialized);
  if (parts.length < prefix.length) return false;
  return prefix.every((part, index) => parts[index] === part);
}

// One entry per key, shared by every mount reading that key. A pending fetch
// is kept as `promise` so concurrent mounts await the same request instead of
// each firing their own; once it settles, `data`/`fetchedAt` serve later
// mounts inside the TTL without a network round-trip.
const entries = new Map();
// Bumped by setResource and by invalidate. A response that was already in
// flight when its key was invalidated (a logout mid-fetch, a save landing
// mid-fetch) must not repopulate the store as fresh, and a write-through must
// not be overwritten by a request that started before it, so a fetch only
// stores its result if the generation it began under is still current. The
// mount that asked still gets its answer either way.
const generations = new Map();
// Mounted hooks, keyed by the exact serialized key, so an invalidation reaches
// what is on screen (the standings table while the commissioner changes the
// mode above it) instead of only the next mount.
const listeners = new Map();

const generationOf = (serialized) => generations.get(serialized) || 0;

function bumpGeneration(serialized) {
  generations.set(serialized, generationOf(serialized) + 1);
}

function notify(serialized, event) {
  const subscribers = listeners.get(serialized);
  if (!subscribers) return;
  // Copy first: a listener may subscribe or unsubscribe while being notified.
  Array.from(subscribers).forEach((listener) => listener(event));
}

/** The stored entry for a key, or undefined. Shape: { data, promise, fetchedAt }, plus `dataAt` (when `data` was fetched) while a reload is in flight, `queue` while a request is in flight and `persist` once the key opts in to a device copy. */
export function read(key) {
  return entries.get(serializeKey(key));
}

/** An entry is fresh while it holds a settled response younger than the ttl. */
export function isFresh(entry, ttl) {
  if (!entry || entry.fetchedAt == null) return false;
  if (!(ttl > 0)) return false;
  return Date.now() - entry.fetchedAt < ttl;
}

/**
 * Runs `fetcher` for a key unless a request for it is already in flight, in
 * which case every caller shares that one promise. The returned promise always
 * settles for the caller, even when the result is refused by the store: the
 * mount that asked gets its answer, the store just does not keep it.
 */
export function load(key, fetcher, { persist = false } = {}) {
  const serialized = serializeKey(key);
  const existing = entries.get(serialized);
  if (existing?.promise) {
    // A persist caller that joins a load already out still gets its copy when that load lands.
    if (persist && !existing.persist) entries.set(serialized, { ...existing, persist: true });
    return existing.promise;
  }

  const generation = generationOf(serialized);
  const promise = fetcher();
  // Keep whatever data was already there: a reload that no invalidation
  // preceded (a TTL expiry) serves the previous response to other mounts until
  // the new one lands. A reload that invalidate() started has nothing to keep,
  // because invalidate deletes the entry before it notifies; the mounts that
  // were already on screen hold their own copy either way.
  // dataAt is when the kept data was fetched: fetchedAt stays null until the request lands, and a mount that arrives now reads the time from here.
  entries.set(serialized, { data: existing?.data, promise, fetchedAt: null, dataAt: existing?.fetchedAt, persist: persist || existing?.persist === true });
  promise.then(
    (response) => {
      if (generationOf(serialized) !== generation) return;
      // Patches queued while the request was in flight apply to this response, in arrival order. A transform
      // that throws skips its one event, so the entry still settles.
      const queued = entries.get(serialized)?.queue ?? [];
      const data = queued.reduce((rows, transform) => {
        try {
          return transform(rows);
        } catch {
          return rows;
        }
      }, response);
      // Read at settle time: a persist caller that joined while the request was out counts.
      const keep = entries.get(serialized)?.persist === true;
      entries.set(serialized, { data, promise: null, fetchedAt: Date.now(), persist: keep });
      if (keep) saveDeviceCopy(keyParts(serialized), data);
      // A mount holding the raw response would set it over the patched copy when its own load settles; the set event keeps its patched data.
      if (queued.length) notify(serialized, { type: 'set', data });
    },
    (error) => {
      // Failures are never cached: the next mount must be free to try again.
      if (generationOf(serialized) !== generation) return;
      entries.delete(serialized);
      // A 4xx refusal (say, a row the viewer may no longer see) ends the copy; a 5xx, a network failure or a rate limit (429) keeps it.
      const status = error?.response?.status;
      if (status >= 400 && status < 500 && status !== 429) removeDeviceCopy(keyParts(serialized));
    }
  );
  return promise;
}

/**
 * Write-through: stores `data` as a fresh response and pushes it to every
 * mount on that exact key, with no network. The generation bump is what stops
 * a request that started before the write from landing on top of it. `persist`
 * opts the key into a device copy; a key already persisted stays so.
 */
export function setResource(key, data, { persist } = {}) {
  const serialized = serializeKey(key);
  const keep = persist ?? entries.get(serialized)?.persist ?? false;
  entries.set(serialized, { data, promise: null, fetchedAt: Date.now(), persist: keep });
  if (keep) {
    saveDeviceCopy(keyParts(serialized), data);
  } else {
    // A write-through this page did not opt in still outdates whatever copy the device holds.
    removeDeviceCopy(keyParts(serialized));
  }
  bumpGeneration(serialized);
  notify(serialized, { type: 'set', data });
}

/**
 * Rewrites a settled entry's data for every mount on that key and keeps its
 * fetchedAt: a live patch moves the figures, not the moment the list was read
 * (the dashboard's "As of" is that moment). A key with a request in flight
 * takes the transform only when the caller passes `{ queue: true }`: load then
 * applies it to the response when that lands. A key never read has nothing to
 * move and is left alone.
 */
export function patchResource(key, transform, { queue = false } = {}) {
  const serialized = serializeKey(key);
  const entry = entries.get(serialized);
  if (!entry) return;
  if (entry.promise) {
    // shortcut: a patch to a key with a request in flight is dropped unless the caller passes { queue: true }; an incremental transform must not opt in (a re-applied delta counts twice), an absolute one may
    if (queue) entries.set(serialized, { ...entry, queue: [...(entry.queue ?? []), transform] });
    return;
  }
  if (entry.data === undefined) return;
  const data = transform(entry.data);
  entries.set(serialized, { ...entry, data });
  if (entry.persist) {
    saveDeviceCopy(keyParts(serialized), data);
  } else {
    // The patched figures outdate whatever copy the device holds for a key that did not opt in.
    removeDeviceCopy(keyParts(serialized));
  }
  notify(serialized, { type: 'set', data });
}

/**
 * Forgets every entry whose key starts with `keyPrefix`, element by element,
 * and with no prefix forgets everything. Mounted hooks on a matching key are
 * told to reload, keeping their current data on screen until the new response
 * lands.
 *
 * `reload: false` forgets without telling anyone, which is what a session drop
 * needs: `loginUser` drops caches while the outgoing session's token is still
 * installed, so a reload there would refill the store with the previous
 * account's viewer-scoped rows; on the logout path the token is already
 * cleared, so a reload would be an unauthenticated request against a session
 * that is about to be revoked.
 */
export function invalidate(keyPrefix, { reload = true } = {}) {
  const prefix = keyParts(keyPrefix);
  const matched = new Set();
  for (const serialized of entries.keys()) {
    if (matchesPrefix(serialized, prefix)) matched.add(serialized);
  }
  // A mounted hook whose entry was already dropped still has to hear about a
  // later invalidation, so listener keys are matched too.
  for (const serialized of listeners.keys()) {
    if (matchesPrefix(serialized, prefix)) matched.add(serialized);
  }

  matched.forEach((serialized) => {
    entries.delete(serialized);
    bumpGeneration(serialized);
  });
  // Copies outlive the page, so they go with the entries whether or not anyone reloads.
  removeDeviceCopies(prefix);
  if (reload) matched.forEach((serialized) => notify(serialized, { type: 'invalidate' }));
}

/** The device copy for a key ({ data, savedAt }) or undefined. Only a mount that opted in reads it (ADR 0074). */
export function deviceCopyOf(key) {
  return readDeviceCopy(keyParts(key));
}

/** Opts an existing entry in to a device copy: a settled one is saved now, a pending one when it lands. */
export function persistKey(key) {
  const serialized = serializeKey(key);
  const entry = entries.get(serialized);
  if (!entry || entry.persist) return;
  entries.set(serialized, { ...entry, persist: true });
  if (!entry.promise && entry.data !== undefined) saveDeviceCopy(keyParts(serialized), entry.data);
}

/** Subscribes to one exact key. Returns the unsubscribe function. */
export function subscribe(key, listener) {
  const serialized = serializeKey(key);
  let subscribers = listeners.get(serialized);
  if (!subscribers) {
    subscribers = new Set();
    listeners.set(serialized, subscribers);
  }
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0) listeners.delete(serialized);
  };
}
