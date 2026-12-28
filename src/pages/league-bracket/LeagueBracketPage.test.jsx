import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import renderWithProviders from '../../test-utils/renderWithProviders';
import { mockGetByUrl } from '../../test-utils/mockGetByUrl';
import { invalidate } from '../../lib/resourceCache';
import { clearLeagueCache } from '../../hooks/useLeague';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../../lib/deviceCopy';
import apiClient from '../../api/apiClient';
import { formatKickoff, subscribeToScoreFeed } from '../../shared/lib';
import LeagueBracketPage from './index';

// The page reads the league row (useLeague) and the bracket (GET /api/league/:id/bracket) through the
// shared apiClient, so every GET is answered by the URL-keyed mockGetByUrl.
jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The current week's Matchups open the League's score feed; the tests drive it by hand.
jest.mock('../../shared/lib', () => ({
  ...jest.requireActual('../../shared/lib'),
  subscribeToScoreFeed: jest.fn(() => () => {}),
}));

beforeEach(() => {
  // The league row and the week's Matchups are shared cached resources (ADR 0004) that outlive a test, so they are
  // cleared whole. The bracket read is shared through the resource cache too (ADR 0074).
  invalidate(undefined, { reload: false });
  // The CHAMPION moment's viewing record lives in browser storage: each test starts with none.
  window.localStorage.clear();
  // CRA resets mocks before each test, so the feed's stand-in is armed here, not at module load.
  subscribeToScoreFeed.mockImplementation(() => () => {});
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

test('round one reads in seed order while round two is still to be created', async () => {
  const roundOneOnly = {
    ...SIX_TEAM_PLAYOFF,
    rounds: [SIX_TEAM_PLAYOFF.rounds[0], { round: 2, week: 5, games: [], byeTeamIds: [] }, SIX_TEAM_PLAYOFF.rounds[2]],
  };
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: roundOneOnly }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  const boxes = within(screen.getByTestId('bracket-round-1')).getAllByTestId(/^bracket-(bye|game)-\d+$/);
  expect(boxes.map((box) => box.getAttribute('data-testid')))
    .toEqual(['bracket-bye-1', 'bracket-game-2', 'bracket-bye-2', 'bracket-game-1']);
});

test('marks the Team that advanced, even when it scored less, and never derives the winner from the scores', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  // The game link is named by its printed text: both Teams, the advance mark and the scores.
  expect(screen.getByRole('link', { name: /Charlie.*100.*Foxtrot.*Advanced.*90/ })).toHaveAttribute('href', '/league/1/matchups/1');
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

const COMPLETE_SEASON = {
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

test('a complete season marks the champion Champion, and the viewer\'s Team carries the viewer mark', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ season_status: 'complete' }),
    '/api/league/1/bracket': bracketResponse({ playoff: COMPLETE_SEASON, championTeamId: 1 }),
    '/api/league/1/matchups?week=4': { data: [] },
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

// One Matchup as the week's Matchups list carries it (the wire columns the entity reads). `over` sets the columns a test
// needs beyond a live game (#3505: status, first_kickoff_at).
const weekRow = (id, homeScore, awayScore, over = {}) => ({
  id, season: 2026, week: 5, status: 'live', final: false, is_playoff: true, home_score: homeScore, away_score: awayScore, ...over,
});

const scoreIn = (testId, text) => within(screen.getByTestId(testId)).getByText(text);

test('a game in the current week shows the scores of the week Matchups read; a game in an earlier week keeps the bracket read\'s', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 5 }),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    // Row 1 is a Matchup of week 4, so it carries a score the bracket read does not, and must not reach round one.
    '/api/league/1/matchups?week=5': { data: [weekRow(3, 40, 30), weekRow(1, 104, 90)] },
  });
  renderBracket();

  await waitFor(() => expect(scoreIn('bracket-team-3-1', '40')).toBeInTheDocument());
  expect(scoreIn('bracket-team-3-6', '30')).toBeInTheDocument();
  expect(scoreIn('bracket-team-1-3', '100')).toBeInTheDocument();
  expect(scoreIn('bracket-team-1-6', '90')).toBeInTheDocument();
  expect(screen.queryByText('104')).not.toBeInTheDocument();
});

test('a current-week score the score feed moves plays the Score flash, and its first render does not', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 5 }),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    '/api/league/1/matchups?week=5': { data: [weekRow(3, 40, 30)] },
  });
  renderBracket();

  await waitFor(() => expect(scoreIn('bracket-team-3-1', '40')).toBeInTheDocument());
  expect(scoreIn('bracket-team-3-1', '40')).not.toHaveClass('scored');

  const feed = subscribeToScoreFeed.mock.calls.at(-1)[1];
  act(() => {
    feed.onScores({ week: 5, scored: [{ matchupId: 3, homeScore: 44, awayScore: 30, status: 'live' }] });
  });

  await waitFor(() => expect(scoreIn('bracket-team-3-1', '44')).toHaveClass('scored'));
  expect(scoreIn('bracket-team-3-6', '30')).not.toHaveClass('scored');
});

test('a week score the list sends as a decimal string reads as the figure the bracket shows, and an unchanged figure does not flash', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 5 }),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    // node-pg returns the decimal(8,2) column as a string.
    '/api/league/1/matchups?week=5': { data: [weekRow(3, '40.00', '30.00')] },
  });
  renderBracket();

  await waitFor(() => expect(scoreIn('bracket-team-3-1', '40')).toBeInTheDocument());
  expect(scoreIn('bracket-team-3-6', '30')).toBeInTheDocument();

  // The feed sends the same figures as numbers: nothing changed, so nothing flashes.
  const feed = subscribeToScoreFeed.mock.calls.at(-1)[1];
  await act(async () => {
    feed.onScores({ week: 5, scored: [{ matchupId: 3, homeScore: 40, awayScore: 30, status: 'live' }] });
  });
  expect(scoreIn('bracket-team-3-1', '40')).not.toHaveClass('scored');
  expect(scoreIn('bracket-team-3-6', '30')).not.toHaveClass('scored');
});

test('when the League\'s current week changes the bracket is read again, and the round it returns renders', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 5 }),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    '/api/league/1/matchups?week=5': { data: [] },
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(screen.queryByTestId('bracket-game-5')).not.toBeInTheDocument();

  const weekSix = {
    ...SIX_TEAM_PLAYOFF,
    rounds: [SIX_TEAM_PLAYOFF.rounds[0], SIX_TEAM_PLAYOFF.rounds[1], { round: 3, week: 6, games: [game(5, 1, 6, 0, 0)], byeTeamIds: [] }],
  };
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 6 }),
    '/api/league/1/bracket': bracketResponse({ playoff: weekSix }),
    '/api/league/1/matchups?week=6': { data: [] },
  });
  act(() => { clearLeagueCache('1'); });

  expect(await screen.findByTestId('bracket-game-5')).toBeInTheDocument();
  const bracketReads = apiClient.get.mock.calls.filter(([url]) => url === '/api/league/1/bracket');
  expect(bracketReads).toHaveLength(2);
});

// Path highlight, from 900px on a pointer device. The viewer is Team 1; at rest its boxes are the only ones lit.
const restingBracket = () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    '/api/league/1/matchups?week=4': { data: [] },
  });
  renderBracket();
};

const onPath = (testId) => screen.getByTestId(testId).hasAttribute('data-on-path');

