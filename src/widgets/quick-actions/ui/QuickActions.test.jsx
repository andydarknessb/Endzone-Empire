import React from 'react';
import { screen, within } from '@testing-library/react';
import renderWithProviders from '../../../test-utils/renderWithProviders';
import { mockGetByUrl } from '../../../test-utils/mockGetByUrl';
import { invalidate } from '../../../lib/resourceCache';
import QuickActions from '../index';

// The lineup read the tiles make (the current week, no week param); the old local copy answered it empty, and so does this one.
const UNNAMED_GETS = {
  '/api/team/lineup?leagueId=1': { data: [] },
};
const mockNamed = (map) => mockGetByUrl({ ...UNNAMED_GETS, ...map });

/**
 * quick-actions slice tests (T7; one column per group #1993). The page-level
 * composition assertions (which cards a league type renders, the group
 * counts, the Set Lineup recommendation round trip) stay in
 * LeagueDashboardPage.test.jsx; what lives here is what only this slice can
 * answer: the row/column layout its groups share, and the copy it prints for
 * a league whose server would refuse the move.
 *
 * Same seam as the sibling slices: the widget reads the league through the
 * shared apiClient (useLeague -> useResource) and its one extra read through
 * useEndpoint, so the whole client is mocked and every GET is answered by the
 * shared URL-keyed mockGetByUrl.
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

const ROSTER_URL = '/api/team/roster?leagueId=1';

const leagueResponse = (league = {}) => ({
  data: {
    viewerTeamId: 1,
    league: {
      id: 1,
      name: 'MinneApple',
      draft_status: 'complete',
      season_status: 'regular',
      current_week: 12,
      is_commissioner: false,
      ...league,
    },
    teams: [{ teamId: 1, id: 1, teamName: 'MyBallsHurts' }],
  },
});

// An empty roster with no `roster_slots` on the league yields no empty-slot
// count and no byes, so nothing in these fixtures is incidentally Recommended
// and the absence assertions below mean what they say.
const renderWidget = (league = {}) => {
  mockNamed({ '/api/league/1': leagueResponse(league), [ROSTER_URL]: { data: [] } });
  return renderWithProviders(<QuickActions leagueId={1} />);
};

// A responsive sx value (the row's breakpoint-scoped min-height) lands inside
// an `@media` rule whose CSSMediaRule carries no selectorText of its own. This
// flattens every rule emitted under the element's generated class across
// breakpoints, exactly as LeagueDashboardPage.test.jsx's `cssFor` does. It
// deliberately loses which breakpoint a declaration came from: use it to prove
// a value is emitted at all, not to prove where.
const cssFor = (el) => {
  const cls = Array.from(el.classList).find((c) => c.startsWith('css-'));
  let css = '';
  const visit = (rules) => {
    Array.from(rules).forEach((rule) => {
      if (rule.cssRules) { visit(rule.cssRules); return; }
      if (!rule.selectorText || !rule.selectorText.startsWith(`.${cls}`)) return;
      css += `${rule.style.cssText};`;
    });
  };
  Array.from(document.styleSheets).forEach((sheet) => visit(sheet.cssRules));
  return css;
};

const tile = (key) => screen.getByTestId(`quick-action-${key}`);

// --- rows -------------------------------------------------------------

test('the ten fantasy actions render as rows under their three h3 headings with hrefs and status copy', async () => {
  // Pre-draft, so a commissioner is offered Draft Settings as the tenth row and Set Lineup is not offered.
  renderWidget({ is_commissioner: true, draft_status: 'pending', season_status: 'pending' });
  await screen.findByTestId('quick-actions');

  expect(screen.getByRole('heading', { level: 3, name: 'Play · 3' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Moves · 2' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'League · 5' })).toBeInTheDocument();
  expect(screen.getAllByRole('link')).toHaveLength(10);

  const expectedRoutes = {
    draft: /\/league\/1\/draft$/,
    'game-center': /\/league\/1\/game-center$/,
    pickem: /\/league\/1\/pickem$/,
    waivers: /\/league\/1\/waivers$/,
    trades: /\/league\/1\/trades$/,
    activity: /\/league\/1\/activity$/,
    'power-rankings': /\/league\/1\/power-rankings$/,
    history: /\/league\/1\/history$/,
    rules: /\/league\/1\/rules$/,
    'draft-settings': /\/league\/1\/draft-settings$/,
  };
  Object.entries(expectedRoutes).forEach(([key, route]) => {
    expect(tile(key).getAttribute('href')).toMatch(route);
  });

  expect(within(tile('draft')).getByText('Draft has not started yet')).toBeInTheDocument();
  expect(within(tile('waivers')).getByText('Claim free agents and place bids')).toBeInTheDocument();
  expect(within(tile('activity')).getByText('Recent roster and league moves')).toBeInTheDocument();
});

// --- Draft Settings is a draft-time card (#1981 L11) ---------------------------

test.each([
  ['pre-draft', { draft_status: 'pending', season_status: 'pending' }],
  ['drafting', { draft_status: 'active', season_status: 'regular' }],
])('a commissioner is offered Draft Settings %s', async (_phase, league) => {
  renderWidget({ is_commissioner: true, ...league });
  await screen.findByTestId('quick-actions');

  expect(tile('draft-settings')).toBeInTheDocument();
});

test.each([
  ['in season', { draft_status: 'complete', season_status: 'regular' }],
  ['in the playoffs', { draft_status: 'complete', season_status: 'playoffs' }],
  ['complete', { draft_status: 'complete', season_status: 'complete' }],
])('a commissioner is not offered Draft Settings %s', async (_phase, league) => {
  renderWidget({ is_commissioner: true, ...league });
  await screen.findByTestId('quick-actions');

  expect(screen.queryByTestId('quick-action-draft-settings')).not.toBeInTheDocument();
});

test('the Recommended Badge sits on the recommended row only', async () => {
  renderWidget({ draft_status: 'active', season_status: 'regular' });
  await screen.findByTestId('quick-actions');

  expect(within(tile('draft')).getByText('Recommended')).toBeInTheDocument();
  ['game-center', 'pickem', 'waivers', 'trades', 'activity', 'power-rankings', 'history', 'rules'].forEach(
    (key) => {
      expect(within(tile(key)).queryByText('Recommended')).not.toBeInTheDocument();
    }
  );
});

test('a tile is a Play-blue link with a pixel pictogram, the destination and its status, and no filled foot', async () => {
  renderWidget();
  await screen.findByTestId('quick-actions');

  const waivers = tile('waivers');
  expect(waivers.tagName).toBe('A');
  const css = cssFor(waivers);
  expect(css).toMatch(/background-color:\s*var\(--ps-play\)/);
  expect(css).toMatch(/border:\s*2px solid var\(--ps-play-ink\)/);
  expect(css).toMatch(/min-height:\s*44px/);
  // The pictogram sits in its own plate, a decorative svg.
  // eslint-disable-next-line testing-library/no-node-access
  expect(within(screen.getByTestId('quick-action-plate-waivers')).queryByRole('img')).toBeNull();
  // eslint-disable-next-line testing-library/no-node-access
  expect(screen.getByTestId('quick-action-plate-waivers').querySelector('svg')).not.toBeNull();
  // Only the lead play in Your move is filled, and nothing here wears the cursor.
  // eslint-disable-next-line testing-library/no-node-access
  const root = screen.getByTestId('quick-actions');
  // eslint-disable-next-line testing-library/no-node-access
  expect(root.querySelector('[data-filled="true"]')).toBeNull();
  // eslint-disable-next-line testing-library/no-node-access
  expect(root.querySelector('.cursor')).toBeNull();
  // The frame is the tertiary tier: a Pixel 16 heading on a 2px edge.
  expect(screen.getByRole('heading', { level: 2, name: 'Playbook' })).toBeInTheDocument();
  expect(cssFor(root)).toMatch(/border:\s*2px solid var\(--ps-frame-2\)/);
});

test('omit drops the tiles the page already shows elsewhere, and a group that empties goes with them', async () => {
  mockNamed({ '/api/league/1': leagueResponse(), [ROSTER_URL]: { data: [] } });
  renderWithProviders(<QuickActions leagueId={1} omit={['lineup', 'waivers', 'trades', 'game-center', 'activity']} />);
  await screen.findByTestId('quick-actions');

  ['lineup', 'waivers', 'trades', 'game-center', 'activity'].forEach((key) => {
    expect(screen.queryByTestId(`quick-action-${key}`)).not.toBeInTheDocument();
  });
  // Moves held only Waivers and Trades.
  expect(screen.queryByTestId('quick-actions-group-moves')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Play · 2' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'League · 3' })).toBeInTheDocument();
  expect(cssFor(screen.getByTestId('quick-actions-body'))).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
});

test('the row variant is one line of links, then the page\'s own trailing links', async () => {
  mockNamed({ '/api/league/1': leagueResponse(), [ROSTER_URL]: { data: [] } });
  renderWithProviders(
    <QuickActions
      leagueId={1}
      variant="row"
      omit={['draft', 'lineup', 'game-center', 'pickem', 'waivers', 'trades', 'activity']}
      trailing={[{ key: 'trophies', label: 'Trophy case (6)', to: '/league/1/trophies' }]}
    />
  );

  const nav = await screen.findByRole('navigation', { name: 'Playbook' });
  expect(nav).toHaveTextContent('Playbook');
  expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Power Rankings', 'History', 'League Rules', 'Trophy case (6)',
  ]);
  expect(within(nav).getByRole('link', { name: 'Trophy case (6)' })).toHaveAttribute('href', '/league/1/trophies');
  expect(within(nav).getByRole('link', { name: 'Power Rankings' })).toHaveAttribute('href', '/league/1/power-rankings');
  // No tiles, no group headings.
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});

// The League pages row on the dashboard is this variant with its own name, testId and groups.
test('the row variant takes its name, testId and only-groups, and a null lead drops the leading label', async () => {
  mockNamed({ '/api/league/1': leagueResponse(), [ROSTER_URL]: { data: [] } });
  renderWithProviders(
    <QuickActions
      leagueId={1}
      variant="row"
      name="League pages"
      lead={null}
      only={['Play', 'Moves']}
      omit={['draft']}
      testId="quick-actions-pages"
    />
  );

  const nav = await screen.findByRole('navigation', { name: 'League pages' });
  expect(nav).toBe(screen.getByTestId('quick-actions-pages'));
  const labels = within(nav).getAllByRole('link').map((link) => link.textContent);
  expect(labels).toEqual(expect.arrayContaining(['Set Lineup', 'Waivers']));
  ['Power Rankings', 'History', 'League Rules'].forEach((label) => {
    expect(labels).not.toContain(label);
  });
  expect(nav.textContent).not.toMatch(/League pages/);
  expect(screen.queryByRole('navigation', { name: 'Playbook' })).not.toBeInTheDocument();
});

test('the row variant leads with its name when no lead is passed', async () => {
  mockNamed({ '/api/league/1': leagueResponse(), [ROSTER_URL]: { data: [] } });
  renderWithProviders(<QuickActions leagueId={1} variant="row" name="League pages" />);

  expect(await screen.findByRole('navigation', { name: 'League pages' })).toHaveTextContent(/^League pages/);
});

test('the row variant prints a lead that is passed in place of its name', async () => {
  mockNamed({ '/api/league/1': leagueResponse(), [ROSTER_URL]: { data: [] } });
  renderWithProviders(<QuickActions leagueId={1} variant="row" name="League pages" lead="Jump to" />);

  expect(await screen.findByRole('navigation', { name: 'League pages' })).toHaveTextContent(/^Jump to/);
});

// --- columns ----------------------------------------------------------

// Red-tell (#1993): the card spans the dashboard's full width now, so each group
// is its own column at md and up. Putting two groups back in one column (the
// old Play-over-Moves stack) turns the first case red; a track count that does
// not follow the group count turns the second red.
test('the desktop body is one column per group, Play then Moves then League', async () => {
  renderWidget();
  await screen.findByTestId('quick-actions');

  const body = screen.getByTestId('quick-actions-body');
  expect(cssFor(body)).toMatch(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  expect(
    within(body).getAllByRole('heading', { level: 3 }).map((h) => h.textContent.split(' · ')[0])
  ).toEqual(['Play', 'Moves', 'League']);
  ['play', 'moves', 'league'].forEach((group) => {
    // A direct child of the grid, not wrapped in a shared column.
    // eslint-disable-next-line testing-library/no-node-access
    expect(screen.getByTestId(`quick-actions-group-${group}`).parentElement).toBe(body);
  });
});

test("a pick'em-only trim drops the fantasy rows and the Moves column, leaving two columns", async () => {
  renderWidget({ pickem_only: true, season_status: 'regular', current_week: 6 });
  await screen.findByTestId('quick-actions');

  expect(screen.getByRole('heading', { level: 3, name: 'Play · 1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'League · 3' })).toBeInTheDocument();
  expect(screen.queryByText(/^Moves ·/)).not.toBeInTheDocument();
  ['draft', 'lineup', 'game-center', 'waivers', 'trades', 'power-rankings', 'draft-settings'].forEach((key) => {
    expect(screen.queryByTestId(`quick-action-${key}`)).not.toBeInTheDocument();
  });
  expect(screen.getByTestId('quick-action-pickem')).toBeInTheDocument();

  const body = screen.getByTestId('quick-actions-body');
  expect(cssFor(body)).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  /* eslint-disable testing-library/no-node-access */
  expect(screen.getByTestId('quick-actions-group-play').parentElement).toBe(body);
  expect(screen.getByTestId('quick-actions-group-league').parentElement).toBe(body);
  /* eslint-enable testing-library/no-node-access */
});

