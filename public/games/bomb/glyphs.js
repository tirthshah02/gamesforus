// The marks used by the Symbols module and its manual page. `words` are what the
// Expert can search for; they're also read out by screen readers.
(root => {
  const GLYPHS = {
    moon: { words: 'crescent moon', d: 'M26 5A15.5 15.5 0 1 0 26 35A17 17 0 0 1 26 5z' },
    spiral: { words: 'spiral swirl curl', d: 'M20 21c0-4 6-3 6 2s-8 8-13 3-3-18 8-18 16 10 13 19' },
    trident: { words: 'trident fork pitchfork', d: 'M7 5v8a13 13 0 0 0 26 0V5M20 4v32' },
    hourglass: { words: 'hourglass sand timer triangles', d: 'M9 5h22L9 35h22z' },
    eye: { words: 'eye', d: 'M3 20c8-15 26-15 34 0c-8 15-26 15-34 0z', dot: [20, 20, 4.5] },
    hook: { words: 'fish hook', d: 'M27 4v21a9.5 9.5 0 0 1-19 0v-5l6 5M22 4h10' },
    star: { words: 'star', d: 'M20 4l4.7 11 11.8 1-9 7.8 2.8 11.7L20 29.2 9.7 35.5l2.8-11.7-9-7.8 11.8-1z' },
    ladder: { words: 'ladder rungs', d: 'M12 4v32M28 4v32M12 12h16M12 20h16M12 28h16' },
    anchor: { words: 'anchor', d: 'M20 12v24M5 21a15 15 0 0 0 30 0M12 18h16', ring: [20, 8, 4] },
    omega: { words: 'omega horseshoe', d: 'M5 35h10c-7-5-10-11-9-18a14 14 0 0 1 28 0c1 7-2 13-9 18h10' },
    bolt: { words: 'lightning bolt zigzag', d: 'M25 4L9 22h20L14 36' },
    snake: { words: 'snake squiggle s curve', d: 'M31 9c-4-6-18-6-18 2s16 8 16 17-15 9-20 2' },
    cross: { words: 'double cross two bars', d: 'M20 4v32M10 13h20M5 23h30' },
    key: { words: 'key', d: 'M17 17l18 18M28 28l6-6M22 22l5-5', ring: [12, 12, 7] },
    dots: { words: 'three dots circles triangle', dot: [20, 9, 5], dots: [[9, 29, 5], [31, 29, 5]] },
    arrow: { words: 'arrow up', d: 'M20 36V5M7 18L20 5l13 13' },
    bowtie: { words: 'bow tie butterfly triangles', d: 'M5 9v22L35 9v22z' },
    drop: { words: 'drop water teardrop', d: 'M20 4C10 17 8 21 8 25a12 12 0 0 0 24 0c0-4-2-8-12-21z' },
    ring: { words: 'ring circle dot target', ring: [20, 20, 15], dot: [20, 20, 4.5] },
    comb: { words: 'comb rake teeth', d: 'M4 10h32M5 10v22M15 10v15M25 10v22M35 10v15' },
  };
  const at = ([x, y, r]) => `cx="${x}" cy="${y}" r="${r}"`;
  function glyph(id) {
    const g = GLYPHS[id];
    return `<svg class="glyph" viewBox="0 0 40 40" role="img" aria-label="${g.words}" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">${
      g.d ? `<path d="${g.d}"/>` : ''}${g.ring ? `<circle ${at(g.ring)}/>` : ''}${[g.dot, ...(g.dots || [])].filter(Boolean).map(d => `<circle ${at(d)} fill="currentColor" stroke="none"/>`).join('')}</svg>`;
  }
  const api = { GLYPHS, glyph };
  if (typeof module !== 'undefined') module.exports = api;
  else root.BombGlyphs = api;
})(this);