test('hovering a Team\'s row lights every box of its path, leaving clears it, and the viewer\'s path stays lit', async () => {
  restingBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(onPath('bracket-bye-1')).toBe(true);
  expect(onPath('bracket-game-3')).toBe(true);
  expect(onPath('bracket-game-1')).toBe(false);

  fireEvent.pointerOver(screen.getByTestId('bracket-team-1-6'));
  expect(onPath('bracket-game-1')).toBe(true);
  expect(onPath('bracket-game-3')).toBe(true);
  expect(onPath('bracket-game-2')).toBe(false);
  expect(onPath('bracket-bye-2')).toBe(false);

  fireEvent.pointerOut(screen.getByTestId('bracket-team-1-6'));
  expect(onPath('bracket-game-1')).toBe(false);
  expect(onPath('bracket-bye-1')).toBe(true);
  expect(onPath('bracket-game-3')).toBe(true);
});

test('focusing a game link lights the boxes of both its Teams, and blurring it clears them', async () => {
  restingBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });

  act(() => { screen.getByTestId('bracket-game-2').focus(); });
  expect(onPath('bracket-game-2')).toBe(true);
  expect(onPath('bracket-game-4')).toBe(true);
  expect(onPath('bracket-game-1')).toBe(false);
  // The connector out of the focused box is lit with it.
  // eslint-disable-next-line testing-library/no-node-access
  expect(screen.getByTestId('bracket-game-2').querySelector('[data-connector="out"]')).toHaveAttribute('data-on-path', 'true');

  act(() => { screen.getByTestId('bracket-game-2').blur(); });
  expect(onPath('bracket-game-2')).toBe(false);
  expect(onPath('bracket-game-4')).toBe(false);
  expect(onPath('bracket-bye-1')).toBe(true);
});

test('below 900px hovering a Team\'s row marks nothing beyond the viewer\'s path', async () => {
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
    restingBracket();
    await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });

    fireEvent.pointerOver(screen.getByTestId('bracket-team-1-6'));
    expect(onPath('bracket-game-1')).toBe(false);
    expect(onPath('bracket-bye-1')).toBe(true);
  } finally {
    if (original) window.matchMedia = original;
    else delete window.matchMedia;
  }
});

// Round two's game 12 takes both round-one games, so this bracket has connectors in it: the Consolation's draw-in is
// then a real check, not an empty one.
const LINKED_CONSOLATION = {
  seeds: seeds([7, 8, 9, 10]),
  rounds: [
    { round: 1, week: 4, games: [game(10, 7, 10, 60, 50, 7), game(11, 8, 9, 70, 65, 8)], byeTeamIds: [] },
    { round: 2, week: 5, games: [game(12, 7, 8, 0, 0)], byeTeamIds: [] },
  ],
};

const connectors = () => Array.from(document.querySelectorAll('[data-connector]')); // eslint-disable-line testing-library/no-node-access

test('the connectors draw in on the first render of a bracket, and a switch shows them at once', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF, consolation: LINKED_CONSOLATION }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(connectors().length).toBeGreaterThan(0);
  connectors().forEach((connector) => expect(connector).toHaveClass('draw-in'));

  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));
  expect(connectors().length).toBeGreaterThan(0);
  connectors().forEach((connector) => expect(connector).not.toHaveClass('draw-in'));

  fireEvent.click(screen.getByRole('radio', { name: 'Playoffs' }));
  expect(connectors().length).toBeGreaterThan(0);
  connectors().forEach((connector) => expect(connector).not.toHaveClass('draw-in'));
});

test('a re-read that turns a game final plays the Score flash on the advancing Team\'s box; a game final on the first read does not', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 5 }),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    '/api/league/1/matchups?week=5': { data: [] },
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  // Game 1 was final on the first read, and game 3 was not: neither flashes on first load.
  expect(screen.getByTestId('bracket-team-1-6')).not.toHaveClass('scored');
  expect(screen.getByTestId('bracket-team-3-1')).not.toHaveClass('scored');

  // The week advances and game 3 is final on the re-read, Team 1 advancing. Game 1 is final on both reads.
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 6 }),
    '/api/league/1/bracket': bracketResponse({
      playoff: {
        ...SIX_TEAM_PLAYOFF,
        rounds: [SIX_TEAM_PLAYOFF.rounds[0], { ...SIX_TEAM_PLAYOFF.rounds[1], games: [game(3, 1, 6, 70, 60, 1), game(4, 2, 5, 0, 0)] }, SIX_TEAM_PLAYOFF.rounds[2]],
      },
    }),
    '/api/league/1/matchups?week=6': { data: [] },
  });
  act(() => { clearLeagueCache('1'); });

  await waitFor(() => expect(screen.getByTestId('bracket-team-3-1')).toHaveClass('scored'));
  expect(screen.getByTestId('bracket-team-3-6')).not.toHaveClass('scored');
  expect(screen.getByTestId('bracket-team-1-6')).not.toHaveClass('scored');
});

// The shown bracket survives a League reload, and a Score flash for a bracket not on screen is dropped, not deferred
// (#3470). The week advance reloads the League row, and the frame stays on screen through it (#3509).
const weekFive = () => mockGetByUrl({
  '/api/league/1': leagueResponse({ current_week: 5 }),
  '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF, consolation: LINKED_CONSOLATION }),
  '/api/league/1/matchups?week=5': { data: [] },
});
const rereadWeekSix = (playoff, consolation) => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ current_week: 6 }),
    '/api/league/1/bracket': bracketResponse({ playoff, consolation }),
    '/api/league/1/matchups?week=6': { data: [] },
  });
  act(() => { clearLeagueCache('1'); });
};
const playoffWith = (game3) => ({
  ...SIX_TEAM_PLAYOFF,
  rounds: [SIX_TEAM_PLAYOFF.rounds[0], { ...SIX_TEAM_PLAYOFF.rounds[1], games: [game3, game(4, 2, 5, 0, 0)] }, SIX_TEAM_PLAYOFF.rounds[2]],
});
const consolationWith = (game12) => ({
  ...LINKED_CONSOLATION,
  rounds: [LINKED_CONSOLATION.rounds[0], { ...LINKED_CONSOLATION.rounds[1], games: [game12] }],
});

test('a viewer on Consolation is still on Consolation when a re-read of the League lands', async () => {
  weekFive();
  renderBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));

  rereadWeekSix(SIX_TEAM_PLAYOFF, consolationWith(game(12, 7, 8, 9, 4)));
  await waitFor(() => expect(scoreIn('bracket-team-12-7', '9')).toBeInTheDocument());
  expect(screen.getByRole('radio', { name: 'Consolation' })).toBeChecked();
  expect(screen.getByRole('heading', { level: 2, name: 'Consolation bracket' })).toBeInTheDocument();
});

test('a Consolation game that turns final while Playoffs is shown does not flash when Consolation is opened', async () => {
  weekFive();
  renderBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });

  rereadWeekSix(playoffWith(game(3, 1, 6, 12, 9)), consolationWith(game(12, 7, 8, 70, 60, 7)));
  await waitFor(() => expect(scoreIn('bracket-team-3-1', '12')).toBeInTheDocument());
  expect(screen.getByRole('radio', { name: 'Playoffs' })).toBeChecked();

  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));
  expect(screen.getByTestId('bracket-team-12-7')).not.toHaveClass('scored');
});

