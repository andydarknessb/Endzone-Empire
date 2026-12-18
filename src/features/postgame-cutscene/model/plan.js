import { teamStandingFromRow } from '../../../entities/standings';
import { ordinal } from '../../../shared/lib';

/** Scenes that play; the rest collapse into one summary snackbar. */
export const MAX_SCENES = 3;

export const OUTCOME_WORD = Object.freeze({
  win: 'YOU WIN!',
  loss: 'GAME OVER.',
  tie: 'TIE GAME',
});

// A playoff item's word; ADVANCED's depends on the round, so resultWord builds it.
export const PLAYOFF_WORD = Object.freeze({
  champion: 'CHAMPIONS',
  eliminated: 'SEASON OVER',
  runnerUp: 'RUNNER-UP',
});

/**
 * The queue: the first MAX_SCENES items in the server order play, and the rest
 * are summarised by their W-L(-T) as one line ("2 MORE RESULTS: 1-1"). Ties are
 * appended only when there is at least one, the Record convention.
 */
export function planQueue(cutscenes) {
  const list = Array.isArray(cutscenes) ? cutscenes : [];
  const scenes = list.slice(0, MAX_SCENES);
  const rest = list.slice(MAX_SCENES);
  if (!rest.length) return { scenes, overflowText: null };
  const count = (outcome) => rest.filter((c) => c.outcome === outcome).length;
  const wins = count('win');
  const losses = count('loss');
  const ties = count('tie');
  const tally = ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
  return { scenes, overflowText: `${rest.length} MORE RESULTS: ${tally}` };
}

/**
 * The steps the stage walks: each queued result is a scene, followed by one
 * static awards card when the server sent any awards (#1863).
 */
export function planSteps(scenes) {
  return scenes.flatMap((item) => (item.awards && item.awards.length
    ? [{ kind: 'scene', item }, { kind: 'awards', item }]
    : [{ kind: 'scene', item }]));
}

/** The awards card as a sentence, for the live region and the dialog name. */
export function awardsSentence(item) {
  return `${item.me.name || 'You'} earned ${item.awards.map((a) => a.label).join(', ')}`;
}

/**
 * The Record line under the score: "RECORD 3-1 · 4TH OF 12" (the Record string is
 * the standings entity's), "PLAYOFF WEEK" in a playoff week, or null when the
 * server sent no standing.
 */
export function recordLine(item) {
  if (item.playoff) return 'PLAYOFF WEEK';
  if (!item.record) return null;
  const { record } = teamStandingFromRow(item.record);
  // The shared ordinal is null for a rank it cannot spell; then no place shows.
  const rank = item.standing ? ordinal(item.standing.rank) : null;
  const place = rank ? ` · ${rank.toUpperCase()} OF ${item.standing.of}` : '';
  return `RECORD ${record}${place}`;
}

/** The word a result card shows: a playoff item's scene word, else its outcome's. */
export function resultWord(item) {
  if (item.playoffScene === 'advanced') return `ON TO THE ${item.round.next.toUpperCase()}`;
  if (item.playoffScene) return PLAYOFF_WORD[item.playoffScene];
  return OUTCOME_WORD[item.outcome] || OUTCOME_WORD.tie;
}

/** The dialog name: the result as a sentence. */
export function resultSentence(item) {
  const me = item.me.name || 'You';
  const opp = item.opponent.name || 'your opponent';
  const score = `${item.me.score} to ${item.opponent.score}`;
  if (item.playoffScene === 'advanced') return `${me} beat ${opp} ${score} and move on to the ${item.round.next}.`;
  if (item.playoffScene === 'champion') return `${me} beat ${opp} ${score} and are the ${item.leagueName} champions.`;
  if (item.playoffScene === 'eliminated') return `${me} lost to ${opp} ${score}. Season over.`;
  if (item.playoffScene === 'runnerUp') return `${me} lost to ${opp} ${score}. Runner-up.`;
  if (item.outcome === 'win') return `${me} beat ${opp}, ${score}`;
  if (item.outcome === 'loss') return `${me} lost to ${opp}, ${score}`;
  return `${me} tied ${opp}, ${score}`;
}
