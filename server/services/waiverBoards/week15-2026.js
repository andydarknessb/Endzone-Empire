/**
 * Week 15 2026 editorial waiver board, seeded from the Week 15 Darkness Report's
 * "The Full Board" table (src/content/articles/week15-waiver-wire-darkness-report.jsx),
 * in the column's order. Bids are percent of a $100 FAAB budget. All 18 are kept
 * so the endpoint's cap still fills after the Ownership cutoff drops some.
 * `playerId` values are the production `players.id` rows from the editorial
 * rulings for issue #3403.
 *
 * @type {import('./index').WaiverBoard}
 */
module.exports = {
  season: 2026,
  week: 15,
  entries: [
    {
      playerId: 1502,
      name: 'Anthony Richardson Sr.',
      bidMin: 10,
      bidMax: 15,
      reason: '210 yards, 3 TDs and 61 rushing yards, worth 26.5.',
    },
    {
      playerId: 807,
      name: 'Isiah Pacheco',
      bidMin: 8,
      bidMax: 12,
      reason: '15 carries for 57 in his first game. Gibbs is listed questionable.',
    },
    {
      playerId: 835,
      name: 'Raheim Sanders',
      bidMin: 6,
      bidMax: 10,
      reason: '24 carries for 107 and 2 TDs with Judkins ruled out.',
    },
    {
      playerId: 1434,
      name: 'Sam Darnold',
      bidMin: 6,
      bidMax: 10,
      reason: '234 yards and 5 TDs on 18 passes, worth 29.4.',
    },
    {
      playerId: 391,
      name: 'Ted Hurst III',
      bidMin: 5,
      bidMax: 8,
      reason: '6 for 75 and 2 TDs on 9 targets, a 21% share.',
    },
    {
      playerId: 297,
      name: 'Baker Mayfield',
      bidMin: 5,
      bidMax: 8,
      reason: '19.1, 14.9, 19.4 and 28.2 in his last four games.',
    },
    {
      playerId: 470,
      name: 'Pat Bryant',
      bidMin: 4,
      bidMax: 7,
      reason: '4 for 79 and a TD on 6 targets after 27.5 the week before.',
    },
    {
      playerId: 1223,
      name: 'Tommy Tremble',
      bidMin: 3,
      bidMax: 5,
      reason: '5 for 87 and 2 TDs on 7 targets with Waller inactive.',
    },
    {
      playerId: 296,
      name: 'Xavier Hutchinson',
      bidMin: 3,
      bidMax: 5,
      reason: '6 for 47 and a TD on 10 targets, a 20% share.',
    },
    {
      playerId: 813,
      name: 'Cade Otton',
      bidMin: 3,
      bidMax: 5,
      reason: '9 for 65 and a TD on 9 targets, a 21% share.',
    },
    {
      playerId: 1178,
      name: 'Spencer Rattler',
      bidMin: 3,
      bidMax: 5,
      reason: '327 yards, 2 passing TDs and 2 rushing TDs, worth 30.9.',
    },
    {
      playerId: 200,
      name: 'Shedeur Sanders',
      bidMin: 3,
      bidMax: 5,
      reason: '22.7, 21.9 and 15.7 in his three starts.',
    },
    {
      playerId: 115,
      name: 'Justin Herbert',
      bidMin: 2,
      bidMax: 4,
      reason: '272 yards, 3 passing TDs and a rushing TD, worth 32.6.',
    },
    {
      playerId: 1099,
      name: 'Kaytron Allen',
      bidMin: 2,
      bidMax: 4,
      reason: '15 carries for 55 with Gordon inactive.',
    },
    {
      playerId: 940,
      name: 'Quentin Johnston',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 136 and a TD on 8 targets, a 32% share.',
    },
    {
      playerId: 309,
      name: 'Juwan Johnson',
      bidMin: 2,
      bidMax: 4,
      reason: '6 for 70 on 8 targets, a 24% share.',
    },
    {
      playerId: 1146,
      name: 'Harrison Wallace III',
      bidMin: 2,
      bidMax: 4,
      reason: '10 for 114 on a 42% share before the bye.',
    },
    {
      playerId: 1523,
      name: 'Gunnar Helm',
      bidMin: 1,
      bidMax: 3,
      reason: '8 for 63 on 10 targets, a 26% share.',
    },
  ],
};
