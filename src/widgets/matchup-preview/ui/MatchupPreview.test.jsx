import React from 'react';
import { act, screen, within } from '@testing-library/react';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import apiClient from '../../../api/apiClient';
import { mockGetByUrl } from '../../../test-utils/mockGetByUrl';
import { invalidate } from '../../../lib/resourceCache';
import MatchupPreview from '../index';

// The footer's matchup read is not named by these tests; the old local copy rejected it as unexpected, and it still does.
const UNNAMED_GETS = { '/api/league/1/matchups/55': { reject: new Error('matchup 55 not read by this test') } };
const mockNamed = (map) => mockGetByUrl({ ...UNNAMED_GETS, ...map });

// The week's list opens the League's score feed (useWeekMatchups) through the app's socket factory.
// Every socket is kept here, so a case fires a scores:updated event on the one it opened.
let sockets;
const fakeSocket = () => {
  const handlers = {};
  return {
    emit: jest.fn(),
    on: jest.fn((event, cb) => { handlers[event] = cb; }),
    io: { on: jest.fn(), off: jest.fn() },
    disconnect: jest.fn(),
    fire: (event, payload) => act(() => { handlers[event]?.(payload); }),
  };
};
beforeEach(() => {
  sockets = [];
  window.__ENDZONE_TEST_SOCKET_FACTORY__ = () => {
    const socket = fakeSocket();
    sockets.push(socket);
    return socket;
  };
});
afterEach(() => {
  delete window.__ENDZONE_TEST_SOCKET_FACTORY__;
});

/**
 * matchup-preview slice tests (T6). The composition assertions the page owns
 * (the chained read's gating, the skeleton/error/empty branches, the two link
 * targets) stay in LeagueDashboardPage.test.jsx; what lives here is what only
 * this slice can answer: which reads a started week is allowed to issue, what
 * the card shows once the game is on, and its own control geometry.
 *
 * The widget reads the league through the shared apiClient (useLeague ->
 * useResource) and its own two endpoints through useEndpoint, so the whole
 * client is mocked and every GET is answered by the shared URL-keyed
 * mockGetByUrl, the same seam the page test uses.
 */
jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

beforeEach(() => {
  // The league read is a shared cached resource (ADR 0004) and is module state
  // that outlives a test, so it is cleared whole rather than per key.
  invalidate(undefined, { reload: false });
});

afterEach(() => {
  jest.clearAllMocks();
});

// teamId 3 is the viewer (home), 7 the opponent. `teamName` is the canonical
// Team identity field (teamIdentity.js), kept distinct from the league name so
// a value assertion cannot pass off the league's name as a Team's.
const TEAMS = [
  { teamId: 3, id: 3, teamName: 'MyBallsHurts', avatar_url: null, avatar_static_url: null },
  { teamId: 7, id: 7, teamName: 'Terrific T', avatar_url: null, avatar_static_url: null },
];

const leagueResponse = (league = {}) => ({
  data: {
    viewerTeamId: 3,
    league: { id: 1, name: 'MinneApple', current_week: 1, ...league },
    teams: TEAMS,
  },
});

// One week-1 list row pairing the viewer against Team 7, plus one unrelated
// matchup so the pick is a real find. Scores ride as STRINGS on purpose:
// `home_score` is a NOT NULL decimal and node-postgres hands decimals back as
// strings, which is exactly what the score coercion exists for.
const row = (over = {}) => ({
  id: 55,
  week: 1,
  season: 2026,
  final: false,
  status: null,
  home_team_id: 3,
  away_team_id: 7,
  home_score: '0.0',
  away_score: '0.0',
  home_expected_final: null,
  away_expected_final: null,
  home_players_remaining: null,
  away_players_remaining: null,
  ...over,
});

const listOf = (viewerRow) => ({
  data: [viewerRow, row({ id: 56, home_team_id: 5, away_team_id: 9 })],
});

const LIST_URL = '/api/league/1/matchups?week=1';

