import React from 'react';
import { render, screen, act } from '@testing-library/react';
import PlayoffScene from './PlayoffScene';
import { SCENES } from '../playoff/art';

const playoffItem = (over = {}) => ({
  matchupId: 7,
  leagueId: 10,
  leagueName: 'Sunday League',
  season: 2026,
  week: 17,
  playoff: true,
  outcome: 'win',
  playoffScene: 'champion',
  consolation: false,
  round: { name: 'Final', next: null },
  seed: 2,
  me: { teamId: 101, name: 'Mine 1', avatarStaticUrl: null, score: 120 },
  opponent: { teamId: 201, name: 'Theirs 1', avatarStaticUrl: null, score: 100 },
  record: null,
  standing: null,
  awards: [],
  narrative: null,
  ...over,
});

const LOSS = {
  outcome: 'loss',
  playoffScene: 'runnerUp',
  me: { teamId: 101, name: 'Mine 1', avatarStaticUrl: null, score: 98.6 },
  opponent: { teamId: 201, name: 'Theirs 1', avatarStaticUrl: null, score: 112.4 },
};

function mount(over = {}) {
  const sfx = { play: jest.fn(), startLoop: jest.fn() };
  const onDone = jest.fn();
  render(<PlayoffScene cutscene={playoffItem(over)} sfx={sfx} onDone={onDone} />);
  return { sfx, onDone };
}

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const caption = () => screen.queryByTestId('playoff-caption');
const statusText = () => screen.getByRole('status').textContent;

// The clock steps every 10 ms and draws on animation frames (16 ms apart), so a
// check just before a beat and one frame after it holds whatever the frame grid.
describe('PlayoffScene', () => {
  let ctx;
  let getContext;

  beforeEach(() => {
    jest.useFakeTimers();
    window.innerWidth = 1280;
    window.innerHeight = 800;
    ctx = { fillStyle: '#000000', fillRect: jest.fn() };
    getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
  });

  afterEach(() => {
    jest.restoreAllMocks(); // the canvas stub and any render spy, even when an assertion failed
    jest.useRealTimers();
  });

  test('the champion scene draws one canvas named by the result sentence, wide on a desktop', () => {
    mount();
    const canvas = screen.getByRole('img', {
      name: 'Mine 1 beat Theirs 1 120 to 100 and are the Sunday League champions.',
    });
    expect(canvas.tagName).toBe('CANVAS');
    expect([canvas.width, canvas.height]).toEqual([320, 180]);
    expect(ctx.fillRect).toHaveBeenCalled();
  });

  test('a phone held upright gets the portrait stage', () => {
    window.innerWidth = 390;
    window.innerHeight = 844;
    mount();
    const canvas = screen.getByRole('img');
    expect([canvas.width, canvas.height]).toEqual([180, 320]);
  });

  test('the status line names the winner first from the first frame', () => {
    mount();
    expect(statusText()).toBe('FINAL · MINE 1 120 · THEIRS 1 100');
  });

  test('a loss names the winner first and reads the runner-up sentence', () => {
    mount(LOSS);
    expect(statusText()).toBe('FINAL · THEIRS 1 112.4 · MINE 1 98.6');
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Mine 1 lost to Theirs 1 98.6 to 112.4. Runner-up.',
    );
  });

  test('the runner-up caption waits for captionAt, then reads RUNNER-UP and LOST THE FINAL TO the opponent', () => {
    mount(LOSS);
    advance(1999);
    expect(caption()).toBeNull();
    advance(16);
    expect(caption()).toHaveTextContent('RUNNER-UP');
    expect(caption()).toHaveTextContent('LOST THE FINAL TO THEIRS 1 112.4 TO 98.6');
  });

  test('the advanced scene names the next round in its sentence and caption at 6000 ms', () => {
    mount({ outcome: 'win', playoffScene: 'advanced', round: { name: 'Quarterfinals', next: 'Semifinals' } });
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Mine 1 beat Theirs 1 120 to 100 and move on to the Semifinals.',
    );
    advance(5999);
    expect(caption()).toBeNull();
    advance(16);
    expect(caption()).toHaveTextContent('ON TO THE SEMIFINALS');
    expect(caption()).toHaveTextContent('MINE 1 BEAT THEIRS 1 120 TO 100');
  });

  test('onDone is called once, at 10000 ms', () => {
    const { onDone } = mount();
    advance(9999);
    expect(onDone).not.toHaveBeenCalled();
    advance(16);
    expect(onDone).toHaveBeenCalledTimes(1);
    advance(20000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('the champion crowd loops from the start; the whistle lands at the white flash, the fanfare at its caption', () => {
    const { sfx } = mount();
    expect(sfx.startLoop).toHaveBeenCalledWith('crowd');
    advance(3599);
    expect(sfx.play).not.toHaveBeenCalledWith('whistle');
    advance(16);
    expect(sfx.play).toHaveBeenCalledWith('whistle');
    advance(984);
    expect(sfx.play).not.toHaveBeenCalledWith('fanfare');
    advance(16);
    expect(sfx.play).toHaveBeenCalledWith('fanfare');
  });

  test('the eliminated rain loops from the start; the dirge loop lands at the caption', () => {
    const { sfx } = mount({ ...LOSS, playoffScene: 'eliminated' });
    expect(sfx.startLoop).toHaveBeenCalledWith('rain');
    advance(1999);
    expect(sfx.startLoop).not.toHaveBeenCalledWith('dirge');
    advance(16);
    expect(sfx.startLoop).toHaveBeenCalledWith('dirge');
  });

  test('the champion caption reads the league and season over the winner score', () => {
    mount();
    advance(4599);
    expect(caption()).toBeNull();
    advance(16);
    expect(caption()).toHaveTextContent('SUNDAY LEAGUE CHAMPIONS');
    expect(caption()).toHaveTextContent('2026 · 120 TO 100');
  });

  test('the eliminated caption reads SEASON OVER over the winner score, and the board carries it first', () => {
    const renderSpy = jest.spyOn(SCENES.eliminated, 'render');
    mount({ ...LOSS, playoffScene: 'eliminated' });
    expect(renderSpy.mock.calls[0][2].score).toBe('112.4 98.6');
    advance(1999);
    expect(caption()).toBeNull();
    advance(16);
    expect(caption()).toHaveTextContent('SEASON OVER');
    expect(caption()).toHaveTextContent('LOST TO THEIRS 1 112.4 TO 98.6');
  });

  test.each(['advanced', 'champion', 'eliminated', 'runnerUp'])(
    'no status or caption string has an en or em dash (%s)',
    (playoffScene) => {
      const over = {
        advanced: { playoffScene, round: { name: 'Quarterfinals', next: 'Semifinals' } },
        champion: { playoffScene },
        eliminated: { ...LOSS, playoffScene },
        runnerUp: LOSS,
      }[playoffScene];
      mount(over);
      advance(6016);
      expect(statusText()).not.toMatch(/[–—]/);
      expect(caption().textContent).not.toMatch(/[–—]/);
    },
  );
});
