import { waitFor } from '@testing-library/react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { createDraftSocket, onReconnect } from './socket';
import { setToken, getToken, clearToken, refreshTokens } from './apiClient';
import { setSessionHint } from '../lib/sessionHint';

jest.mock('socket.io-client', () => ({
  io: jest.fn(),
}));

describe('createDraftSocket', () => {
  beforeEach(() => {
    // CRA's resetMocks wipes factory-inline implementations before each test,
    // so the fake socket has to be (re)installed here.
    io.mockImplementation(() => ({ on: jest.fn(), emit: jest.fn(), disconnect: jest.fn() }));
  });

  afterEach(() => {
    clearToken();
    io.mockClear();
  });

  test('connects to "/" with reconnection enabled and backoff configured', () => {
    createDraftSocket();

    expect(io).toHaveBeenCalledWith(
      '/',
      expect.objectContaining({
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 15000,
        randomizationFactor: 0.5,
        reconnectionAttempts: Infinity,
      })
    );
  });

  test('passes auth as a callback function (not a frozen object) so a rotated token is picked up on every reconnect', () => {
    setToken('draft-jwt');

    createDraftSocket();

    const options = io.mock.calls[0][1];
    expect(typeof options.auth).toBe('function');

    const cb = jest.fn();
    options.auth(cb);
    expect(cb).toHaveBeenCalledWith({ token: 'draft-jwt' });
  });

  test('the auth callback yields a null token when the user is not logged in', () => {
    clearToken();

    createDraftSocket();

    const options = io.mock.calls[0][1];
    const cb = jest.fn();
    options.auth(cb);
    expect(cb).toHaveBeenCalledWith({ token: null });
  });

  test('the auth callback re-reads the token on each invocation (fresh on every reconnect attempt)', () => {
    setToken('first-jwt');
    createDraftSocket();
    const options = io.mock.calls[0][1];

    const cb1 = jest.fn();
    options.auth(cb1);
    expect(cb1).toHaveBeenCalledWith({ token: 'first-jwt' });

    setToken('rotated-jwt');
    const cb2 = jest.fn();
    options.auth(cb2);
    expect(cb2).toHaveBeenCalledWith({ token: 'rotated-jwt' });
  });

  test('returns the socket instance created by io()', () => {
    const result = createDraftSocket();
    expect(result).toBe(io.mock.results[0].value);
  });

  test('listens for connect_error so an expired JWT is refreshed and the socket revived', () => {
    const socket = createDraftSocket();

    const registered = socket.on.mock.calls.find(([event]) => event === 'connect_error');
    expect(registered).toBeDefined();

    // A non-auth connect error (e.g. server briefly down) must not throw
    const [, handler] = registered;
    expect(() => handler(new Error('xhr poll error'))).not.toThrow();
  });

  describe('when the handshake is rejected as unauthorized', () => {
    let expired;
    const onExpired = () => { expired += 1; };

    beforeEach(() => {
      expired = 0;
      window.addEventListener('auth:session-expired', onExpired);
    });

    afterEach(() => {
      window.removeEventListener('auth:session-expired', onExpired);
      jest.restoreAllMocks();
    });

    function failHandshake() {
      const socket = createDraftSocket();
      const [, handler] = socket.on.mock.calls.find(([event]) => event === 'connect_error');
      handler(new Error('unauthorized'));
    }

    test('a refused refresh (401) clears the token and ends the session', async () => {
      setToken('revoked-jwt');
      jest.spyOn(axios, 'post').mockRejectedValue({ response: { status: 401 } });

      failHandshake();

      await waitFor(() => expect(expired).toBe(1));
      expect(getToken()).toBeNull();
    });

    test('a 5xx refresh failure leaves the session alone', async () => {
      setToken('still-good-jwt');
      const post = jest.spyOn(axios, 'post').mockRejectedValue({ response: { status: 503 } });

      failHandshake();

      await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(expired).toBe(0);
      expect(getToken()).toBe('still-good-jwt');
    });

    test('a dropped link (no response) leaves the session alone', async () => {
      setToken('still-good-jwt');
      const post = jest.spyOn(axios, 'post').mockRejectedValue(new Error('Network Error'));

      failHandshake();

      await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(expired).toBe(0);
      expect(getToken()).toBe('still-good-jwt');
    });
  });
});

