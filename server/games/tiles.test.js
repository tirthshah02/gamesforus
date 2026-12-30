const test = require('node:test');
const assert = require('node:assert');
const g = require('./tiles');

let now = 1_000_000;
g.clock.now = () => now;

const setup = () => g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
const live = s => { g.go(s); now = s.showUntil; return s; };
const blank = s => s.wall.target.map(() => null);

test('walls have the right size, tile count and kinds', () => {
  for (const level of g.LEVELS) for (let i = 0; i < 50; i++) {
    const w = g.makeWall(level);
    const laid = w.target.filter(t => t !== null);
    assert.equal(w.target.length, level.size ** 2);
    assert.equal(laid.length, level.tiles);
    assert.equal(w.shapes.length, level.shapes);
    assert.equal(w.colours.length, level.colours);
    assert.ok(laid.every(t => w.shapes.includes(Math.floor(t / 5)) && w.colours.includes(t % 5)));
  }
});

test('half a tile for the symbol, half for the colour, only in the right place', () => {
  const target = [0, null, 7, null]; // symbol 0 colour 0; symbol 1 colour 2
  assert.equal(g.score([0, null, 7, null], target), 100);
  assert.equal(g.score([0, null, null, null], target), 50);
  assert.equal(g.score([3, null, 7, null], target), 75); // right symbol, wrong colour
  assert.equal(g.score([0, null, 2, null], target), 75); // right colour, wrong symbol
  assert.equal(g.score([null, 0, null, 7], target), 0);
});

test('the pattern is only visible while it is on show', () => {
  const s = setup();
  assert.equal(g.viewFor(s, 'a').phase, 'ready');
  g.go(s);
  const v = g.viewFor(s, 'a');
  assert.equal(v.phase, 'show');
  assert.deepEqual(v.wall.target, s.wall.target);
  assert.equal(v.showLeft, g.LEAD_MS + g.LEVELS[0].showMs);
  assert.throws(() => g.guess(s, 'a', blank(s)), /Wait/);
  now = s.showUntil;
  const w = g.viewFor(s, 'b');
  assert.equal(w.phase, 'guess');
  assert.equal(w.wall.target, null);
  assert.ok(!JSON.stringify(w).includes(JSON.stringify(s.wall.target)));
});

test('pressing go twice does not change the wall', () => {
  const s = setup();
  g.go(s);
  const w = s.wall;
  g.go(s);
  assert.equal(s.wall, w);
});

test('guesses stay hidden until everyone locks in, then score', () => {
  const s = live(setup());
  const target = [...s.wall.target];
  g.guess(s, 'a', target);
  assert.deepEqual(g.viewFor(s, 'a').myGuess, target);
  assert.equal(g.viewFor(s, 'b').myGuess, null);
  assert.deepEqual(g.viewFor(s, 'b').ready, ['a']);
  g.unguess(s, 'a');
  assert.deepEqual(g.viewFor(s, 'b').ready, []);
  g.guess(s, 'a', target);
  g.guess(s, 'b', blank(s));
  const v = g.viewFor(s, 'b');
  assert.equal(v.phase, 'reveal');
  assert.deepEqual(v.rounds[0].target, target);
  assert.deepEqual(v.totals, { a: 100, b: 0 });
});

test('every wall, then done; play again resets', () => {
  const s = setup();
  g.LEVELS.forEach(() => {
    live(s);
    const cells = blank(s);
    g.guess(s, 'a', cells);
    g.guess(s, 'b', cells);
  });
  assert.equal(s.phase, 'done');
  g.viewFor(s, 'a');
  g.go(s);
  assert.equal(s.phase, 'done');
  g.restart(s);
  assert.equal(s.phase, 'ready');
  assert.equal(s.rounds.length, 0);
});

test('rejects nonsense walls and too many tiles', () => {
  const s = live(setup());
  assert.throws(() => g.guess(s, 'a', undefined), /not a wall/);
  assert.throws(() => g.guess(s, 'a', [1, 2]), /not a wall/);
  assert.throws(() => g.guess(s, 'a', blank(s).fill(25)), /not a wall/);
  assert.throws(() => g.guess(s, 'a', blank(s).fill('1')), /not a wall/);
  assert.throws(() => g.guess(s, 'a', blank(s).fill(1)), /Only 4 tiles/);
  assert.throws(() => g.guess(s, 'z', blank(s)), /not in this game/);
});

test('one player: each lock-in reveals straight away', () => {
  const s = g.createGame([{ id: 'a', name: 'A' }]);
  g.LEVELS.forEach((_, i) => {
    live(s);
    g.guess(s, 'a', s.wall.target);
    assert.equal(s.phase, i === g.LEVELS.length - 1 ? 'done' : 'reveal');
  });
  assert.equal(g.viewFor(s, 'a').totals.a, 100 * g.LEVELS.length);
});
