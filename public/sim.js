// Convoy air-defence simulation. No DOM here. Distances in nautical miles, time in minutes.
// All state lives in one plain JSON object (G) so it can be saved, tested and replayed.
const W = 400, H = 440, END = 300;
const S = { // tuning values
  capCruise: 6.7, capDash: 8.7, capFuel: 90, dashBurn: 2, shots: 4, pk: .6, shotRange: 8, shotGap: .8,
  aewSpeed: 1.85, aewFuel: 200, aewRange: 105, turnCap: 35, turnAew: 30,
  shipHi: 140, shipLo: 28, bearSpeed: 6.3, bearRadar: 140, bearEsm: 230, esmErr: .06, bfSpeed: 9, bfRadar: 75, launchAt: 70,
  missile: 30, dartPk: .5, wolfPk: .38, chaff: .2, convoy: .25
};
const VERSION = 6; // raise when rules or tuning change
// Seeded random numbers: seed + orders reproduce a battle (state is kept in G.rs)
let rs = 1;
const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = (a = 0, b = 1) => a + rnd() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clock = t => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const pick = a => a[Math.floor(rnd() * a.length)];

function newGame(seed = Math.floor(Math.random() * 2 ** 31)) {
  rs = seed;
  const c = { x: R(90, 210), y: R(290, 360) };
  const G = {
    v: VERSION, seed, rs: seed, n: 0, ord: [], t: 0, over: false, c, way: { x: 380, y: c.y - 20 }, radar: false, radarOn: -99, aewRadar: true, deck: 0,
    ships: [{ n: 'Carrier', k: 'cv', dx: 0, dy: 0, hp: 2 }, { n: 'Area SAM destroyer', k: 'sam', dx: 0, dy: -7, hp: 1, ammo: 22 },
      { n: 'Frigate 1', k: 'pd', dx: -6, dy: 4, hp: 1 }, { n: 'Frigate 2', k: 'pd', dx: 6, dy: 4, hp: 1 }],
    neut: [0, 1, 2].map(i => ({ x: R(40 + i * 110, 120 + i * 110), y: R(170, 400), a: R(0, 6.28), seen: false })),
    fl: [], red: [], mis: [], con: {}, brg: {}, groups: [], log: [], dec: [], frames: [], nid: 1, nc: 1,
    bel: { x: 200, y: 270, err: 130, q: 0 }, ordered: false, dartNext: 0, once: {}, stats: { bf: 0, bfKill: 0, bear: 0, fired: 0, dart: 0, wolf: 0, soft: 0, hits: 0 },
    alert: 0, frameT: -9
  };
  for (let i = 0; i < 10; i++) G.ships.push({ n: 'Merchant ' + (i + 1), k: 'm', dx: (i % 5 - 2) * 3, dy: 2 + Math.floor(i / 5) * 3.5, hp: 1 });
  ['White', 'Blue', 'Gold', 'Black'].forEach(n => G.fl.push({ n, k: 'cap', st: 'deck', jets: 2, shots: S.shots, fuel: S.capFuel, x: c.x, y: c.y, ox: 0, oy: 0, tgt: 0, next: 0 }));
  ['Eye 1', 'Eye 2', 'Eye 3'].forEach(n => G.fl.push({ n, k: 'aew', st: 'deck', jets: 1, shots: 0, fuel: S.aewFuel, x: c.x, y: c.y, ox: 0, oy: 0, tgt: 0, next: 0 }));
  Object.assign(G.fl[0], { st: 'air', oy: -40, y: c.y - 40, fuel: 80 });
  Object.assign(G.fl[4], { st: 'air', oy: -25, y: c.y - 25, fuel: 180 });
  G.patience = R(130, 180); // when the raid goes without a position
  const flip = rnd() < .5;
  [0, 1].forEach(i => { const west = (i === 0) === flip;
    addRed(G, { k: 'bear', n: 'Bear ' + (i + 1), x: west ? 90 : 310, y: -10, t0: 5 + i * 15, emit: true, mode: 'search', wp: 0,
      path: (west ? [[70, 130], [90, 260], [170, 330], [60, 370], [150, 200]] : [[330, 130], [310, 260], [230, 330], [340, 370], [250, 200]]) }); });
  for (let i = 0; i < 2; i++) { const e = rnd() < .5; addRed(G, { k: 'air', n: 'Airliner', x: e ? -5 : 405, y: R(60, 260), vx: e ? 7.5 : -7.5, vy: R(-1, 1), t0: R(20 + i * 70, 70 + i * 70) }); }
  say(G, 'Convoy at sea. Ship radars silent. White flight and Eye 1 are up.');
  G.rs = rs;
  decide(G, 'Search plan', 'Intelligence puts a convoy somewhere in the southern half of the area. Two Bears will sweep it in turn, one west and one east, using radar to find ships and listening for NATO radars.', G.bel);
  return G;
}
function addRed(G, o) { o.id = G.nid++; o.alive = true; o.vx = o.vx || 0; o.vy = o.vy || 0; G.red.push(o); return o; }
function say(G, m, hot) { G.log.push({ t: G.t, m, hot: !!hot }); if (hot) G.alert++; }
function situation(G) {
  const c = G.fl.filter(f => f.k === 'cap'), up = c.filter(f => f.st === 'air' && f.mode !== 'rtb').length, tn = c.filter(f => f.st === 'turn' || f.mode === 'rtb').length;
  const eyes = G.fl.filter(f => f.k === 'aew' && f.st === 'air').length;
  return `${up} fighter pair${up === 1 ? '' : 's'} up, ${tn} returning or rearming, ${eyes} radar helicopter${eyes === 1 ? '' : 's'} up${eyes ? G.aewRadar ? ' and radiating' : ' but silent' : ''}, ship radars ${G.radar ? 'on' : 'off'}.`;
}
function decide(G, title, why, p) { G.dec.push({ t: G.t, title, why, you: situation(G), x: p.x, y: p.y }); }
function once(G, k) { if (G.once[k]) return false; return G.once[k] = true; }

