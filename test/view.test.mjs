import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryFraction, tok, ago } from '../src/view.mjs';

test('memory is measured against the chat\'s own compaction point', () => {
  assert.equal(memoryFraction({ ctx: 170000, compactAt: 340000 }), 0.5);
  assert.equal(memoryFraction({ ctx: 180000, compactAt: 0 }), 0.5);
});

test('a chat past an old compaction point on a large-context model uses the large window', () => {
  assert.equal(memoryFraction({ ctx: 910000, compactAt: 284266 }), 0.91);
});

test('memory never reads above full', () => {
  assert.equal(memoryFraction({ ctx: 1200000, compactAt: 340000 }), 1);
});

test('numbers read short', () => {
  assert.equal(tok(950), '950');
  assert.equal(tok(1600000), '1.6M');
  assert.equal(ago(4 * 60_000), '4m');
});

import { drawFrame } from '../src/view.mjs';
import { Screen } from '../src/screen.mjs';
import { planLayout } from '../src/layout.mjs';
import { demoChats } from '../src/demo.mjs';

function frame(ui, now = Date.now()) {
  const scr = new Screen(); scr.resize(146, 47);
  const list = demoChats(false).slice(0, 3);
  const slots = list.map(() => ({ helperLine: false, helpers: false }));
  const L = planLayout({ cols: 146, rows: 47, slots, cardHeight: null, selected: -1, scrollRow: 0, zoom: 'auto' });
  scr.setScale(L.sx, L.sy);
  drawFrame(scr, L, list, { scrollRow: 0, zoom: 'auto', mode: 'demo', ...ui }, now, 0);
  return scr.tx.slice(0, 146).map((c) => (c ? c[0] : ' ')).join('');
}

test('the header hint offers enter to open once a chat is selected', () => {
  assert.match(frame({ selected: -1 }), /select/);
  assert.doesNotMatch(frame({ selected: -1 }), /enter open/);
  assert.match(frame({ selected: 1 }), /enter open/);
});

test('the header shows the open result until the message expires', () => {
  const now = 1_000_000;
  assert.match(frame({ selected: 1, toast: { text: "can't open: its tab is not in cmux", until: now + 3000 } }, now), /its tab is not in cmux/);
  assert.doesNotMatch(frame({ selected: 1, toast: { text: 'old news', until: now - 1 } }, now), /old news/);
});

function header(cols, n = 9) {
  const scr = new Screen(); scr.resize(cols, 55);
  const list = demoChats(false).slice(0, n);
  const slots = list.map(() => ({ helperLine: false, helpers: false }));
  const L = planLayout({ cols, rows: 55, slots, cardHeight: null, selected: -1, scrollRow: 0, zoom: 'auto' });
  scr.setScale(L.sx, L.sy);
  drawFrame(scr, L, list, { selected: -1, scrollRow: 0, zoom: 'auto', mode: 'demo' }, Date.now(), 0);
  return scr.tx.slice(0, cols).map((c) => (c ? c[0] : ' ')).join('').trimEnd();
}

test('a narrow header drops whole parts, never cutting one, and keeps "needs you"', () => {
  for (const cols of [40, 50, 60]) {
    const h = header(cols);
    assert.ok(h.length <= cols - 1, `fits at ${cols}: "${h}"`);
    assert.match(h, /needs you/, `needs you at ${cols}`);
    assert.match(h, /(chats?|working|you|written|quit)$/, `ends on a whole part at ${cols}: "${h}"`);
  }
  assert.match(header(146), /written/);
});

import { info, cardLines, nextStep } from '../src/view.mjs';

// a minimal chat in a given state
function chat(state, { totals = {}, view = {}, ...o } = {}) {
  const now = 10_000_000;
  const c = {
    name: 'Price crawler', trade: 0, seed: 1, done: 6, startedAt: now - 6 * 3600e3, helpers: new Map(),
    totals: { out: 1_600_000, ctx: 100_000, compactAt: 0, compactions: 0, turns: 12, turnMs: 480e3, recap: "You're building the crawler. Next, rate-limit the API calls.",
      actions: [{ t: now - 5000, text: 'searching the web' }, { t: now - 2000, text: 'writing render.mjs' }, { t: now - 1000, text: 'briefing a helper: review the diff' }], ...totals },
    ...o,
  };
  const v = { state, since: now - 4 * 60e3, ...view };
  c.view = () => v;
  return { c, v, now };
}

