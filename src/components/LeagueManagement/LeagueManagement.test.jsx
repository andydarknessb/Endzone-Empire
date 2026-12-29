import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { Route } from 'react-router-dom';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import LeagueManagement from './LeagueManagement';
import { invalidate } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';

// The provider lives above the routes in the app, so a navigation keeps its toast;
// here the toast is the notify call itself.
const mockNotify = jest.fn();
jest.mock('../Snackbar/SnackbarProvider', () => ({ useSnackbar: () => mockNotify }));

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

// The real list is every IANA zone Intl knows (400+): rendering and querying
// that many options in the Draft time zone Autocomplete is what made the
// "sends all the fields" test slow (issue #149). Only that one test opens
// this picker; DraftScheduleField.test.jsx already covers the real full
// list, including selecting America/New_York from it, so trimming it here
// costs no coverage.
jest.mock('../../lib/draftTimezone', () => ({
  ...jest.requireActual('../../lib/draftTimezone'),
  listIanaTimeZones: () => ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'UTC'],
}));

const league = (overrides = {}) => ({
  id: 1,
  name: 'Sunday Ballers',
  draft_status: 'pending',
  is_owner: true,
  my_team_name: "alice's Team",
  ...overrides,
});

// Accepts an optional userEvent instance so a caller with its own setup()
// (e.g. a fake-timers session) can reuse this instead of re-inlining it.
const openNewLeague = (user = userEvent) => user.click(screen.getByRole('button', { name: 'New league' }));

// A stand-in for the league dashboard, so a navigation shows as visible text.
const dashboardRoute = <Route path="/league/:id" element={<p>Dashboard opened</p>} />;
const renderWithDashboard = () => renderWithProviders(
  <LeagueManagement />,
  { state: { user: { id: 1 } }, routes: dashboardRoute },
);

// The resource store and the device outlive a test: each test starts with neither.
beforeEach(() => {
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
});

afterEach(() => {
  jest.clearAllMocks();
});

test('fetches and renders the user\'s leagues on mount', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  expect(apiClient.get).toHaveBeenCalledWith('/api/league');
});

test('pre-fills the invite code from a ?code= deep link and focuses Join', async () => {
  apiClient.get.mockResolvedValue({ data: [] });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=ABC123',
  });

  await waitFor(() =>
    expect(screen.getByLabelText(/invite code/i)).toHaveValue('ABC123')
  );
  expect(screen.getByRole('button', { name: 'Join League' })).toHaveFocus();
});

test('shows a friendly message when the user has no leagues', async () => {
  apiClient.get.mockResolvedValue({ data: [] });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText(/you aren't in any leagues yet/i)).toBeInTheDocument();
});

test('shows an error alert when fetching leagues fails', async () => {
  apiClient.get.mockRejectedValue({ response: { data: { error: 'server exploded' } } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText('server exploded')).toBeInTheDocument();
});

test('the Delete action only appears for leagues the user owns', async () => {
  apiClient.get.mockResolvedValue({
    data: [league({ id: 1, name: 'Mine' }), league({ id: 2, name: 'Not Mine', is_owner: false })],
  });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  await screen.findByText('Mine');
  // Only the owned league's card renders the "..." actions menu at all.
  const menuTriggers = screen.getAllByRole('button', { name: /^League actions for / });
  expect(menuTriggers).toHaveLength(1);

  await userEvent.click(menuTriggers[0]);
  expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
});

test('creating a league posts the form data, then opens the new league', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { id: 77, invite_code: 'abc123' } });

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.type(screen.getByLabelText(/League name/), 'Monday Mayhem');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Monday Mavericks');
  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league', {
      name: 'Monday Mayhem',
      teamName: 'Monday Mavericks',
      maxTeams: 10,
      minTeams: 8,
      leagueType: 'fantasy',
    })
  );
  expect(await screen.findByText('Dashboard opened')).toBeInTheDocument();
  expect(mockNotify).toHaveBeenCalledWith('League created!');
  expect(screen.queryByText(/Invite code: abc123/)).not.toBeInTheDocument();
});

test('a create response with no id stays on the page and refetches the list', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { invite_code: 'abc123' } });

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.type(screen.getByLabelText(/League name/), 'Monday Mayhem');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Monday Mavericks');
  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(3)); // Draft Central + initial fetch + refetch after create
  expect(mockNotify).toHaveBeenCalledWith('League created!');
  expect(screen.queryByText('Dashboard opened')).not.toBeInTheDocument();
  expect(screen.getByText('My Leagues')).toBeInTheDocument();
});

