// Sweet Spot: a target hides somewhere on a dial between two opposites. One
// player sees it and gives a clue; the others turn the needle to where they
// think the clue sits. Closer = more points.
// 2-3 players play together against the deck. 4+ can also split into two teams.
// Pure game logic. The target is only ever in the clue-giver's view until the reveal.

const fs = require('fs');
const path = require('path');
const { Memory } = require('../memory');

const CARDS = fs.readFileSync(path.join(__dirname, '..', 'content', 'sweetspot.txt'), 'utf8')
  .split('\n')
  .filter(line => line.trim() && !line.startsWith('#'))
  .map(line => {
    const [left, right] = line.split('|').map(s => s.trim());
    return { left, right };
  });

const textOf = c => `${c.left}|${c.right}`;

const TOGETHER_CARDS = 7; // each bullseye adds one more
const TEAM_GOAL = 10;
const MIN_FOR_TEAMS = 4;
const CLUE_MAX = 50;
// The dial runs 0 (left end) to 100 (right end). Bands are measured from the
// middle of the target: within 2.3 is 4 points, 6.9 is 3, 11.5 is 2.
const BANDS = [[2.3, 4], [6.9, 3], [11.5, 2]];

function points(needle, target) {
  const d = Math.abs(needle - target);
  const band = BANDS.find(([max]) => d <= max + 1e-9);
  return band ? band[1] : 0;
}

function createGame(players, _options, memory = new Memory()) {
  return {
    memory, // cards anyone here has already played
    players: players.map(p => ({ id: p.id, name: p.name })),
    teams: Object.fromEntries(players.map((p, i) => [p.id, i % 2])),
    mode: 'together',
    phase: 'ready', // ready → clue → guess → (side) → reveal → clue … → done
    deck: [],
    scores: [0, 0], // together uses scores[0]
    left: 0,        // cards still to play after this one (together)
    turns: [0, 0],  // whose go it is to give the clue, per team
    team: 0,
    round: null,
    history: [],
  };
}

function deal(game) {
  if (game.phase === 'ready' && game.players.length < MIN_FOR_TEAMS) begin(game, 'together');
  return game;
}

function begin(game, mode) {
  if (game.phase !== 'ready') return game; // someone already pressed it
  if (mode !== 'together' && mode !== 'teams') throw new Error('Pick how to play');
  if (mode === 'teams' && [0, 1].some(t => members(game, t).length < 2)) throw new Error('Each team needs at least 2 players');
  game.mode = mode;
  // The team that goes second starts with a point.
  game.scores = mode === 'teams' ? [0, 1] : [0, 0];
  game.left = TOGETHER_CARDS;
  game.turns = [0, 0];
  game.team = 0;
  game.history = [];
  newRound(game);
  return game;
}

function members(game, team) {
  return game.players.filter(p => game.teams[p.id] === team);
}

function draw(game) {
  if (!game.deck.length) game.deck = game.memory.deck(CARDS, textOf);
  return game.deck.pop();
}

function newRound(game) {
  const pool = game.mode === 'teams' ? members(game, game.team) : game.players;
  const giver = pool[game.turns[game.team]++ % pool.length].id;
  if (game.mode === 'together') game.left--;
  game.round = {
    giver,
    team: game.team,
    cards: [draw(game), draw(game)], // two to choose from
    pick: 0,
    target: Math.round((3 + Math.random() * 94) * 10) / 10,
    needle: 50,
    clue: null,
    side: null,
    points: 0,
    sidePoints: 0,
  };
  game.phase = 'clue';
}

const isGiver = (game, id) => !!game.round && game.round.giver === id;
const isGuesser = (game, id) => !isGiver(game, id) && (game.mode === 'together' || game.teams[id] === game.round.team);

function setTeam(game, playerId, who) {
  if (game.phase !== 'ready') return game;
  if (!(who in game.teams)) throw new Error('No such player');
  game.teams[who] = 1 - game.teams[who];
  return game;
}

function swapCard(game, playerId) {
  if (game.phase !== 'clue' || !isGiver(game, playerId)) return game;
  game.round.pick = 1 - game.round.pick;
  return game;
}

function clue(game, playerId, text) {
  if (game.phase !== 'clue') throw new Error('No clue needed right now');
  if (!isGiver(game, playerId)) throw new Error('It is not your turn to give the clue');
  const c = String(text || '').replace(/\s+/g, ' ').trim();
  if (!c) throw new Error('Write a clue first');
  if (c.length > CLUE_MAX) throw new Error('That clue is too long');
  game.round.clue = c;
  game.phase = 'guess';
  return game;
}

