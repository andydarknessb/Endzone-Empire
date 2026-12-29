import {
  DEVICE_COPY_MAX_AGE_MS,
  claimDevice,
  deviceViewer,
  readDeviceCopy,
  readPublicCopy,
  releaseDevice,
  removeDeviceCopies,
  removeDeviceCopy,
  savePublicCopy,
  saveDeviceCopy,
  startDeviceSession,
} from './deviceCopy';
import { SESSION_HINT_KEY, sessionMark, setSessionHint } from './sessionHint';

// Under Jest no webpack hash is defined, so the module's build is 'dev'.
const keyOf = (parts) => `ee:device:dev:${JSON.stringify(parts)}`;
const viewerKey = 'ee:device:dev:viewer';

// Each module instance listens for other tabs' storage events; a test's listeners are detached after it.
const storageListeners = [];

// Loads the module as one build: a real build defines __webpack_hash__, Jest does not.
const loadAs = (build) => {
  if (build === undefined) delete global.__webpack_hash__;
  else global.__webpack_hash__ = build;
  jest.resetModules();
  const add = jest.spyOn(window, 'addEventListener');
  const mod = require('./deviceCopy');
  add.mock.calls.filter(([type]) => type === 'storage').forEach(([, listener]) => storageListeners.push(listener));
  add.mockRestore();
  return mod;
};

// The browser reports another tab's removal of the session hint to this window as a storage event.
const endSessionElsewhere = () => window.dispatchEvent(
  new StorageEvent('storage', { key: SESSION_HINT_KEY, newValue: null, oldValue: '1' })
);

// A module instance for one build that holds the device for viewer 7, as a signed-in tab does.
const loadAsHolding = (build) => {
  const mod = loadAs(build);
  mod.claimDevice({ id: 7, username: 'ada' });
  return mod;
};

const storedKeys = () => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).sort();

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-08-20T12:00:00Z'));
  localStorage.clear();
  claimDevice({ id: 7, username: 'ada' });
});

afterEach(() => {
  jest.restoreAllMocks();
  startDeviceSession(); // a reset between tests, so a bar set by one test does not reach the next
  localStorage.clear();
  storageListeners.splice(0).forEach((listener) => window.removeEventListener('storage', listener));
  jest.useRealTimers();
  delete global.__webpack_hash__;
  jest.resetModules();
});

test('a saved copy reads back with its data and the time it was saved', () => {
  saveDeviceCopy(['k', '1'], { a: 1 });

  expect(readDeviceCopy(['k', '1'])).toEqual({ data: { a: 1 }, savedAt: Date.now() });
});

test('a key never saved reads as undefined', () => {
  expect(readDeviceCopy(['never'])).toBeUndefined();
});

test('a copy older than the max age reads as undefined and is removed, and one exactly at the max age still reads', () => {
  saveDeviceCopy(['old'], 'x');
  jest.advanceTimersByTime(1);
  saveDeviceCopy(['edge'], 'y');
  // The viewer copy expires with the first save; the same viewer's claim refreshes it before that, and removes nothing.
  claimDevice({ id: 7, username: 'ada' });
  jest.advanceTimersByTime(DEVICE_COPY_MAX_AGE_MS);

  expect(readDeviceCopy(['old'])).toBeUndefined();
  expect(localStorage.getItem(keyOf(['old']))).toBeNull();
  expect(readDeviceCopy(['edge'])?.data).toBe('y');
});

test('a stored value that is not JSON reads as undefined and is removed', () => {
  localStorage.setItem(keyOf(['bad']), 'not json');

  expect(readDeviceCopy(['bad'])).toBeUndefined();
  expect(localStorage.getItem(keyOf(['bad']))).toBeNull();
});

test('removing a prefix removes the copies under it element by element and no others', () => {
  saveDeviceCopy(['standings', '7'], 1);
  saveDeviceCopy(['standings', '7', '16'], 2);
  saveDeviceCopy(['standings', '70'], 3);
  saveDeviceCopy(['league', '7'], 4);

  removeDeviceCopies(['standings', '7']);

  expect(readDeviceCopy(['standings', '7'])).toBeUndefined();
  expect(readDeviceCopy(['standings', '7', '16'])).toBeUndefined();
  expect(readDeviceCopy(['standings', '70'])?.data).toBe(3);
  expect(readDeviceCopy(['league', '7'])?.data).toBe(4);
  expect(storedKeys()).toEqual([keyOf(['league', '7']), keyOf(['standings', '70']), viewerKey].sort());
});

