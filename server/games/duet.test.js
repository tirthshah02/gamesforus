const test = require('node:test');
const assert = require('node:assert');
const g = require('./duet');

const act = (s, id, type, more) => g.act(s, id, { type, ...more });
const setup = () => {
  const s = g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  s.giver = 'a';
  return s;
};
const clue = (s, number = 1) => act(s, s.giver, 'clue', { clue: 'zzyzx', number });
const guesser = s => (s.giver === 'a' ? 'b' : 'a');
// An untried word with this role on the clue giver's key.
const pick = (s, role) => s.keys[s.giver].findIndex((k, i) => k === role && !s.found.includes(i) && !s.misses[s.giver].includes(i));
const guess = (s, role) => act(s, guesser(s), 'guess', { index: pick(s, role) });

test('every word pack is sound', () => {
  assert.ok(g.PACKS.classic.words.length >= 390);
  for (const [id, { name, words }] of Object.entries(g.PACKS)) {
    assert.ok(name, id);
    assert.ok(words.length >= 25, id);
    assert.equal(new Set(words.map(w => w.toLowerCase())).size, words.length, `${id} has a repeat`);
    for (const w of words) assert.ok(w === w.trim() && w && w.split(' ').every(p => p.length <= 12), `${id}: "${w}"`);
  }
});

test('keys overlap: 15 agents and 3 assassins between them', () => {
  for (let n = 0; n < 50; n++) {
    const s = setup();
    const { a, b } = s.keys;
    const count = f => a.filter((_, i) => f(a[i], b[i])).length;
    assert.equal(new Set(s.words).size, 25);
    assert.equal(count(x => x === 'agent'), 9);
    assert.equal(count((_, y) => y === 'agent'), 9);
    assert.equal(count((x, y) => x === 'agent' || y === 'agent'), 15);
    assert.equal(count((x, y) => x === 'assassin' || y === 'assassin'), 3);
    assert.equal(count((x, y) => [x, y].includes('agent') && [x, y].includes('assassin')), 0);
  }
});

test('the partner’s key is never sent before the game ends', () => {
  const s = setup();
  // The view must not change with anything unrevealed on the partner's key.
  const before = JSON.stringify(g.viewFor(s, 'a'));
  const real = s.keys.b;
  s.keys.b = [...real].reverse();
  assert.equal(JSON.stringify(g.viewFor(s, 'a')), before);
  s.keys.b = real;
  assert.equal(g.viewFor(s, 'a').partnerKey, null);
  clue(s);
  guess(s, 'assassin');
  assert.deepEqual(g.viewFor(s, 'a').partnerKey, real);
});

test('an agent lets you go on, a neutral ends the turn', () => {
  const s = clue(setup(), 2);
  guess(s, 'agent');
  assert.equal(s.phase, 'guess');
  const miss = pick(s, 'neutral');
  guess(s, 'neutral');
  assert.equal(s.turnsUsed, 1);
  assert.equal(s.giver, 'b');
  assert.equal(s.phase, 'clue');
  assert.deepEqual(s.log[0].guesses.map(x => x.result), ['agent', 'neutral']);
  // Neutral on A's key only: the same word is still open to A, and B can't retry it.
  s.keys.b[miss] = 'agent';
  clue(s);
  act(s, 'a', 'guess', { index: miss });
  assert.ok(s.found.includes(miss));
});

test('you can’t retry a word on the same key, or a found one', () => {
  const s = clue(setup());
  const miss = pick(s, 'neutral');
  guess(s, 'neutral');
  clue(s); guess(s, 'neutral');
  clue(s);
  assert.throws(() => act(s, 'b', 'guess', { index: miss }), /already tried/);
  const hit = pick(s, 'agent');
  guess(s, 'agent');
  assert.throws(() => act(s, 'b', 'guess', { index: hit }), /already found/);
});

test('an assassin loses at once', () => {
  const s = clue(setup());
  guess(s, 'assassin');
  assert.equal(s.result.reason, 'assassin');
  assert.equal(s.phase, 'over');
  assert.throws(() => clue(s), /not time/);
});

test('nine turns without all the agents is a loss', () => {
  const s = setup();
  for (let i = 0; i < 9; i++) { clue(s); guess(s, 'agent'); act(s, guesser(s), 'stop'); }
  assert.deepEqual(s.result, { won: false, reason: 'turns' });
  assert.equal(s.turnsUsed, 9);
});

test('finding all 15 wins, and a finished key hands the clues over', () => {
  const s = setup();
  clue(s, 9);
  for (let i = 0; i < 9; i++) guess(s, 'agent');
  assert.equal(s.giver, 'b'); // A's key is done, so the turn ended by itself
  clue(s); guess(s, 'neutral');
  assert.equal(s.giver, 'b'); // A has no clues left to give
  clue(s, 6);
  for (let i = 0; i < 6; i++) guess(s, 'agent');
  assert.deepEqual(s.result, { won: true });
  assert.equal(s.turnsUsed, 3);
});

test('clues and turns are checked', () => {
  const s = setup();
  const say = (c, number = 1, id = 'a') => () => act(s, id, 'clue', { clue: c, number });
  assert.throws(say('two words'), /One word/);
  assert.throws(say('  '), /Enter a clue/);
  assert.throws(say(s.words[0] + 's'), /on the board/);
  assert.throws(say('fine', 0), /1 to 9/);
  assert.throws(say('fine', 10), /1 to 9/);
  assert.throws(say('fine', '2'), /1 to 9/);
  assert.throws(say('fine', 1, 'b'), /partner/);
  assert.throws(() => act(s, 'b', 'guess', { index: 0 }), /Wait/);
  say('fine')();
  assert.throws(() => act(s, 'a', 'guess', { index: 0 }), /partner/);
  assert.throws(() => act(s, 'b', 'guess', { index: 25 }), /Pick a word/);
  assert.throws(() => act(s, 'b', 'stop'), /at least one/);
});

test('playing again deals new words', () => {
  const s = setup();
  const first = s.words, starter = s.starter;
  assert.throws(() => act(s, 'a', 'again'), /Finish/);
  clue(s); guess(s, 'assassin');
  act(s, 'b', 'again');
  assert.equal(s.words.filter(w => first.includes(w)).length, 0);
  assert.equal(s.starter, 1 - starter);
  for (let i = 0; i < 40; i++) { s.phase = 'over'; act(s, 'a', 'again'); assert.equal(new Set(s.words).size, 25); }
});
