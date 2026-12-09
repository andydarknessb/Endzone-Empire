const test = require('node:test');
const assert = require('node:assert/strict');
const { byeWeekFromPlayedWeeks, REG_SEASON_WEEKS } = require('../services/bye.service');
const { dropPlayer } = require('../services/draft.service');
const projectionService = require('../services/projection.service');
const { createFakePool } = require('./helpers/fakePool');
const { tenureHandlers, tenure } = require('./helpers/tenureFakes');
const {
  slotEligible,
  validateLineup,
  parseLineupSettings,
  annotateLineupEntries,
  getLineup,
  setLineup,
  benchAcquiredPlayer,
  materializeLineup,
  removeLineupEntries,
  currentWeekEntry,
  restoreInterruptedStash,
  heldLineup,
  weekLiveGameStates,
  DEFAULT_ROSTER_SLOTS,
} = require('../services/lineup.service');

test('annotateLineupEntries derives onBye only from the canonical bye week', () => {
  const selectedWeek = 6;
  const entries = annotateLineupEntries(
    [
      { id: 1, name: 'Justin Jefferson', nfl_team: 'MIN' },
      { id: 2, name: 'Josh Allen', nfl_team: 'BUF' },
      { id: 3, name: 'Patrick Mahomes', nfl_team: 'KC' },
    ],
    {
      // PLAYER IDS, not team names (#227): the kickoff question is answered
      // per player now, so a DEF unit's full team name and Tank01's WSH can
      // never miss the set the way they used to. `byeByTeam` stays keyed by
      // the caller's own team string - computeByeWeeks hands that back.
      locked: new Set([2]),
      byeByTeam: new Map([['MIN', 6], ['BUF', 7], ['KC', null]]),
      selectedWeek,
    }
  );

  assert.equal(entries[0].bye_week, selectedWeek);
  assert.equal(entries[0].onBye, true);
  assert.equal(entries[1].bye_week, 7);
  assert.equal(entries[1].onBye, false);
  assert.equal(entries[1].locked, true);
  assert.equal(entries[2].bye_week, null);
  assert.equal(entries[2].onBye, false);
  assert.equal(entries[0].name, 'Justin Jefferson');
  for (const entry of entries.filter((row) => row.onBye)) {
    assert.equal(entry.bye_week, selectedWeek);
  }
});

test('annotateLineupEntries does not treat an incomplete schedule gap as a bye', () => {
  const playedWeeks = new Set(Array.from({ length: REG_SEASON_WEEKS }, (_, index) => index + 1));
  playedWeeks.delete(6); // actual bye
  playedWeeks.delete(10); // missing game row, not a bye
  const byeWeek = byeWeekFromPlayedWeeks(playedWeeks);

  const [entry] = annotateLineupEntries(
    [{ id: 1, nfl_team: 'MIN' }],
    { locked: new Set(), byeByTeam: new Map([['MIN', byeWeek]]), selectedWeek: 10 }
  );

  assert.equal(entry.bye_week, null);
  assert.equal(entry.onBye, false);
});

// ADR 0061: annotateLineupEntries sets no `unavailable`; getLineup reads it off
// the Weekly projection read's Start verdict (covered through getLineup below).
test('annotateLineupEntries: the schedule fields (#1235), and no verdict of its own', () => {
  const entries = annotateLineupEntries(
    [
      { id: 1, nfl_team: 'CHI', injury_status: null, slot: 'BENCH' }, // on bye
      { id: 2, nfl_team: 'DAL', injury_status: 'O', slot: 'RB' },
      { id: 3, nfl_team: 'GB', injury_status: 'IR', slot: 'IR' },
      { id: 4, nfl_team: 'KC', injury_status: 'Q', slot: 'QB' },
    ],
    {
      locked: new Set(),
      byeByTeam: new Map([['CHI', 8], ['DAL', null], ['GB', null], ['KC', null]]),
      opponentByTeam: new Map([
        ['KC', { opponent: 'DEN', kickoffAt: '2026-11-01T18:00:00Z', gameKey: 'KC-DEN' }],
      ]),
      selectedWeek: 8,
    }
  );
  const byId = new Map(entries.map((e) => [e.id, e]));
  assert.equal(byId.get(1).onBye, true);
  // A bye week carries no opponent or kickoff either (issue #1235's own rule).
  assert.equal(byId.get(1).opponent, null);
  assert.equal(byId.get(1).kickoff, null);
  assert.equal(byId.get(1).game_key, null);
  for (const entry of entries) assert.equal('unavailable' in entry, false, 'the Start verdict is not this function\'s');
  assert.equal(byId.get(4).opponent, 'DEN');
  assert.equal(byId.get(4).kickoff, '2026-11-01T18:00:00Z');
  assert.equal(byId.get(4).game_key, 'KC-DEN');
});

test('#2144 getLineup handed the league row reads no league of its own and prices under the row it was handed', async (t) => {
  const entries = [
    { id: 1, name: 'Projected Player', position: 'RB', nfl_team: null, injury_status: null, slot: 'RB', ir_attested: false },
  ];
  const held = { id: 5, current_season: 2026, current_week: 8 };
  const projectionCalls = [];
  t.mock.method(projectionService, 'getWeeklyProjections', async (options) => {
    projectionCalls.push(options);
    return projectionService.toWeeklyProjectionResult({
      projections: new Map([[1, { mean: 10, median: 10, factors: {} }]]),
    });
  });
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: entries.map(({ id }) => ({ player_id: id })) })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
  ]).install(t);

  await getLineup({ leagueId: 5, userId: 7, week: 8, league: held });

  assert.equal(fake.matching(/FROM "leagues"/).length, 0, 'no second league read');
  assert.equal(projectionCalls[0].league, held);
});

// #2789: a moved game leaves an orphan row for the same pair, and Postgres may
// return it last. The newest row by last_updated sets each team's status in
// either arrival order; an undated row ages to 0 and loses to a dated one.
test('weekLiveGameStates: the newest live row per team wins in either arrival order (#2789)', async () => {
  const orphan = { home_team: 'KC', away_team: 'LV', game_status: 'scheduled', last_updated: '2026-10-25T16:00:00.000Z' };
  const live = { home_team: 'KC', away_team: 'LV', game_status: 'in_progress', last_updated: '2026-10-25T18:00:00.000Z' };
  const undated = { ...orphan, last_updated: null };
  for (const rows of [[orphan, live], [live, orphan], [undated, live], [live, undated]]) {
    const byTeam = await weekLiveGameStates({ query: async () => ({ rows }) }, { season: 2026, week: 8 });
    assert.equal(byTeam.get('KC'), 'in_progress', `KC, arrival ${rows.map((r) => r.game_status)}`);
    assert.equal(byTeam.get('LV'), 'in_progress', `LV, arrival ${rows.map((r) => r.game_status)}`);
  }
});

test('getLineup runs its projection and bye reads on the transaction connection, not a second pooled one', async (t) => {
  const entries = [
    { id: 1, name: 'Projected Player', position: 'RB', nfl_team: 'MIN', injury_status: null, slot: 'RB', ir_attested: false },
  ];
  const held = { id: 5, current_season: 2026, current_week: 8 };
  const projectionCalls = [];
  t.mock.method(projectionService, 'getWeeklyProjections', async (options) => {
    projectionCalls.push(options);
    return projectionService.toWeeklyProjectionResult({
      projections: new Map([[1, { mean: 10, median: 10, factors: {} }]]),
    });
  });
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: entries.map(({ id }) => ({ player_id: id })) })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
    [/unnest\(\$2::text\[\]\)/, () => ({ rows: [] })], // computeByeWeeks
  ]).install(t);

  await getLineup({ leagueId: 5, userId: 7, week: 8, league: held });

  // A checked-out client carries release(); the pool's default would not be handed in.
  assert.equal(typeof projectionCalls[0].client?.release, 'function', 'the projection read gets the transaction client');
  const byeReads = fake.matching(/unnest\(\$2::text\[\]\)/);
  assert.equal(byeReads.length, 1);
  assert.equal(byeReads[0].via, 'client', 'the bye read runs on the transaction, not a second pooled connection');
  assert.deepEqual(fake.calls.filter((call) => call.via === 'pool'), [], 'getLineup borrows no connection outside its transaction');
  fake.assertClean();
});

// #3377: the world above, with the preview savepoints answered. Every rostered
// player already has a row, so the materialize writes nothing.
function installPreviewWorld(t) {
  const entries = [{ id: 1, name: 'Projected Player', position: 'RB', nfl_team: 'MIN', injury_status: null, slot: 'RB', ir_attested: false }];
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    projections: new Map([[1, { mean: 10, median: 10, factors: {} }]]),
  }));
  return createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({ rows: [{ player_id: 1, position: 'RB' }] })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [{ player_id: 1 }] })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
    [/unnest\(\$2::text\[\]\)/, () => ({ rows: [] })],
    [/^SAVEPOINT lineup_preview$/, () => ({ rows: [] })],
    [/^ROLLBACK TO SAVEPOINT lineup_preview$/, () => ({ rows: [] })],
    [/^RELEASE SAVEPOINT lineup_preview$/, () => ({ rows: [] })],
  ]).install(t);
}

test('getLineup of a later week rolls its materialized rows back (#3377)', async (t) => {
  const fake = installPreviewWorld(t);

  await getLineup({ leagueId: 5, userId: 7, week: 8, league: { id: 5, current_season: 2026, current_week: 7 } });

  const indexOf = (re) => fake.calls.findIndex((call) => re.test(call.text));
  const savepoint = indexOf(/^SAVEPOINT lineup_preview$/);
  const entriesRead = indexOf(/^SELECT "players"\."id"/);
  const rollback = indexOf(/^ROLLBACK TO SAVEPOINT lineup_preview$/);
  assert.equal(fake.matching(/^SAVEPOINT lineup_preview$/).length, 1);
  assert.equal(fake.matching(/^ROLLBACK TO SAVEPOINT lineup_preview$/).length, 1);
  assert.equal(fake.matching(/^RELEASE SAVEPOINT lineup_preview$/).length, 1);
  assert.ok(savepoint < entriesRead && entriesRead < rollback, 'the preview rolls back after the entries are read');
  // The projection is mocked here, so it records no statement: the kickoff read, the first one after it, anchors the order.
  const kickoffRead = indexOf(/^SELECT "nfl_team" FROM "nfl_games"/);
  assert.ok(rollback < kickoffRead, 'the preview rolls back before the projection read (#3377)');
  fake.assertClean();
});

test('getLineup of the current week keeps its materialized rows (#3377)', async (t) => {
  const fake = installPreviewWorld(t);

  await getLineup({ leagueId: 5, userId: 7, week: 8, league: { id: 5, current_season: 2026, current_week: 8 } });

  assert.deepEqual(fake.matching(/SAVEPOINT/), []);
  fake.assertClean();
});

test('getLineup returns league-scored current-week projections and preserves unavailable values', async (t) => {
  const entries = [
    { id: 1, name: 'Projected Player', position: 'RB', nfl_team: null, injury_status: null, slot: 'RB', ir_attested: false },
    { id: 2, name: 'Small Sample', position: 'WR', nfl_team: null, injury_status: null, slot: 'WR', ir_attested: false },
    { id: 3, name: 'No History', position: 'TE', nfl_team: null, injury_status: 'Q', slot: 'IR', ir_attested: true },
  ];
  const spentEntry = {
    spent_player_id: 44,
    name: 'Dropped Starter',
    position: 'QB',
    nfl_team: 'KC',
    injury_status: null,
    injury_detail: null,
    photo_url: null,
    slot: 'QB',
  };
  const projectionCalls = [];
  t.mock.method(projectionService, 'getWeeklyProjections', async (options) => {
    projectionCalls.push(options);
    // Raw Weekly-projection run entries (#1703: `getWeeklyProjections` itself
    // now returns the result object) - mean and median both set to the same
    // value so the Point estimate reads it under either ranking statistic.
    const projections = new Map([
      [1, { mean: 16.25, median: 16.25, factors: {} }],
      [2, { mean: 0, median: 0, factors: {} }],
      [3, { mean: null, median: null, factors: {} }],
      // A spent row joins this same call (#1235, f2) and gets projection,
      // floor and ceiling by the same rule as any other entry.
      [44, { mean: 20, median: 20, p10: 14, p90: 26, factors: {} }],
    ]);
    return projectionService.toWeeklyProjectionResult({ projections });
  });
  const fake = createFakePool([
    // #106: every world here is a LIVE week, so nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 5, current_season: 2026, current_week: 8 }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ id }) => ({ player_id: id })),
    })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [spentEntry] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })], // weekOpponents (#1132, #1235)
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })], // #1235
  ]).install(t);

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });

  assert.deepEqual(projectionCalls, [{
    season: 2026,
    week: 8,
    league: { id: 5, current_season: 2026, current_week: 8 },
    playerIds: [1, 2, 3, 44],
    client: projectionCalls[0].client, // the transaction's client, asserted by the case below
  }]);
  assert.equal(lineup.entries[0].projected_points, 16.25);
  assert.equal(lineup.entries[1].projected_points, 0);
  assert.equal(lineup.entries[2].projected_points, null);
  // The attestation rides along so the client can tell an attested stash
  // from an invalid one (#100).
  assert.equal(lineup.entries[0].ir_attested, false);
  assert.equal(lineup.entries[2].ir_attested, true);
  assert.equal(lineup.entries[0].valid_stash, false);
  assert.equal(lineup.entries[2].valid_stash, true);
  assert.deepEqual(lineup.entries[3], {
    player_id: null,
    id: 44,
    name: 'Dropped Starter',
    position: 'QB',
    nfl_team: 'KC',
    injury_status: null,
    injury_detail: null,
    nfl_roster_status: null,
    photo_url: null,
    slot: 'QB',
    spent: true,
    bye_week: null,
    locked: true,
    onBye: false,
    valid_stash: false,
    opponent: null,
    kickoff: null,
    game_key: null,
    // The Start verdict (spec #2042): nothing in his stored projection
    // holds him back, so he reads recommendable. `unavailable` is not on the wire.
    startVerdict: { outcome: 'recommendable', reason: null, numberTrusted: true },
    // #1329: no game this week (weekOpponents carries no row for him here),
    // so both are null - never a bare undefined.
    line: null,
    weather: null,
    // A spent row joins the one projection read (#1235, f2) and gets
    // projection/floor/ceiling and an Edge line by the same rule as any
    // other entry - here 'none', since he carries no injury, no live game
    // data, and is never the starter side of a bench-above-starter match.
    projected_points: 20,
    projection: 20,
    floor: 14,
    ceiling: 26,
    // #1237: kept on the wire now (previously stripped) as the Ledger row's
    // points cell source; null here since this row carries no week_stats.
    actualPoints: null,
    edge: { kind: 'none', text: null },
    // #1281: rides beside `edge`, independent of which kind won - here null
    // since this row's projection carries no factors at all (`factors: {}`).
    factorExplanation: null,
  });
  fake.assertClean();
});

