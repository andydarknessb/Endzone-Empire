import React from 'react';
import { Box } from '@mui/material';
import { PlayerAvatar } from '../../../shared/ui';
import { formatPoints, hasNoHistory, reasonLabel } from '../../../shared/lib';
import {
  InjuryTag, PixelClock, PosTag, PsButton, PsCheck, SR_ONLY_SX,
} from '../../../shared/ui/playselect';
import { clearsUnderHour } from '../../../entities/waiver-claim';
import { playerRowColumnCount, visibleColumns } from '../model/columns';
import { weeksForSparkline } from '../model/weeksAdapter';
import {
  ProjWeekCell, OwnershipCell, availabilityOf, clearsText,
} from './rowParts';

// The Play-select Players row (ADR 0067 wave 3, boards Waivers / WaiversPhone): the same columns and
// the `action` / `expansion` data objects the caller builds, drawn from `ps-*` tokens only. The
// table row is sticky in its first column; the card is the phone layout. Nothing here is green or red
// except the Danger of an under-one-hour Clear and the cursor frame that follows it.

const CURSOR_NOTE = 'Your next move: the largest Upgrade you have not claimed';
const STATE_LABEL = {
  free_agent: 'Free agent', waivers: 'On waivers', rostered: 'Rostered', my_team: 'Your team',
};
const CELL = {
  boxSizing: 'border-box',
  padding: '8px',
  backgroundColor: 'var(--ps-panel)',
  fontSize: '15px',
  verticalAlign: 'middle',
  whiteSpace: 'nowrap',
};

// The row variant's name and team line take the width the cell leaves them and end in an ellipsis (#3055).
// No minWidth: a flex item's automatic minimum is 0 only while overflow is not visible.
const ELLIPSIS = { overflow: 'hidden', textOverflow: 'ellipsis' };

function NameButton({ player, onOpenPlayer, wrap = false }) {
  return (
    <Box
      component="button"
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpenPlayer?.(player.id);
      }}
      sx={{
        minHeight: '44px',
        // A block, not inline-flex: text-overflow ellipsis needs a block container, and the row's line is one 44px line.
        display: wrap ? 'inline-flex' : 'block',
        alignItems: 'center',
        lineHeight: wrap ? undefined : '44px',
        // The margin pulls a one-line 44px target back to a 24px line. A wrapped name pads the same 10px, so its text stays in its own lines.
        boxSizing: 'border-box',
        padding: wrap ? '10px 0' : 0,
        margin: '-10px 0',
        border: 0,
        borderRadius: 0,
        background: 'none',
        color: 'inherit',
        font: 'inherit',
        fontSize: '15px',
        fontWeight: 600,
        textAlign: 'left',
        cursor: 'pointer',
        whiteSpace: wrap ? 'normal' : 'nowrap',
        ...(wrap ? null : ELLIPSIS),
      }}
    >
      {player.name}
    </Box>
  );
}

function Identity({ player, onOpenPlayer, wrap }) {
  const opponent = player.nfl_opponent ? `vs ${player.nfl_opponent}` : (player.bye_week != null ? `Bye ${player.bye_week}` : null);
  return (
    <Box sx={{ display: 'flex', alignItems: wrap ? 'flex-start' : 'center', gap: '8px', minWidth: 0 }}>
      <PlayerAvatar name={player.name} photoUrl={player.photo_url} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: wrap ? 'wrap' : 'nowrap', gap: '4px 8px' }}>
          <NameButton player={player} onOpenPlayer={onOpenPlayer} wrap={wrap} />
          <InjuryTag status={player.injury_status} />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: wrap ? 'wrap' : 'nowrap', gap: '4px 8px', fontSize: '13px', color: 'var(--ps-dim)' }}>
          <PosTag position={player.position} />
          <Box component="span" sx={wrap ? undefined : ELLIPSIS}>{player.nfl_team || 'NFL team unavailable'}</Box>
          {opponent && <span data-testid="player-row-opponent">{opponent}</span>}
        </Box>
      </Box>
    </Box>
  );
}

