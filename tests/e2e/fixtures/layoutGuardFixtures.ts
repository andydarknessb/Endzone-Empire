// Fixture harness for the Game Center + Matchup Detail layout guard (#920),
// extended to also cover the League Dashboard layout guard (#1110).
//
// These routes are not covered by the Draft-room harness, and this guard
// deliberately does NOT extend the Draft route table (draftRouteTable.js): the
// coverage guard walks only the Draft room's import closure, so registering
// here would buy nothing and make that table's stated contract untrue. It uses
// the base Playwright `test` for the same reason - the Draft harness's extended
// fixture asserts against the Draft REST installer and would pass vacuously on
// these pages.
//
// A single catch-all handler over `/api/**` fulfils the fourteen endpoints
// these three pages read (nine for Game Center + Matchup Detail, #920; five
// more for the League Dashboard, #1110: draft grades, the viewer's lineup,
// recent activity and the commissioner strip's join-request queue) and
// answers 500 `unexpected mocked request` on anything else, the convention
// tests/e2e/auth-offline.spec.ts established. The app's own test socket
// factory hook is installed on every load, so the score feed both Game Center
// and Matchup Detail subscribe to on mount never opens a real connection (the
// join event these pages emit is `league:join`, not the Draft room's
// `draft:join`); the League Dashboard mounts no score feed of its own.
import type { Page, Route } from '@playwright/test';
import { json } from './jsonRoute';

export const LEAGUE_ID = 4200;
const MATCHUP_ID = 918;
const USER_ID = 41;
export const VIEWER_TEAM_ID = 101;
const OPP_TEAM_ID = 102;

export const GAME_CENTER_URL = `/#/league/${LEAGUE_ID}/game-center`;
export const MATCHUP_URL = `/#/league/${LEAGUE_ID}/matchups/${MATCHUP_ID}`;
export const DASHBOARD_URL = `/#/league/${LEAGUE_ID}`;

// The widest the h1, the LED board week cell and the season strip ever get.
const CURRENT_WEEK = 18;

// Required fixture values, not niceties (#920): the strongest overflow
// candidates on Matchup Detail are team-name text guarded by `overflow: hidden`
// on `nowrap` text, so names must be long enough to spill if the guard were
// deleted - with "Ridge Runners" nothing spills even without the guard and the
// red-tells would be green for the wrong reason. Both are 30 characters; the
// long league name is what makes the Game Center title-column red-tell
// reachable.
const HOME_TEAM_NAME = 'Chattahoochee Valley Riverhogs'; // 30 chars (Matchup Detail only)
const AWAY_TEAM_NAME = 'Sasquatch of the Cascade Range'; // 30 chars (Matchup Detail only)
const LEAGUE_NAME = 'Greater Metropolitan Dynasty Fantasy League'; // 43 chars

// Game Center's viewer-matchup team names. Long (30 chars, the shape of
// HOME_TEAM_NAME / AWAY_TEAM_NAME) and required at that length, not niceties:
// they thread into the rail's two widest text runs, so a short name would make
// the Game Center width red-tell green for the wrong reason. Both scores are
// equal across every list row, so all three week-glance facts resolve to this
// one matchup: `WeekGlance`'s "biggest lead" / "closest" lines render
// "<home> over/· <away>" (nowrap), the rail's widest content at md+, and the
// Scoring feed's `nflTeam · teamName` line carries this name at 390 where the
// glance is not rendered. The rail (`game-center-rail`) is a grid whose single
// implicit track is sized `auto`, so its base size floors at the largest child
// min-content and free space can only grow a track above that floor, never
// clamp it below the rail's width - which is the #932 overflow these names must
// keep reachable, and which the rail's explicit `minmax(0, 1fr)` track now
// clamps (that is the fix under test). team_name is varchar(100) with no client
// maximum, so a 30-char name is a valid, representative value. Matchup Detail
// keeps its own 22+ char names (criterion 6, for the clip red-tells); the long
// LEAGUE name (breadcrumb) that the Game Center title-column red-tell needs is
// also kept.
const GC_HOME_NAME = 'Chesapeake Bay Tidewater Crabs'; // 30 chars
const GC_AWAY_NAME = 'Mojave Desert Golden Scorpions'; // 30 chars

