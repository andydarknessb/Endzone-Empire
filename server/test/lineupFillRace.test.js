/**
 * #3259: a lineup read that overlaps a drop must not re-create the dropped
 * Player's current-week row. materializeLineup reads the roster, then the
 * Team's lineup rows, then inserts a row for each rostered Player without one.
 * A drop that commits between those reads leaves its Player in `missing`, so
 * the insert itself must join team_players and write nothing for a Player who
 * is no longer rostered. This suite pins the statement's shape and bound
 * parameters; the database outcome is in lineupFollowsRoster.pg.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const projectionService = require('../services/projection.service');
const { createFakePool } = require('./helpers/fakePool');
const { getLineup } = require('../services/lineup.service');

const LEAGUE_ID = 5;
const TEAM_ID = 10;
const SEASON = 2026;
const WEEK = 8;
const D = 1; // dropped during the read window: on the roster read, no lineup row
const E = 2; // rostered and already has a lineup row

test('a Player missing from the lineup is inserted only through a team_players join (#3259)', async (t) => {
  const held = { id: LEAGUE_ID, current_season: SEASON, current_week: WEEK };
  t.mock.method(projectionService, 'getWeeklyProjections', async () =>
    projectionService.toWeeklyProjectionResult({ projections: new Map() }));
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: TEAM_ID }] })],
    [/^SELECT "team_players"\."player_id"/, () => ({
      rows: [{ player_id: D, position: 'RB' }, { player_id: E, position: 'WR' }],
    })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [{ player_id: E }] })],
    [/^SELECT "player_id", "slot", "ir_attested" FROM "lineup_entries"/, () => ({ rows: [] })],
    [/^INSERT INTO "lineup_entries"/, () => ({ rows: [] })],
    [/^SELECT "players"\."id"/, () => ({ rows: [] })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
  ]).install(t);

  await getLineup({ leagueId: LEAGUE_ID, userId: 7, week: WEEK, league: held });

  const inserts = fake.matching(/^INSERT INTO "lineup_entries"/);
  assert.equal(inserts.length, 1, 'exactly one row is written: D, the one rostered Player the lineup read lacks');
  for (const { text, params } of inserts) {
    assert.match(text, /FROM "team_players"/,
      'the insert reads team_players, so a Player dropped before it runs writes no row');
    assert.ok(text.includes('ON CONFLICT ("team_id", "season", "week", "player_id") DO NOTHING'),
      'a concurrent insert for the same Player does nothing');
    assert.deepEqual(params, [LEAGUE_ID, TEAM_ID, D, SEASON, WEEK, 'BENCH', false],
      'the seven bound parameters keep their order: leagueId, teamId, playerId, season, week, slot, irAttested');
  }
});
