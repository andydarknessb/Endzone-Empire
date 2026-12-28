import { put, takeLatest } from 'redux-saga/effects';
import apiClient, { startSession } from '../../api/apiClient';
import { startDeviceSession } from '../../lib/deviceCopy';
import { dropSessionCaches } from '../../sessionCaches';

// worker Saga: fired on "REGISTER" actions
export function* registerUser(action) {
  try {
    yield put({ type: 'CLEAR_REGISTRATION_ERROR' });

    // Registration returns a JWT immediately — no separate login round trip
    const response = yield apiClient.post('/api/auth/register', action.payload);
    startSession(response.data.token);

    // A new account on this device is a session change like a login: drop
    // every session cache so the new user is never served the previous
    // account's rows.
    dropSessionCaches();

    // A registration in this tab starts the session the device belongs to (ADR 0074), also in a tab another tab had barred.
    startDeviceSession();
    yield put({ type: 'SET_USER', payload: response.data.user });
    yield put({ type: 'SET_TO_LOGIN_MODE' });
  } catch (error) {
    console.log('Error with user registration:', error);
    yield put({ type: 'REGISTRATION_FAILED' });
  }
}

function* registrationSaga() {
  yield takeLatest('REGISTER', registerUser);
}

export default registrationSaga;
