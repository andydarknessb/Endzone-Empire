/**
 * The one writer of `player_stats`, and the one place that decides what a Stat
 * line becomes (#1760, spec #1758). Every feed path (Live box, Final box,
 * nflverse week apply, nflverse snaps, nflverse correction) lands here, so:
 *
 *  - `storedStatLine({ source, fresh, prior })` is the pure policy. One
 *    ownership table over four sources says which stat keys each owns, whether
 *    it replaces the line or patches it, and whether it may create one.
 *  - `upsertPlayerStats` runs that policy and stores the result. The stored
 *    `fantasy_points` is always the default-rules score of the stored `stats`:
 *    the funnel computes it and never accepts one from the caller. A row whose
 *    points disagree with its stats can therefore only reach the table from
 *    outside the application, which is what playerStatsIntegrity.service scans
 *    for. A `box` write whose stored line already equals `prior` issues no
 *    statement (#2203).
 *
 * Sources:
 *  - `box`                 replace, may create. The Live box and the Final box.
 *  - `nflverse-correction` replace, may create. The Tue/Wed pass and the backfill.
 *  - `nflverse-week`       patch, creates only from a non-zero per-defender
 *                          yardage value. The finalization patch and the
 *                          current-week pass.
 *  - `nflverse-snaps`      patch, never creates.
 *
 * A replace-kind source is authoritative for the keys it owns (an owned key the
 * fresh line does not carry is removed) and carries every key it does not own
 * from the prior line, except a TD-length list longer than its TD count, which a
 * correction drops (TD_LENGTH_COUNTS). A patch-kind source writes its owned keys onto the prior
 * line and leaves the rest alone. Fresh keys a source does not own are ignored;
 * the cross-check tests (server/test/statKeyOwnership.test.js) fail when a
 * builder emits one, so a new key has to be added here on purpose.
 *
 * The key lists are hand-kept and this module stays a leaf, requiring only the
 * scoring rules: it cannot import the builders (nflverseSync requires the box
 * apply, which requires this), so the tests read the builders instead.
 *
 * `db` is a pool or a checked-out transaction client (ADR 0033); the funnel
 * issues at most one statement and owns no transaction of its own.
 */

// Per-player keys the Live box and the Final box produce (tank01BoxSource and
// espnBoxSource, zeros included) and the team-defense aggregate keys. The last
// two are return-yardage columns: kickReturnYards comes from both boxes (Tank01
// reads Kicking.kickReturnYds since #2200), idpInterceptionReturnYards is
// ESPN-only (the Tank01 box has no field for it) and is on BOX_KEEP_IF_ABSENT.
// idpFumbleRecovery is ESPN-only too since #2002 and kept the same way. Both
// boxes emit the three two-point keys only for a player who made one: the
// Final box reads them off Tank01's category objects (#2244), the ESPN Live
// box off the touchdown's Score summary line (#2252). twoPointReturn (#2790)
// is not one of those three: the ESPN Live box carries it for every box
// player, 0 included, and the Tank01 box alone omits it for a defender
// without a return.
const BOX_PLAYER_KEYS = [
  'passingYards', 'passingTDs', 'interceptions', 'rushingYards', 'rushingTDs',
  'receivingYards', 'receivingTDs', 'receptions', 'fumbles', 'fieldGoal', 'fieldGoalMissed',
  'extraPoint', 'extraPointMissed', 'returnTDs', 'puntReturns', 'puntReturnYards',
  'soloTackle', 'assistedTackle', 'idpSack', 'idpInterception', 'forcedFumble', 'idpFumbleRecovery',
  'passDeflection', 'qbHit', 'tacklesForLoss', 'idpDefensiveTD', 'twoPointReturn',
  'fieldGoalDistances', 'passingTDLengths', 'rushingTDLengths', 'receivingTDLengths',
  'kickReturnYards', 'idpInterceptionReturnYards',
  'passingTwoPt', 'rushingTwoPt', 'receivingTwoPt',
];
// Owned by the box (ESPN writes it) but also patched by nflverse's finalization
// pass, and the old carry list kept it: a box line without it (any Tank01 box)
// leaves the stored value alone instead of removing it. idpFumbleRecovery the
// same way: the Tank01 box no longer emits it (its count mixes in own-team
// recoveries, #2002), so the Final box keeps the Live box's figure. The
// two-point keys too (#2244, #2252): either box omits them for a player with
// none, so those writes leave a stored count (an earlier box, or the nflverse
// correction) alone, while a box line that carries one, even 0, wins. The
// cost: a box never takes back a credit it gave; the nflverse correction does.
// twoPointReturn (#2790) is kept the same way, but nflverse never writes it,
// so only a later ESPN write changes a stored credit.
const BOX_KEEP_IF_ABSENT = [
  'idpInterceptionReturnYards', 'idpFumbleRecovery', 'passingTwoPt', 'rushingTwoPt', 'receivingTwoPt',
  'twoPointReturn',
];
const BOX_TEAM_DEFENSE_KEYS = [
  'sack', 'interceptionReturn', 'fumbleRecovery', 'defensiveTD', 'safety', 'blockedKick',
  'pointsAllowed', 'yardsAllowed',
];

