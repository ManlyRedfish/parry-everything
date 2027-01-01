// Timing checks for the "parry up to the moon" prototype.
// Run: node test-timing.mjs [path/to/index.html]
//
// Why this exists: the parry rule must give the same answer at any frame
// rate, and every scripted attack must be parryable. Both are easy to break
// by editing a stage script, and neither is visible by eye.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = process.argv[2] || new URL('./index.html', import.meta.url).pathname;
const html = fs.readFileSync(file, 'utf8');
// The first <script> block is the core and touches no browser API.
const core = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(core)();
const { CFG, STAGES, createRun } = globalThis.MoonParry;

/** Plays a whole run at `fps`, pressing `offset` ms relative to each impact. */
function play(fps, offset, maxMs = 400000) {
  const events = [];
  const run = createRun(CFG, { onEvent: (n, d) => events.push([n, d]) });
  const s = run.state, dt = 1000 / fps;
  run.startStage(0, true);
  let real = 0, pressedFor = null;
  while (s.mode === 'playing' && real < maxMs) {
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
for (const st of STAGES) {
  for (let i = 1; i < st.attacks.length; i++) {
    assert.ok(st.attacks[i].at - st.attacks[i - 1].at >= 250, `${st.name}: impacts under 250 ms apart`);
  }
  assert.ok(st.attacks[0].at >= 3000, `${st.name}: first impact too soon`);
  for (const a of st.attacks) assert.ok(a.at - a.windup >= 0, `${st.name}: windup before stage start`);
}

// 2. Pressing just before every impact wins with no hits, at any frame rate.
for (const fps of [20, 30, 60, 144, 240]) {
  for (const offset of [-150, -80, -5, 30]) {
    const { s } = play(fps, offset);
    assert.equal(s.mode, 'won', `fps ${fps} offset ${offset}: mode ${s.mode} at stage ${s.stage}`);
    assert.equal(s.stats.hits, 0, `fps ${fps} offset ${offset}: took hits`);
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
  const run = createRun(CFG, {}); const s = run.state; run.startStage(0, true);
  let real = 0;
  while (s.mode === 'playing' && real < 60000) { if (Math.round(real) % 100 === 0) run.press(0); run.update(10); real += 10; }
  assert.equal(s.mode, 'failed', 'mashing should not clear the sword stage');
}

// 5. A missed finisher fails the stage even with hearts left.
{
  const run = createRun(CFG, {}); const s = run.state; run.startStage(2, true);
  let pressedFor = null;
  while (s.mode === 'playing') {
    const a = s.attacks[s.next];
    if (a && !a.finisher && pressedFor !== a && a.at - s.t <= 10 && a.at >= s.t && s.hitStopLeft <= 0) { run.press(Math.max(0, a.at - s.t - 1)); pressedFor = a; }
    run.update(5);
  }
  assert.equal(s.mode, 'failed'); assert.equal(s.stage, 2); assert.equal(s.stats.hits, 1);
}

// 6. Report the length of a clean run, since pacing is what is being tested.
const clean = play(60, -20);
const total = STAGES.reduce((n, st) => n + st.attacks.length, 0);
assert.equal(clean.s.stats.parries, total);
console.log(`All timing checks passed. Clean run: ${(clean.real / 1000).toFixed(1)} s, ${total} parries.`);
