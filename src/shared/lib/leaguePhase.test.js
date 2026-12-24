import {
  deriveLeaguePhase,
  frozenSettingKeys,
  isSeasonLive,
  joinability,
  JOIN_REFUSAL_REASON,
  LEAGUE_PHASE,
  removability,
  REMOVE_REFUSAL_REASON,
  REMOVE_REFUSAL_MESSAGES,
  removeRefusalMessage,
  rosterActionForPhase,
} from './leaguePhase';
import fixture from './leaguePhase.fixture.json';

// The parity block below requires the server twin, whose leagueType import pulls
// in the pg pool; pg needs TextEncoder, which the jsdom environment lacks. The
// pure derivations under test never touch the pool, so stub it like the other
// client-side parity tests do (prior art: draftAutopickClock.integration.test.js).
jest.mock('../../../server/modules/pool', () => ({ query: jest.fn(), connect: jest.fn() }));

// The phase / joinability contract fixture is shared with the server phase
// test (server/test/leaguePhase.test.js loads this same file), so the two
// derivations cannot drift silently: every case asserts phase, joinable and
// reason on both sides.
test.each(fixture.cases.map((c) => [c.name, c]))('fixture: %s', (_name, c) => {
  expect(deriveLeaguePhase(c.league)).toBe(c.phase);
  // A joinable answer carries no reason key at all; a refusal carries the
  // fixture's reason (null only for a missing row).
  expect(joinability(c.league)).toEqual(c.joinable ? { joinable: true } : { joinable: false, reason: c.reason });
  // Removable is the mirror: a removable answer carries no reason, a refusal
  // carries the fixture's removeReason.
  expect(removability(c.league)).toEqual(c.removable ? { removable: true } : { removable: false, reason: c.removeReason });
});

test('the reason strings are the cross-side contract the fixture carries', () => {
  expect(JOIN_REFUSAL_REASON).toEqual({ DRAFT_STARTED: 'draft-started', SEASON_COMPLETE: 'season-complete' });
  const reasons = new Set(fixture.cases.map((c) => c.reason).filter(Boolean));
  expect([...reasons].sort()).toEqual(Object.values(JOIN_REFUSAL_REASON).sort());
});

test('the removal reason strings are the cross-side contract the fixture carries', () => {
  expect(REMOVE_REFUSAL_REASON).toEqual({ DRAFT_STARTED: 'draft-started' });
  const reasons = new Set(fixture.cases.map((c) => c.removeReason).filter(Boolean));
  expect([...reasons].sort()).toEqual(Object.values(REMOVE_REFUSAL_REASON).sort());
});

test.each([
  [{ draft_status: 'pending' }, LEAGUE_PHASE.PRE_DRAFT],
  [{ draft_status: 'active' }, LEAGUE_PHASE.DRAFTING],
  [{ draft_status: 'complete', season_status: 'regular' }, LEAGUE_PHASE.IN_SEASON],
  [{ draft_status: 'complete', season_status: 'playoffs' }, LEAGUE_PHASE.PLAYOFFS],
  [{ draft_status: 'complete', season_status: 'complete' }, LEAGUE_PHASE.COMPLETE],
])('deriveLeaguePhase maps existing league fields to %s', (league, expected) => {
  expect(deriveLeaguePhase(league)).toBe(expected);
});

test('rosterActionForPhase keeps draft and completed-season adds unambiguous', () => {
  expect(rosterActionForPhase({ draft_status: 'pending' })).toMatchObject({ label: 'Draft not started', disabled: true });
  expect(rosterActionForPhase({ draft_status: 'active' })).toMatchObject({ label: 'Draft in progress', disabled: true });
  expect(rosterActionForPhase({ draft_status: 'complete', season_status: 'regular' })).toMatchObject({ label: 'Add free agent', disabled: false });
  expect(rosterActionForPhase({ draft_status: 'complete', season_status: 'complete' })).toMatchObject({ label: 'Season complete', disabled: true });
});

// #3295: a commissioner Roster lock answers the roster action only after the phase answers, so a phase's own reason still wins.
test('rosterActionForPhase answers a commissioner Roster lock after the phase answers, and only when set', () => {
  const inSeason = { draft_status: 'complete', season_status: 'regular' };
  expect(rosterActionForPhase({ ...inSeason, transactions_locked: true })).toEqual({
    label: 'Transactions locked',
    disabled: true,
    helper: 'Transactions locked by your commissioner',
    code: 'TRANSACTIONS_LOCKED',
  });
  expect(rosterActionForPhase({ ...inSeason, transactions_locked: false })).toMatchObject({ label: 'Add free agent', disabled: false });
  expect(rosterActionForPhase(inSeason)).toMatchObject({ label: 'Add free agent', disabled: false });
  expect(rosterActionForPhase({ draft_status: 'pending', transactions_locked: true })).toMatchObject({ label: 'Draft not started' });
  expect(rosterActionForPhase({ draft_status: 'active', transactions_locked: true })).toMatchObject({ label: 'Draft in progress' });
  expect(rosterActionForPhase({ draft_status: 'complete', season_status: 'complete', transactions_locked: true })).toMatchObject({ label: 'Season complete' });
  expect(rosterActionForPhase({ pickem_only: true, draft_status: 'pending', transactions_locked: true })).toMatchObject({ label: 'No rosters' });
});

