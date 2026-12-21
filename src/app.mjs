// The tinyagents window: polls, draws (24 frames a second while something transitions, 12 while
// chats work, 5 when all is still), handles keys and the mouse,
// and always gives the terminal back as it found it.
import fs from 'node:fs';
import path from 'node:path';
import { Screen } from './screen.mjs';
import { HOME_DIR, ensureHome } from './paths.mjs';
import { ChatStore } from './chats.mjs';
import { startPolling } from './sources.mjs';
import { planLayout } from './layout.mjs';
import { drawFrame, cardHeight, graphRows } from './view.mjs';
import { usageSeries, readLimits, limitsLine } from './usage.mjs';
import { demoChats, demoTick, tradeChats, labChat, labKey, demoLimits } from './demo.mjs';
import { TRADES } from './trades.mjs';
import { parseKeys } from './input.mjs';
import { jumpTo } from './jump.mjs';
import { hooksTip } from './start.mjs';
import { checkForUpdate, installKind, updateNotice } from './update.mjs';
import { fileURLToPath } from 'node:url';
import { Leavers, reselect } from './leavers.mjs';

const FRAME_MS = { fast: 1000 / 24, work: 1000 / 12, still: 200 };
const HOOKS_TIP = hooksTip(path.dirname(fileURLToPath(import.meta.url)));

// the hooks write events.jsonl; until it exists, a tip at the bottom says how to set them up
let hooksChecked = 0, hooksFound = false;
function hooksSeen() {
  const now = Date.now();
  if (!hooksFound && now - hooksChecked > 5000) { hooksChecked = now; hooksFound = fs.existsSync(path.join(HOME_DIR, 'events.jsonl')); }
  return hooksFound;
}
const WHEEL_EVERY = 180;

