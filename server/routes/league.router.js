const express = require('express');
const crypto = require('crypto');
const pool = require('../modules/pool');
const { leagueWrite, LeagueBusyError } = require('../modules/leagueWrite');
const { validateTeamName } = require('../services/teamName');
const clock = require('../modules/clock');
const { requireAuth } = require('../modules/auth');
const { createRateLimiter, createFailureLimiter } = require('../modules/rateLimit');
const projectionService = require('../services/projection.service');
const { poolPointsFor } = require('../services/poolProjection');
const {
  VALID_SCORING_PRESETS,
  VALID_DISCOVER_SORTS,
  validateCreateOptions,
  discoverLeagues,
  previewLeagueByInviteCode,
  VALID_DISCOVER_TYPES,
  joinPublicLeague,
  listJoinRequests,
  decideJoinRequest,
} = require('../services/discovery.service');
const { resolveMinTeams, createSizeError } = require('../services/leagueSize');
const { resolveNflSeasonPointer } = require('../services/pickemSeason.service');
const {
  grantCoCommissioner,
  revokeCoCommissioner,
} = require('../services/leagueRole.service');
const { isMember, joinLeague, MembershipError } = require('../services/leagueMembership.service');
const { assertFantasyLeague } = require('../services/leagueType');
const { parseSettingsPatch, updateLeagueSettings, LeagueSettingsError } = require('../services/leagueSettings.service');
const { listLeagueChatFeed, listCombinedDraftFeed } = require('../services/leagueFeed');
// Kept whole (not destructured), the same test-seam convention playerCard.
// service.js documents: a destructured binding is captured at require time
// and a test can no longer mock it afterwards, and leagueDetail.test.js
// (#1499) mocks leagueDetailService.leagueDetail directly to test the
// route's wiring apart from the module's own logic.
const leagueDetailService = require('../services/leagueDetail.service');
const leagueBracketService = require('../services/leagueBracket.service');
const matchupDetailService = require('../services/matchupDetail.service');
// Kept whole for the same test-seam reason as leagueDetailService above.
const homeStatus = require('../services/homeStatus.service');

const router = express.Router();
router.use(requireAuth);

function intParam(value) {
  return /^\d+$/.test(String(value)) ? Number(value) : null;
}

/**
 * Body for a service error: the message, plus the joinability reason
 * ('draft-started' | 'season-complete') when the refusal has one, so a
 * client can choose its copy from the reason rather than the message text.
 * A coded refusal (LEAGUE_BUSY) is { code, message } (ADR 0032).
 */
function serviceErrorBody(error) {
  if (error.code) return { code: error.code, message: error.message };
  return error.reason ? { error: error.message, reason: error.reason } : { error: error.message };
}

