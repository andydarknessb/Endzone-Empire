const express = require('express');
const pool = require('../modules/pool');
const { requireAuth, requirePlatformAdmin } = require('../modules/auth');
const { isTransientDatabaseError, withDatabaseRetry } = require('../modules/dbRetry');
const { SCORING_RULES, SCORING_PRESETS } = require('../services/scoringRules');
const feedSyncRuns = require('../services/feedSyncRuns.service');
const { wirePlays } = require('../services/boxScoreApply.service');
const matchupScoring = require('../services/matchupScoring.service');
const sportsdb = require('../services/sportsdb.service');
const adp = require('../services/adp.service');
const sleeper = require('../services/sleeper.service');
const season = require('../services/season.service');
const correction = require('../services/correction.service');
const nflverseSync = require('../services/nflverseSync.service');
const commissioner = require('../services/commissioner.service');
const montecarlo = require('../services/montecarlo.service');
const settleSvc = require('../services/settle.service');
const {
  isLeagueCommissioner,
  commissionerPredicate,
} = require('../services/leagueRole.service');
const { isMember, requireMember } = require('../services/leagueMembership.service');
const { requireFantasyLeague } = require('../services/leagueType');
const { createRateLimiter } = require('../modules/rateLimit');

const router = express.Router();
router.use(requireAuth);
// A pick'em-only league has no matchups or fantasy scoring: every write under
// /league/:id (matchups, score, correct-week, power-rankings, schedule,
// advance-week) fails closed with 409 PICKEM_ONLY_LEAGUE; reads pass untouched.
router.use('/league/:id', requireFantasyLeague());

// The commissioner or one of their co-commissioners. Responds 403 and returns
// false when the caller is neither, so callers can `if (!(await ...)) return;`.
async function requireLeagueCommissioner(req, res, leagueId) {
  if (!(await isLeagueCommissioner(pool, leagueId, req.user.id))) {
    res.status(403).json({ error: 'only the commissioner can do this' });
    return false;
  }
  return true;
}

function validSeasonWeek(req, res) {
  const season = Number(req.body && req.body.season);
  const week = Number(req.body && req.body.week);
  if (!Number.isInteger(season) || season < 2000 || season > 2100) {
    res.status(400).json({ error: 'season (integer year) is required' });
    return null;
  }
  if (!Number.isInteger(week) || week < 1 || week > 25) {
    res.status(400).json({ error: 'week must be an integer between 1 and 25' });
    return null;
  }
  return { season, week };
}

// POST /api/scoring/sync — pull weekly stats from RapidAPI into player_stats
router.post('/sync', requirePlatformAdmin, async (req, res) => {
  const sw = validSeasonWeek(req, res);
  if (!sw) return;
  try {
    const result = await feedSyncRuns.syncWeekStats(sw);
    // The plays' stat lines are server-internal (boxScoreApply wirePlays).
    res.json({ ...result, plays: wirePlays(result.plays) });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Stat sync failed:', error);
    res.status(500).json({ error: 'stat sync failed' });
  }
});

// POST /api/scoring/league/:id/matchups — generate this week's pairings (owner only)
router.post('/league/:id/matchups', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const sw = validSeasonWeek(req, res);
  if (!sw) return;
  const leagueId = Number(req.params.id);
  try {
    if (!(await requireLeagueCommissioner(req, res, leagueId))) return;
    const result = await matchupScoring.generateMatchups({ leagueId, ...sw });
    res.status(201).json(result);
  } catch (error) {
    // The phase refusal (#194) is a 409; map it like the sibling handlers do
    // rather than flattening every failure here into a 500.
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Matchup generation failed:', error);
    res.status(500).json({ error: 'matchup generation failed' });
  }
});

// POST /api/scoring/league/:id/score — compute head-to-head scores for the week
router.post('/league/:id/score', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const sw = validSeasonWeek(req, res);
  if (!sw) return;
  const leagueId = Number(req.params.id);
  try {
    if (!(await requireLeagueCommissioner(req, res, leagueId))) return;
    // A final week's Score of record moves only through a stat correction or a
    // manual correction (CONTEXT.md, Score of record): settle refuses it under the
    // League lock (rescoreLive), never on an unlocked read here.
    const result = await settleSvc.rescoreLive({ leagueId, season: sw.season, week: sw.week });
    res.json(result);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Matchup scoring failed:', error);
    res.status(500).json({ error: 'matchup scoring failed' });
  }
});