// CONTEXT.md, League card: a finished Team's empty card says its season is over; a playoff bye keeps the copy.
test('a finished playoff Team with no matchup reads Your season is over', async () => {
  mockNamed({ '/api/league/1': leagueResponse({ viewerPlayoffGap: 'season_over' }), [LIST_URL]: { data: [] } });
  renderWithProviders(<MatchupPreview leagueId={1} />);
  expect(await screen.findByText('Your season is over')).toBeInTheDocument();
});

test('a playoff bye with no matchup keeps No matchup this week', async () => {
  mockNamed({ '/api/league/1': leagueResponse({ viewerPlayoffGap: 'playoff_bye' }), [LIST_URL]: { data: [] } });
  renderWithProviders(<MatchupPreview leagueId={1} />);
  expect(await screen.findByText('No matchup this week')).toBeInTheDocument();
});

const renderCard = (viewerRow, league = {}) => {
  mockNamed({ '/api/league/1': leagueResponse(league), [LIST_URL]: listOf(viewerRow) });
  return renderWithProviders(<MatchupPreview leagueId={1} />);
};

const detailCalls = () =>
  apiClient.get.mock.calls.filter(([url]) => /\/matchups\/\d+$/.test(url));

// An sx rule is neither laid out nor computed by jsdom, but emotion inserts
// every rule it generates into `document.styleSheets` under the element's
// generated class. This gathers one element's declarations, keyed by the media
// condition they sit under (`''` for the unconditional rule), so a responsive
// `sx` object can be read back: MUI compiles `{ xs, sm, md }` into
// `@media (min-width:0px)`, `(min-width:600px)` and `(min-width:900px)`.
const rulesUnder = (el, media = '') => {
  const cls = Array.from(el.classList).find((c) => c.startsWith('css-'));
  // Media text is compared with whitespace stripped: emotion writes
  // "(min-width:600px)" and cssom may hand it back spaced.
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

const viewerSide = () => screen.getByTestId('matchup-side-viewer');
const opponentSide = () => screen.getByTestId('matchup-side-opponent');

// --- the read a finished week must not pay for --------------------------------

// Red-tell (T6): dropping the `hasStarted !== true` clause from
// `detailCanAnswer` turns this case red and no other. A final week's Expected
// finals are null by design, which makes `listHasBothFinals` false, so without
// the status gate the card fires the matchup DETAIL route on every load - a
// route that opens a transaction and materializes both teams' lineups to hand
// back the same two nulls.
test('final week: no detail fetch', async () => {
  renderCard(
    row({ final: true, status: 'final', home_score: '128.4', away_score: '117.9' })
  );

  await screen.findByTestId('matchup-side-viewer');
  expect(detailCalls()).toHaveLength(0);
  // The list read itself still happens exactly once: the spine is not what the
  // gate removes.
  expect(apiClient.get.mock.calls.filter(([u]) => u === LIST_URL)).toHaveLength(1);

  // A final week has no projection and nobody left to play, so neither tile
  // renders; the score the list already carried is what the card shows.
  expect(within(viewerSide()).getByTestId('matchup-side-score')).toHaveTextContent('128.4');
  expect(screen.queryByTestId('matchup-expected-final')).not.toBeInTheDocument();
  expect(screen.queryByTestId('matchup-players-remaining')).not.toBeInTheDocument();
  expect(screen.queryByText('Not available')).not.toBeInTheDocument();
});

test('an unknown status keeps firing the detail fallback', async () => {
  mockNamed({
    '/api/league/1': leagueResponse(),
    [LIST_URL]: listOf(row({ status: null })),
    '/api/league/1/matchups/55': {
      data: {
        matchup: { id: 55, week: 1, season: 2026, home_team_id: 3, away_team_id: 7 },
        home: { teamId: 3, expectedFinal: 112.4 },
        away: { teamId: 7, expectedFinal: 118.9 },
      },
    },
  });
  renderWithProviders(<MatchupPreview leagueId={1} />);

  // `hasStarted` is null for an unknown status ("the server could not say" is
  // not "not started"), so the fallback must behave exactly as it did before
  // the gate existed.
  expect(await within(await screen.findByTestId('matchup-side-viewer')).findByText('112.4'))
    .toBeInTheDocument();
  expect(detailCalls()).toHaveLength(1);
});

// Red-tell: dropping the `hasStarted === false` gate on `kickoffLabel`
// (useMatchupPreview.js) turns this case red and no other - an unknown
// status asserts neither "not started" nor "started" (the board's
// `hasStarted === null` contract), so it must fall back to the caption even
// when the row happens to carry a kickoff, and must not wear the started
// row's status chip either.
test('an unknown status with first_kickoff_at still falls back to "Projections update daily"', async () => {
  renderCard(row({ status: null, first_kickoff_at: '2026-09-13T17:00:00.000Z' }));

  await screen.findByTestId('matchup-side-viewer');
  expect(screen.getByText('Projections update daily')).toBeInTheDocument();
  expect(screen.queryByTestId('matchup-preview-status')).not.toBeInTheDocument();
});

// --- once started -------------------------------------------------------------

const LIVE_ROW = row({
  status: 'live',
  home_score: '82.2',
  // No decimal point on the wire, so a card that prints the raw string reads
  // "77" where every other figure on it reads to a tenth.
  away_score: '77',
  home_expected_final: '110.5',
  away_expected_final: '123.9',
  home_players_remaining: 4,
  away_players_remaining: 6,
});

test('a live matchup shows the score in the display slot, to one decimal', async () => {
  renderCard(LIVE_ROW);

  await screen.findByTestId('matchup-side-viewer');
  expect(within(viewerSide()).getByTestId('matchup-side-score')).toHaveTextContent('82.2');
  expect(within(opponentSide()).getByTestId('matchup-side-score')).toHaveTextContent('77.0');
  // The projection is demoted, not dropped, and the dash is gone: a live card
  // showed two static projections and no score before T6.
  expect(within(viewerSide()).queryByText('Not available')).not.toBeInTheDocument();
  expect(detailCalls()).toHaveLength(0);
});

test('a live matchup demotes each projection to an Expected final line beside "{n} players remaining"', async () => {
  renderCard(LIVE_ROW);

  await screen.findByTestId('matchup-side-viewer');
  expect(within(viewerSide()).getByTestId('matchup-expected-final')).toHaveTextContent('Expected final 110.5');
  expect(within(opponentSide()).getByTestId('matchup-expected-final')).toHaveTextContent('Expected final 123.9');

  // Spec #2347 ruling 4: the sentence, never the "PMR" initialism.
  expect(within(viewerSide()).getByTestId('matchup-players-remaining')).toHaveTextContent('4 players remaining');
  expect(within(opponentSide()).getByTestId('matchup-players-remaining')).toHaveTextContent('6 players remaining');
  expect(screen.queryByText('PMR')).not.toBeInTheDocument();
});

// Red-tell (T6): feeding TwoSidedOdds a points ratio (82.2 / 159.2 = 52%) instead of
// the board's `winProbability` turns this case red. The bar's accessible name states both
// teams' shares as a "win probability" (#872), so a ratio there announces a probability
// the model never computed - and `projected.value` is a string, so the ratio
// arithmetic is NaN anyway.
test('the win probability bar is named from the board win probability, never a points ratio', async () => {
  renderCard(LIVE_ROW);

  await screen.findByTestId('matchup-side-viewer');
  // Expected finals 110.5 (viewer) against 123.9: a 13.4 deficit over the 24
  // point margin scale is a 36% viewer share, not the 52% the scores split.
  const block = screen.getByTestId('matchup-win-probability');
  expect(within(block).getByRole('img')).toHaveAccessibleName('MyBallsHurts 36%, Terrific T 64% win probability');
  expect(block).toHaveTextContent('MyBallsHurts 36%');
  expect(block).toHaveTextContent('Terrific T 64%');
});

test.each([
  ['live', 'LIVE', 'danger'],
  ['played', 'Awaiting final', 'warning'],
  ['final', 'Final', 'success'],
])('a %s matchup carries the status badge in the card header', async (status, label, variant) => {
  renderCard(row({ ...LIVE_ROW, status }));

  await screen.findByTestId('matchup-side-viewer');
  const badge = screen.getByTestId('matchup-preview-status');
  expect(badge).toHaveTextContent(label);
  expect(badge).toHaveAttribute('data-variant', variant);
  // The header's projection note is what the badge replaces.
  expect(screen.queryByText('Projections update daily')).not.toBeInTheDocument();
});

// --- before kickoff -----------------------------------------------------------

test('before kickoff the card keeps the projections and captions the margin', async () => {
  renderCard(
    row({ status: 'scheduled', home_expected_final: '110.5', away_expected_final: '104.0' })
  );

  await screen.findByTestId('matchup-side-viewer');
  expect(within(viewerSide()).getByText('110.5')).toBeInTheDocument();
  expect(within(viewerSide()).getByText('Proj')).toBeInTheDocument();
  expect(screen.getByTestId('matchup-projected-margin')).toHaveTextContent(
    'Projected margin · MyBallsHurts by 6.5'
  );
  // Nothing about the game itself is asserted before it starts. The header's
  // tail assertion here only holds because this fixture's row carries no
  // first_kickoff_at (the fallback caption path); a row that does carry one
  // wears the kickoff Badge instead, covered by the kickoff-tail tests below.
  expect(screen.queryByTestId('matchup-win-probability')).not.toBeInTheDocument();
  expect(screen.queryByTestId('matchup-side-score')).not.toBeInTheDocument();
  expect(screen.queryByTestId('matchup-preview-status')).not.toBeInTheDocument();
});

// --- the kickoff tail (#1102) ---------------------------------------------

// Red-tell: rendering the kickoff tail regardless of `hasStarted` turns the
// started-row case (further below) red and no other.
test('a not-started row with first_kickoff_at renders the kickoff Badge with weekday and time', async () => {
  renderCard(
    row({ status: 'scheduled', first_kickoff_at: '2026-09-13T17:00:00.000Z' })
  );

  await screen.findByTestId('matchup-side-viewer');
  const expected = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date('2026-09-13T17:00:00.000Z'));
  const badge = screen.getByTestId('matchup-preview-status');
  expect(badge).toHaveTextContent(`Kicks off ${expected}`);
  expect(badge).toHaveAttribute('data-variant', 'neutral');
  expect(screen.queryByText('Projections update daily')).not.toBeInTheDocument();
});

