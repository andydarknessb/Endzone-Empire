import apiClient from '../api/apiClient';

const LOOSE = Symbol('loose');

/**
 * Marks an entry as matching every GET that starts with (`prefix`) or ends with
 * (`suffix`) its key, where a plain entry matches only the exact URL. The mark
 * is in the entry, so a reader sees which GETs a loose key lets through.
 */
export const loose = (entry, how) => {
  if (how !== 'prefix' && how !== 'suffix') throw new Error(`loose: unknown match "${how}"`);
  return { [LOOSE]: how, entry };
};

const isLoose = (entry) => entry !== null && typeof entry === 'object' && LOOSE in entry;

const settle = (answer) => {
  if (answer && Object.prototype.hasOwnProperty.call(answer, 'reject')) return Promise.reject(answer.reject);
  if (answer && answer.pending) return new Promise(() => {}); // never settles
  return Promise.resolve(answer);
};

/**
 * Installs a URL-keyed answer on the mocked apiClient.get. `map` is
 * `{ url: answer }`, where an answer is a response, `{ reject: error }`,
 * `{ pending: true }`, or `loose(...)` around either. A GET with no entry
 * rejects naming its URL; nothing answers it by default.
 */
export function mockGetByUrl(map = {}) {
  apiClient.get.mockImplementation((url) => {
    if (Object.prototype.hasOwnProperty.call(map, url) && !isLoose(map[url])) return settle(map[url]);
    const key = Object.keys(map).find((k) => isLoose(map[k])
      && (map[k][LOOSE] === 'prefix' ? url.startsWith(k) : url.endsWith(k)));
    if (key === undefined) return Promise.reject(new Error(`unexpected GET ${url}`));
    return settle(map[key].entry);
  });
}
