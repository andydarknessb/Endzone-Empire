const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { createFakePool, insert, select } = require('./helpers/fakePool');
const {
  parseCsv,
  fetchPlayerWeekStatsForSeason,
  fetchIdCrosswalks,
  filterRowsForWeek,
  buildStatUpdates,
  buildIdCrosswalks,
  buildSnapUpdates,
  parseFgMadeList,
  nflverseTeamToOurAbbr,
  optionalTeamAbbr,
  nflverseTeamToScheduleAbbr,
  etKickoffToUtc,
  buildScheduleRows,
  syncScheduleFromNflverse,
  venueWithoutRoof,
  ROOF_UNDECIDED_VENUES,
  normalizeNflversePlayerStats,
  buildFullStatUpdates,
  buildDstStatUpdates,
  isNflverseFinalizationDay,
  syncNflverseWeek,
} = require('../services/nflverseSync.service');
const scoring = { ...require('../services/scoringRules'), ...require('../services/boxScoreApply.service') };
const settleSvc = require('../services/settle.service');

// --- parseCsv ------------------------------------------------------------

test('parseCsv maps header row to keyed row objects', () => {
  const text = 'season,week,player_id\n2025,3,00-0039924\n2025,4,00-0026190\n';
  assert.deepEqual(parseCsv(text), [
    { season: '2025', week: '3', player_id: '00-0039924' },
    { season: '2025', week: '4', player_id: '00-0026190' },
  ]);
});

test('parseCsv respects RFC4180 quoting: commas inside quotes stay in one field', () => {
  const text = 'a,b,c\n1,"https://x.example/f_auto,q_auto/img",3\n';
  const rows = parseCsv(text);
  assert.equal(rows[0].b, 'https://x.example/f_auto,q_auto/img');
});

test('parseCsv unescapes doubled quotes inside a quoted field', () => {
  const text = 'name\n"Say ""hi"" now"\n';
  assert.equal(parseCsv(text)[0].name, 'Say "hi" now');
});

test('parseCsv ignores blank trailing lines and handles CRLF', () => {
  const text = 'a,b\r\n1,2\r\n\r\n';
  assert.deepEqual(parseCsv(text), [{ a: '1', b: '2' }]);
});

test('parseCsv on empty text is an empty array', () => {
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv(null), []);
});

test('parseCsv keeps only the rows `keep` accepts', () => {
  const text = 'season,week,player_id\n2025,3,a\n2025,4,b\n2025,3,c\n';
  assert.deepEqual(parseCsv(text, { keep: (row) => row.week === '3' }).map((r) => r.player_id), ['a', 'c']);
});

test('parseCsv with `columns` builds rows of only those columns, in any header order', () => {
  const text = 'name,gsis_id,team,espn_id\nX,00-1,KC,111\n';
  assert.deepEqual(parseCsv(text, { columns: ['gsis_id', 'espn_id', 'pfr_id'] }), [{ gsis_id: '00-1', espn_id: '111' }]);
});

test('fetchPlayerWeekStatsForSeason with a week parses only that week\'s REG rows (#3039)', async (t) => {
  t.mock.method(axios, 'get', async () => ({
    data: 'season,week,season_type,player_id\n2025,3,REG,a\n2025,4,REG,b\n2025,3,POST,c\n2025,3,REG,d\n',
  }));
  assert.deepEqual((await fetchPlayerWeekStatsForSeason(2025, 3)).map((r) => r.player_id), ['a', 'd']);
  assert.equal((await fetchPlayerWeekStatsForSeason(2025)).length, 4, 'no week: the whole season, as the backfill and audit scripts read it');
});

test('fetchIdCrosswalks reads only the id columns of players.csv (#3039)', async (t) => {
  t.mock.method(axios, 'get', async () => ({ data: 'display_name,gsis_id,pfr_id,espn_id,headshot\nX,00-1,XxxXx00,111,http://h\n' }));
  const { gsisToEspn, pfrToEspn } = await fetchIdCrosswalks();
  assert.equal(gsisToEspn.get('00-1'), '111');
  assert.equal(pfrToEspn.get('XxxXx00'), '111');
});

// --- filterRowsForWeek -------------------------------------------------------

const DEF_ROWS = [
  { season: '2025', week: '3', season_type: 'REG', player_id: '00-0039924' },
  { season: '2025', week: '4', season_type: 'REG', player_id: '00-0026190' },
  { season: '2025', week: '3', season_type: 'POST', player_id: '00-0011111' },
  { season: '2024', week: '3', season_type: 'REG', player_id: '00-0022222' },
];

test('filterRowsForWeek keeps only the matching season/week/REG rows', () => {
  const result = filterRowsForWeek(DEF_ROWS, { season: 2025, week: 3 });
  assert.deepEqual(result.map((r) => r.player_id), ['00-0039924']);
});

test('filterRowsForWeek on missing/empty input is empty', () => {
  assert.deepEqual(filterRowsForWeek(null, { season: 2025, week: 3 }), []);
  assert.deepEqual(filterRowsForWeek([], { season: 2025, week: 3 }), []);
});

// --- buildIdCrosswalks ------------------------------------------------------

const OVERRIDES = [{ gsisId: '00-0041363', espnId: '4693371' }];
const BLANK_ROOKIE = { gsis_id: '00-0041363', pfr_id: 'ThomJa06', espn_id: '' };

function captureWarns(fn) {
  const warns = [];
  const orig = console.warn;
  console.warn = (...args) => warns.push(args.join(' '));
  try {
    return { result: fn(), warns };
  } finally {
    console.warn = orig;
  }
}

test('buildIdCrosswalks: a blank-espn_id row with an override maps its gsis and pfr id to the override', () => {
  const { gsisToEspn, pfrToEspn } = buildIdCrosswalks([BLANK_ROOKIE], OVERRIDES);
  assert.equal(gsisToEspn.get('00-0041363'), '4693371');
  assert.equal(pfrToEspn.get('ThomJa06'), '4693371');
});

test('buildIdCrosswalks: a blank-espn_id row with no override is still skipped', () => {
  const row = { gsis_id: '00-0000001', pfr_id: 'NoneAa00', espn_id: '' };
  const { gsisToEspn, pfrToEspn } = buildIdCrosswalks([row], OVERRIDES);
  assert.equal(gsisToEspn.size, 0);
  assert.equal(pfrToEspn.size, 0);
});

test('buildIdCrosswalks: a non-blank espn_id wins over the override and warns once when they differ', () => {
  const rows = [{ ...BLANK_ROOKIE, espn_id: '999' }, { ...BLANK_ROOKIE, espn_id: '999' }];
  const { result, warns } = captureWarns(() => buildIdCrosswalks(rows, OVERRIDES));
  assert.equal(result.gsisToEspn.get('00-0041363'), '999');
  assert.equal(warns.length, 1);
  assert.match(warns[0], /^nflverse id overrides:/);
  assert.match(warns[0], /00-0041363/);
  assert.match(warns[0], /999/);
  assert.match(warns[0], /4693371/);
});

test('buildIdCrosswalks: a non-blank espn_id equal to the override is silent', () => {
  const { result, warns } = captureWarns(() =>
    buildIdCrosswalks([{ ...BLANK_ROOKIE, espn_id: '4693371' }], OVERRIDES)
  );
  assert.equal(result.gsisToEspn.get('00-0041363'), '4693371');
  assert.equal(warns.length, 0);
});

test('buildIdCrosswalks: the legacy row carrying the same espn id keeps its own gsis and pfr ids', () => {
  const legacy = { gsis_id: 'THO581952', pfr_id: 'ThomJa00', espn_id: '4693371' };
  const { result, warns } = captureWarns(() => buildIdCrosswalks([legacy, BLANK_ROOKIE], OVERRIDES));
  assert.equal(result.gsisToEspn.get('THO581952'), '4693371');
  assert.equal(result.pfrToEspn.get('ThomJa00'), '4693371');
  assert.equal(result.gsisToEspn.get('00-0041363'), '4693371');
  assert.equal(warns.length, 0);
});

test('buildIdCrosswalks feeds buildStatUpdates: the overridden rookie yields one update', () => {
  const { gsisToEspn } = buildIdCrosswalks([BLANK_ROOKIE], OVERRIDES);
  const updates = buildStatUpdates({
    defRows: [{ player_id: '00-0041363', def_sack_yards: '5' }],
    crosswalk: gsisToEspn,
    knownPlayersByExternalId: new Map([['4693371', 42]]),
  });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].playerId, 42);
});

test('shipped nflverse-espn-overrides.json is pinned to the three verified rows', () => {
  const shipped = require('../data/nflverse-espn-overrides.json');
  assert.deepEqual(
    shipped.map((o) => [o.gsisId, o.espnId]),
    [['00-0041363', '4693371'], ['00-0041320', '4685970'], ['00-0041439', '5081450']]
  );
  assert.equal(new Set(shipped.map((o) => o.gsisId)).size, shipped.length);
  for (const o of shipped) {
    assert.match(o.gsisId, /^00-\d{7}$/);
    assert.match(o.espnId, /^\d+$/);
    assert.equal(o.verified, '2026-10-03 ESPN athlete API');
  }
});

// --- buildStatUpdates -------------------------------------------------------

test('buildStatUpdates joins gsis_id -> espn_id -> our player id and extracts the finalization fields', () => {
  const defRows = [{
    player_id: '00-0039924',
    def_sack_yards: '9', def_tackles_for_loss_yards: '2',
    fumble_recovery_yards_opp: '15', fumble_recovery_yards_own: '99',
    def_interception_yards: '27',
    def_safeties: '1',
  }];
  const crosswalk = new Map([['00-0039924', '4429795']]);
  const knownPlayersByExternalId = new Map([['4429795', 42]]);

  const updates = buildStatUpdates({ defRows, crosswalk, knownPlayersByExternalId });
  assert.deepEqual(updates, [{
    playerId: 42,
    patch: {
      idpSackYards: 9,
      idpTacklesForLossYards: 2,
      idpFumbleReturnYards: 15, // _opp only, never _own
      idpInterceptionReturnYards: 27,
      idpSafety: 1,
      usageTargetShare: null, // column absent from this fixture -> unknown, not 0
      usageAirYardsShare: null,
      usageWopr: null,
      epaPassing: null,
      epaRushing: null,
      epaReceiving: null,
    },
  }]);
});

