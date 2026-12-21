const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool } = require('./helpers/fakePool');
const { logger } = require('../modules/logger');
const lineup = require('../services/lineup.service');
const expectedFinal = require('../services/expectedFinal.service');
const {
  writePreviews, writePostgames, templatePreview, templatePostgame,
} = require('../services/matchupNarrative.service');
const { VOICE_BLOCK, DENY } = require('../services/voices/polkHighLegend');

/**
 * Matchup narrative (ADR 0063): templates, the template-first write, the
 * once-only preview, the overwriting postgame, the number check on a rewrite
 * and the parallel rewrites. A small world of rows behind the fake pool;
 * league_analytics is stateful and merges one (matchup, moment) key per
 * upsert, as the real SQL does.
 */

const NOW = new Date('2026-10-08T14:00:00.000Z');
const LEAGUE = { id: 71, current_season: 2026, current_week: 5 };
const NAMES = { 10: "Cory's Crunchers", 20: 'Ham Lake Hitmen', 30: 'Third Wheels', 40: 'Gridiron Geeks' };
const stripTokens = (s) => s.replace(/\[\[team:\d+\]\]/g, '');

const player = (id, name, nfl_team) => ({ id, name, nfl_team });
const starter = (playerId, position, projection, extra = {}) => ({ playerId, position, projection, ...extra });
const open = (id, home, away) => ({ id, league_id: 71, season: 2026, week: 5, home_team_id: home, away_team_id: away, final: false });

function world(extra = {}) {
  const w = {
    kickoff: '2026-10-09T00:20:00.000Z',
    matchups: [open(901, 10, 20)],
    stored: null, // the matchup_narratives data
    writes: [], // every upsert: { matchupId, moment, source }, in order
    failClaudePutFor: null, // matchup id whose claude write throws
    lineupRows: {}, // team id -> lineup_entries rows
    usage: 0,
    leagueRow: {}, // extra columns on the postgame's leagues row
    ...extra,
  };
  w.fake = createFakePool([
    [/FROM "nfl_games"/, () => ({ rows: [{ first: w.kickoff }] })],
    [/FROM "league_analytics"/, () => ({ rows: w.stored ? [{ data: w.stored }] : [] })],
    [/^INSERT INTO "league_analytics"/, async (text, params) => {
      const [, , , matchupId, moment, value] = params;
      const entry = JSON.parse(value);
      if (entry.source === 'claude' && Number(matchupId) === w.failClaudePutFor) throw new Error('write boom');
      await new Promise((resolve) => setImmediate(resolve)); // let parallel puts interleave
      w.stored = w.stored || { matchups: {} };
      w.stored.matchups[matchupId] = { ...w.stored.matchups[matchupId], [moment]: entry };
      w.writes.push({ matchupId: Number(matchupId), moment, source: entry.source });
      return { rows: [], rowCount: 1 };
    }],
    [/FROM "matchups"/, () => ({ rows: w.matchups })],
    [/FROM "teams"/, () => ({ rows: Object.entries(NAMES).map(([id, name]) => ({ id: Number(id), name })) })],
    [/FROM "players"/, () => ({ rows: w.players || [player(1, 'Josh Allen', 'BUF'), player(2, 'Bijan Robinson', 'ATL'), player(3, 'Zero Guy', 'KC')] })],
    [/FROM "leagues"/, () => ({ rows: [{ id: 71, ...w.leagueRow }] })],
    [/FROM "lineup_entries"/, (text, params) => ({ rows: w.lineupRows[params[0]] || [] })],
    [/FROM "llm_usage"/, () => ({ rows: [{ spent: w.usage }] })],
    [/^INSERT INTO "llm_usage"/, () => ({ rows: [], rowCount: 1 })],
  ]);
  return w;
}

// A Claude stub that records the request and what was stored when it was asked.
// `text` may be a function of the call index.
function stubClient(w, text) {
  const client = {
    requests: [],
    storedAtCall: [],
    messages: {
      create: async (req) => {
        const i = client.requests.length;
        client.requests.push(req);
        client.storedAtCall.push(structuredClone(w.stored));
        const out = typeof text === 'function' ? await text(i) : text;
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: out }], usage: {} };
      },
    },
  };
  return client;
}