// ---- Player orders
const cv = G => G.ships[0].hp > 0;
function order(G, f, x, y) {
  if (f.st === 'turn' || f.st === 'lost') return f.n + ' is not available yet.';
  f.ox = clamp(x, 5, W - 5) - G.c.x; f.oy = clamp(y, 5, H - 5) - G.c.y; f.tgt = 0; f.mode = '';
  return launch(G, f) || `${f.n} moving to station.`;
}
function attack(G, f, id) {
  if (f.k !== 'cap') return 'Helicopters are unarmed.';
  if (f.st === 'turn' || f.st === 'lost') return f.n + ' is not available yet.';
  if (f.st === 'air' && !f.shots) return f.n + ' has no missiles left.';
  const c = G.con[id]; if (!c) return 'Contact lost.';
  f.tgt = id; f.mode = ''; return launch(G, f) || `${f.n} intercepting ${c.label}.`;
}
function launch(G, f) {
  if (f.st !== 'deck') return '';
  if (!cv(G)) return 'The carrier is gone.';
  G.deck = Math.max(G.deck, G.t) + 2; f.st = 'launch'; f.next = G.deck; return `${f.n} launching.`;
}
function recall(G, f) { if (f.st === 'air') { f.mode = 'rtb'; f.tgt = 0; return f.n + ' returning.'; } if (f.st === 'launch') { f.st = 'deck'; return f.n + ' launch cancelled.'; } return f.n + ' is already aboard.'; }
const bingo = (G, f) => Math.max(0, f.fuel - dist(f, G.c) / (f.k === 'cap' ? S.capCruise : S.aewSpeed) - 7);
function setRadar(G, on) { if (G.radar === on) return; G.radar = on; G.radarOn = G.t; say(G, on ? 'Ship radars on. They can hear us.' : 'Ship radars silent.'); }

// ---- Helpers
function go(o, x, y, sp, dt) { const d = Math.hypot(x - o.x, y - o.y); if (d <= sp * dt) { o.x = x; o.y = y; return true; } o.x += (x - o.x) / d * sp * dt; o.y += (y - o.y) / d * sp * dt; return false; }
function lead(f, r, sp) { let t = 0; for (let i = 0; i < 4; i++) t = Math.min(30, Math.hypot(r.x + r.vx * t - f.x, r.y + r.vy * t - f.y) / sp); return [r.x + r.vx * t, r.y + r.vy * t]; }
function jam(G, s, r) { const j = G.red.find(q => q.k === 'jam' && q.alive && q.on); if (!j) return 1;
  let d = Math.abs(Math.atan2(j.y - s.y, j.x - s.x) - Math.atan2(r.y - s.y, r.x - s.x)); if (d > Math.PI) d = 2 * Math.PI - d; return d < .45 ? .7 : 1; }
function fix(G, p, err, q) { const b = G.bel; if (err > b.err && q <= b.q) return false;
  const a = R(0, 6.28), e = R(0, err * .8); Object.assign(b, { x: p.x + Math.cos(a) * e, y: p.y + Math.sin(a) * e, err, q: Math.max(q, b.q), t: G.t }); return true; }