test('a not-started row without first_kickoff_at falls back to "Projections update daily"', async () => {
  renderCard(row({ status: 'scheduled', first_kickoff_at: null }));

  await screen.findByTestId('matchup-side-viewer');
  expect(screen.getByText('Projections update daily')).toBeInTheDocument();
  expect(screen.queryByTestId('matchup-preview-status')).not.toBeInTheDocument();
});

test('a started row renders the status chip and no kickoff text', async () => {
  renderCard(
    row({ ...LIVE_ROW, status: 'live', first_kickoff_at: '2026-09-13T17:00:00.000Z' })
  );

  await screen.findByTestId('matchup-side-viewer');
  const badge = screen.getByTestId('matchup-preview-status');
  expect(badge).toHaveTextContent('LIVE');
  expect(badge).not.toHaveTextContent(/Kicks off/);
  expect(screen.queryByText('Projections update daily')).not.toBeInTheDocument();
});

test('the stored preview Narrative sits under the pairing; nothing without it', async () => {
  const { unmount } = renderCard(
    row({ status: 'scheduled', narrative: 'MyBallsHurts holds a slim projected edge.' })
  );
  expect(await screen.findByTestId('matchup-preview-narrative')).toHaveTextContent(
    'MyBallsHurts holds a slim projected edge.'
  );
  unmount();
  invalidate(undefined, { reload: false });

  renderCard(row({ status: 'scheduled', narrative: null }));
  await screen.findByTestId('matchup-side-viewer');
  expect(screen.queryByTestId('matchup-preview-narrative')).not.toBeInTheDocument();
});

