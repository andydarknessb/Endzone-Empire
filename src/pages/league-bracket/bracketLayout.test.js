import { layoutBracket, pathOf, ROW_PX } from './bracketLayout';

const game = (matchupId, homeTeamId, awayTeamId, advancedTeamId = null) => ({
  matchupId, homeTeamId, awayTeamId, homeScore: 0, awayScore: 0, final: advancedTeamId != null, advancedTeamId,
});

// Six Teams, seeds 1 and 2 bye. Round one: 3v6 and 4v5. Round two: 1v6 and 2v5, not yet played. Round three open.
const SIX_TEAM_ROUNDS = [
  { round: 1, week: 4, games: [game(1, 3, 6, 6), game(2, 4, 5, 5)], byeTeamIds: [1, 2] },
  { round: 2, week: 5, games: [game(3, 1, 6), game(4, 2, 5)], byeTeamIds: [] },
  { round: 3, week: 6, games: [], byeTeamIds: [] },
];

const byKey = (layout) => Object.fromEntries(layout.nodes.map((node) => [node.key, node]));

test('pathOf lights a Team\'s boxes, the stub each carries into the box it feeds, and the join that box takes', () => {
  const layout = layoutBracket(SIX_TEAM_ROUNDS);
  const paths = pathOf(layout.nodes, new Set([6]));

  // Team 6 wins game 1 and plays game 3: game 1 carries its stub into game 3, which takes the join.
  expect(paths.get('g1')).toEqual({ box: true, out: true, join: false });
  expect(paths.get('g3')).toEqual({ box: true, out: false, join: true });
  // Game 2 and the byes of Teams 1 and 2 are off Team 6's path: Team 1's bye feeds game 3 but holds no Team 6 box.
  expect(paths.get('g2')).toEqual({ box: false, out: false, join: false });
  expect(paths.get('b1-2')).toEqual({ box: false, out: false, join: false });
  expect(paths.get('b1-1')).toEqual({ box: false, out: false, join: false });
});

test('the six-Team bracket takes four rows, and each game sits midway between the boxes that feed it', () => {
  const layout = layoutBracket(SIX_TEAM_ROUNDS);
  const nodes = byKey(layout);

  expect(layout.rows).toBe(4);
  expect(nodes['b1-1'].y).toBe(0);
  expect(nodes.g1.y).toBe(1);
  expect(nodes['b1-2'].y).toBe(2);
  expect(nodes.g2.y).toBe(3);
  expect(nodes.g3.y).toBe(0.5);
  expect(nodes.g4.y).toBe(2.5);
  expect(nodes['o3-0'].y).toBe(1.5);
});

test('a connector joins each box in round one to the round-two game it feeds, and only those', () => {
  const nodes = byKey(layoutBracket(SIX_TEAM_ROUNDS));

  expect(nodes['b1-1'].parentLinked).toBe(true);
  expect(nodes.g1.parentLinked).toBe(true);
  expect(nodes['b1-2'].parentLinked).toBe(true);
  expect(nodes.g2.parentLinked).toBe(true);
  // Round two feeds the open final: no connector, since the final is not a game yet.
  expect(nodes.g3.parentLinked).toBe(false);
  expect(nodes.g4.parentLinked).toBe(false);
});

test('a round-two game joins from its first box centre to its feeder centre, with the parent midway', () => {
  const nodes = byKey(layoutBracket(SIX_TEAM_ROUNDS));
  const g3 = nodes.g3;

  // g3 is centred between b1-1 (row 0) and g1 (row 1): one row apart, so its own centre is at the midpoint.
  expect(nodes['b1-1'].cy).toBe(ROW_PX / 2);
  expect(nodes.g1.cy).toBe(ROW_PX * 1.5);
  expect(g3.cy).toBe(ROW_PX);
  expect(g3.joinFrom).toBe(ROW_PX / 2);
  expect(g3.joinTo).toBe(ROW_PX * 1.5);
  expect(g3.cy).toBe((nodes['b1-1'].cy + nodes.g1.cy) / 2);
  expect(g3.height).toBe(100);
  expect(nodes['b1-1'].height).toBe(52);
});

test('a played final is linked from both round-two games into it', () => {
  const rounds = [
    SIX_TEAM_ROUNDS[0],
    { round: 2, week: 5, games: [game(3, 1, 6, 1), game(4, 2, 5, 5)], byeTeamIds: [] },
    { round: 3, week: 6, games: [game(5, 1, 5, 1)], byeTeamIds: [] },
  ];
  const nodes = byKey(layoutBracket(rounds));

  expect(nodes.g3.parentLinked).toBe(true);
  expect(nodes.g4.parentLinked).toBe(true);
  expect(nodes.g5.joinFrom).toBe(nodes.g3.cy);
  expect(nodes.g5.joinTo).toBe(nodes.g4.cy);
  expect(nodes.g5.cy).toBe((nodes.g3.cy + nodes.g4.cy) / 2);
});

test('an empty round after a played round is open slots, one per pair of boxes before it', () => {
  const rounds = [
    { round: 1, week: 4, games: [game(1, 1, 2, 1), game(2, 3, 4, 3)], byeTeamIds: [] },
    { round: 2, week: 5, games: [], byeTeamIds: [] },
    { round: 3, week: 6, games: [], byeTeamIds: [] },
  ];
  const layout = layoutBracket(rounds);
  const open = layout.nodes.filter((node) => node.kind === 'open');

  // Two played games leave one open slot in round two (the pair before it), and one in round three (the slot before it).
  expect(open.map((node) => node.key)).toEqual(['o2-0', 'o3-0']);
  expect(layout.rows).toBe(2);
  // Open slots are not boxes of a played game, so they draw no connectors.
  expect(open.every((node) => node.parentLinked === false)).toBe(true);
});

