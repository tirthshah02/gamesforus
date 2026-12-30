const test = require('node:test');
const assert = require('node:assert');
const pk = require('./poker');

const table = (n, options) => {
  const g = pk.createGame([...'abcdefgh'].slice(0, n).map(id => ({ id, name: id })), options);
  return g;
};
const stacks = (g, ...chips) => chips.forEach((c, i) => { g.players[i].chips = c; });
const chips = g => g.players.map(p => p.chips);
const go = (g, type, to) => pk.act(g, g.hand.turn, { type, to });
// Streets come off the end of the deck, flop as a slice of three.
const rigBoard = (g, b) => g.hand.deck.push(b[4], b[3], b[0], b[1], b[2]);
const runOut = g => { while (g.hand.phase === 'runout') pk.tick(g, Infinity); };
const beats = (x, y) => pk.compare(pk.best(x.split(' ')).score, pk.best(y.split(' ')).score);

test('names every kind of hand from seven cards', () => {
  const name = s => pk.best(s.split(' ')).name;
  assert.equal(name('AS KS QS JS 10S 2D 2H'), 'Royal flush');
  assert.equal(name('AS 2S 3S 4S 5S KD KH'), 'Straight flush, 5 high');
  assert.equal(name('9S 9H 9D 9C KS KD 2H'), 'Four 9s');
  assert.equal(name('KS KH KD 4C 4S 9D 9H'), 'Full house, kings over 9s');
  assert.equal(name('KS KH KD 4C 4S 4D 9H'), 'Full house, kings over 4s');
  assert.equal(name('AS 9S 7S 4S 2S KD KH'), 'Flush, ace high');
  assert.equal(name('AS 2D 3C 4H 5S 9D KH'), 'Straight, 5 high');
  assert.equal(name('10S JD QC KH AS 9D 9H'), 'Straight, ace high');
  assert.equal(name('7S 7D 7C KH AS 9D 2H'), 'Three 7s');
  assert.equal(name('7S 7D KC KH 3S 3D 2H'), 'Two pair, kings and 7s');
  assert.equal(name('JS JD KC 9H 3S 4D 2H'), 'Pair of jacks');
  assert.equal(name('AS JD'), 'Ace high');
});

test('ranks hands and kickers', () => {
  assert.ok(beats('AS AH KD 7C 5S 3D 2H', 'AD AC QD 7H 5C 3S 2C') > 0);
  assert.ok(beats('2S 3D 4C 5H 6S KD KH', 'AS 2D 3C 4H 5S KC QH') > 0);
  assert.equal(beats('AS KH QD JC 9S 3D 2H', 'AD KC QH JS 9C 4D 3H'), 0);
  // Three pairs: the kicker is the best card left, even from the third pair.
  assert.equal(beats('KS KH QD QC 9S 9D 2H', 'KD KC QH QS 9C 3D 2C'), 0);
});

test('heads-up: dealer posts the small blind, goes first, then last after the flop', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  assert.deepEqual(g.hand.put, { a: 5, b: 10 });
  assert.equal(g.hand.turn, 'a');
  go(g, 'call');
  assert.equal(g.hand.turn, 'b'); // big blind may still raise
  go(g, 'call');
  assert.equal(g.hand.board.length, 3);
  assert.equal(g.hand.turn, 'b');
});

test('three players: blinds left of the dealer, dealer first to act', () => {
  const g = table(3);
  pk.act(g, 'a', { type: 'deal' });
  assert.deepEqual(g.hand.put, { a: 0, b: 5, c: 10 });
  assert.equal(g.hand.turn, 'a');
});

test('everyone folding gives the pot away, with uncalled chips handed back', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  go(g, 'raise', 500);
  go(g, 'fold');
  assert.deepEqual(chips(g), [1010, 990]);
  assert.deepEqual(g.hand.result.won, { a: 20 });
  assert.deepEqual(pk.viewFor(g, 'b').hand.shown, {});
});

test('raises must be at least the last raise', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  assert.throws(() => go(g, 'raise', 15), /between 20/);
  assert.throws(() => go(g, 'raise', 5000), /between/);
  assert.throws(() => go(g, 'raise', 30.5), /between/);
  go(g, 'raise', 40);
  assert.throws(() => go(g, 'raise', 60), /between 70/);
  go(g, 'raise', 70);
});

