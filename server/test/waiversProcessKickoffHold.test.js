/**
 * #3260: the Commissioner's manual Process runs the kickoff hold for its
 * League before it runs the waiver round. Without that, a kicked-off Player
 * the tick has not reached yet reads as due (his Clear time is the stored
 * row's, which is missing until the tick writes it), and the round awards him.
 * If the hold itself fails, the Process run fails too: it must not award
 * unheld.
 *
 * Drives the real router, the real holdKickedOffPlayers and the real
 * processWaivers over one fake pool, and asserts the order the statements
 * arrive in.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const waiverRouter = require('../routes/waivers.router');
const { createFakePool, select, insert, update, remove } = require('./helpers/fakePool');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'waivers-process-kickoff-hold-test-secret';
test.after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use(express.json());
app.use('/api/waivers', waiverRouter);

// A kickoff an hour ago, so the week clear (24 h on) is still ahead.
const KICKOFF = new Date(Date.now() - 60 * 60 * 1000);

function processHandlers({ holdReadFails = false } = {}) {
  return [
    [/^SELECT 1 FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [{ '?column?': 1 }] })],
    [/^SELECT "id", "current_season", "current_week", "waiver_period_hours"\s+FROM "leagues"/,
      () => ({ rows: [{ id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 }] })],
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2 AND "kickoff_at" <= \$3/,
      () => ({ rows: [{ nfl_team: 'KC' }] })],
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/,
      () => ({ rows: [{ nfl_team: 'KC', kickoff_at: KICKOFF }] })],
    [/^SELECT "players"\."id", "players"\."nfl_team"/, () => {
      if (holdReadFails) throw new Error('candidate read failed');
      return { rows: [{ id: 500, nfl_team: 'KC' }] };
    }],
    [insert('waiver_players'), () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/,
      () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [select('waiver_claims'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [], rowCount: 0 })],
    [update('leagues'), () => ({ rows: [], rowCount: 1 })],
  ];
}

const commissionerToken = () => signToken({ id: 7, username: 'commissioner' });

test('POST /process holds the kicked-off pool before the due-claims read, and answers with processWaivers\' result (#3260)', async (t) => {
  const fake = createFakePool(processHandlers()).install(t);

  const response = await request(app)
    .post('/api/waivers/process')
    .set('Authorization', `Bearer ${commissionerToken()}`)
    .send({ leagueId: 1 });

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(response.body, { processed: 0, results: [] });

  const leagueRead = fake.calls.find((c) => /"current_season", "current_week"/.test(c.text));
  assert.deepEqual(leagueRead.params, [1], 'the kickoff hold reads only the League being processed');
  const holdAt = fake.calls.findIndex((c) => /^INSERT INTO "waiver_players"/.test(c.text));
  const dueAt = fake.calls.findIndex((c) => /^SELECT "waiver_claims"\.\*/.test(c.text));
  assert.ok(holdAt >= 0, 'the kicked-off Player is held');
  assert.ok(holdAt < dueAt, 'the hold is written before the due claims are read');
  fake.assertClean();
});

test('POST /process answers 500 and runs no round when its League cannot be held (#3260)', async (t) => {
  const fake = createFakePool(processHandlers({ holdReadFails: true })).install(t);

  const response = await request(app)
    .post('/api/waivers/process')
    .set('Authorization', `Bearer ${commissionerToken()}`)
    .send({ leagueId: 1 });

  assert.equal(response.status, 500, JSON.stringify(response.body));
  assert.equal(fake.matching(select('waiver_claims')).length, 0, 'the round never reads the due claims');
  assert.equal(fake.matching(remove('waiver_players')).length, 0, 'and expires no holds');
});

test('POST /process refuses a manager who is not the Commissioner, with no hold and no round (#3260)', async (t) => {
  // The commissioner check reads no row for this manager; the hold must not run before it refuses.
  const fake = createFakePool([
    [/^SELECT 1 FROM "leagues" WHERE "id" = \$1/, () => ({ rows: [] })],
    ...processHandlers(),
  ]).install(t);

  const response = await request(app)
    .post('/api/waivers/process')
    .set('Authorization', `Bearer ${commissionerToken()}`)
    .send({ leagueId: 1 });

  assert.equal(response.status, 403, JSON.stringify(response.body));
  assert.equal(fake.matching(/"current_season", "current_week"/).length, 0, 'the kickoff hold never reads the League');
  assert.equal(fake.matching(insert('waiver_players')).length, 0, 'no hold is written');
  assert.equal(fake.matching(select('waiver_claims')).length, 0, 'the round never reads the due claims');
  assert.equal(fake.matching(remove('waiver_players')).length, 0, 'and expires no holds');
});
