import React from 'react';
import { Box } from '@mui/material';

// The base column count every consumer's desktop table shares: Player, Proj
// Wk, ROS, Ownership, Weeks, Availability, Action - Upgrade adds one more, hidden
// outright in a best ball league rather than shown null (#1310, ADR 0040
// Lead correction item 5). Watch (#3099) adds one more when the caller turns it on.
// One place derives this rather than a hand-copied
// literal at each consumer's empty-state colSpan (#1310 formal review f2:
// WaiverWire's own table adopting this same column set is exactly the
// second consumer this shared header and column count exist for).
export function playerRowColumnCount(bestBall, hideOwnership = false, showWatch = false) {
  return (bestBall ? 7 : 8) - (hideOwnership ? 1 : 0) + (showWatch ? 1 : 0);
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
 * sort state. Buttons are at least 44px wide, 44px tall below md and 36px tall from md (DESIGN.md:196, :287).
 * A label too wide for its column wraps onto a second line; the arrow sits after it.
 */
export default function PlayerRowTableHead({
  bestBall = false, currentWeek, hideOwnership = false, showWatch = false, sort, dir = 'asc', onHeaderSort, isSortable = () => true,
}) {
  // [label, align, width, accessible name when it differs, sort key when the column sorts]
  const columns = [
    // With the Watch column on, Player takes 204 so the head sums to the table's 1016px min width (#3099 ruling).
    ['Player', 'left', showWatch ? 204 : 198, undefined, 'name'],
    [currentWeek != null ? `Proj Wk ${currentWeek}` : 'Proj Wk', 'right', 88, undefined, 'proj_week'],
    ['ROS', 'right', 60, 'Rest of season', 'ros'],
    ...(hideOwnership ? [] : [['Ownership', 'right', 100, undefined, 'ownership']]),
    ...(bestBall ? [] : [['Upgrade', 'right', 92, undefined, 'upgrade']]),
    [currentWeek != null ? `Weeks ${currentWeek} to 18` : 'Weeks', 'left', 118],
    ['Availability', 'left', 122],
    // The Watch column (#3099) is the caller's to turn on: the Players list, never Waivers.
    ...(showWatch ? [['Watch', 'left', 60]] : []),
    ['Action', 'right', 172],
  ];
  return (
    <tr>
      {columns.map(([label, align, width, name, sortKey], i) => {
        const sortable = sortKey != null && !!onHeaderSort && isSortable(sortKey);
        const sorted = sortable && sortKey === sort;
        // Upgrade is always descending on the server (#1309: dir is ignored), so it reports descending.
        const shownDir = sortKey === 'upgrade' ? 'desc' : dir;
        // The arrow follows the label after a space, so a label that cannot fit its column wraps onto a second
        // line instead of running under the arrow.
        const arrow = sorted && (
          <>
            {' '}
            <Box component="span" aria-hidden="true">{shownDir === 'desc' ? '▼' : '▲'}</Box>
          </>
        );
        return (
          <Box
            key={label}
            component="th"
            scope="col"
            aria-label={name}
            aria-sort={sorted ? (shownDir === 'desc' ? 'descending' : 'ascending') : undefined}
            sx={{
              ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 1 } : null),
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
                <Box
                  component="button"
                  type="button"
                  onClick={() => onHeaderSort(sortKey)}
                  sx={{
                    display: 'block',
                    boxSizing: 'border-box',
                    width: '100%',
                    // A 44px target below md, 36px from md, and never narrower than 44px (formal-002-f2).
                    minWidth: '44px',
                    minHeight: { xs: '44px', md: '36px' },
                    // A label wider than its column wraps rather than running into the next column.
                    whiteSpace: 'normal',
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
                  {arrow}
                </Box>
            )}
          </Box>
        );
      })}
    </tr>
  );
}
