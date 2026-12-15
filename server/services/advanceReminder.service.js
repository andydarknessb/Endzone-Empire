const pool = require('../modules/pool');
const homeStatus = require('./homeStatus.service');
const { lastPlayoffWeek } = require('./season.service');
const { sendAlert } = require('./pushAlerts.service');

/**
 * The Advance reminder's sender (spec #3412, CONTEXT.md "Advance reminder"), run on every scheduler tick.
 *
 * First send: a League whose current week is ready to advance, to its Commissioners, while the next week's
 * first Kickoff has not passed; nothing is sent after it. A League that already holds its first send for the
 * week gets no readiness read; a Commissioner appointed after that send reaches the second send instead.
 *
 * Second send, once: 24 hours before that Kickoff, only while the League is still on the week its first send
 * named, and only if the first send came before the 24-hour window opened (a week that became ready inside
 * the window gets the first send only). In the season's last week it goes 24 hours after the first send.
 *
 * Each League is handled on its own: a failure in one is logged and the rest still run.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
// A second send is always within a fortnight of its first; older first rows are not read.
const LEDGER_WINDOW_MS = 14 * DAY_MS;
const LEAGUES_SQL = `SELECT * FROM "leagues" WHERE "season_status" != 'complete'`;

const facts = (league, send, extra = {}) => ({
  leagueId: league.id,
  ownerId: league.owner_id,
  leagueName: league.name,
  season: Number(league.current_season),
  week: Number(league.current_week),
  send,
  ...extra,
});
const endsSeason = (league) => Number(league.current_week) >= lastPlayoffWeek(league);
// The ledger's subject for a League's current week: `${leagueId}:${season}:${week}`.
const weekSubject = (league) => `${league.id}:${Number(league.current_season)}:${Number(league.current_week)}`;

// The first Kickoff of the League's next week, in ms, or null while the schedule has none.
async function nextKickoffMs(league) {
  const kickoffs = await homeStatus.loadWeekKickoffs(pool, {
    weeks: [{ season: Number(league.current_season), week: Number(league.current_week) + 1 }],
  });
  const [entry] = kickoffs.values();
  if (!entry || entry.byTeam.size === 0) return null;
  return Math.min(...[...entry.byTeam.values()].map((at) => new Date(at).getTime()));
}

function logFailure(league, err) {
  console.error('advance reminder failed for league %s:', league.id, err.message);
}

async function sendAdvanceReminders({ now }) {
  const nowMs = new Date(now).getTime();

  // The ledger's first sends with no second yet, keyed by `${leagueId}:${season}:${week}`.
  const { rows: ledger } = await pool.query(
    `SELECT "subject", "fingerprint", MIN("created_at") AS "sent_at" FROM "push_events"
     WHERE "kind" = 'advance-reminder' AND "created_at" > $1
     GROUP BY "subject", "fingerprint"`,
    [new Date(nowMs - LEDGER_WINDOW_MS)]
  );
  const firstAt = new Map();
  const secondSent = new Set();
  for (const row of ledger) {
    if (row.fingerprint === 'first') firstAt.set(row.subject, new Date(row.sent_at).getTime());
    else if (row.fingerprint === 'second') secondSent.add(row.subject);
  }

  // First sends, one League at a time: each readiness read is several queries, and a burst would hold the worker's small pool.
  const { rows: leagues } = await pool.query(LEAGUES_SQL);
  for (const league of leagues) {
    if (firstAt.has(weekSubject(league))) continue;
    try {
      const ready = await homeStatus.readyToAdvanceLeagueIds(pool, [league]);
      if (!ready.has(league.id)) continue;
      // Nothing is sent after the next week's first Kickoff, even to a Commissioner with no first row yet.
      const kickoffMs = endsSeason(league) ? null : await nextKickoffMs(league);
      if (kickoffMs != null && nowMs >= kickoffMs) continue;
      await sendAlert({ kind: 'advance-reminder', ...facts(league, 'first') });
    } catch (err) {
      logFailure(league, err);
    }
  }

  // Second sends read the Leagues again: one advanced during the first pass must not get a second for the week it left.
  const { rows: current } = await pool.query(LEAGUES_SQL);
  const byId = new Map(current.map((league) => [String(league.id), league]));
  for (const [subject, sentMs] of firstAt) {
    if (secondSent.has(subject)) continue;
    const [leagueId, season, week] = subject.split(':');
    const league = byId.get(leagueId);
    // Still on the week the first send named: an advance since then ends its second send.
    if (!league || Number(league.current_season) !== Number(season) || Number(league.current_week) !== Number(week)) continue;
    try {
      if (endsSeason(league)) {
        if (nowMs >= sentMs + DAY_MS) await sendAlert({ kind: 'advance-reminder', ...facts(league, 'second', { endsSeason: true }) });
        continue;
      }
      const kickoffMs = await nextKickoffMs(league);
      if (kickoffMs == null) continue;
      const opensMs = kickoffMs - DAY_MS;
      if (sentMs < opensMs && nowMs >= opensMs && nowMs < kickoffMs) {
        await sendAlert({ kind: 'advance-reminder', ...facts(league, 'second', { kickoffAt: new Date(kickoffMs) }) });
      }
    } catch (err) {
      logFailure(league, err);
    }
  }
}

module.exports = { sendAdvanceReminders };
