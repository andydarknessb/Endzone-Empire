import { useEffect, useMemo, useRef, useState } from 'react';
import { playoffRound, viewerPlayoffScore } from './playoffLook';
import { readPlayoffSnowOn, writePlayoffSnowOn } from './snowPreference';

/**
 * The playoff look for a page: null when the look is off, else { round, snowOn,
 * toggleSnow, bump }. bump counts how many times the viewer's Team has scored in
 * its own non-consolation playoff Matchup since this page mounted.
 *
 * @param {object} input
 * @param {object|null} input.matchup        the playoff Matchup that turns the look on, or null for off
 * @param {object|null} input.league         the League row
 * @param {object|null} input.viewerMatchup  the viewer's own Matchup on this page, or null
 * @param {number|null} input.viewerTeamId
 */
export function usePlayoffLook({ matchup, league, viewerMatchup, viewerTeamId }) {
  const [snowOn, setSnowOn] = useState(readPlayoffSnowOn);
  const [bump, setBump] = useState(0);
  const last = useRef({ id: null, score: null });
  const id = viewerMatchup?.id ?? null;
  const score = viewerPlayoffScore(viewerMatchup, viewerTeamId);

  // A rise counts only on the same Matchup, from a known score to a higher one.
  useEffect(() => {
    const prev = last.current;
    last.current = { id, score };
    if (id != null && prev.id === id && prev.score != null && score != null && score > prev.score) {
      setBump((n) => n + 1);
    }
  }, [id, score]);

  const week = matchup?.week;
  const regular = league?.regular_season_weeks;
  const teams = league?.playoff_teams;
  const round = useMemo(
    () => playoffRound(week, { regular_season_weeks: regular, playoff_teams: teams }),
    [week, regular, teams],
  );

  const toggleSnow = () => {
    const next = !snowOn;
    writePlayoffSnowOn(next);
    setSnowOn(next);
  };

  if (!matchup) return null;
  return {
    round, snowOn, toggleSnow, bump,
  };
}
