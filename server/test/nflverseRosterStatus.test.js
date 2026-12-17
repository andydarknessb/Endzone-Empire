const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseLastUpdated,
  latestWeekPracticeSquadIds,
  latestWeekActiveTeams,
  elevationDeadline,
  nflverseSaysPracticeSquad,
  nflverseSaysActiveElsewhere,
} = require('../modules/nflverseRosterStatus');

test('parseLastUpdated reads EDT and EST wall clocks, anything else is null', () => {
  assert.equal(parseLastUpdated('2026-10-21 08:56:32 EDT').toISOString(), '2026-10-21T12:56:32.000Z');
  assert.equal(parseLastUpdated('2026-12-01 08:56:32 EST').toISOString(), '2026-12-01T13:56:32.000Z');
  assert.equal(parseLastUpdated('garbage'), null);
  assert.equal(parseLastUpdated('2026-10-21 08:56:32 PST'), null);
});

test('latestWeekPracticeSquadIds keeps DEV rows at the max week only', () => {
  const rows = [
    { week: '6', status: 'DEV', espn_id: '1', team: 'HOU' },
    { week: '7', status: 'DEV', espn_id: '2', team: 'HOU' },
    { week: '7', status: 'ACT', espn_id: '3', team: 'HOU' },
    { week: '7', status: 'DEV', espn_id: '', team: 'HOU' },
    { week: '7', status: 'DEV', espn_id: '4', team: 'LA' },
  ];
  assert.deepEqual([...latestWeekPracticeSquadIds(rows)], ['2|HOU', '4|LAR']);
});

test('nflverseSaysPracticeSquad: a DEV row counts only on the team ESPN has him on', () => {
  const snapshot = { practiceSquadIds: latestWeekPracticeSquadIds([{ week: '7', status: 'DEV', espn_id: '9', team: 'PIT' }]), updatedAt: new Date('2026-10-21T12:56:32Z'), nextKickoffByTeam: new Map() };
  const now = new Date('2026-10-21T14:00:00Z');
  assert.equal(nflverseSaysPracticeSquad(snapshot, { athleteId: 9, teamCode: 'PIT', now }), true);
  assert.equal(nflverseSaysPracticeSquad(snapshot, { athleteId: 9, teamCode: 'NYG', now }), false, 'signed off the PIT practice squad onto NYG: ESPN stands');
});

// #3422: ESPN practice squad on club A, nflverse ACT on club B at the latest week, and the depth chart as tiebreaker.
const NOW_3422 = new Date('2026-12-15T14:00:00Z');
const activeSnapshot = (rows) => ({ activeTeamById: latestWeekActiveTeams(rows), practiceSquadIds: latestWeekPracticeSquadIds(rows) });
const depthChart = (teamCode, capturedDate = '2026-12-15') => ({ teamCode, capturedDate });

test('nflverseSaysActiveElsewhere (#3422) (a): ACT on NYG at the latest week and a fresh NYG depth chart -> Active on NYG', () => {
  const snapshot = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'NYG' }]);
  assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: depthChart('NYG'), now: NOW_3422 }), 'NYG');
});

test('nflverseSaysActiveElsewhere (#3422) (b): a depth chart on KC, missing, or older than 48 hours leaves ESPN standing', () => {
  const snapshot = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'NYG' }]);
  for (const chart of [depthChart('KC'), null, depthChart('NYG', '2026-12-11')]) {
    assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: chart, now: NOW_3422 }), null, JSON.stringify(chart));
  }
});

test('nflverseSaysActiveElsewhere (#3422) (c): ACT elsewhere only at an earlier week, DEV on KC at the latest -> ESPN standing', () => {
  const snapshot = activeSnapshot([
    { week: '6', status: 'ACT', espn_id: '9', team: 'NYG' },
    { week: '7', status: 'DEV', espn_id: '9', team: 'KC' },
  ]);
  assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: depthChart('NYG'), now: NOW_3422 }), null);
});

test('nflverseSaysActiveElsewhere (#3422) (d): a null nflverse snapshot leaves ESPN standing', () => {
  assert.equal(nflverseSaysActiveElsewhere(null, { athleteId: 9, teamCode: 'KC', depthChart: depthChart('NYG'), now: NOW_3422 }), null);
});

