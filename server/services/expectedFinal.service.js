const pool = require('../modules/pool');
const projectionService = require('./projection.service');
const { computeByeWeeks } = require('./bye.service');
const { normalizeNflTeam } = require('./nflTeam');
const { parseLineupSettings, liveStartersHeld } = require('./lineup.service');
const { optimalLineup } = require('./lineupOptimizer');
const { gameStateFor } = require('./gameState');
const { gameFractionRemaining, varianceRemaining, winProbabilityV2 } = require('./winProbability');
const { round2 } = require('./scoringRules');

/**
 * Expected final (CONTEXT.md, Scoring and the week): a starter's, or a
 * team's, points at the end of the week as best known now. Per starter it is
 * his weekly projection before his kickoff, his points so far plus any
 * projection times the fraction of his game still to play while it is in
 * progress, and his points alone once it is final. A team's is the sum over
 * its starters. The fraction is win probability v2's (`gameFractionRemaining`:
 * the live clock, half at the half or when the clock cannot be read), so a
 * slow starter deep in his game no longer counts his whole projection, and a
 * fast one still adds his share of the time left (#1999).
 * Players remaining is the count of starters whose game has not finished.
 *
 * One producer for every surface: the matchup list route, the matchup detail
 * route and the live score sync's `scores:updated` emit all read this, so a
 * card, the page it opens and the socket that refreshes both cannot disagree.
 * Nothing is persisted: every input (lineup rows, this week's stats, the
 * weekly projection run, the live game table, the schedule) is already
 * stored, and a stored copy of the answer would only be a second thing to
 * keep fresh.
 *
 * Inputs and rules:
 *  - Starters are the team's non-BENCH, non-IR lineup rows joined to the
 *    current roster (team_players), the same population the detail route
 *    and the live score read. No lineup is materialized here: a list GET
 *    must not write a dozen teams' rows; the week advance and the first
 *    score sync do that.
 *  - Projection is the weekly (league-aware) engine, the number the Lineup
 *    page shows, under the same availability rule: bye, Out and IR count as
 *    zero before kickoff.
 *  - Game state is `live_game_states.game_status` for the starter's NFL
 *    team, matched on the normalized team code. With no row yet, the
 *    schedule's kickoff decides: before it, not started; after it, in
 *    progress. A starter on bye has no game and is final at his points. A
 *    starter with points on the board is in progress whatever the table
 *    says, since points prove the game began.
 *  - Best-ball leagues use every current non-IR candidate, then choose the
 *    optimal legal lineup on per-player expected finals. That makes the
 *    figure converge with best-ball scoring once every game is final.
 *  - Best-effort: a failed projection read answers no expected final at
 *    all (an empty result) rather than failing the caller. A figure built
 *    from actual points alone would read as a forecast of zero for every
 *    starter yet to kick off, which is worse than a dash.
 */

// A starter the availability verdict has not ruled out. No verdict (availability null) rules nobody out.
const stillInPlay = (starter) => !starter.availability || starter.availability.available !== false;

/**
 * The per-starter rule, pure. `gameState` is 'scheduled' | 'in_progress' |
 * 'final'; `gameFraction` (0..1) is how much of an in-progress game is left,
 * half when not given. Rounded to 2dp for display unless `round: false`, which
 * a caller summing several starters uses so the team total is rounded once.
 */
function expectedFinalForStarter({ projection, points, gameState, gameFraction = 0.5, round = true }) {
  const actual = Number(points) || 0;
  const proj = Number(projection) || 0;
  let value;
  if (gameState === 'final') value = actual;
  else if (gameState === 'in_progress') value = actual + proj * Math.min(1, Math.max(0, Number(gameFraction) || 0));
  else value = proj;
  return round ? round2(value) : value;
}

// `gameStateFor` and `NO_LIVE_ROW_FINAL_AFTER_MS` now live in `./gameState`
// (#1235), a pure leaf shared with `lineup.service.js`'s Edge line
// (`pace`/`result`): both surfaces must answer "is this game in progress or
// final" the same way, or the Lineup and the Matchup surfaces can disagree
// about the same game. Re-exported below unchanged, so every existing
// consumer of this module (including this file's own test) keeps resolving
// the identical function.