// POST /api/league — create a private league (plus the owner's team) atomically
const leagueCreateLimiter = createRateLimiter({ name: 'league-create', windowMs: 60 * 60 * 1000, max: 10 });
router.post('/', leagueCreateLimiter, async (req, res) => {
  const {
    name, maxTeams, minTeams, teamName,
    isPublic, joinApproval, bestBall, scoringPreset, draftDate, draftTimezone,
    leagueType, pickemMode,
  } = req.body || {};
  // The Team name rule, worded for a League.
  const { value: leagueName, error: nameError } = validateTeamName(name);
  if (nameError) return res.status(400).json({ error: nameError.replace('Team', 'League') });
  // Format options first: the size checks below need to know whether this is
  // a pick'em-only league, whose member cap is looser than the fantasy one.
  const optionsResult = validateCreateOptions({
    isPublic, joinApproval, bestBall, scoringPreset, draftDate, draftTimezone, leagueType, pickemMode,
  });
  if (optionsResult.error) return res.status(400).json({ error: optionsResult.error });
  const options = optionsResult.value;
  const teams = maxTeams === undefined ? 10 : Number(maxTeams);
  // Default the floor to a sensible 8 (2 for pick'em-only), but never above
  // the league's own cap.
  const minimum = resolveMinTeams(minTeams, teams, { pickemOnly: options.pickemOnly });
  const sizeError = createSizeError({ minTeams: minimum, maxTeams: teams, pickemOnly: options.pickemOnly });
  if (sizeError) return res.status(400).json({ error: sizeError });

  // roster_limit/roster_slots/bench_slots/ir_slots are left to their column
  // defaults here (a standard 9-starter/5-bench/1-IR roster, summing to the
  // roster_limit default) — a commissioner customizes roster construction via
  // the Roster Settings tab after creation, any time before the draft starts.
  // 16 hex chars (#2554); 8-character codes from older Leagues still match by exact lookup.
  const inviteCode = crypto.randomBytes(8).toString('hex');
  try {
    const league = await leagueWrite(
      {
        create: async (client) => {
          const leagueResult = await client.query(
            `INSERT INTO "leagues" (
               "name", "owner_id", "invite_code", "max_teams", "min_teams",
               "is_public", "join_approval", "best_ball", "scoring_preset", "scoring_rules", "draft_date",
               "draft_timezone", "pickem_only"
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
            [
              leagueName, req.user.id, inviteCode, teams, minimum,
              options.isPublic, options.joinApproval, options.bestBall,
              options.scoringPreset, options.scoringRules ? JSON.stringify(options.scoringRules) : null,
              options.draftDate, options.draftTimezone, options.pickemOnly,
            ]
          );
          return leagueResult.rows[0];
        },
        label: 'league-create',
      },
      async (write) => {
        const { client } = write;
        let league = write.league;
        // The creator's Team is written by the one membership write, like every
        // other join path: the league is fresh, so the count is 0 and the creator
        // takes draft_position 1.
        await joinLeague(write, { leagueId: league.id, userId: req.user.id, teamName });
        if (options.pickemEnabled) {
          // Direct insert on the SAME client, not pickem.putSettings: that helper
          // opens its own pool connection and transaction, which would escape
          // this rollback and could leave settings for a league that was never
          // created.
          await client.query(
            `INSERT INTO "pickem_settings" ("league_id", "enabled", "mode")
             VALUES ($1, true, $2)`,
            [league.id, options.pickemMode]
          );
        }
        if (options.pickemOnly) {
          // A pick'em-only league follows the NFL calendar, not the commissioner
          // advance-week action (which requires matchups and can never run here).
          // Seed season/week from the schedule so a league created in NFL week 7
          // starts at week 7, and one created in a later year does not inherit
          // the stale current_season column default. The derivation is SHARED
          // with the pick'em season lifecycle job (pickemSeason.service:
          // newest season on file, smallest week still open under the rollover
          // grace, every week closed means week 18), so a league's week cannot
          // jump at its first tick. An empty schedule table keeps the column
          // defaults.
          const seed = await resolveNflSeasonPointer({ db: client });
          if (seed) {
            const seededResult = await client.query(
              `UPDATE "leagues" SET "current_season" = $1, "current_week" = $2
               WHERE "id" = $3 RETURNING *`,
              [seed.season, seed.week, league.id]
            );
            league = seededResult.rows[0];
          }
        }
        // The League write commits the league INSERT, the membership write and any
        // pick'em rows together (ADR 0033); a service refusal throws and rolls
        // them all back.
        return league;
      }
    );
    res.status(201).json(league);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json(serviceErrorBody(error));
    console.error('Error creating league', error);
    res.status(500).json({ error: 'failed to create league' });
  }
});

// Guessing codes is the attack, so only a join that finds no League stays counted: 10 per
// 10 minutes per user and per IP (free accounts multiply a per-user limit). Each limiter
// reserves a slot up front and the route refunds it on any other outcome.
const JOIN_FAILURE_WINDOW_MS = 10 * 60 * 1000;
const joinFailuresByUser = createFailureLimiter({ name: 'join-user', windowMs: JOIN_FAILURE_WINDOW_MS, max: 10, keyFn: (req) => req.user.id });
const joinFailuresByIp = createFailureLimiter({ name: 'join-ip', windowMs: JOIN_FAILURE_WINDOW_MS, max: 10, keyFn: (req) => req.ip });

const refundJoinSlots = (req, res, next) => {
  // Registered ahead of the guards so a user slot is handed back when the IP guard refuses.
  res.on('finish', () => {
    if (!res.locals.unknownCode) Promise.all([joinFailuresByUser.refund(req), joinFailuresByIp.refund(req)]);
  });
  next();
};

// POST /api/league/join — join a league by invite code (creates your team)
router.post('/join', refundJoinSlots, joinFailuresByUser.guard, joinFailuresByIp.guard, async (req, res) => {
  const { inviteCode, teamName } = req.body || {};
  if (!inviteCode) return res.status(400).json({ error: 'inviteCode is required' });

  try {
    // The code names the League; the League write locks its row, and the code is
    // checked again under that lock, so a code regenerated mid-request refuses. An
    // unknown code throws before the write (MembershipError carries the 404 the catch
    // maps through serviceErrorBody), and the write's own refusal rolls back the same way.
    const found = await pool.query(`SELECT "id" FROM "leagues" WHERE "invite_code" = $1`, [inviteCode]);
    if (!found.rows[0]) {
      res.locals.unknownCode = true;
      throw new MembershipError(404, 'no league with that invite code');
    }
    const { league, team } = await leagueWrite(
      { leagueId: found.rows[0].id, label: 'league-join' },
      async (write) => {
        const held = write.league;
        if (!held || held.invite_code !== inviteCode) {
          res.locals.unknownCode = true;
          throw new MembershipError(404, 'no league with that invite code');
        }
        // The code is this path's only gate; admission (joinable, not already a
        // member, not full) and the Team write belong to the membership module.
        const { team } = await joinLeague(write, { leagueId: held.id, userId: req.user.id, teamName });
        return { league: held, team };
      }
    );
    delete league.draft_share_token; // not for a joining manager (#2274)
    res.status(201).json({ league, team });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json(serviceErrorBody(error));
    console.error('Error joining league', error);
    res.status(500).json({ error: 'failed to join league' });
  }
});

// POST /api/league/:id/join-public — join a public league without an invite
// code. When the league requires approval this files a join_requests row
// instead of creating a team immediately.
router.post('/:id/join-public', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  const { teamName } = req.body || {};
  try {
    const result = await joinPublicLeague({
      leagueId, userId: req.user.id, teamName,
    });
    if (result.pending) return res.status(202).json({ status: 'pending' });
    delete result.league.draft_share_token; // not for a joining manager (#2274)
    res.status(201).json({ league: result.league, team: result.team });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json(serviceErrorBody(error));
    console.error('Error joining public league', error);
    res.status(500).json({ error: 'failed to join league' });
  }
});

// GET /api/league/:id/join-requests — commissioner queue of pending public joins
router.get('/:id/join-requests', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    const rows = await listJoinRequests({ leagueId, ownerId: req.user.id });
    res.json(rows);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error fetching join requests', error);
    res.status(500).json({ error: 'failed to fetch join requests' });
  }
});

// POST /api/league/:id/join-requests/:requestId/decide — owner approves/denies
router.post('/:id/join-requests/:requestId/decide', async (req, res) => {
  const leagueId = intParam(req.params.id);
  const requestId = intParam(req.params.requestId);
  if (!leagueId || !requestId) {
    return res.status(400).json({ error: 'league id and request id must be positive integers' });
  }
  const { approve } = req.body || {};
  if (typeof approve !== 'boolean') return res.status(400).json({ error: 'approve must be a boolean' });
  try {
    const result = await decideJoinRequest({ leagueId, ownerId: req.user.id, requestId, approve });
    res.status(200).json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json(serviceErrorBody(error));
    console.error('Error deciding join request', error);
    res.status(500).json({ error: 'failed to decide join request' });
  }
});

// GET /api/league/discover — public league browser (must precede GET /:id)
router.get('/discover', async (req, res) => {
  const { search, scoring, openSlots, sort, type } = req.query;
  if (scoring !== undefined && !VALID_SCORING_PRESETS.includes(scoring)) {
    return res.status(400).json({ error: `scoring must be one of ${VALID_SCORING_PRESETS.join(', ')}` });
  }
  // type + scoring is allowed to combine into an always-empty result (a
  // pick'em-only league has no preset): a filter is a query, not a command,
  // and the client never sends that pair anyway.
  if (type !== undefined && !VALID_DISCOVER_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of ${VALID_DISCOVER_TYPES.join(', ')}` });
  }
  if (sort !== undefined && !VALID_DISCOVER_SORTS.includes(sort)) {
    return res.status(400).json({ error: `sort must be one of ${VALID_DISCOVER_SORTS.join(', ')}` });
  }
  try {
    const rows = await discoverLeagues({
      userId: req.user.id,
      search: typeof search === 'string' && search.length > 0 ? search : undefined,
      scoring,
      openSlots: openSlots === 'true',
      sort,
      type,
    });
    res.json(rows);
  } catch (error) {
    console.error('Error discovering leagues', error);
    res.status(500).json({ error: 'failed to discover leagues' });
  }
});

// POST /join limits failed joins, so a cheap read-only lookup must not make
// invite codes enumerable either: 30 previews per caller and per IP in 10
// minutes covers hand-typing several codes (the client previews each plausible
// prefix as you type) while keeping a sweep slow. New codes are 16 hex chars;
// older Leagues keep their 8-character ones.
const previewRateLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
// The per-caller cap alone is free to reset: a fresh account on the same
// address buys another 30. Keyed by IP so one address sweeps at one pace.
const previewIpRateLimiter = createRateLimiter({
  name: 'preview-ip',
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyFn: (req) => req.ip,
});

// GET /api/league/preview?code= — what an invite link reveals before joining.
// Registered ahead of /:id so the path is not read as a league id.
router.get('/preview', previewRateLimiter, previewIpRateLimiter, async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  if (!code) return res.status(400).json({ error: 'code query param is required' });
  try {
    const preview = await previewLeagueByInviteCode({ code, userId: req.user.id });
    if (!preview) return res.status(404).json({ error: 'no league with that invite code' });
    res.json(preview);
  } catch (error) {
    console.error('Error previewing league', error);
    res.status(500).json({ error: 'failed to preview league' });
  }
});

// GET /api/league — leagues the caller belongs to
router.get('/', async (req, res) => {
  try {
    // The list query (with the per-viewer is_owner / is_commissioner flags,
    // #188) lives in homeStatus.service, so the Home to-do list reads exactly
    // the rows this list shows.
    const rows = await homeStatus.listMyLeagues(pool, req.user.id);
    // Opt-in Home status (Home v2, contract B): only ?include=status pays for
    // it, and every other caller keeps this response byte for byte. Each row
    // gains `status` (phase, week, record, standing, matchup, lineup, pickem,
    // draft; each key only where it applies) and `statusError`; the builders
    // live in homeStatus.service and never fail the list.
    const include = typeof req.query.include === 'string' ? req.query.include.split(',') : [];
    if (!include.includes('status')) return res.json(rows);
    const statuses = await homeStatus.leagueStatuses(pool, {
      userId: req.user.id,
      leagues: rows,
      now: clock.now(),
    });
    res.json(rows.map((row) => ({
      ...row,
      ...(statuses.get(row.id) || { status: null, statusError: true }),
    })));
  } catch (error) {
    console.error('Error fetching leagues', error);
    res.status(500).json({ error: 'failed to fetch leagues' });
  }
});

// GET /api/league/:id — league detail: teams, owners, roster counts. The
// query, authorization and shaping logic lives in leagueDetail.service.js
// (#1499); this handler is a call plus the coded-refusal -> status mapping.
router.get('/:id', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    const detail = await leagueDetailService.leagueDetail({ leagueId, viewer: req.user.id }, { db: pool });
    res.json(detail);
  } catch (error) {
    if (error instanceof leagueDetailService.LeagueDetailError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('Error fetching league details', error);
    res.status(500).json({ error: 'failed to fetch league details' });
  }
});

