import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const columns = [
  'session_id', 'prototype', 'version', 'play_time_ms', 'run_ended', 'missing_batches',
  'difficulty_started', 'hits_taken', 'successful_parries', 'missed_parries', 'parry_attempts', 'slider_settings', 'rules', 'pattern_mode', 'boss_events', 'pond_events', 'surrounded_events', 'rogue_events'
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
    const rogueEvents = [];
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
        } else if (type === 'rogue') {
          const [, , , wave, what, count, offered] = entry;
          rogueEvents.push({ playTimeMs: number, name: value, wave, what, number: count, offered });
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
      first.prototype === 'surrounded-parry' ? JSON.stringify(surroundedEvents) : '',
      first.prototype === 'roguelike-parry' ? JSON.stringify(rogueEvents) : ''
    ]));
  }
  return lines.join('');
}

/**
 * Comments are typed by strangers. Excel and Sheets run a cell that starts with
 * one of these characters as a formula, so an apostrophe makes it plain text.
 */
function typedText(value) {
  return /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
}

/**
 * One row for each game a visitor ranked or commented on. rank 1 is their best,
 * and ranked_of is how many games they ranked, since second of two and second
 * of ten mean different things.
 */
export function feedbackCsv(rankings, comments) {
  const rows = new Map();
  const row = (from, prototype) => {
    const key = from.visitor_id + '/' + prototype;
    if (!rows.has(key)) {
      rows.set(key, { visitor: from.visitor_id, nickname: from.nickname, prototype, rank: '', of: '', best: '', worst: '', fix: '', day: '' });
    }
    const found = rows.get(key);
    if (from.updated_on > found.day) { found.day = from.updated_on; found.nickname = from.nickname; }
    return found;
  };
  for (const entry of rankings) {
    const order = JSON.parse(entry.ranking);
    order.forEach((prototype, i) => Object.assign(row(entry, prototype), { rank: i + 1, of: order.length }));
  }
  for (const entry of comments) {
    Object.assign(row(entry, entry.prototype), { best: entry.best, worst: entry.worst, fix: entry.fix });
  }
  return csvLine(['visitor_id', 'nickname', 'prototype', 'rank', 'ranked_of', 'best_moment', 'worst_moment', 'would_change', 'updated_on']) +
    [...rows.values()].map(r => csvLine([
      r.visitor, typedText(r.nickname), r.prototype, r.rank, r.of, typedText(r.best), typedText(r.worst), typedText(r.fix), r.day
    ])).join('');
}

/**
 * The combined order, best first. People rank different games, so an average
 * place would be unfair: last of two looks better than third of ten. Instead
 * each ranking counts as small duels, where a game beats every game placed
 * below it, and win_percent is the share of its duels that it won.
 */
export function rankingCsv(rankings) {
  const games = new Map();
  for (const entry of rankings) {
    const order = JSON.parse(entry.ranking);
    order.forEach((prototype, i) => {
      if (!games.has(prototype)) games.set(prototype, { prototype, people: 0, wins: 0, duels: 0, first: 0, last: 0 });
      const game = games.get(prototype);
      game.people++;
      game.wins += order.length - 1 - i;
      game.duels += order.length - 1;
      // A ranking of one game compares nothing, so it has no first or last.
      if (order.length > 1 && i === 0) game.first++;
      if (order.length > 1 && i === order.length - 1) game.last++;
    });
  }
  const share = game => game.duels ? game.wins / game.duels : -1;
  return csvLine(['prototype', 'win_percent', 'people_who_ranked_it', 'times_first', 'times_last']) +
    [...games.values()].sort((a, b) => share(b) - share(a) || b.people - a.people).map(g => csvLine([
      g.prototype, g.duels ? Math.round(100 * share(g)) : '', g.people, g.first, g.last
    ])).join('');
}

/** Uses Cloudflare CLI credentials and read-only, bounded-size SQL queries. */
function readRows(databaseId, local, table, columnNames) {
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
  const [[end]] = query('SELECT COALESCE(MAX(id), 0) FROM ' + table).rows;
  const rows = [];
  let cursor = 0;
  while (cursor < end) {
    const page = query(
      'SELECT id, ' + columnNames + ' FROM ' + table + ' WHERE id > ' + cursor + ' AND id <= ' + end + ' ORDER BY id LIMIT 50'
    );
    if (!page.rows.length) break;
    for (const row of page.rows) rows.push(Object.fromEntries(page.columns.map((key, i) => [key, row[i]])));
    cursor = page.rows.at(-1)[0];
  }
  return rows;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  // Without a report name the output stays the gameplay stats, as before.
  const report = ['--feedback', '--ranking'].includes(args[1]) ? args.pop() : '';
  const local = args[0] === '--local';
  const databaseId = local ? '00000000-0000-4000-8000-000000000001' : args[0];
  if (args.length !== 1 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId ?? '')) {
    console.error('Usage: node prototype/telemetry/export-csv.mjs DATABASE_UUID|--local [--feedback|--ranking]');
    process.exitCode = 1;
  } else {
    const read = (table, columnNames) => readRows(databaseId, local, table, columnNames);
    if (report) {
      const rankings = read('feedback_rankings', 'visitor_id, nickname, ranking, updated_on');
      process.stdout.write(report === '--ranking' ? rankingCsv(rankings)
        : feedbackCsv(rankings, read('feedback_comments', 'visitor_id, prototype, nickname, best, worst, fix, updated_on')));
    } else {
      process.stdout.write(sessionsCsv(read('session_batches',
        'session_id, prototype, version, batch, play_time_ms, finished, events')));
    }
  }
}
