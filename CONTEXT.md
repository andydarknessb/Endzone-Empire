# Endzone Empire

A private-league fantasy football app: friends create a league, run a live snake
draft, manage rosters, and play weekly head-to-head matchups scored from real
NFL statistics. Two things sit alongside the game itself and carry their own
vocabulary: the projection engine that advises managers, and the evaluation
apparatus that decides whether that engine is allowed to change.

## UI conventions

MUI `<Button>` is the house button component; plain `.btn` classes are legacy
(#309).

**Focus hand-off**:
When the control holding focus is removed from the page, focus moves to the
control that now stands for the same thing, or to a named fallback when there
is none. A move that removes the pressed row, a section that is drawn again in
another place and a list that is read again are all hand-offs.
_Avoid_: focus restore, focus management, focus rescue (the Draft room hook's
name)

## Language
Bold marks a headword and the Sense markers; a term in running prose is a capitalised plain word, and a capitalised term matching a headword refers to that entry.

### League and membership

**League**:
A private season-long competition a group of friends plays in. When its type
includes fantasy football it owns its own scoring rules, roster shape, schedule
and playoff structure; a pick'em league owns none of those.
_Avoid_: pool, group, room

**League write**:
A change to one League that is ordered against every other change to the
same League: two League writes never interleave, and nothing hears of one
before it commits. Every League write goes through one module, never a lock a
caller takes itself, and a League write started inside another runs within it
rather than ordering itself again (ADR 0070). A change confined to one Team
(its lineup, its Queue, its Called shot) is not a League write: it is ordered
against other changes to that Team instead. A Pick, a Draft act and a
Commissioner correction are each a League write, under their own names.
_Avoid_: League transaction, locked write

**League dashboard**:
One league's home page: its standings, this week's matchups and the league's
activity. Links to it are labelled Dashboard.
_Avoid_: league home, league page

**League type**:
The create-time, immutable choice of what a league plays: fantasy football,
NFL pick'em, or both. "Both" is a fantasy league with pick'em enabled from the
start, not a third structure; a pick'em league can never grow a fantasy side,
and it always has pick'em on: it is the league's only game, so the commissioner
cannot turn it off (only change how it scores).
After creation the only type fact a league carries is whether it is pick'em-only;
whether a fantasy league plays pick'em is a pick'em setting, one its commissioner
may turn on at any time, so it is never read back as the league's type.
_Avoid_: league kind, mode, format

**Manager**:
A person playing in a league. The human, as opposed to the entity they control.
_Avoid_: owner, member, user (one user account can manage teams in many leagues)

**Team**:
One manager's entry and identity in one league: the entity that appears in
standings, matchups and trophies. It controls a roster only in a fantasy
league; in a pick'em league it is a name and an avatar, nothing more. Teams
rows ARE league membership app-wide, so every league type creates one per
manager. A manager in three leagues has three teams. What a shared surface
may show of that identity is Team identity, a narrower term of its own.
_Avoid_: franchise, squad, roster (the roster is what a team holds, not the team)

**Team identity**:
The Team name and avatar a manager is known by on every surface shared with
other managers: standings, matchups, League chat, Pick history, readiness and
pick'em. It is the only identity such a surface may ever carry; a manager's
account identifier (email, username) stays confined to their own private
account chrome and is never exposed to another manager. A duplicate Team name
is still valid identity and never a reason to fall back to the account.
Commissioner-only chrome is such a surface too (#179): a commissioner is
another manager, so the co-commissioner roster, the promote and remove-a-team
pickers, Team locks and the join-request queue lead with the Team name and act
on the Team ID, never on a username. A join request has no Team yet, so it is
identified by the Team name it proposes. A non-member reading an invite
preview is further outside still and sees the commissioner's Team name, not
their username (#181). "Which of these is me" is always answered by comparing
Team IDs against the response's viewer-relative field, never by comparing
usernames or user IDs, which #115 removes from every league-shared payload.
Role disclosure is not an exception to this (#324). That a manager holds
commissioner power over you is real, it is not a secret, and every member may
see it; it is disclosed as a property of their Team, and the account behind
that Team is not handed over with the fact. A grant that no longer names a
Team has no identity to disclose and so discloses nothing, which is a
consequence of the rule and not a carve-out from it.
_Avoid_: display name, account identity (the thing this replaces), username

**League chat**:
The league-wide conversation among a league's members, carried wherever they
gather, including the Draft room. It is one conversation, not a separate
Draft-only channel: a message sent from the League Dashboard and one sent from
the Draft room belong to the same League chat. Every message carries Team
identity and no account identifier. League chat is for members only and is
never exposed through a public presenter link, which receives Draft activity
alone. A message over the character limit is refused, never shortened (#502).
_Avoid_: Draft chat (not a separate conversation), public chat, system message
(that is Draft activity)

**Membership**:
A manager's standing in one league: they are a member exactly when they hold a
team there, and the team is the only record of it. Membership is what every
league-scoped read and write is gated on. It underlies the commissioner role
(a commissioner is always a member, and losing the team loses the role), and
the league's creator always has it.
_Avoid_: access, participation, "having a roster" (a member of a pick'em-only
league holds none)

**Ban**:
A commissioner's ruling that one account, and any account on the same email
(ignoring case, a `+tag`, and Gmail dots), may never again hold a team in a
league. It is checked on every join path at admission and is shown to
commissioners by the Team name it was made against, never by account or email. Made
with Remove & ban: while the league is Removable the team is deleted;
afterwards the team stays and becomes a CPU-managed team. Lifting a ban lets
the account join again and never hands a team back (ADR 0068).
_Avoid_: block, kick

**CPU-managed team**:
A team with no manager (owner_id NULL), left behind when its manager was
banned after the draft or deleted their account. It stays in standings, matchups and the schedule; the
CPU starts its best available lineup each week and it makes no trades or
waiver claims. It is not a member of anything: it has no account (ADR 0068).
_Avoid_: bot, ghost team, orphan, abandoned team

**Commissioner**:
A manager authorized to administer a league, either its creator or someone the
creator has granted the role, a co-commissioner. Two powers stay with the
creator alone: deleting the league, and granting or revoking the role. One
protection stands alongside them: the creator's team cannot be removed by
anyone. Separately, no commissioner of either kind may remove their own team.
_Avoid_: admin, owner, moderator

**Grant**:
The record that a manager holds co-commissioner power in one league. Only the
creator makes one and only the creator revokes one; a grant also ends when its
holder's team is removed or the account is deleted. It is identified by the
Team it names and when it was made, not by the Team alone (Team names may
repeat) and not by the account. A grant whose Team is gone still exists and is
still revocable by a commissioner, but has no identity to show a member and is
invisible to them.
_Avoid_: role assignment, promotion, co-commissioner (the person, not the record)

**League phase**:
Where a league sits in its lifecycle: pre-draft, drafting, in-season, playoffs,
complete. Derived from the league's draft status and season state, never a
field of its own, and it answers league-level questions only: whether a team
may join, whether settings may still change, whether the season is live. The
draft's own turn-by-turn state is draft status, not phase. A pick'em-only
league has no draft and needs its own derivation: it is in-season from the
moment it is created, then complete, and never pre-draft or drafting.
Season operations are a phase rule too: they are unavailable to a league that
is pre-draft or drafting, because there are no rosters yet to schedule or
score. They become available the moment the draft completes, which is also
when the schedule is generated, on the same transaction that completes the
draft.
_Avoid_: league status, stage, state

**Season operations**:
The work a league's season needs once its draft is done: generating the
schedule, scoring each week, and finalizing a week to move the league on.
Grouped under one name because league phase governs all three with a single
rule, and because a pick'em-only league has no draft to wait for and so is
never held back by it.
_Avoid_: season engine (engine is the projection engine), season progression

**Opening week**:
The first NFL week a fantasy League plays: the earliest week with no kickoff
yet when its draft completes, in the NFL season in progress or next to start.
A League whose every regular-season week has kicked off cannot start its draft.
A draft that started before the League's last regular-season week kicked off and
completes after it opens that last week anyway; as in every week, a Player counts
for a Team only in a game that kicked off while the Team held him.
_Avoid_: start week, week one (a League may open later)

**Draft status**:
Where a draft sits in its own lifecycle: pending (not yet started), active
(picks are being made), complete. Owned and driven by the draft itself, and
read directly by the Draft room and the draft workflow. It is one input to
league phase, never a substitute for it: "may this pick be made" is a draft
question, "may a team join" is a phase question. A pick'em-only league has no
draft, so its draft status carries no meaning and is never read.
_Avoid_: draft phase, league status

**Joinable**:
A league that will accept a new team right now. A league with a fantasy side is
joinable only while pre-draft; a pick'em-only league is joinable from creation
until its season completes, and again once it rolls into a new season. Derived
from league phase, never stored, and it comes with a reason when it is false
(the draft has started, the season is complete) so the answer can be shown.
Whether one particular manager may join (already a member, league full,
approval required, not public) is a separate question layered on top.
_Avoid_: open (ambiguous with a public league or open slots), recruiting

**Removable**:
A league that will let a team be removed right now. A league with a fantasy
side is removable only while pre-draft, the mirror of joinable: once the draft
has started, its picks, rosters, schedule and lineups are a record that
removing a team would rewrite, so the answer is no and nothing is deleted. A
pick'em-only league has no draft and its teams stay removable. Derived from
league phase, never stored, and it comes with a reason when it is false (the
draft has started) so the disabled control can show it. Whether this
particular team may be removed (a commissioner never removes their own) is a
separate question layered on top.
_Avoid_: deletable, locked, kickable, "can be dropped" (dropping is a roster
move)

**Admission**:
Whether one particular manager may join a joinable league right now: they
are not already a member and the league is not full. The same rule on every
join path, decided at the moment the team is created, never when a request
was filed. How the manager arrived (an invite code, a public listing, an
approved request, creating the league) is their join path, not admission.
_Avoid_: eligibility, permission, joinable (that is the league-level answer)

**Join path**:
One of the four ways a manager comes to hold a team in a league: creating it,
entering an invite code, joining a public league directly, or having a join
request approved. Every path ends in the same act, creating the team, and
differs only in what must be true beforehand (the code matches, the league is
public, a commissioner approved).
_Avoid_: join method, join flow, signup

**League settings**:
What a commissioner can edit about a league: its name, size limits,
roster shape, scoring rules, season and playoff structure, waiver and trade
rules, and draft setup. Each setting answers two independent questions: when it
may still change (draft-frozen or administrative) and whether it exists at all
in a pick'em-only league (fantasy-only or not). Managers read the same thing on
the League Rules page, which is a presentation name, not a second concept.
_Avoid_: configuration, options, preferences, rules (unqualified; "League
Rules" names the page)

**Draft-frozen setting**:
A league setting that can no longer change once the draft starts, because the
draft was run under it: roster shape, scoring rules, season and playoff
structure, size limits and every draft setup setting. League phase owns when
the freeze applies, so a pick'em-only league, which has no draft, never freezes
anything. Managers see the refusal as "locked once the draft starts". The one change after that is the app's own, made as the draft starts: a playoff Teams setting above the Team count is lowered to it (see Playoff bracket). Unrelated
to the evaluation apparatus's freeze.
_Avoid_: locked setting (lock already names lineup, roster and keeper locks),
frozen (unqualified, in evaluation contexts)

**Administrative setting**:
A league setting that stays editable all season because nothing already played
depends on it: the league's name, its waiver rules and its trade rules.
_Avoid_: soft setting, mutable setting

**Fantasy-only setting**:
A league setting that configures machinery a pick'em-only league does not have,
so such a league refuses it outright rather than storing it: every setting
except the name and the size limits.
_Avoid_: roster setting (narrower), fantasy setting

**Best ball**:
A league mode in which nobody sets a lineup: each week the best legal lineup a
team could have started is the one that scores. Once the week settles, the
pool is the roster held through the week's last kickoff (ADR 0022).
_Avoid_: auto-lineup

**Action item**:
One thing a Manager must do in one of their leagues, computed on the server
from that league's current state (`GET /api/user/action-items`), typed, and
carrying the deadline it is due by where it has one. There are nine types:
`draft_live` (the league's draft is live), `lineup_problem` (a lineup problem
before the lock), `picks_open` (pick'em picks still to make), `trade_review`
(an accepted trade in its veto window the Manager has not voted on),
`seats_open` (a Commissioner's league short of teams before its draft),
`trade_offer` (a pending trade offered to the Manager's Team),
`join_requests` (join requests awaiting a Commissioner), `waiver_claims`
(pending claims before their Clear time) and `advance_week` (a Commissioner's
league whose current week is ready to advance, due at the next week's first
Kickoff). A Team with no Matchup in the League's current week gets no
`lineup_problem` item, whether that is a regular-season bye, a playoff bye or a
finished season. An Action item resolves when the
underlying state resolves (the lineup is fixed, the pick made, the vote cast),
never when a notification is read, so it is not read or dismissed, only
refetched. On Home the Manager's open Action items, ranked blocking, then timed
by deadline, then untimed, then info, are grouped into Plays.
_Avoid_: Next up (the retired Home nudge it replaced), notification (an event
that happened and can be read; an Action item is state that is still open)

**Play**:
One card on Home or the League dashboard that asks a Manager to act: the
Action items that share one lock, whatever their type and across leagues, or a
single Action item with no deadline, with a foot per Action item. Plays run
earliest lock first. An info item or a join request is never a Play; Home
shows those on the sideline. Home also shows the Manager's featured Draft as a
Play; the League dashboard shows only that league's Plays. A Play is never an
NFL play: a Scoring play, Moment play or Big play happens in an NFL game, and
the bare word "play" in this app's copy and code means this card.
_Avoid_: to-do, to-do list, task, move (as a name for the card)

**League card**:
One card per League on Home, stating the league's phase and, in season, this
week's Matchup or pick'em status; on game day a live Matchup or slate leads as
a tile. In a playoff week with no Matchup for the viewer's Team the card reads
**Playoff bye** (the Team holds a Playoff seed and has not yet played a game in
the bracket), **Consolation bye** (the same for a Consolation seed, in the
consolation bracket), or **Season over** (every other Team), with the second line
"Regular season: {rank} of {n}." for Season over. A regular-season week with no
Matchup still reads Bye week.
_Avoid_: league status card

### The NFL layer

**Player**:
A real NFL athlete. Team defenses are carried as players too, so this word
covers both.
_Avoid_: athlete, asset

**Identity set**:
Every record the app holds for one Player. The player sync knows a Player by
the id his feed gives him, so a feed that issues one athlete a second id leaves
two records for the same Player: same name, same position, same NFL team. A
question about a Player in a League (is he Rostered, is a claim pending on him)
is asked of his whole Identity set, so a second record does not let a Player be
Rostered twice in one League. A Trade is the exception: it moves the record the
giving Team already holds, and its receiving check reads that record alone.
_Avoid_: twin (a projection arm is a stored-history twin), duplicate, two-id
Player

**DEF**:
A team's defense and special teams, rostered and started as a single player.
A kick, punt or blocked-kick return touchdown scores as the DEF's defensive TD
(ruling, 2026-12-15), beside the returner's own return TD. The nflverse
correction counts every one (`special_teams_tds`). The Tank01 box (Live box
fallback and Final box) credits a returner's kick and punt return TDs beyond
his own `defTD`, so one that Tank01's `defTD` figure already includes is not
counted twice, and a blocked-kick return TD only when that figure includes it;
the ESPN box credits every kickoff, punt and blocked-punt return TD once (types
32, 34, 37), and a blocked or missed field goal returned for a TD only when its
defensive-TD figure includes it. A DEF's score can still rise at the correction.
_Avoid_: D/ST, defense (ambiguous against both the scoring category and IDP)

**Points allowed**:
A DEF's scoring input for points given up: every point on the scoreboard
against the team's own side, i.e. the opponent's full final score, including
points the opponent's own defense and special teams scored. All three
writers (the ESPN Live box, the Tank01 box — which serves both the Live box
fallback and the Final box — and the Tuesday/Wednesday nflverse correction)
produce this; none subtracts points scored by the opposing D/ST (ruling,
issue #1384 — the standard ESPN/Yahoo/Sleeper subtraction was considered and
rejected because Tank01's box carries no per-play attribution to compute it
exactly). The Tank01 writer falls back to Tank01's own approximate
`ptsAllowed` field only when its box carries no scoreboard total for that
side at all.
_Avoid_: points against (a manager's fantasy-standings figure — points
scored against their roster across the league, not an NFL game's score)

**IDP**:
Individual defensive players (DL, LB, DB) rostered as themselves rather than
rolled up into a DEF. An interception-return touchdown counts as both an
interception and a defensive TD (`idp.interception` +
`idp.interceptionReturnYards` + `idp.defensiveTD`), the same convention the
team DEF row uses for the same play (ruling, issue #1386). A kick or punt return touchdown is the returner's `returnTDs` and not his `idp.defensiveTD`, even when the Tank01 box or the ESPN box also books it in his defTD (ruling, issue #3435). A blocked-punt return touchdown is a return touchdown too, the returner's `returnTDs`, as nflverse books it in `special_teams_tds` and the Tuesday correction writes it (ruling, issue #3475).
_Avoid_: defensive player

**Slate**:
Every NFL game in one week.
_Avoid_: schedule (the schedule is the whole season), games list

**Waiver week**:
The Slate after the most recent Slate whose every game is final. It advances
only when the whole previous Slate is over, so it does not flip during Sunday's
games and it waits for a Tuesday game. It names the week of the public Waiver
Wire page's "Week N Waiver Targets" (#1829). Distinct from the calendar week
that `deriveNflWeek` reports, which rolls by last kickoff plus a grace period.
_Avoid_: current week (the calendar's word)

**Kickoff**:
The scheduled start of an NFL game. It is the clock every time-sensitive rule
keys off: lineup locks, pick'em locks and holdout capture deadlines.
_Avoid_: game time, start time

**Kickoff window**:
The games on a slate that share a kickoff time, read as a group: Thursday
night, Sunday early, Sunday late, Sunday night, Monday night. A game on any
other day (Thanksgiving Eve, Black Friday, a late-season Saturday) groups
under its day: Tuesday, Wednesday, Friday, Saturday. The board groups picks
by it in week order, and "the window locks" means every game in it has
kicked off.
_Avoid_: slot, wave, time slot

**Bye week**:
A week in which an NFL team does not play, so none of its players can score.
Derived from the season schedule rather than supplied.

**Situation**:
Where an in-progress NFL game stands beyond its clock and score: which team
has the ball, the down and distance, whether the ball is in the red zone,
the last play, and the home side's win probability as the scoreboard
computes it after that play. Read from the same scoreboard poll as the clock and
carried on the same live game row, so it reaches clients the way the clock
does.
_Avoid_: game state (the clock row as a whole), drive, play-by-play (the
Live box's source, not this)

**Line**:
The betting market's view of one NFL game: the spread and the total, read
from the free scoreboard once an hour as its own Sync run. A line is a
snapshot with a time; the newest one is the line.
_Avoid_: odds (the provider vocabulary), Vegas, over/under (the total's
market name, fine in copy, not as the term)

**Record**:
A team's win-loss summary going into a game, in three cuts: total, home and
road. The cut that informs a pick is the one the team is about to play in
(road for the visitor, home for the host), so a Venue that is neutral drops
the split and keeps the total.
_Avoid_: standing (that is the league table), form

**Venue**:
Where an NFL game is played: the stadium, whether it is indoor (weather does
not apply) and whether it is a neutral site (neither team is at home). The
key is the venue string nflverse writes into `nfl_games.venue`, never the team,
so a stadium two teams share is one Venue. Coordinates for the NWS weather
snapshot come from the static table in `venueCoordinates.js` (#1707): a point
for a US venue, `null` for a non-US or unknown one, which is skipped.
_Avoid_: stadium (fine in copy, not as the term), location

**Weather**:
A game's forecast, read from `game_weather_snapshots` at the nearest horizon.
A snapshot fetched more than 24 hours ago (or with no usable `fetched_at`)
reads as no forecast on every surface: the Decision card and the My Team Ledger
row carry their fields-null outdoor object and Pick'em carries `null`, exactly
as before a first forecast exists. The test is one pure helper,
`isWeatherFresh` in `nwsWeather.service.js` (#1930, #1941).
That table is refreshed by the weather snapshots Sync run (every 6 hours; each
run writes one bucket per game). A horizon bucket is a game's hours to
kickoff floored to a 6-hour step, and a snapshot is kept per game and bucket.
A run where NWS returned no forecast fails and retries next tick.
The Decision card, Pick'em and the start/sit card each read it independently
(#1294, no shared shape): the Decision card's wire carries six fields (`indoor`, `temperatureF`,
`windSpeedMph`, `windGustMph`, `precipitationProbability`, `shortForecast`),
every field present and nullable, `indoor` explicit, whenever a game exists;
Pick'em's wire carries four fields (`shortForecast`, `temperatureF`,
`windSpeedMph`, `precipitationProbability`) and is `null` outright for an
indoor game or a missing snapshot. The start/sit card's wire carries five
fields (`indoor`, `windSpeedMph`, `windGustMph`, `precipitationProbability`,
`shortForecast`) and shows a chip only outdoors, at 20 mph of wind or more and
at 60% precipitation or more. Each card's display thresholds are its own: the
15 mph wind and 30% precipitation ones belong to the Pick'em card alone, and
the Decision card applies no threshold to the values it shows, and shows
temperature, wind speed and the short forecast (`windGustMph` and
`precipitationProbability` reach it on the wire but are not displayed).
_Avoid_: forecast (fine in copy, not as the term)

**Broadcast**:
The national network or service carrying an NFL game.
_Avoid_: channel, TV, coverage

**Linescore**:
A side's points by period on the live game row, written once the game is
final.
_Avoid_: box score (the full stat line, not this), score (the running total,
not the by-period breakdown)

**Headline**:
The scoreboard's one-line summary of a final game, written once the game is
final.
_Avoid_: summary, recap (implies prose, not the scoreboard's one line)

**Implied team total**:
The points a Line expects one team to score: half the total, plus or minus
half the spread. Shown on the Decision card, never on a Ledger row.
_Avoid_: implied points, team projection (a projection is the engine's)

**Bye overlap**:
A candidate player sharing a bye week with one or more players already on a
team's roster. It is a neutral roster fact, not a judgment that the overlap is
harmful.
_Avoid_: bye collision, bye conflict

**Injury designation**:
What the injury feed says about a real player's availability: questionable,
doubtful, out, or injured reserve — or nothing, which means healthy. The feed
is ESPN's injuries document, with the team roster's injuries block as its
fallback for an athlete the document omits (ADR 0060, #2148). A fact about
the NFL world, written only by the feed sync, never by anything a manager
does in the app. Distinct from the IR slot, which is a place in a
lineup; a player can carry the injured-reserve designation while never
occupying an IR slot, and vice versa is exactly what enforcement exists to
prevent.
_Avoid_: injury status (the column name, not the concept), IR (unqualified —
ambiguous with the slot)

**No NFL team**:
A player who has left the NFL — released, retired, or otherwise on no NFL
team's roster. The roster is ESPN's: the 32 team rosters the daily player sync
reads, where the active roster, the practice squad and reserve all count as
being on it. A fact about the NFL world, written only by the daily player sync
(never the injury sync, and never anything a manager does), which clears
`nfl_team` to null for such a player only when the sweep is complete, all 32
teams having answered with rows; a sweep with a gap (a team failed or answered
empty) clears nobody, recorded as `rosterComplete: false` on that run's Sync
run row. The clear is itself deferred, label kept exactly as
stored, while the player's own team has a kicked-off game in an open week (a
live league's own current season and week): the lineup lock question reads
this same column live, so clearing mid-lock would unlock a slot whose game
has already been played. An open week holds this way only while it is still
within one NFL week of the calendar — the week in play and the week just
finished, one week of grace for a commissioner who has not advanced yet
(#1391); a league two or more weeks behind the calendar holds nobody's label.
A season's own LAST week (its championship, whenever the bracket reaches it)
has no following week to hold that same grace, so it keeps it measured from
its own last kickoff instead: one more NFL week past that kickoff, and only
then does the season hold nobody's label. Both cases clear their candidates
normally instead of deferring. A deferred row is retried, and cleared or
deferred again, on the pass's next run. Once cleared,
purely a display fact: the lineup card shows `FA` in place of the team badge,
and nothing about it locks a slot or refuses a start. The one number it does
withhold is the Upgrade, which is undefined for such a player (he has no
game to score in), even though his Weekly projection still reads his old
per-game pace until the next engine version (ADR 0044); his Game status is
hard-unavailable (`no_team`) like a bye, so the Optimizer never starts him. Distinct from Free
agent, below, which is about league Availability — a player can have no NFL
team while rostered on a fantasy team, and a true Free agent (no waiver hold
open) almost always still carries an NFL team.
_Avoid_: free agent (the league-availability term, below; `FA` is fine as
badge copy, never as the concept in code or docs), released, retired,
dropped (a fantasy-roster word, ambiguous here)

**Sync run**:
One execution of a feed sync (injuries, ADP, schedule, players, week stats)
or of a scheduled maintenance pass that must run once a day across worker
restarts (the nightly projection fill, the Tue/Wed stat-correction pass, the
daily retention pass) or
on its own interval (the weather snapshots refresh, every 6 hours), recorded
whether it succeeded, was refused, or failed, and with the reason when it did
not succeed. A weather snapshots run that succeeds without fetching anything
because `NWS_USER_AGENT` is unset is `ok` in the table, but the scheduler
status reports its outcome as `unconfigured`, never `ok` (#1930). A Sync
run's outcome is one typed status: `ok`, `refused`, `fetch_failed`,
`bad_response`, `write_failed` or `unconfigured`; the cadence gate reads it, so
a refused run settles its job's cadence period (a day for `utc-day` jobs, the
interval for `{ ms }` jobs) and a failed one is retried on the next tick unless
the job passes `retryMs` (`adp`, `stat-corrections`, `players` and `schedule`
do; ADR 0036). The
scheduler status and the health probe read the latest Sync run for a job; "last
successful sync" means the latest one that succeeded, not the latest one that
ran (ADR 0036). The stat-correction pass
wipes every Weekly projection run from the corrected week+1 onward, so a
`stat-corrections` run newer than the last `nightly-projection-run` means a
refill is owed, and the fill runs at the end of the next tick instead of
waiting for its off-peak window.
_Avoid_: sync job (the code, not one execution of it), data sync run (the
table name), poll (the Live box cadence, not a feed sync)

**Team code**:
The canonical abbreviation an NFL team is identified by once it has been
folded through `fn_normalize_nfl_team` in SQL or `nflTeam.js` in JavaScript:
WAS for Washington, never WSH. It is the only vocabulary in which two team
columns may be compared or a map may be keyed. The one exception is a pairing
where both sides are known to hold a single writer's raw spelling, and such a
site must say so and name its partner. It is also the only vocabulary a team
or opponent code may leave the server in: a player, a starter row, a lineup
entry or a scoring play always carries a Team code, never the raw spelling
underneath it (#1136).
_Avoid_: abbreviation, abbr, team (unqualified), nfl_team (the column, whose
contents are raw)

**Raw team code**:
Whatever a team column actually holds before folding, which no column
declares: Tank01's own spelling in `nfl_games` (WSH), a full team name for a
DEF unit in `players` (Washington Commanders), a pre-relocation code in a
historical row (SD, OAK, STL). Raw codes are written, and displayed only
where the raw row itself is the subject, a schedule or sync admin view; a
team or opponent code that leaves the server on a player, a starter, a
lineup entry or a scoring play is a Team code, never this (#1136). Never
joined on or keyed by. Uniqueness on `nfl_games` is enforced on the team
code, not the raw code (ADR 0011).
_Avoid_: team code (unqualified) when describing what a column contains

### Draft

**Draft**:
The live event in which teams claim players, under the league's draft type
and draft rotation.

**Draft timezone**:
The nullable IANA timezone a commissioner selects and confirms for a league's
draft, stored beside its UTC instant rather than inferred from any manager's
browser. A legacy schedule with none set displays honestly as UTC. Clearing
the draft date clears the timezone with it, but changing only the timezone
never resets instant-based reminders. Every manager still sees the draft in
their own local time first; the draft timezone is the league's shared
secondary reference, not a replacement for it.
_Avoid_: local time (the viewer's own zone, always shown primary), browser
timezone

**Draft board**:
The team-by-round matrix of committed picks. Pick history is the chronological
view of those same picks, not another draft board.
_Avoid_: pick history, player pool

**Draft room**:
The live page where a league's members follow the Draft and make Picks while
it is running. The Draft board, the player pool, League chat and Draft
activity are panels inside it; the presenter link is a separate public view
of the same Draft, not the room.
_Avoid_: draft board (one panel inside the room), draft page, draft screen

**Draft type**:
How a league's draft is conducted, chosen before it starts: snake (teams pick
in turn on a clock), auction (teams bid from a salary cap), autopick (every
pick is made by autopick at once, no clock) or offline (the commissioner
records picks made elsewhere, no clock). A draft-frozen setting.
_Avoid_: draft format, draft mode

**Draft rotation**:
The order in which turns come around in a snake, autopick or offline draft:
snake (the order reverses every round) or linear (the same order every round).
An auction has no rotation. A draft-frozen setting.
_Avoid_: order format, draft order (a term of its own: which team holds which
slot)

**Draft order**:
Which team holds which slot in a draft: the sequence the first round follows,
from which the draft rotation derives every later round. Settled before the
draft starts and unchanged once it has. A manager's upcoming picks are
positions in this order, not a separate thing, and neither is the live
near-term view of it: a panel showing which picks come next is this order
windowed at the current pick, derived and never stored. "Upcoming" is copy
over this concept, not a concept of its own.
_Avoid_: draft rotation (that is how turns come around, snake or linear), pick
order, slot order

**Readiness**:
Which teams have declared themselves ready for a pending draft, counted
against the Teams in the league, not against its configured size: a Team that
has not joined has not declined to be ready, and an empty slot cannot appear
in either list. That the league is not yet full is a separate fact. A fact of
the pending lobby only; it has no meaning once the draft starts. A team that
has not declared is Not ready, and once most teams are ready that group, not
the ready one, is the exception worth naming.
_Avoid_: holdout (Holdout ledger is an Evaluation term), ready status, lobby
status

**Auction draft**:
The draft type in which teams bid salary-cap dollars for each nominated player
instead of picking in turn. Its settings can be saved, but a live auction
cannot yet be scheduled or started.
_Avoid_: salary-cap draft (fine in copy, not as the term), FAAB (that is a
waiver rule, not a draft)

**On the clock**:
The team whose turn it is to pick, and the timer bounding that turn.
_Avoid_: current picker

**Pick clock**:
The timer lifecycle of one turn: armed when a team comes on the clock,
cleared while the draft is paused, and discharged by that team's Pick or by
Autopick when it expires. One rule arms it everywhere, resume included: an
Autodraft team gets the short delay, a timed team gets the full pick time,
an untimed team gets no clock. Pausing forgives elapsed time rather than
preserving it. Repeated consecutive expiries are its consequence too: they
are what places a team into Autodraft. A team that departs while on the clock
of an active, unpaused draft re-arms it on the Autodraft delay.
_Avoid_: countdown (the display), deadline (the stored instant, not the
concept), pick timer

**Overdue**:
A Pick clock whose deadline has passed and which has not been discharged
within the tolerance the server allows itself. Expiry alone is not Overdue;
a clock is normally discharged within moments of expiring. An Overdue clock
is an operational condition for the operator, never a Draft event: it writes
no Draft activity and the room only stops treating the moment as urgent.
_Avoid_: stalled (that is the nothing-draftable pause), stuck, late clock

**Pick**:
A team's committed claim of one player during a draft. Once accepted it
advances the shared draft state and cannot be undone by the manager who made
it; commissioner correction is a separate administrative act. A Pick is made
only while the draft is active: a player added after the draft completes is a
Free agent acquisition, not a Pick, and it is never part of the Draft record.
A Pick is made by the Team's Manager, by Autopick, or by a Commissioner
entering an offline draft's picks for whichever Team is on the clock.
_Avoid_: selection, reversible pick, free-agent add (a post-draft acquisition,
not a Pick)

**Draft activity**:
The chronological record of consequential shared Draft events: Draft start,
each Pick, pause and resume, and commissioner correction. It is distinct from
League chat and is never authored by a manager. It is append-only through
correction: a correction adds a new entry and never rewrites or erases the
original Pick entry. It is the only Draft-room feed a public presenter link
receives, so it carries Team identity and no account identifier.
_Avoid_: system message, chat message, Pick history (which is Pick-only and
lives in the Draft board)

**Draft act**:
A lifecycle operation on a Draft, made as a League write that also narrates to
the Draft room: it serializes on the League row, runs the
caller's mutations on that locked client, commits, and only then fans out to
the room in one order. `runDraftAct` (`server/services/draftAct.service.js`)
is the only way to perform one; a caller supplies an act body and never opens
its own connection, takes its own lock, or chooses the fan-out order. Pause,
resume, autodraft toggle, reset, the clock change, readiness, the draft order
and the keepers save are each a named operation of that module; a Pick is not
one (pick.service.js owns landing a Pick on its own commit-and-fan-out, ADR 0025).
_Avoid_: administrative act (Pick correction is that, not a Draft act),
transaction (the lock and commit are how it works, not what it is)

**board fact**:
A room broadcast that reports Draft state rather than narration: a named
method on the Draft room broadcast adapter (ADR 0025) that a Draft act may
list in its `broadcasts`, as opposed to narration, which travels through the
act's `activity` and is always emitted as `activityAppended`. Which module
owns which board fact is a standing ownership ruling, not a matter of what a
given caller happens to request; see ADR 0025's amendments for the
full list and reasons. A Draft act may only emit `stateChanged`.
_Avoid_: event, broadcast (unqualified; the adapter has other room traffic),
domain event

**board version**:
The order of Draft state as the room hears it. Every Draft state broadcast
carries one; it advances on every change to Draft state (a Pick, a pause or
resume, an Autodraft toggle, a reset, a Commissioner correction), and a
client never applies an older Draft state over a newer one. The one exception:
a client with no League yet takes its first Draft state at any version, and keeps
the higher version after that (#2765). It is distinct
from the League feed sequence, which Draft activity and chat share and which
does not move when a change writes neither.
_Avoid_: seq (the League feed sequence), revision

**Presenter**:
This term carries two senses, numbered below. A reader tells them apart by
what the word describes and never by which directory the file sits in, by
asking one question: is a person looking, or is code wired to it? Sense 1
is a person, or the account-less viewing product a person uses: the
anonymous viewer of a league's Draft through its share link, the presenter
link, board and feed that viewer holds or is shown, a presenter paired with
a member or contrasted with an account holder, and a presenter listed among
the Draft surfaces a viewer watches. Sense 2 is a code role, named by its
position relative to a module: a thin view that fronts a pure module or
hook, a component that consumes a hook's or provider's result, a view that
owns its own render state (clearing an input, drawing a derived value), a
provider that other components reach, and the Draft assistant's per-venue
presenter defined below. When a phrase could read either way, let the far
side of the word decide: a person or an audience there is sense 1, a
module, hook, provider or component there is sense 2. A new comment that
could still be read either way, anywhere in the tree, says "presenter
(sense 1)" or "the share-link presenter", or "presenter (sense 2)" or
"venue presenter", instead of the bare word.

**Sense 1**: An anonymous viewer of a league's Draft through its share link (the presenter
link), holding no account and belonging to no league. A presenter is whoever
holds the link, authorized by the opaque draft share token alone and scoped to
exactly that one league. A presenter sees the read-only Draft board and the
Draft-activity feed (On the clock, the committed Picks and the Draft lifecycle)
and nothing else: never League chat, unread state, a message composer, a
commissioner-hidden tombstone, or any account identity. Team identity is the
only actor identity a presenter is shown. Because a presenter carries no session,
it cannot reach a member route or the Draft socket, so it can neither join the
chat send path nor hold commissioner controls; that refusal is structural, not a
hidden affordance. A commissioner-hidden chat message never sits in a presenter's
feed at all, so a presenter sees no tombstone and no gap where one would be: chat,
hidden or not, is simply absent from the Draft-activity feed the presenter reads.
_Avoid_: spectator, guest, viewer account (a presenter has no account), broadcast
link

**Sense 2**: A thin view that fronts a pure module, the general architectural sense set
out above. Its worked example is the Draft assistant's venue-specific view
that sits between the pure facts builder (a room or Sim `*AssistantFacts`
module) and the pure line generator, `lineFor()`. One presenter engine
exists per venue, the Draft room and the Draft Sim, each mounted once and
sharing one line generator and one polite region; the room realises its
engine as a provider plus thin consumer pieces (a region, a rail panel, a
banner line, a toggle) that share it, while the Sim realises its engine as
one panel component. The presenter owns the trigger decisions common to
both venues: whether a line fires at all, the once-per-turn urgent gate,
the turn-boundary reset, and the selection cooldown; the Queue-snipe check
is the Draft room's alone, since the Sim has no Queue. Once a trigger
fires, the presenter calls the builder to shape the facts object and hands
it to `lineFor()`. The builder shapes the facts; the Sim's builder may
itself decline, returning null when the fact it needs is absent, while the
room's builder always returns a facts object. The line generator owns line
selection, including the per-draft no-repeat pool that keeps a trigger from
reusing a line until its pool is exhausted.
_Avoid_: view component, renderer

**Legacy feed entry**:
A chat message or Pick that existed before the Draft room's combined feed and
was backfilled into it as an observable fact, keeping its original source id and
timestamp and marked legacy. Legacy entries are ordered among each other by one
synthetic per-league chronology: by timestamp, and at an equal instant a Pick
before a chat message, then by source id. What was never recorded (a historical
pause, resume, correction, reset, or whether a Pick was an autopick) is left
unstated, never fabricated. A keeper is NOT a legacy Pick entry: keepers are
pre-filled at draft start rather than committed through the live Pick path, which
writes no Draft activity for them, so the legacy backfill omits them too and a
keeper league's combined feed shows no keeper Picks (they remain in the Draft
board's Pick history).
_Avoid_: imported message, migrated pick (they are legacy facts, not re-authored
ones), backfilled draft (a draft is not an entry)

**Cutover boundary**:
The single per-league marker that separates synthetic legacy ordering from
authoritative live ordering in the combined feed. It sits just after a league's
legacy set; every entry before it is legacy, and every entry after it is a live
event ordered by the shared per-league sequence. It is a Draft-activity entry
but not a Draft event, carries no Team or Pick facts, and is itself never
legacy.
_Avoid_: cutover pick, migration marker, divider (a presentation word, not the
fact)

**Commissioner correction**:
The administrative act by which a commissioner records a reason, then
pauses an active Draft and reverses only its latest non-keeper Pick as one
atomic act, leaving the Draft paused until a commissioner resumes. It is the
separate administrative act the Pick definition refers to: it adds Draft
activity and never erases the original Pick entry, it is not a manager undo,
and it cannot cross a Keeper.
_Avoid_: manager undo, rewind, arbitrary rollback

**Autopick**:
The single act of the server making a team's pick when its clock expires: the
first eligible player from that team's queue, otherwise the best available who
fills a Starting need, otherwise the best available. A kicker or defense is
offered only in the last three rounds, unless the team has no more picks left
than open Starting needs, in which case it fills them, or nothing else remains
to draft. Autopick never refuses to pick because the market is thin; that is a
draft-start concern. An Autopick acts only for the turn whose Pick clock
expired; a firing whose clock has since been re-armed (by a Pick, an undo, a
resume or an Autodraft toggle) does nothing. A position the League cannot roster
(no starting slot takes it) comes after every rosterable player, null-team
players included. The team's queue is not bounded by the candidate limit: a
cap-blocked queue entry does not use up the board's. A Player whose Identity
set is already Rostered in the League is never offered.
_Avoid_: autodraft (that is the standing mode, not the act)

**Best available**:
The order in which players are offered when nobody has expressed a preference:
by ADP where the market has one, then by last completed season's fantasy
points, then by name. It is the fallback behind autopick and the order of the
draft pool, and it is never the database's own ordering: a player the market
has not ranked but who produced last season comes before one who did neither.
A player with no NFL team comes after every player with one.
_Avoid_: default rank (a column, and an empty one), top available, BPA

**Draft pool**:
The board a Draft Sim drafts from: every player the market ranks (has an ADP)
or who produced last completed season, in best-available order, plus the IDP
tranche when the template needs it. Membership is that rule, never a count:
a player a mock draft could plausibly reach is in it, and a player in it can
be found by search. The Draft room's available players are the real league's
equivalent and are paged from the whole player table instead.
_Avoid_: player pool, top N, the board (that is the Draft board, committed picks)

**Autodraft**:
A standing mode a team can be placed in so that every remaining pick is made by
autopick immediately, without waiting out the clock. An autopick draft cannot
switch it off. A reset leaves a CPU-managed team on it. Correcting the Autopick
that tripped its team into it clears it, with the timeout streak.
_Avoid_: autopick

**Queue**:
A team's private ordered list of the players it wants next. Feeds autopick.
_Avoid_: watchlist, wishlist

**Keeper**:
A player a team carries over from the prior season into the new draft, at the
cost of a draft pick.

**ADP**:
Average draft position: where the wider fantasy market drafts a player. A market
reference, deliberately distinct from this app's own ranking of him. One market
serves every league: half-PPR, twelve teams, refreshed daily, and a league
cannot start its draft while fewer than a hundred players carry one. The sync
itself refuses to write when fewer than that many of the fetched players
match a roster row, so it can never commit a near-empty market as a
successful run.
_Avoid_: rank, position rank

**Draft grade**:
A letter grade assessing a team's completed draft. It is earned from Net vs
ADP, z-scored against the rest of the league. Projected roster value is a
separate team stat and is never the grade's input.

**Net vs ADP**:
The sum, across one team's picks, of how far each pick beat its market ADP
(ADP minus pick number, negated so higher is better). A steal is the pick
furthest below its ADP, a reach the pick furthest above it. A market measure
of the draft, not a season-forward one, so it is not Draft value. The Draft
Sim's "Market delta" is the same sum before negation (lower is better there).
_Avoid_: draft value, roster value, steal score

**Draft value**:
A season-forward assessment of what a player is worth to a drafting team,
weighed against where he is actually going (ADP) and what round remains to
spend. It does not exist yet: no approved season-forward producer backs it,
so no surface may present 17-game pace, ADP or any other historical number as
Draft value until one does. Naming it here reserves the term so a future
producer is not built under a borrowed name.
_Avoid_: value (unqualified), tier, treating 17-game pace or ADP as a stand-in

**Draft Sim**:
A solo practice draft against CPU opponents. It never touches a real league.
_Avoid_: mock draft

**Draft assistant**:
A private, opt-in voice in the Draft room and the Draft Sim that comments on
a manager's own Picks, Queue and Pick clock over approved measures (ADP,
steal and reach, Starting need, Autopick). It never ranks, recommends or
alters Best available, presents nothing as Draft value, and is never shown to
a presenter (sense 1, the share-link viewer). "Polk High Legend" is the name
of its first Voice, not of the assistant.
_Avoid_: bot, advisor, coach, recommendation engine, commentary feed (Draft
activity is the shared feed; the assistant is private)

### Roster and lineup

**Roster**:
Every player a team holds, starters and bench and IR together.
_Avoid_: lineup

**Lineup**:
The subset of a roster a team starts in one week, one player per starting slot.
Also the surface where a manager sets it: the page is called Lineup, and its
heading is the team's name.
_Avoid_: roster, starting roster, My Team (a third name for the surface), Team
page

**Unavailable**:
A player who cannot play this week: on bye, Out, on IR, with No NFL team, on
the Practice squad or suspended (NFL roster status). Their projection counts
as zero wherever a total is summed, they are never among the Players
remaining, and every surface shows the reason ("on bye", "out", "on IR", "no
team", "practice squad", "suspended") instead of a number. A suspended player
is not IR-eligible: IR stays the injury designations O and IR. One verdict, read from the same facts
everywhere (bye, injury designation, NFL team, NFL roster status): the Optimizer, the Expected
final, the Lineup, the Decision card and the Players page never decide it
separately. Questionable and Doubtful are not unavailable.
_Avoid_: inactive, injured

**Start verdict**:
The one answer, per player per week, to whether he may be started and
recommended, and why. It has three outcomes: Unavailable, Not recommended
(startable if a manager insists, never auto-recommended), and Recommendable.
Not recommended has two kinds of reason: his number does not speak to
whether he plays (Position-baseline projection, Backup quarterback; he has
no Upgrade), or his number stands but he may not play (Doubtful, a
Questionable player with no practice all week). Every surface that shows or
acts on it reads the same verdict and none re-decides it; a surface may
ignore an outcome it has no use for, as a Lineup problem ignores Not
recommended, and only the Start/sit advice acts on no practice all week (ADR
0056). It is a fact about the player, never about his Lineup entry: whether
that entry is locked is a Lineup lock fact read beside the verdict, not part
of it.
_Avoid_: availability verdict (Availability is the league state), verdict
reason

**Ledger row**:
The single row presentation every occupied Lineup row uses, whether
Starter, Bench, or IR: slot, profile image with the NFL team's colour, name
with injury designation and lock, position and Team code, the Game cell,
the Edge line, projection and points. Tapping a player's name opens the
Decision card; the one tap on the row itself is swap-select, on every form
factor (#1240 ruling). Trade, Drop and acquisition detail live on the
Decision card, and Undo stays a toast after a drop. The points figure is
blank until the player's game kicks off and 0.0 from then until he scores: a
player who has not taken the field has no points yet, unlike a Team, whose
Matchup score is 0.0 from the moment the Matchup exists. It
names a row shape, not a screen: it is distinct from Roster (everything a
team holds) and Lineup (the surface that presents rows in this shape). It
supersedes the Roster Management presentation, which descended from the
Roster Management table Lineup absorbed and removed (spec #575, ADR 0019);
the sentence-case form 'Roster management' survives only as that removed
table's historical accessible name, used in the Lineup test suite's
assertion that no such table remains.
_Avoid_: Roster Management presentation (superseded), lineup row, player
row, Roster, Lineup, a separate Roster Management table

**Game cell**:
The part of a Ledger row that says where the player's NFL game stands this
week: before kickoff the opponent, kickoff, spread, total and weather; during
the game the clock, score and situation; after it the final score. An
Unavailable player's Game cell carries the reason instead.
_Avoid_: matchup column (a Matchup is the fantasy pairing), status cell

**Edge line**:
The one line on a Ledger row that answers "why start him": in priority
order, the injury designation with its detail; a bench player projecting
above the starter at his slot; the largest Factor in the player's Weekly
projection; pace against projection while live; beat or under projection
once final. One line, never a list.
_Avoid_: insight, note, reason column, matchup rank (the engine's opponent
Factor is the source, not a separate defense-versus-position table)

**Decision card**:
The player detail a manager opens from any surface that names a player: a
drawer on desktop, a sheet on a phone. It carries the injury designation and
detail, the game with implied team total and weather, the Weekly projection
with its Floor and Ceiling, its Volatility tag and Threshold probabilities
(spec #1845), the largest Factor's explanation, Usage, Rest of
season, Ownership, the Season summary for every season on record, the
eighteen-week bars for the current season, the game log for the season the
manager picks, and an action bar that follows the player's context: bench options with Trade and
Drop on your own player, Add, Claim or Propose trade on anyone else's, and
Draft with Queue in the Draft room. It replaces the player quick view on
every surface, the Draft room included (#1313, ADR 0040).
_Avoid_: player drawer, player sheet, player card, quick view

**Watch**:
A manager's own mark on a player, held per team - a manager with two teams
keeps two independent marks - and set from the Decision card or any player
row; its state reads Watching. A Watch orders nothing and feeds no autopick,
which is what separates it from the Queue. Its only reason to exist is
staying in view: the Players list's own Watching toggle, the Decision
card's Watch/Watching action and the Watch checkbox on each Players row are
its three surfaces. Stored in
`player_watchlist`, named as its own source the way Weather's entry names
`game_weather_snapshots`.
_Avoid_: watchlist (in prose and copy), favourite, star, follow

**Season summary**:
One season of a player under this league's scoring: games, season points,
points per game, position rank and ADP, then each stat column of its game
log summed over that season. The Decision card lists one per season on
record, newest first, as the Season totals table on its Stats tab, one row
per season, so a season in progress reads beside the finished ones in the
same points. ADP is the draft market's number for that season and is not
rescored; a season with no ADP on record shows none.
_Avoid_: season stats (the raw stat line), career

**Season pick**:
The season a manager has chosen on the Decision card, from a row of season
chips on its Game log tab; the chips drive only the game log. The
eighteen-week bars on the Overview tab always show the current season. The
card's Overview, Game log and Stats tabs are not a season tab. The current
season is picked when the card opens. A past season has actual weeks only.
_Avoid_: season toggle, season tab, year filter

**Usage**:
A player's opportunity counts from the week stats feed, shown on the
Decision card for the last three weeks beside the season average: targets,
carries, air yards, snaps with snap share (nflverse `snap_counts`, from PFR:
offense side for skill positions, defense side for IDP), target share and
fantasy points. Distinct from the engine's usage blend,
which is a Factor.
**Opponent rank vs position** is the Usage tile's line for the next three
weeks: each opponent's 1-based rank among defenses by fantasy points allowed
per game to the player's position group under the league's scoring rules
(rank 1 allows the most, the easiest matchup; ties share the lower rank; a
bye has no entry). A fact read from the season's stats, not the engine's
shrunk opponent Factor.
_Avoid_: opportunity, workload

**Bye cluster**:
Two or more rostered players, IR excluded, sharing one future bye week
inside the next seven weeks. The count carries the judgment: two is worth
noticing, three or more is a warning. Distinct from Bye overlap, which is a
neutral fact about one candidate.
_Avoid_: bye clustering, bye conflict, bye collision

**Lineup entry**:
One player's slot on one team's lineup card for one week. A lineup entry
follows the roster: when a team loses a player, his entries for future weeks
are removed, and his current-week entry is removed unless his game has already
kicked off, in which case it stays as the record of the week as played. A week
whose matchup has settled keeps its entries whatever the schedule says about
kickoff: a settled week is scored from those entries alone, so removing one
changes a score the league has already been told. A surviving entry therefore
means the player was on that roster at kickoff, and a starting slot it
occupies is spent for that week: the settle pass will score the surviving row,
so no save, manager or commissioner, may seat a replacement beside it (#627).
Only undoing a drop ever puts
an entry back where it was, and the only slot it puts back is IR: the undo
replays the stash the drop interrupted, and only while that stash is still
valid. Anything else, an undo of a stash that stopped qualifying included,
benches the player like any other acquisition.
A week's entries begin as a copy of the team's latest earlier week, taken when
the week becomes current or when a save first touches it, whichever comes
first. Looking at a later week shows that copy and keeps nothing, so a later
week follows this week's saves until the manager saves the later week itself
(#3377). A later week already saved keeps its slots; two things still reach it
from an earlier week's save: a commissioner attestation granted or ended
there, and a player leaving IR, who is benched in the later week too.
_Avoid_: lineup row, stale row

**Tenure**:
One team's continuous holding of one player, from the move that brought him
onto the roster to the move that took him off. A player who leaves and returns
has two tenures. Whether a team held a player at a kickoff is a question about
his tenures, never about his lineup entries.
_Avoid_: membership (a manager's standing in a league), stint, ownership
period

**Slot**:
A named place on the lineup card with its own eligibility rule (QB, RB, WR, TE,
FLEX, K, DEF, plus BENCH and IR). Configurable per league. A position is a
property of a player; a slot is a place in a lineup.
_Avoid_: position

**Roster template**:
A league's ordered list of Slots, each with the positions it accepts and how
many of it a lineup holds. One rule answers both "may this position sit in
this Slot" and "which Slots fit this player"; BENCH and IR accept anyone.
Every surface that asks either question, the Lineup, the Decision card, the
draft simulator, the Team summary and the Players page, asks the same rule.
_Avoid_: lineup settings, roster slots (the wire column), slot config,
position limits

**Position cap**:
The most players at one position a Team may roster, set by the
commissioner. It holds all season on every acquisition: a draft Pick, a free
agent add, a Waiver claim and a Trade, where a drop at the same position frees
a place. A Waiver claim that would break it is refused when it is made or
edited, and checked again when claims process. A Team already over a cap keeps
its players but adds none at that position until it is under. A commissioner's
forced move is not held to it.
_Avoid_: position limits (that phrasing names the Roster template), positional
max

**Rosterable position**:
A position at least one starting slot in the league's roster template
accepts, once group keys (DL, LB, DB) are expanded to their member codes.
Bench, IR and taxi slots do not count. A league is an IDP league exactly
when DL, LB or DB is rosterable; there is no separate flag. The Players page
in a league lists only players at rosterable positions, offers one filter
chip per starting slot key in a fixed canonical order, and expands a
flex-type chip (FLEX, SFLX, DL, LB, DB) to the union of the positions its
slot accepts. Without a league, or with an empty roster template, the page
behaves as a league that rosters every canonical position.
_Avoid_: IDP league flag, IDP toggle, eligible position (that is a slot's
rule; rosterable is the league-wide union)

**Starting need**:
How many more players at a slot a team still needs to fill its configured
starting lineup, derived live from the league's own starting slots rather than
a fixed roster template. Bench capacity is a separate summary and IR is
excluded, so neither is counted as a starting need.
_Avoid_: roster need, position need

**Draft roster size**:
The number of roster spots a league drafts for: its starters plus its bench.
IR slots are not drafted, so this is the planned round count before a draft
starts and the bound a keeper's round must fit inside.
_Avoid_: roster limit (the IR-inclusive total), roster size (unqualified)

**Draft rounds**:
The number of player-claiming rounds in one draft. A pending draft derives it
from draft roster size; starting the draft fixes it, and an active or
completed draft never recomputes it from later settings (ADR 0005).
_Avoid_: roster limit, current roster size

**Roster capacity**:
How many players a team may hold right now: its draft roster size, plus one
for each IR-eligible player currently stashed in an IR slot, up to the
league's IR slot count. Capacity is earned by the act of stashing and lost
when the stash empties or its occupant stops being IR-eligible - it is never
a standing entitlement. A commissioner may attest a player IR-eligible when
the feed is wrong, and that attested stash grants capacity like any other.
A player a team acquires - by waiver, trade, commissioner add or free agency -
always arrives on the bench and earns nothing; only undoing a drop returns a
player to the stash it interrupted. Every surface that tells a manager how
full a roster is names this number, never the roster limit: the league detail
payload carries it per team as roster_capacity beside roster_count, and the
Players list context as rosterCapacity beside rosterCount (#1475).
_Avoid_: roster limit, effective limit

**Roster fit**:
Whether a Team's roster stays within its Roster capacity and every Position
cap after a set of adds and drops, the drops counted first. One answer serves
every acquisition the Position cap holds on: a draft Pick, a free agent add, a
Waiver claim when it is made, edited and processed, and a Trade when it
executes. A commissioner's forced move skips the Position caps but must still
fit Roster capacity.
_Avoid_: roster check, capacity check (Roster capacity is one half of it)

**IR-eligible**:
A player whose current injury designation (out or injured reserve) qualifies
him to occupy an IR slot. Eligibility is a live property of the player, not a
grant to the team: it is checked when a manager places him on IR, and losing
it while stashed is what flags the roster for resolution. Resolution is the
occupant leaving IR, and a full bench never wedges it: the save that moves
him to the bench is forgiven one bench seat for him, leaving an inherited
overflow of one that later saves tolerate, so a drop is a choice rather than
a prerequisite (#1480).
_Avoid_: injured (too broad — questionable and doubtful players are injured
but not IR-eligible), stashable

**Attested stash**:
An IR stash the commissioner has vouched for because the injury feed is
wrong about its occupant, recorded on the lineup entry by the force-set
path and, when an undoable drop interrupts it, copied onto the dropped
player's waiver hold so an Undo drop can put it back.
A waiver-claim drop is not undoable and copies nothing. A stash is
valid when its occupant is IR-eligible or the entry is attested; a valid
stash grants capacity, is never flagged or nagged, and carries forward across
weeks. The attestation ends the moment the manager makes any slot move on
that player - from that week forward, never retroactively - after which the
normal eligibility gate governs.
_Avoid_: forced stash, override flag

**Lineup lock**:
The moment a player can no longer be moved into or out of a lineup, namely his
own game's kickoff. In a standard lineup, a manager may still move a
non-IR-eligible player from IR to BENCH to resolve the stash. That exception
does not apply in best ball, where BENCH participates in scoring; every other
move remains locked. Locks are per player, not per week.
_Avoid_: roster lock

**Next lock**:
The earliest Lineup lock still ahead among a lineup's players; none after the
lineup's last kickoff. Every surface that says when a lineup locks shows the
viewer's own lineup's Next lock, never a kickoff from a game none of its
players are in.
_Avoid_: deadline (the action item's field), kickoff (unqualified)

**Lineup problem**:
A reason a Team's lineup will not score as its Manager intends that the
Manager can still act on: an empty starting slot, a starter on bye or Out, an
IR stash that no longer qualifies. A starter whose game has kicked off is not
a problem, and after the week's last kickoff there are none; the lineup
reminder, the league card and the Plays state the same set. Its deadline is
the Next lock, else the week's last kickoff, while only a free agent could
still fix it.
_Avoid_: lineup issue, lineup warning, invalid lineup

**Roster lock**:
A commissioner freeze on one team's roster moves, or on the whole league's.
Stops every roster write: a free agent add, a drop, an undo-drop, a waiver
award, and trade execution, both entering (proposing or accepting a trade,
submitting a claim) and completing (an accepted trade, an already-submitted
claim). The commissioner's own forced transaction is the one explicit
override. Unrelated to lineup locks.
_Avoid_: lineup lock

**Roster move**:
One player joining or leaving one Team's roster: a free agent add, a drop, an
undo-drop, a waiver award, one side of a trade, a draft pick, or a
commissioner's forced move. Each Roster move opens or closes a Tenure. Until a
League's draft completes, a draft pick and the correction of one are the only
Roster moves it takes.
_Avoid_: transaction, move (unqualified, which is a lineup move)

**Undo drop**:
Putting a just-dropped player back on the Team that dropped him, within two
minutes of the drop: long enough for the Undo toast and for the rollback of a
failed add-with-drop. It withdraws every pending Waiver claim on that player.
After two minutes the player can only be claimed. A waiver-claim drop is never
undoable.
_Avoid_: re-add, restore

**Free agent**:
An unrostered player who can be added immediately: no waiver hold is open on
him and no Waiver claim is waiting on him. Kickoff puts him on waivers until
his Clear time, the same hold a drop puts him under, and once any claims on
him have resolved he is a Free agent again, even if the commissioner has not
run Advance week.
Distinct from No NFL team, above, which is an NFL-employment fact and no
judge of league Availability at all.
_Avoid_: nfl_team null (that is No NFL team, above — a different fact)

**Waiver claim**:
A request for an unrostered player, resolved in a batch rather than
first-come-first-served. Undoing a drop withdraws every pending claim on that
player.

**FAAB**:
Free agent acquisition budget: a fixed season-long budget teams bid from to win
waiver claims. Highest bid wins.
_Avoid_: blind bidding, auction (an auction is a draft type; FAAB is a waiver
rule)

**Waiver priority**:
The reverse-standings order that settles claims in non-FAAB leagues and breaks
ties in FAAB ones. Lower is better. Seeded from reverse draft order when the
draft completes, then reset to reverse standings each time a week is
finalized: last place after that week's results claims first. Winning a claim
sends a team to the back of the order until the next reset.

**Claim order**:
A manager's ranking of their own pending Waiver claims, 1 first. It decides
which of their claims is tried first when claims process, and so which one
survives when two of them conflict over the same drop player, the roster's
capacity or the FAAB budget. It never decides who wins a player against
another team; that is Waiver priority and the bid (ADR 0048).
_Avoid_: claim priority (that is Waiver priority), queue position, submission
order (a new claim joins the order last, but the order is the manager's to
change)

**Clear time**:
The moment a player's waiver hold ends and the pending claims on him resolve:
the later of the clear times of the holds on him that have one. Those are his
waiver row's clear time (set by a drop, or by a kickoff), the league's blanket
clear time while every unrostered player is held after the draft, and the week
clear after his team's kickoff. A pending Waiver claim has no clear time of its
own. Claims resolve player by player as each clear time passes, not in one
league-wide batch, so a manager's two claims can resolve in different runs.
_Avoid_: processing time, waiver run, claims deadline

**Winning bid**:
The bid on the claim that won a player when his claims resolved in a FAAB
league. Every manager in the league can see it, with the team that won, on the
claim results and in the transaction log; the bids that lost are never shown
to anyone but the manager who made them. Claims resolved before it was
recorded have none.
_Avoid_: price, cost, market value, sale price

**Trade**:
A swap of players between two teams, optionally subject to a review window in
which uninvolved managers can vote to veto. A veto counts only while the
review window is open. With no peer votes the window still opens, and
only the Commissioner can veto in it. Trades open once the League's draft is
complete: no Trade is proposed, accepted or executed before then, Keepers included.

**Players page**:
The surface that lists the player pool for one manager in one league: only
Rosterable positions, each player with his Availability, Unavailable reason
and Weekly projection, filtered by slot chip, sorted and paged. Opening a
player from it opens the Decision card. One read answers the whole page.
_Avoid_: Player Browser, player list, player pool page, players route

**Waivers page**:
The surface where a manager claims players and manages their own claims: the
Players page's list held to players on waivers, beside the manager's pending
claims in Claim order and the results of their resolved ones. It adds no
player detail of its own; opening a player opens the Decision card.
_Avoid_: Waiver wire (the old page title), waiver list, claims page

**Availability**:
Which of four states a player is in for one team's manager: Free agent, on
waivers (a waiver hold set by a drop, a kickoff or the draft is open on him,
or a Waiver claim is waiting on him), Rostered by another team, or on your
team. The action a surface offers follows the state:
Add, Claim, Propose trade, or the lineup.
_Avoid_: status (the column), ownership (a different fact, below)

**Rostered**:
An Availability state: on some team's roster in this league. Never a
percentage; the percentage is Ownership.
_Avoid_: owned, taken

**Ownership**:
The share of public ESPN fantasy leagues rostering a player, with its change
over seven days. A fact about the wider fantasy world read from ESPN once a
day, never about this league (ADR 0041).
_Avoid_: rostered % (Rostered is a state here), percent owned (the field),
popularity

**Waiver Target**:
A player the public site tells managers to claim this waiver week, whose
Ownership is under half of public ESPN leagues, so a weekly starter is never
one. Defined by Ownership, never by Availability or Rostered. A week with no
editorial board still gets Waiver Targets, computed: QB, RB, WR and TE under
the Ownership cutoff, ranked by this week's projection (never season totals),
at most two per position and eight in all, excluding players with no stats in
the last two completed weeks, No NFL team, and any player whose Start verdict is
not Recommendable (Unavailable, Position-baseline, Backup quarterback,
Doubtful, or a Questionable player with no practice all week). When the newest Ownership
snapshot is more than three days old the feed is stale: the editorial board is
served without the Ownership cutoff and with no Ownership shown, and the
computed list is not attempted, so a week with no board has none.
_Avoid_: available-type add, top add, pickup, sleeper

**In your leagues**:
The block on a player's public profile that a signed-in manager sees and a
visitor does not: one line per league the manager plays in whose rosters
exist, naming the player's Availability there (on your team, Rostered by a
named Team, Free agent, On waivers). A line opens the Decision card in that
league's context; the profile itself offers no action.
_Avoid_: owner line, who has him, league status

**Upgrade**:
How many Weekly projection points a player would add to the manager's best
possible lineup in his first playable week: the optimal lineup total with him
on the roster minus the optimal total without him, over the starters and the
bench (a valid IR stash excluded; an IR occupant who is neither IR-eligible nor attested counts as a bench player, since the manager can field him), never below zero. His first playable week is the
week of the first game he can still play after he could join the roster: now
for a Free agent, his Clear time for a player on waivers. It is what acquiring
him can actually deliver, so it is often next week, and a pill for any week
but this one names its week. For another team's player he could join when a
trade could first complete: now, or once the league's review window ends. A
bye week has no game, so it is skipped rather than refused. The baseline is the best lineup the current
roster could field that week, not the lineup the manager happens to have set,
so a healthy bench player who would fill an Unavailable starter's slot is
netted out. An Unavailable roster player counts as zero; a player whose game
has kicked off is held, as the Start/sit advice holds him (a starter keeps his
slot, a bench player is not a candidate). The drop a claim makes is not part
of the Upgrade (the claim nets it out: see Swap net), nor are the players a
trade sends away, which belong to the trade. A candidate who adds nothing has an Upgrade of zero, which shows no pill or tile. The
roster player the candidate displaces is the swap preview's other side.
Undefined in a best ball league, where the column and tile are hidden, and for
a player who is Out, on IR or has No NFL team, or whose first playable week
falls after the league's last playoff week, whose pill and tile are hidden
and who sorts last under the Upgrade sort. Undefined too, from week 3 of a
season, for a candidate at any position but K and DEF with fewer than two Appearances in the season's weeks before the current one: his Weekly
projection keeps its number and only the Upgrade is withheld (ADR 0072). The same number for a free agent, a waiver
candidate or another team's player, so it doubles as a trade-target score.
_Avoid_: delta, gain (that is the Start/sit advice's word), improvement

**Swap net**:
What claiming a candidate nets once the player the manager picks to drop
leaves the roster: the optimal lineup total with the candidate on and the
drop off, minus the optimal total the roster fields now, in the candidate's
first playable week. Signed, so it goes negative when the drop is worth more
than the claim. The claim sheet's swap preview shows it in place of the
Upgrade once a drop is picked; with no drop picked there is no Swap net and
the preview shows the Upgrade.
_Avoid_: net upgrade, drop-adjusted upgrade

**News**:
A dated headline about a player, with an optional blurb (a short plain-text
body). Producers, tried in order, the first that has items wins (a fallback,
never a merge): ESPN's fantasy player-news feed (RotoWire items only, newest
first, each with a blurb), the overview's single RotoWire item (headline and
blurb), the overview's news list, then the feed sync's single note on the
player row. The link guarantee: an overview-list item carries the story link
and its headline opens it in a new tab; a RotoWire item may carry a link (the
feed's `links.web`) or none, and the feed note never has one and stays plain
text. Shown on the Decision card in every Availability context except your own
player (ADR 0037).
_Avoid_: alert, update, headline (a Pick'em term)

### Scoring and the week

**Matchup**:
One week's head-to-head pairing of two teams in a league. Once a matchup is
final its lineups are a record of the week as played, never a working lineup:
nothing is added to them after the fact, so re-scoring a final week counts
only the players who were there when the games were played. A side's score
reads 0.0 from the moment the Matchup exists, before kickoff included: a
team that has scored nothing has a score of zero, not a missing one. Only a
Team with no Matchup this week (a bye, nothing scheduled) has no score to
show.
_Avoid_: game (a game is an NFL game), fixture

**Viewer first**:
On any surface showing a Matchup, the viewer's Team is drawn first (left, or on
top) when the viewer has a Team in it; any other reader sees the home Team
first.
_Avoid_: viewer's side (as a rule; the viewer's side is the side the rule puts first)

**NFL opponent**:
The NFL team a player's own NFL team faces in one NFL week. Null on a bye,
never absent (#1132), and the same value on every surface that names the
player for that week: lineup, Decision card, Players page, Waiver wire, Trade
Center. Distinct from a Matchup's opponent, which is a Team in the league,
and from the projection engine's opponent Factor, which is what that team's
defense does to a projection.
_Avoid_: opponent (bare, when a Team could be meant), opp, matchup (the
player's NFL game is not a Matchup)

**Scoring play**:
One scoring event for one player in one NFL game as the live sync detected
it, carrying the player, his Team code and his opponent's, the event type,
whether it is a touchdown, and the points it added; distinct from a
Matchup's score (the total) and from a Moment play the retro scoreboard
flashes.
_Avoid_: play (unqualified), event, scoring event (the server module's name
for the same thing)

**Moment play**:
An explicitly non-touchdown Scoring play: one carrying `isTouchdown` as
false. A moment play holds the retro scoreboard longer than a touchdown dash
does and is never routed to touchdown cutscenes or toasts. The canonical term for this subset.
_Avoid_: moment (unqualified), non-touchdown event

**Live box**:
The box score of an NFL game in progress as the live sync last read it: each
player's stats, the team-defense line and the game's Score summary lines,
refreshed every poll and priced into live scoring. Read from ESPN, falling
back to Tank01 when ESPN fails (ADR 0035). Nothing in it outlives the Final
box.
_Avoid_: box score (unqualified), live stats, in-game box

**Final box**:
The box score of a final NFL game, read from Tank01 when the game goes final
and re-read once ~2h later (a transient value in the first read, #2223); it
replaces the Live box and is the game's stats from then on, apart from the
per-defender yardage nflverse patches at week end and the Tue/Wed correction.
Distinct from the Score of record, which is a week's settled total, not a
game's stats.
_Avoid_: score of record (for a game's stats), official box, box of record

**Stat line**:
One Player's recorded statistics for one week, assembled from several feeds,
each the owner of some of its keys: the box (Live, then Final) owns the
scoring stats and the touchdown-length and field-goal-distance lists its plays
supply; nflverse owns usage, share and EPA and the per-defender yardage
patches; the snap file owns snap counts. A feed writes only the keys it owns
and carries the rest of the prior line, except that an nflverse correction
drops a TD-length list longer than its touchdown count, since it cannot say
which touchdown each length belonged to; and no feed creates a Stat line
from unscored keys alone.
_Avoid_: stat row, stats jsonb, box (a box is one game's feed; a Stat line is
what is stored)

**Score summary line**:
One entry in an NFL game's scoring summary as the feed states it: the kind of
score, its period and clock, and the scorer and yardage in text. The live sync
reads touchdown lengths, field-goal distances, defensive two-point returns and
offensive two-point conversions from these lines; a touchdown line names its
try in parentheses. The Tank01 box and the nflverse correction write the same
conversion counts later (ADR 0035). A Scoring play is what the sync emits
afterwards from a player's stat change, never the line itself.
_Avoid_: scoring play (for a feed entry), scoringPlays (the feed's key, in
prose)

**Record**:
A Team's season tally of wins, losses and ties, drawn from its finalized
regular-season Matchups; a playoff Matchup is not counted toward it. It
renders as two parts, wins-losses, for as long as the Team has no ties; a
tie count is never printed as zero, so a third part, ties, appears only
once one has actually happened. The standings table, a Matchup card, the
Team summary and the Lineup screen all follow this rule, and so do Power
Rankings and season history. Since #959 the rule is computed in ONE
place, the standings entity (src/entities/standings): the standings table, the
Team summary, a Matchup card, season history, the Lineup screen and Power
Rankings all read the formatted Record from there rather than deriving it,
which is what stops another surface inventing another answer. A Team's
all-time Record is the sum of its archived season Records (see Season
archive) and renders by the same rule.
_Avoid_: standings (the ordered table built from every Team's Record, not one
Team's own tally)

**Playoff seed**:
A playoff Team's place in its League's bracket, fixed when the bracket is
created from the final regular-season standings. A later stat correction can
change a Record but never a Playoff seed: who is in the bracket, who has a bye
(a seeded Team skipping round one, not a Bye week, which is an NFL team's off
week) and the seed order stay as created. The seed is stored per League and
season, bye Teams included, and later rounds, the bye check and the standings
show read the stored seed, so the standings show the Playoff seed once the
bracket exists.
_Avoid_: rank (a standings position, which can still move), playoff rank

**Playoff bracket**:
The single-elimination bracket that decides a League's champion, played by the Teams holding a Playoff seed, one round per playoff week. It is re-seeded every round: the best remaining seed plays the worst, so a Team's next opponent is not known until the round before it is settled. The Bracket screen shows it beside the Consolation bracket, and marks as a game's winner the Team that advanced, never the higher score. It never seats more Teams than the League has. When a League's draft starts with fewer Teams than its playoff Teams setting, the setting is lowered to the Team count. A round is named from the end of its own bracket, in two vocabularies for the same round: a screen says Final, Semifinals and, before those, Round 1, Round 2; a Narrative says championship, semifinal, quarterfinal and opening round, and prefixes a Consolation bracket's rounds with "consolation", its last being the consolation final.
_Avoid_: championship bracket, winners bracket, playoff tree (re-seeding means there is no fixed tree)

**Consolation bracket**:
An optional single-elimination bracket for the top Teams that miss the playoffs,
no more than the championship's rounds can play down to one, played in the
playoff weeks. Its seeds are fixed when the bracket is created and stored per
League and season. Winners advance until one Team is left. It never affects the
champion.
_Avoid_: toilet bowl, placement games

**Playoff look**:
The temporary dress Game Center and the Matchup page wear for a playoff Matchup
that is not consolation: a round sign naming the round in a screen's vocabulary
(Round 1, Semifinals, Final), stepped pixel snow behind the panels, drifts on the
frames, and a gold tier for the Final. Game Center wears it for a week that holds
such a Matchup, never under "All weeks", and neither page wears it once the
League's season is complete. A Manager turns the snow off per device
with the Snow switch. It decorates: it states no fact a Matchup does not already
carry, and it follows the bracket, not the calendar.
_Avoid_: holiday theme, Christmas theme, snow mode

**Scoring rules**:
The full set of per-stat point values a league scores by.
_Avoid_: settings, scoring system

**Scoring preset**:
A named starting point for scoring rules that differ only in what a reception is
worth: standard, half PPR, PPR. A league may then customize away from it, so a
preset is a seed and not a description of what a league actually scores. Never
present it as a league's format; describe the live reception value instead.
_Avoid_: scoring format, format

**Scoring profile**:
One of those same three presets used as a fixed identity when one set of players
must be scored several ways at once, as in holdout capture and the backtest. A
profile is never a particular league's rules.
_Avoid_: preset

**Score of record**:
The score a week is settled with: written once when the commissioner advances
the week, never recomputed from a later roster, and returned unchanged by every
later re-score of that week except a Stat correction. A commissioner's manual
correction replaces it for one matchup, and no later re-score of that week
changes the corrected score.
_Avoid_: final score (a matchup's NFL-style total), official score

**Stat correction**:
A change to a final week's Score of record, made because the Stat lines it was
scored on were revised after Advance week. It re-scores the week as played,
never from a later roster, and leaves a commissioner's manual correction alone.
Every Manager in the League is told which Matchup scores moved, and the notice
is kept with the change: a Stat correction is never applied without its notice.
It never changes which Teams reached a later playoff round: later rounds stand
as Advance week built them, even when the corrected score now shows the other
Team ahead. Nor does it change the champion: once its champion Trophy is awarded,
the champion stands as Advance week settled it, even when the corrected score now
shows the other Team ahead. A commissioner's manual correction of the final likewise
leaves the champion as the awarded Trophy has it.
The live score announcement to open pages is different: it is best-effort,
and its failure never holds back the change or its Settle follow-up.
A revision that moves no score sends nothing.
_Avoid_: correction (alone: a Commissioner correction reverses a draft Pick),
rescore, stat fix

**Settle pass**:
The scoring run that produces the score of record. It counts the week's lineup
entries as played and excludes a player unless one of the team's tenures covered
his game's kickoff: began at or before it and had not ended by it. A tenure
that began after kickoff and one that ended before it are both excluded; a
player with no game that week is never excluded. In a best ball League the
settle first materializes a Team's missing lineup rows, since draft completion's
seed never writes a best ball week (#3310). A statless starter, one in a
starting slot with no `player_stats` row for that season and week, is in the
counted roster and prices at zero: being started is what counts him, not
whether the stats feed produced a row. The same predicate governs a
re-score of a final week. In best ball a candidate must also have been held at
the week's last kickoff: a player dropped after his own game but before the
week's last kickoff does not score (ADR 0022). Hindsight reads the same
population (ADR 0023). So does every other reading of a settled week,
including one that only displays it: a surface that lists a settled week's
lineup reads it as played, never through the current roster, or its list and
the score beside it describe different teams. Distinct from live scoring (the
current roster, every few minutes).
_Avoid_: final scoring, finalize (the step that follows it)

**Advance week**:
The commissioner action that closes out the current week: finalizes scores,
settles standings, awards trophies and opens the next week, always in one
order: the week is scored as played (the Settle pass), finalized and
advanced, the next week's lineups are seeded, and the Settle follow-up is
started and not awaited by the advance. API shutdown waits up to 30 s for it
before the pool ends. A failed live score announcement skips none of those
steps. A failure in the follow-up is logged with league and week, and the next
Advance week re-judges any pending Called shot; the Advance that completes the
season has no next one, so it tells the judging the season is complete and it
settles every shot at once. The action is refused while any Matchup of the
week is not yet played (its Matchup status is scheduled, live or unknown)
unless the League's Commissioner forces it, and a forced Advance is written to
the League's activity log. A week whose first kickoff is still to come is
refused outright, forced or not. A forced Advance is also refused until every
game of the week has kicked off. A week is ready to advance once every Matchup
of it is played. Only a Commissioner advances a fantasy League's week: the app
never does it on its own, it tells every Commissioner the week is ready (the
`advance_week` Action item and the Advance reminder).

**Settle follow-up**:
The work that follows a Settle pass, in one fixed order: power rankings
recomputed, Trophies awarded with Called shots and Overrides settled (after
an Advance week) or the weekly high score reconciled (after a correction of a
final week), the Recap built, and after an Advance week the digest sent. The
order is the same for both; only the mode differs: an advance awards every
Trophy and announces the Recap, a correction reconciles one Trophy and stores
the Recap silently. The Trophies come before the Recap because the Recap
narrates them: it reads the Trophy rows just written and never recomputes them
(ADR 0054).
_Avoid_: post-settle chain, post-week analytics, the recap chain

**Expected final**:
A starter's, or a team's, points at the end of the week as best known now: his
weekly projection before his kickoff, his points so far plus his projection
times the fraction of his game still to play while it is in progress (half at
the half or when the clock cannot be read), and his points alone once it is
final. A team's is the sum over its starters.
_Avoid_: live projection, pace, projected total (once games have started)

**Players remaining**:
The count of a team's starters whose NFL game is not final this week and whose
availability verdict is not unavailable (ADR 0061). A starter whose game has not
kicked off counts. An unavailable starter (Out, IR, suspended, practice squad, on
bye or released) and an empty slot do not. The server computes it once and every
matchup payload carries it; a client count is only a fallback where the payload
has none, and a surface never mixes the two.
_Avoid_: PMR (in prose), players left

**Yet to play**:
The count of a team's Players remaining whose NFL game has not started. It is
never more than Players remaining. Before kickoff the two are equal.
_Avoid_: still to play, not started (as a count)

**Win probability**:
A Team's chance of winning its Matchup as best known now, from both sides'
Expected finals and how much game time their starters have left, sharpening as
games finish and settling to 1 or 0 (0.5 on a tie) by the scores once the
Matchup is played or final. The server states it beside the Expected finals. Distinct
from the home side's win probability inside an NFL game's Situation, which is
ESPN's.
_Avoid_: odds (the odds bar is its display), win chance, WP

**Matchup status**:
Where a Matchup sits in its week, read from its starters' NFL games: scheduled
until the first of them kicks off, live while any is in progress or has kicked
off but not all are over, played once every one is over, and final once the
score of record is written. (The middle case - a game already played while a
later one has not started, none in progress - is live: a game has kicked off,
so it is past scheduled, and not every game is over, so it is not played.) It
is a fact the server states beside a team's Expected final, never inferred from
when a score last arrived. A Matchup with no lineup rows on either side is
scheduled until it is final. A status the server could not compute - a read
failed, or in best ball there is no projection run so no chosen lineup to read
- is stated as unknown (null), never guessed as scheduled.
_Avoid_: live (unqualified, as a state name), in progress (that is one NFL
game), started

**Hindsight**:
A settled week re-read against the best legal lineup its team could have
started from the week as played, the same players the settle pass read, with
the gap between what it started and that lineup being the points left on the
bench. In best ball the two lineups are one and nothing is ever left (ADR
0023). It is priced under the league's own scoring rules, the same pricer the
settle pass uses, not the stored default-rules `fantasy_points` column (ADR
0024). An IR occupant is never left on the bench: he is not a candidate starter
in any league type, matching the settle pass and the start/sit advisor (#741).
Three Trophies read it, none of them in best ball: Perfect Lineup, a settled
week with nothing left on the bench; Captain Hindsight, a Matchup lost or
tied that one move from the week as played would have won, the move being one
bench player into a starting slot he was eligible for, replacing that starter
or filling an empty slot; and the season's fewest points left on the bench
(spec #1846).
_Avoid_: what-if (the Bench what-if is the live, in-progress counterpart),
regret (the holdout study's measure of the same gap), optimal lineup (the thing
hindsight compares against, not the comparison)

**Bench what-if**:
The live, in-progress counterpart of Hindsight: a team's points so far against
the best legal lineup achievable from here, priced under the league's own
scoring rules, with every player whose game has kicked off held. A live
Matchup shows it with the swaps that close the gap. In best ball it is always
zero.

**Trophy**:
An automatic award written when a week or a season finalizes, such as weekly
high score, champion, longest win streak, biggest comeback, best draft grade,
Perfect Lineup, Captain Hindsight, a Called shot that hit, or the fewest
points left on the bench over a season. A pick'em league's season award is
the pick'em champion, and a tie makes co-champions: the one case where a
single trophy is shared by more than one team. Awarding is idempotent by
design, and a trophy stands through every later correction, except the
weekly high score, the one trophy a correction reconciles (ADR 0054). Lineup
trophies exist only where managers set lineups: never in best ball or a
pick'em league.
Two weekly Trophies read a team's Hindsight at Advance week, for teams in that
week's Matchups in a league with manager-set lineups (never best ball, which
leaves nothing on a bench, and never a pick'em-only league, which has no
Matchups): **Perfect Lineup**, when nothing was left on the bench; and
**Captain Hindsight**, when the team lost or tied and a single move from the
week as played, one bench player into a starting slot he is eligible for,
replacing that starter or filling an empty seat, would have put its total
strictly above the opponent's score of record (the largest such gain is the one
named). A level non-consolation playoff Matchup is decided for its home Team, so
its home Team never holds it and its away Team lost on the home Team tiebreak.
Both use Hindsight's population and pricer, so an IR occupant is never a
candidate. A stat correction never awards, revokes or changes either.
_Avoid_: achievement, award (fine in copy, not as the term), XP, badge (the
UI chip that shows a tag, not a trophy)

**Narrative**:
Generated prose over facts the server already holds. A template always
produces one and it is always stored; Claude may rewrite it, and the surface
reads the same whether or not that rewrite ever ran. A Narrative carries no
number of its own and is never a Projection: it names what the facts say and
never computes. Nothing a manager types is ever part of its input. Recap,
Matchup narrative and Projection explanation are its kinds.
_Avoid_: AI summary, generated text, LLM output, commentary

**Recap**:
A Narrative about one league week.
_Avoid_: weekly recap animation, postgame cutscene (one Team's result, not the
league's week)

**Matchup narrative**:
A Narrative about one Matchup, in two moments: a preview written once the
week's Weekly projections exist and before the first Kickoff (rewritten if
what it says changes before then, such as a starter ruled Out), and a postgame
written once the Matchup is final. Both Teams read the same text, which
carries Team identity and nothing else about either manager. The Postgame
cutscene and the League Dashboard matchup card show it; the Recap does not
repeat it.
_Avoid_: matchup recap (the postgame moment is one half of this), trash talk,
preview article

**Voice**:
An original character that the Draft assistant, a Recap or a Matchup
narrative may speak in. A Voice changes how the prose sounds, never which
facts it names, and it roasts a decision, never a person. It never borrows a
name, catchphrase or character from anywhere else. A league's commissioner
picks the Voice for that league's Recap and Matchup narrative, and neutral is
the default. Every other Narrative, and every template, is always neutral.
"Polk High Legend" is the first Voice.
_Avoid_: persona, character, tone (unqualified), any borrowed character name

**Postgame cutscene**:
A full-screen Tecmo cutscene that reveals one Team's final Matchup result, win,
loss or tie, to its Manager, once per Matchup. It is due the moment the Matchup
is final, shown on the Manager's next visit to Home whatever the day, and
expires at the league's next first Kickoff (for a season's last week, one week
after that week's last Kickoff). It is seen once across every device the
Manager uses, counted from the moment it starts, skipped or not; a later stat
correction never replays or reverses it. A Playoff result push tap is the one
exception: it plays that Matchup's cutscene again even when seen, until it
expires (ADR 0052, amended). It carries the Team identity of both
sides, the scores and, for a regular-season Matchup, the Record; a playoff
Matchup carries no Record. A level non-consolation playoff Matchup is a win for
its home Team (the home Team tiebreak) and a loss for its away Team.
A non-consolation playoff Matchup plays a playoff scene instead of WIN or LOSS:
Advanced for a win before the final, Champion for a win in the final, Eliminated
for a loss before the final, Runner-up for a loss in the final. A Consolation
Matchup keeps WIN and LOSS. A Manager with several Teams is owed one per Team.
After the result it closes with one card naming the Team's Trophies for
the week and its Called shot result, read from the records written at
Advance week (ADR 0052, amended). Distinct from the touchdown cutscene (one
Scoring play, live) and from the Recap (one league week, narrative).
_Avoid_: recap, weekly recap, result animation, celebration (the touchdown
cutscene's word), Tuesday recap (finality is Advance week, not a weekday)

**Season archive**:
A League's completed seasons as they finished: each season's final standings,
its champions (none, one, or several, for a fantasy and a pick'em League
alike) and its outcome. The final standings are captured when the commissioner
rolls the season over, so a Team removed before then is not in them; a pick'em
League's champions and outcome are fixed earlier, when its season completes.
None of it is ever recomputed from later Matchups. League history and every
all-time figure read the archive, never the live season.
_Avoid_: league history (the page and the table, not the concept), past
seasons, archive (unqualified)

**Pick'em**:
The pick-the-winners game: every manager picks the winner of every NFL game on
the week's slate. A side game in a fantasy league, or the whole game in a
pick'em league. Independent of rosters and matchups; each pick locks at its
own game's kickoff.

**Pick**:
A manager's chosen winner for one game on the slate. It locks at that game's
kickoff, is revealed to the rest of the league at lock and never before, and
in Confidence mode carries a confidence.
_Avoid_: selection, bet, choice

**Scoring mode**:
How a league's pick'em turns correct picks into points, chosen by the
commissioner before the season's first pick and fixed after. **Straight-up**:
one point per correct pick. **Confidence**: each pick carries a confidence
and a correct pick earns that many points. A tied game credits nobody in
either mode.
_Avoid_: format, game type

**Confidence**:
The number, 1 up to the slate size, a manager attaches to a pick in
Confidence mode, each number used at most once across the week. A correct
pick earns exactly its confidence in points.
_Avoid_: rank, weight, points (what it becomes, not what it is)

### Push alerts

**Push alert**:
A notification delivered to a Manager's phone, tablet or desktop through the
browser's push service, whether the app is open or not. A home-screen install
receives the same alert as a browser tab; on iOS only a home-screen install
can receive one. Every Push alert has a kind: Injury alert, Score update, Big
play, close matchup, IR action, Lineup reminder, Advance reminder, Playoff result, Pick'em
reminder, waiver results, trade offer, draft reminder, the draft starting, or
the Test alert.
Each kind has its own per-Manager preference (the Test alert none), its own
recipients rule, and its own once-only or rate rule, and every kind is sent
through one path, so a new kind is a new entry in that path's table, never a
new sender.
_Avoid_: notification (the in-app list), toast, app push (there is no
separate native app channel), alert type (kind is the word)

**Banter**:
The Polk High Legend's one-line remark on the end of a Push alert's body, in
the Draft assistant's voice. The alert's facts sit above it and are complete
without it; the remark names the opponent only by team name and roasts a team,
a player's day or the narrator's own life, never a person. Each alert picks
its line from the event itself, so the same event reads the same on every
device. A line never restates the facts above it and, filled in, runs no
longer than 110 characters, so facts and line fit a phone's lock screen
together. A Manager who turns Banter off receives the plain alert. Score
updates, Big plays, Lineup reminders, close-matchup alerts, the draft
starting alert and the Test alert carry it; Injury alerts, Advance reminders
and every transactional alert (waiver results, trade offers, IR action, draft
reminders, Pick'em reminders) never do.
_Avoid_: joke, quip, trash talk (the weekly recap's register, not a term),
commentary

**Alert prompt**:
The Home card that asks a Manager to allow Push alerts on the device in
hand. It appears only while that device holds no subscription and the
Manager has a team in a league still in play; on an iPhone that has not
been added to the Home Screen it gives those two steps instead of a switch.
A Manager may put it off once for a week and a second time for good, per
device. It is not an Action item: it is about the device, not a league.
_Avoid_: nag, banner, opt-in modal, onboarding

**Injury alert**:
A Push alert that a player on one of the Manager's rosters has changed Injury
designation, sent once per change however many of the Manager's leagues roster
him. Distinct from an IR alert, which is about an IR roster policy flag.
_Avoid_: IR alert (different thing), injury update

**Score update**:
A Push alert about the Manager's own live Matchup: sent when the lead changes
and when the Matchup reaches played. Never sent for other Matchups in the
league and never at Score of record, which may be days later.
_Avoid_: score alert, close matchup (a separate kind that fires on margin)

**Big play**:
A Scoring play by a starter in the Manager's live Matchup, on either side,
worth at least six points under that league's Scoring rules. Its worth is
the whole play as the league prices it (the touchdown, the yards, the
catch), not the touchdown alone, and the alert shows that number. A Push
alert carries it; several detected in one sync are one alert.
_Avoid_: highlight, touchdown alert (a Big play need not be a touchdown)

**Alert toast**:
The in-app repeat of a Push alert's title and body, shown once in the shared
Snackbar when a Manager opens the app by tapping the alert, on top of the
page the alert points to. It exists because a phone's lock screen cuts a long
body short and a tap would otherwise lose the text. It is not stored and never
appears on its own.
_Avoid_: notification detail, alert page, push preview

**Lineup reminder**:
A Push alert sent when a starter's Kickoff is near and the Manager's Lineup
has a problem: an empty Slot, a starter on bye, or a starter with an Injury
designation. Never sent when there is nothing to fix, and never to a Team with
no Matchup this week (a bye, a playoff bye or a finished season).
_Avoid_: lineup nudge, set-your-lineup

**Advance reminder**:
A Push alert sent to every Commissioner of a League when its current week
becomes ready to advance, and once more a day before the next week's first
Kickoff if the week is still not advanced. At most two per League and week,
never to a Manager who is not a Commissioner, and never for a pick'em-only
League, whose week advances on the NFL calendar. It carries no Banter.
_Avoid_: advance alert, advance nudge, commissioner alert

**Playoff result**:
A Playoff result is sent at Advance week to the Manager of each Team in a just-settled playoff Matchup outside the Consolation bracket; tapping it plays that Matchup's Postgame cutscene.

**Test alert**:
A Push alert a Manager sends to their own devices from Notification Settings,
to see what an alert looks like on the device in hand. Its facts are sample
facts and say so; its Banter line comes from the real bank with a fresh seed
per send, so a second tap reads differently. It has no preference of its own
and is never deduped: it goes only where the Manager asked for it, as often as
they ask.
_Avoid_: sample notification, test push, ping, debug alert

### The projection engine

Engine, unqualified, always means this one, here and throughout Evaluation. The
machinery that moves a league through its own lifecycle is named for what it
does instead: draft workflow, pick'em season workflow, live scoring, rollover,
season operations. Only the last has an entry of its own, because it is the
only one that groups things a reader would not otherwise group.

**Endzone Forecast**:
The name the product gives its projection engine: what managers see on the
advice surfaces. "The Forecast", capitalised, is its short form in copy and
in this glossary. Naming is presentation only - the model version identity
underneath does not change when the name does, and the two are never
interchangeable in evaluation contexts.
_Avoid_: the model (in user-facing copy), Start/Sit Suggestions (superseded
heading)

**17-game pace**:
A league-scoring extrapolation of a player's per-game production from the prior
completed season across seventeen games. It is historical pace, not a forecast,
weekly projection or rest-of-season projection.
_Avoid_: season projection, Season Proj, projected points

**Projection**:
A model's estimate of the fantasy points one player will score in one week. Two
distinct producers exist and their numbers are not interchangeable, so this word
alone is never precise enough.
_Avoid_: prediction, forecast

**Pool projection**:
The older, league-agnostic estimate computed for the whole player pool at once
under default scoring. It backs trades and public rankings.
_Avoid_: projection, unqualified

**Weekly projection**:
The current engine's estimate for a named set of players under a specific
league's scoring: recency-weighted production shrunk toward prior-season and
positional baselines, adjusted by capped factors, carrying an interval and a
per-factor explanation.
_Avoid_: projection, unqualified

**Rest of season**:
A third projection horizon covering a player's remaining schedule rather than
one week. Deliberately kept separate from both of the above.

**Availability input**:
The availability facts the engine itself reads before it prices a player
(bye, No NFL team, Practice squad, Out, IR) and stores beside the number as
part of the Weekly projection, where the holdout ledger captures them with
it. It feeds the Appearance probability inside the number and is kept
current as the NFL facts change. It is not the Start verdict: it never
carries Doubtful, no practice, Position-baseline or Backup, and no surface
reads it as an answer to whether a player may be started. The Start verdict
is derived on read from the live facts and the engine's flags (ADR 0061).
_Avoid_: stored verdict, availability (unqualified; Availability is the
league state), factors.availability (the field, fine in code)

**Position-baseline projection**:
A Weekly projection with no player evidence behind it: the player has no
stat lines in the engine's lookback and no prior-season fallback, so the
whole estimate is his position's
per-game baseline and every such player at a position gets the same number.
It is a real projection, not a verdict: the player may still play and score.
Surfaces show "no history" in place of its Point estimate and sort it after
every projection with evidence; like Doubtful, he is startable if a manager
insists but never recommended, and counts at his number once started (ADR
0053).
_Avoid_: fallback, default projection, no-history projection (the reason
text "no history" is fine as copy)

**Thin-history projection**:
A Weekly projection whose only player evidence is one or two games from
earlier seasons, with none this season. It reads as a Position-baseline
projection does: "no history" in place of its Point estimate, sorted after
every projection with evidence, startable if a manager insists but never
recommended (ADR 0053 as amended 2026-11-08).
_Avoid_: small sample (a Weekly projection can have a small sample and still
have games from this season)

**Factor**:
One named adjustment a weekly projection applies (usage blend, opponent,
head-to-head), each shrunk toward no effect and capped. Factors are what the
explanation exposes to the manager. Another factor, home/away, is built but
permanently gated off and never applies: its activation was abandoned without
evidence (ADR 0001). Two more, weather and game environment (how many points
the Line implies for the player's team against the week's slate), are capped
at zero effect under the current Model version: they carry their numbers as
context and never move a projection. A Factor that is not applied is
"context only" wherever its numbers surface; a Model version that applies one
drops that label.
_Avoid_: feature, weight, signal

**Model version**:
The identity of the engine's behaviour. Any change to its constants is a new
version, because numbers from two versions are not comparable.
_Avoid_: release, build

**Point estimate**:
The single number a Weekly projection is ranked and shown by: its median or
its mean, whichever the run's own Model version names as
`decision.lineupRanking` (`projection.service.js`'s `pointEstimateFor`), the
other as fallback when the named one is unavailable. One statistic
everywhere a Weekly projection surfaces as a single number - the Ledger
row's headline, its Edge line's own comparisons ("Outprojects" and the
live/final pace and result text), the bench sort order, the Decision card's
Proj text and RangeBar marker, its own Bench options number and sort, and
the Start/Sit ranking - so the row a manager reads, and the card it opens
into, never contradict themselves, and a future
Model version that ranks by the mean instead of the median moves every one
of those surfaces together (#1482, #1483). Distinct from Floor and Ceiling,
which bracket it rather than replace it.
_Avoid_: median (unqualified - true only for a version whose ranking
statistic is the median), the mean (unqualified, same reason), projection
(too broad: Weekly projection is the whole estimate, this is the one number
read off it)

**Interval**:
The band around a projection expressing how uncertain it is.
_Avoid_: confidence, margin, error bar, range

**Floor** and **Ceiling**:
The manager-facing names for the ends of an Interval: Floor is its 10th
percentile, Ceiling its 90th. They are presentation names for the interval,
never a separate estimate. From free_baseline_v3.2 the simulated draws are
truncated at the Position floor before either is read, so a Floor is never
a value no real game has scored (ADR 0047).
_Avoid_: low, high, worst case, best case, range

**Volatility**:
How wide a Weekly projection's Interval is against the Intervals of
similarly projected players at the same position in the same run. It
surfaces as one of two tags, Steady for an unusually narrow Interval and
Boom or bust for an unusually wide one, the cut set once against real runs,
and most players carry neither. Only a player projected from his own history
with enough games can carry one; an Unavailable player, a Position-baseline
projection, and K, DEF and IDP never do. A reading of the Interval, never a
separate estimate (spec #1845).
_Avoid_: safe floor (the tag is not about the Floor's level), balanced (no
tag is the middle), consistency, variance (the statistic, not the tag),
archetype

**Threshold probability**:
The chance a Weekly projection reaches a fixed score in the league's own
scoring, read off the Interval: 10 and 20 points for RB, WR and TE, 15 and
25 for a QB. Shown to the nearest 5% with "over 90%" and "under 10%" at the
ends, only for a player who can carry a Volatility tag, and shipped only
once the completed weeks' pre-kickoff captures showed the stated chances
hold. A reading of the Interval, never a separate estimate (spec #1845).
Distinct from the start/sit probability, which compares two players.
_Avoid_: boom probability, bust probability, solid start, floor check,
ceiling smash, hit rate

**Position floor**:
The lowest score any player of a position group has recorded over the
prior season and the current season to date under the league's own
scoring rules. Data computed per
projection run, never a constant; the engine truncates its simulated draws
there so the Floor and the start/sit probability are not fed an impossible
negative outcome (ADR 0047).
_Avoid_: minimum projection, clamp at zero

**Seeded opponent sample**:
The opponent Factor's evidence in the early weeks: the prior season's points
allowed per position, worth four pseudo-games, blended toward the current
season as real games accrue. It is why the Factor applies from week 1
instead of reporting an insufficient sample until week 4. The Start/sit card
labels the NFL opponent line "context only" when the Factor did not apply
(ADR 0047).
_Avoid_: last year's defense, carry-over

**Projection explanation**:
A Narrative about one player's Weekly projection for one week, naming the
Factors that moved it and never a value, a rank or a verdict. It is written
per player per week under the pool-wide default scoring rules, so it reads
true in every league, and rewritten only when what it says would change (a
new injury tag, a Factor that flipped). The Decision card shows it beside the
number it explains. It is not Start/sit advice and never recommends a lineup.
_Avoid_: AI insight, projection note, analysis, why-card

**Start/sit advice**:
The engine's recommendation about which rostered players to start, including an
explicit "too close to call" answer when two players' distributions overlap
enough that no honest edge exists. Applying advice means making exactly the
moves the advice names, one manager action for all of them; it never
re-assigns the whole lineup. A manager can dismiss a suggestion on the Start/sit
card; Apply then leaves that suggestion's moves out. The dismissal is not
saved: it lasts until the manager leaves or reloads the page. While a Called
shot is open, its starter
keeps his slot and its benched player is not a candidate, as locked
players are, so the advice never names that pair and Apply cannot undo it.
The Start/sit card shows fact chips for each player's game only when notable:
"High total" (a Line total of 48 or more), "Favored by" (7 points or more),
and, outdoors, "Wind" (20 mph or more) and "Rain" (60% or more). They come
from the Decision card's Line and Weather loaders (the Implied team total
stays on the Decision card), and each reads "context only" while its Factor
is not applied: the Line chips follow the game environment Factor, the
weather chips the weather Factor. No chips on the Decision card or a Ledger
row. A Questionable player with no practice all week is never
auto-recommended, as a Doubtful player is: he is startable if a manager
insists, a starter keeps his slot, and "No practice this week" shows beside
his Questionable tag on the Start/sit card and the Decision card. A player
has no practice when at least one Practice participation observation exists
for him this week, coverage began in time (his earliest observation was
observed by the end of the week's Thursday and at least 48 hours before his
kickoff), every one reads did not participate, and none is rest-related
(the whole word rest or resting in the reported reason; a not-injury-related
absence for another reason, a personal matter say, still counts); with no
observation, late coverage, or no kickoff on file the advice is unchanged.
Only the advice reads this: no projection moves.
_Avoid_: optimal lineup, optimize (as a manager action), optimal (in
user-facing copy)

**Start/sit card**:
The Lineup page's presentation of the Start/sit advice, headed Endzone
Forecast: one row per suggested swap, the sit and start sides with their
Floor, Point estimate and Ceiling, a verdict of "Too close to call" or "Lean
start" (and "Strong start" once spec #1845 ships it), the NFL opponent line,
fact chips labelled "context only" for what the Forecast did not use, and
the manager's standing Called shot.
_Avoid_: advice card, start/sit panel (the code name), suggestions card

**Called shot**:
A manager's declaration, made on the Start/sit card before either player's
Kickoff, that the player he is starting will outscore the benched player the
Start/sit advice would start instead. It can be made only against a
suggestion the advice gives a start/sit probability above the tossup line,
never against "Too close to call" or a pair with no probability. One per Team
per week, and open from its declaration until it is withdrawn, replaced or
settled; replaceable or withdrawn until the first of the two players locks;
judged on the Forecast's numbers as they stood when it was called. It is
settled at Advance week as a hit (the starter strictly outscored), a miss (a
tie is a miss) or void (the lineup as played no longer reflected it, or
either player made no Appearance), and never revisited (ADR 0054). A shot
with a player who shows no Appearance at its own week's Advance is settled at
the league's next Advance week, once the snap counts are in (the Advance that
completes the season settles it at once). The
league sees it once both players have locked, hit or miss alike: the Matchup
page's Bench card prints "Called shot: {starter} over {benched} · 11.4 to 6.2"
under the team's bench with both players' live points, then Hit or Miss once
final (a void shows no word); a hit is a Trophy; a call made against a
start/sit probability of 0.8 or higher is bold (spec #1846). The card shows it
as "Your called shot": pending, locked once the first of the two games kicks
off, live points once both have, then resolved. A lineup save made before
either player locks that contradicts the open Called shot voids it in the
same write, so the saved lineup and the shot never disagree (ADR 0058); once
either has locked, a save leaves it to Advance week. Stored in `lineup_overrides`,
which also holds Overrides.
_Avoid_: bet, wager, prediction, pick (that is pick'em), Maverick, lock in

**Override**:
A suggestion with a start/sit probability above the tossup line that still
stood against the manager's lineup when the first of its two players locked,
captured on the next scheduler tick with the advice recomputed as of that
lock, and settled at Advance week by the Called shot's rules. A Called shot
is the one Override a manager put on the record beforehand, and it keeps its
declaration numbers; every other Override is his alone, summed into a
private "You vs the Forecast" record and never shown to another manager.
Distinct from a commissioner overriding a Roster lock.
_Avoid_: disagreement, fade, ignored advice

**Held**:
What the Optimizer may not move in a lineup valuation. Start/sit advice, the
Bench what-if and the Upgrade hold; the counted roster, Expected final, Monte
Carlo and the Lineup seed do not. A starter whose game has kicked off keeps
his slot, and a bench player whose game has kicked off is not a candidate. An
open Called shot's pair is held the same way (its starter keeps his slot, its
benched player is not a candidate) for as long as the lineup still matches the
shot, but only Start/sit advice holds it. A player on IR is never a candidate.
_Avoid_: frozen, pinned (the code's name for a held starter's slot)

**Optimizer**:
The assignment routine that places players in starting slots to maximize
projected points, solved exactly around what is Held. It has two modes. By
default it leaves a slot empty rather than start a negative projection:
Start/sit advice, the Upgrade and the Lineup seed (a materialized lineup, a
save's repair, a drafted team's first lineup) use it. With `fillEverySlot` it
first fills every slot that has an eligible player, then maximizes points: the
counted roster (the best-ball score of record and Hindsight),
the Bench what-if, Expected final (in best ball only), Monte Carlo and Draft
grade use it.

**Lineup seed**:
The first lineup the Optimizer places for a roster with no points yet: a
materialized lineup, a save's repair, a drafted team's first lineup. Every
player is worth a little and an earlier listed player more, so as many seat as
legally fit and ties go to the first listed. It holds nothing.

**Game status**:
The designation a player carries into a week: none, Questionable, Doubtful,
Out, injured reserve, or bye. It is what is known before kickoff, and it is
not Availability, which is a roster fact about one league.
_Avoid_: availability (for injury or bye state), injury status (the column),
active

**Appearance**:
The realized fact that a player was active for their team's game in a week,
whatever their stat line: a blocking tight end with no touches made an
Appearance, a healthy scratch, a bye week and an injured-reserve week did
not. A stat row alone is not an Appearance; rows exist for rostered players
who never took the field.
Until a week's participation is published, its Appearances are not yet known, which is not the same as no Appearance.
_Avoid_: game played, games (as a count of stat rows), did not play (say "no
Appearance")

**Appearance probability**:
The probability that a player makes an Appearance in a given week, derived
from their Game status and, once enough history exists, their Practice
participation. A pre-kickoff estimate, unlike an Appearance, which is the
realized fact.
_Avoid_: availability (a roster fact about one league), active probability,
chance to play

**Practice participation**:
What a team reports a player did at practice in the week before a game: did
not participate, limited, or full. A fact about the NFL world, distinct from
Game status, which is the designation the player carries into the game. It is
captured as observations: each time the published report changes for a player,
we record the new report with the time we saw it, for the NFL week in play
(read off the schedule's kickoffs, never a league's current week). The
practice day is therefore approximate (a Wednesday report first published
Thursday is observed Thursday), and a week's observations, not a single
value, are what the Start/sit advice reads and what the Decision card lists.
_Avoid_: practice status, injury status, DNP (in prose, say "did not
participate")

**NFL roster status**:
Where a player stands on their NFL team's roster: Active, Practice squad,
Reserve or Suspended. A fact about the NFL team, never about a league (that
is Availability), and it persists until the team changes it, unlike a Game
status, which describes one week. A Practice squad or Suspended player
projects to zero, labelled as such, until the team elevates or reinstates
them (the daily roster-status Sync run reads either change); Reserve
is informational, because Game status already carries injured reserve and
Out. Suspended is read from ESPN's `suspended` roster group or from the
roster item's `Suspension` injury string. ESPN alone reads Active for a player whose
gameday elevation reverted, so nflverse's weekly roster file may turn Active into
Practice squad, except inside an open elevation window (ADR 0041, #2487). A
player whose status is unknown or
stale counts as Active.
_Avoid_: role, depth, active/inactive, roster state (say Availability for
the league fact)

**Depth chart rank**:
A player's order within their position group on their NFL team's published
depth chart, 1 being the starter. A daily fact shown as context; it does
not move a served projection; a Challenger (ADR 0050) reads it, and so does
the Backup quarterback verdict (ADR 0057), which changes a verdict, never a
number. A player absent from the chart has no rank, which
is not the same as being on the Practice squad.
_Avoid_: role, string (first-string etc.), depth

**Backup quarterback**:
A QB whose team's newest Depth chart (captured within 48 hours) ranks him
behind a teammate QB who is not Out or IR (ADR 0057). Like a
Position-baseline projection he is available but never auto-recommended
(reason `backup`), and his Upgrade is undefined; unlike it, his Weekly
projection is his own evidence and is still shown, tagged "Backup". When a
lineup is valued (Start/sit advice, the Upgrade's roster baseline) he is
worth 0. QB only.
_Avoid_: QB2, backup (alone, for any other position), benched

### Evaluation

The engine may not change on a hunch, so the vocabulary for proving a change is
warranted is first-class here.

**Holdout ledger**:
The append-only record of what the engine projected before kickoff, captured on
a schedule and physically incapable of being rewritten once outcomes exist. The
one evaluation that cannot be argued with.
_Avoid_: archive, history

**Capture**:
One all-or-nothing write to the holdout ledger, covering one week, one scoring
profile, one model version and every player in the cohort. Partial captures do
not exist, and a late one is labelled as such and is thereby not holdout.
_Avoid_: snapshot

**Capture window**:
The bounded span before kickoff in which a capture counts as holdout. A capture
outside it is late, and thereby not holdout.
_Avoid_: deadline

**Protocol**:
The versioned rules a capture is taken under. Weeks captured under different
protocols are never comparable, and a week captured under the wrong protocol is
permanently lost, not repairable.
_Avoid_: version, unqualified

**Cohort**:
The exact, fingerprinted set of players an evaluation covers, fixed before any
outcome is known. Never "whoever happened to be requested".
_Avoid_: sample, population

**Outcome truth**:
What a player actually scored, reconciled across pinned sources by a rule fixed
in advance. Absence from every source means zero, not missing.
_Avoid_: actuals, results

**Candidate**:
A specific proposed engine change a study exists to judge, named before any
evidence is seen. A candidate failing its gate is a result, not a mistake.
_Avoid_: experiment, proposal

**Backtest**:
The retrospective study asking whether a candidate engine change would have done
better, run against frozen inputs rather than against today's database. Twelve
arms: seven cells and the control (four usage blend weights crossed with
home/away off and on) plus two benchmarks are scored and reach the report; two
identity-assertion arms are generated and never scored.
_Avoid_: replay, simulation

**Snapshot**:
In the backtest, the frozen copy of every external input the study may read,
pinned by digest so that a rerun cannot drift.
_Avoid_: using this word for a holdout capture

**Arm**:
One configuration a study generates projections for. Which arms exist, which
are scored and which may be selected is fixed by the study's own
preregistration.
_Avoid_: variant, treatment, branch

**Identity-assertion arm**:
One of the two generated-but-never-scored arms: a stored-history twin of a
cell, and a control generated independently of the cell that occupies the same
coordinate. Each exists so that an equality the study depends on is checked
against a separately produced run rather than assumed. Reusing a scored cell's
own output as the comparison would prove nothing.
_Avoid_: arm, unqualified

**Sensitivity**:
A non-selecting analysis published beside a candidate to show how its result
moves under a defensible alternative rule. Some sensitivities are arms of their
own; others re-read existing arms' data under a different window or pooling.
It can never select and never veto.
_Avoid_: arm, unqualified (call it a sensitivity arm only when it is one)

**Cell**:
One arm from the family of candidate configurations under study. Use this word
when membership in that family is the point, and "arm" when it is not.

**Control**:
The arm reproducing exactly what production ships today. Every contrast is
against it, and it is never itself selectable.
_Avoid_: baseline

**Benchmark**:
A trivial estimator that no arm may lose to. Benchmarks answer a question
arm-versus-arm contrasts cannot ("is the engine beating nothing at all?") and
are never selectable.
_Avoid_: baseline, control

**Champion**:
The Model version production serves, in a champion/challenger evaluation (ADR
0050). It holds its place until a Challenger clears the preregistered
promotion rule at a checkpoint. Not the same thing as the Control: after a
promotion the Control arm keeps its own kind and constants.
_Avoid_: incumbent, production model

**Challenger**:
A Model version captured beside the Champion under its own capture kind but
never served, judged against the Champion only at the preregistered
checkpoints. Unlike a Candidate, it is a whole Model version rather than one
constant flip, and its mean is expected to differ.
_Avoid_: candidate (a Candidate is a sealed study's constant flip), variant

**Darkness Report**:
The site's weekly editorial article, in two series: the waiver wire report,
published after the week's games, and the start/sit report, published before
the next week's Kickoff. The current report of a series is its newest one,
and a page that features this week's report reads it that way rather than
naming a week.
_Avoid_: blog post, newsletter

**Editorial call**:
The author's verdict on one player for one week, published in a Darkness
Report before Kickoff and scored against actual points after the games:
start, flex, sit, or treat as out, sometimes conditional on the player being
active. It is a judgment, never a Projection, and the engine never serves
it. It differs from Start/sit advice, which is the engine's recommendation
to a manager, and from a Called shot, which is a manager's declaration
about their own lineup; and it is not a Challenger, which is always a Model
version.
_Avoid_: pick, ruling (outside the article), expert projection

**Shadow arm**:
The captured, unserved series of one Challenger: written pre-kickoff in the
same transaction and snapshot as the scheduled capture, but able to fail
without rolling the scheduled capture back.
_Avoid_: candidate arm (those abort the whole capture on a mean divergence),
dark launch

**Survivor**:
A week captured cleanly and excluded by no rule, so it enters evaluation. The
evaluability floor is the minimum survivor count, fixed in the preregistration,
beneath which the study cannot speak.

**Regret**:
The points a lineup left on the bench: what an arm actually started against what
a perfectly informed manager would have started. The study's primary measure,
because it scores the decision rather than the number.
_Avoid_: error, loss

**Preregistration**:
The written document fixing every rule (metrics, thresholds, exclusions,
tie-breaks) before any number is seen. A rule absent from it cannot be applied
afterwards.
_Avoid_: spec, plan, design doc

**Seal**:
The act that makes a preregistration binding: its final bytes committed and
attested by hash. After the seal a rule can be followed or the study withdrawn,
never amended.
_Avoid_: freeze (a freeze pins code and inputs; a seal binds rules), lock

**Gate**:
A named checkpoint the evaluation must clear before the next stage may run.
Gates are sequential, and clearing an earlier one twice never substitutes for a
later one.
_Avoid_: phase, milestone, stage

**Freeze**:
Pinning the study's code, container image and inputs by digest so that a
stranger can rerun it and get the same bytes back. Unrelated to a draft-frozen
league setting.
_Avoid_: release, tag

**Parsimony**:
The preregistered tie-break that chooses among passing cells by how little each
one changes, never by how well it scored.
_Avoid_: ranking, best
