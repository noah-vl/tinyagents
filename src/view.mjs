// Draws a frame: header, characters with their lines and helpers, the card, the mini-map.
import { emptyMessage } from './start.mjs';
import os from 'node:os';
import { C, T, dimc } from './screen.mjs';
import { drawClawd, drawMini, handOf, bodyTop } from './art.mjs';
import { createAnimator } from './anim.mjs';
import { TRADES } from './trades.mjs';
import { headRows, SCALES } from './layout.mjs';

export const COMPACT_AT = 360_000; // roughly where auto-compaction fires on a standard context window
const LARGE_WINDOW = 1_000_000;

// ── formatting ──
export function ago(ms) {
  const s = Math.max(0, ms / 1000);
  if (s < 60) return Math.floor(s) + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
}
const dur = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + (s % 60) + 's'; };
export function tok(n) { return n < 1000 ? String(n) : n < 10_000 ? (n / 1000).toFixed(1) + 'k' : n < 1e6 ? Math.round(n / 1000) + 'k' : (n / 1e6).toFixed(1) + 'M'; }
const trunc = (s, n) => (n <= 0 ? '' : [...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s);
function wrap(s, n, max) {
  const lines = []; let cur = '';
  for (const w of String(s).split(/\s+/)) {
    if (!w) continue;
    if (cur && [...(cur + ' ' + w)].length > n) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) lines.push(cur);
  const cut = lines.length > max;
  if (cut) lines.length = max;
  const out = lines.map((l) => trunc(l, n));
  if (cut) out[max - 1] = trunc(out[max - 1] + '…', n);
  return out;
}

// How full the chat's memory is: against its own compaction point, or the large
// window when it has grown past an older, smaller one.
export function memoryFraction({ ctx, compactAt }) {
  const base = compactAt || COMPACT_AT;
  const limit = ctx <= base ? base : ctx > COMPACT_AT ? LARGE_WINDOW : COMPACT_AT;
  return Math.min(1, Math.round((ctx / limit) * 1000) / 1000);
}

const LOOK = {
  working: ['●', 'working', T.work], quiet: ['●', 'quiet', T.dim], needs: ['●', 'needs you', T.needs],
  done: ['✓', 'done', T.done], idle: ['○', 'idle', T.idle], asleep: ['○', 'asleep', T.sleep],
  stopped: ['●', 'stopped', T.idle], stale: ['○', 'waiting', T.sleep],
};
export const STATE_COLOUR = Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, v[2]]));

// "Next, rate-limit the API calls." -> "rate-limit the API calls"
export function nextStep(recap) {
  const m = /\bNext[,:]?\s+(.+?)\s*(?:\.(?:\s|$)|$)/.exec(recap || '');
  return m ? m[1] : '';
}

// the state as a phrase with its time: "working for 4m", "done 4m ago"
const PHRASE = { working: 'for', quiet: 'for', needs: 'for', idle: 'for', asleep: 'for', stale: 'for', done: 'ago', stopped: 'ago' };
const MEMORY_WARN = 0.85;
const HELPER_ARRIVE = 450, HELPER_WAVE = 600, HELPER_LEAVE = 2200;

// what a chat says at a glance: what it is, does it need me, what is it doing
export function info(c, v, now) {
  const look = LOOK[v.state] || LOOK.idle;
  const t = ago(now - v.since);
  const stateText = !v.since ? look[1] : PHRASE[v.state] === 'ago' ? `${look[1]} ${t} ago` : `${look[1]} for ${t}`;
  const frac = memoryFraction(c.totals);
  const memory = frac >= MEMORY_WARN ? `memory ${Math.round(frac * 100)}%` : '';
  const last = c.totals.actions[c.totals.actions.length - 1];
  let doing = '';
  if (v.state === 'needs') doing = v.question || 'waiting for you';
  else if (v.state === 'stale') doing = v.question ? 'was asking: ' + v.question : 'waiting for a long time';
  else if (v.state === 'stopped') doing = v.question || 'stopped on an error';
  else if (v.state === 'working' || v.state === 'quiet') doing = v.note || (last && last.t >= v.since - 5000 ? last.text : 'thinking');
  else if (v.state === 'done' || v.state === 'idle') {
    const next = nextStep(c.totals.recap);
    doing = next ? 'next: ' + next : last ? 'last: ' + last.text : '';
  }
  const doingC = v.state === 'needs' ? dimc(T.needs, 0.8) : v.state === 'idle' || v.state === 'stale' ? T.faint : T.dim;
  const hs = [...c.helpers.values()].filter((h) => h.active || (h.leaving && now - h.leaving < HELPER_LEAVE));
  return { look, stateText, memory, doing, doingC, hs };
}

