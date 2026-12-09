const test = require('node:test');
const assert = require('node:assert/strict');
// processWaivers and the drop path refresh league availability through the one
// Draft room adapter (#745), which throws with no transport; register a
// recording broadcast per test.
const { registerRecordingBroadcast } = require('./helpers/recordingBroadcast');
const recordingBroadcast = registerRecordingBroadcast();
const {
  claimFailureReason, claimTarget, orderClaims, processWaivers, submitClaim,
  placeOnWaivers, placeOnWaiversForPlayers, holdKickedOffPlayers, editClaim,
} = require('../services/waiver.service');
const { createFakePool, select, insert, update, remove } = require('./helpers/fakePool');
const lineupService = require('../services/lineup.service');
const pool = require('../modules/pool');
const { availabilityFor, STATE } = require('../services/availability.service');

const claim = (id, teamId, bid = 0, createdAt = '2026-07-11T00:00:00Z') => ({
  id,
  team_id: teamId,
  bid,
  created_at: createdAt,
});

test('orderClaims priority mode: lower waiver_priority number claims first', () => {
  const priorities = new Map([[10, 3], [20, 1], [30, 2]]);
  const ordered = orderClaims([claim(1, 10), claim(2, 20), claim(3, 30)], priorities, 'priority');
  assert.deepEqual(ordered.map((c) => c.team_id), [20, 30, 10]);
});

test('orderClaims priority mode: ties broken by earliest claim', () => {
  const priorities = new Map([[10, 1], [20, 1]]);
  const ordered = orderClaims(
    [claim(2, 20, 0, '2026-07-11T01:00:00Z'), claim(1, 10, 0, '2026-07-11T00:00:00Z')],
    priorities,
    'priority'
  );
  assert.deepEqual(ordered.map((c) => c.id), [1, 2]);
});

test('orderClaims faab mode: highest bid wins', () => {
  const priorities = new Map([[10, 1], [20, 2], [30, 3]]);
  const ordered = orderClaims(
    [claim(1, 10, 5), claim(2, 20, 25), claim(3, 30, 10)],
    priorities,
    'faab'
  );
  assert.deepEqual(ordered.map((c) => c.bid), [25, 10, 5]);
});

test('orderClaims faab mode: bid ties fall back to waiver priority', () => {
  const priorities = new Map([[10, 2], [20, 1]]);
  const ordered = orderClaims([claim(1, 10, 15), claim(2, 20, 15)], priorities, 'faab');
  assert.deepEqual(ordered.map((c) => c.team_id), [20, 10]);
});

test('orderClaims faab mode: zero bids still resolve by priority', () => {
  const priorities = new Map([[10, 3], [20, 1]]);
  const ordered = orderClaims([claim(1, 10, 0), claim(2, 20, 0)], priorities, 'faab');
  assert.deepEqual(ordered.map((c) => c.team_id), [20, 10]);
});

test('orderClaims: teams missing a priority sort last', () => {
  const priorities = new Map([[10, 1]]);
  const ordered = orderClaims([claim(1, 99), claim(2, 10)], priorities, 'priority');
  assert.deepEqual(ordered.map((c) => c.team_id), [10, 99]);
});

test('orderClaims does not mutate its input', () => {
  const priorities = new Map([[10, 2], [20, 1]]);
  const input = [claim(1, 10), claim(2, 20)];
  orderClaims(input, priorities, 'priority');
  assert.deepEqual(input.map((c) => c.id), [1, 2]);
});

test('submitClaim refuses a player who is already a free agent', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{ id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false, waivers_clear_at: null, draft_status: 'complete' }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [select('waiver_players'), () => ({ rows: [] })],
  ]).install(t);

  await assert.rejects(
    () => submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 }),
    { message: 'player is not on waivers' }
  );
  assert.equal(fake.matching(insert('waiver_claims')).length, 0);
  fake.assertClean();
});

// --- the draft gate (#2748): a claim is a Roster move, so it waits for the draft ---

for (const draftStatus of ['pending', 'active']) {
  test(`submitClaim refuses while the draft is ${draftStatus}, nothing is written (#2748)`, async (t) => {
    const fake = createFakePool([
      [/^SELECT \* FROM "leagues"/, () => ({
        rows: [{ id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false, waivers_clear_at: null, draft_status: draftStatus }],
      })],
      [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
    ]).install(t);

    await assert.rejects(
      () => submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 }),
      { statusCode: 409, message: 'the draft is not complete' }
    );
    assert.equal(fake.matching(insert('waiver_claims')).length, 0);
    fake.assertClean();
  });
}

test('claimTarget admits an unrostered player during the blanket waiver window', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{ id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false, waivers_clear_at: '2099-07-12T15:00:00.000Z' }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
    [/^SELECT "id", "name", "position", "nfl_team" FROM "players"/, () => ({
      rows: [{ id: 500, name: 'Blanket Waiver Player', position: 'WR', nfl_team: 'DAL' }],
    })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players"/, () => ({ rows: [] })],
    [select('waiver_players'), () => ({ rows: [] })],
  ]).install(t);

  const player = await claimTarget({ leagueId: 1, userId: 8, playerId: 500 });

  assert.deepEqual(player, { id: 500, name: 'Blanket Waiver Player', position: 'WR', nfl_team: 'DAL' });
  fake.assertClean();
});

// --- two ids for one Player (#3255): the claim check asks about the identity set ---
// Players 1 and 2 are one identity set. The reads answer only for the ids they are
// sent (params[1]), as the database does; `rostered` is [{ team_id, player_id }].
const twinWorld = (t, { playerId = 2, waiverIds = [], rostered = [], sets = { 1: [1, 2], 2: [1, 2] }, clearAt = new Date(Date.now() + 3600e3), blanketAt = null }) => createFakePool([
  [/^SELECT \* FROM "leagues"/, () => ({
    rows: [{
      id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false,
      waivers_clear_at: blanketAt, roster_limit: 16, ir_slots: 0, draft_status: 'complete',
      current_season: 2026, current_week: 2, waiver_period_hours: 24,
    }],
  })],
  [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
  [/^WITH "target" AS \(/, (text, [id]) => ({ rows: (sets[id] || [id]).map((i) => ({ id: i })) })],
  [select('players'), () => ({ rows: [{ id: playerId, name: 'Twin Player', position: 'WR', nfl_team: 'DAL' }] })],
  [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, (text, [, who]) => ({
    rows: rostered.filter((row) => [].concat(who).includes(row.player_id)),
  })],
  [select('waiver_players'), (text, [, ids]) => ({
    rows: waiverIds
      .filter((pid) => ids.includes(pid))
      .map((pid) => ({ player_id: pid, available_at: clearAt, claim: false })),
  })],
  [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => ({ rows: [{ n: 0 }] })],
  [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 0 }] })],
  [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
  [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/, () => ({ rows: [] })],
  [/^SELECT COALESCE/, () => ({ rows: [{ next: 1 }] })],
  [select('waiver_claims'), () => ({ rows: [] })],
  [insert('waiver_claims'), () => ({ rows: [{ id: 1, status: 'pending' }] })],
  [insert('waiver_players'), () => ({ rows: [] })],
]).install(t);

test('claimTarget admits a Player whose twin holds the waiver row, and reads both ids (#3255)', async (t) => {
  const fake = twinWorld(t, { playerId: 2, waiverIds: [1] });
  const player = await claimTarget({ leagueId: 1, userId: 8, playerId: 2 });
  assert.equal(player.id, 2);
  const [hold] = fake.matching(select('waiver_players'));
  assert.deepEqual([...hold.params[1]].sort(), [1, 2]);
  fake.assertClean();
});

test('submitClaim takes a claim on a twin of the waiver row, with the twin id on the claim (#3255)', async (t) => {
  const fake = twinWorld(t, { playerId: 2, waiverIds: [1] });
  const claim = await submitClaim({ leagueId: 1, userId: 8, playerId: 2, dropPlayerId: null, bid: 0 });
  assert.equal(claim.status, 'pending');
  const [insertCall] = fake.matching(insert('waiver_claims'));
  assert.equal(insertCall.params[2], 2);
  fake.assertClean();
});

test('submitClaim on a twin of a waiver row writes the claimed id its own row at the twin clear time (#3255)', async (t) => {
  const clearAt = new Date(Date.now() + 3600e3);
  const fake = twinWorld(t, { playerId: 2, waiverIds: [1], clearAt });
  await submitClaim({ leagueId: 1, userId: 8, playerId: 2, dropPlayerId: null, bid: 0 });
  const rows = fake.matching(insert('waiver_players'));
  assert.equal(rows.length, 1, 'the claimed id has its own waiver row, so the claim is not due at once');
  assert.deepEqual(rows[0].params[1], [2]);
  assert.equal(new Date(rows[0].params[2]).getTime(), clearAt.getTime());
  // A claim writes a hold, not a drop: the row keeps any dropping Team and undo clock it already has (#3260).
  assert.equal(rows[0].params[7], true, 'the claim keeps the existing hold\'s dropping team and clock');
  const [claimInsert] = fake.matching(insert('waiver_claims'));
  assert.equal(claimInsert.params[2], 2, 'the claim names the twin id it was made on');
  fake.assertClean();
});

// Control (6), both halves (#3255): the row write follows the waiver-row hold alone.
test('submitClaim in the blanket window alone writes no waiver row (control 6a, #3255)', async (t) => {
  const fake = twinWorld(t, { playerId: 2, waiverIds: [], blanketAt: new Date(Date.now() + 86400e3) });
  const claim = await submitClaim({ leagueId: 1, userId: 8, playerId: 2, dropPlayerId: null, bid: 0 });
  assert.equal(claim.status, 'pending');
  assert.equal(fake.matching(insert('waiver_players')).length, 0);
  fake.assertClean();
});

test('submitClaim on an ordinary own-row claim writes one row for that id at the row clear time (control 6b, #3255)', async (t) => {
  const clearAt = new Date(Date.now() + 3600e3);
  const fake = twinWorld(t, { playerId: 2, waiverIds: [2], sets: { 2: [2] }, clearAt });
  await submitClaim({ leagueId: 1, userId: 8, playerId: 2, dropPlayerId: null, bid: 0 });
  const rows = fake.matching(insert('waiver_players'));
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].params[1], [2]);
  assert.equal(new Date(rows[0].params[2]).getTime(), clearAt.getTime());
  fake.assertClean();
});

test('claimTarget refuses a Player when neither twin holds a waiver row (control, #3255)', async (t) => {
  const fake = twinWorld(t, { playerId: 2, waiverIds: [] });
  await assert.rejects(
    () => claimTarget({ leagueId: 1, userId: 8, playerId: 2 }),
    { statusCode: 409, message: 'player is not on waivers' }
  );
  fake.assertClean();
});

