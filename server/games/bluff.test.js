const test = require('node:test');
const assert = require('node:assert');
const bluff = require('./bluff');

const table = n => {
  const g = bluff.createGame([...'abcdefgh'].slice(0, n).map(id => ({ id, name: id })));
  bluff.act(g, 'a', { type: 'deal' });
  return g;
};
// Give everyone known cards and let `a` start.
const rig = (...hands) => {
  const g = table(hands.length);
  hands.forEach((h, i) => { g.hands['abcdefgh'[i]] = h.split(' '); });
  g.turn = 'a';
  return g;
};
const put = (g, id, cards, rank) => bluff.act(g, id, { type: 'play', cards: cards.split(' '), rank });
const settle = g => bluff.tick(g, Infinity);

test('deals two whole decks, leaving some out for two players', () => {
  for (const n of [2, 3, 5, 8]) {
    const g = table(n), all = Object.values(g.hands), sizes = all.map(h => h.length);
    assert.equal(all.flat().length + g.aside, 104);
    assert.equal(g.aside, n === 2 ? 52 : 0);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    const seen = {};
    for (const c of all.flat()) seen[c] = (seen[c] || 0) + 1;
    assert.ok(Object.values(seen).every(k => k <= 2));
    if (n > 2) assert.equal(Object.keys(seen).length, 52);
  }
});

test('a caught bluff picks up the whole pile and the caller starts', () => {
  const g = rig('KS KS 2D 5H', '3S 4S KH', '6D 7D');
  put(g, 'a', 'KS KS', 'K');
  put(g, 'b', '3S');
  assert.equal(g.rank, 'K');
  bluff.act(g, 'a', { type: 'call' }); // out of turn is fine
  assert.deepEqual(bluff.viewFor(g, 'c').reveal.cards, ['3S']);
  assert.throws(() => bluff.act(g, 'c', { type: 'pass' }), /not your turn/);
  settle(g);
  assert.deepEqual(g.hands.b, ['4S', 'KH', 'KS', 'KS', '3S']);
  assert.equal(g.turn, 'a');
  assert.equal(g.rank, null);
});

test('a wrong call costs the caller, and the honest player starts', () => {
  const g = rig('KS KH 2D', '3S', '6D 7D');
  put(g, 'a', 'KS KH', 'K');
  bluff.act(g, 'c', { type: 'call' });
  settle(g);
  assert.deepEqual(g.hands.c, ['6D', '7D', 'KS', 'KH']);
  assert.equal(g.turn, 'a');
});

test('one wrong card among right ones is still a bluff', () => {
  const g = rig('KS KH 2D 9C', '3S', '6D');
  put(g, 'a', 'KS 2D', 'K');
  bluff.act(g, 'b', { type: 'call' });
  assert.equal(g.reveal.loser, 'a');
});

test('when everyone passes the pile goes and the last to play starts', () => {
  const g = rig('KS 2D', '3S 4S', '6D 7D');
  put(g, 'a', 'KS', 'K');
  bluff.act(g, 'b', { type: 'pass' });
  put(g, 'c', '6D');
  bluff.act(g, 'a', { type: 'pass' });
  bluff.act(g, 'b', { type: 'pass' });
  assert.equal(g.turn, 'c');
  assert.deepEqual(g.news, { type: 'cleared', id: 'c', count: 2 });
  assert.throws(() => bluff.act(g, 'c', { type: 'pass' }), /starting/);
});

test('last cards can be called, but not played on', () => {
  const g = rig('KS', '3S 4S', '6D 7D');
  put(g, 'a', 'KS', 'K');
  assert.throws(() => put(g, 'b', '3S'), /last cards/);
  bluff.act(g, 'b', { type: 'pass' });
  assert.equal(g.phase, 'play');
  bluff.act(g, 'c', { type: 'pass' });
  assert.equal(g.winner, 'a');
  assert.equal(g.players[0].wins, 1);

  const lie = rig('QS', '3S 4S', '6D 7D');
  put(lie, 'a', 'QS', 'K');
  bluff.act(lie, 'b', { type: 'call' });
  settle(lie);
  assert.equal(lie.winner, null);
  assert.equal(lie.turn, 'b');

  const honest = rig('KS', '3S 4S');
  put(honest, 'a', 'KS', 'K');
  bluff.act(honest, 'b', { type: 'call' });
  settle(honest);
  assert.equal(honest.winner, 'a');
  assert.equal(honest.hands.b.length, 3);
});

test('turns away bad moves', () => {
  const g = rig('KS 2D', '3S 4S', '6D 7D');
  assert.throws(() => put(g, 'b', '3S', '3'), /not your turn/);
  assert.throws(() => put(g, 'a', 'KS KS', 'K'), /don’t have/);
  assert.throws(() => put(g, 'a', 'KS', 'X'), /Say what/);
  assert.throws(() => bluff.act(g, 'a', { type: 'play', cards: [], rank: 'K' }), /Pick some/);
  assert.throws(() => bluff.act(g, 'b', { type: 'call' }), /Too late/);
  put(g, 'a', 'KS', 'K');
  assert.throws(() => bluff.act(g, 'a', { type: 'call' }), /your own/);
  assert.throws(() => bluff.act(g, 'b', { type: 'call', playNo: g.playNo - 1 }), /Too late/);
});

test('never sends anyone else’s cards, or what was really played', () => {
  const g = rig('KS 2D', '3S 4S', '6D 7D');
  put(g, 'a', '2D', 'K');
  const sent = JSON.stringify(bluff.viewFor(g, 'b'));
  for (const c of ['2D', 'KS', '6D', '7D']) assert.ok(!sent.includes(`"${c}"`), c);
});

test('play goes on without someone offline', () => {
  const g = rig('KS 2D', '3S 4S', '6D 7D');
  assert.throws(() => bluff.act(g, 'b', { type: 'away', id: 'a' }), /back/);
  bluff.presence(g, ['b', 'c']);
  bluff.act(g, 'b', { type: 'away', id: 'a' });
  assert.equal(g.turn, 'b');
  assert.throws(() => bluff.act(g, 'c', { type: 'away', id: 'a' }), /back/);
});

test('whole games finish without losing a card', () => {
  const rnd = n => Math.floor(Math.random() * n);
  for (let k = 0; k < 40; k++) {
    const g = table(2 + k % 7);
    let gone = 0, moves = 0;
    while (g.phase !== 'over') {
      assert.ok(++moves < 5000, 'never ends');
      if (g.phase === 'reveal') { settle(g); continue; }
      const id = g.turn, hand = g.hands[id], last = g.plays.at(-1), was = g.news;
      const rank = g.rank || hand[0].slice(0, -1), real = hand.filter(c => c.slice(0, -1) === rank);
      if (last && rnd(8) === 0) bluff.act(g, id, { type: 'call' });
      else if (last && (!g.hands[last.id].length || !real.length && rnd(3))) bluff.act(g, id, { type: 'pass' });
      else bluff.act(g, id, { type: 'play', cards: real.length ? real : [hand[rnd(hand.length)]], rank });
      if (g.news !== was) gone += g.news.count;
      if (g.phase !== 'over') assert.equal(Object.values(g.hands).flat().length + g.plays.flatMap(p => p.cards).length + gone + g.aside, 104);
    }
    assert.equal(g.hands[g.winner].length, 0);
  }
});
