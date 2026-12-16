const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakePool, insert } = require('./helpers/fakePool');
const push = require('../services/push.service');
const homeStatus = require('../services/homeStatus.service');
const scheduler = require('../modules/scheduler');

// The Advance reminder tick (spec #3412, ticket #3414). The readiness read and
// the next week's first Kickoff come from homeStatus, stood in for here so the
// clock is the only moving part. The ledger, the recipients and the send run
// for real through sendAlert over a fake pool, so each send is one push_events
// row per Commissioner, exactly as in production.
const JOB = scheduler.TICK_JOBS.find((job) => job.name === 'advance-reminders');
const KICKOFF = new Date('2026-12-24T23:15:00Z'); // Thursday 6:15 PM EST, Week 15's first Kickoff
const KICKOFF_WEEK = 15; // the week that kicks off at KICKOFF; a read for any other week finds no Kickoffs
const LEAGUE = {
  id: 7, name: 'Gridiron', owner_id: 11, current_season: 2026, current_week: 14,
  regular_season_weeks: 14, playoff_teams: 4,
};
const SECOND_BODY = 'Week 15 kicks off Thu 6:15 PM EST. Advance the week before then.';

// `fail`: League ids whose readiness read throws. `kickoffs`: the next week's Kickoff times (none = no schedule yet).
// `failKickoffReads`: how many of the next Kickoff reads throw.
function world(t, { leagues = [LEAGUE], ready = [], coCommissioners = [{ user_id: 22 }], fail = [], kickoffs = [KICKOFF] } = {}) {
  const state = {
    leagues, ready, coCommissioners, fail, kickoffs, failKickoffReads: 0, ledger: [], sent: [], now: null,
    readinessRequests: [], kickoffWeeksAsked: [], onReadiness: null, kickoffWeeks: [KICKOFF_WEEK],
  };
  t.mock.method(homeStatus, 'readyToAdvanceLeagueIds', async (db, rows) => {
    state.readinessRequests.push(...rows.map((l) => l.id));
    if (state.onReadiness) state.onReadiness(rows);
    if (rows.some((l) => state.fail.includes(l.id))) throw new Error('readiness read failed');
    return new Set(rows.map((l) => l.id).filter((id) => state.ready.includes(id)));
  });
  t.mock.method(homeStatus, 'loadWeekKickoffs', async (db, { weeks }) => {
    if (state.failKickoffReads > 0) {
      state.failKickoffReads -= 1;
      throw new Error('kickoff read failed');
    }
    state.kickoffWeeksAsked.push(...weeks.map((w) => w.week));
    return new Map(weeks.map(
      ({ season, week }) => [`${season}:${week}`, {
        byTeam: new Map(state.kickoffWeeks.includes(week) ? state.kickoffs.map((at, i) => [`T${i}`, at]) : []),
        last: state.kickoffs[0] ?? null,
      }]
    ));
  });
  createFakePool([
    // A copy, as the real query returns: the sender's snapshot must not change under it.
    [/^SELECT \* FROM "leagues"/, () => ({ rows: state.leagues.map((l) => ({ ...l })) })],
    [/FROM "league_commissioners"/, () => ({ rows: state.coCommissioners })],
    [/^SELECT "user_id", "prefs" FROM "notification_prefs"/, () => ({ rows: [] })],
    // The send read: each (subject, fingerprint) with its first row's time, for the Leagues' current-week subjects.
    [/^SELECT "subject", "fingerprint", MIN\("created_at"\)/, (text, [subjects]) => {
      const groups = new Map();
      for (const r of state.ledger) {
        if (r.kind !== 'advance-reminder' || !subjects.includes(r.subject)) continue;
        const key = `${r.subject}|${r.fingerprint}`;
        const seen = groups.get(key);
        if (!seen || r.created_at < seen.sent_at) groups.set(key, { subject: r.subject, fingerprint: r.fingerprint, sent_at: r.created_at });
      }
      return { rows: [...groups.values()] };
    }],
    [insert('push_events'), (text, [userId, kind, subject, fingerprint]) => {
      if (state.ledger.some((r) => r.user_id === userId && r.kind === kind && r.subject === subject && r.fingerprint === fingerprint)) {
        return { rows: [] };
      }
      state.ledger.push({ user_id: userId, kind, subject, fingerprint, created_at: state.now });
      return { rows: [{ user_id: userId }] };
    }],
  ]).install(t);
  t.mock.method(push, 'sendPushToUsers', async (userIds, payload) => {
    state.sent.push({ userIds, payload });
    return { sent: userIds.length };
  });
  return state;
}

