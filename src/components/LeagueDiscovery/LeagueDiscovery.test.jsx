import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import LeagueDiscovery from './LeagueDiscovery';
import { invalidate } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const renderScreen = () =>
  renderWithProviders(<LeagueDiscovery />, { route: '/discover', path: '/discover' });

const league = (overrides = {}) => ({
  id: 1,
  name: 'Sunday Ballers',
  maxTeams: 10,
  teamCount: 8,
  openSlots: true,
  scoringPreset: 'ppr',
  bestBall: false,
  joinApproval: false,
  draftDate: '2026-09-04T13:00:00.000Z',
  createdAt: '2026-07-01T00:00:00.000Z',
  alreadyMember: false,
  myRequestStatus: null,
  ...overrides,
});

// A discovery card is a layout container with no role of its own, so it
// carries a stable test id; the card for a league is the one holding its name.
async function leagueCard(name) {
  await screen.findByText(name);
  const card = screen
    .getAllByTestId('league-discovery-card')
    .find((item) => within(item).queryByText(name));
  if (!card) throw new Error(`No discovery card found for ${name}`);
  return card;
}

// The resource store and the device outlive a test: each test starts with neither.
beforeEach(() => {
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
});

afterEach(() => {
  jest.clearAllMocks();
});

test('shows skeleton placeholders before data arrives', () => {
  apiClient.get.mockReturnValue(new Promise(() => {}));
  renderScreen();
  expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
});

test('renders the league list with teams, scoring chip, best ball chip, and draft date', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ bestBall: true })] });
  renderScreen();

  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  expect(screen.getByText(/8\/10 teams · 2 slots open/)).toBeInTheDocument();
  expect(screen.getByText('PPR')).toBeInTheDocument();
  expect(screen.getByText('Best Ball')).toBeInTheDocument();
  expect(screen.getByText(`Draft: ${new Date('2026-09-04T13:00:00.000Z').toLocaleString()}`)).toBeInTheDocument();
  expect(screen.getByText('1 public league found')).toBeInTheDocument();
});

test('shows a create-league CTA when there are no public leagues and no filters', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderScreen();

  expect(await screen.findByText(/no public leagues yet/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /create a league/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /invite friends/i })).toBeInTheDocument();
});

test('blames the filters only when a search is active and nothing matches', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderScreen();

  const searchBox = await screen.findByLabelText('Search');
  await userEvent.type(searchBox, 'zzz');
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));

  expect(await screen.findByText(/no leagues match your filters/i)).toBeInTheDocument();
});

test('shows an error alert when the fetch fails', async () => {
  apiClient.get.mockRejectedValue({ response: { data: { error: 'discovery unavailable' } } });
  renderScreen();

  expect(await screen.findByText('discovery unavailable')).toBeInTheDocument();
});

test('always includes the default sort, and submitting search adds the search param', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?sort=newest');

  await userEvent.type(screen.getByLabelText('Search'), 'Sunday');
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?search=Sunday&sort=newest')
  );
});

test('changing the scoring filter refetches with the scoring param', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByLabelText('Scoring'));
  await userEvent.click(await screen.findByRole('option', { name: 'PPR' }));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?scoring=ppr&sort=newest')
  );
});

test('toggling "Open slots only" refetches with the openSlots param', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByLabelText('Open slots only'));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?openSlots=true&sort=newest')
  );
});

test('changing sort refetches with the new sort param', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByLabelText('Sort by'));
  await userEvent.click(await screen.findByRole('option', { name: 'Draft date' }));

  await waitFor(() =>
    // snake_case: must match the server's VALID_DISCOVER_SORTS enum exactly
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?sort=draft_date')
  );
});

test('direct join posts team name and navigates to the league dashboard on 201', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  apiClient.post.mockResolvedValue({ status: 201, data: { league: { id: 1 }, team: { id: 5 } } });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('button', { name: 'Join' }));
  await userEvent.type(screen.getByLabelText(/Team name/), "Cory's Squad");
  await userEvent.click(screen.getByRole('button', { name: 'Join' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league/1/join-public', {
      teamName: "Cory's Squad",
    })
  );
  expect(mockNavigate).toHaveBeenCalledWith('/league/1');
});

test('an approval-required league shows "Request to join" and flips to a disabled pending state on 202', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ joinApproval: true })] });
  apiClient.post.mockResolvedValue({ status: 202, data: { status: 'pending' } });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('button', { name: 'Request to join' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText(/Team name/), "Cory's Squad");
  await userEvent.click(within(dialog).getByRole('button', { name: 'Request to join' }));

  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Request pending' })).toBeDisabled()
  );
  expect(mockNavigate).not.toHaveBeenCalled();
});