// roster_slots in commissioner order (the slotOrder the entity pairs starters
// by); each side's starters carry matching slot keys, or the starters table
// stays empty forever and the readiness gate never opens.
const ROSTER_SLOTS = [
  { key: 'QB', count: 1 },
  { key: 'RB', count: 2 },
  { key: 'WR', count: 2 },
  { key: 'TE', count: 1 },
  { key: 'FLEX', count: 1 },
  { key: 'K', count: 1 },
  { key: 'DEF', count: 1 },
];

// The slot key for each starter row, expanded from the counts above.
const STARTER_SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'];

const HOME_STARTER_NAMES = [
  'Patrick Mahomes', 'Christian McCaffrey', 'Bijan Robinson',
  'Justin Jefferson', 'CeeDee Lamb', 'Sam LaPorta',
  'Amon-Ra St. Brown', 'Harrison Butker', 'San Francisco 49ers',
];
const AWAY_STARTER_NAMES = [
  'Josh Allen', 'Saquon Barkley', 'Jahmyr Gibbs',
  'Tyreek Hill', 'Ja\'Marr Chase', 'Travis Kelce',
  'Puka Nacua', 'Brandon Aubrey', 'Dallas Cowboys',
];

// The in-progress starter the phone-row guard measures (#2008 QA): a live
// player carrying the longest line-two content, an injury tag and a game clock,
// which overflowed the half-width cell at 360-390px. `injury_status` is the
// wire code 'Q' (the four codes InjuryTag speaks), since 'Questionable' spelled
// out would render no tag and leave the case vacuous. Slots 0 (QB) and 6 (FLEX)
// of both sides, so the pair on each side of the slot column is exercised.
const LIVE_STARTER_INDEXES = [0, 6];
const LIVE_STARTER = {
  injury_status: 'Q',
  game_state: 'in_progress',
  game_clock: 'Q4 12:45',
  opponent: 'LAC',
};

// Short game lines are the ones that used to sit inline beside the figure (#2395): a final starter
// ("KC vs DEN"), a scheduled one (proj figure, outline mark), and, in production shape, every other
// live-week starter on bye (the server sends a bye as game_state 'final', 0 points, no opponent, and
// availability reason 'bye'; the line reads "KC · Bye").
const FINAL_STARTER_INDEXES = [1, 7];
const FINAL_STARTER = { game_state: 'final', opponent: 'DEN' };
const SCHEDULED_STARTER_INDEXES = [2];
const SCHEDULED_STARTER = { game_state: 'scheduled', opponent: 'MIA', points: 0 };
const BYE_STARTER = {
  nfl_team: 'TB', game_state: 'final', opponent: null, points: 0, availability: { available: false, reason: 'bye' },
}; // TB: the narrowest team code, so this is the shortest game line, the one that could sit inline

function startersFor(names: string[], live = false) {
  return STARTER_SLOTS.map((slot, i) => {
    const special = [LIVE_STARTER_INDEXES, FINAL_STARTER_INDEXES, SCHEDULED_STARTER_INDEXES];
    let over = {};
    if (live) {
      if (LIVE_STARTER_INDEXES.includes(i)) over = LIVE_STARTER;
      else if (FINAL_STARTER_INDEXES.includes(i)) over = FINAL_STARTER;
      else if (SCHEDULED_STARTER_INDEXES.includes(i)) over = SCHEDULED_STARTER;
      else if (!special.some((list) => list.includes(i))) over = BYE_STARTER;
    }
    return {
      id: 1000 + i + (names === AWAY_STARTER_NAMES ? 100 : 0),
      slot,
      name: names[i],
      position: slot === 'FLEX' ? 'RB' : slot,
      nfl_team: 'KC',
      points: 12.4 + i,
      projected: 11.8 + i,
      onBye: false,
      locked: true,
      ...over, // after the base fields: the live-week states override points, team and opponent
    };
  });
}