function tick(state, iso) {
  state.now = new Date(iso);
  return JOB.run({ now: state.now });
}

const titles = (state) => state.sent.map((s) => [s.userIds[0], s.payload.title]);

test('a tick with a ready League sends the first reminder to the creator and co-commissioner once, and a later tick sends nothing more', async (t) => {
  const state = world(t, { ready: [7] });

  await tick(state, '2026-12-21T12:00:00Z');
  assert.deepEqual(titles(state), [
    [11, 'Week 14 is ready to advance'],
    [22, 'Week 14 is ready to advance'],
  ]);

  await tick(state, '2026-12-21T13:00:00Z');
  assert.equal(state.sent.length, 2);
});

test('a tick inside the 24 hours before the next Kickoff, the League still on that week, sends the second once', async (t) => {
  const state = world(t, { ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');

  await tick(state, '2026-12-23T22:00:00Z');
  assert.equal(state.sent.length, 2, 'before the 24-hour window opens nothing is sent');

  await tick(state, '2026-12-23T23:30:00Z');
  assert.deepEqual(state.sent.slice(2).map((s) => [s.userIds[0], s.payload]), [
    [11, { title: 'Gridiron is still on Week 14', body: SECOND_BODY, url: '/#/league/7?focus=advance-week' }],
    [22, { title: 'Gridiron is still on Week 14', body: SECOND_BODY, url: '/#/league/7?focus=advance-week' }],
  ]);

  await tick(state, '2026-12-23T23:45:00Z');
  assert.equal(state.sent.length, 4, 'a later tick in the window does not repeat the second');
});

test('a tick after that Kickoff sends nothing more', async (t) => {
  const state = world(t, { ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');

  await tick(state, '2026-12-24T23:20:00Z');
  assert.equal(state.sent.length, 2);
});

test('a week that becomes ready inside the last 24 hours gets the first send only', async (t) => {
  const state = world(t, { ready: [] });
  await tick(state, '2026-12-23T23:00:00Z');
  assert.equal(state.sent.length, 0, 'not ready yet: nothing');

  state.ready = [7];
  await tick(state, '2026-12-23T23:30:00Z');
  assert.deepEqual(titles(state).map(([, title]) => title), [
    'Week 14 is ready to advance',
    'Week 14 is ready to advance',
  ]);

  await tick(state, '2026-12-24T22:00:00Z');
  assert.equal(state.sent.length, 2, 'inside the window but after the first send: no second');
});

test('a season-ending week gets its second send 24 hours after the first row was written', async (t) => {
  const state = world(t, { leagues: [{ ...LEAGUE, current_week: 16 }], ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');

  await tick(state, '2026-12-22T11:59:00Z');
  assert.equal(state.sent.length, 2, 'not yet 24 hours after the first row');

  await tick(state, '2026-12-22T12:00:00Z');
  assert.deepEqual(state.sent.slice(2).map((s) => [s.userIds[0], s.payload]), [
    [11, { title: 'Gridiron is still on Week 16', body: 'Advance the week to complete the season.', url: '/#/league/7?focus=advance-week' }],
    [22, { title: 'Gridiron is still on Week 16', body: 'Advance the week to complete the season.', url: '/#/league/7?focus=advance-week' }],
  ]);
});

test('a stuck season-ending week sends no first send to a Commissioner appointed weeks after the first', async (t) => {
  const state = world(t, { leagues: [{ ...LEAGUE, current_week: 16 }], ready: [7], coCommissioners: [] });
  await tick(state, '2026-12-21T12:00:00Z');
  await tick(state, '2026-12-22T12:00:00Z');
  assert.equal(state.sent.length, 2, 'the creator gets the first send and the second');

  state.coCommissioners = [{ user_id: 22 }];
  await tick(state, '2027-01-05T12:00:00Z');
  assert.equal(state.sent.length, 2, 'the week already has its sends; a new Commissioner gets no first send fifteen days on');
});

test('a League advanced during the tick gets no second', async (t) => {
  const OTHER = { ...LEAGUE, id: 8, name: 'Pigskin', owner_id: 33 };
  const state = world(t, { leagues: [{ ...LEAGUE }, OTHER], ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');
  assert.equal(state.sent.length, 2);

  // While the first pass reads League 8's readiness, League 7 is advanced to Week 15. Week 16 has its own
  // Kickoff in the window, so a second read for the wrong week would send.
  state.ready = [];
  state.kickoffWeeks = [KICKOFF_WEEK, KICKOFF_WEEK + 1];
  state.onReadiness = (rows) => {
    if (rows[0].id === 8) state.leagues[0] = { ...LEAGUE, current_week: 15 };
  };
  await tick(state, '2026-12-23T23:30:00Z');
  assert.equal(state.sent.length, 2, 'League 7 no longer names the week its first send named');
});

test('a League advanced after its first send gets no second', async (t) => {
  const state = world(t, { ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');

  state.leagues[0] = { ...LEAGUE, current_week: 15 };
  state.ready = [];
  await tick(state, '2026-12-23T23:30:00Z');
  assert.equal(state.sent.length, 2, 'the week the first send named is no longer the current week');
});

test('a co-commissioner revoked between the sends gets no second; the creator still does', async (t) => {
  const state = world(t, { ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');

  state.coCommissioners = [];
  await tick(state, '2026-12-23T23:30:00Z');
  assert.deepEqual(state.sent.slice(2).map((s) => s.userIds[0]), [11]);
});

test('nothing is sent after the next week\'s first Kickoff, even to a Commissioner appointed after it who has no first row', async (t) => {
  const state = world(t, { ready: [7], coCommissioners: [] });
  await tick(state, '2026-12-21T12:00:00Z');
  assert.equal(state.sent.length, 1);

  state.coCommissioners = [{ user_id: 22 }];
  await tick(state, '2026-12-26T12:00:00Z');
  assert.equal(state.sent.length, 1, 'the co-commissioner appointed after the Kickoff gets no first send');
});

test('a co-commissioner appointed after the first send gets no first send, and reaches the second', async (t) => {
  const state = world(t, { ready: [7], coCommissioners: [] });
  await tick(state, '2026-12-21T12:00:00Z');

  state.coCommissioners = [{ user_id: 22 }];
  await tick(state, '2026-12-22T12:00:00Z');
  assert.equal(state.sent.length, 1, 'the first send is not repeated to a Commissioner appointed later');

  await tick(state, '2026-12-23T23:30:00Z');
  assert.deepEqual(titles(state).slice(1), [
    [11, 'Gridiron is still on Week 14'],
    [22, 'Gridiron is still on Week 14'],
  ]);
});

test('a League that already holds its first send makes no readiness read', async (t) => {
  const state = world(t, { ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');
  assert.deepEqual(state.readinessRequests, [7]);

  state.readinessRequests = [];
  await tick(state, '2026-12-21T13:00:00Z');
  assert.deepEqual(state.readinessRequests, []);
});

test('the second send reads the Kickoff of the week after the one it names', async (t) => {
  const state = world(t, { ready: [7] });
  await tick(state, '2026-12-21T12:00:00Z');
  await tick(state, '2026-12-23T23:30:00Z');
  assert.deepEqual([...new Set(state.kickoffWeeksAsked)], [KICKOFF_WEEK]);
});

test('a League whose readiness read fails does not stop the other Leagues or their sends', async (t) => {
  t.mock.method(console, 'error', () => {});
  const OTHER = { ...LEAGUE, id: 8, name: 'Pigskin', owner_id: 33 };
  const state = world(t, { leagues: [LEAGUE, OTHER], ready: [8], fail: [7] });

  await tick(state, '2026-12-21T12:00:00Z');
  assert.deepEqual(state.sent.map((s) => s.payload.url), [
    '/#/league/8?focus=advance-week',
    '/#/league/8?focus=advance-week',
  ]);
});

test('a second-send Kickoff read that fails for one League does not stop the next League\'s second send', async (t) => {
  t.mock.method(console, 'error', () => {});
  const OTHER = { ...LEAGUE, id: 8, name: 'Pigskin', owner_id: 33 };
  const state = world(t, { leagues: [LEAGUE, OTHER], ready: [7, 8] });
  await tick(state, '2026-12-21T12:00:00Z');
  assert.equal(state.sent.length, 4, 'both Leagues get their first sends');

  // Nothing is ready now, so the tick's only Kickoff reads are the second pass's; the first one fails.
  state.ready = [];
  state.failKickoffReads = 1;
  await tick(state, '2026-12-23T23:30:00Z');
  assert.deepEqual(state.sent.slice(4).map((s) => s.payload.url), [
    '/#/league/8?focus=advance-week',
    '/#/league/8?focus=advance-week',
  ]);
});

test('a next week with no Kickoffs yet sends the first reminder and no second', async (t) => {
  const state = world(t, { ready: [7], kickoffs: [] });
  await tick(state, '2026-12-21T12:00:00Z');
  await tick(state, '2026-12-23T23:30:00Z');
  assert.equal(state.sent.length, 2);
});
