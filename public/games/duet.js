// Codenames Duet UI. The board is built once and updated in place, so a clue being
// typed and the word you've picked survive updates from the server.
window.GameUIs = window.GameUIs || {};
window.GameUIs.duet = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)');
  const ROLE = { agent: 'agent', assassin: 'assassin', neutral: 'neutral' };
  const LAST_LOOK = 1500; // the final card stays up this long before the ending
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const longest = w => Math.max(...w.split(' ').map(p => p.length), 4);

  const PERSON = '<path d="M12 12a4.6 4.6 0 1 0 0-9.2 4.6 4.6 0 0 0 0 9.2zM3 22c0-5 4-8.3 9-8.3s9 3.3 9 8.3z"/>';
  const CROSS = '<path d="M5.5 2.5L12 9l6.5-6.5 3 3L15 12l6.5 6.5-3 3L12 15l-6.5 6.5-3-3L9 12 2.5 5.5z"/>';
  const DASH = '<path d="M5 10h14v4H5z"/>';
  const icon = role => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${{ agent: PERSON, assassin: CROSS, neutral: DASH }[role]}</svg>`;

  // Lobby picture: two key cards, partly overlapping.
  const art = document.getElementById('keyArt');
  if (art) {
    const card = s => `<div class="keycard">${[...s].map(c => `<i class="${{ g: 'agent', x: 'assassin', '.': 'neutral' }[c]}">${c === 'x' ? icon('assassin') : c === 'g' ? icon('agent') : ''}</i>`).join('')}</div>`;
    art.innerHTML = card('g..g..gx...g.g.g...xg.g.g') + card('.g.g.x..g.g..gg..x..g.gg.');
  }

  let ui = null, now = null;
  let peek = false, picked = null, busy = false;
  let ending = null, ended = false; // the pause between the last guess and the ending

  function build(root, key) {
    root.innerHTML = `<div class="play">
      <header class="bar"><a href="/">Quit</a><span class="with"></span></header>
      <div class="tally">
        <div class="count turns"><b></b><span></span><div class="pips" aria-hidden="true"></div></div>
        <div class="count agents"><b></b><span></span><div class="pips" aria-hidden="true"></div></div>
      </div>
      <div class="desk">
        <div class="board">
          <div class="ending"></div>
          <div class="say"><p class="status" aria-live="polite"></p><button class="peek plain" aria-pressed="false"></button></div>
          <div class="grid" role="group" aria-label="The 25 words">${Array.from({ length: 25 }, (_, i) => `<button class="tile" data-i="${i}"></button>`).join('')}</div>
          <div class="act"></div>
        </div>
        <aside><h2>Clues so far</h2><ol class="log"></ol></aside>
      </div>
    </div>`;
    const $ = s => root.querySelector(s);
    ui = { key, el: $('.play'), with: $('.with'), turns: $('.turns'), agents: $('.agents'), ending: $('.ending'),
      status: $('.status'), peek: $('.peek'), grid: $('.grid'), tiles: [...root.querySelectorAll('.tile')], act: $('.act'), actKey: '', log: $('.log'), found: null };
    ui.peek.onclick = () => { peek = !peek; paint(); };
    ui.grid.onclick = e => {
      const t = e.target.closest('.tile');
      if (!t || t.getAttribute('aria-disabled') === 'true') return;
      const i = +t.dataset.i;
      picked = picked === i ? null : i;
      paint();
    };
  }

  function render(root, room, send) {
    const v = room.view;
    const key = `${room.code}:${v.words.join()}`;
    now = { room, send };
    if (!ui || ui.key !== key || !root.contains(ui.el)) {
      clearTimeout(ending);
      ending = null;
      peek = false;
      picked = null;
      ended = v.phase === 'over';
      build(root, key);
    } else if (v.phase === 'over' && !ended && !ending) {
      ending = setTimeout(() => { ending = null; ended = true; paint(); scrollTo({ top: 0 }); }, calm.matches ? 600 : LAST_LOOK);
    }
    paint();
  }

  async function send(action) {
    if (busy) return { ok: false };
    busy = true;
    paint();
    const r = await now.send(action);
    busy = false;
    paint();
    return r;
  }

  function paint() {
    const { room } = now;
    const v = room.view, me = room.me;
    const them = v.players.find(p => p.id === v.partner);
    const name = esc(them.name);
    const online = (room.players.find(p => p.id === v.partner) || {}).online;
    const giving = v.giver === me;
    const guessing = v.phase === 'guess' && !giving;
    const over = v.phase === 'over' && ended;
    const last = v.log[v.log.length - 1];
    if (!guessing || v.found.includes(picked) || v.misses[v.giver].includes(picked)) picked = null;

    ui.el.className = `play${over ? (v.result.won ? ' over won' : ' over lost') : ''}${peek && !over ? ' peeking' : ''}`;
    ui.with.innerHTML = `Playing with <strong>${name}</strong>${online ? '' : ' (offline)'}`;

    // Counters
    const turnsLeft = v.turns - v.turnsUsed;
    const count = (el, n, label, total, on) => {
      el.querySelector('b').textContent = n;
      el.querySelector('span').textContent = label;
      el.querySelector('.pips').innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('');
    };
    count(ui.turns, turnsLeft, turnsLeft === 1 ? 'turn left' : 'turns left', v.turns, turnsLeft);
    count(ui.agents, v.found.length, `of ${v.agents} agents found`, v.agents, v.found.length);

    // What's happening
    let status = '';
    if (v.phase === 'over') status = v.result.won ? 'That’s all fifteen!' : v.result.reason === 'assassin' ? 'Assassin!' : 'Out of turns';
    else if (v.phase === 'clue') status = giving ? 'Your turn to give a clue' : `${name} is thinking of a clue`;
    else status = giving ? `${name} is guessing` : `Which words are ${name}’s agents?`;
    if (ui.status.innerHTML !== status) ui.status.innerHTML = status;
    ui.peek.innerHTML = peek ? 'Hide my key' : 'Peek at my key';
    ui.peek.setAttribute('aria-pressed', peek);

    // Board
    const fatal = v.result && v.result.reason === 'assassin' ? v.result.index : -1;
    ui.tiles.forEach((t, i) => {
      const word = v.words[i], found = v.found.includes(i);
      const notMine = v.misses[me].includes(i), notTheirs = v.misses[v.partner].includes(i);
      const open = guessing && !found && !notTheirs && !busy;
      const cls = ['tile'];
      const says = [word];
      let extra = '';
      if (over) {
        const mine = v.key[i], theirs = v.partnerKey[i];
        extra = `<span class="keys"><i class="${mine}">${icon(mine)}</i><i class="${theirs}">${icon(theirs)}</i></span>`;
        says.push(found ? 'found' : '', `${ROLE[mine]} on your key`, `${ROLE[theirs]} on ${them.name}’s key`);
        if (found) cls.push('found');
        if (i === fatal) cls.push('fatal');
      } else if (found) {
        cls.push('found');
        extra = `<span class="mark">${icon('agent')}</span>`;
        says.push('agent found');
      } else if (i === fatal) {
        cls.push('fatal');
        extra = `<span class="mark">${icon('assassin')}</span>`;
        says.push('assassin');
      } else {
        const tried = notMine && notTheirs ? 'not ours' : notMine ? 'not yours' : notTheirs ? 'not theirs' : '';
        if (tried) { cls.push('tried'); says.push(tried); }
        if (peek) { cls.push(`k-${v.key[i]}`); says.push(`${ROLE[v.key[i]]} on your key`); }
        extra = `<span class="mark">${tried ? `<em>${tried}</em>` : peek && v.key[i] !== 'neutral' ? icon(v.key[i]) : ''}</span>`;
        if (guessing && notTheirs) cls.push('shut');
      }
      if (open) cls.push('open');
      if (picked === i) cls.push('picked');
      if (ui.found && !over && ((found && !ui.found.includes(i)) || (i === fatal && !ui.fatal))) cls.push('turned');
      else if (t.classList.contains('turned') && !over) cls.push('turned'); // let the flip finish
      const html = `<span class="word">${esc(word)}</span>${extra}`;
      if (t.dataset.html !== html) { t.innerHTML = html; t.dataset.html = html; }
      t.className = cls.join(' ');
      t.style.setProperty('--n', longest(word));
      t.setAttribute('aria-label', says.filter(Boolean).join(', '));
      t.setAttribute('aria-disabled', !open);
      if (guessing) t.setAttribute('aria-pressed', picked === i); else t.removeAttribute('aria-pressed');
    });
    ui.found = [...v.found];
    ui.fatal = fatal >= 0;

    paintAction({ v, name, giving, guessing, over, last });
    if (over) paintEnding(v, name); else ui.ending.innerHTML = '';

    // Clue history, newest first
    ui.log.innerHTML = [...v.log].reverse().map((c, i) => `<li>
      <p><small>${v.log.length - i}. ${c.giver === me ? 'You' : name}</small><strong>${esc(c.clue)}, ${c.number}</strong></p>
      <ul>${c.guesses.map(g => `<li class="${g.result}">${icon(g.result)}${esc(g.word)}<span class="sr"> (${ROLE[g.result]})</span></li>`).join('')
        || `<li class="none">${v.phase === 'guess' && i === 0 ? 'No guesses yet' : 'No guesses'}</li>`}</ul></li>`).join('')
      || '<li class="none">The first clue will show up here.</li>';
  }

  // The strip under the board: write a clue, or guess, or wait.
  function paintAction({ v, name, giving, guessing, over, last }) {
    const key = v.phase === 'over' ? 'over' : `${v.phase}:${giving}:${v.log.length}`;
    const fresh = ui.actKey !== key;
    ui.actKey = key;
    if (v.phase === 'over') { ui.act.innerHTML = ''; return; }

    if (v.phase === 'clue' && giving) {
      if (fresh) {
        ui.number = Math.min(2, v.myLeft);
        ui.act.innerHTML = `<form class="clue">
          <div class="field"><label for="clue">One-word clue</label><input id="clue" maxlength="${v.maxClue}" autocomplete="off" autocapitalize="off" enterkeyhint="send"></div>
          <fieldset><legend>How many words it fits</legend><div class="nums">${Array.from({ length: v.myLeft }, (_, i) => `<label><input type="radio" name="n" value="${i + 1}"${i + 1 === ui.number ? ' checked' : ''}><span>${i + 1}</span></label>`).join('')}</div></fieldset>
          <button>Give clue</button></form>`;
        const form = ui.act.querySelector('form'), input = form.querySelector('#clue');
        form.onsubmit = async e => {
          e.preventDefault();
          const clue = input.value.trim();
          if (!clue) { input.focus(); return; }
          const r = await send({ type: 'clue', clue, number: +form.elements.n.value });
          if (!r.ok) input.select();
        };
        if (!touch.matches) input.focus({ preventScroll: true });
      }
      ui.act.querySelector('form > button').disabled = busy;
      return;
    }

    if (v.phase === 'clue') {
      if (fresh) ui.act.innerHTML = `<p class="hint">You’ll guess next. ${name} is linking agents that only show on their key.</p>`;
      return;
    }

    const said = `<p class="given"><small>${giving ? 'Your clue' : `${name}’s clue`}</small><strong>${esc(last.clue)}, ${last.number}</strong></p>`;
    if (!guessing) { if (fresh) ui.act.innerHTML = `${said}<p class="hint">Keep a straight face.</p>`; return; }
    if (fresh) {
      ui.act.innerHTML = `${said}<div class="go"><button class="guess"></button><button class="stop plain">End turn</button></div>`;
      ui.act.querySelector('.guess').onclick = () => { if (picked != null) send({ type: 'guess', index: picked }); };
      ui.act.querySelector('.stop').onclick = () => send({ type: 'stop' });
    }
    const go = ui.act.querySelector('.guess'), stop = ui.act.querySelector('.stop');
    go.textContent = picked == null ? 'Tap a word' : `Guess “${v.words[picked]}”`;
    go.disabled = busy || picked == null;
    stop.disabled = busy;
    stop.classList.toggle('hidden', !last.guesses.length);
  }

  function paintEnding(v, name) {
    if (ui.ending.innerHTML) return;
    const { won, reason, index } = v.result;
    const deadly = v.words.filter((_, i) => i !== index && (v.key[i] === 'assassin' || v.partnerKey[i] === 'assassin'));
    const lastGiver = v.log[v.log.length - 1].giver;
    const head = won ? 'All fifteen found' : reason === 'assassin' ? 'Caught by an assassin' : 'Out of turns';
    const line = won ? `You and ${name} did it with ${v.turns - v.turnsUsed ? `${plural(v.turns - v.turnsUsed, 'turn')} to spare` : 'the very last turn'}.`
      : reason === 'assassin' ? `“${esc(v.words[index])}” was an assassin on ${lastGiver === now.room.me ? 'your' : `${name}’s`} key.`
      : `${plural(v.agents - v.found.length, 'agent')} still out there.`;
    ui.ending.innerHTML = `<h1>${head}</h1><p class="lede">${line}</p>
      <dl><div><dt>Turns used</dt><dd>${v.turnsUsed}<small> of ${v.turns}</small></dd></div>
        <div><dt>Agents found</dt><dd>${v.found.length}<small> of ${v.agents}</small></dd></div>
        <div><dt>Assassins avoided</dt><dd>${deadly.length}<small> of ${v.assassins}</small></dd></div></dl>
      <button class="again">Play again</button>
      <h2>Both keys</h2>
      <p class="legend">On each word, your key is on the left and ${name}’s is on the right. <span>${icon('agent')} agent</span> <span>${icon('assassin')} assassin</span> <span>${icon('neutral')} neutral</span> Words in green were found.</p>`;
    ui.ending.querySelector('.again').onclick = () => send({ type: 'again' });
  }

  function renderWaiting(root, room, { link, start, copy, copyCode }) {
    const host = room.hostId === room.me;
    const partner = room.players.find(p => p.id !== room.me);
    root.innerHTML = `<header class="bar"><a href="/">&larr; All games</a></header>
      <div class="body">
        <h1 class="big">${partner ? `You and ${esc(partner.name)}` : 'Send this to your partner'}</h1>
        ${partner ? (partner.online ? '' : '<p>They’re offline right now.</p>')
          : `<div class="share"><strong class="code">${esc(room.code)}</strong><button id="copy">Copy link</button><button id="copyCode" class="plain">Copy code</button></div><p class="url">${esc(link)}</p>`}
        ${partner && host ? '<button id="start">Start game</button>' : partner ? `<p class="lede">Waiting for ${esc(partner.name)} to start.</p>` : ''}
        <h2>How it works</h2>
        <ul class="rules">
          <li><i class="chip agent">${icon('agent')}</i><p>You each have a secret key showing nine agents. Three are on both keys, so there are 15 to find.</p></li>
          <li><i class="chip clue">1</i><p>Take turns giving a one-word clue and a number. Your partner guesses which words are agents on <em>your</em> key.</p></li>
          <li><i class="chip neutral">${icon('neutral')}</i><p>A neutral word ends the turn. It may still be an agent on the other key.</p></li>
          <li><i class="chip assassin">${icon('assassin')}</i><p>An assassin ends the game. You have nine turns to find everyone.</p></li>
        </ul>
      </div>`;
    const on = (id, fn) => { const b = root.querySelector(id); if (b) b.onclick = fn; };
    on('#copy', copy);
    on('#copyCode', copyCode);
    on('#start', start);
  }

  return { render, renderWaiting };
})();
