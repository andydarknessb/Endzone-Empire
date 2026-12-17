const test = require('node:test');
const assert = require('node:assert/strict');
const espnBoxSource = require('../services/espnBoxSource');
const summary = require('./fixtures/espn-summary-2026-w1-ne-sea-final.json');

/**
 * The ESPN adapter behind the Box source seam (#1184, ADR 0035), bound to the
 * real NE at SEA 2026 week 1 final summary. Every number asserted here is read
 * off the fixture by hand, not recomputed from it.
 */

const GAME_ID = '20260909_NE@SEA';

function liveBox() {
  return espnBoxSource.fromSummary(summary, { gameId: GAME_ID });
}

const player = (box, externalId) => box.players.find((p) => p.externalId === externalId);

test('espnBoxSource: shape and identity', () => {
  const box = liveBox();
  assert.equal(box.source, 'espn');
  assert.equal(box.gameId, GAME_ID);
  assert.equal(box.espnEventId, '401872656');
  assert.equal(box.isFinal, true);
  assert.ok(Array.isArray(box.players) && box.players.length > 40, 'both teams’ box rows are present');
  assert.deepEqual(Object.keys(box.teamDefense).sort(), ['NE', 'SEA']);
});

test('espnBoxSource: Jaxon Smith-Njigba reads 8 receptions, 122 yards, 1 TD and a 45-yard TD length from the summary line', () => {
  const jsn = player(liveBox(), '4430878');
  assert.ok(jsn, 'JSN is keyed by his ESPN athlete id, which is players.external_id');
  assert.equal(jsn.stats.receptions, 8);
  assert.equal(jsn.stats.receivingYards, 122);
  assert.equal(jsn.stats.receivingTDs, 1);
  assert.deepEqual(jsn.stats.receivingTDLengths, [45]);
  // Every offensive parity key is present (zeros where the box has nothing),
  // as the Tank01 path writes them.
  for (const key of ['passingYards', 'passingTDs', 'interceptions', 'rushingYards', 'rushingTDs', 'fumbles', 'fieldGoal', 'extraPoint', 'returnTDs', 'puntReturns', 'puntReturnYards']) {
    assert.ok(key in jsn.stats, `${key} present`);
  }
});

test('espnBoxSource: Drake Maye reads 23/33 for 178, 1 TD, 3 INT, and the matching 2-yard passing TD length', () => {
  const maye = player(liveBox(), '4431452');
  assert.equal(maye.stats.passingYards, 178);
  assert.equal(maye.stats.passingTDs, 1);
  assert.equal(maye.stats.interceptions, 3);
  assert.deepEqual(maye.stats.passingTDLengths, [2]);
  // He also ran 7 times for 47 with no score.
  assert.equal(maye.stats.rushingYards, 47);
  assert.equal(maye.stats.rushingTDs, 0);
});

test('espnBoxSource: Drew Lock gets the 45-yard passing TD length that pairs with JSN’s catch', () => {
  const lock = player(liveBox(), '3924327');
  assert.equal(lock.stats.passingTDs, 1);
  assert.deepEqual(lock.stats.passingTDLengths, [45]);
});

test('espnBoxSource: the two kicking lines produce FG distances from the summary lines and no missed XP', () => {
  const box = liveBox();
  const borregales = player(box, '4569923');
  assert.equal(borregales.stats.fieldGoal, 1);
  assert.equal(borregales.stats.fieldGoalMissed, 0);
  assert.equal(borregales.stats.extraPoint, 1);
  assert.equal(borregales.stats.extraPointMissed, 0);
  assert.deepEqual(borregales.stats.fieldGoalDistances, [50]);
  const myers = player(box, '2473037');
  assert.equal(myers.stats.fieldGoal, 2);
  assert.deepEqual(myers.stats.fieldGoalDistances, [30, 26]);
  assert.equal(myers.stats.extraPointMissed, 0);
});