// --- state-aware copy -----------------------------------------------------

test('a locked league names the lock on Waivers and on Trades', async () => {
  // `transactions_locked` is what waiver.service.js:143/177 and
  // trade.service.js:82 answer 409 on, so both cards state it rather than
  // inviting the refusal.
  renderWidget({ transactions_locked: true, trade_deadline_week: 14 });
  await screen.findByTestId('quick-actions');

  expect(
    within(tile('waivers')).getByText('Transactions locked by your commissioner')
  ).toBeInTheDocument();
  expect(
    within(tile('trades')).getByText('Transactions locked by your commissioner')
  ).toBeInTheDocument();
  // The lock is checked BEFORE the deadline on the server, and week 12 is
  // inside a week-14 deadline anyway, so neither card mentions a deadline.
  expect(within(tile('trades')).queryByText(/deadline/i)).not.toBeInTheDocument();
  // A card naming a refusal must never also be the thing the page points at.
  expect(within(tile('waivers')).queryByText('Recommended')).not.toBeInTheDocument();
  expect(within(tile('trades')).queryByText('Recommended')).not.toBeInTheDocument();
});

// #3569: a locked Team (the viewer's own, the League open) names its own sentence on Waivers and on Trades.
test('a locked Team names its lock on Waivers and on Trades (#3569)', async () => {
  const teamLocked = leagueResponse({ trade_deadline_week: 14 });
  teamLocked.data.teams[0].locked = true;
  mockNamed({ '/api/league/1': teamLocked, [ROSTER_URL]: { data: [] } });
  renderWithProviders(<QuickActions leagueId={1} />);
  await screen.findByTestId('quick-actions');

  expect(
    within(tile('waivers')).getByText('Transactions locked for your team by your commissioner')
  ).toBeInTheDocument();
  expect(
    within(tile('trades')).getByText('Transactions locked for your team by your commissioner')
  ).toBeInTheDocument();
});

