'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const { leagueWrite } = require('../modules/leagueWrite');
const { logger } = require('../modules/logger');
const sentry = require('../modules/sentry');

// The League write module (CONTEXT.md, League write; ADR 0070). It owns the
// League-row lock, the transaction close (via withTransaction, ADR 0033) and the
// after-commit queue. These tests drive it against a fakePool: the call log is the
// record of statement order, and each after-commit piece stamps whether a COMMIT
// had been sent yet, so ordering is read from evidence.

const LEAGUE_ID = 1;
// The lock is an UPDATE that advances the board version in the same statement
// (ADR 0025, 2026-11-06 amendment): it takes the FOR NO KEY UPDATE row lock.
const LOCK = /^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/;

function world(t, extra = [], { league = { id: LEAGUE_ID, name: 'Lakers' } } = {}) {
  const fake = createFakePool([
    [LOCK, () => ({ rows: league ? [league] : [] }), 'client'],
    ...extra,
  ]).install(t);
  return fake;
}

const committed = (fake) => fake.calls.some((c) => c.text === 'COMMIT');

// A lookup's Trade read: trade 7 belongs to the League the handler names.
const tradeOf = (leagueId) => [/^SELECT "league_id" FROM "trades"/, () => ({ rows: [{ league_id: leagueId }] }), 'client'];
const leagueOfTrade = (client) => client.query('SELECT "league_id" FROM "trades" WHERE "id" = $1', [7]).then((r) => r.rows[0].league_id);

test('the League row is locked FOR NO KEY UPDATE, advancing its board version, as the first statement after BEGIN', async (t) => {
  const fake = world(t, [[/^UPDATE "leagues"/, () => ({ rows: [] }), 'client']]);
  await leagueWrite({ leagueId: LEAGUE_ID, label: 'test' }, async ({ client }) => {
    await client.query('UPDATE "leagues" SET "name" = $1 WHERE "id" = $2', ['x', LEAGUE_ID]);
  });
  const texts = fake.calls.map((c) => c.text);
  assert.equal(texts[0], 'BEGIN', 'the write opens its transaction first');
  assert.match(texts[1], LOCK, 'the lock is the first statement after BEGIN');
  assert.ok(texts.indexOf('COMMIT') > texts.findIndex((s) => /^UPDATE "leagues"/.test(s)), 'the write lands before COMMIT');
  fake.assertClean();
});

test('the body receives the locked client and the League row; an unknown League arrives as null', async (t) => {
  const fake = world(t, [], { league: null });
  let seen;
  await leagueWrite({ leagueId: LEAGUE_ID, label: 'test' }, async (write) => {
    seen = write;
  });
  assert.equal(typeof seen.client.query, 'function', 'the locked client is passed');
  assert.equal(seen.league, null, 'an unknown League is null, not an error');
  assert.equal(typeof seen.afterCommit, 'function', 'the after-commit queue is passed');
  fake.assertClean();
});

test('a body that throws rolls back, runs no after-commit work and rethrows its own error', async (t) => {
  const fake = world(t);
  const boom = new Error('refused');
  const ran = [];
  await assert.rejects(
    leagueWrite({ leagueId: LEAGUE_ID, label: 'test' }, async ({ afterCommit }) => {
      afterCommit(() => ran.push('after'));
      throw boom;
    }),
    (error) => error === boom
  );
  assert.deepEqual(ran, [], 'the queued after-commit work never runs');
  assert.ok(fake.calls.some((c) => c.text === 'ROLLBACK'), 'the transaction rolled back');
  assert.ok(!committed(fake), 'no COMMIT was sent');
  fake.assertClean();
});

