import React from 'react';
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import { clearLeagueCache } from '../../hooks/useLeague';
import { clearPickemSettingsCache, setPickemSettings, usePickemSettings } from '../../entities/pickem-game';
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import { invalidate } from '../../lib/resourceCache';
import LeagueRules from './LeagueRules';
import apiClient from '../../api/apiClient';

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

// Each test starts with no cached response and no device copy from the one before, and holds the device as viewer 1.
beforeEach(() => {
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
});

const SCORING_DEFAULTS = {
  passing: { yards: 0.04, touchdowns: 4, interceptions: -2 },
  rushing: { yards: 0.1, touchdowns: 6 },
  receiving: { yards: 0.1, touchdowns: 6, reception: 0 },
  misc: { fumblesLost: -2 },
  kicking: {
    extraPoint: 1,
    fieldGoal: [
      { min: 0, max: 39, points: 3 },
      { min: 40, max: 49, points: 4 },
      { min: 50, max: null, points: 5 },
    ],
  },
  teamDefense: { sack: 1 },
  idp: { soloTackle: 1 },
};

const league = (overrides = {}) => ({
  id: 7,
  name: 'Test League',
  owner_id: 1,
  scoring_preset: 'half_ppr',
  scoring_rules: null,
  dp_enabled: false,
  roster_slots: [
    { key: 'QB', count: 1, eligiblePositions: ['QB'] },
    { key: 'FLEX', count: 1, eligiblePositions: ['RB', 'WR', 'TE'] },
  ],
  bench_slots: 5,
  ir_slots: 1,
  position_caps: {},
  waiver_type: 'faab',
  faab_budget: 100,
  waiver_period_hours: 48,
  trade_review_hours: 24,
  trade_veto_votes: 0,
  trade_deadline_week: 11,
  regular_season_weeks: 14,
  playoff_teams: 6,
  playoff_consolation: true,
  keepers_enabled: false,
  keeper_count: 0,
  ...overrides,
});

const mockRequests = ({ leagueRow = league(), leagueError, defaultsError } = {}) => {
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/scoring/rules') {
      return defaultsError
        ? Promise.reject(defaultsError)
        : Promise.resolve({ data: { defaults: SCORING_DEFAULTS, presets: {} } });
    }
    if (url.startsWith('/api/league/')) {
      return leagueError
        ? Promise.reject(leagueError)
        : Promise.resolve({ data: { league: leagueRow, teams: [] } });
    }
    return Promise.resolve({ data: {} });
  });
};

const renderPage = (route = '/league/7/rules') => renderWithProviders(<LeagueRules />, {
  route,
  path: '/league/:leagueId/rules',
  state: { user: { id: 2, username: 'member' } },
});

