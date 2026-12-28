import React, {
  useCallback, useEffect, useId, useMemo, useRef, useState,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import {
  Frame, FrameHead, PageShell, PixelArrow, PixelHeading, Skel, StatusChip, Tag, YouTag, pixelSx,
} from '../../shared/ui/playselect';
import { SegmentedControl } from '../../shared/ui';
import {
  teamNameLabel, deriveLeaguePhase, LEAGUE_PHASE_META, formatKickoff, roundName,
} from '../../shared/lib';
import { prefersReducedMotion } from '../../lib/reducedMotionMedia';
import { useLeague } from '../../hooks/useLeague';
import { useResource } from '../../hooks/useResource';
import { useWeekMatchups } from '../../entities/matchup';
import LeagueBreadcrumb from '../../components/LeagueBreadcrumb/LeagueBreadcrumb';
import { layoutBracket, pathOf, ROW_PX } from './bracketLayout';
import { hasSeenChampion, recordChampionSeen } from './championMoment';

/*
 * BELOW-ISLAND EDGES, each named with its reason:
 *   - components/LeagueBreadcrumb: the back link every league subpage shows.
 *   - hooks/useLeague: the league row (name, phase, the current week) and the viewer's own Team.
 *   - hooks/useResource: the bracket read, through the shared cache with a device copy for the first paint (ADR 0074).
 *   - lib/reducedMotionMedia: the motion preference that keeps a Team box from starting its Score flash under reduced motion.
 */

const VIEW_PLAYOFFS = 'playoffs';
const VIEW_CONSOLATION = 'consolation';

// Half the gap between two round columns: each connector stub spans it.
const CONNECTOR_PX = 12;
const CONNECTOR_COLOR = 'var(--ps-line)';
// A box or line on a lit path (#3420): Ink, which reads on both themes.
const PATH_COLOR = 'var(--ps-ink)';

/**
 * The Bracket screen, on `/league/:leagueId/bracket` (fantasy Leagues only). Read-only: it draws what
 * GET /api/league/:id/bracket (#3418) returns, once. The winner of a game is the Team the endpoint names
 * as advanced, never the higher score.
 */
export default function LeagueBracketPage() {
  const { leagueId } = useParams();
  const { league, viewerTeamId, loading: leagueLoading } = useLeague(leagueId, { persist: true });
  const currentWeek = league?.current_week ?? null;
  // A copy's week is a visit old: the League row is a baseline only once the network has answered it (ADR 0074).
  const leagueAnswered = league != null && !leagueLoading;
  const {
    bracket: read, readWeek, pending, error, fromNetwork,
  } = useLeagueBracket(leagueId, currentWeek, leagueAnswered);
  // The current week's games take their scores from that week's Matchups, which open the League's score feed (#3420).
  const live = useWeekMatchups(leagueId, currentWeek, { persist: true });
  // Once the week's Matchups have answered from the network on this mount (sticky). A figure a copy showed is compared
  // with its answer only after this, so the copy giving way is no flash (ADR 0074).
  const matchupsAnswered = useRef(false);
  if (live.readAt != null || live.error != null) matchupsAnswered.current = true;
  const comparable = fromNetwork && matchupsAnswered.current;
  // The week's Matchups are on screen: a device copy, an answer, or a failure, which releases the hold (#3509).
  const listed = live.hasData || live.error != null;
  // The Matchups the page last showed for the week its bracket was read at (#3521). Written only once the bracket and the
  // week agree: the render where the week moves still carries the old week's rows.
  const lastShown = useRef(null);
  if (readWeek === currentWeek && live.readAt != null && lastShown.current?.matchups !== live.matchups) {
    lastShown.current = { week: currentWeek, matchups: live.matchups };
  }
  // While the bracket is read again after an advance, its games of the week just left keep those rows (#3521).
  const keep = readWeek != null && readWeek !== currentWeek && lastShown.current?.week === readWeek ? lastShown.current : null;
  const bracket = useMemo(
    () => withLiveScores(read, [
      { week: currentWeek, matchups: live.matchups, listed },
      ...(keep ? [{ week: keep.week, matchups: keep.matchups, listed: true }] : []),
    ], currentWeek, fromNetwork),
    [read, live.matchups, currentWeek, listed, keep, fromNetwork],
  );
  const flashes = useScoreFlashes(bracket, live.matchups.length > 0, currentWeek, comparable);
  // The bracket choice lives above the skeleton swap, so a League reload keeps the bracket on screen (#3470).
  const [view, setView] = useState(VIEW_PLAYOFFS);
  const inConsolation = view === VIEW_CONSOLATION && read?.consolation != null;
  const moments = useBracketMoments(read, leagueId, league, inConsolation ? 'consolation' : 'playoff', fromNetwork);
  // The current week's Matchups show once on this mount (#3505): until then the skeleton holds, so a first paint never
  // prints 0 and 0 with no state. Shown is a device copy or an answer, or a failure; with no current week there is nothing to wait for.
  const matchupsShown = useRef(false);
  if (currentWeek != null && listed) matchupsShown.current = true;
  const waitingOnMatchups = currentWeek != null && !matchupsShown.current;

  // The skeleton is the first paint only: a League reload that keeps the row keeps the frame on screen (#3509).
  if (pending || (leagueLoading && league == null) || waitingOnMatchups) {
    return (
      <PageShell testId="league-bracket">
        <Box data-testid="page-skeleton" aria-busy="true" sx={{ display: 'grid', gap: '16px' }}>
          <Skel width="220px" height={40} />
          {Array.from({ length: 2 }).map((_, i) => (
            <Skel key={i} width="100%" height={240} />
          ))}
        </Box>
      </PageShell>
    );
  }

  const phase = league ? deriveLeaguePhase(league) : null;

  return (
    <PageShell testId="league-bracket">
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <LeagueBreadcrumb />
        <PixelHeading level={1}>{league?.name ?? 'Bracket'}</PixelHeading>
        {phase && (
          <Box sx={{ display: 'flex' }}>
            <StatusChip>{LEAGUE_PHASE_META[phase].label}</StatusChip>
          </Box>
        )}
      </Box>

      {error && (
        <Frame
          tier="rule"
          tone="danger"
          component="div"
          role="alert"
          data-testid="league-bracket-error"
          sx={{ padding: '16px 20px', fontSize: '16px' }}
        >
          {error}
        </Frame>
      )}

      {!error && bracket && (
        <BracketSection
          bracket={bracket}
          league={league}
          leagueId={leagueId}
          viewerTeamId={viewerTeamId}
          flashes={flashes}
          moments={moments}
          inConsolation={inConsolation}
          onView={setView}
        />
      )}
    </PageShell>
  );
}

// The bracket is read through the shared resource cache (ADR 0074): a last visit's copy paints it while the request is out,
// and the answer replaces it. It is read once per mount and again when the League's current week changes (#3420), so the
// round an advance settled and the round it created appear without a reload. A re-read keeps the bracket on screen until
// the new one lands. readWeek is the week the answer on screen was read at (#3521): it moves only when an answer lands.
function useLeagueBracket(leagueId, currentWeek, leagueAnswered) {
  const { data, loading, error, refetch } = useResource(
    ['league-bracket', leagueId],
    `/api/league/${leagueId}/bracket`,
    { persist: true },
  );
  // The answer on screen and the week it was read at. A device copy is never an answer: it shows only while its request is out.
  const [answer, setAnswer] = useState({ data: null, week: null });
  const seenWeek = useRef(null);
  if (!loading && error == null && data != null && answer.data !== data) setAnswer({ data, week: seenWeek.current });
  useEffect(() => { seenWeek.current = null; }, [leagueId]);

  // The first week the network's League row shows is the baseline the bracket was read against, not a change. An answer
  // that landed before the row takes the week here. A device copy's week is never a baseline: it may be a visit old.
  useEffect(() => {
    if (currentWeek == null || !leagueAnswered) return;
    const first = seenWeek.current == null;
    const changed = !first && seenWeek.current !== currentWeek;
    seenWeek.current = currentWeek;
    if (changed) refetch();
    else if (first) setAnswer((a) => (a.data != null && a.week == null ? { ...a, week: currentWeek } : a));
  }, [currentWeek, leagueAnswered, refetch]);

  const fromNetwork = answer.data != null && answer.data === data;
  return {
    bracket: data ?? null,
    readWeek: fromNetwork ? answer.week : null,
    pending: data == null && error == null,
    error,
    fromNetwork,
  };
}

function BracketSection({
  bracket, league, leagueId, viewerTeamId, flashes, moments, inConsolation, onView,
}) {
  const shownOnce = useRef(false);

  if (!bracket.created) {
    return (
      <Frame head={<FrameHead><PixelHeading level={2}>Playoff bracket</PixelHeading></FrameHead>}>
        <Box sx={{ p: { xs: '14px', md: '20px' }, fontSize: '16px', color: 'var(--ps-dim)' }}>
          {`The bracket is set when Week ${bracket.regularSeasonWeeks} is advanced.`}
        </Box>
      </Frame>
    );
  }

  const shown = inConsolation ? bracket.consolation : bracket.playoff;
  const label = inConsolation ? 'Consolation bracket' : 'Playoff bracket';

  return (
    <>
      {bracket.consolation != null && (
        <Box sx={{ alignSelf: 'flex-start' }}>
          <SegmentedControl
            options={[
              { value: VIEW_PLAYOFFS, label: 'Playoffs' },
              { value: VIEW_CONSOLATION, label: 'Consolation' },
            ]}
            value={inConsolation ? VIEW_CONSOLATION : VIEW_PLAYOFFS}
            onChange={onView}
            aria-label="Bracket"
          />
        </Box>
      )}
      {/* Keyed by label so a switch starts the phone's round picker on the new bracket's round. */}
      <BracketFrame
        key={label}
        label={label}
        bracket={shown}
        league={league}
        leagueId={leagueId}
        viewerTeamId={viewerTeamId}
        championTeamId={inConsolation ? null : bracket.championTeamId}
        champion={inConsolation ? null : moments.champion}
        flashes={flashes}
        moments={moments}
        shownOnce={shownOnce}
      />
    </>
  );
}

function BracketFrame({
  label, bracket, league, leagueId, viewerTeamId, championTeamId, champion, flashes, moments, shownOnce,
}) {
  const headingId = useId();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('md'), { noSsr: true });
  const { rounds, seeds } = bracket;
  const count = rounds.length;
  // The connectors draw in on the first bracket this screen shows. Decided once, at mount, so a re-render during the
  // draw cannot cut it short; a switch remounts the frame and finds the screen already shown.
  const [draw] = useState(() => !shownOnce.current);
  useEffect(() => { shownOnce.current = true; }, [shownOnce]);
  const seedOf = new Map(seeds.map((s) => [s.teamId, s]));
  const layout = layoutBracket(rounds, seeds);
  // The path highlight (#3420) is from 900px on a pointer device: a hovered Team and a focused game's two Teams light
  // their paths on top of the viewer's, which is always lit. On a phone the viewer's path is the only one lit.
  const [hovered, setHovered] = useState(null);
  const [focused, setFocused] = useState(null);
  const highlight = !phone;
  const litTeams = new Set(viewerTeamId != null ? [viewerTeamId] : []);
  if (highlight) {
    if (hovered != null) litTeams.add(hovered);
    focused?.forEach((teamId) => litTeams.add(teamId));
  }
  const ctx = {
    leagueId,
    viewerTeamId,
    seedOf,
    count,
    complete: league?.season_status === 'complete',
    championTeamId,
    champion,
    draw,
    flashes,
    flashing: moments.flashing,
    endFlash: moments.endFlash,
    endChampion: moments.endChampion,
    paths: pathOf(layout.nodes, litTeams),
    highlight,
    setHovered,
    setFocused,
  };
  // The round being played moves on an advance: a change re-picks the phone's round, and a reload that keeps the round keeps
  // the viewer's own pick (#3509).
  const preferred = pickRound(rounds, league);
  const [picked, setPicked] = useState(preferred);
  const [preferredSeen, setPreferredSeen] = useState(preferred);
  if (preferredSeen !== preferred) {
    setPreferredSeen(preferred);
    setPicked(preferred);
  }
  const shown = phone ? rounds.filter((r) => r.round === picked) : rounds;

  return (
    <Frame
      labelledBy={headingId}
      data-testid="bracket-frame"
      head={<FrameHead><PixelHeading id={headingId} level={2}>{label}</PixelHeading></FrameHead>}
    >
      <Box sx={{ p: { xs: '14px', md: '20px' }, display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
        {phone && count > 1 && (
          <Box sx={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
            <SegmentedControl
              options={rounds.map((r) => ({ value: String(r.round), label: roundName(r.round, count) }))}
              value={String(picked)}
              onChange={(value) => setPicked(Number(value))}
              aria-label="Round"
              scrollable
            />
          </Box>
        )}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: phone ? 'minmax(0, 1fr)' : `repeat(${count}, minmax(0, 1fr))`,
            gap: '24px',
            minWidth: 0,
          }}
        >
          {shown.map((round) => (
            <RoundColumn
              key={round.round}
              round={round}
              nodes={layout.nodes.filter((node) => node.round === round.round)}
              rows={layout.rows}
              ctx={ctx}
              desktop={!phone}
            />
          ))}
        </Box>
      </Box>
    </Frame>
  );
}

// A live score as the number the bracket read sends. The Matchups list sends a decimal column as a string ("104.20"),
// so both screens and the flash's comparison read one figure ("104.2"). A score the list does not state keeps the
// bracket's.
function liveFigure(live, bracketFigure) {
  if (live == null || live === '') return bracketFigure;
  const figure = Number(live);
  return Number.isFinite(figure) ? figure : bracketFigure;
}

// The Matchup statuses a game's state can be (#3505). Any other status reads as no state.
const MATCHUP_STATES = ['scheduled', 'live', 'played'];

// A game's state (#3505): final from the bracket read in any week; otherwise, in the League's current week, its Matchup's
// status. Null when neither says, and the game shows no state.
function stateOf(game, row, isCurrentWeek) {
  if (game.final) return 'final';
  if (!isCurrentWeek || !row) return null;
  // A Matchup marked final before the bracket reads it is played until then, so no Advanced tag runs ahead of the bracket (#3505).
  if (row.status === 'final') return 'played';
  return MATCHUP_STATES.includes(row.status) ? row.status : null;
}

// The games of each week in `weeks` (the League's current week, and a week a held bracket was read at, #3521) take their
// scores and state from that week's Matchups (#3420, #3505), matched by Matchup id. A final game takes no Matchup row: its
// figures are the bracket read's. Every other game keeps the scores the bracket read returned, and so does a game the
// Matchups read holds no score for. Every game gets a state, with or without a Matchup: a final game is final in any week.
// Until a week's Matchups are listed (a device copy counts, ADR 0074), a game of it the bracket read does not have final is
// held (#3509): no score prints for it, and its link's name leaves out the points. A game in a round with no Matchups source
// is held the same way when its week is after the League's current week, or the bracket on screen is a device copy (#3652).
function withLiveScores(bracket, weeks, currentWeek, fromNetwork) {
  if (!bracket) return bracket;
  const byWeek = new Map(weeks.map((w) => [w.week, {
    listed: w.listed,
    byId: new Map(w.matchups.map((m) => [String(m.id), m])),
  }]));
  const overlay = (section) => section && {
    ...section,
    rounds: section.rounds.map((round) => {
      const source = byWeek.get(round.week);
      // With no current week (the League read failed) a sourceless round is held no more than it was before.
      const unsourced = currentWeek != null && (round.week > currentWeek || !fromNetwork);
      return {
        ...round,
        games: round.games.map((game) => {
          const row = game.final ? undefined : source?.byId.get(String(game.matchupId));
          return {
            ...game,
            state: stateOf(game, row, source != null),
            kickoffAt: row?.firstKickoffAt ?? null,
            homeScore: liveFigure(row?.home.score, game.homeScore),
            awayScore: liveFigure(row?.away.score, game.awayScore),
            held: !game.final && (source != null ? !source.listed : unsourced),
          };
        }),
      };
    }),
  };
  return { ...bracket, playoff: overlay(bracket.playoff), consolation: overlay(bracket.consolation) };
}

// The games of the League's current week, in both brackets.
function currentWeekGames(bracket, week) {
  if (!bracket || week == null) return [];
  return [bracket.playoff, bracket.consolation]
    .filter(Boolean)
    .flatMap((section) => section.rounds.filter((round) => round.week === week).flatMap((round) => round.games));
}

// The Score flash (#3420): a current-week score that shows a different figure than on its last render plays the flash.
// A score is compared only once the week's Matchups have landed, so the first load's figures are never a change, and
// a score first shown does not flash. Each change bumps a count per score block; the count keys the block, so it
// remounts and the animation plays again (the same remount VersusPanel uses).
// A figure from a device copy is never compared with the answer that replaces it (ADR 0074): `comparable` says both answers
// are on screen, and a figure records whether it was shown comparably.
function useScoreFlashes(bracket, loaded, week, comparable) {
  const shown = useRef(new Map());
  const [flashes, setFlashes] = useState(() => new Map());
  useEffect(() => {
    if (!loaded) return;
    const changed = [];
    currentWeekGames(bracket, week).forEach((game) => {
      [['home', game.homeScore], ['away', game.awayScore]].forEach(([side, score]) => {
        const key = `${game.matchupId}:${side}`;
        const figure = String(score);
        const before = shown.current.get(key);
        if (before?.comparable && comparable && before.figure !== figure) changed.push(key);
        shown.current.set(key, { figure, comparable });
      });
    });
    if (changed.length > 0) {
      setFlashes((prev) => {
        const next = new Map(prev);
        changed.forEach((key) => next.set(key, (next.get(key) ?? 0) + 1));
        return next;
      });
    }
  }, [bracket, loaded, week, comparable]);
  return flashes;
}

// Every game of a read, tagged with the bracket it is in ('playoff' or 'consolation').
function allGames(bracket) {
  return [['playoff', bracket.playoff], ['consolation', bracket.consolation]]
    .filter(([, section]) => section)
    .flatMap(([name, section]) => section.rounds.flatMap((round) => round.games.map((game) => ({ game, name }))));
}

// The Team boxes that play the Score flash, by `matchupId:teamId` (spec #3417, ticket 4/4), and the CHAMPION moment.
// A game not final on one read and final on the next flashes its advancing Team's box; the first read flashes nothing.
// A box leaves the set when its flash ends, so a switch that remounts it does not flash it again. The champion moment
// is decided once per mount, on the first complete read: a viewer who has not seen it plays it and the record is written.
// `shown` names the bracket on screen: a turn on the other bracket is dropped, not deferred (#3470).
function useBracketMoments(read, leagueId, league, shown, fromNetwork) {
  const [flashing, setFlashing] = useState(() => new Set());
  const [champion, setChampion] = useState(null);
  const finals = useRef(null);
  const decided = useRef(false);
  // Read by the effect below when the read changes, so a change of origin alone does not re-run it.
  const networkRef = useRef(fromNetwork);
  networkRef.current = fromNetwork;

  // Under reduced motion no box starts a flash: base.css makes it 0s, and a 0s animation may never fire the animationend that ends it.
  const addFlashes = useCallback((keys) => {
    if (keys.length > 0 && !prefersReducedMotion()) setFlashing((prev) => new Set([...prev, ...keys]));
  }, []);
  const endFlash = useCallback((key) => {
    setFlashing((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!read) {
      finals.current = null;
      return;
    }
    const before = finals.current;
    // A turn is read only from one network answer to the next: the first answer that replaces a device copy is no flash (ADR 0074).
    const comparable = networkRef.current && before?.network === true;
    const now = new Map();
    const turned = [];
    allGames(read).forEach(({ game, name }) => {
      now.set(game.matchupId, game.final);
      if (comparable && name === shown && before.finals.get(game.matchupId) === false && game.final) {
        turned.push(`${game.matchupId}:${game.advancedTeamId}`);
      }
    });
    finals.current = { finals: now, network: networkRef.current };
    addFlashes(turned);
  }, [read, shown, addFlashes]);

  useEffect(() => {
    if (decided.current || !read?.playoff || !league || league.season_status !== 'complete' || read.championTeamId == null) return;
    decided.current = true;
    if (hasSeenChampion(leagueId, read.season)) {
      setChampion('held');
      return;
    }
    recordChampionSeen(leagueId, read.season);
    setChampion('playing');
    const final = read.playoff.rounds.at(-1)?.games.find((game) => game.advancedTeamId === read.championTeamId);
    addFlashes(final ? [`${final.matchupId}:${read.championTeamId}`] : []);
  }, [read, league, leagueId, addFlashes]);

  // The step-in has played (#3509): the banner holds, so a later remount of the frame shows it whole.
  const endChampion = useCallback(() => {
    setChampion((prev) => (prev === 'playing' ? 'held' : prev));
  }, []);

  return { flashing, endFlash, endChampion, champion };
}

// Keyboard focus only (#3420): a mouse press focuses a link too, and a press is no reason to light a path. A browser
// that cannot match :focus-visible is read as keyboard focus.
function isKeyboardFocus(element) {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

// A Team's row lights its path on a pointer device from 900px (#3420). A touch tap is not a hover.
function hoverRow(ctx, teamId) {
  return {
    onPointerEnter: (event) => { if (ctx.highlight && event.pointerType !== 'touch') ctx.setHovered(teamId); },
    onPointerLeave: () => ctx.setHovered(null),
  };
}

// The round the phone opens on: the one whose week is the League's current week, else the last round once
// the season is complete, else the first.
function pickRound(rounds, league) {
  const byWeek = rounds.find((r) => r.week === league?.current_week);
  if (byWeek) return byWeek.round;
  if (league?.season_status === 'complete') return rounds.at(-1)?.round;
  return rounds[0]?.round;
}

// On a desktop the boxes are placed on the round's column by layoutBracket; on a phone they flow, one round at a
// time, with no connectors.
function RoundColumn({
  round, nodes, rows, ctx, desktop,
}) {
  const name = roundName(round.round, ctx.count);
  // A phone column's gap is 34px, not 12px: each box's state caption (#3505) takes 22px above it (a 16px line, then 6px to
  // the box), and 12px stays clear of the box above. The 22px top padding puts the first box's caption at the column's top
  // edge, clear of the round heading.
  return (
    <Box component="section" data-testid={`bracket-round-${round.round}`} sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <Box sx={{ minHeight: '52px' }}>
        <Box component="h3" sx={{ m: 0, fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ps-dim)' }}>
          {name}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: '14px', color: 'var(--ps-dim)' }}>{`Week ${round.week}`}</Box>
      </Box>
      <Box sx={desktop ? { position: 'relative', height: `${rows * ROW_PX}px` } : { display: 'flex', flexDirection: 'column', gap: '34px', paddingTop: '22px' }}>
        {nodes.map((node) => <PlacedNode key={node.key} node={node} ctx={ctx} desktop={desktop} />)}
      </Box>
      {ctx.champion && round.round === ctx.count && <ChampionBanner state={ctx.champion} onEnd={ctx.endChampion} />}
    </Box>
  );
}

// The connectors of a round draw in after the round before it, one step of the draw each, so the whole bracket is
// drawn inside a second (spec #3417, ticket 4/4).
const DRAW_SPAN_S = 0.8;

function PlacedNode({ node, ctx, desktop }) {
  const place = desktop
    ? {
      position: 'absolute',
      top: `${node.cy - node.height / 2}px`,
      left: 0,
      right: 0,
      height: `${node.height}px`,
    }
    : {};
  if (node.kind === 'open') return <OpenSlot week={node.week} place={place} />;
  const path = ctx.paths.get(node.key);
  const drawDelay = ctx.draw ? ((node.round - 1) * DRAW_SPAN_S) / ctx.count : null;
  if (node.kind === 'bye') {
    return <ByeBox teamId={node.teamId} ctx={ctx} place={place} path={path}>{desktop && <Joins node={node} path={path} drawDelay={drawDelay} />}</ByeBox>;
  }
  return <GameBox game={node.game} ctx={ctx} place={place} path={path}>{desktop && <Joins node={node} path={path} drawDelay={drawDelay} />}</GameBox>;
}

// The lines of a box's join. They are positioned in the box's padding edge, which sits inside its 2px border, so each
// offset is measured from there. A line is a zero-size box with a border, not a background, so a forced-colours page
// keeps it.
const BORDER_PX = 2;
function Joins({ node, path, drawDelay }) {
  const outerTop = node.cy - node.height / 2;
  const middle = node.height / 2 - BORDER_PX - 1;
  const lineSx = (on) => ({
    position: 'absolute', width: `${CONNECTOR_PX}px`, height: 0, borderTop: `2px solid ${on ? PATH_COLOR : CONNECTOR_COLOR}`,
  });
  const joinOn = path.join ? 'true' : undefined;
  // Only the first bracket a screen shows draws in (drawDelay is set); reduced motion draws it at once in the stylesheet.
  const drawn = drawDelay == null ? {} : { className: 'draw-in', style: { animationDelay: `${drawDelay}s` } };
  return (
    <>
      {node.parentLinked && (
        <Box
          aria-hidden="true"
          data-connector="out"
          data-on-path={path.out ? 'true' : undefined}
          {...drawn}
          sx={{ ...lineSx(path.out), left: `calc(100% + ${BORDER_PX}px)`, top: `${middle}px` }}
        />
      )}
      {node.joinFrom != null && (
        <>
          <Box
            aria-hidden="true"
            data-connector="in"
            data-on-path={joinOn}
            {...drawn}
            sx={{
              position: 'absolute',
              left: `-${CONNECTOR_PX + BORDER_PX + 1}px`,
              top: `${node.joinFrom - outerTop - BORDER_PX}px`,
              width: 0,
              height: `${node.joinTo - node.joinFrom}px`,
              borderLeft: `2px solid ${path.join ? PATH_COLOR : CONNECTOR_COLOR}`,
            }}
          />
          <Box
            aria-hidden="true"
            data-connector="in"
            data-on-path={joinOn}
            {...drawn}
            sx={{ ...lineSx(path.join), left: `-${CONNECTOR_PX + BORDER_PX}px`, top: `${middle}px` }}
          />
        </>
      )}
    </>
  );
}

// The CHAMPION banner under the Final column's games (spec #3417, ticket 4/4). It steps in over three frames while it
// plays; held, it shows whole with no motion. The stylesheet owns both, and reduced motion shows it held. Its step-in's end
// calls onEnd, so the banner is held from then on (#3509).
function ChampionBanner({ state, onEnd }) {
  return (
    <Box
      data-testid="bracket-champion"
      data-state={state}
      className="champion-banner"
      onAnimationEnd={(event) => { if (event.target === event.currentTarget) onEnd(); }}
      sx={{
        ...pixelSx(16),
        boxSizing: 'border-box',
        width: '100%',
        px: '10px',
        py: '8px',
        border: '2px solid var(--ps-ink)',
        color: 'var(--ps-ink)',
        textAlign: 'center',
      }}
    >
      CHAMPION
    </Box>
  );
}

function OpenSlot({ week, place }) {
  return (
    <Box
      sx={{
        ...place,
        minHeight: '48px',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        px: '10px',
        border: '2px dashed var(--ps-line)',
        color: 'var(--ps-dim)',
        fontSize: '15px',
      }}
    >
      {`Set after Week ${week - 1}`}
    </Box>
  );
}

function GameBox({
  game, ctx, place, path, children,
}) {
  const home = sideOf(game.homeTeamId, ctx);
  const away = sideOf(game.awayTeamId, ctx);
  const caption = captionText(game);

  // The link's name is a visually-hidden sentence (#3501), and the printed rows are aria-hidden so it is the whole name.
  // No aria-label: axe's label-content-name-mismatch rule has nothing to compare, and the name is one exact string in
  // jsdom and in every browser.
  // Focus lights the paths of both its Teams (#3420); the link still goes to the same place.
  // The state caption (#3505) sits above the box, inside the link so it is part of the click target; the name says it too.
  // Its top and left are measured from the link's padding edge, 2px inside the border: top -24px ends the 16px line 6px
  // above the outer top border, and left -2px lines it up with the outer left edge.
  return (
    <Box
      component={Link}
      to={`/league/${ctx.leagueId}/matchups/${game.matchupId}`}
      data-testid={`bracket-game-${game.matchupId}`}
      data-on-path={path.box ? 'true' : undefined}
      onFocus={(event) => {
        if (ctx.highlight && isKeyboardFocus(event.currentTarget)) ctx.setFocused([game.homeTeamId, game.awayTeamId]);
      }}
      onBlur={() => ctx.setFocused(null)}
      sx={{
        ...place,
        position: place.position ?? 'relative',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        minHeight: '44px',
        border: `2px solid ${path.box ? PATH_COLOR : 'var(--ps-line)'}`,
        color: 'var(--ps-ink)',
        textDecoration: 'none',
      }}
    >
      <Box component="span" data-testid={`bracket-name-${game.matchupId}`} sx={visuallyHidden}>{gameName(game, home, away, ctx)}</Box>
      {caption && (
        <Box
          aria-hidden="true"
          data-testid={`bracket-state-${game.matchupId}`}
          sx={{
            position: 'absolute',
            top: '-24px',
            left: '-2px',
            height: '16px',
            lineHeight: '16px',
            fontSize: '13px',
            fontWeight: 700,
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            color: game.state === 'live' ? 'var(--ps-accent)' : 'var(--ps-dim)',
          }}
        >
          {caption}
        </Box>
      )}
      <TeamRow side={home} sideKey="home" score={game.homeScore} game={game} ctx={ctx} />
      <TeamRow side={away} sideKey="away" score={game.awayScore} game={game} ctx={ctx} divided />
      {children}
    </Box>
  );
}

function ByeBox({
  teamId, ctx, place, path, children,
}) {
  const side = sideOf(teamId, ctx);
  return (
    <Box
      data-testid={`bracket-bye-${teamId}`}
      data-on-path={path.box ? 'true' : undefined}
      {...hoverRow(ctx, teamId)}
      sx={{
        ...place,
        position: place.position ?? 'relative',
        boxSizing: 'border-box',
        minHeight: '44px',
        border: `2px solid ${path.box ? PATH_COLOR : 'var(--ps-line)'}`,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Row
        side={side}
        viewer={teamId === ctx.viewerTeamId}
        trailing={(
          <>
            {teamId === ctx.viewerTeamId && <YouTag />}
            <span>Bye</span>
          </>
        )}
      />
      {children}
    </Box>
  );
}

function TeamRow({
  side, sideKey, score, game, ctx, divided = false,
}) {
  const viewer = side.teamId === ctx.viewerTeamId;
  const advanced = game.advancedTeamId === side.teamId;
  const eliminated = game.final && !advanced;
  // The tag's default ink (ps-ink) reads about 2:1 on the viewer's Play-blue row in the light theme, so the tag takes
  // the row's own ink.
  const tag = tagOf(game, side, ctx);
  const mark = tag ? <Tag color={viewer ? 'var(--ps-play-ink)' : undefined}>{tag}</Tag> : null;
  // A live score the feed moved plays the Score flash (#3420): the count keys the block, so it remounts and replays.
  const flash = ctx.flashes?.get(`${game.matchupId}:${sideKey}`) ?? 0;
  // The box of an advancing Team plays the Score flash when its game turns final on a re-read, and the champion's box
  // flashes on the CHAMPION moment (spec #3417, ticket 4/4). The flash ends on its own animationend.
  const boxKey = `${game.matchupId}:${side.teamId}`;
  const flashing = ctx.flashing.has(boxKey);
  // A game not yet kicked off hides its score rather than leaving it out, so the row keeps its layout (#3505). A held
  // score (#3509) is hidden the same way.
  const hidden = game.state === 'scheduled' || game.held;
  return (
    <Box
      aria-hidden="true"
      data-testid={`bracket-team-${game.matchupId}-${side.teamId}`}
      data-viewer={viewer ? 'true' : undefined}
      data-eliminated={eliminated ? 'true' : undefined}
      className={flashing ? 'scored' : undefined}
      onAnimationEnd={(event) => { if (event.target === event.currentTarget) ctx.endFlash(boxKey); }}
      {...hoverRow(ctx, side.teamId)}
    >
      <Row
        side={side}
        viewer={viewer}
        dim={eliminated}
        divided={divided}
        flashing={flashing}
        trailing={(
          <>
            {viewer && <YouTag />}
            {mark}
            <span
              key={flash}
              className={flash > 0 ? 'scored' : undefined}
              style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, visibility: hidden ? 'hidden' : undefined }}
            >
              {score}
            </span>
          </>
        )}
      />
    </Box>
  );
}

// The viewer's row is a Play-blue fill with ink text, a pixel arrow and a You tag, as the standings' viewer row is:
// Play blue as text on the panel is 1.9:1 in the dark theme. A row is 48px and two lines: the name on the first,
// ellipsed to one line so a long name cannot grow the box, and the marks and score on the second, right-aligned. Both
// lines are one line high (line-height 1.2), so the two rows of a game fill its box at any width.
function Row({
  side, viewer, dim = false, trailing, divided = false, flashing = false,
}) {
  // An eliminated viewer's row prints Dim like any eliminated Team's; its arrow and You tag still mark it (#3464).
  const lit = viewer && !dim;
  // A lit row's fill is opaque, so the Score flash's wash on it is painted under its text by the row (#3470).
  return (
    <Box
      className={lit && flashing ? 'bracket-flash' : undefined}
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        gridTemplateRows: 'auto auto',
        alignContent: 'center',
        alignItems: 'center',
        columnGap: '8px',
        lineHeight: 1.2,
        boxSizing: 'border-box',
        minHeight: '48px',
        px: '10px',
        borderTop: divided ? '1px solid var(--ps-rule)' : undefined,
        backgroundColor: lit ? 'var(--ps-play)' : 'transparent',
        color: lit ? 'var(--ps-play-ink)' : dim ? 'var(--ps-dim)' : 'var(--ps-ink)',
      }}
    >
      <span style={{ gridColumn: 1, gridRow: 1, fontSize: '14px', color: lit ? 'var(--ps-play-ink)' : 'var(--ps-dim)', fontVariantNumeric: 'tabular-nums' }}>
        {side.seed ?? ''}
      </span>
      <span style={{ gridColumn: 2, gridRow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '15px' }}>
        {viewer && <PixelArrow size={10} />}
        <span title={teamNameLabel(side.name)} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {teamNameLabel(side.name)}
        </span>
      </span>
      <span style={{ gridColumn: 2, gridRow: 2, justifySelf: 'end', display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '15px' }}>
        {trailing}
      </span>
    </Box>
  );
}

