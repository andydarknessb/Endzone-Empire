/**
 * Matchup scoring: generate a league week's round-robin pairings and score
 * every matchup for a week. Split out of scoring.service.js (#1504, spec
 * #1492) as one of the six modules the old scoring module now re-exports
 * whole.
 */
const pool = require('../modules/pool');
const clock = require('../modules/clock');
const { withTransaction } = require('../modules/withTransaction');
const { leagueWrite } = require('../modules/leagueWrite');
const { materializeLineup, rowsHeldAsPlayed, liveStartersHeld, onRosterColumn } = require('./lineup.service');
const { getDraftRoomBroadcast } = require('../modules/draftRoomBroadcast');
const { seasonOperationsAvailable, SEASON_BEFORE_DRAFT_MESSAGE } = require('./leaguePhase');
const { countedRoster } = require('./countedRoster.service');
const { rulesForLeague, calculateFantasyPoints } = require('./scoringRules');
const { roundRobinPairings } = require('./season.service');

/**
 * Generate round-robin head-to-head pairings for a league week (idempotent —
 * skips if matchups already exist). Odd team counts give one team a bye.
 */
async function generateMatchups({ leagueId, season, week }) {
  // leagueWrite owns connect, BEGIN, the League lock, COMMIT-or-guarded-ROLLBACK
  // (ADR 0033, 0070). The two early-out paths return a value, which COMMITs the
  // League write, its board-version advance included. The 409 refusal throws, and
  // the write rolls it back.
  return leagueWrite(
    { leagueId, label: 'matchups' },
    async ({ client, league }) => {
      // #194: this is the third path that inserts matchups, so it carries the
      // same phase refusal as season operations' own two entry points. The League
      // row is the one this write holds, so the refusal reads it directly.
      if (!seasonOperationsAvailable(league)) {
        // Thrown so withTransaction rolls the (read-only) transaction back and
        // rethrows this 409 untouched.
        const err = new Error(SEASON_BEFORE_DRAFT_MESSAGE);
        err.statusCode = 409;
        throw err;
      }
      // Pairings exist only for this season's regular-season weeks (#2750): a later week's rows block Advance week's unique index on every retry.
      if (season !== league.current_season || week > league.regular_season_weeks) {
        const err = new Error(`Week ${week} of ${season} is not a regular-season week of this League.`);
        err.statusCode = 409;
        throw err;
      }
      const existing = await client.query(
        `SELECT 1 FROM "matchups" WHERE "league_id" = $1 AND "season" = $2 AND "week" = $3 LIMIT 1`,
        [leagueId, season, week]
      );
      if (existing.rows[0]) {
        return { created: 0, reason: 'matchups already exist for this week' };
      }
      const teamsResult = await client.query(
        `SELECT "id" FROM "teams" WHERE "league_id" = $1 ORDER BY "draft_position" NULLS LAST, "id"`,
        [leagueId]
      );
      const ids = teamsResult.rows.map((r) => r.id);
      if (ids.length < 2) {
        return { created: 0, reason: 'need at least 2 teams' };
      }
      // Same order and same rotation as the regular-season builder (#2414), so a
      // week filled here matches the rest of the season, odd-count bye included.
      const pairings = roundRobinPairings(ids, week);
      for (const { home, away } of pairings) {
        await client.query(
          `INSERT INTO "matchups" ("league_id", "season", "week", "home_team_id", "away_team_id")
           VALUES ($1, $2, $3, $4, $5)`,
          [leagueId, season, week, home, away]
        );
      }
      return { created: pairings.length };
    }
  );
}

