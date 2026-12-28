import { put } from 'redux-saga/effects';
import { runSaga } from 'redux-saga';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import userSaga, { fetchUser, keepViewer } from './user.saga';
import { renderHook } from '@testing-library/react';
import { useLeague } from '../../hooks/useLeague';
import { setResource } from '../../lib/resourceCache';
import { claimDevice, releaseDevice, saveDeviceCopy } from '../../lib/deviceCopy';
import apiClient, { setToken, getToken, clearToken, startSession } from '../../api/apiClient';
import { SESSION_HINT_KEY, hasSessionHint, sessionMark, setSessionHint } from '../../lib/sessionHint';

// Warm the shared league entry the way a visited page would.
const primeLeagueForTest = (leagueId, league) =>
  setResource(['league', leagueId], { league, teams: [] });

// See login.saga.test.js for why this is required: the worker yields a raw
// apiClient.get(...) promise, which is genuinely invoked when the
// generator's .next() resumes past it.
let mock;
beforeEach(() => {
  mock = new MockAdapter(apiClient);
  mock.onGet('/api/user').reply(200, {});
});
afterEach(() => {
  mock.restore();
});

describe('userSaga (watcher)', () => {
  test('watches FETCH_USER with fetchUser', () => {
    const gen = userSaga();
    const first = gen.next();
    expect(first.value.payload.args).toEqual(['FETCH_USER', fetchUser]);
    expect(gen.next().value.payload.args).toEqual(['SET_USER', keepViewer]);
    expect(gen.next().done).toBe(true);
  });
});

