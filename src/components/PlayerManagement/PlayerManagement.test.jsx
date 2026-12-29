import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, useLocation, useNavigate } from "react-router-dom";
import renderWithProviders from "../../test-utils/renderWithProviders";
import apiClient from "../../api/apiClient";
import { useLeague } from "../../hooks/useLeague";
import { DEFAULT_ROSTER_SLOTS } from "../../lib/draftSim/templates";
import { claimDevice, readDeviceCopy, saveDeviceCopy, startDeviceSession } from "../../lib/deviceCopy";
import { invalidate, setResource } from "../../lib/resourceCache";
import PlayerManagement from "./PlayerManagement";
import { SnackbarProvider } from "../Snackbar/SnackbarProvider";

jest.mock("../../api/apiClient", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

// The league hook is mocked directly, the same way the matchup detail test
// mocks it (src/pages/matchup/MatchupPage.test.jsx, ~177), rather than
// through apiClient: PlayerManagement reads the selected league's roster
// template through useLeague, a separate read from the `/api/league` list
// mockBrowser below already stands up for the League dropdown.
jest.mock("../../hooks/useLeague", () => ({
  useLeague: jest.fn(),
}));

// Prop recorders over the real slices (spec #2453).
const mockSpy = { pool: jest.fn(), row: jest.fn(), head: jest.fn(), card: jest.fn() };
// A device-copy test drives the list itself: the pool it renders stands in for the real one (ADR 0074).
let mockPoolStub = null;
jest.mock("../../widgets/player-pool", () => {
  const actual = jest.requireActual("../../widgets/player-pool");
  const React = require("react");
  const PlayerPool = React.forwardRef((props, ref) => {
    mockSpy.pool(props);
    if (mockPoolStub) return mockPoolStub(props);
    return <actual.PlayerPool ref={ref} {...props} />;
  });
  return { ...actual, PlayerPool };
});
jest.mock("../../widgets/player-row", () => {
  const actual = jest.requireActual("../../widgets/player-row");
  const PlayerRow = (props) => {
    mockSpy.row(props);
    return <actual.default {...props} />;
  };
  const PlayerRowTableHead = (props) => {
    mockSpy.head(props);
    return <actual.PlayerRowTableHead {...props} />;
  };
  return { ...actual, __esModule: true, default: PlayerRow, PlayerRowTableHead };
});
jest.mock("../../widgets/player-decision-card", () => {
  const actual = jest.requireActual("../../widgets/player-decision-card");
  const PlayerDecisionCard = (props) => {
    mockSpy.card(props);
    return <actual.default {...props} />;
  };
  return { ...actual, __esModule: true, default: PlayerDecisionCard };
});

const player = (overrides = {}) => ({
  id: 1,
  name: "Patrick Mahomes",
  position: "QB",
  nfl_team: "Kansas City Chiefs",
  availability: { state: "free_agent", teamId: null, teamName: null, availableAt: null },
  projWeek: { week: 3, points: 22.4 },
  ros: { points: 210.5, perGame: 17.5, posRank: null, throughWeek: 17 },
  weeks: [{ week: 3, points: 22.4 }],
  ownership: null,
  upgrade: null,
  watching: false,
  ...overrides,
});
const league = {
  id: 1,
  name: "Sunday Ballers",
  draft_status: "complete",
  season_status: "regular",
  waiver_type: "faab",
  my_team_faab_remaining: 72,
  best_ball: false,
};
const priorityLeague = { ...league, waiver_type: "priority", my_team_waiver_priority: 3 };
// Roster templates a league's `roster_slots` can carry (#1419), mirroring
// the shapes CommissionerTools.jsx's own LINEUP_TEMPLATES stamp into a real
// league and templates.js's own IDP_LINEUP/SUPERFLEX_LINEUP.
const SUPERFLEX_SLOTS = [
  ...DEFAULT_ROSTER_SLOTS,
  { key: "SFLX", count: 1, eligiblePositions: ["QB", "RB", "WR", "TE"] },
];
const IDP_SLOTS = [
  ...DEFAULT_ROSTER_SLOTS,
  { key: "DL", count: 1, eligiblePositions: ["DL"] },
  { key: "LB", count: 1, eligiblePositions: ["LB"] },
  { key: "DB", count: 1, eligiblePositions: ["DB"] },
];
const FULL_SLOTS = [
  ...DEFAULT_ROSTER_SLOTS,
  { key: "SFLX", count: 1, eligiblePositions: ["QB", "RB", "WR", "TE"] },
  { key: "DL", count: 1, eligiblePositions: ["DL"] },
  { key: "LB", count: 1, eligiblePositions: ["LB"] },
  { key: "DB", count: 1, eligiblePositions: ["DB"] },
];

const originalMatchMedia = window.matchMedia;

function mockBrowser({
  players = [player()],
  leagues = [league],
  totalPages = 1,
  total = players.length,
  context,
  roster = [],
  // The selected league's own detail row, through useLeague - defaults to
  // the first dropdown league (a row with no `roster_slots`, so chips fall
  // back to the canonical DEFAULT_ROSTER_SLOTS set). Pass a row with its own
  // `roster_slots` to exercise a real template's chips, or `null` to model
  // "no league selected".
  templateLeague = leagues[0] ?? null,
  templateLeagueLoading = false,
  myClaims = [],
  claimsAfterAction = null,
  deferWaiverRefresh = false,
  rejectWaiverRefresh = false,
} = {}) {
  let actionDone = false;
  let resolveWaiverRefresh;
  const deferredWaiverRefresh = deferWaiverRefresh ? new Promise((resolve) => { resolveWaiverRefresh = resolve; }) : null;

  if (claimsAfterAction) apiClient.post.mockImplementation(async () => { actionDone = true; return {}; });
  apiClient.get.mockImplementation((url) => {
    if (url === "/api/league") return Promise.resolve({ data: leagues });
    if (url.startsWith("/api/team/roster")) return Promise.resolve({ data: roster });
    if (url.startsWith("/api/waivers?")) {
      // Handle the post-action refresh read with deferred/rejecting behavior
      if (actionDone) {
        if (deferWaiverRefresh) {
          return deferredWaiverRefresh.then(() =>
            Promise.resolve({ data: { myClaims: claimsAfterAction } })
          );
        }
        if (rejectWaiverRefresh) {
          return Promise.reject(new Error("Waiver refresh failed"));
        }
        return Promise.resolve({ data: { myClaims: claimsAfterAction } });
      }
      return Promise.resolve({ data: { myClaims } });
    }
    if (url === "/api/players")
      return Promise.resolve({
        data: {
          players,
          totalPages,
          total,
          context:
            context === undefined
              ? {
                  leagueName: "Sunday Ballers",
                  rosterCount: 8,
                  rosterCapacity: 14,
                  waiverType: "faab",
                  faabRemaining: 72,
                }
              : context,
        },
      });
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });

  // Make resolveWaiverRefresh available for tests that need to control resolution timing
  if (deferWaiverRefresh) {
    mockBrowser.resolveWaiverRefresh = resolveWaiverRefresh;
  }

  useLeague.mockReturnValue({
    league: templateLeague,
    viewerTeamId: null,
    loading: templateLeagueLoading,
    error: null,
  });
}

beforeEach(() => {
  // A safe default so a test that never calls mockBrowser (it stubs
  // apiClient.get itself) still gets a defined useLeague() return instead of
  // undefined destructuring. mockBrowser overrides this per test as needed.
  useLeague.mockReturnValue({ league: null, viewerTeamId: null, loading: false, error: null });
});

afterEach(() => {
  jest.clearAllMocks();
  window.matchMedia = originalMatchMedia;
  mockPoolStub = null;
});

// The shared store and the device copy hold no earlier test's data (ADR 0074): each test starts on an empty device.
beforeEach(() => {
  startDeviceSession();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
});

// #3096: the lineup is set once the draft is done, so the head names no lineup before it starts or while it runs.
test.each(["pending", "active"])("#3096: a league whose draft is %s offers no Set lineup link", async (draftStatus) => {
  mockBrowser({ leagues: [{ ...league, draft_status: draftStatus }] });
  renderWithProviders(<PlayerManagement />);
  await screen.findByTestId("players-phase-note");
  // Any lineup-named link, not only "Set lineup": a check on one label alone would miss a lineup link under another name.
  expect(screen.queryByRole("link", { name: /lineup/i })).not.toBeInTheDocument();
});

test("renders the Players page header without duplicate roster management", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />);

  expect(
    await screen.findByRole("heading", { level: 1, name: "Players" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("link", { name: "Set lineup" }),
  ).toHaveAttribute("href", "/league/1/lineup");
  expect(
    screen.queryByRole("heading", { name: "My Roster" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Remove" }),
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith("/api/players", {
      // Formal review formal-1310-f1: Upgrade is the default sort once a
      // league is selected in a non-best-ball league. "All" sends no
      // position filter at all (#1419): it relies on the server's
      // league-scoped gate rather than a literal position=All.
      params: { page: 1, sort: "upgrade", dir: "asc", leagueId: 1, view: "cards" },
    }),
  );
});

test("formal-1310-f1: Upgrade is the default sort only with a selected, non-best-ball league; no league or best ball stays ADP; an explicit ?sort= still wins", async () => {
  mockBrowser({ leagues: [{ ...league, best_ball: true }] });
  renderWithProviders(<PlayerManagement />);

  await screen.findByTestId("player-row");
  await waitFor(() => {
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls.at(-1)[1].params.sort).toBe("adp");
  });
});

test("formal-1310-f1: an explicit ?sort= wins over the contextual Upgrade default", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />, {
    route: "/player?league=1&sort=name",
    path: "/player",
  });

  await waitFor(() => {
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls.at(-1)[1].params.sort).toBe("name");
  });
});

// #1307, ADR 0040: PlayerManagement opens the Decision card (context derived
// from the row's own availability) instead of PlayerQuickView.
test("clicking a free-agent player's name opens the Decision card with an Add-to-roster action, not PlayerQuickView", async () => {
  mockBrowser({ players: [player({ id: 3, name: "Free Roamer" })] });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Free Roamer" }));

  const card = await screen.findByTestId("decision-card");
  expect(within(card).getByRole("heading", { name: "Free Roamer" })).toBeInTheDocument();
  expect(within(card).getByTestId("add-player-action")).toBeInTheDocument();
  expect(screen.queryByTestId("quickview-content")).not.toBeInTheDocument();
});

// Formal review round 1, f1 (blocker): opening one of the caller's OWN
// players (availability.state "my_team") used to crash in isEligibleMove
// on an entry with no eligibleSlots, since this page has no lineup wiring
// at all to give the card.
test("clicking one of the caller's own players' name opens the Decision card without crashing, and renders an Open lineup link", async () => {
  mockBrowser({
    players: [player({ id: 5, name: "My Own Guy", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } })],
  });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "My Own Guy" }));

  const card = await screen.findByTestId("decision-card");
  expect(within(card).getByRole("heading", { name: "My Own Guy" })).toBeInTheDocument();
  expect(within(card).getByTestId("decision-card-open-lineup")).toHaveAttribute(
    "href",
    "/league/1/lineup",
  );
  expect(within(card).queryByTestId("decision-card-bench-action")).not.toBeInTheDocument();
  // #1513: myTeam({ managed: false }) carries no onSwap, so lineupManaged
  // stays false and Drop renders no more than Bench/Start does.
  expect(within(card).queryByTestId("decision-card-drop")).not.toBeInTheDocument();
});

// Formal review round 1, f3: without a roster prop, the required drop pick
// at capacity has no options and Add never enables.
test("at roster capacity, the free-agent drop pick lists the caller's own roster", async () => {
  mockBrowser({
    players: [player({ id: 6, name: "Waiting Room" })],
    context: {
      leagueName: "Sunday Ballers",
      rosterCount: 16,
      rosterCapacity: 16,
      waiverType: "faab",
      faabRemaining: 72,
    },
    roster: [
      { id: 30, name: "Bench Guy", position: "WR", projected_weekly_points: 3.2 },
      { id: 31, name: "Star Player", position: "RB", projected_weekly_points: 22 },
    ],
  });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Waiting Room" }));
  const action = await screen.findByTestId("add-player-action");
  await userEvent.click(within(action).getByLabelText("Drop a player"));

  const options = await screen.findAllByRole("option");
  expect(within(options[1]).getByText(/Bench Guy/)).toBeInTheDocument();
  expect(within(options[2]).getByText(/Star Player/)).toBeInTheDocument();
});

