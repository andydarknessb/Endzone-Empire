const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const trophySvc = require('../services/trophy.service');
const decisionSvc = require('../services/decision.service');

// ---- #1453: awardWeeklyTrophies takes the same advisory lock the
// post-correction reconcile writes under -------------------------------
//
// reconcileWeeklyHighScoreTrophy (#1411) opens its own transaction and takes
// lockTwoKeyXact(client, leagueId, season*100+week) as its FIRST statement,
// before it reads matchups and rewrites the top_scorer row. awardWeeklyTrophies
// took no lock at all: an advance-week award that read the pre-correction
// scores could still insert its holder after a concurrent reconcile deleted
// that row, since the unique key (league_id, season, week, team_id, type)
// does not stop a second team holding the same week. The fix (formal-002
// ruling on #1453) is to take the same lock, same helper, same key
// expression, as the first statement inside awardWeeklyTrophies' own
// withTransaction callback - before the matchups SELECT, not merely before
// the INSERT, so the award reads the week's scores under the same lock the
// reconcile writes under.

// #1854: the lineup trophies (Perfect Lineup, Captain Hindsight) read each
// team's Hindsight through decision.service.weekHindsightRoster. That read is
// its own seam with its own suites, so this world stubs it per team:
// `hindsight` maps teamId -> the weekHindsightRoster result. A team with no
// entry reads as a normal week (points left on the bench, nothing to move), so
// the weekly-high-score tests above never see a lineup trophy.
const NORMAL_WEEK = { actualPoints: 50, optimalPoints: 55, pointsLeftOnBench: 5, counted: [] };

