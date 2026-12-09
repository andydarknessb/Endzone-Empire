const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, select } = require('./helpers/fakePool');
const {
  commissionerPredicate,
  isLeagueCommissioner,
  isLeagueOwner,
  listCoCommissioners,
  serializeCoCommissioners,
  coCommissionerTeamIds,
  listCommissionerUserIds,
  notifyCommissioners,
} = require('../services/leagueRole.service');

/** The fixture's rows as the real LEFT join returns them, with Team identity. */
const withTeams = (rows) =>
  rows.map((row) => ({ ...row, teamId: 100 + row.user_id, teamName: `Team ${row.user_id}` }));

/**
 * Stands in for Postgres over a tiny fixture: league 1 owned by user 7 with
 * user 42 as a co-commissioner. Only understands the shapes this module
 * emits (the commissioner EXISTS predicate sits before the plain owner
 * lookup because both are SELECTs from leagues to the shape matcher); the
 * membership reads are covered in leagueMembership.test.js.
 */
function fakeDb({ ownerId = 7, coCommissioners = [42] } = {}) {
  const one = { rows: [{ '?column?': 1 }] };
  const none = { rows: [] };
  const isCommissioner = (userId) => userId === ownerId || coCommissioners.includes(userId);
  return createFakePool([
    [/FROM "league_commissioners" JOIN "users"/, () => ({
      rows: coCommissioners.map((id) => ({ user_id: id, username: `u${id}` })),
    })],
    [/EXISTS/, (_text, [leagueId, userId]) => (leagueId === 1 && isCommissioner(userId) ? one : none)],
    [select('leagues'), (_text, [leagueId, userId]) => (leagueId === 1 && userId === ownerId ? one : none)],
  ]);
}

test('commissionerPredicate parameterizes the user id at the requested index', () => {
  const sql = commissionerPredicate(3);
  assert.match(sql, /"leagues"\."owner_id" = \$3/);
  assert.match(sql, /"league_commissioners"\."user_id" = \$3/);
  // It must correlate to the outer leagues row, not re-select one.
  assert.match(sql, /"league_commissioners"\."league_id" = "leagues"\."id"/);
});

test('isLeagueCommissioner accepts the owner and co-commissioners, rejects everyone else', async () => {
  const db = fakeDb();
  assert.equal(await isLeagueCommissioner(db, 1, 7), true, 'owner');
  assert.equal(await isLeagueCommissioner(db, 1, 42), true, 'co-commissioner');
  assert.equal(await isLeagueCommissioner(db, 1, 55), false, 'plain member');
  assert.equal(await isLeagueCommissioner(db, 2, 7), false, 'different league');
});

test('isLeagueCommissioner short-circuits on missing ids without querying', async () => {
  const db = fakeDb();
  assert.equal(await isLeagueCommissioner(db, 1, undefined), false);
  assert.equal(await isLeagueCommissioner(db, null, 7), false);
  assert.equal(db.calls.length, 0);
});

test('isLeagueOwner stays strict — a co-commissioner is not the owner', async () => {
  const db = fakeDb();
  assert.equal(await isLeagueOwner(db, 1, 7), true);
  assert.equal(await isLeagueOwner(db, 1, 42), false);
});

test('listCoCommissioners returns user ids with usernames', async () => {
  const db = fakeDb({ coCommissioners: [42, 43] });
  assert.deepEqual(await listCoCommissioners(db, 1), [
    { user_id: 42, username: 'u42' },
    { user_id: 43, username: 'u43' },
  ]);
});

// #324 narrowed what a MEMBER may read of this roster. The three tests below
// pin the boundary that narrowing had to respect: it happens in the
// serialization and never in the projection.
test('listCoCommissioners keeps user_id in the projection — notification fan-out reads it', async () => {
  const db = fakeDb({ coCommissioners: [42] });
  await listCoCommissioners(db, 1);
  const [query] = db.matching(/FROM "league_commissioners" JOIN "users"/);
  // Narrowing this SELECT to what a member may see would break commissioner
  // notifications and turn nothing red: listCommissionerUserIds would simply
  // stop finding anyone to tell.
  assert.match(query.text, /SELECT "league_commissioners"\."user_id"/);
});

// The guard above is the one that catches a NARROWED SELECT, because it reads
// the emitted SQL. This one cannot and does not claim to: the fake dispatches
// on the FROM clause and synthesizes user_id whatever was projected. What it
// catches is the OTHER way the fan-out can be starved - routing it through the
// serializer instead of the raw rows. serializeCoCommissioners defaults narrow,
// so a listCommissionerUserIds rewritten to consume it would map user_id over
// entries that no longer carry one and quietly notify the owner alone.
test('the fan-out reads the raw rows, not the roster a member is served', async () => {
  const db = fakeDb({ ownerId: 7, coCommissioners: [42, 43] });
  const rows = await listCoCommissioners(db, 1);
  // What a plain member is served carries no account at all...
  assert.deepEqual(serializeCoCommissioners(withTeams(rows), { isCommissioner: false }), [
    { teamId: 142, teamName: 'Team 42' },
    { teamId: 143, teamName: 'Team 43' },
  ]);
  // ...and the same rows, read raw, still name every account to notify.
  assert.deepEqual(
    (await listCommissionerUserIds(fakeDb({ ownerId: 7, coCommissioners: [42, 43] }), 1, 7)).sort(numeric),
    [7, 42, 43]
  );
});

