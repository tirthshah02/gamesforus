// Taboo UI. render(root, room, send) is called on every update.
// A round's page is built once and kept, so a half-typed guess survives updates.
window.GameUIs = window.GameUIs || {};
window.GameUIs.taboo = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fine = matchMedia('(pointer: fine)').matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  // An open mouth with something in it, or closed lips.
  function mouth(text) {
    const lips = '<path class="lips" d="M0 98C62 62 116 6 158 6c20 0 30 12 42 17 12-5 22-17 42-17 42 0 96 56 158 92-54 78-128 110-200 110S54 176 0 98z"/>';
    if (text == null) return `<div class="tb-mouth" aria-hidden="true"><svg viewBox="0 0 400 214">${lips}<path class="seam" d="M30 100c60-10 110-22 134-16 18 4 24 12 36 12s18-8 36-12c24-6 74 6 134 16"/><path class="shine" d="M150 176c30 8 66 8 96 0"/></svg></div>`;
    // Two or more words go on two lines, split as evenly as they can be.
    const words = text.split(' ');
    let lines = [text];
    if (text.length > 9) for (let i = 1; i < words.length; i++) {
      const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      if (Math.max(...two.map(l => l.length)) < Math.max(...lines.map(l => l.length))) lines = two;
    }
    const size = Math.min(lines.length > 1 ? 11.5 : 19, 102 / Math.max(...lines.map(l => l.length)));
    return `<div class="tb-mouth"><svg viewBox="0 0 400 214" aria-hidden="true">${lips}<path class="throat" d="M32 98c58-28 104-48 132-46 16 1 24 8 36 8s20-7 36-8c28-2 74 18 132 46-46 52-108 74-168 74S78 150 32 98z"/>
      <path class="teeth" d="M100 66c30-10 50-15 64-14 16 1 24 8 36 8s20-7 36-8c14-1 34 4 64 14-8 9-24 12-34 11-14 3-22 3-32 1-10 3-24 3-34 0-10 2-18 2-32-1-10 1-60-2-68-11z"/>
      <path class="shine" d="M138 192c40 9 84 9 124 0"/></svg><span class="said" style="--fs:${size.toFixed(1)}cqw">${lines.map(esc).join('\n')}</span></div>`;
  }
  const hero = document.getElementById('heroMouth');
  if (hero) hero.innerHTML = mouth('Taboo');

  function button(label, onclick, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = onclick;
    return b;
  }

  // --- sound ----------------------------------------------------------------
  let audio = null, muted = store.get('taboo:mute') === '1';
  addEventListener('pointerdown', () => { try { audio = audio || new AudioContext(); audio.resume(); } catch {} });
  function tone(type, freq, at, length, volume) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + length);
  }
  function sound(how) {
    if (muted || !audio || audio.state !== 'running') return;
    if (how === 'buzz') { tone('sawtooth', 98, 0, .6, .22); tone('square', 104, 0, .6, .12); }
    else if (how === 'got') { tone('triangle', 660, 0, .18, .25); tone('triangle', 990, .09, .3, .25); }
    else if (how === 'time') tone('triangle', 330, 0, .5, .25);
  }

  // --- shared bits ------------------------------------------------------------
  let latest = null; // { room, send }
  let ui = null;     // the page on screen: { key, update, … }
  let ends = null;   // when the clock runs out, on this device's clock
  let ticker = null;
  let heard = null;  // last finished card we made a noise about

  const nameOf = (room, id) => esc((room.players.find(p => p.id === id) || {}).name || 'They');
  const other = room => room.players.find(p => p.id !== room.me) || { name: 'Your partner', online: true };
  const words = n => `${n} ${n === 1 ? 'word' : 'words'}`;

  // What happened to a finished card.
  function outcome(c) {
    const word = `<b>${esc(c.word)}</b>`;
    if (c.how === 'got') return `Got it: ${word}`;
    if (c.how === 'buzz') return c.said ? `Bzzt! No saying “${esc(c.said)}”. It was ${word}` : `Bzzt! It was ${word}`;
    return `${c.how === 'skip' ? 'Skipped' : c.how === 'pass' ? 'Gave up' : 'Time ran out'}. It was ${word}`;
  }

  function render(root, room, send) {
    const v = room.view;
    latest = { room, send };
    ends = v.left == null ? null : performance.now() + v.left;
    const key = `${v.phase}:${v.round}:${v.describer}`;
    if (!ui || ui.key !== key || ui.root !== root) {
      clearInterval(ticker);
      ui = { key, root };
      ({ lead: ready, play, recap, done })[v.phase](root, room);
      ui.key = key;
      window.scrollTo(0, 0);
      ticker = setInterval(clock, 200);
    }
    if (ui.update) ui.update(room);
    clock();
    // Nothing to hear for cards that finished before this page was opened.
    const last = v.last ? `${v.last.n}${v.last.how}` : '';
    if (heard != null && last && last !== heard && v.phase !== 'done') sound(v.last.how);
    heard = last;
  }

  function clock() {
    if (!ui || !ui.clock || ends == null) return;
    const s = Math.max(0, Math.ceil((ends - performance.now()) / 1000));
    if (ui.clock.textContent !== String(s)) ui.clock.textContent = s;
    ui.clock.classList.toggle('low', s <= 10 && latest.room.view.phase === 'play');
  }

  function bar(v) {
    const el = document.createElement('header');
    el.className = 'tb-bar';
    el.innerHTML = `<span class="grow">Round ${v.round + 1} of ${v.rounds}</span>`;
    const mute = button('', () => { muted = !muted; store.set('taboo:mute', muted ? '1' : '0'); show(); }, 'tb-mute tb-line');
    const show = () => { mute.textContent = muted ? 'Sound off' : 'Sound on'; };
    show();
    el.append(mute);
    el.insertAdjacentHTML('beforeend', '<a href="/">Quit</a>');
    return el;
  }

  function page(root, v) {
    root.innerHTML = '<div class="tb"><div class="tb-page"></div></div>';
    root.firstChild.prepend(bar(v));
    return root.querySelector('.tb-page');
  }

  // --- get ready ----------------------------------------------------------
  function ready(root, room) {
    const v = room.view, mine = v.describer === room.me, them = esc(other(room).name);
    const p = page(root, v);
    p.innerHTML = `<h1>${mine ? 'You’re describing' : 'You’re guessing'}</h1>
      <p class="tb-lede">${mine
        ? `Get ${them} to say the word in the mouth. ${v.mode === 'call' ? 'Say' : 'Type'} anything except that word, any part of it, or the five on the tape.`
        : `${them} will ${v.mode === 'call' ? 'describe a word on your call. If you hear it slip out, hit “You said it!”' : 'type you hints'}. Guess as often as you like.`}</p>
      <div class="count" role="timer"></div>`;
    ui.clock = p.querySelector('.count');
  }

  // --- a round ----------------------------------------------------------------
  function play(root, room) {
    const v = room.view, mine = v.describer === room.me, call = v.mode === 'call', them = other(room);
    root.innerHTML = `<div class="tb tb-play ${mine ? 'is-describer' : 'is-guesser'}"><div class="tb-body">
        <div class="tb-stage"></div><p class="tb-last" role="status"></p><ol class="tb-chat" aria-live="polite"></ol></div></div>`;
    const top = bar(v), q = s => root.querySelector(s), body = q('.tb-body');
    top.querySelector('.grow').insertAdjacentHTML('beforebegin', '<b class="tb-clock" role="timer"></b>');
    top.querySelector('.grow').innerHTML = '';
    q('.tb').prepend(top);
    ui.clock = q('.tb-clock');
    const score = top.querySelector('.grow'), stage = q('.tb-stage'), last = q('.tb-last'), chat = q('.tb-chat');
    let shown = null, input = null;
    const send = (type, more) => latest.send({ type, n: shown, ...more });
    // Buttons shouldn't put a phone's keyboard away in the middle of a round.
    const keep = b => { b.onpointerdown = e => { if (input && document.activeElement === input) e.preventDefault(); }; return b; };

    const tools = document.createElement('div');
    tools.className = 'tb-tools';
    let skip = null;
    if (!mine && call) {
      const b = keep(button('You said it!', () => send('caught'), 'tb-buzzer'));
      body.append(b);
    }
    if (!mine || !call) {
      const form = document.createElement('form');
      form.className = 'tb-form';
      form.innerHTML = `<input maxlength="${mine ? 80 : 40}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" aria-label="${mine ? 'Your hint' : 'Your guess'}" placeholder="${mine ? 'Type a hint' : 'Type a guess'}"><button>${mine ? 'Send' : 'Guess'}</button>`;
      input = form.firstChild;
      keep(form.lastChild);
      form.onsubmit = async e => {
        e.preventDefault();
        const text = input.value;
        if (!text.trim()) return;
        input.value = '';
        input.focus({ preventScroll: true });
        const n = shown, r = await send(mine ? 'hint' : 'guess', { text });
        if (!r.ok && shown === n && !input.value) input.value = text;
      };
      body.append(form);
    }
    if (mine) tools.append(skip = keep(button('', () => send('skip'), 'tb-plain')));
    else tools.append(keep(button('Give up on this one', () => send('pass'), 'tb-plain')));
    body.append(tools);

    ui.update = room => {
      const v = room.view, c = v.card, me = room.me;
      score.textContent = `${words(v.score)}${v.run > 1 ? `, ${v.run} in a row` : ''}`;
      if (c.n !== shown) {
        const first = shown == null;
        shown = c.n;
        if (input) input.value = ''; // a hint for the old card could break the new one
        stage.classList.remove('fresh');
        void stage.offsetWidth;
        stage.classList.add('fresh');
        stage.innerHTML = mine ? `${mouth(c.word)}<ul class="tb-banned" aria-label="Banned words">${c.banned.map(b => `<li class="tb-tape">${esc(b)}</li>`).join('')}</ul>` : mouth(null);
        last.innerHTML = v.last ? outcome(v.last) : '';
        root.firstChild.classList.toggle('buzzed', !!v.last && v.last.how === 'buzz');
        if (first && input && fine) input.focus({ preventScroll: true });
      }
      if (skip) {
        skip.textContent = v.skips ? `Skip (${v.skips} left)` : 'No skips left';
        skip.disabled = !v.skips;
      }
      const gone = !(room.players.find(p => p.id !== me) || { online: true }).online;
      const empty = gone ? `${esc(them.name)} has dropped off. They can come back with the same link.`
        : mine ? (call ? `Describe it out loud. ${esc(them.name)}’s guesses show up here.` : '')
        : call ? `${esc(them.name)} is describing. Listen up.` : `${esc(them.name)} is thinking of a hint.`;
      const html = c.chat.map(l => `<li class="${l.kind} ${(l.kind === 'hint') === mine ? 'mine' : ''}">${esc(l.text)}${l.close ? ' <small>so close</small>' : ''}</li>`).join('')
        + ((gone || !c.chat.length) && empty ? `<li class="empty">${empty}</li>` : '');
      if (chat.dataset.html !== html) { chat.dataset.html = html; chat.innerHTML = html; chat.scrollTop = chat.scrollHeight; }
    };
  }

  // --- between rounds ---------------------------------------------------------
  const HOW = { got: 'Got it', skip: 'Skipped', pass: 'Gave up', buzz: 'Buzzed', time: 'Out of time' };

  function recap(root, room) {
    const p = page(root, room.view);
    ui.update = room => {
      const v = room.view, mine = v.describer === room.me, call = v.mode === 'call';
      const n = v.log.filter(c => c.how === 'got').length, over = v.round + 1 >= v.rounds;
      p.innerHTML = `<h1>${n ? `${words(n)} that round` : 'Nothing that round'}</h1>
        <p class="tb-nums"><span><b>${v.score}</b> so far</span><span><b>${v.best}</b> best streak</span></p>
        <div class="go"></div>
        ${call ? `<p>${mine ? `${nameOf(room, other(room).id)} can check the banned words now, and take back any you said.` : 'Now you can see the banned words. Did you hear one?'}</p>` : ''}
        <ul class="tb-log">${v.log.map(c => `<li><b>${esc(c.word)}</b><p>${c.banned.map(esc).join(', ')}</p>${
          call && !mine && c.how === 'got' ? `<button type="button" class="tb-line" data-n="${c.n}">You said it!</button>` : `<span class="how">${HOW[c.how]}</span>`}</li>`).join('')}</ul>`;
      const go = button(over ? 'See the final score' : mine ? `Swap: ${other(room).name} describes` : 'Swap: you describe', () => latest.send({ type: 'next' }));
      p.querySelector('.go').append(go);
      for (const b of p.querySelectorAll('[data-n]')) b.onclick = () => latest.send({ type: 'caught', n: +b.dataset.n });
    };
  }

  // --- the end ----------------------------------------------------------------
  function done(root, room) {
    const v = room.view, missed = v.log.filter(c => c.how !== 'got');
    const p = page(root, v);
    root.querySelector('.grow').textContent = 'Final score';
    p.innerHTML = `${mouth(String(v.score))}
      <h1>${v.score === 1 ? 'One word guessed' : `${v.score} words guessed`}</h1>
      <p class="tb-nums"><span><b>${v.best}</b> best streak</span><span><b>${v.log.filter(c => c.how === 'buzz').length}</b> buzzed</span></p>
      <div class="go"></div>
      <h2>${missed.length ? 'The ones that got away' : 'You didn’t miss a single one'}</h2>
      <ul class="tb-log">${missed.map(c => `<li><b>${esc(c.word)}</b><p>${c.by === room.me ? 'You' : nameOf(room, c.by)} described it</p><span class="how">${c.said ? `Said “${esc(c.said)}”` : HOW[c.how]}</span></li>`).join('')}</ul>`;
    p.querySelector('.go').append(button('Play again', () => latest.send({ type: 'restart' })));
  }

  // --- waiting room -------------------------------------------------------------
  const HELP = {
    type: 'The describer types hints, and the buzzer catches banned words by itself.',
    call: 'Ring each other first. The describer talks, and the guesser has a “You said it!” button.',
  };
  function renderWaiting(root, room, { link, copy, copyCode, start }) {
    ui = null; heard = null;
    clearInterval(ticker);
    const host = room.hostId === room.me, enough = room.players.length > 1;
    if (root.dataset.code !== room.code) {
      root.dataset.code = room.code;
      const pick = (name, label, list, on) => `<fieldset><legend>${label}</legend><div class="tb-opts">${list.map(([n, text]) => `<label><input type="radio" name="${name}" value="${n}" ${n === on ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`;
      root.innerHTML = `<a class="tb-back" href="/">All games</a><h1></h1>
        <div class="tb-invite"><p class="tb-lede">Send this link to the person you’re playing with.</p>
        <div class="tb-share"><input readonly aria-label="Room link" value="${esc(link)}"></div>
        <p>Or give them the room code.</p>
        <div class="tb-code"><strong class="tb-tape">${esc(room.code)}</strong></div></div>
        <ul class="tb-who"></ul>
        ${host ? `<div>${pick('mode', 'How will you give hints?', [['type', 'Typed here'], ['call', 'Out loud on a call']], 'type')}<p class="tb-help">${HELP.type}</p></div>
          ${pick('rounds', 'Rounds, one minute each', [[2, '2'], [4, '4'], [6, '6'], [8, '8']], 6)}` : ''}
        <div class="tb-start"></div>`;
      root.querySelector('.tb-share').append(button('Copy link', copy, 'tb-plain'));
      root.querySelector('.tb-code').append(button('Copy code', copyCode, 'tb-plain'));
      for (const r of root.querySelectorAll('[name=mode]')) r.onchange = () => { root.querySelector('.tb-help').textContent = HELP[r.value]; };
    }
    root.querySelector('h1').textContent = enough ? 'You’re both here' : 'You need a partner';
    root.querySelector('.tb-invite').classList.toggle('hidden', enough);
    root.querySelector('.tb-who').innerHTML = room.players.map(p => `<li class="${p.online ? '' : 'off'}">${esc(p.name)}${p.id === room.me ? ' (you)' : ''}${p.online ? '' : ', offline'}</li>`).join('');
    const box = root.querySelector('.tb-start');
    box.innerHTML = '';
    if (host && enough) box.append(button('Start game', () => start({
      mode: root.querySelector('[name=mode]:checked').value,
      rounds: +root.querySelector('[name=rounds]:checked').value,
    })));
    else box.textContent = host ? 'You can start once they’ve joined.' : 'Waiting for the host to start.';
  }

  return { render, renderWaiting };
})();
