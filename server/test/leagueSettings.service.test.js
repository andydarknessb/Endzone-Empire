const { test } = require('node:test');
const assert = require('node:assert/strict');
const activityService = require('../services/activity.service');
const { logger } = require('../modules/logger');
const sentry = require('../modules/sentry');
const { PICKEM_ONLY_CODE } = require('../services/leagueType');
const {
  parseSettingsPatch,
  updateLeagueSettings,
  LeagueSettingsError,
} = require('../services/leagueSettings.service');

/**
 * updateLeagueSettings(db, { leagueId, userId, patch }) against an injected
 * fake pool (spec #71, PR 2 = #73): the write path owns the conditional
 * transaction and refuses by throwing LeagueSettingsError. No supertest; the
 * route adapter is covered by the six existing PUT /api/league/:id route
 * files, which must keep passing unchanged.
 */

const LEAGUE_ID = 1;
const USER_ID = 7;

const statusRow = (over = {}) => ({
  draft_status: 'pending', draft_type: 'snake', min_teams: 2, max_teams: 12, draft_date: null,
  roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }], bench_slots: 0, ir_slots: 0,
  position_caps: {}, roster_limit: 15,
  keepers_enabled: true, keeper_count: 2, pickem_only: false, team_count: 2,
  faab_budget: 100, regular_season_weeks: 14, playoff_teams: 4, ...over,
});

const UPDATED_ROW = Object.freeze({ id: LEAGUE_ID, owner_id: USER_ID, name: 'Ballers', draft_status: 'pending' });

/**
 * A fake pool. Every statement is recorded as { via, text, params } where
 * `via` says whether it ran on the pool itself or on the connected client, so
 * a test can assert the transaction placement and not just the SQL order.
 * The answer table is the same one the route tests use.
 */
function fakeDb({
  status = statusRow(),
  teams = [{ id: 11 }, { id: 12 }],
  assignmentCounts = [],
  updateRows = [UPDATED_ROW],
  recheckRows = [],
  // AC4: existing keeper rows whose draft_round would land past a
  // roster-shape save's corrected draft roster size. Empty by default so
  // every pre-existing rosterCompositionChanged test keeps passing unchanged.
  keeperRoundViolations = [],
} = {}) {
  const calls = [];
  let released = 0;
  let connected = 0;
  const answer = async (via, sql, params) => {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    calls.push({ via, text, params });
    if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') return { rows: [] };
    if (text.includes('SELECT "draft_status"')) return { rows: status ? [status] : [] };
    if (text.startsWith('SELECT "id" FROM "teams"')) return { rows: teams };
    if (text.startsWith('SELECT "team_id", "draft_round" FROM "keepers"')) return { rows: keeperRoundViolations };
    if (text.includes('COUNT(*)::int AS "count"')) return { rows: assignmentCounts };
    if (text.startsWith('DELETE FROM "keepers"')) return { rows: [], rowCount: assignmentCounts.length };
    if (text.startsWith('UPDATE "leagues"')) return { rows: updateRows, rowCount: updateRows.length };
    if (text.startsWith('UPDATE "teams"')) return { rows: [], rowCount: teams.length };
    if (text.startsWith('SELECT "draft_type" FROM "leagues"')) return { rows: recheckRows };
    // The commissioner check that runs before the League lock (ADR 0070): no status row means not the commissioner.
    if (text.startsWith('SELECT 1 FROM "leagues"')) return { rows: status ? [{ '?column?': 1 }] : [] };
    throw new Error(`Unexpected SQL: ${text}`);
  };
  const client = {
    query: (sql, params) => answer('client', sql, params),
    release: () => { released += 1; },
  };
  const db = {
    query: (sql, params) => answer('pool', sql, params),
    connect: async () => { connected += 1; return client; },
    calls,
    client,
    released: () => released,
    connected: () => connected,
    texts: () => calls.map((c) => c.text),
    firstWord: () => calls.map((c) => c.text.split(' ')[0]),
  };
  return db;
}

/**
 * #274: a settings refusal must prove it changed nothing.
 *
 * UPDATE "leagues" is the live half. The fake ANSWERS it, so a guard moved
 * below it runs for real, gets rolled back, and throws a byte-identical
 * LeagueSettingsError. Several tests here leaned on
 * `db.firstWord().at(-1) === 'ROLLBACK'`, which is the no-COMMIT trap wearing
 * a different hat: ['BEGIN','SELECT','DELETE','UPDATE','ROLLBACK'] also ends
 * in ROLLBACK.
 *
 * DELETE FROM "keepers" is swept alongside it and is NOT load-bearing on a
 * refusal path, which is worth stating rather than leaving to be assumed:
 * keeperSettingsPlan returns clearAssignments: false on every branch where it
 * also sets error (draftValidation.service.js:177-181), and the DELETE is
 * gated on clearAssignments, so no refusal here can reach it however the guard
 * is placed. It is in the pattern to catch a future refactor that decouples
 * the two, not to catch a moved guard.
 *
 * Not applicable to the guard-in-WHERE refusals (the race losers), where the
 * UPDATE is SUPPOSED to run and the freeze predicate spliced into it is the
 * thing to assert. Those are handled at their own sites.
 *
 * deepEqual against [] rather than a count of 0 because the failure then names
 * the statements that ran instead of only counting them.
 */
