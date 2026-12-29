import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import apiClient from '../../../api/apiClient';
import { useLeague } from '../../../hooks/useLeague';
import { useStandings } from '../../../hooks/useStandings';
import { formatPoints, parseRosterSlots } from '../../../shared/lib';
import {
  useMatchup, matchupBoard, matchupFromDetailBody, playerFromDetailRow, deltasFor, playersRemaining,
} from '../../../entities/matchup';
import { pairStartersBySlot } from '../../../entities/roster';
import { recordsByTeamId } from '../../../entities/standings';
import { useCelebrateTouchdown } from '../../../features/celebrate-touchdown';
import { useMatchupView } from '../../../features/toggle-matchup-view';

/**
 * The Matchup page's data (ADR 0031, #903): everything the page composes its
 * widgets and features from, derived in one place so the page stays a
 * layout. It replaces the state the legacy Matchup Detail page kept inline.
 *
 *   - The league, through the shared league cache (useLeague / ADR 0004):
 *     its name for the breadcrumb and the LED board, its `roster_slots` keys
 *     in commissioner order as the `slotOrder` THIS page model pairs starters
 *     by (IDP slots included; pairing refuses without it, so both lineup
 *     views render nothing until the league row arrives), and its `best_ball`
 *     flag for the bench-left rule.
 *   - The Matchup as a read model (entities/matchup, ADR 0029) with the score
 *     feed and the Team identity feed composed inside the hook: `matchup`
 *     (the scoreboard, with the live NFL game rows on `.games`, #885),
 *     `detail` (the lineup payload beneath it: benches, the viewer's Team id,
 *     the what-if, `is_playoff`) and the two sides' unpaired `homeStarters`/
 *     `awayStarters`. This page model pairs them itself (#1210: pairing
 *     starters by slot is a Roster/Lineup fact, ADR 0029, so it lives in
 *     `entities/roster`'s `pairStartersBySlot`, never inside the Matchup
 *     entity) with the `slotOrder` below, into `starterRows`, the ONE paired
 *     row list both views render, and derives `scoreboardRows` from it: the
 *     same pairs with each player through the Matchup entity's
 *     `playerFromDetailRow` (#2147), the rows the Scoreboard view's widget
 *     reads. A `scores:updated` event moves the model with no refetch; a
 *     reconnect refetches silently.
 *   - The status chip and the started state are the server's status fact
 *     (ADR 0030) read through the entity's `matchupBoard`, never a timer.
 *     `isLive` is the exact live status (not the started state) and gates
 *     the live-only surfaces: the NFL game strip, the last-plays ticker and
 *     the bench what-if.
 *   - The scoring standings, through the shared week-keyed cache
 *     (useStandings), for the record the scoreboard strip prints under a
 *     Team name: a Team's record does not join the Matchup wire (spec #890's
 *     ruling), so the page passes it down. Held until the league row is on
 *     hand so the cache key carries the current week from the first request.
 *   - The play-driven concerns, fed by the score feed's whole event through
 *     the hook's `onScores`: the touchdown celebrations (the
 *     celebrate-touchdown feature's `handlePlays`, with the two starter id
 *     sets read from the latest detail body through a ref so the handler
 *     stays stable and the feed never re-subscribes), the ticker of touchdown
 *     plays by either side for the Scoreboard view (newest first, capped),
 *     and the retro field's active play: EVERY play type by either side, a
 *     touchdown dashing the sprite and a moment play flashing the callout,
 *     cleared by a timer sized to the play.
 *   - Points left on the bench, per side from the hindsight endpoint
 *     (`GET /api/team/hindsight`), read only once the Matchup is final AND the
 *     league is known and not best ball: best ball sets no lineup, so nothing
 *     is ever left on a bench (ADR 0023), and until the league is known no
 *     read happens so a best-ball zero never flashes. Final is the MODEL's
 *     status and not the fetched body's `final` flag (#912), so a week that
 *     settles over the score feed issues the read and renders the line with no
 *     refetch; the read fires at most once per (team, season, week) however
 *     many entries arrive, and the figures it read stay put when a status that
 *     moves off final merely hides the line. A failed read is skipped silently
 *     (a supplementary stat).
 *   - The view (Standard or Scoreboard), remembered per viewer by the
 *     toggle-matchup-view feature under ONE stable key: the signed-in user's
 *     id from the redux user slice (`state.user.id`, on hand at first paint),
 *     the feature's own `anon` fallback when there is none. The viewer's Team
 *     id is never part of the key (#903 review): it lands with the detail
 *     body, after first paint, and a key that flips would re-read the memory
 *     under a new name and flip the view. Two signed-in managers on one
 *     browser still never share the choice.
 *   - The header's status chip (`statusChip`): the entity's label with the
 *     canvas's statusChip() variant per status, LIVE on the danger tint with
 *     the dot, Final success, Awaiting final warning, Scheduled neutral; the
 *     same map the scoreboard strip's view model carries, so the two chips
 *     agree (#903 review).
 */

