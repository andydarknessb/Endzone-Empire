import { deltasFor, playsFromScoreEvent } from './scoreDeltas';

test('deltasFor sums each player\'s plays for the week on screen', () => {
  const event = {
    week: 4,
    plays: [{ playerId: 2, pointsDelta: 6 }, { playerId: 2, pointsDelta: 1.5 }, { playerId: 3, pointsDelta: -2 }],
  };
  expect([...deltasFor(event, 4)]).toEqual([[2, 7.5], [3, -2]]);
});

test('deltasFor is empty for another week, for an event with no week, and for a play with no player id', () => {
  expect(deltasFor({ week: 5, plays: [{ playerId: 2, pointsDelta: 6 }] }, 4).size).toBe(0);
  expect(deltasFor({ plays: [{ playerId: 2, pointsDelta: 6 }] }, undefined).size).toBe(0);
  expect(deltasFor({ week: 4, plays: [{ playerId: null, pointsDelta: 6 }] }, 4).size).toBe(0);
});

test('playsFromScoreEvent reads isTouchdown as false only for an explicit false, and as true otherwise', () => {
  const [stringFalse, boolFalse, absent] = playsFromScoreEvent({
    plays: [{ playerId: 1, isTouchdown: 'false' }, { playerId: 2, isTouchdown: false }, { playerId: 3 }],
  });
  expect(stringFalse.isTouchdown).toBe(false);
  expect(boolFalse.isTouchdown).toBe(false);
  expect(absent.isTouchdown).toBe(true);
});

test('playsFromScoreEvent drops null entries, reads a string delta as a number, and reads no plays from no event', () => {
  expect(playsFromScoreEvent({ plays: [null, { playerId: 1, pointsDelta: '2.5' }] })).toEqual([
    expect.objectContaining({ playerId: 1, pointsDelta: 2.5 }),
  ]);
  expect(playsFromScoreEvent(undefined)).toEqual([]);
});