function awardWorld({
  leagueId, homeScore, awayScore, homeTeamId = 10, awayTeamId = 20, existingTrophies = [],
  bestBall = false, hindsight = {}, newInserts = true, calls: hindsightCalls = [], rosterSlots,
  // #1860: the pending lineup_overrides rows the judge reads, and whether its
  // UPDATE still finds each one pending (false = someone resolved it first).
  overrides = [], shotStillPending = true, seasonStatus = 'in_season', draftStatus = 'complete',
  // #3257: the season-level set's own reads: matchups, teams, the champion's
  // league_history row and the draft grades. Empty unless a test asks.
  seasonMatchups = [], seasonTeams = [], championTeamId = null, draftGrades = null,
  // #1861: the stored points-left rows (every week of the season, the advanced
  // week included) the season total and the season trophy read.
  pointsLeftRows = [],
  // #1864: backfill dry-run probes and whether the points-left insert is new.
  trophyExists = false, analyticsExists = false, analyticsInsertsNew = true,
  // #3274: the final Matchup's columns beyond its scores (is_playoff, is_consolation).
  matchupExtra = {},
}) {
  const fake = createFakePool([
    [/^SELECT \* FROM "leagues" WHERE "id" = \$1/, () => ({
      rows: [{
        id: leagueId, draft_status: draftStatus, season_status: seasonStatus, regular_season_weeks: 14,
        best_ball: bestBall,
        ...(rosterSlots ? { roster_slots: rosterSlots } : {}),
      }],
    })],
    // Scoped to 'client' only: a lock issued on the ambient pool instead of
    // the transaction client would land outside the transaction (and, behind
    // a transaction pooler, possibly on a different backend - the #839
    // shape). Scoping the matcher this way means a pool-side lock throws
    // "unexpected query" instead of silently satisfying the assertions below.
    [/^SELECT pg_advisory_xact_lock/, () => ({ rows: [] }), 'client'],
    // The season-level set (a complete league) reads these; empty is enough here.
    [/^SELECT \* FROM "matchups" WHERE "league_id" = \$1 AND "season" = \$2$/, () => ({ rows: seasonMatchups }), 'client'],
    [/^SELECT "id", "name" FROM "teams"/, () => ({ rows: seasonTeams }), 'client'],
    [/^SELECT "champion_team_id" FROM "league_history"/, () => ({
      rows: championTeamId ? [{ champion_team_id: championTeamId }] : [],
    }), 'client'],
    [/^SELECT "data" FROM "league_analytics"/, () => ({
      rows: draftGrades ? [{ data: { grades: draftGrades } }] : [],
    }), 'client'],
    [/^SELECT \* FROM "matchups" WHERE "league_id" = \$1 AND "season" = \$2 AND "week" = \$3 AND "final" = true/, () => ({
      rows: [{ id: 1, home_team_id: homeTeamId, away_team_id: awayTeamId, home_score: homeScore, away_score: awayScore, ...matchupExtra }],
    })],
    // #1467: awardWeeklyTrophies now resolves the weekly high score through
    // the same helper reconcileWeeklyHighScoreTrophy uses, so a first award
    // also reads (and, on a tied/stale holder, deletes) the week's existing
    // top_scorer rows. Both matchers stay 'client'-scoped for the same
    // reason as the lock above.
    [/^SELECT "id", "team_id", "data" FROM "trophies"/, () => ({ rows: existingTrophies }), 'client'],
    [/^DELETE FROM "trophies"/, () => ({ rows: [] }), 'client'],
    // #1477: a tied incumbent whose stored points have drifted from the
    // week's high is updated in place, not re-inserted or deleted.
    // 'client'-scoped for the same reason the SELECT and DELETE above are.
    [/^UPDATE "trophies"/, () => ({ rows: [] }), 'client'],
    // #1864: the backfill dry-run probes for an existing row instead of inserting.
    [/^SELECT 1 FROM "trophies"/, () => ({ rows: trophyExists ? [{ '?column?': 1 }] : [] })],
    [/^SELECT 1 FROM "league_analytics"/, () => ({ rows: analyticsExists ? [{ '?column?': 1 }] : [] })],
    [/^SELECT "week", "data" FROM "league_analytics"/, (text, params) => ({
      rows: pointsLeftRows.filter((r) => r.week <= params[3]),
    })],
    [/^INSERT INTO "league_analytics"/, () => ({ rows: analyticsInsertsNew ? [{ week: 1 }] : [] })],
    [/^SELECT .* FROM "lineup_overrides"/, () => ({ rows: overrides })],
    [/^UPDATE "lineup_overrides"/, (text, params) => ({ rows: shotStillPending ? [{ id: params[0] }] : [] })],
    [/^INSERT INTO "trophies"/, () => ({ rows: newInserts ? [{ id: 1 }] : [] })],
    [/^SELECT "owner_id" FROM "teams" WHERE "id" = \$1/, (text, params) => ({
      rows: [{ owner_id: 1000 + Number(params[0]) }],
    })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  const install = fake.install.bind(fake);
  fake.install = (t) => {
    install(t);
    t.mock.method(decisionSvc, 'weekHindsightRoster', async (args) => {
      hindsightCalls.push(args);
      return hindsight[args.teamId] || NORMAL_WEEK;
    });
    return fake;
  };
  return fake;
}

const row = (playerId, name, position, slot, points) => ({ playerId, name, position, slot, points });
const trophyInserts = (fake, type) =>
  fake.matching(/^INSERT INTO "trophies"/).filter((c) => c.params[4] === type);

// A standard-template week, home 10 against away 20 unless a test says so.
// Team 10 started QB/RB/RB/WR/WR/TE/FLEX/K/DEF; the bench is whatever the test
// hands in.
function startersFor(flexPoints = 5) {
  return [
    row(1, 'Quinn QB', 'QB', 'QB', 20),
    row(2, 'Rex RB', 'RB', 'RB', 15),
    row(3, 'Ray RB', 'RB', 'RB', 12),
    row(4, 'Wes WR', 'WR', 'WR', 14),
    row(5, 'Walt WR', 'WR', 'WR', 11),
    row(6, 'Tom TE', 'TE', 'TE', 8),
    row(7, 'Flex Guy', 'WR', 'FLEX', flexPoints),
    row(8, 'Kip K', 'K', 'K', 7),
    row(9, 'Dee DEF', 'DEF', 'DEF', 6),
  ];
}

test('#1453: awardWeeklyTrophies takes the trophy advisory lock before reading matchups or inserting the trophy', async (t) => {
  const leagueId = 7;
  const season = 2026;
  const week = 5;
  const fake = awardWorld({ leagueId, homeScore: 100, awayScore: 80 });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId, season, week });

  const lockCalls = fake.matching(/pg_advisory_xact_lock/);
  assert.equal(lockCalls.length, 1, 'exactly one advisory lock call');
  assert.deepEqual(lockCalls[0].params, [leagueId, (season * 100) + week]);
  assert.equal(lockCalls[0].via, 'client', 'the lock rides the transaction client, not the ambient pool');

  const lockIdx = fake.calls.indexOf(lockCalls[0]);
  const matchupsIdx = fake.calls.findIndex((c) => /FROM "matchups"/.test(c.text));
  const insertTrophyIdx = fake.calls.findIndex(
    (c) => /^INSERT INTO "trophies"/.test(c.text) && c.params[4] === 'top_scorer'
  );

  assert.ok(matchupsIdx >= 0, 'the matchups read happened');
  assert.ok(insertTrophyIdx >= 0, 'the top_scorer trophy was inserted');
  assert.ok(lockIdx < matchupsIdx, 'the lock is taken before the matchups SELECT');
  assert.ok(lockIdx < insertTrophyIdx, 'the lock is taken before the trophy INSERT');

  fake.assertClean();
});

// ---- #1467: awardWeeklyTrophies and reconcileWeeklyHighScoreTrophy share
// one selection for the weekly high score ---------------------------------
//
// Before this ticket, awardWeeklyTrophies picked a tie's holder by scan order
// (first side seen) and never read the week's existing top_scorer rows, while
// reconcileWeeklyHighScoreTrophy kept a tied incumbent and otherwise picked
// the lowest team_id. The two could disagree once a correction reconciled a
// week before the deferred award ran for it. Both now resolve through the
// same helper: a tied incumbent is kept (no insert, no delete of itself), and
// a fresh tie is broken by lowest team_id, matching the reconcile exactly.

test('#1467: awardWeeklyTrophies keeps a tied incumbent instead of inserting a second holder', async (t) => {
  const leagueId = 7;
  const season = 2026;
  const week = 5;
  const fake = awardWorld({
    leagueId, homeTeamId: 20, awayTeamId: 10, homeScore: 100, awayScore: 100,
    existingTrophies: [{ id: 5, team_id: 10, data: { points: 100 } }],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId, season, week });

  assert.equal(fake.matching(/^INSERT INTO "trophies"/).length, 0, 'the tied incumbent is not re-awarded');
  assert.equal(fake.matching(/^DELETE FROM "trophies"/).length, 0, 'the tied incumbent is not deleted');
  assert.equal(fake.matching(/^UPDATE "trophies"/).length, 0, 'unchanged points issue no UPDATE');

  fake.assertClean();
});

test("#1477: awardWeeklyTrophies updates a tied incumbent's stored points in place under the same lock", async (t) => {
  const leagueId = 7;
  const season = 2026;
  const week = 5;
  const fake = awardWorld({
    leagueId, homeTeamId: 20, awayTeamId: 10, homeScore: 100, awayScore: 100,
    existingTrophies: [{ id: 5, team_id: 10, data: { points: 90 } }],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId, season, week });

  const updates = fake.matching(/^UPDATE "trophies"/);
  assert.equal(updates.length, 1, 'exactly one UPDATE for the tied incumbent');
  assert.equal(updates[0].params[0], 5);
  assert.equal(JSON.parse(updates[0].params[1]).points, 100);
  assert.equal(fake.matching(/^INSERT INTO "trophies"/).length, 0, 'the tied incumbent is not re-awarded');
  assert.equal(fake.matching(/^DELETE FROM "trophies"/).length, 0, 'the tied incumbent is not deleted');

  fake.assertClean();
});

test('#1467: awardWeeklyTrophies breaks a fresh tie by lowest team_id, matching the reconcile', async (t) => {
  const leagueId = 7;
  const season = 2026;
  const week = 5;
  const fake = awardWorld({
    leagueId, homeTeamId: 20, awayTeamId: 10, homeScore: 100, awayScore: 100,
    existingTrophies: [],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId, season, week });

  const inserts = fake.matching(/^INSERT INTO "trophies"/);
  assert.equal(inserts.length, 1, 'exactly one trophy inserted');
  assert.equal(inserts[0].params[4], 'top_scorer');
  assert.equal(inserts[0].params[1], 10, 'the lower team_id of the tied pair wins');

  fake.assertClean();
});

test('#1467: awardWeeklyTrophies deletes a stale (not-tied) prior holder under the same lock, before awarding the new leader', async (t) => {
  const leagueId = 7;
  const season = 2026;
  const week = 5;
  // Team 30 held last week's number but is not one of this week's two tied
  // teams (10, 20): resolveWeeklyHighScoreTrophy must treat it as stale.
  const fake = awardWorld({
    leagueId, homeTeamId: 20, awayTeamId: 10, homeScore: 100, awayScore: 100,
    existingTrophies: [{ id: 9, team_id: 30, data: { points: 90 } }],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId, season, week });

  const lockIdx = fake.calls.findIndex((c) => /pg_advisory_xact_lock/.test(c.text));
  const deleteIdx = fake.calls.findIndex((c) => /^DELETE FROM "trophies"/.test(c.text));
  const insertIdx = fake.calls.findIndex(
    (c) => /^INSERT INTO "trophies"/.test(c.text) && c.params[4] === 'top_scorer'
  );

  assert.ok(deleteIdx >= 0, 'the stale row was deleted');
  assert.deepEqual(fake.calls[deleteIdx].params, [9], 'only the stale team_id-30 row was targeted');
  assert.ok(insertIdx >= 0, 'the new leader was awarded');
  assert.equal(fake.calls[insertIdx].params[1], 10, 'the lower team_id of the tied pair wins');
  assert.ok(lockIdx < deleteIdx, 'the lock is taken before the stale-row DELETE');
  assert.ok(lockIdx < insertIdx, 'the lock is taken before the trophy INSERT');

  fake.assertClean();
});

// ---- #1854: Perfect Lineup and Captain Hindsight ---------------------------
//
// Two weekly trophies written by the same award pass, from each team's
// Hindsight: Perfect Lineup when nothing was left on the bench, Captain
// Hindsight when a loser or a tie had ONE bench-for-starter (or bench-into-empty
// -slot) move that would have beaten the opponent's score of record. Both use
// Hindsight's population and pricer, so the world stubs weekHindsightRoster.

const L = 7;
const S = 2026;
const W = 5;

test('#1854: a team with nothing left on the bench gets Perfect Lineup with its points; one with points left does not', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    hindsight: {
      10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted: startersFor() },
      20: { actualPoints: 110, optimalPoints: 118, pointsLeftOnBench: 8, counted: [] },
    },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const perfect = trophyInserts(fake, 'perfect_lineup');
  assert.equal(perfect.length, 1);
  assert.equal(perfect[0].params[1], 10);
  assert.equal(perfect[0].params[5], 'Perfect Lineup');
  assert.deepEqual(JSON.parse(perfect[0].params[6]), { points: 98 });
  fake.assertClean();
});

