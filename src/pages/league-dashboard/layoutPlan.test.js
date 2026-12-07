import { layoutPlan } from './layoutPlan';

// The facts DashboardBody branches on. Defaults: an in-season fantasy league with Your move on top.
const facts = (overrides = {}) => ({
  pickemOnly: false,
  gameDay: false,
  complete: false,
  seasonLive: true,
  draftDay: false,
  yourMoveOnTop: true,
  pagesUnderHero: false,
  ...overrides,
});

const keys = (plan) => plan.slots.map((slot) => slot.key);
const shown = (plan) => plan.slots.filter((slot) => slot.show).map((slot) => slot.key);

// Each row: the facts, where Your move sits, and the keys that show, in order.
test.each([
  [
    'default body, in season',
    facts(),
    'top',
    ['your-move', 'league-pages', 'hero', 'strip', 'recap', 'around', 'main', 'playbook', 'trophies'],
  ],
  [
    'default body, pre-draft with a draft date',
    facts({ seasonLive: false, draftDay: true }),
    'top',
    ['your-move', 'draft-day', 'hero', 'strip', 'recap', 'around', 'main', 'playbook', 'trophies'],
  ],
  [
    'default body, complete season',
    facts({ complete: true, seasonLive: false }),
    'top',
    ['your-move', 'trophies', 'strip', 'recap', 'main', 'playbook'],
  ],
  [
    'default body, nothing due: Your move is absent and the League pages row leads',
    facts({ yourMoveOnTop: false }),
    'top',
    ['league-pages', 'hero', 'strip', 'recap', 'around', 'main', 'playbook', 'trophies'],
  ],
  [
    'game day, Your move on top, League pages above the hero',
    facts({ gameDay: true, yourMoveOnTop: true }),
    'top',
    ['your-move', 'league-pages', 'hero', 'strip', 'recap', 'around', 'main', 'playbook', 'trophies'],
  ],
  [
    'game day, Your move in the hero, League pages under it',
    facts({ gameDay: true, yourMoveOnTop: false, pagesUnderHero: true }),
    'hero',
    ['hero', 'league-pages-hero', 'strip', 'recap', 'around', 'main', 'playbook', 'trophies'],
  ],
  [
    "pick'em-only: Your move, the pool standings, the strip, the Playbook and the trophy case",
    facts({ pickemOnly: true, seasonLive: true }),
    'top',
    ['your-move', 'pickem-standings', 'strip', 'playbook', 'trophies'],
  ],
  [
    "pick'em-only with nothing due: no Your move",
    facts({ pickemOnly: true, seasonLive: true, yourMoveOnTop: false }),
    'top',
    ['pickem-standings', 'strip', 'playbook', 'trophies'],
  ],
])('%s', (_name, input, yourMove, expected) => {
  const plan = layoutPlan(input);
  expect(plan.yourMove).toBe(yourMove);
  expect(shown(plan)).toEqual(expected);
});

test('game day: the hero keeps one index whether the League pages row is above it or under it', () => {
  const above = keys(layoutPlan(facts({ gameDay: true, yourMoveOnTop: true, pagesUnderHero: false })));
  const under = keys(layoutPlan(facts({ gameDay: true, yourMoveOnTop: false, pagesUnderHero: true })));
  expect(above.indexOf('hero')).toBeGreaterThan(-1);
  expect(under.indexOf('hero')).toBe(above.indexOf('hero'));
});

test('a complete season in the default body puts trophies before hero', () => {
  const order = keys(layoutPlan(facts({ complete: true, seasonLive: false })));
  expect(order.indexOf('trophies')).toBeLessThan(order.indexOf('hero'));
  expect(shown(layoutPlan(facts({ complete: true, seasonLive: false })))).not.toContain('hero');
});

test("pick'em-only returns neither hero nor main", () => {
  const order = keys(layoutPlan(facts({ pickemOnly: true, seasonLive: true })));
  expect(order).not.toContain('hero');
  expect(order).not.toContain('main');
});
