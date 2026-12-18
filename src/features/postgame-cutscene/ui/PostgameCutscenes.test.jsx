import fs from 'fs';
import path from 'path';
import React from 'react';
import {
  render, screen, fireEvent, act, within,
} from '@testing-library/react';
import apiClient from '../../../api/apiClient';
import PostgameCutscenes from './PostgameCutscenes';
import { planQueue, recordLine } from '../model/plan';
import { POSTGAME_STARTED_KEY } from '../model/sessionGuard';
import { setSfx } from '../model/sfx';

jest.mock('../../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

function setReducedMotion(reduced) {
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: reduced && query.includes('reduce'),
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
  }));
}

const item = (id, over = {}) => ({
  matchupId: id,
  leagueId: 10,
  leagueName: 'Sunday League',
  week: 5,
  playoff: false,
  outcome: 'tie',
  me: { teamId: 100 + id, name: `Mine ${id}`, avatarStaticUrl: null, score: 120 },
  opponent: { teamId: 200 + id, name: `Theirs ${id}`, avatarStaticUrl: null, score: 100 },
  record: { wins: 3, losses: 1, ties: 0 },
  standing: { rank: 4, of: 12 },
  ...over,
});

// Renders and waits for the lazy chunk.
async function show(cutscenes) {
  const utils = render(<PostgameCutscenes cutscenes={cutscenes} />);
  await screen.findByRole('alertdialog');
  return utils;
}

const dialog = () => screen.getByRole('alertdialog');
const press = (key) => fireEvent.keyDown(dialog(), { key });
const startFromTitle = () => fireEvent.click(dialog());
// Every outcome now plays a scene, so which Matchup is on screen is read from the
// live region, whose text is the result sentence.
const onScreen = (id) => expect(screen.getByTestId('postgame-live')).toHaveTextContent(`Mine ${id} tied Theirs ${id}`);

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  setReducedMotion(false);
  apiClient.post.mockResolvedValue({ status: 204 });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('an empty list renders nothing and loads nothing', () => {
  const { container } = render(<PostgameCutscenes cutscenes={[]} />);
  expect(container).toBeEmptyDOMElement();
});