// #1482: the Cause section's own repro (DK Metcalf/Terry McLaurin, week 2
// 2026) - a starter and a bench player whose mean and median disagree on
// which outprojects the other. `projected_points` (the Point estimate,
// CONTEXT.md's The projection engine - the median under today's shipped
// v3.1 constants, what findBenchAboveStarter's own comparison and the Edge
// line's "Outprojects" text already read) must order them one way even
// though `projection` (the distribution's bare mean, what LedgerRow.jsx
// printed before this ticket) orders them the other way - locking in that
// the read model's own numbers, not just the client's rendering of them,
// are what the ledger row and its Edge line agree on.
test('getLineup: a bench-above-starter Edge line follows the Point estimate even when the mean disagrees (#1482)', async (t) => {
  const entries = [
    { id: 1, name: 'DK Metcalf', position: 'WR', nfl_team: 'SEA', injury_status: null, injury_detail: null, slot: 'FLEX', ir_attested: false },
    { id: 2, name: 'Terry McLaurin', position: 'WR', nfl_team: 'WAS', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    // The starter's mean (9.03) beats the bench's mean (7.37), but the
    // starter's median (8.21) is BELOW the bench's median (10.06) - the
    // exact skew the issue's Cause section measured (run 9525, free_baseline_v3.1).
    projections: new Map([
      [1, { mean: 9.03, median: 8.21, p10: 5, p90: 12, factors: {} }],
      [2, { mean: 7.37, median: 10.06, p10: 6, p90: 14, factors: {} }],
    ]),
  }));
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 5, current_season: 2026, current_week: 8 }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ id }) => ({ player_id: id })),
    })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: [] })], // computeByeWeeks
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
  ]).install(t);

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.equal(byId.get(1).projected_points, 8.21, "the starter's Point estimate (the median, under v3.1)");
  assert.equal(byId.get(1).projection, 9.03, "the starter's mean, for comparison - higher than the bench's mean");
  assert.equal(byId.get(2).projected_points, 10.06, "the bench player's Point estimate - higher than the starter's");
  assert.equal(byId.get(2).projection, 7.37, "the bench player's mean - lower than the starter's mean");
  // The read model's Edge line already reasons from the Point estimate
  // (unchanged by this ticket): the bench player's Point estimate
  // outprojects the starter's, so he gets the "Outprojects" chip, even
  // though his mean does not.
  assert.deepEqual(byId.get(2).edge, { kind: 'bench-above-starter', text: 'Outprojects DK Metcalf at FLEX' });
  fake.assertClean();
});

// #1776: the Lineup wire says which entries are a Position-baseline projection
// (CONTEXT.md; the Weekly projection result's `positionBaselineFor`, #1775),
// so the client can read "no history" without holding a copy of the verdict.
const POSITION_BASELINE_FACTORS = { dataQuality: { reasons: ['position baseline'] } };

// ADR 0061: availability facts are the run's stored Availability input
// (`factors.availability`), never the lineup row's own.
const OUT = { available: false, activeProbability: 0, reason: 'out', status: 'O' };
const BYE = { available: false, activeProbability: 0, reason: 'bye', status: null };
const NO_TEAM = { available: false, activeProbability: 0, reason: 'no_team', status: null };
const PRACTICE_SQUAD = { available: false, activeProbability: 0, reason: 'practice_squad', status: null };
const stored = (status) => ({ available: true, activeProbability: null, reason: null, status });

function installPositionBaselineWorld(t, { entries, projections, backupIds, byeRows = [] }) {
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    projections, backupIds,
  }));
  return createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 5, current_season: 2026, current_week: 8 }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ id }) => ({ player_id: id })),
    })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: byeRows })], // computeByeWeeks
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
  ]).install(t);
}

test('getLineup: each entry carries a startVerdict, Unavailable winning over Position-baseline (#1776, spec #2042)', async (t) => {
  const entries = [
    { id: 1, name: 'Evidenced', position: 'QB', nfl_team: 'KC', injury_status: null, injury_detail: null, slot: 'QB', ir_attested: false },
    { id: 2, name: 'Backup QB', position: 'QB', nfl_team: 'ARI', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 3, name: 'Doubtful Backup', position: 'QB', nfl_team: 'LV', injury_status: 'D', injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 4, name: 'Out Backup', position: 'QB', nfl_team: 'PIT', injury_status: 'O', injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 5, name: 'Teamless Backup', position: 'QB', nfl_team: null, injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  const fake = installPositionBaselineWorld(t, {
    entries,
    projections: new Map([
      [1, { mean: 20, median: 20, factors: {} }],
      [2, { mean: 15.37, median: 15.37, factors: POSITION_BASELINE_FACTORS }],
      [3, { mean: 15.37, median: 15.37, factors: { ...POSITION_BASELINE_FACTORS, availability: stored('D') } }],
      [4, { mean: 15.37, median: 15.37, factors: { ...POSITION_BASELINE_FACTORS, availability: OUT } }],
      [5, { mean: 15.37, median: 15.37, factors: { ...POSITION_BASELINE_FACTORS, availability: NO_TEAM } }],
    ]),
  });

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.deepEqual(byId.get(1).startVerdict, { outcome: 'recommendable', reason: null, numberTrusted: true }, 'an evidenced player is not Position-baseline');
  assert.deepEqual(byId.get(2).startVerdict, { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, 'Position-baseline is not an Unavailable reason');
  assert.equal(byId.get(3).startVerdict.reason, 'no_history', 'a Doubtful Position-baseline player is still flagged');
  assert.deepEqual(byId.get(4).startVerdict, { outcome: 'unavailable', reason: 'out', numberTrusted: true }, 'Out wins over Position-baseline');
  assert.deepEqual(byId.get(5).startVerdict, { outcome: 'unavailable', reason: 'no_team', numberTrusted: true }, 'No NFL team wins over Position-baseline');
  for (const entry of lineup.entries) {
    assert.equal('unavailable' in entry, false, 'the wire states the verdict as startVerdict alone');
    assert.equal('positionBaseline' in entry, false);
    assert.equal('backup' in entry, false);
  }
  fake.assertClean();
});

test('getLineup: no bench-above-starter Edge line names a Position-baseline player on either side (#1776)', async (t) => {
  const entries = [
    { id: 1, name: 'Real Starter', position: 'QB', nfl_team: 'KC', injury_status: null, injury_detail: null, slot: 'QB', ir_attested: false },
    { id: 2, name: 'Baseline Bench', position: 'QB', nfl_team: 'ARI', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 3, name: 'Baseline Starter', position: 'RB', nfl_team: 'DAL', injury_status: null, injury_detail: null, slot: 'RB', ir_attested: false },
    { id: 4, name: 'Real Bench', position: 'RB', nfl_team: 'GB', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 5, name: 'Real Starter Two', position: 'WR', nfl_team: 'SEA', injury_status: null, injury_detail: null, slot: 'WR', ir_attested: false },
    { id: 6, name: 'Real Bench Two', position: 'WR', nfl_team: 'WAS', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  const fake = installPositionBaselineWorld(t, {
    entries,
    projections: new Map([
      [1, { mean: 12, median: 12, factors: {} }],
      // The bench Position-baseline number is higher than the starter's.
      [2, { mean: 15.37, median: 15.37, factors: POSITION_BASELINE_FACTORS }],
      // The starter is Position-baseline; the evidenced bench player is higher.
      [3, { mean: 8, median: 8, factors: POSITION_BASELINE_FACTORS }],
      [4, { mean: 11, median: 11, factors: {} }],
      // Control: two evidenced players still get the comparison.
      [5, { mean: 9, median: 9, factors: {} }],
      [6, { mean: 10, median: 10, factors: {} }],
    ]),
  });

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.equal(byId.get(2).edge.kind, 'none', 'a Position-baseline bench player outprojects nobody');
  assert.equal(byId.get(4).edge.kind, 'none', 'nobody is outprojected off a Position-baseline starter');
  assert.deepEqual(byId.get(6).edge, { kind: 'bench-above-starter', text: 'Outprojects Real Starter Two at WR' });
  fake.assertClean();
});

test('getLineup: a bench player on a bye this week never Outprojects a starter, and nobody Outprojects a starter on a bye (CONTEXT.md, Unavailable)', async (t) => {
  const week = 8;
  const entries = [
    { id: 1, name: 'Omarion Hampton', position: 'RB', nfl_team: 'LAC', injury_status: null, injury_detail: null, slot: 'RB', ir_attested: false },
    { id: 2, name: 'Chuba Hubbard', position: 'RB', nfl_team: 'CAR', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 3, name: 'Bye Starter', position: 'WR', nfl_team: 'CAR', injury_status: null, injury_detail: null, slot: 'WR', ir_attested: false },
    { id: 4, name: 'Healthy Bench', position: 'WR', nfl_team: 'LAC', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  // The run stores CAR's players on bye this week (ADR 0061: the Start verdict
  // is the read's, not a fact of the lineup row).
  const fake = installPositionBaselineWorld(t, {
    entries,
    projections: new Map([
      [1, { mean: 11, median: 11, factors: {} }],
      // The engine's own number for a bye player is higher than the starter's.
      [2, { mean: 14, median: 14, factors: { availability: BYE } }],
      [3, { mean: 9, median: 9, factors: { availability: BYE } }],
      [4, { mean: 12, median: 12, factors: {} }],
    ]),
  });

  const lineup = await getLineup({ leagueId: 5, userId: 7, week });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.equal(byId.get(2).startVerdict.reason, 'bye');
  assert.equal(byId.get(2).edge.kind, 'none', 'a bench player on a bye outprojects nobody');
  assert.equal(byId.get(3).startVerdict.reason, 'bye');
  assert.equal(byId.get(4).edge.kind, 'none', 'nobody is outprojected off a starter on a bye');
  fake.assertClean();
});

test('getLineup: a Backup quarterback keeps his number and no bench-above-starter Edge line names him on either side (ADR 0057)', async (t) => {
  const entries = [
    { id: 1, name: 'Starter QB', position: 'QB', nfl_team: 'KC', injury_status: null, injury_detail: null, slot: 'QB', ir_attested: false },
    { id: 2, name: 'Keenum', position: 'QB', nfl_team: 'CHI', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 3, name: 'Real Starter Two', position: 'WR', nfl_team: 'SEA', injury_status: null, injury_detail: null, slot: 'WR', ir_attested: false },
    { id: 4, name: 'Real Bench Two', position: 'WR', nfl_team: 'WAS', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  const fake = installPositionBaselineWorld(t, {
    entries,
    projections: new Map([
      [1, { mean: 12, median: 12, factors: {} }],
      [2, { mean: 20.25, median: 20.25, factors: {} }],
      [3, { mean: 9, median: 9, factors: {} }],
      [4, { mean: 10, median: 10, factors: {} }],
    ]),
    backupIds: new Set([2]),
  });

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.deepEqual(byId.get(2).startVerdict, { outcome: 'not_recommended', reason: 'backup', numberTrusted: false }, 'Backup is not an Unavailable reason');
  assert.equal(byId.get(2).projected_points, 20.25, 'his number stays');
  assert.equal(byId.get(1).startVerdict.reason, null);
  assert.equal(byId.get(2).edge.kind, 'none', 'a Backup quarterback outprojects nobody');
  assert.deepEqual(byId.get(4).edge, { kind: 'bench-above-starter', text: 'Outprojects Real Starter Two at WR' });
  fake.assertClean();
});

// Start verdict (spec #2042, #2044): the Edge line gates on the verdict. A run
// that stored a Position-baseline rookie IR (cached before he was activated)
// reads Unavailable, and the Edge line never compares him. A QB who is both
// Position-baseline and Backup reads `backup` (ADR 0057, amended 2026-10-07).
test('getLineup: a stale-IR Position-baseline bench rookie is never bench-above-starter, and a QB who is both rides as backup (#2044)', async (t) => {
  const entries = [
    { id: 1, name: 'Starter QB', position: 'QB', nfl_team: 'KC', injury_status: null, injury_detail: null, slot: 'QB', ir_attested: false },
    { id: 2, name: 'Stale IR Rookie', position: 'QB', nfl_team: 'ARI', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 3, name: 'Both QB', position: 'QB', nfl_team: 'CHI', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  const fake = installPositionBaselineWorld(t, {
    entries,
    projections: new Map([
      [1, { mean: 12, median: 12, factors: {} }],
      [2, {
        mean: 15.37,
        median: 15.37,
        factors: { availability: { available: false, status: 'IR', reason: 'ir' }, dataQuality: { reasons: ['position baseline'] } },
      }],
      [3, { mean: 15.37, median: 15.37, factors: POSITION_BASELINE_FACTORS }],
    ]),
    backupIds: new Set([3]),
  });

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.notEqual(byId.get(2).edge.kind, 'bench-above-starter', 'a stored-Unavailable rookie outprojects nobody');
  // The run is the one producer (ADR 0061): its Unavailable verdict is the row's.
  assert.deepEqual(byId.get(2).startVerdict, { outcome: 'unavailable', reason: 'ir', numberTrusted: true });
  assert.equal(byId.get(3).startVerdict.reason, 'backup');
  assert.equal(byId.get(3).edge.kind, 'none', 'the QB who is both outprojects nobody');
  fake.assertClean();
});

test("an injured player still carries the largest Factor's explanation, independent of which Edge kind won (#1281)", async (t) => {
  const entries = [
    { id: 1, name: 'Edge Case', position: 'WR', nfl_team: 'MIN', injury_status: 'Q', injury_detail: null, slot: 'WR', ir_attested: false },
  ];
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    projections: new Map([
      [1, {
        mean: 12,
        median: 12,
        p10: 8,
        p90: 16,
        factors: { opponent: { available: true, pointsContribution: 2 } },
      }],
    ]),
  }));
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 5, current_season: 2026, current_week: 8 }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ id }) => ({ player_id: id })),
    })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2 AND "kickoff_at"/, () => ({ rows: [] })], // kickedOffTeams
    [/FROM "nfl_games" "ng"/, () => ({ rows: [] })], // computeByeWeeks
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
  ]).install(t);

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });

  // The injury designation wins the Edge line (first-match-wins, #1235's
  // priority order, unchanged by this ticket)...
  assert.deepEqual(lineup.entries[0].edge, { kind: 'injury', text: 'questionable' });
  // ...but the Factor explanation is computed independent of which kind won,
  // from the SAME factorEdgeText(factors) call, so both can render together
  // on the Decision card.
  assert.equal(lineup.entries[0].factorExplanation, 'Matchup +2');
  fake.assertClean();
});

