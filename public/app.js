// Lobby, rooms and routing for one game page. A room lives at /<gameId>/?room=CODE so you can just send the link.
(() => {
  const socket = io();
  const $ = id => document.getElementById(id);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };
  let room = null;
  const GAME_ID = document.body.dataset.game;
  const BASE = `/${GAME_ID}/`;
  // Cards, words and so on this browser has had in this game, oldest first. The server
  // reads it when we create or join a room, so a new room brings new ones.
  const SEEN = `seen:${GAME_ID}`;
  const seen = () => { try { const s = JSON.parse(store.get(SEEN)); return Array.isArray(s) ? s : []; } catch { return []; } };
  function note(ids) {
    const old = seen();
    if (!ids.length || old.slice(-ids.length).join() === ids.join()) return;
    const now = new Set(ids);
    store.set(SEEN, JSON.stringify([...old.filter(id => !now.has(id)), ...ids].slice(-6000)));
  }
  const roomUrl = code => `${BASE}?room=${code}`;

  $('name').value = store.get('name') || '';
  $('name').addEventListener('input', e => store.set('name', e.target.value));

  function show(id) {
    for (const s of ['lobby', 'waiting', 'game']) $(s).classList.toggle('hidden', s !== id);
  }
  function toast(msg, ms = 3000) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast.timer);
    if (ms) toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
  }
  const LOST = 'Connection lost. Reconnecting…';
  let lostTimer = null;
  function call(event, payload) {
    // Moves made while offline would arrive before we've rejoined the room, so don't queue them.
    const inRoom = event !== 'create' && event !== 'join';
    if (inRoom && !socket.connected) { toast(LOST, 0); return Promise.resolve({ ok: false, error: LOST }); }
    return new Promise(res => {
      const done = r => { if (!r.ok) toast(r.error); res(r); };
      // Always answer, even if the connection drops first, so a button never stays stuck.
      if (inRoom) socket.timeout(10000).emit(event, payload, (err, r) => done(err ? { ok: false, error: 'That didn’t go through. Try again.' } : r));
      else socket.emit(event, payload, done);
    });
  }

  async function enterRoom(code, extra = {}) {
    const token = store.get(`token:${code}`);
    const r = await call('join', { code, name: $('name').value, token, seen: seen(), ...extra });
    if (!r.ok) {
      // We were in this room a moment ago: the server restarted, which ends every room.
      const gone = room && room.code === code && r.error === 'Room not found';
      if (gone) { room = null; $('toast').classList.add('hidden'); }
      $('lobbyError').textContent = gone ? 'The site just restarted, which closed your room. Create a new one to carry on.' : r.error; history.replaceState(null, '', BASE); show('lobby'); return; }
    store.set(`token:${r.code}`, r.token);
    history.replaceState(null, '', roomUrl(r.code));
  }

  // Lobby
  fetch('/api/games').then(r => r.json()).then(games => {
    $('gameList').innerHTML = '';
    for (const g of games.filter(g => g.id === GAME_ID)) {
      const add = (text, cls, extra) => {
        const b = document.createElement('button');
        b.className = cls;
        b.textContent = text;
        b.onclick = async () => {
          const r = await call('create', { name: $('name').value, gameId: g.id, seen: seen(), ...extra });
          if (r.ok) { store.set(`token:${r.code}`, r.token); history.replaceState(null, '', roomUrl(r.code)); }
        };
        $('gameList').append(b);
      };
      add('Create room', 'game-card');
      if (g.solo) add('Play by yourself', 'game-card plain', { solo: true });
    }
  });
  $('joinForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('joinCode').value.trim().toUpperCase();
    if (code) enterRoom(code);
  });

  // Room updates from the server
  socket.on('room', r => {
    // A link to another game's room: go to that game's page.
    if (r.gameId !== GAME_ID) { location.replace(`/${r.gameId}/?room=${r.code}`); return; }
    room = r;
    document.title = r.gameName;
    if (r.seen) note(r.seen);
    if (!r.started) renderWaiting(r);
    else {
      show('game');
      window.GameUIs[r.gameId].render($('game'), r, action => call('action', action));
    }
  });

  // Fast messages that skip the whole-room update, such as pen strokes.
  socket.on('live', m => { const ui = window.GameUIs[GAME_ID]; if (ui.live) ui.live(m); });

  function renderWaiting(r) {
    show('waiting');
    const link = location.origin + roomUrl(r.code);
    const isHost = r.hostId === r.me;
    const copyText = async (text, done) => {
      try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Couldn’t copy. Select it and copy by hand.'); }
    };
    const copy = () => copyText(link, 'Link copied');
    const copyCode = () => copyText(r.code, 'Code copied');
    // A game can draw its own waiting room.
    const ui = window.GameUIs[r.gameId];
    if (ui.renderWaiting) { ui.renderWaiting($('waiting'), r, { link, copy, copyCode, start: opts => call('start', opts instanceof Event ? undefined : opts) }); return; }
    $('waiting').innerHTML = `
      <h1>${r.gameName}</h1>
      <p>Send this link to play together:</p>
      <div class="row"><input readonly value="${link}" id="shareLink"><button id="copy">Copy link</button></div>
      <p>Or give them the room code:</p>
      <div class="row code-row"><strong class="room-code">${r.code}</strong><button id="copyCode">Copy code</button></div>
      <h2>Players</h2>
      <ul class="players">${r.players.map(p =>
        `<li>${p.name.replace(/</g, '&lt;')}${p.id === r.hostId ? ' <small>(host)</small>' : ''}${p.online ? '' : ' <small>(offline)</small>'}</li>`).join('')}</ul>
      ${isHost ? `<button id="start">${r.solo && r.players.length === 1 ? 'Play by yourself' : 'Start game'}</button>` : '<p>Waiting for the host to start…</p>'}`;
    $('copy').onclick = copy;
    $('copyCode').onclick = copyCode;
    if (isHost) $('start').onclick = () => call('start');
  }

  window.App = {
    rematch: () => call('rematch'),
    live: m => new Promise(res => { if (socket.connected) socket.emit('live', m, res); else res({ ok: false }); }),
    refresh: () => room && enterRoom(room.code),
  };

  // Joining via link: ask for a name first if we don't have one and no token.
  function boot() {
    const code = new URLSearchParams(location.search).get('room');
    if (!code) { show('lobby'); return; }
    const up = code.toUpperCase();
    if (!store.get(`token:${up}`) && !$('name').value.trim()) {
      show('lobby');
      $('joinCode').value = up;
      $('lobbyError').textContent = 'Enter your name, then press Join.';
      $('name').focus();
      return;
    }
    enterRoom(up);
  }

  // Re-attach to the room after a reconnect (wifi blip, server restart, phone sleep).
  socket.on('disconnect', () => {
    if (room) lostTimer = setTimeout(() => toast(LOST, 0), 1200); // ignore the briefest blips
  });
  socket.on('connect', () => {
    clearTimeout(lostTimer);
    if ($('toast').textContent === LOST) $('toast').classList.add('hidden');
    if (!room) { boot(); return; }
    const ui = window.GameUIs[GAME_ID];
    if (ui.reconnect) ui.reconnect();
    enterRoom(room.code);
  });
})();