test('a league with myRequestStatus "pending" renders the disabled pending state on load', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ joinApproval: true, myRequestStatus: 'pending' })] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('button', { name: 'Request pending' })).toBeDisabled();
});

test('an already-member league shows a View link instead of a join button', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ alreadyMember: true })] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute('href', '/league/1');
  expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument();
});

test('a full League shows a disabled League full button where Join was', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ maxTeams: 2, teamCount: 2, openSlots: false })] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('button', { name: 'League full' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument();
});

test('a full approval League shows a disabled League full button where Request to join was', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ maxTeams: 2, teamCount: 2, openSlots: false, joinApproval: true })] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('button', { name: 'League full' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Request to join' })).not.toBeInTheDocument();
});

test('a member of a full League still gets the View link, not League full', async () => {
  apiClient.get.mockResolvedValue({ data: [league({ maxTeams: 2, teamCount: 2, openSlots: false, alreadyMember: true })] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute('href', '/league/1');
  expect(screen.queryByRole('button', { name: 'League full' })).not.toBeInTheDocument();
});

test('a pending request to a full League still shows Request pending, not League full', async () => {
  apiClient.get.mockResolvedValue({
    data: [league({ maxTeams: 2, teamCount: 2, openSlots: false, joinApproval: true, myRequestStatus: 'pending' })],
  });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('button', { name: 'Request pending' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'League full' })).not.toBeInTheDocument();
});

test('an open League keeps an enabled Join button', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'League full' })).not.toBeInTheDocument();
});

test("a pick'em-only league is labelled Pick'em and shows no scoring preset or draft date", async () => {
  apiClient.get.mockResolvedValue({
    data: [
      league({ id: 5, name: 'Office Pool', pickemOnly: true, scoringPreset: null, draftDate: null, maxTeams: 50, teamCount: 12 }),
      league({ id: 1, name: 'Sunday Ballers', pickemOnly: false }),
    ],
  });
  renderScreen();

  const pool = await leagueCard('Office Pool');
  expect(within(pool).getByText("Pick'em")).toBeInTheDocument();
  expect(within(pool).queryByText('Standard')).not.toBeInTheDocument();
  expect(within(pool).queryByText(/Draft/)).not.toBeInTheDocument();
  expect(within(pool).getByText(/12\/50 teams · 38 slots open/)).toBeInTheDocument();
  expect(within(pool).getByText('Pick winners every week · no draft')).toBeInTheDocument();

  const fantasy = await leagueCard('Sunday Ballers');
  expect(within(fantasy).queryByText("Pick'em")).not.toBeInTheDocument();
  expect(within(fantasy).getByText('PPR')).toBeInTheDocument();
  expect(within(fantasy).getByText(/^Draft: /)).toBeInTheDocument();
});

test("a full pick'em-only league reads the same as an open one (the slot count carries the availability)", async () => {
  apiClient.get.mockResolvedValue({
    data: [league({ id: 5, name: 'Office Pool', pickemOnly: true, scoringPreset: null, draftDate: null, maxTeams: 12, teamCount: 12 })],
  });
  renderScreen();

  const pool = await leagueCard('Office Pool');
  expect(within(pool).getByText(/12\/12 teams · 0 slots open/)).toBeInTheDocument();
  expect(within(pool).getByText('Pick winners every week · no draft')).toBeInTheDocument();
  expect(within(pool).queryByText(/join any time|joins stay open/i)).not.toBeInTheDocument();
});

// --- League type filter ---

test("choosing League type = Pick'em refetches with type=pickem, hides Scoring and the Draft date sort", async () => {
  apiClient.get.mockResolvedValue({ data: [league({ id: 5, name: 'Office Pool', pickemOnly: true, scoringPreset: null, draftDate: null })] });
  renderScreen();
  await screen.findByText('Office Pool');
  expect(screen.getByLabelText('Scoring')).toBeInTheDocument();

  await userEvent.click(screen.getByLabelText('League type'));
  await userEvent.click(await screen.findByRole('option', { name: "Pick'em only" }));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?type=pickem&sort=newest')
  );
  expect(screen.queryByLabelText('Scoring')).not.toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Sort by'));
  expect(screen.queryByRole('option', { name: 'Draft date' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Newest' })).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  // The pool row still renders its chip.
  const card = await leagueCard('Office Pool');
  expect(within(card).getByText("Pick'em")).toBeInTheDocument();
});

test("choosing League type = Fantasy refetches with type=fantasy and keeps Scoring", async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByLabelText('League type'));
  await userEvent.click(await screen.findByRole('option', { name: 'Fantasy football' }));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?type=fantasy&sort=newest')
  );
  expect(screen.getByLabelText('Scoring')).toBeInTheDocument();
});

