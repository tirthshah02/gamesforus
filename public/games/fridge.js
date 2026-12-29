// Fridge Art UI. render(root, room, send) is called on every update.
// The table is built once and kept, so the drawing and a half-typed guess survive updates.
window.GameUIs = window.GameUIs || {};
window.GameUIs.fridge = (() => {
  const Paper = window.FridgePaper;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fine = matchMedia('(pointer: fine)').matches;
  const TILT = [-7, 4, -3, 8, -5, 6, -8, 3];
  const NAMES = ['White', 'Black', 'Grey', 'Red', 'Orange', 'Yellow', 'Light green', 'Green', 'Sky blue', 'Blue', 'Purple', 'Pink', 'Peach', 'Brown', 'Dark brown'];
  const PENS = ['Thin', 'Medium', 'Thick', 'Very thick'];

  // Plastic letters. null is a letter nobody has given away yet.
  function magnets(letters) {
    let n = 0;
    const words = [[]];
    for (const c of letters) {
      if (c === ' ') { words.push([]); n++; continue; }
      const plain = c && !/[\p{L}\p{N}]/u.test(c);
      words[words.length - 1].push(c == null ? '<i class="gap"></i>' : `<i class="${plain ? 'dash' : `m${n % 5}`}" style="--t:${TILT[n % 8]}deg">${esc(c)}</i>`);
      n++;
    }
    return words.map(w => `<span>${w.join('')}</span>`).join('');
  }

  function button(label, onclick, quiet) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (quiet) b.className = 'fr-quiet';
    b.onclick = onclick;
    return b;
  }

  // --- lobby --------------------------------------------------------------
  const title = document.getElementById('magnets');
  if (title) {
    title.innerHTML = `<span aria-hidden="true">${magnets([...'Fridge Art'])}</span>`;
    // A sample masterpiece, drawn with the same pen the players get.
    const oval = (cx, cy, rx, ry, a = 0, b = 6.4) => {
      const p = [];
      for (let t = a; a < b ? t <= b : t >= b; t += (b - a) / 26) p.push(Math.round(cx + rx * Math.cos(t) + 5 * Math.sin(t * 5)), Math.round(cy + ry * Math.sin(t)));
      return p;
    };
    const L = (c, w, ...p) => ({ k: 'line', c, w, p }), F = (c, x, y) => ({ k: 'fill', c, x, y });
    const hero = document.getElementById('hero');
    hero.innerHTML = '<figure class="fr-pic"><canvas></canvas><figcaption>“horse”</figcaption></figure>';
    new Paper(hero.querySelector('canvas')).load([
      L(7, 2, 0, 742, 200, 728, 420, 746, 700, 730, 960, 748, 1200, 730), F(6, 600, 860),
      L(4, 1, ...oval(1040, 140, 80, 78)), F(5, 1040, 140),
      L(4, 1, 1040, 30, 1044, 4), L(4, 1, 930, 150, 890, 158), L(4, 1, 960, 230, 926, 262), L(4, 1, 1050, 244, 1052, 284), L(4, 1, 1130, 214, 1160, 244),
      L(14, 1, ...oval(560, 460, 250, 120)), F(13, 560, 460),
      L(14, 1, 400, 556, 388, 740, 440, 742, 452, 572), F(13, 420, 680),
      L(14, 1, 500, 574, 500, 752, 548, 750, 550, 576), F(13, 524, 690),
      L(14, 1, 640, 570, 650, 746, 700, 744, 690, 562), F(13, 674, 690),
      L(14, 1, 730, 550, 760, 736, 806, 730, 776, 526), F(13, 776, 690),
      L(14, 1, 332, 420, 250, 250, 268, 200, 360, 190, 440, 356), F(13, 330, 300),
      L(14, 1, ...oval(226, 246, 128, 74)), F(13, 220, 246),
      L(14, 1, 270, 186, 280, 116, 322, 184),
      L(1, 1, 190, 226, 191, 227), L(1, 0, 118, 262, 119, 263), L(3, 1, 120, 290, 160, 306, 206, 296),
      L(1, 2, 330, 170, 372, 210, 352, 246, 412, 270, 392, 306, 446, 330), L(1, 2, 806, 430, 880, 470, 870, 560, 900, 620),
    ]);
  }

  // --- the table ----------------------------------------------------------
  let table = null;
  let latest = null;        // { room, send }
  let synced = false;       // is my paper the same as the server's?
  let syncing = null;
  let pen = { c: 1, w: 1, tool: 'pen' };
  let ends = null;          // when the clock runs out, on this device's clock
  let ringing = null;

  const nameOf = id => esc((latest.room.view.players.find(p => p.id === id) || {}).name || '');
  const online = id => !!(latest.room.players.find(p => p.id === id) || {}).online;
  const canDraw = () => {
    const v = latest.room.view;
    return v.phase === 'draw' && v.turn.drawer === latest.room.me && synced;
  };

  function buildTable(root) {
    root.innerHTML = `<div class="fr">
      <header class="fr-bar"><b class="fr-clock" role="timer"></b><span class="fr-round"></span><a href="/">Quit</a></header>
      <div class="fr-word"></div>
      <p class="fr-say" aria-live="polite"></p>
      <div class="fr-sheet"><canvas></canvas><div class="fr-over hidden"></div></div>
      <div class="fr-tools hidden">
        <div class="fr-crayons" role="group" aria-label="Colours">${Paper.COLOURS.map((c, i) => i ? `<button type="button" data-c="${i}" style="--c:${c}" aria-label="${NAMES[i]}" title="${NAMES[i]}"></button>` : '').join('')}</div>
        <div class="fr-kit" role="group" aria-label="Tools">
          ${PENS.map((n, i) => `<button type="button" data-w="${i}" aria-label="${n} pen" title="${n} pen"><i style="--s:${[5, 10, 17, 26][i]}px"></i></button>`).join('')}
          <button type="button" data-tool="fill">Fill</button><button type="button" data-tool="rubber">Rub</button>
          <button type="button" data-do="undo">Undo</button><button type="button" data-do="clear">Clear</button>
        </div>
      </div>
      <form class="fr-guess"><input maxlength="80" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"><button>Send</button></form>
      <aside class="fr-side"><ul class="fr-people"></ul><ol class="fr-feed" aria-live="polite"></ol></aside>
    </div>`;
    const q = s => root.querySelector(s);
    const t = { el: q('.fr'), clock: q('.fr-clock'), round: q('.fr-round'), word: q('.fr-word'), say: q('.fr-say'), canvas: q('canvas'), over: q('.fr-over'), tools: q('.fr-tools'), form: q('.fr-guess'), input: q('.fr-guess input'), people: q('.fr-people'), feed: q('.fr-feed'), turnNo: null, key: '', said: 0 };
    t.paper = new Paper(t.canvas);

    t.form.onsubmit = e => {
      e.preventDefault();
      const text = t.input.value;
      if (!text.trim()) return;
      t.input.value = '';
      t.input.focus({ preventScroll: true }); // keep the phone keyboard up for the next guess
      latest.send({ type: 'guess', text });
    };
    t.tools.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.do) { if (canDraw() && t.paper.ops.length) stroke({ t: d.do }); return; }
      if (d.c) { pen.c = +d.c; if (pen.tool === 'rubber') pen.tool = 'pen'; }
      if (d.w) { pen.w = +d.w; if (pen.tool === 'fill') pen.tool = 'pen'; }
      if (d.tool) pen.tool = pen.tool === d.tool ? 'pen' : d.tool;
      showPen();
    };
    wirePen(t);
    return t;
  }

  function showPen() {
    for (const b of table.tools.querySelectorAll('button')) {
      const d = b.dataset;
      if (d.do) continue;
      b.setAttribute('aria-pressed', d.c ? +d.c === pen.c && pen.tool !== 'rubber' : d.w ? +d.w === pen.w && pen.tool !== 'fill' : d.tool === pen.tool);
    }
  }

  // --- drawing ------------------------------------------------------------
  // My strokes show at once here and go to the server in small batches.
  function stroke(m) {
    flush();
    table.paper.apply(m);
    App.live({ ...m, turn: table.turnNo });
  }
  let batch = [], batchTimer = null;
  function flush() {
    clearTimeout(batchTimer);
    batchTimer = null;
    if (batch.length && table) App.live({ t: 'more', p: batch, turn: table.turnNo });
    batch = [];
  }

  function wirePen(t) {
    let down = null, x = 0, y = 0;
    const at = e => {
      const b = t.canvas.getBoundingClientRect();
      const fit = (n, max) => Math.round(Math.min(max, Math.max(0, n)));
      return [fit((e.clientX - b.left) / b.width * Paper.W, Paper.W), fit((e.clientY - b.top) / b.height * Paper.H, Paper.H)];
    };
    t.canvas.addEventListener('pointerdown', e => {
      if (!canDraw() || down != null || e.button) return;
      e.preventDefault();
      [x, y] = at(e);
      if (pen.tool === 'fill') { stroke({ t: 'fill', c: pen.c, x, y }); return; }
      down = e.pointerId;
      t.canvas.setPointerCapture(down);
      stroke({ t: 'line', c: pen.tool === 'rubber' ? 0 : pen.c, w: pen.w, p: [x, y] });
    });
    t.canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== down) return;
      if (!canDraw()) { down = null; return; }
      const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const p = [];
      for (const c of all.length ? all : [e]) {
        const [nx, ny] = at(c);
        if ((nx - x) ** 2 + (ny - y) ** 2 < 9) continue; // too small to see
        p.push(x = nx, y = ny);
      }
      if (!p.length) return;
      t.paper.apply({ t: 'more', p });
      batch.push(...p);
      if (batch.length > 400) flush();
      else if (!batchTimer) batchTimer = setTimeout(flush, 40);
    });
    for (const type of ['pointerup', 'pointercancel']) t.canvas.addEventListener(type, e => {
      if (e.pointerId !== down) return;
      down = null;
      flush();
    });
  }
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && table && canDraw()) {
      e.preventDefault();
      if (table.paper.ops.length) stroke({ t: 'undo' });
    }
  });

  // Someone else's pen. Anything that arrives mid-sync is already in the reply.
  function live(m) {
    if (table && synced && m.turn === table.turnNo) table.paper.apply(m);
  }
  function reconnect() { synced = false; syncing = null; }

  async function sync() {
    if (syncing) return;
    const mine = syncing = {};
    batch = [];
    const r = await App.live({ t: 'sync' });
    if (syncing !== mine) return;
    syncing = null;
    if (!r.ok || !table || r.turn !== table.turnNo) return;
    table.paper.load(r.ops);
    synced = true;
    table.el.classList.toggle('drawing', canDraw());
  }

  // --- the clock ----------------------------------------------------------
  function ring() {
    if (!table || ends == null) { clearInterval(ringing); ringing = null; return; }
    const s = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
    table.clock.textContent = s;
    table.clock.classList.toggle('late', s <= 10 && latest.room.view.phase === 'draw');
  }

  // --- each update --------------------------------------------------------
  function render(root, room, send) {
    latest = { room, send };
    const v = room.view, t = v.turn;
    if (v.phase === 'done') {
      table = null; ends = null; synced = false; syncing = null;
      renderDone(root, room, send);
      return;
    }
    shownDone = null;
    if (!table || !root.contains(table.el)) { table = buildTable(root); showPen(); synced = false; syncing = null; }
    const b = table;
    if (b.turnNo !== v.turnNo) {
      b.turnNo = v.turnNo;
      syncing = null;
      batch = [];
      b.paper.load([]);
      synced = v.phase === 'choose'; // seen from the start: the paper is blank
      pen = { c: 1, w: 1, tool: 'pen' };
      showPen();
    }
    if (!synced) sync();

    ends = Date.now() + v.left;
    b.clock.style.visibility = v.phase === 'reveal' ? 'hidden' : ''; // it only counts down for people
    if (!ringing) ringing = setInterval(ring, 200);
    ring();

    const me = room.me, mine = t.drawer === me;
    b.round.textContent = `Round ${v.round} of ${v.rounds}`;
    const word = t.letters ? magnets(t.letters) : '';
    if (b.wordHtml !== word) {
      b.word.innerHTML = b.wordHtml = word;
      b.word.style.setProperty('--n', t.letters ? t.letters.length : 1);
      b.word.setAttribute('role', 'img');
      b.word.setAttribute('aria-label', t.letters ? t.letters.map(c => c == null ? 'blank' : c).join(t.knows ? '' : ' ') : '');
    }
    b.el.classList.toggle('mine', mine && v.phase !== 'reveal');
    b.el.classList.toggle('drawing', canDraw());
    b.tools.classList.toggle('hidden', !(mine && v.phase === 'draw'));
    b.form.classList.toggle('hidden', mine && v.phase === 'draw');
    b.input.placeholder = v.phase === 'draw' && !t.knows ? 'Your guess' : 'Say something';
    b.input.setAttribute('aria-label', b.input.placeholder);

    const who = nameOf(t.drawer), here = online(t.drawer);
    const got = t.got.includes(me);
    b.say.textContent = '';
    b.say.innerHTML = v.phase === 'choose' ? (mine ? 'Your turn to draw' : `${who} is up next`)
      : v.phase === 'draw' ? (mine ? 'Draw this. No letters or numbers!' : got ? `You got it! ${v.players.length > 2 ? 'Waiting for the others.' : ''}` : `${who} is drawing. What is it?`)
        : t.got.length === 0 ? 'Time’s up. Nobody got it.' : t.got.length === v.players.length - 1 ? (v.players.length > 2 ? 'Everyone got it!' : 'Got it!') : `Time’s up. ${t.got.map(nameOf).join(' & ')} got it.`;

    const k = [v.turnNo, v.phase, mine, here].join('|');
    if (k !== b.key) {
      const fresh = b.key.split('|').slice(0, 2).join() !== k.split('|').slice(0, 2).join();
      b.key = k;
      showOver(b, v, t, mine, who, here, send);
      if (fresh && v.phase === 'draw' && !mine && fine) b.input.focus({ preventScroll: true });
    }

    const pair = v.players.length === 2;
    const rows = pair ? v.players : [...v.players].sort((x, y) => y.score - x.score);
    b.people.innerHTML = (pair ? `<li class="total">Your score together <b>${v.players[0].score}</b></li>` : '') + rows.map(p => {
      const gain = t.points && t.points[p.id];
      const note = !online(p.id) ? 'offline' : p.id === t.drawer ? 'drawing' : t.got.includes(p.id) ? 'got it' : '';
      return `<li class="${note === 'got it' ? 'got' : ''} ${online(p.id) ? '' : 'off'}">${esc(p.name)}${p.id === me ? ' (you)' : ''}${note ? ` <small>${note}</small>` : ''}${pair ? '' : `<b>${gain ? `<em>+${gain}</em> ` : ''}${p.score}</b>`}</li>`;
    }).join('');
    if (pair && t.points) b.people.querySelector('.total b').insertAdjacentHTML('afterbegin', `<em>+${t.points[t.drawer]}</em> `);

    const last = v.feed.length ? v.feed[v.feed.length - 1].n : 0;
    if (last !== b.said) {
      b.said = last;
      // Newest first on phones (it sits under the guess box), last on wide screens.
      b.feed.innerHTML = v.feed.map(l => {
        const n = l.by === me ? 'You' : nameOf(l.by);
        if (l.kind === 'got') return `<li class="got">${n} got it!</li>`;
        if (l.kind === 'word') return `<li class="note">It was “${esc(l.text)}”</li>`;
        if (l.kind === 'close') return `<li class="close">“${esc(l.text)}” is so close!</li>`;
        if (l.kind === 'inside') return `<li class="close">The answer is in “${esc(l.text)}”. Send just the word.</li>`;
        return `<li><b>${n}</b> ${esc(l.text)}</li>`;
      }).join('');
      b.feed.scrollTop = getComputedStyle(b.feed).flexDirection === 'column-reverse' ? 0 : b.feed.scrollHeight;
    }
  }

  function showOver(b, v, t, mine, who, here, send) {
    const o = b.over;
    o.innerHTML = '';
    const skip = () => button('Skip their turn', () => send({ type: 'skip' }));
    if (v.phase === 'choose' && mine) {
      o.innerHTML = '<h2>Pick one to draw</h2><div class="fr-picks"></div>';
      t.options.forEach((w, i) => o.lastChild.append(button(w, () => send({ type: 'pick', i }))));
    } else if (v.phase === 'choose') {
      o.innerHTML = `<h2>${who} is ${here ? 'picking what to draw' : 'offline'}</h2>`;
      if (!here) o.append(skip());
    } else if (v.phase === 'draw' && !here && !mine) {
      o.innerHTML = `<h2>${who} dropped off</h2><p>They can carry on if they come back in time.</p>`;
      o.append(skip());
    }
    o.classList.toggle('hidden', !o.firstChild);
  }

  // --- the end: everything goes on the fridge ------------------------------
  let shownDone = null;
  async function renderDone(root, room, send) {
    const v = room.view;
    const id = JSON.stringify(v.players);
    if (shownDone === id && root.querySelector('.fr-end')) return;
    shownDone = id;
    const best = Math.max(...v.players.map(p => p.score));
    const win = v.players.filter(p => p.score === best);
    let head, sub;
    if (v.players.length === 2) {
      const of = v.turns * 100, share = best / of;
      head = `${best} points`;
      sub = `${share >= .7 ? 'Were you two reading minds?' : share >= .5 ? 'You really get each other’s scribbles.' : share >= .3 ? 'Good going. The art was a bit abstract.' : 'Beautiful drawings. Of what, nobody knows.'} The most you could get was ${of}.`;
    } else {
      head = `${win.map(p => esc(p.name)).join(' & ')} ${win.length > 1 ? 'win' : 'wins'}!`;
      sub = [...v.players].sort((a, b) => b.score - a.score).map(p => `${esc(p.name)} ${p.score}`).join(', ');
    }
    root.innerHTML = `<div class="fr-end"><header class="fr-bar"><span></span><a href="/">Quit</a></header>
      <h1>${head}</h1><p>${sub}</p><div class="fr-row fr-again"></div><div class="fr-gallery"></div></div>`;
    root.querySelector('.fr-again').append(button('Play again', () => send({ type: 'restart' })));
    if (room.hostId === room.me) root.querySelector('.fr-again').append(button('Change settings', () => App.rematch(), true));
    const r = await App.live({ t: 'gallery' });
    const box = root.querySelector('.fr-gallery');
    if (shownDone !== id || !box) return;
    if (!r.ok) { shownDone = null; return; }
    if (!r.pictures.length) { box.textContent = 'Nobody drew anything. The fridge stays bare.'; return; }
    r.pictures.forEach((p, i) => {
      const f = document.createElement('figure');
      f.className = 'fr-pic';
      f.style.setProperty('--t', `${TILT[i % 8] / 3}deg`);
      f.innerHTML = `<canvas role="img" aria-label="Drawing of ${esc(p.word)}"></canvas><figcaption><b>${esc(p.word)}</b> by ${nameOf(p.by)}</figcaption>`;
      const c = f.querySelector('canvas');
      box.append(f);
      setTimeout(() => new Paper(c).load(p.ops), i * 30);
      f.append(button('Save', () => c.toBlob(blob => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${p.word}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }), true));
      f.lastChild.setAttribute('aria-label', `Save the drawing of ${p.word}`);
    });
  }

  // --- waiting room -------------------------------------------------------
  // Built once, then only the player list changes, so nobody's typing is lost.
  function renderWaiting(root, room, { link, copy, copyCode, start }) {
    table = null; ends = null; synced = false; shownDone = null;
    const host = room.hostId === room.me, enough = room.players.length > 1;
    if (root.dataset.code !== room.code) {
      root.dataset.code = room.code;
      const pick = (name, label, list, on) => `<fieldset><legend>${label}</legend>${list.map(([n, text]) => `<label><input type="radio" name="${name}" value="${n}" ${n === on ? 'checked' : ''}><span>${text}</span></label>`).join('')}</fieldset>`;
      root.innerHTML = `<div class="fr-freezer"><a class="fr-back" href="/">All games</a><h1></h1></div>
        <div class="fr-door"><div class="fr-entry">
          <p class="fr-lede">Send this link. Anyone who opens it joins this room.</p>
          <div class="fr-row fr-link"><input readonly aria-label="Room link" value="${esc(link)}"></div>
          <p>Or give them the room code.</p>
          <div class="fr-row fr-code"><strong class="fr-word" aria-label="${esc(room.code)}">${magnets([...room.code])}</strong></div>
          <h2>Who’s here</h2><ul class="fr-here"></ul><div class="fr-start"></div></div>
          ${host ? `<div class="fr-set">
            ${pick('rounds', 'Turns each', [[1, '1'], [2, '2'], [3, '3'], [5, '5']], 3)}
            ${pick('seconds', 'Time to draw', [[60, '60s'], [80, '80s'], [120, '2 min']], 80)}
            <label for="ownWords">Add your own words</label>
            <textarea id="ownWords" rows="3" placeholder="Our cat, that trip to Goa"></textarea>
            <p>Split them with commas, up to 24 letters each. These come up first.</p></div>` : ''}
        </div>`;
      root.querySelector('.fr-link').append(button('Copy link', copy, true));
      root.querySelector('.fr-code').append(button('Copy code', copyCode, true));
    }
    root.querySelector('h1').textContent = enough ? 'Ready to draw' : 'Get someone in';
    root.querySelector('.fr-here').innerHTML = room.players.map(p => `<li class="${p.online ? '' : 'off'}">${esc(p.name)}${p.id === room.me ? ' (you)' : ''}${p.online ? '' : ', offline'}</li>`).join('');
    const box = root.querySelector('.fr-start');
    box.innerHTML = '';
    if (host && enough) box.append(button('Start game', () => start({
      rounds: +root.querySelector('[name=rounds]:checked').value,
      seconds: +root.querySelector('[name=seconds]:checked').value,
      words: root.querySelector('#ownWords').value,
    })));
    else box.textContent = host ? 'You need at least one more player.' : 'Waiting for the host to start.';
  }

  return { render, renderWaiting, live, reconnect };
})();
