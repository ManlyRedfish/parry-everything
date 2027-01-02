import { serveGame } from './game-route.mjs';

const maxBytes = 16 * 1024;
const maxEvents = 24;
const version = '1.0.0';
const common = [
  'windupMs', 'windupJitterMs', 'idleMs', 'idleJitterMs', 'parryActiveMs', 'lateGraceMs',
  'parryCooldownMs', 'perfectMs', 'playerHealth', 'parriesToWin', 'recoveryMs', 'staggerMs',
  'hitStopMs', 'hitStopOnHitMs', 'screenShake', 'volume', 'showTimingRing', 'showTimingBar'
];
const actControls = [
  'showTimingRing', 'shakeEnabled', 'muted', 'parryActiveMs', 'lateGraceMs',
  'parryCooldownMs', 'perfectMs', 'playerHealth'
];
const controls = new Map([
  ['sword-parry', [...common, 'swingMs']],
  ['frog-fireball', [...common, 'flightMs', 'perfectDamage', 'perfectHitStopMs', 'speedUpPct', 'minWindupMs', 'difficulty']],
  ['rhythm-parry', [
    'bpm', 'density', 'approachBeats', 'bars', 'perfectMs', 'goodMs', 'whiffCooldownMs', 'audioOffsetMs',
    'volume', 'onBeat', 'music', 'callNotes', 'layers', 'beatGrid', 'beatPulse', 'timingBar'
  ]],
  ['moon-parry', ['showTimingRing', 'shakeEnabled', 'muted', 'stage']],
  ['boss-parry', actControls],
  ['pond-act', actControls],
  ['surrounded-parry', [
    'parryActiveMs', 'lateGraceMs', 'perfectMs', 'recoverMs', 'whiffMs', 'whiffFlowLoss', 'flowMax',
    'strikeMinFlow', 'chargeMs', 'strikeRestMs', 'ringSize', 'crowd1', 'crowd2', 'crowd3', 'playerHealth',
    'hitShieldMs', 'gapCalmMs', 'gapFastMs', 'gapReadMs', 'hesitatePct', 'doubleGapMs', 'showCue', 'showTarget',
    'reduceShake', 'hitLossPct', 'firstSlowPct', 'difficulty', 'pace', 'music'
  ]],
  ['roguelike-parry', [
    'blockMs', 'perfectMs', 'graceMs', 'missWaitMs', 'ring', 'hearts', 'walk', 'safeMs', 'meterNeed', 'meterGrow',
    'perfectFill', 'flyFill', 'pacePct', 'difficulty', 'reward', 'startWave', 'startLevels'
  ]],
  ['swarm-parry', [
    'parryActiveMs', 'lateGraceMs', 'recoverMs', 'whiffMs', 'travelMs', 'swarmStart', 'growEveryWaves',
    'swarmMax', 'spreadMs', 'stragglerPct', 'gapMs', 'gapFloorMs', 'speedUpPct', 'patternUnitMs',
    'patternUnitFloorMs', 'patternSpreadMs', 'feintStopMs', 'showPatternName', 'playerHealth',
    'hitShieldMs', 'comboStep', 'whiffBreaksCombo', 'showWaveArcs', 'reduceShake', 'rules', 'pattern'
  ]]
]);
const flags = new Set([
  'showTimingRing', 'showTimingBar', 'onBeat', 'music', 'callNotes', 'layers', 'beatGrid', 'beatPulse',
  'timingBar', 'shakeEnabled', 'muted', 'showPatternName', 'whiffBreaksCombo', 'showWaveArcs', 'reduceShake', 'showCue', 'showTarget'
]);
const difficulties = new Set(['Easy', 'Normal', 'Hard', 'Evil', 'Custom']);
const bossEvents = new Set(['start', 'phase', 'parry', 'hit', 'failed', 'gear', 'won']);
const pondEvents = new Set(['start', 'phase', 'parry', 'hit', 'failed', 'cleared', 'won']);
const surroundedEvents = new Set(['start', 'phase', 'parry', 'whiff', 'hit', 'strike', 'gameOver', 'won']);
const rogueUpgrades = new Set(['splitter', 'boomerang', 'bullet', 'shock', 'greedy', 'pinball', 'glass', 'hop']);
const rogueHits = new Set(['club', 'arrow', 'pot', 'charge', 'moon']);
const bossGear = new Set(['none', 'helmet', 'shield', 'gloves']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Every card on the main page, including the three Godot games without stats.
// Keep in step with the list in feedback.js.
const feedbackGames = new Set([...controls.keys(), 'goblin-training', 'frog-survival', 'frog-parries-the-universe']);
const maxFeedbackBytes = 32 * 1024; // Ten full comments fit, even in scripts that use three bytes a letter.
const maxText = 280;
const maxNickname = 24;
const fields = ['sessionId', 'prototype', 'version', 'batch', 'playTimeMs', 'finished', 'events'];

function exactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function integer(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function validEvent(event, keys, playTimeMs, prototype) {
  if (!Array.isArray(event)) return false;
  switch (event[0]) {
    case 'hit':
      return event.length === 1;
    case 'press':
      return event.length === 3 && integer(event[1], 1, 1_000_000) &&
        (event[2] === null || integer(event[2], -5000, 5000));
    case 'parried': {
      if (event.length !== 3 || !integer(event[1], 1, 1_000_000)) return false;
      const offset = event[2];
      if (prototype !== 'swarm-parry') return integer(offset, -5000, 5000);
      return Array.isArray(offset) && offset.length > 0 && offset.length <= 16 &&
        offset.every(ms => integer(ms, -5000, 5000));
    }
    case 'boss': {
      const [, time, name, boss, phase, gear, offset] = event;
      return prototype === 'boss-parry' && event.length === 7 && integer(time, 0, playTimeMs) &&
        bossEvents.has(name) && integer(phase, 0, 7) && boss === Math.floor(phase / 4) &&
        bossGear.has(gear) && (name === 'parry' ? integer(offset, -5000, 5000) : offset === null);
    }
    case 'pond': {
      const [, time, name, phase, boss, offset] = event;
      return prototype === 'pond-act' && event.length === 6 && integer(time, 0, playTimeMs) &&
        pondEvents.has(name) && integer(phase, 0, 3) && boss === (phase === 3) &&
        (name === 'parry' ? integer(offset, -5000, 5000) : offset === null);
    }
    case 'surrounded': {
      // flow describes parries and strikes. points is what a strike banked,
      // what a hit lost, or the final score, so cashing in can be compared
      // with riding the flow.
      const [, time, name, crowd, flow, offset, points] = event;
      return prototype === 'surrounded-parry' && event.length === 7 && integer(time, 0, playTimeMs) &&
        surroundedEvents.has(name) && integer(crowd, 0, 3) &&
        (name === 'parry' || name === 'strike' ? integer(flow, 0, 20) : flow === null) &&
        (name === 'parry' ? integer(offset, -5000, 5000) : offset === null) &&
        (['strike', 'hit', 'gameOver', 'won'].includes(name) ? integer(points, 0, 10_000_000) : points === null);
    }
    case 'rogue': {
      const [, time, name, wave, what, number, offered] = event;
      if (prototype !== 'roguelike-parry' || event.length !== 7 || !integer(time, 0, playTimeMs) ||
          !integer(wave, 1, 6) || !integer(number, 0, 100_000)) return false;
      if (name === 'picked') {
        return rogueUpgrades.has(what) && Array.isArray(offered) && offered.length <= 3 && noRepeats(offered) &&
          offered.includes(what) && offered.every(id => rogueUpgrades.has(id));
      }
      return offered === null && (name === 'hit' ? rogueHits.has(what) : ['wave', 'gameOver', 'won'].includes(name) && what === null);
    }
    case 'settings': {
      const settings = event[2];
      return event.length === 3 && integer(event[1], 0, playTimeMs) && exactKeys(settings, keys) &&
        keys.every(key => {
          if (key === 'rules') return settings[key] === 'ko' || settings[key] === 'health';
          if (key === 'pattern') return settings[key] === 'random' || settings[key] === 'pattern';
          if (key === 'pace') return settings[key] === 'flow' || settings[key] === 'read';
          if (key === 'reward') return settings[key] === 'extra' || settings[key] === 'strong';
          if (key === 'difficulty') return difficulties.has(settings[key]);
          if (flags.has(key)) return typeof settings[key] === 'boolean';
          if (key === 'stage') return integer(settings[key], 1, 4);
          const minimum = key === 'audioOffsetMs' ? -50 : 0;
          return typeof settings[key] === 'number' && settings[key] >= minimum && settings[key] <= 5000;
        });
    }
    default:
      return false;
  }
}

function validBatch(value) {
  if (!exactKeys(value, fields)) return false;
  const keys = controls.get(value.prototype);
  return keys && value.version === version && typeof value.sessionId === 'string' && uuid.test(value.sessionId) &&
    integer(value.batch, 0, 1_000_000) && integer(value.playTimeMs, 0, 86_400_000) &&
    typeof value.finished === 'boolean' && Array.isArray(value.events) && value.events.length <= maxEvents &&
    value.events.every(event => validEvent(event, keys, value.playTimeMs, value.prototype));
}

/** Plain text only: a string within its limit, with no control characters except line breaks and tabs. */
function text(value, max) {
  return typeof value === 'string' && value.length <= max && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value);
}

/**
 * Checks what a visitor chose to send. ranking is best to worst, or null when
 * only a comment was sent. Unknown fields are refused, so nothing extra about
 * a person can be stored by accident.
 */
function validFeedback(value) {
  return exactKeys(value, ['visitorId', 'nickname', 'ranking', 'comments']) &&
    typeof value.visitorId === 'string' && uuid.test(value.visitorId) && text(value.nickname, maxNickname) &&
    (value.ranking === null || (Array.isArray(value.ranking) && noRepeats(value.ranking) &&
      value.ranking.every(id => feedbackGames.has(id)))) &&
    Array.isArray(value.comments) && value.comments.length <= feedbackGames.size &&
    value.comments.every(c => exactKeys(c, ['prototype', 'best', 'worst', 'fix']) && feedbackGames.has(c.prototype) &&
      text(c.best, maxText) && text(c.worst, maxText) && text(c.fix, maxText)) &&
    noRepeats(value.comments.map(c => c.prototype));
}

function noRepeats(list) {
  return new Set(list).size === list.length;
}

/**
 * The statements that store one visitor's answers. Each replaces that visitor's
 * earlier answer. An empty order or a blank comment deletes it instead, which
 * is how the page's "Delete my answers" button works.
 */
function feedbackStatements(db, { visitorId, nickname, ranking, comments }) {
  const statements = [];
  if (ranking?.length) {
    statements.push(db.prepare(
      "INSERT INTO feedback_rankings (visitor_id, nickname, ranking, updated_on) VALUES (?, ?, ?, date('now')) " +
      'ON CONFLICT (visitor_id) DO UPDATE SET nickname = excluded.nickname, ranking = excluded.ranking, updated_on = excluded.updated_on'
    ).bind(visitorId, nickname, JSON.stringify(ranking)));
  } else if (ranking) {
    statements.push(db.prepare('DELETE FROM feedback_rankings WHERE visitor_id = ?').bind(visitorId));
  }
  for (const { prototype, best, worst, fix } of comments) {
    statements.push(best.trim() || worst.trim() || fix.trim()
      ? db.prepare(
        "INSERT INTO feedback_comments (visitor_id, prototype, nickname, best, worst, fix, updated_on) VALUES (?, ?, ?, ?, ?, ?, date('now')) " +
        'ON CONFLICT (visitor_id, prototype) DO UPDATE SET nickname = excluded.nickname, best = excluded.best, ' +
        'worst = excluded.worst, fix = excluded.fix, updated_on = excluded.updated_on'
      ).bind(visitorId, prototype, nickname, best, worst, fix)
      : db.prepare('DELETE FROM feedback_comments WHERE visitor_id = ? AND prototype = ?').bind(visitorId, prototype));
  }
  return statements;
}

function reply(status, extraHeaders = {}) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } });
}