/** The earliest of the starters' kickoffs as an ISO string, or null. */
function earliestKickoff(starters) {
  let earliest = null;
  for (const s of starters) {
    if (!s.kickoffAt) continue;
    const at = new Date(s.kickoffAt);
    if (!Number.isFinite(at.getTime())) continue;
    if (earliest == null || at < earliest) earliest = at;
  }
  return earliest ? earliest.toISOString() : null;
}

/** The latest of the schedule rows' kickoffs as an ISO string, or null (#3624). */
function latestKickoff(scheduleRows) {
  const times = scheduleRows
    .filter((r) => r.kickoff_at)
    .map((r) => new Date(r.kickoff_at).getTime())
    .filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

/**
 * Expected finals for the given teams in one (season, week) of one league.
 * Returns a Map<teamId, { expectedFinal, playersRemaining, yetToPlay, starters, bench }>
 * with an entry only for teams that have at least one lineup row; `starters`
 * and `bench` are arrays of
 *   { playerId, position, projection, points, gameState, expectedFinal,
 *     availability: { available, reason } }
 * for callers that show per-player figures. Every lineup row, starter or
 * bench, is priced by the one rule (the weekly projection under the
 * availability rule: bye, Out and IR count zero, and the row says why); only
 * the starters are summed into the team's Expected final and counted as
 * Players remaining. Bench rows ride along so the detail route never runs a
 * second, differently-ruled projection read for them (#883). Best-ball
 * entries' `starters` are the optimizer's chosen lineup; which rows it chose
 * is not marked. `db` may be a pool or a checked-out client.
 */
async function expectedFinalsForWeek({ league, season, week, teamIds, db = pool, now = new Date() }) {
  const result = new Map();
  const ids = [...new Set((teamIds || []).map(Number).filter(Number.isFinite))];
  if (!league || ids.length === 0) return result;
  // Required lazily: scoring.service reads this module from inside its own
  // live-score pass, so a top-level require in both directions would leave
  // one side with an empty export object at load time.
  const { rulesForLeague, calculateFantasyPoints } = require('./scoringRules');
  const rules = rulesForLeague(league);

  const candidateRows = await db.query(
    `SELECT "lineup_entries"."team_id", "lineup_entries"."player_id", "lineup_entries"."slot",
            "players"."position", "players"."nfl_team", "player_stats"."stats",
            ("team_players"."player_id" IS NOT NULL) AS "on_roster"
     FROM "lineup_entries"
     LEFT JOIN "team_players" ON "team_players"."team_id" = "lineup_entries"."team_id"
       AND "team_players"."player_id" = "lineup_entries"."player_id"
     JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
     LEFT JOIN "player_stats" ON "player_stats"."player_id" = "lineup_entries"."player_id"
       AND "player_stats"."season" = $2 AND "player_stats"."week" = $3
     WHERE "lineup_entries"."team_id" = ANY($1)
       AND "lineup_entries"."season" = $2 AND "lineup_entries"."week" = $3
       AND "lineup_entries"."slot" != 'IR'
       AND ("team_players"."player_id" IS NOT NULL
         OR (NOT $4::boolean AND "lineup_entries"."slot" != 'BENCH'))`,
    // A standard starter dropped after his kickoff keeps his spared row
    // (#627) and counts as settle will count him; best ball and the bench
    // need the current roster (#2388).
    [ids, season, week, !!league.best_ball]
  );
  // Off-roster rows are the spared starters; only they go through the settle
  // filter, so the live total never counts a row settle takes off (#2391).
  const kickoffCache = new Map();
  const kept = new Set();
  for (const teamId of ids) {
    const rows = candidateRows.rows.filter((r) => r.team_id === teamId);
    for (const r of await liveStartersHeld(db, { league, teamId, season, week, rows, kickoffCache })) kept.add(r);
  }
  candidateRows.rows = candidateRows.rows.filter((r) => kept.has(r));
  if (candidateRows.rows.length === 0) return result;

  const playerIds = [...new Set(candidateRows.rows.map((r) => r.player_id))];
  const nflTeams = [...new Set(candidateRows.rows.map((r) => r.nfl_team).filter(Boolean))];

  const [projections, byeByTeam, liveRows, scheduleRows] = await Promise.all([
    // The Weekly projection result object (#1703): kept whole rather than
    // converted to the legacy map, so the per-starter loop below reads its
    // Point estimate through `pointsFor` instead of indexing `.points` off a
    // legacy-map value.
    projectionService
      .getWeeklyProjections({ season, week, league, playerIds })
      .then((run) => ({ ok: true, result: run }))
      .catch((err) => {
        console.error('expected final: weekly projections unavailable', err.message);
        return { ok: false, result: null };
      }),
    computeByeWeeks(nflTeams, season, { client: db }),
    db.query(
      `SELECT "home_team", "away_team", "game_status", "quarter", "time_remaining", "updated_at", "last_updated"
       FROM "live_game_states" WHERE "season" = $1 AND "week" = $2`,
      [season, week]
    ),
    db.query(
      `SELECT "nfl_team", "kickoff_at" FROM "nfl_games" WHERE "season" = $1 AND "week" = $2`,
      [season, week]
    ),
  ]);

  // No projection run means no expected final: a number built from actual
  // points alone would read as a forecast of zero for every starter who has
  // not kicked off yet, which is worse than a dash. The game-state
  // classification (live rows, schedule, points) needs no projection, so the
  // pass still runs and the caller still learns each starter's game state -
  // the Matchup status is a server fact that must stay truthful even when the
  // projection store is down (ADR 0030): a live score must never ride beside a
  // `scheduled` status. Only the figures (expected final, players remaining,
  // per-player projection) are withheld as null.
  const priced = projections.ok;

  // Both live and schedule maps are keyed by the normalized team code and
  // looked up the same way, so a DEF unit's full team name and Tank01's raw
  // abbreviation agree (the #423 / #425 pattern).
  const liveByTeam = new Map();
  const clockByTeam = new Map();
  // The live row's own quarter and clock, unjoined, for win probability v2's
  // fraction of a game still to play (shadow mode).
  const periodByTeam = new Map();
  // When the live score pass last touched this week: the newest live row
  // update, or null when the week has no live rows yet (#892). One value for
  // the (season, week), carried on every team entry so a caller need not
  // re-derive it.
  let syncedAt = null;
  // Oldest first, so the newest row per team sets its status and clock (#2751, #2789).
  const ageOf = (row) => new Date(row.last_updated).getTime() || 0;
  for (const row of [...liveRows.rows].sort((a, b) => ageOf(a) - ageOf(b))) {
    // The game clock as one string ("Q3 6:42"), only while in progress; Tank01's
    // own quarter and clock vocabulary, joined, never parsed.
    const clock = row.game_status === 'in_progress'
      ? `${row.quarter || ''} ${row.time_remaining || ''}`.trim() || null
      : null;
    for (const team of [row.home_team, row.away_team]) {
      liveByTeam.set(normalizeNflTeam(team), row.game_status);
      clockByTeam.set(normalizeNflTeam(team), clock);
      periodByTeam.set(normalizeNflTeam(team), { quarter: row.quarter, timeRemaining: row.time_remaining });
    }
    if (row.updated_at) {
      const at = new Date(row.updated_at);
      if (Number.isFinite(at.getTime()) && (syncedAt == null || at > syncedAt)) syncedAt = at;
    }
  }
  const kickoffByTeam = new Map(scheduleRows.rows.map((r) => [normalizeNflTeam(r.nfl_team), r.kickoff_at]));
  // The week's first kickoff over every game in the schedule, not the starters' (#3625).
  const weekFirstKickoffAt = earliestKickoff(scheduleRows.rows.map((r) => ({ kickoffAt: r.kickoff_at })));
  // The week's last kickoff over the same schedule rows: the forced Advance's fact (#3624).
  const weekLastKickoffAt = latestKickoff(scheduleRows.rows);

  const byTeam = new Map();
  const benchByTeam = new Map();
  for (const row of candidateRows.rows) {
    const team = normalizeNflTeam(row.nfl_team);
    const onBye = byeByTeam.get(row.nfl_team) === Number(week);
    const noTeam = row.nfl_team == null;
    // The Start verdict (ADR 0061) from the Weekly projection read, the one
    // producer; with no read there is no verdict, and the row says so (null).
    const verdict = priced ? projections.result.startVerdictFor(row.player_id) : null;
    const available = verdict === null || verdict.outcome !== 'unavailable';
    const point = priced && available ? projections.result.pointsFor(row.player_id) : null;
    const projection = point != null && Number.isFinite(Number(point))
      ? round2(Number(point))
      : 0;
    // Points stay unrounded until the team total is rounded once, the way
    // the score pass sums a team, so an expected final and a score built
    // from the same finished games cannot differ by a rounding step.
    const points = row.stats ? calculateFantasyPoints(row.stats, rules) : 0;
    const gameState = gameStateFor({
      liveStatus: liveByTeam.get(team) || null,
      kickoffAt: kickoffByTeam.get(team) || null,
      // A released player has no game either: final at his points, like a bye.
      onBye: onBye || noTeam,
      points,
      now,
    });
    const gameFraction = gameFractionRemaining({ gameState, ...(periodByTeam.get(team) || {}) });
    const starter = {
      playerId: row.player_id,
      position: row.position,
      // The availability rule's verdict, so a surface can say WHY a row prices
      // at zero (on bye, out, on IR) instead of printing the number.
      // Questionable and Doubtful are available; their reason is not carried.
      // With no read there is no verdict; the no-game facts this module already
      // holds (bye, released) still state themselves, so the status stays
      // truthful on an outage (ADR 0030, statusForMatchup).
      availability: verdict
        ? { available, reason: available ? null : verdict.reason }
        : (onBye || noTeam ? { available: false, reason: onBye ? 'bye' : 'no_team' } : null),
      // Figures are null without a projection run (no forecast of zero); the
      // game state is real either way. rawExpectedFinal stays a number so the
      // best-ball optimizer can still order the lineup by points on the board.
      projection: priced ? projection : null,
      points: round2(points),
      gameState,
      // The live clock while his game is in progress, else null (#892).
      gameClock: gameState === 'in_progress' ? (clockByTeam.get(team) || null) : null,
      // His team's scheduled kickoff this week (null on a bye or with no
      // schedule row), so a team's first kickoff is the earliest of these.
      kickoffAt: onBye ? null : (kickoffByTeam.get(team) || null),
      expectedFinal: priced ? expectedFinalForStarter({ projection, points, gameState, gameFraction }) : null,
      rawExpectedFinal: expectedFinalForStarter({ projection, points, gameState, gameFraction, round: false }),
      // Win probability v2 inputs (shadow mode; stripped from the output like
      // rawExpectedFinal): his projection Interval (p10..p90), only when he is
      // available (an Out or bye starter cannot move the score), and how much
      // of his game is left to play.
      rawInterval: priced && available && typeof projections.result.detailFor === 'function'
        ? projections.result.detailFor(row.player_id)
        : null,
      rawGameFraction: gameFraction,
    };
    // A BENCH row is priced like any other but never summed. In a redraft
    // league it is only a bench row. In best ball there is no set lineup (ADR
    // 0023): every non-IR row is a candidate for the optimizer AND rides in
    // `bench` whatever slot key it carries, so a candidate the optimizer does
    // not choose is still a priced row the detail route can read.
    if (row.slot === 'BENCH' || league.best_ball) {
      if (!benchByTeam.has(row.team_id)) benchByTeam.set(row.team_id, []);
      benchByTeam.get(row.team_id).push(starter);
      if (!league.best_ball) continue;
    }
    if (!byTeam.has(row.team_id)) byTeam.set(row.team_id, []);
    byTeam.get(row.team_id).push(starter);
  }

  // The raw* fields are inputs for this module's own sums (and win
  // probability v2's shadow figures), never part of a priced row on any wire.
  const stripRaw = ({ rawExpectedFinal, rawInterval, rawGameFraction, ...priced }) => priced;
  const hasInterval = (s) => !!(s.rawInterval && s.rawInterval.p10 != null && s.rawInterval.p90 != null);
  // A team with bench rows and no starter rows still gets an entry (its bench
  // is priced); its figures are null, as they were when the team was absent.
  for (const teamId of benchByTeam.keys()) {
    if (!byTeam.has(teamId)) byTeam.set(teamId, []);
  }

  for (const [teamId, candidates] of byTeam) {
    // Best ball chooses the optimal lineup on per-player expected finals, so it
    // needs the projection run: without it, ordering by points alone would rank
    // a finished player over an in-progress one and skew the chosen set toward
    // final, which would then misreport the status. So on a projection outage
    // best ball does not choose a lineup at all and marks its status unreliable
    // (below); a redraft league's lineup is fixed, so its status stays reliable.
    const starters = (league.best_ball && priced)
      ? (() => {
        const { rosterSlots } = parseLineupSettings(league);
        const pointsFor = new Map(candidates.map((candidate) => [candidate.playerId, candidate.rawExpectedFinal]));
        const { starters: chosen } = optimalLineup({
          rosterSlots, candidates, pointsFor, fillEverySlot: true,
        });
        const byPlayerId = new Map(candidates.map((candidate) => [candidate.playerId, candidate]));
        return chosen.map(({ playerId }) => byPlayerId.get(playerId));
      })()
      : candidates;
    // No starters (a team whose only rows are bench) has no figures, exactly as
    // when it was absent: a bench is never summed into an Expected final.
    const figures = priced && starters.length > 0;
    result.set(Number(teamId), {
      expectedFinal: figures ? round2(starters.reduce((sum, s) => sum + s.rawExpectedFinal, 0)) : null,
      // The one definition (RULINGS Critique 9, spec #2334 AC 6l, ADR 0061): starters whose NFL game is not
      // final and whose availability verdict is not unavailable (Out, IR, suspension, practice squad; a bye or
      // a released starter is both final and unavailable). An empty slot has no lineup row, so it is never a
      // starter here. Yet to play is the narrower count whose game has not started.
      playersRemaining: figures ? starters.filter((s) => s.gameState !== 'final' && stillInPlay(s)).length : null,
      yetToPlay: figures ? starters.filter((s) => s.gameState === 'scheduled' && stillInPlay(s)).length : null,
      // Win probability v2 (shadow): the variance the starters still have to
      // play, sigma_i^2 from each band times the fraction of his game left.
      varianceRemaining: figures
        ? varianceRemaining(starters.map((s) => ({ ...(s.rawInterval || {}), gameFraction: s.rawGameFraction })))
        : null,
      // Available starters with game time left but no Interval to size their
      // uncertainty: they add no variance, so a snapshot with any is less
      // certain than its sigma says. Counted so the evaluation can flag them.
      uncertainStartersWithoutInterval: figures
        ? starters.filter((s) => s.availability.available && s.rawGameFraction > 0 && !hasInterval(s)).length
        : null,
      // The status is read from these starters' game states. That reading is
      // trustworthy for a redraft league even without projections (the lineup
      // is fixed), but not for best ball without a chosen lineup.
      statusReliable: !league.best_ball || priced,
      // The earliest scheduled kickoff among the starters' NFL teams (ISO), or
      // null when none is scheduled (#892); the matchup's is the earlier side.
      firstKickoffAt: earliestKickoff(starters),
      syncedAt: syncedAt ? syncedAt.toISOString() : null,
      weekFirstKickoffAt,
      weekLastKickoffAt,
      starters: starters.map(stripRaw),
      bench: (benchByTeam.get(teamId) || []).map(stripRaw),
    });
  }
  return result;
}

/**
 * A Matchup's status (CONTEXT.md, Matchup status; ADR 0030, a server fact
 * read from the Expected final classification), pure. One of four values,
 * read from the same per-starter game classification the Expected final
 * producer already assigns, so no second classification is written:
 *  - `final`    the settled flag: the week's result is written and closed.
 *  - `live`     a game is underway: any starter's game is in progress, or a
 *               game has kicked off (some starter final) while others have
 *               not, so the slate is running but not yet complete.
 *  - `played`   every starter's game is over but the score of record is not
 *               yet written (the settle pass has not run).
 *  - `scheduled` no starter's game has kicked off, including a Matchup with
 *               no lineup rows on either side, and one whose every starter is
 *               on a bye (nobody has a game to kick off).
 * Only starters who HAVE a game this week are read. A starter on a bye is
 * classified `final` by the Expected final rule - nothing more is coming for
 * him - but no game of his kicked off, so he is evidence of nothing either way.
 * `home` and `away` are the per-team producer results (with `starters`) or
 * null when a side has no lineup rows. In best ball `starters` is the
 * optimizer's chosen lineup, the same set the Expected final sums.
 */
function statusForMatchup({ settled, home, away, computed = true, unreliable = false }) {
  if (settled) return 'final';
  // A status the server could not compute (a failed read: computed=false) or
  // could not trust (best ball with no chosen lineup: unreliable=true) is not a
  // status - it is stated as unknown (null), never guessed as scheduled.
  if (!computed || unreliable) return null;
  const startersOf = (team) => (team && Array.isArray(team.starters) ? team.starters : []);
  // A bye starter carries no game, so his `final` is not a game that finished.
  // Counting him read every future week in which either manager had started a
  // player on a bye as `live`, weeks before a single game had kicked off.
  const states = [...startersOf(home), ...startersOf(away)]
    .filter((s) => !['bye', 'no_team'].includes(s.availability && s.availability.reason))
    .map((s) => s.gameState);
  if (states.some((s) => s === 'in_progress')) return 'live';
  if (states.length > 0 && states.every((s) => s === 'final')) return 'played';
  // A game has kicked off (some starter final) while others have not: the
  // slate is underway, which is not `scheduled` (a game already happened) and
  // not `played` (not all are over).
  if (states.some((s) => s === 'final')) return 'live';
  return 'scheduled';
}

/**
 * Win probability v2 for one decorated matchup, as the home side's share, or
 * null where v2 cannot size the doubt: a side without figures, or a starter
 * with game time left and no Interval (he adds no variance, so the figure
 * would read sharper than it is). The client prices v1 from the two Expected
 * finals wherever this is null.
 */
function homeWinProbability(home, away) {
  if (!home || !away || home.varianceRemaining == null || away.varianceRemaining == null) return null;
  if (home.uncertainStartersWithoutInterval || away.uncertainStartersWithoutInterval) return null;
  const v2 = winProbabilityV2({
    homeExpectedFinal: home.expectedFinal,
    awayExpectedFinal: away.expectedFinal,
    homeVariance: home.varianceRemaining,
    awayVariance: away.varianceRemaining,
  });
  return v2 ? v2.home : null;
}

/**
 * The one decorator. For a set of matchup rows it returns a parallel array of
 * decorations
 *   { status, homeExpectedFinal, awayExpectedFinal, homeWinProbability,
 *     homePlayersRemaining, awayPlayersRemaining, home, away }
 * where `home`/`away` are the per-team producer results (with `starters`) or
 * null. The matchup list route, the matchup detail route and the live-score
 * emit all call this and only map its result onto their own wire shape; the
 * status is assigned here, once, so a card, the page it opens and the socket
 * that refreshes both carry the same fact. Every caller passes its own clock
 * (`now`), so a route can be driven at a fixed instant.
 *
 * Final (settled) matchups carry `status: 'final'` with null figures and
 * never read the database: their result is the score. An open matchup whose
 * (season, week) read succeeds carries a computed status (`scheduled` when no
 * side has lineup rows, which is what an untouched future week looks like).
 *
 * A status the server could not compute is not a status: when the read for an
 * open matchup fails, or when the classification is not trustworthy (best ball
 * with no projection run, so no chosen lineup), the decoration carries
 * `status: null` - a distinguishable "unknown", never a false `scheduled`
 * beside a live score (ADR 0030). Figures are null in the same cases. The
 * caller still answers.
 */
async function decorateMatchups(matchups, { league, db = pool, now = new Date() } = {}) {
  // `computed` is false until the matchup's own (season, week) read succeeds:
  // it separates "the server has not classified this matchup" (unknown) from a
  // successful read that found no lineup rows (genuinely scheduled).
  const teams = matchups.map(() => ({ home: null, away: null, computed: false }));
  const open = matchups
    .map((matchup, index) => ({ matchup, index }))
    .filter(({ matchup }) => !matchup.final);

  if (open.length > 0 && league) {
    const groups = new Map();
    for (const entry of open) {
      const { matchup } = entry;
      const key = `${matchup.season}:${matchup.week}`;
      if (!groups.has(key)) groups.set(key, { season: Number(matchup.season), week: Number(matchup.week), entries: [] });
      groups.get(key).entries.push(entry);
    }
    for (const { season, week, entries } of groups.values()) {
      const teamIds = entries.flatMap(({ matchup }) => [matchup.home_team_id, matchup.away_team_id]);
      let byTeam;
      try {
        // Through the module's own export so a caller's test (the score emit's)
        // can mock expectedFinalsForWeek at the one seam it already uses.
        byTeam = await module.exports.expectedFinalsForWeek({ league, season, week, teamIds, db, now });
      } catch (err) {
        // The read failed for this group: leave every one of its matchups
        // uncomputed, so its status is stated as unknown rather than scheduled.
        console.error('expected final: matchup decoration unavailable', err.message);
        continue;
      }
      for (const { matchup, index } of entries) {
        teams[index].home = byTeam.get(Number(matchup.home_team_id)) || null;
        teams[index].away = byTeam.get(Number(matchup.away_team_id)) || null;
        teams[index].computed = true;
      }
    }
  }

  return matchups.map((matchup, index) => {
    const { home, away, computed } = teams[index];
    // The classification is not trustworthy if a present side reports it so
    // (best ball with no projection run).
    const unreliable = (home && home.statusReliable === false) || (away && away.statusReliable === false);
    // The matchup's first kickoff is the earlier of its two sides' (#892).
    const kickoffs = [home && home.firstKickoffAt, away && away.firstKickoffAt].filter(Boolean).map((k) => new Date(k));
    const firstKickoffAt = kickoffs.length ? new Date(Math.min(...kickoffs.map((k) => k.getTime()))).toISOString() : null;
    // The NFL week's first kickoff (#3625): either side carries it, null where the row is not decorated.
    const weekFirstKickoffAt = (home && home.weekFirstKickoffAt) || (away && away.weekFirstKickoffAt) || null;
    const weekLastKickoffAt = (home && home.weekLastKickoffAt) || (away && away.weekLastKickoffAt) || null;
    const status = statusForMatchup({ settled: !!matchup.final, home, away, computed, unreliable });
    return {
      status,
      homeExpectedFinal: home ? home.expectedFinal : null,
      awayExpectedFinal: away ? away.expectedFinal : null,
      // Priced only while open: a played or final Matchup is decided by its scores (CONTEXT.md, Win probability).
      homeWinProbability: status === 'scheduled' || status === 'live' ? homeWinProbability(home, away) : null,
      homePlayersRemaining: home ? home.playersRemaining : null,
      awayPlayersRemaining: away ? away.playersRemaining : null,
      homeYetToPlay: home ? home.yetToPlay : null,
      awayYetToPlay: away ? away.yetToPlay : null,
      firstKickoffAt,
      syncedAt: (home && home.syncedAt) || (away && away.syncedAt) || null,
      weekFirstKickoffAt,
      weekLastKickoffAt,
      home,
      away,
    };
  });
}

/**
 * Decorate matchup list rows with `status`, `home_expected_final`,
 * `away_expected_final`, `home_win_probability`, `home_players_remaining`, `away_players_remaining`,
 * `home_yet_to_play` and `away_yet_to_play` (the figures number or null). The list route's map of the
 * one decorator onto its snake_case wire; input rows are not mutated.
 */
async function attachExpectedFinals(rows, { league, db = pool, now = new Date() } = {}) {
  const decorations = await decorateMatchups(rows, { league, db, now });
  return rows.map((row, index) => ({
    ...row,
    status: decorations[index].status,
    home_expected_final: decorations[index].homeExpectedFinal,
    away_expected_final: decorations[index].awayExpectedFinal,
    home_win_probability: decorations[index].homeWinProbability,
    home_players_remaining: decorations[index].homePlayersRemaining,
    away_players_remaining: decorations[index].awayPlayersRemaining,
    home_yet_to_play: decorations[index].homeYetToPlay,
    away_yet_to_play: decorations[index].awayYetToPlay,
    // The earliest kickoff among either side's starters and when the live
    // score pass last touched the week (#892); both ISO or null.
    first_kickoff_at: decorations[index].firstKickoffAt,
    synced_at: decorations[index].syncedAt,
    // The NFL week's first kickoff (#3625): the gate's fact, null where the row is final or unread.
    week_first_kickoff_at: decorations[index].weekFirstKickoffAt,
    // The NFL week's last kickoff (#3624): the forced Advance's fact, null where week_first_kickoff_at is null.
    week_last_kickoff_at: decorations[index].weekLastKickoffAt,
  }));
}

/**
 * Decorate the live-score pass's `scored` entries in place with `status` and
 * camelCase `homeExpectedFinal`, `awayExpectedFinal`, `homeWinProbability`, `homePlayersRemaining`,
 * `awayPlayersRemaining`, `homeYetToPlay` and `awayYetToPlay` (the score emit's map of the one decorator onto
 * its wire). Only `openMatchups` are decorated; a settled or final entry (not
 * among them) carries `status: 'final'` and null figures (its result is its
 * score). An open entry whose status the decorator could not compute carries
 * `status: null` and null figures. Best-effort: a producer failure leaves the
 * fields null and the scores still go out.
 *
 * A caller that already holds the pass's decorations (from
 * `decorateOpenMatchups`) passes them as `decorations` so the producer is read
 * once; the score pass does, to hand the same figures to win probability v2's
 * shadow recorder.
 */
async function attachScoredExpectedFinals(scored, {
  openMatchups = [], league, db = pool, now = new Date(), decorations = null,
} = {}) {
  const openById = new Map(openMatchups.map((matchup) => [matchup.id, matchup]));
  const decByMatchup = decorations || await decorateOpenMatchups(openMatchups, { league, db, now });
  for (const entry of scored) {
    const decoration = decByMatchup.get(entry.matchupId) || null;
    entry.status = decoration ? decoration.status : (openById.has(entry.matchupId) ? null : 'final');
    entry.homeExpectedFinal = decoration ? decoration.homeExpectedFinal : null;
    entry.awayExpectedFinal = decoration ? decoration.awayExpectedFinal : null;
    entry.homeWinProbability = decoration ? decoration.homeWinProbability : null;
    entry.homePlayersRemaining = decoration ? decoration.homePlayersRemaining : null;
    entry.awayPlayersRemaining = decoration ? decoration.awayPlayersRemaining : null;
    entry.homeYetToPlay = decoration ? decoration.homeYetToPlay : null;
    entry.awayYetToPlay = decoration ? decoration.awayYetToPlay : null;
    entry.firstKickoffAt = decoration ? decoration.firstKickoffAt : null;
    entry.syncedAt = decoration ? decoration.syncedAt : null;
  }
  return scored;
}

/**
 * The open matchups' decorations as a Map<matchupId, decoration>, best-effort:
 * a producer failure answers an empty Map (every figure then reads null).
 */
async function decorateOpenMatchups(openMatchups, { league, db = pool, now = new Date() } = {}) {
  const decByMatchup = new Map();
  if (openMatchups.length === 0 || !league) return decByMatchup;
  try {
    const decorations = await decorateMatchups(openMatchups, { league, db, now });
    openMatchups.forEach((matchup, index) => decByMatchup.set(matchup.id, decorations[index]));
  } catch (err) {
    console.error('expected finals unavailable on score pass', err.message);
  }
  return decByMatchup;
}

module.exports = {
  expectedFinalForStarter,
  gameStateFor,
  expectedFinalsForWeek,
  statusForMatchup,
  decorateMatchups,
  attachExpectedFinals,
  attachScoredExpectedFinals,
  decorateOpenMatchups,
};
