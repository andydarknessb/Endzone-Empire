# Playoff cutscene art

The approved pixel art and storyboards for the three playoff scenes of the
Postgame cutscene: ADVANCED, CHAMPION and ELIMINATED (the runner-up plays
ELIMINATED with its own caption). Approved by the owner on 2026-12-17 as v8
of the preview artifact https://claude.ai/artifact/SEL4BbHouCwFeUqnQwNGiQ.
The spec that builds it into the app links here.

## Files

- `art.js` is the source of truth: the sprite frames (row strings in the
  shared TecmoSprite role letters plus shades), the 320x180 wide and 180x320
  portrait stage layouts (`LAYOUTS`), the stadium painter, the effects and the
  three 10-second scene renderers (`SCENES[name].render(ctx, t, { kit, seed,
  score, layout })`). It runs in a browser or in Node (`require`).
- `page.html` is the review page template; `build.js` inlines `art.js` into it
  and writes `playoff-sprites.html` and `frames.json` (every frame set) beside
  it. The folder's `.gitignore` keeps both out of the tree: run `node build.js`
  and open `playoff-sprites.html`. Its team names, scores and League name are
  sample text; the real ones come from the cutscene item.

## The contract a port relies on

- `SCENES` keys are lowercase: `advanced`, `champion`, `eliminated`. The
  runner-up renders `eliminated`; only its caption differs. Each entry has
  `render`, `captionAt` (milliseconds: 6000, 4600, 2000) and `beats`
  (`[ms, text]` pairs). `DONE_MS` is 10000.
- `render(ctx, t, { kit, seed, score, layout })`: `ctx` needs only `fillStyle`
  and `fillRect`; `t` is milliseconds from 0 to `DONE_MS`; `kit` is
  `{ helmet, jersey, pants, accent }`; `seed` is the jersey number; `score` is
  a string, the two scores space-separated for the scoreboard (`'112.4 98.6'`,
  winner first); `layout` is a `LAYOUTS` entry and defaults to `LAYOUTS.wide`.
  A number or missing `score` throws.
- `LAYOUTS.wide` and `LAYOUTS.portrait` give their size as `sw` and `sh`
  (320 by 180, 180 by 320). One unit is one canvas pixel: scale the canvas,
  not the drawing.
- Frames: `HERO` 48x80, `BUST` 96x128, `MATE` 40x64, each `{ rows, number }`.
  Rows use only `.HhJjkPpASsFBWYOGg`.
- The captions in `page.html` follow spec #3512: scores joined with "TO",
  never a dash.

## Role letters

H helmet, J jersey, P pants, A accent take the Team kit's colours; h, j, p are
their shades and k the jersey highlight. S skin and s its shade, F facemask
grey, B black, W white, Y and O Trophy gold and its shade, G and g the cooler's
orange. Kits are `teamKit.js`'s `TEAM_KITS`.

## What the owner approved

- A 96x128 close-up of the hero, cut off at the waist by the frame, for the
  hero's beats; the 48x80 hero and 40x64 teammates for the wide shots.
- Portrait stage on a screen taller than wide, wide stage otherwise.
- ADVANCED: arms up to the crowd, the wave, a leap, teammates, streamers.
- CHAMPION: fist pumps, the Gatorade bath, the Trophy overhead by 4.4 s, the
  mob, the team shot, a final close-up. One full-frame white flash.
- ELIMINATED: sad but warm. Kneel in the rain, a teammate's hand up and a
  shoulder pat in a pool of light; the board stays readable.
- Every motion moves in steps (DESIGN.md, the Steps Not Slides Rule). At most
  three fireworks at once; confetti in the kit's colours and white.
