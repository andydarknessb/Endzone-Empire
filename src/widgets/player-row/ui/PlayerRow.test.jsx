import React from 'react';
import { screen, within } from '@testing-library/react';
import { Table, TableBody } from '@mui/material';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import PlayerRow from './PlayerRow';

const player = (overrides = {}) => ({
  id: 1,
  name: 'Patrick Mahomes',
  position: 'QB',
  nfl_team: 'Kansas City Chiefs',
  availability: { state: 'free_agent', teamId: null, teamName: null, availableAt: null },
  projWeek: { week: 3, points: 22.4 },
  ros: { points: 210.5, perGame: 17.5, posRank: 2, throughWeek: 17 },
  weeks: [{ week: 3, points: 22.4 }, { week: 4, reason: 'on bye' }],
  ownership: null,
  upgrade: null,
  ...overrides,
});

function renderRow(props) {
  return renderWithProviders(
    <Table>
      <TableBody>
        <PlayerRow {...props} />
      </TableBody>
    </Table>,
  );
}

test('a rostered row renders the owning team name and an enabled Trade action', () => {
  renderRow({
    player: player({ availability: { state: 'rostered', teamId: 9, teamName: 'Rival Squad', availableAt: null } }),
    action: { kind: 'link', label: 'Trade', to: '/league/1/trades?receivingTeamId=9&playerId=1' },
  });

  expect(screen.getByText('Rival Squad')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Trade' })).toBeEnabled();
});

test('a free-agent row renders Add', () => {
  renderRow({
    player: player(),
    action: { kind: 'button', label: 'Add free agent', onClick: jest.fn() },
  });

  expect(screen.getByRole('button', { name: 'Add free agent' })).toBeEnabled();
});

test('a waivers row renders Claim', () => {
  renderRow({
    player: player({ availability: { state: 'waivers', teamId: null, teamName: null, availableAt: new Date(Date.now() + 3 * 3600000).toISOString() } }),
    action: { kind: 'button', label: 'Claim', onClick: jest.fn() },
  });

  expect(screen.getByRole('button', { name: 'Claim' })).toBeInTheDocument();
});

test('a my-team row renders Lineup and no Upgrade chip', () => {
  renderRow({
    player: player({ availability: { state: 'my_team', teamId: 1, teamName: null, availableAt: null }, upgrade: null }),
    action: { kind: 'link', label: 'Lineup', to: '/league/1/lineup' },
  });

  expect(screen.getByRole('link', { name: 'Lineup' })).toBeInTheDocument();
  expect(screen.queryByTestId('player-row-upgrade')).not.toBeInTheDocument();
});

test('Ownership renders nothing when null, never a dash or an "unavailable" label', () => {
  renderRow({ player: player({ ownership: null }), action: { kind: 'button', label: 'Add', onClick: jest.fn() } });

  expect(screen.queryByText('-', { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByText(/unavailable/i)).not.toBeInTheDocument();
});

test('an unavailable Proj Wk shows the reason, never a fabricated number', () => {
  renderRow({
    player: player({ projWeek: { week: 3, reason: 'ir' } }),
    action: { kind: 'button', label: 'Add', onClick: jest.fn() },
  });

  expect(screen.getByText('on IR')).toBeInTheDocument();
});

test('bestBall hides the Upgrade column entirely, not just a null value', () => {
  renderRow({
    player: player({ upgrade: { points: 4.1, overPlayer: { id: 9, name: 'Bench' }, slot: 'RB' } }),
    action: { kind: 'button', label: 'Add', onClick: jest.fn() },
    bestBall: true,
  });

  expect(screen.queryByTestId('player-row-upgrade')).not.toBeInTheDocument();
});

test('a positive Upgrade renders as a pill outside best ball', () => {
  renderRow({
    player: player({ upgrade: { points: 4.1, overPlayer: { id: 9, name: 'Bench' }, slot: 'RB' } }),
    action: { kind: 'button', label: 'Add', onClick: jest.fn() },
  });

  expect(screen.getByTestId('player-row-upgrade')).toHaveTextContent('+4.1');
});

test('an Upgrade read in a later week names it in the pill, on the table row and the mobile card; an equal or absent week names none (#2166)', () => {
  const action = { kind: 'button', label: 'Add', onClick: jest.fn() };
  const upgrade = (week) => ({ points: 4.1, overPlayer: { id: 9, name: 'Bench' }, slot: 'RB', ...(week === undefined ? {} : { week }) });
  // The fixture's projWeek is week 3.
  const { unmount: unmountLater } = renderRow({ player: player({ upgrade: upgrade(4) }), action });
  expect(screen.getByTestId('player-row-upgrade')).toHaveTextContent('+4.1 Wk 4');
  unmountLater();
  const { unmount: unmountCard } = renderWithProviders(<PlayerRow player={player({ upgrade: upgrade(4) })} action={action} variant="card" />);
  expect(screen.getByTestId('player-row-upgrade')).toHaveTextContent('+4.1 Wk 4');
  unmountCard();

  const { unmount: unmountEqual } = renderRow({ player: player({ upgrade: upgrade(3) }), action });
  expect(screen.getByTestId('player-row-upgrade')).not.toHaveTextContent('Wk');
  unmountEqual();
  renderRow({ player: player({ upgrade: upgrade() }), action });
  expect(screen.getByTestId('player-row-upgrade')).not.toHaveTextContent('Wk');
});

test('an Upgrade of 0 renders no pill, on the table row and the mobile card (#1910)', () => {
  const zero = { points: 0, overPlayer: null, slot: 'RB' };
  const action = { kind: 'button', label: 'Add', onClick: jest.fn() };
  const { unmount } = renderRow({ player: player({ upgrade: zero }), action });
  expect(screen.queryByTestId('player-row-upgrade')).not.toBeInTheDocument();
  unmount();
  renderWithProviders(<PlayerRow player={player({ upgrade: zero })} action={action} variant="card" />);
  expect(screen.queryByTestId('player-row-upgrade')).not.toBeInTheDocument();
  expect(screen.queryByText('Upgrade')).not.toBeInTheDocument();
});

test("a waivers row's Clears tooltip keeps the visible relative time as its accessible name, not the absolute timestamp", () => {
  renderRow({
    player: player({ availability: { state: 'waivers', teamId: null, teamName: null, availableAt: new Date(Date.now() + 3 * 3600000).toISOString() } }),
    action: { kind: 'button', label: 'Claim', onClick: jest.fn() },
  });

  const detail = screen.getByTestId('player-row-status-detail');
  expect(detail).not.toHaveAttribute('aria-label');
  expect(detail).toHaveTextContent(/Clears/);
});

// The same Clear time reads the same here as on the waiver strip and the to-do
// list: rounded down, never rounded up to the next hour (spec #1737).
test('a waivers row counts down to its Clear time in the house style', () => {
  renderRow({
    player: player({ availability: { state: 'waivers', teamId: null, teamName: null, availableAt: new Date(Date.now() + (14 * 60 + 40) * 60000 + 30000).toISOString() } }),
    action: { kind: 'button', label: 'Claim', onClick: jest.fn() },
  });
  expect(screen.getByTestId('player-row-status-detail')).toHaveTextContent('Clears in 14h 40m');
});

test("an action's helper tooltip keeps the button's own label as its accessible name", () => {
  renderRow({
    player: player(),
    action: { kind: 'button', label: 'Add free agent', onClick: jest.fn(), helper: 'Add this available player immediately.' },
  });

  expect(screen.getByRole('button', { name: 'Add free agent' })).toBeInTheDocument();
});

test('card variant renders the same row content in a stacked layout', () => {
  renderWithProviders(
    <PlayerRow
      player={player()}
      action={{ kind: 'button', label: 'Add free agent', onClick: jest.fn() }}
      variant="card"
    />,
  );

  expect(screen.getByTestId('player-row-card')).toBeInTheDocument();
  expect(within(screen.getByTestId('player-row-card')).getByRole('button', { name: 'Add free agent' })).toBeInTheDocument();
});

// Desktop Players table (2026-09-15 report): the full-size strip made the
// Weeks column 440px and pushed the Action column off the right edge of the
// page. The table row renders the dense strip; the mobile card keeps the
// full one, which scrolls inside the card.
// #1574: the identity line names the week's NFL opponent after the NFL team,
// "vs BUF" with no home/away marker (MyTeamSummary / Decision card
// convention), or the bye when there is none. Both variants.
describe.each([
  ['row', {}],
  ['card', { variant: 'card' }],
])('NFL opponent on the identity line (%s)', (_name, extra) => {
  const action = { kind: 'button', label: 'Add', onClick: jest.fn() };
  const render = (p) => (extra.variant === 'card'
    ? renderWithProviders(<PlayerRow player={p} action={action} {...extra} />)
    : renderRow({ player: p, action }));

  test('renders "vs OPP" after the team and no bye label', () => {
    render(player({ nfl_team: 'KC', nfl_opponent: 'BUF', bye_week: 6 }));
    expect(screen.getByText('vs BUF')).toBeInTheDocument();
    expect(screen.queryByText(/Bye/)).not.toBeInTheDocument();
  });

  test('renders the bye (with its week) when nfl_opponent is null', () => {
    render(player({ nfl_team: 'KC', nfl_opponent: null, bye_week: 6 }));
    expect(screen.getByText('Bye 6')).toBeInTheDocument();
    expect(screen.queryByText(/^vs /)).not.toBeInTheDocument();
  });

  test('renders neither when the opponent and bye are both unknown', () => {
    render(player({ nfl_team: 'KC', nfl_opponent: null, bye_week: null }));
    expect(screen.queryByText(/^vs /)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bye/)).not.toBeInTheDocument();
  });
});

test('hideOwnership renders one cell fewer than the default row', () => {
  const action = { kind: 'button', label: 'Add', onClick: jest.fn() };
  const cellCount = () => {
    const row = screen.getByTestId('player-row');
    return within(row).getAllByRole('cell').length + within(row).getAllByRole('rowheader').length;
  };
  const { unmount } = renderRow({ player: player({ ownership: 41 }), action });
  const full = cellCount();
  expect(screen.getByText('41%')).toBeInTheDocument();
  unmount();
  renderRow({ player: player({ ownership: null }), action, hideOwnership: true });
  expect(cellCount()).toBe(full - 1);
});

// #1778 (spec #1774): the Proj Wk cell reads the server's verdict, never a number.
test('a Position-baseline row reads "no history" in Proj Wk and shows no number', () => {
  renderRow({ player: player({ startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, projWeek: { week: 3, points: 15.37 } }) });

  const row = screen.getByTestId('player-row');
  expect(within(row).getByText('no history')).toBeInTheDocument();
  expect(row.textContent).not.toMatch(/15.4|15.37/);
});

test('the card variant reads "no history" too', () => {
  renderRow({ player: player({ startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, projWeek: { week: 3, points: 15.37 } }), variant: 'card' });

  const card = screen.getByTestId('player-row-card');
  expect(within(card).getByText('no history')).toBeInTheDocument();
  expect(card.textContent).not.toMatch(/15.4|15.37/);
});

test('an evidenced row keeps its Proj Wk number', () => {
  renderRow({ player: player() });

  expect(within(screen.getByTestId('player-row')).queryByText('no history')).not.toBeInTheDocument();
  expect(screen.getByText('22.4')).toBeInTheDocument();
});

test('an Unavailable projection week keeps its reason, not "no history"', () => {
  renderRow({ player: player({ startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, weeks: [], projWeek: { week: 3, reason: 'bye' } }) });

  expect(screen.getByText('on bye')).toBeInTheDocument();
  expect(screen.queryByText('no history')).not.toBeInTheDocument();
});

/* eslint-disable testing-library/no-node-access -- the Play-select look is asserted by its class and markup (.cursor, MUI roots), which have no role */
// ADR 0067 wave 3: `look` defaults to the dash row; the Waivers page passes "playselect".
const waiverPlayer = (overrides = {}) => ({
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

const claim = (extra = {}) => ({
  kind: 'button', label: 'Claim', ariaLabel: 'Claim Patrick Mahomes', onClick: () => {}, ...extra,
});

// #3099: the Watch checkbox is the house checkbox named for its player; the card shows the label "Watch" and the table does not.
const watch = (extra = {}) => ({ checked: false, disabled: false, onChange: () => {}, ...extra });

test('a Watch checkbox in the table row is named for its player, carries the Watch state, and adds a cell', () => {
  renderRow({ player: waiverPlayer({ watching: true }), watch: watch({ checked: true }) });
  expect(screen.getByRole('checkbox', { name: 'Watch Patrick Mahomes' })).toBeChecked();
  expect(screen.getByTestId('player-row').children).toHaveLength(9);
});

test('a Watch checkbox disabled while its request is in flight', () => {
  renderRow({ player: waiverPlayer(), watch: watch({ disabled: true }) });
  expect(screen.getByRole('checkbox', { name: 'Watch Patrick Mahomes' })).toBeDisabled();
});

test('the card shows the Watch checkbox with the visible label Watch, beside its action', () => {
  renderRow({ player: waiverPlayer(), variant: 'card', watch: watch(), action: claim() });
  const box = screen.getByRole('checkbox', { name: 'Watch Patrick Mahomes' });
  expect(box.closest('label')).toHaveTextContent('Watch');
  expect(screen.getByRole('button', { name: 'Claim Patrick Mahomes' })).toBeInTheDocument();
});

test('a row without watch has no Watch checkbox and its cell count stays 8', () => {
  renderRow({ player: waiverPlayer() });
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByTestId('player-row').children).toHaveLength(8);
});

test('a ghost Claim by default, the filled one only with action.fill', () => {
  const { unmount } = renderRow({ player: waiverPlayer(), action: claim() });
  expect(screen.getByRole('button', { name: 'Claim Patrick Mahomes' })).toHaveAttribute('data-variant', 'ghost');
  unmount();
  renderRow({ player: waiverPlayer(), action: claim({ fill: true }) });
  expect(screen.getByRole('button', { name: 'Claim Patrick Mahomes' })).toHaveAttribute('data-variant', 'fill');
});

test('a pending row names its helper as the button description, not its name', () => {
  renderRow({ player: waiverPlayer(), action: claim({ label: 'Claim #2', ariaLabel: 'Claim #2 Patrick Mahomes', helper: 'You already have a pending claim on this player.' }) });
  const button = screen.getByRole('button', { name: 'Claim #2 Patrick Mahomes' });
  expect(button).toHaveAccessibleDescription('You already have a pending claim on this player.');
});

test('the cursor is one .cursor row, Danger when urgent, and a row without it has none', () => {
  const { unmount } = renderRow({ player: waiverPlayer(), cursor: 'cursor' });
  expect(document.querySelectorAll('.cursor')).toHaveLength(1);
  expect(screen.getByTestId('player-row')).toHaveStyle({ borderColor: 'var(--ps-cursor)' });
  unmount();
  const view = renderRow({ player: waiverPlayer(), cursor: 'urgent' });
  expect(screen.getByTestId('player-row')).toHaveStyle({ borderColor: 'var(--ps-danger)' });
  view.unmount();
  renderRow({ player: waiverPlayer() });
  expect(document.querySelector('.cursor')).toBeNull();
});

test('an outlined Ink Upgrade badge with its week, an injury code, and Danger only under an hour', () => {
  const { unmount } = renderRow({ player: waiverPlayer() });
  expect(screen.getByTestId('player-row-upgrade')).toHaveTextContent('+2.4 Wk 5');
  expect(screen.getByTestId('player-row-upgrade')).toHaveStyle({ border: '2px solid var(--ps-ink)' });
  expect(document.querySelector('[data-status="Q"]')).not.toBeNull();
  expect(screen.getByTestId('player-row-status-detail')).toHaveStyle({ color: 'var(--ps-dim)' });
  unmount();
  renderRow({ player: waiverPlayer({ availability: { state: 'waivers', availableAt: new Date(Date.now() + 45 * 60000).toISOString() } }) });
  expect(screen.getByTestId('player-row-status-detail')).toHaveStyle({ color: 'var(--ps-danger)' });
});

test('the name is one button whose accessible name is the full name', () => {
  renderRow({ player: waiverPlayer({ name: 'Clyde Edwards-Helaire' }) });
  expect(screen.getByRole('button', { name: 'Clyde Edwards-Helaire' })).toBeInTheDocument();
});

test('the weeks are one labelled image', () => {
  renderRow({ player: waiverPlayer() });
  expect(screen.getByRole('img', { name: /Projected points by week, weeks 3 to 4: week 3 22.4, week 4 bye/ })).toBeInTheDocument();
});

test('card variant: the card is the cursor frame and its one action is the filled button', () => {
  renderWithProviders(
    <PlayerRow variant="card" cursor="cursor" player={waiverPlayer()} action={claim({ fill: true })} />,
  );
  const card = screen.getByTestId('player-row-card');
  expect(card).toHaveClass('cursor');
  expect(card).toHaveStyle({ border: '4px solid var(--ps-cursor)' });
  expect(within(card).getByRole('button', { name: 'Claim Patrick Mahomes' })).toHaveAttribute('data-variant', 'fill');
});

// #3169: the Upgrade's caption says what it replaces. The week is the row's own, so the badge reads "this week".
const upgradeOver = (overPlayer) => waiverPlayer({ upgrade: { points: 6.2, week: 3, overPlayer, slot: 'RB' } });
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
    renderVariant(variant, { player: waiverPlayer({ upgrade: { points: 0, week: 3, overPlayer: null, slot: 'RB' } }) });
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
  const { unmount } = renderRow({ player: waiverPlayer({ upgrade: null }) });
  expect(screen.getByTestId('player-row').children[4]).toBeEmptyDOMElement();
  unmount();
  renderRow({ player: waiverPlayer({ upgrade: { points: 0, week: 3, overPlayer: null, slot: 'RB' } }) });
  expect(screen.getByTestId('player-row').children[4]).toBeEmptyDOMElement();
});
/* eslint-enable testing-library/no-node-access */