// Every player action goes through act, so battles can be recorded and re-run
function act(G, kind, ...a) {
  (G.ord = G.ord || []).push([G.n || 0, kind, ...a]);
  const f = G.fl[a[0]];
  if (kind === 'move') return order(G, f, a[1], a[2]);
  if (kind === 'attack') return attack(G, f, a[1]);
  if (kind === 'recall') return recall(G, f);
  if (kind === 'radar') return setRadar(G, a[0]);
  if (kind === 'eye') { G.aewRadar = a[0]; say(G, a[0] ? 'Helicopter radars on.' : 'Helicopter radars silent.'); }
  if (kind === 'course') { G.way = { x: a[0], y: a[1] }; say(G, 'Convoy changing course.'); }
}
// Compact record of a finished battle
function record(G) {
  let last = -9; const fr = G.frames.filter(f => (f.t - last >= 2 || f.m.length) && (last = f.t, true));
  return { v: G.v || 0, seed: G.seed, ord: G.ord || [], res: G.res, stats: G.stats, plan: G.plan || '', ships: G.ships.map(s => [s.k, s.hp, s.ammo || 0]), wall: Math.round(G.wall || 0),
    log: G.log.map(l => [r1(l.t), l.m]), dec: G.dec.map(d => [r1(d.t), d.title, d.you]), frames: fr.map(f => [f.t, f.c, f.rad ? 1 : 0, f.b, f.r, f.f, f.m.length]) };
}
function step(G, dt) {
  if (G.over) return;
  rs = G.rs ?? Math.floor(Math.random() * 2 ** 31); G.n = (G.n || 0) + 1;
  advance(G, dt); G.rs = rs;
}
function advance(G, dt) {
  G.t += dt; const t = G.t, C = G.c;
  go(C, G.way.x, G.way.y, S.convoy, dt);
  for (const n of G.neut) { n.x += Math.cos(n.a) * .15 * dt; n.y += Math.sin(n.a) * .15 * dt; }
  G.bel.err = Math.min(130, G.bel.err + .25 * dt);
  flights(G, dt); bears(G, dt); raid(G, dt); sensors(G); missiles(G, dt);
  for (const r of G.red) if (r.alive && r.k === 'air' && t > r.t0) { r.x += r.vx * dt; r.y += r.vy * dt; if (r.x < -10 || r.x > W + 10) r.gone = true; }
  const gap = G.mis.length ? .1 : .5;
  if (t - G.frameT >= gap - 1e-6) { G.frameT = t; frame(G); }
  const busy = G.groups.some(g => !g.done) || G.mis.length;
  if (G.ordered && !busy) G.doneAt = G.doneAt || t;
  if ((G.doneAt && t > G.doneAt + 2) || (t >= END && !busy) || !G.ships.some(s => s.k === 'm' && s.hp > 0)) finish(G);
}
const r1 = v => Math.round(v * 10) / 10;
function frame(G) {
  G.frames.push({ t: r1(G.t * 10) / 10, c: [r1(G.c.x), r1(G.c.y)], rad: G.radar, b: [r1(G.bel.x), r1(G.bel.y), r1(G.bel.err), G.bel.q],
    r: G.red.filter(r => live(G, r) && r.k !== 'air').map(r => [r.k, r1(r.x), r1(r.y), r.loaded ? 1 : 0, r.k === 'bf' && r.emit ? r.g : 0, r.brg && G.t - r.brg.t < 15 ? [Math.round(r.brg.a * 100) / 100, r1(r.brg.x), r1(r.brg.y)] : 0]) /* last two: group while its radar is on, bearing to a NATO radar and where it was taken */,
    f: G.fl.filter(f => f.st === 'air').map(f => [f.k, r1(f.x), r1(f.y)]), m: G.mis.map(m => [r1(m.x), r1(m.y)]), s: G.ships.filter(s => s.hp > 0).length });
}
const live = (G, r) => r.alive && !r.gone && G.t > (r.t0 || 0);