// #1310, ADR 0040: the row's action follows the state - Add, Claim, Trade,
// Drop - and NO row ever renders a disabled "Rostered" button (the red
// tell this ticket replaces: a rostered player is always tradeable).
test("renders the server-authoritative availability actions, state-driven", async () => {
  mockBrowser({
    players: [
      player({ id: 1, name: "Free Agent" }),
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: "2026-09-17T07:00:00.000Z" } }),
      player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } }),
      player({
        id: 4,
        name: "Rival Player",
        availability: { state: "rostered", teamId: 9, teamName: "Rival Squad", availableAt: null },
      }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  expect(
    await screen.findByRole("button", { name: "Claim On Waivers" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeEnabled();
  expect(screen.queryByRole("link", { name: "Lineup" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Rostered" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Trade for Rival Player" })).toBeEnabled();
  expect(
    screen.getAllByRole("button", { name: "Add Free Agent" }),
  ).toHaveLength(1);
  // Status now names the owning team (ADR 0040 Lead correction item 2) -
  // the opposite of the old PlayerQuickView-era rule this replaces.
  expect(screen.getByText("Rival Squad")).toBeInTheDocument();
});

// #1513: the Decision card's own build - rostered({ availability }) - shows
// Propose trade, not the Open lineup link a my_team player gets.
test("clicking a rostered player's name opens the Decision card with a Propose trade action", async () => {
  mockBrowser({
    players: [
      player({
        id: 4,
        name: "Rival Player",
        availability: { state: "rostered", teamId: 9, teamName: "Rival Squad", availableAt: null },
      }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Rival Player" }));

  const card = await screen.findByTestId("decision-card");
  expect(within(card).getByTestId("decision-card-propose-trade")).toBeInTheDocument();
  expect(within(card).queryByTestId("decision-card-open-lineup")).not.toBeInTheDocument();
});

test("a rostered row's Trade action deep-links into TradeCenter with the owning team and this player preselected", async () => {
  mockBrowser({
    players: [
      player({
        id: 4,
        name: "Rival Player",
        availability: { state: "rostered", teamId: 9, teamName: "Rival Squad", availableAt: null },
      }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  expect(await screen.findByRole("link", { name: "Trade for Rival Player" })).toHaveAttribute(
    "href",
    "/league/1/trades?receivingTeamId=9&playerId=4",
  );
});

test("priority league: Claim submits a waiver claim directly, through the same claim-player feature WaiverWire's own dialog uses", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
  });
  apiClient.post.mockResolvedValue({});
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith("/api/waivers/claim", {
      leagueId: 1,
      playerId: 2,
      dropPlayerId: null,
      bid: 0,
    }),
  );
});

// #3091: a waivers row whose player is one of the manager's pending claims reads "Claim #n", a link to the
// Waivers page with the Waivers page's own helper, in priority and FAAB leagues alike.
test("a waivers row claimed by the manager reads Claim #1 as a link to the Waivers page, in a priority league (#3091)", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    myClaims: [{ id: 7, status: "pending", player_id: 2, player_name: "On Waivers", claim_order: 1 }],
  });
  renderWithProviders(<PlayerManagement />);

  const link = await screen.findByRole("link", { name: "Claim #1 On Waivers" });
  expect(link).toHaveAttribute("href", "/league/1/waivers");
  expect(link).toHaveAccessibleDescription("You already have a pending claim on this player.");
  expect(screen.queryByRole("button", { name: "Claim On Waivers" })).not.toBeInTheDocument();
});

test("a waivers row claimed by the manager reads Claim #1 as a link to the Waivers page, in a FAAB league (#3091)", async () => {
  mockBrowser({
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    myClaims: [{ id: 7, status: "pending", player_id: 2, player_name: "On Waivers", claim_order: 1 }],
  });
  renderWithProviders(<PlayerManagement />);

  expect(await screen.findByRole("link", { name: "Claim #1 On Waivers" })).toHaveAttribute("href", "/league/1/waivers");
  expect(screen.queryByRole("button", { name: "Claim On Waivers" })).not.toBeInTheDocument();
});

test("after a row Claim, the next pending-claims read turns that row into the Claim #1 link without a reload (#3091)", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    claimsAfterAction: [{ id: 7, status: "pending", player_id: 2, player_name: "On Waivers", claim_order: 1 }],
  });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  expect(await screen.findByRole("link", { name: "Claim #1 On Waivers" })).toHaveAttribute("href", "/league/1/waivers");
});

// #3091: the Claim button and the rostered row's Trade link name their player, as Add and Drop already do.
test("a waivers row's Claim and a rostered row's Trade name their player (#3091)", async () => {
  mockBrowser({
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
      player({ id: 4, name: "Rival Player", availability: { state: "rostered", teamId: 9, teamName: "Rival Squad", availableAt: null } }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  expect(await screen.findByRole("button", { name: "Claim On Waivers" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Trade for Rival Player" })).toBeInTheDocument();
});

// #1576: in a FAAB league a one-tap claim would silently post a $0 bid that
// loses to any $1 bid, so the row's Claim opens the Decision card where the
// bid and drop are collected.
test("FAAB league: the row's Claim opens the Decision card claim action and does not post a claim (#1576)", async () => {
  mockBrowser({
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  expect(await screen.findByTestId("claim-player-action")).toBeInTheDocument();
  expect(apiClient.post).not.toHaveBeenCalled();
});

test("Pending claims link shows the manager's pending count and routes to the Waiver wire (#1575)", async () => {
  mockBrowser({
    myClaims: [{ id: 1, status: "pending" }, { id: 2, status: "pending" }, { id: 3, status: "processed" }],
  });
  renderWithProviders(<PlayerManagement />);

  const link = await screen.findByRole("link", { name: "Pending claims (2)" });
  expect(link).toHaveAttribute("href", "/league/1/waivers");
});

test("Pending claims link is hidden in a best ball league (#1575)", async () => {
  const bb = { ...league, best_ball: true };
  mockBrowser({ leagues: [bb], myClaims: [{ id: 1, status: "pending" }] });
  renderWithProviders(<PlayerManagement />);

  await screen.findByText("Patrick Mahomes");
  expect(screen.queryByRole("link", { name: /Pending claims/ })).not.toBeInTheDocument();
});

test("Pending claims count increments after a successful row claim without a reload (#1575)", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    myClaims: [{ id: 1, status: "pending" }],
    claimsAfterAction: [{ id: 1, status: "pending" }, { id: 2, status: "pending" }],
  });
  renderWithProviders(<PlayerManagement />);
  expect(await screen.findByRole("link", { name: "Pending claims (1)" })).toBeInTheDocument();

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  expect(await screen.findByRole("link", { name: "Pending claims (2)" })).toBeInTheDocument();
});

test("Pending claims count moves after a claim submitted from the at-capacity Decision card (#1575)", async () => {
  mockBrowser({
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    context: { leagueName: "Sunday Ballers", rosterCount: 16, rosterCapacity: 16, waiverType: "priority", waiverPriority: 3 },
    roster: [{ id: 30, name: "Bench Guy", position: "WR", projected_weekly_points: 3.2 }],
    myClaims: [{ id: 1, status: "pending" }],
    claimsAfterAction: [{ id: 1, status: "pending" }, { id: 2, status: "pending" }],
  });
  renderWithProviders(<PlayerManagement />);
  expect(await screen.findByRole("link", { name: "Pending claims (1)" })).toBeInTheDocument();

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));
  const action = await screen.findByTestId("claim-player-action");
  await userEvent.click(within(action).getByLabelText("Drop a player"));
  await userEvent.click((await screen.findAllByRole("option"))[1]);
  await userEvent.click(within(action).getByTestId("claim-player-submit"));

  // The Decision card is a modal, so the page behind it is aria-hidden.
  expect(await screen.findByRole("link", { name: "Pending claims (2)", hidden: true })).toBeInTheDocument();
});

test("Pending claims link keeps the prior count while the post-action re-read is in flight (#1686)", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    myClaims: [{ id: 1, status: "pending" }],
    claimsAfterAction: [{ id: 1, status: "pending" }, { id: 2, status: "pending" }],
    deferWaiverRefresh: true,
  });
  renderWithProviders(<PlayerManagement />);
  expect(await screen.findByRole("link", { name: "Pending claims (1)" })).toBeInTheDocument();

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  // While the refresh read is in flight (deferred), the link should still show the prior count
  expect(screen.getByRole("link", { name: "Pending claims (1)" })).toBeInTheDocument();

  // Resolve the deferred read
  mockBrowser.resolveWaiverRefresh();

  // Now the link should update to show the new count
  expect(await screen.findByRole("link", { name: "Pending claims (2)" })).toBeInTheDocument();
});

test("Pending claims link keeps the last known count after a failed re-read (#1686)", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    myClaims: [{ id: 1, status: "pending" }],
    claimsAfterAction: [{ id: 1, status: "pending" }, { id: 2, status: "pending" }],
    rejectWaiverRefresh: true,
  });
  renderWithProviders(<PlayerManagement />);
  expect(await screen.findByRole("link", { name: "Pending claims (1)" })).toBeInTheDocument();

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  // Wait for the post-action re-read (the `&r=` URL) to be issued and to reject,
  // then let the rejection settle into the endpoint's error state before asserting.
  await waitFor(() =>
    expect(apiClient.get.mock.calls.some(([url]) => /^\/api\/waivers\?.*&r=/.test(String(url)))).toBe(true),
  );
  const refreshIndex = apiClient.get.mock.calls.findIndex(([url]) => /^\/api\/waivers\?.*&r=/.test(String(url)));
  await expect(apiClient.get.mock.results[refreshIndex].value).rejects.toThrow("Waiver refresh failed");
  // After the failed re-read settles, the link still shows the last known count
  expect(await screen.findByRole("link", { name: "Pending claims (1)" })).toBeInTheDocument();
});

// A full roster makes the one-tap claim impossible: the server 409s with
// "choose a player to drop" and the row had nowhere to choose one. At
// capacity the row's Claim opens the Decision card's claim bar (drop pick +
// bid) instead of firing a claim that cannot succeed.
test("at roster capacity, the row's Claim opens the Decision card claim bar instead of posting a claim", async () => {
  mockBrowser({
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
    context: {
      leagueName: "Sunday Ballers",
      rosterCount: 16,
      rosterCapacity: 16,
      waiverType: "priority",
      waiverPriority: 3,
    },
    roster: [
      { id: 30, name: "Bench Guy", position: "WR", projected_weekly_points: 3.2 },
      { id: 31, name: "Star Player", position: "RB", projected_weekly_points: 22 },
    ],
  });
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  const action = await screen.findByTestId("claim-player-action");
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(within(action).getByText(/roster is full/i)).toBeInTheDocument();
  await userEvent.click(within(action).getByLabelText("Drop a player"));
  const options = await screen.findAllByRole("option");
  expect(within(options[1]).getByText(/Bench Guy/)).toBeInTheDocument();
  expect(within(options[2]).getByText(/Star Player/)).toBeInTheDocument();
});

