let mockFailLoad = false;

jest.mock('@sentry/react', () => {
  if (mockFailLoad) throw new Error('chunk failed');
  return { init: jest.fn(), withScope: jest.fn(), captureException: jest.fn() };
});

const originalDsn = process.env.REACT_APP_SENTRY_DSN;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let Sentry;
let sentry;
let scope;

beforeEach(() => {
  jest.resetModules();
  Sentry = require('@sentry/react');
  scope = { setExtra: jest.fn() };
  Sentry.withScope.mockImplementation((callback) => callback(scope));
  sentry = require('./sentry');
});

afterEach(() => {
  if (originalDsn === undefined) delete process.env.REACT_APP_SENTRY_DSN;
  else process.env.REACT_APP_SENTRY_DSN = originalDsn;
});

test('without a DSN nothing is initialised or sent', async () => {
  delete process.env.REACT_APP_SENTRY_DSN;

  sentry.initializeSentry();
  sentry.captureBrowserError(new Error('x'));
  await flush();

  expect(Sentry.init).not.toHaveBeenCalled();
  expect(Sentry.captureException).not.toHaveBeenCalled();
});

test('with a DSN the SDK loads, initialises once and captures each error with its context', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';
  const error = new Error('boom');

  sentry.initializeSentry();
  sentry.captureBrowserError(error, { a: 1 });
  sentry.captureBrowserError(new Error('again'));
  await flush();

  expect(Sentry.init).toHaveBeenCalledTimes(1);
  expect(Sentry.init).toHaveBeenCalledWith(expect.objectContaining({
    dsn: 'https://key@example.ingest.sentry.io/1',
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: { allow: [] } },
  }));
  expect(scope.setExtra).toHaveBeenCalledWith('a', 1);
  expect(Sentry.captureException).toHaveBeenCalledTimes(2);
  expect(Sentry.captureException).toHaveBeenCalledWith(error);
});

test('the presenter token is redacted from breadcrumbs and events, and the hash route is kept (#3566)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const breadcrumbs = [
    { category: 'xhr', data: { url: '/api/draft/board/PLANTED-TOKEN/activity' } },
    { category: 'navigation', data: { from: '/', to: '/Present/PLANTED-TOKEN' } },
  ];
  const results = [
    ...breadcrumbs.map((breadcrumb) => options.beforeBreadcrumb(breadcrumb)),
    options.beforeSend({ request: { url: 'https://app.test/#/present/PLANTED-TOKEN' }, breadcrumbs }),
  ];

  const wire = JSON.stringify(results);
  expect(wire).not.toContain('PLANTED-TOKEN');
  expect(wire).toContain('/api/draft/board/:token/activity');
  expect(wire).toContain('#/present/:token');
});

test('a console breadcrumb the JSON round trip could not serialize keeps its text and the token stays redacted (#3594)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const circular = {};
  circular.self = circular;
  const results = [
    options.beforeBreadcrumb({ category: 'console', message: '/present/PLANTED-TOKEN', data: { url: '/api/draft/board/PLANTED-TOKEN/x', arguments: [circular, circular] } }),
    options.beforeBreadcrumb({ category: 'console', message: '/present/PLANTED-TOKEN', data: { url: '/api/draft/board/PLANTED-TOKEN/x', arguments: [10n] } }),
  ];

  for (const result of results) {
    expect(result).not.toBeNull();
    expect(result.data.url).toBe('/api/draft/board/:token/x');
    expect(result.message).toContain('/present/:token');
    expect(JSON.stringify(result)).not.toContain('PLANTED-TOKEN');
  }
  expect(results[0].data.arguments).toEqual([{ self: '[Circular]' }, { self: '[Circular]' }]);
  expect(results[1].data.arguments).toEqual(['10']);
});

