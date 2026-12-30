// Symbols: four glyphs, pressed in the order they appear in the one column that has all four.

// How the columns overlap. No two share more than three glyphs, so four always
// settle it. Each round deals the glyphs into this pattern afresh, which keeps that true.
const PATTERN = [
  ['hook', 'spiral', 'ring', 'cross', 'hourglass', 'comb', 'trident'],
  ['arrow', 'ladder', 'snake', 'moon', 'hourglass', 'star', 'omega'],
  ['trident', 'anchor', 'ladder', 'bowtie', 'cross', 'snake', 'arrow'],
  ['omega', 'dots', 'spiral', 'arrow', 'eye', 'drop', 'key'],
  ['moon', 'bolt', 'bowtie', 'dots', 'trident', 'drop', 'hook'],
  ['comb', 'key', 'bolt', 'star', 'anchor', 'ring', 'eye'],
];
const ALL = [...new Set(PATTERN.flat())];

function rules(rng) {
  const dealt = rng.shuffle(ALL), swap = Object.fromEntries(ALL.map((id, i) => [id, dealt[i]]));
  return rng.shuffle(PATTERN).map(c => rng.shuffle(c.map(id => swap[id])));
}

const answer = (glyphs, columns) => columns.find(c => glyphs.every(g => c.includes(g))).filter(g => glyphs.includes(g));

module.exports = {
  id: 'symbols',
  name: 'Symbols',
  rules, answer,
  generate: (rng, _bomb, _siblings, columns) => ({ glyphs: rng.shuffle(rng.pick(columns)).slice(0, 4), pressed: [] }),
  view: s => ({ glyphs: s.glyphs, pressed: s.pressed }),
  press(s, glyph, _bomb, columns) {
    if (!s.glyphs.includes(glyph)) throw new Error('No such symbol');
    if (s.pressed.includes(glyph)) return;
    if (answer(s.glyphs, columns)[s.pressed.length] !== glyph) return 'strike';
    s.pressed.push(glyph);
    if (s.pressed.length === s.glyphs.length) return 'solved';
  },
  manual: columns => [
    { title: 'Find the column', blocks: [
      { text: 'The panel has four symbols. Only one column below has all four of them. Press them in the order they appear in that column, from top to bottom.' },
      { columns },
      { text: 'A wrong press is a strike, but symbols that are already lit stay lit. Carry on from there.' }] },
  ],
};
