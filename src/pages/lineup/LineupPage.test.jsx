/* eslint-disable testing-library/no-node-access, testing-library/prefer-presence-queries -- the cursor, fill and live-region facts are DOM structure, which Testing Library has no query for */
import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { mockGetByUrl } from '../../test-utils/mockGetByUrl';
import supabase from '../../api/supabaseClient';
import { deviceCopyOf, invalidate } from '../../lib/resourceCache';
import { claimDevice, releaseDevice, saveDeviceCopy, startDeviceSession } from '../../lib/deviceCopy';
import { PENDING_LINEUP_MUTATIONS_KEY } from '../../lib/pendingLineupMutations';
import LineupPage from './index';

/**
 * Lineup page slice tests (#1237, AC11): "Page test (URL-keyed API mock,
 * faked Supabase channel, test socket factory) covers: both Game cell
 * states, every Edge line kind, Unavailable reasons, the strip numbers, a
 * swap and a refused swap, best ball, the narrow layout." Every branch has
 * its own dedicated unit coverage already (LedgerRow.test.jsx for the Game
 * cell/Edge line/Unavailable rendering, entities/roster's buildLedgerSections.test.js for
 * bench sorting, useSwapPlayers.test.js and useDropPlayer.test.js for the
 * interaction rules, TeamSummaryStrip.test.jsx for the strip numbers); what
 * this suite proves is that the composed page wires them together
 * correctly, so each item here is a representative end-to-end check rather
 * than an exhaustive re-test of a unit already covered elsewhere.
 *
 * This ticket deletes LineupScreen.jsx and TeamLineup.jsx along with their
 * test files (AC10); the enforcement/refusal scenarios those suites covered
 * that still apply to this redesign - locks, best ball's starting-slot
 * refusal, a failed save's rollback - are reasserted here and in the
 * feature-level suites above, not restated file-for-file.
 */
jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

// The faked Supabase channel (AC11): the Matchup entity's `useLiveGameStates`
// reads through this client for the Game cell's placeholder live state.
jest.mock('../../api/supabaseClient', () => ({
  __esModule: true,
  default: { from: jest.fn(), channel: jest.fn(), removeChannel: jest.fn() },
}));

const mockNotify = jest.fn();
jest.mock('../../components/Snackbar/SnackbarProvider', () => ({
  useSnackbar: () => mockNotify,
}));

// The start/sit panel's props, so a test can see the writes the page hands it (the real panel renders as before).
const mockStartSitProps = [];
jest.mock('../../widgets/start-sit-panel', () => {
  const React = jest.requireActual('react');
  const actual = jest.requireActual('../../widgets/start-sit-panel');
  const StartSitSpy = (props) => {
    mockStartSitProps.push(props);
    return React.createElement(actual.default, props);
  };
  return { __esModule: true, ...actual, default: StartSitSpy };
});

// #3182: a spy on the Ledger's props, so a test can see what the page hands it (the real Ledger renders as before).
const mockLedgerProps = [];
jest.mock('../../widgets/lineup-ledger', () => {
  const React = jest.requireActual('react');
  const actual = jest.requireActual('../../widgets/lineup-ledger');
  // The Ledger is a forwardRef component (the page's focus handle), so the spy forwards its ref too.
  const LedgerSpy = React.forwardRef(function LedgerSpy(props, ref) {
    mockLedgerProps.push(props);
    return React.createElement(actual.default, { ...props, ref });
  });
  return { __esModule: true, ...actual, default: LedgerSpy };
});

let liveGameRows = [];
let liveGameHandler = null;
function installSupabase() {
  const inFn = jest.fn().mockImplementation((column, ids) =>
    Promise.resolve({ data: liveGameRows.filter((r) => ids.includes(r.tank01_game_id)), error: null })
  );
  supabase.from.mockReturnValue({ select: jest.fn().mockReturnValue({ in: inFn }) });
  const channelObj = {
    on: jest.fn((_event, _filter, cb) => { liveGameHandler = cb; return channelObj; }),
    subscribe: jest.fn((cb) => { cb?.('SUBSCRIBED'); return channelObj; }),
  };
  supabase.channel.mockReturnValue(channelObj);
}
// Delivers one realtime UPDATE payload to the live_game_states channel (AC1,
// AC6: "a Realtime row update moving a cell from pre to live").
const pushLiveGameRow = (row) => act(() => { liveGameHandler?.({ new: row }); });

// The test socket factory (AC11/#1241 AC6: "a socket score update changing
// points and the strip"): the app's own seam (src/api/socket.js's
// window.__ENDZONE_TEST_SOCKET_FACTORY__), driven directly rather than a
// real socket.io-client connection - the same pattern useMatchup.test.js and
// the Game Center page test use.
function makeFakeSocket() {
  const handlers = {};
  return {
    emit: jest.fn(),
    on: jest.fn((event, cb) => { handlers[event] = cb; }),
    io: { on: jest.fn(), off: jest.fn() },
    disconnect: jest.fn(),
    fire: (event, payload) => act(() => { handlers[event]?.(payload); }),
  };
}
// The page opens more than one socket (the Ledger's score feed and the week's Matchups), so an event
// goes to every one of them, the way a real server sends it to every room member.
let sockets = [];
const socket = { fire: (event, payload) => sockets.forEach((s) => s.fire(event, payload)) };

beforeEach(() => {
  invalidate(undefined, { reload: false });
  installSupabase();
  liveGameHandler = null;
  sockets = [];
  window.__ENDZONE_TEST_SOCKET_FACTORY__ = () => {
    const made = makeFakeSocket();
    sockets.push(made);
    return made;
  };
  window.localStorage.removeItem(PENDING_LINEUP_MUTATIONS_KEY);
  Object.keys(window.localStorage)
    .filter((key) => key.startsWith('endzone_lineup_league'))
    .forEach((key) => window.localStorage.removeItem(key));
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
});

afterEach(() => {
  jest.clearAllMocks();
  liveGameRows = [];
  delete window.__ENDZONE_TEST_SOCKET_FACTORY__;
});

const LEAGUES_URL = '/api/league';
const LEAGUE_URL = '/api/league/1';
const LINEUP_URL = '/api/team/lineup?leagueId=1';
const MATCHUPS_URL = '/api/league/1/matchups?week=4';
const HINDSIGHT_URL = '/api/team/hindsight?leagueId=1&teamId=3&season=2026';
const ADVICE_URL = '/api/team/lineup/advice?leagueId=1&week=4';

const ROSTER_SLOTS = [
  { key: 'QB', count: 1, eligiblePositions: ['QB'] },
  { key: 'RB', count: 1, eligiblePositions: ['RB'] },
  { key: 'WR', count: 1, eligiblePositions: ['WR'] },
];

const entryRow = (over = {}) => ({
  id: 1,
  name: 'Player',
  position: 'QB',
  nfl_team: 'BUF',
  slot: 'QB',
  // #1482: `projected_points` is the wire's own Point estimate (CONTEXT.md,
  // The projection engine) - the Ledger row's headline number, and (formal
  // review round 2) the Decision card's Proj text/range-bar marker and Bench
  // options number/sort, since this ticket. `projection` is a separate
  // field, the distribution's bare mean, that nothing on the Lineup page
  // reads for display any more. Defaulted equal to `projection` here since
  // this fixture isn't testing the two statistics diverging (LedgerRow.test
  // .jsx and PlayerDecisionCard.test.jsx own that case); a caller that
  // overrides `projection` overrides this alongside it.
  projected_points: 10,
  projection: 10,
  floor: 5,
  ceiling: 15,
  injury_status: null,
  opponent: 'KC',
  kickoff: '2026-09-14T17:00:00Z',
  game_key: null,
  onBye: false,
  locked: false,
  ir_attested: false,
  valid_stash: false,
  spent: false,
  unavailable: null,
  edge: null,
  ...over,
});

const lineupBody = (overrides = {}) => ({
  leagueId: 1,
  teamId: 3,
  season: 2026,
  week: 4,
  currentWeek: 4,
  rosterSlots: ROSTER_SLOTS,
  benchSlots: 2,
  irSlots: 1,
  entries: [
    // Locked QB, pre-kickoff Game cell, no live row for its game key.
    // Formal review round 3 finding s4: floor/ceiling bracket the
    // projection explicitly (the fixture's own default floor/ceiling, 5/15,
    // sit below Josh Allen's 24.3 projection - a shape the domain cannot
    // produce, since Floor and Ceiling are the same distribution's 10th and
    // 90th percentile as the mean).
    entryRow({
      id: 1, name: 'Josh Allen', position: 'QB', slot: 'QB', nfl_team: 'BUF',
      opponent: 'KC', game_key: 'g1', locked: true, projected_points: 24.3, projection: 24.3, floor: 18, ceiling: 30,
    }),
    // Unlocked RB, final Game cell (liveGameRows below), Edge line kind "result".
    entryRow({
      id: 2, name: 'Derrick King', position: 'RB', slot: 'RB', nfl_team: 'BAL',
      opponent: 'CIN', game_key: 'g2', locked: false, projected_points: 15, projection: 15,
      edge: { kind: 'result', text: 'Beat projection by 2.1 pts' },
    }),
    // Empty WR starting slot: the swap target.
    // Bench player, Unavailable (out), Edge line kind "injury".
    entryRow({
      id: 10, name: 'Bench Guy', position: 'WR', slot: 'BENCH', nfl_team: 'MIA',
      injury_status: 'O', startVerdict: { outcome: 'unavailable', reason: 'out', numberTrusted: true }, projected_points: null, projection: null,
      edge: { kind: 'injury', text: 'Out' },
    }),
    // IR player, attested stash.
    entryRow({
      id: 20, name: 'Attested Guy', position: 'RB', slot: 'IR', nfl_team: 'DAL',
      injury_status: 'IR', ir_attested: true, valid_stash: true, projected_points: null, projection: null,
    }),
    ...(overrides.extraEntries || []),
  ],
  ...overrides.body,
});

const leaguesListResponse = (over = {}) => ({
  data: [{ id: 1, name: 'Sunday Ballers', pickem_only: false, best_ball: false, ...over }],
});

const leagueResponse = (over = {}) => ({
  data: {
    viewerTeamId: 3,
    league: { id: 1, name: 'Sunday Ballers', current_week: 4, best_ball: false, ...over },
    teams: [
      { teamId: 3, id: 3, teamName: 'My Team', avatar_url: null, avatar_static_url: null },
      { teamId: 7, id: 7, teamName: 'Rival', avatar_url: null, avatar_static_url: null },
    ],
  },
});

const matchupRow = (over = {}) => ({
  id: 55,
  week: 4,
  season: 2026,
  final: false,
  status: null,
  home_team_id: 3,
  away_team_id: 7,
  home_score: '0.0',
  away_score: '0.0',
  home_expected_final: '95.0',
  away_expected_final: '88.0',
  home_players_remaining: 5,
  away_players_remaining: 4,
  ...over,
});

// #1238: the advice fixture default carries no suggestion (the summary
// strip's advice tile and the panel both read that as "Lineup set"); tests
// below override it with a populated suggestion.
const adviceBody = (over = {}) => ({
  season: 2026,
  week: 4,
  projectedTotal: 90,
  optimalTotal: 90,
  suggestions: [],
  movePlan: [],
  ...over,
});

const adviceSuggestion = (over = {}) => ({
  slot: 'RB',
  gain: 6.5,
  verdict: 'start',
  current: {
    playerId: 2, name: 'Derrick King', projection: 8, opponent: 'CIN', opponentPointsAllowed: 12.1,
    distribution: { p10: 3, p90: 13 },
  },
  suggested: {
    playerId: 10, name: 'Bench Guy', projection: 14.5, opponent: 'NYJ', opponentPointsAllowed: 21.4,
    distribution: { p10: 9, p90: 20 },
  },
  ...over,
});

// Reads back one element's own generated CSS declarations under a given
// media condition (`''` for a plain, non-responsive property; a responsive
// `sx` value compiles its OWN `xs` entry under `@media (min-width:0px)`,
// never into the unconditional rule, verified directly) - jsdom's
// `getComputedStyle` does not cascade emotion's CSSOM-inserted, media-
// conditioned rules (verified: it answers the browser default for every
// responsive `sx` value regardless of breakpoint), so a responsive `display`
// toggle can only be proven by reading the generated rule itself, not by
// asking jsdom what it thinks is visible. Byte-for-byte MatchupPreview.test.jsx's
// copy, which is why this stays a small local copy rather than a new shared
// util.
const rulesUnder = (el, media = '') => {
  const cls = Array.from(el.classList).find((c) => c.startsWith('css-'));
  const norm = (value) => String(value).replace(/\s+/g, '');
  let found = '';
  const walk = (rules, condition) => {
    Array.from(rules).forEach((rule) => {
      if (rule.media) {
        walk(rule.cssRules || [], rule.media.mediaText || '');
        return;
      }
      if (rule.selectorText === `.${cls}` && norm(condition) === norm(media)) {
        found += `${rule.style.cssText};`;
      }
    });
  };
  Array.from(document.styleSheets).forEach((sheet) => walk(sheet.cssRules, ''));
  return found;
};

// GETs that tests here read without naming. The old local copy rejected each one
// as unexpected, so each is named here as a rejection: the same behaviour, now declared.
const UNNAMED_GETS = {
  '/api/league/1/matchups?week=3': { reject: new Error('matchups not read by this test') },
  '/api/league/1/matchups?week=2': { reject: new Error('matchups not read by this test') },
  '/api/team/lineup/advice?leagueId=1&week=4&reload=1': { reject: new Error('advice not read by this test') },
  '/api/team/lineup/advice?leagueId=1&week=4&reload=2': { reject: new Error('advice not read by this test') },
  '/api/team/lineup/advice?leagueId=1&week=2': { reject: new Error('advice not read by this test') },
  '/api/players/1/card?leagueId=1&week=4': { reject: new Error('card not read by this test') },
  '/api/players/2/card?leagueId=1&week=4': { reject: new Error('card not read by this test') },
  '/api/players/10/card?leagueId=1&week=4': { reject: new Error('card not read by this test') },
  '/api/players/40/card?leagueId=1&week=4': { reject: new Error('card not read by this test') },
  '/api/waivers?leagueId=1': { reject: new Error('waivers not read by this test') },
  '/api/team/lineup?leagueId=2': { reject: new Error('lineup for league 2 not read by this test') },
  '/api/league/2': { reject: new Error('league 2 not read by this test') },
};
const mockNamed = (map) => mockGetByUrl({ ...UNNAMED_GETS, ...map });

function baseUrls(overrides = {}) {
  return {
    [LEAGUES_URL]: leaguesListResponse(),
    [LEAGUE_URL]: leagueResponse(),
    [LINEUP_URL]: { data: lineupBody() },
    [MATCHUPS_URL]: { data: [matchupRow()] },
    [HINDSIGHT_URL]: { data: { totalPointsLeftOnBench: 12.5 } },
    [ADVICE_URL]: { data: adviceBody() },
    ...overrides,
  };
}

const renderPage = (overrides = {}) => {
  mockNamed(baseUrls(overrides));
  return renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
};

test('renders Starters, Bench and IR from the lineup entity, with the team header', async () => {
  renderPage();
  expect(await screen.findByRole('heading', { level: 1, name: 'My Team' })).toBeInTheDocument();
  expect(screen.getByTestId('ledger-starters')).toBeInTheDocument();
  expect(within(screen.getByTestId('ledger-starters')).getByText('Josh Allen')).toBeInTheDocument();
  expect(screen.getByTestId('ledger-bench')).toBeInTheDocument();
  expect(within(screen.getByTestId('ledger-bench')).getByText('Bench Guy')).toBeInTheDocument();
  expect(screen.getByTestId('ledger-ir')).toBeInTheDocument();
  expect(within(screen.getByTestId('ledger-ir')).getByText('Attested Guy')).toBeInTheDocument();
});

// #3185: the Lineup's read is one resource now; a first load must issue the same GETs it did before.
test('a first load issues the same GET URLs as before the Roster resource (#3185)', async () => {
  renderPage();
  await screen.findByText('Josh Allen');
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  const urls = apiClient.get.mock.calls.map(([url]) => url);
  expect(urls).toEqual([
    '/api/league',
    '/api/league/1',
    '/api/team/lineup?leagueId=1',
    '/api/league/1/matchups?week=4',
    '/api/league/1/matchups?week=3',
    '/api/team/lineup/advice?leagueId=1&week=4',
  ]);
});

test('both Game cell states render: pre-kickoff and final (from the faked Supabase channel)', async () => {
  liveGameRows = [
    { tank01_game_id: 'g2', game_status: 'final', home_team: 'BAL', away_team: 'CIN', current_score_home: 27, current_score_away: 20 },
  ];
  renderPage();
  await screen.findByText('Josh Allen');

  await waitFor(() =>
    expect(screen.getAllByTestId('ledger-game-cell').map((c) => c.getAttribute('data-game-state'))).toContain('final')
  );
  const states = screen.getAllByTestId('ledger-game-cell').map((c) => c.getAttribute('data-game-state'));
  expect(states).toContain('pre');
});

// #1241 AC1/AC2/AC3/AC6 (ADR 0037 ticket 9): the Realtime live wiring - a
// row moving from pre to live with Situation, a null Situation, a red zone
// flag, a socket score update moving points and the strip, and the
// transition to final.

// `liveGameHandler` is only set once useLiveGameStates' own initial fetch
// resolves and it opens the channel; waiting for it before pushing avoids a
// race against that fetch (the "Josh Allen" text depends only on the
// separate lineup fetch resolving, not this one).
const waitForLiveGameChannel = () => waitFor(() => expect(liveGameHandler).not.toBeNull());
// The chip's DOM node itself is replaced (not just re-attributed) between
// "pre" and "live" - the live state wraps the chip and the Situation line in
// one extra Box - so every assertion after a push re-queries fresh rather
// than holding a reference captured before it.
const firstGameCell = () => screen.getAllByTestId('ledger-game-cell')[0];

