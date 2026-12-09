import { myTeam, freeAgent, waivers, rostered, draft, fromCard } from './decisionContext';

const noop = () => {};

describe('myTeam: the your-team context, managed vs read-only (#1512, ADR 0040)', () => {
  it('managed: true accepts the lineup-management handlers and carries them through', () => {
    const entries = [{ playerId: 1, slot: 'BENCH' }];
    const context = myTeam({
      managed: true,
      onSwap: noop,
      onRequestDrop: noop,
      canDropEntry: noop,
      entries,
      bestBall: true,
      leagueUnsettled: false,
    });
    expect(context).toEqual({
      kind: 'my_team',
      managed: true,
      onSwap: noop,
      onRequestDrop: noop,
      canDropEntry: noop,
      entries,
      bestBall: true,
      leagueUnsettled: false,
      transactionsLocked: false,
    });
  });

  it('managed: false (a read-only own-player open, e.g. PlayerManagement) needs no handlers', () => {
    const context = myTeam({ managed: false });
    expect(context).toEqual({
      kind: 'my_team',
      managed: false,
      onSwap: undefined,
      onRequestDrop: undefined,
      canDropEntry: undefined,
      entries: undefined,
      bestBall: false,
      leagueUnsettled: false,
      transactionsLocked: false,
    });
  });

  // #1515 (T19): PlayerManagement's read-only own-player open still pages
  // through the caller's own player list.
  it('managed: false carries an optional playerIds/onNavigate pair', () => {
    const onNavigate = noop;
    const context = myTeam({ managed: false, playerIds: [1, 2, 3], onNavigate });
    expect(context.playerIds).toEqual([1, 2, 3]);
    expect(context.onNavigate).toBe(onNavigate);
  });

  // Formal review f1: the Watch toggle's refresh, restored for
  // PlayerManagement's own-player open (AC4 - it had this before the ticket,
  // via the loose prop every context shared).
  it('managed: false carries an optional onActionDone (the Watch refresh)', () => {
    const onActionDone = noop;
    expect(myTeam({ managed: false, onActionDone }).onActionDone).toBe(onActionDone);
  });

  // Watch renders on a managed my_team open too (ADR 0040 follow-up, grill
  // ruling Q6), so onActionDone is read regardless of `managed` - never
  // gated the way the lineup-management handlers are.
  it('managed: true also carries an optional onActionDone', () => {
    const onActionDone = noop;
    const context = myTeam({
      managed: true,
      onSwap: noop,
      onRequestDrop: noop,
      canDropEntry: noop,
      entries: [],
      onActionDone,
    });
    expect(context.onActionDone).toBe(onActionDone);
  });

  it('rejects a missing managed flag', () => {
    expect(() => myTeam({})).toThrow(/managed/);
  });

  it('rejects a non-boolean managed flag', () => {
    expect(() => myTeam({ managed: 'true' })).toThrow(/managed/);
  });

  it('managed: true rejects a missing onSwap', () => {
    expect(() =>
      myTeam({ managed: true, onRequestDrop: noop, canDropEntry: noop, entries: [] })
    ).toThrow(/onSwap/);
  });

  it('managed: true rejects entries that are not an array', () => {
    expect(() =>
      myTeam({ managed: true, onSwap: noop, onRequestDrop: noop, canDropEntry: noop, entries: null })
    ).toThrow(/entries/);
  });
});

describe('freeAgent: the free-agent action-bar context', () => {
  it('accepts an availability object and a roster array', () => {
    const availability = { rosterCount: 1, rosterCapacity: 16 };
    const roster = [];
    expect(freeAgent({ availability, roster })).toEqual({ kind: 'free_agent', availability, roster, transactionsLocked: false });
  });

  it('rejects a missing availability', () => {
    expect(() => freeAgent({ roster: [] })).toThrow(/availability/);
  });

  it('rejects a roster that is not an array', () => {
    expect(() => freeAgent({ availability: {}, roster: null })).toThrow(/roster/);
  });

  // #1515 (T19), spec #1494 ("Acquire builders ... carry the action-done
  // callback"): onActionDone, plus the same optional prev/next pair every
  // list-opened builder carries.
  it('carries onActionDone and an optional playerIds/onNavigate pair', () => {
    const onActionDone = noop;
    const onNavigate = noop;
    const context = freeAgent({ availability: {}, roster: [], onActionDone, playerIds: [1, 2], onNavigate });
    expect(context.onActionDone).toBe(onActionDone);
    expect(context.playerIds).toEqual([1, 2]);
    expect(context.onNavigate).toBe(onNavigate);
  });
});

describe('waivers: the waivers action-bar context', () => {
  it('accepts an availability object and a roster array', () => {
    const availability = { faabRemaining: 42 };
    const roster = [];
    expect(waivers({ availability, roster })).toEqual({ kind: 'waivers', availability, roster, transactionsLocked: false });
  });

  it('rejects a missing availability', () => {
    expect(() => waivers({ roster: [] })).toThrow(/availability/);
  });

  it('rejects a roster that is not an array', () => {
    expect(() => waivers({ availability: {}, roster: undefined })).toThrow(/roster/);
  });

  // #1515 (T19), spec #1494: the same onActionDone/playerIds/onNavigate trio
  // freeAgent carries.
  it('carries onActionDone and an optional playerIds/onNavigate pair', () => {
    const onActionDone = noop;
    const onNavigate = noop;
    const context = waivers({ availability: {}, roster: [], onActionDone, playerIds: [1, 2], onNavigate });
    expect(context.onActionDone).toBe(onActionDone);
    expect(context.playerIds).toEqual([1, 2]);
    expect(context.onNavigate).toBe(onNavigate);
  });
});

