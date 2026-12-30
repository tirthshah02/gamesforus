// Homepage: toy-block title, card tilt and flip, room-code errors.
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

  // Deal the cards into even rows: one up to seven cards, two for any more. A card's --i only sets its place in the order.
  const slots = [...document.querySelectorAll('.slot')], place = s => parseFloat(s.style.getPropertyValue('--i'));
  const rows = slots.length > 7 ? 2 : 1, per = Math.ceil(slots.length / rows);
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

  // Title: toy blocks with the letter on four sides, rolling over one at a time.
  const EVERY = 800; // ms between rolls
  const PAINTS = [['#eb2a14', '#fff', '#a81a09'], ['#ffbe0b', '#1d0b2e', '#d68f00'], ['#2436ff', '#fff', '#1522b0'], ['#fff', '#eb2a14', '#ffd9ec'], ['#0a6b45', '#ffbe0b', '#064a2f']];
  const HEART = '<svg viewBox="0 0 100 100"><path d="M50 100C18 74 0 56 0 30 0 12 12 0 27 0c10 0 18 5 23 14C55 5 63 0 73 0c15 0 27 12 27 30 0 26-18 44-50 70z"/></svg>';
  const title = document.getElementById('title');

  function setup() {
    const blocks = [...'GAMESFOR♥US'].map((char, k) => {
      const side = (paint, transform, text = '') => {
        const [bg, fg, edge] = PAINTS[(k + paint) % PAINTS.length];
        return `<b style="--bg:${bg};--fg:${fg};--edge:${edge};transform:${transform} translateZ(80px)">${text}</b>`;
      };
      const el = document.createElement('span');
      el.className = 'block';
      el.style.setProperty('--k', k);
      el.innerHTML = `<span class="cube" style="--turn:${k % 2 ? 15 : -15}deg">${
        [0, 1, 2, 3].map(i => side(i, `rotateX(${i * 90}deg)`, char === '♥' ? HEART : char)).join('')
      }${side(4, 'rotateY(90deg)')}${side(4, 'rotateY(-90deg)')}</span>`;
      let spin = 0;
      const roll = () => el.firstChild.style.setProperty('--spin', `${spin -= 90}deg`);
      el.addEventListener('pointerenter', roll);
      return { el, roll };
    });

    const fit = document.createElement('span');
    fit.className = 'fit';
    fit.setAttribute('aria-hidden', 'true');
    title.replaceChildren(fit);
    title.className = 'ready';

    // Each layout is rows of words, a word being a run of blocks. Use whichever gives the biggest blocks.
    const LAYOUTS = [[[[0, 5], [5, 8], [8, 9], [9, 11]]], [[[0, 5]], [[5, 11]]], [[[0, 5]], [[5, 8]], [[8, 11]]]];
    const HEAD = 24, FOOT = 8; // how far a tilted block pokes out of its square
    const sizes = [];
    let used;
    function show(n) {
      if (n === used) return;
      used = n;
      fit.replaceChildren(...LAYOUTS[n].map(words => {
        const row = document.createElement('span');
        row.className = 'row';
        words.forEach(([from, to], i) => {
          if (i) row.append(Object.assign(document.createElement('span'), { className: 'gap' }));
          row.append(...blocks.slice(from, to).map(b => b.el));
        });
        return row;
      }));
    }
    LAYOUTS.forEach((_, n) => { show(n); sizes.push([fit.offsetWidth + 30, fit.offsetHeight + HEAD + FOOT]); });
    function layout() {
      const W = title.clientWidth, H = title.clientHeight - 14;
      const scales = sizes.map(([w, h]) => Math.min(W / w, H / h)), s = Math.max(...scales), n = scales.indexOf(s);
      show(n);
      const [w, h] = sizes[n];
      fit.style.transform = `translate(${(W - w * s) / 2 + 15 * s}px,${(H - h * s) / 2 + HEAD * s}px) scale(${s})`;
    }
    layout();
    addEventListener('resize', layout);

    if (still) return;
    let last;
    setInterval(() => {
      const rest = blocks.filter(b => b !== last);
      (last = rest[Math.floor(Math.random() * rest.length)]).roll();
    }, EVERY);
  }

  title.className = 'wait';
  const font = document.fonts.load('128px "Alfa Slab One"', 'GAMESFORU').catch(() => {});
  Promise.race([font, new Promise(r => setTimeout(r, 2500))]).then(setup);
})();
