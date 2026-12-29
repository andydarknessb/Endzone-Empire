import { useEffect, useRef, useState } from 'react';
import { playoffRound, viewerPlayoffScore } from './playoffLook';
import { readPlayoffSnowOn, writePlayoffSnowOn } from './snowPreference';

const KNOCK_MS = 7000; // the CSS knock runs 7s (playoffLook.css, po-cap-knock-a)

/**
 * The playoff look for a page: null when the look is off (no Matchup, no League row,
 * or a complete season), else { round, snowOn, toggleSnow, bump, knock }. bump counts
 * how many times the viewer's Team has scored in its own non-consolation playoff
 * Matchup since this page mounted. knock is the board's knock for the latest rise on
 * that Matchup: 'a' or 'b' while it plays, 'still' after, null before any rise there.
 *
 * @param {object} input
 * @param {object|null} input.matchup        the playoff Matchup that turns the look on, or null for off
 * @param {object|null} input.league         the League row
 * @param {object|null} input.viewerMatchup  the viewer's own Matchup on this page, or null
 * @param {number|null} input.viewerTeamId
 * @param {boolean} [input.answered]         the viewer's Matchup has its first answer on screen; until then no rise counts (ADR 0074)
 */
export function usePlayoffLook({ matchup, league, viewerMatchup, viewerTeamId, answered = true }) {
  const [snowOn, setSnowOn] = useState(readPlayoffSnowOn);
  const [bump, setBump] = useState(0);
  const [knock, setKnock] = useState(null);
  const timer = useRef(null);
  const last = useRef({ id: null, score: null });
  // A copy or an earlier visit's entry paints first. Until its first answer is on screen no rise counts (a live event over
  // the copy included), and the answer that lands is a baseline, not a score (ADR 0074).
  const answeredBefore = useRef(answered);
  const id = viewerMatchup?.id ?? null;
  const score = viewerPlayoffScore(viewerMatchup, viewerTeamId);

  // A rise counts only on the same Matchup, from a known score to a higher one. The knock
  // belongs to the Matchup it was counted on, so a change of Matchup clears it.
  useEffect(() => {
    const prev = last.current;
    last.current = { id, score };
    const landed = answered && !answeredBefore.current;
    answeredBefore.current = answered;
    if (prev.id !== id) {
      clearTimeout(timer.current);
      setKnock(null);
    }
    if (answered && !landed && id != null && prev.id === id && prev.score != null && score != null && score > prev.score) {
      setBump((n) => n + 1);
      setKnock((k) => (k === 'a' ? 'b' : 'a'));
      clearTimeout(timer.current);
      // shortcut: a scoreboard that remounts inside these 7 seconds replays the knock from its start and snaps to rest
      // when the timer ends; give the knock a start time if a view switch mid-knock ever matters.
      timer.current = setTimeout(() => setKnock('still'), KNOCK_MS);
    }
  }, [id, score, answered]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const toggleSnow = () => {
    const next = !snowOn;
    writePlayoffSnowOn(next);
    setSnowOn(next);
  };

  // No League row, or a finished season, means no look: a Final must not replay on every visit.
  if (!matchup || !league || league.season_status === 'complete') return null;
  return {
    round: playoffRound(matchup.week, league), snowOn, toggleSnow, bump, knock,
  };
}