// PUT /api/league/:id — a commissioner updates league settings. Shape rules
// live in leagueSettings.service.js; draft-frozen settings refuse once the
// draft starts (League phase), fantasy-only ones refuse for a pick'em-only
// league (league type), administrative ones stay editable all season.
router.put('/:id', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  // Shape validation, the status read, the guards, the write and the
  // after-commit notification all live in the settings module
  // (leagueSettings.service.js, spec #71); this handler only adapts HTTP.
  const parsed = parseSettingsPatch(req.body);
  if (parsed.error !== undefined) return res.status(400).json({ error: parsed.error });
  try {
    const row = await updateLeagueSettings(pool, { leagueId, userId: req.user.id, patch: parsed.value });
    res.json(row);
  } catch (error) {
    // A refused League write (LeagueBusyError, #3437) answers the same way: its sentence and LEAGUE_BUSY.
    if (error instanceof LeagueSettingsError || error instanceof LeagueBusyError) {
      return res.status(error.statusCode).json({ error: error.message, ...(error.code ? { code: error.code } : {}) });
    }
    console.error('Error updating league', error);
    res.status(500).json({ error: 'failed to update league' });
  }
});

// POST /api/league/:id/start-draft — owner starts the live draft (once the
// league has reached its minimum team count). Also doubles as the Instant
// Start button on the Draft Settings page — any pre-start confirmation lives
// client-side.
router.post('/:id/start-draft', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    // A pick'em-only league has no draft; refuse before touching the draft
    // machinery (startDraft re-checks under its row lock for the socket and
    // scheduler entry points).
    await assertFantasyLeague(pool, leagueId);
    const { startDraft } = require('../services/draftStart.service');
    await startDraft({ leagueId, userId: req.user.id });
    const result = await pool.query(`SELECT * FROM "leagues" WHERE "id" = $1`, [leagueId]);
    res.json(result.rows[0]);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
      });
    }
    console.error('Error starting draft', error);
    res.status(500).json({ error: 'failed to start draft' });
  }
});

