const defaultPool = require('../modules/pool');
const { logger } = require('../modules/logger');
const { withTransaction } = require('../modules/withTransaction');
const claude = require('./claude');
const { voiceBlockFor, withVoice, deniedTerm } = require('./narrativeVoice');
const lineup = require('./lineup.service');
const expectedFinal = require('./expectedFinal.service');
const { computeStandings, playoffStage } = require('./season.service');
const { countedRoster } = require('./countedRoster.service');
const { rulesForLeague, calculateFantasyPoints, round2 } = require('./scoringRules');
const { homeAdvancesOnTie } = require('./seasonChampion');

/**
 * Matchup narrative (ADR 0063, CONTEXT.md): per Matchup a preview (once the
 * week's projections exist, before the first Kickoff, written once) and a
 * postgame (once final, overwritten on a correction). One league_analytics row
 * per league-week, type 'matchup_narratives':
 *   { matchups: { [matchupId]: { preview?, postgame? } } }, each moment
 *   { narrative, source: 'template' | 'claude', generatedAt }.
 * Teams are named only by `[[team:<id>]]` tokens in facts, templates and
 * prompts; the stored text has the names swapped back in. Every template is
 * stored before any model call, the rewrites then run in parallel, and each
 * write merges one (matchup, moment) key in SQL so siblings cannot clobber
 * each other. A rewrite that states a number the facts do not carry is
 * discarded for the template (ADR 0063 section 3).
 */

const TYPE = 'matchup_narratives';
const SYSTEM =
  'You rewrite short fantasy football matchup notes for a league of friends. Two or three plain ' +
  'sentences. Use ONLY the facts provided. Never invent players, scores or events. Team names ' +
  'appear as [[team:N]] tokens; copy each token exactly where the team is named. Plain text, no ' +
  'headings, no em dashes.';
const PREVIEW_SYSTEM = `${SYSTEM} This is a preview before kickoff: state the projected edge in words only; the text must contain no digits at all.`;
const POSTGAME_SYSTEM = `${SYSTEM} This is a postgame note: you may state the final score and a top scorer's points exactly as given, and no other number. When the facts carry advancedOnTie, the home Team advanced on the level score as the home Team; never call that Matchup a tie.`;
// Appended only for a playoff game, so a regular-season prompt is unchanged.
const PLAYOFF_RULE =
  'The facts carry a stage: this is a playoff game. Name the round and lead with its stakes: in the ' +
  'championship the winner is the league champion; in any other non-consolation round the loser is ' +
  'eliminated; a consolation game is for pride only.';
const forStage = (system, stage) => (stage ? `${system} ${PLAYOFF_RULE}` : system);
const inRound = (stage) => (stage ? `in the ${stage}` : 'this week');

const token = (teamId) => `[[team:${teamId}]]`;
const record = (s) => `${s.wins}-${s.losses}${s.ties ? `-${s.ties}` : ''}`;

/** Pure: the preview template. Tokens name the Teams; no number is stated. */
function templatePreview(f) {
  const lines = [`${f.home.token} and ${f.away.token} meet ${inRound(f.stage)}.`];
  if (f.stage === 'championship') lines.push('The winner is the league champion.');
  else if (f.stage && !f.stage.startsWith('consolation')) lines.push("The loser's season is over.");
  if (f.favoured === 'even') {
    lines.push('The projections have them neck and neck.');
  } else {
    const fav = f.favoured === 'home' ? f.home : f.away;
    lines.push(`${fav.token} holds a ${f.edge} projected edge.`);
  }
  const lead = (s) => s.starters[0];
  if (lead(f.home) && lead(f.away)) {
    lines.push(`${f.home.token} leans on ${lead(f.home).name} and ${f.away.token} on ${lead(f.away).name}.`);
  }
  return lines.join(' ');
}

