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

// Body only: the frontmatter lives in week14-start-sit-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the board, cards and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.
//
// Reading key (also printed in the article): FPA rank: 1 = most points allowed (good matchup for the
// opposing position), 32 = fewest (tough). Weeks 1 to 13. Times are Eastern. Verdicts come from docs/editorial/week14-rulings.md.

function HeroBanner() {
  // Rain: 44 streaks on a fixed formula, so the sky draws the same on every render.
  const drops = Array.from({ length: 44 }, (_, i) => i);
  // Lamps left to right: verdict colour, label and halo gradient id.
  const lamps = [
    { x: 310, color: '#3ddc97', label: 'START', halo: 'wk14ss-halo-start' },
    { x: 400, color: '#7eaaff', label: 'FLEX', halo: 'wk14ss-halo-flex' },
    { x: 490, color: '#ff6b6b', label: 'SIT', halo: 'wk14ss-halo-sit' },
  ];
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk14ss-hero-title wk14ss-hero-desc"
    >
      <title id="wk14ss-hero-title">Week 14 Start/Sit: The Darkness Report</title>
      <desc id="wk14ss-hero-desc">
        A rainy December night over wet turf, with diagonal rain falling across the whole picture. A steel
        gantry crosses the top with three signal lamps hanging from it: green on the left, blue in the middle
        and red on the right, each labeled START, FLEX or SIT and reflected on the wet turf below. The headline
        Week 14 Start/Sit sits in a dark panel across the bottom.
      </desc>
      <defs>
        <linearGradient id="wk14ss-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05070d" />
          <stop offset="1" stopColor="#0f1830" />
        </linearGradient>
        <linearGradient id="wk14ss-turf" x1="0" y1="0" x2="0" y2="1">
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
      <rect width="800" height="300" fill="url(#wk14ss-sky)" />
      <rect x="0" y="196" width="800" height="104" fill="url(#wk14ss-turf)" />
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
        WEEK 14 START/SIT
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
        WEEK 14 | THURSDAY TO MONDAY | 15 GAMES
      </text>
    </Box>
  );
}

