import React, { createRef } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { TableCell, TableRow } from "@mui/material";
import renderWithProviders from "../../../test-utils/renderWithProviders";
import apiClient from "../../../api/apiClient";
import { useLeague } from "../../../hooks/useLeague";
import { useLocation, useSearchParams } from "react-router-dom";
import PlayerPool from "./PlayerPool";
import PlayerRowTableHead from "../../player-row/ui/PlayerRowTableHead";

jest.mock("../../../api/apiClient", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
jest.mock("../../../hooks/useLeague", () => ({ useLeague: jest.fn() }));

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

const josh = { ...player, id: 2, name: "Josh Allen" };
const joe = { ...player, id: 3, name: "Joe Burrow" };
const page = (players, total = players.length) => ({
  data: { players, totalPages: 1, total, context: null },
});
// A read the test settles by hand, so it can finish after a newer read.
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPool(props = {}, route = "/", outside = null) {
  return renderWithProviders(
    <>
      <PlayerPool
        leagueId="1"
        columnCount={1}
        renderTableHead={() => (
          <TableRow>
            <TableCell>Player</TableCell>
          </TableRow>
        )}
        renderRow={(row) => (
          <TableRow>
            <TableCell>{row.name}</TableCell>
          </TableRow>
        )}
        {...props}
      />
      {outside}
    </>,
    { route },
  );
}

beforeEach(() => {
  useLeague.mockReturnValue({ league: { id: 1 }, loading: false, error: null });
  apiClient.get.mockResolvedValue({
    data: { players: [player], totalPages: 1, total: 1, context: null },
  });
});
afterEach(() => jest.clearAllMocks());

const playerReads = () => apiClient.get.mock.calls.filter(([url]) => url === "/api/players");

test("unlocked, the Availability control renders and All sends no availability", async () => {
  renderPool();
  await waitFor(() => expect(playerReads()).toHaveLength(1));
  expect(screen.getByRole("radiogroup", { name: "Availability" })).toBeInTheDocument();
  expect(playerReads()[0][1].params.availability).toBeUndefined();
});

test("locked, every read sends the locked Availability and no Availability control renders", async () => {
  // A stale ?availability= in the URL must not override the lock.
  renderPool({ availabilityLock: "waivers" }, "/?availability=rostered&page=2&q=mah");
  await waitFor(() => expect(playerReads().length).toBeGreaterThan(0));
  playerReads().forEach(([, config]) => expect(config.params.availability).toBe("waivers"));
  expect(screen.queryByRole("radiogroup", { name: "Availability" })).not.toBeInTheDocument();
  expect(screen.queryByText("Free agents")).not.toBeInTheDocument();
  expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
});

test("the Availability control says Your team, and choosing it sends availability=my_team", async () => {
  renderPool();
  const group = await screen.findByRole("radiogroup", { name: "Availability" });
  expect(within(group).getByRole("radio", { name: "Your team" })).toBeInTheDocument();
  expect(within(group).queryByRole("radio", { name: "My team" })).not.toBeInTheDocument();
  fireEvent.click(within(group).getByRole("radio", { name: "Your team" }));
  await waitFor(() => expect(playerReads().at(-1)[1].params.availability).toBe("my_team"));
});

// The footer's one definitions line: the frame's one Endzone Forecast credit (DESIGN.md "Say it once").
const credit = () => screen.findAllByText(/Endzone Forecast/);

test("the footer defines the figures once: one Endzone Forecast line naming Upgrade and Ownership", async () => {
  renderPool();
  const lines = await credit();
  expect(lines).toHaveLength(1);
  expect(lines[0]).toHaveTextContent("Upgrade is");
  expect(lines[0]).toHaveTextContent("Ownership is");
});

test("best ball's definitions line names no Upgrade", async () => {
  renderPool({ bestBall: true });
  const [line] = await credit();
  expect(line).not.toHaveTextContent("Upgrade is");
  expect(line).toHaveTextContent("Ownership is");
});

test("a hidden Ownership column's definitions line names no Ownership", async () => {
  renderPool({ hideOwnership: true });
  const [line] = await credit();
  expect(line).toHaveTextContent("Upgrade is");
  expect(line).not.toHaveTextContent("Ownership is");
});

test("byeWeekFilter sends the ?bye= week as byeWeeks, and without the prop the param is ignored", async () => {
  renderPool({ byeWeekFilter: true }, "/?bye=7");
  await waitFor(() => expect(playerReads().length).toBeGreaterThan(0));
  expect(playerReads()[0][1].params.byeWeeks).toBe("7");
  expect(screen.getByRole("combobox", { name: "Bye week" })).toBeInTheDocument();
});

test("no byeWeekFilter prop: no Bye week control and no byeWeeks param", async () => {
  renderPool({}, "/?bye=7");
  await waitFor(() => expect(playerReads().length).toBeGreaterThan(0));
  expect(playerReads()[0][1].params.byeWeeks).toBeUndefined();
  expect(screen.queryByRole("combobox", { name: "Bye week" })).not.toBeInTheDocument();
});

test("emptyCopy replaces the default empty message", async () => {
  apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1, total: 0, context: null } });
  renderPool({ emptyCopy: "No players are on waivers" });
  expect(await screen.findByText("No players are on waivers")).toBeInTheDocument();
});

