const { test } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../modules/pool');
const commissioner = require('../services/commissioner.service');

/**
 * SQL-substring dispatch over a mocked transaction client (the harness used
 * by pickem.service.test.js), recording every statement.
 */
function mockClient(t, handlers) {
  const calls = [];
  const dispatch = (via) => async (sql, params) => {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    calls.push({ via, text, params });
    for (const [pattern, handler] of handlers) {
      if (pattern.test(text)) return handler(text, params);
    }
    throw new Error(`unexpected query: ${text}`);
  };
  // Pool reads and transaction-client statements are tagged separately so a
  // test can see which side of the transaction boundary a read happened on.
  t.mock.method(pool, 'query', dispatch('pool'));
  t.mock.method(pool, 'connect', async () => ({ query: dispatch('client'), release: () => {} }));
  return calls;
}

const TXN = [
  [/^BEGIN$/, () => ({ rows: [] })],
  [/^COMMIT$/, () => ({ rows: [] })],
  [/^ROLLBACK$/, () => ({ rows: [] })],
];

const statementsMatching = (calls, pattern) => calls.filter((c) => pattern.test(c.text));

test("rolloverSeason archives every declared Pick'em co-champion without consulting trophy authority", async (t) => {
  const league = {
    id: 5, owner_id: 100, is_commissioner: true, pickem_only: true,
    season_status: 'complete', current_season: 2026, current_week: 18, faab_budget: 100,
  };
  const calls = mockClient(t, [
    ...TXN,
    [/(?:FROM "leagues" WHERE "id" = \$1( FOR NO KEY UPDATE)?$|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$)/, () => ({ rows: [league] })],
    [/SELECT "id", "name", "owner_id" FROM "teams" WHERE "league_id"/, () => ({
      rows: [
        { id: 10, name: 'Sunday Ballers', owner_id: 100 },
        { id: 11, name: 'Bob Squad', owner_id: 101 },
      ],
    })],
    // pick'em standings inputs (pickem.service.getStandings on this client)
    [/FROM "pickem_settings"/, () => ({ rows: [{ enabled: true, mode: 'straight' }] })],
    [/"owner_id" AS "user_id"/, () => ({
      rows: [
        { user_id: 100, team_id: 100, team_name: 'Sunday Ballers', avatar_url: null, avatar_static_url: null },
        { user_id: 101, team_id: 101, team_name: 'Bob Squad', avatar_url: null, avatar_static_url: null },
      ],
    })],
    [/FROM "pickem_picks" WHERE "league_id" = \$1 AND "season" = \$2$/, () => ({
      rows: [
        { user_id: 100, week: 18, team_pair: 'BUF|MIA', picked_team: 'MIA', confidence: null },
        { user_id: 101, week: 18, team_pair: 'BUF|MIA', picked_team: 'BUF', confidence: null },
      ],
    })],
    [/FROM "nfl_games"/, () => ({
      rows: [
        { week: 18, nfl_team: 'BUF', opponent: 'MIA', kickoff_at: '2027-01-10T18:00:00.000Z' },
        { week: 18, nfl_team: 'MIA', opponent: 'BUF', kickoff_at: '2027-01-10T18:00:00.000Z' },
      ],
    })],
    [/FROM "live_game_states"/, () => ({
      rows: [{ week: 18, tank01_game_id: 'a', home_team: 'BUF', away_team: 'MIA', game_status: 'final', current_score_home: 24, current_score_away: 17, quarter: null, time_remaining: null }],
    })],
    [/FROM "private"\."game_recaps"/, () => ({ rows: [] })],
    // Completion declared a tie between a current Team and a historical Team
    // that has since been removed. A later recap now puts Bob first, but
    // neither standings nor the surviving trophy may redefine the result.
    [/FROM "pickem_season_results"/, () => ({
      rows: [{
        league_id: 5,
        season: 2026,
        outcome: 'champions',
        scoring_mode: 'straight',
        champions: [
          { teamId: 10, teamName: 'Sunday Ballers', avatarUrl: null, avatarStaticUrl: null, points: 171, correct: 120, mode: 'straight' },
          { teamId: 99, teamName: 'Gridiron Ghosts', avatarUrl: '/ghost.png', avatarStaticUrl: null, points: 171, correct: 120, mode: 'straight' },
        ],
        provenance: { source: 'season_completion' },
        declared_at: '2027-01-11T06:00:00.000Z',
      }],
    })],
    // the awards snapshot: the pickem_champion row completion already wrote
    [/SELECT "team_id", "season", "week", "type", "label", "data", "awarded_at" FROM "trophies"/, () => ({
      rows: [{ team_id: 10, season: 2026, week: 0, type: 'pickem_champion', label: "2026 Pick'em Champion", data: {}, awarded_at: 'x' }],
    })],
    [/INSERT INTO "league_history"/, () => ({ rows: [] })],
    // ADR 0002: roster-shaped writes against a pick'em-only league are bugs.
    [/DELETE FROM "team_players"|DELETE FROM "draft_picks"|DELETE FROM "draft_queue"|DELETE FROM "keepers"|DELETE FROM "waiver_players"|UPDATE "waiver_claims"|UPDATE "trades"|UPDATE "teams" SET "faab_remaining"/,
      (text) => { throw new Error(`roster-shaped write against a pick'em-only league: ${text}`); }],
    [/UPDATE "leagues" SET "current_season"/, () => ({ rows: [] })],
    [/INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 100 }, { owner_id: 101 }] })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);

  const result = await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  // The deprecated singular pointers retain the first declaration-ordered
  // current Team without pretending the historical co-champion disappeared.
  assert.equal(result.championTeamId, 10);
  assert.equal(result.championUserId, 100);
  assert.equal(result.newSeason, 2027);

  const history = statementsMatching(calls, /INSERT INTO "league_history"/)[0];
  assert.deepEqual(history.params.slice(0, 4), [5, 2026, 10, 100]);
  // The standings snapshot is the pick'em table as it stands at rollover, built
  // from Team identity plus the scoring totals only. It never freezes an
  // account identifier: the archive is served to every member, so a manager's
  // userId/username must not ride into it (#342, #115). The read side keys and
  // names rows by teamId/name; the LEFT-join "Former manager" rendering applies
  // when a Team is later removed.
  const standings = JSON.parse(history.params[4]);
  const ARCHIVED_STANDINGS_KEYS = [
    'teamId', 'name',
    'points', 'correct', 'incorrect', 'pushes', 'pending', 'made', 'weekly', 'rank',
  ].sort();
  for (const row of standings) {
    assert.deepEqual(
      Object.keys(row).sort(),
      ARCHIVED_STANDINGS_KEYS,
      'archived row is Team identity + scoring totals, nothing more'
    );
    // This list is hard-coded on purpose and is NOT the migration's
    // FORBIDDEN_ACCOUNT_KEYS: it is a distinct contract for what the rollover
    // WRITE path must never freeze, so it adds the Team display fields
    // (teamName, avatarUrl, avatarStaticUrl) that rode the old member-row spread
    // alongside the five account keys. It exists to fail if the write path
    // regresses; importing a shared constant would make it a tautology. Do not
    // merge it with the migration's list.
    for (const forbidden of ['userId', 'username', 'user_id', 'email', 'owner_id', 'teamName', 'avatarUrl', 'avatarStaticUrl']) {
      assert.equal(forbidden in row, false, `archived standings row must not carry ${forbidden}`);
    }
  }
  assert.deepEqual(
    standings.map((row) => [row.points, row.correct, row.rank, row.teamId, row.name]),
    [[1, 1, 1, 11, 'Bob Squad'], [0, 0, 2, 10, 'Sunday Ballers']]
  );
  assert.equal(history.params[5], '[]', 'rosters snapshot is empty for a pick\'em-only league');
  assert.equal(JSON.parse(history.params[6])[0].type, 'pickem_champion');
  assert.deepEqual(JSON.parse(history.params[7]).champions.map((row) => row.teamId), [10, 99]);
  // The season slate (whose recap probe swallows a missing-table error, which
  // would poison an open transaction) is read on the pool, not the client.
  const slateReads = calls.filter((c) => /FROM "nfl_games"|FROM "live_game_states"|game_recaps/.test(c.text));
  assert.ok(slateReads.length >= 3);
  assert.ok(slateReads.every((c) => c.via === 'pool'), 'slate reads stay outside the transaction');

  // No fantasy matchup read, and the singular fantasy champion trophy is
  // neither deleted nor inserted: the pickem_champion rows are the record.
  assert.equal(statementsMatching(calls, /FROM "matchups"/).length, 0);
  assert.equal(statementsMatching(calls, /SELECT "team_players"\."team_id"/).length, 0, 'no roster snapshot read');
  assert.equal(statementsMatching(calls, /DELETE FROM "trophies"/).length, 0);
  assert.equal(statementsMatching(calls, /INSERT INTO "trophies"/).length, 0);
  assert.equal(
    statementsMatching(calls, /SELECT "team_id" FROM "trophies"/).length,
    0,
    'rollover never reads trophy recipients as championship authority'
  );

  const reset = statementsMatching(calls, /UPDATE "leagues" SET "current_season"/)[0];
  assert.deepEqual(reset.params, [2027, 5]);
  assert.match(reset.text, /"current_week" = 1, "season_status" = 'regular'/);
  assert.ok(statementsMatching(calls, /INSERT INTO "transactions"/)[0], 'the rollover is still logged');
  const notice = statementsMatching(calls, /INSERT INTO "notifications"/)[0];
  assert.equal(notice.via, 'client');
  assert.equal(notice.params[3], "A new season has begun! Pick'em opens with the new NFL schedule.");
  assert.equal(statementsMatching(calls, /^COMMIT$/).length, 1);
});

