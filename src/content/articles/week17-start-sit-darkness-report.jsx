import React from 'react';
import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import {
  Lead, P, H2, H3, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Note, Chip } from '../../components/public/kit/ArticleBits';
import {
  GameCard, InjuryGroup, JumpGrid, LockBoard, MatchupGrid, RailList, RulingCard, ScoreSpread, SlateBoard, TierBoard, WindowChecklist,
} from './darkness-report-parts';

// Body only: the frontmatter lives in week17-start-sit-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the board, cards and chips read in light and
// dark. The one exception is the Championship Lineup Card, whose header and slot badges are a fixed
// gold with dark text in both themes. The hero is a dark illustration in both themes, like the
// Week 3 start/sit banner.
//
// Reading key (also printed in the article): FPA rank: 1 = most points allowed (good matchup for the
// opposing position), 32 = fewest (tough). Weeks 1 to 16. Times are Eastern. Verdicts come from docs/editorial/week17-rulings.md.

// Day plaques, left to right. x is the centre of each plaque.
const HERO_DAYS = [
  { day: 'THU', games: 1, x: 90 },
  { day: 'SAT', games: 2, x: 232 },
  { day: 'SUN', games: 12, x: 568 },
  { day: 'MON', games: 1, x: 710 },
];

// Firework bursts: [centre x, centre y, radius, entrance delay in seconds].
const HERO_BURSTS = [
  [120, 158, 36, 1.2],
  [262, 150, 24, 1.6],
  [538, 150, 24, 2.0],
  [680, 158, 36, 2.4],
];

const heroPlaqueIn = keyframes`
  from { opacity: 0; transform: translateY(-18px); }
`;
const heroWreathIn = keyframes`
  from { opacity: 0; transform: translateY(14px); }
`;
const heroBallIn = keyframes`
  from { opacity: 0; transform: scale(0.6); }
`;
const heroBurstIn = keyframes`
  from { opacity: 0; transform: scale(0.2); }
`;
const heroGlint = keyframes`
  from { transform: translateX(0); }
  to { transform: translateX(640px); }
`;

// Point at distance r from (cx, cy) along an angle in degrees. SVG y runs down, so 90 is straight down.
const heroAt = (cx, cy, r, deg) => ({
  x: +(cx + r * Math.cos((deg * Math.PI) / 180)).toFixed(1),
  y: +(cy + r * Math.sin((deg * Math.PI) / 180)).toFixed(1),
});

// One laurel branch, drawn on the left and mirrored for the right. Stem runs from 100 degrees (bottom) to 250 (top-left), leaving the top open.
const HERO_STEM = [heroAt(400, 128, 62, 100), heroAt(400, 128, 62, 250)];
const HERO_LEAVES = Array.from({ length: 9 }, (_, i) => {
  const deg = 100 + (i * 150) / 8;
  const outer = i % 2 === 0;
  return { ...heroAt(400, 128, outer ? 66 : 50, deg), rot: deg + (outer ? 50 : 130) };
});

const HeroBanner = () => (
  <Box
    component="svg"
    viewBox="0 0 800 300"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-labelledby="wk17ss-hero-title wk17ss-hero-desc"
    sx={{
      width: '100%',
      borderRadius: 'var(--radius-md, 10px)',
      overflow: 'hidden',
      mb: 4,
      display: 'block',
      '& .wk17ss-plaque': { animation: `${heroPlaqueIn} 0.6s ease-out backwards` },
      '& .wk17ss-wreath': { animation: `${heroWreathIn} 0.9s ease-out 0.2s backwards` },
      '& .wk17ss-ball': { animation: `${heroBallIn} 0.6s ease-out 0.8s backwards`, transformBox: 'fill-box', transformOrigin: 'center' },
      '& .wk17ss-burst': { animation: `${heroBurstIn} 0.8s ease-out backwards`, transformBox: 'fill-box', transformOrigin: 'center' },
      '& .wk17ss-glint': { animation: `${heroGlint} 1.1s ease-in-out 3.2s 1` },
      '@media (prefers-reduced-motion: reduce), print': {
        '& .wk17ss-plaque, & .wk17ss-wreath, & .wk17ss-ball, & .wk17ss-burst, & .wk17ss-glint': { animation: 'none' },
      },
    }}
  >
    <title id="wk17ss-hero-title">Week 17 Start/Sit: The Darkness Report, Championship Edition</title>
    <desc id="wk17ss-hero-desc">
      A gold laurel wreath around a gold football, with four gold firework bursts, two on each side, over a night sky and a dark turf field.
      Four plaques across the top give the game days and their counts: Thursday 1, Saturday 2, Sunday 12, Monday 1.
    </desc>
    <defs>
      <linearGradient id="wk17ss-sky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#05070f" />
        <stop offset="0.55" stopColor="#0b1326" />
        <stop offset="1" stopColor="#1a1030" />
      </linearGradient>
      <radialGradient id="wk17ss-halo">
        <stop offset="0" stopColor="#f5c451" stopOpacity="0.42" />
        <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wk17ss-turf" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1f4a2c" />
        <stop offset="1" stopColor="#07140b" />
      </linearGradient>
      <linearGradient id="wk17ss-gold" gradientUnits="userSpaceOnUse" x1="328" y1="0" x2="472" y2="0">
        <stop offset="0" stopColor="#b8811f" />
        <stop offset="0.3" stopColor="#f5c451" />
        <stop offset="0.5" stopColor="#fff1c7" />
        <stop offset="0.7" stopColor="#f5c451" />
        <stop offset="1" stopColor="#b8811f" />
      </linearGradient>
      <clipPath id="wk17ss-plate">
        <rect x="120" y="228" width="560" height="62" rx="14" />
      </clipPath>
    </defs>
    <rect width="800" height="300" fill="url(#wk17ss-sky)" />
    <circle cx="400" cy="130" r="110" fill="url(#wk17ss-halo)" />
    <path d="M0,206 Q200,201 400,206 T800,206 V300 H0 Z" fill="url(#wk17ss-turf)" />
    <path d="M0,206 Q200,201 400,206 T800,206" fill="none" stroke="#e8f2ff" strokeOpacity="0.5" strokeWidth="2" />
    {HERO_BURSTS.map(([cx, cy, r, delay]) => (
      <g key={cx} className="wk17ss-burst" style={{ animationDelay: `${delay}s` }} fill="none" stroke="#f5c451" strokeWidth="2.5" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, k) => {
          const from = heroAt(cx, cy, 0.35 * r, k * 30);
          const tip = heroAt(cx, cy, r, k * 30);
          return (
            <g key={k}>
              <path d={`M${from.x},${from.y} L${tip.x},${tip.y}`} />
              <circle cx={tip.x} cy={tip.y} r="2.5" fill="#f5c451" stroke="none" />
            </g>
          );
        })}
      </g>
    ))}
    <g className="wk17ss-wreath">
      {[0, 1].map((side) => (
        <g key={side} transform={side ? 'translate(800 0) scale(-1 1)' : undefined}>
          <path d={`M${HERO_STEM[0].x},${HERO_STEM[0].y} A62,62 0 0 1 ${HERO_STEM[1].x},${HERO_STEM[1].y}`} fill="none" stroke="#b8811f" strokeWidth="2.5" />
          {HERO_LEAVES.map((l, i) => (
            <ellipse key={i} cx={l.x} cy={l.y} rx="10" ry="4" transform={`rotate(${l.rot} ${l.x} ${l.y})`} fill="url(#wk17ss-gold)" />
          ))}
        </g>
      ))}
    </g>
    <g className="wk17ss-ball">
      <g transform="rotate(-20 400 128)">
        <ellipse cx="400" cy="128" rx="30" ry="17" fill="url(#wk17ss-gold)" stroke="#8a5a12" strokeWidth="1" />
        <path d="M378,128 H422 M388,122 V134 M396,122 V134 M404,122 V134 M412,122 V134" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
    {HERO_DAYS.map((d, i) => (
      <g key={d.day} className="wk17ss-plaque" style={{ animationDelay: `${(i + 1) / 10}s` }}>
        <rect x={d.x - 56} y="50" width="112" height="56" rx="10" fill="#0b1020" fillOpacity="0.9" stroke="#f5c451" strokeWidth="1.5" />
        <text x={d.x} y="73" textAnchor="middle" fill="#f5c451" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="22">{d.day}</text>
        <text x={d.x} y="95" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="17">{d.games === 1 ? '1 game' : `${d.games} games`}</text>
      </g>
    ))}
    <text x="400" y="30" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="17" letterSpacing="4">THE DARKNESS REPORT</text>
    <rect x="120" y="228" width="560" height="62" rx="14" fill="rgba(3,8,20,0.86)" stroke="rgba(245,196,81,0.45)" />
    <g clipPath="url(#wk17ss-plate)">
      <g className="wk17ss-glint">
        <path d="M80,228 H104 L84,290 H60 Z" fill="#ffffff" fillOpacity="0.5" />
      </g>
    </g>
    <text x="400" y="256" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="24" letterSpacing="1">WEEK 17 START/SIT</text>
    <text x="400" y="278" textAnchor="middle" fill="#f5c451" fontFamily="system-ui, sans-serif" fontWeight="600" fontSize="17" letterSpacing="1.5">THE CHAMPIONSHIP EDITION</text>
  </Box>
);

