// Colour Recall: everyone sees the same colour for a few seconds, then it hides.
// Each player rebuilds it from memory with hue / saturation / lightness sliders.
// Guesses stay hidden until everyone has locked in; closer = more points.
// Pure game logic. The target is only in the view while it is on show.

const { nearestNames } = require('./colour-names');

const ROUNDS = 5;
const SHOW_MS = 5000;
const EARLY_OK_MS = 500; // clocks and networks wobble; allow a lock-in this close to the hide

const clock = { now: () => Date.now() };

// --- colour maths ---------------------------------------------------------

function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map(x => Math.round(x * 255));
}

const hex = rgb => '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

function toLab([r, g, b]) {
  const lin = c => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// How far apart two colours look to the eye (CIE76 ΔE).
function distance(hexA, hexB) {
  const a = toLab(fromHex(hexA)), b = toLab(fromHex(hexB));
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// 100 = exact. About 75 for a near miss, under 30 for the wrong colour.
function score(hexGuess, hexTarget) {
  return Math.round(100 * Math.exp(-distance(hexGuess, hexTarget) / 35));
}

// Any colour at random, but never a lookalike of one already used this game.
// If chance keeps landing close, take the most different one it found.
const MIN_APART = 40; // ΔE
function randomTarget(used = []) {
  const r = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  let best = null, bestGap = -1;
  for (let i = 0; i < 200; i++) {
    const c = hex(hslToRgb(r(0, 359), r(30, 95), r(25, 80)));
    const gap = Math.min(Infinity, ...used.map(u => distance(c, u)));
    if (gap >= MIN_APART) return c;
    if (gap > bestGap) { best = c; bestGap = gap; }
  }
  return best;
}

// --- game -----------------------------------------------------------------

function createGame(players) {
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    rounds: [],
    phase: 'ready', // ready → live → reveal → live … → done
    target: null,
    showUntil: 0,
    pending: {},
  };
}

function go(game) {
  if (game.phase !== 'ready' && game.phase !== 'reveal') return game; // someone already pressed it
  game.target = randomTarget(game.rounds.map(r => r.target));
  game.showUntil = clock.now() + SHOW_MS;
  game.pending = {};
  game.phase = 'live';
  return game;
}

function cleanHsl({ h, s, l } = {}) {
  const ok = (v, max) => Number.isFinite(v) && v >= 0 && v <= max;
  h = Math.round(Number(h)); s = Math.round(Number(s)); l = Math.round(Number(l));
  if (!ok(h, 360) || !ok(s, 100) || !ok(l, 100)) throw new Error('That is not a colour');
  return { h: h % 360, s, l };
}

function guess(game, playerId, hsl) {
  if (game.phase !== 'live') throw new Error('No colour to guess right now');
  if (!game.players.some(p => p.id === playerId)) throw new Error('You are not in this game');
  if (clock.now() < game.showUntil - EARLY_OK_MS) throw new Error('Wait until the colour hides');
  const { h, s, l } = cleanHsl(hsl);
  game.pending[playerId] = { h, s, l, hex: hex(hslToRgb(h, s, l)) };

  if (game.players.every(p => game.pending[p.id])) {
    const guesses = {}, scores = {};
    for (const p of game.players) {
      guesses[p.id] = game.pending[p.id].hex;
      scores[p.id] = score(guesses[p.id], game.target);
    }
    // Names go out only with the finished round, so they can't give the colour away.
    const names = nearestNames([game.target, ...Object.values(guesses)], toLab, fromHex);
    game.rounds.push({ target: game.target, guesses, scores, names });
    game.pending = {};
    game.target = null;
    game.phase = game.rounds.length >= ROUNDS ? 'done' : 'reveal';
  }
  return game;
}

function unguess(game, playerId) {
  if (game.phase === 'live') delete game.pending[playerId];
  return game;
}

function restart(game) {
  Object.assign(game, createGame(game.players));
  return game;
}

function totals(game) {
  const t = Object.fromEntries(game.players.map(p => [p.id, 0]));
  for (const r of game.rounds) for (const id in r.scores) t[id] += r.scores[id];
  return t;
}

function viewFor(game, playerId) {
  const now = clock.now();
  const showing = game.phase === 'live' && now < game.showUntil;
  const mine = game.pending[playerId];
  return {
    players: game.players,
    rounds: game.rounds,
    total: ROUNDS,
    roundNo: game.rounds.length + (game.phase === 'live' ? 1 : 0),
    phase: game.phase === 'live' ? (showing ? 'show' : 'guess') : game.phase,
    target: showing ? game.target : null,
    showLeft: showing ? game.showUntil - now : 0,
    showMs: SHOW_MS,
    myGuess: mine ? { h: mine.h, s: mine.s, l: mine.l } : null,
    ready: game.players.filter(p => game.pending[p.id]).map(p => p.id),
    totals: totals(game),
  };
}

module.exports = {
  id: 'colour',
  name: 'Colour Recall',
  minPlayers: 2,
  solo: true, // the lobby also offers "Play by yourself"
  maxPlayers: 8,
  ROUNDS,
  SHOW_MS,
  clock,
  hslToRgb,
  hex,
  distance,
  score,
  randomTarget,
  MIN_APART,
  createGame,
  go,
  guess,
  unguess,
  restart,
  viewFor,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return game; // sent on start; the first colour waits for a "go"
      case 'go': return go(game);
      case 'guess': return guess(game, playerId, action);
      case 'unguess': return unguess(game, playerId);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
