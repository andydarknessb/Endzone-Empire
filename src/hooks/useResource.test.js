import { useEffect } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import apiClient from '../api/apiClient';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../lib/deviceCopy';
import { invalidate, read, setResource } from '../lib/resourceCache';
import { useResource } from './useResource';

jest.mock('../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const TTL = 60000;

// One generic resource stands in for every adapter: the hook knows nothing
// about leagues or standings, only about a key, a url and a ttl.
const renderThing = (initialId) => renderHook(
  ({ id }) => useResource(id == null ? null : ['thing', id], `/api/thing/${id}`, { ttl: TTL }),
  { initialProps: { id: initialId } }
);

const pending = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

beforeEach(() => {
  invalidate(undefined, { reload: false });
  apiClient.get.mockReset();
});

afterEach(() => {
  invalidate(undefined, { reload: false });
  jest.restoreAllMocks(); // the ttl test spies on Date.now; never let a failure leak it
  jest.clearAllMocks();
});

test('fetches on mount, and data and loading settle in the same tick', async () => {
  apiClient.get.mockResolvedValue({ data: { name: 'first' } });
  const renders = [];
  const { result } = renderHook(() => {
    const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL });
    renders.push({ data: resource.data, loading: resource.loading });
    return resource;
  });

  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.data).toEqual({ name: 'first' });
  expect(apiClient.get).toHaveBeenCalledWith('/api/thing/1');
  // The mount shows two states and no third: asking, then answered. No render
  // carries the answer while still claiming to be loading it, and none drops
  // the spinner before the answer is there.
  const seen = renders.map(({ data, loading }) => `${data ? 'data' : 'none'}/${loading ? 'loading' : 'settled'}`);
  expect(Array.from(new Set(seen))).toEqual(['none/loading', 'data/settled']);
});

test('a later mount on a cached key reports when the entry was fetched, not when it mounted', async () => {
  apiClient.get.mockResolvedValue({ data: { name: 'first' } });
  const { result: first } = renderThing(1);
  await waitFor(() => expect(first.current.loading).toBe(false));
  const { fetchedAt } = read(['thing', 1]);
  expect(typeof fetchedAt).toBe('number');
  expect(first.current.fetchedAt).toBe(fetchedAt);

  jest.spyOn(Date, 'now').mockReturnValue(fetchedAt + 10000);
  const { result: second } = renderThing(1);
  expect(second.current.fetchedAt).toBe(fetchedAt);
});

test('a mount that joins another mount\'s reload reports the time the data it shows was fetched', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
  apiClient.get.mockResolvedValueOnce({ data: { name: 'first' } });
  const { result: lastVisit, unmount: leaveFirst } = renderThing(1);
  await waitFor(() => expect(lastVisit.current.loading).toBe(false));
  leaveFirst();

  // Ten minutes on, one mount starts the reload and leaves while it is out.
  clock.mockReturnValue(601000);
  const reload = pending();
  apiClient.get.mockReturnValueOnce(reload.promise);
  renderThing(1).unmount();

  const { result: joined } = renderThing(1);
  expect(joined.current.data).toEqual({ name: 'first' });
  expect(joined.current.loading).toBe(true);
  expect(joined.current.fetchedAt).toBe(1000);
  expect(apiClient.get).toHaveBeenCalledTimes(2);

  await act(async () => { reload.resolve({ data: { name: 'second' } }); });
  expect(joined.current.data).toEqual({ name: 'second' });
  expect(joined.current.fetchedAt).toBe(601000);
});

test('a null key never fetches and never loads', async () => {
  const { result } = renderThing(null);

  expect(result.current.loading).toBe(false);
  expect(result.current.data).toBeNull();
  await act(async () => { await result.current.refetch(); });
  expect(apiClient.get).not.toHaveBeenCalled();
});

test('concurrent mounts on one key share a single request', async () => {
  const first = pending();
  apiClient.get.mockReturnValue(first.promise);

  const { result: a } = renderThing(1);
  const { result: b } = renderThing(1);

  expect(apiClient.get).toHaveBeenCalledTimes(1);
  await act(async () => { first.resolve({ data: 'shared' }); });
  expect(a.current.data).toBe('shared');
  expect(b.current.data).toBe('shared');
});

