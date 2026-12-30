// Bluff UI. render(root, room, send) is called on every update.
// The page is built once; each part is only redrawn when it changes, so the cards
// you've picked out survive other people's moves.
window.GameUIs = window.GameUIs || {};
window.GameUIs.bluff = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const NAMES = { A: 'ace', J: 'jack', Q: 'queen', K: 'king' };
  const SUITS = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
  const rankOf = c => c.slice(0, -1);
  const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
  const some = (n, r) => `${COUNT[n] || n} ${NAMES[r] || r}${n === 1 ? '' : 's'}`; // "three kings", "two 6s"
  const all = r => `${NAMES[r] || r}s`;
  const cards = n => `${n} card${n === 1 ? '' : 's'}`;
  const MOST = 8;

  function face(c, cls = '', style = '') {
    const s = c.slice(-1);
    return `<span class="bl-card ${s === 'H' || s === 'D' ? 'red' : ''} ${cls}" style="${style}" role="img" aria-label="${NAMES[rankOf(c)] || rankOf(c)} of ${SUITS[s]}"><b>${rankOf(c)}</b><svg><use href="#bl${s}"/></svg></span>`;
  }
  // The two decks have different backs. Which is which is made up here, so it gives nothing away.
  const noise = (a, b) => {
    let x = Math.imul(a + 1, 374761393) + Math.imul(b + 1, 668265263);
    x = Math.imul(x ^ (x >>> 13), 1274126177); x = Math.imul(x ^ (x >>> 16), 2246822519);
    return ((x ^ (x >>> 13)) >>> 0) / 2 ** 32;
  };
  const back = (seed, i, style = '', cls = '') => `<span class="bl-card down ${noise(seed, i + 9) < .5 ? 'blue' : ''} ${cls}" style="${style}"></span>`;
  function heap(n, seed, newest = 0) {
    const from = Math.max(0, n - 48);
    return Array.from({ length: n - from }, (_, k) => {
      const i = from + k, spread = Math.min(1, .35 + n / 40), late = i >= n - newest;
      const x = (noise(seed, i) - .5) * 130 * spread, y = (noise(seed, i + 500) - .5) * 60 * spread, r = (noise(seed, i + 900) - .5) * 150;
      return back(seed, i, `transform:translate(-50%,-50%) translate(${x.toFixed(0)}%,${y.toFixed(0)}%) rotate(${r.toFixed(0)}deg)`, late ? 'late' : '');
    }).join('');
  }

  const PRINT = `<svg class="bl-print" viewBox="-100 -100 200 200" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.500"><circle r="98"/><circle r="93"/><circle r="66"/><circle r="38"/></g><g fill="currentColor">${
    Array.from({ length: 16 }, (_, i) => `<g transform="rotate(${i * 22.5})"><path d="M0-90c7 8 7 14 0 21-7-7-7-13 0-21z"/><circle cx="0" cy="-73" r="0"/><circle cx="15.500" cy="-78" r="2.400"/><path d="M0-62c4.500 6 4.500 12 0 20-4.500-8-4.500-14 0-20z"/></g>`).join('')}${
    Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45})" d="M0-34c8 9 8 18 0 30-8-12-8-21 0-30z"/>`).join('')}</g></svg>`;

  const hero = document.getElementById('hero');
  if (hero) hero.innerHTML = `${PRINT}<div class="bl-heap">${heap(26, 4)}</div><h1>Bluff</h1>`;

  // --- waiting room -------------------------------------------------------------
  function renderWaiting(root, room, { copy, copyCode, start }) {
    const n = room.players.length;
    root.innerHTML = `
      <a class="bl-home" href="/">All games</a>
      <h1>Who’s playing?</h1>
      <div class="bl-share"><span class="bl-code">${room.code}</span><button id="blLink" class="${n > 1 ? 'bl-line' : ''}">Copy link</button><button id="blCode" class="bl-line">Copy code</button></div>
      <ul class="bl-people">${room.players.map(p => `<li>${esc(p.name)}${p.id === room.me ? ' (you)' : ''}${p.online ? '' : ', offline'}</li>`).join('')}</ul>
      ${n < 2 ? '<p>Send the link to whoever’s playing. You need 2 to 8 people.</p>'
        : `<p>${n === 2 ? '26 cards each. The other 52 stay out, so you can’t work out each other’s hands.' : `Both decks dealt out: about ${Math.round(104 / n)} cards each.`}</p>
          ${room.hostId === room.me ? '<button id="blStart">Deal the cards</button>' : '<p>Waiting for the host to deal…</p>'}`}`;
    root.querySelector('#blCode').onclick = copyCode;
    root.querySelector('#blLink').onclick = copy;
    const go = root.querySelector('#blStart');
    if (go) go.onclick = () => start();
  }

  // --- sound --------------------------------------------------------------------
  let audio = null, muted = false;
  try { muted = localStorage.getItem('bluff:mute') === '1'; } catch {}
  addEventListener('pointerdown', () => { try { audio = audio || new AudioContext(); audio.resume(); } catch {} });
  function tone(freq, at, length, volume = .18, type = 'triangle') {
    if (muted || !audio || audio.state !== 'running') return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + length);
  }

  // --- the game -----------------------------------------------------------------
  let ui = null, latest = null, seen = {};
  let picked = [], claim = null, chose = false; // cards pulled out of your hand, and what you'll say they are

  function build(root) {
    root.innerHTML = `<div class="bl-game">
      <div class="bl-top"><p></p><button data-act="help">Rules</button><button data-act="mute"></button><a href="/">Leave</a></div>
      <div class="bl-area">${PRINT}<div class="bl-seats"></div><div class="bl-heap" aria-hidden="true"></div><div class="bl-say" aria-live="polite"></div><div class="bl-fly" aria-hidden="true"></div></div>
      <div class="bl-ctl"></div><div class="bl-hand"></div></div>
      <dialog class="bl-help"><h2>How to play</h2><ol>
        <li>Whoever starts puts cards face down and says what they are, like “three kings”.</li>
        <li>Going round, add more cards and say they’re kings too, or pass. They don’t have to be kings.</li>
        <li>Think the last cards were a lie? Call bluff. Anyone can, until the next cards go down.</li>
        <li>If even one card was wrong, whoever played it takes the pile and you start the next round. If they were all right, you take the pile and they start.</li>
        <li>If everyone passes, the pile is out of the game and the last to play starts again.</li>
        <li>First to get rid of all their cards wins, once everyone else has had the chance to call.</li>
        </ol><p>There are two decks, so 8 of every card.</p><button data-act="close">Back to the game</button></dialog>`;
    const $ = s => root.querySelector(s);
    ui = { page: $('.bl-game'), top: $('.bl-top p'), mute: $('[data-act=mute]'), area: $('.bl-area'), seats: $('.bl-seats'), heap: $('.bl-heap'), say: $('.bl-say'), fly: $('.bl-fly'), ctl: $('.bl-ctl'), hand: $('.bl-hand'), help: $('.bl-help'), html: new Map() };
    root.onclick = e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) press(b); };
  }
  function draw(el, html) {
    if (ui.html.get(el) === html) return false;
    // Keep keyboard focus on the same control when its part is redrawn.
    const f = el.contains(document.activeElement) ? document.activeElement.dataset : null, key = f && f.act;
    const again = key && `[data-act="${key}"]${f.v ? `[data-v="${f.v}"]` : ''}`;
    ui.html.set(el, html);
    el.innerHTML = html;
    if (again) el.querySelector(again)?.focus({ preventScroll: true });
    return true;
  }

  // Your hand without the cards you've pulled out.
  function rest(hand) {
    const left = [...hand];
    for (const c of picked) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); }
    return left;
  }

  function press(b) {
    const { act, v: value } = b.dataset, { room, send } = latest, v = room.view;
    if (act === 'help') ui.help.showModal();
    else if (act === 'close') ui.help.close();
    else if (act === 'mute') {
      muted = !muted;
      try { localStorage.setItem('bluff:mute', muted ? '1' : '0'); } catch {}
      ui.mute.textContent = muted ? 'Sound on' : 'Sound off';
    } else if (act === 'pick') {
      const c = rest(v.hand).filter(x => rankOf(x) === value).at(-1);
      if (c && picked.length < MOST) picked.push(c);
      drawMine();
    } else if (act === 'unpick') { picked.splice(+value, 1); drawMine(); }
    else if (act === 'claim') { claim = value; chose = true; drawMine(); }
    else {
      const move = { play: { cards: [...picked], rank: claim }, call: { playNo: v.playNo }, away: { id: v.turn } }[act] || {};
      b.disabled = true;
      send({ type: act, ...move }).then(r => {
        b.disabled = false;
        if (r.ok && act === 'play') { picked = []; claim = null; chose = false; drawMine(); }
      });
    }
  }

  // Your cards, and the buttons under the table.
  function drawMine() {
    const { room } = latest, v = room.view, me = room.me;
    const name = id => (id === me ? 'You' : esc((v.players.find(p => p.id === id) || {}).name || '?'));
    const online = id => (room.players.find(p => p.id === id) || {}).online;
    // Cards can leave your hand from another tab; never keep ones you no longer hold.
    const have = [...v.hand];
    picked = picked.filter(c => { const i = have.indexOf(c); if (i >= 0) have.splice(i, 1); return i >= 0; });
    const myTurn = v.phase === 'play' && v.turn === me, final = v.last && v.last.final;
    if (!chose) claim = picked.length ? rankOf(picked[0]) : null;

    const left = rest(v.hand), fresh = new Set(v.fresh.map(rankOf));
    draw(ui.hand, v.phase === 'over' && !v.hand.length ? '' : RANKS.filter(r => v.hand.some(c => rankOf(c) === r)).map(r => {
      const group = left.filter(c => rankOf(c) === r).sort();
      return `<button class="bl-stack ${v.rank === r ? 'named' : ''} ${fresh.has(r) ? 'fresh' : ''}" data-act="pick" data-v="${r}" style="--n:${group.length}" ${group.length && picked.length < MOST && v.phase !== 'over' ? '' : 'disabled'} aria-label="${group.length ? `Take out 1 of your ${some(group.length, r)}` : `No ${all(r)} left`}">${
        group.map((c, i) => face(c, '', `--i:${i}`)).join('') || '<span class="bl-card empty"></span>'}${group.length > 1 ? `<em>${group.length}</em>` : ''}</button>`;
    }).join(''));

    const host = room.hostId === me;
    const tray = `<div class="bl-tray">${picked.map((c, i) => `<button data-act="unpick" data-v="${i}" aria-label="Put back the ${NAMES[rankOf(c)] || rankOf(c)}">${face(c)}</button>`).join('')}</div>`;
    const call = v.canCall ? `<button class="bl-call" data-act="call">Call bluff!</button>` : '';
    const truth = r => picked.every(c => rankOf(c) === r);
    let html;
    if (v.phase === 'over') html = '<div class="bl-acts"><button data-act="deal">Deal again</button></div>';
    else if (v.phase === 'reveal') html = `<p>${name(v.reveal.loser)} pick${v.reveal.loser === me ? '' : 's'} up ${cards(v.reveal.count)}…</p>`;
    else if (myTurn && !v.rank) {
      html = `${picked.length ? tray : '<p>You’re starting. Tap your cards to take them out.</p>'}
        ${picked.length ? `<div class="bl-claim" role="group" aria-label="Say they’re">${RANKS.map(r => `<button data-act="claim" data-v="${r}" aria-pressed="${r === claim}" aria-label="${all(r)}">${r}</button>`).join('')}</div>` : ''}
        ${picked.length ? `<div class="bl-acts"><button data-act="play">Say “${some(picked.length, claim)}”<small>${truth(claim) ? 'True' : 'That’s a lie'}</small></button></div>` : ''}`;
    } else if (myTurn && final) {
      html = `<p>${name(v.last.id)} ${v.last.id === me ? 'have' : 'has'} no cards left. Call it, or let them win.</p><div class="bl-acts"><button class="bl-plain" data-act="pass">Let it go</button>${call}</div>`;
    } else if (myTurn) {
      html = `${picked.length ? tray : `<p>Your turn. Add ${all(v.rank)}, or cards you’ll say are ${all(v.rank)}.</p>`}
        <div class="bl-acts">${call}${picked.length ? `<button data-act="play">Say “${some(picked.length, v.rank)}”<small>${truth(v.rank) ? 'True' : 'That’s a lie'}</small></button>` : '<button class="bl-plain" data-act="pass">Pass</button>'}</div>`;
    } else {
      const away = v.turn && !online(v.turn);
      html = `${picked.length ? tray : `<p>${away ? `${name(v.turn)} lost connection.` : v.canCall ? `${name(v.turn)} ${v.turn === me ? 'are' : 'is'} next. You can call before they play.` : `Waiting for ${name(v.turn)}…`}</p>`}
        ${call || away ? `<div class="bl-acts">${away ? '<button class="bl-plain" data-act="away">Go on without them</button>' : ''}${call}</div>` : ''}`;
    }
    draw(ui.ctl, html);
    ui.page.classList.toggle('mine', myTurn);
  }

  // Where the others sit, in % of the area, clockwise from your left. You're at the bottom.
  const TALL = {
    1: [[50, 0]], 2: [[20, 0], [80, 0]], 3: [[0, 34], [50, 0], [100, 34]], 4: [[0, 45], [24, 0], [76, 0], [100, 45]],
    5: [[0, 78], [0, 28], [50, 0], [100, 28], [100, 78]], 6: [[0, 84], [0, 38], [24, 0], [76, 0], [100, 38], [100, 84]],
    7: [[0, 92], [0, 46], [0, 0], [50, 0], [100, 0], [100, 46], [100, 92]],
  };
  const WIDE = {
    1: [[50, 0]], 2: [[20, 4], [80, 4]], 3: [[4, 45], [50, 0], [96, 45]], 4: [[4, 60], [28, 0], [72, 0], [96, 60]],
    5: [[3, 74], [14, 12], [50, 0], [86, 12], [97, 74]], 6: [[3, 84], [6, 26], [33, 0], [67, 0], [94, 26], [97, 84]],
    7: [[3, 92], [2, 40], [22, 0], [50, 0], [78, 0], [98, 40], [97, 92]],
  };

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const middle = el => { const b = el.getBoundingClientRect(), a = ui.fly.getBoundingClientRect(); return [b.left + b.width / 2 - a.left, b.top + b.height / 2 - a.top]; };
  // Throw n cards, face down, from one place to another.
  function toss(n, from, to, seed, delay = 0) {
    if (still) return;
    for (let i = 0; i < Math.min(n, 14); i++) {
      const box = document.createElement('div');
      box.innerHTML = back(seed, i);
      ui.fly.append(box);
      const put = ([x, y], r) => `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${r}deg)`, gone = () => box.remove();
      box.animate([{ transform: put(from, 0) }, { transform: put(to, (noise(seed, i) - .5) * 160) }],
        { duration: 380, delay: delay + i * 45, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' }).finished.then(gone, gone);
    }
  }

  function render(root, room, send) {
    const v = room.view, me = room.me;
    if (!ui || !root.contains(ui.page)) { build(root); seen = {}; }
    latest = { room, send };
    const prev = seen, known = prev.phase !== undefined;
    if (prev.gameNo !== v.gameNo) { picked = []; claim = null; chose = false; }
    seen = { gameNo: v.gameNo, playNo: v.playNo, phase: v.phase, turn: v.turn, pile: v.pile, news: JSON.stringify(v.news), reveal: v.reveal };
    const name = id => (id === me ? 'You' : esc((v.players.find(p => p.id === id) || {}).name || '?'));
    const does = (id, verb) => `${name(id)} ${verb}${id === me ? '' : 's'}`;
    const online = id => (room.players.find(p => p.id === id) || {}).online;

    ui.mute.textContent = muted ? 'Sound on' : 'Sound off';
    const mine = v.players.find(p => p.id === me);
    draw(ui.top, `You have ${cards(mine.cards)}${mine.wins ? `<span>${mine.wins} win${mine.wins === 1 ? '' : 's'}</span>` : ''}`);

    // Everyone else
    const at = v.players.findIndex(p => p.id === me), others = [...v.players.slice(at + 1), ...v.players.slice(0, at)];
    draw(ui.seats, others.map((p, k) => {
      const [tx, ty] = TALL[others.length][k], [wx, wy] = WIDE[others.length][k], held = Math.min(p.cards, 9);
      const said = v.said[p.id], state = v.phase === 'over' ? (p.wins ? `${p.wins} win${p.wins === 1 ? '' : 's'}` : '') : !online(p.id) ? 'Offline'
        : v.reveal && v.reveal.by === p.id ? 'Called it' : v.turn === p.id ? 'Thinking…' : v.passed.includes(p.id) ? 'Pass' : said ? `Said ${some(said, v.rank)}` : '';
      return `<div class="bl-seat ${v.turn === p.id ? 'turn' : ''} ${v.winner === p.id ? 'won' : ''}" data-id="${p.id}" style="--tx:${tx};--ty:${ty};--wx:${wx};--wy:${wy}">
        <div class="bl-fan" role="img" aria-label="${cards(p.cards)}">${Array.from({ length: held }, (_, i) => back(k + 3, i, `--a:${((i - (held - 1) / 2) * 7).toFixed(1)}deg`)).join('')}<strong>${p.cards}</strong></div>
        <b>${esc(p.name)}</b><i>${state || '&nbsp;'}</i></div>`;
    }).join(''));

    // The pile, and what's been said about it
    const showing = v.reveal;
    draw(ui.heap, showing || v.phase === 'over' ? '' : heap(v.pile, v.gameNo * 31 + v.players.length, v.last ? v.last.count : 0));
    const news = v.news && (v.news.type === 'cleared' ? `Everyone passed, so ${cards(v.news.count)} ${v.news.count === 1 ? 'is' : 'are'} out of the game.`
      : `${does(v.news.loser, 'pick')} up ${cards(v.news.count)}.`);
    let say;
    if (showing) {
      say = `<p>${does(showing.by, 'call')} bluff on ${showing.on === me ? 'you' : name(showing.on)}</p>
        <div class="bl-shown">${showing.cards.map((c, i) => face(c, rankOf(c) === showing.rank ? '' : 'wrong', `--k:${i}`)).join('')}</div>
        <h2 class="${showing.honest ? 'true' : 'lie'}" style="--k:${showing.cards.length}">${showing.honest ? `Really ${some(showing.cards.length, showing.rank)}!` : 'Bluff!'}</h2>`;
    } else if (v.phase === 'over') {
      const order = [...v.players].filter(p => p.id !== v.winner).sort((a, b) => a.cards - b.cards);
      say = `<h2>${does(v.winner, 'win')}!</h2><p>${order.map(p => `${name(p.id)}: ${cards(p.cards)} left`).join('<br>')}</p>`;
    } else if (v.last) say = `<div class="bl-said"><p>${does(v.last.id, v.last.id === me ? 'said' : 'say')}</p><h2>${some(v.last.count, v.rank)}</h2>${v.last.final ? '<p>Last cards!</p>' : v.pile > v.last.count ? `<p>${v.pile} in the pile</p>` : ''}</div>`;
    else say = `${news ? `<p>${news}</p>` : ''}<h2>${does(v.turn, 'start')}</h2>${!news && v.aside ? `<p>${v.aside} cards are out of this game.</p>` : ''}`;
    draw(ui.say, say);
    drawMine();

    // Sounds and movement
    if (!known) return;
    const spot = id => (id === me ? [ui.fly.clientWidth / 2, ui.fly.clientHeight + 60] : middle(ui.seats.querySelector(`[data-id="${id}"] .bl-fan`)));
    const centre = middle(ui.heap);
    if (v.playNo !== prev.playNo && v.last && v.gameNo === prev.gameNo) {
      toss(v.last.count, spot(v.last.id), centre, v.playNo);
      for (let i = 0; i < Math.min(v.last.count, 4); i++) tone(240 + i * 20, i * .06, .05, .12, 'square');
    }
    if (showing && !prev.reveal) {
      const t = .35 + showing.cards.length * .18;
      if (showing.honest) { tone(523, t, .25); tone(784, t + .14, .4); } else { tone(330, t, .3, .2, 'sawtooth'); tone(196, t + .18, .5, .2, 'sawtooth'); }
    }
    if (prev.reveal && !showing) toss(prev.reveal.count, centre, spot(prev.reveal.loser), v.playNo);
    else if (v.news && v.news.type === 'cleared' && seen.news !== prev.news) toss(v.news.count, centre, [ui.fly.clientWidth / 2, -200], v.playNo);
    if (v.phase === 'over' && prev.phase !== 'over') [523, 659, 784].forEach((f, i) => tone(v.winner === me ? f : f / 2, .2 + i * .12, .35));
    else if (v.turn === me && prev.turn !== me) { tone(660, .3, .15); tone(880, .42, .25); }
  }

  return { render, renderWaiting };
})();