test("getLineup carries each entry's week opponent, DEF units included, absent for a bye (#1132), folded to a Team code (#1136)", async (t) => {
  const entries = [
    { id: 1, name: 'Justin Jefferson', position: 'WR', nfl_team: 'MIN', injury_status: null, slot: 'WR', ir_attested: false },
    // A DEF unit's nfl_team is a full team name, not the schedule's Tank01
    // code (ADR 0011); the join must fold it the same way the kickoff and
    // bye lookups already do.
    { id: 2, name: 'Denver Broncos', position: 'DEF', nfl_team: 'Denver Broncos', injury_status: null, slot: 'DEF', ir_attested: false },
    // BUF has no row in the week's schedule below: a bye, or an unsynced
    // slate, and never a stale week's opponent or an empty string.
    { id: 3, name: 'Stefon Diggs', position: 'WR', nfl_team: 'BUF', injury_status: null, slot: 'BENCH', ir_attested: false },
    { id: 4, name: 'Bench Viking', position: 'RB', nfl_team: 'MIN', injury_status: null, slot: 'BENCH', ir_attested: false },
    // MIA's opponent this week is Washington, raw-coded WSH in the schedule
    // row below. Red-tell (#1136): removing the fold on weekOpponents' value
    // turns exactly this assertion red, leaving it 'WSH' instead of 'WAS'.
    { id: 5, name: 'Miami Guy', position: 'WR', nfl_team: 'MIA', injury_status: null, slot: 'BENCH', ir_attested: false },
  ];
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    projections: new Map(),
  }));
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 5, current_season: 2026, current_week: 8 }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ id, position }) => ({ player_id: id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ id }) => ({ player_id: id })),
    })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: [] })],
    // weekOpponents (#1132, #1235): one row per team with a game that week, no BUF row.
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({
      rows: [
        { nfl_team: 'MIN', opponent: 'GB', kickoff_at: '2026-11-01T18:00:00Z', game_key: 'MIN-GB', roof: 'outdoor', home_away: 'home' },
        { nfl_team: 'DEN', opponent: 'KC', kickoff_at: '2026-11-01T18:00:00Z', game_key: 'DEN-KC', roof: 'outdoor', home_away: 'away' },
        { nfl_team: 'MIA', opponent: 'WSH', kickoff_at: '2026-11-01T18:00:00Z', game_key: 'MIA-WSH', roof: 'outdoor', home_away: 'home' },
      ],
    })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })], // #1235
    // #1329: no odds provider is installed in this test, so getWeeklyOdds is
    // never called; weekWeather still runs once for the three game keys
    // above, with nothing to report.
    [/^SELECT DISTINCT ON \("game_key"\).*FROM "game_weather_snapshots"/, () => ({ rows: [] })],
  ]).install(t);

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.equal(byId.get(1).opponent, 'GB', "a starter whose team has a game row carries that row's opponent");
  assert.equal(byId.get(2).opponent, 'KC', 'a DEF unit named by full team name resolves the same way');
  assert.equal(byId.get(3).opponent, null, 'a team with no row that week carries opponent: null');
  assert.equal(byId.get(4).opponent, 'GB', 'bench entries carry it too');
  assert.equal(byId.get(5).opponent, 'WAS', "a raw-coded WSH opponent value folds to WAS, never the schedule's own spelling");
  assert.equal(byId.get(1).game_key, 'MIN-GB', 'the game key rides the same schedule read');
  assert.equal(byId.get(3).kickoff, null, 'a team with no row that week carries kickoff: null too');
  assert.equal(
    fake.matching(/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/).length,
    1,
    'one schedule read for the opponent/kickoff/game-key join, not one per entry'
  );
  fake.assertClean();
});

function installSetLineupWorld(t, injuryDesignation, {
  slot = 'BENCH',
  extraEntries = [],
  lockedTeams = [],
  irAttested = false,
  leagueOverrides = {},
} = {}) {
  const entries = [{
    player_id: 1,
    name: 'Test Runner',
    position: 'RB',
    nfl_team: 'MIN',
    injury_status: injuryDesignation,
    slot,
    ir_attested: irAttested,
  }, ...extraEntries];
  return createFakePool([
    // #106: every world here is a LIVE week, so nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 5,
        current_season: 2026,
        current_week: 8,
        roster_slots: DEFAULT_ROSTER_SLOTS,
        bench_slots: 5,
        ir_slots: 1,
        ...leagueOverrides,
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ player_id }) => ({ player_id })),
    })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({ rows: entries.map((entry) => ({ ...entry })) })],
    // No surviving as-played rows in this world (#627).
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({
      rows: lockedTeams.map((nfl_team) => ({ nfl_team })),
    })],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);
}

async function firstWeekLineupSwap(t, { preexistingBench = false, lockedTeams = [], expectPartialRepair = false } = {}) {
  const rosterSlots = [
    { key: 'QB', label: 'QB', count: 1, eligiblePositions: ['QB'] },
    { key: 'RB', label: 'RB', count: 2, eligiblePositions: ['RB'] },
    { key: 'WR', label: 'WR', count: 2, eligiblePositions: ['WR'] },
    { key: 'TE', label: 'TE', count: 1, eligiblePositions: ['TE'] },
    { key: 'FLEX', label: 'FLEX', count: 1, eligiblePositions: ['RB', 'WR', 'TE'] },
    { key: 'DEF', label: 'DEF', count: 1, eligiblePositions: ['DEF'] },
  ];
  const entries = [
    ['QB', 'MIN'], ['RB', 'MIN'], ['RB', 'MIN'], ['WR', 'MIN'], ['WR', 'MIN'], ['TE', 'MIN'],
    ['RB', 'MIN'], ['DEF', 'MIN'], ['WR', 'KC'], ['RB', 'KC'], ['WR', 'KC'], ['RB', 'KC'],
    ['TE', 'KC'], ['QB', 'KC'],
  ].map(([position, nfl_team], index) => ({
    player_id: index + 1,
    name: `Player ${index + 1}`,
    position,
    nfl_team,
    injury_status: null,
    ir_attested: false,
  }));
  const slots = new Map(preexistingBench
    ? entries.map(({ player_id }) => [player_id, 'BENCH'])
    : []);
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{
      id: 5,
      current_season: 2026,
      current_week: 8,
      roster_slots: rosterSlots,
      bench_slots: 6,
      ir_slots: 0,
    }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: Array.from(slots, ([player_id]) => ({ player_id })),
    })],
    [/^SELECT "player_id", "slot", "ir_attested" FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^INSERT INTO "lineup_entries"/, (text, params) => {
      slots.set(params[2], params[5]);
      return { rows: [] };
    }],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({
      rows: entries.map((entry) => ({ ...entry, slot: slots.get(entry.player_id) })),
    })],
    // No surviving as-played rows in this world (#627).
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: lockedTeams.map((nfl_team) => ({ nfl_team })) })],
    [/^UPDATE "lineup_entries" SET "slot"/, (text, params) => {
      slots.set(params[4], params[0]);
      return { rows: [] };
    }],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);

  const result = await setLineup({
    leagueId: 5,
    userId: 7,
    week: 8,
    moves: [{ playerId: 9, slot: 'WR' }, { playerId: 4, slot: 'BENCH' }],
  });
  if (expectPartialRepair) {
    // Recovery still never starts a locked player: every MIN player stays
    // exactly where kickoff found them, on the bench. But the save is no
    // longer refused outright for the bench overflow it INHERITED (the
    // all-bench wedge): the unlocked KC players land in the slots they can
    // fill and the surplus stays benched.
    for (const entry of entries.filter((e) => e.nfl_team === 'MIN')) {
      assert.equal(slots.get(entry.player_id), 'BENCH');
    }
    assert.equal(slots.get(9), 'WR');
    assert.equal([...slots.values()].filter((slot) => slot === 'BENCH').length, 8);
    fake.assertClean();
    return;
  }

  assert.equal(result.updated, preexistingBench ? 9 : 2);
  assert.equal([...slots.values()].filter((slot) => slot === 'BENCH').length, 6);
  assert.equal(slots.get(9), 'WR');
  assert.equal(slots.get(4), 'BENCH');
  fake.assertClean();
}

test('setLineup materializes a legal first-week lineup before a manager swap', async (t) => {
  await firstWeekLineupSwap(t);
});

test('setLineup repairs an already-materialized all-bench lineup before a manager swap', async (t) => {
  await firstWeekLineupSwap(t, { preexistingBench: true });
});

test('setLineup recovery never starts players whose games have already kicked off', async (t) => {
  await firstWeekLineupSwap(t, {
    preexistingBench: true,
    lockedTeams: ['MIN'],
    expectPartialRepair: true,
  });
});

/**
 * The MinneApple wedge (league 137, 2026 week 1). A draft can build a roster
 * that cannot fill every starting slot — six QBs and no TE — so after the
 * all-bench materialization the repair seats only 8 of 9 starters and 7
 * players remain on a 6-slot bench. An absolute cap then rejected EVERY save
 * ("too many players at BENCH (7/6)"), rolled back the repair with it, and
 * wedged the team permanently. The cap is now "no worse than before": a save
 * is refused only for overflow it creates.
 */
function installOverBenchedWorld(t, { positions, slotsByIndex = null }) {
  const slots = new Map(positions.map((_, i) => [i + 1, slotsByIndex ? slotsByIndex[i] : 'BENCH']));
  const entries = positions.map((position, i) => ({
    player_id: i + 1,
    name: `Player ${i + 1}`,
    position,
    nfl_team: 'MIN',
    injury_status: null,
    ir_attested: false,
  }));
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{
      id: 137,
      current_season: 2026,
      current_week: 1,
      roster_slots: DEFAULT_ROSTER_SLOTS,
      bench_slots: 6,
      ir_slots: 1,
      best_ball: false,
    }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 249 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ player_id }) => ({ player_id })),
    })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({
      rows: entries.map((entry) => ({ ...entry, slot: slots.get(entry.player_id) })),
    })],
    // No surviving as-played rows in this world (#627).
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^UPDATE "lineup_entries" SET "slot"/, (text, params) => {
      slots.set(params[4], params[0]);
      return { rows: [] };
    }],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);
  return { fake, slots };
}

// Team 249's real mix: 15 players, no TE, so only 8 of 9 starting slots are
// fillable and one player can never leave the bench.
const NO_TE_ROSTER = [
  'QB', 'QB', 'QB', 'QB', 'QB', 'QB',
  'RB', 'RB', 'RB',
  'WR', 'WR', 'WR', 'WR',
  'K',
  'DEF',
];

test('setLineup unwedges an all-bench roster that cannot fill every starting slot', async (t) => {
  const { fake, slots } = installOverBenchedWorld(t, { positions: NO_TE_ROSTER });

  const result = await setLineup({
    leagueId: 137,
    userId: 7,
    week: 1,
    moves: [{ playerId: 1, slot: 'QB' }],
  });

  assert.ok(result.updated >= 1);
  assert.equal(slots.get(1), 'QB');
  // The repair filled the 8 fillable slots; the inherited seventh bench
  // player is tolerated, not rejected.
  assert.equal([...slots.values()].filter((slot) => slot === 'BENCH').length, 7);
  assert.equal([...slots.values()].filter((slot) => slot === 'TE').length, 0);
  fake.assertClean();
});

test('setLineup allows a count-neutral swap on an over-benched lineup', async (t) => {
  // Same roster, starters already set as far as they can be: 7 on the bench.
  const slotsByIndex = ['QB', 'BENCH', 'BENCH', 'BENCH', 'BENCH', 'BENCH',
    'RB', 'RB', 'FLEX', 'WR', 'WR', 'BENCH', 'BENCH', 'K', 'DEF'];
  const { fake, slots } = installOverBenchedWorld(t, { positions: NO_TE_ROSTER, slotsByIndex });

  const result = await setLineup({
    leagueId: 137,
    userId: 7,
    week: 1,
    moves: [{ playerId: 1, slot: 'BENCH' }, { playerId: 2, slot: 'QB' }],
  });

  assert.equal(result.updated, 2);
  assert.equal(slots.get(1), 'BENCH');
  assert.equal(slots.get(2), 'QB');
  fake.assertClean();
});

