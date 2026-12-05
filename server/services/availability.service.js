/**
 * The Availability module (CONTEXT.md, Availability): which state a Player is in
 * for one Team in one League, which hold applies, and when he clears. The roster
 * gate, the Players page and the waiver claim checks all read this one answer, so
 * the four holds are read in one place and cannot drift apart:
 *
 *   waiverRow  an unexpired waiver_players row (a drop, or the kickoff tick's row)
 *   claim      a pending Waiver claim on him
 *   blanket    the post-draft window (leagues.waivers_clear_at), while he is unrostered
 *   kickoff    his NFL team has kicked off this week and the week clear has not passed
 *              (the Lineup lock's own team predicate, kickedOffTeams, bounded by the
 *              week clear the roster gate always bounded it by)
 *
 * A Player is given as an id, and for a read that matches his whole identity set,
 * as `ids`. Every read takes the client it runs on, so the gate can ask inside its
 * transaction.
 */
const { kickedOffTeams, weekLastKickoff } = require('./lineup.service');
const { normalizeNflTeam } = require('./nflTeam');
const { DraftError } = require('./draftError');

const STATE = Object.freeze({
  MY_TEAM: 'my_team',
  ROSTERED: 'rostered',
  WAIVERS: 'waivers',
  FREE_AGENT: 'free_agent',
});

const HOLD = Object.freeze({
  WAIVER_ROW: 'waiverRow',
  CLAIM: 'claim',
  BLANKET: 'blanket',
  KICKOFF: 'kickoff',
});

const NO_KICKOFF = Object.freeze({ teams: new Set(), clearAt: null });

// The latest of some clear times, as the value it was given (a Date, or the row's own
// timestamp as the database returned it); null when there are none.
function latestOf(clears) {
  if (clears.length === 0) return null;
  return clears.reduce((latest, at) => (new Date(at).getTime() > new Date(latest).getTime() ? at : latest));
}

/**
 * The kickoff hold for the League's live week. `teams` are the normalised NFL teams
 * that have kicked off and whose hold has not cleared; `clearAt` is the week clear
 * (the week's last kickoff plus waiver_period_hours), or null when the week has no
 * schedule to clear from. Past the clear, `teams` is empty: no kickoff holds anyone.
 */
async function kickoffHold(client, { league, now = new Date() }) {
  // ADR 0043: a League still drafting has no kickoff hold (the roster gate asks only once the draft is complete).
  if (league.draft_status !== 'complete') return NO_KICKOFF;
  if (league.current_season == null || league.current_week == null) return NO_KICKOFF;
  const season = league.current_season;
  const week = league.current_week;
  const kicked = await kickedOffTeams(client, { season, week, now });
  if (kicked.size === 0) return NO_KICKOFF;
  const lastKickoff = await weekLastKickoff(client, { season, week });
  if (!lastKickoff) return { teams: kicked, clearAt: null };
  if (!Number.isFinite(league.waiver_period_hours)) {
    throw new DraftError(500, 'roster gate cannot read the waiver period; refusing', 'ROSTER_GATE_INDETERMINATE');
  }
  const clearAt = new Date(lastKickoff.getTime() + league.waiver_period_hours * 60 * 60 * 1000);
  if (now.getTime() >= clearAt.getTime()) return { teams: new Set(), clearAt };
  return { teams: kicked, clearAt };
}

/**
 * Each Player's Availability for one Team in one League. `players` is
 * `[{ id, ids }]`, `ids` his identity set (default `[id]`). Returns a Map keyed by
 * `id` of `{ state, clearAt, holds }`:
 *
 *   state    one of STATE
 *   clearAt  the Clear time when he is on waivers: the latest clear of the holds
 *            that have one (a claim alone has none, so null)
 *   holds    the holds that apply, in HOLD order
 *
 * The holds are read whatever the roster, so the gate can ask a Player another Team
 * holds; only the blanket window holds an unrostered Player alone. `kickoff` reuses a
 * kickoffHold read the caller already made.
 */