// POST /api/scoring/league/:id/correct-week — owner re-syncs a past week's
// stats and re-scores it (stat corrections). Settled matchups are re-scored
// too; changed scores are logged to the activity feed. Never re-runs waivers
// or rewrites playoff brackets — flipped playoff results alert the owner.
router.post('/league/:id/correct-week', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const sw = validSeasonWeek(req, res);
  if (!sw) return;
  const leagueId = Number(req.params.id);
  const correctionRequest = Object.freeze({ leagueId, season: sw.season, week: sw.week });
  const requestBody = { ...(req.body || {}) };
  try {
    const leagueResult = await withDatabaseRetry(() =>
      pool.query(
        `SELECT "current_season", "current_week", ${commissionerPredicate(2)} AS "is_commissioner"
         FROM "leagues" WHERE "id" = $1`,
        [correctionRequest.leagueId, req.user.id]
      )
    );
    const league = leagueResult.rows[0];
    if (!league || !league.is_commissioner) {
      return res.status(403).json({ error: 'only the commissioner can do this' });
    }
    correction.assertManualCorrectionWindow({
      requestedSeason: sw.season,
      requestedWeek: sw.week,
      activeSeason: league.current_season,
      activeWeek: league.current_week,
      timestamp: new Date(),
    });
    const { matchupId, homeScore, awayScore } = requestBody;
    const hasManualScores = matchupId !== undefined || homeScore !== undefined || awayScore !== undefined;
    if (hasManualScores) {
      const validScore = (value) => Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1000;
      if (!Number.isInteger(matchupId) || matchupId < 1 || !validScore(homeScore) || !validScore(awayScore)) {
        return res.status(400).json({
          error: 'matchupId and numeric homeScore/awayScore values between 0 and 1000 are required',
        });
      }
      const result = await commissioner.adjustMatchupScore({
        leagueId,
        userId: req.user.id,
        matchupId,
        homeScore: Number(homeScore),
        awayScore: Number(awayScore),
      });
      return res.json(result);
    }
    // No stat re-pull: the scheduled Tue/Wed nflverse pass (correction.service resyncPriorWeeks) keeps stats fresh; this re-scores the league from them (#2274).
    const result = await withDatabaseRetry(() => settleSvc.correctWeek(correctionRequest));
    res.json(result);
  } catch (error) {
    if (error instanceof correction.CorrectionWindowError) {
      return res.status(403).json({ code: error.code, message: error.message });
    }
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    if (isTransientDatabaseError(error)) {
      const attempts = error.databaseAttempts || 1;
      res.set('Retry-After', '1');
      return res.status(500).json({
        code: 'DATABASE_TEMPORARILY_UNAVAILABLE',
        message: `Score correction could not complete after ${attempts} database attempt${attempts === 1 ? '' : 's'}.`,
      });
    }
    console.error('Stat correction failed:', error);
    res.status(500).json({ error: 'stat correction failed' });
  }
});

// GET /api/scoring/rules — default rules plus the selectable presets
router.get('/rules', (req, res) => {
  res.json({ defaults: SCORING_RULES, presets: SCORING_PRESETS });
});

// POST /api/scoring/sync-schedule — pull the NFL schedule into nfl_games.
// source 'tank01' (default; the name is historic, the games now come from ESPN's
// free scoreboard, #2116) makes 18 unmetered requests and drops games whose
// kickoff time is still TBD; source 'nflverse' is free, insert-only, and
// covers TBD-time games (week 18) with placeholder kickoffs — use it to
// complete a season Tank01 left with schedule gaps (unfillable byes).
router.post('/sync-schedule', requirePlatformAdmin, async (req, res) => {
  const seasonYear = Number(req.body && req.body.season);
  if (!Number.isInteger(seasonYear) || seasonYear < 2000 || seasonYear > 2100) {
    return res.status(400).json({ error: 'season (integer year) is required' });
  }
  const source = req.body && req.body.source ? String(req.body.source) : 'tank01';
  if (!['tank01', 'nflverse'].includes(source)) {
    return res.status(400).json({ error: "source must be 'tank01' or 'nflverse'" });
  }
  try {
    const result = source === 'nflverse'
      ? await nflverseSync.syncScheduleFromNflverse({ season: seasonYear })
      : await feedSyncRuns.syncSchedule({ season: seasonYear });
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Schedule sync failed:', error);
    res.status(500).json({ error: 'schedule sync failed' });
  }
});

