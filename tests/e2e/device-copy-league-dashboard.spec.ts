/**
 * A reload paints the League page from the device copy before any API response (ADR 0074, spec #3633, #3657). Route-mocked
 * like the dashboard's own specs: setupDashboard answers the reads and the device-copy harness answers the session refresh
 * and holds responses. The guard is logical, not timed: it holds every response and asserts what is on screen while they are held.
 */
import { expect, test } from '@playwright/test';
import { LEAGUE_ID, LEAGUE_ROW } from './fixtures/layoutGuardFixtures';
import { DASH_TEAMS, DASH_URL, setupDashboard } from './fixtures/leagueDashboardPlayselectFixtures';
import {
  deviceCopy,
  deviceKeys,
  hold,
  isSessionMark,
  openWithSession,
  release,
  REFRESH,
  sessionHint,
} from './fixtures/deviceCopyHarness';
import { json } from './fixtures/jsonRoute';

// The inseason fixture is week six and the viewer (Team 101) plays Team 102 in matchup 918.
const WEEK = 6;
const VIEWER_TEAM_ID = 101;
const OPPONENT_TEAM_ID = 102;
const OPPONENT = DASH_TEAMS.find((team) => team.teamId === OPPONENT_TEAM_ID)!.teamName;
const STANDINGS = `/api/scoring/league/${LEAGUE_ID}/standings`;
const VIEWER = DASH_TEAMS.find((team) => team.teamId === VIEWER_TEAM_ID)!.teamName;
// The viewer's projected finish and playoff odds: the shared rankings read carries no odds.
const RANKINGS_WITH_ODDS = {
  season: 2026,
  week: WEEK,
  viewerTeamId: VIEWER_TEAM_ID,
  data: {
    computedAt: '2026-09-01T00:00:00.000Z',
    rankings: [{ teamId: VIEWER_TEAM_ID, name: VIEWER, rank: 4, change: 1, playoffOdds: 0.42 }],
  },
};
// Two trophies of the 2026 season: the count the Playbook's trophy case link shows.
const TWO_TROPHIES = [
  { id: 1, type: 'weekly_high', label: 'Weekly High', week: 1, season: 2026, team_id: OPPONENT_TEAM_ID, team_name: OPPONENT, data: {}, awarded_at: '2026-10-06T00:00:00.000Z' },
  { id: 2, type: 'closest_game', label: 'Closest Game', week: 2, season: 2026, team_id: VIEWER_TEAM_ID, team_name: VIEWER, data: {}, awarded_at: '2026-10-13T00:00:00.000Z' },
];

// The standings answer: every Team at 4-6 but the viewer, whose record is the one the test changes.
const standingsAnswer = (viewerWins: number, viewerLosses: number) => ({
  standings: DASH_TEAMS.map((team, i) => ({
    teamId: team.teamId,
    teamName: team.teamName,
    rank: i + 1,
    wins: team.teamId === VIEWER_TEAM_ID ? viewerWins : 4,
    losses: team.teamId === VIEWER_TEAM_ID ? viewerLosses : 6,
    ties: 0,
    pf: 1500 - i * 20,
    pa: 1200 + i * 15,
  })),
});