// DELETE /api/league/:id — owner deletes the league.
//
// Sanctioned direct owner_id comparison, the first of the three
// leagueRole.service's header enumerates: this power does not delegate, so a
// co-commissioner is refused here exactly as a member is. The WHERE clause IS
// the gate rather than a filter in front of one - no row deleted means the
// caller was not the creator - which is why the 403 is decided on rowCount.
router.delete('/:id', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    const result = await pool.query(
      `DELETE FROM "leagues" WHERE "id" = $1 AND "owner_id" = $2 RETURNING "id"`,
      [leagueId, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(403).json({ error: 'league not found or you are not the owner' });
    }
    res.sendStatus(204);
  } catch (error) {
    console.error('Error deleting league', error);
    res.status(500).json({ error: 'failed to delete league' });
  }
});

// POST /api/league/:id/co-commissioners — owner grants commissioner powers to
// a member. Owner-only: a co-commissioner can run the league but can't recruit
// more co-commissioners or unseat the ones the owner picked. The target is
// named by Team (`teamId`), never by another manager's account id: the client
// no longer holds one now that teams[] is Team identity only, so the server
// resolves the account behind the team privately (#343, #115).
router.post('/:id/co-commissioners', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  const targetTeamId = intParam(req.body && req.body.teamId);
  if (!targetTeamId) return res.status(400).json({ error: 'teamId must be a positive integer' });
  try {
    res.json(await grantCoCommissioner({ leagueId, userId: req.user.id, targetTeamId }));
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error granting co-commissioner', error);
    res.status(500).json({ error: 'failed to grant co-commissioner' });
  }
});

