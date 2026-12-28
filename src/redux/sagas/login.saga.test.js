import { put } from 'redux-saga/effects';
import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import loginSaga, { loginUser, logoutUser } from './login.saga';
import apiClient, { getToken, clearToken, isStaleSessionRefusal, setToken } from '../../api/apiClient';
import { SESSION_HINT_KEY, hasSessionHint, setSessionHint } from '../../lib/sessionHint';
import { renderHook, waitFor } from '@testing-library/react';
import { useLeague, clearLeagueCache } from '../../hooks/useLeague';
import { usePickemStandings, clearPickemStandingsCache } from '../../entities/pickem-standings';
import { setResource } from '../../lib/resourceCache';
import { startDeviceSession } from '../../lib/deviceCopy';
import { keepViewer } from './user.saga';

// Warm the shared league entry the way a visited page would.
const primeLeagueForTest = (leagueId, league) =>
  setResource(['league', leagueId], { league, teams: [] });

// Warm the standings cache the way a page visit would (the hook has no prime).
const primePickemStandingsForTest = () => {
  clearPickemStandingsCache();
  mock.onGet('/api/pickem/league/1/standings').reply(200, { season: 2026, mode: 'straight', standings: [{ userId: 1 }] });
};

// The saga worker yields the raw apiClient.post(...)/get(...) promise
// (not a redux-saga `call()` effect), so stepping the generator with
// `.next()` genuinely invokes it. Mount a MockAdapter so that call never
// reaches the network — otherwise jsdom fires a real XHR that fails
// asynchronously as an unhandled rejection and crashes the test process.
let mock;
beforeEach(() => {
  mock = new MockAdapter(apiClient);
  mock.onPost('/api/auth/login').reply(200, { token: 'unused-by-manual-stepping', user: {} });
  mock.onPost('/api/auth/logout').reply(200, { ok: true });
});
afterEach(() => {
  mock.restore();
  clearToken();
  clearLeagueCache();
});

describe('loginSaga (watcher)', () => {
  test('watches LOGIN with loginUser and LOGOUT with logoutUser', () => {
    const gen = loginSaga();

    const first = gen.next();
    expect(first.value.payload.args).toEqual(['LOGIN', loginUser]);

    const second = gen.next();
    expect(second.value.payload.args).toEqual(['LOGOUT', logoutUser]);

    expect(gen.next().done).toBe(true);
  });
});

describe('loginUser (worker) — success path', () => {
  test('clears the error, posts credentials, stores the token, and sets the user', () => {
    const payload = { username: 'alice', password: 'hunter2' };
    const gen = loginUser({ type: 'LOGIN', payload });

    expect(gen.next().value).toEqual(put({ type: 'CLEAR_LOGIN_ERROR' }));

    // Resumes the mocked apiClient.post(...) call. redux-saga's middleware
    // would await it and resume with the resolved value — we simulate that
    // resolution explicitly via the next .next(fakeResponse) call below.
    const postYield = gen.next();
    expect(postYield.done).toBe(false);

    const fakeResponse = { data: { token: 'jwt-abc', user: { id: 1, username: 'alice' } } };
    const setUserStep = gen.next(fakeResponse);

    expect(getToken()).toBe('jwt-abc');
    expect(setUserStep.value).toEqual(put({ type: 'SET_USER', payload: fakeResponse.data.user }));
    expect(gen.next().done).toBe(true);
  });
});

// A hard-load refresh started before the login (no token held) must not clear the
// session the login just stored when it is refused after the login.
describe('loginUser during an anonymous refresh', () => {
  let axiosMock;
  beforeEach(() => { axiosMock = new MockAdapter(axios); });
  afterEach(() => axiosMock.restore());

  test('a refusal of that refresh after the login leaves the new session in place', async () => {
    mock.onGet('/api/team').reply(401);
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let refuse;
    axiosMock
      .onPost('/api/auth/refresh?optional=1')
      .replyOnce(() => new Promise((release) => {
        refuse = () => release([401]);
        onWire();
      }))
      .onPost('/api/auth/refresh?optional=1')
      .replyOnce(401);
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);

    const request = apiClient.get('/api/team').catch((e) => e);
    await sent;
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'b', password: 'x' } });
    gen.next(); // CLEAR_LOGIN_ERROR
    gen.next(); // the login request
    gen.next({ data: { token: 'jwt-abc', user: { id: 1, username: 'alice' } } }); // token stored, SET_USER
    refuse(); // the anonymous refresh is refused, and so is its 75 ms retry

    const outcome = await request;
    expect(isStaleSessionRefusal(outcome)).toBe(true);
    expect(getToken()).toBe('jwt-abc');
    expect(hasSessionHint()).toBe(true);
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener('auth:session-expired', expired);
  });
});

