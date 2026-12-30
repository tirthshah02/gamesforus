// Fridge Art: one player draws a word, the others race to guess it from the
// drawing. Every picture ends up on the fridge at the end.
// Pure game logic. The server calls tick() when deadline() comes round, and
// live() for pen strokes, which skip the usual whole-room update.

const fs = require('fs');
const path = require('path');
const { Memory } = require('../memory');

const WORDS = fs.readFileSync(path.join(__dirname, '..', 'content', 'fridge.txt'), 'utf8')
  .split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));

const CHOOSE_MS = 15000;
const REVEAL_MS = 7000;
const GOT_IT_MS = 2000; // everyone guessed it: a glance at the score, then on
const ROUNDS = [1, 2, 3, 5];
const SECONDS = [60, 80, 120];
const WORD_MAX = 24;
const OWN_MAX = 200;   // words a host can add
const FEED_MAX = 60;
// The paper is 1200 x 900. Colours and pen sizes are numbers the page looks up.
const PAPER = { w: 1200, h: 900, colours: 15, sizes: 4 };
const INK_MAX = 40000; // numbers kept per drawing, so nobody can fill the memory

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const plain = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const isLetter = c => /[\p{L}\p{N}]/u.test(c);
const squash = s => [...plain(s)].filter(isLetter).join('');

