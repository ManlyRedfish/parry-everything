import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import worker from './worker.js';
import { sessionsCsv } from './export-csv.mjs';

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
  assert.ok(csv.endsWith(',"health","pattern","","",""\r\n'));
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