test('a Playoff game that turns final while Consolation is shown does not flash when Playoffs is opened', async () => {
  weekFive();
  renderBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));

  rereadWeekSix(playoffWith(game(3, 1, 6, 70, 60, 1)), consolationWith(game(12, 7, 8, 9, 4)));
  await waitFor(() => expect(scoreIn('bracket-team-12-7', '9')).toBeInTheDocument());
  expect(screen.getByRole('radio', { name: 'Consolation' })).toBeChecked();

  fireEvent.click(screen.getByRole('radio', { name: 'Playoffs' }));
  expect(screen.getByTestId('bracket-team-3-1')).not.toHaveClass('scored');
});

test('a Consolation game that turns final while Consolation is shown plays the Score flash on its advancing Team', async () => {
  weekFive();
  renderBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));

  rereadWeekSix(SIX_TEAM_PLAYOFF, consolationWith(game(12, 7, 8, 70, 60, 7)));
  await waitFor(() => expect(screen.getByTestId('bracket-team-12-7')).toHaveClass('scored'));
  expect(screen.getByRole('radio', { name: 'Consolation' })).toBeChecked();
});

// Only the reduced-motion query matches (the phone stub above matches max-width). Returns the restore.
const stubReducedMotion = () => {
  const original = window.matchMedia;
  window.matchMedia = (query) => ({
    matches: query.includes('prefers-reduced-motion: reduce'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; },
  });
  return () => { if (original) window.matchMedia = original; else delete window.matchMedia; };
};

test('under reduced motion a re-read that turns a game final does not play the Score flash on the advancing Team\'s box', async () => {
  const restore = stubReducedMotion();
  try {
    weekFive();
    renderBracket();
    await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });

    rereadWeekSix(playoffWith(game(3, 1, 6, 70, 60, 1)), LINKED_CONSOLATION);
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '70')).toBeInTheDocument());
    expect(screen.getByTestId('bracket-team-3-1')).not.toHaveClass('scored');
  } finally {
    restore();
  }
});

// The CHAMPION moment: a complete season's Playoff bracket, the first time this viewer sees it for this League and season.
const championBanner = () => screen.queryByTestId('bracket-champion');
const completeSeason = (over = {}) => {
  mockGetByUrl({
    '/api/league/1': leagueResponse({ season_status: 'complete' }),
    '/api/league/1/bracket': bracketResponse({ playoff: COMPLETE_SEASON, championTeamId: 1, ...over }),
    '/api/league/1/matchups?week=4': { data: [] },
  });
};
const seenKeys = () => Object.keys(window.localStorage).filter((key) => key.includes('1') && key.includes('2026'));

test('a complete season plays the CHAMPION moment once, records the League and season, and holds it on a later visit', async () => {
  completeSeason();
  const view = renderBracket();

  expect(await screen.findByTestId('bracket-champion')).toHaveAttribute('data-state', 'playing');
  expect(championBanner()).toHaveTextContent('CHAMPION');
  expect(screen.getByTestId('bracket-team-5-1')).toHaveClass('scored');
  expect(seenKeys()).toHaveLength(1);
  view.unmount();

  renderBracket();
  expect(await screen.findByTestId('bracket-champion')).toHaveAttribute('data-state', 'held');
  expect(screen.getByTestId('bracket-team-5-1')).not.toHaveClass('scored');
});

test('under reduced motion the CHAMPION moment still plays and is recorded, but the champion\'s box does not flash', async () => {
  const restore = stubReducedMotion();
  try {
    completeSeason();
    renderBracket();

    expect(await screen.findByTestId('bracket-champion')).toHaveAttribute('data-state', 'playing');
    expect(seenKeys()).toHaveLength(1);
    expect(screen.getByTestId('bracket-team-5-1')).not.toHaveClass('scored');
  } finally {
    restore();
  }
});

test('with browser storage throwing, the bracket and the CHAMPION moment still render', async () => {
  const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage blocked'); });
  const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage blocked'); });
  try {
    completeSeason();
    renderBracket();

    expect(await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' })).toBeInTheDocument();
    expect(await screen.findByTestId('bracket-champion')).toHaveAttribute('data-state', 'playing');
  } finally {
    getItem.mockRestore();
    setItem.mockRestore();
  }
});

test('the Consolation bracket never shows the CHAMPION moment', async () => {
  completeSeason({ consolation: CONSOLATION });
  renderBracket();

  expect(await screen.findByTestId('bracket-champion')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));
  expect(screen.getByRole('heading', { level: 2, name: 'Consolation bracket' })).toBeInTheDocument();
  expect(championBanner()).not.toBeInTheDocument();
});

// Forty characters each: a name the box's ellipsis cuts short.
const LONG_BYE = 'Reginald Bartholomew Thornwick the Third';
const LONG_GAME = 'Quentin Fitzgerald Montague-Hale Jr. Esq';

test('a Team name the box cuts short keeps its full printed name as a title, on a game box and on a bye box', async () => {
  const named = {
    ...SIX_TEAM_PLAYOFF,
    seeds: SIX_TEAM_PLAYOFF.seeds.map((s) => {
      if (s.teamId === 1) return { ...s, teamName: LONG_BYE };
      if (s.teamId === 3) return { ...s, teamName: LONG_GAME };
      return s;
    }),
  };
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: named }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(within(screen.getByTestId('bracket-bye-1')).getByText(LONG_BYE)).toHaveAttribute('title', LONG_BYE);
  expect(within(screen.getByTestId('bracket-game-1')).getByText(LONG_GAME)).toHaveAttribute('title', LONG_GAME);
});

test('a Team with no name carries the app\'s own label as its title', async () => {
  const unnamed = {
    ...SIX_TEAM_PLAYOFF,
    seeds: SIX_TEAM_PLAYOFF.seeds.map((s) => (s.teamId === 2 ? { ...s, teamName: null } : s)),
  };
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: unnamed }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(within(screen.getByTestId('bracket-bye-2')).getByText('Former manager')).toHaveAttribute('title', 'Former manager');
});