function benchFor(offset: number) {
  return Array.from({ length: 4 }).map((_, i) => ({
    id: 3000 + offset + i,
    slot: 'BENCH',
    name: `Bench Player ${offset + i}`,
    position: 'WR',
    nfl_team: 'KC',
    points: 3 + i,
  }));
}

// The league row: a falsy pick'em flag (or the fantasy-only gate paints a
// refusal card), best_ball false, current_week 18, and roster_slots as a
// non-empty key list in commissioner order. `is_commissioner` / `is_public` /
// `join_approval` are League Dashboard fields (#1110): the viewer is the
// league's commissioner, so the commissioner strip mounts and its own
// join-requests read fires (is_public + join_approval both true).
// `transactions_locked` / `trade_deadline_week` / `waiver_type` /
// `waiver_period_hours` / `trade_review_hours` are what
// `shared/lib/commissionerFacts.js` reads for the console's settings facts
// (the dashboard strip states none of them).
export const LEAGUE_ROW = {
  id: LEAGUE_ID,
  name: LEAGUE_NAME,
  season: 2026,
  current_week: CURRENT_WEEK,
  best_ball: false,
  pickem_only: false,
  roster_slots: ROSTER_SLOTS,
  is_commissioner: true,
  is_public: true,
  join_approval: true,
  transactions_locked: false,
  trade_deadline_week: 11,
  waiver_type: 'faab',
  waiver_period_hours: 24,
  trade_review_hours: 24,
};

// The playoff option's regular-season weeks (#3621): week 18 is round 1 of 2 with 17 regular weeks, or the Final with 16.
const PLAYOFF_REGULAR_WEEKS = { semis: 17, final: 16 };

export const TEAMS = [
  { teamId: VIEWER_TEAM_ID, teamName: HOME_TEAM_NAME },
  { teamId: OPP_TEAM_ID, teamName: AWAY_TEAM_NAME },
  { teamId: 103, teamName: 'Windy City Gridiron Goblins' },
  { teamId: 104, teamName: 'Emerald Coast Storm Chasers' },
  { teamId: 105, teamName: 'Kilimanjaro Ridge Wildebeests' },
  { teamId: 106, teamName: 'Patagonia Frostbite Penguins' },
];

// No sync instant: Game Center then renders NO sync line (syncLineText returns
// null), so the title column holds the h1 alone. This matches the condition the
// #921 jsdom case measured ("a week with no sync line"): a rendered sync line is
// wider than the h1's "CENTER" and would widen the title column, pushing the
// picker's first chevron clear of the h1 and hiding the title-column overflow
// the guard is meant to catch.
const SYNCED_AT: string | null = null;

// One list row (matchupFromListRow's snake_case shape). `played` is started, so
// every side's win-probability bar paints, and it carries the longest status
// chip label ("Awaiting final").
function listRow(id: number, week: number, homeId: number, homeName: string, awayId: number, awayName: string) {
  return {
    id,
    season: 2026,
    week,
    final: false,
    status: 'played',
    first_kickoff_at: null,
    synced_at: SYNCED_AT,
    home_team_id: homeId,
    home_team_name: homeName,
    home_score: 112.4,
    home_expected_final: 118.9,
    home_players_remaining: 2,
    away_team_id: awayId,
    away_team_name: awayName,
    away_score: 108.1,
    away_expected_final: 114.2,
    away_players_remaining: 3,
  };
}

// 18 weeks of matchup rows: the viewer's Matchup every week (so the hero always
// renders and a `Wk N` radio exists for every week), plus two extra Matchups in
// week 18 so the "League matchups" grid renders cards. The week segments are
// derived from this list, so a season claiming week 18 with no rows would
// render zero radios.
function matchupList(names?: [string, string], playoff?: 'semis' | 'final') {
  const rows = [];
  for (let week = 1; week <= CURRENT_WEEK; week++) {
    rows.push(listRow(week, week, VIEWER_TEAM_ID, names?.[0] ?? GC_HOME_NAME, OPP_TEAM_ID, names?.[1] ?? GC_AWAY_NAME));
  }
  rows.push(listRow(500, CURRENT_WEEK, 103, TEAMS[2].teamName, 104, TEAMS[3].teamName));
  rows.push(listRow(501, CURRENT_WEEK, 105, TEAMS[4].teamName, 106, TEAMS[5].teamName));
  // With the playoff option every week-18 row is a playoff Matchup (#3621).
  return playoff ? rows.map((row) => (row.week === CURRENT_WEEK ? { ...row, is_playoff: true } : row)) : rows;
}

