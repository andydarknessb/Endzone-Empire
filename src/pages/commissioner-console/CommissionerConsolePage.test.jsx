import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, useLocation } from 'react-router-dom';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { mockGetByUrl } from '../../test-utils/mockGetByUrl';
import { invalidate } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import { publishTeamProfileUpdate, TEAM_PROFILE_UPDATED_EVENT } from '../../lib/teamProfileEvents';
import CommissionerConsolePage from './index';

/**
 * commissioner-console page slice tests (ADR 0034, #1107): the single
 * page-level seam, `renderWithProviders` + a URL-keyed apiClient mock, the
 * same shape `LeagueDashboardPage.test.jsx` and `GameCenterPage.test.jsx`
 * use. `CommissionerTools` is mocked - it has its own dedicated test file
 * and its own heavy fetch/tab machinery - to a stand-in that keeps the one
 * thing this page's composition test can answer: that the legacy tools
 * still mount, with an `<h3>` at the level `CommissionerTools` itself sets,
 * and with the props the panel hands them today.
 */
jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
  // The week's live score feed (Advance week's gate, #3268) subscribes to token refreshes through the socket module.
  onTokenRefreshed: jest.fn(),
}));

jest.mock('../../components/LeagueDashboard/CommissionerTools', () => {
  const ReactLib = require('react');
  return {
    __esModule: true,
    // `data-teams` carries the raw `teams` prop as JSON (teamId/name/teamName/
    // avatar fields, whatever the panel hands the real component today) so a
    // live-identity test (#1172) can pin the write-through this page's own
    // subscription is responsible for - the raw `name` CommissionerTools
    // renders in its removable-Teams row and `Remove <name>` control, and the
    // canonical `teamName` its other tabs read - without reaching into that
    // component's own heavy fetch/tab machinery, which its dedicated test
    // file already covers.
    default: ({ leagueId, league, teams, viewerTeamId, isOwner, onRefresh }) =>
      ReactLib.createElement(
        'div',
        {
          'data-testid': 'mock-commissioner-tools',
          'data-league-id': leagueId,
          'data-league-name': league?.name,
          'data-teams-count': Array.isArray(teams) ? teams.length : -1,
          'data-teams': JSON.stringify(teams ?? []),
          'data-viewer-team-id': viewerTeamId,
          'data-is-owner': String(isOwner),
          'data-has-refresh': typeof onRefresh === 'function' ? 'yes' : 'no',
        },
        ReactLib.createElement('h3', null, 'Commissioner Tools')
      ),
  };
});

// The join-requests widget (#1109) has its own dedicated test file
// (src/widgets/join-requests/ui/JoinRequests.test.jsx) covering its rows, its
// read gate and the decide round trip. What this page's own test can answer -
// and the only thing mocking it out lets that file answer cleanly - is
// whether the PAGE mounts it at all for a given league.
jest.mock('../../widgets/join-requests', () => {
  const ReactLib = require('react');
  return {
    __esModule: true,
    default: ({ leagueId }) =>
      ReactLib.createElement('div', { 'data-testid': 'mock-join-requests' }, `join requests ${leagueId}`),
  };
});

beforeEach(() => {
  invalidate(undefined, { reload: false });
  startDeviceSession();
  window.localStorage.clear();
});

afterEach(() => {
  jest.clearAllMocks();
});

// A league carrying every field the fact grid reads, plus what the header
// derives from: `is_commissioner`/`ownerTeamId` (the gate), `current_week`
// and a completed draft (the phase chip and the advance-week gate).
const fullyConfiguredLeague = (overrides = {}) => ({
  id: 42,
  name: 'MinneApple',
  is_commissioner: true,
  ownerTeamId: 1,
  draft_status: 'complete',
  season_status: 'regular',
  current_week: 3,
  transactions_locked: true,
  trade_deadline_week: 11,
  waiver_type: 'faab',
  waiver_period_hours: 24,
  trade_review_hours: 24,
  bench_slots: 5,
  ir_slots: 1,
  roster_slots: [
    { key: 'QB', count: 1 },
    { key: 'RB', count: 2 },
    { key: 'WR', count: 3 },
    { key: 'TE', count: 1 },
    { key: 'FLEX', count: 1 },
    { key: 'K', count: 1 },
  ],
  scoring_rules: { receiving: { reception: 0.5 } },
  ...overrides,
});

