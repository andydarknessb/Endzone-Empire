import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import apiClient, {
  clearToken,
  currentSession,
  getToken,
  isSessionRefusal,
  isStaleSessionRefusal,
  onTokenRefreshed,
  refreshTokens,
  setToken,
  startSession,
} from './apiClient';
import { hasSessionHint, setSessionHint } from '../lib/sessionHint';

describe('in-memory access token', () => {
  afterEach(clearToken);

  test('stores the access token only in memory', () => {
    setToken('abc123');
    expect(getToken()).toBe('abc123');
    expect(localStorage.getItem('endzone_token')).toBeNull();
    expect(localStorage.getItem('endzone_refresh')).toBeNull();
  });

  test('clearToken removes the in-memory token', () => {
    setToken('abc123');
    clearToken();
    expect(getToken()).toBeNull();
  });
});

describe('public-tree session hint', () => {
  afterEach(clearToken);

  test('follows the token lifecycle without ever storing the token', () => {
    expect(hasSessionHint()).toBe(false);
    setToken('abc123');
    expect(hasSessionHint()).toBe(true);
    const mark = localStorage.getItem('endzone_session_hint');
    expect(typeof mark).toBe('string');
    expect(mark).not.toBe('');
    expect(mark).not.toBe('abc123');
    clearToken();
    expect(hasSessionHint()).toBe(false);
  });
});

describe('apiClient request interceptor', () => {
  let mock;

  beforeEach(() => {
    mock = new MockAdapter(apiClient);
  });

  afterEach(() => {
    mock.restore();
    clearToken();
  });

  test('uses credentials and attaches the in-memory bearer token', async () => {
    setToken('my-jwt-token');
    mock.onGet('/api/players').reply(200, {});
    await apiClient.get('/api/players');
    expect(apiClient.defaults.withCredentials).toBe(true);
    expect(mock.history.get[0].headers.Authorization).toBe('Bearer my-jwt-token');
  });
});