// The detail body (matchupFromDetailBody's shape): one `played` Matchup at week
// 18, both sides with 22+ char names, starters carrying the league's slot keys
// and empty NFL game ids (so the Supabase path stays silent regardless of a
// developer's local environment).
function matchupDetail(live = false, names?: [string, string], playoff?: 'semis' | 'final') {
  return {
    matchup: {
      id: MATCHUP_ID,
      season: 2026,
      week: CURRENT_WEEK,
      final: false,
      // A live week prices an Expected final that the footers print (a played
      // one hides it, #2008 QA), so the phone-row guard runs on `live`.
      status: live ? 'live' : 'played',
      is_playoff: Boolean(playoff),
      first_kickoff_at: null,
      synced_at: SYNCED_AT,
      home_score: 112.4,
      away_score: 108.1,
    },
    home: {
      teamId: VIEWER_TEAM_ID,
      name: names?.[0] ?? HOME_TEAM_NAME,
      expectedFinal: 118.9,
      playersRemaining: 2,
      starters: startersFor(HOME_STARTER_NAMES, live),
      bench: benchFor(0),
    },
    away: {
      teamId: OPP_TEAM_ID,
      name: names?.[1] ?? AWAY_TEAM_NAME,
      expectedFinal: 114.2,
      playersRemaining: 3,
      starters: startersFor(AWAY_STARTER_NAMES, live),
      bench: benchFor(50),
    },
    viewerTeamId: VIEWER_TEAM_ID,
    viewerWhatIf: null,
    nflGameIds: [],
  };
}

// League rosters, so the score feed's plays attribute to a fantasy Team (Game
// Center reads playerId -> team from here). Two rostered players per side of the
// viewer's Matchup, enough for the feed to render rows.
const ROSTER_PLAYER_IDS = { home: [2001, 2002], away: [2101, 2102] };
function rosters() {
  return [
    {
      teamId: VIEWER_TEAM_ID,
      teamName: GC_HOME_NAME,
      players: ROSTER_PLAYER_IDS.home.map((id, i) => ({ id, name: `Home Scorer ${i + 1}` })),
    },
    {
      teamId: OPP_TEAM_ID,
      teamName: GC_AWAY_NAME,
      players: ROSTER_PLAYER_IDS.away.map((id, i) => ({ id, name: `Away Scorer ${i + 1}` })),
    },
  ];
}

// The live plays the score feed delivers over the socket for week 18. A `played`
// week has plays, and a populated feed renders clipped rows (nowrap + ellipsis
// inside a min-width:0 column); an EMPTY feed instead renders one long idle
// sentence that sizes to its max-content and overflows the 340px rail, which is
// a fixture artifact of an empty feed, not the live state this guard measures.
const SCORE_PLAYS = [
  { playerId: 2001, name: 'Home Scorer 1', type: 'TD', nflTeam: 'KC', pointsDelta: 6 },
  { playerId: 2101, name: 'Away Scorer 1', type: 'FG', nflTeam: 'DAL', pointsDelta: 3 },
  { playerId: 2002, name: 'Home Scorer 2', type: 'TD', nflTeam: 'KC', pointsDelta: 6 },
  { playerId: 2102, name: 'Away Scorer 2', type: 'TD', nflTeam: 'DAL', pointsDelta: 6 },
];

