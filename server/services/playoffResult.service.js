const pool = require('../modules/pool');
const { lastPlayoffWeek, playoffRounds } = require('./season.service');
const { roundName } = require('./postgameCutscene.service');
const { homeAdvancesOnTie } = require('./seasonChampion');
const { sendAlert } = require('./pushAlerts.service');

/**
 * The Playoff result sender (CONTEXT.md, Push alerts): the Advance week
 * follow-up's step for a League's just-settled week. It reads the week's
 * non-consolation playoff Matchups and hands them to the `playoff-result` kind,
 * which resolves each Team's Manager and each Team's scene. A week with no such
 * Matchup sends nothing.
 */
async function sendPlayoffResults({ leagueId, season, week }) {
  const { rows: [league] } = await pool.query('SELECT * FROM "leagues" WHERE "id" = $1', [leagueId]);
  if (!league) return;
  const { rows } = await pool.query(
    `SELECT "id", "home_team_id", "away_team_id", "home_score", "away_score", "is_playoff", "is_consolation"
       FROM "matchups"
      WHERE "league_id" = $1 AND "season" = $2 AND "week" = $3
        AND "is_playoff" AND NOT "is_consolation" AND "final"`,
    [leagueId, season, week]
  );
  if (rows.length === 0) return;
  // The round is the week less the regular-season weeks, as the Postgame cutscene names it.
  const count = playoffRounds(league.playoff_teams);
  const round = Number(week) - (Number(league.regular_season_weeks) || 0);
  await sendAlert({
    kind: 'playoff-result',
    leagueId: league.id,
    leagueName: league.name,
    week: Number(week),
    lastPlayoffWeek: lastPlayoffWeek(league),
    round: { name: roundName(round, count), next: round < count ? roundName(round + 1, count) : null },
    matchups: rows.map((row) => ({
      matchupId: Number(row.id),
      homeTeamId: Number(row.home_team_id),
      awayTeamId: Number(row.away_team_id),
      homeScore: Number(row.home_score),
      awayScore: Number(row.away_score),
      advancesOnTie: homeAdvancesOnTie(row),
      isPlayoff: Boolean(row.is_playoff),
      isConsolation: Boolean(row.is_consolation),
    })),
  });
}

module.exports = { sendPlayoffResults };