test('#1854: both sides of a Matchup can set a perfect lineup', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    hindsight: {
      10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted: startersFor() },
      20: { actualPoints: 110, optimalPoints: 110, pointsLeftOnBench: 0, counted: startersFor() },
    },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.deepEqual(trophyInserts(fake, 'perfect_lineup').map((c) => c.params[1]).sort(), [10, 20]);
  fake.assertClean();
});

test('#1854: a team with no lineup at all is not a perfect lineup', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 0, awayScore: 110,
    hindsight: { 10: { actualPoints: 0, optimalPoints: 0, pointsLeftOnBench: 0, counted: [] } },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(trophyInserts(fake, 'perfect_lineup').length, 0);
});

test('#1854: best ball never awards a lineup trophy and never reads Hindsight for one', async (t) => {
  const calls = [];
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, bestBall: true, calls,
    hindsight: {
      10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted: startersFor() },
    },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(trophyInserts(fake, 'perfect_lineup').length, 0);
  assert.equal(trophyInserts(fake, 'captain_hindsight').length, 0);
  assert.equal(calls.length, 0);
  fake.assertClean();
});

test('#1854: the loser with a winning bench move gets Captain Hindsight naming the largest gain; the winner does not', async (t) => {
  const counted = [
    ...startersFor(5),
    row(21, 'Ben Bench', 'WR', 'BENCH', 30), // over Flex Guy: +25; over Walt WR: +19
    row(22, 'Rob Bench', 'RB', 'BENCH', 18), // over Ray RB: +6
  ];
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, // team 10 lost by 12
    hindsight: {
      10: { actualPoints: 98, optimalPoints: 123, pointsLeftOnBench: 25, counted },
      20: { actualPoints: 110, optimalPoints: 140, pointsLeftOnBench: 30, counted },
    },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const captain = trophyInserts(fake, 'captain_hindsight');
  assert.equal(captain.length, 1, 'only the team that lost');
  assert.equal(captain[0].params[1], 10);
  assert.equal(captain[0].params[5], 'Captain Hindsight');
  assert.deepEqual(JSON.parse(captain[0].params[6]), {
    benchPlayerId: 21, benchPlayer: 'Ben Bench', benchPoints: 30,
    starterPlayerId: 7, starter: 'Flex Guy', starterPoints: 5,
    slot: 'FLEX', gain: 25, margin: 12,
  });
  fake.assertClean();
});

test('#1854: a move that only ties the opponent does not qualify, one point above does', async (t) => {
  const tiedOnly = [...startersFor(5), row(21, 'Ben Bench', 'WR', 'BENCH', 17)]; // +12 == margin 12
  const fakeTied = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 110, pointsLeftOnBench: 12, counted: tiedOnly } },
  });
  fakeTied.install(t);
  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });
  assert.equal(trophyInserts(fakeTied, 'captain_hindsight').length, 0);

  const above = [...startersFor(5), row(21, 'Ben Bench', 'WR', 'BENCH', 17.01)];
  const fakeAbove = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 110.01, pointsLeftOnBench: 12.01, counted: above } },
  });
  fakeAbove.install(t);
  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });
  assert.equal(trophyInserts(fakeAbove, 'captain_hindsight').length, 1);
});

test('#1854: a tied Matchup counts: any positive gain wins it, and the margin is zero', async (t) => {
  const counted = [...startersFor(5), row(21, 'Ben Bench', 'WR', 'BENCH', 6)]; // +1
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 98,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 99, pointsLeftOnBench: 1, counted } },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const captain = trophyInserts(fake, 'captain_hindsight');
  assert.equal(captain.length, 1);
  assert.equal(JSON.parse(captain[0].params[6]).margin, 0);
  assert.equal(JSON.parse(captain[0].params[6]).gain, 1);
});

// #3274: a level non-consolation playoff Matchup advances its home Team, so that
// Team did not lose: it earns no Captain Hindsight, and the other finalist does.
const tiedCounted = () => [...startersFor(5), row(21, 'Ben Bench', 'WR', 'BENCH', 6)]; // +1

test('#3274: a tied playoff Matchup gives Captain Hindsight to the non-advancing side only', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 120, awayScore: 120, homeTeamId: 11, awayTeamId: 12,
    matchupExtra: { is_playoff: true, is_consolation: false },
    hindsight: {
      11: { actualPoints: 120, optimalPoints: 121, pointsLeftOnBench: 1, counted: tiedCounted() },
      12: { actualPoints: 120, optimalPoints: 121, pointsLeftOnBench: 1, counted: tiedCounted() },
    },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const captain = trophyInserts(fake, 'captain_hindsight');
  assert.deepEqual(captain.map((c) => c.params[1]), [12]);
  assert.equal(JSON.parse(captain[0].params[6]).margin, 0);
});