test('a fresh entry answers a later mount with no request at all', async () => {
  apiClient.get.mockResolvedValue({ data: 'cached' });
  const { result, unmount } = renderThing(1);
  await waitFor(() => expect(result.current.loading).toBe(false));
  unmount();
  apiClient.get.mockClear();

  const { result: second } = renderThing(1);

  expect(second.current.loading).toBe(false);
  expect(second.current.data).toBe('cached');
  expect(apiClient.get).not.toHaveBeenCalled();
});

// Effects run in call order, so `change` lands after the hook's render read and
// before its subscription exists: only its load effect can see it.
const renderWithChangeInMountCommit = (change, options) => renderHook(() => {
  useEffect(change, []);
  return useResource(['thing', 1], '/api/thing/1', options);
});

test('an entry written in the commit that mounts the hook answers it with no request', () => {
  const { result } = renderWithChangeInMountCommit(() => { setResource(['thing', 1], 'written in this commit'); }, { ttl: TTL });

  expect(result.current.data).toBe('written in this commit');
  expect(result.current.loading).toBe(false);
  expect(apiClient.get).not.toHaveBeenCalled();
});

test('with no ttl, an entry written in the commit that mounts the hook shows while its load runs', () => {
  apiClient.get.mockReturnValue(new Promise(() => {}));

  const { result } = renderWithChangeInMountCommit(() => { setResource(['thing', 1], 'written in this commit'); });

  expect(result.current.data).toBe('written in this commit');
  expect(result.current.loading).toBe(true);
  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

test('a session drop in the commit that mounts the hook clears the row its render showed', () => {
  setResource(['thing', 1], 'the previous account row');
  apiClient.get.mockReturnValue(new Promise(() => {}));

  const { result } = renderWithChangeInMountCommit(() => { invalidate(undefined, { reload: false }); }, { ttl: TTL });

  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);
});

test('an entry past its ttl is fetched again', async () => {
  const now = jest.spyOn(Date, 'now');
  now.mockReturnValue(1000000);
  apiClient.get.mockResolvedValue({ data: 'stale' });
  const { result, unmount } = renderThing(1);
  await waitFor(() => expect(result.current.loading).toBe(false));
  unmount();

  now.mockReturnValue(1000000 + TTL + 1);
  apiClient.get.mockResolvedValue({ data: 'refreshed' });
  const { result: second } = renderThing(1);

  expect(second.current.loading).toBe(true);
  await waitFor(() => expect(second.current.data).toBe('refreshed'));
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});

test('refetch() bypasses the cache and its promise resolves once the data is on screen', async () => {
  apiClient.get.mockResolvedValue({ data: 'first' });
  const { result } = renderThing(1);
  await waitFor(() => expect(result.current.loading).toBe(false));

  apiClient.get.mockResolvedValue({ data: 'second' });
  await act(async () => { await result.current.refetch(); });

  // No waitFor here on purpose: awaiting refetch has to be enough.
  expect(result.current.data).toBe('second');
  expect(result.current.loading).toBe(false);
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});

test('a sibling mount on the same key reloads from the one request a refetch starts', async () => {
  apiClient.get.mockResolvedValue({ data: 'first' });
  const { result: a } = renderThing(1);
  const { result: b } = renderThing(1);
  await waitFor(() => expect(a.current.loading).toBe(false));
  await waitFor(() => expect(b.current.loading).toBe(false));
  expect(apiClient.get).toHaveBeenCalledTimes(1);

  apiClient.get.mockResolvedValue({ data: 'second' });
  await act(async () => { await a.current.refetch(); });

  expect(apiClient.get).toHaveBeenCalledTimes(2);
  expect(a.current.data).toBe('second');
  expect(b.current.data).toBe('second');
});

test('refetch() while a request is in flight cuts a new one, and the older response never lands', async () => {
  const first = pending();
  apiClient.get.mockReturnValueOnce(first.promise);
  const { result } = renderThing(1);
  expect(apiClient.get).toHaveBeenCalledTimes(1);

  // refetch means "at least as fresh as now": a response already on the wire
  // may predate whatever just changed, so it is superseded, not reused.
  const second = pending();
  apiClient.get.mockReturnValueOnce(second.promise);
  let refetched;
  act(() => { refetched = result.current.refetch(); });
  expect(apiClient.get).toHaveBeenCalledTimes(2);

  await act(async () => { first.resolve({ data: 'old' }); });
  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);

  await act(async () => { second.resolve({ data: 'new' }); await refetched; });
  expect(result.current.data).toBe('new');
  expect(result.current.loading).toBe(false);
  expect(read(['thing', 1]).data).toBe('new');
});

