const test = require('node:test');
const assert = require('node:assert');
const g = require('./morse');
const { encode, timeline } = require('../../public/games/morse-code');

let now = 1_000_000;
g.clock.now = () => now;
const act = (s, id, type, more) => g.act(s, id, { type, ...more });
const setup = (a = 0, b = 0, opts) => {
  const s = g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  act(s, 'a', 'profile', { level: a, recent: [] });
  act(s, 'b', 'profile', { level: b, recent: [] });
  if (opts) act(s, 'a', 'settings', opts);
  return s;
};
const start = s => { act(s, 'a', 'go'); now = s.live.signalEnd; return s; };
const wrong = s => (s.live.text === 'E' ? 'T' : 'E');

test('beeps follow Morse timing', () => {
  assert.equal(encode('SO ME'), '... --- / -- .');
  // A is dot, gap, dash; then a 3-dot gap before E.
  assert.deepEqual(timeline(encode('AE')), { marks: [{ at: 0, len: 1 }, { at: 2, len: 3 }, { at: 8, len: 1 }], starts: [0, 8], length: 9 });
  assert.equal(timeline(encode('E E')).marks[1].at, 8); // 7 dots between words
});

test('the alphabet and word lists are sound', () => {
  assert.equal(Object.keys(g.CODE).length, 26);
  assert.equal(new Set(Object.values(g.CODE)).size, 26);
  const sizes = { short: /^[A-Z]{2,3}$/, long: /^[A-Z]{4,6}$/, phrase: /^[A-Z]+( [A-Z]+){1,2}$/ };
  for (const [kind, list] of Object.entries(g.WORDS)) {
    assert.ok(list.length >= 30);
    assert.equal(new Set(list).size, list.length);
    for (const w of list) assert.match(w, sizes[kind]);
  }
});

test('signals only use letters from the level', () => {
  for (const level of [0, 1, 2]) for (let i = 0; i < 100; i++) {
    const s = start(setup(level, level));
    assert.equal(s.live.text.length, 1);
    assert.ok(g.LEVELS[level].letters.includes(s.live.text));
  }
  assert.ok(g.WORDS.short.includes(start(setup(3, 3)).live.text));
  assert.ok(g.WORDS.phrase.includes(start(setup(5, 5)).live.text));
});

test('you play at the lower of the two levels', () => {
  const s = setup(3, 1);
  assert.equal(g.viewFor(s, 'a').settings.level, 1);
  assert.throws(() => act(s, 'a', 'settings', { level: 2 }), /both unlocked/);
  act(s, 'a', 'settings', { level: 0 });
  assert.equal(g.viewFor(s, 'a').settings.level, 0);
});

test('the answer stays hidden until the round is over', () => {
  const s = setup(4, 4);
  start(s);
  for (const id of ['a', 'b']) assert.equal(g.viewFor(s, id).live.text, null);
  act(s, 'a', 'guess', { text: s.live.text });
  assert.ok(!JSON.stringify(g.viewFor(s, 'b')).includes(s.live.text));
});

test('first right answer scores; the other still gets time to finish', () => {
  const s = start(setup());
  const { text } = s.live;
  act(s, 'a', 'guess', { text: text.toLowerCase() });
  assert.equal(s.phase, 'live');
  assert.equal(g.deadline(s), now + g.GRACE_MS);
  act(s, 'b', 'guess', { text });
  assert.equal(s.phase, 'reveal');
  const v = g.viewFor(s, 'a');
  assert.deepEqual(v.totals, { a: 100, b: 0 });
  assert.deepEqual(v.progress.b.recent, [true]);
});

test('time, replays, peeking and wrong tries cost points', () => {
  const s = start(setup());
  now += g.PAY.fallMs;
  act(s, 'a', 'replay'); act(s, 'a', 'replay');
  assert.throws(() => act(s, 'a', 'replay'), /No replays/);
  act(s, 'a', 'peek'); act(s, 'a', 'peek'); // only charged once
  act(s, 'b', 'guess', { text: wrong(s) });
  act(s, 'b', 'guess', { text: s.live.text });
  assert.equal(s.live.points, 40);
  act(s, 'a', 'guess', { text: s.live.text });
  assert.deepEqual(s.rounds[0].points, 40);

  start(s);
  act(s, 'a', 'replay'); act(s, 'a', 'peek');
  act(s, 'a', 'guess', { text: s.live.text });
  assert.equal(s.live.points, 60);
});

