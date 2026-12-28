import React from 'react';
import { screen, within, fireEvent, act, waitFor } from '@testing-library/react';
import renderWithProviders from '../../test-utils/renderWithProviders';
import apiClient from '../../api/apiClient';
import { publishTeamProfileUpdate } from '../../lib/teamProfileEvents';
import { invalidate } from '../../lib/resourceCache';
import { claimDevice, readDeviceCopy, releaseDevice, saveDeviceCopy } from '../../lib/deviceCopy';
import { recordsByTeamId } from '../../entities/standings';
import PowerRankings from './PowerRankings';

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// recordsByTeamId is mocked to forward to the real implementation by
// default; the red-tell test below overrides it for one team to prove the
// Record column reads the entity's lookup and never builds its own.
jest.mock('../../entities/standings', () => {
  const actual = jest.requireActual('../../entities/standings');
  return { ...actual, recordsByTeamId: jest.fn(actual.recordsByTeamId) };
});
const realRecordsByTeamId = jest.requireActual('../../entities/standings').recordsByTeamId;

let matchMediaMatches = false;
beforeEach(() => {
  // Each test starts with no cached response and no device copy from the one before, and holds the device as viewer 1.
  releaseDevice();
  invalidate(undefined, { reload: false });
  window.localStorage.clear();
  claimDevice({ id: 1 });
  matchMediaMatches = false;
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: matchMediaMatches,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
  // react-scripts' Jest preset sets `resetMocks: true`, which wipes ANY
  // mockImplementation (including the one the jest.mock factory above sets
  // at module load) before every test, not just once. recordsByTeamId must
  // be re-armed here, after that reset has already run, or every test but
  // the one that sets its own override sees it return undefined.
  recordsByTeamId.mockImplementation(realRecordsByTeamId);
});

const renderScreen = (leagueId = 1) =>
  renderWithProviders(<PowerRankings />, {
    path: '/league/:leagueId/power-rankings',
    route: `/league/${leagueId}/power-rankings`,
  });

const standingsResponse = () => ({
  league: { season_status: 'in_progress' },
  standings: [
    { teamId: 1, name: "Alice's Team", wins: 3, losses: 1, ties: 0 },
    { teamId: 2, name: "Bob's Team", wins: 2, losses: 2, ties: 0 },
    { teamId: 3, name: "Cara's Team", wins: 1, losses: 3, ties: 0 },
    { teamId: 4, name: "Dave's Team", wins: 0, losses: 4, ties: 0 },
  ],
});

const powerRankingsResponse = (overrides = {}) => ({
  season: 2026,
  week: 5,
  viewerTeamId: 1,
  data: {
    computedAt: '2026-07-10T12:00:00.000Z',
    runs: 10000,
    rankings: [
      { teamId: 1, name: "Alice's Team", rank: 1, score: 92.4, winPct: 0.75, avgScore: 121.3, playoffOdds: 0.91, titleOdds: 0.34, change: 1 },
      { teamId: 2, name: "Bob's Team", rank: 2, score: 85.1, winPct: 0.5, avgScore: 108.7, playoffOdds: 0.62, titleOdds: 0.12, change: -1 },
      { teamId: 3, name: "Cara's Team", rank: 3, score: 70.0, winPct: 0.3, avgScore: 95.0, playoffOdds: 0.2, titleOdds: 0.02, change: 0 },
      { teamId: 4, name: "Dave's Team", rank: 4, score: 60.0, winPct: 0.1, avgScore: 80.0, playoffOdds: 0.05, titleOdds: 0.0, change: null },
    ],
    ...(overrides.data || {}),
  },
  ...overrides,
});

const LEAGUE_BODY = { league: { id: 1, current_week: 5 }, teams: [], viewerTeamId: 1 };
// The page reads three GETs: the league row, which this always answers, then the rankings
// and the standings, which `reply` answers by URL.
const routeGets = (reply) => apiClient.get.mockImplementation((url) => (
  url === '/api/league/1' ? Promise.resolve({ data: LEAGUE_BODY }) : reply(url)
));
const deferred = () => {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
};

