#!/usr/bin/env node
// node tools/feedback.js              every comment, oldest first
// node tools/feedback.js <file.json>  one comment in full
// `game` matches the id of a battle record, once that battle is finished. Until then, seed and orders re-run it up to `tick`.
const fs = require('fs'), path = require('path');
const dir = process.env.FEEDBACK_DIR || path.join(__dirname, '../feedback'), load = f => JSON.parse(fs.readFileSync(f, 'utf8'));
if (process.argv[2]) console.log(JSON.stringify(load(process.argv[2]), null, 1));
else for (const [f, d] of fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f, load(path.join(dir, f))]).sort((a, b) => a[1].at < b[1].at ? -1 : 1)) {
  const m = d.map, where = d.point ? `map ${d.point.x},${d.point.y} near ${d.point.near.map(n => n[0]).join('/') || 'nothing'}` : `${d.element.tag} "${d.element.text.slice(0, 60)}"`;
  console.log(f, d.at, d.screen, (d.replay || d).clock || '', d.game || '', '|', where, m ? `| zoom ${m.zoom} centre ${m.center}` : '', '\n   ', d.text);
}
