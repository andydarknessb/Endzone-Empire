/**
 * SINGLE SOURCE OF TRUTH for the design system.
 *
 * Every color, radius, spacing step, elevation, and motion value lives here.
 * Two consumers derive from these tokens so nothing can drift:
 *   1. buildTheme() in AppThemeProvider maps them into the MUI palette/shape.
 *   2. AppThemeProvider injects them as CSS custom properties on <html>, so
 *      plain-CSS files reference them with var(--token) and stay theme-aware.
 *
 * Rule: no component (CSS, sx, or inline) should hard-code a color literal.
 * Add a semantic token here and reference it instead.
 */

// Per-theme colors. Keys are semantic (what the color is for), never literal
// ("accent", not "blue"). Contrast pairings are verified in tokens.contrast.test.js.
export const colorTokens = {
  light: {
    'bg-page': '#f4f6f8',
    surface: '#ffffff',
    'surface-raised': '#ffffff',
    'surface-sunken': '#eceff2',
    'text-primary': '#1a2129',
    'text-muted': '#586472',
    'text-inverse': '#ffffff',
    'border-subtle': '#dde2e7',
    'border-strong': '#c3ccd4',
    accent: '#1e5bb8',
    'accent-hover': '#17498f',
    'accent-soft': 'rgba(30, 91, 184, 0.10)',
    'on-accent': '#ffffff',
    secondary: '#18784a',
    success: '#18784a',
    danger: '#c62828',
    warning: '#8a5a00',
    // The filled info toast (the Draft board's "You're on the clock!"): its fill and the label on it, 4.80:1 (#3020).
    info: '#0277bd',
    'on-info': '#ffffff',
    // Opaque (not alpha) so the ratio against each surface it can sit on is
    // fixed: one measurement covers every surface, where an alpha would need
    // one per backdrop it composites over (tokens.contrast.test.js can measure
    // those since #203, but the ring wants a single answer). This is `accent`
    // with the alpha dropped. See #155.
    'focus-ring': '#1e5bb8',
    overlay: 'rgba(15, 20, 25, 0.5)',
    // Fantasy position palette (data encoding). Light theme: saturated, dark
    // enough to carry white (`text-inverse`) chip/avatar labels at AA.
    'pos-qb': '#c62828', // red
    'pos-rb': '#15663f', // green
    'pos-wr': '#1e5bb8', // blue
    'pos-te': '#9a5100', // orange
    'pos-k': '#6d28d9', // purple
    'pos-def': '#4b5c66', // gray
    'pos-idp': '#008477', // teal — individual defenders (DE/DT/LB/CB/S/DB)
    // Opaque table row shades. Sticky cells inherit these so the pinned column
    // has no seam against the striped/hover row (transparency would let
    // scrolled content bleed through).
    'row-stripe': '#f7f9fb',
    'row-hover': '#eaeff4',
    // Medal accents for podium/standings UI. Gold reuses `warning`; these two
    // fill the silver/bronze slots MUI's palette has no equivalent for.
    'medal-silver': '#9aa5b1',
    'medal-bronze': '#a56a3a',
    // ---- Play-select, Home `/user` and league pages (DESIGN.md "Play-select: Home and league pages").
    // Play-select surfaces paint only from `ps-*`, and no other surface borrows
    // them. play*, board* and ps-focus/-halo are the same in both themes.
    // Pairings: tokens.contrast.test.js.
    'ps-field': '#eceef8',
    'ps-panel': '#ffffff',
    // Menu panel and skeleton (owner, 2026-10-30, #2652, #2660): NES navy in dark so frames read as play-select
    // menus on the black Field and the black Board stands apart. Home, its Join and Create dialogs, and the league
    // dashboard (its root and chat drawer) remap --ps-panel and --ps-skel to these via MENU_PANEL_VARS
    // (shared/ui/playselect/root.js); other league pages keep ps-panel.
    'ps-menu-panel': '#ffffff',
    'ps-menu-skel': '#dde1f0',
    'ps-frame': '#1830b8',
    'ps-rule': '#b4bce0',
    // Lines that carry structure on a Play-select panel (bracket connectors and box edges): 3:1 on ps-panel (#3504).
    'ps-line': '#7880b0',
    // The 2px edge of a tertiary frame (Recap, Around the league, Recent activity, Pick'em,
    // Commissioner): the Rule colour on the dark Field, the Frame colour on the lavender one.
    'ps-frame-2': '#1830b8',
    'ps-ink': '#0c0e1c',
    'ps-dim': '#4a5070',
    'ps-play': '#1830b8',
    'ps-play-field': '#0f2190',
    'ps-play-ink': '#ffffff',
    'ps-play-dim': '#c8d0ff',
    // The one filled foot and the Live lock line sit on the Play blue, which is the
    // same in both themes, so their green and its label are fixed too (the kit's
    // playAccent / onPlayAccent); the page-level accent flips with the theme.
    'ps-play-accent': '#2fd97b',
    'ps-on-play-accent': '#07080f',
    'ps-accent': '#0f6a41',
    'ps-on-accent': '#ffffff',
    'ps-cursor': '#a86e00',
    'ps-danger': '#c62828',
    'ps-on-danger': '#ffffff',
    'ps-board': '#000000',
    'ps-board-ink': '#ffffff',
    'ps-board-dim': '#a8adc8',
    'ps-board-rule': '#3a4170',
    // The scoreboard's live odds fill (a bright green on Board black).
    'ps-board-live': '#2fd97b',
    // Retro scoreboard amber (ADR 0067 item 4): the retro scoreboard LED face and its dim.
    'ps-led': '#ffb547',
    'ps-led-dim': 'rgba(255, 181, 71, 0.28)',
    'ps-skel': '#dde1f0',
    // Game log cells: typical, above and below the player's own average (ps-ink sits on each).
    'ps-cell': '#f1f3fb',
    'ps-cell-above': '#cadfd5',
    'ps-cell-below': '#f8e3e3',
    // Focus ring and press frame, and the dark halo behind the ring.
    'ps-focus': '#ffffff',
    'ps-halo': '#07080f',
    // Selection is cursor yellow in both themes; the score flash is a 16% white wash on the board.
    'ps-selection': '#f8d030',
    'ps-flash': 'rgba(255, 255, 255, 0.16)',
    // Podium medals on a Play-select frame: non-text marks, 3:1 against ps-panel (tokens.contrast.test.js).
    'ps-medal-gold': '#8a5a00',
    'ps-medal-silver': '#6e7781',
    'ps-medal-bronze': '#a0602a',
    // Playoff look (#3621): the snow drift's fill, and the trophy gold on the Play field and the Board, fixed in both themes like them.
    'ps-snow': '#ffffff',
    'ps-trophy': '#f0b429',
  },
  dark: {
    'bg-page': '#0f1419',
    surface: '#1a2129',
    'surface-raised': '#222c37',
    'surface-sunken': '#0b0f13',
    'text-primary': '#e6edf3',
    'text-muted': '#9aa7b4',
    'text-inverse': '#0f1419',
    'border-subtle': '#2a3441',
    'border-strong': '#3a4756',
    // Lightened twice from an original #4f8cff, both times for the same
    // surface. First to #5c93ff, which cleared AA on `bg-page`/`surface` but
    // came in at 4.4:1 against `surface-raised` (the app bar). That value held
    // for the *base* app-bar pairing, but #203 taught the contrast guard to
    // composite alpha over a named backdrop and exposed a pairing nobody could
    // measure before: the Nav link hover, `accent` on `accent-soft` (accent at
    // alpha 0.16) over that same `surface-raised`, which measured 3.75:1 — the
    // tint moves the effective background lighter without moving the text, so
    // the underlying base pairing had never captured it. Lightened a second
    // time to #7eaaff so the hover composite clears AA too (#237); see
    // tokens.contrast.test.js for the asserted pairing and every other ratio
    // this move touches. That second lightening left `accent-hover` almost
    // indistinguishable from `accent` (1.05:1, down from ~1.35:1): nothing
    // asserted the resting/hover delta, so the regression shipped unnoticed.
    // Lightened `accent-hover` to #a9c6ff to restore a ~1.34:1 delta while
    // keeping `on-accent` on it near 10.88:1 and its own ratio against
    // `surface-raised` near 8.23:1 (#267); see tokens.contrast.test.js.
    accent: '#7eaaff',
    'accent-hover': '#a9c6ff',
    'accent-soft': 'rgba(126, 170, 255, 0.16)',
    'on-accent': '#0b1220',
    secondary: '#7ee2a8',
    success: '#7ee2a8',
    danger: '#ff6b6b',
    warning: '#f0b34e',
    // The filled info toast in dark, painted by the MuiAlert filledInfo override: 8.04:1 with on-info (#3020).
    info: '#29b6f6',
    'on-info': '#0f1419',
    // Opaque (not alpha); see the light-theme note above and #155. Kept equal
    // to `accent` through both lightenings (#237).
    'focus-ring': '#7eaaff',
    overlay: 'rgba(0, 0, 0, 0.6)',
    // Fantasy position palette (data encoding). Dark theme: lighter, brighter
    // fills that carry the dark `text-inverse` label at AA.
    'pos-qb': '#ff8a80', // red
    'pos-rb': '#7ee2a8', // green
    'pos-wr': '#7fb0ff', // blue
    'pos-te': '#f0b34e', // orange
    'pos-k': '#c4a2f5', // purple
    'pos-def': '#b0bec5', // gray
    'pos-idp': '#4db6ac', // teal — individual defenders (DE/DT/LB/CB/S/DB)
    // Opaque table row shades (see the light theme note above).
    'row-stripe': '#1e2732',
    'row-hover': '#28323e',
    // Medal accents for podium/standings UI (see the light theme note above).
    'medal-silver': '#b8c0c9',
    'medal-bronze': '#c98a54',
    // ---- Play-select, Home `/user` and league pages (DESIGN.md "Play-select: Home and league pages").
    // Play-select surfaces paint only from `ps-*`, and no other surface borrows
    // them. play*, board* and ps-focus/-halo are the same in both themes.
    // Pairings: tokens.contrast.test.js.
    'ps-field': '#07080f',
    'ps-panel': '#10131f',
    'ps-menu-panel': '#121c4c',
    'ps-menu-skel': '#2e3c7a',
    'ps-frame': '#c8d0ff',
    'ps-rule': '#3a4170',
    'ps-line': '#626aa0',
    'ps-frame-2': '#3a4170',
    'ps-ink': '#f4f4f8',
    'ps-dim': '#a8adc8',
    'ps-play': '#1830b8',
    'ps-play-field': '#0f2190',
    'ps-play-ink': '#ffffff',
    'ps-play-dim': '#c8d0ff',
    // The one filled foot and the Live lock line sit on the Play blue, which is the
    // same in both themes, so their green and its label are fixed too (the kit's
    // playAccent / onPlayAccent); the page-level accent flips with the theme.
    'ps-play-accent': '#2fd97b',
    'ps-on-play-accent': '#07080f',
    'ps-accent': '#2fd97b',
    'ps-on-accent': '#07080f',
    'ps-cursor': '#f8d030',
    'ps-danger': '#ff5a4a',
    'ps-on-danger': '#07080f',
    'ps-board': '#000000',
    'ps-board-ink': '#ffffff',
    'ps-board-dim': '#a8adc8',
    'ps-board-rule': '#3a4170',
    // The scoreboard's live odds fill (a bright green on Board black).
    'ps-board-live': '#2fd97b',
    // Retro scoreboard amber (ADR 0067 item 4): the LED face and its dim.
    'ps-led': '#ffb547',
    'ps-led-dim': 'rgba(255, 181, 71, 0.28)',
    'ps-skel': '#2a3052',
    'ps-cell': '#1d202f',
    'ps-cell-above': '#174335',
    'ps-cell-below': '#3b2027',
    // Focus ring and press frame, and the dark halo behind the ring.
    'ps-focus': '#ffffff',
    'ps-halo': '#07080f',
    // Selection is cursor yellow in both themes; the score flash is a 16% white wash on the board.
    'ps-selection': '#f8d030',
    'ps-flash': 'rgba(255, 255, 255, 0.16)',
    'ps-medal-gold': '#f0b429',
    'ps-medal-silver': '#b8c0c9',
    'ps-medal-bronze': '#c98a54',
    'ps-snow': '#f4f4f8',
    'ps-trophy': '#f0b429',
  },
};