// Standings, so a record and rank print under each Team name (part of the real
// rendered width). `pf`/`pa` are the wire's own field names
// (entities/standings/model/standingsModel.js `teamStandingFromRow`, the ONE
// place a Team's Record and points are computed island-wide); nothing reads
// `pointsFor` off this raw row (Game Center and Matchup Detail read Record
// only, through `recordsByTeamId`, which is wins/losses/ties, not points), so
// this rename is safe for both existing consumers of this fixture.
// The viewer's standings row overrides (#2363): the widest record line, "10-7-1 · 12th in league".
type ViewerRecord = { wins: number; losses: number; ties: number; rank: number };

function standings(viewerRecord?: ViewerRecord) {
  return {
    standings: TEAMS.map((t, i) => ({
      teamId: t.teamId,
      teamName: t.teamName,
      rank: i + 1,
      wins: 10 - i,
      losses: i,
      ties: 0,
      ...(t.teamId === VIEWER_TEAM_ID ? viewerRecord : {}),
      pf: 1500 - i * 20,
      pa: 1200 + i * 15,
    })),
  };
}

// Draft grades (League Dashboard's `my-team-summary` hero tile,
// `GET /api/league/:id/draft-grades`). One row per Team,
// ranked best-first as the real endpoint sends it; the viewer sits mid-pack.
function draftGrades() {
  const grades = ['A', 'B', 'C', 'C', 'D', 'F'];
  return {
    computedAt: '2026-09-01T00:00:00.000Z',
    rosterValueAvailable: false,
    grades: TEAMS.map((t, i) => ({
      teamId: t.teamId,
      name: t.teamName,
      grade: grades[i] ?? 'C',
      rank: i + 1,
      adpNet: 120 - i * 30,
      rosterValue: null,
      steal: null,
      reach: null,
      pricedPicks: 9,
    })),
  };
}

// The viewer's weekly Lineup (`GET /api/team/lineup?leagueId=<id>&week=<week>`,
// server/services/lineup.service.js `getLineup`). Shaped from what that
// function actually returns (its own `entries: annotateLineupEntries(...)`
// assembly, read directly off the service, not off the entity model's
// docblock or a hand-built object - the #1097 sweep's binding ruling on this
// ticket, since `opponent` is a real, currently-sent field, #1132/#1136): one
// entry per required starting slot, full roster_slots, no bench/IR rows (the
// widget's Starters section only needs enough starters to render a non-empty
// list; the hero card's height is equalized by the page's own CSS grid
// stretch, not by this fixture's row count).
function lineupForViewer() {
  return {
    leagueId: LEAGUE_ID,
    teamId: VIEWER_TEAM_ID,
    season: 2026,
    week: CURRENT_WEEK,
    currentWeek: CURRENT_WEEK,
    rosterSlots: ROSTER_SLOTS,
    benchSlots: 5,
    irSlots: 1,
    entries: startersFor(HOME_STARTER_NAMES).map((starter, i) => ({
      id: starter.id,
      name: starter.name,
      position: starter.position,
      nfl_team: starter.nfl_team,
      injury_status: null,
      slot: STARTER_SLOTS[i],
      ir_attested: false,
      projected_points: starter.projected,
      bye_week: null,
      locked: false,
      onBye: false,
      valid_stash: false,
      opponent: 'DAL',
    })),
  };
}

// Recent activity (`GET /api/league/:id/transactions`, League Dashboard's
// `recent-activity` card): a bare array of raw transaction rows
// (entities/activity/model/activityModel.js `activityFromRow`'s own input
// shape), newest first. Eight rows: more than the fixture's six teams. The card
// rides the rail beside the standings, where the page caps it at the team count
// (up to 12); the rail-height guard (league-dashboard-layout.spec.ts) is what
// proves that cap holds against a feed longer than the six teams.
// twelveTeamDashboardFixtures.ts serves twelve rows for its twelve-team league.
function transactions() {
  const types = ['add', 'drop'];
  return Array.from({ length: 8 }, (_, i) => ({
    id: 9001 - i,
    type: types[i % 2],
    team_name: TEAMS[i % 2].teamName,
    player_name: i % 2 === 0 ? `Waiver Wire Wonder ${i + 1}` : `Bench Warmer ${i + 1}`,
    created_at: new Date(Date.UTC(2026, 8, 8, 20 - i, 0, 0)).toISOString(),
  }));
}

