import React from 'react';
import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import {
  Lead, P, H2, H3, UL, OL, LI, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Tag } from '../../components/public/kit/ArticleBits';
import {
  PriorityCard, FaabLadder, OpponentChart, PlayoffRunway, LockBoard, ScoreSpread, SeasonTape,
} from './darkness-report-parts';

// Confetti rows are [x, y, w, h, angle, colour, opacity, delay]; x and y are the centre. Fixed so the picture never changes.
const HERO_CONFETTI = [
  [58, 23.3, 9.6, 3.6, 76, '#f5c451', 0.89, 0.2],
  [76.4, 168.9, 7.7, 4.6, 166, '#ffffff', 0.81, 0.25],
  [154.3, 57.1, 9.4, 4.1, 127, '#7eaaff', 0.74, 0.3],
  [749.3, 20.8, 8.7, 3.2, 57, '#ff6b6b', 0.84, 0.35],
  [461.9, 125.1, 9, 3.6, 146, '#2fd97b', 0.82, 0.4],
  [320.1, 92.8, 7.3, 3.2, 61, '#f5c451', 0.9, 0.46],
  [22.7, 186.1, 8.5, 4.3, 5, '#ffffff', 0.98, 0.51],
  [790.5, 201.2, 8.8, 3.7, 47, '#7eaaff', 0.82, 0.56],
  [677, 24.1, 8.7, 3.6, 164, '#ff6b6b', 0.73, 0.61],
  [60.3, 172.5, 9.9, 3.3, 13, '#2fd97b', 0.9, 0.66],
  [577.5, 41, 8.5, 3.5, 84, '#f5c451', 0.78, 0.71],
  [635, 11.9, 8.9, 4.5, 84, '#ffffff', 0.92, 0.76],
  [422.9, 69.7, 8.9, 4.9, 112, '#7eaaff', 0.72, 0.81],
  [151, 165.7, 9.7, 3.1, 29, '#ff6b6b', 0.74, 0.87],
  [92.3, 194.6, 7.5, 4.7, 6, '#2fd97b', 0.92, 0.92],
  [633.7, 145.6, 8.7, 3.4, 48, '#f5c451', 0.81, 0.97],
  [470, 160, 8.9, 4.6, 179, '#ffffff', 0.73, 1.02],
  [772.2, 215, 7.4, 3.6, 163, '#7eaaff', 0.98, 1.07],
  [706.9, 43.1, 8.8, 3.3, 163, '#ff6b6b', 0.99, 1.12],
  [207.1, 26.9, 9.1, 4.5, 32, '#2fd97b', 0.89, 1.17],
  [359, 46.6, 9.6, 4.2, 170, '#f5c451', 0.89, 1.22],
  [230.8, 211.9, 9.8, 3.4, 126, '#ffffff', 0.85, 1.27],
  [47.9, 173.1, 9.8, 4.5, 31, '#7eaaff', 0.73, 1.33],
  [765.7, 200.8, 7.3, 4.3, 52, '#ff6b6b', 0.96, 1.38],
  [482.6, 132.8, 7.9, 3.8, 156, '#2fd97b', 0.84, 1.43],
  [438.6, 62.4, 9.1, 4.3, 84, '#f5c451', 0.78, 1.48],
  [398.9, 48.1, 9.1, 4, 80, '#ffffff', 0.94, 1.53],
  [191.6, 20.3, 7.9, 4.7, 63, '#7eaaff', 0.89, 1.58],
  [730.3, 197.4, 9.2, 3.2, 174, '#ff6b6b', 0.96, 1.63],
  [230, 43.2, 8.6, 4.6, 99, '#2fd97b', 0.75, 1.68],
  [335.3, 42.3, 8.6, 4.8, 180, '#f5c451', 0.83, 1.73],
  [731.5, 181.8, 9.9, 4.2, 2, '#ffffff', 0.94, 1.79],
  [572.9, 43.9, 9.6, 4.8, 161, '#7eaaff', 0.94, 1.84],
  [473.4, 63.4, 7.3, 4.8, 24, '#ff6b6b', 0.7, 1.89],
  [481.9, 48.7, 8.3, 4.6, 165, '#2fd97b', 0.86, 1.94],
  [723.2, 38.4, 8.4, 3.5, 180, '#f5c451', 0.7, 1.99],
  [791.7, 199.2, 7.7, 3.8, 134, '#ffffff', 0.85, 2.04],
  [278.4, 167.5, 8, 3.7, 83, '#7eaaff', 0.86, 2.09],
  [162, 28.1, 9.3, 4.6, 33, '#ff6b6b', 0.98, 2.14],
  [689.4, 187.7, 9, 3.1, 139, '#2fd97b', 0.71, 2.2],
  [482.7, 143.3, 7.6, 3.6, 41, '#f5c451', 0.87, 2.25],
  [224.2, 170.8, 7.4, 4.7, 101, '#ffffff', 0.79, 2.3],
  [634.9, 102.8, 9.9, 4.2, 21, '#7eaaff', 0.93, 2.35],
  [365.7, 45.7, 8.7, 4.9, 93, '#ff6b6b', 0.99, 2.4],
];

// Pennants in calendar order, left to right. x is the centre, y the top of the pennant.
const HERO_PENNANTS = [
  { day: 'THU', count: '1 game', x: 90, y: 55, fill: '#ff6b6b' },
  { day: 'SAT', count: '2 games', x: 232, y: 58, fill: '#7eaaff' },
  { day: 'SUN', count: '12 games', x: 568, y: 58, fill: '#f5c451' },
  { day: 'MON', count: '1 game', x: 710, y: 55, fill: '#2fd97b' },
];

const heroBeamL = keyframes`
  from { opacity: 0; transform: rotate(-16deg); }
`;
const heroBeamR = keyframes`
  from { opacity: 0; transform: rotate(16deg); }
`;
const heroRise = keyframes`
  from { opacity: 0; transform: translateY(16px); }
`;
const heroFall = keyframes`
  from { opacity: 0; transform: translateY(-240px); }
`;
const heroGlint = keyframes`
  from { transform: translateX(0); }
  to { transform: translateX(190px); }
`;

