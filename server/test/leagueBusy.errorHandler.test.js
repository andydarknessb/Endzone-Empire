'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const { leagueWrite } = require('../modules/leagueWrite');
const { handleUnhandledError } = require('../modules/errorHandler');

// Issue 3273: a League-row wait that outlives LEAGUE_LOCK_TIMEOUT_MS reaches the
// client through the real global error handler as 503 LEAGUE_BUSY, with the request id.
test('a League-row wait that times out reaches the client as 503 LEAGUE_BUSY with the request id', async () => {
  const fake = createFakePool([
    [/^SET LOCAL lock_timeout = /, () => ({ rows: [] }), 'client'],
    [
      /^UPDATE "leagues" SET "board_version"/,
      () => {
        throw Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
      },
      'client',
    ],
  ]);
  const before = process.env.LEAGUE_LOCK_TIMEOUT_MS;
  process.env.LEAGUE_LOCK_TIMEOUT_MS = '3000';
  let error;
  try {
    await leagueWrite({ leagueId: 1, db: fake, label: 'test' }, async () => {}).then(
      () => assert.fail('the write should have timed out'),
      (rejected) => {
        error = rejected;
      }
    );
  } finally {
    if (before === undefined) delete process.env.LEAGUE_LOCK_TIMEOUT_MS;
    else process.env.LEAGUE_LOCK_TIMEOUT_MS = before;
  }

  const res = {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  handleUnhandledError(error, { id: 'req-league-busy' }, res, () => {
    throw new Error('the global handler must answer, not pass the error on');
  });
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, {
    code: 'LEAGUE_BUSY',
    message: 'This League is busy. Try again in a moment.',
    requestId: 'req-league-busy',
  });
  fake.assertClean();
});
