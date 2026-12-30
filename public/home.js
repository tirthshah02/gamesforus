// Homepage: stretchy title, card tilt and flip, room-code errors.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The server redirects known room codes, so landing here with one means it wasn't found.
  const missing = new URLSearchParams(location.search).get('room');
  if (missing) {
    document.getElementById('joinError').textContent = `No room called ${missing.toUpperCase()}`;
    document.getElementById('code').value = missing;
    history.replaceState(null, '', '/');
    document.getElementById('code').addEventListener('input', () => { document.getElementById('joinError').textContent = ''; });
  }

  // Deal the cards into even rows, about seven to a row at most. A card's --i only sets its place in the order.
  const slots = [...document.querySelectorAll('.slot')], place = s => parseFloat(s.style.getPropertyValue('--i'));
  const rows = Math.ceil(slots.length / 7), per = Math.ceil(slots.length / rows);
  document.documentElement.style.setProperty('--n', per);
  document.documentElement.style.setProperty('--rows', rows);
  slots.sort((a, b) => place(a) - place(b)).forEach((s, i) => {
    const r = Math.floor(i / per), inRow = Math.min(per, slots.length - r * per);
    s.style.setProperty('--r', r);
    s.style.setProperty('--i', i % per - (inRow - 1) / 2);
  });

  // Cards
  for (const lift of document.querySelectorAll('.lift')) {
    if (lift.matches('.flip')) lift.onclick = () => {
      const up = lift.getAttribute('aria-pressed') !== 'true';
      lift.setAttribute('aria-pressed', up);
      const n = lift.querySelector('.rank').textContent;
      lift.setAttribute('aria-label', up ? `Game ${n}, still being made. Turn back` : `Game ${n}, face down. Turn over`);
    };
    if (still) continue;
    lift.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const r = lift.getBoundingClientRect();
      lift.classList.add('tilting');
      lift.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 28}deg`);
      lift.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - .5) * -22}deg`);
    });
    lift.addEventListener('pointerleave', () => {
      lift.classList.remove('tilting');
      lift.style.removeProperty('--rx');
      lift.style.removeProperty('--ry');
    });
  }

  // Title: letters share the box; the ones near the pointer take more of it.
  const title = document.getElementById('title');
  const FS = 200, GAP = 8;
  const HEART = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M50 100C18 74 0 56 0 30 0 12 12 0 27 0c10 0 18 5 23 14C55 5 63 0 73 0c15 0 27 12 27 30 0 26-18 44-50 70z"/></svg>';

  function setup() {
    const lines = [...title.querySelectorAll('.line')].map(line => {
      const chars = [...line.textContent.trim()];
      line.innerHTML = chars.map(c => c === '♥' ? HEART : `<i>${c}</i>`).join('');
      return [...line.children].map(node => ({ node, heart: node.tagName !== 'I' }));
    });
    title.classList.add('ready');

    // Letter widths at the font's narrowest, normal and widest settings.
    for (const l of lines.flat()) {
      if (l.heart) { l.w = [100, 100, 100]; continue; }
      l.w = [50, 100, 150].map(s => { l.node.style.fontStretch = `${s}%`; return l.node.offsetWidth; });
    }
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `900 ${FS}px Anybody, "Arial Black", sans-serif`;
    const m = ctx.measureText('E');
    const cap = m.actualBoundingBoxAscent;
    const capTop = (FS - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent - cap;

    let W, H, box;
    const size = () => { box = title.getBoundingClientRect(); W = box.width; H = box.height - (innerWidth > 760 ? 0 : 4); };
    size();
    addEventListener('resize', () => { size(); if (still) draw(); });

    let target = null, lastMove = -1e9;
    const at = { x: .5, y: .5, pull: 0 };
    addEventListener('pointermove', e => {
      target = { x: (e.clientX - box.left) / W, y: (e.clientY - box.top) / H };
      lastMove = performance.now();
    });

    function draw() {
      const rows = lines.map((_, r) => 1 + at.pull * .9 * Math.exp(-(((r + .5) / lines.length - at.y) ** 2) * 9));
      const rowSum = rows.reduce((a, b) => a + b);
      let y = 0;
      lines.forEach((line, r) => {
        const h = (H - GAP * (lines.length - 1)) * rows[r] / rowSum;
        const weights = line.map((l, i) =>
          l.w[1] ** .6 * (1 + at.pull * 2.4 * Math.exp(-(((i + .5) / line.length - at.x) ** 2) * 22)));
        const sum = weights.reduce((a, b) => a + b);
        const room = W - GAP * (line.length - 1);
        let x = 0;
        line.forEach((l, i) => {
          const w = room * weights[i] / sum;
          if (l.heart) l.node.style.transform = `translate(${x}px,${y}px) scale(${w / 100},${h / 100})`;
          else {
            // Use the font's own width axis first, then scale the remainder.
            const sy = h / cap, want = w / sy, [a, b, c] = l.w;
            const s = want < b ? 100 - 50 * (b - want) / (b - a || 1) : 100 + 50 * (want - b) / (c - b || 1);
            const st = Math.min(150, Math.max(50, s));
            const got = st < 100 ? a + (b - a) * (st - 50) / 50 : b + (c - b) * (st - 100) / 50;
            l.node.style.fontStretch = `${st.toFixed(1)}%`;
            l.node.style.transform = `translate(${x}px,${y}px) scale(${w / got},${sy}) translateY(${-capTop}px)`;
          }
          x += w + GAP;
        });
        y += h + GAP;
      });
    }

    if (still) { draw(); return; }
    (function frame(t) {
      // With no pointer around, the bulge wanders by itself.
      const idle = !target || t - lastMove > 2500;
      const to = idle ? { x: .5 + .5 * Math.sin(t / 1900), y: .5 + .45 * Math.sin(t / 2700) } : target;
      const k = idle ? .03 : .12;
      at.x += (Math.min(1.1, Math.max(-.1, to.x)) - at.x) * k;
      at.y += (Math.min(1.1, Math.max(-.1, to.y)) - at.y) * k;
      at.pull += ((idle ? .6 : 1) - at.pull) * .05;
      draw();
      requestAnimationFrame(frame);
    })(performance.now());
  }

  const font = document.fonts.load('900 200px Anybody', 'GAMESFORU').catch(() => {});
  Promise.race([font, new Promise(r => setTimeout(r, 2500))]).then(setup);
})();