test('a past deadline names the week on Trades and leaves Waivers alone', async () => {
  renderWidget({ current_week: 12, trade_deadline_week: 11 });
  await screen.findByTestId('quick-actions');

  expect(within(tile('trades')).getByText('Trade deadline passed · week 11')).toBeInTheDocument();
  // Waivers are gated on the lock alone; the trade deadline says nothing about
  // them and the card keeps its plain copy.
  expect(within(tile('waivers')).getByText('Claim free agents and place bids')).toBeInTheDocument();
  expect(within(tile('trades')).queryByText('Recommended')).not.toBeInTheDocument();
});

test('the lock wins over the deadline, matching the order the server refuses in', async () => {
  renderWidget({ current_week: 12, trade_deadline_week: 11, transactions_locked: true });
  await screen.findByTestId('quick-actions');

  expect(
    within(tile('trades')).getByText('Transactions locked by your commissioner')
  ).toBeInTheDocument();
  expect(within(tile('trades')).queryByText(/Trade deadline passed/)).not.toBeInTheDocument();
});

test('a null deadline is no deadline, not week 0', async () => {
  // `trade_deadline_week` is nullable and null means "no deadline at all". The
  // guard has to be explicit: `Number(null)` is 0, and every week is past 0.
  renderWidget({ current_week: 12, trade_deadline_week: null });
  await screen.findByTestId('quick-actions');

  expect(within(tile('trades')).getByText('Propose and review trades')).toBeInTheDocument();
  expect(within(tile('trades')).queryByText(/deadline/i)).not.toBeInTheDocument();
});

