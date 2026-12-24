# A refusal carries its code in a code field

Status: accepted (2026-09-07)

The server shipped more than one failure envelope. In one of them the field a
client reads as the human message was the machine code: `{ error: <code>,
message: <sentence> }`. Thirteen routes emitted it (the nine commissioner
mutations through one `handle()` helper, both coded refusals on
`POST /api/scoring/league/:id/correct-week`, and the shared lineup handler
behind `PUT` and `POST /api/team/lineup`). A commissioner performing a
legitimate action was shown the literal string `PICKEM_SEASON_RESULT_MISSING`
while the sentence written for her sat unread in a field nobody read. The rule
that a client branches on a code and never on message text was unimplementable
almost everywhere, because no module handed a caller a code.

`readHttpFailure` (#957, `src/lib/httpFailure.js`) fixed the reading half: one
pure module returns a message, a code and a status, discriminating on key
presence rather than on the shape of a string, and tolerating every envelope
the server emits. Tolerance is not convergence. This ADR records the writing
half.

We decide that a refusal carries its machine code in a `code` field of its own
and the sentence a person reads in `message`. A refusal with no code keeps
emitting `{ error: <sentence> }`; that shape carries no machine identifier, so
it is not part of this convergence and nothing about it changes. The thirteen
emitters above are converted, and each converted route has a route-level test
asserting all three of: the code arrives under `code`, the sentence arrives
under `message`, and `error` is absent. The third assertion is the load-bearing
one. Without it a route could emit the new key beside the old one and every
test would stay green while nothing had converged.

The convergence is shrink-only rather than a flag day. Emitters outside the
thirteen keep their shapes until their own island converges them, and
`scripts/envelopeConformance.js` counts them: it parses every `res.json(...)`
object literal under `server/` and compares the non-conforming ones against a
per-file, per-shape allowlist with counts. Growth fails. So does a stale entry
whose count no longer matches, because an entry left too high lets the
tolerance silently regrow to its old size. A scan that enumerates zero emitters
fails rather than passing vacuously, the rule ADR 0014 set for the harness
guard.

## The four-envelope tolerance

`readHttpFailure` tolerates four shapes, enumerated from the server on
2026-09-06:

- `{ error: <sentence> }`, the large codeless population.
- `{ error: <code>, message: <sentence> }`, the thirteen emitters this ADR
  converts. **Zero remain in the server after this change.** The reader keeps
  the arm for hand-written fixtures and for any caller still holding an old
  response.
- `{ code, message, requestId }`, the target, already emitted by the global
  express error handler, the `/api` 404 handler, the rate limiter, and the auth
  and user routes.
- `{ error: <sentence>, code }`, a code beside a sentence in the `error` field.
  Eight sites remain, all allowlisted: three on the Draft router, two on the
  league router, two on the pick'em router, one in the league-type middleware.

The tolerance is deliberately not a compatibility promise. It is a countdown
with a counter attached.

## When the reader's tolerance arm is deleted

The reader has one arm that exists only for the shapes this ADR is retiring:
the branch that treats `error` as the code when a `message` sibling is present,
and the branch that falls back to `error` for the sentence when a `code` key is
present. That code is deleted when all three of the following hold:

1. `scripts/envelopeConformance.js` reports zero non-conforming emitters and
   the allowlist is empty. The guard's own stale-entry rule makes an empty
   allowlist provable rather than assumed.
2. No test fixture in the tree hand-writes a retired envelope, except the ones
   deliberately kept to pin the tolerance itself. Those fixtures are the ones
   that go red on the deletion, which is how the deletion is verified rather
   than hoped.
3. One release has shipped with the guard at zero. A browser holding a cached
   client can read a response emitted before the deploy, and the reader is the
   only thing between that response and a toast.

Until all three hold, the arm stays. The condition is written here so the
answer is recorded rather than re-derived, and so the deletion is a decision
someone makes rather than one nobody dares to.

## Considered options

- **Emit `{ code, message }` and drop `error` (chosen).** The `error` key was
  the field the client showed as prose, so leaving it holding the code would
  have preserved the defect for any caller not yet reading through the reader.
  Every client call site reads through `readHttpFailure` as of #957 through
  #972, which is what made the drop safe rather than merely correct.
- **Emit the code in `code` and keep the sentence duplicated in `error`.**
  Rejected: it is indefinitely compatible, which is another way of saying the
  tolerance never shrinks. The guard would have counted zero violations while
  four envelopes were still on the wire.
- **Sweep every emitter in one pass.** Rejected, and out of scope in the parent
  spec: the remaining eight sites are spread across three islands whose copy
  and consumers are owned elsewhere, and a flag day across them would be a copy
  change wearing a refactor's clothes.
- **Guard the envelope by asserting on responses in the test suite instead of
  parsing the source.** Rejected: it can only see routes a test happens to
  drive, so a new non-conforming route with no test would pass. The allowlist
  has to be a property of the source to be a property of the server.
- **Line-keyed allowlist.** Rejected: line numbers churn on every unrelated
  edit, so the list would generate merge conflicts and would be updated by
  reflex rather than by decision.

## Consequences

- The live consumer of this envelope is the Manual Score Correction control in
  `CommissionerTools`, which locks itself on `CORRECTION_WINDOW_EXPIRED`. It
  reads the code through `readHttpFailure` (#972), so it locks on both the new
  and the retired envelope; its test drives both, and the retired row is a
  hand-written fixture that goes red when the tolerance arm is deleted.
- `npm run check:envelope-conformance` runs in the `guards` script. A new
  non-conforming emitter fails it by name and line.
- The `leagueId` and `season` fields the commissioner helper spreads beside a
  rollover integrity refusal are unaffected. Extra fields ride alongside the
  envelope; they are not part of it.

## Amendment (2026-12-22, spec #3561): one responder writes the failure answer

This ADR settled what a refusal looks like on the wire and left every route to
write it. At integration 6d7f7aff the sixteen router files under
`server/routes` hold 156 `catch` blocks. Most of them turn a thrown error into
a response by hand: an inline `if (error.statusCode)` line in 65 places (twenty
of them the second line of the pair named below), three per-router helpers (`handle` in the commissioner router, `fail` in the pick'em
router, `serviceErrorBody` in the league router), and a two-line pair pasted
into twenty handlers of the league, scoring, team, trades and waivers routers.
A new refusal code has to be taught to each router: `LEAGUE_BUSY` took four
tickets, #3437 to #3440. And a fault caught by a route's own catch block is
logged and answered 500 there, so it never reaches the error middleware
mounted after the routes, which is where a request's fault is reported to
Sentry. No router calls `captureError`.

We decide that the API's last error middleware, `handleUnhandledError` in
`server/modules/errorHandler.js`, is the one writer of a failure answer, and
that a route handler lets a thrown error reach it. `express-async-errors` is
already loaded, so a rejected async handler arrives there without a
`next(error)`.

- **A refusal** is an error whose `statusCode` is a number below 500, or a
  `LeagueBusyError` (503). This is the rule the Draft routes already apply
  (`isDraftRefusal` in `server/services/draft.service.js`), and the Draft
  socket keeps asking the same check. A refusal is answered with its status and
  the envelope this ADR set: `{ code, message }` when it carries a code,
  `{ error }` when it carries none. It is not reported.
- **A fault** is everything else. It is logged with its request, reported to
  Sentry and answered. A fault that carries a 502 or a 503 keeps that status,
  its code and its sentence, as the routes that can throw one answer it today.
  Every other fault, one thrown with a `statusCode` of 500 included, is
  answered 500 with the request id and one sentence, "Something went wrong.
  Try again.", under its own code when it carries one and `INTERNAL_ERROR`
  when it carries none: the message of a fault thrown with a 500, or with no
  status, is not copy a manager reads. The sentence each route wrote for its
  own 500 goes.
- A converted router mounts the same function as its own last layer, so it
  answers the same in a test's own Express app as in the server.
- Fields that ride beside the envelope (`details`, `leagueId`, `season`,
  `reason`) stay on the wire as they are. Consequences already says it of the
  commissioner helper's `leagueId` and `season`: extra fields ride alongside
  the envelope.
- The conversion is shrink-only, a router at a time, as this ADR's own
  convergence was. `scripts/envelopeConformance.js` gains a count of each
  router's catch blocks that write a response, and a count only goes down. A
  route's inline validation answers (a 400 written before any module is
  called) and the health router's probes are not part of it.

The codeless refusal keeps `{ error }`. Nothing here changes the four-envelope
tolerance or the three conditions under which the reader's tolerance is
deleted. The eight allowlisted `code-beside-error` sites are rewritten by the
same tickets: those in a catch block by the conversion itself, the league-type
middleware with the routers it is mounted on, and the inline ones by hand.

### Considered and rejected in this amendment

- **Give every refusal a code now.** Rejected for this change: a large share of
  the error classes carry no code, and the server tests read failure bodies in
  many places, so it is a copy and contract change of its own.
- **Answer a fault with no sentence and let each screen show its own
  fallback.** Rejected: some client call sites fall back to the HTTP client's
  own error text when a failure carries no sentence, so a manager would read
  "Request failed with status code 500".
- **Convert every router in one pass.** Rejected for the reason this ADR
  rejected sweeping every emitter in one pass.

## Amendment (2026-12-23, #3601)

This supersedes the sentence of the 2026-12-22 amendment that answers a fault
"under its own code when it carries one". A fault at 500, one thrown with a
`statusCode` of 500 included, answers `INTERNAL_ERROR` with the request id and
the one sentence, whatever code it carries. A Node errno (`ECONNREFUSED`) or a
SQLSTATE is an infra code, and it reached the client unchanged; no client reads
a code from a 5xx. The diagnostic stays in the error log and the Sentry event.

- `ROSTER_GATE_INDETERMINATE`, a 500 `DraftError` from the roster gate, is the
  one deliberate app code this changes on the wire. It now answers
  `INTERNAL_ERROR`. No code under `src/` reads a code from a 5xx; the only
  status-gated read is `CORRECTION_WINDOW_EXPIRED` at 403, and that is a refusal.
- A fault that carries a 502 or a 503 keeps its status, code and sentence, as
  the 2026-12-22 amendment says. Spec #3561 ruling 6 gives the fault body as
  `{ code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.', requestId }`.
- A 22003 or 22P02 is a value the caller sent, so it is a 400, not a fault. It
  answers `{ code: 'INVALID_INPUT', message: 'Invalid input', requestId }`, is
  logged once at warn with the request id, method, path and error (so a real
  22003 from a server-computed value stays findable), and is not reported to
  Sentry. The bad-input answer is checked after the headers-sent pass-on: a 400
  written after headers are sent would be wrong.

The rest of the 2026-12-22 amendment stands: a refusal is neither logged nor
reported, and the codeless refusal keeps `{ error }`. No line above is edited.

## Amendment (2026-12-24, #3613): the reader's tolerance arm is deleted

1. The arm is deleted. `readHttpFailure` reads `{ code, message }` and `{ error }`. The branch that read `error` as the code beside a `message` sibling is gone, and so is the fallback that read `error` as the sentence beside a `code` (#3580, PR #3612, merged to `integration` as c25edef7).
2. The fixtures that hand-wrote a retired envelope were rewritten, and the correction lock's retired row is gone. `src/lib/httpFailure.test.js` keeps one negative case per retired shape: `{ error: <code>, message }` is not read as a code, and `{ error: <sentence>, code }` is not read as a message.
3. What stood behind condition 1. The guard's zero covers object literals at a `.json(...)` call under `server/`. The error responder (`handleUnhandledError` in `server/modules/errorHandler.js`) builds its body from the thrown error, which the guard cannot classify. `server/test/refusalResponder.test.js` pins that body.
4. How condition 3 was met: it was not, in the order this section requires. The first commit on `main` containing 62f57974 and e98c25a1 (the merges of #3578 and #3579) is 672c4e83, the release catch-up #3614. The first commit containing #3612's merge commit c25edef7 is the same commit, 672c4e83. The guard reached zero and the arm left the reader in one release, so the arm shipped beside the last conversions.