test('no answers before the signal, and three tries each', () => {
  const s = setup();
  act(s, 'a', 'go');
  assert.throws(() => act(s, 'a', 'guess', { text: 'E' }), /Wait/);
  assert.throws(() => act(s, 'a', 'replay'), /finish/);
  now = s.live.signalEnd;
  assert.throws(() => act(s, 'a', 'guess', { text: 'ET' }), /single letter/);
  const bad = [...'ETAN'].filter(c => c !== s.live.text);
  act(s, 'a', 'guess', { text: bad[0] });
  assert.throws(() => act(s, 'a', 'guess', { text: bad[0] }), /already tried/);
  act(s, 'a', 'guess', { text: bad[1] });
  act(s, 'a', 'guess', { text: bad[2] });
  assert.throws(() => act(s, 'a', 'guess', { text: s.live.text }), /finished/);
  act(s, 'b', 'pass');
  assert.equal(s.phase, 'reveal');
  assert.equal(s.rounds[0].first, null);
});

test('close answers show which letters were right', () => {
  assert.deepEqual(g.hits('SUM', 'SUN'), [true, true, false]);
  assert.deepEqual(g.hits('OON', 'MOON'), [true, true, true]); // a missed letter doesn't spoil the rest
  assert.deepEqual(g.hits('SEE YU', 'SEE YOU'), [true, true, true, true, true]);
  assert.deepEqual(g.hits('X', 'E'), [false]);
});

test('the clock ends a round nobody answers', () => {
  const s = start(setup());
  now = g.deadline(s) - 1; g.tick(s);
  assert.equal(s.phase, 'live');
  now += 1; g.tick(s);
  assert.equal(s.phase, 'reveal');
  assert.equal(g.deadline(s), null);
  assert.deepEqual(s.progress.a.recent, [false]);
});

test('8 of the last 10 right first time unlocks the next level', () => {
  const s = setup();
  for (let i = 0; i < 10; i++) {
    start(s);
    if (i < 2) act(s, 'a', 'guess', { text: wrong(s) }); // right second time doesn't count
    act(s, 'a', 'guess', { text: s.live.text });
    if (i < 3) act(s, 'b', 'pass'); else act(s, 'b', 'guess', { text: s.live.text });
  }
  assert.equal(s.progress.a.level, 1);
  assert.deepEqual(s.progress.a.recent, []);
  assert.deepEqual(s.rounds[9].unlocked, { a: 1 });
  assert.equal(s.progress.b.level, 0);
  act(s, 'a', 'go');
  assert.equal(s.phase, 'done');
  act(s, 'a', 'restart');
  assert.equal(s.phase, 'ready');
  assert.equal(s.progress.a.level, 1);
});

test('rounds below your own level leave your progress alone', () => {
  const s = start(setup(2, 0));
  act(s, 'a', 'guess', { text: s.live.text }); act(s, 'b', 'guess', { text: s.live.text });
  assert.deepEqual(s.progress.a.recent, []);
  assert.deepEqual(s.progress.b.recent, [true]);
});

test('a profile is only taken once, and is tidied', () => {
  const s = g.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  act(s, 'a', 'profile', { level: 99, recent: Array(30).fill(1) });
  assert.equal(s.progress.a.level, 5);
  assert.equal(s.progress.a.recent.length, 10);
  act(s, 'a', 'profile', { level: 0 });
  assert.equal(s.progress.a.level, 5);
  act(s, 'b', 'profile', { level: 'x', recent: 'y' });
  assert.deepEqual(s.progress.b, { level: 0, recent: [], loaded: true });
});

test('message mode: one sends, the other decodes, then swap', () => {
  const s = setup(0, 0, { mode: 'coop' });
  act(s, 'b', 'go');
  assert.equal(s.phase, 'compose');
  assert.throws(() => act(s, 'b', 'compose', { text: 'hi' }), /not your turn/);
  for (const text of ['', '   ', 'route 66', 'x'.repeat(17), null]) assert.throws(() => act(s, 'a', 'compose', { text }));
  act(s, 'a', 'compose', { text: ' love  you ' });
  assert.equal(g.deadline(s), null);
  assert.equal(g.viewFor(s, 'a').live.text, 'LOVE YOU');
  assert.equal(g.viewFor(s, 'b').live.text, null);
  assert.deepEqual(g.viewFor(s, 'b').live.newLetters, ['L', 'U', 'V', 'Y']);
  now = s.live.signalEnd;
  assert.throws(() => act(s, 'a', 'guess', { text: 'love you' }), /You sent/);
  act(s, 'b', 'guess', { text: 'love yo' });
  assert.equal(g.viewFor(s, 'a').live.others[0].tries[0].text, 'LOVEYO');
  act(s, 'b', 'guess', { text: 'love you' });
  assert.equal(s.phase, 'reveal');
  assert.equal(s.rounds[0].points, 90);
  assert.deepEqual(s.progress.b.recent, []);
  act(s, 'a', 'go');
  assert.equal(g.viewFor(s, 'a').sender, 'b');
});