/** Pure: the postgame template. The final score is already on the surface. */
function templatePostgame(f) {
  const { home, away } = f;
  const lines = [];
  const tail = f.closest ? ', the closest finish of the week' : '';
  if (f.winner === 'tie') {
    lines.push(`${home.token} and ${away.token} tied ${home.score} to ${away.score} ${inRound(f.stage)}${tail}.`);
  } else if (home.score === away.score) {
    // A level playoff Matchup: its winner is the home Team, which advanced (#3274).
    lines.push(`${home.token} advanced past ${away.token} as the home Team, ${home.score} to ${away.score} ${inRound(f.stage)}${tail}.`);
  } else {
    const [w, l] = f.winner === home.token ? [home, away] : [away, home];
    lines.push(`${w.token} beat ${l.token} ${w.score} to ${l.score} ${inRound(f.stage)}${tail}.`);
  }
  // Only a regular-season or consolation Matchup is still a tie (homeAdvancesOnTie), and neither has stakes.
  const [up, out] = f.winner === home.token ? [home, away] : [away, home];
  if (f.winner !== 'tie' && f.stage === 'championship') lines.push(`${up.token} is the league champion.`);
  else if (f.winner !== 'tie' && f.stage && !f.stage.startsWith('consolation')) {
    lines.push(home.score === away.score ? `${out.token} is eliminated.` : `${up.token} advances and ${out.token} is eliminated.`);
  }
  const led = [home, away]
    .filter((s) => s.topScorer && s.topScorer.points > 0)
    .map((s) => `${s.topScorer.name} led ${s.token} with ${s.topScorer.points} points`);
  if (led.length > 0) lines.push(`${led.join(' and ')}.`);
  if (home.record && away.record) lines.push(`${home.token} is now ${home.record} and ${away.token} is ${away.record}.`);
  return lines.join(' ');
}

async function readStore(db, key) {
  const { rows } = await db.query(
    `SELECT "data" FROM "league_analytics"
     WHERE "league_id" = $1 AND "season" = $2 AND "week" = $3 AND "type" = '${TYPE}'`,
    key
  );
  return (rows[0] && rows[0].data && rows[0].data.matchups) || {};
}

/**
 * One (matchup, moment) key merged in SQL: concurrent puts keep each other's keys.
 * `facts` is the fact set a preview was written from (absent on a postgame).
 */
const put = (db, key, matchupId, moment, narrative, source, facts) =>
  db.query(
    `INSERT INTO "league_analytics" ("league_id", "season", "week", "type", "data")
     VALUES ($1, $2, $3, '${TYPE}',
             jsonb_build_object('matchups', jsonb_build_object($4::text, jsonb_build_object($5::text, $6::jsonb))))
     ON CONFLICT ("league_id", "season", "week", "type")
     DO UPDATE SET "data" = jsonb_set(
       COALESCE("league_analytics"."data", '{"matchups":{}}'::jsonb),
       ARRAY['matchups', $4::text],
       COALESCE("league_analytics"."data"->'matchups'->$4::text, '{}'::jsonb) || jsonb_build_object($5::text, $6::jsonb),
       true),
       "updated_at" = now()`,
    [...key, String(matchupId), moment, JSON.stringify({ narrative, source, facts, generatedAt: new Date().toISOString() })]
  );

const withoutNames = (text, names) =>
  Object.values(names).sort((a, b) => b.length - a.length).reduce((t, n) => t.split(n).join(''), text);

/**
 * A Voice rewrite (ADR 0069) may not name a deny-list term the facts do not
 * carry; team names are typed by managers and tokenized out of the facts, so
 * they count as facts. A neutral league has no deny check.
 */
const voiceOk = (voice, text, names, facts, where) => {
  const term = voiceBlockFor(voice) ? deniedTerm(text, `${JSON.stringify(facts)} ${Object.values(names).join(' ')}`) : null;
  if (term) logger.warn({ ...where, term }, 'voice rewrite discarded');
  return !term;
};

