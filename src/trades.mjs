// Twelve trades, one per chat for life.
import { C } from './screen.mjs';

// A small landscape the painter fills in, one dab at a time.
const PAINTING = ['uuuuuuyyu', 'uuuuuuyyu', 'cuuuuuuuc', 'uueeuuuuu', 'ueeeeuuee', 'eeeEeeeee', 'EEEEEEEEE'];
const PAINT_ORDER = (() => { const a = [...Array(63).keys()]; let s = 7; for (let i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor(s / 233280 * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; })();
const sparks = (s, x, y, t) => { for (const [dx, dy] of [[0, -2], [2, -3], [3, -1], [-1, -1], [1, -4]]) if ((dx * 3 + dy + Math.floor(t * 12)) % 3 === 0) s.put(x + dx, y + dy, C.y); };

// Twelve trades. pose(p) sets the arms for a point p in the work cycle (0..1);
// draw() adds the props. Handheld tools are only drawn while working.
export const TRADES = [
  {
    name: 'mining', speed: 0.8, tiny: 'S', beats: ['wipe'], rare: ['gem'],
    pose: (p) => ({ armR: p < 0.5 ? 'up' : 'mid', bob: p >= 0.5 && p < 0.58 }),
    draw(s, g) {
      const { x, floor, p, t, hand: h } = g;
      s.sprite(['..gGg..', '.gggGg.', 'gGgggGg', 'GgGGgGG'], x + 22, floor - 4);
      if (g.beat && g.beat.name === 'gem') {
        // a gem pops out of the rock, and up it goes to the light
        const u = g.beat.u, gx = u < 0.3 ? x + 25 : h.x + 1, gy = u < 0.3 ? floor - 5 - Math.round(Math.sin(u / 0.3 * Math.PI) * 4) : h.y - 3;
        s.put(gx, gy, C.c); s.put(gx + 1, gy, C.u); s.put(gx, gy + 1, C.u); s.put(gx + 1, gy + 1, C.U);
        if (u > 0.3 && (t * 8) % 2 < 1) { s.put(gx - 1, gy - 1, C.Y); s.put(gx + 2, gy - 1, C.Y); s.put(gx + 3, gy + 1, C.Y); }
        return;
      }
      if (!g.active) { s.line(x + 19, floor - 1, x + 21, floor - 4, C.b); s.line(x + 20, floor - 5, x + 22, floor - 3, C.S); return; }
      if (p < 0.5) { const ex = h.x + 1, ey = h.y - 5; s.line(h.x, h.y, ex, ey, C.b); s.line(ex - 2, ey + 1, ex + 3, ey - 1, C.S); }
      else {
        const ex = h.x + 5, ey = h.y + 1; s.line(h.x, h.y, ex, ey, C.b); s.line(ex, ey - 2, ex + 1, ey + 3, C.S);
        if (p < 0.7) sparks(s, x + 25, floor - 4, t);
      }
    },
  },
  {
    name: 'painting', speed: 0.35, tiny: 'r', beats: ['stepback'],
    pose: () => ({ armR: 'mid', look: 1 }),
    draw(s, g) {
      const { x, y, floor, t, progress, hand: h } = g;
      s.line(x + 22, floor - 1, x + 24, y - 1, C.B); s.line(x + 29, floor - 1, x + 27, y - 1, C.B);
      s.rect(x + 21, y - 1, 9, 7, C.l);
      const n = Math.floor(progress * 63);
      for (let i = 0; i < n; i++) { const j = PAINT_ORDER[i]; s.put(x + 21 + (j % 9), y - 1 + Math.floor(j / 9), C[PAINTING[Math.floor(j / 9)][j % 9]]); }
      if (!g.active) return;
      const tx = x + 22 + Math.round((Math.sin(t * 1.7 + g.seed) + 1) * 3.4);
      const ty = y + Math.round((Math.cos(t * 1.3 + g.seed) + 1) * 2.2);
      s.line(h.x, h.y, tx - 1, ty + 1, C.b);
      s.put(tx, ty, C[PAINTING[Math.min(6, ty - y + 1)][Math.min(8, tx - x - 21)]]);
    },
  },
  {
    name: 'typing', speed: 2.6, tiny: 'c', beats: ['stretch'],
    pose: (p) => ({ armR: p < 0.5 ? 'mid' : 'down', armL: p < 0.5 ? 'down' : 'mid', look: 1 }),
    draw(s, g) {
      const { x, y, t } = g;
      s.rect(x + 20, y + 1, 8, 6, C.G); s.rect(x + 21, y + 2, 6, 4, C.d);
      if (g.active) for (let r = 0; r < 2; r++) {
        const len = 1 + ((Math.floor(t * 3) + r * 3 + Math.floor(g.seed)) % 5);
        s.line(x + 21, y + 2 + r * 2, x + 20 + len, y + 2 + r * 2, C.c);
      }
      s.line(x + 19, y + 7, x + 28, y + 7, C.S);
      s.line(x + 18, y + 8, x + 30, y + 8, C.B);
      s.put(x + 19, y + 9, C.B); s.put(x + 29, y + 9, C.B);
    },
  },
  {
    name: 'reading', speed: 0.22, tiny: 'l', beats: ['page'],
    pose: () => ({ armR: 'mid', look: 1 }),
    draw(s, g) {
      const { x, y, p } = g, bx = x + 17, bk = y + 3;
      s.rect(bx, bk, 5, 5, C.l); s.rect(bx + 6, bk, 5, 5, C.l);
      s.line(bx + 5, bk, bx + 5, bk + 5, C.B); s.line(bx, bk + 5, bx + 10, bk + 5, C.B);
      for (const r of [1, 3]) { s.line(bx + 1, bk + r, bx + 3, bk + r, C.g); s.line(bx + 7, bk + r, bx + 9, bk + r, C.g); }
      const turn = g.beat && g.beat.name === 'page' ? g.beat.u : g.active && p > 0.86 ? (p - 0.86) / 0.14 : -1;
      if (turn >= 0) { const fx = Math.round(bx + 10 - turn * 10); s.line(fx, bk - 1, fx, bk + 4, C.w); }
    },
  },
  {
    name: 'playing ball', speed: 0.85, tiny: 'r', beats: ['highthrow'],
    pose: (p) => ({ armR: 'mid', armL: 'mid', bob: p < 0.06 || p > 0.94 }),
    draw(s, g) {
      const { x, by, floor, p } = g;
      if (!g.active) { s.rect(x + 21, floor - 2, 2, 2, C.r); s.put(x + 21, floor - 2, C.w); return; }
      const hgt = g.beat && g.beat.name === 'highthrow' ? Math.sin(Math.PI * g.beat.u) * 6 : Math.sin(Math.PI * p) * 4;
      const yy = Math.round(by - 2 - hgt);
      s.rect(x + 8, yy, 2, 2, C.r); s.put(x + 8, yy, C.w);
    },
  },
  {
    name: 'gardening', speed: 0.6, tiny: 'u', beats: ['admire'], rare: ['bloom'],
    pose: () => ({ armR: 'mid' }),
    draw(s, g) {
      const { x, floor, t, progress, hand: h } = g;
      s.sprite(['BBBBB', '.bbb.', '.bbb.'], x + 25, floor - 3);
      const hgt = 2 + Math.round(progress * 7);
      for (let i = 0; i < hgt; i++) s.put(x + 27, floor - 4 - i, C.e);
      for (let i = 1; i < hgt - 1; i += 2) s.put(x + 27 + (i % 4 === 1 ? 1 : -1), floor - 4 - i, C.E);
      if (progress > 0.7) { const fy = floor - 4 - hgt; s.put(x + 27, fy, C.y); s.put(x + 26, fy, C.p); s.put(x + 28, fy, C.p); s.put(x + 27, fy - 1, C.p); }
      if (g.beat && g.beat.name === 'bloom') {
        // flowers open along the stem, one after another
        const n = Math.floor(g.beat.u * 5);
        for (let k = 0; k < n; k++) { const fy = floor - 5 - k * 2, fx = x + 27 + (k % 2 ? 2 : -2); s.put(fx, fy, C.y); s.put(fx - 1, fy, C.p); s.put(fx + 1, fy, C.p); s.put(fx, fy - 1, C.p); }
      }
      if (!g.active) return;
      s.rect(h.x + 1, h.y - 1, 4, 3, C.s); s.line(h.x + 5, h.y - 1, h.x + 7, h.y - 3, C.S);
      const tx = h.x + 7, ty = h.y - 3, top = floor - 4 - hgt;
      for (let k = 0; k < 3; k++) { const q = (t * 1.2 + k / 3) % 1; s.put(tx + 1 + q * (x + 26 - tx - 1), ty + 1 + q * (top - ty), C.u); }
    },
  },
  {
    name: 'fishing', speed: 0.15, tiny: 'g', beats: ['catch'], rare: ['boot'],
    pose: () => ({ armR: 'up', look: 1 }),
    draw(s, g) {
      const { x, y, floor, t, hand: h } = g;
      for (let i = x + 21; i <= x + 33; i++) { s.put(i, floor - 2, C.U); s.put(i, floor - 1, C.U); }
      for (let k = 0; k < 3; k++) s.put(x + 21 + Math.floor((t * 1.5 + k * 4.3) % 13), floor - 2, C.u);
      if (!g.active) return;
      if (g.beat && g.beat.name === 'boot') {
        // not a fish: an old boot, dripping
        const u = g.beat.u, tipx = x + 27, tipy = y - 4;
        s.line(h.x, h.y, tipx, tipy, C.b);
        const fx = Math.round(x + 30 - Math.min(1, u * 1.6) * 6), fy = Math.round(floor - 4 - Math.min(1, u * 1.6) * 6);
        s.line(tipx + 1, tipy + 1, fx + 1, fy - 1, C.G);
        s.sprite(['BB.', 'BB.', 'BBB'], fx, fy);
        if ((t * 5) % 2 < 1) s.put(fx + 1, fy + 4, C.u);
        return;
      }
      if (g.beat && g.beat.name === 'catch') {
        // reel it in: the rod bends up, a fish arcs out of the water to the hand
        const u = g.beat.u, tipx = x + 27, tipy = y - 4;
        s.line(h.x, h.y, tipx, tipy, C.b);
        const fx = Math.round(x + 31 - u * 12), fy = Math.round(floor - 3 - Math.sin(Math.min(1, u * 1.2) * Math.PI) * 7 - u * 2);
        s.line(tipx + 1, tipy + 1, fx, fy - 1, C.G);
        s.put(fx, fy, C.S); s.put(fx + 1, fy, C.S); s.put(fx + 2, fy + (u * 8 % 2 < 1 ? 0 : -1), C.w);
        return;
      }
      const bite = ((t + g.seed) % 9) < 0.7;
      const tipx = x + 28, tipy = y - 3 + (bite ? 1 : 0);
      s.line(h.x, h.y, tipx, tipy, C.b);
      const bob = Math.round(Math.sin(t * 2) * 0.6) + (bite ? 1 : 0);
      const bx = x + 31, byy = floor - 3 + bob;
      s.line(tipx + 1, tipy + 1, bx, byy - 2, C.G);
      s.put(bx, byy, C.r); s.put(bx, byy - 1, C.w);
    },
  },
  {
    name: 'smithing', speed: 1.0, tiny: 'G', beats: ['inspect'],
    pose: (p) => ({ armR: p < 0.5 ? 'up' : 'mid' }),
    draw(s, g) {
      const { x, floor, p, t, hand: h } = g;
      s.sprite(['dddddddd', '.dddddd.', '..dddd..', '.dddddd.'], x + 21, floor - 4);
      s.line(x + 22, floor - 5, x + 26, floor - 5, C.r); s.put(x + 24, floor - 5, C.y);
      if (!g.active) return;
      if (g.beat && g.beat.name === 'inspect') {
        // tongs up, the glowing piece held to the light
        s.line(h.x, h.y, h.x + 3, h.y - 2, C.G);
        s.rect(h.x + 3, h.y - 4, 3, 2, C.r); s.put(h.x + 4, h.y - 4, C.y);
        if ((t * 6) % 2 < 1) s.put(h.x + 6, h.y - 5, C.y);
        return;
      }
      if (p < 0.5) { s.line(h.x, h.y, h.x + 2, h.y - 4, C.b); s.rect(h.x + 1, h.y - 6, 3, 2, C.S); }
      else { s.line(h.x, h.y, h.x + 4, h.y + 1, C.b); s.rect(h.x + 4, h.y, 2, 3, C.S); if (p < 0.66) sparks(s, x + 25, floor - 5, t); }
    },
  },
  {
    name: 'cooking', speed: 0.5, tiny: 'g', beats: ['taste'], rare: ['boilover'],
    pose: () => ({ armR: 'mid' }),
    draw(s, g) {
      const { x, floor, t, hand: h } = g;
      s.line(x + 20, floor - 6, x + 29, floor - 6, C.S); s.rect(x + 21, floor - 5, 8, 3, C.G);
      for (let i = 0; i < 4; i++) s.put(x + 22 + i * 2, floor - 2 + ((Math.floor(t * 5) + i) % 2), (Math.floor(t * 4) + i) % 2 ? C.r : C.y);
      if (g.beat && g.beat.name === 'boilover') {
        // froth rises over the rim and runs down the sides
        const u = g.beat.u, hgt = Math.round(Math.sin(Math.min(1, u * 1.3) * Math.PI) * 3);
        for (let i = 0; i < 8; i++) for (let j = 0; j <= hgt; j++) if ((i + j + Math.floor(t * 6)) % 3) s.put(x + 21 + i, floor - 7 - j, C.w);
        if (u > 0.35) { s.put(x + 20, floor - 5 + Math.floor((u - 0.35) * 6) % 3, C.w); s.put(x + 29, floor - 4 + Math.floor((u - 0.35) * 5) % 3, C.w); }
        return;
      }
      if (!g.active) return;
      if (g.beat && g.beat.name === 'taste') {
        // the spoon comes up to taste
        s.line(h.x, h.y, h.x - 2, h.y - 2, C.b); s.put(h.x - 3, h.y - 3, C.S); s.put(h.x - 2, h.y - 3, C.r);
        return;
      }
      for (let k = 0; k < 3; k++) { const q = (t * 0.45 + k / 3) % 1; s.put(x + 23 + k * 2 + Math.round(Math.sin(q * 6 + k)), floor - 7 - Math.round(q * 7), q < 0.5 ? C.g : C.G); }
      const sx = x + 24 + Math.round(Math.cos(t * 2.2) * 2);
      s.line(h.x, h.y, sx, floor - 7, C.b);
    },
  },
  {
    name: 'knitting', speed: 1.1, tiny: 'p', beats: ['holdup'],
    pose: () => ({ armR: 'mid', armL: 'mid', look: 1 }),
    draw(s, g) {
      const { x, floor, p, progress, hand: h } = g;
      // the scarf hangs from the needles and grows as the chat writes
      const len = 1 + Math.round(progress * (floor - h.y - 3));
      for (let j = 0; j < len; j++) for (let i = 0; i < 3; i++) s.put(h.x + 1 + i, h.y + 1 + j, Math.floor(j / 2) % 2 ? C.P : C.p);
      // the yarn ball on the floor, and its strand up to the work
      s.sprite(['.pp.', 'pPpp', 'ppPp', '.pp.'], x + 27, floor - 4);
      s.line(x + 27, floor - 3, h.x + 3, h.y + 1, C.P);
      if (!g.active) { s.line(h.x, h.y, h.x + 4, h.y - 4, C.s); return; }
      // two needles, tips clicking together
      const o = p < 0.5 ? 1 : 0;
      s.line(h.x, h.y, h.x + 3 + o, h.y - 4, C.s);
      s.line(h.x + 2, h.y, h.x + 5 - o, h.y - 4, C.S);
    },
  },
  {
    name: 'sweeping', speed: 0.45, tiny: 'y', beats: ['restbroom'],
    pose: () => ({ armR: 'mid' }),
    draw(s, g) {
      const { x, y, floor, t, hand: h } = g;
      if (!g.active) { s.line(x + 20, floor - 3, x + 22, y, C.b); s.rect(x + 19, floor - 2, 3, 2, C.y); return; }
      const sw = Math.sin(t * Math.PI * 2 * 0.45 + g.seed);
      const bx = x + 22 + Math.round(sw * 3);
      s.line(h.x, h.y, bx, floor - 3, C.b);
      s.rect(bx - 2, floor - 2, 5, 1, C.y); s.line(bx - 2, floor - 1, bx + 2, floor - 1, C.n);
      if (Math.abs(sw) > 0.75) { const d = sw > 0 ? 1 : -1; s.put(bx + d * 4, floor - 2, C.g); s.put(bx + d * 5, floor - 3, C.G); }
    },
  },
  {
    name: 'stargazing', speed: 0.2, tiny: 's', beats: ['point'], rare: ['shooting'],
    pose: () => ({ armR: 'mid', look: 1 }),
    draw(s, g) {
      const { x, y, floor, t } = g;
      s.line(x + 24, y + 3, x + 21, floor - 1, C.G); s.line(x + 24, y + 3, x + 27, floor - 1, C.G); s.line(x + 24, y + 3, x + 24, floor - 1, C.G);
      s.line(x + 17, y + 4, x + 28, y - 2, C.s); s.line(x + 18, y + 5, x + 29, y - 1, C.S); s.put(x + 29, y - 2, C.c);
      if (g.beat && g.beat.name === 'shooting') {
        // a shooting star streaks across, leaving a short fading tail
        const u = g.beat.u, hx = Math.round(x + 35 - u * 22), hy = Math.round(y - 8 + u * 5);
        if (u < 0.9) { s.put(hx, hy, C.Y); for (let k = 1; k <= 4; k++) s.put(hx + k * 2, hy - k, k < 2 ? C.y : C.S); }
      }
      if (g.beat && g.beat.name === 'point') {
        // the star it points at shines with a little cross
        const sx = x + 31, sy = y - 4, on = g.beat.u > 0.2 && g.beat.u < 0.85;
        if (on) { s.put(sx - 1, sy, C.y); s.put(sx + 1, sy, C.y); s.put(sx, sy - 1, C.y); s.put(sx, sy + 1, C.y); }
      }
      [[31, -4], [26, -5], [33, -1], [21, -3], [29, -6]].forEach(([dx, dy], i) => {
        const v = Math.sin(t * 1.3 + i * 2.1);
        if (v > -0.4) s.put(x + dx, y + dy, v > 0.6 ? C.Y : C.y);
      });
    },
  },
];

// ───────────────────────── data ─────────────────────────


// A chat's trade comes from a hash of its key, skipping trades already in use.
export function pickTrade(key, used) {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  let t = h % TRADES.length;
  for (let i = 0; i < TRADES.length && used.has(t); i++) t = (t + 1) % TRADES.length;
  return t;
}
