// Reads one HTTP failure response into a plain { message, code, status }.
//
// This is the transport-layer seam introduced by the expand step of #957
// (parent #942): a single place that understands the shapes the server uses
// to report a failure, so call sites stop reaching into `err.response.data`
// by hand and disagreeing about which key holds what. It has no dependencies:
// it imports neither the HTTP client, React, nor the notification layer, so it
// runs in every suite regardless of what that suite mocks. That is deliberate
// and is why the seam is here and not in apiClient's response interceptor: 64
// client test files (`git grep -lE "jest\.mock\(['\"][^'\"]*api/apiClient"` over
// src/**/*.test.{js,jsx}, re-counted rather than copied from the ticket) replace
// apiClient wholesale, so an interceptor there would execute in almost none of
// them and its behaviour could not be pinned by a test.
//
// The four design rules from #957, and how this reader meets each:
//
//   1. Discriminate on KEY PRESENCE, never on the shape of a string. There is
//      no regular expression here. A code may be a Postgres SQLSTATE ('23505')
//      or a Node network code ('ECONNREFUSED') as readily as an uppercase word,
//      so no pattern over the text could tell a code from a sentence; which KEY
//      a value arrived under is the only reliable signal.
//
//   2. Read the two envelopes the server emits (ADR 0032), told apart by the
//      presence of a `code` key alone:
//        { code: <code>, message: <sentence> }
//             a failure that carries a machine code. Other fields (`requestId`,
//             a route's own extras) may ride beside the two.
//        { error: <sentence> }
//             a codeless refusal: the sentence, and no code.
//      A call site must still treat an absent field as absent rather than as
//      proof of a shape.
//
//   3. Be total and supply no default copy. It never throws and always returns
//      for any input: a bare Error, a cancelled request, an HTML error page from
//      the edge, null, undefined. When the body carries no usable sentence, the
//      returned `message` is undefined, NOT a fabricated fallback: a sentence
//      shown to a manager lives under the copy rules that govern every other
//      sentence in the product, and the transport layer sits outside them, so
//      each call site writes its own fallback.
//
//   4. Take only strings from the body. Two routers spread extra objects into
//      the same envelope, so a field may hold an object or array; those are
//      treated as absent so an object placeholder can never reach a notification.
//
// Scope note for the call sites that will migrate onto this (the contract the
// next tickets read): this reads the HTTP *response* envelope only. A failure
// with no response (a cancel, a DNS or connection error) yields message and code
// undefined and status undefined; it does not surface axios's own `err.code`.
// The retired envelopes (ADR 0032, #3580). The server once also sent
// { error: <code>, message: <sentence> } and { error: <sentence>, code }. No
// route emits either now: the error responder (server/modules/errorHandler.js)
// writes every thrown failure in one of the two shapes above, pinned by its
// own tests, and scripts/envelopeConformance.js fails on a route that writes a
// retired shape as an object literal. So nothing here reads them: the first
// yields its `error` text as the message with no code, the second its code
// with no message.
export function readHttpFailure(err) {
  const response = err && typeof err === 'object' ? err.response : undefined;
  const status =
    response && typeof response.status === 'number' ? response.status : undefined;

  const body =
    response && response.data && typeof response.data === 'object'
      ? response.data
      : undefined;

  if (!body) {
    return { message: undefined, code: undefined, status };
  }

  // Rule 4: a field counts as present only when it is a string.
  const errorField = typeof body.error === 'string' ? body.error : undefined;
  const codeField = typeof body.code === 'string' ? body.code : undefined;
  const messageField = typeof body.message === 'string' ? body.message : undefined;

  let code;
  let message;

  if (codeField !== undefined) {
    // { code, message }: the code has its own key and the sentence rides in
    // `message`.
    code = codeField;
    message = messageField;
  } else {
    // { error }: the `error` field (or a lone `message`) is the sentence, and
    // there is no code.
    code = undefined;
    message = errorField !== undefined ? errorField : messageField;
  }

  return { message, code, status };
}
