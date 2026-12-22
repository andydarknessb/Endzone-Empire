const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, select, insert, update } = require('./helpers/fakePool');
const { registerRecordingBroadcast } = require('./helpers/recordingBroadcast');
const { startDraft } = require('../services/draftStart.service');
const draftCompletion = require('../services/draftCompletion');
const { MARKET_FLOOR } = require('../services/adp.service');

// startDraft now broadcasts its state refresh and lifecycle entries through the
// one Draft room adapter (#745), which throws with no transport. Register a
// recording broadcast around every test here so the real io/emitter transport is
// not required; the "worker path emits" assertion is owned by
// draftSchedule.autostartArm.test.js (invoked through runStartAction).
registerRecordingBroadcast();

const baseLeague = {
  id: 1,
  owner_id: 7,
  draft_status: 'pending',
  draft_type: 'snake',
  draft_rotation: 'snake',
  draft_order_overrides: null,
  keepers_enabled: false,
  keeper_count: 0,
  min_teams: 1,
  roster_limit: 2,
  pick_time_seconds: 60,
  autodraft_delay_seconds: 10,
};

const DEFAULT_TEAMS = [{ id: 11, name: 'Team Eleven', owner_id: 7, draft_position: 1, autodraft: false, locked: false }];

const KEEPER_FILLED_LEAGUE = {
  ...baseLeague,
  roster_limit: 1,
  ir_slots: 0,
  keepers_enabled: true,
  keeper_count: 1,
  current_season: 2026,
  waiver_period_hours: 24,
};

const TWO_TEAMS = [
  { id: 11, name: 'Team Eleven', owner_id: 7, draft_position: 1, autodraft: false, locked: false },
  { id: 12, name: 'Team Twelve', owner_id: 8, draft_position: 2, autodraft: false, locked: false },
];

const TWO_KEEPERS = [
  { team_id: 11, player_id: 101, draft_round: 1 },
  { team_id: 12, player_id: 201, draft_round: 1 },
];

/**
 * A stateful world (the pattern the helper documents): the league row this
 * transaction can see includes its OWN uncommitted writes, because a real
 * client reads back what it just wrote and the #194 phase gate inside
 * generateRegularSeason depends on exactly that. A static row would model a
 * database that forgets the UPDATE two statements earlier.
 */
function draftStartPool({
  league = baseLeague, keepers = [], teams = DEFAULT_TEAMS, market = 500, extra = [], nflGames = [],
} = {}) {
  const row = { ...league };
  return createFakePool([
    // Handlers a single test needs in FRONT of the defaults; handlers are tried
    // in order, so this is where a narrower matcher goes.
    ...extra,
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [{ ...row }] })],
    [select('leagues'), () => ({ rows: [{ ...row }] })],
    // isLeagueCommissioner's owner-or-co-commissioner probe.
    [/^SELECT 1 FROM "leagues"/, () => ({ rows: [{ '?column?': 1 }] })],
    // The market gate's count of players carrying an ADP (#747). Default clears
    // MARKET_FLOOR so every unrelated start test is unaffected.
    [select('players'), () => ({ rows: [{ n: market }] })],
    // Opening week's schedule read (ADR 0071). Empty by default: no schedule on file starts.
    [/FROM "nfl_games"/, () => ({ rows: nflGames })],
    // The Pick clock step's turn advance (onSlotTaken): the status rides as a parameter,
    // so the fake reads it from there and answers the RETURNING deadline.
    [/^UPDATE "leagues" SET "current_pick" = \$1, "draft_status" = \$2/, (text, params) => {
      row.current_pick = params[0];
      row.draft_status = params[1];
      return { rows: [{ pick_deadline_at: null }] };
    }],
    [update('leagues'), (text) => {
      if (/'complete'/.test(text)) row.draft_status = 'complete';
      else if (/'active'/.test(text)) row.draft_status = 'active';
      return { rows: [], rowCount: 1 };
    }],
    [select('teams'), () => ({ rows: teams })],
    // completeDraft's waiver-priority seed (reverse draft order), also run
    // inline on an all-keeper start; this suite only needs the write answered.
    [update('teams'), () => ({ rows: [], rowCount: teams.length })],
    [select('keepers'), () => ({ rows: keepers })],
    // generateRegularSeason, run inline on this same client when the draft
    // completes immediately (every slot pre-filled by keepers).
    [select('matchups'), () => ({ rows: [] })],
    [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
    // The Pick clock step counts the League's draft_picks rows: an all-keeper start
    // completes when the keepers fill every slot.
    [/^SELECT COUNT\(\*\)::int AS n FROM "draft_picks"/, () => ({ rows: [{ n: keepers.length }] })],
    [insert('draft_picks'), () => ({ rows: [], rowCount: 1 })],
    [insert('team_players'), () => ({ rows: [], rowCount: 1 })],
    // completeDraft's lineup seed (#1569), also run inline on an all-keeper
    // start. No roster has landed on this fake pool's team_players, so the
    // seed reads an empty roster per team and writes nothing.
    [select('team_players'), () => ({ rows: [] })],
    // The lifecycle Draft activity (#437). Stateful feed_seq so a draft_start
    // and (on an all-keeper start) a following complete take distinct positions.
    [insert('draft_activity'), (() => { let seq = 100; return () => ({ rows: [{ id: seq, feed_seq: String(seq++), created_at: '2026-09-01T00:00:00.000Z' }], rowCount: 1 }); })()],
  ]);
}

