---
name: Endzone Empire
description: Private fantasy football and NFL pick'em leagues with friends, free.
colors:
  signal-blue: "#7eaaff"
  signal-blue-light: "#1e5bb8"
  sideline-green: "#7ee2a8"
  sideline-green-light: "#18784a"
  paper-surface: "#ffffff"
  # Home surface (play-select): dark under ps-<name>, light overrides under ps-<name>-light
  ps-field: "#07080f"
  ps-panel: "#10131f"
  ps-frame: "#c8d0ff"
  ps-rule: "#3a4170"
  ps-line: "#626aa0"
  ps-frame-2: "#3a4170"
  ps-ink: "#f4f4f8"
  ps-dim: "#a8adc8"
  ps-play: "#1830b8"
  ps-play-field: "#0f2190"
  ps-play-ink: "#ffffff"
  ps-play-dim: "#c8d0ff"
  ps-accent: "#2fd97b"
  ps-on-accent: "#07080f"
  ps-cursor: "#f8d030"
  ps-danger: "#ff5a4a"
  ps-on-danger: "#07080f"
  ps-board: "#000000"
  ps-board-ink: "#ffffff"
  ps-board-dim: "#a8adc8"
  ps-board-rule: "#3a4170"
  ps-skel: "#2a3052"
  ps-menu-panel: "#121c4c"
  ps-menu-skel: "#2e3c7a"
  ps-field-light: "#eceef8"
  ps-panel-light: "#ffffff"
  ps-frame-light: "#1830b8"
  ps-rule-light: "#b4bce0"
  ps-line-light: "#7880b0"
  ps-frame-2-light: "#1830b8"
  ps-ink-light: "#0c0e1c"
  ps-dim-light: "#4a5070"
  ps-accent-light: "#0f6a41"
  ps-on-accent-light: "#ffffff"
  ps-cursor-light: "#a86e00"
  ps-danger-light: "#c62828"
  ps-on-danger-light: "#ffffff"
  ps-skel-light: "#dde1f0"
  ps-menu-panel-light: "#ffffff"
  ps-menu-skel-light: "#dde1f0"
  ps-snow: "#f4f4f8"
  ps-snow-light: "#ffffff"
  ps-trophy: "#f0b429"
typography:
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace"
    fontWeight: 600
    letterSpacing: "0.1em"
  app-headline:
    fontFamily: "\"Roboto\", \"Helvetica\", \"Arial\", sans-serif"
    fontSize: "2.5rem"
    fontWeight: 800
    lineHeight: 1.15
  ps-pixel-sm:
    fontFamily: "\"Press Start 2P\", ui-monospace, monospace"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  ps-pixel-md:
    fontFamily: "\"Press Start 2P\", ui-monospace, monospace"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.5
  ps-pixel-lg:
    fontFamily: "\"Press Start 2P\", ui-monospace, monospace"
    fontSize: "32px"
    fontWeight: 400
    lineHeight: 1.3
  ps-body:
    fontFamily: "\"Archivo\", \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "16px"
    lineHeight: 1.5
  ps-button:
    fontFamily: "\"Archivo\", \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 600
  ps-caption:
    fontFamily: "\"Archivo\", \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: "6px"
  md: "10px"
  lg: "16px"
  pill: "999px"
  ps-square: "0px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "24px"
  space-6: "32px"
  space-7: "48px"
  space-8: "64px"