test("rolloverSeason refuses a missing Pick'em result before deriving or mutating anything", async (t) => {
  const league = {
    id: 5, owner_id: 100, is_commissioner: true, pickem_only: true,
    season_status: 'complete', current_season: 2026, current_week: 18, faab_budget: 100,
  };
  const calls = mockClient(t, [
    ...TXN,
    [/(?:FROM "leagues" WHERE "id" = \$1( FOR NO KEY UPDATE)?$|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$)/, () => ({ rows: [league] })],
    [/FROM "pickem_season_results"/, () => ({ rows: [] })],
  ]);

  await assert.rejects(
    () => commissioner.rolloverSeason({ leagueId: 5, userId: 100 }),
    (error) => {
      assert.equal(error.statusCode, 409);
      assert.equal(error.code, 'PICKEM_SEASON_RESULT_MISSING');
      assert.equal(error.extras.leagueId, 5);
      assert.equal(error.extras.season, 2026);
      assert.equal(Object.hasOwn(error.extras, 'candidate'), false);
      return true;
    }
  );
  assert.equal(statementsMatching(calls, /FROM "teams"|FROM "pickem_settings"|FROM "trophies"/).length, 0);
  assert.equal(statementsMatching(calls, /INSERT INTO "league_history"|UPDATE "leagues" SET "current_season"/).length, 0);
  assert.equal(statementsMatching(calls, /^ROLLBACK$/).length, 1);
});

