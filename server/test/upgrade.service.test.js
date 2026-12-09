const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const projectionService = require('../services/projection.service');
const { upgradesFor, upgradeOver } = require('../services/upgrade.service');

const slots = (...specs) => specs.map(([key, count, eligiblePositions]) => ({ key, label: key, count, eligiblePositions }));
const RB1 = slots(['RB', 1, ['RB']]);

// ---------------------------------------------------------------------------
// upgradeOver: pure, a stub run and no pool. `players` maps id to the run's
// number and, optionally, its Start verdict.
// ---------------------------------------------------------------------------

const AVAILABLE = { outcome: 'recommendable', reason: null, numberTrusted: true };
const stubRun = (players) => ({
  pointsFor: (id) => (players[id] ? players[id].points : null),
  startVerdictFor: (id) => (players[id] && players[id].verdict) || AVAILABLE,
});
const row = (playerId, position, slot, extra = {}) => ({
  playerId, name: `p${playerId}`, position, slot, kickedOff: false, ...extra,
});
const OUT = { outcome: 'unavailable', reason: 'out', numberTrusted: false };
const BACKUP = { outcome: 'not_recommended', reason: 'backup', numberTrusted: false };
const BASELINE = { outcome: 'not_recommended', reason: 'position_baseline', numberTrusted: false };
const DOUBTFUL = { outcome: 'not_recommended', reason: 'doubtful', numberTrusted: true };

test('upgradeOver: an Unavailable starter counts as zero, so a healthy bench player fills his slot and is netted out', () => {
  // The engine keeps the Out starter's full 20; counted at 20 he would hide every Upgrade.
  const roster = [row(1, 'RB', 'RB'), row(2, 'RB', 'BENCH')];
  const run = (candidate) => stubRun({ 1: { points: 20, verdict: OUT }, 2: { points: 12 }, 99: { points: candidate } });
  const over = (candidate) => upgradeOver({ roster, candidate: { id: 99, position: 'RB' }, run: run(candidate), rosterSlots: RB1 });
  assert.deepEqual(over(10).upgrade, { points: 0, overPlayer: null, slot: null });
  assert.deepEqual(over(15).upgrade, {
    points: 3,
    overPlayer: { id: 2, name: 'p2', points: 12, unavailable: null },
    slot: 'RB',
  });
});

test('upgradeOver: overPlayer carries the Unavailable reason and his zeroed points', () => {
  const { upgrade } = upgradeOver({
    roster: [row(21, 'WR', 'WR')],
    candidate: { id: 99, position: 'WR' },
    run: stubRun({ 21: { points: 15, verdict: { ...OUT, reason: 'bye' } }, 99: { points: 10 } }),
    rosterSlots: slots(['WR', 1, ['WR']]),
  });
  assert.equal(upgrade.points, 10);
  assert.deepEqual(upgrade.overPlayer, { id: 21, name: 'p21', points: 0, unavailable: 'bye' });
});

test('upgradeOver: a rostered Backup quarterback is zeroed, so a starter QB keeps his Upgrade', () => {
  const { upgrade } = upgradeOver({
    roster: [row(1, 'QB', 'QB')],
    candidate: { id: 99, position: 'QB' },
    run: stubRun({ 1: { points: 15, verdict: BACKUP }, 99: { points: 12 } }),
    rosterSlots: slots(['QB', 1, ['QB']]),
  });
  assert.equal(upgrade.points, 12);
  assert.deepEqual(upgrade.overPlayer, { id: 1, name: 'p1', points: 0, unavailable: 'backup' });
});

test('upgradeOver: an Unavailable, Position-baseline or Backup candidate is refused; a Doubtful one keeps his Upgrade', () => {
  const roster = [row(1, 'RB', 'RB')];
  const over = (verdict) => upgradeOver({
    roster, candidate: { id: 99, position: 'RB' }, rosterSlots: RB1, dropPlayerId: 1,
    run: stubRun({ 1: { points: 5 }, 99: { points: 15, verdict } }),
  });
  for (const verdict of [OUT, BASELINE, BACKUP]) assert.deepEqual(over(verdict), { upgrade: null, swapNet: null });
  const doubtful = over(DOUBTFUL);
  assert.equal(doubtful.upgrade.points, 10);
  assert.equal(doubtful.swapNet, 10);
});

