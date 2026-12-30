// Poker bots. decide() gets only what a person in that seat could see.

const { RANKS, best, compare } = require('./poker-hands');

// loose: calls with less. push: how often a good hand raises. bluff: how often a poor one does.
const BOTS = [
  { name: 'Stitch', loose: 0, push: .55, bluff: .06 },
  { name: 'Toggle', loose: .06, push: .35, bluff: .04 },
  { name: 'Zip', loose: .04, push: .8, bluff: .16 },
  { name: 'Bobbin', loose: -.04, push: .6, bluff: .03 },
  { name: 'Velcro', loose: .1, push: .2, bluff: .03 },
  { name: 'Thimble', loose: -.05, push: .4, bluff: .08 },
  { name: 'Popper', loose: .05, push: .65, bluff: .12 },
];
const TRIALS = 120;
const DECK = [...'SHDC'].flatMap(s => RANKS.map(r => r + s));

// n different bots, none sharing a name with a person at the table.
function pick(n, names) {
  const taken = names.map(x => x.toLowerCase());
  const pool = BOTS.map(b => ({ ...b, name: taken.includes(b.name.toLowerCase()) ? `${b.name} (bot)` : b.name }));
  return Array.from({ length: n }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
}

// Share of the pot this hand wins on average if every unknown card is random.
function chances(hole, board, rivals) {
  const left = DECK.filter(c => !hole.includes(c) && !board.includes(c));
  const need = 5 - board.length + rivals * 2;
  let won = 0;
  for (let t = 0; t < TRIALS; t++) {
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(Math.random() * (left.length - i));
      [left[i], left[j]] = [left[j], left[i]];
    }
    const full = [...board, ...left.slice(rivals * 2, need)];
    const mine = best([...hole, ...full]).score;
    let share = 1;
    for (let r = 0; r < rivals && share; r++) {
      const c = compare(mine, best([left[r * 2], left[r * 2 + 1], ...full]).score);
      if (c < 0) share = 0;
      else if (c === 0) share += 1;
    }
    if (share) won += 1 / share;
  }
  return won / TRIALS;
}

function decide({ hole, board, rivals, pot, owed, raise, bet, raises, style }) {
  const chance = chances(hole, board, rivals) + (Math.random() - .5) * .06;
  const even = 1 / (rivals + 1);
  const call = { type: 'call' };

  if (raise) {
    // The more raising there has been, the better the hand needs to be.
    const strong = chance > even + (1 - even) * Math.min(.75, .25 + raises * .16);
    const bluff = raises === 0 && Math.random() < style.bluff;
    if ((strong && Math.random() < style.push) || bluff) {
      const size = (pot + owed) * (.4 + Math.random() * .5);
      let to = Math.max(raise.min, Math.min(raise.max, Math.round((bet + size) / 5) * 5));
      // A raise for most of the stack may as well be all of it, but only with a great hand.
      const big = to > raise.max * .6;
      if (big && chance > even + (1 - even) * .5) to = raise.max;
      if (!big || to === raise.max && !bluff) return { type: 'raise', to };
    }
  }
  if (!owed) return call;
  // Big bets usually mean good cards, so ask for more than the bare odds.
  const price = owed / (pot + owed);
  const wary = .14 * Math.min(1, owed / Math.max(1, pot - owed));
  return chance > price + wary - style.loose ? call : { type: 'fold' };
}

module.exports = { pick, decide };
