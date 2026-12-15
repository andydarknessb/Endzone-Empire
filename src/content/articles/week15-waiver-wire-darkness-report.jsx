import React from 'react';
import { Box } from '@mui/material';
import {
  Lead, P, H2, H3, UL, OL, LI, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Tag } from '../../components/public/kit/ArticleBits';
import { PriorityCard, FaabLadder, OpponentChart, PlayoffRunway } from './darkness-report-parts';

// Body only: the frontmatter lives in week15-waiver-wire-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the cards, charts and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.

function HeroBanner() {
  // Round one: five claim slots. ONE to THREE (the Big Three, green) feed the top round-two slot,
  // FOUR and FIVE feed the bottom one. Geometry comes from the index, so swapping labels moves nothing.
  const slots = [
    { label: 'RICHARDSON', fill: '#2fd97b' },
    { label: 'PACHECO', fill: '#2fd97b' },
    { label: 'R. SANDERS', fill: '#2fd97b' },
    { label: 'DARNOLD', fill: '#7eaaff' },
    { label: 'HURST', fill: '#7eaaff' },
  ];
  const row = (i) => 66 + i * 28; // top edge of round-one slot i
  const mid = (i) => row(i) + 12; // centre line of slot i
  const top2 = (mid(0) + mid(2)) / 2; // round-two slot fed by slots 0 to 2 (106)
  const bot2 = (mid(3) + mid(4)) / 2; // round-two slot fed by slots 3 and 4 (176)
  const fin = (top2 + bot2) / 2; // round-three slot and trophy (141)
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk15ww-hero-title wk15ww-hero-desc"
    >
      <title id="wk15ww-hero-title">Week 15 Waiver Wire: The Darkness Report, Playoff Edition</title>
      <desc id="wk15ww-hero-desc">
        A night field with a playoff bracket. Five claim slots on the left, top to bottom Anthony
        Richardson Sr., Isiah Pacheco, Raheim Sanders, Sam Darnold and Ted Hurst III, feed through
        Week 16 and Week 17 rounds to a gold trophy, over the headline Week 15 Waiver Wire, Playoff
        Edition. The first three are the Big Three.
      </desc>
      <defs>
        <linearGradient id="wk15ww-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#060910" />
          <stop offset="0.55" stopColor="#0c1424" />
          <stop offset="1" stopColor="#161027" />
        </linearGradient>
        <radialGradient id="wk15ww-glow" gradientUnits="userSpaceOnUse" cx="715" cy="141" r="300">
          <stop offset="0" stopColor="#f5c451" stopOpacity="0.2" />
          <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wk15ww-halo" gradientUnits="userSpaceOnUse" cx="715" cy="141" r="54">
          <stop offset="0" stopColor="#f5c451" stopOpacity="0.45" />
          <stop offset="1" stopColor="#f5c451" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="800" height="300" fill="url(#wk15ww-bg)" />
      <rect width="800" height="300" fill="url(#wk15ww-glow)" />
      <text x="400" y="30" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="12" letterSpacing="4">THE DARKNESS REPORT</text>
      <text x="135" y="56" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="10" letterSpacing="2">WK 15</text>
      <text x="390" y="56" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="10" letterSpacing="2">WK 16</text>
      <text x="580" y="56" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="10" letterSpacing="2">WK 17</text>
      {slots.map((s, i) => (
        <g key={s.label}>
          <rect x="60" y={row(i)} width="150" height="24" rx="4" fill={s.fill} fillOpacity="0.14" />
          <rect x="60" y={row(i)} width="4" height="24" rx="2" fill={s.fill} />
          <text x="76" y={row(i) + 16} fill={s.fill} fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="11" letterSpacing="1.5">{s.label}</text>
        </g>
      ))}
      <g fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5">
        <path d={`M210,${mid(0)} H270 V${mid(2)} H210 M210,${mid(1)} H270 M270,${top2} H330`} />
        <path d={`M210,${mid(3)} H270 V${mid(4)} H210 M270,${bot2} H330`} />
        <path d={`M450,${top2} H485 V${bot2} H450 M485,${fin} H520 M640,${fin} H688`} />
      </g>
      <rect x="330" y={top2 - 14} width="120" height="28" rx="6" fill="none" stroke="rgba(126,170,255,0.35)" strokeWidth="1.5" />
      <rect x="330" y={bot2 - 14} width="120" height="28" rx="6" fill="none" stroke="rgba(126,170,255,0.35)" strokeWidth="1.5" />
      <rect x="520" y={fin - 20} width="120" height="40" rx="8" fill="none" stroke="#f5c451" strokeWidth="1.5" />
      <circle cx="715" cy="141" r="54" fill="url(#wk15ww-halo)" />
      <path d="M689,118 C678,117 673,124 673,131 C673,137 680,140 694,140" fill="none" stroke="#f5c451" strokeWidth="4.5" />
      <path d="M741,118 C752,117 757,124 757,131 C757,137 750,140 736,140" fill="none" stroke="#f5c451" strokeWidth="4.5" />
      <path d="M687,112 H743 C743,135 730,147 715,147 C700,147 687,135 687,112 Z" fill="#f5c451" />
      <rect x="709" y="145" width="12" height="16" fill="#f5c451" />
      <rect x="694" y="160" width="42" height="10" rx="2" fill="#f5c451" />
      <rect x="120" y="222" width="560" height="64" rx="14" fill="rgba(3,8,20,0.84)" stroke="rgba(245,196,81,0.35)" />
      <text x="400" y="253" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="24" letterSpacing="1">WEEK 15 WAIVER WIRE</text>
      <text x="400" y="274" textAnchor="middle" fill="#f5c451" fontFamily="system-ui, sans-serif" fontWeight="600" fontSize="12" letterSpacing="1.5">PLAYOFF EDITION &middot; BIG THREE &middot; RUNWAY &middot; D/ST &middot; IDP &middot; RECEIPTS</text>
    </Box>
  );
}

const BIG_THREE = [
  {
    id: 'anthony-richardson-sr', rank: 1, name: 'Anthony Richardson Sr.', pos: 'QB', team: 'IND', matchup: 'at TEN',
    min: 10, max: 15, rostered: '11.7% rostered', window: 'Season', windowTone: 'var(--success)',
    take: 'Richardson went 19 of 31 for 210 yards and 3 TDs in the 27-0 win at Philadelphia, with 9 carries for 61 yards, worth 26.5 points. He has made two starts this season and scored 16.9 and 26.5. Indianapolis is at Tennessee as a 1.5-point favorite, implied for 24.5, and the Titans have allowed the most fantasy points per game to quarterbacks.',
    pro: "He has run for 53 and 61 yards in his two starts, he is first on Indianapolis's chart, and he is at 11.7% rostered.",
    con: 'It is two starts. Alec Pierce is on IR, Jonathan Taylor had 31 carries on Sunday, and the runway gets harder: Cincinnati in Week 16, then at Cleveland in Week 17.',
  },
  {
    id: 'isiah-pacheco', rank: 2, name: 'Isiah Pacheco', pos: 'RB', team: 'DET', matchup: 'at MIN',
    min: 8, max: 12, rostered: '26.3% rostered', window: 'If Gibbs sits', windowTone: 'var(--warning)',
    take: 'Pacheco ran 15 times for 57 yards and caught a pass for 20 in the 31-24 win over Tennessee, his first game of the season. Jahmyr Gibbs was inactive with an ankle injury and is listed questionable. Sione Vaki left in the third quarter and is in the concussion protocol. Detroit is at Minnesota on Sunday night as a 3.5-point underdog, implied for 21.0.',
    pro: "He had 15 of the 23 carries by Detroit's running backs in his first game off IR, both backs ahead of him or beside him are on the injury report, and he is at 26.3% rostered.",
    con: 'Gibbs practiced last Friday and said he "felt really good" before he was inactive, so this window can close. Minnesota has allowed the second-fewest fantasy points per game to running backs.',
  },
  {
    id: 'raheim-sanders', rank: 3, name: 'Raheim Sanders', pos: 'RB', team: 'CLE', matchup: 'at NYG',
    min: 6, max: 10, rostered: '4.5% rostered', window: 'If Judkins sits', windowTone: 'var(--warning)',
    take: 'Raheim Sanders ran 24 times for 107 yards and 2 TDs in the 27-13 win over Atlanta, worth 22.7 points. Cleveland ruled Quinshon Judkins out of that game on Friday with a concussion, and Judkins is listed questionable. Cleveland is at the Giants as a 2.5-point underdog, implied for 18.5.',
    pro: "He had 24 of the 34 carries by Cleveland's running backs, he scored twice, and he is at 4.5% rostered.",
    con: 'He had 4 carries the week before, and he did not have a target on Sunday. Dylan Sampson had 10 carries and 6 catches in the same game, and if Judkins plays this is a bench spot.',
  },
];