const GRANTED = '2026-08-12T10:00:00.000Z';

test('serializeCoCommissioners: a commissioner gets the ids revoke needs, a member gets Teams', () => {
  const rows = [
    { user_id: 42, username: 'alice', created_at: GRANTED, teamId: 11, teamName: 'Harbor Hawks' },
    // A grant that outlived its team: the LEFT join's reason for being.
    { user_id: 43, username: 'ghost', created_at: GRANTED, teamId: null, teamName: null },
  ];

  assert.deepEqual(serializeCoCommissioners(rows, { isCommissioner: true }), [
    { user_id: 42, grantedAt: GRANTED, teamId: 11, teamName: 'Harbor Hawks' },
    // Kept, or the only person who can revoke it could not see it.
    { user_id: 43, grantedAt: GRANTED, teamId: null, teamName: null },
  ]);
  // A member is told which Team holds power and nothing else; the team-less
  // grant has no Team identity to tell them about, so it is not in the view.
  // Not the grant date either: a member has no revoke to aim, so the field
  // that exists to aim one is not theirs.
  assert.deepEqual(serializeCoCommissioners(rows, { isCommissioner: false }), [
    { teamId: 11, teamName: 'Harbor Hawks' },
  ]);
  // The default is the narrow view: a caller that forgets to say gets the one
  // that leaks nothing.
  assert.deepEqual(serializeCoCommissioners(rows), [{ teamId: 11, teamName: 'Harbor Hawks' }]);
  assert.deepEqual(serializeCoCommissioners(undefined, { isCommissioner: true }), []);
  // A row with no timestamp answers null rather than omitting the key, so a
  // consumer can read it unconditionally - the same rule Team identity follows.
  assert.deepEqual(serializeCoCommissioners([{ user_id: 44, teamId: 12, teamName: 'Ridge' }], {
    isCommissioner: true,
  }), [{ user_id: 44, grantedAt: null, teamId: 12, teamName: 'Ridge' }]);
});

// teams.name has no unique constraint and CONTEXT.md blesses duplicates ("a
// duplicate Team name is still valid identity"), so Team identity alone does
// NOT tell two grants apart, and unlike the team-less case that state is
// permanent. The commissioner's payload has to carry something that does, or
// the ruling's "still sees enough to revoke it" fails on a league that did
// nothing wrong.
test('two grants on identically named Teams are still distinguishable to a commissioner', () => {
  const rows = [
    { user_id: 42, created_at: '2026-08-12T10:00:00.000Z', teamId: 11, teamName: 'The Ringers' },
    { user_id: 43, created_at: '2026-08-19T10:00:00.000Z', teamId: 12, teamName: 'The Ringers' },
  ];
  const [first, second] = serializeCoCommissioners(rows, { isCommissioner: true });

  assert.equal(first.teamName, second.teamName, 'the fixture is the colliding case');
  assert.notEqual(first.grantedAt, second.grantedAt);
  assert.notEqual(first.user_id, second.user_id);
});

test('coCommissionerTeamIds names the granted Teams and skips the team-less grant', () => {
  const ids = coCommissionerTeamIds([
    { user_id: 42, teamId: 11, teamName: 'Harbor Hawks' },
    { user_id: 43, teamId: null, teamName: null },
  ]);
  assert.deepEqual([...ids], [11]);
  assert.deepEqual([...coCommissionerTeamIds([])], []);
  assert.deepEqual([...coCommissionerTeamIds(undefined)], []);
});

// #116: a scheduled-start failure notifies every CURRENT commissioner, not
// just the league creator — these two are that contract's foundation.
const numeric = (a, b) => a - b;

test('listCommissionerUserIds: the owner plus every co-commissioner, deduplicated', async () => {
  assert.deepEqual(
    (await listCommissionerUserIds(fakeDb({ ownerId: 7, coCommissioners: [42, 43] }), 1, 7)).sort(numeric),
    [7, 42, 43]
  );
  // A solo commissioner (no co-commissioners) still gets exactly one id.
  assert.deepEqual(await listCommissionerUserIds(fakeDb({ ownerId: 7, coCommissioners: [] }), 1, 7), [7]);
});

