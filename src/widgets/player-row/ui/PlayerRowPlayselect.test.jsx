/* eslint-disable testing-library/no-node-access -- the Play-select look is asserted by its class and markup (.cursor, MUI roots), which have no role */
import React from 'react';
import { screen, within } from '@testing-library/react';
import { Table, TableBody } from '@mui/material';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import PlayerRow from './PlayerRow';

// ADR 0067 wave 3: `look` defaults to the dash row; the Waivers page passes "playselect".
const player = (overrides = {}) => ({
  id: 1,
  name: 'Patrick Mahomes',
  position: 'QB',
  nfl_team: 'Kansas City Chiefs',
  availability: { state: 'waivers', teamId: null, teamName: null, availableAt: new Date(Date.now() + 30 * 3600 * 1000).toISOString() },
  projWeek: { week: 3, points: 22.4 },
  ros: { points: 210.5, perGame: 17.5, posRank: 2, throughWeek: 17 },
  weeks: [{ week: 3, points: 22.4 }, { week: 4, reason: 'bye' }],
  ownership: null,
  upgrade: { points: 2.4, week: 5 },
  injury_status: 'Q',
  ...overrides,
});

const renderRow = (props) => renderWithProviders(
  <Table>
    <TableBody>
      <PlayerRow {...props} />
    </TableBody>
  </Table>,
);
const claim = (extra = {}) => ({
  kind: 'button', label: 'Claim', ariaLabel: 'Claim Patrick Mahomes', onClick: () => {}, ...extra,
});

// #3099: the Watch checkbox is the house checkbox named for its player; the card shows the label "Watch" and the table does not.
const watch = (extra = {}) => ({ checked: false, disabled: false, onChange: () => {}, ...extra });

test('a Watch checkbox in the table row is named for its player, carries the Watch state, and adds a cell', () => {
  renderRow({ player: player({ watching: true }), watch: watch({ checked: true }) });
  expect(screen.getByRole('checkbox', { name: 'Watch Patrick Mahomes' })).toBeChecked();
  expect(screen.getByTestId('player-row').children).toHaveLength(9);
});

test('a Watch checkbox disabled while its request is in flight', () => {
  renderRow({ player: player(), watch: watch({ disabled: true }) });
  expect(screen.getByRole('checkbox', { name: 'Watch Patrick Mahomes' })).toBeDisabled();
});

test('the card shows the Watch checkbox with the visible label Watch, beside its action', () => {
  renderRow({ player: player(), variant: 'card', watch: watch(), action: claim() });
  const box = screen.getByRole('checkbox', { name: 'Watch Patrick Mahomes' });
  expect(box.closest('label')).toHaveTextContent('Watch');
  expect(screen.getByRole('button', { name: 'Claim Patrick Mahomes' })).toBeInTheDocument();
});

test('a row without watch has no Watch checkbox and its cell count stays 8', () => {
  renderRow({ player: player() });
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByTestId('player-row').children).toHaveLength(8);
});

test('a ghost Claim by default, the filled one only with action.fill', () => {
  const { unmount } = renderRow({ player: player(), action: claim() });
  expect(screen.getByRole('button', { name: 'Claim Patrick Mahomes' })).toHaveAttribute('data-variant', 'ghost');
  unmount();
  renderRow({ player: player(), action: claim({ fill: true }) });
  expect(screen.getByRole('button', { name: 'Claim Patrick Mahomes' })).toHaveAttribute('data-variant', 'fill');
});

test('a pending row names its helper as the button description, not its name', () => {
  renderRow({ player: player(), action: claim({ label: 'Claim #2', ariaLabel: 'Claim #2 Patrick Mahomes', helper: 'You already have a pending claim on this player.' }) });
  const button = screen.getByRole('button', { name: 'Claim #2 Patrick Mahomes' });
  expect(button).toHaveAccessibleDescription('You already have a pending claim on this player.');
});

test('the cursor is one .cursor row, Danger when urgent, and a row without it has none', () => {
  const { unmount } = renderRow({ player: player(), cursor: 'cursor' });
  expect(document.querySelectorAll('.cursor')).toHaveLength(1);
  expect(screen.getByTestId('player-row')).toHaveStyle({ borderColor: 'var(--ps-cursor)' });
  unmount();
  const view = renderRow({ player: player(), cursor: 'urgent' });
  expect(screen.getByTestId('player-row')).toHaveStyle({ borderColor: 'var(--ps-danger)' });
  view.unmount();
  renderRow({ player: player() });
  expect(document.querySelector('.cursor')).toBeNull();
});

