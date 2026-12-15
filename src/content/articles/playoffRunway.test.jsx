import React from 'react';
import { render, screen } from '@testing-library/react';
import { PlayoffRunway } from './darkness-report-parts';

test('PlayoffRunway is a labelled table that tones only the extreme ranks', () => {
  render(
    <PlayoffRunway
      label="Playoff runway: opponent and rank by week"
      weeks={['Wk 15', 'Wk 16', 'Wk 17']}
      rows={[
        ['Pat Bryant', 'WR', [['at LV', 1], ['vs BUF', 9], ['at NE', 25]]],
        ['Denver', 'DEF', [['vs CHI', 8], ['at NYG', 24], ['vs SEA', 32]]],
      ]}
    />,
  );

  expect(screen.getByRole('table', { name: 'Playoff runway: opponent and rank by week' })).toBeInTheDocument();
  for (const week of ['Wk 15', 'Wk 16', 'Wk 17']) expect(screen.getByRole('columnheader', { name: week })).toBeInTheDocument();
  expect(screen.getByRole('rowheader', { name: /Denver/ })).toHaveTextContent('D/ST');

  const cells = [
    ['at LV', 1, 'soft'], ['vs BUF', 9, undefined], ['at NE', 25, 'tough'],
    ['vs CHI', 8, 'soft'], ['at NYG', 24, undefined], ['vs SEA', 32, 'tough'],
  ];
  for (const [opp, rank, tone] of cells) {
    const cell = screen.getByRole('cell', { name: new RegExp(opp) });
    expect(cell).toHaveTextContent(`${opp} ${rank}`);
    expect(cell.dataset.tone).toBe(tone);
  }

  expect(screen.getByText('1 to 8: soft matchup')).toBeInTheDocument();
  expect(screen.getByText('25 to 32: tough matchup')).toBeInTheDocument();
});
