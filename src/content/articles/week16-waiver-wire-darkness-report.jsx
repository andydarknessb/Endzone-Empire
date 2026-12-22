import React from 'react';
import { Box } from '@mui/material';
import {
  Lead, P, H2, H3, UL, OL, LI, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Tag } from '../../components/public/kit/ArticleBits';
import {
  PriorityCard, FaabLadder, OpponentChart, PlayoffRunway, LockBoard, ScoreSpread,
} from './darkness-report-parts';

// Snow positions are fixed so the picture is the same on every render.
const SNOW = [
  [728.8, 62.4, 2.6, 0.56], [508.4, 133.5, 1.8, 0.7], [565.6, 189.6, 2.4, 0.42], [56.1, 269.7, 1.2, 0.93], [287, 173.1, 2.9, 0.48],
  [235.3, 130.2, 1.1, 0.38], [605.9, 214.5, 2, 0.74], [84.2, 253.5, 1.6, 0.78], [84.2, 127, 2.9, 0.88], [592.1, 18, 1.4, 0.69],
  [51.3, 75.8, 2.8, 0.85], [608.7, 14.6, 0.8, 0.54], [262, 156.5, 1.2, 0.63], [147.4, 26.1, 1.4, 0.38], [53.2, 77, 0.8, 0.76],
  [617, 78, 2.9, 0.81], [151.5, 186.2, 2.9, 0.76], [328, 201.7, 1.6, 0.92], [242.4, 206, 1.2, 0.74], [151.7, 87.4, 2.3, 0.39],
  [713.8, 36.4, 1.8, 0.71], [24.5, 175.5, 1.9, 0.85], [580, 43.5, 0.9, 0.56], [670.9, 56.4, 2, 0.78], [536.2, 195, 2.4, 0.88],
  [414.9, 13.4, 2, 0.42], [15.2, 34.6, 1.8, 0.48], [583.3, 4.2, 0.8, 0.39], [71.1, 171.4, 1.7, 0.79], [678.3, 149.2, 2.3, 0.5],
  [59.1, 218.9, 1.2, 0.53], [91.8, 237, 2.8, 0.51], [61.8, 11.2, 1.5, 0.89], [672, 121.9, 2.9, 0.59], [203.2, 167.9, 3, 0.58],
  [304, 194.9, 1.2, 0.75], [682.3, 63.2, 1.2, 0.38], [733.1, 99.3, 1.2, 0.44], [185.1, 196, 1.8, 0.8], [547.5, 9.7, 2.1, 0.83],
  [241.7, 52, 0.9, 0.82], [102.1, 225.3, 2.3, 0.9], [145.3, 55.7, 1.1, 0.67], [527.3, 177, 1.2, 0.4], [221.2, 152.8, 1, 0.88],
];

// Snow dusting on the turf strip, between the horizon and the headline plate.
const TURF_SNOW = [
  [646.2, 219.7, 0.8, 0.7], [557.9, 198.3, 0.8, 0.52], [558.2, 219.9, 1.1, 0.75], [358.4, 218.6, 1.1, 0.65], [7.2, 219.2, 1, 0.69], [247.2, 211.3, 1.2, 0.72],
  [730.2, 214.5, 1, 0.66], [631.4, 202.3, 0.8, 0.71], [271.5, 215.9, 1.1, 0.6], [314.6, 200, 0.6, 0.68], [633.4, 213.7, 1.1, 0.48], [693.9, 215.9, 0.7, 0.62],
  [251.4, 210.5, 1.4, 0.53], [415.2, 210.6, 1.2, 0.5], [307.5, 217.9, 1.2, 0.71], [356.5, 210.3, 1.2, 0.79],
];

// Yard lines run from a vanishing point behind the goalpost, starting where they meet the horizon at y 194.
const YARD_LINES = ['M417.4,194 L520,300', 'M382.6,194 L280,300', 'M356.4,194 L100,300', 'M443.6,194 L700,300', 'M318.7,194 L-160,300', 'M481.3,194 L960,300'];

// Tree lights: one swag per tier, bulbs on it, as [x, y, colour].
const TREE_BULBS = [
  [377.3, 91.7, '#f5c451'], [388.7, 92.7, '#2fd97b'], [400, 93, '#7eaaff'], [411.3, 92.7, '#ff6b6b'], [422.7, 91.7, '#f5c451'],
  [359.5, 121.3, '#2fd97b'], [373, 122.3, '#7eaaff'], [386.5, 122.8, '#ff6b6b'], [400, 123, '#f5c451'], [413.5, 122.8, '#2fd97b'], [427, 122.3, '#7eaaff'], [440.5, 121.3, '#ff6b6b'],
  [340.8, 151.1, '#7eaaff'], [355.6, 151.9, '#ff6b6b'], [370.4, 152.5, '#f5c451'], [385.2, 152.9, '#2fd97b'], [400, 153, '#7eaaff'], [414.8, 152.9, '#ff6b6b'], [429.6, 152.5, '#f5c451'], [444.4, 151.9, '#2fd97b'], [459.2, 151.1, '#7eaaff'],
];
const TIER_WIRES = ['M366,90 Q400,96 434,90', 'M346,120 Q400,126 454,120', 'M326,150 Q400,156 474,150'];
// Bottom tier first, so the upper tiers paint over the lower ones.
const TIER_EDGES = ['M400,118 L474,154 Q400,160 326,154 Z', 'M400,88 L454,124 Q400,130 346,124 Z', 'M400,62 L434,94 Q400,100 366,94 Z'];
const TIER_TIPS = [[366, 93], [434, 93], [346, 123], [454, 123], [326, 153], [474, 153]];

// Garland bulbs, left and right, as [x, y, colour].
const GARLAND_BULBS = [
  [275, 89.8, '#f5c451'], [525, 89.8, '#7eaaff'], [205, 96.6, '#2fd97b'], [595, 96.6, '#ff6b6b'],
  [120, 93.1, '#7eaaff'], [680, 93.1, '#f5c451'], [30, 75.2, '#ff6b6b'], [770, 75.2, '#2fd97b'],
];
const GARLANDS = ['M306,84 Q153,117 0,66', 'M494,84 Q647,117 800,66'];

// x is the hook, cy the centre, ty where the thread leaves the garland, cap the top of the cap.
// Calendar order, left to right: THU, FRI, SAT, then SUN and MON right of the goalpost.
const ORNAMENTS = [
  { day: 'THU', count: '1 game', x: 58, cy: 146, r: 36, cap: 102, ty: 82.3, tone: 'red' },
  { day: 'FRI', count: '3 games', x: 150, cy: 164, r: 36, cap: 120, ty: 95.8, tone: 'green', bow: true },
  { day: 'SAT', count: '2 games', x: 244, cy: 152, r: 36, cap: 108, ty: 93.9, tone: 'blue' },
  { day: 'SUN', count: '9 games', x: 584, cy: 162, r: 46, cap: 108, ty: 96.1, tone: 'gold', big: true },
  { day: 'MON', count: '1 game', x: 708, cy: 150, r: 36, cap: 106, ty: 89.1, tone: 'red' },
];