// Generated from docs/editorial/week14-rulings.md and the week's dump. Games are in kickoff order.
// Game call items are [name, position, why, rank, flag]. flag is a Darkness Ruling id (C4).
// Injury board rows are [name, position, team, status, pivot, tone, ruling].
// D/ST rows are [d/st, opponent, opp implied, verdict, why].
const GAMES = [
  {
    id: 'min-ne',
    slot: 'thu',
    title: 'Vikings at Patriots',
    kick: 'Thu 8:15p',
    when: 'Thursday Night · 8:15p ET',
    away: 'MIN',
    home: 'NE',
    awayPts: 22,
    homePts: 17.5,
    line: 'MIN -4.5',
    total: 39.5,
    weather: '38F, wind 2, partly cloudy',
    rain: false,
    read: 'Minnesota is a 4.5-point favorite over New England in a 39.5 total, implied for 22, and New England for 17.5. Kirk Cousins (QB11) is a start with 21.7 last week, and New England allows the 15th-most QB points. Justin Jefferson (WR2) is a start with 19 targets for 40.9 last week, and New England allows the 3rd-most WR points. T.J. Hockenson (TE6) is a start with 11.5, 18.3 and 10.8 the last three, though New England allows the 2nd-fewest TE points. The Minnesota Vikings (DST3) defense is a start at 12.2 a game. Aaron Jones Sr. (RB19) is a flex with 12.5, 11.3, 14.0 and 16.8 his last four, though on 42% of the snaps last week. Rhamondre Stevenson (RB14) is a flex with 15.6 last week, though Minnesota allows the 6th-fewest RB points. Tommy DeVito is a sit. He is the starter Thursday with Drake Maye ruled out, but Minnesota allows the fewest QB points. Drake Maye is out. He is ruled out for Thursday (fibula), and the engine still projects 16.2. A.J. Brown is out, on IR (hamstring), and the engine still projects 8.6.',
    fpa: 'MIN offense vs NE D: QB 15, RB 16, WR 3, TE 31 · NE offense vs MIN D: QB 32, RB 27, WR 30, TE 27',
    start: [
      ['Kirk Cousins', 'QB', '21.7 last week with 19 targets to Justin Jefferson; Minnesota is implied for 22.0 as a 4.5-point favorite Thursday, and New England allows the 15th-most QB points; QB11.', 'QB11', 'C11'],
      ['Justin Jefferson', 'WR', '19 targets for 40.9 last week, 33% target share; New England allows the 3rd-most WR points.', 'WR2', 'C73'],
      ['T.J. Hockenson', 'TE', '11.5, 18.3 and 10.8 the last three; Minnesota is implied for 22.0, though New England allows the 2nd-fewest TE points.', 'TE6', 'C132'],
      ['Minnesota Vikings', 'DEF', '12.2 a game; New England is implied for 17.5 with Tommy DeVito at quarterback and Drake Maye ruled out.', 'DST3', 'C158'],
    ],
    flex: [
      ['Rhamondre Stevenson', 'RB', '17 carries and 5 targets on 84% of the snaps for 15.6 last week after 42.0, though Minnesota allows the 6th-fewest RB points and New England is implied for 17.5.', 'RB14', 'C52'],
      ['Aaron Jones Sr.', 'RB', '12.5, 11.3, 14.0 and 16.8 his last four, though on 42% of the snaps last week.', 'RB19', 'C57'],
    ],
    watch: [],
    sit: [
      ['Tommy DeVito', 'QB', 'The starter Thursday with Drake Maye ruled out; 21.7 last week, but Minnesota allows the fewest QB points and New England is implied for 17.5.', null, 'C26'],
      ['Drake Maye', 'QB', 'OUT. Ruled out for Thursday (fibula); the engine still projects 16.2.', null, 'C34'],
      ['Jordan Mason', 'RB', '14 carries on 46% of the snaps for 11.5 last week, but 7.8 a game on 1.3 targets.', null, 'C57'],
      ['Jordan Addison', 'WR', '5 targets on 41% of the snaps last week in his first game since Week 9; full practice with no game status.', null, 'C108'],
      ['Mack Hollins', 'WR', '5 targets on 69% of the snaps last week; Minnesota allows the 3rd-fewest WR points, and New England is implied for 17.5.', null, 'C109'],
      ['A.J. Brown', 'WR', 'OUT. On IR (hamstring); the engine still projects 8.6.', null, 'C125'],
      ['Hunter Henry', 'TE', '2 targets last week, and Minnesota allows the 6th-fewest TE points.', null, 'C143'],
    ],
    also: null,
  },
  {
    id: 'atl-cle',
    slot: 'one',
    title: 'Falcons at Browns',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'ATL',
    home: 'CLE',
    awayPts: 16.25,
    homePts: 19.25,
    line: 'CLE -3',
    total: 35.5,
    weather: '49F, wind 14, 80% light rain',
    rain: true,
    read: 'Cleveland is a 3-point favorite over Atlanta in a 35.5 total, implied for 19.25, and Atlanta for 16.25. The forecast shows 80% light rain at 49F. Bijan Robinson (RB6) is a start with 19.9 a game, though Atlanta is implied for 16.25 and Cleveland allows the 8th-fewest RB points. Drake London (WR6) is a start with 11 targets for 22.8 last week, though Cleveland allows the 11th-fewest WR points. Kyle Pitts Sr. (TE11) is a start with 5 or 6 targets in each of his last four games, though 7.6 a game and limited Wednesday (foot). Cleveland allows the 12th-most TE points. Quinshon Judkins (RB21) is a flex if active. He did not practice Wednesday (concussion). KC Concepcion (WR24) is a flex with 17.4 on 88% of the snaps last week, though on 3 targets. Harold Fannin Jr. (TE5) is a start if active. He did not practice Wednesday (groin). The Cleveland Browns (DST4) defense is a start with 9, 7, 11 and 13 the last four. Michael Penix Jr. is out, placed on IR Wednesday (shoulder). Deshaun Watson is out, on IR after knee surgery Monday.',
    fpa: 'ATL offense vs CLE D: QB 25, RB 25, WR 22, TE 12 · CLE offense vs ATL D: QB 11, RB 4, WR 9, TE 17',
    start: [
      ['Bijan Robinson', 'RB', '15 carries and 11 targets on 86% of the snaps last week, 19.9 a game, though Atlanta is implied for 16.25 and Cleveland allows the 8th-fewest RB points.', 'RB6', 'C44'],
      ['Drake London', 'WR', '11 targets for 22.8 last week, 29% target share, though Cleveland allows the 11th-fewest WR points and Atlanta is implied for 16.25.', 'WR6', 'C77'],
      ['Kyle Pitts Sr.', 'TE', 'Cleveland allows the 12th-most TE points; 5 or 6 targets in each of his last four games, though 7.6 a game, and limited Wednesday (foot); TE11.', 'TE11', 'C137'],
      ['Cleveland Browns', 'DEF', '9, 7, 11 and 13 the last four; Atlanta is implied for 16.25 with Andy Dalton first on the depth chart, in a 35.5 total, the lowest on the slate.', 'DST4', 'C159'],
    ],
    flex: [
      ['KC Concepcion', 'WR', '17.4 on 88% of the snaps last week, though on 3 targets; Atlanta allows the 9th-most WR points, and he was limited Wednesday (hamstring).', 'WR24', 'C95'],
    ],
    watch: [
      ['Quinshon Judkins', 'RB', 'FLEX if active. Did not practice Wednesday (concussion); 12 carries and 3 targets on 63% of the snaps last week, and Atlanta allows the 4th-most RB points.', 'RB21', 'C59'],
      ['Harold Fannin Jr.', 'TE', 'START if active. Did not practice Wednesday (groin); 9 targets on 82% of the snaps for 11.1 last week, 11.7 a game.', 'TE5', 'C131'],
    ],
    sit: [
      ['Shedeur Sanders', 'QB', '22.7 and 21.9 on 10 and 11 carries in his two starts, with Deshaun Watson on IR, but Cleveland is implied for 19.25 in a 35.5 total, the lowest on the slate.', null, 'C16'],
      ['Andy Dalton', 'QB', 'The starter, his coach said, with Michael Penix Jr. on IR; 10.4 on 95% of the snaps last week, and Atlanta is implied for 16.25.', null, 'C29'],
      ['Deshaun Watson', 'QB', 'OUT. On IR after knee surgery Monday; the engine still projects 17.0.', null, 'C32'],
      ['Michael Penix Jr.', 'QB', 'OUT. Placed on IR Wednesday (shoulder); the engine still projects 9.9.', null, 'C38'],
      ['Dylan Sampson', 'RB', '4 carries and 2 targets on 32% of the snaps last week; a flex only if Judkins sits.', null, 'C59'],
      ['Jerry Jeudy', 'WR', '2 targets on 60% of the snaps last week; limited Wednesday (hip).', null, 'C115'],
      ['Denzel Boston', 'WR', '1 target on 46% of the snaps last week; limited Wednesday (quadriceps).', null, 'C115'],
      ['Blake Whiteheart', 'TE', 'No targets on 46% of the snaps last week; no start even if Fannin sits.', null, 'C131'],
    ],
    also: null,
  },
  {
    id: 'chi-mia',
    slot: 'one',
    title: 'Bears at Dolphins',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'CHI',
    home: 'MIA',
    awayPts: 28,
    homePts: 12.5,
    line: 'CHI -15.5',
    total: 40.5,
    weather: '80F, wind 18, 33% showers and thunderstorms',
    rain: false,
    read: 'Chicago is a 15.5-point favorite over Miami in a 40.5 total, implied for 28, and Miami for 12.5. The forecast shows 80F, 18 mph wind and 33% showers and thunderstorms. Caleb Williams (QB5) is a start with 25.3 and 21.2 the last two, though 18 mph wind is forecast in Miami. D\'Andre Swift (RB15) is a flex with Miami allowing the 8th-most RB points, though he was limited Wednesday (knee) and had 12 carries on 47% of the snaps for 3.5 last week. Rome Odunze (WR11) is a start with 26.7 and 29.9 the last two, though Miami allows the 7th-fewest WR points. Luther Burden III (WR28) is a flex with 13.0 a game, though 6 targets on 52% of the snaps last week. The Chicago Bears (DST1) defense is a start, and Miami is implied for 12.5. Colston Loveland is out. He is listed as out in our data and did not practice Wednesday (knee). Malik Willis is out, still on IR, though he returned to limited practice Wednesday (groin). De\'Von Achane is out, on IR (knee). Malik Washington is out, on IR (knee).',
    fpa: 'CHI offense vs MIA D: QB 17, RB 8, WR 26, TE 8 · MIA offense vs CHI D: QB 16, RB 14, WR 24, TE 26',
    start: [
      ['Caleb Williams', 'QB', '25.3 and 21.2 the last two; Chicago is implied for 28.0 as a 15.5-point favorite, though 18 mph wind is forecast in Miami.', 'QB5', 'C5'],
      ['Rome Odunze', 'WR', '26.7 and 29.9 the last two; Chicago is implied for 28.0, though Miami allows the 7th-fewest WR points and 18 mph wind is forecast.', 'WR11', 'C82'],
      ['Chicago Bears', 'DEF', 'Miami is implied for 12.5, the lowest on the slate, as a 15.5-point underdog, with Malik Willis still on IR; 18 last week.', 'DST1', 'C156'],
    ],
    flex: [
      ['D\'Andre Swift', 'RB', 'Limited Wednesday (knee); Chicago is implied for 28.0 and Miami allows the 8th-most RB points, though 12 carries on 47% of the snaps for 3.5 last week.', 'RB15', 'C53'],
      ['Luther Burden III', 'WR', 'Chicago is implied for 28.0; 13.0 a game, though 6 targets on 52% of the snaps last week.', 'WR28', 'C99'],
    ],
    watch: [],
    sit: [
      ['Kyle McCord', 'QB', '10.8 last week, 9.1 a game in four starts with Malik Willis on IR; Miami is implied for 12.5, the lowest on the slate.', null, 'C28'],
      ['Malik Willis', 'QB', 'OUT. Still on IR, though he returned to limited practice Wednesday (groin); the engine still projects 14.7.', null, 'C35'],
      ['Kyle Monangai', 'RB', '12 carries on 38% of the snaps last week; behind Swift.', null, 'C53'],
      ['Ollie Gordon II', 'RB', 'Did not practice Wednesday (ankle) after 7 carries on 34% of the snaps last week; Miami is implied for 12.5.', null, 'C68'],
      ['De\'Von Achane', 'RB', 'OUT. On IR (knee); the engine still projects 13.5.', null, 'C69'],
      ['Caleb Douglas', 'WR', '6 targets for 11.0 last week, but Miami is implied for 12.5 and Chicago allows the 9th-fewest WR points.', null, 'C107'],
      ['Malik Washington', 'WR', 'OUT. On IR (knee); the engine still projects 8.3.', null, 'C126'],
      ['Greg Dulcich', 'TE', '2 targets for 4.0 last week; Miami is implied for 12.5.', null, 'C147'],
      ['Colston Loveland', 'TE', 'OUT. Listed as out in our data and did not practice Wednesday (knee); the engine still projects 9.9.', null, 'C155'],
    ],
    also: 'Jacob Rodriguez is on the IDP board.',
  },
  {
    id: 'den-nyj',
    slot: 'one',
    title: 'Broncos at Jets',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'DEN',
    home: 'NYJ',
    awayPts: 22.75,
    homePts: 19.75,
    line: 'DEN -3',
    total: 42.5,
    weather: '53F, wind 7, sunny',
    rain: false,
    read: 'Denver is a 3-point favorite over the Jets in a 42.5 total, implied for 22.75, and the Jets for 19.75. Jonah Coleman (RB9) is a start with 18 carries on 55% of the snaps for 16.3 last week, and the Jets allow the 9th-most RB points. The Denver Broncos (DST5) defense is a start with 13, 9 and 15 the last three. Garrett Wilson (WR19) is a flex with a 28% target share and 13.4 a game, though 5 targets in each of his last two games and Denver allows the 6th-fewest WR points. Bo Nix is a sit. He had 22.4 last week, but 11.5 and 1.5 the two games before. Geno Smith is a sit, with 13.5 in Week 12, before the bye. Breece Hall (RB25) is a sit, with 2.3 in Week 12, before the bye.',
    fpa: 'DEN offense vs NYJ D: QB 12, RB 9, WR 28, TE 13 · NYJ offense vs DEN D: QB 20, RB 13, WR 27, TE 4',
    start: [
      ['Jonah Coleman', 'RB', '18 carries on 55% of the snaps for 16.3 last week, 34.9 and 15.2 the two games before; the Jets allow the 9th-most RB points.', 'RB9', 'C47'],
      ['Denver Broncos', 'DEF', '13, 9 and 15 the last three; the Jets are implied for 19.75.', 'DST5', 'C160'],
    ],
    flex: [
      ['Garrett Wilson', 'WR', '28% target share and 13.4 a game, though 5 targets in each of his last two games and Denver allows the 6th-fewest WR points.', 'WR19', 'C90'],
    ],
    watch: [],
    sit: [
      ['Bo Nix', 'QB', '22.4 last week, but 11.5 and 1.5 the two games before, 13.8 a game.', null, 'C17'],
      ['Geno Smith', 'QB', '13.5 in Week 12, before the bye, 14.1 a game; the Jets are implied for 19.75.', null, 'C23'],
      ['RJ Harvey', 'RB', '4 carries and 5 targets on 25% of the snaps for 17.6 last week, his first game since Week 7.', null, 'C47'],
      ['Breece Hall', 'RB', '11 carries on 35% of the snaps for 2.3 in Week 12, before the bye, when Braelon Allen played 61%; RB25.', 'RB25', 'C63'],
      ['Braelon Allen', 'RB', '13 carries on 61% of the snaps in Week 12, but for 8.4.', null, 'C63'],
      ['Omar Cooper Jr.', 'WR', 'Full practice Wednesday (ankle) but has not played since Week 9.', null, 'C90'],
      ['Adonai Mitchell', 'WR', '15.5 in Week 12, but on 4 targets and 65% of the snaps.', null, 'C90'],
      ['Pat Bryant', 'WR', '31.5 on 8 targets last week, but on 61% of the snaps, and the Jets allow the 5th-fewest WR points; WR31.', 'WR31', 'C102'],
      ['Jaylen Waddle', 'WR', '5 targets on 43% of the snaps last week.', null, 'C102'],
      ['Mason Taylor', 'TE', 'Denver allows the 4th-most TE points, but 3 targets in Week 12 and 7.2 a game.', null, 'C146'],
      ['Evan Engram', 'TE', 'No targets last week.', null, 'C150'],
    ],
    also: 'Alex Singleton and David Bailey are on the IDP board.',
  },
  {
    id: 'hou-was',
    slot: 'one',
    title: 'Texans at Commanders',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'HOU',
    home: 'WAS',
    awayPts: 23.75,
    homePts: 20.75,
    line: 'HOU -3',
    total: 44.5,
    weather: '55F, wind 9, sunny',
    rain: false,
    read: 'Houston is a 3-point favorite over Washington in a 44.5 total, implied for 23.75, and Washington for 20.75. C.J. Stroud (QB6) is a start with 20.1 a game, and Washington allows the 8th-most QB points, though 11.8 last week. Nico Collins (WR8) is a start with 7 targets on 83% of the snaps last week, though for 4.5, and Washington allows the 14th-most WR points. Dalton Schultz (TE10) is a start, and Washington allows the 2nd-most TE points, though 2 targets for 1.5 last week. Jacory Croskey-Merritt (RB22) is a flex with 14 carries on 57% of the snaps for 11.9 last week, though Houston allows the 10th-fewest RB points. Stefon Diggs (WR18) is a flex, and Houston allows the 7th-most WR points. David Montgomery is out, placed on IR Wednesday (foot). Terry McLaurin is out, on IR after surgery on a torn patellar tendon. Antonio Williams is out. His coach said he will not play Sunday (knee). Jayden Daniels (QB14) is a sit, limited Wednesday (ankle), though his coach expects full practices Thursday and Friday.',
    fpa: 'HOU offense vs WAS D: QB 8, RB 24, WR 14, TE 2 · WAS offense vs HOU D: QB 19, RB 23, WR 7, TE 24',
    start: [
      ['C.J. Stroud', 'QB', '20.1 a game and Washington allows the 8th-most QB points; Houston is implied for 23.75, though 11.8 last week.', 'QB6', 'C6'],
      ['Nico Collins', 'WR', 'Washington allows the 14th-most WR points and Houston is implied for 23.75; 7 targets on 83% of the snaps last week, though for 4.5.', 'WR8', 'C79'],
      ['Dalton Schultz', 'TE', 'Washington allows the 2nd-most TE points and Houston is implied for 23.75, though 2 targets for 1.5 last week.', 'TE10', 'C136'],
    ],
    flex: [
      ['Jacory Croskey-Merritt', 'RB', '14 carries on 57% of the snaps for 11.9 last week, 15.7 in each of the two games before, though Houston allows the 10th-fewest RB points.', 'RB22', 'C60'],
      ['Stefon Diggs', 'WR', 'Houston allows the 7th-most WR points, and Antonio Williams is out with Terry McLaurin on IR; 5 targets for 6.0 last week, and Wednesday was a rest day.', 'WR18', 'C89'],
    ],
    watch: [],
    sit: [
      ['Jayden Daniels', 'QB', 'Left Week 13 after 17% of the snaps and was limited Wednesday (ankle), though his coach expects full practices Thursday and Friday; 7.1 and 0.4 the last two; QB14.', 'QB14', 'C14'],
      ['Marcus Mariota', 'QB', '19.5 on 83% of the snaps last week in relief; the starter only if Daniels sits.', null, 'C14'],
      ['Woody Marks', 'RB', 'David Montgomery is on IR, but 10 carries and 3 targets on 53% of the snaps for 7.9 last week, and Washington allows the 9th-fewest RB points.', null, 'C66'],
      ['David Montgomery', 'RB', 'OUT. Placed on IR Wednesday (foot); the engine still projects 8.6.', null, 'C70'],
      ['Xavier Hutchinson', 'WR', '7 targets on 80% of the snaps for 12.3 last week, but 3 targets in each of the two games before.', null, 'C105'],
      ['Tank Dell', 'WR', 'Did not practice Wednesday (shoulder); 5 targets on 38% of the snaps last week.', null, 'C105'],
      ['Treylon Burks', 'WR', '3 targets on 79% of the snaps last week, even with Antonio Williams out.', null, 'C118'],
      ['Terry McLaurin', 'WR', 'OUT. On IR after surgery on a torn patellar tendon; the engine still projects 9.8.', null, 'C123'],
      ['Antonio Williams', 'WR', 'OUT. Will not play Sunday, his coach said (knee); the engine still projects 9.3.', null, 'C124'],
      ['Chig Okonkwo', 'TE', '6 targets for 3.2 last week; Houston allows the 9th-fewest TE points.', null, 'C144'],
    ],
    also: null,
  },
  {
    id: 'ind-phi',
    slot: 'one',
    title: 'Colts at Eagles',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'IND',
    home: 'PHI',
    awayPts: 20,
    homePts: 22.5,
    line: 'PHI -2.5',
    total: 42.5,
    weather: '55F, wind 5, sunny',
    rain: false,
    read: 'Philadelphia is a 2.5-point favorite over Indianapolis in a 42.5 total, implied for 22.5, and Indianapolis for 20. Jonathan Taylor (RB8) is a start with 21 carries on 89% of the snaps for 32.9 in Week 12, before the bye. Tyler Warren (TE8) is a start with 9 targets on 86% of the snaps for 12.3 in Week 12, before the bye, though Philadelphia allows the 5th-fewest TE points. DeVonta Smith (WR5) is a start. He was limited Wednesday (glute) after 8 targets on 87% of the snaps for 16.0 last week. Alec Pierce is out, on IR (heel), and not expected to practice this week. Jalen Hurts is out, on IR, and the engine still projects 18.4. Joe Milton III is a sit, the starter with Hurts on IR. Indianapolis allows the 9th-most QB points, but he had 9.8 last week.',
    fpa: 'IND offense vs PHI D: QB 6, RB 18, WR 2, TE 28 · PHI offense vs IND D: QB 9, RB 11, WR 15, TE 19',
    start: [
      ['Jonathan Taylor', 'RB', '21 carries on 89% of the snaps for 32.9 in Week 12, before the bye; 17.1 a game on 17.4 carries.', 'RB8', 'C46'],
      ['DeVonta Smith', 'WR', 'Limited Wednesday (glute) after 8 targets on 87% of the snaps for 16.0 last week; 38% target share.', 'WR5', 'C76'],
      ['Tyler Warren', 'TE', '9 targets on 86% of the snaps for 12.3 in Week 12, before the bye; 23% target share, though Philadelphia allows the 5th-fewest TE points.', 'TE8', 'C134'],
    ],
    flex: [],
    watch: [],
    sit: [
      ['Joe Milton III', 'QB', 'The starter with Jalen Hurts on IR; Indianapolis allows the 9th-most QB points, but 9.8 last week, and 30.7 is his only game above 13.2 in four starts.', null, 'C19'],
      ['Anthony Richardson Sr.', 'QB', '17.4 on 13 carries and 100% of the snaps in Week 12, before the bye, and first on the depth chart; Indianapolis is implied for 20.0.', null, 'C20'],
      ['Jalen Hurts', 'QB', 'OUT. On IR; the engine still projects 18.4.', null, 'C31'],
      ['Saquon Barkley', 'RB', '23.8 last week, but on 13 carries and 38% of the snaps, and 0.7 the game before; 9.7 a game; RB27.', 'RB27', 'C65'],
      ['Makai Lemon', 'WR', '4 targets on 94% of the snaps last week, for 5.1.', null, 'C110'],
      ['Alec Pierce', 'WR', 'OUT. On IR (heel) and not expected to practice this week; the engine still projects 10.3.', null, 'C122'],
      ['Dallas Goedert', 'TE', 'Did not practice Wednesday (shoulder) after missing Week 13; 15% of the snaps in Week 12.', null, 'C153'],
    ],
    also: null,
  },
  {
    id: 'kc-cin',
    slot: 'one',
    title: 'Chiefs at Bengals',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'KC',
    home: 'CIN',
    awayPts: 25,
    homePts: 22.5,
    line: 'KC -2.5',
    total: 47.5,
    weather: '48F, wind 7, 92% light rain',
    rain: true,
    read: 'Kansas City is a 2.5-point favorite over Cincinnati in a 47.5 total, implied for 25, and Cincinnati for 22.5. The forecast shows 92% light rain at 48F. Patrick Mahomes (QB8) is a start with 18.6 a game, though 7.2 and 13.2 the last two and light rain is likely. Joe Burrow (QB4) is a start with 23.5 a game, though 10.2 last week. Kenneth Walker III (RB5) is a start with 20 carries on 62% of the snaps for 19.0 last week, his first game since Week 9. Ja\'Marr Chase (WR4) is a start with 23 targets for 29.2 last week, though Kansas City allows the fewest WR points. Travis Kelce (TE4) is a start with 7 targets in each of his last three games, and Cincinnati allows the 11th-most TE points. Rashee Rice (WR25) is a flex with 7 targets on 74% of the snaps last week. Tee Higgins (WR15) is a flex if active. He was limited Wednesday (hamstring) and has not played since Week 11, though Kansas City allows the fewest WR points.',
    fpa: 'KC offense vs CIN D: QB 14, RB 22, WR 19, TE 11 · CIN offense vs KC D: QB 30, RB 29, WR 32, TE 5',
    start: [
      ['Joe Burrow', 'QB', 'Limited Wednesday (ankle); 23.5 a game, though 10.2 last week, Kansas City allows the 3rd-fewest QB points and light rain is likely.', 'QB4', 'C4'],
      ['Patrick Mahomes', 'QB', 'Full practice Wednesday (elbow); 18.6 a game and Kansas City is implied for 25.0, though 7.2 and 13.2 the last two and light rain is likely.', 'QB8', 'C8'],
      ['Kenneth Walker III', 'RB', '20 carries on 62% of the snaps for 19.0 last week in his first game since Week 9; 23.9 a game, and Kansas City is implied for 25.0.', 'RB5', 'C43'],
      ['Ja\'Marr Chase', 'WR', '23 targets for 29.2 last week, 29% target share, though Kansas City allows the fewest WR points.', 'WR4', 'C75'],
      ['Travis Kelce', 'TE', '7 targets in each of his last three games and 91% of the snaps last week; Cincinnati allows the 11th-most TE points, and Kansas City is implied for 25.0.', 'TE4', 'C130'],
    ],
    flex: [
      ['Rashee Rice', 'WR', '7 targets on 74% of the snaps last week, his highest share in his last four games; full practice Wednesday (knee).', 'WR25', 'C96'],
    ],
    watch: [
      ['Tee Higgins', 'WR', 'FLEX if active. Limited Wednesday (hamstring) and has not played since Week 11; 18.4 a game, though Kansas City allows the fewest WR points.', 'WR15', 'C86'],
    ],
    sit: [
      ['Emmett Johnson', 'RB', '1 carry and 3 targets on 42% of the snaps last week with Walker back.', null, 'C43'],
      ['Chase Brown', 'RB', '4 carries and 5 targets last week, and Kansas City allows the 4th-fewest RB points; RB26.', 'RB26', 'C64'],
      ['Andrei Iosivas', 'WR', '6 targets on 88% of the snaps for 7.5 last week with Higgins out.', null, 'C86'],
      ['Josh Downs', 'WR', '10 targets for 16.6 last week, but on 43% of the snaps.', null, 'C104'],
      ['Xavier Worthy', 'WR', '4 targets on 63% of the snaps last week, 7.3 a game.', null, 'C104'],
      ['Mike Gesicki', 'TE', 'Kansas City allows the 5th-most TE points, but 1 target on 25% of the snaps last week.', null, 'C145'],
    ],
    also: null,
  },
  {
    id: 'no-car',
    slot: 'one',
    title: 'Saints at Panthers',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'NO',
    home: 'CAR',
    awayPts: 20,
    homePts: 25.5,
    line: 'CAR -5.5',
    total: 45.5,
    weather: '57F, wind 5, 23% light rain',
    rain: false,
    read: 'Carolina is a 5.5-point favorite over New Orleans in a 45.5 total, implied for 25.5, and New Orleans for 20. Bryce Young (QB9) is a start with 20.2 in each of the last two games and 17.6 a game, and New Orleans allows the 13th-most QB points. Chuba Hubbard (RB2) is a start with 22.0 a game on 18.7 carries, and New Orleans allows the 5th-most RB points, though 11 carries for 13.2 last week. Travis Etienne Jr. (RB18) is a flex, with 17 carries for 13.4 last week, though on 40% of the snaps. Carolina allows the most RB points. Chris Olave (WR14) is a flex with a 28% target share, though 7 targets for 1.9 last week with Spencer Rattler at quarterback. Tetairoa McMillan (WR10) is a start with 10 targets for 22.4 last week and a 25% target share. Tyler Shough is out. He is listed as out in our data and did not practice Wednesday (shoulder). Spencer Rattler is a sit, with 13.1 on 100% of the snaps last week.',
    fpa: 'NO offense vs CAR D: QB 22, RB 1, WR 5, TE 20 · CAR offense vs NO D: QB 13, RB 5, WR 20, TE 9',
    start: [
      ['Bryce Young', 'QB', '20.2 in each of the last two games, 17.6 a game; Carolina is implied for 25.5, and New Orleans allows the 13th-most QB points.', 'QB9', 'C9'],
      ['Chuba Hubbard', 'RB', '22.0 a game on 18.7 carries; Carolina is implied for 25.5 and New Orleans allows the 5th-most RB points, though 11 carries for 13.2 last week, and Wednesday was a rest day.', 'RB2', 'C40'],
      ['Tetairoa McMillan', 'WR', '10 targets for 22.4 last week, 25% target share; Carolina is implied for 25.5.', 'WR10', 'C81'],
    ],
    flex: [
      ['Travis Etienne Jr.', 'RB', 'Carolina allows the most RB points; 17 carries for 13.4 last week, though on 40% of the snaps.', 'RB18', 'C56'],
      ['Chris Olave', 'WR', 'Carolina allows the 5th-most WR points and he has a 28% target share, though 7 targets for 1.9 last week with Spencer Rattler at quarterback.', 'WR14', 'C85'],
    ],
    watch: [],
    sit: [
      ['Spencer Rattler', 'QB', '13.1 on 100% of the snaps last week with Tyler Shough listed as out in our data; New Orleans is implied for 20.0.', null, 'C30'],
      ['Tyler Shough', 'QB', 'OUT. Listed as out in our data and did not practice Wednesday (shoulder); the engine still projects 16.8.', null, 'C33'],
      ['Audric Estime', 'RB', '19 carries on 49% of the snaps for 10.6 last week, but 0.4 targets a game.', null, 'C56'],
      ['Alvin Kamara', 'RB', '1 carry and 1 target on 8% of the snaps last week.', null, 'C56'],
      ['Devaughn Vele', 'WR', '14.6, 11.7 and 12.0 the last three, but 5 targets last week with Spencer Rattler at quarterback; WR32.', 'WR32', 'C85'],
      ['Jalen Coker', 'WR', '5 targets on 95% of the snaps last week, for 2.0.', null, 'C106'],
      ['Darren Waller', 'TE', 'Did not practice Wednesday (knee); 3 targets in each of his last three games.', null, 'C152'],
    ],
    also: null,
  },
  {
    id: 'tb-bal',
    slot: 'one',
    title: 'Buccaneers at Ravens',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'TB',
    home: 'BAL',
    awayPts: 20.5,
    homePts: 23,
    line: 'BAL -2.5',
    total: 43.5,
    weather: '55F, wind 9, sunny',
    rain: false,
    read: 'Baltimore is a 2.5-point favorite over Tampa Bay in a 43.5 total, implied for 23, and Tampa Bay for 20.5. Baker Mayfield (QB12) is a start with 19.1, 14.9 and 19.4 the last three on 6, 2 and 7 carries, and Baltimore allows the 10th-most QB points, though 11.6 a game. Bucky Irving (RB7) is a start on 30 carries for 20.8 last week, 19.1 a game, though Baltimore allows the 12th-fewest RB points. Cade Otton (TE12) is a start with 11.0 and 9.8 the last two, and Baltimore allows the 10th-most TE points. Emeka Egbuka (WR20) is a flex with a 23% target share, and Baltimore allows the 12th-most WR points. Derrick Henry (RB12) is a flex on 20 carries in Week 12, before the bye, though Tampa Bay allows the 3rd-fewest RB points and he played 56% of the snaps. Zay Flowers (WR9) is a start with 22.0 in Week 12, though Tampa Bay allows the 12th-fewest WR points. Kenny Gainwell is out on IR (shoulder). Lamar Jackson is out on IR after right thumb surgery, and the engine still projects 13.4.',
    fpa: 'TB offense vs BAL D: QB 10, RB 21, WR 12, TE 10 · BAL offense vs TB D: QB 28, RB 30, WR 21, TE 7',
    start: [
      ['Baker Mayfield', 'QB', '19.1, 14.9 and 19.4 the last three on 6, 2 and 7 carries; Baltimore allows the 10th-most QB points, though 11.6 a game; QB12.', 'QB12', 'C12'],
      ['Bucky Irving', 'RB', '30 carries on 80% of the snaps for 20.8 last week, 19.1 a game, though Baltimore allows the 12th-fewest RB points.', 'RB7', 'C45'],
      ['Zay Flowers', 'WR', '22.0 in Week 12, before the bye, 29% target share, though Tampa Bay allows the 12th-fewest WR points.', 'WR9', 'C80'],
      ['Cade Otton', 'TE', '11.0 and 9.8 the last two, on 91% of the snaps last week; Baltimore allows the 10th-most TE points; TE12.', 'TE12', 'C138'],
    ],
    flex: [
      ['Derrick Henry', 'RB', '20 carries in Week 12, before the bye, and 18.2 carries a game; Baltimore is implied for 23.0, though Tampa Bay allows the 3rd-fewest RB points and he played 56% of the snaps.', 'RB12', 'C50'],
      ['Emeka Egbuka', 'WR', 'Baltimore allows the 12th-most WR points; 23% target share, 7 targets for 10.7 last week, and Chris Godwin Jr. did not practice Wednesday.', 'WR20', 'C91'],
    ],
    watch: [],
    sit: [
      ['Jacoby Brissett', 'QB', 'The starter with Lamar Jackson on IR; 14.4 in Week 12, before the bye, 13.7 a game; Tampa Bay allows the 5th-fewest QB points.', null, 'C24'],
      ['Lamar Jackson', 'QB', 'OUT. On IR after right thumb surgery; the engine still projects 13.4.', null, 'C36'],
      ['Justice Hill', 'RB', '8 carries and 3 targets on 44% of the snaps in Week 12.', null, 'C50'],
      ['Kenny Gainwell', 'RB', 'OUT. On IR (shoulder); the engine still projects 8.3.', null, 'C71'],
      ['Chris Godwin Jr.', 'WR', 'Did not practice Wednesday (shoulder); 5 targets on 52% of the snaps last week.', null, 'C116'],
      ['Mark Andrews', 'TE', 'Tampa Bay allows the 7th-most TE points, but 3 targets in each of his last two games, for 3.4 and 4.0; TE13.', 'TE13', 'C139'],
    ],
    also: 'Josiah Trotter is on the IDP board.',
  },
  {
    id: 'ten-det',
    slot: 'one',
    title: 'Titans at Lions',
    kick: 'Sun 1:00p',
    when: 'Sun 1:00p ET',
    away: 'TEN',
    home: 'DET',
    awayPts: 22.5,
    homePts: 32,
    line: 'DET -9.5',
    total: 54.5,
    weather: 'Dome',
    rain: false,
    read: 'Detroit is a 9.5-point favorite over Tennessee in a 54.5 total, implied for 32, and Tennessee for 22.5. Cam Ward (QB7) is a start with 19.1, 22.2, 24.4 and 26.1 his last four, and Detroit allows the 2nd-most QB points. Tony Pollard (RB11) is a start with 37 carries on 92% of the snaps last week, for 11.7, and 14.8 a game. Carnell Tate (WR7) is a start with 22.1 and 30.7 the last two on 9 targets each. Wan\'Dale Robinson is out for the season on IR (ankle), his coach said. Jared Goff (QB1) is a start with 18.3 a game, and Tennessee allows the most QB points. Jahmyr Gibbs (RB1) is a start if active. He did not practice Wednesday (ankle), though his coach said he is improving. Amon-Ra St. Brown (WR1) is a start with a 30% target share and 19.3 a game. Jameson Williams (WR16) is a flex, and Tennessee allows the most WR points, though 2 targets for 3.4 last week. Sam LaPorta (TE7) is a start with 7 targets on 92% of the snaps last week.',
    fpa: 'TEN offense vs DET D: QB 2, RB 17, WR 10, TE 1 · DET offense vs TEN D: QB 1, RB 12, WR 1, TE 18',
    start: [
      ['Jared Goff', 'QB', 'Detroit is implied for 32.0, the highest on the slate, in a 54.5 total, and Tennessee allows the most QB points; 18.3 a game.', 'QB1', 'C1'],
      ['Cam Ward', 'QB', '19.1, 22.2, 24.4 and 26.1 his last four; Detroit allows the 2nd-most QB points in a 54.5 total, the highest on the slate.', 'QB7', 'C7'],
      ['Tony Pollard', 'RB', '37 carries on 92% of the snaps last week, for 11.7, with Tyjae Spears on IR; 14.8 a game, in a 54.5 total.', 'RB11', 'C49'],
      ['Amon-Ra St. Brown', 'WR', '30% target share and 19.3 a game; Detroit is implied for 32.0, and Tennessee allows the most WR points.', 'WR1', 'C72'],
      ['Carnell Tate', 'WR', '22.1 and 30.7 the last two on 9 targets each; full practice Wednesday (shoulder), and Detroit allows the 10th-most WR points in a 54.5 total.', 'WR7', 'C78'],
      ['Sam LaPorta', 'TE', '7 targets on 92% of the snaps last week; Detroit is implied for 32.0, the highest on the slate.', 'TE7', 'C133'],
    ],
    flex: [
      ['Jameson Williams', 'WR', 'Tennessee allows the most WR points and Detroit is implied for 32.0, though 2 targets for 3.4 last week.', 'WR16', 'C87'],
    ],
    watch: [
      ['Jahmyr Gibbs', 'RB', 'START if active. Did not practice Wednesday (ankle), though his coach said he is improving; 29.4 a game on 21.7 carries, and Detroit is implied for 32.0, the highest on the slate.', 'RB1', 'C39'],
    ],
    sit: [
      ['Sione Vaki', 'RB', '9 carries on 38% of the snaps last week; a flex only if Gibbs sits.', null, 'C39'],
      ['Elic Ayomanor', 'WR', '2 targets on 62% of the snaps last week.', null, 'C117'],
      ['Wan\'Dale Robinson', 'WR', 'OUT. On IR (ankle) and out for the season, his coach said; the engine still projects 10.5.', null, 'C121'],
      ['Gunnar Helm', 'TE', 'Detroit allows the most TE points, but 1 target for 0.0 last week.', null, 'C148'],
    ],
    also: null,
  },
  {
    id: 'lac-lv',
    slot: 'late',
    title: 'Chargers at Raiders',
    kick: 'Sun 4:05p',
    when: 'Sun 4:05p ET',
    away: 'LAC',
    home: 'LV',
    awayPts: 20.5,
    homePts: 23,
    line: 'LV -2.5',
    total: 43.5,
    weather: 'Dome',
    rain: false,
    read: 'Las Vegas is a 2.5-point favorite over the Chargers in a 43.5 total, implied for 23, and the Chargers for 20.5. Omarion Hampton (RB20) is a flex. The Raiders allow the 6th-most RB points, and he had 16 carries on 54% of the snaps last week, though for 4.9. Kimani Vidal is a sit. He did not practice Wednesday (knee) and is doubtful in our data. Ladd McConkey (WR21) is a flex on 9 targets for 17.2 last week with Justin Herbert back, and the Raiders allow the 11th-most WR points. Ashton Jeanty (RB10) is a start with 16.0 a game on 5.8 targets and an 18% target share, and the Chargers allow the 7th-most RB points. Brock Bowers (TE1) is a start if active. He was limited Wednesday (ankle) and has not played since Week 10, though his coach expects him to play. Justin Herbert is a sit. The Raiders allow the 7th-most QB points, but he had 5.0 last week in his first game since Week 11.',
    fpa: 'LAC offense vs LV D: QB 7, RB 6, WR 11, TE 3 · LV offense vs LAC D: QB 21, RB 7, WR 16, TE 22',
    start: [
      ['Ashton Jeanty', 'RB', '16.0 a game on 5.8 targets and an 18% target share; the Chargers allow the 7th-most RB points, and Las Vegas is implied for 23.0.', 'RB10', 'C48'],
    ],
    flex: [
      ['Omarion Hampton', 'RB', 'The Raiders allow the 6th-most RB points, and Kimani Vidal is doubtful in our data; 16 carries on 54% of the snaps last week, though for 4.9.', 'RB20', 'C58'],
      ['Ladd McConkey', 'WR', '9 targets for 17.2 last week with Justin Herbert back; the Raiders allow the 11th-most WR points.', 'WR21', 'C92'],
    ],
    watch: [
      ['Brock Bowers', 'TE', 'START if active. Limited Wednesday (ankle) and has not played since Week 10, though his coach expects him to play; 18.7 a game on a 26% target share.', 'TE1', 'C127'],
    ],
    sit: [
      ['Justin Herbert', 'QB', 'The Raiders allow the 7th-most QB points, but 5.0 last week in his first game since Week 11, 11.4 a game.', null, 'C18'],
      ['Fernando Mendoza', 'QB', '12.0 in Week 12, before the bye, 12.7 a game; the Chargers allow the 12th-fewest QB points.', null, 'C22'],
      ['Kimani Vidal', 'RB', 'Did not practice Wednesday (knee) and is doubtful in our data.', null, 'C58'],
      ['Tre Tucker', 'WR', '2 targets in Week 12, before the bye; 10.1 a game.', null, 'C114'],
      ['Michael Mayer', 'TE', '5 targets for 18.3 in Week 12 with Bowers out; a start only if Bowers sits.', null, 'C127'],
      ['David Njoku', 'TE', 'Did not practice Wednesday (shoulder); 5 targets on 50% of the snaps last week.', null, 'C154'],
    ],
    also: 'Nakobe Dean is on the IDP board.',
  },
  {
    id: 'lar-sf',
    slot: 'late',
    title: 'Rams at 49ers',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'LAR',
    home: 'SF',
    awayPts: 20.5,
    homePts: 26,
    line: 'SF -5.5',
    total: 46.5,
    weather: '58F, wind 5, sunny',
    rain: false,
    read: 'San Francisco is a 5.5-point favorite over the Rams in a 46.5 total, implied for 26, and the Rams for 20.5. Brock Purdy (QB2) is a start with 29.3 last week and 23.1 a game, though the Rams allow the 7th-fewest QB points. Christian McCaffrey (RB3) is a start with 24.8 last week, though the Rams allow the 2nd-fewest RB points. Blake Corum (RB17) is a flex with 19 carries last week, though San Francisco allows the 5th-fewest RB points. Puka Nacua is out on IR after surgery on his right knee, and the engine still projects 23.4. Davante Adams is out on IR (hamstring), and the engine still projects 15.3. Mike Evans (WR26) is a flex if active. He did not practice Wednesday (Achilles). Deebo Samuel Sr. (WR29) is a flex if active. He did not practice Wednesday (shoulder) after missing Week 13. George Kittle (TE2) is a start with 13.4, 18.4, 13.5 and 14.8 his last four, though the Rams allow the 3rd-fewest TE points. The San Francisco 49ers (DST7) defense is a start with 10.6 a game.',
    fpa: 'LAR offense vs SF D: QB 18, RB 28, WR 8, TE 16 · SF offense vs LAR D: QB 26, RB 31, WR 28, TE 30',
    start: [
      ['Brock Purdy', 'QB', '29.3 last week, 23.1 a game; San Francisco is implied for 26.0, though the Rams allow the 7th-fewest QB points.', 'QB2', 'C2'],
      ['Christian McCaffrey', 'RB', '15 carries and 8 targets for 24.8 last week, 22.6 a game on a 19% target share, though the Rams allow the 2nd-fewest RB points.', 'RB3', 'C41'],
      ['George Kittle', 'TE', '13.4, 18.4, 13.5 and 14.8 his last four; San Francisco is implied for 26.0, though the Rams allow the 3rd-fewest TE points.', 'TE2', 'C128'],
      ['San Francisco 49ers', 'DEF', '10.6 a game; the Rams are implied for 20.5 with Puka Nacua and Davante Adams on IR.', 'DST7', 'C162'],
    ],
    flex: [
      ['Blake Corum', 'RB', '19 carries on 83% of the snaps last week and 32 the game before; Kyren Williams did not practice Wednesday, though San Francisco allows the 5th-fewest RB points.', 'RB17', 'C55'],
    ],
    watch: [
      ['Mike Evans', 'WR', 'FLEX if active. Did not practice Wednesday (Achilles); 6 targets on 66% of the snaps last week, 14.1 a game, and the Rams allow the 5th-fewest WR points.', 'WR26', 'C97'],
      ['Deebo Samuel Sr.', 'WR', 'FLEX if active. Did not practice Wednesday (shoulder) after missing Week 13; 16.9 on 5 carries and 8 targets in his last game.', 'WR29', 'C100'],
    ],
    sit: [
      ['Matthew Stafford', 'QB', '3.6 and 10.2 the last two, and Puka Nacua and Davante Adams are both on IR; the Rams are implied for 20.5.', null, 'C21'],
      ['Kyren Williams', 'RB', 'Did not practice Wednesday (toe) after 4 carries on 57% of the snaps for 2.5 last week.', null, 'C55'],
      ['Keenan Allen', 'WR', '7 targets for 22.9 last week with Samuel out, but on 63% of the snaps; a flex only if Samuel sits.', null, 'C100'],
      ['Konata Mumpfield', 'WR', 'First on the Rams\' depth chart with Puka Nacua and Davante Adams on IR; 4 targets on 92% of the snaps last week.', null, 'C112'],
      ['Puka Nacua', 'WR', 'OUT. On IR after surgery on his right knee; the engine still projects 23.4.', null, 'C119'],
      ['Davante Adams', 'WR', 'OUT. On IR (hamstring), and his practice window will not open this week, his coach said; the engine still projects 15.3.', null, 'C120'],
      ['Tyler Higbee', 'TE', '3 targets on 85% of the snaps last week.', null, 'C149'],
    ],
    also: null,
  },
  {
    id: 'nyg-sea',
    slot: 'late',
    title: 'Giants at Seahawks',
    kick: 'Sun 4:25p',
    when: 'Sun 4:25p ET',
    away: 'NYG',
    home: 'SEA',
    awayPts: 16.5,
    homePts: 24,
    line: 'SEA -7.5',
    total: 40.5,
    weather: '47F, wind 6, 54% light rain',
    rain: true,
    read: 'Seattle is a 7.5-point favorite over the Giants in a 40.5 total, implied for 24, and the Giants for 16.5. The forecast has a 54% chance of light rain. Malik Nabers (WR23) is a flex with a 27% target share, though 6 targets for 4.7 last week, and Seattle allows the 2nd-fewest WR points. Isaiah Likely (TE3) is a start on 11 targets for 18.7 last week, a 24% target share and 15.3 a game. Zach Charbonnet (RB13) is a flex on 23 carries for 26.5 last week, though 9.6, 9.4 and 10.0 the three games before. Jaxon Smith-Njigba (WR3) is a start with a 37% target share and 24.7 a game, though 3 targets on 62% of the snaps for 5.2 last week. The Seattle Seahawks (DST2) defense is a start with 17, 17 and 16 in three of the last four, 11.9 a game. Jaxson Dart is out on IR, and the engine still projects 13.3. Sam Darnold is a sit. The Giants allow the 5th-most QB points, but he had 6.3 last week and 12.6 a game.',
    fpa: 'NYG offense vs SEA D: QB 31, RB 26, WR 31, TE 25 · SEA offense vs NYG D: QB 5, RB 20, WR 18, TE 14',
    start: [
      ['Jaxon Smith-Njigba', 'WR', '37% target share and 24.7 a game, though 3 targets on 62% of the snaps for 5.2 last week; Seattle is implied for 24.0.', 'WR3', 'C74'],
      ['Isaiah Likely', 'TE', '11 targets for 18.7 last week, 24% target share, 15.3 a game; full practice Wednesday (ankle).', 'TE3', 'C129'],
      ['Seattle Seahawks', 'DEF', '17, 17 and 16 in three of the last four, 11.9 a game; the Giants are implied for 16.5.', 'DST2', 'C157'],
    ],
    flex: [
      ['Zach Charbonnet', 'RB', '23 carries for 26.5 last week, and Jadarian Price went on IR Wednesday; Seattle is implied for 24.0, though 9.6, 9.4 and 10.0 the three games before.', 'RB13', 'C51'],
      ['Malik Nabers', 'WR', 'Limited Wednesday (heel); 27% target share, though 6 targets for 4.7 last week and Seattle allows the 2nd-fewest WR points.', 'WR23', 'C94'],
    ],
    watch: [],
    sit: [
      ['Sam Darnold', 'QB', 'The Giants allow the 5th-most QB points and Seattle is implied for 24.0, but 6.3 last week and 12.6 a game.', null, 'C15'],
      ['J.J. McCarthy', 'QB', '14.0 last week, 11.5 a game; Seattle allows the 2nd-fewest QB points, and the Giants are implied for 16.5.', null, 'C25'],
      ['Jaxson Dart', 'QB', 'OUT. On IR; the engine still projects 13.3.', null, 'C37'],
      ['Emanuel Wilson', 'RB', '14 carries on 32% of the snaps last week, but did not practice Wednesday (shoulder).', null, 'C51'],
      ['Cam Skattebo', 'RB', 'Did not practice Wednesday (calf) after missing Week 13; Seattle allows the 7th-fewest RB points.', null, 'C67'],
      ['Malachi Fields', 'WR', '7 targets on 83% of the snaps last week, for 4.4; Seattle allows the 2nd-fewest WR points.', null, 'C111'],
      ['Cooper Kupp', 'WR', '1 target on 37% of the snaps last week.', null, 'C113'],
      ['AJ Barner', 'TE', '16.6 last week, but on 2 targets; 7.5 a game.', null, 'C142'],
    ],
    also: 'Arvell Reese is on the IDP board.',
  },
  {
    id: 'buf-gb',
    slot: 'prime',
    title: 'Bills at Packers',
    kick: 'Sun 8:20p',
    when: 'Sunday Night · 8:20p ET',
    away: 'BUF',
    home: 'GB',
    awayPts: 26,
    homePts: 23.5,
    line: 'BUF -2.5',
    total: 49.5,
    weather: '31F, wind 7, mostly clear',
    rain: false,
    read: 'Buffalo is a 2.5-point favorite over Green Bay in a 49.5 total, implied for 26, and Green Bay for 23.5. Josh Allen (QB3) is a start with 21.7 last week, though Green Bay allows the 6th-fewest QB points. James Cook III (RB4) is a start with 21.3 carries a game, and Green Bay allows the 3rd-most RB points. Khalil Shakir (WR22) is a flex with 7 targets for 20.0 last week. DJ Moore (WR27) is a flex, and Green Bay allows the 13th-most WR points, though 3.5 and 7.5 the last two. Dalton Kincaid (TE9) is a start with 7 targets for 14.1 last week, though Green Bay allows the 4th-fewest TE points and he played 61% of the snaps. Josh Jacobs (RB16) is a flex with 18 carries last week. Matthew Golden (WR12) is a flex on 9 targets for 25.6 last week. Christian Watson (WR13) is a flex on 7 targets for 20.3 last week, though he was limited Wednesday (rib) and Buffalo allows the 8th-fewest WR points. Jordan Love (QB10) is a start with 23.8 last week, though Buffalo allows the 9th-fewest QB points and Christian Watson and Matthew Golden were limited Wednesday.',
    fpa: 'BUF offense vs GB D: QB 27, RB 3, WR 13, TE 29 · GB offense vs BUF D: QB 24, RB 15, WR 25, TE 15',
    start: [
      ['Josh Allen', 'QB', '21.7 last week on 8 carries, 21.7 a game on 6.8 carries; Buffalo is implied for 26.0 in a 49.5 total, though Green Bay allows the 6th-fewest QB points.', 'QB3', 'C3'],
      ['Jordan Love', 'QB', '23.8 last week, 19.1 a game, in a 49.5 total, the second highest on the slate, though Buffalo allows the 9th-fewest QB points and Christian Watson and Matthew Golden were limited Wednesday.', 'QB10', 'C10'],
      ['James Cook III', 'RB', '21.3 carries a game and Green Bay allows the 3rd-most RB points; Buffalo is implied for 26.0.', 'RB4', 'C42'],
      ['Dalton Kincaid', 'TE', '7 targets for 14.1 last week, 10.0 a game, in a 49.5 total, though Green Bay allows the 4th-fewest TE points and he played 61% of the snaps.', 'TE9', 'C135'],
    ],
    flex: [
      ['Josh Jacobs', 'RB', '18 carries and 4 targets on 65% of the snaps last week in his first game since Week 9; limited Wednesday (finger).', 'RB16', 'C54'],
      ['Matthew Golden', 'WR', '9 targets for 25.6 last week, 28% target share, in a 49.5 total; limited Wednesday (ankle).', 'WR12', 'C83'],
      ['Christian Watson', 'WR', '7 targets on 78% of the snaps for 20.3 last week, 18.4 a game; limited Wednesday (rib), and Buffalo allows the 8th-fewest WR points.', 'WR13', 'C84'],
      ['Khalil Shakir', 'WR', '7 targets for 20.0 last week, 20% target share; Buffalo is implied for 26.0 in a 49.5 total.', 'WR22', 'C93'],
      ['DJ Moore', 'WR', 'Buffalo is implied for 26.0 in a 49.5 total, and Green Bay allows the 13th-most WR points, though 3.5 and 7.5 the last two.', 'WR27', 'C98'],
    ],
    watch: [],
    sit: [
      ['Savion Williams', 'WR', '1 target on 58% of the snaps last week.', null, 'C84'],
      ['Tucker Kraft', 'TE', '1.9, 2.9, 3.4 and 3.7 his last four, though on 97% of the snaps last week.', null, 'C141'],
    ],
    also: 'Evan Williams is on the IDP board.',
  },
  {
    id: 'pit-jax',
    slot: 'prime',
    title: 'Steelers at Jaguars',
    kick: 'Mon 8:15p',
    when: 'Monday Night · 8:15p ET',
    away: 'PIT',
    home: 'JAX',
    awayPts: 16,
    homePts: 22.5,
    line: 'JAX -6.5',
    total: 38.5,
    weather: '68F, wind 9, 47% rain showers',
    rain: false,
    read: 'Jacksonville is a 6.5-point favorite over Pittsburgh in a 38.5 total, implied for 22.5, and Pittsburgh for 16. The forecast has a 47% chance of rain showers. Jaylen Warren (RB23) is a flex on 18 carries last week, though Jacksonville allows the fewest RB points. Jakobi Meyers (WR17) is a flex on 15 targets for 17.3 last week. Bhayshul Tuten (RB24) is a flex if active. He is questionable in our data and has not played since Week 11, though Pittsburgh allows the 14th-fewest RB points. Parker Washington (WR30) is a flex if active. He is questionable in our data and has not played since Week 11, with 17 targets for 18.3 in his last game. The Pittsburgh Steelers (DST8) defense is a start with 11.3 a game, 31 and 11 the last two, though Jacksonville is implied for 22.5. The Jacksonville Jaguars (DST6) defense is a start with Pittsburgh implied for 16.0, the second lowest on the slate, though 4, 7, 4 and 2 the last four. Trevor Lawrence (QB13) is a sit. Pittsburgh allows the 4th-fewest QB points, and he had 12.7, 16.4 and 10.6 the last three.',
    fpa: 'PIT offense vs JAX D: QB 23, RB 32, WR 6, TE 32 · JAX offense vs PIT D: QB 29, RB 19, WR 23, TE 23',
    start: [
      ['Jacksonville Jaguars', 'DEF', 'Pittsburgh is implied for 16.0, the second lowest on the slate, with Mason Rudolph first on the depth chart, though 4, 7, 4 and 2 the last four.', 'DST6', 'C161'],
      ['Pittsburgh Steelers', 'DEF', '11.3 a game, 31 and 11 the last two; the 38.5 total is the second lowest on the slate, though Jacksonville is implied for 22.5.', 'DST8', 'C163'],
    ],
    flex: [
      ['Jaylen Warren', 'RB', '18 carries and 3 targets on 79% of the snaps last week, and Rico Dowdle is in the concussion protocol, though Jacksonville allows the fewest RB points and Pittsburgh is implied for 16.0.', 'RB23', 'C61'],
      ['Jakobi Meyers', 'WR', '15 targets on 92% of the snaps for 17.3 last week, 10 and 8 targets the two games before.', 'WR17', 'C88'],
    ],
    watch: [
      ['Bhayshul Tuten', 'RB', 'FLEX if active. Questionable in our data and has not played since Week 11; 15.8 carries a game, though Pittsburgh allows the 14th-fewest RB points.', 'RB24', 'C62'],
      ['Parker Washington', 'WR', 'FLEX if active. Questionable in our data and has not played since Week 11; 17 targets for 18.3 in his last game, 26% target share; WR30.', 'WR30', 'C101'],
    ],
    sit: [
      ['Trevor Lawrence', 'QB', 'Pittsburgh allows the 4th-fewest QB points; 12.7, 16.4 and 10.6 the last three, 17.8 a game; QB13.', 'QB13', 'C13'],
      ['Mason Rudolph', 'QB', '13.6 on 100% of the snaps last week and first on the depth chart; Pittsburgh is implied for 16.0.', null, 'C27'],
      ['Rico Dowdle', 'RB', 'In the concussion protocol after 2 carries on 11% of the snaps last week.', null, 'C61'],
      ['Chris Rodriguez Jr.', 'RB', '7 carries on 27% of the snaps last week with Tuten out.', null, 'C62'],
      ['Ameer Abdullah', 'RB', '12 carries on 48% of the snaps for 8.9 last week with Tuten out.', null, 'C62'],
      ['Josh Cameron', 'WR', '6 targets on 94% of the snaps for 3.5 last week with Washington out.', null, 'C101'],
      ['DK Metcalf', 'WR', '7 targets on 92% of the snaps last week and Jacksonville allows the 6th-most WR points, but 9.8 a game, and Pittsburgh is implied for 16.0; WR33.', 'WR33', 'C103'],
      ['Pat Freiermuth', 'TE', '6 targets for 12.8 last week, but Jacksonville allows the fewest TE points and Pittsburgh is implied for 16.0; TE14.', 'TE14', 'C140'],
      ['Brenton Strange', 'TE', 'Questionable in our data and missed Week 13; 5 targets on 58% of the snaps in Week 12.', null, 'C151'],
    ],
    also: null,
  },
];