// Formal review formal-1310-f3: the busy state used to be page-wide (every
// row's Claim relabeled/disabled while ANY one was in flight). It must be
// scoped to the one row the manager actually tapped.
test("formal-1310-f3: only the tapped row's Claim goes busy, not every waivers row", async () => {
  let resolvePost;
  apiClient.post.mockImplementation(() => new Promise((resolve) => { resolvePost = resolve; }));
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "First Waiver", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
      player({ id: 3, name: "Second Waiver", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  const claimButtons = await screen.findAllByRole("button", { name: /^Claim / });
  expect(claimButtons).toHaveLength(2);
  await userEvent.click(claimButtons[0]);

  expect(await screen.findByRole("button", { name: "Claiming First Waiver" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Claim Second Waiver" })).toBeEnabled();

  resolvePost({});
  await waitFor(() => expect(screen.getAllByRole("button", { name: /^Claim / })).toHaveLength(2));
});

test("adds a Free agent then refreshes the server-authoritative browser state", async () => {
  mockBrowser({ players: [player({ id: 8, name: "Free Agent" })] });
  apiClient.post.mockResolvedValue({});
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(
    await screen.findByRole("button", { name: "Add Free Agent" }),
  );
  await waitFor(() =>
    expect(apiClient.post).toHaveBeenCalledWith("/api/team/roster/8", {
      leagueId: 1,
    }),
  );
  await waitFor(() =>
    expect(
      apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length,
    ).toBeGreaterThan(1),
  );
});

// Formal review round 2, f11: the roster read (f3's fix, for the at-capacity
// drop pick) must refresh alongside the players list after an add, or a
// later drop pick still lists a player who is no longer on the roster.
test("adding a Free agent also re-reads the caller's own roster", async () => {
  mockBrowser({ players: [player({ id: 8, name: "Free Agent" })] });
  apiClient.post.mockResolvedValue({});
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(
    await screen.findByRole("button", { name: "Add Free Agent" }),
  );
  await waitFor(() =>
    expect(
      apiClient.get.mock.calls.filter(([url]) => url.startsWith("/api/team/roster")).length,
    ).toBeGreaterThan(1),
  );
});

test("uses URL-backed availability filters through the segmented control", async () => {
  mockBrowser({ players: [player()] });
  renderWithProviders(<PlayerManagement />);
  await screen.findByRole("button", { name: "Add Patrick Mahomes" });

  await userEvent.click(screen.getByRole("radio", { name: "Free agents" }));
  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith("/api/players", {
      params: {
        page: 1,
        // Formal review formal-1310-f1: Upgrade is the default sort once a
        // league is selected in a non-best-ball league. "All" sends no
        // position filter at all (#1419).
        sort: "upgrade",
        dir: "asc",
        leagueId: 1,
        view: "cards",
        availability: "free_agent",
      },
    }),
  );
});

test("restores selected league, search, position, sort, direction, and page from the URL", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />, {
    route:
      "/player?league=1&page=2&pos=RB&availability=waivers&sort=name&dir=desc&q=smith",
    path: "/player",
  });

  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith("/api/players", {
      params: {
        page: 2,
        position: "RB",
        sort: "name",
        leagueId: 1,
        view: "cards",
        availability: "waivers",
        dir: "desc",
        search: "smith",
      },
    }),
  );
});

// ADR 0074: a refresh paints the last visit's league and player lists from the device; the controls that write wait for their answers.
const poolContext = { leagueName: "Sunday Ballers", rosterCount: 8, rosterCapacity: 14, waiverType: "faab", faabRemaining: 72 };
const lastPoolProps = () => mockSpy.pool.mock.calls.at(-1)[0];
// The stub renders the rows it is given through the page's own renderRow, as the real pool would.
function stubPool(rows) {
  mockPoolStub = (props) => (
    <table>
      <tbody>
        {rows.map((row) => <React.Fragment key={row.id}>{props.renderRow(row, "row")}</React.Fragment>)}
      </tbody>
    </table>
  );
  return rows;
}
// The stub reports a payload the way the widget's onLoaded does.
const reportPool = (rows, fromDevice) => act(() => {
  lastPoolProps().onLoaded({ players: rows, context: poolContext, total: rows.length, poolTotal: rows.length }, { fromDevice });
});

test("ADR 0074: the player list opts in to the device copy", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />);
  await screen.findByTestId("player-row");
  expect(lastPoolProps().persist).toBe(true);
});

test("ADR 0074: the league list paints its device copy while its request is out", async () => {
  saveDeviceCopy(["leagues"], [league]);
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => (url === "/api/league" ? new Promise(() => {}) : listGet(url, config)));
  renderWithProviders(<PlayerManagement />);

  await waitFor(() => expect(screen.getByRole("combobox", { name: "League" })).toHaveValue("1"));
  expect(lastPoolProps().ready).toBe(true);
});

test("ADR 0074: a first visit leaves a device copy of the league list", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />);
  await waitFor(() => expect(readDeviceCopy(["leagues"])?.data).toEqual([league]));
});

test("ADR 0074: row actions wait while the player list is a device copy, and act once it is read", async () => {
  mockBrowser();
  const rows = stubPool([
    player({ id: 1, name: "Free Roamer" }),
    player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } }),
  ]);
  renderWithProviders(<PlayerManagement />);
  await waitFor(() => expect(lastPoolProps().leagueId).toBe("1"));

  reportPool(rows, true);
  expect(screen.getByRole("button", { name: "Add Free Roamer" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Watch Free Roamer" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Free Roamer" }));
  expect(screen.queryByTestId("decision-card")).not.toBeInTheDocument();

  reportPool(rows, false);
  expect(screen.getByRole("button", { name: "Add Free Roamer" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeEnabled();
  expect(screen.getByRole("checkbox", { name: "Watch Free Roamer" })).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "Free Roamer" }));
  expect(await screen.findByTestId("decision-card")).toBeInTheDocument();
});

test("ADR 0074: row actions also wait while the league list is a device copy", async () => {
  saveDeviceCopy(["leagues"], [league]);
  mockBrowser();
  let answerLeagues;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => (url === "/api/league"
    ? new Promise((resolve) => { answerLeagues = resolve; })
    : listGet(url, config)));
  const rows = stubPool([
    player({ id: 1, name: "Free Roamer" }),
    player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } }),
  ]);
  renderWithProviders(<PlayerManagement />);
  await waitFor(() => expect(lastPoolProps().leagueId).toBe("1"));

  reportPool(rows, false);
  expect(screen.getByRole("button", { name: "Add Free Roamer" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Watch Free Roamer" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Free Roamer" }));
  expect(screen.queryByTestId("decision-card")).not.toBeInTheDocument();

  await act(async () => answerLeagues({ data: [league] }));
  expect(await screen.findByRole("button", { name: "Add Free Roamer" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeEnabled();
  expect(screen.getByRole("checkbox", { name: "Watch Free Roamer" })).toBeEnabled();
});

test("ADR 0074: a failed league read over a copy leaves no row action live (f1)", async () => {
  saveDeviceCopy(["leagues"], [league]);
  mockBrowser();
  let failLeagues;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => (url === "/api/league"
    ? new Promise((_resolve, reject) => { failLeagues = reject; })
    : listGet(url, config)));
  const rows = stubPool([
    player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    player({ id: 1, name: "Free Roamer" }),
  ]);
  renderWithProviders(<PlayerManagement />, { route: "/player?league=1", path: "/player" });
  await waitFor(() => expect(lastPoolProps().leagueId).toBe("1"));
  // The player list answers fresh while the league read is still out, then the league read fails.
  reportPool(rows, false);

  await act(async () => failLeagues(Object.assign(new Error("the leagues are down"), { response: { status: 500 } })));

  expect(await screen.findByText("the leagues are down")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Add Free Roamer" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Watch Free Roamer" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Free Roamer" }));
  expect(screen.queryByTestId("decision-card")).not.toBeInTheDocument();
  expect(apiClient.post).not.toHaveBeenCalled();
});

test("ADR 0074: a failed player read over a copy takes the copy's header figures off the screen (f2)", async () => {
  mockBrowser();
  const rows = stubPool([player({ id: 1, name: "Free Roamer" })]);
  renderWithProviders(<PlayerManagement />);
  await waitFor(() => expect(lastPoolProps().leagueId).toBe("1"));
  // The header line joins the copy's figures with " · ", so the roster count is matched inside it.
  reportPool(rows, true);
  expect(screen.getByText(/8 \/ 14 rostered/)).toBeInTheDocument();

  act(() => lastPoolProps().onError("the player list is down"));

  expect(screen.getByText("the player list is down")).toBeInTheDocument();
  expect(screen.queryByText(/8 \/ 14 rostered/)).not.toBeInTheDocument();
});

// Renders the URL the page wrote, so a test can read ?league= and ?page=.
function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location-search">{location.search}</output>;
}

// #3705: the list's copy is the page's first read of league 1 (page 1, no search, the keys in request order).
const copiedList = { players: [player({ id: 7, name: "Copied Player" })], totalPages: 1, total: 1, context: poolContext };
const listCopyParts = ["players", "1", JSON.stringify({ page: 1, sort: "upgrade", leagueId: 1, view: "cards", dir: "asc" })];
const saveListCopy = () => saveDeviceCopy(listCopyParts, copiedList);
const leagueFailure = () => Object.assign(new Error("the leagues are down"), { response: { status: 500 } });

async function failLeagueReadOverCopy(browser) {
  mockBrowser(browser);
  let failLeagues;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => (url === "/api/league"
    ? new Promise((_resolve, reject) => { failLeagues = reject; })
    : listGet(url, config)));
  renderWithProviders(<PlayerManagement />, { route: "/player?league=1", path: "/player" });
  expect(await screen.findByRole("button", { name: "Copied Player" })).toBeInTheDocument();
  expect(screen.getByText(/8 \/ 14 rostered/)).toBeInTheDocument();

  await act(async () => failLeagues(leagueFailure()));

  expect(await screen.findByText("the leagues are down")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Copied Player" })).not.toBeInTheDocument();
  expect(screen.queryByText(/8 \/ 14 rostered/)).not.toBeInTheDocument();
  expect(screen.getByTestId("player-pool-loading")).toBeInTheDocument();
  expect(apiClient.get.mock.calls.some(([url]) => url === "/api/players")).toBe(false);
  // A 500 keeps the copy on the device (ADR 0074); only the screen lets go of it.
  expect(readDeviceCopy(listCopyParts)?.data).toEqual(copiedList);
}

test("#3705 (a): with no leagues copy, a failed league read takes the list's copy and its roster figures off the screen", async () => {
  saveListCopy();
  await failLeagueReadOverCopy();
});

test("#3705 (b): with a leagues copy whose template is still loading, a failed league read takes the copy off the screen", async () => {
  saveDeviceCopy(["leagues"], [league]);
  saveListCopy();
  await failLeagueReadOverCopy({ templateLeague: null, templateLeagueLoading: true });
  expect(readDeviceCopy(["leagues"])?.data).toEqual([league]);
});

test("#3705 (c): a player read already out when the league read fails still lands, held under the league error", async () => {
  saveDeviceCopy(["leagues"], [league]);
  saveListCopy();
  mockBrowser();
  let failLeagues;
  let answerPlayers;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => {
    if (url === "/api/league") return new Promise((_resolve, reject) => { failLeagues = reject; });
    if (url === "/api/players") return new Promise((resolve) => { answerPlayers = resolve; });
    return listGet(url, config);
  });
  renderWithProviders(<PlayerManagement />, { route: "/player?league=1", path: "/player" });
  expect(await screen.findByRole("button", { name: "Copied Player" })).toBeInTheDocument();

  await act(async () => failLeagues(leagueFailure()));
  expect(await screen.findByText("the leagues are down")).toBeInTheDocument();
  await act(async () => answerPlayers({
    data: { players: [player({ id: 5, name: "Fresh Face" })], totalPages: 1, total: 1, context: poolContext },
  }));

  expect(await screen.findByRole("button", { name: "Add Fresh Face" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Copied Player" })).not.toBeInTheDocument();
});

test("#3705 (d): row controls are held from the first commit while the list is a device copy, and live once it is read", async () => {
  setResource(["leagues"], [league], { persist: true });
  saveListCopy();
  mockBrowser();
  let answerPlayers;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => (url === "/api/players"
    ? new Promise((resolve) => { answerPlayers = resolve; })
    : listGet(url, config)));
  renderWithProviders(<PlayerManagement />, { route: "/player?league=1", path: "/player" });
  expect(await screen.findByRole("button", { name: "Copied Player" })).toBeInTheDocument();

  const rowProps = mockSpy.row.mock.calls.map(([props]) => props);
  expect(rowProps.length).toBeGreaterThan(0);
  rowProps.forEach((props) => {
    expect(props.action.disabled).toBe(true);
    expect(props.watch.disabled).toBe(true);
    expect(props.onOpenPlayer).toBeUndefined();
  });

  await act(async () => answerPlayers({ data: copiedList }));
  expect(await screen.findByRole("button", { name: "Add Copied Player" })).toBeEnabled();
});

test.each([
  ["a pick'em-only league", [{ id: 5, name: "Office Pool", pickem_only: true }]],
  ["no league", []],
])("#3705 (e): a URL naming a league the viewer is not in drops it and reads the list once with no league (%s)", async (_label, leagues) => {
  mockBrowser({ leagues });
  renderWithProviders(
    <>
      <PlayerManagement />
      <LocationProbe />
    </>,
    { route: "/player?league=5", path: "/player" },
  );

  expect(await screen.findByRole("button", { name: "Select league" })).toBeDisabled();
  const params = new URLSearchParams(screen.getByTestId("location-search").textContent);
  expect(params.has("league")).toBe(false);
  const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
  expect(playerCalls).toHaveLength(1);
  expect(playerCalls[0][1].params.leagueId).toBeUndefined();
  await userEvent.click(screen.getByRole("button", { name: "Patrick Mahomes" }));
  expect(await screen.findByTestId("decision-card")).toBeInTheDocument();
});

test("#3705 (f): a URL's league the device copy does not know is kept until the server's list answers, and read once", async () => {
  const second = { ...league, id: 2, name: "Second League" };
  saveDeviceCopy(["leagues"], [league]);
  mockBrowser({ leagues: [league, second] });
  let answerLeagues;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => (url === "/api/league"
    ? new Promise((resolve) => { answerLeagues = resolve; })
    : listGet(url, config)));
  renderWithProviders(
    <>
      <PlayerManagement />
      <LocationProbe />
    </>,
    { route: "/player?league=2", path: "/player" },
  );

  expect(new URLSearchParams(screen.getByTestId("location-search").textContent).get("league")).toBe("2");
  await act(async () => answerLeagues({ data: [league, second] }));

  await waitFor(() => expect(apiClient.get.mock.calls.filter(([url]) => url === "/api/players")).toHaveLength(1));
  const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
  expect(playerCalls[0][1].params.leagueId).toBe(2);
  expect(new URLSearchParams(screen.getByTestId("location-search").textContent).get("league")).toBe("2");
});