// ── one character and its lines ──
function drawSlot(scr, c, v, s, sel, t, now, opts) {
  const tr = TRADES[c.trade % TRADES.length];
  const vs = v.state;
  const P2C = (x) => Math.round(x / scr.sx), P2R = (y) => Math.floor(y / scr.sy);
  const scale = scr.sy === 3 ? 'small' : 'big';
  if (!c.anim) c.anim = createAnimator({ seed: c.seed, trade: tr, state: vs, now });
  const f = c.anim.frame(now, vs, tr);
  // compact cells are 3 pixels tall: sit the character a pixel higher so its feet end a cell
  // and the floor (10 pixels down) starts the next; a cell can show only two colours
  // compact art is stretched 4/3: every third column is drawn double. Starting one past a
  // multiple of 3 puts the doubled columns symmetrically around Clawd's middle (his 18 columns
  // mirror at 8.5), so both eyes, arms and legs come out the same
  const x = scr.sy === 3 ? Math.round((s.col + 1) * scr.sx / 3) * 3 + 1 : s.col + 1;
  const y = (s.row + headRows(scale)) * scr.sy - (scr.sy === 3 ? 1 : 0);
  const by = bodyTop(y, f);
  const progress = opts.animateProgress ? (t * 0.015 + c.seed / 10) % 1 : (c.totals.out / 40_000) % 1;
  const floor = y + 10;
  const dim = vs === 'stale' ? 0.6 : vs === 'stopped' ? 0.85 : vs === 'asleep' && f.settled ? 0.75 : 1;

  scr.line(x + 1, floor, x + Math.min(33, (s.w - 3) * scr.sx), floor, sel ? T.groundSel : T.ground);
  tr.draw(scr, { x, y, by, floor, p: f.p, t, progress, hand: handOf(x + f.dx, by, f.armR), active: f.toolActive, beat: f.beat, seed: c.seed });
  drawClawd(scr, x, y, { ...f, dim });

  const headRow = P2R(by) - 1, mid = P2C(x + f.dx + 8);
  if (vs === 'needs') scr.text(mid, headRow - ((t + c.seed) % 2.6 < 0.22 ? 1 : 0), '!', T.needs, true);
  if ((vs === 'stopped' || vs === 'stale') && f.settled) scr.text(mid, headRow, '!', T.box, true);
  if (vs === 'done') scr.text(mid, headRow, '✓', T.done);
  if (vs === 'quiet') scr.text(P2C(x + 7), headRow, '…', T.dim);
  if (vs === 'asleep' && f.settled) for (let k = 0; k < 2; k++) { const q = (t * 0.22 + k * 0.5) % 1; scr.text(P2C(x + 15) + Math.round(q * 3), headRow + 1 - Math.floor(q * 3), q < 0.5 ? 'z' : 'Z', dimc(T.sleep, 1 - q * 0.5)); }

  const r0 = s.row + headRows(scale) + Math.ceil(11 / scr.sy), tw = s.w - 3;
  if (opts.namesOnly) { scr.text(s.col + 2, r0, c.name, T.name, true); return; }
  const I = info(c, v, now);
  scr.text(s.col + 2, r0, (sel ? '▸ ' : '') + trunc(c.name, tw - (sel ? 2 : 0)), sel ? T.name : dimc(T.name, 0.85), true);
  let cx = s.col + 2;
  cx += scr.text(cx, r0 + 1, I.look[0] + ' ', I.look[2]);
  cx += scr.text(cx, r0 + 1, I.look[1], I.look[2], vs === 'needs');
  cx += scr.text(cx, r0 + 1, I.stateText.slice(I.look[1].length), T.faint);
  if (I.memory && cx - s.col - 2 + I.memory.length + 3 <= tw) scr.text(cx, r0 + 1, ' · ' + I.memory, T.needs);
  if (I.doing) scr.text(s.col + 2, r0 + 2, trunc(I.doing, tw), I.doingC);

  // helpers: small characters only, their tasks are in the card
  const per = Math.max(1, Math.floor(tw / 11));
  I.hs.slice(0, per).forEach((h, k) => {
    let mx = (s.col + 2 + k * 11) * scr.sx, my = (r0 + 3) * scr.sy;
    if (scr.sy === 3) mx = Math.round(mx / 3) * 3; // same stretch pattern for every helper
    const hp = (t * tr.speed * 1.3 + k * 0.4 + c.seed) % 1;
    let working = h.active && (vs === 'working' || vs === 'quiet' || vs === 'needs');
    let bob = working && hp < 0.12, armUp = working && hp < 0.5, fade = 1;
    // arriving: pops up from below with a little hop at the end
    const born = now - (h.born || 0);
    if (h.active && born < HELPER_ARRIVE) { const u = born / HELPER_ARRIVE; my += Math.round((1 - u) * 5); bob = u > 0.7; working = false; }
    // leaving: one wave, then walks off to the right and fades
    if (!h.active) {
      const e = now - h.leaving;
      if (e < HELPER_WAVE) armUp = Math.floor(e / 150) % 2 === 0;
      else { const u = (e - HELPER_WAVE) / (HELPER_LEAVE - HELPER_WAVE); mx += Math.round(u * 14); bob = Math.floor(e / 200) % 2 === 0; fade = Math.max(0, 1 - u); }
    }
    drawMini(scr, mx, my, { bob, armUp, blink: ((t + k) % 4) < 0.12, dim: fade });
    if (working) { const hy = my + (hp < 0.5 ? 0 : 2); scr.put(mx + 8, hy, C[tr.tiny]); scr.put(mx + 9, hy - (hp < 0.5 ? 1 : -1), C[tr.tiny]); }
  });
  if (I.hs.length > per) scr.text(s.col + 2 + per * 11, r0 + 4, '+' + (I.hs.length - per), T.faint);
}

