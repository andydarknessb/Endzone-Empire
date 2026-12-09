const pool = require('../modules/pool');
const { withTransaction } = require('../modules/withTransaction');
// DEFAULT_ROSTER_SLOTS lives in a pure leaf (no load-time require) so the client
// parity test can read it without pulling pg into jsdom (#677); re-exported below
// so every existing consumer resolves the identical reference unchanged.
const { DEFAULT_ROSTER_SLOTS } = require('./rosterSlots');
const { isPickemOnly, PICKEM_ONLY_MESSAGE } = require('./leagueType');
const { requireMember } = require('./leagueMembership.service');
const { computeByeWeeks } = require('./bye.service');
const { injuryDesignationName, isValidStash } = require('./irPolicy.service');
const { normalizeNflTeam } = require('./nflTeam');
const { gameStateFor } = require('./gameState');
const { nflRosterStatusColumn } = require('./nflRosterStatus');
const { getVegasOddsProvider, impliedTeamPoints } = require('./vegasOdds.provider');
const { isIndoorGame, isWeatherFresh } = require('./nwsWeather.service');
const { round2 } = require('./scoringRules');

class LineupError extends Error {
  constructor(statusCode, message, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const BENCH = 'BENCH';
const IR = 'IR';
const BEST_BALL_MANAGED_SLOTS = new Set([BENCH, IR]);

// Group keys usable in a slot's eligiblePositions alongside literal position
// codes (e.g. a "DP" slot's eligiblePositions might be ['DL','LB','DB']) —
// expands to every specific defensive position Tank01 reports in that group.
// Players keep their specific position (e.g. 'CB') for display; slots
// configure eligibility at the group level.
const POSITION_GROUPS = {
  DL: ['DL', 'DE', 'DT', 'NT'],
  LB: ['LB', 'ILB', 'OLB'],
  DB: ['DB', 'CB', 'S', 'FS', 'SS'],
};

/** A slot's eligiblePositions, with any group key (DL/LB/DB) expanded to its member positions. */
function expandEligibility(eligiblePositions) {
  const out = new Set();
  for (const p of eligiblePositions || []) {
    if (POSITION_GROUPS[p]) POSITION_GROUPS[p].forEach((m) => out.add(m));
    else out.add(p);
  }
  return out;
}

// A roster template's non-starting slots hold anyone, so they never widen the
// rosterable set (ADR 0045 / CONTEXT.md's Rosterable position). TAXI is not a
// slot key this codebase has today, but the ADR names it alongside BENCH/IR,
// so it's ignored defensively should a template ever carry one.
const NON_STARTING_SLOT_KEYS = new Set([BENCH, IR, 'TAXI']);

/**
 * ADR 0045 / CONTEXT.md's Rosterable position: the union of every STARTING
 * slot's eligible positions in a league's roster template, group keys (DL,
 * LB, DB) expanded through the same `expandEligibility` slot validation
 * already uses - no second position-group table on the server.
 *
 * Returns `null` - no gate; every canonical position is rosterable - for a
 * league with no roster template or an empty one, the same treatment a
 * player-pool query with no league id gets.
 */
function rosterablePositions(league) {
  let rosterSlots = league ? league.roster_slots : null;
  if (typeof rosterSlots === 'string') {
    try { rosterSlots = JSON.parse(rosterSlots); } catch { rosterSlots = null; }
  }
  if (!Array.isArray(rosterSlots) || rosterSlots.length === 0) return null;
  const out = new Set();
  for (const slot of rosterSlots) {
    if (!slot || NON_STARTING_SLOT_KEYS.has(slot.key)) continue;
    // A count-0 row seats nobody - the same treatment the Optimizer's slot
    // expansion and the lineup cap (count as the max) already
    // give it - so it contributes nothing to the rosterable set (formal
    // review f1). A template that is every-row count-0 falls through to
    // out.size === 0 below, the same no-gate path an empty template gets.
    if (!(Number(slot.count) > 0)) continue;
    expandEligibility(slot.eligiblePositions).forEach((p) => out.add(p));
  }
  return out.size > 0 ? out : null;
}

/**
 * Pure: may a player of this position sit in this named slot? BENCH/IR take
 * anyone. rosterSlots defaults to the standard 7-slot shape so existing
 * 2-arg call sites (and tests) keep working unchanged against it.
 */
function slotEligible(slotKey, position, rosterSlots = DEFAULT_ROSTER_SLOTS) {
  if (slotKey === BENCH || slotKey === IR) return true;
  const slot = rosterSlots.find((s) => s.key === slotKey);
  if (!slot) return false;
  return expandEligibility(slot.eligiblePositions).has(position);
}

/**
 * Normalize a league row's roster/lineup configuration (jsonb columns arrive
 * as objects from pg, but tolerate strings for safety).
 */
function parseLineupSettings(league) {
  const parse = (value, fallback) => {
    if (value == null) return fallback;
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return fallback; }
    }
    return value;
  };
  return {
    rosterSlots: parse(league.roster_slots, DEFAULT_ROSTER_SLOTS),
    positionCaps: parse(league.position_caps, {}),
    benchSlots: Number.isInteger(league.bench_slots) ? league.bench_slots : 5,
    irSlots: Number.isInteger(league.ir_slots) ? league.ir_slots : 1,
  };
}

/**
 * Pure: validate a full lineup against league settings.
 * entries: [{ playerId, position, slot }]. Returns an array of error strings
 * (empty when valid). Starting slots, BENCH, and IR are all capped — total
 * roster size is enforced as starters + bench + IR by construction.
 *
 * `baseline` (optional): the same lineup's entries as they stood BEFORE the
 * save under validation. When given, a slot's cap is enforced as "no worse
 * than baseline" rather than absolutely — see the comment at the cap check.
 *
 * `spent` (optional): `spentStartingSlots` rows, [{ slot }]. Each occupies a
 * seat of its starting slot in the counts and nothing more: a spent row is a
 * record, not a placement, so it faces no eligibility check (its player's
 * position may have been reclassified since the week was played) and a slot
 * key the league's shape no longer knows is ignored rather than an error —
 * an immovable row must never be able to refuse every save.
 */
function validateLineup(entries, { rosterSlots = DEFAULT_ROSTER_SLOTS, benchSlots = 5, irSlots = 1, baseline = null, spent = null } = {}) {
  const errors = [];
  const counts = {};
  const slotByKey = new Map(rosterSlots.map((s) => [s.key, s]));
  for (const row of spent || []) {
    if (slotByKey.has(row.slot)) counts[row.slot] = (counts[row.slot] || 0) + 1;
  }
  for (const entry of entries) {
    const slot = entry.slot;
    if (slot !== BENCH && slot !== IR && !slotByKey.has(slot)) {
      errors.push(`unknown slot "${slot}"`);
      continue;
    }
    if (!slotEligible(slot, entry.position, rosterSlots)) {
      errors.push(`a ${entry.position} cannot start at ${slot}`);
      continue;
    }
    counts[slot] = (counts[slot] || 0) + 1;
  }
  // A save is refused for overflow it CREATES, never for overflow it merely
  // inherits. A roster can hold more players than its fillable slots can
  // seat (a draft that took six QBs and no TE leaves seven players for a
  // six-slot bench), and with an absolute cap every such lineup rejects
  // every save, wedging the team permanently: the manager cannot even make
  // the moves or the drops that would dig them out. So when the caller
  // supplies the pre-save `baseline` entries, BENCH and IR caps are forgiven
  // up to the overflow that already stood there; a save that leaves them no
  // worse is legal, and one that worsens them still refuses with the same
  // message. Forgiveness covers ONLY the seats that never score. A STARTING
  // slot's cap stays absolute even against a baseline that overflows it:
  // every non-BENCH/IR row scores, so tolerating an inherited second QB
  // would turn a loud, correctable state into silent score inflation.
  // Eligibility above stays absolute too: an ineligible placement is always
  // new.
  const baselineCounts = {};
  for (const entry of baseline || []) {
    baselineCounts[entry.slot] = (baselineCounts[entry.slot] || 0) + 1;
  }
  for (const [slot, count] of Object.entries(counts)) {
    const max = slot === IR ? irSlots : slot === BENCH ? benchSlots : slotByKey.get(slot).count;
    const allowed = slot === BENCH || slot === IR
      ? Math.max(max, baselineCounts[slot] || 0)
      : max;
    if (count > allowed) errors.push(`too many players at ${slot} (${count}/${max})`);
  }
  return errors;
}

function entriesForLineupValidation(entries, league) {
  const lineupEntries = Array.from(entries);
  return league.best_ball
    ? lineupEntries.filter((entry) => entry.slot === IR)
    : lineupEntries;
}

/**
 * Is this (team, week) closed to new lineup rows? True only when the team's
 * OWN matchup for that week is final (#106).
 *
 * Absence of a matchup row is deliberately not finality: a team on a bye, or
 * any week before the schedule exists, has nothing to be final and must keep
 * materializing exactly as before. Another matchup being final says nothing
 * about a team that did not play in it, so the team is matched on either side
 * of its own game rather than on the week as a whole.
 */
async function isFinalWeekForTeam(client, { leagueId, teamId, season, week }) {
  const result = await client.query(
    `SELECT 1 FROM "matchups"
     WHERE "league_id" = $1 AND "season" = $2 AND "week" = $3 AND "final" = true
       AND ("home_team_id" = $4 OR "away_team_id" = $4)
     LIMIT 1`,
    [leagueId, season, week, teamId]
  );
  return result.rows.length > 0;
}

/**
 * A team's full current roster, each player alongside his position - the
 * shape both lineup seeds (`materializeLineup`'s first-ever seed and
 * `seedDraftedLineups`) build an `optimalLineup` run over. Shared so the two
 * seeds can never drift on what counts as a rostered player for lineup
 * purposes (#1569 formal review f2).
 */
async function teamRosterForLineup(client, teamId) {
  const result = await client.query(
    `SELECT "team_players"."player_id", "players"."position"
     FROM "team_players" JOIN "players" ON "players"."id" = "team_players"."player_id"
     WHERE "team_players"."team_id" = $1`,
    [teamId]
  );
  return result.rows;
}

// The team's roster and lineup rows for (season, week), with the rostered Players that have no row.
async function readLineupGap(client, { teamId, season, week }) {
  const roster = await teamRosterForLineup(client, teamId);
  if (roster.length === 0) return { roster, existing: null, missing: [] };
  const existing = await client.query(
    `SELECT "player_id" FROM "lineup_entries"
     WHERE "team_id" = $1 AND "season" = $2 AND "week" = $3`,
    [teamId, season, week]
  );
  const have = new Set(existing.rows.map((r) => r.player_id));
  return { roster, existing, missing: roster.filter((r) => !have.has(r.player_id)) };
}

/**
 * Ensure every player currently on the team's roster has a lineup_entries row
 * for (season, week). First touch of a week copies slots forward from the
 * team's most recent earlier week. A standard league's first-ever lineup is
 * seeded with a legal starter assignment; later players without history
 * default to BENCH.
 * Must run inside the caller's transaction (client).
 *
 * A FINAL week is frozen (#106): its rows are the record of the week as
 * played, never a working lineup, so nothing materializes into one. The guard
 * lives here rather than at each caller because a final week must be closed
 * on EVERY path that reaches this function, and because the next caller added
 * must inherit that for free rather than having to remember it. Without it, a
 * player acquired in the routine window between the last whistle and the
 * commissioner's advance gets a row in the finished week and is then paid for
 * it by the next re-score: a stat correction or a manual score call silently
 * rewrites a score that was already settled.
 *
 * This does not change how a live week scores, and it does not cost the
 * acquired player his bench spot: the new current week has no row for him
 * either, so its first touch materializes him onto the bench (#97 / PR #102).
 *
 * `acquiredPlayerId` (set only by `benchAcquiredPlayer`) names a player whose
 * copy-forward slot must not be trusted: his latest earlier week may hold the
 * starting slot he was dropped out of, and reviving it seats him beside
 * whoever holds that slot now (#623). His fresh row lands on the bench with
 * no attestation. The first-ever starter seed still applies to him - there is
 * no standing lineup for that seed to disrupt, and every live draft pick
 * arrives through this path (the keeper pre-fill writes no lineup rows, so
 * it neither needs nor gets the flag).
 *
 * A read that can be asked for a week after the League's current one keeps
 * nothing for it (#3377): `getLineup` and `upgradesFor` reach this through
 * `materializeLineupForRead`, and `getMatchupDetail` rolls its own transaction
 * back. The rows persist when the week is current or a save touches it.
 */
