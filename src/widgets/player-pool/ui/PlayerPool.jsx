import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import { useMediaQuery, useTheme } from "@mui/material";
import apiClient from "../../../api/apiClient";
import { readHttpFailure } from "../../../lib/httpFailure";
import { useLeague } from "../../../hooks/useLeague";
import { wireSortName } from "../../../components/DraftBoard/sortFields";
import { parseRosterSlots, chipsForRosterSlots } from "../../../shared/lib";
import {
  SORT_OPTIONS,
  FIGURE_SORT_OPTIONS,
  LEAGUE_SCOPED_SORT_KEYS,
  DEFAULT_SORT_KEY,
  sortKeyFromParam,
} from "../model/sortKeys";
import PlayerPoolPlayselect from "./PlayerPoolPlayselect";

// Order matches the segmented control's own left-to-right order (#1310,
// Players.dc.html): All, Free agents, On waivers, Rostered, Your team.
const AVAILABILITY_FILTERS = [
  { value: "all", label: "All" },
  { value: "free_agent", label: "Free agents" },
  { value: "waivers", label: "On waivers" },
  { value: "rostered", label: "Rostered" },
  { value: "my_team", label: "Your team" },
];

/**
 * The player list: search, position chips, Watching toggle, sort, pager and
 * `player-row` in its row and card variants, over the one `/api/players` read
 * (`view=cards`) and the URL params those controls read and write (`page`,
 * `pos`, `q`, `sort`, `dir`, `availability`, `watching`).
 *
 * The caller owns everything that varies per surface. ADR 0020: widgets do not
 * import each other, so the page passes `player-row` in: `renderRow(player,
 * variant)` returns a row ("row" or "card") built with the page's own action,
 * Watch action and open handler, and `renderTableHead({ bestBall, currentWeek, sort, dir, onHeaderSort, isSortable })`
 * returns the desktop header (its header buttons call `onHeaderSort(key)`), `columnCount` is its width. The caller also passes the filter-row
 * controls that are not the list's own (`leadingControl`, `afterAvailabilityControl`).
 * `onLoaded({ players, context, total })` reports every successful read so the caller
 * can build the Decision card context over the same page of players; `onError`
 * receives the refusal message, or null when a read starts. A read that a newer
 * one has superseded sets and reports nothing (#3054). `ref.refresh()` re-reads
 * the list after a caller's action. Until a read settles the list draws skeleton rows
 * (`player-pool-loading`); the empty message, pager and count wait for a settled read, and `aria-busy`
 * marks a read in flight (#3056). A pager press focuses the list top and scrolls it to the viewport top; Reset filters
 * focuses it without scrolling, since its control leaves the page; no other control moves focus (#3057, #3094).
 *
 * `byeWeekFilter`: renders a Bye week control (`?bye=`, one week) that sends
 * `byeWeeks`, the read's include-only filter; off by default, so the Players
 * page is unchanged. `stickyHead` makes the desktop table head stick to the
 * viewport top from `lg` (default off), and from `lg` clips the list's scroll region, which then has no tab
 * stop (#3058). `cardsBelow` is the breakpoint under which rows render as
 * cards (default `md`, the Filters drawer's own breakpoint; the Waivers page
 * passes `sm`). `emptyCopy` replaces the default empty message until a filter or search is applied, and a zero total draws no pager (#3094).
 *
 * `hideOwnership` / `bestBall`: the footer's definitions line follows the table head's columns (#3095).
 * `showWatch`: the table head takes its Watch column and the table its wider minimum (#3099); the caller's row draws the checkbox.
 *
 * `availabilityLock`: when set, every read sends that Availability and no
 * Availability control renders; the `availability` URL param is ignored.
 *
 * ADR 0067 wave 3: the reads, params and callbacks are drawn on `ps-*` tokens by `PlayerPoolPlayselect`.
 */