test('setLineup accepts a reduced move list: one swap of several advised, the dismissed pair left as it was (#1851)', async (t) => {
  const slotsByIndex = ['QB', 'BENCH', 'BENCH', 'BENCH', 'BENCH', 'BENCH',
    'RB', 'RB', 'FLEX', 'WR', 'WR', 'BENCH', 'BENCH', 'K', 'DEF'];
  const { fake, slots } = installOverBenchedWorld(t, { positions: NO_TE_ROSTER, slotsByIndex });

  // The advice named two swaps (QB 1 <-> 2 and WR 10 <-> 13); the manager
  // dismissed the QB one, so Apply sends only the WR pair's two moves.
  const result = await setLineup({
    leagueId: 137,
    userId: 7,
    week: 1,
    moves: [{ playerId: 13, slot: 'WR' }, { playerId: 10, slot: 'BENCH' }],
  });

  assert.equal(result.updated, 2);
  assert.equal(slots.get(13), 'WR');
  assert.equal(slots.get(10), 'BENCH');
  assert.equal(slots.get(1), 'QB', 'the dismissed starter keeps his slot');
  assert.equal(slots.get(2), 'BENCH', 'the dismissed bench player keeps his slot');
  fake.assertClean();
});

test('setLineup still refuses a move that worsens inherited bench overflow', async (t) => {
  const slotsByIndex = ['QB', 'BENCH', 'BENCH', 'BENCH', 'BENCH', 'BENCH',
    'RB', 'RB', 'FLEX', 'WR', 'WR', 'BENCH', 'BENCH', 'K', 'DEF'];
  const { fake, slots } = installOverBenchedWorld(t, { positions: NO_TE_ROSTER, slotsByIndex });

  // Benching the K with no replacement takes the bench from 7 to 8: that
  // overflow is NEW, so the absolute message still names the real cap.
  await assert.rejects(
    setLineup({ leagueId: 137, userId: 7, week: 1, moves: [{ playerId: 14, slot: 'BENCH' }] }),
    (error) => error.statusCode === 400 && /too many players at BENCH \(8\/6\)/.test(error.message)
  );

  assert.equal(slots.get(14), 'K');
  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('validateLineup with a baseline forgives inherited overflow and nothing else', () => {
  const settings = { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 1, irSlots: 1 };
  const bench = (playerId) => ({ playerId, position: 'RB', slot: 'BENCH' });
  const overBenched = [bench(1), bench(2), bench(3)];

  // Absolute without a baseline, and against a legal baseline.
  assert.match(validateLineup(overBenched, settings)[0], /too many players at BENCH \(3\/1\)/);
  assert.match(
    validateLineup(overBenched, { ...settings, baseline: [bench(1)] })[0],
    /too many players at BENCH \(3\/1\)/
  );
  // No worse than an already-overflowing baseline: legal.
  assert.deepEqual(validateLineup(overBenched, { ...settings, baseline: overBenched }), []);
  // Improving on the baseline is legal too.
  assert.deepEqual(
    validateLineup([bench(1), bench(2)], { ...settings, baseline: overBenched }),
    []
  );
  // Eligibility is never forgiven, whatever the baseline held.
  const badSlot = [{ playerId: 1, position: 'QB', slot: 'RB' }];
  assert.match(
    validateLineup(badSlot, { ...settings, baseline: badSlot })[0],
    /a QB cannot start at RB/
  );
  // A STARTING slot is never forgiven either, even against a baseline that
  // already overflows it: starters score, so an inherited second QB must
  // stay a loud error (an unvalidated write path can plant one - see #621),
  // never a tolerated state that quietly doubles a slot's points.
  const twoQbs = [
    { playerId: 1, position: 'QB', slot: 'QB' },
    { playerId: 2, position: 'QB', slot: 'QB' },
  ];
  assert.match(
    validateLineup(twoQbs, { ...settings, baseline: twoQbs })[0],
    /too many players at QB \(2\/1\)/
  );
  // IR is forgiven like BENCH: an inherited double stash never scores.
  const twoIr = [
    { playerId: 1, position: 'RB', slot: 'IR' },
    { playerId: 2, position: 'RB', slot: 'IR' },
  ];
  assert.deepEqual(validateLineup(twoIr, { ...settings, baseline: twoIr }), []);
});

/**
 * #274: every setLineup refusal must prove the slot never moved, not just that
 * the caller was told no. All of setLineup's refusals throw INSIDE the
 * transaction, so the ROLLBACK erases the evidence and the thrown error is
 * identical whether the guard sat above the write or below it.
 *
 * The seam is the UPDATE, deliberately, and not the INSERT: materializeLineup
 * copies rows forward BEFORE the guards run, so an INSERT count of zero would
 * be asserting the wrong thing and would fail on the correct build. The
 * UPDATE at lineup.service.js:807 (the slot save) and :819 (the later-week
 * attestation sweep) are the writes a refusal must not reach.
 *
 * The world above answers that UPDATE with a live handler, so a zero here is
 * an observation rather than a fixture that happened to omit it.
 */
const assertNoSlotWrite = (fake) => assert.equal(
  fake.matching(/^UPDATE "lineup_entries"/).length,
  0,
  'the refused save moved no slot'
);

test('setLineup accepts placing an IR-eligible player in an available IR slot', async (t) => {
  const fake = installSetLineupWorld(t, 'IR');

  const result = await setLineup({
    leagueId: 5,
    userId: 7,
    week: 8,
    moves: [{ playerId: 1, slot: 'IR' }],
  });

  assert.equal(result.updated, 1);
  fake.assertClean();
});

test('setLineup does not cap the best-ball player pool at the bench slot count', async (t) => {
  const extraEntries = Array.from({ length: 6 }, (_, index) => ({
    player_id: index + 2,
    name: `Best Ball Player ${index + 2}`,
    position: 'RB',
    nfl_team: `TEAM-${index + 2}`,
    injury_status: null,
    slot: 'BENCH',
  }));
  const fake = installSetLineupWorld(t, 'IR', {
    extraEntries,
    leagueOverrides: { best_ball: true },
  });

  const result = await setLineup({
    leagueId: 5,
    userId: 7,
    week: 8,
    moves: [{ playerId: 1, slot: 'IR' }],
  });

  assert.equal(result.updated, 1);
  fake.assertClean();
});

test('setLineup keeps a recovered best-ball stash locked after kickoff', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', {
    slot: 'IR',
    lockedTeams: ['MIN'],
    leagueOverrides: { best_ball: true },
  });

  await assert.rejects(
    setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 1, slot: 'BENCH' }] }),
    { statusCode: 409, code: 'LINEUP_LOCKED' }
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('setLineup rejects a save that leaves a non-IR-eligible player stashed', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', {
    slot: 'IR',
    extraEntries: [{
      player_id: 2,
      name: 'Other Quarterback',
      position: 'QB',
      nfl_team: 'KC',
      injury_status: null,
      slot: 'BENCH',
    }],
  });

  await assert.rejects(
    setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 2, slot: 'QB' }] }),
    (error) => error.statusCode === 400
      && /Test Runner/.test(error.message)
      && /current injury designation: questionable/.test(error.message)
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('setLineup lets a locked stale stash leave IR when the league has no bench slots', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', {
    slot: 'IR',
    lockedTeams: ['MIN'],
    leagueOverrides: { bench_slots: 0 },
  });

  const result = await setLineup({
    leagueId: 5,
    userId: 7,
    week: 8,
    moves: [{ playerId: 1, slot: 'BENCH' }],
  });

  assert.equal(result.updated, 1);
  fake.assertClean();
});

// #1480 (Winsconsota "Jesus 1", 2026-09-15): a full bench plus a stale stash
// wedged the team. Moving the occupant to BENCH refused "too many players at
// BENCH (8/7)", and every other save refused "cannot remain in IR", so no
// single save was legal and the only way out was a drop the page never
// named. The resolving move is now forgiven one bench seat for the occupant
// himself: an inherited overflow of one, which validateLineup's own rule
// already tolerates on every later save.
test('setLineup cannot launder zero-bench recovery into an ordinary bench slot', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', {
    slot: 'IR',
    leagueOverrides: { bench_slots: 0 },
    extraEntries: [{
      player_id: 2,
      name: 'Starting Runner',
      position: 'RB',
      nfl_team: 'KC',
      injury_status: null,
      slot: 'RB',
      ir_attested: false,
    }],
  });

  await assert.rejects(
    setLineup({
      leagueId: 5,
      userId: 7,
      week: 8,
      moves: [
        { playerId: 1, slot: 'BENCH' },
        { playerId: 1, slot: 'RB' },
        { playerId: 2, slot: 'BENCH' },
      ],
    }),
    (error) => error.statusCode === 400 && /too many players at BENCH \(1\/0\)/.test(error.message)
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('setLineup keeps the lock for an attested stash after kickoff', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', {
    slot: 'IR',
    lockedTeams: ['MIN'],
    irAttested: true,
  });

  await assert.rejects(
    setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 1, slot: 'BENCH' }] }),
    { statusCode: 409, code: 'LINEUP_LOCKED' }
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('setLineup derives a stale stash after weekly slot carry-forward', async (t) => {
  const entries = [
    {
      player_id: 1,
      name: 'Recovered Runner',
      position: 'RB',
      nfl_team: 'MIN',
      injury_status: 'Q',
      previousSlot: 'IR',
    },
    {
      player_id: 2,
      name: 'Other Quarterback',
      position: 'QB',
      nfl_team: 'KC',
      injury_status: null,
      previousSlot: 'BENCH',
    },
  ];
  const currentSlots = new Map();
  const fake = createFakePool([
    // #106: every world here is a LIVE week, so nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 5,
        current_season: 2026,
        current_week: 9,
        roster_slots: DEFAULT_ROSTER_SLOTS,
        bench_slots: 5,
        ir_slots: 1,
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "slot", "ir_attested" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ player_id, previousSlot }) => ({ player_id, slot: previousSlot, ir_attested: false })),
    })],
    [/^INSERT INTO "lineup_entries"/, (text, params) => {
      currentSlots.set(params[2], params[5]);
      return { rows: [] };
    }],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({
      rows: entries.map(({ previousSlot, ...entry }) => ({
        ...entry,
        slot: currentSlots.get(entry.player_id),
      })),
    })],
    // No surviving as-played rows in this world (#627).
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);

  await assert.rejects(
    setLineup({ leagueId: 5, userId: 7, week: 9, moves: [{ playerId: 2, slot: 'QB' }] }),
    (error) => error.statusCode === 400
      && /Recovered Runner/.test(error.message)
      && /current injury designation: questionable/.test(error.message)
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('a full roster resolves by dropping a bench player before activating the stale stash', async (t) => {
  const entries = [
    {
      player_id: 1,
      name: 'Recovered Runner',
      position: 'RB',
      nfl_team: 'MIN',
      injury_status: 'Q',
      slot: 'IR',
    },
    {
      player_id: 2,
      name: 'Bench Receiver',
      position: 'WR',
      nfl_team: 'KC',
      injury_status: null,
      slot: 'BENCH',
    },
  ];
  const rosteredPlayerIds = new Set(entries.map(({ player_id }) => player_id));
  const fake = createFakePool([
    // #106: every world here is a LIVE week, so nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    // The #962 write gate on the drop, League then Team, with its own explicit
    // column lists. Neither shape matcher below is blind enough to answer them
    // correctly - the gate refuses a League row that cannot answer the freeze.
    [/^SELECT "id", "transactions_locked",.* FROM "leagues" WHERE "id" = \$1$/, () => ({
      rows: [{ id: 5, transactions_locked: false }],
    })],
    [/^SELECT "id", "locked" FROM "teams" WHERE "id" = \$1 FOR UPDATE/, () => ({
      rows: [{ id: 10, locked: false }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10, locked: false }] })],
    [/^DELETE FROM "team_players"/, (text, params) => {
      const deleted = rosteredPlayerIds.delete(params[1]);
      return { rows: deleted ? [{ id: 99 }] : [], rowCount: deleted ? 1 : 0 };
    }],
    [/^SELECT "id", "waiver_period_hours"/, () => ({
      rows: [{ id: 5, waiver_period_hours: 24, current_season: 2026, current_week: 8 }],
    })],
    // The dropped player's lineup rows follow his roster row out (#197): he
    // is a KC bench player and only MIN has kicked off, so the current week
    // goes too. Nothing here depends on which rows went - the drop is a
    // fixture for the stash activation that follows it.
    [/^SELECT "slot", "ir_attested" FROM "lineup_entries"/, () => ({
      rows: [{ slot: 'BENCH', ir_attested: false }],
    })],
    [/^SELECT "nfl_team" FROM "players"/, () => ({ rows: [{ nfl_team: 'KC' }] })],
    [/^DELETE FROM "lineup_entries"/, () => ({ rows: [], rowCount: 1 })],
    [/^INSERT INTO "waiver_players"/, () => ({ rows: [] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 5,
        current_season: 2026,
        current_week: 8,
        draft_status: 'complete',
        roster_slots: [],
        bench_slots: 1,
        ir_slots: 1,
      }],
    })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries
        .filter(({ player_id }) => rosteredPlayerIds.has(player_id))
        .map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ player_id }) => ({ player_id })),
    })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({
      rows: entries
        .filter(({ player_id }) => rosteredPlayerIds.has(player_id))
        .map((entry) => ({ ...entry })),
    })],
    // The pre-kickoff drop above deleted the departing player's row, so no
    // surviving as-played rows here (#627).
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [{ nfl_team: 'MIN' }] })],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);

  const drop = await dropPlayer({ leagueId: 5, userId: 7, playerId: 2 });
  const activation = await setLineup({
    leagueId: 5,
    userId: 7,
    week: 8,
    moves: [{ playerId: 1, slot: 'BENCH' }],
  });

  assert.equal(drop.playerId, 2);
  assert.equal(activation.updated, 1);
  fake.assertClean();
});