// POST /api/scoring/sync-players — discover/refresh the NFL player pool
router.post('/sync-players', requirePlatformAdmin, async (req, res) => {
  const seasonYear = Number(req.body && req.body.season);
  if (!Number.isInteger(seasonYear) || seasonYear < 2000 || seasonYear > 2100) {
    return res.status(400).json({ error: 'season (integer year) is required' });
  }
  try {
    const result = await feedSyncRuns.syncPlayers({ season: seasonYear });
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Player sync failed:', error);
    res.status(500).json({ error: 'player sync failed' });
  }
});

// POST /api/scoring/sync-photos — enrich the player pool with headshots and
// jersey numbers from TheSportsDB (matched by name). Safe to re-run.
router.post('/sync-photos', requirePlatformAdmin, async (req, res) => {
  try {
    const result = await sportsdb.syncPlayerPhotos();
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Photo sync failed:', error);
    res.status(500).json({ error: 'photo sync failed' });
  }
});

// POST /api/scoring/sync-season-stats — fill player_season_stats with real
// full-season lines from Sleeper. Optional body: { seasons: [2025, 2024] }.
router.post('/sync-season-stats', requirePlatformAdmin, async (req, res) => {
  const body = req.body || {};
  const opts = {};
  if (Array.isArray(body.seasons) && body.seasons.length) {
    opts.seasons = body.seasons.map(Number).filter((y) => Number.isInteger(y) && y >= 2000 && y <= 2100);
  }
  try {
    const result = await sleeper.syncSeasonStats(opts);
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Season-stats sync failed:', error);
    res.status(500).json({ error: 'season-stats sync failed' });
  }
});

// POST /api/scoring/sync-adp — refresh players.adp from the free FFC ADP feed.
// Optional body: { format: 'half-ppr'|'ppr'|'standard'|..., teams, year }.
router.post('/sync-adp', requirePlatformAdmin, async (req, res) => {
  const body = req.body || {};
  const opts = {};
  if (body.format) opts.format = String(body.format);
  if (body.teams) opts.teams = Number(body.teams);
  if (body.year) opts.year = Number(body.year);
  try {
    const result = await adp.syncAdp(opts);
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('ADP sync failed:', error);
    res.status(500).json({ error: 'adp sync failed' });
  }
});

// POST /api/scoring/backfill-seasons — roll up completed prior seasons'
// weekly stats into player_season_stats (powers the quick-view dialog's
// "Previous Seasons" tab). One-time / on-demand; optional `currentSeason`
// body sets the cutoff (defaults to the newest league's current season).
router.post('/backfill-seasons', requirePlatformAdmin, async (req, res) => {
  const raw = req.body && req.body.currentSeason;
  let currentSeason;
  if (raw !== undefined) {
    currentSeason = Number(raw);
    if (!Number.isInteger(currentSeason) || currentSeason < 2000 || currentSeason > 2100) {
      return res.status(400).json({ error: 'currentSeason must be an integer year' });
    }
  }
  try {
    const result = await feedSyncRuns.syncPlayerSeasonStats({ currentSeason });
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Season backfill failed:', error);
    res.status(500).json({ error: 'season backfill failed' });
  }
});

// POST /api/scoring/sync-injuries — refresh player injury designations
router.post('/sync-injuries', requirePlatformAdmin, async (req, res) => {
  try {
    const result = await feedSyncRuns.syncInjuries();
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Injury sync failed:', error);
    res.status(500).json({ error: 'injury sync failed' });
  }
});

