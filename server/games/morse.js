// Morse Decode: a Morse signal plays for both players and they race to say what
// it was. Or one player sends the other a secret message and they take turns.
// Pure game logic. The server calls tick() when deadline() comes round. The
// answer is never in a decoder's view until the round is over.

const fs = require('fs');
const path = require('path');
const { Memory } = require('../memory');
const { CODE, LEVELS, DOTS, encode, timeline } = require('../../public/games/morse-code');

const WORDS = { short: [], long: [], phrase: [] };
{
  let list = null;
  for (const line of fs.readFileSync(path.join(__dirname, '..', 'content', 'morse.txt'), 'utf8').split('\n').map(s => s.trim())) {
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) list = WORDS[line.slice(1, -1)];
    else list.push(line.toUpperCase());
  }
}

const ROUNDS = { versus: 10, coop: 6 };
const TRIES = { versus: 3, coop: 5 };
const REPLAYS = 2;
const LEAD_MS = 2500;     // "get ready" before the first beep
const GRACE_MS = 10000;   // after the first right answer, time for the other to finish
const MESSAGE_MAX = 16;
// Full marks until the signal ends, sliding to `slow` over the next fallMs. Then the costs come off.
const PAY = { full: 100, slow: 50, fallMs: 20000, replay: 15, peek: 25, miss: 10, least: 5 };
const WINDOW = 10, NEEDED = 8; // 80% of the last 10 rounds unlocks the next level

const clock = { now: () => Date.now() };
const any = list => list[Math.floor(Math.random() * list.length)];
const lettersOf = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z]/g, '');

// Which letters of a guess are right, lining the two up so one missed letter
// doesn't throw out everything after it.
function hits(guess, answer) {
  const a = lettersOf(guess), b = lettersOf(answer);
  const d = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    d[i][j] = a[i] === b[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  }
  const ok = Array(a.length).fill(false);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { ok[i] = true; i++; j++; }
    else if (d[i + 1][j] >= d[i][j + 1]) i++;
    else j++;
  }
  return ok;
}

function createGame(players, _options, memory = new Memory()) {
  return {
    memory, // words anyone here has already decoded
    players: players.map(p => ({ id: p.id, name: p.name })),
    // Levels live in each player's browser, which hands them over with `profile`.
    progress: Object.fromEntries(players.map(p => [p.id, { level: 0, recent: [], loaded: false }])),
    settings: { mode: 'versus', speed: 'normal', level: null }, // null: the highest level you both have
    phase: 'ready', // ready → (compose →) live → reveal → … → done
    rounds: [],
    live: null,
    seq: 0,
    trouble: {},    // letters that keep being missed come up more often
    used: [],
  };
}

const shared = game => Math.min(...game.players.map(p => game.progress[p.id].level));
const levelNow = game => Math.min(game.settings.level == null ? Infinity : game.settings.level, shared(game));
const senderOf = game => game.players[game.rounds.length % game.players.length].id;
const decoders = game => game.players.map(p => p.id).filter(id => id !== game.live.sender);

function profile(game, playerId, { level, recent }) {
  const p = game.progress[playerId];
  if (!p || p.loaded) return game; // once a game is under way the server keeps count
  p.level = Number.isInteger(level) ? Math.min(LEVELS.length - 1, Math.max(0, level)) : 0;
  p.recent = Array.isArray(recent) ? recent.slice(-WINDOW).map(Boolean) : [];
  p.loaded = true;
  return game;
}

function settings(game, { mode, speed, level }) {
  if (game.phase !== 'ready') throw new Error('You can change this after the game');
  const s = game.settings;
  if (mode !== undefined) { if (!Object.hasOwn(ROUNDS, mode)) throw new Error('Unknown mode'); s.mode = mode; }
  if (speed !== undefined) { if (!Object.hasOwn(DOTS, speed)) throw new Error('Unknown speed'); s.speed = speed; }
  if (level !== undefined) {
    if (!Number.isInteger(level) || level < 0 || level > shared(game)) throw new Error('You haven’t both unlocked that level');
    s.level = level === shared(game) ? null : level;
  }
  return game;
}

