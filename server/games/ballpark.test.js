const test = require('node:test');
const assert = require('node:assert');
const g = require('./ballpark');
const { calc, words, digits, times } = require('../../public/games/ballpark-calc');

const two = () => g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
const answerOf = game => game.question.answer;

test('every question is complete, unique and usable', () => {
  assert.ok(g.QUESTIONS.length >= 100);
  for (const q of g.QUESTIONS) {
    assert.ok(q.q.endsWith('?') && q.q.length <= 130, q.q);
    assert.ok(Number.isFinite(q.answer) && q.answer >= 30, q.q);
    assert.ok(q.unit && q.unit.length <= 14, q.q);
    assert.ok(q.how && q.how.length <= 140, `${q.q} (${q.how?.length})`);
  }
  assert.equal(new Set(g.QUESTIONS.map(q => q.id)).size, g.QUESTIONS.length);
  assert.equal(new Set(g.QUESTIONS.map(q => q.q.toLowerCase())).size, g.QUESTIONS.length);
});

test('half and double are both twice off, and wild guesses are capped', () => {
  const game = two();
  g.act(game, 'a', { type: 'go' });
  const n = answerOf(game);
  g.act(game, 'a', { type: 'guess', value: n / 2 });
  g.act(game, 'b', { type: 'guess', value: n * 2 });
  assert.deepEqual(game.rounds[0].scores, { a: 2, b: 2 });
  g.act(game, 'a', { type: 'go' });
  g.act(game, 'a', { type: 'guess', value: answerOf(game) });
  g.act(game, 'b', { type: 'guess', value: 1e30 });
  assert.deepEqual(game.rounds[1].scores, { a: 1, b: 10 });
  assert.deepEqual(g.viewFor(game, 'a').averages, { a: 1.5, b: 6 });
});

test('the answer and other guesses stay hidden until everyone is in', () => {
  const game = two();
  g.act(game, 'a', { type: 'go' });
  g.act(game, 'a', { type: 'guess', value: 1234567.891 });
  const view = g.viewFor(game, 'b');
  assert.deepEqual(Object.keys(view.question).sort(), ['id', 'q', 'unit']);
  assert.ok(!JSON.stringify(view).includes('1234567.891'));
  assert.deepEqual(view.locked, ['a']);
  assert.equal(g.viewFor(game, 'a').myGuess, 1234567.891);
});

test('bad guesses are refused', () => {
  const game = two();
  assert.throws(() => g.act(game, 'a', { type: 'guess', value: 5 }));
  g.act(game, 'a', { type: 'go' });
  for (const value of [0, -1, NaN, Infinity, '12', null, 1e31]) assert.throws(() => g.act(game, 'a', { type: 'guess', value }));
  assert.throws(() => g.act(game, 'nobody', { type: 'guess', value: 5 }));
});

test('a locked-in player can move on without someone who left', () => {
  const game = two();
  g.act(game, 'a', { type: 'go' });
  assert.throws(() => g.act(game, 'a', { type: 'finish' }));
  g.act(game, 'a', { type: 'guess', value: answerOf(game) });
  g.act(game, 'a', { type: 'finish' });
  assert.equal(game.phase, 'reveal');
  assert.deepEqual(game.rounds[0].scores, { a: 1, b: 10 });
});

test('questions anyone has seen are skipped until there are no others, then play still works', () => {
  const game = g.createGame([{ id: 'a', name: 'A' }]);
  const spare = g.QUESTIONS[7].id;
  g.act(game, 'a', { type: 'seen', ids: [...g.QUESTIONS.map(q => q.id).filter(id => id !== spare), 'junk', 4] });
  g.act(game, 'a', { type: 'go' });
  assert.equal(game.question.id, spare);
  const ids = [];
  while (game.phase !== 'done') {
    ids.push(game.question.id);
    g.act(game, 'a', { type: 'guess', value: 10 });
    if (game.phase === 'reveal') g.act(game, 'a', { type: 'go' });
  }
  assert.equal(new Set(ids).size, g.ROUNDS);
  g.act(game, 'a', { type: 'restart' });
  assert.equal(game.phase, 'ask');
  assert.equal(game.rounds.length, 0);
});

test('the guess box does sums', () => {
  assert.equal(calc('60 × 24'), 1440);
  assert.equal(calc('2+3*4'), 14);
  assert.equal(calc('(2+3)*4'), 20);
  assert.equal(calc('1.5m/300k'), 5);
  assert.equal(calc('2B'), 2e9);
  assert.equal(calc('1,000,000'), 1e6);
  assert.equal(calc('10−4−3'), 3);
  assert.equal(calc('100÷5÷2'), 10);
  assert.equal(calc('3(4+1)'), 15);
  // Half-typed sums show the total so far.
  assert.equal(calc('60 ×'), 60);
  assert.equal(calc('(5+2'), 7);
  assert.equal(calc('(5+'), 5);
  for (const bad of ['', '×', '1..2', 'abc', '5)', '1/0', '1 q 2']) assert.equal(calc(bad), null, bad);
});

test('numbers read well', () => {
  assert.equal(words(950), '');
  assert.equal(words(1234567), '1.23 million');
  assert.equal(words(999999999), '1 billion');
  assert.equal(words(43252003274489856000), '43.3 quintillion');
  assert.equal(digits(1234567.4), '1,234,567');
  assert.equal(digits(2.5), '2.5');
  assert.equal(digits(1e30).replace(/[^0-9]/g, '').length, 31);
  assert.equal(times(1), '1×');
  assert.equal(times(1.453), '1.45×');
  assert.equal(times(38.2), '38×');
});

test('the notepad works out each line', () => {
  const { notes } = require('../../public/games/ballpark-calc.js');
  const check = (text, want) => assert.deepStrictEqual(notes(text).map(v => v && +v.toPrecision(10)), want, text);
  check('people = 1.4 billion\ncups a day = 2\npeople × cups a day', [1.4e9, 2, 2.8e9]);
  check('2 cups × 365 days\n× 10%\n\n/ 2', [730, 73, null, 36.5]);
  check('Cups: 3\n5 cups x 2\nCUPS + 1', [3, 10, 4]);
  check('10% of 1,400,000', [140000]);
  check('3 cups/day × 365-day year', [1095]);
  check('just thinking\nnote: ask Sam\n- 5kg bags', [null, null, 5]);
  check('60x24\n5 × 2 =\n300m (a guess) / 2', [1440, 10, 1.5e8]);
  check('3 or 4\n5 / 0\n(2 + 3', [null, null, 5]);
  check('people = 10\npeople = people × 2\npeople / 4', [10, 20, 5]);
});