// GET /api/scoring/league/:id/standings — record, PF/PA, streak, ranks
router.get('/league/:id/standings', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  try {
    await requireMember(pool, { leagueId, userId: req.user.id });
    const leagueResult = await pool.query(
      `SELECT "playoff_teams", "regular_season_weeks", "season_status", "current_week"
       FROM "leagues" WHERE "id" = $1`,
      [leagueId]
    );
    if (!leagueResult.rows[0]) return res.status(404).json({ error: 'league not found' });
    const standings = await season.getStandings({ leagueId });
    const playoffTeams = leagueResult.rows[0].playoff_teams;
    // Once the bracket exists its seeds are fixed (#2547); until then the seed
    // is the live rank.
    const seeds = await season.getPlayoffSeeds({ leagueId });
    const playoffSeed = (s) => {
      if (seeds.size > 0) return seeds.get(s.teamId) ?? null;
      return s.rank <= playoffTeams ? s.rank : null;
    };
    res.json({
      league: leagueResult.rows[0],
      standings: standings.map((s) => ({ ...s, playoffSeed: playoffSeed(s) })),
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error fetching standings', error);
    res.status(500).json({ error: 'failed to fetch standings' });
  }
});

// GET /api/scoring/league/:id/power-rankings — latest Monte Carlo run:
// rankings with playoff/title odds. 404 until the first run has stored one.
router.get('/league/:id/power-rankings', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  try {
    const viewerTeam = await requireMember(pool, { leagueId, userId: req.user.id });
    const latest = await montecarlo.getLatestPowerRankings({ leagueId });
    if (!latest) return res.status(404).json({ error: 'no power rankings computed yet' });
    // Avatars are overlaid from the live teams table rather than baked into
    // the stored run (league_analytics.data) — same reasoning as league
    // history's champion avatar: a frozen snapshot shouldn't need updating
    // every time someone changes their avatar.
    const avatarsResult = await pool.query(
      `SELECT "id", "avatar_url", "avatar_static_url" FROM "teams" WHERE "league_id" = $1`,
      [leagueId]
    );
    const avatarsByTeam = new Map(avatarsResult.rows.map((t) => [t.id, t]));
    const rankings = latest.data.rankings.map((r) => ({
      ...r,
      avatarUrl: avatarsByTeam.get(r.teamId)?.avatar_url ?? null,
      avatarStaticUrl: avatarsByTeam.get(r.teamId)?.avatar_static_url ?? null,
    }));
    res.json({ ...latest, data: { ...latest.data, rankings }, viewerTeamId: viewerTeam.id });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Power rankings fetch failed:', error);
    res.status(500).json({ error: 'failed to fetch power rankings' });
  }
});

// GET /api/scoring/league/:id/recap — latest stored weekly recap (member only)
router.get('/league/:id/recap', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const recap = require('../services/recap.service');
    const latest = await recap.getLatestRecap({ leagueId });
    if (!latest) return res.status(404).json({ error: 'no recap generated yet' });
    res.json(latest);
  } catch (error) {
    console.error('Recap fetch failed:', error);
    res.status(500).json({ error: 'failed to fetch recap' });
  }
});

// Each rebuild is a paid Claude call, so the budget is per League. It counts
// only after the commissioner check, so a member's refused attempt cannot
// spend the commissioner's rebuilds.
const recapRebuildLimiter = createRateLimiter({
  name: 'recap-rebuild',
  windowMs: 60 * 60 * 1000,
  max: 5,
  // Keyed on the parsed id: the route takes any digit string, so 7, 07 and 007 are one League.
  keyFn: (req) => `league:${Number(req.params.id)}`,
});

// POST /api/scoring/league/:id/recap — commissioner rebuilds the stored
// recap for a finalized week of the current season, on demand. Calls the
// silent compute-and-store path (#1409) directly, never generateWeeklyRecap:
// no feed entry, no member notification, so a correction made outside the
// scheduled pass never re-announces itself. Refused 409 when the requested
// week has no finalized matchup in the current season, the same status the
// rest of the commissioner tooling uses for a settled/unsettled week-state
// conflict (commissioner.service.js's "cannot edit a settled week").
//
// `season`, when the caller sends one, must name the league's CURRENT season
// (formal-001 f3): the client sends the season of the recap it has on
// screen, and a league between rollover and its first recap of the new
// season can be showing an OLDER season's recap. Substituting the current
// season silently there would rebuild a different season's week than the one
// on screen; refusing instead lets the client explain why. `season` stays
// optional so this always resolves to the current season when omitted.
router.post('/league/:id/recap', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  const week = Number(req.body && req.body.week);
  if (!Number.isInteger(week) || week < 1 || week > 25) {
    return res.status(400).json({ error: 'week must be an integer between 1 and 25' });
  }
  const seasonRaw = req.body && req.body.season;
  const requestedSeason = seasonRaw === undefined || seasonRaw === null ? null : Number(seasonRaw);
  if (requestedSeason !== null && (!Number.isInteger(requestedSeason) || requestedSeason < 2000 || requestedSeason > 2100)) {
    return res.status(400).json({ error: 'season must be an integer year' });
  }
  try {
    if (!(await requireLeagueCommissioner(req, res, leagueId))) return;
    let admitted = false;
    // A Redis error in production calls next(error): rethrow it so the catch below answers 500, never a rebuild.
    await recapRebuildLimiter(req, res, (error) => { if (error) throw error; admitted = true; });
    if (!admitted) return;
    const leagueResult = await pool.query(
      `SELECT "current_season" FROM "leagues" WHERE "id" = $1`,
      [leagueId]
    );
    if (!leagueResult.rows[0]) return res.status(404).json({ error: 'league not found' });
    const { current_season: season } = leagueResult.rows[0];
    if (requestedSeason !== null && requestedSeason !== season) {
      return res.status(409).json({ error: 'that recap is not from the current season' });
    }
    const recap = require('../services/recap.service');
    const data = await recap.computeAndStoreWeeklyRecap({ leagueId, season, week });
    if (!data) return res.status(409).json({ error: 'week is not finalized' });
    res.json({ season, week, data });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Recap rebuild failed:', error);
    res.status(500).json({ error: 'failed to rebuild recap' });
  }
});

