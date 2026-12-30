// Taboo's referee: is this guess the word, and did this hint break the rules?

const squash = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const tokens = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]s\b/g, '').replace(/['’]/g, '')
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Words that only look like they have an ending: "flower" is not someone who flows.
const WHOLE = new Set(`flower corner shower mother father brother sister number butter letter tower summer dinner winter water paper
  river power finger ladder hammer pepper rubber tiger cover counter matter bitter batter poster super order laser master center
  layer order offer never ever over under other after silver copper leather feather weather
  party every country very baby city story body candy money honey monkey berry cherry army diary belly penny jelly family lady holy
  navy bully enemy
  news evening morning ceiling pudding during nothing something everything anything spring string
  bed red hundred speed seed need feed weed bus gas lens christmas`.split(/\s+/));

const IRREGULAR = Object.fromEntries(`ate:eat eaten:eat flew:fly flown:fly ran:run drove:drive driven:drive wrote:write written:write
  swam:swim swum:swim sang:sing sung:sing drank:drink drunk:drink teeth:tooth feet:foot mice:mouse men:man women:woman children:child
  slept:sleep bought:buy built:build sold:sell paid:pay wives:wife knives:knife leaves:leaf lives:life wolves:wolf thieves:thief
  shelves:shelf loaves:loaf halves:half fell:fall fallen:fall broke:break broken:break kept:keep told:tell knew:know known:know
  thought:think threw:throw thrown:throw blew:blow blown:blow froze:freeze frozen:freeze rode:ride ridden:ride won:win lost:lose
  caught:catch taught:teach stolen:steal stole:steal bitten:bite bit:bite hid:hide hidden:hide felt:feel met:meet stuck:stick
  spoke:speak spoken:speak wore:wear worn:wear swung:swing spun:spin dug:dig hung:hang burnt:burn dreamt:dream learnt:learn`
  .split(/\s+/).map(p => p.split(':')));

// Every plain form a word might come from: baking → bak, bake.
function bases(word) {
  const out = new Set([word]);
  const add = b => {
    if (b.length < 3) return;
    out.add(b);
    if (b.at(-1) === b.at(-2)) out.add(b.slice(0, -1)); // running → run
    else out.add(b + 'e');                              // baking → bake
  };
  if (IRREGULAR[word]) out.add(IRREGULAR[word]);
  let w = word;
  if (WHOLE.has(w)) return out;
  if (/ies$/.test(w) && w.length > 4) out.add(w = w.slice(0, -3) + 'y');
  else if (/(s|x|z|ch|sh)es$/.test(w) && w.length > 4) { out.add(w.slice(0, -1)); out.add(w = w.slice(0, -2)); }
  else if (/[^su]s$/.test(w) && w.length > 3) out.add(w = w.slice(0, -1));
  if (WHOLE.has(w)) return out;
  if (/i(ed|er|est)$/.test(w)) out.add(w.replace(/i(ed|er|est)$/, 'y'));
  const m = /^(.*?)(ing|est|ed|er|y)$/.exec(w);
  if (m) add(m[1]);
  return out;
}

function related(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 3) return false;
  const x = bases(a);
  for (const f of bases(b)) if (x.has(f)) return true;
  return false;
}

// "sunshine" uses "sun", but "train" doesn't use "rain". The left-over piece has
// to be a word too, so we need to know some words: the cards' own, plus these.
const PIECES = new Set(`day time man men boy girl fall set rise burn screen glasses light house room book shop store work ball
  paper cake cream water melon fly way side line land board yard storm bow coat drop proof berry fire place box bag case
  pot pan pack stick brush paste print mark tail horse foot hand head ache back front down town under over out in up on off
  pool plane port ship craft suit shoe lace string neck tie nail bird cage fish bowl hook net star dust moon walk shine ginger bath room`.split(/\s+/).filter(p => p.length > 2));
const NOT_COMPOUND = new Set('carry carries carpet carpets season seasons manage manager father office together message restaurant sundry seathe'.split(' '));
// More often an ending than a word: starring, barking, teasing, scared, friendship.
const ENDINGS = new Set('ring king sing red ship ken let'.split(' '));
const learn = text => { for (const t of tokens(text)) if (t.length > 2 && !ENDINGS.has(t)) PIECES.add(t); };

function compound(token, word) {
  if (word.length < 3 || token.length < word.length + 3 || NOT_COMPOUND.has(token)) return false;
  const known = piece => [...bases(piece)].some(b => PIECES.has(b));
  return (token.startsWith(word) && known(token.slice(word.length))) || (!ENDINGS.has(word) && token.endsWith(word) && known(token.slice(0, -word.length)));
}

const SMALL = new Set('the a an of and to in on it at up is'.split(' '));

// Does the hint say this phrase? Every word of it, in order.
function says(hint, phrase) {
  const p = tokens(phrase);
  if (!p.length) return false;
  if (p.length === 1) return hint.some(t => related(t, p[0]) || compound(t, p[0]));
  const joined = p.join('');
  return hint.some((t, i) => t === joined || p.every((w, k) => hint[i + k] && related(hint[i + k], w)));
}

// The word or phrase the hint wasn't allowed to use, or null.
function broken(text, card) {
  let hint = tokens(text);
  // "b r e a d" is still bread, and "tooth brush" is still toothbrush.
  const spelt = (hint.join(' ').match(/\b\w( \w)+\b/g) || []).map(s => s.replace(/ /g, ''));
  const pairs = hint.slice(1).map((t, i) => hint[i] + t);
  const exact = [...spelt, ...pairs];
  const said = p => says(hint, p) || exact.includes(squash(p));
  if (said(card.word)) return card.word;
  for (const b of card.banned) if (said(b)) return b;
  // Part of the word counts as well: no "lion" for The Lion King.
  const parts = tokens(card.word).filter(t => !SMALL.has(t));
  if (parts.length > 1) for (const p of parts) if (hint.some(t => related(t, p))) return p;
  return null;
}

// How many single-letter slips apart two words are (swapping neighbours is one).
function slips(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

const noArticle = s => String(s).trim().replace(/^(the|an?)\s+/i, '');

// 'right', 'close' or 'wrong'. You're on the same side against a clock, so one
// slip in a longer word is let through, and so is "is it a toaster".
function check(guess, word) {
  const g = squash(noArticle(guess)), w = squash(noArticle(word));
  if (!g) return 'wrong';
  if (g === w || g === w + 's' || g + 's' === w) return 'right';
  const said = tokens(guess), want = tokens(noArticle(word));
  if (said.some((_, i) => want.every((t, k) => said[i + k] === t))) return 'right';
  const n = slips(g, w);
  if (n === 1 && w.length > 5) return 'right';
  if ((n === 1 && w.length > 3) || (n === 2 && w.length > 6)) return 'close';
  return 'wrong';
}

module.exports = { squash, tokens, related, broken, check, learn };