const texts = (fake) => fake.calls.map((c) => c.text);

test('startDraft skips keeper reads and inserts when keepers are disabled', async (t) => {
  const fake = draftStartPool().install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  assert.equal(fake.matching(/^COMMIT$/).length, 1);
  assert.equal(fake.matching(/^ROLLBACK$/).length, 0);
  assert.equal(fake.matching(/FROM "keepers"/).length, 0);
  assert.equal(fake.matching(insert('draft_picks')).length, 0);
  assert.equal(fake.matching(insert('team_players')).length, 0);
  fake.assertClean();
});

const teamsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: 11 + i, name: `Team ${i + 1}`, owner_id: 7 + i, draft_position: i + 1, autodraft: false, locked: false }));

// #3570: a playoff Teams setting above the Team count is lowered to it, on the start's own write.
test('startDraft lowers a playoff Teams setting above the Team count to it, on the start client', async (t) => {
  const fake = draftStartPool({ league: { ...baseLeague, playoff_teams: 6 }, teams: teamsOf(4) }).install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  const lowered = fake.matching(/^UPDATE "leagues" SET "playoff_teams" = \$1 WHERE "id" = \$2$/);
  assert.equal(lowered.length, 1);
  assert.equal(lowered[0].via, 'client');
  assert.deepEqual(lowered[0].params, [4, 1]);
  fake.assertClean();
});

test('startDraft leaves a playoff Teams setting at or below the Team count alone', async (t) => {
  const fake = draftStartPool({ league: { ...baseLeague, playoff_teams: 4 }, teams: teamsOf(12) }).install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  assert.equal(fake.matching(/^UPDATE "leagues" SET "playoff_teams"/).length, 0);
  fake.assertClean();
});

// ADR 0005: starting a draft must fix draft_rounds once, from Draft roster
// size at that instant, so active/completed reads never recompute it.
test('startDraft fixes draft_rounds (roster_limit - ir_slots) when the draft goes active', async (t) => {
  const fake = draftStartPool({ league: { ...baseLeague, roster_limit: 20, ir_slots: 1 } }).install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  const updateCall = texts(fake).find((sql) => update('leagues').test(sql) && sql.includes("'active'"));
  assert.ok(updateCall, 'expected an UPDATE ... SET draft_status = active');
  assert.match(updateCall, /"draft_rounds"\s*=\s*\$/);
  fake.assertClean();
});

test('startDraft fixes draft_rounds even when every roster slot is pre-filled by keepers (the draft completes without a single live pick)', async (t) => {
  const fake = draftStartPool({
    league: { ...KEEPER_FILLED_LEAGUE, regular_season_weeks: 0 },
    keepers: TWO_KEEPERS,
    teams: TWO_TEAMS,
  }).install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  // The status rides as a bound parameter (the Pick clock step), so match the call's params.
  const updateCall = fake.calls.find((c) => update('leagues').test(c.text) && c.params.includes('complete'))?.text;
  assert.ok(updateCall, 'expected an UPDATE ... SET draft_status = complete');
  assert.match(updateCall, /"draft_rounds" = COALESCE\(\$5/);
  fake.assertClean();
});

test('startDraft rolls back without writes when keepers exceed the current per-team count', async (t) => {
  const fake = draftStartPool({
    league: { ...baseLeague, keepers_enabled: true, keeper_count: 1 },
    keepers: [
      { team_id: 11, player_id: 101, draft_round: 1 },
      { team_id: 11, player_id: 102, draft_round: 2 },
    ],
  }).install(t);

  await assert.rejects(
    startDraft({ leagueId: 1, userId: 7 }),
    (error) => error.statusCode === 409 && /allows 1/.test(error.message)
  );

  assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
  assert.equal(fake.matching(/^COMMIT$/).length, 0);
  assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0);
  assert.equal(fake.matching(insert('draft_picks')).length, 0);
  assert.equal(fake.matching(insert('team_players')).length, 0);
  // #274: the service's fourth write site, UPDATE "teams" SET "autodraft", is
  // deliberately NOT counted here. It is gated on plan.autodraftAll, which is
  // draft_type === 'autopick', and this fixture is a snake draft - so the
  // statement is unreachable and a count of zero would pass in a correct build
  // and in a mutated one alike. An assertion that cannot fail is the thing
  // this ticket removes, not the thing it adds. Covering that write wants an
  // autopick fixture, which is a different test.
  fake.assertClean();
});

