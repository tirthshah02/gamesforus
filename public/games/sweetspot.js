// Sweet Spot UI. render(root, room, send) is called on every update.
// The dial is one SVG that stays on the page between updates, so the peel can
// swing open and shut and a needle you're dragging is never yanked away.
window.GameUIs = window.GameUIs || {};
window.GameUIs.sweetspot = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BANDS = [[11.5, '#ffc53d', 2], [6.9, '#ff7a2e', 3], [2.3, '#d3123f', 4]]; // half-widths, as on the server

  // --- drawing the dial ---------------------------------------------------
  // `at` runs 0 (left) to 100 (right) around the half circle.
  const spot = (at, r) => {
    const a = Math.PI * (1 - at / 100);
    return [500 + r * Math.cos(a), 500 - r * Math.sin(a)].map(n => n.toFixed(1)).join(' ');
  };
  const wedge = (from, to, r) => `M500 500L${spot(from, r)}A${r} ${r} 0 0 1 ${spot(to, r)}Z`;

  function segments() {
    let s = '';
    for (let i = 0; i < 10; i++) s += `<path d="${wedge(i * 10 + 1, i * 10 + 9, 424)}" fill="#ffe0a3" stroke="#ffe0a3" stroke-width="14" stroke-linejoin="round"/>`;
    return s;
  }
  function targetHtml(target) {
    if (target == null) return '';
    let s = '';
    for (const [half, fill] of BANDS) s += `<path d="${wedge(target - half, target + half, 440)}" fill="${fill}"/>`;
    for (const [off, n] of [[-9.2, 2], [-4.6, 3], [0, 4], [4.6, 3], [9.2, 2]]) {
      const [x, y] = spot(target + off, 392).split(' ');
      s += `<text class="ss-num" x="${x}" y="${y}" fill="${n === 4 ? '#fff3d9' : '#06281b'}" dominant-baseline="central" transform="rotate(${(target + off - 50) * 1.8} ${x} ${y})">${n}</text>`;
    }
    return s;
  }
  // Little dimples scattered over the peel, the same every time.
  function dimples() {
    let s = '';
    for (let i = 1; i < 150; i++) {
      const [x, y] = spot((i * 61.803) % 100, 470 * Math.sqrt(i / 150)).split(' ');
      s += `<circle cx="${x}" cy="${y}" r="${3 + i % 3}"/>`;
    }
    return s;
  }
  let uid = 0;
  function dialSvg(target) {
    const id = `ss-half-${uid++}`;
    return `<svg class="ss-dial" viewBox="0 0 1000 516">
      <clipPath id="${id}"><path d="M10 500A490 490 0 0 1 990 500Z"/></clipPath>
      <g clip-path="url(#${id})">
        <circle cx="500" cy="500" r="490" fill="#ff8a1f"/><circle cx="500" cy="500" r="466" fill="#fff3d9"/>
        ${segments()}<g class="ss-target">${targetHtml(target)}</g>
        <g class="ss-peel"><path d="M10 500A490 490 0 0 1 990 500Z" fill="#ff8a1f"/><g fill="#ea7208">${dimples()}</g></g>
      </g>
      <g class="ss-needle"><path d="M491 500L496 62a4 4 0 0 1 8 0L509 500Z" fill="#06281b" stroke="#fff3d9" stroke-width="4"/><circle cx="500" cy="62" r="17" fill="#06281b" stroke="#fff3d9" stroke-width="4"/></g>
      <path d="M430 514a70 70 0 0 1 140 0Z" fill="#06281b"/>
    </svg>`;
  }

  const hero = document.getElementById('hero');
  if (hero) {
    hero.innerHTML = dialSvg(64);
    hero.firstChild.classList.add('open');
    hero.querySelector('.ss-needle').style.transform = 'rotate(-14deg)';
  }

  // --- the live table -----------------------------------------------------
  let table = null;      // the DOM for a round, kept between updates
  let latest = null;     // { root, room, send }
  let key = '';
  let draft = '';        // the clue being typed
  let held = false;      // I'm moving the needle
  let holdTimer = null;
  let sendTimer = null, unsent = null;

  const nameOf = id => esc((latest.room.view.players.find(p => p.id === id) || {}).name || '');
  const online = id => (latest.room.players.find(p => p.id === id) || {}).online;
  const names = list => list.map(p => nameOf(p.id)).join(' & ');
  const teamOf = t => latest.room.view.players.filter(p => latest.room.view.teams[p.id] === t);
  const pts = n => `${n} point${n === 1 ? '' : 's'}`;

  function flush() {
    clearTimeout(sendTimer);
    sendTimer = null;
    if (unsent == null) return;
    latest.send({ type: 'dial', at: unsent });
    unsent = null;
  }

  function buildTable(root) {
    root.innerHTML = `<div class="ss">
      <header class="ss-bar"><div class="ss-score"></div><a href="/">Quit</a></header>
      <div class="ss-say" aria-live="polite"></div>
      ${dialSvg(null)}
      <div class="ss-floor"><div class="ss-end l"></div><div class="ss-end r"></div><div class="ss-act"></div></div>
    </div>`;
    const q = s => root.querySelector(s);
    const t = { el: q('.ss'), score: q('.ss-score'), say: q('.ss-say'), svg: q('.ss-dial'), l: q('.ss-end.l'), r: q('.ss-end.r'), act: q('.ss-act'), target: q('.ss-target'), needle: q('.ss-needle'), at: 50, drawn: null, want: null, timer: null };

    const canTurn = () => t.svg.classList.contains('live');
    const move = at => {
      t.at = Math.round(Math.min(100, Math.max(0, at)) * 10) / 10;
      hold();
      drawNeedle();
      unsent = t.at;
      if (!sendTimer) sendTimer = setTimeout(flush, 60);
    };
    // While I'm moving the needle, ignore the server's slightly older position.
    const hold = () => {
      held = true;
      t.svg.classList.add('held');
      clearTimeout(holdTimer);
      holdTimer = null;
    };
    const release = () => {
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        held = false;
        t.svg.classList.remove('held');
        const r = latest.room.view.round;
        if (r && table === t) { t.at = r.needle; drawNeedle(); }
      }, 500);
    };
    const fromPointer = e => {
      const box = t.svg.getBoundingClientRect(), k = box.width / 1000;
      const x = e.clientX - box.left - 500 * k, y = box.top + 500 * k - e.clientY;
      if (y <= 0) return x < 0 ? 0 : 100;
      return 100 * (1 - Math.atan2(y, x) / Math.PI);
    };
    let down = null;
    t.svg.addEventListener('pointerdown', e => {
      if (!canTurn() || down != null) return;
      e.preventDefault(); // no focus ring for a drag
      down = e.pointerId;
      t.svg.setPointerCapture(down);
      move(fromPointer(e));
    });
    t.svg.addEventListener('pointermove', e => { if (e.pointerId === down && canTurn()) move(fromPointer(e)); });
    for (const type of ['pointerup', 'pointercancel']) t.svg.addEventListener(type, e => {
      if (e.pointerId !== down) return;
      down = null;
      release();
    });
    t.svg.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -100, End: 100 }[e.key];
      if (!step || !canTurn()) return;
      e.preventDefault();
      move(t.at + step);
      release();
    });
    return t;
  }

  function drawNeedle() {
    table.needle.style.transform = `rotate(${(table.at - 50) * 1.8}deg)`;
    table.svg.setAttribute('aria-valuenow', Math.round(table.at));
  }

  // Swing the peel. A new target is only drawn once the peel has covered the old one.
  function showTarget(target) {
    const t = table;
    if (t.want === target) return;
    t.want = target;
    clearTimeout(t.timer);
    const open = () => {
      t.target.innerHTML = targetHtml(t.want);
      t.drawn = t.want;
      if (t.want != null) { void t.svg.getBoundingClientRect(); t.svg.classList.add('open'); }
    };
    if (t.drawn == null) { open(); return; }
    t.svg.classList.remove('open');
    t.timer = setTimeout(open, reduced ? 0 : 850);
  }

  function button(label, onclick, quiet) {
    const b = document.createElement('button');
    b.textContent = label;
    if (quiet) b.className = 'ss-quiet';
    b.onclick = onclick;
    return b;
  }

  function scoreHtml(v) {
    if (v.mode === 'teams') return [0, 1].map(t => `<span class="${v.round && v.round.team === t ? 'now' : ''}">${names(teamOf(t))} <b>${v.scores[t]}</b></span>`).join('');
    return `<span>Score <b>${v.scores[0]}</b></span><span>Cards left <b>${v.left}</b></span>`;
  }

  function render(root, room, send) {
    latest = { root, room, send };
    const v = room.view, r = v.round;
    if (v.phase === 'ready' || v.phase === 'done') {
      if (table) clearTimeout(table.timer);
      table = null;
      key = '';
      (v.phase === 'ready' ? renderReady : renderDone)(root, room, send);
      return;
    }
    if (!table || !root.contains(table.el)) { table = buildTable(root); key = ''; draft = ''; }
    const t = table;

    t.score.innerHTML = scoreHtml(v);
    showTarget(r.target);
    const live = v.phase === 'guess' && r.role === 'guesser';
    if (!held || !live) { t.at = r.needle; drawNeedle(); }
    if (!live) { held = false; t.svg.classList.remove('held'); }

    const k = [v.roundNo, v.phase, r.role, r.card && r.card.left, online(r.giver)].join('|');
    if (k === key) return;
    const newRound = key.split('|')[0] !== String(v.roundNo);
    if (newRound && v.phase === 'clue') draft = '';
    key = k;

    t.svg.classList.toggle('live', live);
    if (live) {
      for (const [a, b] of Object.entries({ tabindex: 0, role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': `Dial from ${r.card.left} to ${r.card.right}` })) t.svg.setAttribute(a, b);
    } else {
      for (const a of ['tabindex', 'aria-valuemin', 'aria-valuemax']) t.svg.removeAttribute(a);
      t.svg.setAttribute('role', 'img');
      t.svg.setAttribute('aria-label', r.target == null ? 'The dial, covered' : `The dial. The sweet spot is ${Math.round(r.target)} out of 100 from the left`);
    }
    t.l.textContent = r.card ? r.card.left : '';
    t.r.textContent = r.card ? r.card.right : '';
    t.say.classList.toggle('late', v.phase === 'reveal');
    t.say.innerHTML = '';
    t.act.innerHTML = '';
    ({ clue: clueStep, guess: guessStep, side: sideStep, reveal: revealStep })[v.phase](t, v, r, send);
  }

  function clueStep(t, v, r, send) {
    if (r.role !== 'giver') {
      t.say.innerHTML = `<h2>${nameOf(r.giver)} is thinking of a clue</h2><p>${online(r.giver) ? 'They can see where the sweet spot is. You’ll have to find it.' : 'They’ve dropped off. The game waits until they’re back.'}</p>`;
      return;
    }
    t.say.innerHTML = `<form class="ss-clue"><input maxlength="50" autocomplete="off" enterkeyhint="send" aria-label="Your clue" placeholder="Your clue"><button>Send clue</button></form>
      <p>Think of something that sits right at the 4. No numbers, and no words from the card.</p>`;
    const input = t.say.querySelector('input');
    input.value = draft;
    input.oninput = () => { draft = input.value; };
    t.say.querySelector('form').onsubmit = e => { e.preventDefault(); send({ type: 'clue', text: input.value }); };
    if (matchMedia('(pointer: fine)').matches) input.focus();
    t.act.append(button('Try the other card', () => send({ type: 'swap' }), true));
  }

  function guessStep(t, v, r, send) {
    const who = v.mode === 'teams' ? names(teamOf(r.team).filter(p => p.id !== r.giver)) : names(v.players.filter(p => p.id !== r.giver));
    const line = { giver: `Watch ${who} turn the dial. Keep a straight face.`, guesser: `${nameOf(r.giver)}’s clue. Drag the dial to where it belongs.`, rival: `${nameOf(r.giver)}’s clue. ${who} ${who.includes(' & ') ? 'are' : 'is'} guessing; you’re up next.` }[r.role];
    t.say.innerHTML = `<h2>${esc(r.clue)}</h2><p>${line}</p>`;
    if (r.role === 'guesser') t.act.append(button('Lock it in', () => { flush(); send({ type: 'lock' }); }));
  }

  function sideStep(t, v, r, send) {
    const rivals = names(teamOf(1 - r.team));
    t.say.innerHTML = `<h2>${esc(r.clue)}</h2><p>${r.role === 'rival' ? 'Which side of the needle is the sweet spot on? Get it right for 1 point.' : `Locked in. ${rivals} can steal a point by picking the right side.`}</p>`;
    if (r.role === 'rival') t.act.append(button('Left of it', () => send({ type: 'side', which: 'left' })), button('Right of it', () => send({ type: 'side', which: 'right' })));
  }

  function revealStep(t, v, r, send) {
    const head = { 4: 'Bullseye! 4 points', 3: 'So close! 3 points', 2: 'Just in. 2 points', 0: 'Missed it' }[r.points];
    const more = [`The clue was “${esc(r.clue)}”.`];
    if (v.mode === 'together' && r.points === 4) more.push('That earns you an extra card.');
    if (v.mode === 'teams') {
      if (r.sidePoints) more.push(`${names(teamOf(1 - r.team))} picked the right side: 1 point.`);
      if (r.again) more.push(`${names(teamOf(r.team))} are still behind, so they go again.`);
    }
    t.say.innerHTML = `<h2>${head}</h2><p>${more.join(' ')}</p>`;
    t.act.append(button(r.last ? 'See how you did' : 'Next card', () => send({ type: 'next' })));
  }

  // --- before and after ---------------------------------------------------
  function renderReady(root, room, send) {
    const v = room.view;
    root.innerHTML = `<div class="ss"><header class="ss-bar"><span></span><a href="/">Quit</a></header>
      <section class="ss-page"><h1>How do you want to play?</h1>
        <div class="ss-modes">
          <div><h2>In teams</h2><p>Two teams take turns. First to ${v.goal} points wins. The other team can steal a point.</p>
            ${[0, 1].map(t => `<h3>Team ${t + 1}</h3><div class="ss-people">${teamOf(t).map(p => `<button data-who="${p.id}" aria-label="Move ${nameOf(p.id)} to team ${2 - t}">${nameOf(p.id)}</button>`).join('') || 'Nobody yet'}</div>`).join('')}
            <p style="margin-top:12px">Tap a name to move them across.</p></div>
          <div><h2>All together</h2><p>Everyone’s on one side, against the deck: seven cards, plus one more for every bullseye.</p></div>
        </div></section></div>`;
    for (const b of root.querySelectorAll('[data-who]')) b.onclick = () => send({ type: 'team', who: b.dataset.who });
    const [teams, together] = root.querySelectorAll('.ss-modes > div');
    teams.append(button('Play in teams', () => send({ type: 'begin', mode: 'teams' })));
    together.append(button('Play together', () => send({ type: 'begin', mode: 'together' })));
  }

  function renderDone(root, room, send) {
    const v = room.view, [a, b] = v.scores;
    let head, sub;
    if (v.mode === 'teams') {
      const w = a > b ? 0 : 1, list = teamOf(w);
      head = `${names(list)} win`;
      sub = `${Math.max(a, b)} points to ${Math.min(a, b)}.`;
    } else {
      head = `${pts(a)}`;
      const verdict = a >= 22 ? 'You two share a brain, or cheated.' : a >= 17 ? 'Seriously in tune.' : a >= 12 ? 'Nicely in tune.' : a >= 7 ? 'Not bad. Not telepathy, either.' : 'Did you two just meet?';
      sub = `${v.players.length > 2 ? verdict.replace('You two', 'You all').replace('you two', 'you all') : verdict} That’s from ${v.history.length} cards.`;
    }
    root.innerHTML = `<div class="ss"><header class="ss-bar"><span></span><a href="/">Quit</a></header>
      <section class="ss-page"><h1>${head}</h1><p>${sub}</p>
        <ol class="ss-log">${v.history.map(h => `<li><strong>${esc(h.clue)}</strong><b aria-label="${pts(h.points)}">${h.points}</b><span>${esc(h.left)} to ${esc(h.right)}, clue by ${nameOf(h.giver)}</span></li>`).join('')}</ol>
      </section></div>`;
    root.querySelector('.ss-page').append(button('Play again', () => send({ type: 'restart' })));
  }

  function renderWaiting(root, room, { link, copy, copyCode, start }) {
    const host = room.hostId === room.me, enough = room.players.length > 1;
    root.innerHTML = `<a class="ss-back" href="/">All games</a><h1>${enough ? 'Ready when you are' : 'Send the link'}</h1>
      <p class="ss-lede">Anyone who opens it joins this room.</p>
      <div class="ss-link"><input readonly aria-label="Room link" value="${esc(link)}"></div>
      <p>Or give them the room code.</p>
      <div class="ss-code"><strong>${esc(room.code)}</strong></div>
      <h2>Who’s here</h2>
      <ul class="ss-people">${room.players.map(p => `<li class="${p.online ? '' : 'off'}">${esc(p.name)}${p.id === room.me ? ' (you)' : ''}${p.online ? '' : ', offline'}</li>`).join('')}</ul>`;
    root.querySelector('.ss-link').append(button('Copy link', copy, true));
    root.querySelector('.ss-code').append(button('Copy code', copyCode, true));
    if (host && enough) root.append(button('Start game', start));
    else {
      const p = document.createElement('p');
      p.textContent = host ? 'You need at least one more player.' : 'Waiting for the host to start.';
      root.append(p);
    }
  }

  return { render, renderWaiting };
})();
