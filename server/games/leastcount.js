// Least Score — the traditional "lowest hand wins" card game.
// Pure game logic: no networking. The server owns the full state and sends
// each player a filtered view (see viewFor) so nobody can see other hands.

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const DEFAULT_OPTIONS = {
  handSize: 5,
  maxScore: 100,        // reach this and you're out
  declarePenalty: 20,   // wrong declare: penalty + (your count - lowest count)
  declareLimit: null,   // max hand total allowed to declare; null = any time
  faceValues: { J: 10, Q: 10, K: 10 },
  // What you may throw in one go.
  combos: ['single', 'pair', 'fourKind', 'run3', 'run5', 'flush5'],
  runsSameSuit: true,   // runs must be one suit
  aceHigh: false,       // allow Q-K-A style runs
};

const ORDER = { A: 1, J: 11, Q: 12, K: 13 };
function seqRank(card) { const r = rankOf(card); return ORDER[r] || Number(r); }

const COMBO_NAMES = {
  single: 'Single', pair: 'Pair', fourKind: 'Four of a kind',
  run3: 'Run of 3', run5: 'Run of 5', flush5: 'Flush of 5',
};

function isRun(cards, opts) {
  if (opts.runsSameSuit && new Set(cards.map(suitOf)).size !== 1) return false;
  const consecutive = nums => nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  const low = cards.map(seqRank).sort((a, b) => a - b);
  if (consecutive(low)) return true;
  if (!opts.aceHigh || !low.includes(1)) return false;
  return consecutive(low.map(n => (n === 1 ? 14 : n)).sort((a, b) => a - b));
}

// Which combo these cards form, or null if they can't be thrown together.
function classify(cards, opts = DEFAULT_OPTIONS) {
  const n = cards.length;
  const sameRank = new Set(cards.map(rankOf)).size === 1;
  const sameSuit = new Set(cards.map(suitOf)).size === 1;
  const found = [];
  if (n === 1) found.push('single');
  if (n === 2 && sameRank) found.push('pair');
  if (n === 4 && sameRank) found.push('fourKind');
  if (n === 3 && isRun(cards, opts)) found.push('run3');
  if (n === 5 && isRun(cards, opts)) found.push('run5');
  if (n === 5 && sameSuit) found.push('flush5');
  return found.find(c => opts.combos.includes(c)) || null;
}

function rankOf(card) { return card.slice(0, -1); }
function suitOf(card) { return card.slice(-1); }

function valueOf(card, opts = DEFAULT_OPTIONS) {
  const r = rankOf(card);
  if (r === 'A') return 1;
  if (opts.faceValues[r] != null) return opts.faceValues[r];
  return Number(r);
}

function handTotal(cards, opts) {
  return cards.reduce((sum, c) => sum + valueOf(c, opts), 0);
}

function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function newDeck(rng) {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
  return shuffle(deck, rng);
}

function createGame(players, options = {}) {
  if (players.length < 2) throw new Error('Need at least 2 players');
  const opts = { ...DEFAULT_OPTIONS, ...options, faceValues: { ...DEFAULT_OPTIONS.faceValues, ...(options.faceValues || {}) } };
  if (players.length * opts.handSize + 1 > 52) throw new Error('Too many players for one deck');
  return {
    options: opts,
    players: players.map(p => ({ id: p.id, name: p.name, total: 0, out: false })),
    handNo: 0,
    dealer: -1,          // index into players
    hand: null,
    over: false,
    winner: null,
  };
}

function activePlayers(game) {
  return game.players.filter(p => !p.out);
}

function dealHand(game, rng = Math.random) {
  if (game.over) throw new Error('Game is over');
  if (game.hand && game.hand.phase === 'play') throw new Error('Hand still in progress');

  // Rotate the dealer to the next player who is still in.
  const n = game.players.length;
  let d = game.dealer;
  do { d = (d + 1) % n; } while (game.players[d].out);
  game.dealer = d;

  // Turn order starts with the player after the dealer.
  const order = [];
  for (let i = 1; i <= n; i++) {
    const p = game.players[(d + i) % n];
    if (!p.out) order.push(p.id);
  }

  const deck = newDeck(rng);
  const hands = {};
  for (const id of order) hands[id] = deck.splice(-game.options.handSize);

  game.handNo += 1;
  game.hand = {
    order,
    turn: 0,
    deck,
    discardTop: [deck.pop()], // what the previous player threw; you may pick one of these
    buried: [],               // older discards, reshuffled when the deck runs out
    hands,
    lastMoves: {},
    moves: 0,
    phase: 'play',
    result: null,
  };
  return game;
}

function currentPlayerId(game) {
  const h = game.hand;
  return h && h.phase === 'play' ? h.order[h.turn] : null;
}

function assertTurn(game, playerId) {
  if (!game.hand || game.hand.phase !== 'play') throw new Error('No hand in progress');
  if (currentPlayerId(game) !== playerId) throw new Error("It's not your turn");
}

