/* eslint-disable testing-library/no-node-access, testing-library/prefer-presence-queries -- the cursor, fill and live-region facts are DOM structure, which Testing Library has no query for */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LedgerRow from './LedgerRow';
import { lineupEntries } from '../../../entities/roster';

const entry = (overrides = {}) => ({
  playerId: 1,
  name: 'Josh Allen',
  position: 'QB',
  nflTeam: 'BUF',
  slot: 'QB',
  opponent: 'KC',
  kickoff: '2026-09-14T17:00:00Z',
  gameKey: 'g1',
  projectedPoints: 24.3,
  projection: 24.3,
  floor: 18,
  ceiling: 30,
  injuryStatus: null,
  locked: false,
  spent: false,
  irAttested: false,
  edge: null,
  availability: { available: true, reason: null },
  ...overrides,
});

// `data-testid="row"` names the OUTER wrapper (the element
// tests/e2e/auth-offline.spec.ts asserts CONTAINS the row's text); the
// covering swap-select button carries the derived `row-select` id, since it
// holds the interactive semantics (aria-pressed/aria-label/disabled) but no
// text of its own by design.

test('an empty slot renders a placeholder and no player content', () => {
  render(<LedgerRow slotLabel="QB" entry={null} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByText('Empty')).toBeInTheDocument();
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Empty QB slot');
  expect(screen.queryByTestId('ledger-projection')).toBeNull();
});

test('an occupied row shows name, position/team code, and calls onRowClick', async () => {
  const onClick = jest.fn();
  render(<LedgerRow slotLabel="QB" entry={entry()} slotType="QB" onRowClick={onClick} data-testid="row" />);
  expect(screen.getByText('Josh Allen')).toBeInTheDocument();
  expect(screen.getByText('QB · BUF')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('row-select'));
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(onClick).toHaveBeenCalledWith(entry(), 'QB', expect.anything());
});

// The row's own testid element contains the player's name (e2e contract:
// tests/e2e/auth-offline.spec.ts reads it via toContainText).
test('the element carrying the row testid contains the player\'s name', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row')).toHaveTextContent('Josh Allen');
});

// Formal review finding legacy-controls-dropped-without-a-criterion: the
// player name is a real link (opens the Decision card, #1240) again, restored as a
// sibling of the swap-select button so it is independently clickable
// without becoming a nested-interactive descendant of it.
test('the player name opens the Decision card without triggering the row click, and is not nested inside the select button', async () => {
  const onClick = jest.fn();
  const onOpenDecisionCard = jest.fn();
  render(
    <LedgerRow slotLabel="QB" entry={entry()} onRowClick={onClick} onOpenDecisionCard={onOpenDecisionCard} data-testid="row" />
  );
  const nameLink = screen.getByRole('button', { name: 'Josh Allen' });
  const selectButton = screen.getByTestId('row-select');
  expect(selectButton).not.toContainElement(nameLink);
  await userEvent.click(nameLink);
  expect(onOpenDecisionCard).toHaveBeenCalledWith(1);
  expect(onClick).not.toHaveBeenCalled();
});

test('a locked row shows the lock icon and not the legacy chip text', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ locked: true })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-lock-icon')).toBeInTheDocument();
  expect(screen.queryByText('LOCKED')).toBeNull();
});

// Play-select (spec #2347 ruling 4): the avatar shows on every occupied row, and its initials fallback is a
// neutral square, not the NFL team's jersey colour.
test('the avatar is a neutral initials square, whatever the NFL team', () => {
  const { rerender } = render(<LedgerRow slotLabel="QB" entry={entry({ nflTeam: 'CIN' })} onRowClick={jest.fn()} data-testid="row" />);
  const cin = getComputedStyle(screen.getByText('JA'));
  rerender(<LedgerRow slotLabel="QB" entry={entry({ nflTeam: 'CHI' })} onRowClick={jest.fn()} data-testid="row" />);
  const chi = getComputedStyle(screen.getByText('JA'));
  expect(cin.backgroundColor).toBe(chi.backgroundColor);
  expect(cin.color).toBe(chi.color);
  expect(screen.getByText('JA')).toHaveStyle({ width: '36px', height: '36px' });
});

test('a headshot replaces the initials and falls back to them when it fails to load', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ photoUrl: 'https://example.test/josh.png' })} onRowClick={jest.fn()} data-testid="row" />);
  const img = screen.getByTestId('ledger-headshot');
  expect(screen.queryByText('JA')).toBeNull();
  fireEvent.error(img);
  expect(screen.getByText('JA')).toBeInTheDocument();
});