// Per-theme elevation. Shadows read differently on light vs dark surfaces.
export const elevationTokens = {
  light: {
    'shadow-1': '0 1px 2px rgba(16, 24, 32, 0.08)',
    'shadow-2': '0 4px 12px rgba(16, 24, 32, 0.10)',
    'shadow-3': '0 12px 28px rgba(16, 24, 32, 0.16)',
  },
  dark: {
    'shadow-1': '0 1px 2px rgba(0, 0, 0, 0.45)',
    'shadow-2': '0 6px 16px rgba(0, 0, 0, 0.5)',
    'shadow-3': '0 14px 32px rgba(0, 0, 0, 0.6)',
  },
};

// Theme-independent scales (spacing, radii, motion, and a fixed light color for
// text that always sits on a dark photo overlay regardless of theme).
export const scaleTokens = {
  'space-1': '4px',
  'space-2': '8px',
  'space-3': '12px',
  'space-4': '16px',
  'space-5': '24px',
  'space-6': '32px',
  'space-7': '48px',
  'space-8': '64px',
  'radius-sm': '6px',
  'radius-md': '10px',
  'radius-lg': '16px',
  'radius-pill': '999px',
  'transition-fast': '150ms',
  'transition-base': '200ms',
  // Brand wordmark gradient (public layer + landing hero). References the
  // per-theme accent/secondary vars so it resolves correctly in both themes
  // while keeping the gradient literal in one place.
  'gradient-brand': 'linear-gradient(90deg, var(--accent), var(--secondary))',
  // Fixed light text + dark scrim for content that always sits on a photo
  // background (UserPage), independent of the active theme. `scrim` is
  // asserted at the AA_TEXT (4.5:1) body-text threshold, not the large-text
  // one `overlay` still holds to; see tokens.contrast.test.js (#238).
  'on-overlay': '#f4f6f8',
  scrim: 'rgba(0, 0, 0, 0.56)',
};

export const BORDER_RADIUS = 10; // matches --radius-md; consumed by MUI shape

/**
 * Flatten the tokens for a given mode into a { '--name': value } map ready to
 * write onto an element's style. Colors + elevation are mode-specific; scales
 * are shared.
 */
export function cssVarsForMode(mode) {
  const source = {
    ...colorTokens[mode],
    ...elevationTokens[mode],
    ...scaleTokens,
  };
  const vars = {};
  for (const [name, value] of Object.entries(source)) {
    vars[`--${name}`] = value;
  }
  return vars;
}
