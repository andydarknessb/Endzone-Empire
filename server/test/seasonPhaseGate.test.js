/**
 * #194: season operations refuse to create or finalize season state for a
 * fantasy league whose draft has not finished.
 *
 * These tests assert the ABSENCES as well as the status. A gate placed after
 * the work produces the same 409 with the damage already done, so every
 * refusal case counts the statements the fake pool logged and proves the
 * inserts/updates never happened.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, select, insert, update } = require('./helpers/fakePool');
const {
  generateRegularSeason,
  SeasonError,
} = require('../services/season.service');
const { settleWeek } = require('../services/settle.service');
const matchupScoring = require('../services/matchupScoring.service');
const { SEASON_BEFORE_DRAFT_MESSAGE } = require('../services/leaguePhase');

const league = (over = {}) => ({
  id: 1,
  pickem_only: false,
  draft_status: 'complete',
  season_status: 'regular',
  current_season: 2026,
  current_week: 1,
  regular_season_weeks: 2,
  ...over,
});

const TEAMS = [{ id: 11 }, { id: 12 }];

function seasonPool(leagueRow, extra = []) {
  return createFakePool([
    ...extra,
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: leagueRow ? [leagueRow] : [] })],
    [select('leagues'), () => ({ rows: leagueRow ? [leagueRow] : [] })],
    [select('teams'), () => ({ rows: TEAMS })],
    [select('matchups'), () => ({ rows: [] })],
    [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
    [update('matchups'), () => ({ rows: [], rowCount: 1 })],
    [update('leagues'), () => ({ rows: [], rowCount: 1 })],
  ]);
}

/* ------------------------------------------------------------------ *
 * generateRegularSeason                                               *
 * ------------------------------------------------------------------ */

for (const draft_status of ['pending', 'active']) {
  test(`generateRegularSeason: refuses a fantasy league whose draft is ${draft_status}, inserting no matchups`, async (t) => {
    const fake = seasonPool(league({ draft_status })).install(t);

    await assert.rejects(
      () => generateRegularSeason({ leagueId: 1 }),
      (error) => {
        assert.ok(error instanceof SeasonError);
        assert.equal(error.statusCode, 409);
        assert.equal(error.message, SEASON_BEFORE_DRAFT_MESSAGE);
        return true;
      }
    );

    assert.equal(fake.matching(insert('matchups')).length, 0, 'no matchup was inserted');
    assert.equal(fake.matching(/^ROLLBACK$/).length, 1, 'its own transaction rolled back');
    assert.equal(fake.matching(/^COMMIT$/).length, 0);
    fake.assertClean();
  });
}

test('generateRegularSeason: a complete draft schedules the season exactly as before', async (t) => {
  const fake = seasonPool(league()).install(t);

  const result = await generateRegularSeason({ leagueId: 1 });

  assert.deepEqual(result, { created: 2, weeks: 2 }); // 2 teams, 2 weeks, 1 game each
  assert.equal(fake.matching(insert('matchups')).length, 2);
  assert.equal(fake.matching(/^COMMIT$/).length, 1);
  fake.assertClean();
});

test("generateRegularSeason: a pick'em-only row is never refused by the phase gate", async (t) => {
  // Its draft_status carries no meaning, so the gate must not read it as
  // pre-draft. The routers refuse pick'em-only upstream in
  // requireFantasyLeague; that is where the league type is enforced, not here.
  const fake = seasonPool(league({ pickem_only: true, draft_status: 'pending' })).install(t);

  const result = await generateRegularSeason({ leagueId: 1 });

  assert.equal(result.created, 2);
  assert.equal(fake.matching(insert('matchups')).length, 2);
  fake.assertClean();
});

test('generateRegularSeason: the gate reads the league row through the CALLER\'S client', async (t) => {
  // The load-bearing case for draft completion. Both completion paths set
  // draft_status = 'complete' on their own transaction and then call this
  // with that same client; a gate reading through `pool` instead would see
  // the pre-transaction row and refuse every finished draft.
  const committed = league({ draft_status: 'active' }); // what `pool` would see
  const inTransaction = league({ draft_status: 'complete' }); // what the caller wrote

  const fake = createFakePool([
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [committed] }), 'pool'],
    [select('leagues'), () => ({ rows: [committed] }), 'pool'],
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [inTransaction] }), 'client'],
    [select('leagues'), () => ({ rows: [inTransaction] }), 'client'],
    [select('teams'), () => ({ rows: TEAMS })],
    [select('matchups'), () => ({ rows: [] })],
    [insert('matchups'), () => ({ rows: [], rowCount: 1 })],
  ]).install(t);

  const client = await fake.connect();
  await client.query('BEGIN');
  const result = await generateRegularSeason({ leagueId: 1 }, client);
  await client.query('COMMIT');
  client.release();

  assert.equal(result.created, 2);
  assert.equal(fake.matching(select('leagues')).every((c) => c.via === 'client'), true);
  fake.assertClean();
});

