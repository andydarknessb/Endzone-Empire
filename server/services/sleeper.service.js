const axios = require('axios');
const pool = require('../modules/pool');
const { withTransaction } = require('../modules/withTransaction');
const { PLAYERS_BULK_WRITE_LOCK } = require('../modules/advisoryLock');
const { normalizeNameKey } = require('./nameMatch');
const { calculateFantasyPoints } = require('./scoringRules');

/**
 * Sleeper provides real full-season NFL stats for free (no key). We use it to
 * fill player_season_stats with genuine prior-season lines so the quick-view's
 * previous-season totals and projections are meaningful.
 *   - /v1/players/nfl                     -> sleeper_id -> { full_name, position }
 *   - /v1/stats/nfl/regular/<year>        -> sleeper_id -> season stat totals
 * Stats are stored in our flat stat keys, so points re-score under each
 * league's rules exactly like Tank01-sourced weeks.
 */
const SLEEPER_BASE = 'https://api.sleeper.app/v1';

function sleeperClient() {
  return axios.create({ baseURL: SLEEPER_BASE, timeout: 30000 });
}

// Sleeper stat field -> our flat stat key. Covers the offensive + kicking stats
// our scoring rules price; defense (TEAM_* entries) is out of scope here.
const SLEEPER_STAT_MAP = {
  pass_yd: 'passingYards',
  pass_td: 'passingTDs',
  pass_int: 'interceptions',
  pass_2pt: 'passingTwoPt',
  rush_yd: 'rushingYards',
  rush_td: 'rushingTDs',
  rush_2pt: 'rushingTwoPt',
  rec: 'receptions',
  rec_yd: 'receivingYards',
  rec_td: 'receivingTDs',
  rec_2pt: 'receivingTwoPt',
  fum_lost: 'fumbles',
  fgm: 'fieldGoal',
  xpm: 'extraPoint',
};

// Sleeper's made-field-goal distance buckets -> a yardage inside each bucket.
// Any yardage in a bucket prices the same under the default kicking tiers, and
// Sleeper's own pts_* are not our points, so the buckets are what we price.
const SLEEPER_FG_BUCKET_YARDS = {
  fgm_0_19: 10,
  fgm_20_29: 25,
  fgm_30_39: 35,
  fgm_40_49: 45,
  fgm_50p: 55,
};

/** Pure: a Sleeper kicker stat row -> one pricing yardage per made field goal ([] without buckets). */
function mapSleeperFieldGoalDistances(raw) {
  const out = [];
  for (const [key, yards] of Object.entries(SLEEPER_FG_BUCKET_YARDS)) {
    for (let i = 0; i < Number(raw[key]); i++) out.push(yards);
  }
  return out;
}

/** Pure: a Sleeper season stat row -> our flat stat totals (non-zero only). */
function mapSleeperStats(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [sleeperKey, ourKey] of Object.entries(SLEEPER_STAT_MAP)) {
    const n = Number(raw[sleeperKey]);
    if (Number.isFinite(n) && n !== 0) out[ourKey] = Math.round(n * 100) / 100;
  }
  return out;
}

/**
 * Pure: join a Sleeper player-meta entry with its stat row into our enrichment
 * shape, or null when it isn't a usable individual player-season (no name, no
 * games, or no mappable stats — e.g. TEAM_* defense rows).
 */
function normalizeSleeperEntry(meta, statRow) {
  const name = meta && meta.full_name;
  if (!name) return null;
  const games = Number(statRow && statRow.gp) || 0;
  if (games <= 0) return null;
  const stats = mapSleeperStats(statRow);
  if (Object.keys(stats).length === 0) return null;
  return {
    nameKey: normalizeNameKey(name),
    position: String((meta.position || '')).toUpperCase(),
    games,
    stats,
    fieldGoalDistances: mapSleeperFieldGoalDistances(statRow),
  };
}

/**
 * Pure matching: our players ([{id, name, position}]) x normalized Sleeper
 * entries -> season-stat rows to upsert ([{ playerId, season, games, stats }]).
 * Match by name key; disambiguate same-named players by position. Each update
 * carries fieldGoalDistances when the matched entry has one (kickers).
 */
function buildSeasonStatUpdates(players, entries, season) {
  const byNameKey = new Map();
  for (const e of entries) {
    if (!e || !e.nameKey) continue;
    if (!byNameKey.has(e.nameKey)) byNameKey.set(e.nameKey, []);
    byNameKey.get(e.nameKey).push(e);
  }
  const updates = [];
  for (const player of players) {
    const candidates = byNameKey.get(normalizeNameKey(player.name));
    if (!candidates || candidates.length === 0) continue;
    const pos = String(player.position || '').toUpperCase();
    const match = candidates.find((c) => c.position === pos) || candidates[0];
    const update = { playerId: player.id, season, games: match.games, stats: match.stats };
    // Kick distances travel beside stats, never inside them: the stored stats stay count-only.
    if (match.fieldGoalDistances) update.fieldGoalDistances = match.fieldGoalDistances;
    updates.push(update);
  }
  return updates;
}