test('#3274: a tied regular-season or consolation Matchup still awards Captain Hindsight to both sides', async (t) => {
  for (const matchupExtra of [{ is_playoff: false, is_consolation: false }, { is_playoff: true, is_consolation: true }]) {
    await t.test(JSON.stringify(matchupExtra), async (t) => {
      const fake = awardWorld({
        leagueId: L, homeScore: 120, awayScore: 120, homeTeamId: 11, awayTeamId: 12, matchupExtra,
        hindsight: {
          11: { actualPoints: 120, optimalPoints: 121, pointsLeftOnBench: 1, counted: tiedCounted() },
          12: { actualPoints: 120, optimalPoints: 121, pointsLeftOnBench: 1, counted: tiedCounted() },
        },
      });
      fake.install(t);

      await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

      assert.deepEqual(trophyInserts(fake, 'captain_hindsight').map((c) => c.params[1]).sort((a, b) => a - b), [11, 12]);
    });
  }
});

test('#1854: a bench player filling an empty slot qualifies, with no starter named', async (t) => {
  // Team 10 started no TE: the TE slot sat empty while a TE rode the bench.
  const counted = [
    ...startersFor(5).filter((r) => r.slot !== 'TE'),
    row(23, 'Tina TE', 'TE', 'BENCH', 25),
  ];
  const fake = awardWorld({
    leagueId: L, homeScore: 90, awayScore: 100, // lost by 10; +25 at the TE slot (or FLEX +20)
    hindsight: { 10: { actualPoints: 90, optimalPoints: 115, pointsLeftOnBench: 25, counted } },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const captain = trophyInserts(fake, 'captain_hindsight');
  assert.equal(captain.length, 1);
  assert.deepEqual(JSON.parse(captain[0].params[6]), {
    benchPlayerId: 23, benchPlayer: 'Tina TE', benchPoints: 25,
    starterPlayerId: null, starter: null, starterPoints: 0,
    slot: 'TE', gain: 25, margin: 10,
  });
});

test('#1854: a bench player is only moved into a slot he is eligible for', async (t) => {
  // A 40-point kicker cannot replace a WR or the FLEX; the K slot's own
  // starter (7) is 33 short of him, but 33 < margin 40, so nothing qualifies.
  const counted = [...startersFor(5), row(24, 'Kick Bench', 'K', 'BENCH', 40)];
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 138,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 131, pointsLeftOnBench: 33, counted } },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(trophyInserts(fake, 'captain_hindsight').length, 0);
});

test('#1854: an IR occupant is never a candidate', async (t) => {
  const counted = [...startersFor(5), row(25, 'Ira IR', 'WR', 'IR', 60)];
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted } },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(trophyInserts(fake, 'captain_hindsight').length, 0);
});

test('#1854: the league roster template decides eligibility and empty slots', async (t) => {
  // A superflex template: the SFLX seat takes a QB, and sat empty. The bench QB
  // qualifies for it by filling the empty seat.
  const slots = [
    { key: 'QB', label: 'QB', count: 1, eligiblePositions: ['QB'] },
    { key: 'SFLX', label: 'SFLX', count: 1, eligiblePositions: ['QB', 'RB', 'WR'] },
  ];
  const counted = [row(1, 'Quinn QB', 'QB', 'QB', 20), row(2, 'Sam QB', 'QB', 'BENCH', 15)];
  const fake = awardWorld({
    leagueId: L, homeScore: 20, awayScore: 30, rosterSlots: slots,
    hindsight: { 10: { actualPoints: 20, optimalPoints: 35, pointsLeftOnBench: 15, counted } },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const captain = trophyInserts(fake, 'captain_hindsight');
  assert.equal(captain.length, 1);
  assert.equal(JSON.parse(captain[0].params[6]).slot, 'SFLX');
});

test('#1854: awarding twice is idempotent: an existing lineup trophy is not announced again', async (t) => {
  const counted = [...startersFor(5), row(21, 'Ben Bench', 'WR', 'BENCH', 30)];
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, newInserts: false,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted } },
  });
  fake.install(t);

  const awarded = await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.ok(trophyInserts(fake, 'perfect_lineup').length >= 1, 'the insert is attempted (ON CONFLICT DO NOTHING)');
  assert.ok(fake.matching(/^INSERT INTO "trophies"/).every((c) => /ON CONFLICT \("league_id", "season", "week", "team_id", "type"\) DO NOTHING/.test(c.text)));
  assert.deepEqual(awarded, [], 'nothing newly awarded, nothing to notify');
  assert.equal(fake.matching(/^INSERT INTO "notifications"/).length, 0);
});

test('#1854: a Hindsight read that fails skips that team and never rolls back the week', async (t) => {
  const fake = awardWorld({ leagueId: L, homeScore: 98, awayScore: 110 });
  fake.install(t);
  t.mock.method(decisionSvc, 'weekHindsightRoster', async () => { throw new Error('hindsight boom'); });
  // Silences the logged 'lineup trophies skipped' Hindsight error (trophy.service), not a Settle follow-up step failure.
  t.mock.method(console, 'error', () => {});

  const awarded = await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(trophyInserts(fake, 'top_scorer').length, 1, 'the weekly high score still lands');
  assert.equal(awarded.some((a) => a.type === 'perfect_lineup'), false);
  fake.assertClean();
});

test('#1854: a stat correction awards, revokes and changes no lineup trophy', async (t) => {
  const calls = [];
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, calls,
    hindsight: { 10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted: startersFor() } },
    existingTrophies: [],
  });
  fake.install(t);

  await trophySvc.reconcileWeeklyHighScoreTrophy({ leagueId: L, season: S, week: W });

  assert.equal(calls.length, 0, 'the reconcile never reads Hindsight');
  assert.equal(trophyInserts(fake, 'perfect_lineup').length, 0);
  assert.equal(trophyInserts(fake, 'captain_hindsight').length, 0);
  const selects = fake.matching(/^SELECT "id", "team_id", "data" FROM "trophies"/);
  assert.ok(selects.every((c) => /"type" = 'top_scorer'/.test(c.text)), 'only the weekly high score row is ever read for change');
  fake.assertClean();
});

// ---- #1860: Called shots are judged once, at Advance week ------------------
//
// Inside the award pass, after the lineup trophies. Each pending row is read
// against its own week's lineup as played (Hindsight's counted roster, which
// also carries each player's Appearance and league-priced points): void when the
// starter is not in a starting slot or the benched player is not on the bench,
// or when either made no Appearance; else a hit when the starter strictly
// outscored, else a miss (a tie is a miss). Only a called hit writes a trophy.

