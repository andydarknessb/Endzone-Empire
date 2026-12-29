const { test } = require('node:test');
const assert = require('node:assert/strict');
const waiverBoards = require('../services/waiverBoards');

// The article's "The Full Board" table order (Week 4 2026 Darkness Report).
const WEEK4_NAMES = [
  'Braelon Allen',
  'Ollie Gordon II',
  'Kenyon Sadiq',
  'Alvin Kamara',
  'Keenan Allen',
  'Jaylen Wright',
  'Darren Waller',
  'Jakobi Meyers',
  'Sam Darnold',
  'Jacoby Brissett',
  "Wan'Dale Robinson",
  'Geno Smith',
  'Mack Hollins',
  "Tre' Harris",
  'Kirk Cousins',
  'Mike Gesicki',
  'Marcus Mariota',
  'Kendre Miller',
];

test('getBoard(2026, 4) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 4);
  assert.ok(board, 'Week 4 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 4);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK4_NAMES
  );
  assert.equal(board.entries[0].name, 'Braelon Allen');
  assert.equal(board.entries[17].name, 'Kendre Miller');
});

test('every Week 4 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 4);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 4 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 4);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 4 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 4);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 5 2026 Darkness Report).
const WEEK5_NAMES = [
  'Emanuel Wilson',
  'Will Shipley',
  'Keon Coleman',
  'T.J. Hockenson',
  'Kirk Cousins',
  'C.J. Stroud',
  'Jameis Winston',
  'Romeo Doubs',
  'Brenton Strange',
  'Brian Robinson Jr.',
  'Darius Cooper',
  'Jalon Daniels',
  'MarShawn Lloyd',
  'Michael Mayer',
  'Tyler Allgeier',
  'Tyson Bagent',
  'Dohnte Meyers',
  'Keaton Mitchell',
  'Malik Washington',
  'Isaac TeSlaa',
  'Roman Wilson',
];

test('getBoard(2026, 5) lists the 21 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 5);
  assert.ok(board, 'Week 5 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 5);
  assert.equal(board.entries.length, 21);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK5_NAMES
  );
  assert.equal(board.entries[0].name, 'Emanuel Wilson');
  assert.equal(board.entries[20].name, 'Roman Wilson');
});

test('every Week 5 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 5);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 5 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 5);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 5 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 5);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 6 2026 Darkness Report).
const WEEK6_NAMES = [
  'Woody Marks',
  'Germie Bernard',
  'Jameis Winston',
  'Jordan Love',
  'Pat Freiermuth',
  'Aaron Rodgers',
  'DeMario Douglas',
  'MarShawn Lloyd',
  'Tyler Huntley',
  'Brandin Cooks',
  'Tyler Higbee',
  'Dameon Pierce',
  'Kimani Vidal',
  'Darius Cooper',
  'Keenan Allen',
  'Brenton Strange',
  'Kendrick Bourne',
  'Ryan Flournoy',
  'Chig Okonkwo',
  'Raheim Sanders',
  'Kendre Miller',
  'Isaiah Bond',
  'Kyle Williams',
  'Efton Chism III',
  'Corey Kiner',
];

test('getBoard(2026, 6) lists the 25 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 6);
  assert.ok(board, 'Week 6 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 6);
  assert.equal(board.entries.length, 25);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK6_NAMES
  );
  assert.equal(board.entries[0].name, 'Woody Marks');
  assert.equal(board.entries[24].name, 'Corey Kiner');
});

test('every Week 6 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 6);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 6 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 6);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 6 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 6);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

test('a week with no board returns null', () => {
  assert.equal(waiverBoards.getBoard(2026, 3), null);
});

// The article's "The Full Board" table order (Week 7 2026 Darkness Report).
const WEEK7_NAMES = [
  'Tanner McKee',
  'Omar Cooper Jr.',
  'DeMario Douglas',
  'C.J. Stroud',
  'Michael Penix Jr.',
  'Roschon Johnson',
  'Jaylin Noel',
  'Kyler Murray',
  'Aaron Rodgers',
  'Tre Tucker',
  "Ja'Kobi Lane",
  'Kendre Miller',
  'Michael Mayer',
  'Keenan Allen',
  'Hunter Henry',
  'Jaleel McLaughlin',
  'Bam Knight',
  'Colby Parkinson',
  'Ryan Flournoy',
  'J.J. McCarthy',
  'Geno Smith',
  'Jahan Dotson',
  'Jawhar Jordan',
  'Audric Estime',
  'Darnell Washington',
];

test('getBoard(2026, 7) lists the 25 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 7);
  assert.ok(board, 'Week 7 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 7);
  assert.equal(board.entries.length, 25);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK7_NAMES
  );
  assert.equal(board.entries[0].name, 'Tanner McKee');
  assert.equal(board.entries[24].name, 'Darnell Washington');
});

