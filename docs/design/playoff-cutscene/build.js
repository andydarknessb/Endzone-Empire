const fs = require('fs');
const art = fs.readFileSync(__dirname + '/art.js', 'utf8');
const page = fs.readFileSync(__dirname + '/page.html', 'utf8').replace('/*ART*/', () => art);
fs.writeFileSync(__dirname + '/playoff-sprites.html', page);
const { HERO, BUST, MATE, BUCKET, BUCKET_TIPPED, TROPHY, TROPHY_BIG } = require('./art.js');
fs.writeFileSync(__dirname + '/frames.json', JSON.stringify({ HERO, BUST, MATE, BUCKET, BUCKET_TIPPED, TROPHY, TROPHY_BIG }, null, 1));
