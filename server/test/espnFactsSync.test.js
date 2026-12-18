const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, insert } = require('./helpers/fakePool');
const espnAthleteClient = require('../modules/espnAthleteClient');
const nflSeason = require('../services/nflSeason.service');
const { runDepthChartSync, runOwnershipSync } = require('../modules/espnFactsSync');
const fantasyPlayerInfoFixture = require('./fixtures/espn/fantasy-player-info.json');

const PLAYERS_BY_EXTERNAL_ID = /^SELECT "id", "external_id" FROM "players"/;
const dataSyncRuns = (calls) => calls.filter((c) => insert('data_sync_runs').test(c.text));
/** The NFL season the app is in: the ownership sync asks ESPN for it, so every
 * runOwnershipSync test mocks it rather than letting the real SELECT reach the fake pool. */
const mockSeason = (t, season = 2026) => t.mock.method(nflSeason, 'upcomingNflSeason', async () => season);
/** Same shape as the athlete client test's fake transport. */
function fakeTransport(handler) {
  const calls = [];
  return { calls, get: async (url, config) => { calls.push({ url, config }); return handler(url, config); } };
}
function httpError(status) {
  const err = new Error(`Request failed with status code ${status}`);
  err.response = { status };
  return err;
}
/** Sets or clears ESPN_FANTASY_SEASON for one callback, restoring it after. */
async function withFantasySeasonEnv(value, fn) {
  const prev = process.env.ESPN_FANTASY_SEASON;
  if (value === undefined) delete process.env.ESPN_FANTASY_SEASON;
  else process.env.ESPN_FANTASY_SEASON = value;
  try { await fn(); } finally {
    if (prev === undefined) delete process.env.ESPN_FANTASY_SEASON;
    else process.env.ESPN_FANTASY_SEASON = prev;
  }
}

/** Mocks `espnAthleteClient.teamDepthChart` so only `teamCode` succeeds
 * (real fixture-shaped rows); every other of our 32 teams resolves `[]`
 * (ESPN answered, nothing there) - never `null`, so the fetch's consecutive-
 * failure circuit breaker never trips in a test that isn't specifically
 * exercising it. */
function mockTeamDepthChart(t, { teamCode, rows }) {
  t.mock.method(espnAthleteClient, 'teamDepthChart', async (code) => (code === teamCode ? rows : []));
}

// ---------------------------------------------------------------------------
// runDepthChartSync
// ---------------------------------------------------------------------------

test('runDepthChartSync: writes one team\'s rows inside one transaction, records ok=true', async (t) => {
  mockTeamDepthChart(t, {
    teamCode: 'NE',
    rows: [
      { athleteId: '4372030', teamCode: 'NE', positionGroup: 'LDE', rank: 1 },
      { athleteId: '4431598', teamCode: 'NE', positionGroup: 'LDE', rank: 2 },
    ],
  });
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 501, external_id: 4372030 }, { id: 502, external_id: 4431598 }] })],
    [insert('player_depth_chart'), (text, params) => {
      assert.match(text, /ON CONFLICT \("player_id", "captured_date"\) DO NOTHING/);
      return { rowCount: params[0].length };
    }],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runDepthChartSync({ now: new Date('2026-09-15T12:00:00Z') });

  assert.equal(result.results[0].teamCode, 'NE');
  assert.ok(result.results[0].written >= 2);
  assert.equal(fake.matching(/^BEGIN$/).length, 1, 'exactly one team produced a unit, so exactly one transaction opens');
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].params[2], true, 'ok is true');
  fake.assertClean();
});

test('runDepthChartSync: an athlete ESPN reports that we do not roster is skipped, not inserted', async (t) => {
  mockTeamDepthChart(t, { teamCode: 'NE', rows: [{ athleteId: '4372030', teamCode: 'NE', positionGroup: 'LDE', rank: 1 }] });
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [] })], // no known player matches any athlete id on the chart
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runDepthChartSync({ now: new Date('2026-09-15T12:00:00Z') });
  assert.deepEqual(result, { status: 'ok', results: [{ teamCode: 'NE', written: 0 }] });
  assert.equal(fake.matching(insert('player_depth_chart')).length, 0, 'no known players -> no INSERT at all');
  fake.assertClean();
});

test('runDepthChartSync: a second run on the same captured_date records success with zero rows (ON CONFLICT DO NOTHING)', async (t) => {
  mockTeamDepthChart(t, {
    teamCode: 'NE',
    rows: [
      { athleteId: '4372030', teamCode: 'NE', positionGroup: 'LDE', rank: 1 },
      { athleteId: '4431598', teamCode: 'NE', positionGroup: 'LDE', rank: 2 },
    ],
  });
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 501, external_id: 4372030 }, { id: 502, external_id: 4431598 }] })],
    // The unique (player_id, captured_date) index already holds today's rows,
    // so the real INSERT ... ON CONFLICT DO NOTHING would report 0 written -
    // this fake reproduces exactly that observable outcome.
    [insert('player_depth_chart'), () => ({ rowCount: 0 })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runDepthChartSync({ now: new Date('2026-09-15T12:00:00Z') });
  assert.equal(result.results[0].written, 0);
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs[0].params[2], true, 'still recorded ok=true, not a failure');
  fake.assertClean();
});

