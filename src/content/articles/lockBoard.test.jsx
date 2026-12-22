import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { LockBoard } from './darkness-report-parts';

const WINDOWS = [
  { day: 'Thu', date: 'Dec 24', count: 1, games: ['DAL at PHI, 1 PM'], names: ['Jaylen Ward'] },
  {
    day: 'Fri', date: 'Dec 25', count: 3,
    games: ['GB at CHI, 1 PM', 'BUF at DEN, 4:30 PM', 'LAR at SEA, 8:15 PM'], names: ['Emanuel Wilson'],
  },
  { day: 'Sat', date: 'Dec 26', count: 2, games: ['MIA at NYJ, 1 PM', 'CIN at BAL, 4:30 PM'], names: ['Dane Ruiz'] },
  {
    day: 'Sun', date: 'Dec 27', count: 9,
    games: ['HOU at IND, 1 PM', 'ATL at TB, 4:25 PM'], names: ['Kyle Pace', 'Mason Hale'],
  },
  { day: 'Mon', date: 'Dec 28', count: 1, games: ['DEN at LV, 8:15 PM'], names: ['Theo Brant'] },
];

test('LockBoard is a named group with one row per window', () => {
  render(<LockBoard label="Players locked by window" windows={WINDOWS} />);
  expect(screen.getByRole('group', { name: 'Players locked by window' })).toBeInTheDocument();
});

test('LockBoard prints the cumulative count of the total in each row', () => {
  render(<LockBoard label="Players locked by window" windows={WINDOWS} />);
  const expected = ['1 of 16', '4 of 16', '6 of 16', '15 of 16', '16 of 16'];
  const rows = screen.getAllByTestId('lock-row');
  expect(rows).toHaveLength(5);
  rows.forEach((row, i) => expect(within(row).getByText(expected[i])).toBeInTheDocument());
});

test('LockBoard renders every game and name once, in its own day row', () => {
  render(<LockBoard label="Players locked by window" windows={WINDOWS} />);
  const rows = screen.getAllByTestId('lock-row');
  WINDOWS.forEach((w, i) => {
    for (const text of [...w.games, ...w.names]) {
      expect(within(rows[i]).getByText(text)).toBeInTheDocument();
      expect(screen.getAllByText(text)).toHaveLength(1);
    }
  });
});

test('LockBoard sizes each segment by its game count', () => {
  render(<LockBoard label="Players locked by window" windows={WINDOWS} />);
  for (const w of WINDOWS) expect(getComputedStyle(screen.getByText(`${w.day} ${w.count}`)).flexGrow).toBe(String(w.count));
});

test('LockBoard marks only the segments before Sunday as early', () => {
  render(<LockBoard label="Players locked by window" windows={WINDOWS} />);
  for (const day of ['Thu', 'Fri', 'Sat']) {
    const segment = WINDOWS.find((w) => w.day === day);
    expect(screen.getByText(`${day} ${segment.count}`).dataset.early).toBe('true');
  }
  for (const day of ['Sun', 'Mon']) {
    const segment = WINDOWS.find((w) => w.day === day);
    expect(screen.getByText(`${day} ${segment.count}`).dataset.early).toBeUndefined();
  }
});
