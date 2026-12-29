import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Box } from "@mui/material";
import apiClient from "../../api/apiClient";
import { useResource } from "../../hooks/useResource";
import PlayerDecisionCard, { myTeam, freeAgent, waivers, rostered } from "../../widgets/player-decision-card";
import { toDecisionCardEntry } from "../../entities/player";
import { useWaiverClaims, claimOrderMap } from "../../entities/waiver-claim";
import { PlayerPool, PsSelect } from "../../widgets/player-pool";
import PlayerRow, { PlayerRowTableHead, playerRowColumnCount, playerRowMinWidth } from "../../widgets/player-row";
import { AddDropSheet, useAddPlayer } from "../../features/add-player";
import { DropConfirmationDialog, useDropPlayer } from "../../features/drop-player";
import { useClaimPlayer } from "../../features/claim-player";
import { useWatchPlayer } from "../../features/watch-player";
import { proposeTradeHref } from "../../features/propose-trade";
import { deriveLeaguePhase, LEAGUE_PHASE, rosterActionForPhase } from "../../shared/lib/leaguePhase";
import { isRosterAtCapacity } from "../../shared/lib/rosterCapacity";
import { isPickemOnly } from "../../shared/lib/leagueType";
import { useFocusHandOff } from "../../shared/lib/focusHandOff";
import {
  ErrorPanel, PixelHeading, PsButton, PsLink, psRootSx,
} from "../../shared/ui/playselect";

function availabilityOf(player) {
  return player.availability?.state || "free_agent";
}