test('the deadline week itself is still an open week', async () => {
  // The server compares with a strict `>` (trade.service.js:59), so a trade in
  // week 11 of a week-11 deadline is accepted and the card must not refuse it.
  renderWidget({ current_week: 11, trade_deadline_week: 11 });
  await screen.findByTestId('quick-actions');

  expect(within(tile('trades')).getByText('Propose and review trades')).toBeInTheDocument();
  expect(within(tile('trades')).queryByText(/Trade deadline passed/)).not.toBeInTheDocument();
});

// --- Set Lineup before the season (#1979 L25) -----------------------------------

// Before the draft the roster is empty and there is no lineup to set, so the tile is not shown at all.
const STANDARD_SLOTS = [
  { key: 'QB', count: 1 },
  { key: 'RB', count: 2 },
  { key: 'WR', count: 2 },
];
const LINEUP_URL = '/api/team/lineup?leagueId=1';
const emptyLineup = (week) => ({ data: { week, season: 2026, teamId: 1, entries: [] } });

test.each([
  ['pre-draft', { draft_status: 'pending', season_status: 'pending' }],
  ['drafting', { draft_status: 'active', season_status: 'regular' }],
])('a %s league renders no Set Lineup tile', async (_phase, league) => {
  mockNamed({
    '/api/league/1': leagueResponse({ ...league, current_week: 1, roster_slots: STANDARD_SLOTS }),
    [LINEUP_URL]: emptyLineup(1),
  });
  renderWithProviders(<QuickActions leagueId={1} />);
  await screen.findByTestId('quick-actions');
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(screen.queryByTestId('quick-action-lineup')).not.toBeInTheDocument();
  expect(screen.queryByText('Set Lineup')).not.toBeInTheDocument();
  expect(screen.queryByText('Lineups open after the draft')).not.toBeInTheDocument();
});

