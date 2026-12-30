const test = require('node:test');
const assert = require('node:assert');
const g = require('./bomb');
const { GLYPHS } = require('../../public/games/bomb/glyphs');
const { wires, symbols, keypad } = g.TYPES;

let now = 1_000_000, seeds = 0;
g.clock.now = () => now;
g.clock.seed = () => `seed ${seeds++}`;
const act = (s, id, type, more) => g.act(s, id, { type, ...more });
const start = (level = 'easy') => {
  const s = g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  act(s, 'a', 'level', { level });
  return act(s, 'a', 'go');
};
// Every press that solves module i, in order.
const solution = (s, i) => {
  const { bomb, modules, books } = s.live, m = modules[i], book = books[m.type];
  if (m.type === 'wires') return [wires.answer(m.state.wires, bomb, book)];
  if (m.type === 'symbols') return symbols.answer(m.state.glyphs, book);
  return [keypad.answer(m.state.model, bomb, book)];
};
const solve = (s, i) => solution(s, i).forEach(input => act(s, 'a', 'press', { module: i, input }));
const blunder = s => {
  const i = s.live.modules.findIndex(m => m.type === 'keypad');
  act(s, 'a', 'press', { module: i, input: solution(s, i)[0] === '0000' ? '1111' : '0000' });
};

test('the same seed builds the same bomb', () => {
  assert.deepEqual(g.makeBomb('x', 'hard'), g.makeBomb('x', 'hard'));
  assert.notDeepEqual(g.makeBomb('x', 'hard'), g.makeBomb('y', 'hard'));
});

test('bombs are well formed at every difficulty', () => {
  for (const [level, { modules: n }] of Object.entries(g.LEVELS)) for (let i = 0; i < 300; i++) {
    const { bomb, modules, books } = g.makeBomb(`${level}${i}`, level);
    assert.match(bomb.serial, /^[A-Z0-9]{5}\d$/);
    assert.ok(bomb.serial.match(/\d/g).length >= 2);
    assert.ok(bomb.batteries >= 0 && bomb.batteries <= 4);
    assert.equal(modules.length, n);
    assert.equal(new Set(modules.map(m => m.type)).size, 3);
    const models = modules.filter(m => m.type === 'keypad').map(m => m.state.model);
    assert.equal(new Set(models).size, models.length);
    for (const m of models) assert.match(keypad.answer(m, bomb, books.keypad), /^\d{4}$/);
  }
});

const pages = i => g.manualFor(g.makeBomb(`page${i}`, 'easy').books);
const linesOf = (manual, id) => manual.find(p => p.id === id).sections.flatMap(s => s.blocks.flatMap(b => b.steps || (b.columns || []).map(String)));

test('every round has a new manual', () => {
  for (let i = 0; i < 100; i++) for (const id of ['wires', 'symbols', 'keypad']) {
    const a = linesOf(pages(i), id), b = linesOf(pages(i + 1), id);
    assert.notDeepEqual(a, b);
    assert.ok(a.filter((line, k) => line === b[k]).length <= a.length / 2, `${id} ${i}`);
  }
  // The same players, two rounds running.
  const s = start(), before = g.viewFor(s, 'b').manual;
  now = g.deadline(s); g.tick(s);
  act(s, 'a', 'next'); act(s, 'a', 'go');
  assert.notDeepEqual(g.viewFor(s, 'a').manual, before);
});

test('manual lines are finished sentences, with none repeated on a page', () => {
  for (let i = 0; i < 300; i++) for (const id of ['wires', 'keypad']) for (const { title, blocks } of pages(i).find(p => p.id === id).sections) {
    const steps = blocks.flatMap(b => b.steps || []);
    assert.equal(new Set(steps).size, steps.length, title);
    for (const t of steps) { assert.match(t, /^[A-Z0-9].*\.$/); assert.doesNotMatch(t, /undefined|null|NaN|true|false/); }
  }
});

test('wires: whatever the rules, each comes up and names a real wire', () => {
  const { rngFrom } = g;
  for (let k = 0; k < 40; k++) {
    const book = wires.rules(rngFrom(`rules${k}`)), rng = rngFrom(`panels${k}`), seen = new Set();
    for (let i = 0; i < 3000; i++) {
      const { wires: w } = wires.generate(rng), bomb = { serial: String(rng.int(10)), batteries: rng.int(5) };
      assert.ok(w[wires.answer(w, bomb, book)]);
      seen.add(wires.ruleFor(w, bomb, book));
    }
    assert.equal(seen.size, 15);
  }
});

test('wires: worked examples', () => {
  const book = { 4: [
    { ask: ['none', 'blue'], casing: 'even', cut: ['nth', 1] },
    { ask: ['many', 'red'], casing: null, cut: ['lastOf', 'red'] },
    { ask: ['end', 0, 'white', 'black'], casing: null, cut: ['nth', 2] },
    { ask: ['pair'], casing: null, cut: ['lower'] },
    { ask: null, casing: null, cut: ['nth', 3] },
  ], 5: [{ ask: null, cut: ['nth', 4] }], 6: [{ ask: null, cut: ['nth', 0] }] };
  const odd = { serial: 'AB3CD5' }, even = { serial: 'AB3CD4' };
  assert.equal(wires.answer(['red', 'white', 'red', 'black'], even, book), 1);
  assert.equal(wires.answer(['red', 'white', 'red', 'black'], odd, book), 2);
  assert.equal(wires.answer(['white', 'red', 'blue', 'yellow'], odd, book), 2);
  assert.equal(wires.answer(['red', 'blue', 'blue', 'yellow'], odd, book), 2);
  assert.equal(wires.answer(['red', 'blue', 'white', 'yellow'], odd, book), 3);
  assert.deepEqual(wires.manual(book)[1].blocks[0].steps, [
    'If there are no blue wires and the last digit of the serial number is even, cut the second wire.',
    'If there are two or more red wires, cut the last red wire.',
    'If the first wire is white or black, cut the third wire.',
    'If two wires next to each other are the same colour, cut the lower one of the first such pair.',
    'If none of these fit, cut the last wire.']);
});