// Upgrade: an outlined Ink badge "+{pts}" (and " Wk N" when the first playable week is not the row's own).
function UpgradeBadge({ upgrade, currentWeek }) {
  if (!(upgrade?.points > 0)) return null;
  const later = upgrade.week != null && currentWeek != null && upgrade.week !== currentWeek;
  const points = formatPoints(upgrade.points);
  const cover = upgradeCover(upgrade);
  return (
    <Box
      component="span"
      data-testid="player-row-upgrade"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        boxSizing: 'border-box',
        height: '24px',
        padding: '0 8px',
        border: '2px solid var(--ps-ink)',
        fontSize: '13px',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
    >
      <span aria-hidden="true">{`+${points}${later ? ` Wk ${upgrade.week}` : ''}`}</span>
      <Box component="span" sx={SR_ONLY_SX}>{`Upgrade plus ${points}${later ? ` in week ${upgrade.week}` : ' this week'}${cover ? `, ${cover.said}` : ''}`}</Box>
    </Box>
  );
}

// The Upgrade's cover (#3169): whom it replaces. "covers bye" when the replaced player cannot play, "empty slot" when it
// fills an open slot; a healthy replaced player or a reason reasonLabel does not know has none.
function upgradeCover(upgrade) {
  if (!(upgrade?.points > 0)) return null;
  if (upgrade.overPlayer === null) return upgrade.slot ? { text: 'empty slot', said: 'fills an empty slot' } : null;
  const label = reasonLabel(upgrade.overPlayer?.unavailable);
  if (!label) return null;
  const who = [upgrade.overPlayer.name, label].filter(Boolean).join(', ');
  return { text: `covers ${label.replace(/^on /, '')}`, said: `covers ${who}`, title: who };
}

// The caption takes the column's width and never widens it (width 0, min-width 100%), so a long reason is cut, not wrapped.
function UpgradeCaption({ upgrade }) {
  const cover = upgradeCover(upgrade);
  if (!cover) return null;
  return (
    <Box
      component="span"
      aria-hidden="true"
      title={cover.title}
      data-testid="player-row-upgrade-caption"
      sx={{
        display: 'block',
        width: 0,
        minWidth: '100%',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontSize: '13px',
        fontWeight: 400,
        lineHeight: '16px',
        color: 'var(--ps-dim)',
      }}
    >
      {cover.text}
    </Box>
  );
}

// The badge over its caption in the Upgrade's column: `align` is the badge's side, and the caption inherits the cell's text-align.
function UpgradeStack({ upgrade, currentWeek, align }) {
  if (!(upgrade?.points > 0)) return null;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: align, width: '100%', minWidth: 0 }}>
      <UpgradeBadge upgrade={upgrade} currentWeek={currentWeek} />
      <UpgradeCaption upgrade={upgrade} />
    </Box>
  );
}

// Weeks: one labelled image, a bar per week, this week in Ink, a bye or an out week a flat 2px line.
function WeekSpark({ weeks, currentWeek, barWidth = 6 }) {
  const list = weeksForSparkline(weeks);
  if (list.length === 0) return null;
  const height = 24;
  const max = Math.max(18, ...list.map((w) => (typeof w.points === 'number' ? w.points : 0)));
  const step = barWidth + 2;
  const label = `Projected points by week, weeks ${list[0].week} to ${list[list.length - 1].week}: ${list
    .map((w) => `week ${w.week} ${w.kind === 'projected' ? formatPoints(w.points) : (w.kind === 'bye' ? 'bye' : 'out')}`)
    .join(', ')}`;
  const current = currentWeek ?? list[0].week;
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid="player-row-weeks"
      width={list.length * step - 2}
      height={height}
      viewBox={`0 0 ${list.length * step - 2} ${height}`}
      shapeRendering="crispEdges"
      style={{ display: 'block' }}
    >
      {list.map((w, i) => {
        const h = w.kind === 'projected' ? Math.max(2, Math.round((Number(w.points) || 0) / max * height)) : 2;
        return (
          <rect
            key={w.week}
            x={i * step}
            y={height - h}
            width={barWidth}
            height={h}
            fill={w.week === current ? 'var(--ps-ink)' : 'var(--ps-dim)'}
          />
        );
      })}
    </svg>
  );
}

// Status: the state word over its one fact (the Clear time, Danger with the clock under an hour).
function Status({ player, align, now }) {
  const state = availabilityOf(player);
  const availability = player.availability || {};
  let detail = null;
  if (state === 'waivers' && availability.availableAt) {
    const soon = clearsUnderHour(availability.availableAt, now);
    detail = (
      <Box
        component="span"
        data-testid="player-row-status-detail"
        title={new Date(availability.availableAt).toLocaleString()}
        sx={{
          display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px',
          color: soon ? 'var(--ps-danger)' : 'var(--ps-dim)', fontWeight: soon ? 600 : 400,
        }}
      >
        {soon && <PixelClock />}
        {clearsText(availability.availableAt)}
      </Box>
    );
  } else if (state === 'rostered' && availability.teamName) {
    detail = (
      <Box component="span" data-testid="player-row-status-detail" sx={{ fontSize: '13px', color: 'var(--ps-dim)' }}>
        {availability.teamName}
      </Box>
    );
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: align, gap: '1px', minWidth: 0 }}>
      <Box component="span" sx={{ fontSize: '14px', fontWeight: 600 }}>{STATE_LABEL[state] || STATE_LABEL.free_agent}</Box>
      {detail}
    </Box>
  );
}