test('generateRegularSeason: a missing league is still a 404, not a phase refusal', async (t) => {
  const fake = seasonPool(null).install(t);

  await assert.rejects(
    () => generateRegularSeason({ leagueId: 1 }),
    (error) => error.statusCode === 404 && /not found/.test(error.message)
  );
  assert.equal(fake.matching(insert('matchups')).length, 0);
  fake.assertClean();
});

// The representative #1053/#1055 pair for this child (#1073 Ruling 4).
// generateRegularSeason's owned path routes through withTransaction; these two
// tests pin the wrapper's close discipline at that site. The nested
// (caller-client) path has no transaction of its own to close, so the owned
// path is where the pair belongs.

test('generateRegularSeason: a rejecting ROLLBACK destroys the connection and the original error survives (#1073 Ruling 4)', async (t) => {
  const fake = createFakePool([
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league({ draft_status: 'pending' })] })],
    [select('leagues'), () => ({ rows: [league({ draft_status: 'pending' })] })],
    [/^ROLLBACK$/, () => { throw new Error('rollback rejected'); }, 'client'],
  ]).install(t);

  // Work throws the 409 phase refusal after the league read and before any
  // write; the ROLLBACK then rejects. withTransaction must rethrow the
  // ORIGINAL SeasonError with the rollback failure attached, not the rollback
  // rejection. Red-tell: reverting the owned path to a bare client.release()
  // (bypassing the wrapper) makes fake.assertClean() throw "transaction left
  // open", since a bare release returns a client whose ROLLBACK never cleared
  // tx.open.
  const promise = generateRegularSeason({ leagueId: 1 });
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof SeasonError);
    assert.equal(error.statusCode, 409);
    assert.equal(error.message, SEASON_BEFORE_DRAFT_MESSAGE);
    assert.equal(error.rollbackError.message, 'rollback rejected',
      'the rollback failure is attached to the original error, not swallowed');
    return true;
  });
  fake.assertClean();
  assert.ok(fake.releaseArgs()[0] instanceof Error, 'a rejecting ROLLBACK destroys the connection');
});

test('generateRegularSeason: a clean ROLLBACK returns the healthy connection to the pool (control)', async (t) => {
  const fake = createFakePool([
    [/^UPDATE "leagues" SET "board_version" = "board_version" \+ 1 WHERE "id" = \$1 RETURNING \*$/, () => ({ rows: [league({ draft_status: 'pending' })] })],
    [select('leagues'), () => ({ rows: [league({ draft_status: 'pending' })] })],
  ]).install(t);

  // Same 409 refusal, but the ROLLBACK succeeds cleanly (fakePool's default TX
  // auto-answer), so the connection is healthy and must be returned to the
  // pool, not destroyed. Red-tell: making the wrapper's release unconditional
  // (destroy on every error path) makes this fail.
  await assert.rejects(
    generateRegularSeason({ leagueId: 1 }),
    (error) => error instanceof SeasonError && error.statusCode === 409
  );
  assert.equal(fake.releaseArgs()[0], undefined, 'a clean ROLLBACK keeps the healthy connection');
  fake.assertClean();
});

/* ------------------------------------------------------------------ *
 * settleWeek                                                         *
 * ------------------------------------------------------------------ */

for (const draft_status of ['pending', 'active']) {
  test(`settleWeek: refuses a fantasy league whose draft is ${draft_status}, changing nothing`, async (t) => {
    const fake = seasonPool(league({ draft_status })).install(t);

    await assert.rejects(
      () => settleWeek({ leagueId: 1 }),
      (error) => {
        assert.ok(error instanceof SeasonError);
        assert.equal(error.statusCode, 409);
        assert.equal(error.message, SEASON_BEFORE_DRAFT_MESSAGE);
        return true;
      }
    );

    // Nothing marked final, and current_week / season_status untouched.
    assert.equal(fake.matching(update('matchups')).length, 0, 'no matchup marked final');
    assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0, 'current_week / season_status unchanged');
    assert.equal(fake.matching(/^COMMIT$/).length, 0);
    assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
    fake.assertClean();
  });
}