describe('telling the server about a refreshed token', () => {
  let sockets;

  beforeEach(() => {
    sockets = [];
    io.mockImplementation(() => {
      const socket = { connected: true, active: true, on: jest.fn(), emit: jest.fn(), disconnect: jest.fn() };
      sockets.push(socket);
      return socket;
    });
    jest.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'renewed-jwt' } });
  });

  afterEach(() => {
    clearToken();
    jest.restoreAllMocks();
  });

  test('a successful refresh makes each live draft socket emit auth:refresh with the new token', async () => {
    createDraftSocket();
    createDraftSocket();

    await refreshTokens();

    expect(sockets).toHaveLength(2);
    sockets.forEach((socket) => expect(socket.emit).toHaveBeenCalledWith('auth:refresh', { token: 'renewed-jwt' }));
  });

  test('a refused refresh tells no socket anything', async () => {
    createDraftSocket();
    axios.post.mockRejectedValue({ response: { status: 503 } });

    await expect(refreshTokens()).rejects.toBeDefined();

    expect(sockets[0].emit).not.toHaveBeenCalled();
  });

  test('a socket that is not connected is skipped; its next connect reads the fresh token', async () => {
    createDraftSocket();
    sockets[0].connected = false;

    await refreshTokens();

    expect(sockets[0].emit).not.toHaveBeenCalled();
  });

  test('a destroyed socket (closed, server-ended or refused at the handshake) is no longer told', async () => {
    createDraftSocket();
    createDraftSocket();
    sockets[0].active = false;

    await refreshTokens();

    expect(sockets[0].emit).not.toHaveBeenCalled();
    expect(sockets[1].emit).toHaveBeenCalledTimes(1);

    sockets[0].active = true;
    sockets[0].connected = true;
    await refreshTokens();
    expect(sockets[0].emit).not.toHaveBeenCalled();
  });
});

describe('recovering from a server-initiated disconnect (#2556)', () => {
  let socket;
  const handlerFor = (event) => socket.on.mock.calls.find(([name]) => name === event)[1];

  beforeEach(() => {
    io.mockImplementation(() => {
      socket = {
        connected: true, active: true, on: jest.fn(), once: jest.fn(), emit: jest.fn(), connect: jest.fn(),
        disconnect: jest.fn(), io: { emit: jest.fn(), on: jest.fn(), off: jest.fn() },
      };
      return socket;
    });
    jest.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'renewed-jwt' } });
  });

  afterEach(() => {
    clearToken();
    jest.restoreAllMocks();
  });

  test('refreshes the token, then reconnects, and keeps telling the server about later refreshes', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    socket.active = false; // socket.io does not reconnect after a server disconnect

    handlerFor('disconnect')('io server disconnect');

    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));
    expect(getToken()).toBe('renewed-jwt');

    // socket.connect() skips the manager's 'reconnect', so rooms and feeds that
    // rejoin on onReconnect hear it once the socket is back: their handlers run here.
    expect(socket.io.emit).not.toHaveBeenCalled();
    expect(socket.io.on).not.toHaveBeenCalled();
    const revived = jest.fn();
    onReconnect(socket, revived);
    expect(revived).not.toHaveBeenCalled();
    socket.once.mock.calls.find(([name]) => name === 'connect')[1]();
    expect(revived).toHaveBeenCalledTimes(1);
    expect(socket.io.emit).not.toHaveBeenCalled();

    socket.active = true;
    axios.post.mockResolvedValue({ data: { token: 'renewed-again' } });
    await refreshTokens();
    expect(socket.emit).toHaveBeenCalledWith('auth:refresh', { token: 'renewed-again' });
  });

  test('does not reconnect a socket this client closed, or one that dropped (socket.io retries those)', async () => {
    createDraftSocket();

    handlerFor('disconnect')('io client disconnect');
    handlerFor('disconnect')('transport close');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(axios.post).not.toHaveBeenCalled();
    expect(socket.connect).not.toHaveBeenCalled();
  });

  test('a refused refresh (401) ends the session instead of reconnecting', async () => {
    const onExpired = jest.fn();
    window.addEventListener('auth:session-expired', onExpired);
    setToken('revoked-jwt');
    axios.post.mockRejectedValue({ response: { status: 401 } });
    createDraftSocket();

    handlerFor('disconnect')('io server disconnect');

    await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
    window.removeEventListener('auth:session-expired', onExpired);
    expect(socket.connect).not.toHaveBeenCalled();
  });

  test('a revive refused after a logout and re-login leaves the new session in place', async () => {
    const onExpired = jest.fn();
    window.addEventListener('auth:session-expired', onExpired);
    setToken('a-jwt');
    const refusal = { response: { status: 401 } };
    let refuseFirst;
    axios.post
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { refuseFirst = () => reject(refusal); }))
      .mockRejectedValueOnce(refusal);
    createDraftSocket();
    socket.active = false;

    handlerFor('disconnect')('io server disconnect');
    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
    clearToken(); // logout while the revive's refresh is on the wire
    setToken('b-jwt'); // the same browser logs in again
    refuseFirst(); // the POST is refused, and so is the 75 ms retry

    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0)); // let the retry's refusal settle
    expect(getToken()).toBe('b-jwt');
    expect(onExpired).not.toHaveBeenCalled();
    window.removeEventListener('auth:session-expired', onExpired);
  });

  test('on connect it re-sends the current token, covering a refresh that landed before the socket was connected', () => {
    createDraftSocket();
    setToken('renewed-while-connecting');

    handlerFor('connect')();

    expect(socket.emit).toHaveBeenCalledWith('auth:refresh', { token: 'renewed-while-connecting' });
  });

  test('on connect it sends nothing when there is no token', () => {
    clearToken();
    createDraftSocket();

    handlerFor('connect')();

    expect(socket.emit).not.toHaveBeenCalled();
  });
});