describe('cookie-backed refresh', () => {
  let apiMock;
  let axiosMock;

  beforeEach(() => {
    apiMock = new MockAdapter(apiClient);
    axiosMock = new MockAdapter(axios);
    clearToken();
  });

  afterEach(() => {
    apiMock.restore();
    axiosMock.restore();
    clearToken();
  });

  test('refreshes with credentials, stores only the access token, and retries', async () => {
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(200, {
      token: 'fresh-jwt',
      user: { id: 1 },
    });
    apiMock
      .onGet('/api/team')
      .replyOnce(401)
      .onGet('/api/team')
      .replyOnce((config) => {
        expect(config.headers.Authorization).toBe('Bearer fresh-jwt');
        return [200, { ok: true }];
      });

    await expect(apiClient.get('/api/team')).resolves.toMatchObject({ data: { ok: true } });
    expect(getToken()).toBe('fresh-jwt');
    expect(hasSessionHint()).toBe(true);
    expect(axiosMock.history.post[0].withCredentials).toBe(true);
    expect(localStorage.getItem('endzone_refresh')).toBeNull();
  });

  test('retries a cookie rotation race once', async () => {
    axiosMock
      .onPost('/api/auth/refresh?optional=1')
      .replyOnce(401)
      .onPost('/api/auth/refresh?optional=1')
      .replyOnce(200, { token: 'winner-jwt', user: { id: 1 } });

    await expect(refreshTokens()).resolves.toBe('winner-jwt');
    expect(axiosMock.history.post).toHaveLength(2);
  });

  // A deploy 503 or a dropped connection says nothing about the refresh cookie,
  // so the user stays signed in and the caller sees the refresh failure itself.
  test.each([
    ['answers 503', (mock) => mock.onPost('/api/auth/refresh?optional=1').reply(503), { response: { status: 503 } }],
    ['has a network error', (mock) => mock.onPost('/api/auth/refresh?optional=1').networkError(), { message: 'Network Error' }],
  ])('keeps the session when refresh %s', async (_name, arrange, rejection) => {
    setToken('live-jwt');
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);
    arrange(axiosMock);
    apiMock.onGet('/api/team').reply(401);

    await expect(apiClient.get('/api/team')).rejects.toMatchObject(rejection);

    expect(getToken()).toBe('live-jwt');
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener('auth:session-expired', expired);
  });

  test('clears the access token and expires the session when refresh fails', async () => {
    setToken('stale-jwt');
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(401);
    apiMock.onGet('/api/team').reply(401);

    await expect(apiClient.get('/api/team')).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(getToken()).toBeNull();
    expect(hasSessionHint()).toBe(false);
    expect(expired).toHaveBeenCalled();
    expect(axiosMock.history.post).toHaveLength(2);
    window.removeEventListener('auth:session-expired', expired);
  });

  // An anonymous visitor has no refresh cookie, and the server answers that
  // with 204 and no body (`.reply(204, '')` models the browser, where axios gives
  // data === ''; a bare `.reply(204)` gives undefined and hides the old client's
  // bug). That is "no session", not a token to store.
  describe('a refresh answered 204 (no refresh cookie, no session)', () => {
    test('refreshTokens rejects with a session refusal and stores no token', async () => {
      axiosMock.onPost('/api/auth/refresh?optional=1').reply(204, '');

      const error = await refreshTokens().catch((e) => e);

      expect(isSessionRefusal(error)).toBe(true);
      expect(axiosMock.history.post[0].url.endsWith('/api/auth/refresh?optional=1')).toBe(true);
      expect(getToken()).toBeNull();
      expect(hasSessionHint()).toBe(false);
      // Not the 401 rotation-race path: it is not retried.
      expect(axiosMock.history.post).toHaveLength(1);
    });

    test('a 401 on a normal request expires the session and is never replayed', async () => {
      const expired = jest.fn();
      window.addEventListener('auth:session-expired', expired);
      axiosMock.onPost('/api/auth/refresh?optional=1').reply(204, '');
      apiMock.onGet('/api/team').reply(401);

      await expect(apiClient.get('/api/team')).rejects.toMatchObject({
        response: { status: 401 },
      });

      expect(getToken()).toBeNull();
      expect(expired).toHaveBeenCalledTimes(1);
      expect(apiMock.history.get).toHaveLength(1);
      expect(axiosMock.history.post).toHaveLength(1);
      window.removeEventListener('auth:session-expired', expired);
    });
  });

  test('a refresh answered after logout does not re-install the token', async () => {
    const refreshed = jest.fn();
    const unsubscribe = onTokenRefreshed(refreshed);
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
      answer = () => release([200, { token: 'late-jwt', user: { id: 1 } }]);
      onWire();
    }));

    const pending = refreshTokens().catch((e) => e);
    await sent;
    clearToken(); // the Manager logs out while the refresh is on the wire
    answer();

    const outcome = await pending;
    expect(outcome).toBeInstanceOf(Error);
    expect(getToken()).toBeNull();
    expect(hasSessionHint()).toBe(false);
    expect(refreshed).not.toHaveBeenCalled();
    unsubscribe();
  });

  test('a refresh answered after a logout and a new login leaves the new session in place', async () => {
    setToken('a-jwt');
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
      answer = () => release([200, { token: 'a-late-jwt', user: { id: 1 } }]);
      onWire();
    }));
    apiMock.onGet('/api/team').reply(401);

    const request = apiClient.get('/api/team').catch((e) => e);
    await sent;
    clearToken(); // logout
    setToken('b-jwt'); // the same browser logs in again
    answer();

    const outcome = await request;
    expect(outcome.response.status).toBe(401);
    expect(getToken()).toBe('b-jwt');
    expect(hasSessionHint()).toBe(true);
  });

  // A refusal answers the session the refresh started under. After a logout and re-login
  // it answers the session that ended, so it must not clear the one now in place.
  test('a refresh refused on its POST and its retry after a logout and re-login leaves the new session in place', async () => {
    setToken('a-jwt');
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);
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
    apiMock.onGet('/api/team').reply(401);

    const request = apiClient.get('/api/team').catch((e) => e);
    await sent;
    clearToken(); // logout while the refresh is on the wire
    setToken('b-jwt'); // the same browser logs in again
    refuse(); // the POST is refused, and so is the 75 ms retry

    const outcome = await request;
    expect(isStaleSessionRefusal(outcome)).toBe(true);
    expect(outcome.response.status).toBe(401);
    expect(getToken()).toBe('b-jwt');
    expect(hasSessionHint()).toBe(true);
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener('auth:session-expired', expired);
  });

  // A login starts a new session generation: an anonymous refresh (a hard load)
  // answered 200 after it must not install its account's token over the login.
  test('a refresh started anonymously and answered after startSession leaves the new session in place', async () => {
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
      answer = () => release([200, { token: 'a-late-jwt', user: { id: 1 } }]);
      onWire();
    }));

    const refresh = refreshTokens().catch((e) => e);
    await sent;
    startSession('b-jwt'); // the login lands while the anonymous refresh is on the wire
    answer();

    expect(await refresh).toBeInstanceOf(Error);
    expect(getToken()).toBe('b-jwt');
    expect(hasSessionHint()).toBe(true);
  });

  test('a refresh answered 204 after a logout and re-login leaves the new session in place', async () => {
    setToken('a-jwt');
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
      answer = () => release([204, '']);
      onWire();
    }));
    apiMock.onGet('/api/team').reply(401);

    const request = apiClient.get('/api/team').catch((e) => e);
    await sent;
    clearToken(); // logout while the refresh is on the wire
    setToken('b-jwt'); // the same browser logs in again
    answer();

    const outcome = await request;
    expect(isStaleSessionRefusal(outcome)).toBe(true);
    expect(getToken()).toBe('b-jwt');
    expect(hasSessionHint()).toBe(true);
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener('auth:session-expired', expired);
  });

  test('a 401 on a request sent before a logout is not refreshed once the logout has happened', async () => {
    setToken('a-jwt');
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    apiMock.onGet('/api/team').reply(() => new Promise((release) => {
      answer = () => release([401]);
      onWire();
    }));

    const request = apiClient.get('/api/team').catch((e) => e);
    await sent;
    clearToken(); // logout while the request is on the wire
    answer();

    const outcome = await request;
    expect(outcome.response.status).toBe(401);
    expect(axiosMock.history.post).toHaveLength(0);
  });

  test('after a logout a refresh starts its own request, not the one from the old session', async () => {
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(204, '');

    const oldSession = refreshTokens().catch((e) => e);
    clearToken(); // logout: the refresh in flight belongs to the old session
    const newSession = refreshTokens().catch((e) => e);
    await Promise.all([oldSession, newSession]);

    expect(axiosMock.history.post).toHaveLength(2);
  });

  // The anonymous refresh's 204 belongs to the session before the login: the login
  // must start a refresh of its own rather than join it.
  test('after startSession a refresh starts its own request, not the one from the anonymous session', async () => {
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(204, '');

    const anonymous = refreshTokens().catch((e) => e);
    startSession('b-jwt'); // the login: the refresh in flight belongs to the session before it
    const loggedIn = refreshTokens().catch((e) => e);
    await Promise.all([anonymous, loggedIn]);

    expect(axiosMock.history.post).toHaveLength(2);
  });

  // A superseded refresh settling after a logout must not clear the refresh the
  // logout left in flight, or a third caller starts a duplicate POST on the same cookie.
  test('a superseded refresh settling does not clear the newer refresh in flight', async () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const held = [];
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => {
      if (held.length >= 2) return [200, { token: 'c-jwt', user: { id: 1 } }];
      return new Promise((release) => { held.push(release); });
    });

    const superseded = refreshTokens().catch((e) => e); // refresh A on the wire
    clearToken(); // logout: A now belongs to the session that ended
    const newer = refreshTokens(); // refresh B on the wire
    await settle();
    held[0]([200, { token: 'a-jwt', user: { id: 1 } }]);
    await superseded; // A settles as SESSION_ENDED and installs nothing

    const third = refreshTokens(); // must join B, not start a new POST
    held[1]([200, { token: 'b-jwt', user: { id: 1 } }]);

    await expect(third).resolves.toBe('b-jwt');
    await expect(newer).resolves.toBe('b-jwt');
    expect(axiosMock.history.post).toHaveLength(2);
  });

  test('isSessionRefusal is true for a 401 and false for a network or server failure', () => {
    expect(isSessionRefusal({ response: { status: 401 } })).toBe(true);
    expect(isSessionRefusal({ response: { status: 400 } })).toBe(false);
    expect(isSessionRefusal({ response: { status: 500 } })).toBe(false);
    expect(isSessionRefusal(new Error('Network Error'))).toBe(false);
    expect(isSessionRefusal(undefined)).toBe(false);
  });

  test('does not refresh-loop on auth endpoints', async () => {
    apiMock.onPost('/api/auth/login').reply(401);
    await expect(apiClient.post('/api/auth/login', {})).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(axiosMock.history.post).toHaveLength(0);
  });

  test('concurrent 401s share one refresh request', async () => {
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(200, { token: 'fresh-jwt', user: { id: 1 } });
    apiMock.onGet('/api/a').replyOnce(401).onGet('/api/a').replyOnce(200, {});
    apiMock.onGet('/api/b').replyOnce(401).onGet('/api/b').replyOnce(200, {});

    await Promise.all([apiClient.get('/api/a'), apiClient.get('/api/b')]);
    expect(axiosMock.history.post).toHaveLength(1);
  });
});

