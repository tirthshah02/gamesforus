// Morse Decode: the alphabet, the levels and the timing, shared by the server and the page.
(() => {
  const CODE = {
    A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
    N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  };
  const ALL = Object.keys(CODE).join('');
  // Level 5 has two halves: long words, then phrases once the words are easy.
  const LEVELS = [
    { n: 1, name: 'First letters', kind: 'letter', letters: 'ETANMISO' },
    { n: 2, name: 'More letters', kind: 'letter', letters: 'ETANMISOHRDUWGK' },
    { n: 3, name: 'Whole alphabet', kind: 'letter', letters: ALL },
    { n: 4, name: 'Short words', kind: 'short', letters: ALL },
    { n: 5, name: 'Longer words', kind: 'long', letters: ALL },
    { n: 5, name: 'Phrases', kind: 'phrase', letters: ALL },
  ];
  const DOTS = { slow: 150, normal: 100, fast: 60 }; // length of a dot in ms

  // 'SEE ME' becomes '... . . / -- .'
  const encode = text => text.split(' ').map(w => [...w].map(c => CODE[c]).join(' ')).join(' / ');

  // Every beep, measured in dots. A dash is 3, the gap inside a letter 1,
  // between letters 3 and between words 7.
  function timeline(code) {
    const marks = [], starts = [];
    let t = 0;
    code.split(' / ').forEach((word, w) => {
      if (w) t += 7;
      word.split(' ').forEach((letter, l) => {
        if (l) t += 3;
        starts.push(t);
        [...letter].forEach((m, i) => {
          if (i) t += 1;
          const len = m === '-' ? 3 : 1;
          marks.push({ at: t, len });
          t += len;
        });
      });
    });
    return { marks, starts, length: t };
  }

  const api = { CODE, ALL, LEVELS, DOTS, encode, timeline };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.Morse = api;
})();
