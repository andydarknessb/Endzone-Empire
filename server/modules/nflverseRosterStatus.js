'use strict';

/**
 * nflverse's weekly roster file as a second opinion on ESPN's roster status
 * (#2487 and #3422, ADR 0041 amendments). Two changes and no others. ESPN Active
 * -> Practice squad (#2487): ESPN's roster doc keeps a practice-squad player in
 * `offense` after a gameday elevation reverts, and nflverse's latest week lists
 * him `DEV`; never inside an elevation window its snapshot has not seen (#1768).
 * ESPN Practice squad -> Active on the club nflverse lists him `ACT` on (#3422),
 * when his newest depth chart is on that club within 48 hours and dated the day of that club's latest capture
 * (#3426). Pure: the fetch
 * and the kickoff lookup live in espnFactsSync.
 */

const { normalizeNflTeam } = require('../services/nflTeam');

const ELEVATION_DEADLINE_HOUR_ET = 16;
const ET_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const ET_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' });

/** `last_updated` ("YYYY-MM-DD HH:MM:SS EDT|EST", as timestamp.json writes it) as an instant, or null. */
function parseLastUpdated(text) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) (EDT|EST)$/.exec(String(text).trim());
  if (!m) return null;
  const date = new Date(`${m[1]}T${m[2]}${m[3] === 'EDT' ? '-04:00' : '-05:00'}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `espnId|team` for one athlete on one canonical team: a DEV row counts only for the team ESPN has him on, so a
 * player signed off another club's practice squad is not overridden while nflverse still lists the old club. */
const practiceSquadKey = (espnId, team) => `${Number(espnId)}|${team}`;

/** The rows at the file's latest week. */
function latestWeekRows(rows) {
  const week = (r) => Number(r.week);
  const latest = rows.reduce((max, r) => (week(r) > max ? week(r) : max), -Infinity);
  return rows.filter((r) => week(r) === latest);
}

/** `practiceSquadKey`s of the athletes nflverse lists `DEV` at the file's latest week. */
function latestWeekPracticeSquadIds(rows) {
  const ids = new Set();
  for (const r of latestWeekRows(rows)) {
    if (r.status === 'DEV' && r.espn_id) ids.add(practiceSquadKey(r.espn_id, normalizeNflTeam(r.team)));
  }
  return ids;
}

/** `espnId` (number) -> canonical club, for each athlete nflverse lists `ACT` at the file's latest week. */
function latestWeekActiveTeams(rows) {
  const teams = new Map();
  for (const r of latestWeekRows(rows)) {
    const club = normalizeNflTeam(r.team);
    if (r.status === 'ACT' && r.espn_id && club) teams.set(Number(r.espn_id), club);
  }
  return teams;
}

/** The instant of `hour`:00 America/New_York on ET calendar day `ymd` (DST-correct). */
function etInstant(ymd, hour) {
  for (const offset of [4, 5]) {
    const instant = new Date(`${ymd}T${String(hour + offset).padStart(2, '0')}:00:00Z`);
    if (Number(ET_HOUR.format(instant)) === hour) return instant;
  }
  throw new Error(`no America/New_York instant for ${ymd} ${hour}:00`);
}

/** 16:00 ET on the ET day before the ET date of `kickoff`: when elevations for that game lock. */
function elevationDeadline(kickoff) {
  const [y, m, d] = ET_DATE.format(kickoff).split('-').map(Number);
  const dayBefore = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return etInstant(dayBefore, ELEVATION_DEADLINE_HOUR_ET);
}

/**
 * True when ESPN's Active for `athleteId` on `teamCode` should read Practice
 * squad. `snapshot` is `{ practiceSquadIds, updatedAt, nextKickoffByTeam }`
 * (null when nflverse could not be read: never an override).
 */
function nflverseSaysPracticeSquad(snapshot, { athleteId, teamCode, now }) {
  if (!snapshot || !snapshot.practiceSquadIds.has(practiceSquadKey(athleteId, teamCode))) return false;
  const kickoff = snapshot.nextKickoffByTeam.get(teamCode);
  if (!kickoff) return true;
  const deadline = elevationDeadline(kickoff);
  return !(now >= deadline && snapshot.updatedAt < deadline);
}

const DEPTH_CHART_WINDOW_MS = 48 * 60 * 60 * 1000;

/** The club nflverse lists `athleteId` `ACT` on at the latest week when that is not `teamCode`, else null. */
function nflverseActiveElsewhere(snapshot, { athleteId, teamCode }) {
  if (!snapshot) return null;
  const own = normalizeNflTeam(teamCode);
  const club = snapshot.activeTeamById.get(Number(athleteId));
  // A latest-week DEV row on his ESPN club is nflverse agreeing with ESPN: ESPN's practice-squad row stands.
  if (!club || club === own || snapshot.practiceSquadIds.has(practiceSquadKey(athleteId, own))) return null;
  return club;
}

/**
 * The club ESPN's practice-squad row for `athleteId` reads as Active on (#3422), or null when ESPN's row stands.
 * All four must hold: nflverse lists him `ACT` at the latest week on a club other than `teamCode`, his newest
 * `depthChart` row (`{ teamCode, capturedDate, clubCapturedDate }`, `YYYY-MM-DD`) is on that club, that row is inside
 * 48 hours, and it is dated `clubCapturedDate`, that club's latest capture (not checked when that is omitted).
 * `snapshot` is `{ activeTeamById, practiceSquadIds }` (null when nflverse could not be read).
 */
function nflverseSaysActiveElsewhere(snapshot, { athleteId, teamCode, depthChart, now }) {
  const club = nflverseActiveElsewhere(snapshot, { athleteId, teamCode });
  if (!club || !depthChart || normalizeNflTeam(depthChart.teamCode) !== club) return null;
  // shortcut: depth charts are one row per calendar day, so the row counts from the local day the 48-hour window opens, upgrade when they gain a timestamp
  const windowOpens = new Date(now.getTime() - DEPTH_CHART_WINDOW_MS).toLocaleDateString('en-CA');
  if (depthChart.capturedDate < windowOpens) return null;
  // #3426: a cut player's last row stays newest, so it must be dated the day the club's latest capture was (absent: #3422's rule).
  if (depthChart.clubCapturedDate !== undefined && depthChart.clubCapturedDate !== depthChart.capturedDate) return null;
  return club;
}

module.exports = {
  parseLastUpdated,
  latestWeekPracticeSquadIds,
  latestWeekActiveTeams,
  elevationDeadline,
  nflverseSaysPracticeSquad,
  nflverseActiveElsewhere,
  nflverseSaysActiveElsewhere,
};