// The viewer's Team is Team 1 by default. Team 3 loses game 1 in the six-Team fixture, so it is the eliminated viewer.
const asViewer = (teamId) => ({ data: { ...leagueResponse().data, viewerTeamId: teamId } });
// The row a Team box draws: its first child (the box itself carries the test id and the attributes).
const rowOf = (testId) => screen.getByTestId(testId).firstElementChild; // eslint-disable-line testing-library/no-node-access
// The value the element's own style rule declares. jsdom cannot resolve a var() colour, so getComputedStyle cannot tell
// the tokens apart; the declared text can.
const declared = (el, property) => {
  const classes = Array.from(el.classList).map((c) => `.${c}`); // eslint-disable-line testing-library/no-node-access
  return Array.from(document.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter((rule) => classes.includes(rule.selectorText))
    .map((rule) => rule.style.getPropertyValue(property))
    .filter(Boolean)
    .pop();
};

test('the viewer\'s row is Play blue while the viewer\'s Team is alive', async () => {
  mockGetByUrl({
    '/api/league/1': leagueResponse(),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(declared(rowOf('bracket-bye-1'), 'background-color')).toBe('var(--ps-play)');
  expect(declared(rowOf('bracket-bye-1'), 'color')).toBe('var(--ps-play-ink)');
});

test('an eliminated viewer\'s row drops the Play-blue fill and prints Dim, and keeps its arrow and You tag', async () => {
  mockGetByUrl({
    '/api/league/1': asViewer(3),
    '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
  });
  renderBracket();

  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  const team = screen.getByTestId('bracket-team-1-3');
  expect(team).toHaveAttribute('data-viewer', 'true');
  expect(team).toHaveAttribute('data-eliminated', 'true');
  expect(declared(rowOf('bracket-team-1-3'), 'background-color')).toBe('transparent');
  expect(declared(rowOf('bracket-team-1-3'), 'color')).toBe('var(--ps-dim)');
  expect(within(team).getByText('You')).toBeInTheDocument();
  expect(team.querySelector('svg')).toBeInTheDocument(); // eslint-disable-line testing-library/no-node-access
});

test('a winner flash washes the viewer\'s lit row only, and another Team\'s advancing row gets no wash', async () => {
  weekFive();
  renderBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(rowOf('bracket-team-3-1')).not.toHaveClass('bracket-flash');

  rereadWeekSix({
    ...SIX_TEAM_PLAYOFF,
    rounds: [SIX_TEAM_PLAYOFF.rounds[0], { ...SIX_TEAM_PLAYOFF.rounds[1], games: [game(3, 1, 6, 70, 60, 1), game(4, 2, 5, 60, 50, 2)] }, SIX_TEAM_PLAYOFF.rounds[2]],
  }, LINKED_CONSOLATION);
  await waitFor(() => expect(screen.getByTestId('bracket-team-3-1')).toHaveClass('scored'));
  expect(rowOf('bracket-team-3-1')).toHaveClass('bracket-flash');
  expect(screen.getByTestId('bracket-team-4-2')).toHaveClass('scored');
  expect(rowOf('bracket-team-4-2')).not.toHaveClass('bracket-flash');
});

test('a re-read that drops the Consolation bracket returns the viewer to Playoffs', async () => {
  weekFive();
  renderBracket();
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  fireEvent.click(screen.getByRole('radio', { name: 'Consolation' }));
  expect(screen.getByRole('heading', { level: 2, name: 'Consolation bracket' })).toBeInTheDocument();

  rereadWeekSix(SIX_TEAM_PLAYOFF, null);
  await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
  expect(screen.queryByRole('radio', { name: 'Consolation' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { level: 2, name: 'Consolation bracket' })).not.toBeInTheDocument();
});

// A game link's name is one sentence (#3501); its printed rows are aria-hidden, so the sentence is the whole name.
describe('a game link is named by one sentence (#3501)', () => {
  test('a final game names both Teams with seed, score and the advance mark, and ends with Final', async () => {
    restingBracket();
    await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
    expect(screen.getByTestId('bracket-game-1')).toHaveAccessibleName('Seed 3 Charlie, 100 points, versus Seed 6 Foxtrot, Advanced, 90 points, Final');
    expect(screen.getByTestId('bracket-team-1-3')).toHaveAttribute('aria-hidden', 'true');
  });

  test('an unplayed game with the viewer names the viewer as You, and has no Final', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      '/api/league/1/matchups?week=5': { data: [] },
    });
    renderBracket();
    await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, 0 points, versus Seed 6 Foxtrot, 0 points');
  });

  test('the champion\'s side in a complete season\'s final names it Champion', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ season_status: 'complete' }),
      '/api/league/1/bracket': bracketResponse({ playoff: COMPLETE_SEASON, championTeamId: 1 }),
      '/api/league/1/matchups?week=4': { data: [] },
    });
    renderBracket();
    await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
    expect(screen.getByTestId('bracket-game-5')).toHaveAccessibleName('Seed 1 Alpha, You, Champion, 100 points, versus Seed 5 Echo, 100 points, Final');
  });

  test('a live score the current week\'s Matchups read is the figure the name says, as a number', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      // The Matchups list sends a decimal column as a string; the name reads "104.2", as the row prints it.
      '/api/league/1/matchups?week=5': { data: [weekRow(3, '104.20', '70.30')] },
    });
    renderBracket();

    await waitFor(() => expect(scoreIn('bracket-team-3-1', '104.2')).toBeInTheDocument());
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, 104.2 points, versus Seed 6 Foxtrot, 70.3 points, Live');
  });

  test('a side with no seed is named without the word Seed, by the label its row prints', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse(),
      '/api/league/1/bracket': bracketResponse({
        playoff: { seeds: [], rounds: [{ round: 1, week: 4, games: [game(1, 7, 8, 60, 50)], byeTeamIds: [] }] },
      }),
      '/api/league/1/matchups?week=4': { data: [] },
    });
    renderBracket();
    await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
    expect(screen.getByTestId('bracket-game-1')).toHaveAccessibleName('Former manager, 60 points, versus Former manager, 50 points');
  });
});