test('espnBoxSource: the SEA team-defense line carries NE’s points and total yards, sacks and interceptions summed from the defensive box', () => {
  const sea = liveBox().teamDefense.SEA;
  assert.equal(sea.pointsAllowed, 10, 'NE scored 10');
  assert.equal(sea.yardsAllowed, 277, 'NE’s totalYards');
  assert.equal(sea.interceptionReturn, 3, 'three SEA interceptions in the box');
  assert.equal(sea.sack, 3, 'Maye was sacked 3 times');
  assert.equal(sea.defensiveTD, 0);
  assert.equal(sea.safety, 0);
  assert.equal(sea.fumbleRecovery, 0, 'no fumbles in this game');
  assert.equal(sea.blockedKick, 0);
  const ne = liveBox().teamDefense.NE;
  assert.equal(ne.pointsAllowed, 13);
  assert.equal(ne.yardsAllowed, 285);
  assert.equal(ne.sack, 2);
  assert.equal(ne.interceptionReturn, 0);
});

test('espnBoxSource: an IDP line maps tackles, TFL, PD and QB hits, assisted = total minus solo, INT yards pass through', () => {
  const box = liveBox();
  const thomas = player(box, '4428659'); // Drake Thomas: 9 TOT, 3 SOLO, 1 sack, 1 TFL, 0 PD, 1 QBH
  assert.equal(thomas.stats.soloTackle, 3);
  assert.equal(thomas.stats.assistedTackle, 6);
  assert.equal(thomas.stats.idpSack, 1);
  assert.equal(thomas.stats.tacklesForLoss, 1);
  assert.equal(thomas.stats.qbHit, 1);
  assert.equal(thomas.stats.idpDefensiveTD, 0);
  const pritchett = player(box, '4567222'); // 1 INT for 30 yards
  assert.equal(pritchett.stats.idpInterception, 1);
  assert.equal(pritchett.stats.idpInterceptionReturnYards, 30);
});

test('espnBoxSource: an interception-return touchdown counts fully as idpDefensiveTD, not subtracted out (issue #1386)', () => {
  // NE at SEA had no real pick-six; clone the fixture and give Pritchett's
  // real INT line a touchdown on both the "defensive" and "interceptions"
  // categories, the same as ESPN reports it live (a pick-six is credited on
  // both), same pattern as the synthetic rushing-TD case above.
  const withPickSix = JSON.parse(JSON.stringify(summary));
  let sawDefensive = false;
  let sawInterception = false;
  for (const teamPlayers of withPickSix.boxscore.players) {
    for (const category of teamPlayers.statistics) {
      const line = category.athletes.find((a) => a.athlete.id === '4567222');
      if (!line) continue;
      if (category.name === 'defensive') {
        line.stats[category.keys.indexOf('defensiveTouchdowns')] = '1';
        sawDefensive = true;
      } else if (category.name === 'interceptions') {
        line.stats[category.keys.indexOf('interceptionTouchdowns')] = '1';
        sawInterception = true;
      }
    }
  }
  assert.ok(sawDefensive && sawInterception, 'fixture shape sanity: both categories carry Pritchett');
  const box = espnBoxSource.fromSummary(withPickSix, { gameId: GAME_ID });
  const pritchett = player(box, '4567222');
  assert.equal(pritchett.stats.idpInterception, 1);
  assert.equal(pritchett.stats.idpDefensiveTD, 1);
});

test('espnBoxSource: return lines pass kick-return yards through and count return TDs', () => {
  const shaheed = player(liveBox(), '4032473'); // 3 KR for 80, 1 PR for 9
  assert.equal(shaheed.stats.kickReturnYards, 80);
  assert.equal(shaheed.stats.puntReturns, 1);
  assert.equal(shaheed.stats.puntReturnYards, 9);
  assert.equal(shaheed.stats.returnTDs, 0);
});

test('espnBoxSource: Score summary lines are carried as lines, never as Scoring plays', () => {
  const box = liveBox();
  assert.equal(box.scoreSummaryLines.length, 5);
  const first = box.scoreSummaryLines[0];
  assert.deepEqual(
    { kind: first.kind, period: first.period, clock: first.clock, teamCode: first.teamCode, scorerExternalId: first.scorerExternalId, yards: first.yards },
    { kind: 'Passing Touchdown', period: 2, clock: '9:11', teamCode: 'NE', scorerExternalId: '4831959', yards: 2 }
  );
  assert.equal(first.text, 'Eli Raridon 2 Yd pass from Drake Maye (Andy Borregales Kick)');
});