test('runDepthChartSync: no team returns any rows (all empty, none failed) -> no transaction opens, still records ok=true', async (t) => {
  t.mock.method(espnAthleteClient, 'teamDepthChart', async () => []);
  const fake = createFakePool([
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runDepthChartSync({});
  assert.deepEqual(result, { status: 'ok', results: [] });
  assert.equal(fake.matching(/^BEGIN$/).length, 0);
  fake.assertClean();
});

test('runDepthChartSync: takes no advisory lock', async (t) => {
  mockTeamDepthChart(t, { teamCode: 'NE', rows: [{ athleteId: '4372030', teamCode: 'NE', positionGroup: 'LDE', rank: 1 }] });
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 501, external_id: 4372030 }] })],
    [insert('player_depth_chart'), (text, params) => ({ rowCount: params[0].length })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  await runDepthChartSync({});
  assert.equal(fake.matching(/pg_advisory_xact_lock/).length, 0);
});

test('runDepthChartSync: three consecutive team fetch failures trip the circuit breaker and stop the sweep (formal review f3 over-fix guard)', async (t) => {
  const calledTeams = [];
  t.mock.method(espnAthleteClient, 'teamDepthChart', async (teamCode) => {
    calledTeams.push(teamCode);
    return null; // every team fails
  });
  const fake = createFakePool([
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  await assert.rejects(runDepthChartSync({}), /consecutive team fetches failed/);
  assert.equal(calledTeams.length, 3, 'stops after the third consecutive failure rather than sweeping all 32 teams');
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs[0].params[2], false, 'recorded fetch_failed, not an ok empty snapshot');
});

test('runDepthChartSync: a total ESPN outage records fetch_failed (ok=false), so the once-a-day gate stays open for the next tick to retry', async (t) => {
  t.mock.method(espnAthleteClient, 'teamDepthChart', async () => null);
  const fake = createFakePool([
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  await assert.rejects(runDepthChartSync({}));
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].params[2], false);
  const detail = JSON.parse(runs[0].params[3]);
  assert.equal(detail.reason, 'fetch_failed');
});

test('runDepthChartSync: an occasional single failed team (not consecutive enough to trip the breaker) does not stop the run', async (t) => {
  // ATL fails once, every other team (including NE) resets the streak by
  // succeeding - one bad team must never take down the whole sweep.
  t.mock.method(espnAthleteClient, 'teamDepthChart', async (teamCode) => {
    if (teamCode === 'ATL') return null;
    if (teamCode === 'NE') return [{ athleteId: '4372030', teamCode: 'NE', positionGroup: 'LDE', rank: 1 }];
    return [];
  });
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 501, external_id: 4372030 }] })],
    [insert('player_depth_chart'), (text, params) => ({ rowCount: params[0].length })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runDepthChartSync({ now: new Date('2026-09-15T12:00:00Z') });
  assert.equal(result.results[0].teamCode, 'NE');
  assert.ok(result.results[0].written >= 1);
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs[0].params[2], true);
});

test('runDepthChartSync: stamps the run\'s UTC day into detail.day, computed once at the start of the run (#1509)', async (t) => {
  mockTeamDepthChart(t, { teamCode: 'NE', rows: [{ athleteId: '4372030', teamCode: 'NE', positionGroup: 'LDE', rank: 1 }] });
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 501, external_id: 4372030 }] })],
    [insert('player_depth_chart'), (text, params) => ({ rowCount: params[0].length })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  // 23:30 US Central on the 20th is already 04:30 UTC the 21st - the input
  // that turns a local-calendar-day comparison red (fleet#1509 red-tell).
  await runDepthChartSync({ now: new Date('2026-08-20T23:30:00-05:00') });

  const runs = dataSyncRuns(fake.calls);
  const detail = JSON.parse(runs[0].params[3]);
  assert.equal(detail.day, '2026-08-21', 'the UTC day, not the local en-CA day (2026-08-20)');
});

// ---------------------------------------------------------------------------
// runOwnershipSync
// ---------------------------------------------------------------------------

test('runOwnershipSync: writes the whole pool as one unit, records ok=true', async (t) => {
  mockSeason(t);
  t.mock.method(espnAthleteClient, 'ownership', async () => [{ athleteId: '4431452', percentOwned: 99.31, percentStarted: 78.37, percentChange: -0.03 }]);
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 55, external_id: 4431452 }] })],
    [insert('player_ownership'), (text, params) => {
      assert.match(text, /ON CONFLICT \("player_id", "captured_date"\) DO NOTHING/);
      assert.doesNotMatch(text, /draft_rank|rankings|projection/i);
      return { rowCount: params[0].length };
    }],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runOwnershipSync({ now: new Date('2026-09-15T12:00:00Z') });

  assert.equal(result.written, 1);
  assert.equal(fake.matching(/^BEGIN$/).length, 1);
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs[0].params[2], true);
  fake.assertClean();
});