function Chevron({ open }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" shapeRendering="crispEdges">
      <path
        d={open ? 'M5 3h2v2h2v2h2v2H9V7H7V5H5v2H3v2H1V7h2V5h2z' : 'M1 3h2v2h2v2h2V5h2V3h2v2H9v2H7v2H5V7H3V5H1z'}
        fill="currentColor"
        fillRule="evenodd"
      />
    </svg>
  );
}

function ExpandToggle({ expansion, playerName }) {
  if (!expansion) return null;
  return (
    <Box
      component="button"
      type="button"
      aria-label={`Show details for ${playerName}`}
      aria-expanded={expansion.expanded}
      aria-controls={expansion.expanded ? expansion.panelId : undefined}
      onClick={expansion.onToggle}
      data-testid="player-row-expand"
      sx={{
        width: '44px', height: '44px', padding: 0, display: 'grid', placeItems: 'center', flex: 'none', boxSizing: 'border-box',
        borderRadius: 0, background: 'transparent', border: '2px solid transparent', color: 'var(--ps-ink)',
      }}
    >
      <Chevron open={expansion.expanded} />
    </Box>
  );
}

// The row's one action: ghost, or the page's one filled action when `action.fill`. A helper sentence
// is the button's description, never its name.
function Action({ action, playerId }) {
  if (!action) return null;
  const helperId = action.helper ? `player-row-helper-${playerId}` : undefined;
  return (
    <>
      <PsButton
        variant={action.fill ? 'fill' : 'ghost'}
        to={action.kind === 'link' ? action.to : undefined}
        onClick={action.onClick}
        disabled={action.disabled}
        ariaLabel={action.ariaLabel}
        describedBy={helperId}
      >
        {action.label}
      </PsButton>
      {helperId && <Box component="span" id={helperId} sx={SR_ONLY_SX}>{action.helper}</Box>}
    </>
  );
}

const cursorColor = (cursor) => (cursor === 'urgent' ? 'var(--ps-danger)' : 'var(--ps-cursor)');

// The Watch checkbox (#3099): the page builds `watch` ({ checked, disabled, onChange }) and the row draws the house
// checkbox, named for its player. The card shows the visible label "Watch"; the table's column head carries the name.
function WatchCheck({ watch, playerName, label }) {
  return (
    <PsCheck
      label={label}
      checked={!!watch.checked}
      disabled={!!watch.disabled}
      onChange={watch.onChange}
      ariaLabel={`Watch ${playerName}`}
      testId="player-row-watch"
    />
  );
}

/**
 * One Players list row (#1310, ADR 0040), in the Play-select look (ADR 0067): every availability
 * state renders through the SAME row, columns Player / Proj Wk / ROS / Ownership / Upgrade / Weeks /
 * Status / Watch (Players list only) / Action - `variant="row"` (default) for the desktop table, `variant="card"` for the
 * under-600px stacked layout. `action` is a plain data object the caller builds rather than this
 * widget importing add-player/claim-player/propose-trade itself.
 *
 * `cursor`: undefined, `'cursor'` or `'urgent'`. In a table the frame is `border-color: inherit` on
 * every cell of a `tr.cursor`, so the row is the one `.cursor` element (the blink animates the row's
 * colour and the cells follow).
 */