test('claimTarget refuses a Player whose identity set is only himself, though another Player holds the row (control, #3255)', async (t) => {
  const fake = twinWorld(t, { playerId: 3, waiverIds: [1], sets: {} });
  await assert.rejects(
    () => claimTarget({ leagueId: 1, userId: 8, playerId: 3 }),
    { statusCode: 409, message: 'player is not on waivers' }
  );
  fake.assertClean();
});

test('submitClaim refuses a claim on a waiver row whose twin is rostered in another Team (#3255)', async (t) => {
  const fake = twinWorld(t, { playerId: 2, waiverIds: [2], rostered: [{ team_id: 99, player_id: 1 }] });
  await assert.rejects(
    () => submitClaim({ leagueId: 1, userId: 8, playerId: 2, dropPlayerId: null, bid: 0 }),
    { statusCode: 409, message: 'player is not on waivers' }
  );
  assert.equal(fake.matching(insert('waiver_claims')).length, 0);
  fake.assertClean();
});

test('claimTarget refuses a frozen league (entry gate)', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{ id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: true, waivers_clear_at: null }],
    })],
  ]).install(t);

  await assert.rejects(
    () => claimTarget({ leagueId: 1, userId: 8, playerId: 500 }),
    { statusCode: 409, message: 'transactions are locked by the commissioner' }
  );
  fake.assertClean();
});

// The entry gate (claimTarget, above) and the write-time gate (processWaivers,
// #944 above) must agree on the SAME frozen league row: a claim submitted
// before a freeze cannot be told "you may try" at the door and then refused
// only once it is too late to matter, and the reverse (told "no" at the door
// but the write-time gate somehow admits it) is the drift #966 exists to rule
// out. Both read the freeze through rosterGate.service's isLeagueFrozen, so
// this is a seam test on that agreement, not a coincidence of two hand-rolled
// checks that happen to match today.
test('claimTarget and processWaivers agree on the same frozen league row (#966)', async (t) => {
  const frozenLeague = {
    id: 1, pickem_only: false, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24,
    transactions_locked: true, waivers_clear_at: null,
  };

  const entryFake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [frozenLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [frozenLeague] })],
  ]).install(t);
  let entryRejection;
  try {
    await claimTarget({ leagueId: 1, userId: 8, playerId: 500 });
    assert.fail('claimTarget should have refused a frozen league');
  } catch (err) {
    entryRejection = err;
  }
  entryFake.assertClean();

  const writeFake = createFakePool([
    [select('leagues'), () => ({ rows: [frozenLeague] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [frozenLeague] })],
    [select('waiver_claims'), () => ({ rows: [
      { id: 9, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0, status: 'pending', created_at: '2026-07-11T00:00:00Z' },
    ] })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1, locked: false }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
  ]).install(t);
  let writeRejection;
  try {
    await processWaivers({ leagueId: 1 });
    assert.fail('processWaivers should have refused a frozen league');
  } catch (err) {
    writeRejection = err;
  }
  writeFake.assertClean();

  assert.equal(entryRejection.statusCode, writeRejection.statusCode);
  assert.equal(entryRejection.message, writeRejection.message);
  assert.equal(entryRejection.statusCode, 409);
  assert.equal(entryRejection.message, 'transactions are locked by the commissioner');
});

// --- roster capacity at the claim site (#97) --------------------------------
// Thin: proves the site consults the IR policy module's roster capacity, not
// the static roster limit. The capacity formula itself is tested at the
// module seam (irPolicy.service.test.js).

const capacityLeague = { id: 1, waiver_type: 'priority', roster_limit: 16, ir_slots: 2 };

function claimWorld({ rostered, stashed, onStashQuery, twin = null }) {
  return createFakePool([
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT 1 FROM "team_players" WHERE "team_id"/, () => ({ rows: [{ 1: 1 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: rostered }] })],
    [select('lineup_entries'), (text, params) => {
      if (onStashQuery) onStashQuery(text, params);
      return { rows: [{ n: stashed }] };
    }],
    [/^WITH "roster_identity" AS \(/, () => ({ rows: twin ? [{ twin_id: twin }] : [] })],
  ]);
}