test('runOwnershipSync: an athlete ESPN reports that we do not roster is skipped, not inserted', async (t) => {
  mockSeason(t);
  t.mock.method(espnAthleteClient, 'ownership', async () => [{ athleteId: '4431452', percentOwned: 99.31, percentStarted: 78.37, percentChange: -0.03 }]);
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [] })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runOwnershipSync({});
  assert.deepEqual(result, { written: 0 });
  assert.equal(fake.matching(insert('player_ownership')).length, 0);
  fake.assertClean();
});

test('runOwnershipSync: a second run on the same captured_date records success with zero rows', async (t) => {
  mockSeason(t);
  t.mock.method(espnAthleteClient, 'ownership', async () => [{ athleteId: '4431452', percentOwned: 99.31, percentStarted: 78.37, percentChange: -0.03 }]);
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 55, external_id: 4431452 }] })],
    [insert('player_ownership'), () => ({ rowCount: 0 })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runOwnershipSync({});
  assert.equal(result.written, 0);
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs[0].params[2], true);
  fake.assertClean();
});

test('runOwnershipSync: an ESPN fetch failure (null) records fetch_failed (ok=false), so the once-a-day gate stays open for the next tick to retry (formal review f3)', async (t) => {
  mockSeason(t);
  t.mock.method(espnAthleteClient, 'ownership', async () => null);
  const fake = createFakePool([
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  await assert.rejects(runOwnershipSync({}), /ESPN fetch failed/);
  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].params[2], false);
  const detail = JSON.parse(runs[0].params[3]);
  assert.equal(detail.reason, 'fetch_failed');
  assert.equal(fake.matching(/^BEGIN$/).length, 0, 'a fetch_failed run never opens a write transaction');
});

test('runOwnershipSync: stamps the run\'s UTC day into detail.day, computed once at the start of the run (#1509)', async (t) => {
  mockSeason(t);
  t.mock.method(espnAthleteClient, 'ownership', async () => [{ athleteId: '4431452', percentOwned: 99.31, percentStarted: 78.37, percentChange: -0.03 }]);
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [{ id: 55, external_id: 4431452 }] })],
    [insert('player_ownership'), (text, params) => ({ rowCount: params[0].length })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  // 23:30 US Central on the 20th is already 04:30 UTC the 21st - the input
  // that turns a local-calendar-day comparison red (fleet#1509 red-tell).
  await runOwnershipSync({ now: new Date('2026-08-20T23:30:00-05:00') });

  const runs = dataSyncRuns(fake.calls);
  const detail = JSON.parse(runs[0].params[3]);
  assert.equal(detail.day, '2026-08-21', 'the UTC day, not the local en-CA day (2026-08-20)');
});

test('runOwnershipSync: with ESPN_FANTASY_SEASON unset, asks ESPN for the NFL season the app is in, not the calendar year (#3017)', async (t) => {
  await withFantasySeasonEnv(undefined, async () => {
    mockSeason(t, 2031);
    const transport = fakeTransport(() => ({ data: fantasyPlayerInfoFixture }));
    const fake = createFakePool([
      [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [] })],
      [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
    ]).install(t);

    await runOwnershipSync({ now: new Date('2026-11-21T12:00:00Z'), transport });

    assert.equal(transport.calls.length, 1);
    assert.match(transport.calls[0].url, /\/seasons\/2031\/segments\/0\/leaguedefaults\/1$/);
    assert.equal(dataSyncRuns(fake.calls)[0].params[2], true);
  });
});

test('runOwnershipSync: ESPN_FANTASY_SEASON still overrides the season the app is in (#3017)', async (t) => {
  await withFantasySeasonEnv('2030', async () => {
    mockSeason(t, 2031);
    const transport = fakeTransport(() => ({ data: fantasyPlayerInfoFixture }));
    createFakePool([
      [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [] })],
      [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
    ]).install(t);

    await runOwnershipSync({ now: new Date('2026-11-21T12:00:00Z'), transport });

    assert.match(transport.calls[0].url, /\/seasons\/2030\/segments\/0\/leaguedefaults\/1$/);
  });
});

test('runOwnershipSync: a 404 on the season URL is a refusal, not a fetch failure: resolves, records one refused row, opens no transaction (#3017)', async (t) => {
  await withFantasySeasonEnv(undefined, async () => {
    mockSeason(t, 2027);
    const transport = fakeTransport(() => { throw httpError(404); });
    const fake = createFakePool([
      [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
    ]).install(t);

    await runOwnershipSync({ now: new Date('2027-03-01T12:00:00Z'), transport });

    const runs = dataSyncRuns(fake.calls);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].params[2], false);
    const detail = JSON.parse(runs[0].params[3]);
    assert.equal(detail.reason, 'refused');
    assert.equal(detail.refusalReason, 'season_not_open');
    assert.equal(detail.season, 2027);
    assert.equal(detail.day, '2027-03-01');
    assert.equal(fake.matching(/^BEGIN$/).length, 0, 'a refused run never opens a write transaction');
  });
});

