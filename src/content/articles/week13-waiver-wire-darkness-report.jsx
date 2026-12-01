import React from 'react';
import { Box } from '@mui/material';
import {
  Lead, P, H2, H3, UL, OL, LI, Quote,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/public/kit/Prose';
import { Tag } from '../../components/public/kit/ArticleBits';
import { PriorityCard, FaabLadder, OpponentChart } from './darkness-report-parts';

// Body only: the frontmatter lives in week13-waiver-wire-darkness-report.meta.js so listings can be
// built without loading this prose; content/articles/index.js loads it on demand.
//
// Every color below the hero is a theme token, so the cards, charts and chips read in light and
// dark. The hero is a dark illustration in both themes, like the Week 3 start/sit banner.

function HeroBanner() {
  // Claim cards fanned across the field: taller card, bigger bid. The Big Three are green.
  const bids = [
    { x: 150, h: 150, label: 'MILTON', fill: '#2fd97b' },
    { x: 262, h: 108, label: 'FIELDS', fill: '#2fd97b' },
    { x: 374, h: 82, label: 'ALLGEIER', fill: '#2fd97b' },
    { x: 486, h: 74, label: 'WARD', fill: '#7eaaff' },
    { x: 598, h: 68, label: 'SANDERS', fill: '#7eaaff' },
  ];
  return (
    <Box
      component="svg"
      viewBox="0 0 800 300"
      xmlns="http://www.w3.org/2000/svg"
      sx={{ width: '100%', borderRadius: 'var(--radius-md, 10px)', overflow: 'hidden', mb: 4, display: 'block' }}
      role="img"
      aria-labelledby="wk13ww-hero-title wk13ww-hero-desc"
    >
      <title id="wk13ww-hero-title">Week 13 Waiver Wire: The Darkness Report</title>
      <desc id="wk13ww-hero-desc">
        A night field under a floodlight with five glowing bid bars rising from the turf, tallest
        first: Joe Milton, Malachi Fields, Tyler Allgeier, Cam Ward and Shedeur Sanders, over the
        headline Week 13 Waiver Wire. The first three are the Big Three.
      </desc>
      <defs>
        <linearGradient id="wk13ww-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#060910" />
          <stop offset="0.55" stopColor="#0c1424" />
          <stop offset="1" stopColor="#161027" />
        </linearGradient>
        <radialGradient id="wk13ww-flood" cx="0.5" cy="0" r="0.85">
          <stop offset="0" stopColor="#7eaaff" stopOpacity="0.34" />
          <stop offset="1" stopColor="#7eaaff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="wk13ww-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="800" height="300" fill="url(#wk13ww-bg)" />
      <rect width="800" height="300" fill="url(#wk13ww-flood)" />
      {Array.from({ length: 11 }, (_, i) => (
        <line key={`yd${i}`} x1={40 + i * 72} y1="120" x2={6 + i * 79} y2="300" stroke="rgba(255,255,255,0.06)" />
      ))}
      <line x1="0" y1="206" x2="800" y2="206" stroke="rgba(255,255,255,0.12)" strokeDasharray="6 8" />
      {bids.map((b) => (
        <g key={b.label}>
          <rect x={b.x} y={206 - b.h} width="56" height={b.h} rx="8" fill={b.fill} opacity="0.2" />
          <rect x={b.x} y={206 - b.h} width="56" height={b.h} rx="8" fill="url(#wk13ww-bar)" />
          <rect x={b.x} y={206 - b.h} width="56" height="5" rx="2.5" fill={b.fill} />
          <text x={b.x + 28} y={198 - b.h} textAnchor="middle" fill={b.fill} fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="11" letterSpacing="1.5">{b.label}</text>
        </g>
      ))}
      <text x="400" y="34" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="12" letterSpacing="4">THE DARKNESS REPORT</text>
      <rect x="120" y="222" width="560" height="64" rx="14" fill="rgba(3,8,20,0.84)" stroke="rgba(126,170,255,0.25)" />
      <text x="400" y="253" textAnchor="middle" fill="#ffffff" fontFamily="system-ui, sans-serif" fontWeight="850" fontSize="24" letterSpacing="1">WEEK 13 WAIVER WIRE</text>
      <text x="400" y="274" textAnchor="middle" fill="#8badc9" fontFamily="system-ui, sans-serif" fontWeight="600" fontSize="12" letterSpacing="3">THE BIG THREE &middot; FAAB LADDER &middot; D/ST &middot; IDP &middot; RECEIPTS</text>
    </Box>
  );
}

const BIG_THREE = [
  {
    id: 'joe-milton', rank: 1, name: 'Joe Milton', pos: 'QB', team: 'PHI', matchup: 'at ARI',
    min: 10, max: 15, rostered: '4.8% rostered', window: 'Season', windowTone: 'var(--success)',
    take: 'Milton went 21 of 31 for 331 yards, 3 TDs and an interception in the 39-38 win at Dallas on Thanksgiving, with a rushing TD, worth 30.7 points. Jalen Hurts is on IR and expected to miss the rest of the season. Philadelphia is at Arizona as a 4.5-point favorite, implied for 21.5.',
    pro: "He is first on the Eagles' chart, no starter is coming back, and he is at 4.8% rostered.",
    con: 'His first two starts this season were worth 13.2 and 6.3, and Dallas sacked him five times. DeVonta Smith, who caught 11 of his passes for 200 yards, is listed questionable with a back injury. Last week I told you to avoid him.',
  },
  {
    id: 'malachi-fields', rank: 2, name: 'Malachi Fields', pos: 'WR', team: 'NYG', matchup: 'vs SF',
    min: 6, max: 10, rostered: '7.7% rostered', window: 'Season', windowTone: 'var(--success)',
    take: 'Fields caught 4 passes for 140 yards and a TD on 8 targets in the 34-30 win at Indianapolis, a 36% target share, worth 22.0 points. Malik Nabers had 6 targets in the same game. The Giants host San Francisco as 6.5-point underdogs, implied for 20.0.',
    pro: "He is second on the Giants' chart, he led them in targets, and he is at 7.7% rostered.",
    con: 'His share was 12% and 13% in the two games before, J.J. McCarthy threw 22 passes, and the 140 yards came on 4 catches. It is one game.',
  },
  {
    id: 'tyler-allgeier', rank: 3, name: 'Tyler Allgeier', pos: 'RB', team: 'ARI', matchup: 'vs PHI',
    min: 5, max: 8, rostered: '49.8% rostered', window: 'While Love is out', windowTone: 'var(--warning)',
    take: 'Allgeier ran 21 times for 83 yards and caught a 13-yard TD in the 27-17 loss to Washington, worth 16.1 points. Bam Knight had 8 carries for 54 yards and is listed doubtful with a back injury, and Mike LaFleur said he is unlikely to play Sunday. Arizona hosts Philadelphia as a 4.5-point underdog, implied for 17.0.',
    pro: "He is first on Arizona's chart, he had 21 of the Cardinals' 31 running back carries, and the back behind him is listed doubtful.",
    con: 'Jeremiyah Love is on IR, and LaFleur said Monday that he is expected to return to practice Thursday. Allgeier had 5 and 7 carries in the two games before this one, and Arizona is implied for 17.0.',
  },
];

// Bid ranges, % of a $100 budget. Big Three first, then the top of the priced board.
const LADDER = [
  ['Joe Milton', 'QB', 10, 15, true],
  ['Malachi Fields', 'WR', 6, 10, true],
  ['Tyler Allgeier', 'RB', 5, 8, true],
  ['Cam Ward', 'QB', 4, 7, false],
  ['Shedeur Sanders', 'QB', 3, 5, false],
  ['Chris Rodriguez Jr.', 'RB', 3, 5, false],
  ['Will Shipley', 'RB', 3, 5, false],
  ['Konata Mumpfield', 'WR', 3, 5, false],
  ['Sam Roush', 'TE', 2, 4, false],
  ['Samaje Perine', 'RB', 2, 4, false],
];

// Implied points for the offense each defense faces. Lower is better for the defense.
const DST_TARGETS = [
  { def: 'DEN', opp: 'MIA', pts: 10.5, kind: 'stream' },
  { def: 'BUF', opp: 'NE', pts: 16.5, kind: 'stream' },
  { def: 'TB', opp: 'LAC', pts: 16.75, kind: 'stream' },
  { def: 'PHI', opp: 'ARI', pts: 17, kind: 'stream' },
  { def: 'CIN', opp: 'CLE', pts: 18.25, kind: 'stream' },
  { def: 'MIN', opp: 'CAR', pts: 18.5, kind: 'stream' },
  { def: 'GB', opp: 'NO', pts: 18.75, kind: 'stream' },
  { def: 'HOU', opp: 'PIT', pts: 19, kind: 'stream' },
  { def: 'CLE', opp: 'CIN', pts: 25.25, kind: 'avoid' },
  { def: 'JAX', opp: 'CHI', pts: 25.5, kind: 'avoid' },
  { def: 'NO', opp: 'GB', pts: 25.75, kind: 'avoid' },
  { def: 'NE', opp: 'BUF', pts: 26, kind: 'avoid' },
  { def: 'NYG', opp: 'SF', pts: 26.5, kind: 'avoid' },
  { def: 'TEN', opp: 'WSH', pts: 26.5, kind: 'avoid' },
  { def: 'ATL', opp: 'DET', pts: 29, kind: 'avoid' },
  { def: 'DAL', opp: 'SEA', pts: 29, kind: 'avoid' },
];

const Body = () => (
  <>
    <HeroBanner />
    <Lead>
      Week 12 cost Cleveland its quarterback for the rest of the season, and Pittsburgh waived its own. Joe Milton threw for 331 yards and 3 TDs at Dallas two days after this column told you to avoid him. Baltimore, Indianapolis, Las Vegas and the Jets are on bye. Last week&apos;s Big Three went 1 for 3 again, and the six quarterbacks on the board scored 99.1. Let&apos;s spend.
    </Lead>
    <P>
      Every bid below is a percentage of a $100 FAAB budget. The league is half-PPR with one
      quarterback slot and a superflex. Rostered figures come from our own snapshot, taken early
      Tuesday. Lines are ESPN&apos;s as of Tuesday. Injury statuses are our database as of
      Tuesday with Monday&apos;s reporting layered on, and where the two disagree I trust the
      database and say so. Four teams are on bye: Baltimore, Indianapolis, Las Vegas and the Jets.
      Thursday night is Kansas City at the Rams at 8:15 p.m. ET. Sunday has the 1:00, 4:05 and 4:25
      p.m. ET kickoffs, then Houston at Pittsburgh at night. Monday night is Dallas at Seattle.
      Week 12 snap counts are not in our data yet, so I quote yards, catches, targets, target share
      and points, plus carries from ESPN&apos;s box scores.
    </P>

    <H2>The Big Three</H2>
    <P>
      Milton for the job, Fields for the targets, Allgeier for the carries. Milton is priced for a
      superflex league. In a one-quarterback league he is a $1 streamer and Fields is your first
      claim. All three play on Sunday, so none of these claims is racing Thursday night&apos;s kickoff.
    </P>
    {BIG_THREE.map((p) => <PriorityCard key={p.id} p={p} />)}
    <H3>Not in the Big Three: the other quarterbacks</H3>
    <P>
      Cam Ward and Shedeur Sanders are fourth and fifth on the board, and three more quarterbacks
      are on it below them. In a superflex league, move every one of them up: last week&apos;s six
      board quarterbacks returned 99.1 points on bids that topped out at 6%. In a one-quarterback
      league, they are $1 streamers. The Superflex Corner below ranks them.
    </P>

    <H2>The FAAB Ladder</H2>
    <P>
      The top of the priced board on one scale. Highlighted bars are the Big Three. Anything that
      tops out at 8% or less is a cheap bid: pick a number in the range and don&apos;t lose sleep.
      Milton and Fields are the only bids on it above 8%.
    </P>
    <FaabLadder ladder={LADDER} />

    <H2>The Full Board</H2>
    <P>
      Window is how long the role should last. Season means no starter is coming back to take it,
      and &quot;If X sits&quot; means exactly that. Rostered% is our snapshot, so a name at 50% is
      already in half the leagues out there.
    </P>
    <Table aria-label="Week 13 offensive waiver board">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Why</TH><TH scope="col">Wk 13</TH><TH scope="col">Window</TH><TH scope="col">Bid</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Joe Milton</strong></TD><TD>QB</TD><TD>PHI</TD><TD>331 yards, 3 TDs and a rushing TD at Dallas, worth 30.7.</TD><TD>at ARI</TD><TD>Season</TD><TD>10&ndash;15%</TD><TD>4.8%</TD></TR>
        <TR><TD>2</TD><TD><strong>Malachi Fields</strong></TD><TD>WR</TD><TD>NYG</TD><TD>4 for 140 and a TD on 8 targets, a 36% share.</TD><TD>vs SF</TD><TD>Season</TD><TD>6&ndash;10%</TD><TD>7.7%</TD></TR>
        <TR><TD>3</TD><TD><strong>Tyler Allgeier</strong></TD><TD>RB</TD><TD>ARI</TD><TD>21 carries for 83 and a receiving TD. Knight is listed doubtful.</TD><TD>vs PHI</TD><TD>While Love is out</TD><TD>5&ndash;8%</TD><TD>49.8%</TD></TR>
        <TR><TD>4</TD><TD><strong>Cam Ward</strong></TD><TD>QB</TD><TD>TEN</TD><TD>19.1, 22.2 and 24.4 in his last three games.</TD><TD>vs WSH</TD><TD>Season</TD><TD>4&ndash;7%</TD><TD>26.2%</TD></TR>
        <TR><TD>5</TD><TD><strong>Shedeur Sanders</strong></TD><TD>QB</TD><TD>CLE</TD><TD>Cleveland&apos;s starter with Watson out for the season.</TD><TD>vs CIN</TD><TD>Season</TD><TD>3&ndash;5%</TD><TD>1.1%</TD></TR>
        <TR><TD>6</TD><TD><strong>Chris Rodriguez Jr.</strong></TD><TD>RB</TD><TD>JAX</TD><TD>3 TDs on 12 carries with Tuten out. Jacksonville is implied for 22.0.</TD><TD>at CHI</TD><TD>If Tuten sits</TD><TD>3&ndash;5%</TD><TD>53.0%</TD></TR>
        <TR><TD>7</TD><TD><strong>Will Shipley</strong></TD><TD>RB</TD><TD>PHI</TD><TD>10 carries for 46 after Barkley left with a stinger.</TD><TD>at ARI</TD><TD>If Barkley sits</TD><TD>3&ndash;5%</TD><TD>2.9%</TD></TR>
        <TR><TD>8</TD><TD><strong>Konata Mumpfield</strong></TD><TD>WR</TD><TD>LAR</TD><TD>4 for 69 on 5 targets, a 24% share. First on the Rams&apos; chart.</TD><TD>vs KC (Thu)</TD><TD>While Adams is out</TD><TD>3&ndash;5%</TD><TD>16.5%</TD></TR>
        <TR><TD>9</TD><TD><strong>Sam Roush</strong></TD><TD>TE</TD><TD>CHI</TD><TD>5 for 31 on 5 targets after Loveland was carted off.</TD><TD>vs JAX</TD><TD>While Loveland is out</TD><TD>2&ndash;4%</TD><TD>0.1%</TD></TR>
        <TR><TD>10</TD><TD><strong>Samaje Perine</strong></TD><TD>RB</TD><TD>CIN</TD><TD>14 carries for 64 while Chase Brown had 12 for 27.</TD><TD>at CLE</TD><TD>Change of pace</TD><TD>2&ndash;4%</TD><TD>22.6%</TD></TR>
        <TR><TD>11</TD><TD><strong>Sam Darnold</strong></TD><TD>QB</TD><TD>SEA</TD><TD>Seattle is implied for 29.0 against Dallas. He scored 15.0 at San Francisco.</TD><TD>vs DAL (Mon)</TD><TD>Superflex stream</TD><TD>2&ndash;4%</TD><TD>18.9%</TD></TR>
        <TR><TD>12</TD><TD><strong>Mac Jones</strong></TD><TD>QB</TD><TD>SF</TD><TD>225 yards and 2 TDs in a win over Seattle, worth 16.8.</TD><TD>at NYG</TD><TD>If Purdy sits</TD><TD>2&ndash;4%</TD><TD>7.0%</TD></TR>
        <TR><TD>13</TD><TD><strong>Baker Mayfield</strong></TD><TD>QB</TD><TD>TB</TD><TD>323 yards, a TD and 2 interceptions, worth 14.9.</TD><TD>vs LAC</TD><TD>Superflex stream</TD><TD>2&ndash;4%</TD><TD>20.9%</TD></TR>
        <TR><TD>14</TD><TD><strong>Josh Cameron</strong></TD><TD>WR</TD><TD>JAX</TD><TD>5 for 58 on 6 targets, a 20% share, with Parker Washington out.</TD><TD>at CHI</TD><TD>If Washington sits</TD><TD>2&ndash;4%</TD><TD>18.1%</TD></TR>
        <TR><TD>15</TD><TD><strong>Jerry Jeudy</strong></TD><TD>WR</TD><TD>CLE</TD><TD>5 for 70 and a TD on 8 targets, a 22% share.</TD><TD>vs CIN</TD><TD>Stream</TD><TD>2&ndash;4%</TD><TD>7.5%</TD></TR>
        <TR><TD>16</TD><TD><strong>Cooper Kupp</strong></TD><TD>WR</TD><TD>SEA</TD><TD>4 for 38 and a TD on 5 targets, a 21% share. Seattle is implied for 29.0.</TD><TD>vs DAL (Mon)</TD><TD>Stream</TD><TD>1&ndash;3%</TD><TD>7.1%</TD></TR>
        <TR><TD>17</TD><TD><strong>Tre&apos; Harris</strong></TD><TD>WR</TD><TD>LAC</TD><TD>6 for 57 on 8 targets, a 27% share.</TD><TD>at TB</TD><TD>Stream</TD><TD>1&ndash;3%</TD><TD>3.4%</TD></TR>
        <TR><TD>18</TD><TD><strong>Greg Dulcich</strong></TD><TD>TE</TD><TD>MIA</TD><TD>7 for 48 and a TD on 8 targets, a 20% share after 21%.</TD><TD>at DEN</TD><TD>Stream</TD><TD>1&ndash;3%</TD><TD>2.2%</TD></TR>
      </TBody>
    </Table>
    <P>
      Five of these bids hang on an injury report. Allgeier needs Love to stay on IR, Rodriguez
      needs Tuten out, Shipley needs Barkley out, Jones needs Purdy out and Cameron needs Parker Washington out. Mumpfield&apos;s game is Thursday night, so that claim has to clear first.
    </P>
    <P>
      Off the board, for a dollar if your wire is thin: Andrei Iosivas (CIN WR, 0.4%) caught 2 for
      51 on 3 targets in his first game off IR, and Tee Higgins is not expected to practice
      Wednesday. Simi Fehoko (ARI WR, 0.3%) is first on Arizona&apos;s chart and caught 4 for 49 on
      7 targets, a 26% share after 16% and 11%. Cade Otton (TB TE, 4.5%) caught 5 for 60 on 8
      targets. Pat Bryant (DEN WR, 8.3%) caught 4 for 42 on 7 targets, and Denver is implied for
      25.0 against Miami. Elijah Moore (PHI WR, 0.0%) caught 3 for 57 on 5 targets from Milton.
      Mason Rudolph (PIT QB, 2.4%) and Tommy DeVito (NE QB, 1.4%) are the superflex dollars: both
      are first on their team&apos;s chart.
    </P>
    <P>
      Two stashes for the bye teams and one for the practice squad: Anthony Richardson Sr. (IND QB,
      4.3%) scored 16.9 in his first start of the season, and Michael Mayer (LV TE, 29.3%) caught 5
      for 73 and a TD, and Brock Bowers is listed out. Both are off this week. Brandon Aiyuk (WSH
      WR, 20.2%) signed to Washington&apos;s practice squad, and ESPN reports the Commanders are
      targeting their December 13 game against Houston for his debut. Terry McLaurin is on IR and
      Antonio Williams is having knee surgery.
    </P>

    <H2>Superflex Corner</H2>
    <P>
      Quarterbacks are where this format is won on the wire, so here is the ranking, with Week 12 points.
    </P>
    <UL>
      <LI>
        <strong>Joe Milton</strong> (PHI, 4.8% rostered) is first at 30.7, 21 of 31 for 331 yards, 3 TDs
        and an interception with a rushing TD. Dallas sacked him five times. He is at Arizona, with the
        Eagles implied for 21.5. DeVonta Smith and Dallas Goedert are both listed questionable.
      </LI>
      <LI>
        <strong>Cam Ward</strong> (TEN, 26.2%) scored 24.4 in the 37-20 loss at Jacksonville, 27 of 36 for
        253 yards and a TD with 43 rushing yards and a rushing TD. That is 19.1, 22.2 and 24.4 in three
        straight games. Tennessee hosts Washington as a 5.5-point underdog, implied for 21.0.
      </LI>
      <LI>
        <strong>Shedeur Sanders</strong> (CLE, 1.1%) is Cleveland&apos;s starter. Todd Monken said so Monday
        (Scott Petrak). In his one start this season, in Week 9, he threw for 297 yards and 2 TDs and
        scored 22.7. Cleveland hosts Cincinnati as a 7-point underdog, implied for 18.25. He is third
        here because of that number.
      </LI>
      <LI>
        <strong>Sam Darnold</strong> (SEA, 18.9%) scored 15.0 at San Francisco, 19 of 27 for 211 yards, 2 TDs
        and 2 interceptions, and was sacked nine times. Mike Macdonald said he remains the starter. Seattle
        hosts Dallas on Monday night, implied for 29.0, tied for the week&apos;s highest implied total.
        Dallas gave up 331 passing yards and 39 points to Philadelphia.
      </LI>
      <LI>
        <strong>Mac Jones</strong> (SF, 7.0%) scored 16.8 in his first start of the season, 18 of 35 for 225
        yards, 2 TDs and an interception in the 20-17 win over Seattle. Brock Purdy is listed questionable
        with an ankle injury. Kyle Shanahan said Monday that Purdy &quot;had a good weekend&quot; and that
        the 49ers will see how he feels Wednesday (Matt Barrows). San Francisco is at the Giants, implied
        for 26.5. Jones is a bid only if Purdy sits.
      </LI>
      <LI>
        <strong>Baker Mayfield</strong> (TB, 20.9%) scored 14.9 on 31 of 46 for 323 yards, a TD and 2
        interceptions in the 38-20 loss to Carolina, and was sacked six times. Todd Bowles said Tuesday he
        is not considering a quarterback change. Tampa Bay hosts the Chargers as a 7-point favorite,
        implied for 23.75.
      </LI>
      <LI>
        <strong>J.J. McCarthy</strong> (NYG, 35.7%) scored 12.6 on 13 of 22 for 268 yards, a TD and an
        interception. The Giants host San Francisco, implied for 20.0.
      </LI>
      <LI>
        <strong>Mason Rudolph</strong> (PIT, 2.4%) went 9 of 15 for 142 yards and a TD in the 27-5 win over
        Denver, worth 9.7, in his first start of the season. Pittsburgh waived Aaron Rodgers last week, and
        Rodgers cleared waivers Thursday. The Steelers host Houston on Sunday night, implied for 19.0. He is
        a stash, not a start.
      </LI>
      <LI>
        <strong>Tommy DeVito</strong> (NE, 1.4%) scored 14.7 on 17 of 22 for 188 yards, 2 TDs and an
        interception in the 35-10 win at the Chargers. New England hosts Buffalo as a 9.5-point underdog,
        implied for 16.5. Same answer.
      </LI>
      <LI>
        <strong>Tyler Shough</strong> (NO, 59.8%) is listed questionable with a right shoulder injury. Kellen
        Moore said Monday that he is still being evaluated and that Spencer Rattler would be in line to start
        against Green Bay if Shough cannot play. The Saints are implied for 18.75. Wait for a status.
      </LI>
      <LI>
        <strong>Justin Herbert</strong> (LAC, 33.4%) was still in the concussion protocol as of Monday. Jim
        Harbaugh said DJ Uiagalelei would start at Tampa Bay if Herbert does not clear it. The Chargers are
        implied for 16.75. Wait for a status.
      </LI>
      <LI>
        <strong>On bye:</strong> Anthony Richardson Sr. (IND, 4.3%) scored 16.9 in his first start of the season,
        14 of 25 for 198 yards and an interception with 13 carries for 53 yards and a rushing TD. Jacoby
        Brissett (BAL, 11.9%) scored 14.4, Geno Smith (NYJ, 20.6%) 13.5 and Fernando Mendoza (LV, 35.6%) 12.0.
        All four are stashes this week, not starts.
      </LI>
      <LI>
        <strong>Avoid Kyle McCord</strong> (MIA, 1.2%, 9.8): the Jets sacked him five times and intercepted him
        twice, and Miami is implied for 10.5 at Denver, the week&apos;s lowest implied total.
      </LI>
      <LI>
        <strong>Avoid DJ Uiagalelei</strong> (LAC, 0.3%, 3.7), 15 of 34 for 180 yards and an interception against
        New England.
      </LI>
      <LI>
        <strong>Avoid Arizona&apos;s quarterbacks.</strong> Josh Johnson (0.4%) threw 3 interceptions against
        Washington before Kedon Slovis (0.0%) replaced him. Mike LaFleur said Carson Beck (0.8%) will start against
        Philadelphia if he is healthy and Slovis will if he is not. The Cardinals are implied for 17.0.
      </LI>
      <LI>
        <strong>Deshaun Watson</strong> (51.8%) and <strong>Aaron Rodgers</strong> (18.5%) are cuts. Watson is out
        for the season, and Rodgers is a free agent.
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
        <strong>Denver D/ST</strong> hosts Miami (10.5), the lowest implied total on the board by six points. The
        Jets sacked Kyle McCord five times and intercepted him twice. The Broncos D/ST scored 13 and 7 the last two weeks.
      </LI>
      <LI>
        <strong>Buffalo D/ST</strong> is at New England (16.5), with Drake Maye listed out and Tommy DeVito first on New England&apos;s chart. The Bills D/ST scored 15 and 9.
      </LI>
      <LI>
        <strong>Tampa Bay D/ST</strong> hosts the Chargers (16.75). Justin Herbert was in the concussion protocol as of Monday, and DJ Uiagalelei completed 15 of 34 passes against New England. The Buccaneers D/ST scored 0 and -3 the last
        two weeks, so this is about the opponent.
      </LI>
      <LI>
        <strong>Philadelphia D/ST</strong> is at Arizona (17.0). Arizona&apos;s quarterbacks threw 4 interceptions
        against Washington. The Eagles D/ST scored 10 and 8.
      </LI>
      <LI>
        <strong>Cincinnati D/ST</strong> is at Cleveland (18.25), in Shedeur Sanders&apos; second start of the season.
        The Bengals D/ST scored 2 and 9.
      </LI>
      <LI>
        <strong>Minnesota D/ST</strong> hosts Carolina (18.5). The Vikings D/ST scored 18 against Atlanta and
        intercepted Michael Penix Jr. three times. Carolina scored 38 on Monday night, so the line and the last
        box score disagree.
      </LI>
      <LI>
        <strong>Green Bay D/ST</strong> is at New Orleans (18.75), with Tyler Shough listed questionable. The
        Packers D/ST scored 3 against the Rams.
      </LI>
      <LI>
        <strong>Houston D/ST</strong> is at Pittsburgh (19.0) on Sunday night, with Mason Rudolph first on Pittsburgh&apos;s chart. The Texans
        D/ST scored 22 and 2.
      </LI>
    </UL>
    <P>
      <strong>Avoid:</strong> Atlanta (faces Detroit, 29.0), Dallas (faces Seattle, 29.0), the Giants (faces San
      Francisco, 26.5), Tennessee (faces Washington, 26.5), New England (faces Buffalo, 26.0), New Orleans (faces
      Green Bay, 25.75), Jacksonville (faces Chicago, 25.5) and Cleveland (faces Cincinnati, 25.25). The grey bars
      above are those defenses. The Pittsburgh D/ST scored 37 against Denver, but Houston is implied for 21.5, so
      do not chase it. San Francisco D/ST sacked Sam Darnold nine times and scored 18, and it faces the Giants
      (20.0): it is the ninth stream if the eight above are gone.
    </P>

    <H2>Kickers</H2>
    <P>
      Kicker ownership is in our snapshot. The play is a kicker on an offense that scores, and the
      best number that is widely available is 26.5, which Washington and San Francisco share. Points
      are Week 11 then Week 12.
    </P>
    <Table aria-label="Week 13 kicker streamers">
      <THead>
        <TR>
          <TH scope="col">#</TH><TH scope="col">Kicker</TH><TH scope="col">Team</TH><TH scope="col">Team total</TH><TH scope="col">Rostered%</TH>
        </TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Drew Stevens</strong></TD><TD>WSH</TD><TD>26.5 at TEN; 18 and 13</TD><TD>8.0%</TD></TR>
        <TR><TD>2</TD><TD><strong>Eddy Pineiro</strong></TD><TD>SF</TD><TD>26.5 at NYG; 5 and 8</TD><TD>31.3%</TD></TR>
        <TR><TD>3</TD><TD><strong>Trey Smack</strong></TD><TD>GB</TD><TD>25.75 at NO; bye in Week 11, 10 in Week 12</TD><TD>5.4%</TD></TR>
        <TR><TD>4</TD><TD><strong>Cairo Santos</strong></TD><TD>CHI</TD><TD>25.5 vs JAX; 8 and 8</TD><TD>29.4%</TD></TR>
        <TR><TD>5</TD><TD><strong>Evan McPherson</strong></TD><TD>CIN</TD><TD>25.25 at CLE; 10 and 9</TD><TD>25.9%</TD></TR>
      </TBody>
    </Table>
    <P>
      Jake Bates (DET, 52.7%) and Jason Myers (SEA, 51.7%) have the week&apos;s two highest team totals
      at 29.0, so check your wire for them first. Wil Lutz (DEN, 14.1%) has a 25.0 total against Miami
      and scored 8 and 4. Jake Elliott (PHI, 3.6%) scored 18 and 12, with the Eagles implied for 21.5.
      In Kansas City, Andy Reid said Sunday that Justin Tucker (0.3%) will kick Thursday night against
      the Rams in place of Harrison Butker (50.3%) (Jesse Newell). Jason Sanders (NYJ, 32.3%) is on
      bye. Last week&apos;s five streamers scored 52 between them: McPherson 9, Santos 8, Stevens 13,
      Dominic Zvada 10 and Sanders 12.
    </P>

    <H2>IDP Waiver Board</H2>
    <P>
      Lines are Week 12 box scores from our database. IDP rostered percentages are not tracked, so I
      can&apos;t tell you who is sitting on your wire. Tackle volume is the currency at linebacker and
      safety. Pressure is the currency on the line. Miami is a 14.5-point underdog at Denver, New
      England is a 9.5-point underdog against Buffalo, and Cleveland, New Orleans and the Chargers are
      each 7-point underdogs, so those defenses will be on the field. Jacob Rodriguez, Jeremiah
      Trotter Jr., Josiah Trotter and Boye Mafe are on the board for the second week running.
    </P>
    <H3>Linebacker</H3>
    <Table aria-label="IDP linebackers">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 12</TH><TH scope="col">Wk 13</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Carson Schwesinger</strong></TD><TD>CLE</TD><TD><Tag kind="both" /></TD><TD>7 solo and 7 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>vs CIN</TD></TR>
        <TR><TD>2</TD><TD><strong>Tyrel Dodson</strong></TD><TD>CAR</TD><TD><Tag kind="both" /></TD><TD>7 solo and 2 assisted tackles, a sack, an interception and 2 passes defended.</TD><TD>at MIN</TD></TR>
        <TR><TD>3</TD><TD><strong>Nick Bolton</strong></TD><TD>KC</TD><TD><Tag kind="both" /></TD><TD>8 solo and 6 assisted tackles, a sack and 2 tackles for loss.</TD><TD>at LAR (Thu)</TD></TR>
        <TR><TD>4</TD><TD><strong>Jacob Rodriguez</strong></TD><TD>MIA</TD><TD><Tag kind="both" /></TD><TD>6 solo and 4 assisted tackles, a sack, 2 tackles for loss and a forced fumble.</TD><TD>at DEN</TD></TR>
        <TR><TD>5</TD><TD><strong>Jeremiah Trotter Jr.</strong></TD><TD>PHI</TD><TD><Tag kind="both" /></TD><TD>7 solo and 5 assisted tackles, a sack and 2 tackles for loss.</TD><TD>at ARI</TD></TR>
        <TR><TD>6</TD><TD><strong>Josiah Trotter</strong></TD><TD>TB</TD><TD><Tag kind="T" /></TD><TD>8 solo and 2 assisted tackles and 2 tackles for loss.</TD><TD>vs LAC</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive line and edge</H3>
    <Table aria-label="IDP defensive line">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Week 12</TH><TH scope="col">Wk 13</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Derrick Moore</strong></TD><TD>DE</TD><TD>DET</TD><TD>2 solo and 2 assisted tackles, 2 sacks and 2 forced fumbles.</TD><TD>at ATL</TD></TR>
        <TR><TD>2</TD><TD><strong>Osa Odighizuwa</strong></TD><TD>DT</TD><TD>SF</TD><TD>2 solo and 2 assisted tackles, 2.5 sacks and 2 tackles for loss.</TD><TD>at NYG</TD></TR>
        <TR><TD>3</TD><TD><strong>DeForest Buckner</strong></TD><TD>DT</TD><TD>SF</TD><TD>5 solo and 4 assisted tackles and 1.5 sacks.</TD><TD>at NYG</TD></TR>
        <TR><TD>4</TD><TD><strong>Boye Mafe</strong></TD><TD>DE</TD><TD>CIN</TD><TD>2 solo and 1 assisted tackle, 2 sacks and 2 tackles for loss.</TD><TD>at CLE</TD></TR>
        <TR><TD>5</TD><TD><strong>Tershawn Wharton</strong></TD><TD>DT</TD><TD>CAR</TD><TD>2 solo and 2 assisted tackles, 2 sacks and 2 tackles for loss.</TD><TD>at MIN</TD></TR>
      </TBody>
    </Table>
    <H3>Defensive back</H3>
    <Table aria-label="IDP defensive backs">
      <THead>
        <TR><TH scope="col">#</TH><TH scope="col">Player</TH><TH scope="col">Pos</TH><TH scope="col">Team</TH><TH scope="col">Type</TH><TH scope="col">Week 12</TH><TH scope="col">Wk 13</TH></TR>
      </THead>
      <TBody>
        <TR><TD>1</TD><TD><strong>Jeremy Reaves</strong></TD><TD>S</TD><TD>WSH</TD><TD><Tag kind="BP" /></TD><TD>3 solo and 2 assisted tackles, 2 interceptions and 2 passes defended.</TD><TD>at TEN</TD></TR>
        <TR><TD>2</TD><TD><strong>James Pierre</strong></TD><TD>CB</TD><TD>MIN</TD><TD><Tag kind="both" /></TD><TD>5 solo and 2 assisted tackles, an interception and 2 passes defended.</TD><TD>vs CAR</TD></TR>
        <TR><TD>3</TD><TD><strong>Jammie Robinson</strong></TD><TD>S</TD><TD>ATL</TD><TD><Tag kind="both" /></TD><TD>5 solo and 3 assisted tackles, an interception and 2 passes defended.</TD><TD>vs DET</TD></TR>
        <TR><TD>4</TD><TD><strong>Keisean Nixon</strong></TD><TD>CB</TD><TD>GB</TD><TD><Tag kind="T" /></TD><TD>8 solo and 1 assisted tackle and a tackle for loss.</TD><TD>at NO</TD></TR>
        <TR><TD>5</TD><TD><strong>Dillon Thieneman</strong></TD><TD>S</TD><TD>CHI</TD><TD><Tag kind="BP" /></TD><TD>5 solo and 2 assisted tackles, an interception and a pass defended.</TD><TD>vs JAX</TD></TR>
        <TR><TD>6</TD><TD><strong>Reed Blankenship</strong></TD><TD>S</TD><TD>HOU</TD><TD><Tag kind="T" /></TD><TD>5 solo and 6 assisted tackles and a tackle for loss.</TD><TD>at PIT (Sun night)</TD></TR>
      </TBody>
    </Table>
    <P>
      Tackle-heavy scoring: bump the Tackles tags a tier. Big-play scoring: bump the Big play tags.
      Carson Schwesinger, Tyrel Dodson, Nick Bolton, Jacob Rodriguez and Jeremiah Trotter Jr. carry
      both at linebacker, and James Pierre and Jammie Robinson carry both in the secondary.
    </P>

    <H2>The Injury Ledger</H2>
    <H3>Out or on IR</H3>
    <UL>
      <LI><strong>Deshaun Watson</strong> (CLE QB): listed out. He fractured his left tibial plateau and tore his ACL in Sunday night&apos;s loss to Las Vegas (Tom Pelissero), and he is out for the season. Sanders.</LI>
      <LI><strong>Colston Loveland</strong> (CHI TE): knee, listed out. He was carted off in the first quarter at Detroit. Ben Johnson said Monday that he should be able to return at some point this season (Courtney Cronin). Roush.</LI>
      <LI><strong>Malik Washington</strong> (MIA WR): listed out. He tore his ACL against the Jets and is out for the season (Ian Rapoport).</LI>
      <LI><strong>A.J. Brown</strong> (NE WR): IR, hamstring, placed there Saturday (Mike Reiss). <strong>Drake Maye</strong> (NE QB): listed out. DeVito.</LI>
      <LI><strong>Davante Adams</strong> (LAR WR): IR, hamstring. The Rams are not expected to open his practice window before Thursday&apos;s game against Kansas City (Nate Adkins). <strong>Puka Nacua</strong> (LAR WR): IR. <strong>Davis Allen</strong> (LAR TE): IR, ankle, placed there Saturday. Mumpfield.</LI>
      <LI><strong>Jeremiyah Love</strong> (ARI RB): IR, ankle. Mike LaFleur said Monday that he is expected to return to practice Thursday (Josh Weinfuss). Allgeier.</LI>
      <LI><strong>Lamar Jackson</strong> (BAL QB): IR. Eric DeCosta said Monday that he is in the &quot;early stages&quot; of rehab after right thumb surgery and that the Ravens will evaluate his chances of returning over the next three weeks (Ryan Mink). Baltimore is on bye.</LI>
      <LI><strong>Brock Bowers</strong> (LV TE): listed out. Las Vegas is on bye. Mayer.</LI>
      <LI><strong>Jalen McMillan</strong> (TB WR): IR, knee. Todd Bowles said Tuesday that he could be ready for Sunday&apos;s game against the Chargers (Greg Auman).</LI>
      <LI><strong>Tyjae Spears</strong> (TEN RB): IR, knee. <strong>Brian Robinson Jr.</strong> (ATL RB): IR, hamstring. <strong>Jonathon Brooks</strong> (CAR RB): IR, groin, and he was not activated for Monday night.</LI>
      <LI><strong>Jalen Hurts</strong> (PHI QB): IR, expected to miss the rest of the season. <strong>Terry McLaurin</strong> (WSH WR): IR, knee. <strong>De&apos;Von Achane</strong> (MIA RB): IR, knee. <strong>RJ Harvey</strong> (DEN RB): IR, knee. <strong>TreVeyon Henderson</strong> (NE RB): IR, illness. <strong>Wan&apos;Dale Robinson</strong> (TEN WR): IR, out for the season.</LI>
      <LI><strong>Aaron Rodgers</strong> (QB): waived by Pittsburgh last week. He cleared waivers Thursday and is a free agent.</LI>
    </UL>
    <H3>Doubtful, questionable and day-to-day</H3>
    <UL>
      <LI><strong>Antonio Williams</strong> (WSH WR): knee, listed doubtful. He left the Arizona game in the second half and is expected to have meniscus surgery, and the Commanders are hopeful he returns after missing &quot;just a few weeks&quot; (Ian Rapoport).</LI>
      <LI><strong>Bam Knight</strong> (ARI RB): back, listed doubtful. Mike LaFleur said he is unlikely to play Sunday against Philadelphia. Allgeier.</LI>
      <LI><strong>Kimani Vidal</strong> (LAC RB): listed doubtful. He sprained his MCL against New England and is expected to miss multiple weeks (Adam Schefter).</LI>
      <LI><strong>Brock Purdy</strong> (SF QB): ankle, listed questionable. Kyle Shanahan said Monday that he &quot;had a good weekend&quot; and that the 49ers will see how he feels Wednesday (Matt Barrows). Jones.</LI>
      <LI><strong>Justin Herbert</strong> (LAC QB): listed questionable, in the concussion protocol as of Monday. Uiagalelei.</LI>
      <LI><strong>Tyler Shough</strong> (NO QB): right shoulder, listed questionable, still being evaluated (Matthew Paras). Rattler.</LI>
      <LI><strong>Carson Beck</strong> (ARI QB): back, listed questionable. Mike LaFleur said he will start against Philadelphia if he is healthy (Josh Weinfuss). Slovis.</LI>
      <LI><strong>Joe Burrow</strong> (CIN QB): ankle, listed questionable. Zac Taylor said Monday that Burrow will probably be &quot;pretty sore&quot; and that he is in line to play at Cleveland.</LI>
      <LI><strong>Caleb Williams</strong> (CHI QB): listed questionable. He said after the win at Detroit that he is &quot;fine&quot; and likely has &quot;a bruise on his abdomen&quot; (Jason Lieser).</LI>
      <LI><strong>Saquon Barkley</strong> (PHI RB): listed questionable. He left the Dallas game with a stinger in the first quarter. Shipley. <strong>DeVonta Smith</strong> (PHI WR): back, listed questionable, and he was limping in the locker room after the game (Martin Frank). <strong>Dallas Goedert</strong> (PHI TE): shoulder, listed questionable, with his right arm in a sling after the game (Jimmy Kempski).</LI>
      <LI><strong>Josh Jacobs</strong> (GB RB): finger, listed questionable. He was inactive against the Rams. <strong>Christian Watson</strong> (GB WR): listed questionable, in the concussion protocol. Matt LaFleur said Monday that he has passed some of the testing (Rob Demovsky).</LI>
      <LI><strong>Bhayshul Tuten</strong> (JAX RB) and <strong>Parker Washington</strong> (JAX WR): both were ruled out of the Tennessee game and both are listed questionable. Rodriguez and Cameron. <strong>Brenton Strange</strong> (JAX TE): listed questionable. He left the Tennessee game with a concussion.</LI>
      <LI><strong>Kyren Williams</strong> (LAR RB): toe, listed questionable, limited in Monday&apos;s practice (Adam Caplan). <strong>Tyler Higbee</strong> (LAR TE): chest, listed questionable, limited in Monday&apos;s practice (Sarah Barshop). The Rams play Thursday night.</LI>
      <LI><strong>Kenneth Walker III</strong> (KC RB): ruled out of the Buffalo game with a groin injury, and a full participant Monday (Adam Schefter). He has no injury tag in our data. Kansas City plays Thursday night. Emmett Johnson (92.8%).</LI>
      <LI><strong>Tee Higgins</strong> (CIN WR): hamstring, listed questionable. He was inactive against New Orleans, and Zac Taylor said Monday that he is not expected to practice Wednesday (Jay Morrison). Iosivas.</LI>
      <LI><strong>Jordan Addison</strong> (MIN WR): thumb, listed questionable. He was inactive against Atlanta.</LI>
      <LI><strong>Cam Skattebo</strong> (NYG RB): listed questionable. He said he tweaked his right calf at Indianapolis (Ryan Dunleavy). Devin Singletary (10.5%).</LI>
      <LI><strong>Deebo Samuel Sr.</strong> (SF WR): shoulder, listed questionable. Shanahan said he will be evaluated as the week goes on (Nick Wagoner).</LI>
      <LI><strong>Kenny Gainwell</strong> (TB RB): shoulder, listed questionable. <strong>Mack Hollins</strong> (NE WR): ankle, listed questionable. <strong>Jake Ferguson</strong> (DAL TE): knee and ankle, listed questionable. He did rehab work to the side at Monday&apos;s walkthrough (Calvin Watkins).</LI>
      <LI><strong>Denzel Boston</strong> (CLE WR): listed questionable, with no stat line against Las Vegas. <strong>Juwan Johnson</strong> (NO TE): listed questionable, with no stat line at Cincinnati.</LI>
      <LI><strong>Treylon Burks</strong> (WSH WR): hip, listed questionable. Dan Quinn said Monday that he is not concerned about Burks&apos; availability at Tennessee but that he will &quot;be limited, for sure&quot; to start the week.</LI>
    </UL>

    <H2>Receipts: Grading Week 12</H2>
    <P>
      Last week&apos;s board, graded in half-PPR points from our database. The hits first, and there are nine.
    </P>
    <Table aria-label="Week 12 board hits">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 12 bid</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Cam Ward</strong></TD><TD>24.4</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Chris Rodriguez Jr.</strong></TD><TD>21.8</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Deshaun Watson</strong></TD><TD>17.4</TD><TD>3&ndash;5%</TD></TR>
        <TR><TD><strong>Anthony Richardson Sr.</strong></TD><TD>16.9</TD><TD>1&ndash;3%</TD></TR>
        <TR><TD><strong>Baker Mayfield</strong></TD><TD>14.9</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Jacory Croskey-Merritt</strong></TD><TD>14.7</TD><TD>12&ndash;18%</TD></TR>
        <TR><TD><strong>Justice Hill</strong></TD><TD>13.5</TD><TD>3&ndash;5%</TD></TR>
        <TR><TD><strong>Geno Smith</strong></TD><TD>13.5</TD><TD>2&ndash;4%</TD></TR>
        <TR><TD><strong>Fernando Mendoza</strong></TD><TD>12.0</TD><TD>3&ndash;6%</TD></TR>
      </TBody>
    </Table>
    <P>
      Six of the nine are quarterbacks. Ward threw for 253 yards and a TD and ran for 43 yards and
      another. Rodriguez scored 3 TDs on 12 carries with Tuten out. Watson threw for 270 yards and a
      TD before the knee injury that ended his season. Richardson ran 13 times for 53 yards and a TD
      in his first start of the season. Now the misses and the shrugs.
    </P>
    <Table aria-label="Week 12 board misses and pushes">
      <THead>
        <TR><TH scope="col">Player</TH><TH scope="col">Points</TH><TH scope="col">Wk 12 bid</TH><TH scope="col">What happened</TH></TR>
      </THead>
      <TBody>
        <TR><TD><strong>Samaje Perine</strong></TD><TD>6.4</TD><TD>2&ndash;4%</TD><TD>A push: 14 carries for 64 and no catch.</TD></TR>
        <TR><TD><strong>Ted Hurst III</strong></TD><TD>6.1</TD><TD>1&ndash;3%</TD><TD>3 for 46 on 6 targets.</TD></TR>
        <TR><TD><strong>Chimere Dike</strong></TD><TD>5.9</TD><TD>1&ndash;3%</TD><TD>6 for 27 on 8 targets.</TD></TR>
        <TR><TD><strong>Antonio Williams</strong></TD><TD>5.2</TD><TD>8&ndash;12%</TD><TD>4 for 32, then a knee injury in the second half.</TD></TR>
        <TR><TD><strong>Kaleb Johnson</strong></TD><TD>3.7</TD><TD>2&ndash;4%</TD><TD>8 carries for 13 with Jacobs inactive.</TD></TR>
        <TR><TD><strong>Mike Gesicki</strong></TD><TD>1.6</TD><TD>1&ndash;3%</TD><TD>1 for 11 on 2 targets.</TD></TR>
        <TR><TD><strong>Tai Felton</strong></TD><TD>1.1</TD><TD>2&ndash;4%</TD><TD>No catch on 1 target with Addison inactive.</TD></TR>
        <TR><TD><strong>Jack Bech</strong></TD><TD>0.8</TD><TD>4&ndash;7%</TD><TD>1 for 3 on 1 target.</TD></TR>
        <TR><TD><strong>Evan Engram</strong></TD><TD>0.0</TD><TD>2&ndash;4%</TD><TD>No catch on 2 targets.</TD></TR>
      </TBody>
    </Table>
    <P>
      Also on the record: last week&apos;s column said to avoid Joe Milton, and he scored 30.7. He is
      first on this week&apos;s board, and I own that call. I called Anthony Richardson Sr. and Tommy
      DeVito stashes, not starts, and they scored 16.9 and 14.7. I said to cut Michael Mayer and Makai
      Lemon, and they scored 15.8 and 13.6. The avoids that held: Kyle McCord scored 9.8 and Josh
      Johnson -1.2, and Pittsburgh waived Aaron Rodgers last week. Of last week&apos;s dollar
      names, Devaughn Vele scored 10.2 and DeVito 14.7, and DJ Giddens, Dawson Knox and Calvin Ridley
      scored 1.6 between them.
    </P>
    <H3>The lesson</H3>
    <P>
      The Big Three went 1 for 3 again and scored 20.7 combined, 14.7 of it from Croskey-Merritt, who
      got there on 12 carries for 14 yards and 2 TDs. Williams left with a knee injury, and Bech had 1
      target. The six board quarterbacks returned 99.1 points on bids that topped out at 6%, an average
      of 16.5, after the four the week before averaged 15.4. Four of the eight streaming defenses scored
      10 or more: Washington D/ST 21, Minnesota D/ST 18, the Jets D/ST 17 and Cleveland D/ST 11. Denver
      D/ST scored 7, Jacksonville D/ST 4, and the Chargers D/ST and the Giants D/ST 1 each. One defense
      on the avoid list scored more than 9: Kansas City D/ST, with 14. New England D/ST, which I called a
      play only if Justin Herbert was ruled out, scored 13 with Herbert out. The five kicker streamers
      scored 52 between them, and none scored fewer than 8. All three second bets saw their window open,
      and one paid: Rodriguez.
    </P>
    <H3>Where the market went</H3>
    <UL>
      <LI><strong>Deshaun Watson</strong>: 11.1% to 51.8%, on 17.4, and he is out for the season.</LI>
      <LI><strong>Antonio Williams</strong>: 21.9% to 58.4%, on 5.2, and he is having knee surgery.</LI>
      <LI><strong>Chris Rodriguez Jr.</strong>: 16.8% to 53.0%, and he scored 21.8.</LI>
      <LI><strong>Jacory Croskey-Merritt</strong>: 45.5% to 64.8%, on 14.7.</LI>
      <LI><strong>Fernando Mendoza</strong>: 22.3% to 35.6%, on 12.0.</LI>
      <LI><strong>Justice Hill</strong>: 25.6% to 34.6%, on 13.5.</LI>
      <LI><strong>Jack Bech</strong>: 0.3% to 8.7%, on 0.8.</LI>
      <LI><strong>Cam Ward</strong>: 37.3% to 26.2%, and he scored 24.4. The market sold the best game on the board.</LI>
    </UL>

    <H2>The Darkness Doctrine</H2>
    <P>
      Last week&apos;s receipts wrote this week&apos;s rules. Five of them.
    </P>
    <H3>Rule 1: Target share over touchdowns</H3>
    <P>
      Five of last week&apos;s eight touchdown traps had a stat line, and they returned 23.1 combined.
      Colbie Young and KaVontae Turpin scored 17.2 of it by scoring again, Young on 1 target and Turpin
      on 3. That is the trap working as designed: you cannot plan around it. This week&apos;s traps:
      Xavier Gipson (NYG WR, a 49-yard rushing TD on his only carry and no catch), Elic Ayomanor (TEN WR,
      11.2% rostered, 2 for 28 and a TD on 4 targets, an 11% share), Marvin Harrison Jr. (HOU WR, 46.8%,
      4 for 63 and a TD on 4 targets, an 11% share), Mack Hollins (NE WR, 3 for 32 and a TD on 3 targets,
      then an ankle injury), Dalton Schultz (HOU TE, 29.7%, 3 for 26 and a TD on 5 targets) and Mitchell
      Evans (CAR TE, 3 for 19 and a TD on 4 targets). The names I am paying for had the volume: Fields a
      36% share, Harris 27%, Mumpfield 24% and Jeudy 22%.
    </P>
    <H3>Rule 2: Buy the job, and price how long it lasts</H3>
    <P>
      Two quarterback jobs changed hands in six days, in Cleveland and Pittsburgh. Milton costs 10&ndash;15% because the job is his
      for the season and he has just scored 30.7 in it. Sanders costs 3&ndash;5% because the job is his
      for the season and Cleveland is implied for 18.25. Rudolph costs a dollar. Allgeier had 21 carries,
      which is a job, and costs 5&ndash;8% because Love is expected at practice Thursday. The job sets the
      price. How long it lasts sets the ceiling.
    </P>
    <H3>Rule 3: Four byes, one early game</H3>
    <P>
      Baltimore, Indianapolis, Las Vegas and the Jets are off, and that takes Richardson, Brissett, Geno Smith, Mendoza, Justice Hill, Jack Bech and Michael Mayer off the board. Stash the ones you believe in and
      do not start any of them. Kansas City and the Rams play Thursday night (Mumpfield, Bolton, and the
      Tucker-for-Butker kicking change). Make those decisions first.
    </P>
    <H3>Rule 4: Price the second bet</H3>
    <P>
      Last week three bids needed somebody else to sit, and all three windows opened. Rodriguez scored
      21.8. Kaleb Johnson and Tai Felton scored 4.8 between them. This week five bids are second bets, on Love, Tuten, Barkley, Purdy and Parker Washington, and none costs more than 8%. An open window is still not
      a good game.
    </P>
    <H3>Rule 5: In superflex, a starter is a starter</H3>
    <P>
      For three weeks running the quarterbacks have been the best return on this board: 58.8 points in
      Week 10, 61.6 from four of them in Week 11 and 99.1 from six in Week 12. Milton was on my avoid list
      and scored 30.7. Six quarterbacks are on this week&apos;s board, and Rudolph and DeVito are a dollar
      each below it. If your league starts two, roster them before you need them.
    </P>
    <Quote>
      Buy the job. Price the window. Stash the bye.
    </Quote>

    <H2>Who to Cut</H2>
    <UL>
      <LI><strong>Deshaun Watson</strong>: out for the season, at 51.8%. <strong>Aaron Rodgers</strong>: a free agent, at 18.5%. <strong>Malik Washington</strong>: a torn ACL, at 29.7%.</LI>
      <LI><strong>Antonio Williams</strong>: meniscus surgery, at 58.4%. Keep him only if you have a bench spot to spend on &quot;just a few weeks&quot;.</LI>
      <LI><strong>Jack Bech</strong>: 1 target, at 8.7%. <strong>Kaleb Johnson</strong>: 8 carries for 13 with Jacobs inactive, at 6.9%. <strong>Evan Engram</strong>: no catch on 2 targets, at 3.5%.</LI>
      <LI><strong>Mike Gesicki</strong>: 1 for 11 on 2 targets, at 38.0%. <strong>Xavier Hutchinson</strong>: 1 for 11 on 3 targets, at 35.8%.</LI>
      <LI><strong>Rachaad White</strong>: 4 carries while Croskey-Merritt had 12 and Austin Ekeler 6, at 53.5%. <strong>Alvin Kamara</strong>: no carry and 1 catch while Travis Etienne Jr. had 15 carries, at 55.6%. <strong>Kaelon Black</strong>: 3 carries for 6, at 35.1%.</LI>
      <LI><strong>J.K. Dobbins</strong>: suspended for Denver&apos;s game at Pittsburgh, at 53.4%. The suspension is over, and Jonah Coleman had 23 touches without him.</LI>
      <LI><strong>Brian Thomas Jr.</strong>: 1 for 7 on 2 targets with Parker Washington out, at 42.8%. <strong>Keenan Allen</strong>: 2 for 13 on 3 targets, at 46.9%.</LI>
      <LI><strong>Courtland Sutton</strong>: 1 for 4 on 8 targets, at 62.4%. Last week I said to hold him one more week. That week is up.</LI>
      <LI><strong>Harrison Butker</strong>: Tucker kicks Thursday, at 50.3%. <strong>Daniel Jones</strong>: on Atlanta&apos;s practice squad, at 8.0%.</LI>
      <LI><strong>Hold</strong> Michael Mayer and Makai Lemon. I said to cut both last week. Mayer had a 36% share and Bowers is listed out, and Lemon caught 5 for 51 and a TD on 6 targets from Milton.</LI>
      <LI><strong>Hold</strong> Jordyn Tyson, who had 7 targets, and Tank Dell, who caught 4 for 64 on 6. Hold Lamar Jackson, Davante Adams and A.J. Brown in IR slots, and Colston Loveland only if your league gives an IR slot to a player listed out.</LI>
    </UL>

    <H2>The Week 13 Bid Sheet</H2>
    <P>Set your claims in this order.</P>
    <OL>
      <LI><strong>Joe Milton</strong> at 10&ndash;15% in superflex ($1 in 1QB).</LI>
      <LI><strong>Malachi Fields</strong> at 6&ndash;10%.</LI>
      <LI><strong>Tyler Allgeier</strong> at 5&ndash;8%.</LI>
      <LI>Superflex: <strong>Cam Ward</strong> at 4&ndash;7% and <strong>Shedeur Sanders</strong> at 3&ndash;5%, then <strong>Sam Darnold</strong>, <strong>Mac Jones</strong> and <strong>Baker Mayfield</strong> at 2&ndash;4% ($1 each in 1QB).</LI>
      <LI><strong>Chris Rodriguez Jr.</strong> and <strong>Will Shipley</strong> at 3&ndash;5%, in case Tuten and Barkley sit.</LI>
      <LI><strong>Konata Mumpfield</strong> at 3&ndash;5%. He plays Thursday night.</LI>
      <LI><strong>Sam Roush</strong>, <strong>Samaje Perine</strong>, <strong>Josh Cameron</strong> and <strong>Jerry Jeudy</strong> at 2&ndash;4%.</LI>
      <LI>The rest of the Full Board at the ranges listed, and $1 on Andrei Iosivas.</LI>
    </OL>
    <P>
      Injury statuses are as of Tuesday. Love, Tuten, Barkley, Purdy and Parker Washington decide five of these
      bids before kickoff, and the first kickoff is Thursday night. Andy Darkness is a pen name and has no
      rooting interest, allegedly.
    </P>
  </>
);

export default Body;