test('buildStatUpdates still reads the pre-2025 column names (def_ prefix, singular safety)', () => {
  const defRows = [{
    player_id: '00-0039924',
    def_sack_yards: '9', def_tackles_for_loss_yards: '2',
    def_fumble_recovery_yards_opp: '15', def_fumble_recovery_yards_own: '99',
    def_safety: '1',
  }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  assert.deepEqual(updates[0].patch, {
    idpSackYards: 9, idpTacklesForLossYards: 2, idpFumbleReturnYards: 15,
    idpInterceptionReturnYards: 0, // column didn't exist in the old files
    idpSafety: 1,
    usageTargetShare: null,
    usageAirYardsShare: null,
    usageWopr: null,
    epaPassing: null,
    epaRushing: null,
    epaReceiving: null,
  });
});

// --- target_share / air_yards_share / wopr / EPA (#1706) --------------------

test('buildStatUpdates parses target_share, air_yards_share, wopr and the EPA columns as optional numbers', () => {
  const defRows = [{
    player_id: '00-0039924',
    target_share: '0.271', air_yards_share: '0.354', wopr: '0.611',
    passing_epa: '2.5', rushing_epa: '-0.3', receiving_epa: '4.1',
  }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  assert.deepEqual(updates[0].patch, {
    idpSackYards: 0,
    idpTacklesForLossYards: 0,
    idpFumbleReturnYards: 0,
    idpInterceptionReturnYards: 0,
    idpSafety: 0,
    usageTargetShare: 0.271,
    usageAirYardsShare: 0.354,
    usageWopr: 0.611,
    epaPassing: 2.5,
    epaRushing: -0.3,
    epaReceiving: 4.1,
  });
});

test('buildStatUpdates keeps a blank target_share/wopr/EPA column null, never 0', () => {
  const defRows = [{
    player_id: '00-0039924',
    def_sack_yards: '9', // any real idp data avoids the all-zero skip
    target_share: '', air_yards_share: '', wopr: '',
    passing_epa: '', rushing_epa: '', receiving_epa: '',
  }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  for (const key of [
    'usageTargetShare', 'usageAirYardsShare', 'usageWopr',
    'epaPassing', 'epaRushing', 'epaReceiving',
  ]) {
    assert.equal(updates[0].patch[key], null, key);
  }
});

test('buildStatUpdates: a row with only target_share/wopr/EPA data (no idp yardage) is not skipped as a no-op', () => {
  const defRows = [{ player_id: '00-0039924', target_share: '0.2', air_yards_share: '0', wopr: '0.3' }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].patch.usageTargetShare, 0.2);
  assert.equal(updates[0].patch.usageAirYardsShare, 0, 'a real 0 in the file is still a real 0');
});

test('buildStatUpdates skips all-zero patches — the combined file lists every offensive player too', () => {
  const defRows = [{ player_id: '00-0011111', def_sack_yards: '0', def_safeties: '0' }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0011111', '5555']]),
    knownPlayersByExternalId: new Map([['5555', 7]]),
  });
  assert.deepEqual(updates, []);
});

test('buildStatUpdates skips nflverse\'s placeholder rows (player_id "0" / blank)', () => {
  const defRows = [
    { player_id: '0', def_sack_yards: '5' },
    { player_id: '', def_sack_yards: '5' },
  ];
  const crosswalk = new Map();
  const knownPlayersByExternalId = new Map();
  assert.deepEqual(buildStatUpdates({ defRows, crosswalk, knownPlayersByExternalId }), []);
});

test('buildStatUpdates skips a row with no crosswalk match', () => {
  const defRows = [{ player_id: '00-0039924', def_sack_yards: '9' }];
  const updates = buildStatUpdates({
    defRows, crosswalk: new Map(), knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  assert.deepEqual(updates, []);
});

test('buildStatUpdates skips a row whose crosswalked espn_id isn\'t one of our rostered players', () => {
  const defRows = [{ player_id: '00-0039924', def_sack_yards: '9' }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map(), // player never synced from Tank01
  });
  assert.deepEqual(updates, []);
});

test('buildStatUpdates treats missing/non-numeric yardage fields as 0 (and so skips the row)', () => {
  const defRows = [{ player_id: '00-0039924', def_sack_yards: 'not-a-number' }];
  const updates = buildStatUpdates({
    defRows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  assert.deepEqual(updates, []); // all four coerced to 0 -> no-op patch, skipped
});

// --- full-week backfill helpers ----------------------------------------------

test('parseFgMadeList splits fg_made_list into numeric distances', () => {
  assert.deepEqual(parseFgMadeList('25;43;32'), [25, 43, 32]);
  assert.deepEqual(parseFgMadeList('52'), [52]);
  assert.deepEqual(parseFgMadeList(''), []);
  assert.deepEqual(parseFgMadeList(undefined), []);
  assert.deepEqual(parseFgMadeList('25;;x'), [25]);
});

test('nflverseTeamToOurAbbr maps only the Rams', () => {
  assert.equal(nflverseTeamToOurAbbr('LA'), 'LAR');
  assert.equal(nflverseTeamToOurAbbr('LAC'), 'LAC');
  assert.equal(nflverseTeamToOurAbbr('KC'), 'KC');
});

test('normalizeNflversePlayerStats maps a kicker row with exact FG distances and miss counts', () => {
  const stats = normalizeNflversePlayerStats({
    fg_made: '3', fg_made_list: '25;43;32', fg_missed: '1', pat_made: '2', pat_missed: '1',
  });
  assert.equal(stats.fieldGoal, 3);
  assert.deepEqual(stats.fieldGoalDistances, [25, 43, 32]);
  assert.equal(stats.fieldGoalMissed, 1);
  assert.equal(stats.extraPoint, 2);
  assert.equal(stats.extraPointMissed, 1);
  assert.equal(stats.passingYards, 0);
});

test('normalizeNflversePlayerStats maps punt AND kickoff return yardage', () => {
  const stats = normalizeNflversePlayerStats({
    punt_returns: '2', punt_return_yards: '31', kickoff_returns: '3', kickoff_return_yards: '74',
    special_teams_tds: '1',
  });
  assert.equal(stats.puntReturnYards, 31);
  assert.equal(stats.kickReturns, 3);
  assert.equal(stats.kickReturnYards, 74);
  assert.equal(stats.returnTDs, 1);
});

test('normalizeNflversePlayerStats maps offense including per-category two-point conversions', () => {
  const stats = normalizeNflversePlayerStats({
    passing_yards: '244', passing_tds: '4', passing_interceptions: '1',
    passing_2pt_conversions: '1', rushing_yards: '12', rushing_tds: '1',
    rushing_2pt_conversions: '0', receptions: '5', receiving_yards: '61',
    receiving_tds: '0', receiving_2pt_conversions: '1',
    fumbles_lost_total: '1', special_teams_tds: '1',
    punt_returns: '2', punt_return_yards: '31',
  });
  assert.equal(stats.passingYards, 244);
  assert.equal(stats.passingTDs, 4);
  assert.equal(stats.interceptions, 1);
  assert.equal(stats.passingTwoPt, 1);
  assert.equal(stats.receivingTwoPt, 1);
  assert.equal(stats.fumbles, 1);
  assert.equal(stats.returnTDs, 1);
  assert.equal(stats.puntReturnYards, 31);
});

test('normalizeNflversePlayerStats maps IDP including the finalization-only yardage keys; idpDefensiveTD reads def_tds so an interception-return TD counts even with no fumble-return TD (issue #1386)', () => {
  const stats = normalizeNflversePlayerStats({
    def_tackles_solo: '6', def_tackle_assists: '3', def_sacks: '1.5',
    def_sack_yards: '11', def_interceptions: '1', def_interception_yards: '34',
    def_fumbles_forced: '1',
    fumble_recovery_opp: '1', fumble_recovery_yards_opp: '15',
    fumble_recovery_tds: '0', def_tds: '1', def_pass_defended: '2', def_qb_hits: '3',
    def_tackles_for_loss: '2', def_tackles_for_loss_yards: '5', def_safeties: '1',
  });
  assert.equal(stats.soloTackle, 6);
  assert.equal(stats.assistedTackle, 3);
  assert.equal(stats.idpSack, 1.5);
  assert.equal(stats.idpSackYards, 11);
  assert.equal(stats.idpInterception, 1);
  assert.equal(stats.idpInterceptionReturnYards, 34);
  assert.equal(stats.idpFumbleRecovery, 1);
  assert.equal(stats.idpFumbleReturnYards, 15);
  assert.equal(stats.idpDefensiveTD, 1);
  assert.equal(stats.idpSafety, 1);
});

test('normalizeNflversePlayerStats emits no twoPointReturn, so a correction carries a stored box value forward (#2751)', () => {
  const stats = normalizeNflversePlayerStats({ def_tds: '1', passing_yards: '200' });
  assert.equal(Object.hasOwn(stats, 'twoPointReturn'), false);
});

test('normalizeNflversePlayerStats: soloTackle adds def_tackles_with_assist, a tackle credited with an assist that is in neither def_tackles_solo nor def_tackle_assists (issue #2244)', () => {
  // Tank01 and ESPN count that tackle as solo; 27 of 33 week 5 solo-tackle
  // disagreements were exactly solo + with_assist == the box figure.
  const stats = normalizeNflversePlayerStats({ def_tackles_solo: '4', def_tackles_with_assist: '2', def_tackle_assists: '3' });
  assert.equal(stats.soloTackle, 6);
  assert.equal(stats.assistedTackle, 3, 'def_tackle_assists stays the assisted count');
  assert.equal(normalizeNflversePlayerStats({ def_tackles_solo: '4' }).soloTackle, 4, 'a file without the column adds 0');
});

test('normalizeNflversePlayerStats: idpDefensiveTD also reads fumble_recovery_tds alone, with no def_tds (issue #1386 f1)', () => {
  // def_tds is interception-return (and other non-fumble) defensive TDs only;
  // a fumble-return TD lives solely in fumble_recovery_tds (measured against
  // the pinned stats_player_week_2025.csv: 16 of 17 DL/LB/DB rows with
  // fumble_recovery_tds > 0 have def_tds = 0). Reading def_tds alone would
  // drop every defender fumble-return TD at nflverse finalization.
  const stats = normalizeNflversePlayerStats({ fumble_recovery_tds: '1', def_tds: '0' });
  assert.equal(stats.idpDefensiveTD, 1);
});

test('normalizeNflversePlayerStats: idpDefensiveTD sums def_tds and fumble_recovery_tds when both are present (issue #1386 f1)', () => {
  const stats = normalizeNflversePlayerStats({ fumble_recovery_tds: '1', def_tds: '1' });
  assert.equal(stats.idpDefensiveTD, 2);
});

// --- gameTeam / gameOpponent (per-week game context in the stats jsonb) ------

test('normalizeNflversePlayerStats records the team a line was earned for and against', () => {
  const stats = normalizeNflversePlayerStats({
    team: 'KC', opponent_team: 'BUF', receiving_yards: '80',
  });
  assert.equal(stats.gameTeam, 'KC');
  assert.equal(stats.gameOpponent, 'BUF');
});

test('normalizeNflversePlayerStats maps game-context teams through our abbreviations (LA -> LAR)', () => {
  const forRams = normalizeNflversePlayerStats({ team: 'LA', opponent_team: 'SF' });
  assert.equal(forRams.gameTeam, 'LAR');
  const againstRams = normalizeNflversePlayerStats({ team: 'SF', opponent_team: 'LA' });
  assert.equal(againstRams.gameOpponent, 'LAR');
  // Kills the "store the raw nflverse code" mutant: LA would never join to LAR.
});

test('normalizeNflversePlayerStats leaves absent game-context columns null, never a blank team', () => {
  for (const row of [{}, { team: '', opponent_team: '   ' }, { team: 'NA', opponent_team: 'NA' }]) {
    const stats = normalizeNflversePlayerStats(row);
    assert.equal(stats.gameTeam, null, JSON.stringify(row));
    assert.equal(stats.gameOpponent, null, JSON.stringify(row));
  }
});

test('normalizeNflversePlayerStats: per-week usage columns stay null when the file lacks them', () => {
  const stats = normalizeNflversePlayerStats({ team: 'KC', opponent_team: 'BUF' });
  for (const key of ['usagePassAttempts', 'usageCompletions', 'usageCarries', 'usageTargets', 'usageAirYards']) {
    assert.equal(stats[key], null, `${key} must stay unknown, not become 0`);
  }
  const known = normalizeNflversePlayerStats({ targets: '0', carries: '11', receiving_air_yards: '84' });
  assert.equal(known.usageTargets, 0, 'a real 0 in the file is still a real 0');
  assert.equal(known.usageCarries, 11);
  assert.equal(known.usageAirYards, 84);
});

test('normalizeNflversePlayerStats emits target_share, air_yards_share, wopr and EPA fresh from the row (#1706 f2)', () => {
  // The full-week rewrite (syncNflverseCorrection/backfill) reads this row
  // directly rather than carrying these six keys forward,
  // so it must never be the one nflverse-only key group a wholesale rewrite
  // silently erases.
  const stats = normalizeNflversePlayerStats({
    target_share: '0.25', air_yards_share: '0.3', wopr: '0.55',
    passing_epa: '2.1', rushing_epa: '', receiving_epa: '4.4',
  });
  assert.equal(stats.usageTargetShare, 0.25);
  assert.equal(stats.usageAirYardsShare, 0.3);
  assert.equal(stats.usageWopr, 0.55);
  assert.equal(stats.epaPassing, 2.1);
  assert.equal(stats.epaRushing, null, 'blank rushing_epa stays unknown, not 0');
  assert.equal(stats.epaReceiving, 4.4);
});

test('game-context and usage keys do not change the fantasy points of a stat line', () => {
  const row = {
    team: 'KC', opponent_team: 'BUF', targets: '9', carries: '3', receiving_air_yards: '77',
    receiving_yards: '80', receiving_tds: '1', receptions: '6',
  };
  const withContext = normalizeNflversePlayerStats(row);
  const withoutContext = { ...withContext };
  for (const key of [
    'gameTeam', 'gameOpponent', 'usagePassAttempts', 'usageCompletions',
    'usageCarries', 'usageTargets', 'usageAirYards',
  ]) {
    delete withoutContext[key];
  }
  assert.equal(
    scoring.calculateFantasyPoints(withContext),
    scoring.calculateFantasyPoints(withoutContext),
    'calculateFantasyPoints must keep ignoring the unscored context keys'
  );
});

test('buildDstStatUpdates records game context on both sides of the game', () => {
  const teamRows = [
    { game_id: '2025_02_LA_SF', team: 'LA', opponent_team: 'SF', passing_yards: '0', sack_yards_lost: '0', rushing_yards: '0' },
    { game_id: '2025_02_LA_SF', team: 'SF', opponent_team: 'LA', passing_yards: '0', sack_yards_lost: '0', rushing_yards: '0' },
  ];
  const scoresByGameId = new Map([
    ['2025_02_LA_SF', { homeTeam: 'SF', awayTeam: 'LA', homeScore: 20, awayScore: 17 }],
  ]);
  const updates = buildDstStatUpdates({ teamRows, scoresByGameId });
  const lar = updates.find((u) => u.teamAbbr === 'LAR');
  const sf = updates.find((u) => u.teamAbbr === 'SF');
  assert.deepEqual(
    { team: lar.stats.gameTeam, opponent: lar.stats.gameOpponent },
    { team: 'LAR', opponent: 'SF' }
  );
  assert.deepEqual(
    { team: sf.stats.gameTeam, opponent: sf.stats.gameOpponent },
    { team: 'SF', opponent: 'LAR' }
  );
});

test('buildDstStatUpdates: defensiveTD adds opponent-fumble-recovery TDs from the own-team player rows (issue #2218)', () => {
  // def_tds excludes fumble-return TDs (they live in fumble_recovery_tds), but the
  // team-week fumble_recovery_tds also sums OFFENSIVE players recovering a
  // teammate fumble, so only player rows with fumble_recovery_opp count.
  const scoresByGameId = new Map([
    ['2025_02_LA_SF', { homeTeam: 'SF', awayTeam: 'LA', homeScore: 20, awayScore: 17 }],
  ]);
  const build = (laDefTds, playerRows) =>
    buildDstStatUpdates({
      teamRows: [
        { game_id: '2025_02_LA_SF', team: 'LA', opponent_team: 'SF', def_tds: laDefTds },
        { game_id: '2025_02_LA_SF', team: 'SF', opponent_team: 'LA', def_tds: '0' },
      ],
      playerRows,
      scoresByGameId,
    }).find((u) => u.teamAbbr === 'LAR').stats.defensiveTD;
  const defenderTd = { team: 'LA', fumble_recovery_opp: '1', fumble_recovery_own: '0', fumble_recovery_tds: '1' };
  const mcBride = { team: 'LA', fumble_recovery_opp: '0', fumble_recovery_own: '1', fumble_recovery_tds: '1' };
  const otherTeamTd = { team: 'SF', fumble_recovery_opp: '1', fumble_recovery_own: '0', fumble_recovery_tds: '1' };
  assert.equal(build('0', [defenderTd]), 1, '(a) opponent-recovery TD, def_tds 0');
  assert.equal(build('1', [defenderTd]), 2, '(b) def_tds 1 plus a separate opponent-recovery TD');
  assert.equal(build('0', [mcBride]), 0, '(c) offensive own-recovery TD is not a DEF TD');
  assert.equal(build('1', []), 1, '(d) def_tds alone');
  assert.equal(build('1', undefined), 1, 'no playerRows passed: def_tds only');
  assert.equal(build('0', [otherTeamTd]), 0, 'the other side player rows never count');
});

test('buildDstStatUpdates: defensiveTD counts special-teams TDs (CONTEXT.md DEF, ruling 2026-12-15)', () => {
  // A kick, punt or blocked-kick return TD is special_teams_tds on the team row, never
  // def_tds (2026 week 12: MIN 1 and 0 for a kickoff return).
  const scoresByGameId = new Map([
    ['2026_12_ATL_MIN', { homeTeam: 'MIN', awayTeam: 'ATL', homeScore: 28, awayScore: 14 }],
  ]);
  const build = (min, atl = {}) =>
    buildDstStatUpdates({
      teamRows: [
        { game_id: '2026_12_ATL_MIN', team: 'MIN', opponent_team: 'ATL', ...min },
        { game_id: '2026_12_ATL_MIN', team: 'ATL', opponent_team: 'MIN', ...atl },
      ],
      scoresByGameId,
    }).find((u) => u.teamAbbr === 'MIN').stats.defensiveTD;
  assert.equal(build({ def_tds: '0', special_teams_tds: '1' }), 1, 'a return TD alone');
  assert.equal(build({ def_tds: '1', special_teams_tds: '1' }), 2, 'beside a defensive TD (2025 week 9 TEN)');
  assert.equal(build({ def_tds: '1' }), 1, 'a row with no special_teams_tds column');
  assert.equal(build({ def_tds: '0' }, { special_teams_tds: '1' }), 0, "the opponent's return TD never counts");
});

test('optionalTeamAbbr is null-preserving where nflverseTeamToOurAbbr answers a blank', () => {
  assert.equal(nflverseTeamToOurAbbr(''), '', 'the raw mapper still answers a blank string');
  for (const value of [undefined, null, '', '  ', 'NA']) {
    assert.equal(optionalTeamAbbr(value), null, JSON.stringify(value));
  }
  assert.equal(optionalTeamAbbr(' la '), 'LAR');
  assert.equal(optionalTeamAbbr('kc'), 'KC');
});

test('buildFullStatUpdates joins via the crosswalk and skips unknown players', () => {
  const rows = [
    { player_id: '00-0039924', passing_yards: '300' },
    { player_id: '00-0000001', passing_yards: '250' }, // no crosswalk entry
    { player_id: '0', passing_yards: '99' },           // placeholder row
  ];
  const updates = buildFullStatUpdates({
    rows,
    crosswalk: new Map([['00-0039924', '4429795']]),
    knownPlayersByExternalId: new Map([['4429795', 42]]),
  });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].playerId, 42);
  assert.equal(updates[0].stats.passingYards, 300);
});

test('buildDstStatUpdates builds one DST line per team from its own defense + opponent allowances', () => {
  const teamRows = [
    {
      game_id: '2025_01_BAL_BUF', team: 'BUF', opponent_team: 'BAL',
      def_sacks: '2', def_interceptions: '1', fumble_recovery_opp: '1',
      def_tds: '1', def_safeties: '0',
      passing_yards: '394', sack_yards_lost: '-5', rushing_yards: '108',
      fg_blocked: '0', pat_blocked: '0', pt_blocked: '0',
    },
    {
      game_id: '2025_01_BAL_BUF', team: 'BAL', opponent_team: 'BUF',
      def_sacks: '1', def_interceptions: '0', fumble_recovery_opp: '0',
      def_tds: '0', def_safeties: '0',
      passing_yards: '209', sack_yards_lost: '-15', rushing_yards: '238',
      fg_blocked: '1', pat_blocked: '1', pt_blocked: '0',
    },
  ];
  const scoresByGameId = new Map([
    ['2025_01_BAL_BUF', { homeTeam: 'BUF', awayTeam: 'BAL', homeScore: 41, awayScore: 40 }],
  ]);

  const updates = buildDstStatUpdates({ teamRows, scoresByGameId });
  const buf = updates.find((u) => u.teamAbbr === 'BUF');
  const bal = updates.find((u) => u.teamAbbr === 'BAL');

  // BUF's defense: its own def_* columns; what it allowed comes from BAL's row.
  assert.deepEqual(buf.stats, {
    gameTeam: 'BUF', gameOpponent: 'BAL',
    sack: 2, interceptionReturn: 1, fumbleRecovery: 1, defensiveTD: 1, safety: 0,
    blockedKick: 2,          // BAL's own fg_blocked + pat_blocked + pt_blocked
    pointsAllowed: 40,       // away score — BUF is home
    yardsAllowed: 432,       // BAL net: 209 + (-15) + 238
  });
  assert.equal(bal.stats.pointsAllowed, 41);
  assert.equal(bal.stats.yardsAllowed, 394 - 5 + 108);
  assert.equal(bal.stats.blockedKick, 0);
});

test('buildDstStatUpdates maps the Rams to LAR and drops games with no score row', () => {
  const teamRows = [
    { game_id: '2025_02_LA_SF', team: 'LA', opponent_team: 'SF', def_sacks: '3', passing_yards: '0', sack_yards_lost: '0', rushing_yards: '0' },
    { game_id: '2025_02_LA_SF', team: 'SF', opponent_team: 'LA', def_sacks: '1', passing_yards: '0', sack_yards_lost: '0', rushing_yards: '0' },
    { game_id: '2025_02_KC_NE', team: 'KC', opponent_team: 'NE', def_sacks: '4', passing_yards: '0', sack_yards_lost: '0', rushing_yards: '0' },
    // NE row missing -> KC has no opponent row either way
  ];
  const scoresByGameId = new Map([
    ['2025_02_LA_SF', { homeTeam: 'SF', awayTeam: 'LA', homeScore: 20, awayScore: 17 }],
    // 2025_02_KC_NE deliberately absent
  ]);

  const updates = buildDstStatUpdates({ teamRows, scoresByGameId });
  assert.deepEqual(updates.map((u) => u.teamAbbr).sort(), ['LAR', 'SF']);
  const lar = updates.find((u) => u.teamAbbr === 'LAR');
  assert.equal(lar.stats.pointsAllowed, 20); // LA is away, allows the home score
});

// --- isNflverseFinalizationDay ---------------------------------------------

test('isNflverseFinalizationDay is true Monday through Thursday (UTC days)', () => {
  // 2026-07-20 is a Monday; 2026-07-21..23 are Tue/Wed/Thu. Noon UTC is the same
  // calendar day in every host zone, so the host's TZ cannot move the answer.
  for (const day of [20, 21, 22, 23]) {
    assert.equal(isNflverseFinalizationDay(new Date(Date.UTC(2026, 6, day, 12))), true, `day ${day}`);
  }
});

test('isNflverseFinalizationDay is false Friday through Sunday (UTC days)', () => {
  // 2026-07-24 is a Friday; 25 Sat; 26 Sun.
  for (const day of [24, 25, 26]) {
    assert.equal(isNflverseFinalizationDay(new Date(Date.UTC(2026, 6, day, 12))), false, `day ${day}`);
  }
});

test('isNflverseFinalizationDay reads the UTC day, not the host-local day', () => {
  // Monday 00:30 UTC is still Sunday in every US zone; Friday 00:30 UTC is still Thursday there.
  assert.equal(isNflverseFinalizationDay(new Date('2026-07-20T00:30:00Z')), true);
  assert.equal(isNflverseFinalizationDay(new Date('2026-07-23T23:30:00Z')), true);
  assert.equal(isNflverseFinalizationDay(new Date('2026-07-24T00:30:00Z')), false);
});

// ---- free stat corrections (no Tank01 quota) --------------------------------
//
// The Tue/Wed correction pass used to re-run Tank01's syncWeekStats (~34 calls a
// week against a ~1,000/month plan). It now rebuilds the week wholesale from
// nflverse instead — but a wholesale rebuild must not destroy the one thing
// nflverse cannot supply: Tank01's play-by-play TD-length arrays, which price
// TD-length bonuses for leagues that opted into them.

const nflverseSync = require('../services/nflverseSync.service');

/** The fake pool the nflverse-correction run needs: the two fetch-side reads on
 * the pool, the carry-forward read and the stat upserts on each unit's client,
 * and the one run row on the pool. */
function fakeCorrectionPool(t, { existing = [], defRows = [], upserts = [], runRows = [] } = {}) {
  return createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }] }), 'pool'],
    [/"position" = 'DEF'/, () => ({ rows: defRows }), 'pool'],
    [/^SELECT "player_id", "stats" FROM "player_stats"/, () => ({ rows: existing }), 'client'],
    [insert('player_stats'), (text, params) => { upserts.push(params); return { rows: [] }; }, 'client'],
    [insert('data_sync_runs'), (text, params) => { runRows.push(params); return { rows: [] }; }],
  ]).install(t);
}