const assertNoSettingsWrite = (db) => assert.deepEqual(
  db.texts().filter((t) => /^(UPDATE "leagues" SET (?!"board_version")|DELETE FROM "keepers")/.test(t)),
  [],
  'the refusal wrote nothing'
);

const patchOf = (body) => {
  const parsed = parseSettingsPatch(body);
  assert.equal(parsed.error, undefined, parsed.error);
  return parsed.value;
};

const run = (db, body) => updateLeagueSettings(db, { leagueId: LEAGUE_ID, userId: USER_ID, patch: patchOf(body) });

async function refusal(db, body) {
  try {
    await run(db, body);
  } catch (error) {
    assert.ok(error instanceof LeagueSettingsError, `expected LeagueSettingsError, got ${error && error.stack}`);
    return error;
  }
  assert.fail('expected updateLeagueSettings to throw');
  return null;
}

test('LeagueSettingsError carries statusCode and (optionally) code, and is an Error', () => {
  const plain = new LeagueSettingsError(409, 'nope');
  assert.ok(plain instanceof Error);
  assert.equal(plain.statusCode, 409);
  assert.equal(plain.message, 'nope');
  assert.equal(plain.code, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(plain, 'code'), false);
  const coded = new LeagueSettingsError(409, 'nope', { code: 'X' });
  assert.equal(coded.code, 'X');
});

test('keeper clear: connects, BEGINs, reads FOR UPDATE, DELETEs the assignments, UPDATEs, COMMITs, releases', async () => {
  const db = fakeDb({ assignmentCounts: [{ team_id: 11, count: 2 }] });
  const row = await run(db, { keepersEnabled: false });
  assert.deepEqual(row, UPDATED_ROW);
  // The League write's lock and board-version advance (ADR 0070) come before the reads.
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'SELECT', 'DELETE', 'UPDATE', 'COMMIT']);
  assert.ok(db.calls.every((c) => c.via === 'client'), 'every statement runs on the connected client');
  assert.match(db.calls[2].text, / RETURNING \*$/);
  assert.deepEqual(db.calls[2].params, [LEAGUE_ID]);
  assert.equal(db.calls[6].text, 'DELETE FROM "keepers" WHERE "league_id" = $1');
  assert.equal(db.released(), 1);
});

test('keeper conflict: 409 naming the team, ROLLBACK, no UPDATE, client released, no code', async () => {
  const db = fakeDb({ status: statusRow({ keeper_count: 2 }), assignmentCounts: [{ team_id: 11, count: 2 }] });
  const error = await refusal(db, { keeperCount: 1 });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'keeperCount cannot be set to 1: team 11 has 2 existing keeper assignment(s); remove assignments first or disable keepers');
  assert.equal(error.code, undefined);
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'SELECT', 'ROLLBACK']);
  assert.equal(db.released(), 1);
});

test('auction custom order that is not a permutation of the teams: 400 under FOR UPDATE, then ROLLBACK', async () => {
  const db = fakeDb({ status: statusRow({ keepers_enabled: false, keeper_count: 0 }), teams: [{ id: 11 }, { id: 12 }] });
  const error = await refusal(db, {
    auctionSettings: {
      budget: 200, nominationSeconds: 30, bidSeconds: 15,
      nominationOrder: 'custom', nominationCustomOrder: [11, 13],
    },
  });
  assert.equal(error.statusCode, 400);
  assert.equal(error.message, 'nominationCustomOrder must list every current team exactly once');
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'SELECT', 'ROLLBACK']);
  assert.match(db.calls[2].text, / RETURNING \*$/);
  assert.equal(db.calls[5].text, 'SELECT "id" FROM "teams" WHERE "league_id" = $1');
  assert.equal(db.released(), 1);
});

test('frozen pre-check: an active-draft league 409s naming only the locked (draft-frozen) keys, after the lock, inside a rolled-back transaction, nothing written', async () => {
  const db = fakeDb({ status: statusRow({ draft_status: 'active' }) });
  const error = await refusal(db, { waiverType: 'faab', draftType: 'snake', playoffTeams: 4 });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'these settings are locked once the draft starts: playoffTeams, draftType');
  assert.equal(error.code, undefined);
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'ROLLBACK']);
  assert.equal(db.calls[4].via, 'client');
  assert.doesNotMatch(db.calls[4].text, /FOR (NO KEY )?UPDATE/);
  assertNoSettingsWrite(db);
  assert.equal(db.connected(), 1);
  assert.equal(db.released(), 1);
});

test('race loser: the status read said pre-draft, the guarded UPDATE hit zero rows, so 409 naming every frozen key requested', async () => {
  const db = fakeDb({ updateRows: [] });
  const error = await refusal(db, { playoffTeams: 4, draftType: 'snake' });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'these settings are locked once the draft starts: playoffTeams, draftType');
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'UPDATE', 'ROLLBACK']);
  assert.match(db.calls[5].text, /AND \("pickem_only" = true OR "draft_status" = 'pending'\)/);
  assert.equal(db.released(), 1);
});