afterEach(() => {
  jest.clearAllMocks();
});

test('shows a loading skeleton before data arrives', () => {
  apiClient.get.mockReturnValue(new Promise(() => {}));
  renderScreen();
  expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
});

test('renders the ranked table with win %, avg score, and odds columns', async () => {
  routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));

  renderScreen();

  const aliceRow = await screen.findByTestId('power-ranking-row-1');
  expect(within(aliceRow).getByText("Alice's Team")).toBeInTheDocument();
  const bobRow = screen.getByTestId('power-ranking-row-2');
  expect(within(bobRow).getByText("Bob's Team")).toBeInTheDocument();

  expect(within(aliceRow).getAllByRole('cell')[0]).toHaveTextContent('1');
  expect(within(aliceRow).getByText('75%')).toBeInTheDocument();
  expect(within(aliceRow).getByText('121.3')).toBeInTheDocument();
  expect(within(aliceRow).getByText('91%')).toBeInTheDocument();
  expect(within(aliceRow).getByText('34%')).toBeInTheDocument();

  expect(within(bobRow).getByText('50%')).toBeInTheDocument();
  expect(within(bobRow).getByText('62%')).toBeInTheDocument();
  expect(within(bobRow).getByText('12%')).toBeInTheDocument();

  // LinearProgress bars render for the odds columns (2 per row x 4 rows)
  expect(screen.getAllByRole('progressbar')).toHaveLength(8);
});

test('shows the computedAt caption and run count', async () => {
  routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));

  renderScreen();

  await screen.findByTestId('power-ranking-row-1');
  expect(
    screen.getByText(new RegExp(new Date('2026-07-10T12:00:00.000Z').toLocaleString().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  ).toBeInTheDocument();
  expect(screen.getByText(/10000\s*simulation runs/)).toBeInTheDocument();
});

test('a season that was never simulated shows the computedAt caption without a run count', async () => {
  const response = powerRankingsResponse();
  response.data.runs = 0;
  routeGets(() => Promise.resolve({ data: response }));

  renderScreen();

  await screen.findByTestId('power-ranking-row-1');
  expect(screen.getByText(/^Computed /)).toBeInTheDocument();
  expect(screen.queryByText(/simulation runs/)).not.toBeInTheDocument();
});

test('shows an empty state when rankings have not been computed yet (404)', async () => {
  routeGets(() => Promise.reject({ response: { status: 404 } }));

  renderScreen();

  expect(
    await screen.findByText('Rankings appear after the first scored week')
  ).toBeInTheDocument();
});

test('shows a generic error alert on a non-404 failure', async () => {
  routeGets(() => Promise.reject({ response: { data: { error: 'rankings unavailable' } } }));

  renderScreen();

  expect(await screen.findByText('rankings unavailable')).toBeInTheDocument();
});

describe('rank movement', () => {
  test('renders up movement with an up aria-label', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    const aliceRow = await screen.findByTestId('power-ranking-row-1');
    expect(within(aliceRow).getByLabelText('up 1')).toBeInTheDocument();
  });

  test('renders down movement with a down aria-label', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    const bobRow = await screen.findByTestId('power-ranking-row-2');
    expect(within(bobRow).getByLabelText('down 1')).toBeInTheDocument();
  });

  test('a team up 3 and a team down 2 each render an arrow and a signed number', async () => {
    routeGets(() => Promise.resolve({
      data: powerRankingsResponse({
        data: {
          rankings: [
            { teamId: 1, name: 'Up', rank: 1, winPct: 0.5, avgScore: 100, playoffOdds: 0.5, titleOdds: 0.1, change: 3 },
            { teamId: 2, name: 'Down', rank: 2, winPct: 0.5, avgScore: 99, playoffOdds: 0.5, titleOdds: 0.1, change: -2 },
          ],
        },
      }),
    }));
    renderScreen();
    const upMove = within(await screen.findByTestId('power-ranking-row-1')).getByTestId('movement');
    const downMove = within(screen.getByTestId('power-ranking-row-2')).getByTestId('movement');
    expect(upMove).toHaveTextContent('+3');
    expect(downMove).toHaveTextContent('-2');
    expect(within(upMove).getByTestId('movement-arrow')).toBeInTheDocument();
    expect(within(downMove).getByTestId('movement-arrow')).toBeInTheDocument();
  });

  test('renders a muted dash for no change', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    const caraRow = await screen.findByTestId('power-ranking-row-3');
    expect(within(caraRow).getByLabelText('no change')).toBeInTheDocument();
    expect(within(caraRow).getByText('–')).toBeInTheDocument();
  });

  test('renders a NEW chip when there is no prior week to compare against', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    const daveRow = await screen.findByTestId('power-ranking-row-4');
    expect(within(daveRow).getByTestId('movement-new')).toHaveTextContent('NEW');
  });
});