// The pending join-request queue (`GET /api/league/:id/join-requests`,
// CommissionerStrip's own read): a bare array, one entry so the strip's Badge
// renders. Real shape unimportant here (the strip states only the COUNT).
function joinRequestRows() {
  return [{ id: 1 }];
}

// The viewer's own roster (`GET /api/team/roster?leagueId=<id>`): a bare array,
// empty. The League Dashboard no longer reads it (quick-actions' Set Lineup
// recommendation reads `/api/team/lineup` above, #1981); it stays answered for
// any page that still reads the roster, rather than falling to the 500.
function rosterRows() {
  return [];
}

/**
 * The one catch-all `/api/**` route. Answers the fourteen endpoints Game
 * Center, Matchup Detail and the League Dashboard read (see the module
 * docblock) and 500s on anything unrecognised.
 */
async function fulfilApi(
  route: Route,
  {
    liveStarters = false, teamNames, viewerRecord, playoff,
  }: {
    liveStarters?: boolean; teamNames?: [string, string]; viewerRecord?: ViewerRecord; playoff?: 'semis' | 'final';
  } = {},
) {
  const request = route.request();
  const { pathname } = new URL(request.url());
  const method = request.method();

  if (method === 'GET' && pathname === '/api/user') {
    return json(route, 200, { id: USER_ID, username: 'layout-guard-viewer' });
  }
  if (method === 'GET' && pathname === '/api/notifications') {
    return json(route, 200, { notifications: [], unread: 0 });
  }
  if (method === 'GET' && pathname === '/api/notifications/prefs') {
    return json(route, 200, { prefs: {} });
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}`) {
    const league = playoff ? { ...LEAGUE_ROW, regular_season_weeks: PLAYOFF_REGULAR_WEEKS[playoff], playoff_teams: 4 } : LEAGUE_ROW;
    return json(route, 200, { league, teams: TEAMS, viewerTeamId: VIEWER_TEAM_ID });
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/matchups`) {
    return json(route, 200, matchupList(teamNames, playoff));
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/matchups/${MATCHUP_ID}`) {
    return json(route, 200, matchupDetail(liveStarters, teamNames, playoff));
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/rosters`) {
    return json(route, 200, rosters());
  }
  if (method === 'GET' && pathname === `/api/scoring/league/${LEAGUE_ID}/standings`) {
    return json(route, 200, standings(viewerRecord));
  }
  if (method === 'GET' && pathname === '/api/team/hindsight') {
    return json(route, 200, { pointsLeftOnBench: 0 });
  }
  // League Dashboard reads (#1110): draft grades, the viewer's lineup, recent
  // activity and the commissioner strip's join-request queue.
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/draft-grades`) {
    return json(route, 200, draftGrades());
  }
  if (method === 'GET' && pathname === '/api/team/lineup') {
    return json(route, 200, lineupForViewer());
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/transactions`) {
    return json(route, 200, transactions());
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/join-requests`) {
    return json(route, 200, joinRequestRows());
  }
  if (method === 'GET' && pathname === '/api/team/roster') {
    return json(route, 200, rosterRows());
  }
  // The Play-select dashboard's own reads (#2330): nothing needs the viewer, no recap or ranking yet, no
  // pick'em, no chat history. A 404 is each read's own "nothing yet" answer, never the harness 500.
  if (method === 'GET' && pathname === '/api/user/action-items') {
    return json(route, 200, { generatedAt: new Date().toISOString(), counts: { total: 0, dueToday: 0 }, partial: [], items: [] });
  }
  if (method === 'GET' && pathname === `/api/pickem/league/${LEAGUE_ID}/settings`) {
    return json(route, 200, { enabled: false });
  }
  if (method === 'GET' && pathname === '/api/team/lineup/advice') {
    return json(route, 200, { suggestions: [], movePlan: [] });
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/chat`) {
    return json(route, 200, []);
  }
  if (method === 'GET' && pathname === `/api/league/${LEAGUE_ID}/chat/unread`) {
    return json(route, 200, { unread: 0 });
  }
  if (
    method === 'GET'
    && (pathname === `/api/scoring/league/${LEAGUE_ID}/recap` || pathname === `/api/scoring/league/${LEAGUE_ID}/power-rankings`)
  ) {
    return json(route, 404, { error: 'nothing yet' });
  }

  return json(route, 500, { error: `unexpected mocked request: ${method} ${pathname}` });
}

