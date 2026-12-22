const express = require('express');
const pool = require('../modules/pool');
const { withDatabaseRetry } = require('../modules/dbRetry');
const { withTransaction } = require('../modules/withTransaction');
const encryptLib = require('../modules/encryption');
const { signToken } = require('../modules/auth');
const account = require('../services/account.service');
const tokens = require('../services/token.service');
const {
  clearRefreshCookie,
  getRefreshToken,
  requireTrustedOrigin,
  setRefreshCookie,
} = require('../modules/refreshCookie');
const { logger } = require('../modules/logger');
const { getDraftRoomBroadcast } = require('../modules/draftRoomBroadcast');

const router = express.Router();

function appOrigin(req) {
  return process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`;
}

/**
 * The account object this router publishes to its own owner, as a named
 * allowlist over a `users` row (#201).
 *
 * These three routes are reachable with no session at all - they are where a
 * session comes from - so their payload is public in the sense that matters:
 * whatever it carries is what an unauthenticated caller can obtain by
 * presenting credentials. The login query MUST select the password hash in
 * order to compare it, and it used to publish `result.rows[0]` with the hash
 * `delete`d off afterwards. That is a delete-list, the shape #173 found on the
 * presenter board: publication is the default, and the only thing between a
 * bcrypt hash and the wire is one line that a refactor can move or drop.
 * Building the response instead means the hash is never in it to begin with.
 *
 * Adding a field here publishes it. The exact key set is pinned in
 * authPayloadShape.test.js.
 */
function publicUser(row) {
  // `?? null` so the key set belongs to THIS function rather than to whatever
  // the query happened to select: a narrower query answers null, it never
  // drops a key the client reads unconditionally. Same rule as the invite
  // preview (#181) and the presenter board (#199).
  return {
    id: row.id ?? null,
    username: row.username ?? null,
    email: row.email ?? null,
  };
}

/**
 * A login or registration overwrites the refresh cookie the browser holds, so
 * the family that cookie presents is revoked first: a stale refresh still in
 * flight then cannot hand back the old account's cookie (#2837). Best effort,
 * as in /logout; a failed revoke never blocks the sign-in.
 */
async function revokePresentedRefreshToken(req) {
  try {
    await tokens.revokeRefreshToken({ token: getRefreshToken(req) });
  } catch (error) {
    logger.error({ err: error }, 'revoking the presented refresh token failed');
  }
}

// One local@domain mailbox (#3559): no list separator, whitespace, comment, quote,
// bracket, backslash, control byte, second @, or dot at either end of the local part.
const MAILBOX = /^(?!\.)[^\s@,;:()<>"\\\p{Cc}]*[^\s@,;:()<>"\\.\p{Cc}]@[^\s@,;:()<>"\\\p{Cc}]+$/u;

router.post('/register', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const { password } = req.body || {};
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'username, email, and password are required' });
  }
  if (username.length > 80 || email.length > 255) {
    return res.status(400).json({ error: 'username or email is too long' });
  }
  if (!MAILBOX.test(email)) {
    return res.status(400).json({ error: 'email must be a single address, like name@example.com' });
  }
  if (String(password).length < 8 || String(password).length > 128) {
    return res.status(400).json({ error: 'password must be between 8 and 128 characters' });
  }

  try {
    const { user, refreshToken } = await withTransaction(
      pool,
      async (client) => {
        const existing = await client.query(
          `SELECT 1 FROM "users"
           WHERE lower("username") = lower($1) OR lower("email") = lower($2)`,
          [username, email]
        );
        // Read-only refusal before the INSERT: throw (not respond-and-return)
        // so the wrapper rolls the read back instead of committing it (ADR 0033,
        // #1065 Ruling 2). The throw carries a statusCode the catch maps, the
        // settled idiom (#967). auth.router has no coded error of its own, so
        // the account-domain AccountError - already imported and shaped
        // (statusCode, message) - carries the 409; the catch's own 23505 branch
        // still answers the same refusal raised by the unique index below.
        if (existing.rows[0]) {
          throw new account.AccountError(409, 'username or email already in use');
        }
        const hash = await encryptLib.encryptPassword(password);
        const result = await client.query(
          `INSERT INTO "users" ("username", "email", "password")
           VALUES ($1, $2, $3) RETURNING "id", "username", "email"`,
          [username, email, hash]
        );
        const created = publicUser(result.rows[0]);
        const token = await tokens.issueRefreshToken({ userId: created.id }, client);
        return { user: created, refreshToken: token };
      },
      { label: 'register' }
    );
    // Post-commit work: the cookie and body ship after the connection is back
    // in the pool (ADR 0033).
    await revokePresentedRefreshToken(req);
    setRefreshCookie(res, refreshToken);
    return res.status(201).json({ token: signToken(user), user });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    if (error.code === '23505') {
      return res.status(409).json({ error: 'username or email already in use' });
    }
    logger.error({ err: error }, 'registration failed');
    return res.status(500).json({ error: 'registration failed' });
  }
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'username and password are required' });
  }
  try {
    // The pooler can refuse a checkout for a moment (ECHECKOUTRETRIES, 2026-11-22);
    // nothing ran, so the read and the token insert below are safe to send again.
    const result = await withDatabaseRetry(() => pool.query(
      `SELECT "id", "username", "email", "password" FROM "users"
       WHERE lower("username") = lower($1) AND "deleted_at" IS NULL`,
      [String(username).trim()]
    ));
    const row = result.rows[0];
    if (!row || !(await encryptLib.comparePassword(password, row.password))) {
      return res.status(401).json({ error: 'invalid username or password' });
    }
    const user = publicUser(row);
    await revokePresentedRefreshToken(req);
    const refreshToken = await withDatabaseRetry(() => tokens.issueRefreshToken({ userId: user.id }));
    setRefreshCookie(res, refreshToken);
    return res.json({ token: signToken(user), user });
  } catch (error) {
    logger.error({ err: error }, 'login failed');
    return res.status(500).json({ error: 'login failed' });
  }
});

router.post('/refresh', requireTrustedOrigin, async (req, res) => {
  const refreshToken = getRefreshToken(req);
  // No cookie is not an error: an anonymous visitor has no session to restore.
  // `?optional=1` opts in to a 204 there, which keeps the console clean on every
  // cold load of the public tree. The flag exists so clients built before #2257
  // keep getting the 400 they understand (their interceptor retries a 400 and
  // treats a body-less 204 as a token); drop it once no pre-#2257 bundle can be
  // running. Without the flag the request falls through to rotateRefreshToken,
  // which answers 400 'refreshToken is required'. A cookie that is present but
  // invalid, revoked, expired or reused still answers 401 below. With the flag
  // nothing is set or cleared: there is no cookie to rotate or drop.
  if (!refreshToken && req.query.optional === '1') return res.status(204).end();
  try {
    const rotated = await tokens.rotateRefreshToken({ token: refreshToken });
    const result = await pool.query(
      `SELECT "id", "username", "email" FROM "users"
       WHERE "id" = $1 AND "deleted_at" IS NULL`,
      [rotated.userId]
    );
    const row = result.rows[0];
    if (!row) {
      return res.status(401).json({ error: 'invalid refresh token' });
    }
    const user = publicUser(row);
    setRefreshCookie(res, rotated.refreshToken);
    return res.json({
      token: signToken(user, { authenticatedAt: rotated.authenticatedAt }),
      user,
    });
  } catch (error) {
    // No clear on a refusal: a late one would delete the cookie a newer login set (#2835).
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    logger.error({ err: error }, 'token refresh failed');
    return res.status(500).json({ error: 'token refresh failed' });
  }
});

router.post('/logout', requireTrustedOrigin, async (req, res) => {
  try {
    const { userId } = await tokens.revokeRefreshToken({ token: getRefreshToken(req) });
    // The login ended, so the user's open draft-room sockets end with it (#2555).
    if (userId) await getDraftRoomBroadcast().sessionEnded(userId);
  } catch (error) {
    logger.error({ err: error }, 'logout revocation failed');
  }
  clearRefreshCookie(res);
  return res.json({ ok: true });
});

router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'email is required' });
  }
  try {
    await account.requestPasswordReset({ email, appOrigin: appOrigin(req) });
    return res.json({ ok: true, message: 'If that email exists, a reset link has been sent.' });
  } catch (error) {
    logger.error({ err: error }, 'forgot password failed');
    return res.status(error.statusCode || 500).json({
      error: error.statusCode ? error.message : 'failed to start password reset',
    });
  }
});

router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body || {};
  try {
    await account.resetPassword({ token, newPassword: password });
    return res.json({ ok: true });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    logger.error({ err: error }, 'password reset failed');
    return res.status(500).json({ error: 'password reset failed' });
  }
});

module.exports = router;