describe('loginUser (worker) — failure paths', () => {
  test('a 401 response dispatches LOGIN_FAILED', () => {
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'x', password: 'y' } });
    gen.next(); // CLEAR_LOGIN_ERROR
    gen.next(); // apiClient.post(...)

    const error = { response: { status: 401 } };
    const result = gen.throw(error);

    expect(result.value).toEqual(put({ type: 'LOGIN_FAILED' }));
    expect(gen.next().done).toBe(true);
  });

  test('a network error (no response) dispatches LOGIN_FAILED_NO_CODE', () => {
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'x', password: 'y' } });
    gen.next();
    gen.next();

    const error = new Error('Network Error');
    const result = gen.throw(error);

    expect(result.value).toEqual(put({ type: 'LOGIN_FAILED_NO_CODE' }));
  });

  test('a non-401 HTTP error dispatches LOGIN_FAILED_NO_CODE', () => {
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'x', password: 'y' } });
    gen.next();
    gen.next();

    const error = { response: { status: 500 } };
    const result = gen.throw(error);

    expect(result.value).toEqual(put({ type: 'LOGIN_FAILED_NO_CODE' }));
  });
});

describe('logoutUser (worker)', () => {
  test('clears the stored token and unsets the user', () => {
    const gen = logoutUser();
    const requestStep = gen.next();
    expect(requestStep.done).toBe(false);

    const step = gen.next({ data: { ok: true } });
    expect(step.value).toEqual(put({ type: 'UNSET_USER' }));
    expect(gen.next().done).toBe(true);
  });
});

test('apiClient is the real module (sanity check for the tests above)', () => {
  expect(typeof apiClient.post).toBe('function');
});

// The shared useLeague cache holds viewer-scoped rows (is_commissioner,
// invite_code): a session change must drop it, or the next account in the same
// tab could pass a client-side commissioner gate on the previous account's row.
describe('session changes drop the shared league cache', () => {
  test('logging out clears it', async () => {
    mock.onGet('/api/league/1').reply(200, { league: { id: 1, name: 'Fresh row' }, teams: [] });
    primeLeagueForTest(1, { id: 1, name: 'Previous account row', is_commissioner: true });

    const gen = logoutUser();
    gen.next(); // clearToken + cache drops happen synchronously before the first yield

    const { result } = renderHook(() => useLeague(1));
    expect(result.current.league).toBeNull();
    await waitFor(() => expect(result.current.league).toEqual({ id: 1, name: 'Fresh row' }));
  });

  test('logging in clears it', async () => {
    mock.onGet('/api/league/1').reply(200, { league: { id: 1, name: 'Fresh row' }, teams: [] });
    primeLeagueForTest(1, { id: 1, name: 'Previous account row', is_commissioner: true });

    const gen = loginUser({ payload: { username: 'b', password: 'x' } });
    gen.next(); // CLEAR_LOGIN_ERROR
    gen.next(); // the login request; the cache drop precedes it

    const { result } = renderHook(() => useLeague(1));
    expect(result.current.league).toBeNull();
    await waitFor(() => expect(result.current.league).toEqual({ id: 1, name: 'Fresh row' }));
  });
});

test('logging out and logging in also drop the shared pick\'em standings cache', async () => {
  mock.onGet('/api/pickem/league/1/standings').reply(200, { season: 2026, mode: 'straight', standings: [] });
  primePickemStandingsForTest();
  logoutUser().next();
  const { result, unmount } = renderHook(() => usePickemStandings(1));
  expect(result.current.data).toBeNull();
  await waitFor(() => expect(result.current.loading).toBe(false));
  // A clear reloads whatever is still mounted on the key (#35): take this
  // hook instance down before clearing again so its reload doesn't outlive
  // the test (mirrors the LeagueDashboard cache teardown for the same hook).
  unmount();

  primePickemStandingsForTest();
  const gen = loginUser({ payload: { username: 'b', password: 'x' } });
  gen.next(); gen.next();
  const { result: afterLogin } = renderHook(() => usePickemStandings(1));
  expect(afterLogin.current.data).toBeNull();
  await waitFor(() => expect(afterLogin.current.loading).toBe(false));
});