async function materializeLineup(client, { leagueId, teamId, season, week, league, acquiredPlayerId }) {
  if (await isFinalWeekForTeam(client, { leagueId, teamId, season, week })) return;

  const unlocked = await readLineupGap(client, { teamId, season, week });
  if (unlocked.missing.length === 0) return;

  // #3291: a drop not yet committed when the reads ran still shows its Player.
  // FOR KEY SHARE waits for that drop's FOR UPDATE on this Team row; the reads run again under it.
  const team = await client.query('SELECT "id" FROM "teams" WHERE "id" = $1 FOR KEY SHARE', [teamId]);
  if (team.rows.length === 0) return;
  const { roster, existing, missing } = await readLineupGap(client, { teamId, season, week });
  if (missing.length === 0) return;

  // Copy-forward source: the team's latest earlier week this season (if any).
  // The commissioner attestation travels with the slot (#100), so an
  // attested stash stays attested across weeks until the manager moves him.
  const prevResult = await client.query(
    `SELECT "player_id", "slot", "ir_attested" FROM "lineup_entries"
     WHERE "team_id" = $1 AND "season" = $2
       AND "week" = (SELECT MAX("week") FROM "lineup_entries"
                     WHERE "team_id" = $1 AND "season" = $2 AND "week" < $3)`,
    [teamId, season, week]
  );
  const prevEntries = new Map(prevResult.rows.map((r) => [r.player_id, r]));
  const initialStarterSlots = new Map();
  if (league && !league.best_ball && existing.rows.length === 0 && prevEntries.size === 0) {
    const { rosterSlots } = parseLineupSettings(league);
    const { starters } = seedLineup(
      roster.map(({ player_id, position }) => ({ playerId: player_id, position })),
      rosterSlots
    );
    for (const starter of starters) initialStarterSlots.set(starter.playerId, starter.slot);
  }

  // A week materialized early already holds starters, and a player who joined
  // since may have been started into the same seat in the source week: copying
  // that slot overfills it, and every save refuses an overfilled starting slot.
  // He takes the copied seat only while one is free, else the bench.
  const seatsLeft = new Map();
  const copiesAStarter = missing.some((row) => isStartingSlot(prevEntries.get(row.player_id)?.slot));
  if (league && existing.rows.length > 0 && copiesAStarter) {
    for (const slot of parseLineupSettings(league).rosterSlots) seatsLeft.set(slot.key, slot.count);
    const taken = await client.query(
      `SELECT "slot" FROM "lineup_entries"
       WHERE "team_id" = $1 AND "season" = $2 AND "week" = $3`,
      [teamId, season, week]
    );
    for (const { slot } of taken.rows) {
      if (seatsLeft.has(slot)) seatsLeft.set(slot, seatsLeft.get(slot) - 1);
    }
  }

  for (const row of missing) {
    const acquired = row.player_id === acquiredPlayerId;
    let prev = acquired ? undefined : prevEntries.get(row.player_id);
    if (prev && seatsLeft.has(prev.slot)) {
      if (seatsLeft.get(prev.slot) > 0) seatsLeft.set(prev.slot, seatsLeft.get(prev.slot) - 1);
      else prev = undefined;
    }
    // Joins team_players at insert time: a drop committed after the roster read must leave no row (#3259).
    await client.query(
      `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot", "ir_attested")
       SELECT $1::integer, $2::integer, $3::integer, $4::integer, $5::integer, $6::text, $7::boolean
       FROM "team_players"
       WHERE "team_id" = $2 AND "player_id" = $3
       ON CONFLICT ("team_id", "season", "week", "player_id") DO NOTHING`,
      [leagueId, teamId, row.player_id, season, week,
        initialStarterSlots.get(row.player_id) || prev?.slot || BENCH,
        Boolean(prev?.ir_attested)]
    );
  }
}

/**
 * `materializeLineup` for a READ (#3377). A week after the League's current
 * one is only previewed: the rows this inserts roll back when the returned
 * function is called, which the caller does once its reads of the week are
 * done. A read that kept them froze that day's lineup into the later week:
 * a save writes one week, and the advance copies nothing into a week that
 * already holds a row for every Player, so a recovered Player was back in IR
 * and benched starters started again. A save (`setLineup`, the commissioner's
 * force-set) calls `materializeLineup` itself and keeps the rows.
 */
async function materializeLineupForRead(client, args) {
  const preview = args.week > args.league.current_week;
  if (preview) await client.query('SAVEPOINT lineup_preview');
  // Through the module's own export, so a suite that stubs materializeLineup still stubs it here.
  await module.exports.materializeLineup(client, args);
  return async () => {
    if (!preview) return;
    await client.query('ROLLBACK TO SAVEPOINT lineup_preview');
    await client.query('RELEASE SAVEPOINT lineup_preview');
  };
}

/**
 * A Player who left IR in `week` leaves it in every later week already
 * materialized too (#3377), landing on that week's bench the way an acquired
 * Player's surviving stash does (`benchAcquiredPlayer`). Earlier weeks keep
 * their history. Must run inside the caller's transaction.
 */
async function benchLaterIrStashes(client, { teamId, season, week, playerIds }) {
  if (playerIds.length === 0) return;
  await client.query(
    `UPDATE "lineup_entries" SET "slot" = $5, "ir_attested" = false, "updated_at" = now()
     WHERE "team_id" = $1 AND "season" = $2 AND "week" > $3
       AND "player_id" = ANY($4::int[]) AND "slot" = $6`,
    [teamId, season, week, playerIds, BENCH, IR]
  );
}

/**
 * An acquired player never arrives in the IR slot (#94, user story 13): a
 * player gained by draft pick, waiver, trade, commissioner add or free agency
 * cannot bypass the placement gate.
 *
 * A lineup entry follows the roster now (#197), so an ordinary departure no
 * longer leaves a stash behind for a re-add to sit straight back into. What
 * still reaches this function and needs closing: a POST-KICKOFF departure
 * keeps its current-week row deliberately, and `materializeLineup`'s
 * copy-forward reads the player's latest earlier week - which can hold an IR
 * stash or the very starting slot he was dropped out of, now occupied by
 * someone else (#623).
 *
 * Two steps, in this order. First the current week is materialized, so it is
 * a complete week (never a lone row the next copy-forward would read as its
 * source and bench the whole roster by) and the player has a row in it;
 * naming him as acquired makes any fresh row of his land on the bench rather
 * than on whatever his old week held. Then every surviving IR row of his from
 * the current week on is moved to the bench, ending any standing attestation
 * (#100) with it: an acquisition is not the undo that restores one. The sweep
 * touches only IR rows: a starter row from a week he actually played stays as
 * played, with its points. Earlier weeks are history and stay as they were.
 *
 * `undoDrop` calls this only when the stash it would restore is no longer
 * valid (`undoRestoresStash`); otherwise an undo replays the stash its drop
 * interrupted, from the record on the waiver hold, which is also what
 * `rosterCapacity`'s `restoredPlayerIds` credits.
 * Must run inside the caller's transaction, after the roster write.
 */
async function benchAcquiredPlayer(client, { league, teamId, playerId }) {
  const { id: leagueId, current_season: season, current_week: week } = league;
  await materializeLineup(client, { leagueId, teamId, season, week, league, acquiredPlayerId: playerId });
  await client.query(
    `UPDATE "lineup_entries" SET "slot" = $5, "ir_attested" = false, "updated_at" = now()
     WHERE "team_id" = $1 AND "player_id" = $2 AND "season" = $3 AND "week" >= $4 AND "slot" = $6`,
    [teamId, playerId, season, week, BENCH, IR]
  );
}

/**
 * A lineup entry follows the roster (#197). When a team loses a player - by
 * drop, waiver claim, commissioner drop, trade, undone draft pick or the
 * keeper-pruning season rollover - his entries for that team go with him:
 *
 *   - every FUTURE week, always: he is not on the roster, so the row is noise
 *     that no reader should ever see;
 *   - the CURRENT week, unless BOTH his NFL game for it has already kicked
 *     off (by the same predicate the lineup lock uses, `lockedPlayerIds`, so
 *     no game row that week means not locked, and a DEF unit is answered the
 *     same way as anyone else, #227) AND a tenure of this team
 *     covered that kickoff (#228);
 *   - PAST weeks, never: they are the record of the week as played (#106).
 *
 * A surviving current-week row therefore means "he was on this roster at
 * kickoff", which is what every reader of a played week assumes. Deleting it
 * unconditionally would be the same disappearance #190 exists to prevent: a
 * starter dropped on Sunday night would lose his row and with it his points.
 *
 * The tenure half is what makes that sentence true rather than nearly true.
 * Kickoff alone spares the row of a player acquired AFTER his game was
 * played and dropped again, leaving behind evidence of a week he did not
 * play here; the #197 invariant then quietly means "his team's schedule had
 * started", which is not the same claim and not the one readers rely on.
 *
 * A week the team's own matchup has already settled is likewise left alone,
 * for the reason #106 gives - its rows are the record, not a working lineup,
 * and a DELETE is a write into it like any other. That only ever bites when
 * the kickoff question cannot answer (no game row for him that week), which
 * is a true bye or an unsynced schedule; the second is the one that would
 * cost real points.
 *
 * Runs inside the caller's transaction, after the roster row is gone.
 *
 * Six paths call this, and if you are adding a seventh, note that five of
 * them are one call beside one DELETE of a single roster row. The sixth,
 * `commissioner.service`'s keeper-pruning rollover, prunes the whole league
 * in one bulk statement, so it derives the pruned (team, player) pairs from
 * a roster read taken beforehand and loops. A bulk removal modelled on the
 * other five cleans nothing and fails no test.
 */
async function removeLineupEntries(client, { league, teamId, playerId, now = new Date() }) {
  const { id: leagueId, current_season: season, current_week: week } = league;
  const playerResult = await client.query(
    `SELECT "nfl_team" FROM "players" WHERE "id" = $1`,
    [playerId]
  );
  const nflTeam = playerResult.rows[0]?.nfl_team;
  const locked = await lockedPlayerIds(client, {
    season, week, now, players: [{ id: playerId, nflTeam }],
  });
  // Spared only if his game had kicked off AND a tenure of this team covered
  // that kickoff. "Kicked off" alone is what #197 shipped, and it is not
  // enough: a player acquired AFTER his game had already been played is
  // locked by the schedule while having been held for none of it, so his row
  // would survive as evidence of a week he did not play here (#190). The
  // tenure just closed by this drop is still visible - the trigger closed it
  // at `now()`, after kickoff - so it answers for the tenure that is ending.
  const kickedOff = locked.has(playerId);
  // Only a kicked-off game can spare the row, so the tenure is only worth
  // asking about once that is true. A departure before kickoff keeps exactly
  // the reads it has always made. `sparedByKickoff` therefore already implies
  // `kickedOff`, and re-testing it below would be dead.
  const sparedByKickoff = kickedOff && !(await playersNotHeldAtKickoff(client, {
    teamId, season, week, players: [{ id: playerId, nflTeam }],
  })).has(playerId);
  // Finality still wins over both (#106): a settled week's rows are the record,
  // and a DELETE into one is a write like any other, whatever the tenure says.
  const removeCurrentWeek = !sparedByKickoff
    && !(await isFinalWeekForTeam(client, { leagueId, teamId, season, week }));
  // One statement either way: the current week is spared by the bound
  // parameter, not by a second query, so there is a single predicate to read
  // and a single one to get wrong.
  const result = await client.query(
    `DELETE FROM "lineup_entries"
     WHERE "team_id" = $1 AND "player_id" = $2 AND "season" = $3
       AND ("week" > $4 OR ("week" = $4 AND $5::boolean))`,
    [teamId, playerId, season, week, removeCurrentWeek]
  );
  return { removedCurrentWeek: removeCurrentWeek, removed: result.rowCount };
}

