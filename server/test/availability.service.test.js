/**
 * The Availability module (CONTEXT.md, Availability) on the fake pool: each
 * hold alone, two holds at once, the Clear time of each, and the state a
 * Player is given for a Team. The roster gate, the Players page and the waiver
 * claim checks all read this one answer.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const { availabilityFor, kickoffHold, HOLD, STATE } = require('../services/availability.service');

const HOUR = 60 * 60 * 1000;
const LEAGUE_ID = 7;
const TEAM = 70; // the viewing Team
const OTHER_TEAM = 71;
const KICKED_TEAM = 'KCK';
// The week's last kickoff, and the clear it starts (waiver_period_hours = 24).
const LAST_KICKOFF = new Date('2026-09-13T12:00:00Z');
const WEEK_CLEAR = new Date(LAST_KICKOFF.getTime() + 24 * HOUR);
const BEFORE_CLEAR = new Date(WEEK_CLEAR.getTime() - 60 * 1000);
const AFTER_CLEAR = new Date(WEEK_CLEAR.getTime() + 60 * 1000);

function league(overrides = {}) {
  return {
    id: LEAGUE_ID,
    draft_status: 'complete',
    current_season: 2026,
    current_week: 2,
    waiver_period_hours: 24,
    waivers_clear_at: null,
    ...overrides,
  };
}

/**
 * A fake pool answering the module's reads from a small world.
 *   rosters: { playerId: teamId }   waiverRows: { playerId: Date }
 *   claims: [playerId]               players: { playerId: nflTeam }
 *   schedule: [{ nfl_team, kickoff_at }] the week's kickoffs
 */
function poolFor({ rosters = {}, waiverRows = {}, claims = [], players = {}, schedule = [] } = {}) {
  return createFakePool([
    [/^SELECT "team_id", "player_id" FROM "team_players"/, (text, [, ids]) => ({
      rows: Object.entries(rosters)
        .filter(([pid]) => ids.includes(Number(pid)))
        .map(([pid, team]) => ({ team_id: team, player_id: Number(pid) })),
    })],
    [/^SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"/, (text, [, ids, now]) => ({
      rows: [
        ...Object.entries(waiverRows)
          .filter(([pid, at]) => ids.includes(Number(pid)) && new Date(at) > new Date(now))
          .map(([pid, at]) => ({ player_id: Number(pid), available_at: at, claim: false })),
        ...claims.filter((pid) => ids.includes(pid)).map((pid) => ({ player_id: pid, available_at: null, claim: true })),
      ],
    })],
    [/^SELECT "id", "nfl_team" FROM "players"/, (text, [ids]) => ({
      rows: ids.filter((id) => id in players).map((id) => ({ id, nfl_team: players[id] })),
    })],
    // kickedOffTeams: the teams whose kickoff has passed at the instant asked.
    [/^SELECT "nfl_team" FROM "nfl_games"/, (text, [, , now]) => ({
      rows: schedule.filter((g) => new Date(g.kickoff_at) <= new Date(now)).map((g) => ({ nfl_team: g.nfl_team })),
    })],
    // weekLastKickoff (weekKickoffs): every game of the week.
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/, () => ({ rows: schedule })],
  ]);
}

async function answerOf(pool, { playerId = 1, leagueRow = league(), teamId = TEAM, ids, now = BEFORE_CLEAR } = {}) {
  const answers = await availabilityFor(pool, {
    league: leagueRow,
    teamId,
    players: [{ id: playerId, ids: ids || [playerId] }],
    now,
  });
  return answers.get(playerId);
}

const KICKOFF_SCHEDULE = [{ nfl_team: KICKED_TEAM, kickoff_at: LAST_KICKOFF }];
const KICKED_PLAYER = { 1: KICKED_TEAM };

test('an unrostered Player with no hold is a free agent, with no Clear time', async () => {
  const answer = await answerOf(poolFor());
  assert.equal(answer.state, STATE.FREE_AGENT);
  assert.equal(answer.clearAt, null);
  assert.deepEqual(answer.holds, []);
});