test('claimFailureReason: a twin of a Player already rostered in this League is no longer available', async () => {
  const fake = claimWorld({ rostered: 3, stashed: 0, twin: 900 });
  const client = await fake.connect();

  const reason = await claimFailureReason(client, {
    league: capacityLeague,
    team: { id: 31 },
    claim: { player_id: 500, drop_player_id: null, bid: 0 },
  });
  client.release();

  assert.equal(reason, 'player is no longer available');
  assert.deepEqual(fake.matching(/^WITH "roster_identity" AS \(/)[0].params, [1, 500]);
  fake.assertClean();
});

test('claimFailureReason: a full team with no stash is rejected at the draft roster size', async () => {
  let stashParams;
  const fake = claimWorld({ rostered: 14, stashed: 0, onStashQuery: (text, params) => { stashParams = params; } });
  const client = await fake.connect();

  const reason = await claimFailureReason(client, {
    league: capacityLeague,
    team: { id: 31 },
    claim: { player_id: 500, drop_player_id: null, bid: 0 },
  });
  client.release();

  assert.equal(reason, 'roster capacity of 14 reached');
  // The claimed player earns no restored credit: a won claim lands him on
  // the bench, so nothing about his history on this team grants anything to
  // the claim. No restored ids means no fourth parameter (#197).
  assert.equal(stashParams.length, 3);
  fake.assertClean();
});

test('claimFailureReason: an eligible IR stash grants the extra spot', async () => {
  const fake = claimWorld({ rostered: 14, stashed: 1 });
  const client = await fake.connect();

  const reason = await claimFailureReason(client, {
    league: capacityLeague,
    team: { id: 31 },
    claim: { player_id: 500, drop_player_id: null, bid: 0 },
  });
  client.release();

  assert.equal(reason, null);
  fake.assertClean();
});

test('claimFailureReason: dropping the stashed player takes his granted spot with him', async () => {
  let stashParams;
  const fake = claimWorld({ rostered: 15, stashed: 0, onStashQuery: (text, params) => { stashParams = params; } });
  const client = await fake.connect();

  const reason = await claimFailureReason(client, {
    league: capacityLeague,
    team: { id: 31 },
    claim: { player_id: 500, drop_player_id: 77, bid: 0 },
  });
  client.release();

  // The to-be-dropped player is excluded from the stash count, so his own
  // stash grants nothing toward the claim that removes him.
  assert.deepEqual(stashParams[2], [77]);
  assert.equal(reason, 'roster capacity of 14 reached');
  fake.assertClean();
});

test('claimFailureReason: a team over capacity (stash occupant recovered) is rejected until resolved', async () => {
  // 15 rostered because a stash once granted the spot; the occupant recovered,
  // so the stash count is 0 and the team sits over its capacity of 14.
  const fake = claimWorld({ rostered: 15, stashed: 0 });
  const client = await fake.connect();

  const reason = await claimFailureReason(client, {
    league: capacityLeague,
    team: { id: 31 },
    claim: { player_id: 500, drop_player_id: null, bid: 0 },
  });
  client.release();

  assert.equal(reason, 'roster capacity of 14 reached');
  fake.assertClean();
});

// --- position caps hold on waiver Claims (#2557) ----------------------------
// `atPosition` is how many players the team already rosters in the cap group;
// `positions` is what the players table answers for the claimed/dropped ids.

const capLeague = { id: 1, waiver_type: 'priority', roster_limit: 16, ir_slots: 2, position_caps: { RB: 2 } };

function capWorld({ positions, atPosition }) {
  return createFakePool([
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT 1 FROM "team_players" WHERE "team_id"/, () => ({ rows: [{ 1: 1 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => ({ rows: [{ n: atPosition }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('players'), () => ({ rows: positions })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
  ]);
}

async function capReason({ positions, atPosition, dropPlayerId = null, league = capLeague }) {
  const fake = capWorld({ positions, atPosition });
  const client = await fake.connect();
  const reason = await claimFailureReason(client, {
    league,
    team: { id: 31 },
    claim: { player_id: 500, drop_player_id: dropPlayerId, bid: 0 },
  });
  client.release();
  fake.assertClean();
  return reason;
}

test('claimFailureReason: a claim that would exceed a position cap names the cap', async () => {
  const reason = await capReason({ positions: [{ id: 500, position: 'RB' }], atPosition: 2 });
  assert.equal(reason, 'position cap reached: max 2 RB');
});

test('claimFailureReason: a claim under the cap passes', async () => {
  const reason = await capReason({ positions: [{ id: 500, position: 'RB' }], atPosition: 1 });
  assert.equal(reason, null);
});

test('claimFailureReason: at the cap, a drop at the same position nets zero and passes', async () => {
  const reason = await capReason({
    positions: [{ id: 500, position: 'RB' }, { id: 77, position: 'RB' }], atPosition: 2, dropPlayerId: 77,
  });
  assert.equal(reason, null);
});

test('claimFailureReason: at the cap, a drop at another position does not free the cap', async () => {
  const reason = await capReason({
    positions: [{ id: 500, position: 'RB' }, { id: 77, position: 'WR' }], atPosition: 2, dropPlayerId: 77,
  });
  assert.equal(reason, 'position cap reached: max 2 RB');
});

test('claimFailureReason: the IDP group key is the cap, not the literal position', async () => {
  const reason = await capReason({
    positions: [{ id: 500, position: 'CB' }], atPosition: 1, league: { ...capLeague, position_caps: { DB: 1 } },
  });
  assert.equal(reason, 'position cap reached: max 1 DB');
});

test('processWaivers: a Team over a cap keeps its players; a claim at that position fails, another position wins', async (t) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24, position_caps: { RB: 2 },
  };
  const claims = [
    { id: 1, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0, status: 'pending', claim_order: 1, created_at: '2026-07-11T00:00:00Z' },
    { id: 2, league_id: 1, team_id: 31, player_id: 501, drop_player_id: null, bid: 0, status: 'pending', claim_order: 2, created_at: '2026-07-11T00:01:00Z' },
  ];
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: claims })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1 }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    // Three RBs on a cap of 2: over the cap, and nothing is taken away.
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, (text, params) => ({ rows: [{ n: params[1].includes('RB') ? 3 : 0 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('players'), () => ({ rows: [{ id: 500, position: 'RB' }, { id: 501, position: 'WR' }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});

  const { results } = await processWaivers({ leagueId: 1 });

  assert.deepEqual(results, [
    { claimId: 1, playerId: 500, status: 'invalid', reason: 'position cap reached: max 2 RB' },
    { claimId: 2, playerId: 501, status: 'won', teamId: 31 },
  ]);
  assert.equal(fake.matching(/^DELETE FROM "team_players"/).length, 0);
});

// A Team already over its cap (two RBs, cap one) swaps one RB for another. The
// claim nets to zero, so claimFailureReason passes it; the award's add then runs
// after the drop, and must not re-check the cap against the already-netted roster.
test('processWaivers: an over-cap Team swaps within the cap group and wins', async (t) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24, position_caps: { RB: 1 },
  };
  const claims = [
    { id: 1, league_id: 1, team_id: 31, player_id: 500, drop_player_id: 600, bid: 0, status: 'pending', claim_order: 1, created_at: '2026-07-11T00:00:00Z' },
  ];
  let rbOnRoster = 2;
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: claims })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1 }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT 1 FROM "team_players" WHERE "team_id"/, () => ({ rows: [{ 1: 1 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => ({ rows: [{ n: rbOnRoster }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('players'), () => ({ rows: [{ id: 500, position: 'RB' }, { id: 600, position: 'RB' }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [remove('team_players'), (text, params) => {
      if (params[1] === 600) rbOnRoster -= 1;
      return { rows: [{ id: 1 }], rowCount: 1 };
    }],
    [insert('team_players'), () => { rbOnRoster += 1; return { rows: [], rowCount: 1 }; }],
    [/^INSERT INTO "waiver_players"/, () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});
  t.mock.method(lineupService, 'removeLineupEntries', async () => {});

  const { results } = await processWaivers({ leagueId: 1 });

  assert.deepEqual(results, [{ claimId: 1, playerId: 500, status: 'won', teamId: 31 }]);
  assert.equal(fake.matching(/^DELETE FROM "team_players"/).length, 1, 'the drop was written');
  fake.assertClean();
});

test('processWaivers: a claim that never fit its cap keeps the cap reason when a sibling win fills the roster', async (t) => {
  // Capacity is 14 (limit 16 less 2 IR). The team has 13: claim 2 (RB) fails
  // the cap from the start, then claim 1 (WR) fills the roster to 14.
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24, position_caps: { RB: 2 },
  };
  const claims = [
    { id: 1, league_id: 1, team_id: 31, player_id: 501, drop_player_id: null, bid: 0, status: 'pending', claim_order: 1, created_at: '2026-07-11T00:00:00Z' },
    { id: 2, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0, status: 'pending', claim_order: 2, created_at: '2026-07-11T00:01:00Z' },
  ];
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: claims })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1 }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, (text, params) => ({ rows: [{ n: params[1].includes('RB') ? 2 : 0 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 13 + fake.matching(/^INSERT INTO "team_players"/).length }] })],
    [select('players'), () => ({ rows: [{ id: 500, position: 'RB' }, { id: 501, position: 'WR' }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});

  const { results } = await processWaivers({ leagueId: 1 });

  assert.deepEqual(results, [
    { claimId: 1, playerId: 501, status: 'won', teamId: 31 },
    { claimId: 2, playerId: 500, status: 'invalid', reason: 'position cap reached: max 2 RB' },
  ]);
});

// --- a won claim lands the player on the bench (#94 user story 13) ----------
// Thin: proves the execution site benches the acquired player after the roster
// insert. The bench step itself is tested at the lineup seam.

test('processWaivers: the winning claim benches the acquired player', async (t) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24,
  };
  const fake = createFakePool([
    // Shape matcher (blind to the select list) so it answers both processWaivers'
    // own SELECT * and the roster gate's explicit-column read (#944).
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: [
      { id: 9, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0, status: 'pending', created_at: '2026-07-11T00:00:00Z' },
    ] })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1 }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  const benched = [];
  t.mock.method(lineupService, 'benchAcquiredPlayer', async (client, args) => {
    benched.push({ ...args, afterRosterWrite: fake.matching(/^INSERT INTO "team_players"/).length > 0 });
  });

  const result = await processWaivers({ leagueId: 1 });

  assert.deepEqual(result.results, [{ claimId: 9, playerId: 500, status: 'won', teamId: 31 }]);
  assert.deepEqual(benched, [{ league, teamId: 31, playerId: 500, afterRosterWrite: true }]);
  fake.assertClean();
});

test('processWaivers: a frozen league awards nothing; the claims stay pending (#944)', async (t) => {
  // A claim submitted before a freeze must not land during it (#940 story 4).
  // The gate reads the freeze off the League row and throws; the whole batch
  // rolls back, so no roster write lands AND no claim is finished - the claims
  // are simply left pending for a tick after the freeze lifts, never awarded or
  // permanently invalidated.
  const league = {
    id: 1, transactions_locked: true, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24,
  };
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [select('waiver_claims'), () => ({ rows: [
      { id: 9, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0, status: 'pending', created_at: '2026-07-11T00:00:00Z' },
    ] })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1, locked: false }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
  ]).install(t);

  await assert.rejects(
    processWaivers({ leagueId: 1 }),
    { statusCode: 409, code: 'TRANSACTIONS_LOCKED', message: 'transactions are locked by the commissioner' }
  );
  assert.equal(fake.matching(insert('team_players')).length, 0, 'no award landed');
  assert.equal(fake.matching(update('waiver_claims')).length, 0, 'no claim was finished');
  fake.assertClean();
});

test('processWaivers clears an expired empty waiver window and refreshes league availability', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [select('waiver_claims'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [], rowCount: 1 })],
    [update('leagues'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);
  const result = await processWaivers({ leagueId: 1 });

  assert.deepEqual(result, { processed: 0, results: [] });
  // Waivers change no Draft state, so the empty-window path reaches no room.
  assert.deepEqual(recordingBroadcast().calls, []);
  // The expired blanket window is spent inside the same transaction, guarded
  // so an open window survives a manual commissioner trigger. Without this the
  // league is "due" on every tick and the digest re-runs each time.
  const spent = fake.matching(/^UPDATE "leagues" SET "waivers_clear_at" = NULL WHERE "id" = \$1 AND "waivers_clear_at" <= now\(\)/);
  assert.equal(spent.length, 1, 'expired blanket window is NULLed once');
  assert.equal(spent[0].via, 'client');
  fake.assertClean();
});

test('processWaivers locks the due claims it reads, so a cancel cannot be overwritten (#2274)', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [select('waiver_claims'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [], rowCount: 1 })],
    [update('leagues'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);

  await processWaivers({ leagueId: 1 });

  const [due] = fake.matching(select('waiver_claims'));
  assert.match(due.text, /ORDER BY "waiver_claims"\."player_id", "waiver_claims"\."id" FOR UPDATE OF "waiver_claims"$/);
});

// --- the claim's own drop is NOT undoable (#222) ----------------------------
// The manager drop and the forced drop share `placeOnWaiversUndoable`, which
// records what the drop interrupted so an undo can replay it. This drop
// deliberately does not: no route offers an undo of a waiver-claim swap, so
// a hold advertising one would be a lie. That difference used to live only
// in a comment; this pins it, so routing this path through the shared helper
// fails here rather than passing silently.

test('processWaivers: the claim drop records no undo, unlike the two undoable drops', async (t) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24,
  };
  let holdParams;
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: [
      { id: 9, league_id: 1, team_id: 31, player_id: 500, drop_player_id: 77, bid: 0, status: 'pending', created_at: '2026-07-11T00:00:00Z' },
    ] })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1 }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT 1 FROM "team_players" WHERE "team_id"/, () => ({ rows: [{ 1: 1 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [remove('team_players'), () => ({ rows: [], rowCount: 1 })],
    [insert('waiver_players'), (text, params) => { holdParams = params; return { rows: [] }; }],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});
  const entryReads = [];
  t.mock.method(lineupService, 'currentWeekEntry', async (client, args) => {
    entryReads.push(args);
    return { slot: 'IR', ir_attested: true };
  });
  t.mock.method(lineupService, 'removeLineupEntries', async () => ({ removed: 1 }));

  await processWaivers({ leagueId: 1 });

  // The hold names no dropping team and carries no interrupted stash, so
  // undoDrop's `dropped_by_team_id` check finds nothing to undo. Asserted on
  // the three undo-carrying fields alone rather than the whole parameter
  // list, so this test does not also pin placeOnWaivers' unrelated defaults.
  const [, droppedPlayerIds, , , droppedByTeamId, interruptedSlot, interruptedIrAttested] = holdParams;
  assert.deepEqual(
    { droppedPlayerIds, droppedByTeamId, interruptedSlot, interruptedIrAttested },
    { droppedPlayerIds: [77], droppedByTeamId: null, interruptedSlot: null, interruptedIrAttested: false },
    'claim drop must write a bare hold: no dropper, no interrupted slot, not attested'
  );
  // And it never even asks what the row held - that read only exists to feed
  // a record this path does not write.
  assert.deepEqual(entryReads, []);
  // The main path's expired-hold delete takes its rows in the tick's order (#3260).
  const [expired] = fake.matching(remove('waiver_players'));
  assert.match(expired.text, /ORDER BY "player_id"/, 'the expired rows are taken in player_id order');
  assert.match(expired.text, /FOR UPDATE/, 'and locked as they are taken');
  fake.assertClean();
});

// The Roster lock (CONTEXT.md): a locked Team's higher due claim cannot beat an
// unlocked Team's lower one on the same player: the unlocked claim wins, and the
// locked claim stays pending.
test('processWaivers: a locked Team\'s higher bid does not beat another Team\'s lower bid, and the locked claim stays pending', async (t) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'faab', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24, position_caps: {},
  };
  const claims = [
    { id: 1, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 50, status: 'pending', claim_order: 1, created_at: '2026-07-11T00:00:00Z' },
    { id: 2, league_id: 1, team_id: 32, player_id: 500, drop_player_id: null, bid: 10, status: 'pending', claim_order: 1, created_at: '2026-07-11T00:01:00Z' },
  ];
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: claims })],
    [select('teams'), () => ({
      rows: [
        { id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1, faab_remaining: 100, locked: true },
        { id: 32, league_id: 1, owner_id: 9, user_id: 9, waiver_priority: 2, faab_remaining: 100, locked: false },
      ],
    })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('players'), () => ({ rows: [{ id: 500, position: 'RB' }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});

  const { results, processed } = await processWaivers({ leagueId: 1 });

  assert.deepEqual(results, [{ claimId: 2, playerId: 500, status: 'won', teamId: 32 }]);
  assert.deepEqual(fake.matching(/^UPDATE "waiver_claims"/).map((c) => c.params[4]), [2], 'only the unlocked claim is finished');
  assert.equal(processed, 1, 'the skipped locked claim is not counted as processed');
  fake.assertClean();
});