/**
 * The starting slots already spent for (team, season, week) by surviving
 * as-played rows: lineup rows whose player is no longer on the roster (#627).
 *
 * For a current week such a row exists because `removeLineupEntries` spared
 * it - his game had kicked off and a tenure of this team covered that
 * kickoff - so it is the record of the week as played, and the settle pass
 * will score it (the as-played population has no roster join, and the #190
 * exclusion does not fire for a tenure that really covered the kickoff). A
 * slot it occupies is therefore spent: seating a replacement beside it
 * double-scores the slot, which is exactly the score inflation an absolute
 * starting cap exists to refuse - but the save validations read their
 * entries through a roster join that cannot see this row. Both validation
 * sites (`setLineup` and the commissioner's `forceSetLineup`) hand these
 * rows to `validateLineup` as its `spent` option: counted against the caps,
 * never movable, never eligibility-checked. (`removeLineupEntries` has a
 * second spare, finality - moot here, because advance-week sets `final` and
 * moves `current_week` on in one transaction, so a final week is never the
 * current week a save validates.)
 *
 * BENCH and IR rows are excluded because they never score: a bench seat is
 * not spent by a departed player, and blocking one would refuse harmless
 * saves. Validation receives a null `player_id`, while the read surface also
 * receives the departed player's identity so it can explain the spent seat.
 */
async function spentStartingSlots(client, { teamId, season, week }) {
  const result = await client.query(
    `SELECT "players"."position", "lineup_entries"."player_id" AS "spent_player_id",
            "players"."name", "players"."nfl_team",
            "players"."injury_status", "players"."injury_detail", "players"."photo_url",
            "lineup_entries"."slot", "player_stats"."stats" AS "week_stats",
            ${nflRosterStatusColumn()}
       FROM "lineup_entries"
       JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
       LEFT JOIN "team_players" ON "team_players"."team_id" = "lineup_entries"."team_id"
        AND "team_players"."player_id" = "lineup_entries"."player_id"
       LEFT JOIN "player_stats" ON "player_stats"."player_id" = "lineup_entries"."player_id"
        AND "player_stats"."season" = "lineup_entries"."season"
        AND "player_stats"."week" = "lineup_entries"."week"
      WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2
        AND "lineup_entries"."week" = $3
        AND "lineup_entries"."slot" NOT IN ('BENCH', 'IR')
        AND "team_players"."player_id" IS NULL`,
    [teamId, season, week]
  );
  // `injury_detail` and `week_stats` ride along for the same reason the main
  // entries query carries them (#1235, f2): a spent row is a settled week's
  // record of a departed starter, and CONTEXT.md's Lineup entry counts it as
  // played - "each entry gains" these fields draws no exception for it, so
  // it joins the same single projection read and gets an Edge line by the
  // same rule as any other entry (getLineup, below).
  return result.rows.map((row) => ({
    player_id: null,
    id: row.spent_player_id,
    name: row.name,
    position: row.position,
    nfl_team: row.nfl_team,
    injury_status: row.injury_status,
    injury_detail: row.injury_detail,
    nfl_roster_status: row.nfl_roster_status ?? null,
    photo_url: row.photo_url ?? null,
    slot: row.slot,
    spent: true,
    week_stats: row.week_stats,
  }));
}

/**
 * The slot and attestation a player holds on this team in the league's
 * current week right now, or null when he has no row there. A drop reads it
 * before `removeLineupEntries` takes the row away, so the waiver hold can
 * record what the drop interrupted and an undo can replay it (#197).
 */
async function currentWeekEntry(client, { league, teamId, playerId }) {
  const result = await client.query(
    `SELECT "slot", "ir_attested" FROM "lineup_entries"
     WHERE "team_id" = $1 AND "player_id" = $2 AND "season" = $3 AND "week" = $4`,
    [teamId, playerId, league.current_season, league.current_week]
  );
  return result.rows[0] || null;
}

/**
 * Undoing a drop puts the player back in the slot the drop interrupted,
 * recorded on his waiver hold at drop time (#197). The row itself is gone -
 * the drop deleted it - so the undo recreates it rather than finding it.
 *
 * Materialize first, for the same reason `benchAcquiredPlayer` does: the week
 * must be complete before it can be the next copy-forward's source. Then the
 * recorded slot and attestation are written over whatever materialization
 * left him in.
 *
 * This is the one write that a FINAL week does not refuse (#106), and it is
 * deliberate. `rosterCapacity` has already credited the restored stash by
 * the time we get here, so declining to write the row would put the player
 * back on a roster that is only legal because of a stash that does not
 * exist - reachable whenever a matchup is finalized between the drop and the
 * undo. Writing it cannot change a settled score either: the recorded slot
 * is always IR (`interruptedStash` restores nothing else) and an IR row
 * never scores, in any format. The undo is the exact inverse of a removal
 * that happened in this same week, not a new acquisition, which is what
 * #106's freeze is there to keep out.
 *
 * Only `undoDrop` calls this, and only when `undoRestoresStash` says the
 * recorded stash is still valid; every other acquisition benches the player.
 */
async function restoreInterruptedStash(client, { league, teamId, playerId, slot, irAttested }) {
  const { id: leagueId, current_season: season, current_week: week } = league;
  await materializeLineup(client, { leagueId, teamId, season, week, league });
  await client.query(
    `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot", "ir_attested")
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT ("team_id", "season", "week", "player_id")
     DO UPDATE SET "slot" = EXCLUDED."slot", "ir_attested" = EXCLUDED."ir_attested", "updated_at" = now()`,
    [leagueId, teamId, playerId, season, week, slot, Boolean(irAttested)]
  );
}

/**
 * THE KICKOFF QUESTION, AND WHY IT IS ANSWERED PER PLAYER (#227).
 *
 * Four rules in this codebase turn on "has this player's NFL game for the
 * week already started?" - `annotateLineupEntries` (what the manager is shown
 * as locked), `setLineup` (whether a move is refused), `removeLineupEntries`
 * (whether a departing player's current-week row is spared, #197), and the
 * score-of-record exclusion behind `playersNotHeldAtKickoff` (#190/#228).
 * They must agree about every player, always: a manager told a slot is locked
 * and a settle pass that thinks the game never started are the same bug seen
 * from two ends.
 *
 * They used to disagree, because the question was answered by comparing
 * `players.nfl_team` to `nfl_games.nfl_team` raw, and those two columns do
 * not share a vocabulary. `nfl_games` holds Tank01 abbreviations; a DEF
 * unit's `players.nfl_team` is a full team name; and even among codes Tank01
 * writes `WSH` where the app says `WAS`. So a DEF unit was in NO week's
 * locked set, on any of the four - never locked, never spared on a drop,
 * never excluded by the settle pass. See `services/nflTeam.js`.
 *
 * THE SHAPE IS THE FIX, not just the normalisation inside it. The predicate
 * takes the PLAYERS and answers about PLAYERS: a Set of player ids, a Map
 * keyed by player id. It hands no caller a set of team names, so the raw
 * comparison that caused this cannot be written here again by accident - the
 * object you would need in order to write it does not exist any more. That is
 * why `lockedNflTeams` is gone rather than fixed in place: it returned team
 * keys and trusted four call sites to spell their side the same way, and the
 * whole of #227 is that one of them could not.
 *
 * Both sides go through `normalizeNflTeam`, and neither spelling is
 * privileged: a `WSH` game row locks a `WAS` player and a `WAS` game row
 * locks a `WSH` player.
 *
 * ABSENCE STAYS ABSENCE. A player whose team has no `nfl_games` row that week
 * - a bye, or a schedule nobody synced - is simply not in the answer, on
 * every consumer. That is structural rather than a rule: no game row means no
 * entry to return, so nothing downstream can read it as a kickoff.
 */

/**
 * A player's schedule key, and the one thing that must not fail quietly.
 *
 * The team half is ordinary: normalise it, or `null` when he has none. The id
 * half is a GUARD, because every answer below is keyed by player id and the
 * four callers build their `{ id, nflTeam }` list from three different row
 * shapes - `players.id` in `getLineup`, `lineup_entries.player_id` in
 * `setLineup`, a bare `playerId` on the drop path. A caller that reaches for
 * the wrong field gets `undefined` ids, every lookup misses, and the answer
 * comes back EMPTY: nothing locked, nobody excluded. That is silent, and it is
 * bit-for-bit the failure #227 exists to end - so it is made loud here rather
 * than left to be noticed in a settled week.
 */
function scheduleKeyFor(player) {
  if (player.id === null || player.id === undefined) {
    throw new Error('lineup.service: a player in the kickoff question has no id');
  }
  return normalizeNflTeam(player.nflTeam);
}

/**
 * The normalised NFL teams whose game for (season, week) has kicked off.
 * Exposed for #1375's kickoff waiver hold (ADR 0043), which needs the
 * team-level predicate rather than a per-player one: every candidate is
 * "every unrostered player on a kicked-off team", not a known roster to
 * check, so `lockedPlayerIds` (built for the latter) does not fit. Every
 * other caller stays internal to this module, per #227: handing out the raw
 * team set is how that one got introduced, so a new caller should have a
 * reason as specific as this one's before reaching for it again.
 */
async function kickedOffTeams(client, { season, week, now }) {
  const result = await client.query(
    `SELECT "nfl_team" FROM "nfl_games"
     WHERE "season" = $1 AND "week" = $2 AND "kickoff_at" <= $3`,
    [season, week, now]
  );
  const teams = new Set();
  for (const row of result.rows) {
    const team = normalizeNflTeam(row.nfl_team);
    if (team !== null) teams.add(team);
  }
  return teams;
}

/**
 * Of these players, the ones whose OWN NFL game for (season, week) has
 * already kicked off - a Set of PLAYER IDS. An empty schedule locks nobody.
 *
 * `players` is `[{ id, nflTeam }]`, the same shape `playersNotHeldAtKickoff`
 * takes, so the two halves of a kickoff question are asked the same way.
 */
async function lockedPlayerIds(client, { season, week, now = new Date(), players }) {
  const kickedOff = await kickedOffTeams(client, { season, week, now });
  const locked = new Set();
  for (const player of players || []) {
    const team = scheduleKeyFor(player);
    if (team !== null && kickedOff.has(team)) locked.add(player.id);
  }
  return locked;
}

/**
 * The week's kickoffs, keyed by NORMALISED NFL team. Private for the same
 * reason as `kickedOffTeams`; `playerKickoffs` below is the way out.
 *
 * A team is expected at most once per week, so the MIN guard is a tie-break
 * that should never fire: it can only matter if the schedule holds two rows
 * for one team under two spellings, and the moment that team first took the
 * field is the honest answer to every question asked of this map.
 */
async function weekKickoffs(client, { season, week, kickoffCache = null }) {
  const key = `${season}:${week}`;
  if (kickoffCache && kickoffCache.has(key)) return kickoffCache.get(key);
  const result = await client.query(
    `SELECT "nfl_team", "kickoff_at" FROM "nfl_games"
     WHERE "season" = $1 AND "week" = $2`,
    [season, week]
  );
  const byTeam = new Map();
  for (const row of result.rows) {
    const team = normalizeNflTeam(row.nfl_team);
    if (team === null) continue;
    const held = byTeam.get(team);
    if (held === undefined || new Date(row.kickoff_at) < new Date(held)) {
      byTeam.set(team, row.kickoff_at);
    }
  }
  if (kickoffCache) kickoffCache.set(key, byTeam);
  return byTeam;
}

