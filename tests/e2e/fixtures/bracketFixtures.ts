// Route-mocked fixture for the Bracket screen (spec #3417, ticket 2/4): layers the league row and the bracket read
// onto the layout-guard harness (layoutGuardFixtures.ts), which answers the app shell and registers BEFORE these
// routes, so these win.
//
// A six-Team Playoff bracket in its second playoff week: round one final, round two being played, round three not
// created. The league is in the playoffs at week 16, so the phone opens on round two.
import type { Page, Route } from '@playwright/test';
import { json } from './jsonRoute';
import { LEAGUE_ID, LEAGUE_ROW, setupLayoutGuard } from './layoutGuardFixtures';

export const BRACKET_URL = `/#/league/${LEAGUE_ID}/bracket`;

const REGULAR_WEEKS = 14;

// Long names on purpose: a phone column must wrap or truncate them, never widen the page.
const TEAM_NAMES: Record<number, string> = {
  201: 'Darkness Falls Dynasty',
  202: 'Thursday Night Regulars',
  203: 'The Mistake by the Lake',
  204: 'Hail Mary Mindset',
  // About 60 characters: the name is ellipsed on one line, so a long name cannot grow its box.
  205: 'Turnover Chain Gang of the Ancient Brotherhood of Lake Lindy Park',
  206: 'Pass Interference Pete',
  207: 'Waiver Wire Warriors',
  208: 'Bye Week Bandits',
  209: 'The Fourth Quarter Fumblers',
  210: 'Garbage Time Gladiators of the Consolation Court',
};

const seeds = [201, 202, 203, 204, 205, 206].map((teamId, i) => ({ teamId, seed: i + 1, teamName: TEAM_NAMES[teamId] }));

const game = (matchupId: number, homeTeamId: number, awayTeamId: number, homeScore: number, awayScore: number, advancedTeamId: number | null) => ({
  matchupId,
  homeTeamId,
  awayTeamId,
  homeScore,
  awayScore,
  final: advancedTeamId != null,
  advancedTeamId,
});

export const BRACKET = {
  season: 2026,
  created: true,
  regularSeasonWeeks: REGULAR_WEEKS,
  championTeamId: null,
  consolation: null,
  playoff: {
    seeds,
    rounds: [
      {
        round: 1,
        week: REGULAR_WEEKS + 1,
        // Pass Interference Pete (6) advanced on the lower score.
        games: [game(801, 203, 206, 112.4, 118.9, 206), game(802, 204, 205, 97.1, 131.6, 205)],
        byeTeamIds: [201, 202],
      },
      {
        round: 2,
        week: REGULAR_WEEKS + 2,
        // The viewer's Team (201) has won its game: the viewer-advanced state the sweep and the layout checks render.
        games: [game(803, 201, 206, 88.2, 61.5, 201), game(804, 202, 205, 74.9, 70.3, null)],
        byeTeamIds: [],
      },
      { round: 3, week: REGULAR_WEEKS + 3, games: [], byeTeamIds: [] },
    ],
  },
};

// The same bracket once the season is over: round two's games are final, the Final is played and 201 is champion. The
// CHAMPION moment (spec #3417, ticket 4/4) plays on the first visit of a fresh browser context.
export const COMPLETE_BRACKET = {
  ...BRACKET,
  championTeamId: 201,
  playoff: {
    seeds,
    rounds: [
      BRACKET.playoff.rounds[0],
      { ...BRACKET.playoff.rounds[1], games: [game(803, 201, 206, 88.2, 61.5, 201), game(804, 202, 205, 74.9, 70.3, 202)] },
      { round: 3, week: REGULAR_WEEKS + 3, games: [game(805, 201, 202, 90.1, 77.4, 201)], byeTeamIds: [] },
    ],
  },
};

// The Consolation bracket, behind the Playoffs/Consolation switch: four Teams, round one final, the Final not created.
const consolationSeeds = [207, 208, 209, 210].map((teamId, i) => ({ teamId, seed: i + 1, teamName: TEAM_NAMES[teamId] }));
export const CONSOLATION_BRACKET = {
  seeds: consolationSeeds,
  rounds: [
    { round: 1, week: REGULAR_WEEKS + 1, games: [game(811, 207, 210, 80.1, 95.2, 210), game(812, 208, 209, 101.3, 99.8, 208)], byeTeamIds: [] },
    { round: 2, week: REGULAR_WEEKS + 2, games: [], byeTeamIds: [] },
  ],
};

export async function setupBracketFixture(page: Page, { theme, complete = false, consolation = false }: { theme: 'light' | 'dark'; complete?: boolean; consolation?: boolean }) {
  const playoff = complete ? COMPLETE_BRACKET : BRACKET;
  const bracket = consolation ? { ...playoff, consolation: CONSOLATION_BRACKET } : playoff;
  await setupLayoutGuard(page);
  await page.addInitScript((t) => {
    try { window.localStorage.setItem('endzone_theme', t); } catch { /* storage blocked: the app falls back to its default */ }
  }, theme);
  await page.route('**/api/**', async (route: Route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== 'GET') return route.fallback();
    if (pathname === `/api/league/${LEAGUE_ID}`) {
      return json(route, 200, {
        league: { ...LEAGUE_ROW, season_status: complete ? 'complete' : 'playoffs', draft_status: 'complete', current_week: REGULAR_WEEKS + 2, regular_season_weeks: REGULAR_WEEKS, pickem_only: false },
        teams: seeds.map((s) => ({ teamId: s.teamId, id: s.teamId, name: s.teamName })),
        viewerTeamId: 201,
      });
    }
    if (pathname === `/api/league/${LEAGUE_ID}/bracket`) return json(route, 200, bracket);
    return route.fallback();
  });
}