const shotRow = (over = {}) => ({
  id: 501, team_id: 10, week: W, called: true, probability: '0.65',
  starter_player_id: 7, benched_player_id: 21, ...over,
});
const shotRoster = ({ starter = {}, benched = {}, omit = [] } = {}) => ({
  actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0,
  counted: [
    { playerId: 7, name: 'Flex Guy', position: 'WR', slot: 'FLEX', points: 11.4, appeared: true, ...starter },
    { playerId: 21, name: 'Ben Bench', position: 'WR', slot: 'BENCH', points: 6.2, appeared: true, ...benched },
  ].filter((r) => !omit.includes(r.playerId)),
});
const shotUpdates = (fake) => fake.matching(/^UPDATE "lineup_overrides"/);
const judged = (fake) => shotUpdates(fake).map((c) => ({ id: c.params[0], outcome: c.params[1], starter: c.params[2], benched: c.params[3] }));

async function judge(t, { row = shotRow(), roster = shotRoster(), seasonComplete, ...world } = {}) {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, overrides: [row], hindsight: { [row.team_id]: roster }, ...world,
  });
  fake.install(t);
  const awarded = await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W, seasonComplete });
  return { fake, awarded };
}

test('#1860: a pending called row whose starter strictly outscored is a hit: points stored, Called Shot trophy written', async (t) => {
  const { fake, awarded } = await judge(t);

  assert.deepEqual(judged(fake), [{ id: 501, outcome: 'hit', starter: 11.4, benched: 6.2 }]);
  const trophy = trophyInserts(fake, 'called_shot');
  assert.equal(trophy.length, 1);
  assert.deepEqual(trophy[0].params.slice(0, 6), [L, 10, S, W, 'called_shot', 'Called Shot']);
  assert.deepEqual(JSON.parse(trophy[0].params[6]), {
    starterPlayerId: 7, starter: 'Flex Guy', starterPoints: 11.4,
    benchedPlayerId: 21, benched: 'Ben Bench', benchedPoints: 6.2,
    probability: 0.65, bold: false,
  });
  assert.ok(awarded.some((a) => a.type === 'called_shot' && a.teamId === 10 && a.label === 'Called Shot'), 'announced and notified like any trophy');
  // The pending read is league/season/<= week, judged inside the trophy pass.
  const read = fake.matching(/^SELECT .* FROM "lineup_overrides"/)[0];
  assert.deepEqual(read.params, [L, S, W]);
  assert.match(read.text, /"week" <= \$3/);
  assert.match(read.text, /"outcome" = 'pending'/);
});

test('#1860: a miss stores both players\' points and writes no trophy', async (t) => {
  const { fake } = await judge(t, { roster: shotRoster({ starter: { points: 4 } }) });
  assert.deepEqual(judged(fake), [{ id: 501, outcome: 'miss', starter: 4, benched: 6.2 }]);
  assert.equal(trophyInserts(fake, 'called_shot').length, 0);
});

test('#1860: a tie is a miss', async (t) => {
  const { fake } = await judge(t, { roster: shotRoster({ starter: { points: 6.2 } }) });
  assert.equal(judged(fake)[0].outcome, 'miss');
  assert.equal(trophyInserts(fake, 'called_shot').length, 0);
});

test('#1860: points are the league-priced values rounded to two places', async (t) => {
  const { fake } = await judge(t, { roster: shotRoster({ starter: { points: 6.204 }, benched: { points: 6.196 } }) });
  assert.deepEqual(judged(fake), [{ id: 501, outcome: 'miss', starter: 6.2, benched: 6.2 }], 'equal once rounded, so a tie');
});

for (const [name, roster] of [
  ['the starter was moved to the bench', shotRoster({ starter: { slot: 'BENCH' } })],
  ['the benched player was started', shotRoster({ benched: { slot: 'FLEX' } })],
  ['the starter is not in the lineup as played', shotRoster({ omit: [7] })],
  ['the benched player is not on the bench (not held, or on IR)', shotRoster({ omit: [21] })],
]) {
  test(`#1860: void when ${name}; a void writes no trophy`, async (t) => {
    const { fake } = await judge(t, { roster });
    assert.equal(judged(fake).length, 1);
    assert.equal(judged(fake)[0].outcome, 'void');
    assert.equal(trophyInserts(fake, 'called_shot').length, 0);
  });
}

test('#1860: the lineup is checked before Appearance and points: a moved starter who also did not appear is void on the lineup', async (t) => {
  const { fake } = await judge(t, { roster: shotRoster({ starter: { slot: 'BENCH', appeared: false, points: 99 } }) });
  assert.equal(judged(fake)[0].outcome, 'void');
  assert.equal(judged(fake)[0].starter, 99, 'points are still stored where the player was in the lineup');
});

test('#1860: a call made at probability 0.8 or higher is bold; below it is not', async (t) => {
  const bold = await judge(t, { row: shotRow({ probability: '0.8' }) });
  assert.equal(JSON.parse(trophyInserts(bold.fake, 'called_shot')[0].params[6]).bold, true);
  const notBold = await judge(t, { row: shotRow({ probability: '0.79' }) });
  assert.equal(JSON.parse(trophyInserts(notBold.fake, 'called_shot')[0].params[6]).bold, false);
});

test('#1860: a hit on a row that is not a called shot (an Override) settles but writes no trophy', async (t) => {
  const { fake } = await judge(t, { row: shotRow({ called: false }) });
  assert.equal(judged(fake)[0].outcome, 'hit');
  assert.equal(trophyInserts(fake, 'called_shot').length, 0);
});

test('#1860: judged once: a row someone resolved first is not re-judged and awards nothing; no pending rows means no writes', async (t) => {
  const raced = await judge(t, { shotStillPending: false });
  assert.equal(shotUpdates(raced.fake).length, 1, 'the UPDATE is guarded on outcome = pending');
  assert.match(shotUpdates(raced.fake)[0].text, /"outcome" = 'pending'/);
  assert.equal(trophyInserts(raced.fake, 'called_shot').length, 0);

  const none = awardWorld({ leagueId: L, homeScore: 98, awayScore: 110, overrides: [] });
  none.install(t);
  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });
  assert.equal(shotUpdates(none).length, 0);
});

test('#1860: awarding twice never duplicates the trophy: the insert rides ON CONFLICT DO NOTHING', async (t) => {
  const { fake, awarded } = await judge(t, { newInserts: false });
  assert.ok(trophyInserts(fake, 'called_shot').every((c) => /ON CONFLICT \("league_id", "season", "week", "team_id", "type"\) DO NOTHING/.test(c.text)));
  assert.equal(awarded.some((a) => a.type === 'called_shot'), false);
});

test('#1860: catch-up: a pending row of an earlier week is judged against its own week and its hit is written under that week', async (t) => {
  const calls = [];
  const { fake } = await judge(t, { row: shotRow({ week: W - 1 }), calls });
  assert.ok(calls.some((c) => c.teamId === 10 && c.week === W - 1), "Hindsight read for the shot's own week");
  assert.equal(judged(fake)[0].outcome, 'hit');
  assert.equal(trophyInserts(fake, 'called_shot')[0].params[3], W - 1);
});

