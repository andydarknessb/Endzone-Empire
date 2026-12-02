import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { TableCell, TableRow } from "@mui/material";
import { useLocation } from "react-router-dom";
import renderWithProviders from "../../test-utils/renderWithProviders";
import apiClient from "../../api/apiClient";
import { useLeague } from "../../hooks/useLeague";
import { PlayerPool } from "../../widgets/player-pool";
import { PlayerRowTableHead } from "../../widgets/player-row";

// The Players page composes the pool with the real desktop head (ADR 0020: the widgets do not import each
// other, so this composition test lives at the component layer, where both public indexes are reachable).

jest.mock("../../api/apiClient", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
jest.mock("../../hooks/useLeague", () => ({ useLeague: jest.fn() }));

const player = {
  id: 1,
  name: "Patrick Mahomes",
  position: "QB",
  nfl_team: "Kansas City Chiefs",
  availability: { state: "waivers", teamId: null, teamName: null, availableAt: null },
  projWeek: { week: 3, points: 22.4 },
  ros: { points: 210.5, perGame: 17.5, posRank: null, throughWeek: 17 },
  weeks: [{ week: 3, points: 22.4 }],
  ownership: null,
  upgrade: null,
  watching: false,
};

let urlSearch = "";
function Where() {
  urlSearch = useLocation().search;
  return null;
}

function renderHeaders(props = {}, route = "/") {
  return renderWithProviders(
    <>
      <PlayerPool
        leagueId="1"
        columnCount={8}
        renderTableHead={(head) => <PlayerRowTableHead {...head} />}
        renderRow={(row) => (
          <TableRow>
            <TableCell>{row.name}</TableCell>
          </TableRow>
        )}
        {...props}
      />
      <Where />
    </>,
    { route },
  );
}

beforeEach(() => {
  useLeague.mockReturnValue({ league: { id: 1 }, loading: false, error: null });
  apiClient.get.mockResolvedValue({ data: { players: [player], totalPages: 1, total: 1, context: null } });
});
afterEach(() => jest.clearAllMocks());

const playerReads = () => apiClient.get.mock.calls.filter(([url]) => url === "/api/players");
const lastRead = () => playerReads().at(-1)[1].params;

test("pressing Ownership sorts by it descending, the URL and Sort select follow, and a second press reads ascending", async () => {
  renderHeaders();
  fireEvent.click(await screen.findByRole("button", { name: "Ownership" }));
  await waitFor(() => expect(lastRead()).toMatchObject({ sort: "ownership", dir: "desc" }));
  expect(urlSearch).toContain("sort=ownership");
  expect(urlSearch).toContain("dir=desc");
  expect(screen.getByRole("columnheader", { name: "Ownership" })).toHaveAttribute("aria-sort", "descending");
  expect(screen.getByRole("combobox", { name: "Sort" })).toHaveValue("ownership");
  fireEvent.click(screen.getByRole("button", { name: "Ownership" }));
  await waitFor(() => expect(lastRead()).toMatchObject({ sort: "ownership", dir: "asc" }));
  expect(screen.getByRole("columnheader", { name: "Ownership" })).toHaveAttribute("aria-sort", "ascending");
});

test("Proj Wk and ROS sort descending on their first press, and Player sorts ascending", async () => {
  renderHeaders();
  fireEvent.click(await screen.findByRole("button", { name: "Proj Wk 3" }));
  await waitFor(() => expect(lastRead()).toMatchObject({ sort: "proj_week", dir: "desc" }));
  expect(screen.getByRole("columnheader", { name: "Proj Wk 3" })).toHaveAttribute("aria-sort", "descending");
  fireEvent.click(screen.getByRole("button", { name: "ROS" }));
  await waitFor(() => expect(lastRead()).toMatchObject({ sort: "ros", dir: "desc" }));
  expect(screen.getByRole("columnheader", { name: "Rest of season" })).toHaveAttribute("aria-sort", "descending");
  fireEvent.click(screen.getByRole("button", { name: "Player" }));
  await waitFor(() => expect(lastRead()).toMatchObject({ sort: "name", dir: "asc" }));
  expect(screen.getByRole("columnheader", { name: "Player" })).toHaveAttribute("aria-sort", "ascending");
});

test("outside a league the figure headers are plain text, and Player is still a sort button", async () => {
  renderHeaders({ leagueId: "" });
  expect(await screen.findByRole("button", { name: "Player" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "ROS" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ownership" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upgrade" })).not.toBeInTheDocument();
  expect(within(screen.getByRole("columnheader", { name: "Rest of season" })).queryByRole("button")).not.toBeInTheDocument();
});

test("from the default mount, where Upgrade is already the sort, Upgrade reads descending and a press changes nothing", async () => {
  renderHeaders();
  expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Upgrade" })).toHaveAttribute("aria-sort", "descending");
  const reads = playerReads().length;
  const before = urlSearch;
  fireEvent.click(screen.getByRole("button", { name: "Upgrade" }));
  await act(async () => {});
  expect(screen.getByRole("columnheader", { name: "Upgrade" })).toHaveAttribute("aria-sort", "descending");
  expect(playerReads()).toHaveLength(reads);
  expect(urlSearch).toBe(before);
});