test("pick'em refusal: 409 carrying code PICKEM_ONLY_CODE, naming what was sent, and on the transaction path it ROLLBACKs", async () => {
  const db = fakeDb({ status: statusRow({ pickem_only: true, keepers_enabled: false, keeper_count: 0 }) });
  const error = await refusal(db, { keepersEnabled: true, waiverType: 'faab' });
  assert.equal(error.statusCode, 409);
  assert.equal(error.code, PICKEM_ONLY_CODE);
  assert.equal(error.message, "these settings do not apply to a pick'em league: keepersEnabled, waiverType");
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'ROLLBACK']);
  assert.equal(db.released(), 1);
});

test('size limit: maxTeams below the live team count is a 400 from the size rule, nothing written', async () => {
  const db = fakeDb({ status: statusRow({ team_count: 5 }) });
  const error = await refusal(db, { maxTeams: 4 });
  assert.equal(error.statusCode, 400);
  assert.equal(error.message, 'maxTeams cannot be below the 5 team(s) already in the league');
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'ROLLBACK']);
  assertNoSettingsWrite(db);
});

test('403 fallthrough: a name-only patch skips the status read; zero rows from the UPDATE means not found / not the commissioner', async () => {
  const db = fakeDb({ updateRows: [] });
  const error = await refusal(db, { name: 'Renamed' });
  assert.equal(error.statusCode, 403);
  assert.equal(error.message, 'league not found or you are not the commissioner');
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'UPDATE', 'ROLLBACK']);
  assert.equal(db.calls[4].via, 'client');
  assert.equal(db.calls[4].params[0], 'Renamed');
  assert.equal(db.calls[4].params[16], LEAGUE_ID);
  assert.equal(db.calls[4].params[17], USER_ID);
  assert.equal(db.connected(), 1);
  assert.equal(db.released(), 1);
});

test('a non-commissioner: no status row, the commissioner check refuses before the lock, 403 after a ROLLBACK, client released once (ADR 0033)', async () => {
  const db = fakeDb({ status: null, updateRows: [] });
  const error = await refusal(db, { keeperCount: 1 });
  assert.equal(error.statusCode, 403);
  assert.equal(error.message, 'league not found or you are not the commissioner');
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'ROLLBACK']);
  assert.equal(db.released(), 1);
});

test('a name-only patch on a commissioner league resolves with the row and never touches the keeper/team tables', async () => {
  const db = fakeDb();
  const row = await run(db, { name: 'Renamed' });
  assert.deepEqual(row, UPDATED_ROW);
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'UPDATE', 'COMMIT']);
});

// #2717: every save takes the League row lock as the commissioner, inside one
// transaction. The lock is the League write's advancing UPDATE; no other statement
// moves board_version, so a refused save rolls the advance back with the rest.
const LOCK_SQL = 'UPDATE "leagues" SET "board_version" = "board_version" + 1 WHERE "id" = $1 RETURNING *';
const isSettingsUpdate = (text) => text.startsWith('UPDATE "leagues" SET "name"');

test('every commissioner save: BEGIN, the commissioner SELECT 1, the lock UPDATE, the settings UPDATE, COMMIT; the settings UPDATE carries no board_version (#2717)', async (t) => {
  t.mock.method(activityService, 'notifyLeague', async () => {});
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const patches = [
    { name: 'Renamed' },
    { rosterSlots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }] },
    { benchSlots: 4 },
    { irSlots: 1 },
    { pickTimeSeconds: 90 },
    { autodraftDelaySeconds: 5 },
    { draftType: 'snake' },
    { draftRotation: 'linear' },
    { draftOrderOverrides: null },
    { minTeams: 2 },
    { draftDate: future },
    { draftTimezone: 'America/New_York', draftDate: future },
    { waiverType: 'faab' },
    { tradeDeadlineWeek: 5 },
  ];
  for (const body of patches) {
    const db = fakeDb();
    await run(db, body);
    const label = JSON.stringify(body);
    assert.equal(db.connected(), 1, label);
    assert.deepEqual([...new Set(db.calls.map((c) => c.via))], ['client'], label);
    assert.equal(db.texts()[0], 'BEGIN', label);
    assert.match(db.texts()[1], /^SELECT 1 FROM "leagues"/, label);
    assert.equal(db.texts()[2], LOCK_SQL, label);
    assert.deepEqual(db.calls[2].params, [LEAGUE_ID], label);
    assert.equal(db.texts().at(-1), 'COMMIT', label);
    assert.equal(db.released(), 1, label);
    const settings = db.calls.filter((c) => isSettingsUpdate(c.text));
    assert.equal(settings.length, 1, label);
    assert.doesNotMatch(settings[0].text, /board_version/, label);
  }
});

test('a non-commissioner save takes no lock: the commissioner check finds no row and refuses there, 403 after a ROLLBACK, no board_version anywhere (#2717)', async () => {
  const db = fakeDb({ status: null, updateRows: [] });
  const error = await refusal(db, { name: 'Renamed' });
  assert.equal(error.statusCode, 403);
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'ROLLBACK']);
  assert.equal(db.texts().some((text) => text.includes('board_version')), false);
});

test('a refusal after the lock advances nothing: the frozen pre-check ends in ROLLBACK with no COMMIT after the lock UPDATE (#2717)', async () => {
  const db = fakeDb({ status: statusRow({ draft_status: 'active' }) });
  const error = await refusal(db, { waiverType: 'faab', draftType: 'snake', playoffTeams: 4 });
  assert.equal(error.statusCode, 409);
  assert.equal(db.texts()[2], LOCK_SQL);
  assert.equal(db.texts().at(-1), 'ROLLBACK');
  assert.equal(db.texts().includes('COMMIT'), false);
});

