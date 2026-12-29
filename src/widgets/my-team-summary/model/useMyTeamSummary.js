import {
  parseRosterSlots, isPickemOnly, lineupAttention, ordinal, deriveLeaguePhase, LEAGUE_PHASE,
} from '../../../shared/lib';
import { useLeague } from '../../../hooks/useLeague';
import { useResource } from '../../../hooks/useResource';
import { useLeagueStandings, findTeamStanding } from '../../../entities/standings';
// `DEFAULT_ROSTER_SLOTS` (#1502) reads from the Roster template entity
// directly (its public index, ADR 0029) rather than from `lib/draftSim/
// templates.js`'s re-export of the same value - this widget already reads
// `useTeamLineup` off the same index, so this is one import, not a new edge.
import { useTeamLineup, DEFAULT_ROSTER_SLOTS, isQuestionable, unavailable } from '../../../entities/roster';
import { draftRosterSize } from '../../../lib/rosterShape';

/**
 * Data model for the my-team summary widget (League Dashboard hero-left,
 * ticket #639, extended by #1101's starters section). The widget owns its own
 * reads; this hook is where they live so the UI stays a thin presenter.
 *
 * Five sources, each answering "which of these is me" by Team id against the
 * viewer's own team id (`viewerTeamId`), never an account identifier (#112,
 * CONTEXT.md team identity):
 *
 *   - Team identity comes from the shared league cache (useLeague / ADR 0004):
 *     the Team in `teams[]` whose id equals `viewerTeamId`. A repeat read here
 *     is served from the same cache the page shell already warmed, so it costs
 *     no extra request.
 *   - Record and current rank come from the STANDINGS ENTITY
 *     (src/entities/standings, #959), which owns the read and computes the
 *     Record once, so this card cannot disagree with the standings table or a
 *     matchup card about it. That read is the widget's SPINE: its loading state drives the card's
 *     skeletons and its failure drives the card's compact error, so a failed
 *     summary never touches the rest of the page. Standings is a SHARED-cache
 *     read (useStandings / ADR 0004): it is on the ADR 0059 read list and,
 *     since #641's standings-table landed on this same page, is read by more
 *     than one mount per navigation, so both admission conditions hold and the
 *     two readers dedupe onto one request. It is keyed by the league's current
 *     week, so a week advance is a fresh read for both.
 *   - Power-rankings is a cached read (useResource, ADR 0004) under the key the
 *     Power Rankings page keeps, so the two share one copy. Its only reader on
 *     this page is this widget's projected-finish tile.
 *   - Draft grade and roster value come from the league draft-grades read. When
 *     it 404s (grades not generated yet) both tiles are absent (#1979 L13),
 *     rather than erroring the card or showing a dash. Before the draft is over
 *     neither read is made (#3294), and both tiles are absent too.
 *   - Projected finish, playoff odds and rank movement are all one plain read of
 *     the power-rankings endpoint (see the one-mount trigger above). It 404s
 *     until first computed; until then those tiles are simply absent, not
 *     placeholders. Like the grade, it is not read before the draft is over.
 *   - The waiver/roster tile reads the league row and the viewer's own `teams[]`
 *     entry, both already in the league cache above, so it costs no request.
 *   - The starters section reads the ROSTER ENTITY's lineup
 *     (src/entities/roster, `useTeamLineup`, #1101), on the null week (the
 *     current week's entry; a week advance re-reads it through invalidateLineups).
 *     It is a shared cached read
 *     (ADR 0004): quick-actions mounts the same one, and the two share a
 *     single request. It is skipped entirely for a pick'em-only viewer, who has no roster to read: `useTeamLineup`'s own
 *     null-leagueId contract means the request never fires. The section is
 *     independent of the card's SPINE (standings): a slow or failed lineup
 *     read never blocks or errors the tiles above it, and a slow standings
 *     read never blocks the starters section either.
 */

// Both reads below are cached (useResource, ADR 0004) and every failure is one 'error' state here, because the widget
// degrades the same way whether a read 404s or 500s (a missing grade is an absent tile either way, a missing projection
// an absent tile either way). The response status is not carried, so a later reader should not wire it in expecting it
// to matter. With `persist` (ADR 0074) each read paints its device copy while its request is out.

