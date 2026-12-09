const test = require('node:test');
const assert = require('node:assert/strict');
const { teamIndexForPick, addFreeAgent, undoDrop, dropPlayer } = require('../services/draft.service');
const lineupService = require('../services/lineup.service');
const { availabilityFor, STATE } = require('../services/availability.service');

// The Availability module's on-waivers question for one player (the waiver gate's).
const onWaivers = async (client, { league, playerId }) =>
  (await availabilityFor(client, { league, teamId: 1, players: [{ id: playerId }] })).get(playerId).state === STATE.WAIVERS;
const { placeOnWaivers } = require('../services/waiver.service');
const { createFakePool, select, insert, update, remove } = require('./helpers/fakePool');
const { PickemOnlyLeagueError } = require('../services/leagueType');
const { installRecordingBroadcast } = require('./helpers/recordingBroadcast');

/**
 * draft.service after #782: the Pick commit and its room fan-out moved to
 * pick.service (landPick, tested in pick.service.test.js). What stays here is the
 * snake-index helper, the POST-draft free-agent add (addFreeAgent, which is NOT a
 * Pick - CONTEXT.md), and the drop-undo path.
 */

test('teamIndexForPick: 4 teams, round 1 (picks 0-3)', () => {
  assert.equal(teamIndexForPick(0, 4), 0);
  assert.equal(teamIndexForPick(1, 4), 1);
  assert.equal(teamIndexForPick(2, 4), 2);
  assert.equal(teamIndexForPick(3, 4), 3);
});

test('teamIndexForPick: 4 teams, round 2 reversed (picks 4-7)', () => {
  assert.equal(teamIndexForPick(4, 4), 3);
  assert.equal(teamIndexForPick(5, 4), 2);
  assert.equal(teamIndexForPick(6, 4), 1);
  assert.equal(teamIndexForPick(7, 4), 0);
});

test('teamIndexForPick: 4 teams, round 3 (pick 8)', () => {
  assert.equal(teamIndexForPick(8, 4), 0);
});

test('teamIndexForPick: 2 teams snake draft', () => {
  assert.equal(teamIndexForPick(0, 2), 0);
  assert.equal(teamIndexForPick(1, 2), 1);
  assert.equal(teamIndexForPick(2, 2), 1);
  assert.equal(teamIndexForPick(3, 2), 0);
});

test('teamIndexForPick: 1 team always returns 0', () => {
  assert.equal(teamIndexForPick(0, 1), 0);
  assert.equal(teamIndexForPick(1, 1), 0);
  assert.equal(teamIndexForPick(2, 1), 0);
  assert.equal(teamIndexForPick(100, 1), 0);
});

test('teamIndexForPick: 6 teams, full example', () => {
  // Round 0 (even): 0,1,2,3,4,5 → 0,1,2,3,4,5
  assert.equal(teamIndexForPick(0, 6), 0);
  assert.equal(teamIndexForPick(1, 6), 1);
  assert.equal(teamIndexForPick(2, 6), 2);
  assert.equal(teamIndexForPick(3, 6), 3);
  assert.equal(teamIndexForPick(4, 6), 4);
  assert.equal(teamIndexForPick(5, 6), 5);
  // Round 1 (odd): 6,7,8,9,10,11 → 5,4,3,2,1,0
  assert.equal(teamIndexForPick(6, 6), 5);
  assert.equal(teamIndexForPick(7, 6), 4);
  assert.equal(teamIndexForPick(8, 6), 3);
  assert.equal(teamIndexForPick(9, 6), 2);
  assert.equal(teamIndexForPick(10, 6), 1);
  assert.equal(teamIndexForPick(11, 6), 0);
  // Round 2 (even): 12,13,14,15,16,17 → 0,1,2,3,4,5
  assert.equal(teamIndexForPick(12, 6), 0);
  assert.equal(teamIndexForPick(13, 6), 1);
  assert.equal(teamIndexForPick(14, 6), 2);
  assert.equal(teamIndexForPick(15, 6), 3);
  assert.equal(teamIndexForPick(16, 6), 4);
  assert.equal(teamIndexForPick(17, 6), 5);
});