/**
 * THE OPPONENT QUESTION (#1132), now also THE DECISION-CONTEXT SCHEDULE
 * FIELDS (#1235: kickoff and game key, alongside opponent).
 *
 * Every lineup entry carries the week's NFL opponent, kickoff instant and
 * game key for its player's team, read from the same `nfl_games` rows the
 * kickoff question already reads - one query per `getLineup` call, never one
 * per entry. `getLineup` is the only caller; private for the same reason as
 * `kickedOffTeams` and `weekKickoffs`.
 *
 * The opponent half mirrors `decision.service`'s `getWeekOpponents` (same
 * SELECT, same table, and since #1136 the same fold on both sides), which
 * reads the identical rows for start/sit advice; that site stays on the
 * ambient pool, this one needs the caller's transaction `client`, so it is
 * its own small function rather than a shared import (`decision.service`
 * already requires `lineup.service` for `getLineup` itself, and a reverse
 * require would cycle).
 *
 * The MAP KEY is normalised, the same fold every kickoff/bye lookup applies,
 * so a DEF unit named by a full team name or either of Washington's codes
 * both find their row (ADR 0011). The opponent half of the MAP VALUE is
 * folded too (#1136): a lineup entry's `opponent` is a Team code once it
 * leaves the server (CONTEXT.md, Team code), never `nfl_games`'s own Tank01
 * spelling - it is a display string handed straight to the client, but the
 * client's own vocabulary is Team code (kits and colours key on it), not the
 * schedule's. `kickoffAt` and `gameKey` are handed through unfolded: neither
 * is a team spelling, so there is nothing to fold. The team-code uniqueness
 * index ADR 0011 added guarantees at most one row per (season, week, team
 * code), so there is no tie to break the way `weekKickoffs` must for kickoff
 * instants.
 *
 * ABSENCE STAYS ABSENCE, exactly as it does for kickoff and bye: a team with
 * no `nfl_games` row that week - a bye, or a schedule nobody synced - is
 * simply not in the map, so `getLineup` falls back to `opponent: null`,
 * `kickoff: null` and `game_key: null` structurally rather than by a special
 * case.
 *
 * WHY THIS IS ITS OWN QUERY, NOT `weekKickoffs` WIDENED TO CARRY OPPONENT AND
 * GAME KEY TOO - a real alternative, considered and rejected for `weekKickoffs`
 * specifically: `weekKickoffs`'s Map<team, kickoff_at> is read as a bare
 * instant by three functions on the settle/lock-critical path (`playerKickoffs`,
 * `playersNotHeldAtLastKickoff`, and the tie-break inside `weekKickoffs`
 * itself) - exactly the code #227 and #635 exist because a small mistake there
 * is a silent scoring bug, and exactly what `settleScoreOfRecord.test.js` pins
 * down to one read shape on purpose. Reshaping every value there to
 * `{ kickoffAt, opponent }` to serve a field only `getLineup` ever reads is
 * the worse trade. That argument is about `weekKickoffs`, not about widening
 * THIS function's own value shape - this query has exactly one caller
 * (`getLineup`), so growing what it returns costs nothing else and saves the
 * second, redundant `kickoff_at` read `getLineup` would otherwise need for
 * the same rows.
 */
async function weekOpponents(client, { season, week }) {
  const result = await client.query(
    `SELECT "nfl_team", "opponent", "kickoff_at", "game_key", "roof", "home_away" FROM "nfl_games" WHERE "season" = $1 AND "week" = $2`,
    [season, week]
  );
  const byTeam = new Map();
  for (const row of result.rows) {
    const team = normalizeNflTeam(row.nfl_team);
    if (team !== null) {
      byTeam.set(team, {
        opponent: normalizeNflTeam(row.opponent),
        kickoffAt: row.kickoff_at ?? null,
        gameKey: row.game_key ?? null,
        // #1329 (ADR 0037's Line/weather Ledger-row fields): `roof` and
        // `home_away` ride the SAME schedule row every other field here
        // already reads, rather than a second query - `lineFor`/`weatherFor`
        // below are this query's only other consumers of either. Neither is
        // a team spelling, so neither is folded, exactly like `kickoffAt`
        // and `gameKey` above.
        roof: row.roof ?? null,
        homeAway: row.home_away ?? null,
      });
    }
  }
  return byTeam;
}

/**
 * THE LIVE STATE QUESTION, narrowly (#1235): the live score table's own
 * status for a team's NFL game in (season, week), read once per `getLineup`
 * call and keyed by normalised team code on both `home_team` and `away_team`
 * (the table's own free-text columns, ADR 0011's fold applied here the same
 * way every other schedule lookup applies it). This is only the live
 * table's half of the answer - absence (no live row yet for the game) is not
 * resolved here; `./gameState`'s `gameStateFor` (shared with
 * `expectedFinal.service.js`'s Matchup surfaces) takes this alongside the
 * kickoff instant and the player's own points on the board to answer
 * 'scheduled' | 'in_progress' | 'final'.
 */
async function weekLiveGameStates(client, { season, week }) {
  const result = await client.query(
    `SELECT "home_team", "away_team", "game_status", "last_updated" FROM "live_game_states" WHERE "season" = $1 AND "week" = $2`,
    [season, week]
  );
  // Oldest first, so the map keeps each team's newest row (#2751, #2789).
  const ageOf = (row) => new Date(row.last_updated).getTime() || 0;
  const byTeam = new Map();
  for (const row of [...result.rows].sort((a, b) => ageOf(a) - ageOf(b))) {
    for (const rawTeam of [row.home_team, row.away_team]) {
      const team = normalizeNflTeam(rawTeam);
      if (team !== null) byTeam.set(team, row.game_status);
    }
  }
  return byTeam;
}

/**
 * THE WEEK'S WEATHER, keyed by game key (#1329, ADR 0037's second Ledger-row
 * field): the shortest-horizon `game_weather_snapshots` row per game, for
 * only the distinct game keys this `getLineup` pass actually needs - never
 * the whole table, and never one query per row. Mirrors the Decision card's
 * own `loadWeather` read (`decisionCardContext.service.js`), batched over the
 * week instead of fetched per player, since nine Ledger rows can share one
 * game key. `gameKeys` empty short-circuits with no query at all - the same
 * shape `playersNotHeldAt` uses for its own empty-input case. A snapshot
 * fetched more than 24h ago is left out of the map, so it reads as no
 * forecast, as in `loadWeather` (`isWeatherFresh`, #1941).
 */
async function weekWeather(client, { gameKeys, now = Date.now() }) {
  if (!gameKeys || gameKeys.length === 0) return new Map();
  const result = await client.query(
    `SELECT DISTINCT ON ("game_key") "game_key", "temperature_f", "wind_speed_mph", "wind_gust_mph", "precipitation_probability", "short_forecast", "fetched_at"
     FROM "game_weather_snapshots" WHERE "game_key" = ANY($1) ORDER BY "game_key", "horizon_hours" ASC`,
    [gameKeys]
  );
  const byGameKey = new Map();
  for (const row of result.rows) {
    if (!isWeatherFresh(row, now)) continue;
    byGameKey.set(row.game_key, {
      temperatureF: row.temperature_f == null ? null : Number(row.temperature_f),
      windSpeedMph: row.wind_speed_mph == null ? null : Number(row.wind_speed_mph),
      windGustMph: row.wind_gust_mph == null ? null : Number(row.wind_gust_mph),
      precipitationProbability:
        row.precipitation_probability == null ? null : Number(row.precipitation_probability),
      shortForecast: row.short_forecast ?? null,
    });
  }
  return byGameKey;
}

/**
 * The Ledger row's own Line (#1329, ADR 0037, ADR 0039): the newest-wins odds
 * seam's quote for this row's game (`oddsByGameKey`, `getLineup`'s own
 * week-wide `getWeeklyOdds` read, no `observedAtOrBefore` per ADR 0039), in
 * the SAME shape and null rule the Decision card's `loadLine` already
 * established - `favoured` is the one field the card's own shape lacks
 * (Ruling item (d): the row shows no per-player home/away context of its
 * own the way the card's page does). Null when the row has no game this week
 * or the week's odds map carries no quote for its game key; never a bare
 * `undefined`.
 *
 * `favoured` is the Team code the spread favours - `spread` is home-relative
 * (`vegasOdds.provider.js`: negative favours home) - resolved against THIS
 * row's own home/away orientation (`schedule.homeAway`, from `weekOpponents`,
 * never re-derived): the home team is `team` when the row's player is the
 * home side, else `schedule.opponent`, and vice versa for away. Null on a
 * zero or null spread, or when the row's own orientation is not `'home'` or
 * `'away'` - never a guess.
 */
function lineFor(schedule, team, oddsByGameKey) {
  if (!schedule || !schedule.gameKey) return null;
  const quote = oddsByGameKey.get(schedule.gameKey);
  if (!quote) return null;
  const spread = quote.spread == null ? null : Number(quote.spread);
  const total = quote.total == null ? null : Number(quote.total);
  // Lazy for the same reason `projection.service`/`scoring.service` are lazy
  // just below in `getLineup`: `decisionCardContext.service.js` requires
  // `scoring.service.js`, which requires THIS module, so a top-level require
  // here would cycle.
  const { impliedTotalForTeam } = require('./decisionCardContext.service');
  const impliedTeamTotal = impliedTotalForTeam(impliedTeamPoints({ total, spread }), schedule.homeAway);
  let favoured = null;
  if (spread && (schedule.homeAway === 'home' || schedule.homeAway === 'away')) {
    const homeTeam = schedule.homeAway === 'home' ? team : schedule.opponent;
    const awayTeam = schedule.homeAway === 'home' ? schedule.opponent : team;
    favoured = spread < 0 ? homeTeam : awayTeam;
  }
  return { spread, total, impliedTeamTotal, observedAt: quote.observedAt ?? null, favoured };
}

/**
 * The Ledger row's own weather (#1329, ADR 0037): the same fields-null shape
 * the Decision card's `loadWeather` already established - never bare `null`
 * once a game exists. `indoor` short-circuits on the game's own `roof`
 * (`schedule.roof`, from `weekOpponents`) before touching the snapshot map at
 * all, exactly as the card does. Null only when the row has no game this
 * week; `weatherByGameKey` is the one week-wide read `getLineup` already made
 * (`weekWeather`, above), never re-fetched per row.
 */
function weatherFor(schedule, weatherByGameKey) {
  if (!schedule || !schedule.gameKey) return null;
  if (isIndoorGame({ roof: schedule.roof })) {
    return {
      indoor: true,
      temperatureF: null,
      windSpeedMph: null,
      windGustMph: null,
      precipitationProbability: null,
      shortForecast: null,
    };
  }
  const snap = weatherByGameKey.get(schedule.gameKey) || null;
  return {
    indoor: false,
    temperatureF: snap ? snap.temperatureF : null,
    windSpeedMph: snap ? snap.windSpeedMph : null,
    windGustMph: snap ? snap.windGustMph : null,
    precipitationProbability: snap ? snap.precipitationProbability : null,
    shortForecast: snap ? snap.shortForecast : null,
  };
}

/**
 * Each of these players' own kickoff for (season, week), keyed by PLAYER ID.
 * A player with no game that week is ABSENT from the map rather than present
 * with a null, so a caller cannot mistake "no game" for a kickoff instant.
 *
 * The scoring path reaches `nfl_games` only through this module, here and
 * through `playersNotHeldAtLastKickoff` below, both over `weekKickoffs`: the
 * scoring service asks rather than joining the schedule itself, so there is
 * one place that knows how a week's games are found and one place for #227
 * to change.
 */
async function playerKickoffs(client, { season, week, players, kickoffCache = null }) {
  const kickoffs = await weekKickoffs(client, { season, week, kickoffCache });
  const byPlayer = new Map();
  for (const player of players || []) {
    const team = scheduleKeyFor(player);
    if (team === null) continue;
    const kickoff = kickoffs.get(team);
    if (kickoff !== undefined) byPlayer.set(player.id, kickoff);
  }
  return byPlayer;
}