test('a Player on an unexpired waiver row is on waivers, cleared at the row time', async () => {
  const rowAt = new Date(BEFORE_CLEAR.getTime() + HOUR);
  const answer = await answerOf(poolFor({ waiverRows: { 1: rowAt } }));
  assert.equal(answer.state, STATE.WAIVERS);
  assert.equal(answer.clearAt.getTime(), rowAt.getTime());
  assert.deepEqual(answer.holds, [HOLD.WAIVER_ROW]);
});

test('an expired waiver row is no hold', async () => {
  const expired = new Date(BEFORE_CLEAR.getTime() - HOUR);
  const answer = await answerOf(poolFor({ waiverRows: { 1: expired }, now: BEFORE_CLEAR }));
  assert.equal(answer.state, STATE.FREE_AGENT);
});

test('a pending Waiver claim alone is on waivers, with no Clear time of its own', async () => {
  const answer = await answerOf(poolFor({ claims: [1] }));
  assert.equal(answer.state, STATE.WAIVERS);
  assert.equal(answer.clearAt, null);
  assert.deepEqual(answer.holds, [HOLD.CLAIM]);
});

test('the post-draft blanket window holds an unrostered Player until the league clears it', async () => {
  const blanket = new Date(BEFORE_CLEAR.getTime() + HOUR);
  const answer = await answerOf(poolFor(), { leagueRow: league({ waivers_clear_at: blanket }) });
  assert.equal(answer.state, STATE.WAIVERS);
  assert.equal(answer.clearAt.getTime(), blanket.getTime());
  assert.deepEqual(answer.holds, [HOLD.BLANKET]);
});

test('a rostered Player is not held by the blanket window, and keeps his roster state', async () => {
  const blanket = new Date(BEFORE_CLEAR.getTime() + HOUR);
  const mine = await answerOf(poolFor({ rosters: { 1: TEAM } }), { leagueRow: league({ waivers_clear_at: blanket }) });
  assert.equal(mine.state, STATE.MY_TEAM);
  assert.deepEqual(mine.holds, []);
  const theirs = await answerOf(poolFor({ rosters: { 1: OTHER_TEAM } }), { leagueRow: league({ waivers_clear_at: blanket }) });
  assert.equal(theirs.state, STATE.ROSTERED);
});

test('the kickoff hold alone: a kicked-off unrostered Player before the week clear is on waivers', async () => {
  const answer = await answerOf(poolFor({ players: KICKED_PLAYER, schedule: KICKOFF_SCHEDULE }));
  assert.equal(answer.state, STATE.WAIVERS);
  assert.equal(answer.clearAt.getTime(), WEEK_CLEAR.getTime());
  assert.deepEqual(answer.holds, [HOLD.KICKOFF]);
});

test('the kickoff hold ends at the week clear: the same Player after it is a free agent', async () => {
  const answer = await answerOf(poolFor({ players: KICKED_PLAYER, schedule: KICKOFF_SCHEDULE }), { now: AFTER_CLEAR });
  assert.equal(answer.state, STATE.FREE_AGENT);
  assert.deepEqual(answer.holds, []);
});

test('a League still drafting has no kickoff hold (ADR 0043): a kicked-off Player is a free agent', async () => {
  const answer = await answerOf(poolFor({ players: KICKED_PLAYER, schedule: KICKOFF_SCHEDULE }), {
    leagueRow: league({ draft_status: 'active' }),
  });
  assert.equal(answer.state, STATE.FREE_AGENT);
  assert.deepEqual(answer.holds, []);
});

test('a Player whose team has not kicked off, or has no game this week, is no kickoff hold', async () => {
  const notKicked = await answerOf(poolFor({ players: { 1: 'BYE' }, schedule: KICKOFF_SCHEDULE }));
  assert.equal(notKicked.state, STATE.FREE_AGENT);
  const noTeam = await answerOf(poolFor({ players: {}, schedule: KICKOFF_SCHEDULE }));
  assert.equal(noTeam.state, STATE.FREE_AGENT);
});