function flights(G, dt) {
  const t = G.t, C = G.c;
  for (const f of G.fl) {
    if (f.st === 'deck' || f.st === 'launch' || f.st === 'turn') { f.x = C.x; f.y = C.y; if (!cv(G)) { f.st = 'lost'; continue; } }
    if (f.st === 'launch' && t >= f.next) { f.st = 'air'; f.next = 0; say(G, f.n + ' airborne.'); }
    if (f.st === 'turn' && t >= f.next) { f.st = 'deck'; f.fuel = f.k === 'cap' ? S.capFuel : S.aewFuel; f.shots = f.k === 'cap' ? S.shots : 0; say(G, f.n + ' ready on deck.'); }
    if (f.st !== 'air') continue;
    const cap = f.k === 'cap', sp = cap ? S.capCruise : S.aewSpeed; let burn = 1;
    const home = dist(f, C);
    if (f.mode !== 'rtb' && f.fuel < home / sp + 7) { f.mode = 'rtb'; f.tgt = 0; say(G, f.n + ' low on fuel, returning.'); }
    if (cap && !f.shots && f.mode !== 'rtb') { f.mode = 'rtb'; f.tgt = 0; say(G, f.n + ' out of missiles, returning.'); }
    if (cap && f.mode !== 'rtb' && !f.tgt) { // CAP commits by itself on nearby hostiles
      let best = 45, id = 0;
      for (const r of G.red) { const c = G.con[r.id]; if (c && c.id === 'hostile' && t - c.t < 2 && live(G, r) && r.k !== 'jam') { const d = dist(f, r) + (r.k === 'bf' && !r.loaded ? 15 : 0) + G.fl.filter(o => o.tgt === r.id).length * 12; if (d < best) { best = d; id = r.id; } } }
      if (id) f.tgt = id;
    }
    if (f.tgt) {
      const r = G.red.find(q => q.id === f.tgt), c = G.con[f.tgt];
      if (!r || !live(G, r) || !c || c.id === 'neutral' || t - c.t > 5) f.tgt = 0;
      else {
        const seen = t - c.t < 1, p = seen ? lead(f, r, S.capDash) : [c.x, c.y]; go(f, p[0], p[1], S.capDash, dt); burn = S.dashBurn;
        if (dist(f, r) < S.shotRange && c.id === 'hostile' && t >= f.next && f.shots) {
          f.shots--; f.next = t + S.shotGap;
          if (rnd() < S.pk) { kill(G, r, f); f.tgt = 0; } else say(G, `${f.n} missed ${c.label}.`);
        }
      }
    } else if (f.mode === 'rtb') {
      if (go(f, C.x, C.y, sp, dt) && cv(G)) { G.deck = Math.max(G.deck, t) + 2; const slow = G.ships[0].hp < 2 ? 2 : 1; f.st = 'turn'; f.mode = ''; f.next = G.deck + (cap ? S.turnCap : S.turnAew) * slow; say(G, f.n + ' aboard, turning around.'); }
    } else go(f, C.x + f.ox, C.y + f.oy, sp, dt);
    f.fuel -= dt * burn;
    if (f.fuel <= 0 && f.st === 'air') { f.st = 'lost'; say(G, f.n + ' ditched, out of fuel.', true); }
  }
}
function kill(G, r, f) {
  r.alive = false; const c = G.con[r.id]; say(G, `${f.n}: splash one ${r.k === 'bf' ? 'Backfire' : r.k === 'bear' ? 'Bear' : 'jammer'}.`, r.k === 'bear'); if (c) delete G.con[r.id]; delete G.brg[r.id];
  if (r.k === 'bf') { G.stats.bfKill++; if (r.loaded) G.stats.early = (G.stats.early || 0) + 1; }
  if (r.k === 'bear') { G.stats.bear++;
    const was = G.bel.q, better = G.bel.err > 55; if (better) fix(G, r, 55, 1);
    const o = G.red.find(q => q.k === 'bear' && live(G, q) && q.mode === 'search'); if (o && better) { o.path.splice(o.wp, 0, ...around(G.bel)); }
    decide(G, r.n + ' stops reporting', (was === 2 ? 'The convoy had already been located, so the raid keeps the last position, which gets staler every minute.' : G.contact ? 'It had already reported a large group of ships on radar, though nobody has identified it. Losing an aircraft there makes a convoy more likely.' : 'No convoy position was sent, but losing an aircraft to fighters says a carrier is close. The search centres on where it was lost.') + (o && better ? ' ' + o.n + ' is redirected there.' : ''), r); }
}