test("a held older read that resolves after a newer one does not overwrite rows, count or onLoaded", async () => {
  const held = deferred();
  const onLoaded = jest.fn();
  apiClient.get.mockImplementation((url, { params }) =>
    params.search === "jo" ? held.promise : Promise.resolve(page([josh])),
  );
  renderPool({ onLoaded }, "/?q=jo");
  await waitFor(() => expect(playerReads()).toHaveLength(1));
  fireEvent.change(screen.getByRole("textbox", { name: "Search this list" }), { target: { value: "josh" } });
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  await act(async () => held.resolve(page([joe], 3)));
  expect(screen.queryByText("Joe Burrow")).not.toBeInTheDocument();
  expect(screen.getByText("1 player matching “josh”")).toBeInTheDocument();
  expect(onLoaded).toHaveBeenLastCalledWith({ players: [josh], context: null, total: 1 });
});

test("a held older read that rejects after a newer one resolved reports nothing", async () => {
  const held = deferred();
  const onError = jest.fn();
  apiClient.get.mockImplementation((url, { params }) =>
    params.search === "jo" ? held.promise : Promise.resolve(page([josh])),
  );
  renderPool({ onError }, "/?q=jo");
  await waitFor(() => expect(playerReads()).toHaveLength(1));
  fireEvent.change(screen.getByRole("textbox", { name: "Search this list" }), { target: { value: "josh" } });
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  await act(async () => held.reject(new Error("jo timed out")));
  expect(onError).not.toHaveBeenCalledWith("jo timed out");
  expect(screen.getByText("Josh Allen")).toBeInTheDocument();
});

