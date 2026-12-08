const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { signToken } = require('../modules/auth');
const { createFakePool, select, insert, remove } = require('./helpers/fakePool');

/**
 * Keepers after a rollover (#3256). The rollover archives each Team's roster into
 * league_history for the season just finished and empties team_players, so the
 * archived roster is what a kept Player must be on. A League with no archived
 * season (its first) keeps the lenient pre-draft rule.
 */

const previousSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = 'keeper-rollover-roster-test-secret';
require('node:test').after(() => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

const COMMISSIONER = 7;
const authed = () => `Bearer ${signToken({ id: COMMISSIONER, username: 'commish' })}`;

const app = express();
app.use(express.json());
app.use('/api/draft', require('../routes/draft.router'));

// roster_limit 20 with 1 IR slot => 19 drafted rounds. Season 2027, rolled over from 2026.
const league = () => ({
  draft_status: 'pending',
  roster_limit: 20,
  ir_slots: 1,
  keeper_count: 2,
  keeper_lock_at: null,
  draft_date: null,
  current_season: 2027,
  is_commissioner: true,
});

const ARCHIVE_2026 = [
  { team_id: 11, player_id: 100, player_name: 'Archived Eleven', position: 'WR', nfl_team: 'DAL' },
  { team_id: 12, player_id: 200, player_name: 'Archived Twelve', position: 'RB', nfl_team: 'SF' },
];

// archive: the league_history rosters the 2026 row holds, or null for no 2026 row.
function leaguePool({ archive = ARCHIVE_2026 } = {}) {
  return createFakePool([
    [/SELECT "pickem_only" FROM "leagues"/, () => ({ rows: [{ pickem_only: false }] })],
    [/(?:FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1)/, () => ({ rows: [league()] })],
    [/^SELECT 1 FROM "leagues" WHERE "id" = \$1 AND/, () => ({ rows: [{ '?column?': 1 }] })],
    [select('teams'), () => ({ rows: [{ id: 11 }, { id: 12 }] })],
    [select('team_players'), () => ({ rows: [] })],
    [select('league_history'), () => ({ rows: archive ? [{ rosters: archive }] : [] })],
    [remove('keepers'), () => ({ rows: [], rowCount: 0 })],
    [insert('keepers'), () => ({ rows: [], rowCount: 1 })],
  ]);
}

const save = (teamId, playerId) => request(app)
  .put('/api/draft/league/3/keepers')
  .set('Authorization', authed())
  .send({ keepers: [{ teamId, playerId, round: 1 }] });

const candidates = () => request(app)
  .get('/api/draft/league/3/keeper-candidates')
  .set('Authorization', authed());

test('PUT keepers: after a rollover a Team may keep a player on its archived roster', async (t) => {
  const fake = leaguePool().install(t);

  const res = await save(11, 100);

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.keepers, 1);
  assert.equal(fake.matching(remove('keepers')).length, 1, 'the keeper slate was replaced');
  assert.equal(fake.matching(insert('keepers')).length, 1, 'the keeper was written');
  fake.assertClean();
});

test('PUT keepers: a player archived on another Team is refused, and nothing is written', async (t) => {
  const fake = leaguePool().install(t);

  const res = await save(11, 200);

  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.match(res.body.error, /not on team 11's roster/);
  assert.equal(fake.matching(remove('keepers')).length, 0, 'the keeper slate was not deleted');
  assert.equal(fake.matching(insert('keepers')).length, 0, 'no keeper was written');
  fake.assertClean();
});

test('PUT keepers: a player on no archived roster is refused, and nothing is written', async (t) => {
  const fake = leaguePool().install(t);

  const res = await save(11, 999);

  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.match(res.body.error, /not on team 11's roster/);
  assert.equal(fake.matching(remove('keepers')).length, 0, 'the keeper slate was not deleted');
  assert.equal(fake.matching(insert('keepers')).length, 0, 'no keeper was written');
  fake.assertClean();
});

test('PUT keepers: a Team with no archived entry may keep nobody', async (t) => {
  const fake = leaguePool({ archive: [ARCHIVE_2026[0]] }).install(t);

  const res = await save(12, 200);

  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.match(res.body.error, /not on team 12's roster/);
  assert.equal(fake.matching(remove('keepers')).length, 0, 'the keeper slate was not deleted');
  assert.equal(fake.matching(insert('keepers')).length, 0, 'no keeper was written');
  fake.assertClean();
});

test('GET keeper-candidates: the archived rosters stand in for the empty current ones', async (t) => {
  const fake = leaguePool().install(t);

  const res = await candidates();

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, [
    { team_id: 11, id: 100, name: 'Archived Eleven', position: 'WR', nfl_team: 'DAL' },
    { team_id: 12, id: 200, name: 'Archived Twelve', position: 'RB', nfl_team: 'SF' },
  ]);
  fake.assertClean();
});

test('GET keeper-candidates: an archived Team lists players by position then name, as its current roster does', async (t) => {
  const fake = leaguePool({
    archive: [
      { team_id: 11, player_id: 101, player_name: 'Zed Receiver', position: 'WR', nfl_team: 'DAL' },
      { team_id: 11, player_id: 100, player_name: 'Amy Back', position: 'RB', nfl_team: 'DAL' },
    ],
  }).install(t);

  const res = await candidates();

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.map((row) => row.id), [100, 101]);
  fake.assertClean();
});

test('control: with no archived season, keeping stays lenient and candidates stay empty', async (t) => {
  const fake = leaguePool({ archive: null }).install(t);

  const saved = await save(11, 100);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  const res = await candidates();
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, []);
  fake.assertClean();
});
