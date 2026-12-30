// Bomb Defusal UI. render(root, room, send) is called on every update.
// The Defuser gets a bomb and no manual; the Expert gets a manual and no bomb.
// Modules draw themselves: see Bomb.module and public/games/bomb/.
window.Bomb = (() => {
  const modules = {};
  return {
    modules,
    // def.mount(root, { view, press }) builds the module once and returns
    // update(view, solved), called after every change. press(input) resolves to
    // true once the server has taken it.
    module(id, def) { modules[id] = def; },
  };
})();

window.GameUIs = window.GameUIs || {};
window.GameUIs.bomb = (() => {
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mmss = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const partnerOf = room => room.players.find(p => p.id !== room.me);

  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function button(html, onclick, cls) {
    const b = el('button', cls, html);
    b.type = 'button';
    b.onclick = onclick;
    return b;
  }

  // --- best times, kept in this browser ------------------------------------
  const best = () => { try { return JSON.parse(store.get('bomb:best')) || {}; } catch { return {}; } };
  // Returns true if this round holds the record, however often it's drawn.
  function record(r) {
    if (!r.won) return false;
    const all = best(), old = all[r.level];
    if (old && (old.id === r.id || old.ms <= r.used)) return old.id === r.id;
    all[r.level] = { ms: r.used, id: r.id };
    store.set('bomb:best', JSON.stringify(all));
    return true;
  }

  // --- sound ---------------------------------------------------------------
  let audio = null, muted = store.get('bomb:mute') === '1';
  for (const e of ['pointerup', 'keydown']) addEventListener(e, () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audio && Ctx) audio = new Ctx();
    if (audio && audio.state !== 'running') audio.resume().catch(() => {});
  }, { capture: true });
  function tone(freq, ms, { type = 'square', vol = .08, to = freq, wait = 0 } = {}) {
    if (muted || !audio || audio.state !== 'running') return;
    const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + wait / 1000, end = t + ms / 1000;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, end);
    v.gain.setValueAtTime(vol, t);
    v.gain.exponentialRampToValueAtTime(.0001, end);
    o.connect(v).connect(audio.destination);
    o.start(t);
    o.stop(end);
  }
  function boom() {
    if (muted || !audio || audio.state !== 'running') return;
    const n = audio.sampleRate * 1.6, buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain();
    s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 500; v.gain.value = .7;
    s.connect(f).connect(v).connect(audio.destination);
    s.start();
    tone(120, 900, { type: 'sine', vol: .5, to: 30 });
  }
  const sound = {
    tick: fast => tone(fast ? 1500 : 1000, 40, { vol: .05 }),
    strike: () => tone(160, 450, { type: 'sawtooth', vol: .16, to: 90 }),
    good: () => { tone(880, 90); tone(1320, 160, { wait: 90 }); },
    win: () => [660, 880, 1100, 1320].forEach((f, i) => tone(f, 180, { type: 'triangle', vol: .16, wait: i * 120 })),
    boom,
  };
  function soundButton() {
    const label = () => (muted ? 'Sound is off' : 'Sound is on');
    const b = button(label(), () => { muted = !muted; store.set('bomb:mute', muted ? '1' : '0'); b.textContent = label(); }, 'link');
    return b;
  }

  // --- the timer -----------------------------------------------------------
  const SEGS = ['M6 3h18l-4 5H10z', 'M27 6v18l-5-4v-9z', 'M27 30v18l-5-5v-9z', 'M6 51h18l-4-5H10z', 'M3 30v18l5-5v-9z', 'M3 6v18l5-4v-9z', 'M7 27l3-3h10l3 3-3 3H10z'];
  const LIT = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356'];
  function makeClock() {
    const root = el('div', 'clock');
    root.setAttribute('role', 'timer');
    const digit = () => `<svg viewBox="0 0 30 54" aria-hidden="true">${SEGS.map(d => `<path d="${d}"/>`).join('')}</svg>`;
    root.innerHTML = `${digit()}<svg class="colon" viewBox="0 0 10 54" aria-hidden="true"><path class="on" d="M2 15h6v6H2zM2 33h6v6H2z"/></svg>${digit()}${digit()}`;
    const digits = [...root.querySelectorAll('svg:not(.colon)')];
    let shown = null;
    return { root, set(ms) {
      const text = mmss(Math.ceil(ms / 1000) * 1000);
      if (text === shown) return false;
      shown = text;
      root.setAttribute('aria-label', `${text} left`);
      [...text.replace(':', '')].forEach((n, i) => [...digits[i].children].forEach((p, k) => p.classList.toggle('on', LIT[n].includes(k))));
      return true;
    } };
  }
  const hero = document.getElementById('heroClock');
  if (hero) { const c = makeClock(); c.set(300000); hero.append(c.root); }

  // --- waiting room --------------------------------------------------------
  function renderWaiting(root, room, { link, copy, copyCode, start }) {
    const isHost = room.hostId === room.me, partner = partnerOf(room);
    root.innerHTML = `
      <header class="bar"><a href="/">&larr; All games</a></header>
      <h1 class="halves"><span class="mat">Room</span> <span class="paper">${room.code}</span></h1>
      <div class="split">
        <div class="mat">
          <ul class="crew">
            <li>${esc(room.players.find(p => p.id === room.me).name)} <small>(you)</small></li>
            <li>${partner ? `${esc(partner.name)}${partner.online ? '' : ' <small>(offline)</small>'}` : 'Nobody else yet'}</li>
          </ul>
          <div id="startSpot"></div>
        </div>
        <div class="paper entry">
          <div class="field">
            <label for="shareLink">Send this link to your partner</label>
            <input id="shareLink" readonly value="${esc(link)}">
            <button id="copy" ${partner ? 'class="plain"' : ''}>Copy link</button>
          </div>
          <div class="field"><p>Or read them the code.</p><button class="plain" id="copyCode">Copy code</button></div>
        </div>
      </div>`;
    root.querySelector('#copy').onclick = copy;
    root.querySelector('#copyCode').onclick = copyCode;
    root.querySelector('#startSpot').append(!isHost ? el('p', 'lede', 'Waiting for the host to start.')
      : !partner ? el('p', 'lede', 'It takes two. Start once they join.') : button('Start game', () => start(), 'go'));
  }

  // --- the game ------------------------------------------------------------
  let key = '', ui = null, ticker = null;

  function render(root, room, send) {
    const v = room.view;
    const k = JSON.stringify([room.code, room.me, v.round, v.phase, v.phase === 'ready' && [v.level, partnerOf(room).name]]);
    if (k !== key || !root.querySelector('.game')) {
      const before = ui && ui.phase, focus = root.contains(document.activeElement) && document.activeElement.textContent;
      key = k;
      clearInterval(ticker);
      ui = { phase: v.phase, update: null };
      const page = el('div', 'page game');
      ({ ready, live: v.role === 'defuser' ? defuse : advise, over })[v.phase](page, room, send, before);
      root.replaceChildren(page);
      if (before !== v.phase) scrollTo(0, 0);
      else if (focus) { const b = [...page.querySelectorAll('button')].find(b => b.textContent === focus); if (b) b.focus({ preventScroll: true }); }
    }
    if (ui.update) ui.update(room);
  }
  function bar(text) {
    const b = el('header', 'bar', `<a href="/">Quit</a><span>${text}</span>`);
    b.append(soundButton());
    return b;
  }

  function ready(page, room, send) {
    const v = room.view, partner = esc(partnerOf(room).name), defusing = v.role === 'defuser', times = best();
    page.classList.add(defusing ? 'mat' : 'paper');
    const levels = el('fieldset', 'levels', '<legend>Difficulty</legend>');
    for (const l of v.levels) {
      const b = button(`<b>${l.name}</b><span>${l.modules} modules, ${l.ms / 60000} minutes</span><span>${times[l.id] ? `Your best: ${mmss(times[l.id].ms)}` : 'Not cleared yet'}</span>`,
        () => { if (l.id !== v.level) send({ type: 'level', level: l.id }); }, 'level');
      b.setAttribute('aria-pressed', l.id === v.level);
      levels.append(b);
    }
    const body = el('div', 'body', `
      <h1 class="big">${defusing ? 'You’re the Defuser' : 'You’re the Expert'}</h1>
      <p class="lede">${defusing
        ? `You’ll see the bomb. ${partner} has the only manual, so describe everything and do as you’re told.`
        : `You’ll have the manual. Only ${partner} can see the bomb, so ask what’s there and tell them what to do.`}</p>`);
    body.append(levels, button('Start the timer', () => send({ type: 'go' }), 'go'),
      el('p', '', `Three strikes and it blows. Keep your screens hidden from each other. You swap roles next round, and the bomb and the manual are new every time.`));
    page.append(bar(`Round ${v.round}`), body);
  }

  // The Defuser's bench.
  function defuse(page, room, send) {
    const v = room.view, B = v.bomb;
    page.classList.add('mat');
    const clock = makeClock(), lamps = el('div', 'lamps', '<i></i>'.repeat(v.maxStrikes));
    lamps.setAttribute('role', 'img');
    const say = el('p', 'sr');
    say.setAttribute('role', 'status');
    const bomb = el('div', 'bomb'), top = el('div', 'top'), plate = el('div', 'plate', `
      <p class="serial"><small>Serial number</small><b>${B.serial}</b></p>
      <div class="bay" role="img" aria-label="${B.batteries === 1 ? '1 battery' : `${B.batteries || 'No'} batteries`}">${'<i></i>'.repeat(B.batteries) || '<span>Battery bay empty</span>'}</div>`);
    top.append(clock.root, lamps);
    const grid = el('div', `modules of-${B.modules.length}`);
    const parts = B.modules.map((m, i) => {
      const box = el('section', 'module', `<header><h2>${m.name}</h2><span></span></header>`), inner = el('div', `inner ${m.type}`);
      let busy = false;
      const update = Bomb.modules[m.type].mount(inner, { view: m.view, press: async input => {
        if (busy) return false; // a double tap isn't two moves
        busy = true;
        const r = await send({ type: 'press', module: i, input });
        busy = false;
        return r.ok;
      } });
      box.append(inner);
      grid.append(box);
      return { box, update, lamp: box.querySelector('header span') };
    });
    bomb.append(top, plate, grid, say);
    page.append(bar('You’re the Defuser'), bomb);

    let seen = null, endsAt = 0;
    const tick = () => {
      const left = Math.max(0, endsAt - performance.now());
      if (clock.set(left) && left > 0) { sound.tick(left < 30000); top.classList.toggle('last', left <= 30000); }
    };
    ui.update = r => {
      const b = r.view.bomb;
      endsAt = performance.now() + b.endsIn;
      [...lamps.children].forEach((x, i) => x.classList.toggle('on', i < b.strikes));
      lamps.setAttribute('aria-label', `${b.strikes} of ${v.maxStrikes} strikes`);
      b.modules.forEach((m, i) => {
        const p = parts[i], was = seen && seen.modules[i];
        p.update(m.view, m.solved);
        p.box.classList.toggle('solved', m.solved);
        p.lamp.textContent = m.solved ? 'Solved' : '';
        if (was && m.strikes > was.strikes) {
          sound.strike();
          say.textContent = `Strike ${b.strikes}`;
          p.box.classList.remove('hit');
          void p.box.offsetWidth;
          p.box.classList.add('hit');
        } else if (was && m.solved && !was.solved) { sound.good(); say.textContent = `${m.name} solved`; }
      });
      seen = b;
      tick();
    };
    ticker = setInterval(tick, 100);
  }

  // The Expert's manual. Nothing here says how the bomb is doing.
  let reading = { round: null, tab: 'basics', query: '' };
  function advise(page, room) {
    const v = room.view, round = `${room.code}:${v.round}`;
    if (reading.round !== round) reading = { round, tab: 'basics', query: '' };
    page.classList.add('paper');
    const tools = el('div', 'finder'), tabs = el('nav', 'tabs'), sheet = el('article', 'sheet');
    tabs.setAttribute('aria-label', 'Manual pages');
    const search = el('input');
    Object.assign(search, { type: 'search', placeholder: 'Search the manual', value: reading.query, autocomplete: 'off', spellcheck: false });
    search.setAttribute('aria-label', 'Search the manual');
    for (const p of v.manual) {
      const b = button(p.name, () => { reading.tab = p.id; reading.query = search.value = ''; draw(); scrollTo(0, 0); });
      b.dataset.id = p.id;
      tabs.append(b);
    }
    search.oninput = () => { reading.query = search.value; draw(); scrollTo(0, 0); };
    tools.append(tabs, search);

    const wordsIn = b => b.text || (b.steps ? b.steps.join(' ') : b.columns.flat().map(id => BombGlyphs.GLYPHS[id].words).join(' '));
    function draw() {
      const words = reading.query.toLowerCase().split(/\s+/).filter(Boolean);
      for (const b of tabs.children) { const on = !words.length && b.dataset.id === reading.tab; if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
      sheet.replaceChildren();
      if (!words.length) {
        const p = v.manual.find(p => p.id === reading.tab);
        sheet.append(el('h1', 'big', esc(p.name)), ...p.sections.map(s => section(s, [])));
        return;
      }
      for (const p of v.manual) {
        const hits = p.sections.filter(s => {
          const text = `${p.name} ${s.title} ${s.blocks.map(wordsIn).join(' ')}`.toLowerCase();
          return words.every(w => text.includes(w));
        });
        if (hits.length) sheet.append(el('h1', 'big', esc(p.name)), ...hits.map(s => section(s, words)));
      }
      if (!sheet.children.length) sheet.append(el('p', 'lede', 'Nothing matches that. Try one word, such as “battery”, “yellow” or, for a symbol, what it looks like: “moon”, “ladder”.'));
    }
    function section(s, words) {
      const box = el('section', '', `<h2>${esc(s.title)}</h2>`);
      for (const b of s.blocks) {
        if (b.columns) box.append(el('div', 'columns', b.columns.map(c => `<ol>${c.map(id =>
          `<li class="${words.some(w => BombGlyphs.GLYPHS[id].words.includes(w)) ? 'found' : ''}">${BombGlyphs.glyph(id)}</li>`).join('')}</ol>`).join('')));
        else if (b.steps) box.append(el('ol', 'steps', b.steps.map(t => `<li><span>${mark(t, words)}</span></li>`).join('')));
        else box.append(el('p', '', mark(b.text, words)));
      }
      return box;
    }
    function mark(text, words) {
      if (!words.length) return esc(text);
      const re = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
      return text.split(re).map((t, i) => (i % 2 ? `<mark>${esc(t)}</mark>` : esc(t))).join('');
    }
    draw();
    page.append(bar('You’re the Expert'), tools, sheet);
  }

  function over(page, room, send, before) {
    const v = room.view, r = v.result, record_ = record(r), was = best()[r.level];
    const level = v.levels.find(l => l.id === r.level).name;
    page.classList.add(r.won ? 'won' : 'lost');
    if (before === 'live') { page.classList.add('fresh'); sound[r.won ? 'win' : 'boom'](); }
    const body = el('div', 'body', `
      <h1 class="huge">${r.won ? 'Defused' : 'Boom'}</h1>
      <p class="lede">${r.won ? `Cleared on ${level} in ${mmss(r.used)}.${record_ ? ' That’s your best time.' : ` Your best is ${mmss(was.ms)}.`}`
        : r.reason === 'time' ? 'The timer reached zero.' : 'That was the third strike.'}</p>
      <dl class="stats"><div><dt>Time left</dt><dd>${mmss(r.left)}</dd></div><div><dt>Strikes</dt><dd>${r.strikes} of ${v.maxStrikes}</dd></div></dl>
      <table><thead><tr><th scope="col">Module</th><th scope="col">Strikes</th><th scope="col">Time taken</th></tr></thead><tbody>${r.modules.map(m =>
        `<tr><th scope="row">${m.name}</th><td>${m.strikes}</td><td>${m.took == null ? 'Not solved' : mmss(m.took)}</td></tr>`).join('')}</tbody></table>`);
    const next = el('div', 'next');
    next.append(button('Swap roles and go again', () => send({ type: 'next' }), 'go'));
    body.insertBefore(next, body.querySelector('table'));
    page.append(bar(`Round ${v.round}`), body);
  }

  return { render, renderWaiting };
})();