test('the state line reads as a phrase with its time', () => {
  const phrase = (st) => { const { c, v, now } = chat(st); return info(c, v, now).stateText; };
  assert.equal(phrase('working'), 'working for 4m');
  assert.equal(phrase('needs'), 'needs you for 4m');
  assert.equal(phrase('done'), 'done 4m ago');
  assert.equal(phrase('idle'), 'idle for 4m');
  assert.equal(phrase('asleep'), 'asleep for 4m');
});

test('memory shows at a glance only when nearly full', () => {
  let { c, v, now } = chat('working');
  assert.equal(info(c, v, now).memory, '');
  ({ c, v, now } = chat('working', { totals: { ctx: 330_000 } }));
  assert.equal(info(c, v, now).memory, 'memory 92%');
});

test('the third line: doing when working, the question when it needs you, the next step when done, nothing asleep', () => {
  let { c, v, now } = chat('working');
  assert.equal(info(c, v, now).doing, 'briefing a helper: review the diff');
  ({ c, v, now } = chat('needs', { view: { question: 'ok to push?' } }));
  assert.equal(info(c, v, now).doing, 'ok to push?');
  ({ c, v, now } = chat('done'));
  assert.equal(info(c, v, now).doing, 'next: rate-limit the API calls');
  ({ c, v, now } = chat('idle', { totals: { recap: '' } }));
  assert.equal(info(c, v, now).doing, 'last: briefing a helper: review the diff');
  ({ c, v, now } = chat('asleep'));
  assert.equal(info(c, v, now).doing, '');
});

test('nextStep pulls the next step out of a recap', () => {
  assert.equal(nextStep("You're comparing styles. Next, pick between paper and line art."), 'pick between paper and line art');
  assert.equal(nextStep('Next: ship it'), 'ship it');
  assert.equal(nextStep("You're checking numbers."), '');
  assert.equal(nextStep(''), '');
});