test('creating a league surfaces the server error on failure', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockRejectedValue({ response: { data: { error: 'name already taken' } } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.type(screen.getByLabelText(/League name/), 'Dup League');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Dup Squad');
  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  expect(await screen.findByText('name already taken')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create League' })).toBeEnabled());
});

test('the "Require commissioner approval" toggle only appears once "Public league" is on', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.click(screen.getByRole('button', { name: /advanced settings/i }));

  expect(screen.queryByLabelText('Require commissioner approval to join')).not.toBeInTheDocument();

  await userEvent.click(screen.getByLabelText('Public league'));
  expect(screen.getByLabelText('Require commissioner approval to join')).toBeInTheDocument();
});

test('the best-ball helper text only appears once "Best ball mode" is on', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.click(screen.getByRole('button', { name: /advanced settings/i }));

  expect(screen.queryByText(/optimal lineup is set automatically/i)).not.toBeInTheDocument();

  await userEvent.click(screen.getByLabelText('Best ball mode'));
  expect(screen.getByText(/optimal lineup is set automatically/i)).toBeInTheDocument();
});

test('creating a league only sends the new optional fields the user actually set', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { invite_code: 'abc123' } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.type(screen.getByLabelText(/League name/), 'Plain League');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Plain Squad');
  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league', {
      name: 'Plain League',
      teamName: 'Plain Squad',
      maxTeams: 10,
      minTeams: 8,
      leagueType: 'fantasy',
    })
  );
});

test('creating a public, approval-required, best-ball, PPR league with a draft date sends all the fields', async () => {
  // This is the heaviest interaction in the file (a dozen-plus MUI
  // controls, including the Draft time zone Autocomplete), which made it
  // exceed 15s under parallel worker load (#149) even though it only takes
  // ~1-2s alone. Fake timers keep MUI's ripple/transition timeouts from
  // costing real wall-clock time; pointerEventsCheck skips a getComputedStyle
  // walk up the ancestor chain on every click. Restored in `finally`
  // regardless of outcome. See listIanaTimeZones mock above for why the
  // zone picker itself is cheap here.
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { id: 77, invite_code: 'abc123' } });

  // Mount happens on REAL timers, before the fake-timer window opens.
  // Rendering inside that window left the mount fetch's setLeagues landing
  // outside act (measured: one warning per run, #169). This findByText also
  // waits out the loading skeletons: the empty state only renders once the
  // fetch settled, which is the awaited boundary before the fake window opens.
  // Nothing here needs faking; the transitions #149 added it for all start
  // at the first interaction below.
  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);

  jest.useFakeTimers();
  try {
    const user = userEvent.setup({
      delay: null,
      advanceTimers: jest.advanceTimersByTime,
      pointerEventsCheck: PointerEventsCheckLevel.Never,
    });
    await openNewLeague(user);

    // Typing semantics (per-keystroke state) aren't under test here, only
    // the posted value, so a single change event stands in for real
    // keystrokes on both name fields.
    fireEvent.change(screen.getByLabelText(/League name/), { target: { value: 'Full Featured League' } });
    fireEvent.change(screen.getByLabelText(/Team name/), { target: { value: 'Full Featured Squad' } });
    // These are plain click-to-toggle native inputs (MUI Switch/Checkbox) or
    // a button whose handler only cares about the click, not pointer
    // semantics like hover/press timing, so fireEvent.click stands in for
    // userEvent's full hover+pointerdown+pointerup+click sequence.
    fireEvent.click(screen.getByRole('button', { name: /advanced settings/i }));
    fireEvent.click(screen.getByLabelText('Public league'));
    fireEvent.click(screen.getByLabelText('Require commissioner approval to join'));
    fireEvent.click(screen.getByLabelText('Best ball mode'));
    await user.click(screen.getByLabelText('Scoring'));
    await user.click(await screen.findByRole('option', { name: 'PPR' }));
    fireEvent.change(screen.getByLabelText('Draft date'), { target: { value: '2026-09-04T13:00' } });
    // #116 AC3: a scheduled draft's zone requires explicit acknowledgement
    // before Create League is enabled.
    expect(screen.getByRole('button', { name: 'Create League' })).toBeDisabled();
    await user.click(screen.getByLabelText('Draft time zone'));
    await user.click(await screen.findByRole('option', { name: 'America/New_York' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /confirm this draft date and time/i }));
    // Submit is the one click here that must be awaited rather than fired.
    // `fireEvent` wraps its dispatch in a SYNCHRONOUS act, which returns
    // before the awaited apiClient.post resolves, leaving createLeague's
    // success path (the notice, the field resets, the refetch) to land
    // outside the interaction that caused it. Measured on the deduped tree:
    // 15 warnings per run from those updates, 0 once the click is awaited
    // (#169). Awaiting settles that path inside the interaction rather than
    // racing the assertions after it.
    await user.click(screen.getByRole('button', { name: 'Create League' }));

    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/api/league', {
        name: 'Full Featured League',
        teamName: 'Full Featured Squad',
        maxTeams: 10,
        minTeams: 8,
        leagueType: 'fantasy',
        isPublic: true,
        joinApproval: true,
        bestBall: true,
        scoringPreset: 'ppr',
        // #116 AC4: 1pm in the selected zone (America/New_York, EDT/UTC-4 in
        // September), not the test runner's own zone.
        draftDate: '2026-09-04T17:00:00.000Z',
        draftTimezone: 'America/New_York',
      })
    );
    // `waitFor` above is satisfied the moment post is CALLED, so on its own it
    // says nothing about what the component did with the answer. Assert the
    // visible outcome too, as the sibling create test does.
    expect(await screen.findByText('Dashboard opened')).toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