/** A preview states no number at all. */
const previewOk = (text, names) => !/\d/.test(withoutNames(text, names));

/** A postgame may state only the facts' scores and top scorer points. */
function postgameOk(text, names, facts) {
  const allowed = new Set();
  for (const n of [facts.home.score, facts.away.score, facts.home.topScorer?.points, facts.away.topScorer?.points]) {
    if (n != null) [n, Math.trunc(n), Math.round(n)].forEach((v) => allowed.add(String(v)));
  }
  return (withoutNames(text, names).match(/\d+(?:\.\d+)?/g) || []).every((run) => allowed.has(run));
}

/** A level playoff Matchup advanced on the tie (#3308): its postgame never calls it a tie. */
const tieWordOk = (text, names, facts) => !facts.advancedOnTie || !/\btie[ds]?\b/i.test(withoutNames(text, names));

/** Template first (names back in), stored; the job carries the rewrite for later. */
async function storeTemplate({ db, key }, job) {
  let text = job.template(job.templateFacts);
  for (const [tok, name] of Object.entries(job.names)) text = text.split(tok).join(name);
  await put(db, key, job.matchupId, job.moment, text, 'template', job.factsKey);
  return job;
}

/** Claude's rewrite, stored only when it arrives and passes the number check. */
async function rewrite({ db, client, now, key }, job) {
  const text = await claude.narrative({
    feature: job.feature,
    system: job.system,
    user: `Write the ${job.moment} from these facts:\n${JSON.stringify(job.facts, null, 2)}`,
    placeholders: job.names,
  }, { client, pool: db, now });
  if (text && job.accept(text)) await put(db, key, job.matchupId, job.moment, text, 'claude', job.factsKey);
}

async function rewriteAll(ctx, jobs) {
  const results = await Promise.allSettled(jobs.map((job) => rewrite(ctx, job)));
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      logger.error(
        { err: r.reason, leagueId: ctx.key[0], matchupId: jobs[i].matchupId },
        `matchup ${jobs[i].moment} rewrite failed`
      );
    }
  });
}

const teamNames = async (db, leagueId) =>
  new Map((await db.query(`SELECT "id", "name" FROM "teams" WHERE "league_id" = $1`, [leagueId]))
    .rows.map((t) => [Number(t.id), t.name]));

const namesFor = (names, ...teamIds) => Object.fromEntries(teamIds.map((id) => [token(id), names.get(Number(id))]));

/**
 * Write the preview of every Matchup in the league's current week, while the
 * week's first Kickoff is still ahead, once per fact set (ADR 0063): a stored
 * preview is kept until its facts change (a starter ruled Out, the edge
 * flipped), then rewritten. Every template is
 * stored first, then the rewrites run in parallel. Each Matchup is isolated:
 * a failure logs and the others still run.
 */