test('a Realtime row update moves a cell from pre to live with the Situation line', async () => {
  // Seeded as a non-final row so useLiveGameStates' own channel subscribes
  // to it (open = every non-final row from the initial read); the Game
  // cell itself still reads "pre" until the push below.
  liveGameRows = [{ tank01_game_id: 'g1', game_status: 'scheduled' }];
  renderPage();
  await screen.findByText('Josh Allen');
  expect(firstGameCell()).toHaveAttribute('data-game-state', 'pre');
  await waitForLiveGameChannel();

  pushLiveGameRow({
    tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
    current_score_home: 3, current_score_away: 7, quarter: 'Q1', time_remaining: '9:00',
    possession: 'BUF', down_distance: '1st & 10',
  });

  await waitFor(() => expect(firstGameCell()).toHaveAttribute('data-game-state', 'live'));
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('BUF ball');
  expect(situation).toHaveTextContent('1st & 10');
});

test('a null Situation renders no Situation line and no "null" text anywhere on the page', async () => {
  liveGameRows = [{ tank01_game_id: 'g1', game_status: 'scheduled' }];
  const { container } = renderPage();
  await screen.findByText('Josh Allen');
  await waitForLiveGameChannel();

  pushLiveGameRow({
    tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
    current_score_home: 0, current_score_away: 0, quarter: null, time_remaining: null,
  });

  await waitFor(() => expect(firstGameCell()).toHaveAttribute('data-game-state', 'live'));
  expect(screen.queryByTestId('ledger-situation-line')).toBeNull();
  expect(container.textContent).not.toMatch(/null/);
});

// #1292: a Realtime row update carrying `last_play` shows it on the
// Situation line; a null `last_play` omits it.
test('a Realtime row update carrying last_play shows it on the Situation line', async () => {
  liveGameRows = [{ tank01_game_id: 'g1', game_status: 'scheduled' }];
  renderPage();
  await screen.findByText('Josh Allen');
  await waitForLiveGameChannel();

  pushLiveGameRow({
    tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
    current_score_home: 3, current_score_away: 7, quarter: 'Q1', time_remaining: '9:00',
    possession: 'BUF', down_distance: '1st & 10', last_play: 'Allen pass complete to Diggs for 12 yards',
  });

  await waitFor(() => expect(firstGameCell()).toHaveAttribute('data-game-state', 'live'));
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('Allen pass complete to Diggs for 12 yards');
});

test('a Realtime row update with a null last_play omits it from the Situation line', async () => {
  liveGameRows = [{ tank01_game_id: 'g1', game_status: 'scheduled' }];
  const { container } = renderPage();
  await screen.findByText('Josh Allen');
  await waitForLiveGameChannel();

  pushLiveGameRow({
    tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
    current_score_home: 3, current_score_away: 7, quarter: 'Q1', time_remaining: '9:00',
    possession: 'BUF', down_distance: '1st & 10', last_play: null,
  });

  await waitFor(() => expect(firstGameCell()).toHaveAttribute('data-game-state', 'live'));
  const situation = screen.getByTestId('ledger-situation-line');
  expect(situation).toHaveTextContent('BUF ball');
  expect(situation).toHaveTextContent('1st & 10');
  expect(container.textContent).not.toMatch(/null/);
});

test('a red zone flag shows the marker on the live row', async () => {
  liveGameRows = [{ tank01_game_id: 'g1', game_status: 'scheduled' }];
  renderPage();
  await screen.findByText('Josh Allen');
  await waitForLiveGameChannel();

  pushLiveGameRow({
    tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
    current_score_home: 3, current_score_away: 7, quarter: 'Q1', time_remaining: '2:14',
    possession: 'BUF', down_distance: '2nd & Goal', is_red_zone: true,
  });

  expect(await screen.findByTestId('ledger-red-zone-marker')).toBeInTheDocument();
});

test('a socket score update changes the points cell and the summary strip (the existing scores socket)', async () => {
  // Derrick King's own game (g2) live, so the points cell's live colour
  // assertion below is meaningful (AC2's live colour is driven by the Game
  // cell's own state, not the scores socket alone).
  liveGameRows = [
    { tank01_game_id: 'g2', game_status: 'in_progress', home_team: 'BAL', away_team: 'CIN', current_score_home: 20, current_score_away: 10 },
  ];
  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ status: 'live', home_score: '20', away_score: '10', home_expected_final: '95.0' })] },
  });
  const kingRow = await screen.findByTestId('slot-row-RB-0');
  await waitFor(() => expect(within(kingRow).getByTestId('ledger-game-cell')).toHaveAttribute('data-game-state', 'live'));
  expect(await screen.findByTestId('strip-score')).toHaveTextContent('20.0 / 95.0');

  socket.fire('scores:updated', {
    week: 4,
    scored: [{ matchupId: 55, homeScore: 26.5, awayScore: 10 }],
    plays: [{ playerId: 2, pointsDelta: 6.5, isTouchdown: true }],
  });

  await waitFor(() => expect(within(kingRow).getByTestId('ledger-points')).toHaveTextContent('6.5'));
  await waitFor(() => expect(screen.getByTestId('strip-score')).toHaveTextContent('26.5 / 95.0'));
});

// #1546: extends the transition-to-final test with the silent refetch the
// ticket adds - the stale "pace" sentence under the new "result" icon is
// exactly the bug (#1546's defect 1). A second, different `LINEUP_URL`
// response proves the refetch actually happened (not just the instant Edge
// kind flip, which #1241 already covered) and that it landed silently: no
// skeleton renders between the push and the new sentence appearing.
test('the transition to final: a stale "pace" Edge line flips instantly to "result", and a silent refetch replaces its stale sentence', async () => {
  liveGameRows = [{ tank01_game_id: 'g3', game_status: 'in_progress' }];
  const paceEntries = {
    extraEntries: [
      entryRow({
        id: 60, name: 'Pace Guy', position: 'RB', slot: 'BENCH', nfl_team: 'MIA',
        game_key: 'g3', edge: { kind: 'pace', text: '62% of projection so far' },
      }),
    ],
  };
  const resultEntries = {
    extraEntries: [
      entryRow({
        id: 60, name: 'Pace Guy', position: 'RB', slot: 'BENCH', nfl_team: 'MIA',
        game_key: 'g3', edge: { kind: 'result', text: 'Final: won by 7' },
      }),
    ],
  };
  const lineupResponses = [{ data: lineupBody(paceEntries) }, { data: lineupBody(resultEntries) }];
  const otherUrls = baseUrls();
  delete otherUrls[LINEUP_URL];
  apiClient.get.mockImplementation((url) => {
    if (url === LINEUP_URL) {
      return Promise.resolve(lineupResponses.length > 1 ? lineupResponses.shift() : lineupResponses[0]);
    }
    return Object.prototype.hasOwnProperty.call(otherUrls, url)
      ? Promise.resolve(otherUrls[url])
      : Promise.reject(new Error(`unexpected GET ${url}`));
  });
  renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });

  const row = await screen.findByTestId('slot-row-BENCH-60');
  expect(within(row).getByTestId('ledger-edge-line')).toHaveAttribute('data-edge-kind', 'pace');
  await waitForLiveGameChannel();
  const lineupCallsBefore = apiClient.get.mock.calls.filter((c) => c[0] === LINEUP_URL).length;

  pushLiveGameRow({
    tank01_game_id: 'g3', game_status: 'final', home_team: 'MIA', away_team: 'NYJ',
    current_score_home: 24, current_score_away: 17,
  });

  // The kind flips instantly (#1241 AC3, unchanged by this ticket).
  await waitFor(() => expect(within(row).getByTestId('ledger-edge-line')).toHaveAttribute('data-edge-kind', 'result'));
  // The silent refetch's second response replaces the stale sentence -
  // and no skeleton ever rendered in between (the whole point of `silent`).
  await waitFor(() => expect(within(row).getByText('Final: won by 7')).toBeInTheDocument());
  await waitFor(() =>
    expect(apiClient.get.mock.calls.filter((c) => c[0] === LINEUP_URL)).toHaveLength(lineupCallsBefore + 1)
  );
  expect(screen.queryByTestId('lineup-skeleton')).not.toBeInTheDocument();
});

// #1546: a Realtime row update that leaves the Game cell's own kind
// unchanged (`pre`/`live`/`final`) must not trigger the finished-game
// refetch - only a game whose kind actually transitions does.
test('a Realtime row update that keeps the same Game cell kind triggers no extra lineup fetch', async () => {
  liveGameRows = [{ tank01_game_id: 'g1', game_status: 'in_progress' }];
  renderPage();
  await screen.findByText('Josh Allen');
  await waitFor(() => expect(firstGameCell()).toHaveAttribute('data-game-state', 'live'));
  await waitForLiveGameChannel();
  const lineupCallsBefore = apiClient.get.mock.calls.filter((c) => c[0] === LINEUP_URL).length;

  pushLiveGameRow({
    tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'KC', away_team: 'BUF',
    current_score_home: 10, current_score_away: 7, quarter: 'Q2', time_remaining: '5:00',
  });

  await waitFor(() => expect(firstGameCell()).toHaveTextContent('Q2 5:00'));
  expect(apiClient.get.mock.calls.filter((c) => c[0] === LINEUP_URL)).toHaveLength(lineupCallsBefore);
});

test('every Edge line kind from the fixture renders with its own kind attribute', async () => {
  renderPage();
  await screen.findByText('Josh Allen');
  const lines = screen.getAllByTestId('ledger-edge-line');
  const kinds = lines.map((l) => l.getAttribute('data-edge-kind'));
  expect(kinds).toEqual(expect.arrayContaining(['result', 'injury']));
});

test('Unavailable reasons show in the projection cell and a dash for points', async () => {
  renderPage();
  // `slot-row-BENCH-10` names the row's OUTER wrapper (the element
  // tests/e2e/auth-offline.spec.ts asserts contains the row's text), which
  // wraps both the invisible swap-select button and the visible content -
  // the cells are read from within it directly.
  const benchRow = await screen.findByTestId('slot-row-BENCH-10');
  expect(within(benchRow).getByTestId('ledger-projection')).toHaveTextContent('out');
  expect(within(benchRow).getByTestId('ledger-points')).toHaveTextContent('-');
});

test('the summary strip shows the score/projected figures and win probability from the matchup entity', async () => {
  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ status: 'live', home_score: '20', away_score: '10' })] },
  });
  expect(await screen.findByTestId('strip-score')).toHaveTextContent('95.0');
  expect(screen.getByTestId('strip-opponent-score')).toHaveTextContent('88.0');
  expect(screen.getByTestId('strip-win-probability')).toHaveTextContent('Win probability');
});

test('a swap: selecting the eligible bench player then the empty WR slot saves a one-move PUT', async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage();

  // `-select` is the row's own invisible swap-select button (a sibling of
  // the player's name link, not an ancestor of it); jsdom's click has no
  // geometric hit-testing, unlike a real browser, so the unit test targets
  // it directly rather than the outer wrapper a real click would resolve to.
  await user.click(await screen.findByTestId('slot-row-BENCH-10-select'));
  await user.click(screen.getByTestId('slot-row-WR-0-select'));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/team/lineup', {
      leagueId: 1,
      week: 4,
      moves: [{ playerId: 10, slot: 'WR' }],
    })
  );
});

// #1881: a save that lands (the lineup-write feature) clears the week's cached
// Matchups list, so the page re-reads it (the list carries the Expected final
// the lean line and the strip show).
test("a swap whose PUT resolves re-reads the week's matchups list (#1881)", async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage();
  const matchupsReads = () =>
    apiClient.get.mock.calls.filter(
      ([url]) => typeof url === 'string' && url.startsWith('/api/league/') && url.includes('/matchups?week=')
    ).length;

  await user.click(await screen.findByTestId('slot-row-BENCH-10-select'));
  const before = matchupsReads();
  expect(before).toBeGreaterThan(0);
  await user.click(screen.getByTestId('slot-row-WR-0-select'));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  await waitFor(() => expect(matchupsReads()).toBeGreaterThan(before));
});

test('a refused swap: clicking a locked starter warns and saves nothing', async () => {
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByTestId('slot-row-QB-0-select'));
  expect(mockNotify).toHaveBeenCalledWith("Locked players can't be moved", { severity: 'warning' });
  expect(apiClient.put).not.toHaveBeenCalled();
});

test('best ball refuses a click on a starting slot (no selection, no save)', async () => {
  const user = userEvent.setup();
  renderPage({ [LEAGUE_URL]: leagueResponse({ best_ball: true }), [LEAGUES_URL]: leaguesListResponse({ best_ball: true }) });
  await screen.findByText('Derrick King');
  await user.click(screen.getByTestId('slot-row-RB-0-select'));
  expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
  expect(apiClient.put).not.toHaveBeenCalled();
});

test('#1965: below sm there is one bottom bar, Starters | Bench | Outlook, with 44px targets and no top view control', async () => {
  renderPage();
  await screen.findByText('Josh Allen');
  expect(screen.queryByTestId('lineup-mobile-view')).not.toBeInTheDocument();
  const tabs = screen.getByTestId('lineup-mobile-tabs');
  expect(tabs).toHaveAttribute('role', 'group');
  expect(tabs).toHaveAttribute('aria-label', 'Lineup section');
  const buttons = within(tabs).getAllByRole('button');
  expect(buttons.map((b) => b.textContent)).toEqual(['Starters 2/3', 'Bench 2', 'Outlook']);
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Starters, 2 of 3 filled', 'Bench, 2 players', 'Outlook']);
  expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  buttons.forEach((b) => expect(rulesUnder(b)).toMatch(/min-height: 44px/));
  // The bar is page-owned and hidden from `sm`.
  expect(rulesUnder(tabs, '(min-width:0px)')).toContain('display: flex');
  expect(rulesUnder(tabs, '(min-width:600px)')).toContain('display: none');
});

// The phone bar drives which Ledger section shows (the Ledger is controlled,
// #1965): Starters by default, Bench on its press.
test('#1965: pressing Bench shows the Bench card below sm and hides Starters', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');
  const startersSection = screen.getByTestId('ledger-starters-section');
  const benchSection = screen.getByTestId('ledger-bench-section');
  expect(rulesUnder(startersSection)).toContain('display: block');
  expect(rulesUnder(benchSection, '(min-width:0px)')).toContain('display: none');

  const [startersTab, benchTab] = within(screen.getByTestId('lineup-mobile-tabs')).getAllByRole('button');
  await user.click(benchTab);

  expect(benchTab).toHaveAttribute('aria-pressed', 'true');
  expect(startersTab).toHaveAttribute('aria-pressed', 'false');
  expect(rulesUnder(benchSection)).toContain('display: block');
  expect(rulesUnder(startersSection, '(min-width:0px)')).toContain('display: none');
});

// #1425: selecting a starter switches the mobile tab to Bench when Bench
// holds an eligible target, and the move strip's copy names both routes to
// a target (a highlighted player on the current tab, or the other tab).
// `matchMedia` is forced to `true` here (the default `beforeEach` mock
// answers `false` to everything, pinning `useMediaQuery` to "not mobile" -
// deliberately, so the unrelated tests above never exercise this flip).
test('#1425: selecting a starter with an eligible bench target auto-switches the mobile tab to Bench', async () => {
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: true,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');
  const tabs = screen.getByTestId('lineup-mobile-tabs');
  const [startersTab, benchTab] = within(tabs).getAllByRole('button');
  expect(startersTab).toHaveAttribute('aria-pressed', 'true');

  // Derrick King (RB, unlocked): the one empty BENCH row (benchSlots: 2,
  // only Bench Guy occupies one) is an eligible target for him.
  await user.click(screen.getByTestId('slot-row-RB-0-select'));

  expect(benchTab).toHaveAttribute('aria-pressed', 'true');
  expect(startersTab).toHaveAttribute('aria-pressed', 'false');
  // Accessibility risk review finding (#1425): the activated row is now in a
  // hidden section, so the page (which owns the bar since #1965) moves focus
  // to the button the auto-switch landed on.
  expect(benchTab).toHaveFocus();
  expect(screen.getByTestId('lineup-move-strip')).toHaveTextContent(
    'Moving Derrick King. Pick a highlighted player.'
  );
});

// #1425 focus rule, page side (#1965): only an auto-switch moves focus to a bar
// button. A manager who picked Bench by hand and then selects a row that
// causes no flip keeps focus on that row.
test('#1965: selecting a row that causes no flip leaves focus on the row, not a bar button', async () => {
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: true,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');
  const [startersTab, benchTab] = within(screen.getByTestId('lineup-mobile-tabs')).getAllByRole('button');
  await user.click(benchTab);
  expect(benchTab).toHaveFocus();

  // Attested Guy (IR): the only legal targets are on the Bench view already.
  const row = screen.getByTestId('slot-row-IR-0-select');
  await user.click(row);

  expect(screen.getByTestId('lineup-move-strip')).toHaveTextContent('Moving Attested Guy.');
  expect(benchTab).toHaveAttribute('aria-pressed', 'true');
  expect(startersTab).toHaveAttribute('aria-pressed', 'false');
  expect(row).toHaveFocus();
});