test('after-commit work runs after COMMIT, in order, and a throwing piece is reported once while the next still runs', async (t) => {
  const fake = world(t);
  const logged = t.mock.method(logger, 'error', () => {});
  const captured = t.mock.method(sentry, 'captureError', () => {});
  const order = [];
  const result = await leagueWrite({ leagueId: LEAGUE_ID, label: 'test' }, async ({ afterCommit }) => {
    afterCommit(() => order.push(['first', committed(fake)]));
    afterCommit(() => {
      order.push(['second', committed(fake)]);
      throw new Error('room is down');
    });
    afterCommit(() => order.push(['third', committed(fake)]));
    return 'body-result';
  });
  assert.equal(result, 'body-result', 'the call resolves with what the body returned');
  assert.deepEqual(
    order.map(([name]) => name),
    ['first', 'second', 'third'],
    'the pieces run in the order they were queued, and the failing one does not stop the next'
  );
  assert.ok(order.every(([, afterCommitted]) => afterCommitted), 'every piece runs after COMMIT');
  assert.equal(logged.mock.callCount(), 1, 'the failing piece is reported once through the logger');
  assert.equal(captured.mock.callCount(), 1, 'the failing piece is reported once to Sentry');
  fake.assertClean();
});

test('a nested write issues no BEGIN, lock or COMMIT, sees the outer client and League, and queues its after-commit work behind the outer commit', async (t) => {
  const fake = world(t, [[/^UPDATE "lineup_entries"/, () => ({ rows: [] }), 'client']]);
  const order = [];
  await leagueWrite({ leagueId: LEAGUE_ID, label: 'outer' }, async (outer) => {
    await leagueWrite({ leagueId: LEAGUE_ID, label: 'inner', within: outer }, async (inner) => {
      assert.equal(inner.client, outer.client, 'the nested write runs on the outer client');
      assert.equal(inner.league, outer.league, 'the nested write sees the outer League');
      inner.afterCommit(() => order.push(['inner', committed(fake)]));
      await inner.client.query('UPDATE "lineup_entries" SET "x" = 1 WHERE "league_id" = $1', [LEAGUE_ID]);
    });
    order.push(['outer-body-done', committed(fake)]);
  });
  const texts = fake.calls.map((c) => c.text);
  assert.equal(texts.filter((s) => s === 'BEGIN').length, 1, 'one BEGIN, from the outer write');
  assert.equal(texts.filter((s) => s === 'COMMIT').length, 1, 'one COMMIT, from the outer write');
  assert.equal(texts.filter((s) => LOCK.test(s)).length, 1, 'one lock, from the outer write');
  assert.deepEqual(order, [['outer-body-done', false], ['inner', true]], 'the nested piece runs only after the outer commit');
  fake.assertClean();
});

test('a nested write for another League throws', async (t) => {
  const fake = world(t);
  await assert.rejects(
    leagueWrite({ leagueId: LEAGUE_ID, label: 'outer' }, (outer) =>
      leagueWrite({ leagueId: 2, label: 'inner', within: outer }, async () => 'never')
    ),
    /League/
  );
  fake.assertClean();
});

test('a nested write whose outer write holds no League throws the missing League, not a mismatch', async (t) => {
  const fake = world(t, [], { league: null });
  await leagueWrite({ leagueId: LEAGUE_ID, label: 'outer' }, async (outer) => {
    await assert.rejects(
      leagueWrite({ leagueId: LEAGUE_ID, label: 'inner', within: outer }, async () => {}),
      /needs the League its outer write holds/
    );
  });
  fake.assertClean();
});

test('a lookup and a check run on the write client before the lock, and the second check and the body after it', async (t) => {
  const fake = world(t, [
    tradeOf(LEAGUE_ID),
    [/^SELECT "name" FROM "leagues"/, () => ({ rows: [{ name: 'Lakers' }] }), 'client'],
    [/^UPDATE "leagues" SET "name"/, () => ({ rows: [] }), 'client'],
  ]);
  await leagueWrite(
    {
      lookup: leagueOfTrade,
      check: async ({ client, leagueId }) => {
        await client.query('SELECT "name" FROM "leagues" WHERE "id" = $1', [leagueId]);
      },
      label: 'test',
    },
    async ({ client }) => {
      await client.query('UPDATE "leagues" SET "name" = $1 WHERE "id" = $2', ['x', LEAGUE_ID]);
    }
  );
  assert.deepEqual(
    fake.calls.map((c) => c.text),
    [
      'BEGIN',
      'SELECT "league_id" FROM "trades" WHERE "id" = $1',
      'SELECT "name" FROM "leagues" WHERE "id" = $1',
      'UPDATE "leagues" SET "board_version" = "board_version" + 1 WHERE "id" = $1 RETURNING *',
      'SELECT "name" FROM "leagues" WHERE "id" = $1',
      'UPDATE "leagues" SET "name" = $1 WHERE "id" = $2',
      'COMMIT',
    ],
    'the lookup and the first check precede the lock; the second check and the body follow it'
  );
  assert.ok(fake.calls.every((c) => c.via === 'client'), 'every statement runs on the one checked-out client');
  assert.equal(fake.releaseArgs().length, 1, 'the pool handed out exactly one client');
  fake.assertClean();
});

