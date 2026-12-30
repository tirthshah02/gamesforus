// Tile for Tile UI. render(root, room, send) is called on every update.
// The page is only rebuilt when the phase changes, so the wall you're filling
// is left alone when another player locks in.
window.GameUIs = window.GameUIs || {};
window.GameUIs.tiles = (() => {
  const KINDS = 5; // a tile is the number symbol * KINDS + colour, as on the server
  const SHAPES = ['Circle', 'Diamond', 'Cross', 'Flower', 'Star'];
  const COLOURS = ['Blue', 'Red', 'Yellow', 'White', 'Black'];
  const star = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI * (i / 5 - .5), r = i % 2 ? 17 : 38;
    return `${(50 + r * Math.cos(a)).toFixed(1)} ${(53 + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  const ART = [
    '<circle cx="50" cy="50" r="31"/>',
    '<path d="M50 12 88 50 50 88 12 50z"/>',
    '<path d="M37 16h26v21h21v26H63v21H37V63H16V37h21z"/>',
    '<path fill-rule="evenodd" d="M50 50C22 50 16 38 16 28a12 12 0 0 1 12-12c10 0 22 6 22 34 0-28 12-34 22-34a12 12 0 0 1 12 12c0 10-6 22-34 22 28 0 34 12 34 22a12 12 0 0 1-12 12c-10 0-22-6-22-34 0 28-12 34-22 34a12 12 0 0 1-12-12c0-10 6-22 34-22z"/>',
    `<polygon points="${star}"/>`,
  ];

  let key = '';
  let lastPhase = '';
  let draft = null, draftRound = 0; // the wall I'm filling; survives re-renders
  let brush = { s: 0, c: 0 };
  let hideAt = 0, timedView = null, timer = null;
  let lastTarget = null;            // kept only to animate the fall
  let latest = null;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const online = (room, id) => (room.players.find(x => x.id === id) || {}).online;
  const nameOf = t => `${COLOURS[t % KINDS].toLowerCase()} ${SHAPES[Math.floor(t / KINDS)].toLowerCase()}`;
  const tile = (t, cls = '', style = '') =>
    `<span class="tile c${t % KINDS} ${cls}" style="${style}"><svg viewBox="0 0 100 100" aria-hidden="true">${ART[Math.floor(t / KINDS)]}</svg></span>`;

  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function button(text, onclick, cls) {
    const b = el('button', cls, text);
    b.onclick = onclick;
    return b;
  }
  function wall(size, cells, label, draw = t => t === null ? '' : tile(t)) {
    const w = el('div', 'wall', cells.map((t, i) => `<span class="cell">${draw(t, i)}</span>`).join(''));
    w.style.setProperty('--n', size);
    w.setAttribute('role', 'img');
    w.setAttribute('aria-label', label);
    return w;
  }
  const describe = (size, cells) => cells.map((t, i) =>
    t === null ? '' : `row ${Math.floor(i / size) + 1} column ${i % size + 1} ${nameOf(t)}`).filter(Boolean).join(', ') || 'empty';

  function statusHtml(room) {
    const v = room.view;
    return v.players.filter(p => p.id !== room.me).map(p => {
      const say = v.ready.includes(p.id) ? 'done' : online(room, p.id) ? 'tiling' : 'offline';
      return `<span class="who ${say}"><b>${esc(p.name)}</b> ${say}</span>`;
    }).join('');
  }

  // --- waiting room: every player is a tile on the wall --------------------
  function renderWaiting(root, room, { link, copy, copyCode, start }) {
    const isHost = room.hostId === room.me;
    root.innerHTML = `
      <header class="bar"><a href="/">&larr; All games</a></header>
      <div class="split">
        <ul class="wall seats" style="--n:4">${Array.from({ length: 8 }, (_, i) => {
          const p = room.players[i];
          return `<li class="cell${p && !p.online ? ' away' : ''}">${p ? `${tile((i * 7) % 25)}<b>${esc(p.name)}</b>` : ''}</li>`;
        }).join('')}</ul>
        <div class="panel">
          <p class="code-label">Room code</p>
          <div class="row code-row"><h1 class="big">${room.code}</h1><button class="plain" id="copyCode">Copy code</button></div>
          <label for="shareLink">Or send the link</label>
          <div class="row"><input id="shareLink" readonly value="${esc(link)}"><button class="plain" id="copy">Copy link</button></div>
          <div id="startSpot"></div>
        </div>
      </div>`;
    root.querySelector('#copy').onclick = copy;
    root.querySelector('#copyCode').onclick = copyCode;
    const spot = root.querySelector('#startSpot');
    if (!isHost) spot.append(el('p', 'lede', 'Waiting for the host to start.'));
    else {
      const b = button('Start game', start);
      b.disabled = room.players.length < 2;
      spot.append(b);
      if (b.disabled) spot.append(el('p', 'hint', 'You need one more player.'));
    }
  }

  // --- the game -------------------------------------------------------------
  function render(root, room, send) {
    const v = room.view;
    latest = [root, room, send];

    // The tiles fall on our own clock; the server doesn't send an update for that.
    let phase = v.phase;
    if (phase === 'show' && v !== timedView) {
      timedView = v; // only a fresh server update re-syncs the clock
      hideAt = performance.now() + v.showLeft;
    }
    if (phase === 'show') {
      lastTarget = v.wall.target;
      const left = hideAt - performance.now();
      phase = left <= 0 ? 'guess' : left > v.wall.showMs ? 'lead' : 'show';
    }
    if (phase === 'guess' && v.myGuess) phase = 'locked';

    if (v.wall && (v.roundNo !== draftRound || !draft || draft.length !== v.wall.size ** 2)) {
      draft = v.myGuess ? [...v.myGuess] : Array(v.wall.size ** 2).fill(null);
      draftRound = v.roundNo;
      brush = { s: v.wall.shapes[0], c: v.wall.colours[0] };
    }
    if (!v.wall) { draft = null; draftRound = 0; }

    const k = [room.code, v.roundNo, phase, v.rounds.length].join('|');
    if (k === key && root.querySelector('.game')) {
      for (const s of root.querySelectorAll('.status')) s.innerHTML = statusHtml(room);
      return;
    }
    const fell = phase === 'guess' && lastPhase === 'show';
    key = k;
    lastPhase = phase;
    clearTimeout(timer);

    const page = el('div', `page game is-${phase}`);
    const done = v.rounds.length;
    page.append(el('header', 'bar',
      `<a href="/">Quit</a><span>${phase === 'done' ? 'Final scores' : `Wall ${Math.min(v.total, v.wall || phase === 'ready' ? done + 1 : done)} of ${v.total}`}</span>`));
    root.replaceChildren(page);
    window.scrollTo(0, 0);

    if (phase === 'ready') ready(page, room, send);
    else if (phase === 'lead' || phase === 'show') show(page, v, phase);
    else if (phase === 'guess') guess(page, room, send, fell);
    else if (phase === 'locked') locked(page, room, send);
    else if (phase === 'reveal') reveal(page, room, send);
    else finish(page, room, send);
  }

  function split(page, board, ...side) {
    const s = el('div', 'split'), panel = el('div', 'panel');
    panel.append(...side);
    s.append(board, panel);
    page.append(s);
    return panel;
  }

  function ready(page, room, send) {
    const { size, count, showMs } = room.view.next;
    split(page, wall(size, Array(size * size).fill(null), 'An empty wall'),
      el('h1', 'big', 'Ready?'),
      el('p', 'lede', `${count} tiles go up for ${showMs / 1000} seconds${room.view.players.length > 1 ? ', for everyone at once' : ''}. Then they fall off, and you put them back.`),
      el('p', 'lede', 'Each tile scores half for its symbol and half for its colour, if it’s in the right place. There are five walls, and they get bigger.'),
      button('Show the wall', () => send({ type: 'go' })));
  }

  function show(page, v, phase) {
    const { size, target, showMs, count } = v.wall;
    const lead = phase === 'lead';
    const n = el('p', 'count');
    n.setAttribute('aria-hidden', 'true');
    split(page,
      lead ? wall(size, target.map(() => null), 'An empty wall') : wall(size, target, describe(size, target),
        (t, i) => t === null ? '' : tile(t, 'pop', `animation-delay:${(i % size + Math.floor(i / size)) * 25}ms`)),
      el('h1', 'big', lead ? 'Get ready' : 'Remember it'), n);

    const tick = () => {
      const left = hideAt - performance.now() - (lead ? showMs : 0);
      if (left <= 0) { render(...latest); return; }
      n.textContent = lead ? `${count} tiles` : Math.ceil(left / 1000);
      timer = setTimeout(tick, Math.min(100, left));
    };
    tick();
  }

  function guess(page, room, send, fell) {
    const { size, count, shapes, colours } = room.view.wall;
    const board = el('div', 'wall');
    board.style.setProperty('--n', size);
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', 'Your wall');

    const left = el('p', 'left');
    left.setAttribute('role', 'status');
    const cells = draft.map((_, i) => button('', () => {
      const t = brush.s * KINDS + brush.c;
      if (draft[i] === t) draft[i] = null;
      else if (draft[i] === null && draft.filter(x => x !== null).length >= count) {
        left.textContent = `All ${count} are up. Take one off first.`;
        left.classList.remove('nudge'); void left.offsetWidth; left.classList.add('nudge');
        return;
      } else draft[i] = t;
      paint(i);
    }, 'cell'));
    board.append(...cells);

    function paint(i) {
      const t = draft[i];
      cells[i].innerHTML = t === null ? '' : tile(t, 'set');
      cells[i].setAttribute('aria-label', `Row ${Math.floor(i / size) + 1}, column ${i % size + 1}, ${t === null ? 'empty' : nameOf(t)}`);
      const n = count - draft.filter(x => x !== null).length;
      left.textContent = n ? `${n} ${n === 1 ? 'tile' : 'tiles'} left` : 'All tiles are up';
    }

    // Pick a symbol and a colour; both rows preview the tile you'd get.
    const pickers = el('div', 'pickers');
    function paintPickers() {
      const had = pickers.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
      pickers.replaceChildren(...[['Symbol', shapes, 's', SHAPES], ['Colour', colours, 'c', COLOURS]].map(([title, list, k, names]) => {
        const g = el('div', 'picker');
        g.setAttribute('role', 'group');
        g.setAttribute('aria-label', title);
        for (const x of list) {
          const t = k === 's' ? x * KINDS + brush.c : brush.s * KINDS + x;
          const b = button(tile(t), () => { brush[k] = x; paintPickers(); }, 'pick');
          b.setAttribute('aria-label', names[x]);
          b.setAttribute('aria-pressed', brush[k] === x);
          g.append(b);
        }
        return g;
      }));
      if (had) pickers.querySelector(`[aria-label="${had}"]`).focus();
    }
    paintPickers();

    split(page, board, left, pickers,
      el('p', 'hint', 'Tap a space to put this tile there. Tap it again to take it off.'),
      button('Lock it in', () => send({ type: 'guess', cells: draft })),
      el('div', 'status', statusHtml(room)));
    draft.forEach((_, i) => paint(i));

    if (fell && lastTarget) {
      const falling = wall(size, lastTarget, '', (t, i) => t === null ? '' :
        tile(t, 'fall', `--spin:${(i * 47 % 90) - 45}deg;animation-delay:${i * 53 % 220}ms`));
      falling.classList.add('falling');
      falling.setAttribute('aria-hidden', 'true');
      board.append(falling);
      setTimeout(() => falling.remove(), 1100);
    }
    lastTarget = null;
  }

  function locked(page, room, send) {
    const v = room.view;
    split(page, wall(v.wall.size, v.myGuess, `Your wall: ${describe(v.wall.size, v.myGuess)}`),
      el('h1', 'big', 'Locked in'),
      el('p', 'lede', 'You’ll see every wall once everyone is done.'),
      el('div', 'status', statusHtml(room)),
      button('Change something', () => { draft = [...v.myGuess]; send({ type: 'unguess' }); }, 'plain'));
  }

  // One player's wall, with each mistake marked.
  function marked(r, id) {
    const g = r.guesses[id];
    return wall(r.size, g, `${r.scores[id]} out of 100. ${describe(r.size, g)}`, (t, i) => {
      const real = r.target[i];
      if (t === null) return real === null ? '' : '<span class="missed"></span>';
      if (t === real) return tile(t);
      const half = real !== null && (t % KINDS === real % KINDS || Math.floor(t / KINDS) === Math.floor(real / KINDS));
      return tile(t, half ? '' : 'wrong') + `<span class="mark">${half ? '½' : '×'}</span>`;
    });
  }

  function reveal(page, room, send) {
    const v = room.view, r = v.rounds[v.rounds.length - 1];
    const ranked = [...v.players].sort((a, b) => r.scores[b.id] - r.scores[a.id]);
    const best = r.scores[ranked[0].id];
    const walls = el('div', 'walls');
    const add = (w, head, cls = '') => {
      const f = el('figure', cls);
      f.append(el('figcaption', '', head), w);
      walls.append(f);
    };
    add(wall(r.size, r.target, `The wall: ${describe(r.size, r.target)}`), '<b>The real wall</b>', 'real');
    for (const p of ranked) {
      const s = r.scores[p.id];
      add(marked(r, p.id), `<b>${p.id === room.me ? 'You' : esc(p.name)}</b><strong class="${s === best && s ? 'best' : ''}">${s}</strong>`);
    }
    page.append(walls);

    const foot = el('footer', 'foot');
    foot.append(
      el('p', 'key', '<span class="mark">½</span> symbol or colour right <span class="mark">×</span> wrong <span class="missed"></span> missed'),
      el('p', 'sofar', 'Total so far: ' + [...v.players].sort((a, b) => v.totals[b.id] - v.totals[a.id])
        .map(p => `${v.players.length === 1 ? '' : p.id === room.me ? 'you' : esc(p.name)} <b>${v.totals[p.id]}</b>`).join(', ')),
      button(v.rounds.length === v.total - 1 ? 'Last wall' : 'Next wall', () => send({ type: 'go' })));
    page.append(foot);
  }

  function finish(page, room, send) {
    const v = room.view;
    const ranked = [...v.players].sort((a, b) => v.totals[b.id] - v.totals[a.id]);
    const top = v.totals[ranked[0].id];
    const winners = ranked.filter(p => v.totals[p.id] === top);
    const names = winners.map(p => p.id === room.me ? 'You' : esc(p.name));
    const end = el('div', 'end');
    end.append(el('h1', 'big', v.players.length === 1 ? `${top} out of ${v.total * 100}` : winners.length > 1 ? `${names.join(' and ')} tie` : `${names[0]} ${winners[0].id === room.me ? 'win' : 'wins'}`));
    const scroll = el('div', 'scroll');
    scroll.innerHTML = `<table>
      <thead><tr><th><span class="sr">Player</span></th>${v.rounds.map((r, i) => `<th aria-label="Wall ${i + 1}">${wall(r.size, r.target, '').outerHTML}</th>`).join('')}<th>Total</th></tr></thead>
      <tbody>${ranked.map(p => `<tr><th>${p.id === room.me ? 'You' : esc(p.name)}</th>${v.rounds.map(r => `<td>${r.scores[p.id]}</td>`).join('')}<td class="sum">${v.totals[p.id]}</td></tr>`).join('')}</tbody></table>`;
    end.append(scroll, button('Play again', () => send({ type: 'restart' })));
    page.append(end);
  }

  return { render, renderWaiting };
})();
