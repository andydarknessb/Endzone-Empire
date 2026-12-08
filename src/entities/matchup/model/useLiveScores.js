import { useEffect, useRef, useState } from 'react';
import { subscribeToScoreFeed } from '../../../shared/lib';

/**
 * Live points via the existing scores socket (#1241, ADR 0037 ticket 9): the
 * same `scores:updated` feed Game Center and Matchup Detail already read
 * (`shared/lib`'s `subscribeToScoreFeed`, which opens its own socket per caller).
 * The week's rows are written by the one feed `useWeekMatchups` opens per League (`retainFeed`).
 *
 * Each whole event goes to `onScores`, and a reconnect's resync goes to
 * `onResync` (after the last event is dropped), so the caller owns what the
 * event changes: the Lineup's points deltas live in the Roster entity
 * (#3185), the week's Matchups read the same event through `useWeekMatchups`.
 * The event is also returned as `scoreEvent`, which the League dashboard reads
 * for its "As of" stamp.
 */
export function useLiveScores({ leagueId, onScores, onResync } = {}) {
  const [scoreEvent, setScoreEvent] = useState(null);
  const handlers = useRef({ onScores, onResync });
  handlers.current = { onScores, onResync };

  useEffect(() => {
    if (leagueId == null) return undefined;
    return subscribeToScoreFeed(leagueId, {
      onScores: (event) => {
        setScoreEvent(event);
        handlers.current.onScores?.(event);
      },
      resync: () => {
        setScoreEvent(null);
        handlers.current.onResync?.();
      },
    });
  }, [leagueId]);

  return { scoreEvent };
}

export default useLiveScores;