/**
 * Of these players, the ones this team held NO tenure over at their own
 * game's kickoff (#228). The one reusable read behind both consumers of the
 * fact: the score-of-record exclusion and the `removeLineupEntries` spare.
 *
 * "Held at kickoff K" is `acquired_at <= K AND (released_at IS NULL OR
 * released_at > K)`. A tenure that began exactly at kickoff counts; one that
 * ended exactly at kickoff does not.
 *
 * TWO ABSENCES, BOTH DELIBERATE ANSWERS RATHER THAN GAPS.
 *
 * A player with NO GAME ROW that week is never returned - he is not in the
 * question at all, because a bye or an unsynced schedule is not evidence that
 * anyone failed to hold him. That is structural here rather than a rule: he
 * never enters the `unnest`, so no predicate can exclude him.
 *
 * A player with NO TENURE covering kickoff IS returned, and note what that
 * now means. Under the old roster-reading rules a missing row meant "he is
 * gone", which is why cutting a post-kickoff pickup made the rule stop firing
 * and handed his points back. A missing TENURE means something else entirely:
 * not "he is gone" but "no tenure of this team covered that kickoff". Cutting
 * him does not erase the tenure, it closes it, so the answer does not move.
 *
 * The team's tenures are asked about as they stand NOW, which is safe for the
 * same reason: tenures are append-and-close, never rewritten.
 *
 * `kickoffCache` is an OPTIONAL caller-owned Map memoising the week's schedule
 * across several calls that share one (season, week) - `scoreMatchups` asks
 * once per team per matchup, so a 12-team league re-read the same rows twelve
 * times per scoring pass and ~170 times per season-long correction sweep. The
 * caller owns its lifetime deliberately: the schedule is only stable within
 * one pass, so a module-level cache would be a staleness bug the moment a
 * sync-schedule run landed between passes. Omit it and nothing is memoised,
 * which is the right default for every other caller. It never changes an
 * answer, only how many times the same answer is fetched.
 */
async function playersNotHeldAtKickoff(client, { teamId, season, week, players, kickoffCache = null }) {
  const kickoffs = await playerKickoffs(client, { season, week, players, kickoffCache });
  const scheduled = players
    .map((player) => ({ id: player.id, kickoff: kickoffs.get(player.id) }))
    .filter((player) => player.kickoff !== undefined);
  return playersNotHeldAt(client, { teamId, scheduled });
}

/**
 * Of these players, the ones this team held NO tenure over at the WEEK'S
 * LAST kickoff (#635, ADR 0022). The second half of the best-ball
 * population rule, and best ball's alone.
 *
 * Best ball has no slot occupancy to bound a week's pool. A player dropped
 * after his own game keeps his row (#197 spares it), his replacement
 * materializes another, and `playersNotHeldAtKickoff` passes both because
 * each tenure covered its own player's kickoff. Every post-kickoff
 * drop-and-replace therefore added one more scored body to the pool
 * `optimalLineup` picks from, never one fewer. The bound is
 * the roster the team carried through the week's last kickoff: a candidate
 * must have been held then as well as at his own kickoff.
 *
 * The instant is the LATEST kickoff on the week's schedule, over every game
 * that week and not only the candidates' own, so the answer does not move
 * with the roster being asked about. A player with NO GAME ROW that week is
 * never returned, for the reason `playersNotHeldAtKickoff` gives: absence
 * stays absence. An empty schedule excludes nobody.
 *
 * A standard league never asks this. There the dropped starter's surviving
 * row still occupies his slot, so the pool is bounded by slot occupancy and
 * the week as played keeps him (#190).
 */
async function playersNotHeldAtLastKickoff(client, { teamId, season, week, players, kickoffCache = null }) {
  const lastKickoff = await weekLastKickoff(client, { season, week, kickoffCache });
  // No schedule, or one whose kickoffs do not parse: nothing to be held at,
  // so nobody is excluded (an Invalid Date would otherwise reach pg and roll
  // back the whole scoring pass).
  if (!lastKickoff) return new Set();
  const schedule = await weekKickoffs(client, { season, week, kickoffCache });
  const scheduled = (players || [])
    .filter((player) => {
      const team = scheduleKeyFor(player);
      return team !== null && schedule.has(team);
    })
    .map((player) => ({ id: player.id, kickoff: lastKickoff }));
  return playersNotHeldAt(client, { teamId, scheduled });
}

/**
 * The week's LAST kickoff (#635, ADR 0022): the latest kickoff on the week's
 * schedule, over every game that week. Exposed for #1375's kickoff waiver
 * hold (ADR 0043), which needs this same instant without a candidate roster
 * to test tenure against - `weekKickoffs` stays private, this is the way
 * out for that half of the question, the way `lockedPlayerIds` is for the
 * kicked-off half.
 *
 * Null when the week has no schedule, or one whose kickoffs do not parse:
 * "nothing to be held at" for `playersNotHeldAtLastKickoff` below, and
 * "write nothing" for the kickoff hold job.
 */
async function weekLastKickoff(client, { season, week, kickoffCache = null }) {
  const schedule = await weekKickoffs(client, { season, week, kickoffCache });
  let last = null;
  for (const at of schedule.values()) {
    const time = new Date(at).getTime();
    if (last === null || time > last) last = time;
  }
  return Number.isFinite(last) ? new Date(last) : null;
}

/**
 * The tenure predicate itself, shared by the two questions above: of these
 * (player, instant) pairs, the player ids this team held NO tenure over at
 * that instant. The SQL lives once so the two questions cannot drift.
 */
async function playersNotHeldAt(client, { teamId, scheduled }) {
  if (scheduled.length === 0) return new Set();
  const result = await client.query(
    `SELECT "kickoffs"."player_id"
       FROM unnest($2::int[], $3::timestamptz[]) AS "kickoffs"("player_id", "kickoff_at")
      WHERE NOT EXISTS (
              SELECT 1 FROM "roster_tenures"
               WHERE "roster_tenures"."team_id" = $1
                 AND "roster_tenures"."player_id" = "kickoffs"."player_id"
                 AND "roster_tenures"."acquired_at" <= "kickoffs"."kickoff_at"
                 AND ("roster_tenures"."released_at" IS NULL
                      OR "roster_tenures"."released_at" > "kickoffs"."kickoff_at"))`,
    [teamId, scheduled.map((p) => p.id), scheduled.map((p) => p.kickoff)]
  );
  return new Set(result.rows.map((row) => row.player_id));
}

/**
 * The week AS PLAYED: of this team's lineup rows for the week, the ones the
 * score of record counts. A row survives only if a tenure of this team
 * covered its player's own kickoff (#228), and in best ball only if one also
 * covered the week's LAST kickoff (#635, ADR 0022). A player with no game
 * that week is never excluded.
 *
 * This is the ONE population every reading of a settled week goes through:
 * the settle pass and the re-score of a final week (`scoreMatchups`), and
 * hindsight (#736). It lives here, beside the two questions it asks, so a
 * consumer cannot grow a second population that merely happens to agree
 * with the score of record today and drifts from it tomorrow; that is how
 * hindsight came to score every row of a settled week. A LIVE week is the
 * one reading this does not govern: it joins the current roster instead.
 *
 * `rows` carry `player_id` and `nfl_team` (the schedule key, folded through
 * the same predicate as the lineup lock). `client` is anything with a
 * `query`, so the pool serves outside a transaction.
 */
async function rowsHeldAsPlayed(client, { league, teamId, season, week, rows, kickoffCache: sharedCache = null }) {
  if (rows.length === 0) return rows;
  // Both questions read the week's schedule; within one call it is one
  // answer, so a caller with no pass-wide cache still reads it once (#261).
  const kickoffCache = sharedCache || new Map();
  const playersOf = (list) => list.map((row) => ({ id: row.player_id, nflTeam: row.nfl_team }));
  const notHeldAtOwn = await playersNotHeldAtKickoff(client, {
    teamId, season, week, players: playersOf(rows), kickoffCache,
  });
  const held = rows.filter((row) => !notHeldAtOwn.has(row.player_id));
  if (!league.best_ball || held.length === 0) return held;
  const notHeldThrough = await playersNotHeldAtLastKickoff(client, {
    teamId, season, week, players: playersOf(held), kickoffCache,
  });
  return held.filter((row) => !notHeldThrough.has(row.player_id));
}

/**
 * The `on_roster` select column of a live lineup read: whether the player is
 * on the team's current roster. Shared by the live readers that select it by subquery (#2428); expectedFinal derives it from its own LEFT JOIN.
 */
function onRosterColumn() {
  return `EXISTS (SELECT 1 FROM "team_players" WHERE "team_players"."team_id" = "lineup_entries"."team_id"
    AND "team_players"."player_id" = "lineup_entries"."player_id")`;
}

/**
 * A live standard week's starters as settle will count them (#2391, #2428):
 * rows whose `on_roster` is not `false` are kept as they are, and only the
 * `on_roster === false` rows (a starter spared after his kickoff, #627) go
 * through `rowsHeldAsPlayed`. A row with no `on_roster` field counts as
 * on-roster. Input order is kept. Same arguments as `rowsHeldAsPlayed`.
 */
async function liveStartersHeld(client, { rows, ...rest }) {
  const offRoster = rows.filter((row) => row.on_roster === false);
  if (offRoster.length === 0) return rows;
  const held = new Set(await rowsHeldAsPlayed(client, { ...rest, rows: offRoster }));
  return rows.filter((row) => row.on_roster !== false || held.has(row));
}

/**
 * Pure: add schedule-derived lock, bye and opponent metadata to lineup
 * entries.
 *
 * `locked` is a Set of PLAYER IDS from `lockedPlayerIds`, not of team names
 * (#227). `byeByTeam` is still keyed by the caller's own team string, because
 * `computeByeWeeks` returns the caller's vocabulary back; that is the one map
 * here a raw `nfl_team` is the right key for. `opponentByTeam` (#1132, and
 * #1235 for `kickoff`/`game_key`) is keyed on `normalizeNflTeam` output, like
 * `kickedOffTeams`, because `weekOpponents` builds it that way - so the
 * lookup here folds `row.nfl_team` before reading it, where the bye lookup
 * does not. Its opponent field is folded too (#1136): a lineup entry's
 * `opponent` is a Team code once it leaves the server (CONTEXT.md, Team
 * code), so both sides of that piece of the map are folded now, not just the
 * key ADR 0011's uniqueness index already covered; `kickoff` and `game_key`
 * carry no team spelling, so they pass through unfolded. Absence from either
 * map, or a raw `nfl_team` that folds to no game at all, means `null` on
 * every one of `opponent`, `kickoff` and `game_key`, never a stale week's
 * answer or an empty string. Defaulted so every existing 3-arg call (and
 * test) keeps working unchanged.
 *
 * `unavailable` (CONTEXT.md, Unavailable; #1235) is not set here: `getLineup`
 * reads it off the Weekly projection read's Start verdict (ADR 0061), the one
 * producer, once the rows are annotated.
 */

function annotateLineupEntries(entries, {
  locked, byeByTeam, opponentByTeam = new Map(), oddsByGameKey = new Map(), weatherByGameKey = new Map(), selectedWeek,
}) {
  return entries.map((row) => {
    const byeWeek = byeByTeam.get(row.nfl_team) ?? null;
    const onBye = !row.spent && byeWeek === selectedWeek;
    const team = normalizeNflTeam(row.nfl_team);
    const schedule = opponentByTeam.get(team) ?? null;
    return {
      ...row,
      bye_week: byeWeek,
      locked: row.spent || locked.has(row.id),
      onBye,
      valid_stash: row.slot === IR && isValidStash(row),
      opponent: schedule?.opponent ?? null,
      kickoff: schedule?.kickoffAt ?? null,
      game_key: schedule?.gameKey ?? null,
      // #1329 (ADR 0037): the Ledger row's own Line and weather, read once
      // per distinct game key by `getLineup` and looked up here per row -
      // never re-fetched or re-derived per row.
      line: lineFor(schedule, team, oddsByGameKey),
      weather: weatherFor(schedule, weatherByGameKey),
    };
  });
}

