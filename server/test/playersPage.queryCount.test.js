/**
 * How many statements one Players page read makes (#3194): counted on the shared
 * fake pool, for the Players list (a League read that labels each row) and for the
 * availability filter (a League read that filters on it). The counts are pinned so
 * a read that starts asking the database more questions is a visible change.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readPlayersPage } = require('../services/playersPage.service');
const { createFakePool, select } = require('./helpers/fakePool');

const LIST_READS = 10;
const FILTER_READS = 10;

function worldFor() {
  return createFakePool([
    [select('teams'), () => ({
      rows: [{ id: 17, league_id: 1, owner_id: 7, faab_remaining: 82, waiver_priority: 3 }],
    })],
    [select('leagues'), () => ({
      rows: [{
        id: 1, name: 'Sunday Ballers', roster_limit: 14, waiver_type: 'faab', current_season: 2026, draft_status: 'complete',
        current_week: 1, waiver_period_hours: 24, waivers_clear_at: null,
      }],
    })],
    [/FROM "players" AS "source"/, () => ({
      rows: [
        { id: 1, name: 'Free Agent', position: 'RB', nfl_team: 'ATL', total_count: '2', identity_ids: [1] },
        { id: 2, name: 'Rival Player', position: 'WR', nfl_team: 'DAL', total_count: '2', identity_ids: [2] },
      ],
    })],
    [/FROM "nfl_games"|FROM "player_season_stats"/, () => ({ rows: [] })],
    [/COUNT\(\*\)::int AS "roster_count"/, () => ({ rows: [{ roster_count: 1 }] })],
    [/FROM "team_players"/, () => ({ rows: [{ team_id: 99, player_id: 2 }] })],
    [/FROM "waiver_players"/, () => ({ rows: [] })],
  ]);
}

const query = (overrides) => ({
  userId: 7, page: 1, requestedPositions: null, search: null, leagueId: '1',
  availableOnly: false, availability: null, view: null, byeWeeksRaw: null,
  sortField: null, dir: 'ASC', ...overrides,
});

test('the Players list read makes LIST_READS statements', async () => {
  const fake = worldFor();
  await readPlayersPage(query({}), { db: fake });
  assert.equal(fake.calls.length, LIST_READS);
});

test('the availability=free_agent read makes FILTER_READS statements', async () => {
  const fake = worldFor();
  await readPlayersPage(query({ availability: 'free_agent' }), { db: fake });
  assert.equal(fake.calls.length, FILTER_READS);
});