const teamsWithLocks = (n, lockedCount) =>
  Array.from({ length: n }, (_, i) => ({
    teamId: i + 1,
    id: i + 1,
    teamName: `Team ${i + 1}`,
    locked: i < lockedCount,
  }));

// Carries both Team-name shapes the live-identity tests (#1172) pin: the raw
// `name` column CommissionerTools renders (the removable-Teams row, the
// `Remove <name>` control) and the canonical `teamName` other consumers read,
// deliberately distinct so a write-through that only patches one shape is
// caught. Also carries the avatar columns the same event updates.
const teamsWithIdentity = (n) =>
  Array.from({ length: n }, (_, i) => ({
    teamId: i + 1,
    id: i + 1,
    name: `raw-${i + 1}`,
    teamName: `Team ${i + 1}`,
    avatar_url: `avatar-${i + 1}.png`,
    avatar_static_url: `avatar-${i + 1}-static.png`,
  }));

// The GET /api/league/:id payload. `league` merges over a fully-configured
// commissioner league so a test that only cares about the gate need not
// restate every fact-grid field. No fixture in this file ever sets
// `invite_code`.
const leagueResponse = ({ league = {}, teams, viewerTeamId = 1 } = {}) => ({
  data: {
    viewerTeamId,
    league: { ...fullyConfiguredLeague(), ...league },
    teams: teams ?? teamsWithLocks(12, 2),
  },
});

// Answers come from the shared mockGetByUrl: a plain value resolves as the
// GET's data, a `{ reject: <error> }` marker rejects, and a `{ pending: true }`
// marker never settles (for the loading branch). Keys match the exact URL, so
// '/api/league/42' does not also match a nested '/api/league/42/...' request.

const renderPage = (leagueId = 42) =>
  renderWithProviders(<CommissionerConsolePage />, {
    path: '/league/:leagueId/commissioner',
    route: `/league/${leagueId}/commissioner`,
    state: { user: { id: 1, username: 'alice' } },
  });

// The redirect LANDS on `/league/:leagueId` - a route this page's own Route
// does not register - so the probe has to be that route's own element (the
// house shape PlayerManagement.test.jsx uses for the same kind of
// cross-route assertion), not a sibling mounted alongside the page under its
// ORIGINAL route. A sibling would unmount the instant Navigate fires (no
// Route matches `/league/42` without this one), which lets `findByTestId`
// resolve during the pre-redirect render instead - the loading skeleton,
// where the h1 does not exist either - and pass for the wrong reason.
function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location-probe">{location.pathname}</output>;
}

const renderPageWithLocation = (leagueId = 42) =>
  renderWithProviders(<CommissionerConsolePage />, {
    path: '/league/:leagueId/commissioner',
    route: `/league/${leagueId}/commissioner`,
    state: { user: { id: 1, username: 'alice' } },
    routes: <Route path="/league/:leagueId" element={<LocationProbe />} />,
  });