// #2897: a completed swap can unmount the row pressed last (a Bench row is keyed by its player, and the swap moves
// that player), or land the moved player in the section the phone view hides. Focus must not fall to <body>.
describe('#2897: focus after a completed swap', () => {
  const benchRbLineup = () => ({
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [entryRow({ id: 40, name: 'Bench RB Fast', slot: 'BENCH', position: 'RB', nfl_team: 'MIA', projected_points: 9, projection: 9 })],
      }),
    },
  });
  const forcePhone = () => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: true,
      media: query,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
  };

  test('desktop: a Bench player swapped into a Starter keeps focus on the Starter row that now holds him', async () => {
    const user = userEvent.setup();
    apiClient.put.mockResolvedValue({ data: {} });
    renderPage(benchRbLineup());
    await user.click(await screen.findByTestId('slot-row-RB-0-select'));
    await user.click(screen.getByTestId('slot-row-BENCH-40-select'));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
    expect(screen.getByTestId('slot-row-RB-0-select')).toHaveFocus();
  });

  // #2967: a move from the Bench view that changes a starting Slot returns the phone to Starters in the same update.
  test('phone: a swap that moves the Bench RB into the Starters section shows Starters and focuses the Starter row', async () => {
    forcePhone();
    const user = userEvent.setup();
    apiClient.put.mockReturnValue(new Promise(() => {}));
    renderPage(benchRbLineup());
    const [startersTab, benchTab] = within(await screen.findByTestId('lineup-mobile-tabs')).getAllByRole('button');
    await user.click(await screen.findByTestId('slot-row-RB-0-select'));
    expect(benchTab).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByTestId('slot-row-BENCH-40-select'));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
    expect(startersTab).toHaveAttribute('aria-pressed', 'true');
    expect(benchTab).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('slot-row-RB-0-select')).toHaveFocus();
  });

  // The rollback unmounts the Bench row the swap gave focus to, so focus goes back with the player.
  test('phone: a Starter moved into an empty Bench seat from the Bench view shows Starters and focuses the Starters bar button', async () => {
    forcePhone();
    const user = userEvent.setup();
    apiClient.put.mockResolvedValue({ data: {} });
    renderPage();
    const [startersTab] = within(await screen.findByTestId('lineup-mobile-tabs')).getAllByRole('button');
    await user.click(await screen.findByTestId('slot-row-RB-0-select'));
    await user.click(screen.getByTestId('slot-row-BENCH-empty-1-select'));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
    expect(startersTab).toHaveAttribute('aria-pressed', 'true');
    expect(startersTab).toHaveFocus();
  });

  // #2967: a move plan that changes a starting Slot, made from the phone's Bench view, shows Starters in the same update
  // as its optimistic patch, and the Starter row it changed is scrolled into view with nearest alignment. The stay cases
  // here leave Bench pressed and scroll nothing.
  describe('#2967: a move from the Bench view on a phone returns to Starters', () => {
    let scrollSpy;
    beforeEach(() => {
      scrollSpy = jest.fn();
      Element.prototype.scrollIntoView = scrollSpy;
    });
    afterEach(() => { delete Element.prototype.scrollIntoView; });
    const tabsOf = async () => within(await screen.findByTestId('lineup-mobile-tabs')).getAllByRole('button');
    // The week picker scrolls its checked segment on mount and when the lineup lands; clear that before a case reads the spy.
    const loaded = async () => {
      await screen.findByTestId('slot-row-RB-0-select');
      scrollSpy.mockClear();
    };

    test('a swap pair scrolls the Starter row that now holds the Bench player into view, once, with nearest alignment', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage(benchRbLineup());
      await loaded();
      await user.click(screen.getByTestId('slot-row-RB-0-select'));
      await user.click(screen.getByTestId('slot-row-BENCH-40-select'));

      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollSpy.mock.instances[0]).toBe(screen.getByTestId('slot-row-RB-0'));
    });

    test('a rejected save after the swap pair leaves Starters pressed once the rollback has rendered', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockRejectedValue({ response: { status: 409, data: { error: 'locked' } } });
      renderPage(benchRbLineup());
      const [startersTab, benchTab] = await tabsOf();
      await user.click(await screen.findByTestId('slot-row-RB-0-select'));
      await user.click(screen.getByTestId('slot-row-BENCH-40-select'));

      await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' }));
      expect(startersTab).toHaveAttribute('aria-pressed', 'true');
      expect(benchTab).toHaveAttribute('aria-pressed', 'false');
    });

    test('a Start pressed on the Decision card opened from a Bench row shows Starters', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage(benchRbLineup());
      const [startersTab, benchTab] = await tabsOf();
      await user.click(benchTab);
      await user.click(await screen.findByRole('button', { name: 'Bench RB Fast' }));
      await user.click(await screen.findByTestId('decision-card-start-action'));

      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
      expect(startersTab).toHaveAttribute('aria-pressed', 'true');
    });

    test('a quick pick on the empty Bench seat that chooses a Starter shows Starters', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage();
      const [startersTab, benchTab] = await tabsOf();
      await user.click(benchTab);
      (await screen.findByTestId('slot-row-BENCH-empty-1-select')).focus();
      await user.keyboard('{Enter}');
      await screen.findByRole('menu');
      await user.keyboard('{Enter}');

      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
      expect(startersTab).toHaveAttribute('aria-pressed', 'true');
    });

    test('Undo on the saved toast after a swap has returned the view to Starters leaves Bench pressed', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage(benchRbLineup());
      const [startersTab, benchTab] = await tabsOf();
      await user.click(await screen.findByTestId('slot-row-RB-0-select'));
      await user.click(screen.getByTestId('slot-row-BENCH-40-select'));
      await waitFor(() => expect(startersTab).toHaveAttribute('aria-pressed', 'true'));
      await user.click(benchTab);
      await waitFor(() => expect(mockNotify.mock.calls.some(([msg]) => msg === 'Lineup saved')).toBe(true));
      const { onAction } = mockNotify.mock.calls.find(([msg]) => msg === 'Lineup saved')[1];

      await act(async () => { await onAction(); });

      expect(benchTab).toHaveAttribute('aria-pressed', 'true');
    });

    test('an IR player moved to a Bench seat leaves Bench pressed and scrolls nothing', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage();
      await loaded();
      const [, benchTab] = await tabsOf();
      await user.click(benchTab);
      await user.click(await screen.findByTestId('slot-row-IR-0-select'));
      await user.click(screen.getByTestId('slot-row-BENCH-empty-1-select'));

      await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/api/team/lineup', expect.objectContaining({ moves: [{ playerId: 20, slot: 'BENCH' }] })));
      expect(benchTab).toHaveAttribute('aria-pressed', 'true');
      expect(scrollSpy).not.toHaveBeenCalled();
    });

    test('Cancel on the move strip after the Bench flip leaves Bench pressed and saves nothing', async () => {
      forcePhone();
      const user = userEvent.setup();
      renderPage();
      await loaded();
      const [, benchTab] = await tabsOf();
      await user.click(await screen.findByTestId('slot-row-RB-0-select'));
      expect(benchTab).toHaveAttribute('aria-pressed', 'true');

      await user.click(within(screen.getByTestId('lineup-move-strip')).getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
      expect(benchTab).toHaveAttribute('aria-pressed', 'true');
      expect(apiClient.put).not.toHaveBeenCalled();
      expect(scrollSpy).not.toHaveBeenCalled();
    });

    test('Escape after the Bench flip leaves Bench pressed and clears the selection', async () => {
      forcePhone();
      const user = userEvent.setup();
      renderPage();
      await loaded();
      const [, benchTab] = await tabsOf();
      await user.click(await screen.findByTestId('slot-row-RB-0-select'));
      expect(benchTab).toHaveAttribute('aria-pressed', 'true');

      await user.keyboard('{Escape}');

      expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
      expect(benchTab).toHaveAttribute('aria-pressed', 'true');
      expect(scrollSpy).not.toHaveBeenCalled();
    });

    // A later empty Bench seat keeps its key (and its button) when a player lands on the bench, so the page must not
    // wait on that button: the phone bar is hidden under it after the flip.
    const threeEmptyBench = () => ({ [LINEUP_URL]: { data: lineupBody({ body: { benchSlots: 3 } }) } });

    test('a quick pick on a later empty Bench seat focuses the Starters bar button', async () => {
      forcePhone();
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage(threeEmptyBench());
      await loaded();
      const [startersTab, benchTab] = await tabsOf();
      await user.click(benchTab);
      (await screen.findByTestId('slot-row-BENCH-empty-2-select')).focus();
      await user.keyboard('{Enter}');
      await screen.findByRole('menu');
      await user.keyboard('{Enter}');

      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
      expect(startersTab).toHaveFocus();
    });
  });

  // #2906: a quick pick, the Bench what-if Swap and the Decision card's Start submit without a row click, and each
  // unmounts what held focus. The quick pick and the card keep focus in their own overlay until it closes.
  describe('#2906: a quick pick, a Bench what-if Swap or a Decision card Start', () => {
    const whatIfRoute = '/team?leagueId=1&swapOut=2&swapIn=40';
    const renderAt = (route, overrides = {}) => {
      mockNamed(baseUrls(overrides));
      return renderWithProviders(<LineupPage />, { route, path: '/team' });
    };
    const pressSwapOffer = async (user) => {
      const offer = await screen.findByTestId('lineup-swap-offer');
      within(offer).getByRole('button', { name: 'Swap' }).focus();
      await user.keyboard('{Enter}');
    };

    test('a quick pick into the empty Bench row focuses the Bench row that now holds the chosen player', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage();
      (await screen.findByTestId('slot-row-BENCH-empty-1-select')).focus();
      await user.keyboard('{Enter}');
      await screen.findByRole('menu');
      await user.keyboard('{Enter}');

      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
      expect(screen.getByTestId('slot-row-BENCH-2-select')).toHaveFocus();
    });

    test('the Bench what-if Swap focuses the starter row that now holds the Bench player', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderAt(whatIfRoute, benchRbLineup());
      await pressSwapOffer(user);

      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
      expect(screen.getByTestId('slot-row-RB-0-select')).toHaveFocus();
    });

    test('closing the Decision card after a Start from a Bench row focuses the row that now holds the player', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage(benchRbLineup());
      await user.click(await screen.findByRole('button', { name: 'Bench RB Fast' }));
      await screen.findByTestId('decision-card');
      (await screen.findByTestId('decision-card-start-action')).focus();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());
      expect(screen.getByTestId('slot-row-RB-0-select')).toHaveFocus();
    });

    // #2946: the opener is kept only when it is a real element, and a pointer close passes preventScroll to the
    // hand-off. Focus calls are read off the real focus (the spy keeps its implementation).
    let focusSpy = null;
    afterEach(() => { focusSpy?.mockRestore(); focusSpy = null; });
    const focusCallsOn = (el) => focusSpy.mock.calls.filter((_, i) => focusSpy.mock.instances[i] === el);
    const startFromCard = async (user) => {
      (await screen.findByTestId('decision-card-start-action')).focus();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
    };

    test('a Decision card opened without focusing its name returns focus to the row holding the player after a Start', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      renderPage(benchRbLineup());
      await screen.findByTestId('slot-row-RB-0-select');
      act(() => { document.activeElement?.blur(); });
      expect(document.body).toHaveFocus();
      fireEvent.click(await screen.findByRole('button', { name: 'Bench RB Fast' }));
      await screen.findByTestId('decision-card');
      await startFromCard(user);

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());
      expect(screen.getByTestId('slot-row-RB-0-select')).toHaveFocus();
    });

    test('a pointer close after a Decision card Start hands focus to the holder row with preventScroll', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      focusSpy = jest.spyOn(HTMLElement.prototype, 'focus');
      renderPage(benchRbLineup());
      await user.click(await screen.findByRole('button', { name: 'Bench RB Fast' }));
      await screen.findByTestId('decision-card');
      await startFromCard(user);

      await user.click(screen.getByTestId('decision-card-close'));
      await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());
      expect(focusCallsOn(screen.getByTestId('slot-row-RB-0-select'))).toEqual([[{ preventScroll: true }]]);
    });

    test('a Decision card opened from the Start/sit Compare button returns focus to Compare after a Start and an Escape', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      const suggestion = adviceSuggestion({
        suggested: { playerId: 40, name: 'Bench RB Fast', projection: 14.5, opponent: 'NYJ', opponentPointsAllowed: 21.4, distribution: { p10: 9, p90: 20 } },
      });
      renderPage({
        ...benchRbLineup(),
        [ADVICE_URL]: { data: adviceBody({ suggestions: [suggestion] }) },
        [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [suggestion] }) },
      });
      await user.click(await screen.findByTestId('suggestion-compare'));
      await screen.findByTestId('decision-card');
      await startFromCard(user);

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());
      expect(screen.getByTestId('suggestion-compare')).toHaveFocus();
    });

    // #2950: a pointer close or pick hands focus over without scrolling, and a refused save's rollback keeps that choice.
    test('a pointer pick from the quick pick hands focus to the Bench row with preventScroll', async () => {
      const user = userEvent.setup();
      apiClient.put.mockResolvedValue({ data: {} });
      focusSpy = jest.spyOn(HTMLElement.prototype, 'focus');
      renderPage();
      await user.click(await screen.findByTestId('slot-row-BENCH-empty-1-select'));
      await user.click((await screen.findAllByRole('menuitem'))[0]);

      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
      expect(focusCallsOn(screen.getByTestId('slot-row-BENCH-2-select'))).toEqual([[{ preventScroll: true }]]);
    });

  });
});

// #1958 (L8), #1965: the swap strip rides the page's sticky footer, stacked
// above the phone bar, so selecting a row lower on the page neither pushes the
// list down under the finger nor leaves the strip off screen or overlapping
// the bar.
test('#1958: selecting a row shows the move strip in the sticky footer, above the bar and after the Ledger rows', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');

  await user.click(screen.getByTestId('slot-row-RB-0-select'));

  const strip = screen.getByTestId('lineup-move-strip');
  expect(strip).toHaveTextContent('Moving Derrick King. Pick a highlighted player.');
  const footer = screen.getByTestId('lineup-sticky-footer');
  expect(within(footer).getByTestId('lineup-move-strip')).toBe(strip);
  expect(strip.compareDocumentPosition(within(footer).getByTestId('lineup-mobile-tabs')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const lastLedgerCard = screen.getByTestId('ledger-bench');
  expect(lastLedgerCard.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(strip).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
});

// #1963: Escape cancels a pending move; the strip's Cancel button advertises it.
test('#1963: Escape cancels a pending move', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');
  await user.click(screen.getByTestId('slot-row-RB-0-select'));
  expect(screen.getByTestId('slot-row-RB-0-select')).toHaveAttribute('aria-pressed', 'true');

  await user.keyboard('{Escape}');

  expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
  expect(screen.getByTestId('slot-row-RB-0-select')).toHaveAttribute('aria-pressed', 'false');
  expect(apiClient.put).not.toHaveBeenCalled();
});

test('#1963: Escape with no selection changes nothing', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');

  await user.keyboard('{Escape}');

  expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
  expect(screen.getByTestId('slot-row-RB-0-select')).toHaveAttribute('aria-pressed', 'false');
});

test('#1963: the move strip Cancel button carries aria-keyshortcuts="Escape"', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');
  await user.click(screen.getByTestId('slot-row-RB-0-select'));
  expect(
    within(screen.getByTestId('lineup-move-strip')).getByRole('button', { name: 'Cancel' })
  ).toHaveAttribute('aria-keyshortcuts', 'Escape');
});

test('#1965: without a selection the sticky footer holds only the bar and is hidden from sm', async () => {
  renderPage();
  await screen.findByText('Josh Allen');
  const footer = screen.getByTestId('lineup-sticky-footer');
  expect(within(footer).queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
  expect(within(footer).getByTestId('lineup-mobile-tabs')).toBeInTheDocument();
  expect(rulesUnder(footer, '(min-width:600px)')).toContain('display: none');
});

test('#1965: pressing Outlook while a move is pending cancels the selection and shows the outlook column', async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText('Josh Allen');
  await user.click(screen.getByTestId('slot-row-RB-0-select'));
  expect(screen.getByTestId('lineup-move-strip')).toBeInTheDocument();

  await user.click(within(screen.getByTestId('lineup-mobile-tabs')).getByRole('button', { name: 'Outlook' }));

  expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
  expect(rulesUnder(screen.getByTestId('lineup-outlook-column'), '(min-width:0px)')).toContain('display: grid');
});

// #1958 (L9): below `sm` the header gives up height so the first starter sits
// higher; from `sm` up it is unchanged.
describe('#1958: team header size', () => {
  const setNarrow = (narrow) => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: narrow,
      media: query,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
  };

  const avatarBox = () => screen.getByTestId('lineup-team-avatar').firstChild;

  test('below sm the avatar is 40px and the title is the 24px pixel h1', async () => {
    setNarrow(true);
    renderPage();
    const heading = await screen.findByRole('heading', { level: 1, name: 'My Team' });
    expect(avatarBox()).toHaveStyle({ width: '40px', height: '40px' });
    expect(rulesUnder(heading, '(min-width:0px)')).toMatch(/font-size: 24px/);
  });

  test('from sm up the avatar is 48px and the title is the 32px pixel h1', async () => {
    setNarrow(false);
    renderPage();
    const heading = await screen.findByRole('heading', { level: 1, name: 'My Team' });
    expect(avatarBox()).toHaveStyle({ width: '48px', height: '48px' });
    expect(rulesUnder(heading, '(min-width:900px)')).toMatch(/font-size: 32px/);
  });
});

// #1425 AC4: a selection with no legal target anywhere in the lineup - no
// other occupied row and no empty slot of any kind - refuses instead of
// leaving a live selection with nothing to highlight.
test('#1425: a selection with no eligible target anywhere refuses with a Snackbar and selects nothing', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: {
      data: lineupBody({
        body: {
          rosterSlots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }],
          benchSlots: 0,
          irSlots: 0,
          entries: [entryRow({ id: 1, name: 'Solo QB', position: 'QB', slot: 'QB' })],
        },
      }),
    },
  });

  await user.click(await screen.findByTestId('slot-row-QB-0-select'));

  expect(mockNotify).toHaveBeenCalledWith('No eligible players for Solo QB', { severity: 'warning' });
  expect(screen.queryByTestId('lineup-move-strip')).not.toBeInTheDocument();
  expect(apiClient.put).not.toHaveBeenCalled();
});

