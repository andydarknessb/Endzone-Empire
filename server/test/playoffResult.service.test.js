const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, select, insert } = require('./helpers/fakePool');
const push = require('../services/push.service');
const { sendPlayoffResults } = require('../services/playoffResult.service');

// League 42: 14 regular-season weeks and a 4-team bracket, so week 15 is the
// semifinals and week 16 the Final. The fake answers what the sender asks; the
// sender's own queries filter to the playoff Matchups, and the scene filters the rest.
const LEAGUE = { id: 42, name: 'Polk High', regular_season_weeks: 14, playoff_teams: 4 };
const TEAMS = [
  { id: 1, name: 'Alpha', owner_id: 11 }, { id: 2, name: 'Bravo', owner_id: 22 },
  { id: 3, name: 'Charlie', owner_id: 33 }, { id: 4, name: 'Delta', owner_id: 44 },
  { id: 5, name: 'Echo', owner_id: 55 }, { id: 6, name: 'Foxtrot', owner_id: 66 },
];
const matchup = (over) => ({
  id: 100, home_team_id: 1, away_team_id: 2, home_score: 100, away_score: 90,
  is_playoff: true, is_consolation: false, final: true, season: 2026, week: 15, ...over,
});
const SEMI_1 = matchup({ id: 100 });
const SEMI_2 = matchup({ id: 101, home_team_id: 3, away_team_id: 4, home_score: 80, away_score: 95 });
const CONSOLATION = matchup({ id: 102, home_team_id: 5, away_team_id: 6, is_consolation: true });

// Matchups for the sent week; the fake returns them whatever their flags, so a
// consolation or regular-season row reaches the sender and must send nothing.
function world(t, { matchups }) {
  const sent = [];
  const fake = createFakePool([
    [select('leagues'), () => ({ rows: [LEAGUE] })],
    [/^SELECT "id", "home_team_id", "away_team_id"/, () => ({ rows: matchups })],
    [select('teams'), (text, [ids]) => ({ rows: TEAMS.filter((team) => ids.includes(team.id)) })],
    [/^SELECT "user_id", "prefs" FROM "notification_prefs"/, () => ({ rows: [] })],
    [insert('push_events'), (text, params) => ({ rows: [{ user_id: params[0] }] })],
  ]).install(t);
  t.mock.method(push, 'sendPushToUsers', async (userIds, payload) => {
    sent.push({ userIds, payload });
    return { sent: userIds.length };
  });
  return { fake, sent };
}

test('a settled semifinal week sends one alert per Team in each non-consolation playoff Matchup and none for a consolation Matchup', async (t) => {
  const { sent } = world(t, { matchups: [SEMI_1, SEMI_2, CONSOLATION] });

  await sendPlayoffResults({ leagueId: 42, season: 2026, week: 15 });

  assert.deepEqual(sent.map((s) => [s.userIds[0], s.payload.title]), [
    [11, 'On to the Final'],
    [22, 'Your season is over'],
    [33, 'Your season is over'],
    [44, 'On to the Final'],
  ]);
  assert.equal(sent[0].payload.url, '/#/user?cutscene=100&league=42');
});

test('a regular-season week sends none', async (t) => {
  const regular = matchup({ id: 200, is_playoff: false, week: 9 });
  const { sent, fake } = world(t, { matchups: [regular] });

  await sendPlayoffResults({ leagueId: 42, season: 2026, week: 9 });

  assert.deepEqual(sent, []);
  assert.equal(fake.matching(/^INSERT INTO "push_events"/).length, 0);
});
