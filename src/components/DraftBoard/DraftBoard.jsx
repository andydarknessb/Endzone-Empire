import React, {
  useState, useEffect, useRef, useCallback, useMemo,
} from 'react';
import {
  useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import {
  Container, Alert, Box, Skeleton, useMediaQuery, Tabs, Tab,
  ToggleButton, ToggleButtonGroup, IconButton, Tooltip,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/material/Unstable_Grid2';
import SettingsIcon from '@mui/icons-material/Settings';
import LeagueBreadcrumb from '../LeagueBreadcrumb/LeagueBreadcrumb';
import PlayerDecisionCard, { draft } from '../../widgets/player-decision-card';
import { toDecisionCardEntry } from '../../entities/player';
import Countdown from '../Countdown/Countdown';
import { useSnackbar } from '../Snackbar/SnackbarProvider';
import useDraftSocket from './useDraftSocket';
import { useLeague } from '../../hooks/useLeague';
import usePlayerPool from './usePlayerPool';
import useMyRoster from './useMyRoster';
import useDraftQueue from './useDraftQueue';
import useDraftAdmin from './useDraftAdmin';
import useTabTitleFlash from './useTabTitleFlash';
import DraftStatusBar from './DraftStatusBar';
import DraftSettingsPanel from './DraftSettingsPanel';
import DraftStartControl from './DraftStartControl';
import LiveDraftBanner from './LiveDraftBanner';
import PlayerPoolTable from './PlayerPoolTable';
import DraftRail from './DraftRail';
import ReadinessAnnouncer from './ReadinessAnnouncer';
import PickAnnouncer from './PickAnnouncer';
import StallAnnouncer from './StallAnnouncer';
import {
  DraftRoomAssistantProvider, DraftRoomAssistantRegion, DraftRoomAssistantToggle,
} from './DraftRoomAssistant';
import { isStallRelevant } from './stallAnnouncement';
import DraftBoardMatrix from './DraftBoardMatrix';
import PickHistory from './PickHistory';
import DraftDayControls from './DraftDayControls';
import DraftPickConfirmDialog from './DraftPickConfirmDialog';
import DraftRoomChat from './DraftRoomChat';
import DraftChatNonMember, { DRAFT_CHAT_NON_MEMBER_ID } from './DraftChatNonMember';
import DraftChatConnecting from './DraftChatConnecting';
import DraftChatMembershipAnnouncer from './DraftChatMembershipAnnouncer';
import { MEMBERSHIP_MEMBER, MEMBERSHIP_NON_MEMBER } from './draftMembership';
import useContainerWidth, { draftPaneLayout } from './useContainerWidth';
import useFocusRescue from './useFocusRescue';
import { pickActionExists, pickTemporarilyUnavailable, PICK_UNAVAILABLE_EXPLANATION } from './pickAvailability';
import { draftOrderWindowFor } from './draftOrderWindow';
import { assignRosterSlots } from '../../lib/rosterAssignment';
import { pickLabelFor } from '../../lib/draftTurns';
import { draftRounds } from '../../lib/rosterShape';
import { MIN_TOUCH_TARGET_SX } from '../../shared/lib/a11y';
import {
  Frame, LiveChip, PixelHeading, psRootSx,
} from '../../shared/ui/playselect';
import { teamNameLabel } from '../../shared/lib/teamIdentity';
import { readDraftSoundOn, writeDraftSoundOn } from './draftSoundPreference';

// The Draft page's content container, named by the league-name H1 inside it,
// that the App-level skip link (see App.jsx) targets directly. The app shell's
// <main> (App.jsx AppLayout) is the page's one main landmark. Shared by both the loading skeleton and the loaded view
// so the skip link's destination exists throughout the page's lifecycle.
const DRAFT_MAIN_ID = 'draft-main-content';
const DRAFT_H1_ID = 'draft-league-name';

// The kit's segmented look on the two view switches, keeping their MUI roles
// (a labelled group of toggles; a tablist with aria-selected): square 44px
// segments, Ink edges, the selected one in Play blue.
const PS_SEGMENT_SX = {
  minHeight: '44px',
  borderRadius: 0,
  border: '2px solid var(--ps-ink)',
  color: 'var(--ps-ink)',
  backgroundColor: 'transparent',
  fontWeight: 600,
  textTransform: 'none',
  '&.Mui-selected, &.Mui-selected:hover': {
    backgroundColor: 'var(--ps-play)',
    color: 'var(--ps-play-ink)',
  },
  // A cue beyond colour for the selected segment. An underline, not a glyph: generated
  // content would join the button's accessible name ("▸ Board").
  '&.Mui-selected': { textDecoration: 'underline', textUnderlineOffset: '5px' },
};

// A stable empty-array identity for `league.roster_slots` absent/malformed
// (#1420): the room passes this straight to usePlayerPool, whose own
// chipsForRosterSlots falls back to the full canonical chip set for it - a
// fresh `[]` literal at every render would still be correct, just an
// unstable identity worth avoiding for no reason.
const EMPTY_ROSTER_SLOTS = [];

// The Draft room's four views, in the order the narrow tab bar shows them (Chat
// first, the centerpiece the room opens on). One list, so the valid-view guard,
// the default and the tab bar all read the same set and cannot drift.
const DRAFT_VIEWS = ['chat', 'players', 'board', 'draft'];

// The tab and its panel reference each other by id (#445 AC1): the selected Tab
// carries aria-controls pointing at the panel, and the panel is aria-labelledby
// the Tab, so a screen reader names the region by the tab a manager chose.
const draftTabId = (view) => `draft-tab-${view}`;
const draftTabPanelId = (view) => `draft-tabpanel-${view}`;

/**
 * Everything the roster panel needs, derived from live draft state. A plain
 * function rather than a hook: the only place it can be called is below this
 * component's loading early-return, where hooks are not allowed.
 *
 * Returns null when there is nothing honest to show - before the first
 * draft:state frame, or for a spectator with no team in the league.
 */
function rosterViewFor({ league, teams, picks, viewerTeamId, viewerTurn }) {
  const rosterSlots = Array.isArray(league?.roster_slots) ? league.roster_slots : [];
  const myTeam = viewerTeamId == null ? null : teams.find((team) => team.teamId === viewerTeamId) || null;
  if (!myTeam || rosterSlots.length === 0) return null;

  // Rounds are Draft rounds (ADR 0005): the live-derived draft roster size
  // while pending, or the fixed value once the draft is active/complete.
  // Mirrors draft.service.js.
  const rounds = draftRounds(league);
  // The board reads a pick's label off the team count alone. Ordering the teams
  // does not add or drop any, so this is the same count the window ordered from
  // - no second hand-copy of the draft order lives here (issue #793): the turn
  // facts below come from the one draft-order window.
  const teamCount = teams.length;

  const myPicks = picks
    .filter((pick) => pick.teamId === myTeam.teamId)
    .map((pick) => ({
      pickNumber: pick.pick_number,
      pickLabel: pickLabelFor(pick.pick_number - 1, teamCount),
      playerId: pick.player_id,
      name: pick.name,
      position: pick.position,
      nflTeam: pick.nfl_team,
      // The pick's market ADP, carried from the server on both socket payloads
      // (#833), so the room assistant's Misery Meter sums it off the pick rather
      // than the windowed player pool. Null when the player has no market ADP.
      adp: pick.adp ?? null,
      // Both flags now ride both socket payloads: the Draft entity builds one
      // pick model from draft:state and draft:picked alike (#949), so a board
      // refresh preserves the autopick mark instead of un-marking history.
      auto: !!pick.auto,
      keeper: !!pick.is_keeper,
    }))
    // The socket reducer stores picks newest-first for the history list.
    .sort((a, b) => a.pickNumber - b.pickNumber);

  const benchCount = Number(league.bench_slots) || 0;
  const irCount = Number(league.ir_slots) || 0;

  return {
    rosterSlots,
    benchCount,
    irCount,
    rounds,
    picks: myPicks,
    // The viewer's turn facts come from the one draft-order window, which
    // orders the teams and evaluates the settled-guard once for the whole room.
    // Null there means the order is not settled or the viewer holds no Team.
    remainingPicks: viewerTurn ? viewerTurn.remainingPicks : null,
    nextPickLabel: viewerTurn ? viewerTurn.nextPickLabel : null,
    // One assignment feeds the history's slot tags; the panel recomputes the
    // same pure function, which is guaranteed to agree.
    slotTags: assignRosterSlots({
      picks: myPicks, rosterSlots, benchCount, irCount, irDraftable: false,
    }).byPickNumber,
  };
}

/** Plays a short (~200ms) beep via WebAudio so no audio asset is needed. */
function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.value = 0.15;
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    setTimeout(() => {
      oscillator.stop();
      ctx.close();
    }, 200);
  } catch (err) {
    // Autoplay restrictions or lack of WebAudio support shouldn't break the draft.
  }
}