test('console arguments are flattened to what they said: an Error keeps its text, a Map its tag, undefined stays undefined (#3594)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const error = new Error('boom /present/PLANTED-TOKEN');
  error.toJSON = () => ({ config: 'REQUEST-CONFIG' });
  const result = options.beforeBreadcrumb({
    category: 'console',
    data: { arguments: [error, new Map([[1, 2]]), undefined, 'see /present/PLANTED-TOKEN', new URL('https://app.test/present/PLANTED-TOKEN')] },
  });

  const args = result.data.arguments;
  expect(args).toHaveLength(5);
  expect(args[0]).toContain('boom');
  expect(args[0]).not.toContain('PLANTED-TOKEN');
  expect(args[1]).toBe('[object Map]');
  expect(args[2]).toBeUndefined();
  expect(args[3]).toContain('/present/:token');
  expect(args[4]).toContain('/present/:token');
  expect(JSON.stringify(result)).not.toContain('PLANTED-TOKEN');
});

test('a failed SDK load leaves reporting off and does not throw', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';
  mockFailLoad = true;
  try {
    jest.resetModules();
    const failing = require('./sentry');

    failing.initializeSentry();
    expect(() => failing.captureBrowserError(new Error('x'))).not.toThrow();
    await flush();
  } finally {
    mockFailLoad = false;
  }
});

test('presenter route keys are redacted too: top level, nested in an array, and on a null-prototype object (#3597)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const result = options.beforeBreadcrumb({
    category: 'navigation',
    data: {
      '/present/PLANTED-TOKEN': 1,
      list: [{ '/api/draft/board/PLANTED-TOKEN/x': 2 }],
      bare: Object.assign(Object.create(null), { '/present/PLANTED-TOKEN': 3 }),
    },
  });

  expect(JSON.stringify(result)).not.toContain('PLANTED-TOKEN');
  expect(result.data['/present/:token']).toBe(1);
  expect(result.data.list[0]['/api/draft/board/:token/x']).toBe(2);
  expect(result.data.bare['/present/:token']).toBe(3);
});

test('a symbol keeps its redacted description and a function its name, not the raw value (#3597)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const result = options.beforeBreadcrumb({
    data: { sym: Symbol('/present/PLANTED-TOKEN/x'), fn: function handler() {}, anon: [function () {}] },
  });

  expect(result.data.sym).toBe('Symbol(/present/:token/x)');
  expect(result.data.fn).toBe('[Function: handler]');
  expect(result.data.anon[0]).toBe('[Function: anonymous]');
});

test('a densely cross-linked graph is cut by a per-event budget, so the event still arrives in time (#3597)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const nodes = Array.from({ length: 11 }, () => ({}));
  nodes.forEach((node) => nodes.forEach((other, j) => { node[`k${j}`] = other; }));

  const started = Date.now();
  const result = options.beforeSend({ message: 'see /present/PLANTED-TOKEN', graph: nodes[0] });
  const elapsed = Date.now() - started;

  expect(elapsed).toBeLessThan(1000);
  expect(result).not.toBeNull();
  expect(result.message).toContain('/present/:token');
  expect(typeof result.graph).toBe('object');
  expect(typeof result.graph.k1).toBe('object');
  expect(JSON.stringify(result)).toContain('[Truncated]');
}, 30000);

test('a real-size event is not cut, and the budget is per event: three passes through one payload each keep their leaf (#3597)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  let chain = '/present/PLANTED-TOKEN';
  for (let i = 0; i < 25; i += 1) chain = { next: chain };
  const payload = { siblings: Array.from({ length: 5000 }, () => ({ v: 1 })), chain };
  const leafOf = (node) => {
    let n = node;
    while (typeof n === 'object') n = n.next;
    return n;
  };

  for (let pass = 0; pass < 3; pass += 1) {
    const result = options.beforeSend(payload);
    expect(JSON.stringify(result)).not.toContain('[Truncated]');
    expect(leafOf(result.chain)).toBe('/present/:token');
  }
});

test('a toJSON that returns its own object is cut as a cycle (#3597)', async () => {
  process.env.REACT_APP_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';

  sentry.initializeSentry();
  await flush();

  const options = Sentry.init.mock.calls[0][0];
  const self = { name: 'x' };
  self.toJSON = () => self;
  const result = options.beforeBreadcrumb({ category: 'console', data: { arg: self } });

  expect(result.data.arg).toBe('[Circular]');
});
