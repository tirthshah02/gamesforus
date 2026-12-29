// Prime Suspect: a murder mystery on a grid. Put everyone where their clue
// says they were, one person per row and column; whoever is alone in a room
// with the victim did it. Play one shared board together, or race on your own.

const cases = require('./suspect-cases');

const MISS_WAIT = 15000; // in a race, a wrong accusation costs this long
const MAX_UNDO = 200;
const clock = { now: () => Date.now() };

function createGame(players) {
  return { players, phase: 'menu', level: 'easy', mode: 'together', file: null, boards: {}, result: null };
}

const newBoard = () => ({ placed: {}, out: [], notes: {}, past: [], misses: 0, hints: 0, waitUntil: 0, say: null });
const boardOf = (state, id) => state.boards[state.mode === 'race' ? id : 'all'];

function open(state, { level, mode }) {
  if (state.phase === 'play') return; // someone else opened it first
  if (!Object.hasOwn(cases.LEVELS, level)) throw new Error('Pick a level');
  if (mode !== 'together' && mode !== 'race') throw new Error('Pick how to play');
  if (mode === 'race' && state.players.length < 2) throw new Error('You need someone to race');
  state.file = cases.makeCase(level, state.file && state.file.title);
  Object.assign(state, { level, mode, phase: 'play', result: null, boards: {}, startedAt: clock.now() });
  for (const id of mode === 'race' ? state.players.map(p => p.id) : ['all']) state.boards[id] = newBoard();
}

// --- Changing a board ----------------------------------------------------
function change(board, fn) {
  const before = JSON.stringify([board.placed, board.out, board.notes]);
  fn();
  if (JSON.stringify([board.placed, board.out, board.notes]) === before) return;
  board.past.push(before);
  if (board.past.length > MAX_UNDO) board.past.shift();
  board.say = null;
}

function checkCell(state, cell) {
  const { plan } = state.file;
  if (!Number.isInteger(cell) || cell < 0 || cell >= plan.n ** 2) throw new Error('That’s off the map');
  if (cases.SOLID[plan.obj[cell]]) throw new Error('Nobody can stand there');
}
function checkWho(state, who) {
  if (!Number.isInteger(who) || !state.file.people[who]) throw new Error('Who?');
}

function place(state, board, { who, cell }) {
  checkWho(state, who);
  if (cell === null) return change(board, () => { delete board.placed[who]; });
  checkCell(state, cell);
  const there = Object.keys(board.placed).find(p => board.placed[p] === cell);
  if (there != null && +there !== who) throw new Error(`${state.file.people[there].name} is already there`);
  change(board, () => {
    board.placed[who] = cell;
    board.out = board.out.filter(x => x !== cell);
  });
}

function mark(state, board, { cells: list, on }) {
  if (!Array.isArray(list) || list.length > 64) throw new Error('That’s off the map');
  list.forEach(x => checkCell(state, x));
  const taken = Object.values(board.placed);
  change(board, () => {
    const out = new Set(board.out);
    for (const x of list) if (!on) out.delete(x); else if (!taken.includes(x)) out.add(x);
    board.out = [...out];
  });
}

function note(state, board, { who, cell }) {
  checkWho(state, who);
  checkCell(state, cell);
  change(board, () => {
    const now = board.notes[cell] || [];
    const next = now.includes(who) ? now.filter(p => p !== who) : [...now, who].sort((a, b) => a - b);
    if (next.length) board.notes[cell] = next; else delete board.notes[cell];
  });
}

function undo(board) {
  if (!board.past.length) return;
  [board.placed, board.out, board.notes] = JSON.parse(board.past.pop());
  board.say = null;
}

// --- Solving it ----------------------------------------------------------
function accuse(state, id, board) {
  const { people, solution, plan } = state.file, now = clock.now();
  if (now < board.waitUntil) throw new Error('Take a breath before you accuse again');
  if (people.some(p => board.placed[p.id] == null)) throw new Error('Place everyone first');
  const right = people.filter(p => board.placed[p.id] === solution[p.id]).length;
  if (right === people.length) return finish(state, id);
  board.misses++;
  if (state.mode === 'race') board.waitUntil = now + MISS_WAIT;
  const rooms = people.filter(p => !p.victim && plan.roomOf[board.placed[p.id]] === plan.roomOf[board.placed[0]]);
  const lead = rooms.length === 1 ? `It doesn’t add up against ${rooms[0].name}.` : `Nobody is alone with ${people[0].name}.`;
  board.say = { tone: 'bad', text: `${lead} ${right} of ${people.length} are in the right place.` };
}

function finish(state, winner) {
  state.phase = 'solved';
  state.result = { winner, time: clock.now() - state.startedAt };
}

function hint(state, board) {
  if (state.mode === 'race') throw new Error('No hints in a race');
  const { people, solution, plan, clues } = state.file;
  const wrong = people.find(p => board.placed[p.id] != null && board.placed[p.id] !== solution[p.id]);
  const next = wrong ? null : cases.nextPerson(plan, clues, board.placed);
  if (!wrong && next == null) throw new Error('Everyone is where they should be');
  board.hints++;
  board.say = wrong
    ? { tone: 'hint', who: wrong.id, text: `${wrong.name} wasn’t there. Read that clue again.` }
    : { tone: 'hint', who: next, text: `Look at ${people[next].name} next. There’s enough to work out where they were.` };
}

function act(state, playerId, action) {
  if (!state.players.some(p => p.id === playerId)) throw new Error('You’re not in this game');
  if (action.type === 'deal') return; // rooms start at the menu
  if (action.type === 'open') return open(state, action);
  if (action.type === 'menu') {
    if (state.phase === 'solved') state.phase = 'menu';
    return;
  }
  if (state.phase !== 'play') throw new Error('This case is closed');
  const board = boardOf(state, playerId);
  switch (action.type) {
    case 'place': return place(state, board, action);
    case 'mark': return mark(state, board, action);
    case 'note': return note(state, board, action);
    case 'undo': return undo(board);
    case 'clear': return change(board, () => { board.placed = {}; board.out = []; board.notes = {}; });
    case 'accuse': return accuse(state, playerId, board);
    case 'hint': return hint(state, board);
    case 'giveup': return finish(state, null);
  }
  throw new Error('Unknown action');
}

function viewFor(state, playerId) {
  const v = { phase: state.phase, level: state.level, mode: state.mode, players: state.players };
  if (state.phase === 'menu') return v;
  const { title, plan, people } = state.file, board = boardOf(state, playerId), now = clock.now();
  const { n, roomOf, obj, rooms } = plan;
  Object.assign(v, {
    caseId: state.startedAt, title, n, roomOf, obj, rooms, people,
    solid: obj.map(o => !!cases.SOLID[o]),
    names: { ...cases.OPEN, ...cases.SOLID },
    placed: board.placed, out: board.out, notes: board.notes, canUndo: board.past.length > 0,
    say: board.say, misses: board.misses, hints: board.hints,
    wait: Math.max(0, board.waitUntil - now),
    elapsed: state.result ? state.result.time : now - state.startedAt,
  });
  if (state.mode === 'race') {
    v.progress = state.players.map(p => ({ id: p.id, placed: Object.keys(state.boards[p.id].placed).length }));
  }
  if (state.phase === 'solved') Object.assign(v, { solution: state.file.solution, killer: state.file.killer, winner: state.result.winner });
  return v;
}

module.exports = {
  id: 'suspect', name: 'Prime Suspect', minPlayers: 1, maxPlayers: 6,
  createGame, act, viewFor, clock, MISS_WAIT,
};
