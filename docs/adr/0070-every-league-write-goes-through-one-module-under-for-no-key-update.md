# Every League write goes through one module, under FOR NO KEY UPDATE

Status: accepted (2026-11-06)

Twenty-nine lock statements in twenty files serialize writes on a League by
locking its row themselves (`SELECT ... FOR UPDATE` on `leagues`), five of
them behind opt-in flags (`forUpdate`, `lock`, `rowLockSettingsProvided`).
Several carry the League, then Team, then Matchup order in a comment, and each fix to one caller came
with its own Postgres test (#946, #962, #2545, #2573). Two pairs can still
deadlock, by reading: a waiver run holds the League and then wants a Team that
a lineup save holds, while the save's insert into `lineup_entries` waits on the
League row; a manual score holds the League and then wants a Matchup that a
Stat correction holds, while the correction's transaction-log insert waits on
the League row. Both waits are the foreign-key check. An insert into any of the
31 tables with a `league_id` foreign key takes `FOR KEY SHARE` on the League
row, and `FOR UPDATE` blocks it.

We decide:

1. **One module owns the League write** (CONTEXT.md, League write). It
   generalizes the Draft act module's `runDraftAct` (#947) and sits beside
   `withTransaction` in `server/modules/`. It is the only code that takes a
   League row lock. It locks the row as its first statement, runs the caller's
   body on the held client, and commits through `withTransaction` (ADR 0033).
   Only then does it run the caller's after-commit work, each piece contained:
   reported once and never rethrown, so a committed write is never reported as
   failed. A caller never writes its own League lock.
2. **The lock is `FOR NO KEY UPDATE`.** It conflicts with itself, so League
   writes still queue behind each other, but it does not block `FOR KEY SHARE`.
   An insert into a `league_id` table therefore never waits on a held League
   write. That removes both deadlock pairs, and a lineup save, the most frequent
   write, never waits on a League write. The audit behind this ruling found about
   25 write paths that insert into those tables without the League lock. None
   depends on the old wait, which only delayed an insert whose values had
   already been read.
3. **A nested League write runs on the held client.** A League write started
   inside another receives the outer write's handle as an explicit parameter.
   The module then takes no lock and opens no transaction, and it queues the
   nested write's after-commit work behind the outer commit. This replaces
   `forUpdate: false`, `proposeTradeWith`'s unlocked re-read and the roster
   gate's no-op re-lock.
4. **Changes confined to one Team stay outside.** A lineup save, the Queue and
   a Called shot declaration are ordered by the Team row lock, not the
   League's. Called shot declaration starts taking that lock, since ADR 0058's
   rule (a save and the shot it contradicts never disagree) depends on it.
5. **CI holds the rule.** A guard fails when server code outside the module
   takes a League row lock, the way the Roster move guard holds roster writes
   (#2535). Account deletion is its one standing exception. It settles the
   departing user's Teams across several Leagues in one transaction and locks
   those rows itself, in id order.

## Why

- **One module, not per-caller locks.** Per-caller locks were the alternative,
  and they are what the code has today. Every new caller re-learns the order
  from a comment, and every fix lands one caller at a time. The Draft act
  module already proved the shape for lifecycle acts: lock first, body on the
  held client, commit, then fan out.
- **The lock mode needs its reason written down.** `FOR UPDATE` is the usual
  way to say "serialize on this row", and a later edit will put it back unless
  the reason sits beside the decision. `FOR NO KEY UPDATE` keeps what the
  League lock is for, two League writes never interleave, and drops only the
  wait both deadlocks need.
- **Nesting is a parameter.** Nothing offers a nested mode today. `runDraftAct`
  has none, so a caller already holding the lock must not call it. The
  scheduled start hands off to `startDraft` before it connects, so the two
  never lock the same row twice, and Draft completion reads the League with
  `forUpdate: false` because it runs inside the Pick's or the Draft start's
  transaction. A handle the caller passes shows in the code and
  in a test which mode ran, where an ambient transaction would hide it.

## Considered and rejected

- **Keep per-caller locks and fix the two pairs.** Each pair is a small fix.
  The next pair would be found the same way: by reading, or in production.
- **Advisory locks keyed by League.** They serialize writers without touching
  the row, but every child insert still takes `FOR KEY SHARE` on the row, and
  a second lock namespace is one more order to keep.

## Consequences

- The opt-in lock flags go. `requireCommissioner` authorizes against the
  League row the write already holds.
- Trade propose, schedule generation (`generateMatchups`), the League-wide
  Roster lock toggle, pick'em settings, a Stat correction and the
  Commissioner's live re-score become League writes. None takes the League
  lock today. A Stat correction then locks the League before its Matchups.
  Trade counter and Advance week's Settle pass already lock the League row
  and move onto the module with the other lockers.
- Chat, reports, read receipts, analytics and recap caches, Trophy awards
  (their own advisory lock) and the kickoff waiver hold (no lock on purpose)
  stay outside.
- Rollout is spec #2681: the lock-mode switch ships first as the deadlock fix,
  then the module, its callers and the guard.

Refs: #2681, #947, #946, #962, #2535, #2545, #2573, ADR 0033, ADR 0058.

## Amendment (2026-11-07, #2694): the scheduled start is a League write of its own

Rule 3's "the scheduled start hands off to `startDraft` before it connects" no longer
describes the code. The scheduled tick's start opens its own League write
(`runStartAction`), and `startDraft` nests inside it through `within`, so a scheduled
start locks the League row once. The reminder and flag actions are League writes too.
The Pick, the nothing-draftable pause and the Draft start are League writes through
`leagueWrite`, not `withTransaction` plus `lockLeague`. The decision above stands.

## Amendment (2026-11-11, #2863): rollover takes the Trophy award's lock inside its League write

This is one exception to the Consequences line that keeps Trophy awards and their advisory lock outside League writes (:90-92), and to the rejected alternative that calls a second lock namespace one more order to keep (:76-78). `rolloverSeason`'s League write takes the award's two-key lock, `lockTwoKeyXact` on `season * 100` plus the week of the latest decided non-consolation playoff game (never a raw `pg_advisory_xact_lock`, ADR 0036). It takes the lock after the League row and before it reads the champion Trophy, so it either reads the Trophy the award committed, or decides first and the award reads `league_history`.

- The order is the League row, then the award key. The award never takes the League row, so there is no cycle.
- A pick'em-only rollover, and a rollover with no decided final, take no lock.
- The wait is blocking and is held to rollover's COMMIT.
- The timeout is the API pool's `statement_timeout`, 15 s (`PG_STATEMENT_TIMEOUT_MS` in `render.yaml`). Advance week and its follow-up run in the API. An award that waits past it is cancelled with SQLSTATE 57014 and rolls back. `awardWeeklyTrophies` then throws, so the final week's high score and season-level trophies, its lineup trophies and the season-complete Called shot judging are skipped, with no retry. The champion Trophy stands, because rollover, having read none, writes it from the final.
- The owner's Ruling on #2852 accepted that wait (https://github.com/andydarknessb/Endzone-Empire/issues/2852#issuecomment-6784928407). Rollover's duration is unmeasured.

## Amendment (2026-12-04, spec #3178): the pre-lock check and the League lookup move into the module

At integration 960b4cbf `server/modules/leagueWrite.js` exports `lockLeague` beside `leagueWrite`, and seven call sites take it inside a `withTransaction` of their own or of their caller: `loadTrade` (every Trade entry point but the proposal), `joinLeague` when its caller passes no held League, `requireOwner` under `forUpdate`, `requirePickemLeague` under `lock`, the settings write (`updateLeagueSettings`), discovery's join-request decision (`decideJoinRequest`) and the pick'em season completion (`completeOnePickemSeason`). Rule 1's "A caller never writes its own League lock" holds for the SQL, account deletion aside, and not for the call. The guard (rule 5) scans SQL text, so a call to `lockLeague` passes it, and its header allows one. The after-commit queue does not reach these writes.

Four of the seven stayed outside for two reasons the module's interface did not cover. `loadTrade` starts from a Trade id and reads the Trade's `league_id` before it can lock. The settings write, the join-request decision and the pick'em completion check before they lock, so that a caller who may not write, or a season with nothing to complete, takes no lock and moves no board version. The decision and the completion repeat the check under the lock; the settings write repeats it in the `WHERE` of its guarded statements.

The other three are locks a helper takes for its caller, which outlived the Consequences line "The opt-in lock flags go". `requireOwner` and `requirePickemLeague` lock under a flag, and know their League before they check. `joinLeague` locks whenever its caller passes no held League, which one caller does: League creation, which inserts the League row and joins its first Team in one transaction.

We decide:

1. The module takes the League as an id or as a lookup. It runs the lookup on the transaction's own client before the lock, so a write that starts from a Trade opens one connection. The lookup must return a League id that cannot change for the thing the write starts from, as a Trade's cannot; with one that can, the write could lock the wrong League.
2. The module takes an optional check from the caller and runs it before the lock and again under it. A refusal before the lock takes no lock and leaves the board version where it was. A refusal under the lock rolls the write back.
3. `lockLeague` is no longer exported. The Trade entry points, the settings write, the join-request decision, the pick'em completion and the callers that pass `forUpdate` or `lock` become League writes, and their after-commit work goes through the module's queue.
4. The helper locks are removed: `requireOwner`'s `forUpdate`, `requirePickemLeague`'s `lock`, and the lock `joinLeague` takes when its caller passes no League. `requireOwner` and `requirePickemLeague` read the League their caller's write holds; the dry run that calls `requirePickemLeague` without `lock` keeps its unlocked read. `joinLeague` writes its Team in a League write nested in its caller's (rule 3). League creation is a League write too: it opens by inserting its League in place of the lock, and its write carries the inserted row as its League. No other transaction can see that row before the commit, so there is no write to order it against, and its board version stays at the column default, 0, until the League's next write.
5. The guard fails on a call to `lockLeague` outside the module. The Team insert guard (`scripts/check-team-insert-lock.js`) is lexical: it reads the insert's own function and the functions that enclose it. It stops counting a `lockLeague` call as the League lock before a Team insert. It counts a `leagueWrite` call whose callback contains the insert; a `leagueWrite` call earlier in the function, which has returned and released its lock, does not count.

Rule 1's "It locks the row as its first statement" now reads: the lock precedes the body and every write the body makes. The lookup and the check must only read, so they may precede it, and a League write that creates its League has no row to lock. The rest of the decision stands.

## Amendment (2026-12-15, #3273): the web bounds its wait for the League row

A League write checks a client out of the pool before it waits for the League row, so each waiter holds a client for the whole wait. The web's pool is 10 with a 5 s connect timeout. Measured through a local transaction-mode pooler (#3273): with ten requests waiting on one League held for 6 s, 16 of 108 unrelated requests failed at the connect timeout.

We decide:

1. The web service sets `LEAGUE_LOCK_TIMEOUT_MS=3000` (`render.yaml`). A web write that waits more than 3 s for its League row rolls back and answers 503, code `LEAGUE_BUSY`, "This League is busy. Try again in a moment." The wait for the League row ends before another request's connect timeout runs out; the lookup and the first check run before the lock and are not bounded by it.
2. The worker sets nothing. Its League writes wait as before.
3. The bound covers the League row only. The module issues `SET LOCAL lock_timeout` before the lock statement and sets it back to 0 after it, so the Trophy award's wait (2026-11-11 amendment) and every other wait in a body are not bounded by it. A nested write and a write that creates its League take no lock and issue neither statement.

A per-League queue in the process was rejected because it orders one process's waiters only, and a larger pool because it only moves the point where the pool runs out.

Consequences: any web League write that arrives behind a long League write can be refused, a settings save, a Trade accept and a manager's own Pick among them. A waiver run of 60 claims holds the row for about 3 s at production latency. The API client does not retry the refusal, and a route that catches every error itself answers its own 500 in place of the 503.

## Amendment (2026-12-15, #3425): the role's 30 s, not 15 s, bounds the lock waits

Since #3266 step 3 the `endzone_app` role carries `statement_timeout = '30s'` (`ALTER ROLE`). The web and the worker both connect as that role through the transaction-mode pooler, which drops the startup parameter `pool.js` sends. So the role's limit is the one every statement runs under, and the 15 s and 30 s values in `render.yaml` reach neither. This section corrects the 2026-11-11 amendment's "the API pool's `statement_timeout`, 15 s".

- The wait the Trophy award makes for the lock rollover holds is cancelled at the role limit, 30 s, not at 15 s. The rest of the 2026-11-11 amendment stands.
- The #3358 allowance (`SET LOCAL statement_timeout = 120000`) covers two call sites: the `projection_runs` delete and every statement of the availability reconcile. When the player sync or the injury sync runs the reconcile on its own unit transaction through `reconcileAfterWrite`, the allowance lasts to that unit's COMMIT, because a released savepoint keeps a `SET LOCAL`. That includes the injury sync's IR-stash flagging, which runs in the same transaction after the reconcile. Every other statement, the Trophy award's wait among them, is cancelled at 30 s.

## Amendment (2026-12-15, #3442): the League-row bound is per lock acquisition

Postgres applies `lock_timeout` to each lock acquisition separately, not to the whole wait. A League write's row `UPDATE` makes two: first the tuple lock behind the waiter ahead, then the holder. When the waiter ahead gives up, the waiter that takes the front of the queue starts a fresh wait on the holder. So the bound in the 2026-12-15 #3273 amendment limits each wait, not a waiter's whole wait for its League row, and the sentence at :141 that the wait for the League row ends before another request's connect timeout runs out does not hold for every waiter.

We decide:

1. The bound is per lock acquisition. A waiter that takes the front of the queue can wait about twice `LEAGUE_LOCK_TIMEOUT_MS` before it is refused: 4.7 s on production (League 137, a 6 s hold, web release `2e053e73`), and 5.4 s and 5.9 s on local Postgres 17 (nine waiters behind a 6 s and a 12 s hold).
2. Under a long hold with writes still arriving, this can happen to several waiters in turn, one at a time. Each still waits under about twice the bound.
3. In each local run eight of nine waiters were refused at 3.0 s, and the ninth waited 5.4 s or 5.9 s. The effect on the pool under that queue was not measured, so this amendment makes no claim about the pool.

A web League write can therefore take about twice the bound to answer, not the bound. The `render.yaml` and `.env.example` comments state the bound as the whole wait; they are carve-out files, and they stay as written until the owner corrects them in a follow-up.
