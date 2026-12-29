// Case generator for Prime Suspect.
//
// A case is an n×n floor plan split into rooms, with one person in every row
// and every column. Each suspect gives one true clue; the victim shares their
// room with exactly one other person, the killer. A case is only used if the
// solver below reaches the full answer by elimination alone. Every
// elimination it makes is sound, so that also proves the answer is unique.

// probes: how many "suppose they were here…" steps a case may need (atLeast: must need).
const LEVELS = {
  easy: { n: 5, rooms: 4, probes: 0, weaken: 2, maxRelational: 1 },
  medium: { n: 6, rooms: 5, probes: 0, weaken: 8, maxRelational: 3 },
  hard: { n: 7, rooms: 6, probes: 6, atLeast: 1, weaken: 8, maxRelational: 5 },
  expert: { n: 8, rooms: 7, probes: 14, atLeast: 2, weaken: 10, maxRelational: 6 },
};

// Things people can be on, and things that fill their square.
const OPEN = { chair: 'a chair', sofa: 'a sofa', bed: 'a bed', rug: 'a rug' };
const SOLID = {
  table: 'a table', plant: 'a plant', shelf: 'a bookshelf', lamp: 'a lamp', piano: 'a piano', stove: 'a stove',
  statue: 'a statue', crate: 'a crate', barrel: 'a barrel', fountain: 'a fountain', clock: 'a clock',
};

// Each scene: rooms as [name, open things, solid things].
const SCENES = [
  { title: 'Murder at the Country House', rooms: [
    ['Library', ['chair', 'rug'], ['shelf', 'lamp']],
    ['Kitchen', ['chair'], ['stove', 'table', 'crate']],
    ['Bedroom', ['bed', 'rug'], ['lamp', 'clock']],
    ['Conservatory', ['chair', 'sofa'], ['plant', 'fountain']],
    ['Music Room', ['chair', 'rug'], ['piano', 'plant']],
    ['Dining Room', ['chair', 'rug'], ['table', 'clock']],
    ['Great Hall', ['rug', 'sofa'], ['statue', 'clock']],
    ['Wine Cellar', ['chair'], ['barrel', 'crate']],
  ] },
  { title: 'Murder at the Grand Hotel', rooms: [
    ['Lobby', ['sofa', 'rug'], ['clock', 'plant']],
    ['Cocktail Bar', ['chair', 'sofa'], ['barrel', 'table']],
    ['Ballroom', ['chair', 'rug'], ['piano', 'statue']],
    ['Honeymoon Suite', ['bed', 'sofa'], ['lamp', 'plant']],
    ['Kitchen', ['chair'], ['stove', 'crate', 'table']],
    ['Roof Garden', ['chair', 'sofa'], ['fountain', 'plant']],
    ['Reading Room', ['chair', 'rug'], ['shelf', 'lamp']],
    ['Staff Room', ['bed', 'chair'], ['table', 'clock']],
  ] },
  { title: 'Murder on the Steamship', rooms: [
    ['Captain’s Cabin', ['bed', 'rug'], ['clock', 'lamp']],
    ['Galley', ['chair'], ['stove', 'barrel', 'table']],
    ['Cargo Hold', ['chair'], ['crate', 'barrel']],
    ['Saloon', ['sofa', 'rug'], ['piano', 'table']],
    ['Sun Deck', ['chair', 'sofa'], ['plant', 'table']],
    ['Chart Room', ['chair', 'rug'], ['shelf', 'lamp']],
    ['Sick Bay', ['bed', 'chair'], ['shelf', 'plant']],
    ['Promenade', ['sofa', 'chair'], ['statue', 'fountain']],
  ] },
  { title: 'Murder at the Museum', rooms: [
    ['Sculpture Hall', ['sofa', 'rug'], ['statue', 'fountain']],
    ['Archive', ['chair'], ['shelf', 'crate', 'lamp']],
    ['Café', ['chair', 'sofa'], ['table', 'plant']],
    ['Courtyard', ['chair'], ['fountain', 'plant', 'statue']],
    ['Clock Room', ['chair', 'rug'], ['clock', 'table']],
    ['Period Bedroom', ['bed', 'rug'], ['lamp', 'clock']],
    ['Loading Bay', ['chair'], ['crate', 'barrel']],
    ['Concert Room', ['chair', 'rug'], ['piano', 'plant']],
  ] },
  { title: 'Murder at the Theatre', rooms: [
    ['Stage', ['bed', 'rug'], ['piano', 'lamp']],
    ['Dressing Room', ['chair', 'sofa'], ['lamp', 'plant']],
    ['Foyer', ['sofa', 'rug'], ['statue', 'plant']],
    ['Prop Store', ['bed', 'chair'], ['crate', 'clock', 'statue']],
    ['Theatre Bar', ['chair', 'sofa'], ['barrel', 'table']],
    ['Script Room', ['chair', 'rug'], ['shelf', 'table']],
    ['Canteen', ['chair'], ['stove', 'table']],
    ['Royal Box', ['chair', 'rug'], ['lamp', 'clock']],
  ] },
];