/**
 * Score every matchup for a league week: each team's score is the sum of its
 * STARTERS' fantasy points for that week (bench and IR don't count), computed
 * from raw stats under the LEAGUE'S scoring rules.
 *
 * Split in two (spec #2602): `scoreMatchupsInTransaction` is everything that
 * must commit with a stat correction, and it RETURNS what `announceScored`
 * needs. `scoreMatchups` composes the two and keeps its own behaviour for every
 * caller but the live tick, which passes `live` (#2750).
 *
 * Materializing first - so a team that never touched its lineup still gets a
 * carried-forward or default-bench one - is the LIVE population's behaviour,
 * and the best ball SETTLE's (#3310). Do not read it as a property of this
 * function: the other two populations exist precisely because re-materializing
 * a closed week is what hands a post-game acquisition a row.
 *
 * THREE populations, not two. Which one a call gets is decided by the week's
 * finality and by the `settle` option, never inferred from anything else:
 *
 * - LIVE (an open week, no `settle`): materialize first, then join
 *   team_players, the CURRENT roster - a player dropped mid-week stops
 *   scoring immediately. This is the scheduler's in-flight path, the manual
 *   POST /league/:id/score route, and any re-score of a week still open.
 * - SETTLE (an open week, `settle: true`): the week AS PLAYED. No
 *   roster join - the population is the week's existing lineup_entries rows
 *   - minus any row no tenure of this team covered at its player's kickoff
 *   (#228's `playersNotHeldAtKickoff`). Only advance-week asks for this, to
 *   compute the score of record before finalizing (#190). One exception: a
 *   best ball league materializes each Team's lineup first (#3310). Draft
 *   completion's seed writes no best ball row, so a week nothing else touched
 *   has none. The rows
 *   that materialize (a carried-forward slot, or the bench) then go through the
 *   same tenure rule, under which a player with no game row that week is never
 *   excluded (#190).
 *   Consequence worth knowing: a standard team with NO rows for the week
 *   scores 0 here, where the live path would have materialized a
 *   carried-forward lineup for it first. That is the price of not
 *   re-materializing, and re-materializing is the whole bug - it is what
 *   hands a post-game acquisition a row. In practice the week is already
 *   materialized by then: the scheduler live-scores every league whose week
 *   has had a kickoff in the last 8 hours, and that path does materialize. A
 *   standard week with no synced schedule and no manager who ever opened his
 *   lineup is the case that reaches 0.
 * - FINAL (`matchups.final`): the SAME population and the SAME exclusion as
 *   SETTLE. A player traded or dropped SINCE then still counts, and the
 *   lineup is never re-materialized against today's roster (#106).
 *   A LIVE tick (`live`) never re-prices a final Matchup at all: it reports the
 *   stored score (#2750). Only a stat correction moves a final week's score.
 *
 * SETTLE and FINAL are deliberately one rule, and that is the resolution of
 * #190's second escalation rather than a tidy-up. They were once two: the
 * exclusion applied only while settling, on the argument that "once the week
 * is final nothing new can reach its lineup_entries anyway". True of rows
 * ARRIVING after finality; false of rows already there and excluded at settle
 * time, which is the entire population this exclusion is about. Nothing
 * deletes an excluded row, so it survived into finality, and
 * `correction.service` re-scores final weeks with no `settle` on every
 * correction sweep - so the score of record was right until the first sweep
 * after the advance and wrong afterwards, and the league was ANNOUNCED the
 * movement as a stat correction.
 *
 * What makes one rule sufficient here, where it was not before, is that the
 * exclusion reads a recorded fact rather than the current roster. That
 * argument belongs with the predicate and is made once, on `heldRows` below
 * and on `rowsHeldAsPlayed` in lineup.service, which `heldRows` delegates to.
 *
 * So do not reintroduce a `!isFinal` guard on the exclusion, and do not add a
 * second population that happens to agree with this one. Both have been tried
 * on this ticket and both reverted the score of record.
 *
 * Best-ball leagues ignore the slots owners set: the score is the OPTIMAL
 * legal lineup over that week's players (same three population rules),
 * computed server-side every time - there is no lineup to manage. Their
 * as-played population carries ONE MORE exclusion (#635, ADR 0022): a
 * candidate must also have been held at the week's LAST kickoff. Best ball
 * has no slot occupancy, so without it a player dropped after his Thursday
 * game and the replacement picked up for Sunday were both candidates, and
 * each churn cycle handed `optimalLineup` one more body than a roster seat
 * can field, never one fewer. The live path already scores the current roster, so this makes
 * the score of record agree with what the manager watched on Sunday.
 *
 * Runs on the CALLER'S open transaction: a stat correction needs the re-score
 * to commit with its own log and notices or not at all (spec #2602), so the
 * caller owns the client and the close. Never query the ambient pool here.
 */