// ADR 0071: a League whose every regular-season week has kicked off has no Opening
// week, so its draft is refused, names next season, and writes nothing. The kickoffs
// are built from the clock because startDraft reads the real one.
test('startDraft refuses a draft once every regular-season week has kicked off, naming next season', async (t) => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const nflGames = [];
  for (let week = 1; week <= 18; week++) {
    // Weeks 1-14 have kicked off by the clock, 15-18 have not.
    const first = new Date(now - DAY + (week - 14) * 7 * DAY);
    nflGames.push({ season: 2026, week, first_kickoff: first, last_kickoff: new Date(first.getTime() + 3 * DAY) });
  }
  const fake = draftStartPool({ league: { ...baseLeague, regular_season_weeks: 14 }, nflGames }).install(t);

  await assert.rejects(
    startDraft({ leagueId: 1, userId: 7 }),
    (error) => error.statusCode === 409 && /next season/.test(error.message)
  );

  assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
  assert.equal(fake.matching(/^COMMIT$/).length, 0);
  assert.equal(fake.matching(insert('draft_picks')).length, 0);
  assert.equal(fake.matching(insert('draft_activity')).length, 0);
  fake.assertClean();
});

// #194 / #789: an all-keeper start completes the draft with no live pick, so it
// hands off to draftCompletion.completeDraft AFTER the clock flips draft_status
// to 'complete' on this one transaction. completeDraft's own contract (waiver
// window, season schedule, completion entry, and the flip-first precondition) is
// draftCompletion.test.js's; here we pin only that the start reaches it after
// the flip.
test('startDraft reaches completeDraft after it marks the draft complete (#194, #789)', async (t) => {
  const fake = draftStartPool({
    league: { ...KEEPER_FILLED_LEAGUE, regular_season_weeks: 1 },
    keepers: TWO_KEEPERS,
    teams: TWO_TEAMS,
  }).install(t);
  let callsAtHandoff = null;
  t.mock.method(draftCompletion, 'completeDraft', async (client, { leagueId }) => {
    assert.equal(leagueId, 1);
    callsAtHandoff = fake.calls.length;
    return { kind: 'complete', id: 200 };
  });

  await startDraft({ leagueId: 1, userId: 7 });

  const completedAt = fake.calls.findIndex((c) => update('leagues').test(c.text) && c.params.includes('complete'));
  assert.notEqual(completedAt, -1, 'the draft was marked complete');
  assert.notEqual(callsAtHandoff, null, 'completeDraft was reached');
  assert.ok(completedAt < callsAtHandoff, 'the flip precedes the completeDraft handoff');
  assert.equal(fake.matching(/^COMMIT$/).length, 1);
  assert.equal(fake.matching(/^ROLLBACK$/).length, 0);
  fake.assertClean();
});

/**
 * Lifecycle activity on start (#437). Starting the draft appends a draft_start
 * Draft-activity entry from the SAME transaction as the status change (#437
 * AC1), attributed to the acting commissioner's Team. When every slot is
 * pre-filled by keepers the draft completes in the same transaction, so a
 * completion entry follows the start.
 */
test('startDraft appends a draft_start activity with the acting commissioner Team (#437 AC1)', async (t) => {
  const fake = draftStartPool().install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  const appended = fake.matching(insert('draft_activity'));
  assert.equal(appended.length, 1, 'exactly one lifecycle entry on a live-picking start');
  // INSERT ("league_id","kind","team_id","team_name") VALUES ($1,$2,$3,$4)
  assert.deepEqual(appended[0].params, [1, 'draft_start', 11, 'Team Eleven']);
  assert.equal(fake.matching(/^COMMIT$/).length, 1);
  fake.assertClean();
});

