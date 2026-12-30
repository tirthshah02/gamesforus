// Codenames Duet: two players, 25 words, and a private key card each.
// You give clues for the agents on your own key; your partner guesses. Every guess
// is checked against the clue giver's key, so a word can be harmless on one key and
// deadly on the other. Find all 15 agents in 9 turns, and never touch an assassin.
// Pure game logic: a player is only ever sent their own key until the game is over.

const fs = require('fs');
const path = require('path');
const { Memory } = require('../memory');
const { randomInt } = require('crypto');

const TURNS = 9;
const SIZE = 25;
const AGENTS = 15;
const ASSASSINS = 3;
const MAX_CLUE = 24;

// The 25 words as [first player's key, second player's key, how many].
// Each key has 9 agents and 2 assassins. 3 agents and 1 assassin are on both.
const LAYOUT = [
  ['agent', 'agent', 3],
  ['agent', 'neutral', 6],
  ['neutral', 'agent', 6],
  ['assassin', 'assassin', 1],
  ['assassin', 'neutral', 1],
  ['neutral', 'assassin', 1],
  ['neutral', 'neutral', 7],
];

// Every JSON file in content/duet is a word pack, known by its file name.
const PACK_DIR = path.join(__dirname, '..', 'content', 'duet');
const PACKS = Object.fromEntries(fs.readdirSync(PACK_DIR).filter(f => f.endsWith('.json'))
  .map(f => [path.basename(f, '.json'), JSON.parse(fs.readFileSync(path.join(PACK_DIR, f), 'utf8'))]));
const DEFAULT_PACK = 'classic';

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const norm = w => String(w).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{M}\p{N}]/gu, '');
// Same word, ignoring a plural ("ball" = "balls").
const same = (a, b) => {
  const x = norm(a), y = norm(b);
  return x === y || x + 's' === y || y + 's' === x || x + 'es' === y || y + 'es' === x;
};

function createGame(players, options, memory = new Memory()) {
  const asked = options && options.pack;
  const pack = Object.hasOwn(PACKS, asked) ? asked : DEFAULT_PACK;
  const game = { players: players.map(p => ({ id: p.id, name: p.name })), pack, memory, starter: randomInt(2) };
  return deal(game);
}

function deal(game) {
  // Words neither player has had before, then the ones they had longest ago.
  const words = game.memory.deck(PACKS[game.pack].words).slice(-SIZE);
  const spots = shuffle(LAYOUT.flatMap(([a, b, n]) => Array.from({ length: n }, () => [a, b])));
  const [a, b] = game.players;
  game.words = shuffle(words);
  for (const w of game.words) game.memory.mark(w);
  game.keys = { [a.id]: spots.map(s => s[0]), [b.id]: spots.map(s => s[1]) };
  game.found = [];
  game.misses = { [a.id]: [], [b.id]: [] }; // words shown to be neutral on that player's key
  game.log = [];
  game.turnsUsed = 0;
  game.giver = game.players[game.starter].id;
  game.phase = 'clue'; // clue -> guess -> clue … -> over
  game.result = null;
  return game;
}

const other = (game, id) => game.players.find(p => p.id !== id).id;
const left = (game, id) => game.keys[id].filter((k, i) => k === 'agent' && !game.found.includes(i)).length;

function giveClue(game, playerId, text, number) {
  if (game.phase !== 'clue') throw new Error('It’s not time for a clue');
  if (playerId !== game.giver) throw new Error('It’s your partner’s turn to give a clue');
  const clue = String(text || '').trim();
  if (!norm(clue)) throw new Error('Enter a clue');
  if (/\s/.test(clue)) throw new Error('One word only');
  if (clue.length > MAX_CLUE) throw new Error(`Keep it under ${MAX_CLUE + 1} letters`);
  const onBoard = game.words.find((w, i) => !game.found.includes(i) && same(w, clue));
  if (onBoard) throw new Error(`"${onBoard}" is on the board. Pick another clue.`);
  const max = left(game, playerId);
  if (!Number.isInteger(number) || number < 1 || number > max) throw new Error(`Pick a number from 1 to ${max}`);
  game.log.push({ giver: playerId, clue, number, guesses: [] });
  game.phase = 'guess';
  return game;
}

function guess(game, playerId, index) {
  if (game.phase !== 'guess') throw new Error('Wait for a clue');
  if (playerId === game.giver) throw new Error('Your partner is guessing');
  if (!Number.isInteger(index) || index < 0 || index >= SIZE) throw new Error('Pick a word');
  if (game.found.includes(index)) throw new Error('That agent is already found');
  if (game.misses[game.giver].includes(index)) throw new Error('You already tried that word');

  const result = game.keys[game.giver][index];
  game.log[game.log.length - 1].guesses.push({ word: game.words[index], result });
  if (result === 'assassin') return finish(game, { won: false, reason: 'assassin', index });
  if (result === 'neutral') {
    game.misses[game.giver].push(index);
    return endTurn(game);
  }
  game.found.push(index);
  if (game.found.length === AGENTS) return finish(game, { won: true });
  // Nothing left to find on this key, so another guess could only do harm.
  if (!left(game, game.giver)) return endTurn(game);
  return game;
}

function stop(game, playerId) {
  if (game.phase !== 'guess' || playerId === game.giver) throw new Error('It’s not your turn to guess');
  if (!game.log[game.log.length - 1].guesses.length) throw new Error('Make at least one guess');
  return endTurn(game);
}

function endTurn(game) {
  game.turnsUsed += 1;
  if (game.turnsUsed === TURNS) { game.phase = 'over'; game.result = { won: false, reason: 'turns' }; return game; }
  // Clues alternate, but someone whose agents are all found has none left to give.
  const next = other(game, game.giver);
  if (left(game, next)) game.giver = next;
  game.phase = 'clue';
  return game;
}

function finish(game, result) {
  game.turnsUsed += 1;
  game.phase = 'over';
  game.result = result;
  return game;
}

function again(game) {
  if (game.phase !== 'over') throw new Error('Finish this game first');
  game.starter = 1 - game.starter;
  return deal(game);
}

function viewFor(game, playerId) {
  const partner = other(game, playerId);
  const over = game.phase === 'over';
  return {
    players: game.players,
    partner,
    words: game.words,
    key: game.keys[playerId],
    partnerKey: over ? game.keys[partner] : null,
    found: game.found,
    misses: game.misses,
    log: game.log,
    phase: game.phase,
    giver: game.giver,
    myLeft: left(game, playerId),
    turns: TURNS,
    turnsUsed: game.turnsUsed,
    agents: AGENTS,
    assassins: ASSASSINS,
    maxClue: MAX_CLUE,
    result: game.result,
  };
}

module.exports = {
  id: 'duet',
  name: 'Codenames Duet',
  minPlayers: 2,
  maxPlayers: 2,
  remembers: true,
  PACKS, LAYOUT, TURNS,
  createGame,
  viewFor,
  act(game, playerId, action) {
    if (!game.players.some(p => p.id === playerId)) throw new Error('You are not in this game');
    switch (action.type) {
      case 'deal': return game; // the server sends this on start; createGame has dealt
      case 'clue': return giveClue(game, playerId, action.clue, action.number);
      case 'guess': return guess(game, playerId, action.index);
      case 'stop': return stop(game, playerId);
      case 'again': return again(game);
      default: throw new Error('Unknown action');
    }
  },
};