const QB_ROWS = [
  [1, 'Jared Goff', 'DET', 'Detroit is implied for 32.0, the highest on the slate, in a 54.5 total, and Tennessee allows the most QB points; 18.3 a game', 'start'],
  [2, 'Brock Purdy', 'SF', '29.3 last week, 23.1 a game; San Francisco is implied for 26.0, though the Rams allow the 7th-fewest QB points', 'start'],
  [3, 'Josh Allen', 'BUF', '21.7 last week on 8 carries, 21.7 a game on 6.8 carries; Buffalo is implied for 26.0 in a 49.5 total, though Green Bay allows the 6th-fewest QB points', 'start'],
  [4, 'Joe Burrow', 'CIN', 'Limited Wednesday (ankle); 23.5 a game, though 10.2 last week, Kansas City allows the 3rd-fewest QB points and light rain is likely', 'start'],
  [5, 'Caleb Williams', 'CHI', '25.3 and 21.2 the last two; Chicago is implied for 28.0 as a 15.5-point favorite, though 18 mph wind is forecast in Miami', 'start'],
  [6, 'C.J. Stroud', 'HOU', '20.1 a game and Washington allows the 8th-most QB points; Houston is implied for 23.75, though 11.8 last week', 'start'],
  [7, 'Cam Ward', 'TEN', '19.1, 22.2, 24.4 and 26.1 his last four; Detroit allows the 2nd-most QB points in a 54.5 total, the highest on the slate', 'start'],
  [8, 'Patrick Mahomes', 'KC', 'Full practice Wednesday (elbow); 18.6 a game and Kansas City is implied for 25.0, though 7.2 and 13.2 the last two and light rain is likely', 'start'],
  [9, 'Bryce Young', 'CAR', '20.2 in each of the last two games, 17.6 a game; Carolina is implied for 25.5, and New Orleans allows the 13th-most QB points', 'start'],
  [10, 'Jordan Love', 'GB', '23.8 last week, 19.1 a game, in a 49.5 total, the second highest on the slate, though Buffalo allows the 9th-fewest QB points and Christian Watson and Matthew Golden were limited Wednesday', 'start'],
  [11, 'Kirk Cousins', 'MIN', '21.7 last week with 19 targets to Justin Jefferson; Minnesota is implied for 22.0 as a 4.5-point favorite Thursday, and New England allows the 15th-most QB points; QB11', 'start'],
  [12, 'Baker Mayfield', 'TB', '19.1, 14.9 and 19.4 the last three on 6, 2 and 7 carries; Baltimore allows the 10th-most QB points, though 11.6 a game; QB12', 'start'],
  [13, 'Trevor Lawrence', 'JAX', 'Pittsburgh allows the 4th-fewest QB points; 12.7, 16.4 and 10.6 the last three, 17.8 a game; QB13', 'sit'],
  [14, 'Jayden Daniels', 'WAS', 'Left Week 13 after 17% of the snaps and was limited Wednesday (ankle), though his coach expects full practices Thursday and Friday; 7.1 and 0.4 the last two; QB14', 'sit'],
];