for (const status of [403, 500]) {
  test(`runOwnershipSync: a ${status} on the season URL is still a fetch failure, never a refusal (control, #3017)`, async (t) => {
    await withFantasySeasonEnv(undefined, async () => {
      mockSeason(t);
      const transport = fakeTransport(() => { throw httpError(status); });
      const fake = createFakePool([
        [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
      ]).install(t);

      await assert.rejects(runOwnershipSync({ transport }), /ESPN fetch failed/);

      const runs = dataSyncRuns(fake.calls);
      assert.equal(runs.length, 1);
      assert.equal(runs[0].params[2], false);
      assert.equal(JSON.parse(runs[0].params[3]).reason, 'fetch_failed');
    });
  });
}

// ---------------------------------------------------------------------------
// runRosterStatusSync (#1766)
// ---------------------------------------------------------------------------

const teamRosterNygFixture = require('./fixtures/espn/team-roster-nyg.json');
const { runRosterStatusSync } = require('../modules/espnFactsSync');

const NYG_ROSTER_URL = /\/teams\/19\/roster$/;
const emptyRoster = { data: { athletes: [] } };
const forbidden = () => {
  const err = new Error('Request failed with status code 403');
  err.response = { status: 403 };
  return err;
};

/** A transport answering every team with an empty roster except NYG (the recorded fixture). */
function rosterTransport(overrides = {}) {
  return {
    get: async (url) => {
      if (NYG_ROSTER_URL.test(url)) {
        if (overrides.nyg) return overrides.nyg();
        return { data: teamRosterNygFixture };
      }
      if (overrides.others) return overrides.others();
      return emptyRoster;
    },
  };
}

/**
 * A fake pool that knows every athlete id as player id = athlete id + 1000.
 * QA f2: every OK run past this PR reaches the #1789 availability sweep,
 * which calls the REAL `liveReconcileScope` unless a test stubs it - so
 * every pre-existing test here needs a `FROM "leagues"` answer or it goes
 * down the sweep's own swallowed-failure path (a real query the fake has no
 * handler for, caught and logged, `reconcileAvailability` never reached).
 * `[]` (no live league) is enough to make that path a clean, silent no-op:
 * `liveReconcileScope` resolves `null` and the sweep skips `reconcileAvailability`
 * without ever touching the pool again.
 */
function rosterPool(t, { onInsert } = {}) {
  return createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, (text, params) => ({ rows: params[0].map((id) => ({ id: id + 1000, external_id: id })) })],
    [insert('player_nfl_roster_status'), (text, params) => {
      if (onInsert) onInsert(text, params);
      return { rowCount: params[0].length };
    }],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
    [/FROM "leagues"/, () => ({ rows: [] })],
  ]).install(t);
}

test('runRosterStatusSync: the recorded NYG roster stores Mafah as practice_squad, the offense/defense/specialTeam athletes as active and injuredReserveOrOut as reserve', async (t) => {
  let written;
  const fake = rosterPool(t, { onInsert: (text, params) => { written = params; } });

  const result = await runRosterStatusSync({ now: new Date('2026-09-29T12:00:00Z'), transport: rosterTransport() });

  assert.equal(result.results[0].teamCode, 'NYG');
  const [playerIds, teamCodes, statuses, dates] = written;
  const statusOf = (athleteId) => statuses[playerIds.indexOf(athleteId + 1000)];
  assert.equal(statusOf(4431562), 'practice_squad');
  const groups = new Map(teamRosterNygFixture.athletes.map((g) => [g.position, g.items.map((i) => Number(i.id))]));
  for (const group of ['offense', 'defense', 'specialTeam']) {
    for (const id of groups.get(group)) assert.equal(statusOf(id), 'active', `${group} ${id}`);
  }
  for (const id of groups.get('injuredReserveOrOut')) assert.equal(statusOf(id), 'reserve', `reserve ${id}`);
  assert.ok(teamCodes.every((c) => c === 'NYG'));
  assert.ok(dates.every((d) => d === '2026-09-29'));
  assert.match(fake.matching(insert('player_nfl_roster_status'))[0].text, /ON CONFLICT \("player_id", "captured_date"\) DO UPDATE/);
  assert.equal(dataSyncRuns(fake.calls)[0].params[2], true);
  fake.assertClean();
});

test('runRosterStatusSync: an athlete ESPN reports that we do not roster is skipped, not inserted', async (t) => {
  const fake = createFakePool([
    [PLAYERS_BY_EXTERNAL_ID, () => ({ rows: [] })],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
  ]).install(t);

  const result = await runRosterStatusSync({ transport: rosterTransport() });
  assert.deepEqual(result, { status: 'ok', results: [{ teamCode: 'NYG', written: 0, nflversePracticeSquad: 0, nflverseActive: 0 }] });
  assert.equal(fake.matching(insert('player_nfl_roster_status')).length, 0);
});

test('runRosterStatusSync: one team failing writes no rows for that team and does not fail the run', async (t) => {
  // NYG (the only team with athletes) fails alone; every other team answers empty.
  const fake = rosterPool(t);

  const result = await runRosterStatusSync({ transport: rosterTransport({ nyg: () => { throw forbidden(); } }) });

  assert.deepEqual(result, { status: 'ok', results: [] });
  assert.equal(fake.matching(insert('player_nfl_roster_status')).length, 0, 'the failed team wrote nothing');
  assert.equal(dataSyncRuns(fake.calls)[0].params[2], true, 'the run still records ok');
});