test('#1860: a week whose Hindsight cannot be read leaves its row pending and never rolls back the week', async (t) => {
  const fake = awardWorld({ leagueId: L, homeScore: 98, awayScore: 110, overrides: [shotRow({ week: W - 1 })] });
  fake.install(t);
  t.mock.method(decisionSvc, 'weekHindsightRoster', async () => { throw new Error('week 4 is not final yet'); });
  // Silences the logged 'called shot %s skipped' Hindsight error (trophy.service), not a Settle follow-up step failure.
  t.mock.method(console, 'error', () => {});
  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });
  assert.equal(shotUpdates(fake).length, 0);
  assert.equal(trophyInserts(fake, 'top_scorer').length, 1);
});

test('#1860: a stat correction never judges, rejudges or revokes a called shot', async (t) => {
  const fake = awardWorld({ leagueId: L, homeScore: 98, awayScore: 110, overrides: [shotRow()], hindsight: { 10: shotRoster() } });
  fake.install(t);
  await trophySvc.reconcileWeeklyHighScoreTrophy({ leagueId: L, season: S, week: W });
  assert.equal(fake.matching(/"lineup_overrides"/).length, 0, 'the reconcile never touches called shots');
  assert.equal(trophyInserts(fake, 'called_shot').length, 0);
});

// ---- #1860 (D): a no-Appearance row is deferred once, at its own week's Advance
//
// Week N's snap counts, the only participation data for a zero-line player,
// arrive only after week N is advanced. So at week N's Advance a week-N row whose
// starter or benched player shows no Appearance stays pending (no outcome, no
// points, no trophy); the catch-up judges it at the next Advance, where no
// Appearance is void. When the Advance completes the season nothing is deferred.

for (const [who, patch] of [['starter', { starter: { appeared: false } }], ['benched player', { benched: { appeared: false } }]]) {
  test(`#1860 (D): at its own week's Advance a row whose ${who} shows no Appearance stays pending: no UPDATE, no trophy`, async (t) => {
    const { fake, awarded } = await judge(t, { roster: shotRoster(patch) });
    assert.equal(shotUpdates(fake).length, 0);
    assert.equal(trophyInserts(fake, 'called_shot').length, 0);
    assert.equal(awarded.some((a) => a.type === 'called_shot'), false);
  });
}

test('#1860 (D): the next Advance voids the row when the line is still all zero', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, overrides: [shotRow({ week: W })],
    hindsight: { 10: shotRoster({ starter: { appeared: false, points: 0 } }) },
  });
  fake.install(t);
  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W + 1 });
  assert.deepEqual(judged(fake), [{ id: 501, outcome: 'void', starter: 0, benched: 6.2 }]);
  assert.equal(trophyInserts(fake, 'called_shot').length, 0);
});

test('#1860 (D): the next Advance judges the deferred row by its points once the snap counts are in: a miss when the benched player outscored him', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, overrides: [shotRow({ week: W })],
    hindsight: { 10: shotRoster({ starter: { appeared: true, points: 0 }, benched: { points: 14 } }) },
  });
  fake.install(t);
  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W + 1 });
  assert.deepEqual(judged(fake), [{ id: 501, outcome: 'miss', starter: 0, benched: 14 }]);
  assert.equal(trophyInserts(fake, 'called_shot').length, 0);
});

// #2051: advanceWeek is the one decider of seasonComplete. The league row never
// is, in either direction, for the Called shot judging.
test('#2051: the caller\'s seasonComplete decides deferral, whatever the league row says', async (t) => {
  const noAppearance = shotRoster({ starter: { appeared: false } });
  const told = await judge(t, { roster: noAppearance, seasonComplete: true, seasonStatus: 'in_season' });
  assert.deepEqual(judged(told.fake).map((j) => j.outcome), ['void'], 'told complete: nothing deferred');
  const silent = await judge(t, { roster: noAppearance, seasonStatus: 'complete' });
  assert.equal(judged(silent.fake).length, 0, 'not told: deferred, even on a complete league row');
});

test('#1860 (D): the Advance that completes the season defers nothing: the no-Appearance row is void at once', async (t) => {
  const { fake } = await judge(t, { roster: shotRoster({ starter: { appeared: false } }), seasonStatus: 'complete', seasonComplete: true });
  assert.equal(judged(fake).length, 1);
  assert.equal(judged(fake)[0].outcome, 'void');
});

test('#1860 (D): a lineup void is written at once even when a player also shows no Appearance', async (t) => {
  const { fake } = await judge(t, { roster: shotRoster({ starter: { slot: 'BENCH', appeared: false } }) });
  assert.equal(judged(fake)[0].outcome, 'void');
});

// ---- #1861: points left on the bench, stored and rewarded ------------------
//
// One analytics row per league-week holds every team's points left (the
// Hindsight gap Perfect Lineup already reads), written in the trophy step
// before the Recap and never rewritten; the season's fewest earns a trophy.

const analyticsInserts = (fake) => fake.matching(/^INSERT INTO "league_analytics"/);
const weekRow = (week, left) => ({ week, data: { teams: Object.entries(left).map(([teamId, pointsLeft]) => ({ teamId: Number(teamId), pointsLeft })) } });

test('#1861: the pass stores every team\'s points left for the week in one idempotent analytics row', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    hindsight: {
      10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted: startersFor() },
      20: { actualPoints: 110, optimalPoints: 118.25, pointsLeftOnBench: 8.25, counted: [] },
    },
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const rows = analyticsInserts(fake);
  assert.equal(rows.length, 1);
  assert.match(rows[0].text, /ON CONFLICT \("league_id", "season", "week", "type"\)\s+DO NOTHING/, 'a replay never rewrites the frozen numbers');
  assert.deepEqual(rows[0].params.slice(0, 4), [L, S, W, 'points_left']);
  assert.deepEqual(JSON.parse(rows[0].params[4]).teams, [
    { teamId: 10, pointsLeft: 0 },
    { teamId: 20, pointsLeft: 8.25 },
  ]);
  const rowIdx = fake.calls.findIndex((c) => /^INSERT INTO "league_analytics"/.test(c.text));
  assert.ok(rowIdx > fake.calls.findIndex((c) => /^SELECT \* FROM "matchups"/.test(c.text)), 'written by the trophy step');
  fake.assertClean();
});

test('#1861: best ball writes no points-left row', async (t) => {
  const fake = awardWorld({ leagueId: L, homeScore: 98, awayScore: 110, bestBall: true });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(analyticsInserts(fake).length, 0);
});

