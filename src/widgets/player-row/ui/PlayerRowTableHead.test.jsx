import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { Table, TableBody, TableHead } from '@mui/material';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import PlayerRowTableHead from './PlayerRowTableHead';
import { playerRowColumnCount } from '../model/columns';

function renderHead(props) {
  return renderWithProviders(
    <Table>
      <TableHead>
        <PlayerRowTableHead {...props} />
      </TableHead>
      <TableBody />
    </Table>,
  );
}

const sortedHeaders = () =>
  screen.queryAllByRole('columnheader').filter((header) => header.hasAttribute('aria-sort'));

test('without an onHeaderSort handler the sortable headers are plain text', () => {
  renderHead({});
  expect(screen.getByText('Upgrade')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Upgrade|ROS|Player/ })).not.toBeInTheDocument();
});

test('Upgrade is a sort button that reports its sort key', () => {
  const onHeaderSort = jest.fn();
  renderHead({ onHeaderSort });
  fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
  expect(onHeaderSort).toHaveBeenCalledWith('upgrade');
});

test('Player, Proj Wk, ROS and Ownership are sort buttons; Weeks, Availability and Action hold no button', () => {
  renderHead({ currentWeek: 5, onHeaderSort: jest.fn() });
  ['Player', 'Proj Wk 5', 'ROS', 'Ownership', 'Upgrade'].forEach((name) =>
    expect(screen.getByRole('button', { name })).toBeInTheDocument(),
  );
  ['Weeks 5 to 18', 'Availability', 'Action'].forEach((name) =>
    expect(within(screen.getByRole('columnheader', { name })).queryByRole('button')).not.toBeInTheDocument(),
  );
});

test('the sorted column carries aria-sort for its direction and shows an arrow; no other header does', () => {
  renderHead({ currentWeek: 5, sort: 'ownership', dir: 'desc', onHeaderSort: jest.fn() });
  expect(screen.getByRole('columnheader', { name: 'Ownership' })).toHaveAttribute('aria-sort', 'descending');
  expect(sortedHeaders()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Ownership' })).toHaveTextContent('▼');
});

test('a column the caller marks unsortable is plain text, not a button', () => {
  renderHead({ onHeaderSort: jest.fn(), isSortable: (key) => key !== 'ros' });
  expect(screen.queryByRole('button', { name: 'ROS' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Player' })).toBeInTheDocument();
});

test('Upgrade reports descending whatever dir says, since the server never reverses it', () => {
  renderHead({ sort: 'upgrade', dir: 'asc', onHeaderSort: jest.fn() });
  expect(screen.getByRole('columnheader', { name: 'Upgrade' })).toHaveAttribute('aria-sort', 'descending');
});

test('Player sorted ascending carries aria-sort ascending', () => {
  renderHead({ sort: 'name', dir: 'asc', onHeaderSort: jest.fn() });
  expect(screen.getByRole('columnheader', { name: 'Player' })).toHaveAttribute('aria-sort', 'ascending');
});

test('a sort with no column (ADP) puts aria-sort on no header', () => {
  renderHead({ sort: 'adp', dir: 'desc', onHeaderSort: jest.fn() });
  expect(sortedHeaders()).toHaveLength(0);
});

// #3099 ruling: with the Watch column on, Player widens to 204 so the head sums to the 1016px min width; off, it stays 198.
test('the Watch column widens Player to 204 and is 60px wide; without it Player stays 198', () => {
  const { unmount } = renderHead({});
  expect(screen.getByRole('columnheader', { name: 'Player' })).toHaveStyle({ width: '198px' });
  unmount();
  renderHead({ showWatch: true });
  expect(screen.getByRole('columnheader', { name: 'Player' })).toHaveStyle({ width: '204px' });
  expect(screen.getByRole('columnheader', { name: 'Watch' })).toHaveStyle({ width: '60px' });
});

// #3099: the Watch column sits after Availability and before Action, only when a caller turns it on.
test('showWatch adds a Watch column between Availability and Action, counted in playerRowColumnCount', () => {
  renderHead({ showWatch: true });
  const headers = screen.getAllByRole('columnheader');
  expect(headers.slice(-3).map((header) => header.textContent)).toEqual(['Availability', 'Watch', 'Action']);
  expect(headers).toHaveLength(playerRowColumnCount(false, false, true));
  expect(playerRowColumnCount(true, false, true)).toBe(8);
});

test('hides the Upgrade column entirely for best ball', () => {
  renderHead({ bestBall: true });
  expect(screen.queryByText('Upgrade')).not.toBeInTheDocument();
});

test('Proj Wk / Weeks headers include the current week when given', () => {
  renderHead({ currentWeek: 5 });
  expect(screen.getByText('Proj Wk 5')).toBeInTheDocument();
  expect(screen.getByText('Weeks 5 to 18')).toBeInTheDocument();
});

test('playerRowColumnCount matches the rendered header cell count in both modes', () => {
  expect(playerRowColumnCount(false)).toBe(8);
  expect(playerRowColumnCount(true)).toBe(7);
});

test('names the Status column Availability and gives ROS the accessible name Rest of season', () => {
  renderHead({});
  expect(screen.getByRole('columnheader', { name: 'Availability' })).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'Status' })).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Rest of season' })).toHaveTextContent(/^ROS$/);
});

test('hideOwnership drops the Ownership header and one column from the count', () => {
  renderHead({ hideOwnership: true });
  expect(screen.queryByText('Ownership')).not.toBeInTheDocument();
  expect(playerRowColumnCount(false, true)).toBe(playerRowColumnCount(false) - 1);
  expect(playerRowColumnCount(true, true)).toBe(playerRowColumnCount(true) - 1);
});