// A game box's state (#3505): a caption above its box, the scores held back before kickoff, and the state said at the end
// of the link's name. The League's current week is 5: games 3 and 4 are in it, games 1 and 2 are final in week 4.
describe('a game box says its state (#3505)', () => {
  const KICKOFF = '2026-12-20T18:00:00Z';
  const atWeekFive = (rows) => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      '/api/league/1/matchups?week=5': { data: rows },
    });
    renderBracket();
  };

  test('a scheduled game captions its Kickoff, prints no score, and names the Kickoff with no points', async () => {
    atWeekFive([weekRow(3, 0, 0, { status: 'scheduled', first_kickoff_at: KICKOFF })]);
    const kickoff = formatKickoff(KICKOFF);

    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe(kickoff));
    expect(declared(screen.getByTestId('bracket-state-3'), 'color')).toBe('var(--ps-dim)');
    expect(scoreIn('bracket-team-3-1', '0')).not.toBeVisible();
    expect(scoreIn('bracket-team-3-6', '0')).not.toBeVisible();
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName(`Seed 1 Alpha, You, versus Seed 6 Foxtrot, Kickoff ${kickoff}`);
  });

  test('a scheduled game with no Kickoff captions Scheduled and names it so', async () => {
    atWeekFive([weekRow(3, 0, 0, { status: 'scheduled', first_kickoff_at: null })]);

    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Scheduled'));
    expect(scoreIn('bracket-team-3-1', '0')).not.toBeVisible();
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, versus Seed 6 Foxtrot, Scheduled');
  });

  test('a live game captions Live in Accent, prints its scores, and names Live', async () => {
    atWeekFive([weekRow(3, '12.40', '3.00')]);

    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live'));
    expect(declared(screen.getByTestId('bracket-state-3'), 'color')).toBe('var(--ps-accent)');
    expect(scoreIn('bracket-team-3-1', '12.4')).toBeInTheDocument();
    expect(scoreIn('bracket-team-3-6', '3')).toBeInTheDocument();
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, 12.4 points, versus Seed 6 Foxtrot, 3 points, Live');
  });

  test('a played game captions Awaiting final, prints its scores, and names Awaiting final', async () => {
    atWeekFive([weekRow(3, 70, 60, { status: 'played' })]);

    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Awaiting final'));
    expect(scoreIn('bracket-team-3-1', '70')).toBeInTheDocument();
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, 70 points, versus Seed 6 Foxtrot, 60 points, Awaiting final');
  });

  test('a final game captions Final in any week, and its name keeps the #3501 sentence', async () => {
    atWeekFive([weekRow(3, 40, 30)]);

    await waitFor(() => expect(scoreIn('bracket-team-3-1', '40')).toBeInTheDocument());
    expect(screen.getByTestId('bracket-state-1').textContent).toBe('Final');
    expect(screen.getByTestId('bracket-game-1')).toHaveAccessibleName('Seed 3 Charlie, 100 points, versus Seed 6 Foxtrot, Advanced, 90 points, Final');
  });

  test('a current-week game with status null has no caption, and keeps its scores and its name', async () => {
    atWeekFive([weekRow(3, 40, 30, { status: null })]);

    await waitFor(() => expect(scoreIn('bracket-team-3-1', '40')).toBeInTheDocument());
    expect(screen.queryByTestId('bracket-state-3')).not.toBeInTheDocument();
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, 40 points, versus Seed 6 Foxtrot, 30 points');
  });

  test('a current-week game the Matchups list leaves out has no caption', async () => {
    atWeekFive([weekRow(3, 40, 30)]);

    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live'));
    expect(screen.queryByTestId('bracket-state-4')).not.toBeInTheDocument();
  });

  test('a Matchup marked final before the bracket reads it final is Awaiting final, and its name says so', async () => {
    atWeekFive([weekRow(3, 70, 60, { status: 'final' })]);

    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Awaiting final'));
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, 70 points, versus Seed 6 Foxtrot, 60 points, Awaiting final');
  });

  test('the skeleton holds until the week\'s Matchups settle, so a first paint never prints 0 and 0 with no state', async () => {
    const MATCHUPS = '/api/league/1/matchups?week=5';
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      [MATCHUPS]: { data: [] },
    });
    // The week's Matchups answer only when the test says so; every other GET keeps the answer mocked above.
    const answered = apiClient.get.getMockImplementation();
    let answerMatchups;
    apiClient.get.mockImplementation((url) => (url === MATCHUPS
      ? new Promise((resolve) => { answerMatchups = resolve; })
      : answered(url)));
    renderBracket();

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(MATCHUPS));
    await act(() => new Promise((resolve) => { setTimeout(resolve, 0); }));
    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('bracket-game-3')).not.toBeInTheDocument();

    await act(async () => answerMatchups({ data: [weekRow(3, 0, 0, { status: 'scheduled', first_kickoff_at: KICKOFF })] }));
    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe(formatKickoff(KICKOFF)));
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(scoreIn('bracket-team-3-1', '0')).not.toBeVisible();
  });

  test('a week\'s Matchups that fail render the bracket with its scores and no captions', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({
        playoff: {
          ...SIX_TEAM_PLAYOFF,
          rounds: [SIX_TEAM_PLAYOFF.rounds[0], { ...SIX_TEAM_PLAYOFF.rounds[1], games: [game(3, 1, 6, 40, 30), game(4, 2, 5, 0, 0)] }, SIX_TEAM_PLAYOFF.rounds[2]],
        },
      }),
      '/api/league/1/matchups?week=5': { reject: new Error('matchups unavailable') },
    });
    renderBracket();

    expect(await screen.findByTestId('bracket-game-3')).toBeInTheDocument();
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(scoreIn('bracket-team-3-1', '40')).toBeVisible();
    expect(scoreIn('bracket-team-3-6', '30')).toBeVisible();
    expect(screen.queryByTestId('bracket-state-3')).not.toBeInTheDocument();
  });
});

// A League reload the test controls (#3509): the next GET of `url` waits until `release` answers it. Every other GET is
// answered as the mock before it was.
const holdNext = (url) => {
  const answered = apiClient.get.getMockImplementation();
  const hold = { release: () => {} };
  apiClient.get.mockImplementation((requested) => (requested === url
    ? new Promise((resolve) => { hold.release = resolve; })
    : answered(requested)));
  return hold;
};

describe('a League reload keeps the bracket on screen (#3509)', () => {
  // Week six: round three has game 5, and the week's Matchups answer `matchups`.
  const advanceToWeekSix = (matchups) => {
    const playoff = {
      ...SIX_TEAM_PLAYOFF,
      rounds: [SIX_TEAM_PLAYOFF.rounds[0], SIX_TEAM_PLAYOFF.rounds[1], { round: 3, week: 6, games: [game(5, 1, 6, 0, 0)], byeTeamIds: [] }],
    };
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 6 }),
      '/api/league/1/bracket': bracketResponse({ playoff }),
      '/api/league/1/matchups?week=6': matchups,
    });
  };

  test('a reload after the first load keeps the frame, so the CHAMPION banner stays held and nothing remounts', async () => {
    completeSeason();
    renderBracket();

    expect(await screen.findByTestId('bracket-champion')).toHaveAttribute('data-state', 'playing');
    fireEvent.animationEnd(championBanner());
    expect(championBanner()).toHaveAttribute('data-state', 'held');
    const frame = screen.getByTestId('bracket-frame');
    const banner = championBanner();
    const box = screen.getByTestId('bracket-team-5-1');
    const connector = connectors()[0];

    const hold = holdNext('/api/league/1');
    act(() => { clearLeagueCache('1'); });
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(screen.getByTestId('bracket-frame')).toBe(frame);

    await act(async () => { hold.release(leagueResponse({ season_status: 'complete', name: 'MinneApple II' })); });
    expect(await screen.findByRole('heading', { level: 1, name: 'MinneApple II' })).toBeInTheDocument();
    expect(screen.getByTestId('bracket-frame')).toBe(frame);
    expect(championBanner()).toBe(banner);
    expect(championBanner()).toHaveAttribute('data-state', 'held');
    expect(screen.getByTestId('bracket-team-5-1')).toBe(box);
    expect(connectors()[0]).toBe(connector);
    expect(seenKeys()).toHaveLength(1);
  });

  test('a first load still holds the skeleton until the League row lands, so the frame never mounts without its League', async () => {
    mockGetByUrl({
      '/api/league/1': { pending: true },
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
    });
    renderBracket();

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/league/1/bracket'));
    await act(() => new Promise((resolve) => { setTimeout(resolve, 0); }));
    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('bracket-frame')).not.toBeInTheDocument();
  });

  test('a Score flash the reload keeps does not replay: the score figure is the same node', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      '/api/league/1/matchups?week=5': { data: [weekRow(3, 40, 30)] },
    });
    renderBracket();
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '40')).toBeInTheDocument());

    const feed = subscribeToScoreFeed.mock.calls.at(-1)[1];
    act(() => {
      feed.onScores({ week: 5, scored: [{ matchupId: 3, homeScore: 44, awayScore: 30, status: 'live' }] });
    });
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '44')).toHaveClass('scored'));
    const figure = scoreIn('bracket-team-3-1', '44');

    const hold = holdNext('/api/league/1');
    act(() => { clearLeagueCache('1'); });
    await act(async () => { hold.release(leagueResponse({ current_week: 5, name: 'Renamed' })); });
    expect(await screen.findByRole('heading', { level: 1, name: 'Renamed' })).toBeInTheDocument();
    expect(scoreIn('bracket-team-3-1', '44')).toBe(figure);
    expect(figure).toHaveClass('scored');
  });

  test('a week advance hides a current-week score until that week\'s Matchups settle, and keeps a final game\'s figures', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      '/api/league/1/matchups?week=5': { data: [weekRow(3, '12.40', '3.00')] },
    });
    renderBracket();
    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live'));
    const frame = screen.getByTestId('bracket-frame');

    advanceToWeekSix({ data: [] });
    const hold = holdNext('/api/league/1/matchups?week=6');
    act(() => { clearLeagueCache('1'); });

    expect(await screen.findByTestId('bracket-game-5')).toBeInTheDocument();
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(screen.getByTestId('bracket-frame')).toBe(frame);
    expect(scoreIn('bracket-team-5-1', '0')).not.toBeVisible();
    expect(screen.queryByTestId('bracket-state-5')).not.toBeInTheDocument();
    expect(screen.getByTestId('bracket-game-5')).toHaveAccessibleName('Seed 1 Alpha, You, versus Seed 6 Foxtrot');
    expect(scoreIn('bracket-team-1-3', '100')).toBeVisible();

    await act(async () => { hold.release({ data: [weekRow(5, '7.00', '3.00', { week: 6 })] }); });
    await waitFor(() => expect(screen.getByTestId('bracket-state-5').textContent).toBe('Live'));
    expect(scoreIn('bracket-team-5-1', '7')).toBeVisible();
    expect(scoreIn('bracket-team-5-1', '7')).not.toHaveClass('scored');
  });

  test('a week\'s Matchups that fail release the hold: the scores print with no caption', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      '/api/league/1/matchups?week=5': { data: [weekRow(3, '12.40', '3.00')] },
    });
    renderBracket();
    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live'));

    advanceToWeekSix({ reject: new Error('matchups unavailable') });
    act(() => { clearLeagueCache('1'); });

    expect(await screen.findByTestId('bracket-game-5')).toBeInTheDocument();
    await waitFor(() => expect(scoreIn('bracket-team-5-1', '0')).toBeVisible());
    expect(screen.queryByTestId('bracket-state-5')).not.toBeInTheDocument();
  });

  test('a phone round picker keeps the viewer\'s round through a reload that changes nothing, and follows the round being played', async () => {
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
      weekFive();
      renderBracket();
      await screen.findByRole('heading', { level: 2, name: 'Playoff bracket' });
      expect(screen.getByRole('radio', { name: 'Semifinals' })).toBeChecked();
      fireEvent.click(screen.getByRole('radio', { name: 'Round 1' }));
      expect(screen.getByRole('radio', { name: 'Round 1' })).toBeChecked();
      const frame = screen.getByTestId('bracket-frame');

      const hold = holdNext('/api/league/1');
      act(() => { clearLeagueCache('1'); });
      await act(async () => { hold.release(leagueResponse({ current_week: 5, name: 'Renamed' })); });
      expect(await screen.findByRole('heading', { level: 1, name: 'Renamed' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Round 1' })).toBeChecked();
      expect(screen.getByTestId('bracket-frame')).toBe(frame);

      advanceToWeekSix({ data: [] });
      act(() => { clearLeagueCache('1'); });
      await waitFor(() => expect(screen.getByRole('radio', { name: 'Final' })).toBeChecked());
    } finally {
      if (original) window.matchMedia = original;
      else delete window.matchMedia;
    }
  });
});