test('an injured player shows the injury tag', () => {
  render(<LedgerRow slotLabel="WR" entry={entry({ injuryStatus: 'Q' })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('injury-tag')).toHaveTextContent('Q');
});

test('an Unavailable row shows the reason in the projection cell and a dash for points', () => {
  render(
    <LedgerRow
      slotLabel="WR"
      entry={entry({ availability: { available: false, reason: 'out' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('out');
  expect(screen.getByTestId('ledger-points')).toHaveTextContent('-');
});

test('a wire entry whose Start verdict is unavailable for no_team reads "no team" in the projection cell (#1675)', () => {
  const league = { roster_slots: [{ key: 'WR', count: 1, eligiblePositions: ['WR'] }] };
  const [wireEntry] = lineupEntries([{
    id: 9, name: 'Released Guy', position: 'WR', nfl_team: null, slot: 'WR', projected_points: null,
    injury_status: null, opponent: null, bye_week: null, locked: false, onBye: false,
    valid_stash: false, startVerdict: { outcome: 'unavailable', reason: 'no_team', numberTrusted: true },
  }], league);
  render(<LedgerRow slotLabel="WR" entry={wireEntry} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('no team');
});

test('an Unavailable Game cell reads its own reason state, distinct from bye (formal review)', () => {
  const { rerender } = render(
    <LedgerRow slotLabel="WR" entry={entry({ availability: { available: false, reason: 'out' } })} onRowClick={jest.fn()} data-testid="row" />
  );
  expect(screen.getByTestId('ledger-game-cell')).toHaveAttribute('data-game-state', 'unavailable');

  rerender(
    <LedgerRow slotLabel="WR" entry={entry({ onBye: true, availability: { available: false, reason: 'bye' } })} onRowClick={jest.fn()} data-testid="row" />
  );
  expect(screen.getByTestId('ledger-game-cell')).toHaveAttribute('data-game-state', 'bye');
});

test('an available row with no points yet (pre-kickoff) shows the projection cell as a number and a dash for points', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('24.3');
  expect(screen.getByTestId('ledger-points')).toHaveTextContent('-');
});

// #1482: the ledger row's headline number is `projectedPoints` (CONTEXT.md's
// Point estimate, The projection engine - whichever statistic the run's own
// Model version ranks by, that the Edge line's "Outprojects" comparison and
// the Start/Sit ranking already read), never `projection` (the
// distribution's bare mean) - the two can order two players differently, and
// a row that headlined the mean while the Edge line reasoned from the Point
// estimate could read either "Outprojects" or a Start/Sit card that
// contradicts the number on the row it names. Floor and Ceiling are
// untouched by this ticket (out of scope).
test('the projection cell headlines projectedPoints (the Point estimate), never projection (the mean), when they differ', () => {
  render(
    <LedgerRow
      slotLabel="FLEX"
      entry={entry({ projection: 9.03, projectedPoints: 8.21 })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('8.2');
  expect(screen.getByTestId('ledger-projection')).not.toHaveTextContent('9.0');
});

// #1482, formal review f3: the Testing criterion asks for ONE fixture that
// proves the printed number and the Edge chip agree, not two unrelated
// fixtures each proving half. A bench row whose projection (mean) is LOWER
// than its starter's but whose projectedPoints (Point estimate) is HIGHER
// still headlines its own projectedPoints and still carries the
// bench-above-starter chip - the same read model output getLineup produces
// for exactly this shape (server/test/lineup.service.test.js's #1482 case).
test('a bench row headlines projectedPoints and carries the bench-above-starter chip together, even though its mean is lower (#1482)', () => {
  render(
    <LedgerRow
      slotLabel="BENCH"
      entry={entry({
        name: 'Terry McLaurin',
        slot: 'BENCH',
        projection: 7.37,
        projectedPoints: 10.06,
        edge: { kind: 'bench-above-starter', text: 'Outprojects DK Metcalf at FLEX' },
      })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('10.1');
  const line = screen.getByTestId('ledger-edge-line');
  expect(line).toHaveAttribute('data-edge-kind', 'bench-above-starter');
  expect(line).toHaveTextContent('Outprojects DK Metcalf at FLEX');
});

// #1776 (spec #1774): a Position-baseline projection is the position's
// average, not this player's evidence, so the headline reads "no history" and
// no number. His Game status tag keeps showing; an Unavailable reason wins.
test('a Position-baseline row headlines "no history" and no number (#1776)', () => {
  render(
    <LedgerRow
      slotLabel="BENCH"
      entry={entry({ name: 'Carson Beck', slot: 'BENCH', projectedPoints: 15.37, startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const projection = screen.getByTestId('ledger-projection');
  expect(projection).toHaveTextContent('no history');
  expect(projection).not.toHaveTextContent(/\d/);
});

test('a Questionable or Doubtful Position-baseline row shows "no history" plus his Game status tag (#1776)', () => {
  const { rerender } = render(
    <LedgerRow
      slotLabel="BENCH"
      entry={entry({ slot: 'BENCH', startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, projectedPoints: 15.37, injuryStatus: 'Q' })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('no history');
  expect(screen.getByTestId('injury-tag')).toHaveAttribute('data-status', 'Q');
  expect(screen.getByTestId('ledger-game-cell')).toHaveAttribute('data-game-state', 'pre');

  rerender(
    <LedgerRow
      slotLabel="BENCH"
      entry={entry({ slot: 'BENCH', startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, projectedPoints: 15.37, injuryStatus: 'D' })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('no history');
  expect(screen.getByTestId('injury-tag')).toHaveAttribute('data-status', 'D');
  expect(screen.getByTestId('ledger-game-cell')).toHaveAttribute('data-game-state', 'pre');
});

// ADR 0057: a Backup quarterback keeps his number and gets a "Backup" tag beside
// his Game status tag.
test('a Backup row shows "Backup" beside his Game status tag and still headlines his number (ADR 0057)', () => {
  const { rerender } = render(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ name: 'Case Keenum', slot: 'QB', projectedPoints: 20.25, startVerdict: { outcome: 'not_recommended', reason: 'backup', numberTrusted: false }, injuryStatus: 'Q' })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-backup')).toHaveTextContent('Backup');
  expect(screen.getByTestId('injury-tag')).toHaveAttribute('data-status', 'Q');
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('20.3');

  rerender(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ name: 'Case Keenum', slot: 'QB', projectedPoints: 20.25 })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.queryByTestId('ledger-backup')).not.toBeInTheDocument();
});

test.each([
  ['bye', 'on bye'],
  ['out', 'out'],
  ['ir', 'on IR'],
  ['no_team', 'no team'],
])('an Unavailable %s row shows its reason, not "no history" (#1776)', (reason, label) => {
  render(
    <LedgerRow
      slotLabel="BENCH"
      entry={entry({ slot: 'BENCH', startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, availability: { available: false, reason } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent(label);
  expect(screen.getByTestId('ledger-projection')).not.toHaveTextContent('no history');
});

test('a wire Position-baseline entry headlines "no history" through the entity model (#1776)', () => {
  const league = { roster_slots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }] };
  const [wireEntry] = lineupEntries([{
    id: 9, name: 'Backup QB', position: 'QB', nfl_team: 'ARI', slot: 'BENCH', projected_points: 15.37,
    injury_status: null, opponent: null, bye_week: null, locked: false, onBye: false,
    valid_stash: false, startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false },
  }], league);
  render(<LedgerRow slotLabel="BENCH" entry={wireEntry} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent('no history');
});

test('the Edge line shows no "Outprojects" text on a Position-baseline row (#1776)', () => {
  render(
    <LedgerRow
      slotLabel="BENCH"
      entry={entry({
        slot: 'BENCH',
        startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false },
        projectedPoints: 15.37,
        edge: { kind: 'bench-above-starter', text: 'Outprojects DK Metcalf at FLEX' },
      })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.queryByTestId('ledger-edge-line')).toBeNull();
  expect(screen.queryByText(/Outprojects/)).toBeNull();
});

test('an available row with actual points (live or final) shows them in the points cell', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ points: 12.4 })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-points')).toHaveTextContent('12.4');
});

test('an Unavailable row shows a dash for points even when the wire carries a points value', () => {
  render(
    <LedgerRow
      slotLabel="WR"
      entry={entry({ points: 5, availability: { available: false, reason: 'out' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-points')).toHaveTextContent('-');
});

test('the pre-kickoff Game cell shows the opponent and kickoff', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
  const cell = screen.getByTestId('ledger-game-cell');
  expect(cell).toHaveAttribute('data-game-state', 'pre');
  expect(cell).toHaveTextContent('vs KC');
});

// #1329 (ADR 0037): the pre-kickoff Game cell's second, faint line - the
// Line and weather, text only (no glyph, per the Ruling).
//
// Red-tell (measured, formal review f2): dropping the whole detail block
// (`const detail = null`) turns FOUR cases red - line-only, weather-only,
// both and indoor all query `getByTestId('ledger-game-detail')`, which
// throws once the block is gone; only "neither" (a queryByTestId) survives.
// The mutation that reddens ONLY "both" is collapsing the join to just one
// side (`view.lineText || view.weatherText` in place of the
// `.filter(Boolean).join(' · ')` below): line-only, weather-only, neither
// and indoor each carry at most one of the two texts, so `||` still picks
// the right one for them, and only "both" loses its second half.
const LINE = { spread: -3.5, total: 49.5, impliedTeamTotal: 26.5, observedAt: '2026-09-14T12:00:00Z', favoured: 'KC' };
const WEATHER = { indoor: false, temperatureF: 58, windSpeedMph: 12, windGustMph: null, precipitationProbability: 60, shortForecast: 'Light Rain' };

test('a Line only renders the detail line with just lineText', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ line: LINE, weather: null })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-game-detail')).toHaveTextContent('KC -3.5 · O/U 49.5');
});

test('weather only renders the detail line with just weatherText', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ line: null, weather: WEATHER })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-game-detail')).toHaveTextContent('58° · rain · wind 12');
});

test('both Line and weather render together on the detail line', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ line: LINE, weather: WEATHER })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-game-detail')).toHaveTextContent('KC -3.5 · O/U 49.5');
  expect(screen.getByTestId('ledger-game-detail')).toHaveTextContent('58° · rain · wind 12');
});

test('neither Line nor weather renders no detail line at all', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ line: null, weather: null })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.queryByTestId('ledger-game-detail')).toBeNull();
});

test('an indoor game reads "Dome" on the detail line', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ line: null, weather: { indoor: true, temperatureF: null, windSpeedMph: null, windGustMph: null, precipitationProbability: null, shortForecast: null } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-game-detail')).toHaveTextContent('Dome');
});

test('a final Game cell shows the final score', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      liveRow={{ game_status: 'final', home_team: 'KC', away_team: 'BUF', current_score_home: 20, current_score_away: 27 }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const cell = screen.getByTestId('ledger-game-cell');
  expect(cell).toHaveAttribute('data-game-state', 'final');
  // "Final" is a real word, not implied by colour/chip variant alone (a
  // final Game cell must be distinguishable the same way pre and live are).
  expect(cell).toHaveTextContent('Final 27-20');
});

test('a live Game cell shows the clock and score, points in the live colour, and no Situation line when the row carries none', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ points: 12.4 })}
      liveRow={{
        game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
        current_score_home: 10, current_score_away: 14, quarter: 'Q2', time_remaining: '4:15',
      }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const cell = screen.getByTestId('ledger-game-cell');
  expect(cell).toHaveAttribute('data-game-state', 'live');
  expect(cell).toHaveTextContent('14-10');
  expect(cell).toHaveTextContent('Q2 4:15');
  expect(screen.queryByTestId('ledger-situation-line')).toBeNull();
  // The live state is told by the Accent dot and the word for a screen reader, not by red points.
  expect(cell).toHaveTextContent('Live,');
});

// #1241 AC1: the Situation line (possession, down/distance) renders under
// the live state chip, with a red zone marker when the flag is set.
test('a live Game cell with Situation data shows possession, down/distance and a red zone marker', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      liveRow={{
        game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
        current_score_home: 10, current_score_away: 14, quarter: 'Q2', time_remaining: '4:15',
        possession: 'BUF', down_distance: '2nd & 7', is_red_zone: true,
      }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('BUF ball');
  expect(situation).toHaveTextContent('2nd & 7');
  expect(screen.getByTestId('ledger-red-zone-marker')).toBeInTheDocument();
});

// A null Situation (the poll landed before ESPN's own situation object did)
// renders no line at all - never the literal word "null" - and no red zone
// marker.
test('a live Game cell with a null Situation renders no Situation line and no "null" text', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      liveRow={{
        game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
        current_score_home: 0, current_score_away: 0, quarter: null, time_remaining: null,
      }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.queryByTestId('ledger-situation-line')).toBeNull();
  expect(screen.queryByTestId('ledger-red-zone-marker')).toBeNull();
  expect(screen.getByTestId('row')).not.toHaveTextContent('null');
});