test('the UPDATE parameters: roster_limit is derived from the merged roster shape (starters + bench + IR), absent keys are null', async () => {
  const db = fakeDb({ status: statusRow({ roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }, { key: 'RB', count: 2, eligiblePositions: ['RB'] }], bench_slots: 4, ir_slots: 1 }) });
  await run(db, { name: 'Renamed', benchSlots: 6, positionCaps: { QB: 3, RB: 5 } });
  const update = db.calls.find((c) => isSettingsUpdate(c.text));
  // 41, not 39: the Voice (ADR 0069) appended narrativeVoiceProvided/narrativeVoice as $40/$41.
  assert.equal(update.params.length, 41);
  // An empty name is a parse-time 400 since #66, so the write path's || null
  // coercion is unreachable for a provided name; a valid one passes through.
  assert.equal(update.params[0], 'Renamed');
  assert.equal(update.params[1], 3 + 6 + 1, 'starters from the row (1 + 2) + the new bench + the row IR');
  assert.equal(update.params[3], JSON.stringify({ QB: 3, RB: 5 }));
  assert.equal(update.params[24], 6);
  assert.equal(update.params[2], null, 'rosterSlots was not sent');
  assert.equal(update.params[36], false, 'tradeDeadlineWeek was not sent');
  assert.equal(update.params[37], false, 'draftTimezone was not sent');
  assert.equal(update.params[38], null, 'draftTimezone value is null when not sent');
  assert.equal(update.params[39], false, 'narrativeVoice was not sent');
});
test('notification: fired once, after COMMIT, on the pool argument (not the client), with the scheduled verb and date', async (t) => {
  const db = fakeDb({ status: statusRow({ draft_date: null }) });
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const seen = [];
  t.mock.method(activityService, 'notifyLeague', async (target, payload) => {
    seen.push({ target, payload, textsSoFar: db.texts() });
  });
  const row = await run(db, { keepersEnabled: true, draftDate: future });
  assert.deepEqual(row, UPDATED_ROW);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].target, db, 'notifies on the pool passed in, never the transaction client');
  assert.equal(seen[0].textsSoFar.at(-1), 'COMMIT', 'COMMIT has already run when the notification fires');
  assert.equal(seen[0].payload.leagueId, LEAGUE_ID);
  assert.equal(seen[0].payload.type, 'draft_scheduled');
  assert.equal(seen[0].payload.message, "Ballers's draft has been scheduled.");
  assert.deepEqual(seen[0].payload.data, { url: `/#/league/${LEAGUE_ID}`, draftDate: future });
});

test('notification: rescheduling says "rescheduled"; an unchanged date or a clear sends nothing', async (t) => {
  const existing = new Date(Date.now() + 172_800_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const notify = t.mock.method(activityService, 'notifyLeague', async () => {});

  await run(fakeDb({ status: statusRow({ draft_date: existing }) }), { draftDate: future });
  assert.equal(notify.mock.calls.length, 1);
  assert.equal(notify.mock.calls[0].arguments[1].message, "Ballers's draft has been rescheduled.");

  await run(fakeDb({ status: statusRow({ draft_date: future }) }), { draftDate: future });
  await run(fakeDb({ status: statusRow({ draft_date: existing }) }), { draftDate: null });
  assert.equal(notify.mock.calls.length, 1, 'no notification for an unchanged date or a clear');
});

test('notification: a rejected notification does not surface (row still returned, error logged)', async (t) => {
  const db = fakeDb();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  t.mock.method(activityService, 'notifyLeague', async () => { throw new Error('activity outage'); });
  const logged = t.mock.method(console, 'error', () => {});
  const row = await run(db, { draftDate: future });
  assert.deepEqual(row, UPDATED_ROW);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(logged.mock.calls.some((c) => c.arguments[0] === 'Failed to send draft schedule notification'));
});

test('notification: a synchronously throwing notifier does not surface either', async (t) => {
  const db = fakeDb();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  t.mock.method(activityService, 'notifyLeague', () => { throw new Error('sync outage'); });
  const logged = t.mock.method(logger, 'error', () => {});
  const captured = t.mock.method(sentry, 'captureError', () => {});
  const row = await run(db, { draftDate: future });
  assert.deepEqual(row, UPDATED_ROW);
  assert.equal(db.texts().at(-1), 'COMMIT', 'the save commits before the notifier throws');
  assert.equal(logged.mock.callCount(), 1, 'the League write reports the failed after-commit step once through the logger');
  assert.equal(logged.mock.calls[0].arguments[1], 'League write committed but an after-commit step failed');
  assert.equal(captured.mock.callCount(), 1, 'and once to Sentry');
});

test('an unexpected database error on the transaction path ROLLBACKs, releases, and propagates as-is (not a LeagueSettingsError)', async () => {
  const db = fakeDb({ assignmentCounts: [{ team_id: 11, count: 2 }] });
  const boom = new Error('connection reset');
  const original = db.client.query;
  db.client.query = (sql, params) => {
    if (String(sql).startsWith('DELETE')) { db.calls.push({ via: 'client', text: 'DELETE FROM "keepers" WHERE "league_id" = $1', params }); return Promise.reject(boom); }
    return original(sql, params);
  };
  await assert.rejects(run(db, { keepersEnabled: false }), (error) => error === boom);
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'SELECT', 'DELETE', 'ROLLBACK']);
  assert.equal(db.released(), 1);
});

