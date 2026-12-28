import {
  invalidate,
  isFresh,
  load,
  patchResource,
  persistKey,
  read,
  serializeKey,
  setResource,
  subscribe,
} from './resourceCache';
import { claimDevice, deviceViewer, readDeviceCopy, releaseDevice, saveDeviceCopy } from './deviceCopy';

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-08-20T12:00:00Z'));
  invalidate(undefined, { reload: false });
});

afterEach(() => {
  invalidate(undefined, { reload: false });
  jest.useRealTimers();
});

// --- keys ---

test('a key is its stringified elements, so equivalent keys are one entry', () => {
  expect(serializeKey(['league', 7])).toBe(serializeKey(['league', '7']));
  expect(serializeKey(['league', 7])).not.toBe(serializeKey(['league', 70]));
});

test('a null or undefined element is omitted, so "no season" is the shorter key', () => {
  expect(serializeKey(['pickem-standings', 7, null])).toBe(serializeKey(['pickem-standings', 7]));
  expect(serializeKey(['pickem-standings', 7, undefined])).toBe(serializeKey(['pickem-standings', 7]));
  expect(serializeKey(['pickem-standings', 7, 0])).not.toBe(serializeKey(['pickem-standings', 7]));
});

test('a serialized key is itself a key, so hooks can carry the string around', () => {
  const serialized = serializeKey(['league', 7]);
  setResource(serialized, { league: { id: 7 } });
  expect(read(['league', 7]).data).toEqual({ league: { id: 7 } });
  invalidate(serialized);
  expect(read(['league', 7])).toBeUndefined();
});

// --- in-flight sharing, freshness ---

test('concurrent callers on one key share a single request', async () => {
  const pending = deferred();
  const fetcher = jest.fn(() => pending.promise);

  const first = load(['league', 7], fetcher);
  const second = load(['league', '7'], fetcher);

  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(second).toBe(first);

  pending.resolve({ id: 7 });
  await expect(first).resolves.toEqual({ id: 7 });
  expect(read(['league', 7]).data).toEqual({ id: 7 });
});

test('an entry is fresh until the ttl elapses, and never while a request is in flight', async () => {
  const pending = deferred();
  const promise = load(['league', 7], () => pending.promise);
  expect(isFresh(read(['league', 7]), 60000)).toBe(false);

  pending.resolve({ id: 7 });
  await promise;

  expect(isFresh(read(['league', 7]), 60000)).toBe(true);
  jest.advanceTimersByTime(59999);
  expect(isFresh(read(['league', 7]), 60000)).toBe(true);
  jest.advanceTimersByTime(2);
  expect(isFresh(read(['league', 7]), 60000)).toBe(false);
  expect(isFresh(undefined, 60000)).toBe(false);
});

test('a reload keeps the previous data readable until the new response lands', async () => {
  await load(['league', 7], () => Promise.resolve('first'));

  const pending = deferred();
  const promise = load(['league', 7], () => pending.promise);
  expect(read(['league', 7]).data).toBe('first');
  expect(read(['league', 7]).fetchedAt).toBeNull();

  pending.resolve('second');
  await promise;
  expect(read(['league', 7]).data).toBe('second');
});

// --- generation guard ---

test('a response in flight at invalidation neither repopulates the store nor is lost to its caller', async () => {
  const pending = deferred();
  const promise = load(['league', 7], () => pending.promise);

  invalidate(['league', 7]); // a logout or a save landing mid-fetch

  pending.resolve({ id: 7, name: 'Previous session row' });
  await expect(promise).resolves.toEqual({ id: 7, name: 'Previous session row' });
  expect(read(['league', 7])).toBeUndefined();
});

test('a request that started before setResource cannot overwrite what was written', async () => {
  const pending = deferred();
  const promise = load(['league', 7], () => pending.promise);

  setResource(['league', 7], { league: { id: 7, name: 'Written' } });

  pending.resolve({ league: { id: 7, name: 'Stale response' } });
  await promise;
  expect(read(['league', 7]).data).toEqual({ league: { id: 7, name: 'Written' } });
});

