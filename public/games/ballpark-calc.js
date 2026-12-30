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
    return evaluate(tokens.map(t => (/^[\d.]/.test(t) ? parseFloat(t) * (SUFFIX[t.at(-1)] || 1) : t)));
  }

  // Tokens are numbers and the characters + - * / ( ).
  function evaluate(tokens) {
    let i = 0;
    const atom = () => {
      const t = tokens[i++];
      if (t === '(') {
        const v = sum();
        if (i < tokens.length && tokens[i++] !== ')') throw 0;
        return v;
      }
      if (typeof t !== 'number') throw 0;
      return t;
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

  // The notepad: one result (or null) per line. "people = 1.4b" names a number for
  // later lines, a line starting with × or ÷ carries on from the one above, and
  // words that aren't names are ignored, so "2 cups × 365 days" just works.
  const SIZE = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, mn: 1e6, bn: 1e9, ...SUFFIX };
  function notes(text) {
    const names = new Map();
    let last = null;
    return String(text).toLowerCase().split('\n').map(line => {
      let s = line.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/(\d),(?=\d{3})/g, '$1');
      const named = s.match(/^\s*([a-z][^=:]*?)\s*[=:](.*)$/);
      if (named) s = named[2];
      s = s.replace(/=\s*$/, '').replace(/^.*=/, '');
      const known = [...names.keys()].sort((a, b) => b.length - a.length);
      const nameAt = p => known.find(n => s.startsWith(n, p) && !/[a-z0-9]/.test(s[p + n.length] || ''));
      const tokens = [];
      let p = 0, literal = false; // literal: the last thing read was a typed number
      const read = re => { re.lastIndex = p; const m = re.exec(s); if (m) p = re.lastIndex; return m; };
      while (p < s.length) {
        let m;
        const name = nameAt(p);
        if (name) {
          if (!literal) tokens.push(names.get(name)); // in "3 cups", cups is only a unit
          p += name.length;
          literal = false;
        } else if ((m = read(/(\d*\.?\d+|\d+\.)(?:([kmbt]|mn|bn)(?![a-z])|\s*(thousand|million|billion|trillion)(?![a-z])|\s*(%)(\s*of(?![a-z]))?)?/y))) {
          tokens.push(m[4] ? m[1] / 100 : m[1] * (SIZE[m[2] || m[3]] || 1));
          if (m[5]) tokens.push('*');
          literal = !m[5];
        } else if ((m = read(/x(?![a-z])|[-+*/()]/y))) {
          const next = p + s.slice(p).search(/\S|$/);
          // The / in "3 cups/day" and the - in "365-day" aren't sums.
          if (/[-/]/.test(m[0]) && /[a-z]/.test(s[next] || '') && !nameAt(next)) continue;
          tokens.push(m[0] === 'x' ? '*' : m[0]);
          literal = false;
        } else if (!read(/[a-z]+/y)) p++;
      }
      for (let i; (i = tokens.findIndex((t, j) => t === '(' && tokens[j + 1] === ')')) >= 0;) tokens.splice(i, 2); // (a remark)
      while (/^[-+*/(]$/.test(tokens.at(-1))) tokens.pop();
      if (/^[-+*/]$/.test(tokens[0])) {
        if (last != null && !named) tokens.unshift(last);
        else if (tokens[0] === '-') tokens.shift(); // a dash as a bullet
      }
      const v = tokens.length ? evaluate(tokens) : null;
      if (v != null) {
        last = v;
        if (named) names.set(named[1], v);
      }
      return v;
    });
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
  const plain = n => n.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 12 }); // for putting back in the guess box
  const times = r => (r < 10 ? trim(r, 2) : r < 1e6 ? digits(Math.round(r)) : words(r)) + '×';

  const api = { calc, notes, plain, words, digits, short, times };
  if (typeof module !== 'undefined') module.exports = api; else window.BallparkCalc = api;
})();
