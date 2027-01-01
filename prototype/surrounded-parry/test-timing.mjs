// Rule checks for the surrounded parry prototype.
// Run: node test-timing.mjs [path/to/index.html]
//
// Why this exists: "one attacker at a time", "from every side", "mashing does
// not win" and "riding the flow is a real gamble" are claims we make to the
// team. They are rules, so a script can check them. Fun still needs people.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = process.argv[2] || new URL('./index.html', import.meta.url).pathname;
const core = fs.readFileSync(file, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
new Function(core)();
const { DEFAULTS: NORMAL, HARD, createGame, createBot, makeRng, angleBetween } = globalThis.SurroundedParry;

// The exact-number checks below use Hard, the first version's values, so they
// keep meaning the same thing while Normal is being tuned.
const DEFAULTS = { ...NORMAL, ...HARD };

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

/** Plays one fight. `drive(game, cfg)` returns an object with step(t). */
function play({ pace = 'flow', beatMs = 0, seed = 1, fps = 60, cfg = {}, drive, maxMs = 300000 }) {
  cfg = { ...DEFAULTS, ...cfg };
  const log = [];
  const game = createGame(cfg, { pace, beatMs, seed, onEvent: (n, d) => log.push({ n, t: game.state.t, d: { ...d } }) });
  game.start();
  const d = drive(game, cfg);
  for (let i = 1, t = 0; game.state.mode === 'playing' && t < maxMs; i++) { t = i * 1000 / fps; d.step(t); }
  return { s: game.state, log, sum: game.summary() };
}
/** Bot with human-like spread: normal distribution around a slightly early press. */
const human = (strikeAt, spread, seed) => (game, cfg) => {
  const r = makeRng(seed * 7919);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  return createBot(game, cfg, { strikeAt, offset: () => -45 + gauss() * spread });
};
const exact = (strikeAt, off = -20) => (g, c) => createBot(g, c, { strikeAt, offset: () => off });

const modes = [['flow', 0], ['flow', 500], ['read', 0], ['read', 500]];

// 1. An accurate player always wins unhurt, in every mode, and the result is
//    identical at every frame rate.
for (const level of [NORMAL, HARD]) for (const [pace, beatMs] of modes) for (let seed = 1; seed <= 8; seed++) {
  let ref;
  for (const fps of [20, 60, 240]) {
    const { s, log } = play({ pace, beatMs, seed, fps, cfg: level, drive: exact(7) });
    ok(s.mode === 'won' && s.hits === 0 && s.whiffs === 0, `${pace}/${beatMs} seed ${seed}: ${s.mode}, ${s.hits} hits, ${s.whiffs} empty`);
    const key = log.map((e) => e.n + e.t.toFixed(3)).join();
    ref ??= key; ok(key === ref, `${pace}/${beatMs} seed ${seed} differs at ${fps} fps`);
  }
}

// 2. One at a time and from all sides: blows never land closer than one
//    button can answer, and nearly every attacker comes from another side.
for (const [pace, beatMs] of modes) {
  let last = -1e9, near = 0, total = 0, min = Infinity, angle = null;
  // Normal (not perfect) parries never drop anyone, so this fight goes on at full flow.
  const { log } = play({ pace, beatMs, seed: 3, maxMs: 120000, drive: exact(99, -100) });
  for (const e of log) {
    if (e.n === 'parry') {
      min = Math.min(min, e.t - last); last = e.t;
      if (beatMs) ok(Math.abs(e.t / 250 - Math.round(e.t / 250)) < 1e-6, 'blow off the beat');
    }
    if (e.n === 'stepOut') { if (angle !== null) { total++; if (angleBetween(angle, e.d.angle) < 1) near++; } angle = e.d.angle; }
  }
  ok(min >= 279, `${pace}/${beatMs}: two blows ${min} ms apart`);
  ok(near / total < 0.05, `${pace}/${beatMs}: ${near}/${total} came from the same side`);
}

// 3. Window edges.
for (const [off, parries, perfect] of [[-150, 1, 0], [-151, 0, 0], [-60, 1, 1], [-61, 1, 0], [39.9, 1, 1], [41, 0, 0]]) {
  const { s } = play({ maxMs: 3400, drive: (g, c) => { let n = 0; return createBot(g, c, { strikeAt: 99, offset: () => (n++ ? 1e6 : off) }); } });
  ok((s.parried >= 1 ? 1 : 0) === parries && s.perfect === perfect, `offset ${off}: ${s.parried} parried, ${s.perfect} perfect`);
}

// 4. The hold: needs flow, banks points, resets the pace, and is broken by a hit.
{
  const cfg = { ...DEFAULTS }, g = createGame(cfg, { seed: 5 }); g.start();
  const s = g.state;
  s.flow = 2; g.press(100); g.advance(900); ok(s.strikes === 0 && s.whiffs === 1, 'holding with too little flow is an empty press');
  g.release(900);
  s.flow = 8; s.risk = 300; const left = s.left;
  g.press(1000); g.advance(1419); ok(s.strikes === 0, 'strike came too early');
  g.advance(1421); ok(s.strikes === 1 && s.score === 2400 && s.risk === 0 && s.flow === 0 && s.left === left - 4, 'strike should bank 300 x 8 and drop 4');
  g.release(1500);
  while (!s.blows.length) g.advance(s.t + 10);
  s.flow = 8; s.risk = 300; s.score = 0;
  g.press(s.blows[0].at - 200); g.advance(s.blows[0].at + 100);
  ok(s.hits === 1 && s.strikes === 1 && s.score === 0 && s.risk === 0, 'a hit should break the charge and lose the points');
}

// 5. Never pressing and mashing both lose.
ok(play({ drive: (g) => ({ step: (t) => g.advance(t) }) }).s.mode === 'over', 'idle player survived');
for (const [name, level] of [['normal', NORMAL], ['hard', HARD]]) for (const every of [60, 110, 170, 260, 400]) {
  let won = 0, score = 0; const N = 40;
  for (let seed = 1; seed <= N; seed++) {
    const { s } = play({ seed, cfg: level, maxMs: 120000, drive: (g) => { let next = seed * 37 % every; return { step: (t) => { while (next <= t) { g.press(next); g.release(next + 20); next += every; } g.advance(t); } }; } });
    if (s.mode === 'won') won++; score += s.score / N;
  }
  console.log(`${name}: mashing every ${every} ms: won ${won}/${N}, average score ${score.toFixed(0)}`);
  ok(won === 0, `${name}: masher (${every} ms) won ${won} of ${N}`);
}

// 6. Is it a decision? Same hands, different greed. Cashing in early should
//    be safer and riding the flow should be worth more when it works.
const table = {};
for (const pace of ['flow', 'read']) for (const spread of [30, 60]) for (const strikeAt of [3, 10, 99]) {
  let won = 0, score = 0, best = 0, time = 0; const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const { s } = play({ pace, seed, drive: human(strikeAt, spread, seed) });
    won += s.mode === 'won'; score += s.score / N; best = Math.max(best, s.score); time += s.t / N / 1000;
  }
  table[`${pace} ${spread} ${strikeAt}`] = { won: won / N, score, best };
  console.log(`${pace}, hands +/-${spread} ms, ${strikeAt === 99 ? 'never strikes' : 'strikes at ' + strikeAt}: wins ${(100 * won / N).toFixed(0)}%, score ${score.toFixed(0)}, best ${best}, ${time.toFixed(0)} s`);
}
ok(table['flow 30 99'].score < table['flow 30 3'].score, 'never striking should not be the best plan');
{
  // The bots never get flustered, so these gaps understate what people feel.
ok(table['flow 60 3'].won > table['flow 60 10'].won, 'for shaky hands, cashing in early should be safer');
  ok(table['flow 30 10'].score > table['flow 30 3'].score, 'steady hands should earn more by riding the flow');
}
// 7. Press offsets reported for statistics point at the right blow.
{
  const seen = [], g = createGame({ ...DEFAULTS }, { seed: 5, onEvent: (n, d) => n === 'press' && seen.push(d.offsetMs) });
  g.start(); g.press(50); g.release(60);
  while (!g.state.blows.length) g.advance(g.state.t + 10);
  const at = g.state.blows[0].at;
  g.press(at + 90);                              // after the grace: this one hit
  ok(seen[0] === null && seen[1] === 90, `press offsets were ${seen}`);
}
// 8. Normal is kinder than Hard, and a hit there takes half, not all.
{
  const wins = (cfg, spread) => { let w = 0, c = 0; for (let seed = 1; seed <= 200; seed++) { const r = play({ seed, cfg, drive: human(5, spread, seed) }); w += r.s.mode === 'won'; c += r.s.crowd > 1; } return [w / 200, c / 200]; };
  for (const spread of [60, 90, 120]) {
    const n = wins(NORMAL, spread), h = wins(HARD, spread);
    console.log(`hands +/-${spread} ms: normal wins ${Math.round(n[0] * 100)}% and clears the first crowd ${Math.round(n[1] * 100)}%; hard ${Math.round(h[0] * 100)}% and ${Math.round(h[1] * 100)}%`);
    ok(n[0] >= h[0] && n[1] > h[1] - 0.01, 'Normal should be easier than Hard');
  }
  const g = createGame({ ...NORMAL }, { seed: 5 }); g.start(); const s = g.state;
  while (!s.blows.length) g.advance(s.t + 10);
  s.flow = 9; s.risk = 100; g.advance(s.blows[0].at + 100);
  ok(s.hits === 1 && s.flow === 4 && s.risk === 50, `after a hit: flow ${s.flow}, points ${s.risk}`);
}
console.log(`All ${checks} checks passed.`);
