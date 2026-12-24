import React from 'react';
import { Box } from '@mui/material';
import {
  Lead, P, H2, H3, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Note, Chip } from '../../components/public/kit/ArticleBits';
import {
  GameCard, InjuryGroup, JumpGrid, LockBoard, MatchupGrid, RailList, RulingCard, ScoreSpread, SlateBoard, TierBoard, WindowChecklist,
} from './darkness-report-parts';

// Body only: the frontmatter lives in week16-start-sit-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the board, cards and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.
//
// Reading key (also printed in the article): FPA rank: 1 = most points allowed (good matchup for the
// opposing position), 32 = fewest (tough). Weeks 1 to 15. Times are Eastern. Verdicts come from docs/editorial/week16-rulings.md.

function HeroBanner() {
  // Fixed formulas throughout, so the banner draws the same on every render.
  const flakes = Array.from({ length: 40 }, (_, i) => i);
  const bulbs = Array.from({ length: 16 }, (_, i) => i);
  const bulbColors = ['#f5c451', '#3ddc97', '#ff6b6b', '#7eaaff'];
  const days = [
    { day: 'THU', games: 1, early: true },
    { day: 'FRI', games: 3, early: true },
    { day: 'SAT', games: 2, early: true },
    { day: 'SUN', games: 9, early: false },
    { day: 'MON', games: 1, early: false },
  ];
  // Height of the light wire at x, from the same two quadratic curves as the wire path.
  const wireY = (x) => {
    if (x < 400) {
      const t = x / 400;
      return (1 - t) * (1 - t) * 26 + 2 * (1 - t) * t * 62 + t * t * 30;
    }
    const t = (x - 400) / 400;
    return (1 - t) * (1 - t) * 30 + 2 * (1 - t) * t * 62 + t * t * 26;
  };
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk16ss-hero-title wk16ss-hero-desc"
    >
      <title id="wk16ss-hero-title">Week 16 Start/Sit: The Darkness Report, Holiday Playoff Edition</title>
      <desc id="wk16ss-hero-desc">
        A snowy December night over a green turf field. A string of holiday lights hangs across the top, and a
        stadium scoreboard in the middle counts the games on each of five days: Thursday 1, Friday 3, Saturday 2,
        Sunday 9 and Monday 1. The headline Week 16 Start/Sit, Holiday Playoff Edition, sits in a dark panel across
        the bottom.
      </desc>
      <defs>
        <linearGradient id="wk16ss-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05070d" />
          <stop offset="1" stopColor="#101a33" />
        </linearGradient>
        <linearGradient id="wk16ss-turf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f3a2a" />
          <stop offset="1" stopColor="#06150d" />
        </linearGradient>
      </defs>
      <rect width="800" height="300" fill="url(#wk16ss-sky)" />
      {flakes.map((i) => (
        <circle
          key={i}
          cx={(i * 61) % 800}
          cy={60 + ((i * 43) % 150)}
          r={1 + (i % 3) * 0.5}
          fill="#ffffff"
          fillOpacity={((i * 13) % 21 + 15) / 100}
        />
      ))}
      <rect x="0" y="214" width="800" height="86" fill="url(#wk16ss-turf)" />
      <line x1="0" y1="214" x2="800" y2="214" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="1" />
      <path d="M0 26 Q200 62 400 30 Q600 62 800 26" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
      {bulbs.map((i) => {
        const x = 25 + i * 50;
        const y = wireY(x) + 5;
        const color = bulbColors[i % 4];
        return (
          <g key={i}>
            <circle cx={x} cy={y} r="10" fill={color} fillOpacity="0.18" />
            <circle cx={x} cy={y} r="4.5" fill={color} />
          </g>
        );
      })}
      <text
        x="400"
        y="72"
        textAnchor="middle"
        fill="#8badc9"
        fontFamily="system-ui, sans-serif"
        fontWeight="700"
        fontSize="12"
        letterSpacing="4"
      >
        THE DARKNESS REPORT
      </text>
      <line x1="250" y1="184" x2="250" y2="214" stroke="#26334d" strokeWidth="8" />
      <line x1="550" y1="184" x2="550" y2="214" stroke="#26334d" strokeWidth="8" />
      <rect
        x="150"
        y="80"
        width="500"
        height="104"
        rx="12"
        fill="#0b1220"
        stroke="#f5c451"
        strokeOpacity="0.5"
        strokeWidth="1.5"
      />
      <text
        x="400"
        y="101"
        textAnchor="middle"
        fill="#8badc9"
        fontFamily="system-ui, sans-serif"
        fontWeight="700"
        fontSize="12"
        letterSpacing="3"
      >
        FIVE DAYS, 16 GAMES
      </text>
      {days.map((c, i) => {
        const x = 166 + i * 96;
        return (
          <g key={c.day}>
            <rect
              x={x}
              y="110"
              width="84"
              height="58"
              rx="8"
              fill="rgba(255,255,255,0.05)"
              stroke={c.early ? '#f5c451' : 'rgba(255,255,255,0.3)'}
              strokeWidth="1.5"
            />
            <text
              x={x + 42}
              y="132"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="system-ui, sans-serif"
              fontWeight="800"
              fontSize="14"
              letterSpacing="2"
            >
              {c.day}
            </text>
            <text
              x={x + 42}
              y="158"
              textAnchor="middle"
              fill={c.early ? '#f5c451' : '#ffffff'}
              fontFamily="system-ui, sans-serif"
              fontWeight="850"
              fontSize="22"
            >
              {c.games}
            </text>
          </g>
        );
      })}
      <rect
        x="110"
        y="226"
        width="580"
        height="62"
        rx="14"
        fill="#030814"
        fillOpacity="0.84"
        stroke="#f5c451"
        strokeOpacity="0.35"
      />
      <text
        x="400"
        y="254"
        textAnchor="middle"
        fill="#ffffff"
        fontFamily="system-ui, sans-serif"
        fontWeight="850"
        fontSize="24"
        letterSpacing="1"
      >
        WEEK 16 START/SIT
      </text>
      <text
        x="400"
        y="277"
        textAnchor="middle"
        fill="#f5c451"
        fontFamily="system-ui, sans-serif"
        fontWeight="600"
        fontSize="12"
        letterSpacing="2"
      >
        HOLIDAY PLAYOFF EDITION | THURSDAY TO MONDAY | 16 GAMES
      </text>
    </Box>
  );
}