const CORRECTION_PLAYER_ROW = {
  season: '2025', week: '3', season_type: 'REG', player_id: '00-0039924',
  passing_yards: '300', team: 'KC', opponent_team: 'BUF',
};
const CORRECTION_TEAM_ROWS = [
  { season: '2025', week: '3', season_type: 'REG', game_id: '2025_03_BUF_KC', team: 'KC', opponent_team: 'BUF' },
  { season: '2025', week: '3', season_type: 'REG', game_id: '2025_03_BUF_KC', team: 'BUF', opponent_team: 'KC' },
];

test('syncNflverseCorrection emits target_share/air_yards_share/wopr/EPA fresh from nflverse, not erased by the wholesale rewrite (#1706 f2)', async (t) => {
  const upserts = [];
  fakeCorrectionPool(t, {
    upserts,
    // A stale value a prior nightly finalization pass wrote for two of the
    // six keys. The correction owns them, so its fresh values replace the
    // stale ones instead of the prior line's surviving.
    existing: [{ player_id: 42, stats: { usageTargetShare: 0.10, epaPassing: -9 } }],
  });

  await nflverseSync.syncNflverseCorrection({
    season: 2025,
    week: 3,
    playerRows: [{
      ...CORRECTION_PLAYER_ROW,
      target_share: '0.4', air_yards_share: '0.5', wopr: '0.7', passing_epa: '3.3',
    }],
    teamRows: CORRECTION_TEAM_ROWS,
    scoresByGameId: new Map(),
    crosswalk: new Map([['00-0039924', '4429795']]),
  });

  const stats = JSON.parse(upserts[0][3]);
  assert.equal(stats.usageTargetShare, 0.4, 'fresh nflverse value, not the stale carried 0.10');
  assert.equal(stats.epaPassing, 3.3, 'fresh nflverse value, not the stale carried -9');
  assert.equal(stats.usageAirYardsShare, 0.5);
  assert.equal(stats.usageWopr, 0.7);
});

