# ESPN is a facts source, never a points source

Status: accepted (2026-09-12)

The Decision card's availability contexts (ADR 0040) want facts the repo does
not hold: age, height, college, draft slot and experience; the injury type,
practice note and expected return behind the designation; a dated news list;
depth-chart rank; and Ownership, the share of public ESPN leagues rostering a
player with its seven-day change. ESPN's unofficial, keyless endpoints carry
all of them (`site.web.api.espn.com` athlete v3 and its `/overview`, the team
depth charts, and `lm-api-reads.fantasy.espn.com` player info with
`ownership.percentOwned`), and `players.external_id` already is the ESPN
athlete id (ADR 0035), so no id mapping is needed. The same fantasy endpoint
also carries per-week projected points.

We decide that ESPN supplies facts about a player and never points. Bio,
injury detail, news, depth chart and Ownership are read from ESPN; every
projected number on the card, the bars, Rest of season and Upgrade comes from
the Weekly projection. ESPN's projections are not read, not blended and not
shown as a second opinion. The injury designation stays the feed sync's
(Tank01) and ESPN fills only the detail line beneath it. Calls are server
side only through one client (`server/modules/espnAthleteClient.js`), plain
axios like the scoreboard and never through `tank01Client`, cached in the
resource cache (profile and overview six hours, depth charts and Ownership a
day), with a browser user agent and referer. Ownership is pulled once a day
for the whole pool into `player_ownership` (player, captured date, percent
owned, started, change) and every daily row is kept. When ESPN fails or a
player has no facts, the tile hides and the card renders from stored fields;
nothing on the card blocks on ESPN.

## Considered options

- **Facts from ESPN, points from the engine (chosen).** The card gets the
  detail managers expect, the engine keeps one voice, and a model version
  bump remains the only way a projected number changes.
- **Blend ESPN's weekly projections into the bars where ours are missing.**
  Rejected: two producers in one chart, the holdout study cannot say which
  one was wrong, and it breaks the rule that constants change means version
  bump.
- **Show ESPN's projection beside ours.** Rejected: the glossary already
  warns that Projection alone is never precise enough; a second number is a
  second argument on every card.
- **Read ESPN from the browser.** Rejected: CORS is incidental and revocable,
  the client would carry the retry and cache logic, and a 403 on the manager's
  own network becomes a blank card.

## Consequences

- Two new Sync runs (ADR 0036): ESPN ownership daily and depth charts daily.
  Profile and overview are fetched on card open and cached, not synced.
- The glossary gains Ownership and News; Rostered remains an availability
  state and never a percentage.
- If ESPN closes these endpoints the card loses tiles, not numbers.

## Amendments