describe('fetchUser (worker)', () => {
  afterEach(() => clearToken());

  test('fetches and sets the user when a token is present', () => {
    setToken('a-real-token');
    const gen = fetchUser();

    gen.next(); // apiClient.get('/api/user')

    const fakeResponse = { data: { id: 4, username: 'carol' } };
    const paintedStep = gen.next(fakeResponse); // select: the viewer this load painted as
    expect(paintedStep.value.type).toBe('SELECT');
    const setUserStep = gen.next(undefined); // nothing was painted

    expect(setUserStep.value).toEqual(put({ type: 'SET_USER', payload: fakeResponse.data }));
    expect(gen.next().done).toBe(true);
  });

  // Without a token in memory the first GET would go out bare, take a 401 and
  // be replayed after the interceptor's refresh: two /api/user requests per
  // hard load. Refreshing first leaves exactly one.
  describe('with no access token in memory (a hard load)', () => {
    let authMock;
    const run = async () => {
      const dispatched = [];
      await runSaga({ dispatch: (a) => dispatched.push(a), getState: () => ({ user: {} }) }, fetchUser).toPromise();
      return dispatched;
    };
    beforeEach(() => {
      clearToken();
      authMock = new MockAdapter(axios);
    });
    afterEach(() => authMock.restore());

    test('refreshes the session first, then makes the one /api/user request', async () => {
      authMock.onPost('/api/auth/refresh?optional=1').reply(200, { token: 'fresh-token' });
      mock.onGet('/api/user').reply(200, { id: 4, username: 'carol' });

      const dispatched = await run();

      expect(authMock.history.post).toHaveLength(1);
      expect(mock.history.get.filter((r) => r.url === '/api/user')).toHaveLength(1);
      expect(mock.history.get[0].headers.Authorization).toBe('Bearer fresh-token');
      expect(dispatched).toEqual([{ type: 'SET_USER', payload: { id: 4, username: 'carol' } }]);
    });

    // Not a refusal: the refresh endpoint is down or unreachable, and the
    // cookie may still authenticate the GET (the e2e harnesses answer
    // /api/user alone). Stopping here would log such a user out for good.
    test('a refresh that fails without a refusal still makes the /api/user request', async () => {
      authMock.onPost('/api/auth/refresh?optional=1').reply(500);
      mock.onGet('/api/user').reply(200, { id: 4, username: 'carol' });

      const dispatched = await run();

      expect(mock.history.get.filter((r) => r.url === '/api/user')).toHaveLength(1);
      expect(dispatched).toEqual([{ type: 'SET_USER', payload: { id: 4, username: 'carol' } }]);
    });

    // The landing page's anonymous load: no refresh cookie, so the server
    // answers 204. No session means no /api/user request, and no console error.
    test('a refresh answered 204 (anonymous visitor) unsets the user and never asks for /api/user', async () => {
      authMock.onPost('/api/auth/refresh?optional=1').reply(204, '');

      const dispatched = await run();

      expect(authMock.history.post).toHaveLength(1);
      expect(mock.history.get).toHaveLength(0);
      expect(dispatched).toEqual([{ type: 'UNSET_USER' }]);
      expect(getToken()).toBeNull();
    });

    // An old server answers a missing cookie with 400. Today's behaviour stays:
    // fall through to the GET, whose 401 then unsets the user.
    test('a refresh answered 400 (older server) still falls through to the GET and its 401', async () => {
      authMock.onPost('/api/auth/refresh?optional=1').reply(400, { error: 'refreshToken is required' });
      mock.onGet('/api/user').reply(401);

      const dispatched = await run();

      expect(mock.history.get.filter((r) => r.url === '/api/user')).toHaveLength(1);
      expect(dispatched).toEqual([{ type: 'UNSET_USER' }]);
    });

    // A flaky network is not a refusal: the session hint must survive it, or a
    // weekly user is shown logged out after one dropped request.
    test('a refresh network error falls through to the GET and keeps the session hint', async () => {
      setSessionHint('a-token');
      authMock.onPost('/api/auth/refresh?optional=1').networkError();
      mock.onGet('/api/user').reply(200, { id: 4, username: 'carol' });

      const dispatched = await run();

      expect(mock.history.get.filter((r) => r.url === '/api/user')).toHaveLength(1);
      expect(dispatched).toEqual([{ type: 'SET_USER', payload: { id: 4, username: 'carol' } }]);
      expect(hasSessionHint()).toBe(true);
    });

    test('a refresh the server refuses unsets the user and never asks for /api/user', async () => {
      authMock.onPost('/api/auth/refresh?optional=1').reply(401);

      const dispatched = await run();

      expect(mock.history.get).toHaveLength(0);
      expect(dispatched).toEqual([{ type: 'UNSET_USER' }]);
    });
  });

  test('a 401 clears the token and unsets the user', () => {
    setToken('an-expired-token');
    const gen = fetchUser();
    gen.next();

    const result = gen.throw({ response: { status: 401 } });

    expect(getToken()).toBeNull();
    expect(result.value).toEqual(put({ type: 'UNSET_USER' }));
    expect(gen.next().done).toBe(true);
  });

  test('a non-401 error keeps the token and only marks the session resolved', () => {
    setToken('a-real-token');
    const gen = fetchUser();
    gen.next();

    const result = gen.throw(new Error('network blip'));

    // The route gate waits on "resolved"; a network error must not leave it up.
    expect(result.value).toEqual(put({ type: 'SESSION_RESOLVED' }));
    expect(getToken()).toBe('a-real-token');
    expect(gen.next().done).toBe(true);
  });

  // The GET was sent before a logout; its 401 answers the session that ended.
  test('a 401 for a request sent before a logout leaves the session that logged in since', async () => {
    setToken('old-session-jwt');
    let answer;
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    mock.onGet('/api/user').reply(() => new Promise((release) => {
      answer = () => release([401]);
      onWire();
    }));
    const dispatched = [];
    const done = runSaga({ dispatch: (a) => dispatched.push(a) }, fetchUser).toPromise();
    await sent;
    clearToken();
    setToken('new-session-jwt');
    answer();
    await done;

    expect(getToken()).toBe('new-session-jwt');
    expect(hasSessionHint()).toBe(true);
    expect(dispatched).not.toContainEqual({ type: 'UNSET_USER' });
  });

  // The 401 is the caller's own; the refresh it started outlives a logout and
  // re-login, and its SESSION_ENDED must not make the 401 a refusal of the new session.
  test('a refresh that outlives a logout and re-login does not clear the new session', async () => {
    const authMock = new MockAdapter(axios);
    try {
      setToken('old-session-jwt');
      mock.onGet('/api/user').reply(401);
      let answer;
      let onWire;
      const sent = new Promise((resolve) => { onWire = resolve; });
      authMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
        answer = () => release([200, { token: 'stale-jwt', user: { id: 1 } }]);
        onWire();
      }));
      const dispatched = [];
      const done = runSaga({ dispatch: (a) => dispatched.push(a) }, fetchUser).toPromise();
      await sent;
      clearToken();
      setToken('new-session-jwt');
      answer();
      await done;

      expect(getToken()).toBe('new-session-jwt');
      expect(hasSessionHint()).toBe(true);
      expect(dispatched).not.toContainEqual({ type: 'UNSET_USER' });
    } finally {
      authMock.restore();
    }
  });

  // Control: a refresh the server refuses twice is a real refusal and still clears the session.
  test('a 401 whose refresh the server refuses twice still clears the session', async () => {
    const authMock = new MockAdapter(axios);
    try {
      setToken('an-expired-token');
      mock.onGet('/api/user').reply(401);
      authMock.onPost('/api/auth/refresh?optional=1').reply(401);
      const dispatched = [];
      await runSaga({ dispatch: (a) => dispatched.push(a) }, fetchUser).toPromise();

      expect(getToken()).toBeNull();
      expect(dispatched).toEqual([{ type: 'UNSET_USER' }]);
    } finally {
      authMock.restore();
    }
  });
});