components:
  app-button:
    backgroundColor: "{colors.signal-blue-light}"
    textColor: "{colors.paper-surface}"
    rounded: "{rounded.md}"
  app-card:
    backgroundColor: "{colors.paper-surface}"
    rounded: "{rounded.lg}"
  ps-play-card:
    backgroundColor: "{colors.ps-play}"
    textColor: "{colors.ps-play-ink}"
    rounded: "{rounded.ps-square}"
    padding: "16px"
  ps-button-fill:
    backgroundColor: "{colors.ps-accent}"
    textColor: "{colors.ps-on-accent}"
    typography: "{typography.ps-button}"
    rounded: "{rounded.ps-square}"
    padding: "0 16px"
    height: "44px"
  ps-button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ps-ink}"
    typography: "{typography.ps-button}"
    rounded: "{rounded.ps-square}"
    padding: "0 16px"
    height: "44px"
  ps-scoreboard-tile:
    backgroundColor: "{colors.ps-board}"
    textColor: "{colors.ps-board-ink}"
    rounded: "{rounded.ps-square}"
    padding: "16px"
---

# Design System: Endzone Empire

The values here are a readable mirror of `src/theme/tokens.js`, which stays the single source of truth. When the two disagree, tokens.js wins and this file is stale. The frontmatter lists the dark theme under the plain name and the light theme under a `-light` suffix or its own name.

## Overview

**Creative North Star: "The Commissioner's Desk"**

Endzone Empire is where a league gets run, week after week. The everyday surfaces are a working desk: dense, orderly, and quiet enough to make a lineup or waiver decision in seconds. Tabular numbers keep a lot of data readable at once. Color on the desk is mostly a data encoding (positions, home and away), not decoration.

The noise lives in the moments. Live games, a final score, a draft grade, a win, a trade landing: these are where the system gets loud and playful, with the Tecmo-style sprite and a scoreboard that stays black in both themes. A screen earns its loudness from what is happening in the league, never from ornament.