test('switching keys never leaves the data of the key just left on screen', async () => {
  apiClient.get.mockImplementation((url) => (
    url.endsWith('/1') ? Promise.resolve({ data: 'one' }) : new Promise(() => {})
  ));
  const { result, rerender } = renderThing(1);
  await waitFor(() => expect(result.current.data).toBe('one'));

  rerender({ id: 2 });

  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);
});

// The test above reads after effects flush, so it cannot see this: a reader's
// own effects run in the first commit on a new key, and act on what it reports
// there (the Players page read /api/players twice from that one commit).
test.each([
  ['no key to an uncached key', null, 2, { data: null, loading: true, error: null }],
  ['a loaded key to an uncached key', 1, 2, { data: null, loading: true, error: null }],
  ['a loaded key to a fresh cached key', 1, 3, { data: 'three', loading: false, error: null }],
  ['a failed key to an uncached key', 4, 2, { data: null, loading: true, error: null }],
  ['a loaded key to a stale cached key', 1, 5, { data: 'five', loading: true, error: null }],
  ['a loaded key to no key', 1, null, { data: null, loading: false, error: null }],
  ['a failed key to no key', 4, null, { data: null, loading: false, error: null }],
])('the first commit after switching from %s reports the new key', async (_label, fromId, toId, want) => {
  const clock = jest.spyOn(Date, 'now');
  clock.mockReturnValue(1000000);
  setResource(['thing', 5], 'five');
  clock.mockReturnValue(1000000 + TTL + 1);
  setResource(['thing', 3], 'three');
  apiClient.get.mockImplementation((url) => {
    if (url.endsWith('/1')) return Promise.resolve({ data: 'one' });
    if (url.endsWith('/4')) return Promise.reject(new Error('boom'));
    return new Promise(() => {});
  });
  const commits = [];
  const { result, rerender } = renderHook(
    ({ id }) => {
      const value = useResource(id == null ? null : ['thing', id], `/api/thing/${id}`, { ttl: TTL });
      useEffect(() => { commits.push({ id, data: value.data, loading: value.loading, error: value.error }); });
      return value;
    },
    { initialProps: { id: fromId } }
  );
  await waitFor(() => expect(result.current.loading).toBe(false));

  rerender({ id: toId });

  expect(commits.find((commit) => commit.id === toId)).toEqual({ id: toId, ...want });
});

test('a response for a key the mount has left never lands', async () => {
  const late = pending();
  apiClient.get.mockImplementation((url) => (
    url.endsWith('/1') ? late.promise : Promise.resolve({ data: 'two' })
  ));
  const { result, rerender } = renderThing(1);
  expect(apiClient.get).toHaveBeenCalledTimes(1);

  rerender({ id: 2 });
  await waitFor(() => expect(result.current.data).toBe('two'));

  await act(async () => { late.resolve({ data: 'one, far too late' }); });

  expect(result.current.data).toBe('two');
  expect(result.current.loading).toBe(false);
});

test('moving to no key with a request in flight stops loading, and the response never lands', async () => {
  const late = pending();
  apiClient.get.mockReturnValue(late.promise);
  const { result, rerender } = renderThing(1);
  expect(result.current.loading).toBe(true);

  rerender({ id: null });

  expect(result.current.loading).toBe(false);
  await act(async () => { late.resolve({ data: 'one, far too late' }); });

  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(false);
});

test('a fresh entry on returning to a key supersedes the request still on the wire for it', async () => {
  const late = pending();
  apiClient.get.mockReturnValue(late.promise);
  const { result, rerender } = renderThing(1);

  rerender({ id: null });
  act(() => { setResource(['thing', 1], 'newer'); });
  rerender({ id: 1 });
  expect(result.current.data).toBe('newer');

  await act(async () => { late.resolve({ data: 'older' }); });

  expect(result.current.data).toBe('newer');
  expect(result.current.loading).toBe(false);
});