test('a reload paints the last visit\'s head, Versus panel and standings before any API response, then takes the new record', async ({ page }) => {
  const state = await openWithSession(page, async (p) => { await setupDashboard(p, 'inseason'); });
  const firstStandings = page.waitForResponse((r) => r.url().endsWith(STANDINGS));
  await page.goto(DASH_URL);
  await firstStandings;

  const heading = page.getByRole('heading', { level: 1, name: LEAGUE_ROW.name });
  const you = page.getByTestId('standings-table-you-row');
  await expect(heading).toBeVisible();
  await expect(you).toContainText('5-5');
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    'viewer',
    `["league","${LEAGUE_ID}"]`,
    `["league-matchups","${LEAGUE_ID}","${WEEK}"]`,
    `["standings","${LEAGUE_ID}","${WEEK}"]`,
  ]));
  await expect.poll(async () => isSessionMark(await sessionHint(page))).toBe(true);

  // Hold every API response on the reload; the standings answer when released has the viewer at 9-1.
  state.bodies.set(STANDINGS, standingsAnswer(9, 1));
  hold(state);
  await page.reload();

  // While held: the head, the Versus panel and the standings are on screen from the copies, with no loading state.
  await expect(heading).toBeVisible();
  await expect(page.getByTestId('slot-matchup-preview')).toContainText(OPPONENT);
  await expect(you).toContainText('5-5');
  await expect(page.getByTestId('dashboard-loading')).toHaveCount(0);
  await expect.poll(() => state.seen.some((s) => s.method === 'POST' && s.pathname === REFRESH)).toBe(true);

  // Release: the answer's record replaces the copy's on the table, and the copy takes it.
  release(state);
  await expect(you).toContainText('9-1');
  await expect(you).not.toContainText('5-5');
  await expect.poll(async () => {
    const copy = (await deviceCopy(page, `["standings","${LEAGUE_ID}","${WEEK}"]`)) as
      { data: { standings: Array<{ teamId: number; wins: number }> } } | null;
    return copy?.data.standings.find((row) => row.teamId === VIEWER_TEAM_ID)?.wins;
  }).toBe(9);
});

// #3715: every panel of the in-season page paints from its copy while every response is held, and none is busy.
test('a reload with every response held paints each panel from its copy, and none of those panels is busy', async ({ page }) => {
  const state = await openWithSession(page, async (p) => {
    await setupDashboard(p, 'inseason');
    // Routes added after setupDashboard's answer first: the shared fixtures carry no playoff odds and no 2026 trophies.
    await p.route(`**/api/scoring/league/${LEAGUE_ID}/power-rankings`, (route) => json(route, 200, RANKINGS_WITH_ODDS));
    await p.route(`**/api/league/${LEAGUE_ID}/trophies`, (route) => json(route, 200, TWO_TROPHIES));
  });
  const firstStandings = page.waitForResponse((r) => r.url().endsWith(STANDINGS));
  await page.goto(DASH_URL);
  await firstStandings;
  await expect(page.getByTestId('my-team-summary')).toBeVisible();
  await expect(page.getByTestId('recap-card')).toBeVisible();
  await expect(page.getByTestId('pickem-panel-rank')).toBeVisible();
  await expect.poll(() => deviceKeys(page)).toEqual(expect.arrayContaining([
    `["draft-grades","${LEAGUE_ID}"]`,
    `["league-trophies","${LEAGUE_ID}"]`,
    `["league-transactions","${LEAGUE_ID}"]`,
    `["league-matchups-list","${LEAGUE_ID}"]`,
    `["team-lineup","${LEAGUE_ID}"]`,
    `["pickem-settings","${LEAGUE_ID}"]`,
    `["league-recap","${LEAGUE_ID}"]`,
    `["pickem-standings","${LEAGUE_ID}"]`,
    `["power-rankings","${LEAGUE_ID}"]`,
  ]));

  hold(state);
  await page.reload();

  for (const testId of ['my-team-summary', 'around-the-league', 'recent-activity', 'pickem-panel']) {
    await expect(page.getByTestId(testId)).not.toHaveAttribute('aria-busy', 'true');
  }
  // My team: the grade, the playoff odds, the projected finish and the starters.
  await expect(page.getByTestId('my-team-record')).toBeVisible();
  await expect(page.getByTestId('stat-draft-grade')).toContainText(/Draft grade\s*[A-F]/);
  await expect(page.getByTestId('stat-playoff-odds')).toContainText('42%');
  await expect(page.getByTestId('stat-proj-finish')).toBeVisible();
  await expect(page.getByTestId('starter-row').first()).toBeVisible();
  // The Playbook: the League pages row's Pick'em link, and the trophy case link with its count.
  await expect(page.getByTestId('quick-actions-pages').getByTestId('quick-action-pickem')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Trophy case (2)' })).toBeVisible();
  await expect(page.getByTestId('around-the-league-tile').first()).toBeVisible();
  await expect(page.getByTestId('recent-activity-row').first()).toBeVisible();
  await expect(page.getByTestId('recap-card')).toBeVisible();
  await expect(page.getByTestId('pickem-panel-rank')).toBeVisible();
  release(state);
});
