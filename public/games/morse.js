// Morse Decode UI. render(root, room, send) is called on every update.
// The page is only rebuilt when the phase changes, so the tape keeps running and
// a half-typed answer survives when the other player does something.
window.GameUIs = window.GameUIs || {};
window.GameUIs.morse = (() => {
  const { CODE, ALL, LEVELS, DOTS, encode, timeline } = window.Morse;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function button(html, onclick, cls, f) {
    const b = el('button', cls, html);
    b.type = 'button';
    b.onclick = onclick;
    if (f) b.dataset.f = f; // focus comes back to it after a rebuild
    return b;
  }
  const spoken = code => [...code].map(m => (m === '-' ? 'dash' : 'dot')).join(' ');
  const marks = code => `<span class="marks" role="img" aria-label="${spoken(code)}">${[...code].map(m => `<i class="${m === '-' ? 'dash' : 'dot'}"></i>`).join('')}</span>`;

  // --- sound ---------------------------------------------------------------
  let audio = null, muted = store.get('morse:mute') === '1';
  let voice = null; // whatever is beeping now
  // Browsers only allow sound after a tap or a key press.
  function wake() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audio) { audio = new Ctx(); audio.onstatechange = showSound; }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  for (const e of ['pointerup', 'keydown']) addEventListener(e, wake, { capture: true });

  function hush() {
    if (voice) { try { voice.osc.stop(); } catch {} voice.osc.disconnect(); voice.gain.disconnect(); voice = null; }
  }
  // `delay` is ms until the first beep; it can be negative when joining late.
  function beep(tl, dot, delay) {
    hush();
    if (!audio || audio.state === 'closed') return;
    const osc = audio.createOscillator(), gain = audio.createGain();
    const t0 = audio.currentTime + delay / 1000, d = dot / 1000, edge = .005;
    osc.frequency.value = 600;
    gain.gain.value = 0;
    for (const m of tl.marks) {
      const on = t0 + m.at * d, off = on + m.len * d;
      if (on < audio.currentTime) continue;
      gain.gain.setValueAtTime(0, on);
      gain.gain.linearRampToValueAtTime(.35, on + edge);
      gain.gain.setValueAtTime(.35, off - edge);
      gain.gain.linearRampToValueAtTime(0, off);
    }
    const master = audio.createGain();
    master.gain.value = muted ? 0 : 1;
    osc.connect(gain).connect(master).connect(audio.destination);
    osc.start();
    osc.stop(Math.max(audio.currentTime, t0 + tl.length * d) + .1);
    voice = { osc, gain, master };
  }
  function soundButton() {
    return button('', () => {
      muted = !muted;
      store.set('morse:mute', muted ? '1' : '0');
      if (voice) voice.master.gain.value = muted ? 0 : 1;
      showSound();
    }, 'link sound');
  }
  function showSound() {
    const blocked = !audio || audio.state !== 'running';
    for (const b of document.querySelectorAll('.sound')) b.textContent = muted ? 'Sound is off' : blocked ? 'Tap for sound' : 'Sound is on';
  }

  // --- the tape ------------------------------------------------------------
  // Marks come out from under the key on the right as they sound, and run off
  // to the left. The window is always 16 dots wide, on a phone or a big screen.
  const SPAN = 16;
  function makeTape(labels) {
    const root = el('div', 'tape', '<div class="window"><div class="strip"></div></div><div class="key"><i></i></div>');
    root.setAttribute('aria-hidden', 'true');
    const strip = root.querySelector('.strip');
    let frame = 0;
    function stop() {
      cancelAnimationFrame(frame);
      root.classList.remove('on');
      strip.innerHTML = '';
    }
    function play(code, dot, delay, { sound = true, onend } = {}) {
      stop();
      const tl = timeline(code), start = performance.now() + delay;
      strip.innerHTML = tl.marks.map(m => `<i style="--at:${m.at};--len:${m.len}"></i>`).join('')
        + (labels ? [...labels].map((c, i) => `<b style="--at:${tl.starts[i]}">${c}</b>`).join('') : '');
      if (sound) beep(tl, dot, delay);
      let ended = false;
      const step = now => {
        const t = (now - start) / dot;
        const i = tl.marks.findIndex(m => t >= m.at && t < m.at + m.len);
        root.classList.toggle('on', i >= 0);
        if (still.matches) [...strip.querySelectorAll('i')].forEach((n, k) => n.classList.toggle('now', k === i));
        else strip.style.transform = `translateX(${-Math.max(0, t) * 100 / SPAN}cqw)`;
        if (!ended && t >= tl.length) { ended = true; if (onend) onend(); }
        if (t < tl.length + SPAN) frame = requestAnimationFrame(step);
        else stop();
      };
      frame = requestAnimationFrame(step);
    }
    return { root, play, stop };
  }

  // Lobby: the title taps itself out, with the letters printed underneath.
  const hero = document.getElementById('heroTape');
  if (hero) {
    const t = makeTape('MORSEDECODE');
    hero.append(t.root);
    const code = encode('MORSE DECODE');
    const loop = () => { if (!hero.offsetParent) { setTimeout(loop, 1000); return; } t.play(code, 110, 0, { sound: false, onend: () => setTimeout(loop, 110 * SPAN) }); };
    if (still.matches) t.root.classList.add('idle'); else loop();
  }

  // --- the letter chart ----------------------------------------------------
  const chart = el('dialog', 'chart');
  document.body.append(chart);
  chart.addEventListener('click', e => { if (e.target === chart) chart.close(); });

  function openChart(level, live) {
    const { letters } = LEVELS[level];
    chart.innerHTML = '';
    const head = el('div', 'chart-head', `<h2>${letters.length === 26 ? 'All 26 letters' : `${letters.length} of 26 letters unlocked`}</h2>`);
    head.append(button('Close', () => chart.close(), 'plain'));
    chart.append(head, letterGrid(letters, !live, true));
    chart.dataset.live = live ? '1' : '';
    chart.showModal();
  }
  // Unlocked letters with their code. Outside a round, tap one to hear it.
  function letterGrid(letters, playable, withLocked) {
    const grid = el('ul', 'letters');
    for (const c of withLocked ? ALL : letters) {
      const li = el('li');
      if (!letters.includes(c)) { li.className = 'locked'; li.innerHTML = `<b>${c}</b><span class="sr">locked</span>`; }
      else if (playable) li.append(hearable(c));
      else { li.className = 'fixed'; li.innerHTML = `<b>${c}</b>${marks(CODE[c])}`; }
      grid.append(li);
    }
    return grid;
  }
  function hearable(c) {
    const b = button(`<b>${c}</b>${marks(CODE[c])}`, () => {
      wake();
      const dot = Math.max(DOTS.normal, latest ? DOTS[latest.room.view.settings.speed] : 0);
      const tl = timeline(CODE[c]);
      beep(tl, dot, 30);
      const is = b.querySelectorAll('.marks i');
      tl.marks.forEach((m, i) => is[i].animate([{ background: '#d92c10' }, { background: '#d92c10' }], { delay: 30 + m.at * dot, duration: m.len * dot }));
    }, 'letter');
    return b;
  }

  // --- waiting room --------------------------------------------------------
  function renderWaiting(root, room, { link, copy, copyCode, start }) {
    const isHost = room.hostId === room.me, partner = room.players.find(p => p.id !== room.me);
    root.innerHTML = `
      <header class="bar"><a href="/">&larr; All games</a></header>
      <div class="body">
        <p class="lede">Room code</p>
        <div class="row"><h1 class="title code">${room.code}</h1><button class="plain" id="copyCode">Copy code</button></div>
        <div class="wire"><span class="on">You</span><i></i><span class="${partner && partner.online ? 'on' : ''}">${partner ? esc(partner.name) + (partner.online ? '' : ' (offline)') : 'Nobody yet'}</span></div>
        <div class="field share">
          <label for="shareLink">Send this link to the other player</label>
          <input id="shareLink" readonly value="${esc(link)}"><button class="plain" id="copy">Copy link</button>
        </div>
        <div id="startSpot"></div>
      </div>`;
    root.querySelector('#copy').onclick = copy;
    root.querySelector('#copyCode').onclick = copyCode;
    const spot = root.querySelector('#startSpot');
    if (!isHost) spot.append(el('p', 'lede', 'Waiting for the host to start.'));
    else if (!partner) spot.append(el('p', 'lede', 'It takes two. Start once they join.'));
    else spot.append(button('Start game', () => start()));
  }

  // --- the game ------------------------------------------------------------
  let latest = null, key = '', ui = null, ticker = null;
  let tape = null, playedId = null;
  let clockAt = null; // { startAt, signalEnd, closeAt } on this device's clock
  let profileSent = null;

  const levelTitle = i => `Level ${LEVELS[i].n}: ${LEVELS[i].name.toLowerCase()}`;
  const nameOf = id => { const p = latest.room.view.players.find(x => x.id === id); return p ? esc(p.name) : ''; };
  const who = id => (id === latest.room.me ? 'You' : nameOf(id));
  const partnerOf = room => room.players.find(p => p.id !== room.me);

  function syncProgress(room, send) {
    const mine = room.view.progress[room.me];
    if (mine.loaded) {
      store.set('morse:progress', JSON.stringify({ level: mine.level, recent: mine.recent }));
      profileSent = null;
    } else if (profileSent !== room.code) {
      profileSent = room.code;
      let saved = {};
      try { saved = JSON.parse(store.get('morse:progress')) || {}; } catch {}
      send({ type: 'profile', level: saved.level, recent: saved.recent }).then(r => { if (!r.ok) profileSent = null; });
    }
  }

  function render(root, room, send) {
    const v = room.view;
    latest = { root, room, send };
    syncProgress(room, send);

    const now = performance.now();
    if (v.live) {
      const startAt = now + v.live.startsIn;
      clockAt = {
        startAt, signalEnd: startAt + timeline(v.live.code).length * v.live.dot,
        closeAt: v.live.closesIn == null ? null : now + v.live.closesIn,
      };
    } else if (chart.open && chart.dataset.live) chart.close();

    const k = JSON.stringify([room.code, v.phase, v.rounds.length, v.live && v.live.id,
      v.phase === 'ready' && [v.settings, v.shared, v.progress]]);
    if (k !== key || !root.querySelector('.game')) {
      const f = root.contains(document.activeElement) && document.activeElement.dataset.f;
      const samePhase = ui && ui.phase === v.phase;
      key = k;
      clearInterval(ticker);
      if (tape) tape.stop();
      hush();
      tape = null;
      const page = el('div', `page game is-${v.phase}`);
      const bar = el('header', 'bar', `<a href="/">Quit</a><span>${heading(v)}</span>`);
      bar.append(soundButton());
      page.append(bar);
      ui = { phase: v.phase, page, update: null };
      ({ ready, compose, live, reveal, done })[v.phase](page, room, send);
      root.replaceChildren(page);
      showSound();
      if (!samePhase) window.scrollTo(0, 0);
      const back = f && page.querySelector(`[data-f="${f}"]`);
      if (back) back.focus({ preventScroll: true });
      if (ui.mounted) ui.mounted();
    }
    if (ui.update) ui.update(room);
  }

  function heading(v) {
    if (v.phase === 'ready') return '';
    if (v.phase === 'done') return 'Final score';
    const n = v.rounds.length + (v.phase === 'reveal' ? 0 : 1);
    return `${v.settings.mode === 'coop' ? 'Message' : 'Round'} ${n} of ${v.total}`;
  }
  function body(page, ...children) {
    const b = el('div', 'body');
    b.append(...children);
    page.append(b);
    return b;
  }

  function choice(title, name, options, current, onpick) {
    const g = el('fieldset', 'choice', `<legend>${title}</legend>`);
    const row = el('div', 'options');
    for (const o of options) {
      const b = button(o.label, () => { if (o.value !== current) onpick(o.value); }, 'option', `${name}-${o.value}`);
      b.setAttribute('aria-pressed', o.value === current);
      b.disabled = !!o.disabled;
      row.append(b);
    }
    g.append(row);
    return g;
  }

  function progressLine(p) {
    const lvl = LEVELS[p.level], last = p.level === LEVELS.length - 1;
    const right = p.recent.filter(Boolean).length;
    const pips = Array.from({ length: 10 }, (_, i) => `<i class="${i < p.recent.length ? (p.recent[i] ? 'yes' : 'no') : ''}"></i>`).join('');
    return el('div', 'progress', `<p><b>You’re on level ${lvl.n}, ${lvl.name.toLowerCase()}.</b> ${last
      ? 'That’s the last one.' : 'Get 8 of your last 10 rounds right first time to unlock the next.'}</p>
      <div class="pips" role="img" aria-label="${right} right of your last ${p.recent.length}">${pips}</div>`);
  }

  function ready(page, room, send) {
    const v = room.view, s = v.settings, coop = s.mode === 'coop';
    const set = more => send({ type: 'settings', ...more });
    const mine = v.progress[room.me], theirs = partnerOf(room);
    const options = el('div', 'settings');
    options.append(
      choice('Game', 'mode', [{ value: 'versus', label: 'Race' }, { value: 'coop', label: 'Secret messages' }], s.mode, mode => set({ mode })),
      choice('Speed', 'speed', [{ value: 'slow', label: 'Slow' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }], s.speed, speed => set({ speed })));
    if (!coop) options.append(choice('Level', 'level', LEVELS.map((l, i) => ({
      value: i, disabled: i > v.shared, label: i === 5 ? '5+' : String(l.n),
    })), s.level, level => set({ level })));

    const lvl = LEVELS[s.level], before = s.level ? LEVELS[s.level - 1].letters : '';
    const parts = [
      el('h1', 'big', coop ? 'Send each other secrets' : levelTitle(s.level)),
      el('p', 'lede', coop
        ? 'One of you writes a message and it goes out in Morse. The other decodes it. Then you swap. You share one score.'
        : 'The same signal plays for you both. The first right answer scores, and the faster it comes, the more it’s worth.'),
      options];
    if (!coop && mine.level > v.shared && theirs) parts.push(el('p', 'note', `Races use levels you’ve both unlocked. ${esc(theirs.name)} is still on level ${LEVELS[v.shared].n}.`));
    parts.push(button(coop ? 'Start sending' : 'Start the race', () => send({ type: 'go' }), 'go', 'go'));
    if (!coop) parts.push(progressLine(mine));
    const fresh = coop ? LEVELS[mine.level].letters : [...lvl.letters].filter(c => !before.includes(c)).join('') || lvl.letters;
    const learn = el('section', 'learn', `<h2>${!coop && before && fresh !== lvl.letters ? 'New letters at this level' : 'Your letters'}</h2><p>Tap one to hear it.</p>`);
    learn.append(letterGrid(fresh, true, false), button('See the whole chart', () => openChart(mine.level, false), 'link', 'chart'));
    parts.push(learn);
    body(page, ...parts);
  }

  function compose(page, room, send) {
    const v = room.view, theirs = partnerOf(room);
    if (v.sender !== room.me) {
      tape = makeTape();
      page.append(tape.root);
      body(page, el('h1', 'big', `${nameOf(v.sender)} is writing you a message`),
        el('p', 'lede', 'It’ll come through in Morse. Brush up on your letters while you wait.'),
        button('See the chart', () => openChart(v.progress[room.me].level, false), 'plain'));
      return;
    }
    const known = LEVELS[v.progress[theirs.id].level].letters;
    const form = el('form', 'answer'), input = el('input'), hint = el('p', 'note'), out = el('div', 'preview');
    Object.assign(input, { maxLength: v.messageMax, autocomplete: 'off', spellcheck: false, enterKeyHint: 'send' });
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('aria-label', 'Your secret message');
    input.oninput = () => {
      const at = input.selectionStart;
      const clean = input.value.toUpperCase().replace(/[^A-Z ]/g, '');
      if (clean !== input.value) { const cut = input.value.length - clean.length; input.value = clean; input.setSelectionRange(at - cut, at - cut); }
      out.innerHTML = clean.trim() ? clean.trim().split(/ +/).map(w => `<span>${[...w].map(c => `<span class="unit"><b>${c}</b>${marks(CODE[c])}</span>`).join('')}</span>`).join('') : '';
      const hard = [...new Set(clean.replace(/ /g, ''))].filter(c => !known.includes(c));
      hint.textContent = hard.length ? `${theirs.name} hasn’t unlocked ${hard.join(', ')} yet, so they’ll be shown the code for ${hard.length === 1 ? 'it' : 'those'}.` : `Up to ${v.messageMax} letters. ${theirs.name} won’t see it.`;
    };
    form.onsubmit = e => { e.preventDefault(); if (input.value.trim()) send({ type: 'compose', text: input.value }); };
    const b = el('button', '', 'Send');
    form.append(input, b);
    body(page, el('h1', 'big', `Write ${esc(theirs.name)} a secret`), form, hint, out);
    input.oninput();
    ui.mounted = () => input.focus({ preventScroll: true });
  }

  function live(page, room, send) {
    const v = room.view, L = v.live, sending = L.sender === room.me;
    const single = L.level != null && LEVELS[L.level].kind === 'letter';
    tape = makeTape();
    const t = tape;
    page.append(t.root);
    const head = el('h1', 'big'), say = el('p', 'lede status');
    say.setAttribute('role', 'status');

    // Play once per signal: a refresh part way through doesn't restart it.
    ui.mounted = () => {
      if (playedId === `${room.code}:${L.id}` && L.startsIn < 0) return;
      playedId = `${room.code}:${L.id}`;
      if (clockAt.signalEnd > performance.now()) t.play(L.code, L.dot, L.startsIn);
      if (ui.input) ui.input.focus({ preventScroll: true });
    };

    if (sending) {
      const guesses = el('ol', 'tries');
      body(page, head, breakdown(L.text, false), say, guesses);
      ui.update = r => {
        const o = r.view.live.others[0], n = nameOf(o.id);
        head.textContent = performance.now() < clockAt.signalEnd ? 'Sending' : 'Sent';
        say.innerHTML = o.count ? `${n} has ${plural(r.view.maxTries - o.count, 'try').replace('trys', 'tries')} left.`
          : o.replays ? `${n} is listening again.` : `${n} is decoding it.`;
        guesses.innerHTML = o.tries.map(tryHtml).join('');
      };
      ticker = setInterval(() => ui.update && ui.update(latest.room), 500);
      return;
    }

    // Letters get a pad of big keys. Words get a text box, for the phone's own keyboard.
    let pad = null, form = null, busy = false;
    const answer = async text => {
      if (busy) return false;
      if (performance.now() < clockAt.startAt) return false;
      busy = true;
      const r = await send({ type: 'guess', text });
      busy = false;
      return r.ok;
    };
    if (single) {
      pad = el('div', 'pad');
      pad.setAttribute('role', 'group');
      pad.setAttribute('aria-label', 'Your answer');
      for (const c of [...LEVELS[L.level].letters].sort()) { const b = button(c, () => answer(c)); b.dataset.c = c; pad.append(b); }
    } else {
      form = el('form', 'answer');
      const input = el('input');
      Object.assign(input, { maxLength: 40, autocomplete: 'off', spellcheck: false, enterKeyHint: 'send' });
      input.setAttribute('autocapitalize', 'characters');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('aria-label', 'What did it say?');
      form.append(input, el('button', '', 'Send'));
      form.onsubmit = async e => {
        e.preventDefault();
        const text = input.value;
        if (!text.trim()) return;
        input.focus({ preventScroll: true });
        if (await answer(text) && input.value === text) input.value = '';
      };
      ui.input = input;
    }

    const again = button('', async () => {
      const r = await send({ type: 'replay' });
      if (r.ok && t === tape) t.play(L.code, L.dot, 250);
    }, 'plain');
    const peek = button('', async () => {
      const r = await send({ type: 'peek' });
      if (r.ok && t === tape) openChart(latest.room.view.progress[room.me].level, true);
    }, 'plain');
    const pass = button('Give up', () => send({ type: 'pass' }), 'plain');
    const tools = el('div', 'tools');
    tools.append(again, peek, pass);
    const tries = el('ol', 'tries'), worth = el('p', 'worth', '<b></b><span></span>');
    const extra = L.newLetters.length ? el('div', 'given', `<p>New letters in this message:</p>`) : null;
    if (extra) extra.append(letterGrid(L.newLetters, false, false));

    const b = body(page, head, say);
    if (extra) b.append(extra);
    b.append(pad || form, tries, worth, tools);

    ui.key = c => { if (pad) { const k = pad.querySelector(`[data-c="${c}"]`); if (k && !k.disabled) k.click(); } };
    ui.update = r => {
      const v = r.view, L = v.live, m = L.mine, o = L.others[0], now = performance.now();
      const early = now < clockAt.startAt, playing = now < clockAt.signalEnd;
      const left = v.maxTries - m.tries.length;
      const secs = clockAt.closeAt == null ? null : Math.max(0, Math.ceil((clockAt.closeAt - now) / 1000));
      const beaten = L.first && L.first !== r.me;

      const title = m.right ? (beaten ? 'You got it' : `You got it: ${plural(L.points, 'point')}`)
        : m.done ? 'Out of this one' : early ? 'Get ready' : beaten ? `${nameOf(L.first)} got it first` : 'What does it say?';
      if (head.innerHTML !== title) head.innerHTML = title;
      const line = m.done ? `Waiting for ${nameOf(o.id)}.`
        : beaten ? 'No points left, but a right answer still counts towards your next level.'
        : early ? 'The signal is about to start.'
        : m.tries.length ? `Not quite. ${left === 1 ? 'One try' : `${left} tries`} left.`
        : o && o.count ? `${nameOf(o.id)} has had a wrong guess.` : single ? 'It’s a single letter.' : L.level != null && LEVELS[L.level].kind === 'phrase' ? 'It’s a phrase. Spaces don’t matter.' : 'Type it as you hear it.';
      if (say.innerHTML !== line) say.innerHTML = line;

      const html = m.tries.map(tryHtml).join('');
      if (tries.dataset.n !== String(m.tries.length)) { tries.innerHTML = html; tries.dataset.n = m.tries.length; }

      if (pad) for (const k of pad.children) {
        const used = m.tries.find(t => t.text === k.dataset.c);
        k.disabled = m.done || early || !!used;
        k.className = used ? (used.right ? 'right' : 'wrong') : '';
      }
      if (form) { form.classList.toggle('off', m.done); form.lastChild.disabled = m.done || early; ui.input.readOnly = m.done; }

      const lost = (v.maxReplays - m.replays);
      again.innerHTML = `Replay <small>${lost ? `${lost} left, &minus;${v.pay.replay}` : 'none left'}</small>`;
      again.disabled = m.done || playing || !lost;
      peek.innerHTML = `Peek at chart <small>${m.peeked ? 'paid for' : `&minus;${v.pay.peek}`}</small>`;
      peek.disabled = m.done;
      pass.disabled = m.done || early;

      const p = v.pay, late = Math.min(1, Math.max(0, (now - clockAt.signalEnd) / p.fallMs));
      const pts = Math.max(p.least, Math.round(p.full - (p.full - p.slow) * late - p.replay * m.replays - (m.peeked ? p.peek : 0) - p.miss * m.tries.filter(t => !t.right).length));
      worth.classList.toggle('hidden', m.done && !L.first && secs == null);
      worth.firstChild.textContent = m.done || beaten ? '' : `Worth ${pts}`;
      worth.lastChild.textContent = secs == null || early ? '' : `${secs}s left`;
    };
    ticker = setInterval(() => ui.update && ui.update(latest.room), 200);
  }

  // A guess, with the letters that were right picked out and what it sounds like.
  const tryHtml = t => `<li class="${t.right ? 'right' : ''}">${[...t.text].map((c, i) =>
    `<span class="unit ${t.hits[i] ? 'hit' : 'miss'}"><b>${c}</b>${marks(CODE[c])}</span>`).join('')}<span class="sr">${t.right ? 'Right' : `${t.hits.filter(Boolean).length} of ${t.hits.length} letters right`}</span></li>`;

  function breakdown(text, playable) {
    const d = el('div', 'breakdown');
    for (const w of text.split(' ')) {
      const word = el('div', 'word');
      for (const c of w) word.append(playable ? hearable(c) : el('span', 'letter', `<b>${c}</b>${marks(CODE[c])}`));
      d.append(word);
    }
    return d;
  }

  function reveal(page, room, send) {
    const v = room.view, r = v.rounds[v.rounds.length - 1], coop = !!r.sender;
    tape = makeTape();
    const t = tape;
    page.append(t.root);
    const other = partnerOf(room);
    const title = coop
      ? (r.first ? `${who(r.first)} cracked it` : 'It got away')
      : r.first ? `${who(r.first)} got it first` : 'Nobody got it';
    const lines = Object.entries(r.results).map(([id, x]) => {
      const won = r.first === id;
      const costs = [x.replays && plural(x.replays, 'replay'), x.peeked && 'a peek'].filter(Boolean).join(' and ');
      const li = el('li', '', `<p><b>${who(id)}</b> ${won ? `<strong>+${r.points}</strong>` : x.right ? 'got it too' : x.tries.length ? 'missed it' : 'didn’t answer'}${costs ? ` <small>with ${costs}</small>` : ''}</p>`);
      if (x.tries.length) li.append(el('ol', 'tries', x.tries.map(tryHtml).join('')));
      return li;
    });
    const list = el('ul', 'results');
    list.append(...lines);

    const parts = [el('h1', 'big', title), breakdown(r.text, true)];
    const mine = r.unlocked[room.me];
    if (mine != null) parts.push(el('p', 'unlock', `<b>You’ve unlocked level ${LEVELS[mine].n}: ${LEVELS[mine].name.toLowerCase()}.</b> ${
      v.shared >= mine ? (v.rounds.length >= v.total ? 'Your next race starts there.' : 'The next signal comes from it.') : `Races move up once ${other ? esc(other.name) : 'the other player'} unlocks it too.`}`));
    const foot = el('div', 'tools');
    const last = v.rounds.length >= v.total;
    foot.append(
      button(last ? 'See the final score' : coop ? 'Next message' : 'Next signal', () => send({ type: 'go' }), '', 'go'),
      button('Hear it again', () => t.play(r.code, r.dot, 150), 'plain'),
      button('See the chart', () => openChart(v.progress[room.me].level, false), 'plain'));
    parts.push(foot, list, el('p', 'sofar', coop
      ? `${sum(v)} points together so far`
      : v.players.map(p => `${who(p.id)} <b>${v.totals[p.id]}</b>`).join(' &nbsp; ')));
    if (!coop) parts.push(progressLine(v.progress[room.me]));
    body(page, ...parts);
  }

  const sum = v => Object.values(v.totals).reduce((a, b) => a + b, 0);

  function done(page, room, send) {
    const v = room.view, coop = v.settings.mode === 'coop';
    const [a, b] = [...v.players].sort((x, y) => v.totals[y.id] - v.totals[x.id]);
    const title = coop ? `${sum(v)} points together`
      : v.totals[a.id] === v.totals[b.id] ? 'It’s a tie' : a.id === room.me ? 'You win' : `${esc(a.name)} wins`;
    const parts = [el('h1', 'title', title)];
    if (!coop) parts.push(el('p', 'final', [a, b].map(p => `<span>${who(p.id)} <b>${v.totals[p.id]}</b></span>`).join('')));
    parts.push(button('Play again', () => send({ type: 'restart' }), 'go'));
    const table = el('ul', 'log', v.rounds.map(r => `<li><b>${r.text}</b>${marksFor(r.text)}<span>${r.first ? `${who(r.first)} +${r.points}` : 'Nobody'}</span></li>`).join(''));
    parts.push(table);
    if (!coop) parts.push(progressLine(v.progress[room.me]));
    body(page, ...parts);
  }
  const marksFor = text => `<span class="run">${[...text.replace(/ /g, '')].map(c => marks(CODE[c])).join('')}</span>`;

  // A real keyboard answers letter rounds with one key press.
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || chart.open || !ui || ui.phase !== 'live' || !ui.key) return;
    if (e.target.closest && e.target.closest('input')) return;
    if (/^[a-z]$/i.test(e.key)) ui.key(e.key.toUpperCase());
  });

  return { render, renderWaiting };
})();