describe('LeagueRules', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearLeagueCache();
    clearPickemSettingsCache();
  });

  it('renders every rules tab for a plain member', async () => {
    mockRequests();
    renderPage();

    expect(await screen.findByRole('heading', { name: 'League Rules' })).toBeInTheDocument();
    for (const label of ['Scoring', 'Roster', 'Waivers & Trades', 'Playoffs & Season']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
  });

  it('shows scoring values and no edit controls', async () => {
    mockRequests();
    renderPage();

    expect(await screen.findByRole('region', { name: 'Passing' })).toBeInTheDocument();
    const passing = screen.getByRole('table', { name: 'Passing scoring' });
    expect(within(passing).getByText('Touchdown')).toBeInTheDocument();
    // Tier ranges from the field-goal array.
    expect(screen.getByText('40–49')).toBeInTheDocument();
    expect(screen.getByText('50+')).toBeInTheDocument();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument();
  });

  it('prefers the league\'s custom scoring over the defaults', async () => {
    mockRequests({ leagueRow: league({ scoring_rules: { passing: { touchdowns: 6 } } }) });
    renderPage();

    await screen.findByRole('region', { name: 'Passing' });
    const passing = screen.getByRole('table', { name: 'Passing scoring' });
    expect(within(passing).getByRole('row', { name: /Touchdown/ })).toHaveTextContent('6');
    expect(screen.getByText('Customized')).toBeInTheDocument();
  });

  it('moves and activates tabs with the arrow keys, Home and End, on one tab stop', async () => {
    mockRequests();
    renderPage();

    await screen.findByRole('region', { name: 'Passing' });
    const scoring = screen.getByRole('tab', { name: 'Scoring' });
    expect(scoring).toHaveAttribute('tabindex', '0');
    // The selected tab is marked by the arrow as well as the fill.
    expect(scoring.innerHTML).toContain('<svg');
    expect(screen.getByRole('tab', { name: 'Roster' }).innerHTML).not.toContain('<svg');
    expect(screen.getByRole('tab', { name: 'Roster' })).toHaveAttribute('tabindex', '-1');

    scoring.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Roster' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Roster' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Playoffs & Season' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Scoring' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Playoffs & Season' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Scoring' })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to the roster, waiver and playoff tabs', async () => {
    mockRequests();
    renderPage();
    await screen.findByRole('region', { name: 'Passing' });

    await userEvent.click(screen.getByRole('tab', { name: 'Roster' }));
    expect(screen.getByText('7 roster spots + up to 1 IR')).toBeInTheDocument();
    expect(screen.getByText('FLEX')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Waivers & Trades' }));
    expect(screen.getByText('FAAB (Bidding)')).toBeInTheDocument();
    expect(screen.getByText('Week 11')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Season' }));
    expect(screen.getByText('14 weeks')).toBeInTheDocument();
    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('opens the tab named in the URL so rules can be linked directly', async () => {
    mockRequests();
    renderPage('/league/7/rules?tab=waivers');

    expect(await screen.findByText('FAAB (Bidding)')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Waivers & Trades' })).toHaveAttribute('aria-selected', 'true');
  });

  it('falls back to Scoring for an unknown tab in the URL', async () => {
    mockRequests();
    renderPage('/league/7/rules?tab=bogus');

    expect(await screen.findByRole('region', { name: 'Passing' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Scoring' })).toHaveAttribute('aria-selected', 'true');
  });

  it('names the commissioner and co-commissioners by Team for every member', async () => {
    mockRequests({
      leagueRow: league({
        owner_username: 'alice',
        ownerTeamId: 1,
        ownerTeamName: 'Ridge Runners',
        co_commissioners: [{ teamId: 2, teamName: 'Harbor Hawks' }],
      }),
    });
    renderPage();

    // This page is read by every member, so the officials it names are named
    // by Team; their usernames used to be the label (#113 criterion 4), and
    // since #324 a member's payload carries no account to fall back to.
    expect(await screen.findByText('Ridge Runners · commissioner')).toBeInTheDocument();
    expect(screen.getByText('Harbor Hawks · co-commissioner')).toBeInTheDocument();
    expect(screen.queryByText(/alice/)).not.toBeInTheDocument();
    expect(screen.queryByText(/bob/)).not.toBeInTheDocument();
  });

  it('lists no official for a grant that no longer names a Team', async () => {
    // The grant outlives the team: #112 joins LEFT so revoking it stays
    // possible, and the entry reads back with null Team identity. #324 ruled
    // that an official is named by Team here or not at all, so this one is not
    // named at all; the commissioner who can revoke it sees it in Commissioner
    // tools, which is the only place the revoke lives.
    mockRequests({
      leagueRow: league({
        owner_username: 'alice',
        ownerTeamId: 1,
        ownerTeamName: 'Ridge Runners',
        co_commissioners: [{ user_id: 9, teamId: null, teamName: null }],
      }),
    });
    renderPage();

    expect(await screen.findByText('Ridge Runners · commissioner')).toBeInTheDocument();
    expect(screen.queryByText('Former manager · co-commissioner')).not.toBeInTheDocument();
  });

  it('names a commissioner who has left their own league as a former manager', async () => {
    // A league always has a creator, so dropping the chip when they have no
    // Team would leave a league whose rules nobody appears able to change.
    mockRequests({ leagueRow: league({ ownerTeamId: null, ownerTeamName: null, co_commissioners: [] }) });
    renderPage();

    expect(await screen.findByText('Former manager · commissioner')).toBeInTheDocument();
  });

  it('offers a retry when the league request fails', async () => {
    mockRequests({ leagueError: { response: { data: { error: 'nope' } } } });
    renderPage();

    expect(await screen.findByText('We could not load the league rules.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again to load league rules' })).toBeInTheDocument();
  });

  it('keeps the other tabs usable when scoring defaults fail to load', async () => {
    mockRequests({ defaultsError: { message: 'offline' } });
    renderPage();

    expect(await screen.findByText('We could not load the scoring rules.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Roster' }));
    expect(await screen.findByText('7 roster spots + up to 1 IR')).toBeInTheDocument();
  });
});

// --- Pick'em-only leagues ---

test("a pick'em-only league renders the pick'em rulebook instead of the four fantasy tabs", async () => {
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/scoring/rules') {
      return Promise.resolve({ data: { defaults: SCORING_DEFAULTS, presets: {} } });
    }
    if (url === '/api/pickem/league/7/settings') {
      return Promise.resolve({ data: { enabled: true, mode: 'confidence', isCommissioner: false } });
    }
    if (url.startsWith('/api/league/')) {
      return Promise.resolve({ data: { league: league({ pickem_only: true, name: 'Office Pool' }), teams: [] } });
    }
    return Promise.resolve({ data: {} });
  });
  clearLeagueCache();
  clearPickemSettingsCache();
  renderPage();

  expect(await screen.findByRole('heading', { name: 'League Rules' })).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Scoring' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Roster' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Waivers & Trades' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Playoffs & Season' })).not.toBeInTheDocument();

  // The mode in force comes from the league's pick'em settings.
  expect(await screen.findByText(/Confidence: rank every game/)).toBeInTheDocument();
  expect(screen.getByText(/lock at kickoff/i)).toBeInTheDocument();
  expect(screen.getByText(/tied game credits nobody/i)).toBeInTheDocument();
  expect(screen.getByText(/cumulative/i)).toBeInTheDocument();
  expect(screen.getByText(/most correct picks/i)).toBeInTheDocument();
  // A pick'em league has no scoring rules to fetch defaults for.
  expect(apiClient.get).not.toHaveBeenCalledWith('/api/scoring/rules');
});

