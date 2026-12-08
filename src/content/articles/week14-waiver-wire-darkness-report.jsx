import React from 'react';
import { Box } from '@mui/material';
import {
  Lead, P, H2, H3, UL, OL, LI, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Tag } from '../../components/public/kit/ArticleBits';
import { PriorityCard, FaabLadder, OpponentChart } from './darkness-report-parts';

// Body only: the frontmatter lives in week14-waiver-wire-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the cards, charts and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.

function HeroBanner() {
  // Claim cards fanned across the field: taller card, bigger bid. The Big Three are green.
  const bids = [
    { x: 150, h: 150, label: 'BRYANT', fill: '#2fd97b' },
    { x: 262, h: 108, label: 'WARD', fill: '#2fd97b' },
    { x: 374, h: 82, label: 'VAKI', fill: '#2fd97b' },
    { x: 486, h: 74, label: 'SANDERS', fill: '#7eaaff' },
    { x: 598, h: 68, label: 'WILSON', fill: '#7eaaff' },
  ];
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk14ww-hero-title wk14ww-hero-desc"
    >
      <title id="wk14ww-hero-title">Week 14 Waiver Wire: The Darkness Report</title>
      <desc id="wk14ww-hero-desc">
        A night field under a floodlight with five glowing bid bars rising from the turf, tallest
        first: Pat Bryant, Cam Ward, Sione Vaki, Shedeur Sanders and Emanuel Wilson, over the
        headline Week 14 Waiver Wire. The first three are the Big Three.
      </desc>
      <defs>
        <linearGradient id="wk14ww-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#060910" />
          <stop offset="0.55" stopColor="#0c1424" />
          <stop offset="1" stopColor="#161027" />
        </linearGradient>
        <radialGradient id="wk14ww-flood" cx="0.5" cy="0" r="0.85">
          <stop offset="0" stopColor="#7eaaff" stopOpacity="0.34" />
          <stop offset="1" stopColor="#7eaaff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="wk14ww-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="800" height="300" fill="url(#wk14ww-bg)" />
      <rect width="800" height="300" fill="url(#wk14ww-flood)" />
      {Array.from({ length: 11 }, (_, i) => (
        <line key={`yd${i}`} x1={40 + i * 72} y1="120" x2={6 + i * 79} y2="300" stroke="rgba(255,255,255,0.06)" />
      ))}
      <line x1="0" y1="206" x2="800" y2="206" stroke="rgba(255,255,255,0.12)" strokeDasharray="6 8" />
      {bids.map((b) => (
        <g key={b.label}>
          <rect x={b.x} y={206 - b.h} width="56" height={b.h} rx="8" fill={b.fill} opacity="0.2" />
          <rect x={b.x} y={206 - b.h} width="56" height={b.h} rx="8" fill="url(#wk14ww-bar)" />
          <rect x={b.x} y={206 - b.h} width="56" height="5" rx="2.5" fill={b.fill} />
          <text x={b.x + 28} y={198 - b.h} textAnchor="middle" fill={b.fill} fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="11" letterSpacing="1.5">{b.label}</text>
        </g>
      ))}
      <text x="400" y="34" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="12" letterSpacing="4">THE DARKNESS REPORT</text>
      <rect x="120" y="222" width="560" height="64" rx="14" fill="rgba(3,8,20,0.84)" stroke="rgba(126,170,255,0.25)" />
      <text x="400" y="253" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="24" letterSpacing="1">WEEK 14 WAIVER WIRE</text>
      <text x="400" y="274" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="600" fontSize="12" letterSpacing="3">THE BIG THREE &middot; FAAB LADDER &middot; D/ST &middot; IDP &middot; RECEIPTS</text>
    </Box>
  );
}

const BIG_THREE = [
  {
    id: 'pat-bryant', rank: 1, name: 'Pat Bryant', pos: 'WR', team: 'DEN', matchup: 'at NYJ',
    min: 8, max: 12, rostered: '6.3% rostered', window: 'Season', windowTone: 'var(--success)',
    take: 'Bryant caught all 8 of his targets for 115 yards and 2 TDs in the 41-10 win over Miami, a 30% target share, worth 27.5 points. Courtland Sutton did not have a target in the same game. Denver is at the Jets as a 3-point favorite, implied for 22.75.',
    pro: "He is second on Denver's chart, his share has gone 13%, 18% and 30% in his last three games, and he is at 6.3% rostered.",
    con: 'He had not caught more than 4 passes in a game this season before Sunday, Bo Nix threw 27 passes, and Miami lost by 31. It is one game.',
  },
  {
    id: 'cam-ward', rank: 2, name: 'Cam Ward', pos: 'QB', team: 'TEN', matchup: 'at DET',
    min: 6, max: 10, rostered: '40.5% rostered', window: 'Season', windowTone: 'var(--success)',
    take: "Ward went 19 of 25 for 285 yards and 2 TDs in the 27-20 win over Washington, with a rushing TD, worth 26.1 points. That is 19.1, 22.2, 24.4 and 26.1 in four straight games. Tennessee is at Detroit as an 8.5-point underdog, implied for 23.0, in the game with the week's highest total, 54.5.",
    pro: "He has scored 19 or more in four straight games, the number has gone up each week, and he plays indoors in the week's highest total.",
    con: "He is at 40.5% rostered, so he is gone in a lot of superflex leagues. Wan'Dale Robinson and Chimere Dike are on IR, and Tony Pollard had 37 carries against Washington.",
  },
  {
    id: 'sione-vaki', rank: 3, name: 'Sione Vaki', pos: 'RB', team: 'DET', matchup: 'vs TEN',
    min: 5, max: 8, rostered: '1.8% rostered', window: 'If Gibbs sits', windowTone: 'var(--warning)',
    take: "Vaki ran 9 times for 50 yards in the 20-12 win at Atlanta. Jahmyr Gibbs left that game in the second half and was diagnosed Monday with a low-ankle sprain (Adam Schefter and Ian Rapoport). He is listed questionable. Detroit hosts Tennessee as an 8.5-point favorite, implied for 31.5, the week's highest implied total.",
    pro: "He had the Lions' only running back carries besides Gibbs, the team is implied for 31.5, and he is at 1.8% rostered.",
    con: 'Gibbs is day-to-day, not out. Dan Campbell said Isiah Pacheco, who is on IR, is "in line to be activated" if Gibbs cannot play Sunday (Dave Birkett), so the carries would be shared. Vaki has not had more than 11 carries in a game this season.',
  },
];

// Bid ranges, % of a $100 budget. Big Three first, then the top of the priced board.
const LADDER = [
  ['Pat Bryant', 'WR', 8, 12, true],
  ['Cam Ward', 'QB', 6, 10, true],
  ['Sione Vaki', 'RB', 5, 8, true],
  ['Shedeur Sanders', 'QB', 5, 8, false],
  ['Emanuel Wilson', 'RB', 4, 7, false],
  ['Audric Estime', 'RB', 3, 5, false],
  ['Keenan Allen', 'WR', 3, 5, false],
  ['Tommy DeVito', 'QB', 3, 5, false],
  ['Devaughn Vele', 'WR', 2, 4, false],
  ['Xavier Restrepo', 'WR', 2, 4, false],
];

