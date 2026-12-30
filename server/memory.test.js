const test = require('node:test');
const assert = require('node:assert');
const { Memory, idOf } = require('./memory');
const g = id => require(`./games/${id}`);
const two = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const list = n => Array.from({ length: n }, (_, i) => `card ${i}`);
const draw = (pile, n) => Array.from({ length: n }, () => pile.pop());

test('new cards come first, then the ones had longest ago', () => {
  const m = new Memory(), cards = list(10);
  m.add(cards.slice(0, 6).map(idOf));
  const pile = m.deck(cards);
  assert.equal(pile.length, 10);
  assert.deepEqual(draw(pile, 4).sort(), cards.slice(6));
  assert.deepEqual(draw(pile, 6), cards.slice(0, 6));
});

test('a card is old news if anyone in the room has had it', () => {
  const m = new Memory(), cards = list(6);
  m.add([idOf(cards[0])]);
  m.add([idOf(cards[1])]);
  assert.deepEqual(draw(m.deck(cards), 4).sort(), cards.slice(2));
});

test('cards from this room count as more recent than cards from before', () => {
  const m = new Memory(), cards = list(3);
  m.add(cards.map(idOf));
  m.mark(cards[0]);
  assert.deepEqual(draw(m.deck(cards), 3), [cards[1], cards[2], cards[0]]);
  assert.deepEqual(m.shown, [idOf(cards[0])]);
});

test('nonsense from a browser is ignored', () => {
  const m = new Memory();
  for (const bad of [undefined, null, 'x', 7, {}, [1, null, {}, 'zz', '<script>', 'ABCDEF12']]) m.add(bad);
  assert.equal(m.when.size, 0);
  m.add(Array(50000).fill(idOf('a')));
  assert.equal(m.when.size, 1);
});

test('Sweet Spot, Taboo, Fridge Art, Codenames Duet and Morse Decode deal what the players haven’t had', () => {
  const had = texts => { const m = new Memory(); m.add(texts.map(idOf)); return m; };

  const spot = g('sweetspot'), key = c => `${c.left}|${c.right}`;
  let game = spot.createGame(two, undefined, had(spot.CARDS.slice(2).map(key)));
  spot.act(game, 'a', { type: 'deal' });
  assert.deepEqual(game.round.cards.map(key).sort(), spot.CARDS.slice(0, 2).map(key).sort());

  const taboo = g('taboo');
  game = taboo.createGame(two, {}, had(taboo.CARDS.slice(1).map(c => c.word)));
  taboo.act(game, 'a', { type: 'deal' });
  game.endsAt = 0;
  taboo.tick(game);
  assert.equal(game.card.word, taboo.CARDS[0].word);
  assert.deepEqual(game.memory.shown, [], 'the word is still secret');
  taboo.act(game, 'a', { type: 'skip', n: 1 });
  assert.deepEqual(game.memory.shown, [idOf(taboo.CARDS[0].word)]);

  const fridge = g('fridge');
  game = fridge.createGame(two, {}, had(fridge.WORDS.slice(3)));
  fridge.act(game, 'a', { type: 'deal' });
  assert.deepEqual([...game.turn.options].sort(), fridge.WORDS.slice(0, 3).sort());

  const duet = g('duet'), words = duet.PACKS.classic.words;
  game = duet.createGame(two, undefined, had(words.slice(25)));
  assert.deepEqual([...game.words].sort(), words.slice(0, 25).sort());

  const morse = g('morse'), level = morse.LEVELS.findIndex(l => l.kind === 'short'), short = morse.WORDS.short;
  game = morse.createGame(two, undefined, had(short.slice(1)));
  for (const p of two) morse.act(game, p.id, { type: 'profile', level });
  morse.act(game, 'a', { type: 'go' });
  assert.equal(game.live.text, short[0]);
  assert.deepEqual(game.memory.shown, []);
});