// One turn: throw one or more cards of the same rank, then pick up either the
// top of the deck or one of the cards the previous player threw.
function play(game, playerId, { discard, pick }) {
  assertTurn(game, playerId);
  const h = game.hand;
  const hand = h.hands[playerId];

  if (!Array.isArray(discard) || discard.length === 0) throw new Error('Pick at least one card to throw');
  if (new Set(discard).size !== discard.length) throw new Error('Duplicate cards');
  for (const c of discard) if (!hand.includes(c)) throw new Error(`You don't have ${c}`);
  const combo = classify(discard, game.options);
  if (!combo) throw new Error("Those cards aren't a valid throw");
  if (pick !== 'deck' && !h.discardTop.includes(pick)) throw new Error('You can only pick from the deck or the last thrown cards');

  let picked;
  if (pick === 'deck') {
    if (h.deck.length === 0) {
      if (h.buried.length === 0) throw new Error('Deck is empty — pick from the thrown cards');
      h.deck = shuffle(h.buried);
      h.buried = [];
    }
    picked = h.deck.pop();
  } else {
    picked = pick;
    h.discardTop = h.discardTop.filter(c => c !== pick);
  }

  h.hands[playerId] = hand.filter(c => !discard.includes(c)).concat(picked);
  h.buried.push(...h.discardTop);
  h.discardTop = discard.slice();
  h.lastMoves[playerId] = { discarded: discard.slice(), combo, picked: pick === 'deck' ? 'deck' : picked };
  h.moves += 1;
  h.turn = (h.turn + 1) % h.order.length;
  return game;
}

// Declare: everyone reveals their count.
// Right (your count is the lowest; ties go to the declarer): everyone else
// gains (their count - your count), you gain 0.
// Wrong (someone is lower): you gain penalty + (your count - lowest count),
// everyone else gains 0.
function declare(game, playerId) {
  assertTurn(game, playerId);
  const h = game.hand;
  const opts = game.options;
  const totals = {};
  for (const id of h.order) totals[id] = handTotal(h.hands[id], opts);

  if (opts.declareLimit != null && totals[playerId] > opts.declareLimit) {
    throw new Error(`You can only declare with ${opts.declareLimit} or less`);
  }

  const others = h.order.filter(id => id !== playerId);
  const lowestOther = Math.min(...others.map(id => totals[id]));
  const declarerWins = totals[playerId] <= lowestOther;

  const added = {};
  let winners;
  if (declarerWins) {
    winners = [playerId];
    for (const id of h.order) added[id] = totals[id] - totals[playerId];
  } else {
    winners = others.filter(id => totals[id] === lowestOther);
    for (const id of h.order) added[id] = 0;
    added[playerId] = opts.declarePenalty + totals[playerId] - lowestOther;
  }

  for (const p of game.players) {
    if (added[p.id] == null) continue;
    p.total += added[p.id];
    if (p.total >= opts.maxScore) p.out = true;
  }

  h.lastMoves[playerId] = { declared: true };
  h.moves += 1;
  h.phase = 'finished';
  h.result = { declarer: playerId, declarerWins, winners, totals, added, hands: { ...h.hands } };

  const left = activePlayers(game);
  if (left.length <= 1) {
    game.over = true;
    // If everyone busted on the same hand, the lowest total wins.
    game.winner = left.length === 1
      ? left[0].id
      : game.players.reduce((a, b) => (b.total < a.total ? b : a)).id;
  }
  return game;
}

// What a single player is allowed to see.
function viewFor(game, playerId) {
  const h = game.hand;
  const base = {
    options: game.options,
    players: game.players.map(p => ({ id: p.id, name: p.name, total: p.total, out: p.out })),
    handNo: game.handNo,
    dealerId: game.dealer >= 0 ? game.players[game.dealer].id : null,
    over: game.over,
    winner: game.winner,
    hand: null,
  };
  if (!h) return base;
  base.hand = {
    phase: h.phase,
    order: h.order,
    currentPlayerId: currentPlayerId(game),
    deckCount: h.deck.length + (h.deck.length === 0 ? h.buried.length : 0),
    discardTop: h.discardTop,
    myCards: h.hands[playerId] || null,
    myTotal: h.hands[playerId] ? handTotal(h.hands[playerId], game.options) : null,
    cardCounts: Object.fromEntries(h.order.map(id => [id, h.hands[id].length])),
    lastMoves: h.lastMoves,
    moves: h.moves,
    result: h.result,
  };
  return base;
}

module.exports = {
  id: 'leastcount',
  name: 'Least Score',
  minPlayers: 2,
  maxPlayers: 8,
  DEFAULT_OPTIONS,
  COMBO_NAMES,
  valueOf,
  handTotal,
  classify,
  createGame,
  dealHand,
  play,
  declare,
  viewFor,
  currentPlayerId,
  // Uniform entry point for the server.
  act(game, playerId, action, rng) {
    switch (action.type) {
      case 'play': return play(game, playerId, action);
      case 'declare': return declare(game, playerId);
      case 'deal': return dealHand(game, rng);
      default: throw new Error('Unknown action');
    }
  },
};
