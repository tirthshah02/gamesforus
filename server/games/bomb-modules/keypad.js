// Keypad: a four-digit code worked out from the bomb's casing. Each keypad is
// stamped with a model letter, so two on one bomb never share a list. The lists
// are written afresh every round.

const { digits, lastDigit, isOdd } = require('./serial');
const first = b => digits(b.serial)[0], last = b => lastDigit(b.serial);
const cap = s => s[0].toUpperCase() + s.slice(1);

// Numbers a line can use. `from` is the part of the casing it makes them read.
const NUMBERS = {
  first: { from: 'serial', text: 'the first digit in the serial number', value: first },
  last: { from: 'serial', text: 'the last digit in the serial number', value: last },
  highest: { from: 'serial', text: 'the highest digit in the serial number', value: b => Math.max(...digits(b.serial)) },
  lowest: { from: 'serial', text: 'the lowest digit in the serial number', value: b => Math.min(...digits(b.serial)) },
  batteries: { from: 'bay', text: 'the number of batteries', value: b => b.batteries },
  modules: { from: 'bomb', text: 'the number of modules', value: b => b.modules },
};
const names = Object.keys(NUMBERS), num = (id, b) => NUMBERS[id].value(b), say = id => NUMBERS[id].text;

// A line is [kind, ...what it's filled in with].
const LINES = {
  plain: { make: r => [r.pick(names)], text: a => `${cap(say(a))}.`, value: (b, a) => num(a, b) },
  plus: {
    make(r) { const a = r.pick(names); return [a, r.pick(names.filter(x => NUMBERS[x].from !== NUMBERS[a].from))]; },
    text: (a, c) => `${cap(say(a))} plus ${say(c)}.`, value: (b, a, c) => num(a, b) + num(c, b),
  },
  times: { make: () => [], text: () => 'The number of batteries times the number of modules.', value: b => b.batteries * b.modules },
  sum: { make: () => [], text: () => 'All the digits in the serial number added together.', value: b => digits(b.serial).reduce((x, y) => x + y, 0) },
  twice: { make: r => [r.pick(names), 1 + r.int(5)], text: (a, k) => `Twice ${say(a)}, plus ${k}.`, value: (b, a, k) => num(a, b) * 2 + k },
  under: { make: r => [r.pick(names)], text: a => `9 minus ${say(a)}.`, value: (b, a) => 9 - num(a, b) },
  parity: {
    make(r) { const odd = r.int(2) === 1; return [odd, r.pick(names), r.int(10)]; },
    text: (odd, a, k) => `If the last digit of the serial number is ${odd ? 'odd' : 'even'}, ${say(a)}. Otherwise, ${k}.`,
    value: (b, odd, a, k) => (isOdd(b.serial) === odd ? num(a, b) : k),
  },
  bay: {
    make: r => [1 + r.int(3), r.pick(names.filter(x => x !== 'batteries')), r.int(10)],
    text: (n, a, k) => `If there are ${['', 'one', 'two', 'three'][n]} or more batteries, ${say(a)}. Otherwise, ${k}.`,
    value: (b, n, a, k) => (b.batteries >= n ? num(a, b) : k),
  },
};

const textOf = ([kind, ...a]) => LINES[kind].text(...a);
const valueOf = ([kind, ...a], b) => LINES[kind].value(b, ...a) % 10;

// Four kinds of line for each model, and no line twice in the manual.
function rules(rng) {
  const book = {}, used = new Set();
  for (const model of ['A', 'B', 'C', 'D']) {
    book[model] = rng.shuffle(Object.keys(LINES)).slice(0, 4).map(kind => {
      let line, tries = 0;
      do line = [kind, ...LINES[kind].make(rng)]; while (used.has(textOf(line)) && ++tries < 50);
      // `times` and `sum` have nothing to vary, so a second one becomes a different kind.
      while (used.has(textOf(line))) line = ['twice', ...LINES.twice.make(rng)];
      used.add(textOf(line));
      return line;
    });
  }
  return book;
}

const answer = (model, bomb, book) => book[model].map(line => valueOf(line, bomb)).join('');

module.exports = {
  id: 'keypad',
  name: 'Keypad',
  rules, answer,
  generate(rng, _bomb, siblings, book) {
    const all = Object.keys(book), fresh = all.filter(m => !siblings.some(s => s.model === m));
    return { model: rng.pick(fresh.length ? fresh : all) };
  },
  view: s => ({ model: s.model }),
  press(s, code, bomb, book) {
    if (typeof code !== 'string' || !/^\d{4}$/.test(code)) throw new Error('Enter four digits');
    return code === answer(s.model, bomb, book) ? 'solved' : 'strike';
  },
  manual: book => [
    { title: 'Work out the code', blocks: [{ text: 'Every keypad is stamped with a model letter: A, B, C or D. Use the list for that model. Each line gives one digit of the code, in order.' }, { text: 'If a line comes to 10 or more, use only its last digit. So 13 becomes 3.' }, { text: 'Count every module on the bomb, solved or not, including this one.' }] },
    ...Object.entries(book).map(([m, lines]) => ({ title: `Model ${m}`, blocks: [{ steps: lines.map(textOf) }] })),
  ],
};