test('a 401 on FETCH_USER (expired or invalid token) also drops the session caches', () => {
  primeLeagueForTest(1, { id: 1, name: 'Previous session row' });

  setToken('an-expired-token');
  const gen = fetchUser();
  gen.next(); // apiClient.get('/api/user')
  const step = gen.throw({ response: { status: 401 } });

  expect(step.value).toEqual(put({ type: 'UNSET_USER' }));
  const { result, unmount } = renderHook(() => useLeague(1));
  expect(result.current.league).toBeNull();
  // '/api/league/1' is unmocked here, so this hook's own request rejects
  // (axios-mock-adapter 404s unmatched routes). Unmount before that
  // rejection lands, or its setError/setLoading outlives the test.
  unmount();
});

describe('keepViewer and the device (ADR 0074)', () => {
  // A new page load: its own module instance reads the device the way a fresh tab does.
  const freshDevice = () => {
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

  beforeEach(() => {
    clearToken();
    releaseDevice();
    localStorage.clear();
  });

  afterEach(() => {
    releaseDevice();
    localStorage.clear();
  });

  // The app's order: the session (and so the hint's mark) comes first, then the viewer claims the device.
  test('S1 SET_USER keeps the viewer on the device, without the email', () => {
    setToken('a-jwt');
    keepViewer({ type: 'SET_USER', payload: { id: 7, username: 'ada', email: 'a@b.c' } });

    expect(freshDevice().deviceViewer()).toEqual({ id: 7, username: 'ada' });
    expect(localStorage.length).toBeGreaterThan(0);
    for (let i = 0; i < localStorage.length; i += 1) {
      expect(localStorage.getItem(localStorage.key(i))).not.toContain('a@b.c');
    }
  });

  test('S2 a SET_USER payload with no id keeps nothing', () => {
    keepViewer({ type: 'SET_USER', payload: { username: 'ada' } });

    expect(deviceKeys()).toEqual([]);
  });

  test('S3 while the device names viewer 7, a SET_USER for viewer 8 leaves the viewer copy naming 7', () => {
    setToken('a-jwt');
    jest.isolateModules(() => {
      require('../../lib/deviceCopy').claimDevice({ id: 7, username: 'ada' });
    });

    keepViewer({ type: 'SET_USER', payload: { id: 8, username: 'bea' } });

    expect(freshDevice().deviceViewer()).toEqual({ id: 7, username: 'ada' });
  });

  // The real dropSessionCaches (not mocked in this file) removes every device copy when a refused session ends.
  test('S4 a refused session leaves no ee:device: key behind, the viewer copy and the data copies included', async () => {
    setToken('a-jwt');
    keepViewer({ type: 'SET_USER', payload: { id: 7, username: 'ada' } });
    saveDeviceCopy(['league', '7'], { a: 1 });
    expect(deviceKeys()).toHaveLength(2);
    const authMock = new MockAdapter(axios);
    try {
      clearToken();
      authMock.onPost('/api/auth/refresh?optional=1').reply(401);
      const dispatched = [];

      await runSaga({ dispatch: (a) => dispatched.push(a) }, fetchUser).toPromise();

      expect(dispatched).toEqual([{ type: 'UNSET_USER' }]);
    } finally {
      authMock.restore();
    }
    expect(deviceKeys()).toEqual([]);
  });
});

describe('fetchUser when the session changes while the load waits (ADR 0074)', () => {
  afterEach(() => clearToken());

  // A logout while the GET is out: its answer is about a session no longer in place.
  test('F1 a logout while GET /api/user is out ends the load without a SET_USER', () => {
    setToken('a-jwt');
    const gen = fetchUser();
    gen.next(); // apiClient.get('/api/user')
    clearToken();

    const step = gen.next({ data: { id: 7, username: 'ada' } });

    expect(step.done).toBe(true);
    expect(step.value).toBeUndefined();
  });

  test('F2 a new login while GET /api/user is out ends the load without a SET_USER', () => {
    setToken('a-jwt');
    const gen = fetchUser();
    gen.next(); // apiClient.get('/api/user')
    startSession('other');

    const step = gen.next({ data: { id: 7, username: 'ada' } });

    expect(step.done).toBe(true);
    expect(step.value).toBeUndefined();
  });

  // The refresh never answers, so the logout is the only way out: no GET may go out for the ended session.
  test('F3 a logout while the boot refresh is out makes no GET at all', () => {
    const authMock = new MockAdapter(axios);
    const get = jest.spyOn(apiClient, 'get');
    try {
      authMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise(() => {}));
      const gen = fetchUser();
      gen.next(); // refreshTokens()
      clearToken();

      const step = gen.next();

      expect(step.done).toBe(true);
      expect(get).not.toHaveBeenCalled();
    } finally {
      get.mockRestore();
      authMock.restore();
    }
  });

  // The unchanged path with no token: refresh, then the one GET, then SET_USER with its answer.
  test('F4 with no token, the load yields the refresh, then the GET, then SET_USER', () => {
    const authMock = new MockAdapter(axios);
    const get = jest.spyOn(apiClient, 'get');
    try {
      authMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise(() => {}));
      const gen = fetchUser();
      gen.next(); // refreshTokens()
      expect(get).not.toHaveBeenCalled();

      gen.next(); // apiClient.get('/api/user')
      expect(get).toHaveBeenCalledWith('/api/user');

      const paintedStep = gen.next({ data: { id: 4, username: 'carol' } }); // select: the viewer this load painted as
      expect(paintedStep.value.type).toBe('SELECT');
      const step = gen.next(undefined); // nothing was painted
      expect(step.value).toEqual(put({ type: 'SET_USER', payload: { id: 4, username: 'carol' } }));
      expect(gen.next().done).toBe(true);
    } finally {
      get.mockRestore();
      authMock.restore();
    }
  });
});