test('in season the Set Lineup tile renders', async () => {
  renderWidget();
  await screen.findByTestId('quick-actions');

  expect(screen.getByText('Set Lineup')).toBeInTheDocument();
  expect(tile('lineup').getAttribute('href')).toMatch(/\/league\/1\/lineup$/);
});

test('in season an empty starting slot is still recommended with its count', async () => {
  mockNamed({
    '/api/league/1': leagueResponse({ current_week: 3, roster_slots: STANDARD_SLOTS }),
    [LINEUP_URL]: emptyLineup(3),
  });
  renderWithProviders(<QuickActions leagueId={1} />);
  await screen.findByTestId('quick-actions');

  expect(await within(tile('lineup')).findByText('Recommended')).toBeInTheDocument();
  expect(within(tile('lineup')).getByText('5 empty starting slots')).toBeInTheDocument();
});

// Red-tell (#2932): removing the phase limit from any of the five in-season cards
// turns this case red, since a finished season has nothing they can do.
test('a completed season renders Draft Room and none of the five in-season cards', async () => {
  mockNamed({
    '/api/league/1': leagueResponse({
      draft_status: 'complete',
      season_status: 'complete',
      current_week: 18,
      roster_slots: STANDARD_SLOTS,
    }),
    [LINEUP_URL]: emptyLineup(18),
  });
  renderWithProviders(<QuickActions leagueId={1} />);
  await screen.findByTestId('quick-actions');

  expect(within(tile('draft')).getByText('Draft complete · review the board')).toBeInTheDocument();
  ['lineup', 'game-center', 'pickem', 'waivers', 'trades'].forEach((key) => {
    expect(screen.queryByTestId(`quick-action-${key}`)).not.toBeInTheDocument();
  });
  expect(screen.queryByTestId('quick-actions-group-moves')).not.toBeInTheDocument();
});

// --- Pick'em is never a recommendation (#2932) ------------------------------

test("a pick'em-only league in season shows Pick'em with no Recommended badge", async () => {
  renderWidget({ pickem_only: true, season_status: 'regular', current_week: 6 });
  await screen.findByTestId('quick-actions');

  expect(within(tile('pickem')).getByText('Week 6 picks lock at kickoff')).toBeInTheDocument();
  expect(within(tile('pickem')).queryByText('Recommended')).not.toBeInTheDocument();
});

// --- Bracket (spec #3417): the playoffs and complete phases only ---------------

// Red-tell: removing the Bracket entry turns the presence cases red; removing its phases turns the regular-season case red.
test.each([
  ['in the playoffs', { draft_status: 'complete', season_status: 'playoffs' }],
  ['complete', { draft_status: 'complete', season_status: 'complete' }],
])('a fantasy League %s lists Bracket, linking to its bracket', async (_phase, league) => {
  renderWidget(league);
  await screen.findByTestId('quick-actions');

  expect(tile('bracket')).toHaveTextContent('Bracket');
  expect(tile('bracket').getAttribute('href')).toMatch(/\/league\/1\/bracket$/);
  // eslint-disable-next-line testing-library/no-node-access
  expect(screen.getByTestId('quick-action-plate-bracket').querySelector('svg')).not.toBeNull();
});

test.each([
  ['in the regular season', { draft_status: 'complete', season_status: 'regular' }],
  // Complete, so the phase filter passes and fantasyOnly is the only guard left: deleting it turns this red.
  ["a pick'em-only league", { pickem_only: true, season_status: 'complete' }],
])('a League %s does not list Bracket', async (_phase, league) => {
  renderWidget(league);
  await screen.findByTestId('quick-actions');

  expect(screen.queryByTestId('quick-action-bracket')).not.toBeInTheDocument();
});
