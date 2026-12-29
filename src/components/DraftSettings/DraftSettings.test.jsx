import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route } from 'react-router-dom';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { clearLeagueCache } from '../../hooks/useLeague';
import { SnackbarProvider } from '../Snackbar/SnackbarProvider';
import DraftSettings from './DraftSettings';
import NavigationGuard from '../NavigationGuard/NavigationGuard';
import { findToast } from '../../test-utils/toast';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));

const leagueResponse = (overrides = {}) => ({
  data: {
    // The viewer holds Team 1, which is also the league creator's: the
    // route guard asks ownerTeamId === viewerTeamId (#113, contract #112).
    viewerTeamId: 1,
    league: {
      id: 1, name: 'Sunday Ballers', ownerTeamId: 1, draft_status: 'pending', draft_type: 'snake', draft_rotation: 'snake', min_teams: 2,
      roster_limit: 4, roster_slots: [{ key: 'QB', label: 'QB', count: 1, eligiblePositions: ['QB'] }],
      bench_slots: 1, ir_slots: 0, position_caps: {}, pick_time_seconds: 60, autodraft_delay_seconds: 10,
      ...overrides,
    },
    teams: [
      { id: 1, teamId: 1, name: "Alice's Team", teamName: "Alice's Team", owner: 'alice', draft_position: 1, faab_remaining: 100, locked: false, draft_ready: true, roster_count: 0 },
      { id: 2, teamId: 2, name: "Bob's Team", teamName: "Bob's Team", owner: 'bob', draft_position: 2, faab_remaining: 100, locked: false, draft_ready: false, roster_count: 0 },
    ],
  },
});

function mockData(overrides = {}) {
  const response = leagueResponse(overrides);
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/league/1') return Promise.resolve(response);
    if (url === '/api/draft/league/1/keepers') return Promise.resolve({ data: [] });
    if (url === '/api/draft/league/1/keeper-candidates') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
}

function renderSettings({ withLeaveLink = false, routes } = {}) {
  return renderWithProviders(<NavigationGuard>{withLeaveLink && <Link to="/league/1">Leave settings</Link>}<SnackbarProvider><DraftSettings /></SnackbarProvider></NavigationGuard>, {
    path: '/league/:leagueId/draft-settings', route: '/league/1/draft-settings', state: { user: { id: 1, username: 'alice' } }, routes,
  });
}

beforeEach(() => { clearLeagueCache(); });
afterEach(() => { clearLeagueCache(); jest.clearAllMocks(); });

test('associates each tab with its panel via matching ARIA ids', async () => {
  mockData();
  renderSettings();
  await screen.findByText('Sunday Ballers');

  expect(screen.getByRole('tablist')).toHaveAccessibleName('Draft settings sections');

  const typeTabId = screen.getByRole('tab', { name: 'Draft type' }).id;
  const typePanelId = screen.getByRole('tabpanel').id;
  expect(typeTabId).toBeTruthy();
  expect(typePanelId).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Draft type' })).toHaveAttribute('aria-controls', typePanelId);
  expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', typeTabId);

  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  const timerTabId = screen.getByRole('tab', { name: 'Timer' }).id;
  const timerPanelId = screen.getByRole('tabpanel').id;
  expect(screen.getByRole('tab', { name: 'Timer' })).toHaveAttribute('aria-controls', timerPanelId);
  expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', timerTabId);
  expect(timerPanelId).not.toBe(typePanelId);
});