// Implied points for the offense each defense faces. Lower is better for the defense.
const DST_TARGETS = [
  { def: 'CHI', opp: 'MIA', pts: 13.5, kind: 'stream' },
  { def: 'CLE', opp: 'ATL', pts: 16, kind: 'stream' },
  { def: 'SEA', opp: 'NYG', pts: 16.75, kind: 'stream' },
  { def: 'MIN', opp: 'NE', pts: 17, kind: 'stream' },
  { def: 'JAX', opp: 'PIT', pts: 17, kind: 'stream' },
  { def: 'PHI', opp: 'IND', pts: 19.25, kind: 'stream' },
  { def: 'DEN', opp: 'NYJ', pts: 19.75, kind: 'stream' },
  { def: 'LV', opp: 'LAC', pts: 20, kind: 'stream' },
  { def: 'NYG', opp: 'SEA', pts: 23.75, kind: 'avoid' },
  { def: 'CIN', opp: 'KC', pts: 25.25, kind: 'avoid' },
  { def: 'NO', opp: 'CAR', pts: 25.5, kind: 'avoid' },
  { def: 'GB', opp: 'BUF', pts: 26, kind: 'avoid' },
  { def: 'LAR', opp: 'SF', pts: 26, kind: 'avoid' },
  { def: 'MIA', opp: 'CHI', pts: 30, kind: 'avoid' },
  { def: 'TEN', opp: 'DET', pts: 31.5, kind: 'avoid' },
];