// #3569: a locked Team answers the roster action after the phase and the League's lock, with its own sentence and code.
test('rosterActionForPhase answers a locked Team beside the League lock, the phase first and the League lock before the Team', () => {
  const inSeason = { draft_status: 'complete', season_status: 'regular' };
  expect(rosterActionForPhase(inSeason, { locked: true })).toEqual({
    label: 'Transactions locked',
    disabled: true,
    helper: 'Transactions locked for your team by your commissioner',
    code: 'TEAM_LOCKED',
  });
  expect(rosterActionForPhase({ ...inSeason, transactions_locked: true }, { locked: true })).toMatchObject({
    helper: 'Transactions locked by your commissioner',
    code: 'TRANSACTIONS_LOCKED',
  });
  expect(rosterActionForPhase({ draft_status: 'pending' }, { locked: true })).toMatchObject({ label: 'Draft not started', code: null });
  expect(rosterActionForPhase(inSeason, { locked: false })).toMatchObject({ label: 'Add free agent', disabled: false, code: null });
  expect(rosterActionForPhase(inSeason)).toMatchObject({ label: 'Add free agent', disabled: false, code: null });
});

// A pick'em-only league has no draft, so its phase ignores draft_status:
// it is in season from creation until the season completes.
test.each([
  [{ pickem_only: true, draft_status: 'pending', season_status: 'regular' }, LEAGUE_PHASE.IN_SEASON],
  [{ pickem_only: true, draft_status: 'pending' }, LEAGUE_PHASE.IN_SEASON],
  [{ pickem_only: true, draft_status: 'active', season_status: 'playoffs' }, LEAGUE_PHASE.IN_SEASON],
  [{ pickem_only: true, draft_status: 'pending', season_status: 'complete' }, LEAGUE_PHASE.COMPLETE],
])("deriveLeaguePhase for a pick'em-only league %j is %s", (league, expected) => {
  expect(deriveLeaguePhase(league)).toBe(expected);
});

test("rosterActionForPhase is disabled for a pick'em-only league because it has no rosters", () => {
  expect(rosterActionForPhase({ pickem_only: true, draft_status: 'pending' })).toEqual({
    label: 'No rosters',
    disabled: true,
    helper: "This is a pick'em league. There are no rosters.",
    code: null,
  });
});

test('isSeasonLive is true only in season and in the playoffs (the week can advance, matchups score live)', () => {
  expect(isSeasonLive({ draft_status: 'pending' })).toBe(false);
  expect(isSeasonLive({ draft_status: 'active' })).toBe(false);
  expect(isSeasonLive({ draft_status: 'complete', season_status: 'regular' })).toBe(true);
  expect(isSeasonLive({ draft_status: 'complete', season_status: 'playoffs' })).toBe(true);
  expect(isSeasonLive({ draft_status: 'complete', season_status: 'complete' })).toBe(false);
  expect(isSeasonLive({ pickem_only: true, draft_status: 'pending', season_status: 'regular' })).toBe(true);
  expect(isSeasonLive({ pickem_only: true, draft_status: 'pending', season_status: 'complete' })).toBe(false);
  expect(isSeasonLive(null)).toBe(false);
});

// The settings freeze: the commissioner-tools panels grey out exactly the
// keys the server refuses once the draft starts, and nothing else.
test('frozenSettingKeys is empty pre-draft, the full list past pre-draft, and empty for a pick\'em-only league', () => {
  expect(frozenSettingKeys({ draft_status: 'pending' })).toEqual([]);
  expect(frozenSettingKeys({ draft_status: 'active' })).toContain('rosterSlots');
  expect(frozenSettingKeys({ draft_status: 'complete', season_status: 'regular' })).toContain('scoringRules');
  expect(frozenSettingKeys({ draft_status: 'complete', season_status: 'complete' })).toContain('playoffTeams');
  expect(frozenSettingKeys({ pickem_only: true, draft_status: 'complete', season_status: 'complete' })).toEqual([]);
  expect(frozenSettingKeys(null).length).toBeGreaterThan(0);
});

// The whole point of this module is that it agrees with the server. Anything
// the client would grey out or allow, the server must refuse or accept for
// the same row (prior art: src/lib/draftTurns.test.js).
describe('parity with server/services/leaguePhase.js', () => {
  // eslint-disable-next-line global-require
  const server = require('../../../server/services/leaguePhase');

  test('the draft-frozen setting keys are the same list', () => {
    expect(frozenSettingKeys({ draft_status: 'active' })).toEqual([...server.DRAFT_FROZEN_SETTING_KEYS]);
  });

  // The refusal WORDING is what a user actually reads, so it is pinned across
  // sides too, not just the reason codes: the commissioner-tools control renders
  // the same literal the server raises on the 409, and this keeps the two from
  // drifting the way a second hand-written copy would.
  test('the removal refusal messages are the same literals, and removeRefusalMessage agrees', () => {
    expect(REMOVE_REFUSAL_MESSAGES).toEqual(server.REMOVE_REFUSAL_MESSAGES);
    for (const reason of Object.values(REMOVE_REFUSAL_REASON)) {
      expect(removeRefusalMessage(reason)).toBe(server.removeRefusalMessage(reason));
    }
    // The unknown-reason fallback matches too, so neither side quietly invents copy.
    expect(removeRefusalMessage('nonesuch')).toBe(server.removeRefusalMessage('nonesuch'));
  });

  test.each(fixture.cases.map((c) => [c.name, c.league]))('phase, joinability, removability and frozen keys agree: %s', (_name, league) => {
    expect(deriveLeaguePhase(league)).toBe(server.deriveLeaguePhase(league));
    expect(joinability(league)).toEqual(server.joinability(league));
    expect(removability(league)).toEqual(server.removability(league));
    expect(frozenSettingKeys(league)).toEqual(server.frozenSettingKeys(league));
  });
});