test('removing an empty prefix removes every data copy and leaves unrelated keys alone', () => {
  saveDeviceCopy(['league', '7'], 1);
  saveDeviceCopy(['standings', '7', '16'], 2);
  localStorage.setItem('endzone_session_hint', '1');

  removeDeviceCopies([]);

  expect(readDeviceCopy(['league', '7'])).toBeUndefined();
  expect(readDeviceCopy(['standings', '7', '16'])).toBeUndefined();
  expect(localStorage.getItem('endzone_session_hint')).toBe('1');
  expect(storedKeys()).toEqual([viewerKey, 'endzone_session_hint'].sort());
});

test('a write the browser refuses frees the data copies and retries once, without throwing', () => {
  saveDeviceCopy(['old'], 'x');
  const setItem = jest.spyOn(Storage.prototype, 'setItem')
    .mockImplementationOnce(() => { throw new Error('QuotaExceededError'); });

  expect(() => saveDeviceCopy(['new'], 'y')).not.toThrow();

  expect(readDeviceCopy(['old'])).toBeUndefined();
  expect(readDeviceCopy(['new'])?.data).toBe('y');
  expect(setItem).toHaveBeenCalledTimes(2);
});

test('a write refused on every try gives up silently', () => {
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });

  expect(() => saveDeviceCopy(['new'], 'y')).not.toThrow();
});

test('a read the browser refuses reads as undefined without throwing', () => {
  saveDeviceCopy(['k'], 'x');
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });

  expect(() => readDeviceCopy(['k'])).not.toThrow();
  expect(readDeviceCopy(['k'])).toBeUndefined();
});

test('saving undefined stores nothing', () => {
  saveDeviceCopy(['k'], undefined);

  expect(storedKeys()).toEqual([viewerKey]);
});

test('removing one copy leaves a longer key under the same prefix', () => {
  saveDeviceCopy(['standings', '7'], 1);
  saveDeviceCopy(['standings', '7', '16'], 2);

  removeDeviceCopy(['standings', '7']);

  expect(readDeviceCopy(['standings', '7'])).toBeUndefined();
  expect(readDeviceCopy(['standings', '7', '16'])?.data).toBe(2);
});

test('under build b1 a copy is stored under that build in its key', () => {
  loadAsHolding('b1').saveDeviceCopy(['k', '1'], { a: 1 });

  expect(localStorage.getItem('ee:device:b1:["k","1"]')).not.toBeNull();
});

test('a copy saved under build b1 reads as undefined under build b2', () => {
  loadAsHolding('b1').saveDeviceCopy(['k', '1'], { a: 1 });

  expect(loadAsHolding('b2').readDeviceCopy(['k', '1'])).toBeUndefined();
});

test('loading a build drops other builds copies and keeps its own copies and unrelated keys', () => {
  loadAsHolding('b1').saveDeviceCopy(['k', '1'], { a: 1 });
  expect(localStorage.getItem('ee:device:b1:["k","1"]')).not.toBeNull();
  localStorage.setItem('ee:device:b2:["x"]', JSON.stringify({ data: 1, savedAt: Date.now() }));
  localStorage.setItem('endzone_session_hint', '1');

  loadAs('b2');

  expect(localStorage.getItem('ee:device:b1:["k","1"]')).toBeNull();
  expect(localStorage.getItem('ee:device:b1:viewer')).toBeNull();
  expect(localStorage.getItem('ee:device:b2:["x"]')).not.toBeNull();
  expect(localStorage.getItem('endzone_session_hint')).toBe('1');
});

test("another build's copies survive a prefix removal and a removal of every data copy, and only a release removes them", () => {
  localStorage.setItem('ee:device:zz:["k","1"]', JSON.stringify({ data: 1, savedAt: Date.now() }));

  removeDeviceCopies(['k']);
  expect(localStorage.getItem('ee:device:zz:["k","1"]')).not.toBeNull();

  removeDeviceCopies([]);
  expect(localStorage.getItem('ee:device:zz:["k","1"]')).not.toBeNull();

  releaseDevice();
  expect(localStorage.getItem('ee:device:zz:["k","1"]')).toBeNull();
});

test('with no webpack hash defined a copy is stored under build dev', () => {
  loadAsHolding(undefined).saveDeviceCopy(['k'], 1);

  expect(localStorage.getItem('ee:device:dev:["k"]')).not.toBeNull();
});