async function writePreviews({ league, now = new Date(), db = defaultPool, client } = {}) {
  const { id: leagueId, current_season: season, current_week: week } = league;
  const kickoff = (await db.query(
    `SELECT MIN("kickoff_at") AS "first" FROM "nfl_games" WHERE "season" = $1 AND "week" = $2`,
    [season, week]
  )).rows[0];
  if (!kickoff || !kickoff.first || new Date(kickoff.first) <= now) return;

  const key = [leagueId, season, week];
  const store = await readStore(db, key);
  const matchups = (await db.query(
    `SELECT * FROM "matchups" WHERE "league_id" = $1 AND "season" = $2 AND "week" = $3`,
    key
  )).rows.filter((m) => !m.final);
  if (matchups.length === 0) return;
  const names = await teamNames(db, leagueId);

  const ctx = { db, client, now, key };
  const jobs = [];
  let skipped = 0;
  for (const m of matchups) {
    try {
      const teamIds = [Number(m.home_team_id), Number(m.away_team_id)];
      // materializeLineup must run inside a transaction: a first-ever week's
      // starter seed half-written by a failed night would stick.
      for (const teamId of teamIds) {
        await withTransaction(db, (tx) => lineup.materializeLineup(tx, { leagueId, teamId, season, week, league }),
          { label: 'matchup preview lineup' });
      }
      const finals = await expectedFinal.expectedFinalsForWeek({ league, season, week, teamIds, db, now });
      const [h, a] = teamIds.map((id) => finals.get(id));
      if (!h || !a || h.expectedFinal == null || a.expectedFinal == null) { // no lineup or projection yet
        skipped += 1;
        continue;
      }
      const players = new Map((await db.query(
        `SELECT "id", "name", "nfl_team" FROM "players" WHERE "id" = ANY($1)`,
        [[...h.starters, ...a.starters].map((s) => s.playerId)]
      )).rows.map((p) => [p.id, p]));
      // Only a starter who is available and projected to score can be the headliner.
      const side = (teamId, f) => ({
        token: token(teamId),
        starters: [...f.starters]
          .filter((s) => s.availability?.available !== false && s.projection > 0)
          .sort((x, y) => y.projection - x.projection)
          .map((s) => ({
            name: players.get(s.playerId)?.name, position: s.position, nflTeam: players.get(s.playerId)?.nfl_team,
          })),
      });
      const diff = h.expectedFinal - a.expectedFinal;
      const gap = Math.abs(diff) / Math.max(h.expectedFinal, a.expectedFinal);
      const even = diff === 0 || gap < 0.05;
      const stage = playoffStage(m, league.playoff_teams, names.size);
      const facts = {
        home: side(teamIds[0], h),
        away: side(teamIds[1], a),
        favoured: even ? 'even' : diff > 0 ? 'home' : 'away',
        edge: even ? 'even' : gap > 0.15 ? 'clear' : 'slim',
        ...(stage && { stage }), // absent in the regular season, so a stored preview's facts key is unchanged
      };
      const factsKey = JSON.stringify(facts);
      if (store[m.id]?.preview?.facts === factsKey) continue;
      const namesOf = namesFor(names, ...teamIds);
      jobs.push(await storeTemplate(ctx, {
        matchupId: m.id,
        moment: 'preview',
        feature: 'matchup_preview',
        system: withVoice(forStage(PREVIEW_SYSTEM, stage), league.narrative_voice),
        facts,
        factsKey,
        templateFacts: facts,
        template: templatePreview,
        names: namesOf,
        accept: (text) => previewOk(text, namesOf) && voiceOk(league.narrative_voice, text, namesOf, facts, { leagueId, feature: 'matchup_preview' }),
      }));
    } catch (err) {
      logger.error({ err, leagueId, matchupId: m.id }, 'matchup preview failed');
    }
  }
  if (skipped > 0) logger.info({ leagueId, season, week, skipped }, 'matchup previews skipped: no lineup or projection yet');
  await rewriteAll(ctx, jobs);
}

/**
 * Write (or overwrite) the postgame of every final Matchup of a league week:
 * templates first, then the rewrites in parallel. Each Matchup is isolated.
 */
