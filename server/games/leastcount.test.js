const test = require('node:test');
const assert = require('node:assert');
const lc = require('./leastcount');

const setup = () => lc.dealHand(lc.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]));

test('deal gives 5 cards each, one face-up, 41 in deck', () => {
  const g = setup();
  assert.equal(g.hand.hands.a.length, 5);
  assert.equal(g.hand.hands.b.length, 5);
  assert.equal(g.hand.discardTop.length, 1);
  assert.equal(g.hand.deck.length, 41);
});

test('play throws same-rank cards and picks one up', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  g.hand.hands[pid] = ['5H', '5S', 'KD', '2C', '9S'];
  const top = g.hand.discardTop[0];
  lc.play(g, pid, { discard: ['5H', '5S'], pick: top });
  assert.deepEqual(g.hand.hands[pid].sort(), ['KD', '2C', '9S', top].sort());
  assert.deepEqual(g.hand.discardTop, ['5H', '5S']);
  assert.notEqual(lc.currentPlayerId(g), pid);
});

test('rejects mixed ranks and out-of-turn play', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  const other = pid === 'a' ? 'b' : 'a';
  g.hand.hands[pid] = ['5H', '6S', 'KD', '2C', '9S'];
  assert.throws(() => lc.play(g, pid, { discard: ['5H', '6S'], pick: 'deck' }), /valid throw/);
  assert.throws(() => lc.play(g, other, { discard: [g.hand.hands[other][0]], pick: 'deck' }), /not your turn/);
});

test('declare: lowest (tie included) scores 0, others gain the difference', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  const other = pid === 'a' ? 'b' : 'a';
  g.hand.hands[pid] = ['2C', 'AH', '3S'];
  g.hand.hands[other] = ['2H', 'AD', '3H'];
  lc.declare(g, pid);
  assert.ok(g.hand.result.declarerWins);
  assert.equal(g.players.find(p => p.id === pid).total, 0);
  assert.equal(g.players.find(p => p.id === other).total, 0);
});

test('declare right: others gain their count minus declarer count', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  const other = pid === 'a' ? 'b' : 'a';
  g.hand.hands[pid] = ['2C', 'AH'];        // 3
  g.hand.hands[other] = ['KH', '9D'];      // 10 + 9 = 19
  lc.declare(g, pid);
  assert.equal(g.players.find(p => p.id === pid).total, 0);
  assert.equal(g.players.find(p => p.id === other).total, 16);
});

test('declare: caught declarer takes the penalty', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  const other = pid === 'a' ? 'b' : 'a';
  g.hand.hands[pid] = ['KC'];   // 10
  g.hand.hands[other] = ['AD']; // 1
  lc.declare(g, pid);
  assert.equal(g.hand.result.declarerWins, false);
  assert.equal(g.players.find(p => p.id === pid).total, 20 + 9);
  assert.equal(g.players.find(p => p.id === other).total, 0);
});

test('reaching max score knocks you out and ends a 2-player game', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  const other = pid === 'a' ? 'b' : 'a';
  g.players.find(p => p.id === other).total = 95;
  g.hand.hands[pid] = ['AC'];
  g.hand.hands[other] = ['KD'];   // gains 9 -> 104
  lc.declare(g, pid);
  assert.ok(g.over);
  assert.equal(g.winner, pid);
});

test('empty deck reshuffles older discards', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  g.hand.buried.push(...g.hand.deck);
  g.hand.deck = [];
  lc.play(g, pid, { discard: [g.hand.hands[pid][0]], pick: 'deck' });
  assert.equal(g.hand.hands[pid].length, 5);
});

test('view hides other players cards', () => {
  const g = setup();
  const v = lc.viewFor(g, 'a');
  assert.equal(v.hand.myCards.length, 5);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(g.hand.hands.b)));
});

test('J/Q/K are worth 10', () => {
  assert.equal(lc.handTotal(['JH', 'QS', 'KD', 'AC']), 31);
});

test('valid throws', () => {
  const c = cards => lc.classify(cards);
  assert.equal(c(['7H']), 'single');
  assert.equal(c(['7H', '7S']), 'pair');
  assert.equal(c(['7H', '7S', '7D']), null);            // no three of a kind
  assert.equal(c(['7H', '7S', '7D', '7C']), 'fourKind');
  assert.equal(c(['5H', '7H', '6H']), 'run3');          // order doesn't matter
  assert.equal(c(['5H', '6S', '7H']), null);            // run must be one suit
  assert.equal(c(['AS', '2S', '3S']), 'run3');          // ace low
  assert.equal(c(['QS', 'KS', 'AS']), null);            // no ace high by default
  assert.equal(c(['9C', 'JC', '10C', 'QC', 'KC']), 'run5');
  assert.equal(c(['2C', '5C', '9C', 'JC', 'KC']), 'flush5');
  assert.equal(c(['2C', '3C', '4C', '5C']), null);      // run of 4 not allowed
  assert.equal(c(['7H', '8S']), null);
});

test('throwing a run of 3 leaves 3 cards after pickup', () => {
  const g = setup();
  const pid = lc.currentPlayerId(g);
  g.hand.hands[pid] = ['4D', '5D', '6D', 'KC', '9S'];
  lc.play(g, pid, { discard: ['4D', '5D', '6D'], pick: 'deck' });
  assert.equal(g.hand.hands[pid].length, 3);
  assert.equal(g.hand.lastMoves[pid].combo, 'run3');
});