// A Team's seed and name from the bracket's seed list. A League with no seed rows (a legacy Consolation
// bracket) has no name to show, so the side falls back to the app's own label for an unnamed Team.
function sideOf(teamId, ctx) {
  const seeded = ctx.seedOf.get(teamId);
  return { teamId, seed: seeded?.seed ?? null, name: seeded?.teamName ?? null };
}

// The tag a side's row prints, and the game link's name says: Advanced for the Team that advanced, Champion for it when
// the season is complete and it is the champion, and nothing for the other side.
function tagOf(game, side, ctx) {
  if (game.advancedTeamId !== side.teamId) return null;
  return ctx.complete && ctx.championTeamId === side.teamId ? 'Champion' : 'Advanced';
}

// The words of a game's state (#3505): its caption prints them and its link's name ends with them. A scheduled game's
// words are its Kickoff, or Scheduled when its Matchup has none.
const STATE_WORDS = { final: 'Final', live: 'Live', played: 'Awaiting final' };
function captionText(game) {
  if (game.state === 'scheduled') return formatKickoff(game.kickoffAt) ?? 'Scheduled';
  return STATE_WORDS[game.state] ?? null;
}

// The game link's name (#3501): one sentence, in the order the box prints its words. Each side reads as its seed, Team,
// the viewer's You, its tag and its score; a game with a state ends with its words (#3505). A scheduled game has no
// points to say, and ends with its Kickoff.
function gameName(game, home, away, ctx) {
  const scheduled = game.state === 'scheduled';
  const side = (s, score) => {
    const name = teamNameLabel(s.name);
    const words = [s.seed == null ? name : `Seed ${s.seed} ${name}`];
    if (s.teamId === ctx.viewerTeamId) words.push('You');
    const tag = tagOf(game, s, ctx);
    if (tag) words.push(tag);
    if (!scheduled && !game.held) words.push(`${score} points`);
    return words.join(', ');
  };
  const names = `${side(home, game.homeScore)}, versus ${side(away, game.awayScore)}`;
  const kickoff = scheduled ? formatKickoff(game.kickoffAt) : null;
  const ending = kickoff ? `Kickoff ${kickoff}` : captionText(game);
  return ending ? `${names}, ${ending}` : names;
}