test("switching to Pick'em drops a Scoring filter and a Draft date sort that cannot apply", async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByLabelText('Scoring'));
  await userEvent.click(await screen.findByRole('option', { name: 'PPR' }));
  await userEvent.click(screen.getByLabelText('Sort by'));
  await userEvent.click(await screen.findByRole('option', { name: 'Draft date' }));
  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?scoring=ppr&sort=draft_date')
  );

  await userEvent.click(screen.getByLabelText('League type'));
  await userEvent.click(await screen.findByRole('option', { name: "Pick'em only" }));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?type=pickem&sort=newest')
  );
});

test('a league-type filter counts as an active filter for the empty state', async () => {
  apiClient.get.mockResolvedValue({ data: [] });
  renderScreen();
  await screen.findByText(/No public leagues yet/);

  await userEvent.click(screen.getByLabelText('League type'));
  await userEvent.click(await screen.findByRole('option', { name: "Pick'em only" }));

  expect(await screen.findByText(/No leagues match your filters/)).toBeInTheDocument();
});

test("the join dialog for a pick'em-only league explains what the team name is", async () => {
  apiClient.get.mockResolvedValue({ data: [league({ id: 5, name: 'Office Pool', pickemOnly: true, scoringPreset: null, draftDate: null })] });
  renderScreen();
  await screen.findByText('Office Pool');

  await userEvent.click(screen.getByRole('button', { name: 'Join' }));
  expect(await screen.findByLabelText(/Team name/)).toBeInTheDocument();
  expect(screen.getByText("Your name in the pick'em standings.")).toBeInTheDocument();
});

test("a fantasy league that also plays pick'em shows both its scoring chip and a Pick'em chip, and lists under Fantasy football", async () => {
  apiClient.get.mockResolvedValue({ data: [league({ id: 6, name: 'Both League', pickemOnly: false, pickemEnabled: true, scoringPreset: 'ppr' })] });
  renderScreen();
  const card = await leagueCard('Both League');
  expect(within(card).getByText('PPR')).toBeInTheDocument();
  expect(within(card).getByText("Pick'em")).toBeInTheDocument();
  expect(within(card).getByText(/^Draft: /)).toBeInTheDocument();

  await userEvent.click(screen.getByLabelText('League type'));
  await userEvent.click(await screen.findByRole('option', { name: 'Fantasy football' }));
  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?type=fantasy&sort=newest')
  );
});

test('type and scoring compose in the query string in a fixed order', async () => {
  apiClient.get.mockResolvedValue({ data: [league()] });
  renderScreen();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByLabelText('League type'));
  await userEvent.click(await screen.findByRole('option', { name: 'Fantasy football' }));
  await userEvent.click(screen.getByLabelText('Scoring'));
  await userEvent.click(await screen.findByRole('option', { name: 'PPR' }));

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?scoring=ppr&type=fantasy&sort=newest')
  );
});

