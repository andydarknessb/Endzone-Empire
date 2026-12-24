/**
 * #188: alerts about a commissioner-gated power reach every commissioner.
 *
 * leagueRole.service's header states the rule these two paths were breaking:
 * "A commissioner-only alert ... must not reach the creator alone once
 * co-commissioners exist: they hold the same powers and need the same nudge."
 * Both call sites resolved "the commissioner" by reading `leagues.owner_id`
 * and notifying that one account, which is the creator alone.
 *
 * Neither was an authorization bypass, which is exactly why they survived: a
 * co-commissioner could always action the thing, they were simply never told
 * it was waiting. Nothing throws when a notification goes to too few people.
 *
 * The distinguishing fixture in both tests is a co-commissioner. Against the
 * old code every assertion about the OWNER still passes; only the
 * co-commissioner's notification is missing.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');

const OWNER_ID = 100;
const CO_COMMISSIONER_ID = 202;

/** The rows every notification INSERT was called with, oldest first. */
const notified = (fake) =>
  fake.matching(/INSERT INTO "notifications"/).map((call) => ({
    userId: call.params[0],
    message: call.params[3],
  }));

test('a join request alerts every commissioner, not the creator alone', async (t) => {
  const fake = createFakePool([
    [/(?:FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1)/, () => ({
      rows: [{
        id: 7, name: 'Curated League', owner_id: OWNER_ID, is_public: true,
        join_approval: true, max_teams: 10, pickem_only: false,
        draft_status: 'pending', season_status: 'regular',
      }],
    })],
    [/SELECT 1 FROM "teams"/, () => ({ rows: [] })],
    [/FROM "league_bans"/, () => ({ rows: [] })], // nobody is banned
    [/SELECT COUNT\(\*\)::int AS n FROM "teams"/, () => ({ rows: [{ n: 3 }] })],
    [/INSERT INTO "join_requests"/, (_text, params) => ({
      rows: [{ id: 9, league_id: params[0], user_id: params[1], team_name: params[2], status: 'pending' }],
    })],
    [/FROM "league_commissioners"/, () => ({
      rows: [{ user_id: CO_COMMISSIONER_ID, username: 'deputy', teamId: 42, teamName: 'Deputy FC' }],
    })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const { joinPublicLeague } = require('../services/discovery.service');
  const result = await joinPublicLeague({
    leagueId: 7, userId: 5, teamName: 'Eve Picks',
  });

  assert.equal(result.pending, true);
  const alerts = notified(fake);
  // Approving or denying the request is commissioner-gated (listJoinRequests
  // and decideJoinRequest both authorize through commissionerPredicate), so
  // the queue filling up is news for whoever can action it.
  assert.deepEqual(
    alerts.map((a) => a.userId).sort((a, b) => a - b),
    [OWNER_ID, CO_COMMISSIONER_ID].sort((a, b) => a - b)
  );
  for (const alert of alerts) {
    // The alert names the proposed Team, never the requester's account (#2752).
    assert.equal(alert.message, 'Eve Picks requested to join Curated League');
  }
  fake.assertClean();
});

test('a playoff-flipping stat correction alerts every commissioner, not the creator alone', async (t) => {
  const fake = createFakePool([
    // The before/after snapshots: one settled playoff matchup whose winner flips.
    [/SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 15, final: true, is_playoff: true, home_score: 50, away_score: 60 }],
    })],
    [/SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 70, away_score: 60 }],
    })],
    [/INSERT INTO "transactions"|INSERT INTO "activity"/, () => ({ rows: [] })],
    [/SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [] })],
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/SELECT "owner_id", "season_status" FROM "leagues"/, () => ({
      rows: [{ owner_id: OWNER_ID, season_status: 'playoffs' }],
    })],
    [/FROM "league_commissioners"/, () => ({
      rows: [{ user_id: CO_COMMISSIONER_ID, username: 'deputy', teamId: 42, teamName: 'Deputy FC' }],
    })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const scoring = require('../services/matchupScoring.service');
  // #2602: the correction drives the scoring seam in its own transaction.
  t.mock.method(scoring, 'scoreMatchupsInTransaction', async () => ({
    league: null, scored: [], openMatchups: [],
  }));
  t.mock.method(scoring, 'announceScored', async () => {});

  const { correctWeek } = require('../services/settle.service');
  await correctWeek({ leagueId: 7, season: 2025, week: 15 });

  // The bracket alert only; notifyLeague's own fan-out has no team rows here.
  const bracketAlerts = notified(fake).filter((a) => /commissioner tools/.test(a.message));
  assert.deepEqual(
    bracketAlerts.map((a) => a.userId).sort((a, b) => a - b),
    [OWNER_ID, CO_COMMISSIONER_ID].sort((a, b) => a - b)
  );
  fake.assertClean();
});

test('a final playoff matchup corrected from a level score to a home lead sends no flipped-result notice', async (t) => {
  const fake = createFakePool([
    // The before/after snapshots: a level final playoff matchup whose home Team advanced.
    [/SELECT "id", "week", "final", "is_playoff", "home_score", "away_score"/, () => ({
      rows: [{ id: 1, week: 15, final: true, is_playoff: true, home_score: 100, away_score: 100 }],
    })],
    [/SELECT "id", "home_score", "away_score" FROM "matchups"/, () => ({
      rows: [{ id: 1, home_score: 101, away_score: 100 }],
    })],
    [/INSERT INTO "transactions"|INSERT INTO "activity"/, () => ({ rows: [] })],
    [/SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [] })],
    [/FOR NO KEY UPDATE|"board_version" = "board_version" \+ 1/, () => ({ rows: [{ id: 7 }] }), 'client'],
    [/SELECT "owner_id", "season_status" FROM "leagues"/, () => ({
      rows: [{ owner_id: OWNER_ID, season_status: 'playoffs' }],
    })],
    [/FROM "league_commissioners"/, () => ({
      rows: [{ user_id: CO_COMMISSIONER_ID, username: 'deputy', teamId: 42, teamName: 'Deputy FC' }],
    })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const scoring = require('../services/matchupScoring.service');
  t.mock.method(scoring, 'scoreMatchupsInTransaction', async () => ({
    league: null, scored: [], openMatchups: [],
  }));
  t.mock.method(scoring, 'announceScored', async () => {});

  const { correctWeek } = require('../services/settle.service');
  await correctWeek({ leagueId: 7, season: 2025, week: 15 });

  // The home Team advanced before and after, so no commissioner is told the bracket moved.
  const bracketAlerts = notified(fake).filter((a) => /commissioner tools/.test(a.message));
  assert.deepEqual(bracketAlerts, []);
  fake.assertClean();
});
