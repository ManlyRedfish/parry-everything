// Timing checks for the Act I (Pond) prototype.
// Run: node test-timing.mjs [path/to/index.html]
//
// Why this exists: the parry rule must give the same answer at any frame
// rate, every scripted attack must be parryable, the levels must really teach
// one thing each, and the map must only open what has been earned. All are
// easy to break by editing a pattern, and none is visible by eye.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = process.argv[2] || new URL('./index.html', import.meta.url).pathname;
const html = fs.readFileSync(file, 'utf8');
// The first <script> block is the core and touches no browser API.
const core = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(core)();
const { CFG, KINDS, STAGES, MIN_GAP, createRun } = globalThis.PondAct;

/**
 * Plays the whole act at `fps`, pressing `offset` ms relative to each impact
 * (null = never press), and walking the map forward after each level.
 */
function play(fps, offset, maxMs = 900000) {
  const events = [];
  const run = createRun(CFG, { onEvent: (n, d) => events.push([n, d]) });
  const s = run.state, dt = 1000 / fps;
  run.reset();
  let real = 0, pressedFor = null;
  while ((s.mode === 'playing' || s.mode === 'map') && real < maxMs) {
    if (s.mode === 'map') { assert.ok(run.enter(s.unlocked)); continue; }
    const a = s.attacks[s.next];
    if (offset !== null && a && pressedFor !== a && s.hitStopLeft <= 0) {
      const want = a.at + offset;
      if (want >= s.t && want < s.t + dt) { run.press(want - s.t); pressedFor = a; }
    }
    run.update(dt); real += dt;
  }
  return { s, events, real };
}

// 1. Script rules the core relies on.
assert.equal(STAGES.length, 4);
for (const st of STAGES) {
  assert.ok(st.attacks.length > 0, `${st.name}: no attacks`);
  for (let i = 1; i < st.attacks.length; i++) {
    assert.ok(st.attacks[i].at - st.attacks[i - 1].at >= MIN_GAP, `${st.name}: impacts under ${MIN_GAP} ms apart at ${i}`);
  }
  assert.ok(st.attacks[0].at >= 3000, `${st.name}: first impact too soon`);
  for (const a of st.attacks) {
    assert.ok(KINDS[a.kind], `${st.name}: unknown kind ${a.kind}`);
    assert.ok(a.at - a.windup >= 0, `${st.name}: windup before level start`);
  }
  // Each repeat of a pattern is faster than the one before.
  const byRep = [0, 1, 2].map((r) => st.attacks.filter((a) => a.rep === r));
  const span = (l) => l.at(-1).at - l[0].at;
  assert.ok(span(byRep[0]) > span(byRep[1]) && span(byRep[1]) > span(byRep[2]), `${st.name}: repeats do not speed up`);
}
// The teaching claim: each level uses ONE kind, the boss is the only mix,
// and only the boss has a finisher (its last attack).
for (const i of [0, 1, 2]) {
  assert.equal(new Set(STAGES[i].attacks.map((a) => a.kind)).size, 1, `${STAGES[i].name} should teach one kind`);
  assert.ok(!STAGES[i].attacks.some((a) => a.finisher));
}
assert.ok(STAGES[3].boss && new Set(STAGES[3].attacks.map((a) => a.kind)).size >= 4);
assert.ok(STAGES[3].attacks.at(-1).finisher);
// While waiting is new (first two repeats of the stones), only one stone is
// on the water at a time.
{
  const st = STAGES[2].attacks.filter((a) => a.rep < 2);
  for (let i = 1; i < st.length; i++) assert.ok(st[i].at - st[i].windup >= st[i - 1].at, 'stones overlap while the idea is new');
}

// 2. Pressing just before every impact clears the act with no hits, at any
//    frame rate.
for (const fps of [20, 30, 60, 144, 240]) {
  for (const offset of [-150, -80, -5, 30]) {
    const { s, events } = play(fps, offset);
    assert.equal(s.mode, 'won', `fps ${fps} offset ${offset}: mode ${s.mode} at level ${s.stage}`);
    assert.equal(s.stats.hits, 0, `fps ${fps} offset ${offset}: took hits`);
    assert.equal(events.filter((e) => e[0] === 'cleared').length, 3);
  }
}

// 3. Too early and too late both fail, at any frame rate.
for (const fps of [20, 60, 240]) {
  for (const offset of [-200, 60, null]) {
    const { s } = play(fps, offset);
    assert.equal(s.mode, 'failed', `fps ${fps} offset ${offset} should fail`);
    assert.equal(s.stage, 0);
    assert.equal(s.stats.parries, 0);
  }
}

// 4. Mashing does not work: a press every 100 ms is locked out most of the time.
{
  const run = createRun(CFG, {}); const s = run.state; run.reset(); run.enter(0);
  let real = 0;
  while (s.mode === 'playing' && real < 60000) { if (Math.round(real) % 100 === 0) run.press(0); run.update(10); real += 10; }
  assert.equal(s.mode, 'failed', 'mashing should not clear the mosquito level');
}

/** Plays the current level cleanly, optionally skipping the finisher. */
function clearLevel(run, skipFinisher) {
  const s = run.state; let pressedFor = null;
  while (s.mode === 'playing') {
    const a = s.attacks[s.next];
    if (a && !(skipFinisher && a.finisher) && pressedFor !== a && a.at - s.t <= 10 && a.at >= s.t && s.hitStopLeft <= 0) { run.press(Math.max(0, a.at - s.t - 1)); pressedFor = a; }
    run.update(5);
  }
}

// 5. A missed finisher fails the boss even with hearts left.
{
  const run = createRun(CFG, {}); const s = run.state; run.reset(); run.unlockAll(); run.enter(3);
  clearLevel(run, true);
  assert.equal(s.mode, 'failed'); assert.equal(s.stage, 3); assert.equal(s.stats.hits, 1);
}

// 6. The map: only level 1 is open at first, clearing a level opens the
//    next, the run waits on the map as long as the player likes, and a
//    cleared level can be replayed without losing progress.
{
  const run = createRun(CFG, {}); const s = run.state;
  assert.equal(run.enter(0), false, 'nothing can be entered before the run starts');
  run.reset();
  assert.equal(s.mode, 'map'); assert.equal(s.unlocked, 0);
  assert.equal(run.enter(1), false); assert.equal(run.enter(3), false); assert.equal(run.enter(-1), false); assert.equal(run.enter(9), false);
  assert.equal(run.enter(0), true);
  assert.equal(run.enter(0), false, 'cannot enter a level while playing one');
  clearLevel(run);
  assert.equal(s.mode, 'map'); assert.equal(s.unlocked, 1);
  for (let i = 0; i < 2000; i++) run.update(16);
  assert.equal(s.mode, 'map');
  assert.equal(run.enter(2), false);
  assert.equal(run.enter(0), true, 'a cleared level can be replayed');
  clearLevel(run);
  assert.equal(s.unlocked, 1, 'replaying must not change what is open');
  assert.equal(run.enter(1), true);
  assert.equal(s.hearts, CFG.hearts);
}

// 7. Report the length of a clean run, since pacing is what is being tested.
const clean = play(60, -20);
const total = STAGES.reduce((n, st) => n + st.attacks.length, 0);
assert.equal(clean.s.stats.parries, total);
const lens = STAGES.map((st) => ((st.attacks.at(-1).at + st.endPad) / 1000).toFixed(0) + 's (' + st.attacks.length + ')');
console.log(`All timing checks passed. Clean run: ${(clean.real / 1000).toFixed(1)} s, ${total} parries. Levels: ${lens.join(', ')}.`);
