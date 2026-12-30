// Poker: no-limit Texas hold'em, with play chips only.
// Pure game logic. The server owns the deck and every hand; viewFor only shows
// a player their own cards, plus any that have been turned over.

const crypto = require('crypto');
const { RANKS, best, compare } = require('./poker-hands');
const bots = require('./poker-bots');

const START = 1000;
const BLINDS = [[5, 10], [10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [250, 500], [500, 1000]];
const SPEEDS = { quick: 5, steady: 10, flat: Infinity }; // hands between blind rises
const MAX_PLAYERS = 8;
const SOLO_BOTS = 3; // who you play if you start alone without choosing
const TURN_MS = 30000;      // time to act...
const BANK_MS = 30000;      // ...then your time bank runs down
const BANK_GAIN = 2000;     // added back each hand, up to a minute
const BANK_MAX = 60000;
const ASK_MS = 15000;       // to answer "run it twice?"
const NEXT_MS = { fold: 4000, showdown: 7000, twice: 10000 }; // before the next hand deals itself
const LOG_MAX = 90;
const RUNOUT_MS = 1700; // pause before each street once everyone is all in
// --- game ---------------------------------------------------------------------
function createGame(players, options = {}) {
  options = options || {};
  const speed = Object.hasOwn(SPEEDS, options.speed) ? options.speed : 'flat';
  const wanted = Number.isInteger(options.bots) ? options.bots : players.length === 1 ? SOLO_BOTS : 0;
  const extra = bots.pick(Math.max(0, Math.min(MAX_PLAYERS - players.length, wanted)), players.map(p => p.name));
  if (players.length + extra.length < 2) throw new Error('Add a bot, or wait for someone to join');
  const bank = { away: false, bought: START, bank: BANK_MS, place: null };
  return {
    speed,
    players: [
      ...players.map(p => ({ id: p.id, name: p.name, chips: START, ...bank, bot: null })),
      ...extra.map((b, i) => ({ id: `bot${i + 1}`, name: b.name, chips: START, ...bank, bot: b })), // bot: how it plays
    ],
    online: players.map(p => p.id),
    clock: players.length > 1, // no hurry against bots
    twice: true,               // offer to run it twice when everyone is all in
    paused: false,             // the host can hold the next hand
    ending: false,             // stop after this hand
    dealer: -1,
    handNo: 0,
    moves: 0, // goes up with every change in play, so a double tap can't act twice
    log: [],
    hand: null,
    over: false,
  };
}

const seat = (game, id) => game.players.find(p => p.id === id);
// Who can be dealt in. Bots buy back in by themselves when the hand is dealt.
const ready = (game, p) => !!p.bot || (p.chips > 0 && !p.away && game.online.includes(p.id));
const canDeal = game => game.players.filter(p => ready(game, p)).length > 1 && game.players.some(p => !p.bot && ready(game, p));
const note = (game, entry) => { game.log = [...game.log.slice(1 - LOG_MAX), entry]; };
function buyIn(game, p) {
  p.chips += START;
  p.bought += START;
  note(game, { type: 'buy', id: p.id, amount: START });
}
const blindsFor = (game, handNo) => BLINDS[Math.min(BLINDS.length - 1, Math.floor((handNo - 1) / SPEEDS[game.speed]))];

function newDeck(rng) {
  const deck = [...'SHDC'].flatMap(s => RANKS.map(r => r + s));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng ? Math.floor(rng() * (i + 1)) : crypto.randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function put(game, id, amount) {
  const h = game.hand, p = seat(game, id), n = Math.min(amount, p.chips);
  p.chips -= n;
  h.bets[id] += n;
  h.put[id] += n;
}

function deal(game, rng) {
  if (game.over) throw new Error('The game is over');
  if (game.hand && game.hand.phase !== 'done') throw new Error('This hand isn’t finished');
  if (!canDeal(game)) throw new Error('Waiting for another player');
  for (const p of game.players) {
    if (p.bot && !p.chips) buyIn(game, p);
    p.bank = Math.min(BANK_MAX, p.bank + (game.handNo ? BANK_GAIN : 0));
  }
  const n = game.players.length;
  do { game.dealer = (game.dealer + 1) % n; } while (!ready(game, game.players[game.dealer]));
  const order = []; // from the dealer's left round to the dealer
  for (let i = 1; i <= n; i++) {
    const p = game.players[(game.dealer + i) % n];
    if (ready(game, p)) order.push(p.id);
  }
  game.handNo += 1;
  const [small, big] = blindsFor(game, game.handNo);
  const deck = newDeck(rng);
  const each = v => Object.fromEntries(order.map(id => [id, v()]));
  game.hand = {
    order, deck, small, big,
    hole: each(() => [deck.pop(), deck.pop()]),
    board: [],
    board2: null,          // the second board, if it's run twice
    ask: null,             // answers to "run it twice?"
    undealt: [],           // what would have come, for rabbit hunting
    rabbit: [],            // who asked to see it
    peek: {},              // single cards shown after the hand
    aggressor: null,       // last to bet this street, so first to show
    turnAt: 0,
    bets: each(() => 0),   // this street
    put: each(() => 0),    // whole hand
    folded: [],
    shown: [],
    last: {},              // latest move by each player this street
    actedAt: {},           // the bet each player last responded to
    bet: big,
    minRaise: big,
    turn: null,
    phase: 'bet',          // bet, ask (run it twice?), runout (all in, board still coming), done
    nextAt: null,          // when the clock next moves things on: see tick()
    raises: 0,             // this street
    result: null,
  };
  note(game, { type: 'hand', no: game.handNo, id: game.players[game.dealer].id });
  // With two players the dealer posts the small blind and goes first.
  const bigSeat = order.length === 2 ? 0 : 1;
  const smallSeat = order.length === 2 ? 1 : 0;
  put(game, order[smallSeat], small);
  put(game, order[bigSeat], big);
  game.hand.last[order[smallSeat]] = { type: 'small', amount: game.hand.bets[order[smallSeat]] };
  game.hand.last[order[bigSeat]] = { type: 'big', amount: game.hand.bets[order[bigSeat]] };
  for (const id of [order[smallSeat], order[bigSeat]]) note(game, { id, ...game.hand.last[id] });
  advance(game, bigSeat);
}

const live = h => h.order.filter(id => !h.folded.includes(id));
const rivals = (h, id) => live(h).filter(x => x !== id);
const rivalsCanBet = (game, id) => rivals(game.hand, id).some(x => seat(game, x).chips > 0);

// What this player must add to stay in. If everyone else is all in, only what they put in counts.
function owed(game, id) {
  const h = game.hand;
  const target = rivalsCanBet(game, id) ? h.bet : Math.min(h.bet, Math.max(...rivals(h, id).map(x => h.bets[x])));
  return Math.min(seat(game, id).chips, Math.max(0, target - h.bets[id]));
}

function needsToAct(game, id) {
  const h = game.hand;
  if (h.folded.includes(id) || seat(game, id).chips === 0) return false;
  return owed(game, id) > 0 || (h.actedAt[id] === undefined && rivalsCanBet(game, id));
}

// The lowest and highest totals this player may raise to, or null. An all-in that
// falls short of a full raise doesn't let those who already acted raise again.
function raiseRange(game, id) {
  const h = game.hand, p = seat(game, id), max = h.bets[id] + p.chips;
  if (max <= h.bet || !rivalsCanBet(game, id)) return null;
  if (h.actedAt[id] !== undefined && h.bet - h.actedAt[id] < h.minRaise) return null;
  return { min: Math.min(max, h.bet + h.minRaise), max };
}

function advance(game, from) {
  const h = game.hand;
  h.turn = null;
  h.nextAt = null;
  if (live(h).length === 1) return settle(game);
  for (let i = 1; i <= h.order.length; i++) {
    const id = h.order[(from + i) % h.order.length];
    if (needsToAct(game, id)) {
      h.turn = id;
      startClock(game);
      return;
    }
  }
  // Street over.
  if (h.board.length === 5) return settle(game);
  if (live(h).filter(id => seat(game, id).chips > 0).length <= 1) {
    h.shown = live(h);
    const people = live(h).filter(id => !seat(game, id).bot);
    if (game.twice && people.length) {
      h.phase = 'ask'; // bots always say yes
      h.ask = Object.fromEntries(people.map(id => [id, null]));
      h.nextAt = Date.now() + ASK_MS;
    } else runOut(h);
    return;
  }
  nextStreet(game);
  advance(game, h.order.length - 1);
}

function startClock(game) {
  const h = game.hand, p = seat(game, h.turn);
  h.turnAt = Date.now();
  if (p.bot) {
    // Bots take a moment, but less once every person has folded.
    const watched = live(h).some(x => !seat(game, x).bot);
    h.nextAt = h.turnAt + (watched ? 900 + Math.random() * 1100 : 450);
  } else h.nextAt = game.clock ? h.turnAt + TURN_MS + p.bank : null;
}

function runOut(h) {
  h.phase = 'runout';
  h.nextAt = Date.now() + RUNOUT_MS;
}

const draw = (deck, board) => deck.splice(-(board.length ? 1 : 3));

function nextStreet(game) {
  const h = game.hand;
  for (const board of [h.board, h.board2]) if (board) {
    const cards = draw(h.deck, board);
    board.push(...cards);
    note(game, { type: 'street', cards, second: board === h.board2 });
  }
  h.aggressor = null;
  for (const id of h.order) h.bets[id] = 0;
  h.last = {};
  h.actedAt = {};
  h.bet = 0;
  h.raises = 0;
  h.minRaise = h.big;
}

// Pay out: hand back any uncalled bet, then split each pot between its best hands.
function settle(game) {
  const h = game.hand, left = live(h);
  const [top, next] = [...h.order].sort((a, b) => h.put[b] - h.put[a]);
  const back = h.put[top] - h.put[next];
  if (back) { h.put[top] -= back; seat(game, top).chips += back; }

  const showdown = left.length > 1, boards = h.board2 ? [h.board, h.board2] : [h.board];
  const hands = showdown ? boards.map(b => Object.fromEntries(left.map(id => [id, best([...h.hole[id], ...b])]))) : [{}];
  const won = {}, pots = [];
  let below = 0;
  for (const level of [...new Set(left.map(id => h.put[id]))].sort((a, b) => a - b)) {
    const pot = h.order.reduce((sum, id) => sum + Math.max(0, Math.min(h.put[id], level) - below), 0);
    const able = left.filter(id => h.put[id] >= level);
    below = level;
    boards.forEach((_, k) => {
      // Run twice, each board plays for half of every pot.
      const amount = boards.length === 1 ? pot : k ? Math.floor(pot / 2) : Math.ceil(pot / 2);
      if (!amount) return;
      const winners = showdown
        ? able.filter(id => able.every(x => compare(hands[k][id].score, hands[k][x].score) >= 0))
        : able;
      // Odd chips go to the first winners to the dealer's left.
      winners.forEach((id, i) => {
        const share = Math.floor(amount / winners.length) + (i < amount % winners.length ? 1 : 0);
        won[id] = (won[id] || 0) + share;
        seat(game, id).chips += share;
      });
      pots.push({ amount, winners, board: k });
    });
  }
  // Whoever bet last shows first. After that you only have to show if you can beat what's been
  // shown; losing hands stay face down unless their owner turns them over.
  if (showdown && !h.shown.length) {
    const first = Math.max(0, left.indexOf(h.aggressor));
    let top = [];
    for (const id of [...left.slice(first), ...left.slice(0, first)]) {
      if (compare(hands[0][id].score, top) < 0 && !won[id]) continue;
      if (compare(hands[0][id].score, top) > 0) top = hands[0][id].score;
      h.shown.push(id);
    }
  }
  if (!showdown) for (const b = [...h.board]; b.length < 5;) { const cards = draw(h.deck, b); b.push(...cards); h.undealt.push(...cards); }
  for (const id of h.shown) note(game, { type: 'show', id, cards: h.hole[id] });
  for (const id of Object.keys(won)) note(game, { type: 'win', id, amount: won[id], name: showdown && boards.length === 1 ? hands[0][id].name : null });
  h.phase = 'done';
  h.turn = null;
  h.nextAt = null;
  h.result = { showdown, pots, won, hands };

  if (game.ending) end(game);
  else arrange(game);
}

// Between hands: the next one deals itself, unless it's paused or there's nobody to play.
function arrange(game) {
  const h = game.hand;
  if (!h || h.phase !== 'done') return;
  if (game.over || game.paused || !canDeal(game)) h.nextAt = null;
  else if (h.nextAt === null) h.nextAt = Date.now() + NEXT_MS[h.board2 ? 'twice' : h.result.showdown ? 'showdown' : 'fold'];
}

// Rank everyone by what they're up or down.
function end(game) {
  const net = p => p.chips - p.bought;
  for (const p of game.players) p.place = game.players.filter(q => net(q) > net(p)).length + 1;
  game.over = true;
  game.hand.nextAt = null;
}

function move(game, id, action) {
  const h = game.hand, p = seat(game, id), due = owed(game, id);
  if (game.clock && !p.bot) p.bank = Math.max(0, p.bank - Math.max(0, Date.now() - h.turnAt - TURN_MS));
  if (action.type === 'fold') {
    h.folded.push(id);
    h.last[id] = { type: 'fold' };
  } else if (action.type === 'call') { // also a check
    put(game, id, due);
    h.last[id] = due ? { type: 'call', amount: due } : { type: 'check' };
  } else {
    const range = raiseRange(game, id), to = action.to;
    if (!range) throw new Error('You can’t raise now');
    if (!Number.isSafeInteger(to) || to < range.min || to > range.max) throw new Error(`Raise to between ${range.min} and ${range.max}`);
    h.last[id] = { type: h.bet ? 'raise' : 'bet', amount: to };
    put(game, id, to - h.bets[id]);
    h.minRaise = Math.max(h.minRaise, to - h.bet);
    h.bet = to;
    h.raises += 1;
    h.aggressor = id;
  }
  if (p.chips === 0 && action.type !== 'fold') h.last[id].allIn = true;
  note(game, { id, ...h.last[id] });
  h.actedAt[id] = h.bet;
  advance(game, h.order.indexOf(id));
}

// Run out of time, or lost connection: check if it's free, otherwise fold, and sit out from the next hand.
function skip(game) {
  const id = game.hand.turn;
  seat(game, id).away = true;
  move(game, id, { type: owed(game, id) ? 'fold' : 'call' });
}

function act(game, playerId, action, rng) {
  const h = game.hand, p = seat(game, playerId), done = !!h && h.phase === 'done';
  if (!p) throw new Error('You’re not in this game');
  if (game.over) throw new Error('The game is over');
  const stale = action.move !== undefined && action.move !== game.moves;
  const onlyHost = () => { if (playerId !== game.players[0].id) throw new Error('Only the host can do that'); };
  switch (action.type) {
    // Play. These count as moves.
    case 'deal':
      if (stale) return; // it just dealt itself
      deal(game, rng);
      break;
    case 'fold': case 'call': case 'raise':
      if (stale) throw new Error('The table just changed. Have another look.');
      if (!h || h.turn !== playerId) throw new Error('It’s not your turn');
      move(game, playerId, action);
      break;
    case 'away': // move on without someone who has lost connection
      if (!h || !h.turn || seat(game, h.turn).bot || game.online.includes(h.turn)) throw new Error('They’re back');
      skip(game);
      break;
    case 'twice':
      if (!h || h.phase !== 'ask' || h.ask[playerId] !== null) return;
      h.ask[playerId] = action.yes === true;
      if (!h.ask[playerId]) runOut(h);
      else if (Object.values(h.ask).every(Boolean)) {
        h.board2 = [...h.board];
        note(game, { type: 'twice' });
        runOut(h);
      }
      break;

    // Everything else can happen while someone is thinking.
    case 'show': {
      if (!done || !h.hole[playerId]) throw new Error('You can show your cards after the hand');
      const which = action.card === 0 || action.card === 1 ? [action.card] : [0, 1];
      const now = h.peek[playerId] || [null, null];
      if (h.shown.includes(playerId) || which.every(i => now[i])) return;
      h.peek[playerId] = h.hole[playerId].map((c, i) => (which.includes(i) ? c : now[i]));
      note(game, { type: 'show', id: playerId, cards: which.map(i => h.hole[playerId][i]) });
      return;
    }
    case 'rabbit':
      if (!done || !h.undealt.length) throw new Error('There’s nothing left to see');
      if (!h.rabbit.includes(playerId)) h.rabbit.push(playerId);
      return;
    case 'rebuy':
      if (p.chips || (!done && h && h.hole[playerId])) throw new Error('You still have chips');
      buyIn(game, p);
      p.away = false;
      return arrange(game);
    case 'sit':
      p.away = action.out === true;
      return arrange(game);
    case 'table':
      onlyHost();
      if (typeof action.paused === 'boolean') game.paused = action.paused;
      if (typeof action.twice === 'boolean') game.twice = action.twice;
      if (typeof action.clock === 'boolean' && action.clock !== game.clock) {
        game.clock = action.clock;
        if (h && h.turn && !seat(game, h.turn).bot) startClock(game);
      }
      return arrange(game);
    case 'finish':
      onlyHost();
      if (done) end(game);
      else game.ending = action.cancel !== true;
      return;
    default: throw new Error('Unknown action');
  }
  game.moves += 1;
}

function deadline(game) { return game.hand && game.hand.nextAt; }

function tick(game, now = Date.now()) {
  const h = game.hand;
  if (!h || h.nextAt === null || now < h.nextAt) return;
  if (h.phase === 'bet') { if (seat(game, h.turn).bot) botMove(game); else skip(game); }
  else if (h.phase === 'ask') runOut(h); // no answer means once
  else if (h.phase === 'done') {
    if (!canDeal(game)) { h.nextAt = null; return; }
    deal(game);
  } else if (h.board.length === 5) settle(game);
  else { nextStreet(game); h.nextAt = Date.now() + RUNOUT_MS; }
  game.moves += 1;
}

function presence(game, ids) {
  const empty = !game.online.length, h = game.hand;
  game.online = ids;
  // The clock waits while the room is empty.
  if (empty && ids.length && h && h.turn) startClock(game);
  arrange(game);
}

// A bot is only told what a person in its seat could see.
function botMove(game) {
  const h = game.hand, id = h.turn;
  move(game, id, bots.decide({
    hole: h.hole[id], board: h.board, rivals: rivals(h, id).length,
    pot: h.order.reduce((sum, x) => sum + h.put[x], 0),
    owed: owed(game, id), raise: raiseRange(game, id), bet: h.bet, raises: h.raises,
    style: seat(game, id).bot,
  }));
}

function viewFor(game, playerId) {
  const h = game.hand;
  const every = SPEEDS[game.speed], now = Date.now();
  const view = {
    players: game.players.map(p => ({ id: p.id, name: p.name, chips: p.chips, bought: p.bought, away: p.away, place: p.place, bot: !!p.bot })),
    dealerId: game.dealer >= 0 ? game.players[game.dealer].id : null,
    handNo: game.handNo,
    moves: game.moves,
    over: game.over,
    clock: game.clock, twice: game.twice, paused: game.paused, ending: game.ending,
    buyIn: START,
    log: game.log,
    hand: null,
  };
  if (!h) return view;
  const mine = h.hole[playerId];
  const nextBlinds = blindsFor(game, game.handNo + 1);
  view.hand = {
    phase: h.phase,
    order: h.order,
    blinds: [h.small, h.big],
    risesIn: Number.isFinite(every) && blindsFor(game, game.handNo + every)[1] > h.big ? every - ((game.handNo - 1) % every) : null,
    nextBlinds,
    board: h.board,
    board2: h.board2,
    ask: h.ask,
    rabbit: h.rabbit.includes(playerId) ? h.undealt : null,
    canRabbit: h.phase === 'done' && h.undealt.length > 0,
    // Times are sent as "ms from now", so players' own clocks don't matter.
    turnLeft: h.turn && game.clock && !seat(game, h.turn).bot ? h.turnAt + TURN_MS - now : null,
    bank: h.turn ? seat(game, h.turn).bank : null,
    nextIn: h.phase !== 'bet' && h.nextAt !== null ? h.nextAt - now : null,
    bets: h.bets,
    pot: h.order.reduce((sum, id) => sum + h.put[id], 0),
    folded: h.folded,
    last: h.last,
    turn: h.turn,
    shown: { ...h.peek, ...Object.fromEntries(h.shown.map(id => [id, h.hole[id]])) },
    myCards: mine || null,
    myHand: mine ? (({ name, cards }) => ({ name, cards }))(best([...mine, ...h.board])) : null,
    options: h.turn === playerId ? { owed: owed(game, playerId), raise: raiseRange(game, playerId), bet: h.bet } : null,
    // Hands that weren't shown stay secret, even at the end.
    result: h.result && {
      showdown: h.result.showdown, pots: h.result.pots, won: h.result.won,
      hands: h.result.hands.map(all => Object.fromEntries(Object.entries(all).filter(([id]) => h.shown.includes(id))
        .map(([id, b]) => [id, { name: b.name, cards: b.cards }]))),
    },
  };
  return view;
}

module.exports = {
  id: 'poker', name: 'Poker', minPlayers: 2, maxPlayers: MAX_PLAYERS, solo: true,
  createGame, act, viewFor, deadline, tick, best, compare, START, TURN_MS,
  presence,
};