test('a write given a lookup locks the League the lookup returns, and the body receives that row', async (t) => {
  const fake = world(t, [tradeOf(5)], { league: { id: 5, name: 'Other' } });
  let seen;
  await leagueWrite({ lookup: leagueOfTrade, label: 'test' }, async (write) => {
    seen = write;
  });
  assert.deepEqual(fake.calls.find((c) => LOCK.test(c.text)).params, [5], 'the lock is taken on the looked-up League');
  assert.deepEqual(seen.league, { id: 5, name: 'Other' }, 'the body receives that League row');
  fake.assertClean();
});

test('a lookup that resolves to null locks with null and hands the body league: null', async (t) => {
  const fake = world(t, [], { league: null });
  let seen;
  await leagueWrite({ lookup: async () => null, label: 'test' }, async (write) => {
    seen = write;
  });
  assert.deepEqual(fake.calls.find((c) => LOCK.test(c.text)).params, [null], 'the lock runs with null and matches no row');
  assert.equal(seen.league, null, 'the body gets league: null, as an unknown League does');
  fake.assertClean();
});

test('the check runs before the lock with league null, then under it with the held row, on the body client and the resolved League', async (t) => {
  const fake = world(t, [tradeOf(LEAGUE_ID)]);
  const calls = [];
  let body;
  await leagueWrite(
    {
      lookup: leagueOfTrade,
      check: (args) => {
        calls.push(args);
      },
      label: 'test',
    },
    async (write) => {
      body = write;
    }
  );
  assert.equal(calls.length, 2, 'the check runs before the lock and under it');
  assert.equal(calls[0].league, null, 'the first run has no League row yet');
  assert.deepEqual(calls[1].league, { id: LEAGUE_ID, name: 'Lakers' }, 'the second run has the held row');
  for (const args of calls) {
    assert.equal(args.client, body.client, 'the check gets the body client');
    assert.equal(args.leagueId, LEAGUE_ID, 'the check gets the resolved League');
  }
  fake.assertClean();
});

test('a check that throws before the lock rejects the write with its error, takes no lock and rolls back', async (t) => {
  const fake = world(t);
  const boom = new Error('not your League');
  let ran = false;
  await assert.rejects(
    leagueWrite(
      {
        leagueId: LEAGUE_ID,
        check: () => {
          throw boom;
        },
        label: 'test',
      },
      async () => {
        ran = true;
      }
    ),
    (error) => error === boom
  );
  assert.ok(!fake.calls.some((c) => LOCK.test(c.text)), 'no lock statement ran');
  assert.ok(fake.calls.some((c) => c.text === 'ROLLBACK'), 'the transaction rolled back');
  assert.ok(!committed(fake), 'no COMMIT was sent');
  assert.equal(ran, false, 'the body did not run');
  fake.assertClean();
});

test('a check that refuses before the lock resolves the write to the refusal, takes no lock and runs no body', async (t) => {
  const fake = world(t);
  let ran = false;
  const result = await leagueWrite({ leagueId: LEAGUE_ID, check: () => ({ refused: null }), label: 'test' }, async () => {
    ran = true;
  });
  assert.equal(result, null, 'the write resolves to the refusal value');
  assert.ok(!fake.calls.some((c) => LOCK.test(c.text)), 'no lock statement ran');
  assert.ok(!committed(fake), 'no COMMIT was sent');
  assert.equal(ran, false, 'the body did not run');
  fake.assertClean();
});

