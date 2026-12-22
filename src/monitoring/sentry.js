// Resolves to the SDK's capture functions once the chunk has loaded and initialised; undefined without a DSN.
let sentryReady;

export function initializeSentry() {
  const dsn = process.env.REACT_APP_SENTRY_DSN;
  if (!dsn) return;
  // shortcut: uncaught errors before this chunk loads go unreported, load the SDK eagerly if first-paint errors start to matter.
  // Naming the three functions lets webpack drop the rest of the SDK from the chunk.
  sentryReady = import('@sentry/react').then(({ init, withScope, captureException }) => {
    init({
      dsn,
      environment: process.env.REACT_APP_ENVIRONMENT || process.env.NODE_ENV,
      release: process.env.REACT_APP_RELEASE,
      // Every dataCollection default is on (#3558); the browser SDK would send cookies, headers, bodies and query values.
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      tracesSampleRate: Number(process.env.REACT_APP_SENTRY_TRACES_SAMPLE_RATE || 0.02),
    });
    return { withScope, captureException };
  });
  // A failed chunk load (offline, a stale tab after a deploy) turns reporting off; it must not surface as an unhandled rejection.
  sentryReady.catch(() => {});
}

export function captureBrowserError(error, context = {}) {
  sentryReady?.then(({ withScope, captureException }) => withScope((scope) => {
    Object.entries(context).forEach(([key, value]) => scope.setExtra(key, value));
    captureException(error);
  })).catch(() => {});
}
