// The modules a bomb can carry. To add one:
//   1. Write server/games/bomb-modules/<id>.js (shape below) and list it here.
//   2. Write public/games/bomb/<id>.js, which draws it for the Defuser with
//      Bomb.module('<id>', { mount }), and add its script tag to public/bomb/index.html.
//
// A module is:
//   id, name
//   rules(rng) → book             This round's rules, written afresh every round. Plain data.
//   generate(rng, bomb, siblings, book) → state   siblings: states of this type already on the bomb
//   view(state)                   → what the Defuser may see. Never put the answer in it.
//   press(state, input, bomb, book) → 'solved', 'strike' or nothing. Bad input throws.
//   manual(book)                  → [{ title, blocks }], sent to the Expert only. A block is
//                                   { text }, { steps: [text] } or { columns: [[glyph id]] }.
//
// `bomb` is { serial, batteries, modules, strikes }.

module.exports = [require('./wires'), require('./symbols'), require('./keypad')];
