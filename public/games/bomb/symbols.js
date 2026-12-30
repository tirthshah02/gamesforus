// Symbols, as the Defuser sees them.
Bomb.module('symbols', {
  mount(root, { view, press }) {
    const buttons = view.glyphs.map(id => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mark';
      b.innerHTML = BombGlyphs.glyph(id);
      b.onclick = () => press(id);
      root.append(b);
      return b;
    });
    return ({ glyphs, pressed }, solved) => buttons.forEach((b, i) => {
      const lit = pressed.includes(glyphs[i]);
      b.classList.toggle('lit', lit);
      b.setAttribute('aria-pressed', lit);
      b.disabled = lit || solved;
    });
  },
});