test('shows auction controls only for salary-cap auction drafts', async () => {
  mockData();
  renderSettings();
  expect(await screen.findByText('Sunday Ballers')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Auction' }));
  expect(screen.queryByText(/You have unsaved changes/)).not.toBeInTheDocument();
  expect(screen.getByText(/Select Salary-cap auction/)).toBeInTheDocument();
});

test('keeper endpoint failure does not block non-keeper tabs', async () => {
  const response = leagueResponse();
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/league/1') return Promise.resolve(response);
    if (url === '/api/draft/league/1/keepers') return Promise.resolve({ data: [] });
    if (url === '/api/draft/league/1/keeper-candidates') return Promise.reject(new Error('Keeper candidate service unavailable'));
    return Promise.resolve({ data: [] });
  });
  renderSettings();
  await screen.findByText('Sunday Ballers');

  expect(apiClient.get).not.toHaveBeenCalledWith('/api/draft/league/1/keepers');
  await userEvent.click(screen.getByRole('tab', { name: 'Keepers' }));
  expect(await screen.findByText('We could not load keeper data.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  expect(screen.getByRole('button', { name: 'Save timer' })).toBeInTheDocument();
  expect(screen.queryByText(/We could not load keeper data/)).not.toBeInTheDocument();
});

test('Keepers tab lazy-loads and retries its localized error state', async () => {
  const response = leagueResponse({ keepers_enabled: true, keeper_count: 1, keeper_lock_at: null });
  let keeperAttempts = 0;
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/league/1') return Promise.resolve(response);
    if (url === '/api/draft/league/1/keepers') {
      keeperAttempts += 1;
      return keeperAttempts === 1
        ? Promise.reject(new Error('Keeper service unavailable'))
        : Promise.resolve({ data: [] });
    }
    if (url === '/api/draft/league/1/keeper-candidates') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  renderSettings();
  await screen.findByText('Sunday Ballers');

  expect(keeperAttempts).toBe(0);
  await userEvent.click(screen.getByRole('tab', { name: 'Keepers' }));
  expect(await screen.findByText('We could not load keeper data.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Retry keeper data' }));
  expect(await screen.findByRole('checkbox', { name: 'Enable keepers' })).toBeInTheDocument();
  expect(keeperAttempts).toBe(2);
  expect(screen.queryByText(/We could not load keeper data/)).not.toBeInTheDocument();
});

test('confirms before discarding unsaved edits when switching tabs', async () => {
  mockData();
  renderSettings();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('radio', { name: /Autopick/i }));
  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));

  expect(screen.getByText('You have unsaved changes. Discard them?')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument());
  expect(screen.getByRole('tab', { name: 'Draft type' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('radio', { name: /Autopick/i })).toBeChecked();

  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await waitFor(() => expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument());
  expect(screen.getByRole('tab', { name: 'Timer' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('button', { name: 'Save timer' })).toBeInTheDocument();
});

test('uses the same confirmation before navigating away from draft settings', async () => {
  mockData();
  renderSettings({ withLeaveLink: true });
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('radio', { name: /Offline/i }));
  await userEvent.click(screen.getByRole('link', { name: 'Leave settings' }));

  expect(screen.getByText('You have unsaved changes. Discard them?')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument());
  expect(screen.getByText('Sunday Ballers')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('link', { name: 'Leave settings' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await waitFor(() => expect(screen.queryByText('Sunday Ballers')).not.toBeInTheDocument());
});

test('does not expose auction settings from an unsaved draft type selection', async () => {
  mockData();
  renderSettings();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('radio', { name: /Salary-cap auction/i }));
  await userEvent.click(screen.getByRole('tab', { name: 'Auction' }));
  expect(screen.getByText('You have unsaved changes. Discard them?')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await waitFor(() => expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument());
  expect(screen.getByText(/Select Salary-cap auction under Draft type/)).toBeInTheDocument();
  expect(screen.queryByRole('spinbutton', { name: 'Budget' })).not.toBeInTheDocument();
});

test('guards browser back navigation when the active tab has unsaved changes', async () => {
  const originalState = window.history.state;
  const originalUrl = window.location.href;
  window.history.replaceState({ ...(originalState || {}), idx: 5 }, '', originalUrl);
  const goSpy = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  try {
    mockData();
    renderSettings({ withLeaveLink: true });
    await screen.findByText('Sunday Ballers');
    await userEvent.click(screen.getByRole('radio', { name: /Offline/i }));

    // Deterministically confirm the guard is armed before the one-shot popstate.
    // A SPA navigation attempt opens the dialog only once unsavedChangesRef is
    // committed; "Keep editing" cancels it without touching history or clearing
    // the flag (it's a ref), so the popstate below reliably hits the POP guard
    // instead of racing the unsaved-changes effect.
    await userEvent.click(screen.getByRole('link', { name: 'Leave settings' }));
    await screen.findByText('You have unsaved changes. Discard them?');
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument());

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { idx: 4 } }));
    });

    expect(screen.getByRole('dialog', { name: /You have unsaved changes/ })).toBeInTheDocument();
    expect(goSpy).toHaveBeenCalledWith(1);
  } finally {
    goSpy.mockRestore();
    window.history.replaceState(originalState, '', originalUrl);
  }
});

