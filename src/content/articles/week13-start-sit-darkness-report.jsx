import React from 'react';
import { Box } from '@mui/material';
import {
  Lead, P, H2, H3, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Note, Chip } from '../../components/public/kit/ArticleBits';
import {
  GameCard, InjuryGroup, JumpGrid, MatchupGrid, RailList, RulingCard, SlateBoard, TierBoard, WindowChecklist,
} from './darkness-report-parts';

// Body only: the frontmatter lives in week13-start-sit-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the board, cards and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.
//
// Reading key (also printed in the article): FPA rank: 1 = most points allowed (good matchup for the
// opposing position), 32 = fewest (tough). Weeks 1 to 12. Times are Eastern. Verdicts come from docs/editorial/week13-rulings.md.

function HeroBanner() {
  // Rain: 44 streaks on a fixed formula, so the sky draws the same on every render.
  const drops = Array.from({ length: 44 }, (_, i) => i);
  // Lamps left to right: verdict colour, label and halo gradient id.
  const lamps = [
    { x: 310, color: '#3ddc97', label: 'START', halo: 'wk13ss-halo-start' },
    { x: 400, color: '#7eaaff', label: 'FLEX', halo: 'wk13ss-halo-flex' },
    { x: 490, color: '#ff6b6b', label: 'SIT', halo: 'wk13ss-halo-sit' },
  ];
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk13ss-hero-title wk13ss-hero-desc"
    >
      <title id="wk13ss-hero-title">Week 13 Start/Sit: The Darkness Report</title>
      <desc id="wk13ss-hero-desc">
        A rainy December night over wet turf, with diagonal rain falling across the whole picture. A steel
        gantry crosses the top with three signal lamps hanging from it: green on the left, blue in the middle
        and red on the right, each labeled START, FLEX or SIT and reflected on the wet turf below. The headline
        Week 13 Start/Sit sits in a dark panel across the bottom.
      </desc>
      <defs>
        <linearGradient id="wk13ss-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05070d" />
          <stop offset="1" stopColor="#0f1830" />
        </linearGradient>
        <linearGradient id="wk13ss-turf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f3a2a" />
          <stop offset="1" stopColor="#06150d" />
        </linearGradient>
        {lamps.map((l) => (
          <radialGradient key={l.halo} id={l.halo}>
            <stop offset="0" stopColor={l.color} stopOpacity="0.6" />
            <stop offset="1" stopColor={l.color} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      <rect width="800" height="300" fill="url(#wk13ss-sky)" />
      <rect x="0" y="196" width="800" height="104" fill="url(#wk13ss-turf)" />
      <line x1="0" y1="196" x2="800" y2="196" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="1" />
      {drops.map((i) => {
        const x = (i * 53) % 800;
        const y = (i * 37) % 200;
        return (
          <line
            key={i}
            x1={x}
            y1={y}
            x2={x - 4}
            y2={y + 14}
            stroke="#dbe7ff"
            strokeOpacity={((i * 17) % 21 + 15) / 100}
            strokeWidth="1.2"
          />
        );
      })}
      <line x1="230" y1="52" x2="570" y2="52" stroke="#3b4a66" strokeWidth="6" strokeLinecap="round" />
      <line x1="230" y1="52" x2="230" y2="196" stroke="#3b4a66" strokeWidth="5" />
      <line x1="570" y1="52" x2="570" y2="196" stroke="#3b4a66" strokeWidth="5" />
      {lamps.map((l) => (
        <g key={l.label}>
          <circle cx={l.x} cy={112} r={58} fill={`url(#${l.halo})`} />
          <line x1={l.x} y1={52} x2={l.x} y2={78} stroke="#3b4a66" strokeWidth="3" />
          <circle cx={l.x} cy={112} r={34} fill="#0b1220" stroke="#3b4a66" strokeWidth="3" />
          <circle cx={l.x} cy={112} r={24} fill={l.color} />
          <ellipse cx={l.x} cy={208} rx={36} ry={5} fill={l.color} fillOpacity="0.28" />
          <text
            x={l.x}
            y={168}
            textAnchor="middle"
            fill={l.color}
            fontFamily="system-ui, sans-serif"
            fontWeight="800"
            fontSize="14"
            letterSpacing="3"
          >
            {l.label}
          </text>
        </g>
      ))}
      <ellipse cx="58" cy="236" rx="14" ry="1.6" fill="#dbe7ff" fillOpacity="0.2" />
      <ellipse cx="34" cy="268" rx="10" ry="1.4" fill="#dbe7ff" fillOpacity="0.2" />
      <ellipse cx="744" cy="244" rx="14" ry="1.6" fill="#dbe7ff" fillOpacity="0.2" />
      <ellipse cx="770" cy="276" rx="10" ry="1.4" fill="#dbe7ff" fillOpacity="0.2" />
      <text
        x="400"
        y="30"
        textAnchor="middle"
        fill="#8badc9"
        fontFamily="system-ui, sans-serif"
        fontWeight="700"
        fontSize="12"
        letterSpacing="4"
      >
        THE DARKNESS REPORT
      </text>
      <rect x="110" y="224" width="580" height="64" rx="14" fill="#030814" fillOpacity="0.84" stroke="#7eaaff" strokeOpacity="0.25" />
      <text
        x="400"
        y="252"
        textAnchor="middle"
        fill="#ffffff"
        fontFamily="system-ui, sans-serif"
        fontWeight="850"
        fontSize="24"
        letterSpacing="1"
      >
        WEEK 13 START/SIT
      </text>
      <text
        x="400"
        y="275"
        textAnchor="middle"
        fill="#8badc9"
        fontFamily="system-ui, sans-serif"
        fontWeight="600"
        fontSize="12"
        letterSpacing="2"
      >
        WEEK 13 | THURSDAY TO MONDAY | 14 GAMES
      </text>
    </Box>
  );
}

// Generated from docs/editorial/week13-rulings.md and the week's dump. Games are in kickoff order.
// Game call items are [name, position, why, rank, flag]. flag is a Darkness Ruling id (C4).
// Injury board rows are [name, position, team, status, pivot, tone, ruling].
// D/ST rows are [d/st, opponent, opp implied, verdict, why].
const GAMES = [
  {
    id: 'kc-lar',
    slot: 'thu',
    title: 'Chiefs at Rams',
    kick: 'Thu 8:15p',
    when: 'Thursday Night · 8:15p ET',
    away: 'KC',
    home: 'LAR',
    awayPts: 22,
    homePts: 20.5,
    line: 'KC -1.5',
    total: 42.5,
    weather: 'Dome',
    rain: false,
    read: 'Kansas City is a 1.5-point favorite over the Rams in a 42.5 total, implied for 22, and the Rams for 20.5. Patrick Mahomes (QB10) is a start with full practice and no game status for Thursday, though the Rams allow the 8th-fewest QB points. Travis Kelce (TE3) is a start with 25.4 and 11.1 the last two, on 7 targets each. Kenneth Walker III (RB13) is a flex with full practice and no game status, in line for his first game since Week 9. Emmett Johnson (RB12) is a flex with 35.1, 24.3 and 19.6 in the last three with Walker out. Kyren Williams (RB15) is a flex. He was limited Wednesday (toe) with no game status. Blake Corum (RB14) is a flex with 32 carries for 28.5 last week, though Kansas City allows the 3rd-fewest RB points. Rashee Rice (WR27) is a flex with 72% of the snaps last week. Puka Nacua is out, on IR after surgery on his right knee. Davante Adams is out, on IR (hamstring).',
    fpa: 'KC offense vs LAR D: QB 25, RB 32, WR 30, TE 27 · LAR offense vs KC D: QB 30, RB 30, WR 31, TE 8',
    start: [
      ['Patrick Mahomes', 'QB', 'Full practice with no game status for Thursday; 19.0 a game, 35.4 and 25.0 before 7.2 last week, though the Rams allow the 8th-fewest QB points.', 'QB10', 'C10'],
      ['Travis Kelce', 'TE', 'Full practice with no game status; 25.4 and 11.1 the last two on 7 targets each, though the Rams allow the 6th-fewest TE points.', 'TE3', 'C125'],
    ],
    flex: [
      ['Emmett Johnson', 'RB', '35.1, 24.3 and 19.6 on 22, 23 and 17 carries the last three with Kenneth Walker III out, but Walker has no game status for Thursday and the Rams allow the fewest RB points.', 'RB12', 'C46'],
      ['Kenneth Walker III', 'RB', 'Full practice with no game status, in line for his first game since Week 9; 24.5 a game on 19.9 carries, though the Rams allow the fewest RB points and Johnson took 96% of the snaps last week.', 'RB13', 'C47'],
      ['Blake Corum', 'RB', '32 carries on 74% of the snaps for 28.5 last week, though Kansas City allows the 3rd-fewest RB points.', 'RB14', 'C48'],
      ['Kyren Williams', 'RB', 'Limited Wednesday (toe) with no game status; 12 carries and 5 targets on 49% of the snaps for 16.5 last week, 16.5 a game.', 'RB15', 'C49'],
      ['Rashee Rice', 'WR', 'Full practice with no game status; 72% of the snaps last week, his highest share in his last four games, though 3.9 on 5 targets, and the Rams allow the 3rd-fewest WR points.', 'WR27', 'C94'],
    ],
    watch: [],
    sit: [
      ['Matthew Stafford', 'QB', '3.6 last week without Puka Nacua and Davante Adams, both on IR; Kansas City allows the 3rd-fewest QB points.', null, 'C19'],
      ['Konata Mumpfield', 'WR', 'First on the Rams\' depth chart with Puka Nacua and Davante Adams on IR; 5 targets on 90% of the snaps for 10.9 last week.', null, 'C105'],
      ['Xavier Worthy', 'WR', '0.0 in two of his last three games.', null, 'C106'],
      ['Josh Downs', 'WR', '4 targets on 30% of the snaps last week.', null, 'C106'],
      ['Puka Nacua', 'WR', 'OUT. On IR after surgery on his right knee; the engine still projects 20.7.', null, 'C115'],
      ['Davante Adams', 'WR', 'OUT. On IR (hamstring), and his practice window was not expected to open this week; the engine still projects 13.5.', null, 'C116'],
      ['Tyler Higbee', 'TE', '3 targets on 51% of the snaps last week, though Kansas City allows the 8th-most TE points.', null, 'C142'],
    ],
    also: null,
  },
  {
    id: 'cin-cle',
    slot: 'one',
    title: 'Bengals at Browns',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'CIN',
    home: 'CLE',
    awayPts: 24.5,
    homePts: 18,
    line: 'CIN -6.5',
    total: 42.5,
    weather: '56F, wind 8, 78% light rain',
    rain: true,
    read: 'Cincinnati is a 6.5-point favorite over Cleveland in a 42.5 total, implied for 24.5, and Cleveland for 18. The forecast shows 78% light rain at 56F. Joe Burrow (QB1) is a start with 24.7 a game, though Cleveland allows the 9th-fewest QB points. He was limited Wednesday (ankle) after 8 carries last week. Ja\'Marr Chase (WR4) is a start with 8.1 and 2.5 the last two on 9 and 5 targets. Harold Fannin Jr. (TE4) is a start if active. He has a concussion and did not practice Wednesday. Chase Brown (RB20) is a flex with 8.6 and 4.0 the last two on 59% of the snaps. KC Concepcion (WR29) is a flex, limited Wednesday (hamstring), with 8 targets in each of his last two games. Tee Higgins (WR17) is a flex if active. He did not practice Wednesday (hamstring) after missing Week 12. Deshaun Watson is out, placed on IR Tuesday (knee). Shedeur Sanders is a sit. He is the starter with Watson on IR, and Cleveland is implied for 18.0.',
    fpa: 'CIN offense vs CLE D: QB 24, RB 24, WR 24, TE 10 · CLE offense vs CIN D: QB 14, RB 23, WR 17, TE 12',
    start: [
      ['Joe Burrow', 'QB', 'Limited Wednesday (ankle) after 8 carries last week; 24.7 a game, and Cincinnati is implied for 24.5 as a 6.5-point favorite, though Cleveland allows the 9th-fewest QB points and light rain is likely.', 'QB1', 'C1'],
      ['Ja\'Marr Chase', 'WR', '8.1 and 2.5 the last two after 31.5 and 34.1, on 9 and 5 targets; 27% target share, and Tee Higgins did not practice Wednesday.', 'WR4', 'C71'],
    ],
    flex: [
      ['Chase Brown', 'RB', '5.8 targets a game and Cincinnati is implied for 24.5, though 8.6 and 4.0 the last two on 59% of the snaps.', 'RB20', 'C54'],
      ['KC Concepcion', 'WR', '8 targets in each of his last two games, and 18.8 in Shedeur Sanders\'s one start; limited Wednesday (hamstring).', 'WR29', 'C96'],
    ],
    watch: [
      ['Tee Higgins', 'WR', 'FLEX if active. Did not practice Wednesday (hamstring) after missing Week 12; 18.4 a game.', 'WR17', 'C84'],
      ['Harold Fannin Jr.', 'TE', 'START if active. Has a concussion and did not practice Wednesday; 7 targets on 85% of the snaps for 10.9 last week, 11.8 a game.', 'TE4', 'C126'],
    ],
    sit: [
      ['Shedeur Sanders', 'QB', 'The starter with Deshaun Watson on IR; 22.7 on 10 carries in his one start, in Week 9, but Cleveland is implied for 18.0 and Harold Fannin Jr. has a concussion.', null, 'C23'],
      ['Deshaun Watson', 'QB', 'OUT. Placed on IR Tuesday (knee); the engine still projects 15.2.', null, 'C31'],
      ['Samaje Perine', 'RB', '14 carries on 49% of the snaps for 6.4 last week.', null, 'C54'],
      ['Quinshon Judkins', 'RB', '12 carries on 42% of the snaps last week; Cincinnati allows the 10th-fewest RB points, and Cleveland is implied for 18.0.', null, 'C62'],
      ['Dylan Sampson', 'RB', '3 carries and 5 targets on 58% of the snaps last week.', null, 'C62'],
      ['Andrei Iosivas', 'WR', '3 targets on 61% of the snaps for 7.1 last week with Higgins out.', null, 'C84'],
      ['Jerry Jeudy', 'WR', '18.0 last week on 8 targets, but 6.6 a game; limited Wednesday (hip).', null, 'C109'],
      ['Denzel Boston', 'WR', 'Did not practice Wednesday (quadriceps) and has not played since Week 10.', null, 'C109'],
      ['Blake Whiteheart', 'TE', '1 target in each of his last three games; no start even if Fannin sits.', null, 'C126'],
      ['Mike Gesicki', 'TE', '2 targets on 31% of the snaps last week.', null, 'C137'],
    ],
    also: 'Carson Schwesinger is on the IDP board.',
  },
  {
    id: 'det-atl',
    slot: 'one',
    title: 'Lions at Falcons',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'DET',
    home: 'ATL',
    awayPts: 29.5,
    homePts: 25,
    line: 'DET -4.5',
    total: 54.5,
    weather: 'Retractable roof; 68F, wind 10 and an 88% chance of showers and thunderstorms outside',
    rain: false,
    read: 'Detroit is a 4.5-point favorite over Atlanta in a 54.5 total, implied for 29.5, and Atlanta for 25. Jared Goff (QB3) is a start with 18.5 a game, and Atlanta allows the 8th-most QB points. Jahmyr Gibbs (RB1) is a start with 48.2 last week and 29.9 a game on 22.1 carries. Amon-Ra St. Brown (WR2) is a start with 10 targets for 21.6 last week. Bijan Robinson (RB3) is a start with 27 carries on 82% of the snaps for 26.3 last week. Drake London (WR8) is a start with 12 and 10 targets the last two, and Detroit allows the 9th-most WR points. Kyle Pitts Sr. (TE9) is a start, and Detroit allows the 2nd-most TE points, though he averages 7.6 a game. Sam LaPorta (TE6) is a start with 14.4 last week on 94% of the snaps. Jameson Williams (WR12) is a flex with 9 targets on 93% of the snaps last week. Atlanta has a retractable roof, so the 88% showers and thunderstorms forecast matters only if the roof is open.',
    fpa: 'DET offense vs ATL D: QB 8, RB 4, WR 8, TE 14 · ATL offense vs DET D: QB 2, RB 17, WR 9, TE 2',
    start: [
      ['Jared Goff', 'QB', 'Detroit implied for 29.5, the highest on the slate, in a 54.5 total, and Atlanta allows the 8th-most QB points; 18.5 a game.', 'QB3', 'C3'],
      ['Jahmyr Gibbs', 'RB', '48.2 last week, 29.9 a game on 22.1 carries; Detroit implied for 29.5, the highest on the slate, and Atlanta allows the 4th-most RB points.', 'RB1', 'C35'],
      ['Bijan Robinson', 'RB', '27 carries on 82% of the snaps for 26.3 last week, 20.4 a game; Atlanta implied for 25.0 in a 54.5 total, and Wednesday\'s limited practice was a rest day.', 'RB3', 'C37'],
      ['Amon-Ra St. Brown', 'WR', '10 targets for 21.6 last week, 30% target share; Detroit implied for 29.5, and Atlanta allows the 8th-most WR points.', 'WR2', 'C69'],
      ['Drake London', 'WR', '12 and 10 targets the last two for 16.9 and 16.8, 30% target share; Detroit allows the 9th-most WR points in a 54.5 total.', 'WR8', 'C75'],
      ['Sam LaPorta', 'TE', '14.4 last week on 94% of the snaps; Detroit implied for 29.5, and Atlanta allows the 14th-most TE points.', 'TE6', 'C128'],
      ['Kyle Pitts Sr.', 'TE', 'Detroit allows the 2nd-most TE points in a 54.5 total; 5 targets in each of his last four games, though 7.6 a game.', 'TE9', 'C131'],
    ],
    flex: [
      ['Jameson Williams', 'WR', '9 targets on 93% of the snaps last week, 19.3 and 14.0 the last two; Detroit implied for 29.5.', 'WR12', 'C79'],
    ],
    watch: [],
    sit: [
      ['Michael Penix Jr.', 'QB', 'Detroit allows the 2nd-most QB points and Atlanta is implied for 25.0, but 6.7 last week and 12.8 a game.', null, 'C18'],
    ],
    also: null,
  },
  {
    id: 'gb-no',
    slot: 'one',
    title: 'Packers at Saints',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'GB',
    home: 'NO',
    awayPts: 24.5,
    homePts: 19,
    line: 'GB -5.5',
    total: 43.5,
    weather: 'Dome',
    rain: false,
    read: 'Green Bay is a 5.5-point favorite over New Orleans in a 43.5 total, implied for 24.5, and New Orleans for 19. Tucker Kraft (TE11) is a start on 98% of the snaps last week, and New Orleans allows the 6th-most TE points, though 1.9, 2.9 and 3.4 his last three. The Green Bay Packers (DST8) defense is a start at 8.5 a game, with Spencer Rattler in line to start. Chris Olave (WR6) is a start with 15 and 11 targets the last two, and Green Bay allows the 7th-most WR points. Travis Etienne Jr. (RB23) is a flex with 15 carries and 5 targets for 11.9 last week. Christian Watson (WR14) is a flex if active, limited Wednesday (concussion, rib), with 16.5 last week on 4 targets. Matthew Golden (WR15) is a flex, limited Wednesday (ankle), with a 27% target share and 16.4 a game. Josh Jacobs (RB18) is a flex if active. He was limited Wednesday (finger) and has not played since Week 9. Tyler Shough is out. He is listed as out in our data and did not practice Wednesday (shoulder).',
    fpa: 'GB offense vs NO D: QB 15, RB 3, WR 26, TE 6 · NO offense vs GB D: QB 28, RB 2, WR 7, TE 28',
    start: [
      ['Chris Olave', 'WR', '15 and 11 targets the last two for 19.2 and 19.9; Green Bay allows the 7th-most WR points, though Spencer Rattler is in line to start.', 'WR6', 'C73'],
      ['Tucker Kraft', 'TE', '98% of the snaps last week, and New Orleans allows the 6th-most TE points, though 1.9, 2.9 and 3.4 his last three; TE11.', 'TE11', 'C133'],
      ['Green Bay Packers', 'DEF', 'New Orleans is implied for 19.0 with Spencer Rattler in line to start; 8.5 a game.', 'DST8', 'C157'],
    ],
    flex: [
      ['Travis Etienne Jr.', 'RB', 'Green Bay allows the 2nd-most RB points; 15 carries and 5 targets for 11.9 last week, though on 39% of the snaps.', 'RB23', 'C57'],
      ['Matthew Golden', 'WR', 'Limited Wednesday (ankle); 27% target share and 16.4 a game, though 4.9 last week on 5 targets.', 'WR15', 'C82'],
    ],
    watch: [
      ['Josh Jacobs', 'RB', 'FLEX if active. Limited Wednesday (finger) and has not played since Week 9, when he had 4 carries; New Orleans allows the 3rd-most RB points.', 'RB18', 'C52'],
      ['Christian Watson', 'WR', 'FLEX if active. Limited Wednesday (concussion, rib); 16.5 last week on 4 targets and 57% of the snaps, 18.2 a game.', 'WR14', 'C81'],
    ],
    sit: [
      ['Jordan Love', 'QB', '10.8 and 8.6 his last two, and Christian Watson and Matthew Golden were both limited Wednesday; 18.7 a game, and Green Bay is implied for 24.5 in a dome; QB13.', 'QB13', 'C13'],
      ['Spencer Rattler', 'QB', 'Second on the depth chart with Tyler Shough listed as out in our data; 10% of the snaps last week, and New Orleans is implied for 19.0.', null, 'C24'],
      ['Tyler Shough', 'QB', 'OUT. Listed as out in our data and did not practice Wednesday (shoulder); his coach said he is uncertain to return this season; the engine still projects 15.1.', null, 'C32'],
      ['Kaleb Johnson', 'RB', '8 carries on 52% of the snaps for 4.2 last week; the lead back only if Jacobs sits.', null, 'C52'],
      ['Alvin Kamara', 'RB', 'No carries and 2 targets on 20% of the snaps last week.', null, 'C57'],
      ['Savion Williams', 'WR', '3 targets on 76% of the snaps last week, third among Green Bay receivers.', null, 'C81'],
      ['Devaughn Vele', 'WR', '7 and 8 targets the last two on 89% and 90% of the snaps, but Spencer Rattler is in line to start; WR31.', 'WR31', 'C98'],
      ['Jordyn Tyson', 'WR', '7 targets on 82% of the snaps last week, for 6.8.', null, 'C98'],
      ['Juwan Johnson', 'TE', 'Limited Wednesday (hamstring, wrist) after missing Week 12.', null, 'C143'],
    ],
    also: 'Evan Williams is on the IDP board.',
  },
  {
    id: 'jax-chi',
    slot: 'one',
    title: 'Jaguars at Bears',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'JAX',
    home: 'CHI',
    awayPts: 21.25,
    homePts: 24.25,
    line: 'CHI -3',
    total: 45.5,
    weather: '52F, wind 15, 96% rain',
    rain: true,
    read: 'Chicago is a 3-point favorite over Jacksonville in a 45.5 total, implied for 24.25, and Jacksonville for 21.25. Trevor Lawrence (QB8) is a start with 18.5 a game, and Chicago allows the 13th-most QB points. Caleb Williams (QB9) is a start with 25.3 last week and 18.7 a game, though Jacksonville allows the 10th-fewest QB points. The forecast is 96% rain and 15 mph wind at 52F. Bhayshul Tuten (RB24) is a flex if active. He did not practice Wednesday (ankle, foot) after missing Week 12. Parker Washington (WR16) is a flex if active. He did not practice Wednesday (shoulder) after missing Week 12. Jakobi Meyers (WR25) is a flex, limited Wednesday (ankle), with 10 and 8 targets the last two. D\'Andre Swift (RB11) is a flex with 29.2 last week on 9 carries and 8 targets. Rome Odunze (WR21) is a flex with 26.7 last week on 9 targets. Luther Burden III (WR23) is a flex with 7 targets on 80% of the snaps last week. Colston Loveland is out. He is listed as out in our data and did not practice Wednesday (knee).',
    fpa: 'JAX offense vs CHI D: QB 13, RB 13, WR 21, TE 25 · CHI offense vs JAX D: QB 23, RB 31, WR 14, TE 29',
    start: [
      ['Trevor Lawrence', 'QB', '18.5 a game and Chicago allows the 13th-most QB points, though rain and 15 mph wind are forecast and Parker Washington did not practice Wednesday.', 'QB8', 'C8'],
      ['Caleb Williams', 'QB', '25.3 last week, 18.7 a game on 4.8 carries; Chicago implied for 24.25, though Jacksonville allows the 10th-fewest QB points and rain is forecast.', 'QB9', 'C9'],
    ],
    flex: [
      ['D\'Andre Swift', 'RB', '29.2 last week on 9 carries and 8 targets, but on 49% of the snaps, and Jacksonville allows the 2nd-fewest RB points; Chicago implied for 24.25.', 'RB11', 'C45'],
      ['Rome Odunze', 'WR', '26.7 last week on 9 targets and 99% of the snaps; Chicago implied for 24.25, though rain and 15 mph wind are forecast.', 'WR21', 'C88'],
      ['Luther Burden III', 'WR', '7 targets on 80% of the snaps last week, his highest share in his last four games; 13.5 a game, though 3.3 and 7.5 the last two.', 'WR23', 'C90'],
      ['Jakobi Meyers', 'WR', '10 and 8 targets the last two for 12.5 and 12.0; limited Wednesday (ankle), and Parker Washington did not practice.', 'WR25', 'C92'],
    ],
    watch: [
      ['Bhayshul Tuten', 'RB', 'FLEX if active. Did not practice Wednesday (ankle, foot) after missing Week 12, and his coach expects to know more by Friday; 15.8 carries a game.', 'RB24', 'C58'],
      ['Parker Washington', 'WR', 'FLEX if active. Did not practice Wednesday (shoulder) after missing Week 12; 17 targets for 18.3 in his last game, 26% target share.', 'WR16', 'C83'],
    ],
    sit: [
      ['Kyle Monangai', 'RB', '8 carries on 36% of the snaps for 15.9 last week; behind Swift.', null, 'C45'],
      ['Chris Rodriguez Jr.', 'RB', '21.8 on 12 carries and 44% of the snaps last week with Tuten out; a flex only if Tuten sits again.', null, 'C58'],
      ['Josh Cameron', 'WR', '6 targets on 68% of the snaps for 10.8 last week with Washington out.', null, 'C83'],
      ['Brenton Strange', 'TE', 'Did not practice Wednesday (concussion).', null, 'C140'],
      ['Colston Loveland', 'TE', 'OUT. Listed as out in our data and did not practice Wednesday (knee); the engine still projects 8.2.', null, 'C149'],
    ],
    also: null,
  },
  {
    id: 'lac-tb',
    slot: 'one',
    title: 'Chargers at Buccaneers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'LAC',
    home: 'TB',
    awayPts: 17,
    homePts: 23.5,
    line: 'TB -6.5',
    total: 40.5,
    weather: '82F, wind 8, sunny',
    rain: false,
    read: 'Tampa Bay is a 6.5-point favorite over the Chargers in a 40.5 total, implied for 23.5, and the Chargers for 17. Justin Herbert is a sit, limited Wednesday (concussion) after missing Week 12, with 12.1 a game. DJ Uiagalelei is a sit, the starter again if Herbert is not cleared. Omarion Hampton (RB19) is a flex with 22 carries on 68% of the snaps for 19.9 last week, though Tampa Bay allows the 6th-fewest RB points. Bucky Irving (RB5) is a start with 29.7 last week and 18.9 a game on 18.2 carries, and the Chargers allow the 6th-most RB points. Cade Otton (TE10) is a start with 8 targets on 83% of the snaps for 11.0 last week, though the Chargers allow the 12th-fewest TE points. Emeka Egbuka (WR22) is a flex with 20.4 last week on 9 targets and 93% of the snaps. The Tampa Bay Buccaneers (DST4) defense is a start at 9.7 a game, though 0 and -3 the last two. Kenny Gainwell is out, on IR (shoulder).',
    fpa: 'LAC offense vs TB D: QB 27, RB 27, WR 18, TE 9 · TB offense vs LAC D: QB 21, RB 6, WR 12, TE 21',
    start: [
      ['Bucky Irving', 'RB', '29.7 last week, 18.9 a game on 18.2 carries; the Chargers allow the 6th-most RB points, and Kenny Gainwell is on IR.', 'RB5', 'C39'],
      ['Cade Otton', 'TE', '8 targets on 83% of the snaps for 11.0 last week and Tampa Bay is implied for 23.5, though the Chargers allow the 12th-fewest TE points.', 'TE10', 'C132'],
      ['Tampa Bay Buccaneers', 'DEF', 'The Chargers are implied for 17.0, and Justin Herbert was limited Wednesday (concussion); 9.7 a game, though 0 and -3 the last two.', 'DST4', 'C153'],
    ],
    flex: [
      ['Omarion Hampton', 'RB', '22 carries on 68% of the snaps for 19.9 last week, and Kimani Vidal is doubtful in our data, though Tampa Bay allows the 6th-fewest RB points.', 'RB19', 'C53'],
      ['Emeka Egbuka', 'WR', '20.4 last week on 9 targets and 93% of the snaps; the Chargers allow the 12th-most WR points.', 'WR22', 'C89'],
    ],
    watch: [],
    sit: [
      ['Justin Herbert', 'QB', 'Limited Wednesday (concussion) after missing Week 12; 12.1 a game, and the Chargers are implied for 17.0.', null, 'C20'],
      ['DJ Uiagalelei', 'QB', '3.7 on 100% of the snaps last week; the starter again if Herbert is not cleared.', null, 'C20'],
      ['Baker Mayfield', 'QB', '19.1 and 14.9 the last two, but 10.6 a game; Tampa Bay is implied for 23.5.', null, 'C21'],
      ['Sean Tucker', 'RB', '11% of the snaps last week; the only other Tampa Bay back with a recent game, with Gainwell on IR.', null, 'C39'],
      ['Kimani Vidal', 'RB', 'Did not practice Wednesday (knee) and is doubtful in our data.', null, 'C53'],
      ['Kenny Gainwell', 'RB', 'OUT. On IR (shoulder); the engine still projects 9.5.', null, 'C66'],
      ['Ladd McConkey', 'WR', '5.8 last week with Justin Herbert out, and Herbert was limited Wednesday (concussion); WR32.', 'WR32', 'C99'],
      ['Chris Godwin Jr.', 'WR', '8 targets on 87% of the snaps last week, but 6.5 a game.', null, 'C110'],
    ],
    also: 'Josiah Trotter is on the IDP board.',
  },
  {
    id: 'sf-nyg',
    slot: 'one',
    title: '49ers at Giants',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'SF',
    home: 'NYG',
    awayPts: 26.5,
    homePts: 20,
    line: 'SF -6.5',
    total: 46.5,
    weather: '54F, wind 7, mostly cloudy',
    rain: false,
    read: 'San Francisco is a 6.5-point favorite over the Giants in a 46.5 total, implied for 26.5, and the Giants for 20. Christian McCaffrey (RB2) is a start at 22.4 a game on an 18% target share. George Kittle (TE2) is a start with 13.4, 18.4 and 13.5 the last three. The San Francisco 49ers (DST6) defense is a start with 16 and 18 the last two. Brock Purdy (QB4) is a start if active. He missed Week 12 and was limited Wednesday (ankle), with 31.7 and 22.2 his last two. Mike Evans (WR24) is a flex. He did not practice Wednesday (Achilles), which his coach called a maintenance day. Deebo Samuel Sr. (WR26) is a flex if active. He did not practice Wednesday (shoulder). Isaiah Likely (TE7) is a start with a 24% target share and 15.0 a game. Malik Nabers (WR13) is a flex if active. He did not practice Wednesday (heel), and San Francisco allows the 6th-most WR points. Malachi Fields (WR30) is a flex with 24.0 last week on 8 targets and 88% of the snaps. Jaxson Dart is out, on IR.',
    fpa: 'SF offense vs NYG D: QB 7, RB 26, WR 20, TE 19 · NYG offense vs SF D: QB 19, RB 29, WR 6, TE 16',
    start: [
      ['Christian McCaffrey', 'RB', '22.4 a game on an 18% target share; 13 carries and 6 targets on 84% of the snaps last week, though the Giants allow the 7th-fewest RB points.', 'RB2', 'C36'],
      ['George Kittle', 'TE', '13.4, 18.4 and 13.5 the last three; 8 targets on 92% of the snaps last week, and San Francisco is implied for 26.5.', 'TE2', 'C124'],
      ['Isaiah Likely', 'TE', '4.5 and 4.0 the last two on 3 and 2 targets, but a 24% target share and 15.0 a game, and Malik Nabers did not practice Wednesday.', 'TE7', 'C129'],
      ['San Francisco 49ers', 'DEF', '16 and 18 the last two, 10.7 a game; the Giants are implied for 20.0, and Malik Nabers and Cam Skattebo did not practice Wednesday.', 'DST6', 'C155'],
    ],
    flex: [
      ['Mike Evans', 'WR', 'Did not practice Wednesday (Achilles), which his coach called a maintenance day; 8 targets on 67% of the snaps last week, 14.7 a game.', 'WR24', 'C91'],
      ['Malachi Fields', 'WR', '24.0 last week on 8 targets and 88% of the snaps; San Francisco allows the 6th-most WR points, and Malik Nabers did not practice Wednesday; WR30.', 'WR30', 'C97'],
    ],
    watch: [
      ['Brock Purdy', 'QB', 'START if active. Missed Week 12 and was limited Wednesday (ankle); 22.5 a game, 31.7 and 22.2 his last two, and the Giants allow the 7th-most QB points.', 'QB4', 'C4'],
      ['Malik Nabers', 'WR', 'FLEX if active. Did not practice Wednesday (heel); 28% target share, and San Francisco allows the 6th-most WR points.', 'WR13', 'C80'],
      ['Deebo Samuel Sr.', 'WR', 'FLEX if active. Did not practice Wednesday (shoulder); 16.9 last week on 5 carries and 8 targets.', 'WR26', 'C93'],
    ],
    sit: [
      ['Mac Jones', 'QB', '16.8 on 100% of the snaps last week in Purdy\'s place, and limited Wednesday himself (ankle); the starter only if Purdy sits.', null, 'C4'],
      ['J.J. McCarthy', 'QB', '17.1, 14.2 and 12.6 the last three, 11.1 a game; Malik Nabers did not practice Wednesday.', null, 'C22'],
      ['Jaxson Dart', 'QB', 'OUT. On IR; the engine still projects 13.4.', null, 'C33'],
      ['Kaelon Black', 'RB', '3 carries on 16% of the snaps last week; the No. 2 behind McCaffrey.', null, 'C36'],
      ['Cam Skattebo', 'RB', 'Did not practice Wednesday (calf); 13 carries on 54% of the snaps for 7.3 last week, and San Francisco allows the 4th-fewest RB points; RB26.', 'RB26', 'C60'],
      ['Devin Singletary', 'RB', '8 carries on 46% of the snaps last week; Tyrone Tracy Jr. was designated to return from IR Wednesday.', null, 'C60'],
      ['Keenan Allen', 'WR', '3 targets on 53% of the snaps last week, when Evans and Samuel had 8 each.', null, 'C93'],
    ],
    also: 'Arvell Reese is on the IDP board.',
  },
  {
    id: 'was-ten',
    slot: 'one',
    title: 'Commanders at Titans',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'WAS',
    home: 'TEN',
    awayPts: 24,
    homePts: 20.5,
    line: 'WAS -3.5',
    total: 44.5,
    weather: '69F, wind 20, 96% showers and thunderstorms',
    rain: true,
    read: 'Washington is a 3.5-point favorite over Tennessee in a 44.5 total, implied for 24 for Washington and 20.5 for Tennessee. Showers and thunderstorms are forecast, with 20 mph wind. Jayden Daniels (QB6) is a start, and Tennessee allows the 3rd-most QB points. Cam Ward (QB11) is a start, and Washington allows the 12th-most QB points. Tony Pollard (RB9) is a start on 96% of the snaps last week. Stefon Diggs (WR11) is a start on 13.6 last week, and Tennessee allows the most WR points. Chig Okonkwo (TE8) is a start on 7 targets last week, and he had a full practice Wednesday (neck). Jacory Croskey-Merritt (RB21) is a flex on 13 and 12 carries, and Tennessee allows the 10th-most RB points. Carnell Tate (WR19) is a flex on 9 targets last week, and was limited Wednesday (shoulder, neck). Antonio Williams is out. He had meniscus surgery Tuesday and is listed as out in our data. Terry McLaurin is out on IR after surgery on a torn patellar tendon. Wan\'Dale Robinson is out for the season on IR with an ankle injury.',
    fpa: 'WAS offense vs TEN D: QB 3, RB 10, WR 1, TE 15 · TEN offense vs WAS D: QB 12, RB 21, WR 19, TE 1',
    start: [
      ['Jayden Daniels', 'QB', 'Tennessee allows the 3rd-most QB points and Washington is implied for 24.0; 5.9 carries a game, though 7.1 points last week, and thunderstorms with 20 mph wind are forecast.', 'QB6', 'C6'],
      ['Cam Ward', 'QB', '26.3, 19.1, 22.2 and 24.4 his last four; Washington allows the 12th-most QB points, though thunderstorms with 20 mph wind are forecast; QB11.', 'QB11', 'C11'],
      ['Tony Pollard', 'RB', '20 carries and 5 targets on 96% of the snaps last week with Tyjae Spears on IR; 15.1 a game.', 'RB9', 'C43'],
      ['Stefon Diggs', 'WR', 'Tennessee allows the most WR points, and Antonio Williams is out after knee surgery with Terry McLaurin on IR; 13.6 last week, though on 56% of the snaps.', 'WR11', 'C78'],
      ['Chig Okonkwo', 'TE', '7 targets on 74% of the snaps last week, and Antonio Williams is out; full practice Wednesday (neck).', 'TE8', 'C130'],
    ],
    flex: [
      ['Jacory Croskey-Merritt', 'RB', '15.7 in each of the last two games on 13 and 12 carries; Tennessee allows the 10th-most RB points, though he played 43% of the snaps last week.', 'RB21', 'C55'],
      ['Carnell Tate', 'WR', '22.1 last week on 9 targets with Wan\'Dale Robinson out (now on IR); limited Wednesday (shoulder, neck), 26% target share.', 'WR19', 'C86'],
    ],
    watch: [],
    sit: [
      ['Rachaad White', 'RB', '4 carries on 26% of the snaps last week.', null, 'C55'],
      ['Austin Ekeler', 'RB', 'Limited Wednesday (knee, ankle); 6 carries and 4 targets on 31% of the snaps last week.', null, 'C55'],
      ['Elic Ayomanor', 'WR', '10.8 last week on 4 targets, but on 44% of the snaps.', null, 'C113'],
      ['Treylon Burks', 'WR', 'Limited Wednesday (hip); 2 targets on 57% of the snaps last week, even with Antonio Williams now out.', null, 'C114'],
      ['Antonio Williams', 'WR', 'OUT. Had meniscus surgery Tuesday and is listed as out in our data; the engine still projects 10.4.', null, 'C118'],
      ['Terry McLaurin', 'WR', 'OUT. On IR after surgery on a torn patellar tendon; the engine still projects 11.0.', null, 'C119'],
      ['Wan\'Dale Robinson', 'WR', 'OUT. On IR (ankle) and out for the season, his coach said; the engine still projects 10.2.', null, 'C120'],
      ['Gunnar Helm', 'TE', 'Washington allows the most TE points and he played 86% of the snaps last week, but 4 targets and 5.3 a game; TE14.', 'TE14', 'C136'],
    ],
    also: null,
  },
  {
    id: 'mia-den',
    slot: 'late',
    title: 'Dolphins at Broncos',
    kick: 'Sun 4:05p',
    when: 'Sun 4:05p ET',
    away: 'MIA',
    home: 'DEN',
    awayPts: 10,
    homePts: 26.5,
    line: 'DEN -16.5',
    total: 36.5,
    weather: '35F, wind 3, 34% snow showers',
    rain: false,
    read: 'Denver is a 16.5-point favorite over Miami in a 36.5 total, implied for 26.5 for Denver and 10 for Miami. The forecast has a 34% chance of snow showers. The Denver Broncos (DST1) defense is a start, with Miami implied for 10.0, the lowest on the slate, and 13 and 9 the last two. Greg Dulcich (TE12) is a start on 8 targets for 17.8 last week, and Denver allows the 3rd-most TE points. He was limited Wednesday (knee). Jonah Coleman (RB7) is a start on 15 carries and 10 targets for 15.2 last week, after 34.9, and Miami allows the 8th-most RB points. Ollie Gordon II (RB25) is a sit with 18.3 last week on 84% of the snaps, and was limited Wednesday (ankle). De\'Von Achane is out on IR (knee), and the engine still projects 14.0. Malik Willis is out on IR (groin), and the engine projects 12.8. RJ Harvey is out. He had a full practice Wednesday (knee) and is still on IR. Malik Washington is out, placed on IR Tuesday (knee), and the engine projects 8.0.',
    fpa: 'MIA offense vs DEN D: QB 16, RB 11, WR 25, TE 3 · DEN offense vs MIA D: QB 20, RB 8, WR 27, TE 7',
    start: [
      ['Jonah Coleman', 'RB', '15 carries and 10 targets for 15.2 last week after 34.9; Denver is a 16.5-point favorite implied for 26.5, and Miami allows the 8th-most RB points.', 'RB7', 'C41'],
      ['Greg Dulcich', 'TE', '17.8 last week on 8 targets, and Denver allows the 3rd-most TE points; limited Wednesday (knee), and Miami is implied for 10.0; TE12.', 'TE12', 'C134'],
      ['Denver Broncos', 'DEF', 'Miami is implied for 10.0, the lowest on the slate, as a 16.5-point underdog with Kyle McCord at quarterback; 13 and 9 the last two.', 'DST1', 'C150'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Bo Nix', 'QB', 'Denver is implied for 26.5 as a 16.5-point favorite, but 11.5 and 1.5 the last two, 13.1 a game.', null, 'C17'],
      ['Kyle McCord', 'QB', '12.8, 3.0 and 9.8 in his three starts with Malik Willis on IR; Miami is implied for 10.0, the lowest on the slate.', null, 'C27'],
      ['Malik Willis', 'QB', 'OUT. On IR (groin); the engine still projects 12.8.', null, 'C34'],
      ['RJ Harvey', 'RB', 'OUT. Full practice Wednesday (knee) but still on IR; the engine still projects 11.8.', null, 'C41'],
      ['Ollie Gordon II', 'RB', '16 carries and 7 targets on 84% of the snaps for 18.3 last week, but limited Wednesday (ankle), and Miami is implied for 10.0, the lowest on the slate; RB25.', 'RB25', 'C59'],
      ['De\'Von Achane', 'RB', 'OUT. On IR (knee); the engine still projects 14.0.', null, 'C65'],
      ['Jaylen Waddle', 'WR', '8 targets on 66% of the snaps last week, but Miami allows the 6th-fewest WR points.', null, 'C102'],
      ['Courtland Sutton', 'WR', '8 targets for 1.4 last week after 0.0 the game before.', null, 'C102'],
      ['Caleb Douglas', 'WR', '8, 10 and 9 targets the last three, but 10.1, 5.0 and 7.9, and Miami is implied for 10.0.', null, 'C104'],
      ['Malik Washington', 'WR', 'OUT. Placed on IR Tuesday (knee); the engine still projects 8.0.', null, 'C122'],
      ['Evan Engram', 'TE', '0.0 last week on 2 targets.', null, 'C145'],
    ],
    also: 'Alex Singleton is on the IDP board.',
  },
  {
    id: 'phi-ari',
    slot: 'late',
    title: 'Eagles at Cardinals',
    kick: 'Sun 4:05p',
    when: 'Sun 4:05p ET',
    away: 'PHI',
    home: 'ARI',
    awayPts: 21.5,
    homePts: 17,
    line: 'PHI -4.5',
    total: 38.5,
    weather: 'Retractable roof; 61F and sunny outside',
    rain: false,
    read: 'Philadelphia is a 4.5-point favorite over Arizona in a 38.5 total, implied for 21.5 for Philadelphia and 17 for Arizona. DeVonta Smith (WR5) is a start if active. He did not practice Wednesday (glute) after 43.0 on 14 targets last week, with a 39% target share. Trey McBride (TE1) is a start on 9 targets for 18.7 last week, though Philadelphia allows the 3rd-fewest TE points. Jalen Hurts is out. He is on IR and expected to miss the rest of the season, and the engine projects 18.4. James Conner is out on IR (foot), and the engine projects 10.7. Michael Wilson is out, placed on IR Tuesday (neck), and the engine projects 15.3. Makai Lemon is a sit with 16.1 last week on 6 targets, and he is a flex only if Smith sits. Kedon Slovis is a sit, and Carson Beck is doubtful in our data.',
    fpa: 'PHI offense vs ARI D: QB 4, RB 14, WR 16, TE 4 · ARI offense vs PHI D: QB 6, RB 20, WR 4, TE 30',
    start: [
      ['Trey McBride', 'TE', '9 targets on 94% of the snaps for 18.7 last week, 30% target share, though Philadelphia allows the 3rd-fewest TE points and Kedon Slovis is in line to start.', 'TE1', 'C123'],
    ],
    flex: [],
    watch: [
      ['DeVonta Smith', 'WR', 'START if active. Did not practice Wednesday (glute) after 43.0 on 14 targets last week; 39% target share.', 'WR5', 'C72'],
    ],
    sit: [
      ['Joe Milton III', 'QB', '30.7 last week and Arizona allows the 4th-most QB points, but 13.2 and 6.3 in his other two starts, DeVonta Smith did not practice Wednesday and Dallas Goedert is doubtful in our data; QB14.', 'QB14', 'C14'],
      ['Tanner McKee', 'QB', 'Full practice Wednesday (rib); second on the depth chart.', null, 'C14'],
      ['Kedon Slovis', 'QB', 'His coach said Arizona is preparing as if he starts, with Carson Beck doubtful in our data; 6.8 on 24% of the snaps last week, and Arizona is implied for 17.0.', null, 'C25'],
      ['Carson Beck', 'QB', 'Did not practice Wednesday (back) and is doubtful in our data; first on the depth chart.', null, 'C25'],
      ['Jalen Hurts', 'QB', 'OUT. On IR and expected to miss the rest of the season; the engine still projects 18.4.', null, 'C29'],
      ['Tyler Allgeier', 'RB', '21 carries on 76% of the snaps for 16.6 last week, but 1.4 and 2.3 the two games before, and Arizona is implied for 17.0; RB27.', 'RB27', 'C61'],
      ['Saquon Barkley', 'RB', '5 carries on 17% of the snaps for 0.7 last week and limited Wednesday (neck); 8.1 a game.', null, 'C63'],
      ['Will Shipley', 'RB', '10 carries on 83% of the snaps for 4.6 last week; limited Wednesday (foot).', null, 'C63'],
      ['James Conner', 'RB', 'OUT. On IR (foot) and has not played this season; the engine still projects 10.7.', null, 'C67'],
      ['Makai Lemon', 'WR', '16.1 last week on 6 targets and 87% of the snaps; a flex only if Smith sits.', null, 'C72'],
      ['Simi Fehoko', 'WR', '7 targets on 92% of the snaps last week with Michael Wilson and Kendrick Bourne out (both now on IR); Kedon Slovis is in line to start.', null, 'C112'],
      ['Michael Wilson', 'WR', 'OUT. Placed on IR Tuesday (neck); the engine still projects 15.3.', null, 'C117'],
      ['Dallas Goedert', 'TE', 'Doubtful in our data and expected to miss Sunday (shoulder); 15% of the snaps last week.', null, 'C148'],
    ],
    also: null,
  },
  {
    id: 'buf-ne',
    slot: 'late',
    title: 'Bills at Patriots',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'BUF',
    home: 'NE',
    awayPts: 26,
    homePts: 16.5,
    line: 'BUF -9.5',
    total: 42.5,
    weather: '44F, wind 3, partly sunny',
    rain: false,
    read: 'Buffalo is a 9.5-point favorite over New England in a 42.5 total, implied for 26 for Buffalo and 16.5 for New England. Josh Allen (QB5) is a start at 21.7 a game on 6.6 carries, though 12.2 and 3.5 the last two. James Cook III (RB6) is a start with 32 carries for 19.5 last week, and he averages 21.9 carries a game. The Buffalo Bills (DST2) defense is a start, with 22, 12, 15 and 9 the last four. DJ Moore (WR18) is a flex with 19.4 and 23.1 before 3.5 last week, and New England allows the 3rd-most WR points. Khalil Shakir (WR28) is a flex on 9 and 6 targets the last two, with a 19% target share. Rhamondre Stevenson (RB10) is a flex after 42.0 last week on 18 carries and 5 targets, though 1.5 the game before. Drake Maye is out. He is listed as out in our data and did not practice Wednesday (fibula), though he is not on IR. A.J. Brown is out on IR (hamstring), and the engine projects 9.5.',
    fpa: 'BUF offense vs NE D: QB 18, RB 16, WR 3, TE 32 · NE offense vs BUF D: QB 26, RB 15, WR 22, TE 20',
    start: [
      ['Josh Allen', 'QB', '12.2 and 3.5 the last two, but 21.7 a game on 6.6 carries; Buffalo is implied for 26.0 as a 9.5-point favorite.', 'QB5', 'C5'],
      ['James Cook III', 'RB', '32 carries for 19.5 last week, 21.9 carries a game; Buffalo implied for 26.0 as a 9.5-point favorite.', 'RB6', 'C40'],
      ['Buffalo Bills', 'DEF', 'New England is implied for 16.5 with Tommy DeVito at quarterback; 22, 12, 15 and 9 the last four.', 'DST2', 'C151'],
    ],
    flex: [
      ['Rhamondre Stevenson', 'RB', '42.0 last week on 18 carries and 5 targets, though 1.5 the game before; New England is a 9.5-point underdog implied for 16.5.', 'RB10', 'C44'],
      ['DJ Moore', 'WR', 'New England allows the 3rd-most WR points and Buffalo is implied for 26.0; 19.4 and 23.1 before 3.5 last week.', 'WR18', 'C85'],
      ['Khalil Shakir', 'WR', 'New England allows the 3rd-most WR points; 9 and 6 targets the last two, 19% target share.', 'WR28', 'C95'],
    ],
    watch: [],
    sit: [
      ['Tommy DeVito', 'QB', '14.7 on 95% of the snaps last week with Drake Maye listed as out in our data; New England is implied for 16.5 as a 9.5-point underdog.', null, 'C26'],
      ['Drake Maye', 'QB', 'OUT. Listed as out in our data and did not practice Wednesday (fibula), though not on IR; the engine still projects 16.7.', null, 'C30'],
      ['Ty Johnson', 'RB', 'No carries and 2 targets on 28% of the snaps last week.', null, 'C40'],
      ['Mack Hollins', 'WR', 'Limited Wednesday (ankle); New England is implied for 16.5 with Tommy DeVito at quarterback.', null, 'C111'],
      ['A.J. Brown', 'WR', 'OUT. On IR (hamstring); the engine still projects 9.5.', null, 'C121'],
      ['Hunter Henry', 'TE', '5 targets for 8.8 last week; New England is implied for 16.5.', null, 'C138'],
      ['Dalton Kincaid', 'TE', '2 targets on 38% of the snaps last week, and New England allows the fewest TE points.', null, 'C139'],
    ],
    also: 'Greg Rousseau is on the IDP board.',
  },
  {
    id: 'car-min',
    slot: 'late',
    title: 'Panthers at Vikings',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'CAR',
    home: 'MIN',
    awayPts: 18.75,
    homePts: 25.75,
    line: 'MIN -7',
    total: 44.5,
    weather: 'Dome',
    rain: false,
    read: 'Minnesota is a 7-point favorite over Carolina in a 44.5 total, implied for 25.75 for Minnesota and 18.75 for Carolina. Chuba Hubbard (RB4) is a start with 34.2, 26.0 and 44.0 the last three on 27, 27 and 25 carries, though Minnesota allows the 5th-fewest RB points. Justin Jefferson (WR10) is a start with 13 targets in two of his last three games, and Wednesday\'s limited practice was a rest day. The Minnesota Vikings (DST3) defense is a start at 12.5 a game, with 24 and 12 in two of the last three, and Carolina is implied for 18.75. T.J. Hockenson (TE5) is a start on 11.5 and 18.3 the last two, with Minnesota implied for 25.75. Tetairoa McMillan (WR20) is a flex on 19.1 and 13.7 the last two, though Minnesota allows the 4th-fewest WR points. Aaron Jones Sr. (RB16) is a flex on 12.5, 11.3 and 14.0 the last three, and Carolina allows the most RB points.',
    fpa: 'CAR offense vs MIN D: QB 32, RB 28, WR 29, TE 31 · MIN offense vs CAR D: QB 22, RB 1, WR 13, TE 18',
    start: [
      ['Chuba Hubbard', 'RB', '34.2, 26.0 and 44.0 the last three on 27, 27 and 25 carries; Wednesday was a rest day, though Minnesota allows the 5th-fewest RB points.', 'RB4', 'C38'],
      ['Justin Jefferson', 'WR', '13 targets in two of his last three games, 31% target share; Minnesota implied for 25.75, and Wednesday\'s limited practice was a rest day.', 'WR10', 'C77'],
      ['T.J. Hockenson', 'TE', '11.5 and 18.3 the last two on 7 and 6 targets; Minnesota implied for 25.75.', 'TE5', 'C127'],
      ['Minnesota Vikings', 'DEF', '12.5 a game, 24 and 12 in two of the last three; Carolina is implied for 18.75.', 'DST3', 'C152'],
    ],
    flex: [
      ['Aaron Jones Sr.', 'RB', 'Carolina allows the most RB points and Minnesota is implied for 25.75; 12.5, 11.3 and 14.0 the last three, though on 41% of the snaps last week.', 'RB16', 'C50'],
      ['Tetairoa McMillan', 'WR', '19.1 and 13.7 the last two, 25% target share, though Minnesota allows the 4th-fewest WR points.', 'WR20', 'C87'],
    ],
    watch: [],
    sit: [
      ['Kirk Cousins', 'QB', '7.4 and 9.2 the last two; Minnesota is implied for 25.75, but Carolina allows the 11th-fewest QB points.', null, 'C15'],
      ['Kyler Murray', 'QB', 'Has not played since Week 8; second on the depth chart.', null, 'C15'],
      ['Bryce Young', 'QB', '20.2 last week, 17.3 a game, but Minnesota allows the fewest QB points and Carolina is implied for 18.75.', null, 'C16'],
      ['Jordan Mason', 'RB', '12 carries on 52% of the snaps for 13.5 last week, but 7.3 a game on 1.1 targets.', null, 'C50'],
      ['Jalen Coker', 'WR', '28.2 last week on 7 targets, but 0.3 and 8.7 the two games before, and Minnesota allows the 4th-fewest WR points; WR33.', 'WR33', 'C100'],
      ['Jordan Addison', 'WR', 'Limited Wednesday (thumb) and has not played since Week 9.', null, 'C108'],
      ['Darren Waller', 'TE', 'Did not practice Wednesday (knee); Minnesota allows the 2nd-fewest TE points.', null, 'C147'],
    ],
    also: 'Devin Lloyd is on the IDP board.',
  },
  {
    id: 'hou-pit',
    slot: 'prime',
    title: 'Texans at Steelers',
    kick: 'Sun 8:20p',
    when: 'Sunday Night · 8:20p ET',
    away: 'HOU',
    home: 'PIT',
    awayPts: 20.5,
    homePts: 18,
    line: 'HOU -2.5',
    total: 38.5,
    weather: '55F, wind 14, 99% light rain',
    rain: true,
    read: 'Houston is a 2.5-point favorite over Pittsburgh in a 38.5 total, implied for 20.5 for Houston and 18 for Pittsburgh. The forecast has a 99% chance of light rain Sunday night. C.J. Stroud (QB7) is a start with 20.4, 20.5 and 24.5 the last three, though Pittsburgh allows the 4th-fewest QB points. Nico Collins (WR7) is a start at 16.3 a game, with 14.8 or more in each of his last four games, though Pittsburgh allows the 10th-fewest WR points. The Houston Texans (DST5) defense is a start, with 22 two games ago, though 2 last week, and Pittsburgh is implied for 18.0. Jaylen Warren (RB17) is a flex with 20 carries on 67% of the snaps last week, for 5.6, and 14.6 a game. The Pittsburgh Steelers (DST7) defense is a start at 11.4 a game, with 31 last week, and the 38.5 total is tied for the second lowest on the slate. Mason Rudolph is a sit with 9.7 on 100% of the snaps last week, and he is first on the depth chart.',
    fpa: 'HOU offense vs PIT D: QB 29, RB 18, WR 23, TE 24 · PIT offense vs HOU D: QB 17, RB 19, WR 5, TE 26',
    start: [
      ['C.J. Stroud', 'QB', '20.4, 20.5 and 24.5 the last three, 20.9 a game, though Pittsburgh allows the 4th-fewest QB points and rain is forecast Sunday night.', 'QB7', 'C7'],
      ['Nico Collins', 'WR', '14.8 or more in each of his last four games, 16.3 a game, though Pittsburgh allows the 10th-fewest WR points and rain is forecast Sunday night.', 'WR7', 'C74'],
      ['Houston Texans', 'DEF', 'Pittsburgh is implied for 18.0 with Mason Rudolph first on the depth chart and rain forecast Sunday night; 22 two games ago, though 2 last week.', 'DST5', 'C154'],
      ['Pittsburgh Steelers', 'DEF', '31 last week, 11.4 a game; the 38.5 total is tied for the second lowest on the slate, with rain forecast Sunday night.', 'DST7', 'C156'],
    ],
    flex: [
      ['Jaylen Warren', 'RB', '20 carries on 67% of the snaps last week, for 5.6; 14.6 a game, though Pittsburgh is implied for 18.0.', 'RB17', 'C51'],
    ],
    watch: [],
    sit: [
      ['Mason Rudolph', 'QB', '9.7 on 100% of the snaps last week and first on the depth chart; Pittsburgh is implied for 18.0 with rain forecast Sunday night.', null, 'C28'],
      ['Rico Dowdle', 'RB', '11 carries on 38% of the snaps last week.', null, 'C51'],
      ['David Montgomery', 'RB', 'Limited Wednesday (foot); 13 carries on 57% of the snaps for 6.9 last week.', null, 'C64'],
      ['Woody Marks', 'RB', '7 carries and 7 targets on 44% of the snaps last week.', null, 'C64'],
      ['DK Metcalf', 'WR', 'Houston allows the 5th-most WR points, but 4 targets in each of the last two games, with rain forecast Sunday night.', null, 'C103'],
      ['Tank Dell', 'WR', '6 targets on 47% of the snaps last week.', null, 'C107'],
      ['Marvin Harrison Jr.', 'WR', '16.3 last week on 4 targets; limited Wednesday (hamstring).', null, 'C107'],
      ['Dalton Schultz', 'TE', '11.6 last week on 5 targets, but Pittsburgh allows the 9th-fewest TE points; TE13.', 'TE13', 'C135'],
      ['Pat Freiermuth', 'TE', '1 target for 1.1 last week.', null, 'C141'],
    ],
    also: null,
  },
  {
    id: 'dal-sea',
    slot: 'prime',
    title: 'Cowboys at Seahawks',
    kick: 'Mon 8:15p',
    when: 'Monday Night · 8:15p ET',
    away: 'DAL',
    home: 'SEA',
    awayPts: 22.5,
    homePts: 29,
    line: 'SEA -6.5',
    total: 51.5,
    weather: '46F, wind 2, partly sunny',
    rain: false,
    read: 'Seattle is a 6.5-point favorite over Dallas in a 51.5 total, implied for 29 for Seattle and 22.5 for Dallas. Jaxon Smith-Njigba (WR1) is a start on a 38% target share and 26.5 a game, and Dallas allows the 2nd-most WR points. Dak Prescott (QB2) is a start with 34.4, 35.9 and 25.5 the last three, though Seattle allows the 2nd-fewest QB points. Javonte Williams (RB8) is a start on 29 carries and 84% of the snaps for 33.3 last week, though Seattle allows the 8th-fewest RB points. CeeDee Lamb (WR3) is a start with 20.2 or more in each of his last four games, though Seattle allows the fewest WR points. George Pickens (WR9) is a start on 43.5, 23.8 and 11.7 the last three. Sam Darnold (QB12) is a start with 15.0 last week in his first game since Week 8, and Dallas allows the most QB points. Zach Charbonnet (RB22) is a flex on 15 carries and 63% of the snaps last week, and Dallas allows the 5th-most RB points.',
    fpa: 'DAL offense vs SEA D: QB 31, RB 25, WR 32, TE 23 · SEA offense vs DAL D: QB 1, RB 5, WR 2, TE 22',
    start: [
      ['Dak Prescott', 'QB', '34.4, 35.9 and 25.5 the last three, 21.9 a game; the 51.5 total is the second highest on the slate, though Seattle allows the 2nd-fewest QB points.', 'QB2', 'C2'],
      ['Sam Darnold', 'QB', 'Dallas allows the most QB points and Seattle is implied for 29.0; 15.0 last week in his first game since Week 8, 13.4 a game; QB12.', 'QB12', 'C12'],
      ['Javonte Williams', 'RB', '29 carries on 84% of the snaps for 33.3 last week, 18.7 a game, though Seattle allows the 8th-fewest RB points.', 'RB8', 'C42'],
      ['Jaxon Smith-Njigba', 'WR', '38% target share and 26.5 a game, 26.8 last week on 99% of the snaps; Dallas allows the 2nd-most WR points, and Seattle is implied for 29.0.', 'WR1', 'C68'],
      ['CeeDee Lamb', 'WR', '20.2 or more in each of his last four games on a 33% target share, though Seattle allows the fewest WR points.', 'WR3', 'C70'],
      ['George Pickens', 'WR', '43.5, 23.8 and 11.7 the last three on 18, 10 and 9 targets, though Seattle allows the fewest WR points.', 'WR9', 'C76'],
    ],
    flex: [
      ['Zach Charbonnet', 'RB', '15 carries on 63% of the snaps last week; Seattle is implied for 29.0 and Dallas allows the 5th-most RB points, though 10.0 is his high in his last four games.', 'RB22', 'C56'],
    ],
    watch: [],
    sit: [
      ['Jadarian Price', 'RB', '8 carries on 33% of the snaps last week; second on the depth chart.', null, 'C56'],
      ['Cooper Kupp', 'WR', '13.8 last week and Dallas allows the 2nd-most WR points, but 3.6 targets a game.', null, 'C101'],
      ['AJ Barner', 'TE', '6 targets on 100% of the snaps last week, for 5.6; 6.7 a game.', null, 'C144'],
      ['Jake Ferguson', 'TE', 'Listed as questionable in our data (knee) and has not played since Week 9.', null, 'C146'],
    ],
    also: 'Ernest Jones IV is on the IDP board.',
  },
];

const QB_ROWS = [
  [1, 'Joe Burrow', 'CIN', 'Limited Wednesday (ankle) after 8 carries last week; 24.7 a game, and Cincinnati is implied for 24.5 as a 6.5-point favorite, though Cleveland allows the 9th-fewest QB points and light rain is likely', 'start'],
  [2, 'Dak Prescott', 'DAL', '34.4, 35.9 and 25.5 the last three, 21.9 a game; the 51.5 total is the second highest on the slate, though Seattle allows the 2nd-fewest QB points', 'start'],
  [3, 'Jared Goff', 'DET', 'Detroit implied for 29.5, the highest on the slate, in a 54.5 total, and Atlanta allows the 8th-most QB points; 18.5 a game', 'start'],
  [4, 'Brock Purdy', 'SF', 'If active. Missed Week 12 and was limited Wednesday (ankle); 22.5 a game, 31.7 and 22.2 his last two, and the Giants allow the 7th-most QB points', 'start'],
  [5, 'Josh Allen', 'BUF', '12.2 and 3.5 the last two, but 21.7 a game on 6.6 carries; Buffalo is implied for 26.0 as a 9.5-point favorite', 'start'],
  [6, 'Jayden Daniels', 'WAS', 'Tennessee allows the 3rd-most QB points and Washington is implied for 24.0; 5.9 carries a game, though 7.1 points last week, and thunderstorms with 20 mph wind are forecast', 'start'],
  [7, 'C.J. Stroud', 'HOU', '20.4, 20.5 and 24.5 the last three, 20.9 a game, though Pittsburgh allows the 4th-fewest QB points and rain is forecast Sunday night', 'start'],
  [8, 'Trevor Lawrence', 'JAX', '18.5 a game and Chicago allows the 13th-most QB points, though rain and 15 mph wind are forecast and Parker Washington did not practice Wednesday', 'start'],
  [9, 'Caleb Williams', 'CHI', '25.3 last week, 18.7 a game on 4.8 carries; Chicago implied for 24.25, though Jacksonville allows the 10th-fewest QB points and rain is forecast', 'start'],
  [10, 'Patrick Mahomes', 'KC', 'Full practice with no game status for Thursday; 19.0 a game, 35.4 and 25.0 before 7.2 last week, though the Rams allow the 8th-fewest QB points', 'start'],
  [11, 'Cam Ward', 'TEN', '26.3, 19.1, 22.2 and 24.4 his last four; Washington allows the 12th-most QB points, though thunderstorms with 20 mph wind are forecast; QB11', 'start'],
  [12, 'Sam Darnold', 'SEA', 'Dallas allows the most QB points and Seattle is implied for 29.0; 15.0 last week in his first game since Week 8, 13.4 a game; QB12', 'start'],
  [13, 'Jordan Love', 'GB', '10.8 and 8.6 his last two, and Christian Watson and Matthew Golden were both limited Wednesday; 18.7 a game, and Green Bay is implied for 24.5 in a dome; QB13', 'sit'],
  [14, 'Joe Milton III', 'PHI', '30.7 last week and Arizona allows the 4th-most QB points, but 13.2 and 6.3 in his other two starts, DeVonta Smith did not practice Wednesday and Dallas Goedert is doubtful in our data; QB14', 'sit'],
];

const RB_ROWS = [
  [1, 'Jahmyr Gibbs', 'DET', '48.2 last week, 29.9 a game on 22.1 carries; Detroit implied for 29.5, the highest on the slate, and Atlanta allows the 4th-most RB points', 'start'],
  [2, 'Christian McCaffrey', 'SF', '22.4 a game on an 18% target share; 13 carries and 6 targets on 84% of the snaps last week, though the Giants allow the 7th-fewest RB points', 'start'],
  [3, 'Bijan Robinson', 'ATL', '27 carries on 82% of the snaps for 26.3 last week, 20.4 a game; Atlanta implied for 25.0 in a 54.5 total, and Wednesday\'s limited practice was a rest day', 'start'],
  [4, 'Chuba Hubbard', 'CAR', '34.2, 26.0 and 44.0 the last three on 27, 27 and 25 carries; Wednesday was a rest day, though Minnesota allows the 5th-fewest RB points', 'start'],
  [5, 'Bucky Irving', 'TB', '29.7 last week, 18.9 a game on 18.2 carries; the Chargers allow the 6th-most RB points, and Kenny Gainwell is on IR', 'start'],
  [6, 'James Cook III', 'BUF', '32 carries for 19.5 last week, 21.9 carries a game; Buffalo implied for 26.0 as a 9.5-point favorite', 'start'],
  [7, 'Jonah Coleman', 'DEN', '15 carries and 10 targets for 15.2 last week after 34.9; Denver is a 16.5-point favorite implied for 26.5, and Miami allows the 8th-most RB points', 'start'],
  [8, 'Javonte Williams', 'DAL', '29 carries on 84% of the snaps for 33.3 last week, 18.7 a game, though Seattle allows the 8th-fewest RB points', 'start'],
  [9, 'Tony Pollard', 'TEN', '20 carries and 5 targets on 96% of the snaps last week with Tyjae Spears on IR; 15.1 a game', 'start'],
  [10, 'Rhamondre Stevenson', 'NE', '42.0 last week on 18 carries and 5 targets, though 1.5 the game before; New England is a 9.5-point underdog implied for 16.5', 'flex'],
  [11, 'D\'Andre Swift', 'CHI', '29.2 last week on 9 carries and 8 targets, but on 49% of the snaps, and Jacksonville allows the 2nd-fewest RB points; Chicago implied for 24.25', 'flex'],
  [12, 'Emmett Johnson', 'KC', '35.1, 24.3 and 19.6 on 22, 23 and 17 carries the last three with Kenneth Walker III out, but Walker has no game status for Thursday and the Rams allow the fewest RB points', 'flex'],
  [13, 'Kenneth Walker III', 'KC', 'Full practice with no game status, in line for his first game since Week 9; 24.5 a game on 19.9 carries, though the Rams allow the fewest RB points and Johnson took 96% of the snaps last week', 'flex'],
  [14, 'Blake Corum', 'LAR', '32 carries on 74% of the snaps for 28.5 last week, though Kansas City allows the 3rd-fewest RB points', 'flex'],
  [15, 'Kyren Williams', 'LAR', 'Limited Wednesday (toe) with no game status; 12 carries and 5 targets on 49% of the snaps for 16.5 last week, 16.5 a game', 'flex'],
  [16, 'Aaron Jones Sr.', 'MIN', 'Carolina allows the most RB points and Minnesota is implied for 25.75; 12.5, 11.3 and 14.0 the last three, though on 41% of the snaps last week', 'flex'],
  [17, 'Jaylen Warren', 'PIT', '20 carries on 67% of the snaps last week, for 5.6; 14.6 a game, though Pittsburgh is implied for 18.0', 'flex'],
  [18, 'Josh Jacobs', 'GB', 'If active. Limited Wednesday (finger) and has not played since Week 9, when he had 4 carries; New Orleans allows the 3rd-most RB points', 'flex'],
  [19, 'Omarion Hampton', 'LAC', '22 carries on 68% of the snaps for 19.9 last week, and Kimani Vidal is doubtful in our data, though Tampa Bay allows the 6th-fewest RB points', 'flex'],
  [20, 'Chase Brown', 'CIN', '5.8 targets a game and Cincinnati is implied for 24.5, though 8.6 and 4.0 the last two on 59% of the snaps', 'flex'],
  [21, 'Jacory Croskey-Merritt', 'WAS', '15.7 in each of the last two games on 13 and 12 carries; Tennessee allows the 10th-most RB points, though he played 43% of the snaps last week', 'flex'],
  [22, 'Zach Charbonnet', 'SEA', '15 carries on 63% of the snaps last week; Seattle is implied for 29.0 and Dallas allows the 5th-most RB points, though 10.0 is his high in his last four games', 'flex'],
  [23, 'Travis Etienne Jr.', 'NO', 'Green Bay allows the 2nd-most RB points; 15 carries and 5 targets for 11.9 last week, though on 39% of the snaps', 'flex'],
  [24, 'Bhayshul Tuten', 'JAX', 'If active. Did not practice Wednesday (ankle, foot) after missing Week 12, and his coach expects to know more by Friday; 15.8 carries a game', 'flex'],
  [25, 'Ollie Gordon II', 'MIA', '16 carries and 7 targets on 84% of the snaps for 18.3 last week, but limited Wednesday (ankle), and Miami is implied for 10.0, the lowest on the slate; RB25', 'sit'],
  [26, 'Cam Skattebo', 'NYG', 'Did not practice Wednesday (calf); 13 carries on 54% of the snaps for 7.3 last week, and San Francisco allows the 4th-fewest RB points; RB26', 'sit'],
  [27, 'Tyler Allgeier', 'ARI', '21 carries on 76% of the snaps for 16.6 last week, but 1.4 and 2.3 the two games before, and Arizona is implied for 17.0; RB27', 'sit'],
];

const WR_ROWS = [
  [1, 'Jaxon Smith-Njigba', 'SEA', '38% target share and 26.5 a game, 26.8 last week on 99% of the snaps; Dallas allows the 2nd-most WR points, and Seattle is implied for 29.0', 'start'],
  [2, 'Amon-Ra St. Brown', 'DET', '10 targets for 21.6 last week, 30% target share; Detroit implied for 29.5, and Atlanta allows the 8th-most WR points', 'start'],
  [3, 'CeeDee Lamb', 'DAL', '20.2 or more in each of his last four games on a 33% target share, though Seattle allows the fewest WR points', 'start'],
  [4, 'Ja\'Marr Chase', 'CIN', '8.1 and 2.5 the last two after 31.5 and 34.1, on 9 and 5 targets; 27% target share, and Tee Higgins did not practice Wednesday', 'start'],
  [5, 'DeVonta Smith', 'PHI', 'If active. Did not practice Wednesday (glute) after 43.0 on 14 targets last week; 39% target share', 'start'],
  [6, 'Chris Olave', 'NO', '15 and 11 targets the last two for 19.2 and 19.9; Green Bay allows the 7th-most WR points, though Spencer Rattler is in line to start', 'start'],
  [7, 'Nico Collins', 'HOU', '14.8 or more in each of his last four games, 16.3 a game, though Pittsburgh allows the 10th-fewest WR points and rain is forecast Sunday night', 'start'],
  [8, 'Drake London', 'ATL', '12 and 10 targets the last two for 16.9 and 16.8, 30% target share; Detroit allows the 9th-most WR points in a 54.5 total', 'start'],
  [9, 'George Pickens', 'DAL', '43.5, 23.8 and 11.7 the last three on 18, 10 and 9 targets, though Seattle allows the fewest WR points', 'start'],
  [10, 'Justin Jefferson', 'MIN', '13 targets in two of his last three games, 31% target share; Minnesota implied for 25.75, and Wednesday\'s limited practice was a rest day', 'start'],
  [11, 'Stefon Diggs', 'WAS', 'Tennessee allows the most WR points, and Antonio Williams is out after knee surgery with Terry McLaurin on IR; 13.6 last week, though on 56% of the snaps', 'start'],
  [12, 'Jameson Williams', 'DET', '9 targets on 93% of the snaps last week, 19.3 and 14.0 the last two; Detroit implied for 29.5', 'flex'],
  [13, 'Malik Nabers', 'NYG', 'If active. Did not practice Wednesday (heel); 28% target share, and San Francisco allows the 6th-most WR points', 'flex'],
  [14, 'Christian Watson', 'GB', 'If active. Limited Wednesday (concussion, rib); 16.5 last week on 4 targets and 57% of the snaps, 18.2 a game', 'flex'],
  [15, 'Matthew Golden', 'GB', 'Limited Wednesday (ankle); 27% target share and 16.4 a game, though 4.9 last week on 5 targets', 'flex'],
  [16, 'Parker Washington', 'JAX', 'If active. Did not practice Wednesday (shoulder) after missing Week 12; 17 targets for 18.3 in his last game, 26% target share', 'flex'],
  [17, 'Tee Higgins', 'CIN', 'If active. Did not practice Wednesday (hamstring) after missing Week 12; 18.4 a game', 'flex'],
  [18, 'DJ Moore', 'BUF', 'New England allows the 3rd-most WR points and Buffalo is implied for 26.0; 19.4 and 23.1 before 3.5 last week', 'flex'],
  [19, 'Carnell Tate', 'TEN', '22.1 last week on 9 targets with Wan\'Dale Robinson out (now on IR); limited Wednesday (shoulder, neck), 26% target share', 'flex'],
  [20, 'Tetairoa McMillan', 'CAR', '19.1 and 13.7 the last two, 25% target share, though Minnesota allows the 4th-fewest WR points', 'flex'],
  [21, 'Rome Odunze', 'CHI', '26.7 last week on 9 targets and 99% of the snaps; Chicago implied for 24.25, though rain and 15 mph wind are forecast', 'flex'],
  [22, 'Emeka Egbuka', 'TB', '20.4 last week on 9 targets and 93% of the snaps; the Chargers allow the 12th-most WR points', 'flex'],
  [23, 'Luther Burden III', 'CHI', '7 targets on 80% of the snaps last week, his highest share in his last four games; 13.5 a game, though 3.3 and 7.5 the last two', 'flex'],
  [24, 'Mike Evans', 'SF', 'Did not practice Wednesday (Achilles), which his coach called a maintenance day; 8 targets on 67% of the snaps last week, 14.7 a game', 'flex'],
  [25, 'Jakobi Meyers', 'JAX', '10 and 8 targets the last two for 12.5 and 12.0; limited Wednesday (ankle), and Parker Washington did not practice', 'flex'],
  [26, 'Deebo Samuel Sr.', 'SF', 'If active. Did not practice Wednesday (shoulder); 16.9 last week on 5 carries and 8 targets', 'flex'],
  [27, 'Rashee Rice', 'KC', 'Full practice with no game status; 72% of the snaps last week, his highest share in his last four games, though 3.9 on 5 targets, and the Rams allow the 3rd-fewest WR points', 'flex'],
  [28, 'Khalil Shakir', 'BUF', 'New England allows the 3rd-most WR points; 9 and 6 targets the last two, 19% target share', 'flex'],
  [29, 'KC Concepcion', 'CLE', '8 targets in each of his last two games, and 18.8 in Shedeur Sanders\'s one start; limited Wednesday (hamstring)', 'flex'],
  [30, 'Malachi Fields', 'NYG', '24.0 last week on 8 targets and 88% of the snaps; San Francisco allows the 6th-most WR points, and Malik Nabers did not practice Wednesday; WR30', 'flex'],
  [31, 'Devaughn Vele', 'NO', '7 and 8 targets the last two on 89% and 90% of the snaps, but Spencer Rattler is in line to start; WR31', 'sit'],
  [32, 'Ladd McConkey', 'LAC', '5.8 last week with Justin Herbert out, and Herbert was limited Wednesday (concussion); WR32', 'sit'],
  [33, 'Jalen Coker', 'CAR', '28.2 last week on 7 targets, but 0.3 and 8.7 the two games before, and Minnesota allows the 4th-fewest WR points; WR33', 'sit'],
];

const TE_ROWS = [
  [1, 'Trey McBride', 'ARI', '9 targets on 94% of the snaps for 18.7 last week, 30% target share, though Philadelphia allows the 3rd-fewest TE points and Kedon Slovis is in line to start', 'start'],
  [2, 'George Kittle', 'SF', '13.4, 18.4 and 13.5 the last three; 8 targets on 92% of the snaps last week, and San Francisco is implied for 26.5', 'start'],
  [3, 'Travis Kelce', 'KC', 'Full practice with no game status; 25.4 and 11.1 the last two on 7 targets each, though the Rams allow the 6th-fewest TE points', 'start'],
  [4, 'Harold Fannin Jr.', 'CLE', 'If active. Has a concussion and did not practice Wednesday; 7 targets on 85% of the snaps for 10.9 last week, 11.8 a game', 'start'],
  [5, 'T.J. Hockenson', 'MIN', '11.5 and 18.3 the last two on 7 and 6 targets; Minnesota implied for 25.75', 'start'],
  [6, 'Sam LaPorta', 'DET', '14.4 last week on 94% of the snaps; Detroit implied for 29.5, and Atlanta allows the 14th-most TE points', 'start'],
  [7, 'Isaiah Likely', 'NYG', '4.5 and 4.0 the last two on 3 and 2 targets, but a 24% target share and 15.0 a game, and Malik Nabers did not practice Wednesday', 'start'],
  [8, 'Chig Okonkwo', 'WAS', '7 targets on 74% of the snaps last week, and Antonio Williams is out; full practice Wednesday (neck)', 'start'],
  [9, 'Kyle Pitts Sr.', 'ATL', 'Detroit allows the 2nd-most TE points in a 54.5 total; 5 targets in each of his last four games, though 7.6 a game', 'start'],
  [10, 'Cade Otton', 'TB', '8 targets on 83% of the snaps for 11.0 last week and Tampa Bay is implied for 23.5, though the Chargers allow the 12th-fewest TE points', 'start'],
  [11, 'Tucker Kraft', 'GB', '98% of the snaps last week, and New Orleans allows the 6th-most TE points, though 1.9, 2.9 and 3.4 his last three; TE11', 'start'],
  [12, 'Greg Dulcich', 'MIA', '17.8 last week on 8 targets, and Denver allows the 3rd-most TE points; limited Wednesday (knee), and Miami is implied for 10.0; TE12', 'start'],
  [13, 'Dalton Schultz', 'HOU', '11.6 last week on 5 targets, but Pittsburgh allows the 9th-fewest TE points; TE13', 'sit'],
  [14, 'Gunnar Helm', 'TEN', 'Washington allows the most TE points and he played 86% of the snaps last week, but 4 targets and 5.3 a game; TE14', 'sit'],
];

const DST_ROWS = [
  [1, 'Denver Broncos', 'DEN', 'Miami is implied for 10.0, the lowest on the slate, as a 16.5-point underdog with Kyle McCord at quarterback; 13 and 9 the last two', 'start'],
  [2, 'Buffalo Bills', 'BUF', 'New England is implied for 16.5 with Tommy DeVito at quarterback; 22, 12, 15 and 9 the last four', 'start'],
  [3, 'Minnesota Vikings', 'MIN', '12.5 a game, 24 and 12 in two of the last three; Carolina is implied for 18.75', 'start'],
  [4, 'Tampa Bay Buccaneers', 'TB', 'The Chargers are implied for 17.0, and Justin Herbert was limited Wednesday (concussion); 9.7 a game, though 0 and -3 the last two', 'start'],
  [5, 'Houston Texans', 'HOU', 'Pittsburgh is implied for 18.0 with Mason Rudolph first on the depth chart and rain forecast Sunday night; 22 two games ago, though 2 last week', 'start'],
  [6, 'San Francisco 49ers', 'SF', '16 and 18 the last two, 10.7 a game; the Giants are implied for 20.0, and Malik Nabers and Cam Skattebo did not practice Wednesday', 'start'],
  [7, 'Pittsburgh Steelers', 'PIT', '31 last week, 11.4 a game; the 38.5 total is tied for the second lowest on the slate, with rain forecast Sunday night', 'start'],
  [8, 'Green Bay Packers', 'GB', 'New Orleans is implied for 19.0 with Spencer Rattler in line to start; 8.5 a game', 'start'],
];

const RULINGS = [
  [
    'C1',
    [
      ['Joe Burrow', 'QB', 'CIN', 'START', 'Limited Wednesday (ankle) after 8 carries last week; 24.7 a game, and Cincinnati is implied for 24.5 as a 6.5-point favorite, though Cleveland allows the 9th-fewest QB points and light rain is likely.'],
    ],
  ],
  [
    'C2',
    [
      ['Dak Prescott', 'QB', 'DAL', 'START', '34.4, 35.9 and 25.5 the last three, 21.9 a game; the 51.5 total is the second highest on the slate, though Seattle allows the 2nd-fewest QB points.'],
    ],
  ],
  [
    'C3',
    [
      ['Jared Goff', 'QB', 'DET', 'START', 'Detroit implied for 29.5, the highest on the slate, in a 54.5 total, and Atlanta allows the 8th-most QB points; 18.5 a game.'],
    ],
  ],
  [
    'C4',
    [
      ['Brock Purdy', 'QB', 'SF', 'START if active', 'Missed Week 12 and was limited Wednesday (ankle); 22.5 a game, 31.7 and 22.2 his last two, and the Giants allow the 7th-most QB points.'],
      ['Mac Jones', 'QB', 'SF', 'SIT', '16.8 on 100% of the snaps last week in Purdy\'s place, and limited Wednesday himself (ankle); the starter only if Purdy sits.'],
    ],
  ],
  [
    'C5',
    [
      ['Josh Allen', 'QB', 'BUF', 'START', '12.2 and 3.5 the last two, but 21.7 a game on 6.6 carries; Buffalo is implied for 26.0 as a 9.5-point favorite.'],
    ],
  ],
  [
    'C6',
    [
      ['Jayden Daniels', 'QB', 'WAS', 'START', 'Tennessee allows the 3rd-most QB points and Washington is implied for 24.0; 5.9 carries a game, though 7.1 points last week, and thunderstorms with 20 mph wind are forecast.'],
    ],
  ],
  [
    'C7',
    [
      ['C.J. Stroud', 'QB', 'HOU', 'START', '20.4, 20.5 and 24.5 the last three, 20.9 a game, though Pittsburgh allows the 4th-fewest QB points and rain is forecast Sunday night.'],
    ],
  ],
  [
    'C8',
    [
      ['Trevor Lawrence', 'QB', 'JAX', 'START', '18.5 a game and Chicago allows the 13th-most QB points, though rain and 15 mph wind are forecast and Parker Washington did not practice Wednesday.'],
    ],
  ],
  [
    'C9',
    [
      ['Caleb Williams', 'QB', 'CHI', 'START', '25.3 last week, 18.7 a game on 4.8 carries; Chicago implied for 24.25, though Jacksonville allows the 10th-fewest QB points and rain is forecast.'],
    ],
  ],
  [
    'C10',
    [
      ['Patrick Mahomes', 'QB', 'KC', 'START', 'Full practice with no game status for Thursday; 19.0 a game, 35.4 and 25.0 before 7.2 last week, though the Rams allow the 8th-fewest QB points.'],
    ],
  ],
  [
    'C11',
    [
      ['Cam Ward', 'QB', 'TEN', 'START', '26.3, 19.1, 22.2 and 24.4 his last four; Washington allows the 12th-most QB points, though thunderstorms with 20 mph wind are forecast; QB11.'],
    ],
  ],
  [
    'C12',
    [
      ['Sam Darnold', 'QB', 'SEA', 'START', 'Dallas allows the most QB points and Seattle is implied for 29.0; 15.0 last week in his first game since Week 8, 13.4 a game; QB12.'],
    ],
  ],
  [
    'C13',
    [
      ['Jordan Love', 'QB', 'GB', 'SIT', '10.8 and 8.6 his last two, and Christian Watson and Matthew Golden were both limited Wednesday; 18.7 a game, and Green Bay is implied for 24.5 in a dome; QB13.'],
    ],
  ],
  [
    'C14',
    [
      ['Joe Milton III', 'QB', 'PHI', 'SIT', '30.7 last week and Arizona allows the 4th-most QB points, but 13.2 and 6.3 in his other two starts, DeVonta Smith did not practice Wednesday and Dallas Goedert is doubtful in our data; QB14.'],
      ['Tanner McKee', 'QB', 'PHI', 'SIT', 'Full practice Wednesday (rib); second on the depth chart.'],
    ],
  ],
  [
    'C15',
    [
      ['Kirk Cousins', 'QB', 'MIN', 'SIT', '7.4 and 9.2 the last two; Minnesota is implied for 25.75, but Carolina allows the 11th-fewest QB points.'],
      ['Kyler Murray', 'QB', 'MIN', 'SIT', 'Has not played since Week 8; second on the depth chart.'],
    ],
  ],
  [
    'C16',
    [
      ['Bryce Young', 'QB', 'CAR', 'SIT', '20.2 last week, 17.3 a game, but Minnesota allows the fewest QB points and Carolina is implied for 18.75.'],
    ],
  ],
  [
    'C17',
    [
      ['Bo Nix', 'QB', 'DEN', 'SIT', 'Denver is implied for 26.5 as a 16.5-point favorite, but 11.5 and 1.5 the last two, 13.1 a game.'],
    ],
  ],
  [
    'C18',
    [
      ['Michael Penix Jr.', 'QB', 'ATL', 'SIT', 'Detroit allows the 2nd-most QB points and Atlanta is implied for 25.0, but 6.7 last week and 12.8 a game.'],
    ],
  ],
  [
    'C19',
    [
      ['Matthew Stafford', 'QB', 'LAR', 'SIT', '3.6 last week without Puka Nacua and Davante Adams, both on IR; Kansas City allows the 3rd-fewest QB points.'],
    ],
  ],
  [
    'C20',
    [
      ['Justin Herbert', 'QB', 'LAC', 'SIT', 'Limited Wednesday (concussion) after missing Week 12; 12.1 a game, and the Chargers are implied for 17.0.'],
      ['DJ Uiagalelei', 'QB', 'LAC', 'SIT', '3.7 on 100% of the snaps last week; the starter again if Herbert is not cleared.'],
    ],
  ],
  [
    'C21',
    [
      ['Baker Mayfield', 'QB', 'TB', 'SIT', '19.1 and 14.9 the last two, but 10.6 a game; Tampa Bay is implied for 23.5.'],
    ],
  ],
  [
    'C22',
    [
      ['J.J. McCarthy', 'QB', 'NYG', 'SIT', '17.1, 14.2 and 12.6 the last three, 11.1 a game; Malik Nabers did not practice Wednesday.'],
    ],
  ],
  [
    'C23',
    [
      ['Shedeur Sanders', 'QB', 'CLE', 'SIT', 'The starter with Deshaun Watson on IR; 22.7 on 10 carries in his one start, in Week 9, but Cleveland is implied for 18.0 and Harold Fannin Jr. has a concussion.'],
    ],
  ],
  [
    'C24',
    [
      ['Spencer Rattler', 'QB', 'NO', 'SIT', 'Second on the depth chart with Tyler Shough listed as out in our data; 10% of the snaps last week, and New Orleans is implied for 19.0.'],
    ],
  ],
  [
    'C25',
    [
      ['Kedon Slovis', 'QB', 'ARI', 'SIT', 'His coach said Arizona is preparing as if he starts, with Carson Beck doubtful in our data; 6.8 on 24% of the snaps last week, and Arizona is implied for 17.0.'],
      ['Carson Beck', 'QB', 'ARI', 'SIT', 'Did not practice Wednesday (back) and is doubtful in our data; first on the depth chart.'],
    ],
  ],
  [
    'C26',
    [
      ['Tommy DeVito', 'QB', 'NE', 'SIT', '14.7 on 95% of the snaps last week with Drake Maye listed as out in our data; New England is implied for 16.5 as a 9.5-point underdog.'],
    ],
  ],
  [
    'C27',
    [
      ['Kyle McCord', 'QB', 'MIA', 'SIT', '12.8, 3.0 and 9.8 in his three starts with Malik Willis on IR; Miami is implied for 10.0, the lowest on the slate.'],
    ],
  ],
  [
    'C28',
    [
      ['Mason Rudolph', 'QB', 'PIT', 'SIT', '9.7 on 100% of the snaps last week and first on the depth chart; Pittsburgh is implied for 18.0 with rain forecast Sunday night.'],
    ],
  ],
  [
    'C29',
    [
      ['Jalen Hurts', 'QB', 'PHI', 'OUT', 'On IR and expected to miss the rest of the season; the engine still projects 18.4.'],
    ],
  ],
  [
    'C30',
    [
      ['Drake Maye', 'QB', 'NE', 'OUT', 'Listed as out in our data and did not practice Wednesday (fibula), though not on IR; the engine still projects 16.7.'],
    ],
  ],
  [
    'C31',
    [
      ['Deshaun Watson', 'QB', 'CLE', 'OUT', 'Placed on IR Tuesday (knee); the engine still projects 15.2.'],
    ],
  ],
  [
    'C32',
    [
      ['Tyler Shough', 'QB', 'NO', 'OUT', 'Listed as out in our data and did not practice Wednesday (shoulder); his coach said he is uncertain to return this season; the engine still projects 15.1.'],
    ],
  ],
  [
    'C33',
    [
      ['Jaxson Dart', 'QB', 'NYG', 'OUT', 'On IR; the engine still projects 13.4.'],
    ],
  ],
  [
    'C34',
    [
      ['Malik Willis', 'QB', 'MIA', 'OUT', 'On IR (groin); the engine still projects 12.8.'],
    ],
  ],
  [
    'C35',
    [
      ['Jahmyr Gibbs', 'RB', 'DET', 'START', '48.2 last week, 29.9 a game on 22.1 carries; Detroit implied for 29.5, the highest on the slate, and Atlanta allows the 4th-most RB points.'],
    ],
  ],
  [
    'C36',
    [
      ['Christian McCaffrey', 'RB', 'SF', 'START', '22.4 a game on an 18% target share; 13 carries and 6 targets on 84% of the snaps last week, though the Giants allow the 7th-fewest RB points.'],
      ['Kaelon Black', 'RB', 'SF', 'SIT', '3 carries on 16% of the snaps last week; the No. 2 behind McCaffrey.'],
    ],
  ],
  [
    'C37',
    [
      ['Bijan Robinson', 'RB', 'ATL', 'START', '27 carries on 82% of the snaps for 26.3 last week, 20.4 a game; Atlanta implied for 25.0 in a 54.5 total, and Wednesday\'s limited practice was a rest day.'],
    ],
  ],
  [
    'C38',
    [
      ['Chuba Hubbard', 'RB', 'CAR', 'START', '34.2, 26.0 and 44.0 the last three on 27, 27 and 25 carries; Wednesday was a rest day, though Minnesota allows the 5th-fewest RB points.'],
    ],
  ],
  [
    'C39',
    [
      ['Bucky Irving', 'RB', 'TB', 'START', '29.7 last week, 18.9 a game on 18.2 carries; the Chargers allow the 6th-most RB points, and Kenny Gainwell is on IR.'],
      ['Sean Tucker', 'RB', 'TB', 'SIT', '11% of the snaps last week; the only other Tampa Bay back with a recent game, with Gainwell on IR.'],
    ],
  ],
  [
    'C40',
    [
      ['James Cook III', 'RB', 'BUF', 'START', '32 carries for 19.5 last week, 21.9 carries a game; Buffalo implied for 26.0 as a 9.5-point favorite.'],
      ['Ty Johnson', 'RB', 'BUF', 'SIT', 'No carries and 2 targets on 28% of the snaps last week.'],
    ],
  ],
  [
    'C41',
    [
      ['Jonah Coleman', 'RB', 'DEN', 'START', '15 carries and 10 targets for 15.2 last week after 34.9; Denver is a 16.5-point favorite implied for 26.5, and Miami allows the 8th-most RB points.'],
      ['RJ Harvey', 'RB', 'DEN', 'OUT', 'Full practice Wednesday (knee) but still on IR; the engine still projects 11.8.'],
    ],
  ],
  [
    'C42',
    [
      ['Javonte Williams', 'RB', 'DAL', 'START', '29 carries on 84% of the snaps for 33.3 last week, 18.7 a game, though Seattle allows the 8th-fewest RB points.'],
    ],
  ],
  [
    'C43',
    [
      ['Tony Pollard', 'RB', 'TEN', 'START', '20 carries and 5 targets on 96% of the snaps last week with Tyjae Spears on IR; 15.1 a game.'],
    ],
  ],
  [
    'C44',
    [
      ['Rhamondre Stevenson', 'RB', 'NE', 'FLEX', '42.0 last week on 18 carries and 5 targets, though 1.5 the game before; New England is a 9.5-point underdog implied for 16.5.'],
    ],
  ],
  [
    'C45',
    [
      ['D\'Andre Swift', 'RB', 'CHI', 'FLEX', '29.2 last week on 9 carries and 8 targets, but on 49% of the snaps, and Jacksonville allows the 2nd-fewest RB points; Chicago implied for 24.25.'],
      ['Kyle Monangai', 'RB', 'CHI', 'SIT', '8 carries on 36% of the snaps for 15.9 last week; behind Swift.'],
    ],
  ],
  [
    'C46',
    [
      ['Emmett Johnson', 'RB', 'KC', 'FLEX', '35.1, 24.3 and 19.6 on 22, 23 and 17 carries the last three with Kenneth Walker III out, but Walker has no game status for Thursday and the Rams allow the fewest RB points.'],
    ],
  ],
  [
    'C47',
    [
      ['Kenneth Walker III', 'RB', 'KC', 'FLEX', 'Full practice with no game status, in line for his first game since Week 9; 24.5 a game on 19.9 carries, though the Rams allow the fewest RB points and Johnson took 96% of the snaps last week.'],
    ],
  ],
  [
    'C48',
    [
      ['Blake Corum', 'RB', 'LAR', 'FLEX', '32 carries on 74% of the snaps for 28.5 last week, though Kansas City allows the 3rd-fewest RB points.'],
    ],
  ],
  [
    'C49',
    [
      ['Kyren Williams', 'RB', 'LAR', 'FLEX', 'Limited Wednesday (toe) with no game status; 12 carries and 5 targets on 49% of the snaps for 16.5 last week, 16.5 a game.'],
    ],
  ],
  [
    'C50',
    [
      ['Aaron Jones Sr.', 'RB', 'MIN', 'FLEX', 'Carolina allows the most RB points and Minnesota is implied for 25.75; 12.5, 11.3 and 14.0 the last three, though on 41% of the snaps last week.'],
      ['Jordan Mason', 'RB', 'MIN', 'SIT', '12 carries on 52% of the snaps for 13.5 last week, but 7.3 a game on 1.1 targets.'],
    ],
  ],
  [
    'C51',
    [
      ['Jaylen Warren', 'RB', 'PIT', 'FLEX', '20 carries on 67% of the snaps last week, for 5.6; 14.6 a game, though Pittsburgh is implied for 18.0.'],
      ['Rico Dowdle', 'RB', 'PIT', 'SIT', '11 carries on 38% of the snaps last week.'],
    ],
  ],
  [
    'C52',
    [
      ['Josh Jacobs', 'RB', 'GB', 'FLEX if active', 'Limited Wednesday (finger) and has not played since Week 9, when he had 4 carries; New Orleans allows the 3rd-most RB points.'],
      ['Kaleb Johnson', 'RB', 'GB', 'SIT', '8 carries on 52% of the snaps for 4.2 last week; the lead back only if Jacobs sits.'],
    ],
  ],
  [
    'C53',
    [
      ['Omarion Hampton', 'RB', 'LAC', 'FLEX', '22 carries on 68% of the snaps for 19.9 last week, and Kimani Vidal is doubtful in our data, though Tampa Bay allows the 6th-fewest RB points.'],
      ['Kimani Vidal', 'RB', 'LAC', 'SIT', 'Did not practice Wednesday (knee) and is doubtful in our data.'],
    ],
  ],
  [
    'C54',
    [
      ['Chase Brown', 'RB', 'CIN', 'FLEX', '5.8 targets a game and Cincinnati is implied for 24.5, though 8.6 and 4.0 the last two on 59% of the snaps.'],
      ['Samaje Perine', 'RB', 'CIN', 'SIT', '14 carries on 49% of the snaps for 6.4 last week.'],
    ],
  ],
  [
    'C55',
    [
      ['Jacory Croskey-Merritt', 'RB', 'WAS', 'FLEX', '15.7 in each of the last two games on 13 and 12 carries; Tennessee allows the 10th-most RB points, though he played 43% of the snaps last week.'],
      ['Rachaad White', 'RB', 'WAS', 'SIT', '4 carries on 26% of the snaps last week.'],
      ['Austin Ekeler', 'RB', 'WAS', 'SIT', 'Limited Wednesday (knee, ankle); 6 carries and 4 targets on 31% of the snaps last week.'],
    ],
  ],
  [
    'C56',
    [
      ['Zach Charbonnet', 'RB', 'SEA', 'FLEX', '15 carries on 63% of the snaps last week; Seattle is implied for 29.0 and Dallas allows the 5th-most RB points, though 10.0 is his high in his last four games.'],
      ['Jadarian Price', 'RB', 'SEA', 'SIT', '8 carries on 33% of the snaps last week; second on the depth chart.'],
    ],
  ],
  [
    'C57',
    [
      ['Travis Etienne Jr.', 'RB', 'NO', 'FLEX', 'Green Bay allows the 2nd-most RB points; 15 carries and 5 targets for 11.9 last week, though on 39% of the snaps.'],
      ['Alvin Kamara', 'RB', 'NO', 'SIT', 'No carries and 2 targets on 20% of the snaps last week.'],
    ],
  ],
  [
    'C58',
    [
      ['Bhayshul Tuten', 'RB', 'JAX', 'FLEX if active', 'Did not practice Wednesday (ankle, foot) after missing Week 12, and his coach expects to know more by Friday; 15.8 carries a game.'],
      ['Chris Rodriguez Jr.', 'RB', 'JAX', 'SIT', '21.8 on 12 carries and 44% of the snaps last week with Tuten out; a flex only if Tuten sits again.'],
    ],
  ],
  [
    'C59',
    [
      ['Ollie Gordon II', 'RB', 'MIA', 'SIT', '16 carries and 7 targets on 84% of the snaps for 18.3 last week, but limited Wednesday (ankle), and Miami is implied for 10.0, the lowest on the slate; RB25.'],
    ],
  ],
  [
    'C60',
    [
      ['Cam Skattebo', 'RB', 'NYG', 'SIT', 'Did not practice Wednesday (calf); 13 carries on 54% of the snaps for 7.3 last week, and San Francisco allows the 4th-fewest RB points; RB26.'],
      ['Devin Singletary', 'RB', 'NYG', 'SIT', '8 carries on 46% of the snaps last week; Tyrone Tracy Jr. was designated to return from IR Wednesday.'],
    ],
  ],
  [
    'C61',
    [
      ['Tyler Allgeier', 'RB', 'ARI', 'SIT', '21 carries on 76% of the snaps for 16.6 last week, but 1.4 and 2.3 the two games before, and Arizona is implied for 17.0; RB27.'],
    ],
  ],
  [
    'C62',
    [
      ['Quinshon Judkins', 'RB', 'CLE', 'SIT', '12 carries on 42% of the snaps last week; Cincinnati allows the 10th-fewest RB points, and Cleveland is implied for 18.0.'],
      ['Dylan Sampson', 'RB', 'CLE', 'SIT', '3 carries and 5 targets on 58% of the snaps last week.'],
    ],
  ],
  [
    'C63',
    [
      ['Saquon Barkley', 'RB', 'PHI', 'SIT', '5 carries on 17% of the snaps for 0.7 last week and limited Wednesday (neck); 8.1 a game.'],
      ['Will Shipley', 'RB', 'PHI', 'SIT', '10 carries on 83% of the snaps for 4.6 last week; limited Wednesday (foot).'],
    ],
  ],
  [
    'C64',
    [
      ['David Montgomery', 'RB', 'HOU', 'SIT', 'Limited Wednesday (foot); 13 carries on 57% of the snaps for 6.9 last week.'],
      ['Woody Marks', 'RB', 'HOU', 'SIT', '7 carries and 7 targets on 44% of the snaps last week.'],
    ],
  ],
  [
    'C65',
    [
      ['De\'Von Achane', 'RB', 'MIA', 'OUT', 'On IR (knee); the engine still projects 14.0.'],
    ],
  ],
  [
    'C66',
    [
      ['Kenny Gainwell', 'RB', 'TB', 'OUT', 'On IR (shoulder); the engine still projects 9.5.'],
    ],
  ],
  [
    'C67',
    [
      ['James Conner', 'RB', 'ARI', 'OUT', 'On IR (foot) and has not played this season; the engine still projects 10.7.'],
    ],
  ],
  [
    'C68',
    [
      ['Jaxon Smith-Njigba', 'WR', 'SEA', 'START', '38% target share and 26.5 a game, 26.8 last week on 99% of the snaps; Dallas allows the 2nd-most WR points, and Seattle is implied for 29.0.'],
    ],
  ],
  [
    'C69',
    [
      ['Amon-Ra St. Brown', 'WR', 'DET', 'START', '10 targets for 21.6 last week, 30% target share; Detroit implied for 29.5, and Atlanta allows the 8th-most WR points.'],
    ],
  ],
  [
    'C70',
    [
      ['CeeDee Lamb', 'WR', 'DAL', 'START', '20.2 or more in each of his last four games on a 33% target share, though Seattle allows the fewest WR points.'],
    ],
  ],
  [
    'C71',
    [
      ['Ja\'Marr Chase', 'WR', 'CIN', 'START', '8.1 and 2.5 the last two after 31.5 and 34.1, on 9 and 5 targets; 27% target share, and Tee Higgins did not practice Wednesday.'],
    ],
  ],
  [
    'C72',
    [
      ['DeVonta Smith', 'WR', 'PHI', 'START if active', 'Did not practice Wednesday (glute) after 43.0 on 14 targets last week; 39% target share.'],
      ['Makai Lemon', 'WR', 'PHI', 'SIT', '16.1 last week on 6 targets and 87% of the snaps; a flex only if Smith sits.'],
    ],
  ],
  [
    'C73',
    [
      ['Chris Olave', 'WR', 'NO', 'START', '15 and 11 targets the last two for 19.2 and 19.9; Green Bay allows the 7th-most WR points, though Spencer Rattler is in line to start.'],
    ],
  ],
  [
    'C74',
    [
      ['Nico Collins', 'WR', 'HOU', 'START', '14.8 or more in each of his last four games, 16.3 a game, though Pittsburgh allows the 10th-fewest WR points and rain is forecast Sunday night.'],
    ],
  ],
  [
    'C75',
    [
      ['Drake London', 'WR', 'ATL', 'START', '12 and 10 targets the last two for 16.9 and 16.8, 30% target share; Detroit allows the 9th-most WR points in a 54.5 total.'],
    ],
  ],
  [
    'C76',
    [
      ['George Pickens', 'WR', 'DAL', 'START', '43.5, 23.8 and 11.7 the last three on 18, 10 and 9 targets, though Seattle allows the fewest WR points.'],
    ],
  ],
  [
    'C77',
    [
      ['Justin Jefferson', 'WR', 'MIN', 'START', '13 targets in two of his last three games, 31% target share; Minnesota implied for 25.75, and Wednesday\'s limited practice was a rest day.'],
    ],
  ],
  [
    'C78',
    [
      ['Stefon Diggs', 'WR', 'WAS', 'START', 'Tennessee allows the most WR points, and Antonio Williams is out after knee surgery with Terry McLaurin on IR; 13.6 last week, though on 56% of the snaps.'],
    ],
  ],
  [
    'C79',
    [
      ['Jameson Williams', 'WR', 'DET', 'FLEX', '9 targets on 93% of the snaps last week, 19.3 and 14.0 the last two; Detroit implied for 29.5.'],
    ],
  ],
  [
    'C80',
    [
      ['Malik Nabers', 'WR', 'NYG', 'FLEX if active', 'Did not practice Wednesday (heel); 28% target share, and San Francisco allows the 6th-most WR points.'],
    ],
  ],
  [
    'C81',
    [
      ['Christian Watson', 'WR', 'GB', 'FLEX if active', 'Limited Wednesday (concussion, rib); 16.5 last week on 4 targets and 57% of the snaps, 18.2 a game.'],
      ['Savion Williams', 'WR', 'GB', 'SIT', '3 targets on 76% of the snaps last week, third among Green Bay receivers.'],
    ],
  ],
  [
    'C82',
    [
      ['Matthew Golden', 'WR', 'GB', 'FLEX', 'Limited Wednesday (ankle); 27% target share and 16.4 a game, though 4.9 last week on 5 targets.'],
    ],
  ],
  [
    'C83',
    [
      ['Parker Washington', 'WR', 'JAX', 'FLEX if active', 'Did not practice Wednesday (shoulder) after missing Week 12; 17 targets for 18.3 in his last game, 26% target share.'],
      ['Josh Cameron', 'WR', 'JAX', 'SIT', '6 targets on 68% of the snaps for 10.8 last week with Washington out.'],
    ],
  ],
  [
    'C84',
    [
      ['Tee Higgins', 'WR', 'CIN', 'FLEX if active', 'Did not practice Wednesday (hamstring) after missing Week 12; 18.4 a game.'],
      ['Andrei Iosivas', 'WR', 'CIN', 'SIT', '3 targets on 61% of the snaps for 7.1 last week with Higgins out.'],
    ],
  ],
  [
    'C85',
    [
      ['DJ Moore', 'WR', 'BUF', 'FLEX', 'New England allows the 3rd-most WR points and Buffalo is implied for 26.0; 19.4 and 23.1 before 3.5 last week.'],
    ],
  ],
  [
    'C86',
    [
      ['Carnell Tate', 'WR', 'TEN', 'FLEX', '22.1 last week on 9 targets with Wan\'Dale Robinson out (now on IR); limited Wednesday (shoulder, neck), 26% target share.'],
    ],
  ],
  [
    'C87',
    [
      ['Tetairoa McMillan', 'WR', 'CAR', 'FLEX', '19.1 and 13.7 the last two, 25% target share, though Minnesota allows the 4th-fewest WR points.'],
    ],
  ],
  [
    'C88',
    [
      ['Rome Odunze', 'WR', 'CHI', 'FLEX', '26.7 last week on 9 targets and 99% of the snaps; Chicago implied for 24.25, though rain and 15 mph wind are forecast.'],
    ],
  ],
  [
    'C89',
    [
      ['Emeka Egbuka', 'WR', 'TB', 'FLEX', '20.4 last week on 9 targets and 93% of the snaps; the Chargers allow the 12th-most WR points.'],
    ],
  ],
  [
    'C90',
    [
      ['Luther Burden III', 'WR', 'CHI', 'FLEX', '7 targets on 80% of the snaps last week, his highest share in his last four games; 13.5 a game, though 3.3 and 7.5 the last two.'],
    ],
  ],
  [
    'C91',
    [
      ['Mike Evans', 'WR', 'SF', 'FLEX', 'Did not practice Wednesday (Achilles), which his coach called a maintenance day; 8 targets on 67% of the snaps last week, 14.7 a game.'],
    ],
  ],
  [
    'C92',
    [
      ['Jakobi Meyers', 'WR', 'JAX', 'FLEX', '10 and 8 targets the last two for 12.5 and 12.0; limited Wednesday (ankle), and Parker Washington did not practice.'],
    ],
  ],
  [
    'C93',
    [
      ['Deebo Samuel Sr.', 'WR', 'SF', 'FLEX if active', 'Did not practice Wednesday (shoulder); 16.9 last week on 5 carries and 8 targets.'],
      ['Keenan Allen', 'WR', 'SF', 'SIT', '3 targets on 53% of the snaps last week, when Evans and Samuel had 8 each.'],
    ],
  ],
  [
    'C94',
    [
      ['Rashee Rice', 'WR', 'KC', 'FLEX', 'Full practice with no game status; 72% of the snaps last week, his highest share in his last four games, though 3.9 on 5 targets, and the Rams allow the 3rd-fewest WR points.'],
    ],
  ],
  [
    'C95',
    [
      ['Khalil Shakir', 'WR', 'BUF', 'FLEX', 'New England allows the 3rd-most WR points; 9 and 6 targets the last two, 19% target share.'],
    ],
  ],
  [
    'C96',
    [
      ['KC Concepcion', 'WR', 'CLE', 'FLEX', '8 targets in each of his last two games, and 18.8 in Shedeur Sanders\'s one start; limited Wednesday (hamstring).'],
    ],
  ],
  [
    'C97',
    [
      ['Malachi Fields', 'WR', 'NYG', 'FLEX', '24.0 last week on 8 targets and 88% of the snaps; San Francisco allows the 6th-most WR points, and Malik Nabers did not practice Wednesday; WR30.'],
    ],
  ],
  [
    'C98',
    [
      ['Devaughn Vele', 'WR', 'NO', 'SIT', '7 and 8 targets the last two on 89% and 90% of the snaps, but Spencer Rattler is in line to start; WR31.'],
      ['Jordyn Tyson', 'WR', 'NO', 'SIT', '7 targets on 82% of the snaps last week, for 6.8.'],
    ],
  ],
  [
    'C99',
    [
      ['Ladd McConkey', 'WR', 'LAC', 'SIT', '5.8 last week with Justin Herbert out, and Herbert was limited Wednesday (concussion); WR32.'],
    ],
  ],
  [
    'C100',
    [
      ['Jalen Coker', 'WR', 'CAR', 'SIT', '28.2 last week on 7 targets, but 0.3 and 8.7 the two games before, and Minnesota allows the 4th-fewest WR points; WR33.'],
    ],
  ],
  [
    'C101',
    [
      ['Cooper Kupp', 'WR', 'SEA', 'SIT', '13.8 last week and Dallas allows the 2nd-most WR points, but 3.6 targets a game.'],
    ],
  ],
  [
    'C102',
    [
      ['Jaylen Waddle', 'WR', 'DEN', 'SIT', '8 targets on 66% of the snaps last week, but Miami allows the 6th-fewest WR points.'],
      ['Courtland Sutton', 'WR', 'DEN', 'SIT', '8 targets for 1.4 last week after 0.0 the game before.'],
    ],
  ],
  [
    'C103',
    [
      ['DK Metcalf', 'WR', 'PIT', 'SIT', 'Houston allows the 5th-most WR points, but 4 targets in each of the last two games, with rain forecast Sunday night.'],
    ],
  ],
  [
    'C104',
    [
      ['Caleb Douglas', 'WR', 'MIA', 'SIT', '8, 10 and 9 targets the last three, but 10.1, 5.0 and 7.9, and Miami is implied for 10.0.'],
    ],
  ],
  [
    'C105',
    [
      ['Konata Mumpfield', 'WR', 'LAR', 'SIT', 'First on the Rams\' depth chart with Puka Nacua and Davante Adams on IR; 5 targets on 90% of the snaps for 10.9 last week.'],
    ],
  ],
  [
    'C106',
    [
      ['Xavier Worthy', 'WR', 'KC', 'SIT', '0.0 in two of his last three games.'],
      ['Josh Downs', 'WR', 'KC', 'SIT', '4 targets on 30% of the snaps last week.'],
    ],
  ],
  [
    'C107',
    [
      ['Tank Dell', 'WR', 'HOU', 'SIT', '6 targets on 47% of the snaps last week.'],
      ['Marvin Harrison Jr.', 'WR', 'HOU', 'SIT', '16.3 last week on 4 targets; limited Wednesday (hamstring).'],
    ],
  ],
  [
    'C108',
    [
      ['Jordan Addison', 'WR', 'MIN', 'SIT', 'Limited Wednesday (thumb) and has not played since Week 9.'],
    ],
  ],
  [
    'C109',
    [
      ['Jerry Jeudy', 'WR', 'CLE', 'SIT', '18.0 last week on 8 targets, but 6.6 a game; limited Wednesday (hip).'],
      ['Denzel Boston', 'WR', 'CLE', 'SIT', 'Did not practice Wednesday (quadriceps) and has not played since Week 10.'],
    ],
  ],
  [
    'C110',
    [
      ['Chris Godwin Jr.', 'WR', 'TB', 'SIT', '8 targets on 87% of the snaps last week, but 6.5 a game.'],
    ],
  ],
  [
    'C111',
    [
      ['Mack Hollins', 'WR', 'NE', 'SIT', 'Limited Wednesday (ankle); New England is implied for 16.5 with Tommy DeVito at quarterback.'],
    ],
  ],
  [
    'C112',
    [
      ['Simi Fehoko', 'WR', 'ARI', 'SIT', '7 targets on 92% of the snaps last week with Michael Wilson and Kendrick Bourne out (both now on IR); Kedon Slovis is in line to start.'],
    ],
  ],
  [
    'C113',
    [
      ['Elic Ayomanor', 'WR', 'TEN', 'SIT', '10.8 last week on 4 targets, but on 44% of the snaps.'],
    ],
  ],
  [
    'C114',
    [
      ['Treylon Burks', 'WR', 'WAS', 'SIT', 'Limited Wednesday (hip); 2 targets on 57% of the snaps last week, even with Antonio Williams now out.'],
    ],
  ],
  [
    'C115',
    [
      ['Puka Nacua', 'WR', 'LAR', 'OUT', 'On IR after surgery on his right knee; the engine still projects 20.7.'],
    ],
  ],
  [
    'C116',
    [
      ['Davante Adams', 'WR', 'LAR', 'OUT', 'On IR (hamstring), and his practice window was not expected to open this week; the engine still projects 13.5.'],
    ],
  ],
  [
    'C117',
    [
      ['Michael Wilson', 'WR', 'ARI', 'OUT', 'Placed on IR Tuesday (neck); the engine still projects 15.3.'],
    ],
  ],
  [
    'C118',
    [
      ['Antonio Williams', 'WR', 'WAS', 'OUT', 'Had meniscus surgery Tuesday and is listed as out in our data; the engine still projects 10.4.'],
    ],
  ],
  [
    'C119',
    [
      ['Terry McLaurin', 'WR', 'WAS', 'OUT', 'On IR after surgery on a torn patellar tendon; the engine still projects 11.0.'],
    ],
  ],
  [
    'C120',
    [
      ['Wan\'Dale Robinson', 'WR', 'TEN', 'OUT', 'On IR (ankle) and out for the season, his coach said; the engine still projects 10.2.'],
    ],
  ],
  [
    'C121',
    [
      ['A.J. Brown', 'WR', 'NE', 'OUT', 'On IR (hamstring); the engine still projects 9.5.'],
    ],
  ],
  [
    'C122',
    [
      ['Malik Washington', 'WR', 'MIA', 'OUT', 'Placed on IR Tuesday (knee); the engine still projects 8.0.'],
    ],
  ],
  [
    'C123',
    [
      ['Trey McBride', 'TE', 'ARI', 'START', '9 targets on 94% of the snaps for 18.7 last week, 30% target share, though Philadelphia allows the 3rd-fewest TE points and Kedon Slovis is in line to start.'],
    ],
  ],
  [
    'C124',
    [
      ['George Kittle', 'TE', 'SF', 'START', '13.4, 18.4 and 13.5 the last three; 8 targets on 92% of the snaps last week, and San Francisco is implied for 26.5.'],
    ],
  ],
  [
    'C125',
    [
      ['Travis Kelce', 'TE', 'KC', 'START', 'Full practice with no game status; 25.4 and 11.1 the last two on 7 targets each, though the Rams allow the 6th-fewest TE points.'],
    ],
  ],
  [
    'C126',
    [
      ['Harold Fannin Jr.', 'TE', 'CLE', 'START if active', 'Has a concussion and did not practice Wednesday; 7 targets on 85% of the snaps for 10.9 last week, 11.8 a game.'],
      ['Blake Whiteheart', 'TE', 'CLE', 'SIT', '1 target in each of his last three games; no start even if Fannin sits.'],
    ],
  ],
  [
    'C127',
    [
      ['T.J. Hockenson', 'TE', 'MIN', 'START', '11.5 and 18.3 the last two on 7 and 6 targets; Minnesota implied for 25.75.'],
    ],
  ],
  [
    'C128',
    [
      ['Sam LaPorta', 'TE', 'DET', 'START', '14.4 last week on 94% of the snaps; Detroit implied for 29.5, and Atlanta allows the 14th-most TE points.'],
    ],
  ],
  [
    'C129',
    [
      ['Isaiah Likely', 'TE', 'NYG', 'START', '4.5 and 4.0 the last two on 3 and 2 targets, but a 24% target share and 15.0 a game, and Malik Nabers did not practice Wednesday.'],
    ],
  ],
  [
    'C130',
    [
      ['Chig Okonkwo', 'TE', 'WAS', 'START', '7 targets on 74% of the snaps last week, and Antonio Williams is out; full practice Wednesday (neck).'],
    ],
  ],
  [
    'C131',
    [
      ['Kyle Pitts Sr.', 'TE', 'ATL', 'START', 'Detroit allows the 2nd-most TE points in a 54.5 total; 5 targets in each of his last four games, though 7.6 a game.'],
    ],
  ],
  [
    'C132',
    [
      ['Cade Otton', 'TE', 'TB', 'START', '8 targets on 83% of the snaps for 11.0 last week and Tampa Bay is implied for 23.5, though the Chargers allow the 12th-fewest TE points.'],
    ],
  ],
  [
    'C133',
    [
      ['Tucker Kraft', 'TE', 'GB', 'START', '98% of the snaps last week, and New Orleans allows the 6th-most TE points, though 1.9, 2.9 and 3.4 his last three; TE11.'],
    ],
  ],
  [
    'C134',
    [
      ['Greg Dulcich', 'TE', 'MIA', 'START', '17.8 last week on 8 targets, and Denver allows the 3rd-most TE points; limited Wednesday (knee), and Miami is implied for 10.0; TE12.'],
    ],
  ],
  [
    'C135',
    [
      ['Dalton Schultz', 'TE', 'HOU', 'SIT', '11.6 last week on 5 targets, but Pittsburgh allows the 9th-fewest TE points; TE13.'],
    ],
  ],
  [
    'C136',
    [
      ['Gunnar Helm', 'TE', 'TEN', 'SIT', 'Washington allows the most TE points and he played 86% of the snaps last week, but 4 targets and 5.3 a game; TE14.'],
    ],
  ],
  [
    'C137',
    [
      ['Mike Gesicki', 'TE', 'CIN', 'SIT', '2 targets on 31% of the snaps last week.'],
    ],
  ],
  [
    'C138',
    [
      ['Hunter Henry', 'TE', 'NE', 'SIT', '5 targets for 8.8 last week; New England is implied for 16.5.'],
    ],
  ],
  [
    'C139',
    [
      ['Dalton Kincaid', 'TE', 'BUF', 'SIT', '2 targets on 38% of the snaps last week, and New England allows the fewest TE points.'],
    ],
  ],
  [
    'C140',
    [
      ['Brenton Strange', 'TE', 'JAX', 'SIT', 'Did not practice Wednesday (concussion).'],
    ],
  ],
  [
    'C141',
    [
      ['Pat Freiermuth', 'TE', 'PIT', 'SIT', '1 target for 1.1 last week.'],
    ],
  ],
  [
    'C142',
    [
      ['Tyler Higbee', 'TE', 'LAR', 'SIT', '3 targets on 51% of the snaps last week, though Kansas City allows the 8th-most TE points.'],
    ],
  ],
  [
    'C143',
    [
      ['Juwan Johnson', 'TE', 'NO', 'SIT', 'Limited Wednesday (hamstring, wrist) after missing Week 12.'],
    ],
  ],
  [
    'C144',
    [
      ['AJ Barner', 'TE', 'SEA', 'SIT', '6 targets on 100% of the snaps last week, for 5.6; 6.7 a game.'],
    ],
  ],
  [
    'C145',
    [
      ['Evan Engram', 'TE', 'DEN', 'SIT', '0.0 last week on 2 targets.'],
    ],
  ],
  [
    'C146',
    [
      ['Jake Ferguson', 'TE', 'DAL', 'SIT', 'Listed as questionable in our data (knee) and has not played since Week 9.'],
    ],
  ],
  [
    'C147',
    [
      ['Darren Waller', 'TE', 'CAR', 'SIT', 'Did not practice Wednesday (knee); Minnesota allows the 2nd-fewest TE points.'],
    ],
  ],
  [
    'C148',
    [
      ['Dallas Goedert', 'TE', 'PHI', 'SIT', 'Doubtful in our data and expected to miss Sunday (shoulder); 15% of the snaps last week.'],
    ],
  ],
  [
    'C149',
    [
      ['Colston Loveland', 'TE', 'CHI', 'OUT', 'Listed as out in our data and did not practice Wednesday (knee); the engine still projects 8.2.'],
    ],
  ],
  [
    'C150',
    [
      ['Denver Broncos', 'DEF', 'DEN', 'START', 'Miami is implied for 10.0, the lowest on the slate, as a 16.5-point underdog with Kyle McCord at quarterback; 13 and 9 the last two.'],
    ],
  ],
  [
    'C151',
    [
      ['Buffalo Bills', 'DEF', 'BUF', 'START', 'New England is implied for 16.5 with Tommy DeVito at quarterback; 22, 12, 15 and 9 the last four.'],
    ],
  ],
  [
    'C152',
    [
      ['Minnesota Vikings', 'DEF', 'MIN', 'START', '12.5 a game, 24 and 12 in two of the last three; Carolina is implied for 18.75.'],
    ],
  ],
  [
    'C153',
    [
      ['Tampa Bay Buccaneers', 'DEF', 'TB', 'START', 'The Chargers are implied for 17.0, and Justin Herbert was limited Wednesday (concussion); 9.7 a game, though 0 and -3 the last two.'],
    ],
  ],
  [
    'C154',
    [
      ['Houston Texans', 'DEF', 'HOU', 'START', 'Pittsburgh is implied for 18.0 with Mason Rudolph first on the depth chart and rain forecast Sunday night; 22 two games ago, though 2 last week.'],
    ],
  ],
  [
    'C155',
    [
      ['San Francisco 49ers', 'DEF', 'SF', 'START', '16 and 18 the last two, 10.7 a game; the Giants are implied for 20.0, and Malik Nabers and Cam Skattebo did not practice Wednesday.'],
    ],
  ],
  [
    'C156',
    [
      ['Pittsburgh Steelers', 'DEF', 'PIT', 'START', '31 last week, 11.4 a game; the 38.5 total is tied for the second lowest on the slate, with rain forecast Sunday night.'],
    ],
  ],
  [
    'C157',
    [
      ['Green Bay Packers', 'DEF', 'GB', 'START', 'New Orleans is implied for 19.0 with Spencer Rattler in line to start; 8.5 a game.'],
    ],
  ],
];

const DST_TABLE = [
  ['Denver Broncos', 'vs MIA', '10', 'START (DST1)', 'Miami is implied for 10.0, the lowest on the slate, as a 16.5-point underdog with Kyle McCord at quarterback; 13 and 9 the last two.'],
  ['Buffalo Bills', 'at NE', '16.5', 'START (DST2)', 'New England is implied for 16.5 with Tommy DeVito at quarterback; 22, 12, 15 and 9 the last four.'],
  ['Minnesota Vikings', 'vs CAR', '18.75', 'START (DST3)', '12.5 a game, 24 and 12 in two of the last three; Carolina is implied for 18.75.'],
  ['Tampa Bay Buccaneers', 'vs LAC', '17', 'START (DST4)', 'The Chargers are implied for 17.0, and Justin Herbert was limited Wednesday (concussion); 9.7 a game, though 0 and -3 the last two.'],
  ['Houston Texans', 'at PIT', '18', 'START (DST5)', 'Pittsburgh is implied for 18.0 with Mason Rudolph first on the depth chart and rain forecast Sunday night; 22 two games ago, though 2 last week.'],
  ['San Francisco 49ers', 'at NYG', '20', 'START (DST6)', '16 and 18 the last two, 10.7 a game; the Giants are implied for 20.0, and Malik Nabers and Cam Skattebo did not practice Wednesday.'],
  ['Pittsburgh Steelers', 'vs HOU', '20.5', 'START (DST7)', '31 last week, 11.4 a game; the 38.5 total is tied for the second lowest on the slate, with rain forecast Sunday night.'],
  ['Green Bay Packers', 'at NO', '19', 'START (DST8)', 'New Orleans is implied for 19.0 with Spencer Rattler in line to start; 8.5 a game.'],
];

const INJ_OUT = [
  ['Jalen Hurts', 'QB', 'PHI', 'On IR and expected to miss the rest of the season; the engine still projects 18.4.', 'Joe Milton III (SIT, QB14) is first on the depth chart.', 'out', 'C29'],
  ['Drake Maye', 'QB', 'NE', 'Listed as out in our data and did not practice Wednesday (fibula), though not on IR; the engine still projects 16.7.', 'Tommy DeVito (SIT) is first on the depth chart.', 'out', 'C30'],
  ['Deshaun Watson', 'QB', 'CLE', 'Placed on IR Tuesday (knee); the engine still projects 15.2.', 'Shedeur Sanders (SIT) is the starter.', 'out', 'C31'],
  ['Tyler Shough', 'QB', 'NO', 'Listed as out in our data and did not practice Wednesday (shoulder); his coach said he is uncertain to return this season; the engine still projects 15.1.', 'Spencer Rattler (SIT) is next on the depth chart.', 'out', 'C32'],
  ['Jaxson Dart', 'QB', 'NYG', 'On IR; the engine still projects 13.4.', 'J.J. McCarthy (SIT).', 'out', 'C33'],
  ['Malik Willis', 'QB', 'MIA', 'On IR (groin); the engine still projects 12.8.', 'Kyle McCord (SIT).', 'out', 'C34'],
  ['RJ Harvey', 'RB', 'DEN', 'Full practice Wednesday (knee) but still on IR; the engine still projects 11.8.', 'Jonah Coleman (START, RB7).', 'out', 'C41'],
  ['De\'Von Achane', 'RB', 'MIA', 'On IR (knee); the engine still projects 14.0.', 'Ollie Gordon II (SIT, RB25).', 'out', 'C65'],
  ['Kenny Gainwell', 'RB', 'TB', 'On IR (shoulder); the engine still projects 9.5.', 'Bucky Irving (START, RB5) and Sean Tucker (SIT).', 'out', 'C66'],
  ['James Conner', 'RB', 'ARI', 'On IR (foot) and has not played this season; the engine still projects 10.7.', 'Tyler Allgeier (SIT, RB27).', 'out', 'C67'],
  ['Puka Nacua', 'WR', 'LAR', 'On IR after surgery on his right knee; the engine still projects 20.7.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C115'],
  ['Davante Adams', 'WR', 'LAR', 'On IR (hamstring), and his practice window was not expected to open this week; the engine still projects 13.5.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C116'],
  ['Michael Wilson', 'WR', 'ARI', 'Placed on IR Tuesday (neck); the engine still projects 15.3.', 'Simi Fehoko (SIT). No Arizona receiver has a start or flex call.', 'out', 'C117'],
  ['Antonio Williams', 'WR', 'WAS', 'Had meniscus surgery Tuesday and is listed as out in our data; the engine still projects 10.4.', 'Stefon Diggs (START, WR11) and Treylon Burks (SIT).', 'out', 'C118'],
  ['Terry McLaurin', 'WR', 'WAS', 'On IR after surgery on a torn patellar tendon; the engine still projects 11.0.', 'Stefon Diggs (START, WR11).', 'out', 'C119'],
  ['Wan\'Dale Robinson', 'WR', 'TEN', 'On IR (ankle) and out for the season, his coach said; the engine still projects 10.2.', 'Carnell Tate (FLEX, WR19) and Elic Ayomanor (SIT).', 'out', 'C120'],
  ['A.J. Brown', 'WR', 'NE', 'On IR (hamstring); the engine still projects 9.5.', 'Mack Hollins (SIT).', 'out', 'C121'],
  ['Malik Washington', 'WR', 'MIA', 'Placed on IR Tuesday (knee); the engine still projects 8.0.', 'Caleb Douglas (SIT).', 'out', 'C122'],
  ['Colston Loveland', 'TE', 'CHI', 'Listed as out in our data and did not practice Wednesday (knee); the engine still projects 8.2.', 'No other Chicago tight end has a call.', 'out', 'C149'],
];

const INJ_THU = [];

const INJ_INTL = [];

const INJ_ONE = [
  ['Brock Purdy', 'QB', 'SF', 'Missed Week 12 and was limited Wednesday (ankle); 22.5 a game, 31.7 and 22.2 his last two, and the Giants allow the 7th-most QB points.', 'Mac Jones (SIT), the starter only if Purdy sits.', 'gtd', 'C4'],
  ['Josh Jacobs', 'RB', 'GB', 'Limited Wednesday (finger) and has not played since Week 9, when he had 4 carries; New Orleans allows the 3rd-most RB points.', 'Kaleb Johnson (SIT), the lead back only if Jacobs sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C52'],
  ['Bhayshul Tuten', 'RB', 'JAX', 'Did not practice Wednesday (ankle, foot) after missing Week 12, and his coach expects to know more by Friday; 15.8 carries a game.', 'Chris Rodriguez Jr. (SIT), a flex only if Tuten sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C58'],
  ['Malik Nabers', 'WR', 'NYG', 'Did not practice Wednesday (heel); 28% target share, and San Francisco allows the 6th-most WR points.', 'Malachi Fields (FLEX, WR30). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C80'],
  ['Christian Watson', 'WR', 'GB', 'Limited Wednesday (concussion, rib); 16.5 last week on 4 targets and 57% of the snaps, 18.2 a game.', 'Matthew Golden (FLEX, WR15) and Savion Williams (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C81'],
  ['Parker Washington', 'WR', 'JAX', 'Did not practice Wednesday (shoulder) after missing Week 12; 17 targets for 18.3 in his last game, 26% target share.', 'Jakobi Meyers (FLEX, WR25) and Josh Cameron (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C83'],
  ['Tee Higgins', 'WR', 'CIN', 'Did not practice Wednesday (hamstring) after missing Week 12; 18.4 a game.', 'Ja\'Marr Chase (START, WR4) and Andrei Iosivas (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C84'],
  ['Deebo Samuel Sr.', 'WR', 'SF', 'Did not practice Wednesday (shoulder); 16.9 last week on 5 carries and 8 targets.', 'Mike Evans (FLEX, WR24) and Keenan Allen (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C93'],
  ['Harold Fannin Jr.', 'TE', 'CLE', 'Has a concussion and did not practice Wednesday; 7 targets on 85% of the snaps for 10.9 last week, 11.8 a game.', 'Blake Whiteheart (SIT), no start even if Fannin sits. Carry a tight end who kicks off at 4:05p or later.', 'gtd', 'C126'],
  ['Justin Herbert', 'QB', 'LAC', 'Limited Wednesday (concussion) after missing Week 12; 12.1 a game, and the Chargers are implied for 17.0.', 'DJ Uiagalelei (SIT).', 'sit', 'C20'],
  ['Kimani Vidal', 'RB', 'LAC', 'Did not practice Wednesday (knee) and is doubtful in our data.', 'Omarion Hampton (FLEX, RB19). Carry a back who kicks off at 4:05p or later.', 'sit', 'C53'],
  ['Cam Skattebo', 'RB', 'NYG', 'Did not practice Wednesday (calf); 13 carries on 54% of the snaps for 7.3 last week, and San Francisco allows the 4th-fewest RB points; RB26.', 'Devin Singletary (SIT). Carry a back who kicks off at 4:05p or later.', 'sit', 'C60'],
  ['Denzel Boston', 'WR', 'CLE', 'Did not practice Wednesday (quadriceps) and has not played since Week 10.', 'KC Concepcion (FLEX, WR29) and Jerry Jeudy (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C109'],
  ['Brenton Strange', 'TE', 'JAX', 'Did not practice Wednesday (concussion).', 'No other Jacksonville tight end has a call. Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C140'],
  ['Juwan Johnson', 'TE', 'NO', 'Limited Wednesday (hamstring, wrist) after missing Week 12.', 'No other New Orleans tight end has a call. Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C143'],
];

const INJ_LATE = [
  ['DeVonta Smith', 'WR', 'PHI', 'Did not practice Wednesday (glute) after 43.0 on 14 targets last week; 39% target share.', 'Makai Lemon (SIT), a flex only if Smith sits. Carry a receiver who kicks off Sunday night or Monday.', 'gtd', 'C72'],
  ['Carson Beck', 'QB', 'ARI', 'Did not practice Wednesday (back) and is doubtful in our data; first on the depth chart.', 'Kedon Slovis (SIT).', 'sit', 'C25'],
  ['Saquon Barkley', 'RB', 'PHI', '5 carries on 17% of the snaps for 0.7 last week and limited Wednesday (neck); 8.1 a game.', 'Will Shipley (SIT). Carry a back who kicks off Sunday night or Monday.', 'sit', 'C63'],
  ['Jordan Addison', 'WR', 'MIN', 'Limited Wednesday (thumb) and has not played since Week 9.', 'Justin Jefferson (START, WR10). Carry a receiver who kicks off Sunday night or Monday.', 'sit', 'C108'],
  ['Darren Waller', 'TE', 'CAR', 'Did not practice Wednesday (knee); Minnesota allows the 2nd-fewest TE points.', 'No other Carolina tight end has a call. Carry a tight end who kicks off Sunday night or Monday.', 'sit', 'C147'],
  ['Dallas Goedert', 'TE', 'PHI', 'Doubtful in our data and expected to miss Sunday (shoulder); 15% of the snaps last week.', 'No other Philadelphia tight end has a call. Carry a tight end who kicks off Sunday night or Monday.', 'sit', 'C148'],
];

const INJ_NIGHT = [
  ['David Montgomery', 'RB', 'HOU', 'Limited Wednesday (foot); 13 carries on 57% of the snaps for 6.9 last week.', 'Woody Marks (SIT). Carry a back who kicks off Monday.', 'sit', 'C64'],
];

const INJ_MNF = [
  ['Jake Ferguson', 'TE', 'DAL', 'Listed as questionable in our data (knee) and has not played since Week 9.', 'No other Dallas tight end has a call.', 'sit', 'C146'],
];

// Matchup map rows are [team, opponent, qb, rb, wr, te]: the opposing defense's FPA rank, Weeks 1 to 12 (1 = most points allowed).
const MATCHUPS = [
  ['KC', 'at LAR', 25, 32, 30, 27],
  ['LAR', 'vs KC', 30, 30, 31, 8],
  ['CIN', 'at CLE', 24, 24, 24, 10],
  ['CLE', 'vs CIN', 14, 23, 17, 12],
  ['DET', 'at ATL', 8, 4, 8, 14],
  ['ATL', 'vs DET', 2, 17, 9, 2],
  ['GB', 'at NO', 15, 3, 26, 6],
  ['NO', 'vs GB', 28, 2, 7, 28],
  ['JAX', 'at CHI', 13, 13, 21, 25],
  ['CHI', 'vs JAX', 23, 31, 14, 29],
  ['LAC', 'at TB', 27, 27, 18, 9],
  ['TB', 'vs LAC', 21, 6, 12, 21],
  ['SF', 'at NYG', 7, 26, 20, 19],
  ['NYG', 'vs SF', 19, 29, 6, 16],
  ['WAS', 'at TEN', 3, 10, 1, 15],
  ['TEN', 'vs WAS', 12, 21, 19, 1],
  ['MIA', 'at DEN', 16, 11, 25, 3],
  ['DEN', 'vs MIA', 20, 8, 27, 7],
  ['PHI', 'at ARI', 4, 14, 16, 4],
  ['ARI', 'vs PHI', 6, 20, 4, 30],
  ['BUF', 'at NE', 18, 16, 3, 32],
  ['NE', 'vs BUF', 26, 15, 22, 20],
  ['CAR', 'at MIN', 32, 28, 29, 31],
  ['MIN', 'vs CAR', 22, 1, 13, 18],
  ['HOU', 'at PIT', 29, 18, 23, 24],
  ['PIT', 'vs HOU', 17, 19, 5, 26],
  ['DAL', 'at SEA', 31, 25, 32, 23],
  ['SEA', 'vs DAL', 1, 5, 2, 22],
];

const SLOT = (slot) => GAMES.filter((g) => g.slot === slot).map((g) => <GameCard key={g.id} g={g} />);

const QB_NEXT = 'Sits and unranked: Mac Jones, Tanner McKee, Kirk Cousins, Kyler Murray, Bryce Young, Bo Nix, Michael Penix Jr., Matthew Stafford, Justin Herbert, DJ Uiagalelei, Baker Mayfield, J.J. McCarthy, Shedeur Sanders, Spencer Rattler, Kedon Slovis, Carson Beck, Tommy DeVito, Kyle McCord and Mason Rudolph. Out: Jalen Hurts (18.4), Drake Maye (16.7), Deshaun Watson (15.2), Tyler Shough (15.1), Jaxson Dart (13.4) and Malik Willis (12.8). Jordan Love (QB13) and Joe Milton III (QB14) are ranked with sit rulings.';
const RB_NEXT = 'Sits: Quinshon Judkins, Saquon Barkley, David Montgomery, and the handcuffs Kaelon Black, Sean Tucker, Ty Johnson, Kyle Monangai, Jordan Mason, Rico Dowdle, Kaleb Johnson, Kimani Vidal, Samaje Perine, Rachaad White, Austin Ekeler, Jadarian Price, Alvin Kamara, Chris Rodriguez Jr., Devin Singletary, Dylan Sampson, Will Shipley and Woody Marks. Out: De\'Von Achane (14.0), RJ Harvey (11.8), James Conner (10.7) and Kenny Gainwell (9.5). Ollie Gordon II (RB25), Cam Skattebo (RB26) and Tyler Allgeier (RB27) are ranked with sit rulings.';
const WR_NEXT = 'Sits: Makai Lemon, Savion Williams, Josh Cameron, Andrei Iosivas, Keenan Allen, Jordyn Tyson, Cooper Kupp, Jaylen Waddle, Courtland Sutton, DK Metcalf, Caleb Douglas, Konata Mumpfield, Xavier Worthy, Josh Downs, Tank Dell, Marvin Harrison Jr., Jordan Addison, Jerry Jeudy, Denzel Boston, Chris Godwin Jr., Mack Hollins, Simi Fehoko, Elic Ayomanor and Treylon Burks. Out: Puka Nacua (20.7), Michael Wilson (15.3), Davante Adams (13.5), Terry McLaurin (11.0), Antonio Williams (10.4), Wan\'Dale Robinson (10.2), A.J. Brown (9.5) and Malik Washington (8.0). Devaughn Vele (WR31), Ladd McConkey (WR32) and Jalen Coker (WR33) are ranked with sit rulings.';
const TE_NEXT = 'Sits: Blake Whiteheart, Mike Gesicki, Hunter Henry, Dalton Kincaid, Brenton Strange, Pat Freiermuth, Tyler Higbee, Juwan Johnson, AJ Barner, Evan Engram, Jake Ferguson, Darren Waller and Dallas Goedert. Out: Colston Loveland (8.2). Dalton Schultz (TE13) and Gunnar Helm (TE14) are ranked with sit rulings.';
const DST_TIER_NEXT = 'Every D/ST in the top eight has a ruling. Cincinnati faces Cleveland at 18 with Shedeur Sanders starting and has 7.8 a game, so it is the next one up if yours is gone.';

const ALREADY_OUT = ['Gardner Minshew II (ARI QB, IR)', 'Jeremiyah Love (ARI RB, IR)', 'Trey Benson (ARI RB, IR)', 'Bam Knight (ARI RB, doubtful in our data)', 'Kendrick Bourne (ARI WR, IR)', 'Jalen Brooks (ARI WR, IR)', 'Brian Robinson Jr. (ATL RB, IR)', 'Xavier Legette (CAR WR, IR)', 'Cole Kmet (CHI TE, IR)', 'Erick All Jr. (CIN TE, IR)', 'Isiah Pacheco (DET RB, IR)', 'Jayden Reed (GB WR, IR)', 'Jawhar Jordan (HOU RB, listed out in our data)', 'Jaylin Noel (HOU WR, IR)', 'Jayden Higgins (HOU WR, IR)', 'Tyquan Thornton (KC WR, IR)', 'Jalen Royals (KC WR, IR)', 'Trey Lance (LAC QB, IR)', 'Davis Allen (LAR TE, IR)', 'Terrance Ferguson (LAR TE, IR)', 'TreVeyon Henderson (NE RB, IR)', 'Romeo Doubs (NE WR, IR)', 'Tyrone Tracy Jr. (NYG RB, IR, designated to return)', 'Tank Bigsby (PHI RB, IR)', 'Dontayvion Wicks (PHI WR, IR)', 'Drew Lock (SEA QB, IR)', 'Ricky Pearsall (SF WR, IR)', 'Christian Kirk (SF WR, IR)', 'Jalen McMillan (TB WR, IR)', 'Tyjae Spears (TEN RB, IR)', 'Jeremy McNichols (WAS RB, out for the season)'];

// Handcuff rows are [team, starter and status, handcuff, verdict].

const HANDCUFFS = [
  ['KC', 'Kenneth Walker III: full practice with no game status, has not played since Week 9.', 'Emmett Johnson', 'FLEX, RB12. 35.1, 24.3 and 19.6 on 22, 23 and 17 carries the last three with Kenneth Walker III out, but Walker has no game status for Thursday and the Rams allow the fewest RB points.'],
  ['LAR', 'Kyren Williams: limited Wednesday (toe), 49% of the snaps last week.', 'Blake Corum', 'FLEX, RB14. 32 carries on 74% of the snaps for 28.5 last week, though Kansas City allows the 3rd-fewest RB points.'],
  ['JAX', 'Bhayshul Tuten: did not practice Wednesday (ankle, foot) after missing Week 12.', 'Chris Rodriguez Jr.', 'SIT. 21.8 on 12 carries and 44% of the snaps last week with Tuten out; a flex only if Tuten sits again.'],
  ['GB', 'Josh Jacobs: limited Wednesday (finger), has not played since Week 9.', 'Kaleb Johnson', 'SIT. 8 carries on 52% of the snaps for 4.2 last week; the lead back only if Jacobs sits.'],
  ['NYG', 'Cam Skattebo: did not practice Wednesday (calf).', 'Devin Singletary', 'SIT. 8 carries on 46% of the snaps last week; Tyrone Tracy Jr. was designated to return from IR Wednesday.'],
  ['PHI', 'Saquon Barkley: limited Wednesday (neck), 17% of the snaps last week.', 'Will Shipley', 'SIT. 10 carries on 83% of the snaps for 4.6 last week; limited Wednesday (foot).'],
  ['HOU', 'David Montgomery: limited Wednesday (foot).', 'Woody Marks', 'SIT. 7 carries and 7 targets on 44% of the snaps last week.'],
  ['LAC', 'Omarion Hampton: 22 carries last week.', 'Kimani Vidal', 'SIT. Did not practice Wednesday (knee) and is doubtful in our data.'],
  ['TB', 'Bucky Irving: 15 carries last week; Kenny Gainwell is on IR.', 'Sean Tucker', 'SIT. 11% of the snaps last week; the only other Tampa Bay back with a recent game, with Gainwell on IR.'],
  ['CHI', 'D\'Andre Swift: 49% of the snaps last week.', 'Kyle Monangai', 'SIT. 8 carries on 36% of the snaps for 15.9 last week; behind Swift.'],
  ['MIN', 'Aaron Jones Sr.: 41% of the snaps last week.', 'Jordan Mason', 'SIT. 12 carries on 52% of the snaps for 13.5 last week, but 7.3 a game on 1.1 targets.'],
  ['CIN', 'Chase Brown: 59% of the snaps last week.', 'Samaje Perine', 'SIT. 14 carries on 49% of the snaps for 6.4 last week.'],
  ['PIT', 'Jaylen Warren: 67% of the snaps last week.', 'Rico Dowdle', 'SIT. 11 carries on 38% of the snaps last week.'],
  ['SF', 'Christian McCaffrey: 84% of the snaps last week.', 'Kaelon Black', 'SIT. 3 carries on 16% of the snaps last week; the No. 2 behind McCaffrey.'],
  ['SEA', 'Zach Charbonnet: 63% of the snaps last week.', 'Jadarian Price', 'SIT. 8 carries on 33% of the snaps last week; second on the depth chart.'],
  ['WAS', 'Jacory Croskey-Merritt: 43% of the snaps last week.', 'Rachaad White', 'SIT. 4 carries on 26% of the snaps last week.'],
  ['NO', 'Travis Etienne Jr.: 39% of the snaps last week.', 'Alvin Kamara', 'SIT. No carries and 2 targets on 20% of the snaps last week.'],
  ['CLE', 'Quinshon Judkins: 42% of the snaps last week.', 'Dylan Sampson', 'SIT. 3 carries and 5 targets on 58% of the snaps last week.'],
];

// IDP rows are [player, team, position, opponent, note].

const IDP_TABLE = [
  ['Carson Schwesinger', 'CLE', 'LB', 'vs CIN', '10.7 a game, 22.5, 11.5 and 19.5 the last three'],
  ['Alex Singleton', 'DEN', 'LB', 'vs MIA', '10.7 a game, 12.0 and 11.0 the last two'],
  ['Arvell Reese', 'NYG', 'LB', 'vs SF', '10.4 a game, though 8.5, 7.5 and 3.5 the last three'],
  ['Ernest Jones IV', 'SEA', 'LB', 'vs DAL (Monday night)', '9.6 a game, 6.0, 7.5 and 10.5 the last three'],
  ['Devin Lloyd', 'CAR', 'LB', 'at MIN', '10.3 a game, 14.0, 5.0 and 5.5 the last three'],
  ['Josiah Trotter', 'TB', 'LB', 'vs LAC', '10.2 a game, 11.0 and 13.0 the last two; full practice Wednesday (oblique)'],
  ['Evan Williams', 'GB', 'S', 'at NO', '10.1 a game, 11.5, 6.0 and 8.5 the last three'],
  ['Greg Rousseau', 'BUF', 'LB', 'at NE', '10.0 a game, 11.0 and 8.5 the last two'],
];

const IDP_AVOID = 'Blake Cashman did not practice Wednesday (back) and is listed as questionable in our data, and Zack Baun is on IR (back). Jacob Rodriguez (hand) and Jevon Holland (groin) were limited Wednesday; check both before you start them.';

const SLEEPERS = [
  ['Cam Ward', 'START, QB11. 26.3, 19.1, 22.2 and 24.4 his last four; Washington allows the 12th-most QB points, though thunderstorms with 20 mph wind are forecast; QB11.', 'QB'],
  ['Jacory Croskey-Merritt', 'FLEX, RB21. 15.7 in each of the last two games on 13 and 12 carries; Tennessee allows the 10th-most RB points, though he played 43% of the snaps last week.', 'RB'],
  ['Malachi Fields', 'FLEX, WR30. 24.0 last week on 8 targets and 88% of the snaps; San Francisco allows the 6th-most WR points, and Malik Nabers did not practice Wednesday; WR30.', 'WR'],
  ['KC Concepcion', 'FLEX, WR29. 8 targets in each of his last two games, and 18.8 in Shedeur Sanders\'s one start; limited Wednesday (hamstring).', 'WR'],
  ['Cade Otton', 'START, TE10. 8 targets on 83% of the snaps for 11.0 last week and Tampa Bay is implied for 23.5, though the Chargers allow the 12th-fewest TE points.', 'TE'],
];

const FADES = [
  ['Jordan Love', 'SIT, QB13. 10.8 and 8.6 his last two, and Christian Watson and Matthew Golden were both limited Wednesday; 18.7 a game, and Green Bay is implied for 24.5 in a dome; QB13.', 'QB'],
  ['Saquon Barkley', 'SIT. 5 carries on 17% of the snaps for 0.7 last week and limited Wednesday (neck); 8.1 a game.', 'RB'],
  ['Ollie Gordon II', 'SIT, RB25. 16 carries and 7 targets on 84% of the snaps for 18.3 last week, but limited Wednesday (ankle), and Miami is implied for 10.0, the lowest on the slate; RB25.', 'RB'],
  ['DK Metcalf', 'SIT. Houston allows the 5th-most WR points, but 4 targets in each of the last two games, with rain forecast Sunday night.', 'WR'],
  ['Dalton Kincaid', 'SIT. 2 targets on 38% of the snaps last week, and New England allows the fewest TE points.', 'TE'],
];

const PIVOTS = [
  ['Brock Purdy out', 'Mac Jones (SIT), the starter only if Purdy sits.'],
  ['Josh Jacobs out', 'Kaleb Johnson (SIT), the lead back only if Jacobs sits. Carry a back who kicks off at 4:05p or later.'],
  ['Bhayshul Tuten out', 'Chris Rodriguez Jr. (SIT), a flex only if Tuten sits. Carry a back who kicks off at 4:05p or later.'],
  ['DeVonta Smith out', 'Makai Lemon (SIT), a flex only if Smith sits. Carry a receiver who kicks off Sunday night or Monday.'],
  ['Malik Nabers out', 'Malachi Fields (FLEX, WR30). Carry a receiver who kicks off at 4:05p or later.'],
  ['Christian Watson out', 'Matthew Golden (FLEX, WR15) and Savion Williams (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Parker Washington out', 'Jakobi Meyers (FLEX, WR25) and Josh Cameron (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Tee Higgins out', 'Ja\'Marr Chase (START, WR4) and Andrei Iosivas (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Deebo Samuel Sr. out', 'Mike Evans (FLEX, WR24) and Keenan Allen (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Harold Fannin Jr. out', 'Blake Whiteheart (SIT), no start even if Fannin sits. Carry a tight end who kicks off at 4:05p or later.'],
  ['Jalen Hurts out (already)', 'Joe Milton III (SIT, QB14) is first on the depth chart.'],
  ['Drake Maye out (already)', 'Tommy DeVito (SIT) is first on the depth chart.'],
  ['Deshaun Watson out (already)', 'Shedeur Sanders (SIT) is the starter.'],
  ['Tyler Shough out (already)', 'Spencer Rattler (SIT) is next on the depth chart.'],
  ['Jaxson Dart out (already)', 'J.J. McCarthy (SIT).'],
  ['Malik Willis out (already)', 'Kyle McCord (SIT).'],
  ['RJ Harvey out (already)', 'Jonah Coleman (START, RB7).'],
  ['De\'Von Achane out (already)', 'Ollie Gordon II (SIT, RB25).'],
  ['Kenny Gainwell out (already)', 'Bucky Irving (START, RB5) and Sean Tucker (SIT).'],
  ['James Conner out (already)', 'Tyler Allgeier (SIT, RB27).'],
  ['Puka Nacua out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Davante Adams out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Michael Wilson out (already)', 'Simi Fehoko (SIT). No Arizona receiver has a start or flex call.'],
  ['Antonio Williams out (already)', 'Stefon Diggs (START, WR11) and Treylon Burks (SIT).'],
  ['Terry McLaurin out (already)', 'Stefon Diggs (START, WR11).'],
  ['Wan\'Dale Robinson out (already)', 'Carnell Tate (FLEX, WR19) and Elic Ayomanor (SIT).'],
  ['A.J. Brown out (already)', 'Mack Hollins (SIT).'],
  ['Malik Washington out (already)', 'Caleb Douglas (SIT).'],
  ['Colston Loveland out (already)', 'No other Chicago tight end has a call.'],
];

const CHECK_THU = [
  ['Nobody on this card has an if-active call.', 'The Kansas City at the Rams starts are Patrick Mahomes and Travis Kelce.'],
  ['Everyone else on the card.', 'Thursday locks first: make any swap between the 6:45p ET inactives and the 8:15p ET kickoff.'],
];

const CHECK_ONE = [
  ['Brock Purdy (SF QB).', 'Active: START. Out: Mac Jones (SIT), the starter only if Purdy sits.'],
  ['Josh Jacobs (GB RB).', 'Active: FLEX. Out: Kaleb Johnson (SIT), the lead back only if Jacobs sits. Carry a back who kicks off at 4:05p or later.'],
  ['Bhayshul Tuten (JAX RB).', 'Active: FLEX. Out: Chris Rodriguez Jr. (SIT), a flex only if Tuten sits. Carry a back who kicks off at 4:05p or later.'],
  ['Malik Nabers (NYG WR).', 'Active: FLEX. Out: Malachi Fields (FLEX, WR30). Carry a receiver who kicks off at 4:05p or later.'],
  ['Christian Watson (GB WR).', 'Active: FLEX. Out: Matthew Golden (FLEX, WR15) and Savion Williams (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Parker Washington (JAX WR).', 'Active: FLEX. Out: Jakobi Meyers (FLEX, WR25) and Josh Cameron (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Tee Higgins (CIN WR).', 'Active: FLEX. Out: Ja\'Marr Chase (START, WR4) and Andrei Iosivas (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Deebo Samuel Sr. (SF WR).', 'Active: FLEX. Out: Mike Evans (FLEX, WR24) and Keenan Allen (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Harold Fannin Jr. (CLE TE).', 'Active: START. Out: Blake Whiteheart (SIT), no start even if Fannin sits. Carry a tight end who kicks off at 4:05p or later.'],
  ['Sits either way.', 'Justin Herbert, Kimani Vidal, Cam Skattebo, Denzel Boston, Brenton Strange and Juwan Johnson.'],
];

const CHECK_LATE = [
  ['DeVonta Smith (PHI WR).', 'Active: START. Out: Makai Lemon (SIT), a flex only if Smith sits. Carry a receiver who kicks off Sunday night or Monday.'],
  ['Sits either way.', 'Carson Beck, Saquon Barkley, Jordan Addison, Darren Waller and Dallas Goedert.'],
];

const CHECK_SNF = [
  ['Nobody on this card has an if-active call.', 'The Houston at Pittsburgh starts are C.J. Stroud, Nico Collins, the Houston Texans D/ST and the Pittsburgh Steelers D/ST.'],
  ['Sits either way.', 'David Montgomery.'],
];

const CHECK_MNF = [
  ['Nobody on this card has an if-active call.', 'The Dallas at Seattle starts are Dak Prescott, Sam Darnold, Javonte Williams, Jaxon Smith-Njigba, CeeDee Lamb and George Pickens.'],
  ['Sits either way.', 'Jake Ferguson.'],
  ['Everyone else on the card.', 'Monday is the last window, so a scratch here has no later game to pivot to.'],
];

const Body = () => (
  <>
    <HeroBanner />

    <Lead>
      Fourteen games, Thursday through Monday. Baltimore, Indianapolis, Las Vegas and the Jets are on bye, so 28 teams play. The Thursday opener is Kansas City at the Rams at 8:15p ET, and Dallas at Seattle closes the week Monday at 8:15p ET.
      Deshaun Watson went on IR Tuesday (knee), and Shedeur Sanders is the starter in Cleveland. Tyler Shough is listed as out in our data (shoulder). Puka Nacua and Davante Adams are on IR. Justin Herbert missed Week 12 and was limited Wednesday (concussion). Every call is here.
    </Lead>

    <Note title="Read this first">
      <strong>Lines are from our database as of Dec 3, 8:26am ET. Weather as of 6:21am ET. Practice notes are the Wednesday reports. Kansas City and the Rams have their final Thursday-game report. The Sunday and Monday teams had posted no game statuses at writing, so a status for one of their players is from the data feed and reads &quot;in our data&quot;.</strong>{' '}
      News since last week&apos;s report:
      <Box component="ul" sx={{ pl: 2.5, m: '8px 0 0 !important' }}>
        <li>Kansas City at the Rams (Thursday): Kenneth Walker III practiced in full with no game status and is in line for his first game since Week 9; Emmett Johnson had 22, 23 and 17 carries the last three weeks. Patrick Mahomes, Travis Kelce and Rashee Rice have no game status. Kyren Williams was limited Wednesday (toe) with no game status. Puka Nacua and Davante Adams are on IR.</li>
        <li>Cleveland: Deshaun Watson went on IR Tuesday (knee), and Shedeur Sanders is the starter. Harold Fannin Jr. has a concussion and did not practice Wednesday.</li>
        <li>New Orleans: Tyler Shough is listed as out in our data (shoulder), and his coach said he is uncertain to return this season. Spencer Rattler is next on the depth chart.</li>
        <li>Arizona: Carson Beck did not practice Wednesday (back), and his coach said the team is preparing as if Kedon Slovis starts. Michael Wilson (neck) and Kendrick Bourne went on IR Tuesday.</li>
        <li>San Francisco: Brock Purdy missed Week 12 and was limited Wednesday (ankle). Mike Evans (Achilles, a maintenance day per his coach) and Deebo Samuel Sr. (shoulder) did not practice.</li>
        <li>The Chargers: Justin Herbert missed Week 12 and was limited Wednesday (concussion).</li>
        <li>Philadelphia: DeVonta Smith did not practice Wednesday (glute). Dallas Goedert is doubtful in our data and expected to miss Sunday (shoulder). Saquon Barkley was limited (neck).</li>
        <li>Cincinnati: Tee Higgins did not practice Wednesday (hamstring) after missing Week 12. Joe Burrow was limited (ankle).</li>
        <li>Jacksonville: Bhayshul Tuten (ankle, foot) and Parker Washington (shoulder) did not practice Wednesday after missing Week 12. Brenton Strange did not practice (concussion).</li>
        <li>The Giants: Malik Nabers (heel) and Cam Skattebo (calf) did not practice Wednesday.</li>
        <li>Green Bay: Josh Jacobs (finger), Christian Watson (concussion, rib) and Matthew Golden (ankle) were limited Wednesday.</li>
        <li>Washington: Antonio Williams had meniscus surgery Tuesday and is listed as out in our data.</li>
        <li>Seattle: Sam Darnold returned in Week 12, and Drew Lock went on IR Tuesday.</li>
        <li>Tampa Bay: Kenny Gainwell is on IR (shoulder).</li>
      </Box>
      Re-check the Thursday through Monday reports and the inactives before you lock anything. Every window below says
      when the inactives drop. Every time on this page is Eastern.
    </Note>

    <P>
      Scoring is PPR. Baltimore, Indianapolis, Las Vegas and the Jets are on bye, so 28 teams play.
      Where an engine projection is a placeholder (an injured or inactive player the model still scores),
      I say so and lean on usage.
    </P>
    <RailList
      items={[
        ['FPA rank', '1 means the defense allows the most points to that position (a good matchup), 32 the fewest (tough). Weeks 1 to 12.'],
        ['Verdicts', 'START, FLEX, SIT and OUT are the rulings. "If active" calls are void if the player does not appear, and they sit in the game-time group of each card.'],
        ['Tiers', 'QB 14, RB 27, WR 33, TE 14 and D/ST 8, in the order I rank them. A player ranked without a ruling says so.'],
        ['Ruling links', 'Every call on a card links to its Darkness Ruling (C1 to C157) with the reason.'],
      ]}
    />

    <JumpGrid games={GAMES} />

    <H2>The Slate Board</H2>
    <P>
      Every game, in kickoff order with Thursday first: line, total, weather and both implied totals on
      one scale. Filled bars are the favorites. Detroit at Atlanta has the highest total, 54.5, then
      Dallas at Seattle at 51.5 and San Francisco at the Giants at 46.5. Miami at Denver has the lowest, 36.5,
      then Philadelphia at Arizona and Houston at Pittsburgh at 38.5, and the Chargers at Tampa Bay at 40.5.
      Detroit (29.5) and Seattle (29.0) have the highest implied totals, then San Francisco and Denver at 26.5,
      Buffalo (26.0), Minnesota (25.75) and Atlanta (25.0). Miami has the lowest, 10.0, then New England at 16.5,
      the Chargers and Arizona at 17.0, and Cleveland and Pittsburgh at 18.0. Denver (-16.5), Buffalo (-9.5)
      and Minnesota (-7) are the biggest favorites, then Cincinnati, Tampa Bay, San Francisco and Seattle at -6.5.
      Nine of the 14 favorites are on the road: Buffalo -9.5 at New England, Cincinnati -6.5 at Cleveland,
      San Francisco -6.5 at the Giants, Green Bay -5.5 at New Orleans, Detroit -4.5 at Atlanta, Philadelphia -4.5
      at Arizona, Washington -3.5 at Tennessee, Houston -2.5 at Pittsburgh and Kansas City -1.5 at the Rams.
    </P>
    <SlateBoard games={GAMES} />
    <P>
      The Rams, New Orleans and Minnesota play indoors. Atlanta and Arizona have retractable roofs. Outside,
      Atlanta is 68F with 10 mph wind and an 88% chance of showers and thunderstorms, and Arizona is 61F and sunny.
      Rain is in the forecast for five games: Tennessee (69F, 20 mph wind, 96% chance of showers and
      thunderstorms), Chicago (52F, 15 mph wind, 96% chance of rain), Pittsburgh Sunday night (55F, 14 mph wind,
      99% chance of light rain), Cleveland (56F, 8 mph wind, 78% chance of light rain), and Atlanta if the roof is
      open. Denver is 35F with a 34% chance of snow showers. Tampa Bay is 82F and sunny, the Giants 54F and mostly
      cloudy, New England 44F and partly sunny, and Seattle 46F and partly sunny Monday night. The rain in Tennessee,
      Chicago, Pittsburgh and Cleveland is already counted in the rulings for those games.
    </P>

    <H2>The Matchup Map</H2>
    <P>
      Every offense playing this week, by the defense it faces. Each number is that defense&apos;s rank in fantasy points allowed to the position over Weeks 1 to 12: 1 allows the most, 32 the fewest. Ranks 1 to 8 are tinted green as soft matchups, and ranks 25 to 32 red as tough ones. The softest draws: Seattle&apos;s passing game against Dallas (1st to quarterbacks, 2nd to receivers), Washington&apos;s against Tennessee (3rd and 1st), Minnesota&apos;s backs against Carolina (1st) and Tennessee&apos;s tight ends against Washington (1st).
    </P>
    <MatchupGrid rows={MATCHUPS} />

    <H2>The Injury Board</H2>
    <P>
      The practice notes here are the Wednesday reports. The decision rules are simple, and I apply them
      the same way to every name on this page.
    </P>
    <RailList
      color="var(--warning)"
      items={[
        ['"If active" calls', 'are void if the player does not appear. A call that turns on a practice report carries that injury on its card.'],
        ['Engine placeholders', 'Hurts, Maye, Watson, Shough, Dart, Willis, Harvey, Achane, Gainwell, Conner, Nacua, Adams, Michael Wilson, Antonio Williams, McLaurin, Wan\'Dale Robinson, A.J. Brown, Malik Washington and Loveland carry a projection. Each has an OUT ruling here, so the projection is a placeholder.'],
        ['Byes', 'Baltimore, Indianapolis, Las Vegas and the Jets are on bye, so 28 teams play.'],
      ]}
    />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 2 }}>
      <Chip tone="var(--accent)">Thursday: about 6:45p ET</Chip>
      <Chip tone="var(--accent)">Sunday 1:00p games: about 11:30a ET</Chip>
      <Chip tone="var(--accent)">4:05p / 4:25p: about 2:35p / 2:55p ET</Chip>
      <Chip tone="var(--accent)">SNF: about 6:50p ET</Chip>
      <Chip tone="var(--accent)">MNF: about 6:45p ET Monday</Chip>
    </Box>

    <InjuryGroup title="Out, or treat as out" when="Engine projections for these players are placeholders." rows={INJ_OUT} />
    {INJ_THU.length ? <InjuryGroup title="Thursday" when="Inactives about 6:45p ET Thursday" rows={INJ_THU} /> : null}
    {INJ_INTL.length ? <InjuryGroup title="International" when="Inactives about 90 minutes before kickoff" rows={INJ_INTL} /> : null}
    {INJ_ONE.length ? <InjuryGroup title="Sunday 1:00p games" when="Inactives about 11:30a ET" rows={INJ_ONE} /> : null}
    {INJ_LATE.length ? <InjuryGroup title="Late window" when="Inactives about 2:35p / 2:55p ET" rows={INJ_LATE} /> : null}
    {INJ_NIGHT.length ? <InjuryGroup title="Sunday night" when="Inactives about 6:50p ET" rows={INJ_NIGHT} /> : null}
    {INJ_MNF.length ? <InjuryGroup title="Monday night" when="Inactives about 6:45p ET Monday; no later window" rows={INJ_MNF} /> : null}
    <Box component="h3" sx={{ m: '24px 0 8px !important', fontSize: '1.15rem !important' }}>Already out for the week or longer</Box>
    <Box component="p" sx={{ mt: '0 !important', fontSize: '0.92rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
      {ALREADY_OUT.join('; ')}.
    </Box>

    <H2>Thursday Night</H2>
    <P>
      Kansas City at the Rams kicks off at 8:15p ET, indoors at SoFi Stadium. Inactives drop about 6:45p ET Thursday.
    </P>
    {SLOT('thu')}

    <H2>The 1:00p Window</H2>
    <P>
      Seven games at 1:00p ET: Cincinnati at Cleveland, Detroit at Atlanta, Green Bay at New Orleans, Jacksonville at Chicago, the Chargers at Tampa Bay, San Francisco at the Giants and Washington at Tennessee. Nothing kicks between 1:00p and 4:05p, so a 1:00p decision needs a 4:05p-or-later swap on your bench. Inactives drop about 11:30a ET. Rain is forecast in Cleveland (78% chance of light rain), Chicago (96% chance of rain, 15 mph wind) and Tennessee (96% chance of showers and thunderstorms, 20 mph wind). Atlanta has a retractable roof, and outside it is 68F with an 88% chance of showers and thunderstorms.
    </P>
    {SLOT('one')}

    <H2>Late Window</H2>
    <P>
      Four games. Miami at Denver and Philadelphia at Arizona kick off at 4:05p, and Buffalo at New England and Carolina at Minnesota kick off at 4:25p. Inactives drop about 2:35p ET for the 4:05p games and about 2:55p ET for the 4:25p games. Denver is 35F with a 34% chance of snow showers.
    </P>
    {SLOT('late')}

    <H2>Prime Time</H2>
    <P>
      Sunday night is Houston at Pittsburgh at 8:20p ET. Inactives drop about 6:50p ET Sunday, and Pittsburgh is 55F with
      14 mph wind and a 99% chance of light rain. Monday night is Dallas at Seattle at 8:15p ET, the last window.
      Inactives drop about 6:45p ET Monday. The Sunday and Monday teams had posted no game statuses at writing, so hold both reads loosely.
    </P>
    {SLOT('prime')}

    <H2>Position Tiers</H2>
    <P>
      The rankings for the Thursday through Monday slate. The bands follow my written verdict on each
      player: START, FLEX or SIT. A player I ranked without a ruling is listed under RANKED, NO CALL. The
      note under each name is the reason from his ruling.
    </P>
    <H3>Quarterback, top 14</H3>
    <TierBoard pos="QB" rows={QB_ROWS} next={QB_NEXT} />
    <H3>Running back, top 27</H3>
    <TierBoard pos="RB" rows={RB_ROWS} next={RB_NEXT} />
    <H3>Wide receiver, top 33</H3>
    <TierBoard pos="WR" rows={WR_ROWS} next={WR_NEXT} />
    <H3>Tight end, top 14</H3>
    <TierBoard pos="TE" rows={TE_ROWS} next={TE_NEXT} />
    <H3>D/ST, top 8</H3>
    <TierBoard pos="DST" rows={DST_ROWS} next={DST_TIER_NEXT} />

    <H2>Handcuff Board</H2>
    <P>
      The starter&apos;s report decides the handcuff, so read this beside the Injury Board. The verdict is
      for Week 13 and nothing else. A handcuff with no ruling gets no call.
    </P>
    <Table aria-label="Week 13 handcuff board">
      <THead>
        <TR>
          <TH scope="col">Team</TH><TH scope="col">Starter and status</TH><TH scope="col">Handcuff</TH><TH scope="col">Verdict</TH>
        </TR>
      </THead>
      <TBody>
        {HANDCUFFS.map(([team, starter, cuff, verdict]) => (
          <TR key={team}><TD><strong>{team}</strong></TD><TD>{starter}</TD><TD><strong>{cuff}</strong></TD><TD>{verdict}</TD></TR>
        ))}
      </TBody>
    </Table>

    <H2>D/ST Streaming Board</H2>
    <P>
      Each row is a D/ST and the offense it faces. &quot;Opp implied&quot; is the points the opposing offense
      is expected to score. Among these matchups, the two lowest opposing implied totals are Miami (10) and New England (16.5), faced by Denver and Buffalo.
    </P>
    <Table aria-label="Week 13 D/ST streaming board">
      <THead>
        <TR>
          <TH scope="col">D/ST</TH><TH scope="col">Opponent</TH><TH scope="col">Opp implied</TH><TH scope="col">Verdict</TH><TH scope="col">Why</TH>
        </TR>
      </THead>
      <TBody>
        {DST_TABLE.map(([team, opp, imp, verdict, why]) => (
          <TR key={team}><TD><strong>{team}</strong></TD><TD>{opp}</TD><TD>{imp}</TD><TD>{verdict}</TD><TD>{why}</TD></TR>
        ))}
      </TBody>
    </Table>

    <H2>IDP Streamers</H2>
    <P>
      Each streamer comes with the numbers behind the call. Check your own wire before you add one.
    </P>
    <Table aria-label="Week 13 IDP streamers">
      <THead>
        <TR>
          <TH scope="col">Player</TH><TH scope="col">Team</TH><TH scope="col">Pos</TH><TH scope="col">Opp</TH><TH scope="col">Note</TH>
        </TR>
      </THead>
      <TBody>
        {IDP_TABLE.map(([name, team, pos, opp, note]) => (
          <TR key={name}><TD><strong>{name}</strong></TD><TD>{team}</TD><TD>{pos}</TD><TD>{opp}</TD><TD>{note}</TD></TR>
        ))}
      </TBody>
    </Table>
    <P>{IDP_AVOID}</P>

    <H2>Sleepers, Fades and Pivots</H2>
    <H3>Sleepers</H3>
    <P>Lower-profile names. Check your own wire before you add one.</P>
    <RailList color="var(--success)" items={SLEEPERS} />
    <H3>Busts and fades</H3>
    <RailList color="var(--danger)" items={FADES} />
    <H3>If he is out, pivot to</H3>
    <P>
      The main contingencies in one place. If the first name is out at his inactive window, this
      is your next move.
    </P>
    <RailList color="var(--warning)" items={PIVOTS} />

    <H2>The Darkness Rulings</H2>
    <P>
      One hundred and fifty-seven rulings, C1 to C157, and 192 calls inside them. Each one is here with
      its reason.
    </P>
    {RULINGS.map((r) => <RulingCard key={r[0]} r={r} />)}

    <H2>Inactives Checklist</H2>
    <P>
      Inactives drop about 90 minutes before each kickoff. Windows are Eastern time. Thursday is the first
      window, so start there.
    </P>
    <WindowChecklist title="Thursday inactives" time="about 6:45p ET Thursday" rows={CHECK_THU} />
    <WindowChecklist title="Sunday 1:00p inactives" time="about 11:30a ET" rows={CHECK_ONE} />
    <WindowChecklist title="4:05p and 4:25p inactives" time="about 2:35p and 2:55p ET" rows={CHECK_LATE} />
    <WindowChecklist title="Sunday night inactives" time="about 6:50p ET" rows={CHECK_SNF} />
    <WindowChecklist title="Monday night inactives" time="about 6:45p ET Monday" rows={CHECK_MNF} />

    <Quote>
      Start the names the rulings start, lean on usage, and have your pivots set before Thursday&apos;s
      8:15p kickoff. The reports still to come may change any of it.
    </Quote>
  </>
);

export default Body;
