import { headshotSrc } from '../../../shared/lib/headshot';
import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import {
  Box, ButtonBase, Card, CardContent, Chip, Stack, Typography, Avatar, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Breadcrumbs, Link, Tooltip,
  ToggleButton, ToggleButtonGroup,
} from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import Grid from '@mui/material/Unstable_Grid2';
import PublicLayout from '../PublicLayout';
import PublicSeo from '../PublicSeo';
import { usePublicResource } from '../kit/usePublicResource';
import { LoadingRows, EmptyState, ErrorState } from '../kit/DataState';
import { positionColorVar } from '../kit/positionColor';
import { sortGamesByWeek } from '../kit/gameLog';
import { SCORING_FORMATS, DEFAULT_FORMAT, formatLabel, pointsFor, hasFormatVariants } from '../kit/scoringFormat';
import publicApiClient from '../../../api/publicApiClient';
import apiClient from '../../../api/apiClient';
import { STAT_DEFINITIONS } from '../../../shared/ui/AbbreviationTooltip';
import { hasSessionHint } from '../../../lib/sessionHint';
import { MIN_TOUCH_TARGET_SX } from '../../../shared/lib/a11y';
import { toDecisionCardEntry } from '../../../entities/player';
import PlayerDecisionCard, { fromCard } from '../../../widgets/player-decision-card';