test("rolloverSeason archives an explicit Pick'em no-champion result", async (t) => {
  const league = {
    id: 5, owner_id: 100, is_commissioner: true, pickem_only: true,
    season_status: 'complete', current_season: 2026, current_week: 18, faab_budget: 100,
  };
  const calls = mockClient(t, [
    ...TXN,
    [/(?:FROM "leagues" WHERE "id" = \$1( FOR NO KEY UPDATE)?$|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$)/, () => ({ rows: [league] })],
    [/FROM "pickem_season_results"/, () => ({ rows: [{
      league_id: 5,
      season: 2026,
      outcome: 'no_champion',
      scoring_mode: 'straight',
      champions: [],
      provenance: { source: 'season_completion' },
      declared_at: '2027-01-11T06:00:00.000Z',
    }] })],
    [/SELECT "id", "name", "owner_id" FROM "teams" WHERE "league_id"/, () => ({
      rows: [{ id: 10, name: 'Sunday Ballers', owner_id: 100 }],
    })],
    [/FROM "pickem_settings"/, () => ({ rows: [{ enabled: true, mode: 'straight' }] })],
    [/"owner_id" AS "user_id"/, () => ({
      rows: [{ user_id: 100, team_id: 100, team_name: 'Sunday Ballers', avatar_url: null, avatar_static_url: null }],
    })],
    [/FROM "pickem_picks" WHERE "league_id" = \$1 AND "season" = \$2$/, () => ({ rows: [] })],
    [/FROM "nfl_games"/, () => ({ rows: [] })],
    [/FROM "live_game_states"/, () => ({ rows: [] })],
    [/FROM "private"\."game_recaps"/, () => ({ rows: [] })],
    [/SELECT "team_id", "season", "week", "type", "label", "data", "awarded_at" FROM "trophies"/, () => ({ rows: [] })],
    [/INSERT INTO "league_history"/, () => ({ rows: [] })],
    [/UPDATE "leagues" SET "current_season"/, () => ({ rows: [] })],
    [/INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 100 }] })],
    [/INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);

  const result = await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  assert.equal(result.championTeamId, null);
  assert.equal(result.championUserId, null);
  const history = statementsMatching(calls, /INSERT INTO "league_history"/)[0];
  assert.deepEqual(JSON.parse(history.params[7]), {
    leagueId: 5,
    season: 2026,
    outcome: 'no_champion',
    mode: 'straight',
    champions: [],
    provenance: { source: 'season_completion' },
    declaredAt: '2027-01-11T06:00:00.000Z',
  });
});