test('joining a league posts the trimmed invite code', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { league: { id: 31 }, team: { id: 5 } } });

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.click(screen.getByRole('tab', { name: 'Join League' }));
  await userEvent.type(screen.getByLabelText(/Invite code/), '  xyz789  ');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Joiner FC');
  await userEvent.click(screen.getByRole('button', { name: 'Join League' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league/join', { inviteCode: 'xyz789', teamName: 'Joiner FC' })
  );
  expect(await screen.findByText('Dashboard opened')).toBeInTheDocument();
  expect(mockNotify).toHaveBeenCalledWith('Joined league!');
});

test('a second click while Create League is in flight sends no second POST', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  let finish;
  apiClient.post.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.type(screen.getByLabelText(/League name/), 'Monday Mayhem');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Monday Mavericks');
  const create = screen.getByRole('button', { name: 'Create League' });
  await userEvent.click(create);
  expect(create).toBeDisabled();
  fireEvent.submit(screen.getByLabelText(/League name/)); // a disabled button takes no click; the handler's own guard is what is tested

  expect(apiClient.post).toHaveBeenCalledTimes(1);
  finish({ data: { id: 77 } });
  expect(await screen.findByText('Dashboard opened')).toBeInTheDocument();
});

test('a second click while Join League is in flight sends no second POST, and a failure re-enables it', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  let fail;
  apiClient.post.mockReturnValue(new Promise((resolve, reject) => { fail = reject; }));

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.click(screen.getByRole('tab', { name: 'Join League' }));
  await userEvent.type(screen.getByLabelText(/Invite code/), 'xyz789');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Joiner FC');
  const join = screen.getByRole('button', { name: 'Join League' });
  await userEvent.click(join);
  expect(join).toBeDisabled();
  fireEvent.submit(screen.getByLabelText(/Invite code/));
  expect(apiClient.post).toHaveBeenCalledTimes(1);

  fail({ response: { data: { error: 'code expired' } } });
  expect(await screen.findByText('code expired')).toBeInTheDocument();
  await waitFor(() => expect(join).toBeEnabled());
});

test('a join response with no league id stays on the page', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({});

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.click(screen.getByRole('tab', { name: 'Join League' }));
  await userEvent.type(screen.getByLabelText(/Invite code/), 'xyz789');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Joiner FC');
  await userEvent.click(screen.getByRole('button', { name: 'Join League' }));

  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith('Joined league!'));
  // Initial read + the refetch after join (the 6-character code also triggers a preview read).
  await waitFor(() => expect(apiClient.get.mock.calls.filter(([url]) => url === '/api/league')).toHaveLength(2));
  expect(screen.queryByText('Dashboard opened')).not.toBeInTheDocument();
});

test('no empty-state copy while the first read is pending: three skeleton cards in a busy region', () => {
  apiClient.get.mockReturnValue(new Promise(() => {}));

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(screen.getByRole('region', { name: 'Your leagues' })).toHaveAttribute('aria-busy', 'true');
  expect(screen.getAllByTestId('league-skeleton')).toHaveLength(3);
  expect(screen.queryByText(/you aren't in any leagues yet/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create a league' })).not.toBeInTheDocument();
});

test('the skeletons give way to the cards once the read settles', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  expect(screen.queryAllByTestId('league-skeleton')).toHaveLength(0);
  expect(screen.getByRole('region', { name: 'Your leagues' })).toHaveAttribute('aria-busy', 'false');
});

