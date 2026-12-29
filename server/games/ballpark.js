// Ballpark: everyone guesses the same hard-to-know number. You score how many
// times off you were (half or double the answer are both 2×), so low is good.
// Pure game logic. The answer only enters the view once everyone has locked in.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const QUESTIONS = fs.readFileSync(path.join(__dirname, '..', 'content', 'ballpark.txt'), 'utf8')
  .split('\n')
  .filter(line => line.trim() && !line.startsWith('#'))
  .map(line => {
    const [q, answer, unit, how] = line.split('|').map(s => s.trim());
    return { id: crypto.createHash('sha1').update(q).digest('hex').slice(0, 8), q, answer: Number(answer), unit, how };
  });
const IDS = new Set(QUESTIONS.map(q => q.id));

const ROUNDS = 5;
const CAP = 10; // one wild guess shouldn't sink the whole game
const MAX_GUESS = 1e30;

const timesOff = (guess, answer) => Math.max(guess / answer, answer / guess);
const score = (guess, answer) => (guess == null ? CAP : Math.min(CAP, timesOff(guess, answer)));

function createGame(players, _options, seen = new Set()) {
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    phase: 'ready', // ready → ask → reveal → ask … → done
    question: null,
    pending: {},
    rounds: [],
    seen, // questions anyone here has already had, in this room or another
  };
}

function addSeen(game, ids) {
  if (Array.isArray(ids)) for (const id of ids.slice(0, 5000)) if (IDS.has(id)) game.seen.add(id);
  return game;
}

function go(game) {
  if (game.phase !== 'ready' && game.phase !== 'reveal') return game; // someone already pressed it
  const used = new Set(game.rounds.map(r => r.id));
  const left = QUESTIONS.filter(q => !used.has(q.id));
  const fresh = left.filter(q => !game.seen.has(q.id));
  const from = fresh.length ? fresh : left;
  game.question = from[crypto.randomInt(from.length)];
  game.seen.add(game.question.id);
  game.pending = {};
  game.phase = 'ask';
  return game;
}

function reveal(game) {
  const guesses = {}, scores = {};
  for (const p of game.players) {
    guesses[p.id] = game.pending[p.id] ?? null;
    scores[p.id] = score(guesses[p.id], game.question.answer);
  }
  game.rounds.push({ ...game.question, guesses, scores });
  game.question = null;
  game.pending = {};
  game.phase = game.rounds.length >= ROUNDS ? 'done' : 'reveal';
  return game;
}

function guess(game, playerId, value) {
  if (game.phase !== 'ask') throw new Error('There’s no question to answer right now');
  if (!game.players.some(p => p.id === playerId)) throw new Error('You are not in this game');
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error('Guess a number above zero');
  if (value > MAX_GUESS) throw new Error('That number is too big');
  game.pending[playerId] = value;
  return game.players.every(p => p.id in game.pending) ? reveal(game) : game;
}

// For when someone has left: whoever is locked in can move the game on.
function finish(game, playerId) {
  if (game.phase !== 'ask') return game;
  if (!(playerId in game.pending)) throw new Error('Lock in your own guess first');
  return reveal(game);
}

function averages(game) {
  const n = game.rounds.length;
  return Object.fromEntries(game.players.map(p =>
    [p.id, n ? game.rounds.reduce((sum, r) => sum + r.scores[p.id], 0) / n : null]));
}

function viewFor(game, playerId) {
  return {
    players: game.players,
    phase: game.phase,
    total: ROUNDS,
    cap: CAP,
    roundNo: game.rounds.length + (game.phase === 'ask' ? 1 : 0),
    question: game.question && { id: game.question.id, q: game.question.q, unit: game.question.unit },
    myGuess: game.pending[playerId] ?? null,
    locked: game.players.filter(p => p.id in game.pending).map(p => p.id),
    rounds: game.rounds,
    averages: averages(game),
  };
}

module.exports = {
  id: 'ballpark',
  name: 'Ballpark',
  minPlayers: 1,
  maxPlayers: 10,
  QUESTIONS,
  ROUNDS,
  CAP,
  timesOff,
  createGame,
  viewFor,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return game; // sent on start; the first question waits for a "go"
      case 'seen': return addSeen(game, action.ids);
      case 'go': return go(game);
      case 'guess': return guess(game, playerId, action.value);
      case 'unguess': if (game.phase === 'ask') delete game.pending[playerId]; return game;
      case 'finish': return finish(game, playerId);
      case 'restart': return game.phase === 'done' ? go(Object.assign(game, createGame(game.players, null, game.seen))) : game;
      default: throw new Error('Unknown action');
    }
  },
};