test("the rulebook states a mode already cached by the Pick'em page, with no request of its own", async () => {
  apiClient.get.mockImplementation((url) => {
    if (url.startsWith('/api/league/')) {
      return Promise.resolve({ data: { league: league({ pickem_only: true, name: 'Office Pool' }), teams: [] } });
    }
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
  clearLeagueCache();
  clearPickemSettingsCache();
  // What a visit to the Pick'em page, or a save made there, leaves behind.
  setPickemSettings(7, { enabled: true, mode: 'straight', isCommissioner: false });
  renderPage();

  expect(await screen.findByText(/Straight up: 1 point per correct pick/)).toBeInTheDocument();
  expect(apiClient.get).not.toHaveBeenCalledWith('/api/pickem/league/7/settings');
});

// --- Device copy (ADR 0074): the page paints the last visit from the device, then takes the answer ---

describe('LeagueRules device copy', () => {
  const pending = () => new Promise(() => {});
  const deferred = () => {
    let resolve;
    const promise = new Promise((res) => { resolve = res; });
    return { promise, resolve };
  };
  const leagueCopy = (overrides = {}) => ({ league: league(overrides), teams: [], viewerTeamId: null });
  const withTouchdowns = (touchdowns) => ({ ...SCORING_DEFAULTS, passing: { ...SCORING_DEFAULTS.passing, touchdowns } });
  const scoringCalls = () => apiClient.get.mock.calls.filter(([url]) => url === '/api/scoring/rules');

  it('paints the league and scoring rules from the device while every request is pending', () => {
    saveDeviceCopy(['league', '7'], leagueCopy());
    saveDeviceCopy(['scoring-rules'], { defaults: SCORING_DEFAULTS, presets: {} });
    apiClient.get.mockReturnValue(pending());
    renderPage();

    expect(screen.getByRole('heading', { name: 'League Rules' })).toBeInTheDocument();
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    const passing = screen.getByRole('table', { name: 'Passing scoring' });
    expect(within(passing).getByRole('row', { name: /Touchdown/ })).toHaveTextContent('4');
  });

  it('starts the league and scoring reads together on a refresh', () => {
    saveDeviceCopy(['league', '7'], leagueCopy());
    apiClient.get.mockReturnValue(pending());
    renderPage();

    expect(apiClient.get).toHaveBeenCalledWith('/api/league/7');
    expect(apiClient.get).toHaveBeenCalledWith('/api/scoring/rules');
  });

  it('takes a changed scoring value from the answer without a remount, and keeps the copy', async () => {
    saveDeviceCopy(['league', '7'], leagueCopy());
    saveDeviceCopy(['scoring-rules'], { defaults: SCORING_DEFAULTS, presets: {} });
    const reply = deferred();
    apiClient.get.mockImplementation((url) => (url === '/api/scoring/rules' ? reply.promise : pending()));
    renderPage();
    const passing = screen.getByRole('table', { name: 'Passing scoring' });

    await act(async () => reply.resolve({ data: { defaults: withTouchdowns(6), presets: {} } }));

    expect(within(passing).getByRole('row', { name: /Touchdown/ })).toHaveTextContent('6');
    expect(screen.getByRole('table', { name: 'Passing scoring' })).toBe(passing);
    expect(readDeviceCopy(['scoring-rules'])).toMatchObject({ data: { defaults: { passing: { touchdowns: 6 } } } });
  });

  it('shows the scoring error in place of the rows with a copy on screen, keeps the copy, and retry asks again', async () => {
    saveDeviceCopy(['league', '7'], leagueCopy());
    saveDeviceCopy(['scoring-rules'], { defaults: SCORING_DEFAULTS, presets: {} });
    apiClient.get.mockImplementation((url) => (
      url === '/api/scoring/rules'
        ? Promise.reject({ response: { status: 500, data: { error: 'nope' } } })
        : pending()
    ));
    renderPage();
    // The copy is on screen before the request is refused.
    expect(screen.getByRole('table', { name: 'Passing scoring' })).toBeInTheDocument();

    expect(await screen.findByText('We could not load the scoring rules.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Passing scoring' })).not.toBeInTheDocument();
    expect(readDeviceCopy(['scoring-rules'])).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Try again to load scoring rules' }));
    await waitFor(() => expect(scoringCalls()).toHaveLength(2));
  });

  it("a pick'em-only league states the mode from the device while its requests are pending, and never asks for scoring", () => {
    saveDeviceCopy(['league', '7'], leagueCopy({ pickem_only: true, name: 'Office Pool' }));
    saveDeviceCopy(['pickem-settings', '7'], { enabled: true, mode: 'confidence', isCommissioner: false });
    apiClient.get.mockReturnValue(pending());
    renderPage();

    expect(screen.getByText(/Confidence: rank every game/)).toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith('/api/scoring/rules');
  });

  it('a first visit to a fantasy league leaves device copies of the league row and the scoring rules', async () => {
    mockRequests();
    renderPage();

    expect(await screen.findByRole('region', { name: 'Passing' })).toBeInTheDocument();
    expect(readDeviceCopy(['league', '7'])).toMatchObject({ data: { league: { id: 7 } } });
    expect(readDeviceCopy(['scoring-rules'])).toMatchObject({ data: { defaults: SCORING_DEFAULTS } });
  });

  it('usePickemSettings without the persist option saves no device copy', async () => {
    apiClient.get.mockResolvedValue({ data: { enabled: true, mode: 'straight', isCommissioner: false } });
    const { result } = renderHook(() => usePickemSettings(7));
    await waitFor(() => expect(result.current.settings).not.toBeNull());

    expect(readDeviceCopy(['pickem-settings', '7'])).toBeUndefined();
  });

  it('usePickemSettings with persist saves its row to the device', async () => {
    apiClient.get.mockResolvedValue({ data: { enabled: true, mode: 'straight', isCommissioner: false } });
    const { result } = renderHook(() => usePickemSettings(7, { persist: true }));
    await waitFor(() => expect(result.current.settings).not.toBeNull());

    expect(readDeviceCopy(['pickem-settings', '7'])).toMatchObject({ data: { mode: 'straight' } });
  });
});
