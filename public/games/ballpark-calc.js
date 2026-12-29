// Ballpark's number helpers: a small calculator for the guess box, and number formatting.
// Plain script in the browser, require()-able in tests.
(() => {
  const SUFFIX = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };

  // Works out "300m × 2 / 5". Unfinished sums give the total so far; nonsense gives null.
  function calc(text) {
    let s = String(text).toLowerCase().replace(/[\s,]/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
    s = s.replace(/[-+*/(]+$/, '');
    if (!s) return null;
    const tokens = s.match(/\d*\.?\d+[kmbt]?|\d+\.[kmbt]?|[-+*/()]/g);
    if (!tokens || tokens.join('') !== s || /\.\d*\./.test(s)) return null;
    let i = 0;
    const atom = () => {
      const t = tokens[i++];
      if (t === '(') {
        const v = sum();
        if (i < tokens.length && tokens[i++] !== ')') throw 0;
        return v;
      }
      if (!t || !/^[\d.]/.test(t)) throw 0;
      return parseFloat(t) * (SUFFIX[t.at(-1)] || 1);
    };
    const product = () => {
      let v = atom();
      for (;;) {
        if (tokens[i] === '*') { i++; v *= atom(); }
        else if (tokens[i] === '/') { i++; v /= atom(); }
        else if (tokens[i] === '(') v *= atom(); // 3(4+1)
        else return v;
      }
    };
    const sum = () => {
      let v = product();
      while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product();
      return v;
    };
    try {
      const v = sum();
      return i === tokens.length && Number.isFinite(v) ? v : null;
    } catch { return null; }
  }

  const NAMES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion'];
  const trim = (n, places) => String(+n.toFixed(places));

  // 1234567 → "1.23 million". Empty below a thousand, where the digits are easy enough.
  function words(n) {
    if (n < 1000) return '';
    let i = Math.min(NAMES.length - 1, Math.floor(Math.log10(n) / 3 + 1e-12));
    let v = +(n / 1000 ** i).toPrecision(3);
    if (v >= 1000 && i < NAMES.length - 1) { v /= 1000; i++; }
    return `${v} ${NAMES[i]}`;
  }
  const digits = n => n.toLocaleString('en-US', { maximumFractionDigits: n < 100 ? 2 : 0 });
  const short = n => (n < 1e6 ? digits(n) : words(n));
  const times = r => (r < 10 ? trim(r, 2) : r < 1e6 ? digits(Math.round(r)) : words(r)) + '×';

  const api = { calc, words, digits, short, times };
  if (typeof module !== 'undefined') module.exports = api; else window.BallparkCalc = api;
})();
