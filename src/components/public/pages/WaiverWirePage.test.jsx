import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import AppThemeProvider from '../../../theme/AppThemeProvider';
import publicApiClient from '../../../api/publicApiClient';
import { savePublicCopy } from '../../../lib/deviceCopy';
import WaiverWirePage from './WaiverWirePage';
import { currentReport } from '../../../content/articles';

jest.mock('../../../api/publicApiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const TARGET = {
  playerId: 11,
  name: 'Braelon Allen',
  position: 'RB',
  nflTeam: 'NYJ',
  photoUrl: null,
  opponent: 'CHI',
  ownership: 19,
  bidMin: 12,
  bidMax: 18,
  reason: 'Hall is week-to-week and Allen is the lead back.',
};

const PAYLOAD = {
  week: 4,
  source: 'editorial',
  ownershipAsOf: '2026-09-29',
  targets: [TARGET, { ...TARGET, playerId: 12, name: 'Kenyon Sadiq', position: 'TE', opponent: 'CHI', ownership: 18, bidMin: 8, bidMax: 12, reason: 'Tight end hole.' }],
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
  publicApiClient.get.mockResolvedValue({ data: PAYLOAD });
});

afterEach(() => jest.clearAllMocks());

const renderPage = () => render(
  <AppThemeProvider>
    <HelmetProvider>
      <MemoryRouter useTransitions={false}>
        <WaiverWirePage />
      </MemoryRouter>
    </HelmetProvider>
  </AppThemeProvider>
);

test('renders the week title and an editorial card with position, team, opponent, Ownership, bid range and reason', async () => {
  renderPage();

  expect(await screen.findByRole('heading', { name: 'Week 4 Waiver Targets' })).toBeInTheDocument();
  expect(publicApiClient.get).toHaveBeenCalledWith('/api/public/waiver-targets');
  const card = screen.getAllByRole('link').find((link) => link.getAttribute('href') === '/players/11');
  expect(card).toBeDefined();
  expect(within(card).getByText('RB')).toBeInTheDocument();
  expect(within(card).getByText('NYJ')).toBeInTheDocument();
  expect(within(card).getByText('Opp CHI')).toBeInTheDocument();
  expect(within(card).getByText('19%')).toBeInTheDocument();
  expect(within(card).getByText('Bid 12 to 18% of budget')).toBeInTheDocument();
  expect(within(card).getByText('Hall is week-to-week and Allen is the lead back.')).toBeInTheDocument();
  expect(card).toHaveAttribute('href', '/players/11');
});

test('renders a computed card with position, team, opponent, Ownership and the projection, and no bid range', async () => {
  publicApiClient.get.mockResolvedValue({
    data: {
      week: 4,
      source: 'computed',
      ownershipAsOf: '2026-09-29',
      targets: [{
        playerId: 21, name: 'Ollie Gordon II', position: 'RB', nflTeam: 'MIA', photoUrl: null,
        opponent: 'MIN', ownership: 23.4, projection: 12.6,
      }],
    },
  });
  renderPage();

  expect(await screen.findByRole('heading', { name: 'Week 4 Waiver Targets' })).toBeInTheDocument();
  const card = screen.getAllByRole('link').find((link) => link.getAttribute('href') === '/players/21');
  expect(card).toBeDefined();
  expect(within(card).getByText('Ollie Gordon II')).toBeInTheDocument();
  expect(within(card).getByText('RB')).toBeInTheDocument();
  expect(within(card).getByText('MIA')).toBeInTheDocument();
  expect(within(card).getByText('Opp MIN')).toBeInTheDocument();
  expect(within(card).getByText('23.4%')).toBeInTheDocument();
  expect(within(card).getByText('12.6 proj')).toBeInTheDocument();
  expect(within(card).queryByText(/Bid /)).not.toBeInTheDocument();
  expect(screen.queryByText(/of budget/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Darkness Report, limited/)).not.toBeInTheDocument();
});

test('renders an editorial card with null Ownership showing no percentage and no "null"', async () => {
  publicApiClient.get.mockResolvedValue({
    data: {
      week: 4,
      source: 'editorial',
      ownershipAsOf: '2026-09-25',
      targets: [{ ...TARGET, ownership: null }],
    },
  });
  renderPage();

  expect(await screen.findByRole('heading', { name: 'Week 4 Waiver Targets' })).toBeInTheDocument();
  const card = screen.getAllByRole('link').find((link) => link.getAttribute('href') === '/players/11');
  expect(card).toBeDefined();
  expect(within(card).getByText('Braelon Allen')).toBeInTheDocument();
  expect(within(card).getByText('Bid 12 to 18% of budget')).toBeInTheDocument();
  // No Ownership figure (a bare "19%") and no "owned" label without a figure.
  expect(within(card).queryByText(/^[\d.]+%$/)).not.toBeInTheDocument();
  expect(within(card).queryByText('owned')).not.toBeInTheDocument();
  expect(card.textContent).not.toMatch(/null|undefined|NaN/);
  expect(screen.queryByText(/being refreshed/)).not.toBeInTheDocument();
  expect(screen.getByText(/is out of date, so it is not shown right now/)).toBeInTheDocument();
});