// Dirties the Offline tab and arms the guard as the back-guard test above does:
// a blocked Leave-link click proves the unsaved flag is committed, then Keep editing cancels it.
async function makeDirtyAndArmGuard() {
  await userEvent.click(screen.getByRole('radio', { name: /Offline/i }));
  await userEvent.click(screen.getByRole('link', { name: 'Leave settings' }));
  await screen.findByText('You have unsaved changes. Discard them?');
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByText('You have unsaved changes. Discard them?')).not.toBeInTheDocument());
}

test('holds browser back from a typed-hash entry, which carries no router index', async () => {
  const originalState = window.history.state;
  const originalUrl = window.location.href;
  window.history.replaceState({ ...(originalState || {}), idx: 5 }, '', originalUrl);
  const goSpy = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  try {
    mockData();
    renderSettings({ withLeaveLink: true });
    await screen.findByText('Sunday Ballers');
    await makeDirtyAndArmGuard();

    // A typed hash is a new URL with a null state: a fragment entry directly after idx 5.
    window.history.replaceState({ idx: 5 }, '', '#/typed');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });

    expect(screen.getByRole('dialog', { name: /You have unsaved changes/ })).toBeInTheDocument();
    expect(goSpy).toHaveBeenCalledWith(-1);
    expect(window.history.state.idx).toBe(6);
  } finally {
    goSpy.mockRestore();
    window.history.replaceState(originalState, '', originalUrl);
  }
});

test('holds browser back to a typed-hash entry once the tab turns dirty', async () => {
  const originalState = window.history.state;
  const originalUrl = window.location.href;
  window.history.replaceState({ ...(originalState || {}), idx: 5 }, '', originalUrl);
  const goSpy = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  try {
    mockData();
    renderSettings({ withLeaveLink: true });
    await screen.findByText('Sunday Ballers');

    window.history.replaceState({ idx: 5 }, '', '#/typed');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });
    // The clean tab stamps and records the fragment entry, so nothing is held.
    expect(window.history.state.idx).toBe(6);
    expect(goSpy).not.toHaveBeenCalled();

    await makeDirtyAndArmGuard();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { idx: 5 } }));
    });

    expect(screen.getByRole('dialog', { name: /You have unsaved changes/ })).toBeInTheDocument();
    expect(goSpy).toHaveBeenCalledWith(1);
  } finally {
    goSpy.mockRestore();
    window.history.replaceState(originalState, '', originalUrl);
  }
});

test('does not hold a same-URL replacement on a dirty tab', async () => {
  const originalState = window.history.state;
  const originalUrl = window.location.href;
  window.history.replaceState({ ...(originalState || {}), idx: 5 }, '', originalUrl);
  const goSpy = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  try {
    mockData();
    renderSettings({ withLeaveLink: true });
    await screen.findByText('Sunday Ballers');
    await makeDirtyAndArmGuard();

    // A navigation to the current URL replaces the entry: same URL, null state, idx kept.
    window.history.replaceState(null, '', window.location.href);
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });

    expect(screen.queryByRole('dialog', { name: /You have unsaved changes/ })).not.toBeInTheDocument();
    expect(goSpy).not.toHaveBeenCalled();
    expect(window.history.state.idx).toBe(5);
  } finally {
    goSpy.mockRestore();
    window.history.replaceState(originalState, '', originalUrl);
  }
});

test('shows saved auction inputs for salary-cap auction drafts', async () => {
  mockData({ draft_type: 'auction' });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Auction' }));
  expect(await screen.findByRole('spinbutton', { name: 'Budget' })).toBeInTheDocument();
  expect(screen.getByText(/stored now for the future salary-cap draft workflow/i)).toBeInTheDocument();
});

