/**
 * A non-credential marker that says "someone was logged in on this device".
 *
 * The public pages render in their own BrowserRouter tree with no access to the
 * authed app's in-memory access token (and the refresh cookie is httpOnly, which
 * we must not probe — refresh tokens rotate and are single-use). This boolean
 * lets the public header offer "My Dashboard" instead of "Log In".
 *
 * It also gates the public player profile's one authenticated read (#1359's
 * "In your leagues" block, `GET /api/players/:id/in-your-leagues`): a 401 on
 * that request takes the SAME refresh the authed app's `apiClient` interceptor
 * runs on every hard load, not a probe of its own.
 *
 * It is a UX hint only, never an auth decision: nothing here grants access, and
 * a stale hint just lands the user on the login screen via ProtectedRoute —
 * exactly what "Log In" would have done. The server's answer, not the hint,
 * decides what renders — a stale hint on the profile just costs one read whose
 * failure hides the block, same as any other errored read. Never store a token
 * here.
 *
 * The value is a mark for the session that set it, kept across token refreshes
 * (ADR 0074). A bundle from before ADR 0074 writes '1' on login and removes the key
 * on logout, so a mark still in place says no such tab has ended or started a
 * session since. A mark names no one and grants nothing.
 */
const SESSION_HINT_KEY = 'endzone_session_hint';

// Unique per session and not secret: it only has to differ from the last session's mark.
const newMark = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** Mirrors the access-token lifecycle. Storage can throw in privacy modes, so
 * every access is best-effort. */
export function setSessionHint(active) {
  try {
    if (!active) {
      window.localStorage.removeItem(SESSION_HINT_KEY);
      return;
    }
    const current = window.localStorage.getItem(SESSION_HINT_KEY);
    // A token refresh keeps the mark of the session that set it; '1' is an older bundle's login.
    if (!current || current === '1') window.localStorage.setItem(SESSION_HINT_KEY, newMark());
  } catch (_error) {
    // No hint is a safe outcome — the header just shows the logged-out CTAs.
  }
}

export function hasSessionHint() {
  try {
    return Boolean(window.localStorage.getItem(SESSION_HINT_KEY));
  } catch (_error) {
    return false;
  }
}

/** The mark of the session that set the hint: null when there is none, or when the hint is an older bundle's '1'. */
export function sessionMark() {
  try {
    const value = window.localStorage.getItem(SESSION_HINT_KEY);
    return value && value !== '1' ? value : null;
  } catch (_error) {
    return null;
  }
}

export { SESSION_HINT_KEY };