/**
 * The app's own test socket factory hook (`window.__ENDZONE_TEST_SOCKET_FACTORY__`,
 * see src/api/socket.js). Both pages create a score-feed socket on mount; with
 * no factory installed it opens a real connection to the page's own origin,
 * which the `/api/**` route does not intercept. The fake needs five members
 * only: `emit`, `on`, `disconnect`, and `io.on` / `io.off`.
 */
async function installSocketStub(page: Page) {
  await page.addInitScript((plays) => {
    (window as unknown as { __ENDZONE_TEST_SOCKET_FACTORY__: unknown }).__ENDZONE_TEST_SOCKET_FACTORY__ =
      () => {
        const handlers: Record<string, Array<(payload?: unknown) => void>> = {};
        const socket = {
          emit() {},
          on(event: string, cb: (payload?: unknown) => void) {
            (handlers[event] = handlers[event] || []).push(cb);
          },
          disconnect() {},
          io: { on() {}, off() {} },
        };
        // Deliver one score pass on the next tick, after the subscriber has
        // registered its `scores:updated` handler, so the Scoring feed renders
        // live rows for week 18 (scored is empty, so no scoreboard total moves).
        setTimeout(() => {
          (handlers['scores:updated'] || []).forEach((cb) => cb({ week: 18, scored: [], plays }));
        }, 0);
        return socket;
      };
  }, SCORE_PLAYS);
}

/**
 * The Scoreboard view is remembered per viewer in localStorage under a key that
 * carries the viewer id (`user:<id>`), with an `anon` fallback for before the
 * user id lands. The key changes mid-load when the user id arrives, so seeding
 * only one flips the view after first paint; seed BOTH.
 */
async function seedScoreboardView(page: Page) {
  await page.addInitScript((userId) => {
    try {
      localStorage.setItem('endzone.matchupView.anon', 'scoreboard');
      localStorage.setItem(`endzone.matchupView.user:${userId}`, 'scoreboard');
    } catch {
      // A browser blocking storage: the view falls back to Standard, and the
      // Scoreboard pass would then fail its readiness wait rather than measure
      // the wrong view silently.
    }
  }, USER_ID);
}

/**
 * Installs the API route and the socket stub on `page`. Pass `view: 'scoreboard'`
 * to also seed the Matchup view memory so Matchup Detail opens in the Scoreboard
 * view. Pass `liveStarters: true` for a live Matchup with two starters per side
 * in progress, flagged and carrying a game clock (the phone-row guard, #2008). Pass
 * `teamNames: [viewer, opponent]` to override both sides' names in the viewer's Matchup (#2363). Pass
 * `viewerRecord` to override the viewer's standings row (record and rank). Pass `playoff: 'semis'` or `'final'` to make
 * week 18 a playoff week of four teams (#3621): the League row names 17 or 16 regular-season weeks, and every week-18
 * Matchup is a playoff Matchup. Must be called before the first `page.goto`.
 */
export async function setupLayoutGuard(
  page: Page,
  {
    view, liveStarters = false, teamNames, viewerRecord, playoff,
  }: {
    view?: 'standard' | 'scoreboard'; liveStarters?: boolean; teamNames?: [string, string]; viewerRecord?: ViewerRecord; playoff?: 'semis' | 'final';
  } = {},
) {
  await installSocketStub(page);
  if (view === 'scoreboard') await seedScoreboardView(page);
  await page.route('**/api/**', (route) => fulfilApi(route, {
    liveStarters, teamNames, viewerRecord, playoff,
  }));
}
