import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import VersusPanel from './VersusPanel';

// The model is the matchup-preview widget's (useMatchupPreview), handed in as plain data: the page
// reads it once and gives it to this view, so the view is pinned without a network.
const side = (overrides = {}) => ({
  name: 'Darkness Falls',
  avatarUrl: null,
  avatarStaticUrl: null,
  projected: { loading: false, value: '112.4' },
  score: null,
  expectedFinal: null,
  playersRemaining: null,
  ...overrides,
});

const game = (overrides = {}) => ({
  hasStarted: false,
  chipLabel: 'Scheduled',
  winProbability: null,
  projectedWinProbability: { viewerPct: 61 },
  projectedMargin: 'Projected margin · Darkness Falls by 7.6',
  kickoffLabel: 'Sun 12:00 PM',
  isLive: false,
  ...overrides,
});

const model = (overrides = {}) => ({
  week: 7,
  status: 'ready',
  busy: false,
  matchupId: 55,
  viewer: side(),
  opponent: side({ name: 'Sunday Scaries', projected: { loading: false, value: '104.8' } }),
  game: game(),
  narrative: null,
  refetch: jest.fn(),
  ...overrides,
});

const live = (overrides = {}) => model({
  viewer: side({
    score: '61.0', expectedFinal: '112.4', playersRemaining: 7,
  }),
  opponent: side({
    name: 'Sunday Scaries', score: '58.9', expectedFinal: '104.8', playersRemaining: 9,
  }),
  game: game({
    hasStarted: true, chipLabel: 'LIVE', isLive: true, projectedWinProbability: null, winProbability: { viewerPct: 64 }, projectedMargin: null, kickoffLabel: null,
  }),
  ...overrides,
});

const renderPanel = (props) => renderWithProviders(<VersusPanel leagueId={1} {...props} />);
// A rerender replaces the whole tree, so the router goes in the element itself.
const panel = (props) => (
  <MemoryRouter useTransitions={false}>
    <VersusPanel leagueId={1} {...props} />
  </MemoryRouter>
);

describe('VersusPanel last week postgame', () => {
  test('before kickoff it shows a Last week label and the postgame under the preview line', () => {
    renderPanel({ model: model({ narrative: 'A close one.', lastWeek: { narrative: 'A rout.' } }) });
    const line = screen.getByTestId('matchup-postgame-narrative');
    expect(line).toHaveTextContent('Last week');
    expect(line).toHaveTextContent('A rout.');
    expect(screen.getByTestId('matchup-preview-narrative')).toHaveTextContent('A close one.');
  });

  test('once the week has kicked off the postgame is gone', () => {
    renderPanel({ model: live({ lastWeek: { narrative: 'A rout.' } }) });
    expect(screen.queryByTestId('matchup-postgame-narrative')).not.toBeInTheDocument();
  });

  test('without a postgame nothing renders, label included', () => {
    renderPanel({ model: model({ lastWeek: null }) });
    expect(screen.queryByTestId('matchup-postgame-narrative')).not.toBeInTheDocument();
    expect(screen.queryByText('Last week')).not.toBeInTheDocument();
  });
});

