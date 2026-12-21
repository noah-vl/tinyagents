// Truecolor terminal canvas: pixels drawn as half blocks (1x2 per cell) or
// sextants (2x3 per cell), plus text cells on top. Only changed cells are written.

// ───────────────────────── palette ─────────────────────────

export const C = {
  o: [217, 119, 87], O: [168, 88, 64], k: [34, 27, 25],
  w: [246, 240, 228], l: [232, 224, 206], n: [206, 180, 140],
  g: [150, 146, 138], G: [98, 95, 90], d: [66, 64, 60],
  b: [156, 106, 66], B: [108, 74, 46], s: [190, 198, 206], S: [128, 136, 146],
  y: [240, 200, 90], Y: [252, 236, 170], r: [214, 88, 74],
  u: [104, 158, 222], U: [56, 92, 150], e: [124, 180, 98], E: [74, 128, 66],
  p: [228, 142, 172], P: [176, 96, 130], c: [136, 208, 214],
};
export const T = {
  name: [238, 232, 220], dim: [182, 176, 166], faint: [140, 135, 126],
  work: [226, 142, 106], needs: [246, 188, 84], idle: [150, 146, 138], sleep: [112, 108, 101],
  ground: [44, 42, 39], groundSel: [150, 88, 64], box: [78, 75, 70], done: [150, 196, 128],
};
export const dimc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ───────────────────────── screen: half-block pixels + text ─────────────────────────

export class Screen {
  // sx × sy pixels per text cell: 1 × 2 with half blocks (big), 2 × 3 with sextants (compact)
  setScale(sx, sy) { if (sx === this.sx && sy === this.sy) return false; this.sx = sx; this.sy = sy; if (this.cols) this.resize(this.cols, this.rows); return true; }
  resize(cols, rows) {
    this.sx = this.sx || 1; this.sy = this.sy || 2;
    this.cols = cols; this.rows = rows; this.W = cols * this.sx; this.H = rows * this.sy;
    this.px = new Array(this.W * this.H).fill(null);
    this.tx = new Array(cols * rows).fill(null);
    this.prev = new Array(cols * rows).fill('');
    this.full = true;
  }
  clear() { this.px.fill(null); this.tx.fill(null); }
  clearCells(r0, r1, c0, c1) {
    for (let r = Math.max(0, r0); r < Math.min(this.rows, r1); r++) for (let c = Math.max(0, c0); c < Math.min(this.cols, c1); c++) {
      this.tx[r * this.cols + c] = null;
      for (let dy = 0; dy < this.sy; dy++) for (let dx = 0; dx < this.sx; dx++) this.px[(r * this.sy + dy) * this.W + c * this.sx + dx] = null;
    }
  }
  put(x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (!c || x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    this.px[y * this.W + x] = c;
  }
  line(x0, y0, x1, y1, c) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.put(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c);
  }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c); }
  sprite(rows, x, y, k = 1) {
    rows.forEach((r, j) => {
      for (let i = 0; i < r.length; i++) {
        const c = C[r[i]];
        if (c) this.put(x + i, y + j, k === 1 ? c : dimc(c, k));
      }
    });
  }
  text(col, row, str, fg, bold = false) {
    col = Math.round(col); row = Math.round(row);
    if (row < 0 || row >= this.rows) return 0;
    const chars = [...str];
    chars.forEach((ch, i) => {
      const x = col + i;
      if (x >= 0 && x < this.cols) this.tx[row * this.cols + x] = [ch, fg, bold];
    });
    return chars.length;
  }
  render() {
    const { cols, rows, W, px, tx, prev } = this;
    let out = '';
    if (this.full) { out += '\x1b[0m\x1b[2J'; this.full = false; prev.fill(''); }
    const rgb = (c) => `${c[0] | 0};${c[1] | 0};${c[2] | 0}`;
    let cur = -2, fgS = '', bgS = '', boS = '';
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        let ch, f = '39', b = '49', bo = '22';
        const t = tx[i];
        if (t) { ch = t[0]; f = '38;2;' + rgb(t[1]); bo = t[2] ? '1' : '22'; }
        else if (this.sx === 2) {
          // sextant: up to six pixels, drawn with the two most common colours
          const cells = [], counts = new Map();
          for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 2; dx++) {
            const c = px[(row * 3 + dy) * W + col * 2 + dx];
            const k = c ? rgb(c) : '';
            cells.push(k); if (k) counts.set(k, (counts.get(k) || 0) + 1);
          }
          const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
          if (!ranked.length) ch = ' ';
          else {
            const fgK = ranked[0], bgK = ranked[1] || '';
            // most common colour is the foreground; the second fills the rest (empty pixels too)
            let pat = 0;
            cells.forEach((k, n) => { if (bgK ? k === fgK : k) pat |= 1 << n; });
            f = '38;2;' + fgK;
            if (bgK) b = '48;2;' + bgK;
            ch = sextant(pat);
          }
        } else {
          const top = px[row * 2 * W + col], bot = px[(row * 2 + 1) * W + col];
          if (!top && !bot) ch = ' ';
          else if (top && bot) {
            if (rgb(top) === rgb(bot)) { ch = '█'; f = '38;2;' + rgb(top); }
            else { ch = '▀'; f = '38;2;' + rgb(top); b = '48;2;' + rgb(bot); }
          } else if (top) { ch = '▀'; f = '38;2;' + rgb(top); }
          else { ch = '▄'; f = '38;2;' + rgb(bot); }
        }
        const sig = ch === ' ' ? ' ' + b : ch + f + b + bo;
        if (prev[i] === sig) continue;
        prev[i] = sig;
        if (cur !== i - 1 || col === 0) out += `\x1b[${row + 1};${col + 1}H`;
        const sgr = [];
        if (ch !== ' ' && f !== fgS) { sgr.push(f); fgS = f; }
        if (b !== bgS) { sgr.push(b); bgS = b; }
        if (ch !== ' ' && bo !== boS) { sgr.push(bo); boS = bo; }
        if (sgr.length) out += `\x1b[${sgr.join(';')}m`;
        out += ch;
        cur = i;
      }
    }
    return out;
  }
}

export function sextant(p) {
  if (p === 0) return ' ';
  if (p === 63) return '█';
  if (p === 21) return '▌';
  if (p === 42) return '▐';
  return String.fromCodePoint(0x1fb00 + p - 1 - (p > 21 ? 1 : 0) - (p > 42 ? 1 : 0));
}