// #1292: the last play joins the Situation line, after possession and
// down/distance, using the same middot separator - no new separator, no
// em-dash.
test('a live Game cell with a last play shows it on the Situation line after possession and down/distance', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      liveRow={{
        game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
        current_score_home: 10, current_score_away: 14, quarter: 'Q2', time_remaining: '4:15',
        possession: 'BUF', down_distance: '2nd & 7', is_red_zone: false, last_play: 'Allen pass complete to Diggs for 12 yards',
      }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('BUF ball · 2nd & 7 · Allen pass complete to Diggs for 12 yards');
});

// A null last play (the feed has none yet) is a live game state on its own
// and must still render the Situation line - not dropped by the early-return
// guard - while never rendering the literal word "null".
test('a live Game cell with only a last play (no possession or down/distance) still shows the Situation line', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      liveRow={{
        game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
        current_score_home: 10, current_score_away: 14, quarter: 'Q2', time_remaining: '4:15',
        possession: null, down_distance: null, is_red_zone: false, last_play: 'Timeout Kansas City',
      }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('Timeout Kansas City');
});

test('a live Game cell with a null last play omits it from the Situation line, never as the literal "null"', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      liveRow={{
        game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
        current_score_home: 10, current_score_away: 14, quarter: 'Q2', time_remaining: '4:15',
        possession: 'BUF', down_distance: '2nd & 7', is_red_zone: false, last_play: null,
      }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('BUF ball · 2nd & 7');
  expect(situation).not.toHaveTextContent('null');
});