// The Roster lock (CONTEXT.md): a locked Team's due claim is skipped and left
// pending with its FAAB untouched, then resolves on the first run after the lock lifts.
test('processWaivers: a locked Team\'s due claim stays pending with its FAAB untouched, and resolves after the lock lifts', async (t) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: 'faab', roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24, position_caps: {},
  };
  const claims = [
    { id: 1, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 25, status: 'pending', claim_order: 1, created_at: '2026-07-11T00:00:00Z' },
  ];
  let locked = true;
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows: claims })],
    [select('teams'), () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1, faab_remaining: 100, locked }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('players'), () => ({ rows: [{ id: 500, position: 'RB' }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});

  const { results: skipped } = await processWaivers({ leagueId: 1 });
  assert.deepEqual(skipped, []);
  assert.equal(fake.matching(/^UPDATE "waiver_claims"/).length, 0, 'the claim is not finished');
  assert.equal(fake.matching(/SET "faab_remaining"/).length, 0, 'no FAAB is spent');
  assert.equal(fake.matching(/^INSERT INTO "team_players"/).length, 0, 'no player is awarded');

  const before = fake.calls.length;
  locked = false;
  const { results } = await processWaivers({ leagueId: 1 });
  assert.deepEqual(results, [{ claimId: 1, playerId: 500, status: 'won', teamId: 31 }]);
  const spent = fake.calls.slice(before).filter((c) => /SET "faab_remaining"/.test(c.text));
  assert.deepEqual(spent.map((c) => c.params), [[25, 31]], 'the bid is spent once the lock lifts');
  fake.assertClean();
});

// --- a freeze stops every terminal claim status, not just the award (#990) --
// The batch this covers has nothing awardable in it: every due claim fails
// `claimFailureReason` first, so before #990 the pre-existing award-site gate
// call was never reached and the claims committed as `invalid` - terminal, and
// unrevivable - inside the window the league was supposed to be standing still.
// Routing the local `finish` helper through the same gate makes the refusal
// cover every terminal transition.

const frozenAllInvalidClaims = [
  { id: 9, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0, status: 'pending', created_at: '2026-07-11T00:00:00Z' },
  { id: 10, league_id: 1, team_id: 32, player_id: 501, drop_player_id: null, bid: 0, status: 'pending', created_at: '2026-07-11T00:00:00Z' },
];
const frozenAllInvalidTeams = [
  { id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1, locked: false },
  { id: 32, league_id: 1, owner_id: 9, user_id: 9, waiver_priority: 2, locked: false },
];
const allInvalidLeague = (transactionsLocked) => ({
  id: 1, transactions_locked: transactionsLocked, waiver_type: 'priority', roster_limit: 16, ir_slots: 2,
  current_season: 2026, current_week: 6, waiver_period_hours: 24,
});

test('processWaivers: a frozen league finishes nothing invalid either (#990)', async (t) => {
  const fake = createFakePool([
    // Shape matcher (blind to the select list) so it answers both processWaivers'
    // own SELECT * and the gate's explicit-column read.
    [select('leagues'), () => ({ rows: [allInvalidLeague(true)] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [allInvalidLeague(true)] })],
    [select('waiver_claims'), () => ({ rows: frozenAllInvalidClaims })],
    [select('teams'), () => ({ rows: frozenAllInvalidTeams })],
    // Both claimed players are already rostered, so every claim fails
    // claimFailureReason on "player is no longer available" and the award-site
    // gate call is never reached: the only gate call in play is the new one.
    [/^SELECT 1 FROM "team_players" WHERE "league_id"/, () => ({ rows: [{ '?column?': 1 }] })],
    // Seeded so the pre-fix control and the red-tell resolve cleanly instead of
    // dying on an unmatched statement.
    [insert('notifications'), () => ({ rows: [] })], // an invalid claim now tells its manager
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [remove('waiver_players'), () => ({ rows: [], rowCount: 0 })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
  ]).install(t);

  await assert.rejects(
    processWaivers({ leagueId: 1 }),
    { statusCode: 409, code: 'TRANSACTIONS_LOCKED', message: 'transactions are locked by the commissioner' }
  );
  assert.equal(fake.matching(update('waiver_claims')).length, 0, 'no claim was finished invalid');
  fake.assertClean();
});

test('processWaivers: the freeze refusal is the gate\'s own read, not a second one (#990)', async (t) => {
  // Seeded exactly like the test above, then the `leagues` handlers branch on
  // the select list: processWaivers' own read still says frozen, while the
  // gate's explicit-column read gets a row with no `transactions_locked` key at
  // all. A waiver-service-local freeze read would answer 409/TRANSACTIONS_LOCKED
  // off the first row; only the gate's own read can reach the fail-closed 500.
  // The gate matcher is registered FIRST because handlers are tried in order,
  // and neither may be a select('leagues') shape matcher: that is blind to
  // select lists and would hand both reads the same row.
  const fake = createFakePool([
    [/^SELECT "id", "transactions_locked"/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [allInvalidLeague(true)] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [allInvalidLeague(true)] })],
    [select('waiver_claims'), () => ({ rows: frozenAllInvalidClaims })],
    [select('teams'), () => ({ rows: frozenAllInvalidTeams })],
    [/^SELECT 1 FROM "team_players" WHERE "league_id"/, () => ({ rows: [{ '?column?': 1 }] })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [remove('waiver_players'), () => ({ rows: [], rowCount: 0 })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
  ]).install(t);

  await assert.rejects(
    processWaivers({ leagueId: 1 }),
    { statusCode: 500, code: 'ROSTER_GATE_INDETERMINATE' }
  );
  assert.equal(fake.matching(update('waiver_claims')).length, 0, 'no claim was finished invalid');
  fake.assertClean();
});

test('processWaivers: an unfrozen league still finishes an unawardable batch invalid (#990 control)', async (t) => {
  // The control against over-refusing: same batch, freeze off, both claims
  // still finish `invalid` exactly as before. Deleting `transactions_locked`
  // from this league row turns it red with 500/ROSTER_GATE_INDETERMINATE,
  // which is the proof that the gate is genuinely reached on the all-invalid
  // path rather than skipped.
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [allInvalidLeague(false)] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [allInvalidLeague(false)] })],
    [select('waiver_claims'), () => ({ rows: frozenAllInvalidClaims })],
    [select('teams'), () => ({ rows: frozenAllInvalidTeams })],
    [/^SELECT 1 FROM "team_players" WHERE "league_id"/, () => ({ rows: [{ '?column?': 1 }] })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('notifications'), () => ({ rows: [] })], // an invalid claim now tells its manager
    [remove('waiver_players'), () => ({ rows: [], rowCount: 0 })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
  ]).install(t);

  const result = await processWaivers({ leagueId: 1 });

  assert.deepEqual(result.results.map((r) => r.status), ['invalid', 'invalid']);
  assert.equal(fake.matching(update('waiver_claims')).length, 2, 'both claims were finished');
  fake.assertClean();
});

// --- withTransaction routing (ADR 0033, #1066 Ruling 5) ---------------------
// The representative pair for this child: submitClaim is the thinnest of the
// nine sites now routed through withTransaction. Both cases hit the SAME early
// throw (league not found, 404) after ONE read and ZERO writes, so the only
// thing that differs between them is whether the ROLLBACK that follows
// succeeds. That is what proves the site routes through the wrapper rather than
// any of its own business logic; the wrapper's own tests carry the rest.
const submitClaimEarlyThrowHandlers = () => [
  [/^SELECT \* FROM "leagues"/, () => ({ rows: [] })],
  [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [] })],
];

test('submitClaim: a rejecting ROLLBACK destroys the connection and the original error survives (#1066 Ruling 5)', async (t) => {
  const world = createFakePool([
    ...submitClaimEarlyThrowHandlers(),
    [/^ROLLBACK$/, () => { throw new Error('rollback rejected'); }, 'client'],
  ]).install(t);

  // Red-tell: reverting submitClaim to its own bare `client.release()` (rather
  // than routing through withTransaction) makes this reject with "rollback
  // rejected" instead of the original 404, since the unhandled ROLLBACK
  // rejection would replace the WaiverError.
  const promise = submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 });
  await assert.rejects(promise, { statusCode: 404, message: 'league not found' });
  const error = await promise.catch((e) => e);
  assert.equal(error.rollbackError.message, 'rollback rejected',
    'the rollback failure is attached to the original error, not swallowed silently');

  // A rejecting ROLLBACK leaves the transaction open on the socket, so
  // withTransaction's finally releases the client WITH an Error: pg-pool
  // destroys the connection and Postgres frees the session's locks on
  // disconnect. Red-tell: making the release unconditional reddens this.
  world.assertClean();
  assert.ok(world.releaseArgs()[0] instanceof Error, 'a rejecting ROLLBACK destroys the connection');
});

test('submitClaim: a clean ROLLBACK returns the healthy connection to the pool (control)', async (t) => {
  const world = createFakePool(submitClaimEarlyThrowHandlers()).install(t);

  await assert.rejects(
    submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 }),
    { statusCode: 404, message: 'league not found' }
  );

  // Complementary control: the same early throw, but this time the ROLLBACK
  // succeeds cleanly (fakePool's default auto-answer), so the connection is
  // healthy and must be returned to the pool, not destroyed. Red-tell:
  // destroying on every error path (release with an Error unconditionally)
  // reddens this.
  assert.equal(world.releaseArgs()[0], undefined, 'a clean ROLLBACK keeps the healthy connection');
  world.assertClean();
});

// ---- kickoff waiver hold (#1375, ADR 0043) ---------------------------------