test('the card speaks in plain lines: recap, now, before, helpers, so far', () => {
  const { c, v, now } = chat('working');
  c.helpers.set('a', { active: true, desc: 'Fetch product feeds', born: now - 120e3, out: 6400 });
  const lines = cardLines(c, v, 70, now);
  const labels = lines.map((l) => l[0]).filter(Boolean);
  assert.deepEqual(labels, ['now', 'before', 'helpers', 'so far']);
  const text = (lab) => lines.find((l) => l[0] === lab)[1];
  assert.match(lines[0][1], /^You're building the crawler/);
  assert.equal(text('now'), 'briefing a helper: review the diff');
  assert.equal(text('before'), 'writing render.mjs · searching the web');
  assert.equal(text('helpers'), 'Fetch product feeds (2m) · 6 done');
  assert.equal(text('so far'), 'running 6h · 1.6M tokens · memory 28% full');
  assert.ok(!lines.some((l) => /turns|compaction|opus/.test(l[1])), 'no trivia');
});

test('a chat that is not working shows its last action with when, not "now"', () => {
  const { c, v, now } = chat('done');
  const labels = cardLines(c, v, 70, now).map((l) => l[0]);
  assert.ok(labels.includes('last'));
  assert.ok(!labels.includes('now'));
});

test('a finished helper stays on screen 2.2 s to wave and walk off', () => {
  const { c, v, now } = chat('working');
  c.helpers.set('a', { active: false, desc: 'x', born: now - 60e3, leaving: now - 2000 });
  c.helpers.set('b', { active: false, desc: 'y', born: now - 60e3, leaving: now - 2500 });
  assert.deepEqual(info(c, v, now).hs.map((h) => h.desc), ['x']);
});

test('the header is branded tinyagents, not claude', () => {
  const h = header(146);
  assert.match(h, /^\s*tinyagents\b/);
  assert.doesNotMatch(h, /\bclaude\b/);
});

test('an unknown start time shows the state alone, never "for 20806d"', () => {
  const { c, v, now } = chat('needs', { view: { since: 0 } });
  assert.equal(info(c, v, now).stateText, 'needs you');
});

import { graphRows } from '../src/view.mjs';

function rowsWith(ui, cols = 60) {
  const scr = new Screen(); scr.resize(cols, 55);
  const list = demoChats(false).slice(0, 3);
  const slots = list.map(() => ({ helpers: false }));
  const L = planLayout({ cols, rows: 55, slots, cardHeight: null, selected: -1, top: 1 + graphRows(ui.graph) + 1 });
  scr.setScale(L.sx, L.sy);
  drawFrame(scr, L, list, { selected: -1, scrollRow: 0, zoom: 'auto', mode: 'demo', ...ui }, Date.now(), 0);
  const row = (r) => scr.tx.slice(r * cols, (r + 1) * cols).map((c) => (c ? c[0] : ' ')).join('').trimEnd();
  return { L, row };
}

test('the usage graph sits under the header: bars, then the total and its window', () => {
  const series = Array.from({ length: 36 }, (_, i) => (i % 6) * 1000);
  const { L, row } = rowsWith({ graph: { series, total: 1_200_000, limits: [] } });
  assert.equal(graphRows({ series, limits: [] }), 2);
  assert.match(row(1) + row(2), /[▁▂▃▄▅▆▇█]/);
  assert.match(row(2), /1\.2M written in 3h/);
  assert.ok(L.slots[0].row >= 4, 'characters start below the graph');
});

test('the limits line shows each window with a bar, its percentage and when it resets', () => {
  const g = { series: new Array(36).fill(0), total: 0, limits: [{ label: '5h', pct: 48, resets: '2h 10m' }, { label: 'week', pct: 21, resets: '3d' }] };
  assert.equal(graphRows(g), 3);
  const { row } = rowsWith({ graph: g }, 80);
  assert.match(row(3), /5h ▰+▱+ 48% · 2h 10m/);
  assert.match(row(3), /week ▰+▱+ 21% · 3d/);
});

test('no graph (hidden with g, or the trades view) keeps the old layout', () => {
  assert.equal(graphRows(null), 0);
  const { L } = rowsWith({ graph: null });
  assert.equal(L.slots[0].row, planLayout({ cols: 60, rows: 55, slots: [{}, {}, {}], selected: -1 }).slots[0].row);
});

test('the usage label always fits whole, at any width', () => {
  const series = Array.from({ length: 36 }, (_, i) => 1000 + i * 37);
  for (const cols of [40, 50, 56, 60, 70, 146]) {
    const { row } = rowsWith({ graph: { series, total: null, limits: [] } }, cols);
    assert.match(row(2), /written in (\d+h( \d+m)?|\d+m)$/, `at ${cols}: "${row(2)}"`);
    assert.ok(row(2).length <= cols - 1, `fits at ${cols}`);
  }
});

test('an update notice takes the top right; a passing message still wins for its few seconds', () => {
  const now = 1_000_000, update = '0.1.3 available · run tinyagents update';
  assert.match(frame({ selected: -1, update }, now), /0\.1\.3 available · run tinyagents update/);
  assert.doesNotMatch(frame({ selected: -1, update }, now), /q quit/);
  const f = frame({ selected: 1, update, toast: { text: 'opened Fix the test', ok: true, until: now + 3000 } }, now);
  assert.match(f, /opened Fix the test/);
  assert.doesNotMatch(f, /0\.1\.3/);
});

import { cardHeight as cardH } from '../src/view.mjs';

test('a very narrow window with a chat selected does not crash', () => {
  const list = demoChats(false).slice(0, 2), now = Date.now();
  for (const cols of [1, 2, 3, 4, 5, 6, 8]) for (const rows of [3, 60, 200]) {
    const scr = new Screen(); scr.resize(cols, rows);
    const L = planLayout({ cols, rows, slots: list.map(() => ({})), selected: 0, cardHeight: (w) => cardH(list[0], now, cols, w) });
    scr.setScale(L.sx, L.sy);
    assert.doesNotThrow(() => drawFrame(scr, L, list, { selected: 0, scrollRow: 0, zoom: 'auto', mode: 'demo' }, now, 0), `${cols}x${rows}`);
    assert.doesNotThrow(() => scr.render());
  }
});

import { T as TT } from '../src/screen.mjs';

test('in compact pixels the floor starts a new cell, so feet and floor never share one', () => {
  const list = demoChats(false).slice(0, 3), now = Date.now();
  const scr = new Screen(); scr.resize(60, 55);
  const L = planLayout({ cols: 60, rows: 55, slots: list.map(() => ({})), selected: -1 });
  assert.equal(L.scale, 'small');
  scr.setScale(L.sx, L.sy);
  drawFrame(scr, L, list, { selected: -1, scrollRow: 0, zoom: 'auto', mode: 'demo' }, now, 0);
  const g = TT.ground.join(','), rows = new Set();
  for (let i = 0; i < scr.px.length; i++) if (scr.px[i] && scr.px[i].join(',') === g) rows.add(Math.floor(i / scr.W));
  assert.ok(rows.size, 'found the floors');
  for (const r of rows) assert.equal(r % 3, 0, `floor at pixel row ${r} shares a cell with the feet`);
});

import { cardTitle } from '../src/view.mjs';

test('on a narrow card long details wrap onto a second line instead of being cut', () => {
  const long = 'briefing a helper: build the trees film in the documentary style';
  const { c, v, now } = chat('working', { totals: { actions: [{ t: 1, text: long }] } });
  const lines = cardLines(c, v, 40, now);
  const i = lines.findIndex((l) => l[0] === 'now');
  const joined = lines[i][1] + ' ' + lines[i + 1][1];
  assert.equal(lines[i + 1][0], '', 'the second line has no label');
  assert.match(joined, /build the trees film/);
  for (const l of lines) assert.ok([...l[1]].length <= 40 - (l[0] || l[3] ? 9 : 0), `"${l[1]}" fits`);
});

test('on a narrow card the recap can run to five lines', () => {
  const recap = "We're testing a semi-realistic 3D documentary style for your fact-reel channel, and the 20-second trees video is the first test. Next, compare it with the paper style.";
  const { c, v, now } = chat('idle', { totals: { recap } });
  const r = cardLines(c, v, 40, now).filter((l) => !l[0] && !l[3] && l[1]);
  assert.ok(r.length >= 4 && r.length <= 5, `${r.length} recap lines`);
});

test('the card title shows the whole name first, and drops a folder or branch that says nothing', () => {
  assert.equal(cardTitle('Vertical fun-fact reel animation styles', '/Users/x', 'HEAD', 60, '/Users/x').where, '');
  assert.equal(cardTitle('Vertical fun-fact reel animation styles', '/Users/x', 'HEAD', 60, '/Users/x').name, 'Vertical fun-fact reel animation styles');
  const t = cardTitle('Price crawler', '/Users/x/code/crawler', 'main', 60, '/Users/x');
  assert.equal(t.where, '~/code/crawler · main');
  const tight = cardTitle('Vertical fun-fact reel animation styles', '/Users/x/code/crawler', 'main', 44, '/Users/x');
  assert.equal(tight.where, '', 'no room for the folder: the name wins');
});

import { C as CC } from '../src/screen.mjs';

test('in compact pixels both eyes come out the same width', () => {
  const list = demoChats(false).slice(0, 3), now = Date.now();
  const scr = new Screen(); scr.resize(60, 55);
  const L = planLayout({ cols: 60, rows: 55, slots: list.map(() => ({})), selected: -1 });
  scr.setScale(L.sx, L.sy);
  drawFrame(scr, L, list, { selected: -1, scrollRow: 0, zoom: 'auto', mode: 'demo' }, now, 0);
  const k = CC.k.join(','); let rowsChecked = 0;
  for (let y = 0; y < scr.H; y++) {
    const runs = []; let n = 0;
    for (let x = 0; x <= scr.W; x++) {
      const p = x < scr.W && scr.px[y * scr.W + x];
      if (p && p.join(',') === k) n++; else if (n) { runs.push(n); n = 0; }
    }
    if (runs.length >= 2) { rowsChecked++; assert.ok(runs.every((r) => r === runs[0]), `eye widths ${runs} on pixel row ${y}`); }
  }
  assert.ok(rowsChecked > 0, 'found the eyes');
});

import { tempoFor, trackPace, millionsCrossed } from '../src/view.mjs';

test('tempo follows how fast a chat writes: slow when thinking, up to nearly twice as fast', () => {
  assert.equal(tempoFor(0), 0.6);
  assert.ok(tempoFor(20) > 0.9 && tempoFor(20) < 1.3);
  assert.equal(tempoFor(10_000), 1.8);
});

test('the pace is measured over the last half minute of writing', () => {
  const c = { totals: { out: 1000 } };
  trackPace(c, 0);
  c.totals.out = 1000 + 30 * 40; // 40 tokens a second for 30 s
  for (let t = 2000; t <= 30_000; t += 2000) trackPace(c, t);
  assert.ok(Math.abs(c.pace.rate - 40) < 12, `rate ${c.pace.rate}`);
  for (let t = 32_000; t <= 120_000; t += 2000) trackPace(c, t);
  assert.ok(c.pace.rate < 5, 'falls back once it stops writing');
});

test('a firework for every million written, but none for millions passed before we started watching', () => {
  const c = { totals: { out: 2_500_000 } };
  assert.equal(millionsCrossed(c), false, 'first look: just remembers');
  c.totals.out = 2_960_000; assert.equal(millionsCrossed(c), false);
  c.totals.out = 3_000_100; assert.equal(millionsCrossed(c), true);
  assert.equal(millionsCrossed(c), false, 'once per million');
});

import { labChat, labKey } from '../src/demo.mjs';

test('the lab can trigger every new moment', () => {
  const c = labChat();
  c.anim = { forceRare: false, poke() { this.poked = true; } };
  labKey(c, 'l'); assert.equal(c.state, 'leaving');
  labKey(c, 'a'); assert.ok(c.arrivedAt > 0); assert.equal(c.anim, null); assert.equal(c.state, 'idle');
  c.anim = { forceRare: false, poke() { this.poked = true; } };
  labKey(c, 'r'); assert.equal(c.anim.forceRare, true);
  labKey(c, 'p'); assert.equal(c.anim.poked, true);
  labKey(c, ']'); labKey(c, ']'); assert.ok(c.lab.tempo > 1.5);
  labKey(c, '['); labKey(c, '['); labKey(c, '['); labKey(c, '['); assert.ok(c.lab.tempo <= 0.6);
  labKey(c, '1'); assert.equal(c.lab.longRun, true);
  labKey(c, '2'); assert.equal(c.lab.tired, true);
  const before = Math.floor(c.totals.out / 1e6); labKey(c, 'm'); assert.equal(Math.floor(c.totals.out / 1e6), before + 1);
  const hats = []; for (let i = 0; i < 6; i++) { labKey(c, 'c'); hats.push(c.hat); }
  assert.deepEqual(hats, ['santa', 'party', 'witch', 'nightcap', null, undefined]);
});

import { demoTick } from '../src/demo.mjs';

test('demo chats write at their own steady pace, however often they are ticked', () => {
  const run = (stepMs) => {
    const list = demoChats(false), w = list.filter((c) => c.state === 'working');
    const start = w.map((c) => c.totals.out);
    for (let t = 0; t <= 60_000; t += stepMs) demoTick(list, 1_000_000 + t);
    return w.map((c, i) => (c.totals.out - start[i]) / 60);
  };
  const fast = run(42), slow = run(200);
  fast.forEach((r, i) => {
    assert.ok(r > 4 && r < 70, `rate ${r}`);
    assert.ok(Math.abs(r - slow[i]) < Math.max(6, r * 0.35), `${r} vs ${slow[i]}`);
  });
  assert.ok(Math.max(...fast) - Math.min(...fast) > 10, 'chats differ in pace');
});

// ── review fixes ──
import { Leavers } from '../src/leavers.mjs';
import { tradeChats } from '../src/demo.mjs';

test('reading a chat\'s history (a sudden jump) is not counted as writing: no rush of speed', () => {
  const c = { totals: { out: 0 } };
  trackPace(c, 0);
  c.totals.out = 3_400_000; // the transcript is read in one go
  trackPace(c, 2000);
  assert.equal(c.pace.rate, 0);
  c.totals.out += 2 * 30; trackPace(c, 4000);
  assert.ok(c.pace.rate > 10 && c.pace.rate < 50, `rate ${c.pace.rate}`);
});

test('no firework for millions loaded from history, only for millions written while watched', () => {
  const c = { totals: { out: 0 } };
  assert.equal(millionsCrossed(c), false);
  c.totals.out = 3_400_000; assert.equal(millionsCrossed(c), false, 'history loaded');
  c.totals.out = 3_999_900; c.totals.out = 3_999_990; assert.equal(millionsCrossed(c), false);
  c.totals.out = 4_000_100; assert.equal(millionsCrossed(c), true);
});

test('only chats that appear after startup walk in, however late they are first drawn', () => {
  const L = new Leavers(0);
  const a = { key: 'a', view: () => ({}) }, b = { key: 'b', view: () => ({}) };
  L.apply([a], 1000);
  assert.equal(a.arrivedAt, undefined, 'there at startup');
  L.apply([a, b], 9000);
  assert.equal(b.arrivedAt, 9000, 'opened later');
  L.apply([a, b], 60_000);
  assert.equal(b.arrivedAt, 9000, 'marked once');
});

function frameWith(list, { cols = 120, rows = 40, mode = 'demo', zoom = 'big', selected = -1, now = Date.now() } = {}) {
  const scr = new Screen(); scr.resize(cols, rows);
  const slots = list.map(() => ({ helperLine: false, helpers: false }));
  const L = planLayout({ cols, rows, slots, cardHeight: null, selected, scrollRow: 0, zoom, top: 2 });
  scr.setScale(L.sx, L.sy);
  drawFrame(scr, L, list, { selected, scrollRow: 0, zoom, mode }, now, 0);
  return { scr, L };
}

test('with a hat on, the "!" stays inside its own slot', () => {
  for (const zoom of ['big', 'small']) {
    const list = demoChats(false).slice(0, 6);
    list.forEach((c) => { c.hat = 'santa'; });
    const { scr, L } = frameWith(list, { zoom });
    const second = L.slots.find((s) => s.row > L.slots[0].row && list[s.i].view(Date.now()).state === 'needs')
      || L.slots.find((s) => list[s.i].view(Date.now()).state === 'needs');
    for (let r = 0; r < second.row; r++) for (let x = second.col; x < second.col + second.w; x++) {
      const cell = scr.tx[r * scr.cols + x];
      assert.ok(!cell || cell[0] !== '!', `${zoom}: "!" at row ${r}, slot starts at ${second.row}`);
    }
  }
});

test('the trades gallery and the lab work at each trade\'s own speed', () => {
  const list = tradeChats();
  for (let i = 0; i < 40; i++) frameWith(list, { mode: 'trades', now: 1_000_000 + i * 100 });
  const drawn = list.filter((c) => c.anim);
  assert.ok(drawn.length >= 4);
  for (const c of drawn) assert.ok(Math.abs(c.anim.tempo - 1) < 0.05, `tempo ${c.anim.tempo}`);
});

test('a chat that is leaving no longer counts in the header total', () => {
  const list = demoChats(false).slice(0, 3);
  const total = list.reduce((n, c) => n + c.totals.out, 0);
  const ghost = Object.create(list[0]); ghost.view = () => ({ ...list[0].view(Date.now()), state: 'leaving' });
  const { scr } = frameWith([ghost, list[1], list[2]], { cols: 160 });
  const h = scr.tx.slice(0, 160).map((c) => (c ? c[0] : ' ')).join('');
  assert.ok(!h.includes(tok(total) + ' written'), h);
});