// DELETE /api/league/:id/co-commissioners/:userId — owner revokes those powers
router.delete('/:id/co-commissioners/:userId', async (req, res) => {
  const leagueId = intParam(req.params.id);
  const targetUserId = intParam(req.params.userId);
  if (!leagueId || !targetUserId) {
    return res.status(400).json({ error: 'league id and user id must be positive integers' });
  }
  try {
    res.json(await revokeCoCommissioner({ leagueId, userId: req.user.id, targetUserId }));
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error revoking co-commissioner', error);
    res.status(500).json({ error: 'failed to revoke co-commissioner' });
  }
});

// GET /api/league/:id/rosters — every team's roster (for trade building, matchup views)
router.get('/:id/rosters', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }

    const leagueRow = await pool.query(
      `SELECT "current_season", "current_week", "regular_season_weeks" FROM "leagues" WHERE "id" = $1`,
      [leagueId]
    );
    const season = leagueRow.rows[0]?.current_season ?? null;
    const week = leagueRow.rows[0]?.current_week ?? null;
    const weeklyByPlayer = await projectionService.getWeekProjections({ season, week });
    const throughWeek = leagueRow.rows[0]?.regular_season_weeks ?? null;
    const rosByPlayer = await projectionService.getRestOfSeasonProjections({
      season,
      fromWeek: week,
      throughWeek,
    });

    const result = await pool.query(
      `SELECT "teams"."id" AS "team_id", "teams"."name" AS "team_name",
              "teams"."avatar_url", "teams"."avatar_static_url",
              "players"."id", "players"."name", "players"."position", "players"."nfl_team"
       FROM "teams"
       LEFT JOIN "team_players" ON "team_players"."team_id" = "teams"."id"
       LEFT JOIN "players" ON "players"."id" = "team_players"."player_id"
       WHERE "teams"."league_id" = $1
       ORDER BY "teams"."id", "players"."position", "players"."name"`,
      [leagueId]
    );
    const teams = new Map();
    for (const row of result.rows) {
      if (!teams.has(row.team_id)) {
        teams.set(row.team_id, {
          // A roster entry names its team by Team identity only; the manager's
          // account id (`ownerId`) is gone (#343, #115). Nothing in this
          // endpoint needs it - there is no viewer-relative field here - so it
          // leaves the SELECT as well as the serialization.
          teamId: row.team_id,
          teamName: row.team_name,
          avatarUrl: row.avatar_url,
          avatarStaticUrl: row.avatar_static_url,
          players: [],
        });
      }
      if (row.id) {
        row.projected_weekly_points = poolPointsFor(weeklyByPlayer, row.id);
        const ros = rosByPlayer.get(row.id);
        row.rest_of_season_points = Number.isFinite(Number(ros)) ? Number(ros) : null;
        teams.get(row.team_id).players.push({
          id: row.id, name: row.name, position: row.position, nfl_team: row.nfl_team,
          projected_weekly_points: row.projected_weekly_points,
          rest_of_season_points: row.rest_of_season_points,
        });
      }
    }
    res.json(Array.from(teams.values()));
  } catch (error) {
    console.error('Error fetching league rosters', error);
    res.status(500).json({ error: 'failed to fetch rosters' });
  }
});