test('a commissioner sees the h1, the breadcrumb, the facts and the CommissionerTools h3', async () => {
  mockGetByUrl({ '/api/league/42': leagueResponse() });
  renderPage();

  expect(await screen.findByRole('heading', { level: 1, name: 'Commissioner console' })).toBeInTheDocument();

  const breadcrumb = screen.getByTestId('commissioner-console-breadcrumb');
  expect(within(breadcrumb).getByRole('link', { name: 'MinneApple' })).toHaveAttribute('href', '/league/42');
  expect(within(breadcrumb).getByText('Commissioner')).toBeInTheDocument();

  expect(screen.getByTestId('commissioner-console-fact-transactions')).toHaveTextContent('Locked');
  expect(screen.getByTestId('commissioner-console-fact-roster')).toHaveTextContent('9 starters · 5 bench · 1 IR');

  // Re-parenting CommissionerTools (whose own "Commissioner Tools" is a
  // fixed h3) off the panel's Card - which supplied the h2 it was written to
  // nest under - must not leave the heading tree skipping from h1 to h3.
  expect(screen.getByRole('heading', { level: 2, name: 'League administration' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Commissioner Tools' })).toBeInTheDocument();
  // All six props the ticket pins by name, in the order the panel hands
  // them today: leagueId, league, teams, viewerTeamId, isOwner, onRefresh.
  const tools = screen.getByTestId('mock-commissioner-tools');
  expect(tools).toHaveAttribute('data-league-id', '42');
  expect(tools).toHaveAttribute('data-league-name', 'MinneApple');
  expect(tools).toHaveAttribute('data-teams-count', '12');
  expect(tools).toHaveAttribute('data-viewer-team-id', '1');
  expect(tools).toHaveAttribute('data-is-owner', 'true');
  expect(tools).toHaveAttribute('data-has-refresh', 'yes');
});

test('a null trade deadline reads None in the facts strip, never Week 0', async () => {
  // `Number(null)` is 0, so this pins the DOM output (not only the
  // commissionerFacts function boundary in shared/lib) against printing a
  // deadline week nobody set.
  mockGetByUrl({
    '/api/league/42': leagueResponse({ league: { trade_deadline_week: null } }),
  });
  renderPage();

  const fact = await screen.findByTestId('commissioner-console-fact-trade-deadline');
  expect(fact).toHaveTextContent('None');
  expect(fact).not.toHaveTextContent('Week 0');
});

test('a member is redirected to the league dashboard', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse({
      league: { is_commissioner: false, ownerTeamId: 9 },
      viewerTeamId: 1,
    }),
  });
  renderPageWithLocation();

  // An exact match, not a substring one: `/league/42/commissioner` (the
  // pre-redirect path) contains `/league/42` too, so a substring assertion
  // here would pass whether or not the redirect actually happened.
  expect(await screen.findByTestId('location-probe')).toHaveTextContent(/^\/league\/42$/);
  expect(screen.queryByRole('heading', { name: 'Commissioner console' })).not.toBeInTheDocument();
  // The tools (and the Voice control in them, ADR 0069) are never mounted for a member.
  expect(screen.queryByTestId('mock-commissioner-tools')).not.toBeInTheDocument();
});

test('a non-owner commissioner sees the co-commissioner explainer', async () => {
  // This fixture - `is_commissioner: true`, `ownerTeamId` naming a DIFFERENT
  // Team than `viewerTeamId`, and (like every fixture in this file) no
  // `invite_code` - is the one the ticket's red-tell actually describes,
  // not the member-redirect case above. A gate mistakenly keyed on
  // `invite_code`'s presence rather than `is_commissioner` degenerates to
  // "redirect everyone who is not the creator": the member above is still
  // correctly redirected either way, but this non-owner commissioner - who
  // belongs on the page - would be wrongly redirected too, and this is the
  // only case that catches it.
  mockGetByUrl({
    '/api/league/42': leagueResponse({ league: { ownerTeamId: 9 }, viewerTeamId: 1 }),
  });
  renderPage();

  await screen.findByRole('heading', { level: 3, name: 'Commissioner Tools' });
  expect(screen.getByTestId('commissioner-console-co-commissioner-note')).toHaveTextContent(
    'Only the league creator can add or remove co-commissioners.'
  );
});

test('the owner sees no co-commissioner explainer', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse({ league: { ownerTeamId: 1 }, viewerTeamId: 1 }),
  });
  renderPage();

  await screen.findByRole('heading', { level: 3, name: 'Commissioner Tools' });
  expect(screen.queryByTestId('commissioner-console-co-commissioner-note')).not.toBeInTheDocument();
});

test('the join-requests card mounts for a public, screened league', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse({ league: { is_public: true, join_approval: true } }),
  });
  renderPage();

  expect(await screen.findByTestId('mock-join-requests')).toHaveTextContent('join requests 42');
});

test('the join-requests card is absent for a private league', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse({ league: { is_public: false, join_approval: true } }),
  });
  renderPage();

  await screen.findByRole('heading', { level: 3, name: 'Commissioner Tools' });
  expect(screen.queryByTestId('mock-join-requests')).not.toBeInTheDocument();
});

