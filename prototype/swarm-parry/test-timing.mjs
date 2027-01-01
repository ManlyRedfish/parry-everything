// Timing checks for the swarm parry prototype.
// Run: node test-timing.mjs [path/to/index.html]
//
// Why this exists: the claims the prototype makes to the team ("one press
// clears a group", "one-hit mode is always fair", "mashing does not win",
// "same result at any frame rate") are rules, not feelings, so they can be
// checked by a script instead of by eye.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = process.argv[2] || new URL('./index.html', import.meta.url).pathname;
const html = fs.readFileSync(file, 'utf8');
// The block with id="core" holds the rules and touches no browser API.
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
new Function(core)();
const { DEFAULTS, createGame, createSpawner, makeRng } = globalThis.SwarmParry;
const cfgWith = (o = {}) => ({ ...DEFAULTS, ...o });

/**
 * Plays one run with a bot and returns the final state and events.
 * bot(state) returns the game time at which it wants to press next, or null.
 * The clock moves in steps of 1000/fps like a real frame loop, and presses
 * are delivered between frames at their exact time, as the page does.
 */
function play({ rules, arrival, seed = 7, fps = 60, bot, maxMs = 60000, cfg = cfgWith() }) {
  const events = [];
  const game = createGame(cfg, { rules, arrival, seed, onEvent: (n, d) => events.push([n, Math.round(game.state.t * 1000) / 1000, JSON.stringify(d)]) });
  const s = game.state, dt = 1000 / fps;
  game.start();
  let clock = 0, lastTry = -1;
  while (s.mode === 'playing' && clock < maxMs) {
    for (;;) {                                   // presses due before the next frame
      const want = bot ? bot(s, cfg) : null;
      // A bot whose press was ignored (button locked) asks for the same
      // moment again; one try per moment, or this loop would never end.
      if (want === null || want >= clock + dt || Math.max(want, s.t) <= lastTry) break;
      lastTry = Math.max(want, s.t);
      game.press(lastTry);
      if (s.mode !== 'playing') break;
    }
    clock += dt;
    game.advance(clock);
  }
  return { s, events, game };
}

/** Careful bot: press once per group, `offset` ms from its first landing. */
function careful(offset) {
  let pressedFor = new Set();
  return (s) => {
    for (const a of s.attackers) {
      if (pressedFor.has(a.id)) continue;
      if (s.press && a.at >= s.press.from && a.at <= s.press.until) { pressedFor.add(a.id); continue; }
      const want = a.at + offset;
      if (want < s.t) { pressedFor.add(a.id); continue; }
      return want;
    }
    return null;
  };
}
/**
 * Hammers the button every `every` ms no matter what is on screen. `phase`
 * shifts when the hammering starts; without it every seed would meet the
 * first group at the same point of the mash cycle and prove very little.
 */
function masher(every, phase = 0) {
  // The next multiple of `every` after the game clock, from state alone,
  // because the harness may ask several times before a press is due.
  return (s) => (Math.floor((s.t - phase) / every + 1e-9) + 1) * every + phase;
}

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

// 1. A careful player is never hit in one-hit rules, in both patterns, and
//    the whole event log is identical at every frame rate.
for (const arrival of ['random', 'pattern']) {
  for (const offset of [-40, 0, 25]) {
    let ref = null;
    for (const fps of [20, 60, 144, 240]) {
      const { s, events } = play({ rules: 'ko', arrival, fps, bot: careful(offset) });
      ok(s.mode === 'playing' && s.hits === 0, `${arrival} offset ${offset} fps ${fps}: hit after ${s.waves} waves`);
      ok(s.waves >= 40, `${arrival} offset ${offset}: only ${s.waves} waves in 60 s`);
      ok(s.whiffs === 0, `${arrival} offset ${offset} fps ${fps}: ${s.whiffs} empty presses`);
      const log = events.map((e) => e.join('|')).join('\n');
      if (ref === null) ref = log; else ok(log === ref, `${arrival} offset ${offset}: fps ${fps} differs from fps 20`);
    }
  }
}

// 2. Fairness of the one-hit stream itself, over many seeds and with the
//    sliders at awkward values: every group fits in one press with 70 ms
//    to spare, and the next group leaves time to recover.
for (const o of [{}, { spreadMs: 300, patternSpreadMs: 120 }, { parryActiveMs: 60, lateGraceMs: 0 }, { gapFloorMs: 300, patternUnitFloorMs: 200, speedUpPct: 15 }]) {
  const cfg = cfgWith(o);
  for (const arrival of ['random', 'pattern']) {
    for (let seed = 1; seed <= 20; seed++) {
      const sp = createSpawner(cfg, { arrival, fair: true, rng: makeRng(seed) });
      let prevLast = -Infinity;
      for (let i = 0; i < 200; i++) {
        const it = sp.next();
        if (it.feint) continue;
        const first = it.attackers[0].at, last = it.attackers[it.attackers.length - 1].at;
        ok(it.attackers.every((a) => a.kind === 'fly'), 'straggler in a fair stream');
        ok(last - first <= Math.max(0, cfg.parryActiveMs + cfg.lateGraceMs - 70) + 1e-6, `group ${i} too loose: ${last - first}`);
        ok(first - prevLast >= cfg.parryActiveMs + cfg.recoverMs + 100 - 1e-6, `group ${i} too soon: ${first - prevLast}`);
        prevLast = last;
      }
    }
  }
}