const HeroBanner = () => (
  <Box
    component="svg"
    viewBox="0 0 800 300"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-labelledby="wk17ww-hero-title wk17ww-hero-desc"
    sx={{
      width: '100%',
      borderRadius: 'var(--radius-md, 10px)',
      overflow: 'hidden',
      mb: 4,
      display: 'block',
      '& .wk17ww-beam-l': { animation: `${heroBeamL} 1.4s ease-out backwards`, transformBox: 'view-box', transformOrigin: '0px 0px' },
      '& .wk17ww-beam-r': { animation: `${heroBeamR} 1.4s ease-out backwards`, transformBox: 'view-box', transformOrigin: '800px 0px' },
      '& .wk17ww-trophy': { animation: `${heroRise} 0.9s ease-out 0.4s backwards` },
      '& .wk17ww-fall': { animation: `${heroFall} 2.2s cubic-bezier(0.3, 0, 0.7, 1) backwards` },
      '& .wk17ww-glint': { animation: `${heroGlint} 1.1s ease-in-out 2.4s 1` },
      '@media (prefers-reduced-motion: reduce), print': {
        '& .wk17ww-beam-l, & .wk17ww-beam-r, & .wk17ww-trophy, & .wk17ww-fall, & .wk17ww-glint': { animation: 'none' },
      },
    }}
  >
    <title id="wk17ww-hero-title">Week 17 waiver wire: the championship edition</title>
    <desc id="wk17ww-hero-desc">A gold trophy on a podium at midfield under two spotlights, with confetti in the air. Four pennants hang across the picture, one for each game day, with the number of games: Thursday 1, Saturday 2, Sunday 12, Monday 1.</desc>
    <defs>
      <linearGradient id="wk17ww-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#05070f" />
        <stop offset="0.55" stopColor="#0b1326" />
        <stop offset="1" stopColor="#1a1030" />
      </linearGradient>
      <linearGradient id="wk17ww-beam-l-fill" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="210">
        <stop offset="0" stopColor="#dfe9ff" stopOpacity="0.34" />
        <stop offset="1" stopColor="#dfe9ff" stopOpacity="0.05" />
      </linearGradient>
      <linearGradient id="wk17ww-beam-r-fill" gradientUnits="userSpaceOnUse" x1="800" y1="0" x2="400" y2="210">
        <stop offset="0" stopColor="#dfe9ff" stopOpacity="0.34" />
        <stop offset="1" stopColor="#dfe9ff" stopOpacity="0.05" />
      </linearGradient>
      <radialGradient id="wk17ww-halo">
        <stop offset="0" stopColor="#f5c451" stopOpacity="0.42" />
        <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wk17ww-turf" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1d4a45" />
        <stop offset="1" stopColor="#07130f" />
      </linearGradient>
      <linearGradient id="wk17ww-gold" gradientUnits="userSpaceOnUse" x1="362" y1="0" x2="438" y2="0">
        <stop offset="0" stopColor="#b8811f" />
        <stop offset="0.3" stopColor="#f5c451" />
        <stop offset="0.5" stopColor="#fff1c7" />
        <stop offset="0.7" stopColor="#f5c451" />
        <stop offset="1" stopColor="#b8811f" />
      </linearGradient>
      <clipPath id="wk17ww-cup">
        <path d="M362,84 H438 C438,122 421,142 407,146 H393 C379,142 362,122 362,84 Z" />
      </clipPath>
    </defs>
    <rect width="800" height="300" fill="url(#wk17ww-bg)" />
    <g className="wk17ww-beam-l">
      <path d="M-10,0 L20,-10 L470,210 L330,210 Z" fill="url(#wk17ww-beam-l-fill)" />
    </g>
    <g className="wk17ww-beam-r">
      <path d="M810,0 L780,-10 L330,210 L470,210 Z" fill="url(#wk17ww-beam-r-fill)" />
    </g>
    <circle cx="400" cy="130" r="110" fill="url(#wk17ww-halo)" />
    <path d="M0,206 Q200,201 400,206 T800,206 V300 H0 Z" fill="url(#wk17ww-turf)" />
    <path d="M0,206 Q200,201 400,206 T800,206" fill="none" stroke="#e8f2ff" strokeOpacity="0.5" strokeWidth="2" />
    <path d="M417,206 L520,300 M383,206 L280,300 M357,206 L100,300 M443,206 L700,300 M320,206 L-160,300 M480,206 L960,300" fill="none" stroke="#ffffff" strokeOpacity="0.2" strokeWidth="1.2" />
    <g fill="none" stroke="#f5c451" strokeOpacity="0.6" strokeWidth="1.5">
      <path d="M0,44 Q170,70 330,50" />
      <path d="M800,44 Q630,70 470,50" />
    </g>
    {HERO_PENNANTS.map((p) => (
      <g key={p.day}>
        <path d={`M${p.x - 52},${p.y} H${p.x + 52} V${p.y + 70} L${p.x},${p.y + 92} L${p.x - 52},${p.y + 70} Z`} fill={p.fill} stroke="#0b1020" strokeOpacity="0.3" />
        <text x={p.x} y={p.y + 34} textAnchor="middle" fill="#0b1020" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="26">{p.day}</text>
        <text x={p.x} y={p.y + 58} textAnchor="middle" fill="#0b1020" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="18">{p.count}</text>
      </g>
    ))}
    <g className="wk17ww-trophy">
      <rect x="330" y="210" width="140" height="12" rx="2" fill="#1a2238" />
      <rect x="346" y="200" width="108" height="10" rx="2" fill="#26314d" />
      <path d="M346,200 H454 M330,210 H470" stroke="#f5c451" strokeOpacity="0.4" strokeWidth="1" fill="none" />
      <rect x="372" y="178" width="56" height="22" rx="2" fill="#141b2e" stroke="#f5c451" strokeOpacity="0.5" />
      <rect x="386" y="184" width="28" height="9" rx="1.5" fill="#f5c451" fillOpacity="0.9" />
      <path d="M364,92 C334,90 334,128 374,132 M436,92 C466,90 466,128 426,132" fill="none" stroke="#e0aa3a" strokeWidth="6" strokeLinecap="round" />
      <path d="M380,166 H420 L426,178 H374 Z" fill="url(#wk17ww-gold)" />
      <path d="M394,146 H406 L405,166 H395 Z" fill="url(#wk17ww-gold)" />
      <ellipse cx="400" cy="148" rx="10" ry="4" fill="url(#wk17ww-gold)" />
      <path d="M362,84 H438 C438,122 421,142 407,146 H393 C379,142 362,122 362,84 Z" fill="url(#wk17ww-gold)" />
      <ellipse cx="400" cy="84" rx="38" ry="5.5" fill="#fff1c7" />
      <ellipse cx="400" cy="84" rx="33" ry="3.6" fill="#8a5a12" />
      <path d="M400,102 L402.47,108.6 L409.51,108.91 L403.99,113.3 L405.88,120.09 L400,116.2 L394.12,120.09 L396.01,113.3 L390.49,108.91 L397.53,108.6 Z" fill="#fff1c7" fillOpacity="0.95" />
      <g clipPath="url(#wk17ww-cup)">
        <g className="wk17ww-glint">
          <rect x="336" y="78" width="14" height="76" fill="#ffffff" fillOpacity="0.7" transform="skewX(-18)" />
        </g>
      </g>
    </g>
    {HERO_CONFETTI.map(([x, y, w, h, angle, colour, opacity, delay], i) => (
      <g key={i} className="wk17ww-fall" style={{ animationDelay: `${delay}s` }}>
        <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="1" fill={colour} fillOpacity={opacity} transform={`rotate(${angle} ${x} ${y})`} />
      </g>
    ))}
    <text x="400" y="30" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="17" letterSpacing="4">THE DARKNESS REPORT</text>
    <rect x="120" y="228" width="560" height="62" rx="14" fill="rgba(3,8,20,0.86)" stroke="rgba(245,196,81,0.45)" />
    <text x="400" y="256" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="24" letterSpacing="1">WEEK 17 WAIVER WIRE</text>
    <text x="400" y="278" textAnchor="middle" fill="#f5c451" fontFamily="system-ui, sans-serif" fontWeight="600" fontSize="17" letterSpacing="1.5">THE CHAMPIONSHIP EDITION</text>
  </Box>
);

// Body only: the frontmatter lives in week17-waiver-wire-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.

const BIG_THREE = [
  {
    id: 'audric-estime', rank: 1, name: 'Audric Estime', pos: 'RB', team: 'NO', matchup: 'at ATL',
    min: 14, max: 20, rostered: '13.5% rostered', window: 'Shared', windowTone: 'var(--accent)',
    take: "Estime ran 15 times for 79 yards and 2 TDs against Arizona and caught all 3 of his targets for 8 yards, worth 22.2 points. He had 18 touches to Travis Etienne Jr.'s 15. New Orleans is at Atlanta as a 3-point favorite, implied for 23.75, and the Falcons have allowed the fourth-most fantasy points per game to running backs.",
    pro: 'He has scored 20.3 and 22.2 in back-to-back games with 4 TDs, and I priced him at 4\u20137% a week ago. The market barely moved: he was 12.9% rostered here last Tuesday.',
    con: 'Etienne had 14 carries on Sunday and is not going away. Estime scored 0.8 on 4 carries three games ago, and 4 TDs on 20 carries is a rate that does not last.',
  },
  {
    id: 'antonio-williams', rank: 2, name: 'Antonio Williams', pos: 'WR', team: 'WSH', matchup: 'at JAX (Sat)',
    min: 8, max: 12, rostered: '22.2% rostered', window: 'Role is his', windowTone: 'var(--success)',
    take: 'Antonio Williams caught 5 passes for 103 yards and a TD on 6 targets at Minnesota, a 33% target share, worth 18.8 points. He led the Commanders in catches, yards and targets. The Commanders are at Jacksonville on Saturday, and the Jaguars have allowed the seventh-most fantasy points per game to wide receivers.',
    pro: 'He has at least 4 catches in each of his last four games and a TD in each of his last two. Terry McLaurin is on IR, and Stefon Diggs caught 1 pass on his only target.',
    con: "The Commanders are a 7-point underdog, implied for 19.25, and Jayden Daniels threw 19 passes on Saturday. He locks on Saturday afternoon, before most of the week's injury news.",
  },
  {
    id: 'spencer-rattler', rank: 3, name: 'Spencer Rattler', pos: 'QB', team: 'NO', matchup: 'at ATL',
    min: 8, max: 12, rostered: '7.1% rostered', window: 'Role is his', windowTone: 'var(--success)',
    take: 'Rattler went 18 of 27 for 293 yards and 3 TDs against Arizona without a turnover, worth 24.5 points. Kellen Moore said Monday that Tyler Shough (shoulder) will not play Sunday in Atlanta (Katherine Terrell), so Rattler is in line for a fifth straight start.',
    pro: 'He has scored 13 or more in all four starts and 24 or more in two of them. New Orleans is implied for 23.75, and he shares a game with the top name on this board.',
    con: 'Atlanta ranks 15th in fantasy points allowed to quarterbacks, so the matchup is average. He scored 13.1 and 13.3 in his other two starts.',
  },
];

const LOCKS = [
  { day: 'Thu', date: 'Dec 31', count: 1, games: ['BAL at CIN, 8:15 PM'], names: ['Samaje Perine', 'Justice Hill'] },
  { day: 'Sat', date: 'Jan 2', count: 2, games: ['WSH at JAX, 4:30 PM', 'KC at LAC, 8 PM'], names: ['Antonio Williams', 'Brenton Strange'] },
  { day: 'Sun', date: 'Jan 3', count: 12, games: ['Eight games at 1 PM', 'LV at ARI, 4:05 PM', 'DET at CHI, 4:25 PM', 'PHI at SF, 4:25 PM', 'DEN at NE, 8:20 PM'], names: ['Audric Estime', 'Spencer Rattler', 'Emanuel Wilson', 'Jordyn Tyson', 'Keenan Allen', 'Brevyn Spann-Ford', 'Brian Robinson Jr.', 'Anthony Richardson Sr.', 'Konata Mumpfield', 'Tyrone Tracy Jr.', 'Caleb Douglas', 'Tank Bigsby'] },
  { day: 'Mon', date: 'Jan 4', count: 1, games: ['HOU at GB, 8:15 PM'], names: ['Marvin Harrison Jr.', 'Savion Williams'] },
];

const LADDER = [
  ['Audric Estime', 'RB', 14, 20, true],
  ['Antonio Williams', 'WR', 8, 12, true],
  ['Spencer Rattler', 'QB', 8, 12, true],
  ['Emanuel Wilson', 'RB', 8, 12, false],
  ['Jordyn Tyson', 'WR', 6, 10, false],
  ['Samaje Perine', 'RB', 6, 10, false],
  ['Marvin Harrison Jr.', 'WR', 5, 8, false],
  ['Keenan Allen', 'WR', 5, 8, false],
  ['Brevyn Spann-Ford', 'TE', 4, 7, false],
  ['Justice Hill', 'RB', 4, 7, false],
];

const SPREAD = [
  ['Anthony Richardson Sr.', 'QB', [26.5, 16.4, 16.4]],
  ['Spencer Rattler', 'QB', [30.9, 13.3, 24.5]],
  ['Justice Hill', 'RB', [11.4, 10.0, 16.8]],
  ['Savion Williams', 'WR', [7.7, 8.7, 19.5]],
  ['Emanuel Wilson', 'RB', [7.2, 10.1, 12.9]],
  ['Konata Mumpfield', 'WR', [7.2, 13.9, 10.3]],
  ['Marvin Harrison Jr.', 'WR', [6.3, 13.8, 15.6]],
  ['Jordyn Tyson', 'WR', [10.1, 5.8, 11.6]],
  ['Antonio Williams', 'WR', [5.2, 12.6, 18.8]],
  ['Caleb Douglas', 'WR', [10.9, 3.1, 22.0]],
  ['Samaje Perine', 'RB', [2.6, 2.6, 30.1]],
  ['Audric Estime', 'RB', [0.8, 20.3, 22.2]],
];

