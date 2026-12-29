import { renderHook, waitFor } from '@testing-library/react';
import { usePublicResource } from './usePublicResource';
import { readPublicCopy, savePublicCopy } from '../../../lib/deviceCopy';

const KEY = ['rankings', 'ALL', 'latest'];
const rows = [{ rank: 1, name: 'Josh Allen' }];
const pending = () => new Promise(() => {});
const refusal = (status) => Object.assign(new Error(`status ${status}`), { response: { status } });

// Every render's return value, so the first render on a key can be checked, not only the settled one.
function renderResource(fetcher, deps, options) {
  const renders = [];
  const view = renderHook(
    ({ d, o }) => {
      const value = usePublicResource(fetcher, d, o);
      renders.push(value);
      return value;
    },
    { initialProps: { d: deps, o: options } },
  );
  return { ...view, renders };
}

beforeEach(() => localStorage.clear());

test('without copy, the first render is loading with no data and a resolved fetch saves no copy', async () => {
  savePublicCopy(KEY, rows);
  const before = Object.keys(localStorage).length;

  const { renders, result } = renderResource(() => Promise.resolve([{ rank: 2, name: 'Other' }]), []);
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(renders[0]).toMatchObject({ loading: true, error: false, data: null });
  expect(Object.keys(localStorage)).toHaveLength(before);
  expect(readPublicCopy(KEY)?.data).toEqual(rows);
});

test('with copy, the first render is loading and paints the public copy on the device', () => {
  savePublicCopy(KEY, rows);

  const { renders } = renderResource(pending, [], { copy: KEY });

  expect(renders[0]).toMatchObject({ loading: true, error: false, data: rows });
});

test('a resolved fetch takes the answer and saves it as the copy', async () => {
  const answer = [{ rank: 1, name: 'Renamed' }];

  const { result } = renderResource(() => Promise.resolve(answer), [], { copy: KEY });

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ error: false, data: answer });
  expect(readPublicCopy(KEY)?.data).toEqual(answer);
});

test('a rejected fetch with status 500 sets the error with no data and keeps the copy', async () => {
  savePublicCopy(KEY, rows);

  const { result } = renderResource(() => Promise.reject(refusal(500)), [], { copy: KEY });

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ error: true, data: null });
  expect(readPublicCopy(KEY)?.data).toEqual(rows);
});

test('a rejected fetch with status 404 sets the error and removes the copy', async () => {
  savePublicCopy(KEY, rows);

  const { result } = renderResource(() => Promise.reject(refusal(404)), [], { copy: KEY });

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ error: true, data: null });
  expect(readPublicCopy(KEY)).toBeUndefined();
});

test('a rejected fetch with status 429 sets the error and keeps the copy', async () => {
  savePublicCopy(KEY, rows);

  const { result } = renderResource(() => Promise.reject(refusal(429)), [], { copy: KEY });

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ error: true, data: null });
  expect(readPublicCopy(KEY)?.data).toEqual(rows);
});

test('a rejected fetch with no response (a network failure) sets the error and keeps the copy', async () => {
  savePublicCopy(KEY, rows);

  const { result } = renderResource(() => Promise.reject(new Error('Network Error')), [], { copy: KEY });

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ error: true, data: null });
  expect(readPublicCopy(KEY)?.data).toEqual(rows);
});

test('a change of deps to a key with no copy gives no data in the first render on that key', async () => {
  savePublicCopy(['rankings', 'ALL', 'latest'], rows);
  const { result, rerender, renders } = renderResource(pending, ['ALL'], { copy: ['rankings', 'ALL', 'latest'] });
  expect(result.current.data).toEqual(rows);

  const firstOnNewKey = renders.length;
  rerender({ d: ['QB'], o: { copy: ['rankings', 'QB', 'latest'] } });

  expect(renders[firstOnNewKey]).toMatchObject({ loading: true, data: null });
});
