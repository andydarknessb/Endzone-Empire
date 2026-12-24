// Runs the league canvas board builders with page/write/notes stubbed, and returns each board's body markup.
const path = require('path');
const dir = path.join(__dirname, '../league');
const cap = {};
for (const kit of ['league-kit-gc', 'league-kit-matchup']) {
  const k = require(path.join(dir, kit));
  k.page = ({ body }) => body;
  k.write = (out, file, html) => { cap[file.replace('.dc.html', '')] = html; };
  k.notes = () => '';
  k.stickyBar = () => '';
}
const log = console.log; console.log = () => {};
process.argv[2] = '.';
for (const b of ['build-league-gamecenter', 'build-league-gamecenter-phone', 'build-league-matchup', 'build-league-matchup-phone']) require(path.join(dir, b));
console.log = log;
module.exports = cap;
if (require.main === module) {
  for (const [name, html] of Object.entries(cap)) {
    log(name, html.length, 'bytes');
    log('  non-style token attrs:', [...new Set([...html.matchAll(/ (\w[\w-]*)="\{\{t\.\w+\}\}"/g)].map(m => m[1]))].join(','));
    log('  tokens:', [...new Set([...html.matchAll(/\{\{t\.(\w+)\}\}/g)].map(m => m[1]))].join(','));
    log('  sections:', [...html.matchAll(/<(section|main|nav|aside)[^>]*aria-label(?:ledby)?="([^"]+)"/g)].map(m => m[1] + ':' + m[2]).join(' | '));
  }
}
