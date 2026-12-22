// Resolves to the SDK's capture functions once the chunk has loaded and initialised; undefined without a DSN.
let sentryReady;

// The presenter share token rides in /api/draft/board/<token> and /present/<token> (#3566). Same rule as the server's, case-insensitive.
const PRESENTER_TOKEN_IN_ROUTE = /(\/api\/draft\/board\/|\/present\/)[^/?#"\\\s]+/gi;
const redactPayload = (payload) => JSON.parse(JSON.stringify(payload).replace(PRESENTER_TOKEN_IN_ROUTE, '$1:token'));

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
      // allow: [] keeps path and hash-route segments (#/login) and filters each key=value (#3566).
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: { allow: [] } },
      beforeBreadcrumb: redactPayload,
      beforeSend: redactPayload,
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
