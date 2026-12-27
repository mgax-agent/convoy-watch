// Scripted defenders, 300 battles each: node tools/balance.js
const M=require('../public/sim.js');
function run(bot){const G=M.newGame();let i=0;while(!G.over&&i++<8000){if(i%10==0)bot(G);M.step(G,.1)}return G}
const ang=(G)=>{};
const bots={
 passive:()=>{},
 loud:G=>{M.setRadar(G,true);active(G)},
 active:G=>active(G)};
function active(G){const cap=G.fl.filter(f=>f.k=='cap'),e=G.fl.filter(f=>f.k=='aew');
 if(!e.some(f=>f.st=='air'&&f.mode!='rtb'||f.st=='launch')){const f=e.find(f=>f.st=='deck');f&&M.order(G,f,G.c.x,G.c.y-50)}
 if(!G.u){G.u=1;M.order(G,e[0],G.c.x,G.c.y-50)}
 if(cap.filter(f=>f.st=='air'&&f.mode!='rtb'||f.st=='launch').length<1){const f=cap.find(f=>f.st=='deck');f&&M.order(G,f,G.c.x,G.c.y-60)}
 for(const id in G.con){const c=G.con[id];if(c.id=='neutral')continue;const n=c.type=='Backfire'?4:1;const on=cap.filter(f=>f.tgt).length;if(on<n){const f=cap.filter(f=>!f.tgt&&(f.st=='deck'||f.st=='air'&&f.shots&&f.mode!='rtb')).sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y))[0];f&&M.attack(G,f,+id)}}}
for(const b in bots){let r=[];for(let i=0;i<300;i++)r.push(run(bots[b]));const a=f=>(r.reduce((s,g)=>s+f(g),0)/r.length).toFixed(2);
const h={};r.forEach(g=>{const k=g.res?g.res.title:'NONE';h[k]=(h[k]||0)+1});
console.log(b,{t:a(g=>g.t),lost:a(g=>g.res.lost),cv:a(g=>g.ships[0].hp),kill:a(g=>g.stats.bfKill),fired:a(g=>g.stats.fired),hits:a(g=>g.stats.hits),bear:a(g=>g.stats.bear),dec:a(g=>g.dec.length),found:a(g=>g.dec.find(d=>/Raid ordered/.test(d.title))?.t||0),size:JSON.stringify(r[0]).length},h);
if(b=='active')r[0].dec.concat(r[1].dec).forEach(d=>console.log(M.clock(d.t),d.title))}
