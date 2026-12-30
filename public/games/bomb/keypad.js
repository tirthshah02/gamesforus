// Keypad, as the Defuser sees it. Digits stay on this screen until Enter.
Bomb.module('keypad', {
  mount(root, { view, press }) {
    let code = '';
    root.innerHTML = `<div class="readout"><output aria-label="Code"></output><b>Model ${view.model}</b></div><div class="keys"></div>`;
    const out = root.querySelector('output'), keys = root.querySelector('.keys');
    const show = () => { out.textContent = code.padEnd(4, '–'); };
    const type = async k => {
      if (keys.classList.contains('off')) return;
      if (k === 'Clear') code = '';
      else if (k === 'Enter') { if (code.length < 4) return; const sent = code; const ok = await press(sent); if (ok && code === sent) code = keys.classList.contains('off') ? code : ''; }
      else if (code.length < 4) code += k;
      show();
    };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Enter']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = k;
      if (k.length > 1) b.className = 'word';
      b.onclick = () => type(k);
      keys.append(b);
    }
    root.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) type(e.key);
      else if (e.key === 'Backspace') { code = code.slice(0, -1); show(); }
    });
    show();
    return (_view, solved) => {
      keys.classList.toggle('off', solved);
      for (const b of keys.children) b.disabled = solved;
    };
  },
});
