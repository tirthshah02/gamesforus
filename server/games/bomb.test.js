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
  const { bomb, modules } = s.live, m = modules[i];
  if (m.type === 'wires') return [wires.answer(m.state.wires, bomb)];
  if (m.type === 'symbols') return symbols.answer(m.state.glyphs);
  return [keypad.answer(m.state.model, bomb)];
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
    const { bomb, modules } = g.makeBomb(`${level}${i}`, level);
    assert.match(bomb.serial, /^[A-Z0-9]{5}\d$/);
    assert.ok(bomb.serial.match(/\d/g).length >= 2);
    assert.ok(bomb.batteries >= 0 && bomb.batteries <= 4);
    assert.equal(modules.length, n);
    assert.equal(new Set(modules.map(m => m.type)).size, 3);
    const models = modules.filter(m => m.type === 'keypad').map(m => m.state.model);
    assert.equal(new Set(models).size, models.length);
    for (const m of models) assert.match(keypad.answer(m, bomb), /^\d{4}$/);
  }
});

test('wires: every rule in the manual comes up, and names a real wire', () => {
  const seen = new Set();
  for (let i = 0; i < 5000; i++) {
    const { bomb, modules } = g.makeBomb(`w${i}`, 'easy');
    const { wires: w } = modules.find(m => m.type === 'wires').state;
    const rule = wires.RULES[w.length].find(r => r.when(w, bomb));
    assert.ok(w[rule.cut(w)]);
    seen.add(rule);
  }
  assert.equal(seen.size, 15);
});

test('wires: worked examples', () => {
  const odd = { serial: 'AB3CD5' }, even = { serial: 'AB3CD4' };
  assert.equal(wires.answer(['red', 'white', 'red', 'black'], even), 1);
  assert.equal(wires.answer(['red', 'white', 'red', 'black'], odd), 2);
  assert.equal(wires.answer(['white', 'red', 'blue', 'blue', 'black'], odd), 3);
  assert.equal(wires.answer(['white', 'red', 'blue', 'blue', 'black'], even), 2);
  assert.equal(wires.answer(['yellow', 'red', 'blue', 'blue', 'yellow', 'white'], odd), 2);
});

test('symbols: four glyphs always settle on one column', () => {
  const { COLUMNS } = symbols;
  for (const c of COLUMNS) {
    assert.equal(new Set(c).size, 7);
    for (const id of c) assert.ok(GLYPHS[id], id);
    for (const d of COLUMNS) if (c !== d) assert.ok(c.filter(x => d.includes(x)).length <= 3);
  }
  assert.equal(new Set(COLUMNS.flat()).size, Object.keys(GLYPHS).length);
  const s = { glyphs: ['arrow', 'omega', 'moon', 'ladder'], pressed: [] };
  assert.equal(symbols.press(s, 'omega'), 'strike');
  for (const x of ['arrow', 'ladder', 'moon']) assert.equal(symbols.press(s, x), undefined);
  assert.equal(symbols.press(s, 'omega'), 'solved');
});

test('keypad: worked examples', () => {
  const bomb = { serial: 'A7BCD8', batteries: 3, modules: 4 };
  assert.deepEqual(['A', 'B', 'C', 'D'].map(m => keypad.answer(m, bomb)), ['7783', '4580', '2772', '7845']);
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