// Generated from docs/editorial/week16-rulings.md and the week's dump. Games are in kickoff order.
// Game call items are [name, position, why, rank, flag]. flag is a Darkness Ruling id (C4).
// Injury board rows are [name, position, team, status, pivot, tone, ruling].
// D/ST rows are [d/st, opponent, opp implied, verdict, why].
const GAMES = [
  {
    id: 'hou-phi',
    slot: 'thu',
    title: 'Texans at Eagles',
    kick: 'Thu 8:15p',
    when: 'Thursday Night · 8:15p ET',
    away: 'HOU',
    home: 'PHI',
    awayPts: 21.25,
    homePts: 14.25,
    line: 'HOU -7',
    total: 35.5,
    weather: '57F, wind 10, 100% light rain',
    rain: true,
    read: 'Houston is a 7-point favorite over Philadelphia on Thursday night in a 35.5 total, implied for 21.25, and Philadelphia for 14.25. Nico Collins (WR12) is a start. Philadelphia allows the 2nd-most WR points, and he has 14.6 a game. Last week he had 7 targets on 82% of the snaps for 8.7, though rain is forecast Thursday. The Houston Texans (DST2) defense is a start, with Tanner McKee starting Thursday and rain forecast, though it averages 7.9 a game. Jalen Hurts is out. He is on IR, and the engine still projects 15.1. Joe Milton III is out. He was placed on IR Wednesday (ankle), and the engine still projects 11.4. Saquon Barkley is out. He was placed on IR Wednesday (neck), and the engine still projects 10.5. David Montgomery is out. He was placed on IR Wednesday (foot), and the engine still projects 9.6. C.J. Stroud is a sit. Philadelphia allows the 5th-most QB points, but his last three games were 11.8, 13.3 and 8.9.',
    fpa: 'HOU offense vs PHI D: QB 5, RB 18, WR 2, TE 29 · PHI offense vs HOU D: QB 23, RB 19, WR 21, TE 24',
    start: [
      ['Nico Collins', 'WR', 'Philadelphia allows the 2nd-most WR points; 14.6 a game, with 7 targets on 82% of the snaps for 8.7 last week, though rain is forecast Thursday in a 35.5 total, the lowest on the slate.', 'WR12', 'C90'],
      ['Houston Texans', 'DEF', 'Philadelphia is implied for 14.25, the lowest on the slate, with Tanner McKee starting Thursday and rain forecast, though 7.9 a game.', 'DST2', 'C167'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['C.J. Stroud', 'QB', 'Philadelphia allows the 5th-most QB points, but 11.8, 13.3 and 8.9 his last three games, and Thursday\'s 35.5 total is the lowest on the slate with rain forecast.', null, 'C17'],
      ['Tanner McKee', 'QB', 'Named the starter for Thursday with Joe Milton III and Jalen Hurts on IR; 1.9 and 0.8 in relief his last two games, and Philadelphia is implied for 14.25, the lowest on the slate.', null, 'C29'],
      ['Jalen Hurts', 'QB', 'OUT. On IR; the engine still projects 15.1.', null, 'C37'],
      ['Joe Milton III', 'QB', 'OUT. Placed on IR Wednesday (ankle); the engine still projects 11.4.', null, 'C39'],
      ['Woody Marks', 'RB', '4 carries and 5 targets on 57% of the snaps for 4.6 last week, with David Montgomery on IR; Philadelphia allows the 15th-fewest RB points.', null, 'C71'],
      ['Tank Bigsby', 'RB', 'Saquon Barkley is on IR and Will Shipley is ruled out for Thursday, but he had 4 carries on 24% of the snaps last week, and Philadelphia is implied for 14.25, the lowest on the slate.', null, 'C72'],
      ['AJ Dillon', 'RB', 'Signed from the practice squad Wednesday; he has not played since Week 13.', null, 'C72'],
      ['Saquon Barkley', 'RB', 'OUT. Placed on IR Wednesday (neck); the engine still projects 10.5.', null, 'C76'],
      ['David Montgomery', 'RB', 'OUT. Placed on IR Wednesday (foot); the engine still projects 9.6.', null, 'C78'],
      ['DeVonta Smith', 'WR', '7 targets on 95% of the snaps for 19.9 last week, 34% target share, but Tanner McKee starts Thursday with Joe Milton III on IR, and Philadelphia is implied for 14.25, the lowest on the slate; WR31.', 'WR31', 'C109'],
      ['Makai Lemon', 'WR', '5 targets on 89% of the snaps for 10.4 last week.', null, 'C109'],
      ['Marvin Harrison Jr.', 'WR', '5 targets on 52% of the snaps for 15.8 last week, but 8.0 a game.', null, 'C115'],
      ['Xavier Hutchinson', 'WR', '6 targets on 87% of the snaps for 6.4 last week.', null, 'C115'],
      ['Tank Dell', 'WR', 'Questionable for Thursday (abdomen); 7 targets on 57% of the snaps for 11.8 last week.', null, 'C115'],
      ['Dalton Schultz', 'TE', '8 targets on 67% of the snaps for 8.6 last week, but Philadelphia allows the 4th-fewest TE points.', null, 'C151'],
      ['Dallas Goedert', 'TE', 'Cleared to play Thursday (shoulder), per ESPN, but he has not played since Week 12, and Philadelphia is implied for 14.25, the lowest on the slate.', null, 'C161'],
    ],
    also: null,
  },
  {
    id: 'gb-chi',
    slot: 'thu',
    title: 'Packers at Bears',
    kick: 'Fri 1:00p',
    when: 'Friday · 1:00p ET',
    away: 'GB',
    home: 'CHI',
    awayPts: 22.5,
    homePts: 26,
    line: 'CHI -3.5',
    total: 48.5,
    weather: '30F, wind 20, sunny',
    rain: false,
    read: 'Chicago is a 3.5-point favorite over Green Bay on Friday in a 48.5 total, implied for 26.0, and Green Bay for 22.5. Jordan Love (QB3) is a start with 23.8, 29.3 and 27.3 his last three games. Chicago allows the 11th-most QB points. Josh Jacobs (RB11) is a start, limited Wednesday (finger and illness). Christian Watson (WR9) is a start, limited Wednesday (quadriceps). Matthew Golden (WR17) is a flex with 5 targets for 8.4 last week. Chicago allows the 13th-most WR points, though 20 mph wind is forecast on Friday. Caleb Williams (QB4) is a start with 32.5 last week and 20.1 a game, though Green Bay allows the 7th-fewest QB points. D\'Andre Swift (RB12) is a start, and Green Bay allows the 6th-most RB points. Rome Odunze (WR18) is a flex. Luther Burden III (WR21) is a flex. Tucker Kraft is out. He is on IR (knee), and the engine still projects 7.7.',
    fpa: 'GB offense vs CHI D: QB 11, RB 15, WR 13, TE 28 · CHI offense vs GB D: QB 26, RB 6, WR 12, TE 30',
    start: [
      ['Jordan Love', 'QB', '23.8, 29.3 and 27.3 his last three games; Chicago allows the 11th-most QB points, though Green Bay is implied for 22.5 and 20 mph wind is forecast on Friday.', 'QB3', 'C3'],
      ['Caleb Williams', 'QB', '32.5 last week, 20.1 a game; Chicago is implied for 26.0 on Friday, though Green Bay allows the 7th-fewest QB points and 20 mph wind is forecast.', 'QB4', 'C4'],
      ['Josh Jacobs', 'RB', '22 carries on 60% of the snaps for 17.5 last week and 19 carries for 18.1 the game before; limited Wednesday (finger and illness), and Chicago allows the 15th-most RB points.', 'RB11', 'C52'],
      ['D\'Andre Swift', 'RB', 'Green Bay allows the 6th-most RB points and Chicago is implied for 26.0 on Friday; 9 carries and 4 targets on 62% of the snaps for 16.5 last week, 16.5 a game.', 'RB12', 'C53'],
      ['Christian Watson', 'WR', '11 targets in each of his last two games, for 16.8 and 17.6; Chicago allows the 13th-most WR points, though he was limited Wednesday (quadriceps) and 20 mph wind is forecast on Friday.', 'WR9', 'C87'],
    ],
    flex: [
      ['Matthew Golden', 'WR', '25.6 and 25.4 before 5 targets for 8.4 last week, 26% target share; Chicago allows the 13th-most WR points, though 20 mph wind is forecast on Friday.', 'WR17', 'C95'],
      ['Rome Odunze', 'WR', '6 targets on 96% of the snaps for 15.2 last week; Green Bay allows the 12th-most WR points and Chicago is implied for 26.0, though 20 mph wind is forecast on Friday.', 'WR18', 'C96'],
      ['Luther Burden III', 'WR', '8 targets for 21.2 last week, 13.7 a game; Green Bay allows the 12th-most WR points, though he played 63% of the snaps.', 'WR21', 'C99'],
    ],
    watch: [],
    sit: [
      ['Chris Brooks', 'RB', '5 carries on 33% of the snaps for 14.4 last week, but 4.6 and 4.8 his two games before.', null, 'C52'],
      ['Kyle Monangai', 'RB', '9 carries on 38% of the snaps for 12.9 last week with Swift back.', null, 'C53'],
      ['Colston Loveland', 'TE', 'Full practice Wednesday (knee) and in line to return Friday, though he has not played since Week 12 and his coach raised a pitch count.', null, 'C162'],
      ['Jonnu Smith', 'TE', 'First on Green Bay\'s depth chart with Tucker Kraft on IR, but 2 targets on 59% of the snaps last week.', null, 'C163'],
      ['Tucker Kraft', 'TE', 'OUT. On IR (knee); the engine still projects 7.7.', null, 'C164'],
    ],
    also: null,
  },
  {
    id: 'buf-den',
    slot: 'thu',
    title: 'Bills at Broncos',
    kick: 'Fri 4:30p',
    when: 'Friday · 4:30p ET',
    away: 'BUF',
    home: 'DEN',
    awayPts: 27.75,
    homePts: 24.75,
    line: 'BUF -3',
    total: 52.5,
    weather: '54F, wind 2, partly sunny',
    rain: false,
    read: 'Buffalo is a 3-point favorite over Denver on Friday in a 52.5 total, implied for 27.75, and Denver for 24.75. Josh Allen (QB1) is a start with 35.1 and 32.5 his last two games, though Denver allows the 15th-fewest QB points. James Cook III (RB4) is a start with 20 carries on 64% of the snaps last week, and Denver allows the 12th-most RB points. Khalil Shakir (WR15) is a start with 20.0, 21.3 and 25.0 his last three games, though he played 57% of the snaps last week and Denver allows the 4th-fewest WR points. DJ Moore (WR22) is a flex with 20.0 and 29.3 his last two games, though he played 56% of the snaps last week and Denver allows the 4th-fewest WR points. Pat Bryant (WR14) is a start with 31.5, 17.9 and 21.4 his last three games, and Buffalo allows the 14th-most WR points. Jonah Coleman (RB13) is a flex with 18.2 last week, and Buffalo allows the 11th-most RB points, though he played 46% of the snaps in each of his last two games.',
    fpa: 'BUF offense vs DEN D: QB 18, RB 12, WR 29, TE 4 · DEN offense vs BUF D: QB 20, RB 11, WR 14, TE 18',
    start: [
      ['Josh Allen', 'QB', '35.1 and 32.5 his last two games, 23.4 a game on 7.0 carries; Buffalo is implied for 27.75 on Friday in a 52.5 total, though Denver allows the 15th-fewest QB points.', 'QB1', 'C1'],
      ['James Cook III', 'RB', '20 carries on 64% of the snaps last week, 18.5 a game on 20.7 carries; Buffalo is implied for 27.75 on Friday, and Denver allows the 12th-most RB points.', 'RB4', 'C45'],
      ['Pat Bryant', 'WR', '31.5, 17.9 and 21.4 his last three games, with 9 targets on 70% of the snaps last week; Buffalo allows the 14th-most WR points, and Denver is implied for 24.75 on Friday.', 'WR14', 'C92'],
      ['Khalil Shakir', 'WR', '20.0, 21.3 and 25.0 his last three games; Buffalo is implied for 27.75 on Friday, though he played 57% of the snaps last week and Denver allows the 4th-fewest WR points.', 'WR15', 'C93'],
    ],
    flex: [
      ['Jonah Coleman', 'RB', '10 carries and 4 targets for 18.2 last week and Buffalo allows the 11th-most RB points, though he played 46% of the snaps in each of his last two games.', 'RB13', 'C54'],
      ['DJ Moore', 'WR', '20.0 and 29.3 his last two games on 8 targets each, though he played 56% of the snaps last week and Denver allows the 4th-fewest WR points.', 'WR22', 'C100'],
    ],
    watch: [],
    sit: [
      ['Bo Nix', 'QB', '22.4, 17.2 and 21.0 his last three games and Denver is implied for 24.75 on Friday, but Buffalo allows the 13th-fewest QB points and he averages 14.6 a game; QB13.', 'QB13', 'C13'],
      ['RJ Harvey', 'RB', '6 carries and 6 targets on 48% of the snaps for 11.7 last week.', null, 'C54'],
      ['Jaylen Waddle', 'WR', '8 targets on 59% of the snaps for 10.4 last week, 9.4 a game.', null, 'C92'],
      ['Courtland Sutton', 'WR', '1 target on 57% of the snaps last week.', null, 'C92'],
      ['Troy Franklin', 'WR', '5 targets on 44% of the snaps for 14.6 last week, but 2.4 and 4.7 his two games before.', null, 'C92'],
      ['Dalton Kincaid', 'TE', 'Denver allows the 4th-most TE points and Buffalo is implied for 27.75, but 4 targets for 1.6 last week on 57% of the snaps; TE14.', 'TE14', 'C146'],
      ['Evan Engram', 'TE', '3 targets on 59% of the snaps last week, 4.9 a game.', null, 'C156'],
    ],
    also: null,
  },
  {
    id: 'lar-sea',
    slot: 'thu',
    title: 'Rams at Seahawks',
    kick: 'Fri 8:15p',
    when: 'Friday Night · 8:15p ET',
    away: 'LAR',
    home: 'SEA',
    awayPts: 18.5,
    homePts: 22,
    line: 'SEA -3.5',
    total: 40.5,
    weather: '45F, wind 7, partly sunny',
    rain: false,
    read: 'Seattle is a 3.5-point favorite over the Rams on Friday night in a 40.5 total, implied for 22.0, and the Rams for 18.5. Blake Corum (RB18) is a flex with 27 carries on 81% of the snaps for 23.4 last week, though Seattle allows the 4th-fewest RB points. Puka Nacua is out. He is on IR (knee and toe), and the engine still projects 20.4. Davante Adams is out. He is on IR and ruled out for Friday (hamstring), and the engine still projects 13.4. Emanuel Wilson (RB23) is a flex. He is in line to lead Seattle\'s backfield Friday, with Jadarian Price on IR and Zach Charbonnet unlikely to play Friday, per ESPN, though the Rams allow the 2nd-fewest RB points. Jaxon Smith-Njigba (WR1) is a start with 25.4 a game on a 37% target share, and 8 targets for 17.5 last week, though the Rams allow the 5th-fewest WR points. The Seattle Seahawks (DST3) defense is a start with 12.1 a game, though 7 last week.',
    fpa: 'LAR offense vs SEA D: QB 29, RB 29, WR 31, TE 22 · SEA offense vs LAR D: QB 24, RB 31, WR 28, TE 31',
    start: [
      ['Jaxon Smith-Njigba', 'WR', '25.4 a game on a 37% target share, with 8 targets for 17.5 last week; Seattle is implied for 22.0 on Friday, though the Rams allow the 5th-fewest WR points.', 'WR1', 'C79'],
      ['Seattle Seahawks', 'DEF', 'The Rams are implied for 18.5 on Friday with Puka Nacua on IR and Davante Adams ruled out; 12.1 a game, though 7 last week.', 'DST3', 'C168'],
    ],
    flex: [
      ['Blake Corum', 'RB', '27 carries on 81% of the snaps for 23.4 last week, though Seattle allows the 4th-fewest RB points and the Rams are implied for 18.5 on Friday.', 'RB18', 'C59'],
      ['Emanuel Wilson', 'RB', 'In line to lead Seattle\'s backfield Friday with Charbonnet unlikely to play and Jadarian Price on IR; 9 carries and 4 targets on 45% of the snaps for 11.6 last week, though the Rams allow the 2nd-fewest RB points.', 'RB23', 'C68'],
    ],
    watch: [],
    sit: [
      ['Sam Darnold', 'QB', '16.7 last week, 14.5 a game; the Rams allow the 9th-fewest QB points, and Seattle is implied for 22.0 on Friday.', null, 'C20'],
      ['Matthew Stafford', 'QB', '15.0 last week after 3.6, 10.2 and 5.0, with Puka Nacua on IR and Davante Adams ruled out for Friday; Seattle allows the 4th-fewest QB points.', null, 'C22'],
      ['Kyren Williams', 'RB', '6 carries and 4 targets on 42% of the snaps for 13.9 last week, after 2.5 and 3.5.', null, 'C59'],
      ['Zach Charbonnet', 'RB', 'Unlikely to play Friday, per ESPN, after no practice Wednesday in the concussion protocol; 15 carries on 48% of the snaps for 7.7 last week, and the Rams allow the 2nd-fewest RB points.', null, 'C68'],
      ['Konata Mumpfield', 'WR', 'First on the Rams\' depth chart with Puka Nacua on IR and Davante Adams ruled out; 6 targets for 16.9 last week, but Seattle allows the 2nd-fewest WR points.', null, 'C118'],
      ['Cooper Kupp', 'WR', '7 targets on 53% of the snaps for 16.6 last week, but 1 target in each of his two games before.', null, 'C119'],
      ['Puka Nacua', 'WR', 'OUT. On IR (knee and toe); the engine still projects 20.4.', null, 'C125'],
      ['Davante Adams', 'WR', 'OUT. On IR and ruled out for Friday (hamstring); the engine still projects 13.4.', null, 'C126'],
      ['Colby Parkinson', 'TE', '10 targets on 87% of the snaps for 15.1 last week, but 5.9 a game, and the Rams are implied for 18.5.', null, 'C149'],
      ['Tyler Higbee', 'TE', '1 target on 79% of the snaps last week.', null, 'C149'],
      ['AJ Barner', 'TE', '3 targets for 8.0 last week, 7.1 a game.', null, 'C157'],
    ],
    also: null,
  },
  {
    id: 'cin-ind',
    slot: 'intl',
    title: 'Bengals at Colts',
    kick: 'Sat 4:30p',
    when: 'Saturday · 4:30p ET',
    away: 'CIN',
    home: 'IND',
    awayPts: 30.5,
    homePts: 23,
    line: 'CIN -7.5',
    total: 53.5,
    weather: 'Retractable roof; 47F and partly sunny outside',
    rain: false,
    read: 'Cincinnati is a 7.5-point favorite over Indianapolis on Saturday in a 53.5 total, implied for 30.5, and Indianapolis for 23.0. Joe Burrow (QB2) is a start with 22.3 a game, though 10.2, 14.7 and 16.2 his last three games. He was limited Wednesday (ribs). Chase Brown (RB17) is a flex if active, questionable in our data. He said he has a good shot at playing Saturday, though NFL Network reported Tuesday that his status is in real doubt. Ja\'Marr Chase (WR2) is a start with 16 targets for 27.1 last week. Tee Higgins (WR6) is a start with 21.6 last week and 17.7 a game. Jonathan Taylor (RB8) is a start with 17.0 a game, though he had 11 carries for 9.6 last week. Tyler Warren (TE8) is a start with 12.5 last week, and Cincinnati allows the 8th-most TE points. Alec Pierce is out. He is on IR (heel) and not ready to practice this week, and the engine still projects 9.2.',
    fpa: 'CIN offense vs IND D: QB 17, RB 16, WR 18, TE 15 · IND offense vs CIN D: QB 10, RB 23, WR 16, TE 8',
    start: [
      ['Joe Burrow', 'QB', 'Cincinnati is implied for 30.5 on Saturday, the highest on the slate; 22.3 a game, though 10.2, 14.7 and 16.2 his last three games, and he was limited Wednesday (ribs).', 'QB2', 'C2'],
      ['Jonathan Taylor', 'RB', '17.0 a game on 17.9 carries, with 31 carries for 23.5 two games ago; Indianapolis is implied for 23.0 on Saturday, though he had 11 carries for 9.6 last week and Cincinnati allows the 10th-fewest RB points.', 'RB8', 'C49'],
      ['Ja\'Marr Chase', 'WR', '16 targets for 27.1 last week, 30% target share; Cincinnati is implied for 30.5 on Saturday, the highest on the slate.', 'WR2', 'C80'],
      ['Tee Higgins', 'WR', '8 targets on 79% of the snaps for 21.6 last week, 17.7 a game; Cincinnati is implied for 30.5, the highest on the slate.', 'WR6', 'C84'],
      ['Tyler Warren', 'TE', '10 targets on 87% of the snaps for 12.5 last week, 24% target share; Cincinnati allows the 8th-most TE points.', 'TE8', 'C140'],
    ],
    flex: [],
    watch: [
      ['Chase Brown', 'RB', 'FLEX if active. Limited on the week\'s first practice report (ankle) and questionable in our data; he said he has a good shot at playing Saturday, though NFL Network reported Tuesday that his status is in real doubt; Cincinnati is implied for 30.5, the highest on the slate, and he had 13 carries on 71% of the snaps for 11.1 last week.', 'RB17', 'C58'],
    ],
    sit: [
      ['Anthony Richardson Sr.', 'QB', '17.4, 26.5 and 16.4 in the three games he played every snap, on 13, 9 and 8 carries, and Cincinnati allows the 10th-most QB points, but Indianapolis is a 7.5-point underdog on Saturday; QB14.', 'QB14', 'C14'],
      ['Samaje Perine', 'RB', '3 carries on 30% of the snaps last week; limited on the week\'s first practice report (hip).', null, 'C58'],
      ['Alec Pierce', 'WR', 'OUT. On IR (heel) and not ready to practice this week, his coach said; the engine still projects 9.2.', null, 'C130'],
      ['Mike Gesicki', 'TE', '2 targets on 43% of the snaps last week, for 0.0.', null, 'C155'],
    ],
    also: null,
  },
  {
    id: 'was-min',
    slot: 'intl',
    title: 'Commanders at Vikings',
    kick: 'Sat 8:00p',
    when: 'Saturday Night · 8:00p ET',
    away: 'WAS',
    home: 'MIN',
    awayPts: 17.75,
    homePts: 24.75,
    line: 'MIN -7',
    total: 42.5,
    weather: 'Dome',
    rain: false,
    read: 'Minnesota is a 7-point favorite over Washington on Saturday night in a 42.5 total, implied for 24.75, and Washington for 17.75. Justin Jefferson (WR3) is a start with 10 targets on 99% of the snaps for 19.4 last week. Jordan Addison (WR28) is a flex with 9 targets on 89% of the snaps for 23.6 last week. Washington allows the 8th-most WR points, though 6.1 and 10.0 his two games before. T.J. Hockenson (TE6) is a start with 8 targets for 15.2 last week. Washington allows the 2nd-most TE points. The Minnesota Vikings (DST1) defense is a start with 12.9 a game, though 5 last week. Terry McLaurin is out. He is on IR after surgery on a torn patellar tendon, and the engine still projects 8.6.',
    fpa: 'WAS offense vs MIN D: QB 32, RB 27, WR 30, TE 27 · MIN offense vs WAS D: QB 9, RB 26, WR 8, TE 2',
    start: [
      ['Justin Jefferson', 'WR', '10 targets on 99% of the snaps for 19.4 last week, 32% target share; Washington allows the 8th-most WR points, and Minnesota is implied for 24.75 on Saturday.', 'WR3', 'C81'],
      ['T.J. Hockenson', 'TE', 'Washington allows the 2nd-most TE points; 8 targets on 80% of the snaps for 15.2 last week, and a full practice Wednesday (chest).', 'TE6', 'C138'],
      ['Minnesota Vikings', 'DEF', 'Washington is implied for 17.75 on Saturday, the second-lowest on the slate; 12.9 a game, though 5 last week.', 'DST1', 'C166'],
    ],
    flex: [
      ['Jordan Addison', 'WR', '9 targets on 89% of the snaps for 23.6 last week; Washington allows the 8th-most WR points, though 6.1 and 10.0 his two games before.', 'WR28', 'C106'],
    ],
    watch: [],
    sit: [
      ['Kirk Cousins', 'QB', 'Washington allows the 9th-most QB points and Minnesota is implied for 24.75, but 9.2, 21.7, 4.5 and 18.8 his last four games.', null, 'C15'],
      ['Jayden Daniels', 'QB', '14.7 and 13.8 his last two games; Minnesota allows the fewest QB points, and Washington is implied for 17.75.', null, 'C21'],
      ['Aaron Jones Sr.', 'RB', '8 carries and 5 targets on 61% of the snaps for 9.3 last week; limited Wednesday (knee), and Washington allows the 7th-fewest RB points; RB26.', 'RB26', 'C66'],
      ['Jordan Mason', 'RB', '8 carries on 25% of the snaps last week.', null, 'C66'],
      ['Jacory Croskey-Merritt', 'RB', '12 carries for 1.4 last week; Minnesota allows the 6th-fewest RB points, and Washington is implied for 17.75.', null, 'C70'],
      ['Stefon Diggs', 'WR', '6 targets on 52% of the snaps for 12.4 last week; limited Wednesday (knee), and Minnesota allows the 3rd-fewest WR points.', null, 'C114'],
      ['Antonio Williams', 'WR', '5 targets on 44% of the snaps for 14.6 last week in his first game since Week 12; limited Wednesday (knee).', null, 'C114'],
      ['Treylon Burks', 'WR', 'Doubtful in our data and not at Wednesday\'s practice (quadriceps).', null, 'C114'],
      ['Terry McLaurin', 'WR', 'OUT. On IR after surgery on a torn patellar tendon; the engine still projects 8.6.', null, 'C131'],
      ['Chig Okonkwo', 'TE', '2 targets for 1.9 last week; Minnesota allows the 6th-fewest TE points.', null, 'C154'],
    ],
    also: 'Blake Cashman and Sonny Styles are on the IDP board.',
  },
  {
    id: 'ari-no',
    slot: 'one',
    title: 'Cardinals at Saints',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'ARI',
    home: 'NO',
    awayPts: 19,
    homePts: 25.5,
    line: 'NO -6.5',
    total: 44.5,
    weather: 'Dome',
    rain: false,
    read: 'New Orleans is a 6.5-point favorite over Arizona on Sunday in a 44.5 total, implied for 25.5, and Arizona for 19.0. Tyler Allgeier (RB24) is a flex with 21, 29 and 14 carries his last three games, though for 6.4 last week. New Orleans allows the most RB points. James Conner is out. He is on IR (foot), and the engine still projects 12.0. Harrison Wallace III (WR26) is a flex with 10 targets in each of his last two games, for 21.4 and 19.4, though New Orleans allows the 9th-fewest WR points and Carson Beck starts at quarterback. Michael Wilson is out. He is on IR (neck), and the engine still projects 13.0. Trey McBride (TE1) is a start with 11 targets on 93% of the snaps last week. New Orleans allows the 10th-most TE points, though Carson Beck starts at quarterback. Tyler Shough is out. His coach said Monday he is ruled out (shoulder), and the engine still projects 17.8. Travis Etienne Jr. (RB20) is a flex with 14.4 last week, though on 43% of the snaps. Chris Olave (WR5) is a start with 1.9, 27.6 and 19.4 in Spencer Rattler\'s three starts. Juwan Johnson (TE10) is a start, and Arizona allows the 3rd-most TE points.',
    fpa: 'ARI offense vs NO D: QB 16, RB 1, WR 24, TE 10 · NO offense vs ARI D: QB 6, RB 9, WR 19, TE 3',
    start: [
      ['Chris Olave', 'WR', '1.9, 27.6 and 19.4 in Spencer Rattler\'s three starts, 28% target share; New Orleans is implied for 25.5, though Arizona allows the 14th-fewest WR points.', 'WR5', 'C83'],
      ['Trey McBride', 'TE', '11 targets on 93% of the snaps last week, 16.5 a game on a 29% target share; New Orleans allows the 10th-most TE points, though Carson Beck starts at quarterback.', 'TE1', 'C133'],
      ['Juwan Johnson', 'TE', 'Arizona allows the 3rd-most TE points and New Orleans is implied for 25.5; 8 and 10 targets his last two games, for 13.0 and 11.5.', 'TE10', 'C142'],
    ],
    flex: [
      ['Travis Etienne Jr.', 'RB', 'Arizona allows the 9th-most RB points and New Orleans is implied for 25.5; 13 carries and 4 targets for 14.4 last week, though on 43% of the snaps.', 'RB20', 'C61'],
      ['Tyler Allgeier', 'RB', 'New Orleans allows the most RB points; 21, 29 and 14 carries his last three games with James Conner on IR, though for 6.4 last week, and Jeremiyah Love is expected back from IR; RB24.', 'RB24', 'C64'],
      ['Harrison Wallace III', 'WR', '10 targets in each of his last two games, for 21.4 and 19.4, with Michael Wilson on IR, though New Orleans allows the 9th-fewest WR points and Carson Beck starts at quarterback.', 'WR26', 'C104'],
    ],
    watch: [],
    sit: [
      ['Spencer Rattler', 'QB', 'The starter with Tyler Shough ruled out; Arizona allows the 6th-most QB points and New Orleans is implied for 25.5, but 13.1 and 13.8 in the games either side of 30.9.', null, 'C16'],
      ['Carson Beck', 'QB', 'Named the starter with Gardner Minshew II on IR and Kedon Slovis day-to-day (abdomen); 12.5 on 46% of the snaps last week, and Arizona is implied for 19.0.', null, 'C30'],
      ['Tyler Shough', 'QB', 'OUT. Ruled out for Week 16, his coach said Monday (shoulder); the engine still projects 17.8.', null, 'C34'],
      ['Audric Estime', 'RB', '5 carries on 35% of the snaps for 21.3 last week, after 0.8 the game before.', null, 'C61'],
      ['Alvin Kamara', 'RB', '4 carries on 22% of the snaps last week.', null, 'C61'],
      ['Jeremiyah Love', 'RB', 'Limited Wednesday (ankle) and still on IR, though his coach expects him to be activated Thursday; he has not played since Week 8.', null, 'C64'],
      ['James Conner', 'RB', 'OUT. On IR (foot); the engine still projects 12.0.', null, 'C75'],
      ['Jordyn Tyson', 'WR', '5 targets on 69% of the snaps for 7.8 last week; limited Wednesday (knee).', null, 'C83'],
      ['Devaughn Vele', 'WR', 'No targets on 91% of the snaps last week.', null, 'C83'],
      ['Reggie Virgil', 'WR', '9 targets on 74% of the snaps for 18.9 last week, after 25.4 in Week 13, but 0.0 and 3.5 his two games before those.', null, 'C104'],
      ['Michael Wilson', 'WR', 'OUT. On IR (neck); the engine still projects 13.0.', null, 'C127'],
    ],
    also: null,
  },
  {
    id: 'car-pit',
    slot: 'one',
    title: 'Panthers at Steelers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'CAR',
    home: 'PIT',
    awayPts: 22.75,
    homePts: 19.75,
    line: 'CAR -3',
    total: 42.5,
    weather: '43F, wind 3, 35% light rain',
    rain: false,
    read: 'Carolina is a 3-point favorite over Pittsburgh on Sunday in a 42.5 total, implied for 22.75, and Pittsburgh for 19.75. Bryce Young (QB10) is a start with 20.2, 20.2, 28.2 and 30.5 his last four games, with a full practice Wednesday (foot), though Pittsburgh allows the 2nd-fewest QB points. Chuba Hubbard (RB2) is a start with 44.0, 13.2, 39.5 and 26.0 his last four games, and Pittsburgh allows the 16th-fewest RB points. Tetairoa McMillan (WR8) is a start with 22.4, 18.1 and 34.1 his last three games, though Pittsburgh allows the 7th-fewest WR points. Tommy Tremble (TE11) is a start with 25.7 and 17.0 in his last two games, though Pittsburgh allows the 7th-fewest TE points. Mason Rudolph is out. He is listed as out in our data, and the engine still projects 8.7. DK Metcalf (WR27) is a flex with 7 targets on 90% of the snaps for 12.7 last week. Carolina allows the 3rd-most WR points, though Will Howard makes his first NFL start.',
    fpa: 'CAR offense vs PIT D: QB 31, RB 17, WR 26, TE 26 · PIT offense vs CAR D: QB 15, RB 3, WR 3, TE 22',
    start: [
      ['Bryce Young', 'QB', '20.2, 20.2, 28.2 and 30.5 his last four games; full practice Wednesday (foot), though Pittsburgh allows the 2nd-fewest QB points; QB10.', 'QB10', 'C10'],
      ['Chuba Hubbard', 'RB', '44.0, 13.2, 39.5 and 26.0 his last four games, 23.5 a game on 19.6 carries; Wednesday was a rest day, and Pittsburgh allows the 16th-fewest RB points.', 'RB2', 'C43'],
      ['Tetairoa McMillan', 'WR', '22.4, 18.1 and 34.1 his last three games, 25% target share, though Pittsburgh allows the 7th-fewest WR points.', 'WR8', 'C86'],
      ['Tommy Tremble', 'TE', '7 targets in each of his last two games, for 25.7 and 17.0, and Darren Waller did not practice Wednesday (knee), though Pittsburgh allows the 7th-fewest TE points; TE11.', 'TE11', 'C143'],
    ],
    flex: [
      ['DK Metcalf', 'WR', 'Carolina allows the 3rd-most WR points; 7 targets on 90% of the snaps for 12.7 last week, and 12.6, 9.9 and 12.1 the three games before, though Will Howard makes his first NFL start.', 'WR27', 'C105'],
    ],
    watch: [],
    sit: [
      ['Will Howard', 'QB', 'Makes his first NFL start Sunday with Mason Rudolph out (hamstring); Carolina allows the 15th-most QB points, though Pittsburgh is implied for 19.75.', null, 'C31'],
      ['Mason Rudolph', 'QB', 'OUT. Listed as out in our data and did not practice Wednesday (hamstring); the engine still projects 8.7.', null, 'C41'],
      ['Jaylen Warren', 'RB', 'Carolina allows the 3rd-most RB points, but 5.6, 11.7, 9.4 and 4.9 his last four games, and Will Howard makes his first NFL start; RB27.', 'RB27', 'C67'],
      ['Rico Dowdle', 'RB', '12 carries on 43% of the snaps last week.', null, 'C67'],
      ['Jalen Coker', 'WR', '4 targets on 86% of the snaps for 4.8 last week; Pittsburgh allows the 7th-fewest WR points.', null, 'C117'],
      ['John Metchie III', 'WR', '4 targets on 44% of the snaps for 17.3 last week, but 2.8 the game before.', null, 'C117'],
      ['Darren Waller', 'TE', 'Did not practice Wednesday (knee) and has not played since Week 13.', null, 'C143'],
      ['Pat Freiermuth', 'TE', 'Did not practice Wednesday (knee); 5 targets on 69% of the snaps for 9.4 last week.', null, 'C150'],
    ],
    also: null,
  },
  {
    id: 'cle-bal',
    slot: 'one',
    title: 'Browns at Ravens',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'CLE',
    home: 'BAL',
    awayPts: 19.25,
    homePts: 22.25,
    line: 'BAL -3',
    total: 41.5,
    weather: '47F, wind 5, 18% light rain',
    rain: false,
    read: 'Baltimore is a 3-point favorite over Cleveland in a 41.5 total, implied for 22.25, and Cleveland for 19.25. Harold Fannin Jr. (TE4) is a start with 7 targets in each of his last two games, for 16.5 and 18.4, and Baltimore allows the 9th-most TE points. Derrick Henry (RB19) is a flex at 15.1 a game on 17.4 carries, though Cleveland allows the 12th-fewest RB points. He had 10 carries on 52% of the snaps for 13.4 last week. Zay Flowers (WR16) is a flex with a 29% target share, though Cleveland allows the 8th-fewest WR points. He had 10 targets on 89% of the snaps for 10.4 last week. The Baltimore Ravens (DST5) defense is a start with 13 last week, though 6.6 a game. Deshaun Watson is out. He is on IR after knee surgery, and the engine still projects 16.8. Lamar Jackson is out. He is on IR (thumb), and the engine still projects 13.0. Shedeur Sanders is a sit, with 4.5 on 8 carries last week, though Baltimore allows the 8th-most QB points.',
    fpa: 'CLE offense vs BAL D: QB 8, RB 25, WR 11, TE 9 · BAL offense vs CLE D: QB 27, RB 21, WR 25, TE 16',
    start: [
      ['Harold Fannin Jr.', 'TE', '7 targets in each of his last two games, for 16.5 and 18.4; Baltimore allows the 9th-most TE points.', 'TE4', 'C136'],
      ['Baltimore Ravens', 'DEF', 'Cleveland is implied for 19.25 with Shedeur Sanders at quarterback; 13 last week, though 6.6 a game.', 'DST5', 'C170'],
    ],
    flex: [
      ['Derrick Henry', 'RB', '10 carries on 52% of the snaps for 13.4 last week, 15.1 a game on 17.4 carries; Baltimore is implied for 22.25, though Cleveland allows the 12th-fewest RB points.', 'RB19', 'C60'],
      ['Zay Flowers', 'WR', '10 targets on 89% of the snaps for 10.4 last week, 29% target share, though Cleveland allows the 8th-fewest WR points.', 'WR16', 'C94'],
    ],
    watch: [],
    sit: [
      ['Jacoby Brissett', 'QB', 'The starter with Lamar Jackson on IR; 5.3 last week, and Cleveland allows the 6th-fewest QB points.', null, 'C25'],
      ['Shedeur Sanders', 'QB', 'The starter with Deshaun Watson on IR; 4.5 on 8 carries last week, and Cleveland is implied for 19.25, though Baltimore allows the 8th-most QB points.', null, 'C26'],
      ['Deshaun Watson', 'QB', 'OUT. On IR after knee surgery; the engine still projects 16.8.', null, 'C36'],
      ['Lamar Jackson', 'QB', 'OUT. On IR (thumb); the engine still projects 13.0.', null, 'C38'],
      ['Justice Hill', 'RB', '7 carries and 7 targets on 47% of the snaps for 13.0 last week, but 4.4 carries a game.', null, 'C60'],
      ['Quinshon Judkins', 'RB', 'Full practice Wednesday (concussion), but he has not played since Week 13, and Baltimore allows the 8th-fewest RB points.', null, 'C69'],
      ['Raheim Sanders', 'RB', '11 carries on 45% of the snaps for 12.2 last week with Judkins out.', null, 'C69'],
      ['Dylan Sampson', 'RB', '9 carries on 55% of the snaps for 8.2 last week with Judkins out.', null, 'C69'],
      ['KC Concepcion', 'WR', '3 targets on 75% of the snaps for 5.6 last week; limited Wednesday (knee), and Cleveland is implied for 19.25; WR32.', 'WR32', 'C110'],
      ['Jerry Jeudy', 'WR', '1 target on 52% of the snaps last week.', null, 'C124'],
      ['Mark Andrews', 'TE', '4 targets on 66% of the snaps for 5.3 last week, 6.4 a game.', null, 'C153'],
    ],
    also: null,
  },
  {
    id: 'lac-mia',
    slot: 'one',
    title: 'Chargers at Dolphins',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'LAC',
    home: 'MIA',
    awayPts: 23,
    homePts: 18.5,
    line: 'LAC -4.5',
    total: 41.5,
    weather: '78F, wind 6, 62% showers and thunderstorms',
    rain: true,
    read: 'The Chargers are a 4.5-point favorite over Miami in a 41.5 total, implied for 23.0, and Miami for 18.5. Justin Herbert (QB12) is a start with 32.6 on 9 carries and 22.4 his last two games, and Miami allows the 14th-most QB points, though showers and thunderstorms are likely. Omarion Hampton (RB21) is a flex, and Miami allows the 7th-most RB points. He had 12 carries and 5 targets on 80% of the snaps last week, though for 8.6. Ladd McConkey (WR29) is a flex with 17.2 and 18.0 before last week. He had 4 targets for 4.3 last week on 86% of the snaps, though Miami allows the 10th-fewest WR points. The Los Angeles Chargers (DST6) defense is a start with 12 last week, though 5.9 a game. De\'Von Achane is out. He is on IR (knee), and the engine still projects 14.7. Malik Washington is out. He is on IR (knee), and the engine still projects 8.3.',
    fpa: 'LAC offense vs MIA D: QB 14, RB 7, WR 23, TE 14 · MIA offense vs LAC D: QB 19, RB 5, WR 17, TE 20',
    start: [
      ['Justin Herbert', 'QB', '32.6 on 9 carries and 22.4 his last two games; Miami allows the 14th-most QB points and the Chargers are implied for 23.0, though showers and thunderstorms are likely; QB12.', 'QB12', 'C12'],
      ['Los Angeles Chargers', 'DEF', 'Miami is implied for 18.5; 12 last week, though 5.9 a game.', 'DST6', 'C171'],
    ],
    flex: [
      ['Omarion Hampton', 'RB', 'Miami allows the 7th-most RB points and the Chargers are implied for 23.0; 12 carries and 5 targets on 80% of the snaps last week, though for 8.6.', 'RB21', 'C62'],
      ['Ladd McConkey', 'WR', '17.2 and 18.0 before 4 targets for 4.3 last week, on 86% of the snaps; the Chargers are implied for 23.0, though Miami allows the 10th-fewest WR points.', 'WR29', 'C107'],
    ],
    watch: [],
    sit: [
      ['Malik Willis', 'QB', 'Confirmed as the starter; 12.2 on 100% of the snaps last week in his first game since Week 9 and a full practice Wednesday (groin), but Miami is implied for 18.5.', null, 'C27'],
      ['Kyle McCord', 'QB', 'Second on the depth chart with Willis back.', null, 'C27'],
      ['Kimani Vidal', 'RB', 'Limited Wednesday (knee) and has not played since Week 12.', null, 'C62'],
      ['Ollie Gordon II', 'RB', 'Limited Wednesday (ankle) and has not played since Week 13; Miami is implied for 18.5.', null, 'C73'],
      ['Jaylen Wright', 'RB', '11 carries on 41% of the snaps for 3.6 last week with Gordon out; limited Wednesday (shoulder).', null, 'C73'],
      ['Kaytron Allen', 'RB', '5 carries on 44% of the snaps last week with Gordon out.', null, 'C73'],
      ['De\'Von Achane', 'RB', 'OUT. On IR (knee); the engine still projects 14.7.', null, 'C74'],
      ['Quentin Johnston', 'WR', '9 targets for 12.2 last week and 8 targets for 24.6 the game before, but 7.2 a game.', null, 'C107'],
      ['Derius Davis', 'WR', '5 targets on 54% of the snaps for 14.4 last week, but 2.4 the game before.', null, 'C107'],
      ['Caleb Douglas', 'WR', '1 target on 78% of the snaps last week; Miami is implied for 18.5.', null, 'C120'],
      ['Kevin Coleman Jr.', 'WR', '2 targets on 34% of the snaps for 12.3 last week, but 4.7 a game.', null, 'C120'],
      ['Tre\' Harris', 'WR', 'Did not practice Wednesday (back) and has not played since Week 13.', null, 'C123'],
      ['Malik Washington', 'WR', 'OUT. On IR (knee); the engine still projects 8.3.', null, 'C132'],
      ['Greg Dulcich', 'TE', '3 targets on 68% of the snaps last week; Miami is implied for 18.5.', null, 'C158'],
      ['David Njoku', 'TE', '6 targets on 54% of the snaps for 10.8 last week; limited Wednesday (foot).', null, 'C160'],
      ['Charlie Kolar', 'TE', '6 targets on 55% of the snaps for 16.2 last week, but 1.6 and 1.8 his two games before.', null, 'C160'],
    ],
    also: 'Jacob Rodriguez is on the IDP board.',
  },
  {
    id: 'ne-nyj',
    slot: 'one',
    title: 'Patriots at Jets',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'NE',
    home: 'NYJ',
    awayPts: 19.25,
    homePts: 22.25,
    line: 'NYJ -3',
    total: 41.5,
    weather: '49F, wind 2, mostly cloudy',
    rain: false,
    read: 'The Jets are a 3-point favorite over New England in a 41.5 total, implied for 22.25, and New England for 19.25. Garrett Wilson (WR13) is a start with a 28% target share, and New England allows the 7th-most WR points. He had 8 targets for 17.7 last week. Rhamondre Stevenson (RB16) is a flex, and the Jets allow the 10th-most RB points, though he was limited Wednesday (knee). He had 23 carries and 7 targets on 89% of the snaps for 16.4 last week. Braelon Allen (RB22) is a flex, and New England allows the 14th-most RB points. He had 24 carries on 61% of the snaps for 20.6 last week, and 16 carries to Breece Hall\'s 11 the game before. Drake Maye is out. He did not practice Wednesday (fibula), and the engine still projects 17.9. A.J. Brown is out. He is on IR (hamstring), and the engine still projects 9.4. The New York Jets (DST7) defense is a start at 7.6 a game. It had 11 last week.',
    fpa: 'NE offense vs NYJ D: QB 12, RB 10, WR 27, TE 12 · NYJ offense vs NE D: QB 22, RB 14, WR 7, TE 25',
    start: [
      ['Garrett Wilson', 'WR', '8 targets for 17.7 last week, 28% target share; New England allows the 7th-most WR points.', 'WR13', 'C91'],
      ['New York Jets', 'DEF', 'New England is implied for 19.25 with Tommy DeVito at quarterback and Drake Maye out; 11 last week, 7.6 a game.', 'DST7', 'C172'],
    ],
    flex: [
      ['Rhamondre Stevenson', 'RB', '23 carries and 7 targets on 89% of the snaps for 16.4 last week; the Jets allow the 10th-most RB points, though he was limited Wednesday (knee).', 'RB16', 'C57'],
      ['Braelon Allen', 'RB', '24 carries on 61% of the snaps for 20.6 last week, and 16 carries to Breece Hall\'s 11 the game before; New England allows the 14th-most RB points.', 'RB22', 'C63'],
    ],
    watch: [],
    sit: [
      ['Geno Smith', 'QB', '13.5, 13.4 and 12.3 his last three games, 13.9 a game; New England allows the 11th-fewest QB points.', null, 'C24'],
      ['Tommy DeVito', 'QB', 'The starter with Drake Maye out; limited Wednesday (chest) and questionable in our data; 16.4 last week, though 2.8 the game before.', null, 'C28'],
      ['Drake Maye', 'QB', 'OUT. Out for Sunday and did not practice Wednesday (fibula); the engine still projects 17.9.', null, 'C33'],
      ['Breece Hall', 'RB', '13 carries on 39% of the snaps for 5.9 last week.', null, 'C63'],
      ['Adonai Mitchell', 'WR', '2 targets on 54% of the snaps last week.', null, 'C91'],
      ['Omar Cooper Jr.', 'WR', '1 target on 52% of the snaps last week.', null, 'C91'],
      ['Mack Hollins', 'WR', '7 targets on 91% of the snaps last week, for 8.2.', null, 'C121'],
      ['A.J. Brown', 'WR', 'OUT. On IR (hamstring); the engine still projects 9.4.', null, 'C129'],
      ['Hunter Henry', 'TE', '6 targets for 15.0 last week and the Jets allow the 12th-most TE points, but New England is implied for 19.25 with Tommy DeVito at quarterback.', null, 'C147'],
      ['Eli Raridon', 'TE', '7 targets on 61% of the snaps for 16.5 last week, but second on the depth chart behind Henry.', null, 'C147'],
      ['Mason Taylor', 'TE', '3 targets for 13.7 last week; New England allows the 8th-fewest TE points.', null, 'C152'],
      ['Kenyon Sadiq', 'TE', '4 targets on 54% of the snaps for 14.8 last week, but 6.0 a game.', null, 'C152'],
    ],
    also: null,
  },
  {
    id: 'tb-atl',
    slot: 'one',
    title: 'Buccaneers at Falcons',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'TB',
    home: 'ATL',
    awayPts: 22.75,
    homePts: 19.75,
    line: 'TB -3',
    total: 42.5,
    weather: 'Retractable roof; 46F, wind 10 and a 26% chance of rain showers outside',
    rain: false,
    read: 'Tampa Bay is a 3-point favorite over Atlanta in a 42.5 total, implied for 22.75, and Atlanta for 19.75. Bijan Robinson (RB9) is a start if active, with 18.9 a game on a 16% target share, though Tampa Bay allows the 9th-fewest RB points. He did not practice Wednesday (knee) and is day-to-day. Sean Tucker (RB15) is a flex, and Atlanta allows the 4th-most RB points. He had 21 carries for 21.3 last week. Drake London (WR23) is a flex if active, with 22.8 and 26.6 the two games before last week, though Tampa Bay allows the 11th-fewest WR points. He was limited Wednesday and is in the concussion protocol. Kyle Pitts Sr. (TE9) is a start. He had 8 targets for 17.7 last week, and Tampa Bay allows the 7th-most TE points, though he was limited Wednesday (foot). The Tampa Bay Buccaneers (DST4) defense is a start with 9.9 a game, though 6 last week. Kenny Gainwell is out. He is on IR (shoulder), and the engine still projects 10.0. Michael Penix Jr. is out. He is on IR with a shoulder sprain, and the engine still projects 10.4.',
    fpa: 'TB offense vs ATL D: QB 13, RB 4, WR 10, TE 19 · ATL offense vs TB D: QB 28, RB 24, WR 22, TE 7',
    start: [
      ['Kyle Pitts Sr.', 'TE', '8 targets for 17.7 last week and Tampa Bay allows the 7th-most TE points, though he was limited Wednesday (foot), played 60% of the snaps, and Daniel Jones makes his first start for Atlanta.', 'TE9', 'C141'],
      ['Tampa Bay Buccaneers', 'DEF', 'Atlanta is implied for 19.75 with Daniel Jones making his first start for the Falcons; 9.9 a game, though 6 last week.', 'DST4', 'C169'],
    ],
    flex: [
      ['Sean Tucker', 'RB', '21 carries on 59% of the snaps for 21.3 last week with Bucky Irving out, and Irving is doubtful in our data; Atlanta allows the 4th-most RB points.', 'RB15', 'C56'],
    ],
    watch: [
      ['Bijan Robinson', 'RB', 'START if active. Did not practice Wednesday (knee) and is day-to-day, his coach said; 23 carries on 55% of the snaps last week, 18.9 a game on a 16% target share, though Tampa Bay allows the 9th-fewest RB points.', 'RB9', 'C50'],
      ['Drake London', 'WR', 'FLEX if active. Limited Wednesday and in the concussion protocol after 1 target on 28% of the snaps last week; 22.8 and 26.6 the two games before, though Tampa Bay allows the 11th-fewest WR points.', 'WR23', 'C101'],
    ],
    sit: [
      ['Baker Mayfield', 'QB', '3.9 last week after 28.2 the game before, 12.4 a game, though Atlanta allows the 13th-most QB points.', null, 'C19'],
      ['Daniel Jones', 'QB', 'Named the starter for Sunday, Atlanta\'s fourth starting quarterback this season; he has not played since Week 11, and Atlanta is implied for 19.75.', null, 'C32'],
      ['Andy Dalton', 'QB', 'Moved to the backup role this week after 18.0 and 24.3 his last two games.', null, 'C32'],
      ['Michael Penix Jr.', 'QB', 'OUT. On IR with a shoulder sprain; the engine still projects 10.4.', null, 'C40'],
      ['Brian Robinson Jr.', 'RB', '11 carries on 27% of the snaps last week; a flex only if Bijan Robinson sits.', null, 'C50'],
      ['Bucky Irving', 'RB', 'Doubtful in our data and not at Wednesday\'s practice (ankle and a personal matter) after not playing in Week 15.', null, 'C56'],
      ['Kenny Gainwell', 'RB', 'OUT. On IR (shoulder); the engine still projects 10.0.', null, 'C77'],
      ['Jahan Dotson', 'WR', '7 targets on 94% of the snaps for 18.0 last week; a flex only if London sits.', null, 'C101'],
      ['Zachariah Branch', 'WR', '4 targets on 58% of the snaps for 17.1 last week, but 4.2 and 5.2 his two games before.', null, 'C101'],
      ['Emeka Egbuka', 'WR', '20.4, 10.7, 8.9 and 4.1 his last four games, with 3 targets last week; WR33.', 'WR33', 'C111'],
      ['Ted Hurst III', 'WR', '6 targets on 65% of the snaps for 3.9 last week.', null, 'C111'],
      ['Cade Otton', 'TE', '2 targets on 97% of the snaps for 5.2 last week after 9 targets for 21.5; Atlanta allows the 14th-fewest TE points.', null, 'C148'],
    ],
    also: 'Josiah Trotter is on the IDP board.',
  },
  {
    id: 'ten-lv',
    slot: 'late',
    title: 'Titans at Raiders',
    kick: 'Sun 4:05p',
    when: 'Sun 4:05p ET',
    away: 'TEN',
    home: 'LV',
    awayPts: 24.25,
    homePts: 27.25,
    line: 'LV -3',
    total: 51.5,
    weather: 'Dome',
    rain: false,
    read: 'Las Vegas is a 3-point favorite over Tennessee in a 51.5 total, implied for 27.25, and Tennessee for 24.25. Carnell Tate (WR24) is a flex if active. He did not practice Wednesday (ankle). Cam Ward (QB7) is a start with 24.4, 26.1, 21.5 and 18.8 his last four games, and the Raiders are tied for the 2nd-most QB points allowed. Gunnar Helm (TE12) is a start with 14.3 and 15.6 his last two games, and the Raiders allow the 6th-most TE points. Tony Pollard (RB6) is a start, and the Raiders allow the 8th-most RB points. Wan\'Dale Robinson is out. He is on IR (ankle), and the engine still projects 11.2. Fernando Mendoza (QB9) is a start with 28.0 last week, though 10.3 on 79% of the snaps the game before. Ashton Jeanty (RB7) is a start, and Tennessee allows the 13th-most RB points. He had 22.5 last week. Tre Tucker (WR30) is a flex, and Tennessee allows the most WR points, though he had 2 targets on 57% of the snaps last week. Brock Bowers (TE2) is a start, though he was limited Wednesday (ankle).',
    fpa: 'TEN offense vs LV D: QB 2, RB 8, WR 5, TE 6 · LV offense vs TEN D: QB 1, RB 13, WR 1, TE 21',
    start: [
      ['Cam Ward', 'QB', '24.4, 26.1, 21.5 and 18.8 his last four games; the Raiders are tied for the 2nd-most QB points allowed, and Tennessee is implied for 24.25, though Carnell Tate did not practice Wednesday (ankle).', 'QB7', 'C7'],
      ['Fernando Mendoza', 'QB', 'Tennessee allows the most QB points and Las Vegas is implied for 27.25; 28.0 last week, though 10.3 on 79% of the snaps the game before and 14.9 a game.', 'QB9', 'C9'],
      ['Tony Pollard', 'RB', '25 carries on 93% of the snaps for 17.8 last week, with Tyjae Spears on IR; the Raiders allow the 8th-most RB points, and Tennessee is implied for 24.25.', 'RB6', 'C47'],
      ['Ashton Jeanty', 'RB', '14 carries and 5 targets on 73% of the snaps for 22.5 last week, 16.2 a game on a 19% target share; Las Vegas is implied for 27.25, and Tennessee allows the 13th-most RB points.', 'RB7', 'C48'],
      ['Brock Bowers', 'TE', '10 targets on 83% of the snaps for 20.0 last week, 17.8 a game; Las Vegas is implied for 27.25, though he was limited Wednesday (ankle) and Tennessee allows the 12th-fewest TE points.', 'TE2', 'C134'],
      ['Gunnar Helm', 'TE', '10 and 7 targets his last two games, for 14.3 and 15.6; the Raiders allow the 6th-most TE points, and Tennessee is implied for 24.25; TE12.', 'TE12', 'C144'],
    ],
    flex: [
      ['Tre Tucker', 'WR', 'Tennessee allows the most WR points and Las Vegas is implied for 27.25, though he had 2 targets on 57% of the snaps last week and has a 16% target share; WR30.', 'WR30', 'C108'],
    ],
    watch: [
      ['Carnell Tate', 'WR', 'FLEX if active. Did not practice Wednesday (ankle) after 3 targets on 24% of the snaps last week, and his coach called him iffy for Sunday; 22.1, 30.7 and 23.2 the three games before, and the Raiders allow the 5th-most WR points.', 'WR24', 'C102'],
    ],
    sit: [
      ['Elic Ayomanor', 'WR', '6 targets on 99% of the snaps for 19.0 last week; a flex only if Tate sits.', null, 'C102'],
      ['Xavier Restrepo', 'WR', '10 targets on 85% of the snaps for 14.6 last week, but 5.9 the game before.', null, 'C102'],
      ['Wan\'Dale Robinson', 'WR', 'OUT. On IR (ankle); the engine still projects 11.2.', null, 'C128'],
      ['Michael Mayer', 'TE', 'Did not practice Wednesday (knee); 5 targets on 81% of the snaps last week.', null, 'C134'],
    ],
    also: 'Nakobe Dean is on the IDP board.',
  },
  {
    id: 'sf-kc',
    slot: 'late',
    title: '49ers at Chiefs',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'SF',
    home: 'KC',
    awayPts: 25.25,
    homePts: 22.25,
    line: 'SF -3',
    total: 47.5,
    weather: '49F, wind 5, sunny',
    rain: false,
    read: 'San Francisco is a 3-point favorite over Kansas City in a 47.5 total, implied for 25.25, and Kansas City for 22.25. Brock Purdy (QB5) is a start with 22.8 a game. His last three games were 29.3, 19.5 and 22.6. San Francisco is implied for 25.25, though Kansas City allows the 3rd-fewest QB points. Christian McCaffrey (RB3) is a start. He had 15 carries and 7 targets for 28.2 last week. He has 22.4 a game on an 18% target share. Wednesday was a rest day, though Kansas City allows the 5th-fewest RB points. George Kittle (TE3) is a start with 14.3 a game on a 22% target share, and Kansas City allows the 5th-most TE points. Kenneth Walker III (RB5) is a start. He has 22.8 a game on 20.3 carries, though San Francisco allows the 3rd-fewest RB points. Travis Kelce (TE5) is a start with 13.0 a game, and San Francisco allows the 11th-most TE points. He had 11.2 last week. The San Francisco 49ers (DST8) defense is a start at 10.6 a game.',
    fpa: 'SF offense vs KC D: QB 30, RB 28, WR 32, TE 5 · KC offense vs SF D: QB 21, RB 30, WR 15, TE 11',
    start: [
      ['Brock Purdy', 'QB', '29.3, 19.5 and 22.6 his last three games, 22.8 a game; San Francisco is implied for 25.25, though Kansas City allows the 3rd-fewest QB points.', 'QB5', 'C5'],
      ['Christian McCaffrey', 'RB', '15 carries and 7 targets for 28.2 last week, 22.4 a game on an 18% target share; Wednesday was a rest day, though Kansas City allows the 5th-fewest RB points.', 'RB3', 'C44'],
      ['Kenneth Walker III', 'RB', '25 carries on 79% of the snaps for 24.8 last week, 22.8 a game on 20.3 carries, though San Francisco allows the 3rd-fewest RB points.', 'RB5', 'C46'],
      ['George Kittle', 'TE', 'Kansas City allows the 5th-most TE points; 14.3 a game on a 22% target share, and Deebo Samuel Sr. and Mike Evans did not practice Wednesday.', 'TE3', 'C135'],
      ['Travis Kelce', 'TE', '8 targets on 82% of the snaps for 11.2 last week, 13.0 a game; San Francisco allows the 11th-most TE points.', 'TE5', 'C137'],
      ['San Francisco 49ers', 'DEF', '10.6 a game; Kansas City is implied for 22.25, and Patrick Mahomes has scored 7.2, 13.2, 13.9 and 6.5 his last four games.', 'DST8', 'C173'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Patrick Mahomes', 'QB', '7.2, 13.2, 13.9 and 6.5 his last four games; full practice Wednesday (knee), and San Francisco allows the 12th-fewest QB points.', null, 'C18'],
      ['Emmett Johnson', 'RB', '4 carries on 21% of the snaps last week.', null, 'C46'],
      ['Deebo Samuel Sr.', 'WR', 'Did not practice Wednesday (shoulder); 5 targets on 43% of the snaps last week, and Kansas City allows the fewest WR points.', null, 'C112'],
      ['Mike Evans', 'WR', 'Did not practice Wednesday (Achilles); 7 targets on 50% of the snaps for 15.6 last week, and Kansas City allows the fewest WR points.', null, 'C113'],
      ['Keenan Allen', 'WR', '3 targets on 60% of the snaps last week.', null, 'C113'],
      ['Rashee Rice', 'WR', '4 targets for 2.7 last week, and 3.9, 9.2 and 5.5 the three games before.', null, 'C116'],
      ['Josh Downs', 'WR', '2 targets on 38% of the snaps last week.', null, 'C116'],
      ['Xavier Worthy', 'WR', '2 targets on 52% of the snaps last week.', null, 'C116'],
    ],
    also: null,
  },
  {
    id: 'jax-dal',
    slot: 'prime',
    title: 'Jaguars at Cowboys',
    kick: 'Sun 8:20p',
    when: 'Sunday Night · 8:20p ET',
    away: 'JAX',
    home: 'DAL',
    awayPts: 29,
    homePts: 25.5,
    line: 'JAX -3.5',
    total: 54.5,
    weather: 'Retractable roof; 52F and mostly clear outside',
    rain: false,
    read: 'Jacksonville is a 3.5-point favorite over Dallas in a 54.5 total, implied for 29.0, and Dallas for 25.5. This is the Sunday night game. Trevor Lawrence (QB8) is a start if active. He had a full practice Wednesday but is still in the concussion protocol, his coach said. Bhayshul Tuten (RB10) is a start, though he was limited Wednesday (ankle). He had 20 and 21 carries his last two games, for 13.9 each. Parker Washington (WR19) is a flex, and Dallas allows the 4th-most WR points. Jakobi Meyers (WR25) is a flex with 15 and 12 targets for 17.3 and 23.8 in Weeks 13 and 14 with Parker Washington out, though he had 5 targets for 0.0 last week with Washington back and Quinn Ewers at quarterback. Dak Prescott (QB6) is a start with 21.4 a game, and Dallas is implied for 25.5, though Jacksonville allows the 8th-fewest QB points. Javonte Williams (RB14) is a flex with 17.3 a game on 17.6 carries, though he scored 9.8 last week and Jacksonville allows the fewest RB points. CeeDee Lamb (WR4) is a start with 21.3 a game on a 32% target share, though he had 4 targets for 4.1 last week. George Pickens (WR11) is a start with 15.6 a game. Jake Ferguson is out. He was placed on IR Wednesday (knee), and the engine still projects 6.5.',
    fpa: 'JAX offense vs DAL D: QB 4, RB 2, WR 4, TE 17 · DAL offense vs JAX D: QB 25, RB 32, WR 9, TE 32',
    start: [
      ['Dak Prescott', 'QB', '28.0 on 7 carries last week, 21.4 a game; Dallas is implied for 25.5 in a 54.5 total, the highest total on the slate, though Jacksonville allows the 8th-fewest QB points.', 'QB6', 'C6'],
      ['Bhayshul Tuten', 'RB', 'Dallas allows the 2nd-most RB points and Jacksonville is implied for 29.0; 20 and 21 carries his last two games, for 13.9 each, though he was limited Wednesday (ankle) and played 49% of the snaps last week.', 'RB10', 'C51'],
      ['CeeDee Lamb', 'WR', '21.3 a game on a 32% target share; Jacksonville allows the 9th-most WR points in a 54.5 total, the highest total on the slate, though he had 4 targets for 4.1 last week.', 'WR4', 'C82'],
      ['George Pickens', 'WR', '11 targets on 74% of the snaps for 14.0 last week, 15.6 a game; Jacksonville allows the 9th-most WR points in a 54.5 total, the highest total on the slate.', 'WR11', 'C89'],
    ],
    flex: [
      ['Javonte Williams', 'RB', '15 carries on 91% of the snaps last week, 17.3 a game on 17.6 carries; Dallas is implied for 25.5, though he scored 9.8 last week and Jacksonville allows the fewest RB points.', 'RB14', 'C55'],
      ['Parker Washington', 'WR', '8 targets for 8.3 last week in his first game since Week 11, with Quinn Ewers at quarterback; full practice Wednesday (shoulder), Dallas allows the 4th-most WR points, and Jacksonville is implied for 29.0.', 'WR19', 'C97'],
      ['Jakobi Meyers', 'WR', '15 and 12 targets for 17.3 and 23.8 in Weeks 13 and 14 with Parker Washington out, then 5 targets for 0.0 last week with Washington back and Quinn Ewers at quarterback; Trevor Lawrence is in line to return, and Dallas allows the 4th-most WR points.', 'WR25', 'C103'],
    ],
    watch: [
      ['Trevor Lawrence', 'QB', 'START if active. Full practice Wednesday but still in the concussion protocol, his coach said, after not playing in Week 15; Jacksonville is implied for 29.0 in a 54.5 total, the highest total on the slate, and Dallas allows the 4th-most QB points.', 'QB8', 'C8'],
    ],
    sit: [
      ['Quinn Ewers', 'QB', '1.9 on 100% of the snaps last week with Lawrence out; limited Wednesday (hip), and the starter only if Lawrence is not cleared.', null, 'C8'],
      ['J.K. Dobbins', 'RB', '14 carries on 32% of the snaps last week, for 6.6.', null, 'C51'],
      ['Brenton Strange', 'TE', '2 targets on 78% of the snaps for 4.0 last week, and Dallas allows the 16th-fewest TE points.', null, 'C159'],
      ['Jake Ferguson', 'TE', 'OUT. Placed on IR Wednesday (knee); the engine still projects 6.5.', null, 'C165'],
    ],
    also: null,
  },
  {
    id: 'nyg-det',
    slot: 'prime',
    title: 'Giants at Lions',
    kick: 'Mon 8:15p',
    when: 'Monday Night · 8:15p ET',
    away: 'NYG',
    home: 'DET',
    awayPts: 22.25,
    homePts: 28.25,
    line: 'DET -6',
    total: 50.5,
    weather: 'Dome',
    rain: false,
    read: 'Detroit is a 6-point favorite over the Giants in a 50.5 total, implied for 28.25, and the Giants for 22.25. This is the Monday night game. Malik Nabers (WR10) is a start, and Detroit allows the 6th-most WR points. He had 8 targets for 21.4 last week. Isaiah Likely (TE7) is a start, and Detroit allows the most TE points. He had 11 and 12 targets for 18.7 and 19.6 before 5 targets for 4.0 last week. Jared Goff (QB11) is a start, and the Giants allow the 7th-most QB points. He had 25.8 two games ago, though 6.6 last week. Jahmyr Gibbs (RB1) is a start. He has 29.5 a game on 22.0 carries, though the Giants allow the 11th-fewest RB points. Amon-Ra St. Brown (WR7) is a start if active. His coach said Tuesday his availability for Monday is uncertain (ribs). Jameson Williams (WR20) is a flex. He had 8 targets on 79% of the snaps for 13.8 last week. Jaxson Dart is out. He is on IR (knee), and the engine still projects 16.9.',
    fpa: 'NYG offense vs DET D: QB 2, RB 20, WR 6, TE 1 · DET offense vs NYG D: QB 7, RB 22, WR 20, TE 13',
    start: [
      ['Jared Goff', 'QB', 'Detroit is implied for 28.25 on Monday and the Giants allow the 7th-most QB points; 25.8 two games ago, though 6.6 last week, and Amon-Ra St. Brown\'s status is uncertain (ribs); QB11.', 'QB11', 'C11'],
      ['Jahmyr Gibbs', 'RB', '26 carries on 86% of the snaps for 30.2 last week, 29.5 a game on 22.0 carries; Detroit is implied for 28.25 on Monday, though the Giants allow the 11th-fewest RB points.', 'RB1', 'C42'],
      ['Malik Nabers', 'WR', 'Detroit allows the 6th-most WR points; 8 targets for 21.4 last week, 29% target share.', 'WR10', 'C88'],
      ['Isaiah Likely', 'TE', 'Detroit allows the most TE points; 11 and 12 targets for 18.7 and 19.6 before 5 targets for 4.0 last week, 26% target share.', 'TE7', 'C139'],
    ],
    flex: [
      ['Jameson Williams', 'WR', '8 targets on 79% of the snaps for 13.8 last week, and 10 targets for 31.5 the game before; Detroit is implied for 28.25 on Monday.', 'WR20', 'C98'],
    ],
    watch: [
      ['Amon-Ra St. Brown', 'WR', 'START if active. His coach said Tuesday his availability for Monday is uncertain (ribs); 3 targets on 42% of the snaps last week, 18.8 a game on a 29% target share, and Detroit is implied for 28.25.', 'WR7', 'C85'],
    ],
    sit: [
      ['J.J. McCarthy', 'QB', 'Detroit is tied for the 2nd-most QB points allowed, but 12.6, 14.0, 12.1 and 8.5 his last four games.', null, 'C23'],
      ['Jaxson Dart', 'QB', 'OUT. On IR (knee); the engine still projects 16.9.', null, 'C35'],
      ['Isiah Pacheco', 'RB', 'His coach said Tuesday he is uncertain to be available (ankle); 15 carries on 42% of the snaps in Week 14, his only game this season.', null, 'C42'],
      ['Cam Skattebo', 'RB', '18 carries on 59% of the snaps for 19.2 last week, but 5.8, 7.3 and 6.2 his three games before, and Detroit allows the 13th-fewest RB points; RB25.', 'RB25', 'C65'],
      ['Tyrone Tracy Jr.', 'RB', '12 carries on 41% of the snaps for 13.1 last week, but 2.2 the game before.', null, 'C65'],
      ['Malachi Fields', 'WR', '2 targets on 81% of the snaps last week, for 1.5.', null, 'C122'],
      ['Sam LaPorta', 'TE', '8 targets on 96% of the snaps last week and Detroit is implied for 28.25, but 5.3, 5.8 and 6.3 his last three games; TE13.', 'TE13', 'C145'],
    ],
    also: 'Arvell Reese is on the IDP board.',
  },
];

const QB_ROWS = [
  [1, 'Josh Allen', 'BUF', '35.1 and 32.5 his last two games, 23.4 a game on 7.0 carries; Buffalo is implied for 27.75 on Friday in a 52.5 total, though Denver allows the 15th-fewest QB points', 'start'],
  [2, 'Joe Burrow', 'CIN', 'Cincinnati is implied for 30.5 on Saturday, the highest on the slate; 22.3 a game, though 10.2, 14.7 and 16.2 his last three games, and he was limited Wednesday (ribs)', 'start'],
  [3, 'Jordan Love', 'GB', '23.8, 29.3 and 27.3 his last three games; Chicago allows the 11th-most QB points, though Green Bay is implied for 22.5 and 20 mph wind is forecast on Friday', 'start'],
  [4, 'Caleb Williams', 'CHI', '32.5 last week, 20.1 a game; Chicago is implied for 26.0 on Friday, though Green Bay allows the 7th-fewest QB points and 20 mph wind is forecast', 'start'],
  [5, 'Brock Purdy', 'SF', '29.3, 19.5 and 22.6 his last three games, 22.8 a game; San Francisco is implied for 25.25, though Kansas City allows the 3rd-fewest QB points', 'start'],
  [6, 'Dak Prescott', 'DAL', '28.0 on 7 carries last week, 21.4 a game; Dallas is implied for 25.5 in a 54.5 total, the highest total on the slate, though Jacksonville allows the 8th-fewest QB points', 'start'],
  [7, 'Cam Ward', 'TEN', '24.4, 26.1, 21.5 and 18.8 his last four games; the Raiders are tied for the 2nd-most QB points allowed, and Tennessee is implied for 24.25, though Carnell Tate did not practice Wednesday (ankle)', 'start'],
  [8, 'Trevor Lawrence', 'JAX', 'If active. Full practice Wednesday but still in the concussion protocol, his coach said, after not playing in Week 15; Jacksonville is implied for 29.0 in a 54.5 total, the highest total on the slate, and Dallas allows the 4th-most QB points', 'start'],
  [9, 'Fernando Mendoza', 'LV', 'Tennessee allows the most QB points and Las Vegas is implied for 27.25; 28.0 last week, though 10.3 on 79% of the snaps the game before and 14.9 a game', 'start'],
  [10, 'Bryce Young', 'CAR', '20.2, 20.2, 28.2 and 30.5 his last four games; full practice Wednesday (foot), though Pittsburgh allows the 2nd-fewest QB points; QB10', 'start'],
  [11, 'Jared Goff', 'DET', 'Detroit is implied for 28.25 on Monday and the Giants allow the 7th-most QB points; 25.8 two games ago, though 6.6 last week, and Amon-Ra St. Brown\'s status is uncertain (ribs); QB11', 'start'],
  [12, 'Justin Herbert', 'LAC', '32.6 on 9 carries and 22.4 his last two games; Miami allows the 14th-most QB points and the Chargers are implied for 23.0, though showers and thunderstorms are likely; QB12', 'start'],
  [13, 'Bo Nix', 'DEN', '22.4, 17.2 and 21.0 his last three games and Denver is implied for 24.75 on Friday, but Buffalo allows the 13th-fewest QB points and he averages 14.6 a game; QB13', 'sit'],
  [14, 'Anthony Richardson Sr.', 'IND', '17.4, 26.5 and 16.4 in the three games he played every snap, on 13, 9 and 8 carries, and Cincinnati allows the 10th-most QB points, but Indianapolis is a 7.5-point underdog on Saturday; QB14', 'sit'],
];

const RB_ROWS = [
  [1, 'Jahmyr Gibbs', 'DET', '26 carries on 86% of the snaps for 30.2 last week, 29.5 a game on 22.0 carries; Detroit is implied for 28.25 on Monday, though the Giants allow the 11th-fewest RB points', 'start'],
  [2, 'Chuba Hubbard', 'CAR', '44.0, 13.2, 39.5 and 26.0 his last four games, 23.5 a game on 19.6 carries; Wednesday was a rest day, and Pittsburgh allows the 16th-fewest RB points', 'start'],
  [3, 'Christian McCaffrey', 'SF', '15 carries and 7 targets for 28.2 last week, 22.4 a game on an 18% target share; Wednesday was a rest day, though Kansas City allows the 5th-fewest RB points', 'start'],
  [4, 'James Cook III', 'BUF', '20 carries on 64% of the snaps last week, 18.5 a game on 20.7 carries; Buffalo is implied for 27.75 on Friday, and Denver allows the 12th-most RB points', 'start'],
  [5, 'Kenneth Walker III', 'KC', '25 carries on 79% of the snaps for 24.8 last week, 22.8 a game on 20.3 carries, though San Francisco allows the 3rd-fewest RB points', 'start'],
  [6, 'Tony Pollard', 'TEN', '25 carries on 93% of the snaps for 17.8 last week, with Tyjae Spears on IR; the Raiders allow the 8th-most RB points, and Tennessee is implied for 24.25', 'start'],
  [7, 'Ashton Jeanty', 'LV', '14 carries and 5 targets on 73% of the snaps for 22.5 last week, 16.2 a game on a 19% target share; Las Vegas is implied for 27.25, and Tennessee allows the 13th-most RB points', 'start'],
  [8, 'Jonathan Taylor', 'IND', '17.0 a game on 17.9 carries, with 31 carries for 23.5 two games ago; Indianapolis is implied for 23.0 on Saturday, though he had 11 carries for 9.6 last week and Cincinnati allows the 10th-fewest RB points', 'start'],
  [9, 'Bijan Robinson', 'ATL', 'If active. Did not practice Wednesday (knee) and is day-to-day, his coach said; 23 carries on 55% of the snaps last week, 18.9 a game on a 16% target share, though Tampa Bay allows the 9th-fewest RB points', 'start'],
  [10, 'Bhayshul Tuten', 'JAX', 'Dallas allows the 2nd-most RB points and Jacksonville is implied for 29.0; 20 and 21 carries his last two games, for 13.9 each, though he was limited Wednesday (ankle) and played 49% of the snaps last week', 'start'],
  [11, 'Josh Jacobs', 'GB', '22 carries on 60% of the snaps for 17.5 last week and 19 carries for 18.1 the game before; limited Wednesday (finger and illness), and Chicago allows the 15th-most RB points', 'start'],
  [12, 'D\'Andre Swift', 'CHI', 'Green Bay allows the 6th-most RB points and Chicago is implied for 26.0 on Friday; 9 carries and 4 targets on 62% of the snaps for 16.5 last week, 16.5 a game', 'start'],
  [13, 'Jonah Coleman', 'DEN', '10 carries and 4 targets for 18.2 last week and Buffalo allows the 11th-most RB points, though he played 46% of the snaps in each of his last two games', 'flex'],
  [14, 'Javonte Williams', 'DAL', '15 carries on 91% of the snaps last week, 17.3 a game on 17.6 carries; Dallas is implied for 25.5, though he scored 9.8 last week and Jacksonville allows the fewest RB points', 'flex'],
  [15, 'Sean Tucker', 'TB', '21 carries on 59% of the snaps for 21.3 last week with Bucky Irving out, and Irving is doubtful in our data; Atlanta allows the 4th-most RB points', 'flex'],
  [16, 'Rhamondre Stevenson', 'NE', '23 carries and 7 targets on 89% of the snaps for 16.4 last week; the Jets allow the 10th-most RB points, though he was limited Wednesday (knee)', 'flex'],
  [17, 'Chase Brown', 'CIN', 'If active. Limited on the week\'s first practice report (ankle) and questionable in our data; he said he has a good shot at playing Saturday, though NFL Network reported Tuesday that his status is in real doubt; Cincinnati is implied for 30.5, the highest on the slate, and he had 13 carries on 71% of the snaps for 11.1 last week', 'flex'],
  [18, 'Blake Corum', 'LAR', '27 carries on 81% of the snaps for 23.4 last week, though Seattle allows the 4th-fewest RB points and the Rams are implied for 18.5 on Friday', 'flex'],
  [19, 'Derrick Henry', 'BAL', '10 carries on 52% of the snaps for 13.4 last week, 15.1 a game on 17.4 carries; Baltimore is implied for 22.25, though Cleveland allows the 12th-fewest RB points', 'flex'],
  [20, 'Travis Etienne Jr.', 'NO', 'Arizona allows the 9th-most RB points and New Orleans is implied for 25.5; 13 carries and 4 targets for 14.4 last week, though on 43% of the snaps', 'flex'],
  [21, 'Omarion Hampton', 'LAC', 'Miami allows the 7th-most RB points and the Chargers are implied for 23.0; 12 carries and 5 targets on 80% of the snaps last week, though for 8.6', 'flex'],
  [22, 'Braelon Allen', 'NYJ', '24 carries on 61% of the snaps for 20.6 last week, and 16 carries to Breece Hall\'s 11 the game before; New England allows the 14th-most RB points', 'flex'],
  [23, 'Emanuel Wilson', 'SEA', 'In line to lead Seattle\'s backfield Friday with Charbonnet unlikely to play and Jadarian Price on IR; 9 carries and 4 targets on 45% of the snaps for 11.6 last week, though the Rams allow the 2nd-fewest RB points', 'flex'],
  [24, 'Tyler Allgeier', 'ARI', 'New Orleans allows the most RB points; 21, 29 and 14 carries his last three games with James Conner on IR, though for 6.4 last week, and Jeremiyah Love is expected back from IR; RB24', 'flex'],
  [25, 'Cam Skattebo', 'NYG', '18 carries on 59% of the snaps for 19.2 last week, but 5.8, 7.3 and 6.2 his three games before, and Detroit allows the 13th-fewest RB points; RB25', 'sit'],
  [26, 'Aaron Jones Sr.', 'MIN', '8 carries and 5 targets on 61% of the snaps for 9.3 last week; limited Wednesday (knee), and Washington allows the 7th-fewest RB points; RB26', 'sit'],
  [27, 'Jaylen Warren', 'PIT', 'Carolina allows the 3rd-most RB points, but 5.6, 11.7, 9.4 and 4.9 his last four games, and Will Howard makes his first NFL start; RB27', 'sit'],
];

const WR_ROWS = [
  [1, 'Jaxon Smith-Njigba', 'SEA', '25.4 a game on a 37% target share, with 8 targets for 17.5 last week; Seattle is implied for 22.0 on Friday, though the Rams allow the 5th-fewest WR points', 'start'],
  [2, 'Ja\'Marr Chase', 'CIN', '16 targets for 27.1 last week, 30% target share; Cincinnati is implied for 30.5 on Saturday, the highest on the slate', 'start'],
  [3, 'Justin Jefferson', 'MIN', '10 targets on 99% of the snaps for 19.4 last week, 32% target share; Washington allows the 8th-most WR points, and Minnesota is implied for 24.75 on Saturday', 'start'],
  [4, 'CeeDee Lamb', 'DAL', '21.3 a game on a 32% target share; Jacksonville allows the 9th-most WR points in a 54.5 total, the highest total on the slate, though he had 4 targets for 4.1 last week', 'start'],
  [5, 'Chris Olave', 'NO', '1.9, 27.6 and 19.4 in Spencer Rattler\'s three starts, 28% target share; New Orleans is implied for 25.5, though Arizona allows the 14th-fewest WR points', 'start'],
  [6, 'Tee Higgins', 'CIN', '8 targets on 79% of the snaps for 21.6 last week, 17.7 a game; Cincinnati is implied for 30.5, the highest on the slate', 'start'],
  [7, 'Amon-Ra St. Brown', 'DET', 'If active. His coach said Tuesday his availability for Monday is uncertain (ribs); 3 targets on 42% of the snaps last week, 18.8 a game on a 29% target share, and Detroit is implied for 28.25', 'start'],
  [8, 'Tetairoa McMillan', 'CAR', '22.4, 18.1 and 34.1 his last three games, 25% target share, though Pittsburgh allows the 7th-fewest WR points', 'start'],
  [9, 'Christian Watson', 'GB', '11 targets in each of his last two games, for 16.8 and 17.6; Chicago allows the 13th-most WR points, though he was limited Wednesday (quadriceps) and 20 mph wind is forecast on Friday', 'start'],
  [10, 'Malik Nabers', 'NYG', 'Detroit allows the 6th-most WR points; 8 targets for 21.4 last week, 29% target share', 'start'],
  [11, 'George Pickens', 'DAL', '11 targets on 74% of the snaps for 14.0 last week, 15.6 a game; Jacksonville allows the 9th-most WR points in a 54.5 total, the highest total on the slate', 'start'],
  [12, 'Nico Collins', 'HOU', 'Philadelphia allows the 2nd-most WR points; 14.6 a game, with 7 targets on 82% of the snaps for 8.7 last week, though rain is forecast Thursday in a 35.5 total, the lowest on the slate', 'start'],
  [13, 'Garrett Wilson', 'NYJ', '8 targets for 17.7 last week, 28% target share; New England allows the 7th-most WR points', 'start'],
  [14, 'Pat Bryant', 'DEN', '31.5, 17.9 and 21.4 his last three games, with 9 targets on 70% of the snaps last week; Buffalo allows the 14th-most WR points, and Denver is implied for 24.75 on Friday', 'start'],
  [15, 'Khalil Shakir', 'BUF', '20.0, 21.3 and 25.0 his last three games; Buffalo is implied for 27.75 on Friday, though he played 57% of the snaps last week and Denver allows the 4th-fewest WR points', 'start'],
  [16, 'Zay Flowers', 'BAL', '10 targets on 89% of the snaps for 10.4 last week, 29% target share, though Cleveland allows the 8th-fewest WR points', 'flex'],
  [17, 'Matthew Golden', 'GB', '25.6 and 25.4 before 5 targets for 8.4 last week, 26% target share; Chicago allows the 13th-most WR points, though 20 mph wind is forecast on Friday', 'flex'],
  [18, 'Rome Odunze', 'CHI', '6 targets on 96% of the snaps for 15.2 last week; Green Bay allows the 12th-most WR points and Chicago is implied for 26.0, though 20 mph wind is forecast on Friday', 'flex'],
  [19, 'Parker Washington', 'JAX', '8 targets for 8.3 last week in his first game since Week 11, with Quinn Ewers at quarterback; full practice Wednesday (shoulder), Dallas allows the 4th-most WR points, and Jacksonville is implied for 29.0', 'flex'],
  [20, 'Jameson Williams', 'DET', '8 targets on 79% of the snaps for 13.8 last week, and 10 targets for 31.5 the game before; Detroit is implied for 28.25 on Monday', 'flex'],
  [21, 'Luther Burden III', 'CHI', '8 targets for 21.2 last week, 13.7 a game; Green Bay allows the 12th-most WR points, though he played 63% of the snaps', 'flex'],
  [22, 'DJ Moore', 'BUF', '20.0 and 29.3 his last two games on 8 targets each, though he played 56% of the snaps last week and Denver allows the 4th-fewest WR points', 'flex'],
  [23, 'Drake London', 'ATL', 'If active. Limited Wednesday and in the concussion protocol after 1 target on 28% of the snaps last week; 22.8 and 26.6 the two games before, though Tampa Bay allows the 11th-fewest WR points', 'flex'],
  [24, 'Carnell Tate', 'TEN', 'If active. Did not practice Wednesday (ankle) after 3 targets on 24% of the snaps last week, and his coach called him iffy for Sunday; 22.1, 30.7 and 23.2 the three games before, and the Raiders allow the 5th-most WR points', 'flex'],
  [25, 'Jakobi Meyers', 'JAX', '15 and 12 targets for 17.3 and 23.8 in Weeks 13 and 14 with Parker Washington out, then 5 targets for 0.0 last week with Washington back and Quinn Ewers at quarterback; Trevor Lawrence is in line to return, and Dallas allows the 4th-most WR points', 'flex'],
  [26, 'Harrison Wallace III', 'ARI', '10 targets in each of his last two games, for 21.4 and 19.4, with Michael Wilson on IR, though New Orleans allows the 9th-fewest WR points and Carson Beck starts at quarterback', 'flex'],
  [27, 'DK Metcalf', 'PIT', 'Carolina allows the 3rd-most WR points; 7 targets on 90% of the snaps for 12.7 last week, and 12.6, 9.9 and 12.1 the three games before, though Will Howard makes his first NFL start', 'flex'],
  [28, 'Jordan Addison', 'MIN', '9 targets on 89% of the snaps for 23.6 last week; Washington allows the 8th-most WR points, though 6.1 and 10.0 his two games before', 'flex'],
  [29, 'Ladd McConkey', 'LAC', '17.2 and 18.0 before 4 targets for 4.3 last week, on 86% of the snaps; the Chargers are implied for 23.0, though Miami allows the 10th-fewest WR points', 'flex'],
  [30, 'Tre Tucker', 'LV', 'Tennessee allows the most WR points and Las Vegas is implied for 27.25, though he had 2 targets on 57% of the snaps last week and has a 16% target share; WR30', 'flex'],
  [31, 'DeVonta Smith', 'PHI', '7 targets on 95% of the snaps for 19.9 last week, 34% target share, but Tanner McKee starts Thursday with Joe Milton III on IR, and Philadelphia is implied for 14.25, the lowest on the slate; WR31', 'sit'],
  [32, 'KC Concepcion', 'CLE', '3 targets on 75% of the snaps for 5.6 last week; limited Wednesday (knee), and Cleveland is implied for 19.25; WR32', 'sit'],
  [33, 'Emeka Egbuka', 'TB', '20.4, 10.7, 8.9 and 4.1 his last four games, with 3 targets last week; WR33', 'sit'],
];

const TE_ROWS = [
  [1, 'Trey McBride', 'ARI', '11 targets on 93% of the snaps last week, 16.5 a game on a 29% target share; New Orleans allows the 10th-most TE points, though Carson Beck starts at quarterback', 'start'],
  [2, 'Brock Bowers', 'LV', '10 targets on 83% of the snaps for 20.0 last week, 17.8 a game; Las Vegas is implied for 27.25, though he was limited Wednesday (ankle) and Tennessee allows the 12th-fewest TE points', 'start'],
  [3, 'George Kittle', 'SF', 'Kansas City allows the 5th-most TE points; 14.3 a game on a 22% target share, and Deebo Samuel Sr. and Mike Evans did not practice Wednesday', 'start'],
  [4, 'Harold Fannin Jr.', 'CLE', '7 targets in each of his last two games, for 16.5 and 18.4; Baltimore allows the 9th-most TE points', 'start'],
  [5, 'Travis Kelce', 'KC', '8 targets on 82% of the snaps for 11.2 last week, 13.0 a game; San Francisco allows the 11th-most TE points', 'start'],
  [6, 'T.J. Hockenson', 'MIN', 'Washington allows the 2nd-most TE points; 8 targets on 80% of the snaps for 15.2 last week, and a full practice Wednesday (chest)', 'start'],
  [7, 'Isaiah Likely', 'NYG', 'Detroit allows the most TE points; 11 and 12 targets for 18.7 and 19.6 before 5 targets for 4.0 last week, 26% target share', 'start'],
  [8, 'Tyler Warren', 'IND', '10 targets on 87% of the snaps for 12.5 last week, 24% target share; Cincinnati allows the 8th-most TE points', 'start'],
  [9, 'Kyle Pitts Sr.', 'ATL', '8 targets for 17.7 last week and Tampa Bay allows the 7th-most TE points, though he was limited Wednesday (foot), played 60% of the snaps, and Daniel Jones makes his first start for Atlanta', 'start'],
  [10, 'Juwan Johnson', 'NO', 'Arizona allows the 3rd-most TE points and New Orleans is implied for 25.5; 8 and 10 targets his last two games, for 13.0 and 11.5', 'start'],
  [11, 'Tommy Tremble', 'CAR', '7 targets in each of his last two games, for 25.7 and 17.0, and Darren Waller did not practice Wednesday (knee), though Pittsburgh allows the 7th-fewest TE points; TE11', 'start'],
  [12, 'Gunnar Helm', 'TEN', '10 and 7 targets his last two games, for 14.3 and 15.6; the Raiders allow the 6th-most TE points, and Tennessee is implied for 24.25; TE12', 'start'],
  [13, 'Sam LaPorta', 'DET', '8 targets on 96% of the snaps last week and Detroit is implied for 28.25, but 5.3, 5.8 and 6.3 his last three games; TE13', 'sit'],
  [14, 'Dalton Kincaid', 'BUF', 'Denver allows the 4th-most TE points and Buffalo is implied for 27.75, but 4 targets for 1.6 last week on 57% of the snaps; TE14', 'sit'],
];

const DST_ROWS = [
  [1, 'Minnesota Vikings', 'MIN', 'Washington is implied for 17.75 on Saturday, the second-lowest on the slate; 12.9 a game, though 5 last week', 'start'],
  [2, 'Houston Texans', 'HOU', 'Philadelphia is implied for 14.25, the lowest on the slate, with Tanner McKee starting Thursday and rain forecast, though 7.9 a game', 'start'],
  [3, 'Seattle Seahawks', 'SEA', 'The Rams are implied for 18.5 on Friday with Puka Nacua on IR and Davante Adams ruled out; 12.1 a game, though 7 last week', 'start'],
  [4, 'Tampa Bay Buccaneers', 'TB', 'Atlanta is implied for 19.75 with Daniel Jones making his first start for the Falcons; 9.9 a game, though 6 last week', 'start'],
  [5, 'Baltimore Ravens', 'BAL', 'Cleveland is implied for 19.25 with Shedeur Sanders at quarterback; 13 last week, though 6.6 a game', 'start'],
  [6, 'Los Angeles Chargers', 'LAC', 'Miami is implied for 18.5; 12 last week, though 5.9 a game', 'start'],
  [7, 'New York Jets', 'NYJ', 'New England is implied for 19.25 with Tommy DeVito at quarterback and Drake Maye out; 11 last week, 7.6 a game', 'start'],
  [8, 'San Francisco 49ers', 'SF', '10.6 a game; Kansas City is implied for 22.25, and Patrick Mahomes has scored 7.2, 13.2, 13.9 and 6.5 his last four games', 'start'],
];

const RULINGS = [
  [
    'C1',
    [
      ['Josh Allen', 'QB', 'BUF', 'START', '35.1 and 32.5 his last two games, 23.4 a game on 7.0 carries; Buffalo is implied for 27.75 on Friday in a 52.5 total, though Denver allows the 15th-fewest QB points.'],
    ],
  ],
  [
    'C2',
    [
      ['Joe Burrow', 'QB', 'CIN', 'START', 'Cincinnati is implied for 30.5 on Saturday, the highest on the slate; 22.3 a game, though 10.2, 14.7 and 16.2 his last three games, and he was limited Wednesday (ribs).'],
    ],
  ],
  [
    'C3',
    [
      ['Jordan Love', 'QB', 'GB', 'START', '23.8, 29.3 and 27.3 his last three games; Chicago allows the 11th-most QB points, though Green Bay is implied for 22.5 and 20 mph wind is forecast on Friday.'],
    ],
  ],
  [
    'C4',
    [
      ['Caleb Williams', 'QB', 'CHI', 'START', '32.5 last week, 20.1 a game; Chicago is implied for 26.0 on Friday, though Green Bay allows the 7th-fewest QB points and 20 mph wind is forecast.'],
    ],
  ],
  [
    'C5',
    [
      ['Brock Purdy', 'QB', 'SF', 'START', '29.3, 19.5 and 22.6 his last three games, 22.8 a game; San Francisco is implied for 25.25, though Kansas City allows the 3rd-fewest QB points.'],
    ],
  ],
  [
    'C6',
    [
      ['Dak Prescott', 'QB', 'DAL', 'START', '28.0 on 7 carries last week, 21.4 a game; Dallas is implied for 25.5 in a 54.5 total, the highest total on the slate, though Jacksonville allows the 8th-fewest QB points.'],
    ],
  ],
  [
    'C7',
    [
      ['Cam Ward', 'QB', 'TEN', 'START', '24.4, 26.1, 21.5 and 18.8 his last four games; the Raiders are tied for the 2nd-most QB points allowed, and Tennessee is implied for 24.25, though Carnell Tate did not practice Wednesday (ankle).'],
    ],
  ],
  [
    'C8',
    [
      ['Trevor Lawrence', 'QB', 'JAX', 'START if active', 'Full practice Wednesday but still in the concussion protocol, his coach said, after not playing in Week 15; Jacksonville is implied for 29.0 in a 54.5 total, the highest total on the slate, and Dallas allows the 4th-most QB points.'],
      ['Quinn Ewers', 'QB', 'JAX', 'SIT', '1.9 on 100% of the snaps last week with Lawrence out; limited Wednesday (hip), and the starter only if Lawrence is not cleared.'],
    ],
  ],
  [
    'C9',
    [
      ['Fernando Mendoza', 'QB', 'LV', 'START', 'Tennessee allows the most QB points and Las Vegas is implied for 27.25; 28.0 last week, though 10.3 on 79% of the snaps the game before and 14.9 a game.'],
    ],
  ],
  [
    'C10',
    [
      ['Bryce Young', 'QB', 'CAR', 'START', '20.2, 20.2, 28.2 and 30.5 his last four games; full practice Wednesday (foot), though Pittsburgh allows the 2nd-fewest QB points; QB10.'],
    ],
  ],
  [
    'C11',
    [
      ['Jared Goff', 'QB', 'DET', 'START', 'Detroit is implied for 28.25 on Monday and the Giants allow the 7th-most QB points; 25.8 two games ago, though 6.6 last week, and Amon-Ra St. Brown\'s status is uncertain (ribs); QB11.'],
    ],
  ],
  [
    'C12',
    [
      ['Justin Herbert', 'QB', 'LAC', 'START', '32.6 on 9 carries and 22.4 his last two games; Miami allows the 14th-most QB points and the Chargers are implied for 23.0, though showers and thunderstorms are likely; QB12.'],
    ],
  ],
  [
    'C13',
    [
      ['Bo Nix', 'QB', 'DEN', 'SIT', '22.4, 17.2 and 21.0 his last three games and Denver is implied for 24.75 on Friday, but Buffalo allows the 13th-fewest QB points and he averages 14.6 a game; QB13.'],
    ],
  ],
  [
    'C14',
    [
      ['Anthony Richardson Sr.', 'QB', 'IND', 'SIT', '17.4, 26.5 and 16.4 in the three games he played every snap, on 13, 9 and 8 carries, and Cincinnati allows the 10th-most QB points, but Indianapolis is a 7.5-point underdog on Saturday; QB14.'],
    ],
  ],
  [
    'C15',
    [
      ['Kirk Cousins', 'QB', 'MIN', 'SIT', 'Washington allows the 9th-most QB points and Minnesota is implied for 24.75, but 9.2, 21.7, 4.5 and 18.8 his last four games.'],
    ],
  ],
  [
    'C16',
    [
      ['Spencer Rattler', 'QB', 'NO', 'SIT', 'The starter with Tyler Shough ruled out; Arizona allows the 6th-most QB points and New Orleans is implied for 25.5, but 13.1 and 13.8 in the games either side of 30.9.'],
    ],
  ],
  [
    'C17',
    [
      ['C.J. Stroud', 'QB', 'HOU', 'SIT', 'Philadelphia allows the 5th-most QB points, but 11.8, 13.3 and 8.9 his last three games, and Thursday\'s 35.5 total is the lowest on the slate with rain forecast.'],
    ],
  ],
  [
    'C18',
    [
      ['Patrick Mahomes', 'QB', 'KC', 'SIT', '7.2, 13.2, 13.9 and 6.5 his last four games; full practice Wednesday (knee), and San Francisco allows the 12th-fewest QB points.'],
    ],
  ],
  [
    'C19',
    [
      ['Baker Mayfield', 'QB', 'TB', 'SIT', '3.9 last week after 28.2 the game before, 12.4 a game, though Atlanta allows the 13th-most QB points.'],
    ],
  ],
  [
    'C20',
    [
      ['Sam Darnold', 'QB', 'SEA', 'SIT', '16.7 last week, 14.5 a game; the Rams allow the 9th-fewest QB points, and Seattle is implied for 22.0 on Friday.'],
    ],
  ],
  [
    'C21',
    [
      ['Jayden Daniels', 'QB', 'WAS', 'SIT', '14.7 and 13.8 his last two games; Minnesota allows the fewest QB points, and Washington is implied for 17.75.'],
    ],
  ],
  [
    'C22',
    [
      ['Matthew Stafford', 'QB', 'LAR', 'SIT', '15.0 last week after 3.6, 10.2 and 5.0, with Puka Nacua on IR and Davante Adams ruled out for Friday; Seattle allows the 4th-fewest QB points.'],
    ],
  ],
  [
    'C23',
    [
      ['J.J. McCarthy', 'QB', 'NYG', 'SIT', 'Detroit is tied for the 2nd-most QB points allowed, but 12.6, 14.0, 12.1 and 8.5 his last four games.'],
    ],
  ],
  [
    'C24',
    [
      ['Geno Smith', 'QB', 'NYJ', 'SIT', '13.5, 13.4 and 12.3 his last three games, 13.9 a game; New England allows the 11th-fewest QB points.'],
    ],
  ],
  [
    'C25',
    [
      ['Jacoby Brissett', 'QB', 'BAL', 'SIT', 'The starter with Lamar Jackson on IR; 5.3 last week, and Cleveland allows the 6th-fewest QB points.'],
    ],
  ],
  [
    'C26',
    [
      ['Shedeur Sanders', 'QB', 'CLE', 'SIT', 'The starter with Deshaun Watson on IR; 4.5 on 8 carries last week, and Cleveland is implied for 19.25, though Baltimore allows the 8th-most QB points.'],
    ],
  ],
  [
    'C27',
    [
      ['Malik Willis', 'QB', 'MIA', 'SIT', 'Confirmed as the starter; 12.2 on 100% of the snaps last week in his first game since Week 9 and a full practice Wednesday (groin), but Miami is implied for 18.5.'],
      ['Kyle McCord', 'QB', 'MIA', 'SIT', 'Second on the depth chart with Willis back.'],
    ],
  ],
  [
    'C28',
    [
      ['Tommy DeVito', 'QB', 'NE', 'SIT', 'The starter with Drake Maye out; limited Wednesday (chest) and questionable in our data; 16.4 last week, though 2.8 the game before.'],
    ],
  ],
  [
    'C29',
    [
      ['Tanner McKee', 'QB', 'PHI', 'SIT', 'Named the starter for Thursday with Joe Milton III and Jalen Hurts on IR; 1.9 and 0.8 in relief his last two games, and Philadelphia is implied for 14.25, the lowest on the slate.'],
    ],
  ],
  [
    'C30',
    [
      ['Carson Beck', 'QB', 'ARI', 'SIT', 'Named the starter with Gardner Minshew II on IR and Kedon Slovis day-to-day (abdomen); 12.5 on 46% of the snaps last week, and Arizona is implied for 19.0.'],
    ],
  ],
  [
    'C31',
    [
      ['Will Howard', 'QB', 'PIT', 'SIT', 'Makes his first NFL start Sunday with Mason Rudolph out (hamstring); Carolina allows the 15th-most QB points, though Pittsburgh is implied for 19.75.'],
    ],
  ],
  [
    'C32',
    [
      ['Daniel Jones', 'QB', 'ATL', 'SIT', 'Named the starter for Sunday, Atlanta\'s fourth starting quarterback this season; he has not played since Week 11, and Atlanta is implied for 19.75.'],
      ['Andy Dalton', 'QB', 'ATL', 'SIT', 'Moved to the backup role this week after 18.0 and 24.3 his last two games.'],
    ],
  ],
  [
    'C33',
    [
      ['Drake Maye', 'QB', 'NE', 'OUT', 'Out for Sunday and did not practice Wednesday (fibula); the engine still projects 17.9.'],
    ],
  ],
  [
    'C34',
    [
      ['Tyler Shough', 'QB', 'NO', 'OUT', 'Ruled out for Week 16, his coach said Monday (shoulder); the engine still projects 17.8.'],
    ],
  ],
  [
    'C35',
    [
      ['Jaxson Dart', 'QB', 'NYG', 'OUT', 'On IR (knee); the engine still projects 16.9.'],
    ],
  ],
  [
    'C36',
    [
      ['Deshaun Watson', 'QB', 'CLE', 'OUT', 'On IR after knee surgery; the engine still projects 16.8.'],
    ],
  ],
  [
    'C37',
    [
      ['Jalen Hurts', 'QB', 'PHI', 'OUT', 'On IR; the engine still projects 15.1.'],
    ],
  ],
  [
    'C38',
    [
      ['Lamar Jackson', 'QB', 'BAL', 'OUT', 'On IR (thumb); the engine still projects 13.0.'],
    ],
  ],
  [
    'C39',
    [
      ['Joe Milton III', 'QB', 'PHI', 'OUT', 'Placed on IR Wednesday (ankle); the engine still projects 11.4.'],
    ],
  ],
  [
    'C40',
    [
      ['Michael Penix Jr.', 'QB', 'ATL', 'OUT', 'On IR with a shoulder sprain; the engine still projects 10.4.'],
    ],
  ],
  [
    'C41',
    [
      ['Mason Rudolph', 'QB', 'PIT', 'OUT', 'Listed as out in our data and did not practice Wednesday (hamstring); the engine still projects 8.7.'],
    ],
  ],
  [
    'C42',
    [
      ['Jahmyr Gibbs', 'RB', 'DET', 'START', '26 carries on 86% of the snaps for 30.2 last week, 29.5 a game on 22.0 carries; Detroit is implied for 28.25 on Monday, though the Giants allow the 11th-fewest RB points.'],
      ['Isiah Pacheco', 'RB', 'DET', 'SIT', 'His coach said Tuesday he is uncertain to be available (ankle); 15 carries on 42% of the snaps in Week 14, his only game this season.'],
    ],
  ],
  [
    'C43',
    [
      ['Chuba Hubbard', 'RB', 'CAR', 'START', '44.0, 13.2, 39.5 and 26.0 his last four games, 23.5 a game on 19.6 carries; Wednesday was a rest day, and Pittsburgh allows the 16th-fewest RB points.'],
    ],
  ],
  [
    'C44',
    [
      ['Christian McCaffrey', 'RB', 'SF', 'START', '15 carries and 7 targets for 28.2 last week, 22.4 a game on an 18% target share; Wednesday was a rest day, though Kansas City allows the 5th-fewest RB points.'],
    ],
  ],
  [
    'C45',
    [
      ['James Cook III', 'RB', 'BUF', 'START', '20 carries on 64% of the snaps last week, 18.5 a game on 20.7 carries; Buffalo is implied for 27.75 on Friday, and Denver allows the 12th-most RB points.'],
    ],
  ],
  [
    'C46',
    [
      ['Kenneth Walker III', 'RB', 'KC', 'START', '25 carries on 79% of the snaps for 24.8 last week, 22.8 a game on 20.3 carries, though San Francisco allows the 3rd-fewest RB points.'],
      ['Emmett Johnson', 'RB', 'KC', 'SIT', '4 carries on 21% of the snaps last week.'],
    ],
  ],
  [
    'C47',
    [
      ['Tony Pollard', 'RB', 'TEN', 'START', '25 carries on 93% of the snaps for 17.8 last week, with Tyjae Spears on IR; the Raiders allow the 8th-most RB points, and Tennessee is implied for 24.25.'],
    ],
  ],
  [
    'C48',
    [
      ['Ashton Jeanty', 'RB', 'LV', 'START', '14 carries and 5 targets on 73% of the snaps for 22.5 last week, 16.2 a game on a 19% target share; Las Vegas is implied for 27.25, and Tennessee allows the 13th-most RB points.'],
    ],
  ],
  [
    'C49',
    [
      ['Jonathan Taylor', 'RB', 'IND', 'START', '17.0 a game on 17.9 carries, with 31 carries for 23.5 two games ago; Indianapolis is implied for 23.0 on Saturday, though he had 11 carries for 9.6 last week and Cincinnati allows the 10th-fewest RB points.'],
    ],
  ],
  [
    'C50',
    [
      ['Bijan Robinson', 'RB', 'ATL', 'START if active', 'Did not practice Wednesday (knee) and is day-to-day, his coach said; 23 carries on 55% of the snaps last week, 18.9 a game on a 16% target share, though Tampa Bay allows the 9th-fewest RB points.'],
      ['Brian Robinson Jr.', 'RB', 'ATL', 'SIT', '11 carries on 27% of the snaps last week; a flex only if Bijan Robinson sits.'],
    ],
  ],
  [
    'C51',
    [
      ['Bhayshul Tuten', 'RB', 'JAX', 'START', 'Dallas allows the 2nd-most RB points and Jacksonville is implied for 29.0; 20 and 21 carries his last two games, for 13.9 each, though he was limited Wednesday (ankle) and played 49% of the snaps last week.'],
      ['J.K. Dobbins', 'RB', 'JAX', 'SIT', '14 carries on 32% of the snaps last week, for 6.6.'],
    ],
  ],
  [
    'C52',
    [
      ['Josh Jacobs', 'RB', 'GB', 'START', '22 carries on 60% of the snaps for 17.5 last week and 19 carries for 18.1 the game before; limited Wednesday (finger and illness), and Chicago allows the 15th-most RB points.'],
      ['Chris Brooks', 'RB', 'GB', 'SIT', '5 carries on 33% of the snaps for 14.4 last week, but 4.6 and 4.8 his two games before.'],
    ],
  ],
  [
    'C53',
    [
      ['D\'Andre Swift', 'RB', 'CHI', 'START', 'Green Bay allows the 6th-most RB points and Chicago is implied for 26.0 on Friday; 9 carries and 4 targets on 62% of the snaps for 16.5 last week, 16.5 a game.'],
      ['Kyle Monangai', 'RB', 'CHI', 'SIT', '9 carries on 38% of the snaps for 12.9 last week with Swift back.'],
    ],
  ],
  [
    'C54',
    [
      ['Jonah Coleman', 'RB', 'DEN', 'FLEX', '10 carries and 4 targets for 18.2 last week and Buffalo allows the 11th-most RB points, though he played 46% of the snaps in each of his last two games.'],
      ['RJ Harvey', 'RB', 'DEN', 'SIT', '6 carries and 6 targets on 48% of the snaps for 11.7 last week.'],
    ],
  ],
  [
    'C55',
    [
      ['Javonte Williams', 'RB', 'DAL', 'FLEX', '15 carries on 91% of the snaps last week, 17.3 a game on 17.6 carries; Dallas is implied for 25.5, though he scored 9.8 last week and Jacksonville allows the fewest RB points.'],
    ],
  ],
  [
    'C56',
    [
      ['Sean Tucker', 'RB', 'TB', 'FLEX', '21 carries on 59% of the snaps for 21.3 last week with Bucky Irving out, and Irving is doubtful in our data; Atlanta allows the 4th-most RB points.'],
      ['Bucky Irving', 'RB', 'TB', 'SIT', 'Doubtful in our data and not at Wednesday\'s practice (ankle and a personal matter) after not playing in Week 15.'],
    ],
  ],
  [
    'C57',
    [
      ['Rhamondre Stevenson', 'RB', 'NE', 'FLEX', '23 carries and 7 targets on 89% of the snaps for 16.4 last week; the Jets allow the 10th-most RB points, though he was limited Wednesday (knee).'],
    ],
  ],
  [
    'C58',
    [
      ['Chase Brown', 'RB', 'CIN', 'FLEX if active', 'Limited on the week\'s first practice report (ankle) and questionable in our data; he said he has a good shot at playing Saturday, though NFL Network reported Tuesday that his status is in real doubt; Cincinnati is implied for 30.5, the highest on the slate, and he had 13 carries on 71% of the snaps for 11.1 last week.'],
      ['Samaje Perine', 'RB', 'CIN', 'SIT', '3 carries on 30% of the snaps last week; limited on the week\'s first practice report (hip).'],
    ],
  ],
  [
    'C59',
    [
      ['Blake Corum', 'RB', 'LAR', 'FLEX', '27 carries on 81% of the snaps for 23.4 last week, though Seattle allows the 4th-fewest RB points and the Rams are implied for 18.5 on Friday.'],
      ['Kyren Williams', 'RB', 'LAR', 'SIT', '6 carries and 4 targets on 42% of the snaps for 13.9 last week, after 2.5 and 3.5.'],
    ],
  ],
  [
    'C60',
    [
      ['Derrick Henry', 'RB', 'BAL', 'FLEX', '10 carries on 52% of the snaps for 13.4 last week, 15.1 a game on 17.4 carries; Baltimore is implied for 22.25, though Cleveland allows the 12th-fewest RB points.'],
      ['Justice Hill', 'RB', 'BAL', 'SIT', '7 carries and 7 targets on 47% of the snaps for 13.0 last week, but 4.4 carries a game.'],
    ],
  ],
  [
    'C61',
    [
      ['Travis Etienne Jr.', 'RB', 'NO', 'FLEX', 'Arizona allows the 9th-most RB points and New Orleans is implied for 25.5; 13 carries and 4 targets for 14.4 last week, though on 43% of the snaps.'],
      ['Audric Estime', 'RB', 'NO', 'SIT', '5 carries on 35% of the snaps for 21.3 last week, after 0.8 the game before.'],
      ['Alvin Kamara', 'RB', 'NO', 'SIT', '4 carries on 22% of the snaps last week.'],
    ],
  ],
  [
    'C62',
    [
      ['Omarion Hampton', 'RB', 'LAC', 'FLEX', 'Miami allows the 7th-most RB points and the Chargers are implied for 23.0; 12 carries and 5 targets on 80% of the snaps last week, though for 8.6.'],
      ['Kimani Vidal', 'RB', 'LAC', 'SIT', 'Limited Wednesday (knee) and has not played since Week 12.'],
    ],
  ],
  [
    'C63',
    [
      ['Braelon Allen', 'RB', 'NYJ', 'FLEX', '24 carries on 61% of the snaps for 20.6 last week, and 16 carries to Breece Hall\'s 11 the game before; New England allows the 14th-most RB points.'],
      ['Breece Hall', 'RB', 'NYJ', 'SIT', '13 carries on 39% of the snaps for 5.9 last week.'],
    ],
  ],
  [
    'C64',
    [
      ['Tyler Allgeier', 'RB', 'ARI', 'FLEX', 'New Orleans allows the most RB points; 21, 29 and 14 carries his last three games with James Conner on IR, though for 6.4 last week, and Jeremiyah Love is expected back from IR; RB24.'],
      ['Jeremiyah Love', 'RB', 'ARI', 'SIT', 'Limited Wednesday (ankle) and still on IR, though his coach expects him to be activated Thursday; he has not played since Week 8.'],
    ],
  ],
  [
    'C65',
    [
      ['Cam Skattebo', 'RB', 'NYG', 'SIT', '18 carries on 59% of the snaps for 19.2 last week, but 5.8, 7.3 and 6.2 his three games before, and Detroit allows the 13th-fewest RB points; RB25.'],
      ['Tyrone Tracy Jr.', 'RB', 'NYG', 'SIT', '12 carries on 41% of the snaps for 13.1 last week, but 2.2 the game before.'],
    ],
  ],
  [
    'C66',
    [
      ['Aaron Jones Sr.', 'RB', 'MIN', 'SIT', '8 carries and 5 targets on 61% of the snaps for 9.3 last week; limited Wednesday (knee), and Washington allows the 7th-fewest RB points; RB26.'],
      ['Jordan Mason', 'RB', 'MIN', 'SIT', '8 carries on 25% of the snaps last week.'],
    ],
  ],
  [
    'C67',
    [
      ['Jaylen Warren', 'RB', 'PIT', 'SIT', 'Carolina allows the 3rd-most RB points, but 5.6, 11.7, 9.4 and 4.9 his last four games, and Will Howard makes his first NFL start; RB27.'],
      ['Rico Dowdle', 'RB', 'PIT', 'SIT', '12 carries on 43% of the snaps last week.'],
    ],
  ],
  [
    'C68',
    [
      ['Zach Charbonnet', 'RB', 'SEA', 'SIT', 'Unlikely to play Friday, per ESPN, after no practice Wednesday in the concussion protocol; 15 carries on 48% of the snaps for 7.7 last week, and the Rams allow the 2nd-fewest RB points.'],
      ['Emanuel Wilson', 'RB', 'SEA', 'FLEX', 'In line to lead Seattle\'s backfield Friday with Charbonnet unlikely to play and Jadarian Price on IR; 9 carries and 4 targets on 45% of the snaps for 11.6 last week, though the Rams allow the 2nd-fewest RB points.'],
    ],
  ],
  [
    'C69',
    [
      ['Quinshon Judkins', 'RB', 'CLE', 'SIT', 'Full practice Wednesday (concussion), but he has not played since Week 13, and Baltimore allows the 8th-fewest RB points.'],
      ['Raheim Sanders', 'RB', 'CLE', 'SIT', '11 carries on 45% of the snaps for 12.2 last week with Judkins out.'],
      ['Dylan Sampson', 'RB', 'CLE', 'SIT', '9 carries on 55% of the snaps for 8.2 last week with Judkins out.'],
    ],
  ],
  [
    'C70',
    [
      ['Jacory Croskey-Merritt', 'RB', 'WAS', 'SIT', '12 carries for 1.4 last week; Minnesota allows the 6th-fewest RB points, and Washington is implied for 17.75.'],
    ],
  ],
  [
    'C71',
    [
      ['Woody Marks', 'RB', 'HOU', 'SIT', '4 carries and 5 targets on 57% of the snaps for 4.6 last week, with David Montgomery on IR; Philadelphia allows the 15th-fewest RB points.'],
    ],
  ],
  [
    'C72',
    [
      ['Tank Bigsby', 'RB', 'PHI', 'SIT', 'Saquon Barkley is on IR and Will Shipley is ruled out for Thursday, but he had 4 carries on 24% of the snaps last week, and Philadelphia is implied for 14.25, the lowest on the slate.'],
      ['AJ Dillon', 'RB', 'PHI', 'SIT', 'Signed from the practice squad Wednesday; he has not played since Week 13.'],
    ],
  ],
  [
    'C73',
    [
      ['Ollie Gordon II', 'RB', 'MIA', 'SIT', 'Limited Wednesday (ankle) and has not played since Week 13; Miami is implied for 18.5.'],
      ['Jaylen Wright', 'RB', 'MIA', 'SIT', '11 carries on 41% of the snaps for 3.6 last week with Gordon out; limited Wednesday (shoulder).'],
      ['Kaytron Allen', 'RB', 'MIA', 'SIT', '5 carries on 44% of the snaps last week with Gordon out.'],
    ],
  ],
  [
    'C74',
    [
      ['De\'Von Achane', 'RB', 'MIA', 'OUT', 'On IR (knee); the engine still projects 14.7.'],
    ],
  ],
  [
    'C75',
    [
      ['James Conner', 'RB', 'ARI', 'OUT', 'On IR (foot); the engine still projects 12.0.'],
    ],
  ],
  [
    'C76',
    [
      ['Saquon Barkley', 'RB', 'PHI', 'OUT', 'Placed on IR Wednesday (neck); the engine still projects 10.5.'],
    ],
  ],
  [
    'C77',
    [
      ['Kenny Gainwell', 'RB', 'TB', 'OUT', 'On IR (shoulder); the engine still projects 10.0.'],
    ],
  ],
  [
    'C78',
    [
      ['David Montgomery', 'RB', 'HOU', 'OUT', 'Placed on IR Wednesday (foot); the engine still projects 9.6.'],
    ],
  ],
  [
    'C79',
    [
      ['Jaxon Smith-Njigba', 'WR', 'SEA', 'START', '25.4 a game on a 37% target share, with 8 targets for 17.5 last week; Seattle is implied for 22.0 on Friday, though the Rams allow the 5th-fewest WR points.'],
    ],
  ],
  [
    'C80',
    [
      ['Ja\'Marr Chase', 'WR', 'CIN', 'START', '16 targets for 27.1 last week, 30% target share; Cincinnati is implied for 30.5 on Saturday, the highest on the slate.'],
    ],
  ],
  [
    'C81',
    [
      ['Justin Jefferson', 'WR', 'MIN', 'START', '10 targets on 99% of the snaps for 19.4 last week, 32% target share; Washington allows the 8th-most WR points, and Minnesota is implied for 24.75 on Saturday.'],
    ],
  ],
  [
    'C82',
    [
      ['CeeDee Lamb', 'WR', 'DAL', 'START', '21.3 a game on a 32% target share; Jacksonville allows the 9th-most WR points in a 54.5 total, the highest total on the slate, though he had 4 targets for 4.1 last week.'],
    ],
  ],
  [
    'C83',
    [
      ['Chris Olave', 'WR', 'NO', 'START', '1.9, 27.6 and 19.4 in Spencer Rattler\'s three starts, 28% target share; New Orleans is implied for 25.5, though Arizona allows the 14th-fewest WR points.'],
      ['Jordyn Tyson', 'WR', 'NO', 'SIT', '5 targets on 69% of the snaps for 7.8 last week; limited Wednesday (knee).'],
      ['Devaughn Vele', 'WR', 'NO', 'SIT', 'No targets on 91% of the snaps last week.'],
    ],
  ],
  [
    'C84',
    [
      ['Tee Higgins', 'WR', 'CIN', 'START', '8 targets on 79% of the snaps for 21.6 last week, 17.7 a game; Cincinnati is implied for 30.5, the highest on the slate.'],
    ],
  ],
  [
    'C85',
    [
      ['Amon-Ra St. Brown', 'WR', 'DET', 'START if active', 'His coach said Tuesday his availability for Monday is uncertain (ribs); 3 targets on 42% of the snaps last week, 18.8 a game on a 29% target share, and Detroit is implied for 28.25.'],
    ],
  ],
  [
    'C86',
    [
      ['Tetairoa McMillan', 'WR', 'CAR', 'START', '22.4, 18.1 and 34.1 his last three games, 25% target share, though Pittsburgh allows the 7th-fewest WR points.'],
    ],
  ],
  [
    'C87',
    [
      ['Christian Watson', 'WR', 'GB', 'START', '11 targets in each of his last two games, for 16.8 and 17.6; Chicago allows the 13th-most WR points, though he was limited Wednesday (quadriceps) and 20 mph wind is forecast on Friday.'],
    ],
  ],
  [
    'C88',
    [
      ['Malik Nabers', 'WR', 'NYG', 'START', 'Detroit allows the 6th-most WR points; 8 targets for 21.4 last week, 29% target share.'],
    ],
  ],
  [
    'C89',
    [
      ['George Pickens', 'WR', 'DAL', 'START', '11 targets on 74% of the snaps for 14.0 last week, 15.6 a game; Jacksonville allows the 9th-most WR points in a 54.5 total, the highest total on the slate.'],
    ],
  ],
  [
    'C90',
    [
      ['Nico Collins', 'WR', 'HOU', 'START', 'Philadelphia allows the 2nd-most WR points; 14.6 a game, with 7 targets on 82% of the snaps for 8.7 last week, though rain is forecast Thursday in a 35.5 total, the lowest on the slate.'],
    ],
  ],
  [
    'C91',
    [
      ['Garrett Wilson', 'WR', 'NYJ', 'START', '8 targets for 17.7 last week, 28% target share; New England allows the 7th-most WR points.'],
      ['Adonai Mitchell', 'WR', 'NYJ', 'SIT', '2 targets on 54% of the snaps last week.'],
      ['Omar Cooper Jr.', 'WR', 'NYJ', 'SIT', '1 target on 52% of the snaps last week.'],
    ],
  ],
  [
    'C92',
    [
      ['Pat Bryant', 'WR', 'DEN', 'START', '31.5, 17.9 and 21.4 his last three games, with 9 targets on 70% of the snaps last week; Buffalo allows the 14th-most WR points, and Denver is implied for 24.75 on Friday.'],
      ['Jaylen Waddle', 'WR', 'DEN', 'SIT', '8 targets on 59% of the snaps for 10.4 last week, 9.4 a game.'],
      ['Courtland Sutton', 'WR', 'DEN', 'SIT', '1 target on 57% of the snaps last week.'],
      ['Troy Franklin', 'WR', 'DEN', 'SIT', '5 targets on 44% of the snaps for 14.6 last week, but 2.4 and 4.7 his two games before.'],
    ],
  ],
  [
    'C93',
    [
      ['Khalil Shakir', 'WR', 'BUF', 'START', '20.0, 21.3 and 25.0 his last three games; Buffalo is implied for 27.75 on Friday, though he played 57% of the snaps last week and Denver allows the 4th-fewest WR points.'],
    ],
  ],
  [
    'C94',
    [
      ['Zay Flowers', 'WR', 'BAL', 'FLEX', '10 targets on 89% of the snaps for 10.4 last week, 29% target share, though Cleveland allows the 8th-fewest WR points.'],
    ],
  ],
  [
    'C95',
    [
      ['Matthew Golden', 'WR', 'GB', 'FLEX', '25.6 and 25.4 before 5 targets for 8.4 last week, 26% target share; Chicago allows the 13th-most WR points, though 20 mph wind is forecast on Friday.'],
    ],
  ],
  [
    'C96',
    [
      ['Rome Odunze', 'WR', 'CHI', 'FLEX', '6 targets on 96% of the snaps for 15.2 last week; Green Bay allows the 12th-most WR points and Chicago is implied for 26.0, though 20 mph wind is forecast on Friday.'],
    ],
  ],
  [
    'C97',
    [
      ['Parker Washington', 'WR', 'JAX', 'FLEX', '8 targets for 8.3 last week in his first game since Week 11, with Quinn Ewers at quarterback; full practice Wednesday (shoulder), Dallas allows the 4th-most WR points, and Jacksonville is implied for 29.0.'],
    ],
  ],
  [
    'C98',
    [
      ['Jameson Williams', 'WR', 'DET', 'FLEX', '8 targets on 79% of the snaps for 13.8 last week, and 10 targets for 31.5 the game before; Detroit is implied for 28.25 on Monday.'],
    ],
  ],
  [
    'C99',
    [
      ['Luther Burden III', 'WR', 'CHI', 'FLEX', '8 targets for 21.2 last week, 13.7 a game; Green Bay allows the 12th-most WR points, though he played 63% of the snaps.'],
    ],
  ],
  [
    'C100',
    [
      ['DJ Moore', 'WR', 'BUF', 'FLEX', '20.0 and 29.3 his last two games on 8 targets each, though he played 56% of the snaps last week and Denver allows the 4th-fewest WR points.'],
    ],
  ],
  [
    'C101',
    [
      ['Drake London', 'WR', 'ATL', 'FLEX if active', 'Limited Wednesday and in the concussion protocol after 1 target on 28% of the snaps last week; 22.8 and 26.6 the two games before, though Tampa Bay allows the 11th-fewest WR points.'],
      ['Jahan Dotson', 'WR', 'ATL', 'SIT', '7 targets on 94% of the snaps for 18.0 last week; a flex only if London sits.'],
      ['Zachariah Branch', 'WR', 'ATL', 'SIT', '4 targets on 58% of the snaps for 17.1 last week, but 4.2 and 5.2 his two games before.'],
    ],
  ],
  [
    'C102',
    [
      ['Carnell Tate', 'WR', 'TEN', 'FLEX if active', 'Did not practice Wednesday (ankle) after 3 targets on 24% of the snaps last week, and his coach called him iffy for Sunday; 22.1, 30.7 and 23.2 the three games before, and the Raiders allow the 5th-most WR points.'],
      ['Elic Ayomanor', 'WR', 'TEN', 'SIT', '6 targets on 99% of the snaps for 19.0 last week; a flex only if Tate sits.'],
      ['Xavier Restrepo', 'WR', 'TEN', 'SIT', '10 targets on 85% of the snaps for 14.6 last week, but 5.9 the game before.'],
    ],
  ],
  [
    'C103',
    [
      ['Jakobi Meyers', 'WR', 'JAX', 'FLEX', '15 and 12 targets for 17.3 and 23.8 in Weeks 13 and 14 with Parker Washington out, then 5 targets for 0.0 last week with Washington back and Quinn Ewers at quarterback; Trevor Lawrence is in line to return, and Dallas allows the 4th-most WR points.'],
    ],
  ],
  [
    'C104',
    [
      ['Harrison Wallace III', 'WR', 'ARI', 'FLEX', '10 targets in each of his last two games, for 21.4 and 19.4, with Michael Wilson on IR, though New Orleans allows the 9th-fewest WR points and Carson Beck starts at quarterback.'],
      ['Reggie Virgil', 'WR', 'ARI', 'SIT', '9 targets on 74% of the snaps for 18.9 last week, after 25.4 in Week 13, but 0.0 and 3.5 his two games before those.'],
    ],
  ],
  [
    'C105',
    [
      ['DK Metcalf', 'WR', 'PIT', 'FLEX', 'Carolina allows the 3rd-most WR points; 7 targets on 90% of the snaps for 12.7 last week, and 12.6, 9.9 and 12.1 the three games before, though Will Howard makes his first NFL start.'],
    ],
  ],
  [
    'C106',
    [
      ['Jordan Addison', 'WR', 'MIN', 'FLEX', '9 targets on 89% of the snaps for 23.6 last week; Washington allows the 8th-most WR points, though 6.1 and 10.0 his two games before.'],
    ],
  ],
  [
    'C107',
    [
      ['Ladd McConkey', 'WR', 'LAC', 'FLEX', '17.2 and 18.0 before 4 targets for 4.3 last week, on 86% of the snaps; the Chargers are implied for 23.0, though Miami allows the 10th-fewest WR points.'],
      ['Quentin Johnston', 'WR', 'LAC', 'SIT', '9 targets for 12.2 last week and 8 targets for 24.6 the game before, but 7.2 a game.'],
      ['Derius Davis', 'WR', 'LAC', 'SIT', '5 targets on 54% of the snaps for 14.4 last week, but 2.4 the game before.'],
    ],
  ],
  [
    'C108',
    [
      ['Tre Tucker', 'WR', 'LV', 'FLEX', 'Tennessee allows the most WR points and Las Vegas is implied for 27.25, though he had 2 targets on 57% of the snaps last week and has a 16% target share; WR30.'],
    ],
  ],
  [
    'C109',
    [
      ['DeVonta Smith', 'WR', 'PHI', 'SIT', '7 targets on 95% of the snaps for 19.9 last week, 34% target share, but Tanner McKee starts Thursday with Joe Milton III on IR, and Philadelphia is implied for 14.25, the lowest on the slate; WR31.'],
      ['Makai Lemon', 'WR', 'PHI', 'SIT', '5 targets on 89% of the snaps for 10.4 last week.'],
    ],
  ],
  [
    'C110',
    [
      ['KC Concepcion', 'WR', 'CLE', 'SIT', '3 targets on 75% of the snaps for 5.6 last week; limited Wednesday (knee), and Cleveland is implied for 19.25; WR32.'],
    ],
  ],
  [
    'C111',
    [
      ['Emeka Egbuka', 'WR', 'TB', 'SIT', '20.4, 10.7, 8.9 and 4.1 his last four games, with 3 targets last week; WR33.'],
      ['Ted Hurst III', 'WR', 'TB', 'SIT', '6 targets on 65% of the snaps for 3.9 last week.'],
    ],
  ],
  [
    'C112',
    [
      ['Deebo Samuel Sr.', 'WR', 'SF', 'SIT', 'Did not practice Wednesday (shoulder); 5 targets on 43% of the snaps last week, and Kansas City allows the fewest WR points.'],
    ],
  ],
  [
    'C113',
    [
      ['Mike Evans', 'WR', 'SF', 'SIT', 'Did not practice Wednesday (Achilles); 7 targets on 50% of the snaps for 15.6 last week, and Kansas City allows the fewest WR points.'],
      ['Keenan Allen', 'WR', 'SF', 'SIT', '3 targets on 60% of the snaps last week.'],
    ],
  ],
  [
    'C114',
    [
      ['Stefon Diggs', 'WR', 'WAS', 'SIT', '6 targets on 52% of the snaps for 12.4 last week; limited Wednesday (knee), and Minnesota allows the 3rd-fewest WR points.'],
      ['Antonio Williams', 'WR', 'WAS', 'SIT', '5 targets on 44% of the snaps for 14.6 last week in his first game since Week 12; limited Wednesday (knee).'],
      ['Treylon Burks', 'WR', 'WAS', 'SIT', 'Doubtful in our data and not at Wednesday\'s practice (quadriceps).'],
    ],
  ],
  [
    'C115',
    [
      ['Marvin Harrison Jr.', 'WR', 'HOU', 'SIT', '5 targets on 52% of the snaps for 15.8 last week, but 8.0 a game.'],
      ['Xavier Hutchinson', 'WR', 'HOU', 'SIT', '6 targets on 87% of the snaps for 6.4 last week.'],
      ['Tank Dell', 'WR', 'HOU', 'SIT', 'Questionable for Thursday (abdomen); 7 targets on 57% of the snaps for 11.8 last week.'],
    ],
  ],
  [
    'C116',
    [
      ['Rashee Rice', 'WR', 'KC', 'SIT', '4 targets for 2.7 last week, and 3.9, 9.2 and 5.5 the three games before.'],
      ['Josh Downs', 'WR', 'KC', 'SIT', '2 targets on 38% of the snaps last week.'],
      ['Xavier Worthy', 'WR', 'KC', 'SIT', '2 targets on 52% of the snaps last week.'],
    ],
  ],
  [
    'C117',
    [
      ['Jalen Coker', 'WR', 'CAR', 'SIT', '4 targets on 86% of the snaps for 4.8 last week; Pittsburgh allows the 7th-fewest WR points.'],
      ['John Metchie III', 'WR', 'CAR', 'SIT', '4 targets on 44% of the snaps for 17.3 last week, but 2.8 the game before.'],
    ],
  ],
  [
    'C118',
    [
      ['Konata Mumpfield', 'WR', 'LAR', 'SIT', 'First on the Rams\' depth chart with Puka Nacua on IR and Davante Adams ruled out; 6 targets for 16.9 last week, but Seattle allows the 2nd-fewest WR points.'],
    ],
  ],
  [
    'C119',
    [
      ['Cooper Kupp', 'WR', 'SEA', 'SIT', '7 targets on 53% of the snaps for 16.6 last week, but 1 target in each of his two games before.'],
    ],
  ],
  [
    'C120',
    [
      ['Caleb Douglas', 'WR', 'MIA', 'SIT', '1 target on 78% of the snaps last week; Miami is implied for 18.5.'],
      ['Kevin Coleman Jr.', 'WR', 'MIA', 'SIT', '2 targets on 34% of the snaps for 12.3 last week, but 4.7 a game.'],
    ],
  ],
  [
    'C121',
    [
      ['Mack Hollins', 'WR', 'NE', 'SIT', '7 targets on 91% of the snaps last week, for 8.2.'],
    ],
  ],
  [
    'C122',
    [
      ['Malachi Fields', 'WR', 'NYG', 'SIT', '2 targets on 81% of the snaps last week, for 1.5.'],
    ],
  ],
  [
    'C123',
    [
      ['Tre\' Harris', 'WR', 'LAC', 'SIT', 'Did not practice Wednesday (back) and has not played since Week 13.'],
    ],
  ],
  [
    'C124',
    [
      ['Jerry Jeudy', 'WR', 'CLE', 'SIT', '1 target on 52% of the snaps last week.'],
    ],
  ],
  [
    'C125',
    [
      ['Puka Nacua', 'WR', 'LAR', 'OUT', 'On IR (knee and toe); the engine still projects 20.4.'],
    ],
  ],
  [
    'C126',
    [
      ['Davante Adams', 'WR', 'LAR', 'OUT', 'On IR and ruled out for Friday (hamstring); the engine still projects 13.4.'],
    ],
  ],
  [
    'C127',
    [
      ['Michael Wilson', 'WR', 'ARI', 'OUT', 'On IR (neck); the engine still projects 13.0.'],
    ],
  ],
  [
    'C128',
    [
      ['Wan\'Dale Robinson', 'WR', 'TEN', 'OUT', 'On IR (ankle); the engine still projects 11.2.'],
    ],
  ],
  [
    'C129',
    [
      ['A.J. Brown', 'WR', 'NE', 'OUT', 'On IR (hamstring); the engine still projects 9.4.'],
    ],
  ],
  [
    'C130',
    [
      ['Alec Pierce', 'WR', 'IND', 'OUT', 'On IR (heel) and not ready to practice this week, his coach said; the engine still projects 9.2.'],
    ],
  ],
  [
    'C131',
    [
      ['Terry McLaurin', 'WR', 'WAS', 'OUT', 'On IR after surgery on a torn patellar tendon; the engine still projects 8.6.'],
    ],
  ],
  [
    'C132',
    [
      ['Malik Washington', 'WR', 'MIA', 'OUT', 'On IR (knee); the engine still projects 8.3.'],
    ],
  ],
  [
    'C133',
    [
      ['Trey McBride', 'TE', 'ARI', 'START', '11 targets on 93% of the snaps last week, 16.5 a game on a 29% target share; New Orleans allows the 10th-most TE points, though Carson Beck starts at quarterback.'],
    ],
  ],
  [
    'C134',
    [
      ['Brock Bowers', 'TE', 'LV', 'START', '10 targets on 83% of the snaps for 20.0 last week, 17.8 a game; Las Vegas is implied for 27.25, though he was limited Wednesday (ankle) and Tennessee allows the 12th-fewest TE points.'],
      ['Michael Mayer', 'TE', 'LV', 'SIT', 'Did not practice Wednesday (knee); 5 targets on 81% of the snaps last week.'],
    ],
  ],
  [
    'C135',
    [
      ['George Kittle', 'TE', 'SF', 'START', 'Kansas City allows the 5th-most TE points; 14.3 a game on a 22% target share, and Deebo Samuel Sr. and Mike Evans did not practice Wednesday.'],
    ],
  ],
  [
    'C136',
    [
      ['Harold Fannin Jr.', 'TE', 'CLE', 'START', '7 targets in each of his last two games, for 16.5 and 18.4; Baltimore allows the 9th-most TE points.'],
    ],
  ],
  [
    'C137',
    [
      ['Travis Kelce', 'TE', 'KC', 'START', '8 targets on 82% of the snaps for 11.2 last week, 13.0 a game; San Francisco allows the 11th-most TE points.'],
    ],
  ],
  [
    'C138',
    [
      ['T.J. Hockenson', 'TE', 'MIN', 'START', 'Washington allows the 2nd-most TE points; 8 targets on 80% of the snaps for 15.2 last week, and a full practice Wednesday (chest).'],
    ],
  ],
  [
    'C139',
    [
      ['Isaiah Likely', 'TE', 'NYG', 'START', 'Detroit allows the most TE points; 11 and 12 targets for 18.7 and 19.6 before 5 targets for 4.0 last week, 26% target share.'],
    ],
  ],
  [
    'C140',
    [
      ['Tyler Warren', 'TE', 'IND', 'START', '10 targets on 87% of the snaps for 12.5 last week, 24% target share; Cincinnati allows the 8th-most TE points.'],
    ],
  ],
  [
    'C141',
    [
      ['Kyle Pitts Sr.', 'TE', 'ATL', 'START', '8 targets for 17.7 last week and Tampa Bay allows the 7th-most TE points, though he was limited Wednesday (foot), played 60% of the snaps, and Daniel Jones makes his first start for Atlanta.'],
    ],
  ],
  [
    'C142',
    [
      ['Juwan Johnson', 'TE', 'NO', 'START', 'Arizona allows the 3rd-most TE points and New Orleans is implied for 25.5; 8 and 10 targets his last two games, for 13.0 and 11.5.'],
    ],
  ],
  [
    'C143',
    [
      ['Tommy Tremble', 'TE', 'CAR', 'START', '7 targets in each of his last two games, for 25.7 and 17.0, and Darren Waller did not practice Wednesday (knee), though Pittsburgh allows the 7th-fewest TE points; TE11.'],
      ['Darren Waller', 'TE', 'CAR', 'SIT', 'Did not practice Wednesday (knee) and has not played since Week 13.'],
    ],
  ],
  [
    'C144',
    [
      ['Gunnar Helm', 'TE', 'TEN', 'START', '10 and 7 targets his last two games, for 14.3 and 15.6; the Raiders allow the 6th-most TE points, and Tennessee is implied for 24.25; TE12.'],
    ],
  ],
  [
    'C145',
    [
      ['Sam LaPorta', 'TE', 'DET', 'SIT', '8 targets on 96% of the snaps last week and Detroit is implied for 28.25, but 5.3, 5.8 and 6.3 his last three games; TE13.'],
    ],
  ],
  [
    'C146',
    [
      ['Dalton Kincaid', 'TE', 'BUF', 'SIT', 'Denver allows the 4th-most TE points and Buffalo is implied for 27.75, but 4 targets for 1.6 last week on 57% of the snaps; TE14.'],
    ],
  ],
  [
    'C147',
    [
      ['Hunter Henry', 'TE', 'NE', 'SIT', '6 targets for 15.0 last week and the Jets allow the 12th-most TE points, but New England is implied for 19.25 with Tommy DeVito at quarterback.'],
      ['Eli Raridon', 'TE', 'NE', 'SIT', '7 targets on 61% of the snaps for 16.5 last week, but second on the depth chart behind Henry.'],
    ],
  ],
  [
    'C148',
    [
      ['Cade Otton', 'TE', 'TB', 'SIT', '2 targets on 97% of the snaps for 5.2 last week after 9 targets for 21.5; Atlanta allows the 14th-fewest TE points.'],
    ],
  ],
  [
    'C149',
    [
      ['Colby Parkinson', 'TE', 'LAR', 'SIT', '10 targets on 87% of the snaps for 15.1 last week, but 5.9 a game, and the Rams are implied for 18.5.'],
      ['Tyler Higbee', 'TE', 'LAR', 'SIT', '1 target on 79% of the snaps last week.'],
    ],
  ],
  [
    'C150',
    [
      ['Pat Freiermuth', 'TE', 'PIT', 'SIT', 'Did not practice Wednesday (knee); 5 targets on 69% of the snaps for 9.4 last week.'],
    ],
  ],
  [
    'C151',
    [
      ['Dalton Schultz', 'TE', 'HOU', 'SIT', '8 targets on 67% of the snaps for 8.6 last week, but Philadelphia allows the 4th-fewest TE points.'],
    ],
  ],
  [
    'C152',
    [
      ['Mason Taylor', 'TE', 'NYJ', 'SIT', '3 targets for 13.7 last week; New England allows the 8th-fewest TE points.'],
      ['Kenyon Sadiq', 'TE', 'NYJ', 'SIT', '4 targets on 54% of the snaps for 14.8 last week, but 6.0 a game.'],
    ],
  ],
  [
    'C153',
    [
      ['Mark Andrews', 'TE', 'BAL', 'SIT', '4 targets on 66% of the snaps for 5.3 last week, 6.4 a game.'],
    ],
  ],
  [
    'C154',
    [
      ['Chig Okonkwo', 'TE', 'WAS', 'SIT', '2 targets for 1.9 last week; Minnesota allows the 6th-fewest TE points.'],
    ],
  ],
  [
    'C155',
    [
      ['Mike Gesicki', 'TE', 'CIN', 'SIT', '2 targets on 43% of the snaps last week, for 0.0.'],
    ],
  ],
  [
    'C156',
    [
      ['Evan Engram', 'TE', 'DEN', 'SIT', '3 targets on 59% of the snaps last week, 4.9 a game.'],
    ],
  ],
  [
    'C157',
    [
      ['AJ Barner', 'TE', 'SEA', 'SIT', '3 targets for 8.0 last week, 7.1 a game.'],
    ],
  ],
  [
    'C158',
    [
      ['Greg Dulcich', 'TE', 'MIA', 'SIT', '3 targets on 68% of the snaps last week; Miami is implied for 18.5.'],
    ],
  ],
  [
    'C159',
    [
      ['Brenton Strange', 'TE', 'JAX', 'SIT', '2 targets on 78% of the snaps for 4.0 last week, and Dallas allows the 16th-fewest TE points.'],
    ],
  ],
  [
    'C160',
    [
      ['David Njoku', 'TE', 'LAC', 'SIT', '6 targets on 54% of the snaps for 10.8 last week; limited Wednesday (foot).'],
      ['Charlie Kolar', 'TE', 'LAC', 'SIT', '6 targets on 55% of the snaps for 16.2 last week, but 1.6 and 1.8 his two games before.'],
    ],
  ],
  [
    'C161',
    [
      ['Dallas Goedert', 'TE', 'PHI', 'SIT', 'Cleared to play Thursday (shoulder), per ESPN, but he has not played since Week 12, and Philadelphia is implied for 14.25, the lowest on the slate.'],
    ],
  ],
  [
    'C162',
    [
      ['Colston Loveland', 'TE', 'CHI', 'SIT', 'Full practice Wednesday (knee) and in line to return Friday, though he has not played since Week 12 and his coach raised a pitch count.'],
    ],
  ],
  [
    'C163',
    [
      ['Jonnu Smith', 'TE', 'GB', 'SIT', 'First on Green Bay\'s depth chart with Tucker Kraft on IR, but 2 targets on 59% of the snaps last week.'],
    ],
  ],
  [
    'C164',
    [
      ['Tucker Kraft', 'TE', 'GB', 'OUT', 'On IR (knee); the engine still projects 7.7.'],
    ],
  ],
  [
    'C165',
    [
      ['Jake Ferguson', 'TE', 'DAL', 'OUT', 'Placed on IR Wednesday (knee); the engine still projects 6.5.'],
    ],
  ],
  [
    'C166',
    [
      ['Minnesota Vikings', 'DEF', 'MIN', 'START', 'Washington is implied for 17.75 on Saturday, the second-lowest on the slate; 12.9 a game, though 5 last week.'],
    ],
  ],
  [
    'C167',
    [
      ['Houston Texans', 'DEF', 'HOU', 'START', 'Philadelphia is implied for 14.25, the lowest on the slate, with Tanner McKee starting Thursday and rain forecast, though 7.9 a game.'],
    ],
  ],
  [
    'C168',
    [
      ['Seattle Seahawks', 'DEF', 'SEA', 'START', 'The Rams are implied for 18.5 on Friday with Puka Nacua on IR and Davante Adams ruled out; 12.1 a game, though 7 last week.'],
    ],
  ],
  [
    'C169',
    [
      ['Tampa Bay Buccaneers', 'DEF', 'TB', 'START', 'Atlanta is implied for 19.75 with Daniel Jones making his first start for the Falcons; 9.9 a game, though 6 last week.'],
    ],
  ],
  [
    'C170',
    [
      ['Baltimore Ravens', 'DEF', 'BAL', 'START', 'Cleveland is implied for 19.25 with Shedeur Sanders at quarterback; 13 last week, though 6.6 a game.'],
    ],
  ],
  [
    'C171',
    [
      ['Los Angeles Chargers', 'DEF', 'LAC', 'START', 'Miami is implied for 18.5; 12 last week, though 5.9 a game.'],
    ],
  ],
  [
    'C172',
    [
      ['New York Jets', 'DEF', 'NYJ', 'START', 'New England is implied for 19.25 with Tommy DeVito at quarterback and Drake Maye out; 11 last week, 7.6 a game.'],
    ],
  ],
  [
    'C173',
    [
      ['San Francisco 49ers', 'DEF', 'SF', 'START', '10.6 a game; Kansas City is implied for 22.25, and Patrick Mahomes has scored 7.2, 13.2, 13.9 and 6.5 his last four games.'],
    ],
  ],
];

const DST_TABLE = [
  ['Minnesota Vikings', 'vs WAS', '17.75', 'START (DST1)', 'Washington is implied for 17.75 on Saturday, the second-lowest on the slate; 12.9 a game, though 5 last week.'],
  ['Houston Texans', 'at PHI', '14.25', 'START (DST2)', 'Philadelphia is implied for 14.25, the lowest on the slate, with Tanner McKee starting Thursday and rain forecast, though 7.9 a game.'],
  ['Seattle Seahawks', 'vs LAR', '18.5', 'START (DST3)', 'The Rams are implied for 18.5 on Friday with Puka Nacua on IR and Davante Adams ruled out; 12.1 a game, though 7 last week.'],
  ['Tampa Bay Buccaneers', 'at ATL', '19.75', 'START (DST4)', 'Atlanta is implied for 19.75 with Daniel Jones making his first start for the Falcons; 9.9 a game, though 6 last week.'],
  ['Baltimore Ravens', 'vs CLE', '19.25', 'START (DST5)', 'Cleveland is implied for 19.25 with Shedeur Sanders at quarterback; 13 last week, though 6.6 a game.'],
  ['Los Angeles Chargers', 'at MIA', '18.5', 'START (DST6)', 'Miami is implied for 18.5; 12 last week, though 5.9 a game.'],
  ['New York Jets', 'vs NE', '19.25', 'START (DST7)', 'New England is implied for 19.25 with Tommy DeVito at quarterback and Drake Maye out; 11 last week, 7.6 a game.'],
  ['San Francisco 49ers', 'at KC', '22.25', 'START (DST8)', '10.6 a game; Kansas City is implied for 22.25, and Patrick Mahomes has scored 7.2, 13.2, 13.9 and 6.5 his last four games.'],
];

const INJ_OUT = [
  ['Drake Maye', 'QB', 'NE', 'Out for Sunday and did not practice Wednesday (fibula); the engine still projects 17.9.', 'Tommy DeVito (SIT) is the starter.', 'out', 'C33'],
  ['Tyler Shough', 'QB', 'NO', 'Ruled out for Week 16, his coach said Monday (shoulder); the engine still projects 17.8.', 'Spencer Rattler (SIT) is the starter.', 'out', 'C34'],
  ['Jaxson Dart', 'QB', 'NYG', 'On IR (knee); the engine still projects 16.9.', 'J.J. McCarthy (SIT).', 'out', 'C35'],
  ['Deshaun Watson', 'QB', 'CLE', 'On IR after knee surgery; the engine still projects 16.8.', 'Shedeur Sanders (SIT) is the starter.', 'out', 'C36'],
  ['Jalen Hurts', 'QB', 'PHI', 'On IR; the engine still projects 15.1.', 'Tanner McKee (SIT) starts Thursday.', 'out', 'C37'],
  ['Lamar Jackson', 'QB', 'BAL', 'On IR (thumb); the engine still projects 13.0.', 'Jacoby Brissett (SIT) is the starter.', 'out', 'C38'],
  ['Joe Milton III', 'QB', 'PHI', 'Placed on IR Wednesday (ankle); the engine still projects 11.4.', 'Tanner McKee (SIT) starts Thursday.', 'out', 'C39'],
  ['Michael Penix Jr.', 'QB', 'ATL', 'On IR with a shoulder sprain; the engine still projects 10.4.', 'Daniel Jones (SIT) starts Sunday, with Andy Dalton (SIT) the backup.', 'out', 'C40'],
  ['Mason Rudolph', 'QB', 'PIT', 'Listed as out in our data and did not practice Wednesday (hamstring); the engine still projects 8.7.', 'Will Howard (SIT) starts Sunday.', 'out', 'C41'],
  ['De\'Von Achane', 'RB', 'MIA', 'On IR (knee); the engine still projects 14.7.', 'Ollie Gordon II (SIT), who was limited Wednesday, Jaylen Wright (SIT) and Kaytron Allen (SIT).', 'out', 'C74'],
  ['James Conner', 'RB', 'ARI', 'On IR (foot); the engine still projects 12.0.', 'Tyler Allgeier (FLEX, RB24) and Jeremiyah Love (SIT), who is expected back from IR.', 'out', 'C75'],
  ['Saquon Barkley', 'RB', 'PHI', 'Placed on IR Wednesday (neck); the engine still projects 10.5.', 'Tank Bigsby (SIT) and AJ Dillon (SIT). No Philadelphia back has a start or flex call.', 'out', 'C76'],
  ['Kenny Gainwell', 'RB', 'TB', 'On IR (shoulder); the engine still projects 10.0.', 'Sean Tucker (FLEX, RB15) and Bucky Irving (SIT), who is doubtful in our data.', 'out', 'C77'],
  ['David Montgomery', 'RB', 'HOU', 'Placed on IR Wednesday (foot); the engine still projects 9.6.', 'Woody Marks (SIT).', 'out', 'C78'],
  ['Puka Nacua', 'WR', 'LAR', 'On IR (knee and toe); the engine still projects 20.4.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C125'],
  ['Davante Adams', 'WR', 'LAR', 'On IR and ruled out for Friday (hamstring); the engine still projects 13.4.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C126'],
  ['Michael Wilson', 'WR', 'ARI', 'On IR (neck); the engine still projects 13.0.', 'Harrison Wallace III (FLEX, WR26) and Reggie Virgil (SIT).', 'out', 'C127'],
  ['Wan\'Dale Robinson', 'WR', 'TEN', 'On IR (ankle); the engine still projects 11.2.', 'Carnell Tate (FLEX if active, WR24), who did not practice Wednesday, Elic Ayomanor (SIT) and Xavier Restrepo (SIT).', 'out', 'C128'],
  ['A.J. Brown', 'WR', 'NE', 'On IR (hamstring); the engine still projects 9.4.', 'Mack Hollins (SIT).', 'out', 'C129'],
  ['Alec Pierce', 'WR', 'IND', 'On IR (heel) and not ready to practice this week, his coach said; the engine still projects 9.2.', 'No other Indianapolis receiver has a call.', 'out', 'C130'],
  ['Terry McLaurin', 'WR', 'WAS', 'On IR after surgery on a torn patellar tendon; the engine still projects 8.6.', 'Stefon Diggs (SIT) and Antonio Williams (SIT).', 'out', 'C131'],
  ['Malik Washington', 'WR', 'MIA', 'On IR (knee); the engine still projects 8.3.', 'Caleb Douglas (SIT).', 'out', 'C132'],
  ['Tucker Kraft', 'TE', 'GB', 'On IR (knee); the engine still projects 7.7.', 'Jonnu Smith (SIT).', 'out', 'C164'],
  ['Jake Ferguson', 'TE', 'DAL', 'Placed on IR Wednesday (knee); the engine still projects 6.5.', 'No other Dallas tight end has a call.', 'out', 'C165'],
];

const INJ_THU = [
  ['Zach Charbonnet', 'RB', 'SEA', 'Unlikely to play Friday, per ESPN, after no practice Wednesday in the concussion protocol; 15 carries on 48% of the snaps for 7.7 last week, and the Rams allow the 2nd-fewest RB points.', 'Emanuel Wilson (FLEX, RB23) is in line to lead the backfield. Carry a back who kicks off Saturday or later.', 'sit', 'C68'],
  ['Tank Dell', 'WR', 'HOU', 'Questionable for Thursday (abdomen); 7 targets on 57% of the snaps for 11.8 last week.', 'Nico Collins (START, WR12), Marvin Harrison Jr. (SIT) and Xavier Hutchinson (SIT). Carry a receiver who kicks off Friday or later.', 'sit', 'C115'],
  ['Dallas Goedert', 'TE', 'PHI', 'Cleared to play Thursday (shoulder), per ESPN, but he has not played since Week 12, and Philadelphia is implied for 14.25, the lowest on the slate.', 'No other Philadelphia tight end has a call. Carry a tight end who kicks off Friday or later.', 'sit', 'C161'],
  ['Colston Loveland', 'TE', 'CHI', 'Full practice Wednesday (knee) and in line to return Friday, though he has not played since Week 12 and his coach raised a pitch count.', 'No other Chicago tight end has a call. Carry a tight end who kicks off Saturday or later.', 'sit', 'C162'],
];

const INJ_INTL = [
  ['Chase Brown', 'RB', 'CIN', 'Limited on the week\'s first practice report (ankle) and questionable in our data; he said he has a good shot at playing Saturday, though NFL Network reported Tuesday that his status is in real doubt; Cincinnati is implied for 30.5, the highest on the slate, and he had 13 carries on 71% of the snaps for 11.1 last week.', 'Samaje Perine (SIT). Carry a back who kicks off Sunday or later.', 'gtd', 'C58'],
  ['Treylon Burks', 'WR', 'WAS', 'Doubtful in our data and not at Wednesday\'s practice (quadriceps).', 'Stefon Diggs (SIT) and Antonio Williams (SIT). Carry a receiver who kicks off Sunday or later.', 'sit', 'C114'],
];

const INJ_ONE = [
  ['Bijan Robinson', 'RB', 'ATL', 'Did not practice Wednesday (knee) and is day-to-day, his coach said; 23 carries on 55% of the snaps last week, 18.9 a game on a 16% target share, though Tampa Bay allows the 9th-fewest RB points.', 'Brian Robinson Jr. (SIT), a flex only if Bijan Robinson sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C50'],
  ['Drake London', 'WR', 'ATL', 'Limited Wednesday and in the concussion protocol after 1 target on 28% of the snaps last week; 22.8 and 26.6 the two games before, though Tampa Bay allows the 11th-fewest WR points.', 'Jahan Dotson (SIT), a flex only if London sits. Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C101'],
  ['Tommy DeVito', 'QB', 'NE', 'The starter with Drake Maye out; limited Wednesday (chest) and questionable in our data; 16.4 last week, though 2.8 the game before.', 'No New England quarterback has a start call.', 'sit', 'C28'],
  ['Bucky Irving', 'RB', 'TB', 'Doubtful in our data and not at Wednesday\'s practice (ankle and a personal matter) after not playing in Week 15.', 'Sean Tucker (FLEX, RB15). Carry a back who kicks off at 4:05p or later.', 'sit', 'C56'],
  ['Kimani Vidal', 'RB', 'LAC', 'Limited Wednesday (knee) and has not played since Week 12.', 'Omarion Hampton (FLEX, RB21). Carry a back who kicks off at 4:05p or later.', 'sit', 'C62'],
  ['Jeremiyah Love', 'RB', 'ARI', 'Limited Wednesday (ankle) and still on IR, though his coach expects him to be activated Thursday; he has not played since Week 8.', 'Tyler Allgeier (FLEX, RB24). Carry a back who kicks off at 4:05p or later.', 'sit', 'C64'],
  ['Quinshon Judkins', 'RB', 'CLE', 'Full practice Wednesday (concussion), but he has not played since Week 13, and Baltimore allows the 8th-fewest RB points.', 'Raheim Sanders (SIT) and Dylan Sampson (SIT). Carry a back who kicks off at 4:05p or later.', 'sit', 'C69'],
  ['Ollie Gordon II', 'RB', 'MIA', 'Limited Wednesday (ankle) and has not played since Week 13; Miami is implied for 18.5.', 'Jaylen Wright (SIT) and Kaytron Allen (SIT). Carry a back who kicks off at 4:05p or later.', 'sit', 'C73'],
  ['Tre\' Harris', 'WR', 'LAC', 'Did not practice Wednesday (back) and has not played since Week 13.', 'Ladd McConkey (FLEX, WR29) and Quentin Johnston (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C123'],
  ['Darren Waller', 'TE', 'CAR', 'Did not practice Wednesday (knee) and has not played since Week 13.', 'Tommy Tremble (START, TE11). Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C143'],
  ['Pat Freiermuth', 'TE', 'PIT', 'Did not practice Wednesday (knee); 5 targets on 69% of the snaps for 9.4 last week.', 'No other Pittsburgh tight end has a call. Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C150'],
];

const INJ_LATE = [
  ['Carnell Tate', 'WR', 'TEN', 'Did not practice Wednesday (ankle) after 3 targets on 24% of the snaps last week, and his coach called him iffy for Sunday; 22.1, 30.7 and 23.2 the three games before, and the Raiders allow the 5th-most WR points.', 'Elic Ayomanor (SIT), a flex only if Tate sits, and Xavier Restrepo (SIT). Carry a receiver who kicks off Sunday night or Monday.', 'gtd', 'C102'],
  ['Deebo Samuel Sr.', 'WR', 'SF', 'Did not practice Wednesday (shoulder); 5 targets on 43% of the snaps last week, and Kansas City allows the fewest WR points.', 'Keenan Allen (SIT). No San Francisco receiver has a start or flex call. Carry a receiver who kicks off Sunday night or Monday.', 'sit', 'C112'],
  ['Mike Evans', 'WR', 'SF', 'Did not practice Wednesday (Achilles); 7 targets on 50% of the snaps for 15.6 last week, and Kansas City allows the fewest WR points.', 'Keenan Allen (SIT). No San Francisco receiver has a start or flex call. Carry a receiver who kicks off Sunday night or Monday.', 'sit', 'C113'],
  ['Michael Mayer', 'TE', 'LV', 'Did not practice Wednesday (knee); 5 targets on 81% of the snaps last week.', 'Brock Bowers (START, TE2). Carry a tight end who kicks off Sunday night or Monday.', 'sit', 'C134'],
];

const INJ_NIGHT = [
  ['Trevor Lawrence', 'QB', 'JAX', 'Full practice Wednesday but still in the concussion protocol, his coach said, after not playing in Week 15; Jacksonville is implied for 29.0 in a 54.5 total, the highest total on the slate, and Dallas allows the 4th-most QB points.', 'Quinn Ewers (SIT), the starter only if Lawrence is not cleared.', 'gtd', 'C8'],
];

const INJ_MNF = [
  ['Amon-Ra St. Brown', 'WR', 'DET', 'His coach said Tuesday his availability for Monday is uncertain (ribs); 3 targets on 42% of the snaps last week, 18.8 a game on a 29% target share, and Detroit is implied for 28.25.', 'Jameson Williams (FLEX, WR20).', 'gtd', 'C85'],
  ['Isiah Pacheco', 'RB', 'DET', 'His coach said Tuesday he is uncertain to be available (ankle); 15 carries on 42% of the snaps in Week 14, his only game this season.', 'Jahmyr Gibbs (START, RB1) is the lead back either way.', 'sit', 'C42'],
];

// Matchup map rows are [team, opponent, qb, rb, wr, te]: the opposing defense's FPA rank, Weeks 1 to 15 (1 = most points allowed).
const MATCHUPS = [
  ['HOU', 'at PHI', 5, 18, 2, 29],
  ['PHI', 'vs HOU', 23, 19, 21, 24],
  ['GB', 'at CHI', 11, 15, 13, 28],
  ['CHI', 'vs GB', 26, 6, 12, 30],
  ['BUF', 'at DEN', 18, 12, 29, 4],
  ['DEN', 'vs BUF', 20, 11, 14, 18],
  ['LAR', 'at SEA', 29, 29, 31, 22],
  ['SEA', 'vs LAR', 24, 31, 28, 31],
  ['CIN', 'at IND', 17, 16, 18, 15],
  ['IND', 'vs CIN', 10, 23, 16, 8],
  ['WAS', 'at MIN', 32, 27, 30, 27],
  ['MIN', 'vs WAS', 9, 26, 8, 2],
  ['ARI', 'at NO', 16, 1, 24, 10],
  ['NO', 'vs ARI', 6, 9, 19, 3],
  ['CAR', 'at PIT', 31, 17, 26, 26],
  ['PIT', 'vs CAR', 15, 3, 3, 22],
  ['CLE', 'at BAL', 8, 25, 11, 9],
  ['BAL', 'vs CLE', 27, 21, 25, 16],
  ['LAC', 'at MIA', 14, 7, 23, 14],
  ['MIA', 'vs LAC', 19, 5, 17, 20],
  ['NE', 'at NYJ', 12, 10, 27, 12],
  ['NYJ', 'vs NE', 22, 14, 7, 25],
  ['TB', 'at ATL', 13, 4, 10, 19],
  ['ATL', 'vs TB', 28, 24, 22, 7],
  ['TEN', 'at LV', 2, 8, 5, 6],
  ['LV', 'vs TEN', 1, 13, 1, 21],
  ['SF', 'at KC', 30, 28, 32, 5],
  ['KC', 'vs SF', 21, 30, 15, 11],
  ['JAX', 'at DAL', 4, 2, 4, 17],
  ['DAL', 'vs JAX', 25, 32, 9, 32],
  ['NYG', 'at DET', 2, 20, 6, 1],
  ['DET', 'vs NYG', 7, 22, 20, 13],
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
        <Box sx={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Week 16 · Holiday Playoff Edition</Box>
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
  ['QB', 'Josh Allen', 'BUF', 'at DEN', 'Fri', 'START', 27.75, 18],
  ['RB1', 'Jahmyr Gibbs', 'DET', 'vs NYG', 'Mon', 'START', 28.25, 22],
  ['RB2', 'Chuba Hubbard', 'CAR', 'at PIT', 'Sun', 'START', 22.75, 17],
  ['WR1', 'Jaxon Smith-Njigba', 'SEA', 'vs LAR', 'Fri', 'START', 22, 28],
  ['WR2', 'Ja\'Marr Chase', 'CIN', 'at IND', 'Sat', 'START', 30.5, 18],
  ['TE', 'Trey McBride', 'ARI', 'at NO', 'Sun', 'START', 19, 10],
  ['FLEX', 'Christian McCaffrey', 'SF', 'at KC', 'Sun', 'START', 25.25, 28],
  ['D/ST', 'Minnesota Vikings', 'MIN', 'vs WAS', 'Sat', 'START', 17.75, null],
];

// Lock Board windows are { day, date, count, games, names } in kickoff order. Generated from the Position Tiers and the dump.
const LOCK_WINDOWS = [
  { day: 'Thu', date: 'Dec 24', count: 1, games: ['HOU at PHI 8:15p'], names: [] },
  { day: 'Fri', date: 'Dec 25', count: 3, games: ['GB at CHI 1:00p', 'BUF at DEN 4:30p', 'LAR at SEA 8:15p'], names: ['Josh Allen', 'Jordan Love', 'Caleb Williams', 'James Cook III', 'Jaxon Smith-Njigba'] },
  { day: 'Sat', date: 'Dec 26', count: 2, games: ['CIN at IND 4:30p', 'WAS at MIN 8:00p'], names: ['Joe Burrow', 'Jonathan Taylor', 'Ja\'Marr Chase', 'Justin Jefferson', 'Tee Higgins'] },
  { day: 'Sun', date: 'Dec 27', count: 9, games: ['TB at ATL 1:00p', 'CLE at BAL 1:00p', 'LAC at MIA 1:00p', 'ARI at NO 1:00p', 'NE at NYJ 1:00p', 'CAR at PIT 1:00p', 'TEN at LV 4:05p', 'SF at KC 4:25p', 'JAX at DAL 8:20p'], names: ['Brock Purdy', 'Dak Prescott', 'Chuba Hubbard', 'Christian McCaffrey', 'Kenneth Walker III', 'Tony Pollard', 'Ashton Jeanty', 'CeeDee Lamb', 'Chris Olave', 'Tetairoa McMillan', 'Trey McBride', 'Brock Bowers', 'George Kittle', 'Harold Fannin Jr.'] },
  { day: 'Mon', date: 'Dec 28', count: 1, games: ['NYG at DET 8:15p'], names: ['Jahmyr Gibbs', 'Amon-Ra St. Brown'] },
];

// Cut Line rows are [name, pos, [oldest, middle, latest]]: the last ranked start and the first name outside the cutoff at each position. Generated from the Position Tiers and the dump.
const CUT_LINE = [
  ['Justin Herbert', 'QB', [5.0, 32.6, 22.4]],
  ['Bo Nix', 'QB', [22.4, 17.2, 21.0]],
  ['Tyler Allgeier', 'RB', [16.6, 21.8, 6.4]],
  ['Cam Skattebo', 'RB', [7.3, 6.2, 19.2]],
  ['Tre Tucker', 'WR', [3.4, 19.7, 9.5]],
  ['DeVonta Smith', 'WR', [16.0, 0.0, 19.9]],
  ['Gunnar Helm', 'TE', [0.0, 14.3, 15.6]],
  ['Sam LaPorta', 'TE', [5.3, 5.8, 6.3]],
];

const SLOT = (slot) => GAMES.filter((g) => g.slot === slot).map((g) => <GameCard key={g.id} g={g} />);
const DAY = (day) => GAMES.filter((g) => g.slot === 'thu' && g.kick.startsWith(day)).map((g) => <GameCard key={g.id} g={g} />);

const QB_NEXT = 'Sits and unranked: Kirk Cousins, Spencer Rattler, C.J. Stroud, Patrick Mahomes, Baker Mayfield, Sam Darnold, Jayden Daniels, Matthew Stafford, J.J. McCarthy, Geno Smith, Jacoby Brissett, Shedeur Sanders, Malik Willis, Tommy DeVito, Tanner McKee, Carson Beck, Will Howard, Daniel Jones, and the backups Quinn Ewers, Kyle McCord and Andy Dalton. Out: Drake Maye (17.9), Tyler Shough (17.8), Jaxson Dart (16.9), Deshaun Watson (16.8), Jalen Hurts (15.1), Lamar Jackson (13.0), Joe Milton III (11.4), Michael Penix Jr. (10.4) and Mason Rudolph (8.7). Bo Nix (QB13) and Anthony Richardson Sr. (QB14) are ranked with sit rulings.';
const RB_NEXT = 'Sits: Bucky Irving, Zach Charbonnet, Quinshon Judkins, Jacory Croskey-Merritt, Woody Marks, Tank Bigsby, Ollie Gordon II, and the backups Isiah Pacheco, Emmett Johnson, Brian Robinson Jr., J.K. Dobbins, Chris Brooks, Kyle Monangai, RJ Harvey, Samaje Perine, Kyren Williams, Justice Hill, Audric Estime, Alvin Kamara, Kimani Vidal, Breece Hall, Jeremiyah Love, Tyrone Tracy Jr., Jordan Mason, Rico Dowdle, Raheim Sanders, Dylan Sampson, AJ Dillon, Jaylen Wright and Kaytron Allen. Out: De\'Von Achane (14.7), James Conner (12.0), Saquon Barkley (10.5), Kenny Gainwell (10.0) and David Montgomery (9.6). Cam Skattebo (RB25), Aaron Jones Sr. (RB26) and Jaylen Warren (RB27) are ranked with sit rulings.';
const WR_NEXT = 'Sits: Jordyn Tyson, Devaughn Vele, Adonai Mitchell, Omar Cooper Jr., Jaylen Waddle, Courtland Sutton, Troy Franklin, Jahan Dotson, Zachariah Branch, Elic Ayomanor, Xavier Restrepo, Reggie Virgil, Quentin Johnston, Derius Davis, Makai Lemon, Ted Hurst III, Deebo Samuel Sr., Mike Evans, Keenan Allen, Stefon Diggs, Antonio Williams, Treylon Burks, Marvin Harrison Jr., Xavier Hutchinson, Tank Dell, Rashee Rice, Josh Downs, Xavier Worthy, Jalen Coker, John Metchie III, Konata Mumpfield, Cooper Kupp, Caleb Douglas, Kevin Coleman Jr., Mack Hollins, Malachi Fields, Tre\' Harris and Jerry Jeudy. Out: Puka Nacua (20.4), Davante Adams (13.4), Michael Wilson (13.0), Wan\'Dale Robinson (11.2), A.J. Brown (9.4), Alec Pierce (9.2), Terry McLaurin (8.6) and Malik Washington (8.3). DeVonta Smith (WR31), KC Concepcion (WR32) and Emeka Egbuka (WR33) are ranked with sit rulings.';
const TE_NEXT = 'Sits: Michael Mayer, Darren Waller, Hunter Henry, Eli Raridon, Cade Otton, Colby Parkinson, Tyler Higbee, Pat Freiermuth, Dalton Schultz, Mason Taylor, Kenyon Sadiq, Mark Andrews, Chig Okonkwo, Mike Gesicki, Evan Engram, AJ Barner, Greg Dulcich, Brenton Strange, David Njoku, Charlie Kolar, Dallas Goedert, Colston Loveland and Jonnu Smith. Out: Tucker Kraft (7.7) and Jake Ferguson (6.5). Sam LaPorta (TE13) and Dalton Kincaid (TE14) are ranked with sit rulings.';
const DST_TIER_NEXT = 'Every D/ST in the top eight has a ruling. Among the unranked, Pittsburgh has the highest season average at 11.0 a game and faces Carolina at 22.75.';

const ALREADY_OUT = ['Gardner Minshew II (ARI QB, IR)', 'Trey Benson (ARI RB, IR)', 'Kendrick Bourne (ARI WR, IR)', 'Tyler Huntley (BAL QB, IR)', 'Rashod Bateman (BAL WR, out in our data)', 'Joshua Palmer (BUF WR, IR)', 'Xavier Legette (CAR WR, IR)', 'Cole Kmet (CHI TE, IR)', 'Erick All Jr. (CIN TE, IR)', 'Jayden Reed (GB WR, IR)', 'Jaylin Noel (HOU WR, IR)', 'Jayden Higgins (HOU WR, IR)', 'Marlin Klein (HOU TE, out)', 'Tyquan Thornton (KC WR, IR)', 'Jalen Royals (KC WR, IR)', 'Trey Lance (LAC QB, IR)', 'Davis Allen (LAR TE, IR)', 'Terrance Ferguson (LAR TE, IR)', 'Gavin Bartholomew (MIN TE, IR)', 'TreVeyon Henderson (NE RB, IR)', 'Dontayvion Wicks (PHI WR, IR)', 'Will Shipley (PHI RB, out)', 'Darius Cooper (PHI WR, out)', 'Drew Lock (SEA QB, IR)', 'Jadarian Price (SEA RB, IR)', 'Ricky Pearsall (SF WR, IR)', 'Christian Kirk (SF WR, IR)', 'Tyjae Spears (TEN RB, IR)', 'Chimere Dike (TEN WR, IR)', 'Luke McCaffrey (WAS WR, IR)', 'Jeremy McNichols (WAS RB, IR)'];

// Handcuff rows are [team, starter and status, handcuff, verdict].

const HANDCUFFS = [
  ['TB', 'Bucky Irving: doubtful in our data and not at Wednesday\'s practice (ankle and a personal matter).', 'Sean Tucker', 'FLEX, RB15. 21 carries on 59% of the snaps for 21.3 last week with Bucky Irving out, and Irving is doubtful in our data; Atlanta allows the 4th-most RB points.'],
  ['ATL', 'Bijan Robinson: did not practice Wednesday (knee).', 'Brian Robinson Jr.', 'SIT. 11 carries on 27% of the snaps last week; a flex only if Bijan Robinson sits.'],
  ['SEA', 'Zach Charbonnet: unlikely to play, per ESPN, after no practice Wednesday (concussion protocol).', 'Emanuel Wilson', 'FLEX, RB23. In line to lead Seattle\'s backfield Friday with Charbonnet unlikely to play and Jadarian Price on IR; 9 carries and 4 targets on 45% of the snaps for 11.6 last week, though the Rams allow the 2nd-fewest RB points.'],
  ['CIN', 'Chase Brown: limited on the week\'s first practice report (ankle).', 'Samaje Perine', 'SIT. 3 carries on 30% of the snaps last week; limited on the week\'s first practice report (hip).'],
  ['CLE', 'Quinshon Judkins: full practice Wednesday (concussion), has not played since Week 13.', 'Raheim Sanders', 'SIT. 11 carries on 45% of the snaps for 12.2 last week with Judkins out.'],
  ['MIA', 'Ollie Gordon II: limited Wednesday (ankle), has not played since Week 13.', 'Jaylen Wright', 'SIT. 11 carries on 41% of the snaps for 3.6 last week with Gordon out; limited Wednesday (shoulder).'],
  ['ARI', 'Tyler Allgeier: 64% of the snaps last week.', 'Jeremiyah Love', 'SIT. Limited Wednesday (ankle) and still on IR, though his coach expects him to be activated Thursday; he has not played since Week 8.'],
  ['DET', 'Jahmyr Gibbs: 26 carries on 86% of the snaps last week.', 'Isiah Pacheco', 'SIT. His coach said Tuesday he is uncertain to be available (ankle); 15 carries on 42% of the snaps in Week 14, his only game this season.'],
  ['JAX', 'Bhayshul Tuten: limited Wednesday (ankle), 49% of the snaps last week.', 'J.K. Dobbins', 'SIT. 14 carries on 32% of the snaps last week, for 6.6.'],
  ['MIN', 'Aaron Jones Sr.: limited Wednesday (knee), 61% of the snaps last week.', 'Jordan Mason', 'SIT. 8 carries on 25% of the snaps last week.'],
  ['CHI', 'D\'Andre Swift: 62% of the snaps last week.', 'Kyle Monangai', 'SIT. 9 carries on 38% of the snaps for 12.9 last week with Swift back.'],
  ['DEN', 'Jonah Coleman: 46% of the snaps last week.', 'RJ Harvey', 'SIT. 6 carries and 6 targets on 48% of the snaps for 11.7 last week.'],
  ['LAR', 'Blake Corum: 27 carries on 81% of the snaps last week.', 'Kyren Williams', 'SIT. 6 carries and 4 targets on 42% of the snaps for 13.9 last week, after 2.5 and 3.5.'],
  ['NYJ', 'Braelon Allen: 24 carries on 61% of the snaps last week.', 'Breece Hall', 'SIT. 13 carries on 39% of the snaps for 5.9 last week.'],
  ['NO', 'Travis Etienne Jr.: 43% of the snaps last week.', 'Audric Estime', 'SIT. 5 carries on 35% of the snaps for 21.3 last week, after 0.8 the game before.'],
  ['KC', 'Kenneth Walker III: 25 carries on 79% of the snaps last week.', 'Emmett Johnson', 'SIT. 4 carries on 21% of the snaps last week.'],
  ['BAL', 'Derrick Henry: 52% of the snaps last week.', 'Justice Hill', 'SIT. 7 carries and 7 targets on 47% of the snaps for 13.0 last week, but 4.4 carries a game.'],
  ['NYG', 'Cam Skattebo: 59% of the snaps last week.', 'Tyrone Tracy Jr.', 'SIT. 12 carries on 41% of the snaps for 13.1 last week, but 2.2 the game before.'],
];

// IDP rows are [player, team, position, opponent, note].

const IDP_TABLE = [
  ['Blake Cashman', 'MIN', 'LB', 'vs WAS (Saturday night)', '11.2 a game, 13.0 and 9.0 his last two'],
  ['Nakobe Dean', 'LV', 'LB', 'vs TEN', '10.7 a game, 9.5, 9.0 and 8.0 his last three'],
  ['Arvell Reese', 'NYG', 'LB', 'at DET (Monday night)', '10.4 a game, 9.5, 9.0 and 13.0 his last three'],
  ['Josiah Trotter', 'TB', 'LB', 'at ATL', '10.3 a game, 9.0, 10.5 and 13.5 his last three'],
  ['Jacob Rodriguez', 'MIA', 'LB', 'vs LAC', '10.1 a game, 9.0, 12.0 and 14.0 his last three'],
  ['Sonny Styles', 'WAS', 'LB', 'at MIN (Saturday night)', '9.8 a game, 11.0, 14.0 and 24.0 his last three'],
];

const IDP_AVOID = 'Carson Schwesinger (fibula, tibia), Zack Baun (back) and Tremaine Edmunds (chest) are on IR. Devin Lloyd is doubtful in our data with a groin strain. Alex Singleton did not practice (ankle) and is questionable in our data, as are Greg Rousseau (knee) and David Bailey (hamstring), who were limited, so check each before you start him.';

const SLEEPERS = [
  ['Fernando Mendoza', 'START, QB9. Tennessee allows the most QB points and Las Vegas is implied for 27.25; 28.0 last week, though 10.3 on 79% of the snaps the game before and 14.9 a game.', 'QB'],
  ['Sean Tucker', 'FLEX, RB15. 21 carries on 59% of the snaps for 21.3 last week with Bucky Irving out, and Irving is doubtful in our data; Atlanta allows the 4th-most RB points.', 'RB'],
  ['Braelon Allen', 'FLEX, RB22. 24 carries on 61% of the snaps for 20.6 last week, and 16 carries to Breece Hall\'s 11 the game before; New England allows the 14th-most RB points.', 'RB'],
  ['Harrison Wallace III', 'FLEX, WR26. 10 targets in each of his last two games, for 21.4 and 19.4, with Michael Wilson on IR, though New Orleans allows the 9th-fewest WR points and Carson Beck starts at quarterback.', 'WR'],
  ['Juwan Johnson', 'START, TE10. Arizona allows the 3rd-most TE points and New Orleans is implied for 25.5; 8 and 10 targets his last two games, for 13.0 and 11.5.', 'TE'],
];

const FADES = [
  ['Patrick Mahomes', 'SIT. 7.2, 13.2, 13.9 and 6.5 his last four games; full practice Wednesday (knee), and San Francisco allows the 12th-fewest QB points.', 'QB'],
  ['Breece Hall', 'SIT. 13 carries on 39% of the snaps for 5.9 last week.', 'RB'],
  ['Stefon Diggs', 'SIT. 6 targets on 52% of the snaps for 12.4 last week; limited Wednesday (knee), and Minnesota allows the 3rd-fewest WR points.', 'WR'],
  ['Rashee Rice', 'SIT. 4 targets for 2.7 last week, and 3.9, 9.2 and 5.5 the three games before.', 'WR'],
  ['Cade Otton', 'SIT. 2 targets on 97% of the snaps for 5.2 last week after 9 targets for 21.5; Atlanta allows the 14th-fewest TE points.', 'TE'],
];

const PIVOTS = [
  ['Trevor Lawrence out', 'Quinn Ewers (SIT), the starter only if Lawrence is not cleared.'],
  ['Bijan Robinson out', 'Brian Robinson Jr. (SIT), a flex only if Bijan Robinson sits. Carry a back who kicks off at 4:05p or later.'],
  ['Chase Brown out', 'Samaje Perine (SIT). Carry a back who kicks off Sunday or later.'],
  ['Amon-Ra St. Brown out', 'Jameson Williams (FLEX, WR20).'],
  ['Drake London out', 'Jahan Dotson (SIT), a flex only if London sits. Carry a receiver who kicks off at 4:05p or later.'],
  ['Carnell Tate out', 'Elic Ayomanor (SIT), a flex only if Tate sits, and Xavier Restrepo (SIT). Carry a receiver who kicks off Sunday night or Monday.'],
  ['Drake Maye out (already)', 'Tommy DeVito (SIT) is the starter.'],
  ['Tyler Shough out (already)', 'Spencer Rattler (SIT) is the starter.'],
  ['Jaxson Dart out (already)', 'J.J. McCarthy (SIT).'],
  ['Deshaun Watson out (already)', 'Shedeur Sanders (SIT) is the starter.'],
  ['Jalen Hurts out (already)', 'Tanner McKee (SIT) starts Thursday.'],
  ['Lamar Jackson out (already)', 'Jacoby Brissett (SIT) is the starter.'],
  ['Joe Milton III out (already)', 'Tanner McKee (SIT) starts Thursday.'],
  ['Michael Penix Jr. out (already)', 'Daniel Jones (SIT) starts Sunday, with Andy Dalton (SIT) the backup.'],
  ['Mason Rudolph out (already)', 'Will Howard (SIT) starts Sunday.'],
  ['De\'Von Achane out (already)', 'Ollie Gordon II (SIT), who was limited Wednesday, Jaylen Wright (SIT) and Kaytron Allen (SIT).'],
  ['James Conner out (already)', 'Tyler Allgeier (FLEX, RB24) and Jeremiyah Love (SIT), who is expected back from IR.'],
  ['Saquon Barkley out (already)', 'Tank Bigsby (SIT) and AJ Dillon (SIT). No Philadelphia back has a start or flex call.'],
  ['Kenny Gainwell out (already)', 'Sean Tucker (FLEX, RB15) and Bucky Irving (SIT), who is doubtful in our data.'],
  ['David Montgomery out (already)', 'Woody Marks (SIT).'],
  ['Puka Nacua out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Davante Adams out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Michael Wilson out (already)', 'Harrison Wallace III (FLEX, WR26) and Reggie Virgil (SIT).'],
  ['Wan\'Dale Robinson out (already)', 'Carnell Tate (FLEX if active, WR24), who did not practice Wednesday, Elic Ayomanor (SIT) and Xavier Restrepo (SIT).'],
  ['A.J. Brown out (already)', 'Mack Hollins (SIT).'],
  ['Alec Pierce out (already)', 'No other Indianapolis receiver has a call.'],
  ['Terry McLaurin out (already)', 'Stefon Diggs (SIT) and Antonio Williams (SIT).'],
  ['Malik Washington out (already)', 'Caleb Douglas (SIT).'],
  ['Tucker Kraft out (already)', 'Jonnu Smith (SIT).'],
  ['Jake Ferguson out (already)', 'No other Dallas tight end has a call.'],
];

const CHECK_THU = [
  ['Nobody on this card has an if-active call.', 'The Houston at Philadelphia starts are Nico Collins and the Houston Texans D/ST.'],
  ['Sits either way.', 'Tank Dell and Dallas Goedert.'],
  ['Everyone else on the card.', 'Thursday locks first: make any swap between the 6:45p ET inactives and the 8:15p ET kickoff.'],
];

const CHECK_FRI = [
  ['Nobody on this card has an if-active call.', 'The Christmas Day starts are Josh Allen, Jordan Love, Caleb Williams, James Cook III, Josh Jacobs, D\'Andre Swift, Jaxon Smith-Njigba, Christian Watson, Pat Bryant, Khalil Shakir and the Seattle Seahawks D/ST.'],
  ['Sits either way.', 'Zach Charbonnet and Colston Loveland.'],
];

const CHECK_SAT = [
  ['Chase Brown (CIN RB).', 'Active: FLEX. Out: Samaje Perine (SIT). Carry a back who kicks off Sunday or later.'],
  ['Sits either way.', 'Treylon Burks.'],
];

const CHECK_ONE = [
  ['Bijan Robinson (ATL RB).', 'Active: START. Out: Brian Robinson Jr. (SIT), a flex only if Bijan Robinson sits. Carry a back who kicks off at 4:05p or later.'],
  ['Drake London (ATL WR).', 'Active: FLEX. Out: Jahan Dotson (SIT), a flex only if London sits. Carry a receiver who kicks off at 4:05p or later.'],
  ['Sits either way.', 'Tommy DeVito, Bucky Irving, Quinshon Judkins, Ollie Gordon II, Jeremiyah Love, Kimani Vidal, Tre\' Harris, Darren Waller and Pat Freiermuth.'],
];

const CHECK_LATE = [
  ['Carnell Tate (TEN WR).', 'Active: FLEX. Out: Elic Ayomanor (SIT), a flex only if Tate sits, and Xavier Restrepo (SIT). Carry a receiver who kicks off Sunday night or Monday.'],
  ['Sits either way.', 'Deebo Samuel Sr., Mike Evans and Michael Mayer.'],
];

const CHECK_SNF = [
  ['Trevor Lawrence (JAX QB).', 'Active: START. Out: Quinn Ewers (SIT), the starter only if Lawrence is not cleared.'],
];

const CHECK_MNF = [
  ['Amon-Ra St. Brown (DET WR).', 'Active: START. Out: Jameson Williams (FLEX, WR20).'],
  ['Sits either way.', 'Isiah Pacheco.'],
  ['Everyone else on the card.', 'Monday is the last window, so a scratch here has no later game to pivot to.'],
];

const Body = () => (
  <>
    <HeroBanner />

    <Lead>
      Sixteen games over five days, Thursday through Monday, with no byes, so all 32 teams play. Houston at Philadelphia opens the week Thursday at 8:15p ET, three games follow on Christmas Day, two more on Saturday, and the Giants at Detroit close it Monday at 8:15p ET. This is the Holiday Playoff Edition: six of the 16 games kick off before Sunday, so those lineup spots lock early. Philadelphia starts Tanner McKee on Thursday with Joe Milton III and Saquon Barkley on IR, and Trevor Lawrence, Bijan Robinson, Chase Brown, Amon-Ra St. Brown, Drake London and Carnell Tate carry if-active calls. Every call is here.
    </Lead>

    <Note title="Read this first">
      <strong>Lines are from our database as of Dec 24, 8:46am ET. Weather as of 6:21am ET. Practice notes are the Wednesday reports. Houston and Philadelphia have their final Thursday-game report. The Friday, Saturday, Sunday and Monday teams had posted no final game-status report at writing, so a status for one of their players is from the data feed and reads &quot;in our data&quot; unless a coach or club has ruled him out.</strong>{' '}
      All 32 teams played in Week 15, so &quot;last week&quot; means Week 15 for every team.
      News since last week&apos;s report:
      <Box component="ul" sx={{ pl: 2.5, m: '8px 0 0 !important' }}>
        <li>Houston at Philadelphia (Thursday): the Eagles start Tanner McKee. Joe Milton III (ankle) and Saquon Barkley (neck) went on IR Wednesday, Will Shipley and Darius Cooper are ruled out, and Dallas Goedert is cleared to play (shoulder). For Houston, Tank Dell is questionable (abdomen), Marlin Klein is out (concussion) and David Montgomery went on IR Wednesday (foot).</li>
        <li>Green Bay at Chicago (Friday): Josh Jacobs (finger and illness) and Christian Watson (quadriceps) were limited Wednesday. Colston Loveland practiced in full Wednesday (knee) and has not played since Week 12.</li>
        <li>The Rams at Seattle (Friday): Zach Charbonnet did not practice Wednesday in the concussion protocol and is unlikely to play, per ESPN, which puts Emanuel Wilson in line to lead the backfield. The Rams ruled out Davante Adams (hamstring), and Puka Nacua is on IR.</li>
        <li>Cincinnati (Saturday): Joe Burrow was limited Wednesday (ribs). Chase Brown was limited on the week&apos;s first practice report (ankle) and said he has a good shot at playing, though NFL Network reported Tuesday that his status is in real doubt.</li>
        <li>Minnesota (Saturday): T.J. Hockenson practiced in full Wednesday (chest).</li>
        <li>Atlanta: Daniel Jones starts at quarterback, the team&apos;s fourth starter this season. Bijan Robinson did not practice Wednesday (knee) and is day-to-day, his coach said. Drake London is in the concussion protocol and was limited, and Kyle Pitts Sr. was limited (foot).</li>
        <li>Pittsburgh: Will Howard makes his first NFL start with Mason Rudolph out (hamstring).</li>
        <li>Arizona: Carson Beck starts at quarterback, a decision his coach said is not injury-related, and Kedon Slovis is day-to-day (abdomen). Jeremiyah Love was limited Wednesday (ankle), and his coach expects him back from IR.</li>
        <li>Miami: Malik Willis is confirmed as the starter. Ollie Gordon II was limited Wednesday (ankle) and has not played since Week 13.</li>
        <li>Tampa Bay: Bucky Irving is doubtful in our data and was not at Wednesday&apos;s practice (ankle and a personal matter). Sean Tucker had 21 carries last week.</li>
        <li>New England: Drake Maye is out for Sunday (fibula), and Tommy DeVito was limited Wednesday (chest) and is questionable in our data.</li>
        <li>New Orleans: Tyler Shough is ruled out (shoulder), and Spencer Rattler starts.</li>
        <li>Cleveland: Quinshon Judkins practiced in full Wednesday (concussion) and has not played since Week 13.</li>
        <li>Tennessee: Carnell Tate did not practice Wednesday (ankle), and his coach called him iffy for Sunday.</li>
        <li>San Francisco: Deebo Samuel Sr. (shoulder) and Mike Evans (Achilles) did not practice Wednesday.</li>
        <li>Las Vegas: Brock Bowers was limited Wednesday (ankle), and Michael Mayer did not practice (knee).</li>
        <li>Jacksonville and Dallas (Sunday night): Trevor Lawrence practiced in full Wednesday but is still in the concussion protocol, his coach said. Quinn Ewers played every snap last week. Dallas put Jake Ferguson on IR Wednesday (knee).</li>
        <li>Detroit (Monday night): Amon-Ra St. Brown&apos;s availability is uncertain (ribs), his coach said Tuesday, and so is Isiah Pacheco&apos;s (ankle).</li>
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
        ['FPA rank', '1 means the defense allows the most points to that position (a good matchup), 32 the fewest (tough). Weeks 1 to 15.'],
        ['Verdicts', 'START, FLEX, SIT and OUT are the rulings. "If active" calls are void if the player does not appear, and they sit in the game-time group of each card.'],
        ['Tiers', 'QB 14, RB 27, WR 33, TE 14 and D/ST 8, in the order I rank them. A player ranked without a ruling says so.'],
        ['Ruling links', 'Every call on a card links to its Darkness Ruling (C1 to C173) with the reason.'],
      ]}
    />

    <JumpGrid games={GAMES} />

    <H2>The Playoff Lineup Card</H2>
    <P>
      Here is the lineup the tiers would set: the top-ranked start at each spot, with the matchup and the day he plays beside it. Every name is ruled further down, and the full order is in the Position Tiers.
    </P>
    <PlayoffLineupCard rows={LINEUP} />

    <H2>The Lock Board</H2>
    <P>
      Games on five days means lineup spots lock on five days. Each row is a day, the games on it with their kickoff times, and the top-ranked starts who play that day: the top 6 quarterbacks, 8 running backs, 8 wide receivers and 4 tight ends in the Position Tiers. A player locks at his own game&apos;s kickoff, and a name is listed whatever his status, so check the Injury Board for the if-active calls. Six of the 16 games are locked before Sunday, and Thursday&apos;s game has none of those 26 names. The running count on each row is the number of games locked by the end of that day.
    </P>
    <LockBoard label="Week 16 lock board" windows={LOCK_WINDOWS} />

    <H2>The Slate Board</H2>
    <P>
      Every game, in kickoff order with Thursday first: line, total, weather and both implied totals on
      one scale. Filled bars are the favorites. Jacksonville at Dallas has the highest total, 54.5, then Cincinnati at Indianapolis at 53.5 and Buffalo at Denver at 52.5. Houston at Philadelphia has the lowest, 35.5, then the Rams at Seattle at 40.5. Cincinnati (30.5) has the highest implied total, then Jacksonville (29.0), Detroit (28.25), Buffalo (27.75), Las Vegas (27.25) and Chicago (26.0). Philadelphia is lowest at 14.25, then Washington (17.75), the Rams and Miami (18.5) and Arizona (19.0). Cincinnati (-7.5), Houston and Minnesota (-7), New Orleans (-6.5) and Detroit (-6) are the biggest favorites. Eight of the 16 favorites are on the road: Cincinnati at Indianapolis (-7.5), Houston at Philadelphia (-7), the Chargers at Miami (-4.5), Jacksonville at Dallas (-3.5), Buffalo at Denver (-3), Carolina at Pittsburgh (-3), Tampa Bay at Atlanta (-3) and San Francisco at Kansas City (-3).
    </P>
    <SlateBoard games={GAMES} />
    <P>
      Minnesota, New Orleans, Las Vegas and Detroit play indoors. Indianapolis, Atlanta and Dallas have retractable roofs (47F and partly sunny outside in Indianapolis, 46F with a 26% chance of rain showers outside in Atlanta, 52F and mostly clear outside in Dallas). Light rain is forecast Thursday night in Philadelphia (57F, 100% chance), and showers and thunderstorms are likely Sunday in Miami (78F, 62% chance). Chicago has 20 mph wind at 30F on Friday. Pittsburgh is 43F with a 35% chance of light rain, and Baltimore is 47F with an 18% chance. Denver is 54F, Seattle 45F, the Jets 49F and Kansas City 49F, all dry. The rain in Philadelphia and the wind in Chicago are already counted in the rulings for those games.
    </P>

    <H2>The Matchup Map</H2>
    <P>
      Every offense playing this week, by the defense it faces. Each number is that defense&apos;s rank in fantasy points allowed to the position over Weeks 1 to 15: 1 allows the most, 32 the fewest. Green cells are top-eight matchups, red cells bottom-eight. The softest draws: the Raiders&apos; passing game against Tennessee (1st to quarterbacks and to receivers), the Arizona backs against New Orleans (1st), the Giants&apos; tight ends against Detroit (1st) and Houston&apos;s receivers against Philadelphia (2nd).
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
        ['Engine placeholders', 'Maye, Shough, Dart, Deshaun Watson, Hurts, Lamar Jackson, Milton, Penix, Rudolph, Achane, Conner, Barkley, Gainwell, Montgomery, Nacua, Adams, Michael Wilson, Wan\'Dale Robinson, A.J. Brown, Pierce, McLaurin, Malik Washington, Kraft and Ferguson carry a projection. Each is ruled out, so the projection is a placeholder.'],
        ['Byes', 'No team has a bye, so all 32 teams play.'],
      ]}
    />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 2 }}>
      <Chip tone="var(--accent)">Thursday: about 6:45p ET</Chip>
      <Chip tone="var(--accent)">Friday: about 11:30a, 3:00p and 6:45p ET</Chip>
      <Chip tone="var(--accent)">Saturday: about 3:00p and 6:30p ET</Chip>
      <Chip tone="var(--accent)">Sunday 1:00p games: about 11:30a ET</Chip>
      <Chip tone="var(--accent)">4:05p / 4:25p: about 2:35p / 2:55p ET</Chip>
      <Chip tone="var(--accent)">SNF: about 6:50p ET</Chip>
      <Chip tone="var(--accent)">MNF: about 6:45p ET Monday</Chip>
    </Box>

    <InjuryGroup title="Out, or treat as out" when="Engine projections for these players are placeholders." rows={INJ_OUT} />
    {INJ_THU.length ? <InjuryGroup title="Thursday and Christmas Day" when="Inactives about 6:45p ET Thursday, then about 11:30a, 3:00p and 6:45p ET Friday" rows={INJ_THU} /> : null}
    {INJ_INTL.length ? <InjuryGroup title="Saturday" when="Inactives about 3:00p and 6:30p ET Saturday" rows={INJ_INTL} /> : null}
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
      Houston at Philadelphia kicks off at 8:15p ET, outdoors at Lincoln Financial Field, with light rain forecast at 57F. Inactives drop about 6:45p ET Thursday. The 35.5 total is the lowest on the slate.
    </P>
    {DAY('Thu')}

    <H2>Christmas Day</H2>
    <P>
      Three games on Friday. Green Bay at Chicago kicks off at 1:00p ET, outdoors at Soldier Field, where it is 30F with 20 mph wind. Buffalo at Denver kicks off at 4:30p ET, outdoors at Empower Field at Mile High, at 54F. The Rams at Seattle kick off at 8:15p ET, outdoors at Lumen Field, at 45F. Inactives drop about 11:30a, 3:00p and 6:45p ET Friday. None of the six teams had posted a final game-status report at writing. The Rams have ruled out Davante Adams, and ESPN reports Zach Charbonnet is unlikely to play.
    </P>
    {DAY('Fri')}

    <H2>Saturday</H2>
    <P>
      Two games. Cincinnati at Indianapolis kicks off at 4:30p ET at Lucas Oil Stadium, which has a retractable roof, and Washington at Minnesota kicks off at 8:00p ET, indoors at U.S. Bank Stadium. Inactives drop about 3:00p and 6:30p ET Saturday.
    </P>
    {SLOT('intl')}

    <H2>The 1:00p Window</H2>
    <P>
      Six games at 1:00p ET: Arizona at New Orleans, Carolina at Pittsburgh, Cleveland at Baltimore, the Chargers at Miami, New England at the Jets and Tampa Bay at Atlanta. Nothing kicks between 1:00p and 4:05p, so a 1:00p decision needs a 4:05p-or-later swap on your bench. Inactives drop about 11:30a ET. Showers and thunderstorms are likely in Miami (78F, 62% chance). Pittsburgh is 43F with a 35% chance of light rain, Baltimore is 47F with an 18% chance, and the Jets are 49F and dry. New Orleans plays indoors, and Atlanta has a retractable roof, with 46F and a 26% chance of rain showers outside.
    </P>
    {SLOT('one')}

    <H2>Late Window</H2>
    <P>
      Two games. Tennessee at Las Vegas kicks off at 4:05p ET, indoors at Allegiant Stadium, and San Francisco at Kansas City kicks off at 4:25p ET, outdoors at 49F and sunny. Inactives drop about 2:35p and 2:55p ET.
    </P>
    {SLOT('late')}

    <H2>Prime Time</H2>
    <P>
      Sunday night is Jacksonville at Dallas at 8:20p ET at AT&T Stadium, which has a retractable roof. Inactives drop about 6:50p ET Sunday. Monday night is the Giants at Detroit at 8:15p ET, indoors at Ford Field, the last window. Inactives drop about 6:45p ET Monday. The Sunday and Monday teams had posted no final game-status report at writing, so hold both reads loosely.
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

    <H2>The Cut Line</H2>
    <P>
      The closest calls on the board. At each position this is the last name I rank inside the start-or-flex line and the first name outside it (quarterback and tight end 12 and 13, running back 24 and 25, wide receiver 30 and 31), with each player&apos;s last three games. The filled dot is Week 15. Each pair is in rank order, with the name inside the line first. A wide bar is a player whose scores swing, and a short one is a player who lands in the same place.
    </P>
    <ScoreSpread label="Week 16 cut line" latestLabel="Week 15" rows={CUT_LINE} />

    <H2>Handcuff Board</H2>
    <P>
      The starter&apos;s report decides the handcuff, so read this beside the Injury Board. The verdict is
      for Week 16 and nothing else. A handcuff with no ruling gets no call.
    </P>
    <Table aria-label="Week 16 handcuff board">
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
      is expected to score. The two lowest opposing implied totals on the slate are Philadelphia (14.25) and Washington (17.75), faced by the Houston and Minnesota defenses.
    </P>
    <Table aria-label="Week 16 D/ST streaming board">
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
      Each streamer comes with the numbers behind the call. Check availability before you add one.
    </P>
    <Table aria-label="Week 16 IDP streamers">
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
    <P>Lower-profile names. Check availability before you add one.</P>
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
      One hundred and seventy-three rulings, C1 to C173, and 232 calls inside them. Each one is here with
      its reason.
    </P>
    {RULINGS.map((r) => <RulingCard key={r[0]} r={r} />)}

    <H2>Inactives Checklist</H2>
    <P>
      Windows are Eastern time. Thursday is the first window, so start there.
    </P>
    <WindowChecklist title="Thursday inactives" time="about 6:45p ET Thursday" rows={CHECK_THU} />
    <WindowChecklist title="Christmas Day inactives" time="about 11:30a, 3:00p and 6:45p ET Friday" rows={CHECK_FRI} />
    <WindowChecklist title="Saturday inactives" time="about 3:00p and 6:30p ET Saturday" rows={CHECK_SAT} />
    <WindowChecklist title="Sunday 1:00p inactives" time="about 11:30a ET" rows={CHECK_ONE} />
    <WindowChecklist title="4:05p and 4:25p inactives" time="about 2:35p and 2:55p ET" rows={CHECK_LATE} />
    <WindowChecklist title="Sunday night inactives" time="about 6:50p ET" rows={CHECK_SNF} />
    <WindowChecklist title="Monday night inactives" time="about 6:45p ET Monday" rows={CHECK_MNF} />

    <Quote>
      Six games are done before Sunday&apos;s first kickoff, so set your Thursday, Christmas Day and Saturday calls first, and know the pivot for each if-active name before his window opens. The reports still to come may change any of it.
    </Quote>
  </>
);

export default Body;