async function loadLeagueAndTeam(client, { leagueId, userId, forUpdate = false, league: held = null }) {
  // A caller that already read the league row (the start/sit advice) hands it
  // in rather than buying the same read a second time.
  const league = held || (await client.query(
    `SELECT * FROM "leagues" WHERE "id" = $1`,
    [leagueId]
  )).rows[0];
  if (!league) throw new LineupError(404, 'league not found');
  const team = await requireMember(client, { leagueId, userId, forUpdate });
  return { league, team };
}

/**
 * The Edge line's `factor` kind (CONTEXT.md, Edge line; #1235): the
 * largest-magnitude Factor from the player's Weekly projection, phrased with
 * the SAME manager-facing copy LineupScreen.jsx's `factorChipsFor` already
 * established for these four factors - never new explanation copy, per the
 * pre-launch ruling on #1235. `factors` is the v2 projection's `factors`
 * object (projectionModel.js's `projectPlayer`); a factor with no
 * `pointsContribution` (unavailable, or - weather - structurally always
 * zero, see projectionModel.js) can never win, so the priority rule this
 * feeds naturally falls through to `pace`/`result`/`none` once every factor
 * is neutral.
 */
const EDGE_FACTOR_KEYS = ['opponent', 'homeAway', 'versusOpponent', 'weather'];

function factorEdgeText(factors) {
  if (!factors) return null;
  let winner = null;
  for (const key of EDGE_FACTOR_KEYS) {
    const factor = factors[key];
    if (!factor || !factor.available || factor.pointsContribution == null) continue;
    const magnitude = Math.abs(factor.pointsContribution);
    if (magnitude === 0) continue;
    if (!winner || magnitude > winner.magnitude) winner = { key, magnitude, factor };
  }
  if (!winner) return null;
  const { key, factor } = winner;
  if (key === 'opponent') {
    const value = factor.pointsContribution;
    return `Matchup ${value > 0 ? '+' : ''}${value}`;
  }
  if (key === 'homeAway') return factor.isHome ? 'Home' : 'Away';
  if (key === 'versusOpponent') return `${factor.meetings} prior meetings`;
  return factor.shortForecast || null; // weather: never actually wins today, see above
}

/**
 * The Edge line's `bench-above-starter` kind: is `entry` a bench player
 * eligible, by the league's own slot rules (`slotEligible`, FLEX included),
 * for a starting slot whose CURRENT occupant projects below him? The first
 * such starter found wins; `entries` is already ordered by position and name
 * (the entries query's own ORDER BY), so the result is deterministic without
 * a tie-break rule of its own. The comparison refuses either side in
 * `wontStart` (#2066; CONTEXT.md, Unavailable: every surface shows
 * the reason instead of a number, so no "Outprojects" is said of or against a
 * player who cannot play); a starter on a bye or Out is already a Lineup
 * problem, and the Start/sit advice owns that swap.
 */
function findBenchAboveStarter(entry, entries, rosterSlots, wontStart) {
  if (entry.slot !== BENCH || entry.projected_points == null) return null;
  // The Start verdict (spec #2042) refuses the comparison on either side: a
  // Position-baseline projection (#1776) is the position's average, not this
  // player's own evidence, a Backup quarterback (ADR 0057) will not play, and
  // an Unavailable player adds nothing. `wontStart` holds the ids whose verdict
  // is Unavailable or carries an untrusted number.
  if (wontStart.has(entry.id)) return null;
  for (const other of entries) {
    if (other === entry || other.slot === BENCH || other.slot === IR || other.spent) continue;
    if (other.projected_points == null || wontStart.has(other.id)) continue;
    if (!slotEligible(other.slot, entry.position, rosterSlots)) continue;
    if (entry.projected_points > other.projected_points) {
      return { slot: other.slot, name: other.name };
    }
  }
  return null;
}

/**
 * The Edge line itself (CONTEXT.md, Edge line; ADR 0037; #1235): one typed
 * `{ kind, text }`, first match wins, in the priority the issue and the
 * pre-launch ruling pin:
 *
 *   1. `injury`              - the player carries any injury designation.
 *   2. `bench-above-starter` - a bench slot only.
 *   3. `factor`              - the largest-magnitude Factor with existing chip copy.
 *   4. `pace`                - his game is in progress.
 *   5. `result`              - his game is final.
 *   6. `none`                - nothing above applied.
 *
 * House style: no em-dashes in any text composed here - it is user-facing
 * copy. `entry.injury_detail` rides the `players` row already selected for
 * `injury_status`; when the feed carries no detail the text is the
 * designation name alone (pre-launch ruling: no migration in this ticket).
 */
function computeEdgeLine(entry, { entries, rosterSlots, wontStart, factors, liveStatus, actualPoints, now }) {
  if (entry.injury_status) {
    const name = injuryDesignationName(entry.injury_status);
    const detail = entry.injury_detail;
    return { kind: 'injury', text: detail ? `${name}, ${detail}` : name };
  }
  const bench = findBenchAboveStarter(entry, entries, rosterSlots, wontStart);
  if (bench) return { kind: 'bench-above-starter', text: `Outprojects ${bench.name} at ${bench.slot}` };
  const factorText = factorEdgeText(factors);
  if (factorText) return { kind: 'factor', text: factorText };
  const gameState = gameStateFor({
    liveStatus, kickoffAt: entry.kickoff, onBye: Boolean(entry.onBye), points: actualPoints, now,
  });
  // Both texts read `entry.projected_points` - the Point estimate
  // (CONTEXT.md, The projection engine; #1482, #1483), the SAME field the
  // Ledger row now headlines and `findBenchAboveStarter` already compared -
  // never `entry.projection` (the distribution's bare mean), so a live or
  // final row's own Edge line can never quote a different number than the
  // one printed beside it. `pointEstimateFor` (projection.service.js) picks
  // this field per the run's own model version, so reading it here (rather
  // than reasoning about "median" or "mean" in this file) keeps this text
  // correct under whichever statistic a future model version ranks by.
  if (gameState === 'in_progress' && Number.isFinite(entry.projected_points) && entry.projected_points > 0
      && Number.isFinite(actualPoints)) {
    const pct = Math.round((actualPoints / entry.projected_points) * 100);
    return {
      kind: 'pace',
      text: `${pct}% of projection so far (${round2(actualPoints)} of ${round2(entry.projected_points)} pts)`,
    };
  }
  if (gameState === 'final' && Number.isFinite(entry.projected_points) && Number.isFinite(actualPoints)) {
    const diff = round2(actualPoints - entry.projected_points);
    const verb = diff >= 0 ? 'Beat' : 'Fell short of';
    return {
      kind: 'result',
      text: `${verb} projection by ${round2(Math.abs(diff))} pts (${round2(actualPoints)} of ${round2(entry.projected_points)})`,
    };
  }
  return { kind: 'none', text: null };
}

/**
 * Fetch the caller's lineup for a week, annotated with per-player locked,
 * bye_week, and onBye metadata. The current or a past week is materialized and
 * kept; a week after the League's current one is shown carried forward from the
 * latest earlier week, and its rows are not kept (#3377).
 */