test('a throwing client.release() does not replace a committed result: the row is returned and the failure is logged', async (t) => {
  const db = fakeDb({ assignmentCounts: [{ team_id: 11, count: 1 }] });
  db.client.release = () => { throw new Error('Release called on client which has already been released to the pool.'); };
  const logged = t.mock.method(console, 'error', () => {});
  const row = await run(db, { keeperCount: 3 });
  assert.deepEqual(row, UPDATED_ROW);
  assert.equal(db.firstWord().at(-1), 'COMMIT');
  assert.ok(logged.mock.calls.some((c) => String(c.arguments[0]).startsWith('[league-settings-update] client.release failed')));
});

test('a throwing client.release() does not replace a refusal either: the 409 still surfaces as a LeagueSettingsError', async (t) => {
  const db = fakeDb({ status: statusRow({ keeper_count: 2 }), assignmentCounts: [{ team_id: 11, count: 2 }] });
  db.client.release = () => { throw new Error('release failed'); };
  t.mock.method(console, 'error', () => {});
  const error = await refusal(db, { keeperCount: 1 });
  assert.equal(error.statusCode, 409);
  assert.equal(db.firstWord().at(-1), 'ROLLBACK');
  assertNoSettingsWrite(db);
});
test('a refusal whose ROLLBACK throws still surfaces the intended 4xx, not a 500 (#68)', async (t) => {
  const db = fakeDb({ status: statusRow({ keeper_count: 2 }), assignmentCounts: [{ team_id: 11, count: 2 }] });
  const originalQuery = db.client.query;
  db.client.query = (sql, params) => {
    if (String(sql) === 'ROLLBACK') { db.calls.push({ via: 'client', text: 'ROLLBACK' }); return Promise.reject(new Error('connection terminated')); }
    return originalQuery(sql, params);
  };
  t.mock.method(console, 'error', () => {});
  const error = await refusal(db, { keeperCount: 1 });
  assert.equal(error.statusCode, 409, 'the keeper conflict 409 survives the failed ROLLBACK');
  assert.equal(db.firstWord().filter((w) => w === 'ROLLBACK').length, 1, 'no second ROLLBACK from the outer catch');
  assert.equal(db.released(), 1);
  assertNoSettingsWrite(db);
});
test('a refused locking patch whose ROLLBACK rejects releases the client with an Error, destroying the connection (ADR 0033, #2687)', async (t) => {
  const db = fakeDb({ status: statusRow({ draft_status: 'active' }) });
  const releases = [];
  db.client.release = (destroy) => { releases.push(destroy); };
  const originalQuery = db.client.query;
  db.client.query = (sql, params) => {
    if (String(sql) === 'ROLLBACK') { db.calls.push({ via: 'client', text: 'ROLLBACK' }); return Promise.reject(new Error('connection terminated')); }
    return originalQuery(sql, params);
  };
  t.mock.method(console, 'error', () => {});
  const error = await refusal(db, { playoffTeams: 4, keeperCount: 1 });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'these settings are locked once the draft starts: playoffTeams, keeperCount');
  assert.equal(releases.length, 1);
  assert.ok(releases[0] instanceof Error, `a failed ROLLBACK must destroy the connection; released with ${String(releases[0])}`);
  assertNoSettingsWrite(db);
});

test('a post-draft bare-preset save is refused naming scoringPreset, what was sent, not the materialized scoringRules (#70)', async () => {
  const db = fakeDb({ status: statusRow({ draft_status: 'active' }) });
  const error = await refusal(db, { scoringPreset: 'ppr' });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'these settings are locked once the draft starts: scoringPreset');
  assertNoSettingsWrite(db);
});

test('the race-loser 409 names keys as sent too, matching the pre-check (#70)', async () => {
  const db = fakeDb({ updateRows: [] });
  const error = await refusal(db, { scoringPreset: 'ppr', playoffTeams: 4 });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'these settings are locked once the draft starts: scoringPreset, playoffTeams');
  // #274, and deliberately NOT a zero count: this is the guard-in-WHERE shape,
  // where the UPDATE is supposed to run and the refusal is derived from it
  // matching no row. A zero here would fail on a correct build.
  //
  // What made the test unfalsifiable instead: the fake returns updateRows: []
  // unconditionally, so the 409 came from the fixture rather than from the
  // statement's scoping, and DELETING `AND ${settingsUnfrozenWhereSql()}` from
  // the production UPDATE - which is exactly what would let a frozen save land
  // - left this test green. Pin the predicate, since that is the guard.
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'UPDATE', 'ROLLBACK']);
  assert.match(db.calls[5].text, /AND \("pickem_only" = true OR "draft_status" = 'pending'\)/);
});

test('the status read includes season_status, the column deriveLeaguePhase declares it reads (#70)', async () => {
  const db = fakeDb();
  await run(db, { playoffTeams: 4 });
  assert.match(db.calls.find((c) => c.text.startsWith('SELECT "draft_status"')).text, /"season_status"/);
});

