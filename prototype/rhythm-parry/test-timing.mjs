// Checks the pure timing rules of the rhythm parry prototype without a browser.
// Run: node prototype/rhythm-parry/test-timing.mjs   (Node 18 or newer)
//
// Why it reads index.html instead of importing a module: the prototype must
// stay a single file anyone can double-click, so the rules live in a
// <script id="core"> block and this test lifts that block out and runs it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const html = readFileSync(fileURLToPath(new URL('./index.html', import.meta.url)), 'utf8');
/* Last match, in case a comment ever mentions the tag again. */
const core = [...html.matchAll(/<script id="core">([\s\S]*?)<\/script>/g)].pop()[1];
new Function(core).call(globalThis);
const { buildChart, createRound, COUNT_IN_BEATS } = globalThis.RhythmCore;

const base = { bpm: 110, bars: 12, density: 2, onBeat: true, perfectMs: 45, goodMs: 110, whiffCooldownMs: 300 };

/* Play a whole round with a bot. pressAt(noteTime) gives the press time for
 * each attack; fps sets how often update() runs, to prove results do not
 * depend on frame rate. */
function play(cfg, pressAt, fps = 60) {
  const chart = buildChart(cfg), judge = createRound(cfg, chart);
  const presses = chart.notes.map(n => pressAt(n.t)).sort((a, b) => a - b);
  let p = 0;
  for (let t = 0; t <= chart.endT + 1000; t += 1000 / fps) {
    while (p < presses.length && presses[p] <= t) judge.press(presses[p++]);
    judge.update(t);
  }
  return judge.stats();
}
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

ok('on-beat attacks sit exactly on the eighth-note grid, after the count-in', () => {
  for (const bpm of [70, 110, 170]) for (const density of [1, 2, 3]) {
    const c = buildChart({ ...base, bpm, density }), half = 30000 / bpm;
    assert.ok(c.notes.length > 0);
    for (const note of c.notes) {
      assert.ok(Math.abs(note.t / half - Math.round(note.t / half)) < 1e-9);
      assert.ok(note.t >= COUNT_IN_BEATS * 2 * half - 1e-9);
    }
  }
});
ok('the same settings always give the same pattern (fair A/B rounds)', () => {
  assert.deepEqual(buildChart(base), buildChart(base));
  assert.deepEqual(buildChart({ ...base, onBeat: false }), buildChart({ ...base, onBeat: false }));
});
ok('off-beat mode keeps the attack count, leaves the grid, and never crowds attacks', () => {
  const on = buildChart(base), off = buildChart({ ...base, onBeat: false });
  assert.equal(on.notes.length, off.notes.length);
  assert.ok(off.notes.some((x, i) => Math.abs(x.t - on.notes[i].t) > 20));
  for (let i = 1; i < off.notes.length; i++) assert.ok(off.notes[i].t - off.notes[i - 1].t >= 0.4 * off.beatMs - 1e-9);
});
ok('pressing exactly on time is all perfect, at any tempo, density and frame rate', () => {
  for (const bpm of [70, 110, 170]) for (const density of [1, 2, 3]) for (const fps of [20, 60, 144, 240]) {
    const s = play({ ...base, bpm, density }, t => t, fps);
    assert.equal(s.perfect, s.total); assert.equal(s.miss, 0); assert.equal(s.whiffs, 0);
  }
});
ok('60 ms late is good on normal judging at every frame rate', () => {
  for (const fps of [20, 60, 240]) { const s = play(base, t => t + 60, fps); assert.equal(s.good, s.total); }
});
ok('early and late are judged alike', () => {
  const a = play(base, t => t - 60), b = play(base, t => t + 60);
  assert.equal(a.good, b.good); assert.equal(a.good, a.total);
});
ok('stricter judging turns the same 70 ms-late presses into hits taken', () => {
  const s = play({ ...base, perfectMs: 25, goodMs: 60 }, t => t + 70);
  assert.equal(s.miss, s.total);
});
ok('window edges: exactly at the edge counts, 1 ms outside does not', () => {
  assert.equal(play(base, t => t + 45).perfect, buildChart(base).notes.length);
  assert.equal(play(base, t => t + 46).perfect, 0);
  assert.equal(play(base, t => t + 110).good, buildChart(base).notes.length);
});
ok('a press far too early whiffs and the lock can cost the real parry', () => {
  const chart = buildChart(base), judge = createRound(base, chart), t0 = chart.notes[0].t;
  assert.equal(judge.press(t0 - 200).type, 'whiff');
  assert.equal(judge.press(t0).type, 'locked');       // 200 ms later, still inside the 300 ms lock
  judge.update(t0 + 500);
  assert.equal(judge.notes[0].state, 'miss');
});
ok('one press parries one attack; a second press on the same beat whiffs', () => {
  const chart = buildChart(base), judge = createRound(base, chart), t0 = chart.notes[0].t;
  assert.equal(judge.press(t0).type, 'perfect');
  assert.equal(judge.press(t0 + 10).type, 'whiff');
});
ok('mashing scores far below playing in time and earns almost no perfects', () => {
  const chart = buildChart(base), judge = createRound(base, chart);
  for (let t = 0; t <= chart.endT; t += 37) { judge.press(t); judge.update(t); }   // 27 presses a second
  judge.update(chart.endT + 1000);
  const s = judge.stats();
  assert.ok(s.accuracy < 0.4, 'masher accuracy ' + s.accuracy);
  assert.ok(s.perfect < s.total / 2);
  console.log('    masher: ' + JSON.stringify({ perfect: s.perfect, good: s.good, miss: s.miss, whiffs: s.whiffs, accuracy: +s.accuracy.toFixed(2) }));
});
ok('average offset and spread report a steady 30 ms-late player', () => {
  const s = play(base, t => t + 30);
  assert.ok(Math.abs(s.meanOffset - 30) < 1e-6); assert.ok(s.spread < 1e-3);
});
console.log(n + ' checks passed');