test('a check that passes before the lock and refuses under it resolves to the refusal, rolls back and runs no body', async (t) => {
  const fake = world(t);
  let ran = false;
  const result = await leagueWrite(
    { leagueId: LEAGUE_ID, check: ({ league }) => (league ? { refused: 'late' } : undefined), label: 'test' },
    async () => {
      ran = true;
    }
  );
  assert.equal(result, 'late', 'the write resolves to the refusal value');
  assert.ok(fake.calls.some((c) => LOCK.test(c.text)), 'the lock ran before the refusal');
  assert.ok(fake.calls.some((c) => c.text === 'ROLLBACK'), 'the transaction rolled back');
  assert.ok(!committed(fake), 'no COMMIT was sent');
  assert.equal(ran, false, 'the body did not run');
  fake.assertClean();
});

test('a check that throws under the lock rejects the write with its error and rolls back', async (t) => {
  const fake = world(t);
  const boom = new Error('room is down under the lock');
  await assert.rejects(
    leagueWrite(
      {
        leagueId: LEAGUE_ID,
        check: ({ league }) => {
          if (league) throw boom;
        },
        label: 'test',
      },
      async () => {}
    ),
    (error) => error === boom
  );
  assert.ok(fake.calls.some((c) => c.text === 'ROLLBACK'), 'the transaction rolled back');
  assert.ok(!committed(fake), 'no COMMIT was sent');
  fake.assertClean();
});

test('a check that returns a value without a refused key passes, and the write commits', async (t) => {
  const fake = world(t);
  let ran = false;
  await leagueWrite({ leagueId: LEAGUE_ID, check: () => ({ id: LEAGUE_ID, name: 'Lakers' }), label: 'test' }, async () => {
    ran = true;
  });
  assert.equal(ran, true, 'the body runs');
  assert.ok(committed(fake), 'the write commits');
  fake.assertClean();
});

test('a nested write takes neither a lookup nor a check', async (t) => {
  const fake = world(t);
  await leagueWrite({ leagueId: LEAGUE_ID, label: 'outer' }, async (outer) => {
    await assert.rejects(
      leagueWrite({ leagueId: LEAGUE_ID, lookup: leagueOfTrade, label: 'inner', within: outer }, async () => {}),
      /takes neither a lookup nor a check/
    );
    await assert.rejects(
      leagueWrite({ leagueId: LEAGUE_ID, check: () => {}, label: 'inner', within: outer }, async () => {}),
      /takes neither a lookup nor a check/
    );
  });
  fake.assertClean();
});

test('the module exports leagueWrite and LeagueBusyError alone', () => {
  assert.deepEqual(Object.keys(require('../modules/leagueWrite')), ['leagueWrite', 'LeagueBusyError']);
});

const CREATED = { id: 9, name: 'New League' };
const INSERT_LEAGUE = /^INSERT INTO "leagues"/;
const createLeague = (client) =>
  client.query('INSERT INTO "leagues" ("name") VALUES ($1) RETURNING *', ['New League']).then((r) => r.rows[0]);

test('a write that creates its League runs BEGIN, the insert and the body, takes no lock, and gives the body the inserted row', async (t) => {
  const fake = world(t, [
    [INSERT_LEAGUE, () => ({ rows: [CREATED] }), 'client'],
    [/^UPDATE "leagues" SET "name"/, () => ({ rows: [] }), 'client'],
  ]);
  let seen;
  const queued = [];
  await leagueWrite({ create: createLeague, label: 'test' }, async (write) => {
    seen = write;
    write.afterCommit(() => queued.push(committed(fake)));
    await write.client.query('UPDATE "leagues" SET "name" = $1 WHERE "id" = $2', ['x', CREATED.id]);
  });
  assert.deepEqual(
    fake.calls.map((c) => c.text),
    [
      'BEGIN',
      'INSERT INTO "leagues" ("name") VALUES ($1) RETURNING *',
      'UPDATE "leagues" SET "name" = $1 WHERE "id" = $2',
      'COMMIT',
    ],
    'the insert opens the write in place of the lock'
  );
  assert.deepEqual(seen.league, CREATED, 'the body gets the row create resolved to');
  assert.deepEqual(queued, [true], 'the queued piece runs after COMMIT');
  fake.assertClean();
});

test('a creating write whose body throws rolls back, sends no COMMIT and rethrows the error', async (t) => {
  const fake = world(t, [[INSERT_LEAGUE, () => ({ rows: [CREATED] }), 'client']]);
  const boom = new Error('refused after the insert');
  await assert.rejects(
    leagueWrite({ create: createLeague, label: 'test' }, async () => {
      throw boom;
    }),
    (error) => error === boom
  );
  assert.ok(fake.calls.some((c) => c.text === 'ROLLBACK'), 'the transaction rolled back');
  assert.ok(!committed(fake), 'no COMMIT was sent');
  fake.assertClean();
});