test('syncNflverseCorrection still matches Washington: nflverse WAS -> the Washington Commanders DEF unit (#431)', async (t) => {
  const upserts = [];
  // Seeded DEF unit stored as a full name, which folds to the Team code WAS.
  fakeCorrectionPool(t, { upserts, defRows: [{ id: 91, nfl_team: 'Washington Commanders' }] });

  // nflverse spells Washington WAS (not Tank01's WSH); the fold to the Team code
  // must leave that path matching, since it is what masks the live bug today.
  const teamRows = [
    {
      season: '2026', week: '1', season_type: 'REG',
      game_id: '2026_01_DAL_WAS', team: 'WAS', opponent_team: 'DAL',
      def_sacks: '3', def_interceptions: '1', fumble_recovery_opp: '0',
      def_tds: '1', def_safeties: '0',
      passing_yards: '200', sack_yards_lost: '-10', rushing_yards: '80',
      fg_blocked: '0', pat_blocked: '0', pt_blocked: '0',
    },
    {
      season: '2026', week: '1', season_type: 'REG',
      game_id: '2026_01_DAL_WAS', team: 'DAL', opponent_team: 'WAS',
      def_sacks: '1', def_interceptions: '0', fumble_recovery_opp: '0',
      def_tds: '0', def_safeties: '0',
      passing_yards: '250', sack_yards_lost: '-5', rushing_yards: '90',
      fg_blocked: '0', pat_blocked: '0', pt_blocked: '0',
    },
  ];
  const out = await nflverseSync.syncNflverseCorrection({
    season: 2026,
    week: 1,
    playerRows: [],
    teamRows,
    scoresByGameId: new Map([
      ['2026_01_DAL_WAS', { homeTeam: 'WAS', awayTeam: 'DAL', homeScore: 20, awayScore: 17 }],
    ]),
    crosswalk: new Map(),
  });

  assert.equal(out.dstUpdated, 1, 'only the seeded Washington DEF unit was matched (DAL is not seeded)');
  assert.equal(out.gamesInFile, 1);
  const wasUpsert = upserts.find((p) => p[0] === 91);
  assert.ok(wasUpsert, 'the Washington DEF unit (id 91) got its nflverse DST row');
  const stored = JSON.parse(wasUpsert[3]);
  assert.equal(stored.sack, 3);
  assert.equal(stored.pointsAllowed, 17, 'away score, WAS is home');
});

test('buildCorrectionUnits: one unit per game; players join through their team; an unmatched team trails as gameId null', () => {
  const teamRows = [
    { game_id: 'g1', team: 'KC' }, { game_id: 'g1', team: 'BUF' },
    { game_id: 'g2', team: 'DAL' }, { game_id: 'g2', team: 'WAS' },
  ];
  const playerRows = [{ team: 'BUF', n: 1 }, { team: 'DAL', n: 2 }, { team: 'KC', n: 3 }, { team: 'ZZZ', n: 4 }];
  const units = nflverseSync.buildCorrectionUnits({ weekPlayerRows: playerRows, weekTeamRows: teamRows });
  assert.deepEqual(units.map((u) => u.gameId), ['g1', 'g2', null]);
  assert.deepEqual(units[0].playerRows.map((r) => r.n), [1, 3]);
  assert.equal(units[0].teamRows.length, 2);
  assert.deepEqual(units[2].playerRows.map((r) => r.n), [4]);
});