// 3. Window edges, on a single attacker. Early edge: the window must still
//    be open when it lands. Late edge: the grace.
{
  const edge = (offset) => {
    const cfg = cfgWith({ swarmStart: 1, swarmMax: 1, spreadMs: 0 });
    const { s } = play({ rules: 'ko', arrival: 'random', cfg, maxMs: 2600, fps: 60,
      // Decided from state alone: the harness asks again after each press.
      bot: (st) => (st.presses > 0 || !st.attackers.length) ? null : st.attackers[0].at + offset });
    return s.parried === 1 && s.hits === 0;
  };
  ok(edge(-DEFAULTS.parryActiveMs), 'press exactly one window early should parry');
  ok(!edge(-DEFAULTS.parryActiveMs - 1), 'press 1 ms too early should miss');
  ok(edge(DEFAULTS.lateGraceMs - 0.001), 'press just inside the grace should parry');
  ok(!edge(DEFAULTS.lateGraceMs + 1), 'press 1 ms after the grace should miss');
}

// 4. Never pressing loses at the first landing (one-hit) and after exactly
//    `health` groups (health rules): the safe time makes a missed group
//    cost one health, not one per fly.
{
  const a = play({ rules: 'ko', arrival: 'random' });
  ok(a.s.mode === 'over' && a.s.waves === 0, 'idle one-hit run should end on the first group');
  const b = play({ rules: 'health', arrival: 'random', cfg: cfgWith({ stragglerPct: 0 }) });
  ok(b.s.mode === 'over' && b.s.hits === DEFAULTS.playerHealth, 'idle health run should take exactly health hits');
  ok(b.s.absorbed > 0, 'other flies of a missed group should bounce off');
  ok(b.s.waves <= DEFAULTS.playerHealth, `idle health run lasted ${b.s.waves} waves`);
}

// 5. Mashing does not win. In one-hit rules a masher dies within a few
//    waves on every seed; in health rules it dies too and scores far below
//    a careful player over the same minute.
for (const arrival of ['random', 'pattern']) {
  let mashWaves = 0, mashScore = 0, carefulScore = 0, n = 0;
  for (let seed = 1; seed <= 30; seed++) {
    for (const every of [60, 110, 170]) {
      const ko = play({ rules: 'ko', arrival, seed, bot: masher(every, seed * 53) });
      ok(ko.s.mode === 'over', `${arrival}: masher (${every} ms) survived 60 s in one-hit rules, seed ${seed}`);
      mashWaves += ko.s.waves;
      const hp = play({ rules: 'health', arrival, seed, bot: masher(every, seed * 53) });
      ok(hp.s.mode === 'over', `${arrival}: masher (${every} ms) survived 60 s in health rules, seed ${seed}`);
      mashScore += hp.s.score; n++;
    }
    carefulScore += play({ rules: 'health', arrival, seed, bot: careful(0) }).s.score * 3;
  }
  console.log(`${arrival}: masher averages ${(mashWaves / n).toFixed(1)} waves in one-hit rules; score ${(mashScore / n).toFixed(0)} vs careful ${(carefulScore / n).toFixed(0)}`);
  ok(mashWaves / n < 6, `${arrival}: masher averages ${mashWaves / n} waves in one-hit rules`);
  ok(mashScore * 20 < carefulScore, `${arrival}: masher score too close to careful score`);
}

// 6. A late press can catch a group and its straggler together, which is
//    the skill the health rules are meant to reward.
{
  const cfg = cfgWith();
  const game = createGame(cfg, { rules: 'health', arrival: 'random', seed: 1 });
  game.start();
  const s = game.state;
  s.attackers.push({ id: 901, wave: 99, at: 1000, angle: 0, kind: 'fly' }, { id: 902, wave: 99, at: 1150, angle: 3, kind: 'straggler' });
  s.wavesOpen[99] = { index: 99, at: 1000, size: 2, left: 2, parried: 0, hit: 0 };
  game.advance(1030); game.press(1030); game.advance(1300);
  ok(s.parried === 2 && s.hits === 0, 'late press should catch the group and the straggler');
}

// 7. Pressing on a fake-out is an empty press: nothing is parried by it.
{
  const cfg = cfgWith();
  const game = createGame(cfg, { rules: 'ko', arrival: 'pattern', seed: 3 });
  game.start();
  const s = game.state;
  let t = 0;
  while (!s.feints.length && t < 60000) { t += 5; const a = s.attackers[0]; if (a && a.at <= t && !(s.press && s.press.open)) game.press(Math.max(s.t, a.at)); game.advance(t); }
  ok(s.feints.length > 0 && s.mode === 'playing', 'a fake-out should appear in pattern mode');
  const before = s.whiffs, f = s.feints[0];
  while (s.t < f.at - 1 && s.mode === 'playing') { t += 5; const a = s.attackers[0]; if (a && a.at <= t && a.at < f.at - 200 && !(s.press && s.press.open)) game.press(Math.max(s.t, a.at)); game.advance(Math.min(t, f.at - 1)); }
  const parriedBefore = s.parried;
  game.press(f.at); game.advance(f.at + cfg.parryActiveMs + 1);
  ok(s.whiffs === before + 1 && s.parried === parriedBefore, 'pressing on a fake-out should be an empty press');
}

console.log(`All ${checks} checks passed.`);