// The week a game left (#3521). While the bracket re-read after an advance is in flight, the stale bracket still has that
// week's games, and they keep the state and figures the page showed for them, not the new week's empty Matchups.
describe('a game of the week just left keeps its state until the bracket re-read lands (#3521)', () => {
  const BRACKET = '/api/league/1/bracket';
  const WEEK_SIX_MATCHUPS = '/api/league/1/matchups?week=6';

  // Week six's bracket: round two as it was, with game 3 as given, and round three with game 5, which week five's lacks.
  const weekSixBracket = (game3) => bracketResponse({
    playoff: {
      ...SIX_TEAM_PLAYOFF,
      rounds: [
        SIX_TEAM_PLAYOFF.rounds[0],
        { ...SIX_TEAM_PLAYOFF.rounds[1], games: [game3, game(4, 2, 5, 0, 0)] },
        { round: 3, week: 6, games: [game(5, 1, 6, 0, 0)], byeTeamIds: [] },
      ],
    },
  });

  // The League on week five, its week's Matchups list as given.
  const atWeekFive = (rows) => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      [BRACKET]: bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      '/api/league/1/matchups?week=5': { data: rows },
    });
    renderBracket();
  };

  // The League advances to week six; the bracket re-read is held until the test releases it.
  const advanceHeld = (sixMatchups) => {
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 6, name: 'MinneApple II' }),
      [BRACKET]: bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      [WEEK_SIX_MATCHUPS]: sixMatchups,
    });
    const hold = holdNext(BRACKET);
    act(() => { clearLeagueCache('1'); });
    return hold;
  };

  // The advance's League row and week-six Matchups have landed; the bracket re-read is still held.
  const settleAdvance = async () => {
    expect(await screen.findByRole('heading', { level: 1, name: 'MinneApple II' })).toBeInTheDocument();
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(WEEK_SIX_MATCHUPS));
    await act(() => new Promise((resolve) => { setTimeout(resolve, 0); }));
  };

  test('(a) the hold: while the re-read is in flight the game keeps its Live caption and figures, and its landed answer shows final', async () => {
    atWeekFive([weekRow(3, 40, 30)]);
    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live'));

    // Week six's list has one row, so the score flash's comparison runs when the re-read lands.
    const hold = advanceHeld({ data: [weekRow(5, 0, 0, { week: 6, status: 'scheduled' })] });
    await settleAdvance();

    expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live');
    expect(scoreIn('bracket-team-3-1', '40')).toBeVisible();
    expect(scoreIn('bracket-team-3-6', '30')).toBeVisible();
    expect(scoreIn('bracket-team-1-3', '100')).toBeVisible();

    await act(async () => { hold.release(weekSixBracket(game(3, 1, 6, 70, 60, 1))); });
    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Final'));
    expect(scoreIn('bracket-team-3-1', '70')).toBeVisible();
    expect(scoreIn('bracket-team-3-1', '70')).not.toHaveClass('scored');
  });

  test('(b) the hold releases: when the re-read lands its own figures show, and the held ones are gone', async () => {
    atWeekFive([weekRow(3, 40, 30)]);
    await waitFor(() => expect(screen.getByTestId('bracket-state-3').textContent).toBe('Live'));

    const hold = advanceHeld({ data: [] });
    await settleAdvance();
    await act(async () => { hold.release(weekSixBracket(game(3, 1, 6, 12, 9))); });

    await waitFor(() => expect(scoreIn('bracket-team-3-1', '12')).toBeVisible());
    expect(within(screen.getByTestId('bracket-team-3-1')).queryByText('40')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bracket-state-3')).not.toBeInTheDocument();
  });

  test('(c) no caption is invented: a game the week\'s Matchups leave out keeps the bracket\'s figures and no caption while the re-read is held', async () => {
    atWeekFive([]);
    await screen.findByTestId('bracket-game-3');

    advanceHeld({ data: [] });
    await settleAdvance();

    expect(screen.queryByTestId('bracket-state-3')).not.toBeInTheDocument();
    expect(scoreIn('bracket-team-3-1', '0')).toBeVisible();
  });
});

