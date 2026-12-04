import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { loose, mockGetByUrl } from '../../test-utils/mockGetByUrl';
import { SnackbarProvider } from '../Snackbar/SnackbarProvider';
import CommissionerTools, { clearCommissionerDrafts } from './CommissionerTools';
// Imported the way templates.parity.test.js reads the server leaf: rosterSlots
// is a pure value module with no load-time require, so jsdom can pull it in
// without dragging the pg pool into the bundle. This is the authority the
// Standard template's rendered rows are pinned to below.
import { DEFAULT_ROSTER_SLOTS as SERVER_DEFAULT_ROSTER_SLOTS } from '../../../server/services/rosterSlots';
import { findToast } from '../../test-utils/toast';

// Reads the tests here never name. The old local copy answered each one empty, so it still does.
const UNNAMED_GETS = {
  '/api/commissioner/league/1/bans': { data: [] },
  '/api/commissioner/league/2/bans': { data: [] },
  '/api/scoring/rules': { data: [] },
  'join-requests': loose({ data: [] }, 'suffix'),
};
const mockNamed = (map) => mockGetByUrl({ ...UNNAMED_GETS, ...map });

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

// userEvent calls below are awaited directly, never re-wrapped in act(): see
// docs/adr/0007-user-event-is-never-wrapped-in-act.md. Work that outlives a
// click (a save PUT, the refresh behind it) is awaited at the call site.

const league = (overrides = {}) => ({
  id: 1,
  name: 'Sunday Ballers',
  owner_id: 1,
  draft_status: 'pending',
  min_teams: 8,
  max_teams: 10,
  roster_slots: [
    { key: 'QB', count: 1, eligiblePositions: ['QB'] },
    { key: 'FLEX', count: 1, eligiblePositions: ['RB', 'WR', 'TE'] },
  ],
  bench_slots: 5,
  ir_slots: 1,
  dp_enabled: false,
  transactions_locked: false,
  is_public: false,
  join_approval: false,
  playoff_teams: 4,
  regular_season_weeks: 14,
  playoff_consolation: false,
  trade_deadline_week: null,
  waiver_type: 'priority',
  waiver_period_hours: 24,
  trade_review_hours: 24,
  trade_veto_votes: 4,
  ...overrides,
});

// Both `id` and `teamId`, because GET /api/league/:id selects both: the raw
// column and the contract alias teamIdentityColumns() puts beside it. A
// fixture carrying only `id` would let a comparison against the legacy column
// pass while the contract one silently matched nothing.
const teams = [
  { id: 1, teamId: 1, name: "Alice's Team", faab_remaining: 100, locked: false },
  { id: 2, teamId: 2, name: "Bob's Team", faab_remaining: 60, locked: false },
];

// Team names that share no substring with any account handle, so a test that
// renders these can prove it printed the Team NAME and nothing account-shaped.
// #179's account fields (owner / owner_id) are gone from teams[] under #343, so
// the payload can no longer carry an account username to leak here at all; the
// server tripwire (leagueSharedPayloadShape.test.js) is what pins that now.
const usernameDistinctTeams = [
  { id: 1, teamId: 1, name: 'Gridiron Gurus', faab_remaining: 100, locked: false },
  { id: 2, teamId: 2, name: 'End Zone Elites', faab_remaining: 60, locked: false },
];


const renderTools = (props = {}) =>
  renderWithProviders(
    <SnackbarProvider>
      <CommissionerTools
        leagueId={1}
        league={league()}
        teams={teams}
        viewerTeamId={1}
        onRefresh={jest.fn()}
        {...props}
      />
    </SnackbarProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockNamed();
  // The unsaved-edit drafts are handed across an unmount through a module-level
  // stash (that is the whole point of them: collapsing the disclosure above
  // unmounts this tree), so they outlive a test the way they outlive a
  // collapse. Cleared here, or a case that edits a form leaves the next case's
  // tabs marked "Unsaved" and changes their accessible names.
  clearCommissionerDrafts();
});

// #682: the title used to render <h6>, directly under the commissioner-panel
// Card's <h2>, skipping heading levels 3-5 (axe heading-order). It now renders
// <h3> via `component="h3"` while keeping the `h6` type scale via `variant`,
// so this proves the title's own level and visual style. Per ADR 0021 (#695
// ticket 1) the subtitle variants carry a type scale only and never a heading
// level; #695 ticket 2 (this file's sweep) made every subtitle below explicit,
// section subtitles as <h4> and single-control-group labels as <p>, which the
// heading-level tests further down cover.
test('the title renders as a level-3 heading, keeping its h6 visual style', async () => {
  renderTools();
  const heading = screen.getByRole('heading', { level: 3, name: 'Commissioner Tools' });
  expect(heading.tagName).toBe('H3');
  expect(heading).toHaveClass('MuiTypography-h6');
});

// #695 ticket 2 / ADR 0021. Heading levels are explicit: each subtitle now
// sets its own element rather than inheriting MUI's default <h6>. This test is
// what makes that observable, and the ADR spells out why it can be: the shared
// renderWithProviders mounts no theme, so a subtitle left without a `component`
// would STILL resolve MUI's built-in <h6> here - the default remap lives in
// the theme this harness omits. So any <h6> that appears on any tab is a real
// missed site, not a harness artifact. Section subtitles are <h4> (one level
// under the h3 title); the two single-control-group labels on the Waivers tab
// are <p>, so that tab carries no heading below the title and is the one tab
// with no section h4.
const TABS_WITH_SECTION = [
  ['General Settings', true],
  ['Roster Settings', true],
  ['Scoring Settings', true],
  ['Playoffs & Schedule', true],
  ['Waivers & Trades', false],
  ['System Overrides', true],
];

test('no tab drops a stray level-6 heading, and every tab with a section exposes a level-4 heading', async () => {
  mockScoringRules();
  renderTools();

  for (const [name, hasSection] of TABS_WITH_SECTION) {
    await userEvent.click(screen.getByRole('tab', { name }));
    // Scoring's category sections render only after its defaults GET resolves.
    if (name === 'Scoring Settings') await screen.findByText('Passing');

    expect(screen.queryAllByRole('heading', { level: 6 })).toHaveLength(0);
    // Exact, not clamped: a section tab shows at least one h4; the Waivers tab
    // shows none, because its two subtitles are single-control-group labels
    // rendered as <p> (each one the id its RadioGroup's aria-labelledby
    // points at), not headings. Asserting "has an h4" EQUALS "is a section
    // tab" pins the Waivers=zero-h4 property too, so a label leaking back
    // into the outline as a heading, or a section tab losing all its h4s,
    // fails here. One unconditional expect keeps clear of
    // jest/no-conditional-expect.
    expect(screen.queryAllByRole('heading', { level: 4 }).length > 0).toBe(hasSection);
  }
});

// Criterion: the explicit level does not disturb the type scale. A section
// subtitle is a real <h4> element AND keeps the subtitle2 class it always had.
test('a section subtitle is a level-4 heading that keeps the subtitle2 type scale', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  const heading = screen.getByRole('heading', { level: 4, name: 'Starting Lineup Slots' });
  expect(heading.tagName).toBe('H4');
  expect(heading).toHaveClass('MuiTypography-subtitle2');
});

// The two single-control-group subtitles are labels, not headings: each is a
// <p> whose id is the RadioGroup's aria-labelledby, so the group's accessible
// name equals the label text. A screen-reader user hears "Waiver System Type,
// radio group" instead of an unnamed group, and no stray heading lands in the
// outline.
test('the Waiver and Trade Review radio groups take their accessible name from their label', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Waivers & Trades' }));

  expect(screen.getByRole('radiogroup', { name: 'Waiver System Type' })).toBeInTheDocument();
  expect(screen.getByRole('radiogroup', { name: 'Trade Review System' })).toBeInTheDocument();
  // And neither label leaked into the heading outline as an <h4>/<h6>.
  expect(screen.queryByRole('heading', { name: 'Waiver System Type' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Trade Review System' })).not.toBeInTheDocument();
});

test('renders all six tabs, defaulting to General Settings', async () => {
  renderTools();
  // MUI's Tabs indicator repositions via a MutationObserver after mount (see
  // the hash-only-navigation test below), but nothing here reads the
  // indicator's position - every assertion below is synchronous with the
  // initial render, so there is nothing for this test to await.
  expect(screen.getByRole('tab', { name: 'General Settings' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Roster Settings' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Scoring Settings' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Playoffs & Schedule' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Waivers & Trades' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'System Overrides' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Lock Transactions' })).toBeInTheDocument();
});

test('calls out immediate general-setting effects and destructive team removal', async () => {
  renderTools({ league: league({ is_public: true, join_approval: true }) });
  // is_public + join_approval mounts the join-requests panel, which fires its
  // own GET on mount. Its setJoinRequests(...) update is unrelated to what
  // this test asserts, so the observable this awaits is the request itself
  // landing (await the request, not a guessed hop count of internal state
  // updates) - or the update lands after the test returns.
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/league/1/join-requests'));

  expect(screen.getByText(/Applies immediately\. Freezes adds/)).toBeInTheDocument();
  expect(screen.getByText('Destructive actions')).toBeInTheDocument();
  expect(screen.getByText('Remove a team')).toBeInTheDocument();
  expect(screen.getByText('Approve and deny decisions apply immediately.')).toBeInTheDocument();
});

// #179: the join-request queue proposes a Team, not an account, and a request
// carries no Team ID yet - it is identified by the proposed Team name alone
// (CONTEXT.md's Admission entry), never by the requester's username.
test('the join-request queue identifies each request by proposed Team name only, never the username', async () => {
  mockNamed({
    'join-requests': loose({
      data: [{ id: 5, username: 'wideout_wendy', team_name: "Wendy's Wideouts", created_at: '2026-08-20T12:00:00.000Z' }],
    }, 'suffix'),
  });
  renderTools({ league: league({ is_public: true, join_approval: true }) });

  expect(await screen.findByText(/Wendy's Wideouts/)).toBeInTheDocument();
  expect(screen.queryByText(/wideout_wendy/)).not.toBeInTheDocument();
});

// #179 follow-up. Unlike `teams.name` (a real CHECK constraint), a join
// request's `team_name` carries no NOT NULL and no blank check - only the
// write path validates it today - so this is the one site the null-name
// label genuinely guards rather than papering over a data bug. A blank
// reads as "Former manager", never as an orphan " · <date>" with no name.
test('a join request with a blank Team name renders "Former manager", not an orphan bullet', async () => {
  mockNamed({
    'join-requests': loose({
      data: [{ id: 5, username: 'wideout_wendy', team_name: '', created_at: '2026-08-20T12:00:00.000Z' }],
    }, 'suffix'),
  });
  renderTools({ league: league({ is_public: true, join_approval: true }) });

  expect(await screen.findByText(/Former manager/)).toBeInTheDocument();
  expect(screen.queryByText(/wideout_wendy/)).not.toBeInTheDocument();
});

// The removable-teams guard answers "which of these is me" by Team ID, not by
// the owner username string (#185). Both cases below assert list membership
// (which control is offered, not just that the section renders) and would
// fail against a username comparison: the first because a stale/renamed
// owner string no longer matches the signed-in username, the second because
// #115 dropped the owner field from league-shared team rows entirely, which
// makes `undefined !== username` true for every team.
test("excludes the viewer's own team by Team ID even once its owner string is stale (a username change)", () => {
  const staleOwnerTeams = teams.map((t) => (t.id === 1 ? { ...t, owner: 'alice_old_handle' } : t));
  renderTools({ viewerTeamId: 1, teams: staleOwnerTeams });

  expect(screen.queryByRole('button', { name: "Remove Alice's Team" })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: "Remove Bob's Team" })).toBeInTheDocument();
});

test("excludes the viewer's own team by Team ID once the owner username field is gone from the payload (#115 shape)", () => {
  const teamsWithoutOwner = teams.map(({ owner, ...rest }) => rest);
  renderTools({ viewerTeamId: 1, teams: teamsWithoutOwner });

  expect(screen.queryByRole('button', { name: "Remove Alice's Team" })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: "Remove Bob's Team" })).toBeInTheDocument();
});

// #188. Team identity on a league-shared payload is `teamId`, and every other
// "which of these is me" comparison in src/ reads it. This filter read the raw
// `teams.id` that GET /api/league/:id still selects beside it, and the failure
// direction is the bad one: drop the legacy column and `undefined !==
// viewerTeamId` is true for every row, so the viewer's own team becomes
// removable. The fixture below carries Team identity and no legacy id.
test("excludes the viewer's own team by teamId, the contract field, not the legacy id", () => {
  const contractTeams = [
    { teamId: 1, name: "Alice's Team", faab_remaining: 100, locked: false },
    { teamId: 2, name: "Bob's Team", faab_remaining: 60, locked: false },
  ];
  renderTools({ viewerTeamId: 1, teams: contractTeams });

  expect(screen.queryByRole('button', { name: "Remove Alice's Team" })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: "Remove Bob's Team" })).toBeInTheDocument();
});

// #188. Two rules bound removal and the server enforces both: no commissioner
// may remove their OWN team, and whoever the caller is, the creator's team
// cannot be removed (leagueRole.service's invariant; commissioner.service's
// removeTeam raises 409 for each). The client mirrored only the first, so a
// co-commissioner was offered a Remove button that could only ever fail. The
// viewer here is a co-commissioner, which is what makes the two rules
// distinguishable: for the creator, their own team is already excluded by the
// first rule.
test("offers a co-commissioner no Remove button for the creator's team", () => {
  const withTeamIds = [
    { id: 1, teamId: 1, name: "Alice's Team" },
    { id: 2, teamId: 2, name: "Bob's Team" },
    { id: 3, teamId: 3, name: "Carol's Team" },
  ];
  // Bob is a co-commissioner; Alice created the league.
  renderTools({
    viewerTeamId: 2,
    teams: withTeamIds,
    league: league({ ownerTeamId: 1, ownerTeamName: "Alice's Team" }),
  });

  expect(screen.queryByRole('button', { name: "Remove Alice's Team" })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: "Remove Bob's Team" })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: "Remove Carol's Team" })).toBeInTheDocument();
});