async function scoreMatchupsInTransaction(client, { leagueId, season, week, settle = false, live = false }) {
  const leagueResult = await client.query(
    `SELECT * FROM "leagues" WHERE "id" = $1`,
    [leagueId]
  );
  const league = leagueResult.rows[0];
  const rules = rulesForLeague(league);
  // The counted-roster module owns the summing rule but not the pricer, so
  // this module (which imports the pricer from scoringRules.js) hands it
  // in. Keeps counted-roster free of a require back into this file.
  const price = (stats) => calculateFantasyPoints(stats, rules);
  const matchupsResult = await client.query(
    `SELECT * FROM "matchups" WHERE "league_id" = $1 AND "season" = $2 AND "week" = $3 FOR UPDATE`,
    [leagueId, season, week]
  );
  // The week's schedule is one answer shared by every team in this pass, so
  // it is fetched once and memoised here rather than once per team per
  // matchup (#261). Scoped to this call deliberately: the schedule is only
  // stable within one pass, so a longer-lived cache would be correct until
  // the first time a sync-schedule run landed mid-pass.
  const kickoffCache = new Map();
  /**
   * The rows that count when a week is scored AS PLAYED. A lineup row
   * counts only if a tenure of this team covered its player's kickoff
   * (#228): the week's card is the record of what was played, and a player
   * acquired after his game had already been played was not part of it
   * however he came to have a row.
   *
   * ONE exclusion, on BOTH the settle and the final population, which is
   * the point of #228 and the whole of #190's second escalation. The
   * predicate reads `roster_tenures`, a fact that is appended and closed
   * and never rewritten, so it answers the same way at settle time, at
   * finality, and after any later roster move. Every earlier attempt on
   * #190 evaluated a proxy over the CURRENT roster, and each died the same
   * death: cut the excluded pickup a week later, the proxy stops firing and
   * his points come back on the next correction sweep. Asking a tenure
   * cannot go that way - cutting him closes the tenure, it does not erase
   * the one that failed to cover kickoff.
   *
   * A LIVE week is the one population this does NOT govern. Best ball
   * answers a different and correct question by joining the CURRENT
   * roster, so a dropped player stops scoring immediately mid-week (its
   * as-played pool excludes him the same way, ADR 0022). A standard week's
   * live starters carry no join: they are the rows settle will score,
   * including a starter's row spared after his kickoff (#627), so the live
   * score never drops points that settle then puts back (#2388).
   *
   * Note what is NOT here: no `nfl_games` join. The kickoff question belongs
   * to the module that owns the schedule and the lineup lock, so #227 has
   * one place to fix rather than one per consumer.
   *
   * Best ball carries a second exclusion on the same two populations
   * (#635, ADR 0022): of the rows the first kept, the ones a tenure of this
   * team still covered at the week's LAST kickoff. Same recorded fact, same
   * append-and-close argument. Never applied to a standard league, whose
   * pool is bounded by slot occupancy.
   *
   * Both live in `rowsHeldAsPlayed`, in lineup.service beside the
   * predicate, because hindsight reads the same settled week (#736) and a
   * second population here would be one more thing to keep agreeing.
   */
  const heldRows = async (rows, teamId, asPlayed) => {
    if (!asPlayed) return rows;
    return rowsHeldAsPlayed(client, { league, teamId, season, week, rows, kickoffCache });
  };

  const teamScore = async (teamId, asPlayed) => {
    // Best ball settle: draft completion's seed never wrote this week's rows for a best ball league (#3310).
    if (!asPlayed || (settle && league.best_ball)) {
      await materializeLineup(client, { leagueId, teamId, season, week, league });
    }
    const currentRosterJoin = asPlayed
      ? ''
      : `JOIN "team_players" ON "team_players"."team_id" = "lineup_entries"."team_id"
         AND "team_players"."player_id" = "lineup_entries"."player_id"`;
    if (league.best_ball) {
      // Best ball: every player held through the week counts as a candidate
      // (as played: held at his own kickoff AND at the week's last, #635);
      // IR occupants remain stashed and do not participate in scoring.
      const r = await client.query(
        `SELECT "lineup_entries"."player_id", "lineup_entries"."slot",
                "players"."position", "players"."nfl_team", "player_stats"."stats"
         FROM "lineup_entries"
         ${currentRosterJoin}
         JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
         LEFT JOIN "player_stats" ON "player_stats"."player_id" = "lineup_entries"."player_id"
           AND "player_stats"."season" = $2 AND "player_stats"."week" = $3
         WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2
           AND "lineup_entries"."week" = $3`,
        [teamId, season, week]
      );
      // IR drop, pricing and the optimal-lineup total are the counted-roster
      // module's job now (#954); the row set (every slot, LEFT JOIN) is what
      // this branch owns.
      const rows = await heldRows(r.rows, teamId, asPlayed);
      return countedRoster({ rows, league, price }).teamScore;
    }
    const r = await client.query(
      `SELECT "lineup_entries"."player_id", "players"."nfl_team", "player_stats"."stats",
              ${asPlayed ? 'TRUE' : onRosterColumn()} AS "on_roster"
       FROM "lineup_entries"
       JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
       LEFT JOIN "player_stats" ON "player_stats"."player_id" = "lineup_entries"."player_id"
         AND "player_stats"."season" = $2 AND "player_stats"."week" = $3
       WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2
         AND "lineup_entries"."week" = $3
         AND "lineup_entries"."slot" NOT IN ('BENCH', 'IR')`,
      [teamId, season, week]
    );
    // Standard: the SQL already dropped BENCH and IR, so every row here is a
    // starter. A live week keeps its on-roster starters and puts only the
    // off-roster ones (a row spared after kickoff, #627) through the settle
    // filter, so live never counts a row settle then takes off (#2391). The
    // started-total sum and the rounding are the counted-roster module's job
    // now (#954).
    const rows = asPlayed
      ? await heldRows(r.rows, teamId, true)
      : await liveStartersHeld(client, { league, teamId, season, week, rows: r.rows, kickoffCache });
    return countedRoster({ rows, league, price }).teamScore;
  };
  const scored = [];
  for (const matchup of matchupsResult.rows) {
    if (matchup.score_overridden || (live && matchup.final)) {
      // A commissioner's override is the score of record; report it, never recompute it (#2274).
      // A live tick reads the League before Advance week, so it can reach a week that went final: only a stat correction re-prices one (#2750).
      scored.push({
        matchupId: matchup.id,
        homeTeamId: matchup.home_team_id,
        awayTeamId: matchup.away_team_id,
        homeScore: Number(matchup.home_score),
        awayScore: Number(matchup.away_score),
      });
      continue;
    }
    // The ONE place the population is chosen. A settled week and a final
    // week are the same population - the week as played - so `settle` and
    // finality select it together rather than through two branches that
    // have to be kept agreeing (#190, #228).
    const asPlayed = settle || matchup.final;
    const homeScore = await teamScore(matchup.home_team_id, asPlayed);
    const awayScore = await teamScore(matchup.away_team_id, asPlayed);
    await client.query(
      `UPDATE "matchups" SET "home_score" = $1, "away_score" = $2 WHERE "id" = $3`,
      [homeScore, awayScore, matchup.id]
    );
    scored.push({
      matchupId: matchup.id,
      homeTeamId: matchup.home_team_id,
      awayTeamId: matchup.away_team_id,
      homeScore,
      awayScore,
    });
  }
  // The same set the old post-COMMIT filter read, taken here from the
  // in-memory matchup rows so the announcement needs no second read.
  const openMatchups = matchupsResult.rows.filter((m) => !(settle || m.final));
  return { league, scored, openMatchups };
}