test('a short all-in does not reopen raising', () => {
  const g = table(3);
  stacks(g, 1000, 130, 1000);
  pk.act(g, 'a', { type: 'deal' });
  go(g, 'raise', 100);
  go(g, 'raise', 130); // b, all in, 30 more
  assert.ok(pk.viewFor(g, 'c').hand.options.raise);
  go(g, 'call');
  assert.equal(g.hand.turn, 'a');
  assert.deepEqual(pk.viewFor(g, 'a').hand.options, { owed: 30, raise: null, bet: 130 });
});

test('side pots go to whoever can win them', () => {
  const g = table(3);
  g.twice = false;
  stacks(g, 100, 300, 500);
  pk.act(g, 'a', { type: 'deal' });
  Object.assign(g.hand.hole, { a: ['AS', 'AH'], b: ['KS', 'KH'], c: ['QS', 'QH'] });
  rigBoard(g, ['2D', '3C', '7H', '8D', '9C']);
  go(g, 'raise', 100); go(g, 'raise', 300); go(g, 'call');
  assert.equal(g.hand.phase, 'runout');
  runOut(g);
  assert.deepEqual(chips(g), [300, 400, 200]);
  assert.deepEqual(g.hand.result.pots, [{ amount: 300, winners: ['a'], board: 0 }, { amount: 400, winners: ['b'], board: 0 }]);
});

test('a tie splits the pot, odd chip left of the dealer', () => {
  const g = table(3);
  pk.act(g, 'a', { type: 'deal' });
  Object.assign(g.hand.hole, { a: ['2S', '3H'], b: ['4S', '5H'], c: ['2C', '4H'] });
  rigBoard(g, ['AD', 'KC', 'QH', 'JD', '10C']);
  go(g, 'raise', 25); go(g, 'fold'); go(g, 'call');
  while (g.hand.phase === 'bet') go(g, 'call');
  assert.deepEqual(g.hand.result.won, { c: 28, a: 27 });
});

test('a big blind too short to post is only owed what they have', () => {
  const g = table(2);
  stacks(g, 1992, 8);
  pk.act(g, 'a', { type: 'deal' });
  assert.deepEqual(pk.viewFor(g, 'a').hand.options, { owed: 3, raise: null, bet: 10 });
  const h = table(2);
  h.twice = false;
  stacks(h, 1997, 3);
  pk.act(h, 'a', { type: 'deal' });
  assert.equal(h.hand.phase, 'runout'); // small blind already covers it
});

test('nobody sees hidden cards, and a double tap cannot act twice', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  const seen = JSON.stringify(pk.viewFor(g, 'b'));
  for (const c of [...g.hand.hole.a, ...g.hand.deck]) assert.ok(!seen.includes(`"${c}"`));
  go(g, 'call');
  const tap = { type: 'call', move: g.moves };
  pk.act(g, 'b', tap);
  assert.equal(g.hand.turn, 'b');
  assert.throws(() => pk.act(g, 'b', tap), /changed/);
});

test('someone offline can be passed over, but not while they are here', () => {
  const g = table(3);
  pk.act(g, 'a', { type: 'deal' });
  assert.throws(() => pk.act(g, 'b', { type: 'away' }), /back/);
  pk.presence(g, ['b', 'c']);
  pk.act(g, 'b', { type: 'away' });
  assert.deepEqual(g.hand.folded, ['a']);
});

test('blinds rise on schedule', () => {
  const g = table(2, { speed: 'quick' });
  for (let i = 0; i < 6; i++) { pk.act(g, 'a', { type: 'deal' }); go(g, 'fold'); }
  assert.deepEqual(pk.viewFor(g, 'a').hand.blinds, [10, 20]);
  assert.equal(table(2, { speed: 'constructor' }).speed, 'flat');
});

// Plays every seat, or just seat a, at random.
function step(g, rng = Math.random) {
  const h = g.hand;
  if (!h || h.phase === 'done') {
    for (const p of g.players) if (!p.chips && !p.bot) pk.act(g, p.id, { type: 'rebuy' });
    pk.act(g, 'a', { type: 'deal' });
  } else if (h.phase === 'ask' && rng() < .8) pk.act(g, Object.keys(h.ask).find(id => h.ask[id] === null), { type: 'twice', yes: rng() < .8 });
  else if (h.phase !== 'bet' || g.players.find(p => p.id === h.turn).bot) pk.tick(g, Infinity);
  else {
    const o = pk.viewFor(g, h.turn).hand.options, r = rng();
    if (o.raise && r < .3) go(g, 'raise', r < .08 ? o.raise.max : o.raise.min);
    else go(g, r > .85 && o.owed ? 'fold' : 'call');
  }
}
const balanced = g => {
  const inPot = g.hand.phase === 'done' ? 0 : Object.values(g.hand.put).reduce((a, b) => a + b, 0);
  assert.equal(chips(g).reduce((a, b) => a + b) + inPot, g.players.reduce((a, p) => a + p.bought, 0));
};