// #188 follow-up. Filtering the creator's team out of the removal list is
// right, but the 409 it used to produce ("the league creator's team can't be
// removed") was the ONLY place that rule was ever stated to a user. Hiding the
// button without saying why leaves a co-commissioner looking for a team that
// is simply absent - and because the whole Paper was gated on the list being
// non-empty, in a two-team league the overline, the subheading and the list
// vanished from the DOM together, so there was no trace of the section at all.
test('states the creator-team rule instead of silently omitting the team', () => {
  const twoTeams = [
    { id: 1, teamId: 1, name: "Alice's Team" },
    { id: 2, teamId: 2, name: "Bob's Team" },
  ];
  // Bob is a co-commissioner; Alice created the league. Nothing is removable:
  // Bob's own team by the first rule, Alice's by the second.
  renderTools({
    viewerTeamId: 2,
    teams: twoTeams,
    league: league({ ownerTeamId: 1, ownerTeamName: "Alice's Team" }),
  });

  expect(screen.getByText('Remove a team')).toBeInTheDocument();
  expect(screen.getByText(/the league creator's team can't be removed/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: "Remove Alice's Team" })).not.toBeInTheDocument();
});

// #195. A fantasy league is Removable only while pre-draft. Once the draft has
// started, the removal list is replaced by the reason and no Remove button is
// offered, the same rule the server enforces (removeTeam raises 409). The
// heading stays so someone who used the section last week still finds it, with
// the reason it can no longer act - so it is asserted as a heading, the role
// that keeps the section findable, not merely as text that any element matches.
test('replaces the removal list with the reason once the draft has started', () => {
  renderTools({ league: league({ draft_status: 'active' }) });

  expect(screen.getByRole('heading', { name: 'Remove a team' })).toBeInTheDocument();
  // The rendered sentence is the server's own refusal, byte for byte (the
  // shared REMOVE_REFUSAL_MESSAGES literal), not a second copy free to drift.
  expect(screen.getByTestId('remove-team-refused'))
    .toHaveTextContent("teams can't be removed once the draft has started");
  expect(screen.queryByRole('button', { name: "Remove Bob's Team" })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: "Remove Alice's Team" })).not.toBeInTheDocument();
});

test('a fantasy league with a completed season also refuses removal', () => {
  renderTools({ league: league({ draft_status: 'complete', season_status: 'complete' }) });

  expect(screen.getByTestId('remove-team-refused')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: "Remove Bob's Team" })).not.toBeInTheDocument();
});

// The gate is fantasy-specific: a pick'em-only league has no draft and stays
// removable in every phase (its picks and chat reference users and survive the
// removal), so an active draft_status must not refuse it.
test("a pick'em-only league stays removable whatever its draft status", () => {
  renderTools({ league: league({ pickem_only: true, draft_status: 'active', season_status: 'regular' }) });

  expect(screen.getByRole('button', { name: "Remove Bob's Team" })).toBeInTheDocument();
  expect(screen.queryByTestId('remove-team-refused')).not.toBeInTheDocument();
});

// The rule is stated whenever the section is, not only when the list empties:
// a co-commissioner who CAN remove someone still needs to know why one name is
// missing from the list in front of them.
test('states the rule alongside a non-empty removal list too', () => {
  const threeTeams = [
    { id: 1, teamId: 1, name: "Alice's Team" },
    { id: 2, teamId: 2, name: "Bob's Team" },
    { id: 3, teamId: 3, name: "Carol's Team" },
  ];
  renderTools({
    viewerTeamId: 2,
    teams: threeTeams,
    league: league({ ownerTeamId: 1, ownerTeamName: "Alice's Team" }),
  });

  expect(screen.getByRole('button', { name: "Remove Carol's Team" })).toBeInTheDocument();
  expect(screen.getByText(/the league creator's team can't be removed/i)).toBeInTheDocument();
});

// #179: commissioner-only chrome is a Team identity surface like any other
// (CONTEXT.md), so the remove-a-team list names each team by its Team name. The
// account username it must never show can no longer even reach the client
// (#343 stripped it from teams[]; the server tripwire pins that), so this now
// asserts the positive: the Team name renders on this surface.
test('the remove-a-team list identifies each team by its Team name', () => {
  renderTools({ viewerTeamId: 99, teams: usernameDistinctTeams });

  // Each team is listed twice, once to remove and once to remove & ban, and
  // both controls name it by its Team name.
  for (const name of ['Gridiron Gurus', 'End Zone Elites']) {
    expect(screen.getByRole('button', { name: `Remove ${name}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Remove & ban ${name}` })).toBeInTheDocument();
  }
});

