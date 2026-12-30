// The closest name for any colour, from the open color-names list by David Aerne
// (MIT, https://github.com/meodai/color-names; licence kept beside the data).
// The whole list stays on the server; players are only sent the names they need.

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../content/colour-names/colornames.csv');
let list = null; // read on first use, then kept

function load(toLab, fromHex) {
  const rows = fs.readFileSync(FILE, 'utf8').trim().split(/\r?\n/).slice(1);
  list = { names: [], lab: new Float32Array(rows.length * 3) };
  rows.forEach((row, i) => {
    const cut = row.lastIndexOf(',');
    list.names.push(row.slice(0, cut).replace(/^"|"$/g, '').replace(/""/g, '"'));
    list.lab.set(toLab(fromHex(row.slice(cut + 1))), i * 3);
  });
}

// ['#3366cc', …] → { '#3366cc': 'Name', … }
function nearestNames(hexes, toLab, fromHex) {
  if (!list) load(toLab, fromHex);
  const { names, lab } = list;
  const out = {};
  for (const hex of hexes) {
    const [L, a, b] = toLab(fromHex(hex));
    let best = 0, bestD = Infinity;
    for (let i = 0; i < names.length; i++) {
      const d = (lab[i * 3] - L) ** 2 + (lab[i * 3 + 1] - a) ** 2 + (lab[i * 3 + 2] - b) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    out[hex] = names[best];
  }
  return out;
}

module.exports = { nearestNames };
