import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import AppThemeProvider from '../../../theme/AppThemeProvider';
import publicApiClient from '../../../api/publicApiClient';
import { savePublicCopy } from '../../../lib/deviceCopy';
import RecapDetailPage from './RecapDetailPage';

jest.mock('../../../api/publicApiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const COPY_RECAP = {
  gameId: 401,
  season: 2026,
  week: 5,
  homeTeam: 'LV',
  awayTeam: 'DEN',
  homeScore: 10,
  awayScore: 31,
  narrative: 'Copy narrative.',
  scoringPlays: [{ quarter: '1', clock: '12:00', team: 'DEN', description: 'Copy touchdown', awayScore: 7, homeScore: 0 }],
  topPerformers: [],
};

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  publicApiClient.get.mockReturnValue(new Promise(() => {}));
});

afterEach(() => jest.clearAllMocks());

const renderPage = (entry) => render(
  <AppThemeProvider>
    <HelmetProvider>
      <MemoryRouter initialEntries={[entry]} useTransitions={false}>
        <Routes>
          <Route path="/recaps/:gameId" element={<RecapDetailPage />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>
  </AppThemeProvider>
);

test('paints the public copy while the request is out, with no loading rows', () => {
  savePublicCopy(['recap', '401'], COPY_RECAP);
  renderPage('/recaps/401');

  expect(screen.getByRole('heading', { name: 'Scoring timeline' })).toBeInTheDocument();
  expect(screen.getByText('Copy touchdown')).toBeInTheDocument();
  expect(screen.queryByTestId('loading-rows')).not.toBeInTheDocument();
});

test('a game with no public copy on the device shows the loading rows', () => {
  savePublicCopy(['recap', '401'], COPY_RECAP);
  renderPage('/recaps/402');

  expect(screen.getByTestId('loading-rows')).toBeInTheDocument();
  expect(screen.queryByText('Copy touchdown')).not.toBeInTheDocument();
});