export function run(argv) {
  const mode = argv.includes('--lab') ? 'lab' : argv.includes('--trades') ? 'trades' : argv.includes('--demo') ? 'demo' : 'live';
  ensureHome();
  const out = process.stdout;

  // terminal safety first: whatever happens, give the terminal back
  let restored = false;
  const restore = () => { if (restored) return; restored = true; try { fs.writeSync(1, '\x1b[?1000l\x1b[?1006l\x1b[0m\x1b[2J\x1b[?25h\x1b[?1049l'); } catch {} };
  const quit = () => { restore(); process.exit(0); };
  process.on('exit', restore);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, quit);
  // a closed tab can surface as a read or write error before the hangup signal arrives
  process.stdin.on('error', quit);
  out.on('error', quit);
  process.on('uncaughtException', (e) => {
    restore();
    try { fs.appendFileSync(path.join(HOME_DIR, 'crash.log'), `${new Date().toISOString()} ${(e && e.stack) || e}\n`); } catch {}
    console.error('tinyagents crashed:', e && e.message, '(details in ~/.tinyagents/crash.log)');
    process.exit(1);
  });

  let store = null, fixed = null;
  if (mode === 'lab') fixed = [labChat()];
  else if (mode === 'trades') fixed = tradeChats();
  else if (mode === 'demo') fixed = demoChats(argv.includes('--many'));
  else {
    let legacyTrades = {};
    try { legacyTrades = JSON.parse(fs.readFileSync(path.join(HOME_DIR, 'legacy-trades.json'), 'utf8')); } catch {}
    store = new ChatStore({ tradesFile: path.join(HOME_DIR, 'trades.json'), legacyTrades });
    startPolling(store);
  }
  const leavers = new Leavers();
  let shown = [];
  const sorted = () => (fixed || store.list()).slice().sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
  const chats = () => shown;

  const scr = new Screen();
  const size = () => scr.resize(out.columns || 140, out.rows || 45);
  size();
  out.on('resize', size);
  out.write('\x1b[?1049h\x1b[?25l\x1b[?1000h\x1b[?1006h\x1b[2J');

  const ui = { selected: -1, scrollRow: 0, zoom: 'auto', mode, graphs: true };
  let limits = null, limitsAt = 0;
  // once a day, ask npm whether there's a newer version; the header says so if there is.
  // The window stays open for days, so look every hour (the answer is kept for a day).
  if (mode === 'live') {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    let current = '';
    try { current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version; } catch {}
    const check = () => checkForUpdate({ dir: HOME_DIR, current }).then((v) => { if (v) ui.update = updateNotice(v, installKind(root)); }, () => {});
    if (current) { check(); setInterval(check, 3_600_000).unref(); }
  }
  let L = null, lastWheel = 0;

  // open the selected chat in its own terminal tab; the result shows in the header
  const say = (text, ok) => { ui.toast = { text, ok, until: Date.now() + 3000 }; };
  const openChat = (i) => {
    const c = chats()[i];
    if (!c || c.view(Date.now()).state === 'leaving') return;
    if (mode !== 'live') return say("demo chats can't be opened", false);
    say('opening ' + (c.name || 'chat') + '…', true);
    jumpTo(c).then((r) => say(r.text, r.ok), () => say("couldn't switch to its tab", false));
  };

  const onKey = (k) => {
    const n = chats().length, perRow = L ? L.perRow : 1;
    if (mode === 'lab' && k !== '\x03' && labKey(fixed[0], k)) return;
    if (k === 'q' || k === '\x03' || (mode === 'lab' && k === 'Q')) return quit();
    if (k === '+' || k === '=') ui.zoom = 'big';
    else if (k === '-' || k === '_') ui.zoom = 'small';
    else if (k === '0') ui.zoom = 'auto';
    else if (k === 'g' && (mode === 'live' || mode === 'demo')) ui.graphs = !ui.graphs;
    else if (mode === 'trades' || mode === 'lab') return;
    else if (k === '\x1b') ui.selected = -1;
    else if ((k === '\r' || k === '\n' || k === 'o') && ui.selected >= 0) return openChat(ui.selected);
    else if (k === '\x1b[C' || k === '\t') ui.selected = n ? (ui.selected + 1) % n : -1;
    else if (k === '\x1b[D') ui.selected = n ? (ui.selected <= 0 ? n - 1 : ui.selected - 1) : -1;
    else if (k === '\x1b[B') ui.selected = n ? Math.min(n - 1, Math.max(0, ui.selected) + perRow) : -1;
    else if (k === '\x1b[A') ui.selected = n ? Math.max(0, ui.selected - perRow) : -1;
    const m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/.exec(k);
    if (!m || m[4] !== 'M') return;
    const btn = +m[1], cx = +m[2] - 1, cy = +m[3] - 1;
    if (btn === 64 || btn === 65) {
      // a trackpad swipe sends dozens of these: move one row at most every 180 ms
      if (Date.now() - lastWheel < WHEEL_EVERY) return;
      lastWheel = Date.now(); ui.selected = -1;
      ui.scrollRow = Math.max(0, Math.min(L ? L.maxScroll : 0, ui.scrollRow + (btn === 65 ? 1 : -1)));
      return;
    }
    if (btn !== 0 || !L) return;
    const mm = L.minimap;
    if (mm && cx >= mm.col && cx < mm.col + mm.perRow * 3 && cy >= mm.row) {
      const i = (cy - mm.row) * mm.perRow + Math.floor((cx - mm.col) / 3);
      if (i < n) { ui.selected = i; return; }
    }
    const hit = L.slots.find((s) => cx >= s.col && cx < s.col + s.w && cy >= s.row && cy < s.row + s.h);
    if (hit && hit.i === ui.selected) return openChat(hit.i);
    const poked = hit && chats()[hit.i];
    if (poked && poked.anim) poked.anim.poke(Date.now()); // a resting character jumps when clicked
    ui.selected = hit ? hit.i : -1;
  };
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', (b) => { for (const k of parseKeys(b.toString())) onKey(k); nudge(); });
  }

  const t0 = performance.now();
  let timer = null;
  const frame = () => {
    lastFrame = performance.now();
    const t = (lastFrame - t0) / 1000, now = Date.now();
    if (mode === 'demo') demoTick(fixed, now);
    const list = mode === 'live' ? leavers.apply(sorted(), now) : sorted();
    ui.selected = reselect(shown, list, ui.selected);
    shown = list;
    const slots = list.map((c) => {
      const active = [...c.helpers.values()].some((h) => h.active || (h.leaving && now - h.leaving < 1800));
      return { helpers: mode !== 'trades' && active };
    });
    const sel = mode === 'trades' ? -1 : ui.selected;
    const footer = mode === 'lab' ? labFooter(list[0]) : mode === 'live' && !hooksSeen() ? [HOOKS_TIP] : null;
    // the graphs under the header: tokens written in the last 3 hours, and the plan's limits
    let graph = null;
    if (ui.graphs && (mode === 'live' || mode === 'demo')) {
      const series = usageSeries(store ? store.usageHists() : list.map((c) => c.totals.hist), now, 36);
      if (store && now - limitsAt > 5000) { limitsAt = now; limits = readLimits(HOME_DIR, now); }
      graph = { series, total: series.reduce((a, v) => a + v, 0), limits: limitsLine(store ? limits : demoLimits(now), now) };
    }
    L = planLayout({
      top: 2 + graphRows(graph),
      cols: scr.cols, rows: scr.rows - (footer && mode !== 'lab' ? footer.length : 0), slots, selected: sel, scrollRow: ui.scrollRow, zoom: ui.zoom,
      cardHeight: sel >= 0 ? (gridW) => cardHeight(list[sel], now, scr.cols, gridW) : null,
    });
    ui.scrollRow = L.scrollRow;
    drawFrame(scr, L, list, { ...ui, selected: sel, footer, graph, problem: store && store.problem }, now, t);
    out.write('\x1b[?2026h' + scr.render() + '\x1b[?2026l');
    // only as many frames as the motion on screen needs
    timer = setTimeout(frame, FRAME_MS[scr.motion] || FRAME_MS.still);
  };
  // input redraws at once, but no more than one frame per fastest interval (a trackpad
  // swipe sends a hundred events a second)
  let lastFrame = 0;
  function nudge() { clearTimeout(timer); timer = setTimeout(frame, Math.max(0, lastFrame + FRAME_MS.fast - performance.now())); }
  frame();
}

function labFooter(c) {
  const f = c.anim && c.anim.last;
  return [
    `now: ${c.state} · ${f && f.clip ? 'playing ' + f.clip : 'settled'}${f && f.beat ? ' · beat: ' + f.beat.name : ''} · trade: ${TRADES[c.trade].name}`,
    'w working · q quiet · d done · i idle · s asleep · n needs you · e error · x stale',
    'h helper · f finish it · a arrive · l leave · p poke · r rare · m million · c hat · [ ] pace · 1 long run · 2 tired',
    't / T trade · + − zoom · Q quit',
  ];
}