// First letters are all different: the letter is how a person shows in notes.
const CAST = ['Asha', 'Basil', 'Clementine', 'Dev', 'Esme', 'Felix', 'Greta', 'Hugo', 'Ines', 'Jasper', 'Kiran', 'Lola', 'Monty', 'Nila'];

const rand = n => Math.floor(Math.random() * n);
const pick = a => a[rand(a.length)];
function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// --- Floor plan ----------------------------------------------------------
function makePlan(level, scene) {
  const { n, rooms: count } = LEVELS[level];
  // Cut the largest room in two until there are enough. No room is thinner than 2.
  let rects = [{ r: 0, c: 0, h: n, w: n }];
  while (rects.length < count) {
    const able = rects.filter(q => q.h >= 4 || q.w >= 4).sort((a, b) => b.h * b.w - a.h * a.w);
    if (!able.length) return null;
    const q = able[0];
    const across = q.h >= 4 && (q.w < 4 || q.h > q.w || (q.h === q.w && rand(2)));
    const at = 2 + rand((across ? q.h : q.w) - 3);
    rects = rects.filter(x => x !== q).concat(across
      ? [{ ...q, h: at }, { ...q, r: q.r + at, h: q.h - at }]
      : [{ ...q, w: at }, { ...q, c: q.c + at, w: q.w - at }]);
  }
  const roomOf = Array(n * n).fill(0), obj = Array(n * n).fill(null);
  const kinds = shuffle(scene.rooms).slice(0, count);
  rects.forEach((q, i) => {
    const cells = [];
    for (let r = q.r; r < q.r + q.h; r++) for (let c = q.c; c < q.c + q.w; c++) { roomOf[r * n + c] = i; cells.push(r * n + c); }
    const [, open, solid] = kinds[i];
    if (open.includes('rug') && cells.length >= 6 && rand(3)) {
      const h = Math.min(q.h, 1 + rand(2)), w = h === 1 ? Math.min(q.w, 2 + rand(2)) : 2;
      const r0 = q.r + rand(q.h - h + 1), c0 = q.c + rand(q.w - w + 1);
      for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) obj[r * n + c] = 'rug';
    }
    const free = shuffle(cells.filter(x => !obj[x]));
    const nSolid = Math.max(1, Math.round(cells.length * .24)), nOpen = Math.max(1, Math.round(cells.length * .18));
    const seats = open.filter(o => o !== 'rug');
    for (let k = 0; k < nSolid && free.length > 1; k++) obj[free.pop()] = k < solid.length ? solid[k] : pick(solid);
    for (let k = 0; k < nOpen && seats.length && free.length > 1; k++) obj[free.pop()] = pick(seats);
  });
  return { n, roomOf, obj, rooms: kinds.map(k => k[0]), rects };
}

// One person per row and column, exactly two of them in the victim's room.
function seatPeople(plan) {
  const { n, roomOf, obj } = plan;
  for (let tries = 0; tries < 60; tries++) {
    const cols = shuffle([...Array(n).keys()]);
    const cells = cols.map((c, r) => r * n + c);
    if (cells.some(x => SOLID[obj[x]])) continue;
    const per = {};
    for (const x of cells) (per[roomOf[x]] ||= []).push(x);
    const pairs = Object.values(per).filter(l => l.length === 2);
    if (!pairs.length) continue;
    const [victim] = shuffle(pick(pairs));
    // The victim is always person 0.
    return [victim, ...shuffle(cells.filter(x => x !== victim))];
  }
  return null;
}

