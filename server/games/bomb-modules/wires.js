// Wires: cut the one right wire. The manual is printed from the same rules that
// decide the answer, so the two can't disagree.

const { isOdd } = require('./serial');

const COLOURS = ['red', 'blue', 'yellow', 'white', 'black'];
const count = (w, colour) => w.filter(c => c === colour).length;
const pairAt = w => w.findIndex((c, i) => c === w[i + 1]);

// First rule that fits wins. `cut` gives the index of the wire, counted from the top.
const RULES = {
  4: [
    { text: 'If there are no blue wires and the last digit of the serial number is even, cut the second wire.', when: (w, b) => !count(w, 'blue') && !isOdd(b.serial), cut: () => 1 },
    { text: 'If there are two or more red wires, cut the last red wire.', when: w => count(w, 'red') >= 2, cut: w => w.lastIndexOf('red') },
    { text: 'If the first wire is white or black, cut the third wire.', when: w => w[0] === 'white' || w[0] === 'black', cut: () => 2 },
    { text: 'If there is exactly one yellow wire, cut the yellow wire.', when: w => count(w, 'yellow') === 1, cut: w => w.indexOf('yellow') },
    { text: 'If none of these fit, cut the last wire.', when: () => true, cut: () => 3 },
  ],
  5: [
    { text: 'If the last wire is black and the last digit of the serial number is odd, cut the fourth wire.', when: (w, b) => w[4] === 'black' && isOdd(b.serial), cut: () => 3 },
    { text: 'If there is exactly one red wire and two or more yellow wires, cut the first wire.', when: w => count(w, 'red') === 1 && count(w, 'yellow') >= 2, cut: () => 0 },
    { text: 'If there are no black wires, cut the second wire.', when: w => !count(w, 'black'), cut: () => 1 },
    { text: 'If there are two or more blue wires, cut the first blue wire.', when: w => count(w, 'blue') >= 2, cut: w => w.indexOf('blue') },
    { text: 'If none of these fit, cut the third wire.', when: () => true, cut: () => 2 },
  ],
  6: [
    { text: 'If there are no yellow wires and the last digit of the serial number is odd, cut the third wire.', when: (w, b) => !count(w, 'yellow') && isOdd(b.serial), cut: () => 2 },
    { text: 'If there is exactly one yellow wire and two or more white wires, cut the fourth wire.', when: w => count(w, 'yellow') === 1 && count(w, 'white') >= 2, cut: () => 3 },
    { text: 'If there are no red wires, cut the last wire.', when: w => !count(w, 'red'), cut: () => 5 },
    { text: 'If two wires next to each other are the same colour, cut the upper one of the first such pair.', when: w => pairAt(w) >= 0, cut: pairAt },
    { text: 'If none of these fit, cut the fifth wire.', when: () => true, cut: () => 4 },
  ],
};

const answer = (wires, bomb) => RULES[wires.length].find(r => r.when(wires, bomb)).cut(wires);

module.exports = {
  id: 'wires',
  name: 'Wires',
  RULES, answer,
  generate: rng => ({ wires: Array.from({ length: 4 + rng.int(3) }, () => rng.pick(COLOURS)), cut: [] }),
  view: s => ({ wires: s.wires, cut: s.cut }),
  press(s, i, bomb) {
    if (!Number.isInteger(i) || i < 0 || i >= s.wires.length) throw new Error('No such wire');
    if (s.cut.includes(i)) return;
    s.cut.push(i);
    return i === answer(s.wires, bomb) ? 'solved' : 'strike';
  },
  manual: [
    { title: 'Before you cut', blocks: [{ text: 'A panel has four, five or six wires. Only one is safe to cut. Count from the top, and count wires that have already been cut as if they were whole.' }, { text: 'Find the list for that number of wires. Read down it and stop at the first line that fits.' }] },
    ...Object.entries(RULES).map(([n, rules]) => ({ title: `${n} wires`, blocks: [{ steps: rules.map(r => r.text) }] })),
  ],
};