test('a null stored roster_limit falls back to the limit the current shape derives (#70)', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_limit: null,
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }, { key: 'RB', count: 2, eligiblePositions: ['RB'] }],
      bench_slots: 3, ir_slots: 1,
    }),
  });
  const error = await refusal(db, { keeperCount: 50 });
  assert.equal(error.statusCode, 400);
  assert.equal(error.message, 'keeperCount cannot exceed the draft roster size (6)', 'starters 3 + bench 3, the IR slot excluded, not null');
  assertNoSettingsWrite(db);
});

// The keeper and draft-order bounds are the draft roster size (starters +
// bench): the IR slot is never drafted, so it is not a round (#96).
test('keeperCount is bounded by the draft roster size, not the IR-inclusive roster limit', async () => {
  const db = fakeDb({ status: statusRow({ roster_limit: 20, ir_slots: 1 }) });
  const error = await refusal(db, { keeperCount: 20 });
  assert.equal(error.statusCode, 400);
  assert.equal(error.message, 'keeperCount cannot exceed the draft roster size (19)');
  assertNoSettingsWrite(db);
});

test('a keeperCount equal to the draft roster size is accepted', async () => {
  const db = fakeDb({ status: statusRow({ roster_limit: 20, ir_slots: 1 }) });
  await run(db, { keeperCount: 19 });
  assert.ok(db.texts().some((t) => t.startsWith('UPDATE "leagues"')));
});

test('a zero-IR league keeps the whole roster limit as its keeperCount bound', async () => {
  const db = fakeDb({ status: statusRow({ roster_limit: 15, ir_slots: 0 }) });
  const error = await refusal(db, { keeperCount: 16 });
  assert.equal(error.message, 'keeperCount cannot exceed the draft roster size (15)');
  assertNoSettingsWrite(db);
});

test('IR slots arriving in the same patch leave the draft roster size where it was', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 10, eligiblePositions: ['QB'] }],
      bench_slots: 9, ir_slots: 0, roster_limit: 19,
    }),
  });
  // The derived roster_limit rises to 21 with the two new IR slots, but the
  // draft roster size (starters 10 + bench 9) does not move.
  const error = await refusal(db, { irSlots: 2, keeperCount: 20 });
  assert.equal(error.statusCode, 400);
  assert.equal(error.message, 'keeperCount cannot exceed the draft roster size (19)');
  assertNoSettingsWrite(db);
});

test('a draft order override past the last drafted round is refused', async () => {
  const db = fakeDb({ status: statusRow({ roster_limit: 20, ir_slots: 1 }), teams: [{ id: 11 }, { id: 12 }] });
  const error = await refusal(db, { draftOrderOverrides: { 20: [11, 12] } });
  assert.equal(error.statusCode, 400);
  assert.match(error.message, /must be 1-19/);
  assertNoSettingsWrite(db);
});

// --- AC4 (issue #118 / ADR 0005): a roster-shape save that would strand an
// existing pending keeper or order override past the corrected draft roster
// size is refused outright, naming the exact offending team(s)/round(s) --
// never silently clamped or deleted.

test('a roster-shape shrink is refused when an existing keeper sits past the corrected draft roster size (AC4)', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 3, ir_slots: 0, keepers_enabled: true, keeper_count: 5,
    }),
    // New shape: QB(1) + bench(1) = 2 rounds; this keeper sits in round 4.
    keeperRoundViolations: [{ team_id: 11, draft_round: 4 }],
  });
  const error = await refusal(db, { benchSlots: 1 });
  assert.equal(error.statusCode, 409);
  assert.match(error.message, /team 11 round 4/);
  assert.match(error.message, /corrected draft roster size of 2/);
  assertNoSettingsWrite(db);
});

test('a roster-shape shrink names every offending keeper, not just the first (AC4)', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 3, ir_slots: 0, keepers_enabled: true, keeper_count: 5,
    }),
    keeperRoundViolations: [
      { team_id: 12, draft_round: 5 },
      { team_id: 11, draft_round: 4 },
    ],
  });
  const error = await refusal(db, { benchSlots: 1 });
  assert.match(error.message, /team 12 round 5/);
  assert.match(error.message, /team 11 round 4/);
  assertNoSettingsWrite(db);
});

test('a roster-shape shrink that leaves keepers disabled is not policed against stale rounds (they are cleared instead)', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 3, ir_slots: 0, keepers_enabled: true, keeper_count: 5,
    }),
    assignmentCounts: [{ team_id: 11, count: 1 }],
    keeperRoundViolations: [{ team_id: 11, draft_round: 4 }],
  });
  // Disabling keepers in the same request clears assignments (existing
  // behavior), so the stale-round check must not fire on rows about to go away.
  assert.deepEqual(await run(db, { benchSlots: 1, keepersEnabled: false }), UPDATED_ROW);
  assert.ok(db.texts().some((t) => t.startsWith('DELETE FROM "keepers"')));
});

test('a roster-shape shrink with no offending keepers succeeds normally', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 3, ir_slots: 0, keepers_enabled: true, keeper_count: 2,
    }),
    keeperRoundViolations: [],
  });
  assert.deepEqual(await run(db, { benchSlots: 1 }), UPDATED_ROW);
});