const findById = (rows, teamId) =>
  (Array.isArray(rows) ? rows.find((row) => row && row.teamId === teamId) : null) || null;

// A finite number, or null when the field is absent. Every optional numeric
// below goes through this for the same reason `rawRosterValue` does: an absent
// column coerces to 0, and a 0 in one of these tiles ("0/100 FAAB", "held its
// place") reads as a fact rather than as a gap.
const numberOrNull = (raw) => {
  if (raw == null) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

/**
 * The fourth tile's fact: the league's waiver currency when it runs FAAB, and
 * otherwise how full the roster is. Both pairs are already on the league-detail
 * payload (league.router.js: `leagues.*` carries waiver_type/faab_budget/
 * roster_limit, the teams[] select carries faab_remaining and a COUNTed
 * roster_count), so this is a reshape of cached data, not a read.
 *
 * Null when either half of the pair is missing, because "24 of nothing" is not
 * a fact worth a tile; the tile is then simply absent, the way the projection
 * tile is.
 */
function capacityFact(league, team) {
  if (!league || !team) return null;
  if (league.waiver_type === 'faab') {
    const have = numberOrNull(team.faab_remaining);
    const cap = numberOrNull(league.faab_budget);
    if (have == null || cap == null) return null;
    return { label: 'FAAB left', text: `${have}/${cap}` };
  }
  return rosterFact(league, team);
}

/**
 * "18/19 + 1 IR": the roster spots (the draft roster size, roster_limit
 * minus the IR slots) and how many of them are taken, with the IR slots named
 * beside them rather than folded into one IR-inclusive total (#1475; the
 * owner's wording: "19 roster spots plus 1 IR"). A player in a VALID stash
 * takes no roster spot - that is the spot the stash earns - so the count of
 * taken spots is roster_count minus the spots the team's capacity says its
 * stashes earned (league.router.js publishes roster_capacity beside
 * roster_count; capacity minus the draft roster size is exactly that number).
 * A player in an invalid stash earns nothing and so still takes a roster
 * spot, which is why "18/19" and "capacity 19" agree for a team with a
 * questionable player sitting in IR. Without roster_capacity on the payload
 * every rostered player counts, which is right whenever nothing is stashed.
 */
function rosterFact(league, team) {
  const have = numberOrNull(team.roster_count);
  const spots = numberOrNull(league.roster_limit) == null ? null : draftRosterSize(league);
  if (have == null || spots == null) return null;
  const capacity = numberOrNull(team.roster_capacity);
  const earnedByStash = capacity == null ? 0 : Math.max(0, capacity - spots);
  const irSlots = Math.max(0, numberOrNull(league.ir_slots) ?? 0);
  const text = `${have - earnedByStash}/${spots}${irSlots > 0 ? ` + ${irSlots} IR` : ''}`;
  return { label: 'Roster', text };
}

// The starters section (#1101) shows this many rows before folding the rest
// into the "and N more" note.
const STARTERS_SHOWN = 5;

/**
 * The league's starting-slot config, parsed defensively (`roster_slots` rides
 * on the league row as jsonb - server/routes/league.router.js - so it
 * normally arrives already parsed; a string is tolerated the same way the
 * quick-actions widget's own `rosterSlotsOf` tolerates one, useQuickActions.js)
 * via shared/lib's `parseRosterSlots` (#1165), then resolved exactly the way
 * `server/services/decision.service.js:141` resolves the identical
 * absent-config case: `rosterSlots && length > 0 ? rosterSlots :
 * DEFAULT_ROSTER_SLOTS`, never an empty array.
 *
 * This matters beyond a friendlier guess: `totalSlots` is this array's summed
 * `count`, and it is the footer's DENOMINATOR ("Lineup set/incomplete ·
 * <filled> of <this>"). An empty-array default would make `totalSlots` 0, and
 * since "set" is `filled >= totalSlots`, ANY filled count - including a
 * missing-config league nobody has actually set up - clears `9 >= 0` and
 * paints the reassuring "Lineup set" claim with its check mark. A degraded
 * default must never land on the reassuring end of a claim (#1101 formal
 * review, f2), so this falls back to the real 9-slot standard shape instead.
 */
function resolvedRosterSlots(league) {
  const slots = parseRosterSlots(league?.roster_slots);
  return slots.length > 0 ? slots : DEFAULT_ROSTER_SLOTS;
}

/**
 * The order My team shows its starters (the owner's ruling, #2972): Unavailable
 * first (Out, IR, on bye, no team, practice squad), then Questionable and
 * Doubtful, then the rest, each group in the league's slot order. The wire
 * sends starters in position-then-name order, so the slot comes from the same
 * config the footer reads; a slot that config does not name sorts after every
 * named one. Ties keep lineup.starters' order (Array sort is stable). Sorts a
 * copy: lineupModel's `starters` stays the answer every other reader gets.
 */
function orderedStarters(lineup, league) {
  const slotKeys = resolvedRosterSlots(league).map((s) => String(s.key));
  const group = (s) => {
    if (unavailable({ availability: lineup.availabilityByPlayerId.get(s.playerId) })) return 0;
    return isQuestionable(s) ? 1 : 2;
  };
  const slot = (s) => {
    const i = slotKeys.indexOf(String(s.slot));
    return i < 0 ? slotKeys.length : i;
  };
  return [...lineup.starters].sort((a, b) => group(a) - group(b) || slot(a) - slot(b));
}

// A cached read as this widget reads it. A null key never requests and reads as 'loading', as an idle read always did. A
// device copy (persist, ADR 0074) is the answer while its request is out, so it reads as 'ready'.
function readStatus(read, key, persist) {
  if (key == null) return 'loading';
  if (read.error) return 'error';
  return read.loading && !(persist && read.data != null) ? 'loading' : 'ready';
}

export function useMyTeamSummary(leagueId, lineupProblem, { persist } = {}) {
  const { league, teams, viewerTeamId } = useLeague(leagueId, { persist });

  // Standings through the entity, which reads the same shared week-keyed cache
  // entry, so the standings-table widget beside this one still issues one
  // request between them (ADR 0004). The week is the caller's to supply (#942
  // ruling R4: no League entity slice), and `status` is the same three spine
  // states the card reads. Held until the league row is on hand: a read keyed without its week would fetch twice (ADR 0074).
  const { status: standingsStatus, rows: standingRows, refetch } = useLeagueStandings(
    league ? leagueId : null,
    league?.current_week,
    { persist },
  );

  // Neither read has an answer before the draft is over (#3294), so neither is asked for then, and a League row
  // not yet loaded asks for neither either.
  const phase = league ? deriveLeaguePhase(league) : null;
  const draftOver = phase != null && phase !== LEAGUE_PHASE.PRE_DRAFT && phase !== LEAGUE_PHASE.DRAFTING;
  const gradesKey = leagueId != null && draftOver ? ['draft-grades', leagueId] : null;
  const rankingsKey = leagueId != null && draftOver ? ['power-rankings', leagueId] : null;
  const gradesRead = useResource(gradesKey, `/api/league/${leagueId}/draft-grades`, { persist });
  const rankingsRead = useResource(rankingsKey, `/api/scoring/league/${leagueId}/power-rankings`, { persist });
  const grades = { status: readStatus(gradesRead, gradesKey, persist), data: gradesRead.data };
  const rankings = { status: readStatus(rankingsRead, rankingsKey, persist), data: rankingsRead.data };

  const viewerTeam =
    viewerTeamId != null && Array.isArray(teams)
      ? teams.find((t) => t && t.teamId === viewerTeamId) || null
      : null;

  // `teamName` is the canonical Team-identity field on every league-shared
  // contract (teamIdentity.js: teamId + teamName, camelCase, enforced by
  // TEAM_IDENTITY_FIELDS); the avatar rides as the raw snake_case columns the
  // league-detail route serializes (avatar_url / avatar_static_url).
  const identity = viewerTeam
    ? {
        name: viewerTeam.teamName,
        avatarUrl: viewerTeam.avatar_url ?? null,
        avatarStaticUrl: viewerTeam.avatar_static_url ?? null,
      }
    : null;

  // Record + current rank: only once games have been played (preseason omits
  // the line entirely). Reads from the standings spine, so it is null until the
  // spine is ready.
  let record = null;
  // The season's points for and against, from the same standing; absent before a game is played.
  let points = null;
  if (standingsStatus === 'ready') {
    // The Record arrives FORMATTED from the entity and the rank is the server's
    // own, both off one Team standing; nothing here re-derives either.
    const standing = findTeamStanding(standingRows, viewerTeamId);
    if (standing && standing.gamesPlayed > 0) {
      const rank = ordinal(standing.rank);
      record = { text: standing.record, rankText: rank ? rank.toString() : null };
      points = { pf: standing.pointsFor.toFixed(1), pa: standing.pointsAgainst.toFixed(1) };
    }
  }

  // Draft grade + roster value share the one draft-grades read. A 404 (or any
  // failure, or a ready read with no row for the viewer) hides both tiles;
  // a null grade/value hides just that tile.
  const gradeRow = grades.status === 'ready' ? findById(grades.data?.grades, viewerTeamId) : null;
  // Before the draft is over no read is made (#3294); a null URL idles at 'loading' forever, so those tiles are
  // absent, not skeletons, and the card is not busy on them.
  const gradesUnavailable = !draftOver || grades.status === 'error' || (grades.status === 'ready' && !gradeRow);
  const gradesLoading = draftOver && grades.status === 'loading';
  const rawGrade = gradeRow && gradeRow.grade != null ? String(gradeRow.grade).trim() : '';
  // Null is the server's "no projection for this Team yet" (week 1 of a
  // season); Number(null) is 0, which would print a 0 that looks like data.
  const rawRosterValue = gradeRow && gradeRow.rosterValue != null ? Number(gradeRow.rosterValue) : NaN;
  const draftGrade = {
    loading: gradesLoading,
    unavailable: gradesUnavailable,
    letter: rawGrade || null,
    // The five real grades map to a legible grade-as-text token; anything else
    // (including a stray 'E', which has no token) falls back to ink.
    gradeKey: /^[ABCDF]$/i.test(rawGrade) ? rawGrade.toUpperCase() : null,
  };
  const rosterValue = {
    loading: gradesLoading,
    unavailable: gradesUnavailable,
    text: Number.isFinite(rawRosterValue) ? rawRosterValue.toLocaleString('en-US') : null,
  };

  // Projected finish, its movement, and playoff odds: all absent until the
  // power-rankings run exists and carries a row for the viewer. 404 / error /
  // loading all render no tile.
  let proj = null;
  let playoffOdds = null;
  if (rankings.status === 'ready') {
    const row = findById(rankings.data?.data?.rankings, viewerTeamId);
    const rank = row ? ordinal(Number(row.rank)) : null;
    if (rank) {
      // `change` is prevRank - rank (montecarlo.service.js withRankChange), so
      // positive means the Team moved UP the table. It is null when there is no
      // prior stored run, and null must stay null all the way to the UI: 0 is a
      // real value here ("held its place"), so a coercion would turn the first
      // run of a season into every Team claiming it held.
      //
      // shared/lib's ordinal() returns the plain "6th" string (#1272 Addendum);
      // the suffix is always its last two characters, so the split for the
      // de-emphasized-suffix render (MyTeamSummary's `proj.ordinal.suffix`)
      // happens here rather than asking the shared helper for two shapes.
      proj = {
        ordinal: { value: rank.slice(0, -2), suffix: rank.slice(-2) },
        change: numberOrNull(row.change),
      };
    }
    // The simulation stores odds as a 0-1 fraction rounded to three places
    // (montecarlo.service.js runSimulation), so the percentage is made here and
    // nowhere else.
    const odds = row ? numberOrNull(row.playoffOdds) : null;
    if (odds != null) playoffOdds = { percent: Math.round(odds * 100) };
  }

  // Starters section (#1101): the first five starters from entities/roster,
  // an "and N more · M questionable" note, and a lineup-completeness footer.
  // A pick'em-only viewer has no roster at all, so the lineup read never fires
  // for one (`useTeamLineup`'s null-leagueId contract) and the section never
  // mounts. `lineup.starters` already excludes bench, IR and spent rows
  // (lineupModel, CONTEXT.md's Lineup entry: a spent slot starts nobody
  // today), so this never re-derives the starter set with its own filter -
  // that is the tested red-tell (a re-derived filter is how the spent-slot
  // rule gets lost).
  const pickemOnly = isPickemOnly(league);
  // Lineups open once the draft is done: before it the roster is empty and every slot would read
  // empty, so no lineup is read and the card says so instead.
  const lineupsOpen = phase !== LEAGUE_PHASE.PRE_DRAFT && phase !== LEAGUE_PHASE.DRAFTING;
  // The current week (a null week): the entry the Lineup page keeps for it, so its saves show here. Withheld until
  // the league row is known, as the week used to withhold it.
  const { lineup, loading: lineupLoading, fromDevice: lineupFromDevice } = useTeamLineup(
    league && !pickemOnly && lineupsOpen && leagueId != null ? leagueId : null,
    null,
    { persist },
  );

  let starters = null;
  if (!pickemOnly) {
    if (!lineupsOpen) {
      starters = { status: 'closed', week: null };
    } else if (lineupLoading) {
      // The week is often already known (the league row landed before the
      // lineup read settles), so the loading header can still read "Starters
      // · Week N" instead of a bare "Starters".
      starters = { status: 'loading', week: league?.current_week ?? null };
    } else if (lineup) {
      const rosterSlots = resolvedRosterSlots(league);
      const totalSlots = rosterSlots.reduce((sum, s) => sum + (Number(s?.count) || 0), 0);
      // "Is this starting slot filled" is shared with the quick-actions widget
      // (src/shared/lib/lineupAttention.js) rather than answered a second way here:
      // that module's own docblock names two independently-derived answers to
      // exactly this question as the failure the extraction exists to prevent
      // (#1101 formal review, f1). Fed `lineup.entries`, not `lineup.starters`:
      // a spent row keeps its ORIGINAL starting slot as its `slot` key
      // (spentStartingSlots), and CONTEXT.md's Lineup entry rule is that a
      // spent slot is settled for the week and "no save ... may seat a
      // replacement beside it" - so it must count as FILLED here, the same
      // way `lineupModel` excludes it from `starters` without treating the
      // exclusion as a hole to fill. (`lineup.starters` alone would undercount
      // by one for every spent slot, which is exactly the false "Lineup
      // incomplete" this rule exists to stop.)
      //
      // Quick Actions' Set Lineup recommendation reads this SAME lineup
      // (`useTeamLineup`, one shared request), so the two cannot disagree about
      // a spent slot.
      const { emptyStarterSlots } = lineupAttention({
        rosterSlots,
        entries: lineup.entries.map((e) => ({ slot: e.slot })),
      });
      starters = {
        status: 'ready',
        // The lineup's own week heads the section, so a copy from before a week advance is headed with its own week (ADR 0074).
        week: lineup.week ?? league?.current_week ?? null,
        rows: orderedStarters(lineup, league).slice(0, STARTERS_SHOWN),
        moreCount: Math.max(0, lineup.starters.length - STARTERS_SHOWN),
        // Questionable-class only (Q and D, isQuestionable: the test the
        // Team summary chips use), so this note agrees with them. lineupModel's
        // own `questionable` counts Out and IR too and is left as the shared
        // model's answer; only this widget's note reads it differently.
        questionableCount: lineup.starters.filter(isQuestionable).length,
        filled: Math.max(0, totalSlots - emptyStarterSlots),
        totalSlots,
        // The check is a claim: while the lineup is a device copy, an answered "no problem" waits for the lineup (ADR 0074).
        lineupProblem: lineupFromDevice && lineupProblem === null ? undefined : lineupProblem,
        lineupHref: leagueId != null ? `/league/${leagueId}/lineup` : null,
      };
    }
    // A failed read (or one that resolved with no lineup at all) leaves
    // `starters` null: the section is simply absent, and the card's tiles
    // above are untouched since they come from an unrelated read.
  }

  return {
    league,
    identity,
    // The card's spine: 'loading' -> skeletons, 'error' -> compact error.
    spine: standingsStatus,
    record,
    points,
    teamCount: Array.isArray(teams) ? teams.length : 0,
    refetch,
    draftGrade,
    rosterValue,
    proj,
    playoffOdds,
    capacity: capacityFact(league, viewerTeam),
    starters,
  };
}

export default useMyTeamSummary;
