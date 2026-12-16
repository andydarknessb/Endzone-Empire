// The Bracket screen's geometry (spec #3417, ticket 2/4). Every game and every bye is a node. A node's children
// are the boxes of the earlier rounds that feed it: for each Team in it, the most recent earlier node holding that
// Team. Leaves take consecutive rows in tree order and every parent sits midway between its children, so a
// connector from a box meets the box it feeds at that box's centre. An unplayed round is open slots, each fed by
// the pair of nodes before it, so the drawing reads as one bracket.

// A row of a game is 48px (two of them and the 2px frame make a game box, 100px); the row spacing leaves a gap
// between the boxes of adjacent leaves.
export const ROW_PX = 112;
export const BOX_PX = { game: 100, bye: 52, open: 52 };

const isReal = (node) => node.kind !== 'open';

function latestBefore(nodes, round, teamId) {
  let found = null;
  nodes.forEach((other) => {
    if (other.round < round && other.teams.includes(teamId) && (!found || other.round > found.round)) found = other;
  });
  return found;
}

/**
 * Pure: the placed boxes of a bracket's rounds. Each node has a `cy` (its centre, px from the top of its round's
 * column) and a `height`. A node with `parentLinked` draws a connector into the next round; a node that is fed
 * by linked children has `joinFrom` and `joinTo`, the span its join line covers. `rows` is the column height in
 * rows (ROW_PX each).
 */
export function layoutBracket(rounds) {
  const nodes = [];
  rounds.forEach((round) => {
    round.games.forEach((game) => nodes.push({
      key: `g${game.matchupId}`, round: round.round, kind: 'game', game, teams: [game.homeTeamId, game.awayTeamId],
      children: [], parent: null,
    }));
    round.byeTeamIds.forEach((teamId) => nodes.push({
      key: `b${round.round}-${teamId}`, round: round.round, kind: 'bye', teamId, teams: [teamId], children: [], parent: null,
    }));
  });

  nodes.forEach((node) => {
    node.teams.forEach((teamId) => {
      const feeder = latestBefore(nodes, node.round, teamId);
      if (feeder && feeder.parent === null && !node.children.includes(feeder)) {
        node.children.push(feeder);
        feeder.parent = node;
      }
    });
  });

  // Each unplayed round after the last played one: its slots pair up the boxes before them.
  const open = [];
  let frontier = nodes.filter((node) => node.parent === null);
  rounds.forEach((round) => {
    if (round.games.length > 0 || round.byeTeamIds.length > 0) return;
    const slots = Array.from({ length: Math.max(1, Math.ceil(frontier.length / 2)) }, (_, i) => {
      const slot = {
        key: `o${round.round}-${i}`, round: round.round, kind: 'open', week: round.week, teams: [],
        children: frontier.slice(2 * i, 2 * i + 2), parent: null,
      };
      slot.children.forEach((child) => { child.parent = slot; });
      return slot;
    });
    open.push(...slots);
    frontier = slots;
  });

  const all = [...nodes, ...open];
  let row = 0;
  const place = (node) => {
    if (node.children.length === 0) {
      node.y = row;
      row += 1;
      return;
    }
    node.children.forEach(place);
    node.y = node.children.reduce((sum, child) => sum + child.y, 0) / node.children.length;
  };
  all.filter((node) => node.parent === null).forEach(place);

  all.forEach((node) => {
    node.cy = (node.y + 0.5) * ROW_PX;
    node.height = BOX_PX[node.kind];
    // A connector joins two boxes only when both are games or byes and the fed box is in the next round.
    node.parentLinked = node.parent !== null && isReal(node) && isReal(node.parent) && node.parent.round === node.round + 1;
  });
  all.forEach((node) => {
    const linked = node.children.filter((child) => child.parentLinked);
    node.joinFrom = null;
    node.joinTo = null;
    if (isReal(node) && linked.length > 0) {
      const ys = [node.cy, ...linked.map((child) => child.cy)];
      node.joinFrom = Math.min(...ys);
      node.joinTo = Math.max(...ys);
    }
  });

  return {
    rows: row,
    nodes: [...all].sort((a, b) => a.round - b.round || a.y - b.y),
  };
}

/**
 * Pure: which parts of the drawing lie on the paths of the given Teams (a Set of Team ids). `box` is a game or
 * bye holding one of them. `out` is the stub it carries into the box it feeds, and only when that box holds the
 * same Team: a Team's path runs through the box that advanced it, not through the box that eliminated it. `join` is
 * the line and stub that box takes from the boxes feeding it, lit when the box is on a path. Keyed by node key.
 */
export function pathOf(nodes, teamIds) {
  const paths = new Map();
  nodes.forEach((node) => {
    const box = node.teams.some((teamId) => teamIds.has(teamId));
    const out = node.parentLinked
      && node.teams.some((teamId) => teamIds.has(teamId) && node.parent.teams.includes(teamId));
    paths.set(node.key, { box, out, join: box && node.joinFrom != null });
  });
  return paths;
}