test("#3705 (g): a server-held leagues list whose reload fails keeps the one player read already out, and sends no second read", async () => {
  setResource(["leagues"], [league], { persist: true });
  saveListCopy();
  mockBrowser();
  let failLeagues;
  let answerPlayers;
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) => {
    if (url === "/api/league") return new Promise((_resolve, reject) => { failLeagues = reject; });
    if (url === "/api/players") return new Promise((resolve) => { answerPlayers = resolve; });
    return listGet(url, config);
  });
  renderWithProviders(<PlayerManagement />, { route: "/player?league=1", path: "/player" });
  expect(await screen.findByRole("button", { name: "Copied Player" })).toBeInTheDocument();

  await act(async () => failLeagues(leagueFailure()));
  expect(await screen.findByText("the leagues are down")).toBeInTheDocument();
  await act(async () => answerPlayers({
    data: { players: [player({ id: 5, name: "Fresh Face" })], totalPages: 1, total: 1, context: poolContext },
  }));

  expect(await screen.findByRole("button", { name: "Fresh Face" })).toBeInTheDocument();
  expect(apiClient.get.mock.calls.filter(([url]) => url === "/api/players")).toHaveLength(1);
});

// #3720: a URL the page corrects replaces its entry, so Back leaves the Players page. A change the manager makes still adds one.
// The probe prints the URL the router holds and presses navigate(-1).
function BackProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="back-probe">{location.pathname + location.search}</output>
      <button type="button" onClick={() => navigate(-1)}>Probe back</button>
    </>
  );
}

// Starts on /home, whose link opens the Players page at `target`.
function renderFromHome(target) {
  renderWithProviders(
    <>
      <Link to={target}>Open Players</Link>
      <BackProbe />
    </>,
    {
      route: "/home",
      path: "/home",
      routes: <Route path="/player" element={<><PlayerManagement /><BackProbe /></>} />,
    },
  );
}

async function openPlayersFrom(target) {
  renderFromHome(target);
  await userEvent.click(screen.getByRole("link", { name: "Open Players" }));
}

const urlNow = () => screen.getByTestId("back-probe").textContent;

// A trap pushes forward again just after the pop, so the URL is read one timer tick after each Back.
async function backOnce() {
  await userEvent.click(screen.getByRole("button", { name: "Probe back" }));
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

// Each league's own roster template, as useLeague answers it for the selected id (#1419).
function templatesById(rows) {
  useLeague.mockImplementation((leagueId) => ({ league: rows[leagueId] ?? null, viewerTeamId: null, loading: false, error: null }));
}

test("#3720 (a): a link to /player replaces the URL the default league corrects, so one Back returns to the page the link came from", async () => {
  mockBrowser();
  await openPlayersFrom("/player");
  await waitFor(() => expect(urlNow()).toBe("/player?league=1&page=1"));
  await backOnce();
  expect(urlNow()).toBe("/home");
});

test("#3720 (b): a link to an unknown league replaces the URL the first league corrects, so one Back returns", async () => {
  mockBrowser();
  await openPlayersFrom("/player?league=99");
  await waitFor(() => expect(urlNow()).toBe("/player?league=1&page=1"));
  await backOnce();
  expect(urlNow()).toBe("/home");
});

test("#3720 (c): a link to an unknown league with no fantasy league left replaces the dropped league, so one Back returns", async () => {
  mockBrowser({ leagues: [] });
  await openPlayersFrom("/player?league=99");
  await waitFor(() => expect(urlNow()).toBe("/player?page=1"));
  await backOnce();
  expect(urlNow()).toBe("/home");
});

test("#3720 (d): a link to a position the league lacks clears it in place, so one Back returns", async () => {
  mockBrowser({ leagues: [league, { ...league, id: 2, name: "Second League" }] });
  templatesById({ 2: { ...league, id: 2, roster_slots: DEFAULT_ROSTER_SLOTS } });
  await openPlayersFrom("/player?league=2&pos=DL");
  await waitFor(() => expect(urlNow()).toBe("/player?league=2"));
  await backOnce();
  expect(urlNow()).toBe("/home");
});

test("#3720 (e): picking a league the position does not play in is one entry the manager made, so Back steps through it", async () => {
  const second = { ...league, id: 2, name: "Second League" };
  mockBrowser({ leagues: [league, second] });
  templatesById({
    1: { ...league, roster_slots: IDP_SLOTS },
    2: { ...second, roster_slots: DEFAULT_ROSTER_SLOTS },
  });
  await openPlayersFrom("/player?league=1&pos=DL");
  await waitFor(() => expect(urlNow()).toBe("/player?league=1&pos=DL"));
  await userEvent.selectOptions(screen.getByLabelText("League"), "Second League");
  await waitFor(() => expect(urlNow()).toBe("/player?league=2&page=1"));
  await backOnce();
  expect(urlNow()).toBe("/player?league=1&pos=DL");
  await backOnce();
  expect(urlNow()).toBe("/home");
});

test("#3720 (f): a search the manager types keeps its entry, so one Back drops it and stays on Players, and a second returns", async () => {
  mockBrowser();
  await openPlayersFrom("/player");
  await waitFor(() => expect(urlNow()).toBe("/player?league=1&page=1"));
  await userEvent.type(screen.getByLabelText("Search this list"), "Mah");
  await waitFor(() => expect(urlNow()).toContain("q=Mah"));
  await backOnce();
  expect(urlNow()).toBe("/player?league=1&page=1");
  await backOnce();
  expect(urlNow()).toBe("/home");
});

test("the League picker is a native Play-select: one option per league, and choosing one writes ?league= and reads that league", async () => {
  const second = { ...league, id: 2, name: "Second League" };
  mockBrowser({ leagues: [league, second] });
  renderWithProviders(
    <>
      <PlayerManagement />
      <LocationProbe />
    </>,
    { route: "/player?league=1", path: "/player" },
  );
  await screen.findByTestId("player-row");

  const picker = screen.getByRole("combobox", { name: "League" });
  expect(picker.tagName).toBe("SELECT");
  expect(within(picker).getAllByRole("option").map((option) => option.textContent))
    .toEqual(["Sunday Ballers", "Second League"]);

  await userEvent.selectOptions(picker, "Second League");

  const params = new URLSearchParams(screen.getByTestId("location-search").textContent);
  expect(params.get("league")).toBe("2");
  expect(params.get("page") ?? "1").toBe("1");
  await waitFor(() => {
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls.at(-1)[1].params.leagueId).toBe(2);
  });
});

test("uses stacked player-row cards and a filter drawer at mobile widths", async () => {
  window.matchMedia = jest
    .fn()
    .mockImplementation(() => ({
      matches: true,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));
  mockBrowser({ players: [player({ name: "Card Player" })] });
  renderWithProviders(<PlayerManagement />);

  expect(
    await screen.findByRole("button", { name: "Filters" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(await screen.findByTestId("player-row-card")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Filters" }));
  expect(
    await screen.findByRole("heading", { name: "Player filters" }),
  ).toBeInTheDocument();
});

test("keeps player browsing available without a fantasy league while withholding acquisition", async () => {
  mockBrowser({
    leagues: [{ id: 5, name: "Office Pool", pickem_only: true }],
    context: null,
  });
  renderWithProviders(<PlayerManagement />);

  expect(
    await screen.findByText(/not in a fantasy league yet/i),
  ).toBeInTheDocument();
  // findByRole (not getByRole): the player row's own action button depends on
  // the SEPARATE /api/players fetch, which now races the roster fetch this
  // ticket adds - both settle, but not necessarily in the order the "no
  // league" alert (leagues-only) does.
  expect(await screen.findByRole("button", { name: "Select league" })).toBeDisabled();
});

// A league fetched with no leagueId sends the plain (pre-view=cards) shape:
// view=cards is a 400 without one (server ruling), so PlayerManagement never
// sends it while no league is selected.
test("never sends view=cards without a selected league", async () => {
  mockBrowser({
    leagues: [{ id: 5, name: "Office Pool", pickem_only: true }],
    context: null,
  });
  renderWithProviders(<PlayerManagement />);

  await screen.findByText(/not in a fantasy league yet/i);
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith("/api/players", { params: { page: 1, sort: "adp", dir: "asc" } }));
});

// #970: player management reads its failures through readHttpFailure. The
// envelope carries the machine CODE in `code` and the sentence for the manager
// in `message`. The error Alert shows the sentence and never the code.
test("a load refusal carrying a code beside a message renders the message, not the code", async () => {
  apiClient.get.mockImplementation((url) => (
    url === "/api/players"
      ? Promise.reject({
          response: {
            status: 503,
            data: {
              code: "PLAYER_INDEX_UNAVAILABLE",
              message: "The player index is rebuilding. Try again in a moment.",
            },
          },
        })
      : Promise.resolve({ data: [league] })
  ));

  renderWithProviders(<PlayerManagement />, { path: "/players", route: "/players" });

  expect(
    await screen.findByText("The player index is rebuilding. Try again in a moment.")
  ).toBeInTheDocument();
  expect(screen.queryByText("PLAYER_INDEX_UNAVAILABLE")).not.toBeInTheDocument();
});

// #3056: a failed player-list read has its own alert, with Try again re-reading the list; a failed
// league-list read keeps its alert and offers no retry.
test("a failed player-list read shows an alert with Try again, and Try again re-reads the list (#3056)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  let listReads = 0;
  apiClient.get.mockImplementation((url, config) =>
    url === "/api/players" && listReads++ === 0
      ? Promise.reject(new Error("the player list is down"))
      : listGet(url, config),
  );
  renderWithProviders(<PlayerManagement />);

  const alert = await screen.findByRole("alert");
  const playerReads = () => apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length;
  const readsBefore = playerReads();
  await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));

  expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(playerReads()).toBe(readsBefore + 1);
});

// #3067: focus stays inside the page as the failed-read panel settles.
test("a successful Try again moves focus to the page heading, not to the body (#3067)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  let listReads = 0;
  apiClient.get.mockImplementation((url, config) =>
    url === "/api/players" && listReads++ === 0
      ? Promise.reject(new Error("the player list is down"))
      : listGet(url, config),
  );
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(within(await screen.findByRole("alert")).getByRole("button", { name: "Try again" }));

  expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
  /* eslint-disable testing-library/no-node-access -- PixelHeading takes no ref, so focus sits on the heading's wrapper, which has no role */
  expect(document.activeElement).not.toBe(document.body);
  expect(document.activeElement).toContainElement(screen.getByRole("heading", { level: 1, name: "Players" }));
  /* eslint-enable testing-library/no-node-access */
});

test("a failed Try again replaces the alert and puts focus on the new Try again button (#3067)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) =>
    url === "/api/players" ? Promise.reject(new Error("the player list is down")) : listGet(url, config),
  );
  renderWithProviders(<PlayerManagement />);

  const alert = await screen.findByRole("alert");
  await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));

  await waitFor(() => expect(screen.getByRole("alert")).not.toBe(alert));
  const fresh = screen.getByRole("alert");
  expect(fresh).toHaveTextContent("the player list is down");
  expect(within(fresh).getByRole("button", { name: "Try again" })).toHaveFocus();
});

// #3067: a search read that clears or remounts the failed-read panel leaves focus in the search field.
test("a search that clears the failed-read panel leaves focus in the search field (#3067)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  let listReads = 0;
  apiClient.get.mockImplementation((url, config) =>
    url === "/api/players" && listReads++ === 0
      ? Promise.reject(new Error("the player list is down"))
      : listGet(url, config),
  );
  renderWithProviders(<PlayerManagement />);
  await screen.findByRole("alert");

  const search = screen.getByLabelText("Search this list");
  await userEvent.type(search, "smith");

  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(search).toHaveFocus();
});

test("a search that remounts the failed-read panel leaves focus in the search field (#3067)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  let listReads = 0;
  apiClient.get.mockImplementation((url, config) => {
    if (url !== "/api/players") return listGet(url, config);
    listReads += 1;
    return listReads === 1 || config.params.search
      ? Promise.reject(new Error("the player list is down"))
      : listGet(url, config);
  });
  renderWithProviders(<PlayerManagement />);
  const alert = await screen.findByRole("alert");

  const search = screen.getByLabelText("Search this list");
  await userEvent.type(search, "smith");

  await waitFor(() => expect(screen.getByRole("alert")).not.toBe(alert));
  expect(search).toHaveFocus();
});