const RB_ROWS = [
  [1, 'Jahmyr Gibbs', 'DET', 'If active. Did not practice Wednesday (ankle), though his coach said he is improving; 29.4 a game on 21.7 carries, and Detroit is implied for 32.0, the highest on the slate', 'start'],
  [2, 'Chuba Hubbard', 'CAR', '22.0 a game on 18.7 carries; Carolina is implied for 25.5 and New Orleans allows the 5th-most RB points, though 11 carries for 13.2 last week, and Wednesday was a rest day', 'start'],
  [3, 'Christian McCaffrey', 'SF', '15 carries and 8 targets for 24.8 last week, 22.6 a game on a 19% target share, though the Rams allow the 2nd-fewest RB points', 'start'],
  [4, 'James Cook III', 'BUF', '21.3 carries a game and Green Bay allows the 3rd-most RB points; Buffalo is implied for 26.0', 'start'],
  [5, 'Kenneth Walker III', 'KC', '20 carries on 62% of the snaps for 19.0 last week in his first game since Week 9; 23.9 a game, and Kansas City is implied for 25.0', 'start'],
  [6, 'Bijan Robinson', 'ATL', '15 carries and 11 targets on 86% of the snaps last week, 19.9 a game, though Atlanta is implied for 16.25 and Cleveland allows the 8th-fewest RB points', 'start'],
  [7, 'Bucky Irving', 'TB', '30 carries on 80% of the snaps for 20.8 last week, 19.1 a game, though Baltimore allows the 12th-fewest RB points', 'start'],
  [8, 'Jonathan Taylor', 'IND', '21 carries on 89% of the snaps for 32.9 in Week 12, before the bye; 17.1 a game on 17.4 carries', 'start'],
  [9, 'Jonah Coleman', 'DEN', '18 carries on 55% of the snaps for 16.3 last week, 34.9 and 15.2 the two games before; the Jets allow the 9th-most RB points', 'start'],
  [10, 'Ashton Jeanty', 'LV', '16.0 a game on 5.8 targets and an 18% target share; the Chargers allow the 7th-most RB points, and Las Vegas is implied for 23.0', 'start'],
  [11, 'Tony Pollard', 'TEN', '37 carries on 92% of the snaps last week, for 11.7, with Tyjae Spears on IR; 14.8 a game, in a 54.5 total', 'start'],
  [12, 'Derrick Henry', 'BAL', '20 carries in Week 12, before the bye, and 18.2 carries a game; Baltimore is implied for 23.0, though Tampa Bay allows the 3rd-fewest RB points and he played 56% of the snaps', 'flex'],
  [13, 'Zach Charbonnet', 'SEA', '23 carries for 26.5 last week, and Jadarian Price went on IR Wednesday; Seattle is implied for 24.0, though 9.6, 9.4 and 10.0 the three games before', 'flex'],
  [14, 'Rhamondre Stevenson', 'NE', '17 carries and 5 targets on 84% of the snaps for 15.6 last week after 42.0, though Minnesota allows the 6th-fewest RB points and New England is implied for 17.5', 'flex'],
  [15, 'D\'Andre Swift', 'CHI', 'Limited Wednesday (knee); Chicago is implied for 28.0 and Miami allows the 8th-most RB points, though 12 carries on 47% of the snaps for 3.5 last week', 'flex'],
  [16, 'Josh Jacobs', 'GB', '18 carries and 4 targets on 65% of the snaps last week in his first game since Week 9; limited Wednesday (finger)', 'flex'],
  [17, 'Blake Corum', 'LAR', '19 carries on 83% of the snaps last week and 32 the game before; Kyren Williams did not practice Wednesday, though San Francisco allows the 5th-fewest RB points', 'flex'],
  [18, 'Travis Etienne Jr.', 'NO', 'Carolina allows the most RB points; 17 carries for 13.4 last week, though on 40% of the snaps', 'flex'],
  [19, 'Aaron Jones Sr.', 'MIN', '12.5, 11.3, 14.0 and 16.8 his last four, though on 42% of the snaps last week', 'flex'],
  [20, 'Omarion Hampton', 'LAC', 'The Raiders allow the 6th-most RB points, and Kimani Vidal is doubtful in our data; 16 carries on 54% of the snaps last week, though for 4.9', 'flex'],
  [21, 'Quinshon Judkins', 'CLE', 'If active. Did not practice Wednesday (concussion); 12 carries and 3 targets on 63% of the snaps last week, and Atlanta allows the 4th-most RB points', 'flex'],
  [22, 'Jacory Croskey-Merritt', 'WAS', '14 carries on 57% of the snaps for 11.9 last week, 15.7 in each of the two games before, though Houston allows the 10th-fewest RB points', 'flex'],
  [23, 'Jaylen Warren', 'PIT', '18 carries and 3 targets on 79% of the snaps last week, and Rico Dowdle is in the concussion protocol, though Jacksonville allows the fewest RB points and Pittsburgh is implied for 16.0', 'flex'],
  [24, 'Bhayshul Tuten', 'JAX', 'If active. Questionable in our data and has not played since Week 11; 15.8 carries a game, though Pittsburgh allows the 14th-fewest RB points', 'flex'],
  [25, 'Breece Hall', 'NYJ', '11 carries on 35% of the snaps for 2.3 in Week 12, before the bye, when Braelon Allen played 61%; RB25', 'sit'],
  [26, 'Chase Brown', 'CIN', '4 carries and 5 targets last week, and Kansas City allows the 4th-fewest RB points; RB26', 'sit'],
  [27, 'Saquon Barkley', 'PHI', '23.8 last week, but on 13 carries and 38% of the snaps, and 0.7 the game before; 9.7 a game; RB27', 'sit'],
];

const WR_ROWS = [
  [1, 'Amon-Ra St. Brown', 'DET', '30% target share and 19.3 a game; Detroit is implied for 32.0, and Tennessee allows the most WR points', 'start'],
  [2, 'Justin Jefferson', 'MIN', '19 targets for 40.9 last week, 33% target share; New England allows the 3rd-most WR points', 'start'],
  [3, 'Jaxon Smith-Njigba', 'SEA', '37% target share and 24.7 a game, though 3 targets on 62% of the snaps for 5.2 last week; Seattle is implied for 24.0', 'start'],
  [4, 'Ja\'Marr Chase', 'CIN', '23 targets for 29.2 last week, 29% target share, though Kansas City allows the fewest WR points', 'start'],
  [5, 'DeVonta Smith', 'PHI', 'Limited Wednesday (glute) after 8 targets on 87% of the snaps for 16.0 last week; 38% target share', 'start'],
  [6, 'Drake London', 'ATL', '11 targets for 22.8 last week, 29% target share, though Cleveland allows the 11th-fewest WR points and Atlanta is implied for 16.25', 'start'],
  [7, 'Carnell Tate', 'TEN', '22.1 and 30.7 the last two on 9 targets each; full practice Wednesday (shoulder), and Detroit allows the 10th-most WR points in a 54.5 total', 'start'],
  [8, 'Nico Collins', 'HOU', 'Washington allows the 14th-most WR points and Houston is implied for 23.75; 7 targets on 83% of the snaps last week, though for 4.5', 'start'],
  [9, 'Zay Flowers', 'BAL', '22.0 in Week 12, before the bye, 29% target share, though Tampa Bay allows the 12th-fewest WR points', 'start'],
  [10, 'Tetairoa McMillan', 'CAR', '10 targets for 22.4 last week, 25% target share; Carolina is implied for 25.5', 'start'],
  [11, 'Rome Odunze', 'CHI', '26.7 and 29.9 the last two; Chicago is implied for 28.0, though Miami allows the 7th-fewest WR points and 18 mph wind is forecast', 'start'],
  [12, 'Matthew Golden', 'GB', '9 targets for 25.6 last week, 28% target share, in a 49.5 total; limited Wednesday (ankle)', 'flex'],
  [13, 'Christian Watson', 'GB', '7 targets on 78% of the snaps for 20.3 last week, 18.4 a game; limited Wednesday (rib), and Buffalo allows the 8th-fewest WR points', 'flex'],
  [14, 'Chris Olave', 'NO', 'Carolina allows the 5th-most WR points and he has a 28% target share, though 7 targets for 1.9 last week with Spencer Rattler at quarterback', 'flex'],
  [15, 'Tee Higgins', 'CIN', 'If active. Limited Wednesday (hamstring) and has not played since Week 11; 18.4 a game, though Kansas City allows the fewest WR points', 'flex'],
  [16, 'Jameson Williams', 'DET', 'Tennessee allows the most WR points and Detroit is implied for 32.0, though 2 targets for 3.4 last week', 'flex'],
  [17, 'Jakobi Meyers', 'JAX', '15 targets on 92% of the snaps for 17.3 last week, 10 and 8 targets the two games before', 'flex'],
  [18, 'Stefon Diggs', 'WAS', 'Houston allows the 7th-most WR points, and Antonio Williams is out with Terry McLaurin on IR; 5 targets for 6.0 last week, and Wednesday was a rest day', 'flex'],
  [19, 'Garrett Wilson', 'NYJ', '28% target share and 13.4 a game, though 5 targets in each of his last two games and Denver allows the 6th-fewest WR points', 'flex'],
  [20, 'Emeka Egbuka', 'TB', 'Baltimore allows the 12th-most WR points; 23% target share, 7 targets for 10.7 last week, and Chris Godwin Jr. did not practice Wednesday', 'flex'],
  [21, 'Ladd McConkey', 'LAC', '9 targets for 17.2 last week with Justin Herbert back; the Raiders allow the 11th-most WR points', 'flex'],
  [22, 'Khalil Shakir', 'BUF', '7 targets for 20.0 last week, 20% target share; Buffalo is implied for 26.0 in a 49.5 total', 'flex'],
  [23, 'Malik Nabers', 'NYG', 'Limited Wednesday (heel); 27% target share, though 6 targets for 4.7 last week and Seattle allows the 2nd-fewest WR points', 'flex'],
  [24, 'KC Concepcion', 'CLE', '17.4 on 88% of the snaps last week, though on 3 targets; Atlanta allows the 9th-most WR points, and he was limited Wednesday (hamstring)', 'flex'],
  [25, 'Rashee Rice', 'KC', '7 targets on 74% of the snaps last week, his highest share in his last four games; full practice Wednesday (knee)', 'flex'],
  [26, 'Mike Evans', 'SF', 'If active. Did not practice Wednesday (Achilles); 6 targets on 66% of the snaps last week, 14.1 a game, and the Rams allow the 5th-fewest WR points', 'flex'],
  [27, 'DJ Moore', 'BUF', 'Buffalo is implied for 26.0 in a 49.5 total, and Green Bay allows the 13th-most WR points, though 3.5 and 7.5 the last two', 'flex'],
  [28, 'Luther Burden III', 'CHI', 'Chicago is implied for 28.0; 13.0 a game, though 6 targets on 52% of the snaps last week', 'flex'],
  [29, 'Deebo Samuel Sr.', 'SF', 'If active. Did not practice Wednesday (shoulder) after missing Week 13; 16.9 on 5 carries and 8 targets in his last game', 'flex'],
  [30, 'Parker Washington', 'JAX', 'If active. Questionable in our data and has not played since Week 11; 17 targets for 18.3 in his last game, 26% target share; WR30', 'flex'],
  [31, 'Pat Bryant', 'DEN', '31.5 on 8 targets last week, but on 61% of the snaps, and the Jets allow the 5th-fewest WR points; WR31', 'sit'],
  [32, 'Devaughn Vele', 'NO', '14.6, 11.7 and 12.0 the last three, but 5 targets last week with Spencer Rattler at quarterback; WR32', 'sit'],
  [33, 'DK Metcalf', 'PIT', '7 targets on 92% of the snaps last week and Jacksonville allows the 6th-most WR points, but 9.8 a game, and Pittsburgh is implied for 16.0; WR33', 'sit'],
];

const TE_ROWS = [
  [1, 'Brock Bowers', 'LV', 'If active. Limited Wednesday (ankle) and has not played since Week 10, though his coach expects him to play; 18.7 a game on a 26% target share', 'start'],
  [2, 'George Kittle', 'SF', '13.4, 18.4, 13.5 and 14.8 his last four; San Francisco is implied for 26.0, though the Rams allow the 3rd-fewest TE points', 'start'],
  [3, 'Isaiah Likely', 'NYG', '11 targets for 18.7 last week, 24% target share, 15.3 a game; full practice Wednesday (ankle)', 'start'],
  [4, 'Travis Kelce', 'KC', '7 targets in each of his last three games and 91% of the snaps last week; Cincinnati allows the 11th-most TE points, and Kansas City is implied for 25.0', 'start'],
  [5, 'Harold Fannin Jr.', 'CLE', 'If active. Did not practice Wednesday (groin); 9 targets on 82% of the snaps for 11.1 last week, 11.7 a game', 'start'],
  [6, 'T.J. Hockenson', 'MIN', '11.5, 18.3 and 10.8 the last three; Minnesota is implied for 22.0, though New England allows the 2nd-fewest TE points', 'start'],
  [7, 'Sam LaPorta', 'DET', '7 targets on 92% of the snaps last week; Detroit is implied for 32.0, the highest on the slate', 'start'],
  [8, 'Tyler Warren', 'IND', '9 targets on 86% of the snaps for 12.3 in Week 12, before the bye; 23% target share, though Philadelphia allows the 5th-fewest TE points', 'start'],
  [9, 'Dalton Kincaid', 'BUF', '7 targets for 14.1 last week, 10.0 a game, in a 49.5 total, though Green Bay allows the 4th-fewest TE points and he played 61% of the snaps', 'start'],
  [10, 'Dalton Schultz', 'HOU', 'Washington allows the 2nd-most TE points and Houston is implied for 23.75, though 2 targets for 1.5 last week', 'start'],
  [11, 'Kyle Pitts Sr.', 'ATL', 'Cleveland allows the 12th-most TE points; 5 or 6 targets in each of his last four games, though 7.6 a game, and limited Wednesday (foot); TE11', 'start'],
  [12, 'Cade Otton', 'TB', '11.0 and 9.8 the last two, on 91% of the snaps last week; Baltimore allows the 10th-most TE points; TE12', 'start'],
  [13, 'Mark Andrews', 'BAL', 'Tampa Bay allows the 7th-most TE points, but 3 targets in each of his last two games, for 3.4 and 4.0; TE13', 'sit'],
  [14, 'Pat Freiermuth', 'PIT', '6 targets for 12.8 last week, but Jacksonville allows the fewest TE points and Pittsburgh is implied for 16.0; TE14', 'sit'],
];

const DST_ROWS = [
  [1, 'Chicago Bears', 'CHI', 'Miami is implied for 12.5, the lowest on the slate, as a 15.5-point underdog, with Malik Willis still on IR; 18 last week', 'start'],
  [2, 'Seattle Seahawks', 'SEA', '17, 17 and 16 in three of the last four, 11.9 a game; the Giants are implied for 16.5', 'start'],
  [3, 'Minnesota Vikings', 'MIN', '12.2 a game; New England is implied for 17.5 with Tommy DeVito at quarterback and Drake Maye ruled out', 'start'],
  [4, 'Cleveland Browns', 'CLE', '9, 7, 11 and 13 the last four; Atlanta is implied for 16.25 with Andy Dalton first on the depth chart, in a 35.5 total, the lowest on the slate', 'start'],
  [5, 'Denver Broncos', 'DEN', '13, 9 and 15 the last three; the Jets are implied for 19.75', 'start'],
  [6, 'Jacksonville Jaguars', 'JAX', 'Pittsburgh is implied for 16.0, the second lowest on the slate, with Mason Rudolph first on the depth chart, though 4, 7, 4 and 2 the last four', 'start'],
  [7, 'San Francisco 49ers', 'SF', '10.6 a game; the Rams are implied for 20.5 with Puka Nacua and Davante Adams on IR', 'start'],
  [8, 'Pittsburgh Steelers', 'PIT', '11.3 a game, 31 and 11 the last two; the 38.5 total is the second lowest on the slate, though Jacksonville is implied for 22.5', 'start'],
];

