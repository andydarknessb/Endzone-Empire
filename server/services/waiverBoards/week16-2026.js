/**
 * Week 16 2026 editorial waiver board, seeded from the Week 16 Darkness Report's
 * "The Full Board" table (src/content/articles/week16-waiver-wire-darkness-report.jsx),
 * in the column's order. Bids are percent of a $100 FAAB budget. All 18 are kept
 * so the endpoint's cap still fills after the Ownership cutoff drops some.
 * `playerId` values are the production `players.id` rows from the editorial
 * rulings for issue #3549.
 *
 * @type {import('./index').WaiverBoard}
 */
module.exports = {
  season: 2026,
  week: 16,
  entries: [
    {
      playerId: 363,
      name: 'Emanuel Wilson',
      bidMin: 12,
      bidMax: 18,
      reason: '86 yards on 12 touches. Charbonnet left to be evaluated for a concussion.',
    },
    {
      playerId: 981,
      name: 'Fernando Mendoza',
      bidMin: 10,
      bidMax: 15,
      reason: '28.0 points against Denver. Titans allow the most to quarterbacks.',
    },
    {
      playerId: 1301,
      name: 'Samaje Perine',
      bidMin: 8,
      bidMax: 12,
      reason: 'Next up behind Chase Brown (ankle). Implied for 30.25.',
    },
    {
      playerId: 1097,
      name: 'Marvin Harrison Jr.',
      bidMin: 6,
      bidMax: 10,
      reason: '4 for 58 and a TD. Eagles allow the second-most to receivers.',
    },
    {
      playerId: 1502,
      name: 'Anthony Richardson Sr.',
      bidMin: 6,
      bidMax: 10,
      reason: '16.4 or more in all three starts, with 160 rushing yards.',
    },
    {
      playerId: 740,
      name: 'Tank Bigsby',
      bidMin: 5,
      bidMax: 8,
      reason: "Barkley and Shipley sat out Monday's walkthrough.",
    },
    {
      playerId: 1146,
      name: 'Harrison Wallace III',
      bidMin: 5,
      bidMax: 8,
      reason: '5 for 84 and a TD on 10 targets, a 26% share.',
    },
    {
      playerId: 407,
      name: 'Brian Robinson Jr.',
      bidMin: 4,
      bidMax: 7,
      reason: '11 carries in his first game back. Bijan Robinson is day-to-day.',
    },
    {
      playerId: 1357,
      name: 'Audric Estime',
      bidMin: 4,
      bidMax: 7,
      reason: '5 carries for 57 yards and 2 TDs behind Etienne.',
    },
    {
      playerId: 1524,
      name: 'Justice Hill',
      bidMin: 4,
      bidMax: 7,
      reason: '6 catches on a 19% share. 10 or more in five of six games.',
    },
    {
      playerId: 309,
      name: 'Juwan Johnson',
      bidMin: 3,
      bidMax: 5,
      reason: '10 targets, a 29% share. Arizona allows the third-most to tight ends.',
    },
    {
      playerId: 1223,
      name: 'Tommy Tremble',
      bidMin: 3,
      bidMax: 5,
      reason: '15 for 177 and 3 TDs in three games. Waller sat again.',
    },
    {
      playerId: 1004,
      name: 'Elic Ayomanor',
      bidMin: 3,
      bidMax: 5,
      reason: '6 for 70 and a TD. Tate has an ankle sprain.',
    },
    {
      playerId: 1178,
      name: 'Spencer Rattler',
      bidMin: 3,
      bidMax: 5,
      reason: '13 or more in all three starts. Shough is ruled out.',
    },
    {
      playerId: 115,
      name: 'Justin Herbert',
      bidMin: 2,
      bidMax: 4,
      reason: '291 yards and 2 TDs, after 32.6 the week before.',
    },
    {
      playerId: 1344,
      name: 'Jahan Dotson',
      bidMin: 2,
      bidMax: 4,
      reason: '4 for 80 and a TD on 7 targets. London is in protocol.',
    },
    {
      playerId: 1523,
      name: 'Gunnar Helm',
      bidMin: 2,
      bidMax: 4,
      reason: '12 catches for 119 yards and a TD in two games.',
    },
    {
      playerId: 76,
      name: 'Tyrone Tracy Jr.',
      bidMin: 1,
      bidMax: 3,
      reason: "12 carries for 52 and a TD beside Skattebo's 18.",
    },
  ],
};