test('nflverseSaysActiveElsewhere (#3422) (e): WSH and WAS are one club in either source', () => {
  const sameClub = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'WSH' }]);
  assert.equal(nflverseSaysActiveElsewhere(sameClub, { athleteId: 9, teamCode: 'WAS', depthChart: depthChart('WAS'), now: NOW_3422 }), null);
  const elsewhere = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'WAS' }]);
  assert.equal(nflverseSaysActiveElsewhere(elsewhere, { athleteId: 9, teamCode: 'KC', depthChart: depthChart('WSH'), now: NOW_3422 }), 'WAS');
});

test('nflverseSaysActiveElsewhere (#3422): the 48-hour window opens on the local day two days before now (day edges)', () => {
  // Pins DEPTH_CHART_WINDOW_MS: at now = 2026-12-15 14:00Z the window opens on 2026-12-13, so 12-13 counts and 12-12 does not.
  const snapshot = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'NYG' }]);
  const decide = (capturedDate) => nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: depthChart('NYG', capturedDate), now: NOW_3422 });
  assert.equal(decide('2026-12-13'), 'NYG', 'two days back is inside the window');
  assert.equal(decide('2026-12-12'), null, 'three days back is outside it');
});

test('nflverseSaysActiveElsewhere (#3422) (f): a latest-week DEV row on his ESPN club, beside an ACT row elsewhere -> ESPN standing', () => {
  const snapshot = activeSnapshot([
    { week: '7', status: 'ACT', espn_id: '9', team: 'NYG' },
    { week: '7', status: 'DEV', espn_id: '9', team: 'KC' },
  ]);
  assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: depthChart('NYG'), now: NOW_3422 }), null);
});

// #3426 (condition 4): his newest row must be dated the same day as club B's latest capture (`clubCapturedDate`).
const chartWithClub = (teamCode, capturedDate, clubCapturedDate) => ({ teamCode, capturedDate, clubCapturedDate });

test('nflverseSaysActiveElsewhere (#3426) (a): his row a day older than NYG\'s latest capture (a cut after the last capture) -> ESPN standing', () => {
  const snapshot = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'NYG' }]);
  const chart = chartWithClub('NYG', '2026-12-14', '2026-12-15');
  assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: chart, now: NOW_3422 }), null);
});

test('nflverseSaysActiveElsewhere (#3426) (b): his row dated the same day as NYG\'s latest capture -> Active on NYG', () => {
  const snapshot = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'NYG' }]);
  const chart = chartWithClub('NYG', '2026-12-15', '2026-12-15');
  assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: chart, now: NOW_3422 }), 'NYG');
});

test('nflverseSaysActiveElsewhere (#3426) (c): NYG\'s latest capture is also yesterday (today\'s has not run) -> Active on NYG', () => {
  const snapshot = activeSnapshot([{ week: '7', status: 'ACT', espn_id: '9', team: 'NYG' }]);
  const chart = chartWithClub('NYG', '2026-12-14', '2026-12-14');
  assert.equal(nflverseSaysActiveElsewhere(snapshot, { athleteId: 9, teamCode: 'KC', depthChart: chart, now: NOW_3422 }), 'NYG');
});

test('elevationDeadline: 4pm ET the day before the kickoff ET date, DST-correct', () => {
  assert.equal(elevationDeadline(new Date('2026-11-01T18:00:00Z')).toISOString(), '2026-10-31T20:00:00.000Z');
  assert.equal(elevationDeadline(new Date('2026-10-25T17:00:00Z')).toISOString(), '2026-10-24T20:00:00.000Z');
  // Thursday 8:15pm EDT Oct 28 is ET date Oct 28 (UTC says Oct 29).
  assert.equal(elevationDeadline(new Date('2026-10-29T00:15:00Z')).toISOString(), '2026-10-27T20:00:00.000Z');
  // Winter: a deadline in EST is 21:00Z.
  assert.equal(elevationDeadline(new Date('2026-11-08T18:00:00Z')).toISOString(), '2026-11-07T21:00:00.000Z');
});