test('symbols: four glyphs always settle on one column', () => {
  for (let k = 0; k < 200; k++) {
    const columns = symbols.rules(g.rngFrom(`symbols${k}`));
    for (const c of columns) {
      assert.equal(new Set(c).size, 7);
      for (const id of c) assert.ok(GLYPHS[id], id);
      for (const d of columns) if (c !== d) assert.ok(c.filter(x => d.includes(x)).length <= 3);
    }
    assert.equal(new Set(columns.flat()).size, Object.keys(GLYPHS).length);
  }
  const columns = [['arrow', 'ladder', 'snake', 'moon', 'hourglass', 'star', 'omega']];
  const s = { glyphs: ['arrow', 'omega', 'moon', 'ladder'], pressed: [] };
  assert.equal(symbols.press(s, 'omega', null, columns), 'strike');
  for (const x of ['arrow', 'ladder', 'moon']) assert.equal(symbols.press(s, x, null, columns), undefined);
  assert.equal(symbols.press(s, 'omega', null, columns), 'solved');
});

test('keypad: worked examples', () => {
  const bomb = { serial: 'A7BC28', batteries: 3, modules: 4 };
  const book = {
    A: [['plain', 'first'], ['plus', 'batteries', 'modules'], ['times'], ['sum']],
    B: [['twice', 'highest', 1], ['under', 'lowest'], ['parity', true, 'modules', 6], ['bay', 3, 'last', 0]],
  };
  assert.equal(keypad.answer('A', bomb, book), '7727');
  assert.equal(keypad.answer('B', bomb, book), '7768');
  assert.deepEqual(keypad.manual(book)[2].blocks[0].steps, [
    'Twice the highest digit in the serial number, plus 1.',
    '9 minus the lowest digit in the serial number.',
    'If the last digit of the serial number is odd, the number of modules. Otherwise, 6.',
    'If there are three or more batteries, the last digit in the serial number. Otherwise, 0.']);
});

test('neither player is sent the other’s screen', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const s = start(level);
    blunder(s);
    const d = g.viewFor(s, 'a'), e = g.viewFor(s, 'b');
    assert.equal(d.role, 'defuser');
    assert.equal(d.manual, null);
    assert.equal(e.role, 'expert');
    assert.equal(e.bomb, null);
    // The Expert's view is the same whatever happens to the bomb.
    solve(s, 0);
    now += 5000;
    assert.deepEqual(g.viewFor(s, 'b'), e);
    assert.ok(!JSON.stringify(e).includes(s.live.bomb.serial));
    assert.ok(!JSON.stringify([d, e]).includes(s.live.seed));
    assert.deepEqual(Object.keys(d.bomb).sort(), ['batteries', 'endsIn', 'modules', 'serial', 'strikes']);
    assert.deepEqual(Object.keys(d.bomb.modules.find(m => m.type === 'keypad').view), ['model']);
    assert.throws(() => act(s, 'b', 'press', { module: 0, input: 0 }), /Only the Defuser/);
  }
});

test('solving everything wins, with a time for each module', () => {
  const s = start('hard');
  blunder(s);
  for (let i = 4; i >= 0; i--) { now += 10000; solve(s, i); }
  const r = g.viewFor(s, 'b').result;
  assert.ok(r.won);
  assert.equal(r.left, 190000);
  assert.equal(r.used, 50000);
  assert.equal(r.strikes, 1);
  assert.deepEqual(r.modules.map(m => m.took), Array(5).fill(10000));
  assert.equal(g.deadline(s), null);
});

test('three strikes set it off', () => {
  const s = start();
  blunder(s); blunder(s);
  assert.equal(s.phase, 'live');
  blunder(s);
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'strikes');
  assert.ok(s.result.modules.every(m => m.took === null));
});

test('so does running out of time, even if a press gets in first', () => {
  const s = start();
  now = g.deadline(s) - 1;
  g.tick(s);
  assert.equal(s.phase, 'live');
  now++;
  g.tick(s);
  assert.deepEqual([s.result.won, s.result.reason, s.result.left], [false, 'time', 0]);
  const late = start();
  now = g.deadline(late) + 50;
  solve(late, 0);
  assert.equal(late.result.reason, 'time');
});

test('roles swap each round', () => {
  const s = start();
  now = g.deadline(s); g.tick(s);
  act(s, 'b', 'next'); act(s, 'a', 'next');
  assert.equal(s.round, 2);
  assert.equal(g.viewFor(s, 'b').role, 'defuser');
  act(s, 'b', 'go');
  assert.ok(g.viewFor(s, 'b').bomb);
  assert.ok(g.viewFor(s, 'a').manual);
});

test('bad input is refused without a strike', () => {
  const s = start();
  s.live.modules.forEach((m, i) => { for (const input of [undefined, null, -1, 99, 'x', {}]) assert.throws(() => act(s, 'a', 'press', { module: i, input })); });
  for (const module of [9, -1, '0', 'constructor']) assert.throws(() => act(s, 'a', 'press', { module, input: 0 }));
  assert.throws(() => act(s, 'a', 'level', { level: 'hard' }));
  assert.equal(s.live.bomb.strikes, 0);
});