test('every Week 7 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 7);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 7 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 7);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 7 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 7);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 8 2026 Darkness Report).
const WEEK8_NAMES = [
  'Jonah Coleman',
  'KC Concepcion',
  'Omar Cooper Jr.',
  'Malik Willis',
  'Antonio Williams',
  'Makai Lemon',
  'Keon Coleman',
  'Jacoby Brissett',
  'Michael Penix Jr.',
  'Greg Dulcich',
  'Geno Smith',
  'Chig Okonkwo',
  'Hunter Henry',
  'Tanner McKee',
  'Dameon Pierce',
  'Deshaun Watson',
  'Tez Johnson',
  'AJ Barner',
  'Mason Taylor',
  'Dylan Sampson',
  'Colby Parkinson',
  'Elic Ayomanor',
  'Ryan Flournoy',
  'Caleb Douglas',
  'Drew Sample',
];

test('getBoard(2026, 8) lists the 25 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 8);
  assert.ok(board, 'Week 8 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 8);
  assert.equal(board.entries.length, 25);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK8_NAMES
  );
  assert.equal(board.entries[0].name, 'Jonah Coleman');
  assert.equal(board.entries[0].playerId, 815);
  assert.equal(board.entries[0].bidMin, 10);
  assert.equal(board.entries[0].bidMax, 16);
  assert.equal(board.entries[24].name, 'Drew Sample');
});

test('every Week 8 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 8);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 8 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 8);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 8 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 8);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 9 2026 Darkness Report).
const WEEK9_NAMES = [
  'Tyler Allgeier',
  'Chris Rodriguez Jr.',
  'Adonai Mitchell',
  'Sam Darnold',
  'Antonio Williams',
  'Kirk Cousins',
  'Devin Singletary',
  'Mike Washington Jr.',
  'Mike Gesicki',
  'Geno Smith',
  'Keenan Allen',
  'Emmett Johnson',
  'Michael Mayer',
  'Ryan Flournoy',
  'Gardner Minshew II',
  'Michael Penix Jr.',
  'Treylon Burks',
  'Efton Chism III',
  'Eli Raridon',
  'Dylan Sampson',
  'Malik Willis',
  'Chris Bell',
  'Jahan Dotson',
  'Sione Vaki',
  'Austin Ekeler',
];

test('getBoard(2026, 9) lists the 25 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 9);
  assert.ok(board, 'Week 9 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 9);
  assert.equal(board.entries.length, 25);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK9_NAMES
  );
  assert.equal(board.entries[0].name, 'Tyler Allgeier');
  assert.equal(board.entries[0].playerId, 1379);
  assert.equal(board.entries[0].bidMin, 12);
  assert.equal(board.entries[0].bidMax, 18);
  assert.equal(board.entries[24].name, 'Austin Ekeler');
});

test('every Week 9 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 9);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 9 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 9);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 9 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 9);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 10 2026 Darkness Report).
const WEEK10_NAMES = [
  'Kaleb Johnson',
  'Corey Kiner',
  'Tank Dell',
  'Drew Lock',
  'Audric Estime',
  'Caleb Douglas',
  'Jacoby Brissett',
  'Justice Hill',
  'Darren Waller',
  'Michael Penix Jr.',
  'Jordan Watkins',
  'Brevyn Spann-Ford',
  'AJ Barner',
  'Van Jefferson',
  'Chig Okonkwo',
  'Cam Ward',
  'Jameis Winston',
  'Pierre Strong Jr.',
];

test('getBoard(2026, 10) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 10);
  assert.ok(board, 'Week 10 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 10);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK10_NAMES
  );
  assert.equal(board.entries[0].name, 'Kaleb Johnson');
  assert.equal(board.entries[0].playerId, 1411);
  assert.equal(board.entries[0].bidMin, 14);
  assert.equal(board.entries[0].bidMax, 20);
  assert.equal(board.entries[17].name, 'Pierre Strong Jr.');
});