test('shows readiness values returned by the league-detail API', async () => {
  mockData();
  renderSettings();
  await screen.findByText('Sunday Ballers');

  await userEvent.click(screen.getByRole('tab', { name: 'Readiness' }));

  expect(screen.getByRole('status')).toHaveTextContent('1 of 2 managers ready');
  expect(screen.getByText("Alice's Team: Ready")).toBeInTheDocument();
  expect(screen.getByText("Bob's Team: Not ready")).toBeInTheDocument();
});

test('saves pending-draft timer and delay through the league settings endpoint', async () => {
  mockData();
  apiClient.put.mockResolvedValue({ data: {} });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save timer' }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', { pickTimeSeconds: 60, autodraftDelaySeconds: 10 }));
});

test('marks an edited field as unsaved and renders no filled action', async () => {
  mockData();
  const { container } = renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Autodraft delay (seconds)'), { target: { value: '20' } });
  expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
  // data-variant is the kit's marker for a filled action; it has no role or name to query by.
  // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
  expect(container.querySelector('[data-variant="fill"]')).toBeNull();
});

test('reloads the league exactly once after a save', async () => {
  const leagueGets = () => apiClient.get.mock.calls.filter(([url]) => url === '/api/league/1').length;
  mockData();
  apiClient.put.mockResolvedValue({ data: {} });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  // The teams half of the payload rides on this one request, so the page never
  // asks the endpoint twice: once on mount, once for the post-save refetch.
  expect(leagueGets()).toBe(1);

  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save timer' }));

  expect(await findToast('Timer saved')).toBeInTheDocument();
  // Save timer re-enables only once saveLeague's refresh has settled, so the
  // count below is the final one, not a snapshot mid-flight.
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save timer' })).toBeEnabled());
  expect(leagueGets()).toBe(2);
});

test('uses the clock endpoint while active and locks draft setup panels', async () => {
  mockData({ draft_status: 'active' });
  apiClient.post.mockResolvedValue({ data: {} });
  renderSettings();
  expect(await screen.findByText(/Draft setup is locked after the draft starts/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save draft type' })).toBeDisabled();
  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save timer' }));
  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/api/draft/league/1/clock', { pickTimeSeconds: 60 }));
});

test('requires confirmation and closes the dialog after starting the draft', async () => {
  mockData();
  apiClient.post.mockResolvedValue({ data: {} });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Schedule' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start Draft Now' }));
  expect(screen.getByText(/starts immediately for all 2 managers/i)).toBeInTheDocument();
  expect(apiClient.post).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Start now' }));
  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/api/league/1/start-draft'));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Start draft now?' })).not.toBeInTheDocument());
});

test('keeps the start confirmation open with the API error when starting fails', async () => {
  mockData();
  apiClient.post.mockRejectedValueOnce({ response: { data: { error: 'Every team must be ready.' } } });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Schedule' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start Draft Now' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start now' }));

  const dialog = screen.getByRole('dialog', { name: 'Start draft now?' });
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Every team must be ready.');
  expect(within(dialog).getByRole('button', { name: 'Start now' })).toBeEnabled();
  expect(apiClient.post).toHaveBeenCalledTimes(1);
});

