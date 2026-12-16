/**
 * The Tank01 adapter behind the Box source seam (#1183, ADR 0035).
 *
 * `applyGameBoxScore` (scoring.service) used to read Tank01's `/getNFLBoxScore`
 * body directly: `playerStats`, `DST`, `teamStats`, `allPlayByPlay`. It now
 * consumes one source-neutral **Live box**, and this module is the only place
 * that knows Tank01's shape. The ESPN adapter (espnBoxSource) produces the same
 * shape from ESPN's summary endpoint; the Final box is always this adapter.
 *
 * The neutral shape:
 *
 *   {
 *     gameId,            // tank01_game_id, YYYYMMDD_AWAY@HOME
 *     source: 'tank01',
 *     isFinal,
 *     players: [{ externalId, stats }],   // scoring stat keys (+ the bonus arrays)
 *     teamDefense: { [teamCode]: { sack, interceptionReturn, fumbleRecovery,
 *                                  defensiveTD, safety, blockedKick,
 *                                  pointsAllowed, yardsAllowed } },
 *     scoreSummaryLines: [{ kind, period, clock, teamCode, text,
 *                           scorerExternalId, yards }],
 *   }
 *
 * `teamDefense` is keyed by the folded Team code (CONTEXT.md **Team code**:
 * WAS, never WSH), so the DEF-unit match in applyGameBoxScore is Team code on
 * Team code (#431). `players[].externalId` is the string playerID; players the
 * pool does not know are left in and skipped by the apply, exactly as before.
 * Player order is Tank01's `Object.values(playerStats)` order and team-defense
 * order is home then away, so the plays array the apply emits is identical to
 * the pre-refactor path (the golden in test/boxSource.tank01.test.js).
 */
const {
  normalizeTank01Stats,
  normalizeTank01IdpStats,
  normalizeTank01DstStats,
  extractPlayByPlayBonusStats,
} = require('./tank01Normalizers');
const { normalizeNflTeam } = require('./nflTeam');

/** Pure: Tank01's gameStatusCode/gameStatus -> is the game over? */
function isFinalBox(box) {
  const code = String((box && box.gameStatusCode) ?? '');
  if (code === '2') return true;
  const status = String((box && box.gameStatus) || '').toLowerCase();
  return status.includes('final') || status.includes('completed');
}

/**
 * Pure: sum one side's Tank01 `lineScore` quarters (Q1-Q4 plus any OT
 * periods Tank01 reports, OT/OT1/OT2/…) into that side's points on the
 * board — for a Live box mid-game as much as a Final box, so "Final" isn't
 * in the name. Tank01's `/getNFLBoxScore` carries no top-level home/away
 * score field: `liveGameEngine.js` reads `homePts`/`awayPts` off the
 * separate `/getNFLScoresOnly` endpoint instead, and `gameRecap.service.js`
 * (`normalizeLineScore`) already reads `lineScore` off THIS endpoint for the
 * per-quarter line it renders — so `lineScore` is the only game-score
 * material `/getNFLBoxScore` carries, and this is the source for a DEF's
 * `pointsAllowed` (**Points allowed**, CONTEXT.md, #1384).
 *
 * Returns `null`, not 0, when the side is missing or malformed, so a caller
 * can tell "no lineScore for this side" apart from "this side is really
 * scoreless" and fall back instead of reading a shutout that didn't happen.
 */