// The device names the viewer this load painted as. The server's answer is the session's own: when they differ, the
// device is out of step with the cookie and is released before the server's viewer claims it (ADR 0074).
describe('fetchUser and the viewer this load painted as (ADR 0074)', () => {
  // Another tab or a new page: a separate module instance, so it holds the device the way that tab would.
  const anotherTab = () => {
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

  // Drives a hard load by hand: the GET answers `viewer`, the select is fed the painted id, and the SET_USER it yields
  // goes through keepViewer the way the watcher would send it.
  const loadAs = (viewer, painted) => {
    const gen = fetchUser();
    gen.next(); // apiClient.get('/api/user')
    gen.next({ data: viewer }); // select: the viewer this load painted as
    const step = gen.next(painted);
    expect(step.value).toEqual(put({ type: 'SET_USER', payload: viewer }));
    keepViewer(step.value.payload.action);
  };

  // The app's order: the session (and so the hint's mark) comes first, then a viewer claims the device.
  beforeEach(() => {
    releaseDevice();
    localStorage.clear();
    setToken('a-jwt');
  });

  afterEach(() => {
    clearToken();
    releaseDevice();
    localStorage.clear();
  });

  test('H1 painted as viewer 1 while the server names viewer 2: the device is released and names 2, and viewer 1 data is gone', () => {
    const previous = anotherTab();
    previous.claimDevice({ id: 1, username: 'previous' });
    previous.saveDeviceCopy(['league', '1'], { a: 1 });

    loadAs({ id: 2, username: 'next' }, 1);

    expect(anotherTab().deviceViewer()).toEqual({ id: 2, username: 'next' });
    expect(deviceKeys().some((key) => key.includes('"league"'))).toBe(false);
  });

  test('H2 painted as the viewer the server names: the device is not released, and its data copy survives', () => {
    claimDevice({ id: 2, username: 'next' });
    saveDeviceCopy(['league', '2'], { a: 1 });

    loadAs({ id: 2, username: 'next' }, 2);

    const fresh = anotherTab();
    expect(fresh.deviceViewer()).toEqual({ id: 2, username: 'next' });
    expect(fresh.readDeviceCopy(['league', '2'])).toMatchObject({ data: { a: 1 } });
  });

  test('H3 nothing painted and an empty device: the viewer is put and keepViewer claims the device', () => {
    loadAs({ id: 3, username: 'carol' }, undefined);

    expect(anotherTab().deviceViewer()).toEqual({ id: 3, username: 'carol' });
  });

  // A damaged copy whose id is the string '41' is not the server's 41: strict inequality replaces it.
  test('H4 a painted id of the string "41" against the server\'s 41: the device ends up named for 41, as a number', () => {
    claimDevice({ id: '41', username: 'damaged' });

    loadAs({ id: 41, username: 'ada' }, '41');

    const viewer = anotherTab().deviceViewer();
    expect(viewer).toEqual({ id: 41, username: 'ada' });
    expect(typeof viewer.id).toBe('number');
  });
});

// A viewer copy is bound to the session mark (ADR 0074): an older bundle's logout removes the hint, and its login writes
// '1', so neither leaves a copy usable, while a token refresh keeps the mark and the copy with it.
describe('the device binding to the session mark (ADR 0074)', () => {
  // A new page load: a fresh module instance reads the device the way a new page does.
  const freshModule = (path) => {
    let loaded;
    jest.isolateModules(() => {
      loaded = require(path);
    });
    return loaded;
  };

  beforeEach(() => {
    clearToken();
    releaseDevice();
    localStorage.clear();
  });

  afterEach(() => {
    clearToken();
    releaseDevice();
    localStorage.clear();
  });

  test('J1 an older bundle\'s logout (the hint removed) leaves the viewer copy unusable, even when its login writes \'1\'', () => {
    setToken('a-jwt');
    keepViewer({ type: 'SET_USER', payload: { id: 7, username: 'ada' } });
    saveDeviceCopy(['league', '7'], { a: 1 });

    localStorage.removeItem(SESSION_HINT_KEY); // the older bundle's logout

    expect(freshModule('../../lib/deviceCopy').deviceViewer()).toBeUndefined();
    localStorage.setItem(SESSION_HINT_KEY, '1'); // the older bundle's login
    expect(freshModule('../reducers/user.reducer').default(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('J2 a token refresh keeps the mark, so a fresh page still reads viewer 7', () => {
    setToken('a-jwt');
    keepViewer({ type: 'SET_USER', payload: { id: 7, username: 'ada' } });
    const mark = sessionMark();

    setToken('another-access-token'); // a token refresh

    expect(mark).toEqual(expect.any(String));
    expect(sessionMark()).toBe(mark);
    expect(freshModule('../../lib/deviceCopy').deviceViewer()).toEqual({ id: 7, username: 'ada' });
  });
});
