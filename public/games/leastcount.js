// Least Score table UI. render(root, room, send) is called on every update.
window.GameUIs = window.GameUIs || {};
window.GameUIs.leastcount = (() => {
  let selected = new Set();   // cards from my hand to throw
  let pick = null;            // 'deck' or a card from the last thrown cards
  let lastHandKey = '';

  const COMBO_NAMES = {
    single: 'Single', pair: 'Pair', fourKind: 'Four of a kind',
    run3: 'Run of 3', run5: 'Run of 5', flush5: 'Flush of 5',
  };
  const ORDER = { A: 1, J: 11, Q: 12, K: 13 };
  const seqRank = c => ORDER[Cards.rank(c)] || Number(Cards.rank(c));

  // Mirror of the server's classify() so the UI knows when a throw is valid.
  function classify(cards, opts) {
    const n = cards.length;
    const sameRank = new Set(cards.map(Cards.rank)).size === 1;
    const sameSuit = new Set(cards.map(Cards.suit)).size === 1;
    const consecutive = nums => nums.every((x, i) => i === 0 || x === nums[i - 1] + 1);
    const isRun = () => {
      if (opts.runsSameSuit && !sameSuit) return false;
      const low = cards.map(seqRank).sort((a, b) => a - b);
      if (consecutive(low)) return true;
      return opts.aceHigh && low.includes(1) && consecutive(low.map(x => (x === 1 ? 14 : x)).sort((a, b) => a - b));
    };
    const found = [];
    if (n === 1) found.push('single');
    if (n === 2 && sameRank) found.push('pair');
    if (n === 4 && sameRank) found.push('fourKind');
    if (n === 3 && isRun()) found.push('run3');
    if (n === 5 && isRun()) found.push('run5');
    if (n === 5 && sameSuit) found.push('flush5');
    return found.find(c => opts.combos.includes(c)) || null;
  }

  const nameOf = (room, id) => (room.view.players.find(p => p.id === id) || {}).name || '?';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  function header(room, title, { quit }) {
    const v = room.view;
    const h = el('div', 'ls-head');
    h.append(el('span', 'ls-title', title));
    const refresh = el('a', '', 'Refresh');
    refresh.href = '#';
    refresh.onclick = e => { e.preventDefault(); window.App.refresh(); };
    h.append(refresh);
    if (quit) {
      const q = el('a', '', 'Quit');
      q.href = '/';
      h.append(q);
    }
    h.append(el('span', 'ls-meta', `MaxScore (${v.options.maxScore}) Deck:1`));
    return h;
  }

  function render(root, room, send) {
    const v = room.view;
    const h = v.hand;
    const me = room.me;

    const key = `${v.handNo}:${(h.myCards || []).join(',')}:${(h.discardTop || []).join(',')}`;
    if (key !== lastHandKey) { selected = new Set(); pick = null; lastHandKey = key; }

    root.innerHTML = '';
    const page = el('div', 'ls');
    root.append(page);

    if (h.phase === 'finished') {
      finished(page, room, send);
    } else {
      inProgress(page, room, send, me);
    }
    page.append(scoreTable(room));
    page.append(el('div', 'ls-moves', `Moves played:${h.moves}`));
  }

  function inProgress(page, room, send, me) {
    const v = room.view;
    const h = v.hand;
    const myTurn = h.currentPlayerId === me;
    const combo = selected.size ? classify([...selected], v.options) : null;
    const redraw = () => render(page.parentNode, room, send);
    const choosePick = p => myTurn ? () => { pick = pick === p ? null : p; redraw(); } : undefined;

    page.append(header(room, 'Hand in progress', { quit: true }));

    // Face-up card(s) on the left, deck on the right.
    const piles = el('div', 'ls-piles');
    const up = el('div', 'ls-fan ls-faceup');
    for (const c of h.discardTop) up.append(Cards.el(c, { selected: pick === c, onClick: choosePick(c) }));
    const deck = Cards.back({ onClick: choosePick('deck') });
    if (pick === 'deck') deck.classList.add('selected');
    piles.append(up, deck);
    page.append(piles);

    page.append(el('div', 'ls-label', `<b>Table</b> (Cards in deck : ${h.deckCount})`));

    if (h.myCards) {
      const fan = el('div', 'ls-fan ls-hand');
      for (const c of h.myCards) {
        fan.append(Cards.el(c, {
          selected: selected.has(c),
          onClick: myTurn ? () => { selected.has(c) ? selected.delete(c) : selected.add(c); redraw(); } : undefined,
        }));
      }
      page.append(fan);
    }

    const row = el('div', 'ls-me');
    row.append(el('span', 'ls-label', `<b>${esc(nameOf(room, me))}</b> (Score : ${h.myTotal ?? '-'})`));
    // Play and Declare stacked above the current-player pill.
    const side = el('div', 'ls-side');
    if (myTurn) {
      const p = el('button', 'ls-play', 'Play');
      p.disabled = !combo || !pick;
      p.onclick = () => send({ type: 'play', discard: [...selected], pick });
      const d = el('button', 'ls-declare', 'Declare');
      const limit = v.options.declareLimit;
      d.disabled = limit != null && h.myTotal > limit;
      d.onclick = () => { if (confirm(`Declare with ${h.myTotal}?`)) send({ type: 'declare' }); };
      side.append(p, d);
    }
    side.append(el('span', 'ls-current', `Current player: ${esc(nameOf(room, h.currentPlayerId))}`));
    row.append(side);
    page.append(row);

    if (myTurn && selected.size && !combo) page.append(el('div', 'ls-note', 'Not a valid throw'));
  }

  function finished(page, room, send) {
    const v = room.view;
    const h = v.hand;
    const r = h.result;

    page.append(header(room, 'Hand finished', { quit: false }));
    page.append(el('div', 'ls-line', `${esc(nameOf(room, r.declarer))} declared`));

    const reveal = el('table', 'ls-reveal');
    reveal.innerHTML = v.players.map(p => p.id).filter(id => h.order.includes(id)).map(id =>
      `<tr><td>${esc(nameOf(room, id))}</td><td>${r.hands[id].map(Cards.text).join(' ')}</td><td>${r.totals[id]}</td></tr>`).join('');
    page.append(reveal);

    page.append(el('div', 'ls-line', `${r.winners.map(id => esc(nameOf(room, id))).join(', ')} wins`));

    if (v.over) {
      page.append(el('div', 'ls-line', `<b>${esc(nameOf(room, v.winner))} wins the game</b>`));
      if (room.hostId === room.me) {
        const b = el('button', 'ls-deal', 'New game');
        b.onclick = () => window.App.rematch();
        page.append(b);
      }
    } else {
      const b = el('button', 'ls-deal', `Deal (${v.handNo + 1})`);
      b.onclick = () => send({ type: 'deal' });
      page.append(b);
    }

    const exit = el('a', 'ls-exit', 'Exit game');
    exit.href = '/';
    page.append(exit);
  }

  function scoreTable(room) {
    const v = room.view;
    const h = v.hand;
    const finishedHand = h.phase === 'finished';
    const highlight = finishedHand ? h.result.declarer : h.currentPlayerId;
    const ranked = v.over ? [...v.players].sort((a, b) => a.total - b.total).map(p => p.id) : null;

    const t = el('table', 'ls-score');
    let html = '<tr><th>Player</th><th>Discarded</th><th>Picked</th><th>Total</th><th>Rank</th><th></th></tr>';
    for (const p of v.players) {
      const m = (h.lastMoves || {})[p.id];
      const rank = ranked ? ranked.indexOf(p.id) + 1 : (p.out ? 'Out' : '');
      const marker = p.id === h.order[0] ? '<span class="ls-hand-icon">☚</span>' : '';
      const cls = p.id === highlight ? ' class="hl"' : '';
      if (m && m.declared) {
        html += `<tr${cls}><td>${esc(p.name)}</td><td colspan="2">Declare</td><td>${p.total}</td><td>${rank}</td><td>${marker}</td></tr>`;
      } else {
        const threw = m ? m.discarded.map(Cards.text).join(' ') : '';
        const picked = m ? (m.picked === 'deck' ? 'Deck' : Cards.text(m.picked)) : '';
        html += `<tr${cls}><td>${esc(p.name)}</td><td>${threw}</td><td>${picked}</td><td>${p.total}</td><td>${rank}</td><td>${marker}</td></tr>`;
      }
    }
    t.innerHTML = html;
    return t;
  }

  return { render };
})();