export default function PlayerRow({
  player, action, expansion, bestBall = false, variant = 'row', onOpenPlayer, hideOwnership = false, cursor, now, watch,
}) {
  const showUpgrade = !bestBall;
  const currentWeek = player.projWeek?.week;
  const noHistory = hasNoHistory(player);
  const note = cursor ? <Box component="span" sx={SR_ONLY_SX}>{CURSOR_NOTE}</Box> : null;

  if (variant === 'card') {
    const inner = (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
          <Box sx={{ minWidth: 0 }}><Identity player={player} onOpenPlayer={onOpenPlayer} wrap /></Box>
          <Box sx={{ flex: 'none' }}><Status player={player} align="flex-end" now={now} /></Box>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px' }}>
          <Box sx={{ display: 'flex', gap: '16px' }}>
            <Metric label="Proj Wk"><ProjWeekCell projWeek={player.projWeek} noHistory={noHistory} /></Metric>
            <Metric label="ROS">{formatPoints(player.ros?.points)}</Metric>
            {showUpgrade && player.upgrade?.points > 0 && (
              <Metric label="Upgrade"><UpgradeStack upgrade={player.upgrade} currentWeek={currentWeek} align="flex-start" /></Metric>
            )}
          </Box>
          <WeekSpark weeks={player.weeks} currentWeek={currentWeek} barWidth={4} />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {watch && <WatchCheck watch={watch} playerName={player.name} label="Watch" />}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: 'auto' }}>
            <ExpandToggle expansion={expansion} playerName={player.name} />
            <Action action={action} playerId={player.id} />
          </Box>
        </Box>
        {expansion?.expanded && expansion.panel}
      </Box>
    );
    return (
      <Box
        data-testid="player-row-card"
        className={cursor ? 'cursor' : undefined}
        sx={{
          boxSizing: 'border-box',
          backgroundColor: 'var(--ps-panel)',
          ...(cursor
            ? { border: `4px solid ${cursorColor(cursor)}`, padding: '8px 10px' }
            : { border: '2px solid var(--ps-frame-2)', padding: '10px 12px' }),
        }}
      >
        {note}
        {inner}
      </Box>
    );
  }

  // Each cell by its column key. The row draws the table's visible columns, in table order, at the table's alignment.
  const content = {
    player: <Identity player={player} onOpenPlayer={onOpenPlayer} />,
    projWeek: <ProjWeekCell projWeek={player.projWeek} noHistory={noHistory} />,
    ros: formatPoints(player.ros?.points),
    ownership: <OwnershipCell ownership={player.ownership} />,
    upgrade: <UpgradeStack upgrade={player.upgrade} currentWeek={currentWeek} align="flex-end" />,
    weeks: <WeekSpark weeks={player.weeks} currentWeek={currentWeek} />,
    availability: <Status player={player} now={now} />,
    watch: watch && <WatchCheck watch={watch} playerName={player.name} />,
    action: (
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
        <ExpandToggle expansion={expansion} playerName={player.name} />
        <Action action={action} playerId={player.id} />
      </Box>
    ),
  };
  const cells = visibleColumns({ bestBall, hideOwnership, showWatch: !!watch })
    .map((column) => ({ column, cell: content[column.key] }));
  const open = expansion?.expanded;
  const ruleBelow = open ? 'none' : '2px solid var(--ps-rule)';
  const frame = (i) => (cursor
    ? {
      borderTop: '4px solid',
      borderBottom: '4px solid',
      ...(i === 0 ? { borderLeft: '4px solid' } : null),
      ...(i === cells.length - 1 ? { borderRight: '4px solid' } : null),
      // After the side shorthands, which would reset their colour.
      borderColor: 'inherit',
    }
    : { borderBottom: ruleBelow });

  return (
    <>
      <Box
        component="tr"
        data-testid="player-row"
        className={cursor ? 'cursor' : undefined}
        sx={cursor ? { borderColor: cursorColor(cursor) } : undefined}
      >
        {cells.map(({ column, cell }, i) => (
          <Box
            key={column.key}
            component={i === 0 ? 'th' : 'td'}
            scope={i === 0 ? 'row' : undefined}
            sx={{
              ...CELL,
              textAlign: column.align,
              fontVariantNumeric: 'tabular-nums',
              ...frame(i),
              ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 1, fontWeight: 600 } : null),
            }}
          >
            {cell}
            {i === 0 ? note : null}
          </Box>
        ))}
      </Box>
      {open && (
        <tr>
          <Box
            component="td"
            colSpan={playerRowColumnCount(bestBall, hideOwnership, !!watch)}
            sx={{ padding: 0, backgroundColor: 'var(--ps-panel)', borderBottom: '2px solid var(--ps-rule)' }}
          >
            {expansion.panel}
          </Box>
        </tr>
      )}
    </>
  );
}

function Metric({ label, children }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <Box component="span" sx={{ fontSize: '13px', letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--ps-dim)' }}>{label}</Box>
      <Box component="span" sx={{ fontSize: '16px', fontWeight: 700, minHeight: '24px', display: 'flex', alignItems: 'center' }}>{children}</Box>
    </Box>
  );
}