// Acceptance criterion: the console composes AdvanceWeek in its Play-select look, a ghost PsButton.
test('a live league mounts advance-week in its Play-select look (a ghost button)', async () => {
  mockGetByUrl({ '/api/league/42': leagueResponse() });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  expect(advance).toHaveAttribute('data-variant', 'ghost');
  expect(screen.getByTestId('advance-week')).toBeInTheDocument();
});

// The draft gate (#3297): before the draft completes the week cannot advance, and the control says why.
test.each([['pending'], ['active']])(
  'a league whose draft_status is %s offers Advance disabled, reading why (#3297)',
  async (draftStatus) => {
    mockGetByUrl({ '/api/league/42': leagueResponse({ league: { draft_status: draftStatus } }) });
    renderPage();

    const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
    expect(advance).toBeDisabled();
    expect(advance).toHaveAccessibleDescription('Opens when the draft is complete');
  }
);

// The week's Matchups, as the console's own week read answers them (Advance week's gate, #3268).
const weekMatchups = (statuses) => ({
  data: statuses.map((status, i) => ({
    id: i + 1, week: 3, season: 2026, home_team_id: 1, away_team_id: 2, final: false, status,
  })),
});

test('a game of the week still live keeps Advance open, names it, and Confirm forces the advance (#3268)', async () => {
  apiClient.post.mockResolvedValue({ data: {} });
  mockGetByUrl({
    '/api/league/42': leagueResponse(),
    '/api/league/42/matchups?week=3': weekMatchups(['live', 'played']),
  });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  await waitFor(() => expect(advance).toBeEnabled());
  expect(screen.getByText('1 game of Week 3 is not final.')).toBeInTheDocument();

  await userEvent.click(advance);
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
  await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/42/advance-week', { week: 3, force: true }));
});

// The week's first kickoff (#3625): the gate reads week_first_kickoff_at, never the Matchups' own first_kickoff_at.
const HOUR = 60 * 60 * 1000;
const scheduledWeek = ({ weekKickoffAt, firstKickoffAt }) => ({
  data: [1, 2].map((id) => ({
    id, week: 3, season: 2026, home_team_id: 1, away_team_id: 2, final: false, status: 'scheduled',
    week_first_kickoff_at: weekKickoffAt, first_kickoff_at: firstKickoffAt,
  })),
});

test('a week that has not kicked off disables Advance and says so, with no confirm (#3625)', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse(),
    '/api/league/42/matchups?week=3': scheduledWeek({ weekKickoffAt: new Date(Date.now() + 8 * HOUR).toISOString(), firstKickoffAt: null }),
  });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  await waitFor(() => expect(advance).toHaveAccessibleDescription('Week 3 has not kicked off yet. Advance it after its games are played.'));
  expect(advance).toBeDisabled();
  expect(screen.queryByText(/not final\./)).not.toBeInTheDocument();
  await userEvent.click(advance);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a week whose first kickoff has passed opens Advance beside the games not final, whatever the Matchups first kickoff says (#3625)', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse(),
    '/api/league/42/matchups?week=3': scheduledWeek({
      weekKickoffAt: new Date(Date.now() - HOUR).toISOString(),
      firstKickoffAt: new Date(Date.now() + 48 * HOUR).toISOString(),
    }),
  });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  await waitFor(() => expect(advance).toBeEnabled());
  expect(screen.getByText('2 games of Week 3 are not final.')).toBeInTheDocument();
});

// The week's last kickoff (#3624): a forced Advance waits for every game of the week to kick off.
const lastKickoffWeek = (statuses) => ({
  data: statuses.map((status, i) => ({
    id: i + 1, week: 3, season: 2026, home_team_id: 1, away_team_id: 2, final: false, status,
    week_first_kickoff_at: new Date(Date.now() - HOUR).toISOString(),
    week_last_kickoff_at: new Date(Date.now() + 8 * HOUR).toISOString(),
  })),
});