async function getLineup({ leagueId, userId, week, now = new Date(), league: heldLeague = null }) {
  // `now` is the time the lock is read at (#1862): the override capture asks
  // for the lineup as it stood a minute before a kickoff, so the players
  // locking then still read as movable.
  return withTransaction(
    pool,
    async (client) => {
      const { league, team } = await loadLeagueAndTeam(client, { leagueId, userId, league: heldLeague });
      const season = league.current_season;
      const targetWeek = week || league.current_week;

      const endPreview = await materializeLineupForRead(client, { leagueId, teamId: team.id, season, week: targetWeek, league });

      // A SETTLED week is read AS PLAYED, never through the current roster
      // (CONTEXT.md, Settle pass, and #982). The roster join is right for a live
      // week and wrong for a settled one: it drops the players who played the
      // week and have since left, which is why the redraft path had to put the
      // departed STARTERS back with `spentStartingSlots` and best ball, which
      // skips that call, put nobody back at all.
      const asPlayed = await isFinalWeekForTeam(client, {
        leagueId, teamId: team.id, season, week: targetWeek,
      });
      const rosterJoin = asPlayed ? '' : `JOIN "team_players" ON "team_players"."team_id" = "lineup_entries"."team_id"
         AND "team_players"."player_id" = "lineup_entries"."player_id"`;
      // `rowsHeldAsPlayed` reads `player_id` while everything downstream keys on
      // `players.id`; the schedule-key guard above turns a caller reaching for
      // the wrong one into a throw rather than an empty exclusion set, so the
      // settled read selects the column the helper actually reads.
      const asPlayedColumn = asPlayed ? `,
              "lineup_entries"."player_id"` : '';
      const entriesResult = await client.query(
        `SELECT "players"."id", "players"."name", "players"."position", "players"."nfl_team",
                "players"."injury_status", "players"."injury_detail", "players"."photo_url",
                "lineup_entries"."slot", "lineup_entries"."ir_attested",
                "player_stats"."stats" AS "week_stats",
                ${nflRosterStatusColumn()}${asPlayedColumn}
         FROM "lineup_entries"
         ${rosterJoin}
         JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
         LEFT JOIN "player_stats" ON "player_stats"."player_id" = "lineup_entries"."player_id"
           AND "player_stats"."season" = "lineup_entries"."season"
           AND "player_stats"."week" = "lineup_entries"."week"
         WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2
           AND "lineup_entries"."week" = $3
         ORDER BY "players"."position", "players"."name"`,
        [team.id, season, targetWeek]
      );
      const entries = asPlayed
        ? await rowsHeldAsPlayed(client, {
          league, teamId: team.id, season, week: targetWeek, rows: entriesResult.rows,
        })
        : entriesResult.rows;
      // No `spent` list on a settled week. It exists to put back the rows the
      // roster join removed and to keep their starting slots occupied for
      // validation; with the join gone those rows arrive on their own, and a
      // settled week is not editable, so there is nothing to validate. Computing
      // both would list a departed starter twice.
      const spent = asPlayed || league.best_ball
        ? []
        : await spentStartingSlots(client, { teamId: team.id, season, week: targetWeek });

      // The week's rows are read. Ended here, before the projection read: that read can write a
      // run on this connection, and a rollback after it would take the run with it (#3377).
      await endPreview();

      // Entries and spent rows share one player id list (#1235, f2): a spent
      // row is a settled week's record of a departed starter (CONTEXT.md,
      // Lineup entry) and the ticket draws no exception for it, so it joins
      // the SAME single projection read below rather than a second one.
      const allRows = [...entries, ...spent];
      const playerIds = [...new Set(allRows.map((row) => row.id))];
      // Load lazily because scoring.service imports lineup.service. Passing the
      // League and these roster ids selects the scoring-aware weekly engine,
      // rather than the pool-wide extrapolator or a season-level estimate.
      // Same reason `scoring.service`'s `calculateFantasyPoints`/`rulesForLeague`
      // are required lazily just below: both modules require `lineup.service`,
      // so a top-level require here would cycle (`generateProjections`'s and
      // `rowsHeldAsPlayed`'s own comments note the same constraint).
      const projectionService = require('./projection.service');
      const { rulesForLeague, calculateFantasyPoints } = require('./scoringRules');
      const rules = rulesForLeague(league);
      // The Weekly projection result object (#1703): `getWeeklyProjections`
      // handles an empty player set on its own (a valid all-null result), so
      // there is no separate bare-Map fallback to keep byte-identical here.
      // On the transaction's client: a pool read here borrows a second connection while this one is held.
      const weeklyResult = await projectionService.getWeeklyProjections({
        season,
        week: targetWeek,
        league,
        playerIds,
        client,
      });
      // One entry per player: the mean/Floor(p10)/Ceiling(p90) that back the
      // Ledger row's Weekly projection (CONTEXT.md, Lineup entry; #1235,
      // pre-launch ruling 2). All three come off the SAME `detailFor` result
      // (the result object's own accessor, #1703), so they are null together
      // whenever it has no estimate - never derived separately here.
      // `week_stats` (the raw player_stats row this row's own SELECT already
      // joined, `entries` and `spent` alike) is consumed here and stripped:
      // it is an internal input to the Edge line below, never a field the
      // wire carries.
      for (const row of allRows) {
        row.projected_points = weeklyResult.pointsFor(row.id);
        const dist = weeklyResult.detailFor(row.id);
        const mean = Number(dist?.mean);
        row.projection = dist?.mean == null || !Number.isFinite(mean) ? null : mean;
        const p10 = Number(dist?.p10);
        row.floor = dist?.p10 == null || !Number.isFinite(p10) ? null : p10;
        const p90 = Number(dist?.p90);
        row.ceiling = dist?.p90 == null || !Number.isFinite(p90) ? null : p90;
        row.actualPoints = row.week_stats ? calculateFantasyPoints(row.week_stats, rules) : null;
        delete row.week_stats;
      }

      const locked = await lockedPlayerIds(client, {
        season,
        week: targetWeek,
        now,
        players: entries.map((row) => ({ id: row.id, nflTeam: row.nfl_team })),
      });
      const byeByTeam = await computeByeWeeks(entries.map((row) => row.nfl_team), season, { client });
      // The opponent join (#1132, widened by #1235 for kickoff/game key): one
      // read of the week's schedule, covering both `entries` and `spent` rows
      // since it is keyed by team rather than by roster membership, unlike
      // `computeByeWeeks` above.
      const opponentByTeam = await weekOpponents(client, { season, week: targetWeek });
      // The Edge line's live half (#1235): one read of the live score table
      // for the week, alongside the schedule read above.
      const liveByTeam = await weekLiveGameStates(client, { season, week: targetWeek });

      // The Ledger row's Line and weather (#1329, ADR 0037, ADR 0039): read
      // once per distinct game key across every row this pass annotates
      // (`entries` and `spent` alike, the same population `opponentByTeam`
      // already covers), never once per row. The odds read reuses the seam
      // `projection.service.js` already calls, with no `observedAtOrBefore`
      // (ADR 0039: a live read passes no cutoff, that bound is holdout
      // capture's alone); the weather read is new, scoped to only the game
      // keys this pass needs.
      const gameKeysThisWeek = [...new Set(
        allRows
          .map((row) => opponentByTeam.get(normalizeNflTeam(row.nfl_team))?.gameKey)
          .filter(Boolean)
      )];
      const oddsProvider = getVegasOddsProvider();
      const oddsByGameKey = oddsProvider.available
        ? await oddsProvider.getWeeklyOdds({ season, week: targetWeek, client })
        : new Map();
      const weatherByGameKey = await weekWeather(client, { gameKeys: gameKeysThisWeek });

      const settings = parseLineupSettings(league);
      const annotated = annotateLineupEntries(
        allRows,
        { locked, byeByTeam, opponentByTeam, oddsByGameKey, weatherByGameKey, selectedWeek: targetWeek }
      );
      // The Edge line itself, over every row - `entries` AND `spent` alike
      // (#1235, f2). Computed after `annotateLineupEntries` so every row
      // already carries its own `kickoff` and the roster-wide
      // `bench-above-starter` comparison reads every entry's finished
      // `projected_points`. A spent row is still excluded as the STARTER side
      // of that comparison (`findBenchAboveStarter`'s own `other.spent`
      // guard): a bench player outprojecting a departed starter's frozen
      // record is not a seat he could actually take.
      const annotatedById = new Map(annotated.map((row) => [row.id, row]));
      // The Start verdict (CONTEXT.md; spec #2042; ADR 0061) is the one field
      // each row carries, straight from the Weekly projection read, the one
      // producer: Position-baseline (`no_history`, #1775) and Backup quarterback
      // (`backup`, ADR 0057) are its reasons, and bye, No NFL team, Practice
      // squad, Out and IR are its Unavailable ones. `wontStart` is Unavailable, or a number that is not his
      // evidence, built for every row BEFORE any Edge line, since
      // `findBenchAboveStarter` reads it off the other entries too.
      const wontStart = new Set();
      for (const row of annotated) {
        const verdict = weeklyResult.startVerdictFor(row.id);
        if (verdict.outcome === 'unavailable' || !verdict.numberTrusted) wontStart.add(row.id);
        row.startVerdict = verdict;
      }
      for (const row of allRows) {
        const annotatedRow = annotatedById.get(row.id);
        // The full factors object exactly as the engine produced it (#1703),
        // through the result object's own accessor rather than indexing
        // `.projection.factors` off a legacy-map value.
        const factors = weeklyResult.factorsFor(row.id);
        annotatedRow.edge = computeEdgeLine(annotatedRow, {
          entries: annotated,
          rosterSlots: settings.rosterSlots,
          wontStart,
          factors,
          liveStatus: liveByTeam.get(normalizeNflTeam(row.nfl_team)) ?? null,
          actualPoints: row.actualPoints,
          now,
        });
        // #1281: the largest Factor's explanation, on the wire beside the
        // Edge line rather than as a kind of it - the SAME factorEdgeText()
        // call `computeEdgeLine` uses, but independent of which kind wins,
        // so an injured or bench-above-starter player still carries it (the
        // Edge line's own priority order, #1235, is unchanged). Null when no
        // factor applies.
        annotatedRow.factorExplanation = factorEdgeText(factors);
        // Kept on the wire as `actualPoints` (#1237, ADR 0037's Ledger row:
        // "projection and points"): the client's points cell reads this
        // directly rather than re-deriving it, the same way it already reads
        // `projection`/`floor`/`ceiling` as the server's own numbers.
      }

      // Returning COMMITs (ADR 0033). The reads above happen in one transaction.
      // Only a current or past week keeps the rows they materialized (a later
      // week's roll back once its entries are read, #3377). The assembly below
      // is pure.
      return {
        leagueId: league.id,
        teamId: team.id,
        season,
        week: targetWeek,
        currentWeek: league.current_week,
        rosterSlots: settings.rosterSlots,
        benchSlots: settings.benchSlots,
        irSlots: settings.irSlots,
        entries: annotated,
      };
    },
    { label: 'get-lineup' }
  );
}

const isStartingSlot = (slot) => slot != null && slot !== BENCH && slot !== IR;

/**
 * Pure: everything a lineup save decides, from the rows it read (spec #2042,
 * ADR 0058). `rows` are the team-week's lineup entries (player_id, slot,
 * ir_attested, position, name, injury_status), `locked` a Set of locked player
 * ids, `spent` the surviving as-played starting rows, `attested` the ids that
 * stood attested before the save, `calledShot` the team's open Called shot
 * { id, starterId, benchedId, locked } or null. Never mutates `rows`.
 *
 * Returns { changed, attestationCleared, voidCalledShot, undoable,
 * irreversible, error }. `error` is { statusCode, message, code } for a
 * refused save (the other fields are then empty). `irreversible` lists what
 * an Undo could not put back (`ir_override`, `called_shot`); a save with any
 * is not `undoable`.
 */
function planLineupSave({ rows, moves, locked, spent, attested, settings, bestBall, calledShot }) {
  const refuse = (statusCode, message, code) => ({
    changed: [], attestationCleared: [], voidCalledShot: false, undoable: true, irreversible: [],
    error: { statusCode, message, code },
  });
  const entries = rows.map((r) => ({ ...r }));
  const byPlayer = new Map(entries.map((r) => [r.player_id, r]));
  // Who occupies an invalid stash BEFORE this save's moves (#1480). The move
  // that takes one of them to BENCH is forgiven one bench seat below; the set
  // is read now because the moves mutate these rows in place.
  const staleStashIds = new Set(
    bestBall ? [] : entries.filter((r) => r.slot === IR && !isValidStash(r)).map((r) => r.player_id)
  );
  // The pre-save slots: the repair and the moves mutate the rows in place, and
  // the validation forgives only the overflow that stood before this save.
  const baseline = entries.map((r) => ({ player_id: r.player_id, slot: r.slot }));

  const changedByPlayer = new Map();
  const markChanged = (entry) => changedByPlayer.set(entry.player_id, entry);
  // Older first-week materializations placed every player on BENCH. Repair
  // only that impossible state before applying the manager's requested
  // moves; a partial or legal lineup remains entirely manager-controlled.
  const allBenchOverflow = !bestBall
    && entries.length > settings.benchSlots
    && entries.every((entry) => entry.slot === BENCH);
  if (allBenchOverflow) {
    // The repair seats starters only into the seats actually free: a spent
    // slot's seat is already taken by the surviving row (#627).
    const spentBySlot = {};
    for (const row of spent) spentBySlot[row.slot] = (spentBySlot[row.slot] || 0) + 1;
    const { starters } = seedLineup(
      entries
        .filter((entry) => !locked.has(entry.player_id))
        .map(({ player_id, position }) => ({ playerId: player_id, position })),
      settings.rosterSlots.map((slot) => ({
        ...slot,
        count: Math.max(0, slot.count - (spentBySlot[slot.key] || 0)),
      }))
    );
    for (const starter of starters) {
      const entry = byPlayer.get(starter.playerId);
      entry.slot = starter.slot;
      entry.ir_attested = false;
      markChanged(entry);
    }
  }
  for (const move of moves) {
    const entry = byPlayer.get(move.playerId);
    if (!entry) return refuse(404, `player ${move.playerId} is not on your roster`);
    if (entry.slot === move.slot) continue;
    if (bestBall
        && (!BEST_BALL_MANAGED_SLOTS.has(entry.slot) || !BEST_BALL_MANAGED_SLOTS.has(move.slot))) {
      return refuse(409, 'best-ball managers may move players only between BENCH and IR');
    }
    // The stale IR-stash lock exception: the one locked move allowed.
    const resolvesStaleIrStash = !bestBall
      && entry.slot === IR
      && move.slot === BENCH
      && !isValidStash(entry);
    if (!resolvesStaleIrStash && locked.has(entry.player_id)) {
      return refuse(409, 'that player is locked; his game has started', 'LINEUP_LOCKED');
    }
    entry.slot = move.slot;
    // A manager-initiated move ends any commissioner attestation on this
    // player right here (#100), so the rule below judges the post-move stash
    // by the normal gate - moving an attested player out and back within one
    // save cannot relaunder the override.
    entry.ir_attested = false;
    markChanged(entry);
  }

  const invalidStash = entries.find((entry) => entry.slot === IR && !isValidStash(entry));
  if (invalidStash) {
    return refuse(
      400,
      `${invalidStash.name} cannot remain in IR; current injury designation: ${injuryDesignationName(invalidStash.injury_status)}`
    );
  }

  // A full bench must never wedge the resolution (#1480). The occupant who
  // ENDS this save on BENCH is forgiven one seat: the inherited overflow of
  // one that leaves behind is exactly what validateLineup already tolerates
  // on every later save. Forgiveness is counted per resolving occupant and
  // only for himself: a second bench arrival in the same save, or the
  // occupant passing through BENCH on his way to a starting slot while
  // someone else takes the seat, is still refused at the ordinary cap.
  const benchForgiven = [...staleStashIds].filter((id) => byPlayer.get(id).slot === BENCH).length;
  const baselineBench = baseline.filter((entry) => entry.slot === BENCH).length;
  const validationSettings = benchForgiven > 0
    ? { ...settings, benchSlots: Math.max(settings.benchSlots, baselineBench) + benchForgiven }
    : settings;
  const league = { best_ball: bestBall };
  const errors = validateLineup(
    entriesForLineupValidation(entries, league).map((e) => ({ playerId: e.player_id, position: e.position, slot: e.slot })),
    { ...validationSettings, baseline: entriesForLineupValidation(baseline, league), spent }
  );
  if (errors.length > 0) return refuse(400, errors.join('; '));

  const changed = [...changedByPlayer.values()];
  const attestationCleared = [...new Set(changed.map((e) => e.player_id))].filter((id) => attested.has(id));
  // A save made before either shot player locks that contradicts the open
  // Called shot voids it in the same write (ADR 0058): the starter left his
  // starting slot, or the benched player took one.
  const holds = calledShot
    && isStartingSlot(byPlayer.get(calledShot.starterId)?.slot)
    && !isStartingSlot(byPlayer.get(calledShot.benchedId)?.slot);
  const voidCalledShot = Boolean(calledShot) && !calledShot.locked && !holds;
  const irreversible = [
    ...(attestationCleared.length > 0 ? ['ir_override'] : []),
    ...(voidCalledShot ? ['called_shot'] : []),
  ];
  return { changed, attestationCleared, voidCalledShot, undoable: irreversible.length === 0, irreversible, error: undefined };
}