// --- Clues ---------------------------------------------------------------
// where: things true of a square on its own.
//   room, on, beside, corner, row, col
// rel: things about other people.
//   same(who), north/south/west/east(who[, by]), alone, pair, only (nobody else is on/beside that thing)
const besideAll = plan => plan.obj.map((_, x) => {
  const { n, roomOf, obj } = plan, r = Math.floor(x / n), c = x % n, out = new Set();
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const R = r + dr, C = c + dc, y = R * n + C;
    if (R >= 0 && C >= 0 && R < n && C < n && roomOf[y] === roomOf[x] && SOLID[obj[y]]) out.add(obj[y]);
  }
  return out;
});

function fits(plan, w, x) {
  const { n, roomOf, obj, near, rects } = plan, r = Math.floor(x / n), c = x % n;
  switch (w.t) {
    case 'room': return roomOf[x] === w.room;
    case 'on': return obj[x] === w.obj;
    case 'beside': return near[x].has(w.obj);
    case 'row': return r === w.i;
    case 'col': return c === w.i;
    case 'corner': {
      const q = rects[roomOf[x]];
      return (r === q.r || r === q.r + q.h - 1) && (c === q.c || c === q.c + q.w - 1);
    }
  }
  throw new Error(`Unknown clue ${w.t}`);
}

// Is `a` this way from `b`?
function heading(plan, rel, a, b) {
  const { n, roomOf } = plan;
  const dr = Math.floor(b / n) - Math.floor(a / n), dc = b % n - a % n;
  if (rel.t === 'same') return roomOf[a] === roomOf[b];
  const d = { north: dr, south: -dr, west: dc, east: -dc }[rel.t];
  return rel.by ? d === rel.by : d > 0;
}
const AXIS = { north: 'row', south: 'row', west: 'col', east: 'col', same: 'room' };
const isPairwise = rel => rel && rel.who != null;

// Does a finished arrangement satisfy a clue? (Used to test the generator.)
function holds(plan, clue, me, cells) {
  const { roomOf } = plan, x = cells[me];
  if (!clue.where.every(w => fits(plan, w, x))) return false;
  const rel = clue.rel;
  if (!rel) return true;
  if (isPairwise(rel)) return heading(plan, rel, x, cells[rel.who]);
  const mates = cells.filter((y, i) => i !== me && roomOf[y] === roomOf[x]).length;
  if (rel.t === 'alone') return mates === 0;
  if (rel.t === 'pair') return mates === 1;
  if (rel.t === 'only') return cells.every((y, i) => i === me || !fits(plan, clue.where[0], y));
  throw new Error(`Unknown clue ${rel.t}`);
}

function trueClues(plan, cells, me) {
  const { n, roomOf, obj, near } = plan, x = cells[me], r = Math.floor(x / n), c = x % n;
  const room = { t: 'room', room: roomOf[x] };
  const spots = [];
  if (OPEN[obj[x]]) spots.push({ t: 'on', obj: obj[x] });
  for (const o of near[x]) spots.push({ t: 'beside', obj: o });
  if (fits(plan, { t: 'corner' }, x)) spots.push({ t: 'corner' });
  const lines = [];
  if (r === 0 || r === n - 1) lines.push({ t: 'row', i: r });
  if (c === 0 || c === n - 1) lines.push({ t: 'col', i: c });

  const rels = [];
  cells.forEach((y, who) => {
    if (who === me) return;
    // Sharing a room with the victim would be a confession.
    if (who && me && roomOf[y] === roomOf[x]) rels.push({ t: 'same', who });
    const dr = Math.floor(y / n) - r, dc = y % n - c;
    const ns = dr > 0 ? 'north' : 'south', we = dc > 0 ? 'west' : 'east';
    rels.push({ t: ns, who }, { t: we, who });
    if (Math.abs(dr) <= 3) rels.push({ t: ns, who, by: Math.abs(dr) });
    if (Math.abs(dc) <= 3) rels.push({ t: we, who, by: Math.abs(dc) });
  });
  const out = [{ where: [room] }];
  for (const s of [...spots, ...lines]) out.push({ where: [s] });
  for (const s of [...spots, ...lines]) out.push({ where: [room, s] });
  for (const s of spots) for (const l of lines) out.push({ where: [s, l] });
  for (const rel of rels) {
    out.push({ where: [], rel });
    for (const s of spots) out.push({ where: [s], rel });
  }
  for (const t of ['alone', 'pair']) {
    out.push({ where: [], rel: { t } });
    for (const s of spots) out.push({ where: [s], rel: { t } });
  }
  for (const s of spots) if (s.t !== 'corner') out.push({ where: [s], rel: { t: 'only' } });
  return out.filter(k => holds(plan, k, me, cells));
}

