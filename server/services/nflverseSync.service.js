const axios = require('axios');
const pool = require('../modules/pool');
const tank01Feed = require('./tank01Feed');
const boxScoreApply = require('./boxScoreApply.service');
const { fantasySeasonLiveWhereSql } = require('./leaguePhase');
const { normalizeNflTeam } = require('./nflTeam');
const { NFL_GAMES_BULK_WRITE_LOCK } = require('../modules/advisoryLock');
const { runSyncJob } = require('../modules/syncRun');
const { upsertPlayerStats } = require('./playerStatsWrite.service');
const venueCoordinates = require('./venueCoordinates');
const NFLVERSE_ESPN_OVERRIDES = require('../data/nflverse-espn-overrides.json');

/**
 * Two nflverse-backed jobs share this service:
 *
 * 1. IDP finalization pass: Tank01's live feed has no per-defender yardage
 *    for sacks, tackles-for-loss, or fumble returns (see scoring.service.js's
 *    normalizeTank01IdpStats). nflverse's public, no-auth weekly release CSVs
 *    carry those fields — fetched, joined to our `players` table via an
 *    ESPN-id crosswalk, and patched onto the already-synced week's stats.
 *    Not live: nflverse updates nightly after each game day, "cleanest by
 *    Thursday" per their own docs, so this runs as a Mon-Thu daily pass (see
 *    scheduler.js's runNflverseFinalization) rather than during live scoring.
 *
 * 2. Full-week rewrite (syncNflverseCorrection): builds COMPLETE player_stats
 *    rows — offense, IDP, kicking (exact FG distances from fg_made_list), and
 *    team-DST — entirely from nflverse, for historical weeks Tank01 can't
 *    serve (e.g. RapidAPI quota exhausted). Two callers only, the Tue/Wed
 *    correction pass (correctWeekFromNflverse) and the backfill script
 *    (scripts/backfill-weekly-stats.js); the live pipeline stays Tank01-first.
 *
 * File format note: nflverse stopped publishing the split old-format files
 * (player_stats_def_<season>.csv etc.) after 2024 — 2025 onward exists only
 * as the combined stats_player_week_<season>.csv (all positions, one row per
 * player-week; def_* column names mostly carried over, but def_safety became
 * def_safeties and def_fumble_recovery_yards_opp lost its def_ prefix).
 * Everything here reads the new format; the combined file also exists for
 * 2024, so there is a single code path for all seasons.
 */

const NFLVERSE_RELEASE_BASE = 'https://github.com/nflverse/nflverse-data/releases/download';
// Lee Sharpe's games file (nflverse's canonical schedule+scores source):
// game_id values match stats_*_week_<season>.csv exactly (2025_01_ARI_NO).
const NFLVERSE_GAMES_URL = 'https://github.com/nflverse/nfldata/raw/master/data/games.csv';

/**
 * Pure: split one CSV line into fields, respecting RFC4180 double-quoting
 * (a quoted field may contain commas and "" for a literal quote). Neither
 * nflverse file used here has an embedded literal newline inside a quoted
 * field (confirmed by inspecting both directly), so splitting the whole
 * text on newlines first — see parseCsv — is safe.
 */
function parseCsvLine(line) {
  const fields = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  fields.push(field);
  return fields;
}

/**
 * Pure: CSV text -> array of row objects keyed by the header row. `columns`
 * builds each row from only those header names; `keep(row)` drops the rows it
 * rejects as they are parsed. A whole season file as objects outgrew the
 * worker's heap at week 12 of 2026 (#3039), so the worker's passes ask for one
 * week and the crosswalk for its id columns.
 */
function parseCsv(text, { columns, keep } = {}) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const header = parseCsvLine(lines[0]);
  const picked = header
    .map((name, index) => ({ name, index }))
    .filter(({ name }) => !columns || columns.includes(name));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row = {};
    for (const { name, index } of picked) row[name] = values[index];
    if (!keep || keep(row)) rows.push(row);
  }
  return rows;
}

/** parseCsv's `keep` for one (season, week)'s REG rows, or none when no week is asked for. */
function weekRowsOnly(season, week) {
  return week === undefined ? undefined : (row) => isRowForWeek(row, { season, week });
}

async function fetchCsvText(url) {
  const response = await axios.get(url, { responseType: 'text', timeout: 30000 });
  return response.data;
}

/** One season's combined player weekly file (all positions, one row per
 * player-week; confirmed columns: season, week, season_type, player_id
 * [GSIS id], passing_/rushing_/receiving_* offense, def_* IDP including
 * def_sack_yards + def_tackles_for_loss_yards + fumble_recovery_yards_opp +
 * def_safeties, fg_made_list, pat_made, ...). With `week`, only that week's
 * REG rows. */
async function fetchPlayerWeekStatsForSeason(season, week) {
  const url = `${NFLVERSE_RELEASE_BASE}/stats_player/stats_player_week_${season}.csv`;
  return parseCsv(await fetchCsvText(url), { keep: weekRowsOnly(season, week) });
}

/**
 * The published version of one season's combined player weekly file, from a
 * HEAD request (no body): the ETag and Last-Modified the release asset host
 * serves after GitHub's redirect, joined into one opaque string, or null when
 * the host sent neither. The asset host is not the GitHub REST API, so this
 * costs nothing against its 60-an-hour unauthenticated limit.
 */
async function fetchPlayerWeekStatsVersion(season) {
  const url = `${NFLVERSE_RELEASE_BASE}/stats_player/stats_player_week_${season}.csv`;
  const response = await axios.head(url, { timeout: 15000 });
  const headers = response.headers || {};
  const etag = headers.etag || '';
  const lastModified = headers['last-modified'] || '';
  return etag || lastModified ? `${etag}|${lastModified}` : null;
}

/**
 * The `last_updated` value of the `injuries` release's timestamp.json (the
 * published injury report's own clock), as the string nflverse wrote, or null
 * when the file has none. Small and cheap, so the practice poll asks it
 * before downloading the season file.
 */
async function fetchInjuriesLastUpdated() {
  const body = JSON.parse(await fetchCsvText(`${NFLVERSE_RELEASE_BASE}/injuries/timestamp.json`));
  return body && body.last_updated != null ? String(body.last_updated) : null;
}

/** One season's injury report (Practice participation): one row per player
 * per week, the LATEST practice_status/report_status only, no date column;
 * confirmed columns: season, game_type, team, week, gsis_id, report_status,
 * report_primary_injury, practice_status, practice_primary_injury. */
async function fetchInjuriesForSeason(season) {
  const url = `${NFLVERSE_RELEASE_BASE}/injuries/injuries_${season}.csv`;
  return parseCsv(await fetchCsvText(url));
}

/**
 * The `last_updated` value of the `weekly_rosters` release's timestamp.json
 * (the roster file's own clock), as the string nflverse wrote, or null.
 */
async function fetchWeeklyRostersLastUpdated() {
  const body = JSON.parse(await fetchCsvText(`${NFLVERSE_RELEASE_BASE}/weekly_rosters/timestamp.json`));
  return body && body.last_updated != null ? String(body.last_updated) : null;
}

/** One season's weekly rosters (~5.7 MB): one row per player per week;
 * confirmed columns: season, team, status (ACT/DEV/RES/CUT/INA/..., DEV =
 * practice squad), full_name, espn_id, week, game_type, status_description_abbr. */
async function fetchWeeklyRostersForSeason(season) {
  const url = `${NFLVERSE_RELEASE_BASE}/weekly_rosters/roster_weekly_${season}.csv`;
  return parseCsv(await fetchCsvText(url));
}

/** One season's team weekly file — same columns as the player file but
 * aggregated per team side, one row per team per game. The def_* columns are
 * that team's DEFENSE; the offense columns are its own offense (so a team's
 * yards/points ALLOWED come from its opponent's row). */
async function fetchTeamWeekStatsForSeason(season, week) {
  const url = `${NFLVERSE_RELEASE_BASE}/stats_team/stats_team_week_${season}.csv`;
  return parseCsv(await fetchCsvText(url), { keep: weekRowsOnly(season, week) });
}

/** game_id -> { home_team, away_team, home_score, away_score } for one
 * season's regular-season games (the games file spans 1999-present, so
 * filter before building the map). */
async function fetchGameScoresForSeason(season) {
  const rows = parseCsv(await fetchCsvText(NFLVERSE_GAMES_URL));
  const map = new Map();
  for (const row of rows) {
    if (Number(row.season) !== Number(season) || row.game_type !== 'REG') continue;
    map.set(row.game_id, {
      homeTeam: row.home_team,
      awayTeam: row.away_team,
      homeScore: Number(row.home_score),
      awayScore: Number(row.away_score),
    });
  }
  return map;
}