test('no "optimal", "optimize" or "range" copy, and no em-dashes, anywhere on the page', async () => {
  const { container } = renderPage();
  await screen.findByText('Josh Allen');
  const text = container.textContent;
  expect(text).not.toMatch(/optimal|optimize/i);
  expect(text).not.toMatch(/\brange\b/i);
  expect(text).not.toMatch(/—/);
});

// A dedicated best-ball render: the assertion above defaults to
// best_ball: false, so it never mounts the best-ball notice and would pass
// even if that copy used the banned word (formal review finding
// ac11-optimal-copy-and-blind-guard).
test('no "optimal" copy in the best-ball notice either', async () => {
  const { container } = renderPage({
    [LEAGUE_URL]: leagueResponse({ best_ball: true }),
    [LEAGUES_URL]: leaguesListResponse({ best_ball: true }),
  });
  expect(await screen.findByTestId('best-ball-notice')).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/optimal|optimize/i);
});

// AC5 (formal review finding ac5-hindsight-line-missing): the bench points
// left on the table line reads the existing hindsight endpoint.
// Spec #2347 ruling 4 / AC5: the Bench card's "Bench points this season" line is gone (the Forecast's "Left on the
// bench this season" is the same quantity and says it once), and the page no longer reads the hindsight endpoint
// for it.
test('the Bench card has no "Bench points this season" line and the page makes no hindsight read', async () => {
  renderPage();
  await screen.findByText('Josh Allen');
  expect(screen.queryByText(/Bench points this season/)).toBeNull();
  expect(screen.queryByTestId('bench-points-left')).toBeNull();
  expect(apiClient.get.mock.calls.some(([url]) => /\/api\/team\/hindsight/.test(url))).toBe(false);
});

// Formal review finding legacy-controls-dropped-without-a-criterion:
// restored controls. #1240 AC1/AC8: the player name now opens the Decision
// card (replacing the earlier Quick View wiring on Lineup only).
const decisionContextUrl = (playerId) => `/api/players/${playerId}/card?leagueId=1&week=4`;

test('the player name opens the Decision card with the row\'s own fields, and every section fills in once its context resolves', async () => {
  const user = userEvent.setup();
  renderPage({
    [decisionContextUrl(1)]: {
      data: {
        line: { spread: -3, total: 47, impliedTeamTotal: 22, observedAt: '2026-09-14T00:00:00Z' },
        weather: { indoor: false, temperatureF: 45, windSpeedMph: 10, windGustMph: 18, precipitationProbability: 20, shortForecast: 'Cloudy' },
        decision: {
          usage: {
            weeks: [{ season: 2026, week: 3, targets: 8, carries: 0, airYards: 90, targetShare: 0.23, fantasyPoints: 12.4 }],
            seasonAverage: { targets: 6.5, carries: 0.5, airYards: 65, targetShare: 0.21, fantasyPoints: 10.2 },
          },
        },
      },
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Josh Allen' }));

  const card = await screen.findByTestId('decision-card');
  expect(within(card).getByRole('heading', { name: 'Josh Allen' })).toBeInTheDocument();
  // The row's own fields (AC1: paints immediately, before the extras load).
  // Formal review round 2 finding r6: this is the one page-level case that
  // must carry a genuinely populated Point estimate (Josh Allen's fixture
  // projectedPoints is 24.3), not just prove the range bar mounted - a
  // null-estimate subject would pass this assertion even with the number
  // broken. (#1482, formal-002-f1: the range-bar marker reads projectedPoints,
  // not projection; this fixture keeps both equal, so the value is unchanged.)
  expect(within(card).getByTestId('decision-card-range-bar')).toHaveAttribute(
    'aria-label',
    'Josh Allen, Floor 18.0, Projection 24.3, Ceiling 30.0'
  );

  expect(await within(card).findByTestId('decision-card-line')).toHaveTextContent('Line: -3 / 47');
  expect(within(card).getByTestId('decision-card-implied-total')).toHaveTextContent('22.0');
  expect(within(card).getByTestId('decision-card-weather')).toHaveTextContent('45°F');
  expect(within(card).getByTestId('decision-card-usage-table')).toHaveTextContent('Wk 3');
});

// Formal review finding f6 (round 1) / r6 (round 2): the injury tile is its
// own case, on its own subject (Bench Guy, id 10, already carries an
// injury designation and the matching injury Edge line in the shared
// fixture) - kept separate from the populated-projection case above so
// neither subject has to serve both jobs at once.
test('the injury tile renders at page level', async () => {
  const user = userEvent.setup();
  renderPage({ [decisionContextUrl(10)]: { data: { line: null, weather: null, usage: null } } });
  await user.click(await screen.findByRole('button', { name: 'Bench Guy' }));
  const card = await screen.findByTestId('decision-card');
  expect(within(card).getByTestId('decision-card-injury')).toHaveTextContent('Out');
});

// ADR 0056, spec #2042: the Decision card opened from the Lineup page shows "No
// practice this week" from its own card payload's Start verdict, for the player
// whose payload says no_practice and for no one else.
test('the Decision card shows "No practice this week" for the player whose card payload reads no_practice', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [entryRow({
          id: 30, name: 'Practice Guy', position: 'WR', slot: 'BENCH', nfl_team: 'NYG',
          injury_status: 'Q', projected_points: 9, projection: 9,
        })],
      }),
    },
    [decisionContextUrl(30)]: {
      data: { line: null, weather: null, usage: null, startVerdict: { outcome: 'not_recommended', reason: 'no_practice', numberTrusted: true } },
    },
    [decisionContextUrl(1)]: { data: { line: null, weather: null, usage: null } },
  });
  await user.click(await screen.findByRole('button', { name: 'Practice Guy' }));
  const card = await screen.findByTestId('decision-card');
  expect(await within(card).findByTestId('decision-card-no-practice')).toHaveTextContent('No practice this week');
  await user.click(within(card).getByTestId('decision-card-close'));
  await user.click(await screen.findByRole('button', { name: 'Josh Allen' }));
  const other = await screen.findByTestId('decision-card');
  expect(within(other).queryByTestId('decision-card-no-practice')).not.toBeInTheDocument();
});

// Formal review finding f6: the opponent/kickoff line and the Factor line,
// the two remaining "every section with data" cases AC8 asks for that the
// page test did not yet cover.
test('the opponent/kickoff line and the largest Factor\'s explanation render at page level', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [
          entryRow({
            id: 50, name: 'Factor Guy', position: 'WR', slot: 'BENCH', nfl_team: 'MIA',
            opponent: 'NYJ', kickoff: '2026-09-14T13:00:00Z', edge: { kind: 'factor', text: 'Matchup +3.5' },
            factorExplanation: 'Matchup +3.5',
          }),
        ],
      }),
    },
    [decisionContextUrl(50)]: { data: { line: null, weather: null, usage: null } },
  });
  await user.click(await screen.findByRole('button', { name: 'Factor Guy' }));
  const card = await screen.findByTestId('decision-card');
  expect(within(card).getByTestId('decision-card-opponent')).toHaveTextContent('vs NYJ');
  expect(await within(card).findByTestId('decision-card-factor')).toHaveTextContent('Matchup +3.5');
});

test('with no Line, weather or usage from the card, those tiles are hidden - AC3\'s null-source rule', async () => {
  const user = userEvent.setup();
  renderPage(); // no decisionContextUrl mock: the card GET rejects, leaving line/weather/usage null
  await user.click(await screen.findByRole('button', { name: 'Josh Allen' }));

  const card = await screen.findByTestId('decision-card');
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(decisionContextUrl(1)));
  expect(within(card).queryByTestId('decision-card-line')).not.toBeInTheDocument();
  expect(within(card).queryByTestId('decision-card-weather')).not.toBeInTheDocument();
  expect(within(card).queryByTestId('decision-card-usage')).not.toBeInTheDocument();
  // Josh Allen's own fixture edge is null, so no factor tile either.
  expect(within(card).queryByTestId('decision-card-factor')).not.toBeInTheDocument();
});

test('a swap from bench options moves the opened starter and the chosen bench player, and a locked option is disabled', async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage({
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [
          entryRow({ id: 40, name: 'Bench RB Fast', slot: 'BENCH', position: 'RB', nfl_team: 'MIA', projected_points: 9, projection: 9 }),
          entryRow({ id: 41, name: 'Bench RB Locked', slot: 'BENCH', position: 'RB', nfl_team: 'NYJ', projected_points: 20, projection: 20, locked: true }),
        ],
      }),
    },
  });
  // Derrick King (id 2) starts at RB; both new bench RBs are eligible for his slot.
  await user.click(await screen.findByRole('button', { name: 'Derrick King' }));
  const card = await screen.findByTestId('decision-card');
  const benchOptions = await within(card).findByTestId('decision-card-bench-options');

  expect(within(benchOptions).getByTestId('decision-card-bench-option-lock')).toHaveTextContent('Locked');
  expect(within(benchOptions).getByTestId('decision-card-bench-swap-41')).toBeDisabled();

  await user.click(within(benchOptions).getByTestId('decision-card-bench-swap-40'));
  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/team/lineup', {
      leagueId: 1,
      week: 4,
      moves: [
        { playerId: 40, slot: 'RB' },
        { playerId: 2, slot: 'BENCH' },
      ],
    })
  );
});

test('the sheet at a narrow width carries the drag handle and the sheet variant', async () => {
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: true,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole('button', { name: 'Josh Allen' }));
  const card = await screen.findByTestId('decision-card');
  expect(card).toHaveAttribute('data-variant', 'sheet');
  expect(screen.getByTestId('decision-card-drag-handle')).toBeInTheDocument();
});

test('closing the Decision card returns focus to the row that opened it', async () => {
  const user = userEvent.setup();
  renderPage();
  const nameButton = await screen.findByRole('button', { name: 'Josh Allen' });
  await user.click(nameButton);
  await screen.findByTestId('decision-card');
  await user.click(screen.getByTestId('decision-card-close'));
  await waitFor(() => expect(nameButton).toHaveFocus());
});

test('an empty roster (no draft in progress) shows the Browse Players empty state', async () => {
  renderPage({ [LINEUP_URL]: { data: lineupBody({ body: { entries: [] } }) } });
  expect(await screen.findByTestId('lineup-empty-roster')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Browse Players' })).toHaveAttribute('href', '/player');
  expect(screen.queryByTestId('ledger-starters')).not.toBeInTheDocument();
});

// #1238 AC1/AC2/AC5/AC7: the Start/sit panel, apply-advice and the phone
// Outlook tab.

test('the Start/sit panel renders a suggestion with both players\' Floor/Ceiling intervals', async () => {
  renderPage({ [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) } });
  const panel = await screen.findByTestId('start-sit-panel');
  await within(panel).findByText('Derrick King');
  expect(within(panel).getByText('Bench Guy')).toBeInTheDocument();
  expect(within(panel).getAllByTestId('suggestion-range-bar')).toHaveLength(2);
  // Formal review finding f3: the length-2 assertion above would still pass
  // with both bars empty. Pin the actual Floor/projection/Ceiling figures
  // (the advice fixture's own distribution.p10/p90) in each bar's own
  // accessible name, from `adviceSuggestion()` above.
  expect(within(panel).getByRole('img', { name: 'Derrick King, Floor 3.0, Projection 8.0, Ceiling 13.0' })).toBeInTheDocument();
  expect(within(panel).getByRole('img', { name: 'Bench Guy, Floor 9.0, Projection 14.5, Ceiling 20.0' })).toBeInTheDocument();
});

test('a too-close-to-call suggestion shows that chip, never a lean', async () => {
  renderPage({ [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion({ verdict: 'tossup' })] }) } });
  const chip = await screen.findByTestId('suggestion-verdict');
  expect(chip).toHaveTextContent('Too close to call');
});

test('Call your shot posts the pair, then the re-read advice shows the standing line (#1856)', async () => {
  const user = userEvent.setup();
  apiClient.post.mockResolvedValue({ data: { calledShot: {} } });
  renderPage({
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion({ probabilityBetter: 0.92 })] }) },
    [`${ADVICE_URL}&reload=1`]: {
      data: adviceBody({
        suggestions: [],
        calledShot: {
          status: 'pending', outcome: null, canWithdraw: true, probability: 0.92,
          starter: { playerId: 2, name: 'Derrick King', projection: 8, points: null },
          benched: { playerId: 10, name: 'Bench Guy', projection: 14.5, points: null },
        },
      }),
    },
  });

  await user.click(await screen.findByTestId('suggestion-call-shot'));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/team/lineup/called-shot', {
      leagueId: 1, week: 4, starterId: 2, benchedId: 10,
    })
  );
  const line = await screen.findByTestId('called-shot-line');
  expect(line).toHaveTextContent('Derrick King over Bench Guy');
  expect(screen.queryByTestId('suggestion-card')).not.toBeInTheDocument();
});

test('Withdraw deletes the open shot and the re-read advice drops the line (#1856)', async () => {
  const user = userEvent.setup();
  apiClient.delete.mockResolvedValue({ data: { withdrawn: true } });
  const calledShot = {
    status: 'pending', outcome: null, canWithdraw: true, probability: 0.92,
    starter: { playerId: 2, name: 'Derrick King', projection: 8, points: null },
    benched: { playerId: 10, name: 'Bench Guy', projection: 14.5, points: null },
  };
  renderPage({
    [ADVICE_URL]: { data: adviceBody({ suggestions: [], calledShot }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], calledShot: null }) },
  });

  await user.click(await screen.findByTestId('called-shot-withdraw'));

  await waitFor(() =>
    expect(apiClient.delete).toHaveBeenCalledWith('/api/team/lineup/called-shot?leagueId=1&week=4')
  );
  await waitFor(() => expect(screen.queryByTestId('called-shot-line')).not.toBeInTheDocument());
});

test('applying the advice sends exactly the moves it names, as one write', async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage({
    [ADVICE_URL]: {
      data: adviceBody({
        suggestions: [adviceSuggestion()],
        movePlan: [
          { playerId: 2, fromSlot: 'RB', toSlot: 'BENCH' },
          { playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' },
        ],
      }),
    },
  });

  await user.click(await screen.findByTestId('start-sit-apply'));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/team/lineup', {
      leagueId: 1,
      week: 4,
      moves: [
        { playerId: 2, slot: 'BENCH' },
        { playerId: 10, slot: 'RB' },
      ],
    })
  );
});

// #2262: a lineup write that lands re-reads the advice, the same way a called
// shot does (#1856): the card shows advice for the lineup as it now stands.
test('applying the advice re-reads the advice once the write lands (#2262)', async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage({
    [ADVICE_URL]: {
      data: adviceBody({ suggestions: [adviceSuggestion()], movePlan: [{ playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' }] }),
    },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });

  await user.click(await screen.findByTestId('start-sit-apply'));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${ADVICE_URL}&reload=1`));
  await waitFor(() => expect(screen.queryByTestId('suggestion-card')).not.toBeInTheDocument());
});

test('a swap whose PUT resolves re-reads the advice (#2262)', async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage({
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });

  await user.click(await screen.findByTestId('slot-row-BENCH-10-select'));
  await user.click(screen.getByTestId('slot-row-WR-0-select'));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${ADVICE_URL}&reload=1`));
});

test('a refused apply re-reads nothing (#2262)', async () => {
  const user = userEvent.setup();
  apiClient.put.mockRejectedValue({ response: { status: 409, data: { error: 'locked' } } });
  renderPage({
    [ADVICE_URL]: {
      data: adviceBody({ suggestions: [adviceSuggestion()], movePlan: [{ playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' }] }),
    },
  });

  await user.click(await screen.findByTestId('start-sit-apply'));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' }));
  expect(apiClient.get).not.toHaveBeenCalledWith(`${ADVICE_URL}&reload=1`);
});

// #2267: a landed drop, and its Undo, re-read the advice the same way a landed
// lineup write does (#2262): the card must not keep naming a dropped player.
test('a confirmed drop re-reads the advice once the DELETE resolves (#2267)', async () => {
  const user = userEvent.setup();
  apiClient.delete.mockResolvedValue({ data: {} });
  renderPage({
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });

  await user.click(await screen.findByRole('button', { name: 'Drop Bench Guy' }));
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(apiClient.delete).toHaveBeenCalledWith('/api/team/roster/10?leagueId=1'));
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${ADVICE_URL}&reload=1`));
});

test("the drop toast's Undo re-reads the advice again once its POST resolves (#2267)", async () => {
  const user = userEvent.setup();
  apiClient.delete.mockResolvedValue({ data: {} });
  apiClient.post.mockResolvedValue({ data: {} });
  renderPage({
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
    [`${ADVICE_URL}&reload=2`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });

  await user.click(await screen.findByRole('button', { name: 'Drop Bench Guy' }));
  await user.click(await screen.findByRole('button', { name: 'Drop' }));
  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith('Dropped Bench Guy', expect.objectContaining({ actionLabel: 'Undo' })));

  const { onAction } = mockNotify.mock.calls.find(([msg]) => msg === 'Dropped Bench Guy')[1];
  await act(async () => { await onAction(); });

  expect(apiClient.post).toHaveBeenCalledWith('/api/team/roster/10/undo-drop', { leagueId: 1 });
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${ADVICE_URL}&reload=2`));
});

test('a refused drop re-reads nothing (#2267)', async () => {
  const user = userEvent.setup();
  apiClient.delete.mockRejectedValue({ response: { status: 409, data: { error: 'locked' } } });
  renderPage();

  await user.click(await screen.findByRole('button', { name: 'Drop Bench Guy' }));
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' }));
  expect(apiClient.get).not.toHaveBeenCalledWith(`${ADVICE_URL}&reload=1`);
});

// #3326: a landed drop, and a 404 re-read that removes the row, hand focus to the first row of the section it was drawn in.
const BENCH_TWO = entryRow({ id: 11, name: 'Bench Two', position: 'RB', slot: 'BENCH', nfl_team: 'NYJ' });

// The DELETE, then the lineup re-read it triggers: once the DELETE has been sent, the lineup read answers `without`.
function dropRereadsWithout(deleteAnswer, without) {
  let sent = false;
  const answer = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url) => (url === LINEUP_URL && sent ? Promise.resolve({ data: without }) : answer(url)));
  apiClient.delete.mockImplementation(() => { sent = true; return deleteAnswer(); });
}

