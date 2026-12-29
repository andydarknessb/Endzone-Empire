const { logger } = require('./logger');
const { redactPresenterToken } = require('./requestLog');
const { isPushServiceEndpoint } = require('./pushEndpoint');

// One pass over the serialized payload, so no field (URL, transaction, breadcrumb, span attribute) can miss the token (#3566).
const redactPayload = (payload) => JSON.parse(redactPresenterToken(JSON.stringify(payload)));

// A db span can carry text a user typed. Redis spans hold the whole command in
// db.query.text, and the rate-limit keys hold the client IP, a typed name and an email
// (#3718). A failed query, Postgres or Redis, copies the raw error into
// sentry.status.message, and a 22P02 or 22003 quotes the bound value (#3719): the
// field goes whole, not masked. The span keeps its name, status and timing.
const dropDbSpanText = (span) => {
  const attributes = span.attributes;
  if (attributes?.['db.system.name'] === 'redis') delete attributes['db.query.text'];
  if (attributes?.['db.system.name']) delete attributes['sentry.status.message'];
  return span;
};

// A push endpoint is a capability token and TheSportsDB's API key is a URL path segment (#3718):
// those requests make neither a span nor a breadcrumb. Every other outgoing request keeps both.
const SPORTSDB_BASE = 'https://www.thesportsdb.com/';
const isCredentialUrl = (url) => isPushServiceEndpoint(url) || url.startsWith(SPORTSDB_BASE);

let sentry = null;
let errorCount = 0;
let lastErrorAt = null;
let lastErrorMessage = null;

/**
 * Initialize Sentry from SENTRY_DSN. `injectedClient` is a dependency-injection
 * seam (default: the real `@sentry/node`): a test passes a Sentry-shaped double
 * so captureError's scope handling can be asserted without a live DSN. Passing
 * null (or omitting it) with no DSN set clears the client back to its resting
 * state.
 */
function initSentry(injectedClient) {
  if (!process.env.SENTRY_DSN) {
    // No DSN: Sentry is off. Honor an explicit reset so a test can tear its
    // injected client back down.
    if (injectedClient === null) sentry = null;
    return;
  }
  try {
    sentry = injectedClient || require('@sentry/node');
    sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV,
      release: process.env.RENDER_GIT_COMMIT || process.env.APP_RELEASE,
      // The SDK's default Express capture gates on >= 500 and would report a LeagueBusyError; the responder's captureError is the one report (ADR 0032, #3573).
      integrations: [
        require('@sentry/node').expressIntegration({ shouldHandleError: false }),
        require('@sentry/node').httpIntegration({ ignoreOutgoingRequests: isCredentialUrl }),
      ],
      // Every dataCollection default is on (#3558): bodies, cookies, headers, query values and the client IP all ship unless turned off here.
      // No key covers URL paths or the user agent on spans; the presenter token in a path is redacted by the hooks below (#3566).
      // genAI: @sentry/node 11.11 instruments @anthropic-ai/sdk 1.x and records prompt and reply text on gen_ai spans unless told not to.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        genAI: { inputs: false, outputs: false },
      },
      // Streamed spans (the default lifecycle) take beforeSendSpan; beforeSendTransaction never runs.
      beforeSend: redactPayload,
      beforeSendSpan: (span) => dropDbSpanText(redactPayload(span)),
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.05),
    });
  } catch (error) {
    logger.error({ err: error }, 'sentry initialization failed');
    sentry = null;
    if (process.env.NODE_ENV === 'production') throw error;
  }
}

/**
 * Report an error to Sentry with `context` as scope extras. `options.fingerprint`
 * (ruling 5, #768) sets an explicit Sentry grouping fingerprint when given - it
 * is additive, so every existing two-argument caller is unchanged and never
 * needs editing. #768's captures also pass pool counters through `context`
 * (ruling 4), which land as ordinary extras below.
 */
function captureError(error, context = {}, options = {}) {
  errorCount += 1;
  lastErrorAt = new Date().toISOString();
  lastErrorMessage = error?.message ? String(error.message).slice(0, 200) : null;
  if (!sentry || typeof sentry.captureException !== 'function') return;
  sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(context)) scope.setExtra(key, value);
    if (options.fingerprint && typeof scope.setFingerprint === 'function') {
      scope.setFingerprint(options.fingerprint);
    }
    sentry.captureException(error);
  });
}

/**
 * Report a message (not an error) to Sentry with `context` as scope extras. The
 * Live box source switch (#1184, ADR 0035) is a state change worth a breadcrumb
 * in the error tracker, not an exception; nothing pages on it. A no-op without
 * a DSN, and never counted in getErrorStats.
 */
function captureMessage(message, context = {}) {
  if (!sentry || typeof sentry.captureMessage !== 'function') return;
  const send = () => sentry.captureMessage(String(message));
  if (typeof sentry.withScope !== 'function') return send();
  return sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(context)) scope.setExtra(key, value);
    send();
  });
}

async function flushSentry(timeoutMs = 2000) {
  if (sentry && typeof sentry.flush === 'function') await sentry.flush(timeoutMs);
}

function getErrorStats() {
  return {
    sentryConfigured: Boolean(sentry),
    errorsSinceBoot: errorCount,
    lastErrorAt,
    lastErrorMessage,
  };
}

module.exports = {
  captureError,
  captureMessage,
  flushSentry,
  getErrorStats,
  initSentry,
};
