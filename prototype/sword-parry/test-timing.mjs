// Timing checks for the throwaway sword parry prototype.
//
// Run with:  node prototype/sword-parry/test-timing.mjs
//
// Why this exists: issues #3 and #4 ask that early, on-time and late presses
// give the same result at any frame rate, that holding or mashing cannot
// guarantee a parry, and that attack speed is a setting rather than code.
// Those are properties of arithmetic, so they are checked here without a
// browser by running the same scripted presses at several frame rates.
//
// Why it reads index.html instead of importing a module: the prototype is
// kept as one file so it can be opened by double-click (browsers block
// module imports from file:// pages). The timing rules sit in the
// <script id="core"> block, which uses no browser APIs, so this file pulls
// that block out and evaluates it.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Optional argument: another prototype's index.html that shares this core
// block, for example  node prototype/sword-parry/test-timing.mjs prototype/frog-fireball/index.html
const target = process.argv[2] || fileURLToPath(new URL('./index.html', import.meta.url));
const html = readFileSync(target, 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/);
assert.ok(core, 'index.html must contain a <script id="core"> block');
new Function(core[1])();
const { DEFAULTS, createGame } = globalThis.ParryProto;

// Fixed settings with no randomness so every expected time can be written
// down: idle 1000 ms, windup 1000 ms, so impacts land at known times.
const BASE = {
  ...DEFAULTS,
  windupMs: 1000, windupJitterMs: 0, idleMs: 1000, idleJitterMs: 0,
  recoveryMs: 500, staggerMs: 500,
  parryActiveMs: 150, lateGraceMs: 40, parryCooldownMs: 350, perfectMs: 50,
  hitStopMs: 90, hitStopOnHitMs: 50, playerHealth: 3, parriesToWin: 3,
  // Only read by the frog prototype's core (ignored by the sword one).
  // Switched off here so the shared expectations below hold for both.
  perfectDamage: 1, perfectHitStopMs: 90, speedUpPct: 0, minWindupMs: 450,
};

/**
 * Plays one scripted run.
 * @param {object} cfg       settings
 * @param {number} frameMs   size of each update step (16.67 = 60 fps)
 * @param {number[]} presses real times, in ms since start, of each press
 * @param {number} untilMs   real time to simulate for
 * @returns {{events: string[], state: object}} outcome events in order
 */
function run(cfg, frameMs, presses, untilMs) {
  const events = [];
  const game = createGame(cfg, {
    rng: () => 0.5, // 0.5 maps to zero jitter
    onEvent: (name, d) => {
      if (name === 'late') {
        // A late press is reported either inside the 'hit' event or as a
        // follow-up 'late' event, depending on whether the frame that
        // noticed the hit had already seen the press. The outcome and the
        // measurement are the same, so both are recorded as "hit@N".
        events[events.lastIndexOf('hit')] = `hit@${Math.round(d.offset)}`;
      } else if (['parried', 'hit', 'won', 'lost'].includes(name)) {
        const off = d.offset == null ? '' : `@${Math.round(d.offset)}`;
        events.push(name + (d.perfect ? '!' : '') + off);
      }
    },
  });
  game.start();
  const queue = [...presses].sort((a, b) => a - b);
  let real = 0;
  while (real < untilMs) {
    // Same as the browser shell: presses that fall inside the coming frame
    // are delivered before its update, with their distance from the last
    // update passed as the offset.
    const frameEnd = real + frameMs;
    while (queue.length && queue[0] < frameEnd) game.press(queue.shift() - real);
    game.update(frameMs);
    real = frameEnd;
  }
  return { events, state: game.state };
}

// 20 fps to 240 fps, plus an awkward non-divisor step.
const FRAME_RATES = [50, 33.333, 16.667, 8.333, 4.1667, 23.7];
let checks = 0;

/** Asserts the same outcome at every frame rate. */
function same(label, cfg, presses, untilMs, expected) {
  for (const f of FRAME_RATES) {
    const { events } = run(cfg, f, presses, untilMs);
    assert.deepEqual(events, expected, `${label} at ${f} ms frames`);
    checks++;
  }
}

// First impact is at 2000 ms (1000 idle + 1000 windup).
same('on time: 100 ms before impact', BASE, [1900], 2300, ['parried@-100']);
same('perfect: 20 ms before impact', BASE, [1980], 2300, ['parried!@-20']);
same('edge of window: 149 ms before', BASE, [1851], 2300, ['parried@-149']);
same('too early: 200 ms before', BASE, [1800], 2300, ['hit@-200']);
same('late but inside grace: 30 ms after', BASE, [2030], 2300, ['parried!@30']);
same('too late: 80 ms after', BASE, [2080], 2300, ['hit@80']);
same('no press', BASE, [], 2300, ['hit']);