const RUNWAY_WEEKS = ['Wk 17'];

const RUNWAY = [
  ['Spencer Rattler', 'QB', [['at ATL', 15]]],
  ['Anthony Richardson Sr.', 'QB', [['at CLE', 26]]],
  ['Audric Estime', 'RB', [['at ATL', 4]]],
  ['Emanuel Wilson', 'RB', [['at CAR', 3]]],
  ['Samaje Perine', 'RB', [['vs BAL', 26]]],
  ['Justice Hill', 'RB', [['at CIN', 23]]],
  ['Brian Robinson Jr.', 'RB', [['vs NO', 1]]],
  ['Tyrone Tracy Jr.', 'RB', [['at DAL', 2]]],
  ['Tank Bigsby', 'RB', [['at SF', 30]]],
  ['Antonio Williams', 'WR', [['at JAX', 7]]],
  ['Jordyn Tyson', 'WR', [['at ATL', 9]]],
  ['Marvin Harrison Jr.', 'WR', [['at GB', 15]]],
  ['Keenan Allen', 'WR', [['vs PHI', 2]]],
  ['Konata Mumpfield', 'WR', [['at TB', 21]]],
  ['Caleb Douglas', 'WR', [['vs BUF', 11]]],
  ['Savion Williams', 'WR', [['vs HOU', 25]]],
  ['Brevyn Spann-Ford', 'TE', [['vs NYG', 17]]],
  ['Brenton Strange', 'TE', [['vs WSH', 2]]],
];

// Streams first, then avoids, each in the order printed in the rulings. Lower implied total is better for the defense.
const DST_TARGETS = [
  { def: 'SF', opp: 'PHI', pts: 12, kind: 'stream' },
  { def: 'BUF', opp: 'MIA', pts: 13, kind: 'stream' },
  { def: 'MIN', opp: 'NYJ', pts: 16.5, kind: 'stream' },
  { def: 'DEN', opp: 'NE', pts: 17.75, kind: 'stream' },
  { def: 'CLE', opp: 'IND', pts: 18, kind: 'stream' },
  { def: 'PIT', opp: 'TEN', pts: 18, kind: 'stream' },
  { def: 'KC', opp: 'LAC', pts: 18.25, kind: 'stream' },
  { def: 'LAR', opp: 'TB', pts: 18.5, kind: 'stream' },
  { def: 'LAC', opp: 'KC', pts: 25.25, kind: 'avoid' },
  { def: 'DAL', opp: 'NYG', pts: 25.25, kind: 'avoid' },
  { def: 'ARI', opp: 'LV', pts: 26, kind: 'avoid' },
  { def: 'WSH', opp: 'JAX', pts: 26.25, kind: 'avoid' },
  { def: 'DET', opp: 'CHI', pts: 27.5, kind: 'avoid' },
  { def: 'NYG', opp: 'DAL', pts: 28.25, kind: 'avoid' },
  { def: 'PHI', opp: 'SF', pts: 29.5, kind: 'avoid' },
  { def: 'BAL', opp: 'CIN', pts: 30, kind: 'avoid' },
  { def: 'MIA', opp: 'BUF', pts: 30.5, kind: 'avoid' },
];

const TAPE = [
  { week: 4, names: 18, hits: 4, best: 'Kirk Cousins', bestPts: 22.6 },
  { week: 5, names: 21, hits: 6, best: 'Jameis Winston', bestPts: 25.7 },
  { week: 6, names: 25, hits: 7, best: 'Jordan Love', bestPts: 20.2 },
  { week: 7, names: 25, hits: 7, best: 'Geno Smith', bestPts: 23.5 },
  { week: 8, names: 25, hits: 3, best: 'Jonah Coleman', bestPts: 18.4 },
  { week: 9, names: 25, hits: 2, best: 'Michael Penix Jr.', bestPts: 13.5 },
  { week: 10, names: 18, hits: 2, best: 'Cam Ward', bestPts: 19.1 },
  { week: 11, names: 18, hits: 3, best: 'Cam Ward', bestPts: 22.2 },
  { week: 12, names: 18, hits: 8, best: 'Cam Ward', bestPts: 24.4 },
  { week: 13, names: 18, hits: 4, best: 'Cam Ward', bestPts: 26.1 },
  { week: 14, names: 18, hits: 5, best: 'Baker Mayfield', bestPts: 28.2 },
  { week: 15, names: 18, hits: 8, best: 'Justin Herbert', bestPts: 22.4 },
  { week: 16, names: 18, hits: 7, best: 'Samaje Perine', bestPts: 30.1 },
];

