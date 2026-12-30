// Keypad: a four-digit code worked out from the bomb's casing. Each keypad is
// stamped with a model letter, so two on one bomb never share a code.

const { digits, lastDigit, isOdd } = require('./serial');
const first = b => digits(b.serial)[0], last = b => lastDigit(b.serial);

const MODELS = {
  A: [
    { text: 'The first digit in the serial number.', value: first },
    { text: 'The number of batteries plus the number of modules.', value: b => b.batteries + b.modules },
    { text: 'The last digit in the serial number.', value: last },
    { text: 'The number of batteries.', value: b => b.batteries },
  ],
  B: [
    { text: 'The number of modules.', value: b => b.modules },
    { text: 'All the digits in the serial number added together.', value: b => digits(b.serial).reduce((x, y) => x + y, 0) },
    { text: 'If the last digit of the serial number is odd, the number of batteries. If it’s even, 8.', value: b => (isOdd(b.serial) ? b.batteries : 8) },
    { text: 'The first digit in the serial number plus the number of batteries.', value: b => first(b) + b.batteries },
  ],
  C: [
    { text: 'The last digit in the serial number plus the number of modules.', value: b => last(b) + b.modules },
    { text: 'If there are two or more batteries, 7. Otherwise, 4.', value: b => (b.batteries >= 2 ? 7 : 4) },
    { text: 'The first digit in the serial number.', value: first },
    { text: 'The number of batteries times the number of modules.', value: b => b.batteries * b.modules },
  ],
  D: [
    { text: 'Twice the number of batteries, plus 1.', value: b => b.batteries * 2 + 1 },
    { text: 'The last digit in the serial number.', value: last },
    { text: 'If there are three or more batteries, the number of modules. Otherwise, 0.', value: b => (b.batteries >= 3 ? b.modules : 0) },
    { text: 'The first digit in the serial number plus the last digit.', value: b => first(b) + last(b) },
  ],
};

const answer = (model, bomb) => MODELS[model].map(r => r.value(bomb) % 10).join('');

module.exports = {
  id: 'keypad',
  name: 'Keypad',
  MODELS, answer,
  generate(rng, _bomb, siblings) {
    const all = Object.keys(MODELS), fresh = all.filter(m => !siblings.some(s => s.model === m));
    return { model: rng.pick(fresh.length ? fresh : all) };
  },
  view: s => ({ model: s.model }),
  press(s, code, bomb) {
    if (typeof code !== 'string' || !/^\d{4}$/.test(code)) throw new Error('Enter four digits');
    return code === answer(s.model, bomb) ? 'solved' : 'strike';
  },
  manual: [
    { title: 'Work out the code', blocks: [{ text: 'Every keypad is stamped with a model letter: A, B, C or D. Use the list for that model. Each line gives one digit of the code, in order.' }, { text: 'If a line comes to 10 or more, use only its last digit. So 13 becomes 3.' }, { text: 'Count every module on the bomb, solved or not, including this one.' }] },
    ...Object.entries(MODELS).map(([m, rules]) => ({ title: `Model ${m}`, blocks: [{ steps: rules.map(r => r.text) }] })),
  ],
};