test("the list's failed-read panel stays while Try again is in flight, and clears when the read succeeds (#3056)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  let listReads = 0;
  let releaseRetry;
  apiClient.get.mockImplementation((url, config) => {
    if (url !== "/api/players") return listGet(url, config);
    listReads += 1;
    if (listReads === 1) return Promise.reject(new Error("the player list is down"));
    return new Promise((resolve) => {
      releaseRetry = () => resolve(listGet(url, config));
    });
  });
  renderWithProviders(<PlayerManagement />);

  const alert = await screen.findByRole("alert");
  const retry = within(alert).getByRole("button", { name: "Try again" });
  await userEvent.click(retry);

  expect(screen.getByRole("alert")).toBe(alert);
  expect(retry).toHaveFocus();
  await act(async () => releaseRetry());
  expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a failed league-list read keeps its alert and offers no Try again (#3056)", async () => {
  mockBrowser();
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, config) =>
    url === "/api/league" ? Promise.reject(new Error("the leagues are down")) : listGet(url, config),
  );
  renderWithProviders(<PlayerManagement />);

  const alert = await screen.findByRole("alert");
  expect(within(alert).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
});

// #3059: a refused row action is said once, by the feature's toast. The page's
// own danger panel must not repeat the refusal, and the league list is read once.
const REFUSAL = "That player was just claimed by another team.";
const refusedWith = { response: { status: 409, data: { error: REFUSAL } } };

test("a refused row Add is reported once, in the toast, never in an alert (#3059)", async () => {
  mockBrowser({ players: [player({ id: 8, name: "Free Agent" })] });
  apiClient.post.mockRejectedValue(refusedWith);
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>);

  await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));

  await waitFor(() => expect(screen.getByTestId("toast-alert")).toHaveTextContent(REFUSAL));
  expect(screen.queryAllByRole("alert").some((el) => el.textContent.includes(REFUSAL))).toBe(false);
});

// Renders the path the router is on, once a toast action has navigated off the page.
function PathProbe() {
  const location = useLocation();
  return <output data-testid="location-pathname">{location.pathname}</output>;
}

test("#3096: a successful Add's toast offers Set lineup, and pressing it opens the lineup", async () => {
  mockBrowser({ players: [player({ id: 8, name: "Free Agent" })] });
  apiClient.post.mockResolvedValue({});
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, {
    route: "/player?league=1",
    path: "/player",
    routes: <Route path="*" element={<PathProbe />} />,
  });

  await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));
  await userEvent.click(await screen.findByRole("button", { name: "Set lineup" }));

  await waitFor(() => expect(screen.getByTestId("location-pathname")).toHaveTextContent("/league/1/lineup"));
});

test("a refused row Claim in a priority league is reported once, in the toast, never in an alert (#3059)", async () => {
  mockBrowser({
    leagues: [priorityLeague],
    players: [
      player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
    ],
  });
  apiClient.post.mockRejectedValue(refusedWith);
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>);

  await userEvent.click(await screen.findByRole("button", { name: "Claim On Waivers" }));

  await waitFor(() => expect(screen.getByTestId("toast-alert")).toHaveTextContent(REFUSAL));
  expect(screen.queryAllByRole("alert").some((el) => el.textContent.includes(REFUSAL))).toBe(false);
});

test("the league list is read once, not again on a filter, search or page change (#3059)", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />);
  await screen.findByTestId("player-row");

  await userEvent.click(screen.getByRole("radio", { name: "Free agents" }));
  await userEvent.type(screen.getByLabelText("Search this list"), "smith");
  await waitFor(() =>
    expect(apiClient.get).toHaveBeenCalledWith(
      "/api/players",
      expect.objectContaining({ params: expect.objectContaining({ search: "smith" }) }),
    ),
  );

  expect(apiClient.get.mock.calls.filter(([url]) => url === "/api/league")).toHaveLength(1);
});

// Issue #1002 acceptance criterion 2 / #1310: the Sort dropdown still
// translates a sortFields KEY to the server's wire name at the fetch site,
// unaffected by this ticket's removal of the old per-column header sort
// (those columns - Pos rank, ADP, Pool projection - left the list itself,
// ADR 0040: "Pool projection leaves waivers and the player list").
test("choosing a Sort option sends the matching ?sort= wire name", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />);
  await screen.findByRole("heading", { level: 1, name: "Players" });

  const sort = screen.getByLabelText("Sort");
  expect(within(sort).getByRole("option", { name: "Pool projection" })).toBeInTheDocument();
  await userEvent.selectOptions(sort, "Position rank");

  await waitFor(() => {
    const playerCalls = apiClient.get.mock.calls.filter(
      ([url]) => url === "/api/players",
    );
    expect(playerCalls.at(-1)[1].params.sort).toBe("position_rank");
  });
});

// The `?sort=` URL param carried WIRE names before #1002 and now carries keys,
// and one field's two names differ, so a bookmark made before this change would
// otherwise resolve to nothing and silently fall back to the default sort. The
// legacy value is still accepted on read and maps to the same request.
test("a pre-existing ?sort= bookmark holding the old wire name still sorts by that field", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />, {
    route: "/player?league=1&sort=projected_points",
    path: "/player",
  });

  await waitFor(() => {
    const playerCalls = apiClient.get.mock.calls.filter(
      ([url]) => url === "/api/players",
    );
    expect(playerCalls.at(-1)[1].params.sort).toBe("projected_points");
  });
});

test("hides the Upgrade column entirely in a best ball league", async () => {
  mockBrowser({
    leagues: [{ ...league, best_ball: true }],
    players: [player({ upgrade: { points: 4.1, overPlayer: { id: 9, name: "Bench" }, slot: "RB" } })],
  });
  renderWithProviders(<PlayerManagement />);

  await screen.findByTestId("player-row");
  expect(screen.queryByRole("columnheader", { name: "Upgrade" })).not.toBeInTheDocument();
  expect(screen.queryByTestId("player-row-upgrade")).not.toBeInTheDocument();
});

// #3099: a row's Watch checkbox sets or clears the mark, reads the list again, and is named for its player.
test("#3099: a row's Watch checkbox sets the mark and reads the list again", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Row Watch", watching: false })] });
  apiClient.put.mockResolvedValue({});
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  const box = await screen.findByRole("checkbox", { name: "Watch Row Watch" });
  expect(box).not.toBeChecked();
  const reads = apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length;
  await userEvent.click(box);

  await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith("/api/players/9/watch", null, { params: { leagueId: 1 } }));
  await waitFor(() => expect(apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length).toBeGreaterThan(reads));
});

test("#3099: a watched row's checkbox is checked and clears the mark", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Row Watch", watching: true })] });
  apiClient.delete.mockResolvedValue({});
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  const box = await screen.findByRole("checkbox", { name: "Watch Row Watch" });
  expect(box).toBeChecked();
  expect(screen.getByTestId("player-row-watch")).toBeChecked();
  await userEvent.click(box);

  await waitFor(() => expect(apiClient.delete).toHaveBeenCalledWith("/api/players/9/watch", { params: { leagueId: 1 } }));
});

