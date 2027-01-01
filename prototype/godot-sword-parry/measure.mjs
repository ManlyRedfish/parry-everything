// Automated measurements for the Godot browser export.
//
//   node measure.mjs            (after exporting to build/, see README.md)
//
// It serves build/ the way a static host would (gzip on), opens it in
// headless Chromium through Playwright, plays the game with real key events
// and prints what it measured. It exists so the numbers in the README can be
// repeated instead of trusted.
//
// What it can and cannot tell you:
//  - It measures delay INSIDE the browser: from the browser stamping a key
//    press to Godot judging it, and to sound leaving the page.
//  - It cannot measure keyboards, screens, speakers or Bluetooth, and it
//    cannot say whether the game feels good. People have to do that.
//  - Headless Chromium draws with software, so frame rates here are a floor,
//    not what a player's graphics card will do.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// `require` finds a globally installed Playwright; a bare `import` would
// only look in this folder, and this throwaway has no package.json.
const { chromium } = createRequire(import.meta.url)('playwright');

const BUILD = path.join(path.dirname(fileURLToPath(import.meta.url)), 'build');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.pck': 'application/octet-stream' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, min: +s[0].toFixed(2), median: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2) };
};

// ---- Sizes ---------------------------------------------------------------
// Hosts such as GitHub Pages and itch.io send files gzip-compressed, so the
// gzip size is the real download. Brotli is shown because some hosts use it.
// Compress once up front; doing it per request would distort load time.
const files = {};
for (const name of fs.readdirSync(BUILD)) {
  if (name.startsWith('.')) continue; // .gdignore is not part of the game
  const raw = fs.readFileSync(path.join(BUILD, name));
  files[name] = { raw, gz: zlib.gzipSync(raw, { level: 9 }), br: zlib.brotliCompressSync(raw) };
}
const sum = (k) => Object.values(files).reduce((a, f) => a + f[k].length, 0);
const mb = (n) => +(n / 1048576).toFixed(2);
const sizes = { files: Object.keys(files).length, rawMB: mb(sum('raw')), gzipMB: mb(sum('gz')), brotliMB: mb(sum('br')), wasmRawMB: mb(files['index.wasm'].raw.length), wasmGzipMB: mb(files['index.wasm'].gz.length) };

const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0].replace(/^\//, '') || 'index.html';
  const f = files[name];
  if (!f) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-store' });
  res.end(f.gz);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

// ---- Browser -------------------------------------------------------------
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
// THROTTLE=4 node measure.mjs slows the page's CPU four times, to check that
// verdicts do not change when frames are slow.
const throttle = Number(process.env.THROTTLE || 1);
if (throttle > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// Runs in the page before Godot loads. It watches two things the game
// cannot see for itself:
//  - every key press, with the browser's own timestamp;
//  - every moment sound starts leaving the page. Anything connected to the
//    speakers is also connected to a silent "tap" that notes when the signal
//    goes from quiet to loud, and the time the browser scheduled that sample.
await page.addInitScript(() => {
  window.__keys = [];
  window.__onsets = [];
  window.__starts = [];
  window.addEventListener('keydown', (e) => { if (!e.repeat) window.__keys.push({ key: e.code, t: e.timeStamp }); }, true);
  const taps = new WeakMap();
  const realConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const ctx = this.context;
    if (dest === ctx.destination && !taps.has(ctx)) {
      // 256 samples is the smallest block: about 6 ms at 44.1 kHz. The
      // exact sample inside the block is used, so resolution is finer.
      const tap = ctx.createScriptProcessor(256, 2, 1);
      let quiet = 0;
      tap.onaudioprocess = (e) => {
        const a = e.inputBuffer.getChannelData(0);
        for (let i = 0; i < a.length; i++) {
          if (Math.abs(a[i]) > 0.002) {
            // Only a start after 50 ms of silence counts as a new sound.
            if (quiet > ctx.sampleRate * 0.05) {
              const ctxTime = e.playbackTime + i / ctx.sampleRate;
              window.__onsets.push({ t: performance.now() + (ctxTime - ctx.currentTime) * 1000, base: ctx.baseLatency, out: ctx.outputLatency, rate: ctx.sampleRate });
            }
            quiet = 0;
          } else quiet++;
        }
      };
      const mute = ctx.createGain();
      mute.gain.value = 0;
      realConnect.call(tap, mute);
      realConnect.call(mute, ctx.destination);
      taps.set(ctx, tap);
    }
    if (dest === ctx.destination) realConnect.call(this, taps.get(ctx));
    return realConnect.call(this, dest, ...rest);
  };
  // "Sample" playback asks the browser to play a buffer. Note when.
  const realStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when, ...rest) {
    window.__starts.push({ t: performance.now(), when: when || 0, now: this.context.currentTime });
    return realStart.call(this, when, ...rest);
  };
});

// ---- Load time -----------------------------------------------------------
// Three fresh loads from this machine. There is no network in the way, so
// this is the time to unpack and start the engine, not a download time.
const loads = [];
for (let i = 0; i < 3; i++) {
  await page.goto(url);
  await page.waitForFunction(() => Array.isArray(window.__parryLog), null, { polling: 'raf', timeout: 60000 });
  loads.push(await page.evaluate(() => performance.now()));
}
await sleep(1500);

const log = () => page.evaluate(() => window.__parryLog);
const waitFor = async (kind, from, timeout = 8000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const l = await log();
    const i = l.findIndex((e, n) => n >= from && e.kind === kind);
    if (i >= 0) return { i, e: l[i], l };
    await sleep(15);
  }
  throw new Error(`timed out waiting for ${kind}`);
};
// Presses Space as close as Node can manage to `target` on the page's clock.
const pressAt = async (target) => {
  const now = await page.evaluate(() => performance.now());
  await sleep(Math.max(0, target - now - 4));
  await page.keyboard.press('Space');
};

