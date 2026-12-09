const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const waivers = require('../services/waiver.service');
const waiverRouter = require('../routes/waivers.router');
const { CLEAR_TIME_SQL } = require('../services/availability.service');

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'waiver-claim-target-route-test-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const app = express();
app.use('/api/waivers', waiverRouter);

test('GET claim-target returns the server-approved blanket-waiver player', async (t) => {
  const original = waivers.claimTarget;
  const calls = [];
  waivers.claimTarget = async (args) => {
    calls.push(args);
    return { id: 8, name: 'Blanket Waiver Player', position: 'WR', nfl_team: 'DAL' };
  };
  t.after(() => {
    if (original === undefined) delete waivers.claimTarget;
    else waivers.claimTarget = original;
  });

  const token = signToken({ id: 7, username: 'member' });
  const response = await request(app)
    .get('/api/waivers/claim-target?leagueId=1&playerId=8')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(response.body.player, {
    id: 8,
    name: 'Blanket Waiver Player',
    position: 'WR',
    nfl_team: 'DAL',
  });
  assert.deepEqual(calls, [{ leagueId: 1, userId: 7, playerId: 8 }]);
});

// #1794: the legacy Pool-projection suggestions endpoint is retired (no
// caller since #1310/#1365; ADR 0040 says Pool projection leaves waivers).
// requireAuth still runs for every request the router sees, so an
// authenticated caller reaches the "no route matched" 404, not a 401.
//
// Pinned to EXPRESS'S OWN no-route 404, not just any 404: if the route were
// ever restored and hit a reachable Postgres with no league 1,
// waiverSuggestions would throw DecisionError(404, 'league not found') and a
// bare status check would stay green for the wrong reason. That refusal is a
// JSON body ({ error: '...' }); the unmatched-route 404 below has no parsed
// body and its text names the missing route, so asserting both catches a
// restored route even when nothing else in this suite would.
test('GET /api/waivers/suggestions is retired: an authenticated caller gets Express\'s no-route 404', async (t) => {
  const token = signToken({ id: 7, username: 'member' });
  const response = await request(app)
    .get('/api/waivers/suggestions?leagueId=1')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 404, JSON.stringify(response.body));
  assert.deepEqual(response.body, {}, 'no parsed JSON error body - a restored route\'s DecisionError(404) would have one');
  assert.match(response.text, /Cannot GET/, 'the no-route-matched page, not a route-handler refusal');
});

// --- GET /api/waivers myClaims carries the Winning bid (#1611, ADR 0049) -----
// The fake pool answers what the route asks; the assertions are on what it
// asks (whose claims, which columns) and on what it hands back.
const { createFakePool, select } = require('./helpers/fakePool');

test('GET /api/waivers: myClaims carry the winning team and Winning bid, and only the caller\'s own claims are read', async (t) => {
  const lostClaim = {
    id: 1, team_id: 31, player_id: 500, bid: 9, status: 'lost',
    winning_team_id: 32, winning_team_name: 'Rivals', winning_bid: 23, player_name: 'T. Spears',
  };
  const fake = createFakePool([
    [/^SELECT \* FROM "teams" WHERE "league_id"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 7 }] })],
    [select('leagues'), () => ({ rows: [{ waiver_type: 'faab' }] })],
    [select('waiver_players'), () => ({ rows: [] })],
    [select('waiver_claims'), () => ({ rows: [lostClaim] })],
  ]).install(t);

  const token = signToken({ id: 7, username: 'member' });
  const response = await request(app)
    .get('/api/waivers?leagueId=1')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.myClaims[0].winning_team_name, 'Rivals');
  assert.equal(response.body.myClaims[0].winning_bid, 23);

  const claimsQuery = fake.matching(select('waiver_claims'))[0];
  assert.match(claimsQuery.text, /"winning_team_name"/, 'the winning team is named by the route');
  assert.match(claimsQuery.text, /"waiver_claims"\.\*/, 'the Winning bid rides on the claim row');
  assert.match(claimsQuery.text, /"winner"\."id" = "waiver_claims"\."winning_team_id"/, 'the name comes from the winning team');
  assert.match(claimsQuery.text, /WHERE "waiver_claims"\."team_id" = \$1/, 'only the caller\'s team\'s claims');
  assert.deepEqual(claimsQuery.params, [31], 'no other team is ever queried, so no other losing bid is returned');
});