// `testId` is an optional test-only seam: a stat card is a layout container
// with no role, so the value and its label share no queryable ancestor.
function StatCard({ label, value, tooltip, testId }) {
  return (
    <Card variant="outlined" sx={{ height: '100%' }} data-testid={testId}>
      <CardContent sx={{ textAlign: 'center', py: 2 }}>
        <Typography variant="stat" component="div" sx={{ fontSize: '1.6rem', fontWeight: 800 }}>
          {value ?? '-'}
        </Typography>
        <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="center">
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>{label}</Typography>
          {tooltip && (
            <Tooltip title={tooltip}>
              <InfoOutlinedIcon tabIndex={0} aria-label={`${label} definition`} sx={{ fontSize: 15, color: 'text.secondary' }} />
            </Tooltip>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

function GameLogSparkline({ games, format }) {
  // Callers pass games already ordered oldest-to-newest, so plot left-to-right as-is.
  const values = games.map((game) => Number(pointsFor(game.points, format, game.fantasyPoints)) || 0);
  const max = Math.max(...values, 1);
  const width = 320;
  const height = 88;
  const padding = 10;
  const step = values.length > 1 ? (width - padding * 2) / (values.length - 1) : 0;
  const points = values.map((value, index) => {
    const x = padding + index * step;
    const y = height - padding - (value / max) * (height - padding * 2);
    return `${x},${y}`;
  }).join(' ');

  return (
    <Card variant="outlined" sx={{ mb: 2 }}>
      <CardContent sx={{ pb: 1.5 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
          <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700 }}>Points by week</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Oldest to newest</Typography>
        </Stack>
        <Box
          component="svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Fantasy points over ${values.length} recent games`}
          sx={{ display: 'block', width: '100%', height: 96, color: 'var(--accent)', overflow: 'visible' }}
        >
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="var(--border-subtle)" />
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {points.split(' ').map((point, index) => {
            const [cx, cy] = point.split(',');
            return <circle key={point} cx={cx} cy={cy} r="4" fill="var(--surface)" stroke="currentColor" strokeWidth="2"><title>{`Game ${index + 1}: ${values[index]} points`}</title></circle>;
          })}
        </Box>
      </CardContent>
    </Card>
  );
}

function PeerLinks({ player, navigation }) {
  const { loading, error, data, retry } = usePublicResource(
    () => publicApiClient.get('/api/public/rankings', { params: { position: player.position, limit: 20 } }).then((response) => response.data),
    [player.position]
  );
  const peers = (data?.rankings || []).filter((row) => row.playerId !== player.playerId).slice(0, 5);

  return (
    <Box component="section" sx={{ mt: 5 }}>
      <Typography variant="h5" component="h2" sx={{ fontWeight: 700, mb: 1.5 }}>Other {player.position}s</Typography>
      {loading && <LoadingRows rows={1} height={42} />}
      {!loading && error && <ErrorState message="We couldn't load related players." onRetry={retry} />}
      {!loading && !error && peers.length === 0 && <EmptyState message="No related players available yet." />}
      {!loading && !error && peers.length > 0 && (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {peers.map((peer) => (
            <Chip
              key={peer.playerId}
              component={RouterLink}
              to={`/players/${peer.playerId}${navigation?.search || ''}`}
              state={navigation?.state}
              clickable
              avatar={<Avatar src={headshotSrc(peer.photoUrl, 24) || undefined} alt="" imgProps={{ loading: 'lazy' }} />}
              label={`${peer.name} · ${peer.projectedPoints ?? '-'} proj`}
              variant="outlined"
            />
          ))}
        </Stack>
      )}
    </Box>
  );
}

// Glossary copy (CONTEXT.md: Availability, In your leagues) - never the word
// "owner". Chosen by `availability.state`, one of the four Availability
// states the Decision card itself already speaks.
function inYourLeaguesCopy({ leagueName, availability }) {
  switch (availability?.state) {
    case 'my_team':
      return `On your team in ${leagueName}`;
    case 'rostered':
      return `Rostered by ${availability.teamName} in ${leagueName}`;
    case 'free_agent':
      return `Free agent in ${leagueName}`;
    case 'waivers':
      return `On waivers in ${leagueName}`;
    default:
      return null;
  }
}

/**
 * In your leagues (#1359, parent #1354; CONTEXT.md's "In your leagues"): a
 * signed-in viewer's own leagues for this player, one line per league naming
 * their Availability there. Mounted ONLY while `hasSessionHint()` is true
 * (see `PlayerProfilePage` below) so an anonymous render never even
 * constructs this component, let alone calls the authenticated endpoint.
 *
 * Ruling on #1359 (the body's original "read `store.user`" premise doesn't
 * hold: `PublicApp` mounts as its own document with no `FETCH_USER` and no
 * persisted token, so `store.user` is never populated there): the hint from
 * `src/lib/sessionHint` is the public tree's own signed-in signal, same as
 * `PublicHeader`'s "My Dashboard" vs "Log In". This read is the one place
 * the hint gates more than copy - a stale hint just costs one `apiClient`
 * call whose 401 the interceptor already recovers from (or, on a failed
 * refresh, clears the hint and hides the block, same as any other error).
 *
 * Reads the AUTHENTICATED `apiClient` (never `publicApiClient`) against
 * `GET /api/players/:id/in-your-leagues` (#1357). A failed read hides the
 * whole block rather than surfacing an error - the profile must never fail
 * because this extra read did (issue body). A viewer with no eligible
 * leagues renders nothing at all, not an empty heading.
 *
 * Each line opens the SAME `PlayerDecisionCard` WaiverWire/PlayerManagement
 * open, with `entry` mapped from this page's own (camelCase) player payload
 * into `toDecisionCardEntry`'s snake_case input shape (lead correction 2 -
 * `toDecisionCardEntry` itself is untouched). `availability` is the line's
 * own payload as-is, passed through `fromCard({ availability })` (#1515,
 * T19 - the card no longer takes a loose `availability` prop); `roster` is
 * not passed at all (lead correction 3): both are safe, and the deliberate
 * consequence - a Free agent/Waivers card here shows no drop list, roster
 * count, FAAB field or priority - is the "the card does the rest; the
 * profile adds no action" boundary the issue body names, not a bug to fix
 * here. #1514: `context.kind` is `fromCard()`'s own `null` - this block has
 * no `roster` to give `freeAgent`/`waivers` their required array, so it
 * defers `kind` to the fetched card's own Availability (ADR 0040 ruling c)
 * exactly as TransactionLog does, rather than building one of the four
 * Availability-state contexts directly.
 *
 * Components stay on the theme's APP tokens throughout (Ruling): `LoadingRows`
 * (already used elsewhere on this page) for the loading line, and a plain
 * `ButtonBase` per row - never a `shared/ui` component scoped to the League
 * Dashboard island's retired token group (ADR 0020), the wrong palette for a page
 * that runs on the app theme.
 */
function InYourLeaguesBlock({ player }) {
  const { loading, error, data } = usePublicResource(
    () => apiClient.get(`/api/players/${player.playerId}/in-your-leagues`).then((r) => r.data),
    [player.playerId]
  );
  // `openLine` is kept through the close/exit transition (risk review finding
  // 4): nulling every card prop the instant Close is clicked flips the card
  // to its `context` default mid-exit, briefly swapping the action bar under
  // a focus-trapped user. `cardOpen` alone drives visibility; `openLine`
  // keeps naming the SAME league throughout the 120ms Drawer exit.
  const [openLine, setOpenLine] = useState(null);
  const [cardOpen, setCardOpen] = useState(false);

  const entry = toDecisionCardEntry({
    id: player.playerId,
    name: player.name,
    position: player.position,
    nfl_team: player.nflTeam,
    injury_status: player.injuryStatus,
    photo_url: player.photoUrl,
  });

  if (error) return null;
  // Risk review finding 3: a league whose Availability state this page
  // doesn't recognize has no glossary copy, and rendering it anyway would be
  // a 44px button with no accessible name. Drop it rather than guess at
  // copy - today's contract only emits the four known states, so this is a
  // defensive filter, not an expected case.
  const leagues = (data?.leagues || []).filter((line) => inYourLeaguesCopy(line) != null);
  if (!loading && leagues.length === 0) return null;

  return (
    <Box component="section" sx={{ mb: 3 }}>
      <Typography variant="h5" component="h2" sx={{ fontWeight: 700, mb: 1.5 }}>In your leagues</Typography>
      {loading ? (
        <LoadingRows rows={1} height={44} />
      ) : (
        <Stack spacing={1}>
          {leagues.map((line) => (
            <ButtonBase
              key={line.leagueId}
              data-testid="in-your-leagues-line"
              onClick={() => { setOpenLine(line); setCardOpen(true); }}
              sx={{
                ...MIN_TOUCH_TARGET_SX,
                width: '100%',
                justifyContent: 'flex-start',
                px: 2,
                py: 1,
                borderRadius: 1,
                border: '1px solid',
                borderColor: 'divider',
                typography: 'body2',
                fontWeight: 600,
                // The label is a real league/team name, unbounded and
                // caller-supplied - has to wrap rather than overflow the row
                // on a narrow viewport (risk review finding 2).
                whiteSpace: 'normal',
                textAlign: 'left',
                '&:hover': { backgroundColor: 'action.hover' },
              }}
            >
              {inYourLeaguesCopy(line)}
            </ButtonBase>
          ))}
        </Stack>
      )}
      {/* #1515 (T19): `availability` rides inside fromCard()'s own context
          object now - no loose prop beside it. */}
      <PlayerDecisionCard
        open={cardOpen}
        onClose={() => setCardOpen(false)}
        entry={entry}
        leagueId={openLine?.leagueId}
        context={fromCard({ availability: openLine?.availability })}
      />
    </Box>
  );
}

/** Season switcher: complete seasons are selectable; a pending upcoming season
 * is shown so users see it's coming, and selecting it reveals a not-started state. */
function SeasonToggle({ seasons, active, onChange }) {
  // Only complete seasons and the upcoming pending season are selectable; a
  // requested no-data season (status 'unavailable') is echoed in the contract
  // but never offered as a button.
  const selectable = (Array.isArray(seasons) ? seasons : []).filter(
    (s) => s.status === 'complete' || s.status === 'pending'
  );
  // A single valid season still needs to be shown when the active URL points
  // at an unavailable season, otherwise the empty state has no recovery path.
  const activeIsSelectable = selectable.some((s) => s.season === active);
  if (selectable.length === 0 || (selectable.length === 1 && activeIsSelectable)) return null;
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={active}
      onChange={(_e, value) => { if (value != null && value !== active) onChange(value); }}
      aria-label="Season"
    >
      {selectable.map((s) => (
        <ToggleButton key={s.season} value={s.season} sx={{ px: 1.5, textTransform: 'none' }}>
          {s.season}{s.status === 'pending' ? ' · soon' : ''}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** Scoring-format switcher (standard / half-PPR / full PPR). Pure client pick —
 * every points value already arrives in all three formats. */
function FormatToggle({ value, onChange }) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      onChange={(_e, next) => { if (next != null) onChange(next); }}
      aria-label="Scoring format"
    >
      {SCORING_FORMATS.map((f) => (
        <ToggleButton key={f.id} value={f.id} sx={{ px: 1.5, textTransform: 'none' }}>
          {f.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

export function ProfileBreadcrumb({
  label,
  to,
  currentLabel,
  state,
  replace = false,
}) {
  return (
    <Breadcrumbs aria-label="Breadcrumb" sx={{ mb: 2 }}>
      <Link
        component={RouterLink}
        to={to}
        state={state}
        replace={replace}
        underline="hover"
      >
        {label}
      </Link>
      {currentLabel && <Typography color="text.primary">{currentLabel}</Typography>}
    </Breadcrumbs>
  );
}

export function ProfileBody({
  player,
  onSeasonChange,
  initialFormat = DEFAULT_FORMAT,
  breadcrumbLabel = 'Rankings',
  breadcrumbTo = '/rankings',
  showBreadcrumb = true,
  relatedPlayerNavigation,
  // #1359: a node rendered under the hero and above the season controls.
  // Only the public `PlayerProfilePage` below passes this (its own signed-in
  // "In your leagues" block); `AuthenticatedPlayerProfilePage`'s call site
  // never does, so this defaulting to nothing leaves that page untouched.
  belowHero = null,
}) {
  const [format, setFormat] = useState(initialFormat);
  useEffect(() => {
    setFormat(initialFormat);
  }, [initialFormat, player.playerId]);
  const s = player.seasonSummary;
  const isEmptySeason = !s; // pending or not-available -> no summary to show
  // Status of the season currently being viewed (echoed even when not selectable).
  const activeSeasonEntry = (player.seasons || []).find((x) => x.season === player.season) || null;
  const seasonStatus = activeSeasonEntry ? activeSeasonEntry.status : (s ? 'complete' : 'pending');
  // Real per-format payload (not a scalar/mock), and a position whose formats
  // actually differ — a DEF/IDP toggle would offer three identical numbers.
  const multiFormat = !!(s && s.points) && hasFormatVariants(player.position);
  // Endpoint returns newest-first; render oldest-to-newest to match the label.
  const orderedGames = sortGamesByWeek(player.recentGames || []);
  const seasonPoints = pointsFor(s?.points, format, s?.fantasyPoints);
  const perGame = pointsFor(s?.pointsPerGame, format, s?.pointsPerGame);

  return (
    <>
      {showBreadcrumb && (
        <ProfileBreadcrumb
          label={breadcrumbLabel}
          to={breadcrumbTo}
          currentLabel={player.name}
        />
      )}
      {/* Hero band */}
      <Card variant="outlined" sx={{ mb: 3 }} data-testid="profile-hero">
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} alignItems={{ xs: 'flex-start', sm: 'center' }}>
            <Avatar src={headshotSrc(player.photoUrl, 96) || undefined} alt="" sx={{ width: 96, height: 96, bgcolor: 'var(--surface-sunken)', color: 'text.primary', fontSize: 32 }}>
              {String(player.name || '').slice(0, 1)}
            </Avatar>
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h3" component="h1" sx={{ fontWeight: 800 }}>{player.name}</Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" rowGap={1}>
                {player.position && <Chip label={player.position} size="small" sx={{ bgcolor: positionColorVar(player.position), color: 'var(--text-inverse)' }} />}
                {player.nflTeam && <Chip label={player.nflTeam} size="small" variant="outlined" />}
                {player.jerseyNumber && <Chip label={`#${player.jerseyNumber}`} size="small" variant="outlined" />}
                {player.injuryStatus && <Chip label={player.injuryStatus} size="small" color="error" />}
              </Stack>
              {player.injuryDetail && (
                <Typography variant="body2" sx={{ color: 'error.main', mt: 1 }}>{player.injuryDetail}</Typography>
              )}
            </Box>
            {s && (
              <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                <Typography variant="stat" component="div" sx={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--accent)', lineHeight: 1 }}>
                  {seasonPoints ?? '-'}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {s.season} fantasy points{multiFormat ? ` · ${formatLabel(format)}` : ''}
                </Typography>
              </Box>
            )}
          </Stack>
          {player.news && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2 }}>{player.news}</Typography>
          )}
        </CardContent>
      </Card>

      {belowHero}

      {/* Season + scoring-format controls */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        sx={{ mb: 2.5 }}
      >
        <SeasonToggle seasons={player.seasons} active={player.season} onChange={onSeasonChange} />
        {multiFormat && (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ ml: { sm: 'auto' } }}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>Scoring</Typography>
            <FormatToggle value={format} onChange={setFormat} />
          </Stack>
        )}
      </Stack>

      {isEmptySeason ? (
        seasonStatus === 'unavailable' ? (
          <EmptyState
            message={`No ${player.season} data for ${player.name}.`}
            hint="This player has no stats on file for that season. Try another season above."
          />
        ) : (
          <EmptyState
            message={`The ${player.season} season hasn’t started yet.`}
            hint="Rankings, stats, and game logs appear here once games are played."
          />
        )
      ) : (
        <>
          {/* Stat cards (fractional md — five across on desktop) */}
          <Grid container spacing={2} sx={{ mb: 3 }} data-testid="stat-grid">
            <Grid xs={6} md={2.4}><StatCard label="Games" value={s?.gamesPlayed} /></Grid>
            <Grid xs={6} md={2.4}><StatCard label="FPTS/G" value={perGame} tooltip={STAT_DEFINITIONS['FPTS/G']} /></Grid>
            <Grid xs={6} md={2.4}><StatCard label="Season points" value={seasonPoints} /></Grid>
            <Grid xs={6} md={2.4}>
              <StatCard
                label="Pos rank"
                testId="pos-rank-stat-card"
                value={player.posRank != null ? `#${player.posRank}` : null}
                tooltip={STAT_DEFINITIONS['Pos rank']}
              />
            </Grid>
            <Grid xs={6} md={2.4}><StatCard label="ADP" testId="adp-stat-card" value={player.adp} tooltip={STAT_DEFINITIONS.ADP} /></Grid>
          </Grid>

          {/* Full-season game log (the API's recentGames field is uncapped) */}
          <Typography variant="h5" component="h2" sx={{ fontWeight: 700, mb: 1.5 }}>Game log</Typography>
          {player.weeklyLogPartial && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
              Weekly breakdown is partial. The season total above reflects all {s.gamesPlayed} games.
            </Typography>
          )}
          {orderedGames.length ? (
            <>
              <GameLogSparkline games={orderedGames} format={format} />
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small" aria-label="Game log">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Wk</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Opp</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Stat line</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Pts</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {orderedGames.map((g, index) => (
                    <TableRow key={`${g.season}-${g.week}-${index}`} hover>
                      <TableCell>{g.week}</TableCell>
                      <TableCell>{g.opponent || '-'}</TableCell>
                      <TableCell sx={{ color: 'text.secondary' }}>{g.statLine || '-'}</TableCell>
                      <TableCell align="right"><Typography variant="stat" component="span">{pointsFor(g.points, format, g.fantasyPoints)}</Typography></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                </Table>
              </TableContainer>
            </>
          ) : (
            <EmptyState message="No game log yet." hint="Weekly stats appear once the player has played." />
          )}
        </>
      )}
      <PeerLinks
        player={player}
        navigation={relatedPlayerNavigation}
      />
    </>
  );
}

function PlayerProfilePage() {
  const { id } = useParams();
  // In your leagues (#1359) is signed-in only. Ruling on #1359: the public
  // tree has no redux user (`PublicApp` mounts as its own document, with no
  // `FETCH_USER` and no persisted access token), so `hasSessionHint()` -
  // `PublicHeader`'s own signed-in signal - is the gate, not `store.user`.
  const isSignedIn = hasSessionHint();
  // Season lives in the URL so a shared/crawled link like ?season=2024 is
  // honored (and the server echoes it back, not the default). Absent = default.
  const [searchParams, setSearchParams] = useSearchParams();
  const seasonParam = searchParams.get('season');
  const season = seasonParam != null && /^\d+$/.test(seasonParam) ? Number(seasonParam) : null;
  const setSeason = (next) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next == null) params.delete('season'); else params.set('season', String(next));
      return params;
    }, { replace: true });
  };
  const { loading, error, data, retry } = usePublicResource(
    () => publicApiClient
      .get(`/api/public/players/${id}`, { params: season == null ? {} : { season } })
      .then((r) => r.data),
    [id, season],
    { copy: ['player', String(id), season == null ? 'current' : String(season)] }
  );
  const seasonPoints = data?.seasonSummary?.fantasyPoints;
  const title = data
    ? `${data.name}: ${seasonPoints == null ? 'Fantasy Profile' : `${seasonPoints} Fantasy Points`}`
    : `NFL Player ${id} Fantasy Profile`;
  const description = data
    ? `${data.name} has ${seasonPoints == null ? 'a public fantasy profile' : `${seasonPoints} fantasy points${data.seasonSummary?.season ? ` in the ${data.seasonSummary.season} season` : ''}`}. View team, position, per-game production, and recent results.`
    : `Fantasy football profile, season production, and recent game results for NFL player ${id}.`;

  return (
    <PublicLayout ctaContext="player">
      <PublicSeo
        title={title}
        description={description}
        path={`/players/${encodeURIComponent(id)}`}
        type="profile"
        imageAlt={data ? `${data.name} fantasy football profile` : 'Endzone Empire player profile'}
      />
      {loading && !data && <LoadingRows rows={6} height={60} />}
      {!loading && error && <ErrorState message="We couldn't load this player." onRetry={retry} />}
      {!loading && !error && !data && <EmptyState message="Player not found." />}
      {!error && data && (
        <ProfileBody
          player={data}
          onSeasonChange={setSeason}
          belowHero={isSignedIn ? <InYourLeaguesBlock player={data} /> : null}
        />
      )}
    </PublicLayout>
  );
}

export default PlayerProfilePage;