test('a failed first read drops the skeletons and keeps the error alert', async () => {
  apiClient.get.mockRejectedValue({ response: { data: { error: 'server exploded' } } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText('server exploded')).toBeInTheDocument();
  expect(screen.queryAllByTestId('league-skeleton')).toHaveLength(0);
  // A failed read does not mean the list is empty: no empty-state copy or buttons.
  expect(screen.queryByText(/you aren't in any leagues yet/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create a league' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Join with a code' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toHaveClass('MuiButton-outlined');
  expect(screen.getByRole('button', { name: 'Try again' })).toHaveStyle({ minHeight: '44px' });
});

test('a failed first read cannot be dismissed, so Try again is never left alone', async () => {
  apiClient.get.mockRejectedValue({ response: { data: { error: 'server exploded' } } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText('server exploded')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
});

test('a retry that settles while focus is elsewhere leaves it there', async () => {
  let leagueReads = 0;
  let finishRetry;
  apiClient.get.mockImplementation((url) => {
    if (url !== '/api/league') return Promise.resolve({ data: [] });
    leagueReads += 1;
    if (leagueReads === 1) return Promise.reject({ response: { data: { error: 'server exploded' } } });
    return new Promise((resolve) => { finishRetry = () => resolve({ data: [league()] }); });
  });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  await openNewLeague();
  await userEvent.click(screen.getByLabelText(/League name/));
  expect(screen.getByLabelText(/League name/)).toHaveFocus();

  finishRetry();
  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  expect(screen.getByLabelText(/League name/)).toHaveFocus();
});

test.each([
  ['leagues', () => apiClient.get.mockResolvedValue({ data: [league()] }), () => screen.findByText('Sunday Ballers')],
  ['no leagues', () => apiClient.get.mockResolvedValue({ data: [] }), () => screen.findByText(/you aren't in any leagues yet/i)],
  ['a failed read', () => apiClient.get.mockRejectedValue({ response: { data: { error: 'server exploded' } } }), () => screen.findByText('server exploded')],
])('the first load with %s leaves focus where it was', async (name, arrange, settled) => {
  arrange();

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await settled();

  expect(document.body).toHaveFocus();
});

test('Try again re-reads the list and shows the leagues when it succeeds', async () => {
  let leagueReads = 0;
  apiClient.get.mockImplementation((url) => {
    if (url !== '/api/league') return Promise.resolve({ data: [] });
    leagueReads += 1;
    return leagueReads === 1
      ? Promise.reject({ response: { data: { error: 'server exploded' } } })
      : Promise.resolve({ data: [league()] });
  });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  expect(screen.queryByText('server exploded')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('region', { name: 'Your leagues' })).toHaveFocus());
});

test('Try again on a still-failing read keeps the error, offers it again and puts focus on it', async () => {
  apiClient.get.mockRejectedValue({ response: { data: { error: 'server exploded' } } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

  expect(await screen.findByText('server exploded')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus());
  expect(screen.queryByText(/you aren't in any leagues yet/i)).not.toBeInTheDocument();
});

test('the empty state offers Create a league and Join with a code, each at least 44px tall', async () => {
  apiClient.get.mockResolvedValue({ data: [] });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  expect(await screen.findByText("You aren't in any leagues yet.")).toBeInTheDocument();
  const create = screen.getByRole('button', { name: 'Create a league' });
  const join = screen.getByRole('button', { name: 'Join with a code' });
  expect(create).toHaveClass('MuiButton-contained');
  expect(join).toHaveClass('MuiButton-outlined');
  expect(create).toHaveStyle({ minHeight: '44px' });
  expect(join).toHaveStyle({ minHeight: '44px' });
});

test('Create a league opens the New league dialog on the Create tab', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  await userEvent.click(await screen.findByRole('button', { name: 'Create a league' }));

  expect(screen.getByRole('dialog', { name: 'New league' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Create League' })).toHaveAttribute('aria-selected', 'true');
});

test('Join with a code opens the New league dialog on the Join tab', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

  await userEvent.click(await screen.findByRole('button', { name: 'Join with a code' }));

  expect(screen.getByRole('dialog', { name: 'New league' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Join League' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByLabelText(/Invite code/)).toBeInTheDocument();
});

test('deleting a league calls the delete endpoint and refetches', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ id: 7 })] });
  apiClient.delete.mockResolvedValue({});

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('button', { name: /^League actions for / }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete League' }));

  await waitFor(() => expect(apiClient.delete).toHaveBeenCalledWith('/api/league/7'));
  expect(apiClient.get).toHaveBeenCalledTimes(3);
});

test('a delete whose refetch fails keeps the card and the error, with no Try again', async () => {
  let leagueReads = 0;
  apiClient.get.mockImplementation((url) => {
    if (url !== '/api/league') return Promise.resolve({ data: [] });
    leagueReads += 1;
    return leagueReads === 1
      ? Promise.resolve({ data: [league({ id: 7 })] })
      : Promise.reject({ response: { data: { error: 'server exploded' } } });
  });
  apiClient.delete.mockResolvedValue({});

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('button', { name: /^League actions for / }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete League' }));

  expect(await screen.findByText('server exploded')).toBeInTheDocument();
  expect(screen.getByText('Sunday Ballers')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  expect(screen.queryByText(/you aren't in any leagues yet/i)).not.toBeInTheDocument();
});

test('canceling the delete confirmation dialog leaves the league intact', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ id: 7 })] });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('button', { name: /^League actions for / }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  expect(await screen.findByRole('heading', { name: /delete sunday ballers\?/i })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: /delete sunday ballers\?/i })).not.toBeInTheDocument()
  );
  expect(apiClient.delete).not.toHaveBeenCalled();
  expect(screen.getByText('Sunday Ballers')).toBeInTheDocument();
});

test('renders Dashboard/Draft Room/Matchups links pointing at the correct league id', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ id: 42 })] });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/league/42');
  expect(screen.getByRole('link', { name: 'Draft Room' })).toHaveAttribute('href', '/league/42/draft');
  expect(screen.getByRole('link', { name: 'Game Center' })).toHaveAttribute('href', '/league/42/game-center');
});

