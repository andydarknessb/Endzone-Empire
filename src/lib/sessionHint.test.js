import { SESSION_HINT_KEY, hasSessionHint, sessionMark, setSessionHint } from './sessionHint';

afterEach(() => {
  jest.restoreAllMocks();
  window.localStorage.removeItem(SESSION_HINT_KEY);
});

// Adapted: the hint is a mark for the session that set it, not the literal '1'.
test('round-trips the hint through localStorage', () => {
  expect(hasSessionHint()).toBe(false);
  setSessionHint(true);
  expect(window.localStorage.getItem(SESSION_HINT_KEY)).not.toBe('1');
  expect(hasSessionHint()).toBe(true);
  expect(sessionMark()).toBe(window.localStorage.getItem(SESSION_HINT_KEY));
});

test('clears the hint when set inactive', () => {
  setSessionHint(true);
  setSessionHint(false);
  expect(window.localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  expect(hasSessionHint()).toBe(false);
});

// Adapted: the argument is never stored, only a mark.
test('never stores the argument: the value is a mark for the session', () => {
  setSessionHint('a-jwt-looking-string');
  expect(window.localStorage.getItem(SESSION_HINT_KEY)).not.toContain('a-jwt');
  expect(sessionMark()).toMatch(/^s[0-9a-z]+$/);
});

// Adapted: any non-empty value now counts, a mark or an older bundle's '1'.
test('reads false only for an empty value', () => {
  window.localStorage.setItem(SESSION_HINT_KEY, '');
  expect(hasSessionHint()).toBe(false);
  window.localStorage.setItem(SESSION_HINT_KEY, 'true');
  expect(hasSessionHint()).toBe(true);
});

test('returns false instead of throwing when storage is unavailable', () => {
  jest.spyOn(window.localStorage.__proto__, 'getItem').mockImplementation(() => {
    throw new Error('SecurityError: storage is disabled');
  });
  expect(hasSessionHint()).toBe(false);
});

test('swallows write failures when storage is unavailable', () => {
  jest.spyOn(window.localStorage.__proto__, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError');
  });
  jest.spyOn(window.localStorage.__proto__, 'removeItem').mockImplementation(() => {
    throw new Error('SecurityError: storage is disabled');
  });
  expect(() => setSessionHint(true)).not.toThrow();
  expect(() => setSessionHint(false)).not.toThrow();
});

test('M1 a session with no hint writes a mark', () => {
  setSessionHint(true);

  expect(hasSessionHint()).toBe(true);
  expect(sessionMark()).toEqual(expect.any(String));
  expect(sessionMark()).not.toBe('');
  expect(sessionMark()).not.toBe('1');
});

test('M2 a token refresh keeps the mark of the session that set it', () => {
  setSessionHint(true);
  const mark = sessionMark();

  setSessionHint(true);

  expect(sessionMark()).toBe(mark);
});

test("M3 an older bundle's '1' reads as a hint with no mark, and a new session replaces it with a mark", () => {
  window.localStorage.setItem(SESSION_HINT_KEY, '1');
  expect(hasSessionHint()).toBe(true);
  expect(sessionMark()).toBeNull();

  setSessionHint(true);

  expect(sessionMark()).not.toBeNull();
  expect(sessionMark()).not.toBe('1');
});

test('M4 a logout clears the mark, and the next session writes a different one', () => {
  setSessionHint(true);
  const first = sessionMark();

  setSessionHint(false);
  expect(hasSessionHint()).toBe(false);
  expect(sessionMark()).toBeNull();

  setSessionHint(true);
  expect(sessionMark()).not.toBe(first);
});
