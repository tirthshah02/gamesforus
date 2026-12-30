// Wires, as the Defuser sees them.
Bomb.module('wires', {
  mount(root, { view, press }) {
    const gap = 'M4 22C60 22 70 VV 118 VVM184 VV C230 VV 240 22 296 22', whole = 'M4 22C70 22 90 VV 150 VVS230 22 296 22';
    const buttons = view.wires.map((colour, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `wire ${colour}`;
      b.onclick = () => press(i);
      root.append(b);
      return b;
    });
    return ({ wires, cut }, solved) => buttons.forEach((b, i) => {
      const gone = cut.includes(i), d = (gone ? gap : whole).replace(/VV/g, 22 + [6, -7, 8, -5, 7, -8][i]);
      if (b.dataset.d !== d) {
        b.dataset.d = d;
        b.innerHTML = `<svg viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><path class="edge" d="${d}"/><path class="core" d="${d}"/></svg><span>${wires[i]}</span>`;
        b.setAttribute('aria-label', `Wire ${i + 1}, ${wires[i]}${gone ? ', cut' : ''}`);
      }
      b.disabled = gone || solved;
    });
  },
});