test('with no claim on the device a data copy is neither stored nor read', () => {
  releaseDevice();
  saveDeviceCopy(['k'], 1);
  expect(storedKeys()).toEqual([]);

  localStorage.setItem(keyOf(['k']), JSON.stringify({ data: 1, savedAt: Date.now() }));
  expect(readDeviceCopy(['k'])).toBeUndefined();
  expect(localStorage.getItem(keyOf(['k']))).not.toBeNull();
});

test('claiming the device stores the viewer copy, and a tab that holds it can save and read data copies', () => {
  releaseDevice();
  claimDevice({ id: 7, username: 'ada' });

  expect(JSON.parse(localStorage.getItem(viewerKey)).data).toEqual({ id: 7, username: 'ada' });
  expect(deviceViewer()).toEqual({ id: 7, username: 'ada' });
  saveDeviceCopy(['k'], 'v');
  expect(readDeviceCopy(['k'])?.data).toBe('v');
});

test('a fresh page reads no copy until deviceViewer adopts the stored viewer, then reads them', () => {
  saveDeviceCopy(['k'], 'v');

  const boot = loadAs(undefined);
  expect(boot.readDeviceCopy(['k'])).toBeUndefined();
  expect(boot.deviceViewer()).toEqual({ id: 7, username: 'ada' });
  expect(boot.readDeviceCopy(['k'])?.data).toBe('v');
});

test('a claim by a second viewer while another holds the device neither takes it over nor touches its copies', () => {
  saveDeviceCopy(['k'], 'seven');

  claimDevice({ id: 8, username: 'bo' });

  expect(JSON.parse(localStorage.getItem(viewerKey)).data.id).toBe(7);
  expect(storedKeys()).toEqual([keyOf(['k']), viewerKey].sort());
  saveDeviceCopy(['j'], 'eight');
  expect(readDeviceCopy(['k'])).toBeUndefined();
  expect(readDeviceCopy(['j'])).toBeUndefined();
  expect(storedKeys()).toEqual([keyOf(['k']), viewerKey].sort());
});

test('a tab still signed in as a viewer the device no longer names cannot write or read its copies, even after another viewer claims it', () => {
  saveDeviceCopy(['k'], 'seven');
  let staleTab;
  jest.isolateModules(() => { staleTab = require('./deviceCopy'); });
  expect(staleTab.deviceViewer()).toEqual({ id: 7, username: 'ada' });
  expect(staleTab.readDeviceCopy(['k'])?.data).toBe('seven');

  releaseDevice(); // the first tab logs out
  expect(storedKeys()).toEqual([]);
  staleTab.saveDeviceCopy(['k'], 'seven-again');
  expect(storedKeys()).toEqual([]);

  claimDevice({ id: 9, username: 'cy' }); // a second viewer signs in
  saveDeviceCopy(['k'], 'nine');
  expect(staleTab.readDeviceCopy(['k'])).toBeUndefined();
  staleTab.saveDeviceCopy(['k'], 'seven');
  expect(JSON.parse(localStorage.getItem(keyOf(['k']))).data).toBe('nine');
});

test('releasing the device removes every build\'s copies and leaves unrelated keys', () => {
  localStorage.setItem('ee:device:zz:["k"]', JSON.stringify({ data: 1, savedAt: Date.now() }));
  localStorage.setItem('ee:device:zz:viewer', JSON.stringify({ data: { id: 3 }, savedAt: Date.now() }));
  localStorage.setItem('endzone_session_hint', '1');

  releaseDevice();

  expect(storedKeys()).toEqual(['endzone_session_hint']);
});

test('removing every data copy keeps the viewer copy, and a data copy can be saved afterwards', () => {
  saveDeviceCopy(['a'], 1);
  saveDeviceCopy(['b'], 2);

  removeDeviceCopies([]);
  expect(storedKeys()).toEqual([viewerKey]);

  saveDeviceCopy(['c'], 3);
  expect(readDeviceCopy(['c'])?.data).toBe(3);
});

test('a copy dated in the future is not usable and is removed', () => {
  localStorage.setItem(keyOf(['future']), JSON.stringify({ data: 'x', savedAt: Date.now() + 60 * 1000 }));

  expect(readDeviceCopy(['future'])).toBeUndefined();
  expect(localStorage.getItem(keyOf(['future']))).toBeNull();
});

test('a viewer copy older than the max age names no viewer and is removed', () => {
  jest.advanceTimersByTime(DEVICE_COPY_MAX_AGE_MS + 1);

  expect(deviceViewer()).toBeUndefined();
  expect(localStorage.getItem(viewerKey)).toBeNull();
});