describe('VersusPanel narratives are labelled and clamped', () => {
  test('the preview opens with a Preview lead-in and the postgame with Last week', () => {
    renderPanel({ model: model({ narrative: 'A close one.', lastWeek: { narrative: 'A rout.' } }) });
    expect(screen.getByTestId('matchup-preview-narrative')).toHaveTextContent(/^Preview A close one\.$/);
    expect(screen.getByTestId('matchup-postgame-narrative')).toHaveTextContent(/^Last week A rout\.$/);
    // Nothing overflows in jsdom, so a paragraph that fits its three lines shows no toggle.
    expect(screen.queryByRole('button', { name: /Read more/ })).not.toBeInTheDocument();
  });

  test('a paragraph that overflows its three lines offers a toggle named for it, and opening it reads Show less', async () => {
    // jsdom has no layout: report every paragraph as taller than its clamp so the overflow path runs.
    const spy = jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200);
    try {
      renderPanel({ model: model({ narrative: 'A close one.', lastWeek: { narrative: 'A rout.' } }) });
      expect(screen.getByRole('button', { name: 'Read more of last week' })).toHaveAttribute('aria-expanded', 'false');
      const preview = screen.getByRole('button', { name: 'Read more of the preview' });
      await userEvent.click(preview);
      expect(screen.getByRole('button', { name: 'Show less of the preview' })).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('matchup-preview-toggle')).toHaveTextContent('Show less');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('VersusPanel before kickoff', () => {
  test('is a framed versus panel: both names, projected figures under a Proj label, the odds bar and the margin', () => {
    renderPanel({ model: model() });

    const card = screen.getByTestId('matchup-preview');
    expect(within(card).getByRole('heading', { level: 2, name: 'Week 7 Matchup' })).toBeInTheDocument();
    expect(within(card).getByText('Scheduled')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-figure-viewer')).toHaveTextContent('112.4');
    expect(screen.getByTestId('matchup-figure-opponent')).toHaveTextContent('104.8');
    expect(within(card).getAllByText('Proj')).toHaveLength(2);
    expect(within(card).getByRole('img', { name: 'Darkness Falls win probability 61%' })).toBeInTheDocument();
    expect(within(card).getByText('Projected margin · Darkness Falls by 7.6')).toBeInTheDocument();
    // The head drops its kickoff line, and the panel is not Board black.
    expect(within(card).queryByText(/Kicks off|Sun 12:00/)).not.toBeInTheDocument();
    expect(card).not.toHaveAttribute('data-state');
  });

  test('the Matchup link is the one way in, named for both teams', () => {
    renderPanel({ model: model() });

    const link = screen.getByRole('link', { name: 'Matchup, Darkness Falls against Sunday Scaries' });
    expect(link).toHaveAttribute('href', '/league/1/matchups/55');
    expect(screen.queryByRole('link', { name: /compare rosters/i })).not.toBeInTheDocument();
  });

  test('the stored narrative reads under the margin', () => {
    renderPanel({ model: model({ narrative: 'Darkness Falls hold the running back edge.' }) });
    expect(screen.getByTestId('matchup-preview-narrative')).toHaveTextContent('Darkness Falls hold the running back edge.');
  });

  test('a projection that is not in yet is a skeleton, and one that cannot be had says so without a digit', () => {
    const { rerender } = render(panel({
      model: model({ busy: true, viewer: side({ projected: { loading: true, value: null } }) }),
    }));
    expect(within(screen.getByTestId('matchup-figure-viewer')).getByTestId('matchup-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-preview')).toHaveAttribute('aria-busy', 'true');

    rerender(panel({ model: model({ viewer: side({ projected: { loading: false, value: null } }) }) }));
    expect(within(screen.getByTestId('matchup-figure-viewer')).getByText('Not available')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-figure-viewer').textContent).not.toMatch(/\d/);
  });

  test('a CPU-managed opponent carries the CPU label in its own side and the viewer does not', () => {
    renderPanel({ model: model({ opponent: side({ name: 'Sunday Scaries', isCpu: true }) }) });

    expect(screen.getAllByTestId('cpu-badge')).toHaveLength(1);
    expect(within(screen.getByTestId('matchup-side-opponent')).getByTestId('cpu-badge')).toHaveTextContent('CPU');
    expect(within(screen.getByTestId('matchup-side-viewer')).queryByTestId('cpu-badge')).not.toBeInTheDocument();
  });

  test('wears neither the cursor nor a filled action', () => {
    renderPanel({ model: model() });
    const card = screen.getByTestId('matchup-preview');
    // eslint-disable-next-line testing-library/no-node-access
    expect(card.querySelector('.cursor, [data-filled="true"]')).toBeNull();
  });
});

describe('VersusPanel once started', () => {
  test('is the Board-black scoreboard: the leader first, the margin under the viewer\'s score, Expected final and players remaining per side', () => {
    renderPanel({ model: live() });

    const card = screen.getByTestId('matchup-preview');
    expect(card).toHaveAttribute('data-state', 'live');
    expect(within(card).getByText('Live')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-figure-viewer')).toHaveTextContent('61.0');
    expect(screen.getByTestId('matchup-figure-opponent')).toHaveTextContent('58.9');
    expect(within(card).getByText('Up 2.1')).toBeInTheDocument();
    expect(within(card).getByText('7 players remaining')).toBeInTheDocument();
    expect(within(card).getByText('9 players remaining')).toBeInTheDocument();
    expect(within(card).getAllByText('Live score')).toHaveLength(2);
    expect(within(card).getByRole('img', { name: 'Darkness Falls win probability 64%' })).toBeInTheDocument();
  });

  test('the score block is one link: its name is the visible score, and its description states the whole score and spells out PMR', () => {
    renderPanel({ model: live() });

    const link = screen.getByRole('link', { name: /61\.0/ });
    expect(link).toHaveAttribute('href', '/league/1/matchups/55');
    expect(link).toHaveAccessibleName(/58\.9/);
    expect(link).toHaveAccessibleDescription(
      'Matchup: Darkness Falls lead Sunday Scaries 61.0 to 58.9, expected final 112.4 to 104.8, 64% Darkness Falls win probability. PMR, players remaining: 7 for Darkness Falls and 9 for Sunday Scaries'
    );
  });

  test.each([
    [
      'neither expected final nor win probability is set',
      { viewerFinal: null, opponentFinal: null, winProbability: null },
      'Matchup: Darkness Falls lead Sunday Scaries 61.0 to 58.9. PMR, players remaining: 7 for Darkness Falls and 9 for Sunday Scaries',
    ],
    [
      'the viewer expected final is null',
      { viewerFinal: null, opponentFinal: '104.8', winProbability: { viewerPct: 64 } },
      'Matchup: Darkness Falls lead Sunday Scaries 61.0 to 58.9, 64% Darkness Falls win probability. PMR, players remaining: 7 for Darkness Falls and 9 for Sunday Scaries',
    ],
    [
      'the win probability is null',
      { viewerFinal: '112.4', opponentFinal: '104.8', winProbability: null },
      'Matchup: Darkness Falls lead Sunday Scaries 61.0 to 58.9, expected final 112.4 to 104.8. PMR, players remaining: 7 for Darkness Falls and 9 for Sunday Scaries',
    ],
  ])('the score block description drops a null field and keeps the rest when %s', (_case, fields, description) => {
    renderPanel({
      model: live({
        viewer: side({ score: '61.0', expectedFinal: fields.viewerFinal, playersRemaining: 7 }),
        opponent: side({
          name: 'Sunday Scaries', score: '58.9', expectedFinal: fields.opponentFinal, playersRemaining: 9,
        }),
        game: game({
          hasStarted: true, chipLabel: 'LIVE', isLive: true, projectedWinProbability: null, winProbability: fields.winProbability, projectedMargin: null, kickoffLabel: null,
        }),
      }),
    });

    expect(screen.getByRole('link', { name: /61\.0/ })).toHaveAccessibleDescription(description);
  });

  test('a polite live region carries the score sentence, with the "As of" time when the page has one', () => {
    const asOf = new Date(2026, 9, 18, 14, 40).getTime();
    renderPanel({ model: live(), asOf });

    const region = screen.getByTestId('matchup-live-region');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('Darkness Falls 61.0, Sunday Scaries 58.9, as of 2:40 PM');
    expect(screen.getByTestId('matchup-as-of')).toHaveTextContent('As of 2:40 PM');
  });

  test('without a time the stamp is absent and the sentence has none', () => {
    renderPanel({ model: live() });

    expect(screen.queryByTestId('matchup-as-of')).not.toBeInTheDocument();
    expect(screen.getByTestId('matchup-live-region')).toHaveTextContent(/^Darkness Falls 61\.0, Sunday Scaries 58\.9$/);
  });

  test('a changed score is announced and flashes the score block; at rest the board is flash-free', () => {
    const { rerender } = render(panel({ model: live() }));
    // eslint-disable-next-line testing-library/no-node-access
    const flashed = () => screen.getByTestId('matchup-preview').querySelector('.scored');
    expect(flashed()).toBeNull();

    rerender(panel({ model: live({ viewer: side({ score: '67.0', expectedFinal: '112.4', playersRemaining: 7 }) }) }));
    expect(flashed()).not.toBeNull();
    expect(screen.getByTestId('matchup-live-region')).toHaveTextContent('Darkness Falls 67.0, Sunday Scaries 58.9');
    expect(screen.getByText('Up 8.1')).toBeInTheDocument();
  });

  test('a score change keeps the focused link in place and still flashes', () => {
    const { rerender } = render(panel({ model: live() }));
    const link = screen.getByTestId('matchup-versus');
    link.focus();
    expect(link).toHaveFocus();

    rerender(panel({ model: live({ viewer: side({ score: '67.0', expectedFinal: '112.4', playersRemaining: 7 }) }) }));
    expect(screen.getByTestId('matchup-versus')).toBe(link);
    expect(link).toHaveFocus();
    // eslint-disable-next-line testing-library/no-node-access
    expect(link.querySelector('.scored')).not.toBeNull();
  });

  test('the live region repeats only when the two scores change, not for a new stamp or a new Expected final', () => {
    const at = (h, m) => new Date(2026, 9, 18, h, m).getTime();
    const { rerender } = render(panel({ model: live(), asOf: at(14, 40) }));
    const region = () => screen.getByTestId('matchup-live-region');
    expect(region()).toHaveTextContent('Darkness Falls 61.0, Sunday Scaries 58.9, as of 2:40 PM');

    rerender(panel({ model: live(), asOf: at(14, 50) }));
    expect(screen.getByTestId('matchup-as-of')).toHaveTextContent('As of 2:50 PM');
    expect(region()).toHaveTextContent('Darkness Falls 61.0, Sunday Scaries 58.9, as of 2:40 PM');

    rerender(panel({
      model: live({ viewer: side({ score: '61.0', expectedFinal: '115.0', playersRemaining: 6 }) }),
      asOf: at(14, 55),
    }));
    expect(region()).toHaveTextContent('as of 2:40 PM');

    rerender(panel({
      model: live({ viewer: side({ score: '64.0', expectedFinal: '115.0', playersRemaining: 6 }) }),
      asOf: at(14, 58),
    }));
    expect(region()).toHaveTextContent('Darkness Falls 64.0, Sunday Scaries 58.9, as of 2:58 PM');
  });

  test('a trailing viewer reads Down and the opponent leads', () => {
    renderPanel({
      model: live({ viewer: side({ score: '40.0', expectedFinal: '99.0', playersRemaining: 7 }) }),
    });

    expect(screen.getByText('Down 18.9')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /40\.0/ })).toHaveAccessibleDescription(/Darkness Falls trail Sunday Scaries 40\.0 to 58\.9/);
  });

  test('a settled matchup is a result: Final, Won by, no live chip, no Expected final or players remaining', () => {
    renderPanel({
      model: live({
        viewer: side({ score: '118.4' }),
        opponent: side({ name: 'Sunday Scaries', score: '96.2' }),
        game: game({
          hasStarted: true, chipLabel: 'Final', isLive: false, projectedWinProbability: null, winProbability: null, projectedMargin: null,
        }),
      }),
    });

    const card = screen.getByTestId('matchup-preview');
    expect(card).toHaveAttribute('data-state', 'settled');
    expect(within(card).getByText('Final')).toBeInTheDocument();
    expect(within(card).queryByText('Live')).not.toBeInTheDocument();
    expect(within(card).getByText('Won by 22.2')).toBeInTheDocument();
    expect(within(card).queryByText(/players remaining/)).not.toBeInTheDocument();
    expect(within(card).queryByText('Expected final')).not.toBeInTheDocument();
    expect(within(card).queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('VersusPanel a tied score', () => {
  test('live: the viewer reads Tied, neither side reads Up or Down, both figures lead, and the label says tied with', () => {
    renderPanel({ model: live({ opponent: side({ name: 'Sunday Scaries', score: '61.0', expectedFinal: '104.8', playersRemaining: 9 }) }) });

    expect(within(screen.getByTestId('matchup-side-viewer')).getByText('Tied')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-side-viewer')).not.toHaveTextContent(/Up|Down/);
    expect(screen.getByTestId('matchup-side-opponent')).not.toHaveTextContent(/Tied|Up|Down|Won|Lost/);
    expect(screen.getByTestId('matchup-figure-viewer')).toHaveStyle({ color: 'var(--ps-board-ink)' });
    expect(screen.getByTestId('matchup-figure-opponent')).toHaveStyle({ color: 'var(--ps-board-ink)' });
    expect(screen.getByTestId('matchup-versus')).toHaveAccessibleDescription(
      'Matchup: Darkness Falls tied with Sunday Scaries 61.0 to 61.0, expected final 112.4 to 104.8, 64% Darkness Falls win probability. PMR, players remaining: 7 for Darkness Falls and 9 for Sunday Scaries'
    );
  });

  test('settled and equal: Tied with no Won by, and the label says tied with', () => {
    renderPanel({
      model: live({
        viewer: side({ score: '118.4' }),
        opponent: side({ name: 'Sunday Scaries', score: '118.4' }),
        game: game({
          hasStarted: true, chipLabel: 'Final', isLive: false, isFinal: true, projectedWinProbability: null, winProbability: null, projectedMargin: null,
        }),
      }),
    });

    const card = screen.getByTestId('matchup-preview');
    expect(within(card).getByText('Tied')).toBeInTheDocument();
    expect(within(card).queryByText(/Won by|Lost by|Unofficial/)).not.toBeInTheDocument();
    expect(screen.getByTestId('matchup-versus')).toHaveAccessibleDescription('Matchup: Darkness Falls tied with Sunday Scaries 118.4 to 118.4');
  });

  test('played and awaiting final: Unofficial: Tied, never a bare Tied', () => {
    renderPanel({
      model: live({
        viewer: side({ score: '118.4' }),
        opponent: side({ name: 'Sunday Scaries', score: '118.4' }),
        game: game({
          hasStarted: true, chipLabel: 'Awaiting final', isLive: false, isFinal: false, projectedWinProbability: null, winProbability: null, projectedMargin: null,
        }),
      }),
    });

    const card = screen.getByTestId('matchup-preview');
    expect(within(card).getByText('Unofficial: Tied')).toBeInTheDocument();
    expect(within(card).queryByText('Tied')).not.toBeInTheDocument();
    expect(within(card).queryByText(/Won by|Lost by/)).not.toBeInTheDocument();
    expect(screen.getByTestId('matchup-versus')).toHaveAccessibleDescription('Matchup: Darkness Falls tied with Sunday Scaries 118.4 to 118.4');
  });

  test('a missing score is not a tie: no Tied and no margin line, and the label keeps its lead word', () => {
    renderPanel({ model: live({ viewer: side({ score: null, expectedFinal: '112.4', playersRemaining: 7 }) }) });

    const card = screen.getByTestId('matchup-preview');
    expect(within(card).queryByText(/Tied/)).not.toBeInTheDocument();
    expect(screen.getByTestId('matchup-side-viewer')).not.toHaveTextContent(/Up|Down|Tied/);
    expect(screen.getByTestId('matchup-versus')).not.toHaveAccessibleDescription(/tied with/);
  });
});

describe('VersusPanel a level playoff Matchup decided for its home Team (#3315)', () => {
  const settledTie = (tiebreakWinner, { isFinal = true } = {}) => live({
    viewer: side({ score: '118.4' }),
    opponent: side({ name: 'Sunday Scaries', score: '118.4' }),
    game: game({
      hasStarted: true, chipLabel: isFinal ? 'Final' : 'Awaiting final', isLive: false, isFinal, projectedWinProbability: null, winProbability: null, projectedMargin: null, tiebreakWinner,
    }),
  });

  test('the viewer at home advances: their line and the label name the tiebreak, only their figure leads', () => {
    renderPanel({ model: settledTie('first') });

    const card = screen.getByTestId('matchup-preview');
    expect(within(card).getByText('You advanced as the home Team')).toBeInTheDocument();
    expect(within(card).queryByText(/Tied/)).not.toBeInTheDocument();
    expect(screen.getByTestId('matchup-versus')).toHaveAccessibleDescription('Matchup: Darkness Falls advanced over Sunday Scaries on the home Team tiebreak 118.4 to 118.4');
    expect(screen.getByTestId('matchup-figure-viewer')).toHaveStyle({ color: 'var(--ps-board-ink)' });
    expect(screen.getByTestId('matchup-figure-opponent')).toHaveStyle({ color: 'var(--ps-board-dim)' });
  });

  test('the viewer away loses it: their line says so and the home opponent leads', () => {
    renderPanel({ model: settledTie('second') });

    const card = screen.getByTestId('matchup-preview');
    expect(within(card).getByText('You lost on the home Team tiebreak')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-versus')).toHaveAccessibleDescription('Matchup: Sunday Scaries advanced over Darkness Falls on the home Team tiebreak 118.4 to 118.4');
    expect(screen.getByTestId('matchup-figure-viewer')).toHaveStyle({ color: 'var(--ps-board-dim)' });
    expect(screen.getByTestId('matchup-figure-opponent')).toHaveStyle({ color: 'var(--ps-board-ink)' });
  });

  test('played and awaiting final: the line carries the Unofficial prefix', () => {
    renderPanel({ model: settledTie('first', { isFinal: false }) });

    expect(within(screen.getByTestId('matchup-preview')).getByText('Unofficial: You advanced as the home Team')).toBeInTheDocument();
  });

  test('no tiebreak winner: the equal score still reads Tied and tied with', () => {
    renderPanel({ model: settledTie(null) });

    expect(within(screen.getByTestId('matchup-preview')).getByText('Tied')).toBeInTheDocument();
    expect(screen.getByTestId('matchup-versus')).toHaveAccessibleDescription('Matchup: Darkness Falls tied with Sunday Scaries 118.4 to 118.4');
  });
});

describe('VersusPanel states', () => {
  test('no matchup this week keeps its frame and says so', () => {
    renderPanel({ model: model({ status: 'empty', week: 7, viewer: null, opponent: null }) });

    expect(screen.getByRole('heading', { level: 2, name: 'Week 7 Matchup' })).toBeInTheDocument();
    expect(screen.getByTestId('matchup-preview-empty')).toHaveTextContent('No matchup this week');
  });

  test('a finished playoff Team with no matchup reads Your season is over; a bye keeps No matchup this week', () => {
    renderPanel({ model: model({ status: 'empty', week: 7, viewer: null, opponent: null, playoffGap: 'season_over' }) });
    expect(screen.getByTestId('matchup-preview-empty')).toHaveTextContent('Your season is over');
  });

  test('a playoff bye with no matchup keeps No matchup this week', () => {
    renderPanel({ model: model({ status: 'empty', week: 7, viewer: null, opponent: null, playoffGap: 'playoff_bye' }) });
    expect(screen.getByTestId('matchup-preview-empty')).toHaveTextContent('No matchup this week');
  });

  test('before the season has a week the title is just Matchup', () => {
    renderPanel({ model: model({ status: 'empty', week: null, viewer: null, opponent: null }) });
    expect(screen.getByRole('heading', { level: 2, name: 'Matchup' })).toBeInTheDocument();
  });

  test('loading holds the frame with skeletons and is busy', () => {
    renderPanel({ model: model({ status: 'loading', busy: true, viewer: null, opponent: null }) });

    expect(screen.getByTestId('matchup-preview')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByTestId('matchup-skeleton').length).toBeGreaterThan(0);
  });

  test('a failed read is one danger panel with a Try again that re-reads', async () => {
    const refetch = jest.fn();
    renderPanel({ model: model({ status: 'error', refetch, viewer: null, opponent: null }) });

    expect(screen.getByRole('alert')).toHaveTextContent("We could not load this week's matchup right now.");
    await userEvent.click(screen.getByRole('button', { name: 'Try loading the matchup again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