// --- Solver --------------------------------------------------------------
// Each person's possible squares are a 64-bit set held as two 32-bit halves.
const bits = v => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
function maskOf(size, test) {
  let lo = 0, hi = 0;
  for (let x = 0; x < size; x++) if (test(x)) { if (x < 32) lo |= 1 << x; else hi |= 1 << (x - 32); }
  return [lo, hi];
}
const row = (size, f) => Array.from({ length: size }, (_, x) => maskOf(size, y => f(x, y)));
const cellsOf = (lo, hi) => {
  const out = [];
  for (let i = 0; i < 32; i++) if (lo >>> i & 1) out.push(i);
  for (let i = 0; i < 32; i++) if (hi >>> i & 1) out.push(i + 32);
  return out;
};

function planMasks(plan) {
  if (plan.masks) return plan.masks;
  const { n, roomOf, obj } = plan, size = n * n;
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(maskOf(size, x => Math.floor(x / n) === i), maskOf(size, x => x % n === i));
  // Not enumerable, so a plan can still be sent as JSON.
  Object.defineProperty(plan, 'masks', { value: {
    stand: maskOf(size, x => !SOLID[obj[x]]),
    lines,
    links: {},
    rooms: plan.rooms.map((_, i) => maskOf(size, x => roomOf[x] === i)),
    clear: obj.map((_, x) => maskOf(size, y => Math.floor(x / n) !== Math.floor(y / n) && x % n !== y % n)),
  } });
  return plan.masks;
}

// clues[i] belongs to person i; the victim's clue is that they're one of a pair.
function setup(plan, clues, placed = {}) {
  const M = planMasks(plan), size = plan.n ** 2, N = clues.length;
  const lo = new Int32Array(N).fill(M.stand[0]), hi = new Int32Array(N).fill(M.stand[1]);
  const and = (p, [a, b]) => { lo[p] &= a; hi[p] &= b; };
  const links = [], counts = [];
  clues.forEach((k, p) => {
    for (const w of k.where) and(p, maskOf(size, x => fits(plan, w, x)));
    const rel = k.rel;
    if (!rel) return;
    if (isPairwise(rel)) {
      // The same directions come up in every attempt, so each table is built once per plan.
      const [from, to] = M.links[`${rel.t}${rel.by || ''}`] ||= [
        row(size, (x, y) => heading(plan, rel, x, y)), row(size, (x, y) => heading(plan, rel, y, x))];
      links.push([p, rel.who, from], [rel.who, p, to]);
    } else if (rel.t === 'only') {
      const m = maskOf(size, x => !fits(plan, k.where[0], x));
      for (let q = 0; q < N; q++) if (q !== p) and(q, m);
    } else counts.push([p, rel.t === 'alone' ? 0 : 1]);
  });
  for (const p in placed) and(+p, maskOf(size, x => x === placed[p]));
  return { M, N, lo, hi, links, counts };
}

// Eliminate until nothing changes. False if someone has nowhere left to be.
function propagate(S) {
  const { M, N, lo, hi, links, counts } = S;
  let changed = true;
  const and = (p, a, b) => {
    const l = lo[p] & a, h = hi[p] & b;
    if (l !== lo[p] || h !== hi[p]) { lo[p] = l; hi[p] = h; changed = true; }
  };
  const drop = (p, x) => (x < 32 ? and(p, ~(1 << x), -1) : and(p, -1, ~(1 << (x - 32))));
  while (changed) {
    changed = false;
    for (let p = 0; p < N; p++) if (!(lo[p] | hi[p])) return false;
    // A square is out if being there leaves someone else with nowhere to go.
    for (let p = 0; p < N; p++) for (const x of cellsOf(lo[p], hi[p])) {
      const [a, b] = M.clear[x];
      for (let q = 0; q < N; q++) if (q !== p && !((lo[q] & a) | (hi[q] & b))) { drop(p, x); break; }
    }
    for (const [p, q, ok] of links) for (const x of cellsOf(lo[p], hi[p])) {
      const [a, b] = ok[x], [c, d] = M.clear[x];
      if (!((lo[q] & a & c) | (hi[q] & b & d))) drop(p, x);
    }
    // Every row and column needs someone.
    for (const [a, b] of M.lines) {
      let who = -1, many = false;
      for (let p = 0; p < N; p++) if ((lo[p] & a) | (hi[p] & b)) { if (who >= 0) { many = true; break; } who = p; }
      if (who < 0) return false;
      if (!many) and(who, a, b);
    }
    // "Alone" and "one other person" clues, room by room.
    for (const [p, want] of counts) for (const [a, b] of M.rooms) {
      if (!((lo[p] & a) | (hi[p] & b))) continue;
      const must = [], may = [];
      for (let q = 0; q < N; q++) if (q !== p && ((lo[q] & a) | (hi[q] & b))) ((lo[q] & ~a) | (hi[q] & ~b) ? may : must).push(q);
      if (must.length > want || must.length + may.length < want) { and(p, ~a, ~b); continue; }
      if ((lo[p] & ~a) | (hi[p] & ~b)) continue; // not certain they're in this room yet
      if (must.length === want) for (const q of may) and(q, ~a, ~b);
      else if (must.length + may.length === want) for (const q of may) and(q, a, b);
    }
  }
  return true;
}