test("#3099: while one row's Watch is in flight, only that row's checkbox is disabled", async () => {
  mockBrowser({ players: [player({ id: 9, name: "First" }), player({ id: 10, name: "Second" })] });
  let finish;
  apiClient.put.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  await userEvent.click(await screen.findByRole("checkbox", { name: "Watch First" }));

  expect(screen.getByRole("checkbox", { name: "Watch First" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Watch Second" })).toBeEnabled();
  await act(async () => finish({}));
});

test("#3099: after the re-read, focus stays on the Watch checkbox that was pressed", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Stays Put", watching: false })] });
  let finish;
  apiClient.put.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  await userEvent.click(await screen.findByRole("checkbox", { name: "Watch Stays Put" }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  // The box is disabled while the PUT is in flight and jsdom will not blur it, so focus is moved off it to the body first.
  const search = screen.getByLabelText("Search this list");
  act(() => { search.focus(); search.blur(); });
  expect(document.body).toHaveFocus();

  await act(async () => finish({}));

  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Watch Stays Put" })).toHaveFocus());
});

test("#3152: focus moved to another control while a Watch request is in flight is not pulled back to the box", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Steal", watching: false })] });
  let finish;
  apiClient.put.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  await userEvent.click(await screen.findByRole("checkbox", { name: "Watch Steal" }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  const search = screen.getByLabelText("Search this list");
  act(() => { search.focus(); });
  const reads = apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length;

  await act(async () => finish({}));

  await waitFor(() => expect(apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length).toBeGreaterThan(reads));
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Watch Steal" })).toBeEnabled());
  expect(search).toHaveFocus();
  expect(screen.getByRole("checkbox", { name: "Watch Steal" })).not.toHaveFocus();
});

test("#3099: with the Watching filter on, unwatching a row removes it and moves focus to the list top", async () => {
  const rows = [player({ id: 9, name: "Dropped", watching: true })];
  mockBrowser({ players: rows });
  apiClient.delete.mockImplementation(async () => {
    rows[0] = { ...rows[0], watching: false };
    return {};
  });
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1&watching=true", path: "/player" });

  await userEvent.click(await screen.findByRole("checkbox", { name: "Watch Dropped" }));

  await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Watch Dropped" })).not.toBeInTheDocument());
  expect(screen.getByTestId("player-pool-top")).toHaveFocus();
});

test("#3099: a second row's press is not cleared when the first row's request ends", async () => {
  mockBrowser({ players: [player({ id: 9, name: "First" }), player({ id: 10, name: "Second" })] });
  const resolvers = [];
  apiClient.put.mockImplementation(() => new Promise((resolve) => { resolvers.push(resolve); }));
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  await userEvent.click(await screen.findByRole("checkbox", { name: "Watch First" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Watch Second" }));
  await act(async () => {
    resolvers[0]({});
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  });

  expect(screen.getByRole("checkbox", { name: "Watch Second" })).toBeDisabled();
  await act(async () => {
    resolvers[1]({});
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  });
});

test("#3099: a failed Watch request re-enables the box and returns focus to it", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Retry", watching: false })] });
  let fail;
  apiClient.put.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
  renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1", path: "/player" });

  await userEvent.click(await screen.findByRole("checkbox", { name: "Watch Retry" }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  const search = screen.getByLabelText("Search this list");
  act(() => { search.focus(); search.blur(); });
  expect(document.body).toHaveFocus();

  await act(async () => fail(new Error("Watch failed")));

  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Watch Retry" })).toBeEnabled());
  expect(screen.getByRole("checkbox", { name: "Watch Retry" })).toHaveFocus();
});

// #1312, ADR 0040 follow-up (grill ruling Q6): the Watch toggle - the label
// flips from the row's own `watching` field (the view=cards payload, #1309),
// no extra fetch. On Play-select (spec #2453) the list row's checkbox (#3099) is
// a different control; the Decision card's Watch button is the one these drive, so they open the card first.
async function openCardWatchToggle(name) {
  await userEvent.click(await screen.findByRole("button", { name }));
  return screen.findByRole("dialog");
}

test("the card's Watch toggle PUTs, then re-reads the players list (no optimistic guess)", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Watch Target", watching: false })] });
  apiClient.put.mockResolvedValue({});
  renderWithProviders(<PlayerManagement />);

  const dialog = await openCardWatchToggle("Watch Target");
  const toggle = await within(dialog).findByRole("button", { name: /^Watch/ });
  expect(toggle).toHaveAttribute("aria-pressed", "false");

  await userEvent.click(toggle);

  await waitFor(() =>
    expect(apiClient.put).toHaveBeenCalledWith("/api/players/9/watch", null, {
      params: { leagueId: 1 },
    }),
  );
  // Watch, like Add/Claim, refreshes the server-authoritative list rather
  // than guessing the next state locally.
  await waitFor(() =>
    expect(
      apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length,
    ).toBeGreaterThan(1),
  );
});

test("a watched player's card renders \"Watching\" and DELETEs on click", async () => {
  mockBrowser({ players: [player({ id: 9, name: "Watch Target", watching: true })] });
  apiClient.delete.mockResolvedValue({});
  // The card states Watching from its own read (`card.watching`), not the row.
  const listGet = apiClient.get.getMockImplementation();
  apiClient.get.mockImplementation((url, ...rest) =>
    url.startsWith("/api/players/9/card") ? Promise.resolve({ data: { watching: true, seasons: [] } }) : listGet(url, ...rest),
  );
  renderWithProviders(<PlayerManagement />);

  const dialog = await openCardWatchToggle("Watch Target");
  const toggle = await within(dialog).findByRole("button", { name: /^Watching/ });
  expect(toggle).toHaveAttribute("aria-pressed", "true");

  await userEvent.click(toggle);

  await waitFor(() =>
    expect(apiClient.delete).toHaveBeenCalledWith("/api/players/9/watch", {
      params: { leagueId: 1 },
    }),
  );
});

test("no league selected: the list has no Watch column and no row checkbox", async () => {
  mockBrowser({ players: [player({ id: 9, name: "No League" })], leagues: [] });
  renderWithProviders(<PlayerManagement />);

  await screen.findByRole("columnheader", { name: "Action" });
  await screen.findByText("No League");
  expect(screen.queryByRole("columnheader", { name: "Watch" })).not.toBeInTheDocument();
  expect(screen.queryByTestId("player-row-watch")).not.toBeInTheDocument();
});

// #1312 Ruling: "The Players list gains a Watching toggle that filters
// client-side on that flag" - never a fifth Availability segment, and never
// a second server read (the toggle carries no leagueId/position/etc. of its
// own, so it never appears in the /api/players params).
test("the Watching toggle filters the list to only watched players, client-side, with no extra fetch", async () => {
  mockBrowser({
    players: [
      player({ id: 1, name: "Watched Guy", watching: true }),
      player({ id: 2, name: "Unwatched Guy", watching: false }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  await screen.findByText("Watched Guy");
  expect(screen.getByText("Unwatched Guy")).toBeInTheDocument();
  const callsBeforeToggle = apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length;

  await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));

  expect(screen.getByText("Watched Guy")).toBeInTheDocument();
  expect(screen.queryByText("Unwatched Guy")).not.toBeInTheDocument();
  expect(
    apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length,
  ).toBe(callsBeforeToggle);

  await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));
  expect(screen.getByText("Unwatched Guy")).toBeInTheDocument();
});

// Emotion writes every rule into `document.styleSheets` under the generated
// class name; this reads one element's own declarations back (the same helper
// SegmentedControl.test.jsx uses).
const ruleFor = (el) => {
  const cls = Array.from(el.classList).find((c) => c.startsWith("css-"));
  let text = "";
  Array.from(document.styleSheets).forEach((sheet) => {
    Array.from(sheet.cssRules).forEach((rule) => {
      if (rule.selectorText === `.${cls}`) text += `${rule.style.cssText};`;
    });
  });
  return text;
};

// Desktop regression: the five Availability segments rendered as a `scrollable`
// strip with its scrollbar hidden, inside a grid column too narrow for them,
// so "Rostered" and "My team" were off the edge with no pointer-driven way to
// reach them (the drawer's swipe does not exist on a desktop). jsdom cannot
// measure the column, but it can read the group's own rule: on desktop the
// group must not be the hidden-scrollbar strip. The mobile drawer keeps it.
test("desktop renders the Availability control at its natural width, never as a hidden-scrollbar strip", async () => {
  mockBrowser();
  renderWithProviders(<PlayerManagement />);

  await screen.findByTestId("player-row");
  const group = ruleFor(screen.getByRole("radiogroup", { name: "Availability" }));
  expect(group).not.toMatch(/overflow-x: auto/);
  expect(group).not.toMatch(/scrollbar-width: none/);
  expect(screen.getAllByRole("radio")).toHaveLength(5);
});

test("the mobile Filters drawer keeps the Availability control as a swipeable strip", async () => {
  window.matchMedia = jest.fn().mockImplementation(() => ({
    matches: true,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  mockBrowser();
  renderWithProviders(<PlayerManagement />);

  await userEvent.click(await screen.findByRole("button", { name: "Filters" }));
  const group = ruleFor(await screen.findByRole("radiogroup", { name: "Availability" }));
  expect(group).toMatch(/overflow-x: auto/);
});

test("the Watching toggle, with nothing watched on the page, shows its own empty state", async () => {
  mockBrowser({ players: [player({ id: 1, name: "Unwatched Guy", watching: false })] });
  renderWithProviders(<PlayerManagement />);

  await screen.findByText("Unwatched Guy");
  await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));

  expect(await screen.findByText("No watched players on this page")).toBeInTheDocument();
});

// #1419: the Players page derives its Position chips from the selected
// league's own roster template (useLeague, `roster_slots`) instead of the
// hardcoded POSITIONS list this red-tell used to be sent against - it names
// DE, DT, CB and S directly rather than folding them under DL/DB.
describe("position chips derived from the roster template (#1419)", () => {
  async function openPositionOptions() {
    return within(screen.getByLabelText("Position")).getAllByRole("option");
  }

  test("a non-IDP template renders no defender chips", async () => {
    mockBrowser({ templateLeague: { ...league, roster_slots: DEFAULT_ROSTER_SLOTS } });
    renderWithProviders(<PlayerManagement />);
    await screen.findByTestId("player-row");

    const options = await openPositionOptions();
    const labels = options.map((option) => option.textContent);
    expect(labels).not.toContain("DL");
    expect(labels).not.toContain("LB");
    expect(labels).not.toContain("DB");
  });

  test("an IDP template renders DL, LB and DB chips, never the six granular codes", async () => {
    mockBrowser({ templateLeague: { ...league, roster_slots: IDP_SLOTS } });
    renderWithProviders(<PlayerManagement />);
    await screen.findByTestId("player-row");

    const options = await openPositionOptions();
    const labels = options.map((option) => option.textContent);
    expect(labels).toEqual(expect.arrayContaining(["DL", "LB", "DB"]));
    expect(labels).not.toEqual(
      expect.arrayContaining(["DE", "DT", "NT", "ILB", "OLB", "CB", "S", "FS", "SS"]),
    );
  });

  test("the FLEX chip requests the union of its slot's eligible positions (RB, WR, TE)", async () => {
    mockBrowser({ templateLeague: { ...league, roster_slots: SUPERFLEX_SLOTS } });
    renderWithProviders(<PlayerManagement />);
    await screen.findByTestId("player-row");

    await userEvent.selectOptions(screen.getByLabelText("Position"), "FLEX");

    await waitFor(() => {
      const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
      expect(playerCalls.at(-1)[1].params.positions).toBe("RB,WR,TE");
    });
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls.at(-1)[1].params.position).toBeUndefined();
  });

  test("the SFLX chip requests QB as well (QB, RB, WR, TE)", async () => {
    mockBrowser({ templateLeague: { ...league, roster_slots: SUPERFLEX_SLOTS } });
    renderWithProviders(<PlayerManagement />);
    await screen.findByTestId("player-row");

    await userEvent.selectOptions(screen.getByLabelText("Position"), "SFLX");

    await waitFor(() => {
      const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
      expect(playerCalls.at(-1)[1].params.positions).toBe("QB,RB,WR,TE");
    });
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls.at(-1)[1].params.position).toBeUndefined();
  });

  test("chips render in canonical order: All, QB, RB, WR, TE, FLEX, SFLX, K, DEF, DL, LB, DB", async () => {
    mockBrowser({ templateLeague: { ...league, roster_slots: FULL_SLOTS } });
    renderWithProviders(<PlayerManagement />);
    await screen.findByTestId("player-row");

    const options = await openPositionOptions();
    expect(options.map((option) => option.textContent)).toEqual([
      "All", "QB", "RB", "WR", "TE", "FLEX", "SFLX", "K", "DEF", "DL", "LB", "DB",
    ]);
  });

  // Formal review f2: with no server-side gate on an ungated request, the
  // page must offer every chip that could narrow it - the full 12-chip
  // canonical set, not just the 8 DEFAULT_ROSTER_SLOTS carries.
  test("no league selected renders the full canonical set (FLEX meaning RB, WR, TE)", async () => {
    mockBrowser({
      leagues: [{ id: 5, name: "Office Pool", pickem_only: true }],
      context: null,
      templateLeague: null,
    });
    renderWithProviders(<PlayerManagement />);
    await screen.findByText(/not in a fantasy league yet/i);

    const options = await openPositionOptions();
    expect(options.map((option) => option.textContent)).toEqual([
      "All", "QB", "RB", "WR", "TE", "FLEX", "SFLX", "K", "DEF", "DL", "LB", "DB",
    ]);
  });

  test("a league with an empty roster template renders the full canonical set", async () => {
    mockBrowser({ templateLeague: { ...league, roster_slots: [] } });
    renderWithProviders(<PlayerManagement />);
    await screen.findByTestId("player-row");

    const options = await openPositionOptions();
    expect(options.map((option) => option.textContent)).toEqual([
      "All", "QB", "RB", "WR", "TE", "FLEX", "SFLX", "K", "DEF", "DL", "LB", "DB",
    ]);
  });

  // Formal review f2: since the full-canonical fallback now carries a DL
  // chip too, a deep link into it survives the league-switch reset effect's
  // first pass instead of being stripped to "All" before the manager ever
  // sees it.
  test("a deep link's ?pos=DL survives first render with no league selected", async () => {
    mockBrowser({
      leagues: [{ id: 5, name: "Office Pool", pickem_only: true }],
      context: null,
      templateLeague: null,
      players: [player()],
    });
    renderWithProviders(<PlayerManagement />, { route: "/player?pos=DL", path: "/player" });

    await screen.findByText(/not in a fantasy league yet/i);
    await waitFor(() => {
      const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
      expect(playerCalls.at(-1)[1].params.positions).toBe("DL,DE,DT,NT");
    });
  });

  test("switching to a league whose template drops the selected chip resets the filter to All", async () => {
    const leagues = [
      { ...league, id: 1, name: "IDP League" },
      { ...league, id: 2, name: "Standard League" },
    ];
    mockBrowser({ leagues, players: [player()] });
    useLeague.mockImplementation((leagueId) => {
      if (Number(leagueId) === 1) {
        return { league: { ...league, id: 1, roster_slots: IDP_SLOTS }, viewerTeamId: null, loading: false, error: null };
      }
      if (Number(leagueId) === 2) {
        return { league: { ...league, id: 2, roster_slots: DEFAULT_ROSTER_SLOTS }, viewerTeamId: null, loading: false, error: null };
      }
      return { league: null, viewerTeamId: null, loading: false, error: null };
    });
    renderWithProviders(<PlayerManagement />, { route: "/player?league=1&pos=DL", path: "/player" });
    await screen.findByTestId("player-row");
    await waitFor(() => {
      const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
      expect(playerCalls.at(-1)[1].params.positions).toBe("DL,DE,DT,NT");
    });

    await userEvent.selectOptions(screen.getByLabelText("League"), "Standard League");

    await waitFor(() => {
      const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
      expect(playerCalls.at(-1)[1].params.positions).toBeUndefined();
    });
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls.at(-1)[1].params.position).toBeUndefined();
  });

  // Formal review f3: chips (and so selectedChip) is rebuilt on every
  // templateLeague reload even when its VALUES are unchanged, since
  // useResource hands back a new `league` object each time. Before the fix,
  // fetchPlayers depended on that object directly, so any rerender that
  // called useLeague again - even with equal content - refetched.
  test("f3: a rerender with an equal-but-new league object issues no extra /api/players call", async () => {
    mockBrowser({ players: [player({ id: 1, name: "Steady Guy", watching: false })] });
    // A fresh wrapper object AND a fresh roster_slots array every call, each
    // with equal content - the shape a real reload actually hands back
    // (JSON reparsed on the wire), and the "equal-but-new" case the fix
    // targets. Reusing the literal DEFAULT_ROSTER_SLOTS reference would let
    // parseRosterSlots' array pass-through mask the bug entirely.
    useLeague.mockImplementation(() => ({
      league: { ...league, roster_slots: [...DEFAULT_ROSTER_SLOTS] },
      viewerTeamId: null,
      loading: false,
      error: null,
    }));
    renderWithProviders(<PlayerManagement />);
    await screen.findByText("Steady Guy");

    const callsBefore = apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length;
    // Toggling Watching re-renders the component (and so calls useLeague
    // again) without changing anything fetchPlayers should care about.
    await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));

    expect(
      apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length,
    ).toBe(callsBefore);
  });

  // #2553: a mount with no ?league= used to read the list twice - once
  // leagueless as soon as the league list landed, then again once the page
  // redirected to the first league. The two counting tests above measured
  // between those reads, so they flaked on timing.
  test("#2553: a mount with no ?league= reads /api/players once, for the first league", async () => {
    mockBrowser({ players: [player({ id: 1, name: "Settled Guy" })] });
    renderWithProviders(<PlayerManagement />);
    await screen.findByText("Settled Guy");
    // Let the league redirect (and any read it triggers) run to completion.
    await waitFor(() => expect(screen.getByLabelText("League")).toHaveTextContent("Sunday Ballers"));
    await new Promise((resolve) => setTimeout(resolve, 50));

    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls).toHaveLength(1);
    expect(playerCalls[0][1].params.leagueId).toBe(1);
  });

  // Formal review f3: the players fetch now holds while the SELECTED
  // league's own template is loading, rather than firing once under the
  // fallback template and again once the real one lands.
  test("f3: a loading-to-loaded template transition issues exactly one filtered /api/players call", async () => {
    // watching: true so Loader Guy stays visible once the Watching toggle
    // (this test's neutral rerender trigger, below) filters the list.
    mockBrowser({ players: [player({ id: 1, name: "Loader Guy", watching: true })] });
    let templateLoaded = false;
    useLeague.mockImplementation(() => (
      templateLoaded
        ? { league: { ...league, roster_slots: DEFAULT_ROSTER_SLOTS }, viewerTeamId: null, loading: false, error: null }
        : { league: null, viewerTeamId: null, loading: true, error: null }
    ));
    renderWithProviders(<PlayerManagement />, { route: "/player?league=1&pos=RB", path: "/player" });

    await screen.findByRole("link", { name: "Set lineup" });
    expect(
      apiClient.get.mock.calls.filter(([url]) => url === "/api/players"),
    ).toHaveLength(0);

    templateLoaded = true;
    // Any rerender picks up the mock's new (now loaded) return value.
    await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));

    await screen.findByText("Loader Guy");
    const playerCalls = apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
    expect(playerCalls).toHaveLength(1);
    expect(playerCalls[0][1].params.position).toBe("RB");
  });

  // Formal review f2 (round 2): useResource's stale-while-revalidate reload
  // (an invalidation of an already-loaded row) sets `loading` true while
  // KEEPING `templateLeague` set - unlike a first load, nothing about the
  // template actually became unknown, so this must never hold or refetch.
  test("f2: a stale-while-revalidate reload (loading true, template kept) issues no extra /api/players call", async () => {
    mockBrowser({ players: [player({ id: 1, name: "Revalidate Guy", watching: true })] });
    let revalidating = false;
    useLeague.mockImplementation(() => ({
      // A fresh roster_slots array every call (as a real reload would hand
      // back) with unchanged content - `loading` toggles, `league` never
      // goes null.
      league: { ...league, roster_slots: [...DEFAULT_ROSTER_SLOTS] },
      viewerTeamId: null,
      loading: revalidating,
      error: null,
    }));
    renderWithProviders(<PlayerManagement />, { route: "/player?league=1&pos=RB", path: "/player" });

    await screen.findByText("Revalidate Guy");
    const callsAfterInitialLoad = apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length;
    expect(callsAfterInitialLoad).toBeGreaterThan(0);

    // The reload starts (loading flips true, template row kept on screen)...
    revalidating = true;
    await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));
    // ...and lands (loading flips back false, unchanged content).
    revalidating = false;
    await userEvent.click(screen.getByRole("checkbox", { name: "Watching" }));

    expect(
      apiClient.get.mock.calls.filter(([url]) => url === "/api/players").length,
    ).toBe(callsAfterInitialLoad);
  });
});