- 2026-09-13 (#1308 Ruling). "Cached in the resource cache" above names a
  client module: the resource cache is `src/lib/resourceCache.js` (ADR 0004),
  part of the browser bundle, and nothing under `server/` imports it. The
  server-side reads this ADR requires are cached as follows. Profile and
  overview: an in-process TTL map inside `server/modules/espnAthleteClient.js`,
  the `summaryCache` shape the player router already uses (key by kind and
  athlete id, `{ value, expires }`, bounded), a success held six hours and a
  failure (403, timeout, non-JSON) held five minutes as a `null` entry so a
  blocked host is not re-fetched on every card open. Depth charts and
  Ownership are not cached in memory at all: the daily Sync runs write them to
  `player_depth_chart` and `player_ownership`, and the card reads the latest
  `captured_date` row. The six-hour and one-day durations above stand; only
  the store they named changes.
- 2026-09-29 (#1766, spec #1764). A third ESPN Sync run: NFL roster status.
  The Consequences above name two runs; this makes three. Once a day, one
  request per team to ESPN's site API team roster
  (`.../apis/site/v2/sports/football/nfl/teams/{id}/roster`, read on the
  `site.web.api.espn.com` host because `site.api.espn.com` answers a
  server-side request 403), each athlete resolved through
  `players.external_id` (ADR 0035, unmatched athletes skipped). The roster's
  groups map to a status: offense, defense and specialTeam are Active,
  injuredReserveOrOut and suspended are Reserve, practiceSquad is Practice
  squad. Rows go to `player_nfl_roster_status` (player, captured date, team,
  status), one per player per day, and a second run the same day updates the
  row only when the status changed, since the Saturday run after the 4pm ET
  elevation deadline exists to record a change the morning run did not see.
  Cadence: daily and ordered before the depth-chart run, the Saturday run,
  and a run as each week's holdout capture window opens. A failed team fetch
  writes nothing for that team; every team failing fails the run, as the depth
  chart does. This is a fact and never a point: the card shows "Practice squad"
  or "Reserve" as context, Active shows nothing, and no projected number moves
  and nothing reads the status for availability yet.
- 2026-10-06 (#1995). A fourth trigger on the roster-status Sync run: a
  game-day run. It is due when any `nfl_games` kickoff falls between 4 hours
  ago and 6 hours ahead and no successful run finished in the last 60
  minutes, so an elevation ESPN flips overnight or on game day is read within
  the hour up to kickoff and corrected during the game. It sits beside the
  daily and Saturday runs at the end of the tick, before the depth-chart run,
  and after a failed attempt it holds off 30 minutes as the pre-capture run
  does, so a dead ESPN host cannot put 32 timeouts into every game-day tick.
  The other three triggers stand. Accepted residual: a player ESPN has not
  flipped by kickoff reads Practice squad, projects to zero and is never
  auto-started until the next hourly run. No tolerance rule is built, because
  no source lists elevations (#1764).

## Amendment (#2150)

- 2026-10-09. The roster-status mapping above changes for one group: ESPN's
  `suspended` group is now its own NFL roster status, Suspended, no longer
  Reserve (`injuredReserveOrOut` stays Reserve). A fresh Suspended row (the
  same 48-hour freshness as the Practice squad) makes the player Unavailable
  with reason `suspended`, checked right after the Practice squad and before
  Out; the projected number is unchanged and no injury designation is added,
  so a suspended player is not IR-eligible. The card shows "Suspended". The
  last sentence of the 2026-09-29 entry ("nothing reads the status for
  availability yet") was superseded by #1767 for the Practice squad and is
  now also false for Suspended. `player_nfl_roster_status.roster_status` was
  widened to admit `suspended` by #2155.

## Amendment (#2249)

- 2026-10-13. ESPN's `suspended` roster group is not the only signal for
  Suspended: the roster item's `injuries` block `Suspension` string (already
  read as `injuryStatus` since #2148) now also maps the athlete to roster
  status `suspended`, whatever group he sits in. The evidence is James Pearce
  Jr. (ATL, 2026-10-13), filed under `defense` while the `suspended` group was
  empty. The injury designation still stays null (ADR 0060 unchanged), and the
  freshness and precedence rules of the #2150 amendment are unchanged.

## Amendment (#2487)

- 2026-10-21. ESPN's team roster doc keeps a practice-squad player in
  `offense` after a gameday elevation reverts: Jawhar Jordan (HOU) was elevated
  for his Week 6 game, went back to the practice squad, and ESPN still listed
  him Active on 2026-10-21. On that day 72 players read Active while nflverse's
  Week 7 weekly roster file said `DEV` (practice squad), with zero cases the
  other way. The roster-status Sync run now reads that file
  (`roster_weekly_<season>.csv` and its `timestamp.json`, once per run, in the
  fetch step) and writes an ESPN Active row as Practice squad when the athlete
  (`espn_id`) is `DEV` at the file's latest week on the same team ESPN has
  him on (a player signed off another club's practice squad keeps ESPN's Active
  until nflverse lists him on the new club), unless an elevation window is
  open that the nflverse snapshot has not seen: when the team's next kickoff
  (the earliest `nfl_games` kickoff after now minus 5 hours) has its deadline,
  16:00 ET on the ET day before that kickoff's ET date, behind `now` and the
  file's `last_updated` is before that deadline, ESPN's Active stands, because
  the elevation may be newer than the snapshot (#1768). No next kickoff means
  no window. `nfl_games` holds regular-season games only, so in the
  postseason there is never a window: accepted, since fantasy seasons end by
  Week 18. Every other ESPN status (Practice squad, Reserve, Suspended) is
  never changed, and nflverse `ACT` changes nothing. If either nflverse fetch
  or the timestamp parse fails the run logs a warning and writes ESPN's
  statuses exactly as before; it never fails over nflverse. This supersedes the
  #1995 entry's "no source lists elevations" for the reversion side only:
  nflverse is a second opinion for Active -> Practice squad, with the
  elevation-window exception, and never a source of any other status.

## Amendment (#3422)

- 2026-12-15. ESPN's team roster doc can file a player under one club's
  practice squad while he plays for another. Devin Singletary (`players.id`
  222, ESPN athlete 4040761) read as Kansas City practice squad from
  2026-12-07 while he played for the Giants: ESPN's Week 14 box score and
  depth chart, and nflverse's weekly file (`ACT` at every week listed), all
  had him on NYG, and ESPN's live NYG document did not list him. The #2487
  amendment's sentence that nflverse `ACT` changes nothing is superseded for
  this one case and for no other. The roster-status Sync run and the daily
  player sync now move an ESPN Practice squad row to Active on club B, and
  write `players.nfl_team` as B, when all three of these hold for the athlete:
  1. ESPN's roster document lists him in the `practiceSquad` group of club A.
  2. nflverse's weekly roster file lists him, by `espn_id`, as `ACT` at the
     file's latest week on club B, a club other than A. Clubs compare through
     the Team code fold (`normalizeNflTeam`), so WSH and WAS are one club. A
     latest-week `DEV` row for him on club A vetoes the move, because nflverse
     then agrees with ESPN.
  3. His newest `player_depth_chart` row is on club B and was captured within
     48 hours. `captured_date` is a calendar day, so the row counts from the
     local day the 48-hour window opens.
  The depth chart is the tiebreaker because nflverse's latest-week row lags a
  real move: a player cut on Tuesday and signed to another club's practice
  squad on Wednesday still reads `ACT` on the old club until the next week's
  rows land. When any condition fails, or the nflverse snapshot is null,
  ESPN's row is written exactly as before.
  Accepted residual (2026-12-15, #3426 owns any stronger tiebreaker): the
  depth-chart job writes a row only for a player ESPN lists on a depth chart,
  so a player who is cut leaves his last row as the newest. Scenario: NYG cuts
  him on 2026-12-15 (last row NYG, dated that day), KC signs him to its
  practice squad, and nflverse still reads `ACT` on NYG. The rule reads him as
  Active on NYG for up to about three days after the cut, because the window
  works in whole calendar days and the cut day's row stays inside it until
  about three days have passed, while ESPN has him on KC's practice squad. Criteria (a) and (b) state the 48-hour window,
  so the window is kept as written. Every other ESPN status is unchanged: a `reserve` or
  `suspended` row is never moved, and the #2487 override and its elevation
  window behave as they did. The roster-status unit reports these moves as
  `nflverseActive`, beside `nflversePracticeSquad`, so a run's record shows
  how many fired. No migration and no repair script: the next daily run
  rewrites player 222's status and team.

## Amendment (#3426)

- 2026-12-17. The #3422 rule gains a fourth condition, which shrinks its
  accepted residual to one capture. Club B's latest capture is the newest
  `captured_date` among `player_depth_chart` rows on club B. The loader reads
  it in its own query, with the team codes of the athlete's newest rows as the
  parameter, and only for a practice-squad athlete who passes conditions 1 and
  2. The move then also needs his newest row dated that same day, so a row
  older than club B's latest capture leaves ESPN's row standing. Conditions 1
  to 3 and the 48-hour window are unchanged.
  The residual of the #3422 amendment followed from the cut player's last row
  staying newest for the whole window. A player cut on day D keeps his row D
  while club B's latest capture is still D. Once club B's next daily capture
  lands without him, that capture is newer than his row, and ESPN's row
  stands. The gap is now the time to club B's next capture, about one day,
  instead of up to about three days. This paragraph supersedes the "Accepted
  residual" paragraph of the #3422 amendment above, which is left as written.
  A decision call without the club's latest capture is decided exactly as
  #3422 wrote it. No migration, no new column, no repair script.
