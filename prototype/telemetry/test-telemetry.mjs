import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import worker from './worker.js';
import { feedbackCsv, rankingCsv, sessionsCsv } from './export-csv.mjs';

const origin = 'http://localhost';
const path = '/api/session';

// Run the Worker's exact migration and queries in SQLite to cover duplicates
// and CSV reconstruction without reaching a Cloudflare account.
test('accepts out-of-order batches, deduplicates retries, and exports one session', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./migrations/0001_sessions.sql', import.meta.url), 'utf8'));
  const env = {
    STATS: { prepare: sql => ({ bind: (...values) => ({ run: () => db.prepare(sql).run(...values) }) }) },
    INGEST_LIMIT: { limit: async () => ({ success: true }) }
  };
  const base = { sessionId: crypto.randomUUID(), prototype: 'sword-parry', version: '1.0.0' };
  const first = { ...base, batch: 0, playTimeMs: 100, finished: false, events: [['press', 1, -250]] };
  const last = {
    ...base, batch: 1, playTimeMs: 420, finished: true,
    events: [['hit'], ['press', 2, 30], ['parried', 2, 30]]
  };
  for (const body of [last, first, { ...first, events: [['hit']] }]) {
    const request = new Request(origin + path, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    assert.equal((await worker.fetch(request, env)).status, 204);
  }
  const rows = db.prepare('SELECT * FROM session_batches ORDER BY id').all();
  assert.equal(rows.length, 2);
  assert.deepEqual(JSON.parse(rows[1].events), [['press', 1, -250]]);
  const csv = sessionsCsv(rows);
  assert.equal(csv.trim().split('\r\n').length, 2);
  assert.ok(csv.includes('"420","true","0","","1","1","1"'));
  assert.ok(csv.includes('""offsetMs"":-250') && csv.includes('""offsetMs"":30'));
  db.close();
});

test('rejects extra personal fields, cross-origin posts, and oversized or rate-limited uploads', async () => {
  const env = {
    STATS: { prepare: () => assert.fail('Rejected requests must not reach D1.') },
    INGEST_LIMIT: { limit: async () => ({ success: true }) }
  };
  const endpoint = origin + path;
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const payload = {
    sessionId: crypto.randomUUID(), prototype: 'frog-fireball', version: '1.0.0',
    batch: 0, playTimeMs: 20, finished: false, events: []
  };
  const check = async (expected, overrides, bindings = env) => {
    const request = new Request(endpoint, { method: 'POST', headers, ...overrides });
    assert.equal((await worker.fetch(request, bindings)).status, expected);
  };
  await check(400, { body: JSON.stringify({ ...payload, email: 'player@example.invalid' }) });
  await check(400, { body: JSON.stringify({ ...payload, events: [['settings', 0, { fingerprint: 'x' }]] }) });
  await check(403, { headers: { ...headers, Origin: 'https://example.invalid' }, body: '{}' });
  await check(413, { body: ' '.repeat(16_385) });
  await check(413, { body: '{}', headers: { ...headers, 'Content-Length': '16385' } });
  await check(429, { body: '{}' }, { ...env, INGEST_LIMIT: { limit: async () => ({ success: false }) } });
  assert.equal((await worker.fetch(new Request(endpoint), env)).status, 405);
  assert.equal((await worker.fetch(new Request(origin + '/api/export'), env)).status, 404);
});

// Watch may be enabled after checkpoints have already accumulated. No part
// of that run may have reached the endpoint before we can discard it.
test('deferred moon sessions stay in memory and can be discarded after checkpoints', () => {
  const requests = [];
  const listeners = new Map();
  const window = { addEventListener: (type, callback) => listeners.set(type, callback) };
  const document = { hidden: false, addEventListener: () => {} };
  let tick;
  let now = 0;
  runInNewContext(readFileSync(new URL('./session.js', import.meta.url), 'utf8'), {
    window, document, location: { hostname: 'localhost' }, crypto, AbortSignal,
    performance: { now: () => now },
    setInterval: callback => { tick = callback; },
    fetch: async (_url, options) => {
      requests.push(JSON.parse(options.body));
      return { ok: true };
    }
  });

  const tracker = window.createParryTelemetry('moon-parry', '1.0.0', () => ({ stage: 1 }), { defer: true });
  tracker.start();
  for (let i = 0; i < 40; i++) tracker.event('parryStart', { offset: -170 });
  now += 20_000;
  tick();
  assert.equal(requests.length, 0);
  tracker.discard();
  listeners.get('pagehide')({ persisted: false });
  assert.equal(requests.length, 0);

  tracker.start();
  tracker.event('parryStart', { offset: -30 });
  tracker.event('parried', { offset: -30 });
  now += 1000;
  tracker.finish();
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].events.at(-1), ['parried', 1, -30]);
});

