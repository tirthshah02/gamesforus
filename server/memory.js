// What the people in a room have already had, so new games bring new content.
// Each browser keeps its own list of ids, oldest first, and hands it over when it
// creates or joins a room. The room merges the lists, and lasts for every game
// played in it. A game marks each card as it's finished, and browsers note it.

const crypto = require('crypto');

const LIMIT = 6000; // ids kept per player
const idOf = text => crypto.createHash('sha1').update(String(text).toLowerCase()).digest('hex').slice(0, 8);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class Memory {
  constructor() {
    this.when = new Map(); // id → higher is more recent. Below 0: from before this room.
    this.shown = [];       // ids finished in this room, for browsers to note
  }

  /** One player's list, oldest first. */
  add(ids) {
    if (!Array.isArray(ids)) return;
    const list = ids.slice(-LIMIT);
    list.forEach((id, i) => {
      if (typeof id !== 'string' || !/^[0-9a-f]{8}$/.test(id)) return;
      this.when.set(id, Math.max(i - list.length, this.when.get(id) ?? -Infinity));
    });
  }

  /** Only mark something once it's no longer a secret: the ids are sent to everyone. */
  mark(text) {
    const id = idOf(text);
    this.shown = this.shown.filter(x => x !== id);
    this.shown.push(id);
    if (this.shown.length > LIMIT) this.shown.shift();
    this.when.set(id, (this.last = (this.last || 0) + 1));
  }

  /** A pile to pop() from: what nobody here has had, shuffled, then the longest ago. */
  deck(items, textOf = x => x) {
    const had = [], fresh = [];
    for (const item of items) {
      const when = this.when.get(idOf(textOf(item)));
      if (when === undefined) fresh.push(item); else had.push({ item, when });
    }
    return [...had.sort((a, b) => b.when - a.when).map(h => h.item), ...shuffle(fresh)];
  }
}

module.exports = { Memory, idOf };
