import React from 'react';
import { Box } from '@mui/material';
import { headLabel, visibleColumns, widthOf } from '../model/columns';

/**
 * The desktop table header row every `player-row` `variant="row"` consumer shares (#1310):
 * PlayerManagement and WaiversPage's on-waivers table both render this instead of a hand-copied
 * header, so the two tables' columns cannot drift out of step with what PlayerRow itself renders
 * per row. Its columns are the column table's visible columns (model/columns.js): `hideOwnership`
 * drops the Ownership column while no row carries a share yet (#1308), `bestBall` drops Upgrade,
 * `showWatch` adds the Watch column (#3099).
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
  const flags = { bestBall, hideOwnership, showWatch };
  return (
    <tr>
      {visibleColumns(flags).map((column, i) => {
        const { key, align, name, sortKey } = column;
        const label = headLabel(column, currentWeek);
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
            key={key}
            component="th"
            scope="col"
            aria-label={name}
            aria-sort={sorted ? (shownDir === 'desc' ? 'descending' : 'ascending') : undefined}
            sx={{
              ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 1 } : null),
              boxSizing: 'border-box',
              width: `${widthOf(column, flags)}px`,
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