// A tiny stateful `waiver_players` table, shared by the tests below, that
// implements the exact rule `placeOnWaivers`' SQL encodes: on conflict the
// clear time moves to the greater of existing and new, and the dropping
// team / interrupted-stash columns are never part of the write. Written once
// here so every test below proves the same rule against a real call rather
// than restating it with a canned response.
function waiverPlayersTable(seed = []) {
  const rows = seed.map((r) => ({ ...r }));
  return {
    rows,
    insertHandler: (text, params) => {
      const [leagueId, playerIds, availableAt, waiverPeriodHours, droppedByTeamId, interruptedSlot, interruptedIrAttested] = params;
      const resolved = availableAt
        ? new Date(availableAt).toISOString()
        : new Date(Date.now() + Number(waiverPeriodHours) * 60 * 60 * 1000).toISOString();
      // One statement may carry many players (the tick's array form), so the
      // second parameter is an id list; a single-player call passes a one-item
      // list through the same text.
      for (const playerId of playerIds) {
        const existing = rows.find((r) => r.league_id === leagueId && r.player_id === playerId);
        if (existing) {
          if (new Date(resolved) > new Date(existing.available_at)) existing.available_at = resolved;
        } else {
          rows.push({
            league_id: leagueId, player_id: playerId, available_at: resolved,
            dropped_by_team_id: droppedByTeamId, interrupted_slot: interruptedSlot,
            interrupted_ir_attested: interruptedIrAttested,
          });
        }
      }
      return { rows: [] };
    },
    // The Availability module's holds read: the unexpired rows for (league, players), by the instant it is given.
    holdsHandler: (nowRef) => (text, params) => {
      const [leagueId, playerIds] = params;
      return {
        rows: rows
          .filter((r) => r.league_id === leagueId && playerIds.includes(r.player_id)
            && new Date(r.available_at) > nowRef.current)
          .map((r) => ({ player_id: r.player_id, available_at: r.available_at, claim: false })),
      };
    },
    // processWaivers' cleanup DELETE: every row past its clear, for a league.
    removeExpiredHandler: (nowRef) => (text, params) => {
      const [leagueId] = params;
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) {
        if (rows[i].league_id === leagueId && new Date(rows[i].available_at) <= nowRef.current) rows.splice(i, 1);
      }
      return { rows: [], rowCount: before - rows.length };
    },
  };
}

// The three queries `holdKickedOffPlayersForLeague` issues, wired to plain
// JS arrays rather than canned per-call responses, so a test can assert on
// the WEEK'S SCHEDULE producing the right write rather than on a query
// having been called. `league: null` simulates a drafting or pick'em-only
// league: `fantasySeasonLiveWhereSql` already filters both out of the
// leagues read itself, so an empty leagues result is the correct fake for
// either case.
function kickoffHoldPool({ league, nflGames = [], players = [], waiverTable }) {
  return createFakePool([
    [/^SELECT "id", "current_season", "current_week", "waiver_period_hours"\s+FROM "leagues"/,
      () => ({ rows: league ? [league] : [] })],
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2 AND "kickoff_at" <= \$3/,
      (text, params) => {
        const [season, week, now] = params;
        return { rows: nflGames
          .filter((g) => g.season === season && g.week === week && new Date(g.kickoff_at) <= new Date(now))
          .map((g) => ({ nfl_team: g.nfl_team })) };
      }],
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/,
      (text, params) => {
        const [season, week] = params;
        return { rows: nflGames
          .filter((g) => g.season === season && g.week === week)
          .map((g) => ({ nfl_team: g.nfl_team, kickoff_at: g.kickoff_at })) };
      }],
    // Mirrors the production WHERE clause's second NOT EXISTS (#1375 review
    // f2): a player already held at or past the instant this call is asking
    // about is excluded from the candidate list, exactly as the real SQL
    // excludes him, so a test that asserts on the call log (not just row
    // state) proves the skip and not merely the upsert's own idempotency.
    [/^SELECT "players"\."id", "players"\."nfl_team"/,
      (text, params) => {
        const [leagueId, minAvailableAt] = params;
        const alreadyHeld = new Set(
          waiverTable.rows
            .filter((r) => r.league_id === leagueId && new Date(r.available_at) >= new Date(minAvailableAt))
            .map((r) => r.player_id)
        );
        return { rows: players.filter((p) => !alreadyHeld.has(p.id)).map((p) => ({ id: p.id, nfl_team: p.nfl_team })) };
      }],
    [insert('waiver_players'), waiverTable.insertHandler],
  ]);
}

test('holdKickedOffPlayers: an unrostered player on a kicked-off team is held until the week clear (48h league)', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 48 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' }, // kicked off
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // the week's LAST kickoff
  ];
  const players = [{ id: 500, nfl_team: 'KC' }]; // unrostered, per kickoffHoldPool having no team_players row
  const table = waiverPlayersTable();
  kickoffHoldPool({ league, nflGames, players, waiverTable: table }).install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(held, 1);
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0].player_id, 500);
  assert.equal(table.rows[0].dropped_by_team_id, null, 'the hold names no dropping team');
  assert.equal(table.rows[0].available_at, '2026-09-17T23:15:00.000Z', "the week's last kickoff plus 48 hours");
});

test('holdKickedOffPlayers: every kicked-off candidate in a league goes in one INSERT (spec #2602)', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' },
  ];
  const players = [
    { id: 500, nfl_team: 'KC' },
    { id: 501, nfl_team: 'KC' },
    { id: 502, nfl_team: 'KC' },
  ];
  const table = waiverPlayersTable();
  const fake = kickoffHoldPool({ league, nflGames, players, waiverTable: table });
  fake.install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  const writes = fake.matching(insert('waiver_players'));
  assert.equal(held, 3);
  assert.equal(writes.length, 1, 'one statement per league, not one per player');
  assert.deepEqual(writes[0].params[1], [500, 501, 502], 'the one statement carries every candidate id');
  assert.deepEqual(table.rows.map((r) => r.player_id).sort(), [500, 501, 502]);
});

test('holdKickedOffPlayers: a candidate whose team has not kicked off is not in that INSERT', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // not yet
  ];
  const players = [
    { id: 500, nfl_team: 'KC' },
    { id: 501, nfl_team: 'DAL' },
  ];
  const table = waiverPlayersTable();
  const fake = kickoffHoldPool({ league, nflGames, players, waiverTable: table });
  fake.install(t);

  await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  const writes = fake.matching(insert('waiver_players'));
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].params[1], [500], 'only the kicked-off team\'s player');
});

test('holdKickedOffPlayers: a player whose team has not kicked off, or has no game this week, is left alone', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' }, // kicked off
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // not yet
  ];
  const players = [
    { id: 500, nfl_team: 'KC' }, // kicked off: held
    { id: 501, nfl_team: 'DAL' }, // not yet kicked off: a Free agent still
    { id: 502, nfl_team: 'MIA' }, // no schedule row this week (a bye): a Free agent
  ];
  const table = waiverPlayersTable();
  kickoffHoldPool({ league, nflGames, players, waiverTable: table }).install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(held, 1);
  assert.deepEqual(table.rows.map((r) => r.player_id), [500]);
});

test('holdKickedOffPlayers: a variant team code (the WSH/WAS class) still matches the player', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [{ season: 2026, week: 2, nfl_team: 'WSH', kickoff_at: '2026-09-14T17:00:00.000Z' }];
  const players = [{ id: 500, nfl_team: 'WAS' }]; // schedule row spells it WSH, the player row spells it WAS
  const table = waiverPlayersTable();
  kickoffHoldPool({ league, nflGames, players, waiverTable: table }).install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(held, 1);
  assert.equal(table.rows[0].player_id, 500);
});

test("holdKickedOffPlayers: a drafting league or a pick'em-only league writes nothing", async (t) => {
  // Both are excluded by `fantasySeasonLiveWhereSql` at the leagues read
  // itself (draft_status <> 'complete', or no fantasy side at all), so an
  // empty leagues result is the correct fake for either case: this function
  // never reaches its own team/player logic for a league that never comes
  // back from that read.
  const table = waiverPlayersTable();
  kickoffHoldPool({ league: null, waiverTable: table }).install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(held, 0);
  assert.equal(table.rows.length, 0);
});

test('holdKickedOffPlayers: a week with no schedule rows writes nothing', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const table = waiverPlayersTable();
  kickoffHoldPool({ league, nflGames: [], players: [{ id: 500, nfl_team: 'KC' }], waiverTable: table }).install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(held, 0);
  assert.equal(table.rows.length, 0);
});

test('holdKickedOffPlayers: a 0-hour league writes its row before the week clear and none at it (the last kickoff)', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 0 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // the last kickoff: the clear itself
  ];
  const players = [{ id: 500, nfl_team: 'KC' }];
  const table = waiverPlayersTable();
  const fake = kickoffHoldPool({ league, nflGames, players, waiverTable: table });
  fake.install(t);

  const before = await holdKickedOffPlayers({ now: new Date('2026-09-15T23:14:59.000Z') });
  const atClear = await holdKickedOffPlayers({ now: new Date('2026-09-15T23:15:00.000Z') });

  assert.equal(before, 1);
  assert.equal(table.rows[0].available_at, '2026-09-15T23:15:00.000Z');
  assert.equal(atClear, 0, 'no row once the clear has passed');
  assert.equal(fake.matching(insert('waiver_players')).length, 1, 'the clear tick issues no write');
});

test('holdKickedOffPlayers: writes no row after the week clear of a 24-hour league', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // clear: 2026-09-16T23:15:00Z
  ];
  const players = [{ id: 500, nfl_team: 'KC' }];
  const table = waiverPlayersTable();
  const fake = kickoffHoldPool({ league, nflGames, players, waiverTable: table });
  fake.install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-17T09:00:00.000Z') });

  assert.equal(held, 0);
  assert.equal(table.rows.length, 0);
  assert.equal(fake.matching(insert('waiver_players')).length, 0, 'no statement at all after the clear');
});

test('holdKickedOffPlayers: a second tick in the same week writes no new row and changes no clear time', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' },
  ];
  const players = [{ id: 500, nfl_team: 'KC' }];
  const table = waiverPlayersTable();
  const fake = kickoffHoldPool({ league, nflGames, players, waiverTable: table });
  fake.install(t);

  await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });
  const afterFirstTick = table.rows.map((r) => ({ ...r }));
  const insertsAfterFirstTick = fake.matching(insert('waiver_players')).length;
  await holdKickedOffPlayers({ now: new Date('2026-09-14T20:00:00.000Z') }); // a later tick, same week

  assert.equal(table.rows.length, 1, 'no new row');
  assert.deepEqual(table.rows, afterFirstTick, 'the clear time did not change');
  // #1375 review f2: the already-held candidate filter must keep the second
  // tick from calling placeOnWaivers at all for this player, not merely from
  // changing anything once it does - asserted on the call log, not row state.
  assert.equal(
    fake.matching(insert('waiver_players')).length,
    insertsAfterFirstTick,
    'a second tick in the same week issues zero additional writes for an already-held player'
  );
});