// --- GET /api/waivers myClaims carries week and clear_at (#1612 Ruling) -----
test('GET /api/waivers: a resolved claim carries its week and a pending claim carries clear_at', async (t) => {
  const pending = { id: 1, team_id: 31, player_id: 500, status: 'pending', processed_at: null, clear_at: '2026-09-30T07:00:00.000Z' };
  const won = { id: 2, team_id: 31, player_id: 501, status: 'won', processed_at: '2026-09-15T10:00:00.000Z', clear_at: '2026-09-15T07:00:00.000Z' };
  const cancelled = { id: 3, team_id: 31, player_id: 502, status: 'cancelled', processed_at: null, clear_at: null };
  const kickoffs = [];
  for (let week = 1; week <= 18; week += 1) {
    kickoffs.push({ week, kickoff_at: new Date(Date.UTC(2026, 8, 6 + 7 * (week - 1), 20)).toISOString() });
  }
  const fake = createFakePool([
    [/^SELECT \* FROM "teams" WHERE "league_id"/, () => ({ rows: [{ id: 31, league_id: 1, owner_id: 7 }] })],
    [select('leagues'), () => ({ rows: [{ waiver_type: 'priority', current_season: 2026 }] })],
    [select('waiver_players'), () => ({ rows: [{ player_id: 500, available_at: '2026-09-30T07:00:00.000Z', claim: false }] })],
    [select('team_players'), () => ({ rows: [] })],
    [select('waiver_claims'), () => ({ rows: [pending, won, cancelled] })],
    [/FROM "nfl_games"/, () => ({ rows: kickoffs })],
  ]).install(t);

  const token = signToken({ id: 7, username: 'member' });
  const response = await request(app)
    .get('/api/waivers?leagueId=1')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  const byId = Object.fromEntries(response.body.myClaims.map((c) => [c.id, c]));
  assert.equal(byId[1].clear_at, '2026-09-30T07:00:00.000Z', 'pending claim carries its own Clear time');
  assert.equal(byId[1].week, null, 'pending claim has no week');
  assert.equal(Number.isInteger(byId[2].week), true, 'resolved claim carries an integer week');
  assert.equal(byId[2].week, 3, 'processed 2026-09-15T10:00Z is past week 2 plus grace, so the smallest open week is 3');
  assert.equal(byId[3].week, null, 'cancelled claim has no week');
  assert.equal(byId[3].clear_at, null);

  const claimsQuery = fake.matching(select('waiver_claims'))[0];
  assert.ok(CLEAR_TIME_SQL, 'the Clear time is exported by the Availability module');
  // The fake pool collapses whitespace in the text it records, so compare the squashed expression.
  assert.ok(!claimsQuery.text.includes(CLEAR_TIME_SQL.replace(/\s+/g, ' ').trim()), 'the claims read no longer takes the Clear time from the stored row');
  assert.doesNotMatch(claimsQuery.text, /COALESCE/, 'no COALESCE of the row and the blanket remains');
  const holdRead = fake.matching(select('waiver_players'))[0];
  assert.deepEqual(holdRead.params[1], [500], 'the Availability hold read asks only for the pending claim\'s Player');
  assert.equal(fake.matching(/FROM "nfl_games"/).length, 1, 'week bounds load once per request, not per claim');
  assert.deepEqual(fake.matching(/FROM "nfl_games"/)[0].params, [2026, 18], "the league's current_season reaches the bounds query");
});