describe('a request sent before a hinted session is restored (ADR 0074)', () => {
  let apiMock;
  let axiosMock;

  beforeEach(() => {
    apiMock = new MockAdapter(apiClient);
    axiosMock = new MockAdapter(axios);
    clearToken();
  });

  afterEach(() => {
    apiMock.restore();
    axiosMock.restore();
    clearToken();
  });

  test('A1 with the session hint and no token, the refresh goes first and the GET goes out once with its token', async () => {
    setSessionHint(true);
    let postsSeenByGet;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(200, { token: 'fresh-jwt', user: { id: 1 } });
    apiMock.onGet('/api/league/7').reply((config) => {
      postsSeenByGet = axiosMock.history.post.length;
      return config.headers.Authorization === 'Bearer fresh-jwt' ? [200, { ok: true }] : [401];
    });

    await expect(apiClient.get('/api/league/7')).resolves.toMatchObject({ data: { ok: true } });

    expect(postsSeenByGet).toBe(1);
    expect(apiMock.history.get).toHaveLength(1);
    expect(apiMock.history.get[0].headers.Authorization).toBe('Bearer fresh-jwt');
  });

  test('A2 three requests started in the same tick share one refresh and each goes out once with the token', async () => {
    setSessionHint(true);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(200, { token: 'fresh-jwt', user: { id: 1 } });
    apiMock.onGet('/api/a').reply(200, {}).onGet('/api/b').reply(200, {}).onGet('/api/c').reply(200, {});

    await Promise.all([apiClient.get('/api/a'), apiClient.get('/api/b'), apiClient.get('/api/c')]);

    expect(axiosMock.history.post).toHaveLength(1);
    expect(apiMock.history.get).toHaveLength(3);
    apiMock.history.get.forEach((request) => expect(request.headers.Authorization).toBe('Bearer fresh-jwt'));
  });

  // The refresh never answers: an anonymous GET that waited for it would hang and fail this test.
  test('A3 an anonymous visitor (no hint, no token) sends the GET at once, bare, and makes no refresh', async () => {
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise(() => {}));
    apiMock.onGet('/api/league/7').reply(200, {});

    await apiClient.get('/api/league/7');

    expect(axiosMock.history.post).toHaveLength(0);
    expect(apiMock.history.get[0].headers.Authorization).toBeUndefined();
  });

  test('A4 with a token already set, the GET carries it and no refresh is made', async () => {
    setToken('t');
    apiMock.onGet('/api/league/7').reply(200, {});

    await apiClient.get('/api/league/7');

    expect(axiosMock.history.post).toHaveLength(0);
    expect(apiMock.history.get[0].headers.Authorization).toBe('Bearer t');
  });

  test('A5 an /api/auth/ request is sent at once, with no refresh before it, even with the hint and no token', async () => {
    setSessionHint(true);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(200, { token: 'fresh-jwt', user: { id: 1 } });
    apiMock.onPost('/api/auth/login').reply(200, {});

    await apiClient.post('/api/auth/login', {});

    expect(axiosMock.history.post).toHaveLength(0);
    expect(apiMock.history.post).toHaveLength(1);
  });

  // A refused refresh is a session that is over: no request is sent under it, and the session ends once for all waiters.
  test('A6 a refused refresh sends no GET, rejects with a refusal, and ends the session once', async () => {
    setSessionHint(true);
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(401);
    apiMock.onGet('/api/league/7').reply(200, {});

    try {
      const outcome = await apiClient.get('/api/league/7').catch((e) => e);

      expect(isSessionRefusal(outcome)).toBe(true);
      expect(isStaleSessionRefusal(outcome)).toBe(false);
      expect(outcome.message).toBe('Your session has ended. Log in to continue.');
      expect(apiMock.history.get).toHaveLength(0);
      expect(axiosMock.history.post).toHaveLength(2);
      expect(getToken()).toBeNull();
      expect(hasSessionHint()).toBe(false);
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('auth:session-expired', expired);
    }
  });

  test('A6b three GETs started in the same tick on a refused session: none is sent, two refresh POSTs, one session-expired', async () => {
    setSessionHint(true);
    const expired = jest.fn();
    window.addEventListener('auth:session-expired', expired);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(401);
    apiMock.onGet('/api/a').reply(200, {}).onGet('/api/b').reply(200, {}).onGet('/api/c').reply(200, {});

    try {
      const outcomes = await Promise.all(
        ['/api/a', '/api/b', '/api/c'].map((url) => apiClient.get(url).catch((e) => e))
      );

      outcomes.forEach((outcome) => expect(isSessionRefusal(outcome)).toBe(true));
      expect(apiMock.history.get).toHaveLength(0);
      expect(axiosMock.history.post).toHaveLength(2);
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('auth:session-expired', expired);
    }
  });

  test('A7 a refresh answered 204 (no cookie) sends no GET, makes one refresh POST, and ends the session as a refusal', async () => {
    setSessionHint(true);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(204, '');
    apiMock.onGet('/api/league/7').reply(200, {});

    const outcome = await apiClient.get('/api/league/7').catch((e) => e);

    expect(isSessionRefusal(outcome)).toBe(true);
    expect(apiMock.history.get).toHaveLength(0);
    expect(axiosMock.history.post).toHaveLength(1);
    expect(hasSessionHint()).toBe(false);
  });

  // A 500 is not retried (only a 401 is), so one refresh POSTs and the GET goes out bare, as it did before the wait.
  test('A8 a refresh answered 500 lets the GET go out bare and returns its own answer', async () => {
    setSessionHint(true);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(500);
    apiMock.onGet('/api/league/7').reply(200, { ok: true });

    await expect(apiClient.get('/api/league/7')).resolves.toMatchObject({ data: { ok: true } });

    expect(axiosMock.history.post).toHaveLength(1);
    expect(apiMock.history.get).toHaveLength(1);
    expect(apiMock.history.get[0].headers.Authorization).toBeUndefined();
  });

  test('A9 a logout while the refresh is on the wire: the waiting GET is not sent and rejects as stale', async () => {
    setSessionHint(true);
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
      answer = () => release([200, { token: 'late-jwt', user: { id: 1 } }]);
      onWire();
    }));
    apiMock.onGet('/api/league/7').reply(200, {});

    const request = apiClient.get('/api/league/7').catch((e) => e);
    await sent;
    clearToken(); // logout while the refresh is on the wire
    answer();

    const outcome = await request;
    expect(isStaleSessionRefusal(outcome)).toBe(true);
    expect(outcome.message).toBe('That request was not sent because the session changed.');
    expect(apiMock.history.get).toHaveLength(0);
    expect(getToken()).toBeNull();
  });

  test('A10 a new login while the refresh is on the wire: the waiting POST is not sent and rejects as stale', async () => {
    setSessionHint(true);
    let onWire;
    const sent = new Promise((resolve) => { onWire = resolve; });
    let answer;
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(() => new Promise((release) => {
      answer = () => release([200, { token: 'late-jwt', user: { id: 1 } }]);
      onWire();
    }));
    apiMock.onPost('/api/league/7/something').reply(200, {});

    const request = apiClient.post('/api/league/7/something', {}).catch((e) => e);
    await sent;
    startSession('other'); // a new login while the refresh is on the wire
    answer();

    const outcome = await request;
    expect(isStaleSessionRefusal(outcome)).toBe(true);
    expect(outcome.message).toBe('That request was not sent because the session changed.');
    expect(apiMock.history.post).toHaveLength(0);
    expect(getToken()).toBe('other');
  });

  test('A11 the wait does not alter the refresh rejection: a direct refreshTokens() and a gated GET both see a refusal, and the direct one is not stale', async () => {
    setSessionHint(true);
    axiosMock.onPost('/api/auth/refresh?optional=1').reply(401);
    apiMock.onGet('/api/league/7').reply(200, {});

    const direct = refreshTokens().catch((e) => e);
    const gated = apiClient.get('/api/league/7').catch((e) => e);
    const [directOutcome, gatedOutcome] = await Promise.all([direct, gated]);

    expect(isSessionRefusal(directOutcome)).toBe(true);
    expect(directOutcome.staleSession).toBeUndefined();
    expect(isSessionRefusal(gatedOutcome)).toBe(true);
    expect(apiMock.history.get).toHaveLength(0);
  });
});

describe('currentSession (ADR 0074)', () => {
  let axiosMock;

  beforeEach(() => {
    axiosMock = new MockAdapter(axios);
    clearToken();
  });

  afterEach(() => {
    axiosMock.restore();
    clearToken();
  });

  test('G1 changes on a logout and on a new session, and not on a successful refresh', async () => {
    const beforeLogout = currentSession();
    clearToken();
    expect(currentSession()).not.toBe(beforeLogout);

    const beforeLogin = currentSession();
    startSession('t');
    expect(currentSession()).not.toBe(beforeLogin);

    axiosMock.onPost('/api/auth/refresh?optional=1').reply(200, { token: 'fresh-jwt', user: { id: 1 } });
    const beforeRefresh = currentSession();
    await refreshTokens();
    expect(currentSession()).toBe(beforeRefresh);
  });
});
