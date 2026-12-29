import React, { useId, useState } from 'react';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import {
  Dash, ErrorPanel, Frame, FrameHead, PixelArrow, PixelHeading, PsLink, PsLinkButton, Skel, SR_ONLY_SX, TeamMark, YouTag,
} from '../../../shared/ui/playselect';
import {
  bestWeeksOf, cellSx, headSx, listOf, rankLabel, Tile, usePickemStandingsTable,
} from '../../../widgets/pickem-standings';
import { foldRows } from '../../../widgets/standings-table';
import { ordinal } from '../../../shared/lib';

// The page's own 12px arrows: the widget's TREND is a different 16px set, so this one stays here.
const TREND = {
  up: ['M5 1h2v2H5zM3 3h6v2H3zM1 5h10v2H1z', 'Trend: improved'],
  down: ['M1 3h10v2H1zM3 5h6v2H3zM5 7h2v2H5z', 'Trend: declined'],
  flat: ['M2 5h8v2H2z', 'Trend: unchanged'],
};

// Rank and Team stay pinned at every width. Below sm the table keeps four columns, so its cells get the phone's
// tighter padding and the numeric columns the phone's width; from sm up all seven columns take their desktop widths.
const RANK_W = { xs: 56, sm: 64 };
const PAD = { xs: '0 8px', sm: '0 12px' };
const NUM_W = { xs: 72, sm: 84 };

function Row({ row, currentWeek, phone }) {
  const me = row.isViewer;
  const base = {
    backgroundColor: me ? 'var(--ps-play)' : 'var(--ps-panel)',
    color: me ? 'var(--ps-play-ink)' : 'var(--ps-ink)',
    borderBottom: `2px solid ${me ? 'var(--ps-play-field)' : 'var(--ps-rule)'}`,
  };
  const thisWeek = currentWeek != null && row.weekly ? row.weekly[currentWeek] : undefined;
  const trend = row.trend ? TREND[row.trend] : null;
  return (
    <Box
      component="tr"
      data-testid={me ? 'pickem-standings-you-row' : `pickem-standings-row-${row.teamId ?? row.teamName}`}
      data-viewer-team={me || undefined}
      aria-current={me ? 'true' : undefined}
    >
      <Box
        component="td"
        sx={cellSx('left', {
          ...base, position: 'sticky', left: 0, zIndex: 1, width: RANK_W, minWidth: RANK_W, fontWeight: 600,
        }, PAD)}
      >
        <span data-testid="pickem-standings-rank">{rankLabel(row)}</span>
      </Box>
      <Box component="th" scope="row" sx={cellSx('left', { ...base, position: 'sticky', left: RANK_W, zIndex: 1, fontWeight: 600 }, PAD)}>
        {/* Below sm the avatar and the You tag go so the name gets the column; the arrow, the Play fill and aria-current still mark the viewer. */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '6px', sm: '10px' }, minWidth: 0, overflow: 'hidden' }}>
          <Box component="span" aria-hidden="true" sx={{ width: '12px', flex: 'none', display: 'inline-flex' }}>{me && <PixelArrow />}</Box>
          {!phone && <TeamMark name={row.teamName} avatarUrl={row.avatarUrl} avatarStaticUrl={row.avatarStaticUrl} />}
          {/* The name ellipsizes in the Team column; the cell's accessible name is the whole name, and title shows it on hover. */}
          <Box component="span" title={row.teamName} sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.teamName}</Box>
          {!phone && me && <YouTag />}
        </Box>
      </Box>
      <Box component="td" sx={cellSx('right', base, PAD)}><b>{row.points}</b></Box>
      <Box component="td" sx={cellSx('right', base, PAD)}>{thisWeek == null ? <Dash /> : thisWeek}</Box>
      {!phone && (
        <>
          <Box component="td" sx={cellSx('right', base, PAD)}>{row.correct}</Box>
          <Box component="td" sx={cellSx('right', base, PAD)}>{row.incorrect}</Box>
          <Box component="td" sx={cellSx('right', base, PAD)}>
            {trend ? (
              <>
                <Box component="svg" width="12" height="12" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" sx={{ verticalAlign: 'middle' }}>
                  <path d={trend[0]} fill="currentColor" />
                </Box>
                <Box component="span" sx={SR_ONLY_SX}>{trend[1]}</Box>
              </>
            ) : <Dash />}
          </Box>
        </>
      )}
    </Box>
  );
}

/**
 * The pick'em-only league's body (ADR 0067 wave 1b): the pool standings as a primary frame. The
 * dashboard's own Play-select view over the pickem-standings widget's model (the Pick'em page keeps
 * the widget's look until its wave): a viewer strip (rank, behind the leader, accuracy, best week) and
 * the table - rank, team, points, this week, correct, missed and trend - where the viewer's row is Play
 * blue with an arrow (not a cursor). Accuracy, pending and the weekly heat strip are the Pick'em page's
 * (the owner's ruling, 2026-11-20, #2971).
 *
 * Below sm (#2930) the table keeps four columns (rank, team, points, this week), folds to the viewer's
 * row with two teams either side through the standings table's fold, and links to the Pick'em page for
 * the rest. From sm up the Team column takes what the seven columns leave, floored at 240px, and the
 * link to the Pick'em page sits under the table at every width.
 */