// Content-Length is only an early rejection hint. Count actual bytes so
// requests with a streamed body must satisfy the same limit.
async function readBody(request, limit = maxBytes) {
  if (Number(request.headers.get('Content-Length')) > limit) return reply(413);
  if (!request.body) return reply(400);
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        await reader.cancel();
        return reply(413);
      }
      bytes.set(value, size);
      size += value.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  } catch {
    return reply(400);
  } finally {
    reader.releaseLock();
  }
}

export default {
  /** Receives gameplay batches and visitor feedback, or forwards the Godot game request. */
  async fetch(request, env) {
    const url = new URL(request.url);
    // Game requests bypass the stats handler and its D1 and rate limit bindings.
    if (url.pathname === '/game' || url.pathname.startsWith('/game/')) return serveGame(request);
    const isFeedback = url.pathname === '/api/feedback';
    if (!isFeedback && url.pathname !== '/api/session') return reply(404);
    if (request.method !== 'POST') return reply(405, { Allow: 'POST' });
    if (request.headers.get('Origin') !== url.origin ||
        !/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) return reply(403);

    try {
      // A single key per Cloudflare location bounds the endpoint even when
      // a script changes session IDs. The app never reads client IPs.
      // Feedback has its own, lower limit, so someone flooding the comment box
      // can't stop gameplay stats, and the other way round.
      const { success } = isFeedback
        ? await env.FEEDBACK_LIMIT.limit({ key: 'feedback' })
        : await env.INGEST_LIMIT.limit({ key: 'session-ingest' });
      if (!success) return reply(429, { 'Retry-After': '60' });
      if (isFeedback) {
        const feedback = await readBody(request, maxFeedbackBytes);
        if (feedback instanceof Response) return feedback;
        if (!validFeedback(feedback)) return reply(400);
        const statements = feedbackStatements(env.STATS, feedback);
        // One batch is one transaction: an order never arrives without its comments.
        if (statements.length) await env.STATS.batch(statements);
        return reply(204);
      }
      const batch = await readBody(request);
      if (batch instanceof Response) return batch;
      if (!validBatch(batch)) return reply(400);

      // The unique batch key makes concurrent and out-of-order retries safe.
      await env.STATS.prepare(
        'INSERT INTO session_batches (session_id, prototype, version, batch, play_time_ms, finished, events) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (session_id, prototype, version, batch) DO NOTHING'
      ).bind(batch.sessionId, batch.prototype, batch.version, batch.batch, batch.playTimeMs,
        Number(batch.finished), JSON.stringify(batch.events)).run();
      return reply(204);
    } catch {
      // The browser can retry a temporary binding failure. Avoid logging
      // request metadata or contents, including failed validation attempts.
      return reply(503);
    }
  }
};
