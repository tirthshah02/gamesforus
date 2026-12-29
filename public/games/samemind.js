// Same Word UI. render(root, room, send) is called on every update.
window.GameUIs = window.GameUIs || {};
window.GameUIs.samemind = (() => {
  let draft = '';           // what I'm typing; survives re-renders
  let lastRoundNo = 0;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nameOf = (v, id) => (v.players.find(p => p.id === id) || {}).name || '?';

  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  function render(root, room, send) {
    const v = room.view;
    const me = room.me;
    const others = v.players.filter(p => p.id !== me);
    if (v.roundNo !== lastRoundNo) { draft = ''; lastRoundNo = v.roundNo; }

    const hadFocus = document.activeElement && document.activeElement.id === 'sw-word';
    root.innerHTML = '';
    const page = el('div', 'sw');
    root.append(page);

    const head = el('div', 'ls-head');
    head.append(el('span', 'ls-title', 'Same Word'));
    const quit = el('a', '', 'Quit');
    quit.href = '/';
    head.append(quit);
    page.append(head);

    const last = v.rounds[v.rounds.length - 1];

    if (v.done) {
      const word = Object.values(last.words)[0];
      page.append(el('div', 'sw-win',
        `<div class="sw-big">${esc(word)}</div>
         <p>You all said the same word in <b>${v.rounds.length}</b> round${v.rounds.length === 1 ? '' : 's'}!</p>`));
      const again = el('button', 'sw-btn', 'Play again');
      again.onclick = () => send({ type: 'restart' });
      page.append(again);
    } else {
      page.append(el('div', 'sw-round', `Round ${v.roundNo}`));
      if (last) {
        page.append(el('p', 'sw-hint', 'Think of one word that links these:'));
        page.append(el('div', 'sw-words', v.players.map(p => `<span>${esc(last.words[p.id])}</span>`).join('<i>+</i>')));
      } else {
        page.append(el('p', 'sw-hint', 'Start with any word at all. Next round, you both try to find a word that links the two.'));
      }

      if (v.myWord) {
        page.append(el('p', 'sw-mine', `Your word: <b>${esc(v.myWord)}</b>`));
        const change = el('button', 'sw-btn', 'Change');
        change.onclick = () => { draft = v.myWord; send({ type: 'unsubmit' }); };
        page.append(change);
      } else {
        const form = el('form', 'row sw-form');
        const input = el('input');
        input.id = 'sw-word';
        input.maxLength = v.maxLen;
        input.autocomplete = 'off';
        input.autocapitalize = 'off';
        input.placeholder = 'Your word';
        input.value = draft;
        input.oninput = () => { draft = input.value; };
        const btn = el('button', 'sw-btn', 'Submit');
        form.append(input, btn);
        form.onsubmit = async e => {
          e.preventDefault();
          if (!input.value.trim()) return;
          await send({ type: 'submit', word: input.value });
        };
        page.append(form);
        if (hadFocus || !('ontouchstart' in window)) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      }

      const status = others.map(p => {
        const ready = v.ready.includes(p.id);
        const online = (room.players.find(x => x.id === p.id) || {}).online;
        return `${esc(p.name)}: ${ready ? '<b>has a word ✓</b>' : 'thinking…'}${online ? '' : ' <small>(offline)</small>'}`;
      });
      page.append(el('p', 'sw-status', status.join('<br>')));
    }

    if (v.rounds.length) {
      const t = el('table', 'ls-score sw-table');
      let html = `<tr><th>#</th>${v.players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr>`;
      v.rounds.forEach((r, i) => {
        html += `<tr${r.matched ? ' class="hl"' : ''}><td>${i + 1}</td>${v.players.map(p => `<td>${esc(r.words[p.id])}</td>`).join('')}</tr>`;
      });
      t.innerHTML = html;
      page.append(t);
    }
  }

  return { render };
})();
