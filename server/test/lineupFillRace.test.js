/**
 * #3259: a lineup read that overlaps a drop must not re-create the dropped
 * Player's current-week row. materializeLineup reads the roster, then the
 * Team's lineup rows, then inserts a row for each rostered Player without one.
 * A drop that commits between those reads leaves its Player in `missing`, so
 * the insert itself must join team_players and write nothing for a Player who
 * is no longer rostered. This suite pins the statement's shape and bound
 * parameters; the database outcome is in lineupFollowsRoster.pg.test.js.
 *
 * #3291: a drop still in flight when the first read runs is still on the
 * roster. Before the insert, a missing Player takes the Team row's FOR KEY
 * SHARE, which waits for the drop's FOR UPDATE to commit, and the roster and
 * lineup rows are read again under that lock.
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

const ROSTER_D_E = [{ player_id: D, position: 'RB' }, { player_id: E, position: 'WR' }];
const ROSTER_E = [{ player_id: E, position: 'WR' }];
const KEY_SHARE = /^SELECT "id" FROM "teams" WHERE "id" = \$1 FOR KEY SHARE$/;
const ROSTER_READ = /^SELECT "team_players"\."player_id"/;
const INSERT = /^INSERT INTO "lineup_entries"/;

// `rosters` answers the roster read in order, the last one repeating; `lockRows` answers the Team row lock.
async function readLineup(t, rosters, lockRows = [{ id: TEAM_ID }]) {
  const held = { id: LEAGUE_ID, current_season: SEASON, current_week: WEEK };
  t.mock.method(projectionService, 'getWeeklyProjections', async () =>
    projectionService.toWeeklyProjectionResult({ projections: new Map() }));
  let rosterReads = 0;
  const fake = createFakePool([
    [/^SELECT 1 FROM "matchups".*"final" = true/, () => ({ rows: [] })],
    [/^SELECT .*FROM "lineup_overrides"/, () => ({ rows: [] })],
    [/^SELECT \* FROM "teams"/, () => ({ rows: [{ id: TEAM_ID }] })],
    [KEY_SHARE, () => ({ rows: lockRows })],
    [ROSTER_READ, () => ({ rows: rosters[Math.min(rosterReads++, rosters.length - 1)] })],
    [/^SELECT "player_id" FROM "lineup_entries"/, () => ({ rows: [{ player_id: E }] })],
    [/^SELECT "player_id", "slot", "ir_attested" FROM "lineup_entries"/, () => ({ rows: [] })],
    [INSERT, () => ({ rows: [] })],
    [/^SELECT "players"\."id"/, () => ({ rows: [] })],
    [/^SELECT "players"\."position"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games"/, () => ({ rows: [] })],
    [/^SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states"/, () => ({ rows: [] })],
  ]).install(t);

  await getLineup({ leagueId: LEAGUE_ID, userId: 7, week: WEEK, league: held });
  return fake;
}

test('a Player missing from the lineup is inserted only through a team_players join (#3259)', async (t) => {
  const fake = await readLineup(t, [ROSTER_D_E]);

  const inserts = fake.matching(INSERT);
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

test('a missing Player locks the Team row, then reads the roster again under the lock (#3291)', async (t) => {
  const fake = await readLineup(t, [ROSTER_D_E]);

  const locks = fake.matching(KEY_SHARE);
  assert.equal(locks.length, 1, 'one FOR KEY SHARE on the Team row');
  assert.deepEqual(locks[0].params, [TEAM_ID]);

  const positions = (re) => fake.calls.flatMap((call, i) => (re.test(call.text) ? [i] : []));
  const reads = positions(ROSTER_READ);
  assert.equal(reads.length, 2, 'the roster is read before the lock and again under it');
  const [lock] = positions(KEY_SHARE);
  const [insert] = positions(INSERT);
  assert.ok(reads[0] < lock && lock < reads[1] && reads[1] < insert,
    'order: roster read, lock, roster read again, insert');
});

test('a drop that commits while the lock waits writes no row (#3291)', async (t) => {
  const fake = await readLineup(t, [ROSTER_D_E, ROSTER_E]);

  assert.equal(fake.matching(INSERT).length, 0,
    'D left the roster while the lock waited, so nothing is missing and nothing is inserted');
});

test('a lineup with nothing missing takes no Team lock (#3291)', async (t) => {
  const fake = await readLineup(t, [ROSTER_E]);

  assert.equal(fake.matching(KEY_SHARE).length, 0);
});

test('a Team row gone before the lock writes no row and reads nothing again (#3291)', async (t) => {
  const fake = await readLineup(t, [ROSTER_D_E], []);

  assert.equal(fake.matching(INSERT).length, 0);
  assert.equal(fake.matching(ROSTER_READ).length, 1, 'no re-read once the lock finds no Team row');
});