test('every Week 10 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 10);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 10 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 10);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 10 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 10);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 11 2026 Darkness Report).
const WEEK11_NAMES = [
  'Jordyn Tyson',
  'Cam Ward',
  'Xavier Hutchinson',
  "Tre' Harris",
  'Bo Nix',
  'Courtland Sutton',
  'Mark Andrews',
  'Elic Ayomanor',
  'Ryan Flournoy',
  'J.J. McCarthy',
  'Jacoby Brissett',
  'Makai Lemon',
  'Seth McGowan',
  'Kaelon Black',
  'Chig Okonkwo',
  'Michael Mayer',
  'Caleb Douglas',
  'Emari Demercado',
];

test('getBoard(2026, 11) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 11);
  assert.ok(board, 'Week 11 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 11);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK11_NAMES
  );
  assert.equal(board.entries[0].name, 'Jordyn Tyson');
  assert.equal(board.entries[0].playerId, 650);
  assert.equal(board.entries[0].bidMin, 7);
  assert.equal(board.entries[0].bidMax, 11);
  assert.equal(board.entries[17].name, 'Emari Demercado');
});

test('every Week 11 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 11);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 11 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 11);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 11 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 11);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 12 2026 Darkness Report).
const WEEK12_NAMES = [
  'Jacory Croskey-Merritt',
  'Antonio Williams',
  'Jack Bech',
  'Fernando Mendoza',
  'Deshaun Watson',
  'Justice Hill',
  'Kaleb Johnson',
  'Cam Ward',
  'Geno Smith',
  'Baker Mayfield',
  'Tai Felton',
  'Evan Engram',
  'Samaje Perine',
  'Chris Rodriguez Jr.',
  'Ted Hurst III',
  'Chimere Dike',
  'Mike Gesicki',
  'Anthony Richardson Sr.',
];

test('getBoard(2026, 12) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 12);
  assert.ok(board, 'Week 12 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 12);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK12_NAMES
  );
  assert.equal(board.entries[0].name, 'Jacory Croskey-Merritt');
  assert.equal(board.entries[0].playerId, 511);
  assert.equal(board.entries[0].bidMin, 12);
  assert.equal(board.entries[0].bidMax, 18);
  assert.equal(board.entries[17].name, 'Anthony Richardson Sr.');
});

test('every Week 12 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 12);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 12 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 12);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 12 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 12);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 13 2026 Darkness Report).
const WEEK13_NAMES = [
  'Joe Milton',
  'Malachi Fields',
  'Tyler Allgeier',
  'Cam Ward',
  'Shedeur Sanders',
  'Chris Rodriguez Jr.',
  'Will Shipley',
  'Konata Mumpfield',
  'Sam Roush',
  'Samaje Perine',
  'Sam Darnold',
  'Mac Jones',
  'Baker Mayfield',
  'Josh Cameron',
  'Jerry Jeudy',
  'Cooper Kupp',
  "Tre' Harris",
  'Greg Dulcich',
];

test('getBoard(2026, 13) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 13);
  assert.ok(board, 'Week 13 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 13);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK13_NAMES
  );
  assert.equal(board.entries[0].name, 'Joe Milton');
  assert.equal(board.entries[0].playerId, 1002);
  assert.equal(board.entries[0].bidMin, 10);
  assert.equal(board.entries[0].bidMax, 15);
  assert.equal(board.entries[17].name, 'Greg Dulcich');
});

test('every Week 13 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 13);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 13 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 13);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 13 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 13);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 14 2026 Darkness Report).
const WEEK14_NAMES = [
  'Pat Bryant',
  'Cam Ward',
  'Sione Vaki',
  'Shedeur Sanders',
  'Emanuel Wilson',
  'Audric Estime',
  'Keenan Allen',
  'Tommy DeVito',
  'Devaughn Vele',
  'Xavier Restrepo',
  'Baker Mayfield',
  'Fernando Mendoza',
  'Cade Otton',
  'DeMario Douglas',
  'Michael Mayer',
  'Justice Hill',
  'Andrei Iosivas',
  'Adonai Mitchell',
];

test('getBoard(2026, 14) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 14);
  assert.ok(board, 'Week 14 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 14);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK14_NAMES
  );
  assert.equal(board.entries[0].name, 'Pat Bryant');
  assert.equal(board.entries[0].playerId, 470);
  assert.equal(board.entries[0].bidMin, 8);
  assert.equal(board.entries[0].bidMax, 12);
  assert.equal(board.entries[17].name, 'Adonai Mitchell');
});

