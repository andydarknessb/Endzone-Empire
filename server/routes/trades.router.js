const express = require('express');
const pool = require('../modules/pool');
const { requireAuth } = require('../modules/auth');
const trades = require('../services/trade.service');
const decision = require('../services/decision.service');
const { requireMember } = require('../services/leagueMembership.service');

const router = express.Router();
router.use(requireAuth);

function intOrNull(value) {
  return /^\d+$/.test(String(value)) ? Number(value) : null;
}

// GET /api/trades?leagueId=N — trades involving my team, plus league trades in review
router.get('/', async (req, res) => {
  const leagueId = intOrNull(req.query.leagueId);
  if (!leagueId) return res.status(400).json({ error: 'leagueId query param (integer) is required' });
  try {
    const myTeamId = (await requireMember(pool, { leagueId, userId: req.user.id })).id;

    const tradesResult = await pool.query(
      `SELECT "trades".*,
              proposing."name" AS "proposing_team_name",
              receiving."name" AS "receiving_team_name",
              proposing."avatar_url" AS "proposing_team_avatar_url",
              receiving."avatar_url" AS "receiving_team_avatar_url",
              proposing."avatar_static_url" AS "proposing_team_avatar_static_url",
              receiving."avatar_static_url" AS "receiving_team_avatar_static_url"
       FROM "trades"
       JOIN "teams" proposing ON proposing."id" = "trades"."proposing_team_id"
       JOIN "teams" receiving ON receiving."id" = "trades"."receiving_team_id"
       WHERE "trades"."league_id" = $1
         AND ("trades"."proposing_team_id" = $2 OR "trades"."receiving_team_id" = $2
              OR "trades"."status" = 'accepted')
       ORDER BY "trades"."created_at" DESC
       LIMIT 50`,
      [leagueId, myTeamId]
    );
    const ids = tradesResult.rows.map((t) => t.id);
    const items = await trades.readTradeItems({ leagueId, tradeIds: ids });
    res.json({
      myTeamId,
      trades: tradesResult.rows.map((t) => ({
        ...t,
        items: items.filter((i) => i.trade_id === t.id),
      })),
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error fetching trades', error);
    res.status(500).json({ error: 'failed to fetch trades' });
  }
});

// POST /api/trades — propose { leagueId, receivingTeamId, playerIds: [] }
router.post('/', async (req, res) => {
  const { leagueId, receivingTeamId, playerIds } = req.body || {};
  if (!Number.isInteger(leagueId) || !Number.isInteger(receivingTeamId)) {
    return res.status(400).json({ error: 'leagueId and receivingTeamId (integers) are required' });
  }
  if (!Array.isArray(playerIds) || playerIds.some((id) => !Number.isInteger(id))) {
    return res.status(400).json({ error: 'playerIds must be an array of integers' });
  }
  try {
    const trade = await trades.proposeTrade({ leagueId, userId: req.user.id, receivingTeamId, playerIds });
    res.status(201).json(trade);
  } catch (error) {
    // A coded refusal is { code, message } (ADR 0032); a codeless one keeps { error }.
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error proposing trade', error);
    res.status(500).json({ error: 'failed to propose trade' });
  }
});

// POST /api/trades/analyze — evaluate a trade. For a potential one
// { leagueId, receivingTeamId, offeredPlayerIds, requestedPlayerIds }, the
// viewer proposes. For an existing one { leagueId, tradeId }: the trade's own
// items are analyzed as its own proposing and receiving teams, for any league
// member.
router.post('/analyze', async (req, res) => {
  const { leagueId, receivingTeamId, offeredPlayerIds, requestedPlayerIds, tradeId } = req.body || {};
  if (tradeId !== undefined) {
    if (!Number.isInteger(leagueId) || !Number.isInteger(tradeId)) {
      return res.status(400).json({ error: 'leagueId and tradeId (integers) are required' });
    }
    try {
      const me = await requireMember(pool, { leagueId, userId: req.user.id });
      // The list's visibility rule (GET /api/trades): your own trades, and any accepted one.
      const trade = (await pool.query(
        `SELECT * FROM "trades"
         WHERE "id" = $1 AND "league_id" = $2
           AND ("proposing_team_id" = $3 OR "receiving_team_id" = $3 OR "status" = 'accepted')`,
        [tradeId, leagueId, me.id]
      )).rows[0];
      if (!trade) return res.status(404).json({ error: 'trade not found' });
      const items = (await pool.query(`SELECT * FROM "trade_items" WHERE "trade_id" = $1`, [tradeId])).rows;
      const idsFrom = (teamId) => items.filter((i) => i.from_team_id === teamId).map((i) => i.player_id);
      return res.json(await decision.analyzeTrade({
        leagueId,
        proposingTeamId: trade.proposing_team_id,
        receivingTeamId: trade.receiving_team_id,
        offeredPlayerIds: idsFrom(trade.proposing_team_id),
        requestedPlayerIds: idsFrom(trade.receiving_team_id),
      }));
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      console.error('Error analyzing trade', error);
      return res.status(500).json({ error: 'failed to analyze trade' });
    }
  }
  if (!Number.isInteger(leagueId) || !Number.isInteger(receivingTeamId)) {
    return res.status(400).json({ error: 'leagueId and receivingTeamId (integers) are required' });
  }
  if (!Array.isArray(offeredPlayerIds) || offeredPlayerIds.some((id) => !Number.isInteger(id))) {
    return res.status(400).json({ error: 'offeredPlayerIds must be an array of integers' });
  }
  if (!Array.isArray(requestedPlayerIds) || requestedPlayerIds.some((id) => !Number.isInteger(id))) {
    return res.status(400).json({ error: 'requestedPlayerIds must be an array of integers' });
  }
  // analyzeTrade compares the two lists pairwise, so their length is a cost the caller picks.
  if (offeredPlayerIds.length > 30 || requestedPlayerIds.length > 30) {
    return res.status(400).json({ error: 'a trade can have at most 30 players on each side' });
  }
  try {
    const myTeam = await requireMember(pool, { leagueId, userId: req.user.id });

    const analysis = await decision.analyzeTrade({
      leagueId,
      proposingTeamId: myTeam.id,
      receivingTeamId,
      offeredPlayerIds,
      requestedPlayerIds,
    });
    res.json(analysis);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error analyzing trade', error);
    res.status(500).json({ error: 'failed to analyze trade' });
  }
});

// POST /api/trades/:id/respond — { action: 'accept' | 'reject' }
router.post('/:id/respond', async (req, res) => {
  const tradeId = intOrNull(req.params.id);
  if (!tradeId) return res.status(400).json({ error: 'trade id must be a positive integer' });
  try {
    const outcome = await trades.respondToTrade({
      tradeId,
      userId: req.user.id,
      action: (req.body || {}).action,
    });
    res.json(outcome);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error responding to trade', error);
    res.status(500).json({ error: 'failed to respond to trade' });
  }
});

// POST /api/trades/:id/cancel — proposer withdraws the offer
router.post('/:id/cancel', async (req, res) => {
  const tradeId = intOrNull(req.params.id);
  if (!tradeId) return res.status(400).json({ error: 'trade id must be a positive integer' });
  try {
    const outcome = await trades.cancelTrade({ tradeId, userId: req.user.id });
    res.json(outcome);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error cancelling trade', error);
    res.status(500).json({ error: 'failed to cancel trade' });
  }
});

// POST /api/trades/:id/counter — { playerIds: [] } counter-offer
router.post('/:id/counter', async (req, res) => {
  const tradeId = intOrNull(req.params.id);
  if (!tradeId) return res.status(400).json({ error: 'trade id must be a positive integer' });
  const { playerIds } = req.body || {};
  if (!Array.isArray(playerIds) || playerIds.some((id) => !Number.isInteger(id))) {
    return res.status(400).json({ error: 'playerIds must be an array of integers' });
  }
  try {
    const counter = await trades.counterTrade({ tradeId, userId: req.user.id, playerIds });
    res.status(201).json(counter);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error countering trade', error);
    res.status(500).json({ error: 'failed to counter trade' });
  }
});

// POST /api/trades/:id/veto — league member votes to veto during review
router.post('/:id/veto', async (req, res) => {
  const tradeId = intOrNull(req.params.id);
  if (!tradeId) return res.status(400).json({ error: 'trade id must be a positive integer' });
  try {
    const outcome = await trades.vetoTrade({ tradeId, userId: req.user.id });
    res.json(outcome);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error vetoing trade', error);
    res.status(500).json({ error: 'failed to veto trade' });
  }
});

// POST /api/trades/:id/decide — commissioner { approve: true|false }
router.post('/:id/decide', async (req, res) => {
  const tradeId = intOrNull(req.params.id);
  if (!tradeId) return res.status(400).json({ error: 'trade id must be a positive integer' });
  const { approve } = req.body || {};
  if (typeof approve !== 'boolean') {
    return res.status(400).json({ error: 'approve (boolean) is required' });
  }
  try {
    const outcome = await trades.commissionerDecide({ tradeId, userId: req.user.id, approve });
    res.json(outcome);
  } catch (error) {
    if (error.statusCode && error.code) return res.status(error.statusCode).json({ code: error.code, message: error.message });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Error deciding trade', error);
    res.status(500).json({ error: 'failed to decide trade' });
  }
});

module.exports = router;
