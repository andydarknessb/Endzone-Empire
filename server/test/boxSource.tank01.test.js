const test = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../modules/pool');
const scoring = require('../services/boxScoreApply.service');
const tank01BoxSource = require('../services/tank01BoxSource');
const golden = require('./fixtures/tank01-box-golden.json');

/**
 * The Box source seam (#1183, ADR 0035): applyGameBoxScore consumes one
 * source-neutral Live box, and the Tank01 adapter is the first thing behind it.
 * This golden pins the adapter's applied output: player_stats.stats stays
 * byte-identical to the pre-refactor path captured from origin/integration
 * 705a7598, while the plays array reflects the per-play pointsDelta contract
 * introduced by #1545.
 *
 * Green for the wrong reason is the risk: the second test seeds a wrong key
 * and proves the comparison goes red before the first test's green is trusted.
 */

function mapsFromFixture() {
  const m = golden.maps;
  return {
    idByExternal: new Map(m.idByExternal),
    metaById: new Map(m.metaById),
    defByTeamCode: new Map(m.defByTeamCode),
    prevById: new Map(m.prevById),
    opponentByTeam: new Map(m.opponentByTeam),
  };
}

function stubUpserts(t) {
  const upserts = [];
  t.mock.method(pool, 'query', async (sql, params) => {
    if (String(sql).includes('INTO "player_stats"')) {
      upserts.push([params[0], params[1], params[2], JSON.parse(params[3]), params[4]]);
      return { rows: [] };
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  return upserts;
}

// The golden pins the wire shape of a play. statsBefore/statsAfter ride the
// server-side play for the big-play alert and are stripped before the socket emit
// (matchupScoring), so they are compared on their own, not baked into the golden.
const wireShape = ({ statsBefore, statsAfter, ...rest }) => rest;
const assertStatLines = (plays, upserts) => {
  for (const p of plays) {
    assert.equal(typeof p.statsBefore, 'object', `play for ${p.playerId} carries statsBefore`);
    assert.equal(typeof p.statsAfter, 'object', `play for ${p.playerId} carries statsAfter`);
    const stored = upserts.find((u) => u[0] === p.playerId);
    assert.deepEqual(p.statsAfter, stored[3], `statsAfter is the line stored for ${p.playerId}`);
  }
};

test('tank01BoxSource: the adapter output applied through applyGameBoxScore matches the golden contract', async (t) => {
  const upserts = stubUpserts(t);
  const liveBox = tank01BoxSource.fromBox(golden.box);
  assert.equal(liveBox.source, 'tank01');
  assert.equal(liveBox.gameId, '20260913_JAC@WSH');
  assert.equal(liveBox.isFinal, false);

  const out = await scoring.applyGameBoxScore({ liveBox, season: 2026, week: 2, maps: mapsFromFixture() });

  assert.equal(out.updated, golden.expected.updated);
  // stats jsonb identical, in write order. Compared as objects, not as strings:
  // Postgres jsonb keeps no key order, and the carried keys' order follows the
  // stored line now that the write module owns the carry (#1760).
  assert.deepEqual(upserts, golden.expected.upserts);
  assert.deepEqual(out.plays.map(wireShape), golden.expected.plays);
  assert.ok(out.plays.length > 0);
  assertStatLines(out.plays, upserts);

  // #1545 self-check, independent of the golden file: a multi-play player's
  // pointsDelta values changed (each play now carries its own marginal share
  // instead of the whole change stamped on every play), but they must still
  // SUM to the exact single value the pre-refactor golden (705a7598) stamped
  // on every one of that player's plays. Hardcoded here rather than read back
  // off `golden.expected`, so a bad regen of the fixture (e.g. one that
  // silently drops points somewhere) cannot agree with its own wrong values.
  // #3411 added the WSH DEF's punt-return TD (6) to player 91: 20 becomes 26.
  const PRE_REFACTOR_WHOLE_DELTA_BY_PLAYER = { 15: 6, 11: 13.78, 13: 5, 91: 26, 92: 6 };
  const sumByPlayer = new Map();
  for (const p of out.plays) {
    sumByPlayer.set(p.playerId, Math.round(((sumByPlayer.get(p.playerId) || 0) + p.pointsDelta) * 100) / 100);
  }
  for (const [playerId, whole] of Object.entries(PRE_REFACTOR_WHOLE_DELTA_BY_PLAYER)) {
    assert.equal(
      sumByPlayer.get(Number(playerId)), whole,
      `player ${playerId}'s plays must still sum to the pre-refactor whole delta ${whole}`
    );
  }
});

test('tank01BoxSource golden: a drifted key is caught (the comparison can go red)', async (t) => {
  const upserts = stubUpserts(t);
  const liveBox = tank01BoxSource.fromBox(golden.box);
  // Seed the wrong input: one player's receptions off by one.
  const wr = liveBox.players.find((p) => p.externalId === '4430878');
  wr.stats.receptions += 1;
  await scoring.applyGameBoxScore({ liveBox, season: 2026, week: 2, maps: mapsFromFixture() });
  assert.notDeepEqual(
    upserts.map((u) => JSON.stringify(u[3])),
    golden.expected.upserts.map((u) => JSON.stringify(u[3])),
    'a one-key drift must not compare equal'
  );
});

test('tank01BoxSource: the neutral shape carries every key the live path scores or animates', () => {
  const liveBox = tank01BoxSource.fromBox(golden.box);
  const keys = new Set(liveBox.players.flatMap((p) => Object.keys(p.stats)));
  for (const key of [
    'passingYards', 'passingTDs', 'interceptions', 'rushingYards', 'rushingTDs', 'receivingYards',
    'receivingTDs', 'receptions', 'fumbles', 'fieldGoal', 'fieldGoalMissed', 'extraPoint',
    'extraPointMissed', 'returnTDs', 'puntReturns', 'puntReturnYards',
    'soloTackle', 'assistedTackle', 'idpSack', 'idpInterception', 'forcedFumble',
    'passDeflection', 'qbHit', 'tacklesForLoss', 'idpDefensiveTD', 'twoPointReturn',
    'fieldGoalDistances', 'passingTDLengths', 'rushingTDLengths', 'receivingTDLengths',
  ]) {
    assert.ok(keys.has(key), `${key} must be produced by the Tank01 adapter`);
  }
  // Tank01's per-player fumblesRecovered counts own-team recoveries; the Final
  // box leaves idpFumbleRecovery to the Live box and nflverse (#2002).
  assert.equal(keys.has('idpFumbleRecovery'), false);
  // Team defense is keyed by folded Team code (WAS, never WSH), one line per side.
  assert.deepEqual(Object.keys(liveBox.teamDefense).sort(), ['JAX', 'WAS']);
  assert.deepEqual(Object.keys(liveBox.teamDefense.WAS).sort(), [
    'blockedKick', 'defensiveTD', 'fumbleRecovery', 'interceptionReturn', 'pointsAllowed', 'sack', 'safety', 'yardsAllowed',
  ]);
  // Blocks are credited to the side whose OWN teamStats line carries them: that
  // line counts the blocks the team made (#2244).
  assert.equal(liveBox.teamDefense.WAS.blockedKick, 2, 'WSH made an XP and a punt block: WAS gets 2');
  assert.equal(liveBox.teamDefense.JAX.blockedKick, 1, 'JAC made a FG block: JAX gets 1');
  // Players the pool does not know are still in the shape; the apply skips them.
  assert.ok(liveBox.players.some((p) => p.externalId === '999999'));
});

test('tank01BoxSource: pointsAllowed comes from the opponent\'s lineScore total, not Tank01\'s ptsAllowed (#1384)', () => {
  // DST.home.ptsAllowed says 27 (Tank01's own convention: the opponent's
  // score minus 6 per opposing non-offensive TD), but the away side actually
  // put 33 on the board per lineScore — a non-offensive TD masked the true
  // score under the old convention. pointsAllowed must read the scoreboard
  // total, not the drifted ptsAllowed field.
  const box = {
    gameID: '20260913_JAC@WSH',
    home: 'WSH',
    away: 'JAC',
    DST: {
      home: {
        teamAbv: 'WSH', sacks: '0', defensiveInterceptions: '0', fumblesRecovered: '0',
        defTD: '0', safeties: '0', ptsAllowed: '27', ydsAllowed: '0',
      },
      away: {
        teamAbv: 'JAC', sacks: '0', defensiveInterceptions: '0', fumblesRecovered: '0',
        defTD: '0', safeties: '0', ptsAllowed: '0', ydsAllowed: '0',
      },
    },
    teamStats: { home: { teamAbv: 'WSH' }, away: { teamAbv: 'JAC' } },
    lineScore: {
      away: { Q1: '7', Q2: '10', Q3: '10', Q4: '6' },
    },
  };
  const liveBox = tank01BoxSource.fromBox(box);
  assert.equal(liveBox.teamDefense.WAS.pointsAllowed, 33);
});

test('tank01BoxSource: pointsAllowed falls back to DST ptsAllowed when the box has no lineScore for that side (#1384 f1)', () => {
  // fromBox also serves the in-progress Live box fallback (liveBox.js
  // fetchTank01, ADR 0035), whose box may carry no lineScore yet. Reading
  // the missing side as an absent lineScore -> 0 pointsAllowed would score
  // a shutout that never happened; it must fall back to DST ptsAllowed.
  const box = {
    gameID: '20260913_JAC@WSH',
    home: 'WSH',
    away: 'JAC',
    DST: {
      home: {
        teamAbv: 'WSH', sacks: '0', defensiveInterceptions: '0', fumblesRecovered: '0',
        defTD: '0', safeties: '0', ptsAllowed: '17', ydsAllowed: '0',
      },
      away: {
        teamAbv: 'JAC', sacks: '0', defensiveInterceptions: '0', fumblesRecovered: '0',
        defTD: '0', safeties: '0', ptsAllowed: '0', ydsAllowed: '0',
      },
    },
    teamStats: { home: { teamAbv: 'WSH' }, away: { teamAbv: 'JAC' } },
    // No lineScore at all.
  };
  const liveBox = tank01BoxSource.fromBox(box);
  assert.equal(liveBox.teamDefense.WAS.pointsAllowed, 17);
});

test('tank01BoxSource: a real lineScore shutout (0) for the opponent still wins over DST ptsAllowed (#1384 f1)', () => {
  // A present lineScore always wins, even when it sums to 0 — a real
  // shutout must still read 0, not fall back to a non-zero ptsAllowed.
  const box = {
    gameID: '20260913_JAC@WSH',
    home: 'WSH',
    away: 'JAC',
    DST: {
      home: {
        teamAbv: 'WSH', sacks: '0', defensiveInterceptions: '0', fumblesRecovered: '0',
        defTD: '0', safeties: '0', ptsAllowed: '3', ydsAllowed: '0',
      },
      away: {
        teamAbv: 'JAC', sacks: '0', defensiveInterceptions: '0', fumblesRecovered: '0',
        defTD: '0', safeties: '0', ptsAllowed: '0', ydsAllowed: '0',
      },
    },
    teamStats: { home: { teamAbv: 'WSH' }, away: { teamAbv: 'JAC' } },
    lineScore: {
      away: { Q1: '0', Q2: '0', Q3: '0', Q4: '0' },
    },
  };
  const liveBox = tank01BoxSource.fromBox(box);
  assert.equal(liveBox.teamDefense.WAS.pointsAllowed, 0);
});

test('tank01BoxSource: an absent ydsAllowed on the DST side omits yardsAllowed from that side\'s teamDefense line (#1549)', () => {
  const box = JSON.parse(JSON.stringify(golden.box));
  delete box.DST.home.ydsAllowed;
  const liveBox = tank01BoxSource.fromBox(box);
  // golden.box.home is 'WSH', folded to 'WAS' as team-defense keys always are.
  assert.equal('yardsAllowed' in liveBox.teamDefense.WAS, false);
});

test('applyGameBoxScore: a raw Tank01 box is still accepted and routed through the adapter', async (t) => {
  // The existing scoring tests pass `box`; the seam accepts it and adapts it so
  // no assertion in them had to change (#1183 done-when).
  const upserts = stubUpserts(t);
  const out = await scoring.applyGameBoxScore({ box: golden.box, season: 2026, week: 2, maps: mapsFromFixture() });
  assert.deepEqual(out.plays.map(wireShape), golden.expected.plays);
  assert.equal(upserts.length, golden.expected.upserts.length);
});

// #2219: in 2026 week 5 SF at SEA, Gracen Halton (SF) forced G.Holani's fumble
// at the SEA goal line and recovered it himself in the end zone for the TD. The
// live stats stored idpDefensiveTD 2 for Halton and defensiveTD 2 for SF DEF:
// most likely the one-shot Tank01 Final box (applied ~15 minutes after final)
// read a transient defTD 2; nothing in our parsing doubles it. The recorded box now
// reads defTD 1 everywhere; this fixture pins that one-TD reading so a forced
// and recovered end-zone fumble stays one idpDefensiveTD and one team defensiveTD.
test('tank01BoxSource: a fumble forced and recovered in the end zone by the same player is one idpDefensiveTD and one team defensiveTD (#2219)', () => {
  const liveBox = tank01BoxSource.fromBox(require('./fixtures/tank01-box-2026-w5-sf-sea-final.json'));
  assert.equal(liveBox.gameId, '20261011_SF@SEA');
  assert.equal(liveBox.isFinal, true);
  const halton = liveBox.players.find((p) => p.externalId === '4685369');
  assert.equal(halton.stats.forcedFumble, 1);
  assert.equal(halton.stats.idpDefensiveTD, 1);
  assert.equal(liveBox.teamDefense.SF.defensiveTD, 1);
  assert.equal(liveBox.teamDefense.SEA.defensiveTD, 0);
});

test('tank01BoxSource: a kick return TD Tank01 already counted in defTD is credited once (w14 LAC@LV, #3411)', () => {
  const liveBox = tank01BoxSource.fromBox(require('./fixtures/tank01-box-2026-w14-lac-lv-final.json'));
  assert.equal(liveBox.teamDefense.LAC.defensiveTD, 1);
  assert.equal(liveBox.teamDefense.LV.defensiveTD, 0);
  assert.equal(liveBox.players.find((p) => p.externalId === '4038946').stats.returnTDs, 1);
});

test('tank01BoxSource: a kick return TD Tank01 also booked in the returner\'s defTD scores as returnTDs only (w14 LAC@LV, #3435)', () => {
  const liveBox = tank01BoxSource.fromBox(require('./fixtures/tank01-box-2026-w14-lac-lv-final.json'));
  const dye = liveBox.players.find((p) => p.externalId === '4038946').stats;
  assert.equal(dye.returnTDs, 1);
  assert.equal(dye.idpDefensiveTD, 0);
});

test('tank01BoxSource: a kick return TD nets out of the returner\'s defTD only, a second defensive TD he really has stays (w14 LAC@LV, #3435)', () => {
  const box = structuredClone(require('./fixtures/tank01-box-2026-w14-lac-lv-final.json'));
  box.playerStats['4038946'].Defense.defTD = '2';
  const liveBox = tank01BoxSource.fromBox(box);
  const dye = liveBox.players.find((p) => p.externalId === '4038946').stats;
  assert.equal(dye.returnTDs, 1);
  assert.equal(dye.idpDefensiveTD, 1);
});

test('tank01BoxSource: a punt return TD Tank01 left out of defTD is credited to the DEF (w12 NYG@IND, #3411)', () => {
  const liveBox = tank01BoxSource.fromBox(require('./fixtures/tank01-box-2026-w12-nyg-ind-final.json'));
  assert.equal(liveBox.teamDefense.NYG.defensiveTD, 1);
  assert.equal(liveBox.teamDefense.IND.defensiveTD, 0);
  assert.equal(liveBox.players.find((p) => p.externalId === '4427278').stats.returnTDs, 1);
});

test('tank01BoxSource: a return TD nets against the returner\'s own defTD per athlete, not per team (#3411)', () => {
  const box = structuredClone(require('./fixtures/tank01-box-2026-w12-nyg-ind-final.json'));
  box.DST.away.defTD = '1';
  // Dean Lowry (2974348) is an NYG defender with a Defense block: his own defTD of 1 is a different man's TD.
  box.playerStats['2974348'].Defense.defTD = '1';
  const liveBox = tank01BoxSource.fromBox(box);
  assert.equal(liveBox.teamDefense.NYG.defensiveTD, 2);
});

test('tank01BoxSource: two kick return TDs by a man whose defTD counts one credit the DEF with the one Tank01 left out (w14 LAC@LV, #3411)', () => {
  const box = structuredClone(require('./fixtures/tank01-box-2026-w14-lac-lv-final.json'));
  box.playerStats['4038946'].Kicking.kickReturnTD = '2';
  const liveBox = tank01BoxSource.fromBox(box);
  assert.equal(liveBox.teamDefense.LAC.defensiveTD, 2);
});

test('tank01BoxSource: two punt return TDs Tank01 left out both reach the DEF (w12 NYG@IND, #3411)', () => {
  const box = structuredClone(require('./fixtures/tank01-box-2026-w12-nyg-ind-final.json'));
  box.playerStats['4427278'].Punting.puntReturnTD = '2';
  const liveBox = tank01BoxSource.fromBox(box);
  assert.equal(liveBox.teamDefense.NYG.defensiveTD, 2);
  assert.equal(liveBox.teamDefense.IND.defensiveTD, 0);
});
