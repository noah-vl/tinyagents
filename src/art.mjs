// Clawd, from Claude Code's welcome screen, and the half-size helper.
import { C, dimc } from './screen.mjs';

// Clawd, from Claude Code's welcome screen, redrawn at square pixels (18 × 10).
// o: { armL, armR, eyes: open|blink|half|wide|shut, look, bob, sit: 0..2, rise, dx, dim }
export const bodyTop = (y, o = {}) => y + (o.sit || 0) - (o.bob ? 1 : 0) - (o.rise ? 1 : 0);
export function drawClawd(s, x, y, o = {}) {
  x += o.dx || 0;
  const k = o.dim ?? 1;
  const col = dimc(C.o, k);
  const by = bodyTop(y, o);
  for (let j = 0; j < 8; j++) for (let i = 3; i <= 14; i++) s.put(x + i, by + j, col);
  const look = o.look || 0;
  // eyes are never stretched in compact pixels, so both always match (dot falls back to put)
  const eye = (ex, ey, c) => (s.dot ? s.dot(ex, ey, c) : s.put(ex, ey, c));
  if (o.eyes === 'shut') { for (const ex of [4, 5, 12, 13]) s.put(x + ex, by + 3, C.k); }
  else if (o.eyes === 'half') { for (const ex of [5, 12]) eye(x + ex + look, by + 3, C.k); }
  else {
    const e = o.eyes === 'blink' ? dimc(C.O, k) : C.k;
    for (const ex of [5, 12]) {
      eye(x + ex + look, by + 2, e); eye(x + ex + look, by + 3, e);
      if (o.eyes === 'wide') eye(x + ex + look, by + 1, e);
    }
  }
  const arm = (xs, pos) => {
    const ay = pos === 'up' ? by + 1 : pos === 'down' ? by + 6 : by + 4;
    for (const ax of xs) { s.put(x + ax, ay, col); s.put(x + ax, ay + 1, col); }
  };
  arm([1, 2], o.armL || 'mid');
  arm([15, 16], o.armR || 'mid');
  // legs reach the ground; sitting tucks them away under the body
  if ((o.sit || 0) < 2) for (const lx of [4, 6, 11, 13]) for (let ly = by + 8; ly <= y + 9; ly++) s.put(x + lx, ly, col);
}
export const handOf = (x, by, pos) => ({ x: x + 17, y: pos === 'up' ? by + 1 : pos === 'down' ? by + 6 : by + 4 });

// A helper: the same creature at half size (8 x 5): a 6-wide body, short arms, two legs.
export function drawMini(s, x, y, o = {}) {
  const k = o.dim ?? 1;
  const col = dimc(C.o, k);
  const by = y - (o.bob ? 1 : 0);
  for (let j = 0; j < 4; j++) for (let i = 1; i <= 6; i++) s.put(x + i, by + j, col);
  const e = o.blink ? dimc(C.O, k) : C.k;
  s.put(x + 2, by + 1, e); s.put(x + 5, by + 1, e);
  s.put(x, by + 2, col);
  s.put(x + 7, o.armUp ? by + 1 : by + 2, col);
  s.put(x + 2, y + 4, col); s.put(x + 5, y + 4, col);
  if (o.bob) { s.put(x + 2, y + 3, col); s.put(x + 5, y + 3, col); }
}

// Hats from the calendar: the head's top row is by, the body spans x+3..x+14.
export function hatFor(date, state) {
  const m = date.getMonth() + 1, d = date.getDate(), h = date.getHours();
  if (m === 12 && d >= 18 && d <= 26) return 'santa';
  if ((m === 12 && d === 31) || (m === 1 && d === 1)) return 'party';
  if (m === 10 && d === 31) return 'witch';
  if (state === 'asleep' && h < 6) return 'nightcap';
  return null;
}
const HATS = {
  // rows from the top; the last row sits just above the head
  santa: { at: 3, rows: ['............w', '.........rrr.', '......rrrrr..', '..wwwwwwwwww.'] },
  party: { at: 7, rows: ['..y..', '..p..', '.uup.', '.ppyy', 'uuppp'] },
  witch: { at: 3, rows: ['.......PP...', '......PPP...', '.....PyPP...', 'PPPPPPPPPPPP'] },
  nightcap: { at: 3, rows: ['...........w', '.......UUUU.', '....UUUUU...', '..uuuuuuuuuu'] },
};
export const hatHeight = (kind) => (HATS[kind] ? HATS[kind].rows.length : 0);
export function drawHat(s, x, by, kind, k = 1) {
  const h = HATS[kind];
  if (!h) return;
  h.rows.forEach((row, j) => {
    const yy = by - h.rows.length + j;
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') s.put(x + h.at + i, yy, k === 1 ? C[row[i]] : dimc(C[row[i]], k));
  });
}
