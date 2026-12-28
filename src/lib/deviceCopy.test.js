import {
  DEVICE_COPY_MAX_AGE_MS,
  readDeviceCopy,
  removeDeviceCopies,
  removeDeviceCopy,
  saveDeviceCopy,
} from './deviceCopy';

const keyOf = (parts) => `ee:device:${JSON.stringify(parts)}`;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-08-20T12:00:00Z'));
  localStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
  jest.useRealTimers();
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
  jest.advanceTimersByTime(DEVICE_COPY_MAX_AGE_MS);

  expect(readDeviceCopy(['old'])).toBeUndefined();
  expect(localStorage.getItem(keyOf(['old']))).toBeNull();
  expect(readDeviceCopy(['edge'])?.data).toBe('y');
});

test('a stored value that is not JSON reads as undefined and is removed', () => {
  localStorage.setItem(keyOf(['bad']), 'not json');

  expect(readDeviceCopy(['bad'])).toBeUndefined();
  expect(localStorage.length).toBe(0);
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
  expect(localStorage.length).toBe(2);
});

test('removing an empty prefix removes every device copy and leaves unrelated keys alone', () => {
  saveDeviceCopy(['league', '7'], 1);
  saveDeviceCopy(['standings', '7', '16'], 2);
  localStorage.setItem('endzone_session_hint', '1');

  removeDeviceCopies([]);

  expect(readDeviceCopy(['league', '7'])).toBeUndefined();
  expect(readDeviceCopy(['standings', '7', '16'])).toBeUndefined();
  expect(localStorage.getItem('endzone_session_hint')).toBe('1');
  expect(localStorage.length).toBe(1);
});

test('a write the browser refuses frees the device copies and retries once, without throwing', () => {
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

  expect(localStorage.length).toBe(0);
});

test('removing one copy leaves a longer key under the same prefix', () => {
  saveDeviceCopy(['standings', '7'], 1);
  saveDeviceCopy(['standings', '7', '16'], 2);

  removeDeviceCopy(['standings', '7']);

  expect(readDeviceCopy(['standings', '7'])).toBeUndefined();
  expect(readDeviceCopy(['standings', '7', '16'])?.data).toBe(2);
});
