import { layoutBracket, ROW_PX } from './bracketLayout';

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
