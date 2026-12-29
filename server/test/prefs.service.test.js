const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, insert, select } = require('./helpers/fakePool');
const { setPrefs, DEFAULT_PREFS } = require('../services/prefs.service');

const USER = 9;
const MERGE_SET = /DO UPDATE SET "prefs" = "notification_prefs"\."prefs" \|\| EXCLUDED\."prefs"/;

// One stored row, as Postgres holds it. An upsert whose SET is the jsonb merge
// folds the sent patch into the stored row; any other SET replaces the row.
function prefsWorld(stored) {
  const world = { row: stored === null ? null : { prefs: stored } };
  const handlers = [
    [select('notification_prefs'), () => ({ rows: world.row ? [{ prefs: world.row.prefs }] : [] })],
    [
      insert('notification_prefs'),
      (text, params) => {
        const sent = JSON.parse(params[1]);
        const next = MERGE_SET.test(text) && world.row ? { ...world.row.prefs, ...sent } : sent;
        world.row = { prefs: next };
        return { rows: [{ prefs: next }] };
      },
    ],
  ];
  return { world, handlers };
}

test('two overlapping saves on a stored row keep both changes', async (t) => {
  const { world, handlers } = prefsWorld({ tradeOffers: false });
  createFakePool(handlers).install(t);

  await Promise.all([
    setPrefs({ userId: USER, prefs: { weeklyRecap: false } }),
    setPrefs({ userId: USER, prefs: { waiverResults: false } }),
  ]);

  assert.deepEqual(world.row.prefs, { tradeOffers: false, weeklyRecap: false, waiverResults: false });
});

test('two overlapping first saves with no row yet keep both changes', async (t) => {
  const { world, handlers } = prefsWorld(null);
  createFakePool(handlers).install(t);

  await Promise.all([
    setPrefs({ userId: USER, prefs: { weeklyRecap: false } }),
    setPrefs({ userId: USER, prefs: { waiverResults: false } }),
  ]);

  assert.deepEqual(world.row.prefs, { weeklyRecap: false, waiverResults: false });
});

test('one save is one upsert that merges in the database and answers from the returned row', async (t) => {
  const { handlers } = prefsWorld({ tradeOffers: false });
  const fake = createFakePool(handlers);
  fake.install(t);

  const answer = await setPrefs({ userId: USER, prefs: { weeklyRecap: false } });

  assert.equal(fake.calls.length, 1);
  const [call] = fake.calls;
  assert.match(call.text, MERGE_SET);
  assert.match(call.text, /ON CONFLICT \("user_id"\)/);
  assert.match(call.text, /RETURNING "prefs"/);
  assert.deepEqual(call.params, [USER, '{"weeklyRecap":false}']);
  assert.deepEqual(answer, { ...DEFAULT_PREFS, tradeOffers: false, weeklyRecap: false });
});