const FANTASY_LEAGUE = {
  id: 5, owner_id: 100, is_commissioner: true, pickem_only: false,
  season_status: 'complete', current_season: 2026, current_week: 18, faab_budget: 100,
};

// A fantasy rollover over one final, Sunday Ballers (10) at home against Bob
// Squad (11). `championRows` is the champion Trophy settle's follow-up left for
// the season, or none when that follow-up never ran. `finalScores` is [home, away].
function fantasyFinalRollover(t, { championRows, finalScores, league = FANTASY_LEAGUE, matchups }) {
  const finalGame = {
    id: 1, league_id: 5, season: 2026, week: 18, is_playoff: true, is_consolation: false, final: true,
    home_team_id: 10, away_team_id: 11, home_score: finalScores[0], away_score: finalScores[1],
  };
  return mockClient(t, [
    ...TXN,
    [/(?:FROM "leagues" WHERE "id" = \$1( FOR NO KEY UPDATE)?$|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$)/, () => ({ rows: [{ ...league }] })],
    [/^SELECT "id", "name", "owner_id" FROM "teams"/, () => ({
      rows: [
        { id: 10, name: 'Sunday Ballers', owner_id: 100 },
        { id: 11, name: 'Bob Squad', owner_id: 101 },
      ],
    })],
    [/^SELECT \* FROM "matchups"/, () => ({ rows: matchups ?? [finalGame] })],
    [/^SELECT "team_players"\."team_id"/, () => ({ rows: [] })],
    [/^SELECT pg_advisory_xact_lock\(\$1, \$2\)$/, () => ({ rows: [] })],
    [/SELECT "team_id" FROM "trophies"/, () => ({ rows: championRows })],
    [/"trophies"/, () => ({ rows: [] })],
    [/^INSERT INTO "league_history"/, () => ({ rows: [] })],
    [/^DELETE FROM "(team_players|draft_picks|draft_queue|keepers|waiver_players)"|^UPDATE "(waiver_claims|trades)"/, () => ({ rows: [] })],
    [/^UPDATE "teams" SET "faab_remaining"/, () => ({ rows: [] })],
    [/^UPDATE "leagues" SET "current_season"/, () => ({ rows: [] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 100 }, { owner_id: 101 }] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
}

test("rolloverSeason keeps the champion Trophy Advance week awarded, even when the final's stored score now favours the other Team", async (t) => {
  // Advance week settled the final for Sunday Ballers and awarded the champion
  // Trophy from it; a Stat correction has since moved the final to Bob Squad.
  const calls = fantasyFinalRollover(t, {
    championRows: [{ team_id: 10 }],
    finalScores: [90, 120],
  });

  const result = await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  assert.equal(result.championTeamId, 10);
  assert.equal(result.championUserId, 100);
  const history = statementsMatching(calls, /INSERT INTO "league_history"/)[0];
  assert.equal(history.params[2], 10, 'the archive takes the Trophy\'s Team');
  assert.equal(history.params[3], 100);
  assert.equal(statementsMatching(calls, /DELETE FROM "trophies"/).length, 0, 'the awarded champion Trophy is kept, not replaced');
  assert.equal(statementsMatching(calls, /INSERT INTO "trophies"/).length, 0);
});

test("rolloverSeason decides the champion from the final's score when no champion Trophy was awarded", async (t) => {
  // Advance week's follow-up never ran, so no champion Trophy exists yet.
  const calls = fantasyFinalRollover(t, {
    championRows: [],
    finalScores: [100, 130],
  });

  const result = await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  assert.equal(result.championTeamId, 11);
  assert.equal(result.championUserId, 101);
  const history = statementsMatching(calls, /INSERT INTO "league_history"/)[0];
  assert.equal(history.params[2], 11);
  const written = statementsMatching(calls, /^INSERT INTO "trophies"/);
  assert.equal(written.length, 1, 'the champion Trophy is written from the final');
  assert.equal(written[0].params[1], 11);
});

test("rolloverSeason takes the champion award's lock before reading the champion Trophy", async (t) => {
  // Completing the season leaves current_week one past the final, so a key built
  // from league.current_week would be 202619 and fail here.
  const calls = fantasyFinalRollover(t, {
    championRows: [],
    finalScores: [100, 130],
    league: { ...FANTASY_LEAGUE, current_week: 19 },
  });

  await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  const locks = statementsMatching(calls, /^SELECT pg_advisory_xact_lock\(\$1, \$2\)$/);
  assert.equal(locks.length, 1);
  assert.deepEqual(locks[0].params, [5, 202618]);
  const read = calls.findIndex((c) => /SELECT "team_id" FROM "trophies"/.test(c.text));
  assert.ok(calls.indexOf(locks[0]) < read, 'the lock is taken before the champion Trophy is read');
});

test("rolloverSeason takes no award lock when no playoff final is decided", async (t) => {
  // A regular-season final and an undecided playoff game: neither is a decider.
  const calls = fantasyFinalRollover(t, {
    championRows: [],
    finalScores: [100, 130],
    matchups: [
      { id: 1, league_id: 5, season: 2026, week: 17, is_playoff: false, is_consolation: false, final: true, home_team_id: 10, away_team_id: 11, home_score: 100, away_score: 130 },
      { id: 2, league_id: 5, season: 2026, week: 18, is_playoff: true, is_consolation: false, final: false, home_team_id: 10, away_team_id: 11, home_score: 0, away_score: 0 },
    ],
  });

  await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  assert.equal(statementsMatching(calls, /pg_advisory_xact_lock/).length, 0);
});

test("rolloverSeason locks the latest decided playoff final's week, not an earlier round's", async (t) => {
  // A decided week-17 semifinal sits beside the week-18 final the award keys on.
  const calls = fantasyFinalRollover(t, {
    championRows: [],
    finalScores: [100, 130],
    matchups: [
      { id: 1, league_id: 5, season: 2026, week: 17, is_playoff: true, is_consolation: false, final: true, home_team_id: 10, away_team_id: 11, home_score: 120, away_score: 90 },
      { id: 2, league_id: 5, season: 2026, week: 18, is_playoff: true, is_consolation: false, final: true, home_team_id: 10, away_team_id: 11, home_score: 100, away_score: 130 },
    ],
  });

  await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  assert.deepEqual(statementsMatching(calls, /^SELECT pg_advisory_xact_lock\(\$1, \$2\)$/)[0].params, [5, 202618]);
});

test("rolloverSeason clears the draft, keepers and queues, and resets Teams for a new season", async (t) => {
  const league = {
    id: 5, owner_id: 100, is_commissioner: true, pickem_only: false,
    season_status: 'complete', current_season: 2026, current_week: 18, faab_budget: 100,
  };
  const calls = mockClient(t, [
    ...TXN,
    [/(?:FROM "leagues" WHERE "id" = \$1( FOR NO KEY UPDATE)?$|UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$)/, () => ({ rows: [league] })],
    [/^SELECT "id", "name", "owner_id" FROM "teams"/, () => ({
      rows: [
        { id: 10, name: 'Sunday Ballers', owner_id: 100 },
        { id: 11, name: 'CPU Squad', owner_id: null },
      ],
    })],
    [/^SELECT \* FROM "matchups"/, () => ({ rows: [] })],
    [/^SELECT "team_players"\."team_id"/, () => ({ rows: [] })],
    [/"trophies"/, () => ({ rows: [] })],
    [/^INSERT INTO "league_history"/, () => ({ rows: [] })],
    [/^DELETE FROM "(team_players|draft_picks|draft_queue|keepers|waiver_players)"|^UPDATE "(waiver_claims|trades)"/, () => ({ rows: [] })],
    [/^UPDATE "teams" SET "faab_remaining"/, () => ({ rows: [] })],
    [/^UPDATE "leagues" SET "current_season"/, () => ({ rows: [] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^SELECT DISTINCT "owner_id" FROM "teams"/, () => ({ rows: [{ owner_id: 100 }] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);

  await commissioner.rolloverSeason({ leagueId: 5, userId: 100 });

  const statement = (pattern) => statementsMatching(calls, pattern)[0];
  const leagueReset = statement(/UPDATE "leagues" SET "current_season"/);
  for (const clause of [
    '"draft_date" = NULL', '"draft_timezone" = NULL', '"keeper_lock_at" = NULL',
    '"draft_order_overrides" = NULL', '"draft_reminder_stage" = 0', '"draft_autostart_failed" = false',
  ]) {
    assert.ok(leagueReset.text.includes(clause), `the league reset writes ${clause}`);
  }
  // The mock cannot run SQL, so this pins the CASE that leaves a CPU-managed
  // team (owner_id NULL) its Autodraft and turns it off for a Manager's team.
  const teamReset = statement(/UPDATE "teams" SET "faab_remaining"/);
  assert.match(teamReset.text, /"autodraft" = CASE WHEN "owner_id" IS NULL THEN "autodraft" ELSE false END/);
  assert.match(teamReset.text, /"draft_ready" = false, "consecutive_timeouts" = 0/);
  for (const table of ['team_players', 'draft_picks', 'draft_queue', 'keepers']) {
    assert.deepEqual(statement(new RegExp(`^DELETE FROM "${table}"`)).params, [5], `${table} rows are deleted`);
  }

  // The scheduler starts any pending League whose date has passed. The row the
  // rollover leaves has no date, so the tick has nothing to start.
  const { scheduledDraftAction } = require('../services/draftSchedule.service');
  const now = new Date('2026-11-10T00:00:00Z');
  const armed = {
    draft_status: 'pending', draft_date: '2026-09-01T00:00:00Z', draft_type: 'snake',
    min_teams: 2, draft_reminder_stage: 2, draft_autostart_failed: false,
  };
  assert.equal(scheduledDraftAction(armed, 8, now), 'start');
  assert.equal(scheduledDraftAction({ ...armed, draft_date: null, draft_reminder_stage: 0 }, 8, now), null);
});
