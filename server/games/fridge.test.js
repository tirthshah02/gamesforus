const test = require('node:test');
const assert = require('node:assert');
const g = require('./fridge');

const setup = (n, options) => {
  const s = g.createGame([...'abcdefgh'].slice(0, n).map(id => ({ id, name: id.toUpperCase() })), options);
  g.act(s, 'a', { type: 'deal' });
  return s;
};
const start = (s, word) => {
  s.turn.options[0] = word;
  g.act(s, s.turn.drawer, { type: 'pick', i: 0 });
};
const say = (s, who, text) => g.act(s, who, { type: 'guess', text });
const pen = (s, who, m) => g.live(s, who, { turn: s.turnNo, ...m });

test('words: enough, no repeats, short enough to fit', () => {
  assert.ok(g.WORDS.length >= 400);
  const seen = new Set();
  for (const w of g.WORDS) {
    assert.ok(w.length <= g.WORD_MAX, `too long: ${w}`);
    assert.ok(!seen.has(g.squash(w)), `repeat: ${w}`);
    seen.add(g.squash(w));
  }
});

test('guesses: right, close, giving it away, wrong', () => {
  assert.equal(g.check(' Icecream', 'ice cream'), 'right');
  assert.equal(g.check('tshirt', 'T-shirt'), 'right');
  assert.equal(g.check('buttefrly', 'butterfly'), 'close');
  assert.equal(g.check('is it a cat?', 'cat'), 'inside');
  assert.equal(g.check('catch', 'cat'), 'wrong');
  assert.equal(g.check('dog', 'cat'), 'wrong');
  assert.equal(g.check('cap', 'cat'), 'wrong');
});

test('only the artist sees the choices and the word', () => {
  const s = setup(3);
  assert.equal(g.viewFor(s, 'a').turn.options.length, 3);
  assert.equal(g.viewFor(s, 'b').turn.options, null);
  assert.throws(() => g.act(s, 'b', { type: 'pick', i: 0 }), /not your turn/);
  start(s, 'T-shirt');
  assert.deepEqual(g.viewFor(s, 'b').turn.letters, [null, '-', null, null, null, null, null]);
  assert.equal(g.viewFor(s, 'a').turn.letters.join(''), 'T-shirt');
  assert.ok(!JSON.stringify(g.viewFor(s, 'b')).includes('shirt'));
});

test('guessing scores, hides the answer, and ends the turn when everyone has it', () => {
  const s = setup(3);
  start(s, 'butterfly');
  assert.throws(() => say(s, 'a', 'hello'), /while you draw/);
  say(s, 'b', 'butterfli');
  assert.ok(g.viewFor(s, 'b').feed.some(l => l.kind === 'close'));
  assert.ok(!g.viewFor(s, 'c').feed.some(l => l.kind === 'close'));
  say(s, 'b', 'it is a butterfly');
  assert.ok(!JSON.stringify(g.viewFor(s, 'c')).includes('butterfly'));
  say(s, 'b', 'Butterfly');
  say(s, 'b', 'easy butterfly');
  assert.ok(!JSON.stringify(g.viewFor(s, 'c')).includes('butterfly'));
  assert.ok(g.viewFor(s, 'a').feed.some(l => l.text === 'easy butterfly'));
  assert.equal(s.phase, 'draw');
  s.endsAt = Date.now() + 40000; // half the time gone
  say(s, 'c', 'butterfly');
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(s.players.map(p => p.score), [80, 100, 60]);
  assert.ok(s.endsAt - Date.now() <= 2000); // no waiting once everyone has it
});

test('someone who dropped off does not hold up the turn', () => {
  const s = setup(3);
  start(s, 'cat');
  assert.throws(() => g.act(s, 'b', { type: 'skip' }), /still here/);
  g.presence(s, ['a', 'b']);
  say(s, 'b', 'cat');
  assert.equal(s.phase, 'reveal');
  g.tick(s, s.endsAt);
  assert.equal(s.turn.drawer, 'b');
  g.presence(s, ['a', 'c']);
  g.act(s, 'a', { type: 'skip' });
  assert.equal(s.turn.drawer, 'c');
});

