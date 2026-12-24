/**
 * Shared fake for the pg pool seam: SQL-matcher dispatch with a call log.
 *
 * This is an observation harness, not a database simulator: it answers what
 * the matchers say and records what was asked, nothing more. It never
 * enforces constraints, foreign keys or real transaction effects; suites
 * that need behavioral parity with Postgres use the real thing
 * (test:holdout-pg, test:backtest-pg).
 *
 *   const fake = createFakePool([
 *     [select('teams'), () => ({ rows: [{ id: 1 }] })], // shape matcher
 *     [/FROM "nfl_games"/, (text, params) => ({ rows: [] })], // raw regex
 *     [insert('trades'), () => { throw new Error('deadlock'); }], // fault
 *     [/FROM "leagues"/, () => ({ rows: [] }), 'client'], // client side only
 *   ]);
 *   fake.install(t); // or pass `fake` straight in as an injected `db` argument
 *   // (for an injected *client* argument, pass `await fake.connect()` instead:
 *   // the top-level fake has no release() and no transaction state of its own)
 *
 * Entries are tried in order (put overrides before defaults, a catch-all
 * last); an unmatched query throws — with exceptions: an unmatched
 * BEGIN/COMMIT/ROLLBACK (or SET TRANSACTION ...) on a checked-out client
 * auto-answers `{ rows: [] }`, and so do the identity read (#3255,
 * `loadIdentityIdsFor`: no twin) and the rostered-twin read (#3203,
 * `rosteredTwinId`: no twin) once no suite handler has taken it. The Team row
 * lock materializeLineup takes before its re-read (#3291) answers the Team as
 * present, the default every suite that reaches it assumes.
 * settleWeek's kickoff read (#3622) answers no rows, an unknown schedule, which
 * passes the gate.
 * Transactions are enforced either way (COMMIT/ROLLBACK without BEGIN and a
 * double release throw; `assertClean()` proves every client was released and
 * no transaction was left open). Every statement lands in `calls` as
 * `{ via: 'pool'|'client', text, params }`. The handlers array is live, so a
 * suite may keep pushing entries after creation (see pickem.router.test.js);
 * stateful "worlds" are handlers closing over a mutable object (see
 * pickemSeasonWorld in scheduler.test.js).
 *
 * Migration rule: touching a suite's hand-rolled DB fake means migrating it
 * to this helper. Standing exemption: holdout.service.test.js's fakeDb stays
 * bespoke on purpose — it is a small database simulator (staged-buffer
 * transactions, unique/CHECK constraint errors, a fake clock) whose coverage
 * a matcher table cannot express. Do not flatten it into this helper.
 */
const normalize = (sql) => String(sql).replace(/\s+/g, ' ').trim();

