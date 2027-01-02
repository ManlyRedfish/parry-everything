(() => {
  // Standalone downloads and GitHub Pages copies have no stats service.
  if (!['parry.manlyredfish.com', 'localhost', '127.0.0.1'].includes(location.hostname) ||
      !globalThis.crypto?.randomUUID) return;

  const batchSize = 24;
  const swarmBatchSize = 16; // The largest preset swarm has 16 flies.
  const maxSending = 3; // Three 16 KiB requests fit within the 64 KiB keepalive budget.
  const maxPending = 12;
  const checkpointMs = 20_000;

  /**
   * Creates a recorder for one game page. getSettings returns the visible
   * tuning controls. Each start opens a fresh run. event observes gameplay
   * events, and finish closes it before the game replaces its settings.
   * An optional defer flag keeps all batches in memory until the run closes,
   * so a title with an autoplay mode can discard the entire run.
   */
  window.createParryTelemetry = (prototype, version, getSettings, { defer = false } = {}) => {
    let run;
    const pending = [];

    function playTime() {
      return Math.round(run.elapsed + (run.visibleSince === null ? 0 : performance.now() - run.visibleSince));
    }

    function upload(retry = true) {
      let sending = pending.filter(packet => packet.sending).length;
      for (const packet of pending) {
        if (sending >= maxSending) break;
        if (packet.sending || (!retry && packet.tried)) continue;
        packet.sending = true;
        packet.tried = true;
        sending++;
        // Retry transient errors at the next checkpoint. A successful retry
        // or a duplicate is acknowledged by the same idempotent endpoint.
        fetch('/api/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: packet.body,
          keepalive: true,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(8_000)
        }).then(response => {
          if (response.ok || (response.status < 500 && response.status !== 429)) {
            const index = pending.indexOf(packet);
            if (index !== -1) pending.splice(index, 1);
          }
        }).catch(() => {}).finally(() => {
          packet.sending = false;
          upload(false);
        });
      }
    }

    function enqueue(packet) {
      // If a prolonged outage fills the queue, retain in-flight batches and
      // favor newer batches that still have a chance to reach the server.
      if (pending.length >= maxPending) {
        const stale = pending.findIndex(other => !other.sending);
        if (stale !== -1) pending.splice(stale, 1);
      }
      if (pending.length < maxPending) pending.push(packet);
    }

    function flush(finished = false) {
      if (run && (run.events.length || finished || run.savedTime !== playTime())) {
        const playTimeMs = playTime();
        const body = JSON.stringify({
          sessionId: run.id, prototype, version, batch: run.batch++,
          playTimeMs, finished, events: run.events
        });
        run.savedTime = playTimeMs;
        run.events = [];
        const packet = { body, sending: false };
        if (defer) {
          if (run.held.length === maxPending) run.held.shift();
          run.held.push(packet);
        } else {
          enqueue(packet);
        }
      }
      upload();
    }

    function record(entry) {
      run.events.push(entry);
      if (run.events.length === batchSize) flush();
    }

    function readSettings() {
      const settings = getSettings();
      const signature = JSON.stringify(settings);
      if (signature !== run.settings) {
        run.settings = signature;
        record(['settings', playTime(), settings]);
      }
    }

    function checkpoint() {
      if (run) readSettings();
      flush();
    }

    function finish(completed = true) {
      if (!run) return;
      readSettings();
      flush(completed);
      if (defer) {
        for (const packet of run.held) enqueue(packet);
        upload();
      }
      run = undefined;
      // Offer the comment box (feedback.js). It waits a moment, so a restart,
      // which lands here and then opens a new run, never shows it.
      window.parryFeedback?.runEnded(prototype);
    }

    function discard() {
      run = undefined;
    }

    function start() {
      finish();
      run = {
        id: crypto.randomUUID(), elapsed: 0, visibleSince: document.hidden ? null : performance.now(),
        attempt: 0, batch: 0, events: [], held: [], savedTime: 0
      };
      readSettings();
    }

    function event(name, data) {
      if (!run) return;
      if (name === 'parryStart') {
        window.parryFeedback?.playing(prototype);
        readSettings();
        record(['press', ++run.attempt, data.offset === null ? null : Math.round(data.offset)]);
      } else if (name === 'parried') {
        // A press in the preceding gap may turn out to cover impact. Use the
        // actual successful offset to replace that press's provisional value.
        const offset = Math.round(data.offset);
        if (prototype === 'swarm-parry') {
          // Pack catches from one press into the same event, so growing
          // swarms do not increase requests in proportion to their size.
          const previous = run.events.at(-1);
          if (previous?.[0] === 'parried' && previous[1] === run.attempt && previous[2].length < swarmBatchSize) {
            previous[2].push(offset);
          } else {
            record(['parried', run.attempt, [offset]]);
          }
        } else {
          record(['parried', run.attempt, offset]);
        }
      } else if (name === 'hit') {
        readSettings();
        record(['hit']);
      } else if (name === 'settings') {
        readSettings();
      } else if (name === 'boss' && prototype === 'boss-parry' && data.watch === false) {
        // Keep the phase and gear with the event. A snapshot taken after a
        // phase change cannot describe the earlier parries or hits.
        const offset = data.name === 'parry' ? data.data.offset : null;
        record(['boss', playTime(), data.name, data.boss, data.phase, data.gear, offset]);
      } else if (name === 'pond' && prototype === 'pond-act' && data.watch === false) {
        const offset = data.name === 'parry' ? data.data.offset : null;
        record(['pond', playTime(), data.name, data.phase, data.boss, offset]);
      } else if (name === 'surrounded' && prototype === 'surrounded-parry' && data.watch === false) {
        const d = data.data;
        const flow = data.name === 'parry' || data.name === 'strike' ? d.flow : null;
        const points = { strike: d.banked, hit: d.lost, gameOver: d.score, won: d.score }[data.name] ?? null;
        record(['surrounded', playTime(), data.name, data.crowd, flow, data.name === 'parry' ? d.offsetMs : null, points]);
      } else if (name === 'rogue' && prototype === 'roguelike-parry' && data.watch === false) {
        // what and number depend on the event: which upgrade and how many bonus
        // levels, what hit Frog and the hearts left, or the best combo at the end.
        // offered keeps the cards that were passed over, to compare pick rates.
        const d = data.data;
        const [what, number, offered] = {
          wave: [null, data.hearts, null], picked: [d.id, d.plus, d.offered], hit: [d.by, d.hp, null],
          gameOver: [null, d.bestCombo, null], won: [null, d.bestCombo, null]
        }[data.name] ?? [];
        if (what !== undefined) record(['rogue', playTime(), data.name, data.wave, what, number, offered]);
      } else if (name === 'won' || name === 'lost') {
        finish();
      }
      // A failed phase in Boss or Pond doesn't close the run, because the player
      // can retry it. It is still a natural pause to ask what they think.
      if ((name === 'boss' || name === 'pond') && data.name === 'failed') window.parryFeedback?.runEnded(prototype);
    }

    document.addEventListener('visibilitychange', () => {
      if (!run) return;
      if (document.hidden && run.visibleSince !== null) {
        run.elapsed += performance.now() - run.visibleSince;
        run.visibleSince = null;
        checkpoint();
      } else if (!document.hidden && run.visibleSince === null) {
        run.visibleSince = performance.now();
      }
    });
    window.addEventListener('pagehide', event => {
      // A cached page can resume and still enter autoplay. Release its
      // deferred data only if the page has actually ended.
      if (defer && !event.persisted) finish(false);
      else checkpoint();
    });
    setInterval(checkpoint, checkpointMs);
    return { start, event, finish, discard };
  };
})();