test('teamIndexForPick: 3 teams snake draft', () => {
  // Round 0: 0,1,2 → 0,1,2
  assert.equal(teamIndexForPick(0, 3), 0);
  assert.equal(teamIndexForPick(1, 3), 1);
  assert.equal(teamIndexForPick(2, 3), 2);
  // Round 1: 3,4,5 → 2,1,0
  assert.equal(teamIndexForPick(3, 3), 2);
  assert.equal(teamIndexForPick(4, 3), 1);
  assert.equal(teamIndexForPick(5, 3), 0);
  // Round 2: 6,7,8 → 0,1,2
  assert.equal(teamIndexForPick(6, 3), 0);
  assert.equal(teamIndexForPick(7, 3), 1);
  assert.equal(teamIndexForPick(8, 3), 2);
});

test('teamIndexForPick: 12 teams snake draft', () => {
  assert.equal(teamIndexForPick(0, 12), 0);
  assert.equal(teamIndexForPick(11, 12), 11);
  assert.equal(teamIndexForPick(12, 12), 11);
  assert.equal(teamIndexForPick(23, 12), 0);
  assert.equal(teamIndexForPick(24, 12), 0);
});

// --- addFreeAgent: the post-draft free-agent add (#782 ruling 2) -------------
// Not a Pick: it refuses unless the draft is complete, shares the Pick path's
// roster-capacity / position-cap / on-waivers checks, and fans out rosterChanged
// only. The capacity formula itself is tested at irPolicy.service.test.js.

const freeAgencyLeague = {
  id: 1,
  transactions_locked: false,
  draft_status: 'complete',
  draft_type: 'snake',
  draft_rotation: 'snake',
  draft_order_overrides: null,
  pickem_only: false,
  roster_limit: 3,
  ir_slots: 1,
  draft_rounds: 2,
  position_caps: {},
  waivers_clear_at: null,
  current_season: 2026,
  current_week: 3,
};

function freeAgencyPool({ rostered, stashed, stashQueries, onWaivers = false }) {
  return createFakePool([
    [select('leagues'), () => ({ rows: [freeAgencyLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [freeAgencyLeague] })],
    [select('teams'), () => ({ rows: [
      { id: 11, name: 'Team Eleven', owner_id: 7, draft_position: 1, autodraft: false, locked: false },
    ] })],
    [select('players'), () => ({ rows: [{ id: 500, name: 'Pick Me', position: 'RB', nfl_team: 'KC' }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: rostered }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "lineup_entries"/, (text, params) => {
      if (stashQueries) stashQueries.push(params);
      return { rows: [{ n: stashed }] };
    }],
    // The Availability module's reads for the one player the gate asks about.
    [/^SELECT "team_id", "player_id" FROM "team_players"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, (text, [, [pid]]) => ({
      rows: onWaivers ? [{ player_id: pid, available_at: new Date(Date.now() + 3600e3), claim: false }] : [],
    })],
    // The roster gate's kicked-off check (#1376): nobody has kicked off in
    // this world, so it never adds a refusal beyond the on-waivers one above.
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
  ]);
}

/** Mock the bench step and record each call with whether the roster write preceded it. */
function recordBenching(t, fake) {
  const benched = [];
  t.mock.method(lineupService, 'benchAcquiredPlayer', async (client, args) => {
    benched.push({ ...args, afterRosterWrite: fake.matching(/^INSERT INTO "team_players"/).length > 0 });
  });
  return benched;
}

test('addFreeAgent: an active draft is a 409 - a Pick is not a free-agent add (#782 ruling 2)', async (t) => {
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [{ ...freeAgencyLeague, draft_status: 'active' }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ ...freeAgencyLeague, draft_status: 'active' }] })],
  ]).install(t);
  const recorder = installRecordingBroadcast(t);

  await assert.rejects(
    addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, message: 'the draft is not complete' }
  );
  assert.deepEqual(recorder.calls, [], 'a refusal emits nothing');
  fake.assertClean();
});

test('addFreeAgent: a complete league with the player on waivers gets the existing waivers 409', async (t) => {
  const fake = freeAgencyPool({ rostered: 0, stashed: 0, onWaivers: true }).install(t);
  const recorder = installRecordingBroadcast(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});

  await assert.rejects(
    addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, message: 'player is on waivers; submit a waiver claim instead' }
  );
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not rostered');
  assert.deepEqual(recorder.calls, [], 'a refusal emits nothing');
  fake.assertClean();
});