const Body = () => (
  <>
    <HeroBanner />
    <Lead>
      Two teams are left, and one game decides it. This is the last waiver run that matters in most leagues, and whatever is left in your budget next Tuesday is worth nothing. The schedule is kind: one game on New Year&apos;s Eve, two on Saturday, twelve on Sunday and one on Monday night. Audric Estime has 4 TDs in his last two games and is 13.5% rostered. Antonio Williams has a TD in each of his last two. Spencer Rattler has scored 24 or more in two of his four starts and is on almost every wire. Spend it all.
    </Lead>
    <P>
      Every bid below is a percentage of a $100 FAAB budget. Scoring is half-PPR. Quarterback bids are superflex prices, and in a one-quarterback league every one of them except Rattler is a $1 claim. Rostered percentages are our snapshot from early Tuesday, and point spreads and totals are ESPN&apos;s from Tuesday. Injury statuses are what our database lists on Tuesday, with Monday&apos;s and Tuesday&apos;s reporting layered on. Where the two disagree, I trust the database and say so. Nobody is on bye. All kickoff times are Eastern. Week 16 snap counts are not in our data yet, so I quote yards, catches, targets, target share and points, plus carries from ESPN&apos;s box scores. Matchup ranks run through Week 16, use full-PPR points, and 1 means the most fantasy points allowed. Week 17 is the final in most leagues, and every line below is written as if it is yours.
    </P>

    <H2>The Lock Board</H2>
    <P>
      This is the week&apos;s schedule as your lineup sees it. The bar on top is all 16 games, split by day. Under it is every name on this week&apos;s board, in the window where he locks. Three games and four of my 18 names are gone before Sunday&apos;s early games start.
    </P>
    <LockBoard label="Championship week lock board: games by day and the board names that lock in each" windows={LOCKS} />
    <P>
      Two habits win this week. Put anyone who plays Thursday or Saturday in his own position slot, and keep the flex open for Sunday and Monday, because an open flex can take a running back, a receiver or a tight end after the late news. And if you start a questionable player on Sunday, have a pivot who has not kicked off yet. Marvin Harrison Jr. and Savion Williams play last, on Monday night in Green Bay.
    </P>

    <H2>The Big Three</H2>
    <P>
      Estime and Antonio Williams are bids on a role that already exists. Rattler is priced for a superflex league, and in a one-quarterback league he is a 3&ndash;5% streamer. None of the three needs another player to sit first, and in a one-game season that is why they are at the top.
    </P>
    {BIG_THREE.map((p) => <PriorityCard key={p.id} p={p} />)}
    <H3>Not in the Big Three: Emanuel Wilson, Tyson and five names to check first</H3>
    <P>
      Emanuel Wilson and Jordyn Tyson are fourth and fifth on the board. Emanuel Wilson started for Zach Charbonnet on Friday and ran 24 times for 113 yards against the Rams. Mike Macdonald said Monday that he is &quot;optimistic&quot; Charbonnet can play Sunday (Gregg Bell), so he is a bid for the manager who rosters Charbonnet or is playing against him. Seattle is at Carolina, which has allowed the third-most fantasy points per game to running backs. Tyson caught 6 passes for 86 yards on 10 targets, a 40% share, and he faces the same Atlanta defense as Estime and Rattler. The Falcons have allowed the ninth-most to wide receivers.
    </P>
    <P>
      This board stops at 60% rostered. Five names above that line are still on some wires, and each one belongs near the top if he is on yours. <strong>Sean Tucker</strong> (TB RB, 85.7%) ran 30 times for 125 yards and a TD in his second straight start for Bucky Irving. He hosts the Rams, who have allowed the second-fewest fantasy points per game to running backs: 12&ndash;18%. <strong>Fernando Mendoza</strong> (LV QB, 65.1%) is at Arizona, third-most to quarterbacks, with Las Vegas implied for 26: 8&ndash;12% in superflex. <strong>Pat Bryant</strong> (DEN WR, 70.8%) caught 10 for 131 and a TD on 11 targets and is at New England, fourth-most to wide receivers: 8&ndash;12%. <strong>Jeremiyah Love</strong> (ARI RB, 79.6%) had 13 carries for 66 yards and 3 catches for 42 in his first game since Week 8: 8&ndash;12%. <strong>Braelon Allen</strong> (NYJ RB, 68.3%) ran 20 times for 105 yards and a TD beside Breece Hall&apos;s 21 carries: 6&ndash;10%.
    </P>
    <H2>The FAAB Ladder</H2>
    <P>
      The first ten names, on one scale. The track tops out at 20% of the budget. This is the last run that matters in most leagues, so bid the top of the range. If two names here fill the same hole, put in both claims and let the order sort it out.
    </P>
    <FaabLadder ladder={LADDER} />

    <H2>Favorite or Underdog?</H2>
    <P>
      There is one question to answer before you pick between two names here. Are you favored in your final? If you are, you want the player whose bad week does not hurt. If you are the underdog, you want the one whose good week can win it by himself. Each row below is a player&apos;s last three games in half-PPR points. The line runs from his worst to his best, and the filled dot is Week 16.
    </P>
    <ScoreSpread label="Last three games: worst to best half-PPR score for twelve board names" latestLabel="Week 16" rows={SPREAD} />
    <P>
      <strong>If you are the favorite</strong>, Justice Hill is your running back. He has scored 10 or more in six of his last seven games. Richardson is your quarterback, with 16.4 or more in all four starts. <strong>If you are the underdog</strong>, Perine, Caleb Douglas and Estime are the swings. Perine scored 2.6 twice and then 30.1. Caleb Douglas scored 3.1 and then 22.0. Estime scored 0.8 three games ago and 20.3 and 22.2 since, and he is the only swing on this chart whose last two games agree with each other. Three games is a small sample. It is also the only sample that includes the role each of them has now.
    </P>

    <H2>The Final Matchup</H2>
    <P>
      One game is left, so there is one column. Each cell is the opponent and its rank in fantasy points allowed per game to the position through Week 16. 1 is the softest matchup and 32 is the toughest.
    </P>
    <PlayoffRunway
      label="Championship week matchup: opponent and matchup rank for the 18 board names"
      weeks={RUNWAY_WEEKS}
      rows={RUNWAY}
    />
    <P>
      Six names have a top-five matchup: Brian Robinson Jr., Tyrone Tracy Jr., Emanuel Wilson, Estime, Keenan Allen and Strange. Three of those six need another player to sit first. Perine, Richardson, Savion Williams and Bigsby are bids against the matchup, and their prices say so.
    </P>

    <H2>The Full Board</H2>
    <P>
      Window is what has to happen. &quot;Role is his&quot; means nobody is in line to take it back this week, &quot;Shared&quot; means he splits the work, and &quot;If X sits&quot; means exactly that. Rostered% is our snapshot, so a name at 45% is already in almost half the leagues out there.
    </P>
    <Table aria-label="Week 17 offensive waiver board">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Why</TH><TH scope="col">Wk 17</TH><TH scope="col">Window</TH><TH scope="col">Bid</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Audric Estime</strong></TD><TD>RB</TD><TD>NO</TD><TD>15 carries for 79 yards and 2 TDs. 18 touches to Etienne&apos;s 15.</TD><TD>at ATL</TD><TD>Shared</TD><TD>14&ndash;20%</TD><TD>13.5%</TD></TR>
        <TR><TD>2</TD><TD><strong>Antonio Williams</strong></TD><TD>WR</TD><TD>WSH</TD><TD>5 for 103 and a TD on 6 targets, a 33% share.</TD><TD>at JAX (Sat)</TD><TD>Role is his</TD><TD>8&ndash;12%</TD><TD>22.2%</TD></TR>
        <TR><TD>3</TD><TD><strong>Spencer Rattler</strong></TD><TD>QB</TD><TD>NO</TD><TD>293 yards and 3 TDs. 13 or more in all four starts.</TD><TD>at ATL</TD><TD>Role is his</TD><TD>8&ndash;12%</TD><TD>7.1%</TD></TR>
        <TR><TD>4</TD><TD><strong>Emanuel Wilson</strong></TD><TD>RB</TD><TD>SEA</TD><TD>24 carries for 113 yards as the starter. Panthers allow the third-most to backs.</TD><TD>at CAR</TD><TD>If Charbonnet sits</TD><TD>8&ndash;12%</TD><TD>57.3%</TD></TR>
        <TR><TD>5</TD><TD><strong>Jordyn Tyson</strong></TD><TD>WR</TD><TD>NO</TD><TD>6 for 86 on 10 targets, a 40% share.</TD><TD>at ATL</TD><TD>Role is his</TD><TD>6&ndash;10%</TD><TD>40.6%</TD></TR>
        <TR><TD>6</TD><TD><strong>Samaje Perine</strong></TD><TD>RB</TD><TD>CIN</TD><TD>20 carries for 137 yards and 2 total TDs with Chase Brown inactive.</TD><TD>vs BAL (Thu)</TD><TD>If Chase Brown sits</TD><TD>6&ndash;10%</TD><TD>37.6%</TD></TR>
        <TR><TD>7</TD><TD><strong>Marvin Harrison Jr.</strong></TD><TD>WR</TD><TD>HOU</TD><TD>6 for 66 and a TD on 8 targets, a 32% share.</TD><TD>at GB (Mon)</TD><TD>Role is his</TD><TD>5&ndash;8%</TD><TD>53.1%</TD></TR>
        <TR><TD>8</TD><TD><strong>Keenan Allen</strong></TD><TD>WR</TD><TD>SF</TD><TD>7 for 79 on 8 targets. Eagles allow the second-most to receivers.</TD><TD>vs PHI</TD><TD>If Evans or Samuel sits</TD><TD>5&ndash;8%</TD><TD>50.4%</TD></TR>
        <TR><TD>9</TD><TD><strong>Brevyn Spann-Ford</strong></TD><TD>TE</TD><TD>DAL</TD><TD>6 for 93 and a TD. Jake Ferguson is on IR and Schoonmaker is out.</TD><TD>vs NYG</TD><TD>Role is his</TD><TD>4&ndash;7%</TD><TD>0.3%</TD></TR>
        <TR><TD>10</TD><TD><strong>Justice Hill</strong></TD><TD>RB</TD><TD>BAL</TD><TD>16 carries for 102 yards and a TD beside Henry&apos;s 17 for 24.</TD><TD>at CIN (Thu)</TD><TD>Shared</TD><TD>4&ndash;7%</TD><TD>42.8%</TD></TR>
        <TR><TD>11</TD><TD><strong>Brian Robinson Jr.</strong></TD><TD>RB</TD><TD>ATL</TD><TD>Started for Bijan Robinson. Saints allow the most to backs.</TD><TD>vs NO</TD><TD>If Bijan sits</TD><TD>3&ndash;5%</TD><TD>42.2%</TD></TR>
        <TR><TD>12</TD><TD><strong>Anthony Richardson Sr.</strong></TD><TD>QB</TD><TD>IND</TD><TD>83 rushing yards and a TD. 16.4 or more in all four starts.</TD><TD>at CLE</TD><TD>Role is his</TD><TD>3&ndash;5%</TD><TD>45.5%</TD></TR>
        <TR><TD>13</TD><TD><strong>Konata Mumpfield</strong></TD><TD>WR</TD><TD>LAR</TD><TD>6 for 73 on 12 targets, a 32% share.</TD><TD>at TB</TD><TD>If Adams sits</TD><TD>3&ndash;5%</TD><TD>23.4%</TD></TR>
        <TR><TD>14</TD><TD><strong>Brenton Strange</strong></TD><TD>TE</TD><TD>JAX</TD><TD>3 for 40 on 5 targets. Commanders allow the second-most to tight ends.</TD><TD>vs WSH (Sat)</TD><TD>Role is his</TD><TD>2&ndash;4%</TD><TD>37.6%</TD></TR>
        <TR><TD>15</TD><TD><strong>Tyrone Tracy Jr.</strong></TD><TD>RB</TD><TD>NYG</TD><TD>10 carries to Skattebo&apos;s 5. Cowboys allow the second-most to backs.</TD><TD>at DAL</TD><TD>Shared</TD><TD>2&ndash;4%</TD><TD>5.9%</TD></TR>
        <TR><TD>16</TD><TD><strong>Caleb Douglas</strong></TD><TD>WR</TD><TD>MIA</TD><TD>8 for 180 on 13 targets, a 43% share.</TD><TD>vs BUF</TD><TD>Role is his</TD><TD>2&ndash;4%</TD><TD>38.2%</TD></TR>
        <TR><TD>17</TD><TD><strong>Savion Williams</strong></TD><TD>WR</TD><TD>GB</TD><TD>6 for 105 and a TD on 8 targets.</TD><TD>vs HOU (Mon)</TD><TD>Role is his</TD><TD>1&ndash;3%</TD><TD>1.0%</TD></TR>
        <TR><TD>18</TD><TD><strong>Tank Bigsby</strong></TD><TD>RB</TD><TD>PHI</TD><TD>12 carries for 69 yards and a TD. Barkley is on IR.</TD><TD>at SF</TD><TD>Shared</TD><TD>1&ndash;3%</TD><TD>23.3%</TD></TR>
      </TBody>
    </Table>
    <P>
      Five of these bids are really bids on an injury report: Emanuel Wilson, Perine, Keenan Allen, Brian Robinson Jr. and Mumpfield. Perine is the first one you will learn about. Cincinnati plays Thursday night. Chase Brown was inactive on Saturday with an ankle injury, and he was listed as a full participant in Monday&apos;s estimated practice report (Charlie Goldsmith). Perine was limited in Monday&apos;s walkthrough with a knee injury, and he had 3 and 6 carries in the two games before Saturday.
    </P>
    <P>
      Off the board, for a dollar if your wire is thin: Calvin Ridley (TEN WR, 4.2%) caught 6 for 101 on 9 targets with Carnell Tate out. Demarcus Robinson (SF WR, 1.0%) caught 5 for 74 on 9 targets. Ja&apos;Kobi Lane (BAL WR, 3.8%) caught 5 for 78 on 7 targets, and Baltimore plays Thursday. Jahan Dotson (ATL WR, 2.6%) caught 5 for 77 on 7 targets with Drake London out. Mark Andrews (BAL TE, 42.5%) caught 5 for 39 and is at Cincinnati, which has allowed the fifth-most fantasy points per game to tight ends.
    </P>
    <P>
      Caleb Douglas and Bigsby come with a warning. Miami is implied for 13 and Philadelphia for 12, the two lowest totals of the week. Kyle McCord is in line to start for the Dolphins with Malik Willis headed for core muscle surgery (Ian Rapoport), and Tanner McKee threw for 119 yards on Thursday. Bigsby had 12 carries to AJ Dillon&apos;s 14.
    </P>
    <H2>The Insurance Desk</H2>
    <P>
      A starter who goes down on Sunday cannot be replaced on Monday, and this week there is no next Tuesday. These five backs are next in line and are not on the board above. Claim the one behind your own starter first. Then read your opponent&apos;s roster and claim the one behind theirs. In a one-game season, a dollar that takes a replacement off the wire is a dollar well spent.
    </P>
    <Table aria-label="Week 17 handcuffs">
      <THead>
        <TR><TH scope="col">Starter</TH><TH scope="col">Handcuff</TH><TH scope="col">Team</TH><TH scope="col">Week 16</TH><TH scope="col">Rostered%</TH></TR>
      </THead>
      <TBody>
        <TR><TD>Jahmyr Gibbs</TD><TD><strong>Sione Vaki</strong></TD><TD>DET</TD><TD>3 carries for 10 and 3 catches for 17</TD><TD>16.0%</TD></TR>
        <TR><TD>Ashton Jeanty</TD><TD><strong>Dylan Laube</strong></TD><TD>LV</TD><TD>1 catch for 9</TD><TD>0.4%</TD></TR>
        <TR><TD>Woody Marks</TD><TD><strong>Emari Demercado</strong></TD><TD>HOU</TD><TD>14 carries for 54 and 1 catch for 8</TD><TD>2.1%</TD></TR>
        <TR><TD>Bhayshul Tuten</TD><TD><strong>J.K. Dobbins</strong></TD><TD>JAX</TD><TD>13 carries for 79 and 1 catch for 10</TD><TD>43.8%</TD></TR>
        <TR><TD>Christian McCaffrey</TD><TD><strong>Kaelon Black</strong></TD><TD>SF</TD><TD>3 carries for 10</TD><TD>30.6%</TD></TR>
      </TBody>
    </Table>
    <P>
      Vaki is the dollar to spend. Dan Campbell said after Monday&apos;s win that Gibbs is dealing with &quot;a little bit of a hip contusion&quot; (Jeremy Reisman), and our database lists Gibbs questionable. Isiah Pacheco has been inactive for two straight games with an ankle injury. Laube is the other one. Mike Washington Jr. left Sunday&apos;s game against Tennessee with a concussion and is listed questionable.
    </P>

    <H2>Superflex Corner</H2>
    <UL>
      <LI>
        <strong>Rattler</strong> (NO, 7.1%) is the bid, and <strong>Richardson</strong> (IND, 45.5%) is the floor. Richardson has scored 16.4 or more in all four starts, with 243 rushing yards and 3 rushing TDs. Shane Steichen said after Saturday&apos;s loss that he will start at Cleveland (Kevin Bowen). He also threw 4 interceptions, lost a fumble and left for eight snaps with a left elbow issue, and the Browns rank 26th in fantasy points allowed to quarterbacks.
      </LI>
      <LI>
        If <strong>Fernando Mendoza</strong> (LV, 65.1%) is loose, he goes ahead of both. He is at Arizona, third-most to quarterbacks, and Las Vegas is implied for 26.
      </LI>
      <LI>
        <strong>Jacoby Brissett</strong> (BAL, 8.3%) is in line to start Thursday at Cincinnati, tenth-most to quarterbacks. Lamar Jackson will not play in Baltimore&apos;s final two games (Brian Wacker). Brissett went 22 of 33 for 217 yards, a TD and an interception against Cleveland and was sacked seven times. A dollar, and you will know what he gave you before the weekend.
      </LI>
      <LI>
        <strong>Drew Allar</strong> (PIT, 0.2%) has the best matchup on the slate and the least to go on. Mike McCarthy said the Steelers will prepare him to start at Tennessee (ESPN), and the Titans have allowed the most fantasy points per game to quarterbacks. He went 6 of 7 for 62 yards with an interception and ran for a TD after replacing Will Howard on Sunday. A dollar, and only if you have nobody.
      </LI>
      <LI>
        <strong>Jameis Winston</strong> (NYG, 1.9%) is the late add. J.J. McCarthy has a fractured right thumb and is expected to miss Sunday&apos;s game at Dallas (Adam Schefter), which leaves Winston in line to start. The Cowboys have allowed the fifth-most fantasy points per game to quarterbacks, and the Giants are implied for 25.25. Winston threw for 250 yards, 3 TDs and 2 interceptions in Week 4 and 326 yards and 3 TDs in Week 5, worth 19.0 and 25.7. He has not thrown for 100 yards in a game since Week 6. 3&ndash;5% in superflex, the same price as Richardson.
      </LI>
      <LI>
        <strong>Justin Herbert</strong> (LAC, 41.8%) has scored 32.6, 22.4 and 19.9, and he hosts Kansas City on Saturday night. The Chiefs have allowed the second-fewest fantasy points per game to quarterbacks, and the Chargers are implied for 18.25. I would start Rattler over him.
      </LI>
      <LI>
        <strong>Geno Smith</strong> (NYJ, 15.2%) has a low-grade MCL sprain (Ian Rapoport), and Aaron Glenn said Monday that he starts &quot;if he&apos;s ready to go&quot;. <strong>Cade Klubnik</strong> (0.1%) went 18 of 27 for 260 yards and 2 TDs in relief. The Jets host Minnesota, which has allowed the fewest fantasy points per game to quarterbacks. Leave both on the wire.
      </LI>
      <LI>
        <strong>Avoid:</strong> Tanner McKee (PHI, implied for 12, the lowest total of the week), Kyle McCord (MIA, implied for 13), Tommy DeVito (NE, 49 yards on Sunday), Daniel Jones (ATL, 5.8 on Sunday) and Carson Beck (ARI, 3 interceptions on Sunday).
      </LI>
    </UL>

    <H2>D/ST Streaming Board</H2>
    <P>
      The recipe never changes: a backup quarterback, a thin set of weapons, and a low implied total. The chart is the implied total of the offense each defense faces. Short bar, happy defense. D/ST rostered percentages are not in our snapshot, so check your own wire before you plan around a name. Some of these belong to somebody already. Claim the best one left, and if your opponent streams defenses too, claim the second-best one with it.
    </P>
    <OpponentChart targets={DST_TARGETS} />
    <UL>
      <LI>
        <strong>San Francisco D/ST</strong> hosts Philadelphia (12), the lowest implied total of the week. Tanner McKee went 14 of 26 for 119 yards against Houston and was sacked three times. The 49ers D/ST scored 8 at Kansas City.
      </LI>
      <LI>
        <strong>Buffalo D/ST</strong> is at Miami (13). Kyle McCord is in line to start, and the Dolphins have allowed the most fantasy points per game to defenses. The Bills D/ST scored 3 at Denver.
      </LI>
      <LI>
        <strong>Minnesota D/ST</strong> is at the Jets (16.5). Geno Smith has a low-grade MCL sprain, and the Jets would turn to Cade Klubnik if he cannot go. The Vikings D/ST scored 8 against the Commanders.
      </LI>
      <LI>
        <strong>Denver D/ST</strong> is at New England (17.75) on Sunday night. Mike Vrabel said Monday that Drake Maye will not practice this week (Doug Kyed), and the Patriots were shut out 34-0 by the Jets with Tommy DeVito at quarterback. The Broncos D/ST scored 8 against Buffalo.
      </LI>
      <LI>
        <strong>Cleveland D/ST</strong> hosts Indianapolis (18). Richardson threw 4 interceptions and lost a fumble on Saturday, and the Colts are tied for the second-most fantasy points per game allowed to defenses. The Browns D/ST scored 18 at Baltimore with 7 sacks. This is my pick among the defenses most likely to be on your wire.
      </LI>
      <LI>
        <strong>Pittsburgh D/ST</strong> is at Tennessee (18). Cam Ward was sacked four times and threw no TD pass at Las Vegas. The Steelers D/ST scored 11 against Carolina.
      </LI>
      <LI>
        <strong>Kansas City D/ST</strong> is at the Chargers (18.25) on Saturday night. The Chargers have allowed the fourth-most fantasy points per game to defenses, and the Chiefs D/ST scored 17 against San Francisco.
      </LI>
      <LI>
        <strong>Rams D/ST</strong> is at Tampa Bay (18.5). The Rams D/ST scored 3 at Seattle, so this one is about the number.
      </LI>
    </UL>
    <P>
      <strong>Avoid:</strong> the Dolphins (face Buffalo, 30.5), Ravens (Cincinnati, 30), Eagles (San Francisco, 29.5), Giants (Dallas, 28.25), Lions (Chicago, 27.5), Commanders (Jacksonville, 26.25), Cardinals (Las Vegas, 26), Cowboys (Giants, 25.25) and Chargers (Kansas City, 25.25). Five more streams if the eight are gone: Jacksonville hosts the Commanders (19.25) on Saturday, Green Bay hosts Houston (19.5) on Monday night, Tennessee hosts Pittsburgh (19.5) and Drew Allar, the Raiders are at Arizona (20.5), and New Orleans is at Atlanta (20.75).
    </P>

    <H2>Kickers</H2>
    <P>
      Kicker ownership is in our snapshot. The play is a kicker on an offense that scores, and each of these five is on a team implied for 25 or more. Points are Week 15 then Week 16.
    </P>
    <Table aria-label="Week 17 kicker streamers">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Kicker</TH><TH scope="col">Team</TH><TH scope="col">Team total</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Evan McPherson</strong></TD><TD>CIN</TD><TD>30 vs BAL (Thu); 10 and 13</TD><TD>26.9%</TD></TR>
        <TR><TD>2</TD><TD><strong>Eddy Pineiro</strong></TD><TD>SF</TD><TD>29.5 vs PHI; 7 and 12</TD><TD>29.7%</TD></TR>
        <TR><TD>3</TD><TD><strong>Matt Gay</strong></TD><TD>LV</TD><TD>26 at ARI; 14 and 11</TD><TD>53.1%</TD></TR>
        <TR><TD>4</TD><TD><strong>Justin Tucker</strong></TD><TD>KC</TD><TD>25.25 at LAC (Sat); 9 and 9</TD><TD>11.7%</TD></TR>
        <TR><TD>5</TD><TD><strong>Cairo Santos</strong></TD><TD>CHI</TD><TD>27.5 vs DET; 4 and 3</TD><TD>35.3%</TD></TR>
      </TBody>
    </Table>
    <P>
      Gay was 21.7% rostered here last Tuesday and is at 53.1% now. Justin Tucker has scored 9 in three straight games, and Kansas City kicks indoors on Saturday night. Charlie Smyth (NO, 0.7%) scored 9 and 13 and is on almost every wire, with New Orleans implied for 23.75. Tyler Bass (BUF, 82.2%) has the highest team total of the week at 30.5.
    </P>

    <H2>IDP Waiver Board</H2>
    <P>
      Lines are Week 16 box scores from our database. IDP rostered percentages are not tracked, so I can&apos;t tell you who is sitting on your wire. Tackle volume is the currency at linebacker and safety. Pressure is the currency on the line. I left out the names your league already has, such as T.J. Watt, Micah Parsons and Josh Hines-Allen.
    </P>
    <H3>Linebacker</H3>
    <Table aria-label="IDP linebackers">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 16</TH><TH scope="col">Wk 17</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Nakobe Dean</strong></TD><TD>LV</TD><TD><Tag kind="both" /></TD><TD>9 solo and 4 assisted tackles, a sack, a tackle for loss and a forced fumble.</TD><TD>at ARI</TD></TR>
        <TR><TD>2</TD><TD><strong>Blake Cashman</strong></TD><TD>MIN</TD><TD><Tag kind="T" /></TD><TD>9 solo and 4 assisted tackles and 2 tackles for loss.</TD><TD>at NYJ</TD></TR>
        <TR><TD>3</TD><TD><strong>Anthony Hill Jr.</strong></TD><TD>TEN</TD><TD><Tag kind="T" /></TD><TD>7 solo and 7 assisted tackles, a tackle for loss and a forced fumble.</TD><TD>vs PIT</TD></TR>
        <TR><TD>4</TD><TD><strong>Arvell Reese</strong></TD><TD>NYG</TD><TD><Tag kind="both" /></TD><TD>7 solo and 4 assisted tackles, a sack and 2 tackles for loss.</TD><TD>at DAL</TD></TR>
        <TR><TD>5</TD><TD><strong>Drue Tranquill</strong></TD><TD>KC</TD><TD><Tag kind="BP" /></TD><TD>4 solo and 3 assisted tackles, an interception, a tackle for loss and a pass defended.</TD><TD>at LAC (Sat)</TD></TR>
        <TR><TD>6</TD><TD><strong>Devin Lloyd</strong></TD><TD>CAR</TD><TD><Tag kind="BP" /></TD><TD>2 solo and 8 assisted tackles, an interception and 3 passes defended.</TD><TD>vs SEA</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive line and edge</H3>
    <Table aria-label="IDP defensive line">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Week 16</TH><TH scope="col">Wk 17</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Calais Campbell</strong></TD><TD>DE</TD><TD>BAL</TD><TD>4 solo tackles, 3 sacks, 3 tackles for loss, a pass defended and a forced fumble.</TD><TD>at CIN (Thu)</TD></TR>
        <TR><TD>2</TD><TD><strong>Jared Verse</strong></TD><TD>DE</TD><TD>CLE</TD><TD>5 solo and 5 assisted tackles, a sack, 3 tackles for loss and a forced fumble.</TD><TD>vs IND</TD></TR>
        <TR><TD>3</TD><TD><strong>Mason Graham</strong></TD><TD>DT</TD><TD>CLE</TD><TD>3 solo and 2 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>vs IND</TD></TR>
        <TR><TD>4</TD><TD><strong>Adam Butler</strong></TD><TD>DT</TD><TD>LV</TD><TD>4 solo tackles, 2 sacks, 3 tackles for loss and a forced fumble.</TD><TD>at ARI</TD></TR>
        <TR><TD>5</TD><TD><strong>Ashton Gillotte</strong></TD><TD>DE</TD><TD>KC</TD><TD>2 solo and 2 assisted tackles, 2 sacks, 2 tackles for loss, a pass defended and a forced fumble.</TD><TD>at LAC (Sat)</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive back</H3>
    <Table aria-label="IDP defensive backs">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 16</TH><TH scope="col">Wk 17</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Bryan Cook</strong></TD><TD>S</TD><TD>CIN</TD><TD><Tag kind="both" /></TD><TD>9 solo and 1 assisted tackle, an interception, a pass defended and a forced fumble.</TD><TD>vs BAL (Thu)</TD></TR>
        <TR><TD>2</TD><TD><strong>Kevin Byard</strong></TD><TD>S</TD><TD>NE</TD><TD><Tag kind="T" /></TD><TD>8 solo and 7 assisted tackles, a sack and a tackle for loss.</TD><TD>vs DEN</TD></TR>
        <TR><TD>3</TD><TD><strong>Jevon Holland</strong></TD><TD>S</TD><TD>NYG</TD><TD><Tag kind="both" /></TD><TD>8 solo and 2 assisted tackles, a sack, a tackle for loss, a pass defended and a forced fumble.</TD><TD>at DAL</TD></TR>
        <TR><TD>4</TD><TD><strong>Nick Cross</strong></TD><TD>S</TD><TD>WSH</TD><TD><Tag kind="T" /></TD><TD>8 solo and 2 assisted tackles and a pass defended.</TD><TD>at JAX (Sat)</TD></TR>
        <TR><TD>5</TD><TD><strong>Julian Blackmon</strong></TD><TD>S</TD><TD>NO</TD><TD><Tag kind="BP" /></TD><TD>5 solo and 2 assisted tackles, 2 interceptions and 2 passes defended.</TD><TD>at ATL</TD></TR>
        <TR><TD>6</TD><TD><strong>Montaric Brown</strong></TD><TD>CB</TD><TD>JAX</TD><TD><Tag kind="BP" /></TD><TD>3 solo and 1 assisted tackle, 2 interceptions and 4 passes defended.</TD><TD>vs WSH (Sat)</TD></TR>
      </TBody>
    </Table>
    <P>
      Tackle-heavy scoring: bump the Tackles tags a tier. Big-play scoring: bump the Big play tags. If you are the favorite, take the three with a floor. Cashman has scored 13, 9 and 13 in his last three games, Anthony Hill Jr. 13.5, 9 and 13.5, and Cross 8, 8 and 10. Calais Campbell scored 20 on Sunday after 5 and 3.5, and Blackmon scored 20 after 2 and 4.5, so they are an underdog&apos;s plays.
    </P>
    <H2>The Injury Ledger</H2>
    <H3>Out or on IR</H3>
    <UL>
      <LI><strong>Lamar Jackson</strong> (BAL QB): IR, thumb. He will not play in Baltimore&apos;s final two games (Brian Wacker). Brissett.</LI>
      <LI><strong>Saquon Barkley</strong> (PHI RB): IR, neck. <strong>Joe Milton</strong> (PHI QB): IR, ankle. Bigsby and AJ Dillon shared the backfield on Thursday, and McKee started.</LI>
      <LI><strong>Malik Willis</strong> (MIA QB): listed out. He will have core muscle surgery and miss the final two games (Ian Rapoport). Kyle McCord.</LI>
      <LI><strong>Drake Maye</strong> (NE QB): fibula, listed out. Mike Vrabel said Monday that he will not practice this week (Doug Kyed). Tommy DeVito.</LI>
      <LI><strong>Tyler Shough</strong> (NO QB): shoulder, listed out. Kellen Moore said Monday that he will not play Sunday (Katherine Terrell). Rattler.</LI>
      <LI><strong>Mason Rudolph</strong> (PIT QB): hamstring, listed out. Mike McCarthy said Monday that the team expects him back this season (Alan Saunders). Drew Allar.</LI>
      <LI><strong>Bucky Irving</strong> (TB RB): listed out, personal. Todd Bowles said Monday that the Buccaneers are keeping him on the roster and that a return before the end of the season is &quot;possible&quot; (River Wells). Sean Tucker.</LI>
      <LI><strong>Davante Adams</strong> (LAR WR): IR, hamstring. Sean McVay said Monday it is &quot;less likely than likely&quot; that he plays Sunday (Sarah Barshop). <strong>Puka Nacua</strong> (LAR WR): IR. <strong>Terrance Ferguson</strong> (LAR TE): IR, and he will not be activated this season (Stu Jackson). Mumpfield.</LI>
      <LI><strong>Jake Ferguson</strong> (DAL TE): IR, knee. <strong>Luke Schoonmaker</strong> (DAL TE): listed out with a high ankle sprain, and he is expected to miss the final two games (Ian Rapoport). Spann-Ford.</LI>
      <LI><strong>De&apos;Von Achane</strong> (MIA RB): IR, knee. <strong>Kenny Gainwell</strong> (TB RB): IR, shoulder, and not expected back this season (Scott Smith). <strong>Tyjae Spears</strong> (TEN RB): IR, knee. <strong>David Montgomery</strong> (HOU RB): IR, foot. <strong>Jadarian Price</strong> (SEA RB): IR, knee.</LI>
      <LI><strong>TreVeyon Henderson</strong> (NE RB): IR, illness. Mike Vrabel said Monday there is a chance he practices this week (Doug Kyed).</LI>
      <LI><strong>Tucker Kraft</strong> (GB TE): IR, knee. <strong>A.J. Brown</strong> (NE WR): IR, hamstring. <strong>Terry McLaurin</strong> (WSH WR): IR, knee. <strong>Michael Wilson</strong> (ARI WR): IR, neck. <strong>Alec Pierce</strong> (IND WR): IR, heel. <strong>Wan&apos;Dale Robinson</strong> (TEN WR): IR, ankle. <strong>Jayden Reed</strong> (GB WR): IR.</LI>
      <LI><strong>Jalen Hurts</strong> (PHI QB), <strong>Jaxson Dart</strong> (NYG QB), <strong>Deshaun Watson</strong> (CLE QB) and <strong>Michael Penix Jr.</strong> (ATL QB): IR. Daniel Jones will start Atlanta&apos;s last two games, Kevin Stefanski said after Sunday&apos;s loss (Tori McElhaney).</LI>
    </UL>
    <H3>Doubtful, questionable and day-to-day</H3>
    <UL>
      <LI><strong>Kyle Monangai</strong> (CHI RB): left knee, doubtful. He is expected to miss 2 to 4 weeks (Jeremy Fowler). D&apos;Andre Swift had 19 carries on Friday.</LI>
      <LI><strong>Zach Charbonnet</strong> (SEA RB): concussion, questionable. Mike Macdonald said Monday that he is &quot;optimistic&quot; Charbonnet can play Sunday (Gregg Bell). Emanuel Wilson.</LI>
      <LI><strong>Chase Brown</strong> (CIN RB): ankle. He was inactive on Saturday, was listed as a full participant in Monday&apos;s estimated practice report (Charlie Goldsmith), and carries no status in our database. <strong>Samaje Perine</strong> (CIN RB): knee, questionable, limited Monday. Cincinnati plays Thursday.</LI>
      <LI><strong>Bijan Robinson</strong> (ATL RB): knee, questionable, day-to-day. Kevin Stefanski said Monday that a &quot;better update&quot; is expected Wednesday (Marc Raimondi). Brian Robinson Jr.</LI>
      <LI><strong>Drake London</strong> (ATL WR): concussion, questionable, day-to-day (Marc Raimondi). Dotson.</LI>
      <LI><strong>Jahmyr Gibbs</strong> (DET RB): hip contusion, questionable (Jeremy Reisman). <strong>Isiah Pacheco</strong> (DET RB): ankle, questionable, inactive for two straight games. Vaki.</LI>
      <LI><strong>CeeDee Lamb</strong> (DAL WR): concussion protocol, questionable. Brian Schottenheimer confirmed the concussion after Sunday&apos;s loss (Tommy Yarrish).</LI>
      <LI><strong>Mike Evans</strong> (SF WR): Achilles, questionable. <strong>Deebo Samuel Sr.</strong> (SF WR): shoulder, questionable. Kyle Shanahan said Monday that he will not rule out either one (Nick Wagoner). Both were inactive on Sunday. Keenan Allen.</LI>
      <LI><strong>DJ Moore</strong> (BUF WR): knee, questionable. <strong>Dalton Kincaid</strong> (BUF TE): hip, questionable. Joe Brady said Monday that the Bills got good news on both (Jay Skurski).</LI>
      <LI><strong>Geno Smith</strong> (NYJ QB): low-grade MCL sprain, questionable (Ian Rapoport). Klubnik.</LI>
      <LI><strong>J.J. McCarthy</strong> (NYG QB): fractured right thumb. He is expected to miss Sunday&apos;s game at Dallas (Adam Schefter). Our database still lists him questionable, and here I go with the report. Winston.</LI>
      <LI><strong>Carnell Tate</strong> (TEN WR): ankle, questionable. He was ruled out for Sunday&apos;s game. Ridley.</LI>
      <LI><strong>Tank Dell</strong> (HOU WR): questionable, with no Week 16 stat line. Houston plays Monday night. Marvin Harrison Jr.</LI>
      <LI><strong>Travis Hunter</strong> (JAX WR): thumb, questionable. Liam Cohen said Sunday that he expects Hunter back before the playoffs begin (Michael DiRocco). <strong>Josh Cameron</strong> (JAX WR): questionable. Jacksonville plays Saturday.</LI>
      <LI><strong>Mike Washington Jr.</strong> (LV RB): concussion, questionable. <strong>Ian Thomas</strong> (LV TE): head, questionable. Both left Sunday&apos;s game against Tennessee. <strong>Michael Mayer</strong> (LV TE): questionable.</LI>
      <LI><strong>Pat Freiermuth</strong> (PIT TE): knee and hamstring, questionable. He was ruled out for Sunday&apos;s game.</LI>
      <LI><strong>Darren Waller</strong> (CAR TE): knee, questionable, and he has missed three straight games.</LI>
      <LI><strong>Colby Parkinson</strong> (LAR TE): hip, questionable. Sean McVay said Monday that he thinks Parkinson is &quot;going to be OK&quot; (Cameron DaSilva).</LI>
      <LI><strong>Will Shipley</strong> (PHI RB): oblique, questionable. He was unavailable on Thursday. Bigsby.</LI>
      <LI><strong>Anthony Richardson Sr.</strong> (IND QB): no status in our database. He left Saturday&apos;s game for eight snaps with a left elbow issue (Kevin Bowen).</LI>
    </UL>

    <H2>Receipts: Grading Week 16</H2>
    <P>
      Last week&apos;s board, graded in half-PPR points from our database. Seven of the 18 scored 13 or more, after eight the week before. The three best scores cost 8&ndash;12%, 3&ndash;5% and 4&ndash;7%.
    </P>
    <Table aria-label="Week 16 board hits">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 16 bid</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Samaje Perine</strong></TD><TD>30.1</TD><TD>8&ndash;12%</TD></TR>
        <TR><TD><strong>Spencer Rattler</strong></TD><TD>24.5</TD><TD>3&ndash;5%</TD></TR>
        <TR><TD><strong>Audric Estime</strong></TD><TD>22.2</TD><TD>4&ndash;7%</TD></TR>
        <TR><TD><strong>Justin Herbert</strong></TD><TD>19.9</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Justice Hill</strong></TD><TD>16.8</TD><TD>4&ndash;7%</TD></TR>
        <TR><TD><strong>Anthony Richardson Sr.</strong></TD><TD>16.4</TD><TD>6&ndash;10%</TD></TR>
        <TR><TD><strong>Marvin Harrison Jr.</strong></TD><TD>15.6</TD><TD>6&ndash;10%</TD></TR>
      </TBody>
    </Table>
    <P>
      Perine ran 20 times for 137 yards with Chase Brown inactive. Rattler threw for 293 yards and 3 TDs. Estime scored twice for the second straight game, and Justice Hill ran for 102 yards. Now the eleven that did not pay.
    </P>
    <Table aria-label="Week 16 board misses and pushes">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 16 bid</TH><TH scope="col">What happened</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Emanuel Wilson</strong></TD><TD>12.9</TD><TD>12&ndash;18%</TD><TD>A push: 24 carries for 113 yards and no TD.</TD></TR>
        <TR><TD><strong>Tank Bigsby</strong></TD><TD>12.7</TD><TD>5&ndash;8%</TD><TD>A push: 12 carries for 69 and a TD.</TD></TR>
        <TR><TD><strong>Fernando Mendoza</strong></TD><TD>11.2</TD><TD>10&ndash;15%</TD><TD>241 yards and no TD.</TD></TR>
        <TR><TD><strong>Juwan Johnson</strong></TD><TD>10.7</TD><TD>3&ndash;5%</TD><TD>1 catch for 42 and a TD on his only target.</TD></TR>
        <TR><TD><strong>Jahan Dotson</strong></TD><TD>10.2</TD><TD>2&ndash;4%</TD><TD>5 for 77 on 7 targets.</TD></TR>
        <TR><TD><strong>Harrison Wallace III</strong></TD><TD>7.0</TD><TD>5&ndash;8%</TD><TD>4 for 42 on 7 targets.</TD></TR>
        <TR><TD><strong>Tyrone Tracy Jr.</strong></TD><TD>5.8</TD><TD>1&ndash;3%</TD><TD>10 carries for 34.</TD></TR>
        <TR><TD><strong>Elic Ayomanor</strong></TD><TD>5.7</TD><TD>3&ndash;5%</TD><TD>3 for 42 on 6 targets.</TD></TR>
        <TR><TD><strong>Brian Robinson Jr.</strong></TD><TD>4.2</TD><TD>4&ndash;7%</TD><TD>8 carries for 29 as the starter.</TD></TR>
        <TR><TD><strong>Gunnar Helm</strong></TD><TD>1.2</TD><TD>2&ndash;4%</TD><TD>1 for 7 on 4 targets.</TD></TR>
        <TR><TD><strong>Tommy Tremble</strong></TD><TD>-0.1</TD><TD>3&ndash;5%</TD><TD>No catch on 3 targets.</TD></TR>
      </TBody>
    </Table>
    <P>
      Also on the record: the five names above the 60% line scored 22.1 (Pat Bryant), 20.4 (Sean Tucker), 19.5 (Braelon Allen), 8.5 (Cam Ward) and 4.7 (Jordan Addison). The defenses paid: the eight streams scored 117 points between them and the eight avoids scored 50. The Jets (25), Carolina (22) and New Orleans (15) led the streams, Kansas City scored 17 from the avoid list, and Arizona scored -2. The four extra streams scored 17, 10, 5 and 0. The five kickers scored 52 between them, after 31 the week before. The four touchdown traps scored 5.9, 2.5, 1.3 and 0.0. I wrote that Estime &quot;belongs near this list too&quot;, and he scored 22.2. That is the worst line in last week&apos;s column. The cuts held with one exception: Denzel Boston caught 5 for 79 and a TD, worth 16.4. Alvin Kamara scored 9.8 on 3 touches, and none of the others I told you to drop scored more than 7.6. Two of the four quarterbacks I told you to avoid beat 13: Shedeur Sanders (14.7) and Baker Mayfield (14.1). Chris Brooks, the dollar I told you to spend at the Insurance Desk, scored 0.0.
    </P>
    <H3>The lesson</H3>
    <P>
      The three most expensive names on last week&apos;s board, Emanuel Wilson, Mendoza and Perine, scored 54.2 combined, and two of the three finished under 13. The three best scores came from rows 3, 14 and 9. A waiver board gets the pool right more often than it gets the order right, and that is the argument for putting in more claims this week and trusting the order less. The exception is the top of this week&apos;s board. Estime has done it twice in a row, and I was the one who filed him next to the traps.
    </P>
    <H3>Where the market went</H3>
    <UL>
      <LI><strong>Fernando Mendoza</strong>: 36.7% to 65.1%, on 11.2. The market sold him before his 28.0 and bought him back after it.</LI>
      <LI><strong>Elic Ayomanor</strong>: 9.9% to 46.3%, on 5.7. That is a chase.</LI>
      <LI><strong>Brian Robinson Jr.</strong>: 12.0% to 42.2%, on 4.2.</LI>
      <LI><strong>Emanuel Wilson</strong>: 29.9% to 57.3%, and he ran for 113 yards.</LI>
      <LI><strong>Gunnar Helm</strong>: 2.1% to 25.9%, on 1.2.</LI>
      <LI><strong>Tank Bigsby</strong>: 4.1% to 23.3%, and he scored 12.7.</LI>
      <LI><strong>Samaje Perine</strong>: 26.2% to 37.6%, and he scored 30.1.</LI>
      <LI><strong>Audric Estime</strong>: 12.9% to 13.5%. He has scored 20.3 and 22.2, and the market has not moved. That is why he is first.</LI>
    </UL>
    <H3>The season on one chart</H3>
    <P>
      This is the last board of the fantasy season in most leagues, so here are the thirteen since Week 4. Each column is one week&apos;s board, Weeks 4 to 16, and each dot is one name on it. A filled dot is a name that scored 13 or more half-PPR points in the week I printed him. Scores are today&apos;s figures from our database, so a stat correction since then can move a name across the line.
    </P>
    <SeasonTape label="Season tape: names with 13 or more points on each weekly board, Weeks 4 to 16" hitLabel="13 or more points" weeks={TAPE} />
    <P>
      That is 66 of 265, or one in four. A waiver board is mostly lottery tickets, and one in four is the honest rate. It was 34 of 175 through Week 11 and 32 of 90 since. The best weeks were 12 and 15, at 8 of 18 each. The worst were Weeks 9 and 10, with 2 hits each. Cam Ward was the top score on the board four weeks running, from Week 10 through Week 13, at 19.1, 22.2, 24.4 and 26.1, and he is 70.2% rostered now.
    </P>
    <H2>The Darkness Doctrine</H2>
    <P>
      Championship rules. There are six, and the first and the fifth are new this week.
    </P>
    <H3>Rule 1: There is no next week</H3>
    <P>
      Your budget is worth nothing next Tuesday. Bid the top of every range, put in more claims than you have spots to fill, and let the order sort it out. The one reason to hold a dollar back is a league that lets you add players after waivers clear.
    </P>
    <H3>Rule 2: Scout one team, then block it</H3>
    <P>
      You have one opponent. Read that roster before you read this board. If it has Charbonnet, Chase Brown or Bijan Robinson on it, the back behind him is worth more to you than the bid I printed, because the claim takes a replacement away from the other side. The same goes for the best defense and the best kicker left on the wire.
    </P>
    <H3>Rule 3: Know which side of the spread you are on</H3>
    <P>
      If you are favored, start floors. If you are not, start ceilings. The chart above sorts twelve names that way. The mistake is mixing them: an underdog who starts three safe players loses safely.
    </P>
    <H3>Rule 4: The flex is for Sunday and Monday</H3>
    <P>
      Three games lock before Sunday. A Thursday or Saturday player in your flex means a Sunday injury at running back can only be replaced by a running back. Twelve games kick off on Sunday and one on Monday night, so give the flex to the latest game you can.
    </P>
    <H3>Rule 5: Check the standings before you trust a veteran</H3>
    <P>
      Fourteen teams have been eliminated, according to ESPN&apos;s standings on Tuesday: the Jets, Raiders, Texans, Ravens, Colts, Chargers, Titans and Dolphins in the AFC, and the Buccaneers, Saints, Cowboys, Falcons, Cardinals and Eagles in the NFC. Baltimore has already decided that Lamar Jackson will not play again this season. No coach in our reports has said he will rest a healthy starter this week, so I am not going to guess at one. But a questionable veteran on one of those 14 teams is a different risk from a questionable veteran on a team that is still playing for something. Have the pivot ready.
    </P>
    <H3>Rule 6: Do not bench the players who got you here</H3>
    <P>
      One good box score does not outrank a season. This week&apos;s traps: Isaiah Williams (NYJ WR, 0.3% rostered, 1 catch for 22 and a TD), Elijah Sarratt (BAL WR, 0.1%, 1 for 16 and a TD), Foster Moreau (HOU TE, under 0.1%, 1 for 16 and a TD) and Ameer Abdullah (JAX RB, 5.7%, 1 catch for 7 and a TD). Ian Thomas (LV TE) caught 8 for 65 and then left with a head injury, and he is listed questionable. Spann-Ford is on the board with one big game behind him. He is there because Jake Ferguson and Schoonmaker are out and Dallas is implied for 28.25, and he is 4&ndash;7% and not 10%.
    </P>
    <Quote>
      Spend it all. Scout one team. Keep the flex open.
    </Quote>

    <H2>Who to Cut</H2>
    <P>
      Nobody on your bench plays next week. Every spot should be a starter, a pivot for a questionable starter, a second defense or kicker, or a player you do not want your opponent to have. Everyone else is a drop, and these are the easiest ones.
    </P>
    <UL>
      <LI>
        <strong>Saquon Barkley</strong> (83.8%), <strong>Lamar Jackson</strong> (65.1%) and <strong>Tucker Kraft</strong> (52.1%): on IR, and their seasons are over. <strong>Puka Nacua</strong> (60.5%), <strong>A.J. Brown</strong> (57.9%) and <strong>David Montgomery</strong> (49.2%): on IR.
      </LI>
      <LI>
        <strong>Drake Maye</strong> (56.5%): listed out and not practicing this week. <strong>Tyler Shough</strong> (28.9%): ruled out. <strong>Malik Willis</strong> (5.3%): headed for surgery.
      </LI>
      <LI>
        <strong>Emmett Johnson</strong>: 4 carries for 24, at 61.2%. <strong>Rico Dowdle</strong>: 7 carries for 20, at 56.1%. <strong>Rachaad White</strong>: 1 catch and no carry, at 37.2%.
      </LI>
      <LI>
        <strong>Courtland Sutton</strong>: 1 for 8 on 4 targets, at 51.0%. <strong>Elic Ayomanor</strong>: 3 for 42 with Tate out, at 46.3%. <strong>Xavier Worthy</strong>: no catch on 2 targets, at 45.8%. <strong>Romeo Doubs</strong>: 1 for 7, at 34.7%. <strong>Malachi Fields</strong>: 1 for 9, at 29.5%. <strong>Michael Pittman Jr.</strong>: 1 for 4, at 28.1%.
      </LI>
      <LI>
        <strong>Chig Okonkwo</strong>: 2 for 26, at 47.2%. <strong>Tommy Tremble</strong>: no catch on 3 targets, at 27.4%. <strong>Gunnar Helm</strong>: 1 for 7, at 25.9%. <strong>Dalton Schultz</strong>: no catch on 1 target, at 25.4%.
      </LI>
      <LI>
        <strong>Hold</strong> Zach Charbonnet, Bijan Robinson and Chase Brown until their teams&apos; final injury reports. Each of them starts for you if he is active.
      </LI>
      <LI>
        <strong>Hold</strong> Davante Adams only if you have the room. Sean McVay said Monday it is &quot;less likely than likely&quot; that he plays.
      </LI>
      <LI>
        <strong>Hold</strong> Fernando Mendoza in superflex. Do not drop him to make room for a kicker.
      </LI>
    </UL>

    <H2>The Week 17 Bid Sheet</H2>
    <P>
      Set your claims in this order, and bid the top of the range.
    </P>
    <OL>
      <LI><strong>Audric Estime</strong> at 14&ndash;20%.</LI>
      <LI><strong>Antonio Williams</strong> at 8&ndash;12%. The Commanders play Saturday.</LI>
      <LI>Superflex: <strong>Spencer Rattler</strong> at 8&ndash;12% (3&ndash;5% in 1QB), then <strong>Anthony Richardson Sr.</strong> and <strong>Jameis Winston</strong> at 3&ndash;5% ($1 each in 1QB).</LI>
      <LI><strong>Emanuel Wilson</strong> at 8&ndash;12%, and first on your list if you or your opponent roster Charbonnet.</LI>
      <LI><strong>Jordyn Tyson</strong> and <strong>Samaje Perine</strong> at 6&ndash;10%. Perine goes first if you or your opponent roster Chase Brown.</LI>
      <LI><strong>Marvin Harrison Jr.</strong> and <strong>Keenan Allen</strong> at 5&ndash;8%.</LI>
      <LI><strong>Brevyn Spann-Ford</strong> and <strong>Justice Hill</strong> at 4&ndash;7%.</LI>
      <LI><strong>Brian Robinson Jr.</strong> and <strong>Konata Mumpfield</strong> at 3&ndash;5%, <strong>Brenton Strange</strong>, <strong>Tyrone Tracy Jr.</strong> and <strong>Caleb Douglas</strong> at 2&ndash;4%, and <strong>Savion Williams</strong> and <strong>Tank Bigsby</strong> at 1&ndash;3%.</LI>
      <LI>The best defense left on your wire from the streaming board, and a dollar on the back behind your own starter from the Insurance Desk. Then one more dollar on the back behind your opponent&apos;s.</LI>
    </OL>
    <P>
      Injury statuses are as of Tuesday. Chase Brown, Charbonnet, Bijan Robinson, Adams, Evans and Samuel decide five of these bids before kickoff, and the first kickoff is Thursday night. Thirteen boards and 265 names since Week 4 came before this one. Go win the last one. Happy New Year. Andy Darkness is a pen name and has no rooting interest, allegedly.
    </P>
  </>
);

export default Body;