/**
 * Apply one or more slot moves atomically. The team row is locked so
 * concurrent edits serialize; the FINAL lineup is validated against the
 * league's slot counts. Moves touching a locked player are rejected except
 * when the move takes that player out of IR to resolve an invalid stash.
 */
async function setLineup({ leagueId, userId, week, moves }) {
  if (!Array.isArray(moves) || moves.length === 0) {
    throw new LineupError(400, 'moves must be a non-empty array of { playerId, slot }');
  }
  for (const move of moves) {
    if (!Number.isInteger(move.playerId) || typeof move.slot !== 'string') {
      throw new LineupError(400, 'each move needs an integer playerId and a string slot');
    }
  }

  return withTransaction(
    pool,
    async (client) => {
      const { league, team } = await loadLeagueAndTeam(client, { leagueId, userId, forUpdate: true });
      // No lineups in a pick'em-only league. Message-only like the best-ball
      // refusal below: team.router renders coded errors as { error: code }, which
      // the lineup screen would toast verbatim.
      if (isPickemOnly(league)) throw new LineupError(409, PICKEM_ONLY_MESSAGE);
      const season = league.current_season;
      const targetWeek = week || league.current_week;
      if (targetWeek < league.current_week) {
        throw new LineupError(409, 'cannot edit a past week');
      }

      await materializeLineup(client, { leagueId, teamId: team.id, season, week: targetWeek, league });

      const entriesResult = await client.query(
        `SELECT "lineup_entries"."player_id", "lineup_entries"."slot",
                "lineup_entries"."ir_attested",
                "players"."name", "players"."position", "players"."nfl_team",
                "players"."injury_status"
         FROM "lineup_entries"
         JOIN "team_players" ON "team_players"."team_id" = "lineup_entries"."team_id"
           AND "team_players"."player_id" = "lineup_entries"."player_id"
         JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
         WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2
           AND "lineup_entries"."week" = $3
         FOR SHARE OF "players"`,
        [team.id, season, targetWeek]
      );
      const rows = entriesResult.rows;
      const locked = await lockedPlayerIds(client, {
        season,
        week: targetWeek,
        players: rows.map((row) => ({ id: row.player_id, nflTeam: row.nfl_team })),
      });
      const settings = parseLineupSettings(league);
      // A slot a surviving as-played row occupies is spent (#627): the row will
      // settle, so it counts against the cap even though the roster-joined read
      // above cannot see it. Fetched AFTER that read on purpose: a drop can
      // commit mid-transaction (drops lock the league row, this transaction
      // only the team row), and this order can only see the departing player in
      // at least one of the two sets, never in neither. Skipped in best ball,
      // whose validation covers IR rows alone. The rows are counted, never
      // movable, and never in the baseline (starting caps are absolute, #622).
      const spent = league.best_ball
        ? []
        : await spentStartingSlots(client, { teamId: team.id, season, week: targetWeek });
      // Lazy: lineupOverride.service requires this module at load.
      const { loadOpenShotForSave, voidShot } = require('./lineupOverride.service');
      const calledShot = await loadOpenShotForSave(client, { teamId: team.id, season, week: targetWeek });

      const plan = planLineupSave({
        rows,
        moves,
        locked,
        spent,
        // Who stood attested BEFORE this save (#1969): the moves clear the flag
        // and the response names whose attestation they ended.
        attested: new Set(rows.filter((r) => r.ir_attested).map((r) => r.player_id)),
        settings,
        bestBall: Boolean(league.best_ball),
        calledShot,
      });
      if (plan.error) throw new LineupError(plan.error.statusCode, plan.error.message, plan.error.code);

      for (const entry of plan.changed) {
        await client.query(
          `UPDATE "lineup_entries" SET "slot" = $1, "ir_attested" = false, "updated_at" = now()
           WHERE "team_id" = $2 AND "season" = $3 AND "week" = $4 AND "player_id" = $5`,
          [entry.slot, team.id, season, targetWeek, entry.player_id]
        );
      }
      // The attestation must not outlive the manager's move in weeks that were
      // materialized ahead of time (#100): the weekly copy-forward would have
      // planted the attested stash there already, and nothing later rewrites
      // it. Earlier weeks keep their history.
      const movedPlayerIds = [...new Set(plan.changed.map((entry) => entry.player_id))];
      if (movedPlayerIds.length > 0) {
        await client.query(
          `UPDATE "lineup_entries" SET "ir_attested" = false, "updated_at" = now()
           WHERE "team_id" = $1 AND "season" = $2 AND "week" > $3
             AND "player_id" = ANY($4::int[]) AND "ir_attested"`,
          [team.id, season, targetWeek, movedPlayerIds]
        );
      }
      // Leaving IR governs this week forward as well (#3377): a later week
      // saved ahead of time still holds the stash and would put him back in
      // IR when it arrives.
      await benchLaterIrStashes(client, {
        teamId: team.id,
        season,
        week: targetWeek,
        playerIds: rows
          .filter((row) => row.slot === IR
            && plan.changed.some((entry) => entry.player_id === row.player_id && entry.slot !== IR))
          .map((row) => row.player_id),
      });
      // The contradicted Called shot is voided in this same transaction (ADR
      // 0058): a failing void rolls the lineup UPDATEs back with it.
      if (plan.voidCalledShot) await voidShot(client, calledShot.id);
      // Returning COMMITs the writes above (ADR 0033). Every refusal in this
      // body throws, so a rejected save rolls back rather than committing.
      return {
        leagueId,
        teamId: team.id,
        season,
        week: targetWeek,
        updated: plan.changed.length,
        undoable: plan.undoable,
        irreversible: plan.irreversible,
      };
    },
    { label: 'set-lineup' }
  );
}

/**
 * Draft completion's lineup seed (#1569). `materializeLineup`'s first-ever
 * seed only ever sees the team's roster as it stood at that moment (#1569
 * root cause: `benchAcquiredPlayer` runs it on the team's very FIRST pick,
 * over a one-player roster, so it seats one starter and every later pick
 * lands on BENCH). Draft-time rows are per-pick machinery output, not a
 * manager's lineup, so this OVERWRITES every rostered player's current-week
 * slot from a fresh `optimalLineup` run over the FULL post-draft roster:
 * starters to their slots, everyone else BENCH, with no standing attestation.
 * A manager's first deliberate lineup is whatever they save after the draft.
 *
 * Best-ball leagues score every rostered player server-side and never read a
 * starting slot (the same `league.best_ball` guard `materializeLineup` uses
 * at its own seed), so they get no lineup writes at all.
 *
 * Must run inside the caller's transaction, after the season schedule exists
 * and before the completion activity is appended (#789 ordering).
 * `completeDraft` is the one caller.
 */
async function seedDraftedLineups(client, { league }) {
  if (!league || league.best_ball) return;
  const { id: leagueId, current_season: season, current_week: week } = league;
  const { rosterSlots } = parseLineupSettings(league);

  const teamsResult = await client.query(
    `SELECT "id" FROM "teams" WHERE "league_id" = $1`,
    [leagueId]
  );

  for (const { id: teamId } of teamsResult.rows) {
    const roster = await teamRosterForLineup(client, teamId);
    if (roster.length === 0) continue;

    const { starters } = seedLineup(
      roster.map(({ player_id, position }) => ({ playerId: player_id, position })),
      rosterSlots
    );
    const starterSlots = new Map(starters.map((s) => [s.playerId, s.slot]));

    for (const { player_id: playerId } of roster) {
      await client.query(
        `INSERT INTO "lineup_entries" ("league_id", "team_id", "player_id", "season", "week", "slot", "ir_attested")
         VALUES ($1, $2, $3, $4, $5, $6, false)
         ON CONFLICT ("team_id", "season", "week", "player_id")
         DO UPDATE SET "slot" = EXCLUDED."slot", "ir_attested" = false, "updated_at" = now()`,
        [leagueId, teamId, playerId, season, week, starterSlots.get(playerId) || BENCH]
      );
    }
  }
}

/**
 * Pure: what the Optimizer may not move (Held), computed once for every caller.
 * A kicked-off starter keeps his slot (`pinned`), a kicked-off bench player is
 * no candidate, and an open Called shot's pair is held as a kicked-off pair is:
 * its starter pinned, its benched player no candidate. The shot holds only
 * while the lineup still matches it (starter starting, benched player benched).
 * An IR occupant is never a candidate.
 *
 * entries: [{ playerId, position, slot, locked? }]; slot includes BENCH/IR.
 * Returns `{ entries, pinned, candidates }`: `entries` is the input with
 * `locked` set for the shot's pair, `pinned` the Map playerId -> slot that
 * `optimalLineup` takes, `candidates` the players it may place.
 */
function heldLineup(entries, { calledShot = null } = {}) {
  const list = entries || [];
  const isStarter = (e) => e.slot !== BENCH && e.slot !== IR;
  const held = new Set();
  if (calledShot) {
    const starter = list.find((e) => e.playerId === calledShot.starterId);
    const benched = list.find((e) => e.playerId === calledShot.benchedId);
    if (starter && benched && isStarter(starter) && benched.slot === BENCH) {
      held.add(calledShot.starterId);
      held.add(calledShot.benchedId);
    }
  }
  const marked = list.map((e) => ({ ...e, locked: Boolean(e.locked) || held.has(e.playerId) }));
  const pinned = new Map();
  const candidates = [];
  for (const e of marked) {
    if (e.slot === IR) continue;
    if (e.locked) {
      if (isStarter(e)) pinned.set(e.playerId, e.slot);
      continue;
    }
    candidates.push({ playerId: e.playerId, position: e.position });
  }
  return { entries: marked, pinned, candidates };
}

/**
 * The first lineup of a roster that has no points yet (the materialize seeds):
 * every player is worth a little, earlier listed worth more, so the Optimizer
 * seats as many as legally fit and ties go to the first listed.
 *
 * Required here, not at load: lineupOptimizer requires this module for
 * `slotEligible`, so a top-level require would close the cycle.
 */
function seedLineup(players, rosterSlots) {
  const { optimalLineup } = require('./lineupOptimizer');
  const pointsFor = new Map(players.map((p, i) => [p.playerId, players.length - i]));
  return optimalLineup({ rosterSlots, candidates: players, pointsFor });
}

module.exports = {
  LineupError,
  DEFAULT_ROSTER_SLOTS,
  POSITION_GROUPS,
  expandEligibility,
  rosterablePositions,
  slotEligible,
  parseLineupSettings,
  validateLineup,
  entriesForLineupValidation,
  materializeLineup,
  materializeLineupForRead,
  benchLaterIrStashes,
  benchAcquiredPlayer,
  seedDraftedLineups,
  removeLineupEntries,
  spentStartingSlots,
  currentWeekEntry,
  restoreInterruptedStash,
  lockedPlayerIds,
  kickedOffTeams,
  weekLastKickoff,
  playersNotHeldAtKickoff,
  playersNotHeldAtLastKickoff,
  rowsHeldAsPlayed,
  liveStartersHeld,
  onRosterColumn,
  annotateLineupEntries,
  getLineup,
  setLineup,
  planLineupSave,
  heldLineup,
  weekLiveGameStates,
};
