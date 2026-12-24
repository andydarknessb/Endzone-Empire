/**
 * The playoff round's name for a round number and the bracket's round count:
 * the last round is "Final", the one before it "Semifinals", any earlier one
 * "Round N". Shared by the Bracket screen and the playoff look (#3621).
 */
export function roundName(round, count) {
  if (round === count) return 'Final';
  if (round === count - 1) return 'Semifinals';
  return `Round ${round}`;
}