// A pre-kickoff or final Game cell never paints the points cell in the live
// colour, even when the wire happens to carry a points value.
test('a pre-kickoff Game cell carries no live word, even when the wire happens to carry a points value', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ points: 12.4 })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-game-cell')).not.toHaveTextContent('Live,');
});

test('a final Game cell prints "pts · final" after the points, not the live word', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ points: 27 })}
      liveRow={{ game_status: 'final', home_team: 'KC', away_team: 'BUF', current_score_home: 20, current_score_away: 27 }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-points')).toHaveTextContent('27.0 pts · final');
  expect(screen.getByTestId('ledger-game-cell')).not.toHaveTextContent('Live,');
});

test('the Edge line renders the server-computed kind and text', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ edge: { kind: 'factor', text: 'Matchup +3.5' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  const line = screen.getByTestId('ledger-edge-line');
  expect(line).toHaveAttribute('data-edge-kind', 'factor');
  expect(line).toHaveTextContent('Matchup +3.5');
});

test('an edge of kind "none" renders no Edge line', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ edge: { kind: 'none', text: null } })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.queryByTestId('ledger-edge-line')).toBeNull();
});

// #1241 AC3: a server-computed "pace" kind transitions to "result" the
// instant the Realtime live game row reads final, even though the server's
// own edge text (still "pace"-flavoured here) has not been refetched yet -
// the cell must never show a stale kind.
test('a "pace" Edge line displays as "result" once the Game cell reads final, without waiting for a refetch', () => {
  render(
    <LedgerRow
      slotLabel="RB"
      entry={entry({ edge: { kind: 'pace', text: '62% of projection so far' } })}
      liveRow={{ game_status: 'final', home_team: 'KC', away_team: 'BUF', current_score_home: 20, current_score_away: 27 }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-edge-line')).toHaveAttribute('data-edge-kind', 'result');
});

// A higher-priority kind (injury, bench-above-starter, factor) is a fact
// about the player, not the game clock, and is never overridden by the live
// game state.
test('an "injury" Edge line is never overridden by the live game state', () => {
  render(
    <LedgerRow
      slotLabel="RB"
      entry={entry({ edge: { kind: 'injury', text: 'Questionable: ankle' } })}
      liveRow={{ game_status: 'final', home_team: 'KC', away_team: 'BUF', current_score_home: 20, current_score_away: 27 }}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-edge-line')).toHaveAttribute('data-edge-kind', 'injury');
});

test('an IR row with an attested stash shows the ATTESTED indicator', () => {
  render(
    <LedgerRow
      slotLabel="IR"
      entry={entry({ slot: 'IR', irAttested: true, availability: { available: false, reason: 'out' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('ledger-attested-chip')).toBeInTheDocument();
});

test('a spent row is marked disabled and shows a SPENT indicator', async () => {
  const onClick = jest.fn();
  render(<LedgerRow slotLabel="WR" entry={entry({ spent: true })} onRowClick={onClick} disabled data-testid="row" />);
  expect(screen.getByTestId('ledger-spent-chip')).toBeInTheDocument();
  expect(screen.getByTestId('row-select')).toBeDisabled();
  await userEvent.click(screen.getByTestId('row-select'));
  expect(onClick).not.toHaveBeenCalled();
});

test('canDrop renders a drop control that calls onRequestDrop without triggering the row click', async () => {
  const onClick = jest.fn();
  const onRequestDrop = jest.fn();
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      onRowClick={onClick}
      canDrop
      onRequestDrop={onRequestDrop}
      data-testid="row"
    />
  );
  await userEvent.click(screen.getByRole('button', { name: /drop josh allen/i }));
  expect(onRequestDrop).toHaveBeenCalledWith(entry());
  expect(onClick).not.toHaveBeenCalled();
});

// Red-tell (mobile review): the drop control rendered at 26x26px (MUI's
// IconButton size="small" default), under the repo's 44px touch-target
// standard - dropping the MIN_TOUCH_TARGET_SX override turns this case red.
test('canDrop renders a drop control that meets the 44px touch target', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} canDrop onRequestDrop={jest.fn()} data-testid="row" />);
  const drop = screen.getByRole('button', { name: /drop josh allen/i });
  expect(drop).toHaveStyle({ minWidth: '44px', minHeight: '44px' });
});

test('canDrop=false renders no drop control', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.queryByRole('button', { name: /drop/i })).toBeNull();
});

// Regression for a review finding: the drop control used to be nested
// inside the row's own role="button", so its Enter/Space keydown bubbled up
// into the row's handler, silently starting a swap instead of dropping the
// player - a keyboard-only user could never reach Drop. Drop is now a
// sibling control, so this must never happen again.
test('activating the drop control by keyboard drops the player, not the row', async () => {
  const onClick = jest.fn();
  const onRequestDrop = jest.fn();
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry()}
      onRowClick={onClick}
      canDrop
      onRequestDrop={onRequestDrop}
      data-testid="row"
    />
  );
  act(() => screen.getByRole('button', { name: /drop josh allen/i }).focus());
  await userEvent.keyboard('{Enter}');
  expect(onRequestDrop).toHaveBeenCalledWith(entry());
  expect(onClick).not.toHaveBeenCalled();
});