// Regression (#118): a roster-shape edit with keepers disabled and no
// draft_order_overrides on file at all -- the common case, e.g. a plain
// bench-size edit -- must not issue the team-ids read either. That query
// is only for validateOrderOverrides, which is already a no-op on a null
// overrides object; skipping it when there's nothing to validate matters
// beyond efficiency: callers (and other tests) that narrowly mock the pool
// around a roster-shape PUT and don't expect this extra query would 500 on
// "Unexpected SQL" otherwise, exactly as leagueScheduleValidation.test.js's
// IDP-FLEX-with-a-space fixture did until this guard was added.
test('a roster-shape-only edit with no overrides on file skips the team-ids read entirely', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 3, ir_slots: 0, keepers_enabled: false, keeper_count: 0,
    }),
  });
  assert.deepEqual(await run(db, { benchSlots: 1 }), UPDATED_ROW);
  assert.equal(db.texts().some((t) => t.startsWith('SELECT "id" FROM "teams"')), false);
});

test('a roster-shape shrink is refused when an existing (unprovided) draftOrderOverrides round would fall out of range (AC4)', async () => {
  const db = fakeDb({
    status: statusRow({
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 3, ir_slots: 0, draft_order_overrides: { 4: [11, 12] },
    }),
  });
  const error = await refusal(db, { benchSlots: 1 });
  assert.equal(error.statusCode, 400);
  assert.match(error.message, /must be 1-2/);
  assertNoSettingsWrite(db);
});

test('draftOrderOverrides plus a custom-nomination auctionSettings read the teams once, not twice (#70)', async () => {
  const db = fakeDb({ teams: [{ id: 11 }, { id: 12 }] });
  await run(db, {
    draftOrderOverrides: { 1: [11, 12] },
    auctionSettings: {
      budget: 200, nominationSeconds: 30, bidSeconds: 15,
      nominationOrder: 'custom', nominationCustomOrder: [12, 11],
    },
  });
  const teamReads = db.texts().filter((t) => t.startsWith('SELECT "id" FROM "teams"'));
  assert.equal(teamReads.length, 1);
});

test('disabling dpEnabled while DP-only roster slots exist is refused, naming both fields (#70 item 3)', async () => {
  const db = fakeDb({
    status: statusRow({
      dp_enabled: true,
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }, { key: 'IDP FLEX', count: 2, eligiblePositions: ['DL', 'LB', 'DB'] }],
    }),
  });
  const error = await refusal(db, { dpEnabled: false });
  assert.equal(error.statusCode, 400);
  assert.equal(error.message, 'rosterSlots include defensive-player-only slots but dpEnabled is off; enable dpEnabled or remove those slots (one request may change both)');
  assertNoSettingsWrite(db);
});

test('adding DP-only slots while dpEnabled is off is refused the same way (#70 item 3, the mirror direction)', async () => {
  const db = fakeDb({ status: statusRow({ dp_enabled: false }) });
  const error = await refusal(db, {
    rosterSlots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }, { key: 'DL', count: 1, eligiblePositions: ['DL'] }],
  });
  assert.equal(error.statusCode, 400);
  assert.match(error.message, /enable dpEnabled or remove those slots/);
  assertNoSettingsWrite(db);
});

test('the consistent combinations pass: disable with no DP slots, enable with DP slots, both changed in one request (#70 item 3)', async () => {
  const offNoSlots = fakeDb({ status: statusRow({ dp_enabled: true }) });
  assert.deepEqual(await run(offNoSlots, { dpEnabled: false }), UPDATED_ROW);

  const onWithSlots = fakeDb({ status: statusRow({ dp_enabled: false }) });
  assert.deepEqual(await run(onWithSlots, {
    dpEnabled: true,
    rosterSlots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }, { key: 'DL', count: 1, eligiblePositions: ['DL'] }],
  }), UPDATED_ROW);

  const swapBoth = fakeDb({
    status: statusRow({
      dp_enabled: true,
      roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }, { key: 'DL', count: 1, eligiblePositions: ['DL'] }],
    }),
  });
  assert.deepEqual(await run(swapBoth, {
    dpEnabled: false,
    rosterSlots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
  }), UPDATED_ROW);
});

test('a mixed-eligibility slot (offense + IDP) does not require dpEnabled; only DP-ONLY slots do (#70 item 3)', async () => {
  const db = fakeDb({
    status: statusRow({
      dp_enabled: true,
      roster_slots: [{ key: 'SUPERFLEX', count: 1, eligiblePositions: ['QB', 'LB'] }],
    }),
  });
  assert.deepEqual(await run(db, { dpEnabled: false }), UPDATED_ROW);
});

test('an unrelated edit on a legacy inconsistent league (dp off, DP slots stored) is NOT policed (#70 item 3)', async () => {
  const db = fakeDb({
    status: statusRow({
      dp_enabled: false,
      roster_slots: [{ key: 'DL', count: 1, eligiblePositions: ['DL'] }],
    }),
  });
  assert.deepEqual(await run(db, { waiverType: 'faab' }), UPDATED_ROW);
});