// The snap keys nflverse's snap_counts feed writes.
const SNAP_KEYS = [
  'usageOffenseSnaps', 'usageOffenseSnapPct', 'usageDefenseSnaps', 'usageDefenseSnapPct',
];

// The per-defender figures the finalization patch adds (yardage, and the safety
// count that rides with it; only these can create a line) and the share/EPA
// columns from the same combined weekly file (#1706).
const WEEK_YARDAGE_KEYS = [
  'idpSackYards', 'idpTacklesForLossYards', 'idpFumbleReturnYards', 'idpInterceptionReturnYards',
  'idpSafety',
];
const WEEK_SHARE_EPA_KEYS = [
  'usageTargetShare', 'usageAirYardsShare', 'usageWopr', 'epaPassing', 'epaRushing', 'epaReceiving',
];
const WEEK_KEYS = [...WEEK_YARDAGE_KEYS, ...WEEK_SHARE_EPA_KEYS];

// Everything the wholesale nflverse rewrite emits (normalizeNflversePlayerStats
// and buildDstStatUpdates). Not the TD-length lists (play-by-play only) and not
// the snap keys (their own feed): a correction carries those from the prior line,
// bounded by their counts (TD_LENGTH_COUNTS).
const CORRECTION_KEYS = [
  'gameTeam', 'gameOpponent',
  'usagePassAttempts', 'usageCompletions', 'usageCarries', 'usageTargets', 'usageAirYards',
  'passingYards', 'passingTDs', 'interceptions', 'passingTwoPt',
  'rushingYards', 'rushingTDs', 'rushingTwoPt',
  'receivingYards', 'receivingTDs', 'receptions', 'receivingTwoPt',
  'fumbles', 'fieldGoal', 'fieldGoalMissed', 'fieldGoalDistances', 'extraPoint', 'extraPointMissed',
  'returnTDs', 'puntReturns', 'puntReturnYards', 'kickReturns', 'kickReturnYards',
  'soloTackle', 'assistedTackle', 'idpSack', 'idpInterception', 'forcedFumble', 'idpFumbleRecovery',
  'passDeflection', 'qbHit', 'tacklesForLoss', 'idpDefensiveTD',
  'idpSackYards', 'idpTacklesForLossYards', 'idpFumbleReturnYards', 'idpInterceptionReturnYards', 'idpSafety',
  ...WEEK_SHARE_EPA_KEYS,
  ...BOX_TEAM_DEFENSE_KEYS,
];

// A length list follows its count (#3272). A correction cannot say which touchdown
// each length belonged to, so a list longer than its count (absent counts as 0) goes whole.
const TD_LENGTH_COUNTS = {
  passingTDLengths: 'passingTDs', rushingTDLengths: 'rushingTDs', receivingTDLengths: 'receivingTDs',
};