describe('recovering from a handshake refused as unauthorized (#2740)', () => {
  let socket;
  const handlerFor = (event) => socket.on.mock.calls.find(([name]) => name === event)[1];

  beforeEach(() => {
    io.mockImplementation(() => {
      socket = {
        connected: false, active: true, on: jest.fn(), once: jest.fn(), emit: jest.fn(), connect: jest.fn(),
        disconnect: jest.fn(), io: { emit: jest.fn(), on: jest.fn(), off: jest.fn() },
      };
      return socket;
    });
    jest.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'renewed-jwt' } });
  });

  afterEach(() => {
    clearToken();
    jest.restoreAllMocks();
  });

  test('after a successful refresh it connects once, and runs the onReconnect handlers on the next connect', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    socket.active = false; // socket.io destroys a socket refused at the handshake

    handlerFor('connect_error')(new Error('unauthorized'));

    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));
    expect(getToken()).toBe('renewed-jwt');

    const revived = jest.fn();
    onReconnect(socket, revived);
    expect(revived).not.toHaveBeenCalled();
    socket.once.mock.calls.find(([name]) => name === 'connect')[1]();
    expect(revived).toHaveBeenCalledTimes(1);
  });

  test('keeps telling the server about later refreshes once it is back', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    socket.active = false;

    handlerFor('connect_error')(new Error('unauthorized'));
    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));

    socket.active = true;
    socket.connected = true;
    axios.post.mockResolvedValue({ data: { token: 'renewed-again' } });
    await refreshTokens();
    expect(socket.emit).toHaveBeenCalledWith('auth:refresh', { token: 'renewed-again' });
  });

  test('a refused refresh (401) ends the session instead of connecting', async () => {
    const onExpired = jest.fn();
    window.addEventListener('auth:session-expired', onExpired);
    setToken('revoked-jwt');
    axios.post.mockRejectedValue({ response: { status: 401 } });
    createDraftSocket();
    socket.active = false;

    handlerFor('connect_error')(new Error('unauthorized'));

    await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
    window.removeEventListener('auth:session-expired', onExpired);
    expect(getToken()).toBeNull();
    expect(socket.connect).not.toHaveBeenCalled();
  });

  test('a handshake refused as unauthorized right after a revive does not revive again', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    socket.active = false;
    handlerFor('connect_error')(new Error('unauthorized'));
    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));

    handlerFor('connect_error')(new Error('unauthorized'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  test('handlers the manager reconnect already ran are not run again by the revive connect', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    const handler = jest.fn();
    onReconnect(socket, handler);
    socket.io.on.mock.calls
      .filter(([name]) => name === 'reconnect')
      .forEach(([, listener]) => listener());
    expect(handler).toHaveBeenCalledTimes(1);

    socket.active = false;
    handlerFor('connect_error')(new Error('unauthorized'));
    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));

    socket.once.mock.calls.find(([name]) => name === 'connect')[1]();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test('a connect_error that is not unauthorized neither refreshes nor connects', async () => {
    setToken('stale-jwt');
    createDraftSocket();

    handlerFor('connect_error')(new Error('xhr poll error'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(axios.post).not.toHaveBeenCalled();
    expect(socket.connect).not.toHaveBeenCalled();
  });

  test('once the revived socket has connected, a later unauthorized refusal refreshes again', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    socket.active = false;
    handlerFor('connect_error')(new Error('unauthorized'));
    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));
    socket.once.mock.calls.find(([name]) => name === 'connect')[1]();

    socket.active = false;
    handlerFor('connect_error')(new Error('unauthorized'));
    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
  });

  test('a manager reconnect that a normal connect already delivered does not suppress a later revive', async () => {
    setToken('stale-jwt');
    createDraftSocket();
    const handler = jest.fn();
    onReconnect(socket, handler);
    socket.io.on.mock.calls
      .filter(([name]) => name === 'reconnect')
      .forEach(([, listener]) => listener());
    handlerFor('connect')();

    socket.active = false;
    handlerFor('disconnect')('io server disconnect');
    await waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));
    socket.once.mock.calls.find(([name]) => name === 'connect')[1]();
    expect(handler).toHaveBeenCalledTimes(2);
  });
});

