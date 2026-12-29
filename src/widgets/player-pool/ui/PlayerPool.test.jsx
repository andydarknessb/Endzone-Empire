import React, { createRef } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { TableCell, TableRow } from "@mui/material";
import renderWithProviders from "../../../test-utils/renderWithProviders";
import apiClient from "../../../api/apiClient";
import { useLeague } from "../../../hooks/useLeague";
import { useLocation, useSearchParams } from "react-router-dom";
import { claimDevice, saveDeviceCopy, startDeviceSession } from "../../../lib/deviceCopy";
import { deviceCopyOf, invalidate } from "../../../lib/resourceCache";
import PlayerPool from "./PlayerPool";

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

// Outside a league a figure sort is not offered: a ?sort= naming one falls back to the default, and the Sort select drops it.
test("outside a league a league-scoped ?sort= falls back to the default, and the Sort select offers no figure sort", async () => {
  renderPool({ leagueId: "" }, "/?sort=ownership");
  const select = await screen.findByRole("combobox", { name: "Sort" });
  expect(playerReads().at(-1)[1].params).toMatchObject({ sort: "adp" });
  expect(within(select).queryByRole("option", { name: "Ownership" })).not.toBeInTheDocument();
  expect(within(select).queryByRole("option", { name: "Proj Wk" })).not.toBeInTheDocument();
});

