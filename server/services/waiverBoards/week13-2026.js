/**
 * Week 13 2026 editorial waiver board, seeded from the Week 13 Darkness Report's
 * "The Full Board" table (src/content/articles/week13-waiver-wire-darkness-report.jsx),
 * in the column's order. Bids are percent of a $100 FAAB budget. All 18 are kept
 * so the endpoint's cap still fills after the Ownership cutoff drops some.
 * `playerId` values are the production `players.id` rows from the editorial
 * rulings for issue #3126.
 *
 * @type {import('./index').WaiverBoard}
 */
module.exports = {
  season: 2026,
  week: 13,
  entries: [
    {
      playerId: 1002,
      name: 'Joe Milton',
      bidMin: 10,
      bidMax: 15,
      reason: '331 yards, 3 TDs and a rushing TD at Dallas, worth 30.7.',
    },
    {
      playerId: 31,
      name: 'Malachi Fields',
      bidMin: 6,
      bidMax: 10,
      reason: '4 for 140 and a TD on 8 targets, a 36% share.',
    },
    {
      playerId: 1379,
      name: 'Tyler Allgeier',
      bidMin: 5,
      bidMax: 8,
      reason: '21 carries for 83 and a receiving TD. Knight is listed doubtful.',
    },
    {
      playerId: 1515,
      name: 'Cam Ward',
      bidMin: 4,
      bidMax: 7,
      reason: '19.1, 22.2 and 24.4 in his last three games.',
    },
    {
      playerId: 200,
      name: 'Shedeur Sanders',
      bidMin: 3,
      bidMax: 5,
      reason: "Cleveland's starter with Watson out for the season.",
    },
    {
      playerId: 319,
      name: 'Chris Rodriguez Jr.',
      bidMin: 3,
      bidMax: 5,
      reason: '3 TDs on 12 carries with Tuten out. Jacksonville is implied for 22.0.',
    },
    {
      playerId: 845,
      name: 'Will Shipley',
      bidMin: 3,
      bidMax: 5,
      reason: '10 carries for 46 after Barkley left with a stinger.',
    },
    {
      playerId: 412,
      name: 'Konata Mumpfield',
      bidMin: 3,
      bidMax: 5,
      reason: "4 for 69 on 5 targets, a 24% share. First on the Rams' chart.",
    },
    {
      playerId: 374,
      name: 'Sam Roush',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 31 on 5 targets after Loveland was carted off.',
    },
    {
      playerId: 1301,
      name: 'Samaje Perine',
      bidMin: 2,
      bidMax: 4,
      reason: '14 carries for 64 while Chase Brown had 12 for 27.',
    },
    {
      playerId: 1434,
      name: 'Sam Darnold',
      bidMin: 2,
      bidMax: 4,
      reason: 'Seattle is implied for 29.0 against Dallas. He scored 15.0 at San Francisco.',
    },
    {
      playerId: 1095,
      name: 'Mac Jones',
      bidMin: 2,
      bidMax: 4,
      reason: '225 yards and 2 TDs in a win over Seattle, worth 16.8.',
    },
    {
      playerId: 297,
      name: 'Baker Mayfield',
      bidMin: 2,
      bidMax: 4,
      reason: '323 yards, a TD and 2 interceptions, worth 14.9.',
    },
    {
      playerId: 1488,
      name: 'Josh Cameron',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 58 on 6 targets, a 20% share, with Parker Washington out.',
    },
    {
      playerId: 211,
      name: 'Jerry Jeudy',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 70 and a TD on 8 targets, a 22% share.',
    },
    {
      playerId: 1028,
      name: 'Cooper Kupp',
      bidMin: 1,
      bidMax: 3,
      reason: '4 for 38 and a TD on 5 targets, a 21% share. Seattle is implied for 29.0.',
    },
    {
      playerId: 1160,
      name: "Tre' Harris",
      bidMin: 1,
      bidMax: 3,
      reason: '6 for 57 on 8 targets, a 27% share.',
    },
    {
      playerId: 587,
      name: 'Greg Dulcich',
      bidMin: 1,
      bidMax: 3,
      reason: '7 for 48 and a TD on 8 targets, a 20% share after 21%.',
    },
  ],
};