test('the reminder/autostart reset is change-gated: the SQL resets only when the stored date IS DISTINCT FROM the new one (#70 item 6)', async () => {
  const db = fakeDb();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  await run(db, { draftDate: future });
  const update = db.calls.find((c) => isSettingsUpdate(c.text)).text;
  assert.match(update, /"draft_reminder_stage" = CASE WHEN \(\$22 AND "draft_date" IS DISTINCT FROM \$23::timestamptz\) OR \$27::text = \x27auction\x27 THEN 0 ELSE "draft_reminder_stage" END/);
  assert.match(update, /"draft_autostart_failed" = CASE WHEN \(\$22 AND "draft_date" IS DISTINCT FROM \$23::timestamptz\) OR \$27::text = \x27auction\x27 THEN false ELSE "draft_autostart_failed" END/);
});

test('the auction conversion race: zero rows + a re-read saying auction is the distinct 409, ahead of the frozen message', async () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const db = fakeDb({ updateRows: [], recheckRows: [{ draft_type: 'auction' }] });
  const error = await refusal(db, { draftDate: future });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, 'this league was converted to a salary-cap auction; auction drafts cannot be scheduled');
  assert.deepEqual(db.firstWord(), ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'UPDATE', 'SELECT', 'ROLLBACK']);
  assert.match(db.calls[5].text, /AND "draft_type" <> 'auction'/);
});

test('narrativeVoice (ADR 0069) writes tri-state: sent sets or clears the Voice, absent leaves it, and a league past the draft still accepts it', async () => {
  const set = fakeDb({ status: statusRow({ draft_status: 'completed' }) });
  assert.deepEqual(await run(set, { narrativeVoice: 'polk_high_legend' }), UPDATED_ROW);
  const update = set.calls.find((c) => isSettingsUpdate(c.text));
  assert.match(update.text, /"narrative_voice" = CASE WHEN \$40::boolean THEN \$41::text ELSE "narrative_voice" END/);
  assert.deepEqual(update.params.slice(39), [true, 'polk_high_legend']);
  assert.doesNotMatch(update.text, /draft_status. = .pending./, 'no draft-freeze guard rides a Voice-only edit');

  const clear = fakeDb();
  await run(clear, { narrativeVoice: null });
  assert.deepEqual(clear.calls.find((c) => isSettingsUpdate(c.text)).params.slice(39), [true, null]);

  const absent = fakeDb();
  await run(absent, { name: 'Ballers' });
  assert.deepEqual(absent.calls.find((c) => isSettingsUpdate(c.text)).params.slice(39), [false, null]);
});

test("narrativeVoice is refused for a pick'em-only league like every fantasy-only setting", async () => {
  const db = fakeDb({ status: statusRow({ pickem_only: true }) });
  const error = await refusal(db, { narrativeVoice: 'polk_high_legend' });
  assert.equal(error.statusCode, 409);
  assert.equal(error.message, "these settings do not apply to a pick'em league: narrativeVoice");
  assertNoSettingsWrite(db);
});

/* #2743: regular-season weeks plus playoff rounds must end by NFL week 18 */
test('17 regular-season weeks with 8 playoff Teams is a 400: the 3 rounds would run to week 20, nothing written', async () => {
  const db = fakeDb();
  const error = await refusal(db, { regularSeasonWeeks: 17, playoffTeams: 8 });
  assert.equal(error.statusCode, 400);
  assert.match(error.message, /must end by NFL week 18/);
  assertNoSettingsWrite(db);
});

test('15 regular-season weeks with 8 playoff Teams is accepted: the last round lands on week 18', async () => {
  assert.deepEqual(await run(fakeDb(), { regularSeasonWeeks: 15, playoffTeams: 8 }), UPDATED_ROW);
});

test('a save that changes only the week count is checked against the stored playoff Teams', async () => {
  const db = fakeDb({ status: statusRow({ playoff_teams: 8 }) });
  const error = await refusal(db, { regularSeasonWeeks: 16 });
  assert.equal(error.statusCode, 400);
  assertNoSettingsWrite(db);
});

test('a save that changes only the playoff Teams is checked against the stored week count', async () => {
  const db = fakeDb({ status: statusRow({ regular_season_weeks: 16 }) });
  const error = await refusal(db, { playoffTeams: 8 });
  assert.equal(error.statusCode, 400);
  assertNoSettingsWrite(db);
});

/* #2743: a FAAB budget change reaches every Team until the draft completes */
const teamsUpdates = (db) => db.calls.filter((c) => c.text.startsWith('UPDATE "teams"'));

for (const draftStatus of ['pending', 'active']) {
  test(`a FAAB budget change while the draft is ${draftStatus} writes the budget to every Team, on the save transaction`, async () => {
    const db = fakeDb({ status: statusRow({ draft_status: draftStatus, faab_budget: 100 }) });
    await run(db, { faabBudget: 150 });
    assert.deepEqual(teamsUpdates(db).map((c) => [c.via, c.params]), [['client', [LEAGUE_ID, 150]]]);
  });
}

test('a FAAB budget change after the draft completes leaves every Team alone', async () => {
  const db = fakeDb({ status: statusRow({ draft_status: 'complete', faab_budget: 100 }) });
  await run(db, { faabBudget: 150 });
  assert.deepEqual(teamsUpdates(db), []);
});

test('re-sending the stored FAAB budget resets no Team', async () => {
  const db = fakeDb({ status: statusRow({ draft_status: 'pending', faab_budget: 100 }) });
  await run(db, { faabBudget: 100 });
  assert.deepEqual(teamsUpdates(db), []);
});