/* eslint-disable testing-library/no-node-access -- the Play-select look is asserted by its class and markup (.cursor, MUI roots), which have no role */
describe("the Play-select pool", () => {
  // ADR 0067 wave 3: the Play-select pool.
  const waiverPlayer = {
    id: 1, name: 'Patrick Mahomes', position: 'QB', nfl_team: 'Kansas City Chiefs', availability: { state: 'waivers' }, projWeek: { week: 3, points: 22.4 }, ros: { points: 210.5 }, weeks: [], ownership: null, upgrade: null, watching: false,
  };
  const head = () => <tr><th>Player</th></tr>;
  const row = (p) => <tr data-testid="ps-row"><td>{p.name}</td></tr>;
  const renderPlainPool = (props = {}) => renderWithProviders(
    <PlayerPool leagueId="1" columnCount={1} renderTableHead={head} renderRow={row} {...props} />,
  );
  // Spec #3094: a probe beside the list shows the URL the page wrote.
  const Where = () => <span data-testid="where">{useLocation().search}</span>;
  const renderAt = (route, props = {}) => renderWithProviders(
    <><PlayerPool leagueId="1" columnCount={1} renderTableHead={head} renderRow={row} {...props} /><Where /></>,
    { route },
  );
  const urlParams = () => new URLSearchParams(screen.getByTestId('where').textContent);
  
  beforeEach(() => {
    useLeague.mockReturnValue({ league: { id: 1 }, loading: false, error: null });
    apiClient.get.mockResolvedValue({ data: { players: [waiverPlayer], totalPages: 1, total: 1, context: null } });
  });
  
  // The table's minimum width is its caller's: the caller's columns sum to it (player-row's column table).
  test('the table is at least the minimum width its caller gives it', async () => {
    renderPlainPool({ tableMinWidth: 1016 });
    const table = await screen.findByRole('table', { name: 'Players' });
    expect(getComputedStyle(table).minWidth).toBe('1016px');
  });
  
  test('a Players frame, native labelled controls, a Play-select pager and the same reads', async () => {
    renderPlainPool({ availabilityLock: 'waivers', byeWeekFilter: true });
    await screen.findByText('Patrick Mahomes');
    expect(screen.getByRole('heading', { name: 'Players' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search this list' })).toBeInTheDocument();
    ['Position', 'Bye week', 'Sort'].forEach((name) => expect(screen.getByRole('combobox', { name })).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Watching' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'page 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('1 player')).toBeInTheDocument();
    expect(document.querySelector('.MuiTextField-root')).toBeNull();
    expect(playerReads()[0][1].params).toMatchObject({ availability: 'waivers', leagueId: 1 });
  });
  
  test('a control writes the URL params the dash controls do', async () => {
    renderPlainPool();
    await screen.findByText('Patrick Mahomes');
    fireEvent.change(screen.getByRole('combobox', { name: 'Position' }), { target: { value: 'QB' } });
    await waitFor(() => expect(playerReads().at(-1)[1].params).toMatchObject({ position: 'QB', page: 1 }));
  });
  
  // Spec #3094: an empty read under a position filter names it, offers Reset, and draws no pager; the count stays for assistive tech.
  test('an empty read with a position filter names it, offers Reset, and draws no pager', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1, total: 0, context: null } });
    renderAt('/?pos=WR');
    expect(await screen.findByText('No players found in WR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset filters' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 players');
  });
  
  // Spec #3094: a caller's empty copy holds only with no filter and no search; otherwise the copy names the filters.
  test('a caller\'s empty copy holds until a filter or search is applied', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1, total: 0, context: null } });
    const { unmount } = renderAt('/', { emptyCopy: 'No players are on waivers' });
    expect(await screen.findByText('No players are on waivers')).toBeInTheDocument();
    unmount();
  
    renderAt('/?pos=WR', { emptyCopy: 'No players are on waivers' });
    expect(await screen.findByText('No players found in WR')).toBeInTheDocument();
    expect(screen.queryByText('No players are on waivers')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 players');
  });
  
  test('a search with a filter names both in the empty copy and the count', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [], totalPages: 1, total: 0, context: null } });
    renderAt('/?pos=WR&q=jo');
    expect(await screen.findByText('No players matching “jo” in WR')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 players matching “jo”');
  });
  
  // Spec #3094: a page empty only because of Watching keeps its pager.
  test('a page empty only because of Watching keeps its pager', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [waiverPlayer], totalPages: 3, total: 60, context: null } });
    renderAt('/?watching=true&page=2');
    expect(await screen.findByText('No watched players on this page')).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });
  
  // Spec #2453: the Players page opts into the dash pool's `stickyHead`; Waivers does not.
  test('stickyHead changes the scroll region and the table markup, and without it they are as before', async () => {
    const { unmount } = renderPlainPool();
    await screen.findByText('Patrick Mahomes');
    const plain = { region: screen.getByRole('region', { name: 'Players, scrollable' }).className, table: screen.getByRole('table', { name: 'Players' }).className };
    unmount();
  
    renderPlainPool({ stickyHead: true });
    await screen.findByText('Patrick Mahomes');
    expect(screen.getByRole('region', { name: 'Players, scrollable' }).className).not.toBe(plain.region);
    expect(screen.getByRole('table', { name: 'Players' }).className).not.toBe(plain.table);
  });
  
  // #3072: with more than one page the count names the page, so a page change reads out (the status text is the same otherwise).
  test('the count names the page once there is more than one', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [waiverPlayer], totalPages: 3, total: 25, context: null } });
    renderPlainPool();
    await screen.findByText('Patrick Mahomes');
    expect(screen.getByRole('status').textContent).toBe('Page 1 of 3, 25 players');
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Page 2 of 3, 25 players'));
  });
  
  // #3057: the pager moves focus to the list top once the page param is written; the filters do not.
  test('pressing Go to page 2 focuses the list top, and changing Position leaves focus on the select', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [waiverPlayer], totalPages: 3, total: 25, context: null } });
    renderPlainPool();
    await screen.findByText('Patrick Mahomes');
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
    await waitFor(() => expect(playerReads().at(-1)[1].params).toMatchObject({ page: 2 }));
    expect(screen.getByTestId('player-pool-top')).toHaveFocus();
  
    const position = screen.getByRole('combobox', { name: 'Position' });
    position.focus();
    fireEvent.change(position, { target: { value: 'QB' } });
    await waitFor(() => expect(playerReads().at(-1)[1].params).toMatchObject({ position: 'QB' }));
    expect(position).toHaveFocus();
  });
  
  // #3057: pressing the page already shown changes no page, so it moves no focus.
  test('pressing the page already shown moves no focus', async () => {
    apiClient.get.mockResolvedValue({ data: { players: [waiverPlayer], totalPages: 3, total: 25, context: null } });
    renderPlainPool();
    await screen.findByText('Patrick Mahomes');
    fireEvent.click(screen.getByRole('button', { name: 'page 1' }));
    expect(screen.getByTestId('player-pool-top')).not.toHaveFocus();
  });
  
  // #3058: a phone width (every media query matches) draws the Filters button, and its drawer is a named dialog.
  test('at a phone width, Filters opens a dialog named Player filters', async () => {
    window.matchMedia = (query) => ({ matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    try {
      renderPlainPool();
      await screen.findByText('Patrick Mahomes');
      fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
      const dialog = screen.getByRole('dialog', { name: 'Player filters' });
      expect(dialog).toBeInTheDocument();
      expect(dialog).toHaveAttribute('aria-modal', 'true');
    } finally {
      delete window.matchMedia;
    }
  });
  
  // #3067: the count's status is mounted from the first render; its text is the count once a read has settled (#3094).
  const phoneQuery = (query) => ({ matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  
  describe.each([
    ['table', false],
    ['card', true],
  ])('the %s layout (#3067)', (layout, phone) => {
    beforeEach(() => {
      if (phone) window.matchMedia = phoneQuery;
    });
    afterEach(() => {
      delete window.matchMedia;
    });
  
    test('the count status is mounted from the first render, and reads its count only once a read has settled', async () => {
      const first = deferred();
      const second = deferred();
      apiClient.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      renderPlainPool();
      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('');
  
      await act(async () => first.resolve(page([])));
      expect(screen.getByRole('status')).toBe(status);
      expect(status).toHaveTextContent('0 players');
  
      fireEvent.change(screen.getByRole('textbox', { name: 'Search this list' }), { target: { value: 'jo' } });
      await waitFor(() => expect(playerReads()).toHaveLength(2));
      expect(screen.getByRole('status')).toBe(status);
      expect(status).toHaveTextContent('');
  
      await act(async () => second.resolve(page([waiverPlayer])));
      expect(status).toHaveTextContent('1 player');
    });
  
    // A later read leaves the old rows up for a second or more: they dim until it lands, so a header's new arrow
    // is not read against rows still in the old order. The first read's skeleton is not dimmed.
    test('rows on screen dim while a later read is in flight, and the first read dims nothing', async () => {
      const first = deferred();
      const second = deferred();
      apiClient.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      renderPlainPool();
      // The dimmed element: the table's body, or each card. The list element a pager press focuses keeps its ring at full strength.
      const list = () => screen.getByTestId('player-pool-top');
      const rows = () => (phone ? list().firstElementChild : list().querySelector('tbody'));
      expect(getComputedStyle(rows()).opacity).not.toBe('0.6');
  
      await act(async () => first.resolve(page([waiverPlayer])));
      expect(getComputedStyle(rows()).opacity).not.toBe('0.6');
  
      fireEvent.change(screen.getByRole('textbox', { name: 'Search this list' }), { target: { value: 'jo' } });
      await waitFor(() => expect(playerReads()).toHaveLength(2));
      expect(screen.getByText('Patrick Mahomes')).toBeInTheDocument();
      expect(getComputedStyle(rows()).opacity).toBe('0.6');
      // The dim waits 200ms, so a read that lands sooner never shows it.
      expect(getComputedStyle(rows()).transition).toContain('200ms');
      expect(getComputedStyle(list()).opacity).not.toBe('0.6');
  
      await act(async () => second.resolve(page([waiverPlayer])));
      expect(getComputedStyle(rows()).opacity).not.toBe('0.6');
    });
  });
  
  describe('at a phone width (#3067)', () => {
    beforeEach(() => {
      window.matchMedia = phoneQuery;
    });
    afterEach(() => {
      delete window.matchMedia;
    });
  
    test('the card list is a region named Players, aria-busy while a read is in flight', async () => {
      const held = deferred();
      apiClient.get.mockReturnValueOnce(held.promise);
      renderPlainPool();
      const region = screen.getByRole('region', { name: 'Players' });
      expect(region).toHaveAttribute('aria-busy', 'true');
  
      await act(async () => held.resolve(page([waiverPlayer])));
      expect(screen.getByRole('region', { name: 'Players' })).toBe(region);
      expect(region).toHaveAttribute('aria-busy', 'false');
    });
  
    test('a held first read draws the skeleton in the card list', () => {
      apiClient.get.mockReturnValueOnce(deferred().promise);
      renderPlainPool();
      expect(screen.getByTestId('player-pool-loading')).toBeInTheDocument();
    });
  
    test('a settled empty read draws the empty copy in the card list', async () => {
      apiClient.get.mockResolvedValue(page([]));
      renderPlainPool();
      expect(await screen.findByText('No players found')).toBeInTheDocument();
      expect(screen.queryByTestId('player-pool-loading')).not.toBeInTheDocument();
    });
  
    test('a settled read with rows draws the pager and the count in the card list', async () => {
      renderPlainPool();
      expect(await screen.findByText('Patrick Mahomes')).toBeInTheDocument();
      expect(screen.getByRole('navigation')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('1 player');
    });
  });
  
  // Spec #3094: the phone Filters button counts the applied filters and names them under it. Reset clears
  // position, availability, bye and Watching, returns to page 1, and keeps search and sort.
  describe('the phone filter summary (#3094)', () => {
    beforeEach(() => {
      window.matchMedia = phoneQuery;
    });
    afterEach(() => {
      delete window.matchMedia;
    });
  
    test('Filters counts the applied filters, names them, and Reset clears them but keeps search and sort', async () => {
      renderAt('/?pos=WR&availability=waivers&q=jo&sort=name&page=2');
      await screen.findByText('Patrick Mahomes');
      expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
      expect(screen.getByTestId('player-pool-filter-summary')).toHaveTextContent('WR, On waivers');
  
      fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
      expect(screen.getByTestId('player-pool-top')).toHaveFocus();
      await screen.findByRole('button', { name: 'Filters' });
      const params = urlParams();
      expect(params.get('q')).toBe('jo');
      expect(params.get('sort')).toBe('name');
      expect(params.has('pos')).toBe(false);
      expect(params.has('availability')).toBe(false);
      expect(params.has('page')).toBe(false);
      expect(screen.queryByTestId('player-pool-filter-summary')).not.toBeInTheDocument();
    });
  
    test('with no filter applied, Filters has no count and no summary line is drawn', async () => {
      renderAt('/?q=jo&sort=name');
      await screen.findByText('Patrick Mahomes');
      expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
      expect(screen.queryByTestId('player-pool-filter-summary')).not.toBeInTheDocument();
    });
  
    test('an availability lock is not a filter, so Filters is not counted', async () => {
      renderPlainPool({ availabilityLock: 'waivers' });
      await screen.findByText('Patrick Mahomes');
      expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    });
  
    test('the drawer Done is its last control in tab order', async () => {
      renderPlainPool();
      await screen.findByText('Patrick Mahomes');
      fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
      const dialog = screen.getByRole('dialog', { name: 'Player filters' });
      const focusable = Array.from(dialog.querySelectorAll('button, input, select, textarea, [tabindex]'))
        .filter((el) => el.tabIndex >= 0 && !el.disabled);
      expect(focusable.at(-1).textContent).toBe('Done');
    });
  });
  
  // #3150: Upgrade is always descending (the server ignores dir), so the Sort direction button is not drawn for it.
  describe('the Sort direction button (#3150)', () => {
    const direction = () => screen.queryByRole('button', { name: /^Sort (ascending|descending)$/, hidden: true });
  
    test('Upgrade, the default sort, draws no Sort direction button', async () => {
      renderAt('/');
      await screen.findByText('Patrick Mahomes');
      expect(direction()).toBeNull();
    });
  
    test('another sort draws it, and pressing it writes dir and flips its label', async () => {
      renderAt('/?sort=adp');
      await screen.findByText('Patrick Mahomes');
      fireEvent.click(screen.getByRole('button', { name: 'Sort ascending' }));
      expect(urlParams().get('dir')).toBe('desc');
      await waitFor(() => expect(playerReads().at(-1)[1].params).toMatchObject({ dir: 'desc' }));
      expect(screen.getByRole('button', { name: 'Sort descending' })).toBeInTheDocument();
    });
  
    test('the button follows the Sort select, so choosing Upgrade hides it and another sort brings it back', async () => {
      renderAt('/?sort=adp');
      await screen.findByText('Patrick Mahomes');
      fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'upgrade' } });
      expect(direction()).toBeNull();
      fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'adp' } });
      await waitFor(() => expect(playerReads().at(-1)[1].params).toMatchObject({ sort: 'adp' }));
      expect(screen.getByRole('button', { name: 'Sort ascending' })).toBeInTheDocument();
    });
  
    test.each([
      ['/?sort=upgrade&dir=desc'],
      ['/?dir=desc'],
    ])('a stale dir on Upgrade draws no button (%s)', async (route) => {
      renderAt(route);
      await screen.findByText('Patrick Mahomes');
      expect(direction()).toBeNull();
    });
  });
});
/* eslint-enable testing-library/no-node-access */