test('a failure is never cached, so the next caller is free to try again', async () => {
  const failure = new Error('database is down');
  const promise = load(['league', 7], () => Promise.reject(failure));

  await expect(promise).rejects.toBe(failure);
  expect(read(['league', 7])).toBeUndefined();

  await load(['league', 7], () => Promise.resolve({ id: 7 }));
  expect(read(['league', 7]).data).toEqual({ id: 7 });
});

// --- write-through ---

test('setResource stores fresh data and notifies only subscribers on that exact key', () => {
  const onExact = jest.fn();
  const onSibling = jest.fn();
  const onPrefix = jest.fn();
  const unsubscribes = [
    subscribe(['league', 7], onExact),
    subscribe(['league', 8], onSibling),
    subscribe(['league'], onPrefix),
  ];

  setResource(['league', 7], { league: { id: 7 } });

  expect(onExact).toHaveBeenCalledWith({ type: 'set', data: { league: { id: 7 } } });
  expect(onSibling).not.toHaveBeenCalled();
  expect(onPrefix).not.toHaveBeenCalled();
  expect(isFresh(read(['league', 7]), 60000)).toBe(true);

  unsubscribes.forEach((unsubscribe) => unsubscribe());
});

// --- invalidation ---

test('invalidate matches the prefix element by element, never as a string', async () => {
  await load(['pickem-standings', 7, 2026], () => Promise.resolve('7/2026'));
  await load(['pickem-standings', 7], () => Promise.resolve('7/current'));
  await load(['pickem-standings', 70, 2026], () => Promise.resolve('70/2026'));
  await load(['league', 7], () => Promise.resolve('league 7'));

  invalidate(['pickem-standings', 7]);

  expect(read(['pickem-standings', 7, 2026])).toBeUndefined();
  expect(read(['pickem-standings', 7])).toBeUndefined();
  expect(read(['pickem-standings', 70, 2026]).data).toBe('70/2026');
  expect(read(['league', 7]).data).toBe('league 7');
});

test('a one-element prefix clears every entry under it', async () => {
  await load(['league', 7], () => Promise.resolve('seven'));
  await load(['league', 8], () => Promise.resolve('eight'));
  await load(['pickem-standings', 7], () => Promise.resolve('standings'));

  invalidate(['league']);

  expect(read(['league', 7])).toBeUndefined();
  expect(read(['league', 8])).toBeUndefined();
  expect(read(['pickem-standings', 7]).data).toBe('standings');
});

test('invalidate with no prefix clears everything', async () => {
  await load(['league', 7], () => Promise.resolve('seven'));
  await load(['pickem-standings', 7, 2026], () => Promise.resolve('standings'));
  await load(['pickem-settings', 7], () => Promise.resolve('settings'));

  invalidate();

  expect(read(['league', 7])).toBeUndefined();
  expect(read(['pickem-standings', 7, 2026])).toBeUndefined();
  expect(read(['pickem-settings', 7])).toBeUndefined();
});

test('invalidate tells matching subscribers to reload', async () => {
  const listener = jest.fn();
  const other = jest.fn();
  const unsubscribeListener = subscribe(['pickem-standings', 7, 2026], listener);
  const unsubscribeOther = subscribe(['pickem-standings', 8, 2026], other);

  invalidate(['pickem-standings', 7]);

  // The subscriber is reached even though it had no entry to drop.
  expect(listener).toHaveBeenCalledWith({ type: 'invalidate' });
  expect(other).not.toHaveBeenCalled();

  unsubscribeListener();
  unsubscribeOther();
  invalidate(['pickem-standings', 7]);
  expect(listener).toHaveBeenCalledTimes(1);
});

test('reload: false forgets everything and notifies nobody (a session drop)', async () => {
  await load(['league', 7], () => Promise.resolve('seven'));
  const listener = jest.fn();
  const unsubscribe = subscribe(['league', 7], listener);

  invalidate(undefined, { reload: false });

  expect(read(['league', 7])).toBeUndefined();
  expect(listener).not.toHaveBeenCalled();
  unsubscribe();
});