function dial(game, playerId, at) {
  // A last drag can arrive just after someone locks in: ignore it quietly.
  if (game.phase !== 'guess' || !isGuesser(game, playerId)) return game;
  if (!Number.isFinite(at)) throw new Error('That is not on the dial');
  game.round.needle = Math.round(Math.min(100, Math.max(0, at)) * 10) / 10;
  return game;
}

function lock(game, playerId) {
  if (game.phase !== 'guess') return game;
  if (!isGuesser(game, playerId)) throw new Error('Your team is not guessing');
  if (game.mode === 'teams') game.phase = 'side';
  else reveal(game);
  return game;
}

// The other team bets on which side of the needle the target is.
function side(game, playerId, which) {
  if (game.phase !== 'side') return game;
  if (game.teams[playerId] === game.round.team) throw new Error('The other team picks this');
  if (which !== 'left' && which !== 'right') throw new Error('Pick left or right');
  game.round.side = which;
  reveal(game);
  return game;
}

function reveal(game) {
  const r = game.round;
  r.points = points(r.needle, r.target);
  if (game.mode === 'teams') {
    // A bullseye leaves nothing for the other team.
    const right = r.side === 'left' ? r.target < r.needle : r.target > r.needle;
    r.sidePoints = r.points < 4 && right ? 1 : 0;
    game.scores[r.team] += r.points;
    game.scores[1 - r.team] += r.sidePoints;
  } else {
    game.scores[0] += r.points;
    if (r.points === 4) game.left++;
  }
  game.memory.mark(textOf(r.cards[r.pick]));
  game.history.push({ ...r.cards[r.pick], clue: r.clue, giver: r.giver, team: r.team, points: r.points, target: r.target, needle: r.needle });
  game.phase = 'reveal';
}

function isOver(game) {
  if (game.mode === 'together') return game.left <= 0;
  const [a, b] = game.scores;
  return Math.max(a, b) >= TEAM_GOAL && a !== b; // level at 10 or more: keep playing
}

// A bullseye that still leaves you behind earns another go.
function goesAgain(game) {
  const r = game.round;
  return game.mode === 'teams' && r.points === 4 && game.scores[r.team] < game.scores[1 - r.team];
}

function next(game) {
  if (game.phase !== 'reveal') return game; // someone already pressed it
  if (isOver(game)) { game.phase = 'done'; return game; }
  if (game.mode === 'teams' && !goesAgain(game)) game.team = 1 - game.team;
  newRound(game);
  return game;
}

function restart(game) {
  if (game.phase !== 'done') return game;
  game.phase = 'ready';
  game.round = null;
  game.players.push(game.players.shift()); // someone else goes first
  return deal(game);
}

function viewFor(game, playerId) {
  const v = {
    players: game.players,
    teams: game.teams,
    mode: game.mode,
    phase: game.phase,
    scores: game.scores,
    goal: TEAM_GOAL,
    left: game.left,
    roundNo: game.history.length + (game.phase === 'reveal' || game.phase === 'done' ? 0 : 1),
    round: null,
    history: game.phase === 'done' ? game.history : null,
  };
  const r = game.round;
  if (r) {
    const giver = r.giver === playerId;
    const open = game.phase === 'reveal' || game.phase === 'done';
    v.round = {
      giver: r.giver,
      team: r.team,
      role: giver ? 'giver' : isGuesser(game, playerId) ? 'guesser' : 'rival',
      card: game.phase === 'clue' && !giver ? null : r.cards[r.pick],
      clue: r.clue,
      needle: r.needle,
      target: giver || open ? r.target : null,
      side: r.side,
      points: open ? r.points : null,
      sidePoints: open ? r.sidePoints : null,
      last: open && isOver(game),
      again: open && !isOver(game) && goesAgain(game),
    };
  }
  return v;
}

module.exports = {
  id: 'sweetspot',
  name: 'Sweet Spot',
  minPlayers: 2,
  maxPlayers: 10,
  remembers: true,
  TOGETHER_CARDS,
  TEAM_GOAL,
  CARDS,
  points,
  createGame,
  viewFor,
  act(game, playerId, action) {
    switch (action.type) {
      case 'deal': return deal(game);
      case 'team': return setTeam(game, playerId, action.who);
      case 'begin': return begin(game, action.mode);
      case 'swap': return swapCard(game, playerId);
      case 'clue': return clue(game, playerId, action.text);
      case 'dial': return dial(game, playerId, action.at);
      case 'lock': return lock(game, playerId);
      case 'side': return side(game, playerId, action.which);
      case 'next': return next(game);
      case 'restart': return restart(game);
      default: throw new Error('Unknown action');
    }
  },
};