test('startDraft by the scheduler (no acting user) records draft_start with a null actor, not a fabricated one (#437 AC5)', async (t) => {
  const fake = draftStartPool().install(t);

  await startDraft({ leagueId: 1, userId: null });

  const appended = fake.matching(insert('draft_activity'));
  assert.equal(appended.length, 1);
  assert.equal(appended[0].params[1], 'draft_start');
  assert.equal(appended[0].params[2], null, 'no actor team id');
  assert.equal(appended[0].params[3], null, 'no actor team name');
  fake.assertClean();
});

// ---- the market gate on draft start (#747) ---------------------------------

test('startDraft refuses when the player market has not loaded, with the 409 copy naming cause and fix', async (t) => {
  // A market below MARKET_FLOOR would leave autopicks falling back to last
  // season's points, so start is refused where a human can still act. Raising
  // this fixture to MARKET_FLOOR (100) clears the gate and turns the test red.
  const fake = draftStartPool({ market: MARKET_FLOOR - 1 }).install(t);

  await assert.rejects(
    startDraft({ leagueId: 1, userId: 7 }),
    (error) => {
      assert.equal(error.statusCode, 409);
      assert.equal(
        error.message,
        `The player market has not loaded (${MARKET_FLOOR - 1} of ${MARKET_FLOOR} players carry an ADP), `
          + "so autopicks would fall back to last season's points. "
          + 'Ask your admin to run the ADP sync, then start the draft.'
      );
      return true;
    }
  );

  // Refused under the lock: rolled back, and nothing was written or started.
  assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
  assert.equal(fake.matching(/^COMMIT$/).length, 0);
  assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0);
  assert.equal(fake.matching(insert('draft_activity')).length, 0);
  fake.assertClean();
});

test('startDraft proceeds when exactly MARKET_FLOOR players carry an ADP', async (t) => {
  const fake = draftStartPool({ market: MARKET_FLOOR }).install(t);

  await startDraft({ leagueId: 1, userId: 7 });

  assert.equal(fake.matching(/^COMMIT$/).length, 1);
  assert.equal(fake.matching(/^ROLLBACK$/).length, 0);
  fake.assertClean();
});

test('startDraft that completes on keeper pre-fill appends draft_start then reaches completeDraft (#437 AC1, #789)', async (t) => {
  const fake = draftStartPool({
    league: { ...KEEPER_FILLED_LEAGUE, regular_season_weeks: 0 },
    keepers: TWO_KEEPERS,
    teams: TWO_TEAMS,
  }).install(t);
  let callsAtHandoff = null;
  t.mock.method(draftCompletion, 'completeDraft', async () => {
    callsAtHandoff = fake.calls.length;
    return { kind: 'complete', team_id: null, team_name: null };
  });

  await startDraft({ leagueId: 1, userId: 7 });

  // draftStart owns only the start entry now: attributed to the acting
  // commissioner's Team (#437 AC1). The completion entry is completeDraft's
  // (draftCompletion.test.js pins its kind/actor-less shape).
  const appended = fake.matching(insert('draft_activity'));
  assert.equal(appended.length, 1, 'draftStart appends the start entry only');
  assert.equal(appended[0].params[1], 'draft_start');
  assert.deepEqual([appended[0].params[2], appended[0].params[3]], [11, 'Team Eleven']);
  // The handoff runs after the status flip.
  const completedAt = fake.calls.findIndex((c) => update('leagues').test(c.text) && c.params.includes('complete'));
  assert.notEqual(completedAt, -1, 'the draft was marked complete');
  assert.notEqual(callsAtHandoff, null, 'completeDraft was reached');
  assert.ok(completedAt < callsAtHandoff, 'the flip precedes the completeDraft handoff');
  assert.equal(fake.matching(/^COMMIT$/).length, 1);
  fake.assertClean();
});

// --- the keeper pre-fill runs through the write gate (#965) ------------------

