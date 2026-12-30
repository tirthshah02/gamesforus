// Ballpark: type a guess on the scoreboard, then watch everyone's ball land on an
// outfield marked 1, 10, 100, 1,000… with a flag planted at the real answer.
window.GameUIs = window.GameUIs || {};
(() => {
  const { calc, notes, plain, words, digits, short, times } = window.BallparkCalc;
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const BALL = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#fff"/>
    <path d="M8 5.5c7 8 7 21 0 29M32 5.5c-7 8-7 21 0 29" fill="none" stroke="#d0202e" stroke-width="2.4" stroke-dasharray="3 2.2"/></svg>`;
  document.querySelector('.bp-bigball').innerHTML = BALL;

  // Questions this browser has had before, so new rooms bring new ones.
  const SEEN = 'ballpark:seen';
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || []; } catch { return []; } };
  const remember = id => {
    const ids = seen();
    if (!ids.includes(id)) try { localStorage.setItem(SEEN, JSON.stringify([...ids, id])); } catch {}
  };

  const KEYS = ['7', '8', '9', '÷', '⌫', '4', '5', '6', '×', 'K', '1', '2', '3', '−', 'M', '0', '000', '.', '+', 'B', '(', ')', 'C', 'T'];
  const KEY_NAMES = { '÷': 'divide', '×': 'times', '−': 'minus', '+': 'plus', '⌫': 'delete', C: 'clear', K: 'thousand', M: 'million', B: 'billion', T: 'trillion' };

  let screen = ''; // what's drawn now; a repeat update for the same screen only touches the small parts
  let send, room, view;
  let padOpen = innerWidth > 860; // on a phone the notepad waits behind its heading

  // Notes survive a refresh, for the question they were written on.
  const PAD = 'ballpark:notes';
  const padKey = () => `${room.code}:${view.question.id}`;
  function savedNotes() { try { const n = JSON.parse(sessionStorage.getItem(PAD)); return n?.key === padKey() ? n.text : ''; } catch { return ''; } }
  function saveNotes(text) { try { sessionStorage.setItem(PAD, JSON.stringify({ key: padKey(), text })); } catch {} }

  const nameOf = id => (id === room.me ? 'You' : view.players.find(p => p.id === id).name);
  const header = right => `<header class="bp-top"><a href="/" class="bp-back">All games</a><span>${right}</span></header>`;
  const standing = () => view.players.map(p => ({ id: p.id, avg: view.averages[p.id] })).sort((a, b) => a.avg - b.avg);

  // The number as hand-hung scoreboard plates.
  function plates(n) {
    const text = digits(n);
    const shown = text.length > 27 ? words(n) : text;
    return `<span class="bp-plates" style="--n:${[...shown].reduce((w, c) => w + (/[,.]/.test(c) ? .42 : 1), 0)}" aria-hidden="true">${
      [...shown].map(c => (/[,.]/.test(c) ? `<i class="bp-comma">${c}</i>` : `<i>${c}</i>`)).join('')}</span>`;
  }

  // ---------- Screens ----------

  function ready(root) {
    root.innerHTML = `${header(`Room ${room.code}`)}
      <div class="bp-ready">
        <h1>Take a swing</h1>
        <ul>
          <li>${view.total} questions with a big number for an answer. Everyone guesses in secret, and nobody looks anything up.</li>
          <li>You score how many times off you were. Spot on is 1×. Half or double the answer are both 2×.</li>
          <li>Lowest average wins. A miss never counts for more than ${view.cap}×.</li>
        </ul>
        <button id="go">First question</button>
      </div>`;
    root.querySelector('#go').onclick = () => send({ type: 'go' });
  }

  function ask(root) {
    remember(view.question.id);
    root.innerHTML = `${header(`Question ${view.roundNo} of ${view.total}`)}
      <div class="bp-ask">
        <div class="bp-think">
          <h1 class="bp-q">${esc(view.question.q)}</h1>
          <details class="bp-pad" ${padOpen ? 'open' : ''}>
            <summary>Notepad</summary>
            <div class="bp-paper">
              <textarea id="notes" aria-label="Notepad" aria-describedby="padHelp" wrap="off" maxlength="1500" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="people = 1.4 billion&#10;cups a day = 2&#10;people × cups a day"></textarea>
              <div id="sums"></div>
            </div>
            <p id="padHelp">Only you can see this. Tap a result to use it as your guess.</p>
          </details>
        </div>
        <div class="bp-swing">
          <div class="bp-board">
            <div id="plates"></div>
            <p id="read" aria-live="polite"></p>
          </div>
          <form id="guess">
            <label for="sum">Your guess. Sums work too, like 60 × 24</label>
            <input id="sum" autocomplete="off" spellcheck="false" maxlength="80" ${matchMedia('(pointer: coarse)').matches ? 'inputmode="none"' : ''}>
            <div class="bp-keys">${KEYS.map(k => `<button type="button" data-k="${k}" ${KEY_NAMES[k] ? `aria-label="${KEY_NAMES[k]}"` : ''} class="${/^[\d.]+$/.test(k) ? 'num' : /[KMBT]/.test(k) ? 'mag' : 'op'}${k === 'C' ? ' wide' : ''}">${k === 'C' ? 'Clear' : k}</button>`).join('')}</div>
            <button id="lock">Lock it in</button>
          </form>
          <div id="wait"></div>
        </div>
      </div>`;
    const input = root.querySelector('#sum');
    const show = () => {
      const n = calc(input.value);
      const ok = n > 0;
      root.querySelector('#plates').innerHTML = plates(ok ? n : 0);
      root.querySelector('#read').textContent = ok ? `${words(n) || digits(n)} ${view.question.unit}` : view.question.unit;
      root.querySelector('#lock').disabled = !ok;
    };
    input.oninput = show;
    root.querySelector('.bp-keys').onclick = e => {
      const k = e.target.dataset.k;
      if (!k) return;
      const [a, b] = [input.selectionStart, input.selectionEnd];
      if (k === 'C') input.value = '';
      else if (k === '⌫') input.setRangeText('', a === b ? Math.max(0, a - 1) : a, b, 'end');
      else if (input.value.length + k.length <= 80) input.setRangeText(k, a, b, 'end');
      input.focus();
      show();
    };
    root.querySelector('#guess').onsubmit = e => {
      e.preventDefault();
      const n = calc(input.value);
      if (n > 0) send({ type: 'guess', value: n });
    };
    const pad = root.querySelector('#notes');
    pad.value = savedNotes();
    pad.oninput = () => { saveNotes(pad.value); padSums(root); };
    root.querySelector('.bp-pad').ontoggle = e => { padOpen = e.target.open; };
    root.querySelector('#sums').onclick = e => {
      if (!e.target.dataset.v) return;
      input.value = e.target.dataset.v;
      show();
      root.querySelector('.bp-board').scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
    };
    if (view.myGuess) input.value = plain(view.myGuess);
    show();
    if (!view.myGuess) input.focus({ preventScroll: true });
  }

  // Each line's result, level with the line. Once you're locked in they're just for reading.
  function padSums(root) {
    const pad = root.querySelector('#notes');
    const results = notes(pad.value);
    pad.rows = Math.max(innerWidth > 860 ? 5 : 4, results.length);
    root.querySelector('#sums').innerHTML = results.map(v => {
      if (v == null) return '<span></span>';
      const text = Math.abs(v) < 1 ? String(+v.toPrecision(3)) : short(v);
      return v > 0 && !view.myGuess ? `<button type="button" data-v="${plain(v)}" aria-label="Use ${text} as my guess">${text}</button>` : `<span>${text}</span>`;
    }).join('');
  }

  // Parts of the question screen that change while people lock in.
  function askStatus(root) {
    const mine = view.myGuess;
    padSums(root);
    root.querySelector('#guess').classList.toggle('hidden', !!mine);
    const wait = root.querySelector('#wait');
    wait.classList.toggle('hidden', !mine && view.players.length === 1);
    const out = view.players.filter(p => !view.locked.includes(p.id));
    const online = id => room.players.find(p => p.id === id)?.online;
    wait.innerHTML = `
      <ul class="bp-dugout">${view.players.map(p => {
        const locked = view.locked.includes(p.id);
        return `<li class="${locked ? 'in' : ''}">${locked ? BALL : '<b></b>'}<span>${esc(nameOf(p.id))}</span><small>${locked ? 'Locked in' : online(p.id) ? 'Thinking' : 'Offline'}</small></li>`;
      }).join('')}</ul>
      ${mine ? '<button class="bp-plain" id="change">Change my guess</button>' : ''}
      ${mine && out.length && out.every(p => !online(p.id)) ? `<button id="finish">Go on without ${out.length === 1 ? esc(out[0].name) : 'them'}</button>` : ''}`;
    if (mine) wait.querySelector('#change').onclick = async () => {
      await send({ type: 'unguess' });
      root.querySelector('#sum')?.focus({ preventScroll: true });
    };
    const finish = wait.querySelector('#finish');
    if (finish) finish.onclick = () => send({ type: 'finish' });
  }

  function outcome(r, id) {
    const g = r.guesses[id];
    if (g == null) return { big: times(view.cap), note: 'No guess' };
    const off = Math.max(g / r.answer, r.answer / g);
    if (off < 1.005) return { big: '1×', note: 'Spot on' };
    return { big: times(off), note: (g > r.answer ? 'Too high' : 'Too low') + (off > view.cap ? `, counts as ${view.cap}×` : '') };
  }

  function reveal(root) {
    const r = view.rounds.at(-1);
    const last = view.phase === 'done';
    const order = view.players.map(p => p.id).sort((a, b) => r.scores[a] - r.scores[b]);
    const hits = order.filter(id => r.guesses[id] != null);

    // Whole powers of ten around everything, with at least three to give the field some depth.
    const logs = [r.answer, ...hits.map(id => r.guesses[id])].map(Math.log10);
    let lo = Math.floor(Math.min(...logs)), hi = Math.ceil(Math.max(...logs));
    while (hi - lo < 3) { if (logs[0] - lo < hi - logs[0]) lo--; else hi++; }
    const edge = innerWidth < 640 ? 9 : 4;
    const x = n => edge + (100 - 2 * edge) * (Math.log10(n) - lo) / (hi - lo);
    const step = Math.ceil((hi - lo) / (innerWidth < 640 ? 4 : 8));
    const marks = [];
    for (let e = hi; e >= lo; e -= step) marks.push(e);
    const label = e => (e < 0 ? String(10 ** e) : e < 6 ? digits(10 ** e) : e < 15 ? 10 ** (e % 3) + 'MBT'[Math.floor(e / 3) - 2] : words(10 ** e));
    const flip = x(r.answer) > 55;

    root.innerHTML = `${header(`Question ${view.roundNo} of ${view.total}`)}
      <div class="bp-reveal">
        <h1 class="bp-q small">${esc(r.q)}</h1>
        <div class="bp-field ${still ? 'still' : ''}" style="--balls:${hits.length}">
          <div class="bp-flag ${flip ? 'flip' : ''}" style="left:${x(r.answer)}%"><p><strong>${short(r.answer)}</strong> ${esc(r.unit)}</p></div>
          ${hits.map((id, i) => `<div class="bp-fly" style="--x:${x(r.guesses[id])}%;--d:${i * .18}s"><div>${BALL}</div></div>`).join('')}
          <div class="bp-dirt">
            ${marks.map(e => `<span class="bp-mark" style="left:${x(10 ** e)}%">${label(e)}</span>`).join('')}
            ${hits.map(id => `<span class="bp-tag ${id === room.me ? 'me' : ''}" style="left:${x(r.guesses[id])}%">${esc(nameOf(id))}</span>`).join('')}
          </div>
        </div>
        <div class="bp-after">
          <ol class="bp-results">${order.map(id => {
            const o = outcome(r, id);
            return `<li class="${id === room.me ? 'me' : ''}"><span class="who">${esc(nameOf(id))}</span>
              <span class="said">${r.guesses[id] == null ? '' : short(r.guesses[id])}</span><strong>${o.big}</strong><small>${o.note}</small></li>`;
          }).join('')}</ol>
          <div class="bp-how"><p>${esc(r.how)}</p>
            <button id="next">${last ? 'See the final score' : 'Next question'}</button></div>
        </div>
      </div>`;
    spreadTags(root);
    root.querySelector('#next').onclick = () => {
      if (last) { screen = 'final'; final(root); scrollTo(0, 0); } else send({ type: 'go' });
    };
  }

  // Names sit under their balls; anyone who'd overlap drops to the next row.
  function spreadTags(root) {
    const dirt = root.querySelector('.bp-dirt');
    if (!dirt) return;
    const W = dirt.clientWidth, rows = [];
    for (const tag of dirt.querySelectorAll('.bp-tag')) {
      const w = tag.offsetWidth, at = parseFloat(tag.style.left) / 100 * W;
      const left = Math.min(W - w - 8, Math.max(8, at - w / 2));
      let row = rows.findIndex(r => r.every(([a, b]) => left > b + 6 || left + w < a - 6));
      if (row < 0) row = rows.push([]) - 1;
      rows[row].push([left, left + w]);
      tag.style.marginLeft = `${left - at}px`;
      tag.style.top = `${44 + row * 34}px`;
    }
    dirt.style.height = `${44 + rows.length * 34 + 10}px`;
  }
  addEventListener('resize', () => spreadTags(document));

  function final(root) {
    const table = standing();
    const best = table[0].avg;
    const winners = table.filter(t => t.avg - best < 1e-9);
    const solo = table.length === 1;
    const title = solo ? `${times(best)} off on average`
      : winners.length > 1 ? 'It’s a tie' : winners[0].id === room.me ? 'You win' : `${esc(nameOf(winners[0].id))} wins`;
    root.innerHTML = `${header('Final score')}
      <div class="bp-final">
        <h1>${title}</h1>
        ${solo ? '' : `<ol class="bp-table">${table.map(t => `<li class="${t.id === room.me ? 'me' : ''}"><span>${esc(nameOf(t.id))}</span><strong>${times(t.avg)}</strong></li>`).join('')}</ol>
        <p>Times off, on average. Lower is better.</p>`}
        <button id="again">Play again</button>
        <h2>The answers</h2>
        <ul class="bp-recap">${view.rounds.map(r => `<li><p>${esc(r.q)}</p><p><strong>${short(r.answer)}</strong> ${esc(r.unit)}</p>
          <p class="each">${view.players.map(p => `${esc(nameOf(p.id))} ${outcome(r, p.id).big}`).join('<br>')}</p></li>`).join('')}</ul>
      </div>`;
    root.querySelector('#again').onclick = () => send({ type: 'restart' });
  }

  // ---------- Entry points ----------

  let introduced = '';
  window.GameUIs.ballpark = {
    render(root, r, s) {
      room = r; view = r.view; send = s;
      if (introduced !== r.code) { introduced = r.code; send({ type: 'seen', ids: seen() }); }
      const key = `${r.code}:${view.phase}:${view.roundNo}:${view.question?.id || view.rounds.at(-1)?.id || ''}`;
      if (key !== screen && !(screen === 'final' && view.phase === 'done')) {
        screen = key;
        if (view.phase === 'ready') ready(root);
        else if (view.phase === 'ask') ask(root);
        else reveal(root);
        scrollTo(0, 0);
      }
      if (view.phase === 'ask') askStatus(root);
    },

    renderWaiting(root, r, { link, copy, copyCode, start }) {
      screen = '';
      const host = r.hostId === r.me;
      root.innerHTML = `
        <a class="bp-back" href="/">All games</a>
        <h1>Ballpark</h1>
        <div class="bp-invite">
          <label for="shareLink">Send this link</label>
          <div class="bp-row"><input readonly id="shareLink" value="${esc(link)}"><button id="copy">Copy link</button></div>
          <p>Or give them the room code</p>
          <div class="bp-code">${plates2(r.code)}<button class="bp-plain" id="copyCode">Copy code</button></div>
          <ul class="bp-dugout">${r.players.map(p => `<li class="${p.online ? 'in' : ''}">${p.online ? BALL : '<b></b>'}<span>${esc(p.name)}</span><small>${p.online ? (p.id === r.hostId ? 'Host' : 'Here') : 'Offline'}</small></li>`).join('')}</ul>
          ${host ? `<button id="start">${r.players.length === 1 ? 'Play on my own' : 'Start game'}</button>` : `<p>Waiting for ${esc(r.players.find(p => p.id === r.hostId).name)} to start.</p>`}
        </div>`;
      root.querySelector('#copy').onclick = copy;
      root.querySelector('#copyCode').onclick = copyCode;
      if (host) root.querySelector('#start').onclick = () => start();
    },
  };
  const plates2 = code => `<strong class="bp-plates" aria-label="${code}">${[...code].map(c => `<i>${c}</i>`).join('')}</strong>`;
})();