// How many single-letter slips apart two words are (swapping neighbours is one).
function slips(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

function check(guess, word) {
  const g = squash(guess), w = squash(word);
  if (g === w) return 'right';
  // "is it a cat": don't show the answer to everyone else.
  const words = s => ` ${plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
  if (words(guess).includes(words(word)) || (w.length > 3 && g.includes(w))) return 'inside';
  const n = slips(g, w);
  if ((w.length > 3 && n === 1) || (w.length > 7 && n === 2)) return 'close';
  return 'wrong';
}

function cleanWords(text) {
  const seen = new Set();
  return String(text || '').slice(0, 8000).split(/[\n,]/)
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(s => {
      const k = squash(s);
      if (!k || s.length > WORD_MAX || seen.has(k)) return false;
      return seen.add(k);
    })
    .slice(0, OWN_MAX);
}

function createGame(players, options, memory = new Memory()) {
  const o = options || {};
  const own = cleanWords(o.words);
  return {
    players: players.map(p => ({ id: p.id, name: p.name, score: 0 })),
    online: new Set(players.map(p => p.id)),
    rounds: ROUNDS.includes(o.rounds) ? o.rounds : 3,
    seconds: SECONDS.includes(o.seconds) ? o.seconds : 80,
    own,
    ownDeck: [],
    memory, // words anyone here has already drawn or guessed
    deck: [],
    phase: 'ready', // ready → choose → draw → reveal → choose … → done
    turnNo: -1,
    turn: null,
    endsAt: null,
    feed: [],
    said: 0,
    pictures: [],
  };
}

function begin(game) {
  if (game.phase !== 'ready') return game;
  for (const p of game.players) p.score = 0;
  Object.assign(game, { turnNo: -1, feed: [], pictures: [], ownDeck: shuffle([...game.own]) });
  nextTurn(game);
  return game;
}

function draw(game) {
  if (!game.deck.length) game.deck = game.memory.deck(WORDS);
  return game.deck.pop();
}

function options(game) {
  // The host's own words come up first, two at a time, next to one of ours.
  const list = game.ownDeck.splice(0, 2);
  while (list.length < 3) {
    const w = draw(game);
    if (!list.some(x => squash(x) === squash(w))) list.push(w);
  }
  return shuffle(list);
}

function nextTurn(game) {
  game.turnNo++;
  if (game.turnNo >= game.rounds * game.players.length) {
    game.phase = 'done';
    game.turn = null;
    game.endsAt = null;
    return;
  }
  game.turn = {
    drawer: game.players[game.turnNo % game.players.length].id,
    options: options(game),
    word: null,
    startedAt: null,
    hints: [],   // [{ at: time, i: letter }] still to come
    shown: [],   // letters already given away
    got: {},     // player → points
    ops: [],
    ink: 0,
  };
  game.phase = 'choose';
  game.endsAt = Date.now() + CHOOSE_MS;
}

function say(game, line) {
  game.feed.push({ n: ++game.said, ...line });
  if (game.feed.length > FEED_MAX) game.feed.shift();
}

function choose(game, i, now = Date.now()) {
  const t = game.turn;
  t.word = t.options[i];
  // Unused words of the host's go back in the pile.
  game.ownDeck.push(...t.options.filter(w => w !== t.word && game.own.includes(w)));
  const letters = [...t.word].map((c, n) => isLetter(c) ? n : -1).filter(n => n >= 0);
  const count = Math.min(4, Math.floor(letters.length / 3));
  const ms = game.seconds * 1000;
  t.hints = shuffle(letters).slice(0, count).map((n, k) => ({ i: n, at: now + ms * (0.4 + 0.45 * k / count) }));
  t.startedAt = now;
  game.phase = 'draw';
  game.endsAt = now + ms;
}

function pick(game, playerId, i) {
  if (game.phase !== 'choose') return game; // the clock picked first
  if (playerId !== game.turn.drawer) throw new Error('It is not your turn to draw');
  if (!Number.isInteger(i) || !game.turn.options[i]) throw new Error('Pick one of the words');
  choose(game, i);
  return game;
}

function guess(game, playerId, text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!s || game.phase === 'done') return game;
  const t = game.turn;
  if (game.phase !== 'draw') { say(game, { by: playerId, text: s }); return game; }
  if (playerId === t.drawer) throw new Error('No writing while you draw');
  // People who know the word chat among themselves.
  if (playerId in t.got) { say(game, { by: playerId, text: s, only: 'knows' }); return game; }

  const result = check(s, t.word);
  if (result === 'right') {
    const left = Math.max(0, game.endsAt - Date.now()) / (game.seconds * 1000);
    t.got[playerId] = 20 + Math.round(80 * left);
    say(game, { by: playerId, kind: 'got' });
    if (game.players.every(p => p.id === t.drawer || p.id in t.got || !game.online.has(p.id))) reveal(game, GOT_IT_MS);
  } else if (result === 'inside') {
    say(game, { by: playerId, text: s, only: playerId, kind: 'inside' });
  } else {
    say(game, { by: playerId, text: s });
    if (result === 'close') say(game, { by: playerId, text: s, only: playerId, kind: 'close' });
  }
  return game;
}

function reveal(game, ms = REVEAL_MS) {
  const t = game.turn;
  const guessers = game.players.length - 1;
  const total = Object.values(t.got).reduce((a, b) => a + b, 0);
  // The artist earns the average of what the guessers earned. With two
  // players that makes the scores equal, so the page shows one shared score.
  t.drawerPoints = Math.round(total / guessers);
  for (const p of game.players) p.score += p.id === t.drawer ? t.drawerPoints : t.got[p.id] || 0;
  if (t.ops.length) game.pictures.push({ word: t.word, by: t.drawer, got: Object.keys(t.got).length, ops: t.ops });
  if (!game.own.includes(t.word)) game.memory.mark(t.word);
  say(game, { kind: 'word', text: t.word });
  game.phase = 'reveal';
  game.endsAt = Date.now() + ms;
}

// Only when the artist has dropped off, so nobody sits through an empty page.
function skip(game) {
  if (game.phase !== 'choose' && game.phase !== 'draw') return game;
  if (game.online.has(game.turn.drawer)) throw new Error('They are still here');
  nextTurn(game);
  return game;
}

function restart(game) {
  if (game.phase !== 'done') return game;
  game.phase = 'ready';
  game.players.push(game.players.shift()); // someone else draws first
  return begin(game);
}

// --- the clock --------------------------------------------------------------
function deadline(game) {
  if (game.phase === 'draw' && game.turn.hints.length) return Math.min(game.turn.hints[0].at, game.endsAt);
  return game.endsAt;
}

function tick(game, now = Date.now()) {
  const t = game.turn;
  if (game.phase === 'draw') while (t.hints.length && t.hints[0].at <= now) t.shown.push(t.hints.shift().i);
  if (game.endsAt == null || now < game.endsAt) return;
  if (game.phase === 'choose') choose(game, Math.floor(Math.random() * t.options.length), now);
  else if (game.phase === 'draw') reveal(game);
  else if (game.phase === 'reveal') nextTurn(game);
}

// --- the pen ----------------------------------------------------------------
function points(p) {
  if (!Array.isArray(p) || !p.length || p.length % 2 || p.length > 1000 || !p.every(Number.isFinite)) return null;
  return p.map((n, i) => Math.round(Math.min(i % 2 ? PAPER.h : PAPER.w, Math.max(0, n))));
}
const within = (n, max) => Number.isInteger(n) && n >= 0 && n < max;

// Returns { reply } for the sender and { relay } for everyone else.
function live(game, playerId, m) {
  if (m.t === 'gallery') return { reply: { pictures: game.phase === 'done' ? game.pictures : [] } };
  const t = game.turn;
  if (m.t === 'sync') return { reply: { turn: game.turnNo, ops: t ? t.ops : [] } };
  // A last stroke can arrive just after time runs out: ignore it quietly.
  if (game.phase !== 'draw' || playerId !== t.drawer || m.turn !== game.turnNo) return {};
  const last = t.ops[t.ops.length - 1];
  let out = null;
  if (m.t === 'line' || m.t === 'more') {
    const p = points(m.p);
    if (!p || t.ink + p.length > INK_MAX) return {};
    if (m.t === 'line') {
      if (!within(m.c, PAPER.colours) || !within(m.w, PAPER.sizes)) return {};
      out = { t: 'line', c: m.c, w: m.w, p };
      t.ops.push({ k: 'line', c: m.c, w: m.w, p: [...p] });
    } else {
      if (!last || last.k !== 'line') return {};
      out = { t: 'more', p };
      last.p.push(...p);
    }
    t.ink += p.length;
  } else if (m.t === 'fill') {
    const p = points([m.x, m.y]);
    if (!p || !within(m.c, PAPER.colours) || t.ink + 20 > INK_MAX) return {};
    out = { t: 'fill', c: m.c, x: p[0], y: p[1] };
    t.ops.push({ k: 'fill', c: m.c, x: p[0], y: p[1] });
    t.ink += 20;
  } else if (m.t === 'clear') {
    if (!last || last.k === 'clear') return {};
    out = { t: 'clear' };
    t.ops.push({ k: 'clear' });
  } else if (m.t === 'undo') {
    if (!last) return {};
    out = { t: 'undo' };
    t.ops.pop();
  } else return {};
  return { relay: { turn: game.turnNo, ...out } };
}

function viewFor(game, playerId) {
  const t = game.turn;
  const open = game.phase === 'reveal';
  const knows = !!t && (open || playerId === t.drawer || playerId in t.got);
  return {
    phase: game.phase,
    players: game.players.map(p => ({ ...p })),
    rounds: game.rounds,
    seconds: game.seconds,
    round: Math.min(game.rounds, Math.floor(Math.max(0, game.turnNo) / game.players.length) + 1),
    turns: game.rounds * game.players.length,
    turnNo: game.turnNo,
    // Time left rather than a time of day: phone clocks disagree.
    left: game.endsAt == null ? null : Math.max(0, game.endsAt - Date.now()),
    feed: game.feed.filter(l => !l.only || l.only === playerId || (l.only === 'knows' && knows)),
    turn: t && {
      drawer: t.drawer,
      options: game.phase === 'choose' && playerId === t.drawer ? t.options : null,
      // One entry per character: null for a letter you don't know yet.
      letters: t.word && [...t.word].map((c, i) => knows || !isLetter(c) || t.shown.includes(i) ? c : null),
      knows: knows && !!t.word,
      got: Object.keys(t.got),
      points: open ? { ...t.got, [t.drawer]: t.drawerPoints } : null,
    },
  };
}

module.exports = {
  id: 'fridge',
  name: 'Fridge Art',
  minPlayers: 2,
  maxPlayers: 10,
  remembers: true,
  WORDS,
  WORD_MAX,
  squash,
  check,
  createGame,
  viewFor,
  deadline,
  tick,
  live,
  presence(game, ids) { game.online = new Set(ids); },
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return begin(game);
      case 'pick': return pick(game, playerId, action.i);
      case 'guess': return guess(game, playerId, action.text);
      case 'skip': return skip(game);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
