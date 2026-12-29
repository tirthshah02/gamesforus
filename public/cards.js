// Playing cards using the classic images in /cards (see /cards/CREDITS.txt).
window.Cards = (() => {
  const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
  const RANK_NAME = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };
  const rank = c => c.slice(0, -1);
  const suit = c => c.slice(-1);
  const isRed = c => suit(c) === 'H' || suit(c) === 'D';

  function img(src, alt) {
    const i = document.createElement('img');
    i.src = src;
    i.alt = alt;
    i.draggable = false;
    return i;
  }

  function el(card, { selected = false, onClick } = {}) {
    const d = document.createElement(onClick ? 'button' : 'div');
    d.className = `card${selected ? ' selected' : ''}`;
    d.append(img(`/cards/${card}.svg`, `${RANK_NAME[rank(card)] || rank(card)} of ${SUIT_NAME[suit(card)]}`));
    if (onClick) d.addEventListener('click', onClick);
    return d;
  }

  function back({ onClick } = {}) {
    const d = document.createElement(onClick ? 'button' : 'div');
    d.className = 'card back';
    d.append(img('/cards/back.png', 'Deck'));
    if (onClick) d.addEventListener('click', onClick);
    return d;
  }

  function text(card) {
    return `<span class="${isRed(card) ? 'red' : 'black'}">${rank(card)}${SYM[suit(card)]}</span>`;
  }

  // Warm the cache so cards don't pop in mid-game.
  for (const s of 'SHDC') for (const r of ['A', 2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K']) new Image().src = `/cards/${r}${s}.svg`;

  return { el, back, text, rank, suit };
})();