// --- live patches (a score event moves the rows a reader holds) ---

const setV = (v) => (rows) => rows.map((row) => ({ ...row, v }));

test('patchResource rewrites a settled entry for every mount on that key and keeps its fetchedAt', () => {
  setResource(['k', 1], [{ id: 1, v: 'a' }]);
  const onExact = jest.fn();
  const unsubscribe = subscribe(['k', 1], onExact);
  const fetchedAt = read(['k', 1]).fetchedAt;

  jest.advanceTimersByTime(5000);
  patchResource(['k', 1], setV('b'));

  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'b' }]);
  expect(read(['k', 1]).fetchedAt).toBe(fetchedAt);
  expect(onExact).toHaveBeenCalledTimes(1);
  expect(onExact).toHaveBeenCalledWith({ type: 'set', data: [{ id: 1, v: 'b' }] });
  unsubscribe();
});

test('a patch on a request in flight lands on its response in arrival order, and the queue stays on its key', async () => {
  const pending = deferred();
  const promise = load(['k', 1], () => pending.promise);
  const other = deferred();
  const otherPromise = load(['k', 2], () => other.promise);
  const onExact = jest.fn();
  const unsubscribe = subscribe(['k', 1], onExact);

  patchResource(['k', 1], setV('x'), { queue: true });
  patchResource(['k', 1], setV('y'), { queue: true });
  jest.advanceTimersByTime(1000);
  // The other key lands first: it must not take key 1's queue.
  other.resolve([{ id: 1, v: 'a' }]);
  await otherPromise;
  expect(read(['k', 2]).data).toEqual([{ id: 1, v: 'a' }]);

  pending.resolve([{ id: 1, v: 'a' }]);
  await promise;

  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'y' }]);
  expect(read(['k', 1]).fetchedAt).toBe(Date.now());
  expect(read(['k', 1]).promise).toBeNull();
  expect(onExact).toHaveBeenCalledTimes(1);
  expect(onExact).toHaveBeenCalledWith({ type: 'set', data: [{ id: 1, v: 'y' }] });

  unsubscribe();
});

test('patchResource on a key nothing has read is a no-op: no entry, and the transform never runs', () => {
  const transform = jest.fn();

  expect(() => patchResource(['k', 9], transform)).not.toThrow();
  expect(read(['k', 9])).toBeUndefined();
  expect(transform).not.toHaveBeenCalled();
});

test('a queued patch dies with its entry when the key is invalidated before the response lands', async () => {
  const pending = deferred();
  const stale = load(['k', 1], () => pending.promise);
  patchResource(['k', 1], setV('x'), { queue: true });

  invalidate(['k', 1]);
  pending.resolve([{ id: 1, v: 'a' }]);
  await stale;
  expect(read(['k', 1])).toBeUndefined();

  await load(['k', 1], () => Promise.resolve([{ id: 1, v: 'a' }]));
  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'a' }]);
});

test('a patch without the option on a key with a request in flight is dropped', async () => {
  const pending = deferred();
  const promise = load(['k', 1], () => pending.promise);
  const onExact = jest.fn();
  const unsubscribe = subscribe(['k', 1], onExact);
  const transform = jest.fn(setV('x'));

  patchResource(['k', 1], transform);
  pending.resolve([{ id: 1, v: 'a' }]);
  await promise;

  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'a' }]);
  expect(transform).not.toHaveBeenCalled();
  expect(onExact).not.toHaveBeenCalled();
  unsubscribe();
});

test('a queued transform that throws skips its one event, and the entry still settles', async () => {
  const pending = deferred();
  const promise = load(['k', 1], () => pending.promise);
  const onExact = jest.fn();
  const unsubscribe = subscribe(['k', 1], onExact);

  patchResource(['k', 1], () => { throw new Error('malformed event'); }, { queue: true });
  patchResource(['k', 1], setV('y'), { queue: true });
  pending.resolve([{ id: 1, v: 'a' }]);
  await promise;

  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'y' }]);
  expect(read(['k', 1]).promise).toBeNull();
  expect(onExact).toHaveBeenCalledWith({ type: 'set', data: [{ id: 1, v: 'y' }] });
  unsubscribe();
});

