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

// Body only: the frontmatter lives in week15-start-sit-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the board, cards and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.
//
// Reading key (also printed in the article): FPA rank: 1 = most points allowed (good matchup for the
// opposing position), 32 = fewest (tough). Weeks 1 to 14. Times are Eastern. Verdicts come from docs/editorial/week15-rulings.md.

function HeroBanner() {
  // Snow: 46 flakes on a fixed formula, so the sky draws the same on every render.
  const flakes = Array.from({ length: 46 }, (_, i) => i);
  const yards = [-2, -1, 0, 1, 2];
  // Verdict pills between the uprights: x, colour and label.
  const verdicts = [
    { x: 311, color: '#3ddc97', label: 'START' },
    { x: 373, color: '#7eaaff', label: 'FLEX' },
    { x: 435, color: '#ff6b6b', label: 'SIT' },
  ];
  // Playoff bracket lines, left and right of the goalpost.
  const brackets = [
    'M40 70H120V100H40M120 85H190',
    'M40 130H120V160H40M120 145H190',
    'M190 85V145M190 115H270',
    'M760 70H680V100H760M680 85H610',
    'M760 130H680V160H760M680 145H610',
    'M610 85V145M610 115H530',
  ];
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk15ss-hero-title wk15ss-hero-desc"
    >
      <title id="wk15ss-hero-title">Week 15 Start/Sit: The Darkness Report, Playoff Edition</title>
      <desc id="wk15ss-hero-desc">
        A snowy December night over a green turf field. A gold goalpost stands in the middle with three verdict
        pills between its uprights, labeled START, FLEX and SIT, and playoff bracket lines run out from both sides.
        The headline Week 15 Start/Sit, Playoff Edition, sits in a dark panel across the bottom.
      </desc>
      <defs>
        <linearGradient id="wk15ss-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05070d" />
          <stop offset="1" stopColor="#15102a" />
        </linearGradient>
        <radialGradient id="wk15ss-glow" gradientUnits="userSpaceOnUse" cx="400" cy="60" r="300">
          <stop offset="0" stopColor="#f5c451" stopOpacity="0.22" />
          <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wk15ss-halo">
          <stop offset="0" stopColor="#f5c451" stopOpacity="0.28" />
          <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="wk15ss-turf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f3a2a" />
          <stop offset="1" stopColor="#06150d" />
        </linearGradient>
      </defs>
      <rect width="800" height="300" fill="url(#wk15ss-sky)" />
      <rect width="800" height="300" fill="url(#wk15ss-glow)" />
      {flakes.map((i) => (
        <circle
          key={i}
          cx={(i * 53) % 800}
          cy={(i * 37) % 190}
          r={1 + (i % 3) * 0.5}
          fill="#ffffff"
          fillOpacity={((i * 17) % 21 + 20) / 100}
        />
      ))}
      <rect x="0" y="196" width="800" height="104" fill="url(#wk15ss-turf)" />
      <line x1="0" y1="196" x2="800" y2="196" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="1" />
      {yards.map((k) => (
        <line
          key={k}
          x1={400 + k * 90}
          y1="196"
          x2={400 + k * 170}
          y2="300"
          stroke="#ffffff"
          strokeOpacity="0.12"
          strokeWidth="1"
        />
      ))}
      <ellipse cx="400" cy="110" rx="150" ry="80" fill="url(#wk15ss-halo)" />
      <g stroke="#f5c451" strokeLinecap="round">
        <line x1="400" y1="196" x2="400" y2="150" strokeWidth="7" />
        <line x1="300" y1="150" x2="500" y2="150" strokeWidth="6" />
        <line x1="300" y1="150" x2="300" y2="48" strokeWidth="6" />
        <line x1="500" y1="150" x2="500" y2="48" strokeWidth="6" />
      </g>
      {verdicts.map((v) => (
        <g key={v.label}>
          <rect
            x={v.x}
            y="84"
            width="54"
            height="30"
            rx="15"
            fill={v.color}
            fillOpacity="0.16"
            stroke={v.color}
            strokeWidth="1.5"
          />
          <text
            x={v.x + 27}
            y="103"
            textAnchor="middle"
            fill={v.color}
            fontFamily="system-ui, sans-serif"
            fontWeight="800"
            fontSize="11"
            letterSpacing="1.5"
          >
            {v.label}
          </text>
        </g>
      ))}
      {brackets.map((d) => (
        <path key={d} d={d} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
      ))}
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
      <rect
        x="110"
        y="224"
        width="580"
        height="64"
        rx="14"
        fill="#030814"
        fillOpacity="0.84"
        stroke="#f5c451"
        strokeOpacity="0.35"
      />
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
        WEEK 15 START/SIT
      </text>
      <text
        x="400"
        y="275"
        textAnchor="middle"
        fill="#f5c451"
        fontFamily="system-ui, sans-serif"
        fontWeight="600"
        fontSize="12"
        letterSpacing="2"
      >
        PLAYOFF EDITION | THURSDAY TO MONDAY | 16 GAMES
      </text>
    </Box>
  );
}

