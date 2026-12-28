import userReducer from './user.reducer';
import { claimDevice, releaseDevice } from '../../lib/deviceCopy';
import { sessionMark, setSessionHint } from '../../lib/sessionHint';

test('returns an empty object as the default state', () => {
  expect(userReducer(undefined, { type: '@@INIT' })).toEqual({});
});

test('SET_USER replaces state with the action payload', () => {
  const payload = { id: 7, username: 'gridiron_guru' };
  expect(userReducer({}, { type: 'SET_USER', payload })).toEqual(payload);
});

test('SET_USER overwrites any previously stored user', () => {
  const previous = { id: 1, username: 'old' };
  const payload = { id: 2, username: 'new' };
  expect(userReducer(previous, { type: 'SET_USER', payload })).toEqual(payload);
});

test('UNSET_USER resets state to an empty object', () => {
  const loggedIn = { id: 7, username: 'gridiron_guru' };
  expect(userReducer(loggedIn, { type: 'UNSET_USER' })).toEqual({});
});

test('an unrecognized action returns the state unchanged', () => {
  const state = { id: 1, username: 'unchanged' };
  expect(userReducer(state, { type: 'SOME_OTHER_ACTION' })).toBe(state);
});

describe('a hinted hard load starts from the viewer on the device (ADR 0074)', () => {
  // A new page load: its own module instance reads the device the way a fresh tab does.
  const freshReducer = () => {
    let reducer;
    jest.isolateModules(() => {
      reducer = require('./user.reducer').default;
    });
    return reducer;
  };
  const viewerKey = () => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key.startsWith('ee:device:') && key.endsWith(':viewer')) return key;
    }
    return undefined;
  };

  beforeEach(() => {
    releaseDevice();
    localStorage.clear();
  });

  afterEach(() => {
    releaseDevice();
    localStorage.clear();
  });

  test('U1 with the session hint and the device claimed by a viewer, the initial state is that viewer', () => {
    setSessionHint(true);
    claimDevice({ id: 7, username: 'ada' });

    expect(freshReducer()(undefined, { type: '@@INIT' })).toEqual({ id: 7, username: 'ada' });
  });

  test('U2 with the same viewer on the device but no session hint, the initial state is an empty object', () => {
    claimDevice({ id: 7, username: 'ada' });

    expect(freshReducer()(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('U3 with the session hint and no viewer on the device, the initial state is an empty object', () => {
    setSessionHint(true);

    expect(freshReducer()(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('U4 with the session hint and a viewer copy that has no id, the initial state is an empty object', () => {
    setSessionHint(true);
    claimDevice({ id: 7, username: 'ada' });
    // Bound to the hint's mark, so the copy's missing id is the only thing wrong with it.
    localStorage.setItem(viewerKey(), JSON.stringify({ data: { username: 'ada' }, savedAt: Date.now(), mark: sessionMark() }));

    expect(freshReducer()(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('U5 from a state taken from the device, UNSET_USER gives an empty object and SET_USER gives its payload', () => {
    setSessionHint(true);
    claimDevice({ id: 7, username: 'ada' });
    const fromDevice = freshReducer()(undefined, { type: '@@INIT' });

    expect(fromDevice).toEqual({ id: 7, username: 'ada' });
    expect(userReducer(fromDevice, { type: 'UNSET_USER' })).toEqual({});
    const payload = { id: 8, username: 'bea' };
    expect(userReducer(fromDevice, { type: 'SET_USER', payload })).toEqual(payload);
  });
});