/**
 * Bulk `unnest` upsert of one season's rollups (unchanged shape/columns), now
 * run inside its own transaction under PLAYERS_BULK_WRITE_LOCK (#1251,
 * advisoryLock.js's 23004 registry comment): a blocking
 * `pg_advisory_xact_lock(23004)` as the transaction's first statement, then
 * the one bulk upsert, then COMMIT (`withTransaction`, ADR 0033). Direct call,
 * not `withAdvisoryLock` (try-and-skip) - this writer must WAIT for the lock
 * rather than skip a season's sync, per the registry comment. The wait is
 * still bounded by the `endzone_app` role's `statement_timeout` (30 s; the pooler
 * drops pool.js's), SQLSTATE 57014, like every other direct 23004 taker: a season
 * that loses that race rolls back cleanly and is captured below as `{ season, error }`,
 * not left half-written. One transaction per season, matching
 * `syncSeasonStats`'s existing one-statement-per-season loop and its own
 * per-season error capture below: a failure here rejects this call and is
 * caught there, landing in that season's `{ season, error }` entry rather
 * than failing the whole run. Fantasy points price the stats plus the made-kick
 * distance buckets beside them (fieldGoalDistances), so a kicker's stored total
 * includes its field goals. `player_season_stats`'s other writer,
 * `syncPlayerSeasonStats` (services/scoring.service.js, job 'season-stats'),
 * takes the SAME lock via `runSyncJob`, so the two no longer race to a
 * deadlock (40P01) now that both hold their row locks to COMMIT. Resolved
 * row count is unchanged.
 */
async function upsertSeasonStats(updates) {
  if (updates.length === 0) return 0;
  await withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [PLAYERS_BULK_WRITE_LOCK]);
    await client.query(
      `INSERT INTO "player_season_stats" ("player_id", "season", "games_played", "stats", "fantasy_points")
       SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::jsonb[], $5::numeric[])
       ON CONFLICT ("player_id", "season")
       DO UPDATE SET "games_played" = EXCLUDED."games_played",
                     "stats" = EXCLUDED."stats",
                     "fantasy_points" = EXCLUDED."fantasy_points"`,
      [
        updates.map((u) => u.playerId),
        updates.map((u) => u.season),
        updates.map((u) => u.games),
        updates.map((u) => JSON.stringify(u.stats)),
        updates.map((u) => calculateFantasyPoints({ ...u.stats, fieldGoalDistances: u.fieldGoalDistances || [] })),
      ]
    );
  }, { label: 'sleeper.upsertSeasonStats' });
  return updates.length;
}

/**
 * Populate player_season_stats from Sleeper for the given seasons (default the
 * two most recent completed: 2025 and 2024). Overwrites any thinner rollup for
 * the same (player, season). Fetches the player map once, then one stats call
 * per season. Idempotent.
 */
async function syncSeasonStats({ seasons = [2025, 2024] } = {}) {
  const api = sleeperClient();
  const playersResp = await api.get('/players/nfl');
  const meta = playersResp.data || {};
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    const err = new Error('unexpected Sleeper players payload');
    err.statusCode = 502;
    throw err;
  }

  const ourPlayers = await pool.query(`SELECT "id", "name", "position" FROM "players"`);
  const perSeason = [];
  for (const season of seasons) {
    try {
      const statsResp = await api.get(`/stats/nfl/regular/${season}`);
      const statsMap = statsResp.data || {};
      const entries = [];
      for (const [sleeperId, statRow] of Object.entries(statsMap)) {
        const normalized = normalizeSleeperEntry(meta[sleeperId], statRow);
        if (normalized) entries.push(normalized);
      }
      const updates = buildSeasonStatUpdates(ourPlayers.rows, entries, season);
      const upserted = await upsertSeasonStats(updates);
      perSeason.push({ season, sleeperPlayers: entries.length, playersUpserted: upserted });
    } catch (err) {
      console.error('Sleeper season sync failed for %s:', season, err.message);
      perSeason.push({ season, error: err.message });
    }
  }
  return { seasons: perSeason };
}

module.exports = {
  mapSleeperStats,
  normalizeSleeperEntry,
  buildSeasonStatUpdates,
  syncSeasonStats,
};