// A single Swarm press can catch multiple flies across checkpoint batches.
test('exports Swarm rules, pattern mode, and every fly offset under one successful press', () => {
  const row = { session_id: crypto.randomUUID(), prototype: 'swarm-parry', version: '1.0.0' };
  const makeBatch = (batch, events) => ({
    ...row, batch, play_time_ms: 1000 * (batch + 1), finished: batch === 1, events: JSON.stringify(events)
  });
  const first = makeBatch(0, [
    ['settings', 0, { rules: 'health', pattern: 'pattern' }],
    ['press', 1, -15], ['parried', 1, [-20]]
  ]);
  const last = makeBatch(1, [['parried', 1, [-48]], ['hit'], ['press', 2, 70]]);
  const csv = sessionsCsv([last, first]);
  assert.ok(csv.includes('"2000","true","0","","1","1","1"'));
  assert.ok(csv.includes('""offsetsMs"":[-20,-48]'));
  assert.ok(csv.includes('""offsetMs"":70'));
  assert.ok(csv.endsWith(',"health","pattern","","","",""\r\n'));
});

// Only the documented manual boss events and their known phase/gear values
// can enter D1. A Watch marker or additional payload changes the valid shape.
test('validates boss context and exports the ordered events', async () => {
  const submitted = [];
  const env = {
    STATS: { prepare: () => ({ bind: (...args) => ({ run: () => submitted.push(args) }) }) },
    INGEST_LIMIT: { limit: async () => ({ success: true }) }
  };
  const context = ['boss', 200, 'parry', 1, 4, 'shield', -40];
  const batch = {
    sessionId: crypto.randomUUID(), prototype: 'boss-parry', version: '1.0.0', batch: 0, playTimeMs: 300,
    finished: true, events: [
      ['boss', 0, 'start', 0, 0, 'none', null],
      ['boss', 100, 'gear', 0, 3, 'shield', null],
      ['press', 1, -45], ['parried', 1, -40], context,
      ['boss', 300, 'won', 1, 7, 'shield', null]
    ]
  };
  async function send(payload) {
    return worker.fetch(new Request(origin + path, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    }), env);
  }
  assert.equal((await send(batch)).status, 204);
  assert.equal((await send({ ...batch, events: [[...context, true]] })).status, 400);
  assert.equal((await send({ ...batch, events: [['boss', 200, 'parry', 0, 4, 'shield', -40]] })).status, 400);
  assert.equal((await send({ ...batch, events: [['boss', 200, 'parry', 1, 4, 'unknown', -40]] })).status, 400);
  assert.equal((await send({ ...batch, prototype: 'swarm-parry' })).status, 400);
  assert.equal(submitted.length, 1);
  const [session_id, prototype, version, part, play_time_ms, finished, events] = submitted[0];
  const csv = sessionsCsv([{ session_id, prototype, version, batch: part, play_time_ms, finished, events }]);
  assert.ok(csv.includes('""name"":""parry"",""boss"":1,""phase"":4,""gear"":""shield"",""offsetMs"":-40'));
  assert.ok(csv.includes('""name"":""won"",""boss"":1,""phase"":7'));
});

// The boss flag is meaningful on the Pond's fourth phase only. The export
// should keep the cleared level and the duck events in the same act.
test('validates and exports Pond clears and duck-boss events', async () => {
  const writes = [];
  const env = {
    STATS: { prepare: () => ({ bind: (...args) => ({ run: () => writes.push(args) }) }) },
    INGEST_LIMIT: { limit: async () => ({ success: true }) }
  };
  const batch = {
    sessionId: crypto.randomUUID(), prototype: 'pond-act', version: '1.0.0', batch: 0,
    playTimeMs: 2300, finished: true,
    events: [['pond', 500, 'cleared', 2, false, null], ['pond', 1600, 'parry', 3, true, -32]]
  };
  function send(body) {
    return worker.fetch(new Request(origin + path, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }), env);
  }
  assert.equal((await send(batch)).status, 204);
  assert.equal((await send({ ...batch, events: [['pond', 1200, 'phase', 3, false, null]] })).status, 400);
  assert.equal((await send({ ...batch, events: [['pond', 1600, 'parry', 3, true, -32, true]] })).status, 400);
  assert.equal((await send({ ...batch, prototype: 'boss-parry' })).status, 400);
  assert.equal(writes.length, 1);
  const [session_id, prototype, version, part, play_time_ms, finished, events] = writes[0];
  const csv = sessionsCsv([{ session_id, prototype, version, batch: part, play_time_ms, finished, events }]);
  assert.ok(csv.includes('""name"":""cleared"",""phase"":2,""boss"":false'));
  assert.ok(csv.includes('""name"":""parry"",""phase"":3,""boss"":true,""offsetMs"":-32'));
});

