import React from 'react';
import { Box } from '@mui/material';

// The base column count every consumer's desktop table shares: Player, Proj
// Wk, ROS, Ownership, Weeks, Availability, Action - Upgrade adds one more, hidden
// outright in a best ball league rather than shown null (#1310, ADR 0040
// Lead correction item 5). One place derives this rather than a hand-copied
// literal at each consumer's empty-state colSpan (#1310 formal review f2:
// WaiverWire's own table adopting this same column set is exactly the
// second consumer this shared header and column count exist for).
export function playerRowColumnCount(bestBall, hideOwnership = false) {
  return (bestBall ? 7 : 8) - (hideOwnership ? 1 : 0);
}

/**
 * The desktop table header row every `player-row` `variant="row"` consumer shares (#1310):
 * PlayerManagement and WaiverWire's on-waivers table both render this instead of a hand-copied
 * header, so the two tables' columns cannot drift out of step with what PlayerRow itself renders
 * per row. `hideOwnership` drops the Ownership column while no row carries a share yet (#1308).
 *
 * Play-select: fixed column widths (the table is `table-layout: fixed`), the Player column sticky,
 * labels in 13px Dim caps. A column the row omits (Ownership, Upgrade) is omitted here too, so the
 * two cannot drift.
 *
 * Sorting (#3098): a column with a sort key is a button when the caller passes `onHeaderSort` and
 * `isSortable(sortKey)` holds; otherwise it is plain text. The button calls `onHeaderSort(sortKey)`.
 * The column whose sort key is `sort` carries `aria-sort` and an arrow for `dir`. The caller owns the
 * sort state. Buttons are 44px below md and 36px from md (DESIGN.md:196, :287).
 */
export default function PlayerRowTableHead({
  bestBall = false, currentWeek, hideOwnership = false, sort, dir = 'asc', onHeaderSort, isSortable = () => true,
}) {
  // [label, align, width, accessible name when it differs, sort key when the column sorts]
  const columns = [
    ['Player', 'left', 198, undefined, 'name'],
    [currentWeek != null ? `Proj Wk ${currentWeek}` : 'Proj Wk', 'right', 88, undefined, 'proj_week'],
    ['ROS', 'right', 58, 'Rest of season', 'ros'],
    ...(hideOwnership ? [] : [['Ownership', 'right', 100, undefined, 'ownership']]),
    ...(bestBall ? [] : [['Upgrade', 'right', 92, undefined, 'upgrade']]),
    [currentWeek != null ? `Weeks ${currentWeek} to 18` : 'Weeks', 'left', 118],
    ['Availability', 'left', 122],
    ['Action', 'right', 172],
  ];
  return (
    <tr>
      {columns.map(([label, align, width, name, sortKey], i) => {
        const sortable = sortKey != null && !!onHeaderSort && isSortable(sortKey);
        const sorted = sortable && sortKey === sort;
        // Upgrade is always descending on the server (#1309: dir is ignored), so it reports descending.
        const shownDir = sortKey === 'upgrade' ? 'desc' : dir;
        // The arrow sits after the label on the left-aligned Player column, and in the cell's right padding
        // on the right-aligned figure columns, so it never widens a label that already fills its column.
        const arrow = sorted && (
          <Box
            component="span"
            aria-hidden="true"
            sx={align === 'right'
              ? { position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }
              : { ml: '4px' }}
          >
            {shownDir === 'desc' ? '▼' : '▲'}
          </Box>
        );
        return (
          <Box
            key={label}
            component="th"
            scope="col"
            aria-label={name}
            aria-sort={sorted ? (shownDir === 'desc' ? 'descending' : 'ascending') : undefined}
            sx={{
              ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 1 } : { position: 'relative' }),
              boxSizing: 'border-box',
              width: `${width}px`,
              height: '40px',
              padding: '0 8px',
              textAlign: align,
              backgroundColor: 'var(--ps-panel)',
              borderBottom: '2px solid var(--ps-rule)',
              fontSize: '13px',
              fontWeight: 600,
              letterSpacing: '.02em',
              textTransform: 'uppercase',
              color: sorted ? 'var(--ps-ink)' : 'var(--ps-dim)',
              whiteSpace: 'nowrap',
            }}
          >
            {!sortable ? label : (
              <>
                <Box
                  component="button"
                  type="button"
                  onClick={() => onHeaderSort(sortKey)}
                  sx={{
                    display: 'block',
                    boxSizing: 'border-box',
                    width: '100%',
                    minHeight: { xs: '44px', md: '36px' },
                    margin: 0,
                    padding: 0,
                    border: 0,
                    borderRadius: 0,
                    background: 'none',
                    color: 'inherit',
                    font: 'inherit',
                    letterSpacing: 'inherit',
                    textTransform: 'inherit',
                    textAlign: align,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                  {align !== 'right' && arrow}
                </Box>
                {align === 'right' && arrow}
              </>
            )}
          </Box>
        );
      })}
    </tr>
  );
}