test('holdKickedOffPlayers: a row a drop wrote with a later clear is skipped outright, not merely unchanged by a no-op write', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // week clear: 2026-09-16T23:15:00Z
  ];
  const players = [{ id: 500, nfl_team: 'KC' }];
  // A drop before kickoff already holds him, with a clear LATER than the week
  // clear the tick would otherwise write - so the candidate filter (#1375
  // review f2) excludes him before any placeOnWaivers call, the same as the
  // "second tick" case above. `placeOnWaivers`'s own never-touched-on-
  // conflict rule (a real conflict, not a skip) is proven on real Postgres in
  // placeOnWaivers.pg.test.js, which this fake cannot demonstrate (its
  // insertHandler re-implements the rule rather than running the SQL).
  const table = waiverPlayersTable([{
    league_id: 1, player_id: 500, available_at: '2026-09-20T00:00:00.000Z',
    dropped_by_team_id: 7, interrupted_slot: 'BENCH', interrupted_ir_attested: false,
  }]);
  const fake = kickoffHoldPool({ league, nflGames, players, waiverTable: table });
  fake.install(t);

  const held = await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(held, 0, 'the already-held-past-clear candidate is filtered out, not upserted');
  assert.equal(fake.matching(insert('waiver_players')).length, 0, 'no write was attempted at all');
  assert.deepEqual(table.rows[0], {
    league_id: 1, player_id: 500, available_at: '2026-09-20T00:00:00.000Z',
    dropped_by_team_id: 7, interrupted_slot: 'BENCH', interrupted_ir_attested: false,
  }, 'the drop clear and its own record both survive the tick untouched');
});

test('holdKickedOffPlayers: keeps the week clear when it is later than a drop clear already on the row', async (t) => {
  const league = { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 24 };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // week clear: 2026-09-16T23:15:00Z
  ];
  const players = [{ id: 500, nfl_team: 'KC' }];
  // A drop after his own kickoff already holds him, with a clear EARLIER
  // than the week clear (every other game that week has not kicked off yet).
  const table = waiverPlayersTable([{
    league_id: 1, player_id: 500, available_at: '2026-09-14T20:00:00.000Z',
    dropped_by_team_id: 7, interrupted_slot: null, interrupted_ir_attested: false,
  }]);
  kickoffHoldPool({ league, nflGames, players, waiverTable: table }).install(t);

  await holdKickedOffPlayers({ now: new Date('2026-09-14T18:00:00.000Z') });

  assert.equal(table.rows[0].available_at, '2026-09-16T23:15:00.000Z', 'the later week clear wins');
  assert.equal(table.rows[0].dropped_by_team_id, 7, 'the dropping team is never touched by the tick');
});

test('placeOnWaiversForPlayers: a repeated player id is one write, as the per-player loop was', async (t) => {
  // One INSERT cannot name the same conflict target twice ("ON CONFLICT DO
  // UPDATE command cannot affect row a second time"), so the array form
  // collapses repeats rather than aborting (#2606 risk review).
  const table = waiverPlayersTable();
  const fake = createFakePool([[insert('waiver_players'), table.insertHandler]]).install(t);
  const client = await fake.connect();

  const written = await placeOnWaiversForPlayers(client, {
    leagueId: 1, playerIds: [500, 500], waiverPeriodHours: 24,
    availableAt: new Date('2026-09-16T23:15:00.000Z'),
  });

  assert.equal(written, 1);
  assert.equal(table.rows.length, 1);
});

test('placeOnWaivers on conflict: the clear time moves to the greater of existing and new, either direction', async (t) => {
  const table = waiverPlayersTable();
  const fake = createFakePool([[insert('waiver_players'), table.insertHandler]]).install(t);
  const client = await fake.connect();

  await placeOnWaivers(client, {
    leagueId: 1, playerId: 500, waiverPeriodHours: 24, availableAt: new Date('2026-09-16T23:15:00.000Z'),
  });
  await placeOnWaivers(client, {
    leagueId: 1, playerId: 500, waiverPeriodHours: 24, availableAt: new Date('2026-09-14T18:00:00.000Z'),
  });
  assert.equal(table.rows[0].available_at, '2026-09-16T23:15:00.000Z', 'an earlier write never moves the clear back');

  await placeOnWaivers(client, {
    leagueId: 1, playerId: 500, waiverPeriodHours: 24, availableAt: new Date('2026-09-18T00:00:00.000Z'),
  });
  assert.equal(table.rows[0].available_at, '2026-09-18T00:00:00.000Z', 'a later write moves the clear forward');
});

test('placeOnWaivers on conflict: never touches the dropping team or interrupted-stash columns', async (t) => {
  const table = waiverPlayersTable();
  const fake = createFakePool([[insert('waiver_players'), table.insertHandler]]).install(t);
  const client = await fake.connect();

  await placeOnWaivers(client, {
    leagueId: 1, playerId: 500, waiverPeriodHours: 24, availableAt: new Date('2026-09-14T18:00:00.000Z'),
    droppedByTeamId: 7, interruptedSlot: 'IR', interruptedIrAttested: true,
  });
  await placeOnWaivers(client, {
    // A kickoff hold's own call: no dropping team, no interrupted stash.
    leagueId: 1, playerId: 500, waiverPeriodHours: 24, availableAt: new Date('2026-09-16T23:15:00.000Z'),
  });

  assert.deepEqual(table.rows[0], {
    league_id: 1, player_id: 500, available_at: '2026-09-16T23:15:00.000Z',
    dropped_by_team_id: 7, interrupted_slot: 'IR', interrupted_ir_attested: true,
  }, 'the clear time moved; the drop record did not');
});

test('kickoff hold, then claim-target, submit-claim and processing, all through one stateful world (#1375)', async (t) => {
  const league = {
    id: 1, waiver_type: 'priority', transactions_locked: false, roster_limit: 16, ir_slots: 0, draft_status: 'complete',
    current_season: 2026, current_week: 2, waiver_period_hours: 24, waivers_clear_at: null,
  };
  const nflGames = [
    { season: 2026, week: 2, nfl_team: 'KC', kickoff_at: '2026-09-14T17:00:00.000Z' },
    { season: 2026, week: 2, nfl_team: 'DAL', kickoff_at: '2026-09-15T23:15:00.000Z' }, // week clear: 2026-09-16T23:15:00Z
  ];
  const player = { id: 500, name: 'Kickoff Player', position: 'TE', nfl_team: 'KC' };
  const team = { id: 31, league_id: 1, owner_id: 8, user_id: 8, waiver_priority: 1, faab_remaining: 100, locked: false };
  const table = waiverPlayersTable();
  const nowRef = { current: new Date('2026-09-14T18:00:00.000Z') };
  const claimRow = {
    id: 9, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 0,
    status: 'pending', created_at: '2026-09-14T19:00:00.000Z',
  };

  createFakePool([
    // holdKickedOffPlayers' own leagues read, ahead of the blind one below.
    [/^SELECT "id", "current_season", "current_week", "waiver_period_hours"\s+FROM "leagues"/,
      () => ({ rows: [league] })],
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2 AND "kickoff_at" <= \$3/,
      (text, params) => {
        const [season, week, now] = params;
        return { rows: nflGames
          .filter((g) => g.season === season && g.week === week && new Date(g.kickoff_at) <= new Date(now))
          .map((g) => ({ nfl_team: g.nfl_team })) };
      }],
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/,
      (text, params) => {
        const [season, week] = params;
        return { rows: nflGames
          .filter((g) => g.season === season && g.week === week)
          .map((g) => ({ nfl_team: g.nfl_team, kickoff_at: g.kickoff_at })) };
      }],
    [/^SELECT "players"\."id", "players"\."nfl_team"/, () => ({ rows: [{ id: player.id, nfl_team: player.nfl_team }] })],
    [insert('waiver_players'), table.insertHandler],

    // claimTarget / submitClaim / processWaivers, sharing the same world.
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [select('teams'), () => ({ rows: [team] })],
    [/^SELECT "id", "name", "position", "nfl_team" FROM "players"/, () => ({ rows: [player] })],
    [/^SELECT "team_id", "player_id" FROM "team_players"/, () => ({ rows: [] })], // never rostered before the award
    [/^SELECT 1 FROM "team_players" WHERE "league_id" = \$1 AND "player_id" = \$2/, () => ({ rows: [] })], // claimTarget's own rostered check
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, table.holdsHandler(nowRef)],
    [/^SELECT 1 FROM "waiver_claims" WHERE "team_id"/, () => ({ rows: [] })], // no pending duplicate
    [/MAX\("claim_order"\)/,() => ({ rows: [{ next: 1 }] })], // the new claim joins the Claim order last
    [insert('waiver_claims'), () => ({ rows: [claimRow] })],
    [/^SELECT "waiver_claims"\.\* FROM "waiver_claims"/, () => ({ rows: [claimRow] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 5 }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [remove('waiver_players'), table.removeExpiredHandler(nowRef)],
    // The Waiver Wire list route's own query (waivers.router.js GET /),
    // wired to the same table so its "kicked-off player, week clear" claim
    // is proven against the real route SQL, not inferred from the service
    // layer alone.
    [/^SELECT "players"\.\*, "waiver_players"\."available_at" FROM "waiver_players" JOIN "players"/, () => ({
      rows: table.rows
        .filter((r) => new Date(r.available_at) > nowRef.current)
        .map((r) => ({ ...player, available_at: r.available_at })),
    })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});

  // 1. The tick's kickoff hold puts the kicked-off, unrostered player on
  // waivers at the week clear.
  const held = await holdKickedOffPlayers({ now: nowRef.current });
  assert.equal(held, 1);
  assert.equal(table.rows[0].available_at, '2026-09-16T23:15:00.000Z');

  // The Waiver Wire list route returns him at the week clear (the route's
  // own query text, read against the same world the tick just wrote).
  const wire = await pool.query(
    `SELECT "players".*, "waiver_players"."available_at"
     FROM "waiver_players" JOIN "players" ON "players"."id" = "waiver_players"."player_id"
     WHERE "waiver_players"."league_id" = $1 AND "waiver_players"."available_at" > now()
     ORDER BY "waiver_players"."available_at", "players"."name"`,
    [1]
  );
  assert.deepEqual(
    wire.rows.map((r) => ({ id: r.id, available_at: r.available_at })),
    [{ id: 500, available_at: '2026-09-16T23:15:00.000Z' }]
  );

  // 2. Still before the clear: the claim-target and submit-claim paths
  // accept him, reading the very row the tick just wrote.
  const targeted = await claimTarget({ leagueId: 1, userId: 8, playerId: 500 });
  assert.equal(targeted.id, 500);
  const claimed = await submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 });
  assert.equal(claimed.status, 'pending');

  // 3. Past the clear: processing awards the claim and deletes the hold row -
  // existing behaviour, asserted once through this same world.
  nowRef.current = new Date('2026-09-17T00:00:00.000Z');
  const processed = await processWaivers({ leagueId: 1 });
  assert.deepEqual(processed.results, [{ claimId: 9, playerId: 500, status: 'won', teamId: 31 }]);
  assert.equal(table.rows.length, 0, 'the clear DELETE removed the row');
});

