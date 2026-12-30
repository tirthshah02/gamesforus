// Bomb Defusal: one player sees the bomb, the other has the manual.
// Every round has a new bomb and a new manual. Pure game logic. The server calls tick() when deadline() comes round.
// The seed, the answers and the manual stay here: viewFor gives the Defuser the
// bomb without the manual, and the Expert the manual without any word of the bomb.

const crypto = require('crypto');
const MODULES = require('./bomb-modules');

const TYPES = Object.fromEntries(MODULES.map(m => [m.id, m]));
const LEVELS = {
  easy: { name: 'Easy', modules: 3, ms: 5 * 60000 },
  medium: { name: 'Medium', modules: 4, ms: 5 * 60000 },
  hard: { name: 'Hard', modules: 5, ms: 4 * 60000 },
};
const STRIKES = 3;

const BASICS = { id: 'basics', name: 'Basics', sections: [
  { title: 'Your job', blocks: [{ text: 'The Defuser can see the bomb but not this manual. Ask what’s on it, find the rule that fits, and tell them what to do.' }, { text: 'Every module has to be solved before the timer reaches zero. The third strike sets the bomb off, so check before they touch anything.' }, { text: 'The rules in this manual are new every round. Nothing you remember from the last one will help.' }] },
  { title: 'On the casing', blocks: [{ text: 'The serial number has six letters and digits. Rules only use the digits: the first digit is the first one you reach, reading from the left. The last character is always a digit.' }, { text: 'The battery bay holds up to four batteries. It can be empty.' }] },
  { title: 'What the modules look like', blocks: [{ steps: [
    'Wires: a stack of coloured wires, running left to right.',
    'Symbols: four square buttons with strange marks on them.',
    'Keypad: number keys with a four-digit display and a model letter.'] }, { text: 'A bomb can carry more than one of the same kind. Each is solved on its own, in any order.' }] },
] };
const manualFor = books => [BASICS, ...MODULES.map(m => ({ id: m.id, name: m.name, sections: m.manual(books[m.id]) }))];

const clock = { now: () => Date.now(), seed: () => crypto.randomBytes(8).toString('hex') };

// Same seed, same bomb and manual.
function rngFrom(seed) {
  let a = crypto.createHash('sha256').update(seed).digest().readUInt32LE(0);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = n => Math.floor(next() * n);
  return {
    int,
    pick: list => list[int(list.length)],
    shuffle(list) {
      const a = [...list];
      for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
      return a;
    },
  };
}

function makeSerial(rng) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXZ'; // no I, O or Y to mishear or misread
  const middle = rng.shuffle(['L', 'L', 'L', rng.pick(['L', 'D']), 'D']);
  return [...middle, 'D'].map(k => (k === 'D' ? String(rng.int(10)) : rng.pick(letters))).join('');
}

function makeBomb(seed, level) {
  const rng = rngFrom(seed), n = LEVELS[level].modules;
  const bomb = { serial: makeSerial(rng), batteries: rng.int(5), modules: n, strikes: 0 };
  const books = Object.fromEntries(MODULES.map(m => [m.id, m.rules(rngFrom(`${seed}:rules:${m.id}`))]));
  // One of each kind first, then repeats.
  const kinds = rng.shuffle(MODULES.map(m => m.id)).slice(0, n);
  while (kinds.length < n) kinds.push(rng.pick(MODULES).id);
  const modules = [];
  rng.shuffle(kinds).forEach((type, i) => {
    const siblings = modules.filter(m => m.type === type).map(m => m.state);
    modules.push({ type, state: TYPES[type].generate(rngFrom(`${seed}:${i}`), bomb, siblings, books[type]), solvedAt: null, strikes: 0 });
  });
  return { bomb, modules, books };
}

function createGame(players) {
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    phase: 'ready', // ready → live → over → ready, with the roles swapped
    round: 1,
    level: 'easy',
    live: null,
    result: null,
  };
}

const defuserOf = game => game.players[(game.round - 1) % game.players.length].id;