const RETRO_DASH_MS = 1000;
const RETRO_MOMENT_MS = 1800;
const TICKER_LIMIT = 12;
const NO_DELTAS = new Map();

/**
 * The league's roster_slots keys in commissioner order, or an empty list.
 * `roster_slots` is jsonb and normally arrives already parsed, but a string is
 * tolerated the same way the other two island readers of this column do
 * (shared/lib's `parseRosterSlots`, #1165): a string-typed `roster_slots` now
 * yields slot keys here too, instead of the empty list this used to fall back
 * to for anything but a literal array.
 */
function slotOrderFor(league) {
  return parseRosterSlots(league?.roster_slots)
    .map((s) => (s && s.key != null ? String(s.key) : null))
    .filter(Boolean);
}

/**
 * One team's called shot line for the bench card (#1857), or null: "Called
 * shot: {starter} over {benched} · 11.4 to 6.2" and, once judged, "Hit" or
 * "Miss" (a void shows the line and no word). The server sends the shot only
 * once both players have locked. While it is open each player's points are
 * read live: the starter off the entity's score-bumped starters, the benched
 * player off the bench plus the deltas this page has summed since the read (the
 * entity bumps starters only). Judged numbers stand once hit or miss; a number
 * the wire does not know (a void shot, a player dropped since) reads as a dash,
 * never 0.0.
 */
function calledShotView(shot, { starters, bench, deltas }) {
  if (!shot?.starter || !shot?.benched) return null;
  const judged = shot.outcome === 'hit' || shot.outcome === 'miss';
  const pointsOf = (side) => {
    if (judged) return side.points;
    const started = (starters || []).find((p) => p.id === side.playerId);
    if (started) return started.points;
    const benched = (bench || []).find((p) => p.id === side.playerId);
    if (benched) return Math.round(((Number(benched.points) || 0) + (deltas.get(side.playerId) || 0)) * 100) / 100;
    return side.points;
  };
  return {
    text: `Called shot: ${shot.starter.name} over ${shot.benched.name} · ${formatPoints(pointsOf(shot.starter))} to ${formatPoints(pointsOf(shot.benched))}`,
    outcome: judged ? (shot.outcome === 'hit' ? 'Hit' : 'Miss') : null,
  };
}