const RULINGS = [
  [
    'C1',
    [
      ['Jared Goff', 'QB', 'DET', 'START', 'Detroit is implied for 32.0, the highest on the slate, in a 54.5 total, and Tennessee allows the most QB points; 18.3 a game.'],
    ],
  ],
  [
    'C2',
    [
      ['Brock Purdy', 'QB', 'SF', 'START', '29.3 last week, 23.1 a game; San Francisco is implied for 26.0, though the Rams allow the 7th-fewest QB points.'],
    ],
  ],
  [
    'C3',
    [
      ['Josh Allen', 'QB', 'BUF', 'START', '21.7 last week on 8 carries, 21.7 a game on 6.8 carries; Buffalo is implied for 26.0 in a 49.5 total, though Green Bay allows the 6th-fewest QB points.'],
    ],
  ],
  [
    'C4',
    [
      ['Joe Burrow', 'QB', 'CIN', 'START', 'Limited Wednesday (ankle); 23.5 a game, though 10.2 last week, Kansas City allows the 3rd-fewest QB points and light rain is likely.'],
    ],
  ],
  [
    'C5',
    [
      ['Caleb Williams', 'QB', 'CHI', 'START', '25.3 and 21.2 the last two; Chicago is implied for 28.0 as a 15.5-point favorite, though 18 mph wind is forecast in Miami.'],
    ],
  ],
  [
    'C6',
    [
      ['C.J. Stroud', 'QB', 'HOU', 'START', '20.1 a game and Washington allows the 8th-most QB points; Houston is implied for 23.75, though 11.8 last week.'],
    ],
  ],
  [
    'C7',
    [
      ['Cam Ward', 'QB', 'TEN', 'START', '19.1, 22.2, 24.4 and 26.1 his last four; Detroit allows the 2nd-most QB points in a 54.5 total, the highest on the slate.'],
    ],
  ],
  [
    'C8',
    [
      ['Patrick Mahomes', 'QB', 'KC', 'START', 'Full practice Wednesday (elbow); 18.6 a game and Kansas City is implied for 25.0, though 7.2 and 13.2 the last two and light rain is likely.'],
    ],
  ],
  [
    'C9',
    [
      ['Bryce Young', 'QB', 'CAR', 'START', '20.2 in each of the last two games, 17.6 a game; Carolina is implied for 25.5, and New Orleans allows the 13th-most QB points.'],
    ],
  ],
  [
    'C10',
    [
      ['Jordan Love', 'QB', 'GB', 'START', '23.8 last week, 19.1 a game, in a 49.5 total, the second highest on the slate, though Buffalo allows the 9th-fewest QB points and Christian Watson and Matthew Golden were limited Wednesday.'],
    ],
  ],
  [
    'C11',
    [
      ['Kirk Cousins', 'QB', 'MIN', 'START', '21.7 last week with 19 targets to Justin Jefferson; Minnesota is implied for 22.0 as a 4.5-point favorite Thursday, and New England allows the 15th-most QB points; QB11.'],
    ],
  ],
  [
    'C12',
    [
      ['Baker Mayfield', 'QB', 'TB', 'START', '19.1, 14.9 and 19.4 the last three on 6, 2 and 7 carries; Baltimore allows the 10th-most QB points, though 11.6 a game; QB12.'],
    ],
  ],
  [
    'C13',
    [
      ['Trevor Lawrence', 'QB', 'JAX', 'SIT', 'Pittsburgh allows the 4th-fewest QB points; 12.7, 16.4 and 10.6 the last three, 17.8 a game; QB13.'],
    ],
  ],
  [
    'C14',
    [
      ['Jayden Daniels', 'QB', 'WAS', 'SIT', 'Left Week 13 after 17% of the snaps and was limited Wednesday (ankle), though his coach expects full practices Thursday and Friday; 7.1 and 0.4 the last two; QB14.'],
      ['Marcus Mariota', 'QB', 'WAS', 'SIT', '19.5 on 83% of the snaps last week in relief; the starter only if Daniels sits.'],
    ],
  ],
  [
    'C15',
    [
      ['Sam Darnold', 'QB', 'SEA', 'SIT', 'The Giants allow the 5th-most QB points and Seattle is implied for 24.0, but 6.3 last week and 12.6 a game.'],
    ],
  ],
  [
    'C16',
    [
      ['Shedeur Sanders', 'QB', 'CLE', 'SIT', '22.7 and 21.9 on 10 and 11 carries in his two starts, with Deshaun Watson on IR, but Cleveland is implied for 19.25 in a 35.5 total, the lowest on the slate.'],
    ],
  ],
  [
    'C17',
    [
      ['Bo Nix', 'QB', 'DEN', 'SIT', '22.4 last week, but 11.5 and 1.5 the two games before, 13.8 a game.'],
    ],
  ],
  [
    'C18',
    [
      ['Justin Herbert', 'QB', 'LAC', 'SIT', 'The Raiders allow the 7th-most QB points, but 5.0 last week in his first game since Week 11, 11.4 a game.'],
    ],
  ],
  [
    'C19',
    [
      ['Joe Milton III', 'QB', 'PHI', 'SIT', 'The starter with Jalen Hurts on IR; Indianapolis allows the 9th-most QB points, but 9.8 last week, and 30.7 is his only game above 13.2 in four starts.'],
    ],
  ],
  [
    'C20',
    [
      ['Anthony Richardson Sr.', 'QB', 'IND', 'SIT', '17.4 on 13 carries and 100% of the snaps in Week 12, before the bye, and first on the depth chart; Indianapolis is implied for 20.0.'],
    ],
  ],
  [
    'C21',
    [
      ['Matthew Stafford', 'QB', 'LAR', 'SIT', '3.6 and 10.2 the last two, and Puka Nacua and Davante Adams are both on IR; the Rams are implied for 20.5.'],
    ],
  ],
  [
    'C22',
    [
      ['Fernando Mendoza', 'QB', 'LV', 'SIT', '12.0 in Week 12, before the bye, 12.7 a game; the Chargers allow the 12th-fewest QB points.'],
    ],
  ],
  [
    'C23',
    [
      ['Geno Smith', 'QB', 'NYJ', 'SIT', '13.5 in Week 12, before the bye, 14.1 a game; the Jets are implied for 19.75.'],
    ],
  ],
  [
    'C24',
    [
      ['Jacoby Brissett', 'QB', 'BAL', 'SIT', 'The starter with Lamar Jackson on IR; 14.4 in Week 12, before the bye, 13.7 a game; Tampa Bay allows the 5th-fewest QB points.'],
    ],
  ],
  [
    'C25',
    [
      ['J.J. McCarthy', 'QB', 'NYG', 'SIT', '14.0 last week, 11.5 a game; Seattle allows the 2nd-fewest QB points, and the Giants are implied for 16.5.'],
    ],
  ],
  [
    'C26',
    [
      ['Tommy DeVito', 'QB', 'NE', 'SIT', 'The starter Thursday with Drake Maye ruled out; 21.7 last week, but Minnesota allows the fewest QB points and New England is implied for 17.5.'],
    ],
  ],
  [
    'C27',
    [
      ['Mason Rudolph', 'QB', 'PIT', 'SIT', '13.6 on 100% of the snaps last week and first on the depth chart; Pittsburgh is implied for 16.0.'],
    ],
  ],
  [
    'C28',
    [
      ['Kyle McCord', 'QB', 'MIA', 'SIT', '10.8 last week, 9.1 a game in four starts with Malik Willis on IR; Miami is implied for 12.5, the lowest on the slate.'],
    ],
  ],
  [
    'C29',
    [
      ['Andy Dalton', 'QB', 'ATL', 'SIT', 'The starter, his coach said, with Michael Penix Jr. on IR; 10.4 on 95% of the snaps last week, and Atlanta is implied for 16.25.'],
    ],
  ],
  [
    'C30',
    [
      ['Spencer Rattler', 'QB', 'NO', 'SIT', '13.1 on 100% of the snaps last week with Tyler Shough listed as out in our data; New Orleans is implied for 20.0.'],
    ],
  ],
  [
    'C31',
    [
      ['Jalen Hurts', 'QB', 'PHI', 'OUT', 'On IR; the engine still projects 18.4.'],
    ],
  ],
  [
    'C32',
    [
      ['Deshaun Watson', 'QB', 'CLE', 'OUT', 'On IR after knee surgery Monday; the engine still projects 17.0.'],
    ],
  ],
  [
    'C33',
    [
      ['Tyler Shough', 'QB', 'NO', 'OUT', 'Listed as out in our data and did not practice Wednesday (shoulder); the engine still projects 16.8.'],
    ],
  ],
  [
    'C34',
    [
      ['Drake Maye', 'QB', 'NE', 'OUT', 'Ruled out for Thursday (fibula); the engine still projects 16.2.'],
    ],
  ],
  [
    'C35',
    [
      ['Malik Willis', 'QB', 'MIA', 'OUT', 'Still on IR, though he returned to limited practice Wednesday (groin); the engine still projects 14.7.'],
    ],
  ],
  [
    'C36',
    [
      ['Lamar Jackson', 'QB', 'BAL', 'OUT', 'On IR after right thumb surgery; the engine still projects 13.4.'],
    ],
  ],
  [
    'C37',
    [
      ['Jaxson Dart', 'QB', 'NYG', 'OUT', 'On IR; the engine still projects 13.3.'],
    ],
  ],
  [
    'C38',
    [
      ['Michael Penix Jr.', 'QB', 'ATL', 'OUT', 'Placed on IR Wednesday (shoulder); the engine still projects 9.9.'],
    ],
  ],
  [
    'C39',
    [
      ['Jahmyr Gibbs', 'RB', 'DET', 'START if active', 'Did not practice Wednesday (ankle), though his coach said he is improving; 29.4 a game on 21.7 carries, and Detroit is implied for 32.0, the highest on the slate.'],
      ['Sione Vaki', 'RB', 'DET', 'SIT', '9 carries on 38% of the snaps last week; a flex only if Gibbs sits.'],
    ],
  ],
  [
    'C40',
    [
      ['Chuba Hubbard', 'RB', 'CAR', 'START', '22.0 a game on 18.7 carries; Carolina is implied for 25.5 and New Orleans allows the 5th-most RB points, though 11 carries for 13.2 last week, and Wednesday was a rest day.'],
    ],
  ],
  [
    'C41',
    [
      ['Christian McCaffrey', 'RB', 'SF', 'START', '15 carries and 8 targets for 24.8 last week, 22.6 a game on a 19% target share, though the Rams allow the 2nd-fewest RB points.'],
    ],
  ],
  [
    'C42',
    [
      ['James Cook III', 'RB', 'BUF', 'START', '21.3 carries a game and Green Bay allows the 3rd-most RB points; Buffalo is implied for 26.0.'],
    ],
  ],
  [
    'C43',
    [
      ['Kenneth Walker III', 'RB', 'KC', 'START', '20 carries on 62% of the snaps for 19.0 last week in his first game since Week 9; 23.9 a game, and Kansas City is implied for 25.0.'],
      ['Emmett Johnson', 'RB', 'KC', 'SIT', '1 carry and 3 targets on 42% of the snaps last week with Walker back.'],
    ],
  ],
  [
    'C44',
    [
      ['Bijan Robinson', 'RB', 'ATL', 'START', '15 carries and 11 targets on 86% of the snaps last week, 19.9 a game, though Atlanta is implied for 16.25 and Cleveland allows the 8th-fewest RB points.'],
    ],
  ],
  [
    'C45',
    [
      ['Bucky Irving', 'RB', 'TB', 'START', '30 carries on 80% of the snaps for 20.8 last week, 19.1 a game, though Baltimore allows the 12th-fewest RB points.'],
    ],
  ],
  [
    'C46',
    [
      ['Jonathan Taylor', 'RB', 'IND', 'START', '21 carries on 89% of the snaps for 32.9 in Week 12, before the bye; 17.1 a game on 17.4 carries.'],
    ],
  ],
  [
    'C47',
    [
      ['Jonah Coleman', 'RB', 'DEN', 'START', '18 carries on 55% of the snaps for 16.3 last week, 34.9 and 15.2 the two games before; the Jets allow the 9th-most RB points.'],
      ['RJ Harvey', 'RB', 'DEN', 'SIT', '4 carries and 5 targets on 25% of the snaps for 17.6 last week, his first game since Week 7.'],
    ],
  ],
  [
    'C48',
    [
      ['Ashton Jeanty', 'RB', 'LV', 'START', '16.0 a game on 5.8 targets and an 18% target share; the Chargers allow the 7th-most RB points, and Las Vegas is implied for 23.0.'],
    ],
  ],
  [
    'C49',
    [
      ['Tony Pollard', 'RB', 'TEN', 'START', '37 carries on 92% of the snaps last week, for 11.7, with Tyjae Spears on IR; 14.8 a game, in a 54.5 total.'],
    ],
  ],
  [
    'C50',
    [
      ['Derrick Henry', 'RB', 'BAL', 'FLEX', '20 carries in Week 12, before the bye, and 18.2 carries a game; Baltimore is implied for 23.0, though Tampa Bay allows the 3rd-fewest RB points and he played 56% of the snaps.'],
      ['Justice Hill', 'RB', 'BAL', 'SIT', '8 carries and 3 targets on 44% of the snaps in Week 12.'],
    ],
  ],
  [
    'C51',
    [
      ['Zach Charbonnet', 'RB', 'SEA', 'FLEX', '23 carries for 26.5 last week, and Jadarian Price went on IR Wednesday; Seattle is implied for 24.0, though 9.6, 9.4 and 10.0 the three games before.'],
      ['Emanuel Wilson', 'RB', 'SEA', 'SIT', '14 carries on 32% of the snaps last week, but did not practice Wednesday (shoulder).'],
    ],
  ],
  [
    'C52',
    [
      ['Rhamondre Stevenson', 'RB', 'NE', 'FLEX', '17 carries and 5 targets on 84% of the snaps for 15.6 last week after 42.0, though Minnesota allows the 6th-fewest RB points and New England is implied for 17.5.'],
    ],
  ],
  [
    'C53',
    [
      ['D\'Andre Swift', 'RB', 'CHI', 'FLEX', 'Limited Wednesday (knee); Chicago is implied for 28.0 and Miami allows the 8th-most RB points, though 12 carries on 47% of the snaps for 3.5 last week.'],
      ['Kyle Monangai', 'RB', 'CHI', 'SIT', '12 carries on 38% of the snaps last week; behind Swift.'],
    ],
  ],
  [
    'C54',
    [
      ['Josh Jacobs', 'RB', 'GB', 'FLEX', '18 carries and 4 targets on 65% of the snaps last week in his first game since Week 9; limited Wednesday (finger).'],
    ],
  ],
  [
    'C55',
    [
      ['Blake Corum', 'RB', 'LAR', 'FLEX', '19 carries on 83% of the snaps last week and 32 the game before; Kyren Williams did not practice Wednesday, though San Francisco allows the 5th-fewest RB points.'],
      ['Kyren Williams', 'RB', 'LAR', 'SIT', 'Did not practice Wednesday (toe) after 4 carries on 57% of the snaps for 2.5 last week.'],
    ],
  ],
  [
    'C56',
    [
      ['Travis Etienne Jr.', 'RB', 'NO', 'FLEX', 'Carolina allows the most RB points; 17 carries for 13.4 last week, though on 40% of the snaps.'],
      ['Audric Estime', 'RB', 'NO', 'SIT', '19 carries on 49% of the snaps for 10.6 last week, but 0.4 targets a game.'],
      ['Alvin Kamara', 'RB', 'NO', 'SIT', '1 carry and 1 target on 8% of the snaps last week.'],
    ],
  ],
  [
    'C57',
    [
      ['Aaron Jones Sr.', 'RB', 'MIN', 'FLEX', '12.5, 11.3, 14.0 and 16.8 his last four, though on 42% of the snaps last week.'],
      ['Jordan Mason', 'RB', 'MIN', 'SIT', '14 carries on 46% of the snaps for 11.5 last week, but 7.8 a game on 1.3 targets.'],
    ],
  ],
  [
    'C58',
    [
      ['Omarion Hampton', 'RB', 'LAC', 'FLEX', 'The Raiders allow the 6th-most RB points, and Kimani Vidal is doubtful in our data; 16 carries on 54% of the snaps last week, though for 4.9.'],
      ['Kimani Vidal', 'RB', 'LAC', 'SIT', 'Did not practice Wednesday (knee) and is doubtful in our data.'],
    ],
  ],
  [
    'C59',
    [
      ['Quinshon Judkins', 'RB', 'CLE', 'FLEX if active', 'Did not practice Wednesday (concussion); 12 carries and 3 targets on 63% of the snaps last week, and Atlanta allows the 4th-most RB points.'],
      ['Dylan Sampson', 'RB', 'CLE', 'SIT', '4 carries and 2 targets on 32% of the snaps last week; a flex only if Judkins sits.'],
    ],
  ],
  [
    'C60',
    [
      ['Jacory Croskey-Merritt', 'RB', 'WAS', 'FLEX', '14 carries on 57% of the snaps for 11.9 last week, 15.7 in each of the two games before, though Houston allows the 10th-fewest RB points.'],
    ],
  ],
  [
    'C61',
    [
      ['Jaylen Warren', 'RB', 'PIT', 'FLEX', '18 carries and 3 targets on 79% of the snaps last week, and Rico Dowdle is in the concussion protocol, though Jacksonville allows the fewest RB points and Pittsburgh is implied for 16.0.'],
      ['Rico Dowdle', 'RB', 'PIT', 'SIT', 'In the concussion protocol after 2 carries on 11% of the snaps last week.'],
    ],
  ],
  [
    'C62',
    [
      ['Bhayshul Tuten', 'RB', 'JAX', 'FLEX if active', 'Questionable in our data and has not played since Week 11; 15.8 carries a game, though Pittsburgh allows the 14th-fewest RB points.'],
      ['Chris Rodriguez Jr.', 'RB', 'JAX', 'SIT', '7 carries on 27% of the snaps last week with Tuten out.'],
      ['Ameer Abdullah', 'RB', 'JAX', 'SIT', '12 carries on 48% of the snaps for 8.9 last week with Tuten out.'],
    ],
  ],
  [
    'C63',
    [
      ['Breece Hall', 'RB', 'NYJ', 'SIT', '11 carries on 35% of the snaps for 2.3 in Week 12, before the bye, when Braelon Allen played 61%; RB25.'],
      ['Braelon Allen', 'RB', 'NYJ', 'SIT', '13 carries on 61% of the snaps in Week 12, but for 8.4.'],
    ],
  ],
  [
    'C64',
    [
      ['Chase Brown', 'RB', 'CIN', 'SIT', '4 carries and 5 targets last week, and Kansas City allows the 4th-fewest RB points; RB26.'],
    ],
  ],
  [
    'C65',
    [
      ['Saquon Barkley', 'RB', 'PHI', 'SIT', '23.8 last week, but on 13 carries and 38% of the snaps, and 0.7 the game before; 9.7 a game; RB27.'],
    ],
  ],
  [
    'C66',
    [
      ['Woody Marks', 'RB', 'HOU', 'SIT', 'David Montgomery is on IR, but 10 carries and 3 targets on 53% of the snaps for 7.9 last week, and Washington allows the 9th-fewest RB points.'],
    ],
  ],
  [
    'C67',
    [
      ['Cam Skattebo', 'RB', 'NYG', 'SIT', 'Did not practice Wednesday (calf) after missing Week 13; Seattle allows the 7th-fewest RB points.'],
    ],
  ],
  [
    'C68',
    [
      ['Ollie Gordon II', 'RB', 'MIA', 'SIT', 'Did not practice Wednesday (ankle) after 7 carries on 34% of the snaps last week; Miami is implied for 12.5.'],
    ],
  ],
  [
    'C69',
    [
      ['De\'Von Achane', 'RB', 'MIA', 'OUT', 'On IR (knee); the engine still projects 13.5.'],
    ],
  ],
  [
    'C70',
    [
      ['David Montgomery', 'RB', 'HOU', 'OUT', 'Placed on IR Wednesday (foot); the engine still projects 8.6.'],
    ],
  ],
  [
    'C71',
    [
      ['Kenny Gainwell', 'RB', 'TB', 'OUT', 'On IR (shoulder); the engine still projects 8.3.'],
    ],
  ],
  [
    'C72',
    [
      ['Amon-Ra St. Brown', 'WR', 'DET', 'START', '30% target share and 19.3 a game; Detroit is implied for 32.0, and Tennessee allows the most WR points.'],
    ],
  ],
  [
    'C73',
    [
      ['Justin Jefferson', 'WR', 'MIN', 'START', '19 targets for 40.9 last week, 33% target share; New England allows the 3rd-most WR points.'],
    ],
  ],
  [
    'C74',
    [
      ['Jaxon Smith-Njigba', 'WR', 'SEA', 'START', '37% target share and 24.7 a game, though 3 targets on 62% of the snaps for 5.2 last week; Seattle is implied for 24.0.'],
    ],
  ],
  [
    'C75',
    [
      ['Ja\'Marr Chase', 'WR', 'CIN', 'START', '23 targets for 29.2 last week, 29% target share, though Kansas City allows the fewest WR points.'],
    ],
  ],
  [
    'C76',
    [
      ['DeVonta Smith', 'WR', 'PHI', 'START', 'Limited Wednesday (glute) after 8 targets on 87% of the snaps for 16.0 last week; 38% target share.'],
    ],
  ],
  [
    'C77',
    [
      ['Drake London', 'WR', 'ATL', 'START', '11 targets for 22.8 last week, 29% target share, though Cleveland allows the 11th-fewest WR points and Atlanta is implied for 16.25.'],
    ],
  ],
  [
    'C78',
    [
      ['Carnell Tate', 'WR', 'TEN', 'START', '22.1 and 30.7 the last two on 9 targets each; full practice Wednesday (shoulder), and Detroit allows the 10th-most WR points in a 54.5 total.'],
    ],
  ],
  [
    'C79',
    [
      ['Nico Collins', 'WR', 'HOU', 'START', 'Washington allows the 14th-most WR points and Houston is implied for 23.75; 7 targets on 83% of the snaps last week, though for 4.5.'],
    ],
  ],
  [
    'C80',
    [
      ['Zay Flowers', 'WR', 'BAL', 'START', '22.0 in Week 12, before the bye, 29% target share, though Tampa Bay allows the 12th-fewest WR points.'],
    ],
  ],
  [
    'C81',
    [
      ['Tetairoa McMillan', 'WR', 'CAR', 'START', '10 targets for 22.4 last week, 25% target share; Carolina is implied for 25.5.'],
    ],
  ],
  [
    'C82',
    [
      ['Rome Odunze', 'WR', 'CHI', 'START', '26.7 and 29.9 the last two; Chicago is implied for 28.0, though Miami allows the 7th-fewest WR points and 18 mph wind is forecast.'],
    ],
  ],
  [
    'C83',
    [
      ['Matthew Golden', 'WR', 'GB', 'FLEX', '9 targets for 25.6 last week, 28% target share, in a 49.5 total; limited Wednesday (ankle).'],
    ],
  ],
  [
    'C84',
    [
      ['Christian Watson', 'WR', 'GB', 'FLEX', '7 targets on 78% of the snaps for 20.3 last week, 18.4 a game; limited Wednesday (rib), and Buffalo allows the 8th-fewest WR points.'],
      ['Savion Williams', 'WR', 'GB', 'SIT', '1 target on 58% of the snaps last week.'],
    ],
  ],
  [
    'C85',
    [
      ['Chris Olave', 'WR', 'NO', 'FLEX', 'Carolina allows the 5th-most WR points and he has a 28% target share, though 7 targets for 1.9 last week with Spencer Rattler at quarterback.'],
      ['Devaughn Vele', 'WR', 'NO', 'SIT', '14.6, 11.7 and 12.0 the last three, but 5 targets last week with Spencer Rattler at quarterback; WR32.'],
    ],
  ],
  [
    'C86',
    [
      ['Tee Higgins', 'WR', 'CIN', 'FLEX if active', 'Limited Wednesday (hamstring) and has not played since Week 11; 18.4 a game, though Kansas City allows the fewest WR points.'],
      ['Andrei Iosivas', 'WR', 'CIN', 'SIT', '6 targets on 88% of the snaps for 7.5 last week with Higgins out.'],
    ],
  ],
  [
    'C87',
    [
      ['Jameson Williams', 'WR', 'DET', 'FLEX', 'Tennessee allows the most WR points and Detroit is implied for 32.0, though 2 targets for 3.4 last week.'],
    ],
  ],
  [
    'C88',
    [
      ['Jakobi Meyers', 'WR', 'JAX', 'FLEX', '15 targets on 92% of the snaps for 17.3 last week, 10 and 8 targets the two games before.'],
    ],
  ],
  [
    'C89',
    [
      ['Stefon Diggs', 'WR', 'WAS', 'FLEX', 'Houston allows the 7th-most WR points, and Antonio Williams is out with Terry McLaurin on IR; 5 targets for 6.0 last week, and Wednesday was a rest day.'],
    ],
  ],
  [
    'C90',
    [
      ['Garrett Wilson', 'WR', 'NYJ', 'FLEX', '28% target share and 13.4 a game, though 5 targets in each of his last two games and Denver allows the 6th-fewest WR points.'],
      ['Omar Cooper Jr.', 'WR', 'NYJ', 'SIT', 'Full practice Wednesday (ankle) but has not played since Week 9.'],
      ['Adonai Mitchell', 'WR', 'NYJ', 'SIT', '15.5 in Week 12, but on 4 targets and 65% of the snaps.'],
    ],
  ],
  [
    'C91',
    [
      ['Emeka Egbuka', 'WR', 'TB', 'FLEX', 'Baltimore allows the 12th-most WR points; 23% target share, 7 targets for 10.7 last week, and Chris Godwin Jr. did not practice Wednesday.'],
    ],
  ],
  [
    'C92',
    [
      ['Ladd McConkey', 'WR', 'LAC', 'FLEX', '9 targets for 17.2 last week with Justin Herbert back; the Raiders allow the 11th-most WR points.'],
    ],
  ],
  [
    'C93',
    [
      ['Khalil Shakir', 'WR', 'BUF', 'FLEX', '7 targets for 20.0 last week, 20% target share; Buffalo is implied for 26.0 in a 49.5 total.'],
    ],
  ],
  [
    'C94',
    [
      ['Malik Nabers', 'WR', 'NYG', 'FLEX', 'Limited Wednesday (heel); 27% target share, though 6 targets for 4.7 last week and Seattle allows the 2nd-fewest WR points.'],
    ],
  ],
  [
    'C95',
    [
      ['KC Concepcion', 'WR', 'CLE', 'FLEX', '17.4 on 88% of the snaps last week, though on 3 targets; Atlanta allows the 9th-most WR points, and he was limited Wednesday (hamstring).'],
    ],
  ],
  [
    'C96',
    [
      ['Rashee Rice', 'WR', 'KC', 'FLEX', '7 targets on 74% of the snaps last week, his highest share in his last four games; full practice Wednesday (knee).'],
    ],
  ],
  [
    'C97',
    [
      ['Mike Evans', 'WR', 'SF', 'FLEX if active', 'Did not practice Wednesday (Achilles); 6 targets on 66% of the snaps last week, 14.1 a game, and the Rams allow the 5th-fewest WR points.'],
    ],
  ],
  [
    'C98',
    [
      ['DJ Moore', 'WR', 'BUF', 'FLEX', 'Buffalo is implied for 26.0 in a 49.5 total, and Green Bay allows the 13th-most WR points, though 3.5 and 7.5 the last two.'],
    ],
  ],
  [
    'C99',
    [
      ['Luther Burden III', 'WR', 'CHI', 'FLEX', 'Chicago is implied for 28.0; 13.0 a game, though 6 targets on 52% of the snaps last week.'],
    ],
  ],
  [
    'C100',
    [
      ['Deebo Samuel Sr.', 'WR', 'SF', 'FLEX if active', 'Did not practice Wednesday (shoulder) after missing Week 13; 16.9 on 5 carries and 8 targets in his last game.'],
      ['Keenan Allen', 'WR', 'SF', 'SIT', '7 targets for 22.9 last week with Samuel out, but on 63% of the snaps; a flex only if Samuel sits.'],
    ],
  ],
  [
    'C101',
    [
      ['Parker Washington', 'WR', 'JAX', 'FLEX if active', 'Questionable in our data and has not played since Week 11; 17 targets for 18.3 in his last game, 26% target share; WR30.'],
      ['Josh Cameron', 'WR', 'JAX', 'SIT', '6 targets on 94% of the snaps for 3.5 last week with Washington out.'],
    ],
  ],
  [
    'C102',
    [
      ['Pat Bryant', 'WR', 'DEN', 'SIT', '31.5 on 8 targets last week, but on 61% of the snaps, and the Jets allow the 5th-fewest WR points; WR31.'],
      ['Jaylen Waddle', 'WR', 'DEN', 'SIT', '5 targets on 43% of the snaps last week.'],
    ],
  ],
  [
    'C103',
    [
      ['DK Metcalf', 'WR', 'PIT', 'SIT', '7 targets on 92% of the snaps last week and Jacksonville allows the 6th-most WR points, but 9.8 a game, and Pittsburgh is implied for 16.0; WR33.'],
    ],
  ],
  [
    'C104',
    [
      ['Josh Downs', 'WR', 'KC', 'SIT', '10 targets for 16.6 last week, but on 43% of the snaps.'],
      ['Xavier Worthy', 'WR', 'KC', 'SIT', '4 targets on 63% of the snaps last week, 7.3 a game.'],
    ],
  ],
  [
    'C105',
    [
      ['Xavier Hutchinson', 'WR', 'HOU', 'SIT', '7 targets on 80% of the snaps for 12.3 last week, but 3 targets in each of the two games before.'],
      ['Tank Dell', 'WR', 'HOU', 'SIT', 'Did not practice Wednesday (shoulder); 5 targets on 38% of the snaps last week.'],
    ],
  ],
  [
    'C106',
    [
      ['Jalen Coker', 'WR', 'CAR', 'SIT', '5 targets on 95% of the snaps last week, for 2.0.'],
    ],
  ],
  [
    'C107',
    [
      ['Caleb Douglas', 'WR', 'MIA', 'SIT', '6 targets for 11.0 last week, but Miami is implied for 12.5 and Chicago allows the 9th-fewest WR points.'],
    ],
  ],
  [
    'C108',
    [
      ['Jordan Addison', 'WR', 'MIN', 'SIT', '5 targets on 41% of the snaps last week in his first game since Week 9; full practice with no game status.'],
    ],
  ],
  [
    'C109',
    [
      ['Mack Hollins', 'WR', 'NE', 'SIT', '5 targets on 69% of the snaps last week; Minnesota allows the 3rd-fewest WR points, and New England is implied for 17.5.'],
    ],
  ],
  [
    'C110',
    [
      ['Makai Lemon', 'WR', 'PHI', 'SIT', '4 targets on 94% of the snaps last week, for 5.1.'],
    ],
  ],
  [
    'C111',
    [
      ['Malachi Fields', 'WR', 'NYG', 'SIT', '7 targets on 83% of the snaps last week, for 4.4; Seattle allows the 2nd-fewest WR points.'],
    ],
  ],
  [
    'C112',
    [
      ['Konata Mumpfield', 'WR', 'LAR', 'SIT', 'First on the Rams\' depth chart with Puka Nacua and Davante Adams on IR; 4 targets on 92% of the snaps last week.'],
    ],
  ],
  [
    'C113',
    [
      ['Cooper Kupp', 'WR', 'SEA', 'SIT', '1 target on 37% of the snaps last week.'],
    ],
  ],
  [
    'C114',
    [
      ['Tre Tucker', 'WR', 'LV', 'SIT', '2 targets in Week 12, before the bye; 10.1 a game.'],
    ],
  ],
  [
    'C115',
    [
      ['Jerry Jeudy', 'WR', 'CLE', 'SIT', '2 targets on 60% of the snaps last week; limited Wednesday (hip).'],
      ['Denzel Boston', 'WR', 'CLE', 'SIT', '1 target on 46% of the snaps last week; limited Wednesday (quadriceps).'],
    ],
  ],
  [
    'C116',
    [
      ['Chris Godwin Jr.', 'WR', 'TB', 'SIT', 'Did not practice Wednesday (shoulder); 5 targets on 52% of the snaps last week.'],
    ],
  ],
  [
    'C117',
    [
      ['Elic Ayomanor', 'WR', 'TEN', 'SIT', '2 targets on 62% of the snaps last week.'],
    ],
  ],
  [
    'C118',
    [
      ['Treylon Burks', 'WR', 'WAS', 'SIT', '3 targets on 79% of the snaps last week, even with Antonio Williams out.'],
    ],
  ],
  [
    'C119',
    [
      ['Puka Nacua', 'WR', 'LAR', 'OUT', 'On IR after surgery on his right knee; the engine still projects 23.4.'],
    ],
  ],
  [
    'C120',
    [
      ['Davante Adams', 'WR', 'LAR', 'OUT', 'On IR (hamstring), and his practice window will not open this week, his coach said; the engine still projects 15.3.'],
    ],
  ],
  [
    'C121',
    [
      ['Wan\'Dale Robinson', 'WR', 'TEN', 'OUT', 'On IR (ankle) and out for the season, his coach said; the engine still projects 10.5.'],
    ],
  ],
  [
    'C122',
    [
      ['Alec Pierce', 'WR', 'IND', 'OUT', 'On IR (heel) and not expected to practice this week; the engine still projects 10.3.'],
    ],
  ],
  [
    'C123',
    [
      ['Terry McLaurin', 'WR', 'WAS', 'OUT', 'On IR after surgery on a torn patellar tendon; the engine still projects 9.8.'],
    ],
  ],
  [
    'C124',
    [
      ['Antonio Williams', 'WR', 'WAS', 'OUT', 'Will not play Sunday, his coach said (knee); the engine still projects 9.3.'],
    ],
  ],
  [
    'C125',
    [
      ['A.J. Brown', 'WR', 'NE', 'OUT', 'On IR (hamstring); the engine still projects 8.6.'],
    ],
  ],
  [
    'C126',
    [
      ['Malik Washington', 'WR', 'MIA', 'OUT', 'On IR (knee); the engine still projects 8.3.'],
    ],
  ],
  [
    'C127',
    [
      ['Brock Bowers', 'TE', 'LV', 'START if active', 'Limited Wednesday (ankle) and has not played since Week 10, though his coach expects him to play; 18.7 a game on a 26% target share.'],
      ['Michael Mayer', 'TE', 'LV', 'SIT', '5 targets for 18.3 in Week 12 with Bowers out; a start only if Bowers sits.'],
    ],
  ],
  [
    'C128',
    [
      ['George Kittle', 'TE', 'SF', 'START', '13.4, 18.4, 13.5 and 14.8 his last four; San Francisco is implied for 26.0, though the Rams allow the 3rd-fewest TE points.'],
    ],
  ],
  [
    'C129',
    [
      ['Isaiah Likely', 'TE', 'NYG', 'START', '11 targets for 18.7 last week, 24% target share, 15.3 a game; full practice Wednesday (ankle).'],
    ],
  ],
  [
    'C130',
    [
      ['Travis Kelce', 'TE', 'KC', 'START', '7 targets in each of his last three games and 91% of the snaps last week; Cincinnati allows the 11th-most TE points, and Kansas City is implied for 25.0.'],
    ],
  ],
  [
    'C131',
    [
      ['Harold Fannin Jr.', 'TE', 'CLE', 'START if active', 'Did not practice Wednesday (groin); 9 targets on 82% of the snaps for 11.1 last week, 11.7 a game.'],
      ['Blake Whiteheart', 'TE', 'CLE', 'SIT', 'No targets on 46% of the snaps last week; no start even if Fannin sits.'],
    ],
  ],
  [
    'C132',
    [
      ['T.J. Hockenson', 'TE', 'MIN', 'START', '11.5, 18.3 and 10.8 the last three; Minnesota is implied for 22.0, though New England allows the 2nd-fewest TE points.'],
    ],
  ],
  [
    'C133',
    [
      ['Sam LaPorta', 'TE', 'DET', 'START', '7 targets on 92% of the snaps last week; Detroit is implied for 32.0, the highest on the slate.'],
    ],
  ],
  [
    'C134',
    [
      ['Tyler Warren', 'TE', 'IND', 'START', '9 targets on 86% of the snaps for 12.3 in Week 12, before the bye; 23% target share, though Philadelphia allows the 5th-fewest TE points.'],
    ],
  ],
  [
    'C135',
    [
      ['Dalton Kincaid', 'TE', 'BUF', 'START', '7 targets for 14.1 last week, 10.0 a game, in a 49.5 total, though Green Bay allows the 4th-fewest TE points and he played 61% of the snaps.'],
    ],
  ],
  [
    'C136',
    [
      ['Dalton Schultz', 'TE', 'HOU', 'START', 'Washington allows the 2nd-most TE points and Houston is implied for 23.75, though 2 targets for 1.5 last week.'],
    ],
  ],
  [
    'C137',
    [
      ['Kyle Pitts Sr.', 'TE', 'ATL', 'START', 'Cleveland allows the 12th-most TE points; 5 or 6 targets in each of his last four games, though 7.6 a game, and limited Wednesday (foot); TE11.'],
    ],
  ],
  [
    'C138',
    [
      ['Cade Otton', 'TE', 'TB', 'START', '11.0 and 9.8 the last two, on 91% of the snaps last week; Baltimore allows the 10th-most TE points; TE12.'],
    ],
  ],
  [
    'C139',
    [
      ['Mark Andrews', 'TE', 'BAL', 'SIT', 'Tampa Bay allows the 7th-most TE points, but 3 targets in each of his last two games, for 3.4 and 4.0; TE13.'],
    ],
  ],
  [
    'C140',
    [
      ['Pat Freiermuth', 'TE', 'PIT', 'SIT', '6 targets for 12.8 last week, but Jacksonville allows the fewest TE points and Pittsburgh is implied for 16.0; TE14.'],
    ],
  ],
  [
    'C141',
    [
      ['Tucker Kraft', 'TE', 'GB', 'SIT', '1.9, 2.9, 3.4 and 3.7 his last four, though on 97% of the snaps last week.'],
    ],
  ],
  [
    'C142',
    [
      ['AJ Barner', 'TE', 'SEA', 'SIT', '16.6 last week, but on 2 targets; 7.5 a game.'],
    ],
  ],
  [
    'C143',
    [
      ['Hunter Henry', 'TE', 'NE', 'SIT', '2 targets last week, and Minnesota allows the 6th-fewest TE points.'],
    ],
  ],
  [
    'C144',
    [
      ['Chig Okonkwo', 'TE', 'WAS', 'SIT', '6 targets for 3.2 last week; Houston allows the 9th-fewest TE points.'],
    ],
  ],
  [
    'C145',
    [
      ['Mike Gesicki', 'TE', 'CIN', 'SIT', 'Kansas City allows the 5th-most TE points, but 1 target on 25% of the snaps last week.'],
    ],
  ],
  [
    'C146',
    [
      ['Mason Taylor', 'TE', 'NYJ', 'SIT', 'Denver allows the 4th-most TE points, but 3 targets in Week 12 and 7.2 a game.'],
    ],
  ],
  [
    'C147',
    [
      ['Greg Dulcich', 'TE', 'MIA', 'SIT', '2 targets for 4.0 last week; Miami is implied for 12.5.'],
    ],
  ],
  [
    'C148',
    [
      ['Gunnar Helm', 'TE', 'TEN', 'SIT', 'Detroit allows the most TE points, but 1 target for 0.0 last week.'],
    ],
  ],
  [
    'C149',
    [
      ['Tyler Higbee', 'TE', 'LAR', 'SIT', '3 targets on 85% of the snaps last week.'],
    ],
  ],
  [
    'C150',
    [
      ['Evan Engram', 'TE', 'DEN', 'SIT', 'No targets last week.'],
    ],
  ],
  [
    'C151',
    [
      ['Brenton Strange', 'TE', 'JAX', 'SIT', 'Questionable in our data and missed Week 13; 5 targets on 58% of the snaps in Week 12.'],
    ],
  ],
  [
    'C152',
    [
      ['Darren Waller', 'TE', 'CAR', 'SIT', 'Did not practice Wednesday (knee); 3 targets in each of his last three games.'],
    ],
  ],
  [
    'C153',
    [
      ['Dallas Goedert', 'TE', 'PHI', 'SIT', 'Did not practice Wednesday (shoulder) after missing Week 13; 15% of the snaps in Week 12.'],
    ],
  ],
  [
    'C154',
    [
      ['David Njoku', 'TE', 'LAC', 'SIT', 'Did not practice Wednesday (shoulder); 5 targets on 50% of the snaps last week.'],
    ],
  ],
  [
    'C155',
    [
      ['Colston Loveland', 'TE', 'CHI', 'OUT', 'Listed as out in our data and did not practice Wednesday (knee); the engine still projects 9.9.'],
    ],
  ],
  [
    'C156',
    [
      ['Chicago Bears', 'DEF', 'CHI', 'START', 'Miami is implied for 12.5, the lowest on the slate, as a 15.5-point underdog, with Malik Willis still on IR; 18 last week.'],
    ],
  ],
  [
    'C157',
    [
      ['Seattle Seahawks', 'DEF', 'SEA', 'START', '17, 17 and 16 in three of the last four, 11.9 a game; the Giants are implied for 16.5.'],
    ],
  ],
  [
    'C158',
    [
      ['Minnesota Vikings', 'DEF', 'MIN', 'START', '12.2 a game; New England is implied for 17.5 with Tommy DeVito at quarterback and Drake Maye ruled out.'],
    ],
  ],
  [
    'C159',
    [
      ['Cleveland Browns', 'DEF', 'CLE', 'START', '9, 7, 11 and 13 the last four; Atlanta is implied for 16.25 with Andy Dalton first on the depth chart, in a 35.5 total, the lowest on the slate.'],
    ],
  ],
  [
    'C160',
    [
      ['Denver Broncos', 'DEF', 'DEN', 'START', '13, 9 and 15 the last three; the Jets are implied for 19.75.'],
    ],
  ],
  [
    'C161',
    [
      ['Jacksonville Jaguars', 'DEF', 'JAX', 'START', 'Pittsburgh is implied for 16.0, the second lowest on the slate, with Mason Rudolph first on the depth chart, though 4, 7, 4 and 2 the last four.'],
    ],
  ],
  [
    'C162',
    [
      ['San Francisco 49ers', 'DEF', 'SF', 'START', '10.6 a game; the Rams are implied for 20.5 with Puka Nacua and Davante Adams on IR.'],
    ],
  ],
  [
    'C163',
    [
      ['Pittsburgh Steelers', 'DEF', 'PIT', 'START', '11.3 a game, 31 and 11 the last two; the 38.5 total is the second lowest on the slate, though Jacksonville is implied for 22.5.'],
    ],
  ],
];