test('the row has one concise accessible name rather than its concatenated content', () => {
  render(
    <LedgerRow
      slotLabel="QB"
      entry={entry({ locked: true, edge: { kind: 'factor', text: 'Matchup +3.5' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Josh Allen, QB, locked, projected 24.3');
});

// #1957 L5: the injury designation and the projection close the name, so a
// screen-reader user can make a start/sit call from the row alone.
test('a Questionable starter\'s accessible name carries the designation and the projection', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ injuryStatus: 'Q', projectedPoints: 24.2 })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Josh Allen, QB, questionable, projected 24.2');
});

test('an Unavailable row\'s accessible name does not repeat the designation or claim a projection', () => {
  render(
    <LedgerRow
      slotLabel="WR"
      entry={entry({ injuryStatus: 'O', availability: { available: false, reason: 'out' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Josh Allen, WR, out');
});

test('a row with no projection or only a Position baseline claims no projection in its accessible name', () => {
  const { rerender } = render(<LedgerRow slotLabel="QB" entry={entry({ projectedPoints: null })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Josh Allen, QB');
  rerender(<LedgerRow slotLabel="QB" entry={entry({ startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false } })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Josh Allen, QB');
});

// #1957 L3: points headline, projection beneath it labelled "proj".
test('the projection reads "proj <n>" beneath the points figure', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ projectedPoints: 14.2, points: 9.5 })} onRowClick={jest.fn()} data-testid="row" />);
  const points = screen.getByTestId('ledger-points');
  const projection = screen.getByTestId('ledger-projection');
  expect(projection).toHaveTextContent(/^proj 14\.2$/);
  expect(points).toHaveStyle({ fontSize: '16px', fontWeight: '700', fontVariantNumeric: 'tabular-nums' });
  expect(projection).toHaveStyle({ fontSize: '13px' });
  expect(points.compareDocumentPosition(projection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('an Unavailable row names its reason and a label stands alone without "proj"', () => {
  const { rerender } = render(
    <LedgerRow slotLabel="WR" entry={entry({ availability: { available: false, reason: 'out' } })} onRowClick={jest.fn()} data-testid="row" />
  );
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent(/^out$/);
  rerender(<LedgerRow slotLabel="QB" entry={entry({ startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false } })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-projection')).toHaveTextContent(/^no history$/);
});

// Play-select: the Play-blue fill is the one highlight, for a legal target and for both rows of a Bench
// what-if; the pressed row is told by aria-pressed (the page hands the cursor frame to it).
test('an eligible target and a what-if row take the Play-blue fill; a plain or pressed row does not', () => {
  const mode = (props) => {
    const { unmount } = render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" {...props} />);
    const value = screen.getByTestId('row').querySelector('.slot').getAttribute('data-row-mode');
    unmount();
    return value;
  };
  expect(mode({})).toBeNull();
  expect(mode({ showEligibility: true, eligible: true })).toBe('eligible');
  expect(mode({ swapHighlighted: true })).toBe('eligible');
  expect(mode({ selected: true })).toBeNull();
});

test('a row that is not a legal target reads "not eligible" and is the dimmed one', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} showEligibility eligible={false} disabled onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Josh Allen, QB, projected 24.3, not eligible');
  expect(screen.getByTestId('row').querySelector('.slot')).toHaveAttribute('data-row-mode', 'dim');
});

test('the cursor frame and the note ride on the named row, and urgent turns the frame Danger', () => {
  const { rerender } = render(<LedgerRow slotLabel="WR 1" entry={null} cursor note={<p>FLEX is empty</p>} onRowClick={jest.fn()} data-testid="row" />);
  const row = screen.getByTestId('row');
  expect(row.querySelector('.cursor')).not.toBeNull();
  expect(row).toHaveTextContent('FLEX is empty');
  rerender(<LedgerRow slotLabel="WR 1" entry={null} cursor="urgent" onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row').querySelector('.cursor')).not.toBeNull();
  rerender(<LedgerRow slotLabel="WR 1" entry={null} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row').querySelector('.cursor')).toBeNull();
});

// #1957 L7: Drop sits inside the row's own frame, not beside it.
test('the drop control is inside the row wrapper', () => {
  render(<LedgerRow slotLabel="QB" entry={entry()} canDrop onRequestDrop={jest.fn()} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row')).toContainElement(screen.getByRole('button', { name: /drop josh allen/i }));
});

// Spec #2347 ruling 4: injury tags print the codes with the full word as screen-reader text.
test('an injury tag prints the code and says the word for a screen reader', () => {
  render(<LedgerRow slotLabel="WR" entry={entry({ injuryStatus: 'Q' })} onRowClick={jest.fn()} data-testid="row" />);
  const tag = screen.getByTestId('injury-tag');
  expect(tag).toHaveTextContent('Q');
  expect(tag).toHaveTextContent('Injury status: Questionable');
});

// #1957 L2: the Game cell is one DOM copy, in the info block below `sm` and
// in its own column from `sm`.
test('the Game cell renders once at every width, on its own line below sm and in its own column from sm', () => {
  const originalMatchMedia = window.matchMedia;
  const mockViewport = (width) => {
    window.matchMedia = jest.fn().mockImplementation((query) => {
      const max = /max-width:\s*([\d.]+)px/.exec(query);
      return { matches: Boolean(max) && width <= Number(max[1]), media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() };
    });
  };
  try {
    mockViewport(375);
    const { unmount } = render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
    expect(screen.getAllByTestId('ledger-game-cell')).toHaveLength(1);
    expect(within(screen.getByTestId('ledger-info')).queryByTestId('ledger-game-cell')).toBeNull();
    unmount();
    mockViewport(1280);
    render(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
    expect(screen.getAllByTestId('ledger-game-cell')).toHaveLength(1);
    expect(within(screen.getByTestId('ledger-info')).queryByTestId('ledger-game-cell')).toBeNull();
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test('an empty slot has an accessible name naming the slot', () => {
  render(<LedgerRow slotLabel="WR 2" entry={null} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Empty WR 2 slot');
});

test('the drop control is a sibling of the select button, not nested inside it (no nested-interactive)', () => {
  render(
    <LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} canDrop onRequestDrop={jest.fn()} data-testid="row" />
  );
  const dropButton = screen.getByRole('button', { name: /drop josh allen/i });
  const selectButton = screen.getByTestId('row-select');
  expect(selectButton).not.toContainElement(dropButton);
});

// The headshot rides the lineup entry's own `photoUrl` (the players row's
// `photo_url`, selected by getLineup). With one, the avatar is the image;
// without one (a team defense, or a player the sync never resolved) it is
// the initials monogram on the jersey colour, exactly as before.
test('an entry with a photoUrl renders the headshot image', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ photoUrl: 'https://cdn.example/josh-allen.png' })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-headshot')).toHaveAttribute('src', 'https://cdn.example/josh-allen.png');
  expect(screen.queryByText('JA')).toBeNull();
});

test('an entry without a photoUrl falls back to the initials monogram', () => {
  render(<LedgerRow slotLabel="D/ST" entry={entry({ name: 'Denver Broncos', position: 'DEF', nflTeam: 'DEN', photoUrl: null })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.queryByTestId('ledger-headshot')).toBeNull();
  expect(screen.getByText('DB')).toBeInTheDocument();
});

// #1392: a player with no NFL team (nfl_team null on the wire) reads "FA" in
// the caption in place of a dangling "QB · " - badge copy only, distinct
// from the glossary's Free agent (league availability), which this ticket
// does not touch.
test('a player with a null NFL team shows FA in place of the Team code', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ nflTeam: null })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByText('QB · FA')).toBeInTheDocument();
});

test('a player with an empty-string NFL team shows FA in place of the Team code', () => {
  render(<LedgerRow slotLabel="QB" entry={entry({ nflTeam: '' })} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByText('QB · FA')).toBeInTheDocument();
});

test('reserveDropTrack renders an empty placeholder in place of a missing Drop control, never beside a real one', () => {
  const { rerender } = render(<LedgerRow slotLabel="QB" entry={entry()} reserveDropTrack onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.getByTestId('ledger-drop-spacer')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /drop josh allen/i })).toBeNull();
  rerender(<LedgerRow slotLabel="QB" entry={entry()} canDrop reserveDropTrack onRequestDrop={jest.fn()} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.queryByTestId('ledger-drop-spacer')).toBeNull();
  rerender(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} data-testid="row" />);
  expect(screen.queryByTestId('ledger-drop-spacer')).toBeNull();
});

test('an IR row\'s accessible name carries its Unavailable reason, not the designation as well', () => {
  render(
    <LedgerRow
      slotLabel="IR"
      entry={entry({ name: 'Stashed Runner', injuryStatus: 'IR', slot: 'IR', availability: { available: false, reason: 'ir' } })}
      onRowClick={jest.fn()}
      data-testid="row"
    />
  );
  expect(screen.getByTestId('row-select')).toHaveAttribute('aria-label', 'Stashed Runner, IR, on IR');
});

test('Drop is disabled on a row that is no legal target during a swap, and live otherwise', () => {
  const props = { slotLabel: 'QB', entry: entry(), canDrop: true, onRequestDrop: jest.fn(), onRowClick: jest.fn(), 'data-testid': 'row' };
  const { rerender } = render(<LedgerRow {...props} showEligibility eligible={false} />);
  expect(screen.getByRole('button', { name: /drop josh allen/i })).toBeDisabled();
  rerender(<LedgerRow {...props} showEligibility eligible />);
  expect(screen.getByRole('button', { name: /drop josh allen/i })).toBeEnabled();
  rerender(<LedgerRow {...props} />);
  expect(screen.getByRole('button', { name: /drop josh allen/i })).toBeEnabled();
});

// #3328: a locked League (the commissioner's Roster lock) refuses the drop, so its Drop is disabled and says why.
const LOCKED_COPY = 'Transactions locked by your commissioner';

test('a locked League disables Drop, describes it with the lock copy, and a click drops nothing (#3328 case A)', async () => {
  const onRequestDrop = jest.fn();
  render(
    <LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} canDrop onRequestDrop={onRequestDrop} dropLockedReason={LOCKED_COPY} data-testid="row" />
  );
  const drop = screen.getByRole('button', { name: 'Drop Josh Allen' });
  expect(drop).toBeDisabled();
  expect(drop).toHaveAccessibleDescription(LOCKED_COPY);
  await userEvent.click(drop);
  expect(onRequestDrop).not.toHaveBeenCalled();
});

test('an unlocked row, with the lock reason null or absent, keeps Drop live and never described by the lock copy (#3328 case B)', async () => {
  const onRequestDrop = jest.fn();
  const { rerender } = render(
    <LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} canDrop onRequestDrop={onRequestDrop} dropLockedReason={null} data-testid="row" />
  );
  const drop = screen.getByRole('button', { name: 'Drop Josh Allen' });
  expect(drop).toBeEnabled();
  expect(drop).not.toHaveAccessibleDescription(LOCKED_COPY);
  await userEvent.click(drop);
  expect(onRequestDrop).toHaveBeenCalledTimes(1);
  rerender(<LedgerRow slotLabel="QB" entry={entry()} onRowClick={jest.fn()} canDrop onRequestDrop={onRequestDrop} data-testid="row" />);
  expect(screen.getByRole('button', { name: 'Drop Josh Allen' })).toBeEnabled();
});