// Position caps hold at submit too (spec #2681): a claim that would break a cap
// is refused now, not accepted and invalidated at processing.
const submitCapWorld = (t, { atPosition, positions }) => createFakePool([
  [/^SELECT \* FROM "leagues"/, () => ({
    rows: [{
      id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false,
      waivers_clear_at: null, roster_limit: 16, ir_slots: 0, position_caps: { RB: 2 }, draft_status: 'complete',
    }],
  })],
  [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
  [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
  [select('waiver_players'), (text, [, [pid]]) => ({ rows: [{ player_id: pid, available_at: new Date(Date.now() + 3600e3), claim: false }] })],
  [/^SELECT 1 FROM "team_players" WHERE "team_id"/, () => ({ rows: [{ 1: 1 }] })],
  [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => ({ rows: [{ n: atPosition }] })],
  [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
  [select('players'), () => ({ rows: positions })],
  [/^SELECT COALESCE/, () => ({ rows: [{ next: 1 }] })],
  [select('waiver_claims'), () => ({ rows: [] })],
  [insert('waiver_claims'), () => ({ rows: [{ id: 1, status: 'pending' }] })],
  [insert('waiver_players'), () => ({ rows: [] })],
]).install(t);

test('submitClaim refuses a claim that would break a position cap, naming the cap and the drop', async (t) => {
  const fake = submitCapWorld(t, {
    atPosition: 2, positions: [{ id: 500, position: 'RB' }],
  });
  await assert.rejects(
    () => submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 }),
    { statusCode: 409, message: 'position cap reached: max 2 RB; choose a player to drop' }
  );
  assert.equal(fake.matching(insert('waiver_claims')).length, 0);
  fake.assertClean();
});

test('submitClaim accepts the same claim when its drop is in the same cap group', async (t) => {
  const fake = submitCapWorld(t, {
    atPosition: 2, positions: [{ id: 500, position: 'RB' }, { id: 77, position: 'RB' }],
  });
  const claim = await submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: 77, bid: 0 });
  assert.equal(claim.status, 'pending');
  assert.equal(fake.matching(insert('waiver_claims')).length, 1);
  fake.assertClean();
});

test('submitClaim accepts a kicked-off Player with no waiver row: the kickoff hold is a hold to claim (#3194)', async (t) => {
  // Kicked off an hour ago in a live week: no waiver_players row and no blanket window.
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false,
        waivers_clear_at: null, roster_limit: 16, ir_slots: 0, draft_status: 'complete',
        current_season: 2026, current_week: 2, waiver_period_hours: 24,
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, () => ({ rows: [] })],
    [/^SELECT "id", "nfl_team" FROM "players"/, (text, [ids]) => ({ rows: ids.map((id) => ({ id, nfl_team: 'KCK' })) })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [{ nfl_team: 'KCK' }] })],
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/, () => ({
      rows: [{ nfl_team: 'KCK', kickoff_at: new Date(Date.now() - 3600e3) }],
    })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => ({ rows: [{ n: 0 }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('players'), () => ({ rows: [{ id: 500, position: 'RB', nfl_team: 'KCK' }] })],
    [/^SELECT COALESCE/, () => ({ rows: [{ next: 1 }] })],
    [select('waiver_claims'), () => ({ rows: [] })],
    [insert('waiver_players'), () => ({ rows: [] })],
    [insert('waiver_claims'), () => ({ rows: [{ id: 1, status: 'pending' }] })],
  ]).install(t);

  const claim = await submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 });
  assert.equal(claim.status, 'pending');
  assert.equal(fake.matching(insert('waiver_claims')).length, 1);
  fake.assertClean();
});

test('submitClaim refuses a no-drop claim when the roster is already at capacity', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 1, pickem_only: false, waiver_type: 'priority', transactions_locked: false,
        waivers_clear_at: null, roster_limit: 14, ir_slots: 0, draft_status: 'complete',
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false }] })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [select('waiver_players'), (text, [, [pid]]) => ({ rows: [{ player_id: pid, available_at: new Date(Date.now() + 3600e3), claim: false }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 14 }] })],
    [select('waiver_claims'), () => ({ rows: [] })],
  ]).install(t);

  await assert.rejects(
    () => submitClaim({ leagueId: 1, userId: 8, playerId: 500, dropPlayerId: null, bid: 0 }),
    { statusCode: 409, message: 'roster capacity of 14 reached; choose a player to drop' }
  );
  assert.equal(fake.matching(insert('waiver_claims')).length, 0);
  fake.assertClean();
});

// #1580: edit a pending claim's bid and drop player in place.
const editWorld = ({
  waiverType = 'faab', faab = 50, claimRow, dropOnRoster = true, rosterCount = 10,
  positionCaps, atPosition = 0, positions = [],
} = {}) => {
  const row = claimRow || {
    id: 900, league_id: 1, team_id: 31, player_id: 500, drop_player_id: null, bid: 10,
    claim_order: 2, status: 'pending', created_at: '2026-07-11T00:00:00Z',
  };
  return createFakePool([
    [/^SELECT "waiver_claims"."league_id" FROM "waiver_claims"/, () => ({ rows: [{ league_id: 1 }] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 1, pickem_only: false, waiver_type: waiverType, transactions_locked: false,
        waivers_clear_at: null, roster_limit: 16, ir_slots: 0, position_caps: positionCaps,
      }],
    })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => ({ rows: [{ n: atPosition }] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: rosterCount }] })],
    [select('players'), () => ({ rows: positions })],
    [/^SELECT \* FROM "teams"/, () => ({
      rows: [{ id: 31, league_id: 1, owner_id: 8, locked: false, faab_remaining: faab }],
    })],
    [/^SELECT \* FROM "waiver_claims"/, () => ({ rows: [row] })],
    [/^SELECT 1 FROM "team_players" WHERE "team_id"/, () => ({ rows: dropOnRoster ? [{}] : [] })],
    [/^UPDATE "waiver_claims"/, (text, params) => ({
      rows: [{ ...row, bid: params[0], drop_player_id: params[1] }],
    })],
  ]);
};

test('editClaim refuses a bid over the FAAB budget with a coded refusal', async (t) => {
  const fake = editWorld({ faab: 50 }).install(t);
  await assert.rejects(
    () => editClaim({ userId: 8, claimId: 900, bid: 51 }),
    { statusCode: 409, code: 'BID_OVER_BUDGET' }
  );
  assert.equal(fake.matching(update('waiver_claims')).length, 0);
  fake.assertClean();
});

test('editClaim refuses a drop player who is not on the caller roster', async (t) => {
  const fake = editWorld({ dropOnRoster: false }).install(t);
  await assert.rejects(
    () => editClaim({ userId: 8, claimId: 900, dropPlayerId: 77 }),
    { code: 'DROP_NOT_ON_ROSTER' }
  );
  assert.equal(fake.matching(update('waiver_claims')).length, 0);
  fake.assertClean();
});

test('editClaim refuses a bid in a priority league', async (t) => {
  editWorld({ waiverType: 'priority' }).install(t);
  await assert.rejects(
    () => editClaim({ userId: 8, claimId: 900, bid: 5 }),
    { statusCode: 409, code: 'BID_NOT_ALLOWED' }
  );
});

test('editClaim: a non-owner claim id is a 404 from the owner-joined first read, before any league lock', async (t) => {
  const fake = createFakePool([
    [/^SELECT "waiver_claims"."league_id" FROM "waiver_claims"/, () => ({ rows: [] })],
  ]).install(t);
  await assert.rejects(
    () => editClaim({ userId: 99, claimId: 900, bid: 5 }),
    { statusCode: 404, message: 'pending claim not found' }
  );
  const [first] = fake.matching(/waiver_claims/);
  assert.match(first.text, /JOIN "teams".*"owner_id" = \$2/);
  assert.deepEqual(first.params, [900, 99]);
  assert.equal(fake.matching(/FROM "leagues"/).length, 0);
  assert.equal(fake.matching(update('waiver_claims')).length, 0);
  fake.assertClean();
});

test('editClaim refuses a drop change that leaves a full roster over capacity', async (t) => {
  const fake = editWorld({
    rosterCount: 16,
    claimRow: {
      id: 900, league_id: 1, team_id: 31, player_id: 500, drop_player_id: 77, bid: 10,
      claim_order: 2, status: 'pending', created_at: '2026-07-11T00:00:00Z',
    },
  }).install(t);
  await assert.rejects(
    () => editClaim({ userId: 8, claimId: 900, dropPlayerId: null }),
    { statusCode: 409, message: /roster capacity of 16 reached/ }
  );
  assert.equal(fake.matching(update('waiver_claims')).length, 0);
  fake.assertClean();
});

test('editClaim refuses a drop change that breaks a position cap, naming the cap and the drop', async (t) => {
  const fake = editWorld({
    positionCaps: { RB: 2 }, atPosition: 2, positions: [{ id: 500, position: 'RB' }, { id: 77, position: 'RB' }],
    claimRow: {
      id: 900, league_id: 1, team_id: 31, player_id: 500, drop_player_id: 77, bid: 10,
      claim_order: 2, status: 'pending', created_at: '2026-07-11T00:00:00Z',
    },
  }).install(t);
  await assert.rejects(
    () => editClaim({ userId: 8, claimId: 900, dropPlayerId: null }),
    { statusCode: 409, message: 'position cap reached: max 2 RB; choose a player to drop' }
  );
  assert.equal(fake.matching(update('waiver_claims')).length, 0);
  fake.assertClean();
});

test('editClaim accepts a drop change within the same cap group', async (t) => {
  const fake = editWorld({
    positionCaps: { RB: 2 }, atPosition: 2, positions: [{ id: 500, position: 'RB' }, { id: 77, position: 'RB' }],
  }).install(t);
  const result = await editClaim({ userId: 8, claimId: 900, dropPlayerId: 77 });
  assert.equal(result.drop_player_id, 77);
  assert.equal(fake.matching(update('waiver_claims')).length, 1);
  fake.assertClean();
});

test('editClaim updates bid and drop without touching claim_order or created_at', async (t) => {
  const fake = editWorld({ faab: 50 }).install(t);
  const result = await editClaim({ userId: 8, claimId: 900, bid: 25, dropPlayerId: 77 });
  assert.equal(result.bid, 25);
  assert.equal(result.drop_player_id, 77);
  assert.equal(result.claim_order, 2);
  const [write] = fake.matching(update('waiver_claims'));
  assert.doesNotMatch(write.text, /claim_order|created_at/);
  fake.assertClean();
});