test('notifyCommissioners inserts one notification per current commissioner, addressed and worded identically', async () => {
  const db = createFakePool([
    [/FROM "league_commissioners" JOIN "users"/, () => ({ rows: [{ user_id: 42, username: 'u42' }] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  await notifyCommissioners(db, {
    leagueId: 1, ownerId: 7, type: 'draft_understaffed', message: 'nag', data: { url: '/x' },
  });
  const inserts = db.matching(/^INSERT INTO "notifications"/);
  assert.equal(inserts.length, 2);
  assert.deepEqual(inserts.map((c) => c.params[0]).sort(numeric), [7, 42]);
  for (const call of inserts) {
    assert.equal(call.params[1], 1);
    assert.equal(call.params[2], 'draft_understaffed');
    assert.equal(call.params[3], 'nag');
    assert.equal(call.params[4], JSON.stringify({ url: '/x' }));
  }
});

// #2752: the activity log is read by every member, so a grant or revoke logs
// the Team it moved and never the account behind it.
const COMMISSIONER_LEAGUE_LOCK = [
  /FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version"/,
  () => ({ rows: [{ id: 1, name: 'Harbor League', owner_id: 7 }] }),
];
// The owner read the grant and revoke check makes before the lock (#3262).
const OWNER_READ = [/^SELECT "owner_id" FROM "leagues" WHERE "id" = \$1$/, () => ({ rows: [{ owner_id: 7 }] })];

test('grantCoCommissioner logs the grant with no account id or username', async (t) => {
  const fake = createFakePool([
    COMMISSIONER_LEAGUE_LOCK,
    OWNER_READ,
    [/FROM "teams" JOIN "users"/, () => ({ rows: [{ owner_id: 42, username: 'alice' }] })],
    [/^INSERT INTO "league_commissioners"/, () => ({ rows: [{ user_id: 42 }] })],
    [/FROM "league_commissioners" JOIN "users"/, () => ({ rows: [] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const { grantCoCommissioner } = require('../services/leagueRole.service');
  await grantCoCommissioner({ leagueId: 1, userId: 7, targetTeamId: 11 });

  // The grant itself still names the account; only the log stops carrying it.
  assert.equal(fake.matching(/^INSERT INTO "league_commissioners"/)[0].params[1], 42);
  const [log] = fake.matching(/^INSERT INTO "transactions"/);
  assert.equal(log.params[1], 11, 'the log still names the Team');
  assert.deepEqual(JSON.parse(log.params[3]), { action: 'grant_co_commissioner' });
  fake.assertClean();
});

test('revokeCoCommissioner logs the revoke with no account id', async (t) => {
  const fake = createFakePool([
    COMMISSIONER_LEAGUE_LOCK,
    OWNER_READ,
    [/^DELETE FROM "league_commissioners"/, () => ({ rows: [{ user_id: 42 }] })],
    [/^SELECT \* FROM "teams" WHERE "league_id"/, () => ({ rows: [{ id: 11, league_id: 1, owner_id: 42 }] })],
    [/FROM "league_commissioners" JOIN "users"/, () => ({ rows: [] })],
    [/^INSERT INTO "transactions"/, () => ({ rows: [] })],
    [/^INSERT INTO "notifications"/, () => ({ rows: [] })],
  ]);
  fake.install(t);

  const { revokeCoCommissioner } = require('../services/leagueRole.service');
  await revokeCoCommissioner({ leagueId: 1, userId: 7, targetUserId: 42 });

  assert.equal(fake.matching(/^DELETE FROM "league_commissioners"/)[0].params[1], 42);
  const [log] = fake.matching(/^INSERT INTO "transactions"/);
  assert.equal(log.params[1], 11, 'the log still names the Team');
  assert.deepEqual(JSON.parse(log.params[3]), { action: 'revoke_co_commissioner' });
  fake.assertClean();
});

// #3262: the owner test runs before the League lock, so a refused caller takes no
// lock and moves no board version, whether the caller is a member or the League
// does not exist.
function ownerGateWorld(leagueRow) {
  const rows = leagueRow ? [leagueRow] : [];
  return createFakePool([
    [/^SELECT "owner_id" FROM "leagues" WHERE "id" = \$1$/, () => ({ rows: rows.map((r) => ({ owner_id: r.owner_id })) })],
    [/FROM "leagues" WHERE "id" = \$1 FOR NO KEY UPDATE|UPDATE "leagues" SET "board_version"/, () => ({ rows })],
  ]);
}

const ownerGated = () => {
  const { grantCoCommissioner, revokeCoCommissioner } = require('../services/leagueRole.service');
  return [
    ['grantCoCommissioner', (userId) => grantCoCommissioner({ leagueId: 1, userId, targetTeamId: 11 })],
    ['revokeCoCommissioner', (userId) => revokeCoCommissioner({ leagueId: 1, userId, targetUserId: 42 })],
  ];
};

for (const [name, run] of ownerGated()) {
  test(`${name}: a member who is not the League owner is refused 403 before the League lock (#3262)`, async (t) => {
    const fake = ownerGateWorld({ id: 1, owner_id: 7, name: 'Harbor League' }).install(t);

    await assert.rejects(run(55), { statusCode: 403, message: 'only the league owner can manage co-commissioners' });
    assert.equal(fake.matching(/^UPDATE "leagues" SET "board_version"/).length, 0, 'the League lock was never taken');
    fake.assertClean();
  });

  test(`${name}: an unknown League is refused 404 before the League lock (#3262)`, async (t) => {
    const fake = ownerGateWorld(null).install(t);

    await assert.rejects(run(7), { statusCode: 404, message: 'league not found' });
    assert.equal(fake.matching(/^UPDATE "leagues" SET "board_version"/).length, 0, 'the League lock was never taken');
    fake.assertClean();
  });
}