const DST_TABLE = [
  ['Chicago Bears', 'at MIA', '12.5', 'START (DST1)', 'Miami is implied for 12.5, the lowest on the slate, as a 15.5-point underdog, with Malik Willis still on IR; 18 last week.'],
  ['Seattle Seahawks', 'vs NYG', '16.5', 'START (DST2)', '17, 17 and 16 in three of the last four, 11.9 a game; the Giants are implied for 16.5.'],
  ['Minnesota Vikings', 'at NE', '17.5', 'START (DST3)', '12.2 a game; New England is implied for 17.5 with Tommy DeVito at quarterback and Drake Maye ruled out.'],
  ['Cleveland Browns', 'vs ATL', '16.25', 'START (DST4)', '9, 7, 11 and 13 the last four; Atlanta is implied for 16.25 with Andy Dalton first on the depth chart, in a 35.5 total, the lowest on the slate.'],
  ['Denver Broncos', 'at NYJ', '19.75', 'START (DST5)', '13, 9 and 15 the last three; the Jets are implied for 19.75.'],
  ['Jacksonville Jaguars', 'vs PIT', '16', 'START (DST6)', 'Pittsburgh is implied for 16.0, the second lowest on the slate, with Mason Rudolph first on the depth chart, though 4, 7, 4 and 2 the last four.'],
  ['San Francisco 49ers', 'vs LAR', '20.5', 'START (DST7)', '10.6 a game; the Rams are implied for 20.5 with Puka Nacua and Davante Adams on IR.'],
  ['Pittsburgh Steelers', 'at JAX', '22.5', 'START (DST8)', '11.3 a game, 31 and 11 the last two; the 38.5 total is the second lowest on the slate, though Jacksonville is implied for 22.5.'],
];