// Generated from docs/editorial/week15-rulings.md and the week's dump. Games are in kickoff order.
// Game call items are [name, position, why, rank, flag]. flag is a Darkness Ruling id (C4).
// Injury board rows are [name, position, team, status, pivot, tone, ruling].
// D/ST rows are [d/st, opponent, opp implied, verdict, why].
const GAMES = [
  {
    id: 'sf-lac',
    slot: 'thu',
    title: '49ers at Chargers',
    kick: 'Thu 8:15p',
    when: 'Thursday Night · 8:15p ET',
    away: 'SF',
    home: 'LAC',
    awayPts: 30.5,
    homePts: 20,
    line: 'SF -10.5',
    total: 50.5,
    weather: 'Dome',
    rain: false,
    read: 'San Francisco is a 10.5-point favorite over the Chargers on Thursday night in a 50.5 total, implied for 30.5, and the Chargers for 20. Brock Purdy (QB3) is a start with 19.5 on 8 carries last week and 22.8 a game. Christian McCaffrey (RB2) is a start with 16 carries on 74% of the snaps last week, and the Chargers allow the 6th-most RB points. George Kittle (TE4) is a start at 14.3 a game on 87% of the snaps last week. The San Francisco 49ers (DST7) defense is a start with 13 last week and 10.8 a game. Deebo Samuel Sr. (WR26) is a flex if active, questionable for Thursday (shoulder) after two limited practices. Omarion Hampton (RB23) is a flex with 12.9 last week, though San Francisco allows the 3rd-fewest RB points. Ladd McConkey (WR21) is a flex with 17.2 and 18.0 the last two, and San Francisco allows the 14th-most WR points, though the Chargers are implied for 20.0. Kimani Vidal is out. He is ruled out for Thursday (knee), and the engine still projects 6.1. Justin Herbert is a sit, with 32.6 on 9 carries last week but 5.0 the game before.',
    fpa: 'SF offense vs LAC D: QB 18, RB 6, WR 16, TE 20 · LAC offense vs SF D: QB 22, RB 30, WR 14, TE 14',
    start: [
      ['Brock Purdy', 'QB', 'San Francisco is implied for 30.5 on Thursday, the highest on the slate; 19.5 on 8 carries last week, 22.8 a game.', 'QB3', 'C3'],
      ['Christian McCaffrey', 'RB', '16 carries on 74% of the snaps last week, 21.9 a game on an 18% target share; San Francisco is implied for 30.5, the highest on the slate, and the Chargers allow the 6th-most RB points.', 'RB2', 'C42'],
      ['George Kittle', 'TE', 'San Francisco is implied for 30.5, the highest on the slate; 14.3 a game, on 87% of the snaps last week.', 'TE4', 'C137'],
      ['San Francisco 49ers', 'DEF', '13 last week, 10.8 a game; the Chargers are implied for 20.0 as 10.5-point underdogs.', 'DST7', 'C173'],
    ],
    flex: [
      ['Omarion Hampton', 'RB', '16 carries on 74% of the snaps for 12.9 last week, and Kimani Vidal is ruled out, though San Francisco allows the 3rd-fewest RB points and the Chargers are implied for 20.0.', 'RB23', 'C63'],
      ['Ladd McConkey', 'WR', '17.2 and 18.0 the last two on 9 and 7 targets; San Francisco allows the 14th-most WR points, though the Chargers are implied for 20.0.', 'WR21', 'C98'],
    ],
    watch: [
      ['Deebo Samuel Sr.', 'WR', 'FLEX if active. Questionable for Thursday (shoulder) after two limited practices; 8 targets on 45% of the snaps for 14.2 last week, and San Francisco is implied for 30.5.', 'WR26', 'C103'],
    ],
    sit: [
      ['Justin Herbert', 'QB', '32.6 on 9 carries last week, but 5.0 the game before and 13.2 a game; the Chargers are implied for 20.0 as 10.5-point underdogs Thursday.', null, 'C17'],
      ['Kimani Vidal', 'RB', 'OUT. Ruled out for Thursday (knee); the engine still projects 6.1.', null, 'C77'],
      ['Quentin Johnston', 'WR', '8 targets for 24.6 last week, but 2.0, 3.2 and 3.9 the three games before.', null, 'C98'],
      ['Keenan Allen', 'WR', '3 targets on 50% of the snaps last week; a flex only if Samuel sits.', null, 'C103'],
      ['Mike Evans', 'WR', 'Questionable for Thursday (Achilles); 3 targets for 2.8 last week, and 5.9 and 9.4 the two games before.', null, 'C112'],
      ['Tre\' Harris', 'WR', 'Questionable for Thursday (back) and did not practice Wednesday; 3 targets on 59% of the snaps in Week 13, his last game.', null, 'C118'],
      ['David Njoku', 'TE', '3 targets on 50% of the snaps last week.', null, 'C161'],
    ],
    also: null,
  },
  {
    id: 'sea-phi',
    slot: 'intl',
    title: 'Seahawks at Eagles',
    kick: 'Sat 5:00p',
    when: 'Saturday · 5:00p ET',
    away: 'SEA',
    home: 'PHI',
    awayPts: 25,
    homePts: 13.5,
    line: 'SEA -11.5',
    total: 38.5,
    weather: '39F, wind 0, sunny',
    rain: false,
    read: 'Seattle is an 11.5-point favorite over Philadelphia on Saturday in a 38.5 total, implied for 25, and Philadelphia for 13.5. The Seattle Seahawks (DST1) defense is a start with 16 and 20 the last two, and 12.5 a game. Jaxon Smith-Njigba (WR1) is a start with 9 targets for 42.1 last week, and Philadelphia allows the 2nd-most WR points. Zach Charbonnet (RB15) is a flex with 16.9 last week on 69% of the snaps, with Jadarian Price on IR. Jalen Hurts is out, on IR, and the engine still projects 14.4. Sam Darnold (QB13) is a sit, with 29.4 last week and 6.3 the game before, though Philadelphia allows the 6th-most QB points. Joe Milton III is a sit, first on the depth chart with Hurts on IR, but 2.0 on 76% of the snaps last week. Dallas Goedert is a sit, limited on the week\'s first practice report (shoulder) and has not played since Week 12.',
    fpa: 'SEA offense vs PHI D: QB 6, RB 18, WR 2, TE 31 · PHI offense vs SEA D: QB 31, RB 28, WR 31, TE 23',
    start: [
      ['Jaxon Smith-Njigba', 'WR', '9 targets for 42.1 last week, 26.0 a game on a 38% target share; Philadelphia allows the 2nd-most WR points, and Seattle is implied for 25.0.', 'WR1', 'C78'],
      ['Seattle Seahawks', 'DEF', 'Philadelphia is implied for 13.5, tied for the lowest on the slate, with Joe Milton III first on the depth chart and Jalen Hurts on IR; 16 and 20 the last two, 12.5 a game.', 'DST1', 'C167'],
    ],
    flex: [
      ['Zach Charbonnet', 'RB', '18 carries on 69% of the snaps for 16.9 last week after 23 carries for 26.5, with Jadarian Price on IR; Seattle is implied for 25.0 on Saturday.', 'RB15', 'C55'],
    ],
    watch: [],
    sit: [
      ['Sam Darnold', 'QB', '29.4 last week and Philadelphia allows the 6th-most QB points, but 6.3 the game before and 14.3 a game; QB13.', 'QB13', 'C13'],
      ['Joe Milton III', 'QB', 'First on the depth chart with Jalen Hurts on IR, but 2.0 on 76% of the snaps last week, when Tanner McKee played the rest; Seattle allows the 2nd-fewest QB points.', null, 'C26'],
      ['Jalen Hurts', 'QB', 'OUT. On IR; the engine still projects 14.4.', null, 'C36'],
      ['Emanuel Wilson', 'RB', '10 carries on 27% of the snaps last week.', null, 'C55'],
      ['Saquon Barkley', 'RB', '10 carries on 59% of the snaps for 6.1 last week, 9.3 a game; Philadelphia is implied for 13.5, tied for the lowest on the slate.', null, 'C69'],
      ['DeVonta Smith', 'WR', '4 targets for 0.0 last week; Seattle allows the 2nd-fewest WR points, and Philadelphia is implied for 13.5, tied for the lowest on the slate; WR31.', 'WR31', 'C108'],
      ['Makai Lemon', 'WR', '5 targets on 87% of the snaps last week, for 8.7.', null, 'C108'],
      ['Cooper Kupp', 'WR', '1 target on 47% of the snaps last week.', null, 'C123'],
      ['AJ Barner', 'TE', '2 targets for 2.0 last week; Philadelphia allows the 2nd-fewest TE points.', null, 'C158'],
      ['Dallas Goedert', 'TE', 'Limited on the week\'s first practice report (shoulder) and has not played since Week 12.', null, 'C163'],
    ],
    also: null,
  },
  {
    id: 'chi-buf',
    slot: 'intl',
    title: 'Bears at Bills',
    kick: 'Sat 8:20p',
    when: 'Saturday Night · 8:20p ET',
    away: 'CHI',
    home: 'BUF',
    awayPts: 26.75,
    homePts: 29.75,
    line: 'BUF -3',
    total: 56.5,
    weather: '30F, wind 5, 21% snow showers',
    rain: false,
    read: 'Buffalo is a 3-point favorite over Chicago on Saturday in a 56.5 total, implied for 29.75, and Chicago for 26.75. Josh Allen (QB1) is a start with 35.1 last week and 22.7 a game. James Cook III (RB4) is a start at 19.1 a game, and Chicago allows the 12th-most RB points. Caleb Williams (QB6) is a start at 18.8 a game, though Buffalo allows the 10th-fewest QB points. Dalton Kincaid (TE12) is a start, though Chicago allows the 8th-fewest TE points. Rome Odunze (WR15) is a flex with 10.3 on 6 targets last week. Khalil Shakir (WR16) is a flex with 20.0 and 21.3 the last two. DJ Moore (WR22) is a flex with 20.0 last week. Luther Burden III (WR29) is a flex with 14.1 last week. D\'Andre Swift (RB18) is a flex with a full practice on the week\'s first report (knee) after not playing in Week 14. Kyle Monangai is a sit, a flex only if Swift sits. Colston Loveland is out. He is listed as out in our data, and his coach said he will not practice this week (knee).',
    fpa: 'CHI offense vs BUF D: QB 23, RB 13, WR 18, TE 16 · BUF offense vs CHI D: QB 16, RB 12, WR 22, TE 25',
    start: [
      ['Josh Allen', 'QB', '35.1 on 10 carries last week, 22.7 a game; Buffalo is implied for 29.75 on Saturday night in a 56.5 total, the highest total on the slate.', 'QB1', 'C1'],
      ['Caleb Williams', 'QB', 'Chicago is implied for 26.75 in a 56.5 total, the highest total on the slate; 18.8 a game, though 16.9 last week and Buffalo allows the 10th-fewest QB points.', 'QB6', 'C6'],
      ['James Cook III', 'RB', '26.7 last week, 19.1 a game on 20.8 carries; Buffalo is implied for 29.75, and Chicago allows the 12th-most RB points.', 'RB4', 'C44'],
      ['Dalton Kincaid', 'TE', 'Buffalo is implied for 29.75; 5 targets on 62% of the snaps last week, 9.8 a game, though Chicago allows the 8th-fewest TE points; TE12.', 'TE12', 'C145'],
    ],
    flex: [
      ['D\'Andre Swift', 'RB', 'Full practice on the week\'s first report (knee) after not playing in Week 14; Chicago is implied for 26.75 in a 56.5 total, though he played 47% of the snaps in Week 13.', 'RB18', 'C58'],
      ['Rome Odunze', 'WR', 'Chicago is implied for 26.75 in a 56.5 total, the highest total on the slate; 26.7 and 29.9 before 10.3 on 6 targets last week.', 'WR15', 'C92'],
      ['Khalil Shakir', 'WR', '20.0 and 21.3 the last two on 7 and 9 targets; Buffalo is implied for 29.75.', 'WR16', 'C93'],
      ['DJ Moore', 'WR', '8 targets for 20.0 last week; Buffalo is implied for 29.75, though 3.5 and 7.5 the two games before.', 'WR22', 'C99'],
      ['Luther Burden III', 'WR', '5 targets on 77% of the snaps for 14.1 last week, 13.1 a game; Chicago is implied for 26.75 in a 56.5 total.', 'WR29', 'C106'],
    ],
    watch: [],
    sit: [
      ['Kyle Monangai', 'RB', '21 carries on 82% of the snaps for 16.2 last week with Swift out; a flex only if Swift sits.', null, 'C58'],
      ['Colston Loveland', 'TE', 'OUT. Listed as out in our data, and his coach said he will not practice this week (knee); the engine still projects 9.1.', null, 'C165'],
    ],
    also: null,
  },
  {
    id: 'atl-was',
    slot: 'one',
    title: 'Falcons at Commanders',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'ATL',
    home: 'WAS',
    awayPts: 18,
    homePts: 23.5,
    line: 'WAS -5.5',
    total: 41.5,
    weather: '47F, wind 8, sunny',
    rain: false,
    read: 'Washington is a 5.5-point favorite over Atlanta on Sunday in a 41.5 total, implied for 23.5, and Atlanta for 18. Bijan Robinson (RB9) is a start with 19.5 a game, and Washington allows the 8th-fewest RB points. Drake London (WR6) is a start with 26.6 last week, and Washington allows the 9th-most WR points. Kyle Pitts Sr. (TE9) is a start with 7.5 a game, limited Wednesday (foot), and Washington allows the 2nd-most TE points. Jayden Daniels (QB12) is a start with 14.7 last week, and Atlanta allows the 11th-most QB points. Jacory Croskey-Merritt (RB14) is a flex with 14.4 last week, and Atlanta allows the 3rd-most RB points. Michael Penix Jr. is out, on IR with a shoulder sprain, and the engine still projects 11.9. Terry McLaurin is out, on IR after surgery on a torn patellar tendon, and the engine still projects 10.1. Andy Dalton is a sit, first on the depth chart with Penix on IR. Stefon Diggs (WR33) is a sit, with 6.0 and 8.8 in his last two games.',
    fpa: 'ATL offense vs WAS D: QB 10, RB 25, WR 9, TE 2 · WAS offense vs ATL D: QB 11, RB 3, WR 13, TE 15',
    start: [
      ['Jayden Daniels', 'QB', '14.7 on 9 carries and 100% of the snaps last week; full practice Wednesday (elbow), and Atlanta allows the 11th-most QB points; QB12.', 'QB12', 'C12'],
      ['Bijan Robinson', 'RB', '8 carries and 4 targets on 72% of the snaps for 14.4 last week, 19.5 a game; Atlanta is implied for 18.0, and Washington allows the 8th-fewest RB points.', 'RB9', 'C49'],
      ['Drake London', 'WR', '12 targets for 26.6 last week and 11 for 22.8 the game before, both with Andy Dalton at quarterback; Washington allows the 9th-most WR points.', 'WR6', 'C83'],
      ['Kyle Pitts Sr.', 'TE', 'Washington allows the 2nd-most TE points; 7 targets on 78% of the snaps last week, though 7.5 a game, and limited Wednesday (foot).', 'TE9', 'C142'],
    ],
    flex: [
      ['Jacory Croskey-Merritt', 'RB', 'Atlanta allows the 3rd-most RB points; 17 carries on 53% of the snaps for 14.4 last week, and 15.7, 15.7 and 11.9 the three games before.', 'RB14', 'C54'],
    ],
    watch: [],
    sit: [
      ['Andy Dalton', 'QB', 'First on the depth chart with Michael Penix Jr. on IR; 18.0 on 100% of the snaps last week, though Atlanta is implied for 18.0 as a 5.5-point underdog.', null, 'C32'],
      ['Michael Penix Jr.', 'QB', 'OUT. On IR with a shoulder sprain; the engine still projects 11.9.', null, 'C40'],
      ['Stefon Diggs', 'WR', '5 targets in each of his last two games, for 6.0 and 8.8; Wednesday was a rest day; WR33.', 'WR33', 'C110'],
      ['Antonio Williams', 'WR', 'Limited Wednesday (knee) and has not played since Week 12.', null, 'C111'],
      ['Terry McLaurin', 'WR', 'OUT. On IR after surgery on a torn patellar tendon; the engine still projects 10.1.', null, 'C131'],
      ['Chig Okonkwo', 'TE', '6 targets in each of his last two games, for 3.2 and 4.2.', null, 'C154'],
    ],
    also: null,
  },
  {
    id: 'bal-pit',
    slot: 'one',
    title: 'Ravens at Steelers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'BAL',
    home: 'PIT',
    awayPts: 18.5,
    homePts: 21,
    line: 'PIT -2.5',
    total: 39.5,
    weather: '40F, wind 17, 23% light rain',
    rain: false,
    read: 'Pittsburgh is a 2.5-point favorite over Baltimore in a 39.5 total, implied for 21, and Baltimore for 18.5. Lamar Jackson is out, on IR (thumb), and the engine still projects 13.0. Derrick Henry (RB22) is a flex with 8.6 last week on 15 carries and 58% of the snaps, though Pittsburgh allows the 14th-fewest RB points. Zay Flowers (WR14) is a flex, limited Wednesday (foot), with 18.8 last week, though Pittsburgh allows the 9th-fewest WR points. The Pittsburgh Steelers (DST5) defense is a start with 10.8 a game, and Baltimore is implied for 18.5. Jacoby Brissett is a sit, the starter with Lamar Jackson on IR, with 21.5 last week, though Pittsburgh allows the 4th-fewest QB points. Mason Rudolph is a sit, first on the depth chart, with 9.7, 13.6 and 7.8 in his three games at 100% of the snaps.',
    fpa: 'BAL offense vs PIT D: QB 29, RB 19, WR 24, TE 26 · PIT offense vs BAL D: QB 8, RB 22, WR 8, TE 8',
    start: [
      ['Pittsburgh Steelers', 'DEF', 'Baltimore is implied for 18.5 with Jacoby Brissett at quarterback, in a 39.5 total; 10.8 a game.', 'DST5', 'C171'],
    ],
    flex: [
      ['Derrick Henry', 'RB', '15 carries on 58% of the snaps for 8.6 last week, 15.3 a game on 17.9 carries; Baltimore is implied for 18.5, and Pittsburgh allows the 14th-fewest RB points.', 'RB22', 'C62'],
      ['Zay Flowers', 'WR', 'Limited Wednesday (foot); 9 targets for 18.8 last week, 29% target share, though Pittsburgh allows the 9th-fewest WR points and Baltimore is implied for 18.5.', 'WR14', 'C91'],
    ],
    watch: [],
    sit: [
      ['Jacoby Brissett', 'QB', 'The starter with Lamar Jackson on IR; 21.5 last week, but Pittsburgh allows the 4th-fewest QB points and Baltimore is implied for 18.5.', null, 'C23'],
      ['Mason Rudolph', 'QB', 'First on the depth chart; 9.7, 13.6 and 7.8 in his three games at 100% of the snaps.', null, 'C30'],
      ['Lamar Jackson', 'QB', 'OUT. On IR (thumb); the engine still projects 13.0.', null, 'C39'],
      ['Justice Hill', 'RB', '4 carries and 3 targets on 40% of the snaps last week.', null, 'C62'],
      ['Jaylen Warren', 'RB', '13 carries and 5 targets on 54% of the snaps for 9.4 last week; Baltimore allows the 11th-fewest RB points.', null, 'C68'],
      ['DK Metcalf', 'WR', '6 targets on 95% of the snaps for 12.1 last week and Baltimore allows the 8th-most WR points, but 9.9 a game.', null, 'C114'],
      ['Pat Freiermuth', 'TE', 'Baltimore allows the 8th-most TE points, but 4 targets for 9.2 last week and 9.4 a game.', null, 'C148'],
      ['Mark Andrews', 'TE', '2 targets for 1.9 last week; Pittsburgh allows the 7th-fewest TE points.', null, 'C153'],
    ],
    also: null,
  },
  {
    id: 'cin-car',
    slot: 'one',
    title: 'Bengals at Panthers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'CIN',
    home: 'CAR',
    awayPts: 29.5,
    homePts: 26,
    line: 'CIN -3.5',
    total: 55.5,
    weather: '52F, wind 7, sunny',
    rain: false,
    read: 'Cincinnati is a 3.5-point favorite over Carolina in a 55.5 total, implied for 29.5, and Carolina for 26. Joe Burrow (QB2) is a start with 22.8 a game, though 10.2 and 14.7 the last two. Chase Brown (RB6) is a start with 21.0 last week, and Carolina allows the most RB points. Ja\'Marr Chase (WR2) is a start with 19.4 a game, and Carolina allows the 5th-most WR points. Tee Higgins (WR11) is a start with 17.4 a game, and last week was his first game since Week 11. Bryce Young (QB7) is a start with 28.2 last week, and Cincinnati allows the 14th-most QB points. Chuba Hubbard (RB3) is a start with 23.3 a game, though Cincinnati allows the 9th-fewest RB points. Tetairoa McMillan (WR12) is a start with 19.1, 13.7, 22.4 and 18.1 his last four. Jalen Coker (WR27) is a flex with 17.0 last week, though 2.0 the game before. Tommy Tremble (TE11) is a start with 25.7 last week, and Cincinnati allows the 10th-most TE points.',
    fpa: 'CIN offense vs CAR D: QB 13, RB 1, WR 5, TE 18 · CAR offense vs CIN D: QB 14, RB 24, WR 23, TE 10',
    start: [
      ['Joe Burrow', 'QB', '22.8 a game; Cincinnati is implied for 29.5 in a 55.5 total, the second-highest total on the slate, though 10.2 and 14.7 the last two.', 'QB2', 'C2'],
      ['Bryce Young', 'QB', '28.2 last week after 20.2 in each of the two games before; Carolina is implied for 26.0 in a 55.5 total, and Cincinnati allows the 14th-most QB points; full practice Wednesday (foot).', 'QB7', 'C7'],
      ['Chuba Hubbard', 'RB', '31 carries for 39.5 last week, 23.3 a game on 19.6 carries; Carolina is implied for 26.0, though Cincinnati allows the 9th-fewest RB points, and Wednesday was a rest day.', 'RB3', 'C43'],
      ['Chase Brown', 'RB', 'Carolina allows the most RB points and Cincinnati is implied for 29.5; 17 carries and 5 targets on 82% of the snaps for 21.0 last week.', 'RB6', 'C46'],
      ['Ja\'Marr Chase', 'WR', 'Carolina allows the 5th-most WR points and Cincinnati is implied for 29.5; 29% target share, 19.4 a game.', 'WR2', 'C79'],
      ['Tee Higgins', 'WR', '6 targets on 71% of the snaps last week in his first game since Week 11; 17.4 a game, and Cincinnati is implied for 29.5 against a defense that allows the 5th-most WR points.', 'WR11', 'C88'],
      ['Tetairoa McMillan', 'WR', 'Carolina is implied for 26.0 in a 55.5 total; 19.1, 13.7, 22.4 and 18.1 his last four, though Cincinnati allows the 10th-fewest WR points.', 'WR12', 'C89'],
      ['Tommy Tremble', 'TE', '7 targets on 91% of the snaps for 25.7 last week, and Darren Waller did not practice Wednesday (knee); Carolina is implied for 26.0, and Cincinnati allows the 10th-most TE points; TE11.', 'TE11', 'C144'],
    ],
    flex: [
      ['Jalen Coker', 'WR', '9 targets on 78% of the snaps for 17.0 last week; Carolina is implied for 26.0 in a 55.5 total, though 2.0 the game before.', 'WR27', 'C104'],
    ],
    watch: [],
    sit: [
      ['Darren Waller', 'TE', 'Did not practice Wednesday (knee) after not playing in Week 14.', null, 'C144'],
      ['Mike Gesicki', 'TE', '4 targets on 32% of the snaps last week.', null, 'C156'],
    ],
    also: null,
  },
  {
    id: 'cle-nyg',
    slot: 'one',
    title: 'Browns at Giants',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'CLE',
    home: 'NYG',
    awayPts: 19.25,
    homePts: 22.25,
    line: 'NYG -3',
    total: 41.5,
    weather: '41F, wind 7, mostly sunny',
    rain: false,
    read: 'The Giants are a 3-point favorite over Cleveland in a 41.5 total, implied for 22.25, and Cleveland for 19.25. Harold Fannin Jr. (TE6) is a start with 16.5 last week and 12.1 a game, and limited Wednesday (groin). Isaiah Likely (TE3) is a start with 18.7 and 19.6 the last two, and Cleveland allows the 13th-most TE points. KC Concepcion (WR25) is a flex with 16.9 last week, and the Giants allow the 12th-most WR points. Malik Nabers (WR23) is a flex with 13.6 last week, though Cleveland allows the 8th-fewest WR points. Deshaun Watson is out, on IR after knee surgery, and the engine still projects 16.9. Jaxson Dart is out, on IR (knee), and the engine still projects 13.3. Shedeur Sanders is a sit, the starter with Watson on IR, with 21.9 and 15.7 the last two, and the Giants allow the 5th-most QB points, but Cleveland is implied for 19.25. Quinshon Judkins (RB26) is a sit. He did not practice Wednesday (concussion) after not playing in Week 14. Raheim Sanders is a sit, with 24 carries on 51% of the snaps last week, and a flex only if Judkins is ruled out.',
    fpa: 'CLE offense vs NYG D: QB 5, RB 21, WR 12, TE 17 · NYG offense vs CLE D: QB 25, RB 23, WR 25, TE 13',
    start: [
      ['Isaiah Likely', 'TE', '11 and 12 targets his last two games, for 18.7 and 19.6; full practice Wednesday (calf), and Cleveland allows the 13th-most TE points.', 'TE3', 'C136'],
      ['Harold Fannin Jr.', 'TE', '7 targets on 84% of the snaps for 16.5 last week, 12.1 a game; limited Wednesday (groin).', 'TE6', 'C139'],
    ],
    flex: [
      ['Malik Nabers', 'WR', '9 targets on 80% of the snaps for 13.6 last week, 28% target share, though Cleveland allows the 8th-fewest WR points.', 'WR23', 'C100'],
      ['KC Concepcion', 'WR', '10 targets for 16.9 last week, 17.4 the game before; the Giants allow the 12th-most WR points, though Cleveland is implied for 19.25.', 'WR25', 'C102'],
    ],
    watch: [],
    sit: [
      ['Shedeur Sanders', 'QB', 'The starter with Deshaun Watson on IR; 21.9 and 15.7 the last two and the Giants allow the 5th-most QB points, but Cleveland is implied for 19.25 and he had 4 carries last week after 11.', null, 'C24'],
      ['J.J. McCarthy', 'QB', '14.2, 12.6, 14.0 and 12.1 his last four; Cleveland allows the 8th-fewest QB points.', null, 'C28'],
      ['Deshaun Watson', 'QB', 'OUT. On IR after knee surgery; the engine still projects 16.9.', null, 'C33'],
      ['Jaxson Dart', 'QB', 'OUT. On IR (knee); the engine still projects 13.3.', null, 'C37'],
      ['Quinshon Judkins', 'RB', 'Did not practice Wednesday (concussion) after not playing in Week 14; RB26.', 'RB26', 'C66'],
      ['Raheim Sanders', 'RB', '24 carries on 51% of the snaps for 22.7 last week with Judkins out, but no targets; a flex only if Judkins is ruled out.', null, 'C66'],
      ['Dylan Sampson', 'RB', '10 carries and 6 targets on 49% of the snaps for 16.1 last week with Judkins out.', null, 'C66'],
      ['Cam Skattebo', 'RB', '11 carries on 48% of the snaps for 6.2 last week; Cleveland allows the 10th-fewest RB points.', null, 'C70'],
      ['Malachi Fields', 'WR', '4 targets on 82% of the snaps last week, for 0.0.', null, 'C121'],
      ['Jerry Jeudy', 'WR', '4 targets on 41% of the snaps last week.', null, 'C124'],
      ['Denzel Boston', 'WR', 'Did not practice Wednesday (concussion); 2 targets on 23% of the snaps last week.', null, 'C124'],
    ],
    also: 'Arvell Reese is on the IDP board.',
  },
  {
    id: 'ind-ten',
    slot: 'one',
    title: 'Colts at Titans',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'IND',
    home: 'TEN',
    awayPts: 25,
    homePts: 23.5,
    line: 'IND -1.5',
    total: 48.5,
    weather: '55F, wind 10, sunny',
    rain: false,
    read: 'Indianapolis is a 1.5-point favorite over Tennessee in a 48.5 total, implied for 25, and Tennessee for 23.5. Anthony Richardson Sr. (QB9) is a start with 17.4 and 26.5 in the two games he played every snap, and Tennessee allows the most QB points. Jonathan Taylor (RB5) is a start with 23.5 last week on 88% of the snaps, and Tennessee allows the 11th-most RB points. Tyler Warren (TE10) is a start with 6 targets on 94% of the snaps last week, though for 6.4, and Tennessee allows the 11th-fewest TE points. Alec Pierce is out, on IR (heel), and the engine still projects 10.3. Cam Ward (QB5) is a start with 22.2, 24.4, 26.1 and 21.5 his last four, and Indianapolis allows the 15th-most QB points. Tony Pollard (RB12) is a start if active. He did not practice Wednesday (ankle), and Indianapolis allows the 14th-most RB points. Carnell Tate (WR7) is a start with 13.8, 22.1, 30.7 and 23.2 his last four, though Indianapolis allows the 13th-fewest WR points. Wan\'Dale Robinson is out, on IR (ankle) and out for the season, his coach said, and the engine still projects 10.2.',
    fpa: 'IND offense vs TEN D: QB 1, RB 11, WR 1, TE 22 · TEN offense vs IND D: QB 15, RB 14, WR 20, TE 19',
    start: [
      ['Cam Ward', 'QB', '22.2, 24.4, 26.1 and 21.5 his last four; Indianapolis allows the 15th-most QB points, and Tennessee is implied for 23.5.', 'QB5', 'C5'],
      ['Anthony Richardson Sr.', 'QB', 'Tennessee allows the most QB points; 17.4 on 13 carries and 26.5 on 9 carries in the two games he played every snap, and Indianapolis is implied for 25.0.', 'QB9', 'C9'],
      ['Jonathan Taylor', 'RB', '31 carries on 88% of the snaps for 23.5 last week; Tennessee allows the 11th-most RB points, and Indianapolis is implied for 25.0.', 'RB5', 'C45'],
      ['Carnell Tate', 'WR', '13.8, 22.1, 30.7 and 23.2 his last four; 11 targets on 99% of the snaps last week, though Indianapolis allows the 13th-fewest WR points.', 'WR7', 'C84'],
      ['Tyler Warren', 'TE', '6 targets on 94% of the snaps last week, 23% target share, though for 6.4, and Tennessee allows the 11th-fewest TE points.', 'TE10', 'C143'],
    ],
    flex: [],
    watch: [
      ['Tony Pollard', 'RB', 'START if active. Did not practice Wednesday (ankle); 18 carries and 5 targets on 91% of the snaps for 24.8 last week, with Tyjae Spears on IR, and Indianapolis allows the 14th-most RB points.', 'RB12', 'C52'],
    ],
    sit: [
      ['Elic Ayomanor', 'WR', '4 targets on 79% of the snaps last week, for 7.9.', null, 'C125'],
      ['Alec Pierce', 'WR', 'OUT. On IR (heel) and not in line to practice this week, his coach said; the engine still projects 10.3.', null, 'C129'],
      ['Wan\'Dale Robinson', 'WR', 'OUT. On IR (ankle) and out for the season, his coach said; the engine still projects 10.2.', null, 'C130'],
      ['Gunnar Helm', 'TE', '10 targets on 84% of the snaps for 14.3 last week, but 0.0 the game before.', null, 'C149'],
    ],
    also: null,
  },
  {
    id: 'jax-hou',
    slot: 'one',
    title: 'Jaguars at Texans',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'JAX',
    home: 'HOU',
    awayPts: 19.75,
    homePts: 22.75,
    line: 'HOU -3',
    total: 42.5,
    weather: 'Retractable roof; 60F, wind 5 and a 34% chance of rain showers outside',
    rain: false,
    read: 'Houston is a 3-point favorite over Jacksonville in a 42.5 total, implied for 22.75, and Jacksonville for 19.75. Nico Collins (WR13) is a start on 9 targets for 15.3 last week, on 90% of the snaps, and Jacksonville allows the 11th-most WR points. Bhayshul Tuten (RB19) is a flex on 20 carries for 13.9 last week, though he was limited Wednesday (ankle), and Houston allows the 13th-fewest RB points. Jakobi Meyers (WR19) is a flex on 15 and 12 targets his last two games, for 17.3 and 23.8, and Houston allows the 15th-most WR points. Xavier Hutchinson (WR30) is a flex on 10 targets for 16.7 last week, though he was limited Wednesday (hip). David Montgomery is out on IR (foot). Trevor Lawrence is a sit. He did not practice Wednesday (concussion), and Houston allows the 14th-fewest QB points. Quinn Ewers is a sit, second on the depth chart and the starter only if Lawrence is not cleared. C.J. Stroud is a sit, with 11.8 and 13.3 the last two, and Jacksonville allows the 9th-fewest QB points.',
    fpa: 'JAX offense vs HOU D: QB 19, RB 20, WR 15, TE 24 · HOU offense vs JAX D: QB 24, RB 32, WR 11, TE 32',
    start: [
      ['Nico Collins', 'WR', '9 targets on 90% of the snaps for 15.3 last week; Jacksonville allows the 11th-most WR points, and Houston is implied for 22.75; WR13.', 'WR13', 'C90'],
    ],
    flex: [
      ['Bhayshul Tuten', 'RB', '20 carries on 58% of the snaps for 13.9 last week in his first game since Week 11; limited Wednesday (ankle), and Houston allows the 13th-fewest RB points.', 'RB19', 'C59'],
      ['Jakobi Meyers', 'WR', '15 and 12 targets his last two games, for 17.3 and 23.8; Houston allows the 15th-most WR points, though Trevor Lawrence did not practice Wednesday (concussion).', 'WR19', 'C96'],
      ['Xavier Hutchinson', 'WR', '10 targets for 16.7 last week and 7 for 12.3 the game before; Jacksonville allows the 11th-most WR points; limited Wednesday (hip); WR30.', 'WR30', 'C107'],
    ],
    watch: [],
    sit: [
      ['C.J. Stroud', 'QB', '11.8 and 13.3 the last two, and Jacksonville allows the 9th-fewest QB points; 19.6 a game.', null, 'C15'],
      ['Trevor Lawrence', 'QB', 'Did not practice Wednesday (concussion); 7.2 last week, and Houston allows the 14th-fewest QB points.', null, 'C21'],
      ['Quinn Ewers', 'QB', 'Second on the depth chart; the starter only if Lawrence is not cleared.', null, 'C21'],
      ['J.K. Dobbins', 'RB', '9 carries on 20% of the snaps last week.', null, 'C59'],
      ['Woody Marks', 'RB', '13 carries on 50% of the snaps last week, when Jawhar Jordan had 12 carries on 50%; Jacksonville allows the fewest RB points.', null, 'C71'],
      ['David Montgomery', 'RB', 'OUT. On IR (foot); the engine still projects 8.2.', null, 'C76'],
      ['Tank Dell', 'WR', '3 targets on 34% of the snaps last week; limited Wednesday (shoulder).', null, 'C107'],
      ['Marvin Harrison Jr.', 'WR', '8 targets on 77% of the snaps last week, for 8.8.', null, 'C107'],
      ['Parker Washington', 'WR', 'Limited Wednesday (shoulder) and has not played since Week 11, and Trevor Lawrence did not practice (concussion); WR32.', 'WR32', 'C109'],
      ['Josh Cameron', 'WR', '6 targets on 92% of the snaps for 9.9 last week with Washington out.', null, 'C109'],
      ['Dalton Schultz', 'TE', '7 targets last week, but Jacksonville allows the fewest TE points.', null, 'C151'],
      ['Brenton Strange', 'TE', '1 target on 67% of the snaps last week, for 0.0.', null, 'C160'],
    ],
    also: null,
  },
  {
    id: 'mia-gb',
    slot: 'one',
    title: 'Dolphins at Packers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'MIA',
    home: 'GB',
    awayPts: 14.5,
    homePts: 28,
    line: 'GB -13.5',
    total: 42.5,
    weather: '37F, wind 12, mostly sunny',
    rain: false,
    read: 'Green Bay is a 13.5-point favorite over Miami in a 42.5 total, implied for 28, and Miami for 14.5. Jordan Love (QB4) is a start with 23.8 and 29.3 the last two, though Miami allows the 16th-fewest QB points. Josh Jacobs (RB10) is a start on 19 carries for 18.1 last week, and Miami allows the 8th-most RB points. Christian Watson (WR8) is a start on 11 targets for 16.8 last week, though Miami allows the 7th-fewest WR points. Matthew Golden (WR9) is a start with 25.6 and 25.4 the last two and a 27% target share on the season. The Green Bay Packers (DST3) defense is a start, with Miami implied for 14.5 as a 13.5-point underdog. Malik Willis is out, still on IR and limited Wednesday (groin). De\'Von Achane is out on IR (knee). Malik Washington is out, placed on IR Tuesday (knee). Tucker Kraft is out, placed on IR Wednesday (knee). Kyle McCord is a sit as the starter with Malik Willis on IR. He had 18.1 last week, but Miami is implied for 14.5 as a 13.5-point underdog.',
    fpa: 'MIA offense vs GB D: QB 26, RB 5, WR 6, TE 28 · GB offense vs MIA D: QB 17, RB 8, WR 26, TE 11',
    start: [
      ['Jordan Love', 'QB', '23.8 and 29.3 the last two; Green Bay is implied for 28.0 as a 13.5-point favorite, though Miami allows the 16th-fewest QB points.', 'QB4', 'C4'],
      ['Josh Jacobs', 'RB', '19 carries on 57% of the snaps for 18.1 last week; Green Bay is implied for 28.0 and Miami allows the 8th-most RB points; limited Wednesday (finger).', 'RB10', 'C50'],
      ['Christian Watson', 'WR', '11 targets on 87% of the snaps for 16.8 last week, 18.2 a game; Green Bay is implied for 28.0, though Miami allows the 7th-fewest WR points.', 'WR8', 'C85'],
      ['Matthew Golden', 'WR', '25.6 and 25.4 the last two, 27% target share; Green Bay is implied for 28.0.', 'WR9', 'C86'],
      ['Green Bay Packers', 'DEF', 'Miami is implied for 14.5 as a 13.5-point underdog with Kyle McCord at quarterback, though 8.1 a game and 0 last week.', 'DST3', 'C169'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Kyle McCord', 'QB', 'The starter with Malik Willis on IR; 18.1 last week, but Miami is implied for 14.5 as a 13.5-point underdog.', null, 'C31'],
      ['Malik Willis', 'QB', 'OUT. Still on IR, though he was limited Wednesday (groin); the engine still projects 13.1.', null, 'C38'],
      ['Ollie Gordon II', 'RB', 'Did not practice Wednesday (ankle); 7 carries on 34% of the snaps in Week 13, his last game, and Miami is implied for 14.5.', null, 'C72'],
      ['Kaytron Allen', 'RB', '15 carries on 41% of the snaps for 7.5 last week with Gordon out.', null, 'C72'],
      ['Jaylen Wright', 'RB', '9 carries and 3 targets on 45% of the snaps for 14.7 last week with Gordon out.', null, 'C72'],
      ['De\'Von Achane', 'RB', 'OUT. On IR (knee); the engine still projects 15.1.', null, 'C73'],
      ['Caleb Douglas', 'WR', 'Limited Wednesday (quadriceps); 4 targets on 53% of the snaps last week, and Miami is implied for 14.5.', null, 'C115'],
      ['Malik Washington', 'WR', 'OUT. Placed on IR Tuesday (knee); the engine still projects 8.9.', null, 'C132'],
      ['Greg Dulcich', 'TE', 'Limited Wednesday (ankle); Miami is implied for 14.5.', null, 'C159'],
      ['Jonnu Smith', 'TE', 'First on Green Bay\'s depth chart with Tucker Kraft on IR, but 1 target on 59% of the snaps last week.', null, 'C164'],
      ['Tucker Kraft', 'TE', 'OUT. Placed on IR Wednesday (knee); the engine still projects 9.0.', null, 'C166'],
    ],
    also: 'Jacob Rodriguez is on the IDP board.',
  },
  {
    id: 'no-tb',
    slot: 'one',
    title: 'Saints at Buccaneers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'NO',
    home: 'TB',
    awayPts: 18,
    homePts: 24.5,
    line: 'TB -6.5',
    total: 42.5,
    weather: '61F, wind 5, partly sunny',
    rain: false,
    read: 'Tampa Bay is a 6.5-point favorite over New Orleans in a 42.5 total, implied for 24.5, and New Orleans for 18. Baker Mayfield (QB10) is a start with 28.2 last week, and New Orleans allows the 9th-most QB points. Bucky Irving (RB8) is a start if active. He did not practice Wednesday (ankle and a personal matter). Chris Olave (WR10) is a start on 11 targets for 27.6 last week. Cade Otton (TE8) is a start on 9 targets for 21.5 last week. The Tampa Bay Buccaneers (DST6) defense is a start, with 14 and 11 the last two. Travis Etienne Jr. (RB24) is a flex on 10 carries and 3 targets for 14.9 last week. Emeka Egbuka (WR28) is a flex on 6 targets last week and a 23% target share on the season. Kenny Gainwell is out on IR (shoulder). Tyler Shough is out. He is listed as out in our data and did not practice Wednesday (shoulder). Spencer Rattler is a sit. He had 30.9 last week, but 13.1 the game before, and Tampa Bay allows the 5th-fewest QB points.',
    fpa: 'NO offense vs TB D: QB 28, RB 27, WR 21, TE 6 · TB offense vs NO D: QB 9, RB 2, WR 19, TE 7',
    start: [
      ['Baker Mayfield', 'QB', '28.2 last week; New Orleans allows the 9th-most QB points and Tampa Bay is implied for 24.5, though 13.2 a game; QB10.', 'QB10', 'C10'],
      ['Chris Olave', 'WR', '11 targets for 27.6 last week with Spencer Rattler at quarterback, 29% target share, though Tampa Bay allows the 12th-fewest WR points and New Orleans is implied for 18.0.', 'WR10', 'C87'],
      ['Cade Otton', 'TE', '9 targets on 90% of the snaps for 21.5 last week; New Orleans allows the 7th-most TE points; full practice Wednesday (thumb).', 'TE8', 'C141'],
      ['Tampa Bay Buccaneers', 'DEF', 'New Orleans is implied for 18.0 with Tyler Shough listed as out in our data; 14 and 11 the last two.', 'DST6', 'C172'],
    ],
    flex: [
      ['Travis Etienne Jr.', 'RB', '10 carries and 3 targets on 59% of the snaps for 14.9 last week, his highest snap share in his last four games; New Orleans is implied for 18.0, and Tampa Bay allows the 6th-fewest RB points; RB24.', 'RB24', 'C64'],
      ['Emeka Egbuka', 'WR', '6 targets on 97% of the snaps last week, 23% target share; Tampa Bay is implied for 24.5, though New Orleans allows the 14th-fewest WR points.', 'WR28', 'C105'],
    ],
    watch: [
      ['Bucky Irving', 'RB', 'START if active. Did not practice Wednesday (ankle and a personal matter); New Orleans allows the 2nd-most RB points, and he had 17 carries on 74% of the snaps last week, 18.3 a game.', 'RB8', 'C48'],
    ],
    sit: [
      ['Spencer Rattler', 'QB', '30.9 last week with Tyler Shough listed as out in our data, but 13.1 the game before; Tampa Bay allows the 5th-fewest QB points, and New Orleans is implied for 18.0.', null, 'C22'],
      ['Tyler Shough', 'QB', 'OUT. Listed as out in our data and did not practice Wednesday (shoulder); he said he is not throwing yet; the engine still projects 14.7.', null, 'C35'],
      ['Sean Tucker', 'RB', '4 carries on 9% of the snaps last week; Kenny Gainwell is on IR, so he is a flex only if Irving sits.', null, 'C48'],
      ['Audric Estime', 'RB', '4 carries on 38% of the snaps last week.', null, 'C64'],
      ['Alvin Kamara', 'RB', 'No carries and 1 target on 5% of the snaps last week.', null, 'C64'],
      ['Kenny Gainwell', 'RB', 'OUT. On IR (shoulder); the engine still projects 10.0.', null, 'C75'],
      ['Devaughn Vele', 'WR', '4 targets on 86% of the snaps for 6.1 last week.', null, 'C87'],
      ['Jordyn Tyson', 'WR', '5 targets on 73% of the snaps for 11.6 last week.', null, 'C87'],
      ['Ted Hurst III', 'WR', '9 targets on 92% of the snaps for 25.5 last week, but 7.6 and 5.7 the two games before.', null, 'C105'],
      ['Chris Godwin Jr.', 'WR', 'Full practice Wednesday (shoulder) after not playing in Week 14; 5 targets on 52% of the snaps in Week 13.', null, 'C105'],
      ['Juwan Johnson', 'TE', '8 targets for 13.0 last week and Tampa Bay allows the 6th-most TE points, but 0.0 and 1.3 in his two games before that; TE14.', 'TE14', 'C147'],
    ],
    also: 'Josiah Trotter is on the IDP board.',
  },
  {
    id: 'nyj-ari',
    slot: 'late',
    title: 'Jets at Cardinals',
    kick: 'Sun 4:05p',
    when: 'Sun 4:05p ET',
    away: 'NYJ',
    home: 'ARI',
    awayPts: 24.5,
    homePts: 19,
    line: 'NYJ -5.5',
    total: 43.5,
    weather: 'Retractable roof; 73F and sunny outside',
    rain: false,
    read: 'The Jets are a 5.5-point favorite over Arizona in a 43.5 total, implied for 24.5, and Arizona for 19. Trey McBride (TE1) is a start with 16.8 a game on a 29% target share, and the Jets allow the 12th-most TE points, though Kedon Slovis is first on the depth chart at quarterback. Garrett Wilson (WR24) is a flex on 8 targets last week and a 27% target share on the season, though Arizona allows the 16th-fewest WR points. Tyler Allgeier (RB17) is a flex on 21 and 29 carries his last two games, for 16.6 and 21.8, and the Jets allow the 9th-most RB points. James Conner is out on IR (foot). Michael Wilson is out, placed on IR Tuesday (neck). Geno Smith is a sit, with 13.5 and 13.4 the last two, though Arizona allows the 7th-most QB points. Kedon Slovis is a sit, first on the depth chart with Gardner Minshew II on IR. He had 21.4 on 94% of the snaps in Week 13, before the bye, but Arizona is implied for 19.0.',
    fpa: 'NYJ offense vs ARI D: QB 7, RB 10, WR 17, TE 5 · ARI offense vs NYJ D: QB 11, RB 9, WR 27, TE 12',
    start: [
      ['Trey McBride', 'TE', '16.8 a game on a 29% target share; the Jets allow the 12th-most TE points, though Kedon Slovis is first on the depth chart at quarterback.', 'TE1', 'C134'],
    ],
    flex: [
      ['Tyler Allgeier', 'RB', '21 and 29 carries his last two games, for 16.6 and 21.8, with James Conner, Jeremiyah Love and Trey Benson on IR; the Jets allow the 9th-most RB points, though Arizona is implied for 19.0.', 'RB17', 'C57'],
      ['Garrett Wilson', 'WR', '8 targets on 93% of the snaps last week, 27% target share; the Jets are implied for 24.5, though Arizona allows the 16th-fewest WR points.', 'WR24', 'C101'],
    ],
    watch: [],
    sit: [
      ['Geno Smith', 'QB', 'Arizona allows the 7th-most QB points and the Jets are implied for 24.5, but 13.5 and 13.4 the last two, 14.1 a game.', null, 'C20'],
      ['Kedon Slovis', 'QB', 'First on the depth chart with Gardner Minshew II on IR; 21.4 on 94% of the snaps in Week 13, before the bye, but Arizona is implied for 19.0.', null, 'C25'],
      ['Bam Knight', 'RB', 'Limited Wednesday (back); 8 carries on 19% of the snaps in Week 12, his last game.', null, 'C57'],
      ['Breece Hall', 'RB', '11 carries and 7 targets on 45% of the snaps for 8.6 last week, when Braelon Allen had 16 carries on 55%; RB27.', 'RB27', 'C67'],
      ['Braelon Allen', 'RB', '16 carries on 55% of the snaps last week, but for 8.3.', null, 'C67'],
      ['James Conner', 'RB', 'OUT. On IR (foot); the engine still projects 11.4.', null, 'C74'],
      ['Omar Cooper Jr.', 'WR', '5 targets on 77% of the snaps for 4.9 last week in his first game since Week 9.', null, 'C101'],
      ['Adonai Mitchell', 'WR', '6 targets on 84% of the snaps last week; limited Wednesday (hip).', null, 'C101'],
      ['Harrison Wallace III', 'WR', 'First on Arizona\'s depth chart with Michael Wilson on IR; 10 targets on 73% of the snaps for 21.4 in Week 13, before the bye, but the Jets allow the 6th-fewest WR points.', null, 'C117'],
      ['Reggie Virgil', 'WR', '5 targets on 66% of the snaps for 25.4 in Week 13, before the bye, but 0.0 and 3.5 the two games before.', null, 'C117'],
      ['Michael Wilson', 'WR', 'OUT. Placed on IR Tuesday (neck); the engine still projects 12.6.', null, 'C128'],
      ['Mason Taylor', 'TE', 'Arizona allows the 5th-most TE points, but 5 targets on 65% of the snaps last week and 7.5 a game.', null, 'C152'],
    ],
    also: 'David Bailey is on the IDP board.',
  },
  {
    id: 'dal-lar',
    slot: 'late',
    title: 'Cowboys at Rams',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'DAL',
    home: 'LAR',
    awayPts: 24,
    homePts: 27.5,
    line: 'LAR -3.5',
    total: 51.5,
    weather: 'Dome',
    rain: false,
    read: 'The Rams are a 3.5-point favorite over Dallas in a 51.5 total, implied for 27.5, and Dallas for 24. Dak Prescott (QB8) is a start with 20.9 a game, though the Rams allow the 6th-fewest QB points. CeeDee Lamb (WR3) is a start with 22.6 a game on a 33% target share. George Pickens (WR18) is a flex at 15.7 a game on a 24% target share, though 5 targets for 5.3 in Week 13, before the bye. Javonte Williams (RB16) is a flex at 17.9 a game on 17.8 carries, though the Rams allow the 4th-fewest RB points. Blake Corum (RB20) is a flex on 11 carries on 32% of the snaps last week, after 32 and 19 carries the two games before. Puka Nacua is out on IR (knee). Davante Adams is out on IR (hamstring), and he will not practice this week, his coach said. Matthew Stafford is a sit. Dallas allows the 3rd-most QB points, but he had 3.6, 10.2 and 5.0 the last three. Jake Ferguson is a sit, limited Wednesday (knee) and has not played since Week 9.',
    fpa: 'DAL offense vs LAR D: QB 27, RB 29, WR 29, TE 29 · LAR offense vs DAL D: QB 3, RB 4, WR 3, TE 21',
    start: [
      ['Dak Prescott', 'QB', '34.4, 35.9 and 25.5 before 7.8 in Week 13, the last game before the bye; 20.9 a game, and Dallas is implied for 24.0, though the Rams allow the 6th-fewest QB points.', 'QB8', 'C8'],
      ['CeeDee Lamb', 'WR', '22.6 a game on a 33% target share, and 20.2, 30.2, 20.4 and 20.9 his last four, though the Rams allow the 4th-fewest WR points.', 'WR3', 'C80'],
    ],
    flex: [
      ['Javonte Williams', 'RB', '17.9 a game on 17.8 carries; Dallas is implied for 24.0, though the Rams allow the 4th-fewest RB points and he had 14 carries for 7.6 in Week 13, before the bye.', 'RB16', 'C56'],
      ['Blake Corum', 'RB', 'Dallas allows the 4th-most RB points and the Rams are implied for 27.5, though 11 carries on 32% of the snaps last week after 32 and 19 carries the two games before.', 'RB20', 'C60'],
      ['George Pickens', 'WR', '15.7 a game on a 24% target share, though 5 targets for 5.3 in Week 13, before the bye, and the Rams allow the 4th-fewest WR points.', 'WR18', 'C95'],
    ],
    watch: [],
    sit: [
      ['Matthew Stafford', 'QB', 'Dallas allows the 3rd-most QB points and the Rams are implied for 27.5, but 3.6, 10.2 and 5.0 the last three with Puka Nacua and Davante Adams on IR.', null, 'C19'],
      ['Kyren Williams', 'RB', '6 carries on 71% of the snaps for 3.5 last week, 2.5 the game before; limited Wednesday (toe).', null, 'C60'],
      ['Konata Mumpfield', 'WR', 'First on the Rams\' depth chart with Puka Nacua and Davante Adams on IR; 7 targets on 97% of the snaps for 9.7 last week; limited Wednesday (chest).', null, 'C122'],
      ['Puka Nacua', 'WR', 'OUT. On IR (knee); the engine still projects 25.8.', null, 'C126'],
      ['Davante Adams', 'WR', 'OUT. On IR (hamstring) and will not practice this week, his coach said; the engine still projects 16.9.', null, 'C127'],
      ['Tyler Higbee', 'TE', '9 targets on 63% of the snaps last week, but for 6.7.', null, 'C155'],
      ['Jake Ferguson', 'TE', 'Limited Wednesday (knee) and has not played since Week 9.', null, 'C162'],
    ],
    also: null,
  },
  {
    id: 'den-lv',
    slot: 'late',
    title: 'Broncos at Raiders',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'DEN',
    home: 'LV',
    awayPts: 26.25,
    homePts: 19.25,
    line: 'DEN -7',
    total: 45.5,
    weather: 'Dome',
    rain: false,
    read: 'Denver is a 7-point favorite over Las Vegas in a 45.5 total, implied for 26.25, and Las Vegas for 19.25. Bo Nix (QB11) is a start with 22.4 and 17.2 the last two, and the Raiders allow the 4th-most QB points. Ashton Jeanty (RB11) is a start with 15.8 a game on an 18% target share, and Denver allows the 15th-most RB points, though Las Vegas is implied for 19.25. Brock Bowers (TE2) is a start, limited Wednesday (ankle), with 17.6 a game, and Denver allows the 4th-most TE points. The Denver Broncos (DST8) defense is a start at 8.5 a game, with Las Vegas implied for 19.25. Pat Bryant (WR20) is a flex on 31.5 and 17.9 the last two, and the Raiders allow the 7th-most WR points. Jonah Coleman (RB13) is a flex, and the Raiders allow the 7th-most RB points, though his snap share has gone 85%, 66%, 55% and 46% the last four games. Fernando Mendoza is a sit at 12.3 a game.',
    fpa: 'DEN offense vs LV D: QB 4, RB 7, WR 7, TE 3 · LV offense vs DEN D: QB 20, RB 15, WR 28, TE 4',
    start: [
      ['Bo Nix', 'QB', 'The Raiders allow the 4th-most QB points and Denver is implied for 26.25; 22.4 and 17.2 the last two, though 14.1 a game; QB11.', 'QB11', 'C11'],
      ['Ashton Jeanty', 'RB', '16 carries and 9 targets last week, 15.8 a game on an 18% target share; Denver allows the 15th-most RB points, though Las Vegas is implied for 19.25.', 'RB11', 'C51'],
      ['Brock Bowers', 'TE', '7 targets on 52% of the snaps last week in his first game since Week 10; limited Wednesday (ankle), 17.6 a game, and Denver allows the 4th-most TE points.', 'TE2', 'C135'],
      ['Denver Broncos', 'DEF', 'Las Vegas is implied for 19.25; 8.5 a game, though 5 last week.', 'DST8', 'C174'],
    ],
    flex: [
      ['Jonah Coleman', 'RB', 'The Raiders allow the 7th-most RB points and Denver is implied for 26.25, though his snap share has gone 85%, 66%, 55% and 46% the last four games, with 14 carries for 10.9 last week.', 'RB13', 'C53'],
      ['Pat Bryant', 'WR', '31.5 and 17.9 the last two, on 78% of the snaps last week; the Raiders allow the 7th-most WR points, and Denver is implied for 26.25.', 'WR20', 'C97'],
    ],
    watch: [],
    sit: [
      ['Fernando Mendoza', 'QB', '10.3 on 79% of the snaps last week, 12.3 a game; Las Vegas is implied for 19.25.', null, 'C29'],
      ['RJ Harvey', 'RB', '2 carries and 7 targets on 37% of the snaps for 15.1 last week.', null, 'C53'],
      ['Jaylen Waddle', 'WR', '4 targets on 68% of the snaps last week; full practice Wednesday (ankle).', null, 'C97'],
      ['Courtland Sutton', 'WR', '6 targets for 5.5 last week, 6.0 a game.', null, 'C97'],
      ['Tre Tucker', 'WR', '7 targets for 19.7 last week, but 1.9, 7.0 and 3.4 the three games before; Denver allows the 5th-fewest WR points.', null, 'C116'],
      ['Michael Mayer', 'TE', '6 targets on 75% of the snaps for 5.7 last week with Bowers back.', null, 'C135'],
      ['Evan Engram', 'TE', '2 targets on 40% of the snaps last week, though the Raiders allow the 3rd-most TE points.', null, 'C157'],
    ],
    also: 'Nakobe Dean and Alex Singleton are both on the IDP board.',
  },
  {
    id: 'det-min',
    slot: 'prime',
    title: 'Lions at Vikings',
    kick: 'Sun 8:20p',
    when: 'Sunday Night · 8:20p ET',
    away: 'DET',
    home: 'MIN',
    awayPts: 20,
    homePts: 24.5,
    line: 'MIN -4.5',
    total: 44.5,
    weather: 'Dome',
    rain: false,
    read: 'Minnesota is a 4.5-point favorite over Detroit in a 44.5 total, implied for 24.5, and Detroit for 20. This is the Sunday night game. Justin Jefferson (WR5) is a start on 14 targets last week and a 33% target share on the season, and Detroit allows the 10th-most WR points. Amon-Ra St. Brown (WR4) is a start with 13 targets for 25.2 last week, though Minnesota allows the 3rd-fewest WR points. Jahmyr Gibbs (RB1) is a start if active, limited Wednesday (ankle) after sitting out Week 14. T.J. Hockenson (TE7) is a start if active, after not practicing Wednesday (illness and chest). The Minnesota Vikings (DST4) defense is a start, with 13.5 a game and Detroit implied for 20.0. Jameson Williams (WR17) is a flex on 10 targets for 31.5 last week, though Minnesota allows the 3rd-fewest WR points. Aaron Jones Sr. (RB21) is a flex on 10 carries and 4 targets last week, and Detroit allows the 16th-most RB points. Jared Goff is a sit, with 25.8 last week, but Minnesota allows the fewest QB points.',
    fpa: 'DET offense vs MIN D: QB 32, RB 31, WR 30, TE 27 · MIN offense vs DET D: QB 2, RB 16, WR 10, TE 1',
    start: [
      ['Amon-Ra St. Brown', 'WR', '13 targets for 25.2 last week, 31% target share, though Minnesota allows the 3rd-fewest WR points and Detroit is implied for 20.0.', 'WR4', 'C81'],
      ['Justin Jefferson', 'WR', '14 targets on 90% of the snaps last week, 33% target share; Detroit allows the 10th-most WR points, and he was limited Wednesday for rest.', 'WR5', 'C82'],
      ['Minnesota Vikings', 'DEF', '13.5 a game, 18 in two of the last three; Detroit is implied for 20.0.', 'DST4', 'C170'],
    ],
    flex: [
      ['Aaron Jones Sr.', 'RB', '10 carries and 4 targets on 51% of the snaps last week, 14.0, 16.8 and 9.7 the last three; Detroit allows the 16th-most RB points, and Minnesota is implied for 24.5.', 'RB21', 'C61'],
      ['Jameson Williams', 'WR', '10 targets for 31.5 last week, though 2 targets for 3.4 the game before and Minnesota allows the 3rd-fewest WR points.', 'WR17', 'C94'],
    ],
    watch: [
      ['Jahmyr Gibbs', 'RB', 'START if active. Limited Wednesday (ankle) after sitting out Week 14; 29.4 a game on 21.7 carries, though Minnesota allows the 2nd-fewest RB points and Detroit is implied for 20.0.', 'RB1', 'C41'],
      ['T.J. Hockenson', 'TE', 'START if active. Did not practice Wednesday (illness and chest), though his coach hopes he returns Thursday; Detroit allows the most TE points, and he had 8 targets on 81% of the snaps last week.', 'TE7', 'C140'],
    ],
    sit: [
      ['Kirk Cousins', 'QB', 'Detroit allows the 2nd-most QB points and Minnesota is implied for 24.5, but 4.5 last week, and 7.4 and 9.2 in two of the three games before.', null, 'C16'],
      ['Jared Goff', 'QB', '25.8 last week, but Minnesota allows the fewest QB points and Detroit is implied for 20.0.', null, 'C18'],
      ['Isiah Pacheco', 'RB', '15 carries on 42% of the snaps for 8.7 last week with Gibbs out; a flex only if Gibbs sits.', null, 'C41'],
      ['Sione Vaki', 'RB', 'Did not practice Wednesday (concussion); 7 carries on 42% of the snaps last week.', null, 'C41'],
      ['Jordan Mason', 'RB', '12 carries on 38% of the snaps for 11.0 last week, but 1.2 targets a game.', null, 'C61'],
      ['Jordan Addison', 'WR', '5 targets on 71% of the snaps for 10.0 last week.', null, 'C119'],
      ['Sam LaPorta', 'TE', '5.3 and 5.8 the last two; Minnesota allows the 6th-fewest TE points, and Detroit is implied for 20.0; TE13.', 'TE13', 'C146'],
    ],
    also: 'Blake Cashman is on the IDP board.',
  },
  {
    id: 'ne-kc',
    slot: 'prime',
    title: 'Patriots at Chiefs',
    kick: 'Mon 8:15p',
    when: 'Monday Night · 8:15p ET',
    away: 'NE',
    home: 'KC',
    awayPts: 13.5,
    homePts: 24,
    line: 'KC -10.5',
    total: 37.5,
    weather: '58F, wind 20, partly cloudy',
    rain: false,
    read: 'Kansas City is a 10.5-point favorite over New England in a 37.5 total, implied for 24, and New England for 13.5. This is the Monday night game. Kenneth Walker III (RB7) is a start on 19 carries and 81% of the snaps last week, at 22.6 a game on the season. Travis Kelce (TE5) is a start on 10 targets on 87% of the snaps for 23.0 last week, though New England allows the 3rd-fewest TE points. The Kansas City Chiefs (DST2) defense is a start at 9.4 a game, though 3 last week, with New England implied for 13.5. Patrick Mahomes (QB14) is a sit. He is questionable in our data after tweaking his left hamstring Sunday. Rhamondre Stevenson (RB25) is a sit, with 7.5 last week on 13 carries and 5 targets. Tommy DeVito is a sit as the starter with Drake Maye out, and he is questionable in our data (ribs), though he said he is ready to play. Drake Maye is out for Week 15 (fibula), his coach confirmed. A.J. Brown is out on IR (hamstring).',
    fpa: 'NE offense vs KC D: QB 30, RB 26, WR 32, TE 9 · KC offense vs NE D: QB 21, RB 17, WR 4, TE 30',
    start: [
      ['Kenneth Walker III', 'RB', '19 carries on 81% of the snaps last week, 22.6 a game; Kansas City is implied for 24.0 as a 10.5-point favorite, though 10.5 last week.', 'RB7', 'C47'],
      ['Travis Kelce', 'TE', '10 targets on 87% of the snaps for 23.0 last week, 13.1 a game, though New England allows the 3rd-fewest TE points.', 'TE5', 'C138'],
      ['Kansas City Chiefs', 'DEF', 'New England is implied for 13.5, tied for the lowest on the slate, with Drake Maye out; 9.4 a game, though 3 last week.', 'DST2', 'C168'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Patrick Mahomes', 'QB', 'Questionable in our data after tweaking his left hamstring Sunday, though he said he will play Monday; 7.2, 13.2 and 13.9 the last three, and 20 mph wind is forecast; QB14.', 'QB14', 'C14'],
      ['Tommy DeVito', 'QB', 'The starter with Drake Maye out; questionable in our data (ribs), though he said he is ready to play, and New England is implied for 13.5, tied for the lowest on the slate.', null, 'C27'],
      ['Drake Maye', 'QB', 'OUT. Out for Week 15, his coach confirmed Monday (fibula); the engine still projects 16.2.', null, 'C34'],
      ['Emmett Johnson', 'RB', '1 carry on 19% of the snaps last week.', null, 'C47'],
      ['Rhamondre Stevenson', 'RB', '13 carries and 5 targets on 77% of the snaps last week, but for 7.5; New England is implied for 13.5, tied for the lowest on the slate, and Kansas City allows the 7th-fewest RB points; RB25.', 'RB25', 'C65'],
      ['Rashee Rice', 'WR', '4 targets on 65% of the snaps for 5.5 last week, and 3.9 and 9.2 the two games before, though New England allows the 4th-most WR points.', null, 'C113'],
      ['Josh Downs', 'WR', '5 targets on 60% of the snaps for 3.7 last week.', null, 'C113'],
      ['Xavier Worthy', 'WR', '2 targets on 52% of the snaps last week, for 0.0.', null, 'C113'],
      ['Mack Hollins', 'WR', '9 targets on 90% of the snaps last week, for 3.4; Kansas City allows the fewest WR points.', null, 'C120'],
      ['A.J. Brown', 'WR', 'OUT. On IR (hamstring); the engine still projects 8.7.', null, 'C133'],
      ['Hunter Henry', 'TE', 'Kansas City allows the 9th-most TE points, but New England is implied for 13.5, tied for the lowest on the slate.', null, 'C150'],
    ],
    also: null,
  },
];

const QB_ROWS = [
  [1, 'Josh Allen', 'BUF', '35.1 on 10 carries last week, 22.7 a game; Buffalo is implied for 29.75 on Saturday night in a 56.5 total, the highest total on the slate', 'start'],
  [2, 'Joe Burrow', 'CIN', '22.8 a game; Cincinnati is implied for 29.5 in a 55.5 total, the second-highest total on the slate, though 10.2 and 14.7 the last two', 'start'],
  [3, 'Brock Purdy', 'SF', 'San Francisco is implied for 30.5 on Thursday, the highest on the slate; 19.5 on 8 carries last week, 22.8 a game', 'start'],
  [4, 'Jordan Love', 'GB', '23.8 and 29.3 the last two; Green Bay is implied for 28.0 as a 13.5-point favorite, though Miami allows the 16th-fewest QB points', 'start'],
  [5, 'Cam Ward', 'TEN', '22.2, 24.4, 26.1 and 21.5 his last four; Indianapolis allows the 15th-most QB points, and Tennessee is implied for 23.5', 'start'],
  [6, 'Caleb Williams', 'CHI', 'Chicago is implied for 26.75 in a 56.5 total, the highest total on the slate; 18.8 a game, though 16.9 last week and Buffalo allows the 10th-fewest QB points', 'start'],
  [7, 'Bryce Young', 'CAR', '28.2 last week after 20.2 in each of the two games before; Carolina is implied for 26.0 in a 55.5 total, and Cincinnati allows the 14th-most QB points; full practice Wednesday (foot)', 'start'],
  [8, 'Dak Prescott', 'DAL', '34.4, 35.9 and 25.5 before 7.8 in Week 13, the last game before the bye; 20.9 a game, and Dallas is implied for 24.0, though the Rams allow the 6th-fewest QB points', 'start'],
  [9, 'Anthony Richardson Sr.', 'IND', 'Tennessee allows the most QB points; 17.4 on 13 carries and 26.5 on 9 carries in the two games he played every snap, and Indianapolis is implied for 25.0', 'start'],
  [10, 'Baker Mayfield', 'TB', '28.2 last week; New Orleans allows the 9th-most QB points and Tampa Bay is implied for 24.5, though 13.2 a game; QB10', 'start'],
  [11, 'Bo Nix', 'DEN', 'The Raiders allow the 4th-most QB points and Denver is implied for 26.25; 22.4 and 17.2 the last two, though 14.1 a game; QB11', 'start'],
  [12, 'Jayden Daniels', 'WAS', '14.7 on 9 carries and 100% of the snaps last week; full practice Wednesday (elbow), and Atlanta allows the 11th-most QB points; QB12', 'start'],
  [13, 'Sam Darnold', 'SEA', '29.4 last week and Philadelphia allows the 6th-most QB points, but 6.3 the game before and 14.3 a game; QB13', 'sit'],
  [14, 'Patrick Mahomes', 'KC', 'Questionable in our data after tweaking his left hamstring Sunday, though he said he will play Monday; 7.2, 13.2 and 13.9 the last three, and 20 mph wind is forecast; QB14', 'sit'],
];

const RB_ROWS = [
  [1, 'Jahmyr Gibbs', 'DET', 'If active. Limited Wednesday (ankle) after sitting out Week 14; 29.4 a game on 21.7 carries, though Minnesota allows the 2nd-fewest RB points and Detroit is implied for 20.0', 'start'],
  [2, 'Christian McCaffrey', 'SF', '16 carries on 74% of the snaps last week, 21.9 a game on an 18% target share; San Francisco is implied for 30.5, the highest on the slate, and the Chargers allow the 6th-most RB points', 'start'],
  [3, 'Chuba Hubbard', 'CAR', '31 carries for 39.5 last week, 23.3 a game on 19.6 carries; Carolina is implied for 26.0, though Cincinnati allows the 9th-fewest RB points, and Wednesday was a rest day', 'start'],
  [4, 'James Cook III', 'BUF', '26.7 last week, 19.1 a game on 20.8 carries; Buffalo is implied for 29.75, and Chicago allows the 12th-most RB points', 'start'],
  [5, 'Jonathan Taylor', 'IND', '31 carries on 88% of the snaps for 23.5 last week; Tennessee allows the 11th-most RB points, and Indianapolis is implied for 25.0', 'start'],
  [6, 'Chase Brown', 'CIN', 'Carolina allows the most RB points and Cincinnati is implied for 29.5; 17 carries and 5 targets on 82% of the snaps for 21.0 last week', 'start'],
  [7, 'Kenneth Walker III', 'KC', '19 carries on 81% of the snaps last week, 22.6 a game; Kansas City is implied for 24.0 as a 10.5-point favorite, though 10.5 last week', 'start'],
  [8, 'Bucky Irving', 'TB', 'If active. Did not practice Wednesday (ankle and a personal matter); New Orleans allows the 2nd-most RB points, and he had 17 carries on 74% of the snaps last week, 18.3 a game', 'start'],
  [9, 'Bijan Robinson', 'ATL', '8 carries and 4 targets on 72% of the snaps for 14.4 last week, 19.5 a game; Atlanta is implied for 18.0, and Washington allows the 8th-fewest RB points', 'start'],
  [10, 'Josh Jacobs', 'GB', '19 carries on 57% of the snaps for 18.1 last week; Green Bay is implied for 28.0 and Miami allows the 8th-most RB points; limited Wednesday (finger)', 'start'],
  [11, 'Ashton Jeanty', 'LV', '16 carries and 9 targets last week, 15.8 a game on an 18% target share; Denver allows the 15th-most RB points, though Las Vegas is implied for 19.25', 'start'],
  [12, 'Tony Pollard', 'TEN', 'If active. Did not practice Wednesday (ankle); 18 carries and 5 targets on 91% of the snaps for 24.8 last week, with Tyjae Spears on IR, and Indianapolis allows the 14th-most RB points', 'start'],
  [13, 'Jonah Coleman', 'DEN', 'The Raiders allow the 7th-most RB points and Denver is implied for 26.25, though his snap share has gone 85%, 66%, 55% and 46% the last four games, with 14 carries for 10.9 last week', 'flex'],
  [14, 'Jacory Croskey-Merritt', 'WAS', 'Atlanta allows the 3rd-most RB points; 17 carries on 53% of the snaps for 14.4 last week, and 15.7, 15.7 and 11.9 the three games before', 'flex'],
  [15, 'Zach Charbonnet', 'SEA', '18 carries on 69% of the snaps for 16.9 last week after 23 carries for 26.5, with Jadarian Price on IR; Seattle is implied for 25.0 on Saturday', 'flex'],
  [16, 'Javonte Williams', 'DAL', '17.9 a game on 17.8 carries; Dallas is implied for 24.0, though the Rams allow the 4th-fewest RB points and he had 14 carries for 7.6 in Week 13, before the bye', 'flex'],
  [17, 'Tyler Allgeier', 'ARI', '21 and 29 carries his last two games, for 16.6 and 21.8, with James Conner, Jeremiyah Love and Trey Benson on IR; the Jets allow the 9th-most RB points, though Arizona is implied for 19.0', 'flex'],
  [18, 'D\'Andre Swift', 'CHI', 'Full practice on the week\'s first report (knee) after not playing in Week 14; Chicago is implied for 26.75 in a 56.5 total, though he played 47% of the snaps in Week 13', 'flex'],
  [19, 'Bhayshul Tuten', 'JAX', '20 carries on 58% of the snaps for 13.9 last week in his first game since Week 11; limited Wednesday (ankle), and Houston allows the 13th-fewest RB points', 'flex'],
  [20, 'Blake Corum', 'LAR', 'Dallas allows the 4th-most RB points and the Rams are implied for 27.5, though 11 carries on 32% of the snaps last week after 32 and 19 carries the two games before', 'flex'],
  [21, 'Aaron Jones Sr.', 'MIN', '10 carries and 4 targets on 51% of the snaps last week, 14.0, 16.8 and 9.7 the last three; Detroit allows the 16th-most RB points, and Minnesota is implied for 24.5', 'flex'],
  [22, 'Derrick Henry', 'BAL', '15 carries on 58% of the snaps for 8.6 last week, 15.3 a game on 17.9 carries; Baltimore is implied for 18.5, and Pittsburgh allows the 14th-fewest RB points', 'flex'],
  [23, 'Omarion Hampton', 'LAC', '16 carries on 74% of the snaps for 12.9 last week, and Kimani Vidal is ruled out, though San Francisco allows the 3rd-fewest RB points and the Chargers are implied for 20.0', 'flex'],
  [24, 'Travis Etienne Jr.', 'NO', '10 carries and 3 targets on 59% of the snaps for 14.9 last week, his highest snap share in his last four games; New Orleans is implied for 18.0, and Tampa Bay allows the 6th-fewest RB points; RB24', 'flex'],
  [25, 'Rhamondre Stevenson', 'NE', '13 carries and 5 targets on 77% of the snaps last week, but for 7.5; New England is implied for 13.5, tied for the lowest on the slate, and Kansas City allows the 7th-fewest RB points; RB25', 'sit'],
  [26, 'Quinshon Judkins', 'CLE', 'Did not practice Wednesday (concussion) after not playing in Week 14; RB26', 'sit'],
  [27, 'Breece Hall', 'NYJ', '11 carries and 7 targets on 45% of the snaps for 8.6 last week, when Braelon Allen had 16 carries on 55%; RB27', 'sit'],
];

const WR_ROWS = [
  [1, 'Jaxon Smith-Njigba', 'SEA', '9 targets for 42.1 last week, 26.0 a game on a 38% target share; Philadelphia allows the 2nd-most WR points, and Seattle is implied for 25.0', 'start'],
  [2, 'Ja\'Marr Chase', 'CIN', 'Carolina allows the 5th-most WR points and Cincinnati is implied for 29.5; 29% target share, 19.4 a game', 'start'],
  [3, 'CeeDee Lamb', 'DAL', '22.6 a game on a 33% target share, and 20.2, 30.2, 20.4 and 20.9 his last four, though the Rams allow the 4th-fewest WR points', 'start'],
  [4, 'Amon-Ra St. Brown', 'DET', '13 targets for 25.2 last week, 31% target share, though Minnesota allows the 3rd-fewest WR points and Detroit is implied for 20.0', 'start'],
  [5, 'Justin Jefferson', 'MIN', '14 targets on 90% of the snaps last week, 33% target share; Detroit allows the 10th-most WR points, and he was limited Wednesday for rest', 'start'],
  [6, 'Drake London', 'ATL', '12 targets for 26.6 last week and 11 for 22.8 the game before, both with Andy Dalton at quarterback; Washington allows the 9th-most WR points', 'start'],
  [7, 'Carnell Tate', 'TEN', '13.8, 22.1, 30.7 and 23.2 his last four; 11 targets on 99% of the snaps last week, though Indianapolis allows the 13th-fewest WR points', 'start'],
  [8, 'Christian Watson', 'GB', '11 targets on 87% of the snaps for 16.8 last week, 18.2 a game; Green Bay is implied for 28.0, though Miami allows the 7th-fewest WR points', 'start'],
  [9, 'Matthew Golden', 'GB', '25.6 and 25.4 the last two, 27% target share; Green Bay is implied for 28.0', 'start'],
  [10, 'Chris Olave', 'NO', '11 targets for 27.6 last week with Spencer Rattler at quarterback, 29% target share, though Tampa Bay allows the 12th-fewest WR points and New Orleans is implied for 18.0', 'start'],
  [11, 'Tee Higgins', 'CIN', '6 targets on 71% of the snaps last week in his first game since Week 11; 17.4 a game, and Cincinnati is implied for 29.5 against a defense that allows the 5th-most WR points', 'start'],
  [12, 'Tetairoa McMillan', 'CAR', 'Carolina is implied for 26.0 in a 55.5 total; 19.1, 13.7, 22.4 and 18.1 his last four, though Cincinnati allows the 10th-fewest WR points', 'start'],
  [13, 'Nico Collins', 'HOU', '9 targets on 90% of the snaps for 15.3 last week; Jacksonville allows the 11th-most WR points, and Houston is implied for 22.75; WR13', 'start'],
  [14, 'Zay Flowers', 'BAL', 'Limited Wednesday (foot); 9 targets for 18.8 last week, 29% target share, though Pittsburgh allows the 9th-fewest WR points and Baltimore is implied for 18.5', 'flex'],
  [15, 'Rome Odunze', 'CHI', 'Chicago is implied for 26.75 in a 56.5 total, the highest total on the slate; 26.7 and 29.9 before 10.3 on 6 targets last week', 'flex'],
  [16, 'Khalil Shakir', 'BUF', '20.0 and 21.3 the last two on 7 and 9 targets; Buffalo is implied for 29.75', 'flex'],
  [17, 'Jameson Williams', 'DET', '10 targets for 31.5 last week, though 2 targets for 3.4 the game before and Minnesota allows the 3rd-fewest WR points', 'flex'],
  [18, 'George Pickens', 'DAL', '15.7 a game on a 24% target share, though 5 targets for 5.3 in Week 13, before the bye, and the Rams allow the 4th-fewest WR points', 'flex'],
  [19, 'Jakobi Meyers', 'JAX', '15 and 12 targets his last two games, for 17.3 and 23.8; Houston allows the 15th-most WR points, though Trevor Lawrence did not practice Wednesday (concussion)', 'flex'],
  [20, 'Pat Bryant', 'DEN', '31.5 and 17.9 the last two, on 78% of the snaps last week; the Raiders allow the 7th-most WR points, and Denver is implied for 26.25', 'flex'],
  [21, 'Ladd McConkey', 'LAC', '17.2 and 18.0 the last two on 9 and 7 targets; San Francisco allows the 14th-most WR points, though the Chargers are implied for 20.0', 'flex'],
  [22, 'DJ Moore', 'BUF', '8 targets for 20.0 last week; Buffalo is implied for 29.75, though 3.5 and 7.5 the two games before', 'flex'],
  [23, 'Malik Nabers', 'NYG', '9 targets on 80% of the snaps for 13.6 last week, 28% target share, though Cleveland allows the 8th-fewest WR points', 'flex'],
  [24, 'Garrett Wilson', 'NYJ', '8 targets on 93% of the snaps last week, 27% target share; the Jets are implied for 24.5, though Arizona allows the 16th-fewest WR points', 'flex'],
  [25, 'KC Concepcion', 'CLE', '10 targets for 16.9 last week, 17.4 the game before; the Giants allow the 12th-most WR points, though Cleveland is implied for 19.25', 'flex'],
  [26, 'Deebo Samuel Sr.', 'SF', 'If active. Questionable for Thursday (shoulder) after two limited practices; 8 targets on 45% of the snaps for 14.2 last week, and San Francisco is implied for 30.5', 'flex'],
  [27, 'Jalen Coker', 'CAR', '9 targets on 78% of the snaps for 17.0 last week; Carolina is implied for 26.0 in a 55.5 total, though 2.0 the game before', 'flex'],
  [28, 'Emeka Egbuka', 'TB', '6 targets on 97% of the snaps last week, 23% target share; Tampa Bay is implied for 24.5, though New Orleans allows the 14th-fewest WR points', 'flex'],
  [29, 'Luther Burden III', 'CHI', '5 targets on 77% of the snaps for 14.1 last week, 13.1 a game; Chicago is implied for 26.75 in a 56.5 total', 'flex'],
  [30, 'Xavier Hutchinson', 'HOU', '10 targets for 16.7 last week and 7 for 12.3 the game before; Jacksonville allows the 11th-most WR points; limited Wednesday (hip); WR30', 'flex'],
  [31, 'DeVonta Smith', 'PHI', '4 targets for 0.0 last week; Seattle allows the 2nd-fewest WR points, and Philadelphia is implied for 13.5, tied for the lowest on the slate; WR31', 'sit'],
  [32, 'Parker Washington', 'JAX', 'Limited Wednesday (shoulder) and has not played since Week 11, and Trevor Lawrence did not practice (concussion); WR32', 'sit'],
  [33, 'Stefon Diggs', 'WAS', '5 targets in each of his last two games, for 6.0 and 8.8; Wednesday was a rest day; WR33', 'sit'],
];

const TE_ROWS = [
  [1, 'Trey McBride', 'ARI', '16.8 a game on a 29% target share; the Jets allow the 12th-most TE points, though Kedon Slovis is first on the depth chart at quarterback', 'start'],
  [2, 'Brock Bowers', 'LV', '7 targets on 52% of the snaps last week in his first game since Week 10; limited Wednesday (ankle), 17.6 a game, and Denver allows the 4th-most TE points', 'start'],
  [3, 'Isaiah Likely', 'NYG', '11 and 12 targets his last two games, for 18.7 and 19.6; full practice Wednesday (calf), and Cleveland allows the 13th-most TE points', 'start'],
  [4, 'George Kittle', 'SF', 'San Francisco is implied for 30.5, the highest on the slate; 14.3 a game, on 87% of the snaps last week', 'start'],
  [5, 'Travis Kelce', 'KC', '10 targets on 87% of the snaps for 23.0 last week, 13.1 a game, though New England allows the 3rd-fewest TE points', 'start'],
  [6, 'Harold Fannin Jr.', 'CLE', '7 targets on 84% of the snaps for 16.5 last week, 12.1 a game; limited Wednesday (groin)', 'start'],
  [7, 'T.J. Hockenson', 'MIN', 'If active. Did not practice Wednesday (illness and chest), though his coach hopes he returns Thursday; Detroit allows the most TE points, and he had 8 targets on 81% of the snaps last week', 'start'],
  [8, 'Cade Otton', 'TB', '9 targets on 90% of the snaps for 21.5 last week; New Orleans allows the 7th-most TE points; full practice Wednesday (thumb)', 'start'],
  [9, 'Kyle Pitts Sr.', 'ATL', 'Washington allows the 2nd-most TE points; 7 targets on 78% of the snaps last week, though 7.5 a game, and limited Wednesday (foot)', 'start'],
  [10, 'Tyler Warren', 'IND', '6 targets on 94% of the snaps last week, 23% target share, though for 6.4, and Tennessee allows the 11th-fewest TE points', 'start'],
  [11, 'Tommy Tremble', 'CAR', '7 targets on 91% of the snaps for 25.7 last week, and Darren Waller did not practice Wednesday (knee); Carolina is implied for 26.0, and Cincinnati allows the 10th-most TE points; TE11', 'start'],
  [12, 'Dalton Kincaid', 'BUF', 'Buffalo is implied for 29.75; 5 targets on 62% of the snaps last week, 9.8 a game, though Chicago allows the 8th-fewest TE points; TE12', 'start'],
  [13, 'Sam LaPorta', 'DET', '5.3 and 5.8 the last two; Minnesota allows the 6th-fewest TE points, and Detroit is implied for 20.0; TE13', 'sit'],
  [14, 'Juwan Johnson', 'NO', '8 targets for 13.0 last week and Tampa Bay allows the 6th-most TE points, but 0.0 and 1.3 in his two games before that; TE14', 'sit'],
];

const DST_ROWS = [
  [1, 'Seattle Seahawks', 'SEA', 'Philadelphia is implied for 13.5, tied for the lowest on the slate, with Joe Milton III first on the depth chart and Jalen Hurts on IR; 16 and 20 the last two, 12.5 a game', 'start'],
  [2, 'Kansas City Chiefs', 'KC', 'New England is implied for 13.5, tied for the lowest on the slate, with Drake Maye out; 9.4 a game, though 3 last week', 'start'],
  [3, 'Green Bay Packers', 'GB', 'Miami is implied for 14.5 as a 13.5-point underdog with Kyle McCord at quarterback, though 8.1 a game and 0 last week', 'start'],
  [4, 'Minnesota Vikings', 'MIN', '13.5 a game, 18 in two of the last three; Detroit is implied for 20.0', 'start'],
  [5, 'Pittsburgh Steelers', 'PIT', 'Baltimore is implied for 18.5 with Jacoby Brissett at quarterback, in a 39.5 total; 10.8 a game', 'start'],
  [6, 'Tampa Bay Buccaneers', 'TB', 'New Orleans is implied for 18.0 with Tyler Shough listed as out in our data; 14 and 11 the last two', 'start'],
  [7, 'San Francisco 49ers', 'SF', '13 last week, 10.8 a game; the Chargers are implied for 20.0 as 10.5-point underdogs', 'start'],
  [8, 'Denver Broncos', 'DEN', 'Las Vegas is implied for 19.25; 8.5 a game, though 5 last week', 'start'],
];

const RULINGS = [
  [
    'C1',
    [
      ['Josh Allen', 'QB', 'BUF', 'START', '35.1 on 10 carries last week, 22.7 a game; Buffalo is implied for 29.75 on Saturday night in a 56.5 total, the highest total on the slate.'],
    ],
  ],
  [
    'C2',
    [
      ['Joe Burrow', 'QB', 'CIN', 'START', '22.8 a game; Cincinnati is implied for 29.5 in a 55.5 total, the second-highest total on the slate, though 10.2 and 14.7 the last two.'],
    ],
  ],
  [
    'C3',
    [
      ['Brock Purdy', 'QB', 'SF', 'START', 'San Francisco is implied for 30.5 on Thursday, the highest on the slate; 19.5 on 8 carries last week, 22.8 a game.'],
    ],
  ],
  [
    'C4',
    [
      ['Jordan Love', 'QB', 'GB', 'START', '23.8 and 29.3 the last two; Green Bay is implied for 28.0 as a 13.5-point favorite, though Miami allows the 16th-fewest QB points.'],
    ],
  ],
  [
    'C5',
    [
      ['Cam Ward', 'QB', 'TEN', 'START', '22.2, 24.4, 26.1 and 21.5 his last four; Indianapolis allows the 15th-most QB points, and Tennessee is implied for 23.5.'],
    ],
  ],
  [
    'C6',
    [
      ['Caleb Williams', 'QB', 'CHI', 'START', 'Chicago is implied for 26.75 in a 56.5 total, the highest total on the slate; 18.8 a game, though 16.9 last week and Buffalo allows the 10th-fewest QB points.'],
    ],
  ],
  [
    'C7',
    [
      ['Bryce Young', 'QB', 'CAR', 'START', '28.2 last week after 20.2 in each of the two games before; Carolina is implied for 26.0 in a 55.5 total, and Cincinnati allows the 14th-most QB points; full practice Wednesday (foot).'],
    ],
  ],
  [
    'C8',
    [
      ['Dak Prescott', 'QB', 'DAL', 'START', '34.4, 35.9 and 25.5 before 7.8 in Week 13, the last game before the bye; 20.9 a game, and Dallas is implied for 24.0, though the Rams allow the 6th-fewest QB points.'],
    ],
  ],
  [
    'C9',
    [
      ['Anthony Richardson Sr.', 'QB', 'IND', 'START', 'Tennessee allows the most QB points; 17.4 on 13 carries and 26.5 on 9 carries in the two games he played every snap, and Indianapolis is implied for 25.0.'],
    ],
  ],
  [
    'C10',
    [
      ['Baker Mayfield', 'QB', 'TB', 'START', '28.2 last week; New Orleans allows the 9th-most QB points and Tampa Bay is implied for 24.5, though 13.2 a game; QB10.'],
    ],
  ],
  [
    'C11',
    [
      ['Bo Nix', 'QB', 'DEN', 'START', 'The Raiders allow the 4th-most QB points and Denver is implied for 26.25; 22.4 and 17.2 the last two, though 14.1 a game; QB11.'],
    ],
  ],
  [
    'C12',
    [
      ['Jayden Daniels', 'QB', 'WAS', 'START', '14.7 on 9 carries and 100% of the snaps last week; full practice Wednesday (elbow), and Atlanta allows the 11th-most QB points; QB12.'],
    ],
  ],
  [
    'C13',
    [
      ['Sam Darnold', 'QB', 'SEA', 'SIT', '29.4 last week and Philadelphia allows the 6th-most QB points, but 6.3 the game before and 14.3 a game; QB13.'],
    ],
  ],
  [
    'C14',
    [
      ['Patrick Mahomes', 'QB', 'KC', 'SIT', 'Questionable in our data after tweaking his left hamstring Sunday, though he said he will play Monday; 7.2, 13.2 and 13.9 the last three, and 20 mph wind is forecast; QB14.'],
    ],
  ],
  [
    'C15',
    [
      ['C.J. Stroud', 'QB', 'HOU', 'SIT', '11.8 and 13.3 the last two, and Jacksonville allows the 9th-fewest QB points; 19.6 a game.'],
    ],
  ],
  [
    'C16',
    [
      ['Kirk Cousins', 'QB', 'MIN', 'SIT', 'Detroit allows the 2nd-most QB points and Minnesota is implied for 24.5, but 4.5 last week, and 7.4 and 9.2 in two of the three games before.'],
    ],
  ],
  [
    'C17',
    [
      ['Justin Herbert', 'QB', 'LAC', 'SIT', '32.6 on 9 carries last week, but 5.0 the game before and 13.2 a game; the Chargers are implied for 20.0 as 10.5-point underdogs Thursday.'],
    ],
  ],
  [
    'C18',
    [
      ['Jared Goff', 'QB', 'DET', 'SIT', '25.8 last week, but Minnesota allows the fewest QB points and Detroit is implied for 20.0.'],
    ],
  ],
  [
    'C19',
    [
      ['Matthew Stafford', 'QB', 'LAR', 'SIT', 'Dallas allows the 3rd-most QB points and the Rams are implied for 27.5, but 3.6, 10.2 and 5.0 the last three with Puka Nacua and Davante Adams on IR.'],
    ],
  ],
  [
    'C20',
    [
      ['Geno Smith', 'QB', 'NYJ', 'SIT', 'Arizona allows the 7th-most QB points and the Jets are implied for 24.5, but 13.5 and 13.4 the last two, 14.1 a game.'],
    ],
  ],
  [
    'C21',
    [
      ['Trevor Lawrence', 'QB', 'JAX', 'SIT', 'Did not practice Wednesday (concussion); 7.2 last week, and Houston allows the 14th-fewest QB points.'],
      ['Quinn Ewers', 'QB', 'JAX', 'SIT', 'Second on the depth chart; the starter only if Lawrence is not cleared.'],
    ],
  ],
  [
    'C22',
    [
      ['Spencer Rattler', 'QB', 'NO', 'SIT', '30.9 last week with Tyler Shough listed as out in our data, but 13.1 the game before; Tampa Bay allows the 5th-fewest QB points, and New Orleans is implied for 18.0.'],
    ],
  ],
  [
    'C23',
    [
      ['Jacoby Brissett', 'QB', 'BAL', 'SIT', 'The starter with Lamar Jackson on IR; 21.5 last week, but Pittsburgh allows the 4th-fewest QB points and Baltimore is implied for 18.5.'],
    ],
  ],
  [
    'C24',
    [
      ['Shedeur Sanders', 'QB', 'CLE', 'SIT', 'The starter with Deshaun Watson on IR; 21.9 and 15.7 the last two and the Giants allow the 5th-most QB points, but Cleveland is implied for 19.25 and he had 4 carries last week after 11.'],
    ],
  ],
  [
    'C25',
    [
      ['Kedon Slovis', 'QB', 'ARI', 'SIT', 'First on the depth chart with Gardner Minshew II on IR; 21.4 on 94% of the snaps in Week 13, before the bye, but Arizona is implied for 19.0.'],
    ],
  ],
  [
    'C26',
    [
      ['Joe Milton III', 'QB', 'PHI', 'SIT', 'First on the depth chart with Jalen Hurts on IR, but 2.0 on 76% of the snaps last week, when Tanner McKee played the rest; Seattle allows the 2nd-fewest QB points.'],
    ],
  ],
  [
    'C27',
    [
      ['Tommy DeVito', 'QB', 'NE', 'SIT', 'The starter with Drake Maye out; questionable in our data (ribs), though he said he is ready to play, and New England is implied for 13.5, tied for the lowest on the slate.'],
    ],
  ],
  [
    'C28',
    [
      ['J.J. McCarthy', 'QB', 'NYG', 'SIT', '14.2, 12.6, 14.0 and 12.1 his last four; Cleveland allows the 8th-fewest QB points.'],
    ],
  ],
  [
    'C29',
    [
      ['Fernando Mendoza', 'QB', 'LV', 'SIT', '10.3 on 79% of the snaps last week, 12.3 a game; Las Vegas is implied for 19.25.'],
    ],
  ],
  [
    'C30',
    [
      ['Mason Rudolph', 'QB', 'PIT', 'SIT', 'First on the depth chart; 9.7, 13.6 and 7.8 in his three games at 100% of the snaps.'],
    ],
  ],
  [
    'C31',
    [
      ['Kyle McCord', 'QB', 'MIA', 'SIT', 'The starter with Malik Willis on IR; 18.1 last week, but Miami is implied for 14.5 as a 13.5-point underdog.'],
    ],
  ],
  [
    'C32',
    [
      ['Andy Dalton', 'QB', 'ATL', 'SIT', 'First on the depth chart with Michael Penix Jr. on IR; 18.0 on 100% of the snaps last week, though Atlanta is implied for 18.0 as a 5.5-point underdog.'],
    ],
  ],
  [
    'C33',
    [
      ['Deshaun Watson', 'QB', 'CLE', 'OUT', 'On IR after knee surgery; the engine still projects 16.9.'],
    ],
  ],
  [
    'C34',
    [
      ['Drake Maye', 'QB', 'NE', 'OUT', 'Out for Week 15, his coach confirmed Monday (fibula); the engine still projects 16.2.'],
    ],
  ],
  [
    'C35',
    [
      ['Tyler Shough', 'QB', 'NO', 'OUT', 'Listed as out in our data and did not practice Wednesday (shoulder); he said he is not throwing yet; the engine still projects 14.7.'],
    ],
  ],
  [
    'C36',
    [
      ['Jalen Hurts', 'QB', 'PHI', 'OUT', 'On IR; the engine still projects 14.4.'],
    ],
  ],
  [
    'C37',
    [
      ['Jaxson Dart', 'QB', 'NYG', 'OUT', 'On IR (knee); the engine still projects 13.3.'],
    ],
  ],
  [
    'C38',
    [
      ['Malik Willis', 'QB', 'MIA', 'OUT', 'Still on IR, though he was limited Wednesday (groin); the engine still projects 13.1.'],
    ],
  ],
  [
    'C39',
    [
      ['Lamar Jackson', 'QB', 'BAL', 'OUT', 'On IR (thumb); the engine still projects 13.0.'],
    ],
  ],
  [
    'C40',
    [
      ['Michael Penix Jr.', 'QB', 'ATL', 'OUT', 'On IR with a shoulder sprain; the engine still projects 11.9.'],
    ],
  ],
  [
    'C41',
    [
      ['Jahmyr Gibbs', 'RB', 'DET', 'START if active', 'Limited Wednesday (ankle) after sitting out Week 14; 29.4 a game on 21.7 carries, though Minnesota allows the 2nd-fewest RB points and Detroit is implied for 20.0.'],
      ['Isiah Pacheco', 'RB', 'DET', 'SIT', '15 carries on 42% of the snaps for 8.7 last week with Gibbs out; a flex only if Gibbs sits.'],
      ['Sione Vaki', 'RB', 'DET', 'SIT', 'Did not practice Wednesday (concussion); 7 carries on 42% of the snaps last week.'],
    ],
  ],
  [
    'C42',
    [
      ['Christian McCaffrey', 'RB', 'SF', 'START', '16 carries on 74% of the snaps last week, 21.9 a game on an 18% target share; San Francisco is implied for 30.5, the highest on the slate, and the Chargers allow the 6th-most RB points.'],
    ],
  ],
  [
    'C43',
    [
      ['Chuba Hubbard', 'RB', 'CAR', 'START', '31 carries for 39.5 last week, 23.3 a game on 19.6 carries; Carolina is implied for 26.0, though Cincinnati allows the 9th-fewest RB points, and Wednesday was a rest day.'],
    ],
  ],
  [
    'C44',
    [
      ['James Cook III', 'RB', 'BUF', 'START', '26.7 last week, 19.1 a game on 20.8 carries; Buffalo is implied for 29.75, and Chicago allows the 12th-most RB points.'],
    ],
  ],
  [
    'C45',
    [
      ['Jonathan Taylor', 'RB', 'IND', 'START', '31 carries on 88% of the snaps for 23.5 last week; Tennessee allows the 11th-most RB points, and Indianapolis is implied for 25.0.'],
    ],
  ],
  [
    'C46',
    [
      ['Chase Brown', 'RB', 'CIN', 'START', 'Carolina allows the most RB points and Cincinnati is implied for 29.5; 17 carries and 5 targets on 82% of the snaps for 21.0 last week.'],
    ],
  ],
  [
    'C47',
    [
      ['Kenneth Walker III', 'RB', 'KC', 'START', '19 carries on 81% of the snaps last week, 22.6 a game; Kansas City is implied for 24.0 as a 10.5-point favorite, though 10.5 last week.'],
      ['Emmett Johnson', 'RB', 'KC', 'SIT', '1 carry on 19% of the snaps last week.'],
    ],
  ],
  [
    'C48',
    [
      ['Bucky Irving', 'RB', 'TB', 'START if active', 'Did not practice Wednesday (ankle and a personal matter); New Orleans allows the 2nd-most RB points, and he had 17 carries on 74% of the snaps last week, 18.3 a game.'],
      ['Sean Tucker', 'RB', 'TB', 'SIT', '4 carries on 9% of the snaps last week; Kenny Gainwell is on IR, so he is a flex only if Irving sits.'],
    ],
  ],
  [
    'C49',
    [
      ['Bijan Robinson', 'RB', 'ATL', 'START', '8 carries and 4 targets on 72% of the snaps for 14.4 last week, 19.5 a game; Atlanta is implied for 18.0, and Washington allows the 8th-fewest RB points.'],
    ],
  ],
  [
    'C50',
    [
      ['Josh Jacobs', 'RB', 'GB', 'START', '19 carries on 57% of the snaps for 18.1 last week; Green Bay is implied for 28.0 and Miami allows the 8th-most RB points; limited Wednesday (finger).'],
    ],
  ],
  [
    'C51',
    [
      ['Ashton Jeanty', 'RB', 'LV', 'START', '16 carries and 9 targets last week, 15.8 a game on an 18% target share; Denver allows the 15th-most RB points, though Las Vegas is implied for 19.25.'],
    ],
  ],
  [
    'C52',
    [
      ['Tony Pollard', 'RB', 'TEN', 'START if active', 'Did not practice Wednesday (ankle); 18 carries and 5 targets on 91% of the snaps for 24.8 last week, with Tyjae Spears on IR, and Indianapolis allows the 14th-most RB points.'],
    ],
  ],
  [
    'C53',
    [
      ['Jonah Coleman', 'RB', 'DEN', 'FLEX', 'The Raiders allow the 7th-most RB points and Denver is implied for 26.25, though his snap share has gone 85%, 66%, 55% and 46% the last four games, with 14 carries for 10.9 last week.'],
      ['RJ Harvey', 'RB', 'DEN', 'SIT', '2 carries and 7 targets on 37% of the snaps for 15.1 last week.'],
    ],
  ],
  [
    'C54',
    [
      ['Jacory Croskey-Merritt', 'RB', 'WAS', 'FLEX', 'Atlanta allows the 3rd-most RB points; 17 carries on 53% of the snaps for 14.4 last week, and 15.7, 15.7 and 11.9 the three games before.'],
    ],
  ],
  [
    'C55',
    [
      ['Zach Charbonnet', 'RB', 'SEA', 'FLEX', '18 carries on 69% of the snaps for 16.9 last week after 23 carries for 26.5, with Jadarian Price on IR; Seattle is implied for 25.0 on Saturday.'],
      ['Emanuel Wilson', 'RB', 'SEA', 'SIT', '10 carries on 27% of the snaps last week.'],
    ],
  ],
  [
    'C56',
    [
      ['Javonte Williams', 'RB', 'DAL', 'FLEX', '17.9 a game on 17.8 carries; Dallas is implied for 24.0, though the Rams allow the 4th-fewest RB points and he had 14 carries for 7.6 in Week 13, before the bye.'],
    ],
  ],
  [
    'C57',
    [
      ['Tyler Allgeier', 'RB', 'ARI', 'FLEX', '21 and 29 carries his last two games, for 16.6 and 21.8, with James Conner, Jeremiyah Love and Trey Benson on IR; the Jets allow the 9th-most RB points, though Arizona is implied for 19.0.'],
      ['Bam Knight', 'RB', 'ARI', 'SIT', 'Limited Wednesday (back); 8 carries on 19% of the snaps in Week 12, his last game.'],
    ],
  ],
  [
    'C58',
    [
      ['D\'Andre Swift', 'RB', 'CHI', 'FLEX', 'Full practice on the week\'s first report (knee) after not playing in Week 14; Chicago is implied for 26.75 in a 56.5 total, though he played 47% of the snaps in Week 13.'],
      ['Kyle Monangai', 'RB', 'CHI', 'SIT', '21 carries on 82% of the snaps for 16.2 last week with Swift out; a flex only if Swift sits.'],
    ],
  ],
  [
    'C59',
    [
      ['Bhayshul Tuten', 'RB', 'JAX', 'FLEX', '20 carries on 58% of the snaps for 13.9 last week in his first game since Week 11; limited Wednesday (ankle), and Houston allows the 13th-fewest RB points.'],
      ['J.K. Dobbins', 'RB', 'JAX', 'SIT', '9 carries on 20% of the snaps last week.'],
    ],
  ],
  [
    'C60',
    [
      ['Blake Corum', 'RB', 'LAR', 'FLEX', 'Dallas allows the 4th-most RB points and the Rams are implied for 27.5, though 11 carries on 32% of the snaps last week after 32 and 19 carries the two games before.'],
      ['Kyren Williams', 'RB', 'LAR', 'SIT', '6 carries on 71% of the snaps for 3.5 last week, 2.5 the game before; limited Wednesday (toe).'],
    ],
  ],
  [
    'C61',
    [
      ['Aaron Jones Sr.', 'RB', 'MIN', 'FLEX', '10 carries and 4 targets on 51% of the snaps last week, 14.0, 16.8 and 9.7 the last three; Detroit allows the 16th-most RB points, and Minnesota is implied for 24.5.'],
      ['Jordan Mason', 'RB', 'MIN', 'SIT', '12 carries on 38% of the snaps for 11.0 last week, but 1.2 targets a game.'],
    ],
  ],
  [
    'C62',
    [
      ['Derrick Henry', 'RB', 'BAL', 'FLEX', '15 carries on 58% of the snaps for 8.6 last week, 15.3 a game on 17.9 carries; Baltimore is implied for 18.5, and Pittsburgh allows the 14th-fewest RB points.'],
      ['Justice Hill', 'RB', 'BAL', 'SIT', '4 carries and 3 targets on 40% of the snaps last week.'],
    ],
  ],
  [
    'C63',
    [
      ['Omarion Hampton', 'RB', 'LAC', 'FLEX', '16 carries on 74% of the snaps for 12.9 last week, and Kimani Vidal is ruled out, though San Francisco allows the 3rd-fewest RB points and the Chargers are implied for 20.0.'],
    ],
  ],
  [
    'C64',
    [
      ['Travis Etienne Jr.', 'RB', 'NO', 'FLEX', '10 carries and 3 targets on 59% of the snaps for 14.9 last week, his highest snap share in his last four games; New Orleans is implied for 18.0, and Tampa Bay allows the 6th-fewest RB points; RB24.'],
      ['Audric Estime', 'RB', 'NO', 'SIT', '4 carries on 38% of the snaps last week.'],
      ['Alvin Kamara', 'RB', 'NO', 'SIT', 'No carries and 1 target on 5% of the snaps last week.'],
    ],
  ],
  [
    'C65',
    [
      ['Rhamondre Stevenson', 'RB', 'NE', 'SIT', '13 carries and 5 targets on 77% of the snaps last week, but for 7.5; New England is implied for 13.5, tied for the lowest on the slate, and Kansas City allows the 7th-fewest RB points; RB25.'],
    ],
  ],
  [
    'C66',
    [
      ['Quinshon Judkins', 'RB', 'CLE', 'SIT', 'Did not practice Wednesday (concussion) after not playing in Week 14; RB26.'],
      ['Raheim Sanders', 'RB', 'CLE', 'SIT', '24 carries on 51% of the snaps for 22.7 last week with Judkins out, but no targets; a flex only if Judkins is ruled out.'],
      ['Dylan Sampson', 'RB', 'CLE', 'SIT', '10 carries and 6 targets on 49% of the snaps for 16.1 last week with Judkins out.'],
    ],
  ],
  [
    'C67',
    [
      ['Breece Hall', 'RB', 'NYJ', 'SIT', '11 carries and 7 targets on 45% of the snaps for 8.6 last week, when Braelon Allen had 16 carries on 55%; RB27.'],
      ['Braelon Allen', 'RB', 'NYJ', 'SIT', '16 carries on 55% of the snaps last week, but for 8.3.'],
    ],
  ],
  [
    'C68',
    [
      ['Jaylen Warren', 'RB', 'PIT', 'SIT', '13 carries and 5 targets on 54% of the snaps for 9.4 last week; Baltimore allows the 11th-fewest RB points.'],
    ],
  ],
  [
    'C69',
    [
      ['Saquon Barkley', 'RB', 'PHI', 'SIT', '10 carries on 59% of the snaps for 6.1 last week, 9.3 a game; Philadelphia is implied for 13.5, tied for the lowest on the slate.'],
    ],
  ],
  [
    'C70',
    [
      ['Cam Skattebo', 'RB', 'NYG', 'SIT', '11 carries on 48% of the snaps for 6.2 last week; Cleveland allows the 10th-fewest RB points.'],
    ],
  ],
  [
    'C71',
    [
      ['Woody Marks', 'RB', 'HOU', 'SIT', '13 carries on 50% of the snaps last week, when Jawhar Jordan had 12 carries on 50%; Jacksonville allows the fewest RB points.'],
    ],
  ],
  [
    'C72',
    [
      ['Ollie Gordon II', 'RB', 'MIA', 'SIT', 'Did not practice Wednesday (ankle); 7 carries on 34% of the snaps in Week 13, his last game, and Miami is implied for 14.5.'],
      ['Kaytron Allen', 'RB', 'MIA', 'SIT', '15 carries on 41% of the snaps for 7.5 last week with Gordon out.'],
      ['Jaylen Wright', 'RB', 'MIA', 'SIT', '9 carries and 3 targets on 45% of the snaps for 14.7 last week with Gordon out.'],
    ],
  ],
  [
    'C73',
    [
      ['De\'Von Achane', 'RB', 'MIA', 'OUT', 'On IR (knee); the engine still projects 15.1.'],
    ],
  ],
  [
    'C74',
    [
      ['James Conner', 'RB', 'ARI', 'OUT', 'On IR (foot); the engine still projects 11.4.'],
    ],
  ],
  [
    'C75',
    [
      ['Kenny Gainwell', 'RB', 'TB', 'OUT', 'On IR (shoulder); the engine still projects 10.0.'],
    ],
  ],
  [
    'C76',
    [
      ['David Montgomery', 'RB', 'HOU', 'OUT', 'On IR (foot); the engine still projects 8.2.'],
    ],
  ],
  [
    'C77',
    [
      ['Kimani Vidal', 'RB', 'LAC', 'OUT', 'Ruled out for Thursday (knee); the engine still projects 6.1.'],
    ],
  ],
  [
    'C78',
    [
      ['Jaxon Smith-Njigba', 'WR', 'SEA', 'START', '9 targets for 42.1 last week, 26.0 a game on a 38% target share; Philadelphia allows the 2nd-most WR points, and Seattle is implied for 25.0.'],
    ],
  ],
  [
    'C79',
    [
      ['Ja\'Marr Chase', 'WR', 'CIN', 'START', 'Carolina allows the 5th-most WR points and Cincinnati is implied for 29.5; 29% target share, 19.4 a game.'],
    ],
  ],
  [
    'C80',
    [
      ['CeeDee Lamb', 'WR', 'DAL', 'START', '22.6 a game on a 33% target share, and 20.2, 30.2, 20.4 and 20.9 his last four, though the Rams allow the 4th-fewest WR points.'],
    ],
  ],
  [
    'C81',
    [
      ['Amon-Ra St. Brown', 'WR', 'DET', 'START', '13 targets for 25.2 last week, 31% target share, though Minnesota allows the 3rd-fewest WR points and Detroit is implied for 20.0.'],
    ],
  ],
  [
    'C82',
    [
      ['Justin Jefferson', 'WR', 'MIN', 'START', '14 targets on 90% of the snaps last week, 33% target share; Detroit allows the 10th-most WR points, and he was limited Wednesday for rest.'],
    ],
  ],
  [
    'C83',
    [
      ['Drake London', 'WR', 'ATL', 'START', '12 targets for 26.6 last week and 11 for 22.8 the game before, both with Andy Dalton at quarterback; Washington allows the 9th-most WR points.'],
    ],
  ],
  [
    'C84',
    [
      ['Carnell Tate', 'WR', 'TEN', 'START', '13.8, 22.1, 30.7 and 23.2 his last four; 11 targets on 99% of the snaps last week, though Indianapolis allows the 13th-fewest WR points.'],
    ],
  ],
  [
    'C85',
    [
      ['Christian Watson', 'WR', 'GB', 'START', '11 targets on 87% of the snaps for 16.8 last week, 18.2 a game; Green Bay is implied for 28.0, though Miami allows the 7th-fewest WR points.'],
    ],
  ],
  [
    'C86',
    [
      ['Matthew Golden', 'WR', 'GB', 'START', '25.6 and 25.4 the last two, 27% target share; Green Bay is implied for 28.0.'],
    ],
  ],
  [
    'C87',
    [
      ['Chris Olave', 'WR', 'NO', 'START', '11 targets for 27.6 last week with Spencer Rattler at quarterback, 29% target share, though Tampa Bay allows the 12th-fewest WR points and New Orleans is implied for 18.0.'],
      ['Devaughn Vele', 'WR', 'NO', 'SIT', '4 targets on 86% of the snaps for 6.1 last week.'],
      ['Jordyn Tyson', 'WR', 'NO', 'SIT', '5 targets on 73% of the snaps for 11.6 last week.'],
    ],
  ],
  [
    'C88',
    [
      ['Tee Higgins', 'WR', 'CIN', 'START', '6 targets on 71% of the snaps last week in his first game since Week 11; 17.4 a game, and Cincinnati is implied for 29.5 against a defense that allows the 5th-most WR points.'],
    ],
  ],
  [
    'C89',
    [
      ['Tetairoa McMillan', 'WR', 'CAR', 'START', 'Carolina is implied for 26.0 in a 55.5 total; 19.1, 13.7, 22.4 and 18.1 his last four, though Cincinnati allows the 10th-fewest WR points.'],
    ],
  ],
  [
    'C90',
    [
      ['Nico Collins', 'WR', 'HOU', 'START', '9 targets on 90% of the snaps for 15.3 last week; Jacksonville allows the 11th-most WR points, and Houston is implied for 22.75; WR13.'],
    ],
  ],
  [
    'C91',
    [
      ['Zay Flowers', 'WR', 'BAL', 'FLEX', 'Limited Wednesday (foot); 9 targets for 18.8 last week, 29% target share, though Pittsburgh allows the 9th-fewest WR points and Baltimore is implied for 18.5.'],
    ],
  ],
  [
    'C92',
    [
      ['Rome Odunze', 'WR', 'CHI', 'FLEX', 'Chicago is implied for 26.75 in a 56.5 total, the highest total on the slate; 26.7 and 29.9 before 10.3 on 6 targets last week.'],
    ],
  ],
  [
    'C93',
    [
      ['Khalil Shakir', 'WR', 'BUF', 'FLEX', '20.0 and 21.3 the last two on 7 and 9 targets; Buffalo is implied for 29.75.'],
    ],
  ],
  [
    'C94',
    [
      ['Jameson Williams', 'WR', 'DET', 'FLEX', '10 targets for 31.5 last week, though 2 targets for 3.4 the game before and Minnesota allows the 3rd-fewest WR points.'],
    ],
  ],
  [
    'C95',
    [
      ['George Pickens', 'WR', 'DAL', 'FLEX', '15.7 a game on a 24% target share, though 5 targets for 5.3 in Week 13, before the bye, and the Rams allow the 4th-fewest WR points.'],
    ],
  ],
  [
    'C96',
    [
      ['Jakobi Meyers', 'WR', 'JAX', 'FLEX', '15 and 12 targets his last two games, for 17.3 and 23.8; Houston allows the 15th-most WR points, though Trevor Lawrence did not practice Wednesday (concussion).'],
    ],
  ],
  [
    'C97',
    [
      ['Pat Bryant', 'WR', 'DEN', 'FLEX', '31.5 and 17.9 the last two, on 78% of the snaps last week; the Raiders allow the 7th-most WR points, and Denver is implied for 26.25.'],
      ['Jaylen Waddle', 'WR', 'DEN', 'SIT', '4 targets on 68% of the snaps last week; full practice Wednesday (ankle).'],
      ['Courtland Sutton', 'WR', 'DEN', 'SIT', '6 targets for 5.5 last week, 6.0 a game.'],
    ],
  ],
  [
    'C98',
    [
      ['Ladd McConkey', 'WR', 'LAC', 'FLEX', '17.2 and 18.0 the last two on 9 and 7 targets; San Francisco allows the 14th-most WR points, though the Chargers are implied for 20.0.'],
      ['Quentin Johnston', 'WR', 'LAC', 'SIT', '8 targets for 24.6 last week, but 2.0, 3.2 and 3.9 the three games before.'],
    ],
  ],
  [
    'C99',
    [
      ['DJ Moore', 'WR', 'BUF', 'FLEX', '8 targets for 20.0 last week; Buffalo is implied for 29.75, though 3.5 and 7.5 the two games before.'],
    ],
  ],
  [
    'C100',
    [
      ['Malik Nabers', 'WR', 'NYG', 'FLEX', '9 targets on 80% of the snaps for 13.6 last week, 28% target share, though Cleveland allows the 8th-fewest WR points.'],
    ],
  ],
  [
    'C101',
    [
      ['Garrett Wilson', 'WR', 'NYJ', 'FLEX', '8 targets on 93% of the snaps last week, 27% target share; the Jets are implied for 24.5, though Arizona allows the 16th-fewest WR points.'],
      ['Omar Cooper Jr.', 'WR', 'NYJ', 'SIT', '5 targets on 77% of the snaps for 4.9 last week in his first game since Week 9.'],
      ['Adonai Mitchell', 'WR', 'NYJ', 'SIT', '6 targets on 84% of the snaps last week; limited Wednesday (hip).'],
    ],
  ],
  [
    'C102',
    [
      ['KC Concepcion', 'WR', 'CLE', 'FLEX', '10 targets for 16.9 last week, 17.4 the game before; the Giants allow the 12th-most WR points, though Cleveland is implied for 19.25.'],
    ],
  ],
  [
    'C103',
    [
      ['Deebo Samuel Sr.', 'WR', 'SF', 'FLEX if active', 'Questionable for Thursday (shoulder) after two limited practices; 8 targets on 45% of the snaps for 14.2 last week, and San Francisco is implied for 30.5.'],
      ['Keenan Allen', 'WR', 'SF', 'SIT', '3 targets on 50% of the snaps last week; a flex only if Samuel sits.'],
    ],
  ],
  [
    'C104',
    [
      ['Jalen Coker', 'WR', 'CAR', 'FLEX', '9 targets on 78% of the snaps for 17.0 last week; Carolina is implied for 26.0 in a 55.5 total, though 2.0 the game before.'],
    ],
  ],
  [
    'C105',
    [
      ['Emeka Egbuka', 'WR', 'TB', 'FLEX', '6 targets on 97% of the snaps last week, 23% target share; Tampa Bay is implied for 24.5, though New Orleans allows the 14th-fewest WR points.'],
      ['Ted Hurst III', 'WR', 'TB', 'SIT', '9 targets on 92% of the snaps for 25.5 last week, but 7.6 and 5.7 the two games before.'],
      ['Chris Godwin Jr.', 'WR', 'TB', 'SIT', 'Full practice Wednesday (shoulder) after not playing in Week 14; 5 targets on 52% of the snaps in Week 13.'],
    ],
  ],
  [
    'C106',
    [
      ['Luther Burden III', 'WR', 'CHI', 'FLEX', '5 targets on 77% of the snaps for 14.1 last week, 13.1 a game; Chicago is implied for 26.75 in a 56.5 total.'],
    ],
  ],
  [
    'C107',
    [
      ['Xavier Hutchinson', 'WR', 'HOU', 'FLEX', '10 targets for 16.7 last week and 7 for 12.3 the game before; Jacksonville allows the 11th-most WR points; limited Wednesday (hip); WR30.'],
      ['Tank Dell', 'WR', 'HOU', 'SIT', '3 targets on 34% of the snaps last week; limited Wednesday (shoulder).'],
      ['Marvin Harrison Jr.', 'WR', 'HOU', 'SIT', '8 targets on 77% of the snaps last week, for 8.8.'],
    ],
  ],
  [
    'C108',
    [
      ['DeVonta Smith', 'WR', 'PHI', 'SIT', '4 targets for 0.0 last week; Seattle allows the 2nd-fewest WR points, and Philadelphia is implied for 13.5, tied for the lowest on the slate; WR31.'],
      ['Makai Lemon', 'WR', 'PHI', 'SIT', '5 targets on 87% of the snaps last week, for 8.7.'],
    ],
  ],
  [
    'C109',
    [
      ['Parker Washington', 'WR', 'JAX', 'SIT', 'Limited Wednesday (shoulder) and has not played since Week 11, and Trevor Lawrence did not practice (concussion); WR32.'],
      ['Josh Cameron', 'WR', 'JAX', 'SIT', '6 targets on 92% of the snaps for 9.9 last week with Washington out.'],
    ],
  ],
  [
    'C110',
    [
      ['Stefon Diggs', 'WR', 'WAS', 'SIT', '5 targets in each of his last two games, for 6.0 and 8.8; Wednesday was a rest day; WR33.'],
    ],
  ],
  [
    'C111',
    [
      ['Antonio Williams', 'WR', 'WAS', 'SIT', 'Limited Wednesday (knee) and has not played since Week 12.'],
    ],
  ],
  [
    'C112',
    [
      ['Mike Evans', 'WR', 'SF', 'SIT', 'Questionable for Thursday (Achilles); 3 targets for 2.8 last week, and 5.9 and 9.4 the two games before.'],
    ],
  ],
  [
    'C113',
    [
      ['Rashee Rice', 'WR', 'KC', 'SIT', '4 targets on 65% of the snaps for 5.5 last week, and 3.9 and 9.2 the two games before, though New England allows the 4th-most WR points.'],
      ['Josh Downs', 'WR', 'KC', 'SIT', '5 targets on 60% of the snaps for 3.7 last week.'],
      ['Xavier Worthy', 'WR', 'KC', 'SIT', '2 targets on 52% of the snaps last week, for 0.0.'],
    ],
  ],
  [
    'C114',
    [
      ['DK Metcalf', 'WR', 'PIT', 'SIT', '6 targets on 95% of the snaps for 12.1 last week and Baltimore allows the 8th-most WR points, but 9.9 a game.'],
    ],
  ],
  [
    'C115',
    [
      ['Caleb Douglas', 'WR', 'MIA', 'SIT', 'Limited Wednesday (quadriceps); 4 targets on 53% of the snaps last week, and Miami is implied for 14.5.'],
    ],
  ],
  [
    'C116',
    [
      ['Tre Tucker', 'WR', 'LV', 'SIT', '7 targets for 19.7 last week, but 1.9, 7.0 and 3.4 the three games before; Denver allows the 5th-fewest WR points.'],
    ],
  ],
  [
    'C117',
    [
      ['Harrison Wallace III', 'WR', 'ARI', 'SIT', 'First on Arizona\'s depth chart with Michael Wilson on IR; 10 targets on 73% of the snaps for 21.4 in Week 13, before the bye, but the Jets allow the 6th-fewest WR points.'],
      ['Reggie Virgil', 'WR', 'ARI', 'SIT', '5 targets on 66% of the snaps for 25.4 in Week 13, before the bye, but 0.0 and 3.5 the two games before.'],
    ],
  ],
  [
    'C118',
    [
      ['Tre\' Harris', 'WR', 'LAC', 'SIT', 'Questionable for Thursday (back) and did not practice Wednesday; 3 targets on 59% of the snaps in Week 13, his last game.'],
    ],
  ],
  [
    'C119',
    [
      ['Jordan Addison', 'WR', 'MIN', 'SIT', '5 targets on 71% of the snaps for 10.0 last week.'],
    ],
  ],
  [
    'C120',
    [
      ['Mack Hollins', 'WR', 'NE', 'SIT', '9 targets on 90% of the snaps last week, for 3.4; Kansas City allows the fewest WR points.'],
    ],
  ],
  [
    'C121',
    [
      ['Malachi Fields', 'WR', 'NYG', 'SIT', '4 targets on 82% of the snaps last week, for 0.0.'],
    ],
  ],
  [
    'C122',
    [
      ['Konata Mumpfield', 'WR', 'LAR', 'SIT', 'First on the Rams\' depth chart with Puka Nacua and Davante Adams on IR; 7 targets on 97% of the snaps for 9.7 last week; limited Wednesday (chest).'],
    ],
  ],
  [
    'C123',
    [
      ['Cooper Kupp', 'WR', 'SEA', 'SIT', '1 target on 47% of the snaps last week.'],
    ],
  ],
  [
    'C124',
    [
      ['Jerry Jeudy', 'WR', 'CLE', 'SIT', '4 targets on 41% of the snaps last week.'],
      ['Denzel Boston', 'WR', 'CLE', 'SIT', 'Did not practice Wednesday (concussion); 2 targets on 23% of the snaps last week.'],
    ],
  ],
  [
    'C125',
    [
      ['Elic Ayomanor', 'WR', 'TEN', 'SIT', '4 targets on 79% of the snaps last week, for 7.9.'],
    ],
  ],
  [
    'C126',
    [
      ['Puka Nacua', 'WR', 'LAR', 'OUT', 'On IR (knee); the engine still projects 25.8.'],
    ],
  ],
  [
    'C127',
    [
      ['Davante Adams', 'WR', 'LAR', 'OUT', 'On IR (hamstring) and will not practice this week, his coach said; the engine still projects 16.9.'],
    ],
  ],
  [
    'C128',
    [
      ['Michael Wilson', 'WR', 'ARI', 'OUT', 'Placed on IR Tuesday (neck); the engine still projects 12.6.'],
    ],
  ],
  [
    'C129',
    [
      ['Alec Pierce', 'WR', 'IND', 'OUT', 'On IR (heel) and not in line to practice this week, his coach said; the engine still projects 10.3.'],
    ],
  ],
  [
    'C130',
    [
      ['Wan\'Dale Robinson', 'WR', 'TEN', 'OUT', 'On IR (ankle) and out for the season, his coach said; the engine still projects 10.2.'],
    ],
  ],
  [
    'C131',
    [
      ['Terry McLaurin', 'WR', 'WAS', 'OUT', 'On IR after surgery on a torn patellar tendon; the engine still projects 10.1.'],
    ],
  ],
  [
    'C132',
    [
      ['Malik Washington', 'WR', 'MIA', 'OUT', 'Placed on IR Tuesday (knee); the engine still projects 8.9.'],
    ],
  ],
  [
    'C133',
    [
      ['A.J. Brown', 'WR', 'NE', 'OUT', 'On IR (hamstring); the engine still projects 8.7.'],
    ],
  ],
  [
    'C134',
    [
      ['Trey McBride', 'TE', 'ARI', 'START', '16.8 a game on a 29% target share; the Jets allow the 12th-most TE points, though Kedon Slovis is first on the depth chart at quarterback.'],
    ],
  ],
  [
    'C135',
    [
      ['Brock Bowers', 'TE', 'LV', 'START', '7 targets on 52% of the snaps last week in his first game since Week 10; limited Wednesday (ankle), 17.6 a game, and Denver allows the 4th-most TE points.'],
      ['Michael Mayer', 'TE', 'LV', 'SIT', '6 targets on 75% of the snaps for 5.7 last week with Bowers back.'],
    ],
  ],
  [
    'C136',
    [
      ['Isaiah Likely', 'TE', 'NYG', 'START', '11 and 12 targets his last two games, for 18.7 and 19.6; full practice Wednesday (calf), and Cleveland allows the 13th-most TE points.'],
    ],
  ],
  [
    'C137',
    [
      ['George Kittle', 'TE', 'SF', 'START', 'San Francisco is implied for 30.5, the highest on the slate; 14.3 a game, on 87% of the snaps last week.'],
    ],
  ],
  [
    'C138',
    [
      ['Travis Kelce', 'TE', 'KC', 'START', '10 targets on 87% of the snaps for 23.0 last week, 13.1 a game, though New England allows the 3rd-fewest TE points.'],
    ],
  ],
  [
    'C139',
    [
      ['Harold Fannin Jr.', 'TE', 'CLE', 'START', '7 targets on 84% of the snaps for 16.5 last week, 12.1 a game; limited Wednesday (groin).'],
    ],
  ],
  [
    'C140',
    [
      ['T.J. Hockenson', 'TE', 'MIN', 'START if active', 'Did not practice Wednesday (illness and chest), though his coach hopes he returns Thursday; Detroit allows the most TE points, and he had 8 targets on 81% of the snaps last week.'],
    ],
  ],
  [
    'C141',
    [
      ['Cade Otton', 'TE', 'TB', 'START', '9 targets on 90% of the snaps for 21.5 last week; New Orleans allows the 7th-most TE points; full practice Wednesday (thumb).'],
    ],
  ],
  [
    'C142',
    [
      ['Kyle Pitts Sr.', 'TE', 'ATL', 'START', 'Washington allows the 2nd-most TE points; 7 targets on 78% of the snaps last week, though 7.5 a game, and limited Wednesday (foot).'],
    ],
  ],
  [
    'C143',
    [
      ['Tyler Warren', 'TE', 'IND', 'START', '6 targets on 94% of the snaps last week, 23% target share, though for 6.4, and Tennessee allows the 11th-fewest TE points.'],
    ],
  ],
  [
    'C144',
    [
      ['Tommy Tremble', 'TE', 'CAR', 'START', '7 targets on 91% of the snaps for 25.7 last week, and Darren Waller did not practice Wednesday (knee); Carolina is implied for 26.0, and Cincinnati allows the 10th-most TE points; TE11.'],
      ['Darren Waller', 'TE', 'CAR', 'SIT', 'Did not practice Wednesday (knee) after not playing in Week 14.'],
    ],
  ],
  [
    'C145',
    [
      ['Dalton Kincaid', 'TE', 'BUF', 'START', 'Buffalo is implied for 29.75; 5 targets on 62% of the snaps last week, 9.8 a game, though Chicago allows the 8th-fewest TE points; TE12.'],
    ],
  ],
  [
    'C146',
    [
      ['Sam LaPorta', 'TE', 'DET', 'SIT', '5.3 and 5.8 the last two; Minnesota allows the 6th-fewest TE points, and Detroit is implied for 20.0; TE13.'],
    ],
  ],
  [
    'C147',
    [
      ['Juwan Johnson', 'TE', 'NO', 'SIT', '8 targets for 13.0 last week and Tampa Bay allows the 6th-most TE points, but 0.0 and 1.3 in his two games before that; TE14.'],
    ],
  ],
  [
    'C148',
    [
      ['Pat Freiermuth', 'TE', 'PIT', 'SIT', 'Baltimore allows the 8th-most TE points, but 4 targets for 9.2 last week and 9.4 a game.'],
    ],
  ],
  [
    'C149',
    [
      ['Gunnar Helm', 'TE', 'TEN', 'SIT', '10 targets on 84% of the snaps for 14.3 last week, but 0.0 the game before.'],
    ],
  ],
  [
    'C150',
    [
      ['Hunter Henry', 'TE', 'NE', 'SIT', 'Kansas City allows the 9th-most TE points, but New England is implied for 13.5, tied for the lowest on the slate.'],
    ],
  ],
  [
    'C151',
    [
      ['Dalton Schultz', 'TE', 'HOU', 'SIT', '7 targets last week, but Jacksonville allows the fewest TE points.'],
    ],
  ],
  [
    'C152',
    [
      ['Mason Taylor', 'TE', 'NYJ', 'SIT', 'Arizona allows the 5th-most TE points, but 5 targets on 65% of the snaps last week and 7.5 a game.'],
    ],
  ],
  [
    'C153',
    [
      ['Mark Andrews', 'TE', 'BAL', 'SIT', '2 targets for 1.9 last week; Pittsburgh allows the 7th-fewest TE points.'],
    ],
  ],
  [
    'C154',
    [
      ['Chig Okonkwo', 'TE', 'WAS', 'SIT', '6 targets in each of his last two games, for 3.2 and 4.2.'],
    ],
  ],
  [
    'C155',
    [
      ['Tyler Higbee', 'TE', 'LAR', 'SIT', '9 targets on 63% of the snaps last week, but for 6.7.'],
    ],
  ],
  [
    'C156',
    [
      ['Mike Gesicki', 'TE', 'CIN', 'SIT', '4 targets on 32% of the snaps last week.'],
    ],
  ],
  [
    'C157',
    [
      ['Evan Engram', 'TE', 'DEN', 'SIT', '2 targets on 40% of the snaps last week, though the Raiders allow the 3rd-most TE points.'],
    ],
  ],
  [
    'C158',
    [
      ['AJ Barner', 'TE', 'SEA', 'SIT', '2 targets for 2.0 last week; Philadelphia allows the 2nd-fewest TE points.'],
    ],
  ],
  [
    'C159',
    [
      ['Greg Dulcich', 'TE', 'MIA', 'SIT', 'Limited Wednesday (ankle); Miami is implied for 14.5.'],
    ],
  ],
  [
    'C160',
    [
      ['Brenton Strange', 'TE', 'JAX', 'SIT', '1 target on 67% of the snaps last week, for 0.0.'],
    ],
  ],
  [
    'C161',
    [
      ['David Njoku', 'TE', 'LAC', 'SIT', '3 targets on 50% of the snaps last week.'],
    ],
  ],
  [
    'C162',
    [
      ['Jake Ferguson', 'TE', 'DAL', 'SIT', 'Limited Wednesday (knee) and has not played since Week 9.'],
    ],
  ],
  [
    'C163',
    [
      ['Dallas Goedert', 'TE', 'PHI', 'SIT', 'Limited on the week\'s first practice report (shoulder) and has not played since Week 12.'],
    ],
  ],
  [
    'C164',
    [
      ['Jonnu Smith', 'TE', 'GB', 'SIT', 'First on Green Bay\'s depth chart with Tucker Kraft on IR, but 1 target on 59% of the snaps last week.'],
    ],
  ],
  [
    'C165',
    [
      ['Colston Loveland', 'TE', 'CHI', 'OUT', 'Listed as out in our data, and his coach said he will not practice this week (knee); the engine still projects 9.1.'],
    ],
  ],
  [
    'C166',
    [
      ['Tucker Kraft', 'TE', 'GB', 'OUT', 'Placed on IR Wednesday (knee); the engine still projects 9.0.'],
    ],
  ],
  [
    'C167',
    [
      ['Seattle Seahawks', 'DEF', 'SEA', 'START', 'Philadelphia is implied for 13.5, tied for the lowest on the slate, with Joe Milton III first on the depth chart and Jalen Hurts on IR; 16 and 20 the last two, 12.5 a game.'],
    ],
  ],
  [
    'C168',
    [
      ['Kansas City Chiefs', 'DEF', 'KC', 'START', 'New England is implied for 13.5, tied for the lowest on the slate, with Drake Maye out; 9.4 a game, though 3 last week.'],
    ],
  ],
  [
    'C169',
    [
      ['Green Bay Packers', 'DEF', 'GB', 'START', 'Miami is implied for 14.5 as a 13.5-point underdog with Kyle McCord at quarterback, though 8.1 a game and 0 last week.'],
    ],
  ],
  [
    'C170',
    [
      ['Minnesota Vikings', 'DEF', 'MIN', 'START', '13.5 a game, 18 in two of the last three; Detroit is implied for 20.0.'],
    ],
  ],
  [
    'C171',
    [
      ['Pittsburgh Steelers', 'DEF', 'PIT', 'START', 'Baltimore is implied for 18.5 with Jacoby Brissett at quarterback, in a 39.5 total; 10.8 a game.'],
    ],
  ],
  [
    'C172',
    [
      ['Tampa Bay Buccaneers', 'DEF', 'TB', 'START', 'New Orleans is implied for 18.0 with Tyler Shough listed as out in our data; 14 and 11 the last two.'],
    ],
  ],
  [
    'C173',
    [
      ['San Francisco 49ers', 'DEF', 'SF', 'START', '13 last week, 10.8 a game; the Chargers are implied for 20.0 as 10.5-point underdogs.'],
    ],
  ],
  [
    'C174',
    [
      ['Denver Broncos', 'DEF', 'DEN', 'START', 'Las Vegas is implied for 19.25; 8.5 a game, though 5 last week.'],
    ],
  ],
];

const DST_TABLE = [
  ['Seattle Seahawks', 'at PHI', '13.5', 'START (DST1)', 'Philadelphia is implied for 13.5, tied for the lowest on the slate, with Joe Milton III first on the depth chart and Jalen Hurts on IR; 16 and 20 the last two, 12.5 a game.'],
  ['Kansas City Chiefs', 'vs NE', '13.5', 'START (DST2)', 'New England is implied for 13.5, tied for the lowest on the slate, with Drake Maye out; 9.4 a game, though 3 last week.'],
  ['Green Bay Packers', 'vs MIA', '14.5', 'START (DST3)', 'Miami is implied for 14.5 as a 13.5-point underdog with Kyle McCord at quarterback, though 8.1 a game and 0 last week.'],
  ['Minnesota Vikings', 'vs DET', '20', 'START (DST4)', '13.5 a game, 18 in two of the last three; Detroit is implied for 20.0.'],
  ['Pittsburgh Steelers', 'vs BAL', '18.5', 'START (DST5)', 'Baltimore is implied for 18.5 with Jacoby Brissett at quarterback, in a 39.5 total; 10.8 a game.'],
  ['Tampa Bay Buccaneers', 'vs NO', '18', 'START (DST6)', 'New Orleans is implied for 18.0 with Tyler Shough listed as out in our data; 14 and 11 the last two.'],
  ['San Francisco 49ers', 'at LAC', '20', 'START (DST7)', '13 last week, 10.8 a game; the Chargers are implied for 20.0 as 10.5-point underdogs.'],
  ['Denver Broncos', 'at LV', '19.25', 'START (DST8)', 'Las Vegas is implied for 19.25; 8.5 a game, though 5 last week.'],
];

const INJ_OUT = [
  ['Deshaun Watson', 'QB', 'CLE', 'On IR after knee surgery; the engine still projects 16.9.', 'Shedeur Sanders (SIT) is the starter.', 'out', 'C33'],
  ['Drake Maye', 'QB', 'NE', 'Out for Week 15, his coach confirmed Monday (fibula); the engine still projects 16.2.', 'Tommy DeVito (SIT) is the starter.', 'out', 'C34'],
  ['Tyler Shough', 'QB', 'NO', 'Listed as out in our data and did not practice Wednesday (shoulder); he said he is not throwing yet; the engine still projects 14.7.', 'Spencer Rattler (SIT) is next on the depth chart.', 'out', 'C35'],
  ['Jalen Hurts', 'QB', 'PHI', 'On IR; the engine still projects 14.4.', 'Joe Milton III (SIT) is first on the depth chart.', 'out', 'C36'],
  ['Jaxson Dart', 'QB', 'NYG', 'On IR (knee); the engine still projects 13.3.', 'J.J. McCarthy (SIT).', 'out', 'C37'],
  ['Malik Willis', 'QB', 'MIA', 'Still on IR, though he was limited Wednesday (groin); the engine still projects 13.1.', 'Kyle McCord (SIT).', 'out', 'C38'],
  ['Lamar Jackson', 'QB', 'BAL', 'On IR (thumb); the engine still projects 13.0.', 'Jacoby Brissett (SIT) is the starter.', 'out', 'C39'],
  ['Michael Penix Jr.', 'QB', 'ATL', 'On IR with a shoulder sprain; the engine still projects 11.9.', 'Andy Dalton (SIT) is first on the depth chart.', 'out', 'C40'],
  ['De\'Von Achane', 'RB', 'MIA', 'On IR (knee); the engine still projects 15.1.', 'Ollie Gordon II (SIT), who did not practice Wednesday, Kaytron Allen (SIT) and Jaylen Wright (SIT).', 'out', 'C73'],
  ['James Conner', 'RB', 'ARI', 'On IR (foot); the engine still projects 11.4.', 'Tyler Allgeier (FLEX, RB17).', 'out', 'C74'],
  ['Kenny Gainwell', 'RB', 'TB', 'On IR (shoulder); the engine still projects 10.0.', 'Bucky Irving (START if active, RB8), who did not practice Wednesday.', 'out', 'C75'],
  ['David Montgomery', 'RB', 'HOU', 'On IR (foot); the engine still projects 8.2.', 'Woody Marks (SIT).', 'out', 'C76'],
  ['Kimani Vidal', 'RB', 'LAC', 'Ruled out for Thursday (knee); the engine still projects 6.1.', 'Omarion Hampton (FLEX, RB23).', 'out', 'C77'],
  ['Puka Nacua', 'WR', 'LAR', 'On IR (knee); the engine still projects 25.8.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C126'],
  ['Davante Adams', 'WR', 'LAR', 'On IR (hamstring) and will not practice this week, his coach said; the engine still projects 16.9.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C127'],
  ['Michael Wilson', 'WR', 'ARI', 'Placed on IR Tuesday (neck); the engine still projects 12.6.', 'Harrison Wallace III (SIT). No Arizona receiver has a start or flex call.', 'out', 'C128'],
  ['Alec Pierce', 'WR', 'IND', 'On IR (heel) and not in line to practice this week, his coach said; the engine still projects 10.3.', 'No other Indianapolis receiver has a call.', 'out', 'C129'],
  ['Wan\'Dale Robinson', 'WR', 'TEN', 'On IR (ankle) and out for the season, his coach said; the engine still projects 10.2.', 'Carnell Tate (START, WR7) and Elic Ayomanor (SIT).', 'out', 'C130'],
  ['Terry McLaurin', 'WR', 'WAS', 'On IR after surgery on a torn patellar tendon; the engine still projects 10.1.', 'Stefon Diggs (SIT, WR33) and Antonio Williams (SIT).', 'out', 'C131'],
  ['Malik Washington', 'WR', 'MIA', 'Placed on IR Tuesday (knee); the engine still projects 8.9.', 'Caleb Douglas (SIT).', 'out', 'C132'],
  ['A.J. Brown', 'WR', 'NE', 'On IR (hamstring); the engine still projects 8.7.', 'Mack Hollins (SIT).', 'out', 'C133'],
  ['Colston Loveland', 'TE', 'CHI', 'Listed as out in our data, and his coach said he will not practice this week (knee); the engine still projects 9.1.', 'No other Chicago tight end has a call.', 'out', 'C165'],
  ['Tucker Kraft', 'TE', 'GB', 'Placed on IR Wednesday (knee); the engine still projects 9.0.', 'Jonnu Smith (SIT).', 'out', 'C166'],
];

const INJ_THU = [
  ['Deebo Samuel Sr.', 'WR', 'SF', 'Questionable for Thursday (shoulder) after two limited practices; 8 targets on 45% of the snaps for 14.2 last week, and San Francisco is implied for 30.5.', 'Keenan Allen (SIT), a flex only if Samuel sits. Carry a receiver who kicks off Saturday or later.', 'gtd', 'C103'],
  ['Mike Evans', 'WR', 'SF', 'Questionable for Thursday (Achilles); 3 targets for 2.8 last week, and 5.9 and 9.4 the two games before.', 'Keenan Allen (SIT). Carry a receiver who kicks off Saturday or later.', 'sit', 'C112'],
  ['Tre\' Harris', 'WR', 'LAC', 'Questionable for Thursday (back) and did not practice Wednesday; 3 targets on 59% of the snaps in Week 13, his last game.', 'Ladd McConkey (FLEX, WR21) and Quentin Johnston (SIT). Carry a receiver who kicks off Saturday or later.', 'sit', 'C118'],
];

const INJ_INTL = [
  ['Dallas Goedert', 'TE', 'PHI', 'Limited on the week\'s first practice report (shoulder) and has not played since Week 12.', 'No other Philadelphia tight end has a call. Carry a tight end who kicks off Sunday or later.', 'sit', 'C163'],
];

const INJ_ONE = [
  ['Bucky Irving', 'RB', 'TB', 'Did not practice Wednesday (ankle and a personal matter); New Orleans allows the 2nd-most RB points, and he had 17 carries on 74% of the snaps last week, 18.3 a game.', 'Sean Tucker (SIT), a flex only if Irving sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C48'],
  ['Tony Pollard', 'RB', 'TEN', 'Did not practice Wednesday (ankle); 18 carries and 5 targets on 91% of the snaps for 24.8 last week, with Tyjae Spears on IR, and Indianapolis allows the 14th-most RB points.', 'No other Tennessee back has a call. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C52'],
  ['Trevor Lawrence', 'QB', 'JAX', 'Did not practice Wednesday (concussion); 7.2 last week, and Houston allows the 14th-fewest QB points.', 'Quinn Ewers (SIT), the starter only if Lawrence is not cleared.', 'sit', 'C21'],
  ['Quinshon Judkins', 'RB', 'CLE', 'Did not practice Wednesday (concussion) after not playing in Week 14; RB26.', 'Raheim Sanders (SIT) and Dylan Sampson (SIT). Carry a back who kicks off at 4:05p or later.', 'sit', 'C66'],
  ['Ollie Gordon II', 'RB', 'MIA', 'Did not practice Wednesday (ankle); 7 carries on 34% of the snaps in Week 13, his last game, and Miami is implied for 14.5.', 'Kaytron Allen (SIT) and Jaylen Wright (SIT). Carry a back who kicks off at 4:05p or later.', 'sit', 'C72'],
  ['Parker Washington', 'WR', 'JAX', 'Limited Wednesday (shoulder) and has not played since Week 11, and Trevor Lawrence did not practice (concussion); WR32.', 'Jakobi Meyers (FLEX, WR19) and Josh Cameron (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C109'],
  ['Antonio Williams', 'WR', 'WAS', 'Limited Wednesday (knee) and has not played since Week 12.', 'Stefon Diggs (SIT, WR33). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C111'],
  ['Denzel Boston', 'WR', 'CLE', 'Did not practice Wednesday (concussion); 2 targets on 23% of the snaps last week.', 'KC Concepcion (FLEX, WR25) and Jerry Jeudy (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C124'],
  ['Darren Waller', 'TE', 'CAR', 'Did not practice Wednesday (knee) after not playing in Week 14.', 'Tommy Tremble (START, TE11). Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C144'],
];

const INJ_LATE = [
  ['Jake Ferguson', 'TE', 'DAL', 'Limited Wednesday (knee) and has not played since Week 9.', 'No other Dallas tight end has a call. Carry a tight end who kicks off Sunday night or Monday.', 'sit', 'C162'],
];

const INJ_NIGHT = [
  ['Jahmyr Gibbs', 'RB', 'DET', 'Limited Wednesday (ankle) after sitting out Week 14; 29.4 a game on 21.7 carries, though Minnesota allows the 2nd-fewest RB points and Detroit is implied for 20.0.', 'Isiah Pacheco (SIT), a flex only if Gibbs sits. Carry a back who kicks off Monday.', 'gtd', 'C41'],
  ['T.J. Hockenson', 'TE', 'MIN', 'Did not practice Wednesday (illness and chest), though his coach hopes he returns Thursday; Detroit allows the most TE points, and he had 8 targets on 81% of the snaps last week.', 'No other Minnesota tight end has a call. Carry a tight end who kicks off Monday.', 'gtd', 'C140'],
  ['Sione Vaki', 'RB', 'DET', 'Did not practice Wednesday (concussion); 7 carries on 42% of the snaps last week.', 'Isiah Pacheco (SIT). Carry a back who kicks off Monday.', 'sit', 'C41'],
];

const INJ_MNF = [
  ['Patrick Mahomes', 'QB', 'KC', 'Questionable in our data after tweaking his left hamstring Sunday, though he said he will play Monday; 7.2, 13.2 and 13.9 the last three, and 20 mph wind is forecast; QB14.', 'No other Kansas City quarterback has a call.', 'sit', 'C14'],
  ['Tommy DeVito', 'QB', 'NE', 'The starter with Drake Maye out; questionable in our data (ribs), though he said he is ready to play, and New England is implied for 13.5, tied for the lowest on the slate.', 'No New England quarterback has a start call.', 'sit', 'C27'],
];

// Matchup map rows are [team, opponent, qb, rb, wr, te]: the opposing defense's FPA rank, Weeks 1 to 14 (1 = most points allowed).
const MATCHUPS = [
  ['SF', 'at LAC', 18, 6, 16, 20],
  ['LAC', 'vs SF', 22, 30, 14, 14],
  ['SEA', 'at PHI', 6, 18, 2, 31],
  ['PHI', 'vs SEA', 31, 28, 31, 23],
  ['CHI', 'at BUF', 23, 13, 18, 16],
  ['BUF', 'vs CHI', 16, 12, 22, 25],
  ['ATL', 'at WAS', 10, 25, 9, 2],
  ['WAS', 'vs ATL', 11, 3, 13, 15],
  ['BAL', 'at PIT', 29, 19, 24, 26],
  ['PIT', 'vs BAL', 8, 22, 8, 8],
  ['CIN', 'at CAR', 13, 1, 5, 18],
  ['CAR', 'vs CIN', 14, 24, 23, 10],
  ['CLE', 'at NYG', 5, 21, 12, 17],
  ['NYG', 'vs CLE', 25, 23, 25, 13],
  ['IND', 'at TEN', 1, 11, 1, 22],
  ['TEN', 'vs IND', 15, 14, 20, 19],
  ['JAX', 'at HOU', 19, 20, 15, 24],
  ['HOU', 'vs JAX', 24, 32, 11, 32],
  ['MIA', 'at GB', 26, 5, 6, 28],
  ['GB', 'vs MIA', 17, 8, 26, 11],
  ['NO', 'at TB', 28, 27, 21, 6],
  ['TB', 'vs NO', 9, 2, 19, 7],
  ['NYJ', 'at ARI', 7, 10, 17, 5],
  ['ARI', 'vs NYJ', 11, 9, 27, 12],
  ['DAL', 'at LAR', 27, 29, 29, 29],
  ['LAR', 'vs DAL', 3, 4, 3, 21],
  ['DEN', 'at LV', 4, 7, 7, 3],
  ['LV', 'vs DEN', 20, 15, 28, 4],
  ['DET', 'at MIN', 32, 31, 30, 27],
  ['MIN', 'vs DET', 2, 16, 10, 1],
  ['NE', 'at KC', 30, 26, 32, 9],
  ['KC', 'vs NE', 21, 17, 4, 30],
];

function PlayoffLineupCard({ rows }) {
  const fmt = (v) => (Number.isInteger(v * 10) ? v.toFixed(1) : v.toFixed(2));
  return (
    <Box
      component="section"
      aria-label="Playoff lineup card"
      sx={{
        border: '1px solid var(--warning)', borderRadius: 'var(--radius-md, 10px)', background: 'var(--surface)',
        overflow: 'hidden', my: 3,
      }}
    >
      <Box
        sx={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 2, rowGap: 0.5,
          p: '10px 14px', background: 'color-mix(in srgb, var(--warning) 14%, transparent)',
          '@media (max-width: 480px)': { flexDirection: 'column' },
        }}
      >
        <Box sx={{ fontWeight: 800, letterSpacing: '0.12em', fontSize: '0.8rem', color: 'var(--warning)' }}>PLAYOFF LINEUP CARD</Box>
        <Box sx={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Week 15 · Playoff Edition</Box>
      </Box>
      <Box component="ol" role="list" sx={{ listStyle: 'none', m: '0 !important', p: '0 !important' }}>
        {rows.map(([slot, name, team, matchup, day, verdict, implied, oppRank]) => {
          const color = verdict === 'START' ? 'var(--success)' : 'var(--warning)';
          const detail = `${team} ${matchup} · ${day} · ${slot === 'D/ST' ? 'opponent implied' : 'implied'} ${fmt(implied)}`;
          return (
            <Box
              component="li"
              key={slot}
              sx={{
                m: '0 !important', borderTop: '1px solid var(--border-subtle)', p: '10px 14px',
                display: 'grid', gridTemplateColumns: '52px minmax(0, 1fr) auto', columnGap: 1.5, alignItems: 'center',
                '@media (max-width: 480px)': { gridTemplateColumns: '52px minmax(0, 1fr)' },
              }}
            >
              <Box sx={{ fontWeight: 800, fontSize: '0.72rem', letterSpacing: '0.06em', color: 'var(--warning)', border: '1px solid var(--warning)', borderRadius: '6px', textAlign: 'center', py: '4px' }}>
                {slot}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ fontWeight: 700, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{name}</Box>
                <Box sx={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {oppRank === null ? detail : `${detail} · opp rank ${oppRank}`}
                </Box>
              </Box>
              <Box
                component="span"
                sx={{
                  fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.06em', px: '8px', py: '3px', borderRadius: '999px',
                  whiteSpace: 'nowrap', color, border: `1px solid ${color}`,
                  '@media (max-width: 480px)': { gridColumn: '2', justifySelf: 'start', mt: 0.5 },
                }}
              >
                {verdict.toUpperCase()}
              </Box>
            </Box>
          );
        })}
      </Box>
      <Box component="p" sx={{ m: '0 !important', p: '10px 14px', borderTop: '1px solid var(--border-subtle)', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        The top-ranked start at each spot, from the Position Tiers below. The flex spot is the third-ranked running back. Opp rank is that defense&apos;s rank in fantasy points allowed to the position: 1 allows the most, 32 the fewest. An &quot;if active&quot; call is void if the player sits.
      </Box>
    </Box>
  );
}

// Lineup card rows are [slot, name, team, matchup, day, verdict, implied, oppRank]. Generated from the Position Tiers and the dump.
const LINEUP = [
  ['QB', 'Josh Allen', 'BUF', 'vs CHI', 'Sat', 'START', 29.75, 16],
  ['RB1', 'Jahmyr Gibbs', 'DET', 'at MIN', 'Sun', 'START if active', 20, 31],
  ['RB2', 'Christian McCaffrey', 'SF', 'at LAC', 'Thu', 'START', 30.5, 6],
  ['WR1', 'Jaxon Smith-Njigba', 'SEA', 'at PHI', 'Sat', 'START', 25, 2],
  ['WR2', 'Ja\'Marr Chase', 'CIN', 'at CAR', 'Sun', 'START', 29.5, 5],
  ['TE', 'Trey McBride', 'ARI', 'vs NYJ', 'Sun', 'START', 19, 12],
  ['FLEX', 'Chuba Hubbard', 'CAR', 'vs CIN', 'Sun', 'START', 26, 24],
  ['D/ST', 'Seattle Seahawks', 'SEA', 'at PHI', 'Sat', 'START', 13.5, null],
];

const SLOT = (slot) => GAMES.filter((g) => g.slot === slot).map((g) => <GameCard key={g.id} g={g} />);

const QB_NEXT = 'Sits and unranked: C.J. Stroud, Kirk Cousins, Justin Herbert, Jared Goff, Matthew Stafford, Geno Smith, Trevor Lawrence, Quinn Ewers, Spencer Rattler, Jacoby Brissett, Shedeur Sanders, Kedon Slovis, Joe Milton III, Tommy DeVito, J.J. McCarthy, Fernando Mendoza, Mason Rudolph, Kyle McCord and Andy Dalton. Out: Deshaun Watson (16.9), Drake Maye (16.2), Tyler Shough (14.7), Jalen Hurts (14.4), Jaxson Dart (13.3), Malik Willis (13.1), Lamar Jackson (13.0) and Michael Penix Jr. (11.9). Sam Darnold (QB13) and Patrick Mahomes (QB14) are ranked with sit rulings.';
const RB_NEXT = 'Sits: Jaylen Warren, Saquon Barkley, Cam Skattebo, Woody Marks, Ollie Gordon II, and the backups Isiah Pacheco, Sione Vaki, Emmett Johnson, Sean Tucker, RJ Harvey, Emanuel Wilson, Bam Knight, Kyle Monangai, J.K. Dobbins, Kyren Williams, Jordan Mason, Justice Hill, Audric Estime, Alvin Kamara, Raheim Sanders, Dylan Sampson, Braelon Allen, Kaytron Allen and Jaylen Wright. Out: De\'Von Achane (15.1), James Conner (11.4), Kenny Gainwell (10.0), David Montgomery (8.2) and Kimani Vidal (6.1). Rhamondre Stevenson (RB25), Quinshon Judkins (RB26) and Breece Hall (RB27) are ranked with sit rulings.';
const WR_NEXT = 'Sits: Devaughn Vele, Jordyn Tyson, Jaylen Waddle, Courtland Sutton, Quentin Johnston, Omar Cooper Jr., Adonai Mitchell, Keenan Allen, Ted Hurst III, Chris Godwin Jr., Tank Dell, Marvin Harrison Jr., Makai Lemon, Josh Cameron, Antonio Williams, Mike Evans, Rashee Rice, Josh Downs, Xavier Worthy, DK Metcalf, Caleb Douglas, Tre Tucker, Harrison Wallace III, Reggie Virgil, Tre\' Harris, Jordan Addison, Mack Hollins, Malachi Fields, Konata Mumpfield, Cooper Kupp, Jerry Jeudy, Denzel Boston and Elic Ayomanor. Out: Puka Nacua (25.8), Davante Adams (16.9), Michael Wilson (12.6), Alec Pierce (10.3), Wan\'Dale Robinson (10.2), Terry McLaurin (10.1), Malik Washington (8.9) and A.J. Brown (8.7). DeVonta Smith (WR31), Parker Washington (WR32) and Stefon Diggs (WR33) are ranked with sit rulings.';
const TE_NEXT = 'Sits: Michael Mayer, Darren Waller, Pat Freiermuth, Gunnar Helm, Hunter Henry, Dalton Schultz, Mason Taylor, Mark Andrews, Chig Okonkwo, Tyler Higbee, Mike Gesicki, Evan Engram, AJ Barner, Greg Dulcich, Brenton Strange, David Njoku, Jake Ferguson, Dallas Goedert and Jonnu Smith. Out: Colston Loveland (9.1) and Tucker Kraft (9.0). Sam LaPorta (TE13) and Juwan Johnson (TE14) are ranked with sit rulings.';
const DST_TIER_NEXT = 'Every D/ST in the top eight has a ruling. Cleveland faces the Giants at 22.25 and has 8.3 a game with 11 or more in each of its last three, the next one up if yours is gone.';

const ALREADY_OUT = ['Gardner Minshew II (ARI QB, IR)', 'Trey Benson (ARI RB, IR)', 'Kendrick Bourne (ARI WR, IR)', 'Tyler Huntley (BAL QB, IR)', 'Joshua Palmer (BUF WR, IR)', 'Xavier Legette (CAR WR, IR)', 'Cole Kmet (CHI TE, IR)', 'Erick All Jr. (CIN TE, IR)', 'Jayden Reed (GB WR, IR)', 'Jaylin Noel (HOU WR, IR)', 'Jayden Higgins (HOU WR, IR)', 'Tyquan Thornton (KC WR, IR)', 'Jalen Royals (KC WR, IR)', 'Trey Lance (LAC QB, IR)', 'Davis Allen (LAR TE, IR)', 'Terrance Ferguson (LAR TE, IR)', 'Gavin Bartholomew (MIN TE, IR)', 'Dontayvion Wicks (PHI WR, IR)', 'Drew Lock (SEA QB, IR)', 'Jadarian Price (SEA RB, IR)', 'Ricky Pearsall (SF WR, IR)', 'Christian Kirk (SF WR, IR)', 'Tyjae Spears (TEN RB, IR)', 'Chimere Dike (TEN WR, IR)', 'Luke McCaffrey (WAS WR, IR)', 'Jeremy McNichols (WAS RB, IR)'];

// Handcuff rows are [team, starter and status, handcuff, verdict].

const HANDCUFFS = [
  ['DET', 'Jahmyr Gibbs: limited Wednesday (ankle) after sitting out Week 14.', 'Isiah Pacheco', 'SIT. 15 carries on 42% of the snaps for 8.7 last week with Gibbs out; a flex only if Gibbs sits.'],
  ['TB', 'Bucky Irving: did not practice Wednesday (ankle and a personal matter).', 'Sean Tucker', 'SIT. 4 carries on 9% of the snaps last week; Kenny Gainwell is on IR, so he is a flex only if Irving sits.'],
  ['CLE', 'Quinshon Judkins: did not practice Wednesday (concussion) after not playing in Week 14.', 'Raheim Sanders', 'SIT. 24 carries on 51% of the snaps for 22.7 last week with Judkins out, but no targets; a flex only if Judkins is ruled out.'],
  ['CHI', 'D\'Andre Swift: full practice on the week\'s first report (knee) after not playing in Week 14.', 'Kyle Monangai', 'SIT. 21 carries on 82% of the snaps for 16.2 last week with Swift out; a flex only if Swift sits.'],
  ['MIA', 'Ollie Gordon II: did not practice Wednesday (ankle).', 'Kaytron Allen', 'SIT. 15 carries on 41% of the snaps for 7.5 last week with Gordon out.'],
  ['JAX', 'Bhayshul Tuten: limited Wednesday (ankle), 58% of the snaps last week.', 'J.K. Dobbins', 'SIT. 9 carries on 20% of the snaps last week.'],
  ['KC', 'Kenneth Walker III: 19 carries on 81% of the snaps last week.', 'Emmett Johnson', 'SIT. 1 carry on 19% of the snaps last week.'],
  ['LAR', 'Blake Corum: 11 carries on 32% of the snaps last week.', 'Kyren Williams', 'SIT. 6 carries on 71% of the snaps for 3.5 last week, 2.5 the game before; limited Wednesday (toe).'],
  ['SEA', 'Zach Charbonnet: 69% of the snaps last week, with Jadarian Price on IR.', 'Emanuel Wilson', 'SIT. 10 carries on 27% of the snaps last week.'],
  ['ARI', 'Tyler Allgeier: 79% of the snaps in Week 13, before the bye.', 'Bam Knight', 'SIT. Limited Wednesday (back); 8 carries on 19% of the snaps in Week 12, his last game.'],
  ['DEN', 'Jonah Coleman: 46% of the snaps last week.', 'RJ Harvey', 'SIT. 2 carries and 7 targets on 37% of the snaps for 15.1 last week.'],
  ['MIN', 'Aaron Jones Sr.: 51% of the snaps last week.', 'Jordan Mason', 'SIT. 12 carries on 38% of the snaps for 11.0 last week, but 1.2 targets a game.'],
  ['NO', 'Travis Etienne Jr.: 59% of the snaps last week.', 'Audric Estime', 'SIT. 4 carries on 38% of the snaps last week.'],
  ['BAL', 'Derrick Henry: 58% of the snaps last week.', 'Justice Hill', 'SIT. 4 carries and 3 targets on 40% of the snaps last week.'],
  ['NYJ', 'Breece Hall: 45% of the snaps last week.', 'Braelon Allen', 'SIT. 16 carries on 55% of the snaps last week, but for 8.3.'],
];

// IDP rows are [player, team, position, opponent, note].

const IDP_TABLE = [
  ['Blake Cashman', 'MIN', 'LB', 'vs DET (Sunday night)', '11.4 a game, 13.0 last week'],
  ['Nakobe Dean', 'LV', 'LB', 'vs DEN', '10.9 a game, 15.0, 9.5 and 9.0 his last three'],
  ['Alex Singleton', 'DEN', 'LB', 'at LV', '10.6 a game, 11.0, 8.5 and 11.5 the last three'],
  ['Arvell Reese', 'NYG', 'LB', 'vs CLE', '10.2 a game, though 3.5, 9.5 and 9.0 the last three'],
  ['David Bailey', 'NYJ', 'LB', 'at ARI', '10.1 a game, 14.5, 12.5 and 9.5 his last three'],
  ['Josiah Trotter', 'TB', 'LB', 'vs NO', '10.1 a game, 13.0, 9.0 and 10.5 the last three'],
  ['Jacob Rodriguez', 'MIA', 'LB', 'at GB', '9.8 a game, 14.0, 9.0 and 12.0 the last three'],
];

const IDP_AVOID = 'Carson Schwesinger (fibula, tibia), Zack Baun (back) and Tremaine Edmunds (chest) are on IR. Devin Lloyd is listed as out in our data with a groin strain. Greg Rousseau was limited in practice (knee) and is questionable in our data, so check him before you start him.';

const SLEEPERS = [
  ['Anthony Richardson Sr.', 'START, QB9. Tennessee allows the most QB points; 17.4 on 13 carries and 26.5 on 9 carries in the two games he played every snap, and Indianapolis is implied for 25.0.', 'QB'],
  ['Tyler Allgeier', 'FLEX, RB17. 21 and 29 carries his last two games, for 16.6 and 21.8, with James Conner, Jeremiyah Love and Trey Benson on IR; the Jets allow the 9th-most RB points, though Arizona is implied for 19.0.', 'RB'],
  ['Pat Bryant', 'FLEX, WR20. 31.5 and 17.9 the last two, on 78% of the snaps last week; the Raiders allow the 7th-most WR points, and Denver is implied for 26.25.', 'WR'],
  ['Jalen Coker', 'FLEX, WR27. 9 targets on 78% of the snaps for 17.0 last week; Carolina is implied for 26.0 in a 55.5 total, though 2.0 the game before.', 'WR'],
  ['Tommy Tremble', 'START, TE11. 7 targets on 91% of the snaps for 25.7 last week, and Darren Waller did not practice Wednesday (knee); Carolina is implied for 26.0, and Cincinnati allows the 10th-most TE points; TE11.', 'TE'],
];

const FADES = [
  ['Jared Goff', 'SIT. 25.8 last week, but Minnesota allows the fewest QB points and Detroit is implied for 20.0.', 'QB'],
  ['Rhamondre Stevenson', 'SIT, RB25. 13 carries and 5 targets on 77% of the snaps last week, but for 7.5; New England is implied for 13.5, tied for the lowest on the slate, and Kansas City allows the 7th-fewest RB points; RB25.', 'RB'],
  ['DeVonta Smith', 'SIT, WR31. 4 targets for 0.0 last week; Seattle allows the 2nd-fewest WR points, and Philadelphia is implied for 13.5, tied for the lowest on the slate; WR31.', 'WR'],
  ['Stefon Diggs', 'SIT, WR33. 5 targets in each of his last two games, for 6.0 and 8.8; Wednesday was a rest day; WR33.', 'WR'],
  ['Sam LaPorta', 'SIT, TE13. 5.3 and 5.8 the last two; Minnesota allows the 6th-fewest TE points, and Detroit is implied for 20.0; TE13.', 'TE'],
];

const PIVOTS = [
  ['Jahmyr Gibbs out', 'Isiah Pacheco (SIT), a flex only if Gibbs sits. Carry a back who kicks off Monday.'],
  ['Bucky Irving out', 'Sean Tucker (SIT), a flex only if Irving sits. Carry a back who kicks off at 4:05p or later.'],
  ['Tony Pollard out', 'No other Tennessee back has a call. Carry a back who kicks off at 4:05p or later.'],
  ['Deebo Samuel Sr. out', 'Keenan Allen (SIT), a flex only if Samuel sits. Carry a receiver who kicks off Saturday or later.'],
  ['T.J. Hockenson out', 'No other Minnesota tight end has a call. Carry a tight end who kicks off Monday.'],
  ['Deshaun Watson out (already)', 'Shedeur Sanders (SIT) is the starter.'],
  ['Drake Maye out (already)', 'Tommy DeVito (SIT) is the starter.'],
  ['Tyler Shough out (already)', 'Spencer Rattler (SIT) is next on the depth chart.'],
  ['Jalen Hurts out (already)', 'Joe Milton III (SIT) is first on the depth chart.'],
  ['Jaxson Dart out (already)', 'J.J. McCarthy (SIT).'],
  ['Malik Willis out (already)', 'Kyle McCord (SIT).'],
  ['Lamar Jackson out (already)', 'Jacoby Brissett (SIT) is the starter.'],
  ['Michael Penix Jr. out (already)', 'Andy Dalton (SIT) is first on the depth chart.'],
  ['De\'Von Achane out (already)', 'Ollie Gordon II (SIT), who did not practice Wednesday, Kaytron Allen (SIT) and Jaylen Wright (SIT).'],
  ['James Conner out (already)', 'Tyler Allgeier (FLEX, RB17).'],
  ['Kenny Gainwell out (already)', 'Bucky Irving (START if active, RB8), who did not practice Wednesday.'],
  ['David Montgomery out (already)', 'Woody Marks (SIT).'],
  ['Kimani Vidal out (already)', 'Omarion Hampton (FLEX, RB23).'],
  ['Puka Nacua out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Davante Adams out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Michael Wilson out (already)', 'Harrison Wallace III (SIT). No Arizona receiver has a start or flex call.'],
  ['Alec Pierce out (already)', 'No other Indianapolis receiver has a call.'],
  ['Wan\'Dale Robinson out (already)', 'Carnell Tate (START, WR7) and Elic Ayomanor (SIT).'],
  ['Terry McLaurin out (already)', 'Stefon Diggs (SIT, WR33) and Antonio Williams (SIT).'],
  ['Malik Washington out (already)', 'Caleb Douglas (SIT).'],
  ['A.J. Brown out (already)', 'Mack Hollins (SIT).'],
  ['Colston Loveland out (already)', 'No other Chicago tight end has a call.'],
  ['Tucker Kraft out (already)', 'Jonnu Smith (SIT).'],
];

const CHECK_THU = [
  ['Deebo Samuel Sr. (SF WR).', 'Active: FLEX. Out: Keenan Allen (SIT), a flex only if Samuel sits. Carry a receiver who kicks off Saturday or later.'],
  ['Sits either way.', 'Mike Evans and Tre\' Harris.'],
  ['Everyone else on the card.', 'Thursday locks first: make any swap between the 6:45p ET inactives and the 8:15p ET kickoff.'],
];

const CHECK_SAT = [
  ['Nobody on this card has an if-active call.', 'The Saturday starts are Josh Allen, Caleb Williams, James Cook III, Jaxon Smith-Njigba, Dalton Kincaid and the Seattle Seahawks D/ST.'],
  ['Sits either way.', 'Dallas Goedert.'],
];

const CHECK_ONE = [
  ['Bucky Irving (TB RB).', 'Active: START. Out: Sean Tucker (SIT), a flex only if Irving sits. Carry a back who kicks off at 4:05p or later.'],
  ['Tony Pollard (TEN RB).', 'Active: START. Out: no other Tennessee back has a call. Carry a back who kicks off at 4:05p or later.'],
  ['Sits either way.', 'Trevor Lawrence, Quinshon Judkins, Ollie Gordon II, Parker Washington, Antonio Williams, Darren Waller and Denzel Boston.'],
];

const CHECK_LATE = [
  ['Nobody on this card has an if-active call.', 'The late-window starts are Dak Prescott, Bo Nix, Ashton Jeanty, CeeDee Lamb, Trey McBride, Brock Bowers and the Denver Broncos D/ST.'],
  ['Sits either way.', 'Jake Ferguson.'],
];

const CHECK_SNF = [
  ['Jahmyr Gibbs (DET RB).', 'Active: START. Out: Isiah Pacheco (SIT), a flex only if Gibbs sits. Carry a back who kicks off Monday.'],
  ['T.J. Hockenson (MIN TE).', 'Active: START. Out: no other Minnesota tight end has a call. Carry a tight end who kicks off Monday.'],
  ['Sits either way.', 'Sione Vaki.'],
];

const CHECK_MNF = [
  ['Nobody on this card has an if-active call.', 'The New England at Kansas City starts are Kenneth Walker III, Travis Kelce and the Kansas City Chiefs D/ST.'],
  ['Sits either way.', 'Patrick Mahomes and Tommy DeVito.'],
  ['Everyone else on the card.', 'Monday is the last window, so a scratch here has no later game to pivot to.'],
];

const Body = () => (
  <>
    <HeroBanner />

    <Lead>
      Sixteen games, Thursday through Monday, with no byes, so all 32 teams play. The Thursday opener is San Francisco at the Chargers at 8:15p ET, and New England at Kansas City closes the week Monday at 8:15p ET.
      This is the Playoff Edition for the first round of the fantasy playoffs in most leagues. Mike Evans (Achilles) and Deebo Samuel Sr. (shoulder) are questionable for San Francisco, and Kimani Vidal (knee) is ruled out for the Chargers.
      Drake Maye is out in our data (fibula), and Tommy DeVito is questionable in our data (ribs). Every call is here.
    </Lead>

    <Note title="Read this first">
      <strong>Lines are from our database as of Dec 17, 7:54am ET. Weather as of 6:42am ET. Practice notes are the Wednesday reports. San Francisco and the Chargers have their final Thursday-game report. The Saturday, Sunday and Monday teams had posted no game statuses at writing, so a status for one of their players is from the data feed and reads &quot;in our data&quot;.</strong>{' '}
      Arizona and Dallas were off in Week 14, so their last game is Week 13.
      News since last week&apos;s report:
      <Box component="ul" sx={{ pl: 2.5, m: '8px 0 0 !important' }}>
        <li>San Francisco at the Chargers (Thursday): Deebo Samuel Sr. (shoulder) and Mike Evans (Achilles) are questionable, and so is Chargers receiver Tre&apos; Harris (back). Kimani Vidal (knee) is ruled out.</li>
        <li>Chicago (Saturday): Colston Loveland will not practice this week, his coach said (knee). D&apos;Andre Swift did not play in Week 14 and practiced in full on the week&apos;s first report (knee).</li>
        <li>Philadelphia (Saturday): Joe Milton III is first on the depth chart, and Tanner McKee played 24% of the snaps last week. Dallas Goedert has not played since Week 12.</li>
        <li>Detroit: Jahmyr Gibbs sat out Week 14 and was limited Wednesday (ankle). Isiah Pacheco had 15 carries in his place, and Sione Vaki did not practice (concussion).</li>
        <li>Tampa Bay: Bucky Irving did not practice Wednesday (ankle and a personal matter).</li>
        <li>Tennessee: Tony Pollard did not practice Wednesday (ankle).</li>
        <li>Jacksonville: Trevor Lawrence did not practice Wednesday (concussion), and Quinn Ewers is second on the depth chart. Parker Washington was limited (shoulder) and has not played since Week 11.</li>
        <li>Cleveland: Quinshon Judkins did not practice Wednesday (concussion) after not playing in Week 14, when Raheim Sanders had 24 carries.</li>
        <li>Minnesota: T.J. Hockenson did not practice Wednesday (illness and chest), and his coach hopes he returns Thursday.</li>
        <li>Arizona: Kedon Slovis is first on the depth chart at quarterback with Gardner Minshew II on IR, and Michael Wilson went on IR Tuesday (neck).</li>
        <li>Green Bay: Tucker Kraft went on IR Wednesday (knee).</li>
        <li>Kansas City and New England (Monday night): Patrick Mahomes is questionable in our data (hamstring) and said he will play. Drake Maye is out in our data (fibula), and Tommy DeVito is questionable in our data (ribs) and said he is ready to play.</li>
        <li>Miami: Ollie Gordon II did not practice Wednesday (ankle) and did not play in Week 14.</li>
        <li>Carolina: Darren Waller did not practice Wednesday (knee) and did not play in Week 14.</li>
        <li>The Rams: Blake Corum played 32% of the snaps last week and Kyren Williams 71%. Puka Nacua and Davante Adams are on IR, and Adams will not practice this week.</li>
        <li>Las Vegas: Brock Bowers returned last week on 52% of the snaps and was limited Wednesday (ankle).</li>
        <li>Cincinnati: Tee Higgins returned last week on 71% of the snaps.</li>
      </Box>
      Re-check the Thursday through Monday reports and the inactives before you lock anything. Every window below says
      when the inactives drop. Every time on this page is Eastern.
    </Note>

    <P>
      Scoring is PPR. No team has a bye, so all 32 teams play.
      Where an engine projection is a placeholder (an injured or inactive player the model still scores),
      I say so and lean on usage.
    </P>
    <RailList
      items={[
        ['FPA rank', '1 means the defense allows the most points to that position (a good matchup), 32 the fewest (tough). Weeks 1 to 14.'],
        ['Verdicts', 'START, FLEX, SIT and OUT are the rulings. "If active" calls are void if the player does not appear, and they sit in the game-time group of each card.'],
        ['Tiers', 'QB 14, RB 27, WR 33, TE 14 and D/ST 8, in the order I rank them. A player ranked without a ruling says so.'],
        ['Ruling links', 'Every call on a card links to its Darkness Ruling (C1 to C174) with the reason.'],
      ]}
    />

    <JumpGrid games={GAMES} />

    <H2>The Playoff Lineup Card</H2>
    <P>
      It is the first round of the fantasy playoffs in most leagues, so here is the lineup the tiers would set: the top-ranked start at each spot, with the matchup beside it. Every name is ruled further down, and the full order is in the Position Tiers.
    </P>
    <PlayoffLineupCard rows={LINEUP} />

    <H2>The Slate Board</H2>
    <P>
      Every game, in kickoff order with Thursday first: line, total, weather and both implied totals on
      one scale. Filled bars are the favorites. Chicago at Buffalo has the highest total, 56.5, then
      Cincinnati at Carolina at 55.5 and Dallas at the Rams at 51.5. New England at Kansas City has the lowest, 37.5,
      then Seattle at Philadelphia at 38.5 and Baltimore at Pittsburgh at 39.5.
      San Francisco (30.5) and Buffalo (29.75) have the highest implied totals, then Cincinnati (29.5), Green Bay (28.0),
      the Rams (27.5), Chicago (26.75), Denver (26.25) and Carolina (26.0). Philadelphia and New England are lowest at 13.5,
      then Miami (14.5), Atlanta and New Orleans (18.0) and Baltimore (18.5). Green Bay (-13.5), Seattle (-11.5),
      San Francisco and Kansas City (-10.5), Denver (-7) and Tampa Bay (-6.5) are the biggest favorites.
      Six of the 16 favorites are on the road: Seattle at Philadelphia (-11.5), San Francisco at the Chargers (-10.5),
      Denver at Las Vegas (-7), the Jets at Arizona (-5.5), Cincinnati at Carolina (-3.5) and Indianapolis at Tennessee (-1.5).
    </P>
    <SlateBoard games={GAMES} />
    <P>
      The Chargers, the Rams, Las Vegas and Minnesota play indoors. Houston and Arizona have retractable roofs
      (60F with a 34% chance of rain showers outside in Houston, 73F and sunny outside in Arizona). No outdoor game has
      rain likely. Kansas City has 20 mph wind at 58F Monday night, and Pittsburgh has 17 mph wind at 40F with a
      23% chance of light rain. Buffalo is 30F Saturday night with a 21% chance of snow showers, and Green Bay is 37F
      with 12 mph wind. Philadelphia is 39F and sunny Saturday, the Giants 41F, Washington 47F, Carolina 52F,
      Tennessee 55F and Tampa Bay 61F, all dry. The wind in Kansas City is already counted in the rulings for that game.
    </P>

    <H2>The Matchup Map</H2>
    <P>
      Every offense playing this week, by the defense it faces. Each number is that defense&apos;s rank in fantasy points allowed to the position over Weeks 1 to 14: 1 allows the most, 32 the fewest. Green cells are top-eight matchups, red cells bottom-eight. The softest draws: Indianapolis&apos;s passing game against Tennessee (1st to quarterbacks and to receivers), the Cincinnati backs against Carolina (1st), Minnesota&apos;s tight ends against Detroit (1st) and Seattle&apos;s receivers against Philadelphia (2nd).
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
        ['Engine placeholders', 'Watson, Maye, Shough, Hurts, Dart, Willis, Lamar Jackson, Penix, Achane, Conner, Gainwell, Montgomery, Vidal, Nacua, Adams, Michael Wilson, Pierce, Wan\'Dale Robinson, McLaurin, Malik Washington, A.J. Brown, Loveland and Kraft carry a projection. Each is ruled out, so the projection is a placeholder.'],
        ['Byes', 'No team has a bye, so all 32 teams play.'],
      ]}
    />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 2 }}>
      <Chip tone="var(--accent)">Thursday: about 6:45p ET</Chip>
      <Chip tone="var(--accent)">Saturday: about 3:30p and 6:50p ET</Chip>
      <Chip tone="var(--accent)">Sunday 1:00p games: about 11:30a ET</Chip>
      <Chip tone="var(--accent)">4:05p / 4:25p: about 2:35p / 2:55p ET</Chip>
      <Chip tone="var(--accent)">SNF: about 6:50p ET</Chip>
      <Chip tone="var(--accent)">MNF: about 6:45p ET Monday</Chip>
    </Box>

    <InjuryGroup title="Out, or treat as out" when="Engine projections for these players are placeholders." rows={INJ_OUT} />
    {INJ_THU.length ? <InjuryGroup title="Thursday" when="Inactives about 6:45p ET Thursday" rows={INJ_THU} /> : null}
    {INJ_INTL.length ? <InjuryGroup title="Saturday" when="Inactives about 3:30p and 6:50p ET Saturday" rows={INJ_INTL} /> : null}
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
      San Francisco at the Chargers kicks off at 8:15p ET, indoors at SoFi Stadium. Inactives drop about 6:45p ET Thursday.
    </P>
    {SLOT('thu')}

    <H2>Saturday</H2>
    <P>
      Two games. Seattle at Philadelphia kicks off at 5:00p ET, outdoors at Lincoln Financial Field, and Chicago at Buffalo
      kicks off at 8:20p ET, outdoors at Highmark Stadium. Inactives drop about 3:30p and 6:50p ET Saturday.
      Philadelphia is 39F and sunny, and Buffalo is 30F with a 21% chance of snow showers Saturday night.
    </P>
    {SLOT('intl')}

    <H2>The 1:00p Window</H2>
    <P>
      Eight games at 1:00p ET: Atlanta at Washington, Baltimore at Pittsburgh, Cincinnati at Carolina, Cleveland at the Giants,
      Indianapolis at Tennessee, Jacksonville at Houston, Miami at Green Bay and New Orleans at Tampa Bay. Nothing kicks between
      1:00p and 4:05p, so a 1:00p decision needs a 4:05p-or-later swap on your bench. Inactives drop about 11:30a ET.
      Pittsburgh is 40F with 17 mph wind and a 23% chance of light rain, and Green Bay is 37F with 12 mph wind.
      The Giants are 41F, Washington 47F, Carolina 52F, Tennessee 55F and Tampa Bay 61F, all dry.
      Houston has a retractable roof, and outside it is 60F with a 34% chance of rain showers.
    </P>
    {SLOT('one')}

    <H2>Late Window</H2>
    <P>
      Three games. The Jets at Arizona kick off at 4:05p ET, and Dallas at the Rams and Denver at Las Vegas kick off at 4:25p ET.
      Inactives drop about 2:35p and 2:55p ET. The Rams and Las Vegas play indoors, and Arizona has a retractable roof,
      with 73F and sunny outside.
    </P>
    {SLOT('late')}

    <H2>Prime Time</H2>
    <P>
      Sunday night is Detroit at Minnesota at 8:20p ET, and Minnesota plays indoors. Inactives drop about 6:50p ET Sunday.
      Monday night is New England at Kansas City at 8:15p ET, the last window. Inactives drop about 6:45p ET Monday.
      Kansas City has 20 mph wind at 58F, and the rulings for that game already count it.
      The Sunday and Monday teams had posted no game statuses at writing, so hold both reads loosely.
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
      for Week 15 and nothing else. A handcuff with no ruling gets no call.
    </P>
    <Table aria-label="Week 15 handcuff board">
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
      is expected to score. The two lowest opposing implied totals on the slate are Philadelphia (13.5) and New England (13.5), faced by the Seattle and Kansas City defenses.
    </P>
    <Table aria-label="Week 15 D/ST streaming board">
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
    <Table aria-label="Week 15 IDP streamers">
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
      One hundred and seventy-four rulings, C1 to C174, and 214 calls inside them. Each one is here with
      its reason.
    </P>
    {RULINGS.map((r) => <RulingCard key={r[0]} r={r} />)}

    <H2>Inactives Checklist</H2>
    <P>
      Windows are Eastern time. Thursday is the first window, so start there.
    </P>
    <WindowChecklist title="Thursday inactives" time="about 6:45p ET Thursday" rows={CHECK_THU} />
    <WindowChecklist title="Saturday inactives" time="about 3:30p and 6:50p ET Saturday" rows={CHECK_SAT} />
    <WindowChecklist title="Sunday 1:00p inactives" time="about 11:30a ET" rows={CHECK_ONE} />
    <WindowChecklist title="4:05p and 4:25p inactives" time="about 2:35p and 2:55p ET" rows={CHECK_LATE} />
    <WindowChecklist title="Sunday night inactives" time="about 6:50p ET" rows={CHECK_SNF} />
    <WindowChecklist title="Monday night inactives" time="about 6:45p ET Monday" rows={CHECK_MNF} />

    <Quote>
      This is the Playoff Edition, the first round of the fantasy playoffs in most leagues, so have your pivots set before Thursday&apos;s 8:15p kickoff. The reports still to come may change any of it.
    </Quote>
  </>
);

export default Body;
