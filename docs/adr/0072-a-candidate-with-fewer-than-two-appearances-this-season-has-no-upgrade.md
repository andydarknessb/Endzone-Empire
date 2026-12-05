# A candidate with fewer than two Appearances this season has no Upgrade

Status: accepted (2026-12-03)

On 2026-12-03 a Manager's Players page, sorted by Upgrade in week 13, ranked Gabe Hall (DT) at +4.5. He had one Appearance this season, 14 points in week 11, and projected 10.4, the highest defensive lineman in the pool. The engine shrinks a short history toward the prior season with 1.5 pseudo-games and toward the position baseline with 1, then blends a quarter of this season's flat mean back in, so one game carries most of the number. The engine marks the row `small sample`; the Upgrade read only the Start verdict, which refuses zero evidence (ADR 0053) and one or two old games with none this season (its 2026-11-08 amendment). ADR 0044 forbids a Model version change before the week 18 capture, so the number cannot move.

Measured over 2026's stored runs under one league's scoring, for players projected 5 or more who are free agents in that league today:

| Appearances this season before the week | Offense: player-weeks | Played | Projected | Actual | IDP: player-weeks | Played | Projected | Actual |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 (three or more old games) | 75 | 12% | 8.75 | 0.65 | 52 | 40% | 7.16 | 1.71 |
| 1 | 42 | 45% | 9.05 | 4.41 | 42 | 76% | 6.77 | 4.82 |
| 2 | 54 | 78% | 9.92 | 8.65 | 244 | 92% | 7.74 | 7.76 |
| 3 | 37 | 100% | 10.71 | 10.24 | 200 | 94% | 7.81 | 8.31 |
| 4 or more, played in the last two weeks | 71 | 99% | 10.83 | 10.93 | 361 | 94% | 7.85 | 7.91 |

Only weeks 3, 4, 6 and 7 hold a pool-wide stored run, and "free agent" is the roster of 2026-12-03, not of that week. A regeneration of weeks 3 to 7 from the stat rows gave the same shape with a weaker two-Appearance row (offense: 9.14 against 3.16 at one, 8.67 against 6.25 at two, 8.61 against 8.18 at four or more). Weeks 8 to 12 cannot be checked that way, because availability at the time is not stored.

We decide:

1. From week 3 of a season, a candidate with fewer than two Appearances this season has no Upgrade and no Swap net. Weeks 1 and 2 are exempt because nobody can have two games yet.
2. Only the Upgrade is withheld. The Weekly projection, the Start verdict, the Proj Wk figure and Start/sit advice are unchanged, and a roster player in the baseline keeps his number.
3. Two comes from the table: at 0 and 1 the projection ran about double the result or worse, and at 2 it is within about a point.
4. K and DEF are exempt. A team defense plays every week. The stored runs hold only seven kicker player-weeks under two Appearances; a regeneration found zero-Appearance kickers scoring 0.72 against 7.69 projected over 32 player-weeks, but it prices practice-squad kickers the live read refuses. A zero-Appearance kicker on the Upgrade sort is the case to revisit.

## Considered options

- **Treat him as a Thin-history projection.** Rejected: the Start verdict would mark a returning starter on the Manager's own roster "no history", which the ADR 0053 amendment avoided.
- **Keep the pill, sort him lower and tag the row.** Rejected for now: it needs new UI, and the refusal path already exists.
- **Change the engine now.** Rejected: ADR 0044.
- **Sum the Upgrade over the remaining weeks.** Rejected for now: it multiplies the same projection by five, and ranked Hall first at +17.9.

## Consequences

- A trade target or a free agent back from a long injury shows no Upgrade until his second game of the season.
- A cut row carries no reason text.
- The rule reads stat rows, not a marker, so it does not retire by itself. Remove or replace it when a successor Model version prices short samples (#3167).

## Amendment (2026-12-04): which Appearances count

The release review of #3173 found three gaps in the count. It summed stat rows, so one game stored under two identity ids counted twice. It had no week bound, so a line written during the current week counted while the next week's stored projection was still priced on the earlier games. And it tested the line's figures alone, where the glossary's Appearance also covers an active player with an empty line.

Decision 1 now counts the distinct weeks before the league's current week in which any row of the candidate's identity set is an Appearance by the glossary's test (`isAppearance`). On 2026-12-04, in one league's pool of 1,799 candidates, no candidate had two identity ids, 39 Appearance rows were dated the current week, and 8 of the 631 cut candidates had a second Appearance by label alone.

The read also stops carrying stat lines. It moved 9,032 rows and 10.2 MB of JSON per `sort=upgrade` request for that pool, and on production the Upgrade read measured about 1.4 times its 2026-12-01 figure after the release (a median of 1,138 ms against 807 ms, league 137, same request).