function go(game) {
  if (game.phase !== 'ready') return game; // the other player may already have pressed it
  const seed = clock.seed(), now = clock.now();
  game.live = { seed, ...makeBomb(seed, game.level), startAt: now, endsAt: now + LEVELS[game.level].ms };
  game.phase = 'live';
  return game;
}

function finish(game, reason, at) {
  const { startAt, endsAt, modules, bomb } = game.live;
  let before = startAt;
  const solved = modules.filter(m => m.solvedAt != null).sort((a, b) => a.solvedAt - b.solvedAt);
  const row = (m, took) => ({ name: TYPES[m.type].name, took, strikes: m.strikes });
  game.result = {
    won: reason === 'solved', reason, level: game.level, defuser: defuserOf(game),
    id: `${bomb.serial}-${startAt}`,
    left: Math.max(0, endsAt - at), used: at - startAt, strikes: bomb.strikes,
    // In the order they were solved. Each one's time runs from the solve before it.
    modules: [
      ...solved.map(m => { const took = m.solvedAt - before; before = m.solvedAt; return row(m, took); }),
      ...modules.filter(m => m.solvedAt == null).map(m => row(m, null)),
    ],
  };
  game.live = null;
  game.phase = 'over';
  return game;
}

function press(game, playerId, { module: i, input }) {
  if (game.phase !== 'live') throw new Error('This round is over');
  if (playerId !== defuserOf(game)) throw new Error('Only the Defuser can touch the bomb');
  const { bomb, modules, books, endsAt } = game.live, now = clock.now();
  if (now >= endsAt) return finish(game, 'time', endsAt);
  const m = Number.isInteger(i) ? modules[i] : null;
  if (!m) throw new Error('No such module');
  if (m.solvedAt != null) return game;
  const outcome = TYPES[m.type].press(m.state, input, bomb, books[m.type]);
  if (outcome === 'strike') {
    m.strikes++;
    if (++bomb.strikes >= STRIKES) return finish(game, 'strikes', now);
  } else if (outcome === 'solved') {
    m.solvedAt = now;
    if (modules.every(x => x.solvedAt != null)) return finish(game, 'solved', now);
  }
  return game;
}

const deadline = game => (game.phase === 'live' ? game.live.endsAt : null);
function tick(game) {
  if (game.phase === 'live' && clock.now() >= game.live.endsAt) finish(game, 'time', game.live.endsAt);
  return game;
}

function viewFor(game, playerId) {
  const { live } = game, defusing = playerId === defuserOf(game);
  return {
    phase: game.phase,
    round: game.round,
    level: game.level,
    levels: Object.entries(LEVELS).map(([id, l]) => ({ id, ...l })),
    maxStrikes: STRIKES,
    role: defusing ? 'defuser' : 'expert',
    bomb: live && defusing ? {
      serial: live.bomb.serial, batteries: live.bomb.batteries, strikes: live.bomb.strikes,
      endsIn: live.endsAt - clock.now(),
      modules: live.modules.map(m => ({ type: m.type, name: TYPES[m.type].name, solved: m.solvedAt != null, strikes: m.strikes, view: TYPES[m.type].view(m.state) })),
    } : null,
    manual: live && !defusing ? manualFor(live.books) : null,
    result: game.phase === 'over' ? game.result : null,
  };
}

module.exports = {
  id: 'bomb',
  name: 'Bomb Defusal',
  minPlayers: 2,
  maxPlayers: 2,
  LEVELS, manualFor, TYPES, clock, rngFrom, makeBomb, createGame, viewFor, deadline, tick,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return game; // sent on start; the timer waits for a "go"
      case 'level':
        if (game.phase !== 'ready') throw new Error('You can change this after the round');
        if (!Object.hasOwn(LEVELS, action.level)) throw new Error('Unknown difficulty');
        game.level = action.level;
        return game;
      case 'go': return go(game);
      case 'press': return press(game, playerId, action);
      case 'next':
        if (game.phase === 'over') { game.round++; game.phase = 'ready'; game.result = null; }
        return game;
      default: throw new Error('Unknown action');
    }
  },
};
