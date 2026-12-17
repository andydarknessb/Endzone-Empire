const fs = require('fs');
const art = fs.readFileSync(__dirname + '/art.js', 'utf8');
const page = fs.readFileSync(__dirname + '/page.html', 'utf8').replace('/*ART*/', () => art);
fs.writeFileSync(__dirname + '/playoff-sprites.html', page);
const { HERO, MATE, BUCKET, TROPHY } = require('./art.js');
fs.writeFileSync(__dirname + '/frames.json', JSON.stringify({ HERO, MATE, BUCKET, TROPHY }, null, 1));
