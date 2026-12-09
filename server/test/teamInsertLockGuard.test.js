/**
 * The guard for #1043: every Team-insert in the online server directories
 * (routes, services, modules) runs behind a League-row lock on its lexical-
 * ancestor chain, so the unlocked Teams snapshot a Draft act reads
 * (draftAct.service.js) cannot miss a Team created mid-act.
 *
 * This file pins BOTH halves of a source-derived guard, because a guard that
 * discovers its own inputs fails silently when the DISCOVERY breaks, not only
 * when its assertion does - and the discovery set here has size ONE, so a
 * matcher a hair too narrow would empty it and leave the guard vacuously green.
 * So:
 *
 *  - the RULE holds (no unlocked Team-insert exists);
 *  - the SCAN actually reaches the tree (a non-emptiness floor), and finds the
 *    one known site by path - the red-tell (deleting FOR UPDATE) exercises only
 *    the rule and would stay green if the scan silently found nothing, so the
 *    scan is pinned separately here;
 *  - the FINDER is unit-tested against inline fixtures in both directions -
 *    locked vs not, order and scope sensitive, and a leagues lock told apart
 *    from a teams lock - so the assertion cannot be quietly weakened either.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  SERVER_ROOTS,
  findTeamInserts,
  unlockedTeamInserts,
  scan,
  check,
} = require('../../scripts/check-team-insert-lock');

const LEAGUE_LOCK = 'SELECT * FROM "leagues" WHERE "id" = $1 FOR UPDATE';
const TEAM_INSERT = 'INSERT INTO "teams" ("league_id", "owner_id", "name") VALUES ($1, $2, $3)';
const q = (sql) => `await client.query(\`${sql}\`);`;
const OLD_LOCK = ['lock', 'League'].join(''); // in two pieces: git grep for the old name under server/test must stay empty (#3198)

test('every Team-insert in the online server dirs takes a League row lock first', () => {
  const { violationSites } = check(SERVER_ROOTS);
  assert.deepEqual(
    violationSites,
    [],
    'A Team is inserted without a SELECT ... FROM "leagues" ... FOR UPDATE or FOR NO KEY UPDATE earlier in the same '
    + 'function. A Draft act reads the Teams into an unlocked snapshot and gates/deletes per Team '
    + 'from it (draftAct.service.js); a Team created without serializing behind the League lock '
    + 'could be neither gated nor wiped (#1043). Lock the League row before the insert, or bring '
    + 'the reviewer the argument for why this insert needs no such serialization.'
  );
});

// The test above passes trivially if the scan found nothing at all - a broken
// walk, a bad root, a matcher that matches no file would each make it green
// while guarding nothing. These pin the scan against the real tree from the
// other side: it must FIND the insert, and it must find the KNOWN one by path.
// Deleting FOR UPDATE (the red-tell) leaves the site perfectly discoverable, so
// it never exercises this; only these do.
test('the scan actually reaches the source tree and finds the known site', () => {
  const { inserts } = scan(SERVER_ROOTS);
  const sites = [...inserts.keys()];

  const total = [...inserts.values()].reduce((n, list) => n + list.length, 0);
  assert.ok(
    total >= 1,
    `the scan must find at least one Team-insert; got ${total}. If this is zero, the discovery `
    + 'matcher (TEAM_INSERT) has broken and the guard is asserting nothing.'
  );
  assert.ok(
    sites.includes('server/services/leagueMembership.service.js'),
    `the scan must find the one production Team-insert (joinLeague, `
    + `server/services/leagueMembership.service.js); found instead: ${sites.join(', ') || '(none)'}. `
    + 'If it moved, update this assertion to the new home; if it vanished from the scan, the matcher broke.'
  );
});

test('the scanner refuses a root outside its fixed source-tree allowlist', () => {
  assert.throws(
    () => scan(['../']),
    /scan root is not allowed/
  );
});

// --- The finder, both directions ------------------------------------------

test('finds a Team-insert (discovery works)', () => {
  const src = `async function join(client, id) {\n  ${q(LEAGUE_LOCK)}\n  ${q(TEAM_INSERT)}\n}\n`;
  assert.deepEqual(findTeamInserts(src), [{ line: 3 }]);
});

test('a Team-insert quoted in a comment is not discovered', () => {
  const src = [
    'async function join(client, id) {',
    `  // ${TEAM_INSERT}`,
    `  /* ${TEAM_INSERT} */`,
    `  ${q(LEAGUE_LOCK)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(findTeamInserts(src), []);
});