test('runRosterStatusSync: every team failing fails the run (fetch_failed), so the gate stays open', async (t) => {
  const fake = rosterPool(t);

  await assert.rejects(runRosterStatusSync({ transport: rosterTransport({ nyg: () => { throw forbidden(); }, others: () => { throw forbidden(); } }) }));

  const runs = dataSyncRuns(fake.calls);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].params[2], false);
  assert.equal(JSON.parse(runs[0].params[3]).reason, 'fetch_failed');
  assert.equal(fake.matching(insert('player_nfl_roster_status')).length, 0);
});

test('runRosterStatusSync: stamps the UTC day into detail.day and takes no advisory lock', async (t) => {
  const fake = rosterPool(t);
  await runRosterStatusSync({ now: new Date('2026-08-20T23:30:00-05:00'), transport: rosterTransport() });
  assert.equal(JSON.parse(dataSyncRuns(fake.calls)[0].params[3]).day, '2026-08-21');
  assert.equal(fake.matching(/pg_advisory_xact_lock/).length, 0);
});

// ---------------------------------------------------------------------------
// #1789: a full availability reconcile sweep follows an OK roster-status run
// - this job only knows each team's row count, never which players moved, so
// there is no id list to scope a targeted reconcile to.
// ---------------------------------------------------------------------------

test('runRosterStatusSync: sweeps availability once after an ok run, scoped to the lowest live current_week', async (t) => {
  const projection = require('../services/projection.service');
  let reconcileArgs = null;
  t.mock.method(projection, 'liveReconcileScope', async () => ({ season: 2026, fromWeek: 3 }));
  t.mock.method(projection, 'reconcileAvailability', async (args) => {
    reconcileArgs = args;
    return { checked: 10, updated: 1 };
  });
  rosterPool(t);

  await runRosterStatusSync({ transport: rosterTransport() });

  assert.ok(reconcileArgs, 'reconcileAvailability was called once');
  assert.equal(reconcileArgs.season, 2026);
  assert.equal(reconcileArgs.fromWeek, 3);
  assert.equal(reconcileArgs.playerIds, undefined, 'a full sweep - no id list, this job cannot know which players moved');
});

test('runRosterStatusSync: never sweeps when every team failing fails the run (fetch_failed)', async (t) => {
  const projection = require('../services/projection.service');
  let reconcileCalls = 0;
  // QA f2: `liveReconcileScope` is stubbed to resolve a REAL scope, same as
  // the positive sweep test above - if the sweep call were ever reached on
  // this failure path (moved into a `finally`, say), `reconcileAvailability`
  // below is guaranteed to fire and this test's own assertion would catch
  // it. Left unstubbed, a reached sweep would call the real
  // `liveReconcileScope`, which would either find no live league or (before
  // the `rosterPool` fix above) throw inside the fake pool - either way
  // silently skipping `reconcileAvailability` and passing for the wrong
  // reason regardless of whether the guard on failure is actually there.
  t.mock.method(projection, 'liveReconcileScope', async () => ({ season: 2026, fromWeek: 3 }));
  t.mock.method(projection, 'reconcileAvailability', async () => { reconcileCalls += 1; return { checked: 0, updated: 0 }; });
  rosterPool(t);

  await assert.rejects(
    runRosterStatusSync({ transport: rosterTransport({ nyg: () => { throw forbidden(); }, others: () => { throw forbidden(); } }) })
  );

  assert.equal(reconcileCalls, 0, 'a failed run never reaches the sweep');
});

test('runRosterStatusSync: a reconcile failure is logged and never fails the run', async (t) => {
  const projection = require('../services/projection.service');
  t.mock.method(projection, 'liveReconcileScope', async () => { throw new Error('scope read blew up'); });
  const fake = rosterPool(t);

  const result = await runRosterStatusSync({ transport: rosterTransport() });

  assert.equal(result.results[0].teamCode, 'NYG', 'the run itself still succeeds');
  assert.equal(dataSyncRuns(fake.calls)[0].params[2], true, 'still recorded ok');
});

// ---------------------------------------------------------------------------
// sharedRosterSweep (#2117): one team sweep serves the roster-status job and
// the daily player sync
// ---------------------------------------------------------------------------

const { sharedRosterSweep } = require('../modules/espnFactsSync');

/** A transport answering all 32 teams with a one-athlete roster, counting calls. */
function fullRosterTransport({ failOn } = {}) {
  const transport = {
    calls: 0,
    get: async (url) => {
      transport.calls += 1;
      const id = url.match(/\/teams\/(\d+)\/roster$/)[1];
      if (failOn && failOn(id)) throw forbidden();
      return { data: { athletes: [{ position: 'offense', items: [{ id: `9${id}`, fullName: `Player ${id}`, position: { abbreviation: 'WR' } }] }] } };
    },
  };
  return transport;
}

test('sharedRosterSweep: a full sweep is complete; a second read on the same transport makes no further ESPN call', async () => {
  const transport = fullRosterTransport();
  const first = await sharedRosterSweep({ transport });
  assert.equal(first.units.length, 32);
  assert.equal(first.complete, true);
  assert.equal(transport.calls, 32);
  assert.equal(await sharedRosterSweep({ transport }), first, 'the same sweep, not a refetch');
  assert.equal(transport.calls, 32);
});