describe('rostered: the rostered-by-another-team context', () => {
  it('accepts an availability object carrying the owning team name', () => {
    const availability = { teamName: 'The Waterboys' };
    expect(rostered({ availability })).toEqual({ kind: 'rostered', availability });
  });

  it('rejects a missing availability', () => {
    expect(() => rostered({})).toThrow(/availability/);
  });

  // f1 (formal review): the card treats teamName as optional ("Rostered by"
  // renders only when it is set) and PlayerManagement already opens this
  // context with no teamName - a missing one is an accepted shape.
  it('accepts an availability with no teamName', () => {
    const availability = {};
    expect(rostered({ availability })).toEqual({ kind: 'rostered', availability });
  });

  it('rejects a present, non-string teamName', () => {
    expect(() => rostered({ availability: { teamName: 42 } })).toThrow(/teamName/);
  });

  // #1515 (T19): PlayerManagement's own prev/next.
  it('carries an optional playerIds/onNavigate pair', () => {
    const onNavigate = noop;
    const context = rostered({ availability: {}, playerIds: [1, 2], onNavigate });
    expect(context.playerIds).toEqual([1, 2]);
    expect(context.onNavigate).toBe(onNavigate);
  });

  // Formal review f1: the Watch toggle's refresh, restored for
  // PlayerManagement's rostered open (AC4).
  it('carries an optional onActionDone (the Watch refresh)', () => {
    const onActionDone = noop;
    expect(rostered({ availability: {}, onActionDone }).onActionDone).toBe(onActionDone);
  });
});

// #3330: the commissioner's Roster lock rides in the context so the card can disable its roster actions.
describe('transactionsLocked: the commissioner Roster lock on the managed, free-agent and waivers contexts (#3330)', () => {
  const availability = { rosterCount: 10, rosterCapacity: 16 };
  const handlers = { managed: true, onSwap: noop, onRequestDrop: noop, canDropEntry: noop, entries: [] };

  it('freeAgent carries the lock as true when built with it, and false when built without it', () => {
    expect(freeAgent({ availability, roster: [], transactionsLocked: true }).transactionsLocked).toBe(true);
    expect(freeAgent({ availability, roster: [] }).transactionsLocked).toBe(false);
  });

  it('waivers carries the lock as true when built with it, and false when built without it', () => {
    const waiverAvailability = { waiverPriority: 3 };
    expect(waivers({ availability: waiverAvailability, roster: [], transactionsLocked: true }).transactionsLocked).toBe(true);
    expect(waivers({ availability: waiverAvailability, roster: [] }).transactionsLocked).toBe(false);
  });

  it('a managed my_team carries the lock as true when built with it, and false when built without it', () => {
    expect(myTeam({ ...handlers, transactionsLocked: true }).transactionsLocked).toBe(true);
    expect(myTeam(handlers).transactionsLocked).toBe(false);
  });
});

describe('draft: the Draft room context (#1313, not an Availability state)', () => {
  it('accepts the room pool-row facts and its queue handler', () => {
    const onQueue = noop;
    const context = draft({ adp: 12.3, queued: true, onQueue });
    expect(context).toEqual({
      kind: 'draft',
      draftedBy: null,
      adp: 12.3,
      canDraft: false,
      draftUnavailableReason: null,
      queued: true,
      onDraft: undefined,
      onQueue,
    });
  });

  it('rejects a missing onQueue', () => {
    expect(() => draft({})).toThrow(/onQueue/);
  });

  it('canDraft: true rejects a missing onDraft', () => {
    expect(() => draft({ canDraft: true, onQueue: noop })).toThrow(/onDraft/);
  });

  // #1515 (T19): DraftBoard's own prev/next over the available-players list.
  it('carries an optional playerIds/onNavigate pair', () => {
    const onNavigate = noop;
    const context = draft({ onQueue: noop, playerIds: [1, 2], onNavigate });
    expect(context.playerIds).toEqual([1, 2]);
    expect(context.onNavigate).toBe(onNavigate);
  });
});

describe('fromCard: defers kind to the /card payload (#1311, ADR 0040 ruling c)', () => {
  it('carries no kind of its own', () => {
    expect(fromCard()).toEqual({ kind: null, fromCard: true });
  });

  // #1515 (T19): the public profile's "In your leagues" line has its own
  // availability fact (its own /in-your-leagues payload) even though it
  // still defers `kind` to the fetched card.
  it('carries an optional availability fact', () => {
    const availability = { teamName: 'The Waterboys' };
    expect(fromCard({ availability })).toEqual({ kind: null, fromCard: true, availability });
  });
});