test('an older response never lands over the newer one that superseded it', async () => {
  const first = pending();
  const second = pending();
  apiClient.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { result } = renderThing(1);
  expect(apiClient.get).toHaveBeenCalledTimes(1);

  // A save landed while the first request was still out: the mount reloads.
  act(() => { invalidate(['thing', 1]); });
  expect(apiClient.get).toHaveBeenCalledTimes(2);

  await act(async () => { second.resolve({ data: 'after the save' }); });
  expect(result.current.data).toBe('after the save');

  await act(async () => { first.resolve({ data: 'before the save' }); });
  expect(result.current.data).toBe('after the save');
  expect(read(['thing', 1]).data).toBe('after the save');
});

test('invalidation reloads a mounted hook, keeping the current data until the new one lands', async () => {
  apiClient.get.mockResolvedValue({ data: 'before' });
  const { result } = renderThing(1);
  await waitFor(() => expect(result.current.loading).toBe(false));

  const next = pending();
  apiClient.get.mockReturnValueOnce(next.promise);
  act(() => { invalidate(['thing', 1]); });

  expect(apiClient.get).toHaveBeenCalledTimes(2);
  expect(result.current.data).toBe('before'); // stale-while-revalidate
  await act(async () => { next.resolve({ data: 'after' }); });
  expect(result.current.data).toBe('after');

  // Another key's invalidation is not this mount's business.
  act(() => { invalidate(['thing', 2]); });
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});

test('setResource reaches every mount on the key at once and supersedes a pending load', async () => {
  const inFlight = pending();
  apiClient.get.mockReturnValue(inFlight.promise);
  const { result: a } = renderThing(1);
  const { result: b } = renderThing(1);
  expect(a.current.loading).toBe(true);

  act(() => { setResource(['thing', 1], 'written through'); });

  expect(a.current.data).toBe('written through');
  expect(b.current.data).toBe('written through');
  expect(a.current.loading).toBe(false);
  expect(b.current.loading).toBe(false);

  await act(async () => { inFlight.resolve({ data: 'the request that lost' }); });
  expect(a.current.data).toBe('written through');
  expect(read(['thing', 1]).data).toBe('written through');
});

test('invalidate with reload: false puts no request on the wire from a mounted hook', async () => {
  apiClient.get.mockResolvedValue({ data: 'signed-in row' });
  const { result } = renderThing(1);
  await waitFor(() => expect(result.current.loading).toBe(false));

  act(() => { invalidate(undefined, { reload: false }); }); // a session drop

  expect(apiClient.get).toHaveBeenCalledTimes(1);
  expect(read(['thing', 1])).toBeUndefined();
});

test('a request in flight when the session is dropped still answers the mount that asked', async () => {
  const inFlight = pending();
  apiClient.get.mockReturnValue(inFlight.promise);
  const { result } = renderThing(1);
  expect(result.current.loading).toBe(true);

  act(() => { invalidate(undefined, { reload: false }); }); // the session drop

  await act(async () => { inFlight.resolve({ data: 'the row the old session asked for' }); });

  // The store refuses the response, but the mount still settles: otherwise a
  // session that expires mid-request leaves a spinner nothing ever clears.
  expect(result.current.loading).toBe(false);
  expect(result.current.data).toBe('the row the old session asked for');
  expect(read(['thing', 1])).toBeUndefined();
  expect(apiClient.get).toHaveBeenCalledTimes(1);
});

test.each([
  [{ response: { data: { error: 'thing not found' } } }, 'thing not found'],
  // A code+message envelope with no `error` key (the global express error
  // handler and the rate limiter emit this shape). The old hand-rolled read of
  // `err.response.data.error` found no `error` key here and showed the generic
  // 'Request failed'; reading through readHttpFailure surfaces the server's own
  // sentence.
  [{ response: { data: { code: 'DB_DOWN', message: 'the database is unavailable' } } }, 'the database is unavailable'],
  [new Error('Network Error'), 'Network Error'],
  [{}, 'Request failed'],
])('surfaces the best message a failure carries (%#)', async (failure, message) => {
  apiClient.get.mockRejectedValue(failure);
  const { result } = renderThing(1);

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.error).toBe(message);
  expect(result.current.data).toBeNull();
});