test('sharedRosterSweep: one team failing makes the sweep incomplete (so nobody is cleared on it) without failing it', async () => {
  const transport = fullRosterTransport({ failOn: (id) => id === '19' });
  const sweep = await sharedRosterSweep({ transport });
  assert.equal(sweep.units.length, 31);
  assert.equal(sweep.complete, false);
});

test('sharedRosterSweep: a team that answers with no athletes also makes the sweep incomplete', async () => {
  const transport = { get: async (url) => (/\/teams\/19\/roster$/.test(url) ? { data: { athletes: [] } } : fullRosterTransport().get(url)) };
  const sweep = await sharedRosterSweep({ transport });
  assert.equal(sweep.units.length, 31);
  assert.equal(sweep.complete, false);
});

test('sharedRosterSweep: a failed sweep is never cached, the next read sweeps again', async () => {
  const dead = { calls: 0, get: async () => { dead.calls += 1; throw forbidden(); } };
  await assert.rejects(sharedRosterSweep({ transport: dead }), /espn-roster-sweep: .*consecutive/, 'the error names the sweep, not one job that reads it');
  const callsAfterFirst = dead.calls;
  await assert.rejects(sharedRosterSweep({ transport: dead }));
  assert.ok(dead.calls > callsAfterFirst, 'the failure was not held');
});

test('sharedRosterSweep: the sweep expires after its TTL, and concurrent reads share one in-flight sweep', async (t) => {
  const transport = fullRosterTransport();
  const [a, b] = await Promise.all([sharedRosterSweep({ transport }), sharedRosterSweep({ transport })]);
  assert.equal(a, b);
  assert.equal(transport.calls, 32, 'two concurrent readers, one sweep');
  const realNow = Date.now();
  t.mock.method(Date, 'now', () => realNow + 11 * 60 * 1000);
  const later = await sharedRosterSweep({ transport });
  assert.notEqual(later, a);
  assert.equal(transport.calls, 64);
});

test('runRosterStatusSync reads the shared sweep: a player sync sweep just before it costs the roster-status run no ESPN call', async (t) => {
  rosterPool(t);
  const transport = fullRosterTransport();
  await sharedRosterSweep({ transport });
  assert.equal(transport.calls, 32);
  await runRosterStatusSync({ transport });
  assert.equal(transport.calls, 32, 'one fetch served both jobs');
});

test('runRosterStatusSync (#2117): an athlete in a roster group we do not map has no status to record, so no row is written for him', async (t) => {
  const fake = rosterPool(t);
  const transport = {
    get: async () => ({ data: { athletes: [{ position: 'mysteryGroup', items: [{ id: '4431562' }] }, { position: 'offense', items: [{ id: '16733' }] }] } }),
  };
  await runRosterStatusSync({ transport });
  const written = fake.calls.filter((c) => insert('player_nfl_roster_status').test(c.text)).flatMap((c) => c.params[0]);
  assert.ok(written.length > 0);
  assert.ok(written.every((id) => id === 17733), 'only the mapped-group athlete (16733 + 1000) is written');
});

// ---------------------------------------------------------------------------
// #2487: nflverse's weekly roster file as a second opinion, Active -> Practice
// squad only, and never inside an elevation window its snapshot has not seen.
// ---------------------------------------------------------------------------

const nflverseSync = require('../services/nflverseSync.service');

const firstIdIn = (position) => Number(teamRosterNygFixture.athletes.find((g) => g.position === position).items[0].id);
const NYG_OFFENSE_ID = firstIdIn('offense');
const NYG_DEFENSE_ID = firstIdIn('defense');
const NYG_RESERVE_ID = firstIdIn('injuredReserveOrOut');

// No test in this file may reach the real nflverse host: the default is a failed fetch.
test.beforeEach(() => {
  test.mock.method(nflverseSync, 'fetchWeeklyRostersLastUpdated', async () => { throw new Error('offline'); });
  test.mock.method(nflverseSync, 'fetchWeeklyRostersForSeason', async () => { throw new Error('offline'); });
  test.mock.method(console, 'warn', () => {});
});
test.afterEach(() => test.mock.restoreAll());

/** nflverse rows: week 6 ACT for everyone, week 7 as `week7` maps espn id -> status. */
function weeklyRows(week7) {
  return [
    ...Object.keys(week7).map((id) => ({ week: '6', status: 'ACT', espn_id: id, team: 'NYG' })),
    ...Object.entries(week7).map(([id, status]) => ({ week: '7', status, espn_id: id, team: 'NYG' })),
  ];
}

/** Runs the NYG roster-status sync with nflverse answering `week7` at `lastUpdated`. */
async function runWithNflverse(t, { now, lastUpdated, week7, nextKickoff }) {
  nflverseSync.fetchWeeklyRostersLastUpdated.mock.mockImplementation(async () => lastUpdated);
  nflverseSync.fetchWeeklyRostersForSeason.mock.mockImplementation(async () => weeklyRows(week7));
  let written;
  createFakePool([
    [/AS "season"/, () => ({ rows: [{ season: 2026 }] })],
    [/FROM "nfl_games"/, () => ({ rows: nextKickoff ? [{ team_code: 'NYG', kickoff_at: new Date(nextKickoff) }] : [] })],
    [PLAYERS_BY_EXTERNAL_ID, (text, params) => ({ rows: params[0].map((id) => ({ id: id + 1000, external_id: id })) })],
    [insert('player_nfl_roster_status'), (text, params) => { written = params; return { rowCount: params[0].length }; }],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
    [/FROM "leagues"/, () => ({ rows: [] })],
  ]).install(t);
  const result = await runRosterStatusSync({ now: new Date(now), transport: rosterTransport() });
  const [playerIds, , statuses] = written;
  return { result, statusOf: (id) => statuses[playerIds.indexOf(id + 1000)] };
}

