/*
 * The "Rank them" section of the main page. People order only the games they
 * played, so nobody has to try all ten. feedback.js holds and sends the data.
 */
(() => {
  const { games, maxName, canSend, load, update, markPlayed, isBlank, send, commentFields } = window.parryFeedback;
  const $ = id => document.getElementById(id);
  const list = $('ranking');
  const opened = new Set(); // comment areas the visitor has unfolded
  let dragging = false;

  function element(tag, text, className = '') {
    const e = document.createElement(tag);
    e.textContent = text;
    e.className = className;
    return e;
  }

  // The divider is a real list item, so dragging a game across it is all it
  // takes to rank or unrank that game.
  function readOrder() {
    const ids = [...list.children].map(li => li.dataset.id);
    const at = ids.indexOf('divider');
    update(s => { s.ranked = ids.slice(0, at); s.waiting = ids.slice(at + 1); });
  }

  /** Moves a row one place, for keyboards and anyone who can't drag. */
  function step(row, by) {
    const other = by < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    if (by < 0) other.before(row); else other.after(row);
    readOrder();
    render();
    // Drawing again replaced the button that was pressed. Give the keyboard
    // its place back, or use the other arrow if this one is now disabled.
    const arrows = [...list.querySelector(`[data-id="${row.dataset.id}"]`).querySelectorAll('.arrow')];
    const same = arrows[by < 0 ? 0 : 1];
    (same.disabled ? arrows[by < 0 ? 1 : 0] : same).focus();
  }

  /**
   * Pointer events cover mouse, touch and pen. HTML drag and drop does not
   * work with touch, and many of our players are on phones.
   */
  function startDrag(event, row) {
    if (event.button !== 0) return;
    event.preventDefault();
    dragging = true;
    row.classList.add('dragging');
    const handle = event.currentTarget;
    const move = e => {
      for (const other of [...list.children]) {
        if (other === row) continue;
        const box = other.getBoundingClientRect();
        // Compare with the middle of the row. Using its edge would make two
        // rows of different heights swap back and forth under a still finger.
        const middle = box.top + box.height / 2;
        const above = row.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING;
        if (above && e.clientY < middle) { other.before(row); break; }
        if (!above && e.clientY > middle && e.clientY < box.bottom + 40) other.after(row);
      }
      // Ten rows don't fit on a phone, so nudge the page near its edges.
      if (e.clientY < 60) window.scrollBy(0, -12);
      else if (e.clientY > innerHeight - 60) window.scrollBy(0, 12);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      dragging = false;
      readOrder();
      render();
    };
    // Listen on the window: moving the row in the page can drop a pointer
    // capture held by the handle, which would leave the row stuck.
    handle.releasePointerCapture?.(event.pointerId);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function makeRow(id, place, index, total) {
    const row = element('li', '', 'row');
    row.dataset.id = id;
    const top = element('div', '', 'top');
    const handle = element('span', '⠿', 'handle');
    handle.setAttribute('aria-hidden', 'true'); // the arrows do the same job
    handle.addEventListener('pointerdown', event => startDrag(event, row));
    const up = element('button', '↑', 'arrow');
    const down = element('button', '↓', 'arrow');
    up.setAttribute('aria-label', 'Move ' + games[id] + ' up');
    down.setAttribute('aria-label', 'Move ' + games[id] + ' down');
    up.disabled = index === 0;
    down.disabled = index === total - 1;
    up.addEventListener('click', () => step(row, -1));
    down.addEventListener('click', () => step(row, 1));
    top.append(handle, element('span', place, 'place'), element('b', games[id]), up, down);

    const details = element('details', '');
    details.open = opened.has(id);
    details.addEventListener('toggle', () => { details.open ? opened.add(id) : opened.delete(id); });
    details.append(element('summary', isBlank(load().comments[id]) ? 'Add a comment' : 'Your comment'), ...commentFields(id));
    const remove = element('button', 'I didn\'t play this', 'quiet');
    remove.addEventListener('click', () => {
      update(s => {
        s.ranked = s.ranked.filter(other => other !== id);
        s.waiting = s.waiting.filter(other => other !== id);
        delete s.comments[id];
      });
      render();
    });
    details.append(remove);
    row.append(top, details);
    return row;
  }

  function render() {
    const { ranked, waiting, nickname, id: visitorId } = load();
    const total = ranked.length + waiting.length;
    const divider = element('li', waiting.length
      ? (ranked.length ? 'Not ranked yet. Move them up into your order.' : 'Move your favorite above this line to start.')
      : 'Drag a game below this line to leave it out of your order.', 'divider');
    divider.dataset.id = 'divider';
    list.replaceChildren(
      ...ranked.map((id, i) => makeRow(id, String(i + 1), i, total + 1)),
      divider,
      ...waiting.map((id, i) => makeRow(id, '', ranked.length + 1 + i, total + 1))
    );
    $('none').hidden = total > 0;
    $('answers').hidden = total === 0;
    if (document.activeElement !== $('nickname')) $('nickname').value = nickname;
    $('remove-all').hidden = !canSend || !visitorId;
    $('send').hidden = $('privacy').hidden = !canSend;

    for (const card of document.querySelectorAll('[data-game]')) {
      const id = card.dataset.game;
      const played = ranked.includes(id) || waiting.includes(id);
      const button = card.querySelector('.played');
      button.textContent = ranked.includes(id) ? 'Your number ' + (ranked.indexOf(id) + 1) : played ? 'Played. Rank it' : 'I played this';
      button.classList.toggle('on', played);
    }
    $('jump').textContent = total ? 'Rank the ones you played (' + total + ')' : 'Rank them';
  }

  /**
   * Builds the Discord text in parts under 1,900 characters, because Discord
   * refuses messages over 2,000. One game is never split across two parts.
   */
  function discordParts() {
    const { ranked, waiting, comments } = load();
    const oneLine = text => text.trim().replace(/\s+/g, ' ');
    const block = (id, heading) => {
      const c = comments[id];
      const lines = isBlank(c) ? [] : [['Best', c.best], ['Worst', c.worst], ['Change', c.fix]]
        .filter(([, text]) => text.trim()).map(([name, text]) => '> ' + name + ': ' + oneLine(text));
      return [heading, ...lines].join('\n');
    };
    const blocks = [
      '🐸 **My parry ranking, best to worst**',
      ...ranked.map((id, i) => block(id, '**' + (i + 1) + '. ' + games[id] + '**')),
      ...waiting.filter(id => !isBlank(comments[id])).map(id => block(id, '**' + games[id] + '** (not ranked)'))
    ];
    const parts = [''];
    for (const text of blocks) {
      if (parts.at(-1).length + text.length > 1900) parts.push('');
      parts[parts.length - 1] += (parts.at(-1) ? '\n' : '') + text;
    }
    return parts;
  }

  let nextPart = 0;
  const say = text => { $('status').textContent = text; };
  function resetCopy() { nextPart = 0; $('copy').textContent = 'Copy for Discord'; }

  $('copy').addEventListener('click', async () => {
    const parts = discordParts();
    nextPart %= parts.length;
    const which = parts.length > 1 ? 'part ' + (nextPart + 1) + ' of ' + parts.length : 'your ranking';
    try {
      await navigator.clipboard.writeText(parts[nextPart]);
      $('manual').hidden = true;
      say('Copied ' + which + '. Paste it in Discord.');
    } catch {
      // Clipboard access can be refused, for example inside another page.
      $('manual').hidden = false;
      $('manual').value = parts[nextPart];
      $('manual').select();
      say('Copy ' + which + ' from the box below.');
    }
    nextPart = (nextPart + 1) % parts.length;
    $('copy').textContent = parts.length > 1 ? 'Copy part ' + (nextPart + 1) + ' of ' + parts.length : 'Copy for Discord';
  });

  $('send').addEventListener('click', async () => {
    const { ranked, comments, sent } = load();
    // Blanked comments that were sent before go along too, so the stored
    // copies are deleted.
    const ids = Object.keys(games).filter(id => !isBlank(comments[id]) || sent.includes(id));
    if (!ranked.length && !ids.length) { say('Put at least one game in your order, or write a comment.'); return; }
    $('send').disabled = true;
    say('Sending...');
    const result = await send({ ranking: ranked, ids });
    $('send').disabled = false;
    say(result.ok ? result.message + ' Change it any time and send again.' : result.message);
    render();
  });

  $('remove-all').addEventListener('click', async () => {
    $('remove-all').disabled = true;
    // Blank answers delete the stored ones. Ask the server first: clearing this
    // browser first would lose the id needed to find them after a failure.
    const before = load();
    update(s => { s.comments = {}; s.nickname = ''; });
    const result = await send({ ranking: [], ids: Object.keys(games) });
    if (result.ok) update(s => { s.id = null; s.ranked = []; s.waiting = []; s.sent = []; });
    else update(s => { s.comments = before.comments; s.nickname = before.nickname; });
    $('remove-all').disabled = false;
    say('');
    $('removed').textContent = result.ok ? 'Your answers are deleted.' : 'That didn\'t work, so nothing was deleted. Try again in a minute.';
    render();
  });

  $('nickname').maxLength = maxName;
  $('nickname').addEventListener('input', () => update(s => { s.nickname = $('nickname').value; }));
  $('rank').addEventListener('input', resetCopy);

  for (const card of document.querySelectorAll('[data-game]')) {
    const id = card.dataset.game;
    const button = element('button', '', 'played');
    button.addEventListener('click', () => {
      markPlayed(id);
      render();
      $('rank').scrollIntoView({ behavior: 'smooth' });
    });
    card.append(button);
    // The two Godot games can't tell this page that someone played, so opening
    // one counts. The others report the first press (see playing()), except
    // where the recorder is off.
    card.querySelector('a').addEventListener('click', () => {
      if (!canSend || card.hasAttribute('data-godot')) markPlayed(id);
    });
  }

  // Coming back with the Back button can show this page as it was left, so
  // read the answers again. Skip that mid-drag or mid-sentence.
  const refresh = () => {
    if (!dragging && document.activeElement?.tagName !== 'TEXTAREA') { resetCopy(); render(); }
  };
  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', refresh);
  render();
  $('rank').hidden = false;
  $('jump').hidden = false;
  // The section was hidden while the browser looked for #rank.
  if (location.hash === '#rank') $('rank').scrollIntoView();
})();