export function useMatchupPage(leagueId, matchupId) {
  // persist: the page paints the league row from the device on a refresh (ADR 0074).
  const { league, viewerTeamId: leagueViewerTeamId } = useLeague(leagueId, { persist: true });
  const userId = useSelector((state) => state.user?.id ?? null);
  const slotOrder = useMemo(() => slotOrderFor(league), [league]);

  const celebration = useCelebrateTouchdown();
  const { handlePlays } = celebration;

  const [ticker, setTicker] = useState([]);
  const [retroActivePlay, setRetroActivePlay] = useState(null);
  const [homeBenchLeft, setHomeBenchLeft] = useState(null);
  const [awayBenchLeft, setAwayBenchLeft] = useState(null);
  // Points summed per player from score events since the last read, so a
  // bench player's live points move (the entity bumps starters only, #1857).
  // Tied to the read they sum against: `read` is the detail body they were
  // summed on, and a different body (a refetch or resync) means they are spent.
  const [live, setLive] = useState({ read: null, deltas: NO_DELTAS });
  const retroTimeoutRef = useRef(null);
  // The latest detail body, so the play handler reads the current lineups and
  // viewer id without closing over them (and without re-subscribing the feed).
  const detailRef = useRef(null);
  // The (team, season, week) the hindsight read has already been issued for.
  const benchLeftReadRef = useRef(null);

  const handleScores = useCallback((event) => {
    const plays = (event && event.plays) || [];
    if (!plays.length) return;

    const deltaById = deltasFor(event, detailRef.current?.matchup?.week);
    if (deltaById.size) {
      const read = detailRef.current;
      setLive((prev) => {
        const next = new Map(prev.read === read ? prev.deltas : NO_DELTAS);
        deltaById.forEach((d, id) => next.set(id, (next.get(id) || 0) + d));
        return { read, deltas: next };
      });
    }

    const detailNow = detailRef.current;
    const viewerTeamId = detailNow?.viewerTeamId ?? null;
    // Viewer first: the board says which roster leads, so the sides below are first/second.
    const { first: firstSide, second: secondSide } = matchupBoard(matchupFromDetailBody(detailNow), viewerTeamId);
    const idsOf = (side) => new Set((detailNow?.[side.origin]?.starters || []).map((p) => p.id));
    const firstIds = idsOf(firstSide);
    const secondIds = idsOf(secondSide);
    const myStarterIds = firstSide.isViewer ? firstIds : new Set();
    const oppStarterIds = firstSide.isViewer ? secondIds : new Set();

    handlePlays(plays, { myStarterIds, oppStarterIds });

    // The ticker: every touchdown by either side of this Matchup, newest first.
    const tickerAdds = plays
      .filter((p) => p && p.isTouchdown !== false && (firstIds.has(p.playerId) || secondIds.has(p.playerId)))
      .map((p) => ({ ...p, side: firstIds.has(p.playerId) ? 'first' : 'second' }));
    if (tickerAdds.length) {
      setTicker((prev) => [...tickerAdds.reverse(), ...prev].slice(0, TICKER_LIMIT));
    }

    // The retro field: every play type by either side, the latest one wins.
    const retroAdds = plays.filter((p) => p && (firstIds.has(p.playerId) || secondIds.has(p.playerId)));
    if (retroAdds.length) {
      const latest = retroAdds[retroAdds.length - 1];
      const isTouchdown = latest.isTouchdown !== false;
      if (retroTimeoutRef.current) clearTimeout(retroTimeoutRef.current);
      setRetroActivePlay({
        side: firstIds.has(latest.playerId) ? 'first' : 'second',
        type: latest.type,
        isTouchdown,
        nflTeam: latest.nflTeam,
        opponent: latest.opponent,
      });
      retroTimeoutRef.current = setTimeout(() => {
        setRetroActivePlay(null);
        retroTimeoutRef.current = null;
      }, isTouchdown ? RETRO_DASH_MS : RETRO_MOMENT_MS);
    }
  }, [handlePlays]);

  // persist: the detail paints from the device on a refresh; fromDevice holds the player names until the answer lands (ADR 0074).
  const {
    matchup: readMatchup, detail, homeStarters, awayStarters, loading, error, refetch, fromDevice, answered,
  } = useMatchup(leagueId, matchupId, {
    onScores: handleScores,
    slotOrder,
    persist: true,
  });

  // Players remaining is the server's number (the one definition: not final, not Out, not unavailable).
  // Only when the server left either side's count out do both come from the client helper over the
  // starters and the live game rows, so the two sides never mix sources.
  const matchup = useMemo(() => {
    if (!readMatchup) return readMatchup;
    const missing = readMatchup.home?.playersRemaining == null || readMatchup.away?.playersRemaining == null;
    if (!missing || !homeStarters?.length || !awayStarters?.length) return readMatchup;
    return {
      ...readMatchup,
      home: { ...readMatchup.home, playersRemaining: playersRemaining(homeStarters, readMatchup.games) },
      away: { ...readMatchup.away, playersRemaining: playersRemaining(awayStarters, readMatchup.games) },
    };
  }, [readMatchup, homeStarters, awayStarters]);

  const viewerTeamId = detail?.viewerTeamId ?? leagueViewerTeamId ?? null;
  const board = matchupBoard(matchup, viewerTeamId);
  // Viewer first: everything below that the page hands a surface is in the board's order.
  const homeFirst = board.first.origin === 'home';
  const inOrder = (home, away) => (homeFirst ? { first: home, second: away } : { first: away, second: home });

  // Starters arrive from the entity unpaired (#1210); the page model pairs
  // them by slot (entities/roster's fact, ADR 0029) and refuses without the
  // league's slot order exactly as the entity used to, so both lineup views
  // render nothing until the league row arrives rather than pairing against a
  // fantasy-standard default that mis-places IDP starters.
  const starterRows = useMemo(
    () => {
      const { first, second } = inOrder(homeStarters, awayStarters);
      return pairStartersBySlot(first, second, slotOrder);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `homeFirst` stands for the board's order
    [homeStarters, awayStarters, slotOrder, homeFirst]
  );

  // The retro scoreboard's rows: the same pairs with each player normalised by
  // the Matchup entity (#2147), so the widget names no wire column. A side
  // nobody filled stays null. `starterRows` itself stays on the wire shape the
  // Slot comparison, the Decision card lookup and the live deltas read.
  const scoreboardRows = useMemo(
    () => starterRows.map((row) => ({
      ...row,
      first: playerFromDetailRow(row.first),
      second: playerFromDetailRow(row.second),
    })),
    [starterRows]
  );

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

  // Clear the retro timer on unmount so a late timeout never fires after the
  // page is gone.
  useEffect(() => () => {
    if (retroTimeoutRef.current) {
      clearTimeout(retroTimeoutRef.current);
      retroTimeoutRef.current = null;
    }
  }, []);

  // Final is the MODEL's status, never the fetched body's `final` flag (#912):
  // the score feed moves the status through applyScoreEvent (ADR 0030, status
  // is a server fact, and the server states `final` for exactly a settled
  // week), so a Matchup that settles while the page is open is final here with
  // no refetch, and one that a correction pass re-opens stops being final. The
  // board states it (a status the server did not state falls back to the
  // `final` flag inside `matchupBoard`).
  const { isFinal, isLive } = board;

  // Points left on the bench: only once final, and only for a league that
  // sets a lineup (ADR 0023). Both gates are read here, so a best-ball league
  // or an unknown league issues no read at all. The read's (team, season,
  // week) come off the model too, so one Matchup fact drives the whole read.
  const benchLeftWeek = matchup?.week;
  const benchLeftSeason = matchup?.season;
  const homeTeamId = matchup?.home?.teamId ?? null;
  const awayTeamId = matchup?.away?.teamId ?? null;
  const benchLeftEligible = !!(isFinal && homeTeamId != null && awayTeamId != null && league && !league.best_ball);
  useEffect(() => {
    if (!benchLeftEligible) return undefined;
    // At most one read per (team, season, week), however many score entries
    // arrive: hindsight for a settled week is one answer, and eligibility can
    // be re-entered (a correction pass moving the status off final and back).
    // The ref holds the key already read; a new Matchup on the same page has a
    // new key and clears the last one's figures before its own read lands.
    const readKey = `${leagueId}|${homeTeamId}|${awayTeamId}|${benchLeftSeason}|${benchLeftWeek}`;
    if (benchLeftReadRef.current === readKey) return undefined;
    benchLeftReadRef.current = readKey;
    setHomeBenchLeft(null);
    setAwayBenchLeft(null);
    let cancelled = false;
    const url = (teamId) =>
      `/api/team/hindsight?leagueId=${leagueId}&teamId=${teamId}&season=${benchLeftSeason}&week=${benchLeftWeek}`;
    const read = (result) =>
      (result.status === 'fulfilled' && typeof result.value?.data?.pointsLeftOnBench === 'number'
        ? result.value.data.pointsLeftOnBench
        : null);
    Promise.allSettled([apiClient.get(url(homeTeamId)), apiClient.get(url(awayTeamId))]).then(([home, away]) => {
      if (cancelled) return;
      setHomeBenchLeft(read(home));
      setAwayBenchLeft(read(away));
    });
    return () => { cancelled = true; };
  }, [benchLeftEligible, leagueId, homeTeamId, awayTeamId, benchLeftSeason, benchLeftWeek]);

  // Standings, held until the league row (and so its current week) is on
  // hand: useStandings keys its shared cache entry by that week.
  const standings = useStandings(league ? leagueId : null, league?.current_week, { persist: true });
  // A plain object keyed by Team id, the lookup shape the scoreboard strip reads.
  const records = useMemo(() => {
    const rows = Array.isArray(standings.data?.standings) ? standings.data.standings : [];
    return rows.length ? Object.fromEntries(recordsByTeamId(rows)) : null;
  }, [standings.data]);

  // Keyed by the user alone (never the Team id): one key, known at first paint.
  const [view, setView] = useMatchupView(userId);

  // The viewer's roster side of the detail body: the board's first side when it is the viewer's Team.
  const viewerRoster = board.first.isViewer && detail ? detail[board.first.origin] : null;
  const viewerHasRoster = !!viewerRoster
    && ((viewerRoster.starters || []).length > 0 || (viewerRoster.bench || []).length > 0);

  const liveDeltas = live.read === detail ? live.deltas : NO_DELTAS;

  return {
    league,
    leagueName: league?.name ?? null,
    viewerTeamId,
    matchup,
    detail,
    starterRows,
    scoreboardRows,
    homeStarters,
    awayStarters,
    loading,
    error,
    refetch,
    fromDevice,
    answered,
    records,
    statusChip: board.chip,
    // The empty slot's "Set lineup" link only makes sense while a lineup can
    // still be set: a scheduled or live Matchup, in a league that is not best
    // ball (best ball sets no lineup, ADR 0023). Held until the league is known.
    canSetLineup: !!league && !league.best_ball && board.hasStarted !== null && !board.settled,
    isLive,
    isFinal,
    isPlayoff: !!detail?.matchup?.is_playoff,
    isConsolation: !!detail?.matchup?.is_consolation,
    board,
    games: matchup?.games || [],
    benches: inOrder(detail?.home?.bench || [], detail?.away?.bench || []),
    benchLeft: inOrder(homeBenchLeft, awayBenchLeft),
    // Each team's called shot line, once the server shows it (#1857).
    calledShots: inOrder(
      calledShotView(detail?.home?.calledShot, { starters: homeStarters, bench: detail?.home?.bench, deltas: liveDeltas }),
      calledShotView(detail?.away?.calledShot, { starters: awayStarters, bench: detail?.away?.bench, deltas: liveDeltas })
    ),
    // The line shows only for a final Matchup in a league that sets a lineup
    // (ADR 0023); it waits for the league so a best-ball zero never flashes.
    showBenchLeft: isFinal && !!league && !league.best_ball,
    whatIf: detail?.viewerWhatIf ?? null,
    viewerHasRoster,
    ticker,
    retroActivePlay,
    celebration,
    view,
    setView,
  };
}

export default useMatchupPage;