Home at `/user` and every league page (`/league/:leagueId/*`) are moving to the Tecmo play-select world in its own section below (owner decisions, 2026-10-15; ADR 0067). Home has shipped; the league pages moved in five waves, and all five have landed: every `/league/:leagueId/*` route is on Play-select. Two generations remain. The island's `dash-*` token group and Barlow Condensed were retired under ADR 0067's amendment (spec #2453, 2026-10-21); Archivo stays as the Play-select body face. **Legacy** pages under `src/components/` use the app tokens and MUI's ramp on the system font stack. Each generation keeps its own tokens; never mix them on one surface.

The system rejects the sportsbook look (odds boards, neon promos, betting urgency) and the cluttered legacy-portal look (ad-shaped boxes, tiny type, every widget competing).

**Key Characteristics:**
- Dark-first and light-complete: every screen ships in both themes from the same token names.
- Tabular numerals on every figure.
- Color encodes data first; the accent is reserved for primary action and live state.
- Contrast is asserted in tests, not eyeballed.

## Colors

The Play-select palette is listed in its own section below; the legacy app palette follows the app theme.

### Secondary
- **Signal Blue**: the app accent on legacy pages, links, the focus ring, and the home side of a matchup. It is lightened in dark mode so its hover tint clears AA on the raised app bar.
- **Sideline Green**: the app secondary and success color, and the away side of a matchup. The brand wordmark gradient runs from Signal Blue to Sideline Green.

### Data encodings
Position colors (`pos-qb` red, `pos-rb` green, `pos-wr` blue, `pos-te` orange, `pos-k` purple, `pos-def` gray, `pos-idp` teal) are data, not decoration. Each carries an AA label in both themes.

### Named Rules
**The One Truth Rule.** No component hard-codes a color literal. A missing color becomes a new semantic token in `tokens.js`, with its contrast pairing registered in `tokens.contrast.test.js`.

**The Island Boundary Rule.** A surface uses one generation's tokens only: Play-select surfaces use only `ps-*` tokens, and legacy pages and the app shell (Nav, Footer) only app tokens.

## Typography

**Body Font:** Archivo (with Helvetica Neue, Arial, sans-serif)
**Legacy Font:** the system stack (Roboto, Helvetica, Arial, sans-serif), on legacy pages only. No legacy face is loaded, so Android renders Roboto, Apple devices Helvetica and Windows Arial.

**Character:** Archivo is self-hosted woff2 and never fetched from Google Fonts at runtime. Play-select display type is Press Start 2P (see its section below).

### Hierarchy
- **Code** (ui-monospace, SFMono-Regular, Consolas, monospace, 600, 0.1em tracking): the invite-code input and the league-code display and input; the size follows the field.
- **Legacy ramp** (system stack): h1 2.5rem/800 down to h6 1rem/600; buttons 600 with no text transform; the `stat` variant (tabular numerals, 600) for any score or points figure.

### Named Rules
**The Tabular Figures Rule.** Every score, point total, projection, and stat is set in tabular numerals so columns line up.

**The Copy House Style Rule.** No em dashes in user-visible copy; use middot separators, hyphen scores, and en-dash ranges (ADR 0016, enforced by `npm run guards`).

**The 13px Floor Rule.** No text in new UI is set below 13px, on Play-select, on legacy pages and in articles alike. Older legacy text below 13px is raised when that code is next touched.

## Layout

The spacing scale runs in 4px steps up to 16px, then 24, 32, 48, and 64px (`space-1` to `space-8`). 

Breakpoints are MUI's defaults (sm 600px, md 900px, lg 1200px, xl 1536px). Below md, interactive targets are at least 44px. Each component opts in with the shared touch-target style (`MIN_TOUCH_TARGET_SX`); nothing in the theme enforces it, so a smaller control is its component's bug.

Density is high by design: a commissioner's desk shows a lot at once. Compact rows, striped tables, and opaque sticky columns keep scanning fast without crowding.

## Elevation & Depth

Legacy MUI cards carry a light shadow at rest, and Paper elevation maps onto three shadow tokens that differ by theme.

### Shadow Vocabulary
- **shadow-1** (light `0 1px 2px rgba(16, 24, 32, 0.08)`, dark `0 1px 2px rgba(0, 0, 0, 0.45)`): legacy cards at rest.
- **shadow-2** (light `0 4px 12px rgba(16, 24, 32, 0.10)`, dark `0 6px 16px rgba(0, 0, 0, 0.5)`): menus and raised Paper.
- **shadow-3** (light `0 12px 28px rgba(16, 24, 32, 0.16)`, dark `0 14px 32px rgba(0, 0, 0, 0.6)`): dialogs and the highest Paper.

## Shapes

Corners are consistent per generation: legacy cards at 16px, legacy buttons and inputs at 10px, and small elements at 6px; Play-select is square. On legacy pages, chips, badges, pills and scrollbar thumbs are full pills (999px); on Play-select they are square like everything else.

## Components

### Buttons
- **Legacy:** MUI buttons at 10px radius, weight 600, no elevation, transitions on background, border, and shadow over 150ms.

### Chips
- **Style:** weight 600. Legacy chips are full pills on app tokens; Play-select chips are square, painted from `ps-*` tokens on a panel fill.
- **Data chips:** position chips are filled with their encoding color and carry the fixed AA label.

### Inputs / Fields
- **Focus:** the global ring, a 2px solid outline in the focus-ring color offset by 2px, on every focusable control in both themes.

### Navigation
The app shell (Nav, Footer) stays in the app generation with app tokens, even when it frames a Play-select surface.

## Play-select: Home and league pages

Home (`/user`) is a play-call screen: a near-black field, NES-blue play cards with white X-and-O diagrams, double-ruled frames, and Press Start 2P for display. Scope is Home and every league page (ADR 0067); a page uses these tokens only once its wave has shipped, and never mixes them with the app tokens. The app shell keeps the app tokens, and Game Center's amber retro scoreboard stays amber. The `ps-*` frontmatter colors list dark under the plain name and light under a `-light` suffix. Colors with no `-light` entry (play, play-field, play-ink, play-dim, and the four board colors) are the same in both themes.

**Spec status.** The design canvas (10 boards, published version 27 at https://claude.ai/artifact/MU9fvovmpKB5cSD5eExJWe) is the spec; its working files are in `docs/design/home/`. Shipped in #2315: the colors are the `ps-*` tokens (named `home-*` until ADR 0067 wave 1a) in `src/theme/tokens.js` (plus `ps-selection` and `ps-flash` for text selection and the score flash), with their contrast pairs in `tokens.contrast.test.js`, and the generic primitives live in `src/shared/ui/playselect/` while the Home-only pieces stay in `src/components/UserPage/LeagueCards/`. The Create league and Join league dialogs (#2454) are on the kit: the 6px double frame on the Field scrim, a pixel title over a 2px rule, the one forward action a fill, Back and Cancel ghosts, and refusals in the Danger edge inside the dialog.

### Palette (both themes)
- **Field** (ps-field): the page ground, near-black in dark and pale lavender-white in light. **Panel** (ps-panel): the fill inside frames.
- **Menu panel** (ps-menu-panel, ps-menu-skel): on Home with its Create and Join dialogs, and on the league dashboard with its chat drawer, the panel is NES navy in dark so frames read as play-select menus on the black Field and a live Board stands apart; light keeps the white Panel. Other league pages keep ps-panel (#2652, #2660, owner 2026-10-30).
- **Frame** (ps-frame): the double rule, pale periwinkle in dark and the play blue in light. **Rule** (ps-rule): the 2px inner dividers. **Frame 2** (ps-frame-2): the 2px edge of a tertiary frame, the Rule colour on the dark Field and the Frame colour on the lavender one. **Line** (ps-line): bracket connectors and the edges of game, Bye and open-slot boxes, 3:1 on the Panel in both themes; a lit path is Ink.
- **Ink** and **Dim** (ps-ink, ps-dim): text tiers on the page and panels.
- **Play, Play field, Play ink, Play dim**: the card's NES-blue fill, its darker field band, the white diagram and name, and the pale blue for league lines and hash marks. **Play accent** with **On play accent** is the field green of the filled foot and the Live lock line on the card. Fixed in both themes, like the scoreboard.
- **Accent** (ps-accent) with **On accent**: field green in dark and the deep green in light; the one filled action and live state.
- **Cursor** (ps-cursor): yellow in dark and a dark gold in light; the selected play's frame only.
- **Danger** with **On danger**: red for the urgent strip, the urgent cursor, and error panels.
- **Board** family: black, fixed in both themes, with white ink, a dim ink, and a rule, for the live scoreboard and pick'em tiles. **Skel** is the loading block.

### Type
Press Start 2P (display) is set at 16, 24, and 32px only, on an 8px grid, uppercase, line height 1.5 (1.3 on the 32px h1). 32px is the desktop h1 and big scores, 24px is the phone h1, phone scores, and the desktop h2, and 16px is the phone h2, play-card names, tile titles, lock times, and chip and badge text. Anything the pixel face is asked to set smaller snaps up to 16px; there are no other sizes. Archivo is the body at 16px, with 15px (600) for button and link labels, 14px for league lines, lock notes, and captions, and 13px for design notes and small meta. Pixel type is for headings, scores, card names, and lock times; anything read as a sentence stays Archivo.

### Frame
The one frame is a 6px double rule in Frame color with square corners and Panel fill, with a 2px solid Rule divider under its header (header padding 14px by 20px, 12px by 14px on phones). The scoreboard tile and the error panel use the same 6px double rule, in Board dim and Danger. There are no radii and no shadows on Home other than the focus halo.

### Play card
The signature: a column of an optional urgent strip, the field band, the body, and the foot.
- **Field band:** Play field fill between two 2px dashed Play dim rules, holding a pixel pictogram (96 by 48 viewBox on a 2px grid, white, crisp edges) drawn from X and O sprites, stepped routes, and arrowheads. One pictogram per play kind: picks, lineup, draft, waivers, trade, trophy, create, join. 144px wide on desktop, 96px on phones.
- **Body:** the play name in Pixel 16, the league and detail line in Play dim, then the lock day and time in Pixel 16 with a one-line lock note.
- **Foot:** a 44px bar pinned to the card bottom with a 2px Play ink border. The lead card's foot is the one filled action (Play accent fill, On play accent label, weight 700). Every other foot is outlined in Play ink. A play across several leagues is a group with one foot per league, and only the first can be filled.
- **Urgent strip:** under one hour, a Danger band across the card top with a pixel clock icon and "38 min left" in On danger.
- **Cursor:** the lead card (see The One Cursor Rule) sits in a 4px Cursor-colored frame with 8px of padding around the card. Under one hour the frame turns Danger. Non-lead cards keep the same padding with a transparent border so nothing shifts.

### Odds bar
Win probability as 20 blocks, 12px tall and 2px apart, each block worth 5 points. Filled blocks are Accent only while the matchup is live and Frame color before kickoff. Empty blocks are a 2px Dim outline. On the scoreboard tile the bar sits on Board with a bright green fill. The bar is `role="img"` with the percent in its label, with a pixel percent and "win probability · Endzone Forecast" under it.

### Scoreboard tile and pick'em tile
A live matchup or pick'em league on Board black with the 6px double rule in Board dim. The title is Pixel 16, then a status line in Board dim, then the score block as one link: You and opponent figures in Pixel 32 (24 on phones) with the leader in white and the trailer in Board dim, the margin in Pixel 16, a "Matchup" cue with a pixel arrow, and the odds bar. The league's other links run underneath in the fixed order Matchup, Lineup, Picks, Waivers, keeping only those the league has, divided by a Board rule. The pick'em tile swaps the score block for one Pixel 32 figure (points, or a record in straight-up leagues) with its label and a "Picks" cue.

### Buttons, links, chips
Buttons are square, 44px tall, 2px bordered, Archivo 600 at 15px with a pixel arrow: Fill (Accent), Ghost (Ink border and label), and Quiet (transparent border, Dim label). Links are 44px targets in Ink with a 2px Dim underline offset 5px. The Live chip is a 2px Accent outline with Accent Pixel 16 text and a square 8px dot. Count badges are 28px squares with a 2px Ink border.

### Focus and motion
- **Focus ring:** a 3px solid white outline with no offset and a 7px halo in the dark Field color (`box-shadow: 0 0 0 7px`), on every focusable control in both themes. Text selection is cursor yellow on dark Field. The halo is the one box-shadow allowed on Play-select (see The Square Rule).
- **Cursor blink:** the cursor frame's border blinks off and on three times (0.5s, stepped), then rests lit. Under `prefers-reduced-motion: reduce` the blink is off. Hover brightens a button or link by 12% (`filter: brightness(1.12)`).
- **Cursor move:** hover (on pointer devices) or keyboard focus inside a play card moves the cursor frame to that card at once, in the lead's colour if it is the lead and in Cursor yellow otherwise, and clears the frame from the lead. When the pointer or focus leaves, the cursor goes back to the lead.
- **Press:** while a play card is pressed its frame turns white and its content drops 2px. Under reduced motion the frame still turns white but the content does not move.
- **Score flash:** when a refresh changes a live score, the score block flashes a 16% white wash three times (0.3s, stepped), then holds. Under reduced motion there is no wash: the global reset in `src/theme/base.css` zeroes the animation (ruling, issue #3473).
- **Huddle break:** when nothing needs the manager, the Call your plays frame shows a pixel huddle on a Play field band that steps once through three frames (0.4s each: the huddle, halfway out, the formation set on the line), then holds the set formation, over "All plays called". Under reduced motion it shows the set formation only. No cursor and no filled action. Nothing else on Home animates.
- **Bracket connectors:** on the Bracket screen's first render of a bracket, the connectors draw in one round at a time, round one first, the whole bracket inside one second. Switching brackets afterwards shows them at once. Under reduced motion they are drawn at once.
- **Bracket winner flash:** when a re-read of the bracket turns a game final, the advancing Team's box plays the Score flash. Nothing flashes on first load. A winner flash for a bracket not on screen is dropped, not held for later.
- **Champion moment:** a complete season's Playoff bracket, the first time this browser shows it for this League and season: a Pixel "CHAMPION" banner steps in under the Final column in three frames and the champion's box flashes three times, then both hold. Later visits show the banner held with no motion, and the Consolation bracket never shows it. Under reduced motion the banner shows held. No Accent green and no Danger red.

### League pages
The canvas at https://claude.ai/artifact/PrJq3Dhr94dkYbkG4hw2Vj (version 12, working files and the full rulings log in `docs/design/league/`) is the spec for every league page; ADR 0067 sets the waves. The pieces below extend Home's.
- **Page skeleton:** pixel h1 (the league name), a chip row (the phase chip, a team-count chip only outside the live season, the Live chip on game day; on a complete league the phase chip is the only chip, with no team-count and no Draft Complete chip, per the 2026-11-18 rulings in `docs/design/league/RULINGS.md`) and an Archivo "Times in CDT" line; then Your move, then the page's main board, then secondary frames. In an in-season fantasy league the dashboard adds one link row to this skeleton, "League pages", after Your move. No new navigation otherwise: each page restyles the navigation it has (breadcrumbs, back links).
- **Chat control:** below `sm` the chat is a 44px Ghost button labelled "Chat" in the page head's right slot with the 28px unread count badge, and from `sm` up it is the fixed 56px button bottom-right (2026-11-18 ruling 1).
- **Your move:** the lead play card on the viewer's next move in this league, with non-lead plays as compact cards beside it (name, lock, foot; no field band). Its note names the reason and the fix ("Start Jordan Addison for Puka Nacua · +23.0 pts"). The badge counts the cards. When nothing is due it is a calm "You're set" card with no cursor and no filled action.
- **Container tiers:** Board black for live state; the 6px double rule for primary frames (Your move, Matchup, My team, Standings); a 2px rule with a Pixel 16 h2 for tertiary frames (Recap, Around the league, Recent activity, Pick'em, Commissioner). Primary h2s are Pixel 24 on desktop and 16 on phones.
- **Versus panel:** before kickoff the Matchup frame pivots on a Pixel "VS" in Ink (32 desktop, 24 phones) on the projected figures' baseline, at every width; its odds bar stays Frame colour.
- **Live scoreboard:** Board black edge to edge, both sides on two equal columns, names on one baseline, the margin ("UP 2.1") under the viewer's score, "As of 2:40 PM" under the Live chip, a full-width live odds bar, and a polite live region carrying the score sentence. On game day it sits directly under Your move, and it leads the page when no lock is under an hour.
- **Standings screen:** rank in Pixel 16, then team, W-L-T, PF, PA, STRK in tabular figures, where 44px is the least a row can be; from 900px a Team name that does not fit its column wraps onto as many lines as it needs and is never cut; the viewer's row is Play-blue with a pixel arrow (not a cursor); a dashed Frame rule marks the playoff line. Before Week 1 only Rank and Team show. From 900px to 1199px the numeric columns are compact so Team keeps its width. Phones show the viewer's row with two teams either side and a "Full standings" link. The team mark shows only where the Team column is 240px or more, and the pick'em-only dashboard table carries seven columns with a 240px Team floor.
- **Tags:** position tags are a 2px border and text in the position colour (data encodings, exempt from the red and green rules); injury tags are outlined ("Q", "D") or a filled Ink "OUT"; activity kind tags use the product's kinds. Chips with a status word are Pixel 16; in-row badges are Archivo 13 700 uppercase. Nothing is set below 13px.
- **Starter state marks (Matchup Starters, #2395):** In progress is a solid 12px square in Danger that blinks lit then dim on a 1s stepped cycle (it holds lit under reduced motion; the legend sample never blinks); Final is a 12px 3x3 pixel checker in Ink; Yet to play is an empty 12px square with a 2px Dim outline. Desktop prints the word beside the mark; on phones the word is screen-reader-only and a starter cell is three lines (name and injury tag, mark and figure, game text), with "DET · Bye" on the game line for a starter with no opponent.
- **Tables and forms:** sticky first column and a scrolling box at phone width; buttons inside dense desktop tables may be 36px, every other control is 44px. Toggles, tabs and radio cards show their selected state with a word, dot or arrow as well as the Play-blue fill.
- **Bracket screen** (`/league/:id/bracket`, fantasy only, spec #3417): the Playoff bracket, and the Consolation bracket behind a Playoffs and Consolation switch when the League has one. One column per round from 900px, and one round at a time below it with a round switcher that opens on the round being played. Each game is a link to its Matchup page, with both Teams' seeds, names and scores. The Team that advanced carries the word mark "Advanced" (or "Champion" in a complete season), the eliminated Team prints in Dim, and the viewer's Team is Play blue with a pixel arrow. When the viewer's own box flashes (a Bracket winner flash or the Champion moment), its lit row takes the wash under its text, because its Play-blue fill is opaque. Live scores: a game in the League's current week shows the scores of that week's Matchups, which the score feed keeps current, and plays the Score flash when a refresh changes one; the other games keep the bracket's scores. The bracket is read again when the current week changes. Path highlight (from 900px, on a pointer device): hovering a Team's row lights every box and connector of that Team's path in Ink, and leaving clears it; keyboard focus on a game lights the paths of both its Teams, and blurring clears them. The viewer's Team's path is always lit, and below 900px it is the only path lit. The game box stays one link. A caption above each game box says its Kickoff (Scheduled when none is set), Live, Awaiting final or Final (#3505), and a game not yet kicked off prints no scores. An unplayed round shows empty slots reading "Set after Week n". No cursor and no filled action. The rulings are in `docs/design/league/RULINGS.md`.
- **Say it once:** one label per destination ("Set lineup" as an action, "Lineup" in link rows, "Matchup" for the matchup page), one Endzone Forecast credit per frame, one lock time per fact.

### Playoff look
During the playoffs Game Center and Matchup wear a temporary look (#3621, owner request 2026-12-24; the approved mock is https://claude.ai/artifact/EW2mHPutvRUBRdfFXGvNyY, working files in `docs/design/playoff-snow/`). It is on for a playoff Matchup that is not consolation: that Matchup's page, and any Game Center week that holds one. "All weeks", consolation games and the regular season look as they always do. It follows the bracket, not the calendar: it switches itself off when the League's season completes, and it returns with the next postseason. The code is `src/features/playoff-look`; every rule is scoped under `.po-look`.
- **Round sign:** a Play field band above the page head with chase lights (6px square bulbs in two interleaved rows, one lit while the other dims, swapping each half second), a pictogram (the bracket; the Trophy in the Final), the round's screen name in Pixel 24 (16 on phones; the Final is 32 and 24), a stakes line in Play dim ("Winners advance", "Winners reach the Final", "For the champion Trophy") and the "Snow: On / Off" switch, a 44px ghost button in Play ink whose label carries its state; under 375px the pictogram steps aside so the name and the switch share one row. The sign is not a heading and not a landmark. A League whose settings cannot name the round reads "Playoffs" with no stakes line.
- **Snow:** three layers of square flakes step down the page behind every panel, each layer moving one whole tile per loop with `steps()`: 2px in Rule, then 4px squares and 6px plus shapes in Frame (Play dim and Play ink inside the sign). Light theme flakes are therefore blue and periwinkle. The ground is one viewport tall and sticky inside the page root, painted under the column by tree order with no stacking context, so it never covers the app shell and never traps a cutscene or a toast under a dialog. No flake crosses a score or a sentence: panels are opaque, the page head keeps a Field backing and the stakes line a Play field backing.
- **Drifts:** a stepped 12px drift in Snow with a Frame 2 edge sits on the top edge of the sign, the scoreboard and the frames, built in six steps. Once its game has started, a rise in the viewer's Team's score knocks the scoreboard's drift off in three steps, and it builds back and then rests.
- **The Final:** the lights, the Trophy and, once the game has started, the scoreboard's double rule turn Trophy gold, gold flakes join the snow, a white glint steps across the Trophy, and three stepped fireworks (four frames each) play when the page opens and on each score by the viewer's Team.
- **Off and still:** Snow: Off (per device) removes the flakes and the fireworks and stills the lights and the drifts, which rest in place. Under reduced motion nothing moves: the flakes and drifts hold as a still and the fireworks do not show.
- **Tokens:** Snow (ps-snow, the drift fill) and Trophy (ps-trophy, fixed in both themes like the Play field and the Board it sits on, paired at 3:1 on each). Neither is used outside this look, and no red or green decorates it (The Green Means Go Rule, The Red Is Rare Rule).

### Named Rules
**The One Cursor Rule.** At most one play on a page wears the cursor frame, and a page where nothing needs the viewer has none: the earliest lock leads, and a live draft never outranks a pick that locks during it. Hover or focus moves that one cursor and never adds a second. A second cursor means neither is selected.

**The Steps Not Slides Rule.** Home motion jumps in stepped frames, as an 8-bit screen does. It never eases, fades or slides.

**The One Filled Action Rule.** One filled green button per page, on the lead play's foot. Every other control is ghost, quiet, or an underlined link.

**The Green Means Go Rule.** Accent green appears only on the one filled action and on live state (the live chip and the live odds bar). It never decorates, and an odds bar before kickoff is Frame color.

**The Red Is Rare Rule.** Danger red appears only when a lock is under one hour (the urgent strip and the cursor turned red), when a draft pick clock is under 30 seconds, for errors, and for the blinking light of a starter whose game is in progress (Matchup Starters, #2395, owner request 2026-10-20). A page with nothing urgent and no error has no red.

**The Shared Lock Rule.** Plays that share a lock are one card, not several (picks and a lineup locking at the same kickoff are one card with a foot each). One play across several leagues is a single card with one foot link per league.

**The Square Rule.** Nothing on a Play-select surface has a corner radius: frames, buttons, chips, badges, tags, status dots, and radio and checkbox dots are all square. No Play-select surface has a drop shadow, an inset shadow or a stripe drawn with a shadow; the focus halo is the one box-shadow allowed, because it is a ring and not depth. Depth is the double rule and the Play-blue fill against the Field.

## Do's and Don'ts

### Do:
- **Do** take every value from `src/theme/tokens.js`, and add a semantic token (and its contrast pairing) when one is missing.
- **Do** ship both themes for every screen, using each theme's own values and never a mix.
- **Do** set every figure in tabular numerals.
- **Do** save loudness for live state and big moments: live chips, finals, grades, wins, the scoreboard.
- **Do** keep a visible 2px focus ring and honor the global reduced-motion policy, which makes transitions instant.
- **Do** use inline stroke SVG icons on a 20 or 24px grid.

### Don't:
- **Don't** hard-code a color literal in CSS, `sx`, or inline styles.
- **Don't** mix Play-select and app tokens on one surface.
- **Don't** put a shadow on a Play-select surface; the focus halo is the only exception.
- **Don't** borrow sportsbook visuals: odds boards, neon promos, countdown urgency.
- **Don't** add legacy-portal clutter: ad-shaped boxes, tiny type, widgets competing for attention.
- **Don't** use emoji in the product, or em dashes in its copy.
- **Don't** use a position color as decoration.