test('espnBoxSource: a rushing touchdown Score summary line gives the rusher a rushingTDLengths entry', () => {
  // NE at SEA had no rushing score; the line shape is real ("Daniel Jones 1 Yd
  // Rush (Spencer Shrader Kick)", IND 2025 week 1) with a scorer on this roster.
  const withRush = {
    ...summary,
    scoringPlays: [
      ...summary.scoringPlays,
      {
        type: { text: 'Rushing Touchdown' },
        text: 'Rhamondre Stevenson 3 Yd Rush (Andy Borregales Kick)',
        period: { number: 4 },
        clock: { displayValue: '2:00' },
        team: { abbreviation: 'NE' },
      },
    ],
  };
  const box = espnBoxSource.fromSummary(withRush, { gameId: GAME_ID });
  assert.deepEqual(player(box, '4569173').stats.rushingTDLengths, [3]);
  assert.equal(box.scoreSummaryLines.at(-1).scorerExternalId, '4569173');
  assert.equal(box.scoreSummaryLines.at(-1).yards, 3);
});

test('espnBoxSource: a summary with no athletes for a game in progress yields an empty players list (the shape-failure signal)', () => {
  const hollow = {
    header: { id: '1', competitions: [{ id: '1', status: { type: { state: 'in' } }, competitors: summary.header.competitions[0].competitors }] },
    boxscore: { teams: [], players: [] },
    scoringPlays: [],
    drives: {},
  };
  const box = espnBoxSource.fromSummary(hollow, { gameId: GAME_ID });
  assert.equal(box.isFinal, false);
  assert.deepEqual(box.players, []);
});

// #2219: in 2026 week 5 SF at SEA, Gracen Halton (SF) forced G.Holani's fumble
// at the SEA goal line and recovered it himself in the end zone for the TD. The
// live stats stored idpDefensiveTD 2 for Halton and defensiveTD 2 for SF DEF:
// most likely the one-shot Tank01 Final box (applied ~15 minutes after final)
// read a transient defTD 2; nothing in the ESPN read doubles it. This trimmed real
// summary (event 401872992) pins the one-TD reading: forcing and recovering the
// same fumble is one defensive TD and one recovery, not two.
test('espnBoxSource: a fumble forced and recovered in the end zone by the same player is one idpDefensiveTD and one team defensiveTD (#2219)', () => {
  const sfSea = require('./fixtures/espn-summary-2026-w5-sf-sea-final.json');
  const box = espnBoxSource.fromSummary(sfSea, { gameId: '20261011_SF@SEA' });
  const halton = player(box, '4685369');
  assert.equal(halton.stats.idpDefensiveTD, 1);
  assert.equal(halton.stats.forcedFumble, 1);
  assert.equal(halton.stats.idpFumbleRecovery, 1);
  assert.equal(box.teamDefense.SF.defensiveTD, 1);
  assert.equal(box.teamDefense.SEA.defensiveTD, 0);

  const plays = box.playTextFindings.filter((f) => f.text.includes('RECOVERED by SF-G.Halton'));
  assert.equal(plays.length, 1, 'the Halton play yields exactly one finding');
  assert.equal(plays[0].fumbleRecoveredBy, 'SF');
  assert.equal(plays[0].recoveringPlayer, '4685369');
  assert.equal(plays[0].forcedBy, '4685369');
  assert.equal(plays[0].forcingTeam, 'SF');
  // The game's other recoveries are untouched by the Halton play: SF has this
  // one plus Mustapha's, SEA has Saubert's and Jobe's.
  assert.equal(box.teamDefense.SF.fumbleRecovery, 2);
  assert.equal(box.teamDefense.SEA.fumbleRecovery, 2);
});

