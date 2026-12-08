/**
 * Week 14 2026 editorial waiver board, seeded from the Week 14 Darkness Report's
 * "The Full Board" table (src/content/articles/week14-waiver-wire-darkness-report.jsx),
 * in the column's order. Bids are percent of a $100 FAAB budget. All 18 are kept
 * so the endpoint's cap still fills after the Ownership cutoff drops some.
 * `playerId` values are the production `players.id` rows from the editorial
 * rulings for issue #3263.
 *
 * @type {import('./index').WaiverBoard}
 */
module.exports = {
  season: 2026,
  week: 14,
  entries: [
    {
      playerId: 470,
      name: 'Pat Bryant',
      bidMin: 8,
      bidMax: 12,
      reason: '8 for 115 and 2 TDs on 8 targets, a 30% share.',
    },
    {
      playerId: 1515,
      name: 'Cam Ward',
      bidMin: 6,
      bidMax: 10,
      reason: '19.1, 22.2, 24.4 and 26.1 in his last four games.',
    },
    {
      playerId: 695,
      name: 'Sione Vaki',
      bidMin: 5,
      bidMax: 8,
      reason: '9 carries for 50. Gibbs is listed questionable, and Detroit is implied for 31.5.',
    },
    {
      playerId: 200,
      name: 'Shedeur Sanders',
      bidMin: 5,
      bidMax: 8,
      reason: '209 yards, 2 TDs and 75 rushing yards, worth 21.9.',
    },
    {
      playerId: 363,
      name: 'Emanuel Wilson',
      bidMin: 4,
      bidMax: 7,
      reason: '14 carries for 87 behind Charbonnet. Price is out for the season.',
    },
    {
      playerId: 1357,
      name: 'Audric Estime',
      bidMin: 3,
      bidMax: 5,
      reason: "19 carries for 106 next to Etienne's 17 for 118.",
    },
    {
      playerId: 563,
      name: 'Keenan Allen',
      bidMin: 3,
      bidMax: 5,
      reason: '7 for 99 and a TD on 7 targets with Samuel inactive.',
    },
    {
      playerId: 751,
      name: 'Tommy DeVito',
      bidMin: 3,
      bidMax: 5,
      reason: '14.7 and 21.7 in his last two games, with Maye out.',
    },
    {
      playerId: 1113,
      name: 'Devaughn Vele',
      bidMin: 2,
      bidMax: 4,
      reason: '11.1, 10.2 and 10.5 in three straight games. His share was 23%.',
    },
    {
      playerId: 339,
      name: 'Xavier Restrepo',
      bidMin: 2,
      bidMax: 4,
      reason: "7 for 49 on 7 targets, a 28% share. Wan'Dale Robinson and Dike are on IR.",
    },
    {
      playerId: 297,
      name: 'Baker Mayfield',
      bidMin: 2,
      bidMax: 4,
      reason: '19.1, 14.9 and 19.4 in his last three games.',
    },
    {
      playerId: 981,
      name: 'Fernando Mendoza',
      bidMin: 2,
      bidMax: 4,
      reason: '13.9, 22.9 and 12.0 before the bye. Las Vegas is implied for 23.5.',
    },
    {
      playerId: 813,
      name: 'Cade Otton',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 60 and 4 for 58 in his last two games.',
    },
    {
      playerId: 303,
      name: 'DeMario Douglas',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 76 on 7 targets, a 28% share. Listed questionable.',
    },
    {
      playerId: 965,
      name: 'Michael Mayer',
      bidMin: 2,
      bidMax: 4,
      reason: '5 for 73 and a TD on a 36% share before the bye.',
    },
    {
      playerId: 1524,
      name: 'Justice Hill',
      bidMin: 2,
      bidMax: 4,
      reason: '15.6 and 13.5 in the two games before the bye, with a TD in each.',
    },
    {
      playerId: 1504,
      name: 'Andrei Iosivas',
      bidMin: 1,
      bidMax: 3,
      reason: '3 for 45 on 6 targets with Higgins inactive.',
    },
    {
      playerId: 1337,
      name: 'Adonai Mitchell',
      bidMin: 1,
      bidMax: 3,
      reason: '3 for 65 and a TD on a 20% share before the bye.',
    },
  ],
};