/** One season's snap counts (nflverse's separate `snap_counts` asset, keyed by
 * PFR id: game_id, pfr_game_id, season, game_type, week, player,
 * pfr_player_id, position, team, opponent, offense_snaps, offense_pct,
 * defense_snaps, defense_pct, st_snaps, st_pct). */
async function fetchSnapCountsForSeason(season, week) {
  const url = `${NFLVERSE_RELEASE_BASE}/snap_counts/snap_counts_${season}.csv`;
  return parseCsv(await fetchCsvText(url), { keep: weekRowsOnly(season, week) });
}

/** Pure (bar a console.warn): players.csv rows -> both id crosswalks to
 * espn_id, gsis_id (weekly stats) and pfr_id (snap counts), from the one
 * download. `overrides` (server/data/nflverse-espn-overrides.json) fill in a
 * blank espn_id by gsis id, for rows nflverse mis-merged onto an older player
 * (nflverse-players#27); a non-blank espn_id always wins, and warns once per
 * entry when it disagrees. */
function buildIdCrosswalks(rows, overrides = NFLVERSE_ESPN_OVERRIDES) {
  const gsisToEspn = new Map();
  const pfrToEspn = new Map();
  const overrideByGsis = new Map(overrides.map((o) => [o.gsisId, o.espnId]));
  const warned = new Set();
  for (const row of rows) {
    const override = overrideByGsis.get(row.gsis_id);
    let espnId = row.espn_id;
    if (override !== undefined && espnId && espnId !== override && !warned.has(row.gsis_id)) {
      warned.add(row.gsis_id);
      console.warn(
        `nflverse id overrides: ${row.gsis_id} has espn_id ${espnId} in players.csv, override says ${override}; players.csv wins`
      );
    }
    if (!espnId) espnId = override;
    if (!espnId) continue;
    if (row.gsis_id) gsisToEspn.set(row.gsis_id, espnId);
    if (row.pfr_id) pfrToEspn.set(row.pfr_id, espnId);
  }
  return { gsisToEspn, pfrToEspn };
}

/** One players.csv download -> both id crosswalks (confirmed columns on
 * nflverse's players.csv). A pass that needs both hands the maps down rather
 * than letting each job download the file again. */
async function fetchIdCrosswalks() {
  const url = `${NFLVERSE_RELEASE_BASE}/players/players.csv`;
  return buildIdCrosswalks(parseCsv(await fetchCsvText(url), { columns: ['gsis_id', 'espn_id', 'pfr_id'] }));
}

/** gsis_id -> espn_id crosswalk. */
async function fetchPlayersCrosswalk() {
  return (await fetchIdCrosswalks()).gsisToEspn;
}

/** pfr_id -> espn_id crosswalk (the snap file is keyed by PFR id). */
async function fetchPfrCrosswalk() {
  return (await fetchIdCrosswalks()).pfrToEspn;
}

/** Pure: rows -> only the target (season, week, REG-season) rows. The snap
 * file spells the season type `game_type`, so either column counts. */
function filterRowsForWeek(rows, { season, week }) {
  return (rows || []).filter((r) => isRowForWeek(r, { season, week }));
}

function isRowForWeek(r, { season, week }) {
  return (
    Number(r.season) === Number(season) &&
    Number(r.week) === Number(week) &&
    (r.season_type || r.game_type) === 'REG'
  );
}

/**
 * Pure: join one (season, week)'s snap rows to our players (pfr_player_id ->
 * players.csv pfr_id -> espn_id -> players.external_id) and build each matched
 * player's snap patch. Blank columns stay null (never 0). `st_*` is not
 * stored. A row whose folded team differs from the player's recorded
 * `gameTeam` is dropped and counted (a crosswalk collision must not put
 * another team's snaps on a card); with either side absent it merges. Two REG
 * rows for one player resolve to the one matching gameTeam, else the first.
 * `season`/`week` narrow the rows when given.
 */