test('syncNflverseCorrection: one transaction per game, one run row', async (t) => {
  const runRows = [];
  const fake = fakeCorrectionPool(t, { runRows });
  const teamRows = [
    ...CORRECTION_TEAM_ROWS,
    { season: '2025', week: '3', season_type: 'REG', game_id: '2025_03_DAL_WAS', team: 'DAL', opponent_team: 'WAS' },
    { season: '2025', week: '3', season_type: 'REG', game_id: '2025_03_DAL_WAS', team: 'WAS', opponent_team: 'DAL' },
  ];
  const out = await nflverseSync.syncNflverseCorrection({
    season: 2025, week: 3,
    playerRows: [CORRECTION_PLAYER_ROW],
    teamRows,
    scoresByGameId: new Map(),
    crosswalk: new Map([['00-0039924', '4429795']]),
  });
  assert.equal(out.gamesInFile, 2);
  assert.equal(out.playersUpdated, 1);
  assert.equal(runRows.length, 1, 'exactly one run row');
  assert.equal(fake.matching(/^BEGIN$/).length, 2, 'each game in its own transaction');
  fake.assertClean();
});

// --- syncNflverseWeek as its own Sync run (#1204, ADR 0036) -----------------

/** Stubs the two feed fetches syncNflverseWeek's fetch() makes: one matched
 * def-stat row (00-0039924 -> espn 4429795 -> our player 42) with a non-zero
 * finalization patch. */
function stubNflverseWeekFeed(t) {
  t.mock.method(axios, 'get', async (url) => {
    if (url.includes('stats_player_week')) {
      return {
        data: [
          'season,week,season_type,player_id,def_sack_yards,def_tackles_for_loss_yards,fumble_recovery_yards_opp,def_interception_yards,def_safeties',
          '2025,3,REG,00-0039924,9,2,15,27,1',
        ].join('\n'),
      };
    }
    if (url.includes('players.csv')) return { data: 'gsis_id,espn_id\n00-0039924,4429795\n' };
    return { data: '' };
  });
}

function fakeNflverseWeekPool(t, dataSyncRunHandler) {
  return createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [] }), 'client'],
    [insert('player_stats'), () => ({ rows: [] }), 'client'],
    [insert('data_sync_runs'), dataSyncRunHandler || (() => ({ rows: [] }))],
    [select('leagues'), () => ({ rows: [{ id: 7 }] })],
  ]).install(t);
}

test('syncNflverseWeek: the nflverse-week run row is recorded before the first correctWeek call', async (t) => {
  stubNflverseWeekFeed(t);
  const events = [];
  const fake = fakeNflverseWeekPool(t, () => {
    events.push('data_sync_runs');
    return { rows: [] };
  });
  t.mock.method(settleSvc, 'correctWeek', async () => {
    events.push('correctWeek');
    return { changes: [] };
  });

  const out = await syncNflverseWeek({ season: 2025, week: 3 });

  assert.deepEqual(events, ['data_sync_runs', 'correctWeek'],
    'the run row commits (inside runSyncJob) before the re-score loop, which runs after runSyncJob resolves');
  assert.equal(out.playersUpdated, 1);
  assert.equal(out.leaguesRescored, 0);
  fake.assertClean();
});

test('syncNflverseWeek: a re-score failure for one league logs and does not fail the run or change playersUpdated', async (t) => {
  stubNflverseWeekFeed(t);
  fakeNflverseWeekPool(t);
  t.mock.method(settleSvc, 'correctWeek', async () => {
    throw new Error('re-score exploded');
  });
  t.mock.method(console, 'error', () => {});

  const out = await syncNflverseWeek({ season: 2025, week: 3 });
  assert.equal(out.playersUpdated, 1, 'the write already committed before the re-score loop ran');
  assert.equal(out.leaguesRescored, 0);
});

test('syncNflverseWeek: re-scores only leagues already past the finalized week, in that season (#2543)', async (t) => {
  stubNflverseWeekFeed(t);
  // One league advanced past week 3, one still sitting on it, one in another season.
  const LEAGUES = [
    { id: 1, current_season: 2025, current_week: 4 },
    { id: 2, current_season: 2025, current_week: 3 },
    { id: 3, current_season: 2024, current_week: 4 },
  ];
  const fake = createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [] }), 'client'],
    [insert('player_stats'), () => ({ rows: [] }), 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
    // Answers the way Postgres would: the query's own (season, week) params decide.
    [select('leagues'), (text, params) => ({
      rows: params
        ? LEAGUES.filter((l) => l.current_season === params[0] && l.current_week > params[1])
        : LEAGUES,
    })],
  ]);
  fake.install(t);
  const rescored = [];
  t.mock.method(settleSvc, 'correctWeek', async ({ leagueId }) => {
    rescored.push(leagueId);
    return { changes: [{ leagueId }] };
  });

  const out = await syncNflverseWeek({ season: 2025, week: 3 });

  assert.deepEqual(rescored, [1], 'a league still on the week (open) and one in another season are never re-scored');
  assert.equal(out.leaguesRescored, 1);
  // The fake answers from the params, so only the query text can prove which
  // leagues the SELECT asks for (#2571).
  const [leaguesCall] = fake.matching(select('leagues'));
  assert.match(leaguesCall.text, /"current_season" = \$1 AND "current_week" > \$2/);
});

test('syncNflverseWeek: target_share/air_yards_share/wopr/EPA land as new keys on an already-enriched row, with every existing key and the row count unchanged (#1706)', async (t) => {
  t.mock.method(axios, 'get', async (url) => {
    if (url.includes('stats_player_week')) {
      return {
        data: [
          'season,week,season_type,player_id,target_share,air_yards_share,wopr,passing_epa,rushing_epa,receiving_epa',
          '2025,3,REG,00-0039924,0.25,0.3,0.55,,,3.1',
        ].join('\n'),
      };
    }
    if (url.includes('players.csv')) return { data: 'gsis_id,espn_id\n00-0039924,4429795\n' };
    return { data: '' };
  });
  const existingStats = { receptions: 5, receivingYards: 61, gameTeam: 'KC', usageTargets: 7 };
  const upserts = [];
  createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [{ stats: existingStats }] }), 'client'],
    [insert('player_stats'), (text, params) => { upserts.push(params); return { rows: [] }; }, 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
    [select('leagues'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(settleSvc, 'correctWeek', async () => ({ changes: [] }));

  const out = await syncNflverseWeek({ season: 2025, week: 3 });
  assert.equal(out.playersUpdated, 1);
  assert.equal(upserts.length, 1, 'exactly one upsert — the existing row is patched, no extra row is inserted');

  const stored = JSON.parse(upserts[0][3]);
  // Every pre-existing key survives unchanged.
  assert.equal(stored.receptions, 5);
  assert.equal(stored.receivingYards, 61);
  assert.equal(stored.gameTeam, 'KC');
  assert.equal(stored.usageTargets, 7);
  // The four new column groups land as new keys.
  assert.equal(stored.usageTargetShare, 0.25);
  assert.equal(stored.usageAirYardsShare, 0.3);
  assert.equal(stored.usageWopr, 0.55);
  assert.equal(stored.epaPassing, null, 'blank passing_epa stays unknown, not 0');
  assert.equal(stored.epaRushing, null, 'blank rushing_epa stays unknown, not 0');
  assert.equal(stored.epaReceiving, 3.1);
});

test('syncNflverseWeek: a share/EPA-only row with no idp yardage never creates a new player_stats row when none exists (#1706 f1)', async (t) => {
  t.mock.method(axios, 'get', async (url) => {
    if (url.includes('stats_player_week')) {
      return {
        data: [
          'season,week,season_type,player_id,target_share,air_yards_share,wopr',
          '2025,3,REG,00-0039924,0.3,0.4,0.6',
        ].join('\n'),
      };
    }
    if (url.includes('players.csv')) return { data: 'gsis_id,espn_id\n00-0039924,4429795\n' };
    return { data: '' };
  });
  const upserts = [];
  createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [] }), 'client'], // no existing row for this player/week
    [insert('player_stats'), (text, params) => { upserts.push(params); return { rows: [] }; }, 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
    [select('leagues'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(settleSvc, 'correctWeek', async () => ({ changes: [] }));

  const out = await syncNflverseWeek({ season: 2025, week: 3 });
  assert.equal(out.playersUpdated, 0, 'no row existed, and share/EPA data alone must not create one');
  assert.equal(upserts.length, 0, 'no INSERT/upsert call was made at all');
});

test('syncNflverseWeek: a non-zero per-defender yardage value creates the line when none exists, and is counted', async (t) => {
  stubNflverseWeekFeed(t);
  const upserts = [];
  createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795', position: 'DL' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [] }), 'client'],
    [insert('player_stats'), (text, params) => { upserts.push(params); return { rows: [] }; }, 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
    [select('leagues'), () => ({ rows: [] })],
  ]).install(t);
  t.mock.method(settleSvc, 'correctWeek', async () => ({ changes: [] }));

  const out = await syncNflverseWeek({ season: 2025, week: 3 });
  assert.equal(out.playersUpdated, 1);
  assert.equal(upserts.length, 1);
  const stored = JSON.parse(upserts[0][3]);
  assert.equal(stored.idpSackYards, 9);
  assert.equal(stored.idpSafety, 1);
});

test('syncNflverseSnaps: a player with no stored line is not created and not counted; one with a line is patched', async (t) => {
  t.mock.method(axios, 'get', async (url) => {
    if (url.includes('snap_counts_')) {
      return {
        data: [
          'season,week,game_type,pfr_player_id,team,offense_snaps,offense_pct,defense_snaps,defense_pct',
          '2025,1,REG,BankKe01,KC,75,1,0,0',
          '2025,1,REG,NoLine01,KC,20,0.3,0,0',
        ].join('\n'),
      };
    }
    return { data: '' };
  });
  const upserts = [];
  createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }, { id: 43, external_id: '4429796' }] }), 'client'],
    [/^SELECT "player_id", "stats" FROM "player_stats"/, () => ({ rows: [{ player_id: 42, stats: { receptions: 5, gameTeam: 'KC' } }] }), 'client'],
    [insert('player_stats'), (text, params) => { upserts.push(params); return { rows: [] }; }, 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
  ]).install(t);

  const out = await nflverseSync.syncNflverseSnaps({
    season: 2025,
    week: 1,
    pfrCrosswalk: new Map([['BankKe01', '4429795'], ['NoLine01', '4429796']]),
  });
  assert.equal(out.playersUpdated, 1, 'only the player with a stored line is written');
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0][0], 42);
  const stored = JSON.parse(upserts[0][3]);
  assert.equal(stored.receptions, 5, 'the stored line survives');
  assert.equal(stored.usageOffenseSnaps, 75);
});