// GET /api/league/:id/transactions — league-wide activity log (adds, drops, waivers, trades)
router.get('/:id/transactions', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }

    const result = await pool.query(
      `SELECT "transactions".*, "teams"."name" AS "team_name",
              "teams"."avatar_url" AS "team_avatar_url",
              "teams"."avatar_static_url" AS "team_avatar_static_url",
              "players"."name" AS "player_name",
              "players"."position" AS "player_position",
              "dropped_player"."name" AS "dropped_player_name",
              "dropped_player"."position" AS "dropped_player_position"
       FROM "transactions"
       LEFT JOIN "teams" ON "teams"."id" = "transactions"."team_id"
       LEFT JOIN "players" ON "players"."id" = ("transactions"."detail"->>'playerId')::int
       LEFT JOIN "players" AS "dropped_player"
         ON "dropped_player"."id" = ("transactions"."detail"->>'droppedPlayerId')::int
       WHERE "transactions"."league_id" = $1
       ORDER BY "transactions"."created_at" DESC
       LIMIT 100`,
      [leagueId]
    );
    // Stored trade items carry no position, so look every one up at read time.
    const itemsOf = (row) => (Array.isArray(row.detail?.items) ? row.detail.items : []);
    const tradeIds = [...new Set(result.rows.flatMap((row) => itemsOf(row).map((i) => i.playerId)))]
      .filter(Number.isInteger);
    if (tradeIds.length > 0) {
      const positions = await pool.query(
        'SELECT "id", "position" FROM "players" WHERE "id" = ANY($1)',
        [tradeIds]
      );
      const byId = new Map(positions.rows.map((p) => [p.id, p.position]));
      result.rows.forEach((row) => itemsOf(row).forEach((item) => {
        item.position = byId.get(item.playerId) ?? null;
      }));
    }
    // Rows written before #2752 still hold the account id and username; a member reads this log.
    // A denylist on purpose: detail keys differ by type (items, bids), so an allowlist would drop what the log reads.
    for (const row of result.rows) {
      if (row.detail) { delete row.detail.userId; delete row.detail.username; }
    }
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching transactions', error);
    res.status(500).json({ error: 'failed to fetch transactions' });
  }
});

// GET /api/league/:id/matchups?week=N — head-to-head results
router.get('/:id/matchups', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  const week = req.query.week === undefined ? null : intParam(req.query.week);
  if (req.query.week !== undefined && !week) {
    return res.status(400).json({ error: 'week must be a positive integer' });
  }
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    // The League's current_season scopes the list: after a rollover the old
    // season's Matchups stay in the table (#3269). The League row is also what
    // attachExpectedFinals scores under, so it is read once, here.
    const leagueResult = await pool.query(`SELECT * FROM "leagues" WHERE "id" = $1`, [leagueId]);
    const league = leagueResult.rows[0] || null;
    const params = [leagueId, league?.current_season ?? null];
    let weekSql = '';
    if (week) {
      params.push(week);
      weekSql = `AND "matchups"."week" = $3`;
    }
    const result = await pool.query(
      `SELECT "matchups".*,
              home."name" AS "home_team_name", away."name" AS "away_team_name",
              home."avatar_url" AS "home_team_avatar_url", away."avatar_url" AS "away_team_avatar_url",
              home."avatar_static_url" AS "home_team_avatar_static_url",
              away."avatar_static_url" AS "away_team_avatar_static_url",
              COALESCE(
                (
                  SELECT array_agg(DISTINCT "matchup_games"."tank01_game_id" ORDER BY "matchup_games"."tank01_game_id")
                  FROM "view_matchup_nfl_games" "matchup_games"
                  WHERE "matchup_games"."fantasy_matchup_id" = "matchups"."id"
                ),
                ARRAY[]::text[]
              ) AS "nfl_game_ids"
       FROM "matchups"
       JOIN "teams" home ON home."id" = "matchups"."home_team_id"
       JOIN "teams" away ON away."id" = "matchups"."away_team_id"
       WHERE "matchups"."league_id" = $1 AND "matchups"."season" = $2 ${weekSql}
       ORDER BY "matchups"."season" DESC, "matchups"."week" DESC, "matchups"."id"`,
      params
    );
    // Each side's expected final and players remaining ride on the list row
    // so Game Center's cards can show them (null on final matchups and on
    // teams with no lineup for the week; see
    // expectedFinal.service). The league row above is what the weekly
    // projection scores under, and only an open matchup is scored.
    const { attachExpectedFinals } = require('../services/expectedFinal.service');
    const rows = await attachExpectedFinals(result.rows, { league, now: clock.now() });
    // The stored preview Narrative (ADR 0063), null until one is written.
    // Display data: a failed read costs the line, never the list.
    const narratives = new Map();
    try {
      const stored = await pool.query(
        `SELECT "season", "week", "data" FROM "league_analytics"
         WHERE "league_id" = $1 AND "type" = 'matchup_narratives'
           AND "season" = ANY($2) AND "week" = ANY($3)`,
        [leagueId, [...new Set(rows.map((m) => m.season))], [...new Set(rows.map((m) => m.week))]]
      );
      for (const r of stored.rows) narratives.set(`${r.season}:${r.week}`, r.data?.matchups || {});
    } catch (narrativeErr) {
      console.error('matchup narratives unavailable', narrativeErr.message);
    }
    res.json(rows.map((m) => ({
      ...m,
      narrative: narratives.get(`${m.season}:${m.week}`)?.[m.id]?.preview?.narrative ?? null,
      postgame: narratives.get(`${m.season}:${m.week}`)?.[m.id]?.postgame?.narrative ?? null,
    })));
  } catch (error) {
    console.error('Error fetching matchups', error);
    res.status(500).json({ error: 'failed to fetch matchups' });
  }
});