test('a week with a game still to kick off disables Advance with its sentence, not the games not final (#3624)', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse(),
    '/api/league/42/matchups?week=3': lastKickoffWeek(['live', 'played']),
  });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  await waitFor(() => expect(advance).toHaveAccessibleDescription('Week 3 still has games to kick off. Advance it after its games are played.'));
  expect(advance).toBeDisabled();
  expect(screen.queryByText(/not final\./)).not.toBeInTheDocument();
  await userEvent.click(advance);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('every game of the week played, with a kickoff still ahead, leaves Advance enabled (#3624)', async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse(),
    '/api/league/42/matchups?week=3': lastKickoffWeek(['played', 'played']),
  });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  await waitFor(() => expect(advance).toBeEnabled());
});

test('every game of the week played posts the week alone', async () => {
  apiClient.post.mockResolvedValue({ data: {} });
  mockGetByUrl({
    '/api/league/42': leagueResponse(),
    '/api/league/42/matchups?week=3': weekMatchups(['played', 'final']),
  });
  renderPage();

  const advance = await screen.findByRole('button', { name: 'Advance to Week 4' });
  await waitFor(() => expect(advance).toBeEnabled());
  await userEvent.click(advance);
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/42/advance-week', { week: 3 }));
});

test("a pick'em-only league renders no advance-week control and no facts", async () => {
  mockGetByUrl({
    '/api/league/42': leagueResponse({ league: { pickem_only: true } }),
  });
  renderPage();

  await screen.findByRole('heading', { level: 3, name: 'Commissioner Tools' });
  expect(screen.queryByTestId('commissioner-console-facts')).not.toBeInTheDocument();
  expect(screen.queryByTestId('advance-week')).not.toBeInTheDocument();
});

// --- loading + error ------------------------------------------------------

test('shows a loading placeholder until the league arrives', () => {
  mockGetByUrl({ '/api/league/42': { pending: true } });
  renderPage();

  const loading = screen.getByTestId('commissioner-console-loading');
  expect(loading).toBeInTheDocument();
  // The loading region owns the league read, so it is the one that
  // announces it (Skeleton.jsx: the shapes stay aria-hidden, the owning
  // region speaks).
  expect(loading).toHaveAttribute('aria-busy', 'true');
});

test('a failed league read renders a titled dead end, one alert, and a control that re-fires it', async () => {
  mockGetByUrl({
    '/api/league/42': { reject: { response: { data: { error: 'league not found' } } } },
  });
  renderPage();

  // A surface the viewer can actually see is named here, not "Commissioner
  // console" - the console itself never rendered.
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Console unavailable' })
  ).toBeInTheDocument();

  // One alerted sentence, and it is the page's own: the server's string
  // (an axios internal on a network failure) is deliberately not on screen.
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('We could not load this league right now.');
  expect(screen.queryByText('league not found')).not.toBeInTheDocument();

  // Try again re-fires the read (refetch invalidates the shared league key,
  // so this is a real second GET, not a re-render).
  const before = apiClient.get.mock.calls.filter(([url]) => url === '/api/league/42').length;
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() =>
    expect(
      apiClient.get.mock.calls.filter(([url]) => url === '/api/league/42').length
    ).toBeGreaterThan(before)
  );
});

// --- live Team identity (#1172) --------------------------------------------
//
// The dashboard (LeagueDashboardPage.jsx) only keeps teams[] current while
// IT is mounted; once the viewer is on this console instead, that
// subscription is gone. useCommissionerConsole owns its own League-scoped
// copy so CommissionerTools - which renders the raw `name` column in its
// removable-Teams row and `Remove <name>` control - never shows a stale
// rename. `data-teams` on the mocked stand-in carries the exact `teams` prop
// the real component would render from, so these tests pin the write-through
// this page's own subscription is responsible for without reaching into
// CommissionerTools' own heavy fetch/tab machinery.
const teamsPropOf = (tools) => JSON.parse(tools.getAttribute('data-teams'));