test('random games never gain or lose a chip', () => {
  let twice = 0;
  for (let round = 0; round < 60; round++) {
    const g = table(2 + (round % 7), { speed: 'quick' });
    while (g.handNo < 40) { step(g); balanced(g); if (g.hand.board2) twice += 1; }
  }
  assert.ok(twice > 0);
});

test('starting alone brings in bots, and the host can add some to a room', () => {
  const solo = table(1);
  assert.equal(solo.players.length, 4);
  assert.equal(new Set(solo.players.map(p => p.name)).size, 4);
  assert.equal(table(3, { bots: 2 }).players.length, 5);
  assert.equal(table(6, { bots: 7 }).players.length, 8);
  assert.equal(table(2).players.length, 2);
  assert.throws(() => table(1, { bots: 0 }), /Add a bot/);
  assert.ok(!JSON.stringify(pk.viewFor(solo, 'a')).includes('bluff'));
});

test('bots play their own turns, and cannot be skipped', () => {
  const g = table(1);
  pk.act(g, 'a', { type: 'deal' });
  while (g.hand.turn === 'a') go(g, 'call');
  assert.ok(pk.deadline(g) > Date.now());
  const before = g.moves;
  pk.tick(g, Date.now()); // not yet
  assert.equal(g.moves, before);
  pk.presence(g, ['a']);
  assert.throws(() => pk.act(g, 'a', { type: 'away' }));
  pk.tick(g, Infinity);
  assert.equal(g.moves, before + 1);
});

test('bots weigh up their hand', () => {
  const { decide } = require('./poker-bots');
  const style = { loose: 0, push: .6, bluff: .05 };
  const often = (spot, type) => Array.from({ length: 60 }, () => decide({ rivals: 1, raises: 1, style, ...spot }).type).filter(t => t === type).length;
  const shove = { pot: 1015, owed: 985, bet: 1000, raise: null, board: [] };
  assert.ok(often({ ...shove, hole: ['AS', 'AH'] }, 'call') === 60);
  assert.ok(often({ ...shove, hole: ['7S', '2H'] }, 'fold') === 60);
  const flop = { pot: 60, owed: 0, bet: 0, raises: 0, raise: { min: 10, max: 900 }, board: ['KS', '7D', '2C'] };
  assert.ok(often({ ...flop, hole: ['KH', 'KD'] }, 'raise') > often({ ...flop, hole: ['9H', '4D'] }, 'raise') + 15);
  assert.equal(often({ ...flop, hole: ['9H', '4D'] }, 'fold'), 0); // never folds for free
});

test('bots buy back in, so the table stays full', () => {
  const g = table(1, { speed: 'quick', bots: 4 });
  while (g.handNo < 80) { step(g); balanced(g); }
  assert.ok(g.players.some(p => p.bot && p.bought > 1000));
});

const allIn = (g, hole, boards) => {
  pk.act(g, 'a', { type: 'deal' });
  Object.assign(g.hand.hole, hole);
  // Turn by turn, the first board is dealt before the second.
  const [x, y] = boards;
  g.hand.deck.push(y[4], x[4], y[3], x[3], ...y.slice(0, 3), ...x.slice(0, 3));
  go(g, 'raise', 1000); go(g, 'call');
};

test('run it twice: both must agree, then each board plays for half', () => {
  const hole = { a: ['AS', 'AH'], b: ['KS', 'KH'] };
  const boards = [['2D', '3C', '7H', '8D', '9C'], ['KD', '4C', '5H', 'JD', '10C']];
  const g = table(2);
  allIn(g, hole, boards);
  assert.equal(g.hand.phase, 'ask');
  pk.act(g, 'a', { type: 'twice', yes: true });
  assert.equal(g.hand.phase, 'ask');
  pk.act(g, 'b', { type: 'twice', yes: true });
  runOut(g);
  assert.deepEqual([g.hand.board, g.hand.board2], boards);
  assert.deepEqual(chips(g), [1000, 1000]);
  const no = table(2);
  allIn(no, hole, boards);
  pk.act(no, 'b', { type: 'twice', yes: false });
  runOut(no);
  assert.equal(no.hand.board2, null);
  assert.equal(chips(no).reduce((x, y) => x + y), 2000);
});