test("highlights the viewer's own team row", async () => {
  routeGets(() => Promise.resolve({ data: powerRankingsResponse({ viewerTeamId: 2 }) }));
  renderScreen();
  const bobRow = await screen.findByTestId('power-ranking-row-2');
  expect(bobRow).toHaveAttribute('data-viewer-team', 'true');
  const aliceRow = screen.getByTestId('power-ranking-row-1');
  expect(aliceRow).not.toHaveAttribute('data-viewer-team');
  // The Standings treatment (Play-blue row, pixel arrow), not an inset stripe.
  expect(within(bobRow).getByTestId('viewer-arrow')).toHaveAttribute('aria-hidden', 'true');
  expect(within(aliceRow).queryByTestId('viewer-arrow')).not.toBeInTheDocument();
  expect(within(bobRow).getAllByRole('cell')[0]).not.toHaveStyle({ boxShadow: 'inset 4px 0 0 var(--ps-play)' });
});

// jsdom drops a var() colour from computed style, so read the rule emotion injected for the element's class.
/* eslint-disable testing-library/no-node-access -- emotion's rule is only reachable through its class */
const ruleOf = (el) => {
  const emotionClass = [...el.classList].find((c) => c.startsWith('css-'));
  return [...document.querySelectorAll('style')]
    .flatMap((s) => [...(s.sheet?.cssRules ?? [])])
    .find((r) => r.selectorText === `.${emotionClass}`).cssText;
};
/* eslint-enable testing-library/no-node-access */

describe('the viewer row paints its cells in the Play-blue inks', () => {
  const load = async (viewerTeamId) => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse({ viewerTeamId }) }));
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');
  };
  const bar = (row) => within(row).getAllByRole('progressbar')[0];

  test('movement and the odds bar use play-ink, the track play-field', async () => {
    await load(2);
    const row = screen.getByTestId('power-ranking-row-2');
    expect(ruleOf(within(row).getByTestId('movement'))).toContain('var(--ps-play-ink)');
    expect(ruleOf(bar(row).firstChild)).toContain('var(--ps-play-ink)'); // eslint-disable-line testing-library/no-node-access
    expect(ruleOf(bar(row))).toContain('var(--ps-play-field)');
    const other = screen.getByTestId('power-ranking-row-1');
    expect(ruleOf(within(other).getByTestId('movement'))).toContain('var(--ps-ink)');
    expect(ruleOf(bar(other).firstChild)).toContain('var(--ps-play)'); // eslint-disable-line testing-library/no-node-access
    expect(ruleOf(bar(other).firstChild)).not.toContain('var(--ps-play-ink)'); // eslint-disable-line testing-library/no-node-access
  });

  test('the no-change dash uses play-dim, and page dim on another row', async () => {
    await load(3);
    expect(ruleOf(within(screen.getByTestId('power-ranking-row-3')).getByLabelText('no change'))).toContain('var(--ps-play-dim)');
    expect(ruleOf(within(screen.getByTestId('power-ranking-row-1')).getByTestId('movement'))).not.toContain('var(--ps-play-ink)');
  });

  test('a non-viewer dash keeps the page dim', async () => {
    await load(1);
    expect(ruleOf(within(screen.getByTestId('power-ranking-row-3')).getByLabelText('no change'))).toContain('var(--ps-dim)');
  });
});