async function writePostgames({ leagueId, season, week, now = new Date(), db = defaultPool, client }) {
  const key = [leagueId, season, week];
  const seasonRows = (await db.query(
    `SELECT * FROM "matchups" WHERE "league_id" = $1 AND "season" = $2 AND "week" <= $3`,
    key
  )).rows;
  const finals = seasonRows.filter((m) => m.final && Number(m.week) === Number(week));
  if (finals.length === 0) return;

  const league = (await db.query(`SELECT * FROM "leagues" WHERE "id" = $1`, [leagueId])).rows[0];
  const rules = rulesForLeague(league);
  const price = (stats) => (stats ? calculateFantasyPoints(stats, rules) : 0);
  const names = await teamNames(db, leagueId);
  const standings = new Map(
    computeStandings([...names].map(([id, name]) => ({ id, name })), seasonRows).map((s) => [Number(s.teamId), s])
  );
  // The score of record's own population: held as played, then the counted
  // roster (IR dropped; best ball's optimal lineup), so the top scorer is one
  // of the players whose points are in the score shown beside the text.
  const topScorer = async (teamId) => {
    const { rows } = await db.query(
      `SELECT "lineup_entries"."player_id", "lineup_entries"."slot", "players"."name", "players"."position",
              "players"."nfl_team", "player_stats"."stats"
       FROM "lineup_entries"
       JOIN "players" ON "players"."id" = "lineup_entries"."player_id"
       LEFT JOIN "player_stats" ON "player_stats"."player_id" = "lineup_entries"."player_id"
         AND "player_stats"."season" = $2 AND "player_stats"."week" = $3
       WHERE "lineup_entries"."team_id" = $1 AND "lineup_entries"."season" = $2 AND "lineup_entries"."week" = $3`,
      [teamId, season, week]
    );
    const held = await lineup.rowsHeldAsPlayed(db, { league, teamId, season, week, rows });
    const roster = countedRoster({ rows: held, league, price });
    const optimal = new Set(roster.optimalStarters.map((s) => s.playerId));
    const top = roster.counted
      .filter((c) => (league.best_ball ? optimal.has(c.playerId) : c.slot !== 'BENCH'))
      .reduce((best, c) => (!best || c.points > best.points ? c : best), null);
    return top ? { name: top.name, position: top.position, points: round2(top.points) } : null;
  };
  const margin = (m) => Math.abs(Number(m.home_score) - Number(m.away_score));
  const smallest = Math.min(...finals.map(margin));

  const ctx = { db, client, now, key };
  const jobs = [];
  for (const m of finals) {
    try {
      const side = async (teamId, score) => {
        const s = !m.is_playoff && standings.get(Number(teamId));
        return {
          token: token(teamId),
          score: round2(score),
          topScorer: await topScorer(Number(teamId)),
          record: s ? record(s) : null,
        };
      };
      const home = await side(m.home_team_id, m.home_score);
      const away = await side(m.away_team_id, m.away_score);
      const stage = playoffStage(m, league?.playoff_teams, names.size);
      const full = {
        home,
        away,
        winner: home.score === away.score && !homeAdvancesOnTie(m) ? 'tie' : home.score >= away.score ? home.token : away.token,
        closest: finals.length > 1 && margin(m) === smallest,
        ...(stage && { stage }),
      };
      // The prompt carries scores and top scorers, not the W-L records.
      const { record: homeRecord, ...promptHome } = home;
      const { record: awayRecord, ...promptAway } = away;
      // #3308: the prompt copy says a level playoff Matchup advanced on the tie; the template's own facts do not change.
      const advancedOnTie = home.score === away.score && homeAdvancesOnTie(m);
      const facts = { ...full, home: promptHome, away: promptAway, ...(advancedOnTie ? { advancedOnTie: true } : {}) };
      const namesOf = namesFor(names, m.home_team_id, m.away_team_id);
      jobs.push(await storeTemplate(ctx, {
        matchupId: m.id,
        moment: 'postgame',
        feature: 'matchup_postgame',
        system: withVoice(forStage(POSTGAME_SYSTEM, stage), league?.narrative_voice),
        facts,
        templateFacts: full,
        template: templatePostgame,
        names: namesOf,
        accept: (text) => postgameOk(text, namesOf, facts) && tieWordOk(text, namesOf, facts) && voiceOk(league?.narrative_voice, text, namesOf, facts, { leagueId, feature: 'matchup_postgame' }),
      }));
    } catch (err) {
      logger.error({ err, leagueId, matchupId: m.id }, 'matchup postgame failed');
    }
  }
  await rewriteAll(ctx, jobs);
}

module.exports = { writePreviews, writePostgames, templatePreview, templatePostgame };
