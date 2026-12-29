const test = require('node:test');
const assert = require('node:assert');
const g = require('./sweetspot');

const setup = (n, mode) => {
  const s = g.createGame([...'abcdefgh'].slice(0, n).map(id => ({ id, name: id.toUpperCase() })));
  g.act(s, 'a', { type: 'deal' });
  if (mode) g.act(s, 'a', { type: 'begin', mode });
  return s;
};
const guesser = s => s.players.find(p => g.viewFor(s, p.id).round.role === 'guesser').id;
const rival = s => s.players.find(p => g.viewFor(s, p.id).round.role === 'rival').id;
// Play one card with the needle `off` away from the target, on whichever side fits.
function play(s, off, which) {
  s.round.target = 50;
  g.act(s, s.round.giver, { type: 'clue', text: 'tea' });
  const p = guesser(s);
  g.act(s, p, { type: 'dial', at: 50 + off });
  g.act(s, p, { type: 'lock' });
  if (which) g.act(s, rival(s), { type: 'side', which });
}

test('cards: enough, no repeats, short enough to fit', () => {
  assert.ok(g.CARDS.length >= 120);
  const seen = new Set();
  for (const { left, right } of g.CARDS) {
    assert.ok(left && right, `${left} | ${right}`);
    assert.ok(left.length <= 32 && right.length <= 32, `too long: ${left} | ${right}`);
    const k = [left, right].map(x => x.toLowerCase()).sort().join('|');
    assert.ok(!seen.has(k), `repeat: ${k}`);
    seen.add(k);
  }
});

test('points by distance', () => {
  assert.deepEqual([0, 2.3, 2.4, 6.9, 7, 11.5, 11.6, 60].map(d => g.points(20 + d, 20)), [4, 4, 3, 3, 2, 2, 0, 0]);
  assert.equal(g.points(17.7, 20), 4);
});

test('two players go straight in, and only the clue-giver sees the target', () => {
  const s = setup(2);
  assert.equal(s.phase, 'clue');
  assert.equal(g.viewFor(s, 'a').round.target, s.round.target);
  const b = g.viewFor(s, 'b').round;
  assert.equal(b.target, null);
  assert.equal(b.card, null);
  g.act(s, 'a', { type: 'clue', text: '  hot   tea ' });
  assert.equal(g.viewFor(s, 'b').round.clue, 'hot tea');
  assert.equal(g.viewFor(s, 'b').round.target, null);
  g.act(s, 'b', { type: 'lock' });
  assert.equal(g.viewFor(s, 'b').round.target, s.round.target);
});

test('only the right person can act', () => {
  const s = setup(2);
  assert.throws(() => g.act(s, 'b', { type: 'clue', text: 'x' }), /not your turn/);
  assert.throws(() => g.act(s, 'a', { type: 'clue', text: ' ' }), /Write a clue/);
  const card = g.viewFor(s, 'a').round.card;
  g.act(s, 'b', { type: 'swap' });
  assert.equal(g.viewFor(s, 'a').round.card, card);
  g.act(s, 'a', { type: 'swap' });
  assert.notEqual(g.viewFor(s, 'a').round.card, card);
  g.act(s, 'a', { type: 'clue', text: 'x' });
  g.act(s, 'a', { type: 'dial', at: 90 });
  assert.equal(s.round.needle, 50);
  assert.throws(() => g.act(s, 'a', { type: 'lock' }), /not guessing/);
  assert.throws(() => g.act(s, 'b', { type: 'dial', at: 'x' }), /not on the dial/);
  g.act(s, 'b', { type: 'dial', at: 400 });
  assert.equal(s.round.needle, 100);
});

test('together: seven cards, a bullseye adds one, clue-giver alternates', () => {
  const s = setup(2);
  const givers = [];
  let n = 0;
  while (s.phase !== 'done') {
    givers.push(s.round.giver);
    play(s, n === 0 ? 0 : 5);
    g.act(s, 'a', { type: 'next' });
    n++;
  }
  assert.equal(n, g.TOGETHER_CARDS + 1);
  assert.deepEqual(givers.slice(0, 3), ['a', 'b', 'a']);
  assert.equal(s.scores[0], 4 + 7 * 3);
  assert.equal(g.viewFor(s, 'a').history.length, n);
  g.act(s, 'a', { type: 'restart' });
  assert.equal(s.phase, 'clue');
  assert.equal(s.round.giver, 'b');
  assert.deepEqual(s.scores, [0, 0]);
});

test('teams: need two each; the rival team bets on a side', () => {
  const s = setup(4);
  assert.equal(s.phase, 'ready');
  g.act(s, 'a', { type: 'team', who: 'a' });
  assert.throws(() => g.act(s, 'a', { type: 'begin', mode: 'teams' }), /at least 2/);
  g.act(s, 'a', { type: 'team', who: 'a' });
  g.act(s, 'a', { type: 'begin', mode: 'teams' });
  assert.deepEqual(s.scores, [0, 1]);
  assert.equal(g.viewFor(s, rival(s)).round.target, null);
  play(s, 5);
  assert.equal(s.phase, 'side');
  assert.throws(() => g.act(s, s.round.giver, { type: 'side', which: 'left' }), /other team/);
  g.act(s, rival(s), { type: 'side', which: 'left' });
  assert.deepEqual(s.scores, [3, 2]);
  g.act(s, 'a', { type: 'next' });
  assert.equal(s.round.team, 1);
});

test('teams: a bullseye blocks the side bet, and earns another go if behind', () => {
  const s = setup(4, 'teams');
  s.scores = [0, 7];
  play(s, 1, 'left');
  assert.deepEqual(s.scores, [4, 7]);
  g.act(s, 'a', { type: 'next' });
  assert.equal(s.round.team, 0);
  assert.equal(s.round.giver, 'c');
});

test('teams: first to ten wins, but a tie plays on', () => {
  const s = setup(4, 'teams');
  s.scores = [7, 9];
  play(s, 5, 'left');
  assert.deepEqual(s.scores, [10, 10]);
  g.act(s, 'a', { type: 'next' });
  assert.equal(s.phase, 'clue');
  play(s, 5, 'right');
  g.act(s, 'a', { type: 'next' });
  assert.equal(s.phase, 'done');
  assert.deepEqual(s.scores, [10, 13]);
});