test('Remove & ban is offered after the draft, skips CPU teams, and posts to the ban route', async () => {
  apiClient.post.mockResolvedValueOnce({ data: { outcome: 'cpu' } });
  renderTools({
    viewerTeamId: 99,
    league: league({ draft_status: 'complete', season_status: 'regular' }),
    teams: [
      ...usernameDistinctTeams,
      { id: 77, teamId: 77, name: 'Robo Ballers', is_cpu: true },
    ],
  });

  expect(screen.queryByRole('button', { name: 'Remove & ban Robo Ballers' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove & ban Gridiron Gurus' }));
  expect(screen.getByText(/managed by the CPU/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove & ban' }));

  const team = usernameDistinctTeams.find((t) => t.name === 'Gridiron Gurus');
  expect(apiClient.post).toHaveBeenCalledWith(`/api/commissioner/league/1/teams/${team.id}/ban`);
});

test('the bans list names each ban by Team name, and Lift ban deletes it', async () => {
  mockNamed({ '/api/commissioner/league/1/bans': { data: [{ id: 7, team_name: 'Banned Bandits', created_at: '2026-10-01' }] } });
  apiClient.delete.mockResolvedValueOnce({ data: { leagueId: 1, banId: 7 } });
  renderTools({ viewerTeamId: 99, teams: usernameDistinctTeams });

  await userEvent.click(await screen.findByRole('button', { name: "Lift ban on Banned Bandits's manager" }));

  expect(apiClient.delete).toHaveBeenCalledWith('/api/commissioner/league/1/bans/7');
  expect(screen.queryByText('Banned Bandits')).not.toBeInTheDocument();
});

// The list row's React key moved to `teamId` with the filter above it, or
// the file contradicts itself (#188). There is no test for it: a React key
// is not observable from the DOM, and the one probe that exists - React's
// own "unique key prop" warning - is emitted at most once per component per
// run, so a test asserting on it passes or fails depending on which other
// test rendered this panel first. A green that depends on file order would
// certify nothing, which is the failure this whole sweep is about. The
// change is verified by reading it.

// --- Roster Settings ---

test('Roster Settings renders configured slots and separates drafted spots from IR', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(2);
  // 1 QB + 1 FLEX starters + 5 bench = 7 drafted spots; the IR slot is not one.
  expect(screen.getByText(/roster spots \+ up to/)).toHaveTextContent('7 roster spots + up to 1 IR (2 starters + 5 bench)');
});

test('Roster Settings reads exactly as before for a league with no IR slot', async () => {
  renderTools({ league: league({ ir_slots: 0 }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  expect(screen.getByText(/Total roster size:/)).toHaveTextContent('Total roster size: 7 (2 starters + 5 bench + 0 IR)');
  expect(screen.queryByText(/roster spots \+ up to/)).not.toBeInTheDocument();
});

test('Roster Settings is frozen once the draft has started', async () => {
  renderTools({ league: league({ draft_status: 'active' }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  expect(screen.getByText(/locks once the draft starts/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save Roster Settings' })).toBeDisabled();
  expect(screen.getAllByLabelText('Slot Name')[0]).toBeDisabled();
});

test('Save Roster Settings sends the slot array plus bench/IR/DP payload', async () => {
  apiClient.put.mockResolvedValue({});
  const onRefresh = jest.fn();
  renderTools({ onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  await userEvent.click(screen.getByRole('button', { name: 'Save Roster Settings' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', {
      rosterSlots: [
        { key: 'QB', count: 1, eligiblePositions: ['QB'] },
        { key: 'FLEX', count: 1, eligiblePositions: ['RB', 'WR', 'TE'] },
      ],
      benchSlots: 5,
      irSlots: 1,
      dpEnabled: false,
    })
  );
  expect(await findToast('Roster settings saved')).toBeInTheDocument();
  expect(onRefresh).toHaveBeenCalled();
});

test('Add Slot appends an empty slot row for the commissioner to configure', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  await userEvent.click(screen.getByRole('button', { name: '+ Add Slot' }));
  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(3);
});

// The Standard template is no longer a hand-kept literal in this file; it is
// derived from the pinned client DEFAULT_ROSTER_SLOTS (templates.js), which is
// held equal whole-object to the server leaf by templates.parity.test.js. This
// pins the actual rendered form rows back to the server leaf independently, so
// a drift between templates.js and the server standard shape fails here too,
// not only in the draftSim parity test. Keys and counts, in order.
test('stamping the Standard template renders the server leaf standard slots, in order', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  await userEvent.click(screen.getByRole('radio', { name: 'Standard' }));

  const renderedKeys = screen.getAllByLabelText('Slot Name').map((input) => input.value);
  const renderedCounts = screen.getAllByLabelText('Count').map((input) => Number(input.value));

  expect(renderedKeys).toEqual(SERVER_DEFAULT_ROSTER_SLOTS.map((slot) => slot.key));
  expect(renderedCounts).toEqual(SERVER_DEFAULT_ROSTER_SLOTS.map((slot) => slot.count));
});

// `label` rides along in form state (the derived slots carry it) but the save
// handler picks exactly key/count/eligiblePositions, so it never reaches the
// roster settings API. Assert the posted slots equal the server standard shape
// minus `label`, and carry no `label` key at all.
test('saving after stamping the Standard template posts slots with no label key', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  await userEvent.click(screen.getByRole('radio', { name: 'Standard' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Roster Settings' }));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  const body = apiClient.put.mock.calls.at(-1)[1];
  expect(body.rosterSlots).toEqual(
    SERVER_DEFAULT_ROSTER_SLOTS.map(({ key, count, eligiblePositions }) => ({ key, count, eligiblePositions }))
  );
  body.rosterSlots.forEach((slot) => expect(slot).not.toHaveProperty('label'));
});

// --- Scoring Settings ---

const SCORING_DEFAULTS_FIXTURE = {
  passing: { yards: 0.04, touchdowns: 4, interceptions: -2, twoPointConversions: 2 },
  kicking: {
    extraPoint: 1,
    fieldGoal: [
      { min: 0, max: 39, points: 3 },
      { min: 40, max: 49, points: 4 },
      { min: 50, max: null, points: 5 },
    ],
  },
  idp: { soloTackle: 1, sack: 2 },
};

const mockScoringRules = () => mockNamed({
  '/api/scoring/rules': { data: { defaults: SCORING_DEFAULTS_FIXTURE, presets: {} } },
});

test('Scoring Settings always lists IDP — locked with an enable hint while dpEnabled is false', async () => {
  mockScoringRules();
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  expect(await screen.findByText('Passing')).toBeInTheDocument();
  expect(screen.getByLabelText('Per Yard')).toHaveValue(0.04);
  expect(screen.getByLabelText('Touchdown')).toHaveValue(4);
  expect(screen.getByText('Field Goal (by distance)')).toBeInTheDocument();
  expect(screen.getAllByLabelText('Min')).toHaveLength(3); // 3 FG tiers
  // The section is visible for discoverability, but locked until DP is on.
  expect(screen.getByText('Individual Defense (IDP)')).toBeInTheDocument();
  expect(screen.getByText(/Enable Defensive Players \(IDP\) in Roster Settings/)).toBeInTheDocument();
  expect(screen.getByLabelText('Solo Tackle')).toBeDisabled();
});

test('Scoring Settings unlocks the IDP fields when the league has DP enabled', async () => {
  mockScoringRules();
  renderTools({ league: league({ dp_enabled: true }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  expect(await screen.findByText('Individual Defense (IDP)')).toBeInTheDocument();
  expect(screen.queryByText(/Enable Defensive Players \(IDP\) in Roster Settings/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Solo Tackle')).toHaveValue(1);
  expect(screen.getByLabelText('Solo Tackle')).toBeEnabled();
});

test('the PPR presets set only the reception rate, as one radio group', async () => {
  mockNamed({
    '/api/scoring/rules': { data: { defaults: {
      ...SCORING_DEFAULTS_FIXTURE,
      receiving: { yards: 0.1, reception: 0.5, touchdowns: 6 },
    }, presets: {} } },
  });
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  expect(await screen.findByLabelText('Reception')).toHaveValue(0.5);
  // The selected preset is derived from the reception rate on screen, so the
  // group reports the league's own rate before anything is clicked.
  expect(screen.getByRole('radio', { name: 'Half PPR' })).toHaveAttribute('aria-checked', 'true');

  await userEvent.click(screen.getByRole('radio', { name: 'Full PPR' }));
  expect(screen.getByLabelText('Reception')).toHaveValue(1);
  expect(screen.getAllByLabelText('Per Yard')[1]).toHaveValue(0.1); // receiving yards untouched
  expect(screen.getByRole('radio', { name: 'Full PPR' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('radio', { name: 'Half PPR' })).toHaveAttribute('aria-checked', 'false');

  await userEvent.click(screen.getByRole('radio', { name: 'Standard' }));
  expect(screen.getByLabelText('Reception')).toHaveValue(0);
});

test('tier rows can be added and removed', async () => {
  mockScoringRules();
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  await screen.findByText('Field Goal (by distance)');
  expect(screen.getAllByLabelText('Min')).toHaveLength(3);

  await userEvent.click(screen.getByRole('button', { name: '+ Add Tier' }));
  expect(screen.getAllByLabelText('Min')).toHaveLength(4);

  await userEvent.click(screen.getByRole('button', { name: 'Remove Field Goal (by distance) tier 4' }));
  expect(screen.getAllByLabelText('Min')).toHaveLength(3);
});

test('Scoring Settings is frozen once the draft has started', async () => {
  mockScoringRules();
  renderTools({ league: league({ draft_status: 'active' }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  expect(await screen.findByText(/lock once the draft starts/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save Scoring Settings' })).toBeDisabled();
  expect(screen.getByLabelText('Per Yard')).toBeDisabled();
});

test('editing a leaf value and a tier field, then saving, sends the full nested payload', async () => {
  mockScoringRules();
  apiClient.put.mockResolvedValue({});
  const onRefresh = jest.fn();
  renderTools({ onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  const touchdownField = await screen.findByLabelText('Touchdown');
  await userEvent.clear(touchdownField);
  await userEvent.type(touchdownField, '6');

  const pointsFields = screen.getAllByLabelText('Points');
  await userEvent.clear(pointsFields[0]);
  await userEvent.type(pointsFields[0], '4');

  await userEvent.click(screen.getByRole('button', { name: 'Save Scoring Settings' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', {
      scoringRules: {
        passing: { yards: 0.04, touchdowns: 6, interceptions: -2, twoPointConversions: 2 },
        kicking: {
          extraPoint: 1,
          fieldGoal: [
            { min: 0, max: 39, points: 4 },
            { min: 40, max: 49, points: 4 },
            { min: 50, max: null, points: 5 },
          ],
        },
        idp: { soloTackle: 1, sack: 2 },
      },
    })
  );
  expect(await findToast('Scoring settings saved')).toBeInTheDocument();
  expect(onRefresh).toHaveBeenCalled();
});

test('Reset Scoring Settings requires a confirming second click before reverting', async () => {
  mockScoringRules();
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  const touchdownField = await screen.findByLabelText('Touchdown');
  await userEvent.clear(touchdownField);
  await userEvent.type(touchdownField, '99');
  expect(touchdownField).toHaveValue(99);

  await userEvent.click(screen.getByRole('button', { name: 'Reset Scoring Settings' }));
  expect(touchdownField).toHaveValue(99); // first click only arms the reset

  await userEvent.click(screen.getByRole('button', { name: 'Click again to confirm reset' }));
  expect(touchdownField).toHaveValue(4);
});

test('+ IDP Flex Slot appends a DL/LB/DB slot and enables DP; a second click raises its count', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  await userEvent.click(screen.getByRole('button', { name: '+ IDP Flex Slot (DL/LB/DB)' }));
  const slotNames = screen.getAllByLabelText('Slot Name').map((el) => el.value);
  expect(slotNames).toContain('IDP FLEX');
  expect(screen.getByLabelText('Enable Defensive Players (IDP)')).toBeChecked();

  // Second click must NOT duplicate the row (names are unique identifiers) —
  // it bumps the existing slot's count, the model for two identical spots.
  await userEvent.click(screen.getByRole('button', { name: '+ IDP Flex Slot (DL/LB/DB)' }));
  expect(screen.getAllByLabelText('Slot Name').map((el) => el.value).filter((v) => v === 'IDP FLEX')).toHaveLength(1);

  await userEvent.click(screen.getByRole('button', { name: 'Save Roster Settings' }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  const payload = apiClient.put.mock.calls[0][1];
  expect(payload.rosterSlots).toContainEqual({ key: 'IDP FLEX', count: 2, eligiblePositions: ['DL', 'LB', 'DB'] });
  expect(payload.dpEnabled).toBe(true);
});

test('an invalid slot name is rejected client-side with a specific message, no request sent', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  await userEvent.click(screen.getByRole('button', { name: '+ Add Slot' }));
  const nameFields = screen.getAllByLabelText('Slot Name');
  await userEvent.type(nameFields[nameFields.length - 1], 'FLEX!');
  await userEvent.click(screen.getByRole('button', { name: 'Save Roster Settings' }));

  expect(await findToast(/slot names are 1-20 characters/i)).toBeInTheDocument();
  expect(apiClient.put).not.toHaveBeenCalled();
});

test('a lineup template stamps in its slots and enables DP for the IDP template', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));

  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(2);
  // The league fixture's two-slot lineup matches no template, so the group
  // starts with nothing checked rather than defaulting to Standard.
  const templates = within(screen.getByTestId('lineup-template-control')).getAllByRole('radio');
  expect(templates.every((option) => option.getAttribute('aria-checked') === 'false')).toBe(true);

  await userEvent.click(screen.getByRole('radio', { name: 'IDP starter' }));

  const slotNames = screen.getAllByLabelText('Slot Name').map((el) => el.value);
  expect(slotNames).toEqual(['QB', 'RB', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'DL', 'LB', 'DB']);
  expect(screen.getByLabelText('Enable Defensive Players (IDP)')).toBeChecked();
  // And the stamped shape is now the checked segment, because the selection is
  // derived from the slots on screen rather than remembered from the click.
  expect(screen.getByRole('radio', { name: 'IDP starter' })).toHaveAttribute('aria-checked', 'true');
});

test('a league\'s existing custom scoring_rules seed the editor over the defaults', async () => {
  mockScoringRules();
  renderTools({ league: league({ scoring_rules: { passing: { touchdowns: 8 } } }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  expect(await screen.findByLabelText('Touchdown')).toHaveValue(8);
  expect(screen.getByLabelText('Per Yard')).toHaveValue(0.04); // untouched default
});

// --- Playoffs & Schedule ---

test('Playoff structure fields are disabled once the draft has started, but the trade deadline stays editable', async () => {
  renderTools({ league: league({ draft_status: 'active' }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));

  expect(screen.getByText(/locks once the draft starts/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save Playoff Settings' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save Trade Deadline' })).toBeEnabled();
});

test('Save Playoff Settings sends the playoff-teams/start-week/consolation payload', async () => {
  apiClient.put.mockResolvedValue({});
  const onRefresh = jest.fn();
  renderTools({ onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));

  await userEvent.click(screen.getByRole('button', { name: 'Save Playoff Settings' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', {
      playoffTeams: 4,
      regularSeasonWeeks: 14,
      playoffConsolation: false,
    })
  );
  expect(await findToast('Playoff settings saved')).toBeInTheDocument();
  expect(onRefresh).toHaveBeenCalled();
});

// #2743: a bracket of n Teams plays ceil(log2(n)) weeks, so its start week stops where the last round lands on week 18.
test.each([
  [4, ['Week 14', 'Week 15', 'Week 16', 'Week 17']],
  [6, ['Week 14', 'Week 15', 'Week 16']],
  [8, ['Week 14', 'Week 15', 'Week 16']],
])('with %i playoff Teams the start-week choices are only the weeks the bracket can finish by week 18', async (teams, expected) => {
  renderTools({ league: league({ playoff_teams: teams }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));

  await userEvent.click(screen.getByLabelText('Playoff Start Week'));

  const options = await screen.findAllByRole('option');
  expect(options.map((option) => option.textContent)).toEqual(expected);
});

test('picking more playoff Teams moves a start week the bracket can no longer finish to the latest one that fits', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools({ league: league({ playoff_teams: 4, regular_season_weeks: 16 }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));

  await userEvent.click(screen.getByLabelText('Playoff Teams'));
  await userEvent.click(await screen.findByRole('option', { name: '8 teams' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Playoff Settings' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', {
      playoffTeams: 8,
      regularSeasonWeeks: 15,
      playoffConsolation: false,
    })
  );
});

test('Save Trade Deadline sends the selected week', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));

  await userEvent.click(screen.getByLabelText('Trade Deadline'));
  await userEvent.click(await screen.findByRole('option', { name: 'Week 11' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Trade Deadline' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', { tradeDeadlineWeek: 11 })
  );
  expect(await findToast('Trade deadline saved')).toBeInTheDocument();
});

test('Save Trade Deadline sends null when the commissioner picks No deadline (the clear path, #65)', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools({ league: league({ trade_deadline_week: 11 }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));

  await userEvent.click(screen.getByLabelText('Trade Deadline'));
  await userEvent.click(await screen.findByRole('option', { name: 'No deadline' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Trade Deadline' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', { tradeDeadlineWeek: null })
  );
  expect(await findToast('Trade deadline saved')).toBeInTheDocument();
});

// --- Waivers & Trades ---

test('Save Waiver Rules maps the Trade Review radio choice to review-hours/veto-votes', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Waivers & Trades' }));

  await userEvent.click(screen.getByRole('radio', { name: 'FAAB (Bidding)' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Instant Process' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Waiver Rules' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', {
      waiverType: 'faab',
      waiverPeriodHours: 24,
      tradeReviewHours: 0,
      tradeVetoVotes: 0,
    })
  );
});

test('League Vote review mode reveals a votes-needed field and includes it in the save', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Waivers & Trades' }));

  await userEvent.click(screen.getByRole('radio', { name: 'League Vote' }));
  const votesField = screen.getByLabelText('Votes needed to veto');
  await userEvent.clear(votesField);
  await userEvent.type(votesField, '5');
  await userEvent.click(screen.getByRole('button', { name: 'Save Waiver Rules' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', expect.objectContaining({
      tradeReviewHours: 24,
      tradeVetoVotes: 5,
    }))
  );
});

test('toggling Continuous Waivers hides the clear-period select and saves 0 hours', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Waivers & Trades' }));

  expect(screen.getByLabelText('Waiver Clear Period')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox', { name: /Continuous waivers/ }));
  expect(screen.queryByLabelText('Waiver Clear Period')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Save Waiver Rules' }));
  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', expect.objectContaining({
      waiverPeriodHours: 0,
    }))
  );
});

// --- System Overrides ---

test('Force Roster Move requires confirmation before calling force-transaction', async () => {
  apiClient.post.mockResolvedValue({});
  mockNamed({
    '/api/players': { data: { players: [{ id: 55, name: 'Puka Nacua', position: 'WR', nfl_team: 'LAR' }] } },
  });
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  await userEvent.click(screen.getAllByLabelText('Team')[0]); // Force Roster Move's Team select
  await userEvent.click(await screen.findByRole('option', { name: "Bob's Team" }));
  await userEvent.type(screen.getByLabelText('Player Search'), 'Puka');
  await userEvent.click(await screen.findByText('Puka Nacua'));

  const forceButton = screen.getByRole('button', { name: 'Force Transaction' });
  await userEvent.click(forceButton);
  expect(await screen.findByText(/Force add Puka Nacua\?/)).toBeInTheDocument();
  expect(apiClient.post).not.toHaveBeenCalled();

  const dialog = screen.getByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Force Transaction' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/commissioner/league/1/force-transaction', {
      teamId: 2, action: 'add', playerId: 55,
    })
  );
});

test('FAAB Budget Editor pre-fills the selected team\'s remaining FAAB and saves an edit', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  const teamSelects = screen.getAllByLabelText('Team');
  await userEvent.click(teamSelects[1]); // FAAB editor's Team select
  await userEvent.click(await screen.findByRole('option', { name: "Bob's Team" }));

  const faabInput = screen.getByLabelText('Remaining FAAB');
  expect(faabInput).toHaveValue(60);
  await userEvent.clear(faabInput);
  await userEvent.type(faabInput, '35');
  await userEvent.click(screen.getByRole('button', { name: 'Save FAAB Budget' }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/commissioner/league/1/teams/2/faab', {
      faabRemaining: 35,
    })
  );
});

test('Manual Score Correction fetches the matchup and applies a point adjustment', async () => {
  mockNamed({
    '/matchups': loose({
      data: [
        { id: 9, season: 2026, week: 3, home_team_id: 1, away_team_id: 2, home_score: 100, away_score: 90, home_team_name: "Alice's Team", away_team_name: "Bob's Team" },
      ],
    }, 'suffix'),
  });
  apiClient.post.mockResolvedValue({
    data: { id: 9, season: 2026, week: 3, home_team_id: 1, away_team_id: 2, home_score: 105, away_score: 90 },
  });
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  const teamSelects = screen.getAllByLabelText('Team');
  await userEvent.click(teamSelects[2]); // Score correction's Team select
  await userEvent.click(await screen.findByRole('option', { name: "Alice's Team" }));
  await userEvent.click(screen.getByLabelText('Week'));
  await userEvent.click(await screen.findByRole('option', { name: 'Week 3' }));

  expect(await screen.findByText(/Current score:/)).toBeInTheDocument();
  const adjustmentInput = screen.getByLabelText('Adjustment (+/-)');
  await userEvent.type(adjustmentInput, '5');
  await userEvent.click(screen.getByRole('button', { name: 'Apply Correction' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/1/correct-week', {
      season: 2026,
      week: 3,
      matchupId: 9,
      homeScore: 105,
      awayScore: 90,
    })
  );
});

// The season and week these two ops post are the LEAGUE'S, seeded from
// current_season/current_week. They used to be the literals useState('2025')
// and useState('1') with no league prop reaching the card at all, so a 2026
// commissioner who pressed Generate Matchups without editing them inserted a
// 2025 week-1 schedule that no screen in the product can delete.
const seasonLeague = (overrides = {}) => league({ current_season: 2026, current_week: 3, ...overrides });

test('Matchup Scheduling & Scoring posts the league\'s own season and week', async () => {
  apiClient.post.mockResolvedValue({ data: { created: 5 } });
  const onRefresh = jest.fn();
  renderTools({ league: seasonLeague(), onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  expect(screen.getByLabelText('Season')).toHaveValue(2026);
  expect(screen.getByLabelText('Week Number')).toHaveValue(3);

  await userEvent.click(screen.getByRole('button', { name: 'Generate Matchups' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/1/matchups', { season: 2026, week: 3 })
  );
  expect(await findToast('Generated 5 matchups for week 3')).toBeInTheDocument();

  apiClient.post.mockResolvedValue({ data: { scored: [{ id: 1 }, { id: 2 }] } });
  await userEvent.click(screen.getByRole('button', { name: 'Score Week' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/1/score', { season: 2026, week: 3 })
  );
  expect(await findToast('Scored 2 matchups in week 3')).toBeInTheDocument();
  expect(onRefresh).toHaveBeenCalled();
});

// generateMatchups answers 201 with `{ created: 0, reason }` when the week
// already has a schedule or the league has fewer than two teams, and
// scoreMatchups answers 200 with an empty `scored` for a season/week that has
// no matchups. Both used to be reported as "successfully!" and both used to
// fire the league refetch behind that lie.
test('Matchup Scheduling & Scoring reports the server\'s own reason when it created nothing', async () => {
  apiClient.post.mockResolvedValue({ data: { created: 0, reason: 'matchups already exist for this week' } });
  const onRefresh = jest.fn();
  renderTools({ league: seasonLeague(), onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  await userEvent.click(screen.getByRole('button', { name: 'Generate Matchups' }));
  expect(await findToast('No matchups generated · matchups already exist for this week'))
    .toBeInTheDocument();
  expect(onRefresh).not.toHaveBeenCalled();

  apiClient.post.mockResolvedValue({ data: { scored: [] } });
  await userEvent.click(screen.getByRole('button', { name: 'Score Week' }));
  expect(await findToast('No matchups found for 2026 week 3')).toBeInTheDocument();
  expect(onRefresh).not.toHaveBeenCalled();
});

// A league row with no season at all leaves the fields empty rather than
// guessing a year, and an empty field disables both ops.
test('Matchup Scheduling & Scoring guesses no season when the league row carries none', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  expect(screen.getByLabelText('Season')).toHaveValue(null);
  expect(screen.getByRole('button', { name: 'Generate Matchups' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Score Week' })).toBeDisabled();
});

test('Matchup Scheduling & Scoring surfaces a toast and skips refresh when an op fails', async () => {
  apiClient.post.mockRejectedValue({ response: { data: { error: 'No teams to schedule' } } });
  const onRefresh = jest.fn();
  renderTools({ league: seasonLeague(), onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  await userEvent.click(screen.getByRole('button', { name: 'Generate Matchups' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/1/matchups', { season: 2026, week: 3 })
  );
  expect(await findToast('No teams to schedule')).toBeInTheDocument();
  expect(onRefresh).not.toHaveBeenCalled();

  // Score Week fails independently and likewise reports rather than refreshing.
  await userEvent.click(screen.getByRole('button', { name: 'Score Week' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/scoring/league/1/score', { season: 2026, week: 3 })
  );
  expect(onRefresh).not.toHaveBeenCalled();
});

// The correction lock is the live consumer of the envelope #973 converged
// (ADR 0032). It branches on the CODE, never on the sentence, so it must lock
// on BOTH the envelope the server emits now ({ code, message }) and the one it
// emitted before ({ error: <code>, message }), which is the readHttpFailure
// tolerance arm. The old-shape row is a HAND-WRITTEN fixture, not a shape any
// migrated route still produces: it is what proves the tolerance is still
// load-bearing, and it is the row that goes red the day that arm is deleted.
describe.each([
  ['the { code, message } envelope emitted since #973', { code: 'CORRECTION_WINDOW_EXPIRED', message: 'Manual score modifications for this week are locked.' }],
  ['the tolerated { error: <code>, message } envelope', { error: 'CORRECTION_WINDOW_EXPIRED', message: 'Manual score modifications for this week are locked.' }],
])('Manual Score Correction on %s', (_label, refusalBody) => {
  test('preserves input and locks submission after the correction window expires', async () => {
  mockNamed({
    '/matchups': loose({
      data: [
        { id: 9, season: 2026, week: 3, home_team_id: 1, away_team_id: 2, home_score: 100, away_score: 90, home_team_name: "Alice's Team", away_team_name: "Bob's Team" },
      ],
    }, 'suffix'),
  });
  apiClient.post.mockRejectedValue({ response: { status: 403, data: refusalBody } });
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  const teamSelects = screen.getAllByLabelText('Team');
  await userEvent.click(teamSelects[2]);
  await userEvent.click(await screen.findByRole('option', { name: "Alice's Team" }));
  await userEvent.click(screen.getByLabelText('Week'));
  await userEvent.click(await screen.findByRole('option', { name: 'Week 3' }));

  expect(await screen.findByText(/Current score:/)).toBeInTheDocument();
  const adjustmentInput = screen.getByLabelText('Adjustment (+/-)');
  await userEvent.type(adjustmentInput, '5');
  const submitButton = screen.getByRole('button', { name: 'Apply Correction' });
  await userEvent.click(submitButton);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Manual score modifications for this week are locked.'
  );
  expect(submitButton).toBeDisabled();
  expect(adjustmentInput).toHaveValue(5);
  expect(screen.getByText(/Current score:/)).toHaveTextContent('Current score: 100');
  expect(screen.getByText('Manual Score Correction')).toBeInTheDocument();
  expect(apiClient.post).toHaveBeenCalledTimes(1);
  expect(apiClient.put).not.toHaveBeenCalled();
  });
});

test('Lock Specific Team toggles a single team without touching the league-wide lock', async () => {
  apiClient.put.mockResolvedValue({});
  const onRefresh = jest.fn();
  renderTools({ onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  await userEvent.click(screen.getByRole('checkbox', { name: "Lock Bob's Team" }));

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith('/api/commissioner/league/1/teams/2/lock', {
      locked: true,
    })
  );
  expect(onRefresh).toHaveBeenCalled();
});

// #179: same rule for the Team lock list - it names each team by its Team name.
test('Lock Specific Team identifies each team by its Team name', async () => {
  renderTools({ teams: usernameDistinctTeams });
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  expect(screen.getByText('Gridiron Gurus')).toBeInTheDocument();
  expect(screen.getByText('End Zone Elites')).toBeInTheDocument();
});

// --- Co-commissioners (owner-only) ---

// teams[] as league detail now serves it: Team identity and team attributes,
// no account fields (#343). Named for what it holds, not the owner ids it used
// to carry.
const coCommissionerTeams = [
  { id: 1, teamId: 1, name: "Alice's Team", faab_remaining: 100, locked: false },
  { id: 2, teamId: 2, name: "Bob's Team", faab_remaining: 60, locked: false },
];

test('the co-commissioner section is owner-only', () => {
  const { unmount } = renderTools({ isOwner: false, teams: coCommissionerTeams });
  expect(screen.queryByText('Co-commissioners')).not.toBeInTheDocument();
  unmount();

  renderTools({ isOwner: true, teams: coCommissionerTeams });
  expect(screen.getByText('Co-commissioners')).toBeInTheDocument();
});

// #188: a role prop defaults to the answer that grants nothing. `isOwner`
// defaulted to true, so a caller that forgot to pass it was handed the two
// powers the creator cannot delegate. There is one caller today and it passes
// the prop, so this was latent rather than live - but a role question whose
// unanswered state is "yes" is the kind of thing this sweep exists to find.
test('owner-only controls stay hidden when no role is passed at all', () => {
  renderTools({ teams: coCommissionerTeams });
  expect(screen.queryByText('Co-commissioners')).not.toBeInTheDocument();
});

// #188: listCoCommissioners LEFT JOINs each grant to its Team and ships
// `teamId` / `teamName` (#112), and LeagueRules' LeagueOfficials renders that
// same array the contract way. This card instead rebuilt the join client-side
// by matching `c.user_id` against `teams[].owner_id` - re-deriving, from
// account fields, an answer the payload already carried. The fixture below is
// the shape that separates the two: the grant names its own Team and the team
// rows carry no owner account id to re-join on.
test("names each grant's Team from the payload rather than re-joining on account ids", () => {
  const contractTeams = [
    { id: 1, teamId: 1, name: "Alice's Team" },
    { id: 2, teamId: 2, name: "Bob's Team" },
  ];
  renderTools({
    isOwner: true,
    teams: contractTeams,
    league: league({
      co_commissioners: [{ user_id: 2, username: 'bob', teamId: 2, teamName: 'Deputy FC' }],
    }),
  });

  // Scoped to the grant's own row: "Deputy FC" is the Team name the grant
  // carries, and it appears nowhere else on the page, so finding it proves the
  // card read the payload rather than rebuilding a null.
  const grantRow = screen
    .getAllByRole('listitem')
    .find((item) => within(item).queryByRole('button', { name: 'Remove Deputy FC (grant 1) as co-commissioner' }));
  expect(grantRow).toBeDefined();
  expect(within(grantRow).getByText('Deputy FC')).toBeInTheDocument();
  // #324: the roster is displayed by Team here too. This fixture still carries
  // a username the payload no longer ships, so a card that renders one would
  // show it - and none does.
  expect(screen.queryByText('bob')).not.toBeInTheDocument();
});

// #324: a grant that outlived its Team has no Team identity to name it by, so
// it leaves the member-visible roster on the rules page entirely. It cannot
// leave HERE: this card is the only place the revoke lives, and the account id
// the commissioner-conditional payload carries is what the revoke is built on.
test('a grant with no Team is still listed and still revocable', async () => {
  apiClient.delete.mockResolvedValue({ data: { coCommissioners: [] } });
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    league: league({ co_commissioners: [{ user_id: 2, teamId: null, teamName: null }] }),
  });

  await userEvent.click(screen.getByRole('button', { name: 'Remove Former manager (grant 1) as co-commissioner' }));
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

  await waitFor(() =>
    expect(apiClient.delete).toHaveBeenCalledWith('/api/league/1/co-commissioners/2')
  );
});

// #324, the case that outlives every other: teams.name has no unique
// constraint and CONTEXT.md blesses duplicates, so two grants can share a Team
// name FOREVER. The username used to tell them apart for free. If both revoke
// controls end up with one name, getByRole throws on the ambiguity and the
// commissioner has the same problem the test does.
//
// The two grants share a DATE as well as a name, which is the fixture doing
// the work: with different dates the accessible names differ on the date alone
// and the ordinal revokeLabel adds could be deleted with this test still
// green. Same name and same day is the only case that tests the thing the
// ordinal is there for, and it is reachable - two promotions in one sitting.
test('two co-commissioners with identically named Teams get distinguishable revoke controls', async () => {
  apiClient.delete.mockResolvedValue({ data: { coCommissioners: [] } });
  const SAME_DAY = '2026-08-12T10:00:00.000Z';
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    league: league({
      co_commissioners: [
        { user_id: 2, grantedAt: SAME_DAY, teamId: 2, teamName: 'The Ringers' },
        { user_id: 3, grantedAt: SAME_DAY, teamId: 3, teamName: 'The Ringers' },
      ],
    }),
  });

  const controls = screen.getAllByRole('button', { name: /as co-commissioner$/ });
  expect(controls).toHaveLength(2);
  const names = controls.map((b) => b.getAttribute('aria-label'));
  expect(new Set(names).size).toBe(2);
  // Both still LEAD with the Team, so the accessible name contains the visible
  // label; what follows it is what makes the pair distinct.
  for (const name of names) expect(name).toMatch(/^Remove The Ringers \(/);

  // And the grant date is on the row itself, so the disambiguation is visible
  // and not only announced - here both rows show the same date, which is
  // exactly why the accessible name cannot rest on it.
  expect(screen.getAllByText(/^Co-commissioner since /)).toHaveLength(2);

  // The second control revokes the SECOND grant, not the first with a matching
  // name - the failure a name-matched control would produce.
  await userEvent.click(controls[1]);
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
  await waitFor(() =>
    expect(apiClient.delete).toHaveBeenCalledWith('/api/league/1/co-commissioners/3')
  );
});

test('the owner promotes a member by team id and refreshes', async () => {
  apiClient.post.mockResolvedValue({ data: { coCommissioners: [] } });
  const onRefresh = jest.fn();
  // Alice (teamId 1) created the league, so she is named by ownerTeamId and is
  // never a candidate; the grant target is Bob's team, sent by teamId (#343).
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    league: league({ ownerTeamId: 1, ownerTeamName: "Alice's Team" }),
    onRefresh,
  });

  await userEvent.click(screen.getByRole('combobox', { name: 'Add a co-commissioner' }));
  await userEvent.click(await screen.findByRole('option', { name: "Bob's Team" }));
  await userEvent.click(screen.getByRole('button', { name: 'Promote' }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/league/1/co-commissioners', { teamId: 2 })
  );
  expect(onRefresh).toHaveBeenCalled();
});

test('the creator is never offered as a co-commissioner candidate', async () => {
  // The creator is excluded by Team (ownerTeamId), not by account id (#343).
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    league: league({ ownerTeamId: 1, ownerTeamName: "Alice's Team" }),
  });

  await userEvent.click(screen.getByRole('combobox', { name: 'Add a co-commissioner' }));

  expect(await screen.findByRole('option', { name: "Bob's Team" })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: "Alice's Team" })).not.toBeInTheDocument();
});

// #179: the promote picker once showed "{username} · {team name}"; it lists
// Team names alone now, and the account username can no longer reach it (#343).
test('the promote picker lists candidates by Team name', async () => {
  renderTools({ isOwner: true, teams: usernameDistinctTeams });

  await userEvent.click(screen.getByRole('combobox', { name: 'Add a co-commissioner' }));

  expect(await screen.findByRole('option', { name: 'End Zone Elites' })).toBeInTheDocument();
});

test('an existing co-commissioner is listed and can be revoked after confirming', async () => {
  apiClient.delete.mockResolvedValue({ data: { coCommissioners: [] } });
  const onRefresh = jest.fn();
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    onRefresh,
    league: league({ co_commissioners: [{ user_id: 2, teamId: 2, teamName: "Bob's Team" }] }),
  });

  await userEvent.click(screen.getByRole('button', { name: "Remove Bob's Team (grant 1) as co-commissioner" }));
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

  await waitFor(() =>
    expect(apiClient.delete).toHaveBeenCalledWith('/api/league/1/co-commissioners/2')
  );
  expect(onRefresh).toHaveBeenCalled();
});

test('cancelling the revoke dialog leaves the co-commissioner in place', async () => {
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    league: league({ co_commissioners: [{ user_id: 2, teamId: 2, teamName: "Bob's Team" }] }),
  });

  await userEvent.click(screen.getByRole('button', { name: "Remove Bob's Team (grant 1) as co-commissioner" }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(apiClient.delete).not.toHaveBeenCalled();
});

test('an already-promoted member drops out of the candidate list', () => {
  // Alice (teamId 1) is the creator and Bob (teamId 2) is already a
  // co-commissioner, so no team is left to promote and the picker disables.
  renderTools({
    isOwner: true,
    teams: coCommissionerTeams,
    league: league({
      ownerTeamId: 1,
      ownerTeamName: "Alice's Team",
      co_commissioners: [{ user_id: 2, teamId: 2, teamName: "Bob's Team" }],
    }),
  });

  expect(screen.getByRole('combobox', { name: 'Add a co-commissioner' })).toHaveAttribute('aria-disabled', 'true');
});

// --- Voice (ADR 0069) ---

test('a season league shows the Voice control on General with Neutral selected when narrative_voice is null', () => {
  renderTools({ league: league({ narrative_voice: null }) });

  const group = screen.getByRole('radiogroup', { name: 'Voice' });
  expect(within(group).getByRole('radio', { name: 'Neutral' })).toHaveAttribute('aria-checked', 'true');
  expect(within(group).getByRole('radio', { name: 'Polk High Legend' })).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByText(/never the managers/)).toBeInTheDocument();
});

test('a league with no narrative_voice field at all reads as Neutral', () => {
  renderTools();
  expect(screen.getByRole('radio', { name: 'Neutral' })).toHaveAttribute('aria-checked', 'true');
});

test('a stored Polk High Legend shows as selected', () => {
  renderTools({ league: league({ narrative_voice: 'polk_high_legend' }) });
  expect(screen.getByRole('radio', { name: 'Polk High Legend' })).toHaveAttribute('aria-checked', 'true');
});

test('choosing Polk High Legend saves narrativeVoice through the league settings PUT', async () => {
  const onRefresh = jest.fn();
  apiClient.put.mockResolvedValue({ data: {} });
  renderTools({ onRefresh });

  await userEvent.click(screen.getByRole('radio', { name: 'Polk High Legend' }));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', { narrativeVoice: 'polk_high_legend' }));
  await waitFor(() => expect(onRefresh).toHaveBeenCalled());
});

test('choosing Neutral sends narrativeVoice null', async () => {
  apiClient.put.mockResolvedValue({ data: {} });
  renderTools({ league: league({ narrative_voice: 'polk_high_legend' }) });

  await userEvent.click(screen.getByRole('radio', { name: 'Neutral' }));

  await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', { narrativeVoice: null }));
});

test('a failed Voice save is reported and does not refresh', async () => {
  const onRefresh = jest.fn();
  apiClient.put.mockRejectedValue({ response: { data: { error: 'nope' } } });
  renderTools({ onRefresh });

  await userEvent.click(screen.getByRole('radio', { name: 'Polk High Legend' }));

  expect(await findToast('nope')).toBeInTheDocument();
  expect(onRefresh).not.toHaveBeenCalled();
});

test("a pick'em-only league has no Voice control", () => {
  renderTools({ league: league({ pickem_only: true, season_status: 'regular', min_teams: 2, max_teams: 50 }) });
  expect(screen.queryByRole('radiogroup', { name: 'Voice' })).not.toBeInTheDocument();
});

// --- Pick'em-only leagues ---

const pickemLeague = (overrides = {}) =>
  league({ pickem_only: true, draft_status: 'pending', season_status: 'regular', min_teams: 2, max_teams: 50, ...overrides });

test("a pick'em-only league gets only General Settings and a Season tab, with no fantasy controls", () => {
  renderTools({ league: pickemLeague() });

  expect(screen.getByRole('tab', { name: 'General Settings' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Season' })).toBeInTheDocument();
  for (const name of ['Roster Settings', 'Scoring Settings', 'Playoffs & Schedule', 'Waivers & Trades', 'System Overrides']) {
    expect(screen.queryByRole('tab', { name })).not.toBeInTheDocument();
  }
  // Transactions (adds, drops, waivers, trades) do not exist here.
  expect(screen.queryByRole('checkbox', { name: 'Lock Transactions' })).not.toBeInTheDocument();
  // Membership stays editable all season, up to the pick'em cap.
  expect(screen.getByText('Team limit')).toBeInTheDocument();
  expect(screen.getByLabelText('Max teams')).toHaveAttribute('max', '50');
  expect(screen.queryByLabelText('Min teams')).not.toBeInTheDocument();
  expect(screen.getByText('Remove a team')).toBeInTheDocument();
});

test("the pick'em Season tab explains the automatic season and offers rollover only once it is complete", async () => {
  const { unmount } = renderTools({ league: pickemLeague() });
  await userEvent.click(screen.getByRole('tab', { name: 'Season' }));
  expect(screen.getByText(/weeks follow the NFL calendar/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Start New Season' })).not.toBeInTheDocument();
  // The Season-tab heading (site 1653) is the one subtitle the six-fantasy-tab
  // sweep above cannot reach: the Season tab replaces those tabs in a pick'em
  // league (they are mutually exclusive). Pin it here - level 4, no stray h6 -
  // so all sixteen sites are covered. The fixture sets no current_season, so
  // the label renders its "Season" fallback.
  expect(screen.getByRole('heading', { level: 4, name: 'Season' })).toBeInTheDocument();
  expect(screen.queryAllByRole('heading', { level: 6 })).toHaveLength(0);
  unmount();

  const onRefresh = jest.fn();
  apiClient.post.mockResolvedValue({ data: {} });
  renderTools({ league: pickemLeague({ season_status: 'complete', current_season: 2026 }), onRefresh });
  await userEvent.click(screen.getByRole('tab', { name: 'Season' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start New Season' }));
  // The POST is behind a confirmation now, so the trigger alone sends nothing.
  expect(apiClient.post).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/commissioner/league/1/rollover', {})
  );
  expect(await findToast('New season started!')).toBeInTheDocument();
  expect(onRefresh).toHaveBeenCalled();
});

// A pick'em-only league has no rosters, draft or waivers (ADR 0002), so its
// confirmation must not recite the fantasy list of things being deleted.
test("the pick'em rollover confirmation names archiving and picks, not rosters and drafts", async () => {
  renderTools({ league: pickemLeague({ season_status: 'complete', current_season: 2026 }) });
  await userEvent.click(screen.getByRole('tab', { name: 'Season' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start New Season' }));

  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('archives the 2026 season standings to League History');
  expect(dialog).toHaveTextContent('opens 2027 for picks');
  expect(dialog).not.toHaveTextContent(/roster/i);
  expect(dialog).not.toHaveTextContent(/draft/i);
});

test('a fantasy league keeps the General Settings rollover and shows no Season tab', () => {
  // Season completion is read from the league row (phase), not a standings row.
  renderTools({ league: league({ draft_status: 'complete', season_status: 'complete', current_week: 17 }) });
  expect(screen.queryByRole('tab', { name: 'Season' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start New Season' })).toBeInTheDocument();
});

// The whole point of the guard: rolloverSeason DELETEs team_players,
// draft_picks and waiver_players, cancels pending claims and trades, resets
// FAAB and increments the season, and none of it can be undone. The old button
// fired all of that on one click and toasted "New season started!" before the
// commissioner could have read anything. `aria-describedby` is what makes the
// consequence sentence part of what a screen reader announces on open: MUI
// moves focus to Cancel, so the title and that button are all it would say.
test('Start New Season is guarded by a dialog that names what rollover deletes', async () => {
  apiClient.post.mockResolvedValue({ data: {} });
  const onRefresh = jest.fn();
  const completeLeague = league({
    draft_status: 'complete', season_status: 'complete', current_week: 17, current_season: 2026,
  });
  renderTools({ league: completeLeague, onRefresh });

  await userEvent.click(screen.getByRole('button', { name: 'Start New Season' }));
  expect(apiClient.post).not.toHaveBeenCalled();

  const dialog = screen.getByRole('dialog');
  // The described element is asserted by identity, not by proximity: the same
  // sentence is also rendered above the trigger, and only the one the dialog
  // POINTS at is announced on open.
  const described = within(dialog).getByText(/clears every team's roster/);
  expect(dialog).toHaveAttribute('aria-labelledby');
  expect(dialog).toHaveAttribute('aria-describedby', described.id);
  expect(described).toHaveTextContent('deletes all draft picks');
  expect(described).toHaveTextContent('cancels pending waiver claims and trades');
  expect(described).toHaveTextContent("resets every team's FAAB budget");
  expect(described).toHaveTextContent('This cannot be undone.');
  expect(described).toHaveTextContent('moves to 2027 at week 1');

  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith('/api/commissioner/league/1/rollover', {})
  );
  expect(onRefresh).toHaveBeenCalled();
});

// #956: the server's rollover envelope can carry both a machine code (for a
// caller that branches on it) and a human sentence written for the
// commissioner. The toast used to read the code off `error` unconditionally,
// so a legitimate refusal like this one showed the literal string
// PICKEM_SEASON_RESULT_MISSING instead of the sentence sitting right next to
// it in `message`. Message wins when both are present.
test('Start New Season shows the message, not the code, when the rollover envelope carries both', async () => {
  apiClient.post.mockRejectedValue({
    response: {
      data: {
        error: 'PICKEM_SEASON_RESULT_MISSING',
        message: "Finish scoring this season's last week before starting a new one.",
      },
    },
  });
  renderTools({
    league: league({ draft_status: 'complete', season_status: 'complete', current_season: 2026 }),
  });

  await userEvent.click(screen.getByRole('button', { name: 'Start New Season' }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));

  expect(await findToast("Finish scoring this season's last week before starting a new one."))
    .toBeInTheDocument();
  expect(screen.queryByText('PICKEM_SEASON_RESULT_MISSING')).not.toBeInTheDocument();
});

// The fallback direction: an envelope with no `message` field at all still has
// to show whatever human-readable sentence the server put in `error`.
test('Start New Season falls back to the error field when the envelope carries no message', async () => {
  apiClient.post.mockRejectedValue({
    response: { data: { error: 'The season is already archived.' } },
  });
  renderTools({
    league: league({ draft_status: 'complete', season_status: 'complete', current_season: 2026 }),
  });

  await userEvent.click(screen.getByRole('button', { name: 'Start New Season' }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));

  expect(await findToast('The season is already archived.')).toBeInTheDocument();
});

// The live consumer this ticket must not regress: Manual Score Correction
// branches on the SAME `error` field to lock the control, but only for
// CORRECTION_WINDOW_EXPIRED. A different refusal on the same endpoint (the
// issue's own example) must still show its message via the toast and must
// NOT trip the lock, proving the code-preferring `notify` fix above never
// reaches that branch.
test('Manual Score Correction shows the message and stays unlocked for a refusal other than window-expired', async () => {
  mockNamed({
    '/matchups': loose({
      data: [
        { id: 9, season: 2026, week: 3, home_team_id: 1, away_team_id: 2, home_score: 100, away_score: 90, home_team_name: "Alice's Team", away_team_name: "Bob's Team" },
      ],
    }, 'suffix'),
  });
  apiClient.post.mockRejectedValue({
    response: {
      status: 503,
      data: {
        code: 'DATABASE_TEMPORARILY_UNAVAILABLE',
        message: 'The database is temporarily unavailable. Try again shortly.',
      },
    },
  });
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'System Overrides' }));

  const teamSelects = screen.getAllByLabelText('Team');
  await userEvent.click(teamSelects[2]);
  await userEvent.click(await screen.findByRole('option', { name: "Alice's Team" }));
  await userEvent.click(screen.getByLabelText('Week'));
  await userEvent.click(await screen.findByRole('option', { name: 'Week 3' }));

  expect(await screen.findByText(/Current score:/)).toBeInTheDocument();
  const adjustmentInput = screen.getByLabelText('Adjustment (+/-)');
  await userEvent.type(adjustmentInput, '5');
  const submitButton = screen.getByRole('button', { name: 'Apply Correction' });
  await userEvent.click(submitButton);

  expect(await findToast('The database is temporarily unavailable. Try again shortly.'))
    .toBeInTheDocument();
  expect(screen.queryByText('DATABASE_TEMPORARILY_UNAVAILABLE')).not.toBeInTheDocument();
  expect(submitButton).not.toBeDisabled();
});

test('cancelling the rollover dialog sends nothing', async () => {
  renderTools({
    league: league({ draft_status: 'complete', season_status: 'complete', current_season: 2026 }),
  });

  await userEvent.click(screen.getByRole('button', { name: 'Start New Season' }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(apiClient.post).not.toHaveBeenCalled();
});

// It is the last thing on the tab, not the third thing: the only irreversible
// league-wide write on General used to sit above Team limits in a filled green
// button whose hue is identical to Approve on the same tab. It is deliberately
// NOT inside the "Remove a team" Paper, whose body at season-complete is
// already the phase-refusal branch.
test('the rollover lives in a Danger zone region that is the last thing on the tab', () => {
  renderTools({
    league: league({ draft_status: 'complete', season_status: 'complete', current_season: 2026 }),
    teams: usernameDistinctTeams,
    viewerTeamId: 99,
  });

  const dangerZone = screen.getByTestId('commissioner-danger-zone');
  expect(within(dangerZone).getByRole('button', { name: 'Start New Season' })).toBeInTheDocument();
  expect(within(dangerZone).getByText('Danger zone')).toBeInTheDocument();
  // Not nested in the destructive Paper above it, and after it in DOM order.
  const removeSection = screen.getByTestId('remove-team-refused');
  expect(dangerZone.contains(removeSection)).toBe(false);
  expect(removeSection.compareDocumentPosition(dangerZone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

// Hash-only navigation between two leagues keeps the league dashboard page
// (and this component) mounted, so a fantasy tab left selected must not carry
// over into a pick'em-only league. Rendered without renderWithProviders so the rerender
// keeps the same tree shape and the component instance (and its tab state).
const StableShell = ({ children }) => (
  <Provider store={configureMockStore([])({ user: {}, errors: { loginMessage: '', registrationMessage: '' } })}>
    <MemoryRouter useTransitions={false}>
      <SnackbarProvider>{children}</SnackbarProvider>
    </MemoryRouter>
  </Provider>
);

test("a fantasy tab left selected does not survive a switch to a pick'em-only league (hash-only navigation keeps the component mounted)", async () => {
  const { rerender } = render(
    <StableShell>
      <CommissionerTools leagueId={1} league={league()} teams={teams} viewerTeamId={1} onRefresh={jest.fn()} />
    </StableShell>
  );
  // MUI's Tabs indicator repositions via a MutationObserver that fires
  // asynchronously after mount, outside render()'s own synchronous act()
  // flush, but that reposition only moves the underline - the tab itself is
  // already in the DOM to click, and userEvent awaits its own act-wrapped
  // work (docs/adr/0007), so there is nothing to settle before interacting.
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));
  expect(screen.getByRole('button', { name: 'Save Scoring Settings' })).toBeInTheDocument();

  rerender(
    <StableShell>
      <CommissionerTools leagueId={2} league={pickemLeague({ id: 2 })} teams={teams} viewerTeamId={1} onRefresh={jest.fn()} />
    </StableShell>
  );
  // The rerender swaps in a whole new tab set, so this fallback to General
  // Settings is this test's own claim to await - awaiting it (rather than a
  // guessed settle-hop count) is also what gives MUI's Tabs component, whose
  // own indicator-repositioning MutationObserver fires from this rerender
  // too, the turn it needs to land its update inside act (verified: without
  // this await, MUI's ForwardRef(Tabs) throws "not wrapped in act(...)").
  await waitFor(() => expect(screen.getByRole('tab', { name: 'General Settings' })).toHaveAttribute('aria-selected', 'true'));
  expect(screen.queryByRole('button', { name: 'Save Scoring Settings' })).not.toBeInTheDocument();
  expect(screen.getByText('Remove a team')).toBeInTheDocument(); // the General panel body is showing
  expect(screen.queryByRole('tab', { name: 'Scoring Settings' })).not.toBeInTheDocument();
});

test("a pick'em-only league edits only its max teams (min gates nothing without a draft)", async () => {
  apiClient.put.mockResolvedValue({ data: {} });
  renderTools({ league: pickemLeague({ min_teams: 2, max_teams: 20 }) });

  expect(screen.queryByLabelText('Min teams')).not.toBeInTheDocument();
  const max = screen.getByLabelText('Max teams');
  await userEvent.clear(max);
  await userEvent.type(max, '12');
  await userEvent.click(screen.getByRole('button', { name: 'Save Limits' }));

  // handleSaveLimits awaits apiClient.put before its own notify()/onRefresh()
  // calls, so asserting on the call alone resolves before that trailing
  // consequence lands. Await the visible toast instead, matching the other
  // save-settings tests in this file - by the time it appears, the put call
  // has already happened with its final args, so no separate waitFor is
  // needed for that.
  expect(await findToast('Team limits updated')).toBeInTheDocument();
  expect(apiClient.put).toHaveBeenCalledWith('/api/league/1', { maxTeams: 12 });
});

// --- Settings freeze keys on League phase (#57) ---
// The greyed-out state follows the same past-pre-draft rule the server's
// frozenSettingKeys enforces, so the UI never offers an edit the server
// refuses for phase reasons: frozen for the whole fantasy season (including
// after it completes), never for a pick'em-only league (it has no draft).

test('the freeze holds all season for a fantasy league: roster, scoring, playoff structure and team limits stay locked once the season is complete', async () => {
  mockScoringRules();
  renderTools({ league: league({ draft_status: 'complete', season_status: 'complete', current_week: 17 }) });

  expect(screen.queryByLabelText('Min teams')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save Limits' })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  expect(screen.getByRole('button', { name: 'Save Roster Settings' })).toBeDisabled();

  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));
  expect(await screen.findByRole('button', { name: 'Save Scoring Settings' })).toBeDisabled();

  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));
  expect(screen.getByRole('button', { name: 'Save Playoff Settings' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save Trade Deadline' })).toBeEnabled();
});

test("a pick'em-only league's team limit stays editable whatever its draft or season status (nothing is draft-frozen without a draft)", () => {
  renderTools({ league: pickemLeague({ draft_status: 'complete', season_status: 'complete', max_teams: 20 }) });
  expect(screen.getByLabelText('Max teams')).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Save Limits' })).toBeEnabled();
});

// --- Unsaved edits survive a tab change and a collapse (T10) ---
//
// Every panel used to hold its edits in local `useState` below TWO unmounting
// boundaries: `{tab === 'roster' && <RosterSettingsPanel/>}` here, and
// `{adminOpen && <CommissionerTools/>}` in CommissionerPanel. So a commissioner
// hand-tuning forty scoring leaves who checked one roster slot lost all of it,
// silently, with no dirty flag anywhere in either directory. The edits now live
// in one `drafts` object owned by CommissionerTools, handed across the collapse
// through a module stash.

test('scoring edits survive a tab change', async () => {
  mockScoringRules();
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Scoring Settings' }));

  const touchdownField = await screen.findByLabelText('Touchdown');
  await userEvent.clear(touchdownField);
  await userEvent.type(touchdownField, '9');
  expect(touchdownField).toHaveValue(9);

  await userEvent.click(screen.getByRole('tab', { name: /^Roster Settings/ }));
  expect(screen.queryByLabelText('Touchdown')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('tab', { name: /^Scoring Settings/ }));
  expect(await screen.findByLabelText('Touchdown')).toHaveValue(9);
  // And the defaults are NOT re-read on the way back: that refetch, which
  // rebuilt the rules from scratch, was the mechanism of the data loss.
  expect(apiClient.get.mock.calls.filter(([url]) => url === '/api/scoring/rules')).toHaveLength(1);
});

test('roster edits survive a tab change', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  await userEvent.click(screen.getByRole('button', { name: '+ Add Slot' }));
  const nameFields = screen.getAllByLabelText('Slot Name');
  await userEvent.type(nameFields[nameFields.length - 1], 'SFLX');

  await userEvent.click(screen.getByRole('tab', { name: /^General Settings/ }));
  await userEvent.click(screen.getByRole('tab', { name: /^Roster Settings/ }));

  expect(screen.getAllByLabelText('Slot Name').map((el) => el.value)).toEqual(['QB', 'FLEX', 'SFLX']);
});

test('unsaved edits survive a collapse and re-expand of the disclosure above', async () => {
  const { unmount } = renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Playoffs & Schedule' }));
  await userEvent.click(screen.getByLabelText('Playoff Teams'));
  await userEvent.click(await screen.findByRole('option', { name: '8 teams' }));

  // CommissionerPanel renders `{adminOpen && <CommissionerTools/>}`, so
  // collapsing it is exactly this unmount.
  unmount();
  renderTools();

  await userEvent.click(screen.getByRole('tab', { name: /^Playoffs & Schedule/ }));
  expect(screen.getByLabelText('Playoff Teams')).toHaveTextContent('8 teams');
});

// One league's unsaved edits are never offered as another league's. A hash-only
// hop between leagues keeps this component mounted, which is the same case the
// tab derivation answers.
test('unsaved edits do not cross a league change', async () => {
  const { rerender } = render(
    <StableShell>
      <CommissionerTools leagueId={1} league={league()} teams={teams} viewerTeamId={1} onRefresh={jest.fn()} />
    </StableShell>
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  await userEvent.click(screen.getByRole('button', { name: '+ Add Slot' }));
  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(3);

  rerender(
    <StableShell>
      <CommissionerTools leagueId={2} league={league({ id: 2 })} teams={teams} viewerTeamId={1} onRefresh={jest.fn()} />
    </StableShell>
  );
  // The rerender swaps the whole tab set, so this clean tab name (no "Unsaved"
  // marker carried over from league 1) is the claim to await.
  await userEvent.click(await screen.findByRole('tab', { name: 'Roster Settings' }));
  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(2);
});

// WCAG 1.4.1: the marker is a square AND the words "Unsaved changes", never the
// square alone. The words are what the tab's accessible name gains, so the state
// is in the accessibility tree and not only in a colour, and they are announced
// as a status. The same marker repeats beside that tab's Save.
test('a tab with unsaved edits is marked by a square and by the text Unsaved changes', async () => {
  renderTools();
  expect(screen.getByRole('tab', { name: 'Roster Settings' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  await userEvent.click(screen.getByRole('button', { name: '+ Add Slot' }));

  const dirtyTab = screen.getByRole('tab', { name: 'Roster Settings Unsaved changes' });
  expect(within(dirtyTab).getByTestId('unsaved-mark')).toBeInTheDocument();
  expect(within(dirtyTab).getByRole('status')).toHaveTextContent('Unsaved changes');
  expect(screen.getByRole('tab', { name: 'General Settings' })).toBeInTheDocument();
});

test('editing a Waivers Trades field marks that tab, and its Save, with the text Unsaved changes', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Waivers & Trades' }));
  await userEvent.click(screen.getByRole('radio', { name: 'FAAB (Bidding)' }));

  const dirtyTab = screen.getByRole('tab', { name: 'Waivers & Trades Unsaved changes' });
  expect(within(dirtyTab).getByText('Unsaved changes')).toBeInTheDocument();
  // One status in the tab, repeated beside this tab's Save.
  const statuses = screen.getAllByRole('status');
  expect(statuses).toHaveLength(2);
  statuses.forEach((status) => expect(status).toHaveTextContent('Unsaved changes'));
});

test('the stepper moves a value by one and stops at its bounds', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  const ir = screen.getByLabelText('IR Slots');
  expect(ir).toHaveValue(1);

  await userEvent.click(screen.getByRole('button', { name: 'Increase IR Slots' }));
  expect(ir).toHaveValue(2);
  await userEvent.click(screen.getByRole('button', { name: 'Decrease IR Slots' }));
  await userEvent.click(screen.getByRole('button', { name: 'Decrease IR Slots' }));
  expect(ir).toHaveValue(0);
  // aria-disabled, not disabled: the button just pressed at the bound keeps focus, and a further press does nothing.
  const down = screen.getByRole('button', { name: 'Decrease IR Slots' });
  expect(down).toHaveAttribute('aria-disabled', 'true');
  expect(down).toHaveFocus();
  await userEvent.click(down);
  expect(ir).toHaveValue(0);
});

test('opening the Remove confirm puts focus on Cancel, and Remove is a ghost, not a fill', async () => {
  renderTools({ teams: usernameDistinctTeams, viewerTeamId: 99 });
  await userEvent.click(screen.getByRole('button', { name: 'Remove Gridiron Gurus' }));

  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  expect(within(dialog).getByRole('button', { name: 'Remove Team' })).toHaveAttribute('data-variant', 'ghost');
});

test('the tools render no filled action outside a dialog', async () => {
  renderTools({ league: league({ is_public: true, join_approval: true }) });
  for (const name of ['General Settings', 'Roster Settings', 'Scoring Settings', 'Playoffs & Schedule', 'Waivers & Trades', 'System Overrides']) {
    await userEvent.click(screen.getByRole('tab', { name }));
    // PsButton stamps data-variant on every action; no testing-library query reaches an attribute.
    // eslint-disable-next-line testing-library/no-node-access
    expect(document.querySelectorAll('[data-variant="fill"]')).toHaveLength(0);
  }
});

// Saving is what clears the marker: the values just posted ARE the settings
// now, so the baseline moves to them rather than the draft being dropped (which
// would flash the pre-save values until the refetch lands).
test('saving clears the unsaved marker without discarding the values on screen', async () => {
  apiClient.put.mockResolvedValue({});
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  const bench = screen.getByLabelText('Bench Slots');
  await userEvent.clear(bench);
  await userEvent.type(bench, '6');
  expect(screen.getByRole('tab', { name: 'Roster Settings Unsaved changes' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Save Roster Settings' }));
  expect(await findToast('Roster settings saved')).toBeInTheDocument();

  expect(screen.getByRole('tab', { name: 'Roster Settings' })).toBeInTheDocument();
  expect(screen.queryByTestId('unsaved-mark')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Bench Slots')).toHaveValue(6);
});

// Discarding is now the only way to lose an edit, so it is the one thing that
// has to be confirmed.
test('discarding unsaved edits is confirmed first, and restores the saved settings', async () => {
  renderTools();
  await userEvent.click(screen.getByRole('tab', { name: 'Roster Settings' }));
  await userEvent.click(screen.getByRole('button', { name: '+ Add Slot' }));
  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(3);

  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(3);

  // MUI keeps the dialog mounted through its exit transition, with the rest of
  // the tree still aria-hidden behind it, so the trigger is awaited by role
  // rather than queried the instant the click resolves.
  await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
  const dialog = screen.getByRole('dialog');
  const described = within(dialog)
    .getByText('The Roster Settings tab goes back to the settings saved for this league. Nothing that is already saved changes.');
  expect(dialog).toHaveAttribute('aria-labelledby');
  expect(dialog).toHaveAttribute('aria-describedby', described.id);
  await userEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));

  expect(screen.getAllByLabelText('Slot Name')).toHaveLength(2);
  expect(screen.queryByTestId('commissioner-unsaved-bar')).not.toBeInTheDocument();
});

// --- Targets, labels and the tab strip (T10) ---

// An `sx`/styled rule is neither laid out nor computed by jsdom, but emotion
// inserts it into `document.styleSheets` under the element's generated class
// (PickWeek.test.jsx and GameCenterPage.test.jsx read layout rules the same
// way). This gathers the declarations of every rule whose selector names both
// that class and `fragment`, descending into `@media` blocks, which is where
// MUI puts the responsive halves.
const declarationsFor = (el, fragment) => {
  const cls = Array.from(el.classList).find((c) => c.startsWith('css-'));
  const found = [];
  const walk = (rules) => Array.from(rules || []).forEach((rule) => {
    if (rule.cssRules) walk(rule.cssRules);
    if (rule.selectorText && rule.selectorText.includes(`.${cls}`) && rule.selectorText.includes(fragment)) {
      found.push(rule.style.cssText);
    }
  });
  Array.from(document.styleSheets).forEach((sheet) => walk(sheet.cssRules));
  return found;
};

// The strongest action in the file had the weakest affordance: a bare 36px
// trash glyph in a `secondaryAction` slot. It is a labelled control now, and
// the accessible name still carries the Team name, which is what tells two
// rows apart.
test('removing a team is a labelled control, not a bare glyph', () => {
  renderTools({ viewerTeamId: 99, teams: usernameDistinctTeams });

  const remove = screen.getByRole('button', { name: 'Remove Gridiron Gurus' });
  expect(remove).toHaveTextContent('Remove');
  expect(remove.tagName).toBe('BUTTON');
});

// MUI 5.16 defaults `allowScrollButtonsMobile` to false, so `scrollButtons="auto"`
// resolved to `display: none` below sm and a 288px strip showed one and a half
// of six tabs with no affordance that the rest existed. The mobile-hiding rule
// is emitted only when the flag is off, so its absence is what pins the flag.
test('the tab strip keeps its scroll buttons at phone widths', () => {
  renderTools();
  expect(screen.getByRole('tablist', { name: 'Commissioner tools sections' })).toBeInTheDocument();

  // The buttons themselves are not in the DOM under jsdom (`scrollButtons="auto"`
  // renders them only when there is real overflow, and jsdom measures every
  // width as 0), so the flag is read off the rule MUI emits for them: the Tabs
  // root carries `& .MuiTabs-scrollButtons { @media down(sm) { display: none } }`
  // exactly when `allowScrollButtonsMobile` is off (Tabs.js keys it on
  // `scrollButtonsHideMobile: !allowScrollButtonsMobile`). That rule sits
  // inside an `@media` block, so the walk descends into those.
  const declarations = declarationsFor(screen.getByTestId('commissioner-tabs'), 'MuiTabs-scrollButtons');
  expect(declarations.join(' ')).not.toMatch(/display: *none/);
});
