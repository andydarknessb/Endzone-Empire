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