// A device copy names one viewer. A login leaves the device naming the account that signed in, even when another
// tab took the device while this login's request was out (ADR 0074).
describe('loginUser and the device (ADR 0074)', () => {
  // Another tab or a new page: a separate module instance, so it holds the device the way that tab would.
  const otherTab = () => {
    let device;
    jest.isolateModules(() => {
      device = require('../../lib/deviceCopy');
    });
    return device;
  };
  const deviceKeys = () => {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      if (localStorage.key(i).startsWith('ee:device:')) keys.push(localStorage.key(i));
    }
    return keys;
  };

  // startDeviceSession, not releaseDevice: a case that barred this tab must not leave the bar for the next one.
  beforeEach(() => {
    startDeviceSession();
    localStorage.clear();
  });

  afterEach(() => {
    startDeviceSession();
    localStorage.clear();
  });

  // The app's order: the previous session (and its mark) comes first, and the other tab claims under it.
  test('N1 a login leaves the device naming the signed-in viewer and none of the previous viewer\'s copies, even when another tab took the device during the request', () => {
    setToken('previous-session-jwt');
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'b', password: 'x' } });
    gen.next(); // CLEAR_LOGIN_ERROR
    gen.next(); // dropSessionCaches(), then the login request
    const previousTab = otherTab();
    previousTab.claimDevice({ id: 1, username: 'previous' });
    previousTab.saveDeviceCopy(['league', '1'], { a: 1 });

    const setUser = gen.next({ data: { token: 't', user: { id: 2, username: 'next' } } }).value;
    keepViewer(setUser.payload.action);

    expect(otherTab().deviceViewer()).toEqual({ id: 2, username: 'next' });
    expect(deviceKeys().some((key) => key.includes('"league"'))).toBe(false);
  });

  test('N2 a plain login leaves the device naming the signed-in user, with no email in any localStorage value', () => {
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'b', password: 'x' } });
    gen.next(); // CLEAR_LOGIN_ERROR
    gen.next(); // dropSessionCaches(), then the login request
    const setUser = gen.next({ data: { token: 't', user: { id: 2, username: 'next', email: 'n@x.y' } } }).value;
    keepViewer(setUser.payload.action);

    expect(otherTab().deviceViewer()).toEqual({ id: 2, username: 'next' });
    expect(localStorage.length).toBeGreaterThan(0);
    for (let i = 0; i < localStorage.length; i += 1) {
      expect(localStorage.getItem(localStorage.key(i))).not.toContain('n@x.y');
    }
  });

  // Another tab signed out, so this tab is barred; this tab's own login starts the device session, so its viewer is claimed.
  test('N3 a barred tab that logs in claims the device for the viewer it signed in as', () => {
    setToken('previous-session-jwt');
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_HINT_KEY, newValue: null, oldValue: 'x' }));
    const gen = loginUser({ type: 'LOGIN', payload: { username: 'b', password: 'x' } });
    gen.next(); // CLEAR_LOGIN_ERROR
    gen.next(); // dropSessionCaches(), then the login request

    const setUser = gen.next({ data: { token: 't', user: { id: 2, username: 'next' } } }).value;
    keepViewer(setUser.payload.action);

    expect(otherTab().deviceViewer()).toEqual({ id: 2, username: 'next' });
  });
});

// A logout ends the session for every tab: a tab that restored it while the logout was out keeps nothing once the
// server has answered (ADR 0074).
describe('logoutUser and the device (ADR 0074)', () => {
  // Another tab that began loading while the logout was out: its own module instance, with its own hint and claim.
  const otherTabStarts = () => {
    let device;
    jest.isolateModules(() => {
      device = require('../../lib/deviceCopy');
    });
    setSessionHint(true);
    device.claimDevice({ id: 7 });
    device.saveDeviceCopy(['league', '7'], { a: 1 });
  };
  const deviceKeys = () => {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      if (localStorage.key(i).startsWith('ee:device:')) keys.push(localStorage.key(i));
    }
    return keys;
  };

  beforeEach(() => {
    startDeviceSession();
    localStorage.clear();
  });

  afterEach(() => {
    clearToken();
    startDeviceSession();
    localStorage.clear();
  });

  test('L1 a tab that restored the session while the logout was out keeps no device copy and no hint once the server has answered', () => {
    setToken('a-jwt');
    const gen = logoutUser();
    gen.next(); // the logout request
    otherTabStarts();

    const step = gen.next({ data: { ok: true } });

    expect(step.value).toEqual(put({ type: 'UNSET_USER' }));
    expect(gen.next().done).toBe(true);
    expect(deviceKeys()).toEqual([]);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  });

  test('L2 the same when the logout request fails', () => {
    setToken('a-jwt');
    const gen = logoutUser();
    gen.next(); // the logout request
    otherTabStarts();

    const step = gen.throw(new Error('Network Error'));

    expect(step.value).toEqual(put({ type: 'UNSET_USER' }));
    expect(gen.next().done).toBe(true);
    expect(deviceKeys()).toEqual([]);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  });
});