// --- patchCurrentWeeks: the current-week pass --------------------------------

const util = require('node:util');

const DEF_HEADER = 'season,week,season_type,player_id,def_sack_yards,def_tackles_for_loss_yards,fumble_recovery_yards_opp,def_interception_yards,def_safeties';

/** Stubs nflverse: HEAD answers `version` (an ETag) per season, or throws
 * for a season in `headFails`; GET serves one 2025 week 3 defender row, or
 * throws for a season in `getFails`. Returns the URL log. */
function stubCurrentWeekFeed(t, { version = '"0xABC"', headFails = [], getFails = [] } = {}) {
  const log = { head: [], get: [] };
  t.mock.method(axios, 'head', async (url) => {
    log.head.push(url);
    if (headFails.some((s) => url.includes(`_${s}.csv`))) throw new Error('HEAD 503');
    return { headers: { etag: version, 'last-modified': 'Fri, 25 Sep 2026 04:34:54 GMT' } };
  });
  t.mock.method(axios, 'get', async (url) => {
    log.get.push(url);
    if (getFails.some((s) => url.includes(`_${s}.csv`))) throw new Error('503 from GitHub');
    if (url.includes('stats_player_week')) return { data: `${DEF_HEADER}\n2025,3,REG,00-0039924,9,2,15,27,1` };
    if (url.includes('players.csv')) return { data: 'gsis_id,espn_id\n00-0039924,4429795\n' };
    return { data: '' };
  });
  return log;
}

/** Leagues on the given (season, week)s; `recent` lists the 'season:week'
 * keys with a kickoff in the last 7 days; `seen` lists 'season:week:version'
 * keys this job already patched ok. */
function fakeCurrentWeekPool(t, { leagues, recent, seen = [], runRows = [] }) {
  return createFakePool([
    [/FROM "nfl_games"/, (text, [season, week]) => ({ rows: recent.includes(`${season}:${week}`) ? [{ '?column?': 1 }] : [] })],
    [/^SELECT 1 FROM "data_sync_runs"/, (text, [version, season, week]) => ({ rows: seen.includes(`${season}:${week}:${version}`) ? [{ '?column?': 1 }] : [] })],
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795', position: 'LB' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [{ stats: { soloTackle: 6 } }] }), 'client'],
    [insert('player_stats'), () => ({ rows: [] }), 'client'],
    [insert('data_sync_runs'), (text, params) => { runRows.push(params); return { rows: [] }; }],
    [select('leagues'), () => ({ rows: leagues })],
  ]).install(t);
}

const VERSION = '"0xABC"|Fri, 25 Sep 2026 04:34:54 GMT';

test('patchCurrentWeeks patches each league\'s CURRENT week once, records the nflverse version, and re-scores nothing', async (t) => {
  stubCurrentWeekFeed(t);
  const runRows = [];
  const fake = fakeCurrentWeekPool(t, {
    leagues: [
      { id: 7, current_season: 2025, current_week: 3 },
      { id: 8, current_season: 2025, current_week: 3 },
    ],
    recent: ['2025:3'],
    runRows,
  });
  const matchupScoring = require('../services/matchupScoring.service');
  let rescores = 0;
  t.mock.method(matchupScoring, 'scoreMatchups', async () => { rescores += 1; return { scored: [] }; });
  t.mock.method(settleSvc, 'correctWeek', async () => { rescores += 1; return { changes: [] }; });

  const out = await nflverseSync.patchCurrentWeeks();

  assert.deepEqual(out.patched, [{ season: 2025, week: 3, playersUpdated: 1 }], 'two leagues on one week share one fetch and one write');
  assert.equal(runRows.length, 1);
  assert.equal(runRows[0][0], 'nflverse-current-week', 'its own job, so it never satisfies the Mon-Thu nflverse-week gate');
  assert.deepEqual(JSON.parse(runRows[0][3]), { version: VERSION, season: 2025, week: 3, playersUpdated: 1 },
    'the run row carries the version it patched at, for the next check to compare');
  const upsert = fake.calls.find((c) => /INSERT INTO "player_stats"/.test(c.text));
  assert.equal(upsert.params[2], 3, 'the current week, not current_week - 1');
  const written = JSON.parse(upsert.params[3]);
  assert.equal(written.soloTackle, 6, 'merges onto the live row, keeping what Tank01 wrote');
  assert.equal(written.idpSackYards, 9);
  assert.equal(rescores, 0, 'an open week is never re-scored off the current roster, nor announced as a correction');
  fake.assertClean();
});

test('patchCurrentWeeks downloads nothing when the week is already patched at nflverse\'s current version', async (t) => {
  const log = stubCurrentWeekFeed(t);
  const runRows = [];
  const fake = fakeCurrentWeekPool(t, {
    leagues: [{ id: 7, current_season: 2025, current_week: 3 }],
    recent: ['2025:3'],
    seen: [`2025:3:${VERSION}`],
    runRows,
  });

  const out = await nflverseSync.patchCurrentWeeks();

  assert.deepEqual(out.patched, []);
  assert.equal(log.head.length, 1, 'one cheap HEAD');
  assert.deepEqual(log.get, [], 'no download');
  assert.equal(runRows.length, 0, 'no run row for a check that found nothing new');
  assert.deepEqual(fake.calls.find((c) => /FROM "data_sync_runs"/.test(c.text)).params, [VERSION, '2025', '3']);
});

test('patchCurrentWeeks re-patches a week once nflverse republishes it', async (t) => {
  const log = stubCurrentWeekFeed(t, { version: '"0xDEF"' });
  const runRows = [];
  fakeCurrentWeekPool(t, {
    leagues: [{ id: 7, current_season: 2025, current_week: 3 }],
    recent: ['2025:3'],
    seen: [`2025:3:${VERSION}`], // patched at the OLD version only
    runRows,
  });

  const out = await nflverseSync.patchCurrentWeeks();

  assert.deepEqual(out.patched, [{ season: 2025, week: 3, playersUpdated: 1 }]);
  assert.equal(log.get.filter((u) => u.includes('stats_player_week')).length, 1);
  assert.equal(JSON.parse(runRows[0][3]).version, '"0xDEF"|Fri, 25 Sep 2026 04:34:54 GMT');
});

test('patchCurrentWeeks checks only weeks with a kickoff in the last 7 days', async (t) => {
  const log = stubCurrentWeekFeed(t);
  const fake = fakeCurrentWeekPool(t, {
    leagues: [
      { id: 7, current_season: 2025, current_week: 3 }, // this week
      { id: 8, current_season: 2025, current_week: 1 }, // commissioner never advanced
      { id: 9, current_season: 2027, current_week: 1 }, // preseason: no file published yet
    ],
    recent: ['2025:3'],
  });

  const out = await nflverseSync.patchCurrentWeeks();

  assert.deepEqual(out.patched, [{ season: 2025, week: 3, playersUpdated: 1 }]);
  assert.ok(![...log.head, ...log.get].some((u) => u.includes('2027')), 'no 404 to retry before the season starts');
  assert.equal(log.get.filter((u) => u.includes('stats_player_week')).length, 1);
  assert.deepEqual(
    fake.calls.filter((c) => /FROM "nfl_games"/.test(c.text)).map((c) => c.params),
    [[2025, 3], [2025, 1], [2027, 1]]
  );
});

test('patchCurrentWeeks: one season\'s failed HEAD or download does not stop another', async (t) => {
  const log = stubCurrentWeekFeed(t, { headFails: [2023], getFails: [2024] });
  fakeCurrentWeekPool(t, {
    leagues: [
      { id: 5, current_season: 2023, current_week: 18 },
      { id: 6, current_season: 2024, current_week: 18 },
      { id: 7, current_season: 2025, current_week: 3 },
    ],
    recent: ['2023:18', '2024:18', '2025:3'],
  });
  const errors = [];
  t.mock.method(console, 'error', (...args) => { errors.push(util.format(...args)); });

  const out = await nflverseSync.patchCurrentWeeks();

  assert.deepEqual(out.patched, [{ season: 2025, week: 3, playersUpdated: 1 }]);
  assert.ok(!log.get.some((u) => u.includes('_2023.csv')), 'a failed HEAD never falls through to a download');
  assert.ok(errors.some((e) => /current-week patch failed for 2023 week 18: HEAD 503/.test(e)));
  assert.ok(errors.some((e) => /current-week patch failed for 2024 week 18/.test(e)));
});

// --- nflverse schedule backfill ----------------------------------------------

test('nflverseTeamToScheduleAbbr writes Tank01 schedule vocabulary: WAS -> WSH, LA -> LAR', () => {
  assert.equal(nflverseTeamToScheduleAbbr('WAS'), 'WSH');
  assert.equal(nflverseTeamToScheduleAbbr('LA'), 'LAR');
  assert.equal(nflverseTeamToScheduleAbbr('KC'), 'KC');
  assert.equal(nflverseTeamToScheduleAbbr(''), null);
});

test('etKickoffToUtc resolves EST vs EDT from the date', () => {
  // January (EST, UTC-5) and September (EDT, UTC-4)
  assert.equal(etKickoffToUtc('2027-01-10', '13:00').toISOString(), '2027-01-10T18:00:00.000Z');
  assert.equal(etKickoffToUtc('2026-09-13', '13:00').toISOString(), '2026-09-13T17:00:00.000Z');
});

test('etKickoffToUtc rejects malformed inputs', () => {
  assert.equal(etKickoffToUtc('', '13:00'), null);
  assert.equal(etKickoffToUtc('2026-09-13', ''), null);
  assert.equal(etKickoffToUtc('9/13/2026', '13:00'), null);
  assert.equal(etKickoffToUtc('2026-09-13', 'TBD'), null);
});

test('buildScheduleRows emits both team perspectives in Tank01 codes for the target REG season only', () => {
  const rows = [
    { season: '2026', game_type: 'REG', week: '18', gameday: '2027-01-10', gametime: '13:00', home_team: 'WAS', away_team: 'LA' },
    { season: '2026', game_type: 'POST', week: '1', gameday: '2027-01-16', gametime: '16:30', home_team: 'KC', away_team: 'BUF' },
    { season: '2025', game_type: 'REG', week: '1', gameday: '2025-09-07', gametime: '13:00', home_team: 'KC', away_team: 'BUF' },
  ];
  const out = buildScheduleRows(rows, { season: 2026 });
  assert.deepEqual(out.map((g) => [g.week, g.nflTeam, g.opponent]), [
    [18, 'WSH', 'LAR'],
    [18, 'LAR', 'WSH'],
  ]);
  assert.equal(out[0].kickoffAt.toISOString(), '2027-01-10T18:00:00.000Z');
});

