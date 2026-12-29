const test = require('node:test');
const assert = require('node:assert');
const g = require('./samemind');

const setup = () => g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);

test('words stay hidden until both have written one', () => {
  const s = setup();
  g.submit(s, 'a', 'Ball');
  assert.equal(g.viewFor(s, 'a').myWord, 'Ball');
  assert.equal(g.viewFor(s, 'b').myWord, null);
  assert.deepEqual(g.viewFor(s, 'b').ready, ['a']);
  assert.equal(s.rounds.length, 0);
  assert.ok(!JSON.stringify(g.viewFor(s, 'b')).includes('Ball'));
});

test('different words start a new round; same word wins', () => {
  const s = setup();
  g.submit(s, 'a', 'ball');
  g.submit(s, 'b', 't-shirt');
  assert.equal(s.rounds.length, 1);
  assert.equal(s.rounds[0].matched, false);
  assert.equal(s.done, false);
  assert.equal(g.viewFor(s, 'a').roundNo, 2);
  g.submit(s, 'a', 'Jersey');
  g.submit(s, 'b', ' jerseys ');
  assert.equal(s.done, true);
  assert.equal(s.rounds[1].matched, true);
  assert.throws(() => g.submit(s, 'a', 'more'), /over/);
});

test('words already said cannot be used again', () => {
  const s = setup();
  g.submit(s, 'a', 'ball');
  g.submit(s, 'b', 'T-Shirt');
  assert.throws(() => g.submit(s, 'a', 'tshirt'), /already said/);
  assert.throws(() => g.submit(s, 'b', 'Balls'), /already said/);
});

test('matching ignores case, spaces, hyphens and accents', () => {
  assert.ok(g.same('T-Shirt', 't shirt'));
  assert.ok(g.same('Café', 'cafe'));
  assert.ok(g.same('box', 'boxes'));
  assert.ok(!g.same('ball', 'bell'));
  assert.ok(g.same('पानी', 'पानी'));
});

test('change your word before the reveal, and play again', () => {
  const s = setup();
  g.submit(s, 'a', 'cat');
  g.unsubmit(s, 'a');
  assert.deepEqual(g.viewFor(s, 'b').ready, []);
  g.submit(s, 'a', 'dog');
  g.submit(s, 'b', 'dog');
  assert.equal(s.done, true);
  g.restart(s);
  assert.equal(s.done, false);
  assert.equal(s.rounds.length, 0);
});

test('rejects empty and overlong words', () => {
  const s = setup();
  assert.throws(() => g.submit(s, 'a', '  - '), /Enter a word/);
  assert.throws(() => g.submit(s, 'a', 'x'.repeat(40)), /under/);
});
