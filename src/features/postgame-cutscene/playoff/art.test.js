import { LAYOUTS, SCENES, DONE_MS, HERO, BUST, MATE } from './art';

// The sprite role letters: a frame row may use nothing else.
const SPRITE_ROW = /^[.HhJjkPpASsFBWYOGg]*$/;
const KIT = { helmet: '#1e3a8a', jersey: '#1e3a8a', pants: '#ffffff', accent: '#f59e0b' };
const SCORE = '112.4 98.6';

// jsdom has no 2D canvas: a ctx that records each fillRect with the fillStyle in force.
function recorder() {
  const calls = [];
  return {
    calls,
    fillStyle: '#000000',
    fillRect(x, y, w, h) { calls.push({ x, y, w, h, style: this.fillStyle }); },
  };
}

function expectFrames(frames, w, h) {
  Object.values(frames).forEach((fr) => {
    expect(fr.rows).toHaveLength(h);
    fr.rows.forEach((row) => {
      expect(row).toHaveLength(w);
      expect(row).toMatch(SPRITE_ROW);
    });
  });
}

test('every BUST, HERO and MATE frame has its size and only sprite letters', () => {
  expectFrames(BUST, 96, 128);
  expectFrames(HERO, 48, 80);
  expectFrames(MATE, 40, 64);
});

test('the wide stage is 320 by 180 and the portrait stage 180 by 320', () => {
  expect([LAYOUTS.wide.sw, LAYOUTS.wide.sh]).toEqual([320, 180]);
  expect([LAYOUTS.portrait.sw, LAYOUTS.portrait.sh]).toEqual([180, 320]);
});

describe.each(['advanced', 'champion', 'eliminated'])('SCENES.%s', (name) => {
  test('renders every 100 ms in both layouts, recording fills', () => {
    Object.values(LAYOUTS).forEach((layout) => {
      for (let t = 0; t <= DONE_MS; t += 100) {
        const ctx = recorder();
        SCENES[name].render(ctx, t, { kit: KIT, seed: 12, score: SCORE, layout });
        expect(ctx.calls.length).toBeGreaterThan(0);
      }
    });
  }, 60000);
});

test('the champion white flash fills the wide stage at 3700 ms and not at 3000 ms', () => {
  const flashAt = (t) => {
    const ctx = recorder();
    SCENES.champion.render(ctx, t, { kit: KIT, seed: 12, score: SCORE, layout: LAYOUTS.wide });
    return ctx.calls.filter((c) => c.x === 0 && c.y === 0 && c.w === 320 && c.h === 180 && c.style === '#fcfcfc');
  };
  expect(flashAt(3700)).toHaveLength(1);
  expect(flashAt(3000)).toHaveLength(0);
});