const TX = /^(BEGIN|COMMIT|ROLLBACK)$/;
// The transaction's own mode statement (REPEATABLE READ, READ ONLY): answered like BEGIN.
const SET_TX = /^SET TRANSACTION /;
// The League write's lock (UPDATE ... RETURNING *, server/modules/leagueWrite.js) and a
// League read that selects its gate columns without a lock both read the League row.
const LEAGUE_ROW_READ = /^(?:UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*|SELECT "id", "transactions_locked"[\s\S]*FROM "leagues" WHERE "id" = \$1|SELECT "season_status", "current_season" FROM "leagues" WHERE "id" = \$1)$/;
const LEAGUE_LOCK_SQL = 'SELECT * FROM "leagues" WHERE "id" = $1 FOR NO KEY UPDATE';
// rosteredTwinId's read (playerIdentity.service.js). Its default is no twin.
const ROSTERED_TWIN_READ = /^WITH "roster_identity" AS \(/;
// loadIdentityIdsFor's single-id read (playerIdentity.service.js). Its default is no twin.
const IDENTITY_READ = /^WITH "target" AS \(/;
// materializeLineup's Team row lock (#3291): answers the team id it was given.
const TEAM_KEY_SHARE = /^SELECT "id" FROM "teams" WHERE "id" = \$1 FOR KEY SHARE$/;
// settleWeek's kickoff gate (#3622). Its default is an unknown schedule, which passes.
const WEEK_KICKOFF_READ = /^SELECT MIN\("kickoff_at"\) > now\(\) AS "ahead", MAX\("kickoff_at"\) > now\(\) AS "open" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2$/;

function createFakePool(handlers = []) {
  const calls = [];
  const clients = [];

  async function dispatch(via, tx, sql, params) {
    const text = normalize(sql);
    calls.push({ via, text, params });
    if (TX.test(text)) {
      if (!tx) throw new Error(`transactional statement on the pool: ${text}`);
      if (text !== 'BEGIN' && !tx.open) throw new Error(`${text} without BEGIN`);
    }
    let result;
    const matched = handlers.find(([pattern, , side]) => (!side || side === via) && pattern.test(text));
    if (matched) {
      const [, handler] = matched;
      result = await handler(text, params);
    } else if (TX.test(text) || SET_TX.test(text)) {
      result = { rows: [] };
    } else if (LEAGUE_ROW_READ.test(text)) {
      // A League row read in the module's own shapes (the League write's lock, an
      // unlocked gate read) answers from the suite's League handler, not a repeat of it.
      const league = handlers.find(([pattern, , side]) => (!side || side === via) && pattern.test(LEAGUE_LOCK_SQL));
      // The handler sees the statement the code actually sent, so its text assertions hold.
      result = league ? await league[1](text, params) : { rows: [] };
    } else if (ROSTERED_TWIN_READ.test(text) || IDENTITY_READ.test(text)) {
      result = { rows: [] };
    } else if (TEAM_KEY_SHARE.test(text)) {
      result = { rows: [{ id: params[0] }] };
    } else if (WEEK_KICKOFF_READ.test(text)) {
      result = { rows: [] };
    } else {
      throw new Error(`unexpected query: ${text}`);
    }
    if (tx && TX.test(text)) tx.open = text === 'BEGIN';
    return result;
  }

  async function connect() {
    const state = { released: false, open: false, releaseArg: undefined };
    clients.push(state);
    return {
      query: (sql, params) => dispatch('client', state, sql, params),
      release: (err) => {
        if (state.released) throw new Error('client released twice');
        state.released = true;
        state.releaseArg = err;
      },
    };
  }

  return {
    calls,
    matching: (re) => calls.filter((call) => re.test(call.text)),
    query: (sql, params) => dispatch('pool', null, sql, params),
    connect,
    // The argument each connected client was released with, in connect order:
    // an Error for a destroy (pg-pool's release(err) drops the socket), or
    // undefined for a plain return-to-pool. Lets a suite tell the two apart.
    releaseArgs: () => clients.map((state) => state.releaseArg),
    // Patches the shared pool module for the duration of the test; node:test
    // restores the originals when the test ends.
    install(t) {
      const pool = require('../../modules/pool');
      t.mock.method(pool, 'query', (sql, params) => dispatch('pool', null, sql, params));
      t.mock.method(pool, 'connect', connect);
      return this;
    },
    assertClean() {
      for (const state of clients) {
        if (!state.released) throw new Error('client never released');
        // A client released WITH an Error was destroyed, not returned to the
        // pool: pg-pool drops the socket, so Postgres rolls back and frees the
        // session's locks on disconnect. Any open transaction on it is already
        // gone, so it is clean regardless of the `open` flag. The leak this
        // guards against is a client returned to the pool (released with no
        // argument) while its transaction is still open.
        if (state.releaseArg instanceof Error) continue;
        if (state.open) throw new Error('transaction left open');
      }
    },
  };
}

// Verb/table matchers: keyed on the statement's shape (verb + quoted table
// identifier), so reformatting a query does not break the match. Anchored to
// the statement's leading verb: a CTE (`WITH ... SELECT`) or a table that is
// not the statement's first FROM needs a raw regex instead.
const select = (table) => new RegExp(`^SELECT (?:(?! FROM ).)* FROM "${table}"`);
const insert = (table) => new RegExp(`^INSERT INTO "${table}"`);
const update = (table) => new RegExp(`^UPDATE "${table}"`);
const remove = (table) => new RegExp(`^DELETE FROM "${table}"`);

module.exports = { createFakePool, select, insert, update, remove };