const sizeOf = (S, p) => bits(S.lo[p]) + bits(S.hi[p]);
const settled = S => { for (let p = 0; p < S.N; p++) if (sizeOf(S, p) !== 1) return false; return true; };

// Rule out one square by supposing it and hitting a contradiction.
function probe(S) {
  const order = [...Array(S.N).keys()].filter(p => sizeOf(S, p) > 1).sort((a, b) => sizeOf(S, a) - sizeOf(S, b));
  for (const p of order) for (const x of cellsOf(S.lo[p], S.hi[p])) {
    const T = { ...S, lo: S.lo.slice(), hi: S.hi.slice() };
    T.lo[p] = x < 32 ? 1 << x : 0;
    T.hi[p] = x < 32 ? 0 : 1 << (x - 32);
    if (propagate(T)) continue;
    if (x < 32) S.lo[p] &= ~(1 << x); else S.hi[p] &= ~(1 << (x - 32));
    return propagate(S);
  }
  return false;
}

function solve(plan, clues, maxProbes) {
  const S = setup(plan, clues);
  let probes = 0;
  if (!propagate(S)) return { solved: false, S };
  while (!settled(S)) {
    if (probes >= maxProbes || !probe(S)) return { solved: false, S };
    probes++;
  }
  return { solved: true, probes, cells: [...Array(S.N).keys()].map(p => cellsOf(S.lo[p], S.hi[p])[0]) };
}

// Someone not yet placed whose square can be worked out from what's on the board.
function nextPerson(plan, clues, placed) {
  const S = setup(plan, clues, placed);
  if (!propagate(S)) return null;
  for (let guard = 0; guard < 64; guard++) {
    for (let p = 0; p < S.N; p++) if (!(p in placed) && sizeOf(S, p) === 1) return p;
    if (!probe(S)) return null;
  }
  return null;
}

// --- Words ---------------------------------------------------------------
const NUM = ['', 'one', 'two', 'three'];
function clueText(plan, clue, people) {
  const n = plan.n, rel = clue.rel;
  const bit = w => ({
    room: () => `in the ${plan.rooms[w.room]}`,
    on: () => `on ${OPEN[w.obj]}`,
    beside: () => `beside ${SOLID[w.obj]}`,
    corner: () => 'in the corner of a room',
    row: () => (w.i ? 'in the bottom row' : 'in the top row'),
    col: () => (w.i === n - 1 ? 'in the last column on the right' : 'in the first column on the left'),
  }[w.t]());
  const where = clue.where.map((w, i) => (w.t === 'corner' && i && clue.where[0].t === 'room' ? 'in a corner' : bit(w))).join(', ');
  if (!rel) return `I was ${where}.`;
  if (rel.t === 'only') return `I was the only person ${where}.`;
  const name = isPairwise(rel) && people[rel.who].name;
  const line = rel.t === 'north' || rel.t === 'south' ? 'row' : 'column';
  const what = rel.t === 'same' ? `in the same room as ${name}`
    : rel.t === 'alone' ? 'alone in the room'
      : rel.t === 'pair' ? 'with exactly one other person in the room'
        : rel.by ? `exactly ${NUM[rel.by]} ${line}${rel.by > 1 ? 's' : ''} ${rel.t} of ${name}`
          : `further ${rel.t} than ${name}`;
  return `I was ${where ? `${where}, and ` : ''}${what}.`;
}

// --- Putting a case together ---------------------------------------------
const VICTIM_CLUE = { where: [], rel: { t: 'pair' } };
const kindOf = k => [...k.where.map(w => w.t), k.rel ? k.rel.t + (k.rel.by ? '=' : '') : ''].join('+');

