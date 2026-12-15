import React, { useEffect, useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import {
  Frame, FrameHead, PixelArrow, PixelHeading, Skel, StatusChip, Tag, YouTag, psRootSx,
} from '../../shared/ui/playselect';
import { SegmentedControl } from '../../shared/ui';
import { teamNameLabel, deriveLeaguePhase, LEAGUE_PHASE_META } from '../../shared/lib';
import apiClient from '../../api/apiClient';
import { readHttpFailure } from '../../lib/httpFailure';
import { useLeague } from '../../hooks/useLeague';
import LeagueBreadcrumb from '../../components/LeagueBreadcrumb/LeagueBreadcrumb';
import { layoutBracket, ROW_PX } from './bracketLayout';

/*
 * BELOW-ISLAND EDGES, each named with its reason:
 *   - components/LeagueBreadcrumb: the back link every league subpage shows.
 *   - hooks/useLeague: the league row (name, phase, the current week) and the viewer's own Team.
 *   - api/apiClient: the one bracket read. It is a plain request, not a cached resource: ADR 0059 keeps this
 *     endpoint off the cached-read list, and only this page reads it.
 */

const VIEW_PLAYOFFS = 'playoffs';
const VIEW_CONSOLATION = 'consolation';

// Half the gap between two round columns: each connector stub spans it.
const CONNECTOR_PX = 12;
const CONNECTOR_COLOR = 'var(--ps-rule)';

/**
 * The Bracket screen, on `/league/:leagueId/bracket` (fantasy Leagues only). Read-only: it draws what
 * GET /api/league/:id/bracket (#3418) returns, once. The winner of a game is the Team the endpoint names
 * as advanced, never the higher score.
 */
export default function LeagueBracketPage() {
  const { leagueId } = useParams();
  const { league, viewerTeamId, loading: leagueLoading } = useLeague(leagueId);
  const { bracket, loading, error } = useLeagueBracket(leagueId);

  if (loading || leagueLoading) {
    return (
      <PageShell>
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
    <PageShell>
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
        <BracketSection bracket={bracket} league={league} leagueId={leagueId} viewerTeamId={viewerTeamId} />
      )}
    </PageShell>
  );
}

// One plain read per mount. Nothing is cached, so a week advanced a moment ago shows on the next visit.
function useLeagueBracket(leagueId) {
  const [state, setState] = useState({ bracket: null, loading: true, error: null });
  useEffect(() => {
    let current = true;
    setState({ bracket: null, loading: true, error: null });
    apiClient.get(`/api/league/${leagueId}/bracket`)
      .then((res) => { if (current) setState({ bracket: res.data, loading: false, error: null }); })
      .catch((err) => {
        if (current) {
          setState({ bracket: null, loading: false, error: readHttpFailure(err).message || err?.message || 'Request failed' });
        }
      });
    return () => { current = false; };
  }, [leagueId]);
  return state;
}

function BracketSection({ bracket, league, leagueId, viewerTeamId }) {
  const [view, setView] = useState(VIEW_PLAYOFFS);

  if (!bracket.created) {
    return (
      <Frame head={<FrameHead><PixelHeading level={2}>Playoff bracket</PixelHeading></FrameHead>}>
        <Box sx={{ p: { xs: '14px', md: '20px' }, fontSize: '16px', color: 'var(--ps-dim)' }}>
          {`The bracket is set when Week ${bracket.regularSeasonWeeks} is advanced.`}
        </Box>
      </Frame>
    );
  }

  const inConsolation = view === VIEW_CONSOLATION && bracket.consolation != null;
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
            onChange={setView}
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
      />
    </>
  );
}

function BracketFrame({ label, bracket, league, leagueId, viewerTeamId, championTeamId }) {
  const headingId = useId();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('md'), { noSsr: true });
  const { rounds, seeds } = bracket;
  const count = rounds.length;
  const seedOf = new Map(seeds.map((s) => [s.teamId, s]));
  const ctx = {
    leagueId,
    viewerTeamId,
    seedOf,
    count,
    complete: league?.season_status === 'complete',
    championTeamId,
  };
  const layout = layoutBracket(rounds);
  const [picked, setPicked] = useState(() => pickRound(rounds, league));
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

// The round the phone opens on: the one whose week is the League's current week, else the last round once
// the season is complete, else the first.
function pickRound(rounds, league) {
  const byWeek = rounds.find((r) => r.week === league?.current_week);
  if (byWeek) return byWeek.round;
  if (league?.season_status === 'complete') return rounds.at(-1)?.round;
  return rounds[0]?.round;
}

function roundName(round, count) {
  if (round === count) return 'Final';
  if (round === count - 1) return 'Semifinals';
  return `Round ${round}`;
}

// On a desktop the boxes are placed on the round's column by layoutBracket; on a phone they flow, one round at a
// time, with no connectors.
function RoundColumn({
  round, nodes, rows, ctx, desktop,
}) {
  const name = roundName(round.round, ctx.count);
  return (
    <Box component="section" data-testid={`bracket-round-${round.round}`} sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <Box sx={{ minHeight: '52px' }}>
        <Box component="h3" sx={{ m: 0, fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ps-dim)' }}>
          {name}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: '14px', color: 'var(--ps-dim)' }}>{`Week ${round.week}`}</Box>
      </Box>
      <Box sx={desktop ? { position: 'relative', height: `${rows * ROW_PX}px` } : { display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {nodes.map((node) => <PlacedNode key={node.key} node={node} ctx={ctx} desktop={desktop} />)}
      </Box>
    </Box>
  );
}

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
  if (node.kind === 'bye') {
    return <ByeBox teamId={node.teamId} ctx={ctx} place={place}>{desktop && <Joins node={node} />}</ByeBox>;
  }
  return <GameBox game={node.game} ctx={ctx} place={place}>{desktop && <Joins node={node} />}</GameBox>;
}