test('a Team-profile rename for this League patches the raw name, canonical teamName and avatar fields with no second league GET', async () => {
  mockGetByUrl({ '/api/league/42': leagueResponse({ teams: teamsWithIdentity(3) }) });
  renderPage();

  const tools = await screen.findByTestId('mock-commissioner-tools');
  expect(teamsPropOf(tools).find((t) => t.teamId === 2)).toMatchObject({
    name: 'raw-2',
    teamName: 'Team 2',
    avatar_url: 'avatar-2.png',
    avatar_static_url: 'avatar-2-static.png',
  });

  const before = apiClient.get.mock.calls.filter(([url]) => url === '/api/league/42').length;

  act(() => {
    publishTeamProfileUpdate({
      leagueId: 42,
      teamId: 2,
      name: 'Renamed Two',
      avatarUrl: 'renamed-two.png',
      avatarStaticUrl: 'renamed-two-static.png',
    });
  });

  await waitFor(() => {
    expect(teamsPropOf(screen.getByTestId('mock-commissioner-tools')).find((t) => t.teamId === 2)).toMatchObject({
      name: 'Renamed Two',
      teamName: 'Renamed Two',
      avatar_url: 'renamed-two.png',
      avatar_static_url: 'renamed-two-static.png',
    });
  });

  // Team 1 and Team 3 are untouched.
  const teams = teamsPropOf(screen.getByTestId('mock-commissioner-tools'));
  expect(teams.find((t) => t.teamId === 1)).toMatchObject({ name: 'raw-1', teamName: 'Team 1' });
  expect(teams.find((t) => t.teamId === 3)).toMatchObject({ name: 'raw-3', teamName: 'Team 3' });

  // The write-through made no request: still the same league GET count.
  expect(apiClient.get.mock.calls.filter(([url]) => url === '/api/league/42').length).toBe(before);
});

test('a Team-profile update for another League does not change the console', async () => {
  mockGetByUrl({ '/api/league/42': leagueResponse({ teams: teamsWithIdentity(3) }) });
  renderPage();

  const tools = await screen.findByTestId('mock-commissioner-tools');
  const before = teamsPropOf(tools);

  act(() => {
    publishTeamProfileUpdate({ leagueId: 999, teamId: 2, name: 'Should not appear' });
  });

  expect(teamsPropOf(screen.getByTestId('mock-commissioner-tools'))).toEqual(before);
  expect(screen.queryByText(/Should not appear/)).not.toBeInTheDocument();
});

test('the subscription is cleaned up on unmount', async () => {
  mockGetByUrl({ '/api/league/42': leagueResponse({ teams: teamsWithIdentity(3) }) });
  const addSpy = jest.spyOn(window, 'addEventListener');
  const removeSpy = jest.spyOn(window, 'removeEventListener');

  const { unmount } = renderPage();
  await screen.findByTestId('mock-commissioner-tools');

  const addCall = addSpy.mock.calls.find(([eventName]) => eventName === TEAM_PROFILE_UPDATED_EVENT);
  expect(addCall).toBeDefined();
  const [, handler] = addCall;

  unmount();

  expect(removeSpy).toHaveBeenCalledWith(TEAM_PROFILE_UPDATED_EVENT, handler);

  addSpy.mockRestore();
  removeSpy.mockRestore();
});

// --- device copy (ADR 0074, #3665) ------------------------------------------
//
// The device holds the league row a last visit saved, for the viewer these
// tests render as (user id 1). While the request is out only the header paints
// from it; the controls and the redirect wait for the answer.

const deviceHoldsLeague = (body) => {
  claimDevice({ id: 1 });
  saveDeviceCopy(['league', '42'], body);
};

// A league request the test answers by hand, so the copy stays on screen until
// `held.resolve(...)` or `held.reject(...)` runs.
const holdLeagueRequest = () => {
  const held = {};
  held.answer = new Promise((resolve, reject) => {
    held.resolve = resolve;
    held.reject = reject;
  });
  apiClient.get.mockImplementation((url) => (
    url === '/api/league/42' ? held.answer : Promise.reject(new Error(`unexpected GET ${url}`))
  ));
  return held;
};

test('a device copy paints the header while the league request is out', async () => {
  deviceHoldsLeague(leagueResponse().data);
  holdLeagueRequest();
  renderPage();

  expect(await screen.findByRole('heading', { level: 1, name: 'Commissioner console' })).toBeInTheDocument();
  expect(screen.getByTestId('commissioner-console-header')).toBeInTheDocument();
  expect(screen.queryByTestId('commissioner-console-loading')).not.toBeInTheDocument();
});