// ADR 0074: a persist caller paints its page's device copy while the first read is out.
describe("the device copy (ADR 0074)", () => {
  const copyKey = (params) => ["players", "7", JSON.stringify(params)];
  const dataCopies = () => Object.keys(window.localStorage).filter((key) => key.startsWith("ee:device:") && !key.endsWith(":viewer"));

  // The params the widget sends for league 7's first page: read from a mount that settles, then torn down.
  async function firstPageParams(route = "/") {
    const { unmount } = renderPool({ persist: true, leagueId: "7" }, route);
    await screen.findByText("Patrick Mahomes");
    const [, { params }] = playerReads()[0];
    unmount();
    apiClient.get.mockClear();
    return params;
  }

  beforeEach(() => {
    startDeviceSession();
    claimDevice({ id: 1 });
  });
  afterEach(() => {
    invalidate(undefined, { reload: false });
    startDeviceSession();
    window.localStorage.clear();
  });

  test("paints the copy while the request is out, and onLoaded says it came from the device", async () => {
    const params = await firstPageParams();
    saveDeviceCopy(copyKey(params), page([josh]).data);
    apiClient.get.mockReturnValue(deferred().promise);
    const onLoaded = jest.fn();
    renderPool({ persist: true, leagueId: "7", onLoaded });
    expect(screen.getByText("Josh Allen")).toBeInTheDocument();
    expect(screen.queryByTestId("player-pool-loading")).not.toBeInTheDocument();
    expect(onLoaded).toHaveBeenLastCalledWith(expect.objectContaining({ players: [josh] }), { fromDevice: true });
  });

  test("the answer replaces the copy without a remount, and the device copy holds the answer", async () => {
    const params = await firstPageParams();
    saveDeviceCopy(copyKey(params), page([josh]).data);
    const held = deferred();
    apiClient.get.mockReturnValue(held.promise);
    const onLoaded = jest.fn();
    renderPool({ persist: true, leagueId: "7", onLoaded });
    const table = screen.getByRole("table", { name: "Players" });
    await act(async () => held.resolve(page([joe])));
    expect(screen.queryByText("Josh Allen")).not.toBeInTheDocument();
    expect(screen.getByText("Joe Burrow")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Players" })).toBe(table);
    expect(onLoaded).toHaveBeenLastCalledWith(expect.objectContaining({ players: [joe] }), { fromDevice: false });
    expect(deviceCopyOf(copyKey(params)).data.players).toEqual([joe]);
  });
  test("a 500 while the copy is on screen takes its rows off, reports the message, and keeps the copy on the device", async () => {
    const params = await firstPageParams();
    saveDeviceCopy(copyKey(params), page([josh]).data);
    const held = deferred();
    apiClient.get.mockReturnValue(held.promise);
    const onError = jest.fn();
    renderPool({ persist: true, leagueId: "7", onError });
    expect(screen.getByText("Josh Allen")).toBeInTheDocument();
    await act(async () => held.reject(Object.assign(new Error("server down"), { response: { status: 500 } })));
    expect(screen.queryByText("Josh Allen")).not.toBeInTheDocument();
    expect(onError).toHaveBeenLastCalledWith(expect.any(String));
    expect(deviceCopyOf(copyKey(params))?.data.players).toEqual([josh]);
  });

  test("a 403 while the copy is on screen takes its rows off and removes the copy from the device", async () => {
    const params = await firstPageParams();
    saveDeviceCopy(copyKey(params), page([josh]).data);
    const held = deferred();
    apiClient.get.mockReturnValue(held.promise);
    renderPool({ persist: true, leagueId: "7", onError: jest.fn() });
    expect(screen.getByText("Josh Allen")).toBeInTheDocument();
    await act(async () => held.reject(Object.assign(new Error("forbidden"), { response: { status: 403 } })));
    expect(screen.queryByText("Josh Allen")).not.toBeInTheDocument();
    expect(deviceCopyOf(copyKey(params))).toBeUndefined();
  });

  test("page 2 and a search keep no copy: a landed read saves none, and a remount with the read out shows the skeleton", async () => {
    for (const route of ["/?page=2", "/?q=allen"]) {
      const { unmount } = renderPool({ persist: true, leagueId: "7" }, route);
      await screen.findByText("Patrick Mahomes");
      expect(dataCopies()).toEqual([]);
      unmount();
      apiClient.get.mockReturnValueOnce(deferred().promise);
      const { unmount: unmountPending } = renderPool({ persist: true, leagueId: "7" }, route);
      expect(screen.getByTestId("player-pool-loading")).toBeInTheDocument();
      unmountPending();
    }
  });

  test("a copy paints and onLoaded says so when ready is false, with no read sent", async () => {
    const params = await firstPageParams();
    saveDeviceCopy(copyKey(params), page([josh]).data);
    const onLoaded = jest.fn();
    renderPool({ persist: true, leagueId: "7", ready: false, onLoaded });
    expect(screen.getByText("Josh Allen")).toBeInTheDocument();
    expect(onLoaded).toHaveBeenLastCalledWith(expect.objectContaining({ players: [josh] }), { fromDevice: true });
    expect(playerReads()).toHaveLength(0);
  });

  test("an empty copy draws its empty message and count, not the skeleton, while the read is out", async () => {
    const params = await firstPageParams();
    saveDeviceCopy(copyKey(params), page([]).data);
    apiClient.get.mockReturnValue(deferred().promise);
    renderPool({ persist: true, leagueId: "7" });
    expect(screen.getByText("No players found")).toBeInTheDocument();
    expect(screen.queryByTestId("player-pool-loading")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 players");
  });

  test("with no league selected, a landed read saves no copy", async () => {
    renderPool({ persist: true, leagueId: "" });
    await screen.findByText("Patrick Mahomes");
    expect(dataCopies()).toEqual([]);
  });

  test("after a read has settled, a filter with a copy on the device is not painted", async () => {
    const waivers = await (async () => {
      const { unmount } = renderPool({ persist: true, leagueId: "7" }, "/?availability=waivers");
      await screen.findByText("Patrick Mahomes");
      const params = playerReads()[0][1].params;
      unmount();
      apiClient.get.mockClear();
      return params;
    })();
    saveDeviceCopy(copyKey(waivers), page([joe]).data);
    const held = deferred();
    apiClient.get.mockImplementation((url, { params }) => (params.availability === "waivers" ? held.promise : Promise.resolve(page([josh]))));
    const onLoaded = jest.fn();
    renderPool({ persist: true, leagueId: "7", onLoaded });
    expect(await screen.findByText("Josh Allen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "On waivers" }));
    await waitFor(() => expect(playerReads().at(-1)[1].params.availability).toBe("waivers"));
    expect(screen.queryByText("Joe Burrow")).not.toBeInTheDocument();
    expect(onLoaded).not.toHaveBeenCalledWith(expect.anything(), { fromDevice: true });
  });

  test("persist asks the league row for its copy; without it the league is read as before", async () => {
    renderPool({ persist: true, leagueId: "7" });
    expect(useLeague).toHaveBeenLastCalledWith("7", { persist: true });
    useLeague.mockClear();
    renderPool({ leagueId: "7" });
    expect(useLeague).toHaveBeenLastCalledWith("7");
  });

  test("refresh sends a second request while the first is out, and the rows are the second answer", async () => {
    const ref = createRef();
    const first = deferred();
    const second = deferred();
    apiClient.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderPool({ ref, persist: true, leagueId: "7" });
    await waitFor(() => expect(playerReads()).toHaveLength(1));
    act(() => {
      ref.current.refresh();
    });
    expect(playerReads()).toHaveLength(2);
    await act(async () => second.resolve(page([joe])));
    expect(screen.getByText("Joe Burrow")).toBeInTheDocument();
    await act(async () => first.resolve(page([josh])));
    expect(screen.queryByText("Josh Allen")).not.toBeInTheDocument();
    expect(screen.getByText("Joe Burrow")).toBeInTheDocument();
  });
});
