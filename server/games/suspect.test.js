const test = require('node:test');
const assert = require('node:assert');
const g = require('./suspect');
const cases = require('./suspect-cases');

let now = 1_000_000;
g.clock.now = () => now;

// Every arrangement that fits, found by brute force: independent of the solver.
function arrangements(file) {
  const { plan, people, clues } = file, n = plan.n, found = [];
  const cells = Array(n);
  (function row(r, usedCols, left) {
    if (r === n) {
      const mates = cells.filter((y, i) => i && plan.roomOf[y] === plan.roomOf[cells[0]]).length;
      if (mates === 1 && clues.every((k, i) => !i || cases.holds(plan, k, i, cells))) found.push([...cells]);
      return;
    }
    for (let c = 0; c < n; c++) {
      const x = r * n + c;
      if (usedCols >> c & 1 || cases.SOLID[plan.obj[x]]) continue;
      for (const p of left) {
        if (!clues[p].where.every(w => cases.fits(plan, w, x))) continue;
        cells[p] = x;
        row(r + 1, usedCols | 1 << c, left.filter(q => q !== p));
      }
    }
  })(0, 0, people.map(p => p.id));
  return found;
}

test('every case has exactly one answer, and it is ours', () => {
  for (const [level, count] of [['easy', 40], ['medium', 25], ['hard', 6]]) {
    for (let i = 0; i < count; i++) {
      const file = cases.makeCase(level);
      assert.deepEqual(arrangements(file), [file.solution], `${level}: ${JSON.stringify(file.people)}`);
    }
  }
});

test('cases are well formed at every level', () => {
  for (const level of Object.keys(cases.LEVELS)) {
    for (let i = 0; i < 10; i++) {
      const { plan, people, solution, killer, clues } = cases.makeCase(level), { n } = plan;
      assert.equal(people.length, n);
      assert.equal(new Set(solution.map(x => x % n)).size, n);
      assert.equal(new Set(solution.map(x => Math.floor(x / n))).size, n);
      assert.ok(solution.every(x => !cases.SOLID[plan.obj[x]]));
      assert.equal(new Set(people.map(p => p.name[0])).size, n);
      const inRoom = people.filter(p => plan.roomOf[solution[p.id]] === plan.roomOf[solution[0]]).map(p => p.id);
      assert.deepEqual(inRoom, [0, killer]);
      assert.ok(clues.every((k, p) => cases.holds(plan, k, p, solution)));
      assert.ok(people.every(p => !/undefined|null/.test(p.clue)), JSON.stringify(people));
    }
  }
});

const start = (mode = 'together', ids = ['a', 'b']) => {
  const s = g.createGame(ids.map(id => ({ id, name: id })));
  g.act(s, 'a', { type: 'deal' });
  g.act(s, 'a', { type: 'open', level: 'easy', mode });
  return s;
};
const solveAs = (s, id) => s.file.solution.forEach((cell, who) => g.act(s, id, { type: 'place', who, cell }));

test('together: one shared board, and the answer stays on the server', () => {
  const s = start();
  const cell = s.file.solution[1];
  g.act(s, 'a', { type: 'place', who: 1, cell });
  const v = g.viewFor(s, 'b');
  assert.equal(v.placed[1], cell);
  for (const k of ['solution', 'killer', 'clues', 'probes']) assert.ok(!(k in v));
  assert.throws(() => g.act(s, 'b', { type: 'place', who: 2, cell }), /already there/);
  assert.throws(() => g.act(s, 'b', { type: 'accuse' }), /Place everyone/);
  solveAs(s, 'b');
  now += 5000;
  g.act(s, 'b', { type: 'accuse' });
  const done = g.viewFor(s, 'a');
  assert.equal(done.phase, 'solved');
  assert.equal(done.killer, s.file.killer);
  assert.equal(done.elapsed, 5000);
  g.act(s, 'a', { type: 'menu' });
  assert.equal(s.phase, 'menu');
});

test('marks, notes, undo and clear', () => {
  const s = start();
  const [p, q] = s.file.solution;
  g.act(s, 'a', { type: 'mark', cells: [p, q], on: true });
  g.act(s, 'a', { type: 'note', who: 1, cell: q });
  g.act(s, 'a', { type: 'place', who: 0, cell: p });
  assert.deepEqual(g.viewFor(s, 'a').out, [q]);
  g.act(s, 'a', { type: 'undo' });
  assert.deepEqual(g.viewFor(s, 'a').placed, {});
  assert.deepEqual(g.viewFor(s, 'a').out, [p, q]);
  g.act(s, 'a', { type: 'clear' });
  assert.deepEqual(g.viewFor(s, 'a').notes, {});
  g.act(s, 'a', { type: 'undo' });
  assert.deepEqual(g.viewFor(s, 'a').notes, { [q]: [1] });
  const wall = g.viewFor(s, 'a').solid.indexOf(true);
  assert.throws(() => g.act(s, 'a', { type: 'place', who: 0, cell: wall }), /stand there/);
  assert.throws(() => g.act(s, 'a', { type: 'mark', cells: [999], on: true }), /off the map/);
});

test('race: separate boards, a wrong accusation costs time, first right one wins', () => {
  const s = start('race');
  solveAs(s, 'a');
  assert.deepEqual(g.viewFor(s, 'b').placed, {});
  assert.equal(g.viewFor(s, 'b').progress[0].placed, 5);
  assert.throws(() => g.act(s, 'b', { type: 'hint' }), /No hints/);
  const free = g.viewFor(s, 'a').solid.findIndex((x, i) => !x && !s.file.solution.includes(i));
  g.act(s, 'a', { type: 'place', who: 1, cell: free });
  g.act(s, 'a', { type: 'accuse' });
  assert.match(g.viewFor(s, 'a').say.text, /4 of 5/);
  g.act(s, 'a', { type: 'place', who: 1, cell: s.file.solution[1] });
  assert.throws(() => g.act(s, 'a', { type: 'accuse' }), /breath/);
  now += g.MISS_WAIT;
  g.act(s, 'a', { type: 'accuse' });
  assert.equal(g.viewFor(s, 'b').winner, 'a');
});

test('hints alone lead all the way to the answer', () => {
  for (let i = 0; i < 10; i++) {
    const s = start();
    for (let k = 0; k < 5; k++) {
      g.act(s, 'a', { type: 'hint' });
      const { who } = g.viewFor(s, 'a').say;
      g.act(s, 'a', { type: 'place', who, cell: s.file.solution[who] });
    }
    g.act(s, 'a', { type: 'accuse' });
    assert.equal(s.phase, 'solved');
  }
});

test('one player can play, but not race', () => {
  assert.equal(start('together', ['a']).phase, 'play');
  assert.throws(() => start('race', ['a']), /someone to race/);
});