export default function PickemStandings({ leagueId, title = "Pick'em Standings", persist }) {
  const {
    status, rows, teamCount, viewer, behindLeader, currentWeek, refetch,
  } = usePickemStandingsTable(leagueId, { persist });
  const headingId = useId();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true });
  const [expanded, setExpanded] = useState(false);
  const noun = teamCount === 1 ? 'team' : 'teams';
  const viewerBests = viewer ? bestWeeksOf(viewer.heat) : [];
  // "This week" needs the desktop column; below sm the fallback is "Week".
  const weekHead = currentWeek != null ? `Wk ${currentWeek}` : (phone ? 'Week' : 'This week');

  const fold = phone ? foldRows(rows.length, rows.findIndex((row) => row.isViewer)) : null;
  const folded = fold && !expanded;
  const shown = folded ? rows.slice(fold.first, fold.last + 1) : rows;

  if (status === 'error') {
    return (
      <Box data-testid="pickem-standings">
        <ErrorPanel
          title={title}
          body="We could not load the standings right now."
          onRetry={refetch}
          retryAriaLabel="Try loading the standings again"
        />
      </Box>
    );
  }

  return (
    <Frame
      labelledBy={headingId}
      data-testid="pickem-standings"
      aria-busy={status === 'loading'}
      head={(
        <FrameHead>
          <PixelHeading id={headingId}>{title}</PixelHeading>
          {status === 'ready' && (
            <Box component="span" data-testid="pickem-standings-count" sx={{ marginLeft: 'auto', fontSize: '13px', color: 'var(--ps-dim)' }}>
              {`${teamCount} ${noun}`}
            </Box>
          )}
        </FrameHead>
      )}
    >
      {status === 'ready' && viewer && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '12px', padding: { xs: '12px 14px', md: '14px 20px' }, borderBottom: '2px solid var(--ps-rule)' }}>
          <Tile label="Your rank" testid="pickem-standings-your-rank">{viewer.tied ? `T-${viewer.rank}` : ordinal(viewer.rank) || viewer.rank}</Tile>
          <Tile label="Behind leader" testid="pickem-standings-behind-leader">
            {behindLeader == null ? '-' : behindLeader === 0 ? 'Leader' : `${Math.abs(behindLeader)} pts`}
          </Tile>
          <Tile label="Your accuracy" testid="pickem-standings-your-accuracy">
            {viewer.accuracy == null ? '-' : `${Math.round(viewer.accuracy * 100)}%`}
          </Tile>
          <Tile label={`Best week${viewerBests.length > 1 ? 's' : ''}`} testid="pickem-standings-best-week">
            {viewerBests.length ? `Wk ${listOf(viewerBests)}` : '-'}
          </Tile>
        </Box>
      )}
      <Box
        role="region"
        aria-label={`${title}, ${teamCount} ${noun}`}
        tabIndex={0}
        data-testid="pickem-standings-scroll"
        sx={{ overflowX: 'auto' }}
      >
        {/* From sm the seven fixed columns take 472px; the 712px floor keeps a 240px Team column and scrolls below that. */}
        <Box component="table" sx={{ width: '100%', minWidth: { sm: 712 }, tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0 }}>
          <Box component="thead">
            <Box component="tr">
              <Box component="th" scope="col" sx={headSx('left', { position: 'sticky', left: 0, zIndex: 1, width: RANK_W, minWidth: RANK_W }, PAD)}>Rank</Box>
              <Box component="th" scope="col" sx={headSx('left', { position: 'sticky', left: RANK_W, zIndex: 1 }, PAD)}>Team</Box>
              <Box component="th" scope="col" sx={headSx('right', { width: NUM_W }, PAD)}>Points</Box>
              <Box component="th" scope="col" sx={headSx('right', { width: NUM_W }, PAD)}>{weekHead}</Box>
              {!phone && (
                <>
                  <Box component="th" scope="col" sx={headSx('right', { width: NUM_W }, PAD)}>Correct</Box>
                  <Box component="th" scope="col" sx={headSx('right', { width: NUM_W }, PAD)}>Missed</Box>
                  <Box component="th" scope="col" sx={headSx('right', { width: 72 }, PAD)}>Trend</Box>
                </>
              )}
            </Box>
          </Box>
          <Box component="tbody">
            {status === 'loading'
              ? Array.from({ length: Math.max(teamCount, 1) }, (_, i) => (
                <Box component="tr" key={`skeleton-${i}`} data-testid="pickem-standings-skeleton-row">
                  <Box component="td" colSpan={phone ? 4 : 7} sx={cellSx('left', { borderBottom: '2px solid var(--ps-rule)' }, PAD)}><Skel width="100%" height={16} /></Box>
                </Box>
              ))
              : shown.map((row) => <Row key={row.teamId ?? row.teamName} row={row} currentWeek={currentWeek} phone={phone} />)}
          </Box>
        </Box>
      </Box>
      {status === 'ready' && fold && (
        <Box sx={{ padding: '0 4px', borderTop: '2px solid var(--ps-rule)' }}>
          <PsLinkButton
            aria-expanded={expanded}
            data-testid="pickem-standings-full"
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? 'Fewer teams' : 'Full standings'}
          </PsLinkButton>
        </Box>
      )}
      {status === 'ready' && (
        <Box sx={{ padding: '0 4px', borderTop: '2px solid var(--ps-rule)' }}>
          <PsLink to={`/league/${leagueId}/pickem`}>{phone ? 'Accuracy, weekly points and trend' : 'Accuracy and weekly points'}</PsLink>
        </Box>
      )}
    </Frame>
  );
}
