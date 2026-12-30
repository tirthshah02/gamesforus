// Tile for Tile: everyone sees the same wall of tiles for a few seconds, then
// the tiles fall off. Each player puts them back from memory: right place,
// right symbol, right colour. Walls stay hidden until everyone has locked in.
// Pure game logic. The pattern is only in the view while it is on show.

// Five walls, each harder than the last.
const LEVELS = [
  { size: 3, tiles: 4, shapes: 3, colours: 3, showMs: 5000 },
  { size: 3, tiles: 6, shapes: 4, colours: 4, showMs: 6000 },
  { size: 4, tiles: 7, shapes: 4, colours: 4, showMs: 7000 },
  { size: 4, tiles: 9, shapes: 5, colours: 5, showMs: 8000 },
  { size: 5, tiles: 11, shapes: 5, colours: 5, showMs: 10000 },
];
const KINDS = 5;          // 5 symbols and 5 colours; a tile is the number symbol * KINDS + colour
const LEAD_MS = 1800;     // "get ready" before the pattern shows, whoever pressed the button
const EARLY_OK_MS = 500;  // clocks and networks wobble; allow a lock-in this close to the hide

const clock = { now: () => Date.now() };

const shapeOf = t => Math.floor(t / KINDS);
const colourOf = t => t % KINDS;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeWall({ size, tiles, shapes, colours, showMs }) {
  const pick = n => shuffle([...Array(KINDS).keys()]).slice(0, n).sort((a, b) => a - b);
  const useShapes = pick(shapes), useColours = pick(colours);
  const any = list => list[Math.floor(Math.random() * list.length)];
  const target = Array(size * size).fill(null);
  for (const i of shuffle(target.keys()).slice(0, tiles)) target[i] = any(useShapes) * KINDS + any(useColours);
  return { size, count: tiles, shapes: useShapes, colours: useColours, showMs, target };
}

// Each tile is worth one point for its symbol and one for its colour, in the
// right place. The score is the share of those points, out of 100.
function score(guess, target) {
  let got = 0, all = 0;
  target.forEach((t, i) => {
    if (t === null) return;
    all += 2;
    if (guess[i] === null) return;
    got += (shapeOf(guess[i]) === shapeOf(t)) + (colourOf(guess[i]) === colourOf(t));
  });
  return Math.round(100 * got / all);
}

function createGame(players) {
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    rounds: [],
    phase: 'ready', // ready → live → reveal → live … → done
    wall: null,
    showUntil: 0,
    pending: {},
  };
}

function go(game) {
  if (game.phase !== 'ready' && game.phase !== 'reveal') return game; // someone already pressed it
  game.wall = makeWall(LEVELS[game.rounds.length]);
  game.showUntil = clock.now() + LEAD_MS + game.wall.showMs;
  game.pending = {};
  game.phase = 'live';
  return game;
}

function cleanCells(cells, wall) {
  const ok = Array.isArray(cells) && cells.length === wall.target.length &&
    cells.every(c => c === null || (Number.isInteger(c) && c >= 0 && c < KINDS * KINDS));
  if (!ok) throw new Error('That is not a wall');
  if (cells.filter(c => c !== null).length > wall.count) throw new Error(`Only ${wall.count} tiles on this wall`);
  return [...cells];
}

function guess(game, playerId, cells) {
  if (game.phase !== 'live') throw new Error('No wall to fill right now');
  if (!game.players.some(p => p.id === playerId)) throw new Error('You are not in this game');
  if (clock.now() < game.showUntil - EARLY_OK_MS) throw new Error('Wait until the tiles fall');
  game.pending[playerId] = cleanCells(cells, game.wall);

  if (game.players.every(p => game.pending[p.id])) {
    const { size, count, target } = game.wall;
    const scores = {};
    for (const p of game.players) scores[p.id] = score(game.pending[p.id], target);
    game.rounds.push({ size, count, target, guesses: game.pending, scores });
    game.pending = {};
    game.wall = null;
    game.phase = game.rounds.length >= LEVELS.length ? 'done' : 'reveal';
  }
  return game;
}

function unguess(game, playerId) {
  if (game.phase === 'live') delete game.pending[playerId];
  return game;
}

function restart(game) {
  if (game.phase === 'done') Object.assign(game, createGame(game.players));
  return game;
}

function totals(game) {
  const t = Object.fromEntries(game.players.map(p => [p.id, 0]));
  for (const r of game.rounds) for (const id in r.scores) t[id] += r.scores[id];
  return t;
}

function viewFor(game, playerId) {
  const now = clock.now();
  const live = game.phase === 'live';
  const showing = live && now < game.showUntil;
  const next = LEVELS[game.rounds.length];
  let wall = null;
  if (live) {
    const { target, ...rest } = game.wall;
    wall = { ...rest, target: showing ? target : null };
  }
  return {
    players: game.players,
    rounds: game.rounds,
    total: LEVELS.length,
    roundNo: game.rounds.length + (live ? 1 : 0),
    phase: live ? (showing ? 'show' : 'guess') : game.phase,
    wall,
    next: !live && next ? { size: next.size, count: next.tiles, showMs: next.showMs } : null,
    showLeft: showing ? game.showUntil - now : 0, // includes the lead-in
    myGuess: game.pending[playerId] || null,
    ready: game.players.filter(p => game.pending[p.id]).map(p => p.id),
    totals: totals(game),
  };
}

module.exports = {
  id: 'tiles',
  name: 'Tile for Tile',
  minPlayers: 2,
  solo: true, // the lobby also offers "Play by yourself"
  maxPlayers: 8,
  LEVELS,
  LEAD_MS,
  clock,
  makeWall,
  score,
  createGame,
  go,
  guess,
  unguess,
  restart,
  viewFor,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return game; // sent on start; the first wall waits for a "go"
      case 'go': return go(game);
      case 'guess': return guess(game, playerId, action.cells);
      case 'unguess': return unguess(game, playerId);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