test('startDraft: each keeper pre-fill calls the gate, and its bypass set is exactly all five', async (t) => {
  // The keeper pre-fill has always skipped roster capacity, the position cap,
  // the waiver hold and both locks. #965 turns that from an omission into an
  // explicit bypass set, so the assertion is not "it still works" (the tests
  // above already say that) but "it asks the gate, and the gate evaluates
  // nothing".
  //
  // Every check the gate could run is given a handler that would ANSWER it, so
  // a zero below is a real absence rather than a query the fake could not
  // match. Removing any token from the bypass set in draftStart.service.js
  // turns the matching assertion red - and removing CAPACITY, the one the
  // ticket names, makes the roster-count matcher non-zero.
  const rosterCounts = [];
  const positionCounts = [];
  const waiverProbes = [];
  const fake = draftStartPool({
    league: { ...KEEPER_FILLED_LEAGUE, roster_limit: 2 },
    keepers: TWO_KEEPERS,
    teams: TWO_TEAMS,
    extra: [
      [/^SELECT COUNT\(\*\)::int AS n FROM "team_players" JOIN "players"/, () => {
        positionCounts.push(1);
        return { rows: [{ n: 99 }] };
      }],
      [/^SELECT COUNT\(\*\)::int AS n FROM "team_players"/, () => {
        rosterCounts.push(1);
        return { rows: [{ n: 99 }] };
      }],
      [/^SELECT 1 FROM "waiver_players"/, () => {
        waiverProbes.push(1);
        return { rows: [{ 1: 1 }] };
      }],
      [/^SELECT COUNT\(\*\)::int AS n FROM "lineup_entries"/, () => ({ rows: [{ n: 0 }] })],
    ],
  }).install(t);
  t.mock.method(draftCompletion, 'completeDraft', async () => ({ activity: null }));

  await startDraft({ leagueId: 1, userId: 7 });

  // Two keepers, so two gate calls: the League row and then the Team row, in
  // that order, once per keeper. A gate hoisted out of the loop would read the
  // League once.
  const gateLeagueReads = fake.calls.filter((c) => /^SELECT "id", "transactions_locked".*FROM "leagues"/.test(c.text));
  const gateTeamReads = fake.calls.filter((c) => /^SELECT "id", "locked" FROM "teams".*FOR UPDATE/.test(c.text));
  assert.equal(gateLeagueReads.length, 2, 'one gate call per keeper');
  assert.equal(gateTeamReads.length, 2, 'each with its Team lock, League first');
  assert.deepEqual(
    gateTeamReads.map((c) => c.params[0]),
    [11, 12],
    'each keeper is gated for ITS OWN team'
  );

  // CAPACITY: the documented skip (#97), now explicit. The count above would
  // have refused at 99 against a roster_limit of 2 had it been evaluated.
  assert.equal(rosterCounts.length, 0, 'the pre-fill still skips roster capacity');
  // POSITION_CAP and WAIVER_HOLD: skipped today, skipped explicitly now.
  assert.equal(positionCounts.length, 0, 'the pre-fill enforces no position cap');
  assert.equal(waiverProbes.length, 0, 'the pre-fill asks no waiver hold');
  assert.equal(fake.matching(insert('team_players')).length, 2, 'both keepers were rostered');
  fake.assertClean();
});

// --- the keeper pre-fill refuses a second id of a rostered Player (#3304) -----

// Keepers 101 (Team 11) and 102 (Team 12) are two ids of one identity set. The
// twin read for 102 sees 101's roster row only because both keepers share one client.
function twinKeeperStart(t) {
  const rostered = [];
  const twinReads = [];
  const fake = draftStartPool({
    league: { ...KEEPER_FILLED_LEAGUE, roster_limit: 2 },
    keepers: [{ team_id: 11, player_id: 101, draft_round: 1 }, { team_id: 12, player_id: 102, draft_round: 1 }],
    teams: TWO_TEAMS,
    extra: [
      [insert('team_players'), (text, params) => {
        rostered.push(params[2]);
        return { rows: [], rowCount: 1 };
      }],
      [/^WITH "roster_identity" AS \(/, (text, params) => {
        twinReads.push(params);
        return params[1] === 102 && rostered.includes(101) ? { rows: [{ twin_id: 101 }] } : { rows: [] };
      }],
    ],
  }).install(t);
  return { fake, rostered, twinReads };
}

test('startDraft refuses a keeper set naming two ids of one identity set, rolling back with the twin keeper unwritten', async (t) => {
  const { fake, rostered } = twinKeeperStart(t);

  await assert.rejects(
    startDraft({ leagueId: 1, userId: 7 }),
    (error) => error.statusCode === 409 && /already rostered/.test(error.message)
  );

  assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
  assert.equal(fake.matching(/^COMMIT$/).length, 0);
  assert.deepEqual(rostered, [101], 'only the first keeper reached team_players');
  assert.equal(fake.matching(insert('draft_picks')).length, 1, 'only the first keeper reached draft_picks');
  fake.assertClean();
});

test('startDraft reads the rostered twin once per keeper, in keeper order, before that keeper writes', async (t) => {
  const { fake, twinReads } = twinKeeperStart(t);

  await assert.rejects(startDraft({ leagueId: 1, userId: 7 }));

  assert.deepEqual(twinReads, [[1, 101], [1, 102]]);
  fake.assertClean();
});