// --- the Winning bid on every resolved claim of a player (#1611, ADR 0049) ---
// The UPDATE that finishes a claim is read back as { id, status, winner, bid }
// so each test states the stored outcome, not the SQL spelling.
const resolvedClaims = (fake) => fake.matching(update('waiver_claims')).map(({ text, params }) => {
  const set = (column) => {
    const at = new RegExp(`"${column}" = \\$(\\d+)`).exec(text);
    return at ? params[Number(at[1]) - 1] : undefined; // undefined: the UPDATE never sets it
  };
  return {
    id: set('id'),
    status: set('status'),
    winner: set('winning_team_id'),
    bid: set('winning_bid'),
  };
});

const contestedWorld = (t, { waiverType, claims, faabRemaining = 100 }) => {
  const league = {
    id: 1, transactions_locked: false, waiver_type: waiverType, roster_limit: 16, ir_slots: 2,
    current_season: 2026, current_week: 6, waiver_period_hours: 24,
  };
  const rows = claims.map((c, i) => ({
    league_id: 1, player_id: 500, drop_player_id: null, status: 'pending',
    created_at: `2026-07-11T00:0${i}:00Z`, ...c,
  }));
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [league] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league] })],
    [update('leagues'), () => ({ rows: [], rowCount: 0 })],
    [select('waiver_claims'), () => ({ rows })],
    [select('teams'), () => ({ rows: [31, 32, 33].map((id, i) => ({
      id, league_id: 1, owner_id: id, user_id: id, waiver_priority: i + 1, faab_remaining: faabRemaining,
    })) })],
    [/^SELECT (?:1|"team_id", "player_id") FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => ({ rows: [{ n: 10 }] })],
    [select('lineup_entries'), () => ({ rows: [{ n: 0 }] })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    [update('teams'), () => ({ rows: [], rowCount: 1 })],
    [update('waiver_claims'), () => ({ rows: [], rowCount: 1 })],
    [insert('transactions'), () => ({ rows: [] })],
    [insert('notifications'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(lineupService, 'benchAcquiredPlayer', async () => {});
  return fake;
};

test('processWaivers (FAAB): the winner and Winning bid land on the won claim and every lost one (#1611)', async (t) => {
  const fake = contestedWorld(t, {
    waiverType: 'faab',
    claims: [
      { id: 1, team_id: 31, bid: 10 },
      { id: 2, team_id: 32, bid: 23 },
      { id: 3, team_id: 33, bid: 5 },
    ],
  });

  await processWaivers({ leagueId: 1 });

  const byId = new Map(resolvedClaims(fake).map((r) => [r.id, r]));
  assert.deepEqual(byId.get(2), { id: 2, status: 'won', winner: 32, bid: 23 });
  assert.deepEqual(byId.get(1), { id: 1, status: 'lost', winner: 32, bid: 23 });
  assert.deepEqual(byId.get(3), { id: 3, status: 'lost', winner: 32, bid: 23 });
});

test('processWaivers returns a lost entry naming the winning team for a claim that lost to a higher claim (#1670)', async (t) => {
  contestedWorld(t, {
    waiverType: 'faab',
    claims: [
      { id: 1, team_id: 31, bid: 10 },
      { id: 2, team_id: 32, bid: 23 },
    ],
  });

  const { results } = await processWaivers({ leagueId: 1 });

  assert.deepEqual(results.filter((r) => r.status === 'lost'), [
    { claimId: 1, playerId: 500, status: 'lost', teamId: 32 },
  ]);
});

test('processWaivers (priority league): the winner is recorded, the Winning bid stays null (#1611)', async (t) => {
  const fake = contestedWorld(t, {
    waiverType: 'priority',
    claims: [
      { id: 1, team_id: 32, bid: 0 },
      { id: 2, team_id: 31, bid: 0 },
    ],
  });

  await processWaivers({ leagueId: 1 });

  const byId = new Map(resolvedClaims(fake).map((r) => [r.id, r]));
  assert.deepEqual(byId.get(2), { id: 2, status: 'won', winner: 31, bid: null });
  assert.deepEqual(byId.get(1), { id: 1, status: 'lost', winner: 31, bid: null });
});

test('processWaivers: an invalid claim keeps its reason and names no winner (#1611)', async (t) => {
  // Team 31 bids higher than it can pay, so its claim goes invalid; team 32
  // then wins. The invalid claim is not a loss to anyone.
  const fake = contestedWorld(t, {
    waiverType: 'faab',
    faabRemaining: 15,
    claims: [
      { id: 1, team_id: 31, bid: 40 },
      { id: 2, team_id: 32, bid: 12 },
    ],
  });

  await processWaivers({ leagueId: 1 });

  const byId = new Map(resolvedClaims(fake).map((r) => [r.id, r]));
  assert.deepEqual(byId.get(1), { id: 1, status: 'invalid', winner: null, bid: null });
  assert.deepEqual(byId.get(2), { id: 2, status: 'won', winner: 32, bid: 12 });
  const invalidUpdate = fake.matching(update('waiver_claims')).find((c) => c.params.includes(1) && c.params.includes('invalid'));
  assert.match(invalidUpdate.params[1], /bid exceeds remaining FAAB budget/);
});

// A player whose waiver window has cleared still has claims waiting for the next
// processing tick; anyone adding him as a free agent in that gap would sink them.
// The fake answers the Availability module's holds read with the one pending claim.
function holdsWorld(t, { pendingClaim }) {
  return createFakePool([
    [/^SELECT "team_id", "player_id" FROM "team_players"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, () => ({
      rows: pendingClaim ? [{ player_id: 9, available_at: null, claim: true }] : [],
    })],
  ]).install(t);
}
const clearedLeague = { id: 1, waivers_clear_at: null };

// The claim checks' question: is he in the Availability module's waivers state?
async function onWaiversFor(client, { league, playerId }) {
  const answer = (await availabilityFor(client, { league, teamId: 1, players: [{ id: playerId }] })).get(playerId);
  return answer.state === STATE.WAIVERS;
}

test('availability: a cleared window with a pending claim is still on waivers', async (t) => {
  holdsWorld(t, { pendingClaim: true });
  assert.equal(await onWaiversFor(pool, { league: clearedLeague, playerId: 9 }), true);
});

test('availability: a cleared window with no pending claim is a free agent', async (t) => {
  holdsWorld(t, { pendingClaim: false });
  assert.equal(await onWaiversFor(pool, { league: clearedLeague, playerId: 9 }), false);
});

// --- #3260: hold-row writes take their rows in one order, and a re-drop takes the drop ---

test('placeOnWaiversForPlayers writes its ids in player_id order, once each (#3260 deadlock)', async (t) => {
  const fake = createFakePool([
    [insert('waiver_players'), () => ({ rows: [] })],
  ]).install(t);

  const written = await placeOnWaiversForPlayers(pool, { leagueId: 1, playerIds: [502, 500, 501, 500], waiverPeriodHours: 24 });

  assert.equal(written, 3);
  const [write] = fake.matching(insert('waiver_players'));
  assert.deepEqual(write.params[1], [500, 501, 502], 'the one statement inserts its rows in player_id order');
  fake.assertClean();
});

test('processWaivers takes its expired-hold delete in player_id order, locking the rows (#3260 deadlock)', async (t) => {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ id: 1, waiver_type: 'priority' }] })],
    [select('waiver_claims'), () => ({ rows: [] })],
    [remove('waiver_players'), () => ({ rows: [], rowCount: 1 })],
    [update('leagues'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);

  await processWaivers({ leagueId: 1 });

  const [expired] = fake.matching(remove('waiver_players'));
  assert.match(expired.text, /ORDER BY "player_id"/, 'the expired rows are taken in player_id order');
  assert.match(expired.text, /FOR UPDATE/, 'and locked as they are taken, so the order holds');
  fake.assertClean();
});

test('placeOnWaiversForPlayers: a drop rewrites the hold\'s team, clock and stash on conflict; the kickoff tick keeps them (#3260 re-drop)', async (t) => {
  const fake = createFakePool([
    [insert('waiver_players'), () => ({ rows: [] })],
  ]).install(t);

  await placeOnWaiversForPlayers(pool, {
    leagueId: 1, playerIds: [500], waiverPeriodHours: 24,
    droppedByTeamId: 7, interruptedSlot: 'IR', interruptedIrAttested: true,
  });
  await placeOnWaiversForPlayers(pool, {
    leagueId: 1, playerIds: [500], waiverPeriodHours: 24,
    availableAt: new Date('2026-12-09T00:00:00Z'), keepExistingDrop: true,
  });

  const [drop, tick] = fake.matching(insert('waiver_players'));
  const onConflict = drop.text.slice(drop.text.indexOf('DO UPDATE SET'));
  for (const column of ['dropped_by_team_id', 'created_at', 'interrupted_slot', 'interrupted_ir_attested']) {
    assert.match(onConflict, new RegExp(`"${column}"`), `a re-drop rewrites "${column}"`);
  }
  assert.equal(drop.params[7], false, 'a drop does not keep the hold it finds');
  assert.equal(tick.params[7], true, 'the kickoff tick keeps the hold\'s team, clock and stash');
  fake.assertClean();
});

test('holdKickedOffPlayers with no League: one League\'s failure is logged and the next is still held (#3260)', async (t) => {
  const kickoff = new Date(Date.now() - 60 * 60 * 1000);
  const fake = createFakePool([
    [/^SELECT "id", "current_season", "current_week", "waiver_period_hours"\s+FROM "leagues"/, () => ({ rows: [
      { id: 1, current_season: 2026, current_week: 2, waiver_period_hours: 48 },
      { id: 2, current_season: 2026, current_week: 2, waiver_period_hours: 48 },
    ] })],
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2 AND "kickoff_at" <= \$3/,
      () => ({ rows: [{ nfl_team: 'KC' }] })],
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/, () => ({ rows: [{ nfl_team: 'KC', kickoff_at: kickoff }] })],
    [/^SELECT "players"\."id", "players"\."nfl_team"/, (text, params) => {
      if (params[0] === 1) throw new Error('League 1 candidate read failed');
      return { rows: [{ id: 500, nfl_team: 'KC' }] };
    }],
    [insert('waiver_players'), () => ({ rows: [] })],
  ]).install(t);
  const logged = t.mock.method(console, 'error', () => {});

  const held = await holdKickedOffPlayers();

  assert.equal(held, 1, 'League 2 is held after League 1 fails');
  const writes = fake.matching(insert('waiver_players'));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].params[0], 2, 'the write is League 2\'s');
  assert.equal(logged.mock.callCount(), 1, 'League 1\'s failure is logged once');
  assert.match(String(logged.mock.calls[0].arguments[0]), /kickoff waiver hold failed for league/);
  fake.assertClean();
});