test('setResource drops a queued patch: the write is what the key holds once the request lands', async () => {
  const pending = deferred();
  const promise = load(['k', 1], () => pending.promise);
  const transform = jest.fn(setV('x'));
  patchResource(['k', 1], transform, { queue: true });

  setResource(['k', 1], [{ id: 1, v: 'written' }]);
  pending.resolve([{ id: 1, v: 'a' }]);
  await promise;

  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'written' }]);
  expect(transform).not.toHaveBeenCalled();
});

test('a queued patch dies with a rejected request, and the next load stores the plain response', async () => {
  const pending = deferred();
  const failing = load(['k', 1], () => pending.promise);
  patchResource(['k', 1], setV('x'), { queue: true });

  pending.reject(new Error('database is down'));
  await expect(failing).rejects.toThrow('database is down');
  expect(read(['k', 1])).toBeUndefined();

  await load(['k', 1], () => Promise.resolve([{ id: 1, v: 'a' }]));
  expect(read(['k', 1]).data).toEqual([{ id: 1, v: 'a' }]);
});

// --- device copy (ADR 0074): a persisted read's response survives a page reload ---

// A page reload: a fresh store over the same localStorage, and the boot path that adopts the device's viewer.
const reloadPage = () => {
  jest.resetModules();
  const store = require('./resourceCache');
  require('./deviceCopy').deviceViewer();
  return store;
};