test('addFreeAgent: a complete league with a free player reaches no room (rosterChanged retired)', async (t) => {
  const fake = freeAgencyPool({ rostered: 0, stashed: 0 }).install(t);
  const recorder = installRecordingBroadcast(t);
  recordBenching(t, fake);

  const outcome = await addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 });

  assert.equal(outcome.player.id, 500);
  assert.equal(outcome.teamId, 11);
  assert.deepEqual(recorder.calls.map((c) => c.method), [], 'no room fan-out, and no pickLanded');
  fake.assertClean();
});

test('addFreeAgent: a full team with no stash is rejected at the draft roster size', async (t) => {
  // roster_limit 3, ir_slots 1: draft roster size 2, and an empty stash grants
  // nothing beyond it.
  const fake = freeAgencyPool({ rostered: 2, stashed: 0 }).install(t);
  const recorder = installRecordingBroadcast(t);

  await assert.rejects(
    addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, message: 'roster capacity of 2 reached' }
  );
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not rostered');
  assert.equal(fake.matching(insert('transactions')).length, 0, 'no transaction was logged');
  assert.deepEqual(recorder.calls, [], 'a refusal emits nothing');
  fake.assertClean();
});

test('addFreeAgent: an eligible IR stash grants the extra spot', async (t) => {
  const stashQueries = [];
  const fake = freeAgencyPool({ rostered: 2, stashed: 1, stashQueries }).install(t);
  installRecordingBroadcast(t);
  const benched = recordBenching(t, fake);

  const result = await addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 });

  assert.equal(result.player.id, 500);
  assert.equal(fake.matching(/^INSERT INTO "team_players"/).length, 1);
  // A free-agent add earns no restored credit and lands on the bench (user story
  // 13): it passes no restored ids, so the capacity query carries no fourth
  // parameter and no interrupted-stash record is read at all.
  assert.equal(stashQueries[0].length, 3);
  assert.equal(fake.matching(/FROM "waiver_players"/).length, 1, 'only the on-waivers check');
  assert.deepEqual(benched, [{ league: freeAgencyLeague, teamId: 11, playerId: 500, afterRosterWrite: true }]);
  fake.assertClean();
});

// --- addFreeAgent: the #944 freeze gate --------------------------------------

test('addFreeAgent: a frozen league is refused before any roster write (#944)', async (t) => {
  // (a) freeze column present and true: the wired path refuses. Seeding this
  // into the free-agent-add fixture is exactly the red-tell criterion 3 names.
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [{ ...freeAgencyLeague, transactions_locked: true }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ ...freeAgencyLeague, transactions_locked: true }] })],
    [select('teams'), () => ({ rows: [
      { id: 11, name: 'Team Eleven', owner_id: 7, draft_position: 1, autodraft: false, locked: false },
    ] })],
    [select('players'), () => ({ rows: [{ id: 500, name: 'Pick Me', position: 'RB', nfl_team: 'KC' }] })],
  ]).install(t);
  const recorder = installRecordingBroadcast(t);

  await assert.rejects(
    addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, code: 'TRANSACTIONS_LOCKED', message: 'transactions are locked by the commissioner' }
  );
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not rostered');
  assert.deepEqual(recorder.calls, [], 'a refusal emits nothing');
  fake.assertClean();
});

test('addFreeAgent: a league row that cannot answer the freeze fails closed (#944 rule 2)', async (t) => {
  // (b) delete the freeze column: the fake matcher is blind to the select list,
  // so this is the row an existing handler hands the gate. A gate that read the
  // column from a caller-supplied object would see undefined -> falsy -> pass;
  // this one refuses, with a DISTINCT fail-closed error (500, not the 409 freeze).
  const { transactions_locked, ...leagueWithoutFreeze } = freeAgencyLeague;
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [leagueWithoutFreeze] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [leagueWithoutFreeze] })],
    [select('teams'), () => ({ rows: [
      { id: 11, name: 'Team Eleven', owner_id: 7, draft_position: 1, autodraft: false, locked: false },
    ] })],
    [select('players'), () => ({ rows: [{ id: 500, name: 'Pick Me', position: 'RB', nfl_team: 'KC' }] })],
  ]).install(t);
  const recorder = installRecordingBroadcast(t);

  await assert.rejects(
    addFreeAgent({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 500, code: 'ROSTER_GATE_INDETERMINATE' }
  );
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not rostered');
  assert.deepEqual(recorder.calls, [], 'a refusal emits nothing');
  fake.assertClean();
});