test('runRosterStatusSync: Jordan case - ESPN active, nflverse latest week DEV, deadline still ahead -> practice_squad', async (t) => {
  const { result, statusOf } = await runWithNflverse(t, {
    now: '2026-10-21T14:00:00Z',
    lastUpdated: '2026-10-21 08:56:32 EDT',
    week7: { [NYG_OFFENSE_ID]: 'DEV', [NYG_DEFENSE_ID]: 'ACT' },
    nextKickoff: '2026-10-25T17:00:00Z',
  });
  assert.equal(statusOf(NYG_OFFENSE_ID), 'practice_squad');
  assert.equal(statusOf(NYG_DEFENSE_ID), 'active', 'nflverse ACT changes nothing');
  assert.equal(result.results[0].nflversePracticeSquad, 1);
});

test('runRosterStatusSync: #1768 guard - past the Saturday 4pm deadline with a pre-deadline nflverse snapshot, ESPN active stands', async (t) => {
  const { statusOf } = await runWithNflverse(t, {
    now: '2026-10-24T21:00:00Z',
    lastUpdated: '2026-10-24 08:56:00 EDT',
    week7: { [NYG_OFFENSE_ID]: 'DEV' },
    nextKickoff: '2026-10-25T17:00:00Z',
  });
  assert.equal(statusOf(NYG_OFFENSE_ID), 'active');
});

test('runRosterStatusSync: a nflverse snapshot newer than the deadline overrides again', async (t) => {
  const { statusOf } = await runWithNflverse(t, {
    now: '2026-10-25T14:00:00Z',
    lastUpdated: '2026-10-25 08:56:00 EDT',
    week7: { [NYG_OFFENSE_ID]: 'DEV' },
    nextKickoff: '2026-10-25T17:00:00Z',
  });
  assert.equal(statusOf(NYG_OFFENSE_ID), 'practice_squad');
});

test('runRosterStatusSync: no next kickoff means no window, the override applies', async (t) => {
  const { statusOf } = await runWithNflverse(t, {
    now: '2026-10-24T21:00:00Z',
    lastUpdated: '2026-10-24 08:56:00 EDT',
    week7: { [NYG_OFFENSE_ID]: 'DEV' },
  });
  assert.equal(statusOf(NYG_OFFENSE_ID), 'practice_squad');
});

test('runRosterStatusSync: an ESPN reserve row is never changed by nflverse DEV', async (t) => {
  const { statusOf } = await runWithNflverse(t, {
    now: '2026-10-21T14:00:00Z',
    lastUpdated: '2026-10-21 08:56:32 EDT',
    week7: { [NYG_RESERVE_ID]: 'DEV', 4431562: 'ACT' },
    nextKickoff: '2026-10-25T17:00:00Z',
  });
  assert.equal(statusOf(NYG_RESERVE_ID), 'reserve');
  assert.equal(statusOf(4431562), 'practice_squad', 'ESPN practice squad stays');
});

test('runRosterStatusSync: a failed nflverse fetch writes ESPN statuses unchanged and the run still succeeds', async (t) => {
  let written;
  const fake = rosterPool(t, { onInsert: (text, params) => { written = params; } });
  const result = await runRosterStatusSync({ now: new Date('2026-10-21T14:00:00Z'), transport: rosterTransport() });
  const [playerIds, , statuses] = written;
  assert.equal(statuses[playerIds.indexOf(NYG_OFFENSE_ID + 1000)], 'active');
  assert.equal(result.status, 'ok');
  assert.equal(result.results[0].nflversePracticeSquad, 0);
  assert.equal(dataSyncRuns(fake.calls)[0].params[2], true);
});

test('runRosterStatusSync: an unparseable nflverse timestamp is a null snapshot', async (t) => {
  const { statusOf } = await runWithNflverse(t, {
    now: '2026-10-21T14:00:00Z',
    lastUpdated: 'yesterday-ish',
    week7: { [NYG_OFFENSE_ID]: 'DEV' },
    nextKickoff: '2026-10-25T17:00:00Z',
  });
  assert.equal(statusOf(NYG_OFFENSE_ID), 'active');
});

// ---------------------------------------------------------------------------
// #3422: an ESPN practice-squad athlete that nflverse lists ACT on another club,
// with his newest depth chart on that club inside 48 hours, reads Active there.
// ---------------------------------------------------------------------------

const KC_ROSTER_URL = /\/teams\/12\/roster$/;
const SINGLETARY_ID = 4040761;

/** KC's roster with Singletary in `group` (ESPN's document shape, #3422). */
const kcRoster = (group) => ({
  data: { athletes: [{ position: group, items: [{ id: String(SINGLETARY_ID), fullName: 'Devin Singletary' }] }] },
});