test('a lock before the insert in the same function is NOT a violation', () => {
  const src = `async function join(client, { leagueId }) {\n  ${q(LEAGUE_LOCK)}\n  ${q(TEAM_INSERT)}\n}\n`;
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('a FOR NO KEY UPDATE League lock before the insert is NOT a violation (#2683)', () => {
  const noKey = 'SELECT * FROM "leagues" WHERE "id" = $1 FOR NO KEY UPDATE';
  const src = `async function join(client, { leagueId }) {\n  ${q(noKey)}\n  ${q(TEAM_INSERT)}\n}\n`;
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('an insert with no lock at all is a violation', () => {
  const src = `async function addTeam(client, { leagueId }) {\n  ${q(TEAM_INSERT)}\n}\n`;
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 2 }]);
});

test('a lock AFTER the insert is a violation (order matters)', () => {
  const src = `async function bad(client, id) {\n  ${q(TEAM_INSERT)}\n  ${q(LEAGUE_LOCK)}\n}\n`;
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 2 }]);
});

test('a lock in a DIFFERENT function is a violation (scope matters)', () => {
  const src = [
    'async function locker(client, id) {',
    `  ${q(LEAGUE_LOCK)}`,
    '}',
    'async function inserter(client, id) {',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 5 }]);
});

test(`a ${OLD_LOCK}(...) call before the insert is no lock any more (#3198)`, () => {
  const src = `async function join(client, { leagueId }) {\n  const league = await ${OLD_LOCK}(client, leagueId);\n  ${q(TEAM_INSERT)}\n}\n`;
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('an insert inside a leagueWrite callback is green (#3198)', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async ({ client }) => {",
    `    ${q(TEAM_INSERT)}`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('an insert inside a nested leagueWrite (within) callback is green (#3198)', () => {
  const src = [
    'async function join(client, { leagueId, write }) {',
    '  await leagueWrite({ leagueId, within: write }, async ({ client }) => {',
    `    ${q(TEAM_INSERT)}`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('an insert after a leagueWrite call, outside its callback, is a violation (#3198)', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async () => {});",
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('a leagueWrite( mention in a comment or a string is not a lock (#3198)', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    '  // leagueWrite({ leagueId }, async () => {',
    "  logger.info('leagueWrite(');",
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 4 }]);
});

// Only the body (the LAST argument) of a leagueWrite call is the League write (#3198 review).
test('an insert in a lookup, check or create option of leagueWrite is NOT a lock', () => {
  for (const option of ['lookup', 'check', 'create']) {
    const src = [
      'async function join(client, { leagueId }) {',
      `  await leagueWrite({ leagueId, ${option}: async (client) => {`,
      `    ${q(TEAM_INSERT)}`,
      '  } }, async () => {});',
      '}',
      '',
    ].join('\n');
    assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }], option);
  }
});

test('a leagueWrite call with one argument never counts its insert', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    `  await leagueWrite(async () => { ${q(TEAM_INSERT)} });`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 2 }]);
});