// ── the card: measured first, so the layout can make room for it ──
export function cardLines(c, v, inner, now) {
  const lab = 9, lines = [], t = c.totals, narrow = inner < 60;
  // a detail wraps onto more lines (indented under its text) rather than being cut short
  const L = (label, text, colr = T.dim, max = 2) => wrap(text, inner - lab, max).forEach((l, k) => lines.push([k ? '' : label, l, colr, k > 0]));
  if (t.recap) { wrap(t.recap, inner, narrow ? 5 : 3).forEach((l) => lines.push(['', l, T.name])); lines.push(['', '', T.dim]); }
  if ((v.state === 'needs' || v.state === 'stale') && v.question) L('asks', v.question, v.state === 'needs' ? T.needs : T.dim, 3);
  const acts = [...t.actions].reverse();
  if (v.state === 'working' || v.state === 'quiet') {
    const now0 = v.note || (acts[0] && acts[0].text);
    if (now0) L('now', now0);
    const before = acts.slice(v.note ? 0 : 1, (v.note ? 0 : 1) + 2).map((a) => a.text);
    if (before.length) L('before', before.join(' · '));
  } else if (acts[0]) L('last', `${acts[0].text} · ${ago(now - acts[0].t)} ago`);
  const hs = [...c.helpers.values()].filter((h) => h.active);
  if (hs.length || c.done) L('helpers', [...hs.map((h) => `${h.desc} (${ago(now - (h.born || now))})`), c.done ? `${c.done} done` : ''].filter(Boolean).join(' · '));
  L('so far', `running ${ago(now - (c.startedAt || now))} · ${tok(t.out)} tokens · memory ${Math.round(memoryFraction(t) * 100)}% full`, T.faint);
  return lines;
}
// the name comes first; the folder and branch show only if they fit beside it and say something
export function cardTitle(name, cwd, branch, inner, home) {
  let dir = String(cwd || '');
  if (home && (dir === home || dir.startsWith(home + '/'))) dir = '~' + dir.slice(home.length);
  const where = [dir === '~' ? '' : dir, branch === 'HEAD' ? '' : branch || ''].filter(Boolean).join(' · ');
  const full = trunc(name || 'chat', Math.max(4, inner - 4));
  return { name: full, where: where && [...full].length + [...where].length + 6 <= inner ? where : '' };
}
const cardWidth = (cols, gridW) => Math.max(Math.min(40, cols - 2), Math.min(cols - 4, gridW - 2, 120));
export function cardHeight(c, now, cols, gridW) {
  return cardLines(c, c.view(now), cardWidth(cols, gridW) - 4, now).length + 2;
}
function drawCard(scr, c, now, top, gridW, areaW, maxH) {
  const w = cardWidth(scr.cols, gridW), inner = w - 4, lab = 9, v = c.view(now);
  if (w < 16) return; // too narrow for a card to say anything
  const lines = cardLines(c, v, inner, now);
  if (lines.length + 2 > maxH) { lines.length = Math.max(1, maxH - 2); lines[lines.length - 1] = ['', '…', T.faint]; }
  const h = lines.length + 2;
  const left = Math.max(0, Math.floor((areaW - w) / 2));
  scr.clearCells(top, top + h, left, left + w);
  const tt = cardTitle(c.name, c.cwd || c.totals.cwd, c.totals.branch, inner, os.homedir());
  const title = ` ${tt.name} `, where = tt.where ? ` ${tt.where} ` : '';
  scr.text(left, top, '╭─' + '─'.repeat(w - 3) + '╮', T.box);
  scr.text(left + 2, top, title, T.name, true);
  scr.text(left + w - 2 - [...where].length, top, where, T.faint);
  lines.forEach(([label, text, colr], i) => {
    scr.text(left, top + 1 + i, '│', T.box); scr.text(left + w - 1, top + 1 + i, '│', T.box);
    scr.text(left + 2, top + 1 + i, label, T.faint);
    scr.text(left + 2 + (label || lines[i][3] ? lab : 0), top + 1 + i, text, colr);
  });
  scr.text(left, top + h - 1, '╰' + '─'.repeat(w - 2) + '╯', T.box);
}