// Ricky Barber's row in 2026 week 9: one game, from 2025, so the engine wrote no
// Position-baseline marker and that game is most of his number (ADR 0053 as amended).
test('upgradeOver: a candidate whose only evidence is one old game is refused, through the real Weekly projection read', () => {
  const stored = (median, recentProduction) => ({
    mean: median, median,
    factors: { availability: { available: true }, dataQuality: { reasons: ['small sample'] }, recentProduction },
  });
  const run = projectionService.toWeeklyProjectionResult({
    week: 9,
    projections: new Map([
      [1, stored(6.85, { games: 30, effectiveGames: 9.4 })],
      [99, stored(9.77, { games: 1, effectiveGames: 0.21 })],
    ]),
  });
  assert.deepEqual(
    upgradeOver({ roster: [row(1, 'RB', 'RB')], candidate: { id: 99, position: 'RB' }, rosterSlots: RB1, run }),
    { upgrade: null, swapNet: null },
  );
});

test('upgradeOver: a Swap net goes negative when the drop is worth more than the candidate, and is null with no drop', () => {
  const roster = [row(1, 'RB', 'RB'), row(2, 'RB', 'BENCH')];
  const run = stubRun({ 1: { points: 20 }, 2: { points: 5 }, 99: { points: 8 } });
  const args = { roster, candidate: { id: 99, position: 'RB' }, run, rosterSlots: RB1 };
  const withDrop = upgradeOver({ ...args, dropPlayerId: 1 });
  assert.equal(withDrop.swapNet, -12); // RB 8 replaces RB 20
  assert.equal(withDrop.upgrade.points, 0); // the Upgrade never takes the drop
  assert.equal(upgradeOver(args).swapNet, null);
});

test('upgradeOver: a kicked-off starter is pinned and a kicked-off bench player is no lineup candidate', () => {
  const over = (roster, points) => upgradeOver({
    roster, candidate: { id: 99, position: 'RB' }, rosterSlots: RB1, run: stubRun({ ...points, 99: { points: 20 } }),
  }).upgrade;
  assert.deepEqual(over([row(1, 'RB', 'RB', { kickedOff: true })], { 1: { points: 5 } }), { points: 0, overPlayer: null, slot: null });
  assert.equal(over([row(1, 'RB', 'RB'), row(2, 'RB', 'BENCH', { kickedOff: true })], { 1: { points: 5 }, 2: { points: 30 } }).points, 15);
});

test('upgradeOver: overPlayer on a tie does not depend on the input order of the roster', () => {
  const rbs = [row(1, 'RB', 'RB'), row(2, 'RB', 'BENCH')];
  const run = stubRun({ 1: { points: 8 }, 2: { points: 8 }, 99: { points: 12 } });
  const over = (roster) => upgradeOver({ roster, candidate: { id: 99, position: 'RB' }, run, rosterSlots: RB1 });
  assert.deepEqual(over([...rbs].reverse()), over(rbs));
});

test('upgradeOver: a gain that arrives through a FLEX chain is found, and an empty slot has no overPlayer', () => {
  const flex = slots(['RB', 1, ['RB']], ['FLEX', 1, ['RB', 'WR']]);
  const chain = upgradeOver({
    roster: [row(1, 'RB', 'RB'), row(2, 'WR', 'FLEX')],
    candidate: { id: 99, position: 'RB' },
    run: stubRun({ 1: { points: 9 }, 2: { points: 8 }, 99: { points: 20 } }),
    rosterSlots: flex,
  }).upgrade;
  assert.equal(chain.points, 12);
  assert.equal(chain.overPlayer.id, 2);

  const empty = upgradeOver({
    roster: [row(10, 'RB', 'RB')],
    candidate: { id: 99, position: 'QB' },
    run: stubRun({ 10: { points: 25 }, 99: { points: 18 } }),
    rosterSlots: slots(['RB', 1, ['RB']], ['QB', 1, ['QB']]),
  }).upgrade;
  assert.deepEqual(empty, { points: 18, overPlayer: null, slot: 'QB' });
});

