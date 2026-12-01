// #3116: test:server must load the packages Render ships. Render builds the API
// into server/node_modules (npm ci --omit=dev --prefix server, render.yaml), and
// ci.yml installs that same tree before test:server. Every dependency declared
// in server/package.json has to resolve from a file under server/ into
// server/node_modules; if the install step is dropped, the bare require falls
// back to the root tree and this fails by package name. Outside CI it skips.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');

const SERVER_DIR = path.join(__dirname, '..');
const SERVER_NODE_MODULES = path.join(SERVER_DIR, 'node_modules');
const manifest = path.join(SERVER_DIR, 'package.json');
const { dependencies } = require(manifest);
const requireFromServer = createRequire(manifest);
const skip = process.env.CI ? false : 'set CI=true to check server/node_modules is the tree the server loads';

for (const name of Object.keys(dependencies)) {
  test(`${name} resolves from server/ into server/node_modules`, { skip }, () => {
    const resolved = requireFromServer.resolve(name);
    const rel = path.relative(SERVER_NODE_MODULES, resolved);
    assert.ok(
      rel && !rel.startsWith('..') && !path.isAbsolute(rel),
      `${name} resolves to ${resolved}, outside server/node_modules`,
    );
  });
}