// Flow and points are only meaningful on some events, so a batch that puts
// them elsewhere is a recorder bug and should not reach the database.
test('validates and exports Surrounded strikes', async () => {
  const writes = [];
  const env = {
    STATS: { prepare: () => ({ bind: (...args) => ({ run: () => writes.push(args) }) }) },
    INGEST_LIMIT: { limit: async () => ({ success: true }) }
  };
  const batch = {
    sessionId: crypto.randomUUID(), prototype: 'surrounded-parry', version: '1.0.0', batch: 0,
    playTimeMs: 2300, finished: true,
    events: [['surrounded', 500, 'parry', 1, 4, -32, null], ['surrounded', 1600, 'strike', 1, 4, null, 320]]
  };
  function send(body) {
    return worker.fetch(new Request(origin + path, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }), env);
  }
  assert.equal((await send(batch)).status, 204);
  assert.equal((await send({ ...batch, events: [['surrounded', 500, 'parry', 1, 4, null, null]] })).status, 400);
  assert.equal((await send({ ...batch, events: [['surrounded', 500, 'hit', 1, 4, null, 10]] })).status, 400);
  assert.equal((await send({ ...batch, prototype: 'pond-act' })).status, 400);
  const [session_id, prototype, version, part, play_time_ms, finished, events] = writes[0];
  const csv = sessionsCsv([{ session_id, prototype, version, batch: part, play_time_ms, finished, events }]);
  assert.ok(csv.includes('""name"":""strike"",""crowd"":1,""flow"":4,""offsetMs"":null,""points"":320'));
});

// Runs the real recorder into the real Worker, so the browser and the server
// can't drift apart on what a roguelike run looks like.
test('records, validates and exports a roguelike run', async () => {
  const writes = [], sent = [];
  const env = {
    STATS: { prepare: () => ({ bind: (...args) => ({ run: () => writes.push(args) }) }) },
    INGEST_LIMIT: { limit: async () => ({ success: true }) }
  };
  const send = body => worker.fetch(new Request(origin + path, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  }), env);
  const core = readFileSync(new URL('../roguelike-parry/index.html', import.meta.url), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
  const rules = {};
  runInNewContext(core, rules);
  const window = { addEventListener: () => {} };
  runInNewContext(readFileSync(new URL('./session.js', import.meta.url), 'utf8'), {
    window, document: { hidden: false, addEventListener: () => {} }, location: { hostname: 'localhost' }, crypto, AbortSignal,
    performance: { now: () => 1000 }, setInterval: () => {}, fetch: async (_url, options) => { sent.push(JSON.parse(options.body)); return { ok: true }; }
  });
  const stats = window.createParryTelemetry('roguelike-parry', '1.0.0', () => ({
    ...rules.RogueParry.DEFAULTS, difficulty: 'Normal', reward: 'extra', startWave: 1, startLevels: 0
  }));
  const offered = Object.keys(rules.RogueParry.UPGRADES);
  const rogue = (name, data) => stats.event('rogue', { name, watch: false, wave: 2, hearts: 6, data });
  stats.start();
  rogue('wave', {});
  // Every upgrade the game can offer has to be one the Worker knows.
  for (const id of offered) rogue('picked', { id, plus: 1, offered: [id] });
  for (const by of ['club', 'arrow', 'pot', 'charge', 'moon']) rogue('hit', { by, hp: 3 });
  rogue('gameOver', { bestCombo: 9 });
  stats.finish();
  assert.equal(sent.length, 1);
  const [batch] = sent;
  assert.equal((await send(batch)).status, 204);
  const event = batch.events.find(e => e[2] === 'picked');
  for (const bad of [[...event, 1], event.with(4, 'nope'), event.with(6, null), event.with(3, 7)]) {
    assert.equal((await send({ ...batch, events: [bad] })).status, 400);
  }
  assert.equal((await send({ ...batch, prototype: 'pond-act' })).status, 400);
  const [session_id, prototype, version, part, play_time_ms, finished, events] = writes[0];
  const csv = sessionsCsv([{ session_id, prototype, version, batch: part, play_time_ms, finished, events }]);
  assert.ok(csv.includes('""name"":""hit"",""wave"":2,""what"":""moon"",""number"":3'));
});

/** An in-memory database with every migration, behind the same calls as D1. */
function feedbackEnv() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0001_sessions.sql', '0002_feedback.sql']) {
    db.exec(readFileSync(new URL('./migrations/' + file, import.meta.url), 'utf8'));
  }
  const prepare = sql => ({ bind: (...values) => ({ run: () => db.prepare(sql).run(...values) }) });
  const env = {
    STATS: { prepare, batch: async statements => statements.map(s => s.run()) },
    INGEST_LIMIT: { limit: async () => assert.fail('Feedback must not use up the stats limit.') },
    FEEDBACK_LIMIT: { limit: async () => ({ success: true }) }
  };
  const send = async (body, headers = {}) => (await worker.fetch(new Request(origin + '/api/feedback', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
  }), env)).status;
  return { db, env, send };
}