function pickText(game, level) {
  const { kind, letters } = LEVELS[level];
  if (kind !== 'letter') {
    const fresh = WORDS[kind].filter(w => !game.used.includes(w) && [...lettersOf(w)].every(c => letters.includes(c)));
    return game.memory.deck(fresh.length ? fresh : WORDS[kind]).pop();
  }
  const before = level ? LEVELS[level - 1].letters : '';
  const last = game.used[game.used.length - 1];
  const bag = [];
  for (const c of letters) {
    if (c === last) continue;
    const weight = 2 + (before && !before.includes(c) ? 2 : 0) + (game.trouble[c] || 0);
    for (let i = 0; i < weight; i++) bag.push(c);
  }
  return any(bag);
}

function begin(game, text, level, sender = null) {
  const code = encode(text), dot = DOTS[game.settings.speed];
  const startAt = clock.now() + LEAD_MS;
  const signalEnd = startAt + timeline(code).length * dot;
  const ids = game.players.map(p => p.id);
  game.live = {
    id: ++game.seq, text, code, dot, level, sender, startAt, signalEnd,
    // Nobody is racing in message mode, so it has no time limit.
    closeAt: sender ? null : signalEnd + 25000 + 3000 * lettersOf(text).length,
    first: null,
    points: 0,
    state: Object.fromEntries(ids.map(id => [id, { tries: [], replays: 0, peeked: false, done: false, right: false }])),
  };
  game.used.push(text);
  game.phase = 'live';
  return game;
}

function go(game) {
  if (game.phase === 'reveal' && game.rounds.length >= ROUNDS[game.settings.mode]) game.phase = 'done';
  else if (game.phase === 'ready' || game.phase === 'reveal') {
    if (game.settings.mode === 'coop') game.phase = 'compose';
    else { const level = levelNow(game); begin(game, pickText(game, level), level); }
  }
  return game; // someone else may already have pressed it
}

function compose(game, playerId, text) {
  if (game.phase !== 'compose') throw new Error('No message to write right now');
  if (playerId !== senderOf(game)) throw new Error('It’s not your turn to send');
  const clean = String(text == null ? '' : text).trim().toUpperCase().replace(/\s+/g, ' ');
  if (!/^[A-Z ]+$/.test(clean)) throw new Error('Letters and spaces only');
  if (clean.length > MESSAGE_MAX) throw new Error(`Keep it to ${MESSAGE_MAX} letters`);
  return begin(game, clean, null, playerId);
}

function myRound(game, playerId) {
  if (game.phase !== 'live') throw new Error('That round is over');
  if (!decoders(game).includes(playerId)) throw new Error('You sent this one');
  const s = game.live.state[playerId];
  if (s.done) throw new Error('You’ve finished this round');
  return s;
}

function worth(live, s, now) {
  const late = Math.min(1, Math.max(0, (now - live.signalEnd) / PAY.fallMs));
  const pay = PAY.full - (PAY.full - PAY.slow) * late
    - PAY.replay * s.replays - (s.peeked ? PAY.peek : 0) - PAY.miss * s.tries.filter(t => !t.right).length;
  return Math.max(PAY.least, Math.round(pay));
}

function guess(game, playerId, text) {
  const s = myRound(game, playerId), live = game.live, now = clock.now();
  if (now < live.startAt) throw new Error('Wait for the signal');
  const g = lettersOf(text).slice(0, 40), answer = lettersOf(live.text);
  if (!g) throw new Error('Type what you heard');
  if (live.level != null && LEVELS[live.level].kind === 'letter' && g.length !== 1) throw new Error('It’s a single letter');
  if (s.tries.some(t => t.text === g)) throw new Error(`You already tried ${g}`);

  const right = g === answer;
  const pay = worth(live, s, now);
  s.tries.push({ text: g, hits: hits(g, answer), right });
  if (right) {
    s.right = s.done = true;
    if (!live.first) {
      live.first = playerId;
      live.points = pay;
      if (live.closeAt) live.closeAt = Math.min(live.closeAt, Math.max(now, live.signalEnd) + GRACE_MS);
    }
  } else if (s.tries.length >= TRIES[game.settings.mode]) s.done = true;
  return settle(game);
}

function pass(game, playerId) {
  myRound(game, playerId).done = true;
  return settle(game);
}

function replay(game, playerId) {
  const s = myRound(game, playerId);
  if (clock.now() < game.live.signalEnd - 300) throw new Error('Let it finish first');
  if (s.replays >= REPLAYS) throw new Error('No replays left');
  s.replays++;
  return game;
}