// ---------------------------------------------------------------------------
// upgradesFor: the live read over a fake pool. One WR slot, one weak starter
// (999, 5 points), candidates on BUF; the league is in week 1.
// ---------------------------------------------------------------------------

const NOW = new Date('2026-09-13T12:00:00Z');
const WK1_AFTER_NOW = '2026-09-13T17:00:00Z';
const WK1_BEFORE_NOW = '2026-09-13T08:00:00Z';
const WK2 = '2026-09-20T17:00:00Z';
const TEAM = { id: 10 };
const CANDIDATE = 55;
const LEAGUE = {
  id: 3,
  current_season: 2026,
  current_week: 1,
  best_ball: false,
  regular_season_weeks: 14,
  playoff_teams: 4,
  waivers_clear_at: null,
  roster_slots: slots(['WR', 1, ['WR']]),
};
const game = (nfl_team, week, kickoff_at) => ({ nfl_team, week, kickoff_at: new Date(kickoff_at) });

const WEAK_STARTER = { player_id: 999, slot: 'WR', name: 'Weak Starter', position: 'WR', nfl_team: null };

// `position`, `lineup`, `numbers`, `availability` and `kickedTeams` default to the WR world; the RB cases below set them.
function world(t, { league = LEAGUE, schedule, waiverRows = [], ownRosterRows = [], identitiesById = {}, nflTeam = 'BUF', candidates = [CANDIDATE], position = 'WR', lineup = [WEAK_STARTER], numbers = {}, availability = {}, kickedTeams = [], weekKickoffRows = [], playerStats = [] }) {
  const fake = createFakePool([
    // materializeLineupForRead calls the module's own materializeLineup, which no module mock reaches (#3377): an empty roster is a no-op.
    [/^SELECT 1 FROM "matchups"/, () => ({ rows: [] })],
    [/^SELECT "team_players"\."player_id", "players"\."position"/, () => ({ rows: [] })],
    [/^(SAVEPOINT|ROLLBACK TO SAVEPOINT|RELEASE SAVEPOINT) lineup_preview$/, () => ({ rows: [] })],
    [/^SELECT "player_id", "week", "stats"->>/, () => ({ rows: playerStats })],
    [/^SELECT "nfl_team", "week", "kickoff_at" FROM "nfl_games"/, () => ({ rows: schedule })],
    // The Availability module's hold read and roster read (#3195): the first-playable-week read takes them from there.
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, () => ({
      rows: waiverRows.map((row) => ({ ...row, claim: false })),
    })],
    [/^SELECT "team_id", "player_id" FROM "team_players" WHERE "league_id"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/, () => ({ rows: weekKickoffRows })],
    [/^SELECT "id", "nfl_team" FROM "players" WHERE "id" = ANY/, () => ({
      rows: candidates.map((id) => ({ id, nfl_team: nflTeam })),
    })],
    [/^SELECT "lineup_entries"\."player_id"/, () => ({ rows: lineup })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: kickedTeams.map((nfl_team) => ({ nfl_team })) })],
    // Every players row sharing a candidate's identity: the scalar form for one id, the batch form for many.
    [/^WITH "target" AS \(/, (text, params) => (text.includes('ANY($1::int[])')
      ? { rows: params[0].flatMap((id) => (identitiesById[id] || [id]).map((identity_id) => ({ requested_id: id, identity_id }))) }
      : { rows: (identitiesById[params[0]] || [params[0]]).map((id) => ({ id })) })],
    [/^SELECT "player_id" FROM "team_players" WHERE "team_id" = \$1$/, () => ({ rows: ownRosterRows })],
    [/^SELECT "id", "position", "nfl_team" FROM "players" WHERE "id" = ANY/, () => ({
      rows: candidates.map((id) => ({ id, position, nfl_team: nflTeam })),
    })],
  ]);
  fake.install(t);
  const calls = [];
  t.mock.method(projectionService, 'getWeeklyProjections', async (options) => {
    calls.push(options);
    const points = (id) => (id in numbers ? numbers[id] : (id === 999 ? 5 : (options.week === 1 ? 14 : 11)));
    return projectionService.toWeeklyProjectionResult({
      projections: new Map(options.playerIds.map((id) => [id, {
        mean: points(id), median: points(id), factors: { availability: availability[id] || { available: true } },
      }])),
    });
  });
  return { calls, league, fake };
}