test('a write that creates its League takes no leagueId, lookup, check or within', async (t) => {
  const fake = world(t);
  const message = /takes no leagueId, lookup, check or within/;
  const body = async () => {};
  await assert.rejects(leagueWrite({ create: createLeague, leagueId: LEAGUE_ID, label: 'test' }, body), message);
  await assert.rejects(leagueWrite({ create: createLeague, lookup: leagueOfTrade, label: 'test' }, body), message);
  await assert.rejects(leagueWrite({ create: createLeague, check: () => {}, label: 'test' }, body), message);
  await leagueWrite({ leagueId: LEAGUE_ID, label: 'outer' }, async (outer) => {
    await assert.rejects(leagueWrite({ create: createLeague, within: outer, label: 'test' }, body), message);
  });
  fake.assertClean();
});

test('a nested write inside a creating write runs on its client and League, with no lock of its own', async (t) => {
  const fake = world(t, [
    [INSERT_LEAGUE, () => ({ rows: [CREATED] }), 'client'],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] }), 'client'],
  ]);
  await leagueWrite({ create: createLeague, label: 'outer' }, async (outer) => {
    await leagueWrite({ leagueId: outer.league.id, label: 'inner', within: outer }, async (inner) => {
      assert.equal(inner.client, outer.client, 'the nested write runs on the creating write\'s client');
      assert.equal(inner.league, outer.league, 'the nested write sees the created League');
      await inner.client.query('UPDATE "lineup_entries" SET "x" = 1 WHERE "league_id" = $1', [outer.league.id]);
    });
  });
  assert.equal(fake.calls.filter((c) => c.text === 'BEGIN').length, 1, 'one BEGIN, from the creating write');
  assert.ok(!fake.calls.some((c) => LOCK.test(c.text)), 'no lock statement ran');
  fake.assertClean();
});

test('a write given an injected db opens its transaction on that pool, not the module pool', async () => {
  const fake = createFakePool([[LOCK, () => ({ rows: [{ id: LEAGUE_ID, name: 'Lakers' }] }), 'client']]);
  await leagueWrite({ leagueId: LEAGUE_ID, db: fake, label: 'test' }, async () => {});
  assert.deepEqual(
    fake.calls.map((c) => c.text),
    ['BEGIN', 'UPDATE "leagues" SET "board_version" = "board_version" + 1 WHERE "id" = $1 RETURNING *', 'COMMIT'],
    'the injected pool receives the transaction and the lock'
  );
  fake.assertClean();
});

// LEAGUE_LOCK_TIMEOUT_MS bounds the wait for the League row (issue 3273). The bound
// is set on the lock statement and lifted straight after it; unset, nothing changes.
const LOCK_TIMEOUT_SQL = /^SET LOCAL lock_timeout = /;
const SQLSTATE_LOCK_NOT_AVAILABLE = (message) => Object.assign(new Error(message), { code: '55P03' });
const lockTimeoutSet = () => [LOCK_TIMEOUT_SQL, () => ({ rows: [] }), 'client'];
const lockTimesOut = () => [LOCK, () => { throw SQLSTATE_LOCK_NOT_AVAILABLE('canceling statement due to lock timeout'); }, 'client'];

async function withLockTimeout(value, fn) {
  const before = process.env.LEAGUE_LOCK_TIMEOUT_MS;
  if (value === undefined) delete process.env.LEAGUE_LOCK_TIMEOUT_MS;
  else process.env.LEAGUE_LOCK_TIMEOUT_MS = value;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.LEAGUE_LOCK_TIMEOUT_MS;
    else process.env.LEAGUE_LOCK_TIMEOUT_MS = before;
  }
}

