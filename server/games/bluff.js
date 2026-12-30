// Bluff, with two decks shuffled together.
// Pure game logic. The server keeps every hand and the pile; viewFor only shows a
// player their own cards, plus the ones turned over when someone calls bluff.

const crypto = require('crypto');

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const DECKS = 2;
const MOST = 4 * DECKS; // as many of a rank as there are
const MAX_PLAYERS = 8;
const TWO_HAND = 26; // with two players some cards stay out, or each would know the other's hand
const REVEAL_MS = 4200; // how long called cards stay face up

const rankOf = c => c.slice(0, -1);

function createGame(players) {
  return {
    players: players.map(p => ({ id: p.id, name: p.name, wins: 0 })),
    online: players.map(p => p.id),
    first: null, // who starts the game, moving round each time
    gameNo: 0,
    playNo: 0, // goes up with every play, so a late call can't land on the wrong one
    phase: null, // play, reveal or over
    hands: {},
    aside: 0,
    turn: null,
    rank: null, // what this round's cards are all said to be
    plays: [], // this round's plays: { id, cards }
    passed: [], // since the last play
    news: null, // how the last round ended
    fresh: {}, // cards each player has just picked up
    reveal: null,
    nextAt: null,
    winner: null,
  };
}

const seat = (game, id) => game.players.find(p => p.id === id);
const after = (game, id) => game.players[(game.players.findIndex(p => p.id === id) + 1) % game.players.length].id;
const pileOf = game => game.plays.flatMap(p => p.cards);

function deal(game, rng = crypto.randomInt) {
  if (game.phase && game.phase !== 'over') throw new Error('This game isn’t finished');
  const deck = [];
  for (let d = 0; d < DECKS; d++) for (const s of 'SHDC') for (const r of RANKS) deck.push(r + s);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const n = game.players.length;
  const used = n === 2 ? TWO_HAND * 2 : deck.length;
  game.first = game.first ? after(game, game.first) : game.players[rng(n)].id;
  const start = game.players.findIndex(p => p.id === game.first);
  game.hands = Object.fromEntries(game.players.map(p => [p.id, []]));
  for (let i = 0; i < used; i++) game.hands[game.players[(start + i) % n].id].push(deck[i]);
  Object.assign(game, { gameNo: game.gameNo + 1, aside: deck.length - used, phase: 'play', news: null, fresh: {}, reveal: null, winner: null });
  open(game, game.first);
}

// Start a round with an empty pile.
function open(game, id) {
  Object.assign(game, { rank: null, plays: [], passed: [] });
  game.turn = id;
}

function win(game, id) {
  Object.assign(game, { phase: 'over', winner: id, turn: null, nextAt: null });
  seat(game, id).wins += 1;
}

function play(game, id, cards, rank) {
  const last = game.plays.at(-1);
  if (last && !game.hands[last.id].length) throw new Error('Those are their last cards: call bluff or let them win');
  if (!Array.isArray(cards) || !cards.length) throw new Error('Pick some cards first');
  if (cards.length > MOST) throw new Error(`There are only ${MOST} of each card, so ${MOST} is the most you can put down`);
  if (!game.rank && !RANKS.includes(rank)) throw new Error('Say what the cards are');
  const left = [...game.hands[id]];
  for (const c of cards) {
    const i = left.indexOf(c);
    if (i < 0) throw new Error('You don’t have those cards');
    left.splice(i, 1);
  }
  game.hands[id] = left;
  game.rank = game.rank || rank;
  game.plays.push({ id, cards: [...cards] });
  game.playNo += 1;
  game.passed = [];
  delete game.fresh[id];
  game.turn = after(game, id);
}

function pass(game, id) {
  if (!game.rank) throw new Error('You’re starting, so put something down');
  game.passed.push(id);
  if (game.passed.length < game.players.length - 1) { game.turn = after(game, id); return; }
  // Nobody doubted it: the pile is out of the game and the last to play starts again.
  const last = game.plays.at(-1).id;
  game.news = { type: 'cleared', id: last, count: pileOf(game).length };
  if (!game.hands[last].length) return win(game, last);
  open(game, last);
}

function call(game, id, playNo) {
  const last = game.plays.at(-1);
  if (game.phase !== 'play' || !last || (playNo !== undefined && playNo !== game.playNo)) throw new Error('Too late to call that one');
  if (last.id === id) throw new Error('Those are your own cards');
  const honest = last.cards.every(c => rankOf(c) === game.rank);
  const loser = honest ? id : last.id;
  game.reveal = { by: id, on: last.id, cards: last.cards, rank: game.rank, honest, loser, count: pileOf(game).length };
  game.phase = 'reveal';
  game.turn = null;
  game.nextAt = Date.now() + REVEAL_MS;
}

// The loser takes the pile and whoever was right starts.
function collect(game) {
  const { by, on, honest, loser, count } = game.reveal, cards = pileOf(game);
  game.hands[loser].push(...cards);
  game.fresh[loser] = cards;
  game.news = { type: 'called', by, on, honest, loser, count };
  game.reveal = null;
  game.nextAt = null;
  game.phase = 'play';
  if (!game.hands[on].length) return win(game, on);
  open(game, honest ? on : by);
}

function act(game, playerId, action, rng) {
  if (!seat(game, playerId)) throw new Error('You’re not in this game');
  const myTurn = () => { if (game.phase !== 'play' || game.turn !== playerId) throw new Error('It’s not your turn'); };
  switch (action.type) {
    case 'deal': deal(game, rng); break;
    case 'play': myTurn(); play(game, playerId, action.cards, action.rank); break;
    case 'pass': myTurn(); pass(game, playerId); break;
    case 'call': call(game, playerId, action.playNo); break; // anyone can, until the next play
    case 'away': { // move on without someone who has lost connection
      const t = game.turn;
      if (game.phase !== 'play' || action.id !== t || game.online.includes(t)) throw new Error('They’re back');
      if (game.rank) pass(game, t); else game.turn = after(game, t);
      break;
    }
    default: throw new Error('Unknown action');
  }
}

function deadline(game) { return game.nextAt; }

function tick(game, now = Date.now()) {
  if (game.nextAt === null || now < game.nextAt) return;
  collect(game);
}

function viewFor(game, playerId) {
  const hand = game.hands[playerId] || [], last = game.plays.at(-1), said = {};
  for (const p of game.plays) said[p.id] = (said[p.id] || 0) + p.cards.length;
  return {
    players: game.players.map(p => ({ id: p.id, name: p.name, wins: p.wins, cards: (game.hands[p.id] || []).length })),
    gameNo: game.gameNo,
    playNo: game.playNo,
    phase: game.phase,
    aside: game.aside,
    turn: game.turn,
    rank: game.rank,
    said, // how many each player says they've put down this round
    last: last ? { id: last.id, count: last.cards.length, final: !game.hands[last.id].length } : null,
    pile: game.plays.reduce((n, p) => n + p.cards.length, 0),
    passed: game.passed,
    news: game.news,
    reveal: game.reveal,
    winner: game.winner,
    hand,
    fresh: game.fresh[playerId] || [],
    canCall: game.phase === 'play' && !!last && last.id !== playerId,
  };
}

module.exports = {
  id: 'bluff', name: 'Bluff', minPlayers: 2, maxPlayers: MAX_PLAYERS,
  createGame, act, viewFor, deadline, tick,
  presence(game, ids) { game.online = ids; },
};