test('slotEligible: exact-position slots take only that position', () => {
  assert.equal(slotEligible('QB', 'QB'), true);
  assert.equal(slotEligible('QB', 'RB'), false);
  assert.equal(slotEligible('RB', 'RB'), true);
  assert.equal(slotEligible('WR', 'TE'), false);
  assert.equal(slotEligible('K', 'K'), true);
  assert.equal(slotEligible('DEF', 'DEF'), true);
  assert.equal(slotEligible('DEF', 'K'), false);
});

test('slotEligible: FLEX takes RB, WR, or TE but not QB/K/DEF', () => {
  assert.equal(slotEligible('FLEX', 'RB'), true);
  assert.equal(slotEligible('FLEX', 'WR'), true);
  assert.equal(slotEligible('FLEX', 'TE'), true);
  assert.equal(slotEligible('FLEX', 'QB'), false);
  assert.equal(slotEligible('FLEX', 'K'), false);
  assert.equal(slotEligible('FLEX', 'DEF'), false);
});

test('slotEligible: BENCH and IR take any position', () => {
  for (const position of ['QB', 'RB', 'WR', 'TE', 'K', 'DEF']) {
    assert.equal(slotEligible('BENCH', position), true);
    assert.equal(slotEligible('IR', position), true);
  }
});

test('slotEligible: a custom SUPERFLEX slot also takes QB', () => {
  const superflexSlots = [
    ...DEFAULT_ROSTER_SLOTS,
    { key: 'SUPERFLEX', count: 1, eligiblePositions: ['QB', 'RB', 'WR', 'TE'] },
  ];
  assert.equal(slotEligible('SUPERFLEX', 'QB', superflexSlots), true);
  assert.equal(slotEligible('SUPERFLEX', 'RB', superflexSlots), true);
  assert.equal(slotEligible('SUPERFLEX', 'K', superflexSlots), false);
  // The default (no third arg) shape has no SUPERFLEX slot at all.
  assert.equal(slotEligible('SUPERFLEX', 'QB'), false);
});

test('slotEligible: a DP slot expands DL/LB/DB group keys to specific positions', () => {
  const dpSlots = [
    ...DEFAULT_ROSTER_SLOTS,
    { key: 'DP', count: 1, eligiblePositions: ['DL', 'LB', 'DB'] },
  ];
  for (const position of ['DE', 'DT', 'NT', 'LB', 'ILB', 'OLB', 'CB', 'S', 'FS', 'SS']) {
    assert.equal(slotEligible('DP', position, dpSlots), true);
  }
  assert.equal(slotEligible('DP', 'QB', dpSlots), false);
});

const entry = (position, slot, playerId = 1) => ({ playerId, position, slot });

test('validateLineup: a legal default lineup passes', () => {
  const entries = [
    entry('QB', 'QB'),
    entry('RB', 'RB'), entry('RB', 'RB'),
    entry('WR', 'WR'), entry('WR', 'WR'),
    entry('TE', 'TE'),
    entry('WR', 'FLEX'),
    entry('K', 'K'),
    entry('DEF', 'DEF'),
    entry('RB', 'BENCH'), entry('WR', 'BENCH'), entry('QB', 'BENCH'),
  ];
  assert.deepEqual(validateLineup(entries, { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 }), []);
});

test('validateLineup: overfilling a slot is rejected', () => {
  const entries = [entry('QB', 'QB', 1), entry('QB', 'QB', 2)];
  const errors = validateLineup(entries, { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /too many players at QB \(2\/1\)/);
});

test('validateLineup: wrong position in a slot is rejected', () => {
  const errors = validateLineup([entry('QB', 'FLEX')], { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /a QB cannot start at FLEX/);
});

test('validateLineup: unknown slot names are rejected', () => {
  const errors = validateLineup([entry('RB', 'SUPERFLEX')], { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /unknown slot "SUPERFLEX"/);
});

test('validateLineup: BENCH is capped at benchSlots', () => {
  const entries = Array.from({ length: 5 }, (_, i) => entry('RB', 'BENCH', i + 1));
  assert.deepEqual(validateLineup(entries, { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 }), []);

  const tooMany = Array.from({ length: 6 }, (_, i) => entry('RB', 'BENCH', i + 1));
  const errors = validateLineup(tooMany, { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /too many players at BENCH \(6\/5\)/);
});

test('validateLineup: IR is capped at irSlots', () => {
  const entries = [entry('RB', 'IR', 1), entry('WR', 'IR', 2)];
  assert.deepEqual(validateLineup(entries, { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 2 }), []);
  const errors = validateLineup(entries, { rosterSlots: DEFAULT_ROSTER_SLOTS, benchSlots: 5, irSlots: 1 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /too many players at IR \(2\/1\)/);
});

test('validateLineup: custom slot counts are honored', () => {
  const twoQb = DEFAULT_ROSTER_SLOTS.map((s) => (s.key === 'QB' ? { ...s, count: 2 } : s));
  const entries = [entry('QB', 'QB', 1), entry('QB', 'QB', 2)];
  assert.deepEqual(validateLineup(entries, { rosterSlots: twoQb, benchSlots: 5, irSlots: 1 }), []);
});

test('validateLineup: a slot configured to 0 rejects any starter there', () => {
  const noTe = DEFAULT_ROSTER_SLOTS.map((s) => (s.key === 'TE' ? { ...s, count: 0 } : s));
  const errors = validateLineup([entry('TE', 'TE')], { rosterSlots: noTe, benchSlots: 5, irSlots: 1 });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /too many players at TE \(1\/0\)/);
});

test('parseLineupSettings: defaults when columns are null', () => {
  const settings = parseLineupSettings({ roster_slots: null, position_caps: null, bench_slots: null, ir_slots: null });
  assert.deepEqual(settings.rosterSlots, DEFAULT_ROSTER_SLOTS);
  assert.deepEqual(settings.positionCaps, {});
  assert.equal(settings.benchSlots, 5);
  assert.equal(settings.irSlots, 1);
});

test('parseLineupSettings: accepts jsonb objects and JSON strings', () => {
  const customSlots = [{ key: 'QB', count: 2, eligiblePositions: ['QB'] }];
  const asObject = parseLineupSettings({
    roster_slots: customSlots, position_caps: { RB: 4 }, bench_slots: 3, ir_slots: 2,
  });
  assert.deepEqual(asObject.rosterSlots, customSlots);
  assert.deepEqual(asObject.positionCaps, { RB: 4 });
  assert.equal(asObject.benchSlots, 3);
  assert.equal(asObject.irSlots, 2);

  const asString = parseLineupSettings({
    roster_slots: JSON.stringify(customSlots), position_caps: '{"RB":4}', bench_slots: 3, ir_slots: 2,
  });
  assert.deepEqual(asString.rosterSlots, customSlots);
  assert.deepEqual(asString.positionCaps, { RB: 4 });
});

// --- commissioner IR attestation (#100), thin at the lineup seam ------------
// Attestation semantics (grant, exemption, clearing shape) are dense at the
// IR policy module seam; here we prove the lineup service consults them.

test('setLineup accepts a save that keeps an attested ineligible player stashed', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', {
    slot: 'IR',
    irAttested: true,
    extraEntries: [{
      player_id: 2,
      name: 'Other Quarterback',
      position: 'QB',
      nfl_team: 'KC',
      injury_status: null,
      slot: 'BENCH',
      ir_attested: false,
    }],
  });

  const result = await setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 2, slot: 'QB' }] });

  assert.equal(result.updated, 1);
  fake.assertClean();
});

test('setLineup clears the attestation on any manager-initiated slot move', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', { slot: 'IR', irAttested: true });

  const result = await setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 1, slot: 'BENCH' }] });

  assert.equal(result.updated, 1);
  const update = fake.matching(/^UPDATE "lineup_entries"/)[0];
  assert.match(update.text, /"ir_attested" = false/);
  fake.assertClean();
});

// #1969: the save reports whose attestation it ended, so the client can tell the
// manager an Undo cannot bring it back.
test('weekly materialization carries the attestation forward with the slot', async (t) => {
  // Week 9 has no entries yet; week 8 stashed player 1 with an attestation.
  // The copy-forward must write slot IR AND ir_attested true, and the save
  // must then accept the still-attested stash without a flag.
  const entries = [
    {
      player_id: 1,
      name: 'Attested Runner',
      position: 'RB',
      nfl_team: 'MIN',
      injury_status: 'Q',
      previousSlot: 'IR',
      previousAttested: true,
    },
    {
      player_id: 2,
      name: 'Other Quarterback',
      position: 'QB',
      nfl_team: 'KC',
      injury_status: null,
      previousSlot: 'BENCH',
      previousAttested: false,
    },
  ];
  const materialized = new Map();
  const fake = createFakePool([
    // #106: every world here is a LIVE week, so nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 5,
        current_season: 2026,
        current_week: 9,
        roster_slots: DEFAULT_ROSTER_SLOTS,
        bench_slots: 5,
        ir_slots: 1,
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "slot", "ir_attested" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ player_id, previousSlot, previousAttested }) => (
        { player_id, slot: previousSlot, ir_attested: previousAttested }
      )),
    })],
    [/^INSERT INTO "lineup_entries"/, (text, params) => {
      materialized.set(params[2], { slot: params[5], ir_attested: params[6] });
      return { rows: [] };
    }],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({
      rows: entries.map(({ previousSlot, previousAttested, ...entry }) => ({
        ...entry,
        slot: materialized.get(entry.player_id).slot,
        ir_attested: materialized.get(entry.player_id).ir_attested,
      })),
    })],
    // No surviving as-played rows in this world (#627).
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);

  const result = await setLineup({ leagueId: 5, userId: 7, week: 9, moves: [{ playerId: 2, slot: 'QB' }] });

  assert.equal(result.updated, 1);
  assert.deepEqual(materialized.get(1), { slot: 'IR', ir_attested: true });
  assert.deepEqual(materialized.get(2), { slot: 'BENCH', ir_attested: false });
  fake.assertClean();
});

test('setLineup cannot relaunder an attestation by moving the player out and back in one save', async (t) => {
  // The gate judges the post-move stash: the manager's own move ends the
  // attestation first, so re-stashing the still-ineligible player in the
  // same save hits the normal eligibility gate.
  const fake = installSetLineupWorld(t, 'Q', { slot: 'IR', irAttested: true });

  await assert.rejects(
    setLineup({
      leagueId: 5, userId: 7, week: 8,
      moves: [{ playerId: 1, slot: 'BENCH' }, { playerId: 1, slot: 'IR' }],
    }),
    (error) => error.statusCode === 400
      && /current injury designation: questionable/.test(error.message)
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('a manager move also clears the attestation from already-materialized later weeks', async (t) => {
  const fake = installSetLineupWorld(t, 'Q', { slot: 'IR', irAttested: true });

  await setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 1, slot: 'BENCH' }] });

  const updates = fake.matching(/^UPDATE "lineup_entries"/);
  assert.equal(updates.length, 3);
  const sweep = updates[1];
  assert.match(sweep.text, /"week" > \$3/);
  assert.match(sweep.text, /AND "ir_attested"/);
  assert.deepEqual(sweep.params, [10, 2026, 8, [1]]);
  // The bench sweep (#3377) lands his later IR stash on the bench.
  const benchSweep = updates[2];
  assert.match(benchSweep.text, /"week" > \$3/);
  assert.match(benchSweep.text, /"slot" = \$6/);
  assert.deepEqual(benchSweep.params, [10, 2026, 8, [1], 'BENCH', 'IR']);
  fake.assertClean();
});

test('setLineup benches the IR rows of later weeks when a Player leaves IR (#3377)', async (t) => {
  const fake = installSetLineupWorld(t, null, { slot: 'IR' });

  await setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 1, slot: 'BENCH' }] });

  // The slot write, the attestation sweep (it runs for every moved Player), then the bench sweep.
  const updates = fake.matching(/^UPDATE "lineup_entries"/);
  assert.equal(updates.length, 3);
  const [, , bench] = updates;
  assert.match(bench.text, /"slot" = \$6/);
  assert.deepEqual(bench.params, [10, 2026, 8, [1], 'BENCH', 'IR']);
  fake.assertClean();
});

test('setLineup sweeps no later week when a Player leaves IR and returns to it in one save (#3377)', async (t) => {
  const fake = installSetLineupWorld(t, 'O', { slot: 'IR' });

  const result = await setLineup({
    leagueId: 5, userId: 7, week: 8,
    moves: [{ playerId: 1, slot: 'BENCH' }, { playerId: 1, slot: 'IR' }],
  });

  // He ends where he started, so the save writes his IR slot back and no bench sweep runs.
  const updates = fake.matching(/^UPDATE "lineup_entries"/);
  assert.equal(result.updated, 1);
  assert.equal(updates[0].params[0], 'IR');
  assert.equal(fake.matching(/"slot" = \$6/).length, 0);
  fake.assertClean();
});

test('setLineup leaves later weeks alone when the move does not leave IR (#3377)', async (t) => {
  const fake = installSetLineupWorld(t, null);

  const result = await setLineup({ leagueId: 5, userId: 7, week: 8, moves: [{ playerId: 1, slot: 'RB' }] });

  assert.equal(result.updated, 1);
  assert.equal(fake.matching(/"slot" = \$6/).length, 0);
  fake.assertClean();
});

// --- acquisitions land on the bench (#94 user story 13) ---------------------
// A dropped player's lineup rows survive the drop, so a re-add would otherwise
// sit straight back in his old IR stash (same week) or have it revived by the
// copy-forward (later week). Every acquisition site calls this after its
// roster insert; undoDrop alone does not, because an undo restores the stash.