test('a landed drop hands focus to the first row of the Bench view, IR included (#3326 cases A, C)', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ extraEntries: [BENCH_TWO] }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Drop Bench Two' }));
  dropRereadsWithout(() => Promise.resolve({ data: {} }), lineupBody());
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('slot-row-IR-0-select')));
  expect(screen.getByTestId('ledger-bench-section')).toContainElement(document.activeElement);
});

test('a 404 re-read that removes the dropped row hands focus on the same way (#3326 case B)', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ extraEntries: [BENCH_TWO] }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Drop Bench Two' }));
  dropRereadsWithout(() => Promise.reject({ response: { status: 404 } }), lineupBody());
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('slot-row-IR-0-select')));
});

test('dropping the only Bench player of a lineup with no Bench or IR slots hands focus to the first Starters row (#3326 case D)', async () => {
  const user = userEvent.setup();
  const solo = entryRow({ id: 1, name: 'Solo QB', position: 'QB', slot: 'QB' });
  const roster = { rosterSlots: [{ key: 'QB', count: 1, eligiblePositions: ['QB'] }], benchSlots: 0, irSlots: 0 };
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ body: { ...roster, entries: [solo, entryRow({ id: 10, name: 'Bench Guy', position: 'WR', slot: 'BENCH', nfl_team: 'MIA' })] } }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Drop Bench Guy' }));
  dropRereadsWithout(() => Promise.resolve({ data: {} }), lineupBody({ body: { ...roster, entries: [solo] } }));
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('slot-row-QB-0-select')));
});

test('a refused drop returns focus to its Drop button and moves nothing (#3326 case E)', async () => {
  const user = userEvent.setup();
  apiClient.delete.mockRejectedValue({ response: { status: 409, data: { error: 'locked' } } });
  renderPage({ [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) } });
  const drop = await screen.findByRole('button', { name: 'Drop Bench Guy' });
  await user.click(drop);
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' }));
  expect(document.activeElement).toBe(drop);
});

test('a dropped row whose first section row cannot take focus hands it to the next row that can (#3326)', async () => {
  const user = userEvent.setup();
  // The first IR row is spent, so its select is disabled and cannot take focus.
  const spentIr = lineupBody().entries.map((e) => (e.id === 20 ? { ...e, spent: true } : e));
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ body: { entries: [...spentIr, BENCH_TWO] } }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Drop Bench Two' }));
  dropRereadsWithout(() => Promise.resolve({ data: {} }), lineupBody({ body: { entries: spentIr } }));
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(screen.getByTestId('ledger-bench-section')).toContainElement(document.activeElement));
  expect(document.activeElement).toBeEnabled();
  expect(document.activeElement).not.toBe(screen.getByTestId('slot-row-IR-0-select'));
});

test('an Undo whose re-read lists a Player again moves no focus, even past a stale ask from a cancelled drop (#3326)', async () => {
  const user = userEvent.setup();
  const withoutGuy = lineupBody({ body: { entries: lineupBody().entries.filter((e) => e.id !== 10).concat([BENCH_TWO]) } });
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ extraEntries: [BENCH_TWO] }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Drop Bench Guy' }));
  dropRereadsWithout(() => Promise.resolve({ data: {} }), withoutGuy);
  apiClient.post.mockResolvedValue({ data: {} });
  await user.click(await screen.findByRole('button', { name: 'Drop' }));
  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith('Dropped Bench Guy', expect.objectContaining({ actionLabel: 'Undo' })));

  // A second drop opened with no focus on its button, then cancelled: its ask is left behind with no focused control.
  act(() => document.activeElement?.blur());
  fireEvent.click(await screen.findByRole('button', { name: 'Drop Bench Two' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  const before = document.activeElement;

  // Undo re-reads the lineup with Bench Guy listed again.
  const answer = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url) => (url === LINEUP_URL ? Promise.resolve({ data: lineupBody({ extraEntries: [BENCH_TWO] }) }) : answer(url)));
  const { onAction } = mockNotify.mock.calls.find(([msg]) => msg === 'Dropped Bench Guy')[1];
  const reads = apiClient.get.mock.calls.filter(([url]) => url === LINEUP_URL).length;
  await act(async () => { await onAction(); });

  await waitFor(() => expect(apiClient.get.mock.calls.filter(([url]) => url === LINEUP_URL)).toHaveLength(reads + 1));
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(document.activeElement).toBe(before);
});

// #3339: the Decision card's Drop hands focus on the way a Ledger row's Drop does (#3326), once the card has left the page.
// The card opens from the Bench Two row's name, so its own Drop is the control that asks.
test('a landed drop from the card hands focus to the first row of the Bench view once the card has left (#3339 case A)', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ extraEntries: [BENCH_TWO] }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Bench Two' }));
  const card = await screen.findByTestId('decision-card');
  await user.click(await within(card).findByTestId('decision-card-drop'));
  dropRereadsWithout(() => Promise.resolve({ data: {} }), lineupBody());
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('slot-row-IR-0-select')));
  expect(screen.getByTestId('ledger-bench-section')).toContainElement(document.activeElement);
});

test('a 404 re-read that removes the card\'s player hands focus on the same way (#3339 case B)', async () => {
  const user = userEvent.setup();
  renderPage({
    [LINEUP_URL]: { data: lineupBody({ extraEntries: [BENCH_TWO] }) },
    [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) },
  });
  await user.click(await screen.findByRole('button', { name: 'Bench Two' }));
  const card = await screen.findByTestId('decision-card');
  await user.click(await within(card).findByTestId('decision-card-drop'));
  dropRereadsWithout(() => Promise.reject({ response: { status: 404 } }), lineupBody());
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('slot-row-IR-0-select')));
});

test('a refused drop from the card keeps the card open and moves no focus to a row (#3339 case D)', async () => {
  const user = userEvent.setup();
  apiClient.delete.mockRejectedValue({ response: { status: 409, data: { error: 'locked' } } });
  renderPage({ [`${ADVICE_URL}&reload=1`]: { data: adviceBody({ suggestions: [], movePlan: [] }) } });
  await user.click(await screen.findByRole('button', { name: 'Bench Guy' }));
  const card = await screen.findByTestId('decision-card');
  const drop = within(card).getByTestId('decision-card-drop');
  await user.click(drop);
  await user.click(await screen.findByRole('button', { name: 'Drop' }));

  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.any(String), { severity: 'error' }));
  expect(screen.getByTestId('decision-card')).toBeInTheDocument();
  expect(document.activeElement).toBe(drop);
});

