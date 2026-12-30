const test = require('node:test');
const assert = require('node:assert');
const g = require('./colour');

let now = 1_000_000;
g.clock.now = () => now;

const setup = () => g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
const live = s => { g.go(s); now += g.SHOW_MS; return s; };

test('colour maths', () => {
  assert.deepEqual(g.hslToRgb(0, 100, 50), [255, 0, 0]);
  assert.deepEqual(g.hslToRgb(240, 100, 50), [0, 0, 255]);
  assert.deepEqual(g.hslToRgb(0, 0, 100), [255, 255, 255]);
  assert.equal(g.hex([255, 0, 16]), '#ff0010');
  assert.equal(g.score('#3366cc', '#3366cc'), 100);
  assert.ok(g.score('#3366cc', '#3a6bd0') > 85);
  assert.ok(g.score('#3366cc', '#cc6633') < 20);
});

test('the colour is only visible while it is on show', () => {
  const s = setup();
  assert.equal(g.viewFor(s, 'a').phase, 'ready');
  g.go(s);
  const v = g.viewFor(s, 'a');
  assert.equal(v.phase, 'show');
  assert.match(v.target, /^#[0-9a-f]{6}$/);
  assert.equal(v.showLeft, g.SHOW_MS);
  now += g.SHOW_MS;
  const w = g.viewFor(s, 'b');
  assert.equal(w.phase, 'guess');
  assert.equal(w.target, null);
  assert.ok(!JSON.stringify(w).includes(s.target));
});

test('no guessing while the colour is still on show', () => {
  const s = setup();
  g.go(s);
  assert.throws(() => g.guess(s, 'a', { h: 1, s: 2, l: 3 }), /Wait/);
});

test('pressing go twice does not change the colour', () => {
  const s = setup();
  g.go(s);
  const t = s.target;
  g.go(s);
  assert.equal(s.target, t);
});

test('guesses stay hidden until everyone locks in, then score', () => {
  const s = live(setup());
  const target = s.target;
  g.guess(s, 'a', { h: 10, s: 50, l: 50 });
  assert.deepEqual(g.viewFor(s, 'a').myGuess, { h: 10, s: 50, l: 50 });
  assert.equal(g.viewFor(s, 'b').myGuess, null);
  assert.deepEqual(g.viewFor(s, 'b').ready, ['a']);
  assert.equal(s.rounds.length, 0);
  g.unguess(s, 'a');
  assert.deepEqual(g.viewFor(s, 'b').ready, []);
  g.guess(s, 'a', { h: 10, s: 50, l: 50 });
  g.guess(s, 'b', { h: 200, s: 80, l: 30 });
  assert.equal(s.rounds.length, 1);
  const r = s.rounds[0];
  assert.equal(r.target, target);
  assert.equal(r.guesses.a, g.hex(g.hslToRgb(10, 50, 50)));
  assert.equal(r.scores.a, g.score(r.guesses.a, target));
  assert.equal(g.viewFor(s, 'a').phase, 'reveal');
  assert.equal(g.viewFor(s, 'a').totals.b, r.scores.b);
});

test('five rounds, then done; play again resets', () => {
  const s = setup();
  for (let i = 0; i < g.ROUNDS; i++) {
    live(s);
    g.guess(s, 'a', { h: 0, s: 0, l: 50 });
    g.guess(s, 'b', { h: 0, s: 0, l: 50 });
  }
  assert.equal(s.phase, 'done');
  assert.equal(g.viewFor(s, 'a').roundNo, g.ROUNDS);
  g.go(s);
  assert.equal(s.phase, 'done');
  g.restart(s);
  assert.equal(s.rounds.length, 0);
  assert.equal(s.phase, 'ready');
});

test('rejects nonsense colours', () => {
  const s = live(setup());
  assert.throws(() => g.guess(s, 'a', { h: 10, s: 500, l: 50 }), /not a colour/);
  assert.throws(() => g.guess(s, 'a', { h: 'x', s: 5, l: 50 }), /not a colour/);
  assert.throws(() => g.guess(s, 'z', { h: 1, s: 5, l: 50 }), /not in this game/);
});

test('one player: each lock-in reveals straight away', () => {
  const s = g.createGame([{ id: 'a', name: 'A' }]);
  for (let i = 0; i < g.ROUNDS; i++) {
    live(s);
    g.guess(s, 'a', { h: 0, s: 0, l: 50 });
    assert.equal(s.phase, i === g.ROUNDS - 1 ? 'done' : 'reveal');
  }
});

test('colours in a game never look alike', () => {
  for (let n = 0; n < 200; n++) {
    const used = [];
    for (let i = 0; i < g.ROUNDS; i++) used.push(g.randomTarget(used));
    used.forEach((c, i) => used.slice(0, i).forEach(d => assert.ok(g.distance(c, d) >= g.MIN_APART, `${c} ${d}`)));
  }
});

test('names arrive with the finished round, not before', () => {
  const s = live(setup());
  g.guess(s, 'a', { h: 0, s: 100, l: 50 });
  assert.ok(!JSON.stringify(g.viewFor(s, 'b')).includes('names'));
  g.guess(s, 'b', { h: 0, s: 0, l: 100 });
  const r = g.viewFor(s, 'b').rounds[0];
  assert.equal(r.names[r.guesses.a], 'Red');
  assert.equal(r.names[r.guesses.b], 'White');
  assert.ok(r.names[r.target]);
});

test('scoring matches how close colours look', () => {
  // Published CIEDE2000 check values (Sharma et al.)
  const near = (args, want) => assert.ok(Math.abs(g.ciede2000(...args) - want) < 0.0001, `${g.ciede2000(...args)} ≠ ${want}`);
  near([50, 2.6772, -79.7751, 50, 0, -82.7485], 2.0425);
  near([50, 2.5, 0, 73, 25, -18], 27.1492);
  near([50, 2.5, 0, 50, 0, -2.5], 4.3065);
  near([60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387], 1.2644);
  // a visible but near miss on a vivid pink; it used to get 49
  const pink = g.score('#d60a96', '#e123ce');
  assert.ok(pink >= 70 && pink <= 80, String(pink));
  assert.ok(g.score('#7a3fa0', '#e123ce') < 55);
  assert.ok(g.score('#33a0a0', '#3366cc') < 20);
});