function peek(game, playerId) {
  myRound(game, playerId).peeked = true;
  return game;
}

function settle(game) {
  return decoders(game).every(id => game.live.state[id].done) ? finish(game) : game;
}

function finish(game) {
  const { text, code, dot, level, sender, first, points, state } = game.live;
  const round = { text, code, dot, level, sender, first, points, results: {}, unlocked: {} };
  for (const id of decoders(game)) {
    const { tries, right, replays, peeked } = state[id];
    round.results[id] = { tries, right, replays, peeked };
    if (sender) continue; // messages are for fun and don't count towards a level
    for (const c of new Set(lettersOf(text))) {
      game.trouble[c] = Math.min(8, Math.max(0, (game.trouble[c] || 0) + (right && tries.length === 1 ? -1 : 3)));
    }
    // Only rounds at your own level count, and only if you were right first time.
    const p = game.progress[id];
    if (level !== p.level) continue;
    p.recent = [...p.recent, right && tries.length === 1].slice(-WINDOW);
    if (p.level < LEVELS.length - 1 && p.recent.length === WINDOW && p.recent.filter(Boolean).length >= NEEDED) {
      p.level++;
      p.recent = [];
      round.unlocked[id] = p.level;
    }
  }
  if (!sender && LEVELS[level].kind !== 'letter') game.memory.mark(text);
  game.rounds.push(round);
  game.live = null;
  game.phase = 'reveal';
  return game;
}

function restart(game) {
  if (game.phase === 'done') Object.assign(game, { phase: 'ready', rounds: [], used: [], live: null });
  return game;
}

const deadline = game => (game.phase === 'live' ? game.live.closeAt : null);
function tick(game) {
  if (game.phase === 'live' && game.live.closeAt && clock.now() >= game.live.closeAt) finish(game);
  return game;
}

function viewFor(game, playerId) {
  const now = clock.now(), { live, settings: s } = game;
  const totals = Object.fromEntries(game.players.map(p => [p.id, 0]));
  for (const r of game.rounds) if (r.first) totals[r.first] += r.points;
  let round = null;
  if (live) {
    const deciding = decoders(game), mine = live.state[playerId], over = live.sender === playerId;
    round = {
      id: live.id, code: live.code, dot: live.dot, level: live.level, sender: live.sender,
      startsIn: live.startAt - now,
      closesIn: live.closeAt && live.closeAt - now,
      first: live.first,
      points: live.first === playerId ? live.points : null,
      text: over ? live.text : null,
      mine: over ? null : mine,
      // A message can use letters the decoder hasn't met, so those are given.
      newLetters: live.sender && !over
        ? [...new Set(lettersOf(live.text))].filter(c => !LEVELS[game.progress[playerId].level].letters.includes(c)).sort() : [],
      others: deciding.filter(id => id !== playerId).map(id => ({
        id, count: live.state[id].tries.length, done: live.state[id].done, right: live.state[id].right,
        replays: live.state[id].replays, peeked: live.state[id].peeked,
        tries: over ? live.state[id].tries : null, // the sender can watch the guesses come in
      })),
    };
  }
  return {
    players: game.players,
    phase: game.phase,
    settings: { ...s, level: levelNow(game) },
    shared: shared(game),
    progress: game.progress,
    rounds: game.rounds,
    total: ROUNDS[s.mode],
    maxTries: TRIES[s.mode],
    maxReplays: REPLAYS,
    messageMax: MESSAGE_MAX,
    pay: PAY,
    sender: game.phase === 'compose' ? senderOf(game) : null,
    live: round,
    totals,
  };
}

module.exports = {
  id: 'morse',
  name: 'Morse Decode',
  minPlayers: 2,
  maxPlayers: 2,
  remembers: true,
  WORDS, CODE, LEVELS, ROUNDS, LEAD_MS, GRACE_MS, PAY,
  clock, hits, createGame, viewFor, deadline, tick,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return game; // sent on start; the first signal waits for a "go"
      case 'profile': return profile(game, playerId, action);
      case 'settings': return settings(game, action);
      case 'go': return go(game);
      case 'compose': return compose(game, playerId, action.text);
      case 'guess': return guess(game, playerId, action.text);
      case 'pass': return pass(game, playerId);
      case 'replay': return replay(game, playerId);
      case 'peek': return peek(game, playerId);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
