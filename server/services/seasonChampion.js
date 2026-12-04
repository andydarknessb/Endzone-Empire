/**
 * Pure: the season's champion from its Matchups, the winner of the last final,
 * non-consolation playoff game (the home Team on a tie). Null when no playoff
 * final is decided. `week` is that final's week, the key rolloverSeason locks on.
 * The champion Trophy award and rolloverSeason both read the champion here.
 */
function decideChampion(matchups) {
  const finals = matchups
    .filter((m) => m.is_playoff && !m.is_consolation && m.final)
    .sort((a, b) => b.week - a.week);
  const last = finals[0];
  if (!last) return null;
  const homeWins = Number(last.home_score) >= Number(last.away_score);
  return { teamId: homeWins ? last.home_team_id : last.away_team_id, week: last.week };
}

module.exports = { decideChampion };
