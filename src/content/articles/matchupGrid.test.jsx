import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MatchupGrid } from './darkness-report-parts';

test('MatchupGrid is a labelled table that tones only the extreme ranks', () => {
  render(<MatchupGrid rows={[['KC', 'at LAR', 25, 32, 30, 9], ['SEA', 'vs DAL', 1, 8, 24, 22]]} />);

  const table = screen.getByRole('table', { name: 'Matchup map: opposing defense rank by position' });
  expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2); // the first row is the thead
  expect(screen.getByRole('rowheader', { name: /KC/ })).toHaveTextContent('at LAR');

  for (const rank of ['25', '32', '30']) expect(screen.getByText(rank)).toHaveAttribute('data-tone', 'tough');
  for (const rank of ['1', '8']) expect(screen.getByText(rank)).toHaveAttribute('data-tone', 'soft');
  for (const rank of ['9', '24', '22']) expect(screen.getByText(rank)).not.toHaveAttribute('data-tone');
});
