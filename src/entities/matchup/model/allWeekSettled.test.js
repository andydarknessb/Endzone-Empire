import { allWeekSettled, unsettledMatchupLabels } from './allWeekSettled';

const m = (week, over = {}) => ({ week, final: false, status: 'scheduled', ...over });

// The server marks a finished game 'played' until the commissioner advances; only advancing writes 'final'.
test('true when every matchup of the week is played or final', () => {
  expect(allWeekSettled([m(4, { status: 'played' }), m(4, { status: 'played' })], 4)).toBe(true);
  expect(allWeekSettled([m(4, { final: true }), m(4, { status: 'final' }), m(4, { status: 'played' })], 4)).toBe(true);
});

test('a live, scheduled or unknown-status matchup keeps the week open', () => {
  expect(allWeekSettled([m(4, { status: 'played' }), m(4, { status: 'live' })], 4)).toBe(false);
  expect(allWeekSettled([m(4, { status: 'played' }), m(4, { status: 'scheduled' })], 4)).toBe(false);
  expect(allWeekSettled([m(4, { status: 'played' }), m(4, { status: null })], 4)).toBe(false);
});

test('no matchups for the week is not settled', () => {
  expect(allWeekSettled([], 4)).toBe(false);
  expect(allWeekSettled(null, 4)).toBe(false);
  expect(allWeekSettled([m(5, { final: true })], 4)).toBe(false);
});

test('other weeks are ignored, and week compares as a number', () => {
  expect(allWeekSettled([m(4, { final: true }), m(5)], '4')).toBe(true);
});

test('unsettledMatchupLabels names each unsettled matchup of that week, and only that week', () => {
  const named = (week, home, away, over = {}) => ({ week, home: { name: home }, away: { name: away }, final: false, status: 'played', ...over });
  const matchups = [
    named(3, 'Eagles', 'Giants', { status: 'live' }),
    named(3, 'Bears', 'Lions'),
    named(3, 'Packers', 'Vikings', { status: null }),
    named(4, 'Jets', 'Bills', { status: 'live' }),
  ];
  expect(unsettledMatchupLabels(matchups, 3)).toEqual(['Eagles vs Giants', 'Packers vs Vikings']);
});

test('a side with no name reads as Team', () => {
  expect(unsettledMatchupLabels([{ week: 3, home: { name: null }, away: { name: 'Giants' }, status: 'live' }], 3))
    .toEqual(['Team vs Giants']);
});