test('losing hands stay face down unless shown, one card at a time if you like', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  Object.assign(g.hand.hole, { a: ['2S', '3H'], b: ['AS', 'AH'] });
  rigBoard(g, ['KD', 'KC', '9H', '8D', '7C']);
  while (g.hand.phase === 'bet') go(g, 'call'); // b shows first
  const seen = () => pk.viewFor(g, 'b').hand;
  assert.deepEqual(Object.keys(seen().shown), ['b']);
  assert.deepEqual(Object.keys(seen().result.hands[0]), ['b']);
  assert.ok(!JSON.stringify(pk.viewFor(g, 'b')).includes('"3H"'));
  pk.act(g, 'a', { type: 'show', card: 0 });
  assert.deepEqual(seen().shown.a, ['2S', null]);
  pk.act(g, 'a', { type: 'show' });
  assert.deepEqual(seen().shown.a, ['2S', '3H']);
});

test('rabbit hunting shows only the player who asked', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  Object.assign(g.hand.hole, { a: ['AS', 'AH'], b: ['KS', 'KH'] });
  rigBoard(g, ['2D', '3C', '7H', '8D', '9C']);
  assert.throws(() => pk.act(g, 'a', { type: 'rabbit' }), /nothing/);
  go(g, 'fold');
  pk.act(g, 'a', { type: 'rabbit' });
  assert.deepEqual(pk.viewFor(g, 'a').hand.rabbit, ['2D', '3C', '7H', '8D', '9C']);
  const other = pk.viewFor(g, 'b');
  assert.equal(other.hand.rabbit, null);
  assert.ok(!JSON.stringify(other).includes('"8D"'));
});

test('running out of time folds you and sits you out until you say you are back', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  assert.ok(pk.deadline(g) > Date.now() + pk.TURN_MS);
  pk.tick(g, Infinity);
  assert.deepEqual(g.hand.folded, ['a']);
  assert.equal(pk.deadline(g), null); // nobody to deal to
  assert.throws(() => pk.act(g, 'b', { type: 'deal' }), /Waiting/);
  pk.act(g, 'a', { type: 'sit', out: false });
  assert.ok(pk.deadline(g) > Date.now());
  pk.tick(g, Infinity);
  assert.equal(g.handNo, 2);
});

test('the clock waits while the room is empty, and is off against bots', () => {
  const g = table(2);
  pk.act(g, 'a', { type: 'deal' });
  pk.presence(g, []);
  g.hand.nextAt = 5; g.hand.turnAt = 1;
  pk.presence(g, ['a']);
  assert.ok(pk.deadline(g) > Date.now());
  const solo = table(1);
  pk.act(solo, 'a', { type: 'deal' });
  while (solo.hand.phase === 'bet' && solo.hand.turn !== 'a') pk.tick(solo, Infinity);
  if (solo.hand.turn === 'a') assert.equal(pk.deadline(solo), null);
});

test('buying back in, pausing, and ending on who is up the most', () => {
  const g = table(2);
  g.twice = false;
  allIn(g, { a: ['AS', 'AH'], b: ['KS', 'KH'] }, [['2D', '3C', '7H', '8D', '9C'], ['2C', '3S', '4H', '5D', '6C']]);
  while (g.hand.phase === 'runout') pk.tick(g, Infinity);
  const [loser, winner] = g.players[0].chips ? ['b', 'a'] : ['a', 'b'];
  assert.equal(pk.deadline(g), null);
  assert.throws(() => pk.act(g, winner, { type: 'rebuy' }), /still have/);
  pk.act(g, loser, { type: 'rebuy' });
  assert.ok(pk.deadline(g));
  assert.throws(() => pk.act(g, 'b', { type: 'table', paused: true }), /host/);
  pk.act(g, 'a', { type: 'table', paused: true });
  assert.equal(pk.deadline(g), null);
  pk.act(g, 'a', { type: 'deal' });
  pk.act(g, 'a', { type: 'finish' }); // mid-hand: after this one
  assert.equal(g.over, false);
  go(g, 'fold');
  assert.equal(g.over, true);
  assert.equal(g.players.find(p => p.id === winner).place, 1);
  assert.equal(g.players.find(p => p.id === loser).place, 2);
});