const read = (league, ids = [CANDIDATE]) => upgradesFor({ league, team: TEAM, week: 1, candidateIds: ids, now: NOW });

test('upgradesFor: a waiver candidate is read in the week his Clear time lands in and carries it as `week`', async (t) => {
  const schedule = [game('BUF', 1, WK1_AFTER_NOW), game('BUF', 2, WK2)];
  world(t, { schedule, waiverRows: [{ player_id: CANDIDATE, available_at: new Date('2026-09-14T00:00:00Z') }] });
  const { upgrades, pointsFor } = await read(LEAGUE);
  assert.deepEqual(upgrades.get(CANDIDATE), {
    points: 6, overPlayer: { id: 999, name: 'Weak Starter', points: 5, unavailable: null }, slot: 'WR', week: 2,
  });
  assert.equal(pointsFor(CANDIDATE), 11, 'the tie-break number is his own week\'s read');
});

test('upgradesFor: a candidate on the caller\'s roster under a duplicate identity id gets null', async (t) => {
  world(t, {
    schedule: [game('BUF', 1, WK1_AFTER_NOW)],
    identitiesById: { [CANDIDATE]: [CANDIDATE, 5500] },
    ownRosterRows: [{ player_id: 5500 }],
  });
  const { upgrades } = await read(LEAGUE);
  assert.equal(upgrades.get(CANDIDATE), null);
});

test('upgradesFor: in a batch, the duplicate-identity candidate gets null and an unrelated one keeps a real Upgrade', async (t) => {
  world(t, {
    schedule: [game('BUF', 1, WK1_AFTER_NOW)],
    candidates: [CANDIDATE, 56],
    identitiesById: { [CANDIDATE]: [CANDIDATE, 5500] },
    ownRosterRows: [{ player_id: 5500 }],
  });
  const { upgrades } = await read(LEAGUE, [CANDIDATE, 56]);
  assert.equal(upgrades.get(CANDIDATE), null, 'his sibling identity row is already on the caller\'s roster');
  assert.equal(upgrades.get(56).points, 9, 'an unrelated candidate still gets his Upgrade (WR 14 over WR 5)');
});

test('upgradesFor: a best ball league gets null for every candidate', async (t) => {
  world(t, { schedule: [game('BUF', 1, WK1_AFTER_NOW)] });
  const { upgrades, swapNets } = await read({ ...LEAGUE, best_ball: true }, [CANDIDATE, 56]);
  assert.deepEqual([...upgrades], [[CANDIDATE, null], [56, null]]);
  assert.equal(swapNets.size, 0);
});

test('upgradesFor: run is the current week\'s read, one getWeeklyProjections call for it', async (t) => {
  const { calls } = world(t, { schedule: [game('BUF', 1, WK1_BEFORE_NOW), game('BUF', 2, WK2)] });
  const { upgrades, run } = await read(LEAGUE);
  assert.equal(upgrades.get(CANDIDATE).week, 2);
  assert.deepEqual(calls.map((c) => c.week), [1, 2]);
  assert.equal(calls.filter((c) => c.week === 1).length, 1);
  assert.equal(run.pointsFor(CANDIDATE), 14, 'run is week 1\'s read even when the candidate is read in week 2');
});

