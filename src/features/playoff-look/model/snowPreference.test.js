import { PLAYOFF_SNOW_KEY, readPlayoffSnowOn, writePlayoffSnowOn } from './snowPreference';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('the key is endzone_playoff_snow', () => {
  expect(PLAYOFF_SNOW_KEY).toBe('endzone_playoff_snow');
});

test('snow is on when nothing is stored', () => {
  expect(readPlayoffSnowOn()).toBe(true);
});

test('only the stored string 0 turns snow off', () => {
  window.localStorage.setItem(PLAYOFF_SNOW_KEY, '0');
  expect(readPlayoffSnowOn()).toBe(false);
  window.localStorage.setItem(PLAYOFF_SNOW_KEY, '1');
  expect(readPlayoffSnowOn()).toBe(true);
});

test('writes 0 for off and 1 for on', () => {
  writePlayoffSnowOn(false);
  expect(window.localStorage.getItem(PLAYOFF_SNOW_KEY)).toBe('0');
  writePlayoffSnowOn(true);
  expect(window.localStorage.getItem(PLAYOFF_SNOW_KEY)).toBe('1');
});

test('reads snow on when storage throws', () => {
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(readPlayoffSnowOn()).toBe(true);
});

test('a denied write does not throw', () => {
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(() => writePlayoffSnowOn(false)).not.toThrow();
});
