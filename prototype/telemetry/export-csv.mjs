import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const columns = [
  'session_id', 'prototype', 'version', 'play_time_ms', 'run_ended', 'missing_batches',
  'difficulty_started', 'hits_taken', 'successful_parries', 'missed_parries', 'parry_attempts', 'slider_settings', 'rules', 'pattern_mode', 'boss_events', 'pond_events', 'surrounded_events'
];

function csvLine(values) {
  return values.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',') + '\r\n';
}

/** Merge immutable, possibly out-of-order batches into one CSV row per run. */
export function sessionsCsv(rows) {
  const sessions = new Map();
  for (const row of rows) {
    const key = [row.session_id, row.prototype, row.version].join('/');
    if (!sessions.has(key)) sessions.set(key, []);
    sessions.get(key).push(row);
  }

  const lines = [csvLine(columns)];
  for (const batches of sessions.values()) {
    batches.sort((a, b) => a.batch - b.batch);
    const first = batches[0];
    const last = batches.at(-1);
    const swarm = first.prototype === 'swarm-parry';
    const attempts = new Map();
    const settings = [];
    const bossEvents = [];
    const pondEvents = [];
    const surroundedEvents = [];
    let hits = 0;
    let successes = 0;
    for (const batch of batches) {
      for (const entry of JSON.parse(batch.events)) {
        const [type, number, value] = entry;
        if (type === 'press' || type === 'parried') {
          const prior = attempts.get(number);
          if (type === 'parried') {
            if (swarm) {
              // Each fly adds an offset to the same press. Count the input
              // once, including when its catches span several batches.
              if (prior?.parried) prior.offsetsMs.push(...value);
              else {
                attempts.set(number, { attempt: number, offsetMs: value[0], parried: true, offsetsMs: value });
                successes++;
              }
            } else {
              attempts.set(number, { attempt: number, offsetMs: value, parried: true });
              successes++;
            }
          } else if (!prior) {
            attempts.set(number, { attempt: number, offsetMs: value, parried: false });
          }
        } else if (type === 'hit') {
          hits++;
        } else if (type === 'boss') {
          const [, , , boss, phase, gear, offsetMs] = entry;
          bossEvents.push({ playTimeMs: number, name: value, boss, phase, gear, offsetMs });
        } else if (type === 'pond') {
          const [, , , phase, boss, offsetMs] = entry;
          pondEvents.push({ playTimeMs: number, name: value, phase, boss, offsetMs });
        } else if (type === 'surrounded') {
          const [, , , crowd, flow, offsetMs, points] = entry;
          surroundedEvents.push({ playTimeMs: number, name: value, crowd, flow, offsetMs, points });
        } else if (type === 'settings') {
          settings.push({ playTimeMs: number, values: value });
        }
      }
    }
    const ordered = [...attempts.values()].sort((a, b) => a.attempt - b.attempt);
    const misses = ordered.filter(attempt => !attempt.parried).length;
    lines.push(csvLine([
      first.session_id, first.prototype, first.version, last.play_time_ms, Boolean(last.finished),
      last.batch + 1 - batches.length, first.batch === 0 ? (settings[0]?.values.difficulty ?? '') : '',
      hits, successes, misses,
      JSON.stringify(ordered), JSON.stringify(settings),
      swarm ? (settings[0]?.values.rules ?? '') : '', swarm ? (settings[0]?.values.pattern ?? '') : '',
      first.prototype === 'boss-parry' ? JSON.stringify(bossEvents) : '',
      first.prototype === 'pond-act' ? JSON.stringify(pondEvents) : '',
      first.prototype === 'surrounded-parry' ? JSON.stringify(surroundedEvents) : ''
    ]));
  }
  return lines.join('');
}

/** Uses Cloudflare CLI credentials and a read-only, bounded-size SQL query. */
function readRows(databaseId, local) {
  const cli = fileURLToPath(new URL('../../node_modules/.bin/cf', import.meta.url));
  const project = new URL('../../', import.meta.url);
  function query(sql) {
    const args = ['d1', 'raw', databaseId, '--quiet', '--sql', sql];
    if (local) args.push('--local');
    const response = JSON.parse(execFileSync(cli, args, { cwd: project, encoding: 'utf8' }));
    if (!response[0]?.success) throw new Error('Cloudflare D1 query failed.');
    return response[0].results;
  }

  // Freeze the high-water mark so newly arriving uploads cannot lengthen
  // or shift the export. Keyset pages stay small even with large batches.
  const [[end]] = query('SELECT COALESCE(MAX(id), 0) FROM session_batches').rows;
  const rows = [];
  let cursor = 0;
  while (cursor < end) {
    const page = query(
      'SELECT id, session_id, prototype, version, batch, play_time_ms, finished, events ' +
      'FROM session_batches WHERE id > ' + cursor + ' AND id <= ' + end + ' ORDER BY id LIMIT 50'
    );
    if (!page.rows.length) break;
    for (const row of page.rows) rows.push(Object.fromEntries(page.columns.map((key, i) => [key, row[i]])));
    cursor = page.rows.at(-1)[0];
  }
  return rows;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const local = args[0] === '--local';
  const databaseId = local ? '00000000-0000-4000-8000-000000000001' : args[0];
  if (args.length !== 1 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId ?? '')) {
    console.error('Usage: node prototype/telemetry/export-csv.mjs DATABASE_UUID|--local');
    process.exitCode = 1;
  } else {
    process.stdout.write(sessionsCsv(readRows(databaseId, local)));
  }
}
