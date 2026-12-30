// Taboo: one player describes a word without using it or five banned words, the
// other guesses. Two players, one shared score, and they swap every round.
// Pure game logic. The server calls tick() when deadline() comes round. The
// word is never in the guesser's view until its card is finished.

const { broken, check, learn } = require('./taboo-words');
const { Memory } = require('../memory');

const CARDS = require('../content/taboo.json');
for (const c of CARDS) { learn(c.word); c.banned.forEach(learn); }

const ROUND_MS = 60000;
const LEAD_MS = 3000; // "get ready" before the first card
const ROUNDS = [2, 4, 6, 8];
const SETTLE_MS = 1200; // both players may press "Got it!" for the same card
const HINT_MAX = 80;
const GUESS_MAX = 40;
const CHAT_MAX = 40;

const clock = { now: () => Date.now() };

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createGame(players, options, memory = new Memory()) {
  const o = options || {};
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    mode: o.mode === 'call' ? 'call' : 'type', // hints typed here, or spoken on a call
    rounds: ROUNDS.includes(o.rounds) ? o.rounds : 6,
    phase: 'ready', // ready → lead → play → recap → lead … → done
    round: 0,       // counts from 0
    memory,         // cards anyone here has already had
    deck: [],       // lasts for the whole session, so "Play again" brings new cards
    cardNo: 0,
    card: null,     // { n, word, banned, chat }
    log: [],        // finished cards: { n, round, word, banned, by, how, said }
    endsAt: null,
  };
}

const describer = game => game.players[game.round % game.players.length].id;
const isDescriber = (game, id) => describer(game) === id;

function draw(game) {
  if (!game.deck.length) game.deck = game.memory.deck(CARDS, c => c.word);
  const { word, banned } = game.deck.pop();
  game.card = { n: ++game.cardNo, word, banned: shuffle([...banned]), chat: [], at: clock.now() };
}

function lead(game) {
  game.phase = 'lead';
  game.card = null;
  game.endsAt = clock.now() + LEAD_MS;
  return game;
}

// how: got | skip | pass | buzz | time
function finish(game, how, said = null) {
  const { n, word, banned } = game.card;
  game.memory.mark(word);
  game.log.push({ n, round: game.round, word, banned, by: describer(game), how, said });
  game.card = null;
}

// Running out of time isn't a miss, so it leaves a streak alone.
function streaks(log) {
  let run = 0, best = 0;
  for (const c of log) {
    if (c.how === 'got') best = Math.max(best, ++run);
    else if (c.how !== 'time') run = 0;
  }
  return { run, best };
}

// A message can arrive just after its card has gone. It must not touch the next one.
const live = (game, n) => game.phase === 'play' && game.card.n === n;

function hint(game, playerId, { n, text }) {
  if (!live(game, n)) return game;
  if (!isDescriber(game, playerId)) throw new Error('You’re guessing this round');
  if (game.mode !== 'type') throw new Error('Say it on your call');
  const s = String(text || '').replace(/\s+/g, ' ').trim().slice(0, HINT_MAX);
  if (!s) return game;
  const said = broken(s, game.card);
  if (said) { finish(game, 'buzz', said); draw(game); }
  else chat(game, { kind: 'hint', text: s });
  return game;
}

function chat(game, line) {
  game.card.chat.push(line);
  if (game.card.chat.length > CHAT_MAX) game.card.chat.shift();
}

function guess(game, playerId, { n, text }) {
  if (!live(game, n)) return game;
  if (isDescriber(game, playerId)) throw new Error('You’re describing this round');
  const s = String(text || '').replace(/\s+/g, ' ').trim().slice(0, GUESS_MAX);
  if (!s) return game;
  const result = check(s, game.card.word);
  if (result === 'right') { finish(game, 'got'); draw(game); }
  else chat(game, { kind: 'guess', text: s, close: result === 'close' });
  return game;
}

function skip(game, playerId, { n }) {
  if (!live(game, n)) return game;
  if (!isDescriber(game, playerId)) throw new Error('Only the describer can skip');
  finish(game, 'skip');
  draw(game);
  return game;
}

function pass(game, playerId, { n }) {
  if (!live(game, n)) return game;
  if (isDescriber(game, playerId)) throw new Error('Only the guesser can give up');
  finish(game, 'pass');
  draw(game);
  return game;
}

// On a call the guess is spoken, so either player can say it was right. If they
// both press, the second press mustn't count for the card that just came up.
function correct(game, playerId, { n }) {
  if (game.mode !== 'call') throw new Error('Type the guess');
  if (!live(game, n) || clock.now() - game.card.at < SETTLE_MS) return game;
  finish(game, 'got');
  draw(game);
  return game;
}

function next(game) {
  if (game.phase !== 'recap') return game; // the other player already pressed it
  if (game.round + 1 >= game.rounds) { game.phase = 'done'; return game; }
  game.round++;
  return lead(game);
}

function restart(game) {
  if (game.phase !== 'done') return game;
  game.players.push(game.players.shift()); // the other one describes first
  game.round = 0;
  game.log = [];
  return lead(game);
}

function tick(game) {
  if (game.endsAt == null || clock.now() < game.endsAt) return;
  if (game.phase === 'lead') {
    game.phase = 'play';
    game.endsAt = clock.now() + ROUND_MS;
    draw(game);
  } else if (game.phase === 'play') {
    finish(game, 'time');
    game.phase = 'recap';
    game.endsAt = null;
  }
}

function viewFor(game, playerId) {
  const { run, best } = streaks(game.log);
  const mine = isDescriber(game, playerId);
  const c = game.card;
  const last = game.log[game.log.length - 1];
  return {
    phase: game.phase,
    mode: game.mode,
    round: game.round,
    rounds: game.rounds,
    describer: describer(game),
    // Time left rather than a time of day: phone clocks disagree.
    left: game.endsAt == null ? null : Math.max(0, game.endsAt - clock.now()),
    score: game.log.filter(c => c.how === 'got').length,
    run,
    best,
    card: c && { n: c.n, chat: c.chat, word: mine ? c.word : null, banned: mine ? c.banned : null },
    last: last && last.round === game.round ? last : null,
    log: game.phase === 'done' ? game.log : game.phase === 'recap' ? game.log.filter(c => c.round === game.round) : null,
  };
}

module.exports = {
  id: 'taboo',
  name: 'Taboo',
  minPlayers: 2,
  maxPlayers: 2,
  remembers: true,
  CARDS,
  ROUND_MS,
  LEAD_MS,
  clock,
  createGame,
  viewFor,
  tick,
  deadline: game => game.endsAt,
  act(game, playerId, action) {
    tick(game); // time may be up by a hair
    switch (action.type) {
      case 'deal': return game.phase === 'ready' ? lead(game) : game;
      case 'hint': return hint(game, playerId, action);
      case 'guess': return guess(game, playerId, action);
      case 'skip': return skip(game, playerId, action);
      case 'pass': return pass(game, playerId, action);
      case 'correct': return correct(game, playerId, action);
      case 'next': return next(game);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
