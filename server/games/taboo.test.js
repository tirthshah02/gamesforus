const test = require('node:test');
const assert = require('node:assert');
const g = require('./taboo');
const { broken, check, squash } = require('./taboo-words');

let now = 1_000_000;
g.clock.now = () => now;
const act = (s, id, type, more) => g.act(s, id, { type, n: s.card && s.card.n, ...more });
const pass = (s, ms) => { now += ms; g.tick(s); };
const setup = opts => {
  const s = g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], opts);
  act(s, 'a', 'deal');
  pass(s, g.LEAD_MS);
  return s;
};
const right = s => act(s, 'b', 'guess', { text: s.card.word });

test('every card has a word and five different banned words', () => {
  assert.ok(g.CARDS.length >= 200);
  assert.equal(new Set(g.CARDS.map(c => squash(c.word))).size, g.CARDS.length);
  for (const c of g.CARDS) {
    assert.ok(c.word.length <= 22 && c.category, c.word);
    assert.equal(c.banned.length, 5, c.word);
    assert.equal(new Set(c.banned.map(squash)).size, 5, c.word);
    for (const b of c.banned) assert.ok(b && b.length <= 18 && !check(b, c.word).startsWith('right'), `${c.word}: ${b}`);
  }
});

test('the buzzer hears banned words in every form', () => {
  const card = { word: 'Toaster', banned: ['bread', 'bake', 'ice cream', 'sun', 'baby'] };
  for (const [text, said] of [
    ['it makes BREAD!', 'bread'], ['breads', 'bread'], ['b r e a d', 'bread'], ['gingerbread', 'bread'],
    ['baking', 'bake'], ['the baker baked', 'bake'], ['toasters', 'Toaster'], ['you toast with it', 'Toaster'],
    ['ice-cream', 'ice cream'], ['icecream', 'ice cream'], ['ice creams', 'ice cream'], ['sunshine', 'sun'], ['sunny', 'sun'], ['babies', 'baby'],
  ]) assert.equal(broken(text, card), said, text);
  for (const text of ['a warm slot machine', 'ice cold', 'cream', 'sung', 'bak', 'broad', 'you have it at breakfast', 'sundry']) assert.equal(broken(text, card), null, text);
});

test('the buzzer leaves innocent words alone', () => {
  const card = { word: 'The Lion King', banned: ['rain', 'ring', 'corn', 'car', 'but'] };
  for (const text of ['train', 'bring a string', 'corner', 'carpet', 'butter', 'the', 'cooking', 'cartoon', 'care', 'starring', 'sharing']) assert.equal(broken(text, card), null, text);
  for (const text of ['lions', 'a king', 'rainbow', 'raining', 'popcorn']) assert.ok(broken(text, card), text);
});

test('guesses forgive articles, plurals and a slip', () => {
  for (const [a, b] of [['lion king', 'The Lion King'], ['deja vu', 'Déjà vu'], ['spiderman', 'Spider-Man'], ['is it a key', 'Key'], ['balloons', 'Balloon'], ['umbrela', 'Umbrella']]) assert.equal(check(a, b), 'right', a);
  assert.equal(check('bech', 'Beach'), 'close');
  assert.equal(check('monkey', 'Key'), 'wrong');
  assert.equal(check('the', 'The Lion King'), 'wrong');
});

test('the guesser never sees the live card', () => {
  const s = setup();
  act(s, 'a', 'hint', { text: 'zzz' });
  const v = g.viewFor(s, 'b');
  assert.equal(v.card.word, null);
  assert.equal(v.card.banned, null);
  assert.deepEqual(v.card.chat, [{ kind: 'hint', text: 'zzz' }]);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(s.card.word)));
  assert.equal(g.viewFor(s, 'a').card.word, s.card.word);
});

test('right guesses score and bring the next card; a banned hint voids it', () => {
  const s = setup();
  const first = s.card.n;
  right(s); right(s);
  assert.equal(g.viewFor(s, 'a').score, 2);
  act(s, 'a', 'hint', { text: `it is ${s.card.banned[0]}` });
  assert.equal(s.log[2].how, 'buzz');
  assert.equal(s.log[2].said, s.log[2].banned[0]);
  right(s);
  assert.deepEqual([g.viewFor(s, 'a').score, g.viewFor(s, 'a').run, g.viewFor(s, 'a').best], [3, 1, 2]);
  // Late messages about an old card do nothing.
  act(s, 'a', 'skip', { n: first });
  act(s, 'a', 'hint', { n: first, text: s.card.word });
  act(s, 'b', 'pass', { n: first });
  assert.equal(s.log.length, 4);
});

test('skips run out, giving up does not, and each player keeps to their role', () => {
  const s = setup();
  for (let i = 0; i < g.SKIPS; i++) act(s, 'a', 'skip');
  assert.throws(() => act(s, 'a', 'skip'), /No skips/);
  for (let i = 0; i < 5; i++) act(s, 'b', 'pass');
  assert.equal(s.log.length, g.SKIPS + 5);
  assert.throws(() => act(s, 'b', 'skip'));
  assert.throws(() => act(s, 'a', 'pass'));
  assert.throws(() => act(s, 'a', 'guess', { text: s.card.word }));
  assert.throws(() => act(s, 'b', 'hint', { text: 'x' }));
  assert.throws(() => act(s, 'b', 'caught'));
});

test('rounds last a minute, roles swap, and time running out keeps the streak', () => {
  const s = setup({ rounds: 2 });
  right(s);
  pass(s, g.ROUND_MS - 1);
  assert.equal(s.phase, 'play');
  now += 1;
  right(s); // too late
  assert.equal(s.phase, 'recap');
  assert.deepEqual(s.log.map(c => c.how), ['got', 'time']);
  act(s, 'b', 'next'); act(s, 'a', 'next');
  assert.equal(s.phase, 'lead');
  assert.equal(g.viewFor(s, 'a').describer, 'b');
  pass(s, g.LEAD_MS);
  act(s, 'a', 'guess', { text: s.card.word });
  assert.equal(g.viewFor(s, 'a').best, 2);
  pass(s, g.ROUND_MS);
  act(s, 'a', 'next');
  assert.equal(s.phase, 'done');
  assert.equal(g.viewFor(s, 'b').log.length, 4);
  act(s, 'b', 'restart');
  assert.equal(g.viewFor(s, 'a').describer, 'b');
  assert.equal(g.viewFor(s, 'a').score, 0);
});

test('on a call the guesser is the buzzer', () => {
  const s = setup({ mode: 'call' });
  assert.throws(() => act(s, 'a', 'hint', { text: 'x' }));
  assert.throws(() => act(s, 'a', 'caught'));
  act(s, 'b', 'caught');
  assert.equal(s.log[0].how, 'buzz');
  right(s); right(s);
  pass(s, g.ROUND_MS);
  assert.throws(() => act(s, 'a', 'caught', { n: s.log[1].n }));
  act(s, 'b', 'caught', { n: s.log[1].n });
  assert.equal(g.viewFor(s, 'a').score, 1);
});

test('no card comes up twice until the whole deck has been used, even across games', () => {
  const s = setup({ rounds: 2 });
  const seen = new Set();
  while (seen.size < g.CARDS.length) {
    if (s.phase === 'play') { assert.ok(!seen.has(s.card.word)); seen.add(s.card.word); if (seen.size % 40) { act(s, s.players[1 - s.round % 2].id, 'pass'); continue; } pass(s, g.ROUND_MS); }
    else if (s.phase === 'recap') act(s, 'a', 'next');
    else if (s.phase === 'done') act(s, 'a', 'restart');
    else pass(s, g.LEAD_MS);
  }
});