test('a failure is not cached, and a later success clears the error', async () => {
  apiClient.get.mockRejectedValueOnce({ response: { data: { error: 'database is down' } } });
  const { result } = renderThing(1);
  await waitFor(() => expect(result.current.error).toBe('database is down'));

  apiClient.get.mockResolvedValue({ data: 'recovered' });
  await act(async () => { await result.current.refetch(); });

  expect(result.current.error).toBeNull();
  expect(result.current.data).toBe('recovered');
});

test('a fresh entry clears an error left over from the key the mount has left', async () => {
  setResource(['thing', 2], 'cached two');
  apiClient.get.mockRejectedValue({ response: { data: { error: 'thing unavailable' } } });
  const { result, rerender } = renderThing(1);
  await waitFor(() => expect(result.current.error).toBe('thing unavailable'));

  rerender({ id: 2 });

  expect(result.current.error).toBeNull();
  expect(result.current.data).toBe('cached two');
  expect(result.current.loading).toBe(false);
});

// --- device copy (ADR 0074): the first paint of a refreshed page ---

describe('device copy', () => {
  beforeEach(() => {
    localStorage.clear();
    claimDevice({ id: 7 });
  });

  afterEach(() => {
    releaseDevice();
  });

  test('V1: a mount that does not opt in never shows the device copy, not even while its request is out', () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const renders = [];
    renderHook(() => {
      const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL });
      renders.push(resource);
      return resource;
    });

    expect(renders[0].data).toBeNull();
    expect(renders[0].loading).toBe(true);
    expect(renders.some((render) => render.data !== null)).toBe(false);
  });

  test('V2: a persist mount shows its copy in the first render, and once the request lands it shows the new data and saves it', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    // Claimed under the mocked clock: a viewer copy dated after the clock is unusable.
    claimDevice({ id: 7 });
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    const inFlight = pending();
    apiClient.get.mockReturnValue(inFlight.promise);
    const renders = [];
    const { result } = renderHook(() => {
      const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true });
      renders.push(resource);
      return resource;
    });

    expect(renders[0].data).toEqual({ name: 'copy' });
    expect(renders[0].loading).toBe(true);
    expect(renders[0].fetchedAt).toBe(1000);
    expect(apiClient.get).toHaveBeenCalledTimes(1);

    clock.mockReturnValue(5000);
    await act(async () => { inFlight.resolve({ data: { name: 'new' } }); });

    expect(result.current.data).toEqual({ name: 'new' });
    expect(result.current.loading).toBe(false);
    expect(result.current.fetchedAt).toBe(5000);
    expect(readDeviceCopy(['thing', '1'])?.data).toEqual({ name: 'new' });
  });

  test('V3: a copy is never fresh, so a mount with a ttl still sends the request', () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    claimDevice({ id: 7 });
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    clock.mockReturnValue(2000);
    apiClient.get.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));

    expect(result.current.data).toEqual({ name: 'copy' });
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(true);
  });

  test('V4: a refusal that is not a 4xx takes the copy off the screen and keeps it on the device', async () => {
    saveDeviceCopy(['thing', '1'], 'copy');
    apiClient.get.mockRejectedValueOnce({ response: { status: 503, data: {} } });
    const { result, unmount } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.error.length).toBeGreaterThan(0);
    expect(result.current.errorStatus).toBe(503);
    expect(result.current.fetchedAt).toBeNull();
    expect(readDeviceCopy(['thing', '1'])?.data).toBe('copy');
    unmount();

    saveDeviceCopy(['thing', '1'], 'copy');
    apiClient.get.mockRejectedValueOnce(new Error('Network Error'));
    const { result: network } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));
    await waitFor(() => expect(network.current.loading).toBe(false));

    expect(network.current.data).toBeNull();
    expect(network.current.errorStatus).toBeNull();
    expect(readDeviceCopy(['thing', '1'])?.data).toBe('copy');
  });

  test('V5: a 4xx refusal takes the copy off the screen and off the device', async () => {
    saveDeviceCopy(['thing', '1'], 'copy');
    apiClient.get.mockRejectedValueOnce({ response: { status: 403, data: {} } });
    const { result } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.errorStatus).toBe(403);
    expect(readDeviceCopy(['thing', '1'])).toBeUndefined();
  });

  test('V6: a persist mount that finds a fresh store entry loaded without persist answers from it, and saves a copy of it', async () => {
    apiClient.get.mockResolvedValue({ data: 'first' });
    const { result: plain, unmount } = renderThing(1);
    await waitFor(() => expect(plain.current.loading).toBe(false));
    unmount();
    apiClient.get.mockClear();

    const { result } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));

    expect(apiClient.get).not.toHaveBeenCalled();
    expect(result.current.data).toBe('first');
    expect(readDeviceCopy(['thing', '1'])?.data).toBe('first');
  });

  test('V7: data that came from the store stays on screen when a later refetch fails', async () => {
    apiClient.get.mockResolvedValueOnce({ data: 'first' });
    const { result } = renderThing(1);
    await waitFor(() => expect(result.current.data).toBe('first'));

    apiClient.get.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    await act(async () => { await result.current.refetch(); });

    expect(result.current.data).toBe('first');
    expect(result.current.error).toEqual(expect.any(String));
    expect(result.current.loading).toBe(false);
  });

  test('V8: on a key change a persist mount shows the copy of the key it lands on, and never the copy of the key it left', () => {
    saveDeviceCopy(['thing', '1'], 'one');
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const commits = [];
    const { rerender } = renderHook(
      ({ id }) => {
        const resource = useResource(id == null ? null : ['thing', id], `/api/thing/${id}`, { ttl: TTL, persist: true });
        // Recorded on commit: a render that switches keys is redone before it commits, so a render-time log keeps the discarded pass.
        useEffect(() => { commits.push({ id, data: resource.data }); });
        return resource;
      },
      { initialProps: { id: 1 } }
    );
    expect(commits[0]).toEqual({ id: 1, data: 'one' });

    const toUncopied = commits.length;
    rerender({ id: 2 });
    expect(commits[toUncopied]).toEqual({ id: 2, data: null });

    const toCopied = commits.length;
    rerender({ id: 1 });
    expect(commits[toCopied]).toEqual({ id: 1, data: 'one' });
  });

  test('V10: a persist option that turns on for the same key saves the response the store already holds, with no second request', async () => {
    apiClient.get.mockResolvedValue({ data: 'row' });
    const { result, rerender } = renderHook(
      ({ persist }) => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist }),
      { initialProps: { persist: undefined } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(readDeviceCopy(['thing', '1'])).toBeUndefined();

    rerender({ persist: true });

    expect(readDeviceCopy(['thing', '1'])?.data).toBe('row');
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });

  test('H4: a persisted read saves its response as the device copy, and a plain read saves none', async () => {
    apiClient.get.mockResolvedValue({ data: 'row' });
    const { result } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(readDeviceCopy(['thing', '1'])?.data).toBe('row');

    const { result: plain } = renderThing(2);
    await waitFor(() => expect(plain.current.loading).toBe(false));
    expect(readDeviceCopy(['thing', '2'])).toBeUndefined();
  });

  test('H6: a retry that succeeds clears the status a refusal left behind', async () => {
    apiClient.get.mockRejectedValueOnce({ response: { status: 404, data: {} } });
    const { result } = renderThing(1);
    await waitFor(() => expect(result.current.errorStatus).toBe(404));

    apiClient.get.mockResolvedValue({ data: 'found' });
    await act(async () => { await result.current.refetch(); });

    expect(result.current.error).toBeNull();
    expect(result.current.errorStatus).toBeNull();
    expect(result.current.data).toBe('found');
  });

  test('F1: a persist mount with a device copy reports fromDevice true in its first render, while its request is out', () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const renders = [];
    renderHook(() => {
      const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true });
      renders.push(resource);
      return resource;
    });

    expect(renders[0].data).toEqual({ name: 'copy' });
    expect(renders[0].fromDevice).toBe(true);
  });

  test('F2: fromDevice changes with the data: no render pairs the answer with true or the copy with false', async () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    const inFlight = pending();
    apiClient.get.mockReturnValue(inFlight.promise);
    const renders = [];
    renderHook(() => {
      const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true });
      renders.push(resource);
      return resource;
    });
    await act(async () => { inFlight.resolve({ data: { name: 'new' } }); });

    expect(renders.some((render) => render.fromDevice)).toBe(true);
    expect(renders.some((render) => render.data?.name === 'new' && render.fromDevice)).toBe(false);
    expect(renders.some((render) => render.data?.name === 'copy' && !render.fromDevice)).toBe(false);
    expect(renders.at(-1)).toMatchObject({ data: { name: 'new' }, fromDevice: false });
  });

  test('F3: a failed request takes the copy off the screen, and fromDevice goes false with it', async () => {
    saveDeviceCopy(['thing', '1'], 'copy');
    apiClient.get.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    const { result } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.fromDevice).toBe(false);
  });

  test('F4: a mount that does not pass persist reports fromDevice false in every render, with a copy and its request pending', () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const renders = [];
    renderHook(() => {
      const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL });
      renders.push(resource);
      return resource;
    });

    expect(renders.length).toBeGreaterThan(0);
    expect(renders.every((render) => render.fromDevice === false)).toBe(true);
  });

  test('F5: after the answer lands, a refetch renders loading with fromDevice false, and no later render has it true', async () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    apiClient.get.mockResolvedValueOnce({ data: { name: 'first' } });
    const renders = [];
    const { result } = renderHook(() => {
      const resource = useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true });
      renders.push(resource);
      return resource;
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const fromRefetch = renders.length;
    apiClient.get.mockReturnValueOnce(new Promise(() => {}));
    act(() => { result.current.refetch(); });
    const reload = renders.slice(fromRefetch);

    expect(reload.find((render) => render.loading)).toMatchObject({ loading: true, fromDevice: false });
    expect(reload.some((render) => render.fromDevice)).toBe(false);
  });

  test('F6: a write-through while the copy is on screen shows the written data with fromDevice false', () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useResource(['thing', 1], '/api/thing/1', { ttl: TTL, persist: true }));
    expect(result.current.fromDevice).toBe(true);

    const next = { name: 'next' };
    act(() => { setResource(['thing', 1], next); });

    expect(result.current.data).toEqual(next);
    expect(result.current.fromDevice).toBe(false);
  });

  test('F7: a persist mount that moves from a key with a copy to one with none reports fromDevice false in its first commit on the new key', () => {
    saveDeviceCopy(['thing', '1'], { name: 'copy' });
    apiClient.get.mockReturnValue(new Promise(() => {}));
    const commits = [];
    const { rerender } = renderHook(
      ({ id }) => {
        const resource = useResource(['thing', id], `/api/thing/${id}`, { ttl: TTL, persist: true });
        // Recorded on commit, as V8 does: a render that switches keys is redone before it commits.
        useEffect(() => { commits.push({ id, ...resource }); });
        return resource;
      },
      { initialProps: { id: 1 } }
    );
    expect(commits[0]).toMatchObject({ id: 1, fromDevice: true });

    const toUncopied = commits.length;
    rerender({ id: 2 });
    expect(commits[toUncopied]).toMatchObject({ id: 2, data: null, fromDevice: false });
  });

  test('F8: a function in place of the url is the request: its response body is the data, a copy is saved, and refetch calls it again', async () => {
    apiClient.get.mockResolvedValue({ data: { name: 'row' } });
    const fetcher = () => apiClient.get('/api/thing', { params: { a: 1 } }).then((res) => res.data);
    const { result } = renderHook(() => useResource(['thing', 1], fetcher, { persist: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(apiClient.get).toHaveBeenCalledWith('/api/thing', { params: { a: 1 } });
    expect(result.current.data).toEqual({ name: 'row' });
    expect(readDeviceCopy(['thing', '1'])?.data).toEqual({ name: 'row' });

    await act(async () => { await result.current.refetch(); });
    expect(apiClient.get).toHaveBeenCalledTimes(2);
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/thing', { params: { a: 1 } });
  });

  test('F9: the newest function is the one called: a re-render with a new function on the same key, then refetch, calls only the new one', async () => {
    const first = jest.fn(() => Promise.resolve('one'));
    const second = jest.fn(() => Promise.resolve('two'));
    const { result, rerender } = renderHook(
      ({ request }) => useResource(['thing', 1], request, { persist: true }),
      { initialProps: { request: first } }
    );
    await waitFor(() => expect(result.current.data).toBe('one'));

    rerender({ request: second });
    await act(async () => { await result.current.refetch(); });

    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe('two');
  });
});