test('the controls wait for the answer: no tools, join requests or Advance button on a device copy', async () => {
  deviceHoldsLeague(leagueResponse({ league: { is_public: true, join_approval: true } }).data);
  holdLeagueRequest();
  renderPage();

  await screen.findByRole('heading', { level: 1, name: 'Commissioner console' });
  expect(screen.queryByTestId('mock-commissioner-tools')).not.toBeInTheDocument();
  expect(screen.queryByTestId('mock-join-requests')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Advance to Week 4' })).not.toBeInTheDocument();
  // Their places are held, busy, and the week's Matchups are not read until the answer lands.
  expect(screen.getByTestId('commissioner-console-advance-loading')).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByTestId('commissioner-console-advance-loading')).toHaveTextContent('Loading Advance week');
  expect(screen.getByTestId('commissioner-console-join-loading')).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByTestId('commissioner-console-join-loading')).toHaveTextContent('Loading join requests');
  expect(screen.getByTestId('commissioner-console-tools-loading')).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByTestId('commissioner-console-tools-loading')).toHaveTextContent('Loading commissioner tools');
  expect(apiClient.get).not.toHaveBeenCalledWith('/api/league/42/matchups?week=3');
});

test('the controls mount when the answer lands, from the answer and not the copy', async () => {
  deviceHoldsLeague(leagueResponse({ league: { name: 'Copy Name' }, teams: teamsWithLocks(12, 2) }).data);
  const held = holdLeagueRequest();
  renderPage();

  await screen.findByRole('heading', { level: 1, name: 'Commissioner console' });
  expect(screen.queryByTestId('mock-commissioner-tools')).not.toBeInTheDocument();

  await act(async () => held.resolve(leagueResponse({ league: { name: 'Answer Name' }, teams: teamsWithLocks(10, 2) })));

  const tools = await screen.findByTestId('mock-commissioner-tools');
  expect(tools).toHaveAttribute('data-league-name', 'Answer Name');
  expect(tools).toHaveAttribute('data-teams-count', '10');
  expect(screen.getByRole('button', { name: 'Advance to Week 4' })).toBeInTheDocument();
  expect(screen.queryByTestId('commissioner-console-tools-loading')).not.toBeInTheDocument();
});

test('a device copy that says the viewer may not be here shows the loading state, not a redirect', async () => {
  const notHere = { league: { is_commissioner: false, ownerTeamId: 9 }, viewerTeamId: 1 };
  deviceHoldsLeague(leagueResponse(notHere).data);
  const held = holdLeagueRequest();
  renderPageWithLocation();

  expect(await screen.findByTestId('commissioner-console-loading')).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByTestId('location-probe')).not.toBeInTheDocument();

  await act(async () => held.resolve(leagueResponse({ league: { is_commissioner: true, ownerTeamId: 9 }, viewerTeamId: 1 })));

  expect(await screen.findByRole('heading', { level: 1, name: 'Commissioner console' })).toBeInTheDocument();
  expect(screen.queryByTestId('location-probe')).not.toBeInTheDocument();
});

test('a device copy that says the viewer may not be here redirects once the answer says so', async () => {
  const notHere = { league: { is_commissioner: false, ownerTeamId: 9 }, viewerTeamId: 1 };
  deviceHoldsLeague(leagueResponse(notHere).data);
  const held = holdLeagueRequest();
  renderPageWithLocation();

  await screen.findByTestId('commissioner-console-loading');
  await act(async () => held.resolve(leagueResponse(notHere)));

  expect(await screen.findByTestId('location-probe')).toHaveTextContent(/^\/league\/42$/);
});

test('a 500 while the header is on screen from a copy shows Console unavailable with its retry, and keeps the copy', async () => {
  deviceHoldsLeague(leagueResponse().data);
  const held = holdLeagueRequest();
  renderPage();

  await screen.findByRole('heading', { level: 1, name: 'Commissioner console' });
  await act(async () => held.reject({ response: { status: 500, data: { error: 'boom' } } }));

  expect(await screen.findByRole('heading', { level: 1, name: 'Console unavailable' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(readDeviceCopy(['league', '42'])?.data.league.name).toBe('MinneApple');
});