// #1778 (spec #1774): the Players page's Proj Wk column reads the server's
// verdict, "no history" with no number for a Position-baseline projection.
test("a Position-baseline row reads \"no history\" in Proj Wk, no number; an evidenced row keeps its number (#1778)", async () => {
  mockBrowser({
    players: [
      player({ id: 1, name: "Carson Beck", startVerdict: { outcome: 'not_recommended', reason: 'no_history', numberTrusted: false }, projWeek: { week: 4, points: 15.37 }, weeks: [] }),
      player({ id: 2, name: "Real Starter", projWeek: { week: 4, points: 17.2 }, weeks: [] }),
    ],
  });
  renderWithProviders(<PlayerManagement />);

  const rows = await screen.findAllByTestId("player-row");
  const beck = rows.find((row) => row.textContent.includes("Carson Beck"));
  const starter = rows.find((row) => row.textContent.includes("Real Starter"));
  expect(within(beck).getByText("no history")).toBeInTheDocument();
  expect(beck.textContent).not.toMatch(/15\.4|15\.37/);
  expect(within(starter).getByText("17.2")).toBeInTheDocument();
});

// #1974, spec #1973 P1: at a full roster the row's Add opens the add and drop
// sheet instead of posting a plain add the server would refuse.
describe("roster moves from the row (#1974)", () => {
  const fullRoster = [
    { id: 30, name: "Bench Guy", position: "WR", projected_weekly_points: 3.2 },
    { id: 31, name: "Star Guy", position: "QB", projected_weekly_points: 22.4 },
  ];
  const fullContext = {
    leagueName: "Sunday Ballers",
    rosterCount: 14,
    rosterCapacity: 14,
    waiverType: "faab",
    faabRemaining: 72,
    dropSuggestion: { id: 30, name: "Bench Guy" },
  };

  test("at a full roster the free agent row's Add opens the sheet, preselects the suggestion, and posts nothing", async () => {
    mockBrowser({ players: [player({ id: 8, name: "Free Agent" })], context: fullContext, roster: fullRoster });
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));

    expect(await screen.findByRole("dialog", { name: "Add Free Agent" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Bench Guy/ })).toBeChecked();
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  test("Add and drop in the sheet deletes the drop, posts the add, and refreshes", async () => {
    mockBrowser({ players: [player({ id: 8, name: "Free Agent" })], context: fullContext, roster: fullRoster });
    apiClient.delete.mockResolvedValue({});
    apiClient.post.mockResolvedValue({});
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add and drop" }));

    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith("/api/team/roster/8", { leagueId: 1 }));
    expect(apiClient.delete).toHaveBeenCalledWith("/api/team/roster/30?leagueId=1");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add Free Agent" })).not.toBeInTheDocument());
  });

  test("below capacity the same click posts the add with no sheet", async () => {
    mockBrowser({ players: [player({ id: 8, name: "Free Agent" })], roster: fullRoster });
    apiClient.post.mockResolvedValue({});
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));

    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith("/api/team/roster/8", { leagueId: 1 }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("the busy row is named Adding <name> while its add is in flight", async () => {
    mockBrowser({ players: [player({ id: 8, name: "Free Agent" })] });
    let resolvePost;
    apiClient.post.mockReturnValue(new Promise((resolve) => { resolvePost = resolve; }));
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));

    expect(await screen.findByRole("button", { name: "Adding Free Agent" })).toBeDisabled();
    expect(screen.getByText("Adding…")).toBeInTheDocument();
    resolvePost({});
    expect(await screen.findByRole("button", { name: "Add Free Agent" })).toBeEnabled();
  });

  test.each([
    ["pre-draft", { draft_status: "pending", season_status: "preseason" }, "Draft not started"],
    ["season complete", { season_status: "complete" }, "Season complete"],
  ])("a %s league keeps the phase label on a disabled free agent row", async (_phase, overrides, label) => {
    mockBrowser({ leagues: [{ ...league, ...overrides }], players: [player({ id: 8, name: "Free Agent" })] });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("button", { name: label })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add Free Agent" })).not.toBeInTheDocument();
  });

  test("a My team row drops after a confirmation, and the dialog carries the neutral copy", async () => {
    mockBrowser({
      players: [player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } })],
    });
    apiClient.delete.mockResolvedValue({});
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Drop My Starter" }));

    expect(await screen.findByRole("dialog", { name: "Drop My Starter?" })).toBeInTheDocument();
    expect(screen.getByText(/The slot stays empty until you fill it/)).toBeInTheDocument();
    expect(apiClient.delete).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Drop" }));

    await waitFor(() => expect(apiClient.delete).toHaveBeenCalledWith("/api/team/roster/3?leagueId=1"));
  });

  // #3326: a landed drop, and a 404 re-read that removes the row, hand focus to the list heading; a refusal moves nothing.
  const myStarter = () => player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } });
  const confirmDropOf = async (name) => {
    await userEvent.click(await screen.findByRole("button", { name: `Drop ${name}` }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: `Drop ${name}?` })).getByRole("button", { name: "Drop" }));
  };

  test("a landed drop hands focus to the list heading once the list is read without the Player (#3326 case F)", async () => {
    const other = player({ id: 4, name: "Free Agent" });
    mockBrowser({ players: [myStarter(), other] });
    apiClient.delete.mockImplementation(() => { mockBrowser({ players: [other] }); return Promise.resolve({}); });
    renderWithProviders(<PlayerManagement />);

    await confirmDropOf("My Starter");

    await waitFor(() => expect(screen.queryByRole("button", { name: "Drop My Starter" })).not.toBeInTheDocument());
    expect(screen.getByTestId("player-list-heading")).toHaveFocus();
  });

  test("a 404 re-read that removes the row hands focus to the list heading the same way (#3326 case F)", async () => {
    const other = player({ id: 4, name: "Free Agent" });
    mockBrowser({ players: [myStarter(), other] });
    apiClient.delete.mockImplementation(() => { mockBrowser({ players: [other] }); return Promise.reject({ response: { status: 404 } }); });
    renderWithProviders(<PlayerManagement />);

    await confirmDropOf("My Starter");

    await waitFor(() => expect(screen.queryByRole("button", { name: "Drop My Starter" })).not.toBeInTheDocument());
    expect(screen.getByTestId("player-list-heading")).toHaveFocus();
  });

  test("a refused drop returns focus to the row's Drop button and moves nothing (#3326 case G)", async () => {
    mockBrowser({ players: [myStarter()] });
    apiClient.delete.mockRejectedValue({ response: { status: 409, data: { error: "locked" } } });
    renderWithProviders(<PlayerManagement />);

    const drop = await screen.findByRole("button", { name: "Drop My Starter" });
    await confirmDropOf("My Starter");

    await waitFor(() => expect(apiClient.delete).toHaveBeenCalled());
    await waitFor(() => expect(drop).toHaveFocus());
  });

  // #3326: a press that does not focus its button (a tap in Safari) hands focus to the heading once the dropped row has left the list.
  test("a focus-less press whose dropped row leaves the list hands focus to the list heading (#3326)", async () => {
    const other = player({ id: 4, name: "Free Agent" });
    mockBrowser({ players: [myStarter(), other] });
    apiClient.delete.mockImplementation(() => { mockBrowser({ players: [other] }); return Promise.resolve({}); });
    renderWithProviders(<PlayerManagement />);

    fireEvent.click(await screen.findByRole("button", { name: "Drop My Starter" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Drop My Starter?" })).getByRole("button", { name: "Drop" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Drop My Starter" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("player-list-heading")).toHaveFocus());
  });

  // #3326: a press that does not focus its button (a tap in Safari) still moves no focus when the dropped row stays in the list.
  test("a drop whose row stays in the list moves no focus, even from a press that did not focus its button (#3326)", async () => {
    const other = player({ id: 4, name: "Free Agent" });
    mockBrowser({ players: [myStarter(), other] });
    // The dropped Player is still listed, now a free agent: his row keeps its button.
    apiClient.delete.mockImplementation(() => { mockBrowser({ players: [player({ id: 3, name: "My Starter" }), other] }); return Promise.resolve({}); });
    renderWithProviders(<PlayerManagement />);

    fireEvent.click(await screen.findByRole("button", { name: "Drop My Starter" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Drop My Starter?" })).getByRole("button", { name: "Drop" }));

    await waitFor(() => expect(apiClient.delete).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Add My Starter" })).toBeInTheDocument();
    expect(screen.getByTestId("player-list-heading")).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  test("a My team row's Drop is disabled while the phase blocks roster moves", async () => {
    const preDraft = { ...league, draft_status: "pending", season_status: "preseason" };
    mockBrowser({
      leagues: [preDraft],
      players: [player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } })],
    });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("button", { name: "Drop My Starter" })).toBeDisabled();
  });
});

// #3061: the page head says why roster moves are closed, as one visible line; the drafting note links to the Draft room.
// #3341: a landed add or a refused one hands focus back to its Add button, or to the pool top once the row has left the list.
// Chromium blurs the pressed Add once it is disabled and jsdom does not, so focus is moved to the body first, as the Watch cases do.
describe("Add focus hand-off (#3341)", () => {
  const ROUTE = { route: "/player?league=1", path: "/player" };
  const freeAgent = () => player({ id: 8, name: "Free Agent" });
  const myTeam = () => player({ id: 8, name: "Free Agent", availability: { state: "my_team", teamId: null, teamName: null, availableAt: null } });
  const rostered = () => player({ id: 8, name: "Free Agent", availability: { state: "rostered", teamId: 2, teamName: "Other Team", availableAt: null } });

  // The add's POST is held until the test settles it, so the re-read the add makes can be set up first.
  function holdPost() {
    const settle = {};
    apiClient.post.mockImplementation(() => new Promise((resolve, reject) => { settle.resolve = resolve; settle.reject = reject; }));
    return settle;
  }

  async function pressAddAndBlur(name) {
    const add = await screen.findByRole("button", { name: `Add ${name}` });
    await userEvent.click(add);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalled());
    const search = screen.getByLabelText("Search this list");
    act(() => { search.focus(); search.blur(); });
    expect(document.body).toHaveFocus();
    return add;
  }

  test("A: a landed add keeps focus on its button, now labelled Drop", async () => {
    mockBrowser({ players: [freeAgent()] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, ROUTE);
    const add = await pressAddAndBlur("Free Agent");

    mockBrowser({ players: [myTeam()] });
    await act(async () => settle.resolve({}));

    await waitFor(() => expect(add).toHaveFocus());
    expect(screen.getByRole("button", { name: "Drop Free Agent" })).toBe(add);
  });

  test("B: a 409 that leaves the Player rostered on another Team moves focus to the pool top", async () => {
    mockBrowser({ players: [freeAgent()] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, ROUTE);
    await pressAddAndBlur("Free Agent");

    mockBrowser({ players: [rostered()] });
    await act(async () => settle.reject(refusedWith));

    expect(await screen.findByRole("link", { name: "Trade for Free Agent" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("player-pool-top")).toHaveFocus());
  });

  test("C: a 409 that leaves the Player a free agent returns focus to the enabled Add", async () => {
    mockBrowser({ players: [freeAgent()] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, ROUTE);
    const add = await pressAddAndBlur("Free Agent");

    await act(async () => settle.reject(refusedWith));

    await waitFor(() => expect(add).toBeEnabled());
    await waitFor(() => expect(add).toHaveFocus());
  });

  test("D: a landed add that the Free agents filter takes out of the list moves focus to the pool top", async () => {
    const other = player({ id: 4, name: "Other Player" });
    mockBrowser({ players: [freeAgent(), other] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, { route: "/player?league=1&availability=free_agent", path: "/player" });
    await pressAddAndBlur("Free Agent");

    mockBrowser({ players: [other] });
    await act(async () => settle.resolve({}));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Add Free Agent" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("player-pool-top")).toHaveFocus());
  });

  test("E: a failed add that is not a 409 returns focus to the enabled Add", async () => {
    mockBrowser({ players: [freeAgent()] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, ROUTE);
    const add = await pressAddAndBlur("Free Agent");

    await act(async () => settle.reject({ response: { status: 500 } }));

    await waitFor(() => expect(add).toBeEnabled());
    await waitFor(() => expect(add).toHaveFocus());
  });

  test("F: focus the manager moves to while the add is in flight is not pulled back", async () => {
    mockBrowser({ players: [freeAgent()] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, ROUTE);
    const add = await screen.findByRole("button", { name: "Add Free Agent" });
    await userEvent.click(add);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalled());
    const search = screen.getByLabelText("Search this list");
    act(() => { search.focus(); });

    await act(async () => settle.resolve({}));

    await waitFor(() => expect(add).toBeEnabled());
    expect(search).toHaveFocus();
  });

  test("G: a Claim press hands focus on from nothing, so focus stays on the body", async () => {
    const waiver = player({ id: 5, name: "Waiver Guy", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } });
    mockBrowser({ leagues: [priorityLeague], players: [waiver] });
    const settle = holdPost();
    renderWithProviders(<SnackbarProvider><PlayerManagement /></SnackbarProvider>, ROUTE);
    await userEvent.click(await screen.findByRole("button", { name: "Claim Waiver Guy" }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalled());
    const search = screen.getByLabelText("Search this list");
    act(() => { search.focus(); search.blur(); });
    expect(document.body).toHaveFocus();

    await act(async () => settle.resolve({}));

    await waitFor(() => expect(screen.getByRole("button", { name: "Claim Waiver Guy" })).toBeEnabled());
    expect(document.body).toHaveFocus();
  });
});

describe("phase note in the page head (#3061)", () => {
  const freeAgents = [player({ id: 8, name: "Free Agent" })];

  test("pre-draft: the note names the Draft Room, with no link", async () => {
    mockBrowser({ leagues: [{ ...league, draft_status: "pending", season_status: "preseason" }], players: freeAgents });
    renderWithProviders(<PlayerManagement />);

    const note = await screen.findByTestId("players-phase-note");
    expect(note).toHaveTextContent("Players are added through the Draft Room.");
    expect(note).toBeVisible();
    expect(within(note).queryByRole("link")).not.toBeInTheDocument();
  });

  test("drafting: the note links to the Draft room, and the free-agent row reads Draft in progress and is disabled", async () => {
    mockBrowser({ leagues: [{ ...league, draft_status: "active" }], players: freeAgents });
    renderWithProviders(<PlayerManagement />);

    const note = await screen.findByTestId("players-phase-note");
    expect(note).toHaveTextContent("Draft picks must be made in the Draft Room.");
    expect(within(note).getByRole("link", { name: "Open Draft Room" })).toHaveAttribute("href", "/league/1/draft");
    expect(note).toBeVisible();
    expect(await screen.findByRole("button", { name: "Draft in progress" })).toBeDisabled();

    // Not inside the screen-reader-only style. The row helper is the one SR-only node, so the probe must see it too.
    const srOnly = (el) => getComputedStyle(el).position === "absolute" && getComputedStyle(el).width === "1px";
    expect(srOnly(screen.getByText("Draft picks must be made in the Draft Room.", { selector: "span" }))).toBe(true);
    // Testing Library has no query for "ancestor with this style", so the walk up the tree is direct.
    // eslint-disable-next-line testing-library/no-node-access
    for (let el = note; el; el = el.parentElement) expect(srOnly(el)).toBe(false);
  });

  test("complete: the note says roster moves are closed for the season", async () => {
    mockBrowser({ leagues: [{ ...league, draft_status: "complete", season_status: "complete" }], players: freeAgents });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByTestId("players-phase-note")).toHaveTextContent("Roster moves are closed for this season.");
  });

  test.each([
    ["in season", { draft_status: "complete", season_status: "regular" }],
    ["in the playoffs", { draft_status: "complete", season_status: "playoffs" }],
  ])("%s: the page head has no phase note", async (_phase, overrides) => {
    mockBrowser({ leagues: [{ ...league, ...overrides }], players: freeAgents });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("button", { name: "Add Free Agent" })).toBeEnabled();
    expect(screen.queryByTestId("players-phase-note")).not.toBeInTheDocument();
  });

  test("no league selected: no phase note", async () => {
    mockBrowser({ leagues: [] });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("link", { name: "Go to Leagues" })).toBeInTheDocument();
    expect(screen.queryByTestId("players-phase-note")).not.toBeInTheDocument();
  });
});

// #3295: a commissioner Roster lock disables the roster moves on the rows with the lock's copy, and a banner says why.
describe("commissioner Roster lock on the Players rows (#3295)", () => {
  const lockCopy = "Transactions locked by your commissioner";
  const rowPlayers = [
    player({ id: 8, name: "Free Agent" }),
    player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } }),
    player({ id: 2, name: "On Waivers", availability: { state: "waivers", teamId: null, teamName: null, availableAt: null } }),
  ];

  test("on a locked League the free agent's Add, a rostered player's Drop and a waiver player's Claim are disabled with the lock copy, and Add posts nothing", async () => {
    mockBrowser({ leagues: [{ ...league, transactions_locked: true }], players: rowPlayers });
    renderWithProviders(<PlayerManagement />);

    const add = await screen.findByRole("button", { name: "Transactions locked" });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(lockCopy);
    expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Drop My Starter" })).toHaveAccessibleDescription(lockCopy);
    expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Claim On Waivers" })).toHaveAccessibleDescription(lockCopy);

    await userEvent.click(add);
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  test("on an unlocked League the same rows stay enabled, and no lock copy shows", async () => {
    mockBrowser({ leagues: [{ ...league, transactions_locked: false }], players: rowPlayers });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("button", { name: "Add Free Agent" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Drop My Starter" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Claim On Waivers" })).toBeEnabled();
    expect(screen.queryByTestId("transactions-locked-banner")).not.toBeInTheDocument();
  });

  test("a locked League shows the lock as a status banner with its copy, and the head carries no second copy of it", async () => {
    mockBrowser({ leagues: [{ ...league, transactions_locked: true }], players: rowPlayers });
    renderWithProviders(<PlayerManagement />);

    const banner = await screen.findByTestId("transactions-locked-banner");
    expect(banner).toHaveAttribute("role", "status");
    expect(banner).toHaveTextContent(/^Transactions locked by your commissioner$/);
    expect(screen.queryByTestId("players-phase-note")).not.toBeInTheDocument();
  });

  test.each([
    ["a locked League whose draft has not started", { transactions_locked: true, draft_status: "pending", season_status: "preseason" }, "Draft not started"],
    ["an unlocked League", { transactions_locked: false }, "Add Free Agent"],
  ])("%s shows no lock banner, and its phase reason stays on the row", async (_case, overrides, name) => {
    mockBrowser({ leagues: [{ ...league, ...overrides }], players: rowPlayers });
    renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("button", { name })).toBeInTheDocument();
    expect(screen.queryByTestId("transactions-locked-banner")).not.toBeInTheDocument();
  });
});