test('#1861: a team whose Hindsight cannot be read leaves no row, rather than a partial one frozen for good', async (t) => {
  const fake = awardWorld({ leagueId: L, homeScore: 98, awayScore: 110 });
  fake.install(t);
  t.mock.method(decisionSvc, 'weekHindsightRoster', async ({ teamId }) => {
    if (teamId === 20) throw new Error('hindsight down');
    return NORMAL_WEEK;
  });
  // Silences the logged 'lineup trophies skipped' Hindsight error (trophy.service), not a Settle follow-up step failure.
  t.mock.method(console, 'error', () => {});

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(analyticsInserts(fake).length, 0);
});

test('#1861: the season trophy counts the regular season only: a playoff row holds just the teams still alive', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, seasonStatus: 'complete',
    pointsLeftRows: [
      weekRow(13, { 10: 10, 20: 12, 30: 11 }),
      // Playoff weeks (league has 14 regular-season weeks): only 10 and 20 play.
      weekRow(15, { 10: 30, 20: 30 }),
      weekRow(16, { 10: 30, 20: 30 }),
    ],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: 16 });

  const season = trophyInserts(fake, 'fewest_left_on_bench');
  assert.equal(season.length, 1);
  assert.equal(season[0].params[1], 10, 'team 30 played no playoff week and is not rewarded for it');
  assert.equal(season[0].params[5], 'Fewest Left on the Bench (10.0)');
});

test('#1861: the season trophy is awarded even when the final week\'s Hindsight could not be read', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, seasonStatus: 'complete',
    pointsLeftRows: [weekRow(13, { 10: 10, 20: 12 })],
  });
  fake.install(t);
  t.mock.method(decisionSvc, 'weekHindsightRoster', async () => { throw new Error('hindsight down'); });
  // Silences the logged 'called shots failed' Hindsight error (trophy.service), not a Settle follow-up step failure.
  t.mock.method(console, 'error', () => {});

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: 16 });

  assert.equal(analyticsInserts(fake).length, 0, 'no partial row for the unread week');
  assert.equal(trophyInserts(fake, 'fewest_left_on_bench')[0].params[1], 10);
});

test('#1861: a league that is still in season awards no points-left trophy', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110,
    pointsLeftRows: [weekRow(W, { 10: 1, 20: 8 })],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assert.equal(trophyInserts(fake, 'fewest_left_on_bench').length, 0);
});

test('#1861: when the league completes, the team with the fewest points left over the settled weeks gets the season trophy with its number', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, seasonStatus: 'complete',
    pointsLeftRows: [
      weekRow(4, { 10: 20.1, 20: 5.5, 30: 9 }),
      weekRow(W, { 10: 11.1, 20: 25.7, 30: 9 }),
    ],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const season = trophyInserts(fake, 'fewest_left_on_bench');
  assert.equal(season.length, 1);
  // 10: 31.2, 20: 31.2, 30: 18 -> team 30 left the fewest.
  assert.equal(season[0].params[1], 30);
  assert.equal(season[0].params[3], 0, 'a season trophy sits at week 0');
  assert.equal(season[0].params[5], 'Fewest Left on the Bench (18.0)');
  assert.deepEqual(JSON.parse(season[0].params[6]), { pointsLeft: 18 });
  fake.assertClean();
});

test('#1861: a tie for the fewest breaks to the lowest team id, as the weekly high score does', async (t) => {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, seasonStatus: 'complete',
    // The tied teams are stored with the higher id first (weekRow's object keys
    // would sort ascending), so only the id tiebreak, not stored order, picks 20.
    pointsLeftRows: [
      { week: 4, data: { teams: [{ teamId: 30, pointsLeft: 10.1 }, { teamId: 20, pointsLeft: 10.1 }, { teamId: 40, pointsLeft: 12 }] } },
      { week: W, data: { teams: [{ teamId: 30, pointsLeft: 5 }, { teamId: 20, pointsLeft: 5 }, { teamId: 40, pointsLeft: 5 }] } },
    ],
  });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  const season = trophyInserts(fake, 'fewest_left_on_bench');
  assert.equal(season.length, 1, 'one trophy, not co-champions');
  assert.equal(season[0].params[1], 20);
  assert.equal(season[0].params[5], 'Fewest Left on the Bench (15.1)');
});

test('#1861: the season total is the sum of the stored rows, rounded to two places', async (t) => {
  const { seasonPointsLeft } = decisionSvc;
  const fake = awardWorld({
    leagueId: L, homeScore: 1, awayScore: 2,
    pointsLeftRows: [weekRow(1, { 10: 0.1, 20: 3 }), weekRow(2, { 10: 0.2, 20: 4 })],
  });
  fake.install(t);

  const totals = await seasonPointsLeft(require('../modules/pool'), { leagueId: L, season: S, throughWeek: 14 });

  assert.deepEqual([...totals], [[10, 0.3], [20, 7]]);
});

// ---- #3257: a rollover that commits during the follow-up keeps the season set ----
//
// rolloverSeason commits draft_status 'pending' and season_status 'regular' for
// the next season, and the follow-up that awards these trophies runs after the
// Advance week commit. The League row read before the lock can already be the
// rolled-over one, which reads PRE_DRAFT, so both season gates would skip the set.
// The caller's seasonComplete is the season's end (settle.service, ADR 0054).

const SEASON_SET_TEAM = { champion: 10, win_streak: 10, comeback: 20, draft_grade: 30, fewest_left_on_bench: 10 };
const regularGame = (week, homeTeamId, awayTeamId, homeScore, awayScore) => ({
  week, home_team_id: homeTeamId, away_team_id: awayTeamId, home_score: homeScore, away_score: awayScore,
  final: true, is_playoff: false, is_consolation: false,
});
const SEASON_SET_WORLD = {
  leagueId: L, homeScore: 98, awayScore: 110,
  // Team 10 wins three in a row then loses; team 20 is 1-3 at the midpoint.
  seasonMatchups: [
    regularGame(1, 10, 20, 100, 80), regularGame(2, 10, 20, 100, 80),
    regularGame(3, 10, 20, 100, 80), regularGame(4, 20, 10, 100, 80),
    // A playoff game makes both qualifiers, so 20's midpoint record is the comeback.
    { week: 15, home_team_id: 10, away_team_id: 20, home_score: 100, away_score: 90, final: true, is_playoff: true, is_consolation: false },
  ],
  seasonTeams: [{ id: 10, name: 'Ten' }, { id: 20, name: 'Twenty' }, { id: 30, name: 'Thirty' }],
  championTeamId: 10,
  draftGrades: [{ teamId: 30, grade: 'A', rank: 1 }],
  pointsLeftRows: [weekRow(1, { 10: 1, 20: 5, 30: 9 }), weekRow(W, { 10: 2, 20: 5, 30: 9 })],
};
const ROLLED_OVER = { draftStatus: 'pending', seasonStatus: 'regular' };