const INJ_OUT = [
  ['Jalen Hurts', 'QB', 'PHI', 'On IR; the engine still projects 18.4.', 'Joe Milton III (SIT) is the starter.', 'out', 'C31'],
  ['Deshaun Watson', 'QB', 'CLE', 'On IR after knee surgery Monday; the engine still projects 17.0.', 'Shedeur Sanders (SIT) is the starter.', 'out', 'C32'],
  ['Tyler Shough', 'QB', 'NO', 'Listed as out in our data and did not practice Wednesday (shoulder); the engine still projects 16.8.', 'Spencer Rattler (SIT) is next on the depth chart.', 'out', 'C33'],
  ['Drake Maye', 'QB', 'NE', 'Ruled out for Thursday (fibula); the engine still projects 16.2.', 'Tommy DeVito (SIT) is the starter Thursday.', 'out', 'C34'],
  ['Malik Willis', 'QB', 'MIA', 'Still on IR, though he returned to limited practice Wednesday (groin); the engine still projects 14.7.', 'Kyle McCord (SIT).', 'out', 'C35'],
  ['Lamar Jackson', 'QB', 'BAL', 'On IR after right thumb surgery; the engine still projects 13.4.', 'Jacoby Brissett (SIT) is the starter.', 'out', 'C36'],
  ['Jaxson Dart', 'QB', 'NYG', 'On IR; the engine still projects 13.3.', 'J.J. McCarthy (SIT).', 'out', 'C37'],
  ['Michael Penix Jr.', 'QB', 'ATL', 'Placed on IR Wednesday (shoulder); the engine still projects 9.9.', 'Andy Dalton (SIT) is the starter.', 'out', 'C38'],
  ['De\'Von Achane', 'RB', 'MIA', 'On IR (knee); the engine still projects 13.5.', 'Ollie Gordon II (SIT), who did not practice Wednesday.', 'out', 'C69'],
  ['David Montgomery', 'RB', 'HOU', 'Placed on IR Wednesday (foot); the engine still projects 8.6.', 'Woody Marks (SIT).', 'out', 'C70'],
  ['Kenny Gainwell', 'RB', 'TB', 'On IR (shoulder); the engine still projects 8.3.', 'Bucky Irving (START, RB7).', 'out', 'C71'],
  ['Puka Nacua', 'WR', 'LAR', 'On IR after surgery on his right knee; the engine still projects 23.4.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C119'],
  ['Davante Adams', 'WR', 'LAR', 'On IR (hamstring), and his practice window will not open this week, his coach said; the engine still projects 15.3.', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.', 'out', 'C120'],
  ['Wan\'Dale Robinson', 'WR', 'TEN', 'On IR (ankle) and out for the season, his coach said; the engine still projects 10.5.', 'Carnell Tate (START, WR7) and Elic Ayomanor (SIT).', 'out', 'C121'],
  ['Alec Pierce', 'WR', 'IND', 'On IR (heel) and not expected to practice this week; the engine still projects 10.3.', 'No Indianapolis receiver has a call.', 'out', 'C122'],
  ['Terry McLaurin', 'WR', 'WAS', 'On IR after surgery on a torn patellar tendon; the engine still projects 9.8.', 'Stefon Diggs (FLEX, WR18).', 'out', 'C123'],
  ['Antonio Williams', 'WR', 'WAS', 'Will not play Sunday, his coach said (knee); the engine still projects 9.3.', 'Stefon Diggs (FLEX, WR18) and Treylon Burks (SIT).', 'out', 'C124'],
  ['A.J. Brown', 'WR', 'NE', 'On IR (hamstring); the engine still projects 8.6.', 'Mack Hollins (SIT).', 'out', 'C125'],
  ['Malik Washington', 'WR', 'MIA', 'On IR (knee); the engine still projects 8.3.', 'Caleb Douglas (SIT).', 'out', 'C126'],
  ['Colston Loveland', 'TE', 'CHI', 'Listed as out in our data and did not practice Wednesday (knee); the engine still projects 9.9.', 'No other Chicago tight end has a call.', 'out', 'C155'],
];

const INJ_THU = [];

const INJ_INTL = [];

const INJ_ONE = [
  ['Jahmyr Gibbs', 'RB', 'DET', 'Did not practice Wednesday (ankle), though his coach said he is improving; 29.4 a game on 21.7 carries, and Detroit is implied for 32.0, the highest on the slate.', 'Sione Vaki (SIT), a flex only if Gibbs sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C39'],
  ['Quinshon Judkins', 'RB', 'CLE', 'Did not practice Wednesday (concussion); 12 carries and 3 targets on 63% of the snaps last week, and Atlanta allows the 4th-most RB points.', 'Dylan Sampson (SIT), a flex only if Judkins sits. Carry a back who kicks off at 4:05p or later.', 'gtd', 'C59'],
  ['Tee Higgins', 'WR', 'CIN', 'Limited Wednesday (hamstring) and has not played since Week 11; 18.4 a game, though Kansas City allows the fewest WR points.', 'Ja\'Marr Chase (START, WR4) and Andrei Iosivas (SIT). Carry a receiver who kicks off at 4:05p or later.', 'gtd', 'C86'],
  ['Harold Fannin Jr.', 'TE', 'CLE', 'Did not practice Wednesday (groin); 9 targets on 82% of the snaps for 11.1 last week, 11.7 a game.', 'Blake Whiteheart (SIT), no start even if Fannin sits. Carry a tight end who kicks off at 4:05p or later.', 'gtd', 'C131'],
  ['Jayden Daniels', 'QB', 'WAS', 'Left Week 13 after 17% of the snaps and was limited Wednesday (ankle), though his coach expects full practices Thursday and Friday; 7.1 and 0.4 the last two; QB14.', 'Marcus Mariota (SIT), the starter only if Daniels sits.', 'sit', 'C14'],
  ['Ollie Gordon II', 'RB', 'MIA', 'Did not practice Wednesday (ankle) after 7 carries on 34% of the snaps last week; Miami is implied for 12.5.', 'No Miami back has a start or flex call. Carry a back who kicks off at 4:05p or later.', 'sit', 'C68'],
  ['Omar Cooper Jr.', 'WR', 'NYJ', 'Full practice Wednesday (ankle) but has not played since Week 9.', 'Garrett Wilson (FLEX, WR19) and Adonai Mitchell (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C90'],
  ['Tank Dell', 'WR', 'HOU', 'Did not practice Wednesday (shoulder); 5 targets on 38% of the snaps last week.', 'Nico Collins (START, WR8) and Xavier Hutchinson (SIT). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C105'],
  ['Chris Godwin Jr.', 'WR', 'TB', 'Did not practice Wednesday (shoulder); 5 targets on 52% of the snaps last week.', 'Emeka Egbuka (FLEX, WR20). Carry a receiver who kicks off at 4:05p or later.', 'sit', 'C116'],
  ['Darren Waller', 'TE', 'CAR', 'Did not practice Wednesday (knee); 3 targets in each of his last three games.', 'No other Carolina tight end has a call. Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C152'],
  ['Dallas Goedert', 'TE', 'PHI', 'Did not practice Wednesday (shoulder) after missing Week 13; 15% of the snaps in Week 12.', 'No other Philadelphia tight end has a call. Carry a tight end who kicks off at 4:05p or later.', 'sit', 'C153'],
];

const INJ_LATE = [
  ['Mike Evans', 'WR', 'SF', 'Did not practice Wednesday (Achilles); 6 targets on 66% of the snaps last week, 14.1 a game, and the Rams allow the 5th-fewest WR points.', 'Keenan Allen (SIT). Carry a receiver who kicks off Sunday night or Monday.', 'gtd', 'C97'],
  ['Deebo Samuel Sr.', 'WR', 'SF', 'Did not practice Wednesday (shoulder) after missing Week 13; 16.9 on 5 carries and 8 targets in his last game.', 'Keenan Allen (SIT), a flex only if Samuel sits. Carry a receiver who kicks off Sunday night or Monday.', 'gtd', 'C100'],
  ['Brock Bowers', 'TE', 'LV', 'Limited Wednesday (ankle) and has not played since Week 10, though his coach expects him to play; 18.7 a game on a 26% target share.', 'Michael Mayer (SIT), a start only if Bowers sits. Carry a tight end who kicks off Sunday night or Monday.', 'gtd', 'C127'],
  ['Emanuel Wilson', 'RB', 'SEA', '14 carries on 32% of the snaps last week, but did not practice Wednesday (shoulder).', 'Zach Charbonnet (FLEX, RB13). Carry a back who kicks off Sunday night or Monday.', 'sit', 'C51'],
  ['Kyren Williams', 'RB', 'LAR', 'Did not practice Wednesday (toe) after 4 carries on 57% of the snaps for 2.5 last week.', 'Blake Corum (FLEX, RB17). Carry a back who kicks off Sunday night or Monday.', 'sit', 'C55'],
  ['Kimani Vidal', 'RB', 'LAC', 'Did not practice Wednesday (knee) and is doubtful in our data.', 'Omarion Hampton (FLEX, RB20). Carry a back who kicks off Sunday night or Monday.', 'sit', 'C58'],
  ['Cam Skattebo', 'RB', 'NYG', 'Did not practice Wednesday (calf) after missing Week 13; Seattle allows the 7th-fewest RB points.', 'No other Giants back has a call. Carry a back who kicks off Sunday night or Monday.', 'sit', 'C67'],
  ['David Njoku', 'TE', 'LAC', 'Did not practice Wednesday (shoulder); 5 targets on 50% of the snaps last week.', 'No other Chargers tight end has a call. Carry a tight end who kicks off Sunday night or Monday.', 'sit', 'C154'],
];

const INJ_NIGHT = [];

const INJ_MNF = [
  ['Bhayshul Tuten', 'RB', 'JAX', 'Questionable in our data and has not played since Week 11; 15.8 carries a game, though Pittsburgh allows the 14th-fewest RB points.', 'Chris Rodriguez Jr. (SIT) and Ameer Abdullah (SIT).', 'gtd', 'C62'],
  ['Parker Washington', 'WR', 'JAX', 'Questionable in our data and has not played since Week 11; 17 targets for 18.3 in his last game, 26% target share; WR30.', 'Jakobi Meyers (FLEX, WR17) and Josh Cameron (SIT).', 'gtd', 'C101'],
  ['Rico Dowdle', 'RB', 'PIT', 'In the concussion protocol after 2 carries on 11% of the snaps last week.', 'Jaylen Warren (FLEX, RB23).', 'sit', 'C61'],
  ['Brenton Strange', 'TE', 'JAX', 'Questionable in our data and missed Week 13; 5 targets on 58% of the snaps in Week 12.', 'No other Jacksonville tight end has a call.', 'sit', 'C151'],
];

// Matchup map rows are [team, opponent, qb, rb, wr, te]: the opposing defense's FPA rank, Weeks 1 to 13 (1 = most points allowed).
const MATCHUPS = [
  ['MIN', 'at NE', 15, 16, 3, 31],
  ['NE', 'vs MIN', 32, 27, 30, 27],
  ['ATL', 'at CLE', 25, 25, 22, 12],
  ['CLE', 'vs ATL', 11, 4, 9, 17],
  ['CHI', 'at MIA', 17, 8, 26, 8],
  ['MIA', 'vs CHI', 16, 14, 24, 26],
  ['DEN', 'at NYJ', 12, 9, 28, 13],
  ['NYJ', 'vs DEN', 20, 13, 27, 4],
  ['HOU', 'at WAS', 8, 24, 14, 2],
  ['WAS', 'vs HOU', 19, 23, 7, 24],
  ['IND', 'at PHI', 6, 18, 2, 28],
  ['PHI', 'vs IND', 9, 11, 15, 19],
  ['KC', 'at CIN', 14, 22, 19, 11],
  ['CIN', 'vs KC', 30, 29, 32, 5],
  ['NO', 'at CAR', 22, 1, 5, 20],
  ['CAR', 'vs NO', 13, 5, 20, 9],
  ['TB', 'at BAL', 10, 21, 12, 10],
  ['BAL', 'vs TB', 28, 30, 21, 7],
  ['TEN', 'at DET', 2, 17, 10, 1],
  ['DET', 'vs TEN', 1, 12, 1, 18],
  ['LAC', 'at LV', 7, 6, 11, 3],
  ['LV', 'vs LAC', 21, 7, 16, 22],
  ['LAR', 'at SF', 18, 28, 8, 16],
  ['SF', 'vs LAR', 26, 31, 28, 30],
  ['NYG', 'at SEA', 31, 26, 31, 25],
  ['SEA', 'vs NYG', 5, 20, 18, 14],
  ['BUF', 'at GB', 27, 3, 13, 29],
  ['GB', 'vs BUF', 24, 15, 25, 15],
  ['PIT', 'at JAX', 23, 32, 6, 32],
  ['JAX', 'vs PIT', 29, 19, 23, 23],
];

const SLOT = (slot) => GAMES.filter((g) => g.slot === slot).map((g) => <GameCard key={g.id} g={g} />);

const QB_NEXT = 'Sits and unranked: Marcus Mariota, Sam Darnold, Shedeur Sanders, Bo Nix, Justin Herbert, Joe Milton III, Anthony Richardson Sr., Matthew Stafford, Fernando Mendoza, Geno Smith, Jacoby Brissett, J.J. McCarthy, Tommy DeVito, Mason Rudolph, Kyle McCord, Andy Dalton and Spencer Rattler. Out: Jalen Hurts (18.4), Deshaun Watson (17.0), Tyler Shough (16.8), Drake Maye (16.2), Malik Willis (14.7), Lamar Jackson (13.4), Jaxson Dart (13.3) and Michael Penix Jr. (9.9). Trevor Lawrence (QB13) and Jayden Daniels (QB14) are ranked with sit rulings.';
const RB_NEXT = 'Sits: Woody Marks, Cam Skattebo, Ollie Gordon II, and the backups Sione Vaki, Emmett Johnson, RJ Harvey, Justice Hill, Emanuel Wilson, Kyle Monangai, Kyren Williams, Audric Estime, Alvin Kamara, Jordan Mason, Kimani Vidal, Dylan Sampson, Rico Dowdle, Chris Rodriguez Jr., Ameer Abdullah and Braelon Allen. Out: De\'Von Achane (13.5), David Montgomery (8.6) and Kenny Gainwell (8.3). Breece Hall (RB25), Chase Brown (RB26) and Saquon Barkley (RB27) are ranked with sit rulings.';
const WR_NEXT = 'Sits: Savion Williams, Andrei Iosivas, Omar Cooper Jr., Adonai Mitchell, Keenan Allen, Josh Cameron, Jaylen Waddle, Josh Downs, Xavier Worthy, Xavier Hutchinson, Tank Dell, Jalen Coker, Caleb Douglas, Jordan Addison, Mack Hollins, Makai Lemon, Malachi Fields, Konata Mumpfield, Cooper Kupp, Tre Tucker, Jerry Jeudy, Denzel Boston, Chris Godwin Jr., Elic Ayomanor and Treylon Burks. Out: Puka Nacua (23.4), Davante Adams (15.3), Wan\'Dale Robinson (10.5), Alec Pierce (10.3), Terry McLaurin (9.8), Antonio Williams (9.3), A.J. Brown (8.6) and Malik Washington (8.3). Pat Bryant (WR31), Devaughn Vele (WR32) and DK Metcalf (WR33) are ranked with sit rulings.';
const TE_NEXT = 'Sits: Michael Mayer, Blake Whiteheart, Tucker Kraft, AJ Barner, Hunter Henry, Chig Okonkwo, Mike Gesicki, Mason Taylor, Greg Dulcich, Gunnar Helm, Tyler Higbee, Evan Engram, Brenton Strange, Darren Waller, Dallas Goedert and David Njoku. Out: Colston Loveland (9.9). Mark Andrews (TE13) and Pat Freiermuth (TE14) are ranked with sit rulings.';
const DST_TIER_NEXT = 'Every D/ST in the top eight has a ruling. Kansas City faces Cincinnati at 22.5 and has 9.9 a game with 11 or more in each of its last four, a fallback if yours is gone.';

const ALREADY_OUT = ['Brian Robinson Jr. (ATL RB, IR)', 'Tyler Huntley (BAL QB, IR)', 'Joshua Palmer (BUF WR, IR)', 'Xavier Legette (CAR WR, IR)', 'Cole Kmet (CHI TE, IR)', 'Erick All Jr. (CIN TE, IR)', 'Isiah Pacheco (DET RB, IR, full practice Wednesday)', 'Jayden Reed (GB WR, IR)', 'Jaylin Noel (HOU WR, IR)', 'Jayden Higgins (HOU WR, IR)', 'Tyquan Thornton (KC WR, IR)', 'Jalen Royals (KC WR, IR)', 'Trey Lance (LAC QB, IR)', 'Davis Allen (LAR TE, IR)', 'Terrance Ferguson (LAR TE, IR)', 'Myles Price (MIN WR, ruled out Thursday)', 'TreVeyon Henderson (NE RB, IR)', 'Tyrone Tracy Jr. (NYG RB, IR, limited in practice Wednesday)', 'Tank Bigsby (PHI RB, IR, full practice Wednesday)', 'Dontayvion Wicks (PHI WR, IR)', 'Drew Lock (SEA QB, IR)', 'Jadarian Price (SEA RB, IR)', 'Ricky Pearsall (SF WR, IR)', 'Christian Kirk (SF WR, IR)', 'Tyjae Spears (TEN RB, IR)', 'Chimere Dike (TEN WR, IR)', 'Jeremy McNichols (WAS RB, out for the season)'];

// Handcuff rows are [team, starter and status, handcuff, verdict].

const HANDCUFFS = [
  ['DET', 'Jahmyr Gibbs: did not practice Wednesday (ankle).', 'Sione Vaki', 'SIT. 9 carries on 38% of the snaps last week; a flex only if Gibbs sits.'],
  ['CLE', 'Quinshon Judkins: did not practice Wednesday (concussion).', 'Dylan Sampson', 'SIT. 4 carries and 2 targets on 32% of the snaps last week; a flex only if Judkins sits.'],
  ['JAX', 'Bhayshul Tuten: questionable in our data, has not played since Week 11.', 'Chris Rodriguez Jr.', 'SIT. 7 carries on 27% of the snaps last week with Tuten out.'],
  ['KC', 'Kenneth Walker III: 20 carries on 62% of the snaps last week, his first game since Week 9.', 'Emmett Johnson', 'SIT. 1 carry and 3 targets on 42% of the snaps last week with Walker back.'],
  ['LAR', 'Blake Corum: 83% of the snaps last week.', 'Kyren Williams', 'SIT. Did not practice Wednesday (toe) after 4 carries on 57% of the snaps for 2.5 last week.'],
  ['PIT', 'Jaylen Warren: 79% of the snaps last week.', 'Rico Dowdle', 'SIT. In the concussion protocol after 2 carries on 11% of the snaps last week.'],
  ['CHI', 'D\'Andre Swift: limited Wednesday (knee), 47% of the snaps last week.', 'Kyle Monangai', 'SIT. 12 carries on 38% of the snaps last week; behind Swift.'],
  ['SEA', 'Zach Charbonnet: 57% of the snaps last week; Jadarian Price went on IR Wednesday.', 'Emanuel Wilson', 'SIT. 14 carries on 32% of the snaps last week, but did not practice Wednesday (shoulder).'],
  ['HOU', 'David Montgomery: placed on IR Wednesday (foot).', 'Woody Marks', 'SIT. David Montgomery is on IR, but 10 carries and 3 targets on 53% of the snaps for 7.9 last week, and Washington allows the 9th-fewest RB points.'],
  ['DEN', 'Jonah Coleman: 55% of the snaps last week.', 'RJ Harvey', 'SIT. 4 carries and 5 targets on 25% of the snaps for 17.6 last week, his first game since Week 7.'],
  ['LAC', 'Omarion Hampton: 54% of the snaps last week.', 'Kimani Vidal', 'SIT. Did not practice Wednesday (knee) and is doubtful in our data.'],
  ['MIN', 'Aaron Jones Sr.: 42% of the snaps last week.', 'Jordan Mason', 'SIT. 14 carries on 46% of the snaps for 11.5 last week, but 7.8 a game on 1.3 targets.'],
  ['NO', 'Travis Etienne Jr.: 40% of the snaps last week.', 'Audric Estime', 'SIT. 19 carries on 49% of the snaps for 10.6 last week, but 0.4 targets a game.'],
  ['BAL', 'Derrick Henry: 56% of the snaps in Week 12.', 'Justice Hill', 'SIT. 8 carries and 3 targets on 44% of the snaps in Week 12.'],
  ['NYJ', 'Breece Hall: 35% of the snaps in Week 12.', 'Braelon Allen', 'SIT. 13 carries on 61% of the snaps in Week 12, but for 8.4.'],
];

// IDP rows are [player, team, position, opponent, note].

const IDP_TABLE = [
  ['Nakobe Dean', 'LV', 'LB', 'vs LAC', '11.0 a game, 9.5, 15.0 and 9.5 in his last three before the bye'],
  ['Alex Singleton', 'DEN', 'LB', 'at NYJ', '10.5 a game, 12.0, 11.0 and 8.5 the last three'],
  ['Arvell Reese', 'NYG', 'LB', 'at SEA', '10.3 a game, though 7.5, 3.5 and 9.5 the last three'],
  ['David Bailey', 'NYJ', 'LB', 'vs DEN', '10.2 a game, 14.5 and 12.5 in his last two before the bye'],
  ['Evan Williams', 'GB', 'S', 'vs BUF (Sunday night)', '10.1 a game, 6.0, 8.5 and 9.5 in his last three games'],
  ['Josiah Trotter', 'TB', 'LB', 'at BAL', '10.0 a game, 11.0, 13.0 and 9.0 the last three'],
  ['Jacob Rodriguez', 'MIA', 'LB', 'vs CHI', '9.6 a game, 17.5, 14.0 and 9.0 the last three'],
];

const IDP_AVOID = 'Carson Schwesinger went on IR Tuesday (fibula, tibia), and Zack Baun is on IR (back). Blake Cashman is questionable for Thursday (back) after a full practice Wednesday. Greg Rousseau did not practice Wednesday (knee) and Ernest Jones IV was limited (knee); both are questionable in our data, so check them before you start them.';

const SLEEPERS = [
  ['Baker Mayfield', 'START, QB12. 19.1, 14.9 and 19.4 the last three on 6, 2 and 7 carries; Baltimore allows the 10th-most QB points, though 11.6 a game; QB12.', 'QB'],
  ['Zach Charbonnet', 'FLEX, RB13. 23 carries for 26.5 last week, and Jadarian Price went on IR Wednesday; Seattle is implied for 24.0, though 9.6, 9.4 and 10.0 the three games before.', 'RB'],
  ['Ladd McConkey', 'FLEX, WR21. 9 targets for 17.2 last week with Justin Herbert back; the Raiders allow the 11th-most WR points.', 'WR'],
  ['Khalil Shakir', 'FLEX, WR22. 7 targets for 20.0 last week, 20% target share; Buffalo is implied for 26.0 in a 49.5 total.', 'WR'],
  ['Tyler Warren', 'START, TE8. 9 targets on 86% of the snaps for 12.3 in Week 12, before the bye; 23% target share, though Philadelphia allows the 5th-fewest TE points.', 'TE'],
];

const FADES = [
  ['Trevor Lawrence', 'SIT, QB13. Pittsburgh allows the 4th-fewest QB points; 12.7, 16.4 and 10.6 the last three, 17.8 a game; QB13.', 'QB'],
  ['Chase Brown', 'SIT, RB26. 4 carries and 5 targets last week, and Kansas City allows the 4th-fewest RB points; RB26.', 'RB'],
  ['Breece Hall', 'SIT, RB25. 11 carries on 35% of the snaps for 2.3 in Week 12, before the bye, when Braelon Allen played 61%; RB25.', 'RB'],
  ['DK Metcalf', 'SIT, WR33. 7 targets on 92% of the snaps last week and Jacksonville allows the 6th-most WR points, but 9.8 a game, and Pittsburgh is implied for 16.0; WR33.', 'WR'],
  ['Tucker Kraft', 'SIT. 1.9, 2.9, 3.4 and 3.7 his last four, though on 97% of the snaps last week.', 'TE'],
];

const PIVOTS = [
  ['Jahmyr Gibbs out', 'Sione Vaki (SIT), a flex only if Gibbs sits. Carry a back who kicks off at 4:05p or later.'],
  ['Quinshon Judkins out', 'Dylan Sampson (SIT), a flex only if Judkins sits. Carry a back who kicks off at 4:05p or later.'],
  ['Bhayshul Tuten out', 'Chris Rodriguez Jr. (SIT) and Ameer Abdullah (SIT).'],
  ['Tee Higgins out', 'Ja\'Marr Chase (START, WR4) and Andrei Iosivas (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Mike Evans out', 'Keenan Allen (SIT). Carry a receiver who kicks off Sunday night or Monday.'],
  ['Deebo Samuel Sr. out', 'Keenan Allen (SIT), a flex only if Samuel sits. Carry a receiver who kicks off Sunday night or Monday.'],
  ['Parker Washington out', 'Jakobi Meyers (FLEX, WR17) and Josh Cameron (SIT).'],
  ['Brock Bowers out', 'Michael Mayer (SIT), a start only if Bowers sits. Carry a tight end who kicks off Sunday night or Monday.'],
  ['Harold Fannin Jr. out', 'Blake Whiteheart (SIT), no start even if Fannin sits. Carry a tight end who kicks off at 4:05p or later.'],
  ['Jalen Hurts out (already)', 'Joe Milton III (SIT) is the starter.'],
  ['Deshaun Watson out (already)', 'Shedeur Sanders (SIT) is the starter.'],
  ['Tyler Shough out (already)', 'Spencer Rattler (SIT) is next on the depth chart.'],
  ['Drake Maye out (already)', 'Tommy DeVito (SIT) is the starter Thursday.'],
  ['Malik Willis out (already)', 'Kyle McCord (SIT).'],
  ['Lamar Jackson out (already)', 'Jacoby Brissett (SIT) is the starter.'],
  ['Jaxson Dart out (already)', 'J.J. McCarthy (SIT).'],
  ['Michael Penix Jr. out (already)', 'Andy Dalton (SIT) is the starter.'],
  ['De\'Von Achane out (already)', 'Ollie Gordon II (SIT), who did not practice Wednesday.'],
  ['David Montgomery out (already)', 'Woody Marks (SIT).'],
  ['Kenny Gainwell out (already)', 'Bucky Irving (START, RB7).'],
  ['Puka Nacua out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Davante Adams out (already)', 'Konata Mumpfield (SIT). No Rams receiver has a start or flex call.'],
  ['Wan\'Dale Robinson out (already)', 'Carnell Tate (START, WR7) and Elic Ayomanor (SIT).'],
  ['Alec Pierce out (already)', 'No Indianapolis receiver has a call.'],
  ['Terry McLaurin out (already)', 'Stefon Diggs (FLEX, WR18).'],
  ['Antonio Williams out (already)', 'Stefon Diggs (FLEX, WR18) and Treylon Burks (SIT).'],
  ['A.J. Brown out (already)', 'Mack Hollins (SIT).'],
  ['Malik Washington out (already)', 'Caleb Douglas (SIT).'],
  ['Colston Loveland out (already)', 'No other Chicago tight end has a call.'],
];

const CHECK_THU = [
  ['Nobody on this card has an if-active call.', 'The Minnesota at New England starts are Kirk Cousins, Justin Jefferson, T.J. Hockenson and the Minnesota Vikings D/ST.'],
  ['Everyone else on the card.', 'Thursday locks first: make any swap between the 6:45p ET inactives and the 8:15p ET kickoff.'],
];

const CHECK_ONE = [
  ['Jahmyr Gibbs (DET RB).', 'Active: START. Out: Sione Vaki (SIT), a flex only if Gibbs sits. Carry a back who kicks off at 4:05p or later.'],
  ['Quinshon Judkins (CLE RB).', 'Active: FLEX. Out: Dylan Sampson (SIT), a flex only if Judkins sits. Carry a back who kicks off at 4:05p or later.'],
  ['Tee Higgins (CIN WR).', 'Active: FLEX. Out: Ja\'Marr Chase (START, WR4) and Andrei Iosivas (SIT). Carry a receiver who kicks off at 4:05p or later.'],
  ['Harold Fannin Jr. (CLE TE).', 'Active: START. Out: Blake Whiteheart (SIT), no start even if Fannin sits. Carry a tight end who kicks off at 4:05p or later.'],
  ['Sits either way.', 'Jayden Daniels, Ollie Gordon II, Omar Cooper Jr., Tank Dell, Chris Godwin Jr., Darren Waller and Dallas Goedert.'],
];

const CHECK_LATE = [
  ['Mike Evans (SF WR).', 'Active: FLEX. Out: Keenan Allen (SIT). Carry a receiver who kicks off Sunday night or Monday.'],
  ['Deebo Samuel Sr. (SF WR).', 'Active: FLEX. Out: Keenan Allen (SIT), a flex only if Samuel sits. Carry a receiver who kicks off Sunday night or Monday.'],
  ['Brock Bowers (LV TE).', 'Active: START. Out: Michael Mayer (SIT), a start only if Bowers sits. Carry a tight end who kicks off Sunday night or Monday.'],
  ['Sits either way.', 'Emanuel Wilson, Kyren Williams, Kimani Vidal, Cam Skattebo and David Njoku.'],
];

const CHECK_SNF = [
  ['Nobody on this card has an if-active call.', 'The Buffalo at Green Bay starts are Josh Allen, Jordan Love, James Cook III and Dalton Kincaid.'],
];

const CHECK_MNF = [
  ['Bhayshul Tuten (JAX RB).', 'Active: FLEX. Out: Chris Rodriguez Jr. (SIT) and Ameer Abdullah (SIT).'],
  ['Parker Washington (JAX WR).', 'Active: FLEX. Out: Jakobi Meyers (FLEX, WR17) and Josh Cameron (SIT).'],
  ['Sits either way.', 'Rico Dowdle and Brenton Strange.'],
  ['Everyone else on the card.', 'Monday is the last window, so a scratch here has no later game to pivot to.'],
];

const Body = () => (
  <>
    <HeroBanner />

    <Lead>
      Fifteen games, Thursday through Monday. Arizona and Dallas are on bye, so 30 teams play. The Thursday opener is Minnesota at New England at 8:15p ET, and Pittsburgh at Jacksonville closes the week Monday at 8:15p ET.
      Deshaun Watson is on IR after knee surgery Monday, and Shedeur Sanders is the starter in Cleveland. Tyler Shough is listed as out in our data (shoulder). Puka Nacua and Davante Adams are on IR. Every call is here.
    </Lead>

    <Note title="Read this first">
      <strong>Lines are from our database as of Dec 10, 8:13am ET. Weather as of 6:08am ET. Practice notes are the Wednesday reports. Minnesota and New England have their final Thursday-game report. The Sunday and Monday teams had posted no game statuses at writing, so a status for one of their players is from the data feed and reads &quot;in our data&quot;.</strong>{' '}
      Baltimore, Indianapolis, Las Vegas and the Jets were off in Week 13, so their last game is Week 12.
      News since last week&apos;s report:
      <Box component="ul" sx={{ pl: 2.5, m: '8px 0 0 !important' }}>
        <li>Minnesota at New England (Thursday): Drake Maye (fibula) is ruled out and Tommy DeVito starts. Minnesota receiver Myles Price is out. No other skill player on either team has a game status, and Jordan Addison practiced in full. A.J. Brown is on IR.</li>
        <li>Detroit: Jahmyr Gibbs did not practice Wednesday (ankle), and his coach said he is improving.</li>
        <li>Atlanta: Michael Penix Jr. went on IR Wednesday (shoulder), and Andy Dalton is the starter.</li>
        <li>Cleveland: Deshaun Watson is on IR after knee surgery Monday, and Shedeur Sanders is the starter. Quinshon Judkins (concussion) and Harold Fannin Jr. (groin) did not practice Wednesday.</li>
        <li>Washington: Jayden Daniels left Week 13 after 17% of the snaps and was limited Wednesday (ankle). His coach expects full practices Thursday and Friday. Antonio Williams will not play Sunday (knee), his coach said.</li>
        <li>Houston: David Montgomery went on IR Wednesday (foot). Tank Dell did not practice (shoulder).</li>
        <li>Miami: Malik Willis returned to limited practice Wednesday (groin) but is still on IR. Ollie Gordon II did not practice (ankle).</li>
        <li>San Francisco: Mike Evans (Achilles) and Deebo Samuel Sr. (shoulder) did not practice Wednesday. Samuel missed Week 13.</li>
        <li>Las Vegas: Brock Bowers was limited Wednesday (ankle) and has not played since Week 10. His coach expects him to play.</li>
        <li>Kansas City: Kenneth Walker III had 20 carries in his first game since Week 9, and Emmett Johnson had 1.</li>
        <li>The Rams: Kyren Williams did not practice Wednesday (toe). Puka Nacua and Davante Adams are on IR, and Adams&apos;s practice window will not open this week.</li>
        <li>Cincinnati: Tee Higgins was limited Wednesday (hamstring) and has not played since Week 11. Joe Burrow was limited (ankle).</li>
        <li>Seattle: Jadarian Price went on IR Wednesday, and Emanuel Wilson did not practice (shoulder).</li>
        <li>Jacksonville (Monday night): Bhayshul Tuten and Parker Washington have not played since Week 11, Brenton Strange missed Week 13, and all three are questionable in our data.</li>
        <li>The Giants: Cam Skattebo did not practice Wednesday (calf) after missing Week 13. Malik Nabers was limited (heel).</li>
        <li>Green Bay: Josh Jacobs (finger), Christian Watson (rib) and Matthew Golden (ankle) were limited Wednesday.</li>
        <li>New Orleans: Tyler Shough is listed as out in our data and did not practice Wednesday (shoulder). Spencer Rattler started Week 13.</li>
        <li>Pittsburgh: Rico Dowdle is in the concussion protocol.</li>
      </Box>
      Re-check the Thursday through Monday reports and the inactives before you lock anything. Every window below says
      when the inactives drop. Every time on this page is Eastern.
    </Note>

    <P>
      Scoring is PPR. Arizona and Dallas are on bye, so 30 teams play.
      Where an engine projection is a placeholder (an injured or inactive player the model still scores),
      I say so and lean on usage.
    </P>
    <RailList
      items={[
        ['FPA rank', '1 means the defense allows the most points to that position (a good matchup), 32 the fewest (tough). Weeks 1 to 13.'],
        ['Verdicts', 'START, FLEX, SIT and OUT are the rulings. "If active" calls are void if the player does not appear, and they sit in the game-time group of each card.'],
        ['Tiers', 'QB 14, RB 27, WR 33, TE 14 and D/ST 8, in the order I rank them. A player ranked without a ruling says so.'],
        ['Ruling links', 'Every call on a card links to its Darkness Ruling (C1 to C163) with the reason.'],
      ]}
    />

    <JumpGrid games={GAMES} />

    <H2>The Slate Board</H2>
    <P>
      Every game, in kickoff order with Thursday first: line, total, weather and both implied totals on
      one scale. Filled bars are the favorites. Tennessee at Detroit has the highest total, 54.5, then
      Buffalo at Green Bay at 49.5 and Kansas City at Cincinnati at 47.5. Atlanta at Cleveland has the lowest, 35.5,
      then Pittsburgh at Jacksonville at 38.5 and Minnesota at New England at 39.5.
      Detroit (32.0) and Chicago (28.0) have the highest implied totals, then Buffalo and San Francisco at 26.0,
      Carolina (25.5), Kansas City (25.0) and Seattle (24.0). Miami has the lowest, 12.5, then Pittsburgh at 16.0,
      Atlanta (16.25), the Giants at 16.5 and New England at 17.5. Chicago (-15.5), Detroit (-9.5), Seattle (-7.5)
      and Jacksonville (-6.5) are the biggest favorites, then Carolina and San Francisco at -5.5.
      Six of the 15 favorites are on the road: Chicago -15.5 at Miami, Minnesota -4.5 at New England, Denver -3 at the Jets,
      Houston -3 at Washington, Kansas City -2.5 at Cincinnati and Buffalo -2.5 at Green Bay.
    </P>
    <SlateBoard games={GAMES} />
    <P>
      Detroit and Las Vegas play indoors. Rain is likely in two 1:00p games: Cincinnati (48F, 7 mph wind,
      92% chance of light rain) and Cleveland (49F, 14 mph wind, 80% chance of light rain). Miami is 80F with
      18 mph wind and a 33% chance of showers and thunderstorms. Seattle has a 54% chance of light rain at 47F,
      Jacksonville a 47% chance of rain showers at 68F Monday night, and Carolina a 23% chance of light rain at 57F.
      Green Bay is 31F and mostly clear Sunday night, and New England 38F and partly cloudy Thursday night.
      The Jets, Washington, Philadelphia, Baltimore and San Francisco are dry (53F to 58F and sunny).
      The rain in Cincinnati and the wind in Miami are already counted in the rulings for those games.
    </P>

    <H2>The Matchup Map</H2>
    <P>
      Every offense playing this week, by the defense it faces. Each number is that defense&apos;s rank in fantasy points allowed to the position over Weeks 1 to 13: 1 allows the most, 32 the fewest. Green cells are top-eight matchups, red cells bottom-eight. The softest draws: Detroit&apos;s passing game against Tennessee (1st to quarterbacks and to receivers), Tennessee&apos;s against Detroit (2nd to quarterbacks, 1st to tight ends), the New Orleans backs against Carolina (1st), the Indianapolis receivers against Philadelphia (2nd) and the Houston tight ends against Washington (2nd).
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
        ['Engine placeholders', 'Hurts, Watson, Shough, Maye, Willis, Lamar Jackson, Dart, Penix, Achane, Montgomery, Gainwell, Nacua, Adams, Wan\'Dale Robinson, Pierce, McLaurin, Antonio Williams, A.J. Brown, Malik Washington and Loveland carry a projection. Each has an OUT ruling here, so the projection is a placeholder.'],
        ['Byes', 'Arizona and Dallas are on bye, so 30 teams play.'],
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
      Minnesota at New England kicks off at 8:15p ET, outdoors at Gillette Stadium. Inactives drop about 6:45p ET Thursday.
    </P>
    {SLOT('thu')}

    <H2>The 1:00p Window</H2>
    <P>
      Nine games at 1:00p ET: Atlanta at Cleveland, Chicago at Miami, Denver at the Jets, Houston at Washington, Indianapolis at Philadelphia, Kansas City at Cincinnati, New Orleans at Carolina, Tampa Bay at Baltimore and Tennessee at Detroit. Nothing kicks between 1:00p and 4:05p, so a 1:00p decision needs a 4:05p-or-later swap on your bench. Inactives drop about 11:30a ET. Rain is likely in Cincinnati (48F, 7 mph wind, 92% chance of light rain) and Cleveland (49F, 14 mph wind, 80% chance of light rain). Miami is 80F with 18 mph wind and a 33% chance of showers and thunderstorms.
    </P>
    {SLOT('one')}

    <H2>Late Window</H2>
    <P>
      Three games. The Chargers at Las Vegas kick off at 4:05p, and the Rams at San Francisco and the Giants at Seattle kick off at 4:25p. Inactives drop about 2:35p ET for the 4:05p game and about 2:55p ET for the 4:25p games. Las Vegas plays indoors, and Seattle has a 54% chance of light rain at 47F.
    </P>
    {SLOT('late')}

    <H2>Prime Time</H2>
    <P>
      Sunday night is Buffalo at Green Bay at 8:20p ET. Inactives drop about 6:50p ET Sunday, and Green Bay is 31F and mostly clear.
      Monday night is Pittsburgh at Jacksonville at 8:15p ET, the last window. Inactives drop about 6:45p ET Monday,
      and Jacksonville has a 47% chance of rain showers at 68F. The Sunday and Monday teams had posted no game statuses at writing, so hold both reads loosely.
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
      for Week 14 and nothing else. A handcuff with no ruling gets no call.
    </P>
    <Table aria-label="Week 14 handcuff board">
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
      is expected to score. The two lowest opposing implied totals on the slate are Miami (12.5) and Pittsburgh (16), faced by the Chicago and Jacksonville defenses.
    </P>
    <Table aria-label="Week 14 D/ST streaming board">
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
    <Table aria-label="Week 14 IDP streamers">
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
      One hundred and sixty-three rulings, C1 to C163, and 193 calls inside them. Each one is here with
      its reason.
    </P>
    {RULINGS.map((r) => <RulingCard key={r[0]} r={r} />)}

    <H2>Inactives Checklist</H2>
    <P>
      Windows are Eastern time. Thursday is the first window, so start there.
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
