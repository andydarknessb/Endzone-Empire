import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import renderWithProviders from '../../test-utils/renderWithProviders';
import { mockGetByUrl } from '../../test-utils/mockGetByUrl';
import { invalidate } from '../../lib/resourceCache';
import LeagueBracketPage from './index';

// The page reads the league row (useLeague) and the bracket (GET /api/league/:id/bracket) through the
// shared apiClient, so every GET is answered by the URL-keyed mockGetByUrl.
jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

beforeEach(() => {
  // Both reads are shared cached resources (ADR 0004) that outlive a test, so they are cleared whole.
  invalidate(undefined, { reload: false });
});

afterEach(() => {
  jest.clearAllMocks();
});

const NAMES = {
  1: 'Alpha', 2: 'Bravo', 3: 'Charlie', 4: 'Delta', 5: 'Echo', 6: 'Foxtrot', 7: 'Golf', 8: 'Hotel', 9: 'India', 10: 'Juliet',
};

const leagueResponse = (over = {}) => ({
  data: {
    viewerTeamId: 1,
    league: {
      id: 1,
      name: 'MinneApple',
      season_status: 'playoffs',
      draft_status: 'complete',
      current_week: 4,
      regular_season_weeks: 3,
      ...over,
    },
    teams: Object.entries(NAMES).map(([id, name]) => ({ teamId: Number(id), id: Number(id), name })),
  },
});

const seeds = (teamIds) => teamIds.map((teamId, i) => ({ teamId, seed: i + 1, teamName: NAMES[teamId] }));

// One Matchup as the bracket endpoint shapes it. `advancedTeamId` is set only for a final game.
const game = (matchupId, homeTeamId, awayTeamId, homeScore, awayScore, advancedTeamId = null) => ({
  matchupId,
  homeTeamId,
  awayTeamId,
  homeScore,
  awayScore,
  final: advancedTeamId != null,
  advancedTeamId,
});

const bracketResponse = (over = {}) => ({
  data: {
    season: 2026,
    created: true,
    regularSeasonWeeks: 3,
    championTeamId: null,
    playoff: null,
    consolation: null,
    ...over,
  },
});

// Six Teams: seeds 1 and 2 bye. Round one: 3v6 (Foxtrot won on the lower score) and 4v5. Round two is created
// with 1v6 and 2v5, not yet final. Round three has no games, so it reads "Set after Week 5".
const SIX_TEAM_PLAYOFF = {
  seeds: seeds([1, 2, 3, 4, 5, 6]),
  rounds: [
    {
      round: 1,
      week: 4,
      games: [game(1, 3, 6, 100, 90, 6), game(2, 4, 5, 80, 95, 5)],
      byeTeamIds: [1, 2],
    },
    {
      round: 2,
      week: 5,
      games: [game(3, 1, 6, 0, 0), game(4, 2, 5, 0, 0)],
      byeTeamIds: [],
    },
    { round: 3, week: 6, games: [], byeTeamIds: [] },
  ],
};

const renderBracket = () => renderWithProviders(<LeagueBracketPage />, {
  path: '/league/:leagueId/bracket',
  route: '/league/1/bracket',
});

test('draws each round under its heading with its week, Bye boxes for the byes, and Set after for a round not yet played', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  expect(await screen.findByRole('heading', { level: 1, name: 'MinneApple' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Round 1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Semifinals' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Final' })).toBeInTheDocument();
  expect(screen.getByText('Week 4')).toBeInTheDocument();
  expect(screen.getByText('Week 5')).toBeInTheDocument();
  expect(screen.getByText('Week 6')).toBeInTheDocument();

  expect(screen.getAllByText('Bye')).toHaveLength(2);
  expect(screen.getByTestId('bracket-bye-1')).toHaveTextContent('Bye');
  expect(screen.getByTestId('bracket-bye-2')).toHaveTextContent('Bye');
  expect(screen.getByText('Set after Week 5')).toBeInTheDocument();

  [1, 2, 3, 4].forEach((matchupId) => {
    expect(screen.getByTestId(`bracket-game-${matchupId}`)).toHaveAttribute('href', `/league/1/matchups/${matchupId}`);
  });
});

test('marks the Team that advanced, even when it scored less, and never derives the winner from the scores', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  // The game link is named by its printed text: both Teams, the advance mark and the scores.
  expect(screen.getByRole('link', { name: /Charlie.*Foxtrot.*Advanced/ })).toHaveAttribute('href', '/league/1/matchups/1');
  expect(within(screen.getByTestId('bracket-team-1-6')).getByText('Advanced')).toBeInTheDocument();
  expect(within(screen.getByTestId('bracket-team-1-3')).queryByText('Advanced')).not.toBeInTheDocument();
  expect(screen.getByTestId('bracket-team-1-3')).toHaveAttribute('data-eliminated', 'true');
});

