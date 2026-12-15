import React, { useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import {
  Frame, FrameHead, PixelArrow, PixelHeading, Skel, StatusChip, Tag, YouTag, psRootSx,
} from '../../shared/ui/playselect';
import { SegmentedControl } from '../../shared/ui';
import { useResource } from '../../hooks/useResource';
import { useLeague } from '../../hooks/useLeague';
import LeagueBreadcrumb from '../../components/LeagueBreadcrumb/LeagueBreadcrumb';
import { deriveLeaguePhase, LEAGUE_PHASE_META } from '../../shared/lib/leaguePhase';
import { teamNameLabel } from '../../shared/lib';

// The bracket is read once per mount and cached for a minute, like the league row it sits beside.
const TTL_MS = 60000;

const VIEW_PLAYOFFS = 'playoffs';
const VIEW_CONSOLATION = 'consolation';

/**
 * The Bracket screen, on `/league/:leagueId/bracket` (fantasy Leagues only). Read-only: it draws what
 * GET /api/league/:id/bracket (#3418) returns, once. The winner of a game is the Team the endpoint names
 * as advanced, never the higher score.
 */
export default function LeagueBracketPage() {
  const { leagueId } = useParams();
  const { league, viewerTeamId, loading: leagueLoading } = useLeague(leagueId);
  const { data: bracket, loading, error } = useResource(
    leagueId != null ? ['league-bracket', leagueId] : null,
    `/api/league/${leagueId}/bracket`,
    { ttl: TTL_MS },
  );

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

function BracketSection({ bracket, league, leagueId, viewerTeamId }) {
  const [view, setView] = useState(VIEW_PLAYOFFS);

  if (!bracket.created) {
    return (
      <Frame
        head={<FrameHead><PixelHeading level={2}>Playoff bracket</PixelHeading></FrameHead>}
      >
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
    seedCount: seeds.length,
    count,
    complete: league?.season_status === 'complete',
    championTeamId,
  };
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
              next={rounds.find((r) => r.round === round.round + 1) ?? null}
              ctx={ctx}
              connectors={!phone}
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

function RoundColumn({ round, next, ctx, connectors }) {
  const name = roundName(round.round, ctx.count);
  const nextTeams = new Set((next?.games ?? []).flatMap((g) => [g.homeTeamId, g.awayTeamId]));
  // A round not yet played shows as many empty slots as its bracket size implies; at least one.
  const slots = round.games.length === 0 ? Math.max(1, Math.ceil(ctx.seedCount / 2 ** round.round)) : 0;

  return (
    <Box component="section" data-testid={`bracket-round-${round.round}`} sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <Box>
        <Box component="h3" sx={{ m: 0, fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ps-dim)' }}>
          {name}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: '14px', color: 'var(--ps-dim)' }}>{`Week ${round.week}`}</Box>
      </Box>
      {round.games.map((game) => (
        <GameBox
          key={game.matchupId}
          game={game}
          ctx={ctx}
          connects={connectors && (nextTeams.has(game.homeTeamId) || nextTeams.has(game.awayTeamId))}
        />
      ))}
      {round.byeTeamIds.map((teamId) => (
        <ByeBox
          key={teamId}
          teamId={teamId}
          ctx={ctx}
          connects={connectors && nextTeams.has(teamId)}
        />
      ))}
      {Array.from({ length: slots }).map((_, i) => (
        <Box
          key={i}
          sx={{ minHeight: '44px', display: 'flex', alignItems: 'center', px: '10px', border: '2px dashed var(--ps-rule)', color: 'var(--ps-dim)', fontSize: '15px' }}
        >
          {`Set after Week ${round.week - 1}`}
        </Box>
      ))}
    </Box>
  );
}

function GameBox({ game, ctx, connects }) {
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
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        minHeight: '44px',
        border: '2px solid var(--ps-rule)',
        color: 'var(--ps-ink)',
        textDecoration: 'none',
      }}
    >
      <TeamRow matchupId={game.matchupId} side={home} score={game.homeScore} game={game} ctx={ctx} />
      <TeamRow matchupId={game.matchupId} side={away} score={game.awayScore} game={game} ctx={ctx} />
      {connects && <Connector />}
    </Box>
  );
}

function ByeBox({ teamId, ctx, connects }) {
  const side = sideOf(teamId, ctx);
  return (
    <Box
      data-testid={`bracket-bye-${teamId}`}
      sx={{ position: 'relative', minHeight: '44px', border: '2px solid var(--ps-rule)', display: 'flex', flexDirection: 'column' }}
    >
      <Row side={side} viewer={teamId === ctx.viewerTeamId} trailing={<span>Bye</span>} />
      {connects && <Connector />}
    </Box>
  );
}

function TeamRow({ matchupId, side, score, game, ctx }) {
  const advanced = game.advancedTeamId === side.teamId;
  const eliminated = game.final && !advanced;
  const champion = advanced && ctx.complete && ctx.championTeamId === side.teamId;
  const mark = advanced ? <Tag>{champion ? 'Champion' : 'Advanced'}</Tag> : null;
  return (
    <Box
      data-testid={`bracket-team-${matchupId}-${side.teamId}`}
      data-viewer={side.teamId === ctx.viewerTeamId ? 'true' : undefined}
      data-eliminated={eliminated ? 'true' : undefined}
    >
      <Row
        side={side}
        viewer={side.teamId === ctx.viewerTeamId}
        dim={eliminated}
        trailing={(
          <>
            {mark}
            <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{score}</span>
          </>
        )}
      />
    </Box>
  );
}

// The viewer's row is a Play-blue fill with ink text and a You tag, as the standings' viewer row is: Play blue
// as text on the panel is 1.9:1 in the dark theme.
function Row({
  side, viewer, dim = false, trailing,
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr) auto',
        alignItems: 'center',
        gap: '10px',
        minHeight: '44px',
        px: '10px',
        py: '4px',
        backgroundColor: viewer ? 'var(--ps-play)' : 'transparent',
        color: viewer ? 'var(--ps-play-ink)' : dim ? 'var(--ps-dim)' : 'var(--ps-ink)',
      }}
    >
      <span style={{ fontSize: '14px', color: viewer ? 'var(--ps-play-ink)' : 'var(--ps-dim)', fontVariantNumeric: 'tabular-nums' }}>
        {side.seed ?? ''}
      </span>
      <span style={{ minWidth: 0, overflowWrap: 'anywhere', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '15px' }}>
        {viewer && <PixelArrow size={10} />}
        {teamNameLabel(side.name)}
        {viewer && <YouTag />}
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '15px' }}>{trailing}</span>
    </Box>
  );
}

function Connector() {
  return (
    <Box
      aria-hidden="true"
      sx={{ position: 'absolute', left: '100%', top: '50%', width: '24px', height: '2px', backgroundColor: 'var(--ps-rule)' }}
    />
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