test('no season rank appears on the page', async () => {
  renderPage();

  await screen.findByText('Braelon Allen');
  expect(screen.queryByText(/Rank \d+/)).not.toBeInTheDocument();
  expect(publicApiClient.get).not.toHaveBeenCalledWith('/api/public/rankings', expect.anything());
});

test('shows the empty state when the week has no targets', async () => {
  publicApiClient.get.mockResolvedValue({ data: { week: 3, source: 'editorial', ownershipAsOf: null, targets: [] } });
  renderPage();

  expect(await screen.findByText("This week's waiver targets aren't posted yet.")).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Week 3 Waiver Targets' })).toBeInTheDocument();
});

test('shows no intro above the empty state when a computed list is empty', async () => {
  publicApiClient.get.mockResolvedValue({ data: { week: 3, source: 'computed', ownershipAsOf: null, targets: [] } });
  renderPage();

  expect(await screen.findByText("This week's waiver targets aren't posted yet.")).toBeInTheDocument();
  expect(screen.queryByText(/highest-projected players/)).not.toBeInTheDocument();
  expect(screen.queryByText(/useful players to monitor/)).not.toBeInTheDocument();
});

test('shows no intro while loading or on error', async () => {
  publicApiClient.get.mockRejectedValueOnce(new Error('boom'));
  renderPage();

  expect(screen.queryByText(/useful players to monitor/)).not.toBeInTheDocument();
  expect(await screen.findByText("We couldn't load this week's waiver targets.")).toBeInTheDocument();
  expect(screen.queryByText(/useful players to monitor/)).not.toBeInTheDocument();
});

test('shows the error state with retry, keeps the guides and key terms, and recovers on retry', async () => {
  publicApiClient.get.mockRejectedValueOnce(new Error('boom'));
  renderPage();

  expect(await screen.findByText("We couldn't load this week's waiver targets.")).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Key terms' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Waiver strategy guides' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText('Braelon Allen')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Week 4 Waiver Targets' })).toBeInTheDocument();
});

test('lazy-loads target headshots (#2638)', async () => {
  publicApiClient.get.mockResolvedValue({
    data: { ...PAYLOAD, targets: [{ ...TARGET, photoUrl: 'https://example.com/allen.png' }] },
  });
  renderPage();

  expect(await screen.findByText('Braelon Allen')).toBeInTheDocument();
  expect(screen.getByRole('presentation', { hidden: true })).toHaveAttribute('loading', 'lazy');
});

test('the two Darkness Report cards link the newest report of each series', async () => {
  renderPage();

  await screen.findByText('Braelon Allen');
  const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  for (const series of ['waiver-wire', 'start-sit']) {
    expect(hrefs).toContain(`/strategy/${currentReport(series).slug}`);
  }
});

const COPY_TARGET = { ...TARGET, playerId: 31, name: 'Copy Target' };

test('paints the public copy while the request is out, with no loading rows', () => {
  savePublicCopy(['waiver-targets'], { week: 4, source: 'editorial', ownershipAsOf: null, targets: [COPY_TARGET] });
  publicApiClient.get.mockReturnValue(new Promise(() => {}));
  renderPage();

  expect(screen.getByRole('heading', { name: 'Week 4 Waiver Targets' })).toBeInTheDocument();
  expect(screen.getByText('Copy Target')).toBeInTheDocument();
  expect(screen.queryByTestId('loading-rows')).not.toBeInTheDocument();
});

test('the answer replaces the copy\'s targets', async () => {
  savePublicCopy(['waiver-targets'], { week: 4, source: 'editorial', ownershipAsOf: null, targets: [COPY_TARGET] });
  renderPage();

  expect(await screen.findByText('Braelon Allen')).toBeInTheDocument();
  expect(screen.queryByText('Copy Target')).not.toBeInTheDocument();
});

test('a request refused with status 500 takes the copy off the screen and shows the error', async () => {
  savePublicCopy(['waiver-targets'], { week: 4, source: 'editorial', ownershipAsOf: null, targets: [COPY_TARGET] });
  let refuse;
  publicApiClient.get.mockReturnValue(new Promise((_resolve, reject) => { refuse = reject; }));
  renderPage();
  expect(await screen.findByText('Copy Target')).toBeInTheDocument();

  refuse(Object.assign(new Error('boom'), { response: { status: 500 } }));

  expect(await screen.findByText("We couldn't load this week's waiver targets.")).toBeInTheDocument();
  expect(screen.queryByText('Copy Target')).not.toBeInTheDocument();
});