describe('the bracket paints from the device copy (ADR 0074)', () => {
  beforeEach(() => {
    releaseDevice();
    claimDevice({ id: 1 });
  });

  afterEach(() => releaseDevice());

  // A last visit left copies of the league row, the bracket and week four's Matchups; the Matchups list has game 2 only.
  const saveLastVisit = () => {
    saveDeviceCopy(['league', '1'], leagueResponse().data);
    saveDeviceCopy(['league-bracket', '1'], bracketResponse({ playoff: SIX_TEAM_PLAYOFF }).data);
    saveDeviceCopy(['league-matchups', '1', '4'], [weekRow(2, 80, 95, { week: 4, status: 'played' })]);
  };
  // The network's Matchups list for week four: the same single row the copy has.
  const networkMatchups = () => ({ '/api/league/1/matchups?week=4': { data: [weekRow(2, 80, 95, { week: 4, status: 'played' })] } });
  // Round one with game one's home score as given; the bracket answer that scores game one differently.
  const roundOneWith = (gameOne) => ({
    ...SIX_TEAM_PLAYOFF,
    rounds: [{ ...SIX_TEAM_PLAYOFF.rounds[0], games: [gameOne, SIX_TEAM_PLAYOFF.rounds[0].games[1]] }, SIX_TEAM_PLAYOFF.rounds[1], SIX_TEAM_PLAYOFF.rounds[2]],
  });

  test('paints the copies of the league row, the bracket and the week\'s Matchups while every request is out', () => {
    saveLastVisit();
    apiClient.get.mockReturnValue(new Promise(() => {}));
    renderBracket();

    expect(screen.getByTestId('bracket-frame')).toBeInTheDocument();
    expect(screen.getByTestId('bracket-game-1')).toBeInTheDocument();
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
  });

  test('takes the bracket answer: a game it scores differently shows the new score in the same frame, and the copy holds it', async () => {
    saveLastVisit();
    mockGetByUrl({ '/api/league/1': leagueResponse(), ...networkMatchups() });
    const hold = holdNext('/api/league/1/bracket');
    renderBracket();
    const frame = screen.getByTestId('bracket-frame');
    expect(scoreIn('bracket-team-1-3', '100')).toBeVisible();

    await act(async () => { hold.release(bracketResponse({ playoff: roundOneWith(game(1, 3, 6, 110, 90, 6)) })); });
    await waitFor(() => expect(scoreIn('bracket-team-1-3', '110')).toBeVisible());
    expect(screen.getByTestId('bracket-frame')).toBe(frame);
    expect(readDeviceCopy(['league-bracket', '1'])?.data.playoff.rounds[0].games[0].homeScore).toBe(110);
  });

  test('a score the copy shows and the answer changes plays no Score flash', async () => {
    saveLastVisit();
    mockGetByUrl({ '/api/league/1': leagueResponse(), ...networkMatchups() });
    const hold = holdNext('/api/league/1/bracket');
    renderBracket();
    expect(scoreIn('bracket-team-1-3', '100')).not.toHaveClass('scored');

    await act(async () => { hold.release(bracketResponse({ playoff: roundOneWith(game(1, 3, 6, 110, 90, 6)) })); });
    await waitFor(() => expect(scoreIn('bracket-team-1-3', '110')).toBeVisible());
    expect(scoreIn('bracket-team-1-3', '110')).not.toHaveClass('scored');
  });

  test('a 500 on the bracket read while a copy is on screen shows the error alone, and the copy stays on the device', async () => {
    saveLastVisit();
    mockGetByUrl({
      '/api/league/1': leagueResponse(),
      ...networkMatchups(),
      '/api/league/1/bracket': { reject: Object.assign(new Error('bracket unavailable'), { response: { status: 500, data: {} } }) },
    });
    renderBracket();

    expect(await screen.findByTestId('league-bracket-error')).toHaveTextContent('bracket unavailable');
    expect(screen.queryByTestId('bracket-frame')).not.toBeInTheDocument();
    expect(readDeviceCopy(['league-bracket', '1'])).toBeTruthy();
  });

  test('a 403 on the bracket read removes the bracket copy', async () => {
    saveLastVisit();
    mockGetByUrl({
      '/api/league/1': leagueResponse(),
      ...networkMatchups(),
      '/api/league/1/bracket': { reject: Object.assign(new Error('forbidden'), { response: { status: 403, data: {} } }) },
    });
    renderBracket();

    expect(await screen.findByTestId('league-bracket-error')).toBeInTheDocument();
    expect(readDeviceCopy(['league-bracket', '1'])).toBeUndefined();
  });

  test('a first visit leaves device copies of the league row, the bracket and the week\'s Matchups', async () => {
    mockGetByUrl({
      '/api/league/1': leagueResponse(),
      '/api/league/1/bracket': bracketResponse({ playoff: SIX_TEAM_PLAYOFF }),
      ...networkMatchups(),
    });
    renderBracket();

    await screen.findByTestId('bracket-frame');
    await waitFor(() => expect(readDeviceCopy(['league', '1'])).toBeTruthy());
    await waitFor(() => expect(readDeviceCopy(['league-bracket', '1'])).toBeTruthy());
    await waitFor(() => expect(readDeviceCopy(['league-matchups', '1', '4'])).toBeTruthy());
  });

  test('a current-week game the copy has not final shows its figure while the week\'s Matchups are out', () => {
    saveDeviceCopy(['league', '1'], leagueResponse({ current_week: 5 }).data);
    saveDeviceCopy(['league-bracket', '1'], bracketResponse({ playoff: playoffWith(game(3, 1, 6, 40, 30)) }).data);
    saveDeviceCopy(['league-matchups', '1', '5'], []);
    apiClient.get.mockReturnValue(new Promise(() => {}));
    renderBracket();

    // Game three is week five's and not final. The copy holds week five's Matchups list, so its figures show, not held.
    expect(scoreIn('bracket-team-3-1', '40')).toBeVisible();
    expect(scoreIn('bracket-team-3-6', '30')).toBeVisible();
  });

  test('a Matchups answer that replaces a copy plays no Score flash, though the bracket has already answered', async () => {
    saveDeviceCopy(['league', '1'], leagueResponse({ current_week: 5 }).data);
    saveDeviceCopy(['league-bracket', '1'], bracketResponse({ playoff: playoffWith(game(3, 1, 6, 40, 30)) }).data);
    saveDeviceCopy(['league-matchups', '1', '5'], [weekRow(3, 40, 30)]);
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 5 }),
      '/api/league/1/bracket': bracketResponse({ playoff: playoffWith(game(3, 1, 6, 40, 30)) }),
      '/api/league/1/matchups?week=5': { data: [weekRow(3, 44, 30)] },
    });
    const hold = holdNext('/api/league/1/matchups?week=5');
    renderBracket();
    await act(() => new Promise((resolve) => { setTimeout(resolve, 0); }));
    expect(scoreIn('bracket-team-3-1', '40')).toBeVisible();

    await act(async () => { hold.release({ data: [weekRow(3, 44, 30)] }); });
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '44')).toBeVisible());
    expect(scoreIn('bracket-team-3-1', '44')).not.toHaveClass('scored');

    // Both answers are on screen now, so the feed's next figure flashes.
    const feed = subscribeToScoreFeed.mock.calls.at(-1)[1];
    act(() => {
      feed.onScores({ week: 5, scored: [{ matchupId: 3, homeScore: 45, awayScore: 30, status: 'live' }] });
    });
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '45')).toHaveClass('scored'));
  });

  test('a copy with a game not final does not flash its advancing Team when the answer turns the game final', async () => {
    saveLastVisit();
    mockGetByUrl({
      '/api/league/1': leagueResponse(),
      '/api/league/1/bracket': bracketResponse({ playoff: playoffWith(game(3, 1, 6, 70, 60, 1)) }),
      ...networkMatchups(),
    });
    renderBracket();

    await waitFor(() => expect(scoreIn('bracket-team-3-1', '70')).toBeInTheDocument());
    expect(screen.getByTestId('bracket-team-3-1')).not.toHaveClass('scored');
  });

  test('a first refresh after a week advance reads the bracket once, when the League copy is a week behind', async () => {
    saveDeviceCopy(['league', '1'], leagueResponse({ current_week: 5 }).data);
    saveDeviceCopy(['league-bracket', '1'], bracketResponse({ playoff: SIX_TEAM_PLAYOFF }).data);
    saveDeviceCopy(['league-matchups', '1', '5'], []);
    const weekSix = {
      ...SIX_TEAM_PLAYOFF,
      rounds: [SIX_TEAM_PLAYOFF.rounds[0], SIX_TEAM_PLAYOFF.rounds[1], { round: 3, week: 6, games: [game(5, 1, 6, 0, 0)], byeTeamIds: [] }],
    };
    mockGetByUrl({
      '/api/league/1': leagueResponse({ current_week: 6 }),
      '/api/league/1/bracket': bracketResponse({ playoff: weekSix }),
      '/api/league/1/matchups?week=5': { data: [] },
      '/api/league/1/matchups?week=6': { data: [] },
    });
    renderBracket();

    expect(await screen.findByTestId('bracket-game-5')).toBeInTheDocument();
    // The copy's week is no baseline: the network's League row is, so the week did not change after the first read.
    expect(apiClient.get.mock.calls.filter(([url]) => url === '/api/league/1/bracket')).toHaveLength(1);
    expect(readDeviceCopy(['league-bracket', '1'])).toBeTruthy();
  });

  // The refresh after an advance: the League row, the bracket and week five's Matchups start as copies and answer in
  // the order each test gives. `answer(url, body)` releases a GET of `urls` once the page has made it.
  const LEAGUE = '/api/league/1';
  const BRACKET = '/api/league/1/bracket';
  const WEEK_FIVE = '/api/league/1/matchups?week=5';
  const WEEK_SIX = '/api/league/1/matchups?week=6';
  const holdUrls = (urls) => {
    const answered = apiClient.get.getMockImplementation();
    const waiting = new Map();
    apiClient.get.mockImplementation((requested) => (urls.includes(requested)
      ? new Promise((resolve) => { waiting.set(requested, resolve); })
      : answered(requested)));
    return async (url, body) => {
      await waitFor(() => expect(waiting.has(url)).toBe(true));
      await act(async () => { waiting.get(url)(body); });
    };
  };
  const saveWeekFiveCopies = () => {
    saveDeviceCopy(['league', '1'], leagueResponse({ current_week: 5 }).data);
    saveDeviceCopy(['league-bracket', '1'], bracketResponse({ playoff: SIX_TEAM_PLAYOFF }).data);
    saveDeviceCopy(['league-matchups', '1', '5'], [weekRow(3, 40, 30)]);
  };
  // The bracket the advance leaves: game three settled (Team 1 advanced, 70 and 60), round three is week six's, with game five.
  const advancedBracket = {
    ...SIX_TEAM_PLAYOFF,
    rounds: [
      SIX_TEAM_PLAYOFF.rounds[0],
      { ...SIX_TEAM_PLAYOFF.rounds[1], games: [game(3, 1, 6, 70, 60, 1), game(4, 2, 5, 80, 95, 5)] },
      { round: 3, week: 6, games: [game(5, 1, 2, 0, 0)], byeTeamIds: [] },
    ],
  };

  test('a bracket that answers before the League row settles game three at its final, and game five holds its scores until week six\'s Matchups land', async () => {
    saveWeekFiveCopies();
    mockGetByUrl({
      [LEAGUE]: leagueResponse({ current_week: 6 }),
      [BRACKET]: bracketResponse({ playoff: advancedBracket }),
      [WEEK_FIVE]: { data: [weekRow(3, 40, 30)] },
      [WEEK_SIX]: { data: [weekRow(5, '7.00', '3.00', { week: 6 })] },
    });
    const answer = holdUrls([LEAGUE, BRACKET, WEEK_FIVE, WEEK_SIX]);
    renderBracket();
    expect(scoreIn('bracket-team-3-1', '40')).toBeVisible();

    await answer(BRACKET, bracketResponse({ playoff: advancedBracket }));
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '70')).toBeVisible());
    expect(scoreIn('bracket-team-5-1', '0')).not.toBeVisible();
    expect(scoreIn('bracket-team-5-2', '0')).not.toBeVisible();
    expect(screen.getByTestId('bracket-game-5')).toHaveAccessibleName('Seed 1 Alpha, You, versus Seed 2 Bravo');

    await answer(LEAGUE, leagueResponse({ current_week: 6 }));
    expect(scoreIn('bracket-team-5-1', '0')).not.toBeVisible();

    await answer(WEEK_SIX, { data: [weekRow(5, '7.00', '3.00', { week: 6 })] });
    await waitFor(() => expect(screen.getByTestId('bracket-state-5').textContent).toBe('Live'));
    expect(scoreIn('bracket-team-5-1', '7')).toBeVisible();
    expect(scoreIn('bracket-team-5-1', '7')).not.toHaveClass('scored');
  });

  test('a League row that answers before the bracket holds game three at no score and no state, and the bracket\'s final shows once it lands', async () => {
    saveWeekFiveCopies();
    mockGetByUrl({
      [LEAGUE]: leagueResponse({ current_week: 6 }),
      [BRACKET]: bracketResponse({ playoff: advancedBracket }),
      [WEEK_FIVE]: { data: [weekRow(3, 40, 30)] },
      [WEEK_SIX]: { data: [] },
    });
    const answer = holdUrls([LEAGUE, BRACKET, WEEK_FIVE]);
    renderBracket();
    expect(scoreIn('bracket-team-3-1', '40')).toBeVisible();

    await answer(LEAGUE, leagueResponse({ current_week: 6 }));
    expect(scoreIn('bracket-team-3-1', '0')).not.toBeVisible();
    expect(scoreIn('bracket-team-3-6', '0')).not.toBeVisible();
    expect(screen.queryByTestId('bracket-state-3')).not.toBeInTheDocument();
    expect(screen.getByTestId('bracket-game-3')).toHaveAccessibleName('Seed 1 Alpha, You, versus Seed 6 Foxtrot');
    expect(scoreIn('bracket-team-1-3', '100')).toBeVisible();

    await answer(BRACKET, bracketResponse({ playoff: advancedBracket }));
    await waitFor(() => expect(scoreIn('bracket-team-3-1', '70')).toBeVisible());
    expect(scoreIn('bracket-team-3-1', '70')).not.toHaveClass('scored');
  });

  test('with nothing seeded, a League row a week behind holds the round the advance created rather than printing 0 and 0', async () => {
    mockGetByUrl({
      [LEAGUE]: leagueResponse({ current_week: 5 }),
      [BRACKET]: bracketResponse({ playoff: advancedBracket }),
      [WEEK_FIVE]: { data: [weekRow(3, 40, 30)] },
    });
    const answer = holdUrls([LEAGUE, BRACKET, WEEK_FIVE]);
    renderBracket();

    await answer(LEAGUE, leagueResponse({ current_week: 5 }));
    await answer(WEEK_FIVE, { data: [weekRow(3, 40, 30)] });
    await answer(BRACKET, bracketResponse({ playoff: advancedBracket }));
    expect(await screen.findByTestId('bracket-game-5')).toBeInTheDocument();
    expect(scoreIn('bracket-team-5-1', '0')).not.toBeVisible();
    expect(scoreIn('bracket-team-5-2', '0')).not.toBeVisible();
  });
});
