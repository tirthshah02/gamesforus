// Poker UI. render(root, room, send) is called on every update.
// The page is built once per game; each part is only redrawn when it changes,
// so the raise slider and card animations survive other people's updates.
window.GameUIs = window.GameUIs || {};
window.GameUIs.poker = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n = x => x.toLocaleString('en');
  const SUITS = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
  const list = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

  function card(c, cls = '', k = 0) {
    if (!c) return `<span class="pk-card ${cls}"></span>`;
    const rank = c.slice(0, -1), s = c.slice(-1);
    return `<span class="pk-card ${s === 'H' || s === 'D' ? 'red' : ''} ${cls}" style="--k:${k}" role="img" aria-label="${rank} of ${SUITS[s]}"><b>${rank}</b><svg><use href="#pk${s}"/></svg></span>`;
  }

  // Stacks of chips worth this much, one stack per colour, biggest first.
  const CHIPS = [[1000, '#e9b52c', '#7a5200'], [500, '#25232b', '#d9d5e4'], [100, '#2a57c9', '#fff'], [25, '#d0342c', '#fff'], [5, '#f4f1e8', '#8d877a']];
  function chips(amount, most = 3) {
    let left = amount;
    const stacks = [];
    for (const [worth, face, mark] of CHIPS) {
      const count = Math.min(6, Math.floor(left / worth));
      left -= Math.floor(left / worth) * worth;
      if (count) stacks.push([count, face, mark]);
    }
    if (!stacks.length && amount) stacks.push([1, '#f4f1e8', '#8d877a']);
    return `<span class="pk-chips" aria-hidden="true">${stacks.slice(0, most).map(([count, face, mark]) => {
      const h = 15 + count * 5;
      return `<svg viewBox="0 0 30 ${h}" style="height:${h / 30}em">${Array.from({ length: count }, (_, i) => {
        const y = h - 8 - i * 5;
        return `<path fill="${face}" stroke="#000" stroke-opacity=".35" d="M1 ${y - 4}v4a14 7 0 0 0 28 0v-4z"/><path stroke="${mark}" stroke-width="4" d="M8 ${y + 1.5}v4M22 ${y + 1.5}v4"/><ellipse cx="15" cy="${y - 4}" rx="14" ry="6.500" fill="${face}" stroke="#000" stroke-opacity=".35"/><ellipse cx="15" cy="${y - 4}" rx="8.500" ry="3.700" fill="none" stroke="${mark}" stroke-width="1.500" stroke-dasharray="4 2"/>`;
      }).join('')}</svg>`;
    }).join('')}</span>`;
  }

  const hero = document.getElementById('hero');
  if (hero) hero.innerHTML = `<div class="pk-table"></div><h1>Poker</h1><div class="pk-fan">${card('AH')}${card('KS')}</div><div class="pk-heap">${chips(3960, 5)}</div>`;

  // --- waiting room -------------------------------------------------------------
  let speed = 'flat', bots = null; // bots: null until the host picks
  function renderWaiting(root, room, { copy, copyCode, start }) {
    const host = room.hostId === room.me, people = room.players.length;
    const count = () => Math.min(bots === null ? (people === 1 ? 3 : 0) : bots, 8 - people);
    const enough = people > 1;
    const opt = (v, text, set = 'speed', now = speed) => `<label><input type="radio" name="${set}" value="${v}" ${v === now ? 'checked' : ''}><span>${text}</span></label>`;
    root.innerHTML = `
      <a class="pk-back" href="/">All games</a>
      <h1>Pull up a chair</h1>
      <div class="pk-share"><span class="pk-code">${room.code}</span><button id="pkCode" class="pk-line">Copy code</button><button id="pkLink" class="${enough ? 'pk-line' : ''}">Copy link</button></div>
      <ul class="pk-people">${room.players.map(p => `<li>${esc(p.name)}${p.id === room.me && p.name !== 'You' ? ' (you)' : ''}${p.online ? '' : ', offline'}</li>`).join('')}</ul>
      ${host ? `${people < 8 ? `<fieldset class="pk-opts"><legend>Bots at the table</legend><div>${[0, 1, 2, 3, 4, 5, 6, 7].filter(k => k <= 8 - people).map(k => opt(k, k || 'None', 'bots', count())).join('')}</div></fieldset>` : ''}
        <fieldset class="pk-opts"><legend>Forced bets (blinds) go up</legend><div>${opt('flat', 'Never')}${opt('steady', 'Every 10 hands')}${opt('quick', 'Every 5 hands')}</div></fieldset>
        <button id="pkStart"></button>` : '<p>Waiting for the host to deal…</p>'}`;
    root.querySelector('#pkCode').onclick = copyCode;
    root.querySelector('#pkLink').onclick = copy;
    for (const i of root.querySelectorAll('[name=speed]')) i.onchange = () => { speed = i.value; };
    if (!host) return;
    const go = root.querySelector('#pkStart');
    const label = () => {
      go.disabled = people + count() < 2;
      go.textContent = go.disabled ? 'Waiting for someone to join' : 'Deal the first hand';
    };
    for (const i of root.querySelectorAll('[name=bots]')) i.onchange = () => { bots = +i.value; label(); };
    label();
    go.onclick = () => start({ speed, bots: count() });
  }

  // --- sound --------------------------------------------------------------------
  let audio = null, muted = false;
  try { muted = localStorage.getItem('poker:mute') === '1'; } catch {}
  addEventListener('pointerdown', () => { try { audio = audio || new AudioContext(); audio.resume(); } catch {} });
  function tone(freq, at, length, volume = .2, type = 'triangle') {
    if (muted || !audio || audio.state !== 'running') return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + length);
  }

  // --- table --------------------------------------------------------------------
  const HELP = [
    ['Straight flush', '5H 6H 7H 8H 9H', 5], ['Four of a kind', '9S 9H 9D 9C KS', 4], ['Full house', 'KS KH KD 4C 4S', 5], ['Flush', 'AS JS 8S 6S 2S', 5],
    ['Straight', '5C 6H 7S 8D 9C', 5], ['Three of a kind', '7S 7H 7D KC 2S', 3], ['Two pair', 'JS JH 4D 4C AS', 4], ['Pair', '10S 10H KD 6C 3S', 2], ['High card', 'AS QH 9D 6C 3S', 1],
  ];
  let ui = null, latest = null, raiseTo = 0, seen = {};
  let raising = null;  // the move we opened the raise panel on
  let pre = null;      // what to do when it's our turn: { hand, act }
  let auto = null;     // that choice being played: { move, html }
  let clock = null;    // { turn, bank, next }: times on this device's clock
  let tab = 'log';
  const keys = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const key = k => (keys ? ` <kbd>${k}</kbd>` : '');

  function build(root) {
    root.innerHTML = `<div class="pk-game">
      <div class="pk-top"><p></p><button data-act="open" data-box="log">Log</button><button data-act="open" data-box="menu">Menu</button></div>
      <div class="pk-area"><div class="pk-table"></div><div class="pk-mid" aria-live="polite"></div><div class="pk-bets"></div><div class="pk-seats"></div><div class="pk-fly" aria-hidden="true"></div></div>
      <div class="pk-ctl"></div></div>
      <dialog class="pk-box" id="pk-help" aria-label="Hand rankings"><h2>What beats what</h2><ol>${HELP.map(([name, cards, used]) =>
        `<li>${name}<div>${cards.split(' ').map((c, i) => card(c, i < used ? '' : 'dim')).join('')}</div></li>`).join('')}</ol>
        <p>Make your best five from your two cards and the five on the table.</p><button data-act="close">Back to the game</button></dialog>
      <dialog class="pk-box" id="pk-log" aria-label="Log and ledger"></dialog><dialog class="pk-box" id="pk-menu" aria-label="Menu"></dialog>`;
    const $ = s => root.querySelector(s);
    ui = { page: $('.pk-game'), top: $('.pk-top p'), seats: $('.pk-seats'), bets: $('.pk-bets'), mid: $('.pk-mid'), fly: $('.pk-fly'), me: $('.pk-ctl'), log: $('#pk-log'), menu: $('#pk-menu'), html: new Map() };
    root.onclick = e => {
      if (e.target.matches('dialog')) { e.target.close(); return; } // tapped outside the box
      const b = e.target.closest('[data-act]');
      if (b) press(b);
    };
    root.oninput = e => { if (e.target.matches('.pk-raise input')) setRaise(+e.target.value, e.target); };
    root.onchange = e => { if (e.target.matches('.pk-raise [type=number]')) setRaise(+e.target.value); };
  }
  const redraw = () => { if (latest) render(latest.root, latest.room, latest.send); };

  // C call, K check, F fold, R raise, N next hand, Enter to confirm a raise, Esc to back out.
  addEventListener('keydown', e => {
    if (!ui || !ui.page.isConnected || e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase(), hit = sel => { const b = ui.me.querySelector(sel); if (b && !b.disabled) { e.preventDefault(); b.click(); } };
    if (k === 'enter' && e.target.matches('.pk-raise input')) { setRaise(+e.target.value); hit('[data-act=raise]'); }
    else if (k === 'escape') hit('[data-act=back]');
    else if (e.target.matches('input[type=number]')) return;
    else if (k === 'enter' && !e.target.matches('button, a')) hit('[data-act=raise]');
    else if (k.length === 1 && /[a-z]/.test(k)) hit(`[data-key="${k}"]`);
  });

  // Clocks tick here rather than in render, so nothing else gets redrawn.
  setInterval(() => {
    if (!ui || !clock || !ui.page.isConnected) return;
    const now = performance.now(), secs = t => Math.max(0, Math.ceil((t - now) / 1000));
    const bar = ui.seats.querySelector('.pk-clock');
    if (bar && clock.turn !== null) {
      const own = clock.turn - now, late = own <= 0;
      bar.classList.toggle('late', late);
      bar.firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, late ? (own + clock.bank) / 60000 : own / 30000))})`;
      const text = ui.me.querySelector('[data-clock]');
      if (text) text.textContent = late ? `Time bank: ${secs(clock.turn + clock.bank)}s` : own < 10500 ? `${secs(clock.turn)}s left` : '';
    }
    const next = ui.me.querySelector('[data-next]');
    if (next && clock.next !== null) next.textContent = `${secs(clock.next)}s`;
  }, 200);

  function draw(el, html) {
    if (ui.html.get(el) === html) return false;
    ui.html.set(el, html);
    el.innerHTML = html;
    return true;
  }

  function press(b) {
    const act = b.dataset.act, { room, send } = latest, v = room.view;
    if (act === 'open') { const box = document.getElementById(`pk-${b.dataset.box}`); ui.menu.close(); drawBox(b.dataset.box); box.showModal(); }
    else if (act === 'close') b.closest('dialog').close();
    else if (act === 'tab') { tab = b.dataset.tab; drawBox('log'); }
    else if (act === 'mute') {
      muted = !muted;
      try { localStorage.setItem('poker:mute', muted ? '1' : '0'); } catch {}
      drawBox('menu');
    } else if (act === 'to') setRaise(+b.dataset.to);
    else if (act === 'nudge') setRaise(raiseTo + b.dataset.by * v.hand.blinds[1]);
    else if (act === 'panel') { raising = v.moves; redraw(); const i = ui.me.querySelector('[type=number]'); if (keys && i) { i.focus(); i.select(); } }
    else if (act === 'back') { raising = null; redraw(); }
    else if (act === 'pre') { pre = pre && pre.act === b.dataset.pre ? null : { hand: v.handNo, act: b.dataset.pre }; redraw(); }
    else if (act === 'again') App.rematch();
    else {
      if (act === 'finish' && !b.dataset.cancel && !confirm(v.hand.phase === 'done' ? 'End the game now?' : 'End the game after this hand?')) return;
      b.disabled = true;
      const extra = act === 'raise' ? { to: raiseTo } : act === 'show' && b.dataset.card ? { card: +b.dataset.card }
        : act === 'twice' ? { yes: b.dataset.yes === '1' } : act === 'sit' ? { out: b.dataset.out === '1' }
          : act === 'table' ? { [b.dataset.set]: b.dataset.on === '1' } : act === 'finish' ? { cancel: !!b.dataset.cancel } : {};
      send({ type: act, move: v.moves, ...extra }).then(() => { b.disabled = false; });
    }
  }

  // typing: the box being used, which is left alone so half-typed numbers survive.
  function setRaise(to, typing) {
    const o = latest.room.view.hand.options;
    if (!o || !o.raise) return;
    const { raise, bet } = o;
    raiseTo = Math.max(raise.min, Math.min(raise.max, Math.round(to) || raise.min));
    for (const i of ui.me.querySelectorAll('.pk-raise input')) if (i !== typing) i.value = raiseTo;
    const go = ui.me.querySelector('[data-act=raise]');
    if (go) go.textContent = raiseTo === raise.max ? `All in, ${n(raiseTo)}` : `${bet ? 'Raise to' : 'Bet'} ${n(raiseTo)}`;
    for (const b of ui.me.querySelectorAll('[data-to]')) b.setAttribute('aria-pressed', +b.dataset.to === raiseTo);
  }

  const netOf = p => p.chips - p.bought;
  const signed = x => (x > 0 ? `+${n(x)}` : x < 0 ? `−${n(-x)}` : '0');
  const small = c => `<span class="pk-mini ${/[HD]$/.test(c) ? 'red' : ''}" aria-label="${c.slice(0, -1)} of ${SUITS[c.slice(-1)]}">${c.slice(0, -1)}<svg aria-hidden="true"><use href="#pk${c.slice(-1)}"/></svg></span>`;

  function logLine(e, name) {
    const who = `<b>${name(e.id)}</b>`, all = e.allIn ? ' and is all in' : '', you = name(e.id) === 'You';
    switch (e.type) {
      case 'hand': return `<li class="head">Hand ${e.no}</li>`;
      case 'street': return `<li class="street">${e.cards.length === 3 ? 'Flop' : 'Next card'}${e.second ? ', second board' : ''} ${e.cards.map(small).join('')}</li>`;
      case 'small': case 'big': return `<li>${who} posted the ${e.type} blind, ${n(e.amount)}</li>`;
      case 'fold': return `<li>${who} folded</li>`;
      case 'check': return `<li>${who} checked</li>`;
      case 'call': return `<li>${who} called ${n(e.amount)}${all}</li>`;
      case 'bet': return `<li>${who} bet ${n(e.amount)}${all}</li>`;
      case 'raise': return `<li>${who} raised to ${n(e.amount)}${all}</li>`;
      case 'twice': return '<li>Running it twice</li>';
      case 'show': return `<li>${who} showed ${e.cards.map(small).join('')}</li>`;
      case 'win': return `<li class="win">${who} won ${n(e.amount)}${e.name ? ` with ${e.name[0].toLowerCase()}${e.name.slice(1)}` : ''}</li>`;
      case 'buy': return `<li>${who} bought ${you ? 'yourself ' : ''}back in for ${n(e.amount)}</li>`;
      default: return '';
    }
  }

  function drawBox(which) {
    const { room } = latest, v = room.view, me = room.me, host = room.hostId === me;
    const name = id => (id === me ? 'You' : esc((v.players.find(p => p.id === id) || {}).name || '?'));
    if (which === 'log') {
      const hands = [];
      for (const e of v.log) { if (e.type === 'hand' || !hands.length) hands.push([]); hands.at(-1).push(e); }
      const body = tab === 'log'
        ? `<ul class="pk-lines">${hands.reverse().flat().map(e => logLine(e, name)).join('')}</ul>`
        : `<table class="pk-ledger"><thead><tr><th>Player</th><th>Bought in</th><th>Chips</th><th>Up or down</th></tr></thead><tbody>${[...v.players].sort((a, b) => netOf(b) - netOf(a)).map(p =>
          `<tr><td>${name(p.id)}</td><td>${n(p.bought)}</td><td>${n(p.chips)}</td><td class="${netOf(p) < 0 ? 'down' : 'up'}">${signed(netOf(p))}</td></tr>`).join('')}</tbody></table>${v.hand && v.hand.phase !== 'done' ? '<p>Chips already in the pot aren’t counted until the hand ends.</p>' : ''}`;
      const top = ui.log.querySelector('.pk-scroll')?.scrollTop || 0;
      if (draw(ui.log, `<div class="pk-tabs"><button data-act="tab" data-tab="log" aria-pressed="${tab === 'log'}">Log</button><button data-act="tab" data-tab="ledger" aria-pressed="${tab === 'ledger'}">Ledger</button></div>
        <div class="pk-scroll">${body}</div><button data-act="close">Back to the game</button>`)) ui.log.querySelector('.pk-scroll').scrollTop = top;
    } else if (which === 'menu') {
      const mine = v.players.find(p => p.id === me);
      const flip = (set, on, text) => `<button class="pk-line" data-act="table" data-set="${set}" data-on="${on ? 0 : 1}">${text}<span>${on ? 'On' : 'Off'}</span></button>`;
      draw(ui.menu, `<h2>Menu</h2><div class="pk-menu">
        <button class="pk-line" data-act="open" data-box="help">What beats what</button>
        <button class="pk-line" data-act="mute">Sound<span>${muted ? 'Off' : 'On'}</span></button>
        ${v.over ? '' : `${mine.chips || (v.hand && v.hand.myCards) ? `<button class="pk-line" data-act="sit" data-out="${mine.away ? 0 : 1}">${mine.away ? 'I’m back, deal me in' : 'Sit out from the next hand'}</button>` : ''}
        ${host ? `<h3>For the host</h3>${flip('paused', v.paused, 'Pause after each hand')}${flip('clock', v.clock, '30-second turns')}${flip('twice', v.twice, 'Offer to run it twice')}
        ${v.ending ? '<button class="pk-line" data-act="finish" data-cancel="1">Ending after this hand. Keep playing</button>' : '<button class="pk-line" data-act="finish">End the game</button>'}` : ''}`}
        <a href="/">Leave the table</a></div>
        ${keys ? '<p>Keys: C call, K check, F fold, R raise, N next hand.</p>' : ''}<button data-act="close">Back to the game</button>`);
    }
  }

  function did(m) {
    if (!m) return '';
    if (m.allIn) return 'All in';
    return { small: 'Small blind', big: 'Big blind', fold: 'Folded', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' }[m.type];
  }

  // Where everyone sits, in % of the table area, clockwise from your left. You're at the bottom.
  // Phones get a tall table; its side seats keep clear of the cards across the middle.
  const TALL = {
    1: [[50, 15]], 2: [[20, 17], [80, 17]], 3: [[13, 34], [50, 15], [87, 34]],
    4: [[13, 36], [30, 15], [70, 15], [87, 36]], 5: [[13, 76], [13, 35], [50, 15], [87, 35], [87, 76]],
    6: [[13, 76], [13, 36], [30, 15], [70, 15], [87, 36], [87, 76]],
    7: [[13, 76], [13, 36], [19, 15], [50, 15], [81, 15], [87, 36], [87, 76]],
  };
  function places(count) {
    return Array.from({ length: count }, (_, i) => {
      const turn = Math.PI * (.5 + 2 * (i + 1) / (count + 1));
      const wide = [50 + 44 * Math.cos(turn), 51 + 37 * Math.sin(turn)], tall = TALL[count][i];
      const side = tall[1] > 20, left = tall[0] < 50;
      return {
        seat: [tall, wide],
        side: side ? (left ? 'from-left' : 'from-right') : '', // phones: big bets grow towards the middle
        bet: [side ? [left ? 27 : 73, tall[1] > 50 ? 67 : 34] : [50 + (tall[0] - 50) * .75, 27], [50 + (wide[0] - 50) * .75, 49 + (wide[1] - 49) * .64]],
      };
    });
  }
  const at = ([tall, wide]) => `--tx:${tall[0]};--ty:${tall[1]};--wx:${wide[0].toFixed(1)};--wy:${wide[1].toFixed(1)}`;
  const MY_BET = [[50, 67], [50, 70]];

  // --- movement: chips slide, cards are dealt from the middle -----------------------
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const middle = el => { const b = el.getBoundingClientRect(), a = ui.fly.getBoundingClientRect(); return [b.left + b.width / 2 - a.left, b.top + b.height / 2 - a.top]; };
  function slide(amount, from, to, delay = 0) {
    if (still || !amount) return;
    const d = document.createElement('div');
    d.innerHTML = chips(amount);
    ui.fly.append(d);
    const put = ([x, y]) => `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    const gone = () => d.remove();
    d.animate([{ transform: put(from) }, { transform: put(to) }], { duration: 480, delay, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'both' }).finished.then(gone, gone);
  }

  function render(root, room, send) {
    const v = room.view, h = v.hand;
    if (!ui || !root.contains(ui.page)) { build(root); seen = {}; raising = pre = auto = null; }
    latest = { root, room, send };
    const me = room.me, name = id => (id === me ? 'You' : esc((v.players.find(p => p.id === id) || {}).name || '?'));
    const online = id => (room.players.find(p => p.id === id) || { online: true }).online; // bots always are
    const mine = v.players.find(p => p.id === me), r = h.result, done = h.phase === 'done', swept = h.phase !== 'bet'; // swept: bets are in the pot
    const twice = !!h.board2, boards = twice ? [h.board, h.board2] : [h.board];
    // The cards that won, on each board.
    const winning = boards.map((_, k) => (r && r.showdown ? new Set(r.pots.filter(p => p.board === k).flatMap(p => p.winners).flatMap(id => (r.hands[k][id] || { cards: [] }).cards)) : null));
    const mark = (c, k) => { const sets = k === undefined ? winning : [winning[k]]; return sets[0] ? (sets.some(set => set.has(c)) ? 'used' : 'dim') : ''; };
    const now = performance.now(), later = ms => (ms === null ? null : now + ms);
    clock = { turn: later(h.turnLeft), bank: h.bank, next: later(h.nextIn) };
    if (pre && (pre.hand !== v.handNo || done)) pre = null;

    // What's changed since last time, for sounds and movement.
    const prev = seen, newHand = prev.hand !== v.handNo, before = newHand ? 0 : prev.board, fresh = prev.moves !== v.moves;
    const ended = done && !prev.done && prev.moves !== undefined;
    if (prev.moves !== undefined && fresh) {
      if (ended) { if (r.won[me]) { tone(523, 0, .2); tone(659, .1, .2); tone(784, .2, .4); } else tone(262, 0, .4); }
      else if (newHand || h.board.length > before) { tone(1900, 0, .04, .12, 'square'); tone(1700, .1, .04, .12, 'square'); }
      else tone(900, 0, .05, .12);
      if (h.turn === me && prev.turn !== me) { tone(660, .15, .15); tone(880, .27, .25); }
    }
    const from = {};
    for (const b of ui.bets.children) from[b.dataset.id] = middle(b);
    seen = { hand: v.handNo, board: h.board.length, moves: v.moves, done, turn: h.turn, bets: h.bets, pot: h.pot, swept };

    draw(ui.top, `Blinds ${n(h.blinds[0])} / ${n(h.blinds[1])}${v.ending && !v.over ? ' <span>last hand</span>' : v.paused && !v.over ? ' <span>paused after this hand</span>' : h.risesIn ? ` <span>${h.risesIn === 1 ? `${n(h.nextBlinds[0])} / ${n(h.nextBlinds[1])} next hand` : `up in ${h.risesIn} hands`}</span>` : ''}`);
    for (const box of ['log', 'menu']) if (ui[box].open) drawBox(box);

    // Seats, with you at the bottom.
    const i = v.players.findIndex(p => p.id === me);
    const others = [...v.players.slice(i + 1), ...v.players.slice(0, i)], spots = places(others.length);
    const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
    const seat = (p, k) => {
      const self = p.id === me, dealt = h.order.includes(p.id), folded = h.folded.includes(p.id), open = self ? h.myCards : h.shown[p.id];
      const busted = !p.chips && (done || !dealt), handOf = id => done && r.hands[0][id] && !twice ? r.hands[0][id].name : null;
      const state = v.over ? `${ORD[p.place]}, ${signed(netOf(p))}` : !online(p.id) ? 'Offline' : busted ? 'Out of chips' : p.away ? 'Sitting out'
        : self ? (!h.myCards ? 'In next hand' : folded ? 'Folded' : twice ? '' : h.myHand.name)
          : handOf(p.id) ? handOf(p.id).split(',')[0] : !dealt ? 'In next hand' : folded ? 'Folded' : h.turn === p.id ? 'Thinking…' : done ? '' : did(h.last[p.id]);
      const cards = !dealt || (folded && !open) ? '' : (open || [null, null]).map(c => (c ? card(c, done && !(self && folded) ? mark(c) : '') : card(null, 'down'))).join('');
      const timer = h.turn === p.id && h.turnLeft !== null ? '<u class="pk-clock"><s></s></u>' : '';
      return `<div class="pk-seat ${self ? 'self' : ''} ${h.turn === p.id ? 'turn' : ''} ${folded ? 'folded' : ''} ${dealt ? '' : 'out'} ${done && r.won[p.id] ? 'won' : ''}" data-id="${p.id}" ${self ? '' : `style="${at(spots[k].seat)}"`}>
        <div class="pk-two">${cards}</div>
        <div class="pk-plate"><b>${self ? 'You' : esc(p.name)}</b><span>${p.chips || !dealt || done ? n(p.chips) : 'All in'}</span><i>${state || (p.bot ? 'Bot' : '&nbsp;')}</i>${v.dealerId === p.id ? '<em title="Dealer" aria-label="Dealer">D</em>' : ''}${timer}</div></div>`;
    };
    draw(ui.seats, others.map(seat).join('') + seat(mine));

    // Chips each player has pushed forward on this street.
    const spotOf = id => (id === me ? { bet: MY_BET, side: 'mine' } : spots[others.findIndex(p => p.id === id)]);
    draw(ui.bets, swept ? '' : h.order.filter(id => h.bets[id]).map(id => `<div class="pk-bet ${spotOf(id).side}" data-id="${id}" style="${at(spotOf(id).bet)}">${chips(h.bets[id], 2)}<b>${n(h.bets[id])}</b></div>`).join(''));

    // The middle
    let say = '';
    if (done) {
      const winners = Object.keys(r.won), verb = id => (id === me ? 'win' : 'wins');
      const handName = (id, k = 0) => r.hands[k][id].name;
      if (twice) {
        const on = k => [...new Set(r.pots.filter(p => p.board === k).flatMap(p => p.winners))];
        const hand = k => handName(on(k)[0], k).split(',')[0], same = winners.length === 1;
        say = `<p>${same ? `${name(winners[0])} ${verb(winners[0])} both` : winners.map(id => `${name(id)} ${n(r.won[id])}`).join(', ')}</p>
          <p>${same ? `${hand(0)}, then ${hand(1).toLowerCase()}` : `First board: ${list(on(0).map(name))}<br>Second board: ${list(on(1).map(name))}`}</p>`;
      } else if (winners.length === 1) say = `<p>${name(winners[0])} ${verb(winners[0])} ${n(r.won[winners[0]])}</p><p>${r.showdown ? handName(winners[0]) : 'Everyone else folded'}</p>`;
      else if (r.pots.length === 1) say = `<p>${list(winners.map(name))} split ${n(h.pot)}</p><p>${handName(winners[0])}</p>`;
      else say = winners.map(id => `<p>${name(id)} ${verb(id)} ${n(r.won[id])}, ${handName(id).split(',')[0].toLowerCase()}</p>`).join('');
    } else if (h.phase === 'ask') say = '<p>All in!</p><p>Run it twice?</p>';
    else if (h.phase === 'runout') say = `<p>${twice ? 'Running it twice' : 'All in!'}</p>`;
    const inPot = done ? 0 : swept ? h.pot : h.pot - Object.values(h.bets).reduce((a, b) => a + b, 0);
    draw(ui.mid, `<div class="pk-pot">${chips(inPot, 4)}<span>Pot ${n(h.pot)}</span></div>
      <div class="pk-boards ${twice ? 'twice' : ''}">${boards.map((b, j) => `<div class="pk-board">${[0, 1, 2, 3, 4].map(k => {
        const rabbit = !b[k] && h.rabbit ? h.rabbit[k - b.length] : null;
        return b[k] ? card(b[k], `${done ? mark(b[k], j) : ''} ${fresh && k >= before ? 'new' : ''}`, k - before + j) : rabbit ? card(rabbit, 'rabbit') : card(null, 'empty');
      }).join('')}</div>`).join('')}</div>
      <div class="pk-say">${say}</div>`);

    // Movement
    const seatEl = id => ui.seats.querySelector(`[data-id="${id}"] .pk-plate`), pot = () => middle(ui.mid.querySelector('.pk-pot'));
    if (prev.bets && !newHand && !prev.swept && (h.board.length > before || swept)) {
      const added = Math.max(0, h.pot - prev.pot); // the call that closed the betting
      for (const id of h.order) {
        const amount = prev.bets[id] + (id === prev.turn ? added : 0);
        if (amount) slide(amount, from[id] || middle(seatEl(id)), pot());
      }
    }
    if (ended) for (const [id, amount] of Object.entries(r.won)) slide(amount, pot(), middle(seatEl(id)), 550);
    if (newHand && !still) {
      const [mx, my] = pot();
      h.order.forEach((id, k) => [...ui.seats.querySelectorAll(`[data-id="${id}"] .pk-card`)].forEach((c, j) => {
        const [x, y] = middle(c);
        c.animate([{ transform: `translate(${mx - x}px, ${my - y}px) rotate(-90deg)`, opacity: 0 }, { opacity: 1, offset: .2 }, { transform: getComputedStyle(c).transform }],
          { duration: 380, delay: (j * h.order.length + k) * 70, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
      }));
    }

    // Your buttons
    const o = h.options, host = room.hostId === me;
    let controls;
    if (v.over) {
      const first = v.players.filter(p => p.place === 1).map(p => name(p.id));
      controls = `<h2>${first.length > 1 ? `${list(first)} finish level` : first[0] === 'You' ? 'You finish on top!' : `${first[0]} finishes on top`}</h2>
        <div class="pk-acts"><button class="pk-line" data-act="open" data-box="log">See the ledger</button>${host ? '<button data-act="again">Play again</button>' : ''}</div>`;
      tab = 'ledger';
    } else if (o && pre) {
      // Chosen earlier: play it now, after a beat so everyone can follow.
      const type = pre.act === 'callany' || !o.owed ? 'call' : 'fold', move = v.moves;
      pre = null;
      auto = { move, html: `<p>${type === 'fold' ? 'Folding…' : o.owed ? 'Calling…' : 'Checking…'}</p>` };
      setTimeout(() => send({ type, move }).then(x => { if (!x.ok) { auto = null; redraw(); } }), 450);
      controls = auto.html;
    } else if (o && auto && auto.move === v.moves) controls = auto.html;
    else if (o) {
      const raise = o.raise, only = raise && raise.min === raise.max;
      if (raise && ui.raiseKey !== v.moves) { raiseTo = raise.min; ui.raiseKey = v.moves; }
      if (raise && !only && raising === v.moves) {
        const afterCall = h.pot + o.owed, part = x => Math.max(raise.min, Math.min(raise.max, Math.round(o.bet + afterCall * x)));
        const quick = [['Min', raise.min], ['½ pot', part(.5)], ['¾ pot', part(.75)], ['Pot', part(1)], ['All in', raise.max]];
        controls = `<div class="pk-raise"><div class="pk-quick">${quick.map(([t, to]) => `<button class="pk-line" data-act="to" data-to="${to}">${t}</button>`).join('')}</div>
          <div class="pk-size"><button class="pk-line" data-act="nudge" data-by="-1" aria-label="Less">−</button><input type="number" inputmode="numeric" aria-label="Amount" min="${raise.min}" max="${raise.max}"><button class="pk-line" data-act="nudge" data-by="1" aria-label="More">+</button>
          <input type="range" aria-label="Amount" min="${raise.min}" max="${raise.max}" step="1"></div></div>
          <div class="pk-acts"><button class="pk-line" data-act="back">Back</button><button data-act="raise"></button></div>`;
      } else {
        controls = `<p class="pk-now">${o.owed ? `${n(o.owed)} to call` : 'Your turn'} <span data-clock></span></p><div class="pk-acts big">
          ${o.owed ? `<button class="pk-fold" data-act="fold" data-key="f">Fold${key('F')}</button>` : ''}
          <button class="pk-plain" data-act="call" data-key="${o.owed ? 'c' : 'k'}">${o.owed ? `Call ${n(o.owed)}${o.owed === mine.chips ? ', all in' : ''}${key('C')}` : `Check${key('K')}`}</button>
          ${raise ? `<button data-act="${only ? 'raise' : 'panel'}" data-key="r">${o.bet ? 'Raise' : 'Bet'}${key('R')}</button>` : ''}</div>`;
      }
    } else if (h.phase === 'ask') {
      controls = h.ask[me] === null ? `<p>Deal the rest of the cards twice, each for half the pot? <span data-next></span></p><div class="pk-acts big"><button class="pk-plain" data-act="twice" data-yes="0">Just once</button><button data-act="twice" data-yes="1">Run it twice</button></div>`
        : '<p>Everyone who’s all in has to agree…</p>';
    } else if (done) {
      const rows = [], peek = h.shown[me] || [null, null];
      const waiting = v.players.filter(p => !p.bot && (p.away || !p.chips || !online(p.id)) && p.id !== me).map(p => name(p.id));
      if (h.myCards && peek.some(c => !c)) rows.push(`<div class="pk-acts pk-show">${h.myCards.map((c, i) => (peek[i] ? '' : `<button class="pk-line" data-act="show" data-card="${i}">Show ${small(c)}</button>`)).join('')}${peek.every(c => !c) ? '<button class="pk-line" data-act="show">Show both</button>' : ''}</div>`);
      const main = [];
      if (h.canRabbit && !h.rabbit) main.push('<button class="pk-line" data-act="rabbit">See what was coming</button>');
      if (!mine.chips) main.push(`<button data-act="rebuy">Buy back in for ${n(v.buyIn)}</button>`);
      else if (mine.away) main.push('<button data-act="sit" data-out="0">I’m back, deal me in</button>');
      else if (v.paused && host) main.push('<button data-act="table" data-set="paused" data-on="0">Resume</button>');
      else if (h.nextIn !== null) main.push(`<button data-act="deal" data-key="n">Next hand <span data-next></span>${key('N')}</button>`);
      if (main.length) rows.push(`<div class="pk-acts">${main.join('')}</div>`);
      if (v.paused && !host) rows.push('<p>The host has paused the game.</p>');
      else if (h.nextIn === null && !v.paused && mine.chips && !mine.away) rows.push(`<p>${waiting.length ? `Waiting for ${list(waiting)} to come back in…` : 'Waiting for another player…'}</p>`);
      controls = rows.join('');
    } else if (h.turn && !online(h.turn)) {
      controls = `<p>${name(h.turn)} lost connection.</p><div class="pk-acts"><button data-act="away">Play on without them</button></div>`;
    } else if (!h.myCards || h.folded.includes(me)) {
      controls = !h.myCards && !mine.chips ? `<div class="pk-acts"><button data-act="rebuy">Buy back in for ${n(v.buyIn)}</button></div>`
        : mine.away ? '<div class="pk-acts"><button data-act="sit" data-out="0">I’m back, deal me in</button></div>'
          : `<p>${h.phase === 'runout' ? 'Here come the cards…' : `Waiting for ${name(h.turn)}…`}</p>`;
    } else if (h.phase === 'runout' || !mine.chips) controls = '<p>No more betting. Here come the cards…</p>';
    else {
      const choice = (act, text) => `<button class="pk-line" data-act="pre" data-pre="${act}" aria-pressed="${!!pre && pre.act === act}">${text}</button>`;
      controls = `<p>Waiting for ${name(h.turn)}…</p><div class="pk-acts">${choice('checkfold', 'Check or fold')}${choice('callany', 'Call any bet')}</div>`;
    }
    if (draw(ui.me, controls) && o && o.raise) setRaise(raiseTo);
  }

  return { render, renderWaiting };
})();
