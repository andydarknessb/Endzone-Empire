// The Players list's one column table (#3187): every column once, with its label, width, alignment, sort key and the
// flags that hide or show it. The table head, the row's cells and their alignment, the colSpan count and the table's
// minimum width all read it, so they cannot drift apart. A column with no `when` is always drawn.

const hideOwnership = (f) => !f.hideOwnership;
const notBestBall = (f) => !f.bestBall;
// The Watch column (#3099) is the caller's to turn on: the Players list, never Waivers.
const onlyWithWatch = (f) => !!f.showWatch;

export const PLAYER_ROW_COLUMNS = [
  // With Watch on, Player takes 204 so the visible widths sum to the table's minimum width (#3099 ruling).
  { key: 'player', label: 'Player', align: 'left', width: 198, widthWithWatch: 204, sortKey: 'name' },
  { key: 'projWeek', label: (week) => (week != null ? `Proj Wk ${week}` : 'Proj Wk'), align: 'right', width: 88, sortKey: 'proj_week' },
  { key: 'ros', label: 'ROS', name: 'Rest of season', align: 'right', width: 60, sortKey: 'ros' },
  { key: 'ownership', label: 'Ownership', align: 'right', width: 100, sortKey: 'ownership', when: hideOwnership },
  { key: 'upgrade', label: 'Upgrade', align: 'right', width: 92, sortKey: 'upgrade', when: notBestBall },
  { key: 'weeks', label: (week) => (week != null ? `Weeks ${week} to 18` : 'Weeks'), align: 'left', width: 118 },
  { key: 'availability', label: 'Availability', align: 'left', width: 122 },
  { key: 'watch', label: 'Watch', align: 'left', width: 60, when: onlyWithWatch },
  { key: 'action', label: 'Action', align: 'right', width: 172 },
];

// The columns a table with these flags draws, in table order. `flags`: { bestBall, hideOwnership, showWatch }.
export function visibleColumns(flags = {}, columns = PLAYER_ROW_COLUMNS) {
  return columns.filter((column) => !column.when || column.when(flags));
}

// A column's width under these flags.
export function widthOf(column, flags = {}) {
  return (flags.showWatch && column.widthWithWatch) || column.width;
}

export function headLabel(column, currentWeek) {
  return typeof column.label === 'function' ? column.label(currentWeek) : column.label;
}

export function tableMinWidth(flags = {}, columns = PLAYER_ROW_COLUMNS) {
  return visibleColumns(flags, columns).reduce((sum, column) => sum + widthOf(column, flags), 0);
}

// The caller's view of the table: the count behind a colSpan and the table's minimum width.
export function playerRowColumnCount(bestBall = false, hideOwnership = false, showWatch = false) {
  return visibleColumns({ bestBall, hideOwnership, showWatch }).length;
}

export function playerRowMinWidth(bestBall = false, hideOwnership = false, showWatch = false) {
  return tableMinWidth({ bestBall, hideOwnership, showWatch });
}