describe('sorting', () => {
  test('defaults to ascending rank order', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');
    const rows = screen.getAllByTestId(/power-ranking-row-/);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'power-ranking-row-1',
      'power-ranking-row-2',
      'power-ranking-row-3',
      'power-ranking-row-4',
    ]);
  });

  test('aria-sort marks only the active header and flips on a second click', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');
    const header = (name) => screen.getByRole('columnheader', { name });
    expect(header('Rank')).toHaveAttribute('aria-sort', 'ascending');
    expect(header('Win %')).not.toHaveAttribute('aria-sort');
    fireEvent.click(screen.getByRole('button', { name: /Win %/i }));
    expect(header('Win %')).toHaveAttribute('aria-sort', 'descending');
    expect(header('Rank')).not.toHaveAttribute('aria-sort');
    fireEvent.click(screen.getByRole('button', { name: /Win %/i }));
    expect(header('Win %')).toHaveAttribute('aria-sort', 'ascending');
  });

  test('clicking Win % sorts descending by win percentage', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');
    fireEvent.click(screen.getByRole('button', { name: /Win %/i }));
    const rows = screen.getAllByTestId(/power-ranking-row-/);
    // Alice (0.75) already highest, so order is unchanged, but toggling again reverses it
    fireEvent.click(screen.getByRole('button', { name: /Win %/i }));
    const reversedRows = screen.getAllByTestId(/power-ranking-row-/);
    expect(reversedRows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'power-ranking-row-4',
      'power-ranking-row-3',
      'power-ranking-row-2',
      'power-ranking-row-1',
    ]);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'power-ranking-row-1',
      'power-ranking-row-2',
      'power-ranking-row-3',
      'power-ranking-row-4',
    ]);
  });

  test('clicking Avg Score sorts descending by average score', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');
    fireEvent.click(screen.getByRole('button', { name: /Avg Score/i }));
    const rows = screen.getAllByTestId(/power-ranking-row-/);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'power-ranking-row-1',
      'power-ranking-row-2',
      'power-ranking-row-3',
      'power-ranking-row-4',
    ]);
  });
});

describe('highlight cards', () => {
  const mockBothEndpoints = () => {
    routeGets((url) =>
      url.includes('standings')
        ? Promise.resolve({ data: standingsResponse() })
        : Promise.resolve({ data: powerRankingsResponse() })
    );
  };

  test('shows Biggest Mover and Biggest Faller cards computed from real movement data', async () => {
    mockBothEndpoints();
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');

    const mover = screen.getByTestId('highlight-card-mover');
    expect(within(mover).getByText('Biggest Mover')).toBeInTheDocument();
    expect(within(mover).getByText("Alice's Team")).toBeInTheDocument();
    expect(within(mover).getByText('+1 Spot')).toBeInTheDocument();

    const faller = screen.getByTestId('highlight-card-faller');
    expect(within(faller).getByText('Biggest Faller')).toBeInTheDocument();
    expect(within(faller).getByText("Bob's Team")).toBeInTheDocument();
    expect(within(faller).getByText('-1 Spot')).toBeInTheDocument();
  });

  test('omits highlight cards when no team has moved', async () => {
    routeGets(() => Promise.resolve({
      data: powerRankingsResponse({
        data: {
          rankings: [
            { teamId: 1, name: "Alice's Team", rank: 1, winPct: 0.75, avgScore: 121.3, playoffOdds: 0.91, titleOdds: 0.34, change: 0 },
            { teamId: 2, name: "Bob's Team", rank: 2, winPct: 0.5, avgScore: 108.7, playoffOdds: 0.62, titleOdds: 0.12, change: null },
          ],
        },
      }),
    }));
    renderScreen();
    await screen.findByTestId('power-ranking-row-1');
    expect(screen.queryByTestId('highlight-card-mover')).not.toBeInTheDocument();
    expect(screen.queryByTestId('highlight-card-faller')).not.toBeInTheDocument();
  });
});