test('with LEAGUE_LOCK_TIMEOUT_MS set, the lock is bounded, the bound is lifted before the body, and the body runs under no bound', async (t) => {
  const fake = world(t, [lockTimeoutSet(), [/^UPDATE "leagues" SET "name"/, () => ({ rows: [] }), 'client']]);
  await withLockTimeout('3000', () =>
    leagueWrite({ leagueId: LEAGUE_ID, label: 'test' }, async ({ client }) => {
      await client.query('UPDATE "leagues" SET "name" = $1 WHERE "id" = $2', ['x', LEAGUE_ID]);
    })
  );
  assert.deepEqual(
    fake.calls.map((c) => c.text),
    [
      'BEGIN',
      'SET LOCAL lock_timeout = 3000',
      'UPDATE "leagues" SET "board_version" = "board_version" + 1 WHERE "id" = $1 RETURNING *',
      'SET LOCAL lock_timeout = 0',
      'UPDATE "leagues" SET "name" = $1 WHERE "id" = $2',
      'COMMIT',
    ],
    'the bound brackets the lock alone; the body follows unbounded'
  );
  fake.assertClean();
});

test('with LEAGUE_LOCK_TIMEOUT_MS unset, not a positive integer, or past the Postgres ceiling, the lock is still the first statement after BEGIN and no bound is set', async () => {
  for (const value of [undefined, 'abc', '2147483648']) {
    const fake = createFakePool([[LOCK, () => ({ rows: [{ id: LEAGUE_ID, name: 'Lakers' }] }), 'client']]);
    await withLockTimeout(value, () => leagueWrite({ leagueId: LEAGUE_ID, db: fake, label: 'test' }, async () => {}));
    assert.match(fake.calls[1].text, LOCK, `the lock is the first statement after BEGIN with ${value}`);
    assert.ok(!fake.calls.some((c) => /lock_timeout/.test(c.text)), `no bound is set with ${value}`);
    fake.assertClean();
  }
});

test('a League-row wait that hits the bound rejects LeagueBusyError (503, LEAGUE_BUSY), rolls back, frees the client and never runs the body', async () => {
  const fake = createFakePool([lockTimeoutSet(), lockTimesOut()]);
  let ran = false;
  await withLockTimeout('3000', () =>
    assert.rejects(
      leagueWrite({ leagueId: LEAGUE_ID, db: fake, label: 'test' }, async () => {
        ran = true;
      }),
      (error) =>
        error.statusCode === 503 &&
        error.code === 'LEAGUE_BUSY' &&
        error.message === 'This League is busy. Try again in a moment.'
    )
  );
  assert.ok(fake.calls.some((c) => c.text === 'ROLLBACK'), 'the transaction rolled back');
  assert.equal(ran, false, 'the body never ran');
  assert.deepEqual(fake.releaseArgs(), [undefined], 'the client went back to the pool after a clean rollback');
  fake.assertClean();
});

test('a 55P03 raised by the body is not converted to LeagueBusyError', async (t) => {
  const fake = world(t, [lockTimeoutSet()]);
  const boom = SQLSTATE_LOCK_NOT_AVAILABLE('the body timed out on its own lock');
  await withLockTimeout('3000', () =>
    assert.rejects(
      leagueWrite({ leagueId: LEAGUE_ID, label: 'test' }, async () => {
        throw boom;
      }),
      (error) => error === boom
    )
  );
  fake.assertClean();
});

test('a nested write issues none of the lock-timeout statements; only the outer lock is bounded', async (t) => {
  const fake = world(t, [lockTimeoutSet()]);
  await withLockTimeout('3000', () =>
    leagueWrite({ leagueId: LEAGUE_ID, label: 'outer' }, async (outer) => {
      await leagueWrite({ leagueId: LEAGUE_ID, label: 'inner', within: outer }, async () => {});
    })
  );
  assert.equal(fake.calls.filter((c) => LOCK_TIMEOUT_SQL.test(c.text) || c.text === 'SET LOCAL lock_timeout = 0').length, 2, 'the outer lock alone sets and lifts the bound');
  fake.assertClean();
});

test('a creating write takes no lock and so issues no lock-timeout statement', async (t) => {
  const fake = world(t, [lockTimeoutSet(), [INSERT_LEAGUE, () => ({ rows: [CREATED] }), 'client']]);
  await withLockTimeout('3000', () => leagueWrite({ create: createLeague, label: 'test' }, async () => {}));
  assert.ok(!fake.calls.some((c) => /lock_timeout/.test(c.text)), 'no bound is set');
  fake.assertClean();
});
