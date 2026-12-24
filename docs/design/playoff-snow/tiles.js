// The playoff look's pixel tiles on a 2px grid, as SVG data URIs. They are CSS masks, so every colour stays a token.
// Seeded, so a rebuild draws the same snow. The mock (build.js) and the app (build-tiles.js) both read this module.
const rng = seed => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
const svg = (w, h, d) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' shape-rendering='crispEdges'><path d='${d}'/></svg>`)}")`;
const sq = (x, y, s) => `M${x} ${y}h${s}v${s}h-${s}z`;
const plus = (x, y) => `M${x + 2} ${y}h2v2h2v2h-2v2h-2v-2h-2v-2h2z`;
function flakes(w, h, n, size, seed) {
  const r = rng(seed);
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * (w - 6) / 2) * 2, y = Math.floor(r() * (h - 6) / 2) * 2;
    d += size === 'plus' ? plus(x, y) : sq(x, y, size);
  }
  return svg(w, h, d);
}
// A drift: stepped plateaus 6 to 20px wide, pulled back toward the middle; the edge tile is the same shape grown by one pixel all round.
function drift(w, maxH, seed) {
  const r = rng(seed), n = w / 2, hs = [];
  let h = 6;
  while (hs.length < n) {
    const run = 3 + Math.floor(r() * 8);
    for (let i = 0; i < run && hs.length < n; i++) hs.push(h);
    const step = r() < 0.5 ? 2 : 4;
    h = Math.max(2, Math.min(maxH, h + (r() < (h - 2) / (maxH - 2) ? -step : step)));
  }
  const H = maxH, at = i => hs[(i + n) % n];
  const fill = svg(w, H, hs.map((c, i) => `M${i * 2} ${H - c}h2v${c}h-2z`).join(''));
  const edge = svg(w, H + 2, hs.map((c, i) => { const e = Math.max(at(i - 1), c, at(i + 1)) + 2; return `M${i * 2} ${H + 2 - e}h2v${e}h-2z`; }).join(''));
  return { fill, edge };
}
// Fireworks: four stepped frames on a 64px cell, then nothing.
function burst() {
  const C = 32, ring = (f, rad, dirs, s, skip = 0) => {
    let d = '';
    for (let i = 0; i < dirs; i++) {
      if (skip && i % skip) continue;
      const a = (i / dirs) * Math.PI * 2;
      const x = Math.round((C + Math.cos(a) * rad - s / 2) / 2) * 2, y = Math.round((C + Math.sin(a) * rad - s / 2) / 2) * 2;
      d += sq(f * 64 + x, y, s);
    }
    return d;
  };
  const d = sq(28, 28, 8) + ring(0, 8, 8, 2)
    + ring(1, 14, 8, 4) + ring(1, 8, 8, 2)
    + ring(2, 22, 16, 4) + ring(2, 14, 8, 2)
    + ring(3, 28, 16, 2) + ring(3, 22, 16, 2, 2);
  return svg(320, 64, d);
}
const TILE = {
  far: flakes(100, 400, 14, 2, 11), mid: flakes(180, 720, 26, 4, 23), near: flakes(240, 960, 16, 'plus', 37), gold: flakes(200, 800, 12, 4, 53),
  bFar: flakes(80, 160, 14, 2, 61), bMid: flakes(120, 240, 14, 4, 67), bNear: flakes(160, 320, 9, 'plus', 71), bGold: flakes(120, 240, 7, 4, 79),
  puff: flakes(96, 12, 10, 4, 83), burst: burst(),
  // From md up the ground is wide enough to show a tile repeating, so it draws wider tiles at the same density.
  farWide: flakes(260, 400, 36, 2, 12), midWide: flakes(380, 720, 55, 4, 24), nearWide: flakes(500, 960, 33, 'plus', 38), goldWide: flakes(440, 800, 26, 4, 54),
};
const CAP = drift(192, 12, 97);

module.exports = { TILE, CAP };
