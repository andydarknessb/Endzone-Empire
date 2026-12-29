import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import AppThemeProvider from '../../../theme/AppThemeProvider';
import publicApiClient from '../../../api/publicApiClient';
import { savePublicCopy } from '../../../lib/deviceCopy';
import RecapsPage from './RecapsPage';

jest.mock('../../../api/publicApiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const SERVER_RECAP = {
  gameId: 101, season: 2026, week: 4, homeTeam: 'MIA', awayTeam: 'NYJ', homeScore: 21, awayScore: 17, hook: 'Server hook',
};
const COPY_RECAP = {
  gameId: 201, season: 2026, week: 5, homeTeam: 'LV', awayTeam: 'DEN', homeScore: 10, awayScore: 31, hook: 'Copy hook',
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
  publicApiClient.get.mockResolvedValue({ data: { recaps: [SERVER_RECAP] } });
});

afterEach(() => jest.clearAllMocks());

const renderPage = () => render(
  <AppThemeProvider>
    <HelmetProvider>
      <MemoryRouter useTransitions={false}>
        <RecapsPage />
      </MemoryRouter>
    </HelmetProvider>
  </AppThemeProvider>
);

test('paints the public copy while the request is out, with no loading rows', () => {
  savePublicCopy(['recaps'], { recaps: [COPY_RECAP] });
  publicApiClient.get.mockReturnValue(new Promise(() => {}));
  renderPage();

  expect(screen.getByRole('heading', { name: 'Week 5' })).toBeInTheDocument();
  expect(screen.getByText('DEN')).toBeInTheDocument();
  expect(screen.queryByTestId('loading-rows')).not.toBeInTheDocument();
});

test('the answer replaces the copy\'s recaps', async () => {
  savePublicCopy(['recaps'], { recaps: [COPY_RECAP] });
  renderPage();

  expect(await screen.findByText('NYJ')).toBeInTheDocument();
  expect(screen.queryByText('DEN')).not.toBeInTheDocument();
});

test('a request refused with status 500 takes the copy off the screen and shows the error', async () => {
  savePublicCopy(['recaps'], { recaps: [COPY_RECAP] });
  let refuse;
  publicApiClient.get.mockReturnValue(new Promise((_resolve, reject) => { refuse = reject; }));
  renderPage();
  expect(await screen.findByText('DEN')).toBeInTheDocument();

  refuse(Object.assign(new Error('boom'), { response: { status: 500 } }));

  expect(await screen.findByText("We couldn't load recaps.")).toBeInTheDocument();
  expect(screen.queryByText('DEN')).not.toBeInTheDocument();
});
