// Same Word: everyone writes a word at the same time. If the words differ,
// each player thinks of a word that links the words just revealed, and you
// go again. You win together when everyone writes the same word.
// Pure game logic: the server hides a player's word until everyone has written one.

const MAX_LEN = 30;

// "T-Shirt", "t shirt" and "tshirt" count as the same word. Keeps letters
// from any script (so Hindi/Gujarati words work) and drops Latin accents.
function norm(word) {
  return String(word).toLowerCase().normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

// Same word, ignoring a plural "s"/"es" ("ball" = "balls").
function same(a, b) {
  const x = norm(a), y = norm(b);
  return x === y || x + 's' === y || y + 's' === x || x + 'es' === y || y + 'es' === x;
}

function createGame(players) {
  return { players: players.map(p => ({ id: p.id, name: p.name })), rounds: [], pending: {}, done: false };
}

function usedWords(game) {
  return game.rounds.flatMap(r => Object.values(r.words));
}

function submit(game, playerId, word) {
  if (game.done) throw new Error('This game is over');
  if (!game.players.some(p => p.id === playerId)) throw new Error('You are not in this game');
  const w = String(word || '').trim().replace(/\s+/g, ' ');
  if (!norm(w)) throw new Error('Enter a word');
  if (w.length > MAX_LEN) throw new Error(`Keep it under ${MAX_LEN} letters`);
  const repeat = usedWords(game).find(u => same(u, w));
  if (repeat) throw new Error(`"${repeat}" was already said. Pick a new word.`);

  game.pending[playerId] = w;
  if (game.players.every(p => game.pending[p.id])) {
    const words = game.pending;
    game.pending = {};
    const all = Object.values(words);
    const matched = all.every(x => same(x, all[0]));
    game.rounds.push({ words, matched });
    if (matched) game.done = true;
  }
  return game;
}

function unsubmit(game, playerId) {
  delete game.pending[playerId];
  return game;
}

function restart(game) {
  game.rounds = [];
  game.pending = {};
  game.done = false;
  return game;
}

// Nobody sees a word before everyone has written theirs.
function viewFor(game, playerId) {
  return {
    players: game.players,
    rounds: game.rounds,
    roundNo: game.rounds.length + (game.done ? 0 : 1),
    myWord: game.pending[playerId] || null,
    ready: game.players.filter(p => game.pending[p.id]).map(p => p.id),
    done: game.done,
    maxLen: MAX_LEN,
  };
}

module.exports = {
  id: 'samemind',
  name: 'Same Word',
  minPlayers: 2,
  maxPlayers: 6,
  norm,
  same,
  createGame,
  submit,
  unsubmit,
  restart,
  viewFor,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return game; // the server sends this on start; nothing to deal
      case 'submit': return submit(game, playerId, action.word);
      case 'unsubmit': return unsubmit(game, playerId);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