test('shows each team\'s real win-loss record fetched from the standings endpoint', async () => {
  routeGets((url) =>
    url.includes('standings')
      ? Promise.resolve({ data: standingsResponse() })
      : Promise.resolve({ data: powerRankingsResponse() })
  );
  renderScreen();

  const aliceRow = await screen.findByTestId('power-ranking-row-1');
  expect(await within(aliceRow).findByText('3-1')).toBeInTheDocument();
});

test('shows a tied team\'s record as three parts', async () => {
  routeGets((url) =>
    url.includes('standings')
      ? Promise.resolve({
        data: {
          league: { season_status: 'in_progress' },
          standings: [{ teamId: 1, name: "Alice's Team", wins: 2, losses: 1, ties: 1 }],
        },
      })
      : Promise.resolve({ data: powerRankingsResponse() })
  );
  renderScreen();

  const aliceRow = await screen.findByTestId('power-ranking-row-1');
  expect(await within(aliceRow).findByText('2-1-1')).toBeInTheDocument();
});

// #1044/#1054 red-tell: the standings entity is the ONE place the Record
// lookup is built. Forcing recordsByTeamId to hand back a Map with Team 1's
// entry replaced by a string no wins/losses/ties combination would produce,
// and seeing that exact string reach the DOM, is what proves the Record
// column reads the entity's lookup and never builds its own (a hand-rolled
// memo would derive the record from the raw row directly, bypass this mock
// entirely, and print "3-1" here, since Alice's raw counts are still
// wins:3/losses:1/ties:0).
test('reads each Record straight from the standings entity rather than recomputing it', async () => {
  routeGets((url) =>
    url.includes('standings')
      ? Promise.resolve({ data: standingsResponse() })
      : Promise.resolve({ data: powerRankingsResponse() })
  );
  recordsByTeamId.mockImplementation((rows) => {
    const map = realRecordsByTeamId(rows);
    map.set(1, 'ENTITY-SAYS-9-9-9');
    return map;
  });

  renderScreen();

  const aliceRow = await screen.findByTestId('power-ranking-row-1');
  expect(within(aliceRow).getByText('ENTITY-SAYS-9-9-9')).toBeInTheDocument();
  expect(within(aliceRow).queryByText('3-1')).not.toBeInTheDocument();
});

test('updates a mounted ranking immediately when Profile Settings publishes a team change', async () => {
  routeGets((url) =>
    url.includes('standings')
      ? Promise.resolve({ data: standingsResponse() })
      : Promise.resolve({ data: powerRankingsResponse() })
  );
  renderScreen();

  const aliceRow = await screen.findByTestId('power-ranking-row-1');
  expect(within(aliceRow).getByText("Alice's Team")).toBeInTheDocument();
  const initialRequestCount = apiClient.get.mock.calls.length;

  act(() => publishTeamProfileUpdate({
    leagueId: 1,
    teamId: 1,
    name: 'Bandits',
    avatarUrl: 'https://cdn.example/bandits.png',
    avatarStaticUrl: null,
  }));

  expect(within(aliceRow).getByText('Bandits')).toBeInTheDocument();
  // TeamMark is aria-hidden by design (the team name sits right beside it),
  // so its image (alt="", role presentation) is queried hidden rather than
  // pretending it is in the accessibility tree.
  expect(within(aliceRow).getByRole('presentation', { hidden: true })).toHaveAttribute(
    'src',
    'https://cdn.example/bandits.png'
  );
  expect(apiClient.get).toHaveBeenCalledTimes(initialRequestCount);
});