const HeroBanner = () => (
  <Box
    component="svg"
    viewBox="0 0 800 300"
    xmlns="http://www.w3.org/2000/svg"
    sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
    role="img"
    aria-labelledby="wk16ww-hero-title wk16ww-hero-desc"
  >
    <title id="wk16ww-hero-title">Week 16 waiver wire: the semifinal edition</title>
    <desc id="wk16ww-hero-desc">
      A gold goalpost strung with Christmas lights on a snowy field at night, a star on top. Five ornaments hang across the picture, one for each game day, with the number of games: Thursday 1, Friday 3, Saturday 2, Sunday 9, Monday 1.
    </desc>
    <defs>
      <linearGradient id="wk16ww-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#060910" />
        <stop offset="0.55" stopColor="#0c1424" />
        <stop offset="1" stopColor="#161027" />
      </linearGradient>
      <radialGradient id="wk16ww-flood">
        <stop offset="0" stopColor="#cfe0ff" stopOpacity="0.42" />
        <stop offset="1" stopColor="#cfe0ff" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="wk16ww-halo">
        <stop offset="0" stopColor="#f5c451" stopOpacity="0.45" />
        <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wk16ww-turf" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#24504c" />
        <stop offset="1" stopColor="#081416" />
      </linearGradient>
      <linearGradient id="wk16ww-fir" gradientUnits="userSpaceOnUse" x1="0" y1="62" x2="0" y2="160">
        <stop offset="0" stopColor="#1f7a55" />
        <stop offset="1" stopColor="#124d37" />
      </linearGradient>
      <filter id="wk16ww-bulb" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="2.4" result="glow" />
        <feMerge>
          <feMergeNode in="glow" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <radialGradient id="wk16ww-orn-blue" cx="0.5" cy="0.5" r="0.5" fx="0.35" fy="0.3">
        <stop offset="0" stopColor="#e6efff" />
        <stop offset="0.6" stopColor="#7eaaff" />
        <stop offset="1" stopColor="#6a95ea" />
      </radialGradient>
      <radialGradient id="wk16ww-orn-green" cx="0.5" cy="0.5" r="0.5" fx="0.35" fy="0.3">
        <stop offset="0" stopColor="#d4ffe8" />
        <stop offset="0.6" stopColor="#2fd97b" />
        <stop offset="1" stopColor="#1fb866" />
      </radialGradient>
      <radialGradient id="wk16ww-orn-red" cx="0.5" cy="0.5" r="0.5" fx="0.35" fy="0.3">
        <stop offset="0" stopColor="#ffd0d0" />
        <stop offset="0.6" stopColor="#ff6b6b" />
        <stop offset="1" stopColor="#e5484f" />
      </radialGradient>
      <radialGradient id="wk16ww-orn-gold" cx="0.5" cy="0.5" r="0.5" fx="0.35" fy="0.3">
        <stop offset="0" stopColor="#fff1c7" />
        <stop offset="0.6" stopColor="#f5c451" />
        <stop offset="1" stopColor="#d9a22e" />
      </radialGradient>
    </defs>
    <rect width="800" height="300" fill="url(#wk16ww-bg)" />
    <circle cx="0" cy="0" r="380" fill="url(#wk16ww-flood)" />
    <circle cx="800" cy="0" r="380" fill="url(#wk16ww-flood)" />
    <g fill="#eaf3ff">
      {SNOW.map(([x, y, r, o], i) => (
        <circle key={i} cx={x} cy={y} r={r} fillOpacity={o} />
      ))}
    </g>
    <path d="M0,194 Q200,189 400,194 T800,194 V300 H0 Z" fill="url(#wk16ww-turf)" />
    <path d="M0,194 Q200,189 400,194 T800,194" fill="none" stroke="#e8f2ff" strokeOpacity="0.55" strokeWidth="2.5" />
    <g fill="#eaf3ff">
      {TURF_SNOW.map(([x, y, r, o], i) => (
        <circle key={i} cx={x} cy={y} r={r} fillOpacity={o} />
      ))}
    </g>
    <path d={YARD_LINES.join(' ')} fill="none" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.2" />
    <circle cx="400" cy="54" r="22" fill="url(#wk16ww-halo)" />
    <circle cx="584" cy="162" r="60" fill="url(#wk16ww-halo)" />
    <path d="M400,156 V222" fill="none" stroke="#f5c451" strokeWidth="8" strokeLinecap="round" />
    <path d="M306,156 V44 M494,156 V44 M306,156 H494" fill="none" stroke="#f5c451" strokeWidth="6" strokeLinecap="round" />
    {TIER_EDGES.map((d) => (
      <path key={d} d={d} fill="url(#wk16ww-fir)" stroke="#2fd97b" strokeOpacity="0.35" strokeWidth="1.2" />
    ))}
    <g fill="#eaf3ff">
      {TIER_TIPS.map(([x, y]) => (
        <ellipse key={`${x},${y}`} cx={x} cy={y} rx="3.5" ry="1.6" />
      ))}
    </g>
    <g fill="none" stroke="rgba(245,196,81,0.5)" strokeWidth="1">
      {TIER_WIRES.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
    <g filter="url(#wk16ww-bulb)">
      {TREE_BULBS.map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill={c} />
      ))}
    </g>
    <path d="M400,35 L404.1,46.4 L416.2,46.7 L406.6,54.1 L410,65.8 L400,58.9 L390,65.8 L393.4,54.1 L383.8,46.7 L395.9,46.4 Z" fill="#f5c451" />
    <path d="M303,41.5 H309 M491,41.5 H497 M304,152 H326 M474,152 H496" fill="none" stroke="#eaf3ff" strokeWidth="3" strokeLinecap="round" />
    <g fill="none" stroke="#2fd97b" strokeOpacity="0.55" strokeWidth="3.5" strokeLinecap="round">
      {GARLANDS.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
    <g fill="none" stroke="#f5c451" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="2 4">
      {GARLANDS.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
    <g filter="url(#wk16ww-bulb)">
      {GARLAND_BULBS.map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r="2.6" fill={c} />
      ))}
    </g>
    {ORNAMENTS.map((o) => (
      <g key={o.day}>
        <line x1={o.x} y1={o.ty} x2={o.x} y2={o.cap} stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
        <rect x={o.x - 6} y={o.cap} width="12" height="8" rx="2" fill="#f5c451" />
        <circle cx={o.x} cy={o.cy} r={o.r} fill={`url(#wk16ww-orn-${o.tone})`} stroke="#0b1020" strokeOpacity="0.3" />
        {o.bow && (
          <g>
            <g fill="#ff6b6b" stroke="#0b1020" strokeOpacity="0.4" strokeWidth="0.7">
              <ellipse cx="142" cy="110" rx="7" ry="4.5" transform="rotate(-35 142 110)" />
              <ellipse cx="158" cy="110" rx="7" ry="4.5" transform="rotate(35 158 110)" />
              <circle cx="150" cy="115" r="2.8" />
            </g>
            <path d="M148,117 L143,126 M152,117 L157,126" fill="none" stroke="#ff6b6b" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        )}
        <text x={o.x} y={o.big ? o.cy - 5 : o.cy - 2} textAnchor="middle" fill="#0b1020" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize={o.big ? 26 : 21}>{o.day}</text>
        <text x={o.x} y={o.big ? o.cy + 16 : o.cy + 12} textAnchor="middle" fill="#0b1020" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize={o.big ? 17 : 14}>{o.count}</text>
      </g>
    ))}
    <text x="400" y="30" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="17" letterSpacing="4">THE DARKNESS REPORT</text>
    <rect x="120" y="222" width="560" height="64" rx="14" fill="rgba(3,8,20,0.84)" stroke="rgba(245,196,81,0.35)" />
    <text x="400" y="253" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="24" letterSpacing="1">WEEK 16 WAIVER WIRE</text>
    <text x="400" y="274" textAnchor="middle" fill="#f5c451" fontFamily="system-ui, sans-serif" fontWeight="600" fontSize="17" letterSpacing="1.5">THE SEMIFINAL EDITION</text>
  </Box>
);

// Body only: the frontmatter lives in week16-waiver-wire-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.

const BIG_THREE = [
  {
    id: 'emanuel-wilson', rank: 1, name: 'Emanuel Wilson', pos: 'RB', team: 'SEA', matchup: 'vs LAR (Fri)',
    min: 12, max: 18, rostered: '29.9% rostered', window: 'If Charbonnet sits', windowTone: 'var(--warning)',
    take: 'Wilson ran 9 times for 49 yards and caught 3 of 4 targets for 37 in the 25-17 win at Philadelphia, worth 10.1 points. Zach Charbonnet left in the fourth quarter to be evaluated for a concussion, and our database lists him questionable. Jadarian Price is on IR. Seattle hosts the Rams on Christmas night as a 3.5-point favorite, implied for 22.',
    pro: 'He has scored 10.7, 7.2 and 10.1 in his last three games while sharing the backfield. If you reach the final, he is at Carolina, which has allowed the third-most fantasy points per game to running backs.',
    con: 'The Rams have allowed the second-fewest, so this week is about volume. If Charbonnet plays, Wilson goes back to 9 or 10 carries.',
  },
  {
    id: 'fernando-mendoza', rank: 2, name: 'Fernando Mendoza', pos: 'QB', team: 'LV', matchup: 'vs TEN',
    min: 10, max: 15, rostered: '36.7% rostered', window: 'Season', windowTone: 'var(--success)',
    take: 'Mendoza went 17 of 24 for 224 yards, 2 TDs and an interception against Denver and ran 4 times for 70 yards and a TD, worth 28.0 points. Las Vegas hosts Tennessee as a 2.5-point favorite, implied for 27, and the Titans have allowed the most fantasy points per game to quarterbacks.',
    pro: 'The final is at Arizona, sixth-most to quarterbacks, so this is one claim for two games. The market dropped him the week he went off: he was 47.6% rostered here last Tuesday.',
    con: 'He scored 12.0 and 10.3 in the two games before that, and Denver sacked him five times. The 70 rushing yards are his most in any start this season.',
  },
  {
    id: 'samaje-perine', rank: 3, name: 'Samaje Perine', pos: 'RB', team: 'CIN', matchup: 'at IND (Sat)',
    min: 8, max: 12, rostered: '26.2% rostered', window: 'If Brown sits', windowTone: 'var(--warning)',
    take: 'Chase Brown left in the fourth quarter against Carolina with a left ankle injury, and he is listed questionable. Perine is the next back up. Cincinnati is at Indianapolis on Saturday as a 7-point favorite, implied for 30.25, the highest team total of the week.',
    pro: 'He scored 11.9 and 11.7 in Weeks 10 and 11 and had 14 carries for 64 yards in Week 12. If Brown sits, he could lead the backfield of the offense with the highest team total of the week.',
    con: 'He had 3 carries on Sunday and scored 2.6 for the second straight week. If Brown plays, he is a zero in your lineup.',
  },
];