describe('title card', () => {
  test('one league reads WEEK n IS FINAL', async () => {
    await show([item(1), item(2)]);
    expect(screen.getByText('WEEK 5 IS FINAL')).toBeInTheDocument();
    expect(screen.getByText('PRESS START')).toBeInTheDocument();
    expect(dialog()).toHaveAccessibleName('WEEK 5 IS FINAL');
  });

  test('several leagues read RESULTS ARE IN with the league count', async () => {
    await show([item(1), item(2, { leagueId: 11 })]);
    expect(screen.getByText('RESULTS ARE IN · 2 LEAGUES')).toBeInTheDocument();
  });

  test('SKIP and the speaker toggle are at least 44x44', async () => {
    await show([item(1)]);
    // jest stubs stylesheets, so the size is read from the rule both buttons share.
    const css = fs.readFileSync(path.join(__dirname, 'PostgameCutscenes.css'), 'utf8');
    const rule = css.match(/\.postgame-chrome \{([^}]*)\}/)[1];
    expect(rule).toMatch(/min-width:\s*44px/);
    expect(rule).toMatch(/min-height:\s*44px/);
    ['Skip', 'Sound'].forEach((name) => {
      expect(screen.getByRole('button', { name }).className).toContain('postgame-chrome');
    });
  });

  test('the intro footer sits above the bottom-right SKIP so they never overlap at 360px', () => {
    const css = fs.readFileSync(path.join(__dirname, 'PostgameCutscenes.css'), 'utf8');
    const skip = css.match(/\.postgame-chrome--skip \{([^}]*)\}/)[1];
    const footer = css.match(/\.postgame-intro \{([^}]*)\}/)[1];
    const skipTop = Number(skip.match(/bottom:\s*(\d+)px/)[1]) + 44; // its edge offset plus its 44px height
    expect(Number(footer.match(/bottom:\s*(\d+)px/)[1])).toBeGreaterThanOrEqual(skipTop);
  });

  test('the footer shows only while the intro key is unset, then sets it', async () => {
    const first = await show([item(1)]);
    expect(screen.getByText('NEW · TURN OFF IN SETTINGS')).toBeInTheDocument();
    expect(window.localStorage.getItem('endzone_postgame_intro')).not.toBeNull();
    first.unmount();
    await show([item(1)]);
    expect(screen.queryByText('NEW · TURN OFF IN SETTINGS')).not.toBeInTheDocument();
  });

  test('the speaker toggle writes the per-device sound key', async () => {
    await show([item(1)]);
    const toggle = screen.getByRole('button', { name: 'Sound' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(window.localStorage.getItem('endzone_postgame_sound')).toBe('0');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(window.localStorage.getItem('endzone_postgame_sound')).toBe('1');
    // Clicking the toggle is not a tap on the card: still on the title card.
    expect(screen.getByText('PRESS START')).toBeInTheDocument();
  });

  test('starts muted when the stored preference is "0"', async () => {
    window.localStorage.setItem('endzone_postgame_sound', '0');
    await show([item(1)]);
    expect(screen.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('seen POSTs and the session guard', () => {
  const all = [item(1), item(2), item(3), item(4), item(5)];

  test('leaving the title card to the scenes POSTs seen for every due Matchup, beyond the cap too', async () => {
    await show(all);
    expect(apiClient.post).not.toHaveBeenCalled();
    startFromTitle();
    expect(apiClient.post.mock.calls.map((c) => c[0]).sort()).toEqual(
      [1, 2, 3, 4, 5].map((id) => `/api/user/postgame-cutscenes/${id}/seen`)
    );
    expect(JSON.parse(window.sessionStorage.getItem(POSTGAME_STARTED_KEY))).toEqual([1, 2, 3, 4, 5]);
  });

  test('SKIP does the same and ends the queue', async () => {
    await show(all);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(apiClient.post).toHaveBeenCalledTimes(5);
    expect(JSON.parse(window.sessionStorage.getItem(POSTGAME_STARTED_KEY))).toEqual([1, 2, 3, 4, 5]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('Escape on the title card does the same', async () => {
    await show(all);
    press('Escape');
    expect(apiClient.post).toHaveBeenCalledTimes(5);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('a rejected seen POST is swallowed', async () => {
    apiClient.post.mockRejectedValue(new Error('offline'));
    await show([item(1)]);
    startFromTitle();
    await act(async () => { await Promise.resolve(); });
    expect(dialog()).toBeInTheDocument();
  });

  test('POSTs once even if the sequence is left twice', async () => {
    await show([item(1)]);
    startFromTitle();
    press('Escape');
    expect(apiClient.post).toHaveBeenCalledTimes(1);
  });
});

describe('queue', () => {
  test('planQueue keeps the first three in order and tallies the rest, ties only when present', () => {
    const list = [item(1), item(2), item(3),
      item(4, { outcome: 'win' }), item(5, { outcome: 'loss' }), item(6, { outcome: 'loss' })];
    expect(planQueue(list).scenes.map((s) => s.matchupId)).toEqual([1, 2, 3]);
    expect(planQueue(list).overflowText).toBe('3 MORE RESULTS: 1-2');
    expect(planQueue([...list, item(7, { outcome: 'tie' })]).overflowText).toBe('4 MORE RESULTS: 1-2-1');
    expect(planQueue(list.slice(0, 3)).overflowText).toBeNull();
  });

  test('scenes play in the list order and tap advances', async () => {
    await show([item(1), item(2), item(3)]);
    startFromTitle();
    onScreen(1);
    fireEvent.click(dialog());
    onScreen(2);
    fireEvent.click(dialog());
    onScreen(3);
    fireEvent.click(dialog());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('Enter and Space advance the same way', async () => {
    await show([item(1), item(2), item(3)]);
    press('Enter');
    onScreen(1);
    press(' ');
    onScreen(2);
    press('Enter');
    onScreen(3);
  });

  test('the overlay is an alertdialog named by the result sentence', async () => {
    await show([item(1)]);
    startFromTitle();
    expect(dialog()).toHaveAccessibleName('Mine 1 tied Theirs 1, 120 to 100');
  });

  test('Escape mid-queue ends it with no overflow line', async () => {
    await show([item(1), item(2), item(3), item(4)]);
    startFromTitle();
    press('Escape');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('four and beyond collapse into one snackbar after the last scene', async () => {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[
      item(1), item(2), item(3), item(4, { outcome: 'loss' }), item(5, { outcome: 'tie' }),
    ]}
    />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    fireEvent.click(dialog());
    fireEvent.click(dialog());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    fireEvent.click(dialog());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 MORE RESULTS: 0-1-1');
    act(() => { jest.advanceTimersByTime(6000); });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('a scene advances on its own timer', async () => {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1), item(2)]} />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    onScreen(1);
    act(() => { jest.advanceTimersByTime(6999); });
    onScreen(1);
    act(() => { jest.advanceTimersByTime(1); });
    onScreen(2);
    act(() => { jest.advanceTimersByTime(7000); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('awards card (#1863)', () => {
  const awards = [
    { type: 'called_shot', label: 'CALLED SHOT: HIT', detail: 'KELCE OVER HILL, 18.4 TO 9.1' },
    { type: 'perfect_lineup', label: 'PERFECT LINEUP', detail: '131.2 PTS' },
    { type: 'captain_hindsight', label: 'CAPTAIN HINDSIGHT', detail: null },
  ];
  const card = () => screen.getByTestId('postgame-awards-card');

  test('one static card follows the result scene, listing each award, and a tap moves on', async () => {
    await show([item(1, { awards }), item(2)]);
    startFromTitle();
    expect(screen.queryByTestId('postgame-awards-card')).not.toBeInTheDocument();
    fireEvent.click(dialog()); // the result scene ends
    expect(within(card()).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'CALLED SHOT: HITKELCE OVER HILL, 18.4 TO 9.1',
      'PERFECT LINEUP131.2 PTS',
      'CAPTAIN HINDSIGHT',
    ]);
    expect(screen.getByTestId('postgame-live')).toHaveTextContent('Mine 1 earned CALLED SHOT: HIT, PERFECT LINEUP, CAPTAIN HINDSIGHT');
    fireEvent.click(dialog());
    expect(screen.queryByTestId('postgame-awards-card')).not.toBeInTheDocument();
    onScreen(2);
  });

  test('no card for an empty or missing list', async () => {
    await show([item(1, { awards: [] }), item(2)]);
    startFromTitle();
    onScreen(1);
    fireEvent.click(dialog());
    expect(screen.queryByTestId('postgame-awards-card')).not.toBeInTheDocument();
    onScreen(2);
  });

  test('the card is a timed static step, and the MORE RESULTS line still follows it', async () => {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[
      item(1), item(2), item(3, { awards }), item(4, { outcome: 'loss' }),
    ]}
    />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    fireEvent.click(dialog());
    fireEvent.click(dialog());
    fireEvent.click(dialog()); // scene 3 ends
    expect(card()).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(3500); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 MORE RESULTS: 0-1');
  });

  test('under reduced motion the card follows the still result card', async () => {
    setReducedMotion(true);
    await show([item(1, { awards })]);
    expect(screen.getByTestId('postgame-result-card')).toBeInTheDocument();
    fireEvent.click(dialog());
    expect(card()).toBeInTheDocument();
    fireEvent.click(dialog());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('Escape on the card ends the queue', async () => {
    await show([item(1, { awards })]);
    startFromTitle();
    fireEvent.click(dialog());
    press('Escape');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('sound', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    setSfx({
      unlock: jest.fn(() => calls.push('unlock')),
      startLoop: jest.fn((name) => calls.push(`startLoop:${name}`)),
      stopAll: jest.fn((options) => calls.push(`stopAll:${options.fadeMs}`)),
      setMuted: jest.fn(),
    });
  });
  afterEach(() => setSfx(null));

  test('the title theme starts on the title card', async () => {
    await show([item(1)]);
    expect(calls).toEqual(['startLoop:title']);
  });

  test('PRESS START unlocks the audio, then fades the theme over 100 ms', async () => {
    await show([item(1)]);
    fireEvent.click(screen.getByRole('button', { name: 'PRESS START' }));
    expect(calls).toEqual(['startLoop:title', 'unlock', 'stopAll:100']);
  });

  test('a tap on the card and Enter unlock just the same', async () => {
    const first = await show([item(1)]);
    startFromTitle();
    expect(calls).toContain('unlock');
    first.unmount();
    calls.length = 0;
    await show([item(1)]);
    press('Enter');
    expect(calls).toContain('unlock');
  });

  test('the speaker toggle and SKIP are not the start gesture', async () => {
    await show([item(1)]);
    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    expect(calls).not.toContain('unlock');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(calls).not.toContain('unlock');
  });

  test('every dismissal fades over 100 ms: SKIP, Escape and the last scene', async () => {
    const skipped = await show([item(1)]);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(calls.filter((c) => c.startsWith('stopAll'))).toEqual(['stopAll:100']);
    skipped.unmount();

    calls.length = 0;
    await show([item(1)]);
    startFromTitle();
    press('Escape');
    expect(calls.filter((c) => c.startsWith('stopAll'))).toEqual(['stopAll:100', 'stopAll:100']);
  });
});

describe('playoff scenes', () => {
  // jsdom has no 2D canvas: the playoff scene draws into a ctx that accepts fills.
  let getContext;
  const playoff = (id, over = {}) => item(id, {
    outcome: 'win',
    playoff: true,
    playoffScene: 'champion',
    round: { name: 'Final', next: null },
    season: 2026,
    seed: null,
    ...over,
  });

  beforeEach(() => {
    getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => ({ fillStyle: '#000000', fillRect: jest.fn() }));
  });
  afterEach(() => getContext.mockRestore());

  test('a playoff item mounts the playoff canvas, not WinScene', async () => {
    await show([playoff(1)]);
    startFromTitle();
    expect(screen.getByRole('img', {
      name: 'Mine 1 beat Theirs 1 120 to 100 and are the Sunday League champions.',
    })).toBeInTheDocument();
    expect(screen.queryByTestId('win-scene')).not.toBeInTheDocument();
  });

  test('a win with no playoff scene still mounts WinScene', async () => {
    await show([item(1, { outcome: 'win', playoff: true, playoffScene: null })]);
    startFromTitle();
    expect(screen.getByTestId('win-scene')).toBeInTheDocument();
  });

  test('under reduced motion a champion item shows the result card with CHAMPIONS', async () => {
    setReducedMotion(true);
    await show([playoff(1)]);
    expect(screen.getByTestId('postgame-result-card')).toHaveTextContent('CHAMPIONS');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('keyboard and focus', () => {
  test('Tab is refused when nothing inside can take focus', async () => {
    await show([item(1)]);
    startFromTitle();
    expect(within(dialog()).queryAllByRole('link')).toHaveLength(0);
    dialog().focus();
    const notPrevented = fireEvent.keyDown(dialog(), { key: 'Tab' });
    expect(notPrevented).toBe(false);
    expect(dialog()).toHaveFocus();
  });

  test('Tab wraps between the title card buttons', async () => {
    await show([item(1)]);
    const sound = screen.getByRole('button', { name: 'Sound' });
    const skip = screen.getByRole('button', { name: 'Skip' });
    skip.focus();
    expect(fireEvent.keyDown(skip, { key: 'Tab' })).toBe(false);
    expect(sound).toHaveFocus();
    expect(fireEvent.keyDown(sound, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(skip).toHaveFocus();
  });

  test('a keyboard user who has Tabbed into the title card can still start the scenes', async () => {
    await show([item(1)]);
    const start = screen.getByRole('button', { name: 'PRESS START' });
    start.focus();
    // Enter on a button is its native click; the overlay must not also treat it as a tap.
    fireEvent.keyDown(start, { key: 'Enter' });
    fireEvent.click(start);
    expect(screen.getByTestId('tie-scene')).toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    // The button that held focus is gone; the overlay took focus back.
    expect(dialog()).toHaveFocus();
    press('Escape');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('a focused loss link holds the scene past 10 s; a click advances and focus is not stranded', async () => {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'loss' }), item(2)]} />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    // The loss scene's link appears with its panel at 5.5 s; with it focused the scene no longer auto-ends.
    act(() => { jest.advanceTimersByTime(5500); });
    const link = screen.getByRole('link', { name: 'RETREAT TO THE WAIVER WIRE' });
    act(() => { link.focus(); });
    act(() => { jest.advanceTimersByTime(4500); });
    expect(screen.getByTestId('loss-scene')).toBeInTheDocument();
    expect(link).toHaveFocus();
    // A click on the dialog advances to the next card, and the overlay has focus.
    fireEvent.click(dialog());
    expect(screen.queryByTestId('loss-scene')).not.toBeInTheDocument();
    onScreen(2);
    expect(dialog()).toHaveFocus();
    // A key pressed now reaches the overlay, so Escape still ends the queue.
    press('Escape');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('Escape ends the queue while the loss link holds the scene', async () => {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'loss' }), item(2)]} />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    act(() => { jest.advanceTimersByTime(5500); });
    const link = screen.getByRole('link', { name: 'RETREAT TO THE WAIVER WIRE' });
    act(() => { link.focus(); });
    act(() => { jest.advanceTimersByTime(20000); });
    expect(screen.getByTestId('loss-scene')).toBeInTheDocument();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('each scene is announced through a live region', async () => {
    await show([item(1), item(2)]);
    startFromTitle();
    const live = screen.getByTestId('postgame-live');
    expect(live).toHaveTextContent('Mine 1 tied Theirs 1, 120 to 100');
    fireEvent.click(dialog());
    expect(live).toHaveTextContent('Mine 2 tied Theirs 2, 120 to 100');
  });

  test('Enter on a focused button is not also a tap on the card', async () => {
    await show([item(1)]);
    const sound = screen.getByRole('button', { name: 'Sound' });
    sound.focus();
    fireEvent.keyDown(sound, { key: 'Enter' });
    expect(screen.getByText('PRESS START')).toBeInTheDocument();
  });

  test('focus lands on the overlay and is restored to the prior element on close', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    render(<PostgameCutscenes cutscenes={[item(1)]} />);
    await screen.findByRole('alertdialog');
    expect(dialog()).toHaveFocus();
    press('Escape');
    expect(opener).toHaveFocus();
    opener.remove();
  });

  test('focus that wanders outside is pulled back', async () => {
    await show([item(1)]);
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    expect(dialog()).toHaveFocus();
    outside.remove();
  });
});

describe('static result card', () => {
  test('a win, under reduced motion, shows the outcome, both Teams and scores, the Record line and no link', async () => {
    setReducedMotion(true);
    await show([item(1, { outcome: 'win' })]);
    const card = screen.getByTestId('postgame-result-card');
    expect(within(card).getByText('YOU WIN!')).toBeInTheDocument();
    expect(within(card).getByText('Mine 1')).toBeInTheDocument();
    expect(within(card).getByText('Theirs 1')).toBeInTheDocument();
    expect(within(card).getByText('120')).toBeInTheDocument();
    expect(within(card).getByText('100')).toBeInTheDocument();
    expect(within(card).getByText('RECORD 3-1 · 4TH OF 12')).toBeInTheDocument();
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
  });

  test('the stored postgame Narrative is one line of body text; nothing without it', async () => {
    setReducedMotion(true);
    const { unmount } = await show([item(1, { narrative: 'Mine 1 outlasted Theirs 1.' })]);
    expect(screen.getByTestId('postgame-narrative')).toHaveTextContent('Mine 1 outlasted Theirs 1.');
    unmount();
    await show([item(2, { narrative: null })]);
    expect(screen.queryByTestId('postgame-narrative')).not.toBeInTheDocument();
  });

  test('a loss, under reduced motion, reads GAME OVER. and links to the league Waiver wire', async () => {
    setReducedMotion(true);
    await show([item(1, {
      outcome: 'loss', leagueId: 77, me: { ...item(1).me, score: 90 },
    })]);
    expect(screen.getByText('GAME OVER.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'RETREAT TO THE WAIVER WIRE' });
    expect(link).toHaveAttribute('href', '#/league/77/waivers');
  });

  test('following the loss link, under reduced motion, ends the queue', async () => {
    setReducedMotion(true);
    await show([item(1, { outcome: 'loss' }), item(2)]);
    fireEvent.click(screen.getByRole('link', { name: 'RETREAT TO THE WAIVER WIRE' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('a tie, under reduced motion, reads TIE GAME', async () => {
    setReducedMotion(true);
    await show([item(1, { outcome: 'tie' })]);
    expect(screen.getByText('TIE GAME')).toBeInTheDocument();
  });

  test('a playoff week reads PLAYOFF WEEK in place of the Record line', async () => {
    setReducedMotion(true);
    await show([item(1, { playoff: true, record: null, standing: null })]);
    expect(screen.getByText('PLAYOFF WEEK')).toBeInTheDocument();
    expect(screen.queryByText(/^RECORD/)).not.toBeInTheDocument();
  });

  test('the Record comes from the standings entity: ties only once one has happened', () => {
    expect(recordLine(item(1, { record: { wins: 3, losses: 1, ties: 0 } }))).toBe('RECORD 3-1 · 4TH OF 12');
    expect(recordLine(item(1, { record: { wins: 3, losses: 1, ties: 2 }, standing: { rank: 2, of: 12 } })))
      .toBe('RECORD 3-1-2 · 2ND OF 12');
    expect(recordLine(item(1, { standing: { rank: 11, of: 12 } }))).toBe('RECORD 3-1 · 11TH OF 12');
    expect(recordLine(item(1, { standing: { rank: 23, of: 30 } }))).toBe('RECORD 3-1 · 23RD OF 30');
    // A rank the shared ordinal cannot spell renders no place.
    expect(recordLine(item(1, { standing: { rank: 0, of: 12 } }))).toBe('RECORD 3-1');
    expect(recordLine(item(1, { standing: null }))).toBe('RECORD 3-1');
  });

  test('an avatar with no image falls back to initials', async () => {
    setReducedMotion(true);
    await show([item(1)]);
    expect(within(screen.getByTestId('postgame-side-me')).getByText('M1')).toBeInTheDocument();
  });

  test('an avatar image is the static URL', async () => {
    const withAvatar = item(1);
    withAvatar.me.avatarStaticUrl = 'https://img.example/still.png';
    setReducedMotion(true);
    await show([withAvatar]);
    expect(within(screen.getByTestId('postgame-side-me')).getByRole('img', { hidden: true }))
      .toHaveAttribute('src', 'https://img.example/still.png');
  });

  test('a Team with only a still logo (no static frame) shows the logo, not initials (#1914)', async () => {
    const stillLogo = item(1);
    stillLogo.me.avatarUrl = 'https://img.example/logo.png';
    stillLogo.me.avatarStaticUrl = null;
    setReducedMotion(true);
    await show([stillLogo]);
    const side = within(screen.getByTestId('postgame-side-me'));
    expect(side.getByRole('img', { hidden: true })).toHaveAttribute('src', 'https://img.example/logo.png');
    expect(side.queryByText('M1')).not.toBeInTheDocument();
  });

  test('an animated logo shows its still frame on the card (#1914)', async () => {
    const animated = item(1);
    animated.me.avatarUrl = 'https://img.example/animated.gif';
    animated.me.avatarStaticUrl = 'https://img.example/still.png';
    setReducedMotion(true);
    await show([animated]);
    expect(within(screen.getByTestId('postgame-side-me')).getByRole('img', { hidden: true }))
      .toHaveAttribute('src', 'https://img.example/still.png');
  });
});

describe('scene registry', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    setSfx({
      unlock: jest.fn(),
      play: jest.fn((name) => calls.push(`play:${name}`)),
      startLoop: jest.fn((name) => calls.push(`startLoop:${name}`)),
      stopAll: jest.fn((options) => calls.push(`stopAll:${options.fadeMs}`)),
      setMuted: jest.fn(),
    });
  });
  afterEach(() => setSfx(null));

  async function startAt(cutscenes) {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={cutscenes} />);
    await screen.findByRole('alertdialog');
    calls.length = 0;
    // PRESS START fades the title theme (stopAll:100), then the scene mounts.
    startFromTitle();
  }
  const fades = () => calls.filter((c) => c.startsWith('stopAll'));

  test('a win mounts the WIN scene, not the result card', async () => {
    await startAt([item(1, { outcome: 'win' })]);
    expect(screen.getByTestId('win-scene')).toBeInTheDocument();
    expect(screen.queryByTestId('postgame-result-card')).not.toBeInTheDocument();
  });

  test('a loss mounts the LOSS scene, not the result card', async () => {
    await startAt([item(1, { outcome: 'loss' })]);
    expect(screen.getByTestId('loss-scene')).toBeInTheDocument();
    expect(screen.queryByTestId('postgame-result-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('win-scene')).not.toBeInTheDocument();
    expect(calls).toEqual(['stopAll:100', 'play:lossChord', 'startLoop:rain']);
  });

  test('a tie mounts the TIE scene, not the result card', async () => {
    await startAt([item(1, { outcome: 'tie' })]);
    expect(screen.getByTestId('tie-scene')).toBeInTheDocument();
    expect(screen.queryByTestId('postgame-result-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('win-scene')).not.toBeInTheDocument();
    expect(screen.queryByTestId('loss-scene')).not.toBeInTheDocument();
    expect(calls).toEqual(['stopAll:100', 'play:slide']);
  });

  test('a tie ends on its own onDone at 7 s and finishes the queue', async () => {
    await startAt([item(1, { outcome: 'tie' })]);
    act(() => { jest.advanceTimersByTime(6999); });
    expect(screen.getByTestId('tie-scene')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(1); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fades()).toEqual(['stopAll:100', 'stopAll:100']);
  });

  test('a tie under reduced motion keeps the result card', async () => {
    setReducedMotion(true);
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'tie' })]} />);
    await screen.findByRole('alertdialog');
    expect(screen.getByTestId('postgame-result-card')).toBeInTheDocument();
    expect(screen.queryByTestId('tie-scene')).not.toBeInTheDocument();
  });

  test('the loss link ends the whole queue, not just the scene: onLeave, not onDone', async () => {
    await startAt([item(1, { outcome: 'loss', leagueId: 77 }), item(2, { outcome: 'loss' })]);
    act(() => { jest.advanceTimersByTime(5500); });
    const link = screen.getByRole('link', { name: 'RETREAT TO THE WAIVER WIRE' });
    expect(link).toHaveAttribute('href', '#/league/77/waivers');
    fireEvent.click(link);
    // The queue is over: the second loss never mounts, and the sound fades once.
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('loss-scene')).not.toBeInTheDocument();
    expect(fades()).toEqual(['stopAll:100', 'stopAll:100']);
  });

  test('a loss that is not the last scene advances on its onDone at 10 s', async () => {
    await startAt([item(1, { outcome: 'loss' }), item(2, { outcome: 'tie' })]);
    act(() => { jest.advanceTimersByTime(9999); });
    expect(screen.getByTestId('loss-scene')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(1); });
    expect(screen.getByTestId('tie-scene')).toBeInTheDocument();
  });

  test('a loss under reduced motion keeps the result card, with its own link', async () => {
    setReducedMotion(true);
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'loss' })]} />);
    await screen.findByRole('alertdialog');
    expect(screen.getByTestId('postgame-result-card')).toBeInTheDocument();
    expect(screen.queryByTestId('loss-scene')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'RETREAT TO THE WAIVER WIRE' })).toBeInTheDocument();
  });

  test('the scene gets the queue sfx and the queue advances on its onDone, not on SCENE_MS', async () => {
    await startAt([item(1, { outcome: 'win' }), item(2, { outcome: 'tie' })]);
    // The scene played its sound through the sfx the stage installed.
    expect(calls).toEqual(['stopAll:100', 'play:slide']);
    act(() => { jest.advanceTimersByTime(3500); });
    expect(screen.getByTestId('win-scene')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(9999 - 3500); });
    expect(screen.getByTestId('win-scene')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(1); });
    expect(screen.queryByTestId('win-scene')).not.toBeInTheDocument();
    expect(screen.getByTestId('tie-scene')).toBeInTheDocument();
    // Moving on from a scene fades its loops out over 100 ms.
    expect(fades()).toEqual(['stopAll:100', 'stopAll:100']);
  });

  test('the last scene ending finishes the queue and fades the sound', async () => {
    await startAt([item(1, { outcome: 'win' })]);
    act(() => { jest.advanceTimersByTime(10000); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fades()).toEqual(['stopAll:100', 'stopAll:100']);
  });

  test('a tap during a scene moves on and stops its sound', async () => {
    await startAt([item(1, { outcome: 'win' }), item(2, { outcome: 'tie' })]);
    act(() => { jest.advanceTimersByTime(5000); });
    fireEvent.click(dialog());
    expect(screen.getByTestId('tie-scene')).toBeInTheDocument();
    expect(fades()).toEqual(['stopAll:100', 'stopAll:100']);
  });

  test('Escape during a scene ends the queue and stops the sound over 100 ms', async () => {
    await startAt([item(1, { outcome: 'win' }), item(2, { outcome: 'win' })]);
    act(() => { jest.advanceTimersByTime(5000); });
    press('Escape');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fades()).toEqual(['stopAll:100', 'stopAll:100']);
  });

  test('leaving the page mid-scene (unmount without a dismissal) stops the loops', async () => {
    jest.useFakeTimers();
    const { unmount } = render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'win' })]} />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    act(() => { jest.advanceTimersByTime(4600); });
    calls.length = 0;
    unmount();
    expect(calls).toEqual(['stopAll:100']);
  });

  test('a dismissal already stopped the sound: unmounting after it adds no second stop', async () => {
    jest.useFakeTimers();
    const { unmount } = render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'win' })]} />);
    await screen.findByRole('alertdialog');
    startFromTitle();
    press('Escape');
    calls.length = 0;
    unmount();
    expect(calls).toEqual([]);
  });

  test('the dialog keeps its result-sentence name while the scene plays', async () => {
    await startAt([item(1, { outcome: 'win' })]);
    expect(dialog()).toHaveAccessibleName('Mine 1 beat Theirs 1, 120 to 100');
    expect(screen.getByTestId('postgame-live')).toHaveTextContent('Mine 1 beat Theirs 1, 120 to 100');
  });

  test('under reduced motion a win keeps the result card as the only card', async () => {
    setReducedMotion(true);
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1, { outcome: 'win' }), item(2, { outcome: 'win' })]} />);
    await screen.findByRole('alertdialog');
    expect(screen.getByTestId('postgame-result-card')).toBeInTheDocument();
    expect(screen.queryByTestId('win-scene')).not.toBeInTheDocument();
    // The card runs on the 2 s reduced-motion timer, as before.
    act(() => { jest.advanceTimersByTime(2000); });
    expect(screen.getByText('Mine 2')).toBeInTheDocument();
    expect(screen.queryByTestId('win-scene')).not.toBeInTheDocument();
  });
});

describe('reduced motion', () => {
  beforeEach(() => setReducedMotion(true));

  test('renders the card at once, with no title card, and POSTs seen on mount', async () => {
    await show([item(1), item(2)]);
    expect(screen.queryByText('PRESS START')).not.toBeInTheDocument();
    expect(screen.queryByTestId('postgame-title-card')).not.toBeInTheDocument();
    expect(screen.getByTestId('postgame-result-card')).toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledTimes(2);
    expect(dialog()).toHaveAccessibleName('Mine 1 tied Theirs 1, 120 to 100');
  });

  test('each card holds for 2 s', async () => {
    jest.useFakeTimers();
    render(<PostgameCutscenes cutscenes={[item(1), item(2)]} />);
    await screen.findByRole('alertdialog');
    act(() => { jest.advanceTimersByTime(1999); });
    expect(screen.getByText('Mine 1')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(1); });
    expect(screen.getByText('Mine 2')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(2000); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