// Search pattern around a hint, instead of a single look at one point
const around = b => { const a = R(0, 6.28), d = Math.min(70, b.err); return [[b.x, b.y], ...[0, 1, 2].map(i => [clamp(b.x + Math.cos(a + i * 2.1) * d, 20, W - 20), clamp(b.y + Math.sin(a + i * 2.1) * d, 40, H - 20)])]; };
// A radar heard gives one Bear a direction only. Two bearings on the same radar, at a good angle, cross at a position
function hear(G, r, { id, p }) {
  const t = G.t, ship = id === 'ship', a = Math.atan2(p.y - r.y, p.x - r.x) + R(-S.esmErr, S.esmErr);
  r.brg = { id, a, t, x: r.x, y: r.y };
  const o = G.red.find(q => q.k === 'bear' && q !== r && live(G, q) && q.brg && q.brg.id === id && t - q.brg.t < 15), s = o ? Math.abs(Math.sin(a - o.brg.a)) : 0;
  if (s > .35) {
    const err = clamp(S.esmErr * Math.max(dist(r, p), dist(o, p)) / s, 10, 60), had = G.bel.q;
    if (ship) {
      if (fix(G, p, err, 2)) for (const q of [r, o]) if (q.mode === 'search') q.mode = 'shadow';
      if (had < 2) decide(G, 'Bearings cross on warship radar', `${o.n} and ${r.n} both hear a naval air-search radar. Their bearings cross, which gives a position to within about ${Math.round(err)} miles. Merchant ships do not carry that radar. This is the convoy.`, G.bel);
    } else if (had < 2 && G.bel.err > 50 && fix(G, p, Math.max(45, err), 1)) {
      for (const q of [r, o]) { q.hunt = null; if (q.mode === 'search') q.path.splice(q.wp, 0, ...around(G.bel)); }
      decide(G, 'Bearings cross on a helicopter', `${o.n} and ${r.n} both hear the same airborne radar, and their bearings cross. A carrier should be somewhere near the helicopter, so both search around it.`, G.bel);
    }
    frame(G); // so the replay shows both bearings at this moment
    return;
  }
  r.hunt = { x: clamp(r.x + Math.cos(a) * 200, 20, W - 20), y: clamp(r.y + Math.sin(a) * 200, 40, H - 20), t };
  if (once(G, 'esm' + ship)) decide(G, ship ? 'Warship radar heard' : 'Helicopter radar heard', `${r.n} hears ${ship ? 'a naval air-search radar' : 'an airborne early-warning radar'}. One aircraft gets only a direction, not a distance, so it flies down the bearing with its own radar on. A second Bear hearing the same radar from another angle would give a position.`, r);
}
function bears(G, dt) {
  const t = G.t, C = G.c;
  if (G.stats.bear && !G.ordered && t < 150 && once(G, 'third')) {
    const b = G.bel; addRed(G, { k: 'bear', n: 'Bear 3', x: clamp(b.x + R(-80, 80), 20, W - 20), y: -10, t0: t + 12, emit: true, mode: 'search', wp: 0, path: around(b) });
    decide(G, 'Third Bear sent', 'One search aircraft is down and the convoy is still not pinned. The reserve Bear takes over, heading for the best guess so far.', b);
  }
  for (const r of G.red) {
    if (r.k !== 'bear' || !live(G, r)) continue;
    const ox = r.x, oy = r.y;
    if (t > END - 20 || G.doneAt) { r.mode = 'home'; }
    // Run from an attacking fighter
    const chase = G.fl.find(f => f.st === 'air' && f.tgt === r.id && dist(f, r) < 45);
    if (chase && r.mode !== 'home') {
      if (!r.ran) { r.ran = true; decide(G, r.n + ' runs from fighters', 'Its warning receiver hears a fighter radar. A Bear cannot outrun a fighter, but every minute of chase burns the fighter\u2019s fuel and pulls it away from the convoy.', r); }
      const a = Math.atan2(r.y - chase.y, r.x - chase.x); go(r, r.x + Math.cos(a) * 50, r.y + Math.sin(a) * 50, S.bearSpeed, dt); r.x = clamp(r.x, 0, W); r.y = clamp(r.y, 0, H);
    }
    const run = chase && r.mode !== 'home';
    // Listening for NATO radars: ships first, else the nearest helicopter
    let src = G.radar && dist(r, C) < S.bearEsm ? { id: 'ship', p: C } : null;
    if (!src && G.aewRadar) for (const f of G.fl) if (f.k === 'aew' && f.st === 'air' && dist(f, r) < S.bearEsm && (!src || dist(f, r) < dist(src.p, r))) src = { id: f.n, p: f };
    if (src && !(r.brg && t - r.brg.t < 6) && rnd() < (src.id === 'ship' ? .25 : .08) * dt) hear(G, r, src);
    // Own radar
    const dC = dist(r, C);
    // A radar contact is a position, even before anyone knows what it is
    if (dC < S.bearRadar && G.bel.q < 2 && G.bel.err > 20 && fix(G, C, 15, 1)) G.contact = true;
    if (run) { if (dC < S.bearRadar && r.mode === 'shadow') fix(G, C, 7, 2); r.vx = (r.x - ox) / dt; r.vy = (r.y - oy) / dt; continue; }
    if (r.mode === 'search') {
      if (dC < S.bearRadar) { r.mode = 'look'; r.at = 'c'; decide(G, r.n + ': group of ships on radar', 'A large surface contact. The position goes out by data link at once, but radar alone cannot tell a convoy from other traffic. The Bear closes in to identify, which takes it nearer to any fighters.', C); }
      else { const i = G.neut.findIndex(n => !n.seen && dist(n, r) < S.bearRadar * .7); if (i >= 0) { r.mode = 'look'; r.at = i; decide(G, r.n + ' investigates a contact', 'A surface contact of unknown type. Time spent checking it is time not spent searching.', G.neut[i]); } }
    }
    if (r.mode === 'look') {
      const p = r.at === 'c' ? C : G.neut[r.at];
      go(r, p.x, p.y, S.bearSpeed, dt);
      if (r.at === 'c') { if (dC < 45) { fix(G, C, 6, 2); r.mode = 'shadow'; decide(G, r.n + ' identifies the convoy', 'Carrier, escorts and merchants confirmed. Position is now good enough for a strike. The Bear backs off to trail at long range and keep the position fresh.', C); } }
      else if (dist(r, p) < 20 || p.seen) { if (!p.seen) decide(G, 'Neutral shipping, search resumes', 'The contact was harmless traffic. ' + r.n + ' goes back to its search track.', p); p.seen = true; r.mode = 'search'; }
    } else if (r.mode === 'shadow') {
      const want = 82, p = G.bel, d = dist(r, p) || 1, a = Math.atan2(r.y - p.y, r.x - p.x) + .08; go(r, p.x + Math.cos(a) * want, p.y + Math.sin(a) * want, S.bearSpeed, dt);
      r.x = clamp(r.x, 5, W - 5); r.y = clamp(r.y, 5, H - 5);
      if (dC < S.bearRadar) fix(G, C, 7, 2); else if (d < want + 5 && G.bel.err > 60) r.mode = 'search';
    } else if (r.mode === 'home') { if (go(r, r.x, -12, S.bearSpeed, dt)) r.gone = true; }
    else if (r.hunt) { if (go(r, r.hunt.x, r.hunt.y, S.bearSpeed, dt) || t - r.hunt.t > 25) r.hunt = null; }
    else { const w = r.path[r.wp % r.path.length]; if (go(r, w[0], w[1], S.bearSpeed, dt)) r.wp++; }
    r.vx = (r.x - ox) / dt; r.vy = (r.y - oy) / dt;
  }
}