// Generated from docs/editorial/week17-rulings.md and the week's dump. Games are in kickoff order.
// Game call items are [name, position, why, rank, flag]. flag is a Darkness Ruling id (C4).
// Injury board rows are [name, position, team, status, pivot, tone, ruling].
// D/ST rows are [d/st, opponent, opp implied, verdict, why].
const GAMES = [
  {
    id: 'bal-cin',
    slot: 'thu',
    title: 'Ravens at Bengals',
    kick: 'Thu 8:15p',
    when: 'Thursday Night · 8:15p ET',
    away: 'BAL',
    home: 'CIN',
    awayPts: 20,
    homePts: 31.5,
    line: 'CIN -11.5',
    total: 51.5,
    weather: '34F, wind 2, mostly cloudy',
    rain: false,
    read: 'Cincinnati is an 11.5-point favorite over Baltimore on Thursday in a 51.5 total, implied for 31.5, and Baltimore for 20.0. Lamar Jackson is out. He is on IR (thumb) and will not play again this season, and the engine still projects 17.3. Joe Burrow (QB2) is a start with 21.5 last week and 22.3 a game, and Baltimore allows the 8th-most QB points. Chase Brown (RB11) is a start. He is back from the ankle sprain that kept him out of Week 16, with full practices and no injury designation, per ESPN, and Cincinnati is implied for 31.5, the highest on the slate, though Baltimore allows the 7th-fewest RB points. Ja\'Marr Chase (WR2) is a start with 19.5 a game on a 29% target share, though 5 targets for 14.0 last week. Tee Higgins (WR13) is a start with 16.9 a game, though 2 targets for 7.3 last week. Zay Flowers (WR15) is a start with 10 targets in each of his last two games, for 10.4 and 10.9, though Cincinnati allows the 15th-fewest WR points.',
    fpa: 'BAL offense vs CIN D: QB 10, RB 23, WR 18, TE 5 · CIN offense vs BAL D: QB 8, RB 26, WR 13, TE 8',
    start: [
      ['Joe Burrow', 'QB', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate, and Baltimore allows the 8th-most QB points; 21.5 last week, 22.3 a game.', 'QB2', 'C2'],
      ['Chase Brown', 'RB', 'Back from the ankle sprain that kept him out of Week 16, with full practices this week and no injury designation, per ESPN; Cincinnati is implied for 31.5 on Thursday, the highest on the slate, though Baltimore allows the 7th-fewest RB points.', 'RB11', 'C51'],
      ['Ja\'Marr Chase', 'WR', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate; 19.5 a game on a 29% target share, though 5 targets for 14.0 last week.', 'WR2', 'C82'],
      ['Tee Higgins', 'WR', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate; 16.9 a game, though 2 targets for 7.3 last week.', 'WR13', 'C93'],
      ['Zay Flowers', 'WR', '10 targets in each of his last two games, for 10.4 and 10.9, with a 29% target share on the season; Baltimore is an 11.5-point underdog on Thursday, though Cincinnati allows the 15th-fewest WR points.', 'WR15', 'C95'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Jacoby Brissett', 'QB', 'The starter with Lamar Jackson on IR; 12.0 last week, and Baltimore is an 11.5-point underdog on Thursday, though Cincinnati allows the 10th-most QB points.', null, 'C23'],
      ['Lamar Jackson', 'QB', 'OUT. On IR (thumb) and will not play again this season; the engine still projects 17.3.', null, 'C37'],
      ['Samaje Perine', 'RB', '20 carries on 72% of the snaps for 31.6 last week with Chase Brown out; a part-time role again with Chase Brown back.', null, 'C51'],
      ['Derrick Henry', 'RB', '17 carries on 46% of the snaps for 0.4 last week, and Baltimore is an 11.5-point underdog on Thursday; Cincinnati allows the 10th-fewest RB points.', 'RB27', 'C67'],
      ['Justice Hill', 'RB', '16 carries on 54% of the snaps for 17.3 last week, his fifth straight game above 12, but 5.1 carries a game.', null, 'C67'],
      ['Ja\'Kobi Lane', 'WR', '7 targets in each of his last two games, for 10.3 and 12.8, but a 14% target share on the season.', null, 'C130'],
      ['Mark Andrews', 'TE', '6 targets for 8.9 last week and Cincinnati allows the 5th-most TE points, but 6.6 a game.', 'TE14', 'C153'],
    ],
    also: null,
  },
  {
    id: 'was-jax',
    slot: 'intl',
    title: 'Commanders at Jaguars',
    kick: 'Sat 4:30p',
    when: 'Saturday · 4:30p ET',
    away: 'WAS',
    home: 'JAX',
    awayPts: 18.5,
    homePts: 25,
    line: 'JAX -6.5',
    total: 43.5,
    weather: '66F, wind 5, sunny',
    rain: false,
    read: 'Jacksonville is a 6.5-point favorite over Washington on Saturday in a 43.5 total, implied for 25.0, and Washington for 18.5. Terry McLaurin is out. He is on IR after surgery on a torn patellar tendon, and the engine still projects 11.1. Trevor Lawrence (QB10) is a start with 16.8 a game, though 13.6 last week in his return from a concussion. Brenton Strange (TE11) is a start with 5 targets for 7.5 last week. Washington\'s defense allows the 2nd-most TE points. Bhayshul Tuten (RB20) is a flex with 15.0 a game on 16.5 carries. Jacksonville is implied for 25.0 on Saturday, though Washington allows the 9th-fewest RB points. Jakobi Meyers (WR24) is a flex with 15.6 last week, after 0.0 in Week 15 with Trevor Lawrence out. Parker Washington (WR29) is a flex with 8 and 7 targets in his two games back from a shoulder injury. Antonio Williams (WR18) is a flex with 14.6 and 21.3 his last two games, and Jacksonville allows the 7th-most WR points.',
    fpa: 'WAS offense vs JAX D: QB 24, RB 32, WR 7, TE 24 · JAX offense vs WAS D: QB 9, RB 24, WR 12, TE 2',
    start: [
      ['Trevor Lawrence', 'QB', 'Jacksonville is implied for 25.0 on Saturday and Washington allows the 9th-most QB points; 16.8 a game, though 13.6 last week in his return from a concussion.', 'QB10', 'C10'],
      ['Brenton Strange', 'TE', 'Washington allows the 2nd-most TE points and Jacksonville is implied for 25.0 on Saturday; 5 targets for 7.5 last week, 7.7 a game.', 'TE11', 'C150'],
    ],
    flex: [
      ['Bhayshul Tuten', 'RB', '15 carries on 40% of the snaps for 11.5 last week, 15.0 a game on 16.5 carries; Jacksonville is implied for 25.0 on Saturday, though Washington allows the 9th-fewest RB points.', 'RB20', 'C60'],
      ['Antonio Williams', 'WR', '14.6 and 21.3 his last two games; Jacksonville allows the 7th-most WR points, and Stefon Diggs was not on the field for the open part of Wednesday\'s practice (illness), though Washington is implied for 18.5 on Saturday.', 'WR18', 'C98'],
      ['Jakobi Meyers', 'WR', '17.3 and 23.8 in Weeks 13 and 14 and 15.6 last week, after 0.0 in Week 15 with Trevor Lawrence out; Jacksonville is implied for 25.0 on Saturday and Washington allows the 12th-most WR points, though he had 4 targets last week.', 'WR24', 'C104'],
      ['Parker Washington', 'WR', '8 and 7 targets in his two games back from a shoulder injury, with a 27% target share on the season; Washington allows the 12th-most WR points, though he scored 8.3 and 1.4 in those two games.', 'WR29', 'C109'],
    ],
    watch: [],
    sit: [
      ['Jayden Daniels', 'QB', '14.7, 13.8 and 13.4 his last three games; Jacksonville allows the 9th-fewest QB points, and Washington is implied for 18.5 on Saturday.', null, 'C19'],
      ['J.K. Dobbins', 'RB', '13 carries on 33% of the snaps for 9.9 last week.', null, 'C60'],
      ['Jacory Croskey-Merritt', 'RB', '23 carries on 60% of the snaps for 21.2 last week, but 1.4 the game before, and Jacksonville allows the fewest RB points.', null, 'C70'],
      ['Stefon Diggs', 'WR', 'Not on the field for the open part of Wednesday\'s practice (illness), per ESPN, and questionable in our data; 1 target for 1.7 last week.', null, 'C118'],
      ['Brian Thomas Jr.', 'WR', 'Not seen at Wednesday\'s practice (hamstring), per ESPN, and questionable in our data; 0.0, 2.0, 0.0 and 3.5 his last four games.', null, 'C120'],
      ['Terry McLaurin', 'WR', 'OUT. On IR after surgery on a torn patellar tendon; the engine still projects 11.1.', null, 'C135'],
    ],
    also: 'Sonny Styles is on the IDP board.',
  },
  {
    id: 'kc-lac',
    slot: 'intl',
    title: 'Chiefs at Chargers',
    kick: 'Sat 8:00p',
    when: 'Saturday Night · 8:00p ET',
    away: 'KC',
    home: 'LAC',
    awayPts: 25.5,
    homePts: 18,
    line: 'KC -7.5',
    total: 43.5,
    weather: 'Dome',
    rain: false,
    read: 'Kansas City is a 7.5-point favorite over the Chargers on Saturday night in a 43.5 total, implied for 25.5, and the Chargers for 18.0. Kenneth Walker III (RB3) is a start with 20 carries on 70% of the snaps for 17.1 last week, and 22.3 a game on 20.3 carries. The Chargers allow the 5th-most RB points. Rashee Rice (WR17) is a flex with 9 targets for 19.6 last week, with Xavier Worthy not practicing Wednesday (shoulder), though 9.2, 5.5 and 2.7 his three games before. Travis Kelce (TE4) is a start with 10 targets for 12.0 last week, and 12.9 a game. The Kansas City Chiefs (DST5) defense is a start with 17 last week and 9.7 a game. Omarion Hampton (RB24) is a flex with 23 carries on 68% of the snaps last week, though for 10.8. Kansas City allows the 5th-fewest RB points. Justin Herbert (QB13) is a sit. He had 32.6, 22.4 and 19.9 in his last three games, but Kansas City allows the 2nd-fewest QB points. Xavier Worthy is a sit, questionable in our data after not practicing Wednesday (shoulder), per ESPN.',
    fpa: 'KC offense vs LAC D: QB 20, RB 5, WR 16, TE 22 · LAC offense vs KC D: QB 31, RB 28, WR 32, TE 6',
    start: [
      ['Kenneth Walker III', 'RB', '20 carries on 70% of the snaps for 17.1 last week, 22.3 a game on 20.3 carries; the Chargers allow the 5th-most RB points, and Kansas City is implied for 25.5 on Saturday.', 'RB3', 'C43'],
      ['Travis Kelce', 'TE', '10 targets on 82% of the snaps for 12.0 last week, 12.9 a game; Kansas City is implied for 25.5 on Saturday, though the Chargers allow the 11th-fewest TE points.', 'TE4', 'C143'],
      ['Kansas City Chiefs', 'DEF', 'The Chargers are implied for 18.0 on Saturday; 17 last week, 9.7 a game.', 'DST5', 'C171'],
    ],
    flex: [
      ['Omarion Hampton', 'RB', '23 carries on 68% of the snaps last week, though for 10.8; Kansas City allows the 5th-fewest RB points, and the Chargers are implied for 18.0 on Saturday.', 'RB24', 'C64'],
      ['Rashee Rice', 'WR', '9 targets for 19.6 last week, and Kansas City is implied for 25.5 on Saturday with Xavier Worthy not practicing Wednesday (shoulder), though 9.2, 5.5 and 2.7 his three games before.', 'WR17', 'C97'],
    ],
    watch: [],
    sit: [
      ['Justin Herbert', 'QB', '32.6, 22.4 and 19.9 his last three games, but Kansas City allows the 2nd-fewest QB points and the Chargers are implied for 18.0 on Saturday.', 'QB13', 'C13'],
      ['Patrick Mahomes', 'QB', 'Kansas City is implied for 25.5 on Saturday, but 13.2, 13.9, 6.5 and 13.8 his last four games, and the Chargers allow the 13th-fewest QB points.', null, 'C16'],
      ['Emmett Johnson', 'RB', '4 carries on 34% of the snaps last week.', null, 'C43'],
      ['Xavier Worthy', 'WR', 'Not practicing Wednesday (shoulder), per ESPN, and questionable in our data; 0.0, 2.2 and 0.2 his last three games.', null, 'C119'],
      ['Ladd McConkey', 'WR', 'Kansas City allows the fewest WR points; 6 targets for 10.2 last week.', null, 'C122'],
      ['Quentin Johnston', 'WR', '24.6, 12.2 and 15.4 his last three games, but Kansas City allows the fewest WR points and the Chargers are implied for 18.0 on Saturday.', null, 'C122'],
      ['David Njoku', 'TE', '5 targets on 41% of the snaps for 4.1 last week.', null, 'C161'],
      ['Charlie Kolar', 'TE', '4 targets on 59% of the snaps for 7.4 last week.', null, 'C161'],
    ],
    also: 'Drue Tranquill is on the IDP board.',
  },
  {
    id: 'buf-mia',
    slot: 'one',
    title: 'Bills at Dolphins',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'BUF',
    home: 'MIA',
    awayPts: 29.5,
    homePts: 14,
    line: 'BUF -15.5',
    total: 43.5,
    weather: '73F, wind 6, sunny',
    rain: false,
    read: 'Buffalo is a 15.5-point favorite over Miami on Sunday in a 43.5 total, implied for 29.5, and Miami for 14.0. Malik Willis is out. He is on IR with core-muscle surgery planned, and the engine still projects 10.6. De\'Von Achane is out. He is on IR (knee), and the engine still projects 14.0. Malik Washington is out. He is on IR (knee), and the engine still projects 8.6. Josh Allen (QB1) is a start with 23.6 a game on 6.8 carries, and Miami allows the 12th-most QB points. James Cook III (RB6) is a start with 18.2 a game on 20.4 carries. Khalil Shakir (WR10) is a start with 20.0, 21.3, 25.0 and 23.3 his last four games. DJ Moore (WR25) is a flex if active. He did not take part in Wednesday\'s walk-through (knee) and is questionable in our data. Dalton Kincaid (TE10) is a start with 8 targets for 18.1 last week. The Buffalo Bills (DST7) defense is a start, though 6.7 a game and 5 or fewer in each of the last four weeks.',
    fpa: 'BUF offense vs MIA D: QB 12, RB 9, WR 22, TE 13 · MIA offense vs BUF D: QB 16, RB 12, WR 11, TE 21',
    start: [
      ['Josh Allen', 'QB', '35.1, 32.5 and 26.1 his last three games, 23.6 a game on 6.8 carries; Buffalo is implied for 29.5, the second-highest on the slate, and Miami allows the 12th-most QB points.', 'QB1', 'C1'],
      ['James Cook III', 'RB', 'Buffalo is implied for 29.5, the second-highest on the slate, and Miami allows the 9th-most RB points; 18.2 a game on 20.4 carries, though he played 54% of the snaps last week and Buffalo is a 15.5-point favorite.', 'RB6', 'C46'],
      ['Khalil Shakir', 'WR', '20.0, 21.3, 25.0 and 23.3 his last four games, with 10 targets last week; Buffalo is implied for 29.5, the second-highest on the slate, though Miami allows the 11th-fewest WR points.', 'WR10', 'C90'],
      ['Dalton Kincaid', 'TE', '8 targets for 18.1 last week, and Buffalo is implied for 29.5, the second-highest on the slate, though he played 60% of the snaps and was limited in Wednesday\'s walk-through (hip).', 'TE10', 'C149'],
      ['Buffalo Bills', 'DEF', 'Miami is implied for 14.0, the second-lowest on the slate, with Kyle McCord in line to start, though 6.7 a game and 5 or fewer in each of the last four weeks.', 'DST7', 'C173'],
    ],
    flex: [],
    watch: [
      ['DJ Moore', 'WR', 'FLEX if active. Did not take part in Wednesday\'s walk-through (knee) and questionable in our data; 20.0, 29.3 and 14.0 his last three games, and Buffalo is implied for 29.5, the second-highest on the slate.', 'WR25', 'C105'],
    ],
    sit: [
      ['Kyle McCord', 'QB', 'In line to start with Malik Willis on IR; 18.1 on 100% of the snaps in Week 14, his last game, but Miami is implied for 14.0, the second-lowest on the slate.', null, 'C26'],
      ['Malik Willis', 'QB', 'OUT. On IR with core-muscle surgery planned; the engine still projects 10.6.', null, 'C40'],
      ['Ollie Gordon II', 'RB', '16 carries and 4 targets on 76% of the snaps for 15.8 last week in his return, but he was limited Wednesday (ankle) and is questionable in our data, and Miami is implied for 14.0, the second-lowest on the slate.', 'RB26', 'C66'],
      ['De\'Von Achane', 'RB', 'OUT. On IR (knee); the engine still projects 14.0.', null, 'C76'],
      ['Keon Coleman', 'WR', '4 targets on 69% of the snaps for 2.2 last week.', null, 'C105'],
      ['Caleb Douglas', 'WR', '13 targets for 26.0 last week, but 3.6 the game before, Kyle McCord is in line to start at quarterback, and Miami is implied for 14.0, the second-lowest on the slate.', null, 'C114'],
      ['Malik Washington', 'WR', 'OUT. On IR (knee); the engine still projects 8.6.', null, 'C139'],
    ],
    also: null,
  },
  {
    id: 'ind-cle',
    slot: 'one',
    title: 'Colts at Browns',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'IND',
    home: 'CLE',
    awayPts: 17.75,
    homePts: 23.75,
    line: 'CLE -6',
    total: 41.5,
    weather: '40F, wind 7, sunny',
    rain: false,
    read: 'Cleveland is a 6-point favorite over Indianapolis on Sunday in a 41.5 total, implied for 23.75, and Indianapolis for 17.75. Deshaun Watson is out. He is on IR after knee surgery, and the engine still projects 15.9. Alec Pierce is out. He is on IR (heel), and the engine still projects 8.4. Anthony Richardson Sr. (QB12) is a start with 17.4, 26.5, 16.4 and 16.4 in his last four games, on 13, 9, 8 and 10 carries, though Cleveland allows the 7th-fewest QB points. Jonathan Taylor (RB10) is a start with 16.8 a game on 17.6 carries, though 13 carries on 68% of the snaps for 13.5 last week. Tyler Warren (TE6) is a start with 10 targets in each of his last two games, for 12.5 and 21.3. Cleveland allows the 16th-most TE points. Harold Fannin Jr. (TE5) is a start with at least 7 targets in each of his last four games and 12.4 a game. The Cleveland Browns (DST4) defense is a start, with 18 last week and 8.9 a game.',
    fpa: 'IND offense vs CLE D: QB 26, RB 20, WR 24, TE 16 · CLE offense vs IND D: QB 14, RB 11, WR 20, TE 14',
    start: [
      ['Anthony Richardson Sr.', 'QB', '17.4, 26.5, 16.4 and 16.4 his last four games on 13, 9, 8 and 10 carries, though Cleveland allows the 7th-fewest QB points and Indianapolis is implied for 17.75.', 'QB12', 'C12'],
      ['Jonathan Taylor', 'RB', '16.8 a game on 17.6 carries, though 13 carries on 68% of the snaps for 13.5 last week and 9.6 the game before; Cleveland allows the 13th-fewest RB points, and Indianapolis is implied for 17.75.', 'RB10', 'C50'],
      ['Harold Fannin Jr.', 'TE', 'At least 7 targets in each of his last four games, 12.4 a game; Indianapolis allows the 14th-most TE points.', 'TE5', 'C144'],
      ['Tyler Warren', 'TE', '10 targets in each of his last two games, for 12.5 and 21.3; Cleveland allows the 16th-most TE points, though Indianapolis is implied for 17.75.', 'TE6', 'C145'],
      ['Cleveland Browns', 'DEF', 'Indianapolis is implied for 17.75; 18 last week, 8.9 a game.', 'DST4', 'C170'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Shedeur Sanders', 'QB', 'First on the depth chart with Deshaun Watson on IR; 14.7 last week and 4.5 the game before, though Cleveland is implied for 23.75 and Indianapolis allows the 14th-most QB points.', null, 'C24'],
      ['Deshaun Watson', 'QB', 'OUT. On IR after knee surgery; the engine still projects 15.9.', null, 'C36'],
      ['Quinshon Judkins', 'RB', '9 carries on 19% of the snaps last week in his return from a two-game absence.', null, 'C73'],
      ['Dylan Sampson', 'RB', '8 carries and 5 targets on 69% of the snaps for 8.6 last week.', null, 'C73'],
      ['KC Concepcion', 'WR', '5.6 and 5.5 his last two games, and Indianapolis allows the 13th-fewest WR points.', null, 'C128'],
      ['Denzel Boston', 'WR', '6 targets on 88% of the snaps for 18.9 last week, but 2.9, 3.2 and 2.6 the three games before.', null, 'C128'],
      ['Alec Pierce', 'WR', 'OUT. On IR (heel); the engine still projects 8.4.', null, 'C138'],
    ],
    also: null,
  },
  {
    id: 'lar-tb',
    slot: 'one',
    title: 'Rams at Buccaneers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'LAR',
    home: 'TB',
    awayPts: 22,
    homePts: 18.5,
    line: 'LAR -3.5',
    total: 40.5,
    weather: '69F, wind 6, sunny',
    rain: false,
    read: 'The Rams are a 3.5-point favorite over Tampa Bay on Sunday in a 40.5 total, implied for 22.0, and Tampa Bay for 18.5. Puka Nacua is out. He is on IR (knee and toe), and the engine still projects 23.4. Davante Adams is out. He is on IR (hamstring), and the engine still projects 13.7. Bucky Irving is out. He is listed as out in our data, has not played since Week 14, and the engine still projects 15.8. Blake Corum (RB18) is a flex with 15.5 last week, and 27 carries for 23.4 the game before, though Tampa Bay allows the 6th-fewest RB points. Konata Mumpfield (WR27) is a flex with 13.3 last week and 16.9 the game before, though Tampa Bay allows the 12th-fewest WR points. Sean Tucker (RB12) is a start with 30 carries on 71% of the snaps for 21.9 last week, with Bucky Irving out. The Rams allow the 2nd-fewest RB points, though, and Tampa Bay is implied for 18.5. Emeka Egbuka (WR28) is a flex with 9 targets for 22.9 last week, though the Rams allow the 6th-fewest WR points.',
    fpa: 'LAR offense vs TB D: QB 28, RB 27, WR 21, TE 9 · TB offense vs LAR D: QB 23, RB 31, WR 27, TE 31',
    start: [
      ['Sean Tucker', 'RB', '30 carries on 71% of the snaps for 21.9 last week and 21 carries for 21.3 the game before, with Bucky Irving out, and Irving is listed as out in our data; the Rams allow the 2nd-fewest RB points, though, and Tampa Bay is implied for 18.5.', 'RB12', 'C52'],
    ],
    flex: [
      ['Blake Corum', 'RB', '13 carries and 4 targets on 53% of the snaps for 15.5 last week, and 27 carries for 23.4 the game before, though Tampa Bay allows the 6th-fewest RB points.', 'RB18', 'C58'],
      ['Konata Mumpfield', 'WR', '12 targets on 87% of the snaps for 13.3 last week and 16.9 the game before, with Puka Nacua and Davante Adams on IR, though Tampa Bay allows the 12th-fewest WR points.', 'WR27', 'C107'],
      ['Emeka Egbuka', 'WR', '9 targets for 22.9 last week, with a 22% target share on the season, though the Rams allow the 6th-fewest WR points and Tampa Bay is implied for 18.5.', 'WR28', 'C108'],
    ],
    watch: [],
    sit: [
      ['Matthew Stafford', 'QB', '3.6 last week with Puka Nacua and Davante Adams on IR; 13.3 a game, and Tampa Bay allows the 5th-fewest QB points.', null, 'C21'],
      ['Baker Mayfield', 'QB', '14.1 last week and 3.9 the game before, 12.5 a game; the Rams allow the 10th-fewest QB points, and Tampa Bay is implied for 18.5.', null, 'C22'],
      ['Kyren Williams', 'RB', '4 carries and 9 targets on 69% of the snaps for 10.6 last week.', null, 'C58'],
      ['Bucky Irving', 'RB', 'OUT. Listed as out in our data and absent from Wednesday\'s walkthrough (ankle and a personal matter); he has not played since Week 14, and the engine still projects 15.8.', null, 'C75'],
      ['Puka Nacua', 'WR', 'OUT. On IR (knee and toe); the engine still projects 23.4.', null, 'C132'],
      ['Davante Adams', 'WR', 'OUT. On IR (hamstring) and will not practice this week, his coach said Wednesday; the engine still projects 13.7.', null, 'C133'],
      ['Colby Parkinson', 'TE', '10 targets for 15.1 two games ago and Tampa Bay allows the 9th-most TE points, but 5 targets for 7.0 last week, and he was limited Wednesday (hip).', null, 'C158'],
      ['Cade Otton', 'TE', '2 targets in each of his last two games, and the Rams allow the 2nd-fewest TE points.', null, 'C162'],
    ],
    also: null,
  },
  {
    id: 'min-nyj',
    slot: 'one',
    title: 'Vikings at Jets',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'MIN',
    home: 'NYJ',
    awayPts: 21.5,
    homePts: 17,
    line: 'MIN -4.5',
    total: 38.5,
    weather: '39F, wind 10, sunny',
    rain: false,
    read: 'Minnesota is a 4.5-point favorite over the Jets on Sunday in a 38.5 total, implied for 21.5, and the Jets for 17.0. Justin Jefferson (WR8) is a start with 10 targets on 97% of the snaps for 11.9 last week, though the Jets allow the 5th-fewest WR points. T.J. Hockenson (TE8) is a start with 8, 8 and 9 targets his last three games, and 11.6 a game. The Jets allow the 15th-most TE points. The Minnesota Vikings (DST2) defense is a start. The Jets are implied for 17.0, the third-lowest on the slate, and Geno Smith is questionable in our data (knee). The defense averages 12.6 a game, though 5 and 8 the last two weeks. Garrett Wilson (WR23) is a flex with 8 targets in each of his last three games, for 9.6, 17.7 and 25.6, though Minnesota allows the 3rd-fewest WR points.',
    fpa: 'MIN offense vs NYJ D: QB 17, RB 14, WR 28, TE 15 · NYJ offense vs MIN D: QB 32, RB 25, WR 30, TE 27',
    start: [
      ['Justin Jefferson', 'WR', '10 targets on 97% of the snaps for 11.9 last week, with a 32% target share on the season, though the Jets allow the 5th-fewest WR points in a 38.5 total.', 'WR8', 'C88'],
      ['T.J. Hockenson', 'TE', '8, 8 and 9 targets his last three games, 11.6 a game; the Jets allow the 15th-most TE points.', 'TE8', 'C147'],
      ['Minnesota Vikings', 'DEF', 'The Jets are implied for 17.0, the third-lowest on the slate, and Geno Smith is questionable in our data (knee); 12.6 a game, though 5 and 8 the last two weeks.', 'DST2', 'C168'],
    ],
    flex: [
      ['Garrett Wilson', 'WR', '8 targets in each of his last three games, for 9.6, 17.7 and 25.6, though Minnesota allows the 3rd-fewest WR points and Geno Smith is questionable in our data (knee).', 'WR23', 'C103'],
    ],
    watch: [],
    sit: [
      ['Kirk Cousins', 'QB', '13.3 last week and 4.5 two games before; the Jets allow the 16th-fewest QB points in a 38.5 total, tied for the lowest total on the slate.', null, 'C20'],
      ['Geno Smith', 'QB', 'Limited Wednesday (knee) and questionable in our data after leaving last week\'s game in the first quarter; Minnesota allows the fewest QB points, and the Jets are implied for 17.0, the third-lowest on the slate.', null, 'C32'],
      ['Cade Klubnik', 'QB', '19.1 on 88% of the snaps last week in relief; the starter only if Geno Smith is not ready.', null, 'C32'],
      ['Aaron Jones Sr.', 'RB', '13 carries on 55% of the snaps for 12.5 last week and the Jets allow the 14th-most RB points, but 9.7 and 9.3 the two games before in a split with Jordan Mason.', 'RB25', 'C65'],
      ['Jordan Mason', 'RB', '10 carries on 32% of the snaps for 8.5 last week.', null, 'C65'],
      ['Braelon Allen', 'RB', '24 carries for 20.6 and 20 carries for 20.0 his last two games, but he played 39% of the snaps last week to Breece Hall\'s 60%, and Minnesota allows the 8th-fewest RB points.', null, 'C69'],
      ['Breece Hall', 'RB', '21 carries on 60% of the snaps last week, for 8.0.', null, 'C69'],
      ['Omar Cooper Jr.', 'WR', '4 targets on 48% of the snaps for 16.2 last week, after 4.9 and 2.4 his two games before.', null, 'C103'],
      ['Jordan Addison', 'WR', '7 targets on 92% of the snaps for 7.2 last week; the Jets allow the 5th-fewest WR points.', null, 'C123'],
    ],
    also: 'Blake Cashman is on the IDP board.',
  },
  {
    id: 'no-atl',
    slot: 'one',
    title: 'Saints at Falcons',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'NO',
    home: 'ATL',
    awayPts: 24,
    homePts: 21.5,
    line: 'NO -2.5',
    total: 45.5,
    weather: 'Retractable roof; 51F and mostly cloudy outside',
    rain: false,
    read: 'New Orleans is a 2.5-point favorite over Atlanta on Sunday in a 45.5 total, implied for 24.0, and Atlanta for 21.5. Tyler Shough is out. He is on IR (shoulder), and the engine still projects 19.5. Spencer Rattler (QB7) is a start. He is the starter for the rest of the regular season, with 24.5 last week. Audric Estime (RB19) is a flex if active. He did not take part in Wednesday\'s walkthrough (illness) and is questionable in our data. Travis Etienne Jr. (RB16) is a flex with 14 carries on 48% of the snaps last week, though for 6.7 in a split with Audric Estime. Chris Olave (WR7) is a start with 27.6, 19.4 and 16.9 his last three games. Bijan Robinson (RB4) is a start, averaging 18.9 a game on 18.4 carries, and he said he will play after missing Week 16. Drake London (WR30) is a flex if active. He was limited Wednesday and is still in the concussion protocol, though trending in the right direction, his coach said. Kyle Pitts Sr. (TE12) is a start with 6 targets on 86% of the snaps last week.',
    fpa: 'NO offense vs ATL D: QB 15, RB 4, WR 9, TE 19 · ATL offense vs NO D: QB 19, RB 1, WR 26, TE 11',
    start: [
      ['Spencer Rattler', 'QB', 'The starter for the rest of the regular season with Tyler Shough on IR; 30.9 in Week 14 and 24.5 last week, and New Orleans is implied for 24.0, though 13.1 and 13.8 in his other two games of the last four.', 'QB7', 'C7'],
      ['Bijan Robinson', 'RB', 'Full practice Wednesday (knee), and he said he will play after missing Week 16; New Orleans allows the most RB points, and he averages 18.9 a game on 18.4 carries.', 'RB4', 'C44'],
      ['Chris Olave', 'WR', '27.6, 19.4 and 16.9 his last three games, after 1.9 in Spencer Rattler\'s first start of the season; Atlanta allows the 9th-most WR points, and New Orleans is implied for 24.0.', 'WR7', 'C87'],
      ['Kyle Pitts Sr.', 'TE', '6 targets on 86% of the snaps last week and New Orleans allows the 11th-most TE points, though he was limited Wednesday (foot), a listing he has played through three weeks running, and Daniel Jones starts at quarterback.', 'TE12', 'C151'],
    ],
    flex: [
      ['Travis Etienne Jr.', 'RB', 'Atlanta allows the 4th-most RB points and New Orleans is implied for 24.0; 14 carries on 48% of the snaps last week, though for 6.7 in a split with Audric Estime.', 'RB16', 'C56'],
    ],
    watch: [
      ['Audric Estime', 'RB', 'FLEX if active. Did not take part in Wednesday\'s walkthrough (illness) and questionable in our data; 21.3 and 23.7 his last two games, with 15 carries on 45% of the snaps last week, and Atlanta allows the 4th-most RB points.', 'RB19', 'C59'],
      ['Drake London', 'WR', 'FLEX if active. Limited Wednesday and still in the concussion protocol, though trending in the right direction, his coach said; he left Week 15 on 28% of the snaps and did not play in Week 16, after 22.8 and 26.6 the two games before, and New Orleans allows the 7th-fewest WR points.', 'WR30', 'C110'],
    ],
    sit: [
      ['Daniel Jones', 'QB', 'Expected to start again; 5.8 on 100% of the snaps last week in his first start for Atlanta, and New Orleans allows the 14th-fewest QB points.', null, 'C31'],
      ['Tyler Shough', 'QB', 'OUT. On IR (shoulder); the engine still projects 19.5.', null, 'C34'],
      ['Brian Robinson Jr.', 'RB', '8 carries on 45% of the snaps last week with Bijan Robinson out.', null, 'C44'],
      ['Alvin Kamara', 'RB', '2 carries on 6% of the snaps last week.', null, 'C59'],
      ['Jahan Dotson', 'WR', '7 targets in each of his last two games, for 18.0 and 12.7; a flex only if London sits.', null, 'C110'],
      ['Jordyn Tyson', 'WR', '10 targets for 14.6 last week and Atlanta allows the 9th-most WR points, but 5.8, 11.6 and 7.8 his three games before.', null, 'C125'],
      ['Juwan Johnson', 'TE', '1 target on 34% of the snaps last week, though for 11.2; Atlanta allows the 14th-fewest TE points.', null, 'C156'],
    ],
    also: null,
  },
  {
    id: 'nyg-dal',
    slot: 'one',
    title: 'Giants at Cowboys',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'NYG',
    home: 'DAL',
    awayPts: 25.25,
    homePts: 28.25,
    line: 'DAL -3',
    total: 53.5,
    weather: 'Retractable roof; 69F, wind 15 and mostly sunny outside',
    rain: false,
    read: 'Dallas is a 3-point favorite over the Giants in a 53.5 total, implied for 28.25, and the Giants for 25.25. CeeDee Lamb (WR9) is a start if active, since he is in the concussion protocol. He averages 20.6 a game. Dak Prescott (QB3) is a start with 19.9 last week, and the Giants allow the 7th-most QB points, though Lamb is in the concussion protocol. Malik Nabers (WR11) is a start, though 8 targets for 6.6 last week. Isaiah Likely (TE3) is a start with 11 targets for 22.6 last week. Javonte Williams (RB14) is a flex, and the Giants allow the 16th-fewest RB points. Cam Skattebo (RB13) is a flex, and Dallas allows the 2nd-most RB points. George Pickens (WR3) is a start with 15 targets for 31.3 last week. Jameis Winston is a sit. He has not played more than 7% of the snaps in any of his last four games. Jaxson Dart is out. He is on IR (knee), and the engine still projects 19.7. J.J. McCarthy is out with a fractured right thumb. Jake Ferguson is out. He is on IR (knee), and the engine still projects 6.2.',
    fpa: 'NYG offense vs DAL D: QB 5, RB 2, WR 5, TE 18 · DAL offense vs NYG D: QB 7, RB 17, WR 19, TE 17',
    start: [
      ['Dak Prescott', 'QB', 'Dallas is implied for 28.25 in a 53.5 total, the highest total on the slate, and the Giants allow the 7th-most QB points; 28.0 two games ago and 19.9 last week, though CeeDee Lamb is in the concussion protocol.', 'QB3', 'C3'],
      ['George Pickens', 'WR', '15 targets for 31.3 last week; Dallas is implied for 28.25 in a 53.5 total, the highest total on the slate, and CeeDee Lamb is in the concussion protocol.', 'WR3', 'C83'],
      ['Malik Nabers', 'WR', 'Dallas allows the 5th-most WR points in a 53.5 total, the highest total on the slate; a 29% target share on the season, though 8 targets for 6.6 last week and Jameis Winston starts at quarterback.', 'WR11', 'C91'],
      ['Isaiah Likely', 'TE', '11 targets on 91% of the snaps for 22.6 last week, with a 26% target share on the season; the Giants are implied for 25.25 in a 53.5 total, the highest total on the slate, though Dallas allows the 15th-fewest TE points and Jameis Winston starts at quarterback.', 'TE3', 'C142'],
    ],
    flex: [
      ['Cam Skattebo', 'RB', 'Dallas allows the 2nd-most RB points and the Giants are implied for 25.25; his coach said Wednesday the plan is to lean on him, though he had 5 carries on 35% of the snaps for 4.3 last week.', 'RB13', 'C53'],
      ['Javonte Williams', 'RB', 'Dallas is implied for 28.25 and he played 80% of the snaps last week, though 7.6, 9.8 and 5.9 his last three games and the Giants allow the 16th-fewest RB points.', 'RB14', 'C54'],
    ],
    watch: [
      ['CeeDee Lamb', 'WR', 'START if active. In the concussion protocol and did not take part in Wednesday\'s walkthrough; 20.6 a game on a 31% target share, and Dallas is implied for 28.25.', 'WR9', 'C89'],
    ],
    sit: [
      ['Jameis Winston', 'QB', 'Confirmed as the starter with J.J. McCarthy out (thumb); Dallas allows the 5th-most QB points and the Giants are implied for 25.25, but he has not played more than 7% of the snaps in any of his last four games.', null, 'C25'],
      ['Jaxson Dart', 'QB', 'OUT. On IR (knee); the engine still projects 19.7.', null, 'C35'],
      ['J.J. McCarthy', 'QB', 'OUT. Out with a fractured right thumb, his coach confirmed Tuesday; the engine still projects 13.5.', null, 'C39'],
      ['Tyrone Tracy Jr.', 'RB', '10 carries on 60% of the snaps for 6.8 last week.', null, 'C53'],
      ['Ryan Flournoy', 'WR', '2 targets on 68% of the snaps for 0.0 last week.', null, 'C89'],
      ['Brevyn Spann-Ford', 'TE', '6 targets on 90% of the snaps for 21.3 last week with Jake Ferguson on IR, but 2.5, 4.6 and 3.5 his three games before.', null, 'C157'],
      ['Jake Ferguson', 'TE', 'OUT. On IR (knee); the engine still projects 6.2.', null, 'C166'],
    ],
    also: 'Arvell Reese is on the IDP board.',
  },
  {
    id: 'pit-ten',
    slot: 'one',
    title: 'Steelers at Titans',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'PIT',
    home: 'TEN',
    awayPts: 20.5,
    homePts: 18,
    line: 'PIT -2.5',
    total: 38.5,
    weather: '59F, wind 10, mostly cloudy',
    rain: false,
    read: 'Pittsburgh is a 2.5-point favorite over Tennessee in a 38.5 total, implied for 20.5, and Tennessee for 18.0. The Pittsburgh Steelers (DST3) defense is a start at 11.0 a game, with 13 and 11 the last two weeks. Tony Pollard (RB8) is a start with 19 carries and 5 targets for 20.5 last week. Pittsburgh allows the 16th-most RB points, though Tennessee is implied for 18.0. DK Metcalf (WR21) is a flex. Tennessee allows the most WR points, and he had 11 targets on 93% of the snaps last week, though for 8.7. Wan\'Dale Robinson is out. He is on IR (ankle), and the engine still projects 8.6. Drew Allar is a sit. He was named the starter with Mason Rudolph out (hamstring), and he had 6.8 on 17% of the snaps last week, his only game, though Tennessee allows the most QB points. Carnell Tate is a sit. He did not practice Wednesday (ankle) and is questionable in our data.',
    fpa: 'PIT offense vs TEN D: QB 1, RB 10, WR 1, TE 12 · TEN offense vs PIT D: QB 29, RB 16, WR 23, TE 32',
    start: [
      ['Tony Pollard', 'RB', '19 carries and 5 targets for 20.5 last week, and at least 90% of the snaps in each of his last four games; Pittsburgh allows the 16th-most RB points, though Tennessee is implied for 18.0.', 'RB8', 'C48'],
      ['Pittsburgh Steelers', 'DEF', 'Tennessee is implied for 18.0 in a 38.5 total; 11.0 a game, with 13 and 11 the last two weeks.', 'DST3', 'C169'],
    ],
    flex: [
      ['DK Metcalf', 'WR', 'Tennessee allows the most WR points and he had 11 targets on 93% of the snaps last week, though for 8.7, and Drew Allar starts at quarterback.', 'WR21', 'C101'],
    ],
    watch: [],
    sit: [
      ['Cam Ward', 'QB', '8.5 last week; Pittsburgh allows the 4th-fewest QB points, Tennessee is implied for 18.0, and Carnell Tate did not practice Wednesday (ankle).', null, 'C18'],
      ['Drew Allar', 'QB', 'Named the starter with Mason Rudolph out (hamstring) and Will Howard back on the bench; 6.8 on 17% of the snaps last week, his only game, though Tennessee allows the most QB points.', null, 'C30'],
      ['Jaylen Warren', 'RB', '13 carries in each of his last three games, for 9.4, 4.9 and 4.1; Tennessee allows the 10th-most RB points, though Drew Allar starts at quarterback.', null, 'C71'],
      ['Carnell Tate', 'WR', 'Did not practice Wednesday (ankle) after missing Week 16, and questionable in our data; Pittsburgh allows the 10th-fewest WR points, and Tennessee is implied for 18.0.', null, 'C115'],
      ['Calvin Ridley', 'WR', '9 targets on 87% of the snaps for 16.1 last week with Tate out, but 0.0 and 2.2 the two games before.', null, 'C115'],
      ['Elic Ayomanor', 'WR', '6 targets on 98% of the snaps for 7.2 last week.', null, 'C115'],
      ['Wan\'Dale Robinson', 'WR', 'OUT. On IR (ankle); the engine still projects 8.6.', null, 'C136'],
      ['Pat Freiermuth', 'TE', 'Limited Wednesday (knee and hamstring) after missing Week 16, and questionable in our data.', null, 'C159'],
    ],
    also: 'Anthony Hill Jr. is on the IDP board.',
  },
  {
    id: 'sea-car',
    slot: 'one',
    title: 'Seahawks at Panthers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'SEA',
    home: 'CAR',
    awayPts: 24.5,
    homePts: 21,
    line: 'SEA -3.5',
    total: 45.5,
    weather: '49F, wind 3, mostly sunny',
    rain: false,
    read: 'Seattle is a 3.5-point favorite over Carolina in a 45.5 total, implied for 24.5, and Carolina for 21.0. Zach Charbonnet (RB15) is a flex if active. He had a full practice Wednesday after missing last week, though it is unclear whether he has cleared the concussion protocol, per ESPN. Carolina allows the 3rd-most RB points. Emanuel Wilson is a sit. He had 24 carries on 69% of the snaps for 13.9 last week in Charbonnet\'s place, and he was limited Wednesday (shoulder). Jaxon Smith-Njigba (WR1) is a start with 11 targets for 27.2 last week, and Carolina allows the 3rd-most WR points. The Seattle Seahawks (DST8) defense is a start at 12.1 a game, with 12 last week. Chuba Hubbard (RB7) is a start with 27 carries on 82% of the snaps for 17.7 last week, though Seattle allows the 4th-fewest RB points. Tetairoa McMillan (WR5) is a start with 15 targets last week, though Seattle allows the 2nd-fewest WR points.',
    fpa: 'SEA offense vs CAR D: QB 18, RB 3, WR 3, TE 23 · CAR offense vs SEA D: QB 30, RB 29, WR 31, TE 20',
    start: [
      ['Chuba Hubbard', 'RB', '27 carries on 82% of the snaps for 17.7 last week, 23.1 a game on 20.1 carries; Wednesday was a rest day, though Seattle allows the 4th-fewest RB points.', 'RB7', 'C47'],
      ['Jaxon Smith-Njigba', 'WR', '11 targets for 27.2 last week, 25.5 a game on a 38% target share; Carolina allows the 3rd-most WR points, and Wednesday was a rest day.', 'WR1', 'C81'],
      ['Tetairoa McMillan', 'WR', '22.4, 18.1, 34.1 and 21.7 his last four games, with 15 targets last week, though Seattle allows the 2nd-fewest WR points.', 'WR5', 'C85'],
      ['Seattle Seahawks', 'DEF', '12.1 a game, with 12 last week; Carolina is implied for 21.0.', 'DST8', 'C174'],
    ],
    flex: [],
    watch: [
      ['Zach Charbonnet', 'RB', 'FLEX if active. Full practice Wednesday after missing Week 16, though it is unclear whether he has cleared the concussion protocol, per ESPN; Carolina allows the 3rd-most RB points, and Seattle is implied for 24.5.', 'RB15', 'C55'],
    ],
    sit: [
      ['Sam Darnold', 'QB', 'Seattle is implied for 24.5, but 11.2 last week, 14.2 a game, and Carolina allows the 15th-fewest QB points.', 'QB14', 'C14'],
      ['Bryce Young', 'QB', '28.2 and 30.5 in Weeks 14 and 15, but 13.3 last week, and Seattle allows the 3rd-fewest QB points.', null, 'C17'],
      ['Emanuel Wilson', 'RB', '24 carries on 69% of the snaps for 13.9 last week in Charbonnet\'s place; limited Wednesday (shoulder), and a flex only if Charbonnet sits.', null, 'C55'],
      ['Jalen Coker', 'WR', '9 targets for 14.8 last week, but 4.8 the game before, and Seattle allows the 2nd-fewest WR points.', null, 'C124'],
      ['Tommy Tremble', 'TE', '25.7 and 17.0 in Weeks 14 and 15, but -0.1 on 3 targets last week, and Seattle allows the 13th-fewest TE points.', null, 'C160'],
    ],
    also: null,
  },
  {
    id: 'lv-ari',
    slot: 'late',
    title: 'Raiders at Cardinals',
    kick: 'Sun 4:05p',
    when: 'Sun 4:05p ET',
    away: 'LV',
    home: 'ARI',
    awayPts: 26.25,
    homePts: 20.25,
    line: 'LV -6',
    total: 46.5,
    weather: 'Retractable roof; 59F and mostly sunny outside',
    rain: false,
    read: 'Las Vegas is a 6-point favorite over Arizona in a 46.5 total, implied for 26.25, and Arizona for 20.25. Michael Wilson is out. He is on IR (neck), and the engine still projects 12.0. Michael Mayer is out. He was placed on IR Tuesday (knee), and the engine still projects 5.9. James Conner is out. He is on IR (foot), and the engine still projects 11.2. Fernando Mendoza (QB8) is a start. Arizona allows the 3rd-most QB points, and he had 28.0 two games ago, though 11.2 last week. Ashton Jeanty (RB5) is a start with 19 carries and 7 targets for 25.7 last week. Arizona allows the 7th-most RB points. Brock Bowers (TE1) is a start with 20.0 and 19.0 his last two games, and Arizona allows the 3rd-most TE points. Harrison Wallace III (WR20) is a flex. He had 7 targets last week, and Las Vegas allows the 6th-most WR points, though he scored 9.0 last week. Trey McBride (TE2) is a start with 9 targets on 81% of the snaps last week. Las Vegas allows the 7th-most TE points, though he scored 4.2 last week and was limited Wednesday (knee).',
    fpa: 'LV offense vs ARI D: QB 3, RB 7, WR 17, TE 3 · ARI offense vs LV D: QB 4, RB 8, WR 6, TE 7',
    start: [
      ['Fernando Mendoza', 'QB', 'Arizona allows the 3rd-most QB points and Las Vegas is implied for 26.25; 28.0 two games ago, though 11.2 last week and 14.4 a game.', 'QB8', 'C8'],
      ['Ashton Jeanty', 'RB', '19 carries and 7 targets on 76% of the snaps for 25.7 last week, and 22.5 the game before; Arizona allows the 7th-most RB points, and Las Vegas is implied for 26.25.', 'RB5', 'C45'],
      ['Brock Bowers', 'TE', '10 and 9 targets his last two games, for 20.0 and 19.0; Arizona allows the 3rd-most TE points, and Las Vegas is implied for 26.25.', 'TE1', 'C140'],
      ['Trey McBride', 'TE', '9 targets on 81% of the snaps last week, 15.7 a game on a 29% target share; Las Vegas allows the 7th-most TE points, though he scored 4.2 last week and was limited Wednesday (knee), which his coach tied to his snap count.', 'TE2', 'C141'],
    ],
    flex: [
      ['Harrison Wallace III', 'WR', '10 targets in each of Weeks 13 and 15, for 21.4 and 19.4, and 7 targets on 92% of the snaps last week, with Michael Wilson on IR; Las Vegas allows the 6th-most WR points, though he scored 9.0 last week and Carson Beck starts at quarterback.', 'WR20', 'C100'],
    ],
    watch: [],
    sit: [
      ['Carson Beck', 'QB', 'Confirmed as the starter with Gardner Minshew II on IR; 0.0 on 100% of the snaps last week, though Las Vegas allows the 4th-most QB points.', null, 'C29'],
      ['Tyler Allgeier', 'RB', '10 carries on 52% of the snaps for 15.5 last week and Las Vegas allows the 8th-most RB points, but he is in a split with Jeremiyah Love.', null, 'C68'],
      ['Jeremiyah Love', 'RB', '13 carries on 48% of the snaps for 13.8 last week in his first game since Week 8.', null, 'C68'],
      ['James Conner', 'RB', 'OUT. On IR (foot); the engine still projects 11.2.', null, 'C77'],
      ['Tre Tucker', 'WR', '2 targets in each of his last two games, for 9.5 and 1.8.', null, 'C127'],
      ['Reggie Virgil', 'WR', '7 targets on 89% of the snaps last week, though for 4.5, after 18.9 the game before.', null, 'C129'],
      ['Michael Wilson', 'WR', 'OUT. On IR (neck); the engine still projects 12.0.', null, 'C134'],
      ['Ian Thomas', 'TE', 'In the concussion protocol and not at Wednesday\'s practice, per ESPN; 8 targets for 14.5 last week.', null, 'C140'],
      ['Michael Mayer', 'TE', 'OUT. Placed on IR Tuesday (knee); the engine still projects 5.9.', null, 'C164'],
    ],
    also: 'Nakobe Dean is on the IDP board.',
  },
  {
    id: 'det-chi',
    slot: 'late',
    title: 'Lions at Bears',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'DET',
    home: 'CHI',
    awayPts: 22.5,
    homePts: 28,
    line: 'CHI -5.5',
    total: 50.5,
    weather: '45F, wind 15, partly sunny',
    rain: false,
    read: 'Chicago is a 5.5-point favorite over Detroit in a 50.5 total, implied for 28.0, and Detroit for 22.5. Kyle Monangai is out with an MCL sprain, his coach confirmed Tuesday. Jared Goff (QB9) is a start. Chicago allows the 11th-most QB points, though he had 6.6 and 13.0 his last two games. Jahmyr Gibbs (RB1) is a start with 24.4 last week, though Chicago allows the 12th-fewest RB points. D\'Andre Swift (RB9) is a start as the lead back with Monangai out, though Detroit allows the 11th-fewest RB points. Amon-Ra St. Brown (WR4) is a start with 15.4 last week, and Chicago allows the 8th-most WR points. Jameson Williams (WR12) is a start with 31.5, 13.8 and 16.0 his last three games. Caleb Williams (QB4) is a start. He had 32.5 two games ago, though 7.4 last week, and Detroit allows the 2nd-most QB points. Rome Odunze (WR19) is a flex, and Detroit allows the 10th-most WR points. Colston Loveland (TE9) is a start, and Detroit allows the most TE points.',
    fpa: 'DET offense vs CHI D: QB 11, RB 21, WR 8, TE 28 · CHI offense vs DET D: QB 2, RB 22, WR 10, TE 1',
    start: [
      ['Caleb Williams', 'QB', 'Detroit allows the 2nd-most QB points and Chicago is implied for 28.0; 32.5 two games ago, though 7.4 last week.', 'QB4', 'C4'],
      ['Jared Goff', 'QB', 'Chicago allows the 11th-most QB points in a 50.5 total; 17.6 a game, though 6.6 and 13.0 his last two games and Detroit is implied for 22.5.', 'QB9', 'C9'],
      ['Jahmyr Gibbs', 'RB', '25 carries and 6 targets for 24.4 last week, 29.1 a game on 22.2 carries; he was not on Wednesday\'s injury report after a hip contusion Monday, though Chicago allows the 12th-fewest RB points.', 'RB1', 'C41'],
      ['D\'Andre Swift', 'RB', 'The lead back with Kyle Monangai out (knee); 19 carries on 57% of the snaps for 22.0 last week, and Chicago is implied for 28.0, though Detroit allows the 11th-fewest RB points.', 'RB9', 'C49'],
      ['Amon-Ra St. Brown', 'WR', '9 targets for 15.4 last week, 18.6 a game on a 29% target share; full practice Wednesday (ribs), and Chicago allows the 8th-most WR points.', 'WR4', 'C84'],
      ['Jameson Williams', 'WR', '31.5, 13.8 and 16.0 his last three games; Chicago allows the 8th-most WR points in a 50.5 total.', 'WR12', 'C92'],
      ['Colston Loveland', 'TE', 'Detroit allows the most TE points and Chicago is implied for 28.0, though he had 5 targets on 63% of the snaps for 5.2 last week in his first game since Week 12.', 'TE9', 'C148'],
    ],
    flex: [
      ['Rome Odunze', 'WR', 'Chicago is implied for 28.0 and Detroit allows the 10th-most WR points, though he had 2 targets on 66% of the snaps for 9.6 last week.', 'WR19', 'C99'],
    ],
    watch: [],
    sit: [
      ['Isiah Pacheco', 'RB', 'Full practice Wednesday (ankle) after missing two games; 15 carries on 42% of the snaps in Week 14, his only game this season.', null, 'C41'],
      ['Kyle Monangai', 'RB', 'OUT. Out with an MCL sprain, his coach confirmed Tuesday; the engine still projects 7.8.', null, 'C79'],
      ['Luther Burden III', 'WR', 'Detroit allows the 10th-most WR points, but 4 targets on 50% of the snaps for 5.2 last week, after 21.2 the game before.', 'WR33', 'C113'],
      ['Sam LaPorta', 'TE', '5.3, 5.8, 6.3 and 5.5 his last four games, and Chicago allows the 5th-fewest TE points.', null, 'C154'],
    ],
    also: null,
  },
  {
    id: 'phi-sf',
    slot: 'late',
    title: 'Eagles at 49ers',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'PHI',
    home: 'SF',
    awayPts: 12.5,
    homePts: 29,
    line: 'SF -16.5',
    total: 41.5,
    weather: '56F, wind 12, 92% light rain',
    rain: true,
    read: 'San Francisco is a 16.5-point favorite over Philadelphia in a 41.5 total, implied for 29.0, and Philadelphia for 12.5. Jalen Hurts is out. He is on IR, and the engine still projects 14.9. Saquon Barkley is out. He is on IR (neck), and the engine still projects 6.2. Brock Purdy (QB5) is a start. Philadelphia allows the 6th-most QB points, and he is at 21.4 a game, though 2.6 last week. Christian McCaffrey (RB2) is a start at 21.5 a game on a 19% target share, though he had 10 carries for 9.7 last week. Keenan Allen (WR22) is a flex. He had 8 targets for 14.9 last week with Mike Evans and Deebo Samuel Sr. out, and Philadelphia allows the 2nd-most WR points, though rain is forecast. George Kittle (TE7) is a start at 13.7 a game, though 4 targets for 4.7 last week and Philadelphia allows the 4th-fewest TE points. The San Francisco 49ers (DST1) defense is a start at 10.5 a game. Tanner McKee is a sit. He had 5.3 last week, and Philadelphia is implied for 12.5, the lowest on the slate.',
    fpa: 'PHI offense vs SF D: QB 21, RB 30, WR 14, TE 10 · SF offense vs PHI D: QB 6, RB 19, WR 2, TE 29',
    start: [
      ['Brock Purdy', 'QB', 'San Francisco is implied for 29.0, the third-highest on the slate, and Philadelphia allows the 6th-most QB points; 21.4 a game, though 2.6 last week, rain is forecast, and Mike Evans and Deebo Samuel Sr. did not practice Wednesday.', 'QB5', 'C5'],
      ['Christian McCaffrey', 'RB', 'San Francisco is implied for 29.0, the third-highest on the slate; 21.5 a game on a 19% target share, and Wednesday was a rest day, though he had 10 carries for 9.7 last week and rain is forecast.', 'RB2', 'C42'],
      ['George Kittle', 'TE', 'San Francisco is implied for 29.0, the third-highest on the slate, and Mike Evans and Deebo Samuel Sr. did not practice Wednesday; 13.7 a game, though 4 targets for 4.7 last week and Philadelphia allows the 4th-fewest TE points.', 'TE7', 'C146'],
      ['San Francisco 49ers', 'DEF', 'Philadelphia is implied for 12.5, the lowest on the slate, with Tanner McKee at quarterback and rain forecast; 10.5 a game.', 'DST1', 'C167'],
    ],
    flex: [
      ['Keenan Allen', 'WR', '8 targets on 71% of the snaps for 14.9 last week with Mike Evans and Deebo Samuel Sr. out, and neither practiced Wednesday; his own Wednesday was a rest day, San Francisco is implied for 29.0, the third-highest on the slate, and Philadelphia allows the 2nd-most WR points, though rain is forecast.', 'WR22', 'C102'],
    ],
    watch: [],
    sit: [
      ['Tanner McKee', 'QB', 'Starts again with Jalen Hurts and Joe Milton III on IR; 5.3 last week, and Philadelphia is implied for 12.5, the lowest on the slate.', null, 'C28'],
      ['Jalen Hurts', 'QB', 'OUT. On IR; the engine still projects 14.9.', null, 'C38'],
      ['Tank Bigsby', 'RB', 'Leads the backfield with Saquon Barkley on IR, per ESPN, and scored 13.7 last week, but on 12 carries and 34% of the snaps to AJ Dillon\'s 14 carries and 63%; Philadelphia is implied for 12.5, the lowest on the slate, and San Francisco allows the 3rd-fewest RB points.', null, 'C74'],
      ['AJ Dillon', 'RB', '14 carries and 4 targets on 63% of the snaps for 7.8 last week.', null, 'C74'],
      ['Saquon Barkley', 'RB', 'OUT. On IR (neck); the engine still projects 6.2.', null, 'C80'],
      ['Demarcus Robinson', 'WR', '9 targets on 73% of the snaps for 12.4 last week with Evans and Samuel out, but 1 target in each of his two games before.', null, 'C102'],
      ['DeVonta Smith', 'WR', 'Did not practice Wednesday (calf) and questionable in our data; 7 targets for 7.4 last week, and Philadelphia is implied for 12.5, the lowest on the slate.', null, 'C116'],
      ['Makai Lemon', 'WR', '7 targets on 93% of the snaps for 7.4 last week.', null, 'C116'],
      ['Deebo Samuel Sr.', 'WR', 'Did not practice Wednesday (shoulder), and his coach does not expect him to practice this week; he did not play in Week 16.', null, 'C117'],
      ['Mike Evans', 'WR', 'Did not practice Wednesday (Achilles) after sitting out Week 16.', null, 'C117'],
      ['Dallas Goedert', 'TE', '3 targets for 6.9 last week in his first game since Week 12; Philadelphia is implied for 12.5, the lowest on the slate.', null, 'C155'],
    ],
    also: null,
  },
  {
    id: 'den-ne',
    slot: 'prime',
    title: 'Broncos at Patriots',
    kick: 'Sun 8:20p',
    when: 'Sunday Night · 8:20p ET',
    away: 'DEN',
    home: 'NE',
    awayPts: 20.5,
    homePts: 18,
    line: 'DEN -2.5',
    total: 38.5,
    weather: '28F, wind 6, mostly clear',
    rain: false,
    read: 'Denver is a 2.5-point favorite over New England in a 38.5 total, implied for 20.5, and New England for 18.0. This is the Sunday night game. Drake Maye is out with a fibula injury, and the engine still projects 19.3. A.J. Brown is out. He is on IR (hamstring), and the engine still projects 7.4. Bo Nix (QB11) is a start with 22.4, 17.2, 21.0 and 18.4 his last four games, though New England allows the 11th-fewest QB points. Pat Bryant (WR6) is a start, and New England allows the 4th-most WR points. RJ Harvey (RB22) is a flex, and New England allows the 13th-most RB points, though he played 48% of the snaps last week. Jonah Coleman (RB23) is a flex, and New England allows the 13th-most RB points, though 8.2 on 41% of the snaps last week. Rhamondre Stevenson (RB21) is a flex at 13.7 a game, though 6 carries on 53% of the snaps for 8.4 last week. Denver allows the 15th-most RB points. The Denver Broncos (DST6) defense is a start at 8.3 a game. Tommy DeVito is a sit, and he is questionable in our data.',
    fpa: 'DEN offense vs NE D: QB 22, RB 13, WR 4, TE 25 · NE offense vs DEN D: QB 13, RB 15, WR 29, TE 4',
    start: [
      ['Bo Nix', 'QB', '22.4, 17.2, 21.0 and 18.4 his last four games; Denver is implied for 20.5, though New England allows the 11th-fewest QB points.', 'QB11', 'C11'],
      ['Pat Bryant', 'WR', '31.5, 17.9, 21.4 and 27.1 his last four games, with 11 targets last week; New England allows the 4th-most WR points.', 'WR6', 'C86'],
      ['Denver Broncos', 'DEF', 'New England is implied for 18.0 with Tommy DeVito slated to start for Drake Maye; 8.3 a game.', 'DST6', 'C172'],
    ],
    flex: [
      ['Rhamondre Stevenson', 'RB', 'Denver allows the 15th-most RB points; 13.7 a game, though 6 carries on 53% of the snaps for 8.4 last week, he was limited Wednesday (knee), and New England is implied for 18.0.', 'RB21', 'C61'],
      ['RJ Harvey', 'RB', '17.6, 15.1, 11.7 and 13.2 his last four games on 5, 7, 6 and 6 targets; New England allows the 13th-most RB points, though he played 48% of the snaps last week.', 'RB22', 'C62'],
      ['Jonah Coleman', 'RB', '10 carries in each of his last two games and 18.2 two games ago; New England allows the 13th-most RB points, though 8.2 on 41% of the snaps last week.', 'RB23', 'C63'],
    ],
    watch: [],
    sit: [
      ['Tommy DeVito', 'QB', 'Slated to start again with Drake Maye out; limited Wednesday (chest) and questionable in our data; 2.0 on 79% of the snaps last week, and New England is implied for 18.0.', null, 'C27'],
      ['Drake Maye', 'QB', 'OUT. Out for Sunday and will not practice this week, his coach said Monday (fibula); the engine still projects 19.3.', null, 'C33'],
      ['Jaylen Waddle', 'WR', '8 targets in each of his last two games and New England allows the 4th-most WR points, but 10.6, 9.7, 10.4 and 9.9 his last four games.', 'WR31', 'C111'],
      ['Courtland Sutton', 'WR', '1.4, 5.5, 3.6 and 1.8 his last four games.', null, 'C131'],
      ['A.J. Brown', 'WR', 'OUT. On IR (hamstring); the engine still projects 7.4.', null, 'C137'],
      ['Hunter Henry', 'TE', 'Denver allows the 4th-most TE points, but 3 targets for 3.7 last week with Tommy DeVito at quarterback, and New England is implied for 18.0.', 'TE13', 'C152'],
    ],
    also: null,
  },
  {
    id: 'hou-gb',
    slot: 'prime',
    title: 'Texans at Packers',
    kick: 'Mon 8:15p',
    when: 'Monday Night · 8:15p ET',
    away: 'HOU',
    home: 'GB',
    awayPts: 19,
    homePts: 22.5,
    line: 'GB -3.5',
    total: 41.5,
    weather: '43F, wind 10, 47% light rain',
    rain: false,
    read: 'Green Bay is a 3.5-point favorite over Houston in a 41.5 total, implied for 22.5, and Houston for 19.0. This is the Monday night game. The forecast is 43F with 47% light rain. David Montgomery is out. He is on IR (foot), and the engine still projects 5.6. Tucker Kraft is out. He is on IR (knee), and the engine still projects 6.0. Jordan Love (QB6) is a start with 20.1 a game, though he scored 15.2 last week and Houston allows the 8th-fewest QB points. Nico Collins (WR26) is a flex, and Green Bay allows the 15th-most WR points, though 4.5, 15.3, 8.7 and 4.3 his last four games. Josh Jacobs (RB17) is a flex with 16 carries and 4 targets on 75% of the snaps last week, though for 5.6. Christian Watson (WR14) is a start with 17.7 a game, though 10.1 last week and Houston allows the 8th-fewest WR points. Matthew Golden (WR16) is a start with 17.1 a game, though Houston allows the 8th-fewest WR points.',
    fpa: 'HOU offense vs GB D: QB 27, RB 6, WR 15, TE 30 · GB offense vs HOU D: QB 25, RB 18, WR 25, TE 26',
    start: [
      ['Jordan Love', 'QB', '29.3 and 27.3 in Weeks 14 and 15, 20.1 a game; Green Bay is implied for 22.5 on Monday, though he scored 15.2 last week and Houston allows the 8th-fewest QB points.', 'QB6', 'C6'],
      ['Christian Watson', 'WR', '11 targets in each of Weeks 14 and 15 and 8 targets on 92% of the snaps last week; 17.7 a game, though 10.1 last week and Houston allows the 8th-fewest WR points.', 'WR14', 'C94'],
      ['Matthew Golden', 'WR', '25.6, 25.4 and 16.5 in three of his last four games, 17.1 a game, though Houston allows the 8th-fewest WR points.', 'WR16', 'C96'],
    ],
    flex: [
      ['Josh Jacobs', 'RB', '16 carries and 4 targets on 75% of the snaps last week, though for 5.6; 18.1 and 17.5 the two games before, and Green Bay is implied for 22.5 on Monday.', 'RB17', 'C57'],
      ['Nico Collins', 'WR', '94% of the snaps last week and Green Bay allows the 15th-most WR points, though 4.5, 15.3, 8.7 and 4.3 his last four games and Houston is implied for 19.0 on Monday.', 'WR26', 'C106'],
    ],
    watch: [],
    sit: [
      ['C.J. Stroud', 'QB', '11.8, 13.3, 8.9 and 14.1 his last four games; Houston is implied for 19.0 on Monday, and Green Bay allows the 6th-fewest QB points.', null, 'C15'],
      ['Chris Brooks', 'RB', 'No carry or target on 30% of the snaps last week.', null, 'C57'],
      ['Woody Marks', 'RB', '17 carries on 51% of the snaps for 9.9 last week with David Montgomery on IR and Green Bay allows the 6th-most RB points, but Houston is implied for 19.0 on Monday.', null, 'C72'],
      ['David Montgomery', 'RB', 'OUT. On IR (foot); the engine still projects 5.6.', null, 'C78'],
      ['Marvin Harrison Jr.', 'WR', '15.8 and 18.6 his last two games and Green Bay allows the 15th-most WR points, but he has a 13% target share on the season and Houston is implied for 19.0 on Monday.', 'WR32', 'C112'],
      ['Tank Dell', 'WR', 'Questionable in our data after sitting out Week 16; 11.8 in Week 15, his last game.', null, 'C121'],
      ['Savion Williams', 'WR', '8 targets for 22.5 last week, but on 60% of the snaps, and Houston allows the 8th-fewest WR points.', null, 'C126'],
      ['Jonnu Smith', 'TE', '6 targets on 81% of the snaps for 8.5 last week with Tucker Kraft on IR, but Houston allows the 7th-fewest TE points.', null, 'C163'],
      ['Tucker Kraft', 'TE', 'OUT. On IR (knee); the engine still projects 6.0.', null, 'C165'],
    ],
    also: null,
  },
];

const QB_ROWS = [
  [1, 'Josh Allen', 'BUF', '35.1, 32.5 and 26.1 his last three games, 23.6 a game on 6.8 carries; Buffalo is implied for 29.5, the second-highest on the slate, and Miami allows the 12th-most QB points', 'start'],
  [2, 'Joe Burrow', 'CIN', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate, and Baltimore allows the 8th-most QB points; 21.5 last week, 22.3 a game', 'start'],
  [3, 'Dak Prescott', 'DAL', 'Dallas is implied for 28.25 in a 53.5 total, the highest total on the slate, and the Giants allow the 7th-most QB points; 28.0 two games ago and 19.9 last week, though CeeDee Lamb is in the concussion protocol', 'start'],
  [4, 'Caleb Williams', 'CHI', 'Detroit allows the 2nd-most QB points and Chicago is implied for 28.0; 32.5 two games ago, though 7.4 last week', 'start'],
  [5, 'Brock Purdy', 'SF', 'San Francisco is implied for 29.0, the third-highest on the slate, and Philadelphia allows the 6th-most QB points; 21.4 a game, though 2.6 last week, rain is forecast, and Mike Evans and Deebo Samuel Sr. did not practice Wednesday', 'start'],
  [6, 'Jordan Love', 'GB', '29.3 and 27.3 in Weeks 14 and 15, 20.1 a game; Green Bay is implied for 22.5 on Monday, though he scored 15.2 last week and Houston allows the 8th-fewest QB points', 'start'],
  [7, 'Spencer Rattler', 'NO', 'The starter for the rest of the regular season with Tyler Shough on IR; 30.9 in Week 14 and 24.5 last week, and New Orleans is implied for 24.0, though 13.1 and 13.8 in his other two games of the last four', 'start'],
  [8, 'Fernando Mendoza', 'LV', 'Arizona allows the 3rd-most QB points and Las Vegas is implied for 26.25; 28.0 two games ago, though 11.2 last week and 14.4 a game', 'start'],
  [9, 'Jared Goff', 'DET', 'Chicago allows the 11th-most QB points in a 50.5 total; 17.6 a game, though 6.6 and 13.0 his last two games and Detroit is implied for 22.5', 'start'],
  [10, 'Trevor Lawrence', 'JAX', 'Jacksonville is implied for 25.0 on Saturday and Washington allows the 9th-most QB points; 16.8 a game, though 13.6 last week in his return from a concussion', 'start'],
  [11, 'Bo Nix', 'DEN', '22.4, 17.2, 21.0 and 18.4 his last four games; Denver is implied for 20.5, though New England allows the 11th-fewest QB points', 'start'],
  [12, 'Anthony Richardson Sr.', 'IND', '17.4, 26.5, 16.4 and 16.4 his last four games on 13, 9, 8 and 10 carries, though Cleveland allows the 7th-fewest QB points and Indianapolis is implied for 17.75', 'start'],
  [13, 'Justin Herbert', 'LAC', '32.6, 22.4 and 19.9 his last three games, but Kansas City allows the 2nd-fewest QB points and the Chargers are implied for 18.0 on Saturday', 'sit'],
  [14, 'Sam Darnold', 'SEA', 'Seattle is implied for 24.5, but 11.2 last week, 14.2 a game, and Carolina allows the 15th-fewest QB points', 'sit'],
];

const RB_ROWS = [
  [1, 'Jahmyr Gibbs', 'DET', '25 carries and 6 targets for 24.4 last week, 29.1 a game on 22.2 carries; he was not on Wednesday\'s injury report after a hip contusion Monday, though Chicago allows the 12th-fewest RB points', 'start'],
  [2, 'Christian McCaffrey', 'SF', 'San Francisco is implied for 29.0, the third-highest on the slate; 21.5 a game on a 19% target share, and Wednesday was a rest day, though he had 10 carries for 9.7 last week and rain is forecast', 'start'],
  [3, 'Kenneth Walker III', 'KC', '20 carries on 70% of the snaps for 17.1 last week, 22.3 a game on 20.3 carries; the Chargers allow the 5th-most RB points, and Kansas City is implied for 25.5 on Saturday', 'start'],
  [4, 'Bijan Robinson', 'ATL', 'Full practice Wednesday (knee), and he said he will play after missing Week 16; New Orleans allows the most RB points, and he averages 18.9 a game on 18.4 carries', 'start'],
  [5, 'Ashton Jeanty', 'LV', '19 carries and 7 targets on 76% of the snaps for 25.7 last week, and 22.5 the game before; Arizona allows the 7th-most RB points, and Las Vegas is implied for 26.25', 'start'],
  [6, 'James Cook III', 'BUF', 'Buffalo is implied for 29.5, the second-highest on the slate, and Miami allows the 9th-most RB points; 18.2 a game on 20.4 carries, though he played 54% of the snaps last week and Buffalo is a 15.5-point favorite', 'start'],
  [7, 'Chuba Hubbard', 'CAR', '27 carries on 82% of the snaps for 17.7 last week, 23.1 a game on 20.1 carries; Wednesday was a rest day, though Seattle allows the 4th-fewest RB points', 'start'],
  [8, 'Tony Pollard', 'TEN', '19 carries and 5 targets for 20.5 last week, and at least 90% of the snaps in each of his last four games; Pittsburgh allows the 16th-most RB points, though Tennessee is implied for 18.0', 'start'],
  [9, 'D\'Andre Swift', 'CHI', 'The lead back with Kyle Monangai out (knee); 19 carries on 57% of the snaps for 22.0 last week, and Chicago is implied for 28.0, though Detroit allows the 11th-fewest RB points', 'start'],
  [10, 'Jonathan Taylor', 'IND', '16.8 a game on 17.6 carries, though 13 carries on 68% of the snaps for 13.5 last week and 9.6 the game before; Cleveland allows the 13th-fewest RB points, and Indianapolis is implied for 17.75', 'start'],
  [11, 'Chase Brown', 'CIN', 'Back from the ankle sprain that kept him out of Week 16, with full practices this week and no injury designation, per ESPN; Cincinnati is implied for 31.5 on Thursday, the highest on the slate, though Baltimore allows the 7th-fewest RB points', 'start'],
  [12, 'Sean Tucker', 'TB', '30 carries on 71% of the snaps for 21.9 last week and 21 carries for 21.3 the game before, with Bucky Irving out, and Irving is listed as out in our data; the Rams allow the 2nd-fewest RB points, though, and Tampa Bay is implied for 18.5', 'start'],
  [13, 'Cam Skattebo', 'NYG', 'Dallas allows the 2nd-most RB points and the Giants are implied for 25.25; his coach said Wednesday the plan is to lean on him, though he had 5 carries on 35% of the snaps for 4.3 last week', 'flex'],
  [14, 'Javonte Williams', 'DAL', 'Dallas is implied for 28.25 and he played 80% of the snaps last week, though 7.6, 9.8 and 5.9 his last three games and the Giants allow the 16th-fewest RB points', 'flex'],
  [15, 'Zach Charbonnet', 'SEA', 'If active. Full practice Wednesday after missing Week 16, though it is unclear whether he has cleared the concussion protocol, per ESPN; Carolina allows the 3rd-most RB points, and Seattle is implied for 24.5', 'flex'],
  [16, 'Travis Etienne Jr.', 'NO', 'Atlanta allows the 4th-most RB points and New Orleans is implied for 24.0; 14 carries on 48% of the snaps last week, though for 6.7 in a split with Audric Estime', 'flex'],
  [17, 'Josh Jacobs', 'GB', '16 carries and 4 targets on 75% of the snaps last week, though for 5.6; 18.1 and 17.5 the two games before, and Green Bay is implied for 22.5 on Monday', 'flex'],
  [18, 'Blake Corum', 'LAR', '13 carries and 4 targets on 53% of the snaps for 15.5 last week, and 27 carries for 23.4 the game before, though Tampa Bay allows the 6th-fewest RB points', 'flex'],
  [19, 'Audric Estime', 'NO', 'If active. Did not take part in Wednesday\'s walkthrough (illness) and questionable in our data; 21.3 and 23.7 his last two games, with 15 carries on 45% of the snaps last week, and Atlanta allows the 4th-most RB points', 'flex'],
  [20, 'Bhayshul Tuten', 'JAX', '15 carries on 40% of the snaps for 11.5 last week, 15.0 a game on 16.5 carries; Jacksonville is implied for 25.0 on Saturday, though Washington allows the 9th-fewest RB points', 'flex'],
  [21, 'Rhamondre Stevenson', 'NE', 'Denver allows the 15th-most RB points; 13.7 a game, though 6 carries on 53% of the snaps for 8.4 last week, he was limited Wednesday (knee), and New England is implied for 18.0', 'flex'],
  [22, 'RJ Harvey', 'DEN', '17.6, 15.1, 11.7 and 13.2 his last four games on 5, 7, 6 and 6 targets; New England allows the 13th-most RB points, though he played 48% of the snaps last week', 'flex'],
  [23, 'Jonah Coleman', 'DEN', '10 carries in each of his last two games and 18.2 two games ago; New England allows the 13th-most RB points, though 8.2 on 41% of the snaps last week', 'flex'],
  [24, 'Omarion Hampton', 'LAC', '23 carries on 68% of the snaps last week, though for 10.8; Kansas City allows the 5th-fewest RB points, and the Chargers are implied for 18.0 on Saturday', 'flex'],
  [25, 'Aaron Jones Sr.', 'MIN', '13 carries on 55% of the snaps for 12.5 last week and the Jets allow the 14th-most RB points, but 9.7 and 9.3 the two games before in a split with Jordan Mason', 'sit'],
  [26, 'Ollie Gordon II', 'MIA', '16 carries and 4 targets on 76% of the snaps for 15.8 last week in his return, but he was limited Wednesday (ankle) and is questionable in our data, and Miami is implied for 14.0, the second-lowest on the slate', 'sit'],
  [27, 'Derrick Henry', 'BAL', '17 carries on 46% of the snaps for 0.4 last week, and Baltimore is an 11.5-point underdog on Thursday; Cincinnati allows the 10th-fewest RB points', 'sit'],
];

const WR_ROWS = [
  [1, 'Jaxon Smith-Njigba', 'SEA', '11 targets for 27.2 last week, 25.5 a game on a 38% target share; Carolina allows the 3rd-most WR points, and Wednesday was a rest day', 'start'],
  [2, 'Ja\'Marr Chase', 'CIN', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate; 19.5 a game on a 29% target share, though 5 targets for 14.0 last week', 'start'],
  [3, 'George Pickens', 'DAL', '15 targets for 31.3 last week; Dallas is implied for 28.25 in a 53.5 total, the highest total on the slate, and CeeDee Lamb is in the concussion protocol', 'start'],
  [4, 'Amon-Ra St. Brown', 'DET', '9 targets for 15.4 last week, 18.6 a game on a 29% target share; full practice Wednesday (ribs), and Chicago allows the 8th-most WR points', 'start'],
  [5, 'Tetairoa McMillan', 'CAR', '22.4, 18.1, 34.1 and 21.7 his last four games, with 15 targets last week, though Seattle allows the 2nd-fewest WR points', 'start'],
  [6, 'Pat Bryant', 'DEN', '31.5, 17.9, 21.4 and 27.1 his last four games, with 11 targets last week; New England allows the 4th-most WR points', 'start'],
  [7, 'Chris Olave', 'NO', '27.6, 19.4 and 16.9 his last three games, after 1.9 in Spencer Rattler\'s first start of the season; Atlanta allows the 9th-most WR points, and New Orleans is implied for 24.0', 'start'],
  [8, 'Justin Jefferson', 'MIN', '10 targets on 97% of the snaps for 11.9 last week, with a 32% target share on the season, though the Jets allow the 5th-fewest WR points in a 38.5 total', 'start'],
  [9, 'CeeDee Lamb', 'DAL', 'If active. In the concussion protocol and did not take part in Wednesday\'s walkthrough; 20.6 a game on a 31% target share, and Dallas is implied for 28.25', 'start'],
  [10, 'Khalil Shakir', 'BUF', '20.0, 21.3, 25.0 and 23.3 his last four games, with 10 targets last week; Buffalo is implied for 29.5, the second-highest on the slate, though Miami allows the 11th-fewest WR points', 'start'],
  [11, 'Malik Nabers', 'NYG', 'Dallas allows the 5th-most WR points in a 53.5 total, the highest total on the slate; a 29% target share on the season, though 8 targets for 6.6 last week and Jameis Winston starts at quarterback', 'start'],
  [12, 'Jameson Williams', 'DET', '31.5, 13.8 and 16.0 his last three games; Chicago allows the 8th-most WR points in a 50.5 total', 'start'],
  [13, 'Tee Higgins', 'CIN', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate; 16.9 a game, though 2 targets for 7.3 last week', 'start'],
  [14, 'Christian Watson', 'GB', '11 targets in each of Weeks 14 and 15 and 8 targets on 92% of the snaps last week; 17.7 a game, though 10.1 last week and Houston allows the 8th-fewest WR points', 'start'],
  [15, 'Zay Flowers', 'BAL', '10 targets in each of his last two games, for 10.4 and 10.9, with a 29% target share on the season; Baltimore is an 11.5-point underdog on Thursday, though Cincinnati allows the 15th-fewest WR points', 'start'],
  [16, 'Matthew Golden', 'GB', '25.6, 25.4 and 16.5 in three of his last four games, 17.1 a game, though Houston allows the 8th-fewest WR points', 'start'],
  [17, 'Rashee Rice', 'KC', '9 targets for 19.6 last week, and Kansas City is implied for 25.5 on Saturday with Xavier Worthy not practicing Wednesday (shoulder), though 9.2, 5.5 and 2.7 his three games before', 'flex'],
  [18, 'Antonio Williams', 'WAS', '14.6 and 21.3 his last two games; Jacksonville allows the 7th-most WR points, and Stefon Diggs was not on the field for the open part of Wednesday\'s practice (illness), though Washington is implied for 18.5 on Saturday', 'flex'],
  [19, 'Rome Odunze', 'CHI', 'Chicago is implied for 28.0 and Detroit allows the 10th-most WR points, though he had 2 targets on 66% of the snaps for 9.6 last week', 'flex'],
  [20, 'Harrison Wallace III', 'ARI', '10 targets in each of Weeks 13 and 15, for 21.4 and 19.4, and 7 targets on 92% of the snaps last week, with Michael Wilson on IR; Las Vegas allows the 6th-most WR points, though he scored 9.0 last week and Carson Beck starts at quarterback', 'flex'],
  [21, 'DK Metcalf', 'PIT', 'Tennessee allows the most WR points and he had 11 targets on 93% of the snaps last week, though for 8.7, and Drew Allar starts at quarterback', 'flex'],
  [22, 'Keenan Allen', 'SF', '8 targets on 71% of the snaps for 14.9 last week with Mike Evans and Deebo Samuel Sr. out, and neither practiced Wednesday; his own Wednesday was a rest day, San Francisco is implied for 29.0, the third-highest on the slate, and Philadelphia allows the 2nd-most WR points, though rain is forecast', 'flex'],
  [23, 'Garrett Wilson', 'NYJ', '8 targets in each of his last three games, for 9.6, 17.7 and 25.6, though Minnesota allows the 3rd-fewest WR points and Geno Smith is questionable in our data (knee)', 'flex'],
  [24, 'Jakobi Meyers', 'JAX', '17.3 and 23.8 in Weeks 13 and 14 and 15.6 last week, after 0.0 in Week 15 with Trevor Lawrence out; Jacksonville is implied for 25.0 on Saturday and Washington allows the 12th-most WR points, though he had 4 targets last week', 'flex'],
  [25, 'DJ Moore', 'BUF', 'If active. Did not take part in Wednesday\'s walk-through (knee) and questionable in our data; 20.0, 29.3 and 14.0 his last three games, and Buffalo is implied for 29.5, the second-highest on the slate', 'flex'],
  [26, 'Nico Collins', 'HOU', '94% of the snaps last week and Green Bay allows the 15th-most WR points, though 4.5, 15.3, 8.7 and 4.3 his last four games and Houston is implied for 19.0 on Monday', 'flex'],
  [27, 'Konata Mumpfield', 'LAR', '12 targets on 87% of the snaps for 13.3 last week and 16.9 the game before, with Puka Nacua and Davante Adams on IR, though Tampa Bay allows the 12th-fewest WR points', 'flex'],
  [28, 'Emeka Egbuka', 'TB', '9 targets for 22.9 last week, with a 22% target share on the season, though the Rams allow the 6th-fewest WR points and Tampa Bay is implied for 18.5', 'flex'],
  [29, 'Parker Washington', 'JAX', '8 and 7 targets in his two games back from a shoulder injury, with a 27% target share on the season; Washington allows the 12th-most WR points, though he scored 8.3 and 1.4 in those two games', 'flex'],
  [30, 'Drake London', 'ATL', 'If active. Limited Wednesday and still in the concussion protocol, though trending in the right direction, his coach said; he left Week 15 on 28% of the snaps and did not play in Week 16, after 22.8 and 26.6 the two games before, and New Orleans allows the 7th-fewest WR points', 'flex'],
  [31, 'Jaylen Waddle', 'DEN', '8 targets in each of his last two games and New England allows the 4th-most WR points, but 10.6, 9.7, 10.4 and 9.9 his last four games', 'sit'],
  [32, 'Marvin Harrison Jr.', 'HOU', '15.8 and 18.6 his last two games and Green Bay allows the 15th-most WR points, but he has a 13% target share on the season and Houston is implied for 19.0 on Monday', 'sit'],
  [33, 'Luther Burden III', 'CHI', 'Detroit allows the 10th-most WR points, but 4 targets on 50% of the snaps for 5.2 last week, after 21.2 the game before', 'sit'],
];

const TE_ROWS = [
  [1, 'Brock Bowers', 'LV', '10 and 9 targets his last two games, for 20.0 and 19.0; Arizona allows the 3rd-most TE points, and Las Vegas is implied for 26.25', 'start'],
  [2, 'Trey McBride', 'ARI', '9 targets on 81% of the snaps last week, 15.7 a game on a 29% target share; Las Vegas allows the 7th-most TE points, though he scored 4.2 last week and was limited Wednesday (knee), which his coach tied to his snap count', 'start'],
  [3, 'Isaiah Likely', 'NYG', '11 targets on 91% of the snaps for 22.6 last week, with a 26% target share on the season; the Giants are implied for 25.25 in a 53.5 total, the highest total on the slate, though Dallas allows the 15th-fewest TE points and Jameis Winston starts at quarterback', 'start'],
  [4, 'Travis Kelce', 'KC', '10 targets on 82% of the snaps for 12.0 last week, 12.9 a game; Kansas City is implied for 25.5 on Saturday, though the Chargers allow the 11th-fewest TE points', 'start'],
  [5, 'Harold Fannin Jr.', 'CLE', 'At least 7 targets in each of his last four games, 12.4 a game; Indianapolis allows the 14th-most TE points', 'start'],
  [6, 'Tyler Warren', 'IND', '10 targets in each of his last two games, for 12.5 and 21.3; Cleveland allows the 16th-most TE points, though Indianapolis is implied for 17.75', 'start'],
  [7, 'George Kittle', 'SF', 'San Francisco is implied for 29.0, the third-highest on the slate, and Mike Evans and Deebo Samuel Sr. did not practice Wednesday; 13.7 a game, though 4 targets for 4.7 last week and Philadelphia allows the 4th-fewest TE points', 'start'],
  [8, 'T.J. Hockenson', 'MIN', '8, 8 and 9 targets his last three games, 11.6 a game; the Jets allow the 15th-most TE points', 'start'],
  [9, 'Colston Loveland', 'CHI', 'Detroit allows the most TE points and Chicago is implied for 28.0, though he had 5 targets on 63% of the snaps for 5.2 last week in his first game since Week 12', 'start'],
  [10, 'Dalton Kincaid', 'BUF', '8 targets for 18.1 last week, and Buffalo is implied for 29.5, the second-highest on the slate, though he played 60% of the snaps and was limited in Wednesday\'s walk-through (hip)', 'start'],
  [11, 'Brenton Strange', 'JAX', 'Washington allows the 2nd-most TE points and Jacksonville is implied for 25.0 on Saturday; 5 targets for 7.5 last week, 7.7 a game', 'start'],
  [12, 'Kyle Pitts Sr.', 'ATL', '6 targets on 86% of the snaps last week and New Orleans allows the 11th-most TE points, though he was limited Wednesday (foot), a listing he has played through three weeks running, and Daniel Jones starts at quarterback', 'start'],
  [13, 'Hunter Henry', 'NE', 'Denver allows the 4th-most TE points, but 3 targets for 3.7 last week with Tommy DeVito at quarterback, and New England is implied for 18.0', 'sit'],
  [14, 'Mark Andrews', 'BAL', '6 targets for 8.9 last week and Cincinnati allows the 5th-most TE points, but 6.6 a game', 'sit'],
];

const DST_ROWS = [
  [1, 'San Francisco 49ers', 'SF', 'Philadelphia is implied for 12.5, the lowest on the slate, with Tanner McKee at quarterback and rain forecast; 10.5 a game', 'start'],
  [2, 'Minnesota Vikings', 'MIN', 'The Jets are implied for 17.0, the third-lowest on the slate, and Geno Smith is questionable in our data (knee); 12.6 a game, though 5 and 8 the last two weeks', 'start'],
  [3, 'Pittsburgh Steelers', 'PIT', 'Tennessee is implied for 18.0 in a 38.5 total; 11.0 a game, with 13 and 11 the last two weeks', 'start'],
  [4, 'Cleveland Browns', 'CLE', 'Indianapolis is implied for 17.75; 18 last week, 8.9 a game', 'start'],
  [5, 'Kansas City Chiefs', 'KC', 'The Chargers are implied for 18.0 on Saturday; 17 last week, 9.7 a game', 'start'],
  [6, 'Denver Broncos', 'DEN', 'New England is implied for 18.0 with Tommy DeVito slated to start for Drake Maye; 8.3 a game', 'start'],
  [7, 'Buffalo Bills', 'BUF', 'Miami is implied for 14.0, the second-lowest on the slate, with Kyle McCord in line to start, though 6.7 a game and 5 or fewer in each of the last four weeks', 'start'],
  [8, 'Seattle Seahawks', 'SEA', '12.1 a game, with 12 last week; Carolina is implied for 21.0', 'start'],
];

const RULINGS = [
  [
    'C1',
    [
      ['Josh Allen', 'QB', 'BUF', 'START', '35.1, 32.5 and 26.1 his last three games, 23.6 a game on 6.8 carries; Buffalo is implied for 29.5, the second-highest on the slate, and Miami allows the 12th-most QB points.'],
    ],
  ],
  [
    'C2',
    [
      ['Joe Burrow', 'QB', 'CIN', 'START', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate, and Baltimore allows the 8th-most QB points; 21.5 last week, 22.3 a game.'],
    ],
  ],
  [
    'C3',
    [
      ['Dak Prescott', 'QB', 'DAL', 'START', 'Dallas is implied for 28.25 in a 53.5 total, the highest total on the slate, and the Giants allow the 7th-most QB points; 28.0 two games ago and 19.9 last week, though CeeDee Lamb is in the concussion protocol.'],
    ],
  ],
  [
    'C4',
    [
      ['Caleb Williams', 'QB', 'CHI', 'START', 'Detroit allows the 2nd-most QB points and Chicago is implied for 28.0; 32.5 two games ago, though 7.4 last week.'],
    ],
  ],
  [
    'C5',
    [
      ['Brock Purdy', 'QB', 'SF', 'START', 'San Francisco is implied for 29.0, the third-highest on the slate, and Philadelphia allows the 6th-most QB points; 21.4 a game, though 2.6 last week, rain is forecast, and Mike Evans and Deebo Samuel Sr. did not practice Wednesday.'],
    ],
  ],
  [
    'C6',
    [
      ['Jordan Love', 'QB', 'GB', 'START', '29.3 and 27.3 in Weeks 14 and 15, 20.1 a game; Green Bay is implied for 22.5 on Monday, though he scored 15.2 last week and Houston allows the 8th-fewest QB points.'],
    ],
  ],
  [
    'C7',
    [
      ['Spencer Rattler', 'QB', 'NO', 'START', 'The starter for the rest of the regular season with Tyler Shough on IR; 30.9 in Week 14 and 24.5 last week, and New Orleans is implied for 24.0, though 13.1 and 13.8 in his other two games of the last four.'],
    ],
  ],
  [
    'C8',
    [
      ['Fernando Mendoza', 'QB', 'LV', 'START', 'Arizona allows the 3rd-most QB points and Las Vegas is implied for 26.25; 28.0 two games ago, though 11.2 last week and 14.4 a game.'],
    ],
  ],
  [
    'C9',
    [
      ['Jared Goff', 'QB', 'DET', 'START', 'Chicago allows the 11th-most QB points in a 50.5 total; 17.6 a game, though 6.6 and 13.0 his last two games and Detroit is implied for 22.5.'],
    ],
  ],
  [
    'C10',
    [
      ['Trevor Lawrence', 'QB', 'JAX', 'START', 'Jacksonville is implied for 25.0 on Saturday and Washington allows the 9th-most QB points; 16.8 a game, though 13.6 last week in his return from a concussion.'],
    ],
  ],
  [
    'C11',
    [
      ['Bo Nix', 'QB', 'DEN', 'START', '22.4, 17.2, 21.0 and 18.4 his last four games; Denver is implied for 20.5, though New England allows the 11th-fewest QB points.'],
    ],
  ],
  [
    'C12',
    [
      ['Anthony Richardson Sr.', 'QB', 'IND', 'START', '17.4, 26.5, 16.4 and 16.4 his last four games on 13, 9, 8 and 10 carries, though Cleveland allows the 7th-fewest QB points and Indianapolis is implied for 17.75.'],
    ],
  ],
  [
    'C13',
    [
      ['Justin Herbert', 'QB', 'LAC', 'SIT', '32.6, 22.4 and 19.9 his last three games, but Kansas City allows the 2nd-fewest QB points and the Chargers are implied for 18.0 on Saturday.'],
    ],
  ],
  [
    'C14',
    [
      ['Sam Darnold', 'QB', 'SEA', 'SIT', 'Seattle is implied for 24.5, but 11.2 last week, 14.2 a game, and Carolina allows the 15th-fewest QB points.'],
    ],
  ],
  [
    'C15',
    [
      ['C.J. Stroud', 'QB', 'HOU', 'SIT', '11.8, 13.3, 8.9 and 14.1 his last four games; Houston is implied for 19.0 on Monday, and Green Bay allows the 6th-fewest QB points.'],
    ],
  ],
  [
    'C16',
    [
      ['Patrick Mahomes', 'QB', 'KC', 'SIT', 'Kansas City is implied for 25.5 on Saturday, but 13.2, 13.9, 6.5 and 13.8 his last four games, and the Chargers allow the 13th-fewest QB points.'],
    ],
  ],
  [
    'C17',
    [
      ['Bryce Young', 'QB', 'CAR', 'SIT', '28.2 and 30.5 in Weeks 14 and 15, but 13.3 last week, and Seattle allows the 3rd-fewest QB points.'],
    ],
  ],
  [
    'C18',
    [
      ['Cam Ward', 'QB', 'TEN', 'SIT', '8.5 last week; Pittsburgh allows the 4th-fewest QB points, Tennessee is implied for 18.0, and Carnell Tate did not practice Wednesday (ankle).'],
    ],
  ],
  [
    'C19',
    [
      ['Jayden Daniels', 'QB', 'WAS', 'SIT', '14.7, 13.8 and 13.4 his last three games; Jacksonville allows the 9th-fewest QB points, and Washington is implied for 18.5 on Saturday.'],
    ],
  ],
  [
    'C20',
    [
      ['Kirk Cousins', 'QB', 'MIN', 'SIT', '13.3 last week and 4.5 two games before; the Jets allow the 16th-fewest QB points in a 38.5 total, tied for the lowest total on the slate.'],
    ],
  ],
  [
    'C21',
    [
      ['Matthew Stafford', 'QB', 'LAR', 'SIT', '3.6 last week with Puka Nacua and Davante Adams on IR; 13.3 a game, and Tampa Bay allows the 5th-fewest QB points.'],
    ],
  ],
  [
    'C22',
    [
      ['Baker Mayfield', 'QB', 'TB', 'SIT', '14.1 last week and 3.9 the game before, 12.5 a game; the Rams allow the 10th-fewest QB points, and Tampa Bay is implied for 18.5.'],
    ],
  ],
  [
    'C23',
    [
      ['Jacoby Brissett', 'QB', 'BAL', 'SIT', 'The starter with Lamar Jackson on IR; 12.0 last week, and Baltimore is an 11.5-point underdog on Thursday, though Cincinnati allows the 10th-most QB points.'],
    ],
  ],
  [
    'C24',
    [
      ['Shedeur Sanders', 'QB', 'CLE', 'SIT', 'First on the depth chart with Deshaun Watson on IR; 14.7 last week and 4.5 the game before, though Cleveland is implied for 23.75 and Indianapolis allows the 14th-most QB points.'],
    ],
  ],
  [
    'C25',
    [
      ['Jameis Winston', 'QB', 'NYG', 'SIT', 'Confirmed as the starter with J.J. McCarthy out (thumb); Dallas allows the 5th-most QB points and the Giants are implied for 25.25, but he has not played more than 7% of the snaps in any of his last four games.'],
    ],
  ],
  [
    'C26',
    [
      ['Kyle McCord', 'QB', 'MIA', 'SIT', 'In line to start with Malik Willis on IR; 18.1 on 100% of the snaps in Week 14, his last game, but Miami is implied for 14.0, the second-lowest on the slate.'],
    ],
  ],
  [
    'C27',
    [
      ['Tommy DeVito', 'QB', 'NE', 'SIT', 'Slated to start again with Drake Maye out; limited Wednesday (chest) and questionable in our data; 2.0 on 79% of the snaps last week, and New England is implied for 18.0.'],
    ],
  ],
  [
    'C28',
    [
      ['Tanner McKee', 'QB', 'PHI', 'SIT', 'Starts again with Jalen Hurts and Joe Milton III on IR; 5.3 last week, and Philadelphia is implied for 12.5, the lowest on the slate.'],
    ],
  ],
  [
    'C29',
    [
      ['Carson Beck', 'QB', 'ARI', 'SIT', 'Confirmed as the starter with Gardner Minshew II on IR; 0.0 on 100% of the snaps last week, though Las Vegas allows the 4th-most QB points.'],
    ],
  ],
  [
    'C30',
    [
      ['Drew Allar', 'QB', 'PIT', 'SIT', 'Named the starter with Mason Rudolph out (hamstring) and Will Howard back on the bench; 6.8 on 17% of the snaps last week, his only game, though Tennessee allows the most QB points.'],
    ],
  ],
  [
    'C31',
    [
      ['Daniel Jones', 'QB', 'ATL', 'SIT', 'Expected to start again; 5.8 on 100% of the snaps last week in his first start for Atlanta, and New Orleans allows the 14th-fewest QB points.'],
    ],
  ],
  [
    'C32',
    [
      ['Geno Smith', 'QB', 'NYJ', 'SIT', 'Limited Wednesday (knee) and questionable in our data after leaving last week\'s game in the first quarter; Minnesota allows the fewest QB points, and the Jets are implied for 17.0, the third-lowest on the slate.'],
      ['Cade Klubnik', 'QB', 'NYJ', 'SIT', '19.1 on 88% of the snaps last week in relief; the starter only if Geno Smith is not ready.'],
    ],
  ],
  [
    'C33',
    [
      ['Drake Maye', 'QB', 'NE', 'OUT', 'Out for Sunday and will not practice this week, his coach said Monday (fibula); the engine still projects 19.3.'],
    ],
  ],
  [
    'C34',
    [
      ['Tyler Shough', 'QB', 'NO', 'OUT', 'On IR (shoulder); the engine still projects 19.5.'],
    ],
  ],
  [
    'C35',
    [
      ['Jaxson Dart', 'QB', 'NYG', 'OUT', 'On IR (knee); the engine still projects 19.7.'],
    ],
  ],
  [
    'C36',
    [
      ['Deshaun Watson', 'QB', 'CLE', 'OUT', 'On IR after knee surgery; the engine still projects 15.9.'],
    ],
  ],
  [
    'C37',
    [
      ['Lamar Jackson', 'QB', 'BAL', 'OUT', 'On IR (thumb) and will not play again this season; the engine still projects 17.3.'],
    ],
  ],
  [
    'C38',
    [
      ['Jalen Hurts', 'QB', 'PHI', 'OUT', 'On IR; the engine still projects 14.9.'],
    ],
  ],
  [
    'C39',
    [
      ['J.J. McCarthy', 'QB', 'NYG', 'OUT', 'Out with a fractured right thumb, his coach confirmed Tuesday; the engine still projects 13.5.'],
    ],
  ],
  [
    'C40',
    [
      ['Malik Willis', 'QB', 'MIA', 'OUT', 'On IR with core-muscle surgery planned; the engine still projects 10.6.'],
    ],
  ],
  [
    'C41',
    [
      ['Jahmyr Gibbs', 'RB', 'DET', 'START', '25 carries and 6 targets for 24.4 last week, 29.1 a game on 22.2 carries; he was not on Wednesday\'s injury report after a hip contusion Monday, though Chicago allows the 12th-fewest RB points.'],
      ['Isiah Pacheco', 'RB', 'DET', 'SIT', 'Full practice Wednesday (ankle) after missing two games; 15 carries on 42% of the snaps in Week 14, his only game this season.'],
    ],
  ],
  [
    'C42',
    [
      ['Christian McCaffrey', 'RB', 'SF', 'START', 'San Francisco is implied for 29.0, the third-highest on the slate; 21.5 a game on a 19% target share, and Wednesday was a rest day, though he had 10 carries for 9.7 last week and rain is forecast.'],
    ],
  ],
  [
    'C43',
    [
      ['Kenneth Walker III', 'RB', 'KC', 'START', '20 carries on 70% of the snaps for 17.1 last week, 22.3 a game on 20.3 carries; the Chargers allow the 5th-most RB points, and Kansas City is implied for 25.5 on Saturday.'],
      ['Emmett Johnson', 'RB', 'KC', 'SIT', '4 carries on 34% of the snaps last week.'],
    ],
  ],
  [
    'C44',
    [
      ['Bijan Robinson', 'RB', 'ATL', 'START', 'Full practice Wednesday (knee), and he said he will play after missing Week 16; New Orleans allows the most RB points, and he averages 18.9 a game on 18.4 carries.'],
      ['Brian Robinson Jr.', 'RB', 'ATL', 'SIT', '8 carries on 45% of the snaps last week with Bijan Robinson out.'],
    ],
  ],
  [
    'C45',
    [
      ['Ashton Jeanty', 'RB', 'LV', 'START', '19 carries and 7 targets on 76% of the snaps for 25.7 last week, and 22.5 the game before; Arizona allows the 7th-most RB points, and Las Vegas is implied for 26.25.'],
    ],
  ],
  [
    'C46',
    [
      ['James Cook III', 'RB', 'BUF', 'START', 'Buffalo is implied for 29.5, the second-highest on the slate, and Miami allows the 9th-most RB points; 18.2 a game on 20.4 carries, though he played 54% of the snaps last week and Buffalo is a 15.5-point favorite.'],
    ],
  ],
  [
    'C47',
    [
      ['Chuba Hubbard', 'RB', 'CAR', 'START', '27 carries on 82% of the snaps for 17.7 last week, 23.1 a game on 20.1 carries; Wednesday was a rest day, though Seattle allows the 4th-fewest RB points.'],
    ],
  ],
  [
    'C48',
    [
      ['Tony Pollard', 'RB', 'TEN', 'START', '19 carries and 5 targets for 20.5 last week, and at least 90% of the snaps in each of his last four games; Pittsburgh allows the 16th-most RB points, though Tennessee is implied for 18.0.'],
    ],
  ],
  [
    'C49',
    [
      ['D\'Andre Swift', 'RB', 'CHI', 'START', 'The lead back with Kyle Monangai out (knee); 19 carries on 57% of the snaps for 22.0 last week, and Chicago is implied for 28.0, though Detroit allows the 11th-fewest RB points.'],
    ],
  ],
  [
    'C50',
    [
      ['Jonathan Taylor', 'RB', 'IND', 'START', '16.8 a game on 17.6 carries, though 13 carries on 68% of the snaps for 13.5 last week and 9.6 the game before; Cleveland allows the 13th-fewest RB points, and Indianapolis is implied for 17.75.'],
    ],
  ],
  [
    'C51',
    [
      ['Chase Brown', 'RB', 'CIN', 'START', 'Back from the ankle sprain that kept him out of Week 16, with full practices this week and no injury designation, per ESPN; Cincinnati is implied for 31.5 on Thursday, the highest on the slate, though Baltimore allows the 7th-fewest RB points.'],
      ['Samaje Perine', 'RB', 'CIN', 'SIT', '20 carries on 72% of the snaps for 31.6 last week with Chase Brown out; a part-time role again with Chase Brown back.'],
    ],
  ],
  [
    'C52',
    [
      ['Sean Tucker', 'RB', 'TB', 'START', '30 carries on 71% of the snaps for 21.9 last week and 21 carries for 21.3 the game before, with Bucky Irving out, and Irving is listed as out in our data; the Rams allow the 2nd-fewest RB points, though, and Tampa Bay is implied for 18.5.'],
    ],
  ],
  [
    'C53',
    [
      ['Cam Skattebo', 'RB', 'NYG', 'FLEX', 'Dallas allows the 2nd-most RB points and the Giants are implied for 25.25; his coach said Wednesday the plan is to lean on him, though he had 5 carries on 35% of the snaps for 4.3 last week.'],
      ['Tyrone Tracy Jr.', 'RB', 'NYG', 'SIT', '10 carries on 60% of the snaps for 6.8 last week.'],
    ],
  ],
  [
    'C54',
    [
      ['Javonte Williams', 'RB', 'DAL', 'FLEX', 'Dallas is implied for 28.25 and he played 80% of the snaps last week, though 7.6, 9.8 and 5.9 his last three games and the Giants allow the 16th-fewest RB points.'],
    ],
  ],
  [
    'C55',
    [
      ['Zach Charbonnet', 'RB', 'SEA', 'FLEX if active', 'Full practice Wednesday after missing Week 16, though it is unclear whether he has cleared the concussion protocol, per ESPN; Carolina allows the 3rd-most RB points, and Seattle is implied for 24.5.'],
      ['Emanuel Wilson', 'RB', 'SEA', 'SIT', '24 carries on 69% of the snaps for 13.9 last week in Charbonnet\'s place; limited Wednesday (shoulder), and a flex only if Charbonnet sits.'],
    ],
  ],
  [
    'C56',
    [
      ['Travis Etienne Jr.', 'RB', 'NO', 'FLEX', 'Atlanta allows the 4th-most RB points and New Orleans is implied for 24.0; 14 carries on 48% of the snaps last week, though for 6.7 in a split with Audric Estime.'],
    ],
  ],
  [
    'C57',
    [
      ['Josh Jacobs', 'RB', 'GB', 'FLEX', '16 carries and 4 targets on 75% of the snaps last week, though for 5.6; 18.1 and 17.5 the two games before, and Green Bay is implied for 22.5 on Monday.'],
      ['Chris Brooks', 'RB', 'GB', 'SIT', 'No carry or target on 30% of the snaps last week.'],
    ],
  ],
  [
    'C58',
    [
      ['Blake Corum', 'RB', 'LAR', 'FLEX', '13 carries and 4 targets on 53% of the snaps for 15.5 last week, and 27 carries for 23.4 the game before, though Tampa Bay allows the 6th-fewest RB points.'],
      ['Kyren Williams', 'RB', 'LAR', 'SIT', '4 carries and 9 targets on 69% of the snaps for 10.6 last week.'],
    ],
  ],
  [
    'C59',
    [
      ['Audric Estime', 'RB', 'NO', 'FLEX if active', 'Did not take part in Wednesday\'s walkthrough (illness) and questionable in our data; 21.3 and 23.7 his last two games, with 15 carries on 45% of the snaps last week, and Atlanta allows the 4th-most RB points.'],
      ['Alvin Kamara', 'RB', 'NO', 'SIT', '2 carries on 6% of the snaps last week.'],
    ],
  ],
  [
    'C60',
    [
      ['Bhayshul Tuten', 'RB', 'JAX', 'FLEX', '15 carries on 40% of the snaps for 11.5 last week, 15.0 a game on 16.5 carries; Jacksonville is implied for 25.0 on Saturday, though Washington allows the 9th-fewest RB points.'],
      ['J.K. Dobbins', 'RB', 'JAX', 'SIT', '13 carries on 33% of the snaps for 9.9 last week.'],
    ],
  ],
  [
    'C61',
    [
      ['Rhamondre Stevenson', 'RB', 'NE', 'FLEX', 'Denver allows the 15th-most RB points; 13.7 a game, though 6 carries on 53% of the snaps for 8.4 last week, he was limited Wednesday (knee), and New England is implied for 18.0.'],
    ],
  ],
  [
    'C62',
    [
      ['RJ Harvey', 'RB', 'DEN', 'FLEX', '17.6, 15.1, 11.7 and 13.2 his last four games on 5, 7, 6 and 6 targets; New England allows the 13th-most RB points, though he played 48% of the snaps last week.'],
    ],
  ],
  [
    'C63',
    [
      ['Jonah Coleman', 'RB', 'DEN', 'FLEX', '10 carries in each of his last two games and 18.2 two games ago; New England allows the 13th-most RB points, though 8.2 on 41% of the snaps last week.'],
    ],
  ],
  [
    'C64',
    [
      ['Omarion Hampton', 'RB', 'LAC', 'FLEX', '23 carries on 68% of the snaps last week, though for 10.8; Kansas City allows the 5th-fewest RB points, and the Chargers are implied for 18.0 on Saturday.'],
    ],
  ],
  [
    'C65',
    [
      ['Aaron Jones Sr.', 'RB', 'MIN', 'SIT', '13 carries on 55% of the snaps for 12.5 last week and the Jets allow the 14th-most RB points, but 9.7 and 9.3 the two games before in a split with Jordan Mason.'],
      ['Jordan Mason', 'RB', 'MIN', 'SIT', '10 carries on 32% of the snaps for 8.5 last week.'],
    ],
  ],
  [
    'C66',
    [
      ['Ollie Gordon II', 'RB', 'MIA', 'SIT', '16 carries and 4 targets on 76% of the snaps for 15.8 last week in his return, but he was limited Wednesday (ankle) and is questionable in our data, and Miami is implied for 14.0, the second-lowest on the slate.'],
    ],
  ],
  [
    'C67',
    [
      ['Derrick Henry', 'RB', 'BAL', 'SIT', '17 carries on 46% of the snaps for 0.4 last week, and Baltimore is an 11.5-point underdog on Thursday; Cincinnati allows the 10th-fewest RB points.'],
      ['Justice Hill', 'RB', 'BAL', 'SIT', '16 carries on 54% of the snaps for 17.3 last week, his fifth straight game above 12, but 5.1 carries a game.'],
    ],
  ],
  [
    'C68',
    [
      ['Tyler Allgeier', 'RB', 'ARI', 'SIT', '10 carries on 52% of the snaps for 15.5 last week and Las Vegas allows the 8th-most RB points, but he is in a split with Jeremiyah Love.'],
      ['Jeremiyah Love', 'RB', 'ARI', 'SIT', '13 carries on 48% of the snaps for 13.8 last week in his first game since Week 8.'],
    ],
  ],
  [
    'C69',
    [
      ['Braelon Allen', 'RB', 'NYJ', 'SIT', '24 carries for 20.6 and 20 carries for 20.0 his last two games, but he played 39% of the snaps last week to Breece Hall\'s 60%, and Minnesota allows the 8th-fewest RB points.'],
      ['Breece Hall', 'RB', 'NYJ', 'SIT', '21 carries on 60% of the snaps last week, for 8.0.'],
    ],
  ],
  [
    'C70',
    [
      ['Jacory Croskey-Merritt', 'RB', 'WAS', 'SIT', '23 carries on 60% of the snaps for 21.2 last week, but 1.4 the game before, and Jacksonville allows the fewest RB points.'],
    ],
  ],
  [
    'C71',
    [
      ['Jaylen Warren', 'RB', 'PIT', 'SIT', '13 carries in each of his last three games, for 9.4, 4.9 and 4.1; Tennessee allows the 10th-most RB points, though Drew Allar starts at quarterback.'],
    ],
  ],
  [
    'C72',
    [
      ['Woody Marks', 'RB', 'HOU', 'SIT', '17 carries on 51% of the snaps for 9.9 last week with David Montgomery on IR and Green Bay allows the 6th-most RB points, but Houston is implied for 19.0 on Monday.'],
    ],
  ],
  [
    'C73',
    [
      ['Quinshon Judkins', 'RB', 'CLE', 'SIT', '9 carries on 19% of the snaps last week in his return from a two-game absence.'],
      ['Dylan Sampson', 'RB', 'CLE', 'SIT', '8 carries and 5 targets on 69% of the snaps for 8.6 last week.'],
    ],
  ],
  [
    'C74',
    [
      ['Tank Bigsby', 'RB', 'PHI', 'SIT', 'Leads the backfield with Saquon Barkley on IR, per ESPN, and scored 13.7 last week, but on 12 carries and 34% of the snaps to AJ Dillon\'s 14 carries and 63%; Philadelphia is implied for 12.5, the lowest on the slate, and San Francisco allows the 3rd-fewest RB points.'],
      ['AJ Dillon', 'RB', 'PHI', 'SIT', '14 carries and 4 targets on 63% of the snaps for 7.8 last week.'],
    ],
  ],
  [
    'C75',
    [
      ['Bucky Irving', 'RB', 'TB', 'OUT', 'Listed as out in our data and absent from Wednesday\'s walkthrough (ankle and a personal matter); he has not played since Week 14, and the engine still projects 15.8.'],
    ],
  ],
  [
    'C76',
    [
      ['De\'Von Achane', 'RB', 'MIA', 'OUT', 'On IR (knee); the engine still projects 14.0.'],
    ],
  ],
  [
    'C77',
    [
      ['James Conner', 'RB', 'ARI', 'OUT', 'On IR (foot); the engine still projects 11.2.'],
    ],
  ],
  [
    'C78',
    [
      ['David Montgomery', 'RB', 'HOU', 'OUT', 'On IR (foot); the engine still projects 5.6.'],
    ],
  ],
  [
    'C79',
    [
      ['Kyle Monangai', 'RB', 'CHI', 'OUT', 'Out with an MCL sprain, his coach confirmed Tuesday; the engine still projects 7.8.'],
    ],
  ],
  [
    'C80',
    [
      ['Saquon Barkley', 'RB', 'PHI', 'OUT', 'On IR (neck); the engine still projects 6.2.'],
    ],
  ],
  [
    'C81',
    [
      ['Jaxon Smith-Njigba', 'WR', 'SEA', 'START', '11 targets for 27.2 last week, 25.5 a game on a 38% target share; Carolina allows the 3rd-most WR points, and Wednesday was a rest day.'],
    ],
  ],
  [
    'C82',
    [
      ['Ja\'Marr Chase', 'WR', 'CIN', 'START', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate; 19.5 a game on a 29% target share, though 5 targets for 14.0 last week.'],
    ],
  ],
  [
    'C83',
    [
      ['George Pickens', 'WR', 'DAL', 'START', '15 targets for 31.3 last week; Dallas is implied for 28.25 in a 53.5 total, the highest total on the slate, and CeeDee Lamb is in the concussion protocol.'],
    ],
  ],
  [
    'C84',
    [
      ['Amon-Ra St. Brown', 'WR', 'DET', 'START', '9 targets for 15.4 last week, 18.6 a game on a 29% target share; full practice Wednesday (ribs), and Chicago allows the 8th-most WR points.'],
    ],
  ],
  [
    'C85',
    [
      ['Tetairoa McMillan', 'WR', 'CAR', 'START', '22.4, 18.1, 34.1 and 21.7 his last four games, with 15 targets last week, though Seattle allows the 2nd-fewest WR points.'],
    ],
  ],
  [
    'C86',
    [
      ['Pat Bryant', 'WR', 'DEN', 'START', '31.5, 17.9, 21.4 and 27.1 his last four games, with 11 targets last week; New England allows the 4th-most WR points.'],
    ],
  ],
  [
    'C87',
    [
      ['Chris Olave', 'WR', 'NO', 'START', '27.6, 19.4 and 16.9 his last three games, after 1.9 in Spencer Rattler\'s first start of the season; Atlanta allows the 9th-most WR points, and New Orleans is implied for 24.0.'],
    ],
  ],
  [
    'C88',
    [
      ['Justin Jefferson', 'WR', 'MIN', 'START', '10 targets on 97% of the snaps for 11.9 last week, with a 32% target share on the season, though the Jets allow the 5th-fewest WR points in a 38.5 total.'],
    ],
  ],
  [
    'C89',
    [
      ['CeeDee Lamb', 'WR', 'DAL', 'START if active', 'In the concussion protocol and did not take part in Wednesday\'s walkthrough; 20.6 a game on a 31% target share, and Dallas is implied for 28.25.'],
      ['Ryan Flournoy', 'WR', 'DAL', 'SIT', '2 targets on 68% of the snaps for 0.0 last week.'],
    ],
  ],
  [
    'C90',
    [
      ['Khalil Shakir', 'WR', 'BUF', 'START', '20.0, 21.3, 25.0 and 23.3 his last four games, with 10 targets last week; Buffalo is implied for 29.5, the second-highest on the slate, though Miami allows the 11th-fewest WR points.'],
    ],
  ],
  [
    'C91',
    [
      ['Malik Nabers', 'WR', 'NYG', 'START', 'Dallas allows the 5th-most WR points in a 53.5 total, the highest total on the slate; a 29% target share on the season, though 8 targets for 6.6 last week and Jameis Winston starts at quarterback.'],
    ],
  ],
  [
    'C92',
    [
      ['Jameson Williams', 'WR', 'DET', 'START', '31.5, 13.8 and 16.0 his last three games; Chicago allows the 8th-most WR points in a 50.5 total.'],
    ],
  ],
  [
    'C93',
    [
      ['Tee Higgins', 'WR', 'CIN', 'START', 'Cincinnati is implied for 31.5 on Thursday, the highest on the slate; 16.9 a game, though 2 targets for 7.3 last week.'],
    ],
  ],
  [
    'C94',
    [
      ['Christian Watson', 'WR', 'GB', 'START', '11 targets in each of Weeks 14 and 15 and 8 targets on 92% of the snaps last week; 17.7 a game, though 10.1 last week and Houston allows the 8th-fewest WR points.'],
    ],
  ],
  [
    'C95',
    [
      ['Zay Flowers', 'WR', 'BAL', 'START', '10 targets in each of his last two games, for 10.4 and 10.9, with a 29% target share on the season; Baltimore is an 11.5-point underdog on Thursday, though Cincinnati allows the 15th-fewest WR points.'],
    ],
  ],
  [
    'C96',
    [
      ['Matthew Golden', 'WR', 'GB', 'START', '25.6, 25.4 and 16.5 in three of his last four games, 17.1 a game, though Houston allows the 8th-fewest WR points.'],
    ],
  ],
  [
    'C97',
    [
      ['Rashee Rice', 'WR', 'KC', 'FLEX', '9 targets for 19.6 last week, and Kansas City is implied for 25.5 on Saturday with Xavier Worthy not practicing Wednesday (shoulder), though 9.2, 5.5 and 2.7 his three games before.'],
    ],
  ],
  [
    'C98',
    [
      ['Antonio Williams', 'WR', 'WAS', 'FLEX', '14.6 and 21.3 his last two games; Jacksonville allows the 7th-most WR points, and Stefon Diggs was not on the field for the open part of Wednesday\'s practice (illness), though Washington is implied for 18.5 on Saturday.'],
    ],
  ],
  [
    'C99',
    [
      ['Rome Odunze', 'WR', 'CHI', 'FLEX', 'Chicago is implied for 28.0 and Detroit allows the 10th-most WR points, though he had 2 targets on 66% of the snaps for 9.6 last week.'],
    ],
  ],
  [
    'C100',
    [
      ['Harrison Wallace III', 'WR', 'ARI', 'FLEX', '10 targets in each of Weeks 13 and 15, for 21.4 and 19.4, and 7 targets on 92% of the snaps last week, with Michael Wilson on IR; Las Vegas allows the 6th-most WR points, though he scored 9.0 last week and Carson Beck starts at quarterback.'],
    ],
  ],
  [
    'C101',
    [
      ['DK Metcalf', 'WR', 'PIT', 'FLEX', 'Tennessee allows the most WR points and he had 11 targets on 93% of the snaps last week, though for 8.7, and Drew Allar starts at quarterback.'],
    ],
  ],
  [
    'C102',
    [
      ['Keenan Allen', 'WR', 'SF', 'FLEX', '8 targets on 71% of the snaps for 14.9 last week with Mike Evans and Deebo Samuel Sr. out, and neither practiced Wednesday; his own Wednesday was a rest day, San Francisco is implied for 29.0, the third-highest on the slate, and Philadelphia allows the 2nd-most WR points, though rain is forecast.'],
      ['Demarcus Robinson', 'WR', 'SF', 'SIT', '9 targets on 73% of the snaps for 12.4 last week with Evans and Samuel out, but 1 target in each of his two games before.'],
    ],
  ],
  [
    'C103',
    [
      ['Garrett Wilson', 'WR', 'NYJ', 'FLEX', '8 targets in each of his last three games, for 9.6, 17.7 and 25.6, though Minnesota allows the 3rd-fewest WR points and Geno Smith is questionable in our data (knee).'],
      ['Omar Cooper Jr.', 'WR', 'NYJ', 'SIT', '4 targets on 48% of the snaps for 16.2 last week, after 4.9 and 2.4 his two games before.'],
    ],
  ],
  [
    'C104',
    [
      ['Jakobi Meyers', 'WR', 'JAX', 'FLEX', '17.3 and 23.8 in Weeks 13 and 14 and 15.6 last week, after 0.0 in Week 15 with Trevor Lawrence out; Jacksonville is implied for 25.0 on Saturday and Washington allows the 12th-most WR points, though he had 4 targets last week.'],
    ],
  ],
  [
    'C105',
    [
      ['DJ Moore', 'WR', 'BUF', 'FLEX if active', 'Did not take part in Wednesday\'s walk-through (knee) and questionable in our data; 20.0, 29.3 and 14.0 his last three games, and Buffalo is implied for 29.5, the second-highest on the slate.'],
      ['Keon Coleman', 'WR', 'BUF', 'SIT', '4 targets on 69% of the snaps for 2.2 last week.'],
    ],
  ],
  [
    'C106',
    [
      ['Nico Collins', 'WR', 'HOU', 'FLEX', '94% of the snaps last week and Green Bay allows the 15th-most WR points, though 4.5, 15.3, 8.7 and 4.3 his last four games and Houston is implied for 19.0 on Monday.'],
    ],
  ],
  [
    'C107',
    [
      ['Konata Mumpfield', 'WR', 'LAR', 'FLEX', '12 targets on 87% of the snaps for 13.3 last week and 16.9 the game before, with Puka Nacua and Davante Adams on IR, though Tampa Bay allows the 12th-fewest WR points.'],
    ],
  ],
  [
    'C108',
    [
      ['Emeka Egbuka', 'WR', 'TB', 'FLEX', '9 targets for 22.9 last week, with a 22% target share on the season, though the Rams allow the 6th-fewest WR points and Tampa Bay is implied for 18.5.'],
    ],
  ],
  [
    'C109',
    [
      ['Parker Washington', 'WR', 'JAX', 'FLEX', '8 and 7 targets in his two games back from a shoulder injury, with a 27% target share on the season; Washington allows the 12th-most WR points, though he scored 8.3 and 1.4 in those two games.'],
    ],
  ],
  [
    'C110',
    [
      ['Drake London', 'WR', 'ATL', 'FLEX if active', 'Limited Wednesday and still in the concussion protocol, though trending in the right direction, his coach said; he left Week 15 on 28% of the snaps and did not play in Week 16, after 22.8 and 26.6 the two games before, and New Orleans allows the 7th-fewest WR points.'],
      ['Jahan Dotson', 'WR', 'ATL', 'SIT', '7 targets in each of his last two games, for 18.0 and 12.7; a flex only if London sits.'],
    ],
  ],
  [
    'C111',
    [
      ['Jaylen Waddle', 'WR', 'DEN', 'SIT', '8 targets in each of his last two games and New England allows the 4th-most WR points, but 10.6, 9.7, 10.4 and 9.9 his last four games.'],
    ],
  ],
  [
    'C112',
    [
      ['Marvin Harrison Jr.', 'WR', 'HOU', 'SIT', '15.8 and 18.6 his last two games and Green Bay allows the 15th-most WR points, but he has a 13% target share on the season and Houston is implied for 19.0 on Monday.'],
    ],
  ],
  [
    'C113',
    [
      ['Luther Burden III', 'WR', 'CHI', 'SIT', 'Detroit allows the 10th-most WR points, but 4 targets on 50% of the snaps for 5.2 last week, after 21.2 the game before.'],
    ],
  ],
  [
    'C114',
    [
      ['Caleb Douglas', 'WR', 'MIA', 'SIT', '13 targets for 26.0 last week, but 3.6 the game before, Kyle McCord is in line to start at quarterback, and Miami is implied for 14.0, the second-lowest on the slate.'],
    ],
  ],
  [
    'C115',
    [
      ['Carnell Tate', 'WR', 'TEN', 'SIT', 'Did not practice Wednesday (ankle) after missing Week 16, and questionable in our data; Pittsburgh allows the 10th-fewest WR points, and Tennessee is implied for 18.0.'],
      ['Calvin Ridley', 'WR', 'TEN', 'SIT', '9 targets on 87% of the snaps for 16.1 last week with Tate out, but 0.0 and 2.2 the two games before.'],
      ['Elic Ayomanor', 'WR', 'TEN', 'SIT', '6 targets on 98% of the snaps for 7.2 last week.'],
    ],
  ],
  [
    'C116',
    [
      ['DeVonta Smith', 'WR', 'PHI', 'SIT', 'Did not practice Wednesday (calf) and questionable in our data; 7 targets for 7.4 last week, and Philadelphia is implied for 12.5, the lowest on the slate.'],
      ['Makai Lemon', 'WR', 'PHI', 'SIT', '7 targets on 93% of the snaps for 7.4 last week.'],
    ],
  ],
  [
    'C117',
    [
      ['Deebo Samuel Sr.', 'WR', 'SF', 'SIT', 'Did not practice Wednesday (shoulder), and his coach does not expect him to practice this week; he did not play in Week 16.'],
      ['Mike Evans', 'WR', 'SF', 'SIT', 'Did not practice Wednesday (Achilles) after sitting out Week 16.'],
    ],
  ],
  [
    'C118',
    [
      ['Stefon Diggs', 'WR', 'WAS', 'SIT', 'Not on the field for the open part of Wednesday\'s practice (illness), per ESPN, and questionable in our data; 1 target for 1.7 last week.'],
    ],
  ],
  [
    'C119',
    [
      ['Xavier Worthy', 'WR', 'KC', 'SIT', 'Not practicing Wednesday (shoulder), per ESPN, and questionable in our data; 0.0, 2.2 and 0.2 his last three games.'],
    ],
  ],
  [
    'C120',
    [
      ['Brian Thomas Jr.', 'WR', 'JAX', 'SIT', 'Not seen at Wednesday\'s practice (hamstring), per ESPN, and questionable in our data; 0.0, 2.0, 0.0 and 3.5 his last four games.'],
    ],
  ],
  [
    'C121',
    [
      ['Tank Dell', 'WR', 'HOU', 'SIT', 'Questionable in our data after sitting out Week 16; 11.8 in Week 15, his last game.'],
    ],
  ],
  [
    'C122',
    [
      ['Ladd McConkey', 'WR', 'LAC', 'SIT', 'Kansas City allows the fewest WR points; 6 targets for 10.2 last week.'],
      ['Quentin Johnston', 'WR', 'LAC', 'SIT', '24.6, 12.2 and 15.4 his last three games, but Kansas City allows the fewest WR points and the Chargers are implied for 18.0 on Saturday.'],
    ],
  ],
  [
    'C123',
    [
      ['Jordan Addison', 'WR', 'MIN', 'SIT', '7 targets on 92% of the snaps for 7.2 last week; the Jets allow the 5th-fewest WR points.'],
    ],
  ],
  [
    'C124',
    [
      ['Jalen Coker', 'WR', 'CAR', 'SIT', '9 targets for 14.8 last week, but 4.8 the game before, and Seattle allows the 2nd-fewest WR points.'],
    ],
  ],
  [
    'C125',
    [
      ['Jordyn Tyson', 'WR', 'NO', 'SIT', '10 targets for 14.6 last week and Atlanta allows the 9th-most WR points, but 5.8, 11.6 and 7.8 his three games before.'],
    ],
  ],
  [
    'C126',
    [
      ['Savion Williams', 'WR', 'GB', 'SIT', '8 targets for 22.5 last week, but on 60% of the snaps, and Houston allows the 8th-fewest WR points.'],
    ],
  ],
  [
    'C127',
    [
      ['Tre Tucker', 'WR', 'LV', 'SIT', '2 targets in each of his last two games, for 9.5 and 1.8.'],
    ],
  ],
  [
    'C128',
    [
      ['KC Concepcion', 'WR', 'CLE', 'SIT', '5.6 and 5.5 his last two games, and Indianapolis allows the 13th-fewest WR points.'],
      ['Denzel Boston', 'WR', 'CLE', 'SIT', '6 targets on 88% of the snaps for 18.9 last week, but 2.9, 3.2 and 2.6 the three games before.'],
    ],
  ],
  [
    'C129',
    [
      ['Reggie Virgil', 'WR', 'ARI', 'SIT', '7 targets on 89% of the snaps last week, though for 4.5, after 18.9 the game before.'],
    ],
  ],
  [
    'C130',
    [
      ['Ja\'Kobi Lane', 'WR', 'BAL', 'SIT', '7 targets in each of his last two games, for 10.3 and 12.8, but a 14% target share on the season.'],
    ],
  ],
  [
    'C131',
    [
      ['Courtland Sutton', 'WR', 'DEN', 'SIT', '1.4, 5.5, 3.6 and 1.8 his last four games.'],
    ],
  ],
  [
    'C132',
    [
      ['Puka Nacua', 'WR', 'LAR', 'OUT', 'On IR (knee and toe); the engine still projects 23.4.'],
    ],
  ],
  [
    'C133',
    [
      ['Davante Adams', 'WR', 'LAR', 'OUT', 'On IR (hamstring) and will not practice this week, his coach said Wednesday; the engine still projects 13.7.'],
    ],
  ],
  [
    'C134',
    [
      ['Michael Wilson', 'WR', 'ARI', 'OUT', 'On IR (neck); the engine still projects 12.0.'],
    ],
  ],
  [
    'C135',
    [
      ['Terry McLaurin', 'WR', 'WAS', 'OUT', 'On IR after surgery on a torn patellar tendon; the engine still projects 11.1.'],
    ],
  ],
  [
    'C136',
    [
      ['Wan\'Dale Robinson', 'WR', 'TEN', 'OUT', 'On IR (ankle); the engine still projects 8.6.'],
    ],
  ],
  [
    'C137',
    [
      ['A.J. Brown', 'WR', 'NE', 'OUT', 'On IR (hamstring); the engine still projects 7.4.'],
    ],
  ],
  [
    'C138',
    [
      ['Alec Pierce', 'WR', 'IND', 'OUT', 'On IR (heel); the engine still projects 8.4.'],
    ],
  ],
  [
    'C139',
    [
      ['Malik Washington', 'WR', 'MIA', 'OUT', 'On IR (knee); the engine still projects 8.6.'],
    ],
  ],
  [
    'C140',
    [
      ['Brock Bowers', 'TE', 'LV', 'START', '10 and 9 targets his last two games, for 20.0 and 19.0; Arizona allows the 3rd-most TE points, and Las Vegas is implied for 26.25.'],
      ['Ian Thomas', 'TE', 'LV', 'SIT', 'In the concussion protocol and not at Wednesday\'s practice, per ESPN; 8 targets for 14.5 last week.'],
    ],
  ],
  [
    'C141',
    [
      ['Trey McBride', 'TE', 'ARI', 'START', '9 targets on 81% of the snaps last week, 15.7 a game on a 29% target share; Las Vegas allows the 7th-most TE points, though he scored 4.2 last week and was limited Wednesday (knee), which his coach tied to his snap count.'],
    ],
  ],
  [
    'C142',
    [
      ['Isaiah Likely', 'TE', 'NYG', 'START', '11 targets on 91% of the snaps for 22.6 last week, with a 26% target share on the season; the Giants are implied for 25.25 in a 53.5 total, the highest total on the slate, though Dallas allows the 15th-fewest TE points and Jameis Winston starts at quarterback.'],
    ],
  ],
  [
    'C143',
    [
      ['Travis Kelce', 'TE', 'KC', 'START', '10 targets on 82% of the snaps for 12.0 last week, 12.9 a game; Kansas City is implied for 25.5 on Saturday, though the Chargers allow the 11th-fewest TE points.'],
    ],
  ],
  [
    'C144',
    [
      ['Harold Fannin Jr.', 'TE', 'CLE', 'START', 'At least 7 targets in each of his last four games, 12.4 a game; Indianapolis allows the 14th-most TE points.'],
    ],
  ],
  [
    'C145',
    [
      ['Tyler Warren', 'TE', 'IND', 'START', '10 targets in each of his last two games, for 12.5 and 21.3; Cleveland allows the 16th-most TE points, though Indianapolis is implied for 17.75.'],
    ],
  ],
  [
    'C146',
    [
      ['George Kittle', 'TE', 'SF', 'START', 'San Francisco is implied for 29.0, the third-highest on the slate, and Mike Evans and Deebo Samuel Sr. did not practice Wednesday; 13.7 a game, though 4 targets for 4.7 last week and Philadelphia allows the 4th-fewest TE points.'],
    ],
  ],
  [
    'C147',
    [
      ['T.J. Hockenson', 'TE', 'MIN', 'START', '8, 8 and 9 targets his last three games, 11.6 a game; the Jets allow the 15th-most TE points.'],
    ],
  ],
  [
    'C148',
    [
      ['Colston Loveland', 'TE', 'CHI', 'START', 'Detroit allows the most TE points and Chicago is implied for 28.0, though he had 5 targets on 63% of the snaps for 5.2 last week in his first game since Week 12.'],
    ],
  ],
  [
    'C149',
    [
      ['Dalton Kincaid', 'TE', 'BUF', 'START', '8 targets for 18.1 last week, and Buffalo is implied for 29.5, the second-highest on the slate, though he played 60% of the snaps and was limited in Wednesday\'s walk-through (hip).'],
    ],
  ],
  [
    'C150',
    [
      ['Brenton Strange', 'TE', 'JAX', 'START', 'Washington allows the 2nd-most TE points and Jacksonville is implied for 25.0 on Saturday; 5 targets for 7.5 last week, 7.7 a game.'],
    ],
  ],
  [
    'C151',
    [
      ['Kyle Pitts Sr.', 'TE', 'ATL', 'START', '6 targets on 86% of the snaps last week and New Orleans allows the 11th-most TE points, though he was limited Wednesday (foot), a listing he has played through three weeks running, and Daniel Jones starts at quarterback.'],
    ],
  ],
  [
    'C152',
    [
      ['Hunter Henry', 'TE', 'NE', 'SIT', 'Denver allows the 4th-most TE points, but 3 targets for 3.7 last week with Tommy DeVito at quarterback, and New England is implied for 18.0.'],
    ],
  ],
  [
    'C153',
    [
      ['Mark Andrews', 'TE', 'BAL', 'SIT', '6 targets for 8.9 last week and Cincinnati allows the 5th-most TE points, but 6.6 a game.'],
    ],
  ],
  [
    'C154',
    [
      ['Sam LaPorta', 'TE', 'DET', 'SIT', '5.3, 5.8, 6.3 and 5.5 his last four games, and Chicago allows the 5th-fewest TE points.'],
    ],
  ],
  [
    'C155',
    [
      ['Dallas Goedert', 'TE', 'PHI', 'SIT', '3 targets for 6.9 last week in his first game since Week 12; Philadelphia is implied for 12.5, the lowest on the slate.'],
    ],
  ],
  [
    'C156',
    [
      ['Juwan Johnson', 'TE', 'NO', 'SIT', '1 target on 34% of the snaps last week, though for 11.2; Atlanta allows the 14th-fewest TE points.'],
    ],
  ],
  [
    'C157',
    [
      ['Brevyn Spann-Ford', 'TE', 'DAL', 'SIT', '6 targets on 90% of the snaps for 21.3 last week with Jake Ferguson on IR, but 2.5, 4.6 and 3.5 his three games before.'],
    ],
  ],
  [
    'C158',
    [
      ['Colby Parkinson', 'TE', 'LAR', 'SIT', '10 targets for 15.1 two games ago and Tampa Bay allows the 9th-most TE points, but 5 targets for 7.0 last week, and he was limited Wednesday (hip).'],
    ],
  ],
  [
    'C159',
    [
      ['Pat Freiermuth', 'TE', 'PIT', 'SIT', 'Limited Wednesday (knee and hamstring) after missing Week 16, and questionable in our data.'],
    ],
  ],
  [
    'C160',
    [
      ['Tommy Tremble', 'TE', 'CAR', 'SIT', '25.7 and 17.0 in Weeks 14 and 15, but -0.1 on 3 targets last week, and Seattle allows the 13th-fewest TE points.'],
    ],
  ],
  [
    'C161',
    [
      ['David Njoku', 'TE', 'LAC', 'SIT', '5 targets on 41% of the snaps for 4.1 last week.'],
      ['Charlie Kolar', 'TE', 'LAC', 'SIT', '4 targets on 59% of the snaps for 7.4 last week.'],
    ],
  ],
  [
    'C162',
    [
      ['Cade Otton', 'TE', 'TB', 'SIT', '2 targets in each of his last two games, and the Rams allow the 2nd-fewest TE points.'],
    ],
  ],
  [
    'C163',
    [
      ['Jonnu Smith', 'TE', 'GB', 'SIT', '6 targets on 81% of the snaps for 8.5 last week with Tucker Kraft on IR, but Houston allows the 7th-fewest TE points.'],
    ],
  ],
  [
    'C164',
    [
      ['Michael Mayer', 'TE', 'LV', 'OUT', 'Placed on IR Tuesday (knee); the engine still projects 5.9.'],
    ],
  ],
  [
    'C165',
    [
      ['Tucker Kraft', 'TE', 'GB', 'OUT', 'On IR (knee); the engine still projects 6.0.'],
    ],
  ],
  [
    'C166',
    [
      ['Jake Ferguson', 'TE', 'DAL', 'OUT', 'On IR (knee); the engine still projects 6.2.'],
    ],
  ],
  [
    'C167',
    [
      ['San Francisco 49ers', 'DEF', 'SF', 'START', 'Philadelphia is implied for 12.5, the lowest on the slate, with Tanner McKee at quarterback and rain forecast; 10.5 a game.'],
    ],
  ],
  [
    'C168',
    [
      ['Minnesota Vikings', 'DEF', 'MIN', 'START', 'The Jets are implied for 17.0, the third-lowest on the slate, and Geno Smith is questionable in our data (knee); 12.6 a game, though 5 and 8 the last two weeks.'],
    ],
  ],
  [
    'C169',
    [
      ['Pittsburgh Steelers', 'DEF', 'PIT', 'START', 'Tennessee is implied for 18.0 in a 38.5 total; 11.0 a game, with 13 and 11 the last two weeks.'],
    ],
  ],
  [
    'C170',
    [
      ['Cleveland Browns', 'DEF', 'CLE', 'START', 'Indianapolis is implied for 17.75; 18 last week, 8.9 a game.'],
    ],
  ],
  [
    'C171',
    [
      ['Kansas City Chiefs', 'DEF', 'KC', 'START', 'The Chargers are implied for 18.0 on Saturday; 17 last week, 9.7 a game.'],
    ],
  ],
  [
    'C172',
    [
      ['Denver Broncos', 'DEF', 'DEN', 'START', 'New England is implied for 18.0 with Tommy DeVito slated to start for Drake Maye; 8.3 a game.'],
    ],
  ],
  [
    'C173',
    [
      ['Buffalo Bills', 'DEF', 'BUF', 'START', 'Miami is implied for 14.0, the second-lowest on the slate, with Kyle McCord in line to start, though 6.7 a game and 5 or fewer in each of the last four weeks.'],
    ],
  ],
  [
    'C174',
    [
      ['Seattle Seahawks', 'DEF', 'SEA', 'START', '12.1 a game, with 12 last week; Carolina is implied for 21.0.'],
    ],
  ],
];

const DST_TABLE = [
  ['San Francisco 49ers', 'vs PHI', '12.5', 'START (DST1)', 'Philadelphia is implied for 12.5, the lowest on the slate, with Tanner McKee at quarterback and rain forecast; 10.5 a game.'],
  ['Minnesota Vikings', 'at NYJ', '17', 'START (DST2)', 'The Jets are implied for 17.0, the third-lowest on the slate, and Geno Smith is questionable in our data (knee); 12.6 a game, though 5 and 8 the last two weeks.'],
  ['Pittsburgh Steelers', 'at TEN', '18', 'START (DST3)', 'Tennessee is implied for 18.0 in a 38.5 total; 11.0 a game, with 13 and 11 the last two weeks.'],
  ['Cleveland Browns', 'vs IND', '17.75', 'START (DST4)', 'Indianapolis is implied for 17.75; 18 last week, 8.9 a game.'],
  ['Kansas City Chiefs', 'at LAC', '18', 'START (DST5)', 'The Chargers are implied for 18.0 on Saturday; 17 last week, 9.7 a game.'],
  ['Denver Broncos', 'at NE', '18', 'START (DST6)', 'New England is implied for 18.0 with Tommy DeVito slated to start for Drake Maye; 8.3 a game.'],
  ['Buffalo Bills', 'at MIA', '14', 'START (DST7)', 'Miami is implied for 14.0, the second-lowest on the slate, with Kyle McCord in line to start, though 6.7 a game and 5 or fewer in each of the last four weeks.'],
  ['Seattle Seahawks', 'at CAR', '21', 'START (DST8)', '12.1 a game, with 12 last week; Carolina is implied for 21.0.'],
];

const INJ_OUT = [
  ['Drake Maye', 'QB', 'NE', 'Out for Sunday and will not practice this week, his coach said Monday (fibula); the engine still projects 19.3.', 'Tommy DeVito (SIT) is slated to start again.', 'out', 'C33'],
  ['Tyler Shough', 'QB', 'NO', 'On IR (shoulder); the engine still projects 19.5.', 'Spencer Rattler (START, QB7) is the starter.', 'out', 'C34'],
  ['Jaxson Dart', 'QB', 'NYG', 'On IR (knee); the engine still projects 19.7.', 'Jameis Winston (SIT) starts.', 'out', 'C35'],
  ['Deshaun Watson', 'QB', 'CLE', 'On IR after knee surgery; the engine still projects 15.9.', 'Shedeur Sanders (SIT) is first on the depth chart.', 'out', 'C36'],
  ['Lamar Jackson', 'QB', 'BAL', 'On IR (thumb) and will not play again this season; the engine still projects 17.3.', 'Jacoby Brissett (SIT) is the starter.', 'out', 'C37'],
  ['Jalen Hurts', 'QB', 'PHI', 'On IR; the engine still projects 14.9.', 'Tanner McKee (SIT) starts again.', 'out', 'C38'],
  ['J.J. McCarthy', 'QB', 'NYG', 'Out with a fractured right thumb, his coach confirmed Tuesday; the engine still projects 13.5.', 'Jameis Winston (SIT) starts.', 'out', 'C39'],
  ['Malik Willis', 'QB', 'MIA', 'On IR with core-muscle surgery planned; the engine still projects 10.6.', 'Kyle McCord (SIT) is in line to start.', 'out', 'C40'],
  ['Bucky Irving', 'RB', 'TB', 'Listed as out in our data and absent from Wednesday\'s walkthrough (ankle and a personal matter); he has not played since Week 14, and the engine still projects 15.8.', 'Sean Tucker (START, RB12).', 'out', 'C75'],
  ['De\'Von Achane', 'RB', 'MIA', 'On IR (knee); the engine still projects 14.0.', 'Ollie Gordon II (SIT, RB26), who was limited Wednesday. No Miami back has a start or flex call.', 'out', 'C76'],
  ['James Conner', 'RB', 'ARI', 'On IR (foot); the engine still projects 11.2.', 'Tyler Allgeier (SIT) and Jeremiyah Love (SIT). No Arizona back has a start or flex call.', 'out', 'C77'],
  ['David Montgomery', 'RB', 'HOU', 'On IR (foot); the engine still projects 5.6.', 'Woody Marks (SIT). No Houston back has a start or flex call.', 'out', 'C78'],
  ['Kyle Monangai', 'RB', 'CHI', 'Out with an MCL sprain, his coach confirmed Tuesday; the engine still projects 7.8.', 'D\'Andre Swift (START, RB9) is the lead back.', 'out', 'C79'],
  ['Saquon Barkley', 'RB', 'PHI', 'On IR (neck); the engine still projects 6.2.', 'Tank Bigsby (SIT) and AJ Dillon (SIT). No Philadelphia back has a start or flex call.', 'out', 'C80'],
  ['Puka Nacua', 'WR', 'LAR', 'On IR (knee and toe); the engine still projects 23.4.', 'Konata Mumpfield (FLEX, WR27).', 'out', 'C132'],
  ['Davante Adams', 'WR', 'LAR', 'On IR (hamstring) and will not practice this week, his coach said Wednesday; the engine still projects 13.7.', 'Konata Mumpfield (FLEX, WR27).', 'out', 'C133'],
  ['Michael Wilson', 'WR', 'ARI', 'On IR (neck); the engine still projects 12.0.', 'Harrison Wallace III (FLEX, WR20) and Reggie Virgil (SIT).', 'out', 'C134'],
  ['Terry McLaurin', 'WR', 'WAS', 'On IR after surgery on a torn patellar tendon; the engine still projects 11.1.', 'Antonio Williams (FLEX, WR18) and Stefon Diggs (SIT), who was not on the field for the open part of Wednesday\'s practice.', 'out', 'C135'],
  ['Wan\'Dale Robinson', 'WR', 'TEN', 'On IR (ankle); the engine still projects 8.6.', 'Carnell Tate (SIT), who did not practice Wednesday, Calvin Ridley (SIT) and Elic Ayomanor (SIT). No Tennessee receiver has a start or flex call.', 'out', 'C136'],
  ['A.J. Brown', 'WR', 'NE', 'On IR (hamstring); the engine still projects 7.4.', 'No other New England receiver has a call.', 'out', 'C137'],
  ['Alec Pierce', 'WR', 'IND', 'On IR (heel); the engine still projects 8.4.', 'No other Indianapolis receiver has a call.', 'out', 'C138'],
  ['Malik Washington', 'WR', 'MIA', 'On IR (knee); the engine still projects 8.6.', 'Caleb Douglas (SIT). No Miami receiver has a start or flex call.', 'out', 'C139'],
  ['Michael Mayer', 'TE', 'LV', 'Placed on IR Tuesday (knee); the engine still projects 5.9.', 'Brock Bowers (START, TE1).', 'out', 'C164'],
  ['Tucker Kraft', 'TE', 'GB', 'On IR (knee); the engine still projects 6.0.', 'Jonnu Smith (SIT).', 'out', 'C165'],
  ['Jake Ferguson', 'TE', 'DAL', 'On IR (knee); the engine still projects 6.2.', 'Brevyn Spann-Ford (SIT).', 'out', 'C166'],
];

const INJ_THU = [];

const INJ_INTL = [
  ['Stefon Diggs', 'WR', 'WAS', 'Not on the field for the open part of Wednesday\'s practice (illness), per ESPN, and questionable in our data; 1 target for 1.7 last week.', 'Antonio Williams (FLEX, WR18). Carry a receiver who kicks off Sunday or later.', 'sit', 'C118'],
  ['Xavier Worthy', 'WR', 'KC', 'Not practicing Wednesday (shoulder), per ESPN, and questionable in our data; 0.0, 2.2 and 0.2 his last three games.', 'Rashee Rice (FLEX, WR17). Carry a receiver who kicks off Sunday or later.', 'sit', 'C119'],
  ['Brian Thomas Jr.', 'WR', 'JAX', 'Not seen at Wednesday\'s practice (hamstring), per ESPN, and questionable in our data; 0.0, 2.0, 0.0 and 3.5 his last four games.', 'Jakobi Meyers (FLEX, WR24) and Parker Washington (FLEX, WR29). Carry a receiver who kicks off Sunday or later.', 'sit', 'C120'],
];

const INJ_ONE = [
  ['Zach Charbonnet', 'RB', 'SEA', 'Full practice Wednesday after missing Week 16, though it is unclear whether he has cleared the concussion protocol, per ESPN; Carolina allows the 3rd-most RB points, and Seattle is implied for 24.5.', 'Emanuel Wilson (SIT), a flex only if Charbonnet sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C55'],
  ['Audric Estime', 'RB', 'NO', 'Did not take part in Wednesday\'s walkthrough (illness) and questionable in our data; 21.3 and 23.7 his last two games, with 15 carries on 45% of the snaps last week, and Atlanta allows the 4th-most RB points.', 'Travis Etienne Jr. (FLEX, RB16). Carry a back who kicks off at 4:05p or later.', 'gtd', 'C59'],
  ['CeeDee Lamb', 'WR', 'DAL', 'In the concussion protocol and did not take part in Wednesday\'s walkthrough; 20.6 a game on a 31% target share, and Dallas is implied for 28.25.', 'George Pickens (START, WR3) and Ryan Flournoy (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C89'],
  ['DJ Moore', 'WR', 'BUF', 'Did not take part in Wednesday\'s walk-through (knee) and questionable in our data; 20.0, 29.3 and 14.0 his last three games, and Buffalo is implied for 29.5, the second-highest on the slate.', 'Khalil Shakir (START, WR10) and Keon Coleman (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C105'],
  ['Drake London', 'WR', 'ATL', 'Limited Wednesday and still in the concussion protocol, though trending in the right direction, his coach said; he left Week 15 on 28% of the snaps and did not play in Week 16, after 22.8 and 26.6 the two games before, and New Orleans allows the 7th-fewest WR points.', 'Jahan Dotson (SIT), a flex only if London sits. Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C110'],
  ['Geno Smith', 'QB', 'NYJ', 'Limited Wednesday (knee) and questionable in our data after leaving last week\'s game in the first quarter; Minnesota allows the fewest QB points, and the Jets are implied for 17.0, the third-lowest on the slate.', 'Cade Klubnik (SIT), the starter only if Geno Smith is not ready.', 'sit', 'C32'],
  ['Ollie Gordon II', 'RB', 'MIA', '16 carries and 4 targets on 76% of the snaps for 15.8 last week in his return, but he was limited Wednesday (ankle) and is questionable in our data, and Miami is implied for 14.0, the second-lowest on the slate.', 'No Miami back has a start or flex call. Carry a back who kicks off at 4:05p or later.', 'sit', 'C66'],
  ['Carnell Tate', 'WR', 'TEN', 'Did not practice Wednesday (ankle) after missing Week 16, and questionable in our data; Pittsburgh allows the 10th-fewest WR points, and Tennessee is implied for 18.0.', 'Calvin Ridley (SIT) and Elic Ayomanor (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C115'],
  ['Pat Freiermuth', 'TE', 'PIT', 'Limited Wednesday (knee and hamstring) after missing Week 16, and questionable in our data.', 'No other Pittsburgh tight end has a call. Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C159'],
];

const INJ_LATE = [
  ['DeVonta Smith', 'WR', 'PHI', 'Did not practice Wednesday (calf) and questionable in our data; 7 targets for 7.4 last week, and Philadelphia is implied for 12.5, the lowest on the slate.', 'Makai Lemon (SIT). Carry a receiver who kicks off Sunday night or Monday.', 'sit', 'C116'],
  ['Deebo Samuel Sr.', 'WR', 'SF', 'Did not practice Wednesday (shoulder), and his coach does not expect him to practice this week; he did not play in Week 16.', 'Keenan Allen (FLEX, WR22) and Demarcus Robinson (SIT). Carry a receiver who kicks off Sunday night or Monday.', 'sit', 'C117'],
  ['Mike Evans', 'WR', 'SF', 'Did not practice Wednesday (Achilles) after sitting out Week 16.', 'Keenan Allen (FLEX, WR22) and Demarcus Robinson (SIT). Carry a receiver who kicks off Sunday night or Monday.', 'sit', 'C117'],
  ['Ian Thomas', 'TE', 'LV', 'In the concussion protocol and not at Wednesday\'s practice, per ESPN; 8 targets for 14.5 last week.', 'Brock Bowers (START, TE1). Carry a tight end who kicks off Sunday night or Monday.', 'sit', 'C140'],
];

const INJ_NIGHT = [
  ['Tommy DeVito', 'QB', 'NE', 'Slated to start again with Drake Maye out; limited Wednesday (chest) and questionable in our data; 2.0 on 79% of the snaps last week, and New England is implied for 18.0.', 'No New England quarterback has a start call.', 'sit', 'C27'],
];

const INJ_MNF = [
  ['Tank Dell', 'WR', 'HOU', 'Questionable in our data after sitting out Week 16; 11.8 in Week 15, his last game.', 'Nico Collins (FLEX, WR26) and Marvin Harrison Jr. (SIT, WR32).', 'sit', 'C121'],
];

// Matchup map rows are [team, opponent, qb, rb, wr, te]: the opposing defense's FPA rank, Weeks 1 to 16 (1 = most points allowed).
const MATCHUPS = [
  ['BAL', 'at CIN', 10, 23, 18, 5],
  ['CIN', 'vs BAL', 8, 26, 13, 8],
  ['WAS', 'at JAX', 24, 32, 7, 24],
  ['JAX', 'vs WAS', 9, 24, 12, 2],
  ['KC', 'at LAC', 20, 5, 16, 22],
  ['LAC', 'vs KC', 31, 28, 32, 6],
  ['BUF', 'at MIA', 12, 9, 22, 13],
  ['MIA', 'vs BUF', 16, 12, 11, 21],
  ['IND', 'at CLE', 26, 20, 24, 16],
  ['CLE', 'vs IND', 14, 11, 20, 14],
  ['LAR', 'at TB', 28, 27, 21, 9],
  ['TB', 'vs LAR', 23, 31, 27, 31],
  ['MIN', 'at NYJ', 17, 14, 28, 15],
  ['NYJ', 'vs MIN', 32, 25, 30, 27],
  ['NO', 'at ATL', 15, 4, 9, 19],
  ['ATL', 'vs NO', 19, 1, 26, 11],
  ['NYG', 'at DAL', 5, 2, 5, 18],
  ['DAL', 'vs NYG', 7, 17, 19, 17],
  ['PIT', 'at TEN', 1, 10, 1, 12],
  ['TEN', 'vs PIT', 29, 16, 23, 32],
  ['SEA', 'at CAR', 18, 3, 3, 23],
  ['CAR', 'vs SEA', 30, 29, 31, 20],
  ['LV', 'at ARI', 3, 7, 17, 3],
  ['ARI', 'vs LV', 4, 8, 6, 7],
  ['DET', 'at CHI', 11, 21, 8, 28],
  ['CHI', 'vs DET', 2, 22, 10, 1],
  ['PHI', 'at SF', 21, 30, 14, 10],
  ['SF', 'vs PHI', 6, 19, 2, 29],
  ['DEN', 'at NE', 22, 13, 4, 25],
  ['NE', 'vs DEN', 13, 15, 29, 4],
  ['HOU', 'at GB', 27, 6, 15, 30],
  ['GB', 'vs HOU', 25, 18, 25, 26],
];

// Rows rise into place and stay fully opaque, so their text is readable at every resting scroll position.
const champRowIn = keyframes`from { transform: translateY(14px); }`;
const champSheen = keyframes`from { transform: translateX(-110%); } to { transform: translateX(260%); }`;
// Row i ends at entry (51 + 7i)%, so the eighth row finishes at entry 100%.
const champRowMotion = (i) => ({
  '@supports (animation-timeline: view())': {
    animation: `${champRowIn} linear both`,
    animationTimeline: '--champ-card',
    animationRange: `entry ${i * 7}% entry ${51 + i * 7}%`,
  },
  '@media (prefers-reduced-motion: reduce), print': { animation: 'none' },
});

function ChampionshipLineupCard({ rows }) {
  const fmt = (v) => (Number.isInteger(v * 10) ? v.toFixed(1) : v.toFixed(2));
  return (
    <Box
      component="section"
      aria-label="Championship lineup card"
      sx={{
        border: '1px solid var(--warning)', borderRadius: 'var(--radius-md, 10px)', background: 'var(--surface)',
        overflow: 'hidden', my: 3, viewTimelineName: '--champ-card',
      }}
    >
      <Box
        sx={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 2, rowGap: 0.5,
          p: '10px 14px', background: 'linear-gradient(100deg, #b8811f 0%, #f5c451 32%, #fff1c7 50%, #f5c451 68%, #b8811f 100%)',
          position: 'relative', overflow: 'hidden',
          '@media (max-width: 480px)': { flexDirection: 'column' },
          // Off the left edge until the sweep starts; overflow hidden on the band clips it.
          '&::after': {
            content: '""', position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%',
            background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.6), transparent)', transform: 'translateX(-110%)', pointerEvents: 'none',
            '@supports (animation-timeline: view())': { animation: `${champSheen} linear both`, animationTimeline: '--champ-card', animationRange: 'entry 40% entry 100%' },
            '@media (prefers-reduced-motion: reduce), print': { animation: 'none' },
          },
        }}
      >
        {/* The text sits above the sheen so it stays readable while the sheen passes under it. */}
        <Box sx={{ fontWeight: 800, letterSpacing: '0.12em', fontSize: '0.8rem', color: '#1a1206', position: 'relative', zIndex: 1 }}>CHAMPIONSHIP LINEUP CARD</Box>
        <Box sx={{ fontSize: '0.8rem', color: '#1a1206', position: 'relative', zIndex: 1 }}>Week 17 · Championship Edition</Box>
      </Box>
      <Box component="ol" role="list" sx={{ listStyle: 'none', m: '0 !important', p: '0 !important' }}>
        {rows.map(([slot, name, team, matchup, day, verdict, implied, oppRank], i) => {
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
                ...champRowMotion(i),
              }}
            >
              <Box sx={{ fontWeight: 800, fontSize: '0.72rem', letterSpacing: '0.06em', color: '#1a1206', background: '#f5c451', border: '1px solid #b8811f', borderRadius: '6px', textAlign: 'center', py: '4px' }}>
                {slot}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ fontWeight: 700, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{name}</Box>
                <Box sx={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {oppRank === null ? detail : `${detail} · opp\u00a0rank\u00a0${oppRank}`}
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
  ['QB', 'Josh Allen', 'BUF', 'at MIA', 'Sun', 'START', 29.5, 12],
  ['RB1', 'Jahmyr Gibbs', 'DET', 'at CHI', 'Sun', 'START', 22.5, 21],
  ['RB2', 'Christian McCaffrey', 'SF', 'vs PHI', 'Sun', 'START', 29, 19],
  ['WR1', 'Jaxon Smith-Njigba', 'SEA', 'at CAR', 'Sun', 'START', 24.5, 3],
  ['WR2', 'Ja\'Marr Chase', 'CIN', 'vs BAL', 'Thu', 'START', 31.5, 13],
  ['TE', 'Brock Bowers', 'LV', 'at ARI', 'Sun', 'START', 26.25, 3],
  ['FLEX', 'Kenneth Walker III', 'KC', 'at LAC', 'Sat', 'START', 25.5, 5],
  ['D/ST', 'San Francisco 49ers', 'SF', 'vs PHI', 'Sun', 'START', 12.5, null],
];

// Lock Board windows are { day, date, count, games, names } in kickoff order. Generated from the Position Tiers and the dump.
const LOCK_WINDOWS = [
  { day: 'Thu', date: 'Dec 31', count: 1, games: ['BAL at CIN 8:15p'], names: ['Joe Burrow', 'Ja\'Marr Chase'] },
  { day: 'Sat', date: 'Jan 2', count: 2, games: ['WAS at JAX 4:30p', 'KC at LAC 8:00p'], names: ['Kenneth Walker III', 'Travis Kelce'] },
  { day: 'Sun', date: 'Jan 3', count: 12, games: ['NO at ATL 1:00p', 'SEA at CAR 1:00p', 'IND at CLE 1:00p', 'NYG at DAL 1:00p', 'BUF at MIA 1:00p', 'MIN at NYJ 1:00p', 'LAR at TB 1:00p', 'PIT at TEN 1:00p', 'LV at ARI 4:05p', 'DET at CHI 4:25p', 'PHI at SF 4:25p', 'DEN at NE 8:20p'], names: ['Josh Allen', 'Dak Prescott', 'Caleb Williams', 'Brock Purdy', 'Jahmyr Gibbs', 'Christian McCaffrey', 'Bijan Robinson', 'Ashton Jeanty', 'James Cook III', 'Chuba Hubbard', 'Tony Pollard', 'Jaxon Smith-Njigba', 'George Pickens', 'Amon-Ra St. Brown', 'Tetairoa McMillan', 'Pat Bryant', 'Chris Olave', 'Justin Jefferson', 'Brock Bowers', 'Trey McBride', 'Isaiah Likely'] },
  { day: 'Mon', date: 'Jan 4', count: 1, games: ['HOU at GB 8:15p'], names: ['Jordan Love'] },
];

// Cut Line rows are [name, pos, [oldest, middle, latest]]: the last ranked start and the first name outside the cutoff at each position. Generated from the Position Tiers and the dump.
const CUT_LINE = [
  ['Anthony Richardson Sr.', 'QB', [26.5, 16.4, 16.4]],
  ['Justin Herbert', 'QB', [32.6, 22.4, 19.9]],
  ['Omarion Hampton', 'RB', [12.9, 8.6, 10.8]],
  ['Aaron Jones Sr.', 'RB', [9.7, 9.3, 12.5]],
  ['Drake London', 'WR', [22.8, 26.6, 0.0]],
  ['Jaylen Waddle', 'WR', [9.7, 10.4, 9.9]],
  ['Kyle Pitts Sr.', 'TE', [6.8, 17.7, 6.6]],
  ['Hunter Henry', 'TE', [7.3, 15.0, 3.7]],
];

const SLOT = (slot) => GAMES.filter((g) => g.slot === slot).map((g) => <GameCard key={g.id} g={g} />);

const QB_NEXT = 'Sits and unranked: C.J. Stroud, Patrick Mahomes, Bryce Young, Cam Ward, Jayden Daniels, Kirk Cousins, Matthew Stafford, Baker Mayfield, Jacoby Brissett, Shedeur Sanders, Jameis Winston, Kyle McCord, Tommy DeVito, Tanner McKee, Carson Beck, Drew Allar, Daniel Jones, Geno Smith and Cade Klubnik. Out: Drake Maye (19.3), Tyler Shough (19.5), Jaxson Dart (19.7), Deshaun Watson (15.9), Lamar Jackson (17.3), Jalen Hurts (14.9), J.J. McCarthy (13.5) and Malik Willis (10.6). Justin Herbert (QB13) and Sam Darnold (QB14) are ranked with sit rulings.';
const RB_NEXT = 'Sits: Isiah Pacheco, Emmett Johnson, Brian Robinson Jr., Samaje Perine, Tyrone Tracy Jr., Emanuel Wilson, Chris Brooks, Kyren Williams, Alvin Kamara, J.K. Dobbins, Jordan Mason, Justice Hill, Tyler Allgeier, Jeremiyah Love, Braelon Allen, Breece Hall, Jacory Croskey-Merritt, Jaylen Warren, Woody Marks, Quinshon Judkins, Dylan Sampson, Tank Bigsby and AJ Dillon. Out: Bucky Irving (15.8), De\'Von Achane (14.0), James Conner (11.2), David Montgomery (5.6), Kyle Monangai (7.8) and Saquon Barkley (6.2). Aaron Jones Sr. (RB25), Ollie Gordon II (RB26) and Derrick Henry (RB27) are ranked with sit rulings.';
const WR_NEXT = 'Sits: Ryan Flournoy, Demarcus Robinson, Omar Cooper Jr., Keon Coleman, Jahan Dotson, Caleb Douglas, Carnell Tate, Calvin Ridley, Elic Ayomanor, DeVonta Smith, Makai Lemon, Deebo Samuel Sr., Mike Evans, Stefon Diggs, Xavier Worthy, Brian Thomas Jr., Tank Dell, Ladd McConkey, Quentin Johnston, Jordan Addison, Jalen Coker, Jordyn Tyson, Savion Williams, Tre Tucker, KC Concepcion, Denzel Boston, Reggie Virgil, Ja\'Kobi Lane and Courtland Sutton. Out: Puka Nacua (23.4), Davante Adams (13.7), Michael Wilson (12.0), Terry McLaurin (11.1), Wan\'Dale Robinson (8.6), A.J. Brown (7.4), Alec Pierce (8.4) and Malik Washington (8.6). Jaylen Waddle (WR31), Marvin Harrison Jr. (WR32) and Luther Burden III (WR33) are ranked with sit rulings.';
const TE_NEXT = 'Sits: Ian Thomas, Sam LaPorta, Dallas Goedert, Juwan Johnson, Brevyn Spann-Ford, Colby Parkinson, Pat Freiermuth, Tommy Tremble, David Njoku, Charlie Kolar, Cade Otton and Jonnu Smith. Out: Michael Mayer (5.9), Tucker Kraft (6.0) and Jake Ferguson (6.2). Hunter Henry (TE13) and Mark Andrews (TE14) are ranked with sit rulings.';
const DST_TIER_NEXT = 'Every D/ST in the top eight has a ruling. Among the unranked, Tampa Bay has the highest season average at 10.3 a game and faces the Rams at 22.';

const ALREADY_OUT = ['Gardner Minshew II (ARI QB, IR)', 'Trey Benson (ARI RB, IR)', 'Kendrick Bourne (ARI WR, IR)', 'Michael Penix Jr. (ATL QB, IR)', 'Tyler Huntley (BAL QB, IR)', 'Rashod Bateman (BAL WR, out in our data)', 'Joshua Palmer (BUF WR, IR)', 'Xavier Legette (CAR WR, IR)', 'Cole Kmet (CHI TE, IR)', 'Erick All Jr. (CIN TE, IR)', 'Jayden Reed (GB WR, IR)', 'Jayden Higgins (HOU WR, IR)', 'Jaylin Noel (HOU WR, IR)', 'Tyquan Thornton (KC WR, IR)', 'Jalen Royals (KC WR, IR)', 'Trey Lance (LAC QB, IR)', 'Terrance Ferguson (LAR TE, IR)', 'Davis Allen (LAR TE, IR)', 'Gavin Bartholomew (MIN TE, IR)', 'TreVeyon Henderson (NE RB, IR)', 'Calvin Austin III (NYG WR, IR)', 'Joe Milton III (PHI QB, IR)', 'Dontayvion Wicks (PHI WR, IR)', 'Mason Rudolph (PIT QB, out in our data)', 'Drew Lock (SEA QB, IR)', 'Jadarian Price (SEA RB, IR)', 'Ricky Pearsall (SF WR, IR)', 'Christian Kirk (SF WR, IR)', 'Kenny Gainwell (TB RB, IR)', 'Tyjae Spears (TEN RB, IR)', 'Chimere Dike (TEN WR, IR)', 'Jeremy McNichols (WAS RB, IR)', 'Luke McCaffrey (WAS WR, IR)'];

// Handcuff rows are [team, starter and status, handcuff, verdict].

const HANDCUFFS = [
  ['TB', 'Bucky Irving: listed as out in our data and absent from Wednesday\'s walkthrough (ankle and a personal matter).', 'Sean Tucker', 'START, RB12. 30 carries on 71% of the snaps for 21.9 last week and 21 carries for 21.3 the game before, with Bucky Irving out, and Irving is listed as out in our data; the Rams allow the 2nd-fewest RB points, though, and Tampa Bay is implied for 18.5.'],
  ['SEA', 'Zach Charbonnet: full practice Wednesday, unclear whether he has cleared the concussion protocol, per ESPN.', 'Emanuel Wilson', 'SIT. 24 carries on 69% of the snaps for 13.9 last week in Charbonnet\'s place; limited Wednesday (shoulder), and a flex only if Charbonnet sits.'],
  ['CIN', 'Chase Brown: full practices this week (ankle), no injury designation, per ESPN.', 'Samaje Perine', 'SIT. 20 carries on 72% of the snaps for 31.6 last week with Chase Brown out; a part-time role again with Chase Brown back.'],
  ['ATL', 'Bijan Robinson: full practice Wednesday (knee) after missing Week 16.', 'Brian Robinson Jr.', 'SIT. 8 carries on 45% of the snaps last week with Bijan Robinson out.'],
  ['NO', 'Travis Etienne Jr.: 48% of the snaps last week.', 'Audric Estime', 'FLEX if active, RB19. Did not take part in Wednesday\'s walkthrough (illness) and questionable in our data; 21.3 and 23.7 his last two games, with 15 carries on 45% of the snaps last week, and Atlanta allows the 4th-most RB points.'],
  ['PHI', 'Tank Bigsby: 12 carries on 34% of the snaps last week.', 'AJ Dillon', 'SIT. 14 carries and 4 targets on 63% of the snaps for 7.8 last week.'],
  ['DET', 'Jahmyr Gibbs: 25 carries on 69% of the snaps last week.', 'Isiah Pacheco', 'SIT. Full practice Wednesday (ankle) after missing two games; 15 carries on 42% of the snaps in Week 14, his only game this season.'],
  ['KC', 'Kenneth Walker III: 20 carries on 70% of the snaps last week.', 'Emmett Johnson', 'SIT. 4 carries on 34% of the snaps last week.'],
  ['NYG', 'Cam Skattebo: 35% of the snaps last week.', 'Tyrone Tracy Jr.', 'SIT. 10 carries on 60% of the snaps for 6.8 last week.'],
  ['GB', 'Josh Jacobs: 16 carries on 75% of the snaps last week.', 'Chris Brooks', 'SIT. No carry or target on 30% of the snaps last week.'],
  ['LAR', 'Blake Corum: 13 carries on 53% of the snaps last week.', 'Kyren Williams', 'SIT. 4 carries and 9 targets on 69% of the snaps for 10.6 last week.'],
  ['JAX', 'Bhayshul Tuten: 40% of the snaps last week.', 'J.K. Dobbins', 'SIT. 13 carries on 33% of the snaps for 9.9 last week.'],
  ['DEN', 'Jonah Coleman: 41% of the snaps last week.', 'RJ Harvey', 'FLEX, RB22. 17.6, 15.1, 11.7 and 13.2 his last four games on 5, 7, 6 and 6 targets; New England allows the 13th-most RB points, though he played 48% of the snaps last week.'],
  ['MIN', 'Aaron Jones Sr.: 55% of the snaps last week.', 'Jordan Mason', 'SIT. 10 carries on 32% of the snaps for 8.5 last week.'],
  ['BAL', 'Derrick Henry: 46% of the snaps last week.', 'Justice Hill', 'SIT. 16 carries on 54% of the snaps for 17.3 last week, his fifth straight game above 12, but 5.1 carries a game.'],
  ['ARI', 'Tyler Allgeier: 52% of the snaps last week.', 'Jeremiyah Love', 'SIT. 13 carries on 48% of the snaps for 13.8 last week in his first game since Week 8.'],
  ['NYJ', 'Breece Hall: 21 carries on 60% of the snaps last week.', 'Braelon Allen', 'SIT. 24 carries for 20.6 and 20 carries for 20.0 his last two games, but he played 39% of the snaps last week to Breece Hall\'s 60%, and Minnesota allows the 8th-fewest RB points.'],
  ['CLE', 'Quinshon Judkins: 19% of the snaps last week in his return from a two-game absence.', 'Dylan Sampson', 'SIT. 8 carries and 5 targets on 69% of the snaps for 8.6 last week.'],
];

// IDP rows are [player, team, position, opponent, note].

const IDP_TABLE = [
  ['Blake Cashman', 'MIN', 'LB', 'at NYJ', '11.3 a game, 13.0, 9.0 and 13.0 his last three'],
  ['Nakobe Dean', 'LV', 'LB', 'at ARI', '11.1 a game, 9.0, 8.0 and 17.0 his last three'],
  ['Arvell Reese', 'NYG', 'LB', 'at DAL', '10.6 a game, 9.0, 13.0 and 14.0 his last three'],
  ['Sonny Styles', 'WAS', 'LB', 'at JAX (Saturday)', '9.7 a game, 14.0, 24.0 and 8.5 his last three'],
  ['Anthony Hill Jr.', 'TEN', 'LB', 'vs PIT', '8.9 a game, 13.5, 9.0 and 13.5 his last three'],
  ['Drue Tranquill', 'KC', 'LB', 'at LAC (Saturday night)', '8.3 a game, 7.5, 11.0 and 16.5 his last three'],
];

const IDP_AVOID = 'Josiah Trotter (knee), Carson Schwesinger (fibula, tibia), Zack Baun (back) and Andrew Van Ginkel (shoulder) are on IR. Kyle Hamilton is ruled out for Thursday (groin), and Alex Singleton is listed as out in our data (ankle). Greg Rousseau (knee), Dillon Thieneman (hamstring), Quinnen Williams (ribs) and Jacob Rodriguez were limited Wednesday and are questionable in our data, so check each before you start him.';

const SLEEPERS = [
  ['Spencer Rattler', 'START, QB7. The starter for the rest of the regular season with Tyler Shough on IR; 30.9 in Week 14 and 24.5 last week, and New Orleans is implied for 24.0, though 13.1 and 13.8 in his other two games of the last four.', 'QB'],
  ['Sean Tucker', 'START, RB12. 30 carries on 71% of the snaps for 21.9 last week and 21 carries for 21.3 the game before, with Bucky Irving out, and Irving is listed as out in our data; the Rams allow the 2nd-fewest RB points, though, and Tampa Bay is implied for 18.5.', 'RB'],
  ['RJ Harvey', 'FLEX, RB22. 17.6, 15.1, 11.7 and 13.2 his last four games on 5, 7, 6 and 6 targets; New England allows the 13th-most RB points, though he played 48% of the snaps last week.', 'RB'],
  ['Antonio Williams', 'FLEX, WR18. 14.6 and 21.3 his last two games; Jacksonville allows the 7th-most WR points, and Stefon Diggs was not on the field for the open part of Wednesday\'s practice (illness), though Washington is implied for 18.5 on Saturday.', 'WR'],
  ['Brenton Strange', 'START, TE11. Washington allows the 2nd-most TE points and Jacksonville is implied for 25.0 on Saturday; 5 targets for 7.5 last week, 7.7 a game.', 'TE'],
];

const FADES = [
  ['Patrick Mahomes', 'SIT. Kansas City is implied for 25.5 on Saturday, but 13.2, 13.9, 6.5 and 13.8 his last four games, and the Chargers allow the 13th-fewest QB points.', 'QB'],
  ['Derrick Henry', 'SIT, RB27. 17 carries on 46% of the snaps for 0.4 last week, and Baltimore is an 11.5-point underdog on Thursday; Cincinnati allows the 10th-fewest RB points.', 'RB'],
  ['Ladd McConkey', 'SIT. Kansas City allows the fewest WR points; 6 targets for 10.2 last week.', 'WR'],
  ['DeVonta Smith', 'SIT. Did not practice Wednesday (calf) and questionable in our data; 7 targets for 7.4 last week, and Philadelphia is implied for 12.5, the lowest on the slate.', 'WR'],
  ['Sam LaPorta', 'SIT. 5.3, 5.8, 6.3 and 5.5 his last four games, and Chicago allows the 5th-fewest TE points.', 'TE'],
];

const PIVOTS = [
  ['Zach Charbonnet out', 'Emanuel Wilson (SIT), a flex only if Charbonnet sits. Carry a back who kicks off at 4:05p or later.'],
  ['Audric Estime out', 'Travis Etienne Jr. (FLEX, RB16). Carry a back who kicks off at 4:05p or later.'],
  ['CeeDee Lamb out', 'George Pickens (START, WR3) and Ryan Flournoy (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['DJ Moore out', 'Khalil Shakir (START, WR10) and Keon Coleman (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Drake London out', 'Jahan Dotson (SIT), a flex only if London sits. Carry a receiver who kicks off at 4:05p or later.'],
  ['Drake Maye out (already)', 'Tommy DeVito (SIT) is slated to start again.'],
  ['Tyler Shough out (already)', 'Spencer Rattler (START, QB7) is the starter.'],
  ['Jaxson Dart out (already)', 'Jameis Winston (SIT) starts.'],
  ['Deshaun Watson out (already)', 'Shedeur Sanders (SIT) is first on the depth chart.'],
  ['Lamar Jackson out (already)', 'Jacoby Brissett (SIT) is the starter.'],
  ['Jalen Hurts out (already)', 'Tanner McKee (SIT) starts again.'],
  ['J.J. McCarthy out (already)', 'Jameis Winston (SIT) starts.'],
  ['Malik Willis out (already)', 'Kyle McCord (SIT) is in line to start.'],
  ['Bucky Irving out (already)', 'Sean Tucker (START, RB12).'],
  ['De\'Von Achane out (already)', 'Ollie Gordon II (SIT, RB26), who was limited Wednesday. No Miami back has a start or flex call.'],
  ['James Conner out (already)', 'Tyler Allgeier (SIT) and Jeremiyah Love (SIT). No Arizona back has a start or flex call.'],
  ['David Montgomery out (already)', 'Woody Marks (SIT). No Houston back has a start or flex call.'],
  ['Kyle Monangai out (already)', 'D\'Andre Swift (START, RB9) is the lead back.'],
  ['Saquon Barkley out (already)', 'Tank Bigsby (SIT) and AJ Dillon (SIT). No Philadelphia back has a start or flex call.'],
  ['Puka Nacua out (already)', 'Konata Mumpfield (FLEX, WR27).'],
  ['Davante Adams out (already)', 'Konata Mumpfield (FLEX, WR27).'],
  ['Michael Wilson out (already)', 'Harrison Wallace III (FLEX, WR20) and Reggie Virgil (SIT).'],
  ['Terry McLaurin out (already)', 'Antonio Williams (FLEX, WR18) and Stefon Diggs (SIT), who was not on the field for the open part of Wednesday\'s practice.'],
  ['Wan\'Dale Robinson out (already)', 'Carnell Tate (SIT), who did not practice Wednesday, Calvin Ridley (SIT) and Elic Ayomanor (SIT). No Tennessee receiver has a start or flex call.'],
  ['A.J. Brown out (already)', 'No other New England receiver has a call.'],
  ['Alec Pierce out (already)', 'No other Indianapolis receiver has a call.'],
  ['Malik Washington out (already)', 'Caleb Douglas (SIT). No Miami receiver has a start or flex call.'],
  ['Michael Mayer out (already)', 'Brock Bowers (START, TE1).'],
  ['Tucker Kraft out (already)', 'Jonnu Smith (SIT).'],
  ['Jake Ferguson out (already)', 'Brevyn Spann-Ford (SIT).'],
];

const CHECK_THU = [
  ['Nobody on this card has an if-active call.', 'The Baltimore at Cincinnati starts are Joe Burrow, Chase Brown, Ja\'Marr Chase, Tee Higgins and Zay Flowers.'],
  ['Everyone else on the card.', 'Thursday locks first: make any swap between the 6:45p ET inactives and the 8:15p ET kickoff.'],
];

const CHECK_SAT = [
  ['Nobody on this card has an if-active call.', 'The Saturday starts are Trevor Lawrence, Kenneth Walker III, Travis Kelce, Brenton Strange and the Kansas City Chiefs D/ST.'],
  ['Sits either way.', 'Stefon Diggs, Xavier Worthy and Brian Thomas Jr.'],
];

const CHECK_ONE = [
  ['Zach Charbonnet (SEA RB).', 'Active: FLEX. Out: Emanuel Wilson (SIT), a flex only if Charbonnet sits. Carry a back who kicks off at 4:05p or later.'],
  ['Audric Estime (NO RB).', 'Active: FLEX. Out: Travis Etienne Jr. (FLEX, RB16). Carry a back who kicks off at 4:05p or later.'],
  ['CeeDee Lamb (DAL WR).', 'Active: START. Out: George Pickens (START, WR3) and Ryan Flournoy (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['DJ Moore (BUF WR).', 'Active: FLEX. Out: Khalil Shakir (START, WR10) and Keon Coleman (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Drake London (ATL WR).', 'Active: FLEX. Out: Jahan Dotson (SIT), a flex only if London sits. Carry a receiver who kicks off at 4:05p or later.'],
  ['Sits either way.', 'Geno Smith, Ollie Gordon II, Carnell Tate and Pat Freiermuth.'],
];

const CHECK_LATE = [
  ['Nobody on this card has an if-active call.', 'The late-window starts are Caleb Williams, Brock Purdy, Fernando Mendoza, Jared Goff, Jahmyr Gibbs, Christian McCaffrey, Ashton Jeanty, D\'Andre Swift, Amon-Ra St. Brown, Jameson Williams, Brock Bowers, Trey McBride, George Kittle, Colston Loveland and the San Francisco 49ers D/ST.'],
  ['Sits either way.', 'DeVonta Smith, Deebo Samuel Sr., Mike Evans and Ian Thomas.'],
];

const CHECK_SNF = [
  ['Nobody on this card has an if-active call.', 'The Denver at New England starts are Bo Nix, Pat Bryant and the Denver Broncos D/ST.'],
  ['Sits either way.', 'Tommy DeVito.'],
];

const CHECK_MNF = [
  ['Nobody on this card has an if-active call.', 'The Houston at Green Bay starts are Jordan Love, Christian Watson and Matthew Golden.'],
  ['Sits either way.', 'Tank Dell.'],
  ['Everyone else on the card.', 'Monday is the last window, so a scratch here has no later game to pivot to.'],
];

const Body = () => (
  <>
    <HeroBanner />

    <Lead>
      Sixteen games over four days, Thursday through Monday, with no byes, so all 32 teams play. Baltimore at Cincinnati opens the week Thursday at 8:15p ET on New Year&apos;s Eve, two games follow on Saturday, twelve on Sunday, and Houston at Green Bay closes it Monday at 8:15p ET. This is the Championship Edition: it is championship week, and three of the 16 games kick off before Sunday, so those lineup spots lock early. The Giants start Jameis Winston with J.J. McCarthy out, Pittsburgh starts Drew Allar, and Zach Charbonnet, Audric Estime, CeeDee Lamb, DJ Moore and Drake London carry if-active calls. Every call is here.
    </Lead>

    <Note title="Read this first">
      <strong>Lines are from our database as of Dec 31, 7:08am ET. Weather as of 6:28am ET. Practice notes are the Wednesday reports. Baltimore and Cincinnati have their final Thursday-game report. The Saturday, Sunday and Monday teams had posted no final game-status report at writing, so a status for one of their players is from the data feed and reads &quot;in our data&quot; unless a coach or club has ruled him out.</strong>{' '}
      All 32 teams played in Week 16, so &quot;last week&quot; means Week 16 for every team.
      News since last week&apos;s report:
      <Box component="ul" sx={{ pl: 2.5, m: '8px 0 0 !important' }}>
        <li>Baltimore at Cincinnati (Thursday): Lamar Jackson is on IR and will not play again this season, so Jacoby Brissett starts. Chase Brown is back from the ankle sprain that kept him out of Week 16, with no injury designation, per ESPN, which moves Samaje Perine back to a part-time role.</li>
        <li>Washington at Jacksonville (Saturday): Stefon Diggs was not on the field for the open part of Wednesday&apos;s practice (illness) and is questionable in our data. For Jacksonville, Brian Thomas Jr. was not seen at Wednesday&apos;s practice (hamstring), per ESPN.</li>
        <li>Kansas City at the Chargers (Saturday): Xavier Worthy was not practicing Wednesday (shoulder), per ESPN.</li>
        <li>The Giants at Dallas: Jameis Winston starts for the Giants, with J.J. McCarthy out (fractured right thumb) and Jaxson Dart on IR. CeeDee Lamb is in the concussion protocol and did not take part in Wednesday&apos;s walkthrough.</li>
        <li>Buffalo at Miami: DJ Moore did not take part in Wednesday&apos;s walk-through (knee), and Dalton Kincaid was limited (hip). Kyle McCord is in line to start for Miami with Malik Willis on IR, and Ollie Gordon II was limited Wednesday (ankle).</li>
        <li>Pittsburgh at Tennessee: Drew Allar is named Pittsburgh&apos;s starter, with Mason Rudolph out (hamstring) and Will Howard back on the bench. Pat Freiermuth was limited Wednesday (knee and hamstring) after missing Week 16. Carnell Tate did not practice Wednesday (ankle) after missing Week 16.</li>
        <li>Minnesota at the Jets: Geno Smith was limited Wednesday (knee) after leaving last week&apos;s game in the first quarter. Cade Klubnik starts if Geno Smith is not ready.</li>
        <li>New Orleans at Atlanta: Tyler Shough is on IR, and Spencer Rattler starts the rest of the regular season. Audric Estime did not take part in Wednesday&apos;s walkthrough (illness). Bijan Robinson practiced in full Wednesday (knee) and said he will play after missing Week 16. Drake London was limited and is still in the concussion protocol.</li>
        <li>Seattle at Carolina: Zach Charbonnet practiced in full Wednesday after missing Week 16, though it is unclear whether he has cleared the concussion protocol, per ESPN. Emanuel Wilson was limited (shoulder).</li>
        <li>The Rams at Tampa Bay: Davante Adams is on IR and will not practice this week, his coach said, and Puka Nacua is on IR. Bucky Irving is listed as out in our data and was absent from Wednesday&apos;s walkthrough (ankle and a personal matter). Sean Tucker had 30 carries last week.</li>
        <li>Detroit at Chicago: Kyle Monangai is out with an MCL sprain, which leaves D&apos;Andre Swift as the lead back. Jahmyr Gibbs was not on Wednesday&apos;s injury report after a hip contusion Monday, and Amon-Ra St. Brown practiced in full (ribs).</li>
        <li>Philadelphia at San Francisco: Deebo Samuel Sr. (shoulder) and Mike Evans (Achilles) did not practice Wednesday. The Eagles start Tanner McKee again, and DeVonta Smith did not practice Wednesday (calf).</li>
        <li>Las Vegas at Arizona: Carson Beck is confirmed as Arizona&apos;s starter. Trey McBride was limited Wednesday (knee), which his coach tied to his snap count. The Raiders placed Michael Mayer on IR Tuesday (knee), and Ian Thomas is in the concussion protocol.</li>
        <li>Denver at New England (Sunday night): Drake Maye is out (fibula), and Tommy DeVito is slated to start again. He was limited Wednesday (chest) and is questionable in our data. Rhamondre Stevenson was limited (knee).</li>
        <li>Houston at Green Bay (Monday night): neither team had posted a practice report. Tank Dell is questionable in our data after sitting out Week 16.</li>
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
        ['FPA rank', '1 means the defense allows the most points to that position (a good matchup), 32 the fewest (tough). Weeks 1 to 16.'],
        ['Verdicts', 'START, FLEX, SIT and OUT are the rulings. "If active" calls are void if the player does not appear, and they sit in the game-time group of each card.'],
        ['Tiers', 'QB 14, RB 27, WR 33, TE 14 and D/ST 8, in the order I rank them. A player ranked without a ruling says so.'],
        ['Ruling links', 'Every call on a card links to its Darkness Ruling (C1 to C174) with the reason.'],
      ]}
    />

    <JumpGrid games={GAMES} />

    <H2>The Championship Lineup Card</H2>
    <P>
      Here is the lineup the tiers would set for championship week: the top-ranked start at each spot, with the matchup and the day he plays beside it. Every name is ruled further down, and the full order is in the Position Tiers.
    </P>
    <ChampionshipLineupCard rows={LINEUP} />

    <H2>The Lock Board</H2>
    <P>
      Games on four days mean lineup spots lock on four days. Each row is a day, the games on it with their kickoff times, and the top-ranked starts who play that day: the top 6 quarterbacks, 8 running backs, 8 wide receivers and 4 tight ends in the Position Tiers. Each game kicks off at its own time, and a name is listed whatever his status, so check his game card before you count on him. Three of the 16 games are locked before Sunday, with four of those 26 names in them: Joe Burrow and Ja&apos;Marr Chase on Thursday, Kenneth Walker III and Travis Kelce on Saturday. The running count on each row is the number of games locked by the end of that day.
    </P>
    <LockBoard label="Week 17 lock board" windows={LOCK_WINDOWS} />

    <H2>The Slate Board</H2>
    <P>
      Every game, in kickoff order with Thursday first: line, total, weather and both implied totals on one scale. Filled bars are the favorites. The Giants at Dallas has the highest total, 53.5, then Baltimore at Cincinnati at 51.5 and Detroit at Chicago at 50.5. Three games share the lowest total, 38.5: Minnesota at the Jets, Pittsburgh at Tennessee and Denver at New England. Cincinnati (31.5) has the highest implied total, then Buffalo (29.5), San Francisco (29.0), Dallas (28.25), Chicago (28.0) and Las Vegas (26.25). Philadelphia is lowest at 12.5, then Miami (14.0), the Jets (17.0) and Indianapolis (17.75). San Francisco (-16.5), Buffalo (-15.5), Cincinnati (-11.5) and Kansas City (-7.5) are the biggest favorites. Nine of the 16 favorites are on the road: Buffalo at Miami (-15.5), Kansas City at the Chargers (-7.5), Las Vegas at Arizona (-6), Minnesota at the Jets (-4.5), the Rams at Tampa Bay (-3.5), Seattle at Carolina (-3.5), New Orleans at Atlanta (-2.5), Pittsburgh at Tennessee (-2.5) and Denver at New England (-2.5).
    </P>
    <SlateBoard games={GAMES} />
    <P>
      The Chargers play indoors. Atlanta, Dallas and Arizona have retractable roofs (51F and mostly cloudy outside in Atlanta, 69F with 15 mph wind outside in Dallas, 59F and mostly sunny outside in Arizona). Light rain is forecast Sunday in San Francisco (56F, 92% chance, 12 mph wind), and Green Bay has a 47% chance of light rain Monday night at 43F. Chicago has 15 mph wind at 45F. New England is 28F on Sunday night, Cincinnati 34F on Thursday night, the Jets 39F and Cleveland 40F, all dry. Jacksonville is 66F, Miami 73F and Tampa Bay 69F, all sunny. Tennessee is 59F and Carolina 49F. The rain in San Francisco is already counted in the rulings for that game.
    </P>

    <H2>The Matchup Map</H2>
    <P>
      Every offense playing this week, by the defense it faces. Each number is that defense&apos;s rank in fantasy points allowed to the position over Weeks 1 to 16: 1 allows the most, 32 the fewest. Green cells are top-eight matchups, red cells bottom-eight. The softest draws: Pittsburgh&apos;s passing game against Tennessee (1st to quarterbacks and to receivers), the Atlanta backs against New Orleans (1st) and Chicago&apos;s tight ends against Detroit (1st).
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
        ['Engine placeholders', 'Maye, Shough, Dart, Deshaun Watson, Lamar Jackson, Hurts, McCarthy, Willis, Irving, Achane, Conner, Montgomery, Monangai, Barkley, Nacua, Adams, Michael Wilson, McLaurin, Wan\'Dale Robinson, A.J. Brown, Pierce, Malik Washington, Mayer, Kraft and Ferguson carry a projection. Each has an OUT ruling here, so the projection is a placeholder.'],
        ['Byes', 'No team has a bye, so all 32 teams play.'],
      ]}
    />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 2 }}>
      <Chip tone="var(--accent)">Thursday: about 6:45p ET</Chip>
      <Chip tone="var(--accent)">Saturday: about 3:00p and 6:30p ET</Chip>
      <Chip tone="var(--accent)">Sunday 1:00p games: about 11:30a ET</Chip>
      <Chip tone="var(--accent)">4:05p / 4:25p: about 2:35p / 2:55p ET</Chip>
      <Chip tone="var(--accent)">SNF: about 6:50p ET</Chip>
      <Chip tone="var(--accent)">MNF: about 6:45p ET Monday</Chip>
    </Box>

    <InjuryGroup title="Out, or treat as out" when="Engine projections for these players are placeholders." rows={INJ_OUT} />
    {INJ_THU.length ? <InjuryGroup title="Thursday night" when="Inactives about 6:45p ET Thursday" rows={INJ_THU} /> : null}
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
      Baltimore at Cincinnati kicks off at 8:15p ET on New Year&apos;s Eve, outdoors at Paycor Stadium, at 34F and dry. Inactives drop about 6:45p ET Thursday. Cincinnati is an 11.5-point favorite and is implied for 31.5, the highest on the slate.
    </P>
    {SLOT('thu')}

    <H2>Saturday</H2>
    <P>
      Two games. Washington at Jacksonville kicks off at 4:30p ET, outdoors at EverBank Stadium, at 66F and sunny, and Kansas City at the Chargers kicks off at 8:00p ET, indoors at SoFi Stadium. Inactives drop about 3:00p and 6:30p ET Saturday. None of the four teams had posted a final game-status report at writing.
    </P>
    {SLOT('intl')}

    <H2>The 1:00p Window</H2>
    <P>
      Eight games at 1:00p ET: Buffalo at Miami, Indianapolis at Cleveland, the Rams at Tampa Bay, Minnesota at the Jets, New Orleans at Atlanta, the Giants at Dallas, Pittsburgh at Tennessee and Seattle at Carolina. Nothing kicks between 1:00p and 4:05p, so a 1:00p decision needs a 4:05p-or-later swap on your bench. Inactives drop about 11:30a ET. All five if-active calls are in this window. Atlanta and Dallas have retractable roofs. Cleveland is 40F and the Jets 39F, both dry. Miami is 73F, Tampa Bay 69F, Tennessee 59F and Carolina 49F.
    </P>
    {SLOT('one')}

    <H2>Late Window</H2>
    <P>
      Three games. Las Vegas at Arizona kicks off at 4:05p ET at State Farm Stadium, which has a retractable roof. Detroit at Chicago kicks off at 4:25p ET, outdoors at Soldier Field, at 45F with 15 mph wind, and Philadelphia at San Francisco kicks off at 4:25p ET, outdoors at Levi&apos;s Stadium, with light rain forecast at 56F. Inactives drop about 2:35p and 2:55p ET.
    </P>
    {SLOT('late')}

    <H2>Prime Time</H2>
    <P>
      Sunday night is Denver at New England at 8:20p ET, outdoors at Gillette Stadium, at 28F. Inactives drop about 6:50p ET Sunday. Monday night is Houston at Green Bay at 8:15p ET, outdoors at Lambeau Field, with a 47% chance of light rain at 43F, the last window. Inactives drop about 6:45p ET Monday. The Sunday and Monday teams had posted no final game-status report at writing, and neither Monday team had posted a practice report, so hold both reads loosely.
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
      The closest calls on the board. At each position this is the last name I rank inside the start-or-flex line and the first name outside it (quarterback and tight end 12 and 13, running back 24 and 25, wide receiver 30 and 31), with each player&apos;s last three games. The filled dot is his latest game. Each pair is in rank order, with the name inside the line first. A wide bar is a player whose scores swing, and a short one is a player who lands in the same place.
    </P>
    <ScoreSpread label="Week 17 cut line" latestLabel="Latest game" rows={CUT_LINE} />

    <H2>Handcuff Board</H2>
    <P>
      The starter&apos;s report decides the handcuff, so read this beside the Injury Board. The verdict is
      for Week 17 and nothing else. A handcuff with no ruling gets no call.
    </P>
    <Table aria-label="Week 17 handcuff board">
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
      is expected to score. The two lowest opposing implied totals on the slate are Philadelphia (12.5) and Miami (14), faced by the San Francisco and Buffalo defenses.
    </P>
    <Table aria-label="Week 17 D/ST streaming board">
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
    <Table aria-label="Week 17 IDP streamers">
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
      One hundred and seventy-four rulings, C1 to C174, and 204 calls inside them. Each one is here with
      its reason.
    </P>
    {RULINGS.map((r) => <RulingCard key={r[0]} r={r} />)}

    <H2>Inactives Checklist</H2>
    <P>
      Windows are Eastern time. Thursday is the first window, so start there.
    </P>
    <WindowChecklist title="Thursday inactives" time="about 6:45p ET Thursday" rows={CHECK_THU} />
    <WindowChecklist title="Saturday inactives" time="about 3:00p and 6:30p ET Saturday" rows={CHECK_SAT} />
    <WindowChecklist title="Sunday 1:00p inactives" time="about 11:30a ET" rows={CHECK_ONE} />
    <WindowChecklist title="4:05p and 4:25p inactives" time="about 2:35p and 2:55p ET" rows={CHECK_LATE} />
    <WindowChecklist title="Sunday night inactives" time="about 6:50p ET" rows={CHECK_SNF} />
    <WindowChecklist title="Monday night inactives" time="about 6:45p ET Monday" rows={CHECK_MNF} />

    <Quote>
      Three games are done before Sunday&apos;s first kickoff, so set your Thursday and Saturday calls first, and know the pivot for each if-active name before the 1:00p window opens. The reports still to come may change any of it.
    </Quote>
  </>
);

export default Body;