test('upgradesFor: a drop adds the Swap net in the candidate\'s own week', async (t) => {
  world(t, { schedule: [game('BUF', 1, WK1_AFTER_NOW)] });
  const { swapNets } = await upgradesFor({
    league: LEAGUE, team: TEAM, week: 1, candidateIds: [CANDIDATE], dropPlayerId: 999, now: NOW,
  });
  assert.deepEqual(swapNets.get(CANDIDATE), { points: 9, week: 1 }); // WR 14 replaces WR 5
});

test('upgradesFor: a candidate with No NFL team gets null: the engine still carries his old pace', async (t) => {
  world(t, { schedule: [game('BUF', 1, WK1_AFTER_NOW)], nflTeam: null });
  const { upgrades } = await read(LEAGUE);
  assert.equal(upgrades.get(CANDIDATE), null);
});

// The IR-slot occupant (ADR 0055, amended 2026-12-03). One RB slot: the starter 998 is on bye (Unavailable,
// so his engine number 20 counts as 0), the stashed RB 997 sits in the IR slot at 9, the candidate RB 55 projects 6.
const RB_LEAGUE = { ...LEAGUE, roster_slots: RB1 };
const BYE_STARTER = { player_id: 998, slot: 'RB', name: 'Bye Starter', position: 'RB', nfl_team: 'DET' };
const rbWorld = (t, { stash = {}, kickedTeams = [] } = {}) => world(t, {
  league: RB_LEAGUE,
  position: 'RB',
  schedule: [game('BUF', 1, WK1_AFTER_NOW)],
  lineup: [BYE_STARTER, { player_id: 997, slot: 'IR', name: 'Stashed RB', position: 'RB', nfl_team: 'KC', injury_status: null, ir_attested: false, ...stash }],
  numbers: { 998: 20, 997: 9, 55: 6 },
  availability: { 998: { available: false, reason: 'bye' } },
  kickedTeams,
});

test('upgradesFor: an IR occupant whose stash is not valid counts as a bench player, so a candidate who adds nothing reads 0', async (t) => {
  rbWorld(t);
  const { upgrades } = await read(RB_LEAGUE);
  assert.equal(upgrades.get(CANDIDATE).points, 0, 'the stashed RB (9) fills the bye starter\'s slot; the candidate (6) would not');
});

test('upgradesFor: an IR occupant with injury status Out has a valid stash, so he stays out and the candidate reads 6', async (t) => {
  rbWorld(t, { stash: { injury_status: 'O' } });
  const { upgrades } = await read(RB_LEAGUE);
  assert.equal(upgrades.get(CANDIDATE).points, 6);
});

test('upgradesFor: an attested IR occupant has a valid stash, so he stays out and the candidate reads 6', async (t) => {
  rbWorld(t, { stash: { ir_attested: true } });
  const { upgrades } = await read(RB_LEAGUE);
  assert.equal(upgrades.get(CANDIDATE).points, 6);
});

test('upgradesFor: a Swap net is read over the roster with the counted IR occupant in it', async (t) => {
  rbWorld(t);
  const { swapNets } = await upgradesFor({
    league: RB_LEAGUE, team: TEAM, week: 1, candidateIds: [CANDIDATE], dropPlayerId: 998, now: NOW,
  });
  // Dropping the bye starter, the stashed RB covers his slot: the candidate (6) adds nothing, so the net is 0 (6 without him).
  assert.deepEqual(swapNets.get(CANDIDATE), { points: 0, week: 1 });
});

test('upgradesFor: a counted IR occupant whose game has kicked off this week is held, so the candidate reads 6', async (t) => {
  rbWorld(t, { kickedTeams: ['KC'] });
  const { upgrades } = await read(RB_LEAGUE);
  assert.equal(upgrades.get(CANDIDATE).points, 6);
});