function sideScore(lineScore, side) {
  const s = lineScore && lineScore[side];
  if (!s || typeof s !== 'object') return null;
  const num = (value) => {
    const parsed = Number(String(value ?? '').replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  let total = 0;
  for (const key of ['Q1', 'Q2', 'Q3', 'Q4']) total += num(s[key]);
  for (const key of Object.keys(s)) {
    if (/^OT/i.test(key)) total += num(s[key]);
  }
  return total;
}

/**
 * Pure: Tank01's own scoringPlays entries -> Score summary lines. Tank01 gives
 * no scorer id or yardage in a machine-readable field, so those are null; the
 * TD-length and FG-distance bonuses come from `allPlayByPlay` instead (below).
 */
function scoreSummaryLines(box) {
  const container = box && box.scoringPlays;
  const raw = Array.isArray(container)
    ? container
    : container && typeof container === 'object'
      ? Object.values(container)
      : [];
  const out = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object') continue;
    const text = String(p.score || p.scoreDetails || p.play || '').trim();
    const rawTeam = p.team || p.teamAbv || null;
    if (!text && !rawTeam) continue;
    out.push({
      kind: p.scoreType ? String(p.scoreType) : null,
      period: p.scorePeriod || p.period || p.quarter ? String(p.scorePeriod || p.period || p.quarter) : null,
      clock: p.scoreTime || p.gameClock || p.clock ? String(p.scoreTime || p.gameClock || p.clock) : null,
      teamCode: rawTeam ? normalizeNflTeam(rawTeam) : null,
      text,
      scorerExternalId: null,
      yards: null,
    });
  }
  return out;
}

/**
 * Pure: one unwrapped Tank01 `/getNFLBoxScore` body -> the neutral Live box.
 *
 * @param {object} box  unwrapped body (see tank01Feed.tank01Body)
 * @returns {object} Live box
 */
function fromBox(box) {
  const b = box || {};
  const playerStats = b.playerStats || {};
  const bonusByPlayer = extractPlayByPlayBonusStats(b.allPlayByPlay);

  // A kick or punt return TD is the DEF's defensive TD too (CONTEXT.md **DEF**). Tank01's defTD
  // counts some and not others, and when it does the returner's own Defense.defTD carries it
  // (2026 w14 LAC@LV counted, w12 NYG@IND not), so a returner adds only the return TDs beyond
  // his own defTD (#3411).
  // shortcut: a man with a left-out return TD and a separate defensive TD in the same game
  // under-credits his DEF by one until the nflverse correction, net against defTD minus
  // interceptionTDs once a captured box shows Tank01 keeps the two apart.
  const returnTdCredit = {};
  const players = [];
  for (const entry of Object.values(playerStats)) {
    if (!entry || entry.playerID == null) continue;
    const externalId = String(entry.playerID);
    const stats = {
      ...normalizeTank01Stats(entry),
      ...normalizeTank01IdpStats(entry),
      ...(bonusByPlayer.get(externalId) || {}),
    };
    players.push({ externalId, stats });
    const uncounted = stats.returnTDs - stats.idpDefensiveTD;
    const team = normalizeNflTeam(entry.teamAbv || entry.team);
    if (uncounted > 0 && team) returnTdCredit[team] = (returnTdCredit[team] || 0) + uncounted;
    // A kick or punt return TD scores as the returner's returnTDs only (ruling, #3435). Netted here,
    // after the DEF credit above has read the un-netted value.
    // shortcut: a man with an interception- or fumble-return TD plus a return TD Tank01 left out of
    // his defTD loses one defensive TD until the nflverse correction restores it, upgrade to netting
    // only the return TDs his defTD actually counted once a captured box shows Tank01's split.
    stats.idpDefensiveTD = Math.max(stats.idpDefensiveTD - stats.returnTDs, 0);
  }

  // One aggregate DST line per side. `blockedFG`/`blockedXP`/`blockedPunt` on a
  // team's OWN teamStats line count the blocks that team MADE (4 of 4 real
  // games, #2244), so each side's defense reads its own line and only the
  // points allowed come from the opponent (normalizeTank01DstStats).
  const dst = b.DST || {};
  const teamStats = b.teamStats || {};
  const lineScore = b.lineScore || {};
  const teamDefense = {};
  for (const side of ['home', 'away']) {
    const dstSide = dst[side];
    const rawAbbr = dstSide && dstSide.teamAbv ? String(dstSide.teamAbv).toUpperCase() : null;
    const teamCode = rawAbbr ? normalizeNflTeam(rawAbbr) : null;
    if (!teamCode) continue;
    const opponentSide = side === 'home' ? 'away' : 'home';
    teamDefense[teamCode] = normalizeTank01DstStats(
      dstSide,
      teamStats[side],
      sideScore(lineScore, opponentSide)
    );
    teamDefense[teamCode].defensiveTD += returnTdCredit[teamCode] || 0;
  }

  return {
    gameId: b.gameID != null ? String(b.gameID) : null,
    source: 'tank01',
    isFinal: isFinalBox(b),
    players,
    teamDefense,
    scoreSummaryLines: scoreSummaryLines(b),
  };
}

module.exports = { fromBox, isFinalBox, scoreSummaryLines };
