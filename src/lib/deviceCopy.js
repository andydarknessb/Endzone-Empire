// shortcut: localStorage (read during render) under its 5 MB origin quota, a read too large for it is the signal to move the store (ADR 0074)
const PREFIX = 'ee:device:';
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
    const keys = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    keys
      .filter((key) => {
        const parts = partsOf(key);
        return parts == null
          || (parts.length >= prefixParts.length && prefixParts.every((part, i) => parts[i] === part));
      })
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable: nothing was stored, so nothing to remove.
  }
}