const CONSOLATION = {
  seeds: seeds([7, 8, 9, 10]),
  rounds: [
    { round: 1, week: 4, games: [game(10, 7, 10, 60, 50, 7), game(11, 8, 9, 70, 65, 8)], byeTeamIds: [] },
    { round: 2, week: 5, games: [], byeTeamIds: [] },
  ],
};

test('a Consolation bracket adds a switch, Playoffs first, that swaps the games and the heading', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF, consolation: CONSOLATION }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(screen.getByRole('radio', { name: 'Playoffs' })).toBeChecked();
  expect(screen.getByTestId('bracket-game-1')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));

  expect(screen.getByRole('heading', { level: 2, name: 'Consolation bracket' })).toBeInTheDocument();
  expect(screen.getByTestId('bracket-game-10')).toBeInTheDocument();
  expect(screen.queryByTestId('bracket-game-1')).not.toBeInTheDocument();
});

test('a League with no Consolation bracket has no switch', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF, consolation: null }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(screen.queryByRole('radio', { name: 'Consolation' })).not.toBeInTheDocument();
  expect(screen.queryByRole('radio', { name: 'Playoffs' })).not.toBeInTheDocument();
});

test('before the bracket is created it says when it will be set, with no rounds and no switch', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ season_status: 'regular' }),
    '/api/league/1/bracket': bracketResponse({ created: false }),
  });
  renderBracket();

  expect(await screen.findByText('The bracket is set when Week 3 is advanced.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
});

test('a complete season marks the champion Champion, and the viewer\'s Team carries the viewer mark', async () => {
  const complete = {
    seeds: SIX_TEAM_PLAYOFF.seeds,
    rounds: [
      SIX_TEAM_PLAYOFF.rounds[0],
      {
        round: 2,
        week: 5,
        games: [game(3, 1, 6, 70, 60, 1), game(4, 2, 5, 55, 65, 5)],
        byeTeamIds: [],
      },
      { round: 3, week: 6, games: [game(5, 1, 5, 100, 100, 1)], byeTeamIds: [] },
    ],
  };
  mockGetByUrl({
    '/api/league/1': leagueResponse({ season_status: 'complete' }),
    '/api/league/1/bracket': bracketResponse({ playoff: complete, championTeamId: 1 }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(within(screen.getByTestId('bracket-team-5-1')).getByText('Champion')).toBeInTheDocument();
  expect(screen.getByTestId('bracket-team-5-1')).toHaveAttribute('data-viewer', 'true');
  expect(within(screen.getByTestId('bracket-team-5-1')).getByText('You')).toBeInTheDocument();
  expect(screen.getByTestId('bracket-team-3-1')).toHaveAttribute('data-viewer', 'true');
  expect(screen.getByTestId('bracket-team-3-6')).not.toHaveAttribute('data-viewer', 'true');
});

test('the connectors join each round-one box to the round-two game it feeds, and the played games into the next round', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  // Four boxes feed round two (two byes, two games): one stub each. Two round-two games each take a join line and its stub.
  // eslint-disable-next-line testing-library/no-node-access
  expect(document.querySelectorAll('[data-connector="out"]')).toHaveLength(4);
  // eslint-disable-next-line testing-library/no-node-access
  expect(document.querySelectorAll('[data-connector="in"]')).toHaveLength(4);
});

test('the heading names the Bracket when the league row cannot be read', async () => {
  mockGetByUrl({
    '/api/league/1': { reject: new Error('league unavailable') },
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  expect(await screen.findByRole('heading', { level: 1, name: 'Bracket' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeInTheDocument();
});

test('a one-round bracket on a phone draws its round and offers no round picker', async () => {
  const original = window.matchMedia;
  window.matchMedia = (query) => ({
    matches: query.includes('max-width'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; },
  });
  try {
    mockGetByUrl({
      '/api/league/1': leagueResponse(),
      '/api/league/1/bracket': bracketResponse({
        playoff: { seeds: seeds([1, 2]), rounds: [{ round: 1, week: 4, games: [game(1, 1, 2, 80, 70, 1)], byeTeamIds: [] }] },
      }),
    });
    renderBracket();

    expect(await screen.findByRole('heading', { level: 3, name: 'Final' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  } finally {
    if (original) window.matchMedia = original;
    else delete window.matchMedia;
  }
});

test('a failed bracket read renders one alert with the failure message', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': { reject: new Error('bracket unavailable') },
  });
  renderBracket();

  const error = await screen.findByTestId('league-bracket-error');
  expect(error).toHaveAttribute('role', 'alert');
  expect(error).toHaveTextContent('bracket unavailable');
});