// The lines of a box's join. They are positioned in the box's padding edge, which sits inside its 2px border, so each
// offset is measured from there. A line is a zero-size box with a border, not a background, so a forced-colours page
// keeps it.
const BORDER_PX = 2;
function Joins({ node }) {
  const outerTop = node.cy - node.height / 2;
  const middle = node.height / 2 - BORDER_PX - 1;
  const lineSx = { position: 'absolute', width: `${CONNECTOR_PX}px`, height: 0, borderTop: `2px solid ${CONNECTOR_COLOR}` };
  return (
    <>
      {node.parentLinked && (
        <Box aria-hidden="true" data-connector="out" sx={{ ...lineSx, left: `calc(100% + ${BORDER_PX}px)`, top: `${middle}px` }} />
      )}
      {node.joinFrom != null && (
        <>
          <Box
            aria-hidden="true"
            data-connector="in"
            sx={{
              position: 'absolute',
              left: `-${CONNECTOR_PX + BORDER_PX + 1}px`,
              top: `${node.joinFrom - outerTop - BORDER_PX}px`,
              width: 0,
              height: `${node.joinTo - node.joinFrom}px`,
              borderLeft: `2px solid ${CONNECTOR_COLOR}`,
            }}
          />
          <Box aria-hidden="true" data-connector="in" sx={{ ...lineSx, left: `-${CONNECTOR_PX + BORDER_PX}px`, top: `${middle}px` }} />
        </>
      )}
    </>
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
        border: '2px dashed var(--ps-rule)',
        color: 'var(--ps-dim)',
        fontSize: '15px',
      }}
    >
      {`Set after Week ${week - 1}`}
    </Box>
  );
}

function GameBox({ game, ctx, place, children }) {
  const home = sideOf(game.homeTeamId, ctx);
  const away = sideOf(game.awayTeamId, ctx);

  // The link's name is its printed text: the seeds, Teams, scores and the advance mark. A separate aria-label
  // would have to repeat those words, and axe's label-content-name-mismatch rule checks it against them.
  return (
    <Box
      component={Link}
      to={`/league/${ctx.leagueId}/matchups/${game.matchupId}`}
      data-testid={`bracket-game-${game.matchupId}`}
      sx={{
        ...place,
        position: place.position ?? 'relative',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        minHeight: '44px',
        border: '2px solid var(--ps-rule)',
        color: 'var(--ps-ink)',
        textDecoration: 'none',
      }}
    >
      <TeamRow matchupId={game.matchupId} side={home} score={game.homeScore} game={game} ctx={ctx} />
      <TeamRow matchupId={game.matchupId} side={away} score={game.awayScore} game={game} ctx={ctx} divided />
      {children}
    </Box>
  );
}

function ByeBox({
  teamId, ctx, place, children,
}) {
  const side = sideOf(teamId, ctx);
  return (
    <Box
      data-testid={`bracket-bye-${teamId}`}
      sx={{
        ...place,
        position: place.position ?? 'relative',
        boxSizing: 'border-box',
        minHeight: '44px',
        border: '2px solid var(--ps-rule)',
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
  matchupId, side, score, game, ctx, divided = false,
}) {
  const viewer = side.teamId === ctx.viewerTeamId;
  const advanced = game.advancedTeamId === side.teamId;
  const eliminated = game.final && !advanced;
  const champion = advanced && ctx.complete && ctx.championTeamId === side.teamId;
  // The tag's default ink (ps-ink) reads about 2:1 on the viewer's Play-blue row in the light theme, so the tag takes
  // the row's own ink.
  const mark = advanced ? <Tag color={viewer ? 'var(--ps-play-ink)' : undefined}>{champion ? 'Champion' : 'Advanced'}</Tag> : null;
  return (
    <Box
      data-testid={`bracket-team-${matchupId}-${side.teamId}`}
      data-viewer={viewer ? 'true' : undefined}
      data-eliminated={eliminated ? 'true' : undefined}
    >
      <Row
        side={side}
        viewer={viewer}
        dim={eliminated}
        divided={divided}
        trailing={(
          <>
            {viewer && <YouTag />}
            {mark}
            <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{score}</span>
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
  side, viewer, dim = false, trailing, divided = false,
}) {
  return (
    <Box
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
        backgroundColor: viewer ? 'var(--ps-play)' : 'transparent',
        color: viewer ? 'var(--ps-play-ink)' : dim ? 'var(--ps-dim)' : 'var(--ps-ink)',
      }}
    >
      <span style={{ gridColumn: 1, gridRow: 1, fontSize: '14px', color: viewer ? 'var(--ps-play-ink)' : 'var(--ps-dim)', fontVariantNumeric: 'tabular-nums' }}>
        {side.seed ?? ''}
      </span>
      <span style={{ gridColumn: 2, gridRow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '15px' }}>
        {viewer && <PixelArrow size={10} />}
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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

function PageShell({ children }) {
  return (
    <Box className="ps-root" sx={{ ...psRootSx, minHeight: '100%' }}>
      <Box
        data-testid="league-bracket"
        sx={{
          maxWidth: '1100px',
          marginX: 'auto',
          boxSizing: 'border-box',
          padding: { xs: '14px 16px 48px', sm: '24px 32px 64px' },
          display: 'flex',
          flexDirection: 'column',
          gap: { xs: '16px', sm: '24px' },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