test("while the first read is held, the list is loading: skeleton rows, aria-busy, no empty message, pager or count", async () => {
  const held = deferred();
  apiClient.get.mockReturnValue(held.promise);
  renderPool();
  expect(screen.getByTestId("player-pool-loading")).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Players" })).toHaveAttribute("aria-busy", "true");
  expect(screen.queryByText("No players found")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByText(/^\d+ players?/)).not.toBeInTheDocument();
  await act(async () => held.resolve(page([])));
  expect(screen.queryByTestId("player-pool-loading")).not.toBeInTheDocument();
  expect(screen.getByText("No players found")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("0 players");
});

test("a later read keeps the rows on screen and marks the list aria-busy until it lands", async () => {
  const ref = createRef();
  const held = deferred();
  apiClient.get.mockResolvedValueOnce(page([josh])).mockReturnValueOnce(held.promise);
  renderPool({ ref });
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  const table = screen.getByRole("table", { name: "Players" });
  expect(table).not.toHaveAttribute("aria-busy", "true");
  act(() => {
    ref.current.refresh();
  });
  expect(table).toHaveAttribute("aria-busy", "true");
  expect(screen.getByText("Josh Allen")).toBeInTheDocument();
  expect(screen.queryByTestId("player-pool-loading")).not.toBeInTheDocument();
  await act(async () => held.resolve(page([josh])));
  expect(table).not.toHaveAttribute("aria-busy", "true");
  expect(screen.getByText("Josh Allen")).toBeInTheDocument();
});

test("a first read that rejects draws neither the skeleton nor the empty message", async () => {
  const onError = jest.fn();
  apiClient.get.mockRejectedValue(new Error("boom"));
  renderPool({ onError });
  await waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId("player-pool-loading")).not.toBeInTheDocument();
  expect(screen.queryByText("No players found")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("");
});

test("a failed read with no rows on screen draws no empty message, pager or count", async () => {
  const ref = createRef();
  const onError = jest.fn();
  apiClient.get.mockResolvedValueOnce(page([])).mockRejectedValueOnce(new Error("boom"));
  renderPool({ ref, onError });
  expect(await screen.findByText("No players found")).toBeInTheDocument();
  act(() => {
    ref.current.refresh();
  });
  await waitFor(() => expect(onError).toHaveBeenLastCalledWith(expect.any(String)));
  expect(screen.queryByText("No players found")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("");
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

// #3067: the skeleton holds a later read with no rows on screen, and a failed read with rows keeps the pager.
test("a later read with no rows on screen shows the skeleton and no pager", async () => {
  const ref = createRef();
  const held = deferred();
  apiClient.get.mockResolvedValueOnce(page([])).mockReturnValueOnce(held.promise);
  renderPool({ ref });
  expect(await screen.findByText("No players found")).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  act(() => {
    ref.current.refresh();
  });
  expect(screen.getByTestId("player-pool-loading")).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  await act(async () => held.resolve(page([])));
});

test("a failed read with rows on screen still shows the pager", async () => {
  const ref = createRef();
  const onError = jest.fn();
  apiClient.get.mockResolvedValueOnce(page([josh])).mockRejectedValueOnce(new Error("boom"));
  renderPool({ ref, onError });
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  act(() => {
    ref.current.refresh();
  });
  await waitFor(() => expect(onError).toHaveBeenLastCalledWith(expect.any(String)));
  expect(screen.getByText("Josh Allen")).toBeInTheDocument();
  expect(screen.getByRole("navigation")).toBeInTheDocument();
});

test("ref.refresh() starts a read that supersedes the one before it", async () => {
  const ref = createRef();
  const held = deferred();
  apiClient.get.mockReturnValueOnce(held.promise).mockResolvedValueOnce(page([josh]));
  renderPool({ ref });
  await waitFor(() => expect(playerReads()).toHaveLength(1));
  act(() => {
    ref.current.refresh();
  });
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  await act(async () => held.resolve(page([joe], 3)));
  expect(screen.queryByText("Joe Burrow")).not.toBeInTheDocument();
  expect(screen.getByText("1 player")).toBeInTheDocument();
});

// #3081: the count status names the term its total was read with, not the term typed since.
test("while a newer search is pending, the count keeps the last settled term and total", async () => {
  const held = deferred();
  apiClient.get.mockImplementation((url, { params }) =>
    params.search === "smith" ? held.promise : Promise.resolve(page([josh], 47)),
  );
  renderPool();
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(/^47 players$/);
  fireEvent.change(screen.getByRole("textbox", { name: "Search this list" }), { target: { value: "smith" } });
  await waitFor(() => expect(playerReads()).toHaveLength(2));
  expect(screen.getByRole("status").textContent).toBe("47 players");
  expect(screen.getByText("Josh Allen")).toBeInTheDocument();
  await act(async () => held.resolve(page([josh], 3)));
  expect(screen.getByRole("status").textContent).toBe("3 players matching “smith”");
});

test("a failed search read leaves the count on the last settled term", async () => {
  const held = deferred();
  apiClient.get.mockImplementation((url, { params }) =>
    params.search === "smith" ? held.promise : Promise.resolve(page([josh], 47)),
  );
  renderPool();
  expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Search this list" }), { target: { value: "smith" } });
  await waitFor(() => expect(playerReads()).toHaveLength(2));
  await act(async () => held.reject(new Error("boom")));
  expect(screen.getByRole("status").textContent).toBe("47 players");
  expect(screen.getByText("Josh Allen")).toBeInTheDocument();
});

// #3136: a key typed while the field's own debounced q write is still rendering must survive the
// URL echo of that write; the sync-back would otherwise overwrite the field with the older q.
test("a key typed while the debounced q write is pending survives the write landing", async () => {
  jest.useFakeTimers();
  try {
    renderPool();
    expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
    const box = screen.getByRole("textbox", { name: "Search this list" });
    fireEvent.change(box, { target: { value: "jo" } });
    // One batch: the 300 ms write fires, then the next key lands before React commits the echo.
    // eslint-disable-next-line testing-library/no-unnecessary-act -- a separate act would flush the write before the key
    act(() => {
      jest.advanceTimersByTime(300);
      fireEvent.change(box, { target: { value: "jos" } });
    });
    await waitFor(() =>
      expect(playerReads().map(([, { params }]) => params.search)).toContain("jos"),
    );
    expect(box).toHaveValue("jos");
  } finally {
    jest.useRealTimers();
  }
});

// #3136 guard: a q that changes from outside the field (Back, Forward, a link) still reaches the field.
test("a q changed from outside, with no typing, still updates the field", async () => {
  function Outside() {
    const [, setSearchParams] = useSearchParams();
    return (
      <button type="button" onClick={() => setSearchParams({ q: "josh" })}>
        Go outside
      </button>
    );
  }
  renderPool({}, "/", <Outside />);
  expect(await screen.findByText("Patrick Mahomes")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Go outside" }));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "Search this list" })).toHaveValue("josh"),
  );
});

// The real desktop head: a header press here is the press a manager makes.
let urlSearch = "";
function Where() {
  urlSearch = useLocation().search;
  return null;
}
const lastRead = () => playerReads().at(-1)[1].params;
const headerPool = () =>
  renderPool({ renderTableHead: (head) => <PlayerRowTableHead {...head} /> }, "/", <Where />);

test("pressing Ownership sorts by it descending, the URL and Sort select follow, and a second press reads ascending", async () => {
  headerPool();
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
  headerPool();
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
  renderPool({ leagueId: "", renderTableHead: (head) => <PlayerRowTableHead {...head} /> }, "/", <Where />);
  expect(await screen.findByRole("button", { name: "Player" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "ROS" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ownership" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upgrade" })).not.toBeInTheDocument();
});