describe('createDraftSocket with a test harness installed', () => {
  beforeEach(() => {
    io.mockImplementation(() => ({ on: jest.fn(), emit: jest.fn(), disconnect: jest.fn() }));
  });

  afterEach(() => {
    delete window.__ENDZONE_TEST_SOCKET_FACTORY__;
    io.mockClear();
  });

  test('returns the harness-provided socket instead of calling io() when window.__ENDZONE_TEST_SOCKET_FACTORY__ is set', () => {
    const fakeSocket = { on: jest.fn(), emit: jest.fn(), disconnect: jest.fn(), io: { on: jest.fn(), off: jest.fn() } };
    const factory = jest.fn(() => fakeSocket);
    window.__ENDZONE_TEST_SOCKET_FACTORY__ = factory;

    const result = createDraftSocket();

    expect(factory).toHaveBeenCalledTimes(1);
    expect(result).toBe(fakeSocket);
    expect(io).not.toHaveBeenCalled();
  });

  test('falls back to a real io() connection once the harness global is removed', () => {
    window.__ENDZONE_TEST_SOCKET_FACTORY__ = jest.fn(() => ({}));
    delete window.__ENDZONE_TEST_SOCKET_FACTORY__;

    createDraftSocket();

    expect(io).toHaveBeenCalledTimes(1);
  });
});

describe('onReconnect', () => {
  test('registers the handler on the manager-level "reconnect" event', () => {
    const handler = jest.fn();
    const managerOn = jest.fn();
    const socket = { io: { on: managerOn, off: jest.fn() } };

    onReconnect(socket, handler);

    expect(managerOn).toHaveBeenCalledWith('reconnect', handler);
  });

  test('removes its manager reconnect mark once the last handler unsubscribes', () => {
    const socket = { io: { on: jest.fn(), off: jest.fn() } };

    const off = onReconnect(socket, jest.fn());
    const [[, mark]] = socket.io.on.mock.calls;
    off();

    expect(socket.io.off).toHaveBeenCalledWith('reconnect', mark);
  });

  test('returns an unsubscribe that removes the handler from the manager', () => {
    const handler = jest.fn();
    const socket = { io: { on: jest.fn(), off: jest.fn() } };

    const off = onReconnect(socket, handler);
    off();

    expect(socket.io.off).toHaveBeenCalledWith('reconnect', handler);
  });
});

describe('the handshake auth on a hinted session that is still restoring (ADR 0074)', () => {
  beforeEach(() => {
    io.mockImplementation(() => ({ on: jest.fn(), emit: jest.fn(), disconnect: jest.fn() }));
  });

  afterEach(() => {
    clearToken();
    io.mockClear();
    jest.restoreAllMocks();
  });

  const authOf = () => {
    createDraftSocket();
    return io.mock.calls[io.mock.calls.length - 1][1].auth;
  };

  test('K1 with the session hint and no token, the callback waits for the refresh and is then called once with its token', async () => {
    setSessionHint(true);
    jest.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'fresh-jwt', user: { id: 1 } } });
    const cb = jest.fn();

    authOf()(cb);
    expect(cb).not.toHaveBeenCalled();

    await waitFor(() => expect(cb).toHaveBeenCalledTimes(1));
    expect(cb).toHaveBeenCalledWith({ token: 'fresh-jwt' });
  });

  test('K2 with a token set, the callback is called at once with it and no refresh starts', () => {
    setToken('t');
    const post = jest.spyOn(axios, 'post');
    const cb = jest.fn();

    authOf()(cb);

    expect(cb).toHaveBeenCalledWith({ token: 't' });
    expect(post).not.toHaveBeenCalled();
  });

  test('K3 with no session hint and no token, the callback is called at once with a null token and no refresh starts', () => {
    clearToken();
    const post = jest.spyOn(axios, 'post');
    const cb = jest.fn();

    authOf()(cb);

    expect(cb).toHaveBeenCalledWith({ token: null });
    expect(post).not.toHaveBeenCalled();
  });

  test('K4 with the session hint and no token, a refresh that rejects still calls the callback once with a null token', async () => {
    setSessionHint(true);
    jest.spyOn(axios, 'post').mockRejectedValue({ response: { status: 401 } });
    const cb = jest.fn();

    expect(() => authOf()(cb)).not.toThrow();

    await waitFor(() => expect(cb).toHaveBeenCalledTimes(1));
    expect(cb).toHaveBeenCalledWith({ token: null });
  });
});