// #3409 (CONTEXT.md **DEF**): the ESPN box credits a DEF with each kickoff, punt
// and blocked-punt return TD once. A return TD its scorer's defensive row already
// carries is that same play, not a second one.
test('espnBoxSource: a punt return TD the defensive row does not book credits the scoring DEF once (401872959)', () => {
  const box = espnBoxSource.fromSummary(require('./fixtures/espn-summary-2026-w3-min-tb-final.json'), { gameId: '20260927_MIN@TB' });
  assert.equal(box.espnEventId, '401872959');
  assert.equal(box.teamDefense.MIN.defensiveTD, 1);
  assert.equal(box.teamDefense.TB.defensiveTD, 0);
  assert.equal(player(box, '4430656').stats.returnTDs, 1, 'Myles Price keeps his return TD');
});

test('espnBoxSource: a kickoff return TD the defensive row does not book credits the scoring DEF once (401873068)', () => {
  const box = espnBoxSource.fromSummary(require('./fixtures/espn-summary-2026-w11-bal-car-final.json'), { gameId: '20261122_BAL@CAR' });
  assert.equal(box.espnEventId, '401873068');
  assert.equal(box.teamDefense.BAL.defensiveTD, 1);
  assert.equal(box.teamDefense.CAR.defensiveTD, 0);
  assert.equal(player(box, '4696882').stats.returnTDs, 1, 'Devontez Walker keeps his return TD');
  assert.equal(player(box, '4696882').stats.idpDefensiveTD, 0, 'no defensive row TD to net, and never negative');
});

test('espnBoxSource: a kickoff return TD the scorer’s defensive row also books is one DEF TD (401873084)', () => {
  const box = espnBoxSource.fromSummary(require('./fixtures/espn-summary-2026-w12-atl-min-final.json'), { gameId: '20261129_ATL@MIN' });
  assert.equal(box.espnEventId, '401873084');
  assert.equal(box.teamDefense.MIN.defensiveTD, 1);
  assert.equal(box.teamDefense.ATL.defensiveTD, 0);
  assert.equal(player(box, '4430656').stats.returnTDs, 1, 'Myles Price keeps his return TD');
  assert.equal(player(box, '4430656').stats.idpDefensiveTD, 0, 'his return TD is returnTDs only, not his defensive TD (#3435)');
});

// #3471: a return TD the returner's defensive row also books is his returnTDs, so
// the second booking is what he keeps as idpDefensiveTD; the DEF is still credited once.
test('espnBoxSource: a kickoff return TD on a row that books two defensive TDs keeps one as idpDefensiveTD (401873084 clone)', () => {
  const twoBooked = JSON.parse(JSON.stringify(require('./fixtures/espn-summary-2026-w12-atl-min-final.json')));
  const minSide = twoBooked.boxscore.players.find((side) => side.team.abbreviation === 'MIN');
  const defense = minSide.statistics.find((group) => group.name === 'defensive');
  const price = defense.athletes.find((a) => a.athlete.id === '4430656');
  price.stats[defense.keys.indexOf('defensiveTouchdowns')] = '2';
  const box = espnBoxSource.fromSummary(twoBooked, { gameId: '20261129_ATL@MIN' });
  const pricePlayer = player(box, '4430656');
  assert.equal(pricePlayer.stats.returnTDs, 1);
  assert.equal(pricePlayer.stats.idpDefensiveTD, 1, 'two booked defensive TDs less the one return TD');
  assert.equal(box.teamDefense.MIN.defensiveTD, 2);
  assert.equal(box.teamDefense.ATL.defensiveTD, 0);
});

test('espnBoxSource: a blocked-punt return TD the scorer’s defensive row books is one DEF TD (401873080)', () => {
  const box = espnBoxSource.fromSummary(require('./fixtures/espn-summary-2026-w12-phi-dal-final.json'), { gameId: '20261126_PHI@DAL' });
  assert.equal(box.espnEventId, '401873080');
  assert.equal(box.teamDefense.PHI.defensiveTD, 1);
  assert.equal(box.teamDefense.DAL.defensiveTD, 0);
  assert.equal(player(box, '4218312').stats.returnTDs, 0, 'Kenny Moore II scores from a defensive row only');
  assert.equal(player(box, '4218312').stats.idpDefensiveTD, 1, 'Kenny Moore II books the blocked-punt TD on his defensive row');
});

