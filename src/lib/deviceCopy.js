/* global __webpack_hash__ */

import { SESSION_HINT_KEY, hasSessionHint, sessionMark } from './sessionHint';

// A copy belongs to the build that saved it. A later build may read a response differently, and a copy it cannot
// render would fail the first paint before the request that replaces it is ever sent (ADR 0074).
const BUILD = typeof __webpack_hash__ === 'undefined' ? 'dev' : __webpack_hash__;
const ROOT = 'ee:device:';
// shortcut: localStorage (read during render) under its 5 MB origin quota, a read too large for it is the signal to move the store (ADR 0074)
const PREFIX = `${ROOT}${BUILD}:`;
// Not a JSON array, so no data key can collide with it.
const VIEWER_KEY = `${PREFIX}viewer`;
export const DEVICE_COPY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let owner = null; // this tab's viewer id once it holds the device
// Set when another tab ends the session (its logout removes the session hint): this tab may still be signed in from
// memory, but it keeps nothing on the device until it starts a session itself. Only startDeviceSession() lifts it (ADR 0074).
let barred = false;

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

// Every localStorage key under the device-copy root, from this build or another. Never throws.
function rootKeys() {
  try {
    const keys = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(ROOT)) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing was stored under this key.
  }
}

// The stored { data, savedAt, ... } at key when it is usable now (usable sees the whole copy), else undefined. An unusable copy is removed.
function storedCopy(key, usable) {
  let raw;
  try {
    raw = localStorage.getItem(key);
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
  // A copy dated in the future is as unusable as one past its age.
  const age = typeof copy?.savedAt === 'number' ? Date.now() - copy.savedAt : NaN;
  if (age >= 0 && age <= DEVICE_COPY_MAX_AGE_MS && usable(copy)) return copy;
  removeKey(key);
  return undefined;
}

// The viewer copy's data when it is usable, else undefined.
function readViewer() {
  // Bound to the session that claimed it: a tab from before ADR 0074 removes or overwrites the hint when it ends or starts a session, and the copies saved under the old mark are then nobody's.
  return storedCopy(VIEWER_KEY, (copy) => copy.data?.id != null && copy.mark === sessionMark())?.data;
}

// A copy is read or written only while the viewer copy on the device names this tab's viewer: a tab left signed in as someone else can neither paint nor leave data here (ADR 0074).
function holdsDevice() {
  return owner != null && readViewer()?.id === owner;
}

// The boot path: a page that loads with a viewer copy on the device adopts that viewer.
export function deviceViewer() {
  const viewer = readViewer();
  if (viewer === undefined) return undefined;
  owner = viewer.id;
  return viewer;
}

// Takes the device for a viewer, unless another viewer holds it: a stale tab must never take it over.
export function claimDevice(viewer) {
  try {
    if (barred) {
      owner = null;
      return;
    }
    // The hint is an older bundle's: this tab's own token would have replaced it with a mark, so there is no session of ours to bind to.
    if (hasSessionHint() && sessionMark() === null) {
      owner = null;
      return;
    }
    const held = readViewer();
    if (held !== undefined && held.id !== viewer.id) {
      owner = null;
      return;
    }
    // Data copies with no viewer copy beside them belong to nobody this tab can vouch for.
    if (held === undefined) removeDeviceCopies([]);
    localStorage.setItem(VIEWER_KEY, JSON.stringify({ data: viewer, savedAt: Date.now(), mark: sessionMark() }));
    owner = viewer.id;
  } catch {
    owner = null;
  }
}

// Leaves the device: every copy of every build goes, the viewer copy with them.
export function releaseDevice() {
  owner = null;
  rootKeys().forEach(removeKey);
}

// A login or registration in this tab: whatever another tab did to the device before, it is this session's from here.
export function startDeviceSession() {
  barred = false;
  releaseDevice();
}

function writeCopy(parts, data) {
  const write = () => localStorage.setItem(keyFor(parts), JSON.stringify({ data, savedAt: Date.now() }));
  try {
    write();
  } catch {
    // Full or private storage: free this build's data copies, never the viewer copy, and try once more.
    try {
      removeDeviceCopies([]);
      write();
    } catch {
      // Storage refuses the write; the page still renders from the network.
    }
  }
}

function readCopy(parts) {
  const copy = storedCopy(keyFor(parts), (stored) => stored.data !== undefined);
  return copy && { data: copy.data, savedAt: copy.savedAt };
}

export function saveDeviceCopy(parts, data) {
  if (data === undefined || !holdsDevice()) return;
  writeCopy(parts, data);
}

export function readDeviceCopy(parts) {
  return holdsDevice() ? readCopy(parts) : undefined;
}

export function removeDeviceCopy(parts) {
  removeKey(keyFor(parts));
}

// A public copy is the response to a read that sends no credentials, the same for every visitor, so it belongs to no viewer (ADR 0075).
// A barred tab still saves them: the bar covers viewer copies only.
const PUBLIC = 'public';

export function savePublicCopy(parts, data) {
  if (data !== undefined) writeCopy([PUBLIC, ...parts], data);
}

export function readPublicCopy(parts) {
  return readCopy([PUBLIC, ...parts]);
}

export function removePublicCopy(parts) {
  removeDeviceCopy([PUBLIC, ...parts]);
}

// Data copies of this build only: never the viewer copy, never another build's.
export function removeDeviceCopies(prefixParts) {
  rootKeys()
    .filter((key) => key.startsWith(PREFIX) && key !== VIEWER_KEY)
    .filter((key) => {
      const parts = partsOf(key);
      return parts == null
        || (parts.length >= prefixParts.length && prefixParts.every((part, i) => parts[i] === part));
    })
    .forEach(removeKey);
}

// Copies from another build are dropped as soon as this one loads.
function dropOtherBuilds() {
  rootKeys().filter((key) => !key.startsWith(PREFIX)).forEach(removeKey);
}

dropOtherBuilds();

// Another tab's logout removes the session hint, and the browser reports that removal here; a cleared storage reports no key.
function barOnSessionEnd(event) {
  if ((event.key === SESSION_HINT_KEY && event.newValue === null) || event.key === null) {
    owner = null;
    barred = true;
  }
}

if (typeof window !== 'undefined') {
  try {
    window.addEventListener('storage', barOnSessionEnd);
  } catch {
    // No event target to listen on: this tab cannot learn of other tabs' logouts.
  }
}