test('a claim that finds no viewer copy removes the data copies already on the device', () => {
  releaseDevice();
  localStorage.setItem(keyOf(['league', '7']), JSON.stringify({ data: 'orphan', savedAt: Date.now() }));

  claimDevice({ id: 7 });

  expect(localStorage.getItem(keyOf(['league', '7']))).toBeNull();
  expect(readDeviceCopy(['league', '7'])).toBeUndefined();
});

test('a claim by the viewer already on the device keeps its data copies', () => {
  saveDeviceCopy(['league', '7'], 'copy');

  claimDevice({ id: 7, username: 'ada' });

  expect(readDeviceCopy(['league', '7'])?.data).toBe('copy');
});

test('a refused write removes the data copies but keeps the viewer copy, then stores the new copy', () => {
  saveDeviceCopy(['old'], 'x');
  jest.spyOn(Storage.prototype, 'setItem')
    .mockImplementationOnce(() => { throw new Error('QuotaExceededError'); });

  saveDeviceCopy(['new'], 'y');

  expect(localStorage.getItem(viewerKey)).not.toBeNull();
  expect(readDeviceCopy(['old'])).toBeUndefined();
  expect(readDeviceCopy(['new'])?.data).toBe('y');
});

describe('another tab ends the session', () => {
  test('B1 a tab whose session another tab ended keeps nothing new on the device, and reads nothing', () => {
    const tab = loadAsHolding(undefined);
    tab.saveDeviceCopy(['k'], 1);
    expect(tab.readDeviceCopy(['k'])?.data).toBe(1);
    endSessionElsewhere();

    tab.saveDeviceCopy(['k'], 2);

    expect(tab.readDeviceCopy(['k'])).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(keyOf(['k']))).data).toBe(1);
  });

  test('B2 once barred, a claim writes no viewer copy even into an empty device', () => {
    const tab = loadAsHolding(undefined);
    endSessionElsewhere();
    localStorage.clear(); // the other tab's release

    tab.claimDevice({ id: 7 });

    expect(localStorage.getItem(viewerKey)).toBeNull();
  });

  test('B3 a barred tab stays barred through a release, and only its own session lifts the bar', () => {
    const tab = loadAsHolding(undefined);
    endSessionElsewhere();

    tab.releaseDevice();
    tab.claimDevice({ id: 9 });
    expect(localStorage.getItem(viewerKey)).toBeNull();

    tab.startDeviceSession();
    tab.claimDevice({ id: 9 });
    tab.saveDeviceCopy(['k'], 'nine');

    expect(JSON.parse(localStorage.getItem(viewerKey)).data.id).toBe(9);
    expect(tab.readDeviceCopy(['k'])?.data).toBe('nine');
  });

  test("B6 starting a session removes another viewer's copies of every build, as a release does", () => {
    saveDeviceCopy(['k'], 'seven');
    localStorage.setItem('ee:device:zz:["k"]', JSON.stringify({ data: 1, savedAt: Date.now() }));
    localStorage.setItem('ee:device:zz:viewer', JSON.stringify({ data: { id: 3 }, savedAt: Date.now() }));
    localStorage.setItem('endzone_session_hint', '1');

    startDeviceSession();

    expect(storedKeys()).toEqual(['endzone_session_hint']);
  });

  test('B4 a storage event for another key, or the hint being set, leaves the tab holding the device', () => {
    const tab = loadAsHolding(undefined);
    window.dispatchEvent(new StorageEvent('storage', { key: 'some_other_key', newValue: null, oldValue: '1' }));
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_HINT_KEY, newValue: '1', oldValue: null }));

    tab.saveDeviceCopy(['k'], 'held');

    expect(tab.readDeviceCopy(['k'])?.data).toBe('held');
  });

  test('B5 a storage event with no key (the storage was cleared) bars the tab like the hint removal', () => {
    const tab = loadAsHolding(undefined);
    tab.saveDeviceCopy(['k'], 1);
    window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null, oldValue: null }));

    tab.saveDeviceCopy(['k'], 2);

    expect(tab.readDeviceCopy(['k'])).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(keyOf(['k']))).data).toBe(1);
  });
});

