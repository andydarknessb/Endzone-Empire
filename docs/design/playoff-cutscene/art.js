// Playoff cutscene pixel art. Sprites are row strings in the shared TecmoSprite
// role letters (H helmet, J jersey, P pants, A accent, S skin, F facemask,
// B black, W white, Y gold) plus shades (h j p s O) and G/g (cooler orange).
// The hero is 48x80; teammates reuse the 40x64 player. Stage is 320x180 (wide) or 180x320 (portrait).
(function (root) {
  // ---------------------------------------------------------------- grid kit
  const grid = (w, h) => Array.from({ length: h }, () => Array(w).fill('.'));
  const put = (g, x, y, ch) => {
    if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = ch;
  };
  const rect = (g, x0, y0, x1, y1, ch) => {
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) put(g, x, y, ch);
  };
  const stamp = (g, rows, x0, y0) => rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (c !== '.') put(g, x0 + x, y0 + y, c);
  }));
  const along = (a, b, f) => [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f)];
  const line = (g, a, b, w, ch) => {
    const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) || 1;
    const lo = -Math.floor((w - 1) / 2);
    for (let i = 0; i <= n; i += 1) {
      const [x, y] = along(a, b, i / n);
      for (let dy = lo; dy < lo + w; dy += 1) for (let dx = lo; dx < lo + w; dx += 1) put(g, x + dx, y + dy, ch);
    }
  };

  // Composite `layer` over `base` with a 1px black outline. `onFilled` lets the
  // outline cut across drawn pixels; `keep` discs [x, y, r] get no outline.
  function over(base, layer, { onFilled = true, keep = [] } = {}) {
    const h = layer.length;
    const w = layer[0].length;
    const filled = (x, y) => y >= 0 && y < h && x >= 0 && x < w && layer[y][x] !== '.';
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (filled(x, y)) { base[y][x] = layer[y][x]; continue; }
        if (!(filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) continue;
        if (keep.some(([kx, ky, r]) => (kx - x) ** 2 + (ky - y) ** 2 <= r * r)) continue;
        if (onFilled || base[y][x] === '.') base[y][x] = 'B';
      }
    }
    return base;
  }

  // Light from the upper left: the right edge (2px on the jersey) and bottom
  // edge of each kit or skin area take its shade letter.
  const SHADE = { H: 'h', J: 'j', P: 'p', S: 's' };
  const FAMILY = { H: 'H', h: 'H', J: 'J', j: 'J', k: 'J', P: 'P', p: 'P', S: 'S', s: 'S' };
  function shade(g) {
    const src = g.map((r) => r.slice());
    const fam = (x, y) => FAMILY[(src[y] && src[y][x]) || '.'] || '.';
    for (let y = 0; y < g.length; y += 1) {
      for (let x = 0; x < g[0].length; x += 1) {
        const c = src[y][x];
        if (!SHADE[c]) continue;
        const f = FAMILY[c];
        const right = fam(x + 1, y) !== f || (c === 'J' && fam(x + 2, y) !== f);
        if (right || fam(x, y + 1) !== f) g[y][x] = SHADE[c];
      }
    }
    return g;
  }
  // shade() for the close-up: a 2px band on the right (3px on the jersey), the
  // bottom 2 rows, then a highlight on the left edge of each jersey run.
  function bustShade(g) {
    const src = g.map((r) => r.slice());
    const fam = (x, y) => FAMILY[(src[y] && src[y][x]) || '.'] || '.';
    for (let y = 0; y < g.length; y += 1) {
      for (let x = 0; x < g[0].length; x += 1) {
        const c = src[y][x];
        if (!SHADE[c]) continue;
        const f = FAMILY[c];
        const reach = c === 'J' ? 3 : 2;
        let right = false;
        for (let k = 1; k <= reach; k += 1) if (fam(x + k, y) !== f) right = true;
        if (right || fam(x, y + 1) !== f || fam(x, y + 2) !== f) g[y][x] = SHADE[c];
      }
    }
    for (let y = 0; y < g.length; y += 1) {
      for (let x = 0; x < g[0].length; x += 1) {
        if (g[y][x] === 'J' && fam(x - 1, y) !== 'J') g[y][x] = 'k';
      }
    }
    return g;
  }
  const rowsOf = (g) => g.map((r) => r.join(''));

  // ---------------------------------------------------------------- hero 48x80
  const HW = 48;
  const HH = 80;
  const SHELL = [6, 10, 14, 16, 16, 18, 18, 18, 18, 18, 18, 18, 16, 14];
  function helmet(view) {
    const g = grid(18, 16);
    const top = view === 'bowed' ? 1 : 0;
    const rows = view === 'bowed' ? SHELL.slice(0, 13) : SHELL;
    rows.forEach((w, i) => rect(g, (18 - w) / 2, top + i, (18 - w) / 2 + w - 1, top + i, 'H'));
    rect(g, 8, top, 9, top + (view === 'front' ? 6 : 11), 'A');
    [[4, 2], [5, 2], [3, 3], [3, 4]].forEach(([x, y]) => put(g, x, y + top, 'W'));
    if (view === 'front') {
      rect(g, 3, 7, 14, 13, 'S');
      [5, 6, 11, 12].forEach((x) => put(g, x, 9, 'B'));
      rect(g, 2, 10, 15, 10, 'F');
      rect(g, 3, 12, 14, 12, 'F');
      rect(g, 6, 10, 6, 13, 'F');
      rect(g, 11, 10, 11, 13, 'F');
      put(g, 1, 8, 'B');
      put(g, 16, 8, 'B');
      rect(g, 6, 14, 11, 15, 'S');
    } else if (view === 'back') {
      rect(g, 5, 14, 12, 15, 'S');
    } else {
      rect(g, 3, 13, 14, 13, 'F');
      rect(g, 4, 14, 13, 14, 'F');
      rect(g, 6, 15, 11, 15, 'S');
    }
    return rowsOf(g);
  }
  const HELMETS = { front: helmet('front'), back: helmet('back'), bowed: helmet('bowed') };

  function heroTorso(T, view) {
    const g = grid(HW, HH);
    rect(g, 15, T, 32, T, 'J');
    rect(g, 12, T + 1, 35, T + 1, 'J');
    rect(g, 10, T + 2, 37, T + 6, 'J');
    rect(g, 11, T + 7, 36, T + 7, 'J');
    rect(g, 13, T + 8, 34, T + 13, 'J');
    rect(g, 14, T + 14, 33, T + 23, 'J');
    rect(g, 17, T + 1, 17, T + 6, 'j'); // shoulder-pad seams
    rect(g, 30, T + 1, 30, T + 6, 'j');
    rect(g, 14, T + 24, 33, T + 24, 'B'); // belt
    rect(g, 20, T, 27, T, 'A'); // collar
    if (view !== 'back') {
      [[21, 1], [26, 1], [22, 2], [25, 2]].forEach(([x, d]) => put(g, x, T + d, 'A'));
      rect(g, 22, T + 24, 25, T + 24, 'F'); // buckle
    }
    return g;
  }

  // Each leg pose returns its pixels from the hip row down.
  function heroLegs(kind, hip, view) {
    const g = grid(HW, HH);
    if (kind === 'stand') {
      rect(g, 14, hip, 33, hip + 2, 'P');
      rect(g, 14, hip + 3, 22, hip + 11, 'P');
      rect(g, 25, hip + 3, 33, hip + 11, 'P');
      if (view !== 'back') {
        rect(g, 13, hip + 8, 23, hip + 10, 'P');
        rect(g, 24, hip + 8, 34, hip + 10, 'P');
        rect(g, 14, hip + 7, 22, hip + 7, 'p');
        rect(g, 25, hip + 7, 33, hip + 7, 'p');
      }
      rect(g, 14, hip, 14, hip + 11, 'A');
      rect(g, 33, hip, 33, hip + 11, 'A');
      rect(g, 15, hip + 12, 21, hip + 17, 'W');
      rect(g, 26, hip + 12, 32, hip + 17, 'W');
      [13, 15].forEach((d) => { rect(g, 15, hip + d, 21, hip + d, 'J'); rect(g, 26, hip + d, 32, hip + d, 'J'); });
      rect(g, 14, hip + 18, 22, hip + 20, 'B');
      rect(g, 25, hip + 18, 33, hip + 20, 'B');
      put(g, 15, hip + 18, 'W');
      put(g, 26, hip + 18, 'W');
    } else if (kind === 'crouch') {
      rect(g, 13, hip, 34, hip + 2, 'P');
      rect(g, 12, hip + 3, 20, hip + 8, 'P');
      rect(g, 27, hip + 3, 35, hip + 8, 'P');
      rect(g, 12, hip, 12, hip + 8, 'A');
      rect(g, 35, hip, 35, hip + 8, 'A');
      rect(g, 12, hip + 9, 18, hip + 11, 'W');
      rect(g, 29, hip + 9, 35, hip + 11, 'W');
      rect(g, 12, hip + 10, 18, hip + 10, 'J');
      rect(g, 29, hip + 10, 35, hip + 10, 'J');
      rect(g, 11, hip + 12, 19, hip + 14, 'B');
      rect(g, 28, hip + 12, 36, hip + 14, 'B');
    } else if (kind === 'tuck') {
      rect(g, 14, hip, 33, hip + 2, 'P');
      rect(g, 14, hip + 3, 22, hip + 8, 'P');
      rect(g, 25, hip + 3, 33, hip + 8, 'P');
      rect(g, 14, hip, 14, hip + 8, 'A');
      rect(g, 33, hip, 33, hip + 8, 'A');
      rect(g, 15, hip + 9, 21, hip + 11, 'B');
      rect(g, 26, hip + 9, 32, hip + 11, 'B');
      [16, 19, 27, 30].forEach((x) => put(g, x, hip + 11, 'F'));
    } else { // kneel: left knee on the turf, right knee up
      rect(g, 14, hip, 33, hip + 2, 'P');
      rect(g, 14, hip + 3, 22, hip + 8, 'P');
      rect(g, 15, hip + 9, 21, hip + 10, 'P');
      rect(g, 14, hip, 14, hip + 8, 'A');
      rect(g, 25, hip + 2, 35, hip + 4, 'P');
      rect(g, 35, hip + 2, 35, hip + 4, 'A');
      rect(g, 26, hip + 5, 32, hip + 7, 'W');
      rect(g, 26, hip + 6, 32, hip + 6, 'J');
      rect(g, 25, hip + 8, 33, hip + 10, 'B');
      put(g, 26, hip + 8, 'W');
    }
    return g;
  }

  // Sleeve with an accent band, forearm with a white wristband, a 5x5 hand.
  function heroArm([s, e, h]) {
    const g = grid(HW, HH);
    line(g, s, e, 6, 'J');
    line(g, along(s, e, 0.62), along(s, e, 0.78), 6, 'A');
    line(g, e, h, 5, 'S');
    line(g, along(e, h, 0.7), along(e, h, 0.86), 5, 'W');
    rect(g, h[0] - 2, h[1] - 2, h[0] + 2, h[1] + 2, 'S');
    return g;
  }

  const TROPHY = [
    '...YYYYYYYYYYYYYY...',
    'YYY.YWWYYYYYYYOO.YYY',
    'Y...YWYYYYYYYYOO...Y',
    'Y...YWYYYYYYYYOO...Y',
    'Y...YWYYYYYYYYOO...Y',
    '.Y..YWYYYYYYYYOO..Y.',
    '..YYYWYYYYYYYYOOYY..',
    '....YWYYYYYYYYOO....',
    '.....YWYYYYYYOO.....',
    '......YWYYYYOO......',
    '........YYOO........',
    '.........YO.........',
    '.........YO.........',
    '........YYOO........',
    '.......YYYYOO.......',
    '......YYYYYYOO......',
    '...BBBBBBBBBBBBBB...',
    '...BYYYYYYYYYYYYB...',
    '...BBBBBBBBBBBBBB...',
  ];

  function heroFrame({ view, T, legs = 'stand', arms = [], trophy = null, sparkle = false }) {
    const g = grid(HW, HH);
    const hip = T + 25;
    over(g, heroLegs(legs, hip, view));
    over(g, heroTorso(T, view), { onFilled: false });
    const head = grid(HW, HH);
    stamp(head, HELMETS[view], 15, T - 16 + (view === 'bowed' ? 3 : 0));
    over(g, head);
    if (trophy) {
      const t = grid(HW, HH);
      stamp(t, TROPHY, trophy[0], trophy[1]);
      over(g, t);
    }
    arms.forEach((a) => over(g, heroArm(a), { keep: [[a[0][0], a[0][1], 5]] }));
    shade(g);
    if (sparkle) [[10, 1], [9, 2], [10, 2], [11, 2], [10, 3], [38, 6], [37, 7], [38, 7], [39, 7], [38, 8]].forEach(([x, y]) => put(g, x, y, 'W'));
    const chestHidden = trophy && trophy[1] >= T;
    let number = null;
    if (view === 'back') number = { x: 24, y: T + 9, font: 'back' };
    else if (!chestHidden) number = { x: 24, y: T + 10, font: 'front' };
    return { rows: rowsOf(g), number };
  }

  const mirror = ([s, e, h]) => [[47 - s[0], s[1]], [47 - e[0], e[1]], [47 - h[0], h[1]]];
  const pair = (a) => [a, mirror(a)];
  const T = 34;
  const HERO = {
    backIdle: heroFrame({ view: 'back', T, arms: pair([[13, T + 3], [11, T + 11], [11, T + 19]]) }),
    backPost: heroFrame({ view: 'back', T, arms: pair([[12, T + 3], [4, T + 3], [4, T - 8]]) }),
    backUpA: heroFrame({ view: 'back', T, arms: pair([[13, T + 2], [8, T - 6], [4, T - 15]]) }),
    backUpB: heroFrame({ view: 'back', T: T - 1, arms: pair([[13, T + 1], [7, T - 8], [3, T - 17]]) }),
    backCrouch: heroFrame({ view: 'back', T: 40, legs: 'crouch', arms: pair([[13, 43], [7, 49], [10, 55]]) }),
    backAir: heroFrame({ view: 'back', T, legs: 'tuck', arms: pair([[13, T + 1], [7, T - 8], [3, T - 17]]) }),
    frontIdle: heroFrame({ view: 'front', T, arms: pair([[13, T + 3], [11, T + 11], [11, T + 19]]) }),
    frontUpA: heroFrame({ view: 'front', T, arms: pair([[13, T + 2], [8, T - 6], [4, T - 15]]) }),
    frontUpB: heroFrame({ view: 'front', T: T - 1, arms: pair([[13, T + 1], [7, T - 8], [3, T - 17]]) }),
    frontShock: heroFrame({ view: 'front', T, arms: pair([[12, T + 3], [5, T - 4], [12, T - 11]]) }),
    trophyChest: heroFrame({ view: 'front', T, trophy: [14, T + 4], arms: pair([[13, T + 3], [8, T + 13], [14, T + 21]]) }),
    trophyUpA: heroFrame({ view: 'front', T, trophy: [14, 1], arms: pair([[13, T + 2], [9, 28], [14, 18]]) }),
    trophyUpB: heroFrame({ view: 'front', T: T - 1, trophy: [14, 0], sparkle: true, arms: pair([[13, T + 1], [9, 27], [14, 17]]) }),
    bowedStand: heroFrame({ view: 'bowed', T: T + 1, arms: pair([[13, T + 4], [12, T + 12], [12, T + 20]]) }),
    bowedCrouch: heroFrame({ view: 'bowed', T: 40, legs: 'crouch', arms: pair([[13, 43], [11, 50], [12, 57]]) }),
    kneelA: heroFrame({ view: 'bowed', T: 44, legs: 'kneel', arms: [[[13, 47], [10, 56], [10, 64]], [[34, 47], [38, 56], [33, 66]]] }),
    kneelB: heroFrame({ view: 'bowed', T: 45, legs: 'kneel', arms: [[[13, 48], [10, 57], [10, 65]], [[34, 48], [38, 57], [33, 67]]] }),
    // Kneeling, looking up, the right hand reaching for the teammate's.
    reachUp: heroFrame({ view: 'front', T: 44, legs: 'kneel', arms: [[[13, 47], [10, 56], [10, 64]], [[34, 47], [39, 43], [44, 40]]] }),
  };

  // ------------------------------------------ close-up bust, 96x128 grid
  // Drawn large in the foreground and cut at the waist by the frame's bottom edge.
  // Shoulders sit at x 26 and 69; T is the top of the shoulder pads.
  const BUST_SHELL = [12, 16, 20, 24, 26, 28, 30, 32, 32, 34, 34, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 34, 34, 32, 30, 28, 26];
  function bustHelmet(view) {
    const g = grid(36, 32);
    const dy = view === 'bowed' ? 2 : 0;
    BUST_SHELL.forEach((w, i) => rect(g, (36 - w) / 2, i + dy, (36 - w) / 2 + w - 1, i + dy, 'H'));
    const stripe = view === 'front' ? 13 : 23;
    rect(g, 16, dy, 19, dy + stripe, 'A');
    rect(g, 15, dy, 15, dy + stripe, 'W');
    rect(g, 20, dy, 20, dy + stripe, 'W');
    [[8, 4], [9, 4], [10, 4], [7, 5], [8, 5], [6, 6], [6, 7], [6, 8]].forEach(([x, y]) => put(g, x, y, 'W'));
    [[4, 17], [31, 17]].forEach(([x, y]) => {
      put(g, x, y, 'B');
      [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([nx, ny]) => put(g, nx, ny, 'h'));
    });
    if (view === 'front') {
      rect(g, 6, 14, 29, 27, 'S');
      rect(g, 8, 15, 27, 15, 's');
      rect(g, 10, 18, 13, 18, 'B');
      rect(g, 22, 18, 25, 18, 'B');
      [[11, 17], [12, 17], [23, 17], [24, 17]].forEach(([x, y]) => put(g, x, y, 'W'));
      [[17, 20], [18, 20]].forEach(([x, y]) => put(g, x, y, 's'));
      // The cage goes down before the mouth, so the teeth show through its bar.
      [21, 24, 27].forEach((y) => rect(g, 4, y, 31, y, 'F'));
      [12, 23].forEach((x) => rect(g, x, 21, x, 29, 'F'));
      [[3, 21], [32, 21]].forEach(([x, y]) => put(g, x, y, 'F'));
      rect(g, 13, 28, 22, 29, 'W');
      rect(g, 15, 24, 20, 26, 'B');
      rect(g, 15, 24, 20, 24, 'W');
      for (let y = 28; y <= 31; y += 1) for (let x = 12; x <= 23; x += 1) if (g[y][x] === '.') g[y][x] = 'S';
    } else if (view === 'back') {
      rect(g, 10, 28, 25, 31, 'S');
      rect(g, 10, 31, 25, 31, 's');
    } else {
      rect(g, 6, 27, 29, 29, 'F');
    }
    return rowsOf(g);
  }

  function bustTorso(T, view) {
    const g = grid(96, 128);
    rect(g, 30, T, 65, T + 1, 'J');
    rect(g, 24, T + 2, 71, T + 3, 'J');
    rect(g, 20, T + 4, 75, T + 13, 'J');
    rect(g, 22, T + 14, 73, T + 15, 'J');
    rect(g, 26, T + 16, 69, T + 27, 'J');
    rect(g, 28, T + 28, 67, T + 47, 'J');
    rect(g, 34, T + 2, 34, T + 13, 'j'); // pad seams
    rect(g, 61, T + 2, 61, T + 13, 'j');
    rect(g, 20, T + 13, 75, T + 13, 'j'); // pad bottom edge
    for (let y = T + 16; y <= Math.min(T + 47, 127); y += 1) {
      if (y % 4 === 0) for (let x = 0; x < 96; x += 4) if (g[y][x] === 'J') g[y][x] = 'j';
    }
    rect(g, 28, T + 50, 67, 127, 'J'); // the bob lifts the belt: jersey still fills to the frame edge
    rect(g, 28, T + 48, 67, T + 49, 'B'); // belt
    if (view === 'front') rect(g, 44, T + 48, 51, T + 49, 'F');
    rect(g, 40, T, 55, T + 1, 'A'); // collar
    if (view === 'front') {
      [[42, 43, 2], [52, 53, 2], [44, 45, 3], [50, 51, 3]].forEach(([x0, x1, d]) => rect(g, x0, T + d, x1, T + d, 'A'));
      rect(g, 46, T + 4, 49, T + 4, 'A');
      for (let y = T + 2; y <= T + 3; y += 1) for (let x = 44; x <= 51; x += 1) if (g[y][x] !== 'A') g[y][x] = 'S';
    }
    return g;
  }

  // Sleeve with two accent bands, forearm with a wristband, a hand: open or fist.
  function bustArm([s, e, h], grip) {
    const g = grid(96, 128);
    line(g, s, e, 12, 'J');
    line(g, along(s, e, 0.55), along(s, e, 0.62), 12, 'A');
    line(g, along(s, e, 0.70), along(s, e, 0.77), 12, 'A');
    line(g, e, h, 10, 'S');
    line(g, along(e, h, 0.72), along(e, h, 0.88), 11, 'W');
    const [cx, cy] = h;
    if (grip === 'fist') {
      rect(g, cx - 5, cy - 5, cx + 4, cy + 4, 'S');
      rect(g, cx - 4, cy - 2, cx + 3, cy - 2, 's');
    } else {
      rect(g, cx - 5, cy - 3, cx + 4, cy + 4, 'S');
      for (let i = 0; i < 4; i += 1) rect(g, cx - 5 + 3 * i, cy - 8, cx - 4 + 3 * i, cy - 4, 'S');
      const tx = cx < 48 ? cx + 5 : cx - 7; // the thumb sits on the inside
      rect(g, tx, cy - 4, tx + 1, cy - 1, 'S');
    }
    return g;
  }

  // The trophy at 2x: a second highlight column, a gold lip, a football on the bowl, a nameplate.
  const TROPHY_BIG = (() => {
    const g = grid(40, 38);
    TROPHY.forEach((r, y) => [...r].forEach((c, x) => rect(g, 2 * x, 2 * y, 2 * x + 1, 2 * y + 1, c)));
    const src = g.map((r) => r.slice());
    for (let y = 2; y <= 19; y += 1) {
      for (let x = 0; x < 39; x += 1) {
        if (src[y][x] === 'W' && src[y][x + 1] !== 'W' && g[y][x + 1] === 'Y') g[y][x + 1] = 'W';
      }
    }
    g[2] = g[2].map((c) => (c === 'Y' ? 'O' : c));
    for (let y = 0; y < 38; y += 1) {
      for (let x = 0; x < 40; x += 1) {
        if (g[y][x] === 'Y' && ((x + 0.5 - 20) / 5) ** 2 + ((y + 0.5 - 11) / 3) ** 2 <= 1) g[y][x] = 'O';
      }
    }
    for (let x = 18; x <= 22; x += 1) g[11][x] = 'W';
    [18, 20, 22].forEach((x) => { g[10][x] = 'W'; });
    for (let x = 9; x <= 30; x += 3) { g[34][x] = 'B'; g[35][x] = 'B'; }
    return rowsOf(g);
  })();

  // Order: torso, head, trophy, arms, shade, sparkle. Arms are [shoulder, elbow, hand, grip].
  function bustFrame({ view, T, arms = [], trophy = null, sparkle = false }) {
    const g = grid(96, 128);
    over(g, bustTorso(T, view));
    const head = grid(96, 128);
    stamp(head, bustHelmet(view), 30, T - 32);
    over(g, head);
    if (trophy) {
      const t = grid(96, 128);
      stamp(t, TROPHY_BIG, trophy[0], trophy[1]);
      over(g, t);
    }
    arms.forEach(([s, e, h, grip]) => over(g, bustArm([s, e, h], grip), { keep: [[s[0], s[1], 10]] }));
    bustShade(g);
    if (sparkle) {
      [[20, 6], [76, 14]].forEach(([cx, cy]) => {
        for (let d = -3; d <= 3; d += 1) { put(g, cx + d, cy, 'W'); put(g, cx, cy + d, 'W'); }
      });
    }
    const chestHidden = trophy && trophy[1] >= T;
    let number = null;
    if (view === 'back') number = { x: 48, y: T + 14, font: 'bustBack' };
    else if (!chestHidden) number = { x: 48, y: T + 18, font: 'bustFront' };
    return { rows: rowsOf(g), number };
  }

  const bustMirror = ([x, y]) => [95 - x, y];
  const armPair = (s, e, h, grip) => [[s, e, h, grip], [bustMirror(s), bustMirror(e), bustMirror(h), grip]];
  const BUST = {
    backUpA: bustFrame({ view: 'back', T: 78, arms: armPair([26, 84], [16, 56], [10, 26], 'open') }),
    backUpB: bustFrame({ view: 'back', T: 76, arms: armPair([26, 82], [14, 52], [8, 20], 'open') }),
    frontUpA: bustFrame({ view: 'front', T: 78, arms: armPair([26, 84], [16, 56], [10, 26], 'open') }),
    frontUpB: bustFrame({ view: 'front', T: 76, arms: armPair([26, 82], [14, 52], [8, 20], 'open') }),
    trophyUpA: bustFrame({ view: 'front', T: 78, trophy: [28, 2], arms: armPair([26, 84], [18, 62], [27, 38], 'fist') }),
    trophyUpB: bustFrame({ view: 'front', T: 76, trophy: [28, 0], sparkle: true, arms: armPair([26, 82], [18, 60], [27, 36], 'fist') }),
    kneelA: bustFrame({ view: 'bowed', T: 86, arms: armPair([26, 92], [22, 112], [22, 132], 'fist') }),
    kneelB: bustFrame({ view: 'bowed', T: 87, arms: armPair([26, 93], [22, 113], [22, 133], 'fist') }),
  };

  // ---------------------------------------------------------- teammates 40x64
  function torsoSmall(t) {
    const g = grid(40, 64);
    rect(g, 12, t, 27, t, 'J');
    rect(g, 10, t + 1, 29, t + 1, 'J');
    rect(g, 9, t + 2, 30, t + 3, 'J');
    rect(g, 10, t + 4, 29, t + 4, 'J');
    rect(g, 11, t + 5, 28, t + 8, 'J');
    rect(g, 12, t + 9, 27, t + 15, 'J');
    rect(g, 12, t + 16, 27, t + 16, 'B');
    rect(g, 18, t, 21, t, 'A');
    return g;
  }
  // walk 'walkA' lifts the left leg and 'walkB' the right: pants, socks and boot 2 rows up.
  function legsSmall(t, walk = '') {
    const g = grid(40, 64);
    const dl = walk === 'walkA' ? -2 : 0;
    const dr = walk === 'walkB' ? -2 : 0;
    rect(g, 12, t + 17, 27, t + 18, 'P');
    rect(g, 12, t + 19, 18, t + 24 + dl, 'P');
    rect(g, 21, t + 19, 27, t + 24 + dr, 'P');
    rect(g, 12, t + 17, 12, t + 24 + dl, 'A');
    rect(g, 27, t + 17, 27, t + 24 + dr, 'A');
    rect(g, 13, t + 25 + dl, 17, t + 28 + dl, 'W');
    rect(g, 22, t + 25 + dr, 26, t + 28 + dr, 'W');
    rect(g, 13, t + 26 + dl, 17, t + 26 + dl, 'J');
    rect(g, 22, t + 26 + dr, 26, t + 26 + dr, 'J');
    rect(g, 12, t + 29 + dl, 18, t + 31 + dl, 'B');
    rect(g, 21, t + 29 + dr, 27, t + 31 + dr, 'B');
    return g;
  }
  const SMALL_HELMET = {
    front: ['....HHHHHH....', '..HWHHAAHHHH..', '.HWHHHAAHHHHH.', '.HHHHHAAHHHHH.', 'HHHHHHAAHHHHHH', 'HHSSSSSSSSSSHH',
      'HHSBSSSSSSBSHH', 'HFFFFFFFFFFFFH', 'HHSFSSSSSSFSHH', '.HFFFFFFFFFFH.', '..HSSSSSSSSH..', '...SSSSSSSS...'],
    back: ['....HHHHHH....', '..HWHHAAHHHH..', '.HWHHHAAHHHHH.', '.HHHHHAAHHHHH.', 'HHHHHHAAHHHHHH', 'HHHHHHAAHHHHHH',
      'HHHHHHAAHHHHHH', 'HHHHHHAAHHHHHH', '.HHHHHAAHHHHH.', '..HHHHHHHHHH..', '...SSSSSSSS...', '...SSSSSSSS...'],
  };
  function smallFrame({ view, t, arms, legs = '', num = false }) {
    const g = grid(40, 64);
    over(g, legsSmall(32, legs));
    over(g, torsoSmall(t), { onFilled: false });
    const head = grid(40, 64);
    stamp(head, SMALL_HELMET[view], 13, t - 12);
    over(g, head);
    arms.forEach(([s, e, h]) => {
      const a = grid(40, 64);
      line(a, s, e, 5, 'J');
      line(a, e, h, 4, 'S');
      rect(a, h[0] - 1, h[1] - 1, h[0] + 2, h[1] + 2, 'S');
      over(g, a, { keep: [[s[0], s[1], 4]] });
    });
    shade(g);
    return { rows: rowsOf(g), number: view === 'back' || num ? { x: 20, y: t + 5, font: 'small' } : null };
  }
  const smirror = ([s, e, h]) => [[39 - s[0], s[1]], [39 - e[0], e[1]], [39 - h[0], h[1]]];
  const MATE = {
    upA: smallFrame({ view: 'back', t: 32, arms: [[[11, 33], [7, 27], [4, 20]], smirror([[11, 33], [7, 27], [4, 20]])] }),
    upB: smallFrame({ view: 'back', t: 31, arms: [[[11, 32], [6, 25], [3, 18]], smirror([[11, 32], [6, 25], [3, 18]])] }),
    bucket: smallFrame({ view: 'front', t: 32, arms: [[[11, 34], [9, 26], [14, 20]], smirror([[11, 34], [9, 26], [14, 20]])] }),
    // The loss scene's teammate, number 27. Hand points are tuned so his hand meets the hero's and rests on his shoulder.
    walkA: smallFrame({ view: 'front', t: 32, legs: 'walkA', num: true, arms: [[[11, 34], [10, 42], [10, 48]], smirror([[11, 34], [10, 42], [10, 48]])] }),
    walkB: smallFrame({ view: 'front', t: 32, legs: 'walkB', num: true, arms: [[[11, 34], [10, 42], [10, 48]], smirror([[11, 34], [10, 42], [10, 48]])] }),
    reach: smallFrame({ view: 'front', t: 32, num: true, arms: [[[11, 34], [7, 35], [5, 35]], smirror([[11, 34], [10, 42], [10, 48]])] }),
    patA: smallFrame({ view: 'front', t: 32, num: true, arms: [[[11, 34], [6, 34], [1, 33]], smirror([[11, 34], [10, 42], [10, 48]])] }),
    patB: smallFrame({ view: 'front', t: 32, num: true, arms: [[[11, 34], [6, 34], [1, 31]], smirror([[11, 34], [10, 42], [10, 48]])] }),
    // The champion's mob and team: upA / upB with the same arm points, facing the crowd.
    frontUpA: smallFrame({ view: 'front', t: 32, num: true, arms: [[[11, 33], [7, 27], [4, 20]], smirror([[11, 33], [7, 27], [4, 20]])] }),
    frontUpB: smallFrame({ view: 'front', t: 31, num: true, arms: [[[11, 32], [6, 25], [3, 18]], smirror([[11, 32], [6, 25], [3, 18]])] }),
  };

  const BUCKET = [
    'WWWWWWWWWWWWWW',
    'WGGGGGGGGGGGGW',
    '.GGGGGGGGGGGg.',
    '.GGGGGGGGGGGg.',
    '.GWWWWWWWWWWg.',
    '.GGGGGGGGGGGg.',
    '..GGGGGGGGGg..',
    '..GGGGGGGGGg..',
    '..GGGGGGGGGg..',
    '..gggggggggg..',
  ];
  // Tipped toward the hero: the opening faces left.
  const BUCKET_TIPPED = BUCKET[0].split('').map((_, c) => BUCKET.map((row) => row[BUCKET[0].length - 1 - c]).join(''));

  // ---------------------------------------------------------------- colors
  const FIXED = {
    S: '#e8b58b', s: '#b8805c', F: '#c8ccd0', B: '#1b1d22', W: '#f2f4f8',
    Y: '#ffd23f', O: '#c88a00', G: '#f87800', g: '#b84c00',
  };
  const darken = (hex, k = 0.32) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - k)));
    return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };
  const lighten = (hex, k = 0.25) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
    return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };
  function colorOf(ch, kit) {
    switch (ch) {
      case 'H': return kit.helmet;
      case 'h': return darken(kit.helmet);
      case 'J': return kit.jersey;
      case 'j': return darken(kit.jersey);
      case 'P': return kit.pants;
      case 'p': return darken(kit.pants);
      case 'A': return kit.accent;
      case 'k': return lighten(kit.jersey);
      default: return FIXED[ch] || null;
    }
  }

  // Digits: 5x7 bold on the hero's chest (the back stretches it to 5x9), 3x5
  // for teammates and the scoreboard, which also needs a few letters.
  const D5 = {
    0: ['.AAA.', 'AA.AA', 'AA.AA', 'AA.AA', 'AA.AA', 'AA.AA', '.AAA.'],
    1: ['..AA.', '.AAA.', '..AA.', '..AA.', '..AA.', '..AA.', '.AAAA'],
    2: ['.AAA.', 'AA.AA', '...AA', '..AA.', '.AA..', 'AA...', 'AAAAA'],
    3: ['AAAA.', '...AA', '...AA', '.AAA.', '...AA', '...AA', 'AAAA.'],
    4: ['...AA', '..AAA', '.A.AA', 'AA.AA', 'AAAAA', '...AA', '...AA'],
    5: ['AAAAA', 'AA...', 'AAAA.', '...AA', '...AA', 'AA.AA', '.AAA.'],
    6: ['.AAA.', 'AA...', 'AAAA.', 'AA.AA', 'AA.AA', 'AA.AA', '.AAA.'],
    7: ['AAAAA', '...AA', '...AA', '..AA.', '..AA.', '.AA..', '.AA..'],
    8: ['.AAA.', 'AA.AA', 'AA.AA', '.AAA.', 'AA.AA', 'AA.AA', '.AAA.'],
    9: ['.AAA.', 'AA.AA', 'AA.AA', '.AAAA', '...AA', '...AA', '.AAA.'],
  };
  const tall = (g) => [g[0], g[1], g[2], g[2], g[3], g[4], g[4], g[5], g[6]];
  const T3 = {
    0: ['AAA', 'A.A', 'A.A', 'A.A', 'AAA'], 1: ['.A.', 'AA.', '.A.', '.A.', 'AAA'], 2: ['AAA', '..A', 'AAA', 'A..', 'AAA'],
    3: ['AAA', '..A', '.AA', '..A', 'AAA'], 4: ['A.A', 'A.A', 'AAA', '..A', '..A'], 5: ['AAA', 'A..', 'AAA', '..A', 'AAA'],
    6: ['AAA', 'A..', 'AAA', 'A.A', 'AAA'], 7: ['AAA', '..A', '..A', '.A.', '.A.'], 8: ['AAA', 'A.A', 'AAA', 'A.A', 'AAA'],
    9: ['AAA', 'A.A', 'AAA', '..A', 'AAA'], A: ['.A.', 'A.A', 'AAA', 'A.A', 'A.A'], C: ['AAA', 'A..', 'A..', 'A..', 'AAA'],
    E: ['AAA', 'A..', 'AA.', 'A..', 'AAA'], F: ['AAA', 'A..', 'AA.', 'A..', 'A..'], H: ['A.A', 'A.A', 'AAA', 'A.A', 'A.A'],
    I: ['AAA', '.A.', '.A.', '.A.', 'AAA'], L: ['A..', 'A..', 'A..', 'A..', 'AAA'], M: ['A.A', 'AAA', 'AAA', 'A.A', 'A.A'],
    N: ['AAA', 'A.A', 'A.A', 'A.A', 'A.A'], O: ['AAA', 'A.A', 'A.A', 'A.A', 'AAA'], P: ['AAA', 'A.A', 'AAA', 'A..', 'A..'],
    S: ['AAA', 'A..', 'AAA', '..A', 'AAA'], W: ['A.A', 'A.A', 'AAA', 'AAA', 'A.A'], '!': ['A', 'A', 'A', '.', 'A'],
    '.': ['.', '.', '.', '.', 'A'], ' ': ['..', '..', '..', '..', '..'],
  };

  function text3(ctx, str, cx, y, color) {
    const glyphs = [...str].map((c) => T3[c] || T3[' ']);
    const width = glyphs.reduce((w, g) => w + g[0].length + 1, -1);
    let x = Math.round(cx - width / 2);
    ctx.fillStyle = color;
    glyphs.forEach((g) => {
      g.forEach((r, yy) => [...r].forEach((c, xx) => { if (c === 'A') ctx.fillRect(x + xx, y + yy, 1, 1); }));
      x += g[0].length + 1;
    });
  }

  function drawSprite(ctx, fr, kit, ox, oy, number) {
    fr.rows.forEach((row, y) => [...row].forEach((ch, x) => {
      const c = colorOf(ch, kit);
      if (c) { ctx.fillStyle = c; ctx.fillRect(ox + x, oy + y, 1, 1); }
    }));
    if (!fr.number || number == null) return;
    const font = fr.number.font;
    const big = font.startsWith('bust'); // close-up digits: 2x2 per pixel
    const s = big ? 2 : 1;
    const glyphs = String(number).split('').map((d) => {
      if (font === 'back' || font === 'bustBack') return tall(D5[d]);
      if (font === 'front' || font === 'bustFront') return D5[d];
      return T3[d];
    });
    const gw = glyphs[0][0].length * s;
    const gap = big ? 2 : 1;
    const width = glyphs.length * gw + (glyphs.length - 1) * gap;
    let x = ox + fr.number.x - Math.floor(width / 2);
    const y0 = oy + fr.number.y;
    const sh = big ? 2 : 1;
    glyphs.forEach((g) => {
      // A drop shadow in the jersey's shade, then the accent digit.
      [[sh, sh, darken(kit.jersey, 0.45)], [0, 0, kit.accent]].forEach(([dx, dy, col]) => {
        ctx.fillStyle = col;
        g.forEach((r, yy) => [...r].forEach((c, xx) => { if (c === 'A') ctx.fillRect(x + xx * s + dx, y0 + yy * s + dy, s, s); }));
      });
      x += gw + gap;
    });
  }
  function drawRows(ctx, rows, kit, ox, oy) { drawSprite(ctx, { rows, number: null }, kit, ox, oy, null); }

  // ---------------------------------------------------------------- stadium
  // Two stage layouts share one set of drawing calls: wide 320x180 (desktop) and
  // portrait 180x320 (a phone held upright). Every stage coordinate comes from L.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const MOODS = {
    day: {
      sky: '#6888fc', cloud: '#fcfcfc', cloudShade: '#b8b8f8', far: '#bcbcbc', farDark: '#7c7c7c',
      rail: '#fcfcfc', railGap: '#7c7c7c', seat: '#3c2800', board: '#101010',
      crowd: ['#503000', '#503000', '#503000', '#ac7c00', '#ac7c00', '#7c7c7c', '#7c7c7c', '#fcfcfc', '#000000', '#000000', '#d82800', '#0058f8'],
      heads: ['#e8b58b', '#ac7c00', '#503000', '#503000'],
      wall: '#0058f8', wallTop: '#3cbcfc', field: '#1f7a3d', fieldDot: '#1a6a34', fieldLine: '#fcfcfc',
      post: '#f8b800', postHi: '#fce0a8', postLo: '#ac7c00',
    },
    night: {
      sky: '#000020', skyDither: '#00002c', star: '#fcfcfc', far: '#3c3c5c', farDark: '#1c1c2c',
      rail: '#bcbcbc', railGap: '#3c3c3c', seat: '#140c00', board: '#080808',
      crowd: ['#2c1c00', '#2c1c00', '#2c1c00', '#5c4400', '#5c4400', '#4c4c4c', '#4c4c4c', '#9c9c9c', '#000000', '#000000', '#801400', '#00308c'],
      heads: ['#8c6448', '#5c4400', '#2c1c00'],
      wall: '#003ca8', wallTop: '#0078f8', field: '#145428', fieldDot: '#0f4420', fieldLine: '#bcbcbc',
      post: '#f8b800', postHi: '#fce0a8', postLo: '#ac7c00', lamp: '#fcfcd8', beam: '#fcfcd8',
    },
    dim: {
      sky: '#5c6480', cloud: '#9ca0b0', cloudShade: '#7c8090', far: '#7c7c84', farDark: '#4c4c54',
      rail: '#a4a4a8', railGap: '#5c5c60', seat: '#241c10', board: '#101010',
      crowd: ['#3c2c14', '#3c2c14', '#6c5830', '#a4a4a8', '#5c5c60', '#000000', '#7c3020', '#2c4478'],
      heads: ['#a88468', '#6c5830', '#3c2c14'],
      wall: '#2c4478', wallTop: '#4c6c9c', field: '#1c4c2c', fieldDot: '#163e24', fieldLine: '#a4a4a8',
      post: '#ac8c38', postHi: '#c8b47c', postLo: '#6c5420', lamp: '#e8e8c8',
    },
  };

  const CLOUD = [
    '......XXXX..........',
    '...XXXXXXXXX..XXX...',
    '.XXXXXXXXXXXXXXXXXX.',
    'XXXXXXXXXXXXXXXXXXXX',
    '.XXXXXXXXXXXXXXXXX..',
    '...ssXsXsXsXsXss....',
  ];

  // Rows every layout derives from its wall: the grass, the sideline, the pennant row.
  const withRows = (L) => ({
    ...L,
    field: L.wall + 13,
    sideline: L.wall + 16,
    pennantY: L.wall + 19,
    heroY: L.heroFeet - 79,
    mateY: L.mateFeet - 63,
    bustY: L.sh - 128,
  });
  const LAYOUTS = {
    wide: withRows({
      name: 'wide', sw: 320, sh: 180, skyBottom: 71,
      board: { x0: 122, y0: 30, x1: 197, y1: 64 },
      towers: [[34, 20], [276, 20]],
      post: { x0: 236, x1: 240 },
      farStands: [[0, 40], [56, 52], [210, 20], [252, 68]],
      rails: [72, 115],
      tiers: [[75, 114], [118, 146]],
      tunnels: [70, 178, 272],
      wall: 147,
      heroFeet: 175,
      mateFeet: 166,
      mateFrom: [120, 330], // the second teammate runs in from the right edge
      clouds: [[20, 14], [100, 6], [176, 24], [256, 10], [62, 38]],
      fireworks: [[64, 24, '#fc7460'], [150, 14, '#f8b800'], [262, 30, '#00e8d8'], [110, 44, '#f878f8'], [214, 12, '#b8f818'], [24, 46, '#fcfcfc']],
      scenes: {
        advanced: { hero: 50, mates: [[170, 11], [244, 27]], bust: 40 },
        champion: { hero: 136, mate: 176, bust: 112, mob: { from: [-50, 330], to: [70, 200] }, team: [-48, 50, 94] },
        eliminated: { hero: 136, bust: 112, mate: 170 },
      },
    }),
    portrait: withRows({
      name: 'portrait', sw: 180, sh: 320, skyBottom: 119,
      board: { x0: 52, y0: 52, x1: 127, y1: 86 },
      towers: [[6, 44], [162, 44]],
      post: { x0: 146, x1: 150 },
      farStands: [[0, 40], [130, 16], [160, 20]],
      rails: [120, 187],
      tiers: [[123, 186], [190, 238]],
      tunnels: [24, 120],
      wall: 239,
      heroFeet: 310,
      mateFeet: 296,
      mateFrom: [-44, 190], // both teammates walk in from off the stage
      clouds: [[10, 12], [96, 6], [40, 40], [120, 64], [4, 88]],
      fireworks: [[40, 24, '#fc7460'], [120, 16, '#f8b800'], [150, 60, '#00e8d8'], [70, 72, '#f878f8'], [100, 40, '#b8f818'], [20, 96, '#fcfcfc']],
      scenes: {
        advanced: { hero: 20, mates: [[96, 11], [138, 27]], bust: 42 },
        champion: { hero: 66, mate: 112, bust: 42, mob: { from: [-50, 190], to: [0, 140] }, team: [-48, 50] },
        eliminated: { hero: 66, bust: 42, mate: 100 },
      },
    }),
  };

  /**
   * opts: kit, stand(x, rowIndex, r) -> bool, empty (0..1 seats left),
   * cloudShift, beams (step) | null, lamps [left, right], board { lines, chase, lit }, signs.
   * L: one of LAYOUTS.
   */
  function paintStadium(ctx, moodName, opts = {}, L = LAYOUTS.wide) {
    const m = MOODS[moodName];
    const {
      kit, stand = () => false, empty = 0, cloudShift = 0, beams = null,
      lamps = [true, true], board = { lines: ['FINAL'], chase: 0, lit: true }, signs = false,
    } = opts;
    const { sw, sh, skyBottom: sky } = L;
    const px = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); };
    const fill = (x0, y0, x1, y1, c) => { ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); };

    fill(0, 0, sw - 1, sky, m.sky);
    if (m.skyDither) for (let y = 36; y <= sky; y += 1) for (let x = y % 2; x < sw; x += 2) px(x, y, m.skyDither);
    if (m.star) {
      const r = rng(7);
      for (let i = 0; i < 90; i += 1) px(Math.floor(r() * sw), Math.floor(r() * (sky - 15)), m.star);
    }
    if (m.cloud) {
      L.clouds.forEach(([cx, cy]) => {
        const x0 = ((cx + cloudShift) % (sw + 30)) - 15;
        CLOUD.forEach((row, y) => [...row].forEach((c, x) => {
          if (c === 'X') px(x0 + x, cy + y, (y >= 3 && (x + y) % 2) ? m.cloudShade : m.cloud);
          if (c === 's') px(x0 + x, cy + y, m.cloudShade);
        }));
      });
    }

    // Searchlights: checker-dithered wedges from each tower, swept in steps.
    if (beams != null && m.beam) {
      L.towers.forEach(([tx, ty], i) => {
        const sweep = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.3, 0.1, -0.1, -0.3][(beams + i * 5) % 10];
        const ang = -Math.PI / 2 + sweep;
        for (let y = 0; y < ty; y += 1) {
          for (let x = 0; x < sw; x += 1) {
            if ((x + y) % 2) continue;
            const a = Math.atan2(y - ty, x - (tx + 5));
            if (Math.abs(a - ang) < 0.06) px(x, y, m.beam);
          }
        }
      });
    }

    // Far stands, light towers, the scoreboard.
    L.farStands.forEach(([x0, w]) => {
      fill(x0, sky - 10, x0 + w - 1, sky, m.farDark);
      for (let y = sky - 9; y < sky; y += 2) for (let x = x0; x < x0 + w; x += 2) px(x, y, m.far);
    });
    if (m.lamp) {
      L.towers.forEach(([lx, ly], i) => {
        fill(lx, ly, lx + 11, ly + 5, m.farDark);
        for (let x = lx + 1; x < lx + 11; x += 2) {
          px(x, ly + 1, lamps[i] ? m.lamp : m.far);
          px(x, ly + 3, lamps[i] ? m.lamp : m.far);
        }
        fill(lx + 5, ly + 6, lx + 6, sky - 11, m.farDark);
      });
    }
    const b = L.board;
    fill(b.x0 - 1, b.y0 - 1, b.x1 + 1, b.y1 + 1, '#000000');
    fill(b.x0, b.y0, b.x1, b.y1, m.board);
    let i = 0;
    for (let x = b.x0 + 1; x < b.x1; x += 3) { px(x, b.y0 + 1, bulb(i)); px(b.x1 - (x - b.x0), b.y1 - 1, bulb(i + 7)); i += 1; }
    function bulb(k) { return board.lit && (k + board.chase) % 3 === 0 ? '#ffd23f' : '#3c3000'; }
    fill(b.x0 + 10, b.y1 + 2, b.x0 + 12, sky, m.farDark);
    fill(b.x1 - 12, b.y1 + 2, b.x1 - 10, sky, m.farDark);
    const ink = board.lit ? ['#ffd23f', '#fcfcfc'] : ['#4c4020', '#4c4c4c'];
    (board.lines || []).forEach((l, k) => text3(ctx, l, (b.x0 + b.x1) / 2, b.y0 + 7 + k * 9, ink[Math.min(k, 1)]));

    // Goal post: the far upright and the crossbar running at the camera, down to the edge.
    const postX0 = L.post.x0;
    const postX1 = L.post.x1;
    fill(postX0, 0, postX1, sky, m.post);
    fill(postX0, 0, postX0, sky, m.postHi);
    fill(postX1, 0, postX1, sky, m.postLo);
    for (let x = postX1 + 1; x < sw; x += 1) {
      const y = Math.round(sky - (x - postX1 - 1) * 0.42);
      px(x, y - 4, m.postHi);
      fill(x, y - 3, x, y - 1, m.post);
      px(x, y, m.postLo);
    }

    const rail = (y) => {
      fill(0, y, sw - 1, y, '#000000');
      for (let x = 0; x < sw; x += 1) px(x, y + 1, x % 8 === 7 ? m.railGap : m.rail);
      fill(0, y + 2, sw - 1, y + 2, '#000000');
    };
    rail(L.rails[0]);

    // Crowd: 4px seat rows, one fan per 3px; a standing fan rises 1px with arms up.
    const crowd = (y0, y1, seed, tier) => {
      const r = rng(seed);
      fill(0, y0, sw - 1, y1, m.seat);
      for (let y = y0 + 1, row = 0; y + 3 <= y1; y += 4, row += 1) {
        for (let x = row % 2 ? 1 : 0; x < sw - 1; x += 3) {
          const shirt = m.crowd[Math.floor(r() * m.crowd.length)];
          const head = m.heads[Math.floor(r() * m.heads.length)];
          const roll = r();
          const sign = r();
          if (r() < empty) continue;
          const up = stand(x, tier * 20 + row, roll) ? 1 : 0;
          px(x, y - up, head);
          px(x + 1, y - up, head);
          fill(x, y + 1 - up, x + 1, y + 2 - up, shirt);
          if (!up) continue;
          if (signs && kit && sign < 0.05 && y > y0 + 6) {
            fill(x - 2, y - 8, x + 4, y - 4, '#fcfcfc');
            fill(x - 1, y - 7, x + 3, y - 7, kit.jersey);
            fill(x - 1, y - 5, x + 2, y - 5, kit.jersey);
            px(x + 1, y - 3, '#7c7c7c');
          } else if (signs && kit && sign < 0.09) {
            // A pennant on a stick, its tip flipping with the stand.
            fill(x + 2, y - 6, x + 2, y - 1, '#fcfcfc');
            fill(x + 3, y - 6, x + 6, y - 5, kit.jersey);
            px(x + 7, y - 5 + (roll < 0.5 ? 0 : -1), kit.accent);
          } else {
            px(x - 1, y - 2, head);
            px(x + 2, y - 2, head);
          }
        }
      }
    };
    crowd(L.tiers[0][0], L.tiers[0][1], 11, 0);
    rail(L.rails[1]);
    crowd(L.tiers[1][0], L.tiers[1][1], 23, 1);
    // Tunnels cut into the lower tier, from its top plus 4 down to its bottom.
    const tierTop = L.tiers[1][0] + 4;
    const tierBottom = L.tiers[1][1];
    L.tunnels.forEach((tx) => {
      fill(tx, tierTop, tx + 11, tierBottom, '#000000');
      for (let y = tierTop + 2; y <= tierBottom; y += 3) fill(tx + 2, y, tx + 9, y, m.farDark);
    });

    const W = L.wall;
    fill(0, W, sw - 1, W, '#000000');
    fill(0, W + 1, sw - 1, W + 1, m.wallTop);
    fill(0, W + 2, sw - 1, W + 11, m.wall);
    for (let x = 6; x < sw; x += 20) fill(x, W + 4, x + 9, W + 8, m.wallTop);
    fill(0, W + 12, sw - 1, W + 12, '#000000');
    fill(0, L.field, sw - 1, sh - 1, m.field);
    fill(0, L.sideline, sw - 1, L.sideline, m.fieldLine);
    for (let y = L.field + 5; y < sh; y += 2) for (let x = y % 4 === 1 ? 0 : 2; x < sw; x += 4) px(x, y, m.fieldDot);
  }

  // ---------------------------------------------------------------- effects
  function fireworks(ctx, step, count, L) {
    const base = L.skyBottom + 1; // the rockets launch from just below the sky
    L.fireworks.slice(0, count).forEach(([cx, cy, c], i) => {
      const s = (step + i * 3) % 9;
      ctx.fillStyle = c;
      if (s < 3) { // the rocket climbing, with a spark trail
        const y = base - (s + 1) * ((base - cy) / 3);
        ctx.fillRect(cx, Math.round(y), 1, 3);
        ctx.fillStyle = '#fcfcfc';
        ctx.fillRect(cx, Math.round(y), 1, 1);
        return;
      }
      const k = s - 3;
      if (k === 0) { ctx.fillRect(cx - 1, cy - 1, 3, 3); ctx.fillStyle = '#fcfcfc'; ctx.fillRect(cx, cy, 1, 1); return; }
      const r = [0, 8, 16, 21, 24, 25][k];
      const n = k < 3 ? 24 : 16;
      for (let a = 0; a < n; a += 1) {
        if (k >= 4 && a % 2) continue;
        const ang = (a / n) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(ang) * r);
        const y = Math.round(cy + Math.sin(ang) * r + (k >= 3 ? k - 2 : 0));
        ctx.fillRect(x, y, k < 3 ? 2 : 1, k < 3 ? 2 : 1);
        if (k === 2) ctx.fillRect(Math.round(cx + Math.cos(ang) * r * 0.5), Math.round(cy + Math.sin(ang) * r * 0.5), 1, 1);
      }
    });
  }

  function confetti(ctx, t, start, count, colors, seed, L) {
    if (t < start) return;
    const r = rng(seed);
    const step = Math.floor((t - start) / 80);
    for (let i = 0; i < count; i += 1) {
      const x0 = Math.floor(r() * L.sw);
      const born = Math.floor(r() * 40);
      const vy = 1 + Math.floor(r() * 3);
      const c = colors[Math.floor(r() * colors.length)];
      const age = step - born;
      if (age < 0) continue;
      const y = ((age * vy) % (L.sh + 10)) - 6;
      const sway = [0, 1, 1, 0, -1, -1][(age + i) % 6];
      ctx.fillStyle = c;
      if (i % 5 === 0) ctx.fillRect(x0 + sway, y, 2, 2);
      else if ((age + i) % 2) ctx.fillRect(x0 + sway, y, 2, 1);
      else ctx.fillRect(x0 + sway, y, 1, 2);
    }
  }

  function rain(ctx, t, start, seed, L, count) {
    if (t < start) return;
    const { sw, sh } = L;
    const r = rng(seed);
    const step = Math.floor((t - start) / 70);
    ctx.fillStyle = '#c4cee6';
    for (let i = 0; i < count; i += 1) {
      const x0 = Math.floor(r() * (sw + 60));
      const y0 = Math.floor(r() * sh);
      const y = (y0 + step * 7) % (sh + 8) - 4;
      const x = x0 - Math.floor((step * 7) / 3) % (sw + 60);
      const xx = ((x % (sw + 60)) + sw + 60) % (sw + 60) - 30;
      ctx.fillRect(xx, y, 1, 2);
      ctx.fillRect(xx - 1, y + 2, 1, 3);
    }
    const s = rng(seed + step);
    ctx.fillStyle = '#c8d0e8';
    for (let i = 0; i < 8; i += 1) {
      const x = Math.floor(s() * sw);
      const y = L.field + 4 + Math.floor(s() * 15); // splashes on the grass
      ctx.fillRect(x - 1, y - 1, 1, 1);
      ctx.fillRect(x + 1, y - 1, 1, 1);
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // A checker veil over the stadium; level 1 dims every fourth pixel, 2 every second.
  function veil(ctx, level, L, keep = () => false) {
    if (!level) return;
    ctx.fillStyle = '#000000';
    for (let y = 0; y < L.sh; y += 1) {
      for (let x = 0; x < L.sw; x += 1) {
        if ((level === 1 ? (x % 2 === 0 && y % 2 === 0) : (x + y) % 2 === 0) && !keep(x, y)) ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // ---------------------------------------------------------------- scenes
  const DONE_MS = 10000;
  const step = (t, ms) => Math.floor(t / ms);

  function advanced(ctx, t, { kit, seed, score, layout = LAYOUTS.wide }) {
    const L = layout;
    const S = L.scenes.advanced;
    const waveAt = t < 800 ? -999 : ((t - 800) % 2400) / 2400 * (L.sw + 60) - 30;
    paintStadium(ctx, 'day', {
      kit,
      signs: (t >= 800 && t < 3000) || t >= 6000, // pennants in the wave and at the caption peak only
      cloudShift: step(t, 440),
      stand: (x, row, roll) => Math.abs(x - waveAt - row * 0.6) < 12 || (t >= 800 && step(t, 220) % 2 === 0 && roll < 0.3) || (t >= 6000 && roll < 0.6),
      board: t < 6000 ? { lines: ['FINAL', score], chase: step(t, 120), lit: true } : { lines: [step(t, 250) % 2 ? 'WIN!' : '', score], chase: step(t, 90), lit: true },
    }, L);
    if (t >= 4600) {
      const enter = Math.min(4, step(t - 4600, 110));
      const bob = step(t, 110) % 2; // 110 ms at rest, 110 ms up
      S.mates.forEach(([x, n], k) => {
        const fr = (bob + k) % 2 ? MATE.upB : MATE.upA;
        const from = L.mateFrom[k];
        drawSprite(ctx, fr, kit, Math.round(from + (x - from) * (enter / 4)), L.mateY - 3 * ((bob + k) % 2), n);
      });
    }
    let fr = HERO.backIdle;
    let dy = 0;
    if (t >= 800 && t < 1020) fr = HERO.backPost;
    else if ((t >= 1020 && t < 3000) || t >= 4200) fr = step(t, 220) % 2 ? HERO.backUpB : HERO.backUpA;
    else if ((t >= 3000 && t < 3200) || (t >= 4000 && t < 4200)) fr = HERO.backCrouch;
    else if (t >= 3200 && t < 4000) {
      fr = HERO.backAir;
      dy = -[6, 12, 16, 18, 18, 16, 12, 6][Math.min(7, step(t - 3200, 100))];
    }
    // Close-up: the bust replaces the wide hero during its beats.
    if ((t >= 800 && t < 3000) || t >= 6000) drawSprite(ctx, step(t, 220) % 2 ? BUST.backUpB : BUST.backUpA, kit, S.bust, L.bustY, seed);
    else drawSprite(ctx, fr, kit, S.hero, L.heroY + dy, seed);
    confetti(ctx, t, 6000, 150, [kit.jersey, kit.accent, '#fcfcfc'], 5, L);
  }

  // Champions: the Gatorade bath, the Trophy lifted by 4.4 s, then the mob, the team and a final close-up.
  const MOB_NUMBERS = [4, 27];
  const TEAM_NUMBERS = [11, 27, 4];
  function champion(ctx, t, { kit, seed, score, layout = LAYOUTS.wide }) {
    const L = layout;
    const S = L.scenes.champion;
    const off = L.sw + 10; // off the right edge
    paintStadium(ctx, 'night', {
      kit,
      beams: step(t, 150),
      stand: (x, row, roll) => (step(t, 220) % 2 === 0 && roll < 0.35) || (t >= 4400 && roll < 0.7),
      board: t < 4400 ? { lines: ['FINAL', score], chase: step(t, 120), lit: true } : { lines: [step(t, 250) % 2 ? 'CHAMPS!' : '', score], chase: step(t, 80), lit: true },
    }, L);
    // Camera flashes in the stands.
    const f = rng(1000 + step(t, 160));
    const top = L.tiers[0][0] + 1;
    const span = L.tiers[1][1] - top;
    ctx.fillStyle = '#fcfcfc';
    for (let i = 0; i < (t >= 4400 ? 26 : 12); i += 1) ctx.fillRect(Math.floor(f() * L.sw), top + Math.floor(f() * span), 1, 1);
    if (t >= 800) fireworks(ctx, step(t, 140), 3, L);

    // The bath: the teammate steps in over 1.8-2.1 s, tips the cooler, and walks off over 3.5-3.9 s.
    if (t >= 1800 && t < 3900) {
      const rest = S.mate;
      let mx = rest;
      if (t < 2130) mx = off - Math.min(3, step(t - 1800, 110)) * ((off - rest) / 3);
      if (t >= 3500) mx = rest + Math.min(4, step(t - 3500, 100) + 1) * ((off - rest) / 4);
      mx = Math.round(mx);
      drawSprite(ctx, MATE.bucket, kit, mx, L.mateY, null);
      const tipped = t >= 2400 && t < 3500;
      drawRows(ctx, tipped ? BUCKET_TIPPED : BUCKET, kit, mx + (tipped ? 6 : 13), L.mateY + (tipped ? 4 : 8));
    }

    // Teammates in front of the crowd, behind the hero: the mob and the team.
    const bob = step(t, 110) % 2; // 110 ms at rest, 110 ms up
    if ((t >= 6000 && t < 7200) || t >= 8400) {
      // The mob: one from each side, entering in 3 steps over 330 ms, then bobbing.
      const enter = Math.min(3, step(t - 6000, 110));
      [0, 1].forEach((k) => {
        const x = Math.round(S.mob.from[k] + ((S.mob.to[k] - S.mob.from[k]) * enter) / 3);
        drawSprite(ctx, bob ? MATE.frontUpB : MATE.frontUpA, kit, x, L.mateY - 3 * bob, MOB_NUMBERS[k]);
      });
    }
    if (t >= 7200 && t < 8400) {
      // The team jumps around the hero, alternating phase.
      S.team.forEach((o, i) => {
        const phase = (bob + i) % 2;
        drawSprite(ctx, phase ? MATE.frontUpB : MATE.frontUpA, kit, S.hero + o, L.mateY - 3 * phase, TEAM_NUMBERS[i]);
      });
    }

    // The hero: pumps, the bath, the Trophy overhead; the bust for the close-ups.
    let fr = HERO.frontIdle;
    let dx = 0;
    let close = null;
    const trophyClose = step(t, 300) % 2 ? BUST.trophyUpB : BUST.trophyUpA;
    if (t >= 800 && t < 1800) {
      fr = step(t, 200) % 2 ? HERO.frontUpB : HERO.frontUpA;
      close = step(t, 200) % 2 ? BUST.frontUpB : BUST.frontUpA;
    } else if (t >= 1800 && t < 2400) fr = step(t, 200) % 2 ? HERO.frontUpB : HERO.frontUpA;
    else if (t >= 2400 && t < 3500) { fr = HERO.frontShock; dx = step(t, 80) % 2 ? 1 : -1; }
    else if (t >= 3500 && t < 3820) fr = HERO.frontUpA;
    else if (t >= 3820 && t < 4400) fr = HERO.trophyChest;
    else if (t >= 4400 && t < 6000) close = trophyClose;
    else if (t >= 6000 && t < 7200) close = trophyClose;
    else if (t >= 7200 && t < 8400) fr = step(t, 300) % 2 ? HERO.trophyUpB : HERO.trophyUpA;
    else if (t >= 8400) close = trophyClose;
    if (close) drawSprite(ctx, close, kit, S.bust, L.bustY, seed);
    else drawSprite(ctx, fr, kit, S.hero + dx, L.heroY, seed);

    if (t >= 2400 && t < 3500) {
      // The pour: drops leave the cooler's mouth and fall on 60 ms steps.
      const mouth = [S.mate + 6, L.mateY + 9];
      for (let i = 0; i < 160; i += 1) {
        const born = 2400 + i * 6;
        if (t < born) continue;
        const a = step(t - born, 60) * 0.06;
        const x = Math.round(mouth[0] - 2 - (i % 11) - a * 16 * (1 + (i % 3)));
        const y = Math.round(mouth[1] + (i % 5) + 200 * a * a);
        if (y > L.sh - 2) continue;
        ctx.fillStyle = i % 6 === 0 ? '#fcfcfc' : i % 2 ? '#f87800' : '#fcb040';
        ctx.fillRect(x, y, 2, i % 3 ? 2 : 3);
      }
    }
    if (t >= 2700 && t < 4400) {
      // The puddle spreading at his feet, centred on the hero.
      const spread = Math.min(30, step(t - 2700, 100) * 4);
      const cx = S.hero + 24;
      if (spread > 0) {
        ctx.fillStyle = '#f87800';
        ctx.fillRect(cx - spread, L.heroFeet + 1, spread * 2, 1);
        ctx.fillStyle = '#fcb040';
        ctx.fillRect(cx + 2 - spread, L.heroFeet + 2, spread * 2 - 4, 1);
      }
    }
    if (t >= 3600 && t < 3820) {
      // One white flash as the Trophy arrives.
      ctx.fillStyle = '#fcfcfc';
      ctx.fillRect(0, 0, L.sw, L.sh);
    }
    confetti(ctx, t, 4400, 200, [kit.jersey, kit.accent, '#fcfcfc'], 9, L);
  }

  // Rain ramps to 260 drops by 3.6 s, thins linearly to 60 by 9 s, then stays.
  function rainCount(t) {
    if (t < 1800) return 0;
    if (t < 3600) return Math.floor(((t - 1800) / 1800) * 260);
    if (t < 9000) return Math.round(260 - (200 * (t - 3600)) / 5400);
    return 60;
  }

  // Sad but warm: kneel in the rain, a teammate walks over, a hand up, a pat on the shoulder.
  function eliminated(ctx, t, { kit, seed, score, layout = LAYOUTS.wide }) {
    const L = layout;
    const S = L.scenes.eliminated;
    // The teammate walks in from off the right edge: 8 equal steps, 4.0 s to 5.2 s.
    const from = L.sw + 10;
    let mateX = S.mate;
    if (t >= 4000 && t < 5200) mateX = Math.round(from + ((S.mate - from) * Math.min(8, Math.floor((t - 4000) / 150))) / 8);
    // The light pool: centred between the two at waist height.
    const poolX = (S.hero + 24 + mateX + 20) / 2;
    const poolY = (L.heroY + 58 + L.mateY + 48) / 2;
    const inPool = (x, y) => ((x + 0.5 - poolX) / 46) ** 2 + ((y + 0.5 - poolY) / 60) ** 2 <= 1;
    const b = L.board;
    const onBoard = (x, y) => x >= b.x0 - 1 && x <= b.x1 + 1 && y >= b.y0 - 1 && y <= b.y1 + 1;

    paintStadium(ctx, 'dim', {
      kit,
      cloudShift: step(t, 900),
      empty: Math.min(0.6, Math.max(0, step(t - 1000, 1000) + 1) * 0.15),
      stand: (x, row, roll) => t >= 7000 && step(t, 300) % 2 === 0 && roll < 0.3,
      lamps: [t < 5000, true],
      board: { lines: ['FINAL', score], chase: 0, lit: true },
    }, L);
    // A lost pennant blows across the field.
    if (t >= 2500) {
      const s = step(t - 2500, 140);
      const x = L.sw + 10 - s * 6;
      const y = L.pennantY + (s % 4 < 2 ? 0 : -1);
      if (x > -20) {
        ctx.fillStyle = '#fcfcfc';
        ctx.fillRect(x, y - 2, 1, 7);
        ctx.fillStyle = kit.jersey;
        [[1, 0, 6], [1, 1, 4], [1, 2, 2]].forEach(([dx, dy, w]) => ctx.fillRect(x + dx, y + dy, w, 1));
      }
    }
    // The one dim step, at 6 s: everything but the light pool and the scoreboard.
    if (t >= 6000) veil(ctx, 1, L, (x, y) => inPool(x, y) || onBoard(x, y));

    // The hero: a close-up on his knee, then wide.
    if (t >= 1300 && t < 3500) {
      drawSprite(ctx, step(t - 1300, 700) % 2 ? BUST.kneelB : BUST.kneelA, kit, S.bust, L.bustY, seed);
    } else {
      let fr = HERO.frontIdle;
      if (t < 1000) fr = HERO.bowedStand;
      else if (t < 1300) fr = HERO.bowedCrouch;
      else if (t < 5200) fr = step(t - 1300, 700) % 2 ? HERO.kneelB : HERO.kneelA;
      else if (t < 5800) fr = HERO.reachUp;
      else if (t < 6200) fr = HERO.bowedCrouch;
      drawSprite(ctx, fr, kit, S.hero, L.heroY, seed);
    }
    // The teammate stands in front of the hero, so his hand lands on the shoulder.
    if (t >= 4000) {
      let fr = MATE.patA;
      if (t < 5200) fr = step(t - 4000, 160) % 2 ? MATE.walkB : MATE.walkA;
      else if (t < 6200) fr = MATE.reach;
      else fr = step(t - 6200, 400) % 2 ? MATE.patB : MATE.patA;
      drawSprite(ctx, fr, kit, mateX, L.mateY, 27);
    }
    rain(ctx, t, 1800, 31, L, rainCount(t));
  }

  const SCENES = {
    advanced: {
      render: advanced,
      captionAt: 6000,
      beats: [
        [0, 'The scoreboard reads FINAL; the player faces the crowd'],
        [800, 'Close-up: arms up to the crowd; the wave rolls through both tiers; signs and pennants rise'],
        [3000, 'Crouch and leap, 18px at the peak, land'],
        [4600, 'Two teammates run in and jump'],
        [6000, 'Close-up: caption slams; WIN! flashes on the board; streamers fall'],
      ],
    },
    champion: {
      render: champion,
      captionAt: 4600,
      beats: [
        [0, 'Night: searchlights sweep, camera flashes, FINAL on the board'],
        [1200, 'Close-up: fist pumps; the first fireworks go up'],
        [2900, 'The bath: a teammate brings the cooler; it tips at 2.4 s, the pour ends at 3.5 s, one white flash at 3.6 s'],
        [4400, 'Close-up: the Trophy overhead; CHAMPS! blinks on the board; confetti and fireworks'],
        [6500, 'Close-up: teammates mob the champion; at 7.2 s the team jumps around him, wide'],
      ],
    },
    eliminated: {
      render: eliminated,
      captionAt: 2000,
      beats: [
        [0, 'Grey sky; head down, then down on one knee'],
        [1300, 'Close-up: kneeling in the rain; the rain starts at 1.8 s and builds'],
        [3500, 'Wide: still kneeling; a teammate walks in from the right, 4.0 to 5.2 s'],
        [5200, 'Hands meet: he reaches down, you reach up; you rise'],
        [6200, 'He pats your shoulder; the fans who stayed stand and applaud from 7.0 s'],
      ],
    },
  };

  const api = { HERO, MATE, BUCKET, BUCKET_TIPPED, TROPHY, TROPHY_BIG, BUST, LAYOUTS, FIXED, MOODS, SCENES, DONE_MS, drawSprite, paintStadium, colorOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.PlayoffArt = api;
}(typeof window !== 'undefined' ? window : globalThis));