test('uses a successful schedule PUT as the baseline when the follow-up refetch fails', async () => {
  const response = leagueResponse();
  mockData();
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Schedule' }));

  const localDraftDate = new Date(Date.now() + 10 * 60000);
  const offset = localDraftDate.getTimezoneOffset() * 60000;
  const inputValue = new Date(localDraftDate.getTime() - offset).toISOString().slice(0, 16);
  const savedDraftDate = new Date(inputValue).toISOString();
  apiClient.put.mockResolvedValue({ data: { ...response.data.league, draft_date: savedDraftDate } });
  // Only the refetch asks the endpoint now (the teams ride on the same
  // payload), so one queued rejection covers the whole follow-up.
  apiClient.get.mockRejectedValueOnce(new Error('League refresh unavailable'));

  fireEvent.change(screen.getByLabelText('Draft date'), { target: { value: inputValue } });
  // #116 AC3: the zone selector defaults to the viewer's own zone, but
  // saving a scheduled draft still requires ticking the acknowledgement.
  await userEvent.click(screen.getByRole('checkbox', { name: /confirm this draft date and time/i }));
  await userEvent.click(screen.getByRole('button', { name: 'Save schedule' }));

  expect(await findToast('Draft schedule saved')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Draft date')).toHaveValue(inputValue));
  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  expect(screen.queryByText(/You have unsaved changes/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save timer' })).toBeInTheDocument();
});

test('saving keeper settings preserves and continues guarding unsaved assignment edits', async () => {
  const response = leagueResponse({ keepers_enabled: true, keeper_count: 2, keeper_lock_at: null });
  let keeperLoads = 0;
  apiClient.get.mockImplementation((url) => {
    if (url === '/api/league/1') return Promise.resolve(response);
    if (url === '/api/draft/league/1/keepers') {
      keeperLoads += 1;
      return Promise.resolve({ data: [{ team_id: 1, player_id: 101, name: 'Player One', position: 'QB', draft_round: 1 }] });
    }
    if (url === '/api/draft/league/1/keeper-candidates') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  apiClient.put.mockResolvedValue({ data: response.data.league });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Keepers' }));
  await screen.findByRole('checkbox', { name: 'Enable keepers' });

  await userEvent.click(screen.getByLabelText('Round'));
  await userEvent.click(screen.getByRole('option', { name: '2' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save keeper settings' }));

  expect(screen.getByRole('dialog', { name: 'Save keeper settings?' })).toBeInTheDocument();
  expect(apiClient.put).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Save settings and keep edits' }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', {
    keepersEnabled: true,
    keeperCount: 2,
    // keeperLockAt omitted: untouched lock, tri-state leave-as-is (#67)
  }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save keeper settings?' })).not.toBeInTheDocument());
  expect(keeperLoads).toBe(1);
  expect(screen.getByLabelText('Round')).toHaveTextContent('2');
  // The settings save clears its own dirty flag and leaves the assignment one
  // standing, and the panel leaves its saving state once the follow-up refetch
  // has settled. Waiting for that (the idiom the reload-once test above uses)
  // keeps the dialog below reading off a settled panel.
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save keeper settings' })).toBeEnabled());

  await userEvent.click(screen.getByRole('tab', { name: 'Timer' }));
  expect(screen.getByRole('dialog', { name: /You have unsaved changes/ })).toBeInTheDocument();
});

// #969: Draft settings reads its refusals through readHttpFailure; its private
// `errorMessage` helper (a twelfth hand-rolled spelling) is deleted. The
// envelope below carries the machine CODE in `code` and the sentence in
// `message`. The dialog shows the sentence and never the code.
test('a start refusal carrying a code beside a message shows the message, not the code', async () => {
  mockData();
  apiClient.post.mockRejectedValueOnce({
    response: {
      status: 409,
      data: { code: 'DRAFT_NOT_READY', message: 'Every team must be ready.' },
    },
  });
  renderSettings();
  await screen.findByText('Sunday Ballers');
  await userEvent.click(screen.getByRole('tab', { name: 'Schedule' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start Draft Now' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start now' }));

  const dialog = screen.getByRole('dialog', { name: 'Start draft now?' });
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Every team must be ready.');
  expect(screen.queryByText('DRAFT_NOT_READY')).not.toBeInTheDocument();
});

describe('first paint from the device copy (ADR 0074)', () => {
  // The row the page saved on its last visit: a pending draft, the viewer Team 1 and its commissioner.
  const copyRow = () => leagueResponse().data;
  // A viewer who is neither commissioner nor creator: Team 2 on Team 1's league.
  const outsider = () => ({ data: { ...leagueResponse({ is_commissioner: false }).data, viewerTeamId: 2 } });

  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  }

  // Only the league row is held; every other read answers at once.
  function routeLeague(promise) {
    apiClient.get.mockImplementation((url) => (url === '/api/league/1' ? promise : Promise.resolve({ data: [] })));
  }

  beforeEach(() => {
    startDeviceSession();
    window.localStorage.clear();
    claimDevice({ id: 1 });
  });

  afterEach(() => { releaseDevice(); });

  test('paints the device copy of the league row while the request is out', () => {
    saveDeviceCopy(['league', '1'], copyRow());
    routeLeague(new Promise(() => {}));

    renderSettings();

    expect(screen.getByRole('heading', { name: 'Draft Settings' })).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Draft settings sections' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft type' })).toBeInTheDocument();
  });

  test('every save control waits while the row is a copy, and the locked note stays out', async () => {
    saveDeviceCopy(['league', '1'], copyRow());
    const row = deferred();
    routeLeague(row.promise);

    renderSettings();
    expect(screen.getByRole('button', { name: 'Save draft type' })).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Schedule' }));
    expect(screen.getByRole('button', { name: 'Save schedule' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Start Draft Now' })).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Draft order' }));
    expect(screen.getByRole('button', { name: 'Randomize order' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save order' })).toBeDisabled();
    expect(screen.queryByText(/Draft setup is locked after the draft starts/)).not.toBeInTheDocument();

    await act(async () => { row.resolve(leagueResponse()); });

    await userEvent.click(screen.getByRole('tab', { name: 'Draft type' }));
    expect(screen.getByRole('button', { name: 'Save draft type' })).toBeEnabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Schedule' }));
    expect(screen.getByRole('button', { name: 'Save schedule' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Start Draft Now' })).toBeEnabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Draft order' }));
    expect(screen.getByRole('button', { name: 'Randomize order' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save order' })).toBeEnabled();
  });

  test('a copy that names the viewer as no editor shows a skeleton, not a redirect, until the answer', async () => {
    saveDeviceCopy(['league', '1'], outsider().data);
    const row = deferred();
    routeLeague(row.promise);
    renderSettings({ routes: <Route path="/league/:leagueId" element={<p>Landed on the league page</p>} /> });

    expect(screen.queryByRole('heading', { name: 'Draft Settings' })).not.toBeInTheDocument();
    expect(screen.queryByText('Landed on the league page')).not.toBeInTheDocument();

    await act(async () => { row.resolve(leagueResponse({ is_commissioner: true })); });

    expect(await screen.findByRole('heading', { name: 'Draft Settings' })).toBeInTheDocument();
    expect(screen.queryByText('Landed on the league page')).not.toBeInTheDocument();
  });

  test('a copy that names the viewer as no editor redirects once the answer says so', async () => {
    saveDeviceCopy(['league', '1'], outsider().data);
    const row = deferred();
    routeLeague(row.promise);
    renderSettings({ routes: <Route path="/league/:leagueId" element={<p>Landed on the league page</p>} /> });

    await act(async () => { row.resolve(outsider()); });

    expect(await screen.findByText('Landed on the league page')).toBeInTheDocument();
  });

  test('an answer that differs shows in the panel without a remount, and the device copy holds it', async () => {
    saveDeviceCopy(['league', '1'], copyRow());
    const row = deferred();
    routeLeague(row.promise);
    renderSettings();
    const snake = screen.getByRole('radio', { name: /Snake draft/ });
    expect(snake).toBeChecked();

    await act(async () => { row.resolve(leagueResponse({ draft_type: 'autopick' })); });

    expect(screen.getByRole('radio', { name: /Autopick/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Snake draft/ })).toBe(snake);
    await waitFor(() => expect(readDeviceCopy(['league', '1']).data.league.draft_type).toBe('autopick'));
  });

  test('a 500 while the copy is on screen shows the load error alone, and the copy stays on the device', async () => {
    saveDeviceCopy(['league', '1'], copyRow());
    const row = deferred();
    routeLeague(row.promise);
    renderSettings();
    expect(screen.getByRole('heading', { name: 'Draft Settings' })).toBeInTheDocument();

    await act(async () => { row.reject({ response: { status: 500, data: { error: 'boom' } } }); });

    expect(await screen.findByText('We could not load league settings.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry league settings' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Draft Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(readDeviceCopy(['league', '1'])).toBeDefined();
  });
});