const PlayerPool = forwardRef(function PlayerPool(
  {
    leagueId = "",
    bestBall = false,
    hideOwnership = false,
    showWatch = false,
    ready = true,
    availabilityLock,
    renderRow,
    renderTableHead,
    columnCount,
    onLoaded,
    onError,
    leadingControl,
    afterAvailabilityControl,
    byeWeekFilter = false,
    stickyHead = false,
    cardsBelow = "md",
    emptyCopy: emptyCopyOverride,
  },
  ref,
) {
  const [players, setPlayers] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalPlayers, setTotalPlayers] = useState(0);
  // What the reads have told the list (#3056): `settled` once any read has settled since mount, `lastOk`
  // for the latest settled read, `busy` while a read is in flight.
  const [readState, setReadState] = useState({ settled: false, lastOk: false, busy: false });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const cardLayout = useMediaQuery(theme.breakpoints.down(cardsBelow));
  const fromLg = useMediaQuery(theme.breakpoints.up("lg"));
  const [searchParams, setSearchParams] = useSearchParams();
  const pageNumber = Math.max(1, Number(searchParams.get("page")) || 1);
  const selectedLeague = leagueId ? String(leagueId) : "";
  const positionFilter = searchParams.get("pos") || "All";
  const availabilityFilter = availabilityLock || searchParams.get("availability") || "all";
  // #1312 Ruling: the Watching toggle filters client-side on the page already
  // fetched - never sent to the server, never a fifth Availability segment.
  const watchingOnly = searchParams.get("watching") === "true";
  const search = searchParams.get("q") || "";
  // The term the shown total was read with (#3081): the count must not name a term whose read is still pending.
  const [settledSearch, setSettledSearch] = useState(search);
  const byeParam = Number(searchParams.get("bye"));
  const byeWeek = byeWeekFilter && Number.isInteger(byeParam) && byeParam >= 1 && byeParam <= 18 ? byeParam : null;
  const dir = searchParams.get("dir") || "asc";

  // Callbacks held in refs so a caller passing fresh closures each render
  // never changes fetchPlayers' identity (and so never refetches).
  const onLoadedRef = useRef(onLoaded);
  const onErrorRef = useRef(onError);
  onLoadedRef.current = onLoaded;
  onErrorRef.current = onError;
  // The number of the latest read started. A read that settles after a newer one
  // started sets and reports nothing (#3054).
  const latestRead = useRef(0);
  // The list's top: a pager press focuses it after writing `page` (#3057). Only the pager does.
  const topRef = useRef(null);
  // The q values this list wrote and has not yet seen echo back (#3136). An echo must not overwrite
  // the field, which may hold keys typed after the write.
  const ownQWrites = useRef([]);

  // The selected league's own roster template, through the shared league hook
  // (#1419). No league selected reads as an absent template too.
  const { league: templateLeague, loading: templateLeagueLoading } = useLeague(
    selectedLeague || undefined,
  );
  // The template has never loaded only while BOTH are true - `loading` alone
  // also flags a stale-while-revalidate reload of an already-loaded row.
  const templateNeverLoaded = templateLeagueLoading && !templateLeague;
  // Keyed on the roster_slots FIELD, not the wrapper object: useLeague hands
  // back a new object on every reload, which would rebuild chips and refetch.
  const rosterSlots = useMemo(
    () => parseRosterSlots(templateLeague?.roster_slots),
    [templateLeague?.roster_slots],
  );
  const chips = useMemo(() => chipsForRosterSlots(rosterSlots), [rosterSlots]);
  const selectedChip = useMemo(
    () => chips.find((chip) => chip.key === positionFilter) || chips[0],
    [chips, positionFilter],
  );
  // The chip's request shape reduced to PRIMITIVES so fetchPlayers' identity
  // tracks only a real change in what would be sent.
  const positionParam = selectedChip.key !== "All" && !selectedChip.positions
    ? selectedChip.key
    : undefined;
  const positionsParam = selectedChip.positions ? selectedChip.positions.join(",") : undefined;
  // Upgrade is the default sort whenever a league is selected and it is not
  // best ball (the server gates `view=cards`/`sort=upgrade` on the same
  // condition) - an explicit `?sort=` still wins.
  const contextualDefaultSort = selectedLeague && !bestBall ? "upgrade" : DEFAULT_SORT_KEY;
  // A league-scoped sort with no league selected would 400 the read, so it falls back to the default.
  const sortParam = sortKeyFromParam(searchParams.get("sort"));
  const sortAllowed = sortParam && (selectedLeague || !LEAGUE_SCOPED_SORT_KEYS.has(sortParam));
  const sort = sortAllowed ? sortParam : contextualDefaultSort;
  // Upgrade joins the Sort options only when it is a real, selectable sort; the figure sorts need a league.
  const sortOptions = [
    ...SORT_OPTIONS,
    ...(selectedLeague ? FIGURE_SORT_OPTIONS : []),
    ...(selectedLeague && !bestBall ? [{ key: "upgrade", label: "Upgrade" }] : []),
  ];
  const [searchInput, setSearchInput] = useState(search);

  const updateParams = useCallback(
    (updates) => {
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(updates).forEach(([key, value]) => {
          if (value === "" || value == null || value === false || value === "all") next.delete(key);
          else next.set(key, String(value));
        });
        return next;
      });
    },
    [setSearchParams],
  );

  // A chip that no longer exists in the selected league's template resets the
  // filter to "All". Waits for the template to finish loading first.
  useEffect(() => {
    if (templateLeagueLoading) return;
    if (positionFilter === "All") return;
    if (chips.some((chip) => chip.key === positionFilter)) return;
    updateParams({ pos: "" });
  }, [chips, positionFilter, templateLeagueLoading, updateParams]);

  // A header press writes the params the Sort select writes. A column that is not the sort sorts by it,
  // descending for the figures and ascending for Player; the sorted column's own press flips the direction.
  const flipDir = () => updateParams({ dir: dir === "asc" ? "desc" : "", page: 1 });
  // Outside a league the figure sorts are not offered (as the Sort select drops them), so their headers are plain text.
  const isSortable = (key) => !!selectedLeague || !LEAGUE_SCOPED_SORT_KEYS.has(key);
  const onHeaderSort = (key) => {
    if (key === sort) {
      // Upgrade is always descending on the server (#1309 ruling: dir is ignored), so pressing it again changes nothing.
      if (key !== "upgrade") flipDir();
    } else {
      updateParams({ sort: key === contextualDefaultSort ? "" : key, dir: key === "name" ? "" : "desc", page: 1 });
    }
  };

  const fetchPlayers = useCallback(async () => {
    if (!ready) return;
    // Holds the request while the SELECTED league's roster template has never
    // loaded, so a request under the fallback template can never race the
    // correctly-filtered one.
    if (selectedLeague && templateNeverLoaded) return;
    const read = ++latestRead.current;
    setReadState((state) => ({ ...state, busy: true }));
    try {
      onErrorRef.current?.(null);
      const params = {
        page: pageNumber,
        sort: LEAGUE_SCOPED_SORT_KEYS.has(sort) ? sort : wireSortName(sort),
      };
      // "All" sends no position filter; a flex-type chip sends the union of its
      // slot's eligible positions to `positions`; any other chip sends `position`.
      if (positionsParam) params.positions = positionsParam;
      else if (positionParam) params.position = positionParam;
      // view=cards (#1309/#1310) requires leagueId.
      if (selectedLeague) {
        params.leagueId = Number(selectedLeague);
        params.view = "cards";
      }
      if (availabilityFilter !== "all") params.availability = availabilityFilter;
      // Always sent: the read names its direction, asc included, so a header press is visible on the wire.
      params.dir = dir === "desc" ? "desc" : "asc";
      if (search) params.search = search;
      if (byeWeek) params.byeWeeks = String(byeWeek);
      const response = await apiClient.get("/api/players", { params });
      if (read !== latestRead.current) return;
      const nextPlayers = response.data.players || [];
      setPlayers(nextPlayers);
      setTotalPages(response.data.totalPages || 1);
      setTotalPlayers(response.data.total ?? 0);
      setSettledSearch(search);
      setReadState({ settled: true, lastOk: true, busy: false });
      onLoadedRef.current?.({
        players: nextPlayers,
        context: response.data.context || null,
        total: response.data.total ?? 0,
      });
    } catch (err) {
      if (read !== latestRead.current) return;
      setReadState({ settled: true, lastOk: false, busy: false });
      onErrorRef.current?.(readHttpFailure(err).message || err.message);
    }
  }, [
    availabilityFilter,
    byeWeek,
    dir,
    pageNumber,
    positionParam,
    positionsParam,
    ready,
    search,
    selectedLeague,
    sort,
    templateNeverLoaded,
  ]);
  useEffect(() => {
    fetchPlayers();
  }, [fetchPlayers]);
  // focusTop: a caller whose row a Watching filter just dropped sends focus to the list top (#3099).
  useImperativeHandle(ref, () => ({ refresh: fetchPlayers, focusTop: () => topRef.current?.focus({ preventScroll: true }) }), [fetchPlayers]);
  useEffect(() => {
    const handle = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed !== search) {
        ownQWrites.current.push(trimmed);
        updateParams({ q: trimmed, page: 1 });
      }
    }, 300);
    return () => clearTimeout(handle);
  }, [search, searchInput, updateParams]);
  useEffect(() => {
    const own = ownQWrites.current;
    const echo = own.indexOf(search);
    // Our own write coming back: the field already holds it, or keys typed since. Older writes it
    // superseded never echo, so they go too.
    if (echo !== -1) {
      own.splice(0, echo + 1);
      return;
    }
    // Anything else changed q from outside the field (Back, Forward, a link).
    own.length = 0;
    setSearchInput(search);
  }, [search]);

  const currentWeek = players.find((player) => player.projWeek)?.projWeek?.week;
  const visiblePlayers = watchingOnly ? players.filter((player) => player.watching) : players;
  // Loading: no read has settled, or a read is in flight with no rows on screen. The skeleton holds the
  // list then; the empty message and the pager and count wait for a settled read (#3056).
  const { settled, lastOk, busy } = readState;
  const loading = !settled || busy;
  const placeholder = !settled || (busy && visiblePlayers.length === 0);
  const showEmpty = !placeholder && lastOk && visiblePlayers.length === 0;
  // Rows only ever come from a successful read, so rows on screen mean one has landed.
  // The count's text names a settled read (#3094); the pager needs a total to page through, so a zero total draws none.
  const counted = !placeholder && (lastOk || visiblePlayers.length > 0);
  const showPager = counted && totalPlayers > 0;
  // What the phone Filters button counts and names, in the controls' order (#3094). Sort and search are not filters.
  const appliedFilters = [
    selectedChip.key !== "All" ? selectedChip.key : null,
    !availabilityLock && availabilityFilter !== "all"
      ? AVAILABILITY_FILTERS.find((filter) => filter.value === availabilityFilter)?.label || availabilityFilter
      : null,
    byeWeek ? `Wk ${byeWeek}` : null,
    watchingOnly ? "Watching" : null,
  ].filter(Boolean);
  // Reset unmounts the control that was pressed, so focus moves to the list top, without scrolling (#3094).
  const resetFilters = () => {
    updateParams({ pos: "", availability: "", bye: "", watching: "", page: "" });
    topRef.current?.focus({ preventScroll: true });
  };
  const inFilters = appliedFilters.length ? ` in ${appliedFilters.join(", ")}` : "";
  const emptyCopy = watchingOnly
    ? "No watched players on this page"
    : search
    ? `No players matching “${search}”${inFilters}`
    : emptyCopyOverride && !appliedFilters.length
    ? emptyCopyOverride
    : `No players found${inFilters}`;

  return (
    <PlayerPoolPlayselect
      isMobile={isMobile}
      appliedFilters={appliedFilters}
      onResetFilters={resetFilters}
      cardLayout={cardLayout}
      filtersOpen={filtersOpen}
      setFiltersOpen={setFiltersOpen}
      searchInput={searchInput}
      setSearchInput={setSearchInput}
      chips={chips}
      positionKey={selectedChip.key}
      onPosition={(value) => updateParams({ pos: value === "All" ? "" : value, page: 1 })}
      byeWeekFilter={byeWeekFilter}
      byeWeek={byeWeek}
      onBye={(value) => updateParams({ bye: value, page: 1 })}
      sort={sort}
      sortOptions={sortOptions}
      onSort={(value) => updateParams({ sort: value === contextualDefaultSort ? "" : value, page: 1 })}
      dir={dir}
      onDir={flipDir}
      onHeaderSort={onHeaderSort}
      isSortable={isSortable}
      watchingOnly={watchingOnly}
      onWatching={(checked) => updateParams({ watching: checked || "" })}
      availabilityLock={availabilityLock}
      availabilityFilter={availabilityFilter}
      availabilityOptions={AVAILABILITY_FILTERS}
      onAvailability={(value) => updateParams({ availability: value, page: 1 })}
      leadingControl={leadingControl}
      afterAvailabilityControl={afterAvailabilityControl}
      visiblePlayers={visiblePlayers}
      renderRow={renderRow}
      renderTableHead={renderTableHead}
      stickyHead={stickyHead}
      regionClipped={stickyHead && fromLg}
      columnCount={columnCount}
      bestBall={bestBall}
      hideOwnership={hideOwnership}
      showWatch={showWatch}
      currentWeek={currentWeek}
      emptyCopy={emptyCopy}
      loading={loading}
      placeholder={placeholder}
      showEmpty={showEmpty}
      showPager={showPager}
      showCount={counted}
      totalPages={totalPages}
      pageNumber={pageNumber}
      onPage={(value) => {
        updateParams({ page: value });
        // Pressing the page already shown changes no page, so it moves no focus (#3057).
        if (value === pageNumber) return;
        // focus() alone brings a tall list's bottom into view, so the list is scrolled to its top too (#3057).
        topRef.current?.focus({ preventScroll: true });
        topRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }}
      topRef={topRef}
      totalPlayers={totalPlayers}
      search={settledSearch}
    />
  );
});

export default PlayerPool;