// ── a whole frame ──
// ui: { selected, mode: 'live' | 'demo' | 'trades' }
// ───────────────────────── the graphs under the header ─────────────────────────

// rows the graphs take: two for the usage bars, one more for the limits
export const graphRows = (g) => (!g ? 0 : 2 + (g.limits && g.limits.length ? 1 : 0));
const EIGHTHS = ' ▁▂▃▄▅▆▇█';
const span = (min) => (min % 60 ? (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`) : `${min / 60}h`);

function drawGraph(scr, g, y) {
  const label = (n, tot) => `${tok(tot)} written in ${span(n * 5)}`;
  const sum = (n) => (n === g.series.length && g.total != null ? g.total : g.series.slice(-n).reduce((a, v) => a + v, 0));
  // as many bars as fit beside their label; a shorter window can make the label longer, so check each
  let n = g.series.length;
  while (n > 1 && 2 + n + 2 + label(n, sum(n)).length > scr.cols - 1) n--;
  const shown = g.series.slice(-n), total = sum(n);
  const max = Math.max(1, ...shown);
  shown.forEach((v, i) => {
    const lv = v ? Math.max(1, Math.round((v / max) * 16)) : 0, x = 2 + i;
    const col = i === n - 1 ? T.name : T.work;
    if (!lv) { scr.text(x, y + 1, '▁', dimc(T.faint, 0.6)); return; }
    if (lv > 8) scr.text(x, y, EIGHTHS[lv - 8], col);
    scr.text(x, y + 1, EIGHTHS[Math.min(8, lv)], col);
  });
  scr.text(2 + n + 2, y + 1, label(n, total), T.faint);
  if (!g.limits || !g.limits.length) return;
  // the plan's limits: a bar, the percentage, when it resets; narrow windows drop the reset times first
  const parts = (withReset) => g.limits.map((w) => ({ w, len: w.label.length + 12 + `${w.pct}%`.length + (withReset ? 3 + w.resets.length : 0) }));
  let ps = parts(true);
  if (2 + ps.reduce((a, p) => a + p.len + 3, 0) > scr.cols) ps = parts(false);
  let x = 2;
  for (const { w, len } of ps) {
    if (x + len > scr.cols - 1) break;
    const fill = Math.round(Math.min(100, Math.max(0, w.pct)) / 10), col = w.pct >= 80 ? T.needs : T.work;
    x += scr.text(x, y + 2, w.label + ' ', T.faint);
    x += scr.text(x, y + 2, '▰'.repeat(fill), col);
    x += scr.text(x, y + 2, '▱'.repeat(10 - fill), dimc(T.faint, 0.6));
    x += scr.text(x, y + 2, ` ${w.pct}%`, w.pct >= 80 ? T.needs : T.dim);
    if (len > w.label.length + 12 + `${w.pct}%`.length) x += scr.text(x, y + 2, ` · ${w.resets}`, T.faint);
    x += 3;
  }
}

export function drawFrame(scr, L, list, ui, now, t) {
  const { sx, sy } = SCALES[L.scale];
  if (scr.setScale(sx, sy)) scr.full = true;
  scr.clear();
  const views = list.map((c) => c.view(now));
  const trades = ui.mode === 'trades', lab = ui.mode === 'lab';
  for (const s of L.slots) {
    drawSlot(scr, list[s.i], views[s.i], s, s.i === ui.selected, t, now, {
      namesOnly: trades, animateProgress: ui.mode !== 'live',
    });
  }
  if (ui.graph) drawGraph(scr, ui.graph, 1);
  if (L.cardTop != null && ui.selected >= 0) drawCard(scr, list[ui.selected], now, L.cardTop, L.gridW, L.gridCols, L.cardHeight);
  if (L.tooSmall) scr.text(2, Math.floor(scr.rows / 2), trunc(`make the window taller to see your ${list.length} chat${list.length === 1 ? '' : 's'}`, scr.cols - 4), T.dim);

  if (L.minimap) {
    const { col: mx0, row: r0, perRow } = L.minimap;
    const [from, to] = L.visibleRows;
    for (let r = from; r < to; r++) scr.rect((mx0 - 2) * sx, (r0 + r) * sy, 1, sy, T.box);
    list.forEach((c, i) => {
      const r = Math.floor(i / perRow), k = i % perRow, vs = views[i].state;
      let col = STATE_COLOUR[vs] || T.idle;
      if (vs === 'needs') col = dimc(T.needs, 0.55 + 0.45 * Math.sin(t * 3));
      if (i === ui.selected) col = T.name;
      else if ((r < from || r >= to) && vs !== 'needs') col = dimc(col, 0.55);
      scr.rect((mx0 + k * 3) * sx, (r0 + r) * sy, 2 * sx, sy === 2 ? 1 : 2, col);
    });
  }
  if (L.moreAbove) scr.text(scr.cols - 12, L.top - 1, `↑ ${L.moreAbove} more`, T.faint);
  if (L.moreBelow) scr.text(scr.cols - 12, L.bottom, `↓ ${L.moreBelow} more`, T.faint);

  // header
  const count = (...st) => views.filter((v) => st.includes(v.state)).length;
  const working = count('working', 'quiet'), needs = count('needs');
  const total = list.reduce((a, c) => a + c.totals.out, 0);
  // parts in order; on a narrow window the least important go first, whole
  const parts = [
    { text: 'tinyagents', fg: T.name, bold: true, keep: 5 },
    { text: `   ${list.length} chat${list.length === 1 ? '' : 's'}`, fg: T.faint, keep: 3 },
    { text: ` · ${working} working`, fg: T.faint, keep: 2 },
    needs && { text: ` · ${needs} need${needs === 1 ? 's' : ''} you`, fg: T.needs, keep: 4 },
    !trades && { text: ` · ${tok(total)} written`, fg: T.faint, keep: 1 },
  ].filter(Boolean);
  const width = () => 2 + parts.reduce((a, p) => a + [...p.text].length, 0);
  while (width() > scr.cols - 1 && parts.length > 1) parts.splice(parts.indexOf(parts.reduce((a, p) => (p.keep < a.keep ? p : a))), 1);
  let hx = 2;
  for (const p of parts) hx += scr.text(hx, 0, p.text, p.fg, p.bold);
  const toast = ui.toast && ui.toast.until > now ? ui.toast : null;
  const keys = lab ? '' : (trades ? '' : ui.selected >= 0 ? 'enter open · esc close · ' : '← → select · ') + '+ − zoom · q quit';
  const hint = toast ? toast.text : ui.update && !lab && !trades ? ui.update : keys;
  const hcol = toast ? (toast.ok ? T.done : T.needs) : hint === ui.update ? T.done : T.faint;
  if (scr.cols - hint.length - 2 > hx + 4) scr.text(scr.cols - hint.length - 2, 0, hint, hcol);
  if (ui.footer) ui.footer.forEach((line, k) => scr.text(2, scr.rows - ui.footer.length + k, line, k ? T.faint : T.dim));
  if (!list.length) { const m = emptyMessage(ui.problem); scr.text(Math.max(0, Math.floor((scr.cols - m.length) / 2)), Math.floor(scr.rows / 2), m, T.dim); }
}