function orderRaid(G, blind, chance) {
  G.ordered = true; const b = G.bel, plan = pick(['mass', 'pincer', 'waves']), side = rnd() < .5;
  const N = { x: clamp(b.x + R(-60, 60), 20, 380), y: -10 }, F = { x: side ? -10 : W + 10, y: clamp(b.y - R(90, 170), 10, 250) };
  const mk = (n, p, at, name, j) => {
    const g = { id: G.groups.length + 1, name, n0: n, at, state: 'in', x: p.x, y: p.y }; G.groups.push(g); G.stats.bf += n;
    for (let i = 0; i < n; i++) addRed(G, { k: 'bf', g: g.id, x: p.x + R(-8, 8), y: p.y + R(-8, 8), off: (i - (n - 1) / 2) * 3.5, t0: at, loaded: true, sp: S.bfSpeed });
    if (j) addRed(G, { k: 'jam', g: g.id, x: p.x, y: p.y, t0: at, on: false });
  };
  const t = G.t + (chance ? 10 : 25), dN = dist(N, b), dF = dist(F, b);
  const T = { mass: 'All 12 Backfires go together from one direction with a jammer, to swamp the defence in a single blow.', pincer: 'Six Backfires from the north and six from the flank, timed to arrive together, so the fighters cannot meet both.', waves: 'Five Backfires first to draw the fighters and empty their missiles. Seven more follow about 40 minutes later, while the fighters should be rearming.' };
  if (plan === 'mass') mk(12, N, t, 'Main raid', 1);
  if (plan === 'pincer') { const d = (dN - dF) / S.bfSpeed; mk(6, N, t + Math.max(0, -d), 'North group', 1); mk(6, F, t + Math.max(0, d), 'Flank group'); }
  if (plan === 'waves') { mk(5, F, t, 'First wave'); mk(7, N, t + 40, 'Second wave', 1); }
  G.plan = plan;
  decide(G, blind ? G.contact ? 'Raid ordered on a radar contact' : 'Raid ordered on a guess' : 'Raid ordered', (chance ? 'Whoever shot down the Bear has used fuel and missiles, so the bombers waiting in the air are sent now, on the best estimate, to arrive while fighters are rearming. ' : blind && G.contact ? 'Nobody has identified the convoy, but a Bear had a large group of ships on radar, so the bombers go there. ' : blind ? 'No firm position, but the convoy is about to slip away, so the bombers go to the best estimate and will search with their own radar. ' : `Position known to within about ${Math.round(b.err)} miles. `) + T[plan], b);
}
function raid(G, dt) {
  const t = G.t, C = G.c, b = G.bel;
  if (!G.ordered) {
    const known = b.q === 2 && b.err < 30;
    // Each lost Bear may bring the raid forward, so it does not come on a fixed clock
    if (G.stats.bear > (G.counted || 0)) { G.counted = G.stats.bear; if (!G.strikeAt && rnd() < .7) G.strikeAt = Math.max(55, t + R(5, 40)); }
    if ((known && t > 55) || t > G.patience || t > G.strikeAt) orderRaid(G, !(b.q === 2 && b.err < 45), !known && t > G.strikeAt);
  }
  for (const g of G.groups) {
    if (g.done || t < g.at) continue;
    const m = G.red.filter(r => r.k === 'bf' && r.g === g.id && r.alive && !r.gone), j = G.red.find(r => r.k === 'jam' && r.g === g.id && r.alive && !r.gone);
    if (!m.length) { g.done = true; if (j) j.home = true; if (g.state === 'in') decide(G, g.name + ' destroyed', 'Every bomber in the group was shot down before launching. No missiles were fired.', g); }
    else { g.x = m.reduce((s, r) => s + r.x, 0) / m.length; g.y = m.reduce((s, r) => s + r.y, 0) / m.length; }
    if (g.state === 'in' && m.length) {
      const aim = g.leg || b, d = dist(g, aim), dc = dist(g, C);
      if (d < 120 && !g.emit) { g.emit = true; m.forEach(r => r.emit = true); decide(G, g.name + ' turns radars on', 'They need their own radar to lock onto ships before firing. It also tells the convoy they are here.', g); say(G, 'Bomber radars detected!', true); }
      if (g.emit && dc < S.bfRadar) { if (b.q < 2 || b.err > 10) fix(G, C, 5, 2); b.err = Math.min(b.err, 5); g.leg = null; }
      if (g.n0 - m.length >= g.n0 * .6 && !g.brave) { g.state = 'out'; decide(G, g.name + ' aborts', `${g.n0 - m.length} of ${g.n0} bombers lost before reaching launch range. The survivors turn back rather than be destroyed for nothing.`, g); say(G, 'Bombers are turning away!', true); }
      else if (g.n0 > m.length && !g.press) { g.press = true; decide(G, g.name + ' presses on', 'Fighters have started killing bombers, but losses are still acceptable. Backfires are fast enough to run past fighters that have to turn and chase.', g); }
      if (g.state === 'in' && g.emit && dc < S.launchAt) {
        g.state = 'out'; const track = G.red.some(r => r.k === 'bear' && live(G, r) && r.mode === 'shadow' && dist(r, C) < 120);
        m.forEach(r => { r.loaded = false; r.emit = false; G.stats.fired++; G.mis.push({ x: r.x, y: r.y, s: target(G, track), wolf: [], late: R(0, .5) }); });
        decide(G, `${g.name} launches ${m.length} missile${m.length === 1 ? '' : 's'}`, `Fired from ${Math.round(dc)} miles. ` + (track ? 'A Bear is still watching the convoy, so more missiles can be aimed at the carrier.' : 'With no Bear watching, the bombers cannot tell the carrier from the merchants, so the missiles spread across the formation.'), g);
        say(G, `VAMPIRE! ${m.length} missile${m.length === 1 ? '' : 's'} inbound at the convoy.${G.radar ? '' : ' Turn ship radar on now so the SAMs are ready.'}`, true);
      } else if (g.state === 'in' && d < 8) {
        if (!g.legs) { g.legs = 1; const a = R(0, 6.28); g.leg = { x: clamp(g.x + Math.cos(a) * 80, 40, W - 40), y: clamp(g.y + Math.sin(a) * 80, 60, H - 40) }; decide(G, g.name + ' finds empty sea', 'Nothing at the expected position. They have fuel for one more search leg and pick a direction.', g); }
        else { g.state = 'out'; decide(G, g.name + ' gives up', 'Still nothing, and fuel is running low. The bombers go home with their missiles.', g); }
      }
    }
    for (const r of m) { const ox = r.x, oy = r.y;
      if (g.state === 'in') { const aim = g.leg || b, a = Math.atan2(aim.y - g.y, aim.x - g.x) + Math.PI / 2, near = Math.min(1, dist(g, aim) / 30); go(r, aim.x + Math.cos(a) * r.off * near, aim.y + Math.sin(a) * r.off * near, S.bfSpeed, dt); }
      else { r.emit = false; if (go(r, clamp(r.x + (r.off || 0), 0, W), -15, 10, dt)) r.gone = true; }
      r.vx = (r.x - ox) / dt; r.vy = (r.y - oy) / dt; }
    if (j) { const ox = j.x, oy = j.y; if (g.state === 'in') { if (dist(j, b) > 125) go(j, b.x, b.y, S.bfSpeed, dt); if (!j.on && dist(j, b) < 230) { j.on = true; decide(G, 'Jammer starts', 'It hides the bombers in its direction by cutting NATO radar range there. The cost is that everyone now knows something is coming.', j); say(G, 'Heavy jamming!', true); } } else { j.on = false; if (go(j, j.x, -15, 9, dt)) j.gone = true; } j.vx = (j.x - ox) / dt; j.vy = (j.y - oy) / dt; }
    if (g.state === 'out' && !m.length) g.done = true;
    if (g.state === 'out' && g.y < G.c.y - 200) g.done = true;
  }
}
function target(G, track) { const a = []; G.ships.forEach((s, i) => { if (s.hp > 0) for (let k = 0; k < (s.k === 'cv' ? (track ? 6 : 2) : 1); k++) a.push(i); }); return pick(a); }