const LOCKS = [
  { day: 'Thu', date: 'Dec 24', count: 1, games: ['HOU at PHI, 8:15 PM'], names: ['Marvin Harrison Jr.', 'Tank Bigsby'] },
  { day: 'Fri', date: 'Dec 25', count: 3, games: ['GB at CHI, 1 PM', 'BUF at DEN, 4:30 PM', 'LAR at SEA, 8:15 PM'], names: ['Emanuel Wilson'] },
  { day: 'Sat', date: 'Dec 26', count: 2, games: ['CIN at IND, 4:30 PM', 'WSH at MIN, 8 PM'], names: ['Samaje Perine', 'Anthony Richardson Sr.'] },
  { day: 'Sun', date: 'Dec 27', count: 9, games: ['Six games at 1 PM', 'TEN at LV, 4:05 PM', 'SF at KC, 4:25 PM', 'JAX at DAL, 8:20 PM'], names: ['Fernando Mendoza', 'Harrison Wallace III', 'Brian Robinson Jr.', 'Audric Estime', 'Justice Hill', 'Juwan Johnson', 'Tommy Tremble', 'Elic Ayomanor', 'Spencer Rattler', 'Justin Herbert', 'Jahan Dotson', 'Gunnar Helm'] },
  { day: 'Mon', date: 'Dec 28', count: 1, games: ['NYG at DET, 8:15 PM'], names: ['Tyrone Tracy Jr.'] },
];

const LADDER = [
  ['Emanuel Wilson', 'RB', 12, 18, true],
  ['Fernando Mendoza', 'QB', 10, 15, true],
  ['Samaje Perine', 'RB', 8, 12, true],
  ['Marvin Harrison Jr.', 'WR', 6, 10, false],
  ['Anthony Richardson Sr.', 'QB', 6, 10, false],
  ['Tank Bigsby', 'RB', 5, 8, false],
  ['Harrison Wallace III', 'WR', 5, 8, false],
  ['Brian Robinson Jr.', 'RB', 4, 7, false],
  ['Audric Estime', 'RB', 4, 7, false],
  ['Justice Hill', 'RB', 4, 7, false],
];

const SPREAD = [
  ['Anthony Richardson Sr.', 'QB', [16.9, 26.5, 16.4]],
  ['Spencer Rattler', 'QB', [13.1, 30.9, 13.3]],
  ['Fernando Mendoza', 'QB', [12.0, 10.3, 28.0]],
  ['Justice Hill', 'RB', [13.5, 11.4, 10.0]],
  ['Emanuel Wilson', 'RB', [10.7, 7.2, 10.1]],
  ['Marvin Harrison Jr.', 'WR', [6.8, 6.3, 13.8]],
  ['Tommy Tremble', 'TE', [6.0, 23.2, 14.0]],
  ['Elic Ayomanor', 'WR', [9.4, 5.9, 16.0]],
  ['Justin Herbert', 'QB', [5.0, 32.6, 22.4]],
  ['Harrison Wallace III', 'WR', [4.4, 16.4, 16.9]],
  ['Audric Estime', 'RB', [10.6, 0.8, 20.3]],
  ['Gunnar Helm', 'TE', [0.0, 10.3, 13.6]],
];

const RUNWAY_WEEKS = ['Wk 16', 'Wk 17'];

const RUNWAY = [
  ['Fernando Mendoza', 'QB', [['vs TEN', 1], ['at ARI', 6]]],
  ['Anthony Richardson Sr.', 'QB', [['vs CIN', 10], ['at CLE', 27]]],
  ['Spencer Rattler', 'QB', [['vs ARI', 6], ['at ATL', 13]]],
  ['Justin Herbert', 'QB', [['at MIA', 14], ['vs KC', 30]]],
  ['Emanuel Wilson', 'RB', [['vs LAR', 31], ['at CAR', 3]]],
  ['Samaje Perine', 'RB', [['at IND', 16], ['vs BAL', 25]]],
  ['Tank Bigsby', 'RB', [['vs HOU', 19], ['at SF', 30]]],
  ['Brian Robinson Jr.', 'RB', [['vs TB', 24], ['vs NO', 1]]],
  ['Audric Estime', 'RB', [['vs ARI', 9], ['at ATL', 4]]],
  ['Justice Hill', 'RB', [['vs CLE', 21], ['at CIN', 23]]],
  ['Tyrone Tracy Jr.', 'RB', [['at DET', 20], ['at DAL', 2]]],
  ['Marvin Harrison Jr.', 'WR', [['at PHI', 2], ['at GB', 12]]],
  ['Harrison Wallace III', 'WR', [['at NO', 24], ['vs LV', 5]]],
  ['Elic Ayomanor', 'WR', [['at LV', 5], ['vs PIT', 26]]],
  ['Jahan Dotson', 'WR', [['vs TB', 22], ['vs NO', 24]]],
  ['Juwan Johnson', 'TE', [['vs ARI', 3], ['at ATL', 19]]],
  ['Tommy Tremble', 'TE', [['at PIT', 26], ['vs SEA', 22]]],
  ['Gunnar Helm', 'TE', [['at LV', 6], ['vs PIT', 26]]],
];

// Streams first, then avoids, each in the order printed in the rulings. Lower implied total is better for the defense.
const DST_TARGETS = [
  { def: 'HOU', opp: 'PHI', pts: 14.75, kind: 'stream' },
  { def: 'MIN', opp: 'WSH', pts: 17.25, kind: 'stream' },
  { def: 'SEA', opp: 'LAR', pts: 18.5, kind: 'stream' },
  { def: 'LAC', opp: 'MIA', pts: 18.5, kind: 'stream' },
  { def: 'BAL', opp: 'CLE', pts: 19.25, kind: 'stream' },
  { def: 'NO', opp: 'ARI', pts: 19.25, kind: 'stream' },
  { def: 'NYJ', opp: 'NE', pts: 19.5, kind: 'stream' },
  { def: 'CAR', opp: 'PIT', pts: 19.75, kind: 'stream' },
  { def: 'ARI', opp: 'NO', pts: 25.25, kind: 'avoid' },
  { def: 'KC', opp: 'SF', pts: 25.25, kind: 'avoid' },
  { def: 'GB', opp: 'CHI', pts: 26.5, kind: 'avoid' },
  { def: 'TEN', opp: 'LV', pts: 27, kind: 'avoid' },
  { def: 'DEN', opp: 'BUF', pts: 27.25, kind: 'avoid' },
  { def: 'NYG', opp: 'DET', pts: 27.75, kind: 'avoid' },
  { def: 'DAL', opp: 'JAX', pts: 28.5, kind: 'avoid' },
  { def: 'IND', opp: 'CIN', pts: 30.25, kind: 'avoid' },
];

const DST_RUNWAY = [
  ['New Orleans', 'DEF', [['vs ARI', 5], ['at ATL', 4]]],
  ['Tampa Bay', 'DEF', [['at ATL', 4], ['vs LAR', 23]]],
  ['Jets', 'DEF', [['vs NE', 14], ['vs MIN', 6]]],
  ['Minnesota', 'DEF', [['vs WSH', 19], ['at NYJ', 18]]],
  ['Houston', 'DEF', [['at PHI', 7], ['at GB', 21]]],
  ['Carolina', 'DEF', [['at PIT', 12], ['vs SEA', 17]]],
  ['Baltimore', 'DEF', [['vs CLE', 9], ['at CIN', 27]]],
  ['Chargers', 'DEF', [['at MIA', 1], ['vs KC', 29]]],
  ['Seattle', 'DEF', [['vs LAR', 23], ['at CAR', 24]]],
];

