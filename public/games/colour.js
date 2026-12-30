// Colour Recall UI. render(root, room, send) is called on every update.
// The screen itself is the colour: the target while it's on show, your mix
// while you rebuild it, and full-height bands of every guess at the reveal.
// The page is only rebuilt when the phase changes, so a slider you're
// dragging is never yanked away when another player locks in.
window.GameUIs = window.GameUIs || {};
window.GameUIs.colour = (() => {
  let key = '';
  let draft = null;      // { h, s, l } I'm building; survives re-renders
  let draftRound = 0;
  let hideAt = 0;        // local clock time the colour hides
  let timedView = null;
  let tick = null;
  let latest = null;     // last root/room/send, for the local hide timer

  // --- colour helpers ---------------------------------------------------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const START = { h: 0, s: 50, l: 100 }; // every guess starts white; the colour comes in as Light comes down
  const css = ({ h, s, l }) => `hsl(${h} ${s}% ${l}%)`;

  function hslToRgb({ h, s, l }) {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return [f(0), f(8), f(4)].map(x => Math.round(x * 255));
  }
  const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  function hexToHsl(hex) {
    const [r, g, b] = hexToRgb(hex).map(x => x / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: Math.round((h * 60 + 360) % 360), s: d ? Math.round(d / (1 - Math.abs(2 * l - 1)) * 100) : 0, l: Math.round(l * 100) };
  }
  // Dark or light text, whichever reads better on this background.
  function inkOn(rgb) {
    const lum = rgb.map(c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2] > 0.36 ? '#17130f' : '#fbf8f3';
  }
  const inkOnHex = hex => inkOn(hexToRgb(hex));

  // A rough name while you mix: "Dusty Teal", "Deep Indigo"… The reveal uses
  // the server's proper names instead.
  const HUES = [[10, 'Red'], [20, 'Vermilion'], [38, 'Orange'], [48, 'Amber'], [62, 'Yellow'], [80, 'Chartreuse'],
    [150, 'Green'], [172, 'Jade'], [190, 'Teal'], [205, 'Cyan'], [222, 'Azure'], [248, 'Blue'], [266, 'Indigo'],
    [284, 'Violet'], [304, 'Purple'], [326, 'Magenta'], [346, 'Rose'], [360, 'Red']];
  function colourName(hex) {
    const { h, s, l } = hexToHsl(hex);
    if (l > 98) return 'White';
    if (s < 10) return l < 20 ? 'Charcoal' : l > 85 ? 'Chalk' : l < 50 ? 'Slate' : 'Stone';
    let name = HUES.find(([max]) => h < max)[1];
    if (name === 'Orange' && l < 40) name = 'Rust';
    if (name === 'Amber' && l < 38) name = 'Bronze';
    if (name === 'Yellow' && l < 38) name = 'Olive';
    if (name === 'Rose' && l > 70) name = 'Pink';
    const mod = l < 28 ? 'Deep' : l > 78 ? 'Pale' : s < 32 ? 'Dusty' : s > 82 && l > 38 && l < 62 ? 'Vivid' : l < 40 ? 'Dark' : l > 66 ? 'Soft' : '';
    return mod ? `${mod} ${name}` : name;
  }

  // --- DOM helpers ------------------------------------------------------
  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  const online = (room, id) => (room.players.find(x => x.id === id) || {}).online;
  const pad = n => String(n).padStart(2, '0');

  function statusHtml(room) {
    const v = room.view;
    return v.players.filter(p => p.id !== room.me).map(p => {
      const ready = v.ready.includes(p.id);
      return `<span class="cr-pill${ready ? ' in' : ''}${online(room, p.id) ? '' : ' off'}">${esc(p.name)}<i>${ready ? 'locked in' : online(room, p.id) ? 'mixing…' : 'offline'}</i></span>`;
    }).join('');
  }

  function paintScreen(page, bg, fg) {
    page.style.setProperty('--bg', bg);
    page.style.setProperty('--fg', fg);
  }

  // --- render -----------------------------------------------------------
  function render(root, room, send) {
    const v = room.view;
    latest = { root, room, send };

    // The colour hides on our own clock; the server doesn't send an update for that.
    let phase = v.phase;
    if (phase === 'show' && v !== timedView) {
      timedView = v; // only a fresh server update re-syncs the clock
      hideAt = performance.now() + v.showLeft;
    }
    if (phase === 'show' && performance.now() >= hideAt) phase = 'guess';
    const locked = phase === 'guess' && !!v.myGuess;

    if (v.roundNo !== draftRound) { draft = null; draftRound = v.roundNo; }
    if (!draft) draft = v.myGuess ? { ...v.myGuess } : { ...START };

    const k = [v.roundNo, phase, locked, v.rounds.length].join('|');
    if (k === key && root.querySelector('.cr')) {
      for (const st of root.querySelectorAll('.cr-status')) st.innerHTML = statusHtml(room);
      return;
    }
    key = k;
    clearInterval(tick);

    root.innerHTML = '';
    const page = el('div', `cr cr-${locked ? 'locked' : phase}`);
    root.append(page);
    page.append(header(v, phase));

    if (phase === 'ready') renderReady(page, room, send);
    else if (phase === 'show') renderShow(page, room);
    else if (locked) renderLocked(page, room, send);
    else if (phase === 'guess') renderGuess(page, room, send);
    else if (phase === 'reveal') renderReveal(page, room, send);
    else renderDone(page, room, send);
  }

  // Five dots: the colours so far, and a ring for the one being played.
  function header(v, phase) {
    const bar = el('header', 'cr-bar');
    bar.append(el('span', 'cr-mark', 'Colour <em>Recall</em>'));
    const dots = el('ol', 'cr-dots');
    dots.setAttribute('aria-label', `Colour ${Math.max(1, v.roundNo)} of ${v.total}`);
    for (let i = 0; i < v.total; i++) {
      const r = v.rounds[i];
      const d = el('li', r ? 'done' : i === v.rounds.length && (phase === 'show' || phase === 'guess') ? 'now' : '');
      if (r) d.style.background = r.target;
      dots.append(d);
    }
    bar.append(dots);
    const quit = el('a', 'cr-quit', 'Quit');
    quit.href = '/';
    bar.append(quit);
    return bar;
  }

  function renderReady(page, room, send) {
    const v = room.view;
    const stage = el('section', 'cr-stage cr-center');
    stage.append(el('div', 'cr-chip',
      `<div class="cr-chip-top"><span>?</span></div>
       <div class="cr-chip-label"><span class="cr-mono">No. ${pad(v.rounds.length + 1)} / ${pad(v.total)}</span><strong>Ready?</strong></div>`));
    stage.append(el('p', 'cr-lede', `A colour appears for <b>${v.showMs / 1000} seconds</b>${v.players.length > 1 ? ', for everyone at once' : ''}. Then it’s gone, and you make it again from memory.`));
    const b = el('button', 'cr-btn', 'Show the colour');
    b.onclick = () => send({ type: 'go' });
    stage.append(b);
    if (v.players.length > 1) stage.append(el('p', 'cr-who', v.players.map(p => `<span class="cr-pill">${esc(p.name)}${p.id === room.me ? '<i>you</i>' : ''}</span>`).join('')));
    page.append(stage);
  }

  function renderShow(page, room) {
    const v = room.view;
    paintScreen(page, v.target, inkOnHex(v.target));
    const stage = el('section', 'cr-stage cr-center');
    stage.append(el('div', 'cr-count', ''));
    stage.append(el('p', 'cr-mono cr-say', 'Remember it'));
    page.append(stage);
    const bar = el('div', 'cr-timer');
    bar.style.animationDuration = `${Math.max(0, hideAt - performance.now())}ms`;
    page.append(bar);

    const count = stage.querySelector('.cr-count');
    const update = () => {
      const left = hideAt - performance.now();
      if (left <= 0) {
        clearInterval(tick);
        render(latest.root, latest.room, latest.send);
        return;
      }
      const n = String(Math.ceil(left / 1000));
      if (count.textContent !== n) {
        count.textContent = n;
        count.classList.remove('pop'); void count.offsetWidth; count.classList.add('pop');
      }
    };
    update();
    tick = setInterval(update, 50);
  }

  function renderGuess(page, room, send) {
    const v = room.view;
    const stage = el('section', 'cr-stage cr-center');
    stage.append(el('p', 'cr-mono cr-say', 'From memory'));
    const name = el('h2', 'cr-display cr-live-name');
    stage.append(name);
    page.append(stage);

    const sheet = el('div', 'cr-sheet');
    const defs = [['h', 'Hue', 359, '°'], ['s', 'Colour', 100, '%'], ['l', 'Light', 100, '%']];
    const inputs = {}, outs = {};
    for (const [k, label, max, unit] of defs) {
      const row = el('label', 'cr-slider');
      const top = el('span', 'cr-slider-top', `<span>${label}</span>`);
      outs[k] = el('output', 'cr-mono');
      outs[k].dataset.unit = unit;
      top.append(outs[k]);
      const input = el('input');
      input.type = 'range';
      input.min = 0; input.max = max; input.value = draft[k];
      input.oninput = () => { draft[k] = +input.value; paint(); };
      inputs[k] = input;
      row.append(top, input);
      sheet.append(row);
    }
    const foot = el('div', 'cr-sheet-foot');
    foot.append(el('div', 'cr-status', statusHtml(room)));
    const lock = el('button', 'cr-btn', 'Lock it in');
    lock.onclick = () => send({ type: 'guess', ...draft });
    foot.append(lock);
    sheet.append(foot);
    page.append(sheet);

    function paint() {
      const { h, s, l } = draft;
      const rgb = hslToRgb(draft);
      paintScreen(page, css(draft), inkOn(rgb));
      name.textContent = colourName('#' + rgb.map(x => x.toString(16).padStart(2, '0')).join(''));
      // Near white or black every hue looks the same, so these two sliders
      // keep showing colour to aim for.
      const tl = Math.min(80, Math.max(20, l));
      const hues = [0, 60, 120, 180, 240, 300, 360].map(x => `hsl(${x} ${s}% ${tl}%)`).join(',');
      inputs.h.style.setProperty('--track', `linear-gradient(to right, ${hues})`);
      inputs.s.style.setProperty('--track', `linear-gradient(to right, hsl(${h} 0% ${tl}%), hsl(${h} 100% ${tl}%))`);
      inputs.l.style.setProperty('--track', `linear-gradient(to right, #000, hsl(${h} ${s}% 50%), #fff)`);
      for (const k in inputs) {
        inputs[k].style.setProperty('--thumb', css(k === 'l' ? draft : { h, s, l: tl }));
        outs[k].textContent = draft[k] + outs[k].dataset.unit;
      }
    }
    paint();
  }

  function renderLocked(page, room, send) {
    const v = room.view;
    const rgb = hslToRgb(v.myGuess);
    paintScreen(page, css(v.myGuess), inkOn(rgb));
    const stage = el('section', 'cr-stage cr-center');
    stage.append(el('p', 'cr-mono cr-say', 'Locked in'));
    stage.append(el('h2', 'cr-display', esc(colourName('#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('')))));
    page.append(stage);
    const sheet = el('div', 'cr-sheet cr-sheet-slim');
    sheet.append(el('p', 'cr-sheet-say', 'Waiting for everyone to lock in'));
    const foot = el('div', 'cr-sheet-foot');
    foot.append(el('div', 'cr-status', statusHtml(room)));
    const change = el('button', 'cr-btn cr-ghost', 'Change');
    change.onclick = () => { draft = { ...v.myGuess }; send({ type: 'unguess' }); };
    foot.append(change);
    sheet.append(foot);
    page.append(sheet);
  }

  // The real colour, and a full-height band for each guess, best first.
  function split(room, r) {
    const v = room.view;
    const sorted = [...v.players].sort((a, b) => r.scores[b.id] - r.scores[a.id]);
    const best = r.scores[sorted[0].id];
    const wrap = el('section', 'cr-split');
    const real = el('div', 'cr-real',
      `<span class="cr-mono">The colour</span><strong class="cr-display${r.names[r.target].length > 16 ? ' cr-long' : ''}">${esc(r.names[r.target])}</strong><span class="cr-mono">${r.target.toUpperCase()}</span>`);
    real.style.background = r.target;
    real.style.color = inkOnHex(r.target);
    wrap.append(real);
    const bands = el('div', 'cr-bands');
    sorted.forEach((p, i) => {
      const g = r.guesses[p.id];
      const b = el('div', 'cr-band',
        `<span class="cr-who-band"><strong>${sorted.length === 1 ? 'You' : `${esc(p.name)}${p.id === room.me ? ' <small>(you)</small>' : ''}`}</strong>
           <span class="cr-mono">${esc(r.names[g])} · ${g.toUpperCase()}</span></span>
         ${sorted.length > 1 && r.scores[p.id] === best ? '<span class="cr-tag">Closest</span>' : ''}
         <b class="cr-score">${r.scores[p.id]}<small>%</small></b>`);
      b.style.background = g;
      b.style.color = inkOnHex(g);
      b.style.animationDelay = `${120 + i * 90}ms`;
      bands.append(b);
    });
    wrap.append(bands);
    return wrap;
  }

  function renderReveal(page, room, send) {
    const v = room.view;
    page.append(split(room, v.rounds[v.rounds.length - 1]));
    const foot = el('footer', 'cr-foot');
    const ranked = [...v.players].sort((a, b) => v.totals[b.id] - v.totals[a.id]);
    foot.append(el('div', 'cr-totals',
      `<span class="cr-mono">After ${v.rounds.length} of ${v.total}</span>` +
      ranked.map(p => `<span class="cr-pill">${esc(p.name)}<i>${v.totals[p.id]}</i></span>`).join('')));
    const b = el('button', 'cr-btn', v.rounds.length === v.total - 1 ? 'Last colour' : 'Next colour');
    b.onclick = () => send({ type: 'go' });
    foot.append(b);
    page.append(foot);
  }

  function renderDone(page, room, send) {
    const v = room.view;
    const ranked = [...v.players].sort((a, b) => v.totals[b.id] - v.totals[a.id]);
    const top = v.totals[ranked[0].id];
    const winners = ranked.filter(p => v.totals[p.id] === top);
    const iWon = winners.some(p => p.id === room.me);
    const names = winners.map(p => p.id === room.me ? 'You' : esc(p.name));
    const solo = v.players.length === 1;
    const headline = solo ? `${top} points.` : winners.length > 1 ? `${names.join(' & ')} tie.` : `${names[0]} win${iWon ? '' : 's'}.`;

    const stage = el('section', 'cr-stage cr-final');
    stage.append(el('p', 'cr-mono cr-say', `${v.total} colours later`));
    stage.append(el('h1', 'cr-display cr-headline', headline));
    stage.append(el('p', 'cr-lede', solo ? `Out of ${v.total * 100}.` : `${top} points out of ${v.total * 100}.`));

    // My palette: each real colour over my guess for it.
    const pal = el('div', 'cr-palette');
    v.rounds.forEach((r, i) => {
      const c = el('div', 'cr-pc',
        `<i style="background:${r.target}" title="${esc(r.names[r.target])}"></i><i style="background:${r.guesses[room.me]}"></i>
         <span class="cr-mono">${pad(i + 1)}</span><b>${r.scores[room.me]}</b>`);
      c.style.animationDelay = `${i * 80}ms`;
      pal.append(c);
    });
    stage.append(pal);
    stage.append(el('p', 'cr-mono cr-caption', 'Your palette · the real colour on top, yours below'));

    const list = el('ol', 'cr-standings');
    list.innerHTML = ranked.map((p, i) => `
      <li class="${v.totals[p.id] === top ? 'win' : ''}">
        <span class="cr-mono">${pad(i + 1)}</span>
        <strong>${esc(p.name)}${p.id === room.me ? ' <small>(you)</small>' : ''}</strong>
        <span class="cr-swatches">${v.rounds.map(r => `<i style="background:${r.guesses[p.id]}" title="${r.scores[p.id]}"></i>`).join('')}</span>
        <b>${v.totals[p.id]}</b>
      </li>`).join('');
    if (!solo) stage.append(list);

    const again = el('button', 'cr-btn', 'Play again');
    again.onclick = () => send({ type: 'restart' });
    stage.append(again);
    page.append(stage);
  }

  return { render, colourName };
})();
