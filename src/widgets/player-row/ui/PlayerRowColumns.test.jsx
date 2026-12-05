/* eslint-disable testing-library/no-node-access -- the colSpan is the expansion cell's attribute, which has no role */
import React from 'react';
import { screen, within } from '@testing-library/react';
import { Table, TableBody, TableHead } from '@mui/material';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import PlayerRow from './PlayerRow';
import PlayerRowTableHead from './PlayerRowTableHead';
import { PLAYER_ROW_COLUMNS, playerRowColumnCount, playerRowMinWidth, tableMinWidth } from '../model/columns';

const W = 'Weeks 5 to 18';

// Literal expectations, one per combination, not derived from the table. Widths: Player 198 (204 with Watch),
// Proj Wk 88, ROS 60, Ownership 100, Upgrade 92, Weeks 118, Availability 122, Watch 60, Action 172.
const COMBOS = [
  // bestBall, hideOwnership, showWatch, head labels in order, minimum width
  [false, false, false, ['Player', 'Proj Wk 5', 'ROS', 'Ownership', 'Upgrade', W, 'Availability', 'Action'], 950],
  [false, false, true, ['Player', 'Proj Wk 5', 'ROS', 'Ownership', 'Upgrade', W, 'Availability', 'Watch', 'Action'], 1016],
  [false, true, false, ['Player', 'Proj Wk 5', 'ROS', 'Upgrade', W, 'Availability', 'Action'], 850],
  [false, true, true, ['Player', 'Proj Wk 5', 'ROS', 'Upgrade', W, 'Availability', 'Watch', 'Action'], 916],
  [true, false, false, ['Player', 'Proj Wk 5', 'ROS', 'Ownership', W, 'Availability', 'Action'], 858],
  [true, false, true, ['Player', 'Proj Wk 5', 'ROS', 'Ownership', W, 'Availability', 'Watch', 'Action'], 924],
  [true, true, false, ['Player', 'Proj Wk 5', 'ROS', W, 'Availability', 'Action'], 758],
  [true, true, true, ['Player', 'Proj Wk 5', 'ROS', W, 'Availability', 'Watch', 'Action'], 824],
];

const player = () => ({
  id: 1,
  name: 'Patrick Mahomes',
  position: 'QB',
  nfl_team: 'Kansas City Chiefs',
  availability: { state: 'free_agent', teamId: null, teamName: null, availableAt: null },
  projWeek: { week: 5, points: 22.4 },
  ros: { points: 210.5 },
  weeks: [{ week: 5, points: 22.4 }],
  ownership: { share: 12 },
  upgrade: { points: 4.1, overPlayer: { id: 9, name: 'Bench' }, slot: 'RB' },
});
const ACTION = { kind: 'button', label: 'Add', onClick: () => {} };
const WATCH = { checked: false, onChange: () => {} };

function renderTable({ bestBall, hideOwnership, showWatch }) {
  return renderWithProviders(
    <Table>
      <TableHead>
        <PlayerRowTableHead currentWeek={5} bestBall={bestBall} hideOwnership={hideOwnership} showWatch={showWatch} />
      </TableHead>
      <TableBody>
        <PlayerRow
          player={player()}
          action={ACTION}
          bestBall={bestBall}
          hideOwnership={hideOwnership}
          watch={showWatch ? WATCH : undefined}
        />
      </TableBody>
    </Table>,
  );
}

test.each(COMBOS)(
  'bestBall %s, hideOwnership %s, showWatch %s: the head, the row, the colSpan and the minimum width agree',
  (bestBall, hideOwnership, showWatch, labels, minWidth) => {
    const { unmount } = renderTable({ bestBall, hideOwnership, showWatch });

    const headers = screen.getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual(labels);

    const row = screen.getByTestId('player-row');
    expect(within(row).getAllByRole('rowheader')).toHaveLength(1);
    expect(within(row).getAllByRole('cell')).toHaveLength(labels.length - 1);
    unmount();

    renderWithProviders(
      <Table>
        <TableBody>
          <PlayerRow
            player={player()}
            action={ACTION}
            bestBall={bestBall}
            hideOwnership={hideOwnership}
            watch={showWatch ? WATCH : undefined}
            expansion={{ expanded: true, panelId: 'details-1', onToggle: () => {}, panel: <div>Details panel</div> }}
          />
        </TableBody>
      </Table>,
    );
    expect(screen.getByText('Details panel').closest('td')).toHaveAttribute('colspan', String(labels.length));

    expect(playerRowColumnCount(bestBall, hideOwnership, showWatch)).toBe(labels.length);
    expect(playerRowMinWidth(bestBall, hideOwnership, showWatch)).toBe(minWidth);
  },
);

test('changing one column width in the table changes the minimum width by that much, with no other edit', () => {
  const flags = { bestBall: false, hideOwnership: false, showWatch: true };
  const ros = PLAYER_ROW_COLUMNS.find((column) => column.key === 'ros');
  const wider = PLAYER_ROW_COLUMNS.map((column) => (column === ros ? { ...column, width: column.width + 10 } : column));
  expect(tableMinWidth(flags, wider)).toBe(tableMinWidth(flags) + 10);
});
