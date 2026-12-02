import fs from 'fs';
import path from 'path';

// Production routers turn react-router 7's transitions off (App.jsx, PublicApp.jsx). A router a
// test mounts must do the same, or the suite stops modelling production.
const SRC = path.join(__dirname, '..');
const PRODUCTION = ['components/App/App.jsx', 'components/public/PublicApp.jsx'];
// Kept on transitions on purpose: see the comment at the top of the file.
const ALLOWED = new Set(['components/public/pages/ArticlePage.navigation.test.jsx']);
const IS_TEST_FILE = /(\.(test|spec)\.[jt]sx?$)|((^|\/)__tests__\/)|(^test-utils\/)/;
const CHECKS = [
  {
    find: /<(?:Memory|Hash|Browser)Router\b(?:=>|[^>])*>/g,
    bad: (tag) => !tag.includes('useTransitions={false}'),
    fix: 'add useTransitions={false}',
  },
  {
    // A bare router passed as a render wrapper cannot carry the prop.
    find: /wrapper:\s*(?:Memory|Hash|Browser)Router\b/g,
    bad: () => true,
    fix: 'wrap children in a router tag that sets useTransitions={false}',
  },
  {
    // An alias or a data router mounts a router the first check cannot see.
    find: /\b(?:Memory|Hash|Browser)Router\s+as\s+\w+|\bcreate(?:Memory|Hash|Browser)Router\b|<Router(?:Provider)\b/g,
    bad: () => true,
    fix: 'mount MemoryRouter, HashRouter or BrowserRouter under its own name',
  },
];

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name); // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal -- readdir dirent names cannot contain path separators
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

test('routers in tests and both production routers set useTransitions={false}', () => {
  let routers = 0;
  const offenders = [];
  const production = [];
  filesUnder(SRC).forEach((file) => {
    const rel = path.relative(SRC, file).split(path.sep).join('/');
    const isProduction = PRODUCTION.includes(rel);
    if (!isProduction && (!IS_TEST_FILE.test(rel) || ALLOWED.has(rel))) return;
    const source = fs.readFileSync(file, 'utf8');
    if (isProduction) {
      if (/<\w*Router useTransitions=\{false\}>/.test(source)) production.push(rel);
      return;
    }
    CHECKS.forEach(({ find, bad, fix }) => {
      [...source.matchAll(find)].forEach((match) => {
        routers += 1;
        if (!bad(match[0])) return;
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line}: ${match[0].replace(/\s+/g, ' ')} (${fix}, or allowlist the file with a reason)`);
      });
    });
  });
  // The scan found routers at all: a dead walk or pattern would otherwise read as clean.
  expect(routers).toBeGreaterThan(0);
  expect(offenders).toEqual([]);
  expect(production.sort()).toEqual(PRODUCTION);
});