/**
 * A lineup world for benchAcquiredPlayer: `roster` is what team_players holds
 * now, `currentSlots` the current week's existing rows, `previousSlots` the
 * copy-forward source week. Tracks the current week's slots through the
 * materialize inserts and the bench update so a test can read its end state.
 */
function acquisitionWorld({ roster, currentSlots, previousSlots }) {
  const slots = new Map(currentSlots);
  const fake = createFakePool([
    // #106: every world here is a LIVE week, so nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT "team_players"\."player_id"/, () => ({ rows: roster })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: [...slots.keys()].map((player_id) => ({ player_id })),
    })],
    [/^SELECT "slot" FROM "lineup_entries"/, () => ({
      rows: [...slots.values()].map((slot) => ({ slot })),
    })],
    [/^SELECT "player_id", "slot"/, () => ({
      rows: [...previousSlots].map(([player_id, slot]) => ({ player_id, slot })),
    })],
    [/^INSERT INTO "lineup_entries"/, (text, params) => {
      if (!slots.has(params[2])) slots.set(params[2], params[5]);
      return { rows: [] };
    }],
    [/^UPDATE "lineup_entries"/, (text, params) => {
      // The update names the slot it moves from: only that slot is touched.
      const hit = slots.get(params[1]) === params[5];
      if (hit) slots.set(params[1], params[4]);
      return { rows: [], rowCount: hit ? 1 : 0 };
    }],
  ]);
  return { fake, slots };
}

const acquire = (fake, playerId) => benchAcquiredPlayer(fake, {
  league: { id: 5, current_season: 2026, current_week: 9 },
  teamId: 10,
  playerId,
});

test('benchAcquiredPlayer moves the acquired player out of a surviving stash, current week onward', async () => {
  // Player 21 was dropped and re-acquired within week 9: his IR row survived.
  const { fake, slots } = acquisitionWorld({
    roster: [{ player_id: 1, position: 'QB' }, { player_id: 21, position: 'RB' }],
    currentSlots: [[1, 'QB'], [21, 'IR']],
    previousSlots: [],
  });
  const client = await fake.connect();
  await acquire(client, 21);
  client.release();

  assert.deepEqual([...slots], [[1, 'QB'], [21, 'BENCH']]);
  const [bench] = fake.matching(/^UPDATE "lineup_entries"/);
  assert.deepEqual(bench.params, [10, 21, 2026, 9, 'BENCH', 'IR']);
  // Benching also ends any standing attestation (#100): only an undone drop
  // restores one, and this is not an undo.
  assert.match(bench.text, /SET "slot" = \$5, "ir_attested" = false/);
  // Current week and any pre-materialized later week; earlier weeks are
  // history and stay as they were played.
  assert.match(bench.text, /"week" >= \$4 AND "slot" = \$6/);
  assert.equal(fake.matching(/^INSERT INTO "lineup_entries"/).length, 0, 'week was complete');
  fake.assertClean();
});

test('benchAcquiredPlayer materializes an untouched week first, so no lone row can poison the next copy-forward', async () => {
  // Nobody has opened week 9 yet. Materializing first carries every slot
  // into week 9 - including the stale IR of the re-acquired player 21, which
  // is then reset - so week 10's copy-forward reads a complete week 9.
  const { fake, slots } = acquisitionWorld({
    roster: [
      { player_id: 1, position: 'QB' },
      { player_id: 2, position: 'RB' },
      { player_id: 21, position: 'RB' },
    ],
    currentSlots: [],
    previousSlots: [[1, 'QB'], [2, 'IR'], [21, 'IR']],
  });
  const client = await fake.connect();
  await acquire(client, 21);
  client.release();

  assert.deepEqual([...slots].sort(), [[1, 'QB'], [2, 'IR'], [21, 'BENCH']]);
  const inserts = fake.calls.filter((c) => /^INSERT INTO "lineup_entries"/.test(c.text));
  const bench = fake.calls.findIndex((c) => /^UPDATE "lineup_entries"/.test(c.text));
  assert.equal(inserts.length, 3, 'the whole roster is materialized');
  assert.ok(bench > fake.calls.indexOf(inserts[2]), 'and only then is the stash reset');
  fake.assertClean();
});

test('benchAcquiredPlayer leaves a surviving starter row as played', async () => {
  // Week 9 is finished but not yet advanced; player 21 started at RB, scored,
  // was dropped and re-acquired. Only a stash is reset - his RB row (and its
  // points) stays, since the lock would forbid putting him back.
  const { fake, slots } = acquisitionWorld({
    roster: [{ player_id: 21, position: 'RB' }],
    currentSlots: [[21, 'RB']],
    previousSlots: [],
  });
  const client = await fake.connect();
  await acquire(client, 21);
  client.release();

  assert.deepEqual([...slots], [[21, 'RB']]);
  fake.assertClean();
});

test('benchAcquiredPlayer benches a re-acquired player instead of reviving his old starting slot (#623)', async () => {
  // Player 21 started at QB in week 8, was dropped pre-kickoff in week 9 (so
  // his current-week row was deleted), and is re-acquired after player 1 took
  // over QB. The copy-forward reads week 8 and would seat him straight back
  // into QB - two players in a one-QB slot. An acquisition arrives on the
  // bench whatever slot his latest earlier week held.
  const { fake, slots } = acquisitionWorld({
    roster: [{ player_id: 1, position: 'QB' }, { player_id: 21, position: 'QB' }],
    currentSlots: [[1, 'QB']],
    previousSlots: [[1, 'BENCH'], [21, 'QB']],
  });
  const client = await fake.connect();
  await acquire(client, 21);
  client.release();

  assert.deepEqual([...slots], [[1, 'QB'], [21, 'BENCH']]);
  fake.assertClean();
});

test('materializeLineup never copies a player into a starting seat the partly materialized week already filled', async () => {
  // Week 9 was materialized early (K 2 at K) before players 3 and 4 joined;
  // week 8 then started them at DEF and K. Copying both forward seated K 2/1,
  // a lineup every save refuses, so the manager could move no one. A seat
  // that is still free is copied as before: player 3 keeps DEF.
  const { fake, slots } = acquisitionWorld({
    roster: [{ player_id: 2, position: 'K' }, { player_id: 3, position: 'DEF' }, { player_id: 4, position: 'K' }],
    currentSlots: [[2, 'K']],
    previousSlots: [[2, 'BENCH'], [3, 'DEF'], [4, 'K']],
  });
  const client = await fake.connect();
  await materializeLineup(client, { leagueId: 5, teamId: 10, season: 2026, week: 9, league: { id: 5 } });
  client.release();

  assert.deepEqual([...slots], [[2, 'K'], [3, 'DEF'], [4, 'BENCH']]);
  fake.assertClean();
});

// --- a spent starting slot stays spent (#627) --------------------------------
// A post-kickoff drop spares the dropped starter's current-week row as the
// record of the week as played (#190/#228), and the row keeps its starting
// slot. That slot is spent for the week: the settle pass scores the surviving
// row (no roster join, and the tenure exclusion does not fire because a tenure
// really did cover his kickoff), so a replacement seated beside it would
// double-score the slot - and a same-week re-add then leaves QB 2/1 with no
// legal save. The save validation must therefore count surviving rows, which
// its roster-joined entries query cannot see.

function installSpentSlotWorld(t, { roster, spentRows, currentWeek = 9 }) {
  return createFakePool([
    // #106: a LIVE week, nothing is frozen.
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 5,
        current_season: 2026,
        current_week: currentWeek,
        roster_slots: DEFAULT_ROSTER_SLOTS,
        bench_slots: 5,
        ir_slots: 1,
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: roster.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: roster.map(({ player_id }) => ({ player_id })),
    })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({ rows: roster.map((entry) => ({ ...entry })) })],
    // The surviving as-played rows of dropped players: what the roster-joined
    // entries query above cannot return.
    [/^SELECT "players"\."position"/, () => ({ rows: spentRows.map((row) => ({ ...row })) })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);
}

test('a spent row is a count, not a placement: no eligibility check, unknown slots ignored (#627)', async (t) => {
  // The surviving row is a record. Its player's position may have been
  // reclassified since the week was played (a WR now sits on a TE row), and
  // in principle its slot key could be one the league's shape no longer
  // knows. Neither may refuse a save: the row is immovable, so an error it
  // raises is an error nobody can clear.
  const fake = installSpentSlotWorld(t, {
    roster: [{
      player_id: 1, name: 'Fresh Passer', position: 'QB', nfl_team: 'MIN',
      injury_status: null, slot: 'BENCH', ir_attested: false,
    }],
    spentRows: [{ position: 'WR', slot: 'TE' }, { position: 'WR', slot: 'ZZ' }],
  });

  const result = await setLineup({ leagueId: 5, userId: 7, week: 9, moves: [{ playerId: 1, slot: 'QB' }] });

  assert.equal(result.updated, 1);
  fake.assertClean();
});

test('a spent row that skipped its eligibility check still spends the seat (#627)', async (t) => {
  // The flip side of the test above: bypassing eligibility must not drop the
  // row from the counts, or a reclassified player's surviving row would stop
  // guarding its slot.
  const fake = installSpentSlotWorld(t, {
    roster: [{
      player_id: 1, name: 'Second End', position: 'TE', nfl_team: 'MIN',
      injury_status: null, slot: 'BENCH', ir_attested: false,
    }],
    spentRows: [{ position: 'WR', slot: 'TE' }],
  });

  await assert.rejects(
    setLineup({ leagueId: 5, userId: 7, week: 9, moves: [{ playerId: 1, slot: 'TE' }] }),
    (error) => error.statusCode === 400 && /too many players at TE \(2\/1\)/.test(error.message)
  );

  assertNoSlotWrite(fake);
  fake.assertClean();
});

test('the all-bench repair seats starters only into the seats a spent slot leaves free (#627)', async (t) => {
  // A team that never saved a lineup sits at one starter and everything else
  // on BENCH; if that one starter is dropped post-kickoff, his surviving row
  // spends his slot and the rostered rows are ALL BENCH - so the repair
  // fires on the manager's first save. Seating a full complement would
  // collide with the surviving row and have validation refuse the whole
  // save for something the manager never asked for; the repair must seat
  // around it instead.
  const slots = new Map([[1, 'BENCH'], [2, 'BENCH'], [3, 'BENCH'], [4, 'BENCH']]);
  const entries = [
    { player_id: 1, name: 'Bench QB', position: 'QB' },
    { player_id: 2, name: 'Back Two', position: 'RB' },
    { player_id: 3, name: 'Back Three', position: 'RB' },
    { player_id: 4, name: 'Back Four', position: 'RB' },
  ].map((entry) => ({ ...entry, nfl_team: 'MIN', injury_status: null, ir_attested: false }));
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{
        id: 5, current_season: 2026, current_week: 9,
        roster_slots: DEFAULT_ROSTER_SLOTS, bench_slots: 2, ir_slots: 1,
      }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: entries.map(({ player_id, position }) => ({ player_id, position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({
      rows: entries.map(({ player_id }) => ({ player_id })),
    })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({
      rows: entries.map((entry) => ({ ...entry, slot: slots.get(entry.player_id) })),
    })],
    // The dropped starter's surviving row: one RB seat is already spent.
    [/^SELECT "players"\."position"/, () => ({ rows: [{ position: 'RB', slot: 'RB' }] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^UPDATE "lineup_entries" SET "slot"/, (text, params) => {
      slots.set(params[4], params[0]);
      return { rows: [] };
    }],
    [/^UPDATE "lineup_entries"/, () => ({ rows: [] })],
  ]).install(t);

  const result = await setLineup({ leagueId: 5, userId: 7, week: 9, moves: [{ playerId: 1, slot: 'QB' }] });

  assert.ok(result.updated >= 3, 'the repair seated the free seats');
  const placed = [...slots.values()];
  assert.equal(slots.get(1), 'QB');
  assert.equal(placed.filter((slot) => slot === 'RB').length, 1, 'one rostered RB beside the spent seat, not two');
  assert.equal(placed.filter((slot) => slot === 'FLEX').length, 1);
  assert.equal(placed.filter((slot) => slot === 'BENCH').length, 1);
  fake.assertClean();
});

// --- a lineup entry follows the roster (#197) --------------------------------
// Six paths remove a player from a team and none of them used to touch
// lineup_entries, so a lineup row outlived the roster relationship it
// describes. `removeLineupEntries` is the one operation all six now call.
//
// The rule it implements: future weeks always go, the current week goes only
// if the player's NFL game for that week has NOT kicked off, and past weeks
// are never touched. A row that survives therefore means "he was on this
// roster at kickoff", which is what every reader of the week as played
// assumes.

const REMOVAL_KICKED_OFF_AT = new Date('2026-11-01T17:00:00Z');
const REMOVAL_NOT_YET_AT = new Date('2026-11-08T17:00:00Z');
const REMOVAL_HELD_SINCE = new Date('2026-09-01T00:00:00Z');

/**
 * A removal world. `nflTeam` is the departing player's team, `kickedOff` the
 * NFL teams whose game for the week has started, `final` whether the team's
 * own matchup for the week is already final (#106).
 *
 * `tenures` is the departing player's history with this team (#228). It
 * defaults to one open tenure held since well before kickoff, because these
 * tests are about WHICH WEEKS a departure takes; the tenure cases have their
 * own tests below.
 */
function removalWorld({ nflTeam = 'MIN', kickedOff = [], final = false, tenures = [] } = {}) {
  const schedule = Object.fromEntries(kickedOff.map((team) => [team, REMOVAL_KICKED_OFF_AT]));
  if (!schedule[nflTeam]) schedule[nflTeam] = REMOVAL_NOT_YET_AT;
  return createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: final ? [{ 1: 1 }] : [] })],
    [/^SELECT "nfl_team" FROM "players"/, () => ({ rows: [{ nfl_team: nflTeam }] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({
      rows: kickedOff.map((nfl_team) => ({ nfl_team })),
    })],
    ...tenureHandlers({ schedule, tenures, heldSince: REMOVAL_HELD_SINCE }),
    [/^DELETE FROM "lineup_entries"/, () => ({ rows: [], rowCount: 1 })],
  ]);
}