// #3569: a locked Team disables its Manager's roster moves with the Team's own sentence, while the League stays open.
describe("Team Roster lock on the Players rows (#3569)", () => {
  const teamLockCopy = "Transactions locked for your team by your commissioner";

  test("on an unlocked League whose Team is locked, a free agent's Add is disabled and described by the Team sentence, and Add posts nothing", async () => {
    mockBrowser({ leagues: [{ ...league, transactions_locked: false, my_team_locked: true }], players: [player({ id: 8, name: "Free Agent" })] });
    renderWithProviders(<PlayerManagement />);

    const add = await screen.findByRole("button", { name: "Transactions locked" });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(teamLockCopy);

    await userEvent.click(add);
    expect(apiClient.post).not.toHaveBeenCalled();
  });
});

// #3330: a row tap on a locked League opens the Decision card, whose own Add carries the same commissioner lock.
describe("commissioner Roster lock on the Decision card (#3330)", () => {
  const lockCopy = "Transactions locked by your commissioner";
  const rowPlayers = [player({ id: 8, name: "Free Agent" })];

  test("on a locked League a free agent's card Add is disabled with the lock copy, and nothing posts", async () => {
    mockBrowser({ leagues: [{ ...league, transactions_locked: true }], players: rowPlayers });
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Free Agent" }));
    const dialog = await screen.findByRole("dialog");
    const add = await within(dialog).findByTestId("add-player-submit");
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(lockCopy);

    await userEvent.click(add);
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  test("on an unlocked League the same card's Add stays enabled, with no lock copy", async () => {
    mockBrowser({ leagues: [{ ...league, transactions_locked: false }], players: rowPlayers });
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Free Agent" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByTestId("add-player-submit")).toBeEnabled();
    expect(within(dialog).queryByText(lockCopy)).not.toBeInTheDocument();
  });
});

// ADR 0067 / spec #2453: the Players page is on Play-select. No cursor, no filled action outside a modal.
/* eslint-disable testing-library/no-container, testing-library/no-node-access -- the Play-select look is asserted by its class and data-variant markup, which have no role */
describe("Play-select look (spec #2453)", () => {
  const myTeamPlayer = player({ id: 3, name: "My Starter", availability: { state: "my_team", teamId: 1, teamName: null, availableAt: null } });
  const propsOf = (spy) => spy.mock.calls.map(([props]) => props);

  test("the page is a Play-select root with a pixel h1 and renders every slice", async () => {
    mockBrowser({ players: [player({ id: 8, name: "Free Agent" }), myTeamPlayer] });
    const { container } = renderWithProviders(<PlayerManagement />);

    expect(await screen.findByRole("heading", { level: 1, name: "Players" })).toBeInTheDocument();
    expect(container.querySelector(".ps-root")).not.toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Free Agent" }));

    expect(propsOf(mockSpy.row).length).toBeGreaterThan(0);
  });

  test("a full roster's Add opens the add and drop sheet in the Play-select look", async () => {
    mockBrowser({
      players: [player({ id: 8, name: "Free Agent" })],
      context: { leagueName: "Sunday Ballers", rosterCount: 14, rosterCapacity: 14, waiverType: "faab", faabRemaining: 72 },
      roster: [{ id: 30, name: "Bench Guy", position: "WR", projected_weekly_points: 3.2 }],
    });
    renderWithProviders(<PlayerManagement />);

    await userEvent.click(await screen.findByRole("button", { name: "Add Free Agent" }));

    const dialog = await screen.findByRole("dialog", { name: "Add Free Agent" });
    expect(dialog.closest(".ps-root")).not.toBeNull();
    expect(within(dialog).getByRole("button", { name: "Add and drop" })).toHaveAttribute("data-variant", "fill");
  });

  test("the page renders no filled action and no cursor outside a dialog", async () => {
    mockBrowser({ players: [player({ id: 8, name: "Free Agent" }), myTeamPlayer] });
    const { container } = renderWithProviders(<PlayerManagement />);

    await screen.findByRole("button", { name: "Add Free Agent" });
    expect(container.querySelectorAll('[data-variant="fill"]')).toHaveLength(0);
    expect(container.querySelectorAll(".cursor")).toHaveLength(0);
    expect(container.querySelectorAll('[data-variant="ghost"]').length).toBeGreaterThan(0);
  });
});
/* eslint-enable testing-library/no-container, testing-library/no-node-access */
