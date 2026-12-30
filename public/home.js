// Homepage: cut-out title, card tilt and flip, room-code errors.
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

  // Title: every letter is a scrap of paper that keeps swapping typeface and colour.
  const EVERY = 540; // ms between swaps
  const FACES = ['Bungee', 'Shrikhand', 'Abril Fatface', 'Rubik Mono One', 'Chango', 'Alfa Slab One', 'Bowlby One', 'Bagel Fat One', 'Kablammo'];
  const PAPERS = [['#eb2a14', '#fff'], ['#fff', '#eb2a14'], ['#2436ff', '#fff'], ['#ffbe0b', '#1d0b2e'], ['#1d0b2e', '#ffb0d8'], ['#0a6b45', '#ffbe0b'], ['#fff', '#2436ff'], ['#7ccbf0', '#1d0b2e']];
  const TILT = [-5, 4, -3, 6, -4, 5, -6, 3, -4, 5, -3];
  const HEART = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M50 100C18 74 0 56 0 30 0 12 12 0 27 0c10 0 18 5 23 14C55 5 63 0 73 0c15 0 27 12 27 30 0 26-18 44-50 70z"/></svg>';
  const title = document.getElementById('title');
  const ctx = document.createElement('canvas').getContext('2d');
  const other = (now, list) => (now + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;

  function paint(cut, snap) {
    const [bg, fg] = PAPERS[cut.paper], paper = document.createElement('span');
    paper.className = snap ? 'paper snap' : 'paper';
    paper.style.cssText = `--bg:${bg};--fg:${fg}`;
    if (cut.char === '♥') paper.innerHTML = HEART;
    else {
      // Centre the letter's actual ink on the 172 x 200 paper, whatever the typeface.
      const face = FACES[cut.face];
      ctx.font = `200px "${face}"`;
      const m = ctx.measureText(cut.char);
      const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      const base = 100 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2, s = Math.min(136 / w, 156 / h);
      const x = 86 - (w / 2 - m.actualBoundingBoxLeft) * s, y = 100 - (base - m.actualBoundingBoxAscent + h / 2) * s;
      paper.innerHTML = `<b style="font-family:'${face}';transform:translate(${x}px,${y}px) scale(${s})">${cut.char}</b>`;
    }
    cut.el.replaceChildren(paper);
  }
  function swap(cut) {
    cut.face = other(cut.face, FACES);
    cut.paper = other(cut.paper, PAPERS);
    paint(cut, !still);
  }

  function setup() {
    const cuts = [...'GAMESFOR♥US'].map((char, k) => {
      const el = document.createElement('span');
      el.className = 'cut';
      el.style.setProperty('--rot', `${TILT[k]}deg`);
      const cut = { el, char, face: k * 4 % FACES.length, paper: k * 3 % PAPERS.length };
      paint(cut);
      el.addEventListener('pointerenter', () => swap(cut));
      return cut;
    });
    const row = (...parts) => {
      const r = document.createElement('span');
      r.className = 'row';
      parts.forEach((part, i) => {
        if (i) r.append(Object.assign(document.createElement('span'), { className: 'gap' }));
        r.append(...part.map(c => c.el));
      });
      return r;
    };
    const fit = Object.assign(document.createElement('span'), { className: 'fit' });
    fit.setAttribute('aria-hidden', 'true');
    title.replaceChildren(fit);
    title.className = 'ready';

    // One line where there's width for it, two on phones, scaled to fill the space.
    let lines;
    function layout() {
      const W = title.clientWidth, H = title.clientHeight, n = W / H > 4 ? 1 : 2;
      if (n !== lines) fit.replaceChildren(...n === 1
        ? [row(cuts.slice(0, 5), cuts.slice(5, 8), cuts.slice(8, 9), cuts.slice(9))]
        : [row(cuts.slice(0, 5)), row(cuts.slice(5))]);
      lines = n;
      const w = fit.offsetWidth, h = fit.offsetHeight, fy = H / (h + 20);
      const sx = Math.min(W / w, fy * 1.3), sy = Math.min(fy, sx * 1.3);
      fit.style.transform = `translate(${(W - w * sx) / 2}px,${(H - h * sy) / 2}px) scale(${sx},${sy})`;
    }
    layout();
    addEventListener('resize', layout);

    if (still) return;
    let last;
    setInterval(() => {
      const rest = cuts.filter(c => c !== last);
      swap(last = rest[Math.floor(Math.random() * rest.length)]);
    }, EVERY);
  }

  title.className = 'wait';
  const fonts = Promise.all(FACES.map(f => document.fonts.load(`200px "${f}"`, 'GAMESFORU').catch(() => {})));
  Promise.race([fonts, new Promise(r => setTimeout(r, 2500))]).then(setup);
})();