test('an outlined Ink Upgrade badge with its week, an injury code, and Danger only under an hour', () => {
  const { unmount } = renderRow({ player: player() });
  expect(screen.getByTestId('player-row-upgrade')).toHaveTextContent('+2.4 Wk 5');
  expect(screen.getByTestId('player-row-upgrade')).toHaveStyle({ border: '2px solid var(--ps-ink)' });
  expect(document.querySelector('[data-status="Q"]')).not.toBeNull();
  expect(screen.getByTestId('player-row-status-detail')).toHaveStyle({ color: 'var(--ps-dim)' });
  unmount();
  renderRow({ player: player({ availability: { state: 'waivers', availableAt: new Date(Date.now() + 45 * 60000).toISOString() } }) });
  expect(screen.getByTestId('player-row-status-detail')).toHaveStyle({ color: 'var(--ps-danger)' });
});

test('the name is one button whose accessible name is the full name', () => {
  renderRow({ player: player({ name: 'Clyde Edwards-Helaire' }) });
  expect(screen.getByRole('button', { name: 'Clyde Edwards-Helaire' })).toBeInTheDocument();
});

test('the weeks are one labelled image', () => {
  renderRow({ player: player() });
  expect(screen.getByRole('img', { name: /Projected points by week, weeks 3 to 4: week 3 22.4, week 4 bye/ })).toBeInTheDocument();
});

test('card variant: the card is the cursor frame and its one action is the filled button', () => {
  renderWithProviders(
    <PlayerRow variant="card" cursor="cursor" player={player()} action={claim({ fill: true })} />,
  );
  const card = screen.getByTestId('player-row-card');
  expect(card).toHaveClass('cursor');
  expect(card).toHaveStyle({ border: '4px solid var(--ps-cursor)' });
  expect(within(card).getByRole('button', { name: 'Claim Patrick Mahomes' })).toHaveAttribute('data-variant', 'fill');
});

// #3169: the Upgrade's caption says what it replaces. The week is the row's own, so the badge reads "this week".
const upgradeOver = (overPlayer) => player({ upgrade: { points: 6.2, week: 3, overPlayer, slot: 'RB' } });
const jeanty = { id: 2, name: 'Ashton Jeanty' };
const renderVariant = (variant, props) => (variant === 'card'
  ? renderWithProviders(<PlayerRow variant="card" {...props} />)
  : renderRow(props));

for (const variant of ['row', 'card']) {
  test(`${variant}: an Upgrade over a player on bye captions "covers bye", titles him, and names him to a screen reader`, () => {
    renderVariant(variant, { player: upgradeOver({ ...jeanty, unavailable: 'bye' }) });
    expect(screen.getByTestId('player-row-upgrade-caption').textContent).toBe('covers bye');
    expect(screen.getByTestId('player-row-upgrade-caption')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTitle('Ashton Jeanty, on bye')).toBe(screen.getByTestId('player-row-upgrade-caption'));
    expect(screen.getByText('Upgrade plus 6.2 this week, covers Ashton Jeanty, on bye')).toBeInTheDocument();
  });

  test(`${variant}: an Upgrade over a player on IR captions "covers IR"`, () => {
    renderVariant(variant, { player: upgradeOver({ ...jeanty, unavailable: 'ir' }) });
    expect(screen.getByTestId('player-row-upgrade-caption').textContent).toBe('covers IR');
  });

  test(`${variant}: an Upgrade into an empty slot captions "empty slot" and names the slot to a screen reader`, () => {
    renderVariant(variant, { player: upgradeOver(null) });
    expect(screen.getByTestId('player-row-upgrade-caption').textContent).toBe('empty slot');
    expect(screen.getByText('Upgrade plus 6.2 this week, fills an empty slot')).toBeInTheDocument();
  });

  test(`${variant}: an Upgrade worth nothing shows no caption, even into an open slot`, () => {
    renderVariant(variant, { player: player({ upgrade: { points: 0, week: 3, overPlayer: null, slot: 'RB' } }) });
    expect(screen.queryByTestId('player-row-upgrade-caption')).not.toBeInTheDocument();
  });

  test(`${variant}: a healthy replaced player, or a reason reasonLabel does not know, shows no caption`, () => {
    const { unmount } = renderVariant(variant, { player: upgradeOver({ ...jeanty }) });
    expect(screen.queryByTestId('player-row-upgrade-caption')).not.toBeInTheDocument();
    unmount();
    renderVariant(variant, { player: upgradeOver({ ...jeanty, unavailable: 'mystery' }) });
    expect(screen.queryByTestId('player-row-upgrade-caption')).not.toBeInTheDocument();
  });
}

// The table's Upgrade cell is the fifth of its eight cells (Player, Proj Wk, ROS, Ownership, Upgrade, ...): with no Upgrade it stays empty (#3175).
test('table: a row with no Upgrade, or one worth nothing, leaves its Upgrade cell with no child', () => {
  const { unmount } = renderRow({ player: player({ upgrade: null }) });
  expect(screen.getByTestId('player-row').children[4]).toBeEmptyDOMElement();
  unmount();
  renderRow({ player: player({ upgrade: { points: 0, week: 3, overPlayer: null, slot: 'RB' } }) });
  expect(screen.getByTestId('player-row').children[4]).toBeEmptyDOMElement();
});
