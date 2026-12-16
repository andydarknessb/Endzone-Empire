const pool = require('../modules/pool');
const { playoffRounds, getPlayoffSeeds, getConsolationSeeds } = require('./season.service');
const { decideChampion } = require('./seasonChampion');
const { isPickemOnly } = require('./leagueType');

// Statuses in which Advance week has created the bracket (season.service's seed step).
const BRACKET_STATUSES = ['playoffs', 'complete'];

// A Consolation final has no Trophy and decideChampion excludes Consolation games,
// so its winner is the score, home Team on a level score, as decideChampion rules it.
const scoreWinner = (m) => (Number(m.home_score) >= Number(m.away_score) ? m.home_team_id : m.away_team_id);

/**
 * Pure: one bracket's rounds from its stored seeds and its own Matchups. A round
 * with no Matchups yet is still listed, with its week and no games. A Team is a
 * bye in a round with games when it is seeded, plays no game in that round and
 * played none earlier in the bracket. `winnerOfLast` names the last game's winner
 * once that game is final.
 */
function buildBracket({ seedMap, teamNames, matchups, regularWeeks, size, winnerOfLast }) {
  const seeds = [...seedMap]
    .sort(([, a], [, b]) => a - b)
    .map(([teamId, seed]) => ({ teamId, seed, teamName: teamNames.get(teamId) ?? null }));
  const seededIds = seeds.map((s) => s.teamId);
  // A legacy Consolation bracket has Matchups but no seed rows (size 0): keep its rounds.
  const count = Math.max(playoffRounds(size), ...matchups.map((m) => m.playoff_round));
  const teamsIn = (rows) => new Set(rows.flatMap((m) => [m.home_team_id, m.away_team_id]));

  const rounds = [];
  for (let round = 1; round <= count; round += 1) {
    const games = matchups.filter((m) => m.playoff_round === round);
    const inRound = teamsIn(games);
    const earlier = teamsIn(matchups.filter((m) => m.playoff_round < round));
    const later = teamsIn(matchups.filter((m) => m.playoff_round > round));
    rounds.push({
      round,
      week: regularWeeks + round,
      games: games.map((m) => {
        let advancedTeamId = null;
        if (m.final) {
          advancedTeamId = round === count
            ? winnerOfLast(m)
            : [m.home_team_id, m.away_team_id].find((id) => later.has(id)) ?? null;
        }
        return {
          matchupId: m.id,
          homeTeamId: m.home_team_id,
          awayTeamId: m.away_team_id,
          homeScore: Number(m.home_score),
          awayScore: Number(m.away_score),
          final: Boolean(m.final),
          advancedTeamId,
        };
      }),
      byeTeamIds: games.length === 0 ? [] : seededIds.filter((id) => !inRound.has(id) && !earlier.has(id)),
    });
  }
  return { seeds, rounds };
}

/**
 * #3418: both brackets of a League's current season, read-only. Nothing here
 * seeds, re-seeds or advances; the stored seed tables and the season's playoff
 * Matchups are the whole input. Null when the League does not exist.
 */
async function getLeagueBracket({ leagueId }) {
  const leagueResult = await pool.query(`SELECT * FROM "leagues" WHERE "id" = $1`, [leagueId]);
  const league = leagueResult.rows[0];
  if (!league) return null;
  const season = league.current_season;
  const regularWeeks = Number(league.regular_season_weeks);
  if (isPickemOnly(league) || !BRACKET_STATUSES.includes(league.season_status)) {
    return { season, created: false, regularSeasonWeeks: regularWeeks, championTeamId: null, playoff: null, consolation: null };
  }

  const teamsResult = await pool.query(`SELECT "id", "name" FROM "teams" WHERE "league_id" = $1`, [leagueId]);
  const teamNames = new Map(teamsResult.rows.map((t) => [t.id, t.name]));
  const matchupsResult = await pool.query(
    `SELECT "id", "week", "home_team_id", "away_team_id", "home_score", "away_score", "final",
            "is_playoff", "playoff_round", "is_consolation"
     FROM "matchups"
     WHERE "league_id" = $1 AND "season" = $2 AND "is_playoff" = true
     ORDER BY "week", "id"`,
    [leagueId, season]
  );
  const matchups = matchupsResult.rows;
  const trophyResult = await pool.query(
    `SELECT "team_id" FROM "trophies"
     WHERE "league_id" = $1 AND "season" = $2 AND "type" = 'champion'
     LIMIT 1`,
    [leagueId, season]
  );
  const trophyTeamId = trophyResult.rows[0]?.team_id ?? null;

  const playoffMatchups = matchups.filter((m) => !m.is_consolation);
  const playoffSeedMap = await getPlayoffSeeds({ leagueId });
  const playoff = buildBracket({
    seedMap: playoffSeedMap,
    teamNames,
    matchups: playoffMatchups,
    regularWeeks,
    // Advance week seeds min(playoff_teams, Teams) (settle.service), so the bracket is no bigger than the field.
    size: Math.min(league.playoff_teams, teamNames.size),
    // The champion Trophy holder when awarded, else the rule decideChampion applies to this final.
    winnerOfLast: (m) => trophyTeamId ?? decideChampion([m]).teamId,
  });

  let consolation = null;
  if (league.playoff_consolation) {
    const consolationSeedMap = await getConsolationSeeds({ leagueId });
    consolation = buildBracket({
      seedMap: consolationSeedMap,
      teamNames,
      matchups: matchups.filter((m) => m.is_consolation),
      regularWeeks,
      size: consolationSeedMap.size,
      winnerOfLast: scoreWinner,
    });
  }

  const championTeamId = playoff.rounds.at(-1)?.games[0]?.advancedTeamId ?? null;
  return { season, created: true, regularSeasonWeeks: regularWeeks, championTeamId, playoff, consolation };
}

module.exports = { getLeagueBracket };
