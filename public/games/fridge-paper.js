// The sheet of paper: turns pen strokes into pixels. It draws every pixel itself
// (no canvas lines, no smoothing), so a fill lands the same on every device.
window.FridgePaper = (() => {
  const W = 1200, H = 900;
  const COLOURS = ['#ffffff', '#1b1b1f', '#8a8f98', '#e3342b', '#ff8a1c', '#ffd21f', '#8ed12f', '#17924a',
    '#35c3e8', '#1f55d1', '#7b3fc4', '#ff7eb6', '#f3bd8e', '#8a4b22', '#4a2a17'];
  const SIZES = [4, 10, 22, 48]; // pen radius
  const ink = COLOURS.map(c => {
    const n = parseInt(c.slice(1), 16);
    return (0xff000000 | (n & 255) << 16 | (n & 0xff00) | n >> 16) >>> 0;
  });

  return class Paper {
    constructor(canvas) {
      canvas.width = W;
      canvas.height = H;
      this.ctx = canvas.getContext('2d');
      this.img = this.ctx.createImageData(W, H);
      this.px = new Uint32Array(this.img.data.buffer);
      this.load([]);
    }
    load(ops) {
      this.ops = ops;
      this.repaint();
    }
    repaint() {
      this.px.fill(ink[0]);
      let from = this.ops.length;
      while (from > 0 && this.ops[from - 1].k !== 'clear') from--;
      this.quiet = true; // paint once at the end
      for (const op of this.ops.slice(from)) {
        if (op.k === 'line') this.line(op.p, 0, op.c, op.w);
        else if (op.k === 'fill') this.fill(op.x, op.y, op.c);
      }
      this.quiet = false;
      this.ctx.putImageData(this.img, 0, 0);
    }
    // One message from the pen, mine or someone else's.
    apply(m) {
      const last = this.ops[this.ops.length - 1];
      if (m.t === 'line') { this.ops.push({ k: 'line', c: m.c, w: m.w, p: [...m.p] }); this.line(m.p, 0, m.c, m.w); }
      else if (m.t === 'more') {
        if (!last || last.k !== 'line') return;
        const at = last.p.length;
        last.p.push(...m.p);
        this.line(last.p, at - 2, last.c, last.w);
      } else if (m.t === 'fill') { this.ops.push({ k: 'fill', c: m.c, x: m.x, y: m.y }); this.fill(m.x, m.y, m.c); }
      else if (m.t === 'clear') { this.ops.push({ k: 'clear' }); this.repaint(); }
      else if (m.t === 'undo') { this.ops.pop(); this.repaint(); }
    }
    show(x0, y0, x1, y1) {
      if (!this.quiet) this.ctx.putImageData(this.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    }
    line(p, from, c, w) {
      const r = SIZES[w], col = ink[c];
      if (p.length - from === 2) this.segment(p[from], p[from + 1], p[from], p[from + 1], r, col);
      for (let i = from; i + 3 < p.length; i += 2) this.segment(p[i], p[i + 1], p[i + 2], p[i + 3], r, col);
    }
    // Every pixel within r of the line from a to b.
    segment(ax, ay, bx, by, r, col) {
      const x0 = Math.max(0, Math.min(ax, bx) - r), x1 = Math.min(W - 1, Math.max(ax, bx) + r);
      const y0 = Math.max(0, Math.min(ay, by) - r), y1 = Math.min(H - 1, Math.max(ay, by) + r);
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1, rr = r * r;
      for (let y = y0; y <= y1; y++) {
        const row = y * W;
        for (let x = x0; x <= x1; x++) {
          let t = ((x - ax) * dx + (y - ay) * dy) / len;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = x - ax - t * dx, ey = y - ay - t * dy;
          if (ex * ex + ey * ey <= rr) this.px[row + x] = col;
        }
      }
      this.show(x0, y0, x1, y1);
    }
    fill(x, y, c) {
      x = Math.min(W - 1, x); y = Math.min(H - 1, y);
      const px = this.px, col = ink[c], old = px[y * W + x];
      if (old === col) return;
      const todo = [x, y];
      while (todo.length) {
        const cy = todo.pop(); let l = todo.pop();
        const row = cy * W;
        if (px[row + l] !== old) continue;
        let r = l;
        while (l > 0 && px[row + l - 1] === old) l--;
        while (r < W - 1 && px[row + r + 1] === old) r++;
        px.fill(col, row + l, row + r + 1);
        for (const ny of [cy - 1, cy + 1]) {
          if (ny < 0 || ny >= H) continue;
          for (let i = l; i <= r; i++) {
            if (px[ny * W + i] === old && (i === l || px[ny * W + i - 1] !== old)) todo.push(i, ny);
          }
        }
      }
      this.show(0, 0, W - 1, H - 1);
    }
    static W = W;
    static H = H;
    static COLOURS = COLOURS;
    static SIZES = SIZES;
  };
})();