function buildSnapUpdates({
  snapRows,
  pfrCrosswalk,
  knownPlayersByExternalId,
  gameTeamByPlayerId = new Map(),
  season,
  week,
}) {
  const rows = season === undefined || week === undefined
    ? (snapRows || []).filter((r) => (r.season_type || r.game_type) === 'REG')
    : filterRowsForWeek(snapRows, { season, week });
  const usage = (v) => {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const byPlayer = new Map();
  let teamMismatches = 0;
  for (const row of rows) {
    const pfrId = row.pfr_player_id;
    if (!pfrId) continue;
    const espnId = pfrCrosswalk.get(pfrId);
    if (!espnId) continue;
    const playerId = knownPlayersByExternalId.get(String(espnId));
    if (!playerId) continue;
    const recorded = gameTeamByPlayerId.get(playerId) || null;
    const rowTeam = optionalTeamAbbr(row.team);
    if (recorded && rowTeam && recorded !== rowTeam) {
      teamMismatches += 1;
      continue;
    }
    // A second surviving row only wins when it matches the recorded team and
    // the first did not; otherwise the first stays.
    const prev = byPlayer.get(playerId);
    if (prev && !(recorded && rowTeam === recorded && prev.team !== recorded)) continue;
    byPlayer.set(playerId, {
      team: rowTeam,
      patch: {
        usageOffenseSnaps: usage(row.offense_snaps),
        usageOffenseSnapPct: usage(row.offense_pct),
        usageDefenseSnaps: usage(row.defense_snaps),
        usageDefenseSnapPct: usage(row.defense_pct),
      },
    });
  }
  const updates = [...byPlayer].map(([playerId, { patch }]) => ({ playerId, patch }));
  return { updates, teamMismatches };
}

/**
 * Pure: the six target_share/air_yards_share/wopr/EPA columns nflverse's
 * combined weekly file carries (#1706), read null-preserving with
 * `optionalNumber` like every other opportunity/efficiency column: a blank
 * column stays null ("we don't know"), never a fabricated 0. Shared between
 * buildStatUpdates (the nightly finalization patch) and
 * normalizeNflversePlayerStats (the full-week rewrite) so the two builders
 * can never drift on these six keys — review issue #1706 f2 was exactly that
 * drift, the full-week rewrite silently erasing keys the nightly pass wrote.
 */
function readNflverseShareAndEpa(row) {
  return {
    usageTargetShare: optionalNumber(row.target_share),
    usageAirYardsShare: optionalNumber(row.air_yards_share),
    usageWopr: optionalNumber(row.wopr),
    epaPassing: optionalNumber(row.passing_epa),
    epaRushing: optionalNumber(row.rushing_epa),
    epaReceiving: optionalNumber(row.receiving_epa),
  };
}

/**
 * Pure: join filtered nflverse rows to our players (via the espn_id
 * crosswalk) and compute each matched player's finalization patch. Rows
 * with no gsis id (nflverse's own placeholder/team-penalty rows use
 * player_id "0"), no crosswalk match, or no matching rostered player are
 * skipped — this only ever ADDS data for players we already synced from
 * Tank01, never invents a player.
 *
 * Only recovering the OPPONENT's fumble (the actual defensive playmaking
 * event) feeds the fumble-return-yards bonus; `_own` (recovering your own
 * team's fumble) isn't a defensive takeaway and isn't scored.
 *
 * Column names accept both file generations: the combined file renamed
 * def_safety -> def_safeties and dropped the def_ prefix from
 * fumble_recovery_yards_opp.
 *
 * target_share/air_yards_share/wopr/EPA (readNflverseShareAndEpa, #1706) are
 * OPTIONAL, unscored features. Unlike the idp* yardage fields they are not
 * summed into the all-zero skip check below as zeros — a null carries no
 * data either, so a row where every field is 0-or-null is still skipped as
 * a no-op merge. This function has no DB access and so cannot tell whether
 * a player_stats row already exists for (player, season, week); the guard
 * against these six keys creating a brand new row on their own lives in the
 * write module's ownership table (source 'nflverse-week', #1706 f1, #1760).
 */
function buildStatUpdates({ defRows, crosswalk, knownPlayersByExternalId }) {
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const updates = [];
  for (const row of defRows || []) {
    const gsisId = row.player_id;
    if (!gsisId || gsisId === '0') continue;
    const espnId = crosswalk.get(gsisId);
    if (!espnId) continue;
    const playerId = knownPlayersByExternalId.get(String(espnId));
    if (!playerId) continue;
    const patch = {
      idpSackYards: num(row.def_sack_yards),
      idpTacklesForLossYards: num(row.def_tackles_for_loss_yards),
      idpFumbleReturnYards: num(row.fumble_recovery_yards_opp ?? row.def_fumble_recovery_yards_opp),
      idpInterceptionReturnYards: num(row.def_interception_yards),
      idpSafety: num(row.def_safeties ?? row.def_safety),
      ...readNflverseShareAndEpa(row),
    };
    // The combined file has a row for EVERY player, not just defenders (the
    // old def-only file didn't) — a patch with nothing but zero idp yardage
    // and null optional fields is a no-op merge, so skipping it keeps the
    // pass from rewriting every row that carries no data at all.
    if (Object.values(patch).every((v) => v === 0 || v === null)) continue;
    updates.push({ playerId, patch });
  }
  return updates;
}

/**
 * Snap counts for one (season, week): a second Sync run (ADR 0036), job
 * 'nflverse-snaps', no lock. An optional pre-fetched `pfrCrosswalk` skips this
 * job's own players.csv download. Same read-merge-upsert as the weekly patch; the
 * keys are unscored, so nothing is re-scored. Resolves to
 * `{ season, week, playersUpdated, teamMismatches }`; runSyncJob records that
 * same object as the data_sync_runs detail, so teamMismatches shows there.
 */
async function syncNflverseSnaps({ season, week, pfrCrosswalk: given }) {
  const { results: [snaps] } = await runSyncJob({
    job: 'nflverse-snaps',
    lock: null,
    fetch: async () => {
      const [snapRows, pfrCrosswalk] = await Promise.all([
        fetchSnapCountsForSeason(season, week),
        given || fetchPfrCrosswalk(),
      ]);
      return [{ season, week, snapRows, pfrCrosswalk }];
    },
    apply: (client, unit) => applyNflverseSnapsUnit(client, unit),
  });
  return snaps;
}

async function applyNflverseSnapsUnit(db, { season, week, snapRows, pfrCrosswalk }) {
  const knownPlayers = await db.query(
    `SELECT "id", "external_id", "position" FROM "players" WHERE "external_id" IS NOT NULL`
  );
  const idByExternal = new Map(knownPlayers.rows.map((r) => [String(r.external_id), r.id]));
  const positionById = new Map(knownPlayers.rows.map((r) => [r.id, r.position]));
  const existingStats = await db.query(
    `SELECT "player_id", "stats" FROM "player_stats" WHERE "season" = $1 AND "week" = $2`,
    [season, week]
  );
  const statsByPlayer = new Map(existingStats.rows.map((r) => [r.player_id, r.stats || {}]));
  const gameTeamByPlayerId = new Map();
  for (const [playerId, stats] of statsByPlayer) {
    if (stats.gameTeam) gameTeamByPlayerId.set(playerId, stats.gameTeam);
  }

  const { updates, teamMismatches } = buildSnapUpdates({
    season,
    week,
    snapRows,
    pfrCrosswalk,
    knownPlayersByExternalId: idByExternal,
    gameTeamByPlayerId,
  });
  let playersUpdated = 0;
  for (const { playerId, patch } of updates) {
    // The write module decides: a snap patch never creates a row (#1760), so a
    // player with no stored line is counted as nothing written.
    const written = await upsertPlayerStats(db, {
      playerId, season, week, source: 'nflverse-snaps', fresh: patch, prior: statsByPlayer.get(playerId) || null, position: positionById.get(playerId),
    });
    if (written) playersUpdated += 1;
  }
  return { season, week, playersUpdated, teamMismatches };
}

/**
 * Finalize one (season, week): fetch nflverse's defense file + players
 * crosswalk (or take a pre-fetched `crosswalk`), patch the finalization-only fields onto each matched player's
 * already-synced player_stats row (preserving whatever Tank01 already wrote
 * there), and re-score every league already past that week — reusing
 * settle.service's correctWeek (the same recompute/notify path
 * Tank01 stat corrections use), not a new scoring code path.
 *
 * Sync run module (ADR 0036): runSyncJob owns fetch/apply, the transaction
 * and the one data_sync_runs row per run, job 'nflverse-week' — no lock
 * (per-week player_stats rows, the same reasoning as the week-stats job:
 * these are not a whole-table bulk writer). The unit covers only the
 * player_stats patch writes (#1204 ruling #2): apply does the known-players
 * read and the per-player read-merge-upsert on the transaction client. The
 * league re-score loop runs AFTER runSyncJob resolves and OUTSIDE its
 * transaction, only on an ok run (a failed run throws before reaching it) —
 * it keeps its own per-League try/catch, so a re-score failure never fails
 * the run or rolls back the write it is scoring. Resolved value is
 * unchanged: `{ season, week, playersUpdated, leaguesRescored }`.
 */
async function syncNflverseWeek({ season, week, crosswalk }) {
  const { results: [result] } = await runSyncJob({
    job: 'nflverse-week',
    lock: null,
    fetch: () => fetchNflverseWeekUnit({ season, week, crosswalk }),
    apply: (client, unit) => applyNflverseWeekUnit(client, unit),
  });
  if (result.playersUpdated === 0) {
    return { ...result, leaguesRescored: 0 };
  }
  const leaguesRescored = await rescoreLeaguesForWeek({ season, week });
  return { ...result, leaguesRescored };
}

/**
 * fetch() for the nflverse-week job: the two nflverse network fetches, before
 * any transaction or lock. Returns one unit — everything apply needs to
 * compute and write this week's patches.
 */
async function fetchNflverseWeekUnit({ season, week, crosswalk: given }) {
  const [defRows, crosswalk] = await Promise.all([
    fetchPlayerWeekStatsForSeason(season, week),
    given || fetchPlayersCrosswalk(),
  ]);
  return [{ season, week, defRows, crosswalk }];
}

/**
 * apply(db, unit) for the nflverse-week job's WRITE: the known-players read
 * and the per-player read-merge-upsert. `db` is anything shaped like
 * `{ query(text, params) }` - runSyncJob passes the transaction client (so
 * this runs inside runSyncJob's withTransaction, no lock), and
 * `applyNflverseWeek` below passes the bare `pool` (so each statement
 * autocommits on its own, exactly as it did before #1204). The league
 * re-score loop is deliberately NOT here (#1204 ruling #2 - see
 * `rescoreLeaguesForWeek` below): a syncNflverseWeek caller runs it after
 * this write's transaction commits and outside it; `applyNflverseWeek` runs
 * it right after this call, on the bare pool either way, so no transaction
 * boundary is at stake there.
 */
async function applyNflverseWeekUnit(db, { season, week, defRows, crosswalk }) {
  const weekRows = filterRowsForWeek(defRows, { season, week });

  const knownPlayers = await db.query(
    `SELECT "id", "external_id", "position" FROM "players" WHERE "external_id" IS NOT NULL`
  );
  const idByExternal = new Map(knownPlayers.rows.map((r) => [String(r.external_id), r.id]));
  const positionById = new Map(knownPlayers.rows.map((r) => [r.id, r.position]));

  const updates = buildStatUpdates({ defRows: weekRows, crosswalk, knownPlayersByExternalId: idByExternal });
  let playersUpdated = 0;
  for (const { playerId, patch } of updates) {
    const existing = await db.query(
      `SELECT "stats" FROM "player_stats" WHERE "player_id" = $1 AND "season" = $2 AND "week" = $3`,
      [playerId, season, week]
    );
    const priorRow = existing.rows[0];
    // The write module owns the creation rule (#1706 f1, #1760): this pass
    // never INSERTs a row from the share/EPA keys alone, only from a non-zero
    // per-defender yardage value; with a row it merges every owned key onto it.
    const written = await upsertPlayerStats(db, {
      playerId, season, week, source: 'nflverse-week', fresh: patch, prior: priorRow ? priorRow.stats || {} : null, position: positionById.get(playerId),
    });
    if (written) playersUpdated += 1;
  }
  return { season, week, playersUpdated };
}

/**
 * The league re-score loop for one (season, week), split out so
 * syncNflverseWeek can run it after its Sync run commits and outside its
 * transaction (#1204 ruling #2). Same shape `applyNflverseWeek` below (and
 * `correctWeekFromNflverse`/`finalizePriorWeeks` elsewhere in this file) use:
 * only the PER-LEAGUE work is try/catch'd; the leagues list SELECT itself is
 * not, so a query failure there rejects the caller even though the write
 * this run's data_sync_runs row already recorded ok: true for has committed.
 * `finalizePriorWeeks`'s own try/catch (below) still turns that into a
 * logged skip for one week rather than aborting the whole pass.
 *
 * Selects every league already PAST this (season, week) - unlike
 * `resyncPriorWeeks`, which re-scores only `current_week - 1` for each league.
 * A league still sitting on the week has it open, where a re-score prices the
 * current roster and announces a correction nobody made; another season has
 * no such week (#2543).
 */
async function rescoreLeaguesForWeek({ season, week }) {
  const leaguesResult = await pool.query(
    `SELECT "id" FROM "leagues"
     WHERE ${fantasySeasonLiveWhereSql()}
       AND "current_season" = $1 AND "current_week" > $2`,
    [season, week]
  );
  let leaguesRescored = 0;
  for (const league of leaguesResult.rows) {
    try {
      const outcome = await require('./settle.service').correctWeek({ leagueId: league.id, season, week });
      if (outcome.changes.length > 0) leaguesRescored += 1;
    } catch (err) {
      console.error('nflverse finalization: re-score failed for league %s:', league.id, err.message);
    }
  }
  return leaguesRescored;
}

/**
 * Apply one (season, week)'s patches from already-fetched nflverse data,
 * outside any Sync run — no transaction, no lock, no data_sync_runs row.
 * `syncNflverseWeek` above no longer calls this (#1204: it is now its own
 * Sync run, job 'nflverse-week'); this stays exactly as it was for its one
 * remaining caller, `scripts/backfill-weekly-stats.js`, which downloads the
 * season defense file and the (large) players crosswalk once per season
 * instead of once per week and always passes `rescoreLeagues: false` to skip
 * the league re-score loop for historical weeks no league ever sat on.
 *
 * Delegates the write to `applyNflverseWeekUnit(pool, ...)` (formal review
 * f2, #1204: this and the nflverse-week job's apply were verbatim copies of
 * the same write) and the re-score loop to `rescoreLeaguesForWeek` - on the
 * bare pool either way, so each statement still autocommits on its own
 * exactly as before, and no transaction boundary changes. Behavior is
 * unchanged: no updates skips the leagues query entirely (leaguesRescored 0
 * either way `rescoreLeagues` is set), and `rescoreLeagues: false` skips it
 * even when there were updates.
 */
async function applyNflverseWeek({ season, week, defRows, crosswalk, rescoreLeagues = true }) {
  const { playersUpdated } = await applyNflverseWeekUnit(pool, { season, week, defRows, crosswalk });
  if (playersUpdated === 0 || !rescoreLeagues) {
    return { season, week, playersUpdated, leaguesRescored: 0 };
  }
  const leaguesRescored = await rescoreLeaguesForWeek({ season, week });
  return { season, week, playersUpdated, leaguesRescored };
}

// ---- Full-week backfill from nflverse (no Tank01 involved) -----------------

/** Pure: '25;43;32' (fg_made_list) -> [25, 43, 32]; blank/missing -> [].
 * Empty segments are dropped BEFORE coercion — Number('') is 0, which would
 * otherwise smuggle a phantom 0-yard kick into the distance tiers. */
function parseFgMadeList(value) {
  return String(value || '')
    .split(';')
    .map((v) => v.trim())
    .filter((v) => v !== '')
    .map(Number)
    .filter((v) => Number.isFinite(v));
}

/** nflverse team code -> ours. The only divergence is the Rams ('LA'). */
function nflverseTeamToOurAbbr(team) {
  const abbr = String(team || '').toUpperCase();
  return abbr === 'LA' ? 'LAR' : abbr;
}

/**
 * Pure: an OPTIONAL nflverse team column -> our abbreviation, or null.
 *
 * nflverseTeamToOurAbbr answers '' for a missing value, which would store an
 * empty string as if it were a team. A stat row whose file has no `team` column
 * must record "unknown", not a blank team, so this is the reader used for the
 * stats-jsonb gameTeam/gameOpponent keys.
 */
function optionalTeamAbbr(team) {
  const text = optionalText(team);
  return text ? nflverseTeamToOurAbbr(text) : null;
}

// nfl_games speaks Tank01's vocabulary — syncSchedule writes WSH, and Tank01
// game ids are spelled WSH (see modules/espnScoreboard.js) — while games.csv
// says WAS and LA. Schedule rows must be written in Tank01 codes so a
// backfilled week joins cleanly against Tank01-written weeks. This is a
// DIFFERENT target than nflverseTeamToOurAbbr above: DST stat matching keys the
// DEF-unit map on the Team code (normalizeNflTeam), whose Washington code is WAS.
const NFLVERSE_TO_TANK01_SCHEDULE_ABBR = { LA: 'LAR', WAS: 'WSH' };
function nflverseTeamToScheduleAbbr(team) {
  const abbr = String(team || '').toUpperCase();
  if (!abbr) return null;
  return NFLVERSE_TO_TANK01_SCHEDULE_ABBR[abbr] || abbr;
}

/**
 * Pure: a games.csv Eastern-time kickoff (gameday 'YYYY-MM-DD' + gametime
 * 'HH:MM') -> UTC Date. The IANA TZ database resolves EST vs. EDT for the
 * date; NFL kickoffs never fall inside the 2am DST transition window, so
 * probing the day's offset at noon UTC is exact.
 */
function etKickoffToUtc(gameday, gametime) {
  const day = String(gameday || '').trim();
  const time = String(gametime || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{1,2}:\d{2}$/.test(time)) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    timeZoneName: 'longOffset',
  }).formatToParts(new Date(`${day}T12:00:00Z`));
  const zone = (parts.find((p) => p.type === 'timeZoneName') || {}).value || '';
  const offset = zone.match(/GMT([+-]\d{2}:\d{2})/);
  if (!offset) return null;
  const [hh, mm] = time.split(':');
  const date = new Date(`${day}T${hh.padStart(2, '0')}:${mm}:00${offset[1]}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Pure: a games.csv value that may be absent -> the value, or null. Never 0. */
function optionalNumber(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Pure: a games.csv text value that may be absent -> a trimmed string, or null. */
function optionalText(value, maxLength) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text || text.toUpperCase() === 'NA') return null;
  return maxLength ? text.slice(0, maxLength) : text;
}

/**
 * Pure: games.csv rows -> one season's REG-season nfl_games rows (both team
 * perspectives per game), kickoffs converted from ET, team codes mapped to
 * Tank01 vocabulary.
 *
 * Game CONTEXT (orientation, venue, roof, surface, neutral site, rest days)
 * was always in this file and previously discarded. It rides along now because
 * the weekly projection engine needs it — home/away for its schedule factor,
 * roof to know whether weather can even matter. Every context field is
 * OPTIONAL: a column the file does not carry (or carries as blank/NA) becomes
 * null, never a fabricated default. Latitude/longitude are deliberately absent
 * here — games.csv has no coordinates, and this code will not invent any.
 */
function buildScheduleRows(rows, { season }) {
  const out = [];
  for (const row of rows || []) {
    if (Number(row.season) !== Number(season) || row.game_type !== 'REG') continue;
    const week = Number(row.week);
    if (!Number.isInteger(week) || week < 1 || week > 18) continue;
    const home = nflverseTeamToScheduleAbbr(row.home_team);
    const away = nflverseTeamToScheduleAbbr(row.away_team);
    const kickoffAt = etKickoffToUtc(row.gameday, row.gametime);
    if (!home || !away || !kickoffAt) continue; // kickoff_at is NOT NULL
    const location = optionalText(row.location);
    const context = {
      gameKey: tank01Feed.buildGameKey({ season, week, away, home }),
      // games.csv's `location` is 'Home' for a normal game and 'Neutral' for a
      // neutral-site one. An absent column leaves the flag unknown (null)
      // rather than asserting "not neutral".
      neutralSite: location == null ? null : location.toLowerCase() === 'neutral',
      venue: optionalText(row.stadium, 120),
      roof: optionalText(row.roof, 24),
      surface: optionalText(row.surface, 32),
    };
    out.push({
      season: Number(season), week, nflTeam: home, opponent: away, kickoffAt,
      homeAway: 'home', restDays: optionalNumber(row.home_rest), ...context,
    });
    out.push({
      season: Number(season), week, nflTeam: away, opponent: home, kickoffAt,
      homeAway: 'away', restDays: optionalNumber(row.away_rest), ...context,
    });
  }
  return out;
}

/**
 * Retractable-roof venues whose games.csv `roof` stays blank until the week of
 * the game (2026 REG, read 2026-09-28: 34 future games at exactly these
 * stadiums are blank, every other US game already carries a value; nflverse
 * later writes 'open'/'closed'). A NULL roof there reads as outdoors, so the
 * weather job looks the game up, which is harmless and self-corrects once the
 * value lands (the fill COALESCEs, so a NULL fills in, and a later non-null
 * value such as open -> closed replaces the stored one). The exemption is for
 * FUTURE kickoffs only (`venueWithoutRoof`): a played game with no roof is a
 * gap, not a pending decision. NRG Stadium is Reliant Stadium's current name,
 * listed in case nflverse catches up.
 */
const ROOF_UNDECIDED_VENUES = Object.freeze([
  'AT&T Stadium', 'Lucas Oil Stadium', 'Mercedes-Benz Stadium',
  'NRG Stadium', 'Reliant Stadium', 'State Farm Stadium',
]);

/**
 * Pure invariant (#1725): schedule rows that name a venue but carry no roof.
 * `isIndoorGame` reads a NULL roof as outdoors, so a dome with no roof gets
 * weather it can never have. Exempt: a venue nflverse leaves undecided until
 * game week (ROOF_UNDECIDED_VENUES) while its kickoff is still in the future
 * (`now`), and a deliberately unmapped non-US venue (no weather job runs
 * there, so its roof is moot). Anything else is a defect. Called by
 * `syncScheduleFromNflverse`, which warns for each offending game.
 */
function venueWithoutRoof(scheduleRows, { now = new Date() } = {}) {
  return (scheduleRows || []).filter((row) => {
    if (!row.venue || row.roof) return false;
    const pending = row.kickoffAt && row.kickoffAt.getTime() > now.getTime();
    if (pending && ROOF_UNDECIDED_VENUES.includes(row.venue)) return false;
    if (venueCoordinates.isKnownVenue(row.venue) && !venueCoordinates.coordinatesForVenue(row.venue)) return false;
    return true;
  });
}

/**
 * Backfill one season's schedule into nfl_games from games.csv — free (no
 * Tank01 quota) and complete even for weeks whose kickoff times are still
 * placeholders (week 18 is listed at Sunday 1pm ET until flexed; Tank01's
 * feed drops those games entirely, and so does the ESPN scoreboard schedule
 * sync (it skips timeValid: false events), which is how 2026 ended up with no
 * week-18 rows and every bye underivable). INSERT-only: an existing row keeps
 * its synced kickoff, so this can run any time without degrading live data,
 * and a later schedule sync (ESPN, once the game is flexed to a real time)
 * still corrects placeholder times. Bye derivation needs every week's ROW to
 * exist, not exact times.
 *
 * Sync run module (ADR 0036): runSyncJob owns fetch/apply, the transaction,
 * the advisory lock and the one data_sync_runs row per run, job
 * 'schedule-nflverse'. This is one fetch (the CSV), so any fetch or parse
 * throw is tagged fetch_failed by the module with no special handling here.
 * The single unit (every row this file produced) writes in one transaction
 * under NFL_GAMES_BULK_WRITE_LOCK — the same lock syncSchedule (ESPN)
 * takes, so a run of each source started together serializes instead of
 * interleaving its upserts of the same season's games (#1203).
 */
async function syncScheduleFromNflverse({ season, now = new Date() }) {
  const { results: [schedule] } = await runSyncJob({
    job: 'schedule-nflverse',
    lock: NFL_GAMES_BULK_WRITE_LOCK,
    fetch: () => fetchScheduleFromNflverseUnits({ season, now }),
    apply: (client, unit) => applyScheduleFromNflverseUnit(client, unit),
  });
  return schedule;
}

/**
 * The roof invariant (#1725) at the point the rows are built: one console.warn
 * per offending GAME (both perspectives share a game key). Log only, the run
 * stays ok: a missing roof must not stop the venue, kickoff and rest-day fill.
 */
function warnVenueWithoutRoof(scheduleRows, { now }) {
  const seen = new Set();
  for (const row of venueWithoutRoof(scheduleRows, { now })) {
    if (seen.has(row.gameKey)) continue;
    seen.add(row.gameKey);
    const home = row.homeAway === 'home' ? row.nflTeam : row.opponent;
    const away = row.homeAway === 'home' ? row.opponent : row.nflTeam;
    console.warn(`nflverse schedule: ${row.season} week ${row.week} ${away} @ ${home} has venue "${row.venue}" but no roof`);
  }
}

/** fetch() for the schedule-nflverse job: the CSV fetch and parse, before any transaction or lock. */
async function fetchScheduleFromNflverseUnits({ season, now = new Date() }) {
  const rows = parseCsv(await fetchCsvText(NFLVERSE_GAMES_URL));
  const scheduleRows = buildScheduleRows(rows, { season });
  warnVenueWithoutRoof(scheduleRows, { now });
  return [{ season, scheduleRows }];
}

/**
 * apply(client, unit) for the schedule-nflverse job: runs inside
 * runSyncJob's withTransaction, after the module has already taken
 * NFL_GAMES_BULK_WRITE_LOCK on this client. Same per-row upsert as before,
 * unchanged — still never overwrites `opponent` or `kickoff_at` on an
 * existing row (a Tank01-synced kickoff stays authoritative), and the ON
 * CONFLICT branch still only fills in the additive game-context columns,
 * each COALESCEd so a null in this file cannot erase a value already there —
 * just run on the transaction client instead of the bare pool.
 */
async function applyScheduleFromNflverseUnit(client, { season, scheduleRows }) {
  let rowsInserted = 0;
  let contextUpdated = 0;
  for (const game of scheduleRows) {
    const res = await client.query(
      `INSERT INTO "nfl_games"
         ("season", "week", "nfl_team", "opponent", "kickoff_at",
          "game_key", "home_away", "neutral_site", "venue", "roof", "surface", "rest_days")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT ("season", "week", "nfl_team")
       DO UPDATE SET "game_key" = COALESCE(EXCLUDED."game_key", "nfl_games"."game_key"),
                     "home_away" = COALESCE(EXCLUDED."home_away", "nfl_games"."home_away"),
                     "neutral_site" = COALESCE(EXCLUDED."neutral_site", "nfl_games"."neutral_site"),
                     "venue" = COALESCE(EXCLUDED."venue", "nfl_games"."venue"),
                     "roof" = COALESCE(EXCLUDED."roof", "nfl_games"."roof"),
                     "surface" = COALESCE(EXCLUDED."surface", "nfl_games"."surface"),
                     "rest_days" = COALESCE(EXCLUDED."rest_days", "nfl_games"."rest_days")
       RETURNING ("xmax" = 0) AS "inserted"`,
      [
        game.season, game.week, game.nflTeam, game.opponent, game.kickoffAt,
        game.gameKey, game.homeAway, game.neutralSite, game.venue, game.roof,
        game.surface, game.restDays,
      ]
    );
    // xmax = 0 on the returned tuple distinguishes a fresh INSERT from an
    // upsert that took the DO UPDATE branch, so the counts stay meaningful now
    // that existing rows are touched to fill in context.
    const inserted = res.rows && res.rows[0] ? res.rows[0].inserted === true : (res.rowCount || 0) > 0;
    if (inserted) rowsInserted += 1;
    else contextUpdated += 1;
  }
  return { season: Number(season), gamesInFile: scheduleRows.length / 2, rowsInserted, contextUpdated };
}

/**
 * Pure: one combined-file player row -> our full flat stat line, mirroring
 * what normalizeTank01Stats + normalizeTank01IdpStats produce for a live
 * week, plus keys Tank01 can't supply (exact FG distances without a
 * play-by-play scan). Two-point conversions: the Tank01 box now carries them
 * per category when Tank01 reports one (#2244), but omits the field otherwise,
 * so this builder still owns the authoritative count. Not
 * idpFumbleRecovery's source: this file's fumble_recovery_opp is opponent-only,
 * Tank01's fumblesRecovered is not and no longer feeds the key (#2002).
 *
 * Semantics matched to the Tank01 normalizers where the sources differ:
 * - fumbles = fumbles_lost_total (all lost fumbles, any category).
 * - soloTackle = def_tackles_solo + def_tackles_with_assist. nflverse files a
 *   tackle credited with an assist under def_tackles_with_assist, which is in
 *   neither def_tackles_solo nor def_tackle_assists; Tank01 and ESPN count it
 *   as solo (27 of 33 week 5 solo-tackle disagreements, #2244), so the
 *   correction pass must too or it erases them from every corrected week.
 * - returnTDs = special_teams_tds — one total, where the Tank01 normalizer
 *   adds Punting.puntReturnTD and Kicking.kickReturnTD (#2200).
 * - idpDefensiveTD = def_tds + fumble_recovery_tds. Measured against the
 *   pinned stats_player_week_2025.csv (19,421 rows, quote-aware parse):
 *   `def_tds` counts interception-return (and other non-fumble) defensive
 *   TDs — 30 of its 31 nonzero rows carry an interception — while a
 *   fumble-return TD lives ONLY in `fumble_recovery_tds` (16 of 17 nonzero
 *   `fumble_recovery_tds` rows have `def_tds` 0). Neither column alone is
 *   "the total"; the sum mirrors Tank01's whole `defTD` and ESPN's whole
 *   `defensiveTouchdowns`, and an interception-return touchdown counts as
 *   both idpInterception and idpDefensiveTD (ruling, issue #1386 —
 *   CONTEXT.md **IDP**). Individual blocked-kick-return TDs aren't
 *   separately attributed, same as the other two writers.
 * - twoPointReturn has no nflverse weekly column, so no key: a correction keeps
 *   the stored box value (#2751).
 * - The TD-length bonus arrays (passingTDLengths etc.) need play-by-play
 *   and are omitted — they score 0 points under default rules, and no
 *   league has scored matchups on backfilled seasons.
 * - target_share/air_yards_share/wopr/EPA (readNflverseShareAndEpa, #1706):
 *   this builder reads the row fresh from the same combined file the nightly
 *   finalization pass does, so it emits the six keys directly - a full-week
 *   rewrite (the Tue/Wed correction pass, or the backfill script) must not be
 *   the one nflverse-only key group it silently erases (review issue #1706 f2).
 */
function normalizeNflversePlayerStats(row) {
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  // Opportunity/role columns are OPTIONAL, so they use a null-preserving
  // reader rather than `num`: a season whose file lacks `targets` must record
  // "we don't know his target share", not "he had zero targets". The
  // projection engine reads the presence of these keys to decide whether it
  // has role data at all (see projectionFeatures.hasRoleSignal), and a
  // fabricated 0 would make a missing column look like a benching.
  const usage = (v) => {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const solo = num(row.def_tackles_solo) + num(row.def_tackles_with_assist);
  return {
    // Not scored by any rule (calculateFantasyPoints ignores unknown keys) —
    // carried purely as projection features. Same for gameTeam/gameOpponent:
    // who a line was earned FOR and AGAINST, so a stat row is self-describing
    // without a join. Home/away deliberately stays OUT of the jsonb; it's read
    // from nfl_games, which is the one place it can be corrected.
    gameTeam: optionalTeamAbbr(row.team),
    gameOpponent: optionalTeamAbbr(row.opponent_team),
    usagePassAttempts: usage(row.attempts),
    usageCompletions: usage(row.completions),
    usageCarries: usage(row.carries),
    usageTargets: usage(row.targets),
    usageAirYards: usage(row.receiving_air_yards),
    passingYards: num(row.passing_yards),
    passingTDs: num(row.passing_tds),
    interceptions: num(row.passing_interceptions),
    passingTwoPt: num(row.passing_2pt_conversions),
    rushingYards: num(row.rushing_yards),
    rushingTDs: num(row.rushing_tds),
    rushingTwoPt: num(row.rushing_2pt_conversions),
    receivingYards: num(row.receiving_yards),
    receivingTDs: num(row.receiving_tds),
    receptions: num(row.receptions),
    receivingTwoPt: num(row.receiving_2pt_conversions),
    fumbles: num(row.fumbles_lost_total),
    fieldGoal: num(row.fg_made),
    fieldGoalMissed: num(row.fg_missed),
    fieldGoalDistances: parseFgMadeList(row.fg_made_list),
    extraPoint: num(row.pat_made),
    extraPointMissed: num(row.pat_missed),
    returnTDs: num(row.special_teams_tds),
    puntReturns: num(row.punt_returns),
    puntReturnYards: num(row.punt_return_yards),
    kickReturns: num(row.kickoff_returns),
    kickReturnYards: num(row.kickoff_return_yards),
    soloTackle: solo,
    assistedTackle: num(row.def_tackle_assists),
    idpSack: num(row.def_sacks),
    idpInterception: num(row.def_interceptions),
    forcedFumble: num(row.def_fumbles_forced),
    idpFumbleRecovery: num(row.fumble_recovery_opp),
    passDeflection: num(row.def_pass_defended),
    qbHit: num(row.def_qb_hits),
    tacklesForLoss: num(row.def_tackles_for_loss),
    idpDefensiveTD: num(row.def_tds) + num(row.fumble_recovery_tds),
    idpSackYards: num(row.def_sack_yards),
    idpTacklesForLossYards: num(row.def_tackles_for_loss_yards),
    idpFumbleReturnYards: num(row.fumble_recovery_yards_opp),
    idpInterceptionReturnYards: num(row.def_interception_yards),
    idpSafety: num(row.def_safeties),
    ...readNflverseShareAndEpa(row),
  };
}

/**
 * Pure: combined-file player rows (already filtered to one season/week) ->
 * full stat-line updates for players we know, via the same gsis -> espn ->
 * players.external_id join the finalization pass uses.
 */
function buildFullStatUpdates({ rows, crosswalk, knownPlayersByExternalId }) {
  const updates = [];
  for (const row of rows || []) {
    const gsisId = row.player_id;
    if (!gsisId || gsisId === '0') continue;
    const espnId = crosswalk.get(gsisId);
    if (!espnId) continue;
    const playerId = knownPlayersByExternalId.get(String(espnId));
    if (!playerId) continue;
    updates.push({ playerId, stats: normalizeNflversePlayerStats(row) });
  }
  return updates;
}

/**
 * Pure: team-week rows (one per team side, already filtered to one
 * season/week) -> DST stat lines keyed by OUR team abbreviation, mirroring
 * normalizeTank01DstStats: a team's def_* columns are its own defense;
 * everything it ALLOWED (yards, points, blocked kicks it forced) comes from
 * the opponent's row in the same game. Net yards allowed = the opponent's
 * passing_yards + sack_yards_lost (negative) + rushing_yards, the standard
 * net-total-yards identity. Points allowed come from the games file's final
 * scores (`scoresByGameId`); a game missing from it yields no DST rows —
 * better no row than one scored with pointsAllowed 0, which the tiers would
 * pay 10 points for. `playerRows` (the same game's player rows) feed
 * defensiveTD's fumble-return TDs; omitted, only def_tds and special_teams_tds count.
 */
function buildDstStatUpdates({ teamRows, playerRows, scoresByGameId }) {
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const byGameAndTeam = new Map();
  for (const row of teamRows || []) {
    byGameAndTeam.set(`${row.game_id}:${row.team}`, row);
  }
  const updates = [];
  for (const row of teamRows || []) {
    const opponent = byGameAndTeam.get(`${row.game_id}:${row.opponent_team}`);
    const score = scoresByGameId && scoresByGameId.get(row.game_id);
    if (!opponent || !score) continue;
    const pointsAllowed = row.team === score.homeTeam ? score.awayScore : score.homeScore;
    if (!Number.isFinite(pointsAllowed)) continue;
    updates.push({
      teamAbbr: nflverseTeamToOurAbbr(row.team),
      stats: {
        // Unscored, same as on the player rows: which unit this line belongs to
        // and who it was earned against.
        gameTeam: optionalTeamAbbr(row.team),
        gameOpponent: optionalTeamAbbr(row.opponent_team),
        sack: num(row.def_sacks),
        interceptionReturn: num(row.def_interceptions),
        fumbleRecovery: num(row.fumble_recovery_opp),
        // def_tds excludes fumble-return TDs, but the team-week fumble_recovery_tds
        // also counts offensive players recovering a teammate's fumble, so add only
        // player-row TDs from opponent recoveries (the fumbleRecovery key above reads
        // fumble_recovery_opp too) (#1386 f1, #2218).
        // ponytail: a defender scoring on a teammate's fumbled return (own recovery by
        // the defense) is not counted; upgrade path is play-by-play.
        // A DEF is defense and special teams (CONTEXT.md), so a kick, punt or blocked-kick
        // return TD counts too; no 2024-2026 row carries one in both columns.
        defensiveTD: num(row.def_tds) + num(row.special_teams_tds) + (playerRows || [])
          .filter((p) => p.team === row.team && num(p.fumble_recovery_opp) > 0)
          .reduce((sum, p) => sum + num(p.fumble_recovery_tds), 0),
        safety: num(row.def_safeties),
        blockedKick: num(opponent.fg_blocked) + num(opponent.pat_blocked) + num(opponent.pt_blocked),
        pointsAllowed,
        yardsAllowed:
          num(opponent.passing_yards) + num(opponent.sack_yards_lost) + num(opponent.rushing_yards),
      },
    });
  }
  return updates;
}

/**
 * Pure: one (season, week)'s nflverse rows -> one unit per game. Team rows
 * carry the game id; a player row joins its game through its team and the week
 * (the file has no game id on player rows). Player rows whose team has no team
 * row this week land in one trailing unit with `gameId: null`, so no row the
 * old whole-week loop wrote is silently dropped. Each unit holds both teams'
 * rows, which is what buildDstStatUpdates needs for a DST line.
 */
function buildCorrectionUnits({ weekPlayerRows, weekTeamRows }) {
  const gameByTeam = new Map();
  const units = new Map();
  for (const row of weekTeamRows) {
    gameByTeam.set(row.team, row.game_id);
    if (!units.has(row.game_id)) units.set(row.game_id, { gameId: row.game_id, playerRows: [], teamRows: [] });
    units.get(row.game_id).teamRows.push(row);
  }
  const unassigned = { gameId: null, playerRows: [], teamRows: [] };
  for (const row of weekPlayerRows) {
    const gameId = gameByTeam.get(row.team);
    (gameId === undefined ? unassigned : units.get(gameId)).playerRows.push(row);
  }
  const list = [...units.values()];
  if (unassigned.playerRows.length > 0) list.push(unassigned);
  return list;
}

/**
 * Pure: one unit's stat lines, the ones applyNflverseFullWeek writes. `players`
 * are the crosswalk-matched player lines (position from positionById); `dst` are
 * the game's DST lines, each on its team's DEF player id (no DEF row this week,
 * no line), position 'DEF'.
 */
function buildNflverseUnitLines(unit) {
  const { playerRows, teamRows, scoresByGameId, crosswalk, idByExternal, positionById, defByTeamCode } = unit;
  const playerUpdates = buildFullStatUpdates({
    rows: playerRows,
    crosswalk,
    knownPlayersByExternalId: idByExternal,
  });
  const dstTargets = [];
  for (const { teamAbbr, stats } of buildDstStatUpdates({ teamRows, playerRows, scoresByGameId })) {
    // Fold the lookup side through the same resolver the shared builder keys on,
    // so the two stay in one vocabulary no matter what buildDstStatUpdates emits.
    const defRow = defByTeamCode.get(normalizeNflTeam(teamAbbr));
    if (defRow) dstTargets.push({ playerId: defRow.id, stats });
  }
  return {
    players: playerUpdates.map(({ playerId, stats }) => ({ playerId, fresh: stats, position: positionById.get(playerId) })),
    dst: dstTargets.map(({ playerId, stats }) => ({ playerId, fresh: stats, position: 'DEF' })),
  };
}

/**
 * apply(db, unit) for the 'nflverse-correction' Sync run: one game's COMPLETE
 * player_stats rows from already-fetched nflverse data - full stat lines for
 * every crosswalk-matched player plus the game's DST rows - on the unit's own
 * transaction client (ADR 0036). The write module (source
 * 'nflverse-correction') replaces the keys nflverse owns and carries the rest
 * of the prior line: the snap keys, and the play-by-play TD-length arrays up
 * to their TD count (TD_LENGTH_COUNTS, playerStatsWrite.service.js; a longer
 * list is dropped). The prior lines are read here on the same client, for
 * just this unit's rows.
 * No league re-score, no play events.
 */
async function applyNflverseFullWeek(db, unit) {
  const { season, week, gameId } = unit;
  try {
    const { players, dst } = buildNflverseUnitLines(unit);

    // The write module keeps what a wholesale nflverse rewrite must not
    // destroy: the snap keys, which nflverse's weekly file has no equivalent
    // for, and the play-by-play TD-length arrays up to their TD count
    // (TD_LENGTH_COUNTS in playerStatsWrite.service.js; a longer list is
    // dropped). This function reads the prior line on the same client, for
    // just this unit's rows (#1760). No caller chooses a carry list.
    const priorByPlayer = new Map();
    const ids = [...players.map((l) => l.playerId), ...dst.map((l) => l.playerId)];
    if (ids.length > 0) {
      const existing = await db.query(
        `SELECT "player_id", "stats" FROM "player_stats"
         WHERE "season" = $1 AND "week" = $2 AND "player_id" = ANY($3)`,
        [season, week, ids]
      );
      for (const row of existing.rows) priorByPlayer.set(row.player_id, row.stats || {});
    }

    let playersUpdated = 0;
    for (const { playerId, fresh, position } of players) {
      const written = await upsertPlayerStats(db, {
        playerId, season, week, source: 'nflverse-correction', fresh, prior: priorByPlayer.get(playerId) || null, position,
      });
      if (written) playersUpdated += 1;
    }
    let dstUpdated = 0;
    for (const { playerId, fresh, position } of dst) {
      const written = await upsertPlayerStats(db, {
        playerId, season, week, source: 'nflverse-correction', fresh, prior: priorByPlayer.get(playerId) || null, position,
      });
      if (written) dstUpdated += 1;
    }
    return { gameId, playersUpdated, dstUpdated };
  } catch (err) {
    // Name the game on the failure: runSyncJob records only the unit's index and
    // message in detail.failed[], and an index means nothing to a reader.
    if (err && typeof err === 'object') {
      try { err.message = `game ${gameId}: ${err.message}`; } catch { /* frozen */ }
    }
    throw err;
  }
}

/**
 * Rewrite one (season, week) wholesale from nflverse's published CSVs -
 * offense, IDP, kicking and team-DST - as the Sync run 'nflverse-correction'
 * (ADR 0036): lock none, one unit per game, each unit in its own transaction,
 * one data_sync_runs row for the run. Its two callers are the Tue/Wed
 * correction pass (correctWeekFromNflverse) and scripts/backfill-weekly-stats.js.
 * A caller that already holds the season's rows (the backfill, across weeks)
 * passes `playerRows`/`teamRows`/`scoresByGameId`/`crosswalk`; anything omitted
 * is fetched here, before any transaction.
 *
 * Resolves to the run's counts, summed from its units' results:
 * `{ season, week, playersUpdated, dstUpdated, gamesInFile }`. A failed unit
 * rejects (runSyncJob records the run write_failed with that game named in
 * detail.failed); the games already applied stay applied.
 */
async function syncNflverseCorrection({
  season,
  week,
  playerRows,
  teamRows,
  scoresByGameId,
  crosswalk,
}) {
  let gamesInFile = 0;
  const { results } = await runSyncJob({
    job: 'nflverse-correction',
    lock: null,
    fetch: async () => {
      const [players, teams, scores, xwalk] = await Promise.all([
        playerRows || fetchPlayerWeekStatsForSeason(season, week),
        teamRows || fetchTeamWeekStatsForSeason(season, week),
        scoresByGameId || fetchGameScoresForSeason(season),
        crosswalk || fetchPlayersCrosswalk(),
      ]);
      const weekPlayerRows = filterRowsForWeek(players, { season, week });
      const weekTeamRows = filterRowsForWeek(teams, { season, week });
      const knownPlayers = await pool.query(
        `SELECT "id", "external_id", "position" FROM "players" WHERE "external_id" IS NOT NULL`
      );
      const idByExternal = new Map(knownPlayers.rows.map((r) => [String(r.external_id), r.id]));
      const positionById = new Map(knownPlayers.rows.map((r) => [r.id, r.position]));
      // The DEF-unit map, built by the SAME shared builder the live path uses
      // (scoring.loadDefUnitsByTeamCode), so the Team-code keying rule lives in one
      // place and the two paths cannot drift. nflverse spells Washington WAS, so the
      // lookup side (buildDstStatUpdates -> nflverseTeamToOurAbbr, which only
      // diverges on the Rams) already lands on WAS and keeps matching;
      // normalizeNflTeam('WAS') is a no-op.
      const defByTeamCode = await boxScoreApply.loadDefUnitsByTeamCode();
      const shared = { season, week, scoresByGameId: scores, crosswalk: xwalk, idByExternal, positionById, defByTeamCode };
      const units = buildCorrectionUnits({ weekPlayerRows, weekTeamRows }).map((u) => ({ ...shared, ...u }));
      gamesInFile = Math.floor(weekTeamRows.length / 2);
      return { units, detail: { season, week, gamesInFile, games: units.map((u) => u.gameId) } };
    },
    apply: (client, unit) => applyNflverseFullWeek(client, unit),
  });
  return {
    season,
    week,
    playersUpdated: results.reduce((n, r) => n + (r.playersUpdated || 0), 0),
    dstUpdated: results.reduce((n, r) => n + (r.dstUpdated || 0), 0),
    gamesInFile,
  };
}

/**
 * The free replacement for a Tank01 stat-correction re-sync: rebuild one
 * (season, week) wholesale from nflverse's published CSVs — offense, IDP,
 * kicking and team-DST — then re-score every affected league through
 * settle.service's existing correctWeek path.
 *
 * This is what takes the Tue/Wed correction pass from ~34 Tank01 calls a week
 * to zero. nflverse is also the more accurate source by then: it's the same
 * data the NFL's own corrections flow into, published nightly and "cleanest by
 * Thursday" per nflverse's docs.
 *
 * This always runs over weeks Tank01 already filled; the write module's
 * ownership table (source 'nflverse-correction') keeps the snap keys and the
 * play-by-play TD-length arrays up to their TD count (TD_LENGTH_COUNTS in
 * playerStatsWrite.service.js; a longer list is dropped), so no caller
 * chooses what to keep (#1760).
 *
 * @param {{season: number, week: number, rescoreLeagues?: boolean}} args
 */
async function correctWeekFromNflverse({
  season,
  week,
  rescoreLeagues = true,
}) {
  const applied = await syncNflverseCorrection({ season, week });
  if (!rescoreLeagues) return { ...applied, leaguesRescored: 0, corrected: [] };

  const leaguesResult = await pool.query(
    `SELECT "id" FROM "leagues" WHERE ${fantasySeasonLiveWhereSql()}`
  );
  const corrected = [];
  for (const league of leaguesResult.rows) {
    try {
      // A league with no matchup rows for this (season, week) takes the League lock and
      // returns at once, so it is safe to call broadly rather than pre-filtering.
      const outcome = await require('./settle.service').correctWeek({ leagueId: league.id, season, week });
      if (outcome.changes.length > 0) corrected.push(outcome);
    } catch (err) {
      console.error('nflverse correction: re-score failed for league %s:', league.id, err.message);
    }
  }
  return { ...applied, leaguesRescored: corrected.length, corrected };
}

/** Pure: is `date` in nflverse's own "nightly after each game day, cleanest
 * by Thursday" window (Monday-Thursday, UTC days like every other schedule here)? */
function isNflverseFinalizationDay(date = new Date()) {
  const day = date.getUTCDay();
  return day >= 1 && day <= 4;
}

/**
 * Scheduler entry point: for every in-season league, finalize the most
 * recently completed week's IDP stats via nflverse. Groups leagues by
 * (season, prior week) so each week's defense file is fetched once,
 * mirroring correction.service's resyncPriorWeeks grouping. A failure for
 * one (season, week) — nflverse unreachable, or that season's file not
 * published yet — is logged and skipped rather than aborting the pass.
 */
async function finalizePriorWeeks() {
  const leaguesResult = await pool.query(
    `SELECT "id", "current_season", "current_week" FROM "leagues"
     WHERE ${fantasySeasonLiveWhereSql()} AND "current_week" > 1`
  );
  const weeks = new Map();
  for (const league of leaguesResult.rows) {
    const week = league.current_week - 1;
    const key = `${league.current_season}:${week}`;
    if (!weeks.has(key)) weeks.set(key, { season: league.current_season, week });
  }

  if (weeks.size === 0) return { finalized: [] };

  // players.csv is not per season: one download serves every job in the pass.
  let crosswalks;
  try {
    crosswalks = await fetchIdCrosswalks();
  } catch (err) {
    console.error('nflverse finalization: players crosswalk failed:', err.message);
    return { finalized: [] };
  }

  const finalized = [];
  for (const { season, week } of weeks.values()) {
    try {
      const outcome = await syncNflverseWeek({ season, week, crosswalk: crosswalks.gsisToEspn });
      if (outcome.playersUpdated > 0) finalized.push(outcome);
    } catch (err) {
      console.error('nflverse finalization failed for %s week %s:', season, week, err.message);
      continue;
    }
    // The weekly patch has committed; a snap failure (its file 404s until PFR
    // publishes) is its own failure and must not unreport it.
    try {
      await syncNflverseSnaps({ season, week, pfrCrosswalk: crosswalks.pfrToEspn });
    } catch (err) {
      console.error('nflverse snaps failed for %s week %s:', season, week, err.message);
    }
  }
  return { finalized };
}

/**
 * Scheduler entry point for the current-week pass: for every in-season
 * league, patch the same nflverse-only keys `finalizePriorWeeks` does onto
 * the week the league is sitting on now, as soon as nflverse publishes them.
 * Groups leagues by (season, current week) so each week's file is fetched
 * once.
 *
 * Polls cheaply: one HEAD per season (`fetchPlayerWeekStatsVersion`), and a
 * week is downloaded and patched only when that version is one this job has
 * not already patched it at - the version rides on the run row's detail. So
 * the scheduler can ask every few minutes and the full files come down only
 * when nflverse republishes, which it does about an hour after each night's
 * last game (04:25-04:50 UTC after every 2026 prime-time game through week
 * 3, nflverse/nflverse-pbp update_data.yaml runs) - while that week's
 * live-scoring window (8 hours from the latest kickoff) is still open, so
 * the live re-score folds the patch in on its next tick.
 *
 * The write is `applyNflverseWeekUnit`'s read-merge-upsert, so everything
 * Tank01 wrote on the row stays, and the live box apply carries these keys
 * forward on its next rewrite (the write module's ownership table): the
 * two feeds never fight over a key.
 *
 * Its own Sync run job, 'nflverse-current-week', not 'nflverse-week': the
 * cadence gate reads the job's last ok row, so sharing the name would let
 * whichever daily pass ran first satisfy the other's gate for the day.
 *
 * Writes stats only, and deliberately re-scores nothing. The week is still
 * open, and the only re-score that fits an open week is the live one, which
 * prices lineups off the CURRENT roster: run outside a game window it would
 * move displayed scores for every drop or claim since the games were played,
 * and a pass landing just after advance-week would silently re-score the
 * final week. The patched keys reach matchups the way every other stat does
 * instead: the live window still open when nflverse publishes, or
 * advance-week's settle, which recomputes the week as played. A patch that
 * lands after the week went final is the Tue/Wed correction pass's to
 * announce.
 *
 * Only weeks with a kickoff in the last 7 days are checked: before the
 * season's first game nflverse has no file for it (a 404 retried on every
 * check), and a league whose commissioner never advanced past a
 * long-finished week has nothing left to gain from a re-pull.
 */
async function patchCurrentWeeks() {
  const leaguesResult = await pool.query(
    `SELECT "id", "current_season", "current_week" FROM "leagues"
     WHERE ${fantasySeasonLiveWhereSql()}`
  );
  const weeks = new Map(); // 'season:week' -> { season, week }
  for (const league of leaguesResult.rows) {
    const key = `${league.current_season}:${league.current_week}`;
    if (!weeks.has(key)) weeks.set(key, { season: league.current_season, week: league.current_week });
  }

  const versions = new Map(); // season -> Promise<version>, one HEAD per season
  const patched = [];
  for (const { season, week } of weeks.values()) {
    try {
      const played = await pool.query(
        `SELECT 1 FROM "nfl_games"
         WHERE "season" = $1 AND "week" = $2
           AND "kickoff_at" BETWEEN now() - interval '7 days' AND now()
         LIMIT 1`,
        [season, week]
      );
      if (!played.rows[0]) continue;
      if (!versions.has(season)) versions.set(season, fetchPlayerWeekStatsVersion(season));
      const version = await versions.get(season);
      if (version !== null) {
        const seen = await pool.query(
          `SELECT 1 FROM "data_sync_runs"
           WHERE "job" = 'nflverse-current-week' AND "ok" = true
             AND "detail"->>'version' = $1
             AND "detail"->>'season' = $2 AND "detail"->>'week' = $3
           LIMIT 1`,
          [version, String(season), String(week)]
        );
        if (seen.rows[0]) continue;
      }
      const { results: [patch] } = await runSyncJob({
        job: 'nflverse-current-week',
        lock: null,
        fetch: async () => ({ units: await fetchNflverseWeekUnit({ season, week }), detail: { version } }),
        apply: (client, unit) => applyNflverseWeekUnit(client, unit),
      });
      patched.push(patch);
    } catch (err) {
      console.error('nflverse current-week patch failed for %s week %s:', season, week, err.message);
    }
  }
  return { patched };
}

module.exports = {
  venueWithoutRoof,
  ROOF_UNDECIDED_VENUES,
  parseCsv,
  fetchPlayerWeekStatsForSeason,
  fetchTeamWeekStatsForSeason,
  fetchInjuriesLastUpdated,
  fetchInjuriesForSeason,
  fetchWeeklyRostersLastUpdated,
  fetchWeeklyRostersForSeason,
  fetchGameScoresForSeason,
  fetchIdCrosswalks,
  fetchPlayersCrosswalk,
  fetchSnapCountsForSeason,
  fetchPfrCrosswalk,
  buildIdCrosswalks,
  filterRowsForWeek,
  buildStatUpdates,
  buildSnapUpdates,
  syncNflverseSnaps,
  parseFgMadeList,
  nflverseTeamToOurAbbr,
  optionalTeamAbbr,
  nflverseTeamToScheduleAbbr,
  etKickoffToUtc,
  optionalNumber,
  optionalText,
  buildScheduleRows,
  syncScheduleFromNflverse,
  normalizeNflversePlayerStats,
  buildFullStatUpdates,
  buildDstStatUpdates,
  applyNflverseWeek,
  buildCorrectionUnits,
  buildNflverseUnitLines,
  applyNflverseFullWeek,
  syncNflverseCorrection,
  correctWeekFromNflverse,
  syncNflverseWeek,
  isNflverseFinalizationDay,
  finalizePriorWeeks,
  patchCurrentWeeks,
};
