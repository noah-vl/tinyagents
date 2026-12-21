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

const CONTROL = /[\x00-\x1f\x7f-\x9f]/;
// columns a character takes in a terminal: 0 for joiners and combining marks, 2 for wide ones
export function charWidth(ch) {
  const c = ch.codePointAt(0);
  if ((c >= 0x300 && c <= 0x36f) || (c >= 0x200b && c <= 0x200f) || (c >= 0xfe00 && c <= 0xfe0f) || c === 0x20e3 || (c >= 0xe0100 && c <= 0xe01ef)) return 0;
  if ((c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf && c !== 0x303f) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff)
    || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6)
    || (c >= 0x1f300 && c <= 0x1f64f) || (c >= 0x1f680 && c <= 0x1f6ff) || (c >= 0x1f900 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd)) return 2;
  return 1;
}

export class Screen {
  // sx × sy art pixels per text cell: 1 × 2 with half blocks (big), 1.5 × 3 with sextants
  // (compact). A sextant cell is 2 screen pixels wide (psx), so compact art is stretched 4/3
  // sideways: its pixels come out square, as tall as they are wide, like the big ones
  setScale(sx, sy) { if (sx === this.sx && sy === this.sy) return false; this.sx = sx; this.sy = sy; if (this.cols) this.resize(this.cols, this.rows); return true; }
  resize(cols, rows) {
    this.sx = this.sx || 1; this.sy = this.sy || 2;
    this.psx = this.sy === 3 ? 2 : this.sx;
    this.cols = cols; this.rows = rows; this.W = cols * this.psx; this.H = rows * this.sy;
    this.px = new Array(this.W * this.H).fill(null);
    this.tx = new Array(cols * rows).fill(null);
    this.prev = new Array(cols * rows).fill('');
    this.full = true;
  }
  clear() { this.px.fill(null); this.tx.fill(null); }
  clearCells(r0, r1, c0, c1) {
    for (let r = Math.max(0, r0); r < Math.min(this.rows, r1); r++) for (let c = Math.max(0, c0); c < Math.min(this.cols, c1); c++) {
      this.tx[r * this.cols + c] = null;
      for (let dy = 0; dy < this.sy; dy++) for (let dx = 0; dx < this.psx; dx++) this.px[(r * this.sy + dy) * this.W + c * this.psx + dx] = null;
    }
  }
  put(x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (!c || y < 0 || y >= this.H) return;
    if (this.psx === this.sx) { if (x >= 0 && x < this.W) this.px[y * this.W + x] = c; return; }
    const k = this.psx / this.sx, x1 = Math.floor((x + 1) * k);
    for (let px = Math.max(0, Math.floor(x * k)); px < Math.min(this.W, x1); px++) this.px[y * this.W + px] = c;
  }
  // one pixel that is never stretched: always one screen pixel wide, at the art pixel's centre
  // (eyes use this, so both come out the same wherever a look moves them)
  dot(x, y, c) {
    if (this.psx === this.sx) return this.put(x, y, c);
    x = Math.round(x); y = Math.round(y);
    const px = Math.floor((x + 0.5) * this.psx / this.sx);
    if (c && y >= 0 && y < this.H && px >= 0 && px < this.W) this.px[y * this.W + px] = c;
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
  // Draws text and returns its width in columns. Control characters become spaces (a chat
  // name or file name must never reach the terminal as an escape sequence), wide characters
  // (CJK, emoji) take two cells, and zero-width ones are dropped.
  text(col, row, str, fg, bold = false) {
    col = Math.round(col); row = Math.round(row);
    let x = col;
    for (const ch of String(str)) {
      const w = charWidth(ch);
      if (!w) continue;
      if (row >= 0 && row < this.rows && x >= 0 && x + w <= this.cols) {
        const i = row * this.cols + x;
        this.tx[i] = [w === 1 && CONTROL.test(ch) ? ' ' : ch, fg, bold];
        if (w === 2) this.tx[i + 1] = ['', fg, bold];
      } else if (row >= 0 && row < this.rows && x >= 0 && x < this.cols) this.tx[row * this.cols + x] = [' ', fg, bold];
      x += w;
    }
    return x - col;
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
        if (t && t[0] === '') {
          // right half of a wide character: the terminal filled it when the left half was written
          prev[i] = 'wide'; if (cur === i - 1) cur = i;
          continue;
        }
        if (t) { ch = t[0]; f = '38;2;' + rgb(t[1]); bo = t[2] ? '1' : '22'; }
        else if (this.sy === 3) {
          // sextant: up to six pixels, drawn with the two most common colours
          const cells = [], counts = new Map();
          for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 2; dx++) {
            const c = px[(row * 3 + dy) * W + col * 2 + dx];
            const k = c ? rgb(c) : '';
            cells.push(k); if (k) counts.set(k, (counts.get(k) || 0) + 1);
          }
          const empty = cells.filter((k) => !k).length;
          const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
          if (!ranked.length) ch = ' ';
          else {
            // a cell shows two colours. With a third (two colours plus empty pixels), keep the pair
            // that changes the fewest pixels, preferring empty on a tie: painting empty pixels in
            // a colour invents shapes (feet poking through the floor), dropping a pixel does not
            let fgK = ranked[0][0], bgK = ranked[1] ? ranked[1][0] : '';
            if (ranked[1] && empty && empty >= ranked[1][1]) bgK = '';
            let pat = 0;
            cells.forEach((k, n) => { if (k === fgK) pat |= 1 << n; });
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
        // a wide character is rewritten when the cell beside it was something else last frame
        const wide = t && col + 1 < cols && tx[i + 1] && tx[i + 1][0] === '';
        if (prev[i] === sig && (!wide || prev[i + 1] === 'wide')) continue;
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
