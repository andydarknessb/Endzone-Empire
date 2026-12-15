const pool = require('../modules/pool');
const homeStatus = require('./homeStatus.service');
const { lastPlayoffWeek } = require('./season.service');
const { sendAlert } = require('./pushAlerts.service');

/**
 * The Advance reminder's sender (spec #3412, CONTEXT.md "Advance reminder"), run on every scheduler tick.
 *
 * First send: a League whose current week is ready to advance (homeStatus's readiness read), to its
 * Commissioners. The once rule keeps a repeat to nothing, so every tick may ask.
 *
 * Second send, once: 24 hours before the next week's first Kickoff, only while the League is still on
 * the week its first send named and only if that first send came before the 24-hour window opened (a
 * week that became ready inside the window gets the first send only). In the season's last week it
 * goes 24 hours after the first send instead.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
// A second send is always within a fortnight of its first; older first rows are not read.
const LEDGER_WINDOW_MS = 14 * DAY_MS;

const facts = (league, send, extra = {}) => ({
  leagueId: league.id,
  ownerId: league.owner_id,
  leagueName: league.name,
  season: Number(league.current_season),
  week: Number(league.current_week),
  send,
  ...extra,
});

async function sendAdvanceReminders({ now }, db = pool) {
  const nowMs = new Date(now).getTime();
  const { rows: leagues } = await db.query(`SELECT * FROM "leagues" WHERE "season_status" != 'complete'`);

  // One League at a time: each readiness read is several queries, and a burst of them would hold the worker's small pool.
  for (const league of leagues) {
    const ready = await homeStatus.readyToAdvanceLeagueIds(db, [league]);
    if (ready.has(league.id)) await sendAlert({ kind: 'advance-reminder', ...facts(league, 'first') });
  }

  // The ledger's first sends with no second yet, keyed by `${leagueId}:${season}:${week}`.
  const { rows: ledger } = await db.query(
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

  const byId = new Map(leagues.map((league) => [String(league.id), league]));
  const waiting = [];
  for (const [subject, sentMs] of firstAt) {
    if (secondSent.has(subject)) continue;
    const [leagueId, season, week] = subject.split(':');
    const league = byId.get(leagueId);
    // Still on the week the first send named: an advance since then ends its second send.
    if (!league || Number(league.current_season) !== Number(season) || Number(league.current_week) !== Number(week)) continue;
    waiting.push({ league, sentMs, endsSeason: Number(week) >= lastPlayoffWeek(league) });
  }

  const regular = waiting.filter((w) => !w.endsSeason);
  const kickoffs = await homeStatus.loadWeekKickoffs(db, {
    weeks: regular.map(({ league }) => ({ season: Number(league.current_season), week: Number(league.current_week) + 1 })),
  });

  for (const { league, sentMs, endsSeason } of waiting) {
    if (endsSeason) {
      if (nowMs >= sentMs + DAY_MS) await sendAlert({ kind: 'advance-reminder', ...facts(league, 'second', { endsSeason }) });
      continue;
    }
    // Every requested week has an entry (weekKey is `${season}:${week}`); no Kickoff leaves the minimum at Infinity, which sends nothing.
    const { byTeam } = kickoffs.get(`${Number(league.current_season)}:${Number(league.current_week) + 1}`);
    const kickoffMs = Math.min(...[...byTeam.values()].map((at) => new Date(at).getTime()));
    const opensMs = kickoffMs - DAY_MS;
    if (sentMs < opensMs && nowMs >= opensMs && nowMs < kickoffMs) {
      await sendAlert({ kind: 'advance-reminder', ...facts(league, 'second', { endsSeason, kickoffAt: new Date(kickoffMs) }) });
    }
  }
}

module.exports = { sendAdvanceReminders };
