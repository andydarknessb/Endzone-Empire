// One batched screenshot round of page.html: node shot.js <outDir>
const fs = require('fs');
const path = require('path');
const { chromium } = require('E:/endzone-empire/node_modules/playwright');
const out = path.resolve(process.argv[2] || 'shots');
fs.mkdirSync(out, { recursive: true });
const page = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
const doc = path.join(out, 'doc.html');
fs.writeFileSync(doc, `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}[hidden]{display:none!important}</style></head><body>${page}</body></html>`);

const SHOTS = [
  { name: 'gc-desktop-dark-semis', vw: 1560, clicks: ['c-size-desktop'] },
  { name: 'matchup-desktop-light-final', vw: 1560, clicks: ['c-size-desktop', 'c-page-matchup', 'c-theme-light', 'c-round-final'] },
  { name: 'gc-phone-dark-final', vw: 1560, clicks: ['c-size-phone', 'c-round-final'] },
  { name: 'matchup-phone-light-semis', vw: 1560, clicks: ['c-size-phone', 'c-page-matchup', 'c-theme-light'] },
];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  for (const s of SHOTS) {
    const p = await browser.newPage({ viewport: { width: s.vw, height: 1100 } });
    p.on('console', m => { if (m.type() === 'error') errors.push(s.name + ': ' + m.text()); });
    p.on('pageerror', e => errors.push(s.name + ': ' + e.message));
    await p.goto('file:///' + doc.replace(/\\/g, '/'));
    for (const id of s.clicks) await p.click('#' + id);
    await p.waitForTimeout(5600); // the drifts take 4.8s to build
    await p.locator('#device').screenshot({ path: path.join(out, s.name + '.png') });
    if (s.name === 'gc-phone-dark-final') {
      await p.click('#score');
      await p.waitForTimeout(450);
      await p.locator('#device').screenshot({ path: path.join(out, s.name + '-score.png') });
    }
    if (s.name === 'gc-desktop-dark-semis') {
      await p.screenshot({ path: path.join(out, 'whole-page-desktop.png'), fullPage: true });
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      console.log('desktop page overflow', JSON.stringify(o));
    }
    await p.close();
  }
  const m = await browser.newPage({ viewport: { width: 400, height: 860 } });
  await m.goto('file:///' + doc.replace(/\\/g, '/'));
  await m.waitForTimeout(5600);
  await m.screenshot({ path: path.join(out, 'whole-page-phone.png'), fullPage: true });
  console.log('phone page overflow', JSON.stringify(await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))));
  await browser.close();
  console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'no console errors');
})().catch(e => { console.error(e); process.exit(1); });
