'use strict';

const pool = require('./pool');
const { withTransaction } = require('./withTransaction');
const { logger } = require('./logger');
const sentry = require('./sentry');

const LOCK_AND_ADVANCE = `UPDATE "leagues" SET "board_version" = "board_version" + 1 WHERE "id" = $1 RETURNING *`;
// SQLSTATE 55P03: a lock_timeout expired before the lock was granted.
const LOCK_NOT_AVAILABLE = '55P03';

// A League-row wait that outlived LEAGUE_LOCK_TIMEOUT_MS; errorHandler answers its statusCode.
class LeagueBusyError extends Error {
  constructor() {
    super('This League is busy. Try again in a moment.');
    this.name = 'LeagueBusyError';
    this.statusCode = 503;
    this.code = 'LEAGUE_BUSY';
  }
}

// Read per call. Unset, not a positive integer, or past Postgres's lock_timeout
// ceiling (INT_MAX ms) means no bound, as the worker runs; past it SET LOCAL would fail every write.
const LOCK_TIMEOUT_MAX_MS = 2147483647;
function leagueLockTimeoutMs() {
  const ms = Number(process.env.LEAGUE_LOCK_TIMEOUT_MS);
  return Number.isInteger(ms) && ms > 0 && ms <= LOCK_TIMEOUT_MAX_MS ? ms : 0;
}

// The bound covers the lock statement only: it is lifted straight after, so the
// body's own waits (the Trophy award's, ADR 0070) stay unbounded. It applies to
// each lock acquisition, so a waiter behind another can wait up to about twice it (#3442).
async function lockLeague(client, id) {
  const ms = leagueLockTimeoutMs();
  if (!ms) return (await client.query(LOCK_AND_ADVANCE, [id])).rows[0] || null;
  await client.query(`SET LOCAL lock_timeout = ${ms}`);
  let result;
  try {
    result = await client.query(LOCK_AND_ADVANCE, [id]);
  } catch (error) {
    if (error && error.code === LOCK_NOT_AVAILABLE) throw new LeagueBusyError();
    throw error;
  }
  await client.query('SET LOCAL lock_timeout = 0');
  return result.rows[0] || null;
}

// A check's refusal by result leaves withTransaction as a throw, so the write rolls back.
class Refusal {
  constructor(value) {
    this.value = value;
  }
}

async function runCheck(check, args) {
  if (!check) return;
  const verdict = await check(args);
  if (verdict && Object.prototype.hasOwnProperty.call(verdict, 'refused')) throw new Refusal(verdict.refused);
}

/**
 * leagueWrite({ leagueId, lookup, check, create, db, label, within }, body) - the
 * League write (CONTEXT.md, League write; ADR 0070 and its 2026-12-04 amendment).
 * It owns the League-row lock, the transaction close (withTransaction, ADR 0033)
 * and the after-commit queue. A caller supplies a body and never takes the lock
 * itself.
 *
 * The League is `leagueId`, or `lookup(client)`: a read on the transaction's own
 * client, before the lock, that resolves to the League id (null when there is
 * none). The id must never change for the thing the write starts from, as a
 * Trade's league_id cannot; with one that can, the write could lock the wrong
 * League.
 *
 * `check({ client, leagueId, league })` is optional and must only read. It runs
 * before the lock with `league` null, and again under the lock with the held row.
 * For an unknown League both runs get null, so a check reads what it decides on
 * and does not branch on `league`. It refuses by throwing, and the write rejects
 * with that error; or by returning `{ refused: value }`, and the write resolves
 * to `value` in place of the body's result. Any other return passes. A refusal
 * before the lock takes no lock and leaves the board version where it was. A
 * refusal under the lock rolls the write back.
 *
 * Without `within`: after BEGIN come the lookup and the first check, then the
 * statement that locks the League row FOR NO KEY UPDATE and advances its board
 * version (ADR 0025, 2026-11-06), then the second check, then
 * body({ client, league, afterCommit }). The lock precedes the body and every
 * write the body makes. `league` is null for an unknown League, or for a lookup
 * that found none (the body refuses it). After COMMIT, the functions queued
 * through afterCommit(fn) run in order. Each is contained: a failure is reported
 * once through the logger and Sentry and the next still runs, because a committed
 * write is never reported as failed. A body that throws rolls back, queues nothing
 * to run, and rethrows its own error.
 *
 * With `within` (the outer write's object): no BEGIN, no lock, no COMMIT. The body
 * runs on the outer client and League, and its after-commit work queues behind the
 * outer commit. A `within` for another League throws. So does a nested write given
 * a lookup or a check: the outer write chose the League and holds its lock.
 *
 * `create(client)` opens a League write that creates its League: it inserts the
 * League and resolves to the inserted row, which the body gets as `league`. No
 * lock is taken, because no other transaction can see the row before the commit,
 * and the board version stays at the column default, 0, until the League's next
 * write. It takes no leagueId, lookup, check or within.
 *
 * `db` is the pool the transaction opens on. It defaults to the module pool; a
 * service that takes an injected pool passes it through.
 *
 * `label` is the withTransaction label; each call site passes its own (ADR 0033).
 *
 * LEAGUE_LOCK_TIMEOUT_MS (a positive integer, read per call) bounds the wait for the
 * League row on each lock acquisition, not the whole wait: a waiter behind another
 * can wait up to about twice it (ADR 0070, 2026-12-15 #3442). A wait past the bound rolls
 * the write back and rejects LeagueBusyError (503, code LEAGUE_BUSY), so the client
 * is freed. Unset, the wait is unbounded. A 55P03 from the body is not converted.
 */
async function leagueWrite({ leagueId, lookup, check, create, db = pool, label, within }, body) {
  if (create && (leagueId != null || lookup || check || within)) {
    throw new Error('leagueWrite: a write that creates its League takes no leagueId, lookup, check or within');
  }
  if (within) {
    if (lookup || check) throw new Error('leagueWrite: a nested write takes neither a lookup nor a check');
    if (!within.league) throw new Error('leagueWrite: a nested write needs the League its outer write holds');
    if (String(within.league.id) !== String(leagueId)) {
      throw new Error(`leagueWrite: a nested write for League ${leagueId} cannot run within another League`);
    }
    return body({ client: within.client, league: within.league, afterCommit: within.afterCommit });
  }

  const queue = [];
  let id = leagueId;
  let result;
  try {
    // withTransaction closes the transaction (ADR 0033); a Refusal resolves the write to its value.
    result = await withTransaction(
      db,
      async (client) => {
        let league;
        if (create) {
          // No lock: no other transaction can see the inserted row before the commit.
          league = await create(client);
          id = league.id;
        } else {
          if (lookup) id = await lookup(client);
          await runCheck(check, { client, leagueId: id, league: null });
          // The lock precedes the body: its first write is always behind it. The
          // UPDATE takes the same FOR NO KEY UPDATE lock a SELECT would, and moves
          // the board version with every League write.
          league = await lockLeague(client, id);
          await runCheck(check, { client, leagueId: id, league });
        }
        return body({ client, league, afterCommit: (fn) => queue.push(fn) });
      },
      { label }
    );
  } catch (error) {
    if (error instanceof Refusal) return error.value;
    throw error;
  }

  for (const fn of queue) {
    try {
      await fn();
    } catch (error) {
      logger.error({ err: error, leagueId: id, label }, 'League write committed but an after-commit step failed');
      sentry.captureError(error, { leagueId: id });
    }
  }
  return result;
}

module.exports = { leagueWrite, LeagueBusyError };