function assertSeasonSetAwarded(fake) {
  for (const [type, teamId] of Object.entries(SEASON_SET_TEAM)) {
    const inserts = trophyInserts(fake, type);
    assert.equal(inserts.length, 1, `${type} is awarded once`);
    assert.equal(inserts[0].params[1], teamId, `${type} goes to team ${teamId}`);
  }
}

test('#3257: a rolled-over League still gets the whole season set when the caller says the season ended', async (t) => {
  const fake = awardWorld({ ...SEASON_SET_WORLD, ...ROLLED_OVER });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W, seasonComplete: true });

  assertSeasonSetAwarded(fake);
  fake.assertClean();
});

test('#3257: a rolled-over League with no seasonComplete from the caller awards none of the season set', async (t) => {
  const fake = awardWorld({ ...SEASON_SET_WORLD, ...ROLLED_OVER });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  for (const type of Object.keys(SEASON_SET_TEAM)) {
    assert.equal(trophyInserts(fake, type).length, 0, `${type} is not awarded`);
  }
  fake.assertClean();
});

test('#3257: a League still reading complete gets the season set without seasonComplete', async (t) => {
  const fake = awardWorld({ ...SEASON_SET_WORLD, draftStatus: 'complete', seasonStatus: 'complete' });
  fake.install(t);

  await trophySvc.awardWeeklyTrophies({ leagueId: L, season: S, week: W });

  assertSeasonSetAwarded(fake);
  fake.assertClean();
});

// ---- #1864: the backfill drives the same lineup pass, weekly only ----------
//
// `awardLineupTrophies({ backfill })` is the one door the owner-run script uses
// for a past week: the same Hindsight reads and the same writes as the Advance
// week pass, minus the season trophy (a partial backfill would judge it on an
// incomplete season), with a dry-run that writes nothing and reports each row
// it would write through `onRow`.

const PERFECT_AND_LOSS = {
  10: { actualPoints: 98, optimalPoints: 98, pointsLeftOnBench: 0, counted: startersFor() },
  20: { actualPoints: 110, optimalPoints: 118.25, pointsLeftOnBench: 8.25, counted: [] },
};

async function backfillWeek(t, { backfill, seasonStatus = 'in_season', ...world }) {
  const fake = awardWorld({
    leagueId: L, homeScore: 98, awayScore: 110, hindsight: PERFECT_AND_LOSS, seasonStatus,
    pointsLeftRows: [weekRow(1, { 10: 0, 20: 1 })], ...world,
  });
  fake.install(t);
  const rows = [];
  const league = (await fake.query('SELECT * FROM "leagues" WHERE "id" = $1', [L])).rows[0];
  const awarded = await trophySvc.awardLineupTrophies({
    league, leagueId: L, season: S, week: W, backfill: { ...backfill, onRow: (r) => rows.push(r) },
  });
  return { fake, rows, awarded };
}

test('#1864: a backfill run writes Perfect Lineup and the points-left row through the Advance week writes, and reports each', async (t) => {
  const { fake, rows, awarded } = await backfillWeek(t, { backfill: {} });
  assert.equal(trophyInserts(fake, 'perfect_lineup').length, 1);
  assert.deepEqual(awarded.map((a) => a.type), ['perfect_lineup']);
  assert.equal(analyticsInserts(fake).length, 1);
  assert.deepEqual(rows.map((r) => [r.table, r.type, r.week]), [
    ['trophies', 'perfect_lineup', W],
    ['league_analytics', 'points_left', W],
  ]);
});

test('#1864: a backfill never awards the season trophy, even for a completed league', async (t) => {
  const { fake } = await backfillWeek(t, { backfill: {}, seasonStatus: 'complete' });
  assert.equal(trophyInserts(fake, 'fewest_left_on_bench').length, 0);
});

test('#1864: a dry run writes nothing and reports the rows it would write', async (t) => {
  const { fake, rows } = await backfillWeek(t, { backfill: { dryRun: true } });
  assert.equal(fake.matching(/^INSERT INTO/).length, 0);
  assert.deepEqual(rows.map((r) => [r.table, r.type]), [['trophies', 'perfect_lineup'], ['league_analytics', 'points_left']]);
});

test('#1864: a dry run reports no row that already exists, and a real re-run writes nothing new', async (t) => {
  const dry = await backfillWeek(t, { backfill: { dryRun: true }, trophyExists: true, analyticsExists: true });
  assert.deepEqual(dry.rows, []);
  const real = await backfillWeek(t, { backfill: {}, newInserts: false, analyticsInsertsNew: false });
  assert.deepEqual(real.rows, []);
});

// ---- #3199: one function decides the season's champion -------------------
// The champion Trophy award and rolloverSeason both read the champion through
// decideChampion, so these cases are the rules both callers inherit.
const { decideChampion } = require('../services/seasonChampion');
const finalGame = (over) => ({
  is_playoff: true, is_consolation: false, final: true, week: 17,
  home_team_id: 10, away_team_id: 20, home_score: 0, away_score: 0, ...over,
});

test('#3199: decideChampion names the winner of a decided final', () => {
  assert.deepEqual(
    decideChampion([finalGame({ home_score: 27, away_score: 20 })]),
    { teamId: 10, week: 17 }
  );
  assert.deepEqual(
    decideChampion([finalGame({ home_score: 14, away_score: 21 })]),
    { teamId: 20, week: 17 }
  );
});

test('#3199: decideChampion gives a tied final to the home Team', () => {
  assert.deepEqual(
    decideChampion([finalGame({ home_score: 17, away_score: 17 })]),
    { teamId: 10, week: 17 }
  );
});

test('#3199: decideChampion names no champion without a decided playoff final', () => {
  assert.equal(decideChampion([]), null);
  assert.equal(decideChampion([
    finalGame({ is_playoff: false, home_score: 30, away_score: 10 }),
    finalGame({ final: false }),
  ]), null);
});

test('#3199: decideChampion takes the later of two finals', () => {
  assert.deepEqual(decideChampion([
    finalGame({ week: 16, home_score: 30, away_score: 10 }),
    finalGame({ week: 17, home_score: 10, away_score: 30 }),
  ]), { teamId: 20, week: 17 });
});

test('#3199: decideChampion ignores a consolation final', () => {
  assert.deepEqual(decideChampion([
    finalGame({ is_consolation: true, week: 18, home_score: 30, away_score: 10, home_team_id: 30, away_team_id: 40 }),
    finalGame({ week: 17, home_score: 14, away_score: 21 }),
  ]), { teamId: 20, week: 17 });
});
