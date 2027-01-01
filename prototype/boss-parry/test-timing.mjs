// Timing checks for the themed boss parry prototype.
// Run: node test-timing.mjs [path/to/boss-parry-prototype.html]
//
// Why this exists: the parry rule must give the same answer at any frame
// rate, every scripted attack must be parryable, and gear must change only
// the number it says it changes. All three are easy to break by editing a
// phase pattern, and none is visible by eye.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = process.argv[2] || new URL('./boss-parry-prototype.html', import.meta.url).pathname;
const html = fs.readFileSync(file, 'utf8');
// The first <script> block is the core and touches no browser API.
const core = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(core)();
const { CFG, GEAR, KINDS, STAGES, MIN_GAP, createRun } = globalThis.BossParry;

/**
 * Plays a whole run at `fps`, pressing `offset` ms relative to each impact
 * (null = never press), and answering the gear pick with `gear`.
 */
function play(fps, offset, gear = 'none', maxMs = 900000) {
  const events = [];
  const run = createRun(CFG, { onEvent: (n, d) => events.push([n, d]) });
  const s = run.state, dt = 1000 / fps;
  run.startStage(0, true);
  let real = 0, pressedFor = null;
  while ((s.mode === 'playing' || s.mode === 'gear') && real < maxMs) {
    if (s.mode === 'gear') { assert.ok(run.chooseGear(gear)); continue; }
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
assert.equal(STAGES.length, 8);
for (const st of STAGES) {
  assert.ok(st.attacks.length > 0, `${st.name}: no attacks`);
  for (let i = 1; i < st.attacks.length; i++) {
    assert.ok(st.attacks[i].at - st.attacks[i - 1].at >= MIN_GAP, `${st.name}: impacts under ${MIN_GAP} ms apart at ${i}`);
  }
  assert.ok(st.attacks[0].at >= 3000, `${st.name}: first impact too soon`);
  for (const a of st.attacks) {
    assert.ok(KINDS[a.kind], `${st.name}: unknown kind ${a.kind}`);
    assert.ok(a.at - a.windup >= 0, `${st.name}: windup before phase start`);
  }
}
// Each boss ends on a finisher, and only boss 1 is followed by a gear pick.
assert.ok(STAGES[3].attacks.at(-1).finisher && STAGES[7].attacks.at(-1).finisher);
assert.deepEqual(STAGES.map((st) => !!st.gearAfter), [false, false, false, true, false, false, false, false]);
// Each repeat of a pattern is faster than the one before (the "increased pacing").
for (const i of [0, 1, 2, 3, 4, 5]) {
  const byRep = [0, 1, 2].map((r) => STAGES[i].attacks.filter((a) => a.rep === r));
  const span = (l) => l.at(-1).at - l[0].at;
  assert.ok(span(byRep[0]) > span(byRep[1]) && span(byRep[1]) > span(byRep[2]), `${STAGES[i].name}: repeats do not speed up`);
}

// 2. Pressing just before every impact wins with no hits, at any frame rate,
//    with no gear at all (the "skilled player can win undergeared" claim).
for (const fps of [20, 30, 60, 144, 240]) {
  for (const offset of [-150, -80, -5, 30]) {
    const { s, events } = play(fps, offset);
    assert.equal(s.mode, 'won', `fps ${fps} offset ${offset}: mode ${s.mode} at phase ${s.stage}`);
    assert.equal(s.stats.hits, 0, `fps ${fps} offset ${offset}: took hits`);
    assert.equal(events.filter((e) => e[0] === 'gearOffer').length, 1);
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
  assert.equal(s.mode, 'failed', 'mashing should not clear the skeleton phase');
}

// 5. A missed finisher fails the phase even with hearts left.
for (const stage of [3, 7]) {
  const run = createRun(CFG, {}); const s = run.state; run.startStage(stage, true);
  let pressedFor = null;
  while (s.mode === 'playing') {
    const a = s.attacks[s.next];
    if (a && !a.finisher && pressedFor !== a && a.at - s.t <= 10 && a.at >= s.t && s.hitStopLeft <= 0) { run.press(Math.max(0, a.at - s.t - 1)); pressedFor = a; }
    run.update(5);
  }
  assert.equal(s.mode, 'failed'); assert.equal(s.stage, stage); assert.equal(s.stats.hits, 1);
}

// 6. The gear pick: the run waits for it, ignores nonsense, and each piece
//    changes exactly the number it says it changes.
{
  const run = createRun(CFG, {}); const s = run.state;
  assert.equal(run.chooseGear('helmet'), false, 'gear must not be choosable mid-run');
  run.startStage(3, true);
  let pressedFor = null;
  while (s.mode === 'playing') {
    const a = s.attacks[s.next];
    if (a && pressedFor !== a && a.at - s.t <= 10 && a.at >= s.t && s.hitStopLeft <= 0) { run.press(Math.max(0, a.at - s.t - 1)); pressedFor = a; }
    run.update(5);
  }
  assert.equal(s.mode, 'gear');
  for (let i = 0; i < 2000; i++) run.update(16); // waits as long as the player likes
  assert.equal(s.mode, 'gear'); assert.equal(s.stage, 3);
  assert.equal(run.chooseGear('jetpack'), false);
  assert.equal(run.chooseGear('helmet'), true);
  assert.equal(s.mode, 'playing'); assert.equal(s.stage, 4);
  assert.equal(s.hearts, CFG.hearts + GEAR.helmet.hearts);
}
{
  // Big shield: a press 200 ms early fails bare (test 3) but wins boss 2 with it.
  const run = createRun(CFG, {}); const s = run.state; run.setGear('shield');
  assert.equal(s.eff.parryActiveMs, 220); assert.equal(s.eff.parryCooldownMs, CFG.parryCooldownMs); assert.equal(s.maxHearts, CFG.hearts);
  run.startStage(4, true);
  let pressedFor = null;
  while (s.mode === 'playing') {
    const a = s.attacks[s.next];
    if (a && pressedFor !== a && s.hitStopLeft <= 0) { const want = a.at - 200; if (want >= s.t && want < s.t + 5) { run.press(want - s.t); pressedFor = a; } }
    run.update(5);
  }
  assert.equal(s.mode, 'won'); assert.equal(s.stats.hits, 0);
}
{
  // Quick gloves: only the lockout after a bad press changes.
  const run = createRun(CFG, {}); const s = run.state; run.setGear('gloves');
  assert.equal(s.eff.parryCooldownMs, 120); assert.equal(s.eff.parryActiveMs, CFG.parryActiveMs); assert.equal(s.maxHearts, CFG.hearts);
  run.startStage(4, true);
  assert.equal(run.press(0), true);
  run.update(270); assert.equal(run.press(0), false, 'still locked at 270 ms');
  run.update(20); assert.equal(run.press(0), true, 'free again at 290 ms');
}
// Gear never touches the shared base config.
assert.equal(CFG.parryActiveMs, 160); assert.equal(CFG.parryCooldownMs, 350); assert.equal(CFG.hearts, 4);

// 7. Report the length of a clean run, since pacing is what is being tested.
const clean = play(60, -20);
const total = STAGES.reduce((n, st) => n + st.attacks.length, 0);
assert.equal(clean.s.stats.parries, total);
let at = 0;
const lens = STAGES.map((st) => ((st.attacks.at(-1).at + st.endPad) / 1000).toFixed(0) + 's');
console.log(`All timing checks passed. Clean run: ${(clean.real / 1000).toFixed(1)} s, ${total} parries. Phases: ${lens.join(', ')}.`);