function stubEngine(t, { home = 110, away = 100, homeStarters, awayStarters } = {}) {
  t.mock.method(lineup, 'materializeLineup', async () => {});
  t.mock.method(expectedFinal, 'expectedFinalsForWeek', async ({ teamIds }) => new Map([
    [teamIds[0], { expectedFinal: home, starters: homeStarters || [starter(1, 'QB', 24)] }],
    [teamIds[1], { expectedFinal: away, starters: awayStarters || [starter(2, 'RB', 18)] }],
  ]));
}

const preview = (w, client) => writePreviews({ league: LEAGUE, now: NOW, db: w.fake, client });
const postgame = (w, client) =>
  writePostgames({ leagueId: 71, season: 2026, week: 5, now: NOW, db: w.fake, client });

const facts = (over = {}) => ({
  home: { token: '[[team:10]]', starters: [{ name: 'Josh Allen', position: 'QB', nflTeam: 'BUF' }] },
  away: { token: '[[team:20]]', starters: [{ name: 'Bijan Robinson', position: 'RB', nflTeam: 'ATL' }] },
  favoured: 'home',
  edge: 'slim',
  ...over,
});

const finalFacts = (over = {}) => ({
  home: { token: '[[team:10]]', score: 114.5, topScorer: { name: 'Josh Allen', position: 'QB', points: 31.2 }, record: '4-1' },
  away: { token: '[[team:20]]', score: 98.2, topScorer: { name: 'Bijan Robinson', position: 'RB', points: 22 }, record: '2-3' },
  winner: '[[team:10]]',
  closest: false,
  ...over,
});

// ---- templates ---------------------------------------------------------------

test('the preview template names Teams by token only, says "this week" and states no number', () => {
  const text = templatePreview(facts());
  assert.match(text, /\[\[team:10\]\] and \[\[team:20\]\] meet this week\./);
  assert.match(text, /\[\[team:10\]\] holds a slim projected edge\./);
  assert.match(text, /Josh Allen/);
  assert.doesNotMatch(stripTokens(text), /\d/);
  assert.doesNotMatch(text, /—/);
  for (const name of Object.values(NAMES)) assert.equal(text.includes(name), false);
});

test('the preview template reads its edge word: even, slim, clear', () => {
  assert.match(templatePreview(facts({ favoured: 'even', edge: 'even' })), /neck and neck/);
  assert.match(templatePreview(facts({ favoured: 'away', edge: 'clear' })), /\[\[team:20\]\] holds a clear projected edge\./);
});

test('the postgame template carries the score and tokens, never a Team name', () => {
  const text = templatePostgame(finalFacts({ closest: true }));
  assert.match(text, /\[\[team:10\]\] beat \[\[team:20\]\] 114\.5 to 98\.2 this week, the closest finish of the week\./);
  assert.match(text, /Josh Allen led \[\[team:10\]\] with 31\.2 points/);
  assert.match(text, /\[\[team:10\]\] is now 4-1/);
  assert.doesNotMatch(text, /—/);
  for (const name of Object.values(NAMES)) assert.equal(text.includes(name), false);
  assert.match(templatePostgame(finalFacts({ winner: 'tie' })), /tied 114\.5 to 98\.2 this week/);
});

test('#3274: a tied playoff postgame says the home Team advanced, never that the game tied', () => {
  const text = templatePostgame(finalFacts({
    winner: '[[team:10]]',
    home: { ...finalFacts().home, score: 120 },
    away: { ...finalFacts().away, score: 120 },
  }));
  assert.match(text, /\[\[team:10\]\] advanced past \[\[team:20\]\] as the home Team, 120 to 120 this week\./);
  assert.doesNotMatch(text, /tied/);
});