const Body = () => (
  <>
    <HeroBanner />
    <Lead>
      Week 13 put Jahmyr Gibbs on the injury report with a low-ankle sprain and ended Jadarian
      Price&apos;s season. Pat Bryant, a dollar name in this column a week ago, caught 8 passes for
      115 yards and 2 TDs. Arizona and Dallas are on bye. Last week&apos;s Big Three went 1 for 3 for
      the third week running, and the five board quarterbacks who played scored 83.5. Let&apos;s spend.
    </Lead>
    <P>
      Every bid below is a percentage of a $100 FAAB budget. The league is half-PPR with one
      quarterback slot and a superflex. Rostered figures come from our own snapshot, taken early
      Tuesday. Lines are ESPN&apos;s as of Tuesday. Injury statuses are our database as of
      Tuesday with Monday&apos;s reporting layered on, and where the two disagree I trust the
      database and say so. Two teams are on bye: Arizona and Dallas. Thursday night is Minnesota
      at New England at 8:15 p.m. ET. Sunday has the 1:00, 4:05 and 4:25 p.m. ET kickoffs, then
      Buffalo at Green Bay at night. Monday night is Pittsburgh at Jacksonville. Week 13 snap
      counts are not in our data yet, so I quote yards, catches, targets, target share and points,
      plus carries from ESPN&apos;s box scores.
    </P>

    <H2>The Big Three</H2>
    <P>
      Bryant for the targets, Ward for the points, Vaki for the window. Ward is priced for a
      superflex league. In a one-quarterback league he is a $1 streamer and Vaki is your second
      claim. All three play on Sunday, so none of these claims is racing Thursday night&apos;s kickoff.
    </P>
    {BIG_THREE.map((p) => <PriorityCard key={p.id} p={p} />)}
    <H3>Not in the Big Three: Sanders and Wilson</H3>
    <P>
      Shedeur Sanders and Emanuel Wilson are fourth and fifth on the board. Sanders has scored 22.7
      and 21.9 in his two starts and is at 7.0% rostered. Wilson is the back behind Zach Charbonnet in Seattle now that Price is out for the season, and he had 14 carries for 87 yards on Monday night. In a
      superflex league, Sanders goes ahead of Vaki. If you roster Gibbs, Vaki goes ahead of everybody.
    </P>

    <H2>The FAAB Ladder</H2>
    <P>
      The top of the priced board on one scale. Highlighted bars are the Big Three. Anything that
      tops out at 8% or less is a cheap bid: pick a number in the range and don&apos;t lose sleep.
      Bryant and Ward are the only bids on it above 8%.
    </P>
    <FaabLadder ladder={LADDER} />

    <H2>The Full Board</H2>
    <P>
      Window is how long the role should last. Season means no starter is coming back to take it,
      and &quot;If X sits&quot; means exactly that. Rostered% is our snapshot, so a name at 45% is
      already in almost half the leagues out there.
    </P>
    <Table aria-label="Week 14 offensive waiver board">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Why</TH><TH scope="col">Wk 14</TH><TH scope="col">Window</TH><TH scope="col">Bid</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Pat Bryant</strong></TD><TD>WR</TD><TD>DEN</TD><TD>8 for 115 and 2 TDs on 8 targets, a 30% share.</TD><TD>at NYJ</TD><TD>Season</TD><TD>8&ndash;12%</TD><TD>6.3%</TD></TR>
        <TR><TD>2</TD><TD><strong>Cam Ward</strong></TD><TD>QB</TD><TD>TEN</TD><TD>19.1, 22.2, 24.4 and 26.1 in his last four games.</TD><TD>at DET</TD><TD>Season</TD><TD>6&ndash;10%</TD><TD>40.5%</TD></TR>
        <TR><TD>3</TD><TD><strong>Sione Vaki</strong></TD><TD>RB</TD><TD>DET</TD><TD>9 carries for 50. Gibbs is listed questionable, and Detroit is implied for 31.5.</TD><TD>vs TEN</TD><TD>If Gibbs sits</TD><TD>5&ndash;8%</TD><TD>1.8%</TD></TR>
        <TR><TD>4</TD><TD><strong>Shedeur Sanders</strong></TD><TD>QB</TD><TD>CLE</TD><TD>209 yards, 2 TDs and 75 rushing yards, worth 21.9.</TD><TD>vs ATL</TD><TD>Season</TD><TD>5&ndash;8%</TD><TD>7.0%</TD></TR>
        <TR><TD>5</TD><TD><strong>Emanuel Wilson</strong></TD><TD>RB</TD><TD>SEA</TD><TD>14 carries for 87 behind Charbonnet. Price is out for the season.</TD><TD>vs NYG</TD><TD>Season</TD><TD>4&ndash;7%</TD><TD>26.2%</TD></TR>
        <TR><TD>6</TD><TD><strong>Audric Estime</strong></TD><TD>RB</TD><TD>NO</TD><TD>19 carries for 106 next to Etienne&apos;s 17 for 118.</TD><TD>at CAR</TD><TD>Split with Etienne</TD><TD>3&ndash;5%</TD><TD>10.3%</TD></TR>
        <TR><TD>7</TD><TD><strong>Keenan Allen</strong></TD><TD>WR</TD><TD>SF</TD><TD>7 for 99 and a TD on 7 targets with Samuel inactive.</TD><TD>vs LAR</TD><TD>If Samuel sits</TD><TD>3&ndash;5%</TD><TD>45.6%</TD></TR>
        <TR><TD>8</TD><TD><strong>Tommy DeVito</strong></TD><TD>QB</TD><TD>NE</TD><TD>14.7 and 21.7 in his last two games, with Maye out.</TD><TD>vs MIN (Thu)</TD><TD>While Maye is out</TD><TD>3&ndash;5%</TD><TD>2.0%</TD></TR>
        <TR><TD>9</TD><TD><strong>Devaughn Vele</strong></TD><TD>WR</TD><TD>NO</TD><TD>11.1, 10.2 and 10.5 in three straight games. His share was 23%.</TD><TD>at CAR</TD><TD>Season</TD><TD>2&ndash;4%</TD><TD>36.7%</TD></TR>
        <TR><TD>10</TD><TD><strong>Xavier Restrepo</strong></TD><TD>WR</TD><TD>TEN</TD><TD>7 for 49 on 7 targets, a 28% share. Wan&apos;Dale Robinson and Dike are on IR.</TD><TD>at DET</TD><TD>Season</TD><TD>2&ndash;4%</TD><TD>0.1%</TD></TR>
        <TR><TD>11</TD><TD><strong>Baker Mayfield</strong></TD><TD>QB</TD><TD>TB</TD><TD>19.1, 14.9 and 19.4 in his last three games.</TD><TD>at BAL</TD><TD>Superflex stream</TD><TD>2&ndash;4%</TD><TD>30.1%</TD></TR>
        <TR><TD>12</TD><TD><strong>Fernando Mendoza</strong></TD><TD>QB</TD><TD>LV</TD><TD>13.9, 22.9 and 12.0 before the bye. Las Vegas is implied for 23.5.</TD><TD>vs LAC</TD><TD>Season</TD><TD>2&ndash;4%</TD><TD>28.3%</TD></TR>
        <TR><TD>13</TD><TD><strong>Cade Otton</strong></TD><TD>TE</TD><TD>TB</TD><TD>5 for 60 and 4 for 58 in his last two games.</TD><TD>at BAL</TD><TD>Stream</TD><TD>2&ndash;4%</TD><TD>15.8%</TD></TR>
        <TR><TD>14</TD><TD><strong>DeMario Douglas</strong></TD><TD>WR</TD><TD>NE</TD><TD>5 for 76 on 7 targets, a 28% share. Listed questionable.</TD><TD>vs MIN (Thu)</TD><TD>Stream</TD><TD>2&ndash;4%</TD><TD>40.2%</TD></TR>
        <TR><TD>15</TD><TD><strong>Michael Mayer</strong></TD><TD>TE</TD><TD>LV</TD><TD>5 for 73 and a TD on a 36% share before the bye.</TD><TD>vs LAC</TD><TD>If Bowers sits</TD><TD>2&ndash;4%</TD><TD>21.0%</TD></TR>
        <TR><TD>16</TD><TD><strong>Justice Hill</strong></TD><TD>RB</TD><TD>BAL</TD><TD>15.6 and 13.5 in the two games before the bye, with a TD in each.</TD><TD>vs TB</TD><TD>Change of pace</TD><TD>2&ndash;4%</TD><TD>32.3%</TD></TR>
        <TR><TD>17</TD><TD><strong>Andrei Iosivas</strong></TD><TD>WR</TD><TD>CIN</TD><TD>3 for 45 on 6 targets with Higgins inactive.</TD><TD>vs KC</TD><TD>If Higgins sits</TD><TD>1&ndash;3%</TD><TD>4.2%</TD></TR>
        <TR><TD>18</TD><TD><strong>Adonai Mitchell</strong></TD><TD>WR</TD><TD>NYJ</TD><TD>3 for 65 and a TD on a 20% share before the bye.</TD><TD>vs DEN</TD><TD>Stream</TD><TD>1&ndash;3%</TD><TD>39.1%</TD></TR>
      </TBody>
    </Table>
    <P>
      Four of these bids hang on an injury report. Vaki needs Gibbs out, Keenan Allen needs Deebo
      Samuel Sr. out, Mayer needs Brock Bowers out and Iosivas needs Tee Higgins out. New England plays Thursday night, so the DeVito and DeMario Douglas claims have to clear first.
    </P>
    <P>
      Off the board, for a dollar if your wire is thin: Ameer Abdullah (JAX RB, 11.2%) had 12
      carries for 51 yards and 2 catches at Chicago, the most touches in Jacksonville&apos;s backfield,
      but the Jaguars signed J.K. Dobbins on Monday and Bhayshul Tuten is listed questionable. David
      Njoku (LAC TE, 0.9%) caught 5 for 38 on 5 targets, a 19% share. Darnell Mooney (NYG WR, 1.2%)
      caught 3 for 106 on 5 targets. Pat Freiermuth (PIT TE, 36.7%) caught 4 for 28 and a TD on 6
      targets, a 21% share. Xavier Hutchinson (HOU WR, 25.0%) caught 4 for 83 on 7 targets. Mason
      Rudolph (PIT QB, 3.9%), Spencer Rattler (NO QB, 1.1%) and Marcus Mariota (WSH QB, 0.7%) are the
      superflex dollars, and the Superflex Corner below explains each.
    </P>
    <P>
      Three stashes: Harrison Wallace III (ARI WR, 0.4%) caught all 10 of his targets for 114 yards
      against Philadelphia, a 42% share after 23% and 19%, and Arizona is on bye. Malik Willis (MIA
      QB, 5.2%) is on IR with a core injury, and Jeff Hafley said Monday that he will be designated
      for return this week (Barry Jackson). Brandon Aiyuk (WSH WR, 20.4%) was not signed off
      Washington&apos;s practice squad for the Tennessee game (Adam Schefter). ESPN has reported that the Commanders were targeting the December 13 game against Houston for his debut, and that
      game is Sunday.
    </P>

    <H2>Superflex Corner</H2>
    <P>
      Quarterbacks are where this format is won on the wire, so here is the ranking, with Week 13 points.
    </P>
    <UL>
      <LI>
        <strong>Cam Ward</strong> (TEN, 40.5% rostered) is first at 26.1, 19 of 25 for 285 yards and 2 TDs with a rushing TD in the 27-20 win over Washington. He has scored 19.1, 22.2, 24.4 and 26.1 in four straight games. Tennessee is at Detroit as an 8.5-point underdog, implied for 23.0, and the total of 54.5 is the week&apos;s highest.
      </LI>
      <LI>
        <strong>Shedeur Sanders</strong> (CLE, 7.0%) scored 21.9 in the 27-10 win over Cincinnati, 14 of 21 for 209 yards and 2 TDs with 11 carries for 75 yards. He has made two starts this season and scored 22.7 and 21.9. Cleveland hosts Atlanta as a 4.5-point favorite, implied for 20.5.
      </LI>
      <LI>
        <strong>Tommy DeVito</strong> (NE, 2.0%) scored 21.7 in the 26-24 win over Buffalo, 19 of 25 for 265 yards and 2 TDs with 31 rushing yards. Buffalo sacked him six times. Drake Maye is listed out, and DeVito is first on New England&apos;s chart. The Patriots host Minnesota on Thursday night as a 5.5-point underdog, implied for 17.0. Twice now I have called him a stash, not a start, and he has scored 14.7 and 21.7.
      </LI>
      <LI>
        <strong>Baker Mayfield</strong> (TB, 30.1%) scored 19.4 in the 20-12 win over the Chargers, 19 of 27 for 234 yards, a TD and an interception with a rushing TD. That is 19.1, 14.9 and 19.4 in three straight games. Tampa Bay is at Baltimore as a 2.5-point underdog, implied for 20.5.
      </LI>
      <LI>
        <strong>Fernando Mendoza</strong> (LV, 28.3%) is back from the bye. He scored 13.9, 22.9 and 12.0 in the three games before it. Las Vegas hosts the Chargers as a 3.5-point favorite, implied for 23.5.
      </LI>
      <LI>
        <strong>Bo Nix</strong> (DEN, 64.2%) scored 22.4 on 23 of 27 for 258 yards and 3 TDs in the 41-10 win over Miami, after 11.5 and 1.5 in the two games before. Denver is at the Jets, implied for 22.75. Check your wire: he is available in about a third of leagues.
      </LI>
      <LI>
        <strong>Geno Smith</strong> (NYJ, 14.9%) is back from the bye after 19.4 and 13.5. Aaron Glenn said Monday that &quot;right now, Geno&apos;s our starter&quot; (Rich Cimini). The Jets host Denver as a 3-point underdog, implied for 19.75.
      </LI>
      <LI>
        <strong>Jacoby Brissett</strong> (BAL, 9.8%) is back from the bye after 13.7 and 14.4. Baltimore hosts Tampa Bay as a 2.5-point favorite, implied for 23.0.
      </LI>
      <LI>
        <strong>Anthony Richardson Sr.</strong> (IND, 4.5%) scored 16.9 in his first start of the season, before the bye. Shane Steichen said Monday that he is expected to remain the starter for the rest of the season (Jake Arthur). Indianapolis is at Philadelphia as a 3-point underdog, implied for 19.25.
      </LI>
      <LI>
        <strong>J.J. McCarthy</strong> (NYG, 31.6%) scored 14.0 on 19 of 34 for 238 yards, 2 TDs and 2 interceptions in the 33-23 loss to San Francisco. The Giants are at Seattle as a 7-point underdog, implied for 16.75. Sit him if you have anybody above him here.
      </LI>
      <LI>
        <strong>Mason Rudolph</strong> (PIT, 3.9%) scored 13.6 on 20 of 29 for 286 yards, a TD and an interception in the 13-10 win over Houston. Pittsburgh is at Jacksonville on Monday night as a 6.5-point underdog, implied for 17.0. He is still a stash.
      </LI>
      <LI>
        <strong>Spencer Rattler</strong> (NO, 1.1%) scored 13.1 in the 33-20 loss to Green Bay, 12 of 24 for 114 yards, 2 TDs and an interception with 25 rushing yards. Green Bay sacked him four times. Tyler Shough is listed out. New Orleans is at Carolina as a 5.5-point underdog, implied for 20.0.
      </LI>
      <LI>
        <strong>Marcus Mariota</strong> (WSH, 0.7%) scored 19.5 in relief at Tennessee, 14 of 24 for 240 yards with 5 carries for 59 yards and a TD. Dan Quinn said Monday that the MRI on Jayden Daniels&apos; left ankle came back clean and that Daniels will practice this week (Nicki Jhabvala). Mariota is a bid only if Daniels sits.
      </LI>
      <LI>
        <strong>Joe Milton</strong> (PHI, 47.4%) scored 9.8 on 15 of 28 for 155 yards, 2 TDs and 2 interceptions in the 39-38 loss at Arizona. His four starts have been worth 13.2, 6.3, 30.7 and 9.8. Philadelphia hosts Indianapolis as a 3-point favorite, implied for 22.25. Hold him in superflex. Do not pay last week&apos;s price again.
      </LI>
      <LI>
        <strong>Sam Darnold</strong> (SEA, 57.3%) scored 6.3 on 10 of 14 for 137 yards in the 36-10 win over Dallas, a game in which Seattle&apos;s running backs had 37 carries. Seattle hosts the Giants as a 7-point favorite, implied for 23.75. Hold.
      </LI>
      <LI>
        <strong>Justin Herbert</strong> (LAC, 31.2%) returned from a one-game absence and scored 5.0 on 17 of 28 for 189 yards and 2 interceptions in the 20-12 loss at Tampa Bay. The Chargers fired offensive coordinator Mike McDaniel on Monday. They are at Las Vegas, implied for 20.0.
      </LI>
      <LI>
        <strong>On bye:</strong> Kedon Slovis (ARI, 1.1%) scored 21.4 in his first career start, 17 of 23 for 309 yards, 3 TDs and an interception in the 39-38 win over Philadelphia. Last week I told you to avoid Arizona&apos;s quarterbacks. Carson Beck is listed out with a back injury and is expected to return in Week 15, so Slovis is not a stash.
      </LI>
      <LI>
        <strong>Avoid Kyle McCord</strong> (MIA, 0.9%, 10.8): Denver sacked him four times, Miami is implied for 13.5 against Chicago, the week&apos;s lowest implied total, and Willis will be designated for return this week.
      </LI>
      <LI>
        <strong>Avoid Andy Dalton</strong> (ATL, 0.4%, 10.4), 23 of 40 for 253 yards, a TD and 2 interceptions in the 20-12 loss to Detroit. Kevin Stefanski ruled Michael Penix Jr. out of Sunday&apos;s game at Cleveland (Marc Raimondi), and Dalton is second on Atlanta&apos;s chart. The Falcons are implied for 16.0.
      </LI>
      <LI>
        <strong>Deshaun Watson</strong> (12.5%), <strong>Aaron Rodgers</strong> (10.9%) and <strong>Kyler Murray</strong> (21.0%) are cuts. Watson is out for the season, Rodgers is a free agent, and Murray was Minnesota&apos;s No. 2 quarterback behind Kirk Cousins for the second straight week.
      </LI>
    </UL>

    <H2>D/ST Streaming Board</H2>
    <P>
      The recipe never changes: a backup quarterback, a thin set of weapons, and a low implied
      total. The chart below is the implied total of the offense each defense faces. Short bar,
      happy defense. D/ST rostered percentages are not in our snapshot, so check your own wire
      before you plan around a name.
    </P>
    <OpponentChart targets={DST_TARGETS} />
    <UL>
      <LI>
        <strong>Chicago D/ST</strong> is at Miami (13.5), the lowest implied total on the board by two and a half points. Denver sacked Kyle McCord four times. The Bears D/ST scored 18 against Jacksonville and intercepted Trevor Lawrence three times.
      </LI>
      <LI>
        <strong>Cleveland D/ST</strong> hosts Atlanta (16.0), with Michael Penix Jr. ruled out. Andy Dalton threw 2 interceptions against Detroit. The Browns D/ST scored 13 against Cincinnati and sacked Joe Burrow five times.
      </LI>
      <LI>
        <strong>Seattle D/ST</strong> hosts the Giants (16.75). The Seahawks D/ST scored 16 against Dallas and intercepted Dak Prescott twice. J.J. McCarthy threw 2 interceptions at home against San Francisco.
      </LI>
      <LI>
        <strong>Minnesota D/ST</strong> is at New England (17.0) on Thursday night, with Drake Maye listed out. Buffalo sacked Tommy DeVito six times. The Vikings D/ST scored 8 against Carolina.
      </LI>
      <LI>
        <strong>Jacksonville D/ST</strong> hosts Pittsburgh (17.0) on Monday night, with Mason Rudolph first on Pittsburgh&apos;s chart. The Jaguars D/ST scored 2 at Chicago, so this is about the opponent.
      </LI>
      <LI>
        <strong>Philadelphia D/ST</strong> hosts Indianapolis (19.25), in Anthony Richardson Sr.&apos;s second start of the season. The Eagles D/ST scored 9 at Arizona in a game Philadelphia lost 39-38.
      </LI>
      <LI>
        <strong>Denver D/ST</strong> is at the Jets (19.75). The Broncos D/ST scored 15 against Miami.
      </LI>
      <LI>
        <strong>Las Vegas D/ST</strong> hosts the Chargers (20.0). Justin Herbert threw 2 interceptions at Tampa Bay, the Chargers scored 12, and they fired their offensive coordinator on Monday.
      </LI>
    </UL>
    <P>
      <strong>Avoid:</strong> Tennessee (faces Detroit, 31.5), Miami (faces Chicago, 30.0), the Rams (faces San Francisco, 26.0), Green Bay (faces Buffalo, 26.0), New Orleans (faces Carolina, 25.5), Cincinnati (faces Kansas City, 25.25) and the Giants (faces Seattle, 23.75). The grey bars above are those defenses. Four more defenses face an offense implied for 23.5: Washington (Houston), the Chargers (Las Vegas), Buffalo (Green Bay) and Pittsburgh (Jacksonville). None of the four is a stream. Carolina D/ST hosts New Orleans (20.0) and Spencer Rattler, whom Green Bay sacked four times: it is the ninth stream if the eight above are gone.
    </P>

    <H2>Kickers</H2>
    <P>
      Kicker ownership is in our snapshot. The play is a kicker on an offense that scores, and the
      best number that is widely available is Chicago&apos;s 30.0 at Miami. Points are Week 12 then Week 13.
    </P>
    <Table aria-label="Week 14 kicker streamers">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Kicker</TH><TH scope="col">Team</TH><TH scope="col">Team total</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Cairo Santos</strong></TD><TD>CHI</TD><TD>30.0 at MIA; 8 and 10</TD><TD>29.0%</TD></TR>
        <TR><TD>2</TD><TD><strong>Eddy Pineiro</strong></TD><TD>SF</TD><TD>26.0 vs LAR; 8 and 9</TD><TD>30.8%</TD></TR>
        <TR><TD>3</TD><TD><strong>Trey Smack</strong></TD><TD>GB</TD><TD>23.5 vs BUF; 10 and 18</TD><TD>6.0%</TD></TR>
        <TR><TD>4</TD><TD><strong>Justin Tucker</strong></TD><TD>KC</TD><TD>25.25 at CIN; 10 in his first game for Kansas City</TD><TD>4.8%</TD></TR>
        <TR><TD>5</TD><TD><strong>Ryan Fitzgerald</strong></TD><TD>CAR</TD><TD>25.5 vs NO; 8 and 3</TD><TD>5.3%</TD></TR>
      </TBody>
    </Table>
    <P>
      Jake Bates (DET, 66.2%) has the week&apos;s highest team total at 31.5, so check your wire for
      him first. Jason Myers (SEA, 56.2%) scored 13 on Monday night, with Seattle implied for 23.75.
      Joey Slye (TEN, 6.0%) scored 9 and 9 and kicks indoors at Detroit, with the Titans implied for
      23.0. Wil Lutz (DEN, 13.9%) scored 4 and 14, with Denver implied for 22.75 at the Jets. In Kansas City,
      Andy Reid said Monday that &quot;there&apos;s a good chance&quot; Tucker kicks again Sunday at
      Cincinnati (Ian Rapoport), which would leave Harrison Butker (39.0%) inactive again. Tucker made
      3 of his 4 field goal attempts against the Rams. Drew Stevens (WSH) went from 8.0% to 55.7%
      rostered after scoring 18, 13 and 10. Last week&apos;s five streamers scored 51 between them:
      Smack 18, Stevens 10, Santos 10, Pineiro 9 and Evan McPherson 4.
    </P>

    <H2>IDP Waiver Board</H2>
    <P>
      Lines are Week 13 box scores from our database. IDP rostered percentages are not tracked, so I
      can&apos;t tell you who is sitting on your wire. Tackle volume is the currency at linebacker and
      safety. Pressure is the currency on the line. Miami is a 16.5-point underdog against Chicago,
      Tennessee is an 8.5-point underdog at Detroit, the Giants are 7-point underdogs at Seattle and
      Pittsburgh is a 6.5-point underdog at Jacksonville, so those defenses will be on the field.
      Jacob Rodriguez and Boye Mafe are on the board for the third week running, and Jeremy Reaves
      for the second.
    </P>
    <H3>Linebacker</H3>
    <Table aria-label="IDP linebackers">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 13</TH><TH scope="col">Wk 14</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Quincy Williams</strong></TD><TD>CLE</TD><TD><Tag kind="both" /></TD><TD>7 solo and 6 assisted tackles, a sack, 3 tackles for loss, a pass defended and a forced fumble.</TD><TD>vs ATL</TD></TR>
        <TR><TD>2</TD><TD><strong>Jihaad Campbell</strong></TD><TD>PHI</TD><TD><Tag kind="both" /></TD><TD>6 solo and 6 assisted tackles, a sack and a tackle for loss.</TD><TD>vs IND</TD></TR>
        <TR><TD>3</TD><TD><strong>Nolan Smith Jr.</strong></TD><TD>PHI</TD><TD><Tag kind="BP" /></TD><TD>4 solo and 3 assisted tackles, 2 sacks, 2 tackles for loss and a forced fumble.</TD><TD>vs IND</TD></TR>
        <TR><TD>4</TD><TD><strong>Dre Greenlaw</strong></TD><TD>SF</TD><TD><Tag kind="both" /></TD><TD>4 solo and 5 assisted tackles, an interception, 2 passes defended and a tackle for loss.</TD><TD>vs LAR</TD></TR>
        <TR><TD>5</TD><TD><strong>Jacob Rodriguez</strong></TD><TD>MIA</TD><TD><Tag kind="T" /></TD><TD>5 solo and 6 assisted tackles and a tackle for loss.</TD><TD>vs CHI</TD></TR>
        <TR><TD>6</TD><TD><strong>Sonny Styles</strong></TD><TD>WSH</TD><TD><Tag kind="T" /></TD><TD>7 solo and 6 assisted tackles and a pass defended.</TD><TD>vs HOU</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive line and edge</H3>
    <Table aria-label="IDP defensive line">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Week 13</TH><TH scope="col">Wk 14</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Carl Granderson</strong></TD><TD>DE</TD><TD>NO</TD><TD>2 solo and 1 assisted tackle, 2 sacks and 2 tackles for loss.</TD><TD>at CAR</TD></TR>
        <TR><TD>2</TD><TD><strong>Chris Jones</strong></TD><TD>DT</TD><TD>KC</TD><TD>2 solo and 1 assisted tackle, 2 sacks and 2 tackles for loss.</TD><TD>at CIN</TD></TR>
        <TR><TD>3</TD><TD><strong>Ed Oliver</strong></TD><TD>DT</TD><TD>BUF</TD><TD>3 solo and 3 assisted tackles, 1.5 sacks and 2 tackles for loss.</TD><TD>at GB (Sun night)</TD></TR>
        <TR><TD>4</TD><TD><strong>Zach Allen</strong></TD><TD>DE</TD><TD>DEN</TD><TD>3 solo tackles, a sack and 3 tackles for loss.</TD><TD>at NYJ</TD></TR>
        <TR><TD>5</TD><TD><strong>Boye Mafe</strong></TD><TD>DE</TD><TD>CIN</TD><TD>2 solo and 1 assisted tackle, a sack, a tackle for loss and a pass defended.</TD><TD>vs KC</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive back</H3>
    <Table aria-label="IDP defensive backs">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 13</TH><TH scope="col">Wk 14</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Quentin Lake</strong></TD><TD>S</TD><TD>LAR</TD><TD><Tag kind="both" /></TD><TD>10 solo and 3 assisted tackles, an interception, a pass defended and a tackle for loss.</TD><TD>at SF</TD></TR>
        <TR><TD>2</TD><TD><strong>Jeremy Reaves</strong></TD><TD>S</TD><TD>WSH</TD><TD><Tag kind="T" /></TD><TD>10 solo and 3 assisted tackles.</TD><TD>vs HOU</TD></TR>
        <TR><TD>3</TD><TD><strong>Ji&apos;Ayir Brown</strong></TD><TD>S</TD><TD>SF</TD><TD><Tag kind="BP" /></TD><TD>5 solo and 2 assisted tackles, an interception and 3 passes defended.</TD><TD>vs LAR</TD></TR>
        <TR><TD>4</TD><TD><strong>Jaylon Johnson</strong></TD><TD>CB</TD><TD>CHI</TD><TD><Tag kind="BP" /></TD><TD>2 solo and 1 assisted tackle, a sack, a tackle for loss, 2 interceptions and 3 passes defended.</TD><TD>at MIA</TD></TR>
        <TR><TD>5</TD><TD><strong>Jessie Bates III</strong></TD><TD>S</TD><TD>JAX</TD><TD><Tag kind="both" /></TD><TD>7 solo and 1 assisted tackle, a sack, a tackle for loss and a forced fumble.</TD><TD>vs PIT (Mon)</TD></TR>
        <TR><TD>6</TD><TD><strong>Will Lee III</strong></TD><TD>CB</TD><TD>CAR</TD><TD><Tag kind="T" /></TD><TD>7 solo and 3 assisted tackles and 2 passes defended.</TD><TD>vs NO</TD></TR>
      </TBody>
    </Table>
    <P>
      Tackle-heavy scoring: bump the Tackles tags a tier. Big-play scoring: bump the Big play tags.
      Quincy Williams, Jihaad Campbell and Dre Greenlaw carry both at linebacker, and Quentin Lake and
      Jessie Bates III carry both in the secondary.
    </P>

    <H2>The Injury Ledger</H2>
    <H3>Out or on IR</H3>
    <UL>
      <LI><strong>Jadarian Price</strong> (SEA RB): listed out in our data. He tore his ACL in Thursday&apos;s practice and is out for the rest of the season, per ESPN. Emanuel Wilson.</LI>
      <LI><strong>Michael Penix Jr.</strong> (ATL QB): shoulder, listed out. Kevin Stefanski ruled him out of Sunday&apos;s game at Cleveland and would not say whether he will miss more games (Marc Raimondi). Dalton.</LI>
      <LI><strong>Drake Maye</strong> (NE QB): listed out. DeVito. <strong>A.J. Brown</strong> (NE WR): IR, hamstring. <strong>TreVeyon Henderson</strong> (NE RB): IR, illness.</LI>
      <LI><strong>Tyler Shough</strong> (NO QB): listed out. Rattler started against Green Bay in his place.</LI>
      <LI><strong>Colston Loveland</strong> (CHI TE): listed out. Sam Roush had no catch on 2 targets in his place.</LI>
      <LI><strong>Kenny Gainwell</strong> (TB RB): IR, shoulder, placed there last week (Greg Auman). Bucky Irving had 30 carries and 3 catches against the Chargers.</LI>
      <LI><strong>Davante Adams</strong> (LAR WR): IR, hamstring. Sean McVay said the Rams will not open his practice window during Week 14 (Greg Beacham). <strong>Puka Nacua</strong> (LAR WR): IR. He is expected to miss four to five months after surgery on his right MCL (Adam Schefter). <strong>Terrance Ferguson</strong> (LAR TE): IR. McVay said he will not be activated this season (Stu Jackson).</LI>
      <LI><strong>Jeremiyah Love</strong> (ARI RB): IR. Mike LaFleur said Monday that Love is &quot;looking good&quot; to return after Arizona&apos;s bye (Dani Sureck). <strong>Carson Beck</strong> (ARI QB): back, listed out. <strong>Michael Wilson</strong> (ARI WR): IR, neck. Arizona is on bye.</LI>
      <LI><strong>Isiah Pacheco</strong> (DET RB): IR, back. Dan Campbell said he is &quot;in line to be activated&quot; if Gibbs cannot play Sunday (Dave Birkett).</LI>
      <LI><strong>Tyrone Tracy Jr.</strong> (NYG RB): IR, hamstring. John Harbaugh said Monday that he is &quot;pretty optimistic&quot; Tracy returns this week, and that his status for Seattle is &quot;up in the air&quot; (Dan Duggan).</LI>
      <LI><strong>Malik Willis</strong> (MIA QB): IR, core. Jeff Hafley said Monday that he will be designated for return this week, and &quot;Is he fully there and ready to play this week? I don&apos;t know yet&quot; (Barry Jackson).</LI>
      <LI><strong>Alec Pierce</strong> (IND WR): IR, heel. Shane Steichen said Monday that he is not expected to practice during Week 14 (Jake Arthur).</LI>
      <LI><strong>Antonio Williams</strong> (WSH WR): listed out. <strong>Terry McLaurin</strong> (WSH WR): IR, knee.</LI>
      <LI><strong>Wan&apos;Dale Robinson</strong> (TEN WR) and <strong>Chimere Dike</strong> (TEN WR): IR, and both are out for the season. Restrepo. <strong>Tyjae Spears</strong> (TEN RB): IR, knee.</LI>
      <LI><strong>Lamar Jackson</strong> (BAL QB): IR, thumb. Brissett. <strong>Jalen Hurts</strong> (PHI QB): IR. <strong>Deshaun Watson</strong> (CLE QB): IR, out for the season. <strong>De&apos;Von Achane</strong> (MIA RB): IR, knee. <strong>Malik Washington</strong> (MIA WR): IR, knee. <strong>Brian Robinson Jr.</strong> (ATL RB): IR, hamstring.</LI>
      <LI><strong>Jake Ferguson</strong> (DAL TE): listed out. Dallas is on bye.</LI>
    </UL>
    <H3>Doubtful, questionable and day-to-day</H3>
    <UL>
      <LI><strong>Jahmyr Gibbs</strong> (DET RB): low-ankle sprain, listed questionable. He left the Atlanta game in the second half, he was diagnosed Monday with a low-ankle sprain (Adam Schefter and Ian Rapoport) and is day-to-day, and Dan Campbell said Monday that he is &quot;sore&quot;. Vaki.</LI>
      <LI><strong>Jayden Daniels</strong> (WSH QB): left ankle, listed questionable. He left the Tennessee game in the first half. Dan Quinn said Monday that the MRI came back clean and that Daniels will practice this week (Nicki Jhabvala). Mariota.</LI>
      <LI><strong>Kyren Williams</strong> (LAR RB): toe, listed questionable. He had 4 carries against Kansas City while Blake Corum (89.0%) had 19 for 107, and Sean McVay said Monday that the injury has &quot;limited the overall workload&quot;.</LI>
      <LI><strong>Matthew Stafford</strong> (LAR QB): right shoulder, listed questionable. He had no tests on it after Thursday&apos;s loss to Kansas City (Sarah Barshop).</LI>
      <LI><strong>Tee Higgins</strong> (CIN WR): hamstring, listed questionable. He has been inactive for two straight games. Asked Monday whether Higgins will play against Kansas City, Zac Taylor said, &quot;We&apos;ll see&quot; (Kelsey Conway). Iosivas.</LI>
      <LI><strong>Deebo Samuel Sr.</strong> (SF WR): shoulder, listed questionable. He was inactive at the Giants, and Kyle Shanahan said Monday that it is &quot;too early to tell&quot; if he will practice this week (Nick Wagoner). Keenan Allen.</LI>
      <LI><strong>Brock Bowers</strong> (LV TE): listed questionable. He was listed out a week ago. Mayer.</LI>
      <LI><strong>Bhayshul Tuten</strong> (JAX RB), <strong>Parker Washington</strong> (JAX WR) and <strong>Brenton Strange</strong> (JAX TE): all three were inactive at Chicago and all three are listed questionable. The Jaguars signed J.K. Dobbins on Monday.</LI>
      <LI><strong>Cam Skattebo</strong> (NYG RB): calf, listed questionable. He was ruled out of the San Francisco game. John Harbaugh said Monday that he is &quot;pretty optimistic&quot; about Skattebo&apos;s recovery (Dan Duggan). Devin Singletary (41.1%) had 8 carries and a receiving TD in his place.</LI>
      <LI><strong>Rico Dowdle</strong> (PIT RB): listed questionable, in the concussion protocol. He left the Houston game in the first quarter. Jaylen Warren (95.2%) had 18 carries.</LI>
      <LI><strong>Ollie Gordon II</strong> (MIA RB): left ankle, listed questionable. Jeff Hafley said Monday that he is day-to-day (Travis Wingfield).</LI>
      <LI><strong>Caleb Williams</strong> (CHI QB): right middle finger, listed questionable. He said after the Jacksonville game that it has not bothered him.</LI>
      <LI><strong>Jordan Addison</strong> (MIN WR): thumb, listed questionable, limited on Monday&apos;s estimated report. <strong>DeMario Douglas</strong> (NE WR): ankle, listed questionable, limited in Monday&apos;s walkthrough (Chad Graff). Both of their teams play Thursday night.</LI>
      <LI><strong>Dallas Goedert</strong> (PHI TE): shoulder, listed questionable. He was inactive at Arizona.</LI>
      <LI><strong>Omar Cooper Jr.</strong> (NYJ WR): listed questionable. Adonai Mitchell.</LI>
      <LI><strong>Kimani Vidal</strong> (LAC RB): listed doubtful. <strong>Seth McGowan</strong> (IND RB): listed questionable.</LI>
    </UL>

    <H2>Receipts: Grading Week 13</H2>
    <P>
      Last week&apos;s board, graded in half-PPR points from our database. The hits first, and there are four.
    </P>
    <Table aria-label="Week 13 board hits">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 13 bid</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Cam Ward</strong></TD><TD>26.1</TD><TD>4&ndash;7%</TD></TR>
        <TR><TD><strong>Shedeur Sanders</strong></TD><TD>21.9</TD><TD>3&ndash;5%</TD></TR>
        <TR><TD><strong>Tyler Allgeier</strong></TD><TD>21.3</TD><TD>5&ndash;8%</TD></TR>
        <TR><TD><strong>Baker Mayfield</strong></TD><TD>19.4</TD><TD>2&ndash;4%</TD></TR>
      </TBody>
    </Table>
    <P>
      Three of the four are quarterbacks. Ward threw for 285 yards and 2 TDs and ran for a third.
      Sanders threw for 209 yards and 2 TDs and ran for 75 yards. Allgeier ran 29 times for 141 yards
      and a TD with Jeremiyah Love on IR. Now the misses and the shrugs, and there are fourteen.
    </P>
    <Table aria-label="Week 13 board misses and pushes">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 13 bid</TH><TH scope="col">What happened</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Joe Milton</strong></TD><TD>9.8</TD><TD>10&ndash;15%</TD><TD>155 yards, 2 TDs and 2 interceptions at Arizona.</TD></TR>
        <TR><TD><strong>Jerry Jeudy</strong></TD><TD>8.2</TD><TD>2&ndash;4%</TD><TD>A push: 2 for 12 and a TD on 2 targets.</TD></TR>
        <TR><TD><strong>Sam Darnold</strong></TD><TD>6.3</TD><TD>2&ndash;4%</TD><TD>10 of 14 for 137 in a 26-point win.</TD></TR>
        <TR><TD><strong>Samaje Perine</strong></TD><TD>5.7</TD><TD>2&ndash;4%</TD><TD>7 carries for 17 and a TD.</TD></TR>
        <TR><TD><strong>Konata Mumpfield</strong></TD><TD>4.8</TD><TD>3&ndash;5%</TD><TD>3 for 33 on 4 targets.</TD></TR>
        <TR><TD><strong>Malachi Fields</strong></TD><TD>3.4</TD><TD>6&ndash;10%</TD><TD>2 for 24 on 7 targets.</TD></TR>
        <TR><TD><strong>Will Shipley</strong></TD><TD>3.1</TD><TD>3&ndash;5%</TD><TD>6 carries for 31. Barkley played.</TD></TR>
        <TR><TD><strong>Greg Dulcich</strong></TD><TD>3.0</TD><TD>1&ndash;3%</TD><TD>2 for 20 on 2 targets.</TD></TR>
        <TR><TD><strong>Chris Rodriguez Jr.</strong></TD><TD>2.7</TD><TD>3&ndash;5%</TD><TD>7 carries for 17 while Abdullah had 12.</TD></TR>
        <TR><TD><strong>Josh Cameron</strong></TD><TD>2.5</TD><TD>2&ndash;4%</TD><TD>2 for 15 on 6 targets.</TD></TR>
        <TR><TD><strong>Tre&apos; Harris</strong></TD><TD>1.9</TD><TD>1&ndash;3%</TD><TD>2 for 9 on 3 targets.</TD></TR>
        <TR><TD><strong>Cooper Kupp</strong></TD><TD>1.7</TD><TD>1&ndash;3%</TD><TD>1 for 12 on 1 target.</TD></TR>
        <TR><TD><strong>Sam Roush</strong></TD><TD>0.0</TD><TD>2&ndash;4%</TD><TD>No catch on 2 targets.</TD></TR>
        <TR><TD><strong>Mac Jones</strong></TD><TD>-</TD><TD>2&ndash;4%</TD><TD>No stat line. Purdy played and threw 4 TDs.</TD></TR>
      </TBody>
    </Table>
    <P>
      Also on the record: last week&apos;s column said to avoid Arizona&apos;s quarterbacks, and Kedon
      Slovis scored 21.4. I told you to cut Keenan Allen and Xavier Hutchinson, and they scored 19.4
      and 10.3. Keenan Allen is on this week&apos;s board, and I own all three calls. I called Mason
      Rudolph and Tommy DeVito stashes, not starts, and they scored 13.6 and 21.7. The best dollar
      name was Pat Bryant, who scored 27.5 and is first on this week&apos;s board. The other dollar
      names with a stat line: DeVito 21.7, Rudolph 13.6, Cade Otton 7.8, Andrei Iosivas 6.0 and Simi
      Fehoko 1.1. The calls that held: Courtland Sutton did not have a target, Brian Thomas Jr. had no
      catch on 3 targets, Alvin Kamara scored 1.0 and Kyle McCord scored 10.8.
    </P>
    <H3>The lesson</H3>
    <P>
      The Big Three went 1 for 3 for the third week running and scored 34.5 combined, 21.3 of it from
      Allgeier. Milton threw 2 interceptions, and Fields caught 2 passes. The five board quarterbacks
      who played returned 83.5 points on bids that topped out at 15%, an average of 16.7, after six
      averaged 16.5 the week before. Ward, Sanders and Mayfield scored 67.4 of it on bids that topped
      out at 7%. Three of the eight streaming defenses scored 10 or more: Denver D/ST 15, Tampa Bay D/ST
      14 and Green Bay D/ST 12. Philadelphia D/ST scored 9, Minnesota D/ST 8, Houston D/ST 6, Buffalo
      D/ST 5 and Cincinnati D/ST 4. One defense on the avoid list scored more than 9: Cleveland D/ST,
      with 13. The five kicker streamers scored 51 between them, and four of the five scored 9 or more.
      Five bids were second bets, three of those windows opened, and one paid: Allgeier.
    </P>
    <H3>Where the market went</H3>
    <UL>
      <LI><strong>Malachi Fields</strong>: 7.7% to 52.3%, on 3.4.</LI>
      <LI><strong>Joe Milton</strong>: 4.8% to 47.4%, on 9.8.</LI>
      <LI><strong>Sam Darnold</strong>: 18.9% to 57.3%, on 6.3.</LI>
      <LI><strong>Josh Cameron</strong>: 18.1% to 46.3%, on 2.5.</LI>
      <LI><strong>Sam Roush</strong>: 0.1% to 11.4%, on no catch.</LI>
      <LI><strong>Tyler Allgeier</strong>: 49.8% to 68.3%, and he scored 21.3. He is on bye.</LI>
      <LI><strong>Cam Ward</strong>: 26.2% to 40.5%, and he scored 26.1.</LI>
      <LI><strong>Shedeur Sanders</strong>: 1.1% to 7.0%, and he scored 21.9. The market still has not priced him.</LI>
    </UL>

    <H2>The Darkness Doctrine</H2>
    <P>
      Last week&apos;s receipts wrote this week&apos;s rules. Five of them.
    </P>
    <H3>Rule 1: Target share over touchdowns</H3>
    <P>
      Last week&apos;s six touchdown traps returned 29.3 combined, and Elic Ayomanor scored 9.4 of it by
      scoring again, on 2 targets. That is the trap working as designed: you cannot plan around it.
      This week&apos;s traps: AJ Barner (SEA TE, 48.5% rostered, 2 rushing TDs on 3 carries and 1 catch
      on 2 targets), Isaac TeSlaa (DET WR, 1 for 38 and a TD on his only target), Zavion Thomas (CHI WR,
      2 for 39 and a TD on 3 targets), Eli Raridon (NE TE, 2 for 61 and a TD on 3 targets), Darren
      Waller (CAR TE, 20.6%, 3 for 31 and a TD on 3 targets) and Ayomanor again (TEN WR, 11.6%, 2 for 24
      and a TD on 2 targets). The names I am paying for had the volume: Bryant a 30% share, Restrepo
      28%, DeMario Douglas 28%, Vele 23% and Keenan Allen 21%.
    </P>
    <H3>Rule 2: Buy the job, and price how long it lasts</H3>
    <P>
      Wilson costs 4&ndash;7% because Price is out for the season and the job behind Charbonnet came with 14 carries. Vaki costs 5&ndash;8% because the job may last one game or none, and the team it
      comes with is implied for 31.5. Sanders costs 5&ndash;8% because the job is his for the season
      and he has scored 22.7 and 21.9 in it. DeVito costs 3&ndash;5% because Maye is listed out and New
      England is implied for 17.0. The job sets the price. How long it lasts sets the ceiling.
    </P>
    <H3>Rule 3: Two byes, one early game</H3>
    <P>
      Arizona and Dallas are off, and that takes Allgeier, Slovis and Harrison Wallace III off the
      board. Stash Wallace if you have the room and do not start any of them. Minnesota and New England
      play Thursday night (DeVito, DeMario Douglas, Minnesota D/ST). Make those decisions first.
      Baltimore, Indianapolis, Las Vegas and the Jets are back from the bye, and Mendoza, Mayer, Hill
      and Mitchell are on the board because of it.
    </P>
    <H3>Rule 4: Price the second bet</H3>
    <P>
      Last week five bids needed somebody else to sit, and three windows opened. Allgeier scored 21.3.
      Chris Rodriguez Jr. and Josh Cameron scored 5.2 between them. This week four bids are second bets, on Gibbs,
      Deebo Samuel Sr., Bowers and Higgins, and none costs more than 8%. An open window is still not a
      good game.
    </P>
    <H3>Rule 5: In superflex, a starter is a starter</H3>
    <P>
      For four weeks running the quarterbacks have been the best return on this board: 58.8 points in
      Week 10, 61.6 from four of them in Week 11, 99.1 from six in Week 12 and 83.5 from five in Week 13.
      Sanders is at 7.0% rostered after scoring 21.9, and DeVito is at 2.0% after scoring 21.7. Five
      quarterbacks are on this week&apos;s board, and Rudolph, Rattler and Mariota are a dollar each
      below it. If your league starts two, roster them before you need them.
    </P>
    <Quote>
      Buy the targets. Price the window. Check Thursday first.
    </Quote>

    <H2>Who to Cut</H2>
    <UL>
      <LI><strong>Jadarian Price</strong>: a torn ACL, at 53.6%. <strong>Kenny Gainwell</strong>: on IR, at 45.9%.</LI>
      <LI><strong>Courtland Sutton</strong>: no target against Miami, at 57.5%. <strong>Jordyn Tyson</strong>: 2 targets against Green Bay, at 58.2%. Last week I said to hold Tyson. That hold is over.</LI>
      <LI><strong>Chris Rodriguez Jr.</strong>: 7 carries while Abdullah had 12, and the Jaguars signed J.K. Dobbins, at 67.9%. <strong>Sam Roush</strong>: no catch on 2 targets with Loveland out, at 11.4%.</LI>
      <LI><strong>Alvin Kamara</strong>: 1 carry while Estime had 19 and Etienne 17, at 47.6%. <strong>Rachaad White</strong>: no carry or target at Tennessee, at 46.4%. <strong>Brian Thomas Jr.</strong>: no catch on 3 targets, at 35.4%.</LI>
      <LI><strong>Mike Gesicki</strong>: 1 for 12 on 1 target, at 41.1%. <strong>Cooper Kupp</strong>: 1 target, at 18.2%. <strong>Germie Bernard</strong>: 1 for 7 on 2 targets, at 32.0%.</LI>
      <LI><strong>Harrison Butker</strong>: inactive against the Rams, and Reid said there is a good chance Tucker kicks again, at 39.0%.</LI>
      <LI><strong>Kyler Murray</strong>: Minnesota&apos;s No. 2 quarterback, at 21.0%. <strong>Deshaun Watson</strong>: out for the season, at 12.5%. <strong>Aaron Rodgers</strong>: a free agent, at 10.9%.</LI>
      <LI><strong>Hold</strong> Joe Milton and Sam Darnold in superflex. Both are first on their team&apos;s chart, and both are favored at home this week.</LI>
      <LI><strong>Hold</strong> Malachi Fields one more week: he had 7 targets, a 21% share. Hold Josh Cameron only while Parker Washington is out.</LI>
      <LI><strong>Hold</strong> Keenan Allen and Xavier Hutchinson. I said to cut both last week. Keenan Allen caught 7 for 99 and a TD, and Hutchinson had 7 targets.</LI>
      <LI><strong>Hold</strong> Lamar Jackson, Davante Adams, A.J. Brown and Jeremiyah Love in IR slots.</LI>
    </UL>

    <H2>The Week 14 Bid Sheet</H2>
    <P>Set your claims in this order.</P>
    <OL>
      <LI><strong>Pat Bryant</strong> at 8&ndash;12%.</LI>
      <LI><strong>Cam Ward</strong> at 6&ndash;10% in superflex ($1 in 1QB).</LI>
      <LI><strong>Sione Vaki</strong> at 5&ndash;8%, and first on your list if you roster Gibbs.</LI>
      <LI>Superflex: <strong>Shedeur Sanders</strong> at 5&ndash;8%, ahead of Vaki, and <strong>Tommy DeVito</strong> at 3&ndash;5%, then <strong>Baker Mayfield</strong> and <strong>Fernando Mendoza</strong> at 2&ndash;4% ($1 each in 1QB). DeVito plays Thursday night.</LI>
      <LI><strong>Emanuel Wilson</strong> at 4&ndash;7%.</LI>
      <LI><strong>Audric Estime</strong> and <strong>Keenan Allen</strong> at 3&ndash;5%.</LI>
      <LI><strong>Devaughn Vele</strong>, <strong>Xavier Restrepo</strong>, <strong>Cade Otton</strong>, <strong>DeMario Douglas</strong>, <strong>Michael Mayer</strong> and <strong>Justice Hill</strong> at 2&ndash;4%. Douglas&apos;s game is Thursday night.</LI>
      <LI>The rest of the Full Board at the ranges listed, and $1 on Harrison Wallace III as a bye stash.</LI>
    </OL>
    <P>
      Injury statuses are as of Tuesday. Gibbs, Deebo Samuel Sr., Bowers and Higgins decide four of these
      bids before kickoff, and the first kickoff is Thursday night. Andy Darkness is a pen name and has no
      rooting interest, allegedly.
    </P>
  </>
);

export default Body;