describe('mobile layout', () => {
  beforeEach(() => {
    matchMediaMatches = true;
  });

  test('renders card rows instead of the table below the sm breakpoint', async () => {
    routeGets(() => Promise.resolve({ data: powerRankingsResponse() }));
    renderScreen();
    const aliceRow = await screen.findByTestId('power-ranking-row-1');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    expect(within(aliceRow).getByText(/#1 Alice's Team/)).toBeInTheDocument();
    expect(within(aliceRow).getByText(/Win 75%/)).toBeInTheDocument();
    expect(within(aliceRow).getByText(/Avg 121.3/)).toBeInTheDocument();
    expect(within(aliceRow).getByText('Playoff')).toBeInTheDocument();
    expect(within(aliceRow).getByText('Title')).toBeInTheDocument();
  });
});

describe('first paint from the device copy', () => {
  test('paints the device copies of the rankings and the standings before any response arrives', () => {
    saveDeviceCopy(['power-rankings', '1'], powerRankingsResponse());
    saveDeviceCopy(['standings', '1'], standingsResponse());
    apiClient.get.mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.queryByTestId('page-skeleton')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('power-ranking-row-1')).getByText("Alice's Team")).toBeInTheDocument();
    expect(within(screen.getByTestId('power-ranking-row-4')).getByText("Dave's Team")).toBeInTheDocument();
    expect(within(screen.getByTestId('power-ranking-row-1')).getByText('3-1')).toBeInTheDocument();
    expect(within(screen.getByTestId('power-ranking-row-4')).getByText('0-4')).toBeInTheDocument();
  });

  test('a response that lands on a device copy replaces it in place, without a remount', async () => {
    const copy = powerRankingsResponse();
    copy.data.rankings[0].name = 'Old Name';
    saveDeviceCopy(['power-rankings', '1'], copy);
    saveDeviceCopy(['standings', '1'], standingsResponse());
    const rankings = deferred();
    routeGets((url) => (url.endsWith('/power-rankings') ? rankings.promise : new Promise(() => {})));

    renderScreen();
    const row = screen.getByTestId('power-ranking-row-1');
    expect(within(row).getByText('Old Name')).toBeInTheDocument();

    const fresh = powerRankingsResponse();
    fresh.data.rankings[0].name = 'New Name';
    await act(async () => { rankings.resolve({ data: fresh }); });

    expect(within(row).getByText('New Name')).toBeInTheDocument();
    expect(screen.getByTestId('power-ranking-row-1')).toBe(row);
    expect(screen.queryByText('Old Name')).not.toBeInTheDocument();
  });

  test('a 404 replaces the device copy with the empty state and drops the copy', async () => {
    saveDeviceCopy(['power-rankings', '1'], powerRankingsResponse());
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.reject({ response: { status: 404, data: {} } })
      : new Promise(() => {})));

    renderScreen();

    expect(await screen.findByTestId('power-rankings-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('power-ranking-row-1')).not.toBeInTheDocument();
    expect(readDeviceCopy(['power-rankings', '1'])).toBeUndefined();
  });

  test('a non-404 failure with no device copy shows the error panel, not the empty state', async () => {
    routeGets(() => Promise.reject({ response: { status: 500, data: { error: 'boom' } } }));

    renderScreen();

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByTestId('power-rankings-empty')).not.toBeInTheDocument();
  });

  test('on mount the rankings and the standings are requested together, and the page never reads the league row', async () => {
    const rankings = deferred();
    const standings = deferred();
    routeGets((url) => (url.endsWith('/power-rankings') ? rankings.promise : standings.promise));

    renderScreen();

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/api/scoring/league/1/standings'));
    expect(apiClient.get).toHaveBeenCalledWith('/api/scoring/league/1/power-rankings');
    expect(apiClient.get).not.toHaveBeenCalledWith('/api/league/1');
  });

  test('a team profile change patches the device copies of the rankings and of the standings', async () => {
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.resolve({ data: powerRankingsResponse() })
      : Promise.resolve({ data: standingsResponse() })));
    renderScreen();
    const aliceRow = await screen.findByTestId('power-ranking-row-1');
    await waitFor(() => expect(readDeviceCopy(['standings', '1'])).toBeDefined());

    act(() => publishTeamProfileUpdate({
      leagueId: 1,
      teamId: 1,
      name: 'Bandits',
      avatarUrl: 'https://cdn.example/bandits.png',
      avatarStaticUrl: null,
    }));

    expect(within(aliceRow).getByText('Bandits')).toBeInTheDocument();
    expect(readDeviceCopy(['power-rankings', '1']).data.data.rankings[0].name).toBe('Bandits');
    expect(readDeviceCopy(['standings', '1']).data.standings[0].name).toBe('Bandits');
  });

  test('a first visit leaves device copies of the rankings and the standings, and none under a week-keyed standings key', async () => {
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.resolve({ data: powerRankingsResponse() })
      : Promise.resolve({ data: standingsResponse() })));

    renderScreen();

    await screen.findByTestId('power-ranking-row-1');
    await waitFor(() => expect(readDeviceCopy(['standings', '1'])).toBeDefined());
    expect(readDeviceCopy(['power-rankings', '1'])).toBeDefined();
    expect(readDeviceCopy(['standings', '1', '5'])).toBeUndefined();
  });

  test('a 500 on the rankings while a copy is on screen: the error panel shows, the copy rows do not, the copy stays on the device', async () => {
    saveDeviceCopy(['power-rankings', '1'], powerRankingsResponse());
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.reject({ response: { status: 500, data: { error: 'boom' } } })
      : new Promise(() => {})));

    renderScreen();

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByTestId('power-ranking-row-1')).not.toBeInTheDocument();
    expect(readDeviceCopy(['power-rankings', '1'])).toBeDefined();
  });
});