// Holding the button is one press, so it behaves like a single early press.
// (The shell drops key-repeat events; this checks the rule they rely on.)
same('hold from early = one early press', BASE, [1500], 2300, ['hit@-500']);

// Mashing every 60 ms must not guarantee a parry. With a 150 ms window and a
// 350 ms cooldown only one press in every 500 ms is accepted: presses at
// 1020 and 1560 are accepted, everything up to 2060 is ignored, so the
// impact at 2000 is not covered.
const mash = [];
for (let t = 1020; t < 2300; t += 60) mash.push(t);
same('mashing does not guarantee a parry', BASE, mash, 2300, ['hit@-440']);

// A different attack speed is only a setting: impact moves to 1400 ms.
same('faster attack via settings', { ...BASE, windupMs: 400 }, [1360], 1700, ['parried!@-40']);

// Late grace of zero means the press must strictly come first.
same('no grace: 10 ms late is a hit', { ...BASE, lateGraceMs: 0 }, [2010], 2300, ['hit@10']);

// A full run. Hit-stop is real time, so each parry pushes later impacts back
// by 90 ms: impacts at real 2000, then 2000+90+500+1000+1000 = 4590, 7180.
same('three parries win', BASE, [1960, 4550, 7140], 8000,
  ['parried!@-40', 'parried!@-40', 'parried!@-40', 'won']);

// Three misses lose. A hit freezes for 50 ms, so impacts at 2000, 4550, 7100.
same('three hits lose', BASE, [], 8000, ['hit', 'hit', 'hit', 'lost']);

// Health 1 is the "restart on any miss" option.
same('health 1 loses on first miss', { ...BASE, playerHealth: 1 }, [], 2300, ['hit', 'lost']);

// Nothing is accepted once the run is over.
{
  const { state } = run({ ...BASE, playerHealth: 1 }, 16.667, [2500, 2600], 3000);
  assert.equal(state.mode, 'lost');
  assert.equal(state.parries, 0);
  checks++;
}

// ---- Frog prototype only: perfect damage, combo and speed-up -------------
if ('perfectDamage' in DEFAULTS) {
  // Perfects do double damage: 2 perfects (4 damage) beat 3 health, where
  // the shared run above needed 3. Second impact: 2000 + 90 freeze + 500
  // stagger + 1000 idle + 1000 windup = 4590.
  same('perfect damage ends the fight sooner', { ...BASE, perfectDamage: 2 },
    [1980, 4570], 6000, ['parried!@-20', 'parried!@-20', 'won']);

  // Speed-up: after one reflect the next windup is 20% shorter (800 ms), so
  // the second impact is at 4590 - 200 = 4390. A press timed for the old
  // speed (4490) is now too late; one timed for the new speed works.
  const FAST = { ...BASE, speedUpPct: 20, parriesToWin: 5 };
  same('speed-up moves the next impact earlier', FAST, [1900, 4290], 4700,
    ['parried@-100', 'parried@-100']);
  same('old timing is late after speed-up', FAST, [1900, 4490], 4700,
    ['parried@-100', 'hit@100']);

  // The floor holds: 90% faster per combo would be 100 ms, but minWindupMs
  // keeps it at 450, so the second impact is at 2000+90+500+1000+450 = 4040.
  same('speed-up respects the floor', { ...BASE, speedUpPct: 90, parriesToWin: 5 },
    [1900, 3940], 4400, ['parried@-100', 'parried@-100']);

  // Combo counts reflects in a row and a hit resets it (and the speed).
  for (const f of FRAME_RATES) {
    const { state } = run(FAST, f, [1900, 4290], 6400);
    // Third attack (unpressed) lands at 4390+90+500+1000+640 = 6620, so at
    // 6400 the combo is still 2; by 7000 the hit has reset it.
    assert.equal(state.combo, 2, `combo is 2 at ${f} ms frames`);
    const later = run(FAST, f, [1900, 4290], 7000).state;
    assert.equal(later.combo, 0, `hit resets combo at ${f} ms frames`);
    assert.equal(later.bestCombo, 2, `best combo kept at ${f} ms frames`);
    checks++;
  }
}

console.log(`ok: ${checks} timing checks passed across ${FRAME_RATES.length} frame rates (${target})`);
