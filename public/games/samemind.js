// Same Word UI. The page is built once per game and then updated in place,
// so the circles can slide between states instead of being redrawn.
window.GameUIs = window.GameUIs || {};
window.GameUIs.samemind = (() => {
  const REVEAL_MS = 2000;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Lines may break at spaces only, so "t-shirt" stays in one piece.
  const whole = w => esc(w).split(' ').map(t => `<span class="nb">${t}</span>`).join(' ');

  let ui = null;       // elements of the game on screen
  let now = null;      // latest { room, send }
  let seen = 0;        // rounds already revealed on this screen
  let revealing = false;
  let timer;

  // You are always the blue circle.
  const mineFirst = (players, me) => [...players].sort((a, b) => (b.id === me) - (a.id === me));

  // Largest size at which the word fits its box.
  function fit(el, max) {
    if (!el.clientWidth) return;
    let size = max;
    const limit = parseFloat(getComputedStyle(el).maxHeight) || Infinity;
    el.style.fontSize = `${size}px`;
    while (size > 12 && (el.scrollWidth > el.clientWidth || el.scrollHeight > limit * 1.15)) {
      size -= 1;
      el.style.fontSize = `${size}px`;
    }
  }
  function fitAll() {
    if (!ui) return;
    const d = ui.circles[0].el.offsetWidth;
    for (const c of ui.circles) fit(c.word, d * 0.2);
    for (const w of ui.mid.querySelectorAll('.word')) fit(w, d * (ui.venn.classList.contains('won') ? 0.26 : 0.11));
  }
  addEventListener('resize', fitAll);
  if (document.fonts) document.fonts.addEventListener('loadingdone', fitAll);

  function build(root, players, me, key) {
    const n = players.length;
    // Distance from the middle, and circle size as a share of the stage.
    const radius = { 3: 0.75, 4: 0.85, 5: 0.95, 6: 1 }[n];
    const size = n > 2 ? 1 / (2 * radius + 1) : 1;
    const place = i => {
      if (n === 2) return `--cx:${i ? 0.5 : -0.5}`;
      const a = (i / n) * 2 * Math.PI - Math.PI / 2;
      return `--cx:${(Math.cos(a) * radius / 0.6).toFixed(3)};--cy:${(Math.sin(a) * radius / 0.6).toFixed(3)}`;
    };
    root.innerHTML = `
      <header class="bar"><a href="/">Quit</a><h1 class="prompt" aria-live="polite"></h1><span class="round"></span></header>
      <div class="stage"><div class="venn${n > 2 ? ' many' : ''}" style="--size:${size.toFixed(3)}">
        ${players.map((p, i) => `<div class="c c${i}" style="${place(i)}"><div class="txt">
          <div class="who">${p.id === me ? 'You' : esc(p.name)}</div><div class="word"></div><div class="state"></div></div></div>`).join('')}
        <div class="lens" style="--cx:-.5"></div>
        <div class="mid">
          <form id="guess"><input aria-label="Your word" placeholder="Your word" autocomplete="off" autocapitalize="off" enterkeyhint="done"><button>Go</button></form>
          <div class="locked"></div>
        </div>
      </div></div>
      <ol class="trail" aria-label="Words so far"></ol>`;
    const $ = s => root.querySelector(s);
    ui = {
      key, players, venn: $('.venn'), prompt: $('.prompt'), round: $('.round'), mid: $('.mid'),
      form: $('#guess'), input: $('#guess input'), locked: $('.locked'), trail: $('.trail'),
      circles: [...root.querySelectorAll('.c')].map(el => ({
        el, word: el.querySelector('.word'), state: el.querySelector('.state'),
      })),
    };
    ui.form.onsubmit = async e => {
      e.preventDefault();
      const word = ui.input.value.trim();
      if (!word) return;
      const r = await now.send({ type: 'submit', word });
      if (r.ok) ui.input.value = ''; else ui.input.select();
    };
  }

  function render(root, room, send) {
    const v = room.view;
    now = { room, send };
    const key = `${room.code}:${v.players.map(p => p.id).join()}`;
    if (!ui || ui.key !== key || !root.contains(ui.venn)) {
      build(root, mineFirst(v.players, room.me), room.me, key);
      seen = v.rounds.length;
      revealing = false;
      clearTimeout(timer);
    }
    if (v.rounds.length < seen) { clearTimeout(timer); revealing = false; }
    if (v.rounds.length > seen && !calm.matches) {
      clearTimeout(timer);
      revealing = true;
      timer = setTimeout(() => { revealing = false; paint(); }, REVEAL_MS);
    }
    seen = v.rounds.length;
    paint();
  }

  function paint() {
    const { room, send } = now;
    const v = room.view;
    const last = v.rounds[v.rounds.length - 1];
    const won = v.done && !revealing;
    const both = v.players.length === 2;

    ui.venn.classList.toggle('reveal', revealing);
    ui.venn.classList.toggle('won', won);
    ui.round.textContent = `Round ${revealing || won ? v.rounds.length : v.roundNo}`;
    ui.prompt.textContent = revealing ? 'You said…'
      : won ? 'Same word!'
      : last ? `What links ${both ? 'these two' : 'all of these'}?`
      : 'Start with any word';

    ui.players.forEach((p, i) => {
      const c = ui.circles[i];
      const ready = v.ready.includes(p.id);
      const online = (room.players.find(x => x.id === p.id) || {}).online;
      c.word.innerHTML = last ? whole(last.words[p.id]) : '';
      c.el.classList.toggle('blank', !last);
      c.el.classList.toggle('ready', ready);
      const state = ready ? 'Word is in' : online ? 'Thinking' : 'Offline';
      if (c.state.textContent !== state) c.state.textContent = state;
    });

    const typing = !v.done && !v.myWord;
    ui.form.classList.toggle('hidden', !typing);
    ui.locked.classList.toggle('hidden', typing);
    ui.input.maxLength = v.maxLen;
    ui.locked.innerHTML = '';
    if (won) {
      const n = v.rounds.length;
      ui.locked.innerHTML = `<div class="word">${whole(last.words[room.me])}</div>
        <p>${both ? 'You both' : 'You all'} got there in ${n} round${n === 1 ? '' : 's'}</p><button>Play again</button>`;
      ui.locked.querySelector('button').onclick = () => send({ type: 'restart' });
    } else if (v.myWord) {
      ui.locked.innerHTML = `<div class="word">${whole(v.myWord)}</div><button class="link">Change it</button>`;
      ui.locked.querySelector('button').onclick = () => { ui.input.value = v.myWord; send({ type: 'unsubmit' }); };
    }
    if (typing && !revealing && !touch.matches) ui.input.focus({ preventScroll: true });

    // The newest pair joins the trail once it's no longer the one in the circles.
    const past = won ? v.rounds : v.rounds.slice(0, -1);
    ui.trail.innerHTML = past.map(r => `<li class="${r.matched ? 'hit' : ''}">${
      ui.players.map((p, i) => `<span class="c${i}">${esc(r.words[p.id])}</span>`).join('')}</li>`).join('');
    fitAll();
  }

  // Waiting room: you in one circle, whoever joins in the other.
  function renderWaiting(root, room, { link, start, copy, copyCode }) {
    const host = room.hostId === room.me;
    const others = room.players.filter(p => p.id !== room.me);
    const mine = room.players.find(p => p.id === room.me);
    const hostName = (room.players.find(p => p.id === room.hostId) || {}).name;
    const name = p => `<li>${esc(p.name)}${p.online ? '' : ' <small>(offline)</small>'}</li>`;
    root.innerHTML = `
      <header class="bar"><a href="/">&larr; All games</a>
        <h1 class="prompt">${others.length ? 'Ready when you are' : 'Send the link to someone'}</h1></header>
      <div class="stage"><div class="venn">
        <div class="c c0" style="--cx:-.5"><div class="txt"><div class="who">You</div><ul class="names">${name(mine)}</ul></div></div>
        <div class="c c1" style="--cx:.5"><div class="txt">${others.length
          ? `<div class="who">Playing with</div><ul class="names">${others.map(name).join('')}</ul><button class="link" id="copy">Copy link</button>`
          : `<div class="who">Room code</div><div class="code">${esc(room.code)}</div><button id="copyCode">Copy code</button><button class="link" id="copy">Copy link</button>`}</div></div>
        <div class="lens" style="--cx:-.5"></div>
        <div class="mid">${host
          ? `<button id="start"${others.length ? '' : ' disabled'}>Start</button>`
          : `<p>Waiting for ${esc(hostName)} to start</p>`}</div>
      </div></div>
      ${others.length ? `<p class="room">Room code <strong>${esc(room.code)}</strong> <button class="link" id="copyCode">Copy code</button></p>` : ''}
      <p class="trail">${esc(link)}</p>`;
    root.querySelector('#copy').onclick = copy;
    root.querySelector('#copyCode').onclick = copyCode;
    if (host) root.querySelector('#start').onclick = start;
  }

  return { render, renderWaiting };
})();