const Body = () => (
  <>
    <HeroBanner />
    <Lead>
      Four teams are left. Two of them play for the title next week, and the other two play for third. Six games kick off before Sunday, three of them on Christmas Day, so half the mistakes of this round will be made before anyone sits down to watch the early window. Emanuel Wilson could have a backfield on Christmas night. Samaje Perine could have one on Saturday. Fernando Mendoza has the best quarterback matchup in football on Sunday, and I told you to sit him last week. Your budget has two waiver runs left in it. Let&apos;s spend it.
    </Lead>
    <P>
      Every bid below is a percentage of a $100 FAAB budget. Scoring is half-PPR. Quarterback bids are superflex prices, and in a one-quarterback league every one of them except Mendoza is a $1 claim. Rostered percentages are our snapshot from early Tuesday, and point spreads and totals are ESPN&apos;s from Tuesday. Injury statuses are what our database lists on Tuesday, with Monday&apos;s and Tuesday&apos;s reporting layered on. Where the two disagree, I trust the database and say so. Nobody is on bye. All kickoff times are Eastern. Week 15 snap counts are not in our data yet, so I quote yards, catches, targets, target share and points, plus carries from ESPN&apos;s box scores. Matchup ranks run through Week 15, use full-PPR points, and 1 means the most fantasy points allowed.
    </P>

    <H2>The Lock Board</H2>
    <P>
      This is the week&apos;s schedule as your lineup sees it. The bar on top is all 16 games, split by day. Under it is every name on this week&apos;s board, in the window where he locks. By the time Sunday&apos;s early games start, six games and five of my 18 names are already gone.
    </P>
    <LockBoard label="Christmas week lock board: games by day and the board names that lock in each" windows={LOCKS} />
    <P>
      Two habits win this week. Put anyone who plays Thursday, Friday or Saturday in his own position slot, and keep the flex open for Sunday and Monday, because an open flex can take a running back, a receiver or a tight end after the late news. And if you start a questionable player on Sunday, have a pivot who has not kicked off yet. Tyrone Tracy Jr. is on this board partly because he plays last.
    </P>

    <H2>The Big Three</H2>
    <P>
      Wilson and Perine are bets on an injury report. Mendoza is a bet on a matchup, and he is priced for a superflex league. In a one-quarterback league he is a 3&ndash;5% streamer and Wilson is your first claim. They play on Friday night, Sunday afternoon and Saturday afternoon, so you will know about Wilson first.
    </P>
    {BIG_THREE.map((p) => <PriorityCard key={p.id} p={p} />)}
    <H3>Not in the Big Three: Harrison, Richardson and five names to check first</H3>
    <P>
      Marvin Harrison Jr. and Anthony Richardson Sr. are fourth and fifth on the board. Harrison caught 4 passes for 58 yards and a TD against Jacksonville, and he plays Thursday night in Philadelphia, which has allowed the second-most fantasy points per game to wide receivers. Richardson was the top name here a week ago at 11.7% rostered. He is at 54.9% now, he scored 16.4, and he has not scored fewer than 16.4 in any of his three starts.
    </P>
    <P>
      This board stops at 60% rostered. Five names above that line are still on some wires, and each one belongs near the top if he is on yours. <strong>Sean Tucker</strong> (TB RB, 71.5%) ran 21 times for 93 yards and 2 TDs with Bucky Irving out, and he is at Atlanta, fourth-most to running backs: 15&ndash;25%. <strong>Cam Ward</strong> (TEN QB, 61.8%) scored 18.8 and is at Las Vegas, second-most to quarterbacks: 10&ndash;15% in superflex. <strong>Braelon Allen</strong> (NYJ RB, 64.1%) had 24 carries to Breece Hall&apos;s 13: 8&ndash;12%. <strong>Jordan Addison</strong> (MIN WR, 64.5%) caught 7 for 91 and a TD on 9 targets and hosts Washington on Saturday: 6&ndash;10%. <strong>Pat Bryant</strong> (DEN WR, 60.9%) has 19 catches for 278 yards and 4 TDs on 23 targets in his last three games, and he hosts Buffalo on Christmas: 6&ndash;10%.
    </P>

    <H2>The FAAB Ladder</H2>
    <P>
      The first ten names, on one scale. The track tops out at 20% of the budget. There are two waiver runs left, this one and the one before the final, so anything you hold past next week is worth nothing.
    </P>
    <FaabLadder ladder={LADDER} />

    <H2>Favorite or Underdog?</H2>
    <P>
      There is one question to answer before you pick between two names here. Are you favored in your semifinal? If you are, you want the player whose bad week does not hurt. If you are the underdog, you want the one whose good week can win it by himself. Each row below is a player&apos;s last three games in half-PPR points. The line runs from his worst to his best, and the filled dot is Week 15.
    </P>
    <ScoreSpread label="Last three games: worst to best half-PPR score for twelve board names" latestLabel="Week 15" rows={SPREAD} />
    <P>
      <strong>If you are the favorite</strong>, Justice Hill is your running back. He has scored 10 or more in five of his last six games, and he caught 6 passes on Sunday. Richardson is your quarterback. <strong>If you are the underdog</strong>, Estime, Tremble and Herbert are the swings. Herbert has scored 5.0 and 32.6 in back-to-back games, and Estime scored 20.3 on 7 touches on Sunday after 0.8 on 4 carries the week before. Three games is a small sample. It is also the only sample that includes the role each of them has now.
    </P>

    <H2>The Road to the Final</H2>
    <P>
      Two games decide the season, so here are both. Each cell is the opponent and its rank in fantasy points allowed per game to the position through Week 15. 1 is the softest matchup and 32 is the toughest. Week 17 is the final in most leagues.
    </P>
    <PlayoffRunway
      label="Road to the final: opponent and matchup rank for the semifinal and the championship"
      weeks={RUNWAY_WEEKS}
      rows={RUNWAY}
    />
    <P>
      Mendoza and Estime are the only two names here with a top-ten matchup in both games. Emanuel Wilson, Wallace, Brian Robinson Jr. and Tyrone Tracy Jr. have the better game second, so a manager who expects to be in the final should bid on them now, before next week&apos;s crowd does. Bigsby, Herbert and Helm are one-week bids.
    </P>

    <H2>The Full Board</H2>
    <P>
      Window is how long the role should last. Season means no starter is coming back to take it, &quot;This week&quot; means the bid is for this matchup, and &quot;If X sits&quot; means exactly that. Rostered% is our snapshot, so a name at 45% is already in almost half the leagues out there.
    </P>
    <Table aria-label="Week 16 offensive waiver board">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Why</TH><TH scope="col">Wk 16</TH><TH scope="col">Window</TH><TH scope="col">Bid</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Emanuel Wilson</strong></TD><TD>RB</TD><TD>SEA</TD><TD>86 yards on 12 touches. Charbonnet left to be evaluated for a concussion.</TD><TD>vs LAR (Fri)</TD><TD>If Charbonnet sits</TD><TD>12&ndash;18%</TD><TD>29.9%</TD></TR>
        <TR><TD>2</TD><TD><strong>Fernando Mendoza</strong></TD><TD>QB</TD><TD>LV</TD><TD>28.0 points against Denver. Titans allow the most to quarterbacks.</TD><TD>vs TEN</TD><TD>Season</TD><TD>10&ndash;15%</TD><TD>36.7%</TD></TR>
        <TR><TD>3</TD><TD><strong>Samaje Perine</strong></TD><TD>RB</TD><TD>CIN</TD><TD>Next up behind Chase Brown (ankle). Implied for 30.25.</TD><TD>at IND (Sat)</TD><TD>If Brown sits</TD><TD>8&ndash;12%</TD><TD>26.2%</TD></TR>
        <TR><TD>4</TD><TD><strong>Marvin Harrison Jr.</strong></TD><TD>WR</TD><TD>HOU</TD><TD>4 for 58 and a TD. Eagles allow the second-most to receivers.</TD><TD>at PHI (Thu)</TD><TD>Season</TD><TD>6&ndash;10%</TD><TD>52.9%</TD></TR>
        <TR><TD>5</TD><TD><strong>Anthony Richardson Sr.</strong></TD><TD>QB</TD><TD>IND</TD><TD>16.4 or more in all three starts, with 160 rushing yards.</TD><TD>vs CIN (Sat)</TD><TD>Season</TD><TD>6&ndash;10%</TD><TD>54.9%</TD></TR>
        <TR><TD>6</TD><TD><strong>Tank Bigsby</strong></TD><TD>RB</TD><TD>PHI</TD><TD>Barkley and Shipley sat out Monday&apos;s walkthrough.</TD><TD>vs HOU (Thu)</TD><TD>If both sit</TD><TD>5&ndash;8%</TD><TD>4.1%</TD></TR>
        <TR><TD>7</TD><TD><strong>Harrison Wallace III</strong></TD><TD>WR</TD><TD>ARI</TD><TD>5 for 84 and a TD on 10 targets, a 26% share.</TD><TD>at NO</TD><TD>Season</TD><TD>5&ndash;8%</TD><TD>13.2%</TD></TR>
        <TR><TD>8</TD><TD><strong>Brian Robinson Jr.</strong></TD><TD>RB</TD><TD>ATL</TD><TD>11 carries in his first game back. Bijan Robinson is day-to-day.</TD><TD>vs TB</TD><TD>If Bijan sits</TD><TD>4&ndash;7%</TD><TD>12.0%</TD></TR>
        <TR><TD>9</TD><TD><strong>Audric Estime</strong></TD><TD>RB</TD><TD>NO</TD><TD>5 carries for 57 yards and 2 TDs behind Etienne.</TD><TD>vs ARI</TD><TD>Season</TD><TD>4&ndash;7%</TD><TD>12.9%</TD></TR>
        <TR><TD>10</TD><TD><strong>Justice Hill</strong></TD><TD>RB</TD><TD>BAL</TD><TD>6 catches on a 19% share. 10 or more in five of six games.</TD><TD>vs CLE</TD><TD>Season</TD><TD>4&ndash;7%</TD><TD>41.3%</TD></TR>
        <TR><TD>11</TD><TD><strong>Juwan Johnson</strong></TD><TD>TE</TD><TD>NO</TD><TD>10 targets, a 29% share. Arizona allows the third-most to tight ends.</TD><TD>vs ARI</TD><TD>Season</TD><TD>3&ndash;5%</TD><TD>23.8%</TD></TR>
        <TR><TD>12</TD><TD><strong>Tommy Tremble</strong></TD><TD>TE</TD><TD>CAR</TD><TD>15 for 177 and 3 TDs in three games. Waller sat again.</TD><TD>at PIT</TD><TD>If Waller sits</TD><TD>3&ndash;5%</TD><TD>22.6%</TD></TR>
        <TR><TD>13</TD><TD><strong>Elic Ayomanor</strong></TD><TD>WR</TD><TD>TEN</TD><TD>6 for 70 and a TD. Tate has an ankle sprain.</TD><TD>at LV</TD><TD>If Tate sits</TD><TD>3&ndash;5%</TD><TD>9.9%</TD></TR>
        <TR><TD>14</TD><TD><strong>Spencer Rattler</strong></TD><TD>QB</TD><TD>NO</TD><TD>13 or more in all three starts. Shough is ruled out.</TD><TD>vs ARI</TD><TD>This week</TD><TD>3&ndash;5%</TD><TD>2.7%</TD></TR>
        <TR><TD>15</TD><TD><strong>Justin Herbert</strong></TD><TD>QB</TD><TD>LAC</TD><TD>291 yards and 2 TDs, after 32.6 the week before.</TD><TD>at MIA</TD><TD>This week</TD><TD>2&ndash;4%</TD><TD>33.1%</TD></TR>
        <TR><TD>16</TD><TD><strong>Jahan Dotson</strong></TD><TD>WR</TD><TD>ATL</TD><TD>4 for 80 and a TD on 7 targets. London is in protocol.</TD><TD>vs TB</TD><TD>If London sits</TD><TD>2&ndash;4%</TD><TD>1.9%</TD></TR>
        <TR><TD>17</TD><TD><strong>Gunnar Helm</strong></TD><TD>TE</TD><TD>TEN</TD><TD>12 catches for 119 yards and a TD in two games.</TD><TD>at LV</TD><TD>This week</TD><TD>2&ndash;4%</TD><TD>2.1%</TD></TR>
        <TR><TD>18</TD><TD><strong>Tyrone Tracy Jr.</strong></TD><TD>RB</TD><TD>NYG</TD><TD>12 carries for 52 and a TD beside Skattebo&apos;s 18.</TD><TD>at DET (Mon)</TD><TD>Season</TD><TD>1&ndash;3%</TD><TD>4.0%</TD></TR>
      </TBody>
    </Table>
    <P>
      Seven of these bids are really bids on an injury report: Emanuel Wilson, Perine, Bigsby, Brian Robinson Jr., Tremble, Ayomanor and Dotson. Bigsby is the first one you will learn about. Philadelphia plays Thursday night, and Saquon Barkley (neck) and Will Shipley (oblique) did not take part in Monday&apos;s walkthrough. Shipley had 5 carries to Bigsby&apos;s 4 on Saturday, so the bid is only worth its price if both of them sit.
    </P>
    <P>
      Off the board, for a dollar if your wire is thin: Xavier Restrepo (TEN WR, 0.8%) had 10 targets and a 29% share. Reggie Virgil (ARI WR, 1.0%) has 7 catches for 193 yards and 3 TDs on 14 targets in his last two games. Raheim Sanders (CLE RB, 37.5%) scored 11.2 and is splitting with Dylan Sampson. Hunter Henry (NE TE, 46.9%) caught 5 for 40 and a TD. Colby Parkinson (LAR TE, 7.0%) caught 8 for 71 on 10 targets, and he plays Friday.
    </P>
    <P>
      Three stashes for the final: Kaelon Black (SF RB, 31.6%) is behind Christian McCaffrey and had 9 carries and a TD on Thursday. Jonathon Brooks (CAR RB, 25.0%) had 10 carries behind Chuba Hubbard. Konata Mumpfield (LAR WR, 26.7%) had a 21% target share and a TD on Sunday.
    </P>

    <H2>The Insurance Desk</H2>
    <P>
      If your starter goes down on Christmas, you cannot fix it on Saturday. These five backs are second in line and are not on the board above. Claim the one behind your own starter first. Then look across the matchup and claim the one behind your opponent&apos;s.
    </P>
    <Table aria-label="Week 16 handcuffs">
      <THead>
        <TR><TH scope="col">Starter</TH><TH scope="col">Handcuff</TH><TH scope="col">Team</TH><TH scope="col">Week 15</TH><TH scope="col">Rostered%</TH></TR>
      </THead>
      <TBody>
        <TR><TD>Josh Jacobs</TD><TD><strong>Chris Brooks</strong></TD><TD>GB</TD><TD>5 carries for 25, 3 catches for 29 and a TD</TD><TD>1.4%</TD></TR>
        <TR><TD>Jonathan Taylor</TD><TD><strong>Seth McGowan</strong></TD><TD>IND</TD><TD>4 carries for 55 and a TD</TD><TD>4.5%</TD></TR>
        <TR><TD>Ashton Jeanty</TD><TD><strong>Mike Washington Jr.</strong></TD><TD>LV</TD><TD>12 carries for 64</TD><TD>12.4%</TD></TR>
        <TR><TD>Christian McCaffrey</TD><TD><strong>Kaelon Black</strong></TD><TD>SF</TD><TD>9 carries for 31 and a TD</TD><TD>31.6%</TD></TR>
        <TR><TD>Bhayshul Tuten</TD><TD><strong>J.K. Dobbins</strong></TD><TD>JAX</TD><TD>14 carries for 53</TD><TD>44.1%</TD></TR>
      </TBody>
    </Table>
    <P>
      Chris Brooks is the dollar to spend. Jacobs played through the flu on Sunday, lost 10 pounds and needed four IVs (Matt Schneidman), and he still had 22 carries. He is listed questionable, and Green Bay plays at 1 PM on Christmas Day.
    </P>

    <H2>Superflex Corner</H2>
    <UL>
      <LI>
        <strong>Mendoza</strong> (LV, 36.7%) and <strong>Richardson</strong> (IND, 54.9%) are the two bids that matter. If <strong>Cam Ward</strong> (TEN, 61.8%) is loose, he goes between them.
      </LI>
      <LI>
        <strong>Spencer Rattler</strong> (NO, 2.7%) has scored 13.1, 30.9 and 13.3 in his three starts. Kellen Moore ruled Tyler Shough out Monday (Katherine Terrell), Arizona has allowed the sixth-most fantasy points per game to quarterbacks, and New Orleans is implied for 25.25. He is the best quarterback in this column under 5%.
      </LI>
      <LI>
        <strong>Justin Herbert</strong> (LAC, 33.1%) went 29 of 45 for 291 yards and 2 TDs in the loss to San Francisco. Miami ranks 14th and Kansas City, in the final, ranks 30th. Rent him for one week.
      </LI>
      <LI>
        <strong>Andy Dalton</strong> (ATL, 0.9%) threw for 309 yards and 3 TDs at Washington, worth 24.3, and he is going to the bench anyway. The Falcons plan to promote <strong>Daniel Jones</strong> (6.5%) from the practice squad and start him Sunday (Adam Schefter). Leave both on the wire.
      </LI>
      <LI>
        <strong>Sam Darnold</strong> (SEA, 40.6%) scored 16.7 and hosts the Rams on Friday night. He is a fair second quarterback and he locks before you know much.
      </LI>
      <LI>
        <strong>Will Howard</strong> (PIT, 0.1%) starts Sunday against Carolina, Mike McCarthy announced Monday. It would be his first regular-season start (Tom Pelissero). A dollar, and only if you have nobody.
      </LI>
      <LI>
        <strong>Avoid:</strong> Tanner McKee (PHI, implied for 14.75 on Thursday), Carson Beck (ARI, implied for 19.25), Baker Mayfield (TB, 3.9 on Sunday) and Shedeur Sanders (CLE, 4.5 on Sunday).
      </LI>
    </UL>

    <H2>D/ST Streaming Board</H2>
    <P>
      The recipe never changes: a backup quarterback, a thin set of weapons, and a low implied total. The chart is the implied total of the offense each defense faces. Short bar, happy defense. D/ST rostered percentages are not in our snapshot, so check your own wire before you plan around a name.
    </P>
    <OpponentChart targets={DST_TARGETS} />
    <UL>
      <LI>
        <strong>Houston D/ST</strong> is at Philadelphia (14.75) on Thursday. Adam Schefter reports that Joe Milton has a high ankle sprain, our database lists him as doubtful, and Nick Sirianni said Tuesday on SportsRadio 94WIP that Tanner McKee will start. The Texans D/ST scored 8 against Jacksonville.
      </LI>
      <LI>
        <strong>New Orleans D/ST</strong> hosts Arizona (19.25). Mike LaFleur confirmed Monday that Carson Beck will make his second start of the season (Darren Urban). The Saints D/ST scored 18 against Tampa Bay. This is my pick if you want one claim for both games.
      </LI>
      <LI>
        <strong>Minnesota D/ST</strong> hosts Washington (17.25) on Saturday as a 7-point favorite. The Vikings D/ST scored 5 against Detroit, so this is about the opponent.
      </LI>
      <LI>
        <strong>Baltimore D/ST</strong> hosts Cleveland (19.25). Shedeur Sanders threw 2 interceptions and no TD on Sunday. The Ravens D/ST scored 13 against Pittsburgh.
      </LI>
      <LI>
        <strong>Chargers D/ST</strong> is at Miami (18.5), which has allowed the most fantasy points per game to defenses. I put the Chargers on the avoid list last week and they scored 12.
      </LI>
      <LI>
        <strong>Seattle D/ST</strong> hosts the Rams (18.5) on Christmas night. The Seahawks D/ST scored 7 at Philadelphia, and the Rams just put up 30.
      </LI>
      <LI>
        <strong>Jets D/ST</strong> hosts New England (19.5) and Tommy DeVito, with Drake Maye listed out. The Jets D/ST scored 11 against Arizona.
      </LI>
      <LI>
        <strong>Carolina D/ST</strong> is at Pittsburgh (19.75) for Will Howard&apos;s first start. The Panthers D/ST scored 4 in a 45-20 win.
      </LI>
    </UL>
    <P>
      <strong>Avoid:</strong> the Colts (face Cincinnati, 30.25), Cowboys (Jacksonville, 28.5), Giants (Detroit, 27.75), Broncos (Buffalo, 27.25), Titans (Las Vegas, 27), Packers (Chicago, 26.5), Chiefs (San Francisco, 25.25) and Cardinals (New Orleans, 25.25). Four more streams if the eight are gone: Tampa Bay at Atlanta (19.75), New England at the Jets (21), and Detroit and Philadelphia, who each face a 21.75.
    </P>
    <H3>One defense for two games</H3>
    <P>
      Next week you will bid against one person for a defense. Do it now instead. Each cell is the opponent and that offense&apos;s rank in fantasy points per game allowed to opposing D/STs through Week 15. 1 is the softest matchup.
    </P>
    <PlayoffRunway
      label="D/ST road to the final: Weeks 16 and 17 opponents, with each offense's rank in points allowed to defenses"
      weeks={RUNWAY_WEEKS}
      rows={DST_RUNWAY}
    />
    <P>
      New Orleans is the only one that is soft twice. If you would rather hold two, pair the Chargers now with the Jets for the final.
    </P>

    <H2>Kickers</H2>
    <P>
      Kicker ownership is in our snapshot. The play is a kicker on an offense that scores, and each of these five is on a team implied for 25 or more. Points are Week 14 then Week 15.
    </P>
    <Table aria-label="Week 16 kicker streamers">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Kicker</TH><TH scope="col">Team</TH><TH scope="col">Team total</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Evan McPherson</strong></TD><TD>CIN</TD><TD>30.25 at IND (Sat); 16 and 10</TD><TD>24.6%</TD></TR>
        <TR><TD>2</TD><TD><strong>Matt Gay</strong></TD><TD>LV</TD><TD>27 vs TEN; 14 and 14</TD><TD>21.7%</TD></TR>
        <TR><TD>3</TD><TD><strong>Charlie Smyth</strong></TD><TD>NO</TD><TD>25.25 vs ARI; 5 and 9</TD><TD>0.5%</TD></TR>
        <TR><TD>4</TD><TD><strong>Cairo Santos</strong></TD><TD>CHI</TD><TD>26.5 vs GB (Fri); 14 and 4</TD><TD>34.4%</TD></TR>
        <TR><TD>5</TD><TD><strong>Eddy Pineiro</strong></TD><TD>SF</TD><TD>25.25 at KC; 12 and 7</TD><TD>30.2%</TD></TR>
      </TBody>
    </Table>
    <P>
      Las Vegas and New Orleans both play in a dome this week, and Smyth is on almost every wire. Cam Little (JAX, 93.3%) has the highest team total among the popular names at 28.5. Andy Borregales (NE, 1.0%) has scored 17, 12 and 14 in his last three games, with New England implied for only 19.5.
    </P>

    <H2>IDP Waiver Board</H2>
    <P>
      Lines are Week 15 box scores from our database. IDP rostered percentages are not tracked, so I can&apos;t tell you who is sitting on your wire. Tackle volume is the currency at linebacker and safety. Pressure is the currency on the line. I left out the names your league already has, such as T.J. Watt and Myles Garrett.
    </P>
    <H3>Linebacker</H3>
    <Table aria-label="IDP linebackers">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 15</TH><TH scope="col">Wk 16</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Sonny Styles</strong></TD><TD>WSH</TD><TD><Tag kind="T" /></TD><TD>8 solo and 12 assisted tackles, 2 tackles for loss and a touchdown.</TD><TD>at MIN (Sat)</TD></TR>
        <TR><TD>2</TD><TD><strong>Jacob Rodriguez</strong></TD><TD>MIA</TD><TD><Tag kind="T" /></TD><TD>10 solo and 4 assisted tackles and 2 tackles for loss.</TD><TD>vs LAC</TD></TR>
        <TR><TD>3</TD><TD><strong>Josiah Trotter</strong></TD><TD>TB</TD><TD><Tag kind="T" /></TD><TD>9 solo and 5 assisted tackles and 2 tackles for loss.</TD><TD>at ATL</TD></TR>
        <TR><TD>4</TD><TD><strong>Devin White</strong></TD><TD>DET</TD><TD><Tag kind="both" /></TD><TD>6 solo and 4 assisted tackles, a sack, a tackle for loss and a pass defended.</TD><TD>vs NYG (Mon)</TD></TR>
        <TR><TD>5</TD><TD><strong>Jack Gibbens</strong></TD><TD>ARI</TD><TD><Tag kind="T" /></TD><TD>6 solo and 8 assisted tackles, a tackle for loss and a pass defended.</TD><TD>at NO</TD></TR>
        <TR><TD>6</TD><TD><strong>Derrick Barnes</strong></TD><TD>DET</TD><TD><Tag kind="BP" /></TD><TD>5 solo and 2 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>vs NYG (Mon)</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive line and edge</H3>
    <Table aria-label="IDP defensive line">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Week 15</TH><TH scope="col">Wk 16</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Chase Young</strong></TD><TD>DE</TD><TD>NO</TD><TD>1 solo and 1 assisted tackle, a sack, a tackle for loss, an interception, 2 passes defended and a forced fumble.</TD><TD>vs ARI</TD></TR>
        <TR><TD>2</TD><TD><strong>Byron Murphy II</strong></TD><TD>DT</TD><TD>SEA</TD><TD>3 solo and 4 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>vs LAR (Fri)</TD></TR>
        <TR><TD>3</TD><TD><strong>Lukas Van Ness</strong></TD><TD>DE</TD><TD>GB</TD><TD>2 solo and 2 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>at CHI (Fri)</TD></TR>
        <TR><TD>4</TD><TD><strong>Laiatu Latu</strong></TD><TD>DE</TD><TD>IND</TD><TD>4 solo and 2 assisted tackles, a sack, 2 tackles for loss and a pass defended.</TD><TD>vs CIN (Sat)</TD></TR>
        <TR><TD>5</TD><TD><strong>Jermaine Johnson II</strong></TD><TD>DE</TD><TD>TEN</TD><TD>4 solo and 2 assisted tackles, a sack and a tackle for loss.</TD><TD>at LV</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive back</H3>
    <Table aria-label="IDP defensive backs">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 15</TH><TH scope="col">Wk 16</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>DeMarcco Hellams</strong></TD><TD>S</TD><TD>ATL</TD><TD><Tag kind="both" /></TD><TD>5 solo and 3 assisted tackles, 2 interceptions, 2 passes defended and a forced fumble.</TD><TD>vs TB</TD></TR>
        <TR><TD>2</TD><TD><strong>Brian Branch</strong></TD><TD>S</TD><TD>DET</TD><TD><Tag kind="both" /></TD><TD>6 solo and 3 assisted tackles, a sack and a tackle for loss.</TD><TD>vs NYG (Mon)</TD></TR>
        <TR><TD>3</TD><TD><strong>Tykee Smith</strong></TD><TD>S</TD><TD>TB</TD><TD><Tag kind="both" /></TD><TD>4 solo and 4 assisted tackles, a sack and a tackle for loss.</TD><TD>at ATL</TD></TR>
        <TR><TD>4</TD><TD><strong>Jaquan Brisker</strong></TD><TD>S</TD><TD>PIT</TD><TD><Tag kind="both" /></TD><TD>4 solo and 3 assisted tackles, an interception, a tackle for loss and a pass defended.</TD><TD>vs CAR</TD></TR>
        <TR><TD>5</TD><TD><strong>D.J. Reed</strong></TD><TD>CB</TD><TD>DET</TD><TD><Tag kind="BP" /></TD><TD>3 solo and 1 assisted tackle, an interception, a touchdown, a tackle for loss and 2 passes defended.</TD><TD>vs NYG (Mon)</TD></TR>
        <TR><TD>6</TD><TD><strong>Jermod McCoy</strong></TD><TD>CB</TD><TD>LV</TD><TD><Tag kind="BP" /></TD><TD>4 solo and 1 assisted tackle, 2 interceptions and 2 passes defended.</TD><TD>vs TEN</TD></TR>
      </TBody>
    </Table>
    <P>
      Tackle-heavy scoring: bump the Tackles tags a tier. Big-play scoring: bump the Big play tags. If you are the favorite, take the three with a floor. Styles has scored 11, 14 and 24 in his last three games, Rodriguez 9, 12 and 14, and Tykee Smith 14.5, 11.5 and 10. Chase Young scored 18.5 on Sunday after 3 and 1, so he is an underdog&apos;s play.
    </P>

    <H2>The Injury Ledger</H2>
    <H3>Out or on IR</H3>
    <UL>
      <LI><strong>Drake Maye</strong> (NE QB): fibula, listed out. Tommy DeVito threw for 255 yards and 2 TDs against Kansas City.</LI>
      <LI><strong>Tyler Shough</strong> (NO QB): shoulder. Kellen Moore ruled him out Monday, his fourth straight missed game (Katherine Terrell). Rattler.</LI>
      <LI><strong>Mason Rudolph</strong> (PIT QB): hamstring, listed out. Mike McCarthy announced Monday that Will Howard will start.</LI>
      <LI><strong>Davante Adams</strong> (LAR WR): IR, hamstring. Sean McVay said Monday that his practice window opens this week and that the Rams are hopeful he can play Friday (Stu Jackson). <strong>Puka Nacua</strong> (LAR WR) and <strong>Terrance Ferguson</strong> (LAR TE): IR.</LI>
      <LI><strong>Jeremiyah Love</strong> (ARI RB): IR, ankle. Mike LaFleur said Monday that he is not guaranteed to be activated before his window closes Wednesday (Theo Mackie).</LI>
      <LI><strong>Tucker Kraft</strong> (GB TE): IR, knee. His season is over. Jonnu Smith caught 2 for 13.</LI>
      <LI><strong>David Montgomery</strong> (HOU RB): IR, foot. His season is over. <strong>Jadarian Price</strong> (SEA RB): IR, knee. Emanuel Wilson.</LI>
      <LI><strong>Kenny Gainwell</strong> (TB RB): IR, shoulder. <strong>TreVeyon Henderson</strong> (NE RB): IR, illness. <strong>Tyjae Spears</strong> (TEN RB): IR, knee. <strong>De&apos;Von Achane</strong> (MIA RB): IR, knee.</LI>
      <LI><strong>A.J. Brown</strong> (NE WR): IR, hamstring. <strong>Michael Wilson</strong> (ARI WR): IR, neck. <strong>Alec Pierce</strong> (IND WR): IR, heel. <strong>Terry McLaurin</strong> (WSH WR): IR, knee. <strong>Wan&apos;Dale Robinson</strong> (TEN WR): IR, ankle.</LI>
      <LI><strong>Lamar Jackson</strong> (BAL QB), <strong>Jalen Hurts</strong> (PHI QB), <strong>Jaxson Dart</strong> (NYG QB), <strong>Deshaun Watson</strong> (CLE QB) and <strong>Michael Penix Jr.</strong> (ATL QB): IR.</LI>
    </UL>
    <H3>Doubtful, questionable and day-to-day</H3>
    <UL>
      <LI><strong>Zach Charbonnet</strong> (SEA RB): questionable. Our database lists a knee, and ESPN reports he left Saturday&apos;s game to be evaluated for a concussion. Seattle plays Friday. Emanuel Wilson.</LI>
      <LI><strong>Chase Brown</strong> (CIN RB): left ankle, questionable. Cincinnati plays Saturday. Perine.</LI>
      <LI><strong>Bijan Robinson</strong> (ATL RB): knee, questionable. Kevin Stefanski said Monday that &quot;there is nothing structurally wrong, nothing torn&quot; and called him day-to-day (Tori McElhaney). Brian Robinson Jr.</LI>
      <LI><strong>Drake London</strong> (ATL WR): concussion protocol, questionable (Jeremy Fowler). Dotson.</LI>
      <LI><strong>Saquon Barkley</strong> (PHI RB): neck, questionable. He did not take part in Monday&apos;s walkthrough, and Philadelphia plays Thursday. <strong>Will Shipley</strong> (PHI RB): oblique, questionable. Bigsby.</LI>
      <LI><strong>DeVonta Smith</strong> (PHI WR): glute, questionable, limited Monday. <strong>Dallas Goedert</strong> (PHI TE): questionable. <strong>Joe Milton</strong> (PHI QB): ankle, doubtful.</LI>
      <LI><strong>Amon-Ra St. Brown</strong> (DET WR): ribs, questionable. Ian Rapoport reports &quot;there&apos;s even a chance&quot; he plays Monday night. Have a Monday pivot or do not wait.</LI>
      <LI><strong>Sione Vaki</strong> (DET RB): cleared concussion protocol, Dan Campbell said Tuesday (Dave Birkett). <strong>Isiah Pacheco</strong> (DET RB): ankle, questionable. Both missed Sunday, and Jahmyr Gibbs ran 26 times for 133 yards and 2 TDs.</LI>
      <LI><strong>Trevor Lawrence</strong> (JAX QB): concussion, questionable. He missed Sunday. Quinn Ewers scored 1.9, and I am not starting him.</LI>
      <LI><strong>Bucky Irving</strong> (TB RB): questionable, and ESPN lists the reason as ankle and personal. The Buccaneers ruled him out on Friday and called his &quot;safety and well-being&quot; a priority. Sean Tucker is the back to roster behind him.</LI>
      <LI><strong>Josh Jacobs</strong> (GB RB): illness, questionable. He played Sunday, and Green Bay plays Friday. Chris Brooks.</LI>
      <LI><strong>Carnell Tate</strong> (TEN WR): low-grade ankle sprain, questionable, week-to-week (Adam Schefter). Ayomanor.</LI>
      <LI><strong>Quinshon Judkins</strong> (CLE RB): concussion, questionable, and he has missed two straight games. Raheim Sanders and Dylan Sampson.</LI>
      <LI><strong>Mike Evans</strong> (SF WR): Achilles, questionable. <strong>Deebo Samuel Sr.</strong> (SF WR): shoulder, questionable. Both left Thursday&apos;s game early.</LI>
      <LI><strong>Darren Waller</strong> (CAR TE): knee, questionable, and he has missed two straight. Tremble.</LI>
      <LI><strong>Ollie Gordon II</strong> (MIA RB): ankle, questionable, inactive two straight games. <strong>Jaylen Wright</strong> (MIA RB): shoulder, questionable, day-to-day (Travis Wingfield).</LI>
      <LI><strong>Colston Loveland</strong> (CHI TE): knee, questionable, with a chance to play Friday (Cameron Wolfe). <strong>Jake Ferguson</strong> (DAL TE): questionable. He has missed five straight.</LI>
      <LI><strong>Tank Dell</strong> (HOU WR): abdomen, questionable. <strong>Xavier Hutchinson</strong> (HOU WR): hip, questionable. Both were limited Monday, and Houston plays Thursday. Harrison.</LI>
      <LI><strong>Treylon Burks</strong> (WSH WR): quadriceps, doubtful. <strong>Kimani Vidal</strong> (LAC RB): doubtful. <strong>Chris Boswell</strong> (PIT K): questionable.</LI>
    </UL>

    <H2>Receipts: Grading Week 15</H2>
    <P>
      Last week&apos;s board, graded in half-PPR points from our database. Eight of the 18 scored 13 or more, up from five the week before, and most of them were cheap.
    </P>
    <Table aria-label="Week 15 board hits">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 15 bid</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Justin Herbert</strong></TD><TD>22.4</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Pat Bryant</strong></TD><TD>17.9</TD><TD>4&ndash;7%</TD></TR>
        <TR><TD><strong>Harrison Wallace III</strong></TD><TD>16.9</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Sam Darnold</strong></TD><TD>16.7</TD><TD>6&ndash;10%</TD></TR>
        <TR><TD><strong>Anthony Richardson Sr.</strong></TD><TD>16.4</TD><TD>10&ndash;15%</TD></TR>
        <TR><TD><strong>Tommy Tremble</strong></TD><TD>14.0</TD><TD>3&ndash;5%</TD></TR>
        <TR><TD><strong>Gunnar Helm</strong></TD><TD>13.6</TD><TD>1&ndash;3%</TD></TR>
        <TR><TD><strong>Spencer Rattler</strong></TD><TD>13.3</TD><TD>3&ndash;5%</TD></TR>
      </TBody>
    </Table>
    <P>
      Herbert threw for 291 yards and 2 TDs. Bryant caught 7 for 84 and a TD, and Wallace caught 5 for 84 and a TD. Helm cost 1&ndash;3% and beat every other tight end on my board except Tremble. Now the ten that did not pay.
    </P>
    <Table aria-label="Week 15 board misses and pushes">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 15 bid</TH><TH scope="col">What happened</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Raheim Sanders</strong></TD><TD>11.2</TD><TD>6&ndash;10%</TD><TD>A push: 11 carries for 28 and a TD.</TD></TR>
        <TR><TD><strong>Quentin Johnston</strong></TD><TD>9.2</TD><TD>2&ndash;4%</TD><TD>6 for 62 on 9 targets.</TD></TR>
        <TR><TD><strong>Juwan Johnson</strong></TD><TD>8.5</TD><TD>2&ndash;4%</TD><TD>6 for 55 on 10 targets.</TD></TR>
        <TR><TD><strong>Shedeur Sanders</strong></TD><TD>4.5</TD><TD>3&ndash;5%</TD><TD>208 yards and 2 interceptions.</TD></TR>
        <TR><TD><strong>Xavier Hutchinson</strong></TD><TD>4.4</TD><TD>3&ndash;5%</TD><TD>4 for 24 on 6 targets.</TD></TR>
        <TR><TD><strong>Cade Otton</strong></TD><TD>4.2</TD><TD>3&ndash;5%</TD><TD>2 for 32 on 2 targets.</TD></TR>
        <TR><TD><strong>Baker Mayfield</strong></TD><TD>3.9</TD><TD>5&ndash;8%</TD><TD>167 yards and 2 interceptions.</TD></TR>
        <TR><TD><strong>Ted Hurst III</strong></TD><TD>2.4</TD><TD>5&ndash;8%</TD><TD>3 for 29 on 6 targets.</TD></TR>
        <TR><TD><strong>Kaytron Allen</strong></TD><TD>0.7</TD><TD>2&ndash;4%</TD><TD>5 carries for 7.</TD></TR>
        <TR><TD><strong>Isiah Pacheco</strong></TD><TD>-</TD><TD>8&ndash;12%</TD><TD>No stat line. He was out with an ankle injury, and Gibbs played.</TD></TR>
      </TBody>
    </Table>
    <P>
      Also on the record: I told you to sit Fernando Mendoza against Denver, and he scored 28.0. That is the worst call of the week, and he is second on the board because of it. I told you to cut Joe Milton, Tommy DeVito and Mason Rudolph, and they scored 22.8, 16.4 and 16.3. The defenses split: the eight streams averaged 9.3 points and the eight avoids averaged 1.9. Green Bay (15), Pittsburgh (13) and Washington (11) paid, Seattle and Kansas City scored 7 each, and the Chargers scored 12 from the avoid list. The four extra streams scored 16, 13, 11 and 7. The five kickers scored 31 between them, after 53 the week before. Five of the six touchdown traps scored 2.0 or less or had no stat line, and Cooper Kupp scored 13.6. The cuts were better. None of the others I told you to drop scored more than 5.3.
    </P>
    <H3>The lesson</H3>
    <P>
      The Big Three scored 27.6 combined, and Pacheco was the reason. I paid 8&ndash;12% for Jahmyr Gibbs to sit. Gibbs played, and Pacheco was out with an ankle injury anyway. The name I should have had was Sean Tucker, who was not in the column at all. Bucky Irving missed Sunday, Tucker scored 21.3, and he is at 71.5% rostered now. That is why the Insurance Desk comes with instructions this week. A backup is worth more on Tuesday than he is on Sunday afternoon.
    </P>
    <H3>Where the market went</H3>
    <UL>
      <LI><strong>Anthony Richardson Sr.</strong>: 11.7% to 54.9%, and he scored 16.4.</LI>
      <LI><strong>Raheim Sanders</strong>: 4.5% to 37.5%, on 11.2.</LI>
      <LI><strong>Cade Otton</strong>: 27.9% to 50.7%, on 4.2. That is a chase.</LI>
      <LI><strong>Tommy Tremble</strong>: 2.2% to 22.6%, and he scored 14.0.</LI>
      <LI><strong>Pat Bryant</strong>: 42.7% to 60.9%, and he scored 17.9.</LI>
      <LI><strong>Ted Hurst III</strong>: 3.4% to 17.6%, on 2.4.</LI>
      <LI><strong>Fernando Mendoza</strong>: 47.6% to 36.7%, and he scored 28.0. The market sold the week he broke out, and I told you to bench him.</LI>
      <LI><strong>Sione Vaki</strong>: 56.3% to 22.4%. No stat line.</LI>
    </UL>

    <H2>The Darkness Doctrine</H2>
    <P>
      Semifinal rules. There are five, and all of them assume you know who you are playing.
    </P>
    <H3>Rule 1: Scout one team</H3>
    <P>
      You have one opponent this week, so read that roster before you read this board. If it has Charbonnet, Chase Brown or Bijan Robinson on it, then Wilson, Perine or Brian Robinson Jr. is worth more to you than the bid I printed, because the claim takes a starter away from the other side too.
    </P>
    <H3>Rule 2: Know which side of the spread you are on</H3>
    <P>
      If you are favored, start floors. If you are not, start ceilings. The chart above sorts twelve names that way. The mistake is mixing them: an underdog who starts three safe players loses safely.
    </P>
    <H3>Rule 3: The flex is for Sunday</H3>
    <P>
      Six games lock before Sunday. A Thursday player in your flex means a Sunday injury at running back can only be replaced by a running back. Thursday, Friday and Saturday names go in their own slots.
    </P>
    <H3>Rule 4: Two runs, one budget</H3>
    <P>
      There are two waiver runs left. Keep a few dollars for a kicker, a defense or a late injury before the final, and spend the rest now. A budget that is 40% full in Week 17 belongs to someone who is watching.
    </P>
    <H3>Rule 5: Do not bench the players who got you here</H3>
    <P>
      One good box score does not outrank a season. This week&apos;s traps: John Metchie III (CAR WR, 0.1% rostered, 3 for 83 and a TD on 4 targets), Zachariah Branch (ATL WR, 1.0%, 3 for 81 and a TD on 4 targets), Tre Tucker (LV WR, 37.2%, 2 for 10 and a TD) and Mason Taylor (NYJ TE, 3.6%, 3 for 47 and a TD). Estime belongs near this list too, with 2 TDs on 5 carries. He is on the board because of the next two matchups, and he is 4&ndash;7% and not 10%.
    </P>
    <Quote>
      Scout one team. Keep the flex open. Spend it before Thursday.
    </Quote>

    <H2>Who to Cut</H2>
    <P>
      Nobody on your bench is helping you in March. Every spot should be a handcuff, a second defense, a starter for the final, or a player you do not want your opponent to have. These are the easiest drops.
    </P>
    <UL>
      <LI><strong>Tucker Kraft</strong> (56.3%) and <strong>David Montgomery</strong> (51.1%): their seasons are over. <strong>Jadarian Price</strong> (37.3%) and <strong>Michael Wilson</strong> (29.8%): on IR.</LI>
      <LI><strong>Denzel Boston</strong>: 1 for 16 on 5 targets, at 64.7%. <strong>Chig Okonkwo</strong>: 1 for 9, at 58.6%. <strong>Courtland Sutton</strong>: 1 for 26 on his only target, at 52.0%.</LI>
      <LI><strong>Rico Dowdle</strong>: 38 rushing yards, at 55.1%. <strong>Alvin Kamara</strong>: 4 carries for 6 yards, at 36.2%. <strong>Rachaad White</strong>: 4.4 points, at 38.7%.</LI>
      <LI><strong>Xavier Worthy</strong>: 1 for 10, at 47.8%. <strong>Brian Thomas Jr.</strong>: no catch on 2 targets, at 30.3%. <strong>Chris Godwin Jr.</strong>: no catch, at 32.8%. <strong>Malachi Fields</strong>: 1 for 5, at 33.1%.</LI>
      <LI><strong>Mark Andrews</strong>: 3 for 23, at 44.0%. <strong>Mike Gesicki</strong>: no catch, at 31.1%. <strong>Tyler Shough</strong>: ruled out, at 30.5%. <strong>Joe Milton</strong>: doubtful, at 28.1%.</LI>
      <LI><strong>Hold</strong> Davante Adams. His practice window opens this week, and the Rams are at Tampa Bay in the final.</LI>
      <LI><strong>Hold</strong> Trevor Lawrence and Quinshon Judkins, even if you cannot use them this week. Both are listed questionable and could be your starter in the final.</LI>
      <LI><strong>Hold</strong> Cam Ward and Anthony Richardson Sr. in superflex. Do not drop either one to make room for a kicker.</LI>
    </UL>

    <H2>The Week 16 Bid Sheet</H2>
    <P>Set your claims in this order.</P>
    <OL>
      <LI><strong>Emanuel Wilson</strong> at 12&ndash;18%, and first on your list if you or your opponent roster Charbonnet.</LI>
      <LI><strong>Fernando Mendoza</strong> at 10&ndash;15% in superflex (3&ndash;5% in 1QB).</LI>
      <LI><strong>Samaje Perine</strong> at 8&ndash;12%, and first on your list if you roster Chase Brown.</LI>
      <LI><strong>Marvin Harrison Jr.</strong> at 6&ndash;10%. He plays Thursday.</LI>
      <LI>Superflex: <strong>Anthony Richardson Sr.</strong> at 6&ndash;10%, then <strong>Spencer Rattler</strong> at 3&ndash;5% and <strong>Justin Herbert</strong> at 2&ndash;4% ($1 each in 1QB).</LI>
      <LI><strong>Tank Bigsby</strong> and <strong>Harrison Wallace III</strong> at 5&ndash;8%. Bigsby only if you can drop him before Thursday&apos;s kickoff.</LI>
      <LI><strong>Brian Robinson Jr.</strong>, <strong>Audric Estime</strong> and <strong>Justice Hill</strong> at 4&ndash;7%.</LI>
      <LI><strong>Juwan Johnson</strong>, <strong>Tommy Tremble</strong> and <strong>Elic Ayomanor</strong> at 3&ndash;5%, <strong>Jahan Dotson</strong> and <strong>Gunnar Helm</strong> at 2&ndash;4%, and <strong>Tyrone Tracy Jr.</strong> at 1&ndash;3%.</LI>
      <LI><strong>New Orleans D/ST</strong> for a dollar or two, for both games, and a dollar on the back behind your own starter from the Insurance Desk.</LI>
    </OL>
    <P>
      Injury statuses are as of Tuesday. Charbonnet, Chase Brown, Barkley and Bijan Robinson decide four of these bids before kickoff, and the first kickoff is Thursday night. Win this one and I will see you for the final. Merry Christmas. Andy Darkness is a pen name and has no rooting interest, allegedly.
    </P>
  </>
);

export default Body;