test('feedback replaces earlier answers, leaves the order alone for a lone comment, and can be deleted', async () => {
  const { db, send } = feedbackEnv();
  const visitorId = crypto.randomUUID();
  const comment = { prototype: 'goblin-training', best: 'slow time', worst: '', fix: '' };
  const count = table => db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;

  assert.equal(await send({ visitorId, nickname: '', ranking: ['moon-parry', 'sword-parry'], comments: [] }), 204);
  assert.equal(await send({ visitorId, nickname: 'Tad', ranking: null, comments: [comment] }), 204);
  assert.equal(await send({ visitorId, nickname: 'Tad', ranking: null, comments: [{ ...comment, worst: 'a\nb' }] }), 204);
  assert.deepEqual(JSON.parse(db.prepare('SELECT ranking FROM feedback_rankings').get().ranking), ['moon-parry', 'sword-parry']);
  assert.equal(count('feedback_comments'), 1);
  assert.equal(db.prepare('SELECT worst FROM feedback_comments').get().worst, 'a\nb');

  // Someone else's blank answers must not touch this visitor's.
  const blank = { ...comment, best: ' ' };
  assert.equal(await send({ visitorId: crypto.randomUUID(), nickname: '', ranking: [], comments: [blank] }), 204);
  assert.equal(count('feedback_comments') + count('feedback_rankings'), 2);
  assert.equal(await send({ visitorId, nickname: '', ranking: [], comments: [blank] }), 204);
  assert.equal(count('feedback_comments') + count('feedback_rankings'), 0);
});

test('feedback refuses long text, unknown games, repeats, extra fields, other sites and floods', async () => {
  const { db, env, send } = feedbackEnv();
  const good = { visitorId: crypto.randomUUID(), nickname: '', ranking: ['moon-parry'], comments: [] };
  const comment = { prototype: 'moon-parry', best: 'x', worst: '', fix: '' };
  for (const bad of [
    { ...good, email: 'player@example.invalid' },
    { ...good, nickname: 'x'.repeat(25) },
    { ...good, ranking: ['moon-parry', 'moon-parry'] },
    { ...good, ranking: ['nope'] },
    { ...good, visitorId: 'me' },
    { ...good, comments: [{ ...comment, best: 'x'.repeat(281) }] },
    { ...good, comments: [{ ...comment, best: 'a\u0000b' }] },
    { ...good, comments: [comment, comment] }
  ]) assert.equal(await send(bad), 400);
  assert.equal(await send(good, { Origin: 'https://example.invalid' }), 403);
  assert.equal(await send({ ...good, nickname: 'x'.repeat(33_000) }), 413);
  env.FEEDBACK_LIMIT.limit = async () => ({ success: false });
  assert.equal(await send(good), 429);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM feedback_rankings').get().n, 0);
});

test('exports feedback without live formulas and ranks games by duels won', () => {
  const ranking = (visitor_id, order) => ({ visitor_id, nickname: '', ranking: JSON.stringify(order), updated_on: '2027-01-02' });
  const rankings = [ranking('a', ['moon-parry', 'sword-parry', 'pond-act']), ranking('b', ['sword-parry', 'pond-act'])];
  const csv = feedbackCsv(rankings, [{
    visitor_id: 'a', prototype: 'moon-parry', nickname: '=Tad', best: '=HYPERLINK("x")', worst: 'said "no"', fix: '', updated_on: '2027-01-03'
  }]);
  assert.equal(csv.trim().split('\r\n').length, 6);
  assert.ok(csv.includes(`"a","'=Tad","moon-parry","1","3","'=HYPERLINK(""x"")","said ""no""","","2027-01-03"`));
  // Sword won 2 of its 3 duels. Moon won both of its own.
  assert.deepEqual(rankingCsv(rankings).trim().split('\r\n').slice(1), [
    '"moon-parry","100","1","1","0"', '"sword-parry","67","2","1","0"', '"pond-act","0","2","0","2"'
  ]);
});

// The game list exists in the page, the browser script and the Worker. A card
// missing from one of them would fail only when a visitor tried to send it.
test('every card on the main page can be ranked and stored', async () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const cards = [...page.matchAll(/data-game="([^"]+)"/g)].map(match => match[1]);
  const window = {};
  runInNewContext(readFileSync(new URL('./feedback.js', import.meta.url), 'utf8'), { window, location: { hostname: 'localhost' }, crypto });
  assert.deepEqual(Object.keys(window.parryFeedback.games), cards);
  assert.equal(await feedbackEnv().send({ visitorId: crypto.randomUUID(), nickname: '', ranking: cards, comments: [] }), 204);
});