// Bid ranges, % of a $100 budget. Big Three first, then the top of the priced board.
const LADDER = [
  ['Anthony Richardson Sr.', 'QB', 10, 15, true],
  ['Isiah Pacheco', 'RB', 8, 12, true],
  ['Raheim Sanders', 'RB', 6, 10, true],
  ['Sam Darnold', 'QB', 6, 10, false],
  ['Ted Hurst III', 'WR', 5, 8, false],
  ['Baker Mayfield', 'QB', 5, 8, false],
  ['Pat Bryant', 'WR', 4, 7, false],
  ['Tommy Tremble', 'TE', 3, 5, false],
  ['Xavier Hutchinson', 'WR', 3, 5, false],
  ['Cade Otton', 'TE', 3, 5, false],
];

// Implied points for the offense each defense faces. Lower is better for the defense.
const DST_TARGETS = [
  { def: 'SEA', opp: 'PHI', pts: 14, kind: 'stream' },
  { def: 'KC', opp: 'NE', pts: 14, kind: 'stream' },
  { def: 'GB', opp: 'MIA', pts: 15, kind: 'stream' },
  { def: 'TB', opp: 'NO', pts: 18, kind: 'stream' },
  { def: 'WSH', opp: 'ATL', pts: 18, kind: 'stream' },
  { def: 'PIT', opp: 'BAL', pts: 18, kind: 'stream' },
  { def: 'SF', opp: 'LAC', pts: 19, kind: 'stream' },
  { def: 'DEN', opp: 'LV', pts: 19.5, kind: 'stream' },
  { def: 'LV', opp: 'DEN', pts: 26, kind: 'avoid' },
  { def: 'CIN', opp: 'CAR', pts: 26, kind: 'avoid' },
  { def: 'BUF', opp: 'CHI', pts: 27, kind: 'avoid' },
  { def: 'DAL', opp: 'LAR', pts: 27.5, kind: 'avoid' },
  { def: 'MIA', opp: 'GB', pts: 28.5, kind: 'avoid' },
  { def: 'CAR', opp: 'CIN', pts: 29.5, kind: 'avoid' },
  { def: 'CHI', opp: 'BUF', pts: 29.5, kind: 'avoid' },
  { def: 'LAC', opp: 'SF', pts: 30.5, kind: 'avoid' },
];

const RUNWAY_WEEKS = ['Wk 15', 'Wk 16', 'Wk 17'];

// Weeks 15 to 17 opponents, each with that defense's rank in points allowed to the position. 1 is the softest.
const RUNWAY = [
  ['Anthony Richardson Sr.', 'QB', [['at TEN', 1], ['vs CIN', 14], ['at CLE', 25]]],
  ['Isiah Pacheco', 'RB', [['at MIN', 31], ['vs NYG', 21], ['at CHI', 12]]],
  ['Raheim Sanders', 'RB', [['at NYG', 21], ['at BAL', 22], ['vs IND', 14]]],
  ['Sam Darnold', 'QB', [['at PHI', 6], ['vs LAR', 27], ['at CAR', 13]]],
  ['Ted Hurst III', 'WR', [['vs NO', 19], ['at ATL', 13], ['vs LAR', 29]]],
  ['Baker Mayfield', 'QB', [['vs NO', 9], ['at ATL', 11], ['vs LAR', 27]]],
  ['Pat Bryant', 'WR', [['at LV', 7], ['vs BUF', 18], ['at NE', 4]]],
  ['Tommy Tremble', 'TE', [['vs CIN', 10], ['at PIT', 26], ['vs SEA', 23]]],
  ['Xavier Hutchinson', 'WR', [['vs JAX', 11], ['at PHI', 2], ['at GB', 6]]],
  ['Cade Otton', 'TE', [['vs NO', 7], ['at ATL', 15], ['vs LAR', 29]]],
  ['Spencer Rattler', 'QB', [['at TB', 28], ['vs ARI', 7], ['at ATL', 11]]],
  ['Shedeur Sanders', 'QB', [['at NYG', 5], ['at BAL', 8], ['vs IND', 15]]],
  ['Justin Herbert', 'QB', [['vs SF', 22], ['at MIA', 17], ['vs KC', 30]]],
  ['Kaytron Allen', 'RB', [['at GB', 5], ['vs LAC', 6], ['vs BUF', 13]]],
  ['Quentin Johnston', 'WR', [['vs SF', 14], ['at MIA', 26], ['vs KC', 32]]],
  ['Juwan Johnson', 'TE', [['at TB', 6], ['vs ARI', 5], ['at ATL', 15]]],
  ['Harrison Wallace III', 'WR', [['vs NYJ', 27], ['at NO', 19], ['vs LV', 7]]],
  ['Gunnar Helm', 'TE', [['vs IND', 19], ['at LV', 3], ['vs PIT', 26]]],
];

// Weeks 15 to 17 opponents for each D/ST, with that offense's rank in points allowed to defenses. 1 is the softest.
const DST_RUNWAY = [
  ['Seattle', 'DEF', [['at PHI', 4], ['vs LAR', 22], ['at CAR', 23]]],
  ['Kansas City', 'DEF', [['vs NE', 12], ['vs SF', 31], ['at LAC', 1]]],
  ['Green Bay', 'DEF', [['vs MIA', 1], ['at CHI', 24], ['vs HOU', 25]]],
  ['Tampa Bay', 'DEF', [['vs NO', 7], ['at ATL', 4], ['vs LAR', 22]]],
  ['Washington', 'DEF', [['vs ATL', 4], ['at MIN', 7], ['at JAX', 28]]],
  ['Pittsburgh', 'DEF', [['vs BAL', 16], ['vs CAR', 23], ['at TEN', 14]]],
  ['San Francisco', 'DEF', [['at LAC', 1], ['at KC', 26], ['vs PHI', 4]]],
  ['Denver', 'DEF', [['at LV', 17], ['vs BUF', 28], ['at NE', 12]]],
  ['NY Jets', 'DEF', [['at ARI', 6], ['vs NE', 12], ['vs MIN', 7]]],
  ['Cleveland', 'DEF', [['at NYG', 11], ['at BAL', 16], ['vs IND', 3]]],
];

