#!/usr/bin/env node
// node tools/games.js              one line per recorded battle
// node tools/games.js <file.json>  log, orders and decisions, plus a re-run from seed and orders
const fs = require('fs'), path = require('path'), M = require('../public/sim.js');
const dir = process.env.GAMES_DIR || path.join(__dirname, '../games'), load = f => JSON.parse(fs.readFileSync(f, 'utf8'));
if (!process.argv[2]) {
  const all = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f, load(path.join(dir, f))]).sort((a, b) => a[1].at < b[1].at ? -1 : 1);
  for (const [f, g] of all) console.log(f, g.at, `v${g.v}`, g.title, `plan=${g.plan}`, `lost=${g.res.lost}`, `bombers=${g.stats.bfKill}/${g.stats.bf}`, `fired=${g.stats.fired} hits=${g.stats.hits}`, `real=${g.wall}s`, g.note ? 'note: ' + g.note : '');
} else {
  const g = load(process.argv[2]), lines = [...g.log.map(l => [l[0], 'log', l[1]]), ...g.dec.map(d => [d[0], 'RED', d[1] + ' | ' + d[2]]), ...g.ord.map(o => [o[0] / 10, 'ORDER', o.slice(1).join(' ')])];
  lines.sort((a, b) => a[0] - b[0]).forEach(l => console.log(M.clock(l[0]), l[1].padEnd(5), l[2]));
  if (g.note) console.log('NOTE ', g.note);
  if (g.v !== M.VERSION) return console.log(`\nRecorded with rules v${g.v}, now v${M.VERSION}: check out the matching commit to re-run it.`);
  const G = M.newGame(g.seed), q = [...g.ord]; let n = 0;
  while (!G.over && n++ < 20000) { while (q.length && q[0][0] <= G.n) { const [, k, ...a] = q.shift(); M.act(G, k, ...a); } M.step(G, .1); }
  // Different browser engines can round sin/cos differently, so a re-run may drift; the recorded log is the truth.
  console.log('\nRe-run', JSON.stringify(M.record(G).log) === JSON.stringify(g.log) ? 'matches the recording exactly.' : 'DIFFERS from the recording; trust the log above.');
}
