const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const directory = path.join(__dirname, '..', 'build', 'static', 'js');
// 192 KiB gzip of initial JavaScript: CI measured 189.41 at 43818a43, after the device copy
// (ADR 0074, #3634) put about 1.6 KiB on the boot path. The copy store, the request wait and the
// session mark all run before the first paint, so none of it can load on demand.
// It was 189 while Netlify's production build measured 187.11 at b7b6e095
// (#3494). CI now builds with the production variables (ci.yml test-build), so this figure and
// CI's agree; before that CI built without a Sentry DSN and read about 1.2 KiB low.
// It was 187 while CI measured 185.15 on react-router 7.18.7, which
// added 7.6 KiB over 6.30.6 (#3133; no 6.x release patches its advisories, and v7 ships as one
// chunk that tree-shakes less). It measured 177.4 since Sentry went to a lazy chunk
// (@sentry/react 11.17, #3111). The build measured 182.0 after axios 1.21.1, which alone added
// 2.65 KiB (#2969). It was 176.4 after the landing-page perf split #2257, down from 249; routes,
// the public tree and the signed-in Nav pieces load on demand; the discard dialog stays static.
// Keep ~2 KiB of headroom over what the build measures (see #63).
const budgetKb = Number(process.env.INITIAL_JS_BUDGET_KB || 192);

if (!fs.existsSync(directory)) {
  throw new Error('build/static/js does not exist; run npm run build first');
}

const entryFiles = fs.readdirSync(directory)
  .filter((name) => /^main\..+\.js$/.test(name) && !name.endsWith('.map'));
if (entryFiles.length !== 1) throw new Error(`expected one main bundle, found ${entryFiles.length}`);

const file = path.join(directory, entryFiles[0]);
const gzipKb = zlib.gzipSync(fs.readFileSync(file)).length / 1024;
console.log(`Initial JavaScript: ${gzipKb.toFixed(2)} KiB gzip (budget ${budgetKb} KiB)`);
if (gzipKb > budgetKb) {
  throw new Error(`initial JavaScript exceeds budget by ${(gzipKb - budgetKb).toFixed(2)} KiB`);
}