// ADR 0072: from week 3 a candidate with fewer than two Appearances in the season's weeks before the current one has no Upgrade.
const WK13 = '2026-12-06T17:00:00Z';
const WEEK13 = [game('BUF', 13, WK13)];
// The read's rows: one per stat row, with its gameTeam label and whether its line has a figure.
const figureRow = (player_id, week) => ({ player_id, week, game_team: null, has_figure: true });
const labelRow = (player_id, week) => ({ player_id, week, game_team: 'BUF', has_figure: false });
const blankRow = (player_id, week) => ({ player_id, week, game_team: null, has_figure: false });
// The league's current week is the week read: a candidate's Appearances count only before it.
const readAt = (week, { league = LEAGUE, ids = [CANDIDATE], dropPlayerId = null } = {}) =>
  upgradesFor({ league: { ...league, current_week: week }, team: TEAM, week, candidateIds: ids, dropPlayerId, now: NOW });

test('upgradesFor: from week 3 a candidate with one Appearance this season has no Upgrade and no Swap net', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 12)] });
  const { upgrades, swapNets } = await readAt(13, { dropPlayerId: 999 });
  assert.equal(upgrades.get(CANDIDATE), null);
  assert.equal(swapNets.has(CANDIDATE), false);
});

test('upgradesFor: from week 3 two Appearances keep a candidate\'s Upgrade', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 11), figureRow(CANDIDATE, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE).points, 9);
});

test('upgradesFor: week 2 is exempt, so one Appearance keeps the Upgrade', async (t) => {
  world(t, { schedule: [game('BUF', 2, WK2)], numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 1)] });
  assert.equal((await readAt(2)).upgrades.get(CANDIDATE).points, 9);
});

test('upgradesFor: a stat row whose values are all zero is not an Appearance', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 11), blankRow(CANDIDATE, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE), null);
});

test('upgradesFor: Appearances under a second identity id count toward the candidate', async (t) => {
  world(t, {
    schedule: WEEK13,
    identitiesById: { [CANDIDATE]: [CANDIDATE, 5500] },
    numbers: { [CANDIDATE]: 14, 999: 5 },
    playerStats: [figureRow(CANDIDATE, 11), figureRow(5500, 12)],
  });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE).points, 9);
});

test('upgradesFor: a roster starter with no stat rows keeps his projection in the baseline', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 6, 999: 5 }, playerStats: [figureRow(CANDIDATE, 11), figureRow(CANDIDATE, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE).points, 1);
});

for (const position of ['K', 'DEF']) {
  test(`upgradesFor: from week 3 a ${position} with no Appearances keeps his Upgrade`, async (t) => {
    const league = { ...LEAGUE, roster_slots: slots([position, 1, [position]]) };
    world(t, { league, schedule: WEEK13, position, lineup: [{ ...WEAK_STARTER, slot: position, position }], numbers: { [CANDIDATE]: 14, 999: 5 } });
    assert.equal((await readAt(13, { league })).upgrades.get(CANDIDATE).points, 9);
  });
}

test('upgradesFor: from week 3 a defensive lineman with one Appearance has no Upgrade', async (t) => {
  const league = { ...LEAGUE, roster_slots: slots(['DL', 1, ['DT']]) };
  world(t, { league, schedule: WEEK13, position: 'DT', lineup: [{ ...WEAK_STARTER, slot: 'DL', position: 'DT' }], numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 12)] });
  assert.equal((await readAt(13, { league })).upgrades.get(CANDIDATE), null);
});

test('upgradesFor: the same two rows under two identity ids in one week are one Appearance', async (t) => {
  world(t, { schedule: WEEK13, identitiesById: { [CANDIDATE]: [CANDIDATE, 5500] }, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 12), figureRow(5500, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE), null);
});

test('upgradesFor: the same two rows in different weeks are two Appearances', async (t) => {
  world(t, { schedule: WEEK13, identitiesById: { [CANDIDATE]: [CANDIDATE, 5500] }, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 11), figureRow(5500, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE).points, 9);
});