const removalLeague = { id: 5, current_season: 2026, current_week: 9 };

const removeFor = (client, overrides = {}) => removeLineupEntries(client, {
  league: removalLeague,
  teamId: 10,
  playerId: 21,
  ...overrides,
});

test('removeLineupEntries: a pre-kickoff departure takes the current week and every future week', async () => {
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: ['KC'] });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, true);
  const [remove] = fake.matching(/^DELETE FROM "lineup_entries"/);
  // Scoped to THIS team's rows for THIS player in the current season, and
  // bounded below by the current week: past weeks are the record of the week
  // as played and are never touched (#106).
  assert.deepEqual(remove.params, [10, 21, 2026, 9, true]);
  assert.match(remove.text, /"team_id" = \$1 AND "player_id" = \$2 AND "season" = \$3/);
  assert.match(remove.text, /\("week" > \$4 OR \("week" = \$4 AND \$5::boolean\)\)/);
  fake.assertClean();
});

test('removeLineupEntries: a post-kickoff departure keeps the current week and still takes the future', async () => {
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: ['MIN', 'KC'] });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, false);
  // Same statement either way; the current week is spared by the bound
  // parameter, not by a different query. A starter dropped after his game
  // played keeps his row and therefore his points.
  const [remove] = fake.matching(/^DELETE FROM "lineup_entries"/);
  assert.deepEqual(remove.params, [10, 21, 2026, 9, false]);
  fake.assertClean();
});

// --- the spare predicate reads the tenure (#228) -----------------------------
//
// #197 made a surviving current-week row mean "he was on this roster at
// kickoff". Kickoff alone cannot carry that claim: a player acquired AFTER his
// game was played is locked by the schedule while having been held for none of
// it. These are the #190 case table asked of the OTHER consumer of the same
// predicate, so the two cannot drift apart.

test('removeLineupEntries: a post-kickoff ACQUISITION does not get to keep the row', async () => {
  // Held only from after his game. Locked, but never held at kickoff, so the
  // row is not evidence of a week he played here and goes with him.
  const fake = removalWorld({
    nflTeam: 'MIN',
    kickedOff: ['MIN'],
    tenures: [tenure(10, 21, new Date('2026-11-02T00:00:00Z'))],
  });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, true);
  const [remove] = fake.matching(/^DELETE FROM "lineup_entries"/);
  // Still ONE statement, spared or not, by the bound parameter (#197).
  assert.deepEqual(remove.params, [10, 21, 2026, 9, true]);
  assert.match(remove.text, /\("week" > \$4 OR \("week" = \$4 AND \$5::boolean\)\)/);
  fake.assertClean();
});

test('removeLineupEntries: held at kickoff, dropped after the game and re-added, keeps the row', async () => {
  // Two tenures; the first covers kickoff. The #229 case at this consumer.
  const fake = removalWorld({
    nflTeam: 'MIN',
    kickedOff: ['MIN'],
    tenures: [
      tenure(10, 21, new Date('2026-09-01T00:00:00Z'), new Date('2026-11-01T20:00:00Z')),
      tenure(10, 21, new Date('2026-11-02T00:00:00Z')),
    ],
  });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, false);
  fake.assertClean();
});

test('removeLineupEntries: the tenure boundary is inclusive at kickoff', async () => {
  // Acquired exactly AT kickoff counts as held, so the row stays. Pins `<=`
  // on this consumer as well as on the scoring one: one predicate, and if it
  // is mutated both suites must move together.
  const fake = removalWorld({
    nflTeam: 'MIN',
    kickedOff: ['MIN'],
    tenures: [tenure(10, 21, REMOVAL_KICKED_OFF_AT)],
  });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, false);
  fake.assertClean();
});

test('removeLineupEntries: a final week keeps its rows even for a post-kickoff acquisition (#106 still wins)', async () => {
  // The tenure says the row could go; #106 says a settled week is never
  // written into. Finality wins, and that conjunct must survive #228.
  const fake = removalWorld({
    nflTeam: 'MIN',
    kickedOff: ['MIN'],
    final: true,
    tenures: [tenure(10, 21, new Date('2026-11-02T00:00:00Z'))],
  });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, false);
  fake.assertClean();
});

test('removeLineupEntries: a departure before kickoff never asks about tenure at all', async () => {
  // Only a kicked-off game can spare the row, so the tenure question is not
  // worth asking before then - and a pre-kickoff drop keeps exactly the reads
  // it has always made.
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: ['KC'] });
  const client = await fake.connect();

  await removeFor(client);
  client.release();

  assert.equal(fake.matching(/FROM "roster_tenures"/).length, 0);
  assert.equal(fake.matching(/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/).length, 0);
  fake.assertClean();
});

test('removeLineupEntries: the kickoff question is asked of the schedule, not of the caller', async () => {
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: [] });
  const client = await fake.connect();

  const now = new Date('2026-11-01T17:00:00Z');
  await removeFor(client, { now });
  client.release();

  // Pinned to the statement text, not merely to the shape the fake returns:
  // this is the SAME predicate the lineup lock uses (lockedPlayerIds), so a
  // mutation of it has to fail here rather than pass because a fake answered
  // from its parameters. `kickoff_at <= now` and nothing looser.
  const [locked] = fake.matching(/FROM "nfl_games"/);
  assert.match(locked.text, /SELECT "nfl_team" FROM "nfl_games"/);
  assert.match(locked.text, /"season" = \$1 AND "week" = \$2 AND "kickoff_at" <= \$3/);
  assert.deepEqual(locked.params, [2026, 9, now]);
  fake.assertClean();
});

test('removeLineupEntries: a player with no game that week is not kicked off (bye and no-schedule control)', async () => {
  // The schedule has other teams playing and nothing for MIN: a bye, or a
  // week whose schedule has not been synced. Absence of a game row is
  // absence of a kickoff, exactly as the lineup lock reads it.
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: ['KC', 'BUF'] });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, true);
  assert.equal(fake.matching(/^DELETE FROM "lineup_entries"/)[0].params[4], true);
  fake.assertClean();
});

test('removeLineupEntries: an empty schedule locks nothing at all', async () => {
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: [] });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, true);
  fake.assertClean();
});

test('removeLineupEntries: a final week keeps its rows even for a player with no game (#106)', async () => {
  // The one case the kickoff question alone would get wrong: the team's
  // matchup is already final and the departing player had no game row that
  // week. #106 froze a final week as the record of the week as played, and a
  // DELETE is a write into it like any other. An incomplete schedule is the
  // real exposure here, not a true bye: a bye scores nothing either way.
  const fake = removalWorld({ nflTeam: 'MIN', kickedOff: [], final: true });
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, false);
  assert.deepEqual(fake.matching(/^DELETE FROM "lineup_entries"/)[0].params, [10, 21, 2026, 9, false]);
  fake.assertClean();
});

test('removeLineupEntries: a player with no players row is simply not locked', async () => {
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "players"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [{ nfl_team: 'MIN' }] })],
    [/^DELETE FROM "lineup_entries"/, () => ({ rows: [], rowCount: 0 })],
  ]);
  const client = await fake.connect();

  const result = await removeFor(client);
  client.release();

  assert.equal(result.removedCurrentWeek, true);
  fake.assertClean();
});

// --- what the drop interrupted, recorded at drop time ------------------------

test('currentWeekEntry reads the slot and attestation the player holds right now', async () => {
  const fake = createFakePool([
    [/^SELECT "slot", "ir_attested" FROM "lineup_entries"/, () => ({
      rows: [{ slot: 'IR', ir_attested: true }],
    })],
  ]);
  const client = await fake.connect();

  const entry = await currentWeekEntry(client, { league: removalLeague, teamId: 10, playerId: 21 });
  client.release();

  assert.deepEqual(entry, { slot: 'IR', ir_attested: true });
  assert.deepEqual(fake.calls[0].params, [10, 21, 2026, 9]);
  fake.assertClean();
});

test('currentWeekEntry answers null when he has no current-week row', async () => {
  const fake = createFakePool([
    [/^SELECT "slot", "ir_attested" FROM "lineup_entries"/, () => ({ rows: [] })],
  ]);
  const client = await fake.connect();

  const entry = await currentWeekEntry(client, { league: removalLeague, teamId: 10, playerId: 21 });
  client.release();

  assert.equal(entry, null);
  fake.assertClean();
});

// --- undoing a drop replays what it interrupted ------------------------------

test('restoreInterruptedStash materializes the week, then puts him back in the recorded slot', async () => {
  const inserts = [];
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT "team_players"\."player_id"/, () => ({ rows: [{ player_id: 21, position: 'RB' }] })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^SELECT "player_id", "slot"/, () => ({ rows: [] })],
    [/^INSERT INTO "lineup_entries"/, (text, params) => {
      inserts.push({ text, params });
      return { rows: [] };
    }],
  ]);
  const client = await fake.connect();

  await restoreInterruptedStash(client, {
    league: removalLeague, teamId: 10, playerId: 21, slot: 'IR', irAttested: true,
  });
  client.release();

  // Materialization first (a complete week, never a lone row the next
  // copy-forward would read as its source), then the recorded slot written
  // over whatever it left him in.
  assert.equal(inserts.length, 2);
  assert.deepEqual(inserts[0].params, [5, 10, 21, 2026, 9, 'RB', false]);
  assert.deepEqual(inserts[1].params, [5, 10, 21, 2026, 9, 'IR', true]);
  assert.match(
    inserts[1].text,
    /ON CONFLICT \("team_id", "season", "week", "player_id"\) DO UPDATE SET "slot" = EXCLUDED\."slot", "ir_attested" = EXCLUDED\."ir_attested"/
  );
  fake.assertClean();
});

test('restoreInterruptedStash still writes the row when the week has gone final', async () => {
  // The one write a final week does not refuse (#106). Capacity has already
  // been credited for this stash by the time the restore runs, so declining
  // to write it would leave the player on a roster that is only legal
  // because of a stash that does not exist - reachable when a matchup is
  // finalized between the drop and the undo. It cannot change a settled
  // score: the restored slot is always IR, and IR never scores.
  const inserts = [];
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [{ 1: 1 }] })],
    [/^INSERT INTO "lineup_entries"/, (text, params) => {
      inserts.push(params);
      return { rows: [] };
    }],
  ]);
  const client = await fake.connect();

  await restoreInterruptedStash(client, {
    league: removalLeague, teamId: 10, playerId: 21, slot: 'IR', irAttested: true,
  });
  client.release();

  // materializeLineup still refuses the frozen week, so the only write is
  // the restore itself.
  assert.deepEqual(inserts, [[5, 10, 21, 2026, 9, 'IR', true]]);
  fake.assertClean();
});

// ---------------------------------------------------------------------------
// #982: the Lineup page reads a SETTLED week AS PLAYED.
//
// The entries read joined `team_players` for every week, so a settled week was
// listed through the roster as it stands today. Redraft compensated partially
// (`spentStartingSlots` put the departed STARTERS back); best ball skips that
// call, so it put nobody back. Both are the same defect: the population a
// settled week is displayed through must be the one its score was computed
// over (CONTEXT.md, Settle pass).
//
// The fake performs no join, so these worlds lift both properties out of the
// emitted statement: the current-roster filter applies only while the
// statement still names team_players, and `player_id` rides on a row only when
// the select list asks for it, which is what makes a wrong column name a 500
// here rather than a silent pass.
// ---------------------------------------------------------------------------

const L_SEASON = 2026;
const L_CURRENT_WEEK = 9;
const L_SETTLED_WEEK = 8;
const L_TEAM = 10;
const DAY = 24 * 60 * 60 * 1000;
// Real instants: the tenure predicate compares against them.
const KICK_KC = new Date(Date.now() - 3 * DAY);
const KICK_DAL = new Date(Date.now() - 3 * DAY + 2 * 60 * 60 * 1000);
const KICK_PHI = new Date(Date.now() - 3 * DAY + 5 * 60 * 60 * 1000); // the week's LAST kickoff
const L_SCHEDULE = { KC: KICK_KC, DAL: KICK_DAL, PHI: KICK_PHI };
const L_HELD_SINCE = new Date(Date.now() - 60 * DAY);

const asPlayedEntry = (id, name, position, nfl_team, slot) => ({
  id, name, position, nfl_team, injury_status: null, slot, ir_attested: false,
});

/**
 * One getLineup world. `roster` is the team as it stands TODAY; `rows` is
 * every lineup_entries row for the week, departed players included.
 */
