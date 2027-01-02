/*
 * What a visitor thinks of each prototype: their order, comments and an
 * optional nickname. The main page (rank.js) and every game page share this
 * file, so a comment written right after a run is already on the main page
 * when the player goes there to rank.
 *
 * Nothing leaves the browser until the visitor presses a Send button. Until
 * then it lives in localStorage. Everything they typed is only ever put back
 * on screen through .value or textContent, never as HTML, so a comment can't
 * run as code.
 */
(() => {
  // Keep in step with feedbackGames in worker.js, which refuses other ids.
  // A test compares the two lists with the cards on the main page.
  const games = {
    'roguelike-parry': 'Bounce back (MVP 1)',
    'frog-survival': 'Frog Parries Survival 0.80',
    'frog-parries-the-universe': 'Frog Parries the Universe 0.1',
    'sword-parry': 'Sword parry',
    'frog-fireball': 'Frog and fireball',
    'rhythm-parry': 'Rhythm parry',
    'moon-parry': 'Parry up to the moon',
    'swarm-parry': 'Swarm parry',
    'boss-parry': 'Themed boss parry',
    'pond-act': 'Act I, the Pond',
    'surrounded-parry': 'Surrounded',
    'goblin-training': 'Goblin training'
  };
  const questions = [
    ['best', 'Best moment', 'When did you grin, or say "one more try"?'],
    ['worst', 'Worst moment', 'When were you bored, confused or robbed?'],
    ['fix', 'One thing you\'d change', 'Your fix, in a sentence']
  ];
  const maxText = 280; // Enough for two sentences. worker.js enforces it too.
  const maxName = 24;
  const key = 'parry-feedback-v1';
  // Standalone downloads and GitHub Pages copies have nowhere to send to.
  // Ranking and Copy for Discord still work there.
  const canSend = ['parry.manlyredfish.com', 'localhost', '127.0.0.1'].includes(location.hostname) &&
    Boolean(globalThis.crypto?.randomUUID);

  // Private browsing can refuse storage. Memory keeps the page usable, at the
  // cost of forgetting everything when the visitor leaves it.
  let memory = null;

  /**
   * Returns the saved answers, always in the full shape and holding only known
   * games, so a damaged or older save can't break the page or a later send.
   * ranked is best to worst. waiting holds games played but not placed yet:
   * adding them to the order by themselves would record a rank nobody chose.
   */
  function load() {
    let saved = memory;
    try { saved = JSON.parse(localStorage.getItem(key)) ?? memory; } catch { /* Use memory. */ }
    const known = list => [...new Set(Array.isArray(list) ? list : [])].filter(id => Object.hasOwn(games, id));
    const ranked = known(saved?.ranked);
    const comments = {};
    for (const id of Object.keys(games)) {
      const comment = saved?.comments?.[id];
      if (comment) comments[id] = Object.fromEntries(questions.map(([q]) => [q, clean(comment[q], maxText)]));
    }
    return {
      id: typeof saved?.id === 'string' ? saved.id : null,
      nickname: clean(saved?.nickname, maxName),
      ranked, waiting: known(saved?.waiting).filter(id => !ranked.includes(id)),
      comments,
      // Comments the server holds. Blanking one of these has to be sent so
      // that the stored copy is deleted as well.
      sent: known(saved?.sent)
    };
  }

  function clean(text, max) {
    return typeof text === 'string' ? text.slice(0, max) : '';
  }

  /**
   * Re-reads, changes and saves in one go. The main page and a game can be open
   * in two tabs, and writing back an old copy would lose the other tab's text.
   */
  function update(change) {
    const state = load();
    change(state);
    memory = state;
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Memory still has it. */ }
    return state;
  }

  /** Adds a game to the not-ranked-yet group, unless it is listed already. */
  function markPlayed(id) {
    const state = load();
    if (state.ranked.includes(id) || state.waiting.includes(id)) return;
    update(s => s.waiting.push(id));
  }

  const isBlank = comment => !comment || questions.every(([q]) => !comment[q].trim());

  /**
   * Sends comments for the given games, and the order when ranking is an array
   * (null leaves a stored order alone). Sending again replaces what was sent
   * before, because the id stays the same: one visitor is one vote.
   * Resolves to a short message for the visitor, with ok saying if it worked.
   */
  async function send({ ranking = null, ids }) {
    // The id is made on the first send, not on arrival, so people who only
    // look around are never given one. It is separate from the gameplay
    // session ids, which keeps those stats anonymous.
    const state = update(s => { s.id ??= crypto.randomUUID(); });
    const comments = ids.map(id => ({
      prototype: id,
      ...Object.fromEntries(questions.map(([q]) => [q, (state.comments[id]?.[q] ?? '').trim()]))
    }));
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: state.id, nickname: state.nickname.trim(), ranking, comments }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(10_000)
      });
      if (response.ok) {
        update(s => {
          s.sent = [...s.sent.filter(id => !ids.includes(id)), ...ids.filter(id => !isBlank(state.comments[id]))];
        });
        return { ok: true, message: 'Sent. Thank you!' };
      }
      if (response.status === 429) return { ok: false, message: 'Lots of people are sending right now. Try again in a minute.' };
    } catch { /* Offline or timed out: the same advice fits. */ }
    return { ok: false, message: 'That didn\'t send. Your answers are still here, so try again.' };
  }

  /** Builds the three question boxes for one game. They save as you type. */
  function commentFields(id) {
    const state = load();
    return questions.map(([q, title, hint]) => {
      const label = document.createElement('label');
      label.textContent = title;
      const box = document.createElement('textarea');
      box.rows = 2;
      box.maxLength = maxText;
      box.placeholder = hint;
      box.value = state.comments[id]?.[q] ?? '';
      box.addEventListener('input', () => update(s => {
        s.comments[id] ??= { best: '', worst: '', fix: '' };
        s.comments[id][q] = box.value;
      }));
      label.append(box);
      return label;
    });
  }

  /* ------------------- the comment box on a game page ------------------- */

  const css = `
    :host { position: fixed; right: 12px; bottom: 12px; z-index: 1000; color-scheme: dark;
            font: 15px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
    :host([hidden]), [hidden] { display: none !important; }
    * { box-sizing: border-box; }
    .ask, form { background: #1b2030; color: #e8ecf4; border: 1px solid #ffd84d; border-radius: 10px;
                 box-shadow: 0 6px 24px #000a; }
    .ask { display: flex; }
    form { width: min(340px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; padding: 14px; }
    b { display: block; font-size: 17px; color: #ffd84d; margin-bottom: 8px; }
    label { display: block; margin-bottom: 10px; }
    textarea { display: block; width: 100%; margin-top: 3px; padding: 8px; font: 16px/1.35 inherit; font-family: inherit;
               color: #fff; background: #0d0f16; border: 1px solid #4a5270; border-radius: 6px; resize: vertical; }
    button { min-height: 44px; padding: 0 14px; font: inherit; color: inherit; background: none; border: 0; border-radius: 8px; cursor: pointer; }
    button.send { background: #ffd84d; color: #14161f; font-weight: 600; }
    button:disabled { opacity: .5; cursor: default; }
    :focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
    p { margin: 8px 0 0; font-size: 13px; color: #b6bdd0; }
    a { color: #ffd84d; }`;

  let box = null;      // built on the first finished run, then reused
  let timer;
  let pressed = false; // a run with no press was a walk-away, not a game

  function skipped(id) {
    try { return sessionStorage.getItem('parry-skip-' + id) === '1'; } catch { return box?.skipped ?? false; }
  }

  function build(id) {
    const host = document.createElement('div');
    // A shadow root keeps each game's own button and text styles out.
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = css;
    const button = (text, className = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.className = className;
      return b;
    };

    const ask = document.createElement('div');
    ask.className = 'ask';
    const open = button('How was it? Leave a comment');
    const close = button('Skip');
    ask.append(open, close);

    const form = document.createElement('form');
    form.hidden = true;
    const title = document.createElement('b');
    title.textContent = games[id];
    const sendButton = button('Send', 'send');
    sendButton.type = 'submit';
    const later = button('Close');
    const note = document.createElement('p');
    note.textContent = 'Answer any of them. Only the team reads these, so please leave out real names and emails.';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const rank = document.createElement('a');
    rank.href = '../#rank';
    rank.textContent = 'Rank the ones you played';
    form.append(title, ...commentFields(id), sendButton, later, note, status, rank);
    root.append(style, ask, form);

    const showForm = on => { form.hidden = !on; ask.hidden = on; };
    open.addEventListener('click', () => { showForm(true); root.querySelector('textarea').focus(); });
    close.addEventListener('click', () => {
      // Skipping lasts until the tab closes, so replaying isn't nagging.
      try { sessionStorage.setItem('parry-skip-' + id, '1'); } catch { box.skipped = true; }
      host.hidden = true;
    });
    later.addEventListener('click', () => { host.hidden = true; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (isBlank(load().comments[id])) { status.textContent = 'Write a few words first.'; return; }
      sendButton.disabled = true;
      status.textContent = 'Sending...';
      status.textContent = (await send({ ids: [id] })).message;
      sendButton.disabled = false;
    });

    // The games listen on the whole window: Space parries, R restarts, M
    // mutes, and some act on any click. Typing "more" in this box must not
    // mute and restart the game, so its events stop here.
    for (const type of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup',
      'touchstart', 'touchend', 'click', 'input', 'change']) {
      host.addEventListener(type, event => event.stopPropagation());
    }
    document.body.append(host);
    return { host, showForm, isOpen: () => !form.hidden };
  }

  /**
   * Called by session.js when a run ends. The short wait lets a restart, which
   * ends one run and starts the next at once, cancel it, and keeps the box
   * from appearing under a finger that is still parrying.
   */
  function runEnded(id) {
    clearTimeout(timer);
    if (!pressed || !canSend) return;
    timer = setTimeout(() => {
      if (box?.isOpen() && !box.host.hidden) return; // still writing
      if (skipped(id) || load().sent.includes(id)) return;
      box ??= build(id);
      box.showForm(false);
      box.host.hidden = false;
    }, 600);
  }

  /** Called by session.js on every press. Play always wins over the small ask. */
  function playing(id) {
    clearTimeout(timer);
    if (!pressed) markPlayed(id);
    pressed = true;
    // An opened form stays, because it may hold half a sentence.
    if (box && !box.isOpen()) box.host.hidden = true;
  }

  window.parryFeedback = {
    games, questions, maxName, canSend, load, update, markPlayed, isBlank, send, commentFields, runEnded, playing
  };
})();