// --- League type at creation ---

test("creating an NFL pick'em league hides the fantasy fields and sends leagueType, pickemMode and an explicit maxTeams only", async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { id: 77, invite_code: 'pool99' } });

  renderWithDashboard();
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  expect(screen.getByRole('radio', { name: /Fantasy football league/ })).toBeChecked();
  await userEvent.type(screen.getByLabelText(/League name/), 'Office Pool');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Office Champs');
  // Fantasy-only state set BEFORE the switch must not leak into the payload.
  fireEvent.change(screen.getByLabelText('Draft date'), { target: { value: '2026-09-04T13:00' } });
  await userEvent.click(screen.getByRole('radio', { name: /NFL pick'em league/ }));

  expect(screen.queryByLabelText('Scoring')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Draft date')).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /Straight up/ })).toBeChecked();

  await userEvent.click(screen.getByRole('button', { name: /advanced settings/i }));
  expect(screen.queryByLabelText(/Min teams/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Best ball mode')).not.toBeInTheDocument();
  const maxTeams = screen.getByLabelText('Max teams');
  expect(maxTeams).toHaveAttribute('max', '50');
  await userEvent.clear(maxTeams);
  await userEvent.type(maxTeams, '40');

  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league', {
      name: 'Office Pool',
      teamName: 'Office Champs',
      maxTeams: 40,
      leagueType: 'pickem',
      pickemMode: 'straight',
    })
  );
  expect(await screen.findByText('Dashboard opened')).toBeInTheDocument();
});

test("choosing Both keeps the fantasy fields, caps teams at 20, and sends the chosen confidence mode", async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { invite_code: 'abc123' } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.type(screen.getByLabelText(/League name/), 'Everything League');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Everything Squad');
  await userEvent.click(screen.getByRole('radio', { name: /^Both/ }));
  await userEvent.click(screen.getByRole('radio', { name: /Confidence/ }));
  expect(screen.getByLabelText('Scoring')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /advanced settings/i }));
  expect(screen.getByLabelText(/Min teams/)).toBeInTheDocument();
  expect(screen.getByLabelText('Max teams')).toHaveAttribute('max', '20');
  await userEvent.click(screen.getByLabelText('Best ball mode'));

  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league', {
      name: 'Everything League',
      teamName: 'Everything Squad',
      maxTeams: 10,
      minTeams: 8,
      leagueType: 'both',
      pickemMode: 'confidence',
      bestBall: true,
    })
  );
});