// --- dropPlayer: the #962 freeze gate and the demoted Team-first lock --------
//
// The drop was the ONE roster write that locked the Team row FOR UPDATE and
// then read the League unlocked. requireMember's lock is demoted to a plain
// read and the gate takes both rows, League then Team, matching
// forceTransaction (the League write's lock, then the teams row FOR
// UPDATE) - so a drop and a forced transaction on the same league and team can
// no longer form an AB/BA pair. The concurrency half of that claim is
// rosterDropLockOrder.pg.test.js; what these prove is the refusal and the
// statement order.

const dropLeagueRow = {
  id: 1,
  waiver_period_hours: 24,
  current_season: 2026,
  current_week: 4,
};

/**
 * A drop world. The gate's League and Team reads get their own handlers with
 * their own rows: the gate reads its OWN League row with an explicit column
 * list, and a shape matcher blind to the select list would hand it a row that
 * cannot answer the freeze.
 */
function dropWorld({ frozen = false, teamLocked = false, leagueRow, draftStatus = 'complete' } = {}) {
  const gateLeague = leagueRow === undefined
    ? { id: 1, transactions_locked: frozen }
    : leagueRow;
  return createFakePool([
    [/^SELECT "id", "transactions_locked",.* FROM "leagues" WHERE "id" = \$1$/,
      () => ({ rows: [gateLeague] })],
    [/^SELECT "id", "locked" FROM "teams" WHERE "id" = \$1 FOR UPDATE/,
      () => ({ rows: [{ id: 11, locked: teamLocked }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 11, owner_id: 7, locked: teamLocked }] })],
    [/^(?:SELECT \* FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*)/, () => ({ rows: [{ ...dropLeagueRow, draft_status: draftStatus }] })],
    [remove('team_players'), () => ({ rows: [{ id: 99 }], rowCount: 1 })],
    [/^SELECT "slot", "ir_attested" FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^SELECT 1 FROM "matchups"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "players"/, () => ({ rows: [{ nfl_team: 'MIN' }] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT .* FROM "lineup_entries"/, () => ({ rows: [] })],
    [remove('lineup_entries'), () => ({ rows: [], rowCount: 1 })],
    [insert('waiver_players'), () => ({ rows: [] })],
    [insert('transactions'), () => ({ rows: [] })],
  ]);
}

test('dropPlayer: a frozen league is refused before the roster row is deleted (#962)', async (t) => {
  const fake = dropWorld({ frozen: true }).install(t);

  await assert.rejects(
    dropPlayer({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, code: 'TRANSACTIONS_LOCKED', message: 'transactions are locked by the commissioner' }
  );
  assert.equal(fake.matching(remove('team_players')).length, 0, 'the roster row survived');
  assert.equal(fake.matching(insert('waiver_players')).length, 0, 'no waiver hold was written');
  fake.assertClean();
});

test('dropPlayer: a locked team is refused, preserving the refusal this path used to raise itself', async (t) => {
  const fake = dropWorld({ teamLocked: true }).install(t);

  await assert.rejects(
    dropPlayer({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, code: 'TEAM_LOCKED', message: 'your team is locked by the commissioner' }
  );
  assert.equal(fake.matching(remove('team_players')).length, 0, 'the roster row survived');
  fake.assertClean();
});

test('dropPlayer: a league row that cannot answer the freeze fails closed, it does not drop', async (t) => {
  // The same fail-closed rule the acquire paths get (#944 rule 2), now on the
  // release side: a row without the column is refused 500, never read as
  // "not frozen".
  const fake = dropWorld({ leagueRow: { id: 1 } }).install(t);

  await assert.rejects(
    dropPlayer({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 500, code: 'ROSTER_GATE_INDETERMINATE' }
  );
  assert.equal(fake.matching(remove('team_players')).length, 0, 'the roster row survived');
  fake.assertClean();
});

test('dropPlayer: an unfrozen league still drops, and locks League before Team (#962)', async (t) => {
  const fake = dropWorld().install(t);

  const result = await dropPlayer({ leagueId: 1, userId: 7, playerId: 500 });
  assert.deepEqual(result, { leagueId: 1, teamId: 11, playerId: 500 });

  // The membership read takes NO row lock any more: it is a plain SELECT, and
  // the only Team lock on the path is the gate's, which comes after the
  // League lock. Restoring requireMember's forUpdate turns this red.
  const teamsForUpdate = fake.calls.filter((c) => /^SELECT \* FROM "teams".*FOR UPDATE/.test(c.text));
  assert.equal(teamsForUpdate.length, 0, 'the membership read is no longer FOR UPDATE');

  const leagueLockAt = fake.calls.findIndex((c) => /UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*/.test(c.text));
  const teamLockAt = fake.calls.findIndex((c) => /FROM "teams".*FOR UPDATE/.test(c.text));
  assert.ok(leagueLockAt >= 0 && teamLockAt >= 0, 'both rows are locked');
  assert.ok(leagueLockAt < teamLockAt, 'League is locked before Team, the one order on every path');
  fake.assertClean();
});

// --- the draft gate (#2748): a drop and an undo are Roster moves, so they wait for the draft ---

for (const draftStatus of ['pending', 'active']) {
  test(`dropPlayer: refused while the draft is ${draftStatus}, the roster row survives (#2748)`, async (t) => {
    const fake = dropWorld({ draftStatus }).install(t);

    await assert.rejects(
      dropPlayer({ leagueId: 1, userId: 7, playerId: 500 }),
      { statusCode: 409, message: 'the draft is not complete' }
    );
    assert.equal(fake.matching(remove('team_players')).length, 0, 'the roster row survived');
    assert.equal(fake.matching(insert('waiver_players')).length, 0, 'no waiver hold was written');
    fake.assertClean();
  });

  test(`undoDrop: refused while the draft is ${draftStatus}, the hold is never read (#2748)`, async (t) => {
    const fake = createFakePool([
      [select('leagues'), () => ({ rows: [{ ...undoLeague, draft_status: draftStatus }] })],
      [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ ...undoLeague, draft_status: draftStatus }] })],
      [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
    ]).install(t);

    await assert.rejects(
      undoDrop({ leagueId: 1, userId: 7, playerId: 500 }),
      { statusCode: 409, message: 'the draft is not complete' }
    );
    assert.equal(fake.matching(/^SELECT 1 FROM "waiver_players"/).length, 0, 'the hold was not read');
    assert.equal(fake.matching(remove('waiver_players')).length, 0, 'the hold was not deleted');
    assert.equal(fake.matching(insert('team_players')).length, 0, 'nobody was rostered');
    fake.assertClean();
  });
}

test('dropPlayer: a pick-em-only league is refused by its own answer, not the draft gate (#2748)', async (t) => {
  // A pick-em league never completes a draft, so the draft message would be a refusal no draft can fix.
  const fake = createFakePool([
    [/^(?:SELECT \* FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*)/, () => ({
      rows: [{ ...dropLeagueRow, pickem_only: true, draft_status: 'pending' }],
    })],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
  ]).install(t);

  await assert.rejects(
    dropPlayer({ leagueId: 1, userId: 7, playerId: 500 }),
    (error) => error instanceof PickemOnlyLeagueError
  );
  assert.equal(fake.matching(remove('team_players')).length, 0, 'the roster row survived');
  fake.assertClean();
});

test('undoDrop: a pick-em-only league is refused by its own answer, the hold is never read (#2748)', async (t) => {
  const pickemLeague = { ...undoLeague, pickem_only: true, draft_status: 'pending' };
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [pickemLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [pickemLeague] })],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
  ]).install(t);

  await assert.rejects(
    undoDrop({ leagueId: 1, userId: 7, playerId: 500 }),
    (error) => error instanceof PickemOnlyLeagueError
  );
  assert.equal(fake.matching(/^SELECT 1 FROM "waiver_players"/).length, 0, 'the hold was not read');
  fake.assertClean();
});