function DraftBoard() {
  const { leagueId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  // The Draft room canonicalizes its query string in effects below. React
  // Router replacements do not carry location state unless asked, so capture
  // the contextual profile-return marker during the first render, before any
  // of those effects can erase it. This ref is deliberately one-shot.
  const draftReturnIntentRef = useRef(location.state?.draftRoomReturn === true);
  const draftMainRef = useRef(null);
  // No `useSelector((store) => store.user)` here any more, and that absence is
  // the point (#178, ahead of #115): with the commissioner flag arriving on
  // the join acknowledgement, the Draft room reads the signed-in account for
  // nothing at all. Every question it asks about a manager - which Team is
  // mine, whose turn is it, may I use this control - is answered by the
  // server, by Team ID or by a per-viewer flag.
  const notify = useSnackbar();
  const theme = useTheme();
  const isXs = useMediaQuery(theme.breakpoints.down('sm'));
  // The wide-vs-narrow arrangement is chosen from the Draft room's own
  // available CONTAINER width, not a window media query (#444 acceptance
  // criterion 3): wide shows three side-by-side panes (Players/Board, Chat,
  // rail), narrow collapses them to tabs. This supersedes the #122/#123
  // `useMediaQuery(down('md'))` split. Unknown/zero width (a first paint, or a
  // layout-free unit-test environment) reads as `panes` - the three-pane
  // arrangement is the default until a real measurement proves the container
  // narrow, so nothing flashes and desktop-shaped tests need no width mock.
  const [measureLayoutRef, containerWidth] = useContainerWidth();
  const layoutRef = useCallback((node) => {
    draftMainRef.current = node;
    measureLayoutRef(node);
  }, [measureLayoutRef]);
  const arrangement = draftPaneLayout(containerWidth);
  const isNarrow = arrangement === 'tabs';

  // Crossing the pane threshold swaps the three-pane workspace for the tab
  // panel (or back), remounting the whole region subtree - so a manager focused
  // inside it loses focus to `<body>` (#525). A mid-draft membership revocation
  // does the same to the chat composer or the moderation field (#534 a11y
  // finding 1). The same focus-rescue hook the rail uses moves focus back in the
  // SAME commit as the remount, but only when focus was inside the region that
  // went away: the signal is the arrangement AND the membership together (the
  // `useFocusRescue` call sits below useDraftSocket, where membership is known),
  // and `{...regionFocus}` is spread on each arrangement's region wrapper (never
  // on the chrome, tabs or anything outside the room, which must not be moved).
  //
  // The target is the exact control that held focus, if it is rendered again -
  // found by its stable id, since a remount mints new React ids: the chat
  // composer carries a hand-written `chat-message-input`, so it survives a flip.
  // On a revocation that control is gone for good, so the ordered list below
  // hands focus to the explicit non-member surface (a real, named target), and
  // an idless control (the player pool, a generated id) falls through to the
  // room's main content container, the skip-link target that is always mounted
  // (DRAFT_MAIN_ID). No announcement is added here; the polite membership
  // announcer in the chrome speaks the loss, and the room's other regions are
  // unchanged.
  const resolveFlipFocus = useCallback((held) => {
    const heldId = held && held.id;
    const again = heldId ? document.getElementById(heldId) : null;
    // An ORDERED fallback, not `again || main`: if the control that held focus is
    // rendered again but is not focusable, `.focus()` on it no-ops and the next
    // candidate must still run - so all candidates go to the hook, which tries
    // each in turn and only settles for one focus actually landed on.
    //
    // The non-member section sits between the held control and the main-content
    // landmark for the membership-revocation case (#534 a11y finding 1): when a
    // mid-draft removal unmounts the composer or moderation field, `again` is
    // gone, and this hands focus to the explicit non-member surface - a real,
    // named target - rather than falling all the way to the room container.
    return [
      again,
      document.getElementById(DRAFT_CHAT_NON_MEMBER_ID),
      document.getElementById(DRAFT_MAIN_ID),
    ];
  }, []);

  const [error, setError] = useState(null);
  // Draft/Board view tab, mirrored into the URL (view=board) alongside the
  // pool-state params usePlayerPool owns. Built off the previous params so
  // switching tabs doesn't clobber filters, and vice versa (see usePlayerPool).
  const [searchParams, setSearchParams] = useSearchParams();
  // Four logical views: 'chat' (the default centerpiece), 'players', 'board'
  // and 'draft' (the rail). On a wide container Chat is always the centre pane
  // and the rail is always the right pane, so `view` there only chooses the
  // LEFT pane (Players unless it is 'board'); on a narrow container `view` is
  // the selected tab among Chat/Players/Board/Draft, with Chat the default the
  // room opens on (#444 acceptance criteria 1-2). 'chat' is the default so the
  // conversation is the centerpiece a manager lands on.
  const [view, setView] = useState(() => {
    const requested = searchParams.get('view');
    return DRAFT_VIEWS.includes(requested) ? requested : 'chat';
  });
  // Whether the manager has chosen a view themselves - an explicit ?view= in
  // the URL when the page opened, or a tab click since. Only while they have
  // not does the completed-draft default below get to move them.
  const viewChosenRef = useRef(searchParams.get('view') != null);
  useEffect(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (view === 'chat') next.delete('view');
      else next.set('view', view);
      return next;
    }, { replace: true });
  }, [view, setSearchParams]);

  // The optional on-the-clock chime (#445 AC5/AC6), default muted, remembered
  // per device. Read via a ref inside the alert-driven effect below so toggling
  // sound mid-turn can't itself retrigger a beep. Storage is guarded in
  // draftSoundPreference so a private-mode throw degrades to muted rather than
  // breaking the room.
  const [soundOn, setSoundOn] = useState(readDraftSoundOn);
  const soundOnRef = useRef(soundOn);
  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);
  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      writeDraftSoundOn(next);
      return next;
    });
  };
  // Player quick-view: only the viewed id is stored. Whether that player has
  // been drafted (and by whom) is derived live from `picks`/`teams` below, so a
  // pick arriving over the socket while the dialog is open surfaces the banner
  // without any extra state — the board keeps updating behind the overlay.
  const [quickViewId, setQuickViewId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The Draft assistant's pool-selection signal (#787 ruling item 2): a nonce
  // set ONLY when a player is selected in the pool table, via a wrapped
  // onOpenQuickView the pool table alone receives (the rail and Board get the
  // bare setQuickViewId). A fresh object per selection so re-selecting the same
  // player fires again, and distinct from quickViewId so a Board/Queue quick
  // view never counts as a pool selection. The table's declared interface
  // (issue #792) is untouched - onOpenQuickView is already one of its props.
  const [poolSelection, setPoolSelection] = useState(null);
  const poolSelectSeqRef = useRef(0);
  const handleSelectFromPool = useCallback((playerId) => {
    poolSelectSeqRef.current += 1;
    setPoolSelection({ id: playerId, seq: poolSelectSeqRef.current });
    setQuickViewId(playerId);
  }, []);
  // A manual Pick awaiting the focused confirmation dialog: { id, name } |
  // null. Every manual-Pick surface (pool row, Quick View, queue quick-draft)
  // routes through requestDraftPlayer below instead of committing directly,
  // so none of them can skip the confirmation (#120 acceptance criterion 3).
  const [pendingPick, setPendingPick] = useState(null);

  const myRoster = useMyRoster(leagueId);
  // The league DETAIL row (GET /api/league/:id, #760), read through the same
  // shared/cached resource Draft Settings, League Rules and Game Center
  // already use - never a second fetch of this URL. The room reads exactly
  // one field off it, `market`: the player market's absent/stale/fresh state
  // (#748), which only means anything while pending and so is deliberately
  // NOT folded into the socket snapshot (draft:state is recomputed and
  // broadcast on every pick and admin action; a COUNT-plus-sync-lookup has no
  // business riding that path). `leagueDetail` on purpose, never `league` -
  // the socket `league` destructured below stays the one source for
  // draft_status and everything else the room renders.
  // persist (ADR 0074): the room paints from the row's device copy while the request is out, so the Start control has a market at once.
  const { league: leagueDetail, fromDevice: leagueFromDevice } = useLeague(leagueId, { persist: true });
  // useDraftSocket registers its socket listeners once per leagueId (not
  // per render), so the `onPickLanded` it calls must stay stable in
  // identity while still seeing this render's `teams`/`viewerTeamId` - a ref
  // holds the actual logic, refreshed every render below, while the function
  // passed into the hook itself never changes.
  const pickLandedRef = useRef(() => {});
  // The room's resync seams (#2696): the session calls these on every join and on
  // every draft:state. The feed's resume is registered by DraftRoomChat, which only
  // mounts for a member; the reads (pool, roster, Queue) are registered below.
  const refreshReadsRef = useRef(() => {});
  const feedResumeRef = useRef(() => {});
  // The newest live committed Pick, for the room-level Pick announcer (#513).
  // Set from the live-only onPickLanded seam below, never from draft:state, so
  // initial Pick history and reconnect snapshots are not spoken as new Picks.
  // Each landed Pick is a fresh payload object, so its identity changes and the
  // announcer's effect fires exactly once per Pick.
  const [lastPick, setLastPick] = useState(null);
  // The newest live stall-RELEVANT lifecycle entry, for the room-level stall
  // announcer (#648). A stall is a STATE with two edges, so this carries BOTH: the
  // `stalled` entry that enters the stuck state AND an exit (resume/reset/complete)
  // that ends it, so the announcer can speak on entry and CLEAR on exit (#653).
  // Set only from the live draft:activity seam below, never from draft:state, so
  // the opening backlog and reconnect snapshots are not spoken as a live freeze.
  // Each live transition is a fresh payload object, so its identity changes and
  // the announcer reacts exactly once per transition. Mirrors lastPick.
  const [lastStallActivity, setLastStallActivity] = useState(null);
  const {
    // The room's one authenticated session, so league chat can ride it here
    // rather than opening a second connection (#433). draft:join has already
    // put it in the `league:${id}` room chat broadcasts to.
    socket,
    league,
    teams,
    picks,
    onTheClock,
    viewerTeamId,
    // Whether this viewer may act as commissioner HERE, decided by the server
    // and answered on the per-viewer join acknowledgement (#178; the hook's
    // header has the rest of the why). Read it ALONE: the old
    // `league.owner_id === user.id` fallback beside it is deliberately gone,
    // because #115 took `owner_id` off this snapshot (#344) and a fallback
    // comparing against an absent field just goes quiet - every viewer, the
    // owner included, would lose the controls with nothing failing to say so.
    isCommissioner,
    // The Draft-room GIF-message capability (#516), decided by the server on the
    // same per-viewer draft:join ack as isCommissioner (#446 AC7). The board only
    // threads it through to the chat composer below; it reads nothing else from
    // it and never infers it client-side.
    gifMessagesEnabled,
    // The viewer-relative membership tri-state that gates league chat (#534).
    // 'member' mounts the chat subtree (and only then does its combined-feed
    // request leave the client, AC1); 'non_member' shows the explicit non-member
    // surface (AC3); 'unknown' - before the join ack decides - mounts neither.
    // revokeMembership is the seam the feed hook calls when the server reports a
    // confirmed member was removed mid-draft (AC4).
    membership,
    removedFrom,
    revokeMembership,
    reconnecting,
    isMyTurn,
    draftComplete,
    onClockAlertOpen,
    dismissOnClockAlert,
    emitPick,
    error: socketError,
  } = useDraftSocket(leagueId, {
    onPickLanded: (data) => pickLandedRef.current(data),
    onRefreshFeed: () => feedResumeRef.current(),
    onRefreshReads: () => refreshReadsRef.current(),
    // The live-only Draft-activity seam (#648): record the newest STALL-RELEVANT
    // lifecycle entry for the room-level announcer - both edges of the stuck
    // state, the `stalled` entry and an exit (resume/reset/complete), so the
    // announcer speaks on entry and clears on exit (#653). isStallRelevant filters
    // out every other kind (pick, correction, pause, draft_start) before it
    // reaches the announcer. No render state is read here - a stall is addressed
    // to whoever can resolve it, never gated by viewer identity - so this needs no
    // ref refresh, unlike onPickLanded above.
    onDraftActivity: (entry) => {
      if (isStallRelevant(entry)) setLastStallActivity(entry);
    },
  });

  // The pool's own position menu is derived from the draft's roster template
  // (#1420) - `league` (the socket snapshot just destructured above) is the
  // one source for it, the same field DraftBoardMatrix reads below.
  const rosterSlots = Array.isArray(league?.roster_slots) ? league.roster_slots : EMPTY_ROSTER_SLOTS;
  const pool = usePlayerPool(leagueId, rosterSlots);

  // The focus-rescue signal is the arrangement AND the membership together, not
  // arrangement alone (#525 handled the pane flip; #534 a11y finding 1 adds the
  // membership edge). A mid-draft revocation unmounts the composer just as a pane
  // flip remounts it, and it too must not drop focus to <body>; but a membership
  // change is not an arrangement change, so keying on arrangement alone would
  // never fire the rescue for it. A composite string means a change on EITHER
  // axis triggers the rescue, and the resolve list above ends at a real target
  // for each case. This is placed here rather than beside resolveFlipFocus above
  // because `membership` is not known until useDraftSocket has answered.
  const regionFocus = useFocusRescue(`${arrangement}:${membership}`, resolveFlipFocus);

  useEffect(() => {
    pickLandedRef.current = (data) => {
      pool.refetch();
      // Announce every live committed Pick at ROOM level (#513): the payload is
      // a fresh object per Pick, so handing it to state advances the announcer
      // by one Pick and no more. This fires for every team's Pick, the viewer's
      // own included - a committed Pick is worth confirming.
      setLastPick(data);
      // Only refetch the caller's own roster when THIS pick actually landed
      // on it - every other team's pick in the draft leaves it unchanged, and
      // a full snake draft can be 150+ picks. Both sides are Team IDs, so the
      // comparison no longer has to route through a team lookup by account.
      if (viewerTeamId != null && data?.teamId === viewerTeamId) myRoster.refetchRoster();
    };
  });
  // A completed draft OPENS on the Board (issue #123 acceptance criterion 4):
  // it is a record rather than a workspace, and the record is the Board plus
  // the chronological Pick history inside it. draft_status is unknown until
  // the first draft:state frame lands, which is why this is an effect rather
  // than part of `view`'s initial state.
  //
  // This is the ONE intentional exception to #444's "the room opens on Chat"
  // default, and it is narrow-tab and wide-pane alike: a finished draft's point
  // is its record, so a narrow room lands on the Board tab and a wide room
  // shows the Board in the left pane. Chat is still one tab / one toggle away.
  // A live (pending/active) draft is unaffected and opens on Chat as usual.
  //
  // ONLY on the first frame, which is the whole of the rule. Keying this on
  // draft_status alone made it fire mid-session too, because useDraftSocket
  // flips the status to complete in place when the draftComplete frame
  // arrives - so a manager watching the board fill would have had the
  // workspace swapped out from under them at the final pick, the moment they
  // were most engaged with it. viewChosenRef does not save them either: it is
  // seeded from the `view` query parameter, and the URL effect above DELETES
  // that parameter for the default tab, so anyone who opened a bare URL and
  // never clicked a tab carries a false ref all session. A view someone has
  // been reading for an hour was never "picked", and relocating them is the
  // failure this guard was supposed to prevent rather than an edge of it.
  const firstStatusSeenRef = useRef(false);
  useEffect(() => {
    const status = league?.draft_status;
    if (!status || firstStatusSeenRef.current) return;
    firstStatusSeenRef.current = true;
    if (viewChosenRef.current) return;
    if (status !== 'complete') return;
    setView('board');
  }, [league?.draft_status]);

  const {
    queue,
    loading: queueLoading,
    writeError: queueWriteError,
    handleQueuePlayer,
    handleMoveUp,
    handleMoveDown,
    handleRemoveFromQueue,
    refetch: refetchQueue,
  } = useDraftQueue(leagueId, { onError: setError });

  // The reads a join or a draft:state refreshes (#2696): the pool, the viewer's
  // roster and the Queue. Assigned every render so the session always reaches the
  // current ones.
  useEffect(() => {
    refreshReadsRef.current = () => {
      pool.refetch();
      myRoster.refetchRoster();
      refetchQueue();
    };
  });
  const admin = useDraftAdmin(leagueId, league, { onError: setError });
  const minimumTeams = Number.isInteger(Number(league?.min_teams)) ? Number(league.min_teams) : 2;
  const auctionUnavailable = league?.draft_type === 'auction';

  useTabTitleFlash(isMyTurn);

  // Plays the pick chime exactly when a new "on the clock" alert opens (the
  // false -> true edge the hook detects), not on every render it stays open.
  useEffect(() => {
    if (onClockAlertOpen && soundOnRef.current) playBeep();
  }, [onClockAlertOpen]);

  // Shared by every lookup below: the rail's quick-draft button targets
  // queue[0], which can be a player the current pool filters/paging don't
  // currently include, so the pool is checked first and the queue is the
  // fallback rather than the other way around.
  const findKnownPlayer = (playerId) =>
    pool.availablePlayers.find((p) => p.id === playerId) || queue.find((p) => p.id === playerId);

  const handleDraftPlayer = (playerId) => {
    setError(null);
    const player = findKnownPlayer(playerId);
    emitPick(playerId, (resp) => {
      if (resp?.error) {
        setError(resp.error);
        notify(resp.error, { severity: 'error' });
      } else {
        notify(`Drafted ${player ? player.name : 'player'}!`);
      }
    });
  };

  // Opens the focused confirmation dialog instead of committing straight
  // away - the single seam every manual-Pick surface below calls through.
  const requestDraftPlayer = (playerId) => {
    const player = findKnownPlayer(playerId);
    setPendingPick({ id: playerId, name: player ? player.name : 'this player' });
  };

  const confirmDraftPlayer = () => {
    if (!pendingPick) return;
    const { id } = pendingPick;
    setPendingPick(null);
    setQuickViewId(null);
    // Re-check against the LATEST live state rather than trusting whatever
    // was true when the dialog opened: it can sit open across a turn
    // change (the clock expired and autodraft took the pick), a pause, or
    // the draft ending, none of which touch `pendingPick` itself.
    const canManualPickNow = pickActionExists({ draftStatus: league?.draft_status, draftType: league?.draft_type });
    const stillAvailable = canManualPickNow && !pickTemporarilyUnavailable({ isMyTurn, draftPaused: !!league?.draft_paused });
    if (!stillAvailable) {
      notify(PICK_UNAVAILABLE_EXPLANATION, { severity: 'error' });
      return;
    }
    handleDraftPlayer(id);
  };

  const cancelDraftPlayer = () => setPendingPick(null);

  const loading = pool.loading || queueLoading;

  useEffect(() => {
    if (loading || !draftReturnIntentRef.current) return;

    // Only the loaded branch attaches this ref. Its main is labelled by the
    // final league-name H1, unlike the temporary loading shell it replaces.
    const main = draftMainRef.current;
    if (!main || main.getAttribute('aria-labelledby') !== DRAFT_H1_ID) return;

    // Consume before causing focus, scrolling, or navigation so a rerender or
    // StrictMode effect replay cannot restore the position twice.
    draftReturnIntentRef.current = false;
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null }
    );
  }, [loading, location.pathname, location.search, navigate]);

  // The Draft order, windowed once at the current pick (issue #793): who picks
  // next, which of those picks are the viewer's own, and the viewer's turn
  // facts. One ordering and one settled-guard for the whole room, so My Roster
  // and the Upcoming strip cannot read the order differently.
  //
  // Derived once per change rather than once per render (#2638), which puts
  // these hooks above the loading early-return below - they still run, in the
  // same order, on every render.
  const draftWindow = useMemo(
    () => draftOrderWindowFor({ league, teams, picks, viewerTeamId }),
    [league, teams, picks, viewerTeamId]
  );
  // My Roster's panel, with myPicks derived here off draftWindow's viewer turn
  // facts.
  const rosterView = useMemo(
    () => rosterViewFor({ league, teams, picks, viewerTeamId, viewerTurn: draftWindow.viewerTurn }),
    [league, teams, picks, viewerTeamId, draftWindow]
  );
  // The drafted-player set the pool and Quick View read to mark a player taken.
  const draftedIds = useMemo(() => new Set(picks.map((p) => p.player_id)), [picks]);

  // The app shell's <main> (App.jsx AppLayout) is the page's one main
  // landmark, so this container is a plain element that keeps the skip-link id.
  if (loading) {
    return (
      <Container
        component="div"
        id={DRAFT_MAIN_ID}
        tabIndex={-1}
        maxWidth="xl"
        data-testid="page-skeleton"
        sx={{
          py: 4,
          // App.jsx gives the desktop Draft route a fixed-height, non-
          // scrolling shell (issue #122) whether or not this skeleton is
          // what's currently mounted inside it. Match that height so the
          // skeleton fills it instead of being clipped by the shell's own
          // overflow: hidden, with its own overflow: auto as a safety net
          // if a very short window ever makes it taller than that anyway -
          // it scrolls in place rather than vanishing.
          height: { md: '100%' },
          overflow: { md: 'auto' },
        }}
      >
        <Skeleton variant="text" width={280} height={48} sx={{ mb: 2 }} />
        <Skeleton variant="rounded" height={56} sx={{ mb: 3 }} />
        <Grid container spacing={3}>
          <Grid xs={12} md={8}>
            <Skeleton variant="rectangular" height={48} sx={{ mb: 2, borderRadius: 1 }} />
            <Skeleton variant="rectangular" height={400} sx={{ borderRadius: 1 }} />
          </Grid>
          <Grid xs={12} md={4}>
            <Skeleton variant="rectangular" height={160} sx={{ mb: 3, borderRadius: 1 }} />
            <Skeleton variant="rectangular" height={200} sx={{ borderRadius: 1 }} />
          </Grid>
        </Grid>
      </Container>
    );
  }

  // Draft rounds (ADR 0005): derived while pending, the frozen snapshot once
  // the draft is active or complete. One call, shared by everything below
  // that needs to know how long this draft is.
  const rounds = draftRounds(league);
  const isComplete = league?.draft_status === 'complete';

  // Derive the "Drafted by X" banner for the open quick-view from live draft
  // state: if the viewed player already appears in the pick history, name the
  // team that took them. Recomputes as picks stream in, so a player drafted
  // while the dialog is open shows the banner without disrupting the board.
  // A Pick now names its own Team (#113), so this no longer resolves a bare
  // team_id against the teams list to find a name to show.
  const quickViewPick = quickViewId != null ? picks.find((p) => p.player_id === quickViewId) : null;
  const quickViewDraftedBy = quickViewPick ? teamNameLabel(quickViewPick.teamName) : null;

  // The room reads the available list itself only to feed the pool table and
  // the Quick View's navigation set; it never touches the filter/sort/search/
  // paging state, which rides through the pool's `controls` object untouched
  // (issue #792 ruling 1). The old aliased copy of this list is gone with it.
  const availablePlayers = pool.availablePlayers;

  // Bye overlap (see PlayerPoolTable): which of the caller's OWN rostered
  // players share a Bye week, keyed by that week. A neutral roster fact for
  // the pool to surface next to a candidate's Bye - never computed against
  // other teams' rosters, and never phrased as risk/severity.
  const byeOverlapByWeek = new Map();
  for (const rosterPlayer of myRoster.roster) {
    const week = rosterPlayer.bye_week;
    if (week == null) continue;
    if (!byeOverlapByWeek.has(week)) byeOverlapByWeek.set(week, []);
    byeOverlapByWeek.get(week).push({ id: rosterPlayer.id, name: rosterPlayer.name });
  }

  // Context facts for the Decision card's `draft` context (#1313): Draft /
  // Queue the currently-viewed available player, mirroring the row buttons -
  // same rules, same shared confirmation dialog. Formal review f1: the queue
  // rail opens by id from useDraftQueue's own independent list
  // (setQuickViewId, not handleSelectFromPool), so a queued player the
  // pool's current filter/search/paging doesn't currently include has to
  // resolve the SAME way `findKnownPlayer` above already does for a Pick
  // (pool first, queue fallback) or the card never opens at all - `entry`
  // stays null and `isOpen` (PlayerDecisionCard.jsx) is false. `quickViewAvail`
  // is undefined only for a player opened from the Board matrix or Pick
  // history (already drafted, in neither list); `quickViewPick` (flat
  // name/position/nfl_team/adp, entities/draft's own normalized shape)
  // stands in for those.
  const quickViewAvail = findKnownPlayer(quickViewId);
  const quickViewRow =
    quickViewAvail ||
    (quickViewPick
      ? { id: quickViewId, name: quickViewPick.name, position: quickViewPick.position, nfl_team: quickViewPick.nfl_team }
      : null);
  const quickViewEntry = toDecisionCardEntry(quickViewRow);
  const quickViewAdp = quickViewAvail?.adp ?? quickViewPick?.adp ?? null;
  // The room's one pick-availability reading (issue #792 ruling 3): whether a
  // manual Pick exists in this draft at all, whether it is only temporarily
  // unavailable right now, and the one shared explanation for that. Derived once
  // from pickAvailability.js here and passed to the pool table, the queue rail
  // and the Decision card's draft action bar below, so the three surfaces
  // cannot answer the question differently. (confirmDraftPlayer above
  // re-derives it against the LATEST live state, on purpose, for a dialog
  // that sat open across a turn.)
  const canManualPick = pickActionExists({ draftStatus: league?.draft_status, draftType: league?.draft_type });
  const pickState = {
    canManualPick,
    pickUnavailable: canManualPick && pickTemporarilyUnavailable({ isMyTurn, draftPaused: !!league?.draft_paused }),
    explanation: PICK_UNAVAILABLE_EXPLANATION,
    // Only the viewer's own turn carries the pool's cursor (spec #2432), so a commissioner picking for another team never gets one.
    onTheClock: isMyTurn,
  };

  // Shared by every PlayerPoolTable render below - built once instead of
  // duplicated between the desktop and mobile branches. The eleven-prop
  // interface (issue #792 ruling 2): the pool's own filter/sort/search/paging
  // controls ride in the pool's `controls` object untouched, the pick rules in
  // `pickState`, and `isMobile`/`headerAction` are supplied at each render site.
  const playerPoolProps = {
    players: availablePlayers,
    controls: pool.controls,
    draftedIds,
    pickState,
    queue,
    onDraft: requestDraftPlayer,
    onQueue: handleQueuePlayer,
    // The pool table alone gets the wrapped handler, so only a selection made
    // HERE feeds the Draft assistant's pool-selection line (#787 ruling item 2);
    // the rail and Board keep the bare setQuickViewId below.
    onOpenQuickView: handleSelectFromPool,
    byeOverlapByWeek,
  };
  // Shared by every DraftRail render below likewise.
  const draftRailProps = {
    queue,
    queueError: queueWriteError,
    onMoveUp: handleMoveUp,
    onMoveDown: handleMoveDown,
    onRemoveFromQueue: handleRemoveFromQueue,
    onDraft: requestDraftPlayer,
    // The same one pick-availability reading the pool table gets (issue #792
    // ruling 3), so the queue's top-row quick-draft answers identically.
    pickState,
    teams,
    onTheClock,
    isCommissioner,
    viewerTeamId,
    draftStatus: league?.draft_status,
    onToggleAutodraft: admin.handleToggleAutodraft,
    onToggleReady: admin.handleToggleReady,
    isXs,
    onOpenQuickView: setQuickViewId,
    rosterView,
    // Both read off the one draft-order window above. `upcoming` is the next
    // three picks after the one on the clock, empty for a draft whose order is
    // not settled; `viewerPicks` is the same order read viewer-relatively -
    // which of the picks still to come are this manager's own - empty on the
    // same conditions, plus for a spectator holding no Team here.
    upcoming: draftWindow.upcoming,
    viewerPicks: draftWindow.viewerPicks,
  };

  // The combined League chat + Draft activity feed (#435/#437/#442), wired to
  // the room's own session (#433). It is the Draft room's centerpiece (#444):
  // its own centre pane on a wide container and its own Chat tab, selected
  // first, on a narrow one - no longer a panel tucked at the bottom of the rail.
  //
  // Gated on the membership tri-state, not on socket existence (#534). The old
  // `socket ?` mounted the log and composer the instant a socket appeared - and a
  // refused join still leaves a live socket, so a non-member got a mounted chat
  // over a feed request the server answers 403, with every send refused. Now:
  //   - 'member'      mounts DraftRoomChat; ONLY here does its combined-feed
  //                   request leave the client (AC1), and only here does the
  //                   composer/moderation exist (AC2).
  //   - 'non_member'  shows one explicit message and nothing else (AC3).
  //   - 'unknown'     (before the join ack decides, socket present or not)
  //                   mounts no chat and issues no request (AC1), showing a
  //                   short connecting placeholder so the pane is never blank -
  //                   on a narrow container Chat is the tab the room opens on, so
  //                   a blank pane would read as a broken page (a11y finding 4).
  // revokeMembership lets a mid-draft removal move a confirmed member to
  // 'non_member' without a reload (AC4), reported by the feed hook.
  const chatFeed = membership === MEMBERSHIP_MEMBER ? (
    <DraftRoomChat
      socket={socket}
      leagueId={Number(leagueId)}
      viewerTeamId={viewerTeamId}
      canModerate={isCommissioner}
      gifEnabled={gifMessagesEnabled}
      onMembershipRevoked={revokeMembership}
      resumeRef={feedResumeRef}
    />
  ) : membership === MEMBERSHIP_NON_MEMBER ? (
    <DraftChatNonMember removedFrom={removedFrom} />
  ) : (
    <DraftChatConnecting />
  );

  // Board is the team-by-round matrix; Pick history is the chronological view
  // of the same committed Picks, collapsible inside it rather than a second
  // panel of its own (CONTEXT.md: Draft board; issue #123 acceptance
  // criterion 5). Both are handed the one `picks` array the socket maintains,
  // so the two views cannot disagree about what was drafted.
  const boardWithHistory = (headerAction = null) => (
    <>
      <DraftBoardMatrix
        headerAction={headerAction}
        teams={teams}
        picks={picks}
        onTheClock={onTheClock}
        draftRounds={rounds}
        onOpenQuickView={setQuickViewId}
      />
      <PickHistory
        picks={picks}
        slotTags={rosterView ? rosterView.slotTags : null}
        onOpenQuickView={setQuickViewId}
        // A completed draft's record is what the page is for, so it opens
        // read rather than folded away.
        defaultExpanded={isComplete}
      />
    </>
  );

  // On a wide container the LEFT pane holds Players or Board; `view` chooses
  // which, and anything that is not the Board is Players (the working pool a
  // manager drafts from is the sensible default the room opens on). Chat and
  // the rail have panes of their own on a wide container, so a 'chat' or
  // 'draft' `view` inherited from a narrow session still leaves the Players
  // pool on the left here rather than an empty column.
  const leftPane = view === 'board' ? 'board' : 'players';

  // The one place a manager's own view choice is recorded, shared by the wide
  // left-pane toggle and the narrow tab bar so the two controls cannot drift.
  // Marking the choice is what stops the completed-draft default (above) from
  // relocating them afterwards.
  const chooseView = (next) => {
    viewChosenRef.current = true;
    setView(next);
  };

  // The wide layout's one pane switch. It is handed to whichever left-panel
  // Paper is visible so the control belongs to that container and all three
  // workspace columns start on the same top edge. Narrow layouts keep their
  // four-tab navigation and never receive this control.
  const leftPaneToggle = (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={leftPane}
      onChange={(e, next) => {
        if (!next) return;
        chooseView(next);
      }}
      aria-label="Players or Board"
      sx={{ '& .MuiToggleButtonGroup-grouped': { borderRadius: 0 } }}
    >
      <ToggleButton value="players" sx={PS_SEGMENT_SX}>Players</ToggleButton>
      <ToggleButton value="board" sx={PS_SEGMENT_SX}>Board</ToggleButton>
    </ToggleButtonGroup>
  );

  // The four narrow tabs, in the Chat/Players/Board/Draft order acceptance
  // criterion 2 names, with Chat first so it is the tab the room opens on.
  // Built from DRAFT_VIEWS so their order and the valid-view guard cannot drift;
  // every view's label is just its capitalized name.
  const tabDefs = DRAFT_VIEWS.map((value) => ({
    value,
    label: value[0].toUpperCase() + value.slice(1),
  }));

  // The three side-by-side panes of a wide container (#444 acceptance
  // criterion 1): Players/Board on the left, the largest Chat/activity feed in
  // the centre, and the status-dependent rail on the right. Each is its own
  // named, focusable, bounded scrolling region so the panes scroll
  // independently and the shell itself never scrolls (the On the clock banner
  // and chrome above them stay put). The left pane's name follows its current
  // content; the pool and the board matrix each carry their own inner region
  // (Available Players / Draft Board), so the left column is a plain scroll box
  // rather than a second landmark around them.
  const panesLayout = (
    // {...regionFocus} tracks focus across the whole three-pane region so the
    // flip to tabs can hand it back deliberately (#525); the chrome and tabs
    // above sit outside this wrapper and are never moved.
    <Box
      {...regionFocus}
      data-testid="draft-workspace"
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 59fr) minmax(0, 25fr) minmax(0, 16fr)',
        gridTemplateRows: 'minmax(0, 1fr)',
        // 12px, not 16: each pane's rule Frame spends 2px a side, and the pool's fit
        // check (draft-board.spec.ts, #119) has no slack to give back.
        gap: 1.5,
        flex: '1 1 auto',
        height: '100%',
        minHeight: 0,
      }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, height: '100%' }}>
        <Frame tier="rule" component="div" sx={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {leftPane === 'board' ? (
            <Box sx={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>{boardWithHistory(leftPaneToggle)}</Box>
          ) : (
            <PlayerPoolTable {...playerPoolProps} headerAction={leftPaneToggle} />
          )}
        </Frame>
      </Box>
      <Frame tier="rule" component="div" sx={{ minWidth: 0, minHeight: 0, height: '100%' }}>
      <Box
        component="section"
        // "Chat", not "League chat", on purpose: this pane wraps the League
        // Chat region that ChatConversation names, and a name containing
        // "League chat" would collide with it under substring accessible-name
        // matching, leaving two regions a "League Chat" query cannot tell apart.
        aria-label="Chat and Draft activity"
        sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, height: '100%', overflow: 'hidden' }}
      >
        {chatFeed}
      </Box>
      </Frame>
      <Frame tier="rule" component="div" sx={{ minWidth: 0, minHeight: 0, height: '100%' }}>
      <Box
        component="section"
        aria-label="Draft rail"
        tabIndex={0}
        sx={{ minWidth: 0, minHeight: 0, height: '100%', overflowY: 'auto' }}
      >
        <DraftRail {...draftRailProps} queueStickyTop={8} queueMaxHeight="45vh" />
      </Box>
      </Frame>
    </Box>
  );

  // A narrow container shows one region at a time behind the tabs. Chat is a
  // tab of its own here (selected first), the pool switches to its card list,
  // and the rail is plain page-scrolling content rather than a bounded region.
  const narrowRegion = view === 'chat'
    ? chatFeed
    : view === 'players'
      ? <PlayerPoolTable {...playerPoolProps} isMobile />
      : view === 'board'
        ? boardWithHistory()
        : <DraftRail {...draftRailProps} />;

  return (
    <DraftRoomAssistantProvider
      active={league?.draft_status === 'active'}
      lastPick={lastPick}
      isMyTurn={isMyTurn}
      poolSelection={poolSelection}
      poolRows={availablePlayers}
      queue={queue}
      teamCount={teams.length}
      viewerTeamId={viewerTeamId}
      myPicks={rosterView ? rosterView.picks : []}
      rosterSlots={rosterSlots}
      draftRounds={rounds}
      // leagues.current_pick is already 0-based (draft.service.js), so the pick
      // on the clock is current_pick + 1 in the room's 1-based numbering.
      currentPickNumber={(Number(league?.current_pick) || 0) + 1}
    >
    <Container
      component="section"
      id={DRAFT_MAIN_ID}
      ref={layoutRef}
      tabIndex={-1}
      aria-labelledby={DRAFT_H1_ID}
      maxWidth="xl"
      className="ps-root"
      sx={{
        ...psRootSx,
        py: isNarrow ? 4 : 2,
        // Wide-container viewport-height shell (#444 acceptance criterion 1,
        // carried over from #122): the chrome keeps its natural size
        // (flexShrink: 0) and only the pane region grows to fill what's left,
        // so the three panes scroll independently and nothing here scrolls the
        // page. On a narrow container this is a plain block and the page
        // scrolls as the single-region acceptance criterion asks. The switch
        // is the measured container width, not a window breakpoint.
        ...(isNarrow ? {} : {
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          minHeight: 0,
          overflow: 'hidden',
        }),
      }}
    >
      <Box sx={{ flexShrink: 0 }}>
        {/* The Draft room's one readiness announcement (issue #164). It lives
            here, in the chrome every tab renders, rather than in the rail:
            below the medium breakpoint only the active tab's region is
            mounted, so a live region inside the rail was destroyed and
            rebuilt on every tab switch and stopped being a region assistive
            technology was observing. Visually hidden - the rail still shows
            the same sentence to sighted managers, without a live region of
            its own. */}
        <ReadinessAnnouncer
          teams={teams}
          viewerTeamId={viewerTeamId}
          draftStatus={league?.draft_status}
        />
        {/* The Draft room's room-level Pick announcer (#513). It lives here, in
            the chrome every tab renders, so a committed Pick is announced on the
            Players, Board and Draft tabs too - not only while Chat is mounted -
            and once, since the Chat-scoped feed announcer no longer speaks Picks
            (FeedAnnouncer.jsx). Fed by the live-only onPickLanded seam, so
            initial history and reconnect snapshots are never replayed. Visually
            hidden; the visible board already shows the Pick to sighted managers. */}
        <PickAnnouncer pick={lastPick} />
        {/* The Draft room's room-level stall announcer (#648). It lives here in
            the chrome every tab renders, beside the Pick announcer, so a
            nothing-draftable stall (#602) is heard on the Players, Board and
            Draft tabs too - not only while Chat is mounted - which is where a
            narrow-container manager actually sits when drafting. Fed by the
            live-only draft:activity seam (lastStallActivity), so the opening backlog and
            reconnect snapshots are never replayed as a live freeze. Its own
            region, distinct from the feed announcer's, so a stall never overwrites
            an unread chat announcement. It takes no viewer identity - a stall is
            addressed to whoever can resolve it. It CLEARS when the stuck state
            ends (resume/reset/complete), so stale "stuck" text does not linger in
            the accessibility tree for the life of the room (#653). Visually hidden;
            the banner and the feed's stuck-state line already show it to sighted
            managers. */}
        <StallAnnouncer stall={lastStallActivity} />
        {/* The Draft assistant's one polite region (#787 ruling item 4). It
            lives here in the chrome every tab renders, beside the Pick and
            stall announcers, so the assistant is heard on the Players, Board and
            Draft tabs alike - not only where the rail panel is mounted. The
            provider owns its text and clears it on toggle-off; a selection line
            never reaches it. Visually hidden; the rail panel and banner line
            show the same lines to sighted managers. */}
        <DraftRoomAssistantRegion />
        {/* The Draft room's membership-loss announcer (#534 a11y finding 3). It
            lives here in the chrome, like the two above, so a narrow-container
            Chat -> Players -> Chat tab switch never unmounts it: the persistent
            non-member surface is not a live region (role="presentation",
            following #519), so this speaks the loss ONCE and politely on the
            membership edge rather than re-asserting it on every remount. */}
        <DraftChatMembershipAnnouncer membership={membership} />
        <LeagueBreadcrumb />
        {(error || socketError) && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error || socketError}
          </Alert>
        )}
        {draftComplete && (
          // role="presentation" strips MUI Alert's default role="alert" (an
          // ASSERTIVE live region) so this success banner stays VISIBLE and in
          // document order but never speaks (#519). The final Pick is announced
          // once, politely, by PickAnnouncer above - its text now carries
          // ". Draft complete." on the completing Pick (PickAnnouncer.jsx) -
          // so this Alert must not compete with it, as an assertive OR a polite
          // live region. Scope is this completion Alert ALONE: the error Alert
          // just above keeps its assertive default, which is correct for errors.
          <Alert
            severity="success"
            sx={{ mb: 2 }}
            role="presentation"
            data-testid="draft-complete-alert"
          >
            Draft complete!
          </Alert>
        )}

        <Box sx={{ mb: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Box>
              <Box component="p" sx={{ m: 0, mb: 0.5, fontSize: '15px', fontWeight: 600, color: 'var(--ps-dim)' }}>
                Draft room
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 16px' }}>
                <PixelHeading id={DRAFT_H1_ID} level={1}>
                  {league?.name || 'Draft Board'}
                </PixelHeading>
                {league?.draft_status === 'active' && <LiveChip />}
              </Box>
            </Box>
            {isCommissioner && (league?.draft_status === 'pending' || league?.draft_status === 'active') && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {league?.draft_status === 'pending' && (
                  <DraftStartControl
                    teamCount={teams.length}
                    minimumTeams={minimumTeams}
                    auctionUnavailable={auctionUnavailable}
                    market={leagueDetail?.market}
                    // A device copy's market is last visit's, so Start waits for the answer (ADR 0074).
                    disabled={leagueFromDevice}
                    onStart={admin.handleStartDraft}
                    ready={!!teams.find((team) => team.teamId === viewerTeamId)?.draft_ready}
                  />
                )}
                <Tooltip title="Draft settings">
                  <IconButton aria-label="Draft settings" onClick={() => setSettingsOpen(true)} sx={MIN_TOUCH_TARGET_SX}>
                    <SettingsIcon />
                  </IconButton>
                </Tooltip>
              </Box>
            )}
          </Box>
          <DraftStatusBar
            league={league}
            onTheClock={onTheClock}
            reconnecting={reconnecting}
            soundOn={soundOn}
            toggleSound={toggleSound}
            isCommissioner={isCommissioner}
            onRandomizeOrder={admin.handleRandomizeOrder}
            pendingSchedule={league?.draft_status === 'pending' && league?.draft_date ? (
              <Countdown
                variant="inline"
                date={league.draft_date}
                timeZone={league.draft_timezone}
                leagueId={league.id}
                leagueName={league.name}
              />
            ) : null}
            onClockAlertOpen={onClockAlertOpen}
            onCloseOnClockAlert={dismissOnClockAlert}
            assistantToggle={league?.draft_status === 'active' ? <DraftRoomAssistantToggle /> : null}
          />
          {isCommissioner && league?.draft_status === 'active' && (
            <DraftDayControls
              league={league}
              picks={picks}
              onTogglePause={admin.handleTogglePause}
              onCorrect={admin.handleCorrectPick}
              onReset={admin.handleResetDraft}
              onGetShareLink={admin.handleGetShareLink}
            />
          )}
          {isCommissioner && (
            <DraftSettingsPanel
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              pickTimeSeconds={admin.pickTimeSeconds}
              onPickTimeSecondsChange={admin.setPickTimeSeconds}
              autodraftDelaySeconds={admin.autodraftDelaySeconds}
              onAutodraftDelaySecondsChange={admin.setAutodraftDelaySeconds}
              onSubmit={async (e) => {
                await admin.handleSaveDraftSettings(e);
                setSettingsOpen(false);
              }}
              saving={admin.settingsSaving}
              leagueId={leagueId}
              draftStatus={league?.draft_status}
            />
          )}
        </Box>

      </Box>

      {/* NOT inside either flexShrink wrapper Box above/below, on purpose:
          sticky positioning is bounded by its containing block, and that
          block is whichever ancestor box actually renders it - a wrapper
          added only for flex-shrink bookkeeping still counts, and one sized
          to just the header chrome would cap LiveDraftBanner's "stuck" travel
          at that short height, releasing it almost as soon as the page
          scrolls at all. It needs a containing block that spans the whole
          scrollable page - this Container itself - so it stays pinned while
          mobile's single page-scroll region scrolls underneath it. On
          desktop nothing above it ever scrolls (issue 122's non-scrolling
          shell), so the banner just sits in place - visible on every tab,
          satisfying acceptance criterion 5 for mobile and trivially for
          desktop. */}
      {/* committedPickCount is the turn identity the banner's status region
          announces on (#819): it advances by one on every live `draft:picked`
          (the reducer does picks: [pick, ...state.picks]), unlike
          league.current_pick, which only moves on a draft:state snapshot and so
          is stale across live picks. It still differs across a snake turnaround,
          so a repeat turn is heard. */}
      <LiveDraftBanner
        league={league}
        onTheClock={onTheClock}
        isMyTurn={isMyTurn}
        committedPickCount={picks.length}
      />

      {/* Tabs are a narrow-container affordance only: a wide container shows the
          three panes at once, so it needs no tab bar (and #444 forbids a
          permanent old-layout switch). The tabs drive `view` directly across
          all four values Chat/Players/Board/Draft. */}
      {isNarrow && (
        <Box sx={{ flexShrink: 0 }}>
          <Tabs
            value={view}
            onChange={(e, next) => chooseView(next)}
            aria-label="Draft view"
            sx={{ mb: 3, '& .MuiTabs-indicator': { display: 'none' }, '& .MuiTabs-flexContainer': { gap: '8px' } }}
          >
            {tabDefs.map((tab) => (
              <Tab
                key={tab.value}
                label={tab.label}
                value={tab.value}
                id={draftTabId(tab.value)}
                // Only the selected tab's panel is rendered (one region at a time
                // on a narrow container, #444), so only the selected tab may point
                // aria-controls at a panel that exists; the others would dangle.
                aria-controls={tab.value === view ? draftTabPanelId(tab.value) : undefined}
                sx={PS_SEGMENT_SX}
              />
            ))}
          </Tabs>
        </Box>
      )}

      {/* On a narrow container the single visible region is the selected tab's
          panel (#445 AC1): role="tabpanel", named by its Tab (aria-labelledby)
          and pointed at by that Tab's aria-controls, and focusable (tabIndex 0)
          so the standard tabs keyboard flow reaches it - selecting a tab keeps
          focus on the tab, and one Tab press moves into the panel. On a wide
          container there are no tabs; the three panes are each their own named
          region (panesLayout) and no tabpanel wraps them. */}
      {isNarrow ? (
        <Frame
          {...regionFocus}
          tier="rule"
          component="div"
          role="tabpanel"
          id={draftTabPanelId(view)}
          labelledBy={draftTabId(view)}
          tabIndex={0}
        >
          {narrowRegion}
        </Frame>
      ) : panesLayout}

      <PlayerDecisionCard
        open={quickViewId != null}
        onClose={() => setQuickViewId(null)}
        entry={quickViewEntry}
        leagueId={Number(leagueId)}
        // #1515 (T19): every field the draft action bar, its pool tiles and
        // its prev/next need now rides inside the built context - no loose
        // prop stays beside it.
        context={draft({
          draftedBy: quickViewDraftedBy,
          adp: quickViewAdp,
          canDraft: !!quickViewAvail && !quickViewDraftedBy && pickState.canManualPick,
          draftUnavailableReason: pickState.pickUnavailable ? pickState.explanation : null,
          queued: queue.some((p) => p.id === quickViewId),
          onDraft: () => quickViewAvail && requestDraftPlayer(quickViewAvail.id),
          onQueue: () => quickViewAvail && handleQueuePlayer(quickViewAvail),
          playerIds: availablePlayers.map((p) => p.id),
          onNavigate: setQuickViewId,
        })}
      />

      <DraftPickConfirmDialog
        open={pendingPick != null}
        playerName={pendingPick?.name}
        onConfirm={confirmDraftPlayer}
        onCancel={cancelDraftPlayer}
      />
    </Container>
    </DraftRoomAssistantProvider>
  );
}

export default DraftBoard;
