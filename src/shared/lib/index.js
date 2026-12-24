/**
 * Public surface of the `shared/lib` kit (ADR 0020, amendment #669): the League
 * Dashboard's shared non-presentational layer. Widgets import from this index,
 * never from the module files directly. This is a bottom layer of the FSD
 * island, a sibling of `shared/ui`, and depends on nothing above it.
 */
export { useEndpoint } from './useEndpoint';
export { subscribeToScoreFeed } from './scoreFeed';
// The live score delta rule (#3185): the Roster entity and the Matchup entity read it from here.
export { deltasFor, playsFromScoreEvent } from './scoreDeltas';
export { lazyWithReload, loadWithReload } from './lazyWithReload';
// The League Dashboard commissioner strip and the commissioner-console page
// (ADR 0034) both read this one derivation off the league payload.
export { commissionerFacts } from './commissionerFacts';
export {
  URGENT_SECONDS,
  OVERDUE_AFTER_MS,
  deriveOnTheClock,
  remainingSeconds,
  isUrgent,
  isTeamOnTheClock,
  formatRemaining,
} from './onTheClock';
// Matchup display contracts (#1120, ADR 0031). The win probability arithmetic
// moved into entities/matchup (#2142): a surface reads it off matchupBoard.
export { formatInstant, formatKickoff } from './instantFormat';
export { timeUntil, useNow } from './timeUntil';
export { formatTimeSince } from './formatTimeSince';
export { finite, formatPoints } from './numeric';
// Avatar-initials fallback (#1146, ADR 0031's component amendment), promoted
// alongside TeamAvatar in `shared/ui` once both crossed the second-island-
// consumer threshold.
export { initialsFor } from './initials';
// The roster-slots parse (#1165, ADR 0031's second-island-consumer clause),
// promoted once quick-actions, my-team-summary and the Matchup page each
// carried their own parse-and-tolerate body for `league.roster_slots`.
export { parseRosterSlots } from './rosterSlots';
// The Unavailable reason -> label map (#1208), for callers that hold only a
// reason string; a whole Roster entry reads its label from entities/roster.
export { reasonLabel } from './reasonLabel';
// The starter game-state marker map (#2010), promoted once the Standard
// Starters table and the Scoreboard Lineups card both drew it.
export { starterStateView } from './starterState';
export { startVerdictReason, isStartVerdictUnavailable } from './startVerdict';
export { hasNoHistory, projectionLabel, NO_HISTORY_LABEL, NO_PRACTICE_LABEL, BACKUP_LABEL } from './projectionLabel';
export { VOLATILITY_LABELS } from './volatilityLabels';
// Touch-target sizing, Team identity, league type, NFL team colors, league
// phase and lineup-attention (#1272, ADR 0031's second-island-consumer
// threshold, ruling R2): each of these six had already picked up a second
// island slice consumer at `integration` on 2026-09-11 and nobody had
// promoted them yet. A full move, no shim left at the old `src/lib` paths;
// a legacy (non-island) caller imports the concrete module file instead of
// this index, the same split `TeamAvatar` established.
export { MIN_TOUCH_TARGET_SX } from './a11y';
export {
  TEAM_IDENTITY_FIELDS,
  FORMER_MANAGER_LABEL,
  teamNameLabel,
  teamRowKey,
  feedEntryKey,
  isLeagueCreator,
} from './teamIdentity';
export {
  LEAGUE_TYPE,
  LEAGUE_TYPE_OPTIONS,
  leagueTypeOf,
  isPickemOnly,
  shortLeagueTypeLabel,
  FANTASY_MAX_TEAMS,
  PICKEM_MAX_TEAMS,
  MIN_TEAMS,
  isPickemOnlyType,
  includesPickem,
  includesFantasy,
  capForType,
  clampTeamCount,
  isValidTeamCount,
  leagueTypePayload,
} from './leagueType';
export {
  FIELD_GREEN,
  FALLBACK_KIT,
  NFL_TEAM_COLORS,
  hexToRgb,
  colorDistance,
  CONTRAST_THRESHOLD,
  getTeamKit,
  getSpriteColors,
  getNameColors,
} from './nflTeamColors';
export {
  LEAGUE_PHASE,
  deriveLeaguePhase,
  JOIN_REFUSAL_REASON,
  joinability,
  REMOVE_REFUSAL_REASON,
  REMOVE_REFUSAL_MESSAGES,
  removability,
  removeRefusalMessage,
  DRAFT_FROZEN_SETTING_KEYS,
  frozenSettingKeys,
  draftSettingsFrozen,
  isSeasonLive,
  LEAGUE_PHASE_META,
  rosterActionForPhase,
} from './leaguePhase';
export { lineupAttention } from './lineupAttention';
// English ordinal for a rank number (#1272 Addendum, ADR 0031): the third
// private copy (pickem-standings, #1296) joined the my-team-summary widget's
// copy and matchup-hero's inline export, past the precedent TeamAvatar and
// initialsFor were promoted at (their second island consumer).
export { ordinal } from './ordinal';
// Bye cluster computation (CONTEXT.md, Bye cluster; #1239, ADR 0031's
// second-island-consumer threshold): born here rather than below the
// island because it is domain-meaningful and the bye-cluster widget's grid
// and the Lineup page (for the summary strip's attention chip) both need
// it from the moment it exists.
export { computeByeClusters, worstByeCluster } from './byeClusters';
// The monogram ink rule (#1301, ADR 0031's second-island-consumer clause):
// white or black on a `kit.jersey` fill, whichever clears WCAG 4.5:1 against
// that specific external brand color. Promoted from
// `features/pick-winner/lib/monogramInk` once lineup-ledger and
// player-decision-card (#1317) joined pick-winner as consumers.
export { monogramInk } from './monogramInk';
// Worst-weekly-projection-first roster sort (#1307, ADR 0031's 2026-09-11
// amendment #1269): promoted once `features/add-player` and
// `features/claim-player` both needed WaiverWire's original claim-dialog
// drop-pick sort - the second-island-consumer threshold every promotion
// above it crossed the same way.
export { sortRosterForDrop } from './rosterDrop';
// The "roster is full" predicate the drop-pick gate reads (#1307): its
// third verbatim copy (PlayerManagement's row-level Claim gate) joined
// `features/add-player` and `features/claim-player`, the same threshold
// sortRosterForDrop above crossed.
export { isRosterAtCapacity } from './rosterCapacity';
// The position-menu chip derivation (#1419/#1420): one starting-slot-keyed
// chip per distinct roster template key, canonical order, group chips for
// DL/LB/DB. Promoted out of PlayerManagement.jsx once the Draft room's pool
// table (#1420) needed the identical derivation - "no third copy" of the
// chip vocabulary or position-group table.
export { chipsForRosterSlots } from './positionChips';
// The chiptune synth (#1747, #1814): the Postgame cutscene's `sfx` imports it
// from here like every other island consumer (#1815). `fakeAudioContext` is
// test support and stays out of this index.
export { createChiptune, MAX_MASTER_GAIN } from './chiptune';
// The focus hand-off (CONTEXT.md, Focus hand-off; #2897, #2906): the Lineup page hands focus over through it.
export { useFocusHandOff } from './focusHandOff';
// The playoff round name (#3621): the Bracket screen and the playoff look both name rounds from it.
export { roundName } from './playoffRound';