describe('a public copy belongs to no viewer (ADR 0075)', () => {
  const rows = [{ rank: 1, name: 'Josh Allen' }];
  const parts = ['rankings', 'ALL', 'latest'];

  test('with no viewer on the device, a public copy saves and reads back with its data and save time', () => {
    releaseDevice();

    savePublicCopy(parts, rows);

    expect(readPublicCopy(parts)).toEqual({ data: rows, savedAt: Date.now() });
  });

  test('a public copy never makes the page signed in, and is not read as a data copy', () => {
    releaseDevice();

    savePublicCopy(parts, rows);

    expect(deviceViewer()).toBeUndefined();
    expect(readDeviceCopy(['public', ...parts])).toBeUndefined();
  });

  test('a public copy older than the max age reads as undefined and is removed', () => {
    releaseDevice();
    savePublicCopy(['old'], 'x');
    jest.advanceTimersByTime(DEVICE_COPY_MAX_AGE_MS + 1);

    expect(readPublicCopy(['old'])).toBeUndefined();
    expect(localStorage.getItem(keyOf(['public', 'old']))).toBeNull();
  });

  test('releasing the device removes public copies with the rest', () => {
    savePublicCopy(parts, rows);

    releaseDevice();

    expect(storedKeys()).toEqual([]);
  });
});

describe('the viewer copy is bound to the session mark', () => {
  // A session that set the hint, claimed the device, and saved one data copy.
  const sessionWithCopy = () => {
    startDeviceSession(); // a login in this tab
    setSessionHint(true);
    claimDevice({ id: 7, username: 'ada' });
    saveDeviceCopy(['k'], 'v');
  };

  test('K1 a claim stores the session mark in the viewer copy, and data copies can be saved and read', () => {
    sessionWithCopy();

    expect(sessionMark()).not.toBeNull();
    expect(JSON.parse(localStorage.getItem(viewerKey)).mark).toBe(sessionMark());
    expect(readDeviceCopy(['k'])?.data).toBe('v');
  });

  test("K2 an old bundle's logout, which removes the hint, leaves nothing readable or writable on the device", () => {
    sessionWithCopy();
    localStorage.removeItem(SESSION_HINT_KEY);

    expect(readDeviceCopy(['k'])).toBeUndefined();
    saveDeviceCopy(['k'], 'w');
    expect(JSON.parse(localStorage.getItem(keyOf(['k']))).data).toBe('v');
    expect(loadAs(undefined).deviceViewer()).toBeUndefined();
  });

  test("K3 an old bundle's login, which writes the literal hint, leaves nothing readable or writable on the device", () => {
    sessionWithCopy();
    localStorage.setItem(SESSION_HINT_KEY, '1');

    expect(readDeviceCopy(['k'])).toBeUndefined();
    saveDeviceCopy(['k'], 'w');
    expect(JSON.parse(localStorage.getItem(keyOf(['k']))).data).toBe('v');
    expect(loadAs(undefined).deviceViewer()).toBeUndefined();
  });

  test("K4 a new session's mark leaves the earlier session's viewer copy unusable", () => {
    sessionWithCopy();
    setSessionHint(false);
    setSessionHint(true);

    expect(loadAs(undefined).deviceViewer()).toBeUndefined();
  });

  test("K5 after an old bundle's logout, a claim starts clean: the new viewer owns the device and the earlier viewer's copies are gone", () => {
    sessionWithCopy();
    localStorage.removeItem(SESSION_HINT_KEY);
    setSessionHint(true);

    claimDevice({ id: 9 });

    expect(JSON.parse(localStorage.getItem(viewerKey)).data.id).toBe(9);
    expect(JSON.parse(localStorage.getItem(viewerKey)).mark).toBe(sessionMark());
    expect(localStorage.getItem(keyOf(['k']))).toBeNull();
  });

  test('K6 with no hint at all, a claim, a save and a read still work, with no mark on either', () => {
    releaseDevice();
    expect(sessionMark()).toBeNull();

    claimDevice({ id: 7 });
    saveDeviceCopy(['k'], 'v');

    expect(JSON.parse(localStorage.getItem(viewerKey)).mark).toBeNull();
    expect(readDeviceCopy(['k'])?.data).toBe('v');
  });

  test("K7 a claim made while the hint is an older bundle's literal '1' writes no viewer copy, and no data copy can be saved", () => {
    releaseDevice();
    localStorage.setItem(SESSION_HINT_KEY, '1');

    claimDevice({ id: 7 });
    saveDeviceCopy(['k'], 'v');

    expect(localStorage.getItem(viewerKey)).toBeNull();
    expect(localStorage.getItem(keyOf(['k']))).toBeNull();
  });
});
