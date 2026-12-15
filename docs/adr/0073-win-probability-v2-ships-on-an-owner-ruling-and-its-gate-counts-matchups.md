# Win probability v2 ships on an owner ruling, and its gate counts matchups

Status: accepted (2026-12-14)

On 2026-12-14, with one game of week 14 left, a Manager ahead 153.0 to 141.4 with one starter still playing against none read a Win probability of 66%, and another ahead 176.4 to 111.7 with only the other side's D/ST still playing read 93%. Both figures were v1, a logistic of the Expected final margin with a fixed 24-point spread, which cannot tell the first game of a week from the last. v2 (`server/services/winProbability.js`) narrows its spread as starters finish. It had been recorded beside v1 since 2026-09-28 (#1731) and was to replace v1 once it passed a gate: Brier score at kickoff at or below v1's, every reliability bin of 20 or more rows within 5 points of its observed rate, and every played row exactly 0 or 1.

The gate had never been run. Run that evening over season 2026 at the recorded k = 1 (`scripts/win-prob-shadow-report.js --season 2026`), it failed two of its three checks:

| Check | v2 | v1 | Verdict |
| --- | --- | --- | --- |
| Brier at kickoff, 76 matchups | 0.2017 | 0.2015 | fail by 0.0002 |
| In-game bins more than 5 points off, of 10 | 1 (by 6.3), then 4 (by 5.1 to 6.6) | 6 (by 5.3 to 13.6) | fail |
| Played rows exactly 0 or 1 | 2,281 of 2,281 | 2,281 of 2,281 | pass |

In game, which the gate does not compare, v2's Brier score was 0.1269 against v1's 0.1466 over 14,493 rows, and its log loss 0.3831 against 0.4532. Regrading at k from 0.8 to 1.1 moved the in-game Brier score by less than 0.001 and passed at no value.

The reliability count went from one bin off to four in about an hour, with no change to the model: week 14 matchups were settling, and 516 more rows became gradable. A matchup writes a row for every 15 minutes it is live, and all of them are graded against its one result, so a bin of a thousand rows held the evidence of a few dozen matchups while the check treated it as a thousand.

We decide:

1. v2 at k = 1 is the Win probability every surface shows for an open Matchup. The server states it beside the Expected finals; the client prices v1 only where the server states none (a starter with game time left and no projection Interval, a projection outage, an older server). This is the owner's ruling, made with the gate failing as tabled above: the two failures are within noise, and in game, where the complaint was, v2 is better on every measure taken.
2. The reliability check weighs each matchup once. A bin holds the mean of each matchup's predictions in it beside that matchup's outcome, and is judged once it holds 20 matchups.
3. A judged bin fails when its gap is more than 5 points plus two standard errors of its matchup count. At 20 matchups and even odds one standard error is 11 points, so a bare 5-point limit would fail a perfectly calibrated model most of the time.
4. The kickoff and played checks are unchanged, and the shadow recorder keeps writing, so the report can be run again as weeks settle.

## Considered options

- **Hold v1 until v2 passes the gate as written.** Rejected: the row-weighted check moved with which matchups had settled that hour, and the kickoff check was losing by 0.0002 over 76 matchups, so "passes" had no stable meaning.
- **v2 once a Matchup is live, v1 before kickoff.** Rejected: two models on one bar, a jump of a few points at kickoff when they swap, and no evidence that either is better before kickoff.
- **Refit k until the gate passes.** Rejected: no k passes, and choosing k on the rows the gate grades would be tuning to the test.
- **Weigh matchups once and keep the bare 5-point limit.** Rejected: see decision 3.

## Consequences

- A live Matchup can read 100% or 0% before it is over. In the shadow rows, sides v2 priced at 90% or more won 98.3% of the time.
- The worker emits the live score entries, so it has to be deployed with the API. A score entry without the figure clears it on the client, which then shows v1 until the next full read.
- The reliability check now catches only miscalibration the matchup count can distinguish from chance, which at this season's volume means gross errors. The measure that separates the two models in game is the Brier score, and the gate still compares it only at kickoff.
- Reverting is one line: have `homeWinProbability` in `expectedFinal.service.js` return null, and every surface is back on v1.
