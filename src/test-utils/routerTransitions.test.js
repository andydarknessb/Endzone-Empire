import fs from 'fs';
import path from 'path';

// Production routers turn react-router 7's transitions off (App.jsx, PublicApp.jsx). A router a
// test mounts must do the same, or the suite stops modelling production.
const SRC = path.join(__dirname, '..');
// Kept on transitions on purpose: see the comment in the file.
const ALLOWED = new Set(['components/public/pages/ArticlePage.navigation.test.jsx']);
const IS_TEST_FILE = /(\.(test|spec)\.[jt]sx?$)|(^test-utils[\\/])/;
const ROUTER_TAG = /<(?:Memory|Hash|Browser)Router\b(?:=>|[^>])*>/g;

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

test('every router a test mounts sets useTransitions={false}', () => {
  const offenders = filesUnder(SRC)
    .map((file) => path.relative(SRC, file).split(path.sep).join('/'))
    .filter((rel) => IS_TEST_FILE.test(rel) && !ALLOWED.has(rel) && rel !== 'test-utils/routerTransitions.test.js')
    .flatMap((rel) => (fs.readFileSync(path.join(SRC, rel), 'utf8').match(ROUTER_TAG) || [])
      .filter((tag) => !tag.includes('useTransitions={false}'))
      .map((tag) => `${rel}: ${tag.replace(/\s+/g, ' ')}`));
  expect(offenders).toEqual([]);
});