// GET /api/league/:id/bracket — both brackets of the current season (#3418). Read-only.
router.get('/:id/bracket', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const bracket = await leagueBracketService.getLeagueBracket({ leagueId });
    if (!bracket) return res.status(404).json({ error: 'league not found' });
    res.json(bracket);
  } catch (error) {
    console.error('Error fetching bracket', error);
    res.status(500).json({ error: 'failed to fetch bracket' });
  }
});

// GET /api/league/:id/chat — the League chat feed, oldest first (#434).
// The initial read returns the latest 100 visible entries; `?before=<seq>`
// pages the 100 entries just older than that cursor, so a client can walk back
// through the whole conversation instead of the old fixed last-50 window.
// `?after=<seq>` is the reconnect-resume cursor (#442): given the last seq a
// client acknowledged, it returns the entries just newer than it, so a
// reconnecting client resumes from where it left off in the same order. Each
// entry is a typed feed entry (leagueFeed.service) carrying its authoritative
// per-league `seq` beside its Team-only identity.
//
// Chat authors are identified by Team identity ALONE (#112, parent #108,
// contracted by #343): the author's account id and username never ride on the
// history, and the Team identity join is LEFT so a message from a manager who
// has since left the league still reads back (null Team identity) rather than
// dropping out. `chat_messages.user_id` joins Team identity inside the query but
// is not projected onto the wire. The response is a bare array
// with no root to carry `viewerTeamId`, so a viewer takes theirs from the
// `league:join` acknowledgement the chat panel already makes, and compares
// `entry.teamId` against it. Adding `type` and `seq` is additive, so a client
// built against the old shape keeps working through the expansion.
router.get('/:id/chat', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  const before = intParam(req.query.before);
  // `?after=<seq>` is the reconnect-resume cursor (#442): the client hands back
  // the last seq it acknowledged and gets the entries newer than it.
  const after = intParam(req.query.after);
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const entries = await listLeagueChatFeed(pool, {
      leagueId,
      before,
      after,
    });
    res.json(entries);
  } catch (error) {
    console.error('Error fetching chat', error);
    res.status(500).json({ error: 'failed to fetch chat' });
  }
});

// GET /api/league/:id/draft-feed — the combined Draft-room feed (#435, ADR
// 0012): League chat and Draft activity interleaved into one order by the
// shared per-league `seq`, latest 100 visible entries oldest-first, with
// `?before=<seq>` paging older and `?after=<seq>` resuming newer after a
// reconnect (#442). This is the Draft room's feed; the League
// Dashboard drawer stays chat-only on `/chat`. Members only, same as chat: the
// combined feed can carry Draft activity a presenter link may see, but League
// chat rides here too, so a non-member is refused (presenter-safe activity-only
// exposure is #438, a separate surface). Each entry is a typed feed entry
// (leagueFeed.combinedEntryOf) carrying its Team-only identity and its `seq`.
router.get('/:id/draft-feed', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  const before = intParam(req.query.before);
  // `?after=<seq>` is the reconnect-resume cursor (#442), same as /chat.
  const after = intParam(req.query.after);
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const entries = await listCombinedDraftFeed(pool, {
      leagueId,
      before,
      after,
    });
    res.json(entries);
  } catch (error) {
    console.error('Error fetching draft feed', error);
    res.status(500).json({ error: 'failed to fetch draft feed' });
  }
});