// The second mount starts from the store's memory, not the device: the rankings it paints are the last visit's.
describe('a failed revisit in the same session', () => {
  const revisitFails = async (failure) => {
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.resolve({ data: powerRankingsResponse() })
      : Promise.resolve({ data: standingsResponse() })));
    const view = renderScreen();
    await screen.findByTestId('power-ranking-row-1');
    view.unmount();

    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.reject(failure)
      : Promise.resolve({ data: standingsResponse() })));
    renderScreen();
  };

  test('a 403 on the revisit shows the error alone, not the rankings still in memory', async () => {
    await revisitFails({ response: { status: 403, data: { error: 'no' } } });

    expect(await screen.findByText('no')).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^power-ranking-row-/)).toHaveLength(0);
  });

  test('a 500 on the revisit shows the error alone, not the rankings still in memory', async () => {
    await revisitFails({ response: { status: 500, data: { error: 'boom' } } });

    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^power-ranking-row-/)).toHaveLength(0);
  });
});

describe('a revisit reads the standings again', () => {
  const callsTo = (path) => apiClient.get.mock.calls.filter(([url]) => url === path).length;

  test('a revisit inside the old window sends both requests again and paints the records they bring', async () => {
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.resolve({ data: powerRankingsResponse() })
      : Promise.resolve({ data: standingsResponse() })));
    const { unmount } = renderScreen();
    expect(await within(await screen.findByTestId('power-ranking-row-1')).findByText('3-1')).toBeInTheDocument();
    unmount();
    expect(callsTo('/api/scoring/league/1/standings')).toBe(1);

    const nextWeek = standingsResponse();
    nextWeek.standings[0].wins = 4;
    nextWeek.standings[0].losses = 0;
    routeGets((url) => (url.endsWith('/power-rankings')
      ? Promise.resolve({ data: powerRankingsResponse() })
      : Promise.resolve({ data: nextWeek })));
    renderScreen();

    const row = await screen.findByTestId('power-ranking-row-1');
    expect(await within(row).findByText('4-0')).toBeInTheDocument();
    expect(within(row).queryByText('3-1')).not.toBeInTheDocument();
    expect(callsTo('/api/scoring/league/1/standings')).toBe(2);
    expect(callsTo('/api/scoring/league/1/power-rankings')).toBe(2);
  });
});