test('two holds at once: a waiver row and a pending claim both apply, the Clear time is the row time', async () => {
  const rowAt = new Date(BEFORE_CLEAR.getTime() + HOUR);
  const answer = await answerOf(poolFor({ waiverRows: { 1: rowAt }, claims: [1] }));
  assert.equal(answer.state, STATE.WAIVERS);
  assert.equal(answer.clearAt.getTime(), rowAt.getTime());
  assert.deepEqual(answer.holds, [HOLD.WAIVER_ROW, HOLD.CLAIM]);
});

test('two holds at once: the kickoff hold and the blanket window clear at the later of the two', async () => {
  const blanket = new Date(WEEK_CLEAR.getTime() + HOUR);
  const answer = await answerOf(poolFor({ players: KICKED_PLAYER, schedule: KICKOFF_SCHEDULE }), {
    leagueRow: league({ waivers_clear_at: blanket }),
  });
  assert.equal(answer.clearAt.getTime(), blanket.getTime());
  assert.deepEqual(answer.holds, [HOLD.BLANKET, HOLD.KICKOFF]);
});

test('two holds at once: a kicked-off Player on a later waiver row clears at the row, not the week clear', async () => {
  const rowAt = new Date(WEEK_CLEAR.getTime() + 2 * HOUR);
  const answer = await answerOf(poolFor({ players: KICKED_PLAYER, schedule: KICKOFF_SCHEDULE, waiverRows: { 1: rowAt } }));
  assert.equal(answer.clearAt.getTime(), rowAt.getTime());
  assert.deepEqual(answer.holds, [HOLD.WAIVER_ROW, HOLD.KICKOFF]);
});

test('the gate reads holds whatever the roster: a rostered Player with a waiver row still reports it', async () => {
  const rowAt = new Date(BEFORE_CLEAR.getTime() + HOUR);
  const answer = await answerOf(poolFor({ rosters: { 1: OTHER_TEAM }, waiverRows: { 1: rowAt } }));
  assert.equal(answer.state, STATE.ROSTERED);
  assert.deepEqual(answer.holds, [HOLD.WAIVER_ROW]);
  assert.equal(answer.clearAt, null);
});

test('a Player is answered by his identity set: a hold on any of his ids holds him', async () => {
  const rowAt = new Date(BEFORE_CLEAR.getTime() + HOUR);
  const answer = await answerOf(poolFor({ waiverRows: { 2: rowAt } }), { ids: [1, 2] });
  assert.equal(answer.state, STATE.WAIVERS);
  assert.deepEqual(answer.holds, [HOLD.WAIVER_ROW]);
});

test('a roster on any of his ids is his roster state', async () => {
  const answer = await answerOf(poolFor({ rosters: { 2: TEAM } }), { ids: [1, 2] });
  assert.equal(answer.state, STATE.MY_TEAM);
});

test('kickoffHold reads the teams that kicked off, bounded by the week clear', async () => {
  const before = await kickoffHold(poolFor({ schedule: KICKOFF_SCHEDULE }), { league: league(), now: BEFORE_CLEAR });
  assert.deepEqual([...before.teams], [KICKED_TEAM]);
  assert.equal(before.clearAt.getTime(), WEEK_CLEAR.getTime());
  const after = await kickoffHold(poolFor({ schedule: KICKOFF_SCHEDULE }), { league: league(), now: AFTER_CLEAR });
  assert.deepEqual([...after.teams], []);
});

test('an empty player list answers nothing and reads nothing', async () => {
  const pool = poolFor();
  const answers = await availabilityFor(pool, { league: league(), teamId: TEAM, players: [], now: BEFORE_CLEAR });
  assert.equal(answers.size, 0);
  assert.equal(pool.calls.length, 0);
});
