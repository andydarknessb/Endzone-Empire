// Playoff look mock: Game Center and Matchup (league canvas fixtures) with the snow game layered on.
// node build.js  ->  page.html (an Artifact page: no doctype, head or body of its own).
const fs = require('fs');
const path = require('path');
const cap = require('./capture.js');
const k = require('../league/league-kit-gc');

// ---- tokens: the canvas kit's, plus the two this look proposes ----
const EXTRA = {
  dark: { snow: '#f4f4f8', trophy: '#f0b429' },
  light: { snow: '#ffffff', trophy: '#f0b429' },
};
const vars = mode => Object.entries({ ...k.TOKENS[mode], ...EXTRA[mode] }).map(([n, v]) => `--t-${n}:${v}`).join(';');

// ---- pixel tiles: shared with the app's tiles.css ----
const { TILE, CAP } = require('./tiles');

// ---- pictograms (the production PICTO grammar: 96x48 on a 2px grid) ----
const H = (x1, x2, y) => `M${x1} ${y}h${x2 - x1}v2h${x1 - x2}z`;
const V = (x, y1, y2) => `M${x} ${y1}h2v${y2 - y1}h-2z`;
const dashV = (x, y1, y2) => { let d = ''; for (let y = y1; y < y2; y += 8) d += V(x, y, Math.min(y + 4, y2)); return d; };
const box = (x, y, w, h) => H(x, x + w, y) + H(x, x + w, y + h - 2) + V(x, y, y + h) + V(x + w - 2, y, y + h);
const PICTO = {
  bracket: box(6, 8, 22, 12) + box(6, 36, 22, 12) + H(28, 40, 14) + H(28, 40, 42) + dashV(40, 14, 28) + H(40, 52, 28) + box(52, 22, 22, 12),
  trophy: H(30, 66, 6) + V(30, 6, 22) + V(64, 6, 22) + H(30, 66, 20) + H(22, 30, 8) + V(22, 8, 16) + H(22, 30, 14) + H(66, 74, 8) + V(72, 8, 16) + H(66, 74, 14) + V(46, 22, 32) + H(38, 58, 32) + H(34, 62, 38) + V(34, 38, 42) + V(60, 38, 42) + H(34, 62, 40),
};
const picto = kind => `<svg viewBox="0 0 96 48" aria-hidden="true" shape-rendering="crispEdges"><path d="${PICTO[kind]}" fill="currentColor"/></svg>`;

// ---- boards ----
const DOUBLE = ['hero-h', 'sb-h', 'st-h', 'bn-h'];
function prep(html, { matchup }) {
  html = html.replace(/Week 7/g, 'Week 16');
  if (matchup) html = html.replace('</h1>', '</h1>' + k.chip('Playoff'));
  html = html.replace(/<main style="/, '<main class="col" style="position: relative; z-index: 1; ');
  html = html.replace(/<section aria-labelledby="(hero-h|sb-h|lm-h|st-h|sf-h|bn-h|wg-h)"/g, (m, id) =>
    `<section class="snow-cap ${DOUBLE.includes(id) ? 'cap6' : 'cap2'}${id === 'hero-h' || id === 'sb-h' ? ' board-hero' : ''}" aria-labelledby="${id}"`);
  html = html.replace(/(<main[^>]*>)/, '$1\n<!--BAND-->');
  return html.replace(/\{\{t\.(\w+)\}\}/g, 'var(--t-$1)');
}
const BOARDS = {
  'gc-desktop': prep(cap.GameCenter, {}), 'gc-phone': prep(cap.GameCenterPhone, {}),
  'matchup-desktop': prep(cap.Matchup, { matchup: true }), 'matchup-phone': prep(cap.MatchupPhone, { matchup: true }),
};
const templates = Object.entries(BOARDS).map(([id, html]) => `<template id="b-${id}">${html}</template>`).join('\n');

const css = fs.readFileSync(path.join(__dirname, 'page.css'), 'utf8')
  .replace('/*DARK*/', vars('dark')).replace('/*LIGHT*/', vars('light'))
  .replace(/TILE\((\w+)\)/g, (_, n) => TILE[n]).replace('CAP(fill)', CAP.fill).replace('CAP(edge)', CAP.edge);
const js = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8')
  .replace('{/*PICTO*/}', JSON.stringify({ bracket: picto('bracket'), trophy: picto('trophy') }));
const body = fs.readFileSync(path.join(__dirname, 'page.body.html'), 'utf8');

const out = `<title>Playoff Snow Game</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&family=Press+Start+2P&display=swap">
<style>
${css}
</style>
${body}
${templates}
<script>
${js}
</script>
`;
fs.writeFileSync(path.join(__dirname, 'page.html'), out);
console.log('page.html', (out.length / 1024).toFixed(0) + ' KB');