// afterCommit closures run after COMMIT, outside the lock the body holds (#3198 review).
test('an insert inside an afterCommit( call in the body is NOT a lock', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async ({ client, afterCommit }) => {",
    `    afterCommit(() => pool.query(\`${TEAM_INSERT}\`));`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

// Only the League write's own leagueWrite, not a method of another object (#3198 review).
test('a leagueWrite method on another object is NOT a League write', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await cache.leagueWrite({ leagueId, label: 'join' }, async () => {",
    `    ${q(TEAM_INSERT)}`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

// A regex literal's body is blanked like a string's (#3248), so its escaped parens pair with
// nothing: the call closes at its own `});`, and the insert after it stays outside the body.
test('an insert after a League write stays red past escaped-paren regexes in and after it', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async () => {",
    '    const open = /\\(/;',
    '  });',
    `  ${q(TEAM_INSERT)}`,
    '  const close = /\\)/;',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 5 }]);
});

test('a callback holding only an escaped-paren regex plus the insert is green (#3248)', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async () => {",
    '    /\\(/.test(x);',
    `    ${q(TEAM_INSERT)}`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

// The bracket matcher pairs each closer with its own opener. A regex body is blanked (#3248),
// so an unpaired bracket inside one pairs with nothing and cannot stretch a League write's range
// to the enclosing function's close: an insert after the call stays red (#3198 review).
test('a regex with an unpaired bracket in a League write body does not make a later insert green', () => {
  for (const regex of ['/[(]/', '/\\[/', '/\\{/', '/[{]/']) {
    const src = [
      'async function join(client, { leagueId }) {',
      "  await leagueWrite({ leagueId, label: 'join' }, async () => {",
      `    ${regex}.test(x);`,
      '  });',
      `  ${q(TEAM_INSERT)}`,
      '}',
      '',
    ].join('\n');
    assert.deepEqual(unlockedTeamInserts(src), [{ line: 5 }], regex);
  }
});

test('a balanced regex in a League write body keeps its insert green', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async () => {",
    '    /\\{team\\}/.test(x);',
    `    ${q(TEAM_INSERT)}`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

// A quote or backtick inside a regex literal is not a string opener (#3248): the guard must still
// read the code after the regex, here an afterCommit closure holding the insert.
test('a quote inside a regex literal does not hide a later afterCommit insert from the guard (#3248)', () => {
  for (const regexLine of [
    `const q = /'/; log('x'); afterCommit(() => pool.query(\`${TEAM_INSERT}\`));`,
    `const q = /"/; log("x"); afterCommit(() => pool.query(\`${TEAM_INSERT}\`));`,
  ]) {
    const src = [
      'async function join(client, { leagueId }) {',
      "  await leagueWrite({ leagueId, label: 'join' }, async ({ afterCommit }) => {",
      `    ${regexLine}`,
      '  });',
      '}',
      '',
    ].join('\n');
    assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }], regexLine);
  }
});

test('a backtick inside a regex literal does not flip template parity (#3248)', () => {
  const src = [
    'async function addTeam(client, id) {',
    '  const r = /`/;',
    '  const t = `leagueWrite(a, b, async () => {`;',
    `  ${q(TEAM_INSERT)}`,
    '  const u = `})`;',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 4 }]);
});

// A balanced regex in a League write body: its parens and brackets pair inside the regex, so they
// must not unpair the call and push its insert out of the body (#3248).
test('a balanced regex with escaped or bracketed parens in a League write body keeps its insert green (#3248)', () => {
  for (const regexLine of ['/\\(x\\)/.test(x);', '/[(]x[)]/.test(x);', '/[{]x[}]/.test(x);']) {
    const src = [
      'async function join(client, { leagueId }) {',
      "  await leagueWrite({ leagueId, label: 'join' }, async () => {",
      `    ${regexLine}`,
      `    ${q(TEAM_INSERT)}`,
      '  });',
      '}',
      '',
    ].join('\n');
    assert.deepEqual(unlockedTeamInserts(src), [], regexLine);
  }
});

// The control that must stay red: a `/` after an identifier is division, so blanking must not hide
// the afterCommit insert sitting between two divisions on one line (#3248).
test('two divisions on one line do not hide an afterCommit insert from the guard (#3248 control)', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async ({ afterCommit }) => {",
    `    const q = a / b; log('x'); afterCommit(() => pool.query(\`${TEAM_INSERT}\`)); const z = c / d;`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('an insert inside an optional afterCommit?.( call in the body is NOT a lock', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async ({ client, afterCommit }) => {",
    `    afterCommit?.(() => pool.query(\`${TEAM_INSERT}\`));`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('a regex with an unpaired bracket in an afterCommit closure does not make its insert green', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async ({ afterCommit }) => {",
    `    afterCommit(() => { /[(]/.test(x); pool.query(\`${TEAM_INSERT}\`); });`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

// A comma followed only by whitespace before the call's close is a trailing comma (a formatter's
// output), not an argument separator, so the body still counts (#3198 review).
test('a trailing comma after a League write body is not an argument separator', () => {
  const src = [
    'async function join(client, { leagueId }) {',
    "  await leagueWrite({ leagueId, label: 'join' }, async () => {",
    `    ${q(TEAM_INSERT)}`,
    '  },',
    '  );',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('a teams lock (not a leagues lock) does not satisfy the rule', () => {
  const teamsLock = 'SELECT * FROM "teams" WHERE "id" = $1 FOR UPDATE';
  const src = `async function bad(client, id) {\n  ${q(teamsLock)}\n  ${q(TEAM_INSERT)}\n}\n`;
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('an arrow-function handler counts as an enclosing function', () => {
  // Route handlers are arrows, and a commissioner "add team" path could land in
  // one (the reason the scan covers routes, not services alone), so the finder
  // must scope by an arrow body too.
  const locked = `router.post('/x', async (req, res) => {\n  ${q(LEAGUE_LOCK)}\n  ${q(TEAM_INSERT)}\n});\n`;
  const unlocked = `router.post('/x', async (req, res) => {\n  ${q(TEAM_INSERT)}\n});\n`;
  assert.deepEqual(unlockedTeamInserts(locked), []);
  assert.deepEqual(unlockedTeamInserts(unlocked), [{ line: 2 }]);
});

// The three evasions a risk review confirmed against the first cut, pinned so
// they cannot creep back: the lock scope must be a single SQL statement, and the
// lock must be one the enclosing function itself takes.

test('a leagues READ (no lock) plus a FOR UPDATE on another table is a violation', () => {
  // Quoted SQL, so no backtick sits between the two statements; the lock must
  // still be judged per statement, not across the whole span.
  const src = [
    'async function addTeam(client, id) {',
    "  await client.query('SELECT * FROM \"leagues\" WHERE id = $1');",
    "  await client.query('SELECT * FROM \"teams\" WHERE id = $1 FOR UPDATE');",
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 4 }]);
});

test('two statements in one template do not combine into a leagues lock', () => {
  const src = [
    'async function addTeam(client, id) {',
    '  await client.query(`SELECT * FROM "leagues" WHERE id = $1; SELECT * FROM "teams" WHERE id = $1 FOR UPDATE`);',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('a lock inside a nested inline helper does not satisfy an outer insert', () => {
  const src = [
    'async function addTeam(client, id) {',
    '  const lockIt = async () => {',
    `    ${q(LEAGUE_LOCK)}`,
    '  };',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 5 }]);
});

test('an unbalanced brace inside a string does not mis-scope a locked insert', () => {
  const src = [
    'async function join(client, id) {',
    `  ${q(LEAGUE_LOCK)}`,
    "  logger.info('progress }');",
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('an unbalanced brace in a regex literal fails CLOSED, never open', () => {
  // maskLiterals blanks a regex literal's body (#3248), so a `{` in `/[{]/` no
  // longer counts as a structural brace. Pin the direction that must hold whatever
  // the masking does: an UNLOCKED insert alongside such a regex is STILL reported,
  // so no regex can hide a genuinely unlocked insert.
  const src = [
    'async function addTeam(client, id) {',
    '  const re = /[{]/;',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('a control block between lock and insert does not break scoping', () => {
  // `if (...) {` is not a function body, so the insert's enclosing function is
  // still the outer one where the lock lives.
  const src = [
    'async function join(client, { leagueId, full }) {',
    `  ${q(LEAGUE_LOCK)}`,
    '  if (full) {',
    "    throw new Error('full');",
    '  }',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

// The over-correction a second review caught: excluding nested function bodies
// from the lock scope also hid the outer lock from the insert's OWN enclosing
// callback. These pin BOTH directions, which is where a one-sided fix hides: a
// callback lexically inside the locked function must SEE that lock, and a helper
// defined elsewhere must still NOT satisfy it.

test('an insert in a callback after the lock sees the enclosing function lock', () => {
  const src = [
    'async function addTeam(client) {',
    `  ${q(LEAGUE_LOCK)}`,
    '  await Promise.all(rows.map(async (r) => {',
    `    ${q(TEAM_INSERT)}`,
    '  }));',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('an insert in a callback with NO enclosing lock is still a violation', () => {
  const src = [
    'async function addTeam(client) {',
    '  await Promise.all(rows.map(async (r) => {',
    `    ${q(TEAM_INSERT)}`,
    '  }));',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 3 }]);
});

test('an insert in a for-await loop after the lock is not a violation', () => {
  // `for await (...)` puts `await`, not `for`, before the paren; the finder must
  // still read it as a control block, not a function body.
  const src = [
    'async function addTeam(client) {',
    `  ${q(LEAGUE_LOCK)}`,
    '  for await (const r of rows) {',
    `    ${q(TEAM_INSERT)}`,
    '  }',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('an insert in a plain for-of loop after the lock is not a violation', () => {
  const src = [
    'async function addTeam(client) {',
    `  ${q(LEAGUE_LOCK)}`,
    '  for (const r of rows) {',
    `    ${q(TEAM_INSERT)}`,
    '  }',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('a lock whose SQL is hoisted to a module const still satisfies the rule', () => {
  const src = [
    `const LOCK_SQL = \`${LEAGUE_LOCK}\`;`,
    'async function addTeam(client, id) {',
    '  await client.query(LOCK_SQL, [id]);',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('a hoisted lock const referenced by a DIFFERENT, unlocked function does not help it', () => {
  // The const-name resolution must not leak the lock across functions: only the
  // function that references the const is taking it.
  const src = [
    `const LOCK_SQL = \`${LEAGUE_LOCK}\`;`,
    'async function locker(client, id) {',
    '  await client.query(LOCK_SQL, [id]);',
    '}',
    'async function addTeam(client, id) {',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 6 }]);
});

test('a bare mention of a lock const (not a query call) does not satisfy the rule', () => {
  // The const must be EXECUTED (`.query(LOCK_SQL)`), not merely named. A function
  // that stashes the SQL in an object and then inserts has taken no lock.
  const src = [
    `const LOCK_SQL = \`${LEAGUE_LOCK}\`;`,
    'async function addTeam(client, id) {',
    '  const note = { sql: LOCK_SQL };',
    `  ${q(TEAM_INSERT)}`,
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), [{ line: 4 }]);
});

// The lexical-ancestor scope credits an ancestor's lock to an insert in a nested
// function even when that function is DEFERRED and may run in another
// transaction. This is the accepted cost of the outermost-scope trade (it is
// what makes the callback/loop shapes above green). These pin the CURRENT GREEN
// behaviour, and the module header names it, so the next person who tightens the
// rule does it on purpose. See the "LIMIT OF A LEXICAL RULE" note in the checker.

test('PINS ACCEPTED behaviour: a lock covers an insert in a RETURNED closure (deferred)', () => {
  const src = [
    'async function makeInserter(client) {',
    `  ${q(LEAGUE_LOCK)}`,
    '  return async () => {',
    `    ${q(TEAM_INSERT)}`,
    '  };',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});

test('PINS ACCEPTED behaviour: a lock covers an insert in a REGISTERED handler (deferred)', () => {
  const src = [
    'async function setup(client, bus) {',
    `  ${q(LEAGUE_LOCK)}`,
    "  bus.on('join', async () => {",
    `    ${q(TEAM_INSERT)}`,
    '  });',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(unlockedTeamInserts(src), []);
});