test('every Week 14 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 14);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 14 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 14);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 14 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 14);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 15 2026 Darkness Report).
const WEEK15_NAMES = [
  'Anthony Richardson Sr.',
  'Isiah Pacheco',
  'Raheim Sanders',
  'Sam Darnold',
  'Ted Hurst III',
  'Baker Mayfield',
  'Pat Bryant',
  'Tommy Tremble',
  'Xavier Hutchinson',
  'Cade Otton',
  'Spencer Rattler',
  'Shedeur Sanders',
  'Justin Herbert',
  'Kaytron Allen',
  'Quentin Johnston',
  'Juwan Johnson',
  'Harrison Wallace III',
  'Gunnar Helm',
];

test('getBoard(2026, 15) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 15);
  assert.ok(board, 'Week 15 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 15);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK15_NAMES
  );
  assert.equal(board.entries[0].name, 'Anthony Richardson Sr.');
  assert.equal(board.entries[0].playerId, 1502);
  assert.equal(board.entries[0].bidMin, 10);
  assert.equal(board.entries[0].bidMax, 15);
  assert.equal(board.entries[17].name, 'Gunnar Helm');
});

test('every Week 15 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 15);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 15 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 15);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 15 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 15);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 16 2026 Darkness Report).
const WEEK16_NAMES = [
  'Emanuel Wilson',
  'Fernando Mendoza',
  'Samaje Perine',
  'Marvin Harrison Jr.',
  'Anthony Richardson Sr.',
  'Tank Bigsby',
  'Harrison Wallace III',
  'Brian Robinson Jr.',
  'Audric Estime',
  'Justice Hill',
  'Juwan Johnson',
  'Tommy Tremble',
  'Elic Ayomanor',
  'Spencer Rattler',
  'Justin Herbert',
  'Jahan Dotson',
  'Gunnar Helm',
  'Tyrone Tracy Jr.',
];

test('getBoard(2026, 16) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 16);
  assert.ok(board, 'Week 16 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 16);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK16_NAMES
  );
  assert.equal(board.entries[0].name, 'Emanuel Wilson');
  assert.equal(board.entries[0].playerId, 363);
  assert.equal(board.entries[0].bidMin, 12);
  assert.equal(board.entries[0].bidMax, 18);
  assert.equal(board.entries[17].name, 'Tyrone Tracy Jr.');
});

test('every Week 16 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 16);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 16 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 16);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 16 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 16);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});

// The article's "The Full Board" table order (Week 17 2026 Darkness Report).
const WEEK17_NAMES = [
  'Audric Estime',
  'Antonio Williams',
  'Spencer Rattler',
  'Emanuel Wilson',
  'Jordyn Tyson',
  'Samaje Perine',
  'Marvin Harrison Jr.',
  'Keenan Allen',
  'Brevyn Spann-Ford',
  'Justice Hill',
  'Brian Robinson Jr.',
  'Anthony Richardson Sr.',
  'Konata Mumpfield',
  'Brenton Strange',
  'Tyrone Tracy Jr.',
  'Caleb Douglas',
  'Savion Williams',
  'Tank Bigsby',
];

test('getBoard(2026, 17) lists the 18 Darkness Report players in the column order', () => {
  const board = waiverBoards.getBoard(2026, 17);
  assert.ok(board, 'Week 17 2026 board is listed');
  assert.equal(board.season, 2026);
  assert.equal(board.week, 17);
  assert.equal(board.entries.length, 18);
  assert.deepEqual(
    board.entries.map((e) => e.name),
    WEEK17_NAMES
  );
  assert.equal(board.entries[0].name, 'Audric Estime');
  assert.equal(board.entries[0].playerId, 1357);
  assert.equal(board.entries[0].bidMin, 14);
  assert.equal(board.entries[0].bidMax, 20);
  assert.equal(board.entries[17].name, 'Tank Bigsby');
});

test('every Week 17 entry has a distinct positive integer playerId', () => {
  const { entries } = waiverBoards.getBoard(2026, 17);
  for (const e of entries) {
    assert.ok(Number.isInteger(e.playerId) && e.playerId > 0, `${e.name} playerId`);
  }
  assert.equal(new Set(entries.map((e) => e.playerId)).size, entries.length);
});

test('every Week 17 entry has an integer bid range 1..100 with bidMin <= bidMax', () => {
  const { entries } = waiverBoards.getBoard(2026, 17);
  for (const e of entries) {
    for (const bid of [e.bidMin, e.bidMax]) {
      assert.ok(Number.isInteger(bid) && bid >= 1 && bid <= 100, `${e.name} bid ${bid}`);
    }
    assert.ok(e.bidMin <= e.bidMax, `${e.name} bidMin <= bidMax`);
  }
});

test('every Week 17 entry carries a non-empty reason', () => {
  const { entries } = waiverBoards.getBoard(2026, 17);
  for (const e of entries) {
    assert.equal(typeof e.reason, 'string');
    assert.ok(e.reason.trim().length > 0, `${e.name} reason`);
  }
});
