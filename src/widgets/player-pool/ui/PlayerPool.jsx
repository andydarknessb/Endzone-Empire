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
import { Box, Drawer, Pagination, useMediaQuery, useTheme } from "@mui/material";
import apiClient from "../../../api/apiClient";
import { readHttpFailure } from "../../../lib/httpFailure";
import { deviceCopyOf, invalidate, load as loadResource } from "../../../lib/resourceCache";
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
import { SegmentedControl } from "../../../shared/ui";
import {
  BODY_FONT, Frame, FrameHead, PixelHeading, PsButton, PsCheck, SR_ONLY_SX, Skel,
} from "../../../shared/ui/playselect";
import {
  PsField, PsIconButton, PsPageItem, PsSelect,
} from "./psControls";

// Order matches the segmented control's own left-to-right order (#1310,
// Players.dc.html): All, Free agents, On waivers, Rostered, Your team.
const AVAILABILITY_FILTERS = [
  { value: "all", label: "All" },
  { value: "free_agent", label: "Free agents" },
  { value: "waivers", label: "On waivers" },
  { value: "rostered", label: "Rostered" },
  { value: "my_team", label: "Your team" },
];

const SORT_ICON = "M3 2h2v9h2v2H5v1H3zM9 2h2v2h2v2H9zM9 7h4v2H9zM9 12h4v2H9z";
const BYE_OPTIONS = [{ value: "", label: "Any" }, ...Array.from({ length: 18 }, (_, i) => ({ value: String(i + 1), label: `Wk ${i + 1}` }))];

