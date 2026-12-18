import React, { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { LAYOUTS, SCENES, DONE_MS } from '../playoff/art';
import { resultSentence, resultWord } from '../model/plan';
import { kitForTeam } from '../model/teamKit';
import './PlayoffScene.css';

// The clock moves in whole steps: a frame changes, it never eases.
const STEP_MS = 10;
// The white flash in the champion scene (art.js draws it 3600 to 3820 ms).
const FLASH_MS = 3600;

// The art scene a playoff scene plays: the runner-up reuses the eliminated scene.
const artKey = (playoffScene) => (playoffScene === 'runnerUp' ? 'eliminated' : playoffScene);

// Sound per art scene: loops start with the scene, each cue fires once at its time.
function soundOf(key, captionAt) {
  if (key === 'advanced') return { loops: ['crowd'], cues: [[captionAt, 'play', 'fanfare']] };
  if (key === 'champion') {
    return { loops: ['crowd'], cues: [[FLASH_MS, 'play', 'whistle'], [captionAt, 'play', 'fanfare']] };
  }
  return { loops: ['rain'], cues: [[captionAt, 'startLoop', 'dirge']] };
}

const TEAM = (side) => (side.name || 'TEAM').toUpperCase();

function captionOf(item) {
  const me = TEAM(item.me);
  const opp = TEAM(item.opponent);
  const score = `${item.me.score} TO ${item.opponent.score}`;
  if (item.playoffScene === 'champion') {
    return { title: `${item.leagueName.toUpperCase()} CHAMPIONS`, detail: `${item.season} · ${score}` };
  }
  if (item.playoffScene === 'advanced') return { title: resultWord(item), detail: `${me} BEAT ${opp} ${score}` };
  if (item.playoffScene === 'eliminated') return { title: resultWord(item), detail: `LOST TO ${opp} ${score}` };
  return { title: resultWord(item), detail: `LOST THE FINAL TO ${opp} ${score}` };
}

function statusOf(item) {
  const won = item.outcome === 'win';
  const winner = won ? item.me : item.opponent;
  const loser = won ? item.opponent : item.me;
  return `FINAL · ${TEAM(winner)} ${winner.score} · ${TEAM(loser)} ${loser.score}`;
}

/**
 * A playoff result as one canvas: the art module's scene drawn at each step of a
 * ten-second clock, with a status line above and a caption below as DOM text.
 * It plays the sounds through the `sfx` it is given and stops none of them: the
 * stage owns `stopAll`. `onDone` runs once, at DONE_MS.
 */
function PlayoffScene({ cutscene, sfx, onDone }) {
  const { me, opponent, playoffScene, seed } = cutscene;
  const key = artKey(playoffScene);
  const art = SCENES[key];
  const canvasRef = useRef(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const [layout] = useState(() => (window.innerHeight > window.innerWidth ? LAYOUTS.portrait : LAYOUTS.wide));
  const [captioned, setCaptioned] = useState(false);
  const oppKit = useMemo(() => kitForTeam(opponent.teamId), [opponent.teamId]);
  const myKit = useMemo(() => kitForTeam(me.teamId, oppKit), [me.teamId, oppKit]);
  const score = `${me.score} ${opponent.score}`;

  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d');
    const { loops, cues } = soundOf(key, art.captionAt);
    loops.forEach((name) => sfx.startLoop(name));
    const start = performance.now();
    let pending = cues;
    let last = -1;
    let frameId = 0;
    const frame = () => {
      const t = Math.floor((performance.now() - start) / STEP_MS) * STEP_MS;
      if (t !== last) {
        last = t;
        if (ctx) art.render(ctx, t, { kit: myKit, seed, score, layout });
        setCaptioned(t >= art.captionAt);
        pending = pending.filter(([at, method, name]) => {
          if (t < at) return true;
          sfx[method](name);
          return false;
        });
        if (t >= DONE_MS) {
          doneRef.current();
          return;
        }
      }
      frameId = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(frameId);
  }, [art, key, layout, myKit, score, seed, sfx]);

  const caption = captionOf(cutscene);
  return (
    <div className="playoff-scene" data-testid="playoff-scene" data-scene={playoffScene}>
      <div className="playoff-status" role="status">{statusOf(cutscene)}</div>
      <canvas
        ref={canvasRef}
        className={`playoff-canvas playoff-canvas--${layout.name}`}
        width={layout.sw}
        height={layout.sh}
        role="img"
        aria-label={resultSentence(cutscene)}
      />
      {/* The slot is always there, so the caption landing does not move the canvas. */}
      <div className="playoff-caption-slot">
        {captioned && (
          <div className="playoff-caption" data-testid="playoff-caption">
            <div className="playoff-caption-title">{caption.title}</div>
            <div className="playoff-caption-detail">{caption.detail}</div>
          </div>
        )}
      </div>
    </div>
  );
}

PlayoffScene.propTypes = {
  cutscene: PropTypes.shape({
    playoffScene: PropTypes.string.isRequired,
    outcome: PropTypes.string,
    leagueName: PropTypes.string,
    season: PropTypes.number,
    seed: PropTypes.number,
    round: PropTypes.shape({ next: PropTypes.string }),
    me: PropTypes.shape({
      teamId: PropTypes.number,
      name: PropTypes.string,
      score: PropTypes.number,
    }).isRequired,
    opponent: PropTypes.shape({
      teamId: PropTypes.number,
      name: PropTypes.string,
      score: PropTypes.number,
    }).isRequired,
  }).isRequired,
  sfx: PropTypes.shape({
    play: PropTypes.func.isRequired,
    startLoop: PropTypes.func.isRequired,
  }).isRequired,
  onDone: PropTypes.func.isRequired,
};

export default PlayoffScene;