test('a refused apply rolls the optimistic move back', async () => {
  const user = userEvent.setup();
  apiClient.put.mockRejectedValue({ response: { status: 409, data: { error: 'locked' } } });
  renderPage({
    [ADVICE_URL]: {
      data: adviceBody({
        suggestions: [adviceSuggestion()],
        movePlan: [
          { playerId: 2, fromSlot: 'RB', toSlot: 'BENCH' },
          { playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' },
        ],
      }),
    },
  });

  await user.click(await screen.findByTestId('start-sit-apply'));

  await waitFor(() => expect(mockNotify).toHaveBeenCalledWith('locked', { severity: 'error' }));
  expect(within(screen.getByTestId('ledger-starters')).getByText('Derrick King')).toBeInTheDocument();
});

// #2886: the outlook rail waits for the Forecast's advice. The Bye clusters and the Matchup preview mount at once
// (their reads start) but stay hidden until the advice answers, so they do not get pushed down when it lands.
test('the held rail: Bye clusters and the Matchup preview show only once the advice answers (#2886)', async () => {
  let answer;
  renderPage({ [ADVICE_URL]: new Promise((resolve) => { answer = resolve; }) });
  await screen.findByText('Josh Allen');
  expect(screen.getByTestId('bye-cluster-grid')).not.toBeVisible();
  expect(screen.getByTestId('matchup-preview')).not.toBeVisible();

  await act(async () => { answer({ data: adviceBody() }); });
  await waitFor(() => expect(screen.getByTestId('bye-cluster-grid')).toBeVisible());
  expect(screen.getByTestId('matchup-preview')).toBeVisible();
});

// #2886: the Forecast waits on the lineup and the league, says when its own read or the lineup failed, and holds the
// rail only until it first settles.
describe('the Forecast when a read fails or the week changes (#2886)', () => {
  test('a failed lineup read says the Forecast could not load, the tile reads Not available, and the rail stays shown', async () => {
    const urls = baseUrls();
    apiClient.get.mockImplementation((url) => (
      url === LINEUP_URL ? Promise.reject(new Error('boom')) : Promise.resolve(urls[url] ?? { data: [] })
    ));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    expect(await screen.findByTestId('start-sit-panel-error')).toHaveTextContent('We could not load the Endzone Forecast right now.');
    expect(screen.getByTestId('strip-advice')).toHaveTextContent('Not available');
    expect(screen.queryByTestId('start-sit-panel-loading')).toBeNull();
    expect(screen.getByTestId('matchup-preview')).toBeVisible();
    // The lineup error row is the one alert; the Forecast's sentence stays quiet because it has no Retry of its own.
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect(screen.getByTestId('lineup-error')).toContainElement(alerts[0]);
  });

  test('a failed advice read says so with a Retry that asks the advice again, and the rail stays shown', async () => {
    const user = userEvent.setup();
    const urls = baseUrls();
    apiClient.get.mockImplementation((url) => (
      url.startsWith(ADVICE_URL) ? Promise.reject(new Error('boom')) : Promise.resolve(urls[url] ?? { data: [] })
    ));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByTestId('start-sit-panel-error')).toHaveTextContent('We could not load the Endzone Forecast right now.');
    expect(screen.getByTestId('matchup-preview')).toBeVisible();

    const adviceReads = () => apiClient.get.mock.calls.filter(([url]) => url.startsWith(ADVICE_URL)).length;
    const before = adviceReads();
    await user.click(retry);
    await waitFor(() => expect(adviceReads()).toBeGreaterThan(before));
  });

  test('a week change holds the Forecast on loading until the new week\'s advice answers, and the rail stays shown', async () => {
    const user = userEvent.setup();
    renderPage({
      [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()], movePlan: [{ playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' }] }) },
      [`${LINEUP_URL}&week=5`]: { data: lineupBody({ body: { week: 5 } }) },
      '/api/team/lineup/advice?leagueId=1&week=5': new Promise(() => {}),
      '/api/league/1/matchups?week=5': { data: [matchupRow({ week: 5 })] },
    });
    await screen.findByTestId('suggestion-card');
    await user.click(screen.getByRole('button', { name: 'Next week' }));

    await screen.findByTestId('start-sit-panel-loading');
    expect(screen.queryByTestId('suggestion-card')).toBeNull();
    expect(screen.queryByTestId('start-sit-apply')).toBeNull();
    expect(screen.getByTestId('matchup-preview')).toBeVisible();
  });

  // Picking the current week reads the current-week entry the Waivers page, My team and Quick actions share (no week
  // param), so a move saved here shows there; it never asks for a week-param copy of that entry.
  test('picking the current week again reads the current-week entry, not a week-param copy of it', async () => {
    const user = userEvent.setup();
    renderPage({ [`${LINEUP_URL}&week=3`]: { data: lineupBody({ body: { week: 3 } }) } });
    await screen.findByText('Josh Allen');
    const picker = () => within(screen.getByRole('group', { name: 'Week picker' }));

    await user.click(picker().getByRole('radio', { name: 'Wk 3' }));
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${LINEUP_URL}&week=3`));
    await screen.findByText('Josh Allen');

    const before = apiClient.get.mock.calls.length;
    await user.click(picker().getByRole('radio', { name: 'Wk 4' }));
    await screen.findByText('Josh Allen');
    const requested = apiClient.get.mock.calls.slice(before).map(([url]) => url).filter((url) => url.startsWith(LINEUP_URL));
    expect(requested).toContain(LINEUP_URL);
    expect(requested.some((url) => url.includes('&week=4'))).toBe(false);
  });

  // #3185: a week change shows the skeleton while its read is pending, but the picker keeps the week the manager picked,
  // so a second tap steps from that week (week 6), not from the week on screen before the change.
  test('a week change with its read pending keeps the picker on the picked week, and a second tap steps from it', async () => {
    const user = userEvent.setup();
    renderPage({
      [`${LINEUP_URL}&week=5`]: new Promise(() => {}),
      [`${LINEUP_URL}&week=6`]: new Promise(() => {}),
    });
    await screen.findByText('Josh Allen');
    const picker = () => within(screen.getByRole('group', { name: 'Week picker' }));

    await user.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(picker().getByRole('radio', { name: 'Wk 5' })).toBeChecked());
    expect(screen.getByTestId('lineup-skeleton')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`${LINEUP_URL}&week=6`));
    expect(picker().getByRole('radio', { name: 'Wk 6' })).toBeChecked();
  });

  test('an advice read that never answers releases the rail after 3 s', async () => {
    jest.useFakeTimers();
    try {
      renderPage({ [ADVICE_URL]: new Promise(() => {}) });
      await screen.findByText('Josh Allen');
      // The clock starts when the league is confirmed, which is when the advice read is first asked for.
      await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(ADVICE_URL));
      expect(screen.getByTestId('matchup-preview')).not.toBeVisible();
      act(() => { jest.advanceTimersByTime(3000); });
      expect(screen.getByTestId('matchup-preview')).toBeVisible();
    } finally {
      jest.useRealTimers();
    }
  });

  test('a league list that answers after the lineup holds the rail until the advice answers', async () => {
    let answerLeagues;
    let answerAdvice;
    renderPage({
      [LEAGUES_URL]: new Promise((resolve) => { answerLeagues = resolve; }),
      [ADVICE_URL]: new Promise((resolve) => { answerAdvice = resolve; }),
    });
    // The lineup and the league answer first while the inventory is still out; the page shows nothing until it lands.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    await act(async () => { answerLeagues(leaguesListResponse()); });
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(ADVICE_URL));
    expect(screen.getByTestId('matchup-preview')).not.toBeVisible();

    await act(async () => { answerAdvice({ data: adviceBody() }); });
    await waitFor(() => expect(screen.getByTestId('matchup-preview')).toBeVisible());
  });
});

test('best ball hides the Start/sit panel entirely (never calls the advice endpoint)', async () => {
  renderPage({
    [LEAGUE_URL]: leagueResponse({ best_ball: true }),
    [LEAGUES_URL]: leaguesListResponse({ best_ball: true }),
  });
  await screen.findByText('Derrick King');
  expect(screen.queryByTestId('start-sit-panel')).not.toBeInTheDocument();
  expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/lineup/advice'));
});

test('the Outlook tab: the phone bar toggles which column is hidden below `sm`, both columns show from `sm` up', async () => {
  const user = userEvent.setup();
  renderPage({ [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) } });
  await screen.findByText('Josh Allen');

  const bar = within(screen.getByTestId('lineup-mobile-tabs'));
  const startersTab = bar.getByRole('button', { name: /^Starters/ });
  const outlookTab = bar.getByRole('button', { name: 'Outlook' });
  expect(startersTab).toHaveAttribute('aria-pressed', 'true');

  const rosterColumn = screen.getByTestId('lineup-roster-column');
  const outlookColumn = screen.getByTestId('lineup-outlook-column');

  // Starters selected by default (AC5): the Ledger shows below `sm`, the rail
  // (start-sit-panel, matchup-preview) doesn't; both already show side by
  // side from `sm` up regardless (the phone bar itself is hidden at `sm` and
  // up, so both columns must default to visible there - a real bug found in
  // mobile review left the outlook column gated on `md` instead, stranding it
  // with no way to reach it between `sm` and `md`). MUI compiles the `xs`
  // value of a responsive `sx` into `@media (min-width:0px)` rather than an
  // unconditional base rule (verified directly), so `xs` is read back under
  // that condition, not `''`.
  expect(rulesUnder(rosterColumn, '(min-width:0px)')).toContain('display: grid');
  expect(rulesUnder(outlookColumn, '(min-width:0px)')).toContain('display: none');
  expect(rulesUnder(rosterColumn, '(min-width:600px)')).toContain('display: grid');
  expect(rulesUnder(outlookColumn, '(min-width:600px)')).toContain('display: grid');

  await user.click(outlookTab);

  expect(outlookTab).toHaveAttribute('aria-pressed', 'true');
  expect(startersTab).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByTestId('start-sit-panel')).toBeInTheDocument();
  expect(rulesUnder(rosterColumn, '(min-width:0px)')).toContain('display: none');
  expect(rulesUnder(outlookColumn, '(min-width:0px)')).toContain('display: grid');

  // Back to Bench: the roster column returns and the rail hides again.
  await user.click(bar.getByRole('button', { name: /^Bench/ }));
  expect(rulesUnder(rosterColumn, '(min-width:0px)')).toContain('display: grid');
  expect(rulesUnder(outlookColumn, '(min-width:0px)')).toContain('display: none');
});

// Red-tell (measured on device, PR #1323): the page root is a flex item of
// the app shell's column flexbox with auto cross-axis margins, which turns
// off `stretch` and sizes it to its content's min-content width - the
// scrollable week strip's full 18-week run, ~1100px on a phone. Only an
// explicit `width: 100%` pins it to the viewport; jsdom lays nothing out, so
// this reads the rule itself. Dropping `width` from the root turns this red.
test('the page root is pinned to 100% width so the week strip cannot widen it inside the shell flexbox', async () => {
  renderPage();
  await screen.findByText('Josh Allen');
  const own = rulesUnder(screen.getByTestId('lineup-page'));
  expect(own).toMatch(/(^|[^-])width: 100%/);
  expect(own).toMatch(/max-width: 1280px/);
});

// #1239 AC1-AC7: the Bye cluster grid and its attention chip. The default
// fixture's own entries carry no bye_week, so these tests add extraEntries
// with one explicitly set - fromWeek is the fixture's own week: 4, so the
// grid covers weeks 5 through 11.

test('no cluster: every tile in the grid reads quiet, no naming line, no attention chip', async () => {
  renderPage();
  const grid = await screen.findByTestId('bye-cluster-grid');
  const tiles = within(grid).getAllByTestId('bye-cluster-tile');
  expect(tiles).toHaveLength(7);
  expect(tiles.every((t) => t.getAttribute('data-severity') === 'quiet')).toBe(true);
  expect(within(grid).queryByTestId('bye-cluster-line')).not.toBeInTheDocument();
  expect(screen.queryByTestId('attention-chip-bye-cluster')).not.toBeInTheDocument();
});

test('a cluster of two is notable: the tile, the naming line, but no attention chip', async () => {
  renderPage({
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [
          entryRow({ id: 30, name: 'Bye A', slot: 'BENCH', position: 'RB', bye_week: 6 }),
          entryRow({ id: 31, name: 'Bye B', slot: 'BENCH', position: 'WR', bye_week: 6 }),
        ],
      }),
    },
  });
  const grid = await screen.findByTestId('bye-cluster-grid');
  const wk6 = within(grid).getAllByTestId('bye-cluster-tile').find((t) => t.getAttribute('data-week') === '6');
  expect(wk6).toHaveAttribute('data-severity', 'notable');
  expect(within(wk6).getByText('2')).toBeInTheDocument();
  expect(within(grid).getByTestId('bye-cluster-line')).toHaveTextContent('Week 6: Bye A and Bye B sit.');
  expect(screen.queryByTestId('attention-chip-bye-cluster')).not.toBeInTheDocument();
});

// The league fixture below deliberately carries a NON-default
// waiver_period_hours (48, not the byeClusterCopy fallback of 24) - formal
// review finding f4: with the default value, the naming line's "24 hours"
// text is produced by the copy helper's own `?? 24` fallback regardless of
// whether league.waiver_period_hours actually reaches the page, so a broken
// prop chain would pass unnoticed. Asserting 48 here proves the wiring.
test('a cluster of three is a warning: the tile, the named players and waiver copy, and the summary strip chip', async () => {
  renderPage({
    [LEAGUE_URL]: leagueResponse({ waiver_period_hours: 48 }),
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [
          entryRow({ id: 30, name: 'Robinson', slot: 'BENCH', position: 'RB', bye_week: 5 }),
          entryRow({ id: 31, name: 'Hubbard', slot: 'BENCH', position: 'RB', bye_week: 5 }),
          entryRow({ id: 32, name: 'Reed', slot: 'BENCH', position: 'WR', bye_week: 5 }),
        ],
      }),
    },
  });
  const grid = await screen.findByTestId('bye-cluster-grid');
  const wk5 = within(grid).getAllByTestId('bye-cluster-tile').find((t) => t.getAttribute('data-week') === '5');
  expect(wk5).toHaveAttribute('data-severity', 'warning');
  expect(within(wk5).getByText('3')).toBeInTheDocument();
  expect(within(grid).getByTestId('bye-cluster-line')).toHaveTextContent(
    'Week 5: Robinson, Hubbard and Reed sit. Waivers clear in 48 hours.'
  );
  expect(await screen.findByTestId('attention-chip-bye-cluster')).toHaveTextContent('Wk 5 · 3 byes');
});

test('an IR player sharing the worst week is excluded from the count and the naming line', async () => {
  renderPage({
    [LINEUP_URL]: {
      data: lineupBody({
        extraEntries: [
          entryRow({ id: 30, name: 'Robinson', slot: 'BENCH', position: 'RB', bye_week: 5 }),
          entryRow({ id: 31, name: 'Hubbard', slot: 'BENCH', position: 'RB', bye_week: 5 }),
          entryRow({ id: 32, name: 'Reed', slot: 'BENCH', position: 'WR', bye_week: 5 }),
          entryRow({ id: 33, name: 'Stashed', slot: 'IR', position: 'TE', injury_status: 'IR', bye_week: 5 }),
        ],
      }),
    },
  });
  const grid = await screen.findByTestId('bye-cluster-grid');
  const wk5 = within(grid).getAllByTestId('bye-cluster-tile').find((t) => t.getAttribute('data-week') === '5');
  expect(within(wk5).getByText('3')).toBeInTheDocument();
  expect(within(grid).getByTestId('bye-cluster-line')).not.toHaveTextContent('Stashed');
});

test('a past week (already played) shows no Bye cluster grid at all', async () => {
  renderPage({ [LINEUP_URL]: { data: lineupBody({ body: { week: 2, currentWeek: 4 } }) } });
  await screen.findByText('Josh Allen');
  expect(screen.queryByTestId('bye-cluster-grid')).not.toBeInTheDocument();
});

// #1852: the start/sit card's Game status tag, names that open the Decision
// card, and the underdog-or-favorite line off the Matchup data the page reads.
test('a Questionable player in a suggestion shows the injury tag; a healthy one shows none', async () => {
  const sug = adviceSuggestion();
  sug.suggested.availability = { available: true, status: 'Q' };
  sug.current.availability = { available: true, status: null };
  renderPage({ [ADVICE_URL]: { data: adviceBody({ suggestions: [sug] }) } });
  const panel = await screen.findByTestId('start-sit-panel');
  await within(panel).findByText('Bench Guy');
  const tags = within(panel).getAllByTestId('injury-tag');
  expect(tags).toHaveLength(1);
  expect(tags[0]).toHaveAttribute('data-status', 'Q');
});

test('tapping a name in the start/sit card opens the Decision card, from the Outlook tab on a phone', async () => {
  const user = userEvent.setup();
  renderPage({ [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) } });
  await screen.findByText('Josh Allen');
  await user.click(within(screen.getByTestId('lineup-mobile-tabs')).getByRole('button', { name: 'Outlook' }));

  const panel = screen.getByTestId('start-sit-panel');
  await user.click(await within(panel).findByRole('button', { name: 'Bench Guy' }));

  const card = await screen.findByTestId('decision-card');
  expect(within(card).getByRole('heading', { name: 'Bench Guy' })).toBeInTheDocument();
});

test('Compare on a suggestion opens the Decision card for the suggested starter with the benched player compared (#2263)', async () => {
  const user = userEvent.setup();
  renderPage({
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
    [decisionContextUrl(10)]: { data: { line: null, weather: null, usage: null } },
    [decisionContextUrl(2)]: { data: { line: null, weather: null, usage: null } },
  });
  const panel = await screen.findByTestId('start-sit-panel');
  await user.click(await within(panel).findByRole('button', { name: /compare/i }));

  const card = await screen.findByTestId('decision-card');
  expect(within(card).getByRole('heading', { level: 2, name: 'Bench Guy' })).toBeInTheDocument();
  expect(await screen.findByTestId('decision-card-compare-panel-2')).toBeInTheDocument();
  expect(screen.getByTestId('decision-card-compare-panel-10')).toBeInTheDocument();
});

test('a name click after Compare opens the card with no compare (#2263)', async () => {
  const user = userEvent.setup();
  renderPage({
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
    [decisionContextUrl(10)]: { data: { line: null, weather: null, usage: null } },
    [decisionContextUrl(2)]: { data: { line: null, weather: null, usage: null } },
  });
  const panel = await screen.findByTestId('start-sit-panel');
  await user.click(await within(panel).findByRole('button', { name: /compare/i }));
  await screen.findByTestId('decision-card-compare-panel-2');
  await user.click(screen.getByTestId('decision-card-close'));
  await waitFor(() => expect(screen.queryByTestId('decision-card')).not.toBeInTheDocument());

  await user.click(await screen.findByRole('button', { name: 'Josh Allen' }));
  const card = await screen.findByTestId('decision-card');
  expect(within(card).getByRole('heading', { name: 'Josh Allen' })).toBeInTheDocument();
  expect(screen.queryByTestId('decision-card-compare')).not.toBeInTheDocument();
});

test('a score event carrying new Expected finals moves the start/sit lean line', async () => {
  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ home_expected_final: '95.0', away_expected_final: '96.0' })] },
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
  });
  await screen.findByText('Bench Guy');
  expect(screen.queryByTestId('start-sit-lean-line')).not.toBeInTheDocument();

  socket.fire('scores:updated', {
    week: 4,
    scored: [{ matchupId: 55, homeExpectedFinal: 88.0, awayExpectedFinal: 100.4 }],
  });

  expect(await screen.findByTestId('start-sit-lean-line')).toHaveTextContent('Projected to trail by 12: lean toward Ceiling');
});

test('the lean line appears when the Expected finals are 10 or more apart, from the Matchup data the page loads', async () => {
  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ home_expected_final: '88.0', away_expected_final: '100.4' })] },
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
  });
  const line = await screen.findByTestId('start-sit-lean-line');
  expect(line).toHaveTextContent('Projected to trail by 12: lean toward Ceiling');
  expect(line.textContent).not.toMatch(/range|—/i);
});

test.each(['played', 'final'])('a %s week shows no Expected final line, though the server still sends one (#2048)', async (status) => {
  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ status, final: status === 'final', home_expected_final: '88.0', away_expected_final: '100.4' })] },
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
  });
  await screen.findByText('Bench Guy');
  expect(screen.queryByTestId('start-sit-lean-line')).not.toBeInTheDocument();
});

test('the lean line favors Floor when the viewer leads by 10 or more, whichever side he is on', async () => {
  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ home_team_id: 7, away_team_id: 3, home_expected_final: '80.0', away_expected_final: '95.0' })] },
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
  });
  expect(await screen.findByTestId('start-sit-lean-line')).toHaveTextContent('Projected to lead by 15: lean toward Floor');
});

test('no lean line in a closer Matchup, and none when the Matchup data has not loaded', async () => {
  const { unmount } = renderPage({ [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) } });
  await screen.findByText('Bench Guy');
  expect(screen.queryByTestId('start-sit-lean-line')).not.toBeInTheDocument();
  unmount();

  renderPage({
    [MATCHUPS_URL]: { data: [matchupRow({ home_expected_final: null, away_expected_final: null })] },
    [ADVICE_URL]: { data: adviceBody({ suggestions: [adviceSuggestion()] }) },
  });
  await screen.findByText('Bench Guy');
  expect(screen.queryByTestId('start-sit-lean-line')).not.toBeInTheDocument();
});

test("the week's matchups list is read once for the page, not once per surface (#1872)", async () => {
  // Order-independent: the lineup GET (which carries the week the page reads) is
  // held on a deferred promise until the widgets' matchups GET has settled, so the
  // page's own read mounts after the settle and is served by the TTL, not a reload.
  mockNamed(baseUrls());
  const answer = apiClient.get.getMockImplementation();
  let releaseLineup;
  const lineupGate = new Promise((resolve) => {
    releaseLineup = resolve;
  });
  let matchupsSettled = null;
  apiClient.get.mockImplementation((url) => {
    if (url === LINEUP_URL) return lineupGate.then(() => answer(url));
    const result = answer(url);
    if (url === MATCHUPS_URL && !matchupsSettled) matchupsSettled = result.then(() => undefined);
    return result;
  });
  renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });

  await waitFor(() => expect(matchupsSettled).not.toBeNull());
  await matchupsSettled;
  await act(async () => {
    await Promise.resolve();
  });
  releaseLineup();

  await screen.findByTestId('ledger-starters');
  expect(apiClient.get.mock.calls.filter(([url]) => url === MATCHUPS_URL)).toHaveLength(1);
});

// ---- Play-select (ADR 0067 wave 3, spec #2347 rulings 4 and 8) ----------------------------------------------------

const inHours = (h) => new Date(Date.now() + h * 60 * 60 * 1000).toISOString();
const inMinutes = (m) => new Date(Date.now() + m * 60 * 1000).toISOString();
const wr = (over = {}) => entryRow({
  id: 30, name: 'Out Guy', position: 'WR', slot: 'WR', nfl_team: 'LAR', opponent: 'JAX', game_key: 'g3', kickoff: inHours(3), ...over,
});
const outWr = (over = {}) => wr({
  injury_status: 'O', startVerdict: { outcome: 'unavailable', reason: 'out', numberTrusted: true }, projected_points: null, projection: null, ...over,
});
const qb = (over = {}) => entryRow({
  id: 1, name: 'Josh Allen', position: 'QB', slot: 'QB', nfl_team: 'BUF', opponent: 'MIA', game_key: 'g1', kickoff: inHours(3), ...over,
});
const rb = (over = {}) => entryRow({
  id: 2, name: 'Derrick King', position: 'RB', slot: 'RB', nfl_team: 'BAL', opponent: 'CIN', game_key: 'g2', kickoff: inHours(3), ...over,
});
const benchWr = (over = {}) => entryRow({
  id: 10, name: 'Bench Guy', position: 'WR', slot: 'BENCH', nfl_team: 'MIA', opponent: 'NYJ', game_key: 'g4', kickoff: inHours(3), ...over,
});
const outBench = (over = {}) => benchWr({
  injury_status: 'O', startVerdict: { outcome: 'unavailable', reason: 'out', numberTrusted: true }, projected_points: null, projection: null, ...over,
});
const withEntries = (entries, extra = {}) => ({ [LINEUP_URL]: { data: lineupBody({ body: { entries } }) }, ...extra });
const cursors = () => document.querySelectorAll('.cursor');
const filled = () => document.querySelectorAll('[data-variant="fill"]');
const movePlanAdvice = () => adviceBody({
  projectedTotal: 90,
  optimalTotal: 113,
  suggestions: [adviceSuggestion({
    slot: 'WR',
    gain: 10.1,
    current: {
      playerId: 30, name: 'Out Guy', projection: 0, opponent: 'JAX', startVerdict: { outcome: 'unavailable', reason: 'out' }, distribution: { p10: 0, p90: 0 },
    },
    suggested: { playerId: 10, name: 'Bench Guy', projection: 10.1, opponent: 'NYJ', distribution: { p10: 3.2, p90: 19.4 } },
  })],
  openSlotFills: [{ playerId: 11, name: 'Tyjae Spears', slot: 'FLEX', projection: 12.9 }],
  movePlan: [{ playerId: 30, fromSlot: 'WR', toSlot: 'BENCH' }, { playerId: 10, fromSlot: 'BENCH', toSlot: 'WR' }],
});
const inProgress = (over = {}) => ({
  tank01_game_id: 'g1', game_status: 'in_progress', home_team: 'MIA', away_team: 'BUF', current_score_home: 7, current_score_away: 10, quarter: 'Q2', time_remaining: '4:21', ...over,
});

describe('the one cursor and the one filled action (ruling 8)', () => {
  test('before kickoff, with an Out starter and a Forecast plan: the cursor is the Out starter and Apply is the one filled action', async () => {
    renderPage(withEntries([qb(), rb(), outWr(), benchWr()], { [ADVICE_URL]: { data: movePlanAdvice() } }));
    await screen.findByTestId('start-sit-apply');
    expect(cursors()).toHaveLength(1);
    expect(screen.getByTestId('slot-row-WR-0').querySelector('.cursor')).not.toBeNull();
    expect(filled()).toHaveLength(1);
    expect(filled()[0]).toBe(screen.getByTestId('start-sit-apply'));
  });

  test('live, an empty slot nobody can fill: one cursor on the open slot, no filled action', async () => {
    liveGameRows = [inProgress()];
    // The WR slot is empty (no WR entry), the lone bench player is Out, and one game is still to come.
    renderPage(withEntries([qb(), rb(), outBench()]));
    await screen.findByTestId('lineup-note');
    expect(cursors()).toHaveLength(1);
    expect(screen.getByTestId('slot-row-WR-0').querySelector('.cursor')).not.toBeNull();
    expect(filled()).toHaveLength(0);
  });

  test('lineup set: no cursor and no filled action', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    await waitFor(() => expect(screen.getByTestId('strip-advice')).toHaveTextContent('Lineup set'));
    expect(cursors()).toHaveLength(0);
    expect(filled()).toHaveLength(0);
  });

  test('best ball has no cursor: the lineup sets itself', async () => {
    renderPage({
      ...withEntries([qb(), rb(), benchWr()]),
      [LEAGUES_URL]: leaguesListResponse({ best_ball: true }),
      [LEAGUE_URL]: leagueResponse({ best_ball: true }),
    });
    await screen.findByTestId('best-ball-notice');
    await screen.findByText('Josh Allen');
    expect(cursors()).toHaveLength(0);
  });

  test('a move under way holds the one cursor on the pressed row, and the open slot gives it up', async () => {
    const user = userEvent.setup();
    renderPage(withEntries([qb(), rb(), benchWr()]));
    await screen.findByText('Josh Allen');
    expect(screen.getByTestId('slot-row-WR-0').querySelector('.cursor')).not.toBeNull();
    await user.click(screen.getByTestId('slot-row-QB-0-select'));
    expect(cursors()).toHaveLength(1);
    expect(screen.getByTestId('slot-row-QB-0').querySelector('.cursor')).not.toBeNull();
    expect(screen.getByTestId('slot-row-WR-0').querySelector('.cursor')).toBeNull();
  });
});

// AC3: the cursor frame turns Danger under one hour from the lock.
describe('the cursor frame turns Danger under one hour', () => {
  test('45 minutes from the Out starter kickoff the frame is Danger', async () => {
    renderPage(withEntries([qb(), rb(), outWr({ kickoff: inMinutes(45) }), benchWr()]));
    await screen.findByText('Out Guy');
    expect(cursors()).toHaveLength(1);
    expect(cursors()[0]).toHaveAttribute('data-urgent', 'true');
  });

  test('three hours out it is the calm Cursor frame', async () => {
    renderPage(withEntries([qb(), rb(), outWr({ kickoff: inHours(3) }), benchWr()]));
    await screen.findByText('Out Guy');
    expect(cursors()).toHaveLength(1);
    expect(cursors()[0]).not.toHaveAttribute('data-urgent');
  });

  test('live, an empty slot whose next kickoff is 45 minutes away is Danger and says so in the note', async () => {
    liveGameRows = [inProgress()];
    renderPage(withEntries([qb(), rb({ kickoff: inMinutes(45) }), outBench({ game_key: null })]));
    const note = await screen.findByTestId('lineup-note');
    expect(cursors()[0]).toHaveAttribute('data-urgent', 'true');
    expect(note).toHaveTextContent(/next kickoff in \d+ min/);
  });
});

// AC5: Lineup copy.
describe('Lineup copy (spec #2347 ruling 4)', () => {
  test('live with an empty unlocked slot and no fillable bench player: the note, "No bench move", "No move from your bench", no "Lineup set"', async () => {
    liveGameRows = [inProgress()];
    renderPage(withEntries([qb(), rb(), outBench()]));
    const note = await screen.findByTestId('lineup-note');
    expect(screen.getByTestId('slot-row-WR-0')).toContainElement(note);
    expect(note).toHaveTextContent('no bench player can fill it');
    expect(note).toHaveTextContent('add a free agent playing at');
    expect(within(note).getByRole('link', { name: 'Free agents' })).toHaveAttribute('href', '/league/1/waivers');
    await waitFor(() => expect(screen.getByTestId('strip-advice')).toHaveTextContent('No bench move'));
    expect(screen.getByTestId('start-sit-panel-empty')).toHaveTextContent('No move from your bench');
    expect(screen.queryByText('Lineup set')).toBeNull();
  });

  test('a bench player who can fill the slot says the slot is open and links nowhere', async () => {
    liveGameRows = [inProgress()];
    // A bench receiver on a team whose game has not started.
    renderPage(withEntries([qb(), rb(), benchWr({ nfl_team: 'NYJ', opponent: 'TEN' })]));
    const note = await screen.findByTestId('lineup-note');
    expect(note).toHaveTextContent(/WR is empty · next kickoff/);
    expect(note).not.toHaveTextContent('no bench player can fill it');
    expect(within(note).queryByRole('link')).toBeNull();
  });

  test('with a move plan the Advice tile reads the gain and the swap count, and the two-move sentence appears once', async () => {
    renderPage(withEntries([qb(), rb(), outWr(), benchWr()], { [ADVICE_URL]: { data: movePlanAdvice() } }));
    await screen.findByTestId('start-sit-apply');
    expect(screen.getByTestId('strip-advice')).toHaveTextContent('+23.0 pts · 2 swaps');
    const sentence = screen.getByTestId('start-sit-plan-line');
    expect(sentence).toHaveTextContent('Two moves · +23.0 pts: Guy in for Out Guy (Out) · Spears into the empty FLEX');
    expect(document.body.textContent.match(/Two moves/g)).toHaveLength(1);
    expect(screen.getByTestId('suggestion-card').querySelector('h2, h3')).toBeNull();
  });

  test('the Bench card has no "Bench points this season" text', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    expect(within(screen.getByTestId('ledger-bench')).queryByText(/Bench points this season/)).toBeNull();
  });

  test('PickWeek renders no "All weeks": it is inert on a single-week Lineup', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    expect(screen.getByRole('group', { name: 'Week picker' })).toBeInTheDocument();
    expect(screen.queryByText('All weeks')).toBeNull();
    expect(screen.queryByRole('button', { name: 'All weeks' })).toBeNull();
  });
});

describe('the head', () => {
  test('is the dim "Lineup · {league}" line, the team name as the h1 and the times note', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    expect(await screen.findByRole('heading', { level: 1, name: 'My Team' })).toBeInTheDocument();
    expect(screen.getByTestId('lineup-league-line')).toHaveTextContent('Lineup · Sunday Ballers');
    expect(screen.getByText(/^Times in /)).toBeInTheDocument();
    expect(screen.queryByLabelText('League')).toBeNull();
  });

  test('the league name links to the dashboard of the selected league, and follows the League select', async () => {
    const user = userEvent.setup();
    renderPage({
      ...withEntries([qb(), rb(), wr(), benchWr()]),
      [LEAGUES_URL]: { data: [{ id: 1, name: 'Sunday Ballers', pickem_only: false }, { id: 2, name: 'Monday Misfits', pickem_only: false }] },
    });
    const line = await screen.findByTestId('lineup-league-line');
    expect(line).toHaveTextContent('Lineup · Sunday Ballers');
    expect(within(line).getByRole('link', { name: 'Sunday Ballers dashboard' })).toHaveAttribute('href', '/league/1');
    await user.selectOptions(await screen.findByLabelText('League'), '2');
    expect(within(screen.getByTestId('lineup-league-line')).getByRole('link', { name: 'Monday Misfits dashboard' })).toHaveAttribute('href', '/league/2');
  });

  test('a manager in more than one league gets the League select', async () => {
    const user = userEvent.setup();
    renderPage({
      ...withEntries([qb(), rb(), wr(), benchWr()]),
      [LEAGUES_URL]: { data: [{ id: 1, name: 'Sunday Ballers', pickem_only: false }, { id: 2, name: 'Monday Misfits', pickem_only: false }] },
    });
    const select = await screen.findByLabelText('League');
    expect(select).toHaveValue('1');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sunday Ballers', 'Monday Misfits']);
    await user.selectOptions(select, '2');
    expect(select).toHaveValue('2');
  });

  test('best ball adds the Best ball tag to the h1 row', async () => {
    renderPage({
      ...withEntries([qb(), rb(), benchWr()]),
      [LEAGUES_URL]: leaguesListResponse({ best_ball: true }),
      [LEAGUE_URL]: leagueResponse({ best_ball: true }),
    });
    await screen.findByTestId('best-ball-notice');
    expect(screen.getByText('Best ball')).toBeInTheDocument();
  });
});

describe('errors and live regions', () => {
  test('a failed lineup read says "We could not load your lineup" with a ghost Retry outside the alert', async () => {
    const user = userEvent.setup();
    const urls = baseUrls();
    apiClient.get.mockImplementation((url) => (
      url === LINEUP_URL ? Promise.reject(new Error('boom')) : Promise.resolve(urls[url] ?? { data: [] })
    ));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    const row = await screen.findByTestId('lineup-error');
    expect(row).toHaveTextContent('We could not load your lineup.');
    const alert = within(row).getByRole('alert');
    expect(within(alert).queryByRole('button')).toBeNull();
    const retry = within(row).getByRole('button', { name: 'Retry' });
    expect(retry).toHaveAttribute('data-variant', 'ghost');
    const reads = () => apiClient.get.mock.calls.filter(([url]) => url === LINEUP_URL).length;
    const before = reads();
    await user.click(retry);
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  test('no element with role status or alert holds a button, with a move under way', async () => {
    const user = userEvent.setup();
    renderPage(withEntries([qb(), rb(), benchWr()]));
    await screen.findByText('Josh Allen');
    await user.click(screen.getByTestId('slot-row-QB-0-select'));
    const strip = await screen.findByTestId('lineup-move-strip');
    expect(within(strip).getByRole('status')).toHaveTextContent('Moving Josh Allen. Pick a highlighted player.');
    expect(within(strip).getByRole('button', { name: 'Cancel' })).toHaveAttribute('aria-keyshortcuts', 'Escape');
    const regions = document.querySelectorAll('[role="status"], [role="alert"]');
    expect(regions.length).toBeGreaterThan(0);
    regions.forEach((region) => expect(region.querySelector('button, a[href]')).toBeNull());
  });

  test('the phone footer toggles are toggle buttons named for their counts', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    const group = screen.getByRole('group', { name: 'Lineup section' });
    expect(within(group).getByRole('button', { name: 'Starters, 3 of 3 filled' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'Bench, 1 player' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(group).getByRole('button', { name: 'Outlook' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('the page reserves the phone footer with scroll-padding-bottom', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    const text = [];
    const walk = (rules) => Array.from(rules).forEach((rule) => {
      text.push(rule.cssText);
      if (rule.cssRules) walk(rule.cssRules);
    });
    Array.from(document.styleSheets).forEach((sheet) => walk(sheet.cssRules));
    expect(text.join('\n')).toMatch(/scroll-padding-bottom:\s*142px/);
  });
});

describe('the waivers clear time on the Bye clusters line', () => {
  const clusterEntries = () => [
    qb(), rb(), wr(),
    benchWr({ id: 41, name: 'Bye One', bye_week: 5 }),
    benchWr({ id: 42, name: 'Bye Two', bye_week: 5 }),
  ];

  test('reads waivers_clear_at from GET /api/waivers and names the weekday and time', async () => {
    const clear = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    renderPage({
      ...withEntries(clusterEntries()),
      '/api/waivers?leagueId=1': { data: { league: { waivers_clear_at: clear }, myClaims: [] } },
    });
    const line = await screen.findByTestId('bye-cluster-line');
    await waitFor(() => expect(line).toHaveTextContent(/Waivers clear \w{3} \d{1,2}:\d{2} [AP]M\.$/));
  });

  test('keeps "in {n} hours" when the league has no clear time', async () => {
    renderPage(withEntries(clusterEntries()));
    const line = await screen.findByTestId('bye-cluster-line');
    expect(line).toHaveTextContent('Waivers clear in 24 hours.');
    expect(apiClient.get.mock.calls.some(([url]) => url === '/api/waivers?leagueId=1')).toBe(true);
  });

  test('no cluster of two: no waivers read at all', async () => {
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    expect(screen.queryByTestId('bye-cluster-line')).toBeNull();
    expect(apiClient.get.mock.calls.some(([url]) => url === '/api/waivers?leagueId=1')).toBe(false);
  });
});

// A refresh paints the Lineup from its device copies (ADR 0074). League 7 is the ticket's example; every read a test does not
// name stays pending, as a request held on a refresh does.
describe('a refresh paints the Lineup from the device copies, with every control that writes held (ADR 0074)', () => {
  const LEAGUE7_ROUTE = '/team?leagueId=7';
  const LEAGUE7_URL = '/api/league/7';
  const LINEUP7_URL = '/api/team/lineup?leagueId=7';
  const answer = (answers) => apiClient.get.mockImplementation((url) => (url in answers ? answers[url]() : new Promise(() => {})));
  const landed = {
    [LEAGUES_URL]: () => Promise.resolve(leaguesListResponse({ id: 7 })),
    [LEAGUE7_URL]: () => Promise.resolve(leagueResponse({ id: 7 })),
    [LINEUP7_URL]: () => Promise.resolve({ data: lineupBody({ body: { leagueId: 7 } }) }),
  };
  const renderLeague7 = () => renderWithProviders(<LineupPage />, { route: LEAGUE7_ROUTE, path: '/team' });
  // A landed Lineup with one Bench player the copy does not have, so a test can see the answer on screen.
  const landedLineup = () => Promise.resolve({
    data: lineupBody({ body: { leagueId: 7 }, extraEntries: [entryRow({ id: 30, name: 'Landed Bench', position: 'WR', slot: 'BENCH', nfl_team: 'MIA' })] }),
  });

  beforeEach(() => {
    mockLedgerProps.length = 0;
    mockStartSitProps.length = 0;
    startDeviceSession();
    claimDevice({ id: 41 });
    saveDeviceCopy(['leagues'], [{ id: 7, name: 'Sunday Ballers', pickem_only: false, best_ball: false, current_week: 4 }]);
    saveDeviceCopy(['league', '7'], leagueResponse({ id: 7 }).data);
    saveDeviceCopy(['team-lineup', '7'], lineupBody({ body: { leagueId: 7 } }));
  });

  afterEach(() => {
    releaseDevice();
  });

  test('paints the Ledger from the copies while every request is out, with no skeleton', async () => {
    answer({});
    renderLeague7();

    const starters = await screen.findByTestId('ledger-starters');
    expect(within(starters).getByText('Josh Allen')).toBeInTheDocument();
    expect(screen.queryByTestId('lineup-skeleton')).toBeNull();
  });

  test('while the copies answer, the Ledger is disabled and nothing that writes is offered', async () => {
    answer({});
    renderLeague7();
    await screen.findByTestId('ledger-starters');

    const ledger = mockLedgerProps.at(-1);
    expect(ledger.disabled).toBe(true);
    expect(ledger.canDropEntry()).toBe(false);
    act(() => {
      ledger.onOpenDecisionCard(1);
    });
    expect(screen.queryByRole('dialog')).toBeNull();

    // A swap is two Ledger presses: the Bench player, then the empty WR slot. The presses reach the page's handler directly,
    // past the disabled rows, so the refusal under test is the page's and the hook's own.
    const bench = ledger.sections.bench.find((row) => row.entry?.playerId === 10);
    act(() => {
      ledger.onRowClick(bench.entry, bench.slotType, { detail: 0, currentTarget: document.body });
    });
    const latest = mockLedgerProps.at(-1);
    const emptyWr = latest.sections.starters.find((row) => row.slotType === 'WR' && !row.entry);
    act(() => {
      latest.onRowClick(null, emptyWr.slotType, { detail: 0, currentTarget: document.body });
    });

    const panel = mockStartSitProps.at(-1);
    expect(panel.onApply).toBeUndefined();
    expect(panel.onCallShot).toBeUndefined();
    expect(panel.onWithdrawShot).toBeUndefined();
    expect(apiClient.put).not.toHaveBeenCalled();
  });

  test('the Ledger stays disabled while the Lineup alone is still a copy', async () => {
    answer({
      ...landed,
      [LEAGUE7_URL]: () => Promise.resolve(leagueResponse({ id: 7, name: 'Landed League' })),
      [LINEUP7_URL]: () => new Promise(() => {}),
    });
    renderLeague7();

    await waitFor(() => expect(screen.getByTestId('lineup-league-line')).toHaveTextContent('Landed League'));
    expect(mockLedgerProps.at(-1).disabled).toBe(true);
  });

  test('the Ledger stays disabled while the inventory alone is still a copy, once the league and the Lineup have landed', async () => {
    answer({
      [LEAGUE7_URL]: () => Promise.resolve(leagueResponse({ id: 7, name: 'Landed League' })),
      [LINEUP7_URL]: landedLineup,
    });
    renderLeague7();

    await screen.findByText('Landed Bench');
    await waitFor(() => expect(screen.getByTestId('lineup-league-line')).toHaveTextContent('Landed League'));
    expect(mockLedgerProps.at(-1).disabled).toBe(true);
    expect(mockStartSitProps.at(-1).onApply).toBeUndefined();
  });

  test('the Ledger stays disabled while the league row alone is still a copy, once the inventory and the Lineup have landed', async () => {
    answer({
      [LEAGUES_URL]: () => Promise.resolve(leaguesListResponse({ id: 7, name: 'Landed Inventory' })),
      [LINEUP7_URL]: landedLineup,
    });
    renderLeague7();

    await screen.findByText('Landed Bench');
    await waitFor(() => expect(deviceCopyOf(['leagues'])?.data?.[0]?.name).toBe('Landed Inventory'));
    expect(mockLedgerProps.at(-1).disabled).toBe(true);
    expect(mockStartSitProps.at(-1).onApply).toBeUndefined();
  });

  test('the Ledger is released once the inventory, the league and the Lineup have all answered', async () => {
    answer(landed);
    renderLeague7();

    await screen.findByTestId('ledger-starters');
    await waitFor(() => expect(mockLedgerProps.at(-1).disabled).toBe(false));
  });

  test('a Lineup read that fails with a copy on screen shows its error and nothing from the copy', async () => {
    answer({
      ...landed,
      [LINEUP7_URL]: () => Promise.reject(Object.assign(new Error('boom'), { response: { status: 500 } })),
    });
    renderLeague7();

    expect(await screen.findByTestId('lineup-error')).toBeInTheDocument();
    expect(screen.queryByText('Josh Allen')).toBeNull();
  });

  test('a picked week reads its own Lineup and keeps no device copy once that read lands', async () => {
    const user = userEvent.setup();
    let answerWeek3;
    answer({
      ...landed,
      [`${LINEUP7_URL}&week=3`]: () => new Promise((resolve) => { answerWeek3 = resolve; }),
    });
    renderLeague7();
    await screen.findByTestId('ledger-starters');

    await user.click(within(screen.getByRole('group', { name: 'Week picker' })).getByRole('radio', { name: 'Wk 3' }));
    expect(await screen.findByTestId('lineup-skeleton')).toBeInTheDocument();
    await act(async () => {
      answerWeek3({ data: lineupBody({ body: { leagueId: 7, week: 3 } }) });
    });
    await waitFor(() => expect(screen.queryByTestId('lineup-skeleton')).toBeNull());
    expect(deviceCopyOf(['team-lineup', '7', '3'])).toBeUndefined();
  });

  test('the Bench what-if offer holds its Swap while the copies answer', async () => {
    answer({});
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=7&swapOut=2&swapIn=10', path: '/team' });

    expect(await screen.findByRole('button', { name: 'Swap' })).toBeDisabled();
  });

  test('a first visit leaves device copies of the inventory, the league row and the Lineup', async () => {
    releaseDevice();
    claimDevice({ id: 41 });
    answer(landed);
    renderLeague7();

    await waitFor(() => expect(deviceCopyOf(['team-lineup', '7'])).toBeDefined());
    expect(deviceCopyOf(['leagues'])).toBeDefined();
    expect(deviceCopyOf(['league', '7'])).toBeDefined();
  });
});

describe('the league read error (QA P1-1)', () => {
  test('a manager with no leagues sees the no-leagues card and no league error', async () => {
    renderPage({ [LEAGUES_URL]: { data: [] } });
    expect(await screen.findByTestId('lineup-no-leagues')).toBeInTheDocument();
    expect(screen.queryByTestId('league-error')).toBeNull();
    expect(screen.queryByText(/We could not load this league/)).toBeNull();
  });

  test('no league error while the league read is still in flight', async () => {
    const urls = baseUrls();
    apiClient.get.mockImplementation((url) => (
      url === LEAGUE_URL ? new Promise(() => {}) : Promise.resolve(urls[url] ?? { data: [] })
    ));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    await screen.findByTestId('lineup-league-line');
    expect(screen.queryByTestId('league-error')).toBeNull();
  });

  test('a league read that fails says so, with a Retry', async () => {
    const urls = baseUrls();
    apiClient.get.mockImplementation((url) => (
      url === LEAGUE_URL ? Promise.reject(new Error('boom')) : Promise.resolve(urls[url] ?? { data: [] })
    ));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    await screen.findByTestId('league-error');
    await waitFor(() => expect(screen.getByTestId('league-error')).toHaveTextContent('We could not load this league.'));
    expect(within(screen.getByTestId('league-error')).getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});

describe('the lineup reads start on the URL league before the inventory answers', () => {
  test('the lineup read for the URL league starts while /api/league is unanswered', () => {
    apiClient.get.mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    expect(apiClient.get).toHaveBeenCalledWith(LINEUP_URL);
  });

  test('a failed read is not reported while the inventory is unanswered', async () => {
    apiClient.get.mockImplementation((url) => (url === LEAGUES_URL ? new Promise(() => {}) : Promise.reject(new Error('boom'))));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.queryByTestId('lineup-error')).toBeNull();
    expect(screen.queryByTestId('league-error')).toBeNull();
  });

  test('the head and the strip take the inventory row while the league and matchup reads are unanswered', async () => {
    const urls = baseUrls({ [LEAGUES_URL]: leaguesListResponse({ my_team_name: 'List Row Name', current_week: 4 }) });
    apiClient.get.mockImplementation((url) => (
      url === LEAGUE_URL || url === MATCHUPS_URL ? new Promise(() => {}) : Promise.resolve(urls[url] ?? { data: [] })
    ));
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('List Row Name'));
    expect(screen.getByTestId('team-summary-strip')).toHaveAttribute('aria-busy', 'true');
    expect(within(screen.getByTestId('team-summary-strip')).queryByText('No matchup this week')).toBeNull();
  });

  test('a lineup read for the URL league is dropped once the inventory names another league', async () => {
    const urls = baseUrls();
    let answerLeagues;
    apiClient.get.mockImplementation((url) => {
      if (url === LEAGUES_URL) return new Promise((r) => { answerLeagues = r; });
      if (url === '/api/team/lineup?leagueId=9') {
        return Promise.resolve({ data: lineupBody({ extraEntries: [entryRow({ id: 30, name: 'Wrong League Player', position: 'WR', slot: 'BENCH', nfl_team: 'MIA' })] }) });
      }
      if (url === LINEUP_URL || url === '/api/league/9') return new Promise(() => {});
      return Promise.resolve(urls[url] ?? { data: [] });
    });
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=9', path: '/team' });
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/team/lineup?leagueId=9'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await act(async () => { answerLeagues(leaguesListResponse()); });
    await screen.findByTestId('lineup-skeleton');
    expect(screen.queryByText('Wrong League Player')).toBeNull();
  });
});

describe('the inventory row answers while the league read is unanswered', () => {
  // The per-league read never answers in these cases, so the inventory row alone must carry the page.
  const inventoryRow = (over = {}) => leaguesListResponse({ current_week: 4, ...over });

  test("the summary strip reads the viewer's matchup from the inventory row's my_team_id", async () => {
    renderPage({ [LEAGUES_URL]: inventoryRow({ my_team_id: 3 }), [LEAGUE_URL]: new Promise(() => {}) });
    expect(await screen.findByTestId('strip-score')).toBeInTheDocument();
    expect(within(screen.getByTestId('team-summary-strip')).queryByText('No matchup this week')).toBeNull();
  });

  test('best ball comes from the inventory row: the notice shows and the advice is never read', async () => {
    renderPage({ [LEAGUES_URL]: inventoryRow({ best_ball: true }), [LEAGUE_URL]: new Promise(() => {}) });
    expect(await screen.findByTestId('best-ball-notice')).toBeInTheDocument();
    await screen.findByText('Josh Allen');
    expect(screen.queryByTestId('start-sit-panel')).not.toBeInTheDocument();
    expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/api/team/lineup/advice'));
  });

  test('a draft still to come comes from the inventory row: the draft card shows and the strip does not', async () => {
    renderPage({ [LEAGUES_URL]: inventoryRow({ draft_status: 'pending' }), [LEAGUE_URL]: new Promise(() => {}) });
    expect(await screen.findByTestId('lineup-draft-in-progress')).toBeInTheDocument();
    expect(screen.queryByTestId('team-summary-strip')).not.toBeInTheDocument();
  });

  test('a failed inventory read says so and does not also say the viewer is in no league', async () => {
    const urls = baseUrls();
    apiClient.get.mockImplementation((url) => {
      if (url === LEAGUES_URL) return Promise.reject(new Error('boom'));
      if (url === LEAGUE_URL) return new Promise(() => {});
      return Promise.resolve(urls[url] ?? { data: [] });
    });
    renderWithProviders(<LineupPage />, { route: '/team?leagueId=1', path: '/team' });
    expect(await screen.findByTestId('leagues-error')).toBeInTheDocument();
    expect(screen.queryByTestId('lineup-no-leagues')).toBeNull();
  });
});

test('the Forecast prints the season lines the advice payload carries (QA P1-2)', async () => {
  renderPage(withEntries([qb(), rb(), wr(), benchWr()], {
    [ADVICE_URL]: {
      data: adviceBody({
        pointsLeft: { total: 38.6, rank: 4, teams: 12 },
        overrideRecord: { hits: 3, misses: 2 },
        calledShotRecord: { hits: 2, resolved: 3, streak: 1 },
      }),
    },
  }));
  expect(await screen.findByTestId('points-left-line')).toHaveTextContent('Left on the bench this season: 38.6 (4th fewest of 12)');
  expect(screen.getByTestId('forecast-record-line')).toHaveTextContent('You vs the Forecast: 3-2');
  expect(screen.getByTestId('called-record-line')).toHaveTextContent('Called shots this season: 2 of 3 · streak 1');
});

test('multi-seat slots say which seat is empty (QA P3)', async () => {
  liveGameRows = [inProgress()];
  renderPage({
    ...withEntries([qb(), rb(), wr(), outBench()]),
    [LINEUP_URL]: {
      data: lineupBody({
        body: {
          rosterSlots: [...ROSTER_SLOTS.slice(0, 2), { key: 'WR', count: 2, eligiblePositions: ['WR'] }],
          entries: [qb(), rb(), wr(), outBench()],
        },
      }),
    },
  });
  const note = await screen.findByTestId('lineup-note');
  expect(note).toHaveTextContent('WR 2 is empty');
  expect(screen.getByTestId('slot-row-WR-1')).toContainElement(note);
});

describe('QA round 2 (wave 3)', () => {
  // N2: useResource reports loading=false for the commit before its effect starts the read; the error row must not
  // flash on a normal load. A MutationObserver sees any node that mounts and leaves between two awaits.
  test('the league error row never mounts during a normal load', async () => {
    const seen = [];
    const observer = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => {
        if (node.nodeType === 1 && (node.matches?.('[data-testid="league-error"]') || node.querySelector?.('[data-testid="league-error"]'))) seen.push(node);
      }));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
      await screen.findByText('Josh Allen');
      await screen.findByTestId("strip-advice");
    } finally {
      observer.disconnect();
    }
    expect(seen).toHaveLength(0);
    expect(screen.queryByTestId('league-error')).toBeNull();
  });

  // N4: after a Dismiss the Advice tile counts and sums the moves the plan line names.
  test('the Advice tile follows a Dismiss: it counts and sums the suggestions still showing', async () => {
    const user = userEvent.setup();
    const second = adviceSuggestion({
      slot: 'RB',
      gain: 4,
      current: { playerId: 2, name: 'Derrick King', projection: 8, opponent: 'CIN', distribution: { p10: 3, p90: 13 } },
      suggested: { playerId: 10, name: 'Bench Guy', projection: 12, opponent: 'NYJ', distribution: { p10: 6, p90: 18 } },
    });
    const first = adviceSuggestion({
      slot: 'WR',
      gain: 10.1,
      current: { playerId: 30, name: 'Out Guy', projection: 0, opponent: 'JAX', startVerdict: { outcome: 'unavailable', reason: 'out' }, distribution: { p10: 0, p90: 0 } },
      suggested: { playerId: 11, name: 'Other Guy', projection: 10.1, opponent: 'PHI', distribution: { p10: 3, p90: 19 } },
    });
    renderPage(withEntries([qb(), rb(), outWr(), benchWr()], {
      [ADVICE_URL]: {
        data: adviceBody({
          projectedTotal: 90,
          optimalTotal: 104.1,
          suggestions: [first, second],
          movePlan: [
            { playerId: 30, fromSlot: 'WR', toSlot: 'BENCH' }, { playerId: 11, fromSlot: 'BENCH', toSlot: 'WR' },
            { playerId: 2, fromSlot: 'RB', toSlot: 'BENCH' }, { playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' },
          ],
        }),
      },
    }));
    await screen.findByTestId('start-sit-apply');
    expect(screen.getByTestId('strip-advice')).toHaveTextContent('+14.1 pts · 2 swaps');
    expect(screen.getByTestId('start-sit-plan-line')).toHaveTextContent('Two moves');
    await user.click(screen.getAllByTestId('suggestion-dismiss')[0]);
    await waitFor(() => expect(screen.getByTestId('strip-advice')).toHaveTextContent('+4.0 pts · 1 swap'));
    expect(screen.getByTestId('start-sit-plan-line')).toHaveTextContent('Start Bench Guy for Derrick King · +4.0 pts');
  });

  // A Dismiss on one week does not carry into the next: the tile counts the new week's suggestions whole.
  test('a Dismiss on one week does not shrink the Advice tile on the next', async () => {
    const user = userEvent.setup();
    const dismissed = adviceSuggestion({
      slot: 'WR',
      gain: 10.1,
      current: { playerId: 30, name: 'Out Guy', projection: 0, opponent: 'JAX', startVerdict: { outcome: 'unavailable', reason: 'out' }, distribution: { p10: 0, p90: 0 } },
      suggested: { playerId: 11, name: 'Other Guy', projection: 10.1, opponent: 'PHI', distribution: { p10: 3, p90: 19 } },
    });
    const kept = adviceSuggestion({ slot: 'RB', gain: 4 });
    const nextWeekFirst = adviceSuggestion({
      slot: 'RB',
      gain: 6,
      current: { playerId: 2, name: 'Derrick King', projection: 8, opponent: 'CIN', distribution: { p10: 3, p90: 13 } },
      suggested: { playerId: 12, name: 'Third Guy', projection: 14, opponent: 'DAL', distribution: { p10: 6, p90: 18 } },
    });
    renderPage(withEntries([qb(), rb(), outWr(), benchWr()], {
      [ADVICE_URL]: { data: adviceBody({ projectedTotal: 90, optimalTotal: 104.1, suggestions: [dismissed, kept] }) },
      [`${LINEUP_URL}&week=5`]: { data: lineupBody({ body: { week: 5, entries: [qb(), rb(), outWr(), benchWr()] } }) },
      '/api/team/lineup/advice?leagueId=1&week=5': { data: adviceBody({ week: 5, projectedTotal: 90, optimalTotal: 100, suggestions: [nextWeekFirst, kept] }) },
      '/api/league/1/matchups?week=5': { data: [matchupRow({ week: 5 })] },
    }));
    await screen.findAllByTestId('suggestion-card');
    await user.click(screen.getAllByTestId('suggestion-dismiss')[0]);
    await waitFor(() => expect(screen.getByTestId('strip-advice')).toHaveTextContent('+4.0 pts · 1 swap'));

    await user.click(screen.getByRole('button', { name: 'Next week' }));

    await waitFor(() => expect(screen.getByTestId('strip-advice')).toHaveTextContent('+10.0 pts · 2 swaps'));
    expect(screen.getAllByTestId('suggestion-card')).toHaveLength(2);
  });

  // #3182: with nothing dismissed the Forecast reports null, and the tile must read the plan's gain (the summed suggestion
  // gains), not the server totals' difference: here 120 - 90 = 30 while the gains sum to 14.1.
  test('with none dismissed the tile and the plan line read the plan gain, not the server totals (#3182)', async () => {
    const first = adviceSuggestion({
      slot: 'WR',
      gain: 10.1,
      current: { playerId: 30, name: 'Out Guy', projection: 0, opponent: 'JAX', startVerdict: { outcome: 'unavailable', reason: 'out' }, distribution: { p10: 0, p90: 0 } },
      suggested: { playerId: 11, name: 'Other Guy', projection: 10.1, opponent: 'PHI', distribution: { p10: 3, p90: 19 } },
    });
    const second = adviceSuggestion({ slot: 'RB', gain: 4 });
    renderPage(withEntries([qb(), rb(), outWr(), benchWr()], {
      [ADVICE_URL]: {
        data: adviceBody({
          projectedTotal: 90,
          optimalTotal: 120,
          suggestions: [first, second],
          movePlan: [
            { playerId: 30, fromSlot: 'WR', toSlot: 'BENCH' }, { playerId: 11, fromSlot: 'BENCH', toSlot: 'WR' },
            { playerId: 2, fromSlot: 'RB', toSlot: 'BENCH' }, { playerId: 10, fromSlot: 'BENCH', toSlot: 'RB' },
          ],
        }),
      },
    }));
    await screen.findByTestId('start-sit-apply');
    expect(screen.getByTestId('strip-advice')).toHaveTextContent('+14.1 pts · 2 swaps');
    expect(screen.getByTestId('start-sit-plan-line')).toHaveTextContent('+14.1 pts');
  });

  // #3182: the page no longer hands the Ledger the lineup, which the Ledger never read.
  test('the page hands the Ledger no lineup prop (#3182)', async () => {
    mockLedgerProps.length = 0;
    renderPage(withEntries([qb(), rb(), wr(), benchWr()]));
    await screen.findByText('Josh Allen');
    expect(mockLedgerProps.length).toBeGreaterThan(0);
    mockLedgerProps.forEach((props) => expect(Object.keys(props)).not.toContain('lineup'));
  });
});

// #3328: a locked League (the commissioner's Roster lock) disables every Ledger Drop and the card's Drop,
// banners the lock above the Ledger, and leaves swaps open.
const LOCKED_COPY = 'Transactions locked by your commissioner';
const lockedUrls = () => ({
  [LEAGUES_URL]: leaguesListResponse({ transactions_locked: true }),
  [LEAGUE_URL]: leagueResponse({ transactions_locked: true }),
});

test('a locked League disables every shown Drop with the lock copy, banners it, and a swap still saves (#3328 case D)', async () => {
  const user = userEvent.setup();
  apiClient.put.mockResolvedValue({ data: {} });
  renderPage(lockedUrls());

  const banner = await screen.findByTestId('transactions-locked-banner');
  expect(banner).toHaveAttribute('role', 'status');
  expect(banner).toHaveTextContent(LOCKED_COPY);
  expect(banner.textContent).toBe(LOCKED_COPY);

  const drops = await screen.findAllByRole('button', { name: /^Drop / });
  expect(drops.length).toBeGreaterThan(0);
  drops.forEach((drop) => {
    expect(drop).toBeDisabled();
    expect(drop).toHaveAccessibleDescription(LOCKED_COPY);
  });

  await user.click(await screen.findByTestId('slot-row-BENCH-10-select'));
  await user.click(screen.getByTestId('slot-row-WR-0-select'));
  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/team/lineup', {
      leagueId: 1,
      week: 4,
      moves: [{ playerId: 10, slot: 'WR' }],
    })
  );
});

// #3569: the viewer's own Team locked (the League open) disables the same Drops, described by the Team's sentence.
const TEAM_LOCKED_COPY = 'Transactions locked for your team by your commissioner';

test('a locked Team disables every shown Drop with the Team copy, and banners it (#3569)', async () => {
  const teamLocked = leagueResponse();
  teamLocked.data.teams[0].locked = true;
  renderPage({ [LEAGUE_URL]: teamLocked });

  const banner = await screen.findByTestId('transactions-locked-banner');
  expect(banner.textContent).toBe(TEAM_LOCKED_COPY);

  const drops = await screen.findAllByRole('button', { name: /^Drop / });
  expect(drops.length).toBeGreaterThan(0);
  drops.forEach((drop) => {
    expect(drop).toBeDisabled();
    expect(drop).toHaveAccessibleDescription(TEAM_LOCKED_COPY);
  });
});

// #3569: before the League read lands, the list row's my_team_locked answers for the viewer's Team.
test('a locked Team in the list row answers before the League read lands (#3569)', async () => {
  renderPage({ [LEAGUES_URL]: leaguesListResponse({ my_team_locked: true }), [LEAGUE_URL]: { pending: true } });

  const banner = await screen.findByTestId('transactions-locked-banner');
  expect(banner.textContent).toBe(TEAM_LOCKED_COPY);
});

test('an unlocked League keeps every Ledger Drop live and shows no lock banner (#3328 case E)', async () => {
  renderPage();
  const drops = await screen.findAllByRole('button', { name: /^Drop / });
  expect(drops.length).toBeGreaterThan(0);
  drops.forEach((drop) => expect(drop).toBeEnabled());
  expect(screen.queryByTestId('transactions-locked-banner')).toBeNull();
});

test('the Decision card opened from a row on a locked League has its Drop disabled (#3328 case F)', async () => {
  const user = userEvent.setup();
  renderPage(lockedUrls());
  await user.click(await screen.findByRole('button', { name: 'Josh Allen' }));
  const card = await screen.findByTestId('decision-card');
  expect(await within(card).findByTestId('decision-card-drop')).toBeDisabled();
});