// A read's body as the list holds it, and as onLoaded reports it.
const listOf = (body) => ({ players: body.players || [], totalPages: body.totalPages || 1, totalPlayers: body.total ?? 0 });
const reportOf = (body) => ({ players: body.players || [], context: body.context || null, total: body.total ?? 0, poolTotal: body.poolTotal });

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
 * `onLoaded({ players, context, total, poolTotal })` reports every successful read so the caller
 * can build the Decision card context over the same page of players; `onError`
 * receives the refusal message, or null when a read starts. A read that a newer
 * one has superseded sets and reports nothing (#3054). `ref.refresh()` re-reads
 * the list after a caller's action. Until a read settles the list draws skeleton rows (unless `persist` paints a device copy, below)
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
 * `showWatch`: the table head takes its Watch column (#3099); the caller's row draws the checkbox. `tableMinWidth` (px): the table's
 * minimum width, the caller's columns' sum (#3152).
 *
 * `availabilityLock`: when set, every read sends that Availability and no
 * Availability control renders; the `availability` URL param is ignored.
 *
 * `persist` (ADR 0074, off by default): a league's first page (page 1, no search) keeps a device copy of its read, and a
 * refresh paints that copy until the read settles. Then `onLoaded(payload, { fromDevice })` says which payload it is; without
 * `persist` the call is `onLoaded(payload)`, as before. Page 2 and searches keep no copy.
 *
 * ADR 0067 wave 3: the reads, params and callbacks are drawn on `ps-*` tokens by this list.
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
    tableMinWidth,
    onLoaded,
    onError,
    leadingControl,
    afterAvailabilityControl,
    byeWeekFilter = false,
    stickyHead = false,
    cardsBelow = "md",
    emptyCopy: emptyCopyOverride,
    persist = false,
  },
  ref,
) {
  const [list, setList] = useState({ players: [], totalPages: 1, totalPlayers: 0 });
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
  // Set once any read has settled: the device copy stands in only before that (ADR 0074).
  const settledOnce = useRef(false);
  // The list's top: a pager press focuses it after writing `page` (#3057). Only the pager does.
  const topRef = useRef(null);
  // The q values this list wrote and has not yet seen echo back (#3136). An echo must not overwrite
  // the field, which may hold keys typed after the write.
  const ownQWrites = useRef([]);

  // The selected league's own roster template, through the shared league hook
  // (#1419). No league selected reads as an absent template too.
  // A persist caller also reads the league's device copy, so the request is not held behind the row on a refresh (ADR 0074).
  const templateOptions = persist ? [{ persist: true }] : [];
  const { league: templateLeague, loading: templateLeagueLoading } = useLeague(
    selectedLeague || undefined,
    ...templateOptions,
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

  // `options` goes to setSearchParams: an effect that corrects the URL passes { replace: true } (#3720).
  const updateParams = useCallback(
    (updates, options) => {
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(updates).forEach(([key, value]) => {
          if (value === "" || value == null || value === false || value === "all") next.delete(key);
          else next.set(key, String(value));
        });
        return next;
      }, options);
    },
    [setSearchParams],
  );

  // A chip that no longer exists in the selected league's template resets the
  // filter to "All". Waits for the template to finish loading first.
  useEffect(() => {
    if (templateLeagueLoading) return;
    if (positionFilter === "All") return;
    if (chips.some((chip) => chip.key === positionFilter)) return;
    updateParams({ pos: "" }, { replace: true });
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

  // The request's params. Built once per distinct request, so the device copy's key and the wire agree (ADR 0074).
  const requestParams = useMemo(() => {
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
    return params;
  }, [availabilityFilter, byeWeek, dir, pageNumber, positionParam, positionsParam, search, selectedLeague, sort]);
  // Only the first page of a league's list keeps a copy: page 2 and searches keep none, so a visit cannot fill the device (ADR 0074).
  const copyParts = useMemo(
    () => (persist && selectedLeague && pageNumber === 1 && !search ? ["players", selectedLeague, JSON.stringify(requestParams)] : null),
    [persist, selectedLeague, pageNumber, search, requestParams],
  );
  // What the list paints before its first read settles (ADR 0074). Read only for a persist caller.
  const deviceCopy = useMemo(() => (copyParts ? deviceCopyOf(copyParts) : undefined), [copyParts]);

  const fetchPlayers = useCallback(async (fresh = false) => {
    // A persist caller hears the device copy before any gate below: the copy paints whether or not a request goes out (ADR 0074).
    const report = (payload, fromDevice) => (persist ? onLoadedRef.current?.(payload, { fromDevice }) : onLoadedRef.current?.(payload));
    if (deviceCopy && !settledOnce.current) report(reportOf(deviceCopy.data), true);
    if (!ready) return;
    // Holds the request while the SELECTED league's roster template has never
    // loaded, so a request under the fallback template can never race the
    // correctly-filtered one.
    if (selectedLeague && templateNeverLoaded) return;
    const read = ++latestRead.current;
    setReadState((state) => ({ ...state, busy: true }));
    try {
      onErrorRef.current?.(null);
      const request = () => apiClient.get("/api/players", { params: requestParams }).then((response) => response.data);
      // A refresh starts a new request even when one for this key is out: the store would otherwise share that one.
      if (copyParts && fresh) invalidate(copyParts, { reload: false });
      const body = copyParts ? await loadResource(copyParts, request, { persist: true }) : await request();
      if (read !== latestRead.current) return;
      settledOnce.current = true;
      setList(listOf(body));
      setSettledSearch(search);
      setReadState({ settled: true, lastOk: true, busy: false });
      report(reportOf(body), false);
    } catch (err) {
      if (read !== latestRead.current) return;
      settledOnce.current = true;
      setReadState({ settled: true, lastOk: false, busy: false });
      onErrorRef.current?.(readHttpFailure(err).message || err.message);
    }
  }, [copyParts, deviceCopy, persist, ready, requestParams, search, selectedLeague, templateNeverLoaded]);
  useEffect(() => {
    fetchPlayers();
  }, [fetchPlayers]);
  // top: the list top, the focus hand-off's fallback when a Watching filter dropped the row (#3099).
  useImperativeHandle(ref, () => ({ refresh: () => fetchPlayers(true), top: () => topRef.current }), [fetchPlayers]);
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

  const { settled, lastOk, busy } = readState;
  // Before any read settles, the device copy is the list on screen (ADR 0074); a failed read takes it off.
  const painting = !!deviceCopy && !settled;
  const shown = painting ? listOf(deviceCopy.data) : list;
  const { players, totalPages, totalPlayers } = shown;
  const currentWeek = players.find((player) => player.projWeek)?.projWeek?.week;
  const visiblePlayers = watchingOnly ? players.filter((player) => player.watching) : players;
  // Loading: no read has settled, or a read is in flight with no rows on screen. The skeleton holds the
  // list then; the empty message and the pager and count wait for a settled read (#3056).
  const loading = !settled || busy;
  // A copy on screen counts as an answer: an empty copy draws its empty message and count, never the skeleton (ADR 0074).
  const placeholder = !painting && (!settled || (busy && visiblePlayers.length === 0));
  const answered = lastOk || painting;
  const showEmpty = !placeholder && answered && visiblePlayers.length === 0;
  // Rows only ever come from a successful read, so rows on screen mean one has landed.
  // The count's text names a settled read (#3094); the pager needs a total to page through, so a zero total draws none.
  const counted = !placeholder && (answered || visiblePlayers.length > 0);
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

  // The Play-select view, drawn from this list's own state (ADR 0067 wave 3).
  const onPosition = (value) => updateParams({ pos: value === "All" ? "" : value, page: 1 });
  const onBye = (value) => updateParams({ bye: value, page: 1 });
  const onSort = (value) => updateParams({ sort: value === contextualDefaultSort ? "" : value, page: 1 });
  const onWatching = (checked) => updateParams({ watching: checked || "" });
  const onAvailability = (value) => updateParams({ availability: value, page: 1 });
  const onPage = (value) => {
    updateParams({ page: value });
    // Pressing the page already shown changes no page, so it moves no focus (#3057).
    if (value === pageNumber) return;
    // focus() alone brings a tall list's bottom into view, so the list is scrolled to its top too (#3057).
    topRef.current?.focus({ preventScroll: true });
    topRef.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
  };
  const searchField = (
    <PsField
      label="Search this list"
      placeholder="Search by name"
      value={searchInput}
      onChange={(event) => setSearchInput(event.target.value)}
      onClear={() => setSearchInput("")}
      clearLabel="Clear search"
      width={isMobile ? undefined : 250}
    />
  );

  const controls = (layout) => {
    const row = layout === "row";
    const w = (n) => (row ? n : undefined);
    return (
      <>
        {leadingControl?.(layout)}
        <PsSelect
          label="Position"
          value={selectedChip.key}
          onChange={(event) => onPosition(event.target.value)}
          options={chips.map((chip) => ({ value: chip.key, label: chip.key }))}
          width={w(120)}
        />
        {!availabilityLock && (
          <SegmentedControl
            aria-label="Availability"
            options={AVAILABILITY_FILTERS}
            value={availabilityFilter}
            onChange={onAvailability}
            scrollable={!row}
          />
        )}
        {afterAvailabilityControl?.(layout)}
        {byeWeekFilter && (
          <PsSelect label="Bye week" value={byeWeek ? String(byeWeek) : ""} onChange={(event) => onBye(event.target.value)} options={BYE_OPTIONS} width={w(120)} />
        )}
        <Box sx={{ display: "flex", alignItems: "flex-end", gap: "8px", flex: row ? "none" : 1 }}>
          <PsSelect label="Sort" value={sort} onChange={(event) => onSort(event.target.value)} options={sortOptions.map((o) => ({ value: o.key, label: o.label }))} width={w(170)} />
          {/* Upgrade is always descending on the server (#1309), so there is no direction to flip (#3150). */}
          {sort !== "upgrade" && (
            <PsIconButton label={`Sort ${dir === "asc" ? "ascending" : "descending"}`} onClick={flipDir}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
                <path d={SORT_ICON} fill="currentColor" fillRule="evenodd" />
              </svg>
            </PsIconButton>
          )}
        </Box>
        <PsCheck label="Watching" checked={watchingOnly} onChange={(event) => onWatching(event.target.checked)} />
      </>
    );
  };

  const filterRow = (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px 16px", padding: "16px 20px", borderBottom: "2px solid var(--ps-rule)" }}>
      {searchField}
      {controls("row")}
    </Box>
  );

  // Reset sits under the copy at every width while a filter is applied (#3094).
  const empty = (
    <Box sx={{ padding: "20px", display: "flex", flexDirection: "column", alignItems: cardLayout ? "center" : "flex-start", gap: "12px" }}>
      <Box component="p" sx={{ m: 0, fontSize: "16px", fontWeight: 600, textAlign: cardLayout ? "center" : undefined }}>
        {emptyCopy}
      </Box>
      {appliedFilters.length > 0 && <PsButton variant="ghost" onClick={resetFilters}>Reset filters</PsButton>}
    </Box>
  );

  // The skeleton rows a loading list holds (#3056): Skel blocks, hidden from assistive tech.
  const skeleton = (
    <Box data-testid="player-pool-loading" sx={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px 20px" }}>
      {[100, 88, 94, 80, 90, 84].map((pct) => <Skel key={pct} width={`${pct}%`} height={20} />)}
    </Box>
  );

  // The phone pager fits one row: no sibling pages beside the current one (#3058), and a 4px gap so 63 pages fit 360 px (#3088).
  const pager = (
    <Pagination
      count={totalPages}
      page={pageNumber}
      siblingCount={cardLayout ? 0 : 1}
      onChange={(event, value) => onPage(value)}
      renderItem={(item) => <PsPageItem item={item} />}
      sx={{ "& ul": { gap: cardLayout ? "4px" : "6px" } }}
    />
  );
  // The count's status is mounted from the first render and reads its text once a read has settled (#3067).
  // Past one page it names the page, so a page change is announced; the count alone is the same on every page (#3072).
  // A zero total draws no pager, so the count is visually hidden and its text stays for assistive tech (#3094).
  // The phone footer has no side padding: the page gutter alone leaves the 63-page pager room at 360 px; 16px more wraps it (#3088).
  // The definitions line is always drawn under the count (#3095): it omits Upgrade in best ball and Ownership where hidden.
  const definitions = [
    "Proj and ROS (rest of season) are Endzone Forecast points.",
    bestBall ? null : "Upgrade is what a player would add to your best lineup in their first playable week.",
    hideOwnership ? null : "Ownership is the share of public ESPN leagues that roster them.",
  ].filter(Boolean).join(" ");
  const footer = (
    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", padding: cardLayout ? "16px 0" : "16px" }}>
      {showPager && pager}
      <Box component="span" role="status" sx={showPager ? { fontSize: "13px", color: "var(--ps-dim)" } : SR_ONLY_SX}>
        {counted ? `${totalPages > 1 ? `Page ${pageNumber} of ${totalPages}, ` : ""}${totalPlayers} player${totalPlayers === 1 ? "" : "s"}${settledSearch ? ` matching “${settledSearch}”` : ""}` : ""}
      </Box>
      <Box component="p" sx={{ m: 0, fontSize: "13px", color: "var(--ps-dim)", textAlign: "center" }}>{definitions}</Box>
    </Box>
  );

  // The applied filters are counted on the button and named under it, with Reset beside them (#3094).
  const phoneBar = (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "10px", alignItems: "flex-start", mb: "16px" }}>
      {searchField}
      <PsButton variant="ghost" onClick={() => setFiltersOpen(true)}>
        {appliedFilters.length ? `Filters (${appliedFilters.length})` : "Filters"}
      </PsButton>
      {appliedFilters.length > 0 && (
        <Box data-testid="player-pool-filter-summary" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px" }}>
          <Box component="span" sx={{ fontSize: "14px", color: "var(--ps-dim)" }}>{appliedFilters.join(", ")}</Box>
          <PsButton variant="ghost" onClick={resetFilters}>Reset filters</PsButton>
        </Box>
      )}
    </Box>
  );

  const drawer = (
    <Drawer
      anchor="bottom"
      open={filtersOpen}
      onClose={() => setFiltersOpen(false)}
      className="ps-root"
      PaperProps={{
        role: "dialog",
        "aria-modal": true,
        "aria-labelledby": "player-filters-heading",
        sx: {
          border: "6px double var(--ps-frame)", borderRadius: 0, fontFamily: BODY_FONT, backgroundColor: "var(--ps-panel)", color: "var(--ps-ink)", backgroundImage: "none",
        },
      }}
    >
      <Box sx={{ padding: "12px 14px", borderBottom: "2px solid var(--ps-rule)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <PixelHeading id="player-filters-heading" size={16}>Player filters</PixelHeading>
      </Box>
      {/* Done sits at the foot, full width under the controls, so it is the drawer's last control (#3094). */}
      <Box sx={{ padding: "16px", display: "flex", flexDirection: "column", gap: "14px" }}>
        {controls("column")}
        <PsButton variant="ghost" onClick={() => setFiltersOpen(false)}>Done</PsButton>
      </Box>
    </Drawer>
  );

  // Rows left on screen by an earlier read dim while a later one is in flight, so a header's new arrow is not read
  // against rows in the old order. The 200ms delay keeps a fast read from flashing; the skeleton never dims.
  // It goes on the rows, never on the element a pager press focuses: that element's focus ring would dim with it.
  const staleSx = loading && !placeholder ? { opacity: 0.6, transition: "opacity 0s linear 200ms" } : null;

  // The list's top (#3057): a pager press focuses the list element itself, since an extra element would take a
  // flex gap (24px in PlayerManagement). scrollMarginTop keeps the rounded scroll from landing just above the edge.
  if (cardLayout) {
    return (
      <>
        {phoneBar}
        {drawer}
        <Box ref={topRef} role="region" aria-label="Players" data-testid="player-pool-top" tabIndex={-1} aria-busy={loading} sx={{ display: "flex", flexDirection: "column", gap: "10px", scrollMarginTop: "8px", ...(staleSx && { "& > *": staleSx }) }}>
          {placeholder && skeleton}
          {showEmpty && empty}
          {visiblePlayers.map((player) => (
            <React.Fragment key={player.id}>{renderRow(player, "card")}</React.Fragment>
          ))}
        </Box>
        {footer}
      </>
    );
  }

  return (
    <>
      {isMobile && phoneBar}
      {drawer}
      <Frame labelledBy="player-pool-heading" head={<FrameHead><PixelHeading id="player-pool-heading">Players</PixelHeading></FrameHead>}>
        {!isMobile && filterRow}
        <Box
          role="region"
          aria-label="Players, scrollable"
          // A tab stop only where it scrolls: not where stickyHead clips it from lg (#3058).
          tabIndex={stickyHead && fromLg ? undefined : 0}
          // The table's focus ring is drawn here: the region's overflow clips the table's own outline (#3072).
          sx={{
            overflowX: stickyHead ? { xs: "auto", lg: "clip" } : "auto", position: "relative", containerType: "inline-size",
            "&:has(> table:focus-visible)": { outline: "3px solid var(--ps-focus)", outlineOffset: 0, boxShadow: "0 0 0 7px var(--ps-halo)" },
          }}
        >
          <Box
            component="table"
            ref={topRef}
            data-testid="player-pool-top"
            tabIndex={-1}
            aria-label="Players"
            aria-busy={loading}
            sx={{
              width: "100%",
              scrollMarginTop: "8px",
              // Off here, so the region's ring stands alone; && outranks .ps-root :focus-visible (#3072).
              "&&:focus-visible": { outline: "none", boxShadow: "none" },
              borderCollapse: "separate",
              borderSpacing: 0,
              minWidth: tableMinWidth ? `${tableMinWidth}px` : undefined,
              tableLayout: "fixed",
              // stickyHead: from lg the region stops scrolling (clip, above) and the head sticks to the viewport
              // top. The player-row head takes no sx, so the rule is here; zIndex 2 stacks the head's first cell (already
              // sticky left, zIndex 1) above the body's sticky Player column.
              ...(stickyHead && { "@media (min-width:1200px)": { "& thead th": { position: "sticky", top: 0, zIndex: 2 } } }),
              // On tbody, not the cells: the sticky Player column would show the scrolled cells through it.
              ...(staleSx && { "& tbody": staleSx }),
            }}
          >
            <thead>{renderTableHead({ bestBall, currentWeek, sort, dir, onHeaderSort, isSortable, showWatch })}</thead>
            <tbody>
              {placeholder && (
                <tr><Box component="td" colSpan={columnCount} sx={{ padding: 0 }}>{skeleton}</Box></tr>
              )}
              {showEmpty && (
                <tr><Box component="td" colSpan={columnCount} sx={{ padding: 0 }}>{empty}</Box></tr>
              )}
              {visiblePlayers.map((player) => (
                <React.Fragment key={player.id}>{renderRow(player, "row")}</React.Fragment>
              ))}
            </tbody>
          </Box>
        </Box>
        {footer}
      </Frame>
    </>
  );
});

export default PlayerPool;