const unique = (list) => [...new Set(list)];

/**
 * The ownership table. `kind` is how the source writes (`replace` or `patch`),
 * `keys` what it owns, `creates` when it may write a line with no prior:
 * `always`, `never`, or `yardage` (only when one of `createFrom` is non-zero,
 * writing just the owned keys not in `stripOnCreate`).
 */
const STAT_KEY_OWNERSHIP = {
  box: {
    kind: 'replace',
    keys: unique([...BOX_PLAYER_KEYS, ...BOX_TEAM_DEFENSE_KEYS]),
    creates: 'always',
    keepIfAbsent: BOX_KEEP_IF_ABSENT,
  },
  'nflverse-correction': { kind: 'replace', keys: unique(CORRECTION_KEYS), creates: 'always', lengthCounts: TD_LENGTH_COUNTS },
  'nflverse-week': {
    kind: 'patch',
    keys: WEEK_KEYS,
    creates: 'yardage',
    createFrom: WEEK_YARDAGE_KEYS,
    stripOnCreate: WEEK_SHARE_EPA_KEYS,
  },
  'nflverse-snaps': { kind: 'patch', keys: SNAP_KEYS, creates: 'never' },
};

/** The fresh line's owned keys that carry a value (undefined counts as absent). */
function pickOwned(fresh, keys) {
  const out = {};
  for (const key of keys) {
    if (fresh && fresh[key] !== undefined) out[key] = fresh[key];
  }
  return out;
}

/**
 * Pure: what `source`'s `fresh` line makes of the Stat line, given the `prior`
 * stored line (null/undefined when no row exists). Returns `{ stats }`, or null
 * when the source writes nothing (a patch that may not create, with no prior).
 * Neither input is mutated.
 */
function storedStatLine({ source, fresh, prior }) {
  const rule = Object.prototype.hasOwnProperty.call(STAT_KEY_OWNERSHIP, source) ? STAT_KEY_OWNERSHIP[source] : null;
  if (!rule) throw new Error(`storedStatLine: unknown stat line source ${JSON.stringify(source)}`);
  const hasPrior = prior !== null && prior !== undefined;

  if (rule.kind === 'replace') {
    const owned = new Set(rule.keys);
    const carried = {};
    if (hasPrior) {
      for (const [key, value] of Object.entries(prior)) {
        if (!owned.has(key)) carried[key] = value;
      }
    }
    // Fresh keys first, carried keys after: the same key order the stored line
    // has always had (the carried and owned sets never overlap).
    const stats = { ...pickOwned(fresh, rule.keys), ...carried };
    // Owned keys the source may leave out without removing them (keepIfAbsent).
    for (const key of rule.keepIfAbsent || []) {
      if (stats[key] === undefined && hasPrior && prior[key] !== undefined) stats[key] = prior[key];
    }
    for (const [list, count] of Object.entries(rule.lengthCounts || {})) {
      if (Array.isArray(stats[list]) && stats[list].length > (stats[count] || 0)) delete stats[list];
    }
    return { stats };
  }

  // patch
  if (hasPrior) return { stats: { ...prior, ...pickOwned(fresh, rule.keys) } };
  if (rule.creates === 'never') return null;
  if (rule.creates === 'always') return { stats: pickOwned(fresh, rule.keys) };
  const canCreate = rule.createFrom.some((key) => fresh && typeof fresh[key] === 'number' && fresh[key] !== 0);
  if (!canCreate) return null;
  const strip = new Set(rule.stripOnCreate);
  return { stats: pickOwned(fresh, rule.keys.filter((key) => !strip.has(key))) };
}

/**
 * Pure: a stat line as a string that ignores key order. The diff baseline is
 * reloaded from player_stats every MAPS_TTL_MS, and jsonb returns keys sorted
 * by length rather than in the order the box source wrote them, so a plain
 * JSON.stringify read an identical line as a change once per reload for every
 * player in the next box read, re-scoring every league that rostered one. It
 * lives here because the write module uses it to decide whether a line changed.
 */