describe('device copy', () => {
  beforeEach(() => {
    localStorage.clear();
    claimDevice({ id: 7 });
  });

  afterEach(() => {
    releaseDevice();
    invalidate(undefined, { reload: false });
  });

  test('a load that asks for persist saves its response, and a plain load saves nothing', async () => {
    await load(['k', 1], () => Promise.resolve({ rows: [1] }), { persist: true });
    expect(readDeviceCopy(['k', '1']).data).toEqual({ rows: [1] });

    await load(['plain', 1], () => Promise.resolve({ rows: [1] }));
    expect(readDeviceCopy(['plain', '1'])).toBeUndefined();
  });

  test('the store never holds device data: after a reload a key reads as empty, while a mount that asks can read its copy', async () => {
    await load(['k', 1], () => Promise.resolve({ rows: [1] }), { persist: true });

    const page = reloadPage();

    expect(page.read(['k', 1])).toBeUndefined();
    expect(page.deviceCopyOf(['k', 1])).toEqual({ data: { rows: [1] }, savedAt: Date.now() });
  });

  test('a persist load that joins a load already in flight saves the copy when that load lands', async () => {
    const pending = deferred();
    const first = load(['k', 1], () => pending.promise);
    const fetcher = jest.fn();

    expect(load(['k', 1], fetcher, { persist: true })).toBe(first);
    expect(fetcher).not.toHaveBeenCalled();
    pending.resolve({ rows: [1] });
    await first;

    expect(readDeviceCopy(['k', '1']).data).toEqual({ rows: [1] });
  });

  test('persistKey saves a settled entry now, saves a pending one when it lands, and does nothing for a key with no entry', async () => {
    await load(['settled', 1], () => Promise.resolve({ rows: [1] }));
    persistKey(['settled', 1]);
    expect(readDeviceCopy(['settled', '1'])?.data).toEqual({ rows: [1] });

    const pending = deferred();
    const promise = load(['pending', 1], () => pending.promise);
    persistKey(['pending', 1]);
    expect(readDeviceCopy(['pending', '1'])).toBeUndefined();
    pending.resolve({ rows: [2] });
    await promise;
    expect(readDeviceCopy(['pending', '1'])?.data).toEqual({ rows: [2] });

    persistKey(['nothing', 1]);
    expect(readDeviceCopy(['nothing', '1'])).toBeUndefined();
  });

  test('setResource keeps the copy of a persist entry current, saves one for a new persist key, and removes the copy of a key that did not opt in', async () => {
    await load(['k', 1], () => Promise.resolve({ rows: [1] }), { persist: true });
    setResource(['k', 1], { rows: [2] });
    expect(readDeviceCopy(['k', '1']).data).toEqual({ rows: [2] });

    setResource(['v'], { id: 1 }, { persist: true });
    expect(readDeviceCopy(['v']).data).toEqual({ id: 1 });

    setResource(['plain'], { x: 1 });
    expect(readDeviceCopy(['plain'])).toBeUndefined();

    const page = reloadPage();
    await page.load(['k', 1], () => Promise.resolve({ rows: [3] }));
    page.setResource(['k', 1], { rows: [4] });
    expect(readDeviceCopy(['k', '1'])).toBeUndefined();
  });

  test('patchResource keeps the copy of a settled persist entry current, and a patch queued during a persist load lands in the copy', async () => {
    await load(['k', 1], () => Promise.resolve([{ id: 1, v: 'a' }]), { persist: true });
    patchResource(['k', 1], setV('b'));
    expect(readDeviceCopy(['k', '1']).data).toEqual([{ id: 1, v: 'b' }]);

    const pending = deferred();
    const promise = load(['k', 1], () => pending.promise, { persist: true });
    patchResource(['k', 1], setV('x'), { queue: true });
    pending.resolve([{ id: 1, v: 'a' }]);
    await promise;

    expect(readDeviceCopy(['k', '1']).data).toEqual([{ id: 1, v: 'x' }]);
  });

  test('patchResource on a settled entry that did not opt in removes its copy', async () => {
    await load(['k', 1], () => Promise.resolve([{ id: 1, v: 'a' }]), { persist: true });

    const page = reloadPage();
    await page.load(['k', 1], () => Promise.resolve([{ id: 1, v: 'a' }]));
    page.patchResource(['k', 1], setV('b'));

    expect(readDeviceCopy(['k', '1'])).toBeUndefined();
  });

  test('invalidate removes the copies it covers; with no prefix every copy goes, with or without reload, and the viewer copy stays', async () => {
    await load(['k', 1], () => Promise.resolve('one'), { persist: true });
    await load(['k', 2], () => Promise.resolve('two'), { persist: true });

    invalidate(['k', 1]);
    expect(readDeviceCopy(['k', '1'])).toBeUndefined();
    expect(readDeviceCopy(['k', '2']).data).toBe('two');

    invalidate();
    expect(readDeviceCopy(['k', '2'])).toBeUndefined();
    expect(deviceViewer()).toEqual({ id: 7 });

    await load(['k', 3], () => Promise.resolve('three'), { persist: true });
    invalidate(undefined, { reload: false });
    expect(readDeviceCopy(['k', '3'])).toBeUndefined();
  });

  test('a persist load still in flight when its key is invalidated saves no copy', async () => {
    const pending = deferred();
    const promise = load(['k', 1], () => pending.promise, { persist: true });

    invalidate(['k', 1]);
    pending.resolve({ rows: [1] });
    await promise;

    expect(readDeviceCopy(['k', '1'])).toBeUndefined();
  });

  test('a reload refused with a 4xx drops the copy; a 5xx, a rate limit or a network failure keeps it', async () => {
    const copyAfterReloadFailing = async (failure) => {
      saveDeviceCopy(['k', '1'], { rows: [1] });
      const promise = reloadPage().load(['k', 1], () => Promise.reject(failure), { persist: true });
      await expect(promise).rejects.toBe(failure);
      return readDeviceCopy(['k', '1'])?.data;
    };

    expect(await copyAfterReloadFailing({ response: { status: 403 } })).toBeUndefined();
    expect(await copyAfterReloadFailing({ response: { status: 503 } })).toEqual({ rows: [1] });
    expect(await copyAfterReloadFailing({ response: { status: 429 } })).toEqual({ rows: [1] });
    expect(await copyAfterReloadFailing(new Error('Network Error'))).toEqual({ rows: [1] });
  });

  test('with no claim on the device a persist load writes nothing', async () => {
    releaseDevice();

    await load(['k', 1], () => Promise.resolve({ rows: [1] }), { persist: true });

    expect(localStorage.length).toBe(0);
  });
});