test('upgradesFor: a row dated the current week is not an Appearance yet', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 12), figureRow(CANDIDATE, 13)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE), null);
});

test('upgradesFor: a week whose line has no figures but a gameTeam label is an Appearance', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 11), labelRow(CANDIDATE, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE).points, 9);
});

test('upgradesFor: the same week with the label removed is not an Appearance', async (t) => {
  world(t, { schedule: WEEK13, numbers: { [CANDIDATE]: 14, 999: 5 }, playerStats: [figureRow(CANDIDATE, 11), blankRow(CANDIDATE, 12)] });
  assert.equal((await readAt(13)).upgrades.get(CANDIDATE), null);
});

test('upgradesFor: a batch of candidates reads player_stats once', async (t) => {
  const { fake } = world(t, { schedule: WEEK13, candidates: [55, 56, 57], numbers: { 55: 14, 56: 14, 57: 14, 999: 5 } });
  await readAt(13, { ids: [55, 56, 57] });
  assert.equal(fake.matching(/FROM "player_stats"/).length, 1);
});

// #3195 b: the Clear time is the Availability module's, kickoff hold included. BUF kicked off in week 1
// (before NOW), so the week clear is that kickoff plus waiver_period_hours.
const WK3 = '2026-09-27T17:00:00Z';
const kickedLeague = (waiver_period_hours) => ({ ...LEAGUE, draft_status: 'complete', waiver_period_hours });
const kickedBufWorld = (t, league) => world(t, {
  league,
  schedule: [game('BUF', 1, WK1_BEFORE_NOW), game('BUF', 2, WK2), game('BUF', 3, WK3)],
  kickedTeams: ['BUF'],
  weekKickoffRows: [{ nfl_team: 'BUF', kickoff_at: new Date(WK1_BEFORE_NOW) }],
});

test('upgradesFor (#3195 b): a kicked-off Player whose Clear time falls after his next kickoff joins at the first game after it', async (t) => {
  // 08:00 13 Sep + 336h = 08:00 27 Sep: after his 20 Sep kickoff, before his 27 Sep one.
  const league = kickedLeague(336);
  kickedBufWorld(t, league);
  const { upgrades } = await read(league);
  assert.equal(upgrades.get(CANDIDATE).week, 3);
});

test('upgradesFor (#3195 b control): a Clear time before his next kickoff keeps the next week', async (t) => {
  // 08:00 13 Sep + 72h = 08:00 16 Sep: before his 20 Sep kickoff.
  const league = kickedLeague(72);
  kickedBufWorld(t, league);
  const { upgrades } = await read(league);
  assert.equal(upgrades.get(CANDIDATE).week, 2);
});

test('upgradesFor of a later week rolls its materialized lineup rows back (#3377)', async (t) => {
  const { fake } = world(t, { schedule: [game('BUF', 1, WK1_AFTER_NOW), game('BUF', 2, WK2)] });
  await upgradesFor({ league: LEAGUE, team: TEAM, week: 2, candidateIds: [CANDIDATE], now: NOW });
  for (const verb of ['SAVEPOINT', 'ROLLBACK TO SAVEPOINT', 'RELEASE SAVEPOINT']) {
    assert.equal(fake.matching(new RegExp(`^${verb} lineup_preview$`)).length, 1, verb);
  }
  const at = (re) => fake.calls.findIndex((c) => re.test(c.text));
  assert.ok(at(/^ROLLBACK TO SAVEPOINT/) > at(/^SELECT "lineup_entries"\."player_id"/), 'the rollback comes after the read of the week');
});

test('upgradesFor of the current week keeps them (#3377)', async (t) => {
  const { fake } = world(t, { schedule: [game('BUF', 1, WK1_AFTER_NOW)] });
  await read(LEAGUE);
  assert.equal(fake.matching(/SAVEPOINT/).length, 0);
});