/**
 * The post-commit half of scoring, given what `scoreMatchupsInTransaction`
 * returned: the Expected-final decorations, the `scores:updated` emit and the
 * win-probability shadow. Runs only once the transaction that wrote the scores
 * has COMMITted, never inside it (#1060 Ruling 5).
 *
 * Each side's status, expected final and players remaining ride the same
 * emit as the fresh scores, so a card can never show a new score against a
 * stale forecast or phase. The one decorator (expectedFinal.service) maps
 * them onto each `scored` entry, computed once the pass has committed AND
 * its connection is back in the pool (the producer reads on the pool;
 * holding a second connection per pass would let concurrent re-scores
 * starve it), from the stats this pass just wrote, only for matchups still
 * open (a final one's result is its score), and best-effort: a miss leaves
 * the fields null. Required lazily: expectedFinal.service reads this
 * module's rules.
 */
async function announceScored({ leagueId, season, week, plays = [], league, scored, openMatchups }) {
  const { attachScoredExpectedFinals, decorateOpenMatchups } = require('./expectedFinal.service');
  const decorations = await decorateOpenMatchups(openMatchups, { league, now: clock.now() });
  await attachScoredExpectedFinals(scored, { openMatchups, league, decorations });
  // Live scoring: push fresh scores to anyone watching this league, through the
  // one Draft room broadcast adapter (#765). In the API it rides `io`; in the
  // worker it rides the Redis emitter to every API instance, so the scheduled
  // tick and the daily correction pass reach the room instead of the null-`io`
  // drop that silenced them since the worker split. The adapter is registered at
  // boot in both processes and getDraftRoomBroadcast() THROWS when it is not:
  // that is post-commit (the scores are already durable), so the throw surfaces
  // a misconfigured process loudly rather than dropping the event silently.
  // `plays` (typed touchdown events) rides the same emit that carries fresh
  // scores. It's populated only on the live sync path — the stat-correction
  // path passes none — so a cutscene can never fire from a correction.
  // Each play's statsBefore/statsAfter (the stat lines the big-play alert prices
  // against) stay server-side: stripped here, at the wire boundary.
  const { wirePlays } = require('./boxScoreApply.service');
  await getDraftRoomBroadcast().scoresUpdated(leagueId, { leagueId, season, week, scored, plays: wirePlays(plays) });
  // Win probability v2 shadow mode: record v2 for the open matchups from the
  // decorations the emit already used. Fire-and-forget and after the emit:
  // the scheduler scores leagues one after another, so an awaited write that
  // stalled on a connection would delay the next league's scores. Best-effort:
  // a failure (the table not yet migrated, say) is logged, never thrown.
  // Nothing here reaches any surface.
  const { recordWinProbabilityShadow } = require('./winProbabilityShadow.service');
  recordWinProbabilityShadow({ leagueId, season, week, scored, decorations, now: clock.now() })
    .catch((err) => console.error('win probability shadow: record failed', err.message));
}

/**
 * Score a league week and announce it: the in-transaction half on its own
 * pooled transaction, then the post-commit half. A caller that must commit
 * something else beside the re-score (the stat correction, spec #2602) calls
 * the two halves itself instead. `live` is the live tick's call (scheduler,
 * liveBoxPoll): a final Matchup then keeps its stored score (#2750).
 */
async function scoreMatchups({ leagueId, season, week, plays = [], settle = false, live = false }) {
  // withTransaction owns connect, BEGIN, COMMIT-or-guarded-ROLLBACK and the
  // release rule (ADR 0033). It returns exactly what the announcement below
  // needs, and that work runs AFTER the connection is back in the pool.
  const result = await withTransaction(
    pool,
    (client) => scoreMatchupsInTransaction(client, { leagueId, season, week, settle, live }),
    { label: 'scoring' }
  );
  await announceScored({ leagueId, season, week, plays, ...result });
  return { scored: result.scored };
}

module.exports = {
  generateMatchups,
  scoreMatchups,
  scoreMatchupsInTransaction,
  announceScored,
};