test('buildScheduleRows carries game context, and leaves absent columns null', () => {
  const rows = [{
    season: '2026', game_type: 'REG', week: '3', gameday: '2026-09-20', gametime: '13:00',
    home_team: 'MIN', away_team: 'GB', location: 'Home', stadium: 'U.S. Bank Stadium',
    roof: 'dome', surface: 'a_turf', home_rest: '7', away_rest: '10',
  }];
  const [home, away] = buildScheduleRows(rows, { season: 2026 });
  // Both perspectives share one game key, spelled the way nflverse spells its
  // own game_id, so a weather lookup happens once per GAME.
  assert.equal(home.gameKey, '2026_03_GB_MIN');
  assert.equal(away.gameKey, '2026_03_GB_MIN');
  assert.equal(home.homeAway, 'home');
  assert.equal(away.homeAway, 'away');
  assert.equal(home.restDays, 7);
  assert.equal(away.restDays, 10);
  assert.equal(home.roof, 'dome');
  assert.equal(home.surface, 'a_turf');
  assert.equal(home.venue, 'U.S. Bank Stadium');
  assert.equal(home.neutralSite, false);

  // A file generation without the context columns must yield nulls, not zeros
  // or fabricated defaults.
  const [bare] = buildScheduleRows(
    [{ season: '2026', game_type: 'REG', week: '3', gameday: '2026-09-20', gametime: '13:00', home_team: 'MIN', away_team: 'GB' }],
    { season: 2026 }
  );
  assert.equal(bare.roof, null);
  assert.equal(bare.surface, null);
  assert.equal(bare.venue, null);
  assert.equal(bare.restDays, null);
  assert.equal(bare.neutralSite, null, 'unknown is not "not neutral"');
});

test('buildScheduleRows flags a neutral-site game', () => {
  const [home] = buildScheduleRows(
    [{ season: '2026', game_type: 'REG', week: '5', gameday: '2026-10-04', gametime: '09:30', home_team: 'JAX', away_team: 'NE', location: 'Neutral' }],
    { season: 2026 }
  );
  assert.equal(home.neutralSite, true);
});

test('syncScheduleFromNflverse never overwrites a Tank01 kickoff, but does fill in game context', async (t) => {
  const csv = [
    'game_id,season,game_type,week,gameday,weekday,gametime,away_team,away_score,home_team,home_score,roof,surface,stadium',
    '2026_18_SF_ARI,2026,REG,18,2027-01-10,Sunday,13:00,SF,,ARI,,closed,grass,State Farm Stadium',
  ].join('\n');
  t.mock.method(axios, 'get', async () => ({ data: csv }));
  const fake = createFakePool([
    [/^SELECT pg_advisory_xact_lock/, () => ({ rows: [{}] }), 'client'],
    [insert('nfl_games'), (text, params) => ({
      // Simulate the ARI perspective already existing from a Tank01 sync.
      rows: [{ inserted: params[2] !== 'ARI' }],
    }), 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
  ]).install(t);

  const out = await syncScheduleFromNflverse({ season: 2026 });

  const writes = fake.matching(insert('nfl_games'));
  assert.equal(writes.length, 2);
  assert.match(writes[0].text, /INSERT INTO "nfl_games"/);
  // The conflict branch touches ONLY the additive context columns.
  assert.match(writes[0].text, /ON CONFLICT \("season", "week", "nfl_team"\) DO UPDATE SET/);
  assert.equal(/DO UPDATE SET[\s\S]*"kickoff_at"/.test(writes[0].text), false);
  assert.equal(/DO UPDATE SET[\s\S]*"opponent" =/.test(writes[0].text), false);
  assert.deepEqual(writes[0].params.slice(0, 4), [2026, 18, 'ARI', 'SF']);
  assert.equal(writes[0].params[5], '2026_18_SF_ARI');
  assert.equal(writes[0].params[9], 'closed');
  assert.deepEqual(writes[1].params.slice(0, 4), [2026, 18, 'SF', 'ARI']);
  assert.deepEqual(out, { season: 2026, gamesInFile: 1, rowsInserted: 1, contextUpdated: 1 });

  // #1203: the writes run inside one transaction, under NFL_GAMES_BULK_WRITE_LOCK
  // (23005) taken as the FIRST statement after BEGIN, before either upsert -
  // the same lock syncSchedule (ESPN) takes, so the two sources serialize.
  const beginIdx = fake.calls.findIndex((c) => c.text === 'BEGIN');
  const lockIdx = fake.calls.findIndex((c) => /^SELECT pg_advisory_xact_lock/.test(c.text));
  const firstWriteIdx = fake.calls.findIndex((c) => /^INSERT INTO "nfl_games"/.test(c.text));
  const commitIdx = fake.calls.findIndex((c) => c.text === 'COMMIT');
  assert.ok(lockIdx >= 0, 'the advisory lock is acquired');
  assert.equal(fake.calls[lockIdx].via, 'client', 'the lock sits inside the transaction client');
  assert.deepEqual(fake.calls[lockIdx].params, [23005], 'the lock id is 23005 (nfl-games-bulk-write)');
  assert.ok(beginIdx >= 0 && beginIdx < lockIdx, 'BEGIN precedes the lock');
  assert.ok(lockIdx < firstWriteIdx, 'the lock is taken before the first upsert');
  assert.ok(commitIdx > firstWriteIdx, 'the writes commit inside the same transaction');
  fake.assertClean();
});

// --- game-context invariant and COALESCE (#1725) -----------------------------

// Fixture kickoffs are 2026-10-18; the invariant is judged as of this instant (before them).
const BEFORE_KICKOFF = new Date('2026-09-28T12:00:00Z');
const AFTER_KICKOFF = new Date('2026-10-19T12:00:00Z');

const gameRow = (over = {}) => ({
  season: '2026', game_type: 'REG', week: '6', gameday: '2026-10-18', gametime: '13:00',
  home_team: 'CHI', away_team: 'GB', location: 'Home', stadium: 'Soldier Field',
  roof: 'outdoors', surface: 'grass', home_rest: '7', away_rest: '7', ...over,
});

test('invariant: a schedule row with a venue must carry a roof (a NULL roof reads a dome as outdoors)', () => {
  const rows = buildScheduleRows([
    gameRow(),
    gameRow({ week: '7', stadium: 'Ford Field', home_team: 'DET', roof: 'dome' }),
    gameRow({ week: '8', stadium: 'Soldier Field', roof: '' }),
    gameRow({ week: '9', stadium: 'Ford Field', home_team: 'DET', roof: 'NA' }),
  ], { season: 2026 });
  const bad = venueWithoutRoof(rows, { now: BEFORE_KICKOFF });
  assert.deepEqual([...new Set(bad.map((r) => `${r.week}:${r.venue}`))], ['8:Soldier Field', '9:Ford Field']);
  assert.deepEqual(venueWithoutRoof(rows.filter((r) => r.week <= 7), { now: BEFORE_KICKOFF }), []);
});

test('invariant: a venue with no coordinates (or no venue at all) is not held to the roof rule', () => {
  const rows = buildScheduleRows([
    gameRow({ stadium: 'Bernabeu', roof: '', location: 'Neutral' }),
    gameRow({ week: '7', stadium: '', roof: '' }),
  ], { season: 2026 });
  assert.deepEqual(venueWithoutRoof(rows, { now: BEFORE_KICKOFF }), []);
});

test('invariant: retractable-roof venues may carry no roof until nflverse decides it, and only those', () => {
  // games.csv (2026 REG, read 2026-09-28) leaves `roof` blank for 34 future games
  // at exactly these five stadiums, and for the Madrid game; every other game had one.
  // (NRG Stadium is Reliant Stadium's current name, kept in case nflverse catches up.)
  assert.deepEqual([...ROOF_UNDECIDED_VENUES].sort(), [
    'AT&T Stadium', 'Lucas Oil Stadium', 'Mercedes-Benz Stadium', 'NRG Stadium', 'Reliant Stadium', 'State Farm Stadium',
  ]);
  const rows = buildScheduleRows(
    ROOF_UNDECIDED_VENUES.map((stadium, i) => gameRow({ week: String(4 + i), stadium, roof: '' })),
    { season: 2026 }
  );
  assert.equal(rows.length, ROOF_UNDECIDED_VENUES.length * 2);
  assert.deepEqual(venueWithoutRoof(rows, { now: BEFORE_KICKOFF }), []);
});

test('invariant: the retractable-venue exemption ends at kickoff, so a played game with no roof is flagged', () => {
  const rows = buildScheduleRows(
    [gameRow({ stadium: 'Lucas Oil Stadium', home_team: 'IND', roof: '' })],
    { season: 2026 }
  );
  assert.deepEqual(venueWithoutRoof(rows, { now: BEFORE_KICKOFF }), [], 'future kickoff: exempt');
  assert.equal(venueWithoutRoof(rows, { now: AFTER_KICKOFF }).length, 2, 'kickoff passed: both perspectives flagged');
  assert.equal(venueWithoutRoof(rows, { now: rows[0].kickoffAt }).length, 2, 'at kickoff the game has started: flagged');
});

const roofCsv = (rows) => [
  'game_id,season,game_type,week,gameday,weekday,gametime,away_team,away_score,home_team,home_score,roof,surface,stadium',
  ...rows,
].join('\n');
const installFillFake = (t, csv) => {
  t.mock.method(axios, 'get', async () => ({ data: csv }));
  return createFakePool([
    [/^SELECT pg_advisory_xact_lock/, () => ({ rows: [{}] }), 'client'],
    [insert('nfl_games'), () => ({ rows: [{ inserted: false }] }), 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
  ]).install(t);
};

test('the fill warns once per game whose venue has no roof at a non-exempt venue, and the run stays ok', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const fake = installFillFake(t, roofCsv([
    '2026_06_GB_CHI,2026,REG,6,2026-10-18,Sunday,13:00,GB,,CHI,,NA,grass,Soldier Field',
    '2026_06_MIN_DET,2026,REG,6,2026-10-18,Sunday,13:00,MIN,,DET,,dome,turf,Ford Field',
  ]));

  const out = await syncScheduleFromNflverse({ season: 2026, now: BEFORE_KICKOFF });

  assert.equal(out.gamesInFile, 2, 'the run still applies both games');
  assert.equal(fake.matching(insert('nfl_games')).length, 4);
  assert.equal(warn.mock.calls.length, 1, 'one warning for the one offending game, not one per perspective');
  const message = warn.mock.calls[0].arguments.join(' ');
  assert.match(message, /Soldier Field/);
  assert.match(message, /week 6/);
  assert.match(message, /GB/);
  assert.match(message, /CHI/);
  fake.assertClean();
});

test('the fill does not warn for a retractable venue with a future kickoff or a game that carries a roof', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const fake = installFillFake(t, roofCsv([
    '2026_06_TEN_IND,2026,REG,6,2026-10-18,Sunday,13:00,TEN,,IND,,NA,turf,Lucas Oil Stadium',
    '2026_06_MIN_DET,2026,REG,6,2026-10-18,Sunday,13:00,MIN,,DET,,dome,turf,Ford Field',
  ]));

  await syncScheduleFromNflverse({ season: 2026, now: BEFORE_KICKOFF });

  assert.equal(warn.mock.calls.length, 0);
  fake.assertClean();
});

