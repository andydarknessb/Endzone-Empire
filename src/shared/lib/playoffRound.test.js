import { roundName } from './playoffRound';

describe('roundName', () => {
  test.each([
    [2, 2, 'Final'],
    [1, 2, 'Semifinals'],
    [1, 3, 'Round 1'],
    [2, 3, 'Semifinals'],
    [3, 3, 'Final'],
    [1, 1, 'Final'],
  ])('round %s of %s is %s', (round, count, expected) => {
    expect(roundName(round, count)).toBe(expected);
  });
});