/** KC answers `kc`; every other team answers empty. */
function kcTransport(kc) {
  return { get: async (url) => (KC_ROSTER_URL.test(url) ? kc : emptyRoster) };
}

/** Runs the roster-status sync with nflverse ACT for Singletary on `actTeam` and his newest depth chart on `depthTeam` at `depthDate`.
 * `clubDate` is that club's latest capture (#3426), the day of his row unless a case says otherwise. */
async function runSingletary(t, { kc, actTeam = 'NYG', depthTeam = 'NYG', depthDate = '2026-12-15', clubDate = depthDate }) {
  const clubParams = [];
  nflverseSync.fetchWeeklyRostersLastUpdated.mock.mockImplementation(async () => '2026-12-15 08:00:00 EST');
  nflverseSync.fetchWeeklyRostersForSeason.mock.mockImplementation(async () => [
    { week: '6', status: 'ACT', espn_id: String(SINGLETARY_ID), team: actTeam },
    { week: '7', status: 'ACT', espn_id: String(SINGLETARY_ID), team: actTeam },
  ]);
  let written;
  createFakePool([
    [/AS "season"/, () => ({ rows: [{ season: 2026 }] })],
    [PLAYERS_BY_EXTERNAL_ID, (text, params) => ({ rows: params[0].map((id) => ({ id: id + 1000, external_id: id })) })],
    [/FROM "nfl_games"/, () => ({ rows: [] })],
    // #3426: the club's latest capture, read with the club's team codes as its one parameter; listed before the rule below.
    [/FROM "player_depth_chart" WHERE "team_code" = ANY\(/, (text, params) => {
      clubParams.push(params[0]);
      return { rows: params[0].map((team) => ({ team_code: team, captured_date: clubDate })) };
    }, 'client'],
    [/FROM "player_depth_chart"/, (text, params) => ({ rows: [{ player_id: params[0][0], team_code: depthTeam, captured_date: depthDate }] }), 'client'],
    [insert('player_nfl_roster_status'), (text, params) => { written = params; return { rowCount: params[0].length }; }],
    [insert('data_sync_runs'), () => ({ rows: [{ id: 1 }] })],
    [/FROM "leagues"/, () => ({ rows: [] })],
  ]).install(t);
  const result = await runRosterStatusSync({ now: new Date('2026-12-15T14:00:00Z'), transport: kcTransport(kc) });
  const [playerIds, teamCodes, statuses] = written;
  const at = playerIds.indexOf(SINGLETARY_ID + 1000);
  return { result, status: statuses[at], team: teamCodes[at], clubParams };
}

test('runRosterStatusSync (#3422): ESPN practice squad on KC, nflverse ACT on NYG, fresh NYG depth chart -> active on NYG, counted', async (t) => {
  const { result, status, team } = await runSingletary(t, { kc: kcRoster('practiceSquad') });
  assert.equal(status, 'active');
  assert.equal(team, 'NYG');
  assert.deepEqual(result.results, [{ teamCode: 'KC', written: 1, nflversePracticeSquad: 0, nflverseActive: 1 }]);
});

test('runRosterStatusSync (#3422): a depth chart on KC leaves ESPN practice squad on KC', async (t) => {
  const onKc = await runSingletary(t, { kc: kcRoster('practiceSquad'), depthTeam: 'KC' });
  assert.deepEqual([onKc.status, onKc.team], ['practice_squad', 'KC']);
  assert.equal(onKc.result.results[0].nflverseActive, 0);
});

test('runRosterStatusSync (#3422): a depth chart older than 48 hours leaves ESPN practice squad on KC', async (t) => {
  const stale = await runSingletary(t, { kc: kcRoster('practiceSquad'), depthDate: '2026-12-11' });
  assert.deepEqual([stale.status, stale.team], ['practice_squad', 'KC']);
});

test('runRosterStatusSync (#3422): an ESPN reserve row with the same nflverse and depth-chart facts is written unchanged, count 0', async (t) => {
  const { result, status, team } = await runSingletary(t, { kc: kcRoster('injuredReserveOrOut') });
  assert.deepEqual([status, team], ['reserve', 'KC']);
  assert.equal(result.results[0].nflverseActive, 0);
});

test('runRosterStatusSync (#3426): his row a day older than NYG\'s latest capture (cut after it) leaves ESPN practice squad on KC', async (t) => {
  const cut = await runSingletary(t, { kc: kcRoster('practiceSquad'), depthDate: '2026-12-14', clubDate: '2026-12-15' });
  assert.deepEqual([cut.status, cut.team], ['practice_squad', 'KC']);
  assert.equal(cut.result.results[0].nflverseActive, 0);
  assert.deepEqual(cut.clubParams, [['NYG']], 'the club read names NYG only');
});

test('runRosterStatusSync (#3426): NYG\'s latest capture also yesterday (today\'s has not run) -> active on NYG', async (t) => {
  const { result, status, team } = await runSingletary(t, { kc: kcRoster('practiceSquad'), depthDate: '2026-12-14', clubDate: '2026-12-14' });
  assert.deepEqual([status, team], ['active', 'NYG']);
  assert.equal(result.results[0].nflverseActive, 1);
});