function lineupWorld(t, {
  rows, roster, settled, bestBall = false, tenures = [], spentRows = [],
}) {
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    projections: new Map(),
  }));
  const byeRows = [];
  for (let w = 1; w <= REG_SEASON_WEEKS; w++) {
    for (const team of Object.keys(L_SCHEDULE)) byeRows.push({ nfl_team: team, week: w });
  }
  const rosterToday = new Set(roster);
  return createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: settled ? [{ one: 1 }] : [] })],
    [/^SELECT \* FROM "leagues"/, () => ({
      rows: [{ id: 5, current_season: L_SEASON, current_week: L_CURRENT_WEEK, best_ball: bestBall }],
    })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: L_TEAM }] })],
    // materializeLineup's two reads (live weeks only; a settled week returns
    // before them). Every rostered player already has a row, so nothing
    // materializes.
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: rows.filter((r) => rosterToday.has(r.id)).map((r) => ({ player_id: r.id, position: r.position })),
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: rows.map((r) => ({ player_id: r.id })) })],
    // The entries read. The fake joins nothing, so answer the roster join the
    // way the table would, and carry player_id only when it is selected.
    [/^SELECT "players"\."id"/, (text) => {
      const kept = /"team_players"/.test(text) ? rows.filter((r) => rosterToday.has(r.id)) : rows;
      // Anchored on the SELECT LIST, not the statement: the players join names
      // the same column, so a bare match would hold however the select list
      // spells it and the column name would bind nothing.
      const selectsPlayerId = /"lineup_entries"."player_id" FROM/.test(text);
      return { rows: kept.map((r) => (selectsPlayerId ? { ...r, player_id: r.id } : { ...r })) };
    }],
    // spentStartingSlots. Answered unconditionally on purpose: on a settled
    // week the fix is that it is never ASKED, so a fixture that withheld the
    // rows could not tell the difference.
    [/^SELECT "players"\."position"/, () => ({ rows: spentRows })],
    // Before the locked and bye reads: tenureHandlers anchors its own
    // nfl_games matcher and fakePool takes the first match.
    ...tenureHandlers({ schedule: L_SCHEDULE, tenures, heldSince: L_HELD_SINCE }),
    // lockedPlayerIds: every game this week has kicked off.
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({
      rows: Object.keys(L_SCHEDULE).map((nfl_team) => ({ nfl_team })),
    })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: byeRows })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })], // weekOpponents (#1132, #1235)
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })], // #1235
  ]).install(t);
}

// Redraft: a kept starter, a starter dropped after the week, a bench player
// dropped after the week, and a player acquired AFTER his own kickoff.
const R_KEPT = asPlayedEntry(21, 'Kept Starter', 'QB', 'KC', 'QB');
const R_GONE_STARTER = asPlayedEntry(22, 'Departed Starter', 'RB', 'DAL', 'RB');
const R_GONE_BENCH = asPlayedEntry(23, 'Departed Bench', 'WR', 'KC', 'BENCH');
const R_LATE = asPlayedEntry(24, 'Late Acquirer', 'TE', 'PHI', 'BENCH');
const R_ROWS = [R_KEPT, R_GONE_STARTER, R_GONE_BENCH, R_LATE];
const R_ROSTER_TODAY = [21, 24];
// What spentStartingSlots would answer for this team: the departed starter.
const R_SPENT = [{
  spent_player_id: 22, name: 'Departed Starter', position: 'RB', nfl_team: 'DAL',
  injury_status: null, slot: 'RB',
}];
// Acquired the day AFTER his own kickoff, so no tenure of this team covered
// the game he is listed for. Everyone else takes the explicit heldSince.
const R_TENURES = [tenure(L_TEAM, 24, new Date(KICK_PHI.getTime() + DAY))];

const idsIn = (lineup) => lineup.entries.map((row) => row.id).sort((a, b) => a - b);
const countOf = (lineup, id) => lineup.entries.filter((row) => row.id === id).length;

test('getLineup lists a settled redraft week as played: each departed player exactly once (#982)', async (t) => {
  lineupWorld(t, {
    rows: R_ROWS, roster: R_ROSTER_TODAY, settled: true,
    tenures: R_TENURES, spentRows: R_SPENT,
  });
  const lineup = await getLineup({ leagueId: 5, userId: 7, week: L_SETTLED_WEEK });
  // The departed BENCH player was returned by nothing before this: the roster
  // join dropped him and spentStartingSlots only ever answers starting slots.
  assert.equal(countOf(lineup, 23), 1, 'a departed bench player appears exactly once');
  // The departed STARTER arrives once, not twice: the as-played rows carry him
  // and `spent` is not computed on a settled week. Computing both is the
  // regression this guards.
  assert.equal(countOf(lineup, 22), 1, 'a departed starter appears exactly once');
  assert.deepEqual(idsIn(lineup), [21, 22, 23]);
  const departed = lineup.entries.find((row) => row.id === 22);
  assert.equal(departed.slot, 'RB', 'he is listed in the slot he played');
  assert.equal(departed.spent, undefined, 'not a spent placeholder: a real as-played row');
  // annotateLineupEntries derives `locked` from `row.spent || locked.has(id)`.
  // On a settled week every game has kicked off, so the lock comes from the
  // schedule and no row needs `spent` to be treated as locked.
  assert.equal(departed.locked, true, 'locked by the schedule, not by spent');
});

test('getLineup excludes a player acquired after his own kickoff from a settled week (#982)', async (t) => {
  lineupWorld(t, {
    rows: R_ROWS, roster: R_ROSTER_TODAY, settled: true,
    tenures: R_TENURES, spentRows: R_SPENT,
  });
  const lineup = await getLineup({ leagueId: 5, userId: 7, week: L_SETTLED_WEEK });
  assert.equal(countOf(lineup, 24), 0, 'no tenure covered the game he is listed for');
  // Not bought by excluding everybody: the rest of the week is still listed.
  assert.deepEqual(idsIn(lineup), [21, 22, 23]);
});

// Best ball: nobody sets a lineup, so every row is BENCH and
// spentStartingSlots is skipped entirely - a departed candidate was returned
// by nothing at all.
const B_KEPT = asPlayedEntry(31, 'Kept Candidate', 'QB', 'KC', 'BENCH');
const B_HELD_THROUGH = asPlayedEntry(32, 'Dropped After The Week', 'RB', 'DAL', 'BENCH');
const B_DROPPED_MID = asPlayedEntry(33, 'Dropped Mid Week', 'WR', 'KC', 'BENCH');
const B_ROWS = [B_KEPT, B_HELD_THROUGH, B_DROPPED_MID];
const B_ROSTER_TODAY = [31];
// 32 was held through the week's LAST kickoff and dropped after it; 33 was
// dropped after his own game but BEFORE that last kickoff, which is the one
// best ball excludes (ADR 0022).
const B_TENURES = [
  tenure(L_TEAM, 32, L_HELD_SINCE, new Date(KICK_PHI.getTime() + DAY)),
  tenure(L_TEAM, 33, L_HELD_SINCE, new Date(KICK_KC.getTime() + 60 * 60 * 1000)),
];

test('getLineup lists a settled best-ball week as played, where nothing put a departed candidate back (#982)', async (t) => {
  lineupWorld(t, {
    rows: B_ROWS, roster: B_ROSTER_TODAY, settled: true,
    bestBall: true, tenures: B_TENURES,
  });
  const lineup = await getLineup({ leagueId: 5, userId: 7, week: L_SETTLED_WEEK });
  assert.equal(countOf(lineup, 32), 1, 'held through the last kickoff, dropped since: he played the week');
  // The other half of best ball's population rule still holds: dropped after
  // his own game but before the week's last kickoff, he did not score.
  assert.equal(countOf(lineup, 33), 0);
  assert.deepEqual(idsIn(lineup), [31, 32]);
});

test('getLineup leaves the CURRENT week unchanged: a departed starter still arrives as a spent row (#982)', async (t) => {
  const fake = lineupWorld(t, {
    rows: R_ROWS, roster: R_ROSTER_TODAY, settled: false,
    tenures: R_TENURES, spentRows: R_SPENT,
  });
  const lineup = await getLineup({ leagueId: 5, userId: 7, week: L_CURRENT_WEEK });
  // The roster join still governs a live week: only today's roster is read,
  // and the departed starter comes back through spentStartingSlots, holding
  // his starting slot so lineup validation still counts the seat as occupied.
  const spentRow = lineup.entries.find((row) => row.id === 22);
  assert.equal(spentRow.spent, true);
  assert.equal(spentRow.slot, 'RB');
  assert.equal(spentRow.locked, true);
  assert.equal(countOf(lineup, 22), 1);
  assert.deepEqual(idsIn(lineup), [21, 22, 24]);
  // And the live read is still the roster-joined one, with no tenure filter.
  assert.equal(fake.matching(/^SELECT "players"\."id"[\s\S]*"team_players"/).length, 1);
  assert.equal(fake.matching(/FROM "roster_tenures"/).length, 0);
});

// #1668, #1767: a released player and a fresh Practice squad row are Unavailable in
// the run, and getLineup states them as the Start verdict (ADR 0061).
test('getLineup: a released player and a Practice squad row read Unavailable from the run (#1668, #1767)', async (t) => {
  const entries = [
    { id: 1, name: 'Starter', position: 'RB', nfl_team: 'KC', injury_status: null, injury_detail: null, slot: 'RB', ir_attested: false },
    { id: 2, name: 'Released', position: 'RB', nfl_team: null, injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
    { id: 3, name: 'Practice Squad', position: 'RB', nfl_team: 'HOU', injury_status: null, injury_detail: null, slot: 'BENCH', ir_attested: false },
  ];
  const fake = installPositionBaselineWorld(t, {
    entries,
    projections: new Map([
      [1, { mean: 11, median: 11, factors: {} }],
      [2, { mean: 5, median: 5, factors: { availability: NO_TEAM } }],
      [3, { mean: 5, median: 5, factors: { availability: PRACTICE_SQUAD } }],
    ]),
  });

  const lineup = await getLineup({ leagueId: 5, userId: 7, week: 8 });
  const byId = new Map(lineup.entries.map((entry) => [entry.id, entry]));

  assert.equal(byId.get(1).startVerdict.outcome, 'recommendable');
  assert.equal(byId.get(2).startVerdict.reason, 'no_team');
  assert.equal(byId.get(3).startVerdict.reason, 'practice_squad');
  fake.assertClean();
});

test('getLineup: the entries read and the spent read both select the NFL roster status column (#1767)', async (t) => {
  const fake = lineupWorld(t, {
    rows: R_ROWS, roster: R_ROSTER_TODAY, settled: false,
    tenures: R_TENURES, spentRows: R_SPENT,
  });
  await getLineup({ leagueId: 5, userId: 7, week: L_CURRENT_WEEK });
  const entriesRead = fake.matching(/^SELECT "players"\."id"[\s\S]*"team_players"/);
  const spentRead = fake.matching(/"spent_player_id"/);
  assert.equal(entriesRead.length, 1);
  assert.equal(spentRead.length, 1);
  for (const read of [...entriesRead, ...spentRead]) {
    assert.ok(read.text.includes('FROM "player_nfl_roster_status"') && read.text.includes('AS "nfl_roster_status"'), read.text);
  }
});

test('getLineup reads the kickoff lock at the time it is given, so the advice can be asked as of a minute before a kickoff (#1862)', async (t) => {
  const entries = [
    { id: 1, name: 'Starter', position: 'RB', nfl_team: 'BUF', injury_status: null, slot: 'RB', ir_attested: false },
  ];
  t.mock.method(projectionService, 'getWeeklyProjections', async () => projectionService.toWeeklyProjectionResult({
    projections: new Map(),
  }));
  const asOf = new Date('2026-10-11T16:59:00.000Z');
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    // ADR 0058: the save reads the team's open Called shot; none in this world.
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "leagues"/, () => ({ rows: [{ id: 5, current_season: 2026, current_week: 6 }] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: 10 }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({ rows: [{ player_id: 1, position: 'RB' }] })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [{ player_id: 1 }] })],
    [/^SELECT "players"\."id"/, () => ({ rows: entries })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    // BUF kicks off at 17:00: locked at 17:03, still movable at 16:59.
    [/^SELECT "nfl_team" FROM "nfl_games" WHERE "season" = \$1 AND "week" = \$2 AND "kickoff_at"/, (text, params) => ({
      rows: new Date('2026-10-11T17:00:00.000Z') <= params[2] ? [{ nfl_team: 'BUF' }] : [],
    })],
    [/FROM "nfl_games" "ng"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT ON \("game_key"\).*FROM "game_weather_snapshots"/, () => ({ rows: [] })],
  ]).install(t);

  const earlier = await getLineup({ leagueId: 5, userId: 7, week: 6, now: asOf });
  assert.equal(earlier.entries[0].locked, false);
  const later = await getLineup({ leagueId: 5, userId: 7, week: 6, now: new Date('2026-10-11T17:03:00.000Z') });
  assert.equal(later.entries[0].locked, true);
  fake.assertClean();
});

// #2141: Held is one rule in one helper, whoever asks.
const heldEntries = () => [
  { playerId: 1, position: 'RB', slot: 'RB', locked: true }, // kicked off, starting
  { playerId: 2, position: 'RB', slot: 'BENCH', locked: true }, // kicked off, benched
  { playerId: 3, position: 'WR', slot: 'WR' }, // the Called shot's starter
  { playerId: 4, position: 'WR', slot: 'BENCH' }, // the Called shot's benched player
  { playerId: 5, position: 'TE', slot: 'IR' },
  { playerId: 6, position: 'TE', slot: 'BENCH' },
  { playerId: 7, position: 'RB', slot: 'FLEX' },
];

test('heldLineup pins a kicked-off starter, drops a kicked-off bench player and holds a Called shot pair', () => {
  const held = heldLineup(heldEntries(), { calledShot: { starterId: 3, benchedId: 4 } });
  assert.deepEqual([...held.pinned], [[1, 'RB'], [3, 'WR']]);
  assert.deepEqual(held.candidates.map((c) => c.playerId), [6, 7],
    'no kicked-off bench player, no held starter, no IR occupant, no benched half of the shot');
  assert.deepEqual(held.candidates[0], { playerId: 6, position: 'TE' });
  assert.equal(held.entries.find((e) => e.playerId === 4).locked, true);
});

test('heldLineup holds nobody for a Called shot the lineup no longer matches', () => {
  const entries = heldEntries().map((e) => (e.playerId === 3 ? { ...e, slot: 'BENCH' } : e));
  const held = heldLineup(entries, { calledShot: { starterId: 3, benchedId: 4 } });
  assert.deepEqual([...held.pinned], [[1, 'RB']]);
  assert.deepEqual(held.candidates.map((c) => c.playerId), [3, 4, 6, 7]);
});
