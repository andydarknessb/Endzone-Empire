// Loaded here, before any router is created, so a router that mounts this responder
// last forwards a rejected async handler to it (ADR 0032 amendment).
require('express-async-errors');
const { logger } = require('./logger');
const { captureError } = require('./sentry');
const { loggedPath } = require('./requestLog');
const { LeagueBusyError } = require('./leagueWrite');

// Postgres refuses an id past integer range (22003) or one that is not an
// integer at all (22P02): the caller sent that value, so it is a 400, not a fault.
const BAD_INPUT_SQLSTATES = new Set(['22003', '22P02']);
const FAULT_SENTENCE = 'Something went wrong. Try again.';

// A refusal is copy a manager reads, so its sentence is echoed. An error with a
// numeric statusCode below 500 is one, on purpose (#808): no instanceof DraftError,
// so any caller-caused error keeps its status. A LeagueBusyError (503) is one too
// (#3437). An error of 500 or above is an internal invariant and gets the generic sentence.
function isRefusal(error) {
  return !!error && ((typeof error.statusCode === 'number' && error.statusCode < 500) || error instanceof LeagueBusyError);
}

// A router that has answered mounts this responder last and calls next(err), so
// the same fault reaches it twice. Logged and reported once per error object.
const reportedFaults = new WeakSet();
function firstReport(err) {
  if (typeof err !== 'object' || err === null) return true;
  if (reportedFaults.has(err)) return false;
  reportedFaults.add(err);
  return true;
}

// The API's last error middleware (server.js mounts it after every route, and a
// converted router mounts it as its own last layer). The one writer of a failure answer.
function handleUnhandledError(err, req, res, next) {
  const refusal = isRefusal(err);
  if (!refusal && firstReport(err)) {
    const line = { err, requestId: req.id, method: req.method, path: loggedPath(req.originalUrl) };
    // A caller-caused 400 is a warning, not a fault: no error log, no Sentry event.
    if (BAD_INPUT_SQLSTATES.has(err.code)) logger.warn(line, 'bad input rejected');
    else {
      logger.error(line, 'unhandled request error');
      captureError(err, { requestId: req.id });
    }
  }
  if (res.headersSent) return next(err);
  if (refusal) {
    const envelope = err.code ? { code: err.code, message: err.message } : { error: err.message };
    return res.status(err.statusCode).json({ ...(err.extras || {}), ...envelope });
  }
  if (BAD_INPUT_SQLSTATES.has(err.code)) {
    return res.status(400).json({ code: 'INVALID_INPUT', message: 'Invalid input', requestId: req.id });
  }
  if (err.statusCode === 502 || err.statusCode === 503) {
    return res.status(err.statusCode).json({ code: err.code || 'INTERNAL_ERROR', message: err.message, requestId: req.id });
  }
  // A fault's code is an infra code (a Node errno, a SQLSTATE): it never reaches a client (ADR 0032, #3601).
  return res.status(500).json({ code: 'INTERNAL_ERROR', message: FAULT_SENTENCE, requestId: req.id });
}

module.exports = { handleUnhandledError, isRefusal };
