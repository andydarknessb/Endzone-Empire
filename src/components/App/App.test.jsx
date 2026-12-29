import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { isPublicPath } from '../public/publicPaths';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import App from './App';
import apiClient from '../../api/apiClient';
import publicApiClient from '../../api/publicApiClient';
import { createDraftSocket } from '../../api/socket';
import { clearLeagueCache } from '../../hooks/useLeague';
import { SESSION_HINT_KEY } from '../../lib/sessionHint';
import { claimDevice, releaseDevice, saveDeviceCopy } from '../../lib/deviceCopy';
import { invalidate } from '../../lib/resourceCache';

// App's routes mount real page components (LeagueManagement, UserPage,
// DraftBoard, ...); every one of them fetches via apiClient (and DraftBoard
// opens a socket) as soon as it mounts. Mock both broadly here so routing
// tests don't trigger real network/socket activity — each page's own
// fetch/render behavior already has dedicated coverage in its own test file.
jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn(), put: jest.fn() },
}));
jest.mock('../../api/publicApiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
jest.mock('../../api/socket', () => ({
  createDraftSocket: jest.fn(),
  onReconnect: jest.fn((socket, handler) => socket.io.on('reconnect', handler)),
}));

const mockStore = configureMockStore([]);

function renderApp(hash, state = {}, configureApi) {
  window.location.hash = hash;
  apiClient.get.mockResolvedValue({ data: [] });
  publicApiClient.get.mockResolvedValue({ data: { rankings: [] } });
  createDraftSocket.mockReturnValue({
    on: jest.fn(),
    io: { on: jest.fn() },
    emit: jest.fn(),
    disconnect: jest.fn(),
  });
  if (configureApi) configureApi(); // runs after the defaults, before mount
  const store = mockStore({
    user: {},
    session: { resolved: true },
    errors: { loginMessage: '', registrationMessage: '' },
    ...state,
  });
  return { ...render(<Provider store={store}><App /></Provider>), store };
}

afterEach(() => {
  window.location.hash = '';
  jest.clearAllMocks();
});

const loggedOut = {};
const loggedIn = { id: 1, username: 'alice' };

test('"/" redirects to "/home", showing the Landing page when logged out', async () => {
  renderApp('#/', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Welcome to Endzone Empire' })).toBeInTheDocument();
});

// A hard load by a logged-in user starts with `user: {}` until SET_USER lands.
// Mounting the landing page in that window fires its two public GETs, and the
// redirect to /user then fires them again from PublicHighlights (#2097). The
// session hint says "someone was logged in here", so only then does /home wait.
describe('"/home" before the session is resolved (#2097)', () => {
  const landingHeading = { name: 'Welcome to Endzone Empire' };
  const publicUrls = () => publicApiClient.get.mock.calls.map(([url]) => url);

  afterEach(() => window.localStorage.removeItem(SESSION_HINT_KEY));

  test('waits on the loading box, with no public requests, when the device has a session hint', () => {
    window.localStorage.setItem(SESSION_HINT_KEY, '1');
    renderApp('#/home', { user: {}, session: { resolved: false } });

    expect(screen.getByRole('status', { name: 'Loading page' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', landingHeading)).not.toBeInTheDocument();
    expect(publicUrls()).not.toContain('/api/public/rankings');
    expect(publicUrls()).not.toContain('/api/public/recaps');
  });

  test('shows the landing page once the session is resolved as logged out', async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, '1');
    renderApp('#/home', { user: {}, session: { resolved: true } });

    expect(await screen.findByRole('heading', landingHeading)).toBeInTheDocument();
    expect(publicUrls()).toEqual(expect.arrayContaining(['/api/public/rankings', '/api/public/recaps']));
  });

  test('a visitor with no session hint gets the landing page without waiting', async () => {
    renderApp('#/home', { user: {}, session: { resolved: false } });

    expect(await screen.findByRole('heading', landingHeading)).toBeInTheDocument();
  });
});

// Home's h1: "Welcome back, alice" once the manager has a league, "Start a league
// tonight" on first run (the default mock here has no leagues).
const homeHeading = { level: 1, name: /^(?:Welcome back, alice|Start a league tonight)$/ };
// waitFor, not findBy: the h1 swaps from the greeting to first run once the leagues
// read lands, and a found element can be gone by the time it is asserted on.
const expectHomeHeading = () => waitFor(() => expect(screen.getByRole('heading', homeHeading)).toBeInTheDocument());

test('"/home" redirects to "/user" when already logged in', async () => {
  renderApp('#/home', { user: loggedIn });
  await expectHomeHeading();
});

test('"/login" shows the login form when logged out', async () => {
  renderApp('#/login', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  // No page to continue to here, so the guard's notice is absent
  expect(screen.queryByText('Log in to continue to this page.')).not.toBeInTheDocument();
});

test('"/login" redirects to "/user" when already logged in', async () => {
  renderApp('#/login', { user: loggedIn });
  await expectHomeHeading();
  expect(screen.queryByRole('heading', { name: 'Login' })).not.toBeInTheDocument();
});

test('"/registration" shows the registration form when logged out', async () => {
  renderApp('#/registration', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: /build your dream team today/i })).toBeInTheDocument();
});

test('"/registration" redirects to "/user" when already logged in', async () => {
  renderApp('#/registration', { user: loggedIn });
  await expectHomeHeading();
});

test('"/about" is visible whether logged out or in', async () => {
  renderApp('#/about', { user: loggedOut });
  expect(await screen.findByText('This about page is for anyone to read!')).toBeInTheDocument();
});

test('"/user" shows LoginPage (via ProtectedRoute) when logged out', async () => {
  renderApp('#/user', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
});

test('"/user" shows UserPage when logged in', async () => {
  renderApp('#/user', { user: loggedIn });
  await expectHomeHeading();
});

test('"/info" is protected: LoginPage when logged out, InfoPage when logged in', async () => {
  const { unmount } = renderApp('#/info', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/info', { user: loggedIn });
  expect(await screen.findByText('Info Page')).toBeInTheDocument();
});

test('"/league" is protected: LoginPage when logged out, LeagueManagement when logged in', async () => {
  const { unmount } = renderApp('#/league', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league', { user: loggedIn });
  expect(await screen.findByRole('heading', { name: 'My Leagues' })).toBeInTheDocument();
});

test('"/discover" is protected: LoginPage when logged out, LeagueDiscovery when logged in', async () => {
  const { unmount } = renderApp('#/discover', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/discover', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({ data: [] });
  });
  expect(await screen.findByRole('heading', { name: 'Discover Leagues' })).toBeInTheDocument();
});

test('"/team" is protected: LoginPage when logged out, the Lineup page when logged in', async () => {
  const { unmount } = renderApp('#/team', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  // The default apiClient mock resolves every GET (including /api/league,
  // the Lineup page's own league inventory read) to an empty array, so the
  // page renders its no-leagues empty state rather than a team header.
  renderApp('#/team', { user: loggedIn });
  expect(await screen.findByText(/not in a fantasy league yet/i)).toBeInTheDocument();
});

test('"/player" is protected: LoginPage when logged out, PlayerManagement when logged in', async () => {
  const { unmount } = renderApp('#/player', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  expect(screen.getByText('Log in to continue to this page.')).toBeInTheDocument();
  unmount();

  renderApp('#/player', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league') return Promise.resolve({ data: [] });
      return Promise.resolve({ data: { players: [], totalPages: 1 } });
    });
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Players' })).toBeInTheDocument();
});

test('"/league/:leagueId" is protected: LoginPage when logged out, LeagueDashboard when logged in', async () => {
  const { unmount } = renderApp('#/league/1', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1', { user: loggedIn }, () => {
    // URL-keyed (not ordered) because the Nav's NotificationBell also fetches
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league/1') {
        return Promise.resolve({ data: { league: { id: 1, name: 'Sunday Ballers', draft_status: 'pending', owner_id: 1, roster_limit: 15, max_teams: 10 }, teams: [] } });
      }
      if (url === '/api/user') return Promise.resolve({ data: { id: 1, username: 'alice' } });
      return Promise.resolve({ data: [] });
    });
  });
  // The redesigned dashboard page (src/pages/league-dashboard) renders the
  // league name as its h1 landmark, not the legacy page's plain heading.
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Sunday Ballers' })
  ).toBeInTheDocument();
});