function sensors(G) {
  const t = G.t, C = G.c, radarShip = G.ships.some(s => s.hp > 0 && s.k !== 'm');
  for (const r of G.red) {
    if (!live(G, r)) { if (G.con[r.id]) delete G.con[r.id]; delete G.brg[r.id]; continue; }
    const hi = r.k !== 'bf'; let near = 999, det = false, eye = 999;
    if (G.radar && radarShip && dist(r, C) < (hi ? S.shipHi : S.shipLo) * jam(G, C, r)) det = true;
    for (const f of G.fl) if (f.st === 'air') { const d = dist(f, r);
      if (f.k === 'cap') { near = Math.min(near, d); if (d < 25) det = true; } else if (G.aewRadar && d < S.aewRange * jam(G, f, r)) { det = true; eye = Math.min(eye, d); } }
    let c = G.con[r.id];
    if (det) {
      if (!c) { c = G.con[r.id] = { label: 'Track ' + (G.nc++), t0: t, id: '' }; if (r.k === 'air' || r.k === 'bear') say(G, `New contact, ${c.label}. Unidentified.`, true); }
      c.x = r.x; c.y = r.y; c.vx = r.vx; c.vy = r.vy; c.t = t;
      if (!c.id) {
        if (r.k === 'air' && near < 25) { c.id = 'neutral'; say(G, c.label + ' is a neutral airliner.'); }
        if (r.k !== 'air' && (near < 25 || (r.k === 'bf' && t - c.t0 > 1) || (r.k === 'jam' && r.on) || t - c.t0 > 8)) { c.id = 'hostile'; c.type = { bf: 'Backfire', bear: 'Bear', jam: 'Jammer' }[r.k];
          if (r.k === 'bf') { if (once(G, 'raid' + r.g)) say(G, 'RAID! Bombers inbound, low and fast.', true); } else say(G, `${c.label} is a hostile ${c.type}.`, true); }
      }
      delete G.brg[r.id];
    } else {
      if (c && t - c.t > 10) delete G.con[r.id];
      if ((r.emit || r.on) && dist(r, C) < 260 && !(c && t - c.t < 1)) { const q = G.brg[r.id]; if (!q || t - q.t > 3) G.brg[r.id] = { a: Math.atan2(r.y - C.y, r.x - C.x) + R(-.07, .07), t, n: r.k === 'bear' ? 'Search radar' : r.k === 'jam' ? 'Jamming' : 'Bomber radar' }; if (!q && r.k === 'bear') say(G, 'Hostile search radar heard. Bearing only.', true); }
      else delete G.brg[r.id];
    }
  }
}