test('a level projection reads as even rather than "by 0.0"', async () => {
  renderCard(
    row({ status: 'scheduled', home_expected_final: '104.0', away_expected_final: '104.0' })
  );

  await screen.findByTestId('matchup-side-viewer');
  expect(screen.getByTestId('matchup-projected-margin')).toHaveTextContent(
    'Projected margin · Even'
  );
});

// --- geometry -----------------------------------------------------------------

// Red-tell (L2): putting the phone track back to a single column turns this case red. The phone is the width the
// block is for: the two scores have to sit side by side there so the card stays above the fold.
test('the versus block is two columns at every width, with side columns that may shrink', async () => {
  renderCard(row({ status: 'scheduled', home_expected_final: '110.5', away_expected_final: '104.0' }));

  await screen.findByTestId('matchup-side-viewer');
  const block = screen.getByTestId('matchup-versus');
  expect(rulesUnder(block)).toMatch(/grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  // No breakpoint override: nothing collapses to one column at any width.
  expect(rulesUnder(block, '(min-width:0px)')).not.toMatch(/grid-template-columns/);
  expect(rulesUnder(block, '(min-width:600px)')).not.toMatch(/grid-template-columns/);
});

test('a Team name breaks inside its column instead of widening the card', async () => {
  renderCard(row({ status: 'scheduled' }));

  await screen.findByTestId('matchup-side-viewer');
  const rules = rulesUnder(within(viewerSide()).getByText('MyBallsHurts'));
  expect(rules).toMatch(/overflow-wrap: anywhere/);
  expect(rules).not.toMatch(/white-space: nowrap/);
});

test('the loading skeleton carries the same tracks, so the card does not reflow', async () => {
  // The league has to land for the week-scoped list URL to exist at all; it is that list read the card
  // skeletons for.
  apiClient.get.mockImplementation((url) =>
    url === '/api/league/1' ? Promise.resolve(leagueResponse()) : new Promise(() => {})
  );
  renderWithProviders(<MatchupPreview leagueId={1} />);

  await screen.findAllByTestId('matchup-skeleton');
  const block = screen.getByTestId('matchup-versus');
  expect(rulesUnder(block)).toMatch(/grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
});

// The footer link is "Matchup" (RULINGS Critique 4 ruling 2), named for the pairing.
test('the footer link reads "Matchup" and is named for the pairing', async () => {
  renderCard(row({ status: 'scheduled' }));

  await screen.findByTestId('matchup-side-viewer');
  const link = screen.getByRole('link', { name: 'Matchup, MyBallsHurts against Terrific T' });
  expect(link).toHaveTextContent('Matchup');
  expect(link).toHaveAttribute('href', '/league/1/matchups/55');
  expect(screen.queryByRole('link', { name: 'Compare rosters' })).not.toBeInTheDocument();
});

// Red-tell (L4): restoring the Set Lineup button turns this case red. The
// lineup is one tap away on the My Team card and in Quick Actions, so the
// matchup footer carries Compare rosters alone.
test('the footer has the Matchup link and no Set Lineup button', async () => {
  renderCard(row({ status: 'scheduled' }));

  await screen.findByTestId('matchup-side-viewer');
  expect(screen.getByRole('link', { name: /^Matchup/ })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Set Lineup' })).not.toBeInTheDocument();
});

// Regression guard: a score event for the week moves the live score on the card, not only the week's rows.
test('a score event for the week moves the live score on the card', async () => {
  renderCard(LIVE_ROW);

  await screen.findByTestId('matchup-side-viewer');
  sockets[0].fire('scores:updated', { week: 1, scored: [{ matchupId: 55, homeScore: 90.5 }] });

  expect(within(viewerSide()).getByTestId('matchup-side-score')).toHaveTextContent('90.5');
});