test('espnBoxSource: a punt return TD and a fumble-return TD in one game are two DEF TDs (401872959 + w5 fumble-return play)', () => {
  const withFumbleReturn = JSON.parse(JSON.stringify(require('./fixtures/espn-summary-2026-w3-min-tb-final.json')));
  const minTeam = withFumbleReturn.scoringPlays.find((p) => p.team && p.team.abbreviation === 'MIN').team;
  const fumbleReturn = JSON.parse(JSON.stringify(require('./fixtures/espn-summary-2026-w5-sf-sea-final.json').scoringPlays[0]));
  fumbleReturn.team = minTeam;
  withFumbleReturn.scoringPlays.push(fumbleReturn);
  // A different MIN defender books a defensive TD on his own row.
  const minSide = withFumbleReturn.boxscore.players.find((side) => side.team.abbreviation === 'MIN');
  const defense = minSide.statistics.find((group) => group.name === 'defensive');
  const other = defense.athletes.find((a) => a.athlete.id !== '4430656');
  other.stats[defense.keys.indexOf('defensiveTouchdowns')] = '1';
  const box = espnBoxSource.fromSummary(withFumbleReturn, { gameId: '20260927_MIN@TB' });
  assert.equal(box.teamDefense.MIN.defensiveTD, 2);
  assert.equal(box.teamDefense.TB.defensiveTD, 0);
});

// #3467: an unresolved scorer name (a `Jr.` on the play text that the box lacks)
// matches the team's defensive TDs, so a booked TD is one DEF TD and not two.
test('espnBoxSource: an unresolved kickoff-return scorer whose defensive row books the TD is one DEF TD (401873084, Jr. on the play text)', () => {
  const withSuffix = JSON.parse(JSON.stringify(require('./fixtures/espn-summary-2026-w12-atl-min-final.json')));
  const play = withSuffix.scoringPlays.find((p) => p.text === 'Myles Price 99 Yd Kickoff Return (Will Reichard Kick)');
  play.text = 'Myles Price Jr. 99 Yd Kickoff Return (Will Reichard Kick)';
  const box = espnBoxSource.fromSummary(withSuffix, { gameId: '20261129_ATL@MIN' });
  assert.equal(box.teamDefense.MIN.defensiveTD, 1);
  assert.equal(box.teamDefense.ATL.defensiveTD, 0);
});

test('espnBoxSource: an unresolved punt-return scorer whose defensive row books nothing still credits the DEF once (401872959, Jr. on the play text)', () => {
  const withSuffix = JSON.parse(JSON.stringify(require('./fixtures/espn-summary-2026-w3-min-tb-final.json')));
  const play = withSuffix.scoringPlays.find((p) => p.text === 'Myles Price 86 Yd Punt Return (Will Reichard Kick)');
  play.text = 'Myles Price Jr. 86 Yd Punt Return (Will Reichard Kick)';
  const box = espnBoxSource.fromSummary(withSuffix, { gameId: '20260927_MIN@TB' });
  assert.equal(box.teamDefense.MIN.defensiveTD, 1);
  assert.equal(box.teamDefense.TB.defensiveTD, 0);
});

test('espnBoxSource: two kickoff return TDs by one scorer whose row books one are two DEF TDs (401873084 + clone)', () => {
  const twice = JSON.parse(JSON.stringify(require('./fixtures/espn-summary-2026-w12-atl-min-final.json')));
  const first = twice.scoringPlays.find((p) => p.text === 'Myles Price 99 Yd Kickoff Return (Will Reichard Kick)');
  twice.scoringPlays.push(JSON.parse(JSON.stringify(first)));
  const box = espnBoxSource.fromSummary(twice, { gameId: '20261129_ATL@MIN' });
  assert.equal(box.teamDefense.MIN.defensiveTD, 2);
  assert.equal(player(box, '4430656').stats.returnTDs, 1, 'Myles Price keeps one return TD: the box row');
});
