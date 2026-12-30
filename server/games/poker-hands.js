// Ranking poker hands.

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const num = c => RANKS.indexOf(c.slice(0, -1)) + 2;
const suit = c => c.slice(-1);
const ONE = { 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };
const one = n => ONE[n] || String(n);
const many = n => `${one(n)}s`;

// Top card of the best straight in these ranks, or 0. The ace also plays low.
function straightTop(ranks) {
  const has = new Set(ranks);
  if (has.has(14)) has.add(1);
  for (let top = 14; top >= 5; top--) if ([0, 1, 2, 3, 4].every(i => has.has(top - i))) return top;
  return 0;
}

// The best five-card hand in 2 to 7 cards: { score, name, cards }. Scores compare left to right.
function best(cards) {
  const sorted = [...cards].sort((a, b) => num(b) - num(a));
  const byRank = new Map();
  for (const c of sorted) byRank.set(num(c), [...(byRank.get(num(c)) || []), c]);
  const groups = [...byRank].sort((a, b) => b[1].length - a[1].length || b[0] - a[0]);
  const ofSuit = [...'SHDC'].map(s => sorted.filter(c => suit(c) === s)).find(l => l.length >= 5);
  const run = (from, top) => [0, 1, 2, 3, 4].map(i => from.find(c => num(c) === (top - i === 1 ? 14 : top - i)));
  const rest = (used, n) => sorted.filter(c => !used.includes(c)).slice(0, n);
  const made = (cat, name, used, kickers = []) => ({ score: [cat, ...[...used, ...kickers].map(num)], name, cards: used });

  if (ofSuit) {
    const top = straightTop(ofSuit.map(num));
    if (top) return { score: [8, top], name: top === 14 ? 'Royal flush' : `Straight flush, ${one(top)} high`, cards: run(ofSuit, top) };
  }
  const [a, b] = groups;
  if (a[1].length === 4) return made(7, `Four ${many(a[0])}`, a[1], rest(a[1], 1));
  if (a[1].length === 3 && b && b[1].length >= 2) return made(6, `Full house, ${many(a[0])} over ${many(b[0])}`, [...a[1], ...b[1].slice(0, 2)]);
  if (ofSuit) return made(5, `Flush, ${one(num(ofSuit[0]))} high`, ofSuit.slice(0, 5));
  const top = straightTop([...byRank.keys()]);
  if (top) return { score: [4, top], name: `Straight, ${one(top)} high`, cards: run(sorted, top) };
  if (a[1].length === 3) return made(3, `Three ${many(a[0])}`, a[1], rest(a[1], 2));
  if (a[1].length === 2 && b && b[1].length === 2) {
    const used = [...a[1], ...b[1]];
    return made(2, `Two pair, ${many(a[0])} and ${many(b[0])}`, used, rest(used, 1));
  }
  if (a[1].length === 2) return made(1, `Pair of ${many(a[0])}`, a[1], rest(a[1], 3));
  return made(0, `${one(a[0])[0].toUpperCase()}${one(a[0]).slice(1)} high`, [sorted[0]], rest([sorted[0]], 4));
}

function compare(x, y) {
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

module.exports = { RANKS, best, compare };