async function availabilityFor(client, { league, teamId, players, now = new Date(), kickoff = null }) {
  const answers = new Map();
  const list = players.map(({ id, ids }) => ({ id, ids: ids && ids.length ? ids : [id] }));
  if (list.length === 0) return answers;
  const ids = [...new Set(list.flatMap((player) => player.ids))];

  const rosterResult = await client.query(
    `SELECT "team_id", "player_id" FROM "team_players"
     WHERE "league_id" = $1 AND "player_id" = ANY($2)`,
    [league.id, ids]
  );
  const holdResult = await client.query(
    `SELECT "player_id", "available_at", FALSE AS "claim" FROM "waiver_players"
     WHERE "league_id" = $1 AND "player_id" = ANY($2) AND "available_at" > $3
     UNION ALL
     SELECT "player_id", NULL AS "available_at", TRUE AS "claim" FROM "waiver_claims"
     WHERE "league_id" = $1 AND "player_id" = ANY($2) AND "status" = 'pending'`,
    [league.id, ids, now]
  );

  const kick = kickoff || await kickoffHold(client, { league, now });
  const nflTeamById = new Map();
  if (kick.teams.size > 0) {
    const playerResult = await client.query(
      `SELECT "id", "nfl_team" FROM "players" WHERE "id" = ANY($1)`,
      [ids]
    );
    for (const row of playerResult.rows) nflTeamById.set(row.id, normalizeNflTeam(row.nfl_team));
  }

  const rosterTeamById = new Map(rosterResult.rows.map((row) => [row.player_id, row.team_id]));
  // A pending claim has no clear time of its own (its row's available_at is null).
  const rowClearById = new Map();
  const claimedIds = new Set();
  for (const row of holdResult.rows) {
    if (row.claim || row.available_at == null) claimedIds.add(row.player_id);
    else rowClearById.set(row.player_id, row.available_at);
  }
  const blanketAt = league.waivers_clear_at && new Date(league.waivers_clear_at) > now
    ? league.waivers_clear_at
    : null;

  for (const { id, ids: identities } of list) {
    const rosterTeamId = identities.map((pid) => rosterTeamById.get(pid)).find((team) => team !== undefined);
    const rostered = rosterTeamId !== undefined;
    const holds = [];
    const clears = [];

    const rowClears = identities.filter((pid) => rowClearById.has(pid)).map((pid) => rowClearById.get(pid));
    if (rowClears.length > 0) {
      holds.push(HOLD.WAIVER_ROW);
      clears.push(...rowClears);
    }
    if (identities.some((pid) => claimedIds.has(pid))) holds.push(HOLD.CLAIM);
    if (!rostered && blanketAt) {
      holds.push(HOLD.BLANKET);
      clears.push(blanketAt);
    }
    const kickedOff = kick.teams.size > 0
      && identities.some((pid) => kick.teams.has(nflTeamById.get(pid)));
    if (kickedOff) {
      holds.push(HOLD.KICKOFF);
      if (kick.clearAt) clears.push(kick.clearAt);
    }

    let state;
    if (rostered) state = rosterTeamId === teamId ? STATE.MY_TEAM : STATE.ROSTERED;
    else state = holds.length > 0 ? STATE.WAIVERS : STATE.FREE_AGENT;
    answers.set(id, { state, clearAt: state === STATE.WAIVERS ? latestOf(clears) : null, holds });
  }
  return answers;
}

/**
 * Labels each Players-list row with its Availability (`row.availability`): `{ state }`,
 * or `{ state: 'waivers', availableAt }` where availableAt is the Clear time. A row's
 * `identity_ids` is its identity set (his own id alone when absent).
 */
async function attachAvailability(client, players, { league, teamId, kickoff = null }) {
  if (players.length === 0) return;
  const answers = await availabilityFor(client, {
    league,
    teamId,
    kickoff,
    players: players.map((player) => ({ id: player.id, ids: player.identity_ids || [player.id] })),
  });
  for (const player of players) {
    const answer = answers.get(player.id);
    // A claim alone has no Clear time: the label leaves availableAt unset, as it always did.
    player.availability = answer.state === STATE.WAIVERS
      ? { state: STATE.WAIVERS, availableAt: answer.clearAt ?? undefined }
      : { state: answer.state };
  }
}

/**
 * The Clear time of a pending claim's Player as one SQL expression, for the readers
 * that cannot ask availabilityFor per claim (the Waivers route, the Home status read):
 * latestOf over his own unexpired waiver row and the League's blanket window while
 * he is unrostered, else null (a rostered Player has no Clear time). The kickoff hold
 * reaches a claim through its row (submitClaim and the kickoff tick write it). Readers
 * join leagues, and LEFT JOIN waiver_players and team_players on the claim's league and player.
 */
const CLEAR_TIME_SQL = `CASE WHEN "team_players"."player_id" IS NULL THEN GREATEST(
  CASE WHEN "waiver_players"."available_at" > now() THEN "waiver_players"."available_at" END,
  CASE WHEN "leagues"."waivers_clear_at" > now() THEN "leagues"."waivers_clear_at" END
) END`;

module.exports = { STATE, HOLD, kickoffHold, availabilityFor, attachAvailability, CLEAR_TIME_SQL };