test('the postgame template skips a top scorer with no points', () => {
  const f = finalFacts();
  f.home.topScorer.points = 0;
  f.away.topScorer.points = 0;
  assert.doesNotMatch(templatePostgame(f), /led/);
});

// ---- previews ----------------------------------------------------------------

test('a preview stores the template (names back in) before Claude is asked, then the rewrite', async (t) => {
  stubEngine(t);
  const w = world();
  const client = stubClient(w, 'A rewrite by Claude.');
  await preview(w, client);

  assert.equal(client.requests.length, 1);
  const atCall = client.storedAtCall[0].matchups[901].preview;
  assert.equal(atCall.source, 'template');
  assert.match(atCall.narrative, /Cory's Crunchers and Ham Lake Hitmen meet this week\./);
  assert.deepEqual(w.writes.map((x) => x.source), ['template', 'claude']);
  const final = w.stored.matchups[901].preview;
  assert.equal(final.source, 'claude');
  assert.equal(final.narrative, 'A rewrite by Claude.');
  assert.ok(final.generatedAt);
});

test('the preview prompt carries tokens and not one digit or Team name', async (t) => {
  stubEngine(t);
  const w = world();
  const client = stubClient(w, 'x');
  await preview(w, client);

  const { system, messages } = client.requests[0];
  const user = messages[0].content;
  assert.match(user, /\[\[team:10\]\]/);
  assert.match(user, /Josh Allen/);
  assert.match(user, /"edge": "slim"/);
  // The only digits are inside the Team tokens.
  assert.doesNotMatch(stripTokens(user), /\d/);
  for (const name of Object.values(NAMES)) {
    assert.equal(user.includes(name), false);
    assert.equal(system.includes(name), false);
  }
  assert.match(system, /Use ONLY the facts provided/);
});

test('a preview rewrite that states a number is discarded for the template', async (t) => {
  stubEngine(t);
  const w = world();
  await preview(w, stubClient(w, 'Cory\'s Crunchers win by 10.'));
  assert.equal(w.stored.matchups[901].preview.source, 'template');
  // A Team name with a digit in it is not a number of the text's own.
  const t2 = world();
  NAMES[10] = 'Team 7';
  try {
    await preview(t2, stubClient(t2, 'Team 7 holds the edge over Ham Lake Hitmen.'));
  } finally {
    NAMES[10] = "Cory's Crunchers";
  }
  assert.equal(t2.stored.matchups[901].preview.source, 'claude');
});

test('a preview keeps the template when Claude is unavailable', async (t) => {
  stubEngine(t);
  const w = world();
  await preview(w, { messages: { create: async () => { throw new Error('down'); } } });
  assert.equal(w.stored.matchups[901].preview.source, 'template');
});

test('a preview is written once per fact set: an unchanged second night asks no one and writes nothing', async (t) => {
  stubEngine(t);
  const w = world();
  const client = stubClient(w, 'First.');
  await preview(w, client);
  const writes = w.writes.length;
  await preview(w, client);
  assert.equal(client.requests.length, 1);
  assert.equal(w.writes.length, writes);
});

test('a preview whose facts changed is rewritten, template first', async (t) => {
  stubEngine(t, { home: 150, away: 100 });
  const w = world();
  const client = stubClient(w, (i) => (i === 0 ? 'Home by a lot.' : 'Away now.'));
  await preview(w, client);
  assert.match(w.stored.matchups[901].preview.facts, /"favoured":"home","edge":"clear"/);
  t.mock.restoreAll();
  stubEngine(t, { home: 100, away: 150 }); // the home lead player ruled Out on Friday
  await preview(w, client);
  assert.equal(client.requests.length, 2);
  assert.equal(client.storedAtCall[1].matchups[901].preview.source, 'template');
  assert.deepEqual(
    [w.stored.matchups[901].preview.narrative, w.stored.matchups[901].preview.source],
    ['Away now.', 'claude']
  );
  assert.match(w.stored.matchups[901].preview.facts, /"favoured":"away"/);
});

test('no preview once the first Kickoff has passed, or before a projection exists', async (t) => {
  stubEngine(t);
  const started = world({ kickoff: '2026-10-08T13:00:00.000Z' });
  await preview(started, stubClient(started, 'x'));
  assert.equal(started.writes.length, 0);

  t.mock.method(expectedFinal, 'expectedFinalsForWeek', async () => new Map([
    [10, { expectedFinal: null, starters: [] }], [20, { expectedFinal: null, starters: [] }],
  ]));
  const unprojected = world();
  await preview(unprojected, stubClient(unprojected, 'x'));
  assert.equal(unprojected.writes.length, 0);
});

test('the headliner is an available starter projected to score', async (t) => {
  stubEngine(t, {
    homeStarters: [
      starter(3, 'WR', 0), starter(2, 'RB', 30, { availability: { available: false } }), starter(1, 'QB', 12),
    ],
  });
  const w = world();
  const client = stubClient(w, 'x');
  await preview(w, client);
  assert.match(client.storedAtCall[0].matchups[901].preview.narrative, /leans on Josh Allen/);
  const sent = JSON.parse(client.requests[0].messages[0].content.split('from these facts:')[1]);
  assert.deepEqual(sent.home.starters.map((x) => x.name), ['Josh Allen']);
});

test('each lineup is materialized inside its own transaction', async (t) => {
  stubEngine(t);
  const w = world();
  const seen = [];
  t.mock.method(lineup, 'materializeLineup', async (tx, { teamId }) => {
    assert.notEqual(tx, w.fake, 'a checked-out client, not the pool');
    seen.push(teamId);
  });
  await preview(w, stubClient(w, 'Text.'));
  assert.deepEqual(seen, [10, 20]);
  assert.deepEqual(w.fake.matching(/^(BEGIN|COMMIT)$/).map((c) => c.text), ['BEGIN', 'COMMIT', 'BEGIN', 'COMMIT']);
  assert.deepEqual(w.fake.releaseArgs(), [undefined, undefined], 'both connections returned to the pool');
});

test('one failing Matchup logs and the next still gets its preview', async (t) => {
  let calls = 0;
  t.mock.method(lineup, 'materializeLineup', async () => { if (++calls === 1) throw new Error('boom'); });
  t.mock.method(expectedFinal, 'expectedFinalsForWeek', async (args) => new Map(args.teamIds.map((id) => [
    id, { expectedFinal: 100, starters: [starter(1, 'QB', 20)] },
  ])));
  const w = world({ matchups: [open(901, 10, 20), open(902, 30, 40)] });
  await preview(w, stubClient(w, 'Second.'));
  assert.equal(w.stored.matchups[901], undefined);
  assert.equal(w.stored.matchups[902].preview.narrative, 'Second.');
});

test('every template is stored before the first model call; interleaved rewrites keep both Matchups', async (t) => {
  stubEngine(t);
  const w = world({ matchups: [open(901, 10, 20), open(902, 30, 40)] });
  // The first rewrite answers last, so the two puts land out of order.
  const client = stubClient(w, async (i) => {
    await new Promise((resolve) => setTimeout(resolve, i === 0 ? 20 : 1));
    return `Rewrite ${i === 0 ? 'one' : 'two'}.`;
  });
  await preview(w, client);

  assert.equal(client.requests.length, 2);
  for (const seen of client.storedAtCall) {
    assert.equal(seen.matchups[901].preview.source, 'template');
    assert.equal(seen.matchups[902].preview.source, 'template');
  }
  assert.equal(w.stored.matchups[901].preview.narrative, 'Rewrite one.');
  assert.equal(w.stored.matchups[902].preview.narrative, 'Rewrite two.');
});

test('a rewrite whose write rejects does not stop the other Matchups', async (t) => {
  stubEngine(t);
  const w = world({ matchups: [open(901, 10, 20), open(902, 30, 40)], failClaudePutFor: 901 });
  await preview(w, stubClient(w, 'Rewritten.'));
  assert.equal(w.stored.matchups[901].preview.source, 'template');
  assert.equal(w.stored.matchups[902].preview.source, 'claude');
});

// ---- postgames ---------------------------------------------------------------

const finalMatchup = (extra = {}) => ({
  id: 901, league_id: 71, season: 2026, week: 5, home_team_id: 10, away_team_id: 20,
  home_score: '114.50', away_score: '98.20', final: true, is_playoff: false, ...extra,
});

// Home's best starter scored 31.2 (312 rushing yards at 0.1), away's 5.0.
const lineupRow = (id, name, slot, stats) => ({
  player_id: id, name, slot, position: 'RB', nfl_team: 'BUF', stats,
});
const lineups = () => ({
  10: [lineupRow(1, 'Josh Allen', 'RB1', { rushingYards: 312 }), lineupRow(4, 'Bench Guy', 'BENCH', { rushingYards: 900 })],
  20: [lineupRow(2, 'Bijan Robinson', 'RB1', { rushingYards: 50 })],
});

function postgameWorld(extra = {}) {
  return world({ matchups: [finalMatchup()], lineupRows: lineups(), ...extra });
}

function stubHeld(t) {
  t.mock.method(lineup, 'rowsHeldAsPlayed', async (db, { rows }) => rows);
}

test('a postgame overwrites the stored one and leaves the preview alone', async (t) => {
  stubHeld(t);
  const w = postgameWorld({
    stored: { matchups: { 901: { preview: { narrative: 'Before.', source: 'template' }, postgame: { narrative: 'Old.', source: 'claude' } } } },
  });
  const client = stubClient(w, 'Cory\'s Crunchers won it, 114.5 to 98.2.');
  await postgame(w, client);

  const m = w.stored.matchups[901];
  assert.equal(m.preview.narrative, 'Before.');
  assert.equal(m.postgame.source, 'claude');
  assert.equal(m.postgame.narrative, "Cory's Crunchers won it, 114.5 to 98.2.");
  const template = client.storedAtCall[0].matchups[901].postgame;
  assert.equal(template.source, 'template');
  assert.match(template.narrative, /Cory's Crunchers beat Ham Lake Hitmen 114\.5 to 98\.2 this week/);
  assert.match(template.narrative, /Josh Allen led Cory's Crunchers with \d+(\.\d+)? points/);
  assert.match(template.narrative, /Cory's Crunchers is now 1-0 and Ham Lake Hitmen is 0-1\./);
});

test('#3274: a tied playoff Matchup is stored as the home Team advancing, not as a tie', async (t) => {
  stubHeld(t);
  const w = postgameWorld({
    matchups: [finalMatchup({ home_score: '120', away_score: '120', is_playoff: true })],
  });
  const client = stubClient(w, 'x');
  await postgame(w, client);

  const template = client.storedAtCall[0].matchups[901].postgame;
  assert.match(template.narrative, /Cory's Crunchers advanced past Ham Lake Hitmen as the home Team, 120 to 120 this week/);
  assert.doesNotMatch(template.narrative, /tied/);
});

// #3308: the model is told a level playoff Matchup advanced on the tie, and a rewrite that calls it a tie is not stored.
const levelPlayoff = (extra = {}) => postgameWorld({
  matchups: [finalMatchup({ home_score: '120', away_score: '120', is_playoff: true, ...extra })],
});

test('#3308: a level playoff Matchup carries advancedOnTie in the prompt, a regular-season tie does not', async (t) => {
  stubHeld(t);
  const playoff = levelPlayoff();
  const pc = stubClient(playoff, 'x');
  await postgame(playoff, pc);
  assert.equal(JSON.parse(pc.requests[0].messages[0].content.split('facts:\n')[1]).advancedOnTie, true);
  assert.match(pc.requests[0].system, /never call that Matchup a tie/);

  const regular = postgameWorld({ matchups: [finalMatchup({ home_score: '120', away_score: '120' })] });
  const rc = stubClient(regular, 'x');
  await postgame(regular, rc);
  assert.equal('advancedOnTie' in JSON.parse(rc.requests[0].messages[0].content.split('facts:\n')[1]), false);
});

test('#3308: a level playoff rewrite that says tied is discarded; one that says advanced is stored', async (t) => {
  stubHeld(t);
  const tied = levelPlayoff();
  await postgame(tied, stubClient(tied, "Cory's Crunchers and Ham Lake Hitmen tied 120 to 120."));
  assert.equal(tied.stored.matchups[901].postgame.source, 'template');

  const advanced = levelPlayoff();
  await postgame(advanced, stubClient(advanced, "Cory's Crunchers advanced past Ham Lake Hitmen as the home Team, 120 to 120."));
  assert.equal(advanced.stored.matchups[901].postgame.source, 'claude');
});

test('the postgame prompt carries tokens, scores and top scorers, no Team name and no record', async (t) => {
  stubHeld(t);
  const w = postgameWorld({
    matchups: [finalMatchup(), finalMatchup({ id: 902, home_team_id: 30, away_team_id: 40, home_score: '100', away_score: '60' })],
  });
  const client = stubClient(w, 'x');
  await postgame(w, client);

  const user = client.requests[0].messages[0].content;
  assert.match(user, /\[\[team:10\]\]/);
  assert.match(user, /"score": 114\.5/);
  assert.match(user, /"closest": true/);
  assert.match(user, /"name": "Josh Allen"/);
  assert.doesNotMatch(user, /record|Bench Guy|1-0/);
  for (const name of Object.values(NAMES)) assert.equal(user.includes(name), false);
  assert.equal(JSON.parse(user.split('facts:\n')[1]).winner, '[[team:10]]');
});

test('a postgame rewrite stating a number the facts lack is discarded; the real score is kept', async (t) => {
  stubHeld(t);
  const wrong = postgameWorld();
  await postgame(wrong, stubClient(wrong, 'Cory\'s Crunchers won 120.5 to 98.2.'));
  assert.equal(wrong.stored.matchups[901].postgame.source, 'template');

  const record = postgameWorld();
  await postgame(record, stubClient(record, 'Cory\'s Crunchers moved to 1-0 behind a 114.5 to 98.2 win.'));
  assert.equal(record.stored.matchups[901].postgame.source, 'template');

  const right = postgameWorld();
  await postgame(right, stubClient(right, 'Cory\'s Crunchers took it 114.5 to 98.2, Josh Allen scoring 31.2 and about 31.'));
  assert.equal(right.stored.matchups[901].postgame.source, 'claude');
});

test('a week with no final Matchup writes nothing', async (t) => {
  stubHeld(t);
  const w = postgameWorld({ matchups: [finalMatchup({ final: false })] });
  await postgame(w, stubClient(w, 'x'));
  assert.equal(w.writes.length, 0);
});

// ---- Voice (ADR 0069) ----------------------------------------------------------

const BASE =
  'You rewrite short fantasy football matchup notes for a league of friends. Two or three plain ' +
  'sentences. Use ONLY the facts provided. Never invent players, scores or events. Team names ' +
  'appear as [[team:N]] tokens; copy each token exactly where the team is named. Plain text, no ' +
  'headings, no em dashes.';
const PREVIEW_BASE = `${BASE} This is a preview before kickoff: state the projected edge in words only; the text must contain no digits at all.`;
const POSTGAME_BASE = `${BASE} This is a postgame note: you may state the final score and a top scorer's points exactly as given, and no other number. When the facts carry advancedOnTie, the home Team advanced on the level score as the home Team; never call that Matchup a tie.`;
const VOICED = { narrative_voice: 'polk_high_legend' };
const previewVoiced = (w, client) => writePreviews({ league: { ...LEAGUE, ...VOICED }, now: NOW, db: w.fake, client });

test('a neutral league sends the same preview and postgame system prompts as before the Voice', async (t) => {
  stubEngine(t);
  const p = world();
  const pc = stubClient(p, 'A rewrite.');
  await preview(p, pc);
  assert.equal(pc.requests[0].system, PREVIEW_BASE);
  await writePreviews({ league: { ...LEAGUE, narrative_voice: null }, now: NOW, db: world().fake, client: pc });
  assert.equal(pc.requests[1].system, PREVIEW_BASE);

  stubHeld(t);
  const g = postgameWorld();
  const gc = stubClient(g, 'A rewrite.');
  await postgame(g, gc);
  assert.equal(gc.requests[0].system, POSTGAME_BASE);
});

test('a Voice league puts the Voice block first and the surface rules after it', async (t) => {
  stubEngine(t);
  const p = world();
  const pc = stubClient(p, 'A rewrite.');
  await previewVoiced(p, pc);
  assert.equal(pc.requests[0].system, `${VOICE_BLOCK}\n\n${PREVIEW_BASE}`);

  stubHeld(t);
  const g = postgameWorld({ leagueRow: VOICED });
  const gc = stubClient(g, 'A rewrite.');
  await postgame(g, gc);
  assert.equal(gc.requests[0].system, `${VOICE_BLOCK}\n\n${POSTGAME_BASE}`);
});

test('a Voice rewrite naming any deny-list term is discarded and the template stays', async (t) => {
  stubEngine(t);
  stubHeld(t);
  for (const term of DENY) {
    const p = world();
    await previewVoiced(p, stubClient(p, `Cory's Crunchers hold the edge, says ${term}.`));
    assert.equal(p.stored.matchups[901].preview.source, 'template', `preview discards ${term}`);

    const g = postgameWorld({ leagueRow: VOICED });
    await postgame(g, stubClient(g, `Cory's Crunchers took it 114.5 to 98.2, says ${term}.`));
    assert.equal(g.stored.matchups[901].postgame.source, 'template', `postgame discards ${term}`);
  }
});

test('a discarded Voice rewrite is logged with the league, feature and term', async (t) => {
  stubEngine(t);
  stubHeld(t);
  const warn = t.mock.method(logger, 'warn', () => {});
  const p = world();
  await previewVoiced(p, stubClient(p, "Cory's Crunchers hold the edge, says Bundy."));
  const g = postgameWorld({ leagueRow: VOICED });
  await postgame(g, stubClient(g, "Cory's Crunchers took it 114.5 to 98.2, says Bundy."));
  const logged = warn.mock.calls.map((c) => c.arguments).filter((a) => a[1] === 'voice rewrite discarded');
  assert.deepEqual(logged.map(([f]) => [f.feature, f.term, f.leagueId === LEAGUE.id]), [
    ['matchup_preview', 'Bundy', true], ['matchup_postgame', 'Bundy', true]]);
});

test('a Voice rewrite is kept when it names no deny-list term', async (t) => {
  stubEngine(t);
  stubHeld(t);
  const p = world();
  await previewVoiced(p, stubClient(p, "Cory's Crunchers hold the edge. I have seen better lineups behind a shoe counter."));
  assert.equal(p.stored.matchups[901].preview.source, 'claude');

  const g = postgameWorld({ leagueRow: VOICED });
  await postgame(g, stubClient(g, "Cory's Crunchers took it 114.5 to 98.2. A win is a win."));
  assert.equal(g.stored.matchups[901].postgame.source, 'claude');
});

test('a deny-list term the facts carry (a real player, a Team name) never discards a Voice rewrite', async (t) => {
  stubEngine(t);
  const term = DENY[0];
  const viaPlayer = world({ players: [player(1, `${term} Allen`, 'BUF'), player(2, 'Bijan Robinson', 'ATL')] });
  await previewVoiced(viaPlayer, stubClient(viaPlayer, `Cory's Crunchers lean on ${term} Allen this week.`));
  assert.equal(viaPlayer.stored.matchups[901].preview.source, 'claude');

  const original = NAMES[10];
  NAMES[10] = `${term} Crushers`;
  try {
    const viaTeam = world();
    await previewVoiced(viaTeam, stubClient(viaTeam, `${term} Crushers hold the edge.`));
    assert.equal(viaTeam.stored.matchups[901].preview.source, 'claude');
  } finally {
    NAMES[10] = original;
  }
});

test('a neutral league has no deny check', async (t) => {
  stubEngine(t);
  const p = world();
  await preview(p, stubClient(p, `Cory's Crunchers hold the edge, says ${DENY[0]}.`));
  assert.equal(p.stored.matchups[901].preview.source, 'claude');
});

// ---- playoffs ------------------------------------------------------------------

const PLAYOFF_LEAGUE = { regular_season_weeks: 14, playoff_teams: 4 };
const playoffGame = (round, extra = {}) => ({
  ...open(901, 10, 20), week: 14 + round, is_playoff: true, playoff_round: round, is_consolation: false, ...extra,
});

test('a playoff preview template names the round and its stakes; a consolation game has no stakes line', () => {
  assert.match(templatePreview(facts({ stage: 'championship' })), /meet in the championship\. The winner is the league champion\./);
  assert.match(templatePreview(facts({ stage: 'semifinal' })), /meet in the semifinal\. The loser's season is over\./);
  const consolation = templatePreview(facts({ stage: 'consolation final' }));
  assert.match(consolation, /meet in the consolation final\./);
  assert.doesNotMatch(consolation, /champion\b|season is over/);
});

test('a playoff postgame template names the round, the champion or who is out; a level final is the home Team\'s', () => {
  const noRecords = { home: { ...finalFacts().home, record: null }, away: { ...finalFacts().away, record: null } };
  assert.match(templatePostgame(finalFacts({ ...noRecords, stage: 'championship' })),
    /beat \[\[team:20\]\] 114\.5 to 98\.2 in the championship\. \[\[team:10\]\] is the league champion\./);
  assert.match(templatePostgame(finalFacts({ ...noRecords, stage: 'semifinal', winner: '[[team:20]]' })),
    /\[\[team:20\]\] advances and \[\[team:10\]\] is eliminated\./);
  const level = { home: { ...noRecords.home, score: 100 }, away: { ...noRecords.away, score: 100 } };
  assert.match(templatePostgame(finalFacts({ ...level, stage: 'championship' })),
    /advanced past \[\[team:20\]\] as the home Team, 100 to 100 in the championship\. \[\[team:10\]\] is the league champion\./);
  assert.doesNotMatch(templatePostgame(finalFacts({ ...noRecords, stage: 'consolation final' })), /champion\b|eliminated/);
  const consolationTie = templatePostgame(finalFacts({ ...level, stage: 'consolation semifinal', winner: 'tie' }));
  assert.match(consolationTie, /tied 100 to 100 in the consolation semifinal\./);
  assert.doesNotMatch(consolationTie, /champion\b|eliminated|advance/);
});

test('a championship preview and postgame carry the stage to Claude with the playoff rule; the stored template says so', async (t) => {
  stubEngine(t);
  const p = world({ matchups: [playoffGame(2)] });
  const pc = stubClient(p, '');
  await writePreviews({ league: { ...LEAGUE, current_week: 16, ...PLAYOFF_LEAGUE }, now: NOW, db: p.fake, client: pc });
  assert.match(p.stored.matchups[901].preview.narrative, /meet in the championship/);
  assert.match(JSON.stringify(pc.requests[0].messages), /\\"stage\\": \\"championship\\"/);
  assert.match(pc.requests[0].system, /this is a playoff game/);

  const g = world({ matchups: [playoffGame(2, { final: true, home_score: 120, away_score: 100 })], leagueRow: PLAYOFF_LEAGUE });
  const gc = stubClient(g, '');
  await writePostgames({ leagueId: 71, season: 2026, week: 16, now: NOW, db: g.fake, client: gc });
  assert.match(g.stored.matchups[901].postgame.narrative, /in the championship\. Cory's Crunchers is the league champion\./);
  assert.match(JSON.stringify(gc.requests[0].messages), /\\"stage\\": \\"championship\\"/);
  assert.match(gc.requests[0].system, /this is a playoff game/);
});