// --- undoDrop ----------------------------------------------------------------

test('undoDrop: a frozen league is refused before the hold is read or deleted (#944)', async (t) => {
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [{ ...undoLeague, transactions_locked: true }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ ...undoLeague, transactions_locked: true }] })],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
  ]).install(t);

  await assert.rejects(
    undoDrop({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, code: 'TRANSACTIONS_LOCKED', message: 'transactions are locked by the commissioner' }
  );
  assert.equal(fake.matching(remove('waiver_players')).length, 0, 'the waiver hold survived');
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not re-rostered');
  fake.assertClean();
});

test('undoDrop: a locked team is refused, the lock this path used to skip (#944)', async (t) => {
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [undoLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [undoLeague] })],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: true }] })],
  ]).install(t);

  await assert.rejects(
    undoDrop({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, code: 'TEAM_LOCKED', message: 'your team is locked by the commissioner' }
  );
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not re-rostered');
  fake.assertClean();
});


test('undoDrop: past the two-minute window it refuses and leaves pending claims untouched (#2546)', async (t) => {
  // An expired hold reads exactly like no hold: the window is part of the hold
  // read itself, so the undo stops before it withdraws anything. This is the
  // test that goes red if that predicate leaves the statement.
  let holdParams;
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [undoLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [undoLeague] })],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
    [select('waiver_players'), (text, params) => { holdParams = params; return { rows: [] }; }],
  ]).install(t);

  await assert.rejects(
    undoDrop({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, message: 'too late to undo; submit a waiver claim instead' }
  );
  const hold = fake.matching(select('waiver_players'))[0];
  assert.match(hold.text, /"created_at" > now\(\) - make_interval\(secs => \$4\)/,
    'the window is measured from the hold\'s first write');
  assert.deepEqual(holdParams, [1, 500, 11, 120], 'two minutes travels with the hold read');
  assert.equal(fake.matching(update('waiver_claims')).length, 0, 'no pending claim was withdrawn');
  assert.equal(fake.matching(remove('waiver_players')).length, 0, 'the hold survived');
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not re-rostered');
  fake.assertClean();
});