// --- The list paints its device copy on a refresh (ADR 0074, spec #3633) ---

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('the list paints its device copy on a refresh', () => {
  const DEFAULT_VIEW = '/api/league/discover?sort=newest';

  beforeEach(() => {
    claimDevice({ id: 1 });
  });

  test('paints the copy for the default view while the request is out', () => {
    saveDeviceCopy(['league-discover', DEFAULT_VIEW], [league({ name: 'Copied Ballers' })]);
    apiClient.get.mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.getByTestId('league-discovery-card')).toHaveTextContent('Copied Ballers');
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
  });

  test('joining waits: the join button is disabled while the copy is on screen and enabled once the answer lands', async () => {
    saveDeviceCopy(['league-discover', DEFAULT_VIEW], [league({ name: 'Copied Ballers' })]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderScreen();

    expect(screen.getByRole('button', { name: 'Join' })).toBeDisabled();

    await act(async () => { list.resolve({ data: [league({ name: 'Copied Ballers' })] }); });

    expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled();
  });

  test('a filter change keeps the last results and the form on screen while its read is out, and their controls stay as they were', async () => {
    apiClient.get.mockResolvedValue({ data: [league({ name: 'Sunday Ballers' })] });
    renderScreen();
    await screen.findByText('Sunday Ballers');

    const pending = deferred();
    apiClient.get.mockReturnValue(pending.promise);
    await userEvent.click(screen.getByLabelText('Open slots only'));

    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?openSlots=true&sort=newest')
    );
    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toBeInTheDocument();
    expect(screen.getByLabelText('Open slots only')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled();

    await act(async () => { pending.resolve({ data: [league({ name: 'Open Ballers' })] }); });

    expect(await screen.findByText('Open Ballers')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled();
  });

  test('a filter change over a copy that then fails takes the copy off the screen', async () => {
    saveDeviceCopy(['league-discover', DEFAULT_VIEW], [league({ name: 'Copied Ballers' })]);
    apiClient.get.mockReturnValue(new Promise(() => {}));
    renderScreen();
    expect(screen.getByTestId('league-discovery-card')).toHaveTextContent('Copied Ballers');

    const next = deferred();
    apiClient.get.mockReturnValue(next.promise);
    await userEvent.click(screen.getByLabelText('Open slots only'));
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?openSlots=true&sort=newest')
    );

    await act(async () => { next.reject({ response: { status: 500, data: { error: 'discovery unavailable' } } }); });

    expect(await screen.findByText('discovery unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Copied Ballers')).not.toBeInTheDocument();
  });

  test('a read out over an empty answer shows the skeleton, not "no matches"', async () => {
    apiClient.get.mockResolvedValue({ data: [] });
    renderScreen();
    await screen.findByText(/no public leagues yet/i);

    await userEvent.type(screen.getByLabelText('Search'), 'zzz');
    apiClient.get.mockReturnValue(new Promise(() => {}));
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/api/league/discover?search=zzz&sort=newest')
    );
    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    expect(screen.queryByText(/no leagues match your filters/i)).not.toBeInTheDocument();
    expect(screen.queryByText('0 public leagues found')).not.toBeInTheDocument();
  });

  test('the public leagues found line shows with the copy on screen', () => {
    saveDeviceCopy(['league-discover', DEFAULT_VIEW], [league()]);
    apiClient.get.mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.getByText('1 public league found')).toBeInTheDocument();
  });

  test('the answer replaces the copy in place and the device copy holds it', async () => {
    saveDeviceCopy(['league-discover', DEFAULT_VIEW], [league({ name: 'Copied Ballers' })]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderScreen();

    await act(async () => { list.resolve({ data: [league({ name: 'Renamed Ballers' })] }); });

    expect(screen.getByTestId('league-discovery-card')).toHaveTextContent('Renamed Ballers');
    await waitFor(() => expect(readDeviceCopy(['league-discover', DEFAULT_VIEW]).data[0].name).toBe('Renamed Ballers'));
  });

  test('a 500 with the copy on screen shows the error alone, with no card from the copy', async () => {
    saveDeviceCopy(['league-discover', DEFAULT_VIEW], [league({ name: 'Copied Ballers' })]);
    const list = deferred();
    apiClient.get.mockReturnValue(list.promise);
    renderScreen();

    await act(async () => { list.reject({ response: { status: 500, data: { error: 'discovery unavailable' } } }); });

    expect(await screen.findByText('discovery unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Copied Ballers')).not.toBeInTheDocument();
  });

  test('a first visit leaves a copy for the default view, and a search leaves none', async () => {
    const SEARCH_VIEW = '/api/league/discover?search=dynasty&sort=newest';
    const searched = deferred();
    apiClient.get.mockImplementation((url) => (url === SEARCH_VIEW ? searched.promise : Promise.resolve({ data: [league()] })));
    renderScreen();
    await screen.findByText('Sunday Ballers');
    expect(readDeviceCopy(['league-discover', DEFAULT_VIEW])).toBeDefined();

    await userEvent.type(screen.getByLabelText('Search'), 'dynasty');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(apiClient.get).toHaveBeenLastCalledWith(SEARCH_VIEW));
    await act(async () => { searched.resolve({ data: [league({ name: 'Dynasty Ballers' })] }); });

    expect(await screen.findByText('Dynasty Ballers')).toBeInTheDocument();
    expect(readDeviceCopy(['league-discover', SEARCH_VIEW])).toBeUndefined();
    expect(Object.keys(window.localStorage).filter((key) => key.includes('dynasty'))).toHaveLength(0);
  });
});