// ---- Frame rate ----------------------------------------------------------
const frames = await page.evaluate(() => new Promise((done) => {
  const gaps = []; let last = performance.now();
  const tick = (t) => { gaps.push(t - last); last = t; gaps.length < 240 ? requestAnimationFrame(tick) : done(gaps.slice(5)); };
  requestAnimationFrame(tick);
}));

// ---- Timing rules --------------------------------------------------------
// Press at chosen distances from the impact and check the game's verdict.
// `expect` lists acceptable verdicts; the plan avoids the edges of the
// windows because Node cannot aim a key press better than a few ms.
const plan = [
  { ms: 100, expect: ['parry'] },              // well inside the 160 ms window
  { ms: 20, expect: ['perfect'] },             // inside the 50 ms perfect band
  { ms: -20, expect: ['perfect'] },            // after impact, inside 40 ms grace
  { ms: 320, expect: ['hit'] },                // too early: cooldown, then hit
  { ms: null, expect: ['hit'] },               // no press
  { ms: 130, expect: ['parry'] },
  { ms: 60, expect: ['parry'] },
  { ms: 5, expect: ['perfect'] },
  { ms: 110, expect: ['parry'] },
  { ms: -80, expect: ['hit'] },                // after the grace has closed
];
await page.keyboard.press('Space'); // start the run
const rules = [];
let cursor = 0;
for (const step of plan) {
  const w = await waitFor('windup', cursor);
  cursor = w.i + 1;
  const keysBefore = await page.evaluate(() => window.__keys.length);
  if (step.ms !== null) await pressAt(w.e.impactAtMs - step.ms);
  // The verdict is the first parry/perfect/hit line after this windup.
  let verdict;
  for (;;) {
    const l = await log();
    verdict = l.find((e, n) => n >= cursor && ['parry', 'perfect', 'hit'].includes(e.kind));
    if (verdict) break;
    await sleep(15);
  }
  const key = (await page.evaluate(() => window.__keys))[keysBefore];
  // The browser's own answer to "how long before impact was the key
  // pressed", to compare with the number the game used.
  const browserOffset = key ? w.e.impactAtMs - key.t : null;
  rules.push({ aimedMs: step.ms, browserSaysMs: browserOffset === null ? null : +browserOffset.toFixed(1), gameSaysMs: step.ms === null ? null : +verdict.offsetMs.toFixed(1), verdict: verdict.kind, ok: step.expect.includes(verdict.kind) });
  // A run ends after 5 parries or 3 hits; start the next one.
  const l = await log();
  if (l.slice(cursor).some((e) => e.kind === 'won' || e.kind === 'lost')) {
    await sleep(1500);
    await page.keyboard.press('Space');
    await waitFor('start', cursor);
  }
  cursor = (await log()).length;
}
// A press after the grace has closed is not judged against this attack, so
// the game's number for it means nothing; leave it out of the comparison.
const disagreement = rules.filter((r) => r.browserSaysMs !== null && r.gameSaysMs !== null && r.aimedMs > -40).map((r) => Math.abs(r.browserSaysMs - r.gameSaysMs));

// ---- Sound delay ---------------------------------------------------------
// Every accepted press plays a short "whiff" at once. Press during a quiet
// moment (just after a hit, before the next windup) and time from the key
// press to the first sound leaving the page.
async function soundDelays(count) {
  const out = [];
  while (out.length < count) {
    const h = await waitFor('hit', cursor, 15000);
    cursor = h.i + 1;
    if (h.l.slice(cursor).some((e) => e.kind === 'lost')) {
      await sleep(1600); // let the losing jingle finish
      await page.keyboard.press('Space');
      await waitFor('start', cursor);
      cursor = (await log()).length;
      continue;
    }
    await sleep(420); // the hit sound lasts 280 ms
    const before = await page.evaluate(() => ({ k: window.__keys.length, o: window.__onsets.length, s: window.__starts.length }));
    await page.keyboard.press('Space');
    await sleep(250);
    const after = await page.evaluate((b) => ({ key: window.__keys[b.k], onset: window.__onsets[b.o], start: window.__starts[b.s] }), before);
    if (after.key && after.onset) out.push({ toSound: after.onset.t - after.key.t, toStartCall: after.start ? after.start.t - after.key.t : null, ctx: after.onset });
    cursor = (await log()).length;
  }
  return out;
}
const sample = await soundDelays(8);
await page.keyboard.press('KeyT');
await sleep(300);
const stream = await soundDelays(8);

const inputDelays = (await log()).filter((e) => ['parry', 'perfect', 'hit', 'early', 'locked'].includes(e.kind) && e.inputDelayMs >= 0).map((e) => e.inputDelayMs);

console.log(JSON.stringify({
  browser: browser.version(),
  cpuThrottle: throttle,
  sizes,
  loadMs: loads.map((x) => Math.round(x)),
  frameGapMs: stats(frames),
  timingRules: rules,
  allRulesOk: rules.every((r) => r.ok),
  gameVsBrowserOffsetMs: stats(disagreement),
  pressToGameMs: stats(inputDelays),
  soundSampleMode: { pressToSoundMs: stats(sample.map((s) => s.toSound)), pressToPlayCallMs: sample[0].toStartCall === null ? null : stats(sample.map((s) => s.toStartCall)) },
  soundStreamMode: { pressToSoundMs: stats(stream.map((s) => s.toSound)) },
  audioContext: sample[0].ctx,
  errors,
}, null, 1));
await browser.close();
server.close();
