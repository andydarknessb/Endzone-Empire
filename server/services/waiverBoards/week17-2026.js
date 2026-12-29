/**
 * Week 17 2026 editorial waiver board, seeded from the Week 17 Darkness Report's
 * "The Full Board" table (src/content/articles/week17-waiver-wire-darkness-report.jsx),
 * in the column's order. Bids are percent of a $100 FAAB budget. All 18 are kept
 * so the endpoint's cap still fills after the Ownership cutoff drops some.
 * `playerId` values are the production `players.id` rows from the editorial
 * rulings for issue #3709.
 *
 * @type {import('./index').WaiverBoard}
 */
module.exports = {
  season: 2026,
  week: 17,
  entries: [
    {
      playerId: 1357,
      name: 'Audric Estime',
      bidMin: 14,
      bidMax: 20,
      reason: "15 carries for 79 yards and 2 TDs. 18 touches to Etienne's 15.",
    },
    {
      playerId: 1177,
      name: 'Antonio Williams',
      bidMin: 8,
      bidMax: 12,
      reason: '5 for 103 and a TD on 6 targets, a 33% share.',
    },
    {
      playerId: 1178,
      name: 'Spencer Rattler',
      bidMin: 8,
      bidMax: 12,
      reason: '293 yards and 3 TDs. 13 or more in all four starts.',
    },
    {
      playerId: 363,
      name: 'Emanuel Wilson',
      bidMin: 8,
      bidMax: 12,
      reason: '24 carries for 113 yards as the starter. Panthers allow the third-most to backs.',
    },
    {
      playerId: 650,
      name: 'Jordyn Tyson',
      bidMin: 6,
      bidMax: 10,
      reason: '6 for 86 on 10 targets, a 40% share.',
    },
    {
      playerId: 1301,
      name: 'Samaje Perine',
      bidMin: 6,
      bidMax: 10,
      reason: '20 carries for 137 yards and 2 total TDs with Chase Brown inactive.',
    },
    {
      playerId: 1097,
      name: 'Marvin Harrison Jr.',
      bidMin: 5,
      bidMax: 8,
      reason: '6 for 66 and a TD on 8 targets, a 32% share.',
    },
    {
      playerId: 563,
      name: 'Keenan Allen',
      bidMin: 5,
      bidMax: 8,
      reason: '7 for 79 on 8 targets. Eagles allow the second-most to receivers.',
    },
    {
      playerId: 553,
      name: 'Brevyn Spann-Ford',
      bidMin: 4,
      bidMax: 7,
      reason: '6 for 93 and a TD. Jake Ferguson is on IR and Schoonmaker is out.',
    },
    {
      playerId: 1524,
      name: 'Justice Hill',
      bidMin: 4,
      bidMax: 7,
      reason: "16 carries for 102 yards and a TD beside Henry's 17 for 24.",
    },
    {
      playerId: 407,
      name: 'Brian Robinson Jr.',
      bidMin: 3,
      bidMax: 5,
      reason: 'Started for Bijan Robinson. Saints allow the most to backs.',
    },
    {
      playerId: 1502,
      name: 'Anthony Richardson Sr.',
      bidMin: 3,
      bidMax: 5,
      reason: '83 rushing yards and a TD. 16.4 or more in all four starts.',
    },
    {
      playerId: 412,
      name: 'Konata Mumpfield',
      bidMin: 3,
      bidMax: 5,
      reason: '6 for 73 on 12 targets, a 32% share.',
    },
    {
      playerId: 1268,
      name: 'Brenton Strange',
      bidMin: 2,
      bidMax: 4,
      reason: '3 for 40 on 5 targets. Commanders allow the second-most to tight ends.',
    },
    {
      playerId: 76,
      name: 'Tyrone Tracy Jr.',
      bidMin: 2,
      bidMax: 4,
      reason: "10 carries to Skattebo's 5. Cowboys allow the second-most to backs.",
    },
    {
      playerId: 1190,
      name: 'Caleb Douglas',
      bidMin: 2,
      bidMax: 4,
      reason: '8 for 180 on 13 targets, a 43% share.',
    },
    {
      playerId: 1264,
      name: 'Savion Williams',
      bidMin: 1,
      bidMax: 3,
      reason: '6 for 105 and a TD on 8 targets.',
    },
    {
      playerId: 740,
      name: 'Tank Bigsby',
      bidMin: 1,
      bidMax: 3,
      reason: '12 carries for 69 yards and a TD. Barkley is on IR.',
    },
  ],
};