test('settleWeek: a complete season is still refused with its own message', async (t) => {
  // Phase COMPLETE passes the new gate; what a finished season refuses is
  // season operations' own rule and must be unchanged.
  //
  // #274: the matchups row is load-bearing, not scenery. The shared fixture
  // answers select('matchups') with no rows, and with none the guard-below
  // variant would trip the EARLIER "no matchups exist for week N" refusal and
  // fail on the message regex instead of on the write count. That would be an
  // accident of the fixture standing in for an assertion. With a row present
  // the only thing standing between this call and the two UPDATEs is the
  // season_status guard, so the counts below are what catch it moving.
  const fake = seasonPool(league({ season_status: 'complete' }), [
    [select('matchups'), () => ({ rows: [{ id: 1, week: 1, final: false }] })],
  ]).install(t);

  await assert.rejects(
    () => settleWeek({ leagueId: 1 }),
    (error) => error.statusCode === 409 && /season is complete/.test(error.message)
  );
  assert.equal(fake.matching(update('matchups')).length, 0, 'no matchup marked final');
  assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0, 'current_week / season_status unchanged');
  fake.assertClean();
});

test('settleWeek: a replay for a week already advanced is refused 409, writing nothing', async (t) => {
  // Double click / retry: advanceWeek read week 1, but the first call already
  // moved the league to week 2. The matchups row exists, so only the week
  // check stands between this call and the UPDATE.
  const fake = seasonPool(league({ current_week: 2 }), [
    [select('matchups'), () => ({ rows: [{ id: 1, week: 2, final: false }] })],
  ]).install(t);

  await assert.rejects(
    () => settleWeek({ leagueId: 1, expectedWeek: 1 }),
    (error) => error instanceof SeasonError && error.statusCode === 409 && /week 1 was already advanced/.test(error.message)
  );
  assert.equal(fake.matching(update('matchups')).length, 0, 'no matchup marked final');
  assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0, 'current_week unchanged');
  fake.assertClean();
});

const KICKOFF_READ = /^SELECT MIN\("kickoff_at"\) > now\(\) AS "ahead", MAX\("kickoff_at"\) > now\(\) AS "open" FROM "nfl_games"/;
const NOT_KICKED_OFF = 'Week 1 has not kicked off yet. Advance it after its games are played.';
const STILL_TO_KICK_OFF = 'Week 1 still has games to kick off. Advance it after its games are played.';
const weekMatchup = [select('matchups'), () => ({ rows: [{ id: 1, week: 1, final: false }] })];

test('settleWeek: a week that has not kicked off is refused 409, writing nothing (#3622)', async (t) => {
  const fake = seasonPool(league(), [[KICKOFF_READ, () => ({ rows: [{ ahead: true }] })], weekMatchup]).install(t);

  await assert.rejects(
    () => settleWeek({ leagueId: 1, expectedWeek: 1 }),
    (error) => {
      assert.ok(error instanceof SeasonError);
      assert.equal(error.statusCode, 409);
      assert.equal(error.message, NOT_KICKED_OFF);
      return true;
    }
  );
  assert.equal(fake.matching(update('matchups')).length, 0, 'no matchup marked final');
  assert.equal(fake.matching(update('leagues')).filter((c) => !c.text.includes('"board_version"')).length, 0, 'current_week / season_status unchanged');
  assert.equal(fake.matching(/^COMMIT$/).length, 0);
  assert.equal(fake.matching(/^ROLLBACK$/).length, 1);
  assert.equal(fake.matching(KICKOFF_READ).length, 1);
  assert.deepEqual(fake.matching(KICKOFF_READ)[0].params, [2026, 1]);
  fake.assertClean();
});

test('settleWeek: a forced advance of a week that has not kicked off is refused the same way, and logs nothing (#3622)', async (t) => {
  const fake = seasonPool(league(), [[KICKOFF_READ, () => ({ rows: [{ ahead: true, open: true }] })], weekMatchup]).install(t);

  await assert.rejects(
    () => settleWeek({ leagueId: 1, expectedWeek: 1, forced: { notFinal: 1 } }),
    (error) => error instanceof SeasonError && error.statusCode === 409 && error.message === NOT_KICKED_OFF
  );
  assert.equal(fake.matching(insert('transactions')).length, 0, 'the forced advance is not logged');
  assert.equal(fake.matching(update('matchups')).length, 0, 'no matchup marked final');
  fake.assertClean();
});

