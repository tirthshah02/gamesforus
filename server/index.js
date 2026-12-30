// gamesforus server: rooms + realtime play over socket.io.
// Each game module (server/games/*.js) exposes createGame / act / viewFor.
// Optional: deadline + tick (a game with a clock), live (fast messages that skip
// the whole-room update, such as pen strokes), presence (who is connected),
// remembers (createGame gets the room's Memory, so new games bring new content).

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { Memory } = require('./memory');

const GAMES = {
  leastcount: require('./games/leastcount'),
  samemind: require('./games/samemind'),
  colour: require('./games/colour'),
  tiles: require('./games/tiles'),
  suspect: require('./games/suspect'),
  sweetspot: require('./games/sweetspot'),
  fridge: require('./games/fridge'),
  ballpark: require('./games/ballpark'),
  morse: require('./games/morse'),
  taboo: require('./games/taboo'),
  bomb: require('./games/bomb'),
  duet: require('./games/duet'),
  poker: require('./games/poker'),
  bluff: require('./games/bluff'),
};

const app = express();
// Old room links were /?room=CODE: send them to that room's game page.
app.get('/', (req, res, next) => {
  const room = req.query.room && rooms.get(String(req.query.room).toUpperCase());
  if (!room) return next();
  res.redirect(`/${room.gameId}/?room=${room.code}`);
});
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/api/games', (_req, res) => {
  res.json(Object.values(GAMES).map(g => ({ id: g.id, name: g.name, minPlayers: g.minPlayers, maxPlayers: g.maxPlayers, solo: !!g.solo })));
});
app.get('/healthz', (_req, res) => res.send('ok'));

const server = http.createServer(app);
const io = new Server(server);

/** rooms[code] = { code, gameId, hostId, players: [{id, name, sockets:Set}], state } */
const rooms = new Map();

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do {
    code = Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function publicRoom(room, playerId) {
  const game = GAMES[room.gameId];
  return {
    code: room.code,
    gameId: room.gameId,
    gameName: game.name,
    solo: !!game.solo,
    hostId: room.hostId,
    me: playerId,
    players: room.players.map(p => ({ id: p.id, name: p.name, online: p.sockets.size > 0 })),
    started: !!room.state,
    seen: game.remembers ? room.memory.shown : undefined, // for this browser to note
    view: room.state ? game.viewFor(room.state, playerId) : null,
  };
}

// Games with a clock say when they next need waking. The clock stops while
// nobody is connected, and catches up when someone returns.
function schedule(room) {
  clearTimeout(room.timer);
  const game = GAMES[room.gameId];
  if (!room.state || !game.deadline || room.players.every(p => p.sockets.size === 0)) return;
  const at = game.deadline(room.state);
  if (at == null) return;
  room.timer = setTimeout(() => {
    game.tick(room.state);
    broadcast(room);
  }, Math.max(0, at - Date.now()));
}

function broadcast(room) {
  const game = GAMES[room.gameId];
  if (room.state && game.presence) game.presence(room.state, room.players.filter(p => p.sockets.size > 0).map(p => p.id));
  schedule(room);
  for (const p of room.players) {
    for (const sid of p.sockets) io.to(sid).emit('room', publicRoom(room, p.id));
  }
}

function cleanName(name) {
  const n = String(name || '').trim().slice(0, 20);
  if (!n) throw new Error('Enter a name');
  return n;
}

io.on('connection', socket => {
  let current = null; // { room, player }

  const attach = (room, player) => {
    if (current) current.player.sockets.delete(socket.id);
    current = { room, player };
    player.sockets.add(socket.id);
    broadcast(room);
  };

  const handle = (fn) => (payload, ack = () => {}) => {
    try { ack({ ok: true, ...(fn(payload || {}) || {}) }); }
    catch (e) { ack({ ok: false, error: e.message }); }
  };

  // A solo room starts at once with just its host, so nobody can join it.
  socket.on('create', handle(({ name, gameId, solo, seen }) => {
    const game = GAMES[gameId];
    if (!game) throw new Error('Unknown game');
    if (solo && !game.solo) throw new Error(`Need at least ${game.minPlayers} players`);
    const player = { id: crypto.randomUUID(), name: solo ? 'You' : cleanName(name), sockets: new Set() };
    const room = { code: newCode(), gameId, hostId: player.id, players: [player], state: null, memory: new Memory(), touched: Date.now() };
    if (game.remembers) room.memory.add(seen);
    if (solo) {
      room.state = game.createGame([{ id: player.id, name: player.name }], undefined, game.remembers ? room.memory : undefined);
      game.act(room.state, player.id, { type: 'deal' });
    }
    rooms.set(room.code, room);
    attach(room, player);
    return { code: room.code, token: player.id };
  }));

  socket.on('join', handle(({ code, name, token, seen }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    room.touched = Date.now();
    let player = token && room.players.find(p => p.id === token);
    if (!player) {
      if (room.state) throw new Error('Game already started');
      if (room.players.length >= GAMES[room.gameId].maxPlayers) throw new Error('Room is full');
      player = { id: crypto.randomUUID(), name: cleanName(name), sockets: new Set() };
      room.players.push(player);
      if (GAMES[room.gameId].remembers) room.memory.add(seen);
    }
    attach(room, player);
    return { code: room.code, token: player.id };
  }));

  socket.on('start', handle((options) => {
    if (!current) throw new Error('Not in a room');
    const { room, player } = current;
    const game = GAMES[room.gameId];
    if (player.id !== room.hostId) throw new Error('Only the host can start');
    if (room.players.length < (game.solo ? 1 : game.minPlayers)) throw new Error(`Need at least ${game.minPlayers} players`);
    room.state = game.createGame(room.players.map(p => ({ id: p.id, name: p.name })), options, game.remembers ? room.memory : undefined);
    game.act(room.state, player.id, { type: 'deal' });
    broadcast(room);
  }));

  socket.on('action', handle((action) => {
    if (!current || !current.room.state) throw new Error('No game in progress');
    const { room, player } = current;
    room.touched = Date.now();
    GAMES[room.gameId].act(room.state, player.id, action);
    broadcast(room);
  }));

  socket.on('live', handle((message) => {
    if (!current || !current.room.state) throw new Error('No game in progress');
    const { room, player } = current;
    const game = GAMES[room.gameId];
    if (!game.live) throw new Error('Unknown action');
    const { reply, relay } = game.live(room.state, player.id, message);
    if (relay) {
      room.touched = Date.now();
      for (const p of room.players) for (const sid of p.sockets) if (sid !== socket.id) io.to(sid).emit('live', relay);
    }
    return reply;
  }));

  socket.on('rematch', handle(() => {
    if (!current) throw new Error('Not in a room');
    const { room, player } = current;
    if (player.id !== room.hostId) throw new Error('Only the host can restart');
    room.state = null;
    broadcast(room);
  }));

  socket.on('disconnect', () => {
    if (!current) return;
    current.player.sockets.delete(socket.id);
    broadcast(current.room);
  });
});

// Drop rooms nobody has touched in 24 hours.
setInterval(() => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [code, room] of rooms) {
    if (room.touched < cutoff && room.players.every(p => p.sockets.size === 0)) rooms.delete(code);
  }
}, 60 * 60 * 1000).unref();

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`gamesforus listening on http://localhost:${PORT}`));