// GET /api/league/:id/chat/unread — how many of OTHER members' messages are
// newer than the caller's last-read marker. A user with no marker yet counts all of it.
router.get('/:id/chat/unread', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const result = await pool.query(
      `SELECT COUNT(*)::int AS "unread"
       FROM "chat_messages"
       WHERE "chat_messages"."league_id" = $1
         AND "chat_messages"."user_id" <> $2
         AND "chat_messages"."created_at" > COALESCE(
           (SELECT "last_read_at" FROM "chat_reads"
            WHERE "league_id" = $1 AND "user_id" = $2),
           to_timestamp(0)
         )`,
      [leagueId, req.user.id]
    );
    res.json({ unread: result.rows[0].unread });
  } catch (error) {
    console.error('Error fetching chat unread count', error);
    res.status(500).json({ error: 'failed to fetch unread count' });
  }
});

// POST /api/league/:id/chat/read — move the caller's read marker to now.
router.post('/:id/chat/read', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    await pool.query(
      `INSERT INTO "chat_reads" ("league_id", "user_id", "last_read_at")
       VALUES ($1, $2, now())
       ON CONFLICT ("league_id", "user_id") DO UPDATE SET "last_read_at" = now()`,
      [leagueId, req.user.id]
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('Error updating chat read marker', error);
    res.status(500).json({ error: 'failed to update read marker' });
  }
});

// GET /api/league/:id/matchups/:matchupId — matchup detail: both starting
// lineups with per-player points under the league's scoring rules
router.get('/:id/matchups/:matchupId', async (req, res) => {
  const leagueId = intParam(req.params.id);
  const matchupId = intParam(req.params.matchupId);
  if (!leagueId || !matchupId) {
    return res.status(400).json({ error: 'league id and matchup id must be positive integers' });
  }
  const client = await pool.connect();
  try {
    if (!(await isMember(client, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const detail = await matchupDetailService.getMatchupDetail({
      leagueId, matchupId, viewerUserId: req.user.id, client,
    });
    if (!detail) return res.status(404).json({ error: 'matchup not found in this league' });
    res.json(detail);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error fetching matchup detail', error);
    res.status(500).json({ error: 'failed to fetch matchup detail' });
  } finally {
    client.release();
  }
});

// GET /api/league/:id/trophies?season= — the league's trophy case
router.get('/:id/trophies', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  const season = req.query.season !== undefined ? intParam(req.query.season) : null;
  if (req.query.season !== undefined && !season) {
    return res.status(400).json({ error: 'season must be a positive integer' });
  }
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const trophies = require('../services/trophy.service');
    res.json(await trophies.getLeagueTrophies({ leagueId, season }));
  } catch (error) {
    console.error('Error fetching trophies', error);
    res.status(500).json({ error: 'failed to fetch trophies' });
  }
});

// GET /api/league/:id/draft-grades — A–F per team (computed lazily post-draft)
router.get('/:id/draft-grades', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const draftgrade = require('../services/draftgrade.service');
    const grades = await draftgrade.getOrComputeDraftGrades({ leagueId });
    if (!grades) return res.status(404).json({ error: 'draft grades not available yet' });
    res.json(grades);
  } catch (error) {
    console.error('Error fetching draft grades', error);
    res.status(500).json({ error: 'failed to fetch draft grades' });
  }
});

// GET /api/league/:id/history — archived seasons: standings, champions,
// outcome, trophies, and draft grades per completed season, plus `allTime`
// (#1212): the League's all-time Team roster (championships and the
// all-time Record, CONTEXT.md "Record"). One seasonArchive() read decides
// all of it server-side; the route only adds membership.
router.get('/:id/history', async (req, res) => {
  const leagueId = intParam(req.params.id);
  if (!leagueId) return res.status(400).json({ error: 'league id must be a positive integer' });
  try {
    if (!(await isMember(pool, leagueId, req.user.id))) {
      return res.status(403).json({ error: 'not a member of this league' });
    }
    const { seasonArchive } = require('../services/seasonArchive.service');
    const { seasons: archivedSeasons, allTime } = await seasonArchive({ leagueId });
    const seasons = archivedSeasons.map((season) => ({
      season: season.season,
      outcome: season.outcome,
      champions: season.champions,
      standings: season.standings,
      trophies: season.trophies,
      draftGrades: season.draftGrades,
    }));
    res.json({ seasons, allTime });
  } catch (error) {
    console.error('Error fetching league history', error);
    res.status(500).json({ error: 'failed to fetch league history' });
  }
});

module.exports = router;
