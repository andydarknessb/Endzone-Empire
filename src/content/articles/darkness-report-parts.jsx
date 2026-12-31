import React from 'react';
import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { visuallyHidden } from '@mui/utils';
import { Pill, Chip } from '../../components/public/kit/ArticleBits';
import { positionColorVar } from '../../components/public/kit/positionColor';

// Layout parts the weekly Darkness Reports share. Each takes its data as props, so a week keeps
// its hero, its copy and its rows. kitGuard.js reports a week 10+ article that declares one locally.

const TONE = {
  start: { label: 'Start', color: 'var(--success)' },
  flex: { label: 'Flex', color: 'var(--accent)' },
  sit: { label: 'Sit', color: 'var(--danger)' },
  watch: { label: 'Game-time decisions', color: 'var(--warning)' },
};
// Forced-colours mode repaints a plain background in the page colour, so a mark that counts is filled and its opposite is an open box.
const FORCED_FILL = { '@media (forced-colors: active)': { backgroundColor: 'CanvasText' } };
const FORCED_OPEN = { '@media (forced-colors: active)': { boxSizing: 'border-box', border: '2px solid CanvasText' } };

// Implied points for both sides as one split bar: the filled side is the favorite.
export function SplitBar({ away, home, awayPts, homePts }) {
  const awayPct = (awayPts / (awayPts + homePts)) * 100;
  return (
    <Box sx={{ mt: 1.75 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)', mb: 0.5, fontVariantNumeric: 'tabular-nums' }}>
        <span>{away} {awayPts}</span>
        <span>implied points</span>
        <span>{homePts} {home}</span>
      </Box>
      <Box aria-hidden="true" sx={{ display: 'flex', height: 10, borderRadius: 'var(--radius-pill, 999px)', overflow: 'hidden', bgcolor: 'var(--surface-sunken)' }}>
        <Box data-testid="split-side" data-fav={awayPts > homePts ? 'true' : undefined} sx={{ width: `${awayPct}%`, bgcolor: awayPts > homePts ? 'var(--accent)' : 'var(--border-strong)', ...(awayPts > homePts ? FORCED_FILL : FORCED_OPEN) }} />
        <Box sx={{ width: '3px', bgcolor: 'var(--surface-raised)' }} />
        <Box data-testid="split-side" data-fav={homePts > awayPts ? 'true' : undefined} sx={{ flex: 1, bgcolor: homePts > awayPts ? 'var(--accent)' : 'var(--border-strong)', ...(homePts > awayPts ? FORCED_FILL : FORCED_OPEN) }} />
      </Box>
    </Box>
  );
}

// 'smash' draws a badge; 'C4' links to the matching Darkness Ruling.
export function Flag({ flag }) {
  if (flag === 'smash') {
    return <Box component="span" sx={{ ml: 0.75, px: 0.75, borderRadius: '4px', bgcolor: 'var(--pos-k)', color: 'var(--text-inverse)', fontSize: '0.8125rem', fontWeight: 900, letterSpacing: '0.08em', verticalAlign: 'middle' }}>SMASH</Box>;
  }
  if (/^C\d+$/.test(flag || '')) {
    return (
      <Box component="a" href={`#ruling-${flag.toLowerCase()}`} sx={{ ml: 0.75, fontSize: '0.8125rem', fontWeight: 800, whiteSpace: 'nowrap' }}>
        Ruling {flag}
      </Box>
    );
  }
  return null;
}

// Items are [name, position, why, rank, flag].
export function CallList({ tone, items }) {
  if (!items || !items.length) return null;
  const { label, color } = TONE[tone];
  return (
    <Box sx={{ mt: 2.25 }}>
      <Box sx={{ fontSize: '0.8125rem', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color, mb: 0.75 }}>
        {label}
      </Box>
      <Box component="ul" sx={{ listStyle: 'none', p: '0 !important', m: '0 !important', display: 'grid', gap: 0.75 }}>
        {items.map(([name, pos, why, rank, flag]) => (
          <Box
            component="li"
            key={name}
            sx={{ m: '0 !important', pl: 1.25, py: 0.4, borderLeft: '3px solid', borderColor: color, fontSize: '0.95rem', lineHeight: 1.5, overflowWrap: 'anywhere' }}
          >
            <Pill color={positionColorVar(String(pos).split('/')[0])}>{pos}</Pill>
            <strong>{name}</strong>
            {rank ? <Box component="span" sx={{ ml: 0.75, fontSize: '0.8125rem', fontWeight: 800, color: 'var(--text-muted)' }}>{rank}</Box> : null}
            <Flag flag={flag} />
            {why ? <Box component="span" sx={{ color: 'var(--text-muted)' }}> &middot; {why}</Box> : null}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

export function GameCard({ g }) {
  return (
    <Box
      component="section"
      aria-labelledby={`game-${g.id}`}
      sx={{
        my: 3.5, p: { xs: 2, sm: 3 }, borderRadius: 'var(--radius-md, 10px)',
        bgcolor: 'var(--surface-raised)', border: '1px solid var(--border-subtle)', boxShadow: 'var(--shadow-2, none)',
        scrollMarginTop: 92,
      }}
      id={`g-${g.id}`}
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 2 }}>
        <Box component="h3" id={`game-${g.id}`} sx={{ m: '0 !important', fontSize: { xs: '1.3rem !important', sm: '1.5rem !important' } }}>
          {g.title}
        </Box>
        <Box sx={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)' }}>{g.when}</Box>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.25, alignItems: 'center' }}>
        <Chip soft tone="var(--accent)">{g.line}</Chip>
        <Chip>O/U {g.total}</Chip>
        {g.weather ? <Chip tone={g.rain ? 'var(--warning)' : 'var(--text-muted)'}>{g.weather}</Chip> : null}
      </Box>
      <SplitBar away={g.away} home={g.home} awayPts={g.awayPts} homePts={g.homePts} />
      <Box component="p" sx={{ mt: '16px !important', mb: '0 !important' }}>{g.read}</Box>
      <Box component="p" sx={{ mt: '8px !important', mb: '0 !important', fontSize: '0.8125rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Matchups (FPA rank, 1 = most allowed): {g.fpa}
      </Box>
      <CallList tone="start" items={g.start} />
      <CallList tone="flex" items={g.flex} />
      <CallList tone="watch" items={g.watch} />
      <CallList tone="sit" items={g.sit} />
      {g.also ? (
        <Box component="p" sx={{ mt: '14px !important', mb: '0 !important', fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          <strong>Also:</strong> {g.also}
        </Box>
      ) : null}
    </Box>
  );
}

// Every game on one board: kickoff, line, total, weather, and both implied totals as bars on a
// shared scale (filled accent is the favorite).
export function SlateBoard({ games }) {
  const max = 34;
  return (
    <Box sx={{ my: 3, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
      {games.map((g) => (
        <Box
          key={g.id}
          sx={{ p: 1.5, borderRadius: 'var(--radius-md, 10px)', bgcolor: 'var(--surface-raised)', border: '1px solid var(--border-subtle)', minWidth: 0 }}
        >
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 1 }}>
            <Box component="a" href={`#g-${g.id}`} sx={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary) !important', textDecoration: 'none !important' }}>
              {g.away} @ {g.home}
            </Box>
            <Box sx={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)' }}>{g.kick} ET</Box>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, my: 0.9 }}>
            <Chip soft tone="var(--accent)">{g.line}</Chip>
            <Chip>O/U {g.total}</Chip>
            {g.weather ? <Chip tone={g.rain ? 'var(--warning)' : 'var(--text-muted)'}>{g.weather}</Chip> : null}
          </Box>
          <Box
            role="img"
            aria-label={`Implied points: ${g.away} ${g.awayPts}, ${g.home} ${g.homePts}`}
            sx={{ display: 'grid', rowGap: 0.5 }}
          >
            {[[g.away, g.awayPts, g.awayPts > g.homePts], [g.home, g.homePts, g.homePts > g.awayPts]].map(([team, pts, fav]) => (
              <Box key={team} aria-hidden="true" sx={{ display: 'grid', gridTemplateColumns: '2.8em 1fr 3.4em', alignItems: 'center', gap: 1, fontSize: '0.82rem' }}>
                <Box component="span" sx={{ fontWeight: 800 }}>{team}</Box>
                <Box sx={{ height: 10, borderRadius: 'var(--radius-pill, 999px)', bgcolor: 'var(--surface-sunken)', overflow: 'hidden' }}>
                  <Box data-testid="slate-bar" data-fav={fav ? 'true' : undefined} sx={{ width: `${(pts / max) * 100}%`, height: '100%', bgcolor: fav ? 'var(--accent)' : 'var(--border-strong)', ...(fav ? FORCED_FILL : FORCED_OPEN) }} />
                </Box>
                <Box component="span" sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>{pts}</Box>
              </Box>
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

const MATCH_POS = ['QB', 'RB', 'WR', 'TE'];
// The tint is the Chip soft technique (a translucent wash of the token colour); no success or danger tint token exists.
const MATCH_TONE_SX = {
  soft: { bgcolor: 'color-mix(in srgb, var(--success) 14%, transparent)', fontWeight: 800 },
  tough: { bgcolor: 'color-mix(in srgb, var(--danger) 14%, transparent)', fontWeight: 800 },
};
const matchTone = (rank) => (rank <= 8 ? 'soft' : rank >= 25 ? 'tough' : undefined);

function MatchLegend() {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 1, fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)' }}>
      <Box component="span"><Box component="span" aria-hidden="true" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '3px', bgcolor: MATCH_TONE_SX.soft.bgcolor, mr: 0.75 }} />1 to 8: soft matchup</Box>
      <Box component="span"><Box component="span" aria-hidden="true" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '3px', bgcolor: MATCH_TONE_SX.tough.bgcolor, mr: 0.75 }} />25 to 32: tough matchup</Box>
    </Box>
  );
}

// Rows are [team, opponent, qb, rb, wr, te]: each number is the opposing defense's FPA rank (1 = most points allowed).
export function MatchupGrid({ rows }) {
  return (
    <Box sx={{ my: 3, width: '100%', maxWidth: 560 }}>
      <Box
        component="table"
        aria-label="Matchup map: opposing defense rank by position"
        // Prose (the article body) out-ranks these selectors, so the overrides below use !important.
        sx={{
          width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums',
          m: '0 !important', fontSize: '0.86rem !important',
          '& thead tr': { borderBottom: '1px solid var(--border-subtle)' },
          '& tbody tr + tr': { borderTop: '1px solid var(--border-subtle)' },
          '& tbody tr:hover': { backgroundColor: 'transparent !important' },
        }}
      >
        <Box component="thead">
          <Box component="tr">
            <Box component="th" scope="col" sx={{ px: '4px !important', py: '5px !important', borderBottom: '0 !important', color: 'var(--text-muted)' }}>Offense</Box>
            {MATCH_POS.map((pos) => (
              <Box component="th" scope="col" key={pos} sx={{ width: '3em', textAlign: 'center !important', px: '2px !important', py: '5px !important', borderBottom: '0 !important', color: 'var(--text-muted)' }}>{pos}</Box>
            ))}
          </Box>
        </Box>
        <Box component="tbody">
          {rows.map(([team, opp, ...ranks]) => (
            <Box component="tr" key={team}>
              <Box component="th" scope="row" sx={{ textAlign: 'left', py: '5px', px: '4px', fontWeight: 400 }}>
                <Box component="span" sx={{ fontWeight: 800 }}>{team}</Box>{' '}
                <Box component="span" sx={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{opp}</Box>
              </Box>
              {ranks.map((rank, i) => {
                const t = matchTone(rank);
                return (
                  <Box component="td" key={MATCH_POS[i]} data-tone={t} sx={{ textAlign: 'center', py: '5px !important', px: '2px !important', borderBottom: '0 !important', ...(t && MATCH_TONE_SX[t]) }}>
                    {rank}
                  </Box>
                );
              })}
            </Box>
          ))}
        </Box>
      </Box>
      <MatchLegend />
    </Box>
  );
}

// Rows are [name, pos, cells]; each cell is [opponent, rank] for one week: the rank is that defense's (or, for a D/ST row, that offense's) points allowed to the position, 1 = most.
export function PlayoffRunway({ label, weeks, rows }) {
  return (
    <Box sx={{ my: 3, width: '100%', maxWidth: 560 }}>
      <Box
        component="table"
        aria-label={label}
        // Prose (the article body) out-ranks these selectors, so the overrides below use !important.
        sx={{
          width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums',
          m: '0 !important', fontSize: '0.86rem !important',
          '& thead tr': { borderBottom: '1px solid var(--border-subtle)' },
          '& tbody tr + tr': { borderTop: '1px solid var(--border-subtle)' },
          '& tbody tr:hover': { backgroundColor: 'transparent !important' },
        }}
      >
        <Box component="thead">
          <Box component="tr">
            <Box component="th" scope="col" sx={{ px: '4px !important', py: '5px !important', borderBottom: '0 !important', color: 'var(--text-muted)' }}>Player</Box>
            {weeks.map((week) => (
              <Box component="th" scope="col" key={week} sx={{ width: '5.2em', textAlign: 'center !important', px: '2px !important', py: '5px !important', borderBottom: '0 !important', color: 'var(--text-muted)' }}>{week}</Box>
            ))}
          </Box>
        </Box>
        <Box component="tbody">
          {rows.map(([name, pos, cells]) => (
            <Box component="tr" key={`${name}-${pos}`}>
              {/* The pos must not wrap alone under the dot, so its space is non-breaking. */}
              <Box component="th" scope="row" sx={{ textAlign: 'left', py: '5px', px: '4px', fontWeight: 400, overflowWrap: 'anywhere' }}>
                <Box component="span" data-testid="runway-dot" aria-hidden="true" sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', bgcolor: positionColorVar(pos), mr: 0.75, ...FORCED_FILL }} />
                <Box component="span" sx={{ fontWeight: 800 }}>{name}</Box>{'\u00a0'}
                <Box component="span" sx={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{pos === 'DEF' ? 'D/ST' : pos}</Box>
              </Box>
              {cells.map(([opp, rank], i) => {
                const t = matchTone(rank);
                return (
                  <Box component="td" key={weeks[i]} data-tone={t} sx={{ textAlign: 'center', py: '5px !important', px: '2px !important', borderBottom: '0 !important', ...(t && MATCH_TONE_SX[t]) }}>
                    <Box component="span" sx={{ display: 'block', color: t ? 'inherit' : 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{opp}</Box>{' '}
                    <Box component="span" sx={{ display: 'block', fontWeight: t ? 800 : undefined }}>{rank}</Box>
                  </Box>
                );
              })}
            </Box>
          ))}
        </Box>
      </Box>
      <MatchLegend />
    </Box>
  );
}

// Jump links to every game card. Plain anchors: the cards sit on this page.
export function JumpGrid({ games }) {
  return (
    <Box component="nav" aria-label="Jump to a game" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 3 }}>
      {games.map((g) => (
        <Box
          key={g.id}
          component="a"
          href={`#g-${g.id}`}
          sx={{
            px: 1.25, py: 0.4, borderRadius: 'var(--radius-pill, 999px)', border: '1px solid var(--border-subtle)',
            bgcolor: 'var(--surface-raised)', color: 'var(--text-primary) !important', textDecoration: 'none !important',
            fontSize: '0.8125rem', fontWeight: 700, '&:hover': { borderColor: 'var(--accent)' },
          }}
        >
          {g.away} @ {g.home}
        </Box>
      ))}
    </Box>
  );
}

const INJ_TONE = {
  out: { label: 'OUT', color: 'var(--danger)' },
  default: { label: 'TREAT AS OUT', color: 'var(--danger)' },
  gtd: { label: 'GAME-TIME', color: 'var(--warning)' },
  likely: { label: 'LIKELY IN', color: 'var(--success)' },
  sit: { label: 'SIT EITHER WAY', color: 'var(--text-muted)' },
};

// Rows are [name, position, team, status, pivot, tone, ruling].
export function InjuryGroup({ title, when, rows }) {
  return (
    <Box sx={{ my: 3 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 1 }}>
        <Box component="h3" sx={{ m: '0 !important', fontSize: '1.15rem !important' }}>{title}</Box>
        {when ? <Chip tone="var(--accent)">{when}</Chip> : null}
      </Box>
      <Box sx={{ display: 'grid', gap: 1 }}>
        {rows.map(([name, pos, team, status, pivot, tone, ruling]) => {
          const t = INJ_TONE[tone];
          return (
            <Box
              key={name}
              sx={{
                p: 1.25, borderRadius: 'var(--radius-md, 10px)', bgcolor: 'var(--surface-raised)', border: '1px solid var(--border-subtle)',
                borderLeft: '4px solid', borderLeftColor: t.color, minWidth: 0, overflowWrap: 'anywhere',
              }}
            >
              <Box sx={{ lineHeight: 1.5 }}>
                <Pill color={t.color}>{t.label}</Pill>
                <strong>{name}</strong>
                <Box component="span" sx={{ ml: 0.75, fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{pos}, {team}</Box>
                <Flag flag={ruling} />
              </Box>
              <Box sx={{ fontSize: '0.88rem', color: 'var(--text-muted)', mt: 0.4, lineHeight: 1.5 }}>{status}</Box>
              <Box sx={{ fontSize: '0.92rem', mt: 0.4, lineHeight: 1.5 }}><strong>Pivot:</strong> {pivot}</Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

// One position board in bands that follow the written verdicts. Rows are [rank, name, team, note,
// band]; a player with no ruling is ranked without a call.
const BANDS = [
  { key: 'start', label: 'START', color: 'var(--success)' },
  { key: 'flex', label: 'FLEX', color: 'var(--accent)' },
  { key: 'sit', label: 'SIT', color: 'var(--danger)' },
  { key: 'rank', label: 'RANKED, NO CALL', color: 'var(--text-muted)' },
];
export function TierBoard({ pos, rows, next }) {
  return (
    <Box sx={{ my: 3 }}>
      {BANDS.map((b) => {
        const inBand = rows.filter((r) => r[4] === b.key);
        if (!inBand.length) return null;
        return (
          <Box key={b.key} sx={{ mb: 1.75, borderLeft: '4px solid', borderLeftColor: b.color, pl: 1.5 }}>
            <Box sx={{ fontSize: '0.8125rem', fontWeight: 900, letterSpacing: '0.12em', color: b.color, mb: 0.25 }}>
              {b.label} &middot; {pos} {inBand.map((r) => r[0]).join(', ')}
            </Box>
            {inBand.map(([rk, name, team, note]) => (
              <Box key={`${rk}-${name}`} sx={{ display: 'grid', gridTemplateColumns: '1.9em 1fr', columnGap: 1, alignItems: 'baseline', py: 0.5, borderBottom: '1px solid var(--border-subtle)', fontSize: '0.92rem', lineHeight: 1.4 }}>
                <Box component="span" sx={{ fontWeight: 900, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{rk}</Box>
                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <strong>{name}</strong> <Box component="span" sx={{ color: 'var(--text-muted)', fontSize: '0.8125rem', fontWeight: 700 }}>{team}</Box>
                  {note ? <Box sx={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>{note}</Box> : null}
                </Box>
              </Box>
            ))}
          </Box>
        );
      })}
      {next ? (
        <Box component="p" sx={{ mt: '8px !important', mb: '0 !important', fontSize: '0.9rem', lineHeight: 1.55 }}>
          <strong>Next and unranked:</strong> <Box component="span" sx={{ color: 'var(--text-muted)' }}>{next}</Box>
        </Box>
      ) : null}
    </Box>
  );
}

const VERDICT_COLOR = {
  START: 'var(--success)', FLEX: 'var(--accent)', SIT: 'var(--danger)', OUT: 'var(--danger)',
};
const verdictColor = (v) => VERDICT_COLOR[String(v).split(' ')[0]];

// Rulings are [id, lines]; lines are [name, position, team, verdict, reason].
export function RulingCard({ r: [id, lines] }) {
  return (
    <Box
      id={`ruling-${id.toLowerCase()}`}
      sx={{ my: 1.5, p: { xs: 1.5, sm: 2 }, borderRadius: 'var(--radius-md, 10px)', bgcolor: 'var(--surface-raised)', border: '1px solid var(--border-subtle)', scrollMarginTop: 92 }}
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: '3.2em 1fr', columnGap: 1, rowGap: 1.1 }}>
        <Box sx={{ fontWeight: 900, color: 'var(--accent)' }}>{id}</Box>
        <Box sx={{ display: 'grid', rowGap: 1.1, minWidth: 0 }}>
          {lines.map(([name, pos, team, verdict, reason]) => (
            <Box key={name} sx={{ pl: 1.25, borderLeft: '3px solid', borderColor: verdictColor(verdict), fontSize: '0.95rem', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
              <Pill color={positionColorVar(String(pos).split('/')[0])}>{pos}</Pill>
              <strong>{name}</strong>
              <Box component="span" sx={{ ml: 0.75, fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)' }}>{team}</Box>
              <Box component="span" sx={{ ml: 0.75, fontSize: '0.8125rem', fontWeight: 900, letterSpacing: '0.06em', color: verdictColor(verdict) }}>{verdict.toUpperCase()}</Box>
              <Box sx={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>{reason}</Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

// Plain labelled list: [lead, text] rows with a colored rail.
export function RailList({ items, color = 'var(--accent)' }) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: '0 !important', m: '16px 0 !important', display: 'grid', gap: 0.9 }}>
      {items.map(([lead, text, pos]) => (
        <Box
          component="li"
          key={lead}
          sx={{ m: '0 !important', pl: 1.25, py: 0.3, borderLeft: '3px solid', borderColor: color, fontSize: '0.95rem', lineHeight: 1.55, overflowWrap: 'anywhere' }}
        >
          {pos ? <Pill color={positionColorVar(String(pos).split('/')[0])}>{pos}</Pill> : null}
          <strong>{lead}</strong>
          <Box component="span" sx={{ color: 'var(--text-muted)' }}> &middot; {text}</Box>
        </Box>
      ))}
    </Box>
  );
}

// One inactive window: [who, what to do] rows with an open box to tick.
export function WindowChecklist({ title, time, rows }) {
  return (
    <Box sx={{ my: 3, p: { xs: 1.75, sm: 2.5 }, borderRadius: 'var(--radius-md, 10px)', bgcolor: 'var(--surface-raised)', border: '1px solid var(--border-subtle)' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 1 }}>
        <Box component="h3" sx={{ m: '0 !important', fontSize: '1.15rem !important' }}>{title}</Box>
        <Chip tone="var(--accent)">{time}</Chip>
      </Box>
      <Box component="ul" sx={{ listStyle: 'none', p: '0 !important', m: '0 !important', display: 'grid', gap: 0.9 }}>
        {rows.map(([who, what]) => (
          <Box component="li" key={who} sx={{ m: '0 !important', display: 'grid', gridTemplateColumns: '1.1rem 1fr', columnGap: 1.25, fontSize: '0.93rem', lineHeight: 1.5 }}>
            <Box aria-hidden="true" sx={{ width: '0.9rem', height: '0.9rem', mt: '0.3em', borderRadius: '3px', border: '2px solid var(--border-strong)' }} />
            <Box sx={{ overflowWrap: 'anywhere' }}><strong>{who}</strong> <Box component="span" sx={{ color: 'var(--text-muted)' }}>{what}</Box></Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

// A bid range drawn on a 0 to 20% track, so every card and the ladder read on the same scale.
const TRACK_MAX = 20;
export function BidTrack({ min, max, highlight }) {
  return (
    <Box data-testid="bid-track" aria-hidden="true" sx={{ position: 'relative', height: 10, borderRadius: 'var(--radius-pill, 999px)', bgcolor: 'var(--surface-sunken)', overflow: 'hidden', ...FORCED_OPEN }}>
      <Box
        data-testid="bid-range"
        sx={{
          position: 'absolute', top: 0, bottom: 0,
          left: `${(min / TRACK_MAX) * 100}%`,
          width: `${Math.max(((max - min) / TRACK_MAX) * 100, 2)}%`,
          borderRadius: 'var(--radius-pill, 999px)',
          bgcolor: highlight ? 'var(--accent)' : 'var(--border-strong)',
          ...FORCED_FILL,
        }}
      />
    </Box>
  );
}

export function PriorityCard({ p }) {
  return (
    <Box
      component="section"
      aria-labelledby={`pick-${p.id}`}
      sx={{
        my: 3, p: { xs: 2, sm: 3 }, borderRadius: 'var(--radius-md, 10px)',
        bgcolor: 'var(--surface-raised)', border: '1px solid var(--border-subtle)', boxShadow: 'var(--shadow-2, none)',
        borderLeft: '5px solid', borderLeftColor: positionColorVar(p.pos),
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, flexWrap: 'wrap' }}>
        <Box component="span" aria-hidden="true" sx={{ fontSize: '2.2rem', fontWeight: 900, lineHeight: 1, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
          {p.rank}
        </Box>
        <Box component="h3" id={`pick-${p.id}`} sx={{ m: '0 !important', fontSize: { xs: '1.3rem !important', sm: '1.5rem !important' } }}>
          {p.name}
        </Box>
        <Box sx={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)' }}>
          <Pill color={positionColorVar(p.pos)}>{p.pos}</Pill>{p.team} &middot; {p.matchup}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
        <Chip tone="var(--accent)">Bid {p.min}&ndash;{p.max}%</Chip>
        <Chip tone="var(--text-muted)">{p.rostered}</Chip>
        <Chip tone={p.windowTone}>{p.window}</Chip>
      </Box>
      <Box sx={{ mt: 1.5 }}>
        <BidTrack min={p.min} max={p.max} highlight />
      </Box>
      <Box component="p" sx={{ mt: '16px !important', mb: '0 !important' }}>{p.take}</Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5, mt: 2 }}>
        <Box sx={{ pl: 1.25, borderLeft: '3px solid var(--success)' }}>
          <Box sx={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--success)' }}>The case</Box>
          <Box sx={{ fontSize: '0.92rem', lineHeight: 1.5 }}>{p.pro}</Box>
        </Box>
        <Box sx={{ pl: 1.25, borderLeft: '3px solid var(--danger)' }}>
          <Box sx={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--danger)' }}>The risk</Box>
          <Box sx={{ fontSize: '0.92rem', lineHeight: 1.5 }}>{p.con}</Box>
        </Box>
      </Box>
    </Box>
  );
}

// The rows and the axis row share these em columns, which resolve against each grid's own font size, so the axis row keeps the rows' font size.
const FAAB_LADDER_COLUMNS = { xs: 'minmax(0, 13em) minmax(80px, 1fr) 4.6em', sm: '11em 1fr 4em' };

export function FaabLadder({ ladder }) {
  const summary = ladder.map(([name, , min, max]) => `${name} ${min} to ${max}%`).join(', ');
  return (
    <Box role="img" aria-label={`Recommended bids as a percent of budget: ${summary}`} sx={{ my: 3, display: 'grid', rowGap: 0.9 }}>
      {ladder.map(([name, pos, min, max, top]) => (
        <Box key={name} aria-hidden="true" sx={{ display: 'grid', gridTemplateColumns: FAAB_LADDER_COLUMNS, alignItems: 'center', gap: 1, fontSize: '0.85rem' }}>
          <Box component="span" sx={{ fontWeight: top ? 800 : 600, overflowWrap: 'anywhere', whiteSpace: { xs: 'normal', sm: 'nowrap' }, overflow: { sm: 'hidden' }, textOverflow: { sm: 'ellipsis' } }}>
            <Box component="span" data-testid="ladder-dot" sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', bgcolor: positionColorVar(pos), mr: 0.75, ...FORCED_FILL }} />
            {name}
          </Box>
          <BidTrack min={min} max={max} highlight={top} />
          <Box component="span" sx={{ textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>{min}&ndash;{max}%</Box>
        </Box>
      ))}
      <Box aria-hidden="true" sx={{ display: 'grid', gridTemplateColumns: FAAB_LADDER_COLUMNS, gap: 1, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        <span />
        <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}><span>0%</span><span>10%</span><span>20%</span></Box>
        <span />
      </Box>
    </Box>
  );
}

export function OpponentChart({ targets }) {
  const max = 32;
  const summary = targets.map((r) => `${r.def} defense faces ${r.opp} at ${r.pts}`).join(', ');
  return (
    <Box sx={{ my: 3 }}>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', mb: 1.25 }}>
        <Box component="span"><Box component="span" data-testid="opponent-key" data-kind="stream" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '3px', bgcolor: 'var(--accent)', mr: 0.75, ...FORCED_FILL }} />Stream</Box>
        <Box component="span"><Box component="span" data-testid="opponent-key" data-kind="avoid" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '3px', bgcolor: 'var(--border-strong)', mr: 0.75, ...FORCED_OPEN }} />Avoid</Box>
      </Box>
      <Box role="img" aria-label={`Opponent implied points: ${summary}`} sx={{ display: 'grid', rowGap: 0.7 }}>
        {targets.map((r) => (
          <Box key={r.def} aria-hidden="true" sx={{ display: 'grid', gridTemplateColumns: '6.4em 1fr 3.4em', alignItems: 'center', gap: 1, fontSize: '0.85rem' }}>
            <Box component="span" sx={{ fontWeight: 800 }}>
              {r.def} <Box component="span" sx={{ fontWeight: 600, color: 'var(--text-muted)' }}>v {r.opp}</Box>
            </Box>
            <Box sx={{ height: 12, borderRadius: 'var(--radius-pill, 999px)', bgcolor: 'var(--surface-sunken)', overflow: 'hidden' }}>
              <Box data-testid="opponent-bar" data-kind={r.kind} sx={{ width: `${(r.pts / max) * 100}%`, height: '100%', bgcolor: r.kind === 'stream' ? 'var(--accent)' : 'var(--border-strong)', ...(r.kind === 'stream' ? FORCED_FILL : FORCED_OPEN) }} />
            </Box>
            <Box component="span" sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>{r.pts}</Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

const LOCK_EARLY = { bgcolor: 'color-mix(in srgb, var(--accent) 22%, var(--surface-raised))', borderBottom: '3px solid var(--accent)' };
const LOCK_LATE = { bgcolor: 'var(--surface-sunken)', borderBottom: '3px solid var(--border-strong)' };

// Windows are [{ day, date, count, games, names }] in kickoff order. The running count and the total are derived here.
export function LockBoard({ label, windows }) {
  const total = windows.reduce((sum, w) => sum + w.count, 0);
  let locked = 0;
  const lockedBy = windows.map((w) => (locked += w.count));
  return (
    <Box role="group" aria-label={label} sx={{ my: 3, width: '100%' }}>
      <Box aria-hidden="true" sx={{ display: 'flex', gap: '2px', height: 34, borderRadius: 'var(--radius-md, 8px)', overflow: 'hidden' }}>
        {windows.map((w) => {
          const early = !['Sun', 'Mon'].includes(w.day);
          return (
            <Box
              key={w.day}
              data-early={early ? 'true' : undefined}
              sx={{
                flexGrow: w.count, flexBasis: 0, minWidth: 44, display: 'flex', alignItems: 'center', justifyContent: 'center',
                whiteSpace: 'nowrap', fontSize: '0.8125rem', fontWeight: 800, color: 'var(--text-primary)', ...(early ? LOCK_EARLY : LOCK_LATE),
              }}
            >
              {w.day} {w.count}
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 1, fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-muted)' }}>
        <Box component="span"><Box component="span" aria-hidden="true" sx={{ display: 'inline-block', width: 12, height: 12, borderRadius: '3px', boxSizing: 'border-box', mr: 0.75, ...LOCK_EARLY }} />Locks before Sunday</Box>
        <Box component="span"><Box component="span" aria-hidden="true" sx={{ display: 'inline-block', width: 12, height: 12, borderRadius: '3px', boxSizing: 'border-box', mr: 0.75, ...LOCK_LATE, boxShadow: 'inset 0 0 0 1px var(--text-muted)' }} />Sunday and later</Box>
      </Box>
      <Box sx={{ mt: 2 }}>
        {windows.map((w, i) => (
          <Box
            key={w.day}
            data-testid="lock-row"
            sx={{
              display: 'grid', gridTemplateColumns: { xs: '72px minmax(0, 1fr)', sm: '72px minmax(0, 1fr) 9.5em' },
              columnGap: 1.5, rowGap: 0.5, py: 1.25, borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <Box sx={{ gridColumn: 1, gridRow: 1, lineHeight: 1.4 }}>
              <Box sx={{ fontWeight: 800 }}>{w.day}</Box>
              <Box sx={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>{w.date}</Box>
            </Box>
            <Box sx={{ gridColumn: 2, gridRow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
              <Box sx={{ fontSize: '0.875rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
                {w.games.map((g, j) => (
                  <React.Fragment key={g}>{j > 0 ? ' · ' : null}<Box component="span">{g}</Box></React.Fragment>
                ))}
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
                {w.names.map((n) => (
                  <Box
                    key={n}
                    component="span"
                    sx={{ px: 1, py: 0.2, borderRadius: 'var(--radius-pill, 999px)', border: '1px solid var(--border-subtle)', bgcolor: 'var(--surface-raised)', color: 'var(--text-primary)', fontSize: '0.82rem', lineHeight: 1.4 }}
                  >
                    {n}
                  </Box>
                ))}
              </Box>
            </Box>
            <Box sx={{ gridColumn: { xs: 2, sm: 3 }, gridRow: { xs: 2, sm: 1 }, textAlign: { sm: 'right' }, whiteSpace: 'nowrap', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              {lockedBy[i]} of {total} <Box component="span" sx={{ fontWeight: 600, color: 'var(--text-muted)' }}>locked</Box>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

// shortcut: scores share one 0 to 35 axis and a score outside it is pinned to the edge, raise SPREAD_MAX when a row passes 35.
const SPREAD_MAX = 35;
const spreadAt = (score) => (Math.min(SPREAD_MAX, Math.max(0, score)) / SPREAD_MAX) * 100;
// A system colour survives forced-colours mode, where a plain background is replaced by the page colour.
const SPREAD_LATEST = { bgcolor: 'var(--accent)', ...FORCED_FILL };
const SPREAD_RANGE = { bgcolor: 'color-mix(in srgb, var(--accent) 40%, var(--surface-raised))', ...FORCED_FILL };
const SPREAD_EARLIER = { bgcolor: 'var(--bg-page)', border: '2px solid var(--accent)' };
const SPREAD_GRID = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', sm: '210px minmax(0, 1fr) 110px' }, columnGap: 1.5, alignItems: 'center' };
const fmt = (n) => n.toFixed(1);

// Rows are [name, pos, [oldest, middle, latest]]: a dot per score, and a bar from the worst score to the best.
export function ScoreSpread({ label, latestLabel, rows }) {
  return (
    <Box sx={{ my: 3, width: '100%' }}>
      <Box aria-hidden="true" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mb: 1.25, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box component="span" sx={{ width: 10, height: 10, borderRadius: '50%', boxSizing: 'border-box', ...SPREAD_LATEST }} />
          {latestLabel}
        </Box>
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box component="span" sx={{ width: 10, height: 10, borderRadius: '50%', boxSizing: 'border-box', ...SPREAD_EARLIER }} />
          The two games before it
        </Box>
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box data-testid="spread-key-range" component="span" sx={{ width: 16, height: 4, borderRadius: 'var(--radius-pill, 999px)', ...SPREAD_RANGE }} />
          Worst to best
        </Box>
      </Box>
      <Box role="list" aria-label={label} sx={{ display: 'grid', rowGap: 0.5 }}>
        {rows.map(([name, pos, scores]) => {
          const lo = Math.min(...scores);
          const hi = Math.max(...scores);
          const sentence = `${name}, ${pos}: ${scores.map(fmt).join(', ')}, latest last. Range ${fmt(lo)} to ${fmt(hi)}.`;
          return (
            <Box
              key={name}
              role="listitem"
              sx={{ ...SPREAD_GRID, position: 'relative', py: 0.9, borderBottom: '1px solid var(--border-subtle)' }}
            >
              <Box component="span" sx={visuallyHidden}>{sentence}</Box>
              <Box aria-hidden="true" sx={{ gridColumn: 1, gridRow: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: '0.95rem', lineHeight: 1.35 }}>
                <Box data-testid="spread-pos" component="span" sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', bgcolor: positionColorVar(pos), ...FORCED_FILL, mr: 0.75 }} />
                <Box component="span" sx={{ fontWeight: 800 }}>{name}</Box>{' '}
                <Box component="span" sx={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{pos}</Box>
              </Box>
              <Box aria-hidden="true" sx={{ gridColumn: { xs: '1 / -1', sm: 2 }, gridRow: { xs: 2, sm: 1 }, position: 'relative', height: 22, minWidth: 0 }}>
                {[10, 20, 30].map((t) => (
                  <Box key={t} sx={{ position: 'absolute', top: 0, bottom: 0, left: `${spreadAt(t)}%`, width: '1px', bgcolor: 'var(--border-subtle)' }} />
                ))}
                <Box data-testid="spread-bar" sx={{ position: 'absolute', top: '50%', mt: '-2px', left: `${spreadAt(lo)}%`, width: `${spreadAt(hi) - spreadAt(lo)}%`, height: 4, borderRadius: 'var(--radius-pill, 999px)', ...SPREAD_RANGE }} />
                {scores.map((score, i) => {
                  const latest = i === scores.length - 1;
                  return (
                    <Box
                      key={i}
                      data-testid="spread-dot"
                      data-latest={latest ? 'true' : undefined}
                      title={fmt(score)}
                      sx={{
                        position: 'absolute', top: '50%', left: `${spreadAt(score)}%`, width: 10, height: 10, boxSizing: 'border-box',
                        borderRadius: '50%', transform: 'translate(-50%, -50%)', boxShadow: '0 0 0 2px var(--bg-page)',
                        ...(latest ? SPREAD_LATEST : SPREAD_EARLIER),
                      }}
                    />
                  );
                })}
              </Box>
              <Box aria-hidden="true" sx={{ gridColumn: { xs: 2, sm: 3 }, gridRow: 1, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {fmt(lo)} to {fmt(hi)}
              </Box>
            </Box>
          );
        })}
      </Box>
      <Box aria-hidden="true" sx={{ ...SPREAD_GRID, mt: 0.5, fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
        <Box sx={{ gridColumn: { xs: '1 / -1', sm: 2 }, position: 'relative', height: '1.25em' }}>
          {[0, 10, 20, 30].map((t) => (
            <Box key={t} component="span" sx={{ position: 'absolute', left: `${spreadAt(t)}%`, transform: 'translateX(-50%)' }}>{t}</Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

// Dots scale in while the chart enters the viewport, on the chart's own view timeline: a chart that is fully on screen is fully drawn, and a browser without scroll timelines shows the finished chart.
const tapeIn = keyframes`from { opacity: 0.15; transform: scale(0.3); }`;
const tapeMotion = (range) => ({
  '@supports (animation-timeline: view())': {
    animation: `${tapeIn} linear both`,
    animationTimeline: '--season-tape',
    animationRange: range,
  },
  '@media (prefers-reduced-motion: reduce), print': { animation: 'none' },
});
// The hits sit at the bottom of each stack and come on screen last, so they start later and finish with the chart.
const TAPE_MISS_MOTION = tapeMotion('entry 0% entry 100%');
const TAPE_HIT_MOTION = tapeMotion('entry 50% entry 100%');

// Weeks are [{ week, names, hits, best, bestPts }]: a column of dots per board, one dot per name, the hits filled.
export function SeasonTape({ label, hitLabel, weeks }) {
  const totalHits = weeks.reduce((sum, w) => sum + w.hits, 0);
  const totalNames = weeks.reduce((sum, w) => sum + w.names, 0);
  return (
    <Box sx={{ my: 3, width: '100%' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 1, mb: 1.25 }}>
        <Box data-testid="tape-total" sx={{ fontSize: '1.6rem', fontWeight: 850, fontVariantNumeric: 'tabular-nums' }}>
          {totalHits} of {totalNames}
        </Box>
        <Box component="span" sx={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>names with {hitLabel}</Box>
      </Box>
      <Box aria-hidden="true" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mb: 1.25, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box component="span" data-testid="tape-swatch" data-hit="true" sx={{ width: 10, height: 10, borderRadius: '50%', boxSizing: 'border-box', ...SPREAD_LATEST }} />
          {hitLabel.charAt(0).toUpperCase() + hitLabel.slice(1)}
        </Box>
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box component="span" data-testid="tape-swatch" sx={{ width: 10, height: 10, borderRadius: '50%', boxSizing: 'border-box', border: '1.5px solid var(--text-muted)' }} />
          Fewer
        </Box>
      </Box>
      <Box role="list" aria-label={label} sx={{ display: 'grid', gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`, columnGap: { xs: '2px', sm: '6px' }, alignItems: 'end', viewTimelineName: '--season-tape' }}>
        {weeks.map((w) => (
          <Box key={w.week} role="listitem">
            <Box component="span" sx={visuallyHidden}>
              {`Week ${w.week}: ${w.hits} of ${w.names} names with ${hitLabel}. Best: ${w.best}, ${w.bestPts.toFixed(1)}.`}
            </Box>
            <Box aria-hidden="true" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Box data-testid="tape-count" sx={{ mb: 0.75, fontSize: '0.8125rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{w.hits}</Box>
              <Box sx={{ display: 'flex', flexDirection: 'column-reverse', alignItems: 'center', gap: { xs: '2px', sm: '3px' } }}>
                {Array.from({ length: w.names }, (_, i) => (
                  <Box
                    key={i}
                    data-testid="tape-dot"
                    data-hit={i < w.hits ? 'true' : undefined}
                    sx={{
                      width: { xs: 8, sm: 10 }, height: { xs: 8, sm: 10 }, borderRadius: '50%', boxSizing: 'border-box',
                      ...(i < w.hits ? SPREAD_LATEST : { border: '1.5px solid var(--text-muted)' }),
                      ...(i < w.hits ? TAPE_HIT_MOTION : TAPE_MISS_MOTION),
                    }}
                  />
                ))}
              </Box>
              <Box data-testid="tape-week" sx={{ alignSelf: 'stretch', mt: 0.75, pt: 0.5, borderTop: '1px solid var(--border-subtle)', textAlign: 'center', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>{w.week}</Box>
            </Box>
          </Box>
        ))}
      </Box>
      <Box aria-hidden="true" sx={{ mt: 1, textAlign: 'center', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Board week</Box>
    </Box>
  );
}