// POST /api/scoring/league/:id/power-rankings — owner recomputes on demand
const powerRankingsLimiter = createRateLimiter({ name: 'power-rankings', windowMs: 60 * 1000, max: 5 });
router.post('/league/:id/power-rankings', powerRankingsLimiter, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  try {
    if (!(await requireLeagueCommissioner(req, res, leagueId))) return;
    const data = await montecarlo.computeLeagueOdds({ leagueId });
    if (!data) return res.status(409).json({ error: 'league is not ready for simulations' });
    res.json(data);
  } catch (error) {
    console.error('Power rankings compute failed:', error);
    res.status(500).json({ error: 'failed to compute power rankings' });
  }
});

// POST /api/scoring/league/:id/schedule — owner generates the full regular season
router.post('/league/:id/schedule', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  try {
    if (!(await requireLeagueCommissioner(req, res, leagueId))) return;
    const result = await season.generateRegularSeason({ leagueId });
    res.status(201).json(result);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Season scheduling failed:', error);
    res.status(500).json({ error: 'season scheduling failed' });
  }
});

// POST /api/scoring/league/:id/advance-week — owner closes out the current
// week: scores it under league rules, finalizes, then advances (playoff
// rounds are created/advanced automatically)
router.post('/league/:id/advance-week', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'league id must be a positive integer' });
  }
  const leagueId = Number(req.params.id);
  // The week the commissioner saw; absent from older bundles, which get the week the League showed before the lock.
  const bodyWeek = req.body && req.body.week;
  if (!(bodyWeek === undefined || (Number.isInteger(bodyWeek) && bodyWeek >= 1))) {
    return res.status(400).json({ error: 'week must be a positive integer' });
  }
  try {
    if (!(await requireLeagueCommissioner(req, res, leagueId))) return;
    // An older bundle sends no week: the week the League showed before the lock is the
    // expected week, so a replay that read the same week is refused under the lock.
    const expectedWeek = bodyWeek === undefined
      ? (await pool.query(`SELECT "current_week" FROM "leagues" WHERE "id" = $1`, [leagueId])).rows[0]?.current_week
      : bodyWeek;
    // The Commissioner's override (#3268) is read only after the commissioner check above.
    const force = req.body && req.body.force;
    if (force !== undefined && typeof force !== 'boolean') {
      return res.status(400).json({ error: 'force must be a boolean' });
    }
    const notFinal = await settleSvc.unsettledMatchupCount({ leagueId, week: expectedWeek }, pool);
    if (notFinal > 0 && force !== true) {
      return res.status(409).json({ error: `Week ${expectedWeek} has ${notFinal} games not final` });
    }
    const forced = force === true && notFinal > 0 ? { notFinal } : undefined;
    const { scored, advance } = await settleSvc.settleWeek(
      forced ? { leagueId, expectedWeek, forced } : { leagueId, expectedWeek }
    );
    res.json({ scored, ...advance });
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Advance week failed:', error);
    res.status(500).json({ error: 'failed to advance week' });
  }
});

module.exports = router;