function tryCase(level, scene) {
  const L = LEVELS[level];
  const plan = makePlan(level, scene);
  if (!plan) return null;
  Object.defineProperty(plan, 'near', { value: besideAll(plan) });
  const cells = seatPeople(plan);
  if (!cells) return null;

  // How many squares a clue leaves open by itself: smaller is stronger.
  const size = plan.n ** 2, stand = planMasks(plan).stand;
  const pools = cells.map((_, me) => (me ? shuffle(trueClues(plan, cells, me)).map(k => {
    const [a, b] = maskOf(size, x => k.where.every(w => fits(plan, w, x)));
    k.open = bits(a & stand[0]) + bits(b & stand[1]);
    return k;
  }) : null));

  const varied = clues => {
    const seen = {};
    let relational = 0, exact = 0, beside = 0;
    for (const k of clues.slice(1)) {
      if ((seen[kindOf(k)] = (seen[kindOf(k)] || 0) + 1) > 2) return false;
      if (isPairwise(k.rel)) {
        relational++;
        // "A is north of B" next to "B is south of A" wastes a clue.
        const back = clues[k.rel.who].rel;
        if (isPairwise(back) && clues[back.who] === k && AXIS[back.t] === AXIS[k.rel.t]) return false;
      }
      if (k.rel?.by && ++exact > 2) return false;
      if (k.where.some(w => w.t === 'beside') && ++beside > Math.ceil(plan.n / 3)) return false;
    }
    return relational <= L.maxRelational;
  };
  const strong = me => {
    const s = pools[me].filter(k => k.open > 1).sort((a, b) => a.open - b.open).slice(0, 8);
    return pick(s.length ? s : pools[me]);
  };

  let clues = [VICTIM_CLUE, ...cells.slice(1).map((_, i) => strong(i + 1))];
  // Start from a case that needs no supposing (quick to check); loosening adds the difficulty.
  let res = solve(plan, clues, 0);
  for (let t = 0; t < 25 && !(res.solved && varied(clues)); t++) {
    const stuck = res.solved ? [] : [...Array(cells.length).keys()].filter(p => p && sizeOf(res.S, p) !== 1);
    const me = stuck.length ? pick(stuck) : 1 + rand(cells.length - 1);
    clues = clues.map((k, i) => (i === me ? strong(me) : k));
    res = solve(plan, clues, 0);
  }
  if (!res.solved || !varied(clues)) return null;

  // Now loosen each clue as far as the case still solves.
  for (const me of shuffle([...Array(cells.length).keys()].slice(1))) {
    const looser = pools[me].filter(k => k.open > clues[me].open).slice(0, L.weaken);
    for (const k of looser) {
      const next = clues.map((old, i) => (i === me ? k : old));
      if (!varied(next)) continue;
      const r = solve(plan, next, L.probes);
      if (r.solved) { clues = next; res = r; break; }
    }
  }
  if (res.probes < (L.atLeast || 0)) return null;
  return { plan, cells, clues, probes: res.probes };
}

function makeCase(level, avoidTitle) {
  if (!Object.hasOwn(LEVELS, level)) throw new Error('Unknown level');
  const scene = pick(SCENES.filter(s => s.title !== avoidTitle));
  let made = null;
  for (let t = 0; t < 5000 && !made; t++) made = tryCase(level, scene);
  if (!made) throw new Error('Couldn’t write a case. Try again.');
  const { plan, cells, clues } = made;

  const names = shuffle(CAST).slice(0, cells.length);
  const people = names.map((name, i) => ({ id: i, name, victim: i === 0 }));
  people.forEach((p, i) => {
    const { where, rel } = clues[i];
    p.clue = i ? clueText(plan, clues[i], people) : 'Alone with the killer.';
    // What the clue mentions, so the map can point at it.
    p.refs = i ? {
      rooms: where.filter(w => w.t === 'room').map(w => w.room),
      objs: where.filter(w => w.obj).map(w => w.obj),
      who: isPairwise(rel) ? [rel.who] : [],
    } : { rooms: [], objs: [], who: [] };
  });
  const killer = cells.findIndex((x, i) => i && plan.roomOf[x] === plan.roomOf[cells[0]]);
  return { title: scene.title, level, plan, people, clues, solution: cells, killer, probes: made.probes };
}

module.exports = { LEVELS, SCENES, OPEN, SOLID, CAST, makeCase, solve, holds, fits, nextPerson };