test('settleWeek: a forced advance with a game of the week still to kick off is refused 409, and settles nothing (#3624)', async (t) => {
  t.mock.method(matchupScoring, 'scoreMatchupsInTransaction', async () => null);
  const fake = seasonPool(league(), [
    [KICKOFF_READ, () => ({ rows: [{ ahead: false, open: true }] })],
    [update('matchups'), () => { throw new Error('reached the finalize'); }],
    weekMatchup,
  ]).install(t);

  await assert.rejects(
    () => settleWeek({ leagueId: 1, expectedWeek: 1, forced: { notFinal: 1 } }),
    (error) => error instanceof SeasonError && error.statusCode === 409 && error.message === STILL_TO_KICK_OFF
  );
  assert.equal(fake.matching(update('matchups')).length, 0, 'no matchup marked final');
  assert.equal(fake.matching(insert('transactions')).length, 0, 'the forced advance is not logged');
  fake.assertClean();
});

test('settleWeek: a forced advance after the week\'s last kickoff gets past the kickoff gate (#3624)', async (t) => {
  t.mock.method(matchupScoring, 'scoreMatchupsInTransaction', async () => null);
  const fake = seasonPool(league(), [
    [KICKOFF_READ, () => ({ rows: [{ ahead: false, open: false }] })],
    [update('matchups'), () => { throw new Error('reached the finalize'); }],
    weekMatchup,
  ]).install(t);

  await assert.rejects(() => settleWeek({ leagueId: 1, expectedWeek: 1, forced: { notFinal: 1 } }), /reached the finalize/);
  assert.equal(fake.matching(update('matchups')).length, 1);
  assert.equal(fake.matching(KICKOFF_READ).length, 1, 'the kickoff read was sent once');
  fake.assertClean();
});

// Runs settleWeek past the kickoff gate and stops at the finalize with a sentinel:
// the rest of settleWeek needs far more of the database than this suite fakes.
async function reachesFinalize(t, kickoffHandlers) {
  t.mock.method(matchupScoring, 'scoreMatchupsInTransaction', async () => null);
  const fake = seasonPool(league(), [
    ...kickoffHandlers,
    [update('matchups'), () => { throw new Error('reached the finalize'); }],
    weekMatchup,
  ]).install(t);

  await assert.rejects(() => settleWeek({ leagueId: 1, expectedWeek: 1 }), /reached the finalize/);
  assert.equal(fake.matching(update('matchups')).length, 1);
  assert.equal(fake.matching(KICKOFF_READ).length, 1, 'the kickoff read was sent once');
  fake.assertClean();
}

test('settleWeek: a week whose first kickoff has passed gets past the kickoff gate (#3622)', (t) =>
  reachesFinalize(t, [[KICKOFF_READ, () => ({ rows: [{ ahead: false }] })]]));

test('settleWeek: a week with no schedule rows is not refused (#3622)', (t) =>
  reachesFinalize(t, []));

test('settleWeek: a null first kickoff is not refused (#3622)', (t) =>
  reachesFinalize(t, [[KICKOFF_READ, () => ({ rows: [{ ahead: null }] })]]));

// The force alone waits for the last kickoff (#3624): an unforced advance is judged by its Matchups, so it still finalizes.
test('settleWeek: an unforced advance with a game still to kick off is not refused by the last kickoff (#3624)', (t) =>
  reachesFinalize(t, [[KICKOFF_READ, () => ({ rows: [{ ahead: false, open: true }] })]]));

// Ruling 1 of #3622: the earlier refusals answer first, and the kickoff read is never sent for them.
for (const [label, row, message] of [
  ['a League whose draft has not finished', league({ draft_status: 'pending' }), SEASON_BEFORE_DRAFT_MESSAGE],
  ['a complete season', league({ season_status: 'complete' }), 'season is complete'],
  ['a replay', league({ current_week: 2 }), 'week 1 was already advanced'],
]) {
  test(`settleWeek: ${label} keeps its own refusal ahead of the kickoff gate (#3622)`, async (t) => {
    const fake = seasonPool(row, [[KICKOFF_READ, () => ({ rows: [{ ahead: true }] })], weekMatchup]).install(t);

    await assert.rejects(
      () => settleWeek({ leagueId: 1, expectedWeek: 1 }),
      (error) => error instanceof SeasonError && error.statusCode === 409 && error.message === message
    );
    assert.equal(fake.matching(KICKOFF_READ).length, 0, 'the kickoff read was never sent');
    fake.assertClean();
  });
}
