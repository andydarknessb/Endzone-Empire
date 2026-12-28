/* global __webpack_hash__ */

// A copy belongs to the build that saved it. A later build may read a response differently, and a copy it cannot
// render would fail the first paint before the request that replaces it is ever sent (ADR 0074).
const BUILD = typeof __webpack_hash__ === 'undefined' ? 'dev' : __webpack_hash__;
const ROOT = 'ee:device:';
// shortcut: localStorage (read during render) under its 5 MB origin quota, a read too large for it is the signal to move the store (ADR 0074)
const PREFIX = `${ROOT}${BUILD}:`;
export const DEVICE_COPY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const keyFor = (parts) => PREFIX + JSON.stringify(parts);

// A copy's key parts, or null when the suffix is not a JSON array.
function partsOf(key) {
  try {
    const parts = JSON.parse(key.slice(PREFIX.length));
    return Array.isArray(parts) ? parts : null;
  } catch {
    return null;
  }
}

// Every localStorage key under the device-copy root, from this build or another.
function rootKeys() {
  const keys = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(ROOT)) keys.push(key);
  }
  return keys;
}

export function saveDeviceCopy(parts, data) {
  if (data === undefined) return;
  const write = () => localStorage.setItem(keyFor(parts), JSON.stringify({ data, savedAt: Date.now() }));
  try {
    write();
  } catch {
    // Full or private storage: free the copies and try once more, then go without.
    try {
      removeDeviceCopies([]);
      write();
    } catch {
      // Storage refuses the write; the page still renders from the network.
    }
  }
}

export function readDeviceCopy(parts) {
  let raw;
  try {
    raw = localStorage.getItem(keyFor(parts));
  } catch {
    return undefined;
  }
  if (raw == null) return undefined;
  let copy = null;
  try {
    copy = JSON.parse(raw);
  } catch {
    // Not a copy we wrote: treated as absent below.
  }
  const usable = copy != null
    && typeof copy.savedAt === 'number'
    && copy.data !== undefined
    && Date.now() - copy.savedAt <= DEVICE_COPY_MAX_AGE_MS;
  if (usable) return { data: copy.data, savedAt: copy.savedAt };
  removeDeviceCopy(parts);
  return undefined;
}

export function removeDeviceCopy(parts) {
  try {
    localStorage.removeItem(keyFor(parts));
  } catch {
    // Storage unavailable: nothing was stored under this key.
  }
}

export function removeDeviceCopies(prefixParts) {
  try {
    rootKeys()
      .filter((key) => {
        // Another build's copy goes only on a session drop; a prefix names this build's copies.
        if (!key.startsWith(PREFIX)) return prefixParts.length === 0;
        const parts = partsOf(key);
        return parts == null
          || (parts.length >= prefixParts.length && prefixParts.every((part, i) => parts[i] === part));
      })
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable: nothing was stored, so nothing to remove.
  }
}

// Copies from another build are dropped as soon as this one loads.
function dropOtherBuilds() {
  try {
    rootKeys().filter((key) => !key.startsWith(PREFIX)).forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable: nothing was stored, so nothing to drop.
  }
}

dropOtherBuilds();