test("switching back from pick'em keeps min teams inside the re-capped max", async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  apiClient.post.mockResolvedValue({ data: { invite_code: 'abc123' } });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.type(screen.getByLabelText(/League name/), 'Small League');
  await userEvent.type(screen.getByLabelText(/Team name/), 'Small Squad');
  await userEvent.click(screen.getByRole('radio', { name: /NFL pick'em league/ }));
  await userEvent.click(screen.getByRole('button', { name: /advanced settings/i }));
  const maxTeams = screen.getByLabelText('Max teams');
  await userEvent.clear(maxTeams);
  await userEvent.type(maxTeams, '3');
  // Min teams was hidden while the type was pick'em; the switch back must not
  // leave the (still hidden until now) default of 8 above the max of 3.
  await userEvent.click(screen.getByRole('radio', { name: /^Both/ }));
  expect(screen.getByLabelText(/Min teams/)).toHaveValue(3);
  await userEvent.click(screen.getByRole('button', { name: 'Create League' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league', {
      name: 'Small League',
      teamName: 'Small Squad',
      maxTeams: 3,
      minTeams: 3,
      leagueType: 'both',
      pickemMode: 'straight',
    })
  );
});

test('an empty or out-of-range team count blocks Create League with a visible reason instead of a silent submit', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();

  await userEvent.type(screen.getByLabelText(/League name/), 'Office Pool');
  await userEvent.click(screen.getByRole('radio', { name: /NFL pick'em league/ }));
  await userEvent.click(screen.getByRole('button', { name: /advanced settings/i }));
  const maxTeams = screen.getByLabelText('Max teams');
  await userEvent.clear(maxTeams);
  // Switching type must not quietly invent a count for an empty field.
  await userEvent.click(screen.getByRole('radio', { name: /^Both/ }));
  expect(screen.getByLabelText('Max teams')).toHaveValue(null);
  expect(screen.getByRole('button', { name: 'Create League' })).toBeDisabled();
  expect(screen.getByText(/team limits/i, { selector: 'p, span' })).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('Max teams'), '60');
  expect(screen.getByRole('button', { name: 'Create League' })).toBeDisabled();
  await userEvent.clear(screen.getByLabelText('Max teams'));
  await userEvent.type(screen.getByLabelText('Max teams'), '12');
  expect(screen.getByRole('button', { name: 'Create League' })).toBeEnabled();
  expect(apiClient.post).not.toHaveBeenCalled();
});

// The preview never carries an account name at all (#115 / #379): the viewer
// holding an invite code is by definition not a member, so the commissioner
// is named by their Team (#181).
const previewFor = (overrides = {}) => ({
  id: 7, name: "Office Pick'em", maxTeams: 12, teamCount: 3, scoringPreset: null, bestBall: false,
  pickemOnly: true, pickemEnabled: true, joinApproval: false, draftDate: null, alreadyMember: false,
  myRequestStatus: null, isPublic: false, ownerTeamName: 'Gridiron Gang',
  openSlots: true, joinable: true, joinReason: null,
  ...overrides,
});

/** The list call answers with `leagues`; the preview call with `preview` (a value) or rejects (an Error). */
const mockGets = ({ leagues = [], preview }) => {
  apiClient.get.mockImplementation((url) => {
    if (url.startsWith('/api/league/preview')) {
      return preview instanceof Error ? Promise.reject(preview) : Promise.resolve({ data: preview });
    }
    return Promise.resolve({ data: leagues });
  });
};

test("an invite deep link previews the league before joining: name, league type and seats", async () => {
  mockGets({ preview: previewFor() });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  expect(await screen.findByText("Office Pick'em")).toBeInTheDocument();
  expect(screen.getByText("Pick'em")).toBeInTheDocument();
  expect(screen.getByText(/3\/12 teams/)).toBeInTheDocument();
  expect(screen.getByText(/run by Gridiron Gang/i)).toBeInTheDocument();
  expect(apiClient.get).toHaveBeenCalledWith('/api/league/preview?code=e402e816');
  expect(screen.getByRole('button', { name: 'Join League' })).toBeEnabled();
});

test("the preview names the commissioner by Team, never by an account name", async () => {
  mockGets({ preview: previewFor() });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  const card = await screen.findByTestId('invite-preview');
  expect(card).toHaveTextContent('run by Gridiron Gang');
  // Regression guard: nothing renders an account name, and there is no
  // fallback to one anywhere in the card.
  expect(card).not.toHaveTextContent(/alice\b/i);
});

// #209: occupancy and attribution used to share one text node ("3/12 teams
// · run by Gridiron Gang"), so a screen reader announced two unrelated facts
// as a single joined claim. The maintainer's ruling (binding, issue #209) is
// option 1: no wording changes at all - the two elements carry the exact
// same words as before, split at the block boundary that already existed
// visually. These two tests assert the STRUCTURE, distinct from the
// wording tests above which stay green in intent unchanged.
test("occupancy and attribution render as two separate block elements, not one joined sentence", async () => {
  mockGets({ preview: previewFor() });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  const card = await screen.findByTestId('invite-preview');
  const name = screen.getByText('Office Pick\'em');
  const occupancy = screen.getByText(/3\/12 teams/);
  const attribution = screen.getByText(/run by Gridiron Gang/i);

  // Different nodes, and each carries only its own fact - a reader landing
  // on either element hears one claim, never both joined.
  expect(occupancy).not.toBe(attribution);
  expect(occupancy).not.toHaveTextContent(/run by/i);
  expect(attribution).not.toHaveTextContent(/teams/i);
  // The preview name and both facts are semantic blocks. The name is not a
  // heading; it carries subtitle styling with an explicit paragraph element.
  expect(occupancy.tagName).toBe('P');
  expect(attribution.tagName).toBe('P');
  expect(name.tagName).toBe('P');
  // Testing Library queries can't express "count the paragraph children of
  // this node" - node access is the only way to check the structure itself
  // rather than just the text it contains.
  // eslint-disable-next-line testing-library/no-node-access
  expect(card.querySelectorAll('p')).toHaveLength(3);
});

test("a commissioner with no Team row shows the seat count alone, in one element, not a dangling second one", async () => {
  mockGets({ preview: previewFor({ ownerTeamName: null }) });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  const card = await screen.findByTestId('invite-preview');
  expect(card).toHaveTextContent('3/12 teams');
  // No dangling "run by", no middot with nothing after it, and above all no
  // fallback to the username: a missing Team name drops the clause entirely.
  expect(card).not.toHaveTextContent(/run by/i);
  expect(card).not.toHaveTextContent(/alice\b/i);
  expect(card).not.toHaveTextContent(/teams\s*·/);
  // The title and seat count remain; no third, empty attribution block is
  // left behind. An empty live-region child is still a node a screen reader
  // can land on.
  // eslint-disable-next-line testing-library/no-node-access
  expect(card.querySelectorAll('p')).toHaveLength(2);
});

// #209's second problem: the card appeared with no live region and no
// association to the field, so a screen-reader user who pastes a code hears
// nothing. Matches the role=status + aria-live=polite convention #215
// already established for the Draft room's readiness announcement.
test("the preview card is a polite live region once it appears", async () => {
  mockGets({ preview: previewFor() });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  // findByRole, not getByTestId then read the attribute off it: this fails
  // if the card lacks role="status" at the moment it becomes findable, which
  // is the exact regression #209 exists to close.
  const region = await screen.findByRole('status');
  expect(region).toHaveAttribute('data-testid', 'invite-preview');
  expect(region).toHaveAttribute('aria-live', 'polite');
});

test("the card is genuinely inserted into the DOM when the preview arrives, not rendered all along and merely revealed", async () => {
  // A live region only gets announced by observing MUTATIONS to DOM it is
  // already watching - present-but-hidden-then-shown-via-CSS is a different
  // failure mode this ticket also has to rule out. A MutationObserver
  // attached to the join form (mounted from the first render, well before
  // any preview exists) is the same mechanism assistive technology's own
  // accessibility-tree updates key off, so recording an addedNodes entry for
  // the card is evidence the insertion is real, not just that the node can
  // eventually be found.
  //
  // The insertion happens across the debounced fetch's `await`, so a
  // callback that accumulates records is required rather than polling
  // takeRecords() afterward - a no-op callback would let the delivery
  // microtask drain (and discard) the queue in between, reporting zero
  // records even though the insertion genuinely happened.
  mockGets({ preview: previewFor() });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  // Testing Library has no query for "the form this field lives in", and a
  // MutationObserver needs a real DOM node to attach to - only one form is
  // ever mounted at a time (Create XOR Join), so this is unambiguous.
  // eslint-disable-next-line testing-library/no-node-access
  const form = document.querySelector('form');
  expect(form).toContainElement(screen.getByLabelText(/Invite code/i));
  expect(screen.queryByTestId('invite-preview')).not.toBeInTheDocument();

  // An accumulating callback, not a no-op + takeRecords() after the await
  // below. Tried that first: it silently returned 0 records every time,
  // because the mutation's delivery microtask fires (and drains the queue
  // into the no-op) before control returns here. A test built that way would
  // have passed while observing nothing.
  const capturedRecords = [];
  const observer = new MutationObserver((records) => capturedRecords.push(...records));
  observer.observe(form, { childList: true, subtree: true });

  const card = await screen.findByTestId('invite-preview');
  observer.disconnect();

  const cardWasInserted = capturedRecords.some((record) =>
    Array.from(record.addedNodes).some((node) => node === card || (node.contains && node.contains(card)))
  );
  expect(cardWasInserted).toBe(true);
});

test('a failed preview (unknown code) shows no card and leaves Join usable', async () => {
  const notFound = Object.assign(new Error('Request failed with status code 404'), {
    response: { status: 404, data: { error: 'no league with that invite code' } },
  });
  mockGets({ preview: notFound });
  apiClient.post.mockResolvedValue({});

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=deadbeef',
  });

  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/league/preview?code=deadbeef'));
  expect(screen.queryByTestId('invite-preview')).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText(/Team name/), 'Late Entry');
  await userEvent.click(screen.getByRole('button', { name: 'Join League' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league/join', { inviteCode: 'deadbeef', teamName: 'Late Entry' })
  );
});

test('typing a code previews it once it is long enough', async () => {
  mockGets({ preview: previewFor({ name: 'Sunday Ballers', pickemOnly: false, pickemEnabled: false, scoringPreset: 'ppr' }) });

  renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
  await screen.findByText(/you aren't in any leagues yet/i);
  await openNewLeague();
  await userEvent.click(screen.getByRole('tab', { name: 'Join League' }));
  await userEvent.type(screen.getByLabelText(/Invite code/), 'abc12');
  expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/api/league/preview'));

  await userEvent.type(screen.getByLabelText(/Invite code/), '3');
  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  expect(screen.getByText('PPR')).toBeInTheDocument();
  expect(apiClient.get).toHaveBeenCalledWith('/api/league/preview?code=abc123');
});

test('a preview answer that is not a league (an empty body) renders no card', async () => {
  mockGets({ preview: [] });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=abc1234',
  });

  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/league/preview?code=abc1234'));
  // Let the debounce and the resolved fetch settle before asserting absence.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByTestId('invite-preview')).not.toBeInTheDocument();
});

// The closed-joining note is keyed on the preview's joinReason (the server's
// joinability answer), never on a draft status: a pick'em-only pool has no draft.
test('a league whose draft has started previews with a closed-joining note', async () => {
  mockGets({ preview: previewFor({ name: 'Late Joiners', pickemOnly: false, pickemEnabled: false, scoringPreset: 'standard', joinable: false, joinReason: 'draft-started' }) });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  expect(await screen.findByText('Late Joiners')).toBeInTheDocument();
  expect(screen.getByText(/the draft has already started/i)).toBeInTheDocument();
});

test("a completed pick'em-only pool previews with a season-complete note, not a draft one", async () => {
  mockGets({ preview: previewFor({ name: 'Last Year\'s Pool', joinable: false, joinReason: 'season-complete' }) });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  expect(await screen.findByText("Last Year's Pool")).toBeInTheDocument();
  expect(screen.getByText(/the season is complete/i)).toBeInTheDocument();
  expect(screen.queryByText(/draft/i)).not.toBeInTheDocument();
});

test('a joinable preview carries no closed-joining note', async () => {
  mockGets({ preview: previewFor({ joinable: true, joinReason: null }) });

  renderWithProviders(<LeagueManagement />, {
    state: { user: { id: 1 } },
    path: '/league/join',
    route: '/league/join?code=e402e816',
  });

  expect(await screen.findByText("Office Pick'em")).toBeInTheDocument();
  expect(screen.queryByText(/joining is closed/i)).not.toBeInTheDocument();
});

// --- The list paints its device copy on a refresh (ADR 0074, spec #3633) ---

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('the list paints its device copy on a refresh', () => {
  const OWNED = league({ id: 9, name: 'Copied League' });

  beforeEach(() => {
    claimDevice({ id: 1 });
  });

  test('paints the copy while the list request is out, with no skeleton', () => {
    saveDeviceCopy(['leagues'], [OWNED]);
    apiClient.get.mockReturnValue(new Promise(() => {}));

    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

    expect(screen.getByText('Copied League')).toBeInTheDocument();
    expect(screen.queryAllByTestId('league-skeleton')).toHaveLength(0);
  });

  test('a first visit leaves a device copy of the list', async () => {
    apiClient.get.mockResolvedValue({ data: [OWNED] });

    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

    await screen.findByText('Copied League');
    await waitFor(() => expect(readDeviceCopy(['leagues'])?.data[0].name).toBe('Copied League'));
  });

  test('the answer replaces the copy in place, and the device copy holds it', async () => {
    saveDeviceCopy(['leagues'], [OWNED]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
    expect(screen.getByText('Copied League')).toBeInTheDocument();

    await act(async () => { list.resolve({ data: [league({ id: 9, name: 'Renamed League' })] }); });

    expect(screen.getByText('Renamed League')).toBeInTheDocument();
    expect(screen.queryByText('Copied League')).not.toBeInTheDocument();
    await waitFor(() => expect(readDeviceCopy(['leagues'])?.data[0].name).toBe('Renamed League'));
  });

  test('delete waits: an owned league in the copy has a disabled actions button until the answer lands', async () => {
    saveDeviceCopy(['leagues'], [OWNED]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });

    expect(screen.getByRole('button', { name: 'League actions for Copied League' })).toBeDisabled();

    await act(async () => { list.resolve({ data: [OWNED] }); });

    expect(screen.getByRole('button', { name: 'League actions for Copied League' })).toBeEnabled();
  });

  test('a failed read that removes the focused copy card hands focus to Try again', async () => {
    saveDeviceCopy(['leagues'], [OWNED]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
    act(() => { screen.getByRole('link', { name: 'Dashboard' }).focus(); });

    await act(async () => { list.reject({ response: { status: 500, data: { error: 'server exploded' } } }); });

    expect(await screen.findByRole('button', { name: 'Try again' })).toHaveFocus();
  });

  test('a list that settles without the focused copy card hands focus to the list region', async () => {
    saveDeviceCopy(['leagues'], [OWNED, league({ id: 10, name: 'Other League' })]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
    act(() => { screen.getAllByRole('link', { name: 'Dashboard' })[0].focus(); });

    await act(async () => { list.resolve({ data: [league({ id: 10, name: 'Other League' })] }); });

    expect(screen.getByRole('region', { name: 'Your leagues' })).toHaveFocus();
  });

  test('a failed read leaves focus where the user moved it, when that is outside the list', async () => {
    saveDeviceCopy(['leagues'], [OWNED]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
    act(() => { screen.getByRole('link', { name: 'Dashboard' }).focus(); });
    act(() => { screen.getByRole('button', { name: 'New league' }).focus(); });

    await act(async () => { list.reject({ response: { status: 500, data: { error: 'server exploded' } } }); });

    expect(await screen.findByText('server exploded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New league' })).toHaveFocus();
  });

  test('a 500 while the copy is on screen: Try again shows, the copy\'s cards go, and the copy stays on the device', async () => {
    saveDeviceCopy(['leagues'], [OWNED]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderWithProviders(<LeagueManagement />, { state: { user: { id: 1 } } });
    expect(screen.getByText('Copied League')).toBeInTheDocument();

    await act(async () => { list.reject({ response: { status: 500, data: { error: 'server exploded' } } }); });

    expect(await screen.findByText('server exploded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('Copied League')).not.toBeInTheDocument();
    expect(readDeviceCopy(['leagues'])).toBeDefined();
  });
});
