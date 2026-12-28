import userReducer from './user.reducer';
import { saveDeviceCopy } from '../../lib/deviceCopy';
import { invalidate } from '../../lib/resourceCache';
import { setSessionHint } from '../../lib/sessionHint';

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
  beforeEach(() => {
    localStorage.clear();
    invalidate(undefined, { reload: false });
  });

  afterEach(() => {
    localStorage.clear();
    invalidate(undefined, { reload: false });
  });

  test('U1 with the session hint and a viewer device copy, the initial state is that viewer', () => {
    setSessionHint(true);
    saveDeviceCopy(['viewer'], { id: 7, username: 'ada' });

    expect(userReducer(undefined, { type: '@@INIT' })).toEqual({ id: 7, username: 'ada' });
  });

  test('U2 with the viewer device copy but no session hint, the initial state is an empty object', () => {
    saveDeviceCopy(['viewer'], { id: 7, username: 'ada' });

    expect(userReducer(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('U3 with the session hint and no device copy, the initial state is an empty object', () => {
    setSessionHint(true);

    expect(userReducer(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('U4 with the session hint and a device copy that has no id, the initial state is an empty object', () => {
    setSessionHint(true);
    saveDeviceCopy(['viewer'], { username: 'ada' });

    expect(userReducer(undefined, { type: '@@INIT' })).toEqual({});
  });

  test('U5 from a state taken from the device, UNSET_USER gives an empty object and SET_USER gives its payload', () => {
    setSessionHint(true);
    saveDeviceCopy(['viewer'], { id: 7, username: 'ada' });
    const fromDevice = userReducer(undefined, { type: '@@INIT' });

    expect(userReducer(fromDevice, { type: 'UNSET_USER' })).toEqual({});
    const payload = { id: 8, username: 'bea' };
    expect(userReducer(fromDevice, { type: 'SET_USER', payload })).toEqual(payload);
  });
});
