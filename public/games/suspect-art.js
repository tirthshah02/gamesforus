// Prime Suspect drawings: furniture and faces, all inline SVG on a 48×48 square.
window.SuspectArt = (() => {
  const INK = '#221018', CREAM = '#fff2dc', RED = '#c8283c', WOOD = '#8f4f2a', LEAF = '#1f6b4a', GOLD = '#f2b632', STONE = '#d9d4d0', BLUE = '#2f5b8c';
  const g = inner => `<g stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${inner}</g>`;

  const THINGS = {
    chair: g(`<path fill="${RED}" d="M14 6h20v20H14z"/><path fill="${CREAM}" d="M11 26h26v7H11z"/><path fill="none" d="M14 33v10M34 33v10"/>`),
    sofa: g(`<path fill="${BLUE}" d="M9 12h30v18H9z"/><path fill="${CREAM}" d="M9 25h30v9H9zM24 25v9"/><path fill="${BLUE}" d="M4 20h7v18H4zM37 20h7v18h-7z"/>`),
    bed: g(`<path fill="${WOOD}" d="M4 9h6v32H4zM38 23h6v18h-6z"/><path fill="${CREAM}" d="M10 27h28v9H10z"/><path fill="${CREAM}" d="M11 19h10a3 3 0 0 1 3 3v5H11z"/><path fill="${BLUE}" d="M20 27c0-4 2-6 6-6h12v15H20z"/>`),
    table: g(`<path fill="${WOOD}" d="M4 15h40v8H4z"/><path fill="none" d="M10 23v19M38 23v19"/><path fill="${CREAM}" d="M19 8h9v7h-9z"/>`),
    plant: g(`<path fill="${LEAF}" d="M24 30C10 28 6 18 8 9c9 1 14 6 16 13 1-9 7-15 16-16 1 13-4 22-16 24z"/><path fill="${RED}" d="M15 30h18l-3 14H18z"/>`),
    shelf: g(`<path fill="${WOOD}" d="M6 5h36v38H6z"/><path fill="${INK}" d="M10 9h28v13H10zM10 26h28v13H10z"/><path stroke="none" fill="${RED}" d="M12 11h5v11h-5zM27 28h5v11h-5z"/><path stroke="none" fill="${GOLD}" d="M18 13h4v9h-4zM13 30h6v9h-6z"/><path stroke="none" fill="${CREAM}" d="M24 10h5v12h-5zM20 28h5v11h-5z"/><path stroke="none" fill="${BLUE}" d="M31 12h5v10h-5z"/>`),
    lamp: g(`<path fill="none" d="M24 22v20"/><path fill="${GOLD}" d="M15 5h18l6 17H9z"/><path fill="${INK}" d="M15 40h18v3H15z"/>`),
    piano: g(`<path fill="${INK}" d="M6 7h36v18H6z"/><path fill="${CREAM}" d="M4 25h40v9H4z"/><path fill="none" d="M12 25v5M20 25v5M28 25v5M36 25v5M9 34v9M39 34v9"/>`),
    stove: g(`<path fill="${STONE}" d="M7 10h34v33H7z"/><path fill="${INK}" d="M12 24h24v14H12z"/><circle cx="14" cy="17" r="2.5" fill="${RED}"/><circle cx="24" cy="17" r="2.5" fill="${RED}"/><circle cx="34" cy="17" r="2.5" fill="${RED}"/><path stroke="none" fill="${GOLD}" d="M20 37c-2-5 4-6 4-10 5 4 6 7 3 10z"/>`),
    statue: g(`<path fill="${STONE}" d="M12 36h24v8H12z"/><path fill="${STONE}" d="M14 36c0-9 4-12 10-12s10 3 10 12z"/><circle cx="24" cy="14" r="8.5" fill="${STONE}"/><path fill="none" d="M24 13v4M18 8c4 3 9 3 12 0"/>`),
    crate: g(`<path fill="#c98a4b" d="M6 8h36v34H6z"/><path fill="none" d="M6 17h36M6 33h36M12 17l24 16M36 17L12 33"/>`),
    barrel: g(`<path fill="${WOOD}" d="M13 5h22c6 12 6 26 0 38H13C7 31 7 17 13 5z"/><path fill="none" stroke="${GOLD}" stroke-width="3" d="M10.500 15h27M10.500 33h27"/><path fill="none" d="M24 5v38"/>`),
    fountain: g(`<path fill="${STONE}" d="M4 31h40l-5 12H9z"/><path fill="${STONE}" d="M21 18h6v13h-6z"/><path fill="none" stroke="${BLUE}" stroke-width="3" d="M24 14c-3-9-13-7-13 4v8M24 14c3-9 13-7 13 4v8"/>`),
    clock: g(`<path fill="${WOOD}" d="M13 3h22v42H13z"/><circle cx="24" cy="14" r="7.500" fill="${CREAM}"/><path fill="none" d="M24 9.500V14l3 2"/><path fill="${INK}" d="M18 26h12v14H18z"/><circle cx="24" cy="34" r="3" fill="${GOLD}"/>`),
  };
  const thing = name => (THINGS[name] ? `<svg viewBox="0 0 48 48" aria-hidden="true">${THINGS[name]}</svg>` : '');

  // back: behind the head. front: over it.
  const HAIR = {
    long: { back: 'M12 40V20C12 9 17 5 24 5s12 4 12 15v20z', front: 'M14 22C14 12 19 9 24 9s10 3 10 13c-3-5-6-7-11-8-2 4-5 6-9 8z' },
    bob: { back: 'M11 30V19C11 9 17 5 24 5s13 4 13 14v11z', front: 'M14 20c0-8 5-11 10-11s10 3 10 11z' },
    bun: { back: 'M24 0a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13z', front: 'M14 21c0-9 5-12 10-12s10 3 10 12c-3-5-6-6-10-6s-7 1-10 6z' },
    curls: { back: 'M24 3c6 0 9 3 10 6 5 2 6 8 4 12 2 5-1 10-5 11H15c-4-1-7-6-5-11-2-4-1-10 4-12 1-3 4-6 10-6z', front: 'M14 20c0-5 3-6 5-5 1-3 5-3 6-1 3-2 5 0 5 2 3-1 4 1 4 4 1-9-4-12-10-12s-11 3-10 12z' },
    short: { front: 'M14 22c-2-11 3-15 10-15 8 0 12 5 10 15-1-4-2-6-4-7-4 1-9 1-12-1-2 2-3 4-4 8z' },
    quiff: { front: 'M14 21c-2-8 1-11 4-11 0-5 9-8 15-4-1 1-1 2 0 3 2 3 2 7 1 12-1-4-3-6-5-7-5 1-10 0-12 0-2 2-2 4-3 7z' },
    bald: { front: 'M13.500 24c-1.500-3-1-6 .5-8 .5 3 .5 5 .5 8zM34.500 24c1.500-3 1-6-.5-8-.5 3-.5 5-.5 8z' },
  };
  const EXTRA = {
    glasses: `<g fill="none" stroke="${INK}" stroke-width="1.500"><circle cx="19.700" cy="23" r="3.600"/><circle cx="28.300" cy="23" r="3.600"/><path d="M23.300 23h1.400"/></g>`,
    moustache: `<path fill="HAIR" d="M24 26.500c3-1.500 6 0 7.500 2.500-3 .8-6 .5-7.500-.8-1.500 1.300-4.500 1.600-7.500.8 1.500-2.500 4.500-4 7.500-2.500z"/>`,
    beard: `<path fill="HAIR" d="M14.500 23c1 4 4 4 9.500 3 5.500 1 8.500 1 9.500-3 1 9-3 14-9.500 14s-10.500-5-9.500-14z"/><path stroke="#fff2dc" stroke-width="1.500" stroke-linecap="round" d="M22 30h4"/>`,
    bowler: `<path fill="${INK}" d="M14 15c0-9 4-13 10-13s10 4 10 13z"/><path stroke="${INK}" stroke-width="3.500" stroke-linecap="round" d="M10 15.500h28"/><path stroke="${RED}" stroke-width="2" d="M14.500 12.500h19"/>`,
    beret: `<path fill="${RED}" d="M11 14c-1-8 7-12 15-11 9 1 14 6 11 10-6-1-17-1-26 1z"/>`,
    earrings: `<g fill="${GOLD}"><circle cx="14" cy="29" r="2"/><circle cx="34" cy="29" r="2"/></g>`,
    bowtie: `<path fill="${RED}" d="M24 39l-7-4v8zM24 39l7-4v8z"/>`,
  };
  // backdrop, skin, hair colour, hair, clothes, extras
  const FACES = {
    Asha: ['#f2b632', '#a86b43', '#221018', 'long', '#c8283c', ['earrings']],
    Basil: ['#8ec5c0', '#f0c19a', '#d9d4d0', 'bald', '#2f5b8c', ['moustache', 'bowtie']],
    Clementine: ['#c6e08a', '#f7d3b4', '#e2701f', 'bob', '#1f6b4a', []],
    Dev: ['#f5a3b5', '#8f5836', '#221018', 'quiff', '#fff2dc', ['glasses']],
    Esme: ['#a9c6f0', '#6d4029', '#221018', 'curls', '#f2b632', ['earrings']],
    Felix: ['#f7cf83', '#f7d3b4', '#b5522a', 'short', '#4b3a86', ['bowtie']],
    Greta: ['#e9b8e6', '#f7d3b4', '#d9d4d0', 'bun', '#221018', ['glasses']],
    Hugo: ['#f28f6b', '#e5ac80', '#4a2b1b', 'short', '#1f6b4a', ['beard']],
    Ines: ['#9fdcb6', '#d99a6c', '#4a2b1b', 'long', '#fff2dc', ['beret']],
    Jasper: ['#c9bdf2', '#6d4029', '#221018', 'short', '#c8283c', ['bowler']],
    Kiran: ['#ffd9c2', '#a86b43', '#221018', 'quiff', '#2f5b8c', ['moustache']],
    Lola: ['#7fb7e6', '#f0c19a', '#f2b632', 'curls', '#c8283c', []],
    Monty: ['#d8d48a', '#f0c19a', '#8f4f2a', 'bald', '#4b3a86', ['bowler', 'moustache']],
    Nila: ['#f5a3b5', '#8f5836', '#221018', 'bun', '#1f6b4a', []],
  };
  function face(name, dead) {
    const [bg, skin, hair, style, clothes, extras] = FACES[name];
    const h = HAIR[style];
    const eyes = dead
      ? `<path fill="none" stroke="${INK}" stroke-width="1.800" stroke-linecap="round" d="M18 21l3.500 4M21.500 21l-3.500 4M26.500 21l3.500 4M30 21l-3.500 4"/>`
      : `<circle cx="19.700" cy="23" r="1.500" fill="${INK}"/><circle cx="28.300" cy="23" r="1.500" fill="${INK}"/>`;
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="${dead ? '#b9b2b4' : bg}" d="M0 0h48v48H0z"/>
      ${h.back ? `<path fill="${hair}" d="${h.back}"/>` : ''}
      <path fill="${skin}" d="M20 30h8v9h-8z"/><path fill="${clothes}" d="M5 48c0-9 7-12 15-12.500 1 3 7 3 8 0C36 36 43 39 43 48z"/>
      <path fill="${skin}" d="M14.500 20c0-7 4-11 9.500-11s9.500 4 9.500 11c0 8-4 13.500-9.500 13.500S14.500 28 14.500 20z"/>
      <path fill="${hair}" d="${h.front}"/>${eyes}
      ${extras.includes('beard') || extras.includes('moustache') ? '' : `<path fill="none" stroke="${INK}" stroke-width="1.500" stroke-linecap="round" d="M21.500 29h5"/>`}
      ${extras.map(x => EXTRA[x].replace('HAIR', hair)).join('')}</svg>`;
  }
  return { thing, face };
})();