const Body = () => (
  <>
    <HeroBanner />
    <Lead>
      The fantasy playoffs start this week, and the wire did not take the week off. Detroit played without Jahmyr Gibbs, Cleveland played without Quinshon Judkins, Green Bay lost Tucker Kraft, and Jacksonville announced after Monday night&apos;s game that Trevor Lawrence is in the concussion protocol. Anthony Richardson Sr. threw 3 TDs in a 27-0 win at Philadelphia and is at 11.7% rostered. Last week&apos;s Big Three went 2 for 3. No team is on bye, and the budget you do not spend is worth nothing once your season ends. Let&apos;s spend it.
    </Lead>
    <P>
      Every bid below is a percentage of a $100 FAAB budget, and every range runs higher than this column usually prints, because unspent budget does not carry into next season. The league is half-PPR with one quarterback slot and a superflex. Rostered figures come from our own snapshot, taken early Tuesday. Lines are ESPN&apos;s as of Tuesday. Injury statuses are our database as of Tuesday with Monday&apos;s reporting layered on, and where the two disagree I trust the database and say so. No team is on bye. Thursday night is San Francisco at the Chargers at 8:15 p.m. ET. Saturday has two games: Seattle at Philadelphia at 5:00 p.m. ET and Chicago at Buffalo at 8:20 p.m. ET. Sunday has the 1:00, 4:05 and 4:25 p.m. ET kickoffs, then Detroit at Minnesota at night. Monday night is New England at Kansas City. Week 14 snap counts are not in our data yet, so I quote yards, catches, targets, target share and points, plus carries from ESPN&apos;s box scores. The matchup ranks in the two Playoff Runway charts are points allowed per game through Week 14, and 1 means the most allowed.
    </P>

    <H2>The Big Three</H2>
    <P>
      Richardson for the matchup, Pacheco and Raheim Sanders for the carries. Richardson is priced for a superflex league. In a one-quarterback league he is a 3&ndash;5% streamer and Pacheco is your first claim. All three play on Sunday, so none of these claims is racing Thursday night&apos;s kickoff or Saturday&apos;s two games.
    </P>
    {BIG_THREE.map((p) => <PriorityCard key={p.id} p={p} />)}
    <H3>Not in the Big Three: Darnold and Hurst</H3>
    <P>
      Sam Darnold and Ted Hurst III are fourth and fifth on the board. Darnold threw 5 TDs on 18 passes in the 38-10 win over the Giants and is at 38.7% rostered, down from the 57.3% this column printed a week ago. Hurst caught 6 passes for 75 yards and 2 TDs on 9 targets at Baltimore, and he has 16 catches for 214 yards and 4 TDs in his last four games. In a superflex league, Darnold goes ahead of Raheim Sanders. If you roster Gibbs, Pacheco goes ahead of everybody, and if you roster Judkins, Raheim Sanders does.
    </P>

    <H2>The FAAB Ladder</H2>
    <P>
      The top of the priced board on one scale. Highlighted bars are the Big Three. These ranges run higher than the same players would have cost in October. A dollar you keep is a dollar you wasted.
    </P>
    <FaabLadder ladder={LADDER} />

    <H2>The Playoff Runway</H2>
    <P>
      A playoff claim has to last three weeks, so here is every board name&apos;s schedule through Week 17. Each cell is the opponent and that defense&apos;s rank in fantasy points allowed per game to the player&apos;s position through Week 14, in PPR scoring. 1 is the softest matchup and 32 is the hardest.
    </P>
    <PlayoffRunway
      label="Playoff runway: Weeks 15 to 17 opponents for the offensive board, with each defense's rank in points allowed to the position"
      weeks={RUNWAY_WEEKS}
      rows={RUNWAY}
    />
    <P>
      Three things to read off it. The longest runways belong to Shedeur Sanders (5, 8 and 15), Kaytron Allen (5, 6 and 13), Xavier Hutchinson (11, 2 and 6) and Juwan Johnson (6, 5 and 15). Richardson and Darnold are one-week buys with a cliff: Richardson goes from 1 to 14 to 25, and Darnold goes from 6 to 27 in Week 16. And if your league plays its final in Week 17, Hurst, Mayfield and Otton all meet the Rams that week, at 29, 27 and 29.
    </P>

    <H2>The Full Board</H2>
    <P>
      Window is how long the role should last. Season means no starter is coming back to take it, and &quot;If X sits&quot; means exactly that. Rostered% is our snapshot, so a name at 45% is already in almost half the leagues out there.
    </P>
    <Table aria-label="Week 15 offensive waiver board">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Why</TH><TH scope="col">Wk 15</TH><TH scope="col">Window</TH><TH scope="col">Bid</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Anthony Richardson Sr.</strong></TD><TD>QB</TD><TD>IND</TD><TD>210 yards, 3 TDs and 61 rushing yards, worth 26.5.</TD><TD>at TEN</TD><TD>Season</TD><TD>10&ndash;15%</TD><TD>11.7%</TD></TR>
        <TR><TD>2</TD><TD><strong>Isiah Pacheco</strong></TD><TD>RB</TD><TD>DET</TD><TD>15 carries for 57 in his first game. Gibbs is listed questionable.</TD><TD>at MIN</TD><TD>If Gibbs sits</TD><TD>8&ndash;12%</TD><TD>26.3%</TD></TR>
        <TR><TD>3</TD><TD><strong>Raheim Sanders</strong></TD><TD>RB</TD><TD>CLE</TD><TD>24 carries for 107 and 2 TDs with Judkins ruled out.</TD><TD>at NYG</TD><TD>If Judkins sits</TD><TD>6&ndash;10%</TD><TD>4.5%</TD></TR>
        <TR><TD>4</TD><TD><strong>Sam Darnold</strong></TD><TD>QB</TD><TD>SEA</TD><TD>234 yards and 5 TDs on 18 passes, worth 29.4.</TD><TD>at PHI (Sat)</TD><TD>Season</TD><TD>6&ndash;10%</TD><TD>38.7%</TD></TR>
        <TR><TD>5</TD><TD><strong>Ted Hurst III</strong></TD><TD>WR</TD><TD>TB</TD><TD>6 for 75 and 2 TDs on 9 targets, a 21% share.</TD><TD>vs NO</TD><TD>Season</TD><TD>5&ndash;8%</TD><TD>3.4%</TD></TR>
        <TR><TD>6</TD><TD><strong>Baker Mayfield</strong></TD><TD>QB</TD><TD>TB</TD><TD>19.1, 14.9, 19.4 and 28.2 in his last four games.</TD><TD>vs NO</TD><TD>Season</TD><TD>5&ndash;8%</TD><TD>28.6%</TD></TR>
        <TR><TD>7</TD><TD><strong>Pat Bryant</strong></TD><TD>WR</TD><TD>DEN</TD><TD>4 for 79 and a TD on 6 targets after 27.5 the week before.</TD><TD>at LV</TD><TD>Season</TD><TD>4&ndash;7%</TD><TD>42.7%</TD></TR>
        <TR><TD>8</TD><TD><strong>Tommy Tremble</strong></TD><TD>TE</TD><TD>CAR</TD><TD>5 for 87 and 2 TDs on 7 targets with Waller inactive.</TD><TD>vs CIN</TD><TD>If Waller sits</TD><TD>3&ndash;5%</TD><TD>2.2%</TD></TR>
        <TR><TD>9</TD><TD><strong>Xavier Hutchinson</strong></TD><TD>WR</TD><TD>HOU</TD><TD>6 for 47 and a TD on 10 targets, a 20% share.</TD><TD>vs JAX</TD><TD>Season</TD><TD>3&ndash;5%</TD><TD>25.0%</TD></TR>
        <TR><TD>10</TD><TD><strong>Cade Otton</strong></TD><TD>TE</TD><TD>TB</TD><TD>9 for 65 and a TD on 9 targets, a 21% share.</TD><TD>vs NO</TD><TD>Season</TD><TD>3&ndash;5%</TD><TD>27.9%</TD></TR>
        <TR><TD>11</TD><TD><strong>Spencer Rattler</strong></TD><TD>QB</TD><TD>NO</TD><TD>327 yards, 2 passing TDs and 2 rushing TDs, worth 30.9.</TD><TD>at TB</TD><TD>While Shough is out</TD><TD>3&ndash;5%</TD><TD>1.4%</TD></TR>
        <TR><TD>12</TD><TD><strong>Shedeur Sanders</strong></TD><TD>QB</TD><TD>CLE</TD><TD>22.7, 21.9 and 15.7 in his three starts.</TD><TD>at NYG</TD><TD>Season</TD><TD>3&ndash;5%</TD><TD>27.4%</TD></TR>
        <TR><TD>13</TD><TD><strong>Justin Herbert</strong></TD><TD>QB</TD><TD>LAC</TD><TD>272 yards, 3 passing TDs and a rushing TD, worth 32.6.</TD><TD>vs SF (Thu)</TD><TD>Superflex stream</TD><TD>2&ndash;4%</TD><TD>31.1%</TD></TR>
        <TR><TD>14</TD><TD><strong>Kaytron Allen</strong></TD><TD>RB</TD><TD>MIA</TD><TD>15 carries for 55 with Gordon inactive.</TD><TD>at GB</TD><TD>If Gordon sits</TD><TD>2&ndash;4%</TD><TD>1.0%</TD></TR>
        <TR><TD>15</TD><TD><strong>Quentin Johnston</strong></TD><TD>WR</TD><TD>LAC</TD><TD>5 for 136 and a TD on 8 targets, a 32% share.</TD><TD>vs SF (Thu)</TD><TD>Stream</TD><TD>2&ndash;4%</TD><TD>19.8%</TD></TR>
        <TR><TD>16</TD><TD><strong>Juwan Johnson</strong></TD><TD>TE</TD><TD>NO</TD><TD>6 for 70 on 8 targets, a 24% share.</TD><TD>at TB</TD><TD>Stream</TD><TD>2&ndash;4%</TD><TD>23.2%</TD></TR>
        <TR><TD>17</TD><TD><strong>Harrison Wallace III</strong></TD><TD>WR</TD><TD>ARI</TD><TD>10 for 114 on a 42% share before the bye.</TD><TD>vs NYJ</TD><TD>Season</TD><TD>2&ndash;4%</TD><TD>6.2%</TD></TR>
        <TR><TD>18</TD><TD><strong>Gunnar Helm</strong></TD><TD>TE</TD><TD>TEN</TD><TD>8 for 63 on 10 targets, a 26% share.</TD><TD>vs IND</TD><TD>Stream</TD><TD>1&ndash;3%</TD><TD>2.0%</TD></TR>
      </TBody>
    </Table>
    <P>
      Four of these bids hang on an injury report. Pacheco needs Gibbs out, Raheim Sanders needs Judkins out, Tremble needs Darren Waller out and Kaytron Allen needs Ollie Gordon II out. The Chargers play Thursday night, so the Herbert and Johnston claims have to clear first, and Darnold plays Saturday.
    </P>
    <P>
      Off the board, for a dollar if your wire is thin: Laquon Treadwell (IND WR, 0.5%) caught 5 for 56 on 7 targets, a 24% share, he is first on Indianapolis&apos;s chart, and Tennessee has allowed the most fantasy points per game to wide receivers. Kalif Raymond (CHI WR, 4.8%) caught 4 for 55 and a TD on 7 targets, a 30% share, and Chicago plays Saturday night at Buffalo in the game with the week&apos;s highest total, 56.5. Mason Taylor (NYJ TE, 2.9%) caught 4 for 54 on 5 targets. Dylan Sampson (CLE RB, 52.6%) had 10 carries for 45 yards and 6 catches for 56. Jalen McMillan (TB WR, 6.6%) caught 3 for 22 and a TD on 4 targets. Jonnu Smith (GB TE, 0.1%) is first on Green Bay&apos;s chart with Tucker Kraft out, and he did not have a catch on 1 target against Buffalo.
    </P>
    <P>
      Three stashes: Quinn Ewers (JAX QB, under 0.1%) is second on Jacksonville&apos;s chart, and Trevor Lawrence is in the concussion protocol. Malik Willis (MIA QB, 5.1%) is on IR, and Jeff Hafley said Monday that Willis will be evaluated over the next few days before a decision on his availability for Green Bay (Marcel Louis-Jacques). Brandon Aiyuk (WSH WR, 16.2%) is still on Washington&apos;s practice squad, and Dan Quinn said Monday that Aiyuk is &quot;right on the cusp&quot; of returning without saying when he will be on the active roster.
    </P>

    <H2>The Insurance Desk</H2>
    <P>
      In the playoffs the cheapest bid on the wire is the back behind your own starter. One injury in warmups ends a season, and every name below is available in at least 59% of leagues. If your starter is in the left column, the back next to him is worth more to you than to anybody else.
    </P>
    <Table aria-label="Week 15 handcuffs">
      <THead>
        <TR><TH scope="col">Starter</TH><TH scope="col">Handcuff</TH><TH scope="col">Team</TH><TH scope="col">Week 14</TH><TH scope="col">Rostered%</TH></TR>
      </THead>
      <TBody>
        <TR><TD>Jahmyr Gibbs</TD><TD><strong>Isiah Pacheco</strong></TD><TD>DET</TD><TD>15 carries for 57 with Gibbs inactive.</TD><TD>26.3%</TD></TR>
        <TR><TD>Quinshon Judkins</TD><TD><strong>Raheim Sanders</strong></TD><TD>CLE</TD><TD>24 carries for 107 and 2 TDs with Judkins ruled out.</TD><TD>4.5%</TD></TR>
        <TR><TD>Chuba Hubbard</TD><TD><strong>Jonathon Brooks</strong></TD><TD>CAR</TD><TD>8 carries for 35 and 2 catches for 34 and a TD.</TD><TD>24.6%</TD></TR>
        <TR><TD>Christian McCaffrey</TD><TD><strong>Kaelon Black</strong></TD><TD>SF</TD><TD>6 carries for 54 and a TD.</TD><TD>30.3%</TD></TR>
        <TR><TD>Zach Charbonnet</TD><TD><strong>Emanuel Wilson</strong></TD><TD>SEA</TD><TD>10 carries for 72.</TD><TD>30.0%</TD></TR>
        <TR><TD>Bhayshul Tuten</TD><TD><strong>J.K. Dobbins</strong></TD><TD>JAX</TD><TD>9 carries for 47 and a TD in his first game for Jacksonville.</TD><TD>40.5%</TD></TR>
        <TR><TD>Ashton Jeanty</TD><TD><strong>Mike Washington Jr.</strong></TD><TD>LV</TD><TD>8 carries for 58.</TD><TD>13.4%</TD></TR>
      </TBody>
    </Table>
    <P>
      Pacheco and Raheim Sanders are on the board because their starters are already hurt. The other five are second on their team&apos;s chart, behind a starter who played. Hubbard had 31 carries against New Orleans, McCaffrey 16, Charbonnet 18, Tuten 20 and Jeanty 16. Kaelon Black&apos;s game is Thursday night and Emanuel Wilson&apos;s is Saturday.
    </P>

    <H2>Superflex Corner</H2>
    <P>
      Quarterbacks are where this format is won on the wire, and six of them are on the board. Here is the ranking, with Week 14 points.
    </P>
    <UL>
      <LI>
        <strong>Anthony Richardson Sr.</strong> (IND, 11.7% rostered) is first at 26.5, 19 of 31 for 210 yards and 3 TDs with 9 carries for 61 yards in the 27-0 win at Philadelphia. He has scored 16.9 and 26.5 in two starts. Indianapolis is at Tennessee as a 1.5-point favorite, implied for 24.5, and the Titans have allowed the most fantasy points per game to quarterbacks.
      </LI>
      <LI>
        <strong>Sam Darnold</strong> (SEA, 38.7%) scored 29.4 in the 38-10 win over the Giants, 14 of 18 for 234 yards and 5 TDs. Jaxon Smith-Njigba caught three of them. Seattle is at Philadelphia on Saturday as an 11.5-point favorite, implied for 25.5. Last week I said to hold him, and a lot of leagues did not.
      </LI>
      <LI>
        <strong>Baker Mayfield</strong> (TB, 28.6%) scored 28.2 in the 33-32 win at Baltimore, 35 of 47 for 306 yards and 4 TDs. Baltimore sacked him six times. That is 19.1, 14.9, 19.4 and 28.2 in four straight games. Tampa Bay hosts New Orleans as a 6.5-point favorite, implied for 24.5, and then goes to Atlanta.
      </LI>
      <LI>
        <strong>Spencer Rattler</strong> (NO, 1.4%) scored 30.9 in the 52-35 loss at Carolina, 24 of 35 for 327 yards, 2 TDs and 2 interceptions with 2 rushing TDs. Kellen Moore said after the game that he does not expect Tyler Shough to be available against Tampa Bay (Katherine Terrell). New Orleans is at Tampa Bay as a 6.5-point underdog, implied for 18.0. Last week he was a dollar name here.
      </LI>
      <LI>
        <strong>Shedeur Sanders</strong> (CLE, 27.4%) scored 15.7 in the 27-13 win over Atlanta, 30 of 33 for 235 yards and a TD with 23 rushing yards. He has scored 22.7, 21.9 and 15.7 in three starts. Cleveland is at the Giants as a 2.5-point underdog, implied for 18.5, and his three playoff opponents rank 5, 8 and 15 against quarterbacks.
      </LI>
      <LI>
        <strong>Cam Ward</strong> (TEN, 53.4%) scored 21.5 on 29 of 40 for 256 yards and 2 TDs with 33 rushing yards in the 31-24 loss at Detroit. That is 19.1, 22.2, 24.4, 26.1 and 21.5 in five straight games. Tennessee hosts Indianapolis as a 1.5-point underdog, implied for 23.0. Check your wire: he is available in almost half of leagues.
      </LI>
      <LI>
        <strong>Justin Herbert</strong> (LAC, 31.1%) scored 32.6 in the 41-18 win at Las Vegas, 18 of 26 for 272 yards, 3 TDs and an interception with 9 carries for 57 yards and a rushing TD. It was the Chargers&apos; first game since they fired Mike McDaniel. They host San Francisco on Thursday night as an 11.5-point underdog, implied for 19.0. A week ago I had him 16th on this list after he scored 5.0.
      </LI>
      <LI>
        <strong>Jacoby Brissett</strong> (BAL, 9.1%) scored 21.5 on 19 of 28 for 303 yards, 3 TDs and an interception in the 33-32 loss to Tampa Bay. Baltimore is at Pittsburgh as a 2.5-point underdog, implied for 18.0, and Pittsburgh ranks 29th in points allowed to quarterbacks. A dollar.
      </LI>
      <LI>
        <strong>Geno Smith</strong> (NYJ, 13.8%) scored 13.4 on 20 of 39 for 171 yards and a TD with 26 rushing yards in the 24-22 loss to Denver. The Jets are at Arizona as a 3.5-point favorite, implied for 23.5. A dollar stream.
      </LI>
      <LI>
        <strong>Andy Dalton</strong> (ATL, 0.6%) scored 18.0 on 23 of 41 for 250 yards and 2 TDs in the 27-13 loss at Cleveland. ESPN reports he will remain Atlanta&apos;s starter against Washington. The Falcons are a 5.5-point underdog, implied for 18.0. A dollar, and last week I told you to avoid him.
      </LI>
      <LI>
        <strong>Kyle McCord</strong> (MIA, 0.9%) scored 18.1 on 24 of 44 for 315 yards and a TD in the 29-23 loss to Chicago. Miami is at Green Bay as a 13.5-point underdog, implied for 15.0, and Malik Willis is being evaluated this week. I told you to avoid him too. I still would.
      </LI>
      <LI>
        <strong>Fernando Mendoza</strong> (LV, 47.6%) scored 10.3 on 17 of 33 for 211 yards against the Chargers, who sacked him five times. Aidan O&apos;Connell finished the game and threw 12 passes. Las Vegas hosts Denver as a 6.5-point underdog, implied for 19.5. He was on last week&apos;s board. Sit him.
      </LI>
      <LI>
        <strong>J.J. McCarthy</strong> (NYG, 27.4%) scored 12.1 on 17 of 30 for 166 yards, a TD and an interception at Seattle, which sacked him six times. The Giants host Cleveland as a 2.5-point favorite, implied for 21.0. Sit him if you have anybody above him here.
      </LI>
      <LI>
        <strong>Stash Quinn Ewers</strong> (JAX, under 0.1%) if you roster Trevor Lawrence. Lawrence is in the concussion protocol, Ewers is second on the chart, and Jacksonville is at Houston, implied for 22.0.
      </LI>
      <LI>
        <strong>Cut Joe Milton</strong> (PHI, 44.7%, 2.0). He went 10 of 18 for 69 yards and an interception in the 27-0 loss to Indianapolis, and Tanner McKee threw Philadelphia&apos;s last 8 passes. Philadelphia hosts Seattle, implied for 14.0. Last week I said to hold him. I was wrong.
      </LI>
      <LI>
        <strong>Cut Tommy DeVito</strong> (NE, 3.5%, 2.8). He threw 2 interceptions in the 10-9 loss to Minnesota and has a rib injury (Ian Rapoport and Mike Garafolo). Mike Vrabel said Monday, &quot;I would imagine he&apos;ll be out there&quot; (Doug Kyed). New England is at Kansas City on Monday night, implied for 14.0. He was on last week&apos;s board at 3&ndash;5%.
      </LI>
      <LI>
        <strong>Cut Mason Rudolph</strong> (PIT, 3.6%, 7.8), 19 of 30 for 231 yards and an interception in the 27-9 loss at Jacksonville.
      </LI>
      <LI>
        <strong>Avoid Arizona&apos;s quarterbacks</strong> until one is named. Carson Beck is listed questionable and is first on the chart, and Kedon Slovis started the last game before the bye.
      </LI>
    </UL>

    <H2>D/ST Streaming Board</H2>
    <P>
      The recipe never changes: a backup quarterback, a thin set of weapons, and a low implied total. The chart below is the implied total of the offense each defense faces. Short bar, happy defense. D/ST rostered percentages are not in our snapshot, so check your own wire before you plan around a name.
    </P>
    <OpponentChart targets={DST_TARGETS} />
    <UL>
      <LI>
        <strong>Seattle D/ST</strong> is at Philadelphia (14.0) on Saturday. The Eagles were shut out 27-0 by Indianapolis and changed quarterbacks for their final possession. The Seahawks D/ST scored 20 against the Giants with six sacks and two interceptions.
      </LI>
      <LI>
        <strong>Kansas City D/ST</strong> hosts New England (14.0) on Monday night. Drake Maye is out, Tommy DeVito has a rib injury, and the Patriots scored 9 against Minnesota. The Chiefs D/ST scored 3 at Cincinnati, so this is about the opponent.
      </LI>
      <LI>
        <strong>Green Bay D/ST</strong> hosts Miami (15.0) as a 13.5-point favorite. The Packers D/ST scored 0 against Buffalo in a 40-37 loss. This is about the opponent too.
      </LI>
      <LI>
        <strong>Tampa Bay D/ST</strong> hosts New Orleans (18.0). Spencer Rattler threw 2 interceptions and was sacked three times at Carolina. The Buccaneers D/ST scored 11 at Baltimore.
      </LI>
      <LI>
        <strong>Washington D/ST</strong> hosts Atlanta (18.0) and Andy Dalton. The Commanders D/ST scored 5 against Houston.
      </LI>
      <LI>
        <strong>Pittsburgh D/ST</strong> hosts Baltimore (18.0) and Jacoby Brissett. The Steelers D/ST scored 5 at Jacksonville.
      </LI>
      <LI>
        <strong>San Francisco D/ST</strong> is at the Chargers (19.0) on Thursday night as an 11.5-point favorite. The 49ers D/ST scored 13 against the Rams with four sacks and two interceptions. The Chargers scored 41 on Sunday, so this one has more risk than its bar.
      </LI>
      <LI>
        <strong>Denver D/ST</strong> is at Las Vegas (19.5). The Chargers sacked the Raiders&apos; two quarterbacks seven times. The Broncos D/ST scored 5 at the Jets.
      </LI>
    </UL>
    <P>
      <strong>Avoid:</strong> the Chargers (face San Francisco, 30.5), Chicago (faces Buffalo, 29.5), Carolina (faces Cincinnati, 29.5), Miami (faces Green Bay, 28.5), Dallas (faces the Rams, 27.5), Buffalo (faces Chicago, 27.0), Cincinnati (faces Carolina, 26.0) and Las Vegas (faces Denver, 26.0). The grey bars above are those defenses. Four more streams if the eight are gone: the Giants D/ST hosts Cleveland (18.5), the Jets D/ST is at Arizona (20.0), Baltimore D/ST is at Pittsburgh (20.5) and Cleveland D/ST is at the Giants (21.0). Cleveland D/ST scored 11 against Atlanta, and Seattle sacked J.J. McCarthy six times.
    </P>
    <H3>The three-week D/ST runway</H3>
    <P>
      A defense you can hold through Week 17 is worth more than three separate claims. Each cell below is the opponent and that offense&apos;s rank in fantasy points allowed per game to opposing D/STs through Week 14. 1 is the softest matchup.
    </P>
    <PlayoffRunway
      label="D/ST playoff runway: Weeks 15 to 17 opponents, with each offense's rank in points allowed to defenses"
      weeks={RUNWAY_WEEKS}
      rows={DST_RUNWAY}
    />
    <P>
      Tampa Bay and Washington are the two-week holds: New Orleans and Atlanta for the Buccaneers, Atlanta and Minnesota for the Commanders. The Jets and Cleveland are on this chart and not on the one above it because of what comes after Week 15: the Jets have the only runway here without a matchup ranked worse than 12, and Cleveland gets Indianapolis, ranked 3, in Week 17. Seattle and Green Bay are one-week plays, so do not pay for Week 16 when you claim them. Kansas City and San Francisco are Week 15 and Week 17 defenses, and they play each other in Week 16.
    </P>

    <H2>Kickers</H2>
    <P>
      Kicker ownership is in our snapshot. The play is a kicker on an offense that scores, and five of the week&apos;s six highest team totals belong to a kicker rostered in fewer than 36% of leagues. Points are Week 13 then Week 14.
    </P>
    <Table aria-label="Week 15 kicker streamers">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Kicker</TH><TH scope="col">Team</TH><TH scope="col">Team total</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Eddy Pineiro</strong></TD><TD>SF</TD><TD>30.5 at LAC (Thu); 9 and 12</TD><TD>30.4%</TD></TR>
        <TR><TD>2</TD><TD><strong>Evan McPherson</strong></TD><TD>CIN</TD><TD>29.5 at CAR; 4 and 16</TD><TD>23.4%</TD></TR>
        <TR><TD>3</TD><TD><strong>Trey Smack</strong></TD><TD>GB</TD><TD>28.5 vs MIA; 18 and 7</TD><TD>7.8%</TD></TR>
        <TR><TD>4</TD><TD><strong>Brandon McManus</strong></TD><TD>LAR</TD><TD>27.5 vs DAL; 4 and 13</TD><TD>1.4%</TD></TR>
        <TR><TD>5</TD><TD><strong>Cairo Santos</strong></TD><TD>CHI</TD><TD>27.0 at BUF (Sat); 10 and 14</TD><TD>35.8%</TD></TR>
      </TBody>
    </Table>
    <P>
      Tyler Bass (BUF, 90.6%) is tied for the week&apos;s second-highest team total at 29.5, so check your wire for him first. Ryan Fitzgerald (CAR, 5.0%) scored 3 and 11, with Carolina implied for 26.0 against Cincinnati. Wil Lutz (DEN, 13.1%) scored 14 and 10, with Denver implied for 26.0 at Las Vegas. Jason Myers (SEA, 54.4%) scored 13 and 8, with Seattle implied for 25.5 on Saturday. In Kansas City, Justin Tucker (9.2%) was elevated from the practice squad for the second straight game and scored 9, and Harrison Butker (32.3%) was inactive again. The Chiefs are implied for 24.5 on Monday night. Jason Sanders (NYJ, 42.7%) scored 19 against Denver, with the Jets implied for 23.5 at Arizona. Last week&apos;s five streamers scored 53 between them: Santos 14, Pineiro 12, Fitzgerald 11, Justin Tucker 9 and Smack 7.
    </P>

    <H2>IDP Waiver Board</H2>
    <P>
      Lines are Week 14 box scores from our database. IDP rostered percentages are not tracked, so I can&apos;t tell you who is sitting on your wire. Tackle volume is the currency at linebacker and safety. Pressure is the currency on the line. Miami is a 13.5-point underdog at Green Bay, Philadelphia and the Chargers are 11.5-point underdogs at home and New England is a 10.5-point underdog at Kansas City, so those defenses will be on the field. Boye Mafe is on the board for the fourth week running, and Ji&apos;Ayir Brown is back from last week.
    </P>
    <H3>Linebacker</H3>
    <Table aria-label="IDP linebackers">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 14</TH><TH scope="col">Wk 15</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Smael Mondon Jr.</strong></TD><TD>PHI</TD><TD><Tag kind="T" /></TD><TD>9 solo and 7 assisted tackles and a tackle for loss.</TD><TD>vs SEA (Sat)</TD></TR>
        <TR><TD>2</TD><TD><strong>Anthony Hill Jr.</strong></TD><TD>TEN</TD><TD><Tag kind="both" /></TD><TD>8 solo and 3 assisted tackles, a sack and a tackle for loss.</TD><TD>vs IND</TD></TR>
        <TR><TD>3</TD><TD><strong>Trenton Simpson</strong></TD><TD>BAL</TD><TD><Tag kind="both" /></TD><TD>6 solo and 2 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>at PIT</TD></TR>
        <TR><TD>4</TD><TD><strong>Kendal Daniels</strong></TD><TD>ATL</TD><TD><Tag kind="T" /></TD><TD>6 solo and 7 assisted tackles and 3 tackles for loss.</TD><TD>at WSH</TD></TR>
        <TR><TD>5</TD><TD><strong>Alex Singleton</strong></TD><TD>DEN</TD><TD><Tag kind="T" /></TD><TD>5 solo and 7 assisted tackles, a tackle for loss and a pass defended.</TD><TD>at LV</TD></TR>
        <TR><TD>6</TD><TD><strong>Khalil Mack</strong></TD><TD>LAC</TD><TD><Tag kind="BP" /></TD><TD>3 solo and 1 assisted tackle, 2 sacks, 3 tackles for loss and a forced fumble.</TD><TD>vs SF (Thu)</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive line and edge</H3>
    <Table aria-label="IDP defensive line">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Week 14</TH><TH scope="col">Wk 15</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Travon Walker</strong></TD><TD>DE</TD><TD>JAX</TD><TD>4 solo and 1 assisted tackle, 2 sacks, 2 tackles for loss and a forced fumble.</TD><TD>at HOU</TD></TR>
        <TR><TD>2</TD><TD><strong>Jalen Carter</strong></TD><TD>DT</TD><TD>PHI</TD><TD>2 solo and 2 assisted tackles, 2 sacks, 2 tackles for loss and a forced fumble.</TD><TD>vs SEA (Sat)</TD></TR>
        <TR><TD>3</TD><TD><strong>Nnamdi Madubuike</strong></TD><TD>DT</TD><TD>BAL</TD><TD>4 solo tackles, 2 sacks and 2 tackles for loss.</TD><TD>at PIT</TD></TR>
        <TR><TD>4</TD><TD><strong>Boye Mafe</strong></TD><TD>DE</TD><TD>CIN</TD><TD>9 solo and 1 assisted tackle, a sack and a tackle for loss.</TD><TD>at CAR</TD></TR>
        <TR><TD>5</TD><TD><strong>Jalen Redmond</strong></TD><TD>DT</TD><TD>MIN</TD><TD>4 solo and 2 assisted tackles, half a sack, 3 tackles for loss and a pass defended.</TD><TD>vs DET (Sun night)</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive back</H3>
    <Table aria-label="IDP defensive backs">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 14</TH><TH scope="col">Wk 15</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Dillon Thieneman</strong></TD><TD>S</TD><TD>CHI</TD><TD><Tag kind="both" /></TD><TD>8 solo and 3 assisted tackles, a sack, a tackle for loss and a forced fumble.</TD><TD>at BUF (Sat)</TD></TR>
        <TR><TD>2</TD><TD><strong>Jordan Howden</strong></TD><TD>S</TD><TD>NO</TD><TD><Tag kind="T" /></TD><TD>9 solo and 6 assisted tackles and a pass defended.</TD><TD>at TB</TD></TR>
        <TR><TD>3</TD><TD><strong>Brian Branch</strong></TD><TD>S</TD><TD>DET</TD><TD><Tag kind="T" /></TD><TD>9 solo tackles, 2 tackles for loss and a pass defended.</TD><TD>at MIN (Sun night)</TD></TR>
        <TR><TD>4</TD><TD><strong>Kam Curl</strong></TD><TD>S</TD><TD>LAR</TD><TD><Tag kind="T" /></TD><TD>9 solo and 2 assisted tackles and a tackle for loss.</TD><TD>vs DAL</TD></TR>
        <TR><TD>5</TD><TD><strong>Ji&apos;Ayir Brown</strong></TD><TD>S</TD><TD>SF</TD><TD><Tag kind="BP" /></TD><TD>5 solo and 3 assisted tackles, an interception and a pass defended.</TD><TD>at LAC (Thu)</TD></TR>
        <TR><TD>6</TD><TD><strong>Taron Johnson</strong></TD><TD>CB</TD><TD>LV</TD><TD><Tag kind="T" /></TD><TD>8 solo tackles and a tackle for loss.</TD><TD>vs DEN</TD></TR>
      </TBody>
    </Table>
    <P>
      Tackle-heavy scoring: bump the Tackles tags a tier. Big-play scoring: bump the Big play tags. Anthony Hill Jr. and Trenton Simpson carry both at linebacker, and Dillon Thieneman carries both in the secondary. Two cuts: Chicago linebacker Devin Bush tore his ACL against Miami (Adam Schefter), and Carolina ruled linebacker Devin Lloyd out of Sunday&apos;s game against Cincinnati with a groin injury.
    </P>

    <H2>The Injury Ledger</H2>
    <H3>Out or on IR</H3>
    <UL>
      <LI><strong>Tucker Kraft</strong> (GB TE): left knee, listed out. He was carted off against Buffalo, and Matt LaFleur said Monday that he expects Kraft to need season-ending surgery on a torn MCL (Ryan Wood). Jonnu Smith.</LI>
      <LI><strong>Drake Maye</strong> (NE QB): fibula, listed out. Mike Vrabel confirmed Monday that Maye will remain out for the game at Kansas City (Doug Kyed).</LI>
      <LI><strong>Tyler Shough</strong> (NO QB): shoulder, listed out. Kellen Moore said after Sunday&apos;s loss that he does not expect Shough to be available against Tampa Bay (Katherine Terrell). Rattler.</LI>
      <LI><strong>Michael Penix Jr.</strong> (ATL QB): IR, shoulder. Dalton.</LI>
      <LI><strong>David Montgomery</strong> (HOU RB): IR, foot. His season is over (Adam Schefter). Woody Marks (66.0%) had 13 carries at Washington.</LI>
      <LI><strong>Colston Loveland</strong> (CHI TE): listed out. <strong>Stephen Carlson</strong> (CHI TE): listed out with a torn ACL (Ian Rapoport). Sam Roush caught 1 pass for 28 yards.</LI>
      <LI><strong>Jadarian Price</strong> (SEA RB): IR, knee. Emanuel Wilson.</LI>
      <LI><strong>Davante Adams</strong> (LAR WR): IR, hamstring. Asked Monday whether the Rams plan to open his practice window this week, Sean McVay said, &quot;Not that I&apos;m aware of&quot; (Nate Atkins). <strong>Puka Nacua</strong> (LAR WR) and <strong>Terrance Ferguson</strong> (LAR TE): IR.</LI>
      <LI><strong>Malik Willis</strong> (MIA QB): IR. Jeff Hafley said Monday that he will be evaluated over the next few days before a decision on his availability for Green Bay (Marcel Louis-Jacques). <strong>De&apos;Von Achane</strong> (MIA RB): IR, knee. <strong>Malik Washington</strong> (MIA WR): IR, knee.</LI>
      <LI><strong>Lamar Jackson</strong> (BAL QB): IR, thumb. ESPN reports the Ravens have not decided whether to shut him down for the season. Brissett.</LI>
      <LI><strong>Jeremiyah Love</strong> (ARI RB): IR. <strong>Michael Wilson</strong> (ARI WR): IR, neck.</LI>
      <LI><strong>A.J. Brown</strong> (NE WR): IR, hamstring. <strong>TreVeyon Henderson</strong> (NE RB): IR, illness. He is eligible to be activated this week (Evan Lazar).</LI>
      <LI><strong>Dyami Brown</strong> (WSH WR): knee, listed out. Dan Quinn ruled him out of Sunday&apos;s game against Atlanta. <strong>Terry McLaurin</strong> (WSH WR): IR, knee.</LI>
      <LI><strong>Kenny Gainwell</strong> (TB RB): IR, shoulder. <strong>Alec Pierce</strong> (IND WR): IR, heel. <strong>Wan&apos;Dale Robinson</strong> (TEN WR), <strong>Chimere Dike</strong> (TEN WR) and <strong>Tyjae Spears</strong> (TEN RB): IR.</LI>
      <LI><strong>Jalen Hurts</strong> (PHI QB), <strong>Deshaun Watson</strong> (CLE QB), <strong>Jaxson Dart</strong> (NYG QB) and <strong>Brian Robinson Jr.</strong> (ATL RB): IR.</LI>
    </UL>
    <H3>Doubtful, questionable and day-to-day</H3>
    <UL>
      <LI><strong>Jahmyr Gibbs</strong> (DET RB): ankle, listed questionable. He was inactive against Tennessee, the first game he has missed this season. He returned to practice last Friday and said he &quot;felt really good&quot; (ESPN), and he was inactive two days later. Pacheco.</LI>
      <LI><strong>Sione Vaki</strong> (DET RB): listed questionable, in the concussion protocol. He left the Tennessee game in the third quarter, and Dan Campbell said he was cleared of a major rib injury (Nolan Bianchi).</LI>
      <LI><strong>Quinshon Judkins</strong> (CLE RB): concussion, listed questionable. Cleveland ruled him out of the Atlanta game on Friday. Raheim Sanders.</LI>
      <LI><strong>Trevor Lawrence</strong> (JAX QB): listed questionable, in the concussion protocol. Jacksonville announced it after Monday night&apos;s win over Pittsburgh. Ewers.</LI>
      <LI><strong>Patrick Mahomes</strong> (KC QB): left hamstring, listed questionable. He did not miss a play at Cincinnati, and he said afterward that he will be ready for Monday night&apos;s game against New England (Ian Rapoport).</LI>
      <LI><strong>Tommy DeVito</strong> (NE QB): ribs, listed questionable. Mike Vrabel said Monday, &quot;I would imagine he&apos;ll be out there&quot; (Doug Kyed). Behren Morton is second on New England&apos;s chart.</LI>
      <LI><strong>Ollie Gordon II</strong> (MIA RB): ankle, listed doubtful. He was inactive against Chicago. Kaytron Allen.</LI>
      <LI><strong>Caleb Douglas</strong> (MIA WR): quadriceps, listed questionable. Jeff Hafley said Monday that he is day-to-day (David Furones).</LI>
      <LI><strong>D&apos;Andre Swift</strong> (CHI RB): knee, listed questionable. He was inactive at Miami, and Kyle Monangai (82.4%) had 21 carries for 82 yards and a TD. Chicago plays Saturday night.</LI>
      <LI><strong>Chris Godwin Jr.</strong> (TB WR): shoulder, listed questionable. He has no Week 14 stat line.</LI>
      <LI><strong>Darren Waller</strong> (CAR TE): knee, listed questionable. He was inactive against New Orleans. Tremble.</LI>
      <LI><strong>Dallas Goedert</strong> (PHI TE): shoulder, listed doubtful. Zach Ertz caught 5 for 30 on 6 targets against Indianapolis. Philadelphia plays Saturday.</LI>
      <LI><strong>Deebo Samuel Sr.</strong> (SF WR): shoulder, listed questionable, limited on Monday&apos;s practice estimate (Matt Maiocco). <strong>Mike Evans</strong> (SF WR): Achilles, listed questionable, did not practice on Monday&apos;s estimate (Matt Maiocco). Their game is Thursday night.</LI>
      <LI><strong>Kimani Vidal</strong> (LAC RB): knee, listed doubtful. <strong>Tre&apos; Harris</strong> (LAC WR): listed questionable. <strong>David Njoku</strong> (LAC TE): shoulder, listed questionable, limited in Monday&apos;s walkthrough. Their game is Thursday night.</LI>
      <LI><strong>CeeDee Lamb</strong> (DAL WR): ankle, listed questionable. <strong>Javonte Williams</strong> (DAL RB): ankle, listed questionable. <strong>Jake Ferguson</strong> (DAL TE): listed questionable. Dallas is back from its bye.</LI>
      <LI><strong>Carson Beck</strong> (ARI QB): listed questionable. He is first on Arizona&apos;s chart.</LI>
      <LI><strong>Denzel Boston</strong> (CLE WR): concussion, listed questionable. He left the Atlanta game.</LI>
      <LI><strong>Parker Washington</strong> (JAX WR): shoulder, listed questionable. Jacksonville ruled him out of the Pittsburgh game.</LI>
      <LI><strong>Antonio Williams</strong> (WSH WR): knee, listed questionable. <strong>Darnell Mooney</strong> (NYG WR): knee, listed questionable. <strong>Jack Bech</strong> (LV WR): concussion, listed questionable.</LI>
    </UL>

    <H2>Receipts: Grading Week 14</H2>
    <P>
      Last week&apos;s board, graded in half-PPR points from our database. The hits first, and there are five.
    </P>
    <Table aria-label="Week 14 board hits">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 14 bid</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Baker Mayfield</strong></TD><TD>28.2</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Cam Ward</strong></TD><TD>21.5</TD><TD>6&ndash;10%</TD></TR>
        <TR><TD><strong>Cade Otton</strong></TD><TD>17.0</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Pat Bryant</strong></TD><TD>15.9</TD><TD>8&ndash;12%</TD></TR>
        <TR><TD><strong>Shedeur Sanders</strong></TD><TD>15.7</TD><TD>5&ndash;8%</TD></TR>
      </TBody>
    </Table>
    <P>
      Three of the five are quarterbacks. Mayfield threw for 306 yards and 4 TDs. Ward threw for 256 yards and 2 TDs and ran for 33 yards. Otton caught 9 passes for 65 yards and a TD. Bryant caught 4 for 79 and a TD. Shedeur Sanders completed 30 of 33 passes for 235 yards and a TD. Now the misses and the shrugs, and there are thirteen.
    </P>
    <Table aria-label="Week 14 board misses and pushes">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 14 bid</TH><TH scope="col">What happened</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Justice Hill</strong></TD><TD>11.4</TD><TD>2&ndash;4%</TD><TD>A push: 4 carries for 84 and 3 catches for 15.</TD></TR>
        <TR><TD><strong>Fernando Mendoza</strong></TD><TD>10.3</TD><TD>2&ndash;4%</TD><TD>211 yards, no TD and five sacks.</TD></TR>
        <TR><TD><strong>Emanuel Wilson</strong></TD><TD>7.2</TD><TD>4&ndash;7%</TD><TD>10 carries for 72 behind Charbonnet&apos;s 18.</TD></TR>
        <TR><TD><strong>DeMario Douglas</strong></TD><TD>6.6</TD><TD>2&ndash;4%</TD><TD>3 for 51 on 4 targets.</TD></TR>
        <TR><TD><strong>Adonai Mitchell</strong></TD><TD>6.6</TD><TD>1&ndash;3%</TD><TD>1 catch for 1 yard and a TD on 6 targets.</TD></TR>
        <TR><TD><strong>Sione Vaki</strong></TD><TD>5.4</TD><TD>5&ndash;8%</TD><TD>7 carries for 36. Gibbs sat, and Vaki left in the third quarter.</TD></TR>
        <TR><TD><strong>Devaughn Vele</strong></TD><TD>4.6</TD><TD>2&ndash;4%</TD><TD>3 for 31 on 4 targets.</TD></TR>
        <TR><TD><strong>Keenan Allen</strong></TD><TD>4.4</TD><TD>3&ndash;5%</TD><TD>3 for 29 on 3 targets. Samuel played.</TD></TR>
        <TR><TD><strong>Michael Mayer</strong></TD><TD>4.2</TD><TD>2&ndash;4%</TD><TD>3 for 27 on 6 targets. Bowers played.</TD></TR>
        <TR><TD><strong>Xavier Restrepo</strong></TD><TD>3.9</TD><TD>2&ndash;4%</TD><TD>4 for 19 on 5 targets.</TD></TR>
        <TR><TD><strong>Tommy DeVito</strong></TD><TD>2.8</TD><TD>3&ndash;5%</TD><TD>163 yards and 2 interceptions.</TD></TR>
        <TR><TD><strong>Audric Estime</strong></TD><TD>0.8</TD><TD>3&ndash;5%</TD><TD>4 carries for 8.</TD></TR>
        <TR><TD><strong>Andrei Iosivas</strong></TD><TD>-</TD><TD>1&ndash;3%</TD><TD>No stat line. Higgins played.</TD></TR>
      </TBody>
    </Table>
    <P>
      Also on the record: I told you to hold Sam Darnold and Joe Milton in superflex. Darnold scored 29.4, and Milton scored 2.0 and did not finish the game. I told you to hold Malachi Fields one more week, and he did not have a catch on 4 targets. I told you to avoid Kyle McCord and Andy Dalton, and they scored 18.1 and 18.0. Richardson and Justin Herbert were in the Superflex Corner and not on the board, and they scored 26.5 and 32.6. I own all of those. The best dollar name was Spencer Rattler, who scored 30.9 and is on this week&apos;s board. The other dollar names with a stat line: Xavier Hutchinson 13.7, Mason Rudolph 7.8, Pat Freiermuth 7.2, David Njoku 3.4 and Darnell Mooney 0.0, who did not have a catch on 1 target. The cuts that held: Alvin Kamara scored 1.0, Brian Thomas Jr. 1.5, Rachaad White 3.0 and Courtland Sutton 4.5. The cut that did not: Jordyn Tyson caught 3 for 26 and a TD on 5 targets, worth 10.1.
    </P>
    <H3>The lesson</H3>
    <P>
      The Big Three went 2 for 3 after three straight weeks at 1 for 3, and scored 42.8 combined. Ward and Bryant paid, and Vaki got the window he needed and left the game hurt. The five board quarterbacks returned 78.5 points on bids that topped out at 10%, an average of 15.7, after five averaged 16.7 the week before. Four bids were second bets, and only one window opened. Deebo Samuel Sr., Brock Bowers and Tee Higgins all played, Keenan Allen and Mayer scored 8.6 between them, and Iosivas had no stat line. Four of the eight streaming defenses scored 10 or more: Seattle D/ST 20, Minnesota D/ST 18, Jacksonville D/ST 13 and Cleveland D/ST 11. Denver D/ST scored 5, Philadelphia D/ST 4, Chicago D/ST 1 and Las Vegas D/ST 1. One defense on the avoid list scored more than 9: Cincinnati D/ST, with 22. The five kicker streamers scored 53 between them, and four of the five scored 9 or more.
    </P>
    <H3>Where the market went</H3>
    <UL>
      <LI><strong>Sione Vaki</strong>: 1.8% to 56.3%, on 5.4. He is in the concussion protocol.</LI>
      <LI><strong>Pat Bryant</strong>: 6.3% to 42.7%, and he scored 15.9.</LI>
      <LI><strong>Shedeur Sanders</strong>: 7.0% to 27.4%, and he scored 15.7.</LI>
      <LI><strong>Fernando Mendoza</strong>: 28.3% to 47.6%, on 10.3.</LI>
      <LI><strong>Cam Ward</strong>: 40.5% to 53.4%, and he scored 21.5.</LI>
      <LI><strong>Cade Otton</strong>: 15.8% to 27.9%, and he scored 17.0.</LI>
      <LI><strong>Sam Darnold</strong>: 57.3% to 38.7%, and he scored 29.4. The market sold the week he threw 5 TDs.</LI>
      <LI><strong>Anthony Richardson Sr.</strong>: 4.5% to 11.7%, and he scored 26.5. The market still has not priced him.</LI>
    </UL>

    <H2>The Darkness Doctrine</H2>
    <P>
      The playoffs change the math, so the rules change with it. Five of them.
    </P>
    <H3>Rule 1: The budget dies with your season</H3>
    <P>
      FAAB does not carry over. A manager who finishes with 30% of the budget did not win anything with it. That is why Richardson is 10&ndash;15% and not 6&ndash;10%, and why Pacheco is 8&ndash;12% on a window that may not open. If you are alive and you have more budget than the people you can still meet, outbid them on purpose.
    </P>
    <H3>Rule 2: Bid on three weeks, not one</H3>
    <P>
      The Playoff Runway is the new chart in this column for a reason. Hutchinson&apos;s next three opponents rank 11, 2 and 6 against wide receivers, and he costs 3&ndash;5%. Johnston scored 22.1 on Sunday and his next three rank 14, 26 and 32, so he costs 2&ndash;4% and he is a one-week bid. Shedeur Sanders costs less than Darnold this week and has the better runway after it.
    </P>
    <H3>Rule 3: Insure your starter, and block your opponent</H3>
    <P>
      Pacheco, Raheim Sanders and Kaytron Allen are on the board because a starter is hurt. The Insurance Desk has five more backs who are one injury from the same job. Claim the one behind your starter. Then look at the roster you play this week: if it has Gibbs, Judkins or Lawrence on it, the claim on Pacheco, Raheim Sanders or Quinn Ewers hurts that manager more than it helps you, and in a one-week matchup that is worth a bid.
    </P>
    <H3>Rule 4: Target share over touchdowns</H3>
    <P>
      Last week&apos;s six touchdown traps were AJ Barner, Isaac TeSlaa, Zavion Thomas, Eli Raridon, Darren Waller and Elic Ayomanor. Barner, TeSlaa and Ayomanor scored 8.1 between them, and the other three did not have a stat line. This week&apos;s traps: Josh Cuevas (BAL TE, 0.1% rostered, 4 for 25 and 2 TDs on 4 targets), Quez Watkins (IND WR, 1 for 41 and a TD on 2 targets), Cyrus Allen (KC WR, 1 for 38 and a TD on 3 targets), Tyrell Shavers (BUF WR, 1 for 10 and a TD on his only target), John Bates (WSH TE, 1 for 5 and a TD on his only target) and Cooper Kupp (SEA WR, 13.6%, 1 catch for 2 yards and a TD on his only target). The names I am paying for had the volume: Johnston a 32% share, Helm 26%, Tremble 24%, Juwan Johnson 24%, Hurst 21%, Otton 21% and Hutchinson 20%.
    </P>
    <H3>Rule 5: Three days of kickoffs</H3>
    <P>
      The Chargers and 49ers play Thursday night (Herbert, Johnston, Kaelon Black, San Francisco D/ST, Pineiro). Seattle, Philadelphia, Chicago and Buffalo play Saturday (Darnold, Emanuel Wilson, Seattle D/ST, Raymond, Santos). Make those decisions first, and do not leave a Saturday player in a flex spot you may need on Sunday.
    </P>
    <Quote>
      Spend it. Bid on three weeks. Check Thursday and Saturday first.
    </Quote>

    <H2>Who to Cut</H2>
    <P>
      The byes are over, so the bench spots you were holding for them are free. Use them on a handcuff and a second defense.
    </P>
    <UL>
      <LI><strong>Joe Milton</strong>: he did not finish a 27-0 loss, and Philadelphia is implied for 14.0, at 44.7%. <strong>Tommy DeVito</strong>: 2 interceptions and a rib injury, at 3.5%. <strong>Mason Rudolph</strong>: 7.8 against Jacksonville, at 3.6%.</LI>
      <LI><strong>Tucker Kraft</strong>: LaFleur expects season-ending surgery, at 85.4%. <strong>David Montgomery</strong>: on IR, and Adam Schefter reports his season is over, at 57.5%. <strong>Jadarian Price</strong>: on IR, at 40.2%.</LI>
      <LI><strong>Malachi Fields</strong>: no catch on 4 targets, at 40.8%. Last week I said to hold him one more week. That hold is over.</LI>
      <LI><strong>Keenan Allen</strong>: 3 targets with Deebo Samuel Sr. back, at 50.6%. <strong>Xavier Worthy</strong>: no catch on 2 targets, at 49.8%. <strong>Courtland Sutton</strong>: 2 for 15 on 6 targets, at 53.1%.</LI>
      <LI><strong>Chig Okonkwo</strong>: 3 for 12 on 6 targets, at 62.5%. <strong>Mark Andrews</strong>: 2 for 19 on 2 targets while Cuevas caught 2 TDs, at 46.3%.</LI>
      <LI><strong>Rico Dowdle</strong>: 6 carries for 8 yards while Jaylen Warren had 13, at 57.3%. <strong>Chris Rodriguez Jr.</strong>: inactive on Monday night, at 43.2%. <strong>Devin Singletary</strong>: 4 carries, at 24.0%.</LI>
      <LI><strong>Alvin Kamara</strong>: 1 catch and no carry, at 40.0%. <strong>Rachaad White</strong>: 5 carries behind Croskey-Merritt&apos;s 17, at 40.7%. <strong>Brian Thomas Jr.</strong>: 1 for 10 on 4 targets, at 31.6%. <strong>Michael Pittman Jr.</strong>: 1 for 7 on his only target, at 30.3%.</LI>
      <LI><strong>Harrison Butker</strong>: inactive for the second straight game while Justin Tucker kicked, at 32.3%.</LI>
      <LI><strong>Hold</strong> Sam Darnold and Cam Ward. Both are first on their team&apos;s chart, and both scored more than 21 on Sunday.</LI>
      <LI><strong>Hold</strong> Sione Vaki only if you roster Gibbs. <strong>Hold</strong> Fernando Mendoza in superflex and do not start him against Denver.</LI>
      <LI><strong>Hold</strong> Lamar Jackson, Davante Adams and Jeremiyah Love only if your league has IR slots. A bench spot spent on a player who is not active by Week 17 is a spot your handcuff should have.</LI>
    </UL>

    <H2>The Week 15 Bid Sheet</H2>
    <P>Set your claims in this order.</P>
    <OL>
      <LI><strong>Anthony Richardson Sr.</strong> at 10&ndash;15% in superflex (3&ndash;5% in 1QB).</LI>
      <LI><strong>Isiah Pacheco</strong> at 8&ndash;12%, and first on your list if you roster Gibbs.</LI>
      <LI><strong>Raheim Sanders</strong> at 6&ndash;10%, and first on your list if you roster Judkins.</LI>
      <LI>Superflex: <strong>Sam Darnold</strong> at 6&ndash;10%, ahead of Raheim Sanders, and <strong>Baker Mayfield</strong> at 5&ndash;8%, then <strong>Spencer Rattler</strong> and <strong>Shedeur Sanders</strong> at 3&ndash;5% and <strong>Justin Herbert</strong> at 2&ndash;4% ($1 each in 1QB). Herbert plays Thursday night and Darnold plays Saturday.</LI>
      <LI><strong>Ted Hurst III</strong> at 5&ndash;8%.</LI>
      <LI><strong>Pat Bryant</strong> at 4&ndash;7%.</LI>
      <LI><strong>Tommy Tremble</strong>, <strong>Xavier Hutchinson</strong> and <strong>Cade Otton</strong> at 3&ndash;5%.</LI>
      <LI><strong>Kaytron Allen</strong>, <strong>Quentin Johnston</strong>, <strong>Juwan Johnson</strong> and <strong>Harrison Wallace III</strong> at 2&ndash;4%, and <strong>Gunnar Helm</strong> at 1&ndash;3%. Johnston&apos;s game is Thursday night.</LI>
      <LI>A dollar on the back behind your own starter from the Insurance Desk, and a dollar on Quinn Ewers if you roster Lawrence in superflex.</LI>
    </OL>
    <P>
      Injury statuses are as of Tuesday. Gibbs, Judkins, Waller and Gordon decide four of these bids before kickoff, the first kickoff is Thursday night, and two more games are on Saturday. Spend the budget. Andy Darkness is a pen name and has no rooting interest, allegedly.
    </P>
  </>
);

export default Body;