test('undoDrop: a re-drop restarts the window from its own write; a kickoff re-upsert keeps it (#2546, #3260)', async (t) => {
  // The window reads created_at. A drop's write rewrites it (#3260); the kickoff tick's
  // re-upsert keeps it (keepExistingDrop), so it cannot reopen an expired window.
  const fake = createFakePool([
    [insert('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  const client = await fake.connect();
  await placeOnWaivers(client, {
    leagueId: 1,
    playerId: 500,
    waiverPeriodHours: 24,
    availableAt: new Date('2026-10-29T18:00:00Z'),
    droppedByTeamId: 11,
  });
  client.release();

  const conflict = fake.calls[0].text.slice(fake.calls[0].text.indexOf('ON CONFLICT'));
  assert.match(conflict, /DO UPDATE SET "available_at" = GREATEST/);
  assert.match(conflict, /CASE WHEN \$8::boolean THEN "waiver_players"\."created_at"/);
  assert.equal(fake.calls[0].params[7], false, 'a drop rewrites the clock');
  // The first write is the write instant, not the transaction's start (#2546
  // review f1): a drop that waited on the league lock must not arrive expired.
  assert.match(fake.calls[0].text, /"interrupted_ir_attested", "created_at"\)/);
  assert.match(fake.calls[0].text, /clock_timestamp\(\)/);
  fake.assertClean();
});

test('undoDrop: consults roster capacity, not the static roster limit', async (t) => {
  const fake = createFakePool([
    [select('leagues'), (text) => {
      // The League write reads the whole row under its lock (ir_slots among them).
      // A League read carries ir_slots: the League write's lock returns the whole row
      // (RETURNING *), and the gate's own read names ir_slots in its column list.
      assert.match(text, /RETURNING \*$|"ir_slots"/);
      return { rows: [{ id: 1, transactions_locked: false, draft_status: 'complete', roster_limit: 3, ir_slots: 1, position_caps: {} }] };
    }],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
    [select('waiver_players'), () => ({ rows: [{ 1: 1 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 2 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "lineup_entries"/, () => ({ rows: [{ n: 0 }] })],
  ]).install(t);

  await assert.rejects(
    undoDrop({ leagueId: 1, userId: 7, playerId: 500 }),
    { statusCode: 409, message: 'roster capacity of 2 reached' }
  );
  assert.equal(fake.matching(remove('waiver_players')).length, 0, 'the waiver row survived');
  assert.equal(fake.matching(insert('team_players')).length, 0, 'the player was not re-rostered');
  fake.assertClean();
});

const undoLeague = {
  id: 1, transactions_locked: false, draft_status: 'complete', roster_limit: 3, ir_slots: 1, position_caps: {},
  current_season: 2026, current_week: 4,
};

/**
 * An undo world. `stashed` answers the capacity count for the players still on
 * the roster; `interrupted` is the record the drop left on the waiver hold, which
 * is what an undo replays now that the stale lineup row it used to read is deleted
 * by the drop (#197).
 */
function undoWorld({ rostered = 2, stashed, interrupted = null, onStashQuery, extra = [] }) {
  return createFakePool([
    ...extra,
    [select('leagues'), () => ({ rows: [undoLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [undoLeague] })],
    [select('teams'), () => ({ rows: [{ id: 11, owner_id: 7, locked: false }] })],
    [/^SELECT 1 FROM "waiver_players"/, () => ({ rows: [{ 1: 1 }] })],
    [/^SELECT "waiver_players"\."interrupted_slot"/, () => ({
      rows: interrupted ? [interrupted] : [],
    })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: rostered }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "lineup_entries"/, (text, params) => {
      if (onStashQuery) onStashQuery(params);
      return { rows: [{ n: stashed }] };
    }],
    [select('players'), () => ({ rows: [{ id: 500, name: 'Stash Returner', position: 'RB' }] })],
    [/^DELETE FROM "waiver_players"/, () => ({ rows: [] })],
    [update('waiver_claims'), () => ({ rows: [] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
  ]);
}

/** Mock the stash restore and record each call, like recordBenching. */
function recordRestoring(t) {
  const restored = [];
  t.mock.method(lineupService, 'restoreInterruptedStash', async (client, args) => {
    restored.push(args);
  });
  return restored;
}

test('undoDrop: the stash his drop interrupted still grants its spot on the way back in', async (t) => {
  let stashParams;
  const fake = undoWorld({
    stashed: 0,
    interrupted: { interrupted_slot: 'IR', interrupted_ir_attested: false, injury_status: 'O' },
    onStashQuery: (params) => { stashParams = params; },
  }).install(t);
  const benched = recordBenching(t, fake);
  const restored = recordRestoring(t);

  const result = await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.equal(result.player.id, 500);
  assert.equal(stashParams.length, 3);
  assert.deepEqual(benched, []);
  assert.deepEqual(restored, [{
    league: undoLeague, teamId: 11, playerId: 500, slot: 'IR', irAttested: false,
  }]);
  fake.assertClean();
});

test('undoDrop: the interrupted-stash record is read twice, deliberately', async (t) => {
  const fake = undoWorld({
    stashed: 0,
    interrupted: { interrupted_slot: 'IR', interrupted_ir_attested: false, injury_status: 'O' },
  }).install(t);
  recordBenching(t, fake);
  recordRestoring(t);

  await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.equal(fake.matching(/^SELECT "waiver_players"\."interrupted_slot"/).length, 2);
  fake.assertClean();
});

test('undoDrop: an attested stash comes back attested', async (t) => {
  const fake = undoWorld({
    stashed: 0,
    interrupted: { interrupted_slot: 'IR', interrupted_ir_attested: true, injury_status: 'Q' },
  }).install(t);
  const benched = recordBenching(t, fake);
  const restored = recordRestoring(t);

  await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.deepEqual(benched, []);
  assert.deepEqual(restored[0].irAttested, true);
  fake.assertClean();
});

test('undoDrop: a designation that cleared while he was on waivers benches him', async (t) => {
  const fake = undoWorld({
    rostered: 1,
    stashed: 0,
    interrupted: { interrupted_slot: 'IR', interrupted_ir_attested: false, injury_status: 'Q' },
  }).install(t);
  const benched = recordBenching(t, fake);
  const restored = recordRestoring(t);

  const result = await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.equal(result.player.id, 500);
  assert.deepEqual(restored, []);
  assert.deepEqual(benched, [{ league: undoLeague, teamId: 11, playerId: 500, afterRosterWrite: true }]);
  fake.assertClean();
});

test('undoDrop: a player who had no current-week row when he was dropped benches', async (t) => {
  const fake = undoWorld({ rostered: 1, stashed: 0, interrupted: null }).install(t);
  const benched = recordBenching(t, fake);
  const restored = recordRestoring(t);

  await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.deepEqual(restored, []);
  assert.deepEqual(benched, [{ league: undoLeague, teamId: 11, playerId: 500, afterRosterWrite: true }]);
  fake.assertClean();
});

test('undoDrop: withdraws every pending claim on the player in this league, notifies each claimer once, and clears the waiver gate (#2296)', async (t) => {
  // A stateful claims table: the UPDATE flips matching rows and RETURNs their
  // owners, and the Availability module's holds read sees whatever is still pending.
  const claims = [
    { id: 1, league_id: 1, player_id: 500, owner_id: 21, status: 'pending' },
    { id: 2, league_id: 1, player_id: 500, owner_id: 22, status: 'pending' },
    { id: 3, league_id: 1, player_id: 600, owner_id: 23, status: 'pending' },
    { id: 4, league_id: 2, player_id: 500, owner_id: 24, status: 'pending' },
  ];
  const pendingOn = (leagueId, playerIds) => claims.filter(
    (c) => c.league_id === leagueId && playerIds.includes(c.player_id) && c.status === 'pending'
  );
  const fake = undoWorld({
    rostered: 1,
    stashed: 0,
    extra: [
      // Takes the scalar the cancel sent before #3342 and the identity-set array after it.
      [/^UPDATE "waiver_claims" SET "status" = 'cancelled'/, (text, [leagueId, playerIds]) => {
        const hit = pendingOn(leagueId, [].concat(playerIds));
        hit.forEach((c) => { c.status = 'cancelled'; });
        return { rows: hit.map((c) => ({ id: c.id, player_id: c.player_id, owner_id: c.owner_id })) };
      }],
      [/^SELECT "team_id", "player_id" FROM "team_players"/, () => ({ rows: [] })],
      [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, (text, [leagueId, [playerId]]) => ({
        rows: pendingOn(leagueId, [playerId]).slice(0, 1).map(() => ({ player_id: playerId, available_at: null, claim: true })),
      })],
      [insert('notifications'), () => ({ rows: [] })],
    ],
  }).install(t);
  recordBenching(t, fake);
  recordRestoring(t);

  assert.equal(await onWaivers(fake, { league: { id: 1 }, playerId: 500 }), true, 'a pending claim holds the player before the undo');

  await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.deepEqual(claims.map((c) => c.status), ['cancelled', 'cancelled', 'pending', 'pending']);
  const notes = fake.matching(insert('notifications'));
  assert.deepEqual(notes.map((n) => n.params.slice(0, 3)), [[21, 1, 'waiver_result'], [22, 1, 'waiver_result']]);
  assert.match(notes[0].params[3], /no longer available.*drop was undone/);
  assert.deepEqual(JSON.parse(notes[0].params[4]), { claimId: 1, playerId: 500 });
  assert.equal(await onWaivers(fake, { league: { id: 1 }, playerId: 500 }), false, 'the waiver gate is clear once the undo commits');
  fake.assertClean();
});

test('undoDrop: a pending claim on a twin of the player is withdrawn too, and each claimant is told his own player id (#3342)', async (t) => {
  // Player 501 is 500's twin: the identity read answers both ids for either one.
  const claims = [
    { id: 1, league_id: 1, player_id: 500, owner_id: 21, status: 'pending' },
    { id: 2, league_id: 1, player_id: 501, owner_id: 22, status: 'pending' },
    { id: 3, league_id: 1, player_id: 600, owner_id: 23, status: 'pending' },
    { id: 4, league_id: 2, player_id: 501, owner_id: 24, status: 'pending' },
  ];
  const fake = undoWorld({
    rostered: 1,
    stashed: 0,
    extra: [
      [/^WITH "target" AS \(/, () => ({ rows: [{ id: 500 }, { id: 501 }] })],
      [update('waiver_claims'), (text, [leagueId, playerIds]) => {
        const hit = claims.filter((c) => c.league_id === leagueId && [].concat(playerIds).includes(c.player_id) && c.status === 'pending');
        hit.forEach((c) => { c.status = 'cancelled'; });
        return { rows: hit.map((c) => ({ id: c.id, player_id: c.player_id, owner_id: c.owner_id })) };
      }],
      [insert('notifications'), () => ({ rows: [] })],
    ],
  }).install(t);
  recordBenching(t, fake);
  recordRestoring(t);

  await undoDrop({ leagueId: 1, userId: 7, playerId: 500 });

  assert.deepEqual(claims.map((c) => c.status), ['cancelled', 'cancelled', 'pending', 'pending']);
  const [cancel] = fake.matching(update('waiver_claims'));
  assert.deepEqual(cancel.params, [1, [500, 501]], 'scoped to this league and the identity set');
  assert.match(cancel.text, /"waiver_claims"\."player_id" = ANY\(\$2\)/);
  assert.match(cancel.text, /RETURNING "waiver_claims"\."id", "waiver_claims"\."player_id", "teams"\."owner_id"/);
  const notes = fake.matching(insert('notifications'));
  assert.deepEqual(notes.map((n) => [n.params[0], JSON.parse(n.params[4])]), [
    [21, { claimId: 1, playerId: 500 }],
    [22, { claimId: 2, playerId: 501 }],
  ]);
  fake.assertClean();
});
