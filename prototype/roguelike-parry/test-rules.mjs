/*
 * Runs the rules from index.html without a browser.
 *   node test-rules.mjs                 timing, frame rates and every upgrade
 *   node test-rules.mjs players         also simulated players, 12 runs each
 *   node test-rules.mjs players 40 mid  more runs, one kind of player
 * The simulated players are for spotting balance problems, not for deciding
 * what is fun: they never get confused and never read a card.
 */
import fs from 'node:fs'; import assert from 'node:assert/strict'; import vm from 'node:vm';
const src = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
vm.runInThisContext(src);
const C = globalThis.RogueParry, cfg = () => ({ ...C.DEFAULTS });

// One goblin swing, pressed at a given offset from the blow, at several frame rates.
function swing(offset, frame) {
  const ev = [], g = C.createGame(cfg(), { seed: 3, onEvent: (n, d) => ev.push([n, d]) }), s = g.state;
  g.start(); let t = 0;
  const near = () => s.foes.find(e => e.mode === 'wind');
  while (!near()) g.advance(t += frame);
  const at = near().at; 
  let pressed = offset === null;
  while (t < at + 500) { if (!pressed && at + offset <= t + frame) { g.press(at + offset); pressed = true; } g.advance(t += frame); }
  const p = ev.find(e => e[0] === 'parry'), h = ev.find(e => e[0] === 'hit');
  return p ? (p[1].perfect ? 'perfect' : 'block') : h ? 'hit' : 'nothing';
}
for (const frame of [4, 7, 17, 50]) for (const [o, want] of [[-460, 'hit'], [-250, 'block'], [-60, 'perfect'], [80, 'block'], [200, 'hit'], [null, 'hit']])
  assert.equal(swing(o, frame), want, `offset ${o} at ${frame} ms frames`);
console.log('ok timing: early, block, perfect, late and no press agree at 20 to 250 fps');

// A whole run is identical at different frame rates.
function run(o, reward = 'strong', seed = 1, frame = 16, size = {}) {
  const ev = {}, c = Object.assign(cfg(), o.cfg);
  const g = C.createGame(c, { seed, reward, ...size, onEvent: (n, d) => { ev[n] = (ev[n] || 0) + 1; if (n === 'banked') ev.b = (ev.b || 0) + 1; } });
  const b = C.createBot(g, { ...o, seed }); g.start(o.wave, o.levels); let t = 0;
  while (['playing', 'draft'].includes(g.state.mode) && t < 9e5) { b.step(t); if (g.state.mode === 'playing') t += frame; }
  return { ...g.summary(), ev, mode: g.state.mode };
}
const norm = (m, sd) => r => m + sd * Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.283 * r());
const easy = C.EASY;
const good = { early: norm(50, 45), skip: 0.03 }, mid = { early: norm(110, 90), skip: 0.1 }, weak = { early: norm(150, 130), skip: 0.22 };
assert.deepEqual(run(good, 'strong', 5, 4), run(good, 'strong', 5, 40)); console.log('ok a whole run is the same at 25 and 250 fps');

// Every upgrade at level 3 can be played without an error.
for (const k of Object.keys(C.UPGRADES)) {
  const g = C.createGame(cfg(), { seed: 9 }); g.state.level[k] = 3; g.state.costs[k] = 3; const b = C.createBot(g, { ...good, seed: 2 }); g.start(); let t = 0;
  while (['playing', 'draft'].includes(g.state.mode) && t < 9e5) { b.step(t); t += 16; }
  assert.ok(['won', 'over'].includes(g.state.mode), k + ' run ends');
}
// Who gets the bounce: walking first, then the mouse, then the sender.
{
  const g = C.createGame(cfg(), { seed: 1 }), s = g.state; g.start();
  s.foes = [[200, 300], [800, 300], [480, 60]].map(([x, y], i) => ({ id: i + 1, kind: 'archer', x, y, r: 18, mode: 'walk', hp: 1 }));
  Object.assign(s.frog, { x: 480, y: 300 }); const [left, right, up] = s.foes;
  assert.equal(g.aimAt(left), left, 'standing still: the sender');
  g.pointAt({ x: 700, y: 310 }); assert.equal(g.aimAt(left), right, 'mouse aims');
  g.move(0, -1); assert.equal(g.aimAt(left), up, 'walking beats the mouse');
  g.move(0, 0); g.pointAt({ x: 480, y: 540 }); assert.equal(g.aimAt(left), left, 'nobody that way: the sender');
  g.pointAt({ x: 485, y: 305 }); assert.equal(g.aimAt(up), up, 'pointing at Frog is not aiming');
}
console.log('ok bounces go where you walk, then where you point, then back to the sender');

// Everything stacks with everything: all at the top level, and every pair.
const ks = Object.keys(C.UPGRADES); let most = 0;
for (const set of [ks, ...ks.flatMap((a, i) => ks.slice(i + 1).map(b => [a, b]))]) {
  const g = C.createGame({ ...cfg(), hearts: 12 }, { seed: 4 }); set.forEach(k => { g.state.level[k] = 5; g.state.costs[k] = 2; }); const b = C.createBot(g, { ...good, seed: 2 }); g.start(); let t = 0;
  while (['playing', 'draft'].includes(g.state.mode) && t < 9e5) { b.step(t); most = Math.max(most, g.state.shots.length); t += 16; }
  assert.ok(['won', 'over'].includes(g.state.mode), set + ' run ends');
}
console.log('ok every upgrade, every pair and all eight together play to an end; most shots at once', most);

function randomBuild(n, seed) { const r = C.makeRng(seed + 50), k = Object.keys(C.UPGRADES), l = {}; while (n > 0) { const x = k[Math.floor(r() * 8)]; if ((l[x] || 0) < 5) { l[x] = (l[x] || 0) + 1; n--; } } return l; }
if (process.argv[2] === 'players') {
const table = [], N = +process.argv[3] || 12;
const only = process.argv[4];   // one player type, so types can run side by side
for (const [name, o] of Object.entries({ good, mid, weak, 'mid easy': { ...mid, cfg: easy }, 'weak easy': { ...weak, cfg: easy }, 'mid, stands still': { ...mid, still: true }, ...Object.fromEntries([0, 4, 8, 12, 16].map(n => ['moon +' + n, { ...good, wave: 6, build: n }])), 'mash 50ms': { mash: 50 }, 'mash 700': { mash: 700 } }))
  if (!only || only === name) for (const reward of ['extra', 'strong']) for (const size of [{}, ...(name === 'mid' ? [{ w: 620, h: 760 }] : [])]) {
    const r = Array.from({ length: N }, (_, i) => run(o.build === undefined ? o : { ...o, levels: randomBuild(o.build, i) }, reward, i + 1, 16, size)), avg = f => +(r.reduce((a, x) => a + f(x), 0) / N).toFixed(1);
    table.push({ name: name + (size.w ? ' tall' : ''), reward, 'won%': Math.round(100 * avg(x => +x.won)), wave: avg(x => x.wave), min: avg(x => x.timeMs / 6e4), hits: avg(x => x.hits), parried: avg(x => x.parried), 'perf%': Math.round(100 * avg(x => x.perfect) / avg(x => x.parried)), picks: avg(x => x.picked.length), banked: avg(x => x.ev.b || 0), stuck: avg(x => +(x.mode === 'playing')) });
  }
console.table(table);
}
