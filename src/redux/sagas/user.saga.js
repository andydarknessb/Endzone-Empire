import { put, takeEvery, takeLatest } from 'redux-saga/effects';
import apiClient, {
  clearToken,
  getToken,
  isSessionRefusal,
  isStaleSessionRefusal,
  refreshTokens,
} from '../../api/apiClient';
import { setResource } from '../../lib/resourceCache';
import { dropSessionCaches } from '../../sessionCaches';

// Every SET_USER (a restored session, a login, a registration) keeps the viewer for the next hard load's first paint (ADR 0074).
// Without the email: nothing painted before the session is restored reads it, so it does not stay on the device.
export function keepViewer(action) {
  if (!action.payload?.id) return;
  const viewer = { ...action.payload };
  delete viewer.email;
  setResource(['viewer'], viewer, { persist: true });
}

// worker Saga: fired on "FETCH_USER" actions
export function* fetchUser() {
  try {
    // A hard load starts with no access token in memory. Restore the session
    // from the refresh cookie first: a bare GET would take a 401 and be sent
    // again after the interceptor's refresh, two /api/user requests per load.
    // A refusal (a 401, or the 204 an anonymous visitor with no refresh cookie
    // gets) lands in the 401 branch below with no /api/user request at all, so
    // a logged-out load makes no failing request. Any other failure (endpoint
    // down, network, an older server's 400 for no cookie) falls through to the
    // GET, which is what a load did before this refresh existed.
    if (!getToken()) {
      try {
        yield refreshTokens();
      } catch (refreshError) {
        if (isSessionRefusal(refreshError)) throw refreshError;
      }
    }
    const response = yield apiClient.get('/api/user');
    yield put({ type: 'SET_USER', payload: response.data });
  } catch (error) {
    if (isStaleSessionRefusal(error)) {
      // The 401 answers a session that ended before a logout; the session now in place is not refused.
      yield put({ type: 'SESSION_RESOLVED' });
    } else if (isSessionRefusal(error)) {
      // Token expired or invalid — clear it so the app returns to logged-out
      // state, and drop the session caches with it (a session change).
      clearToken();
      dropSessionCaches();
      yield put({ type: 'UNSET_USER' });
    } else {
      console.log('User get request failed', error);
      // SET_USER and UNSET_USER resolve the session; this is the third way out,
      // so the /home gate does not wait forever on a network error.
      yield put({ type: 'SESSION_RESOLVED' });
    }
  }
}

function* userSaga() {
  yield takeLatest('FETCH_USER', fetchUser);
  yield takeEvery('SET_USER', keepViewer);
}

export default userSaga;
