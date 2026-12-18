import React from 'react';
import { waitFor } from '@testing-library/react';
import { Route, useLocation } from 'react-router-dom';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import UserPage from './UserPage';
import { SnackbarProvider } from '../Snackbar/SnackbarProvider';
import { recordStartedIds } from '../../features/postgame-cutscene/model/sessionGuard';

// A Playoff result push tap opens /user?cutscene=<matchup>&league=<league> (ADR 0052
// amendment, #3512). The tap reads the Matchup's cutscene, and when the response
// does not hold it, opens that League's Bracket screen.

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));

jest.mock('../../utils/push', () => ({
  ...jest.requireActual('../../utils/push'),
  isPushSupported: jest.fn(() => false),
  fetchPushPublicKey: jest.fn(),
  getCurrentSubscription: jest.fn(),
}));

const POSTGAME = '/api/user/postgame-cutscenes';

const cutscene = (matchupId) => ({
  matchupId,
  leagueId: 3,
  leagueName: 'Sunday Ballers',
  season: 2026,
  week: 16,
  playoff: true,
  outcome: 'win',
  playoffScene: 'advanced',
  me: { teamId: 10, name: 'Crunchers', avatarUrl: null, avatarStaticUrl: null, score: 110 },
  opponent: { teamId: 11, name: 'Hitmen', avatarUrl: null, avatarStaticUrl: null, score: 100 },
  record: null,
  standing: null,
  awards: [],
  narrative: null,
  consolation: false,
  round: { name: 'Semifinals', next: 'Final' },
  seed: 2,
});

// Every other read answers an empty body; the cutscene list answers `cutscenes`.
function serveCutscenes(cutscenes) {
  apiClient.get.mockImplementation((url) => Promise.resolve(
    url.startsWith(POSTGAME) ? { data: { cutscenes } } : { data: [] }
  ));
}

// The location is read from a probe that renders under both routes.
let where;
function Where() {
  where = useLocation();
  return null;
}

function renderAt(route) {
  return renderWithProviders(
    <>
      <Where />
      <SnackbarProvider><UserPage /></SnackbarProvider>
    </>,
    {
      route,
      path: '/user',
      state: { user: { id: 1, username: 'alice' }, errors: { loginMessage: '', registrationMessage: '' } },
      routes: <Route path="/league/:leagueId/bracket" element={<Where />} />,
    }
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
});
afterEach(() => jest.clearAllMocks());

test('a Playoff result tap asks for its Matchup, and the params leave the URL once read', async () => {
  serveCutscenes([cutscene(7)]);
  renderAt('/user?cutscene=7&league=3');

  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${POSTGAME}?matchupId=7`));
  await waitFor(() => expect(where.search).toBe(''));
  expect(where.pathname).toBe('/user');
});

test('a Matchup the session guard lists still asks for its cutscene on a tap', async () => {
  recordStartedIds([7]);
  serveCutscenes([cutscene(7)]);
  renderAt('/user?cutscene=7&league=3');

  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${POSTGAME}?matchupId=7`));
  expect(where.pathname).toBe('/user');
});

test('when the response has no such Matchup the app opens that League\'s Bracket screen', async () => {
  serveCutscenes([cutscene(9)]);
  renderAt('/user?cutscene=7&league=3');

  await waitFor(() => expect(where.pathname).toBe('/league/3/bracket'));
  expect(where.search).toBe('');
});

test('with cutscenes turned off the tap opens the Bracket screen too', async () => {
  serveCutscenes([]);
  renderAt('/user?cutscene=7&league=3');

  await waitFor(() => expect(where.pathname).toBe('/league/3/bracket'));
});

test('a plain Home visit asks for the due list without a Matchup', async () => {
  serveCutscenes([cutscene(9)]);
  renderAt('/user');

  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(POSTGAME));
  expect(where.pathname).toBe('/user');
});
