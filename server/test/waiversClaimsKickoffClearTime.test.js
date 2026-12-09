const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const waiverRouter = require('../routes/waivers.router');
const { createFakePool, select } = require('./helpers/fakePool');

// #3362: a pending claim's Clear time is the Availability answer for its Player, so
// the kickoff hold reaches the Waivers page at the moment the Players list shows it,
// not at the next scheduler tick that writes the waiver row.

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'waivers-claims-kickoff-clear-time-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use('/api/waivers', waiverRouter);

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const KC_KICKOFF = new Date(Date.now() - HOUR);
const DEN_KICKOFF = new Date(Date.now() + 3 * DAY);
const WEEK_CLEAR = new Date(DEN_KICKOFF.getTime() + 48 * HOUR);
const ROW_AT = new Date(Date.now() + 6 * DAY);

const LEAGUE = {
  id: 1,
  waiver_type: 'priority',
  waiver_period_hours: 48,
  faab_budget: null,
  waivers_clear_at: null,
  current_season: 2026,
  current_week: 1,
  draft_status: 'complete',
};
const PLAYERS = [
  { id: 501, nfl_team: 'KC' },
  { id: 502, nfl_team: 'DEN' },
  { id: 503, nfl_team: 'KC' },
  { id: 504, nfl_team: 'KC' },
];

// Team 31 holds one pending claim on `playerId`. `storedClearAt` is what the claims
// select returns for it: CLEAR_TIME_SQL's stored-row read, null with no row.
async function pendingClaimClearAt(t, { playerId, storedClearAt = null, waiverRows = [], teamRows = [] }) {
  createFakePool([
    [/^SELECT \* FROM "teams" WHERE "league_id"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 7 }] })],
    [select('leagues'), () => ({ rows: [LEAGUE] })],
    // kickedOffTeams: only KC has kicked off.
    [/"kickoff_at" <=/, () => ({ rows: [{ nfl_team: 'KC' }] })],
    // weekKickoffs: KC kicked off an hour ago, DEN kicks off in three days.
    [/^SELECT "nfl_team", "kickoff_at" FROM "nfl_games"/, () => ({
      rows: [{ nfl_team: 'KC', kickoff_at: KC_KICKOFF }, { nfl_team: 'DEN', kickoff_at: DEN_KICKOFF }],
    })],
    [select('players'), (text, params) => ({ rows: PLAYERS.filter((p) => params[0].includes(p.id)) })],
    [select('team_players'), (text, params) => ({ rows: teamRows.filter((r) => params[1].includes(r.player_id)) })],
    [select('waiver_players'), (text, params) => ({ rows: waiverRows.filter((r) => params[1].includes(r.player_id)) })],
    [select('waiver_claims'), () => ({
      rows: [{ id: 1, team_id: 31, player_id: playerId, status: 'pending', processed_at: null, clear_at: storedClearAt }],
    })],
  ]).install(t);

  const token = signToken({ id: 7, username: 'member' });
  const response = await request(app)
    .get('/api/waivers?leagueId=1')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.myClaims.length, 1);
  return response.body.myClaims[0].clear_at;
}

test('a pending claim on a Player whose team kicked off carries the week clear, not null (#3362 a)', async (t) => {
  // Red today: no stored row, so CLEAR_TIME_SQL answers null until the tick writes one.
  const clearAt = await pendingClaimClearAt(t, { playerId: 501 });
  assert.equal(clearAt, WEEK_CLEAR.toISOString(), 'the last kickoff of the week (DEN) plus the waiver period');
});

test('a pending claim on a Player whose team has not kicked off carries no Clear time (#3362 b)', async (t) => {
  const clearAt = await pendingClaimClearAt(t, { playerId: 502 });
  assert.equal(clearAt, null, 'no kickoff hold on DEN, so the claim has no Clear time');
});

test('a kicked-off Player with a later stored waiver row carries the row time, not the week clear (#3362 c)', async (t) => {
  const clearAt = await pendingClaimClearAt(t, {
    playerId: 503,
    storedClearAt: ROW_AT,
    waiverRows: [{ player_id: 503, available_at: ROW_AT, claim: false }],
  });
  assert.equal(clearAt, ROW_AT.toISOString(), 'the greater of the row and the week clear');
});

test('a kicked-off Player another Team rosters carries no Clear time (#3362 d)', async (t) => {
  const clearAt = await pendingClaimClearAt(t, {
    playerId: 504,
    teamRows: [{ team_id: 32, player_id: 504 }],
  });
  assert.equal(clearAt, null, 'a rostered Player has no Clear time');
});