test('the fill warns for a retractable venue once its kickoff has passed with no roof', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  installFillFake(t, roofCsv([
    '2026_06_TEN_IND,2026,REG,6,2026-10-18,Sunday,13:00,TEN,,IND,,NA,turf,Lucas Oil Stadium',
  ]));

  await syncScheduleFromNflverse({ season: 2026, now: AFTER_KICKOFF });

  assert.equal(warn.mock.calls.length, 1);
  assert.match(warn.mock.calls[0].arguments.join(' '), /Lucas Oil Stadium/);
});

test('the fill leaves an existing venue and roof alone when games.csv has none (COALESCE, null not blank)', async (t) => {
  const csv = [
    'game_id,season,game_type,week,gameday,weekday,gametime,away_team,away_score,home_team,home_score,roof,surface,stadium',
    '2026_06_GB_CHI,2026,REG,6,2026-10-18,Sunday,13:00,GB,,CHI,,NA,,',
  ].join('\n');
  t.mock.method(axios, 'get', async () => ({ data: csv }));
  const fake = createFakePool([
    [/^SELECT pg_advisory_xact_lock/, () => ({ rows: [{}] }), 'client'],
    [insert('nfl_games'), () => ({ rows: [{ inserted: false }] }), 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
  ]).install(t);

  await syncScheduleFromNflverse({ season: 2026 });

  const writes = fake.matching(insert('nfl_games'));
  assert.equal(writes.length, 2);
  for (const w of writes) {
    // A missing value is sent as NULL (never '' or 'NA'), and the conflict branch keeps what is stored.
    assert.equal(w.params[8], null, 'venue param');
    assert.equal(w.params[9], null, 'roof param');
    assert.match(w.text, /"venue" = COALESCE\(EXCLUDED\."venue", "nfl_games"\."venue"\)/);
    assert.match(w.text, /"roof" = COALESCE\(EXCLUDED\."roof", "nfl_games"\."roof"\)/);
  }
  fake.assertClean();
});

// --- snap counts (nflverse snap_counts, keyed by PFR id) ---------------------

const SNAP_ROW = {
  season: '2025', week: '1', game_type: 'REG', pfr_player_id: 'BankKe01', team: 'KC',
  offense_snaps: '75', offense_pct: '1', defense_snaps: '0', defense_pct: '0',
};
const snapArgs = (rows, extra = {}) => ({
  season: 2025,
  week: 1,
  snapRows: rows,
  pfrCrosswalk: new Map([['BankKe01', '4429795']]),
  knownPlayersByExternalId: new Map([['4429795', 42]]),
  gameTeamByPlayerId: new Map(),
  ...extra,
});

test('buildSnapUpdates patches the four usage snap keys for a matched player', () => {
  const { updates, teamMismatches } = buildSnapUpdates(snapArgs([SNAP_ROW]));
  assert.equal(teamMismatches, 0);
  assert.deepEqual(updates, [{
    playerId: 42,
    patch: { usageOffenseSnaps: 75, usageOffenseSnapPct: 1, usageDefenseSnaps: 0, usageDefenseSnapPct: 0 },
  }]);
});

test('buildSnapUpdates keeps a blank column null, never 0', () => {
  const { updates } = buildSnapUpdates(snapArgs([{ ...SNAP_ROW, offense_pct: '' }]));
  assert.equal(updates[0].patch.usageOffenseSnapPct, null);
});

test('buildSnapUpdates skips other weeks, non-REG rows, unmatched and unknown players', () => {
  const other = [
    { ...SNAP_ROW, week: '2' },
    { ...SNAP_ROW, game_type: 'POST' },
    { ...SNAP_ROW, pfr_player_id: 'Nobody00' },
  ];
  assert.deepEqual(buildSnapUpdates(snapArgs(other)).updates, []);
  assert.deepEqual(
    buildSnapUpdates(snapArgs([SNAP_ROW], { knownPlayersByExternalId: new Map() })).updates,
    []
  );
});

test('buildSnapUpdates folds the snap row team before comparing to gameTeam', () => {
  const r = buildSnapUpdates(
    snapArgs([{ ...SNAP_ROW, team: 'LA' }], { gameTeamByPlayerId: new Map([[42, 'LAR']]) })
  );
  assert.equal(r.updates.length, 1);
  assert.equal(r.teamMismatches, 0);
});

test('buildSnapUpdates drops and counts a row whose team differs from the recorded gameTeam', () => {
  const r = buildSnapUpdates(
    snapArgs([{ ...SNAP_ROW, team: 'NO' }], { gameTeamByPlayerId: new Map([[42, 'ARI']]) })
  );
  assert.deepEqual(r, { updates: [], teamMismatches: 1 });
});

test('buildSnapUpdates merges when no gameTeam is recorded yet', () => {
  const r = buildSnapUpdates(snapArgs([{ ...SNAP_ROW, team: 'NO' }]));
  assert.equal(r.updates.length, 1);
  assert.equal(r.teamMismatches, 0);
});

test('buildSnapUpdates resolves two rows for one player to the one matching gameTeam, else the first', () => {
  const rows = [
    { ...SNAP_ROW, team: 'NO', offense_snaps: '10' },
    { ...SNAP_ROW, team: 'KC', offense_snaps: '75' },
  ];
  const matched = buildSnapUpdates(snapArgs(rows, { gameTeamByPlayerId: new Map([[42, 'KC']]) }));
  assert.equal(matched.updates.length, 1);
  assert.equal(matched.updates[0].patch.usageOffenseSnaps, 75);
  const first = buildSnapUpdates(snapArgs(rows));
  assert.equal(first.updates.length, 1);
  assert.equal(first.updates[0].patch.usageOffenseSnaps, 10);
});

// --- finalizePriorWeeks: one players.csv per pass, snap failure isolated (#1649) --

const FINALIZE_PLAYERS_CSV = 'gsis_id,pfr_id,espn_id\n00-0039924,BankKe01,4429795\n';

/** One live league on week 2 (so the pass finalizes week 1), the weekly feed,
 * the snap feed and both players.csv-backed crosswalks. `snapsFail` makes the
 * snap file 404 (PFR not published yet). Returns the request URL log. */
function stubFinalizeWorld(t, { snapsFail = false } = {}) {
  const urls = [];
  t.mock.method(axios, 'get', async (url) => {
    urls.push(url);
    if (url.includes('players.csv')) return { data: FINALIZE_PLAYERS_CSV };
    if (url.includes('snap_counts_')) {
      if (snapsFail) throw Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } });
      return {
        data: [
          'season,week,game_type,pfr_player_id,team,offense_snaps,offense_pct,defense_snaps,defense_pct',
          '2025,1,REG,BankKe01,KC,75,1,0,0',
        ].join('\n'),
      };
    }
    if (url.includes('stats_player_week')) {
      return {
        data: [
          'season,week,season_type,player_id,def_sack_yards,def_tackles_for_loss_yards,fumble_recovery_yards_opp,def_interception_yards,def_safeties',
          '2025,1,REG,00-0039924,9,2,15,27,1',
        ].join('\n'),
      };
    }
    return { data: '' };
  });
  createFakePool([
    [/^SELECT "id", "external_id", "position" FROM "players"/, () => ({ rows: [{ id: 42, external_id: '4429795' }] }), 'client'],
    [/^SELECT "stats" FROM "player_stats"/, () => ({ rows: [] }), 'client'],
    [/^SELECT "player_id", "stats" FROM "player_stats"/, () => ({ rows: [] }), 'client'],
    [insert('player_stats'), () => ({ rows: [] }), 'client'],
    [insert('data_sync_runs'), () => ({ rows: [] })],
    // Only the re-score SELECT passes params; the finalize list query needs the
    // week columns, the re-score loop reads only id (#2571).
    [select('leagues'), (text, params) => ({
      rows: params ? [{ id: 7 }] : [{ id: 7, current_season: 2025, current_week: 2 }],
    })],
  ]).install(t);
  t.mock.method(settleSvc, 'correctWeek', async () => ({ changes: [] }));
  return urls;
}

test('finalizePriorWeeks downloads players.csv once per pass, not once per job', async (t) => {
  const urls = stubFinalizeWorld(t);
  const { finalized } = await nflverseSync.finalizePriorWeeks();
  assert.equal(finalized.length, 1);
  assert.equal(urls.filter((u) => u.includes('players.csv')).length, 1);
  assert.equal(urls.filter((u) => u.includes('snap_counts_')).length, 1, 'the snap job still ran');
});

test('finalizePriorWeeks: a snap failure keeps the committed weekly outcome and logs a snap failure', async (t) => {
  stubFinalizeWorld(t, { snapsFail: true });
  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args));
  const { finalized } = await nflverseSync.finalizePriorWeeks();
  assert.equal(finalized.length, 1, 'the weekly patch already committed');
  assert.equal(errors.length, 1);
  assert.match(String(errors[0][0]), /^nflverse snaps failed/);
});

test('finalizePriorWeeks: a failed players.csv download logs once and finalizes nothing', async (t) => {
  createFakePool([
    [select('leagues'), () => ({ rows: [{ id: 7, current_season: 2025, current_week: 2 }] })],
  ]).install(t);
  t.mock.method(axios, 'get', async () => {
    throw new Error('players.csv unreachable');
  });
  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args));
  const out = await nflverseSync.finalizePriorWeeks();
  assert.deepEqual(out, { finalized: [] });
  assert.equal(errors.length, 1);
});