function missiles(G, dt) {
  if (!G.mis.length) return;
  const t = G.t, C = G.c;
  if (!G.radar && G.mis.some(m => dist(m, C) < 35)) { G.radar = true; G.radarOn = t; say(G, 'Escorts switch radars on late, under attack.'); }
  const late = t - G.radarOn < 2, A = G.atk = G.atk || { n: G.mis.length, s: { ...G.stats } };
  const boom = (m, n) => { G.fx = (G.fx || []).filter(f => t - f.t < 1); G.fx.push({ x: m.x, y: m.y, t, n }); };
  for (const m of G.mis) {
    if (m.late > 0) { m.late -= dt; continue; }
    if (!(G.ships[m.s].hp > 0)) { const s = target(G, false); if (s === undefined) { m.dead = 1; continue; } m.s = s; }
    const s = G.ships[m.s], p = { x: C.x + s.dx, y: C.y + s.dy }, hit = go(m, p.x, p.y, S.missile, dt), d = dist(m, p);
    const sam = G.ships.find(q => q.k === 'sam' && q.hp > 0 && q.ammo > 1);
    if (sam && !m.dart && d < 32 && t >= G.dartNext) { m.dart = 1; sam.ammo -= 2; G.dartNext = t + (late ? .6 : .3); if (rnd() < S.dartPk) { m.dead = 1; G.stats.dart++; boom(m, 'SAM'); continue; } }
    if (d < 6) for (const w of G.ships) if (w.k === 'pd' && w.hp > 0 && !m.wolf.includes(w.n) && t >= (w.next || 0)) { m.wolf.push(w.n); w.next = t + .15; if (rnd() < S.wolfPk) { m.dead = 1; G.stats.wolf++; boom(m, 'Point defence'); break; } }
    if (m.dead || !hit) continue;
    m.dead = 1;
    if (rnd() < S.chaff) { G.stats.soft++; boom(m, 'Decoyed'); continue; }
    s.hp--; G.stats.hits++; boom(m, 'Hit'); say(G, s.hp > 0 ? s.n + ' hit! Deck work now takes twice as long.' : s.n + ' sunk.', true);
  }
  G.mis = G.mis.filter(m => !m.dead);
  if (!G.mis.length) { const q = k => G.stats[k] - A.s[k]; say(G, `Attack over: ${q('dart')} stopped by the SAM destroyer, ${q('wolf')} by frigates, ${q('soft')} decoyed, ${q('hits')} hit.`, true); G.atk = null; }
}
function finish(G) {
  G.over = true; frame(G); const lost = G.ships.filter(s => s.k === 'm' && s.hp <= 0).length, c = G.ships[0].hp;
  G.res = { lost, title: lost === 0 && c === 2 ? 'Convoy untouched' : lost <= 2 && c > 0 ? 'Convoy gets through' : lost <= 4 && c > 0 ? 'Through, at a price' : 'Convoy mauled' };
  decide(G, 'Raid over', `${G.stats.bfKill} of ${G.stats.bf} bombers lost, ${G.stats.fired} missiles fired, ${G.stats.hits} hit${G.stats.hits === 1 ? '' : 's'}.`, G.c);
}
if (typeof module !== 'undefined') module.exports = { VERSION, act, record, newGame, step, order, attack, setRadar, recall, S, clock };