test('"/league/:leagueId/matchups" no longer resolves — the standalone Matchups page was removed', async () => {
  renderApp('#/league/1/matchups', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({ data: [] });
  });
  // Falls through to the 404 fallback rather than rendering a matchups page.
  expect(await screen.findByRole('heading', { name: '404' })).toBeInTheDocument();
});

test('"/league/:leagueId/lineup" is protected and redirects to Team with the League selected', async () => {
  const { unmount } = renderApp('#/league/1/lineup', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/lineup', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league/1') return Promise.resolve({ data: { league: { id: 1, pickem_only: false } } });
      if (url === '/api/league') return Promise.resolve({ data: [{ id: 1, name: 'Sunday Ballers' }] });
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Lineup' })).toBeInTheDocument();
  expect(window.location.hash).toBe('#/team?leagueId=1');
});

test('"/league/:leagueId/lineup" carries a Bench what-if swap through to Team', async () => {
  // The Bench what-if card links to this legacy URL with the swap it found
  // (?swapOut=&swapIn=, #910) and Team is where Lineup reads it.
  // Red-tell: rebuilding the redirect target from leagueId alone, the way it
  // read before, drops both params and turns this red.
  renderApp('#/league/1/lineup?swapOut=11&swapIn=12', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league/1') return Promise.resolve({ data: { league: { id: 1, pickem_only: false } } });
      if (url === '/api/league') return Promise.resolve({ data: [{ id: 1, name: 'Sunday Ballers' }] });
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Lineup' })).toBeInTheDocument();
  expect(window.location.hash).toBe('#/team?swapOut=11&swapIn=12&leagueId=1');
});

test('"/league/:leagueId/matchups/:matchupId" is protected and renders the Matchup page when logged in', async () => {
  const { unmount } = renderApp('#/league/1/matchups/9', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/matchups/9', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league/1/matchups/9') {
        return Promise.resolve({
          data: {
            matchup: {
              id: 9, week: 3, season: 2026, home_score: '10', away_score: '8',
              final: false, is_playoff: false,
              home_team_name: 'Team A', away_team_name: 'Team B',
            },
            home: { teamId: 1, name: 'Team A', starters: [] },
            away: { teamId: 2, name: 'Team B', starters: [] },
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByText(/Week 3 Matchup/)).toBeInTheDocument();
});

test('"/league/:leagueId/draft" is protected and renders DraftBoard when logged in', async () => {
  const { unmount } = renderApp('#/league/1/draft', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/draft', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1 } });
  });
  expect(await screen.findByText('Draft Board')).toBeInTheDocument();
});

test('"/league/:leagueId/waivers" is protected and renders the Waivers page when logged in', async () => {
  const { unmount } = renderApp('#/league/1/waivers', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/waivers', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (String(url).startsWith('/api/waivers')) {
        return Promise.resolve({
          data: {
            league: { waiver_type: 'priority', waiver_period_hours: 24, faab_budget: 100 },
            myTeam: { id: 10, waiver_priority: 1, faab_remaining: 100 },
            myClaims: [],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByRole('heading', { name: 'Waivers' })).toBeInTheDocument();
});

test('"/league/:leagueId/trades" is protected and renders TradeCenter when logged in', async () => {
  const { unmount } = renderApp('#/league/1/trades', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/trades', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (String(url).startsWith('/api/trades')) {
        return Promise.resolve({ data: { myTeamId: 10, trades: [] } });
      }
      if (url === '/api/league/1') {
        return Promise.resolve({ data: { league: { id: 1, name: 'Sunday Ballers', owner_id: 99 }, teams: [] } });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByText('Trade Center')).toBeInTheDocument();
});

test('"/league/:leagueId/activity" is protected and renders TransactionLog when logged in', async () => {
  const { unmount } = renderApp('#/league/1/activity', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/activity', { user: loggedIn });
  expect(await screen.findByText('League Activity')).toBeInTheDocument();
});

test('"/players/:playerId" is protected and renders the format-aware profile when logged in', async () => {
  const { unmount } = renderApp('#/players/5', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/players/5', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/public/players/5') {
        return Promise.resolve({
          data: {
            playerId: 5,
            name: 'Patrick Mahomes',
            position: 'QB',
            nflTeam: 'KC',
            season: 2026,
            seasons: [{ season: 2026, status: 'pending' }],
            seasonSummary: null,
            weeklyLogPartial: false,
            recentGames: [],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByRole('heading', { name: 'Patrick Mahomes' })).toBeInTheDocument();
});

test('"/league/:leagueId/history" is protected and renders LeagueHistory when logged in', async () => {
  const { unmount } = renderApp('#/league/1/history', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/history', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({ data: { seasons: [] } });
  });
  expect(await screen.findByText('League History')).toBeInTheDocument();
});

test('"/league/:leagueId/trophies" is protected and renders the Trophy case when logged in', async () => {
  const { unmount } = renderApp('#/league/1/trophies', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/trophies', { user: loggedIn });
  expect(await screen.findByRole('heading', { name: 'Trophy case' })).toBeInTheDocument();
});

test('"/league/:leagueId/bracket" is protected and renders the Bracket screen when logged in', async () => {
  const { unmount } = renderApp('#/league/1/bracket', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/league/1/bracket', { user: loggedIn });
  expect(await screen.findByTestId('league-bracket')).toBeInTheDocument();
});

describe('the bracket route paints from the device copy of its league row (ADR 0074)', () => {
  const leagueCopy = {
    league: { id: 1, name: 'MinneApple', season_status: 'playoffs', pickem_only: false, current_week: 4 },
    teams: [],
    viewerTeamId: 1,
  };
  // The league row is never answered, so a guard that waits on it shows its loading status.
  const leagueHeld = () => apiClient.get.mockImplementation((url) => (
    url === '/api/league/1' ? new Promise(() => {}) : Promise.resolve({ data: [] })
  ));

  beforeEach(() => {
    invalidate(undefined, { reload: false });
    releaseDevice();
    window.localStorage.clear();
    claimDevice({ id: 1 });
    saveDeviceCopy(['league', '1'], leagueCopy);
  });

  // The league row this block stores must not reach the Draft tests below, which read league 1 as the file's other tests do.
  afterEach(() => {
    releaseDevice();
    invalidate(undefined, { reload: false });
  });

  test('the bracket route renders its page on the league copy, with no loading status', async () => {
    renderApp('#/league/1/bracket', { user: loggedIn }, leagueHeld);
    expect(await screen.findByTestId('league-bracket')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading league' })).not.toBeInTheDocument();
  });

  test.each([
    ['matchups', '#/league/1/matchups/5'],
    ['game-center', '#/league/1/game-center'],
    ['draft-settings', '#/league/1/draft-settings'],
    ['waivers', '#/league/1/waivers'],
    ['trades', '#/league/1/trades'],
  ])('the %s route renders without the Loading league status while its league request is held', (_name, hash) => {
    renderApp(hash, { user: loggedIn }, leagueHeld);
    expect(screen.queryByRole('status', { name: 'Loading league' })).not.toBeInTheDocument();
  });

  test('the draft route renders its room on the league copy, with no Loading league status, while its league request is held', async () => {
    // The room's pool reads a { players } page; the shared leagueHeld answer ([]) would crash it.
    renderApp('#/league/1/draft', { user: loggedIn }, () => {
      apiClient.get.mockImplementation((url) => {
        if (url === '/api/league/1') return new Promise(() => {});
        if (url === '/api/players') return Promise.resolve({ data: { players: [], totalPages: 1 } });
        return Promise.resolve({ data: [] });
      });
    });
    expect(await screen.findByText('Draft Board')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading league' })).not.toBeInTheDocument();
  });

  test('a route without persist still waits on the league row, copy or not', async () => {
    renderApp('#/league/1/lineup', { user: loggedIn }, leagueHeld);
    expect(await screen.findByRole('status', { name: 'Loading league' })).toBeInTheDocument();
  });
});

test('"/settings/notifications" is protected and renders NotificationPrefs when logged in', async () => {
  const { unmount } = renderApp('#/settings/notifications', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/settings/notifications', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({
      data: { lineupReminder: true, waiverResults: false, weeklyRecap: true, tradeOffers: false },
    });
  });
  expect(await screen.findByRole('heading', { name: 'Notification Settings' })).toBeInTheDocument();
});

test('"/admin" is protected: LoginPage when logged out, AdminDashboard when logged in', async () => {
  const { unmount } = renderApp('#/admin', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  unmount();

  renderApp('#/admin', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/admin/overview') {
        return Promise.resolve({
          data: {
            users: { total: 5, signupsLast7Days: 1, signupsLast30Days: 2 },
            leagues: [],
            recentSignups: [],
            sync: {
              scheduler: { lastTickAt: null, lastTickError: null, lastSyncAt: null },
              statsCoverage: { season: null, week: null, rows: 0 },
              rapidApiConfigured: true,
            },
            errors: { sentryConfigured: true, errorsSinceBoot: 0, lastErrorAt: null, lastErrorMessage: null },
            uptimeSec: 100,
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(await screen.findByRole('heading', { name: 'Admin Dashboard' })).toBeInTheDocument();
});

test('an unmatched route shows the 404 page', async () => {
  renderApp('#/this-route-does-not-exist', { user: loggedOut });
  expect(await screen.findByRole('heading', { name: '404' })).toBeInTheDocument();
});

test('always renders the Nav and Footer around the routed page', async () => {
  renderApp('#/about', { user: loggedOut });
  expect(await screen.findByRole('link', { name: 'Endzone Empire' })).toBeInTheDocument();
  expect(screen.getByRole('contentinfo')).toHaveTextContent('© Endzone Empire');
});

// --- Desktop viewport-height Draft shell (issue #122) ---

describe('desktop Draft route shell (issue #122)', () => {
  // Same matchMedia-mock convention used elsewhere (PlayerQuickView.test.jsx,
  // PowerRankings.test.jsx): jsdom has no real media-query engine, so every
  // query resolves to this one flag - here, "at least the medium breakpoint".
  beforeEach(() => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
  });
  afterEach(() => {
    delete window.matchMedia;
  });

  test('the Draft route omits the Footer at desktop widths, unlike every other route', async () => {
    renderApp('#/league/1/draft', { user: loggedIn }, () => {
      apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1 } });
    });
    expect(await screen.findByText('Draft Board')).toBeInTheDocument();

    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    // Nav (and its landmark) stay - only the Footer is dropped.
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument();
  });

  test('a non-Draft route keeps its Footer even at desktop widths', async () => {
    renderApp('#/about', { user: loggedOut });
    await screen.findByText('This about page is for anyone to read!');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });
});

// --- Skip link (issue #121): first focusable element on the Draft route ---

test('the Draft route renders a skip link, first in the DOM, targeting the Draft content region', async () => {
  renderApp('#/league/1/draft', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1 } });
  });
  expect(await screen.findByText('Draft Board')).toBeInTheDocument();

  const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
  expect(skipLink).toHaveAttribute('href', '#draft-main-content');
  // The app shell's <main> is the page's one main landmark; the skip target
  // is a plain region inside it.
  expect(screen.getByRole('main')).toContainElement(screen.getByRole('region', { name: 'Draft Board' }));
  expect(screen.getByRole('region', { name: 'Draft Board' })).toHaveAttribute('id', 'draft-main-content');

  // First focusable element: nothing focusable precedes it in DOM order, in
  // particular Nav's own hamburger/brand/link controls come after it. DOM
  // order (not accessible-name/role) is exactly what this needs to check.
  // eslint-disable-next-line testing-library/no-node-access
  const focusable = document.body.querySelectorAll(
    'a[href], button:not([disabled]), input, select, textarea, [tabindex]'
  );
  expect(focusable[0]).toBe(skipLink);
});

test('the /user route renders a skip link, first in the DOM, that moves focus to the page\'s content region', async () => {
  renderApp('#/user', { user: loggedIn });
  await expectHomeHeading();

  const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
  expect(skipLink).toHaveAttribute('href', '#user-main-content');
  const main = screen.getByRole('region', { name: homeHeading.name });
  expect(main).toHaveAttribute('id', 'user-main-content');

  // eslint-disable-next-line testing-library/no-node-access
  const focusable = document.body.querySelectorAll(
    'a[href], button:not([disabled]), input, select, textarea, [tabindex]'
  );
  expect(focusable[0]).toBe(skipLink);

  main.scrollIntoView = jest.fn(); // jsdom implements no scrolling
  skipLink.click();
  expect(main).toHaveFocus();
});

test('a route without a main landmark of its own renders no skip link', async () => {
  renderApp('#/about', { user: loggedOut });
  await screen.findByText('This about page is for anyone to read!');
  expect(screen.queryByRole('link', { name: 'Skip to main content' })).not.toBeInTheDocument();
});

test('a trailing slash on the Draft route still gets the skip link, matching how react-router itself matches the route', async () => {
  renderApp('#/league/1/draft/', { user: loggedIn }, () => {
    apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1 } });
  });
  expect(await screen.findByText('Draft Board')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Skip to main content' })).toBeInTheDocument();
});

test('a pick\'em-only league at the Draft route still gets a skip link with a real target (FantasyOnly blocks DraftBoard there)', async () => {
  // A league id no other test in this file touches, so this test's cached
  // verdict can't leak into (or be leaked into by) anything else here.
  clearLeagueCache();
  const { unmount } = renderApp('#/league/88/draft', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league/88') {
        return Promise.resolve({ data: { league: { id: 88, name: 'Office Pool', pickem_only: true }, teams: [] } });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(
    await screen.findByText("This is a pick'em league. Drafts, rosters, and matchups are not part of it.")
  ).toBeInTheDocument();

  const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
  expect(skipLink).toHaveAttribute('href', '#draft-main-content');
  // eslint-disable-next-line testing-library/no-node-access
  const target = document.getElementById('draft-main-content');
  expect(target).toHaveAttribute('tabIndex', '-1');

  unmount();
  clearLeagueCache();
});

test('dispatches FETCH_USER on mount', () => {
  const { store } = renderApp('#/about', { user: loggedOut });
  expect(store.getActions()).toContainEqual({ type: 'FETCH_USER' });
});

// A pick'em-only league has no fantasy surfaces: the routes below stay
// registered (bookmarks and hand-typed URLs must resolve) but render the
// FantasyOnly explanation instead of the page. League 77 is used so the
// useLeague module cache never leaks a pick'em verdict into the tests above.
test.each([
  ['draft', 'Draft Board'],
  ['lineup', 'Set Lineup'],
  ['waivers', 'Waiver Wire'],
  ['trades', 'Trade Center'],
  ['draft-settings', 'Draft Settings'],
  ['power-rankings', 'Power Rankings'],
  ['game-center', 'Game Center'],
  ['matchups/9', 'Matchup'],
])('"/league/:leagueId/%s" renders the FantasyOnly panel for a pick\'em-only league', async (path) => {
  clearLeagueCache();
  const { unmount } = renderApp(`#/league/77/${path}`, { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url === '/api/league/77') {
        return Promise.resolve({ data: { league: { id: 77, name: 'Office Pool', pickem_only: true }, teams: [] } });
      }
      return Promise.resolve({ data: [] });
    });
  });
  expect(
    await screen.findByText("This is a pick'em league. Drafts, rosters, and matchups are not part of it.")
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Office Pool/ })).toHaveAttribute('href', '#/league/77');
  // A clear reloads whatever is still mounted on the key: take the page down
  // before clearing so the teardown makes no request.
  unmount();
  clearLeagueCache();
});

// A league panel's Waivers link on Home goes to the Manager's own league
// Waivers page, a route of this hash app. A link once pointed at /waiver-wire, a
// public page this app has no route for, and landed on the 404; a page test in
// a MemoryRouter could not see that (a router link renders a plain path there),
// only the real shell does.
test("a league panel's Waivers link on Home opens the league Waivers page in the app", async () => {
  renderApp('#/user', { user: loggedIn }, () => {
    apiClient.get.mockImplementation((url) => {
      if (url.startsWith('/api/user/action-items')) {
        return Promise.resolve({ data: { generatedAt: new Date().toISOString(), counts: { total: 0, dueToday: 0 }, partial: [], items: [] } });
      }
      if (url === '/api/league') {
        return Promise.resolve({
          data: [{
            id: 7,
            name: 'Sunday Ballers',
            my_team_id: 10,
            my_team_name: "alice's Team",
            draft_status: 'complete',
            season_status: 'regular',
            current_week: 4,
            owner_id: 1,
            status: { phase: 'in-season', week: 4, record: { wins: 3, losses: 1, ties: 0 }, matchup: null },
            statusError: false,
          }],
        });
      }
      return Promise.resolve({ data: [] });
    });
  });
  const link = await screen.findByRole('link', { name: 'Sunday Ballers waivers' });
  const href = link.getAttribute('href');
  expect(href).toBe('#/league/7/waivers');
  expect(isPublicPath(href)).toBe(false);
});