// The list itself (search, filters, sort, pager, rows) is the player-pool
// widget (#1610); this page owns the league picker, the market context, and
// the row / Decision card actions the widget renders.
function PlayerManagement() {
  // The league list keeps a device copy (ADR 0074): a refresh paints the last visit's leagues until the read lands.
  const leagueRead = useResource(
    ["leagues"],
    () => apiClient.get("/api/league").then((response) => response.data),
    { persist: true },
  );
  const leagues = useMemo(
    () => (leagueRead.data || []).filter((league) => !isPickemOnly(league)),
    [leagueRead.data],
  );
  const leaguesLoaded = leagueRead.data != null;
  const [players, setPlayers] = useState([]);
  const [context, setContext] = useState(null);
  // Whether the player list on screen is the device copy, as the pool reports it through onLoaded (ADR 0074).
  // Starts true: no row control is live before the list has reported an answer (#3705).
  const [playersFromDevice, setPlayersFromDevice] = useState(true);
  // The player list's own failed read (#3056): the one panel that offers Try again.
  const [listError, setListError] = useState(null);
  // A failed read bumps the key, so the panel remounts and its alert is announced again (#3067).
  const [listErrorKey, setListErrorKey] = useState(0);
  const [quickViewId, setQuickViewId] = useState(null);
  const poolRef = useRef(null);
  // Focus that sat in the failed-read panel moves to the panel's button, or to the heading on a good read (#3067).
  const listErrorRef = useRef(null);
  const listHeadingRef = useRef(null);
  // Formal review round 1, f3: the Decision card's free-agent action bar
  // needs the caller's own roster for its at-capacity drop pick.
  const [roster, setRoster] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedLeague = searchParams.get("league") || "";
  const showWatch = !!selectedLeague;
  const activeLeague = leagues.find(
    (league) => String(league.id) === selectedLeague,
  );
  // A control that writes waits while either list it is built from is a device copy (ADR 0074, Ruling 26), and while the
  // selected league has no row: a failed league read must not leave a row action live with nothing to write to.
  const listWaiting = leagueRead.fromDevice || playersFromDevice || (!!selectedLeague && !activeLeague);
  // The viewer's own Team's lock rides on the my-Leagues row (#3569).
  const rosterAction = rosterActionForPhase(activeLeague, { locked: activeLeague?.my_team_locked });
  // #3295: a lock answers only after the phases, so a phase's own reason keeps its controls and its note.
  const lockCopy = rosterAction.code ? rosterAction.helper : null;
  const phase = deriveLeaguePhase(activeLeague);
  const draftingNow = phase === LEAGUE_PHASE.DRAFTING;
  const bestBall = !!activeLeague?.best_ball;
  // #3096: there is no lineup to set before the draft completes, so the head's link and the add toast's action wait for it.
  const lineupPath =
    activeLeague && phase !== LEAGUE_PHASE.PRE_DRAFT && !draftingNow ? `/league/${selectedLeague}/lineup` : null;

  // `options` goes to setSearchParams: an effect that corrects the URL passes { replace: true } (#3720).
  const updateParams = useCallback(
    (updates, options) => {
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(updates).forEach(([key, value]) => {
          if (
            value === "" ||
            value == null ||
            value === false ||
            value === "all"
          )
            next.delete(key);
          else next.set(key, String(value));
        });
        return next;
      }, options);
    },
    [setSearchParams],
  );
  // The first fantasy league stands in when the URL names none, or one the viewer is not in. A league the URL names is
  // replaced or dropped only on the server's list, never on a device copy (#3705).
  useEffect(() => {
    if (leagues.length > 0) {
      if (
        !leagues.some((league) => String(league.id) === selectedLeague) &&
        (!selectedLeague || !leagueRead.fromDevice)
      )
        updateParams({ league: leagues[0].id, page: 1 }, { replace: true });
    } else if (leaguesLoaded && selectedLeague && !leagueRead.fromDevice) {
      // No fantasy league to go to: the named league is dropped, and the list reads once with none (#3705).
      updateParams({ league: "", page: 1 }, { replace: true });
    }
  }, [leagues, leaguesLoaded, leagueRead.fromDevice, selectedLeague, updateParams]);

  const fetchRoster = useCallback(async () => {
    if (!selectedLeague) {
      setRoster([]);
      return;
    }
    try {
      const response = await apiClient.get(
        `/api/team/roster?leagueId=${Number(selectedLeague)}`,
      );
      setRoster(response.data || []);
    } catch (err) {
      // Best-effort, like WaiverWire's own upgrade suggestions: a failed
      // roster read only means the at-capacity drop pick has no options,
      // never a page-level error.
      setRoster([]);
    }
  }, [selectedLeague]);
  useEffect(() => {
    fetchRoster();
  }, [fetchRoster]);

  // #1575: the manager's own pending waiver claim count, read through the
  // `waiver-claim` entity (#1671). null = unknown/hidden: best ball leagues
  // have no waivers so they never read it. A failed read or first read that
  // fails keeps the link hidden (no body for the league has been shown).
  // Re-read in `refreshAfterAction` (a new `refreshKey`) so every claim path
  // (row one-tap, Decision card) moves it, without Add/Watch blindly bumping a
  // counter. During a re-read the count keeps the last known value (#1686).
  const [claimsRefresh, setClaimsRefresh] = useState(0);
  const { claims: waiverClaims, loaded: claimsLoaded } = useWaiverClaims({
    leagueId: selectedLeague && !bestBall ? Number(selectedLeague) : null,
    refreshKey: claimsRefresh,
  });
  const pendingClaimCount =
    selectedLeague && !bestBall && claimsLoaded ? waiverClaims.pending.length : null;
  // #3091: the same pending claims mark a waivers row whose player the manager has claimed (its "Claim #n" link).
  const claimOrders = useMemo(() => claimOrderMap(waiverClaims.pending), [waiverClaims.pending]);

  // Formal review round 2, f11: an add or a drop-and-add both change the
  // caller's own roster, so the drop pick a LATER at-capacity add offers
  // must be refreshed alongside the players list.
  const refreshAfterAction = useCallback(
    () => {
      setClaimsRefresh((n) => n + 1);
      return Promise.all([poolRef.current?.refresh(), fetchRoster()]);
    },
    [fetchRoster],
  );
  // Formal review formal-1310-f3: `useAddPlayer`/`useClaimPlayer` each hold
  // ONE page-wide `pending` boolean, so applying it to every row's action
  // (the original risk-review fix for the double-submit gap) relabeled and
  // disabled every waivers/free-agent row at once - a screen-reader user on
  // player B heard a claim in progress for a player they never touched.
  // Tracked here instead, by the ONE player id whose request is in flight,
  // so only that row's button goes busy.
  const [pendingPlayerId, setPendingPlayerId] = useState(null);
  // Formal review round 1, f4: the row's own Add action now consumes the
  // SAME implementation the Decision card's free-agent bar does, rather than
  // a parallel POST that could drift from it (the lead correction's own
  // wording: "PlayerManagement then consumes the feature").
  const { addPlayer } = useAddPlayer({ leagueId: selectedLeague, onDone: refreshAfterAction, lineupPath });
  // #3326: a My team row's Drop asks for the list-heading hand-off once its drop lands or its 404 re-read lands. The ask is
  // carried into the list read it starts, and that read hands it on only if the dropped Player has left the list.
  const dropAskRef = useRef(null);
  const dropReadRef = useRef(null);
  const dropRefresh = () => {
    const ask = dropAskRef.current;
    dropAskRef.current = null;
    if (ask) dropReadRef.current = ask;
    return refreshAfterAction().finally(() => { if (dropReadRef.current === ask) dropReadRef.current = null; });
  };
  const { dropCandidate, requestDrop, closeDropConfirmation, confirmDrop } = useDropPlayer({
    leagueId: selectedLeague,
    refresh: dropRefresh,
  });
  const requestRowDrop = useCallback((player) => {
    const opener = document.activeElement;
    dropAskRef.current = { playerId: player.id, from: opener === document.body ? null : opener };
    requestDrop({ playerId: player.id, name: player.name });
  }, [requestDrop]);
  // #3099: a row's Watch checkbox runs the same watch-player feature the Decision card's Watch does. One pending id, as Add and
  // Claim track theirs: a second press takes over the disabled state and each request clears only its own id. Once the list is
  // read again focus returns to the box pressed, or to the list top when a Watching filter has just dropped the row.
  const { toggleWatch } = useWatchPlayer({ leagueId: selectedLeague, onDone: refreshAfterAction });
  const [pendingWatchId, setPendingWatchId] = useState(null);
  // Where a hand-off's focus goes: the failed-read panel's button, the heading, or the Watch box still in the list (else the list top).
  const resolveFocusTarget = (key) => {
    if (key === "list-error") return listErrorRef.current?.querySelector("button") ?? null;
    if (key === "list-heading") return listHeadingRef.current;
    // Focus on another live control means the manager moved on while the PUT ran (#3152): the hand-off moves nothing.
    const held = document.activeElement;
    if (held !== document.body && held !== key.opener) return null;
    return key.opener?.isConnected ? key.opener : poolRef.current?.top() ?? null;
  };
  // The Watch and Add hand-offs wait while their requests are in flight (the overlay hold), then act after the list is read again.
  const handOff = useFocusHandOff({ overlays: [pendingWatchId != null, dropCandidate != null, pendingPlayerId != null], resolve: resolveFocusTarget });
  // A refused add is the feature's toast alone (#3059): the page keeps no copy. The pressed Add asks for its focus back at press (#3341):
  // the overlay holds that ask until the re-read has landed and pendingPlayerId clears.
  const addToRoster = useCallback(
    async (player, opener) => {
      handOff.request({ key: { opener }, from: null, preventScroll: true });
      setPendingPlayerId(player.id);
      await addPlayer({ playerId: player.id, playerName: player.name });
      setPendingPlayerId(null);
    },
    [addPlayer, handOff],
  );
  const watchFromRow = async (player, event) => {
    handOff.request({ key: { opener: event.target }, from: null, preventScroll: true });
    setPendingWatchId(player.id);
    await toggleWatch({ playerId: player.id, watching: player.watching });
    setPendingWatchId((id) => (id === player.id ? null : id));
  };
  // #1310, ADR 0040 Lead correction item 6: the row's Claim action goes
  // through the SAME claim-player feature WaiverWire's own claim dialog
  // submits with - a one-tap claim (no drop pick, no bid) straight from the
  // list, the row-level counterpart to Add's own direct call above. A
  // manager who wants a FAAB bid still reaches the fuller Decision card
  // action bar by opening the row's own Quick view.
  //
  // At roster capacity the one-tap claim cannot succeed: the server 409s
  // with "choose a player to drop" and the row had nowhere to choose one.
  // `actionForPlayer` below routes that case to the Decision card's claim
  // bar, whose drop pick is required there, the same gate `AddPlayerAction`
  // gives a free-agent add.
  const rosterAtCapacity = isRosterAtCapacity(context);
  // #1974, spec #1973 P1/P2: a full roster's Add opens the add and drop sheet
  // for that player, and a My team row's Drop confirms through the
  // drop-player feature (its Undo toast included).
  const [addDropPlayer, setAddDropPlayer] = useState(null);
  const { submitClaim } = useClaimPlayer({ leagueId: selectedLeague, onDone: refreshAfterAction });
  const claimFromRow = useCallback(
    async (player) => {
      setPendingPlayerId(player.id);
      await submitClaim({ playerId: player.id, dropPlayerId: null, bid: 0 });
      setPendingPlayerId(null);
    },
    [submitClaim],
  );
  const actionForPlayer = useCallback(
    (player) => {
      const state = availabilityOf(player);
      // Formal review formal-1310-f3: busy state is scoped to THIS row's own
      // player id, never the page-wide pending booleans the hooks return.
      const rowPending = pendingPlayerId === player.id;
      const faabLeague = activeLeague?.waiver_type === "faab";
      const opensClaimCard = rosterAtCapacity || faabLeague;
      if (!selectedLeague)
        return {
          kind: "button",
          label: "Select league",
          disabled: true,
          helper: "Select a fantasy league to manage players.",
        };
      // #3091: a player already in the manager's pending claims reads "Claim #n", a link to the Waivers page.
      if (state === "waivers" && claimOrders.has(player.id)) {
        const order = claimOrders.get(player.id);
        return {
          kind: "link",
          to: `/league/${selectedLeague}/waivers`,
          label: `Claim #${order}`,
          ariaLabel: `Claim #${order} ${player.name}`,
          helper: "You already have a pending claim on this player.",
        };
      }
      if (state === "waivers")
        return {
          kind: "button",
          // Risk-review finding: a one-tap claim with no busy state let a
          // repeated Enter/click fire the same waiver claim twice before the
          // first request's snackbar ever appeared - disabling for the
          // request's own duration is the same guard Add already gets below
          // from `rosterAction.disabled`. At capacity the tap opens the
          // Decision card's claim bar instead (see `rosterAtCapacity`). In a
          // FAAB league (#1576) a one-tap claim would post a silent $0 bid that
          // loses to any $1 bid, so the tap opens the card, which collects the bid.
          label: rowPending ? "Claiming…" : "Claim",
          ariaLabel: rowPending ? `Claiming ${player.name}` : `Claim ${player.name}`,
          onClick: opensClaimCard ? () => setQuickViewId(player.id) : () => claimFromRow(player),
          disabled: rowPending || !!lockCopy || listWaiting,
          helper: lockCopy
            ? lockCopy
            : rosterAtCapacity
              ? "Your roster is full. Choose a player to drop in the claim card."
              : faabLeague
                ? "Place a FAAB bid for this player in the claim card."
                : "Submit a waiver claim for this player.",
        };
      if (state === "my_team")
        return {
          kind: "button",
          label: "Drop",
          ariaLabel: `Drop ${player.name}`,
          onClick: () => requestRowDrop(player),
          disabled: rosterAction.disabled || listWaiting,
          helper: rosterAction.disabled ? rosterAction.helper : undefined,
        };
      if (state === "rostered")
        return {
          kind: "link",
          to: proposeTradeHref({
            leagueId: selectedLeague,
            receivingTeamId: player.availability?.teamId,
            playerId: player.id,
          }),
          label: "Trade",
          ariaLabel: `Trade for ${player.name}`,
          helper: player.availability?.teamName
            ? `Propose a trade with ${player.availability.teamName}.`
            : "Propose a trade for this player.",
        };
      return {
        kind: "button",
        // #1974 P5: the live label is the short "Add", named per player; the
        // disabled phases keep the phase's own label and helper.
        label: rosterAction.disabled ? rosterAction.label : rowPending ? "Adding…" : "Add",
        // WCAG 2.5.3: the busy state is in the name, not only the visible label.
        ariaLabel: rosterAction.disabled ? undefined : `${rowPending ? "Adding" : "Add"} ${player.name}`,
        // At a full roster a plain add is refused, so the tap opens the
        // add and drop sheet (#1974 P1).
        onClick: rosterAtCapacity ? () => setAddDropPlayer(player) : (event) => addToRoster(player, event.currentTarget),
        disabled: rosterAction.disabled || rowPending || listWaiting,
        helper: rosterAction.disabled
          ? rosterAction.helper
          : rosterAtCapacity
            ? "Your roster is full. Choose a player to drop."
            : rosterAction.helper,
      };
    },
    [activeLeague, addToRoster, claimFromRow, claimOrders, listWaiting, pendingPlayerId, requestRowDrop, rosterAction, rosterAtCapacity, selectedLeague, lockCopy],
  );
  const quickViewPlayer = players.find((player) => player.id === quickViewId);
  // A failed league read takes the copy's figures off the screen with its rows (#3705).
  const marketContext =
    (leagueRead.error && playersFromDevice ? null : context) ||
    (activeLeague
      ? {
          leagueName: activeLeague.name,
          waiverType: activeLeague.waiver_type,
          faabRemaining: activeLeague.my_team_faab_remaining,
          waiverPriority: activeLeague.my_team_waiver_priority,
        }
      : null);
  const quickViewContext = quickViewPlayer ? availabilityOf(quickViewPlayer) : "my_team";
  // #1307, ADR 0040: the free-agent/waivers action bar's own copy (roster
  // count for the drop-pick gate, priority/FAAB for a claim). `rostered`'s
  // own availability (below, `quickViewPlayer.availability`) already carries
  // `teamName` when known - #1515 (T19) is what lets the card actually show
  // it now that `context.availability` is read for every kind, not only the
  // loose prop the free_agent/waivers branches used before.
  const quickViewAvailability =
    quickViewContext === "free_agent"
      ? { rosterCount: marketContext?.rosterCount, rosterCapacity: marketContext?.rosterCapacity }
      : quickViewContext === "waivers"
      ? {
          rosterCount: marketContext?.rosterCount,
          rosterCapacity: marketContext?.rosterCapacity,
          waiverPriority: marketContext?.waiverType === "priority" ? marketContext?.waiverPriority : undefined,
          faabRemaining: marketContext?.waiverType === "faab" ? marketContext?.faabRemaining : undefined,
        }
      : undefined;
  // #1513, ADR 0040 follow-up: the built context, picked by the same
  // `quickViewContext` state above. `rostered` reads the row's own
  // `availability` fact directly (it already carries `teamName` when known,
  // same as the Trade action's helper text below). #1515 (T19): every
  // builder here also carries the prev/next pair over this page's own
  // player list. Formal review f1: `onActionDone` (the Watch toggle's
  // refresh, spec #1494's action-done callback for the two acquire builders
  // too) goes to all four now - AC4 ("every surface's card behaviour is
  // unchanged") means the own-player and rostered opens keep the SAME
  // refresh-after-Watch they had before this ticket, via the loose prop
  // every context shared.
  const quickViewShared = {
    playerIds: players.map((player) => player.id),
    onNavigate: setQuickViewId,
    onActionDone: refreshAfterAction,
  };
  const quickViewBuiltContext =
    !quickViewPlayer
      ? myTeam({ managed: false, ...quickViewShared })
      : quickViewContext === "free_agent"
      ? freeAgent({ availability: quickViewAvailability, roster, lockCopy, ...quickViewShared })
      : quickViewContext === "waivers"
      ? waivers({ availability: quickViewAvailability, roster, lockCopy, ...quickViewShared })
      : quickViewContext === "rostered"
      ? rostered({ availability: quickViewPlayer.availability || {}, ...quickViewShared })
      : myTeam({ managed: false, ...quickViewShared });
  const contextLine = marketContext
    ? [
        marketContext.rosterCount != null && `${marketContext.rosterCount} / ${marketContext.rosterCapacity ?? "-"} rostered`,
        marketContext.waiverType === "faab" && `FAAB $${marketContext.faabRemaining ?? "-"}`,
        marketContext.waiverType === "priority" && `Waiver priority ${marketContext.waiverPriority ?? "-"}`,
      ].filter(Boolean).join(" · ")
    : "";
  return (
    <Box className="ps-root" sx={{ ...psRootSx, minHeight: "100%" }}>
      <Box
        sx={{
          width: "100%",
          maxWidth: "1440px",
          marginX: "auto",
          boxSizing: "border-box",
          padding: { xs: "24px 16px 48px", sm: "24px 32px 64px" },
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >
      <Box
        component="header"
        sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: "12px", rowGap: "8px" }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0, flex: 1 }}>
          <Box ref={listHeadingRef} tabIndex={-1} data-testid="player-list-heading">
            <PixelHeading level={1}>Players</PixelHeading>
          </Box>
          {/* Below md the League select lives in the Filters drawer, so the
              header names the league there. */}
          {activeLeague?.name && (
            <Box component="p" sx={{ display: { xs: "-webkit-box", md: "none" }, WebkitBoxOrient: "vertical", WebkitLineClamp: "2", overflow: "hidden", m: 0, minWidth: 0, fontSize: "16px", color: "var(--ps-dim)" }}>
              {activeLeague.name}
            </Box>
          )}
          {contextLine && (
            <Box component="p" sx={{ m: 0, fontSize: { xs: "16px", sm: "17px" }, color: "var(--ps-dim)" }}>
              {contextLine}
            </Box>
          )}
          {rosterAction.disabled && !lockCopy && (
            <Box component="p" data-testid="players-phase-note" sx={{ m: 0, fontSize: { xs: "16px", sm: "17px" }, color: "var(--ps-dim)" }}>
              {rosterAction.helper}
              {draftingNow && (
                <>
                  {" "}
                  <PsLink to={`/league/${activeLeague.id}/draft`}>Open Draft Room</PsLink>
                </>
              )}
            </Box>
          )}
        </Box>
        {lineupPath && <PsButton to={lineupPath}>Set lineup</PsButton>}
      </Box>
      {lockCopy && (
        <Box role="status" data-testid="transactions-locked-banner" sx={{ m: 0, p: "8px 12px", border: "2px solid currentColor", fontSize: { xs: "16px", sm: "17px" } }}>
          {lockCopy}
        </Box>
      )}
      {leagueRead.error && (
        <ErrorPanel title="Something went wrong" body={leagueRead.error} />
      )}
      {listError && (
        <Box key={listErrorKey} ref={listErrorRef}>
          <ErrorPanel
            title="Something went wrong"
            body={listError}
            onRetry={() => poolRef.current?.refresh()}
          />
        </Box>
      )}
      {leaguesLoaded && leagues.length === 0 && (
        <Box component="p" sx={{ m: 0, fontSize: "16px", color: "var(--ps-dim)" }}>
          You&apos;re not in a fantasy league yet, so players can be browsed but
          not acquired. <PsLink to="/league">Go to Leagues</PsLink>
        </Box>
      )}
      <PlayerPool
        ref={poolRef}
        leagueId={selectedLeague}
        bestBall={bestBall}
        stickyHead
        // A failed league read with no leagues left takes the list's device copy off the screen (ADR 0074, #3705). With the
        // leagues still held, persist stays put: flipping it would send a second read and drop the one already out.
        persist={!(leagueRead.error && !leaguesLoaded)}
        // #2553: with leagues but none selected yet, the redirect to the first
        // one is pending; reading now would be a throwaway leagueless fetch.
        // #3705: with no fantasy league, a league the URL still names waits for the redirect that drops it.
        ready={leaguesLoaded && (leagues.length === 0 ? !selectedLeague : !!activeLeague)}
        showWatch={showWatch}
        columnCount={playerRowColumnCount(bestBall, false, showWatch)}
        tableMinWidth={playerRowMinWidth(bestBall, false, showWatch)}
        renderTableHead={(headProps) => <PlayerRowTableHead {...headProps} />}
        renderRow={(player, variant) => (
          <PlayerRow
            player={player}
            action={actionForPlayer(player)}
            bestBall={bestBall}
            variant={variant === "card" ? "card" : undefined}
            onOpenPlayer={listWaiting ? undefined : setQuickViewId}
            watch={
              showWatch
                ? { checked: player.watching, disabled: pendingWatchId === player.id || listWaiting, onChange: (event) => watchFromRow(player, event) }
                : undefined
            }
          />
        )}
        onLoaded={({ players: nextPlayers, context: nextContext }, { fromDevice = false } = {}) => {
          setPlayers(nextPlayers);
          setContext(nextContext);
          setPlayersFromDevice(fromDevice);
          // #3326: a drop's list read hands focus to the heading only once the dropped Player has left the list.
          const dropAsk = dropReadRef.current;
          dropReadRef.current = null;
          if (dropAsk && !nextPlayers.some((p) => p.id === dropAsk.playerId)) {
            handOff.request({ key: "list-heading", from: dropAsk.from, preventScroll: true });
          }
          // Focus in the panel goes to the page heading; focus elsewhere (a search field) stays put (#3067).
          if (listErrorRef.current?.contains(document.activeElement)) {
            handOff.request({ key: "list-heading", from: document.activeElement, preventScroll: true });
          }
          setListError(null);
        }}
        onError={(message) => {
          // A read starting reports null; the page's panel is the league read's, so it stays.
          if (message === null) return;
          // A failed read takes a copy off the screen, and the copy's header figures with it (ADR 0074).
          if (playersFromDevice) {
            setContext(null);
            setPlayersFromDevice(false);
          }
          // Focus in the failed-read panel moves to its Try again button once the panel remounts (#3067).
          if (listErrorRef.current?.contains(document.activeElement)) {
            handOff.request({ key: "list-error", from: document.activeElement });
          }
          setListError(message);
          setListErrorKey((key) => key + 1);
        }}
        leadingControl={(layout) => (
          <PsSelect
            label="League"
            value={
              leagues.some((league) => String(league.id) === selectedLeague)
                ? selectedLeague
                : ""
            }
            onChange={(event) => updateParams({ league: event.target.value, page: 1 })}
            options={leagues.map((league) => ({ value: String(league.id), label: league.name }))}
            // 232px: the fixture's league name at 16px plus the select's 72px of border and paddings (2px border each side,
            // 12px and 56px padding). The 1440x900 League case guards the fit (#3088).
            width={layout === "row" ? 232 : undefined}
          />
        )}
        afterAvailabilityControl={() =>
          pendingClaimCount !== null && !bestBall ? (
            <PsLink to={`/league/${Number(selectedLeague)}/waivers`}>
              {`Pending claims (${pendingClaimCount})`}
            </PsLink>
          ) : null
        }
      />

      <PlayerDecisionCard
        open={quickViewId != null}
        onClose={() => setQuickViewId(null)}
        entry={toDecisionCardEntry(quickViewPlayer)}
        leagueId={selectedLeague ? Number(selectedLeague) : undefined}
        context={quickViewBuiltContext}
      />

      <AddDropSheet
        open={addDropPlayer != null}
        player={addDropPlayer}
        leagueId={selectedLeague}
        roster={roster}
        dropSuggestion={context?.dropSuggestion}
        onClose={() => setAddDropPlayer(null)}
        onAdded={refreshAfterAction}
      />
      <DropConfirmationDialog entry={dropCandidate} onClose={closeDropConfirmation} onConfirm={confirmDrop} />
      </Box>
    </Box>
  );
}

export default PlayerManagement;
