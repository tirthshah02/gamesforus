// Prime Suspect UI. render(root, room, send) is called on every update.
// The page is built once per phase and then only repainted, so the square or
// card you're using keeps its place. Your own moves show at once; the
// server's answer then replaces them.
window.GameUIs = window.GameUIs || {};
window.GameUIs.suspect = (() => {
  const { thing, face } = window.SuspectArt;
  const LEVELS = [
    ['easy', 'Easy', '4 suspects, 5×5'],
    ['medium', 'Medium', '5 suspects, 6×6'],
    ['hard', 'Hard', '6 suspects, 7×7'],
    ['expert', 'Expert', '7 suspects, 8×8'],
  ];
  const TOOLS = [['place', 'Place'], ['note', 'Maybe'], ['out', 'Rule out']];
  const CROSS = '<svg class="ps-x" viewBox="0 0 48 48" aria-hidden="true"><path d="M15 15l18 18M33 15L15 33"/></svg>';

  let key = '', root, room, send, v;
  let b = null;            // what's on my screen: { placed, out:Set, notes }
  let sel = null, tool = 'place', drag = null, tip = null;
  let clockAt = 0, waitTo = 0, ticker = null, quitArmed = 0;
  let choice = null;       // { level, mode } on the menu

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = q => root.querySelector(q);
  const time = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const nameOf = id => (id === room.me ? 'You' : esc((v.players.find(p => p.id === id) || {}).name));

  function render(r, rm, s) {
    root = r; room = rm; send = s; v = rm.view;
    const k = `${v.phase}|${v.caseId || ''}`;
    const fresh = k !== key || !$('.ps');
    key = k;
    if (v.phase === 'menu') { clearInterval(ticker); if (fresh) menu(); return; }

    clockAt = performance.now() - v.elapsed;
    waitTo = performance.now() + v.wait;
    b = { placed: { ...v.placed }, out: new Set(v.out), notes: structuredClone(v.notes) };
    if (v.phase === 'solved') { clearInterval(ticker); if (fresh) solved(); return; }
    if (fresh) { sel = null; tool = 'place'; drag = null; tip = null; play(); }
    paint();
  }

  // --- Menu -------------------------------------------------------------
  function menu() {
    choice = choice || { level: v.level, mode: v.mode };
    if (v.players.length < 2) choice.mode = 'together';
    const radio = (group, id, title, sub) => `
      <label class="ps-opt"><input type="radio" name="${group}" value="${id}" ${choice[group] === id ? 'checked' : ''}>
        <span><b>${title}</b><small>${sub}</small></span></label>`;
    root.innerHTML = `<div class="ps ps-menu">
      <a class="back" href="/">All games</a>
      <h1>Pick a case</h1>
      <form>
        <fieldset class="ps-levels"><legend>How hard?</legend>${LEVELS.map(([id, t, s]) => radio('level', id, t, s)).join('')}</fieldset>
        ${v.players.length > 1 ? `<fieldset class="ps-modes"><legend>How will you play?</legend>
          ${radio('mode', 'together', 'Together', 'One map. Everyone moves the pieces.')}
          ${radio('mode', 'race', 'Race', 'A map each. First to name the killer wins.')}</fieldset>` : ''}
        <button>Open the case</button>
      </form>
      ${rules()}
    </div>`;
    const form = $('form');
    form.onchange = e => { choice[e.target.name] = e.target.value; };
    form.onsubmit = async e => {
      e.preventDefault();
      const btn = $('form button');
      btn.disabled = true;
      btn.textContent = 'Opening…';
      const res = await send({ type: 'open', ...choice });
      if (!res.ok) { btn.disabled = false; btn.textContent = 'Open the case'; }
    };
  }

  const rules = () => `<div class="ps-rules"><h2>The rules</h2><ul>
    <li>Every row and every column has exactly one person in it.</li>
    <li>Everyone’s clue is true, even the killer’s.</li>
    <li>People can be on empty floor, chairs, sofas, beds and rugs. Anything else fills its square.</li>
    <li>“Beside” means directly above, below, left or right, in the same room.</li>
    <li>North is up. “Further north” can be any number of rows, in any column.</li>
    <li>The killer is the one person alone in a room with the victim.</li></ul></div>`;

  // --- The map ----------------------------------------------------------
  function mapHtml(m, tag) {
    const { n, roomOf, obj, rooms, solid } = m;
    let cells = '', walls = '', labels = '';
    const seen = new Set();
    for (let x = 0; x < n * n; x++) {
      const r = Math.floor(x / n), c = x % n, q = roomOf[x];
      const rug = obj[x] === 'rug' ? ['t', 'r', 'b', 'l'].filter((_, i) => {
        const R = r + [-1, 0, 1, 0][i], C = c + [0, 1, 0, -1][i], y = R * n + C;
        return R < 0 || C < 0 || R >= n || C >= n || obj[y] !== 'rug' || roomOf[y] !== q;
      }).map(e => `e${e}`).join(' ') : null;
      cells += `<${tag} class="ps-cell t${q}${solid[x] ? ' solid' : ''}" data-x="${x}">${rug != null ? `<i class="ps-rug ${rug}"></i>` : obj[x] ? `<i class="ps-obj">${thing(obj[x])}</i>` : ''}<span class="ps-top"></span></${tag}>`;
      if (c < n - 1 && roomOf[x + 1] !== q) walls += `M${c + 1} ${r}v1`;
      if (r < n - 1 && roomOf[x + n] !== q) walls += `M${c} ${r + 1}h1`;
      if (!seen.has(q)) {
        seen.add(q);
        labels += `<span class="ps-room" data-room="${q}" style="left:${c / n * 100}%;top:${r / n * 100}%">${esc(rooms[q])}</span>`;
      }
    }
    return `<div class="ps-map" style="--n:${n}">${cells}
      <svg class="ps-walls" viewBox="0 0 ${n} ${n}" preserveAspectRatio="none" aria-hidden="true"><path d="${walls}"/></svg>${labels}</div>`;
  }
  const token = (p, extra = '') => `<span class="ps-token${p.victim ? ' victim' : ''}${extra}">${face(p.name, p.victim)}<b>${p.name[0]}</b></span>`;
  const card = p => `<button class="ps-card" data-who="${p.id}">
      <span class="ps-pic${p.victim ? ' victim' : ''}">${face(p.name, p.victim)}</span>
      <span class="ps-say"><strong>${p.name}${p.victim ? ' <em>Victim</em>' : ''}</strong><span>${esc(p.clue)}</span></span></button>`;
  // Suspects first, the victim at the end.
  const lineUp = () => [...v.people.slice(1), v.people[0]];

  function play() {
    root.innerHTML = `<div class="ps ps-play">
      <header class="ps-bar"><h1>${esc(v.title)}</h1><div class="ps-race"></div><span class="ps-clock" role="timer"></span></header>
      <div class="ps-desk">
        <div class="ps-left">
          ${mapHtml(v, 'button')}
          <div class="ps-tools">
            <div class="ps-seg" role="group" aria-label="What a tap does">${TOOLS.map(([id, t]) => `<button data-tool="${id}">${t}</button>`).join('')}</div>
            <button class="quiet" data-do="undo">Undo</button>
            ${v.mode === 'race' ? '' : '<button class="quiet" data-do="hint">Hint</button>'}
          </div>
        </div>
        <div class="ps-side">
          <p class="ps-msg" role="status"></p>
          <div class="ps-cards">${lineUp().map(card).join('')}</div>
          <button class="ps-accuse" data-do="accuse"></button>
          <div class="ps-foot"><button class="link" data-do="rules">Rules</button><button class="link" data-do="clear">Clear the map</button><button class="link" data-do="giveup">Give up</button></div>
        </div>
      </div>
      <dialog class="ps-dialog">${rules()}<h2>On this map</h2><ul class="ps-key">${[...new Set(v.obj.filter(Boolean))].sort().map(o =>
        `<li><i class="ps-obj${o === 'rug' ? ' ps-rugkey' : ''}">${thing(o)}</i>${o === 'shelf' ? 'bookshelf' : o}</li>`).join('')}</ul><form method="dialog"><button>Back to the case</button></form></dialog>
    </div>`;

    for (const t of root.querySelectorAll('[data-tool]')) t.onclick = () => { tool = t.dataset.tool; tip = null; paint(); };
    for (const c of root.querySelectorAll('.ps-card')) c.onclick = () => {
      const who = +c.dataset.who;
      sel = sel === who ? null : who;
      if (tool === 'out') tool = 'place';
      tip = null;
      paint();
    };
    for (const d of root.querySelectorAll('[data-do]')) d.onclick = () => command(d.dataset.do, d);
    const map = $('.ps-map');
    map.addEventListener('click', e => {
      const cell = e.target.closest('.ps-cell');
      if (!cell) return;
      const x = +cell.dataset.x;
      if (tool !== 'out') tap(x);
      else if (e.detail === 0) markCells([x], !b.out.has(x)); // keyboard; pointers use the drag below
    });
    map.addEventListener('contextmenu', e => e.preventDefault());
    map.addEventListener('pointerdown', e => {
      const x = cellAt(e);
      if (x == null || (tool !== 'out' && e.button !== 2) || (tool === 'out' && e.button !== 0 && e.button !== 2)) return;
      drag = { on: !b.out.has(x), cells: new Set() };
      sweep(x);
    });
    map.addEventListener('pointermove', e => { if (drag) sweep(cellAt(e)); });
    clearInterval(ticker);
    ticker = setInterval(tick, 250);
  }
  // Ends wherever the finger lifts, even off the map.
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => {
    if (!drag) return;
    const { cells, on } = drag;
    drag = null;
    if (cells.size) markCells([...cells], on);
  });

  const cellAt = e => {
    const c = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ps-cell');
    return c ? +c.dataset.x : null;
  };
  const whoAt = x => { const p = v.people.find(q => b.placed[q.id] === x); return p ? p.id : null; };
  function sweep(x) {
    if (x == null || v.solid[x] || whoAt(x) != null || drag.cells.has(x)) return;
    drag.cells.add(x);
    paint();
  }

  // Show the move now; if the server refuses, go back to its version.
  async function move(action, local) {
    local();
    tip = null; v.say = null;
    paint();
    const res = await send(action);
    if (!res.ok) render(root, room, send);
  }
  const markCells = (cells, on) => move({ type: 'mark', cells, on }, () => { for (const x of cells) if (on) b.out.add(x); else b.out.delete(x); });

  function tap(x) {
    const there = whoAt(x);
    if (there != null && there !== sel) { sel = there; tip = null; return paint(); }
    if (v.solid[x]) { tip = `Nobody can be there: ${v.names[v.obj[x]]} fills that square.`; return paint(); }
    if (sel == null) { tip = 'Pick a person first, then tap the square they were in.'; return paint(); }
    if (tool === 'note') {
      if (there != null) return;
      return move({ type: 'note', who: sel, cell: x }, () => {
        const now = b.notes[x] || [];
        b.notes[x] = now.includes(sel) ? now.filter(p => p !== sel) : [...now, sel];
      });
    }
    if (there === sel) return move({ type: 'place', who: sel, cell: null }, () => { delete b.placed[sel]; });
    move({ type: 'place', who: sel, cell: x }, () => { b.placed[sel] = x; b.out.delete(x); });
  }

  function command(what, btn) {
    if (what === 'rules') return $('.ps-dialog').showModal();
    if (what === 'giveup') {
      if (performance.now() < quitArmed) { quitArmed = 0; return send({ type: 'giveup' }); }
      quitArmed = performance.now() + 4000;
      btn.textContent = v.mode === 'race' ? 'End it for everyone?' : 'Show the answer?';
      setTimeout(() => { if (btn.isConnected) btn.textContent = 'Give up'; }, 4000);
      return;
    }
    tip = null;
    send({ type: what });
  }

  function paint() {
    if (v.phase !== 'play') return;
    const { n, people } = v;
    const at = {}, rows = {}, cols = {};
    for (const p of people) {
      const x = b.placed[p.id];
      if (x == null) continue;
      at[x] = p;
      (rows[Math.floor(x / n)] ||= []).push(p.id);
      (cols[x % n] ||= []).push(p.id);
    }
    const refs = sel != null ? people[sel].refs : { rooms: [], objs: [], who: [] };
    root.querySelectorAll('.ps-cell').forEach(cell => {
      const x = +cell.dataset.x, r = Math.floor(x / n), c = x % n, p = at[x];
      const out = drag && drag.cells.has(x) ? drag.on : b.out.has(x);
      const clash = p && (rows[r].length > 1 || cols[c].length > 1);
      const lit = refs.objs.length ? refs.objs.includes(v.obj[x]) && (!refs.rooms.length || refs.rooms.includes(v.roomOf[x])) : false;
      const notes = p ? [] : b.notes[x] || [];
      cell.classList.toggle('taken', !p && !v.solid[x] && !!(rows[r] || cols[c]));
      cell.classList.toggle('lit', lit);
      const html = p ? token(p, `${clash ? ' clash' : ''}${p.id === sel ? ' on' : ''}${refs.who.includes(p.id) ? ' ref' : ''}`)
        : (out ? CROSS : '') + (notes.length ? `<span class="ps-notes">${notes.map(q => `<b${q === sel ? ' class="on"' : ''}>${people[q].name[0]}</b>`).join('')}</span>` : '');
      const top = cell.querySelector('.ps-top');
      if (top.dataset.html !== html) { top.innerHTML = html; top.dataset.html = html; }
      cell.setAttribute('aria-label', [`Row ${r + 1}, column ${c + 1}`, v.rooms[v.roomOf[x]], v.obj[x] && v.names[v.obj[x]], p && p.name, clash && 'shares a row or column', !p && out && 'ruled out',
        notes.length && `maybe ${notes.map(q => people[q].name).join(', ')}`].filter(Boolean).join(', '));
    });
    root.querySelectorAll('.ps-room').forEach(l => l.classList.toggle('lit', refs.rooms.includes(+l.dataset.room)));
    root.querySelectorAll('.ps-card').forEach(c => {
      const who = +c.dataset.who;
      c.setAttribute('aria-pressed', who === sel);
      c.classList.toggle('done', b.placed[who] != null);
      c.classList.toggle('ref', refs.who.includes(who));
    });
    root.querySelectorAll('[data-tool]').forEach(t => t.setAttribute('aria-pressed', t.dataset.tool === tool));
    $('.ps-map').classList.toggle('marking', tool === 'out');
    $('[data-do="undo"]').disabled = !v.canUndo;
    const say = tip ? { text: tip } : v.say;
    const msg = $('.ps-msg');
    msg.textContent = say ? say.text : '';
    msg.className = `ps-msg ${say ? say.tone || 'tip' : ''}`;
    if (v.progress) $('.ps-race').innerHTML = v.progress.filter(p => p.id !== room.me).map(p => `<span>${nameOf(p.id)} <b>${p.placed}/${people.length}</b></span>`).join('');
    tick();
  }

  function tick() {
    if (!v || v.phase !== 'play' || !$('.ps-accuse')) return;
    $('.ps-clock').textContent = time(performance.now() - clockAt);
    const placed = Object.keys(b.placed).length, all = v.people.length, wait = Math.ceil((waitTo - performance.now()) / 1000);
    const btn = $('.ps-accuse');
    btn.disabled = placed < all || wait > 0;
    btn.textContent = wait > 0 ? `Accuse again in ${wait}` : placed < all ? `${placed} of ${all} placed` : 'Accuse the killer';
  }

  // --- Case closed: every light goes out except in the room where it happened.
  function solved() {
    const killer = v.people[v.killer], victim = v.people[0], scene = v.roomOf[v.solution[0]];
    const by = v.winner == null ? 'Nobody cracked this one.'
      : v.mode === 'race' ? `${nameOf(v.winner)} got there first, in ${time(v.elapsed)}.`
        : `Solved in ${time(v.elapsed)}${v.misses ? `, after ${v.misses} wrong accusation${v.misses > 1 ? 's' : ''}` : ''}${v.hints ? `, with ${v.hints} hint${v.hints > 1 ? 's' : ''}` : ''}.`;
    root.innerHTML = `<div class="ps ps-over">
      <header class="ps-bar"><h1>${esc(v.title)}</h1></header>
      <div class="ps-desk">
        <div class="ps-left">${mapHtml(v, 'div')}</div>
        <div class="ps-side">
          <h2 class="ps-verdict">${killer.name} did it.</h2>
          <p>Alone with ${victim.name} in the ${esc(v.rooms[scene])}. ${by}</p>
          <button data-again>Next case</button>
          <details><summary>Check the clues</summary><div class="ps-cards">${lineUp().map(p => card(p).replace('<button', '<div').replace('</button>', '</div>')).join('')}</div></details>
        </div>
      </div></div>`;
    root.querySelectorAll('.ps-cell').forEach(cell => {
      const x = +cell.dataset.x, p = v.people.find(q => v.solution[q.id] === x);
      cell.classList.toggle('dark', v.roomOf[x] !== scene);
      if (p) cell.querySelector('.ps-top').innerHTML = token(p, p.id === v.killer ? ' killer' : '');
    });
    root.querySelectorAll('.ps-room').forEach(l => l.classList.toggle('dark', +l.dataset.room !== scene));
    $('[data-again]').onclick = () => send({ type: 'menu' });
    scrollTo(0, 0);
  }

  // The little house on the front page.
  const demo = document.getElementById('demo');
  if (demo) {
    const o = { 1: 'shelf', 3: 'plant', 7: 'chair', 8: 'rug', 9: 'rug', 13: 'piano', 16: 'lamp', 18: 'stove', 20: 'bed', 23: 'table' };
    const m = { n: 5, rooms: ['Library', 'Music Room', 'Bedroom', 'Kitchen'],
      roomOf: [0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 2, 2, 3, 3, 3], obj: Array.from({ length: 25 }, (_, i) => o[i] || null) };
    m.solid = m.obj.map(x => ['shelf', 'plant', 'piano', 'lamp', 'stove', 'table'].includes(x));
    demo.innerHTML = mapHtml(m, 'div');
    [[2, 'Dev'], [9, 'Lola'], [10, 'Monty'], [21, 'Greta', true]].forEach(([x, name, victim]) => {
      demo.querySelector(`[data-x="${x}"] .ps-top`).innerHTML = token({ name, victim });
    });
  }

  return { render };
})();