// Seeds 1..n for Teams 1..n, as the endpoint sends them.
const seedsOf = (n) => Array.from({ length: n }, (_, i) => ({ teamId: i + 1, seed: i + 1 }));
const expectYs = (nodes, ys) => Object.entries(ys).forEach(([key, y]) => expect([key, nodes[key].y]).toEqual([key, y]));

const SIX_TEAM_ROUND_ONE = [
  { round: 1, week: 4, games: [game(1, 3, 6), game(2, 4, 5)], byeTeamIds: [1, 2] },
  { round: 2, week: 5, games: [], byeTeamIds: [] },
  { round: 3, week: 6, games: [], byeTeamIds: [] },
];

test('six Teams, round one only: open slots sit over the pairs that meet when every favourite wins', () => {
  const nodes = byKey(layoutBracket(SIX_TEAM_ROUND_ONE, seedsOf(6)));

  expectYs(nodes, {
    'b1-1': 0, g2: 1, 'b1-2': 2, g1: 3, 'o2-0': 0.5, 'o2-1': 2.5, 'o3-0': 1.5,
  });
});

test('twelve Teams, round one only: each open round pairs the boxes in seed order', () => {
  const rounds = [
    { round: 1, week: 4, games: [game(1, 5, 12), game(2, 6, 11), game(3, 7, 10), game(4, 8, 9)], byeTeamIds: [1, 2, 3, 4] },
    { round: 2, week: 5, games: [], byeTeamIds: [] },
    { round: 3, week: 6, games: [], byeTeamIds: [] },
    { round: 4, week: 7, games: [], byeTeamIds: [] },
  ];
  const nodes = byKey(layoutBracket(rounds, seedsOf(12)));

  expectYs(nodes, {
    'b1-1': 0, g4: 1, 'b1-4': 2, g1: 3, 'b1-2': 4, g3: 5, 'b1-3': 6, g2: 7,
    'o2-0': 0.5, 'o2-1': 2.5, 'o2-2': 4.5, 'o2-3': 6.5, 'o3-0': 1.5, 'o3-1': 5.5, 'o4-0': 3.5,
  });
});

test('twelve Teams, round one final and round two created: round two\'s open slots pair the boxes in seed order', () => {
  const rounds = [
    { round: 1, week: 4, games: [game(1, 5, 12, 5), game(2, 6, 11, 6), game(3, 7, 10, 7), game(4, 8, 9, 8)], byeTeamIds: [1, 2, 3, 4] },
    { round: 2, week: 5, games: [game(5, 1, 8), game(6, 2, 7), game(7, 3, 6), game(8, 4, 5)], byeTeamIds: [] },
    { round: 3, week: 6, games: [], byeTeamIds: [] },
    { round: 4, week: 7, games: [], byeTeamIds: [] },
  ];
  const nodes = byKey(layoutBracket(rounds, seedsOf(12)));

  expectYs(nodes, {
    'b1-1': 0, g4: 1, 'b1-4': 2, g1: 3, 'b1-2': 4, g3: 5, 'b1-3': 6, g2: 7,
    g5: 0.5, g8: 2.5, g6: 4.5, g7: 6.5, 'o3-0': 1.5, 'o3-1': 5.5, 'o4-0': 3.5,
  });
});

test('six Teams, round one final and round two created: round one keeps the rows it had with round two open', () => {
  const rounds = [
    { round: 1, week: 4, games: [game(1, 3, 6, 3), game(2, 4, 5, 4)], byeTeamIds: [1, 2] },
    { round: 2, week: 5, games: [game(3, 1, 4), game(4, 2, 3)], byeTeamIds: [] },
    { round: 3, week: 6, games: [], byeTeamIds: [] },
  ];
  const before = byKey(layoutBracket(SIX_TEAM_ROUND_ONE, seedsOf(6)));
  const nodes = byKey(layoutBracket(rounds, seedsOf(6)));

  expectYs(nodes, {
    'b1-1': before['b1-1'].y, g2: before.g2.y, 'b1-2': before['b1-2'].y, g1: before.g1.y, g3: 0.5, g4: 2.5, 'o3-0': 1.5,
  });
});

test('without a seed for every Team in the frontier, open slots keep the games-then-byes order', () => {
  const rows = { g1: 0, g2: 1, 'b1-1': 2, 'b1-2': 3 };

  expectYs(byKey(layoutBracket(SIX_TEAM_ROUND_ONE)), rows);
  expectYs(byKey(layoutBracket(SIX_TEAM_ROUND_ONE, seedsOf(6).filter((s) => s.teamId !== 6))), rows);
});

test('a frontier that is not a power of two keeps the games-then-byes order, even with every Team seeded', () => {
  const rounds = [
    { round: 1, week: 4, games: [game(1, 3, 6), game(2, 4, 5)], byeTeamIds: [1] },
    { round: 2, week: 5, games: [], byeTeamIds: [] },
  ];

  expectYs(byKey(layoutBracket(rounds, seedsOf(6))), { g1: 0, g2: 1, 'b1-1': 2 });
});