test('the clock: picks a word, gives letters, ends the turn, moves on', () => {
  const s = setup(2, { rounds: 1, seconds: 60 });
  g.tick(s, s.endsAt - 1);
  assert.equal(s.phase, 'choose');
  s.turn.options = ['elephant', 'elephant', 'elephant'];
  g.tick(s, s.endsAt);
  assert.equal(s.phase, 'draw');
  assert.ok(g.deadline(s) < s.endsAt);
  g.tick(s, g.deadline(s));
  assert.equal(g.viewFor(s, 'b').turn.letters.filter(Boolean).length, 1);
  g.tick(s, s.endsAt - 1);
  assert.equal(g.viewFor(s, 'b').turn.letters.filter(Boolean).length, 2);
  g.tick(s, s.endsAt);
  assert.equal(s.phase, 'reveal');
  assert.equal(g.viewFor(s, 'b').turn.letters.join(''), 'elephant');
  g.tick(s, s.endsAt);
  assert.equal(s.turn.drawer, 'b');
  start(s, 'cat');
  say(s, 'a', 'cat');
  g.tick(s, s.endsAt);
  assert.equal(s.phase, 'done');
  assert.equal(g.deadline(s), null);
  assert.equal(s.players[0].score, s.players[1].score); // two players share a score
  g.act(s, 'a', { type: 'restart' });
  assert.equal(s.turn.drawer, 'b');
  assert.equal(s.players[0].score, 0);
});

test('pen: kept, passed on, undone, and only from the artist', () => {
  const s = setup(2);
  assert.deepEqual(pen(s, 'a', { t: 'line', c: 1, w: 1, p: [1, 1] }), {});
  start(s, 'cat');
  assert.deepEqual(pen(s, 'b', { t: 'line', c: 1, w: 1, p: [1, 1] }), {});
  assert.deepEqual(pen(s, 'a', { t: 'more', p: [1, 1] }), {});
  const { relay } = pen(s, 'a', { t: 'line', c: 1, w: 1, p: [-5, 2000] });
  assert.deepEqual(relay, { turn: 0, t: 'line', c: 1, w: 1, p: [0, 900] });
  pen(s, 'a', { t: 'more', p: [10.4, 20, 30, 40] });
  pen(s, 'a', { t: 'fill', c: 3, x: 5, y: 5 });
  assert.equal(s.turn.ops.length, 2);
  assert.deepEqual(s.turn.ops[0].p, [0, 900, 10, 20, 30, 40]);
  pen(s, 'a', { t: 'undo' });
  assert.deepEqual(g.live(s, 'b', { t: 'sync' }).reply.ops, s.turn.ops);
  for (const bad of [{ t: 'line', c: 99, w: 0, p: [1, 1] }, { t: 'line', c: 1, w: 0, p: [1] }, { t: 'line', c: 1, w: 0, p: ['x', 1] }, { t: 'fill', c: 1 }, { t: 'what' }]) {
    assert.deepEqual(pen(s, 'a', bad), {});
  }
  say(s, 'b', 'cat');
  assert.equal(s.pictures.length, 1);
  assert.deepEqual(g.live(s, 'b', { t: 'gallery' }).reply.pictures, []); // not until the end
});

test("the host's own words come up, and bad settings are ignored", () => {
  const s = setup(2, { rounds: 99, seconds: 'x', words: 'Our cat,  our cat\nThat trip to Goa, ' + 'x'.repeat(60) });
  assert.deepEqual(s.own, ['Our cat', 'That trip to Goa']);
  assert.equal(s.rounds, 3);
  assert.equal(s.seconds, 80);
  assert.ok(s.turn.options.includes('Our cat') && s.turn.options.includes('That trip to Goa'));
});
