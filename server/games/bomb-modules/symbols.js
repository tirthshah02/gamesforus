// Symbols: four glyphs, pressed in the order they appear in the one column that has all four.

// No two columns share more than three glyphs, so four always settle it.
const COLUMNS = [
  ['hook', 'spiral', 'ring', 'cross', 'hourglass', 'comb', 'trident'],
  ['arrow', 'ladder', 'snake', 'moon', 'hourglass', 'star', 'omega'],
  ['trident', 'anchor', 'ladder', 'bowtie', 'cross', 'snake', 'arrow'],
  ['omega', 'dots', 'spiral', 'arrow', 'eye', 'drop', 'key'],
  ['moon', 'bolt', 'bowtie', 'dots', 'trident', 'drop', 'hook'],
  ['comb', 'key', 'bolt', 'star', 'anchor', 'ring', 'eye'],
];

const answer = glyphs => COLUMNS.find(c => glyphs.every(g => c.includes(g))).filter(g => glyphs.includes(g));

module.exports = {
  id: 'symbols',
  name: 'Symbols',
  COLUMNS, answer,
  generate: rng => ({ glyphs: rng.shuffle(rng.pick(COLUMNS)).slice(0, 4), pressed: [] }),
  view: s => ({ glyphs: s.glyphs, pressed: s.pressed }),
  press(s, glyph) {
    if (!s.glyphs.includes(glyph)) throw new Error('No such symbol');
    if (s.pressed.includes(glyph)) return;
    if (answer(s.glyphs)[s.pressed.length] !== glyph) return 'strike';
    s.pressed.push(glyph);
    if (s.pressed.length === s.glyphs.length) return 'solved';
  },
  manual: [
    { title: 'Find the column', blocks: [
      { text: 'The panel has four symbols. Only one column below has all four of them. Press them in the order they appear in that column, from top to bottom.' },
      { columns: COLUMNS },
      { text: 'A wrong press is a strike, but symbols that are already lit stay lit. Carry on from there.' }] },
  ],
};