function statLineKey(line) {
  const canon = (v) => {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      return Object.keys(v).sort().reduce((out, k) => { out[k] = canon(v[k]); return out; }, {});
    }
    return v;
  };
  return JSON.stringify(canon(line || null));
}

// players.position codes that earn IDP points: lineup.service POSITION_GROUPS
// DL + LB + DB (this module stays a leaf, so server/test/idpPositionGate.test.js
// pins the list against feedSyncRuns.IDP_POSITIONS).
const IDP_POSITION_CODES = new Set(['DL', 'DE', 'DT', 'NT', 'LB', 'ILB', 'OLB', 'DB', 'CB', 'S', 'FS', 'SS']);

/**
 * Pure: `stats` without any non-zero IDP key unless `position` is a defender.
 * A WR's special-teams tackle appears in the box's defensive figures, and the
 * default IDP rates are non-zero, so without this it would score in every
 * league (#2373). An unknown position strips too: a line is only trusted with
 * IDP keys by a position that says so. Zeros stay, so a stored line's shape
 * (and the Live box's no-change check) does not move. Returns `stats` itself
 * when nothing is dropped.
 */
function withoutIdpUnlessDefender(stats, position) {
  if (IDP_POSITION_CODES.has(position)) return stats;
  const { IDP_STAT_KEYS } = require('./scoringRules');
  if (!IDP_STAT_KEYS.some((key) => stats[key])) return stats;
  const out = { ...stats };
  for (const key of IDP_STAT_KEYS) if (out[key]) delete out[key];
  return out;
}

/**
 * Pure: the stored line `source` makes of `fresh` over `prior`, and its
 * default-rules score: `{ stats, fantasyPoints }`, or null when the policy
 * writes nothing (storedStatLine). `position` as in upsertPlayerStats.
 */
function planPlayerStatsWrite({ source, fresh, prior, position }) {
  const stored = storedStatLine({ source, fresh, prior });
  if (stored === null) return null;
  // Lazy: scoring.service is the caller of this module on the Live/Final box
  // path, so a load-time require would be a cycle.
  const { calculateFantasyPoints } = require('./scoringRules');
  const stats = withoutIdpUnlessDefender(stored.stats, position);
  return { stats, fantasyPoints: calculateFantasyPoints(stats) };
}

/**
 * Write one Player-week's Stat line as `source` sees it. `position` is the
 * player's players.position (a two-way player follows it). Resolves to
 * `{ stats, fantasyPoints, written }` (the stored line, its default-rules score,
 * and whether a statement ran), or null, with no statement issued, when the
 * policy writes nothing.
 */
async function upsertPlayerStats(db, { playerId, season, week, source, fresh, prior, position }) {
  const plan = planPlayerStatsWrite({ source, fresh, prior, position });
  if (plan === null) return null;
  const { stats, fantasyPoints } = plan;
  // The Live box re-applies every player in a game each tick (#2203) and most
  // lines do not move between ticks; the stored points derive from the stats,
  // so an unchanged line needs no statement. Box only: the weekly
  // nflverse-correction rewrite stays the pass that repairs a row whose points
  // were put out of step with its stats from outside the application.
  if (source === 'box' && prior !== null && prior !== undefined && statLineKey(stats) === statLineKey(prior)) {
    return { stats, fantasyPoints, written: false };
  }
  await db.query(
    `INSERT INTO "player_stats" ("player_id", "season", "week", "stats", "fantasy_points")
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ("player_id", "season", "week")
     DO UPDATE SET "stats" = EXCLUDED."stats", "fantasy_points" = EXCLUDED."fantasy_points"`,
    [playerId, season, week, JSON.stringify(stats), fantasyPoints]
  );
  return { stats, fantasyPoints, written: true };
}

module.exports = {
  upsertPlayerStats, planPlayerStatsWrite, storedStatLine, statLineKey, STAT_KEY_OWNERSHIP, IDP_POSITION_CODES,
};
