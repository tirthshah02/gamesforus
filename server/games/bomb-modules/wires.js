// Wires: cut the one right wire. Every round has its own rules, and the manual is
// printed from the same rules that decide the answer, so the two can't disagree.

const { isOdd } = require('./serial');

const COLOURS = ['red', 'blue', 'yellow', 'white', 'black'];
const SIZES = [4, 5, 6];
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const nth = (i, n) => (i === n - 1 ? 'last' : NTH[i]);
const count = (w, colour) => w.filter(c => c === colour).length;
const pairAt = w => w.findIndex((c, i) => c === w[i + 1]);

// What a rule can ask about the wires, and the cuts that only make sense after it.
const ASKS = {
  none: { make: r => [r.pick(COLOURS)], fits: (w, c) => !count(w, c), text: (n, c) => `there are no ${c} wires` },
  one: { make: r => [r.pick(COLOURS)], fits: (w, c) => count(w, c) === 1, text: (n, c) => `there is exactly one ${c} wire`, cuts: ['only'] },
  many: { make: r => [r.pick(COLOURS)], fits: (w, c) => count(w, c) >= 2, text: (n, c) => `there are two or more ${c} wires`, cuts: ['firstOf', 'lastOf'] },
  more: { make: r => r.shuffle(COLOURS).slice(0, 2), fits: (w, c, d) => count(w, c) > count(w, d), text: (n, c, d) => `there are more ${c} wires than ${d} wires`, cuts: ['firstOf', 'lastOf'] },
  end: { make: (r, n) => [r.pick([0, n - 1]), ...r.shuffle(COLOURS).slice(0, 2)], fits: (w, i, c, d) => w[i] === c || w[i] === d, text: (n, i, c, d) => `the ${nth(i, n)} wire is ${c} or ${d}` },
  pair: { make: () => [], fits: w => pairAt(w) >= 0, text: () => 'two wires next to each other are the same colour', cuts: ['upper', 'lower'] },
};
// What it can ask about the casing.
const CASING = {
  odd: { fits: b => isOdd(b.serial), text: 'the last digit of the serial number is odd' },
  even: { fits: b => !isOdd(b.serial), text: 'the last digit of the serial number is even' },
  some: { fits: b => b.batteries >= 2, text: 'there are two or more batteries' },
  few: { fits: b => b.batteries < 2, text: 'there are fewer than two batteries' },
};
// `at` is the index of the wire, counted from the top.
const CUTS = {
  nth: { at: (w, i) => i, text: (n, i) => `the ${nth(i, n)} wire` },
  only: { at: (w, c) => w.indexOf(c), text: (n, c) => `the ${c} wire` },
  firstOf: { at: (w, c) => w.indexOf(c), text: (n, c) => `the first ${c} wire` },
  lastOf: { at: (w, c) => w.lastIndexOf(c), text: (n, c) => `the last ${c} wire` },
  upper: { at: w => pairAt(w), text: () => 'the upper one of the first such pair' },
  lower: { at: w => pairAt(w) + 1, text: () => 'the lower one of the first such pair' },
};

// A rule is { ask: [kind, ...], casing, cut: [kind, ...] }. The last in a list has no `ask`.
const fits = (r, w, b) => (!r.ask || ASKS[r.ask[0]].fits(w, ...r.ask.slice(1))) && (!r.casing || CASING[r.casing].fits(b));
const cutAt = (r, w) => CUTS[r.cut[0]].at(w, ...r.cut.slice(1));
const textOf = (r, n) => {
  const [ask, ...a] = r.ask || [], [cut, ...c] = r.cut;
  const when = r.ask ? `If ${ASKS[ask].text(n, ...a)}${r.casing ? ` and ${CASING[r.casing].text}` : ''}` : 'If none of these fit';
  return `${when}, cut ${CUTS[cut].text(n, ...c)}.`;
};

const panel = (rng, n) => Array.from({ length: n }, () => rng.pick(COLOURS));

function draft(rng, n) {
  const spots = rng.shuffle([...Array(n).keys()]);
  // The casing always matters to one rule, and it's one of the first two.
  const withCasing = rng.int(2);
  const list = rng.shuffle(Object.keys(ASKS)).slice(0, 4).map((kind, i) => {
    const args = ASKS[kind].make(rng, n), own = ASKS[kind].cuts;
    const cut = own && rng.int(2) ? [rng.pick(own), ...args.slice(0, 1)] : ['nth', spots[i % n]];
    return { ask: [kind, ...args], casing: i === withCasing ? rng.pick(Object.keys(CASING)) : null, cut };
  });
  return [...list, { ask: null, casing: null, cut: ['nth', spots[4 % n]] }];
}

// Good rules all come up, and no wire is right so often that guessing pays.
function fair(rng, list, n) {
  const tries = 300, used = list.map(() => 0), wire = Array(n).fill(0);
  for (let i = 0; i < tries; i++) {
    const w = panel(rng, n), bomb = { serial: String(rng.int(10)), batteries: rng.int(5) };
    const k = list.findIndex(r => fits(r, w, bomb));
    used[k]++;
    wire[cutAt(list[k], w)]++;
  }
  return Math.min(...used) >= tries * 0.07 && Math.max(...used) <= tries * 0.45 && Math.max(...wire) <= tries * 0.45;
}

function rules(rng) {
  const book = {};
  for (const n of SIZES) do book[n] = draft(rng, n); while (!fair(rng, book[n], n));
  return book;
}

const ruleFor = (wires, bomb, book) => book[wires.length].find(r => fits(r, wires, bomb));
const answer = (wires, bomb, book) => cutAt(ruleFor(wires, bomb, book), wires);

module.exports = {
  id: 'wires',
  name: 'Wires',
  rules, ruleFor, answer,
  generate: rng => ({ wires: panel(rng, rng.pick(SIZES)), cut: [] }),
  view: s => ({ wires: s.wires, cut: s.cut }),
  press(s, i, bomb, book) {
    if (!Number.isInteger(i) || i < 0 || i >= s.wires.length) throw new Error('No such wire');
    if (s.cut.includes(i)) return;
    s.cut.push(i);
    return i === answer(s.wires, bomb, book) ? 'solved' : 'strike';
  },
  manual: book => [
    { title: 'Before you cut', blocks: [{ text: 'A panel has four, five or six wires. Only one is safe to cut. Count from the top, and count wires that have already been cut as if they were whole.' }, { text: 'Find the list for that number of wires. Read down it and stop at the first line that fits.' }] },
    ...SIZES.map(n => ({ title: `${n} wires`, blocks: [{ steps: book[n].map(r => textOf(r, n)) }] })),
  ],
};
