// Made-up chats for --demo (one in every state) and --trades (all twelve trades).
import { newTotals, BUCKET_MS } from './transcript.mjs';
import { TRADES } from './trades.mjs';
import { COMPACT_AT } from './view.mjs';

const MIN = 60_000;
const ACTIONS = ['running pnpm test', 'editing crawler.ts', 'reading package.json', 'searching the web', 'briefing a helper: review the diff', 'using Chrome', 'writing render.mjs', 'searching files'];
const SPEC = [
  // name, state, minutes in state, written, memory, helpers [desc, minutes], done, trade, question
  ['Build the price comparison crawler', 'working', 4, 1_620_000, 0.62, [['Fetch product feeds', 2], ['Review diff', 0.7]], 5, 5],
  ['Try animation styles for the intro video', 'working', 12, 302_000, 0.45, [['Storyboard frames', 6]], 7, 1],
  ['Fix the flaky checkout test', 'needs', 3, 68_000, 0.2, [], 0, 7, 'ok to delete the old test snapshots?'],
  ['Portfolio site redesign', 'done', 1, 853_000, 0.8, [], 2, 3],
  ['Draft the launch blog post', 'quiet', 6, 329_000, 0.92, [['Find examples', 5]], 1, 9],
  ['Speed up image loading', 'idle', 6, 412_000, 0.35, [], 4, 2],
  ['Weekly newsletter batch', 'stopped', 2, 96_000, 0.3, [], 0, 10, 'rate limited by the API'],
  ['Plan the docs site', 'asleep', 130, 57_000, 0.1, [], 0, 11],
  ['Nightly data import (background)', 'stale', 2 * 24 * 60, 0, 0.7, [], 0, 6, 'retry the failed import?'],
];
const CWDS = ['~/price-crawler', '~/intro-video', '~/shop', '~/portfolio', '~/blog', '~/gallery', '~/newsletter', '~', '~'];

export function demoChats(many = false) {
  const now = Date.now(), out = [];
  const reps = many ? 3 : 1;
  for (let rep = 0; rep < reps; rep++) SPEC.forEach(([name, state, mins, written, mem, helpers, done, trade, question = ''], i) => {
    const t = newTotals();
    Object.assign(t, {
      out: written, ctx: mem * COMPACT_AT, turns: 12 + i * 9, model: 'claude-opus-5-5', compactions: i % 3,
      branch: ['main', 'main', 'feat/usage', 'main', 'main', 'perf', 'main', 'HEAD', 'main'][i],
      recap: ['You\'re building a crawler that compares prices across shops. Next, rate-limit the API calls.', 'You\'re comparing animation styles for the intro video. Next, pick between paper cut-out and line art.', 'You\'re checking why the checkout test fails on CI.', '', 'You\'re drafting the launch post. Next, tighten the intro.', '', '', '', ''][i],
      actions: ACTIONS.slice(i % 5, (i % 5) + 4).map((text, k) => ({ t: now - (4 - k) * 50_000, text })),
      lastAct: state === 'quiet' ? now - mins * MIN : now,
    });
    t.turnMs = t.turns * (40_000 + i * 15_000);
    // three hours of made-up history for the usage graph: a few busy stretches
    const last = Math.floor(now / BUCKET_MS);
    for (let k = 0; k < 36; k++) {
      const busy = Math.sin((k + i * 4) / 5.5) > 0.1, r = Math.abs(Math.sin(k * 12.9898 + i * 78.233) * 43758.5453) % 1;
      if (busy && r > 0.25) t.hist.set(last - 35 + k, Math.round(r * r * (3000 + i * 900)));
    }
    const c = {
      key: `demo-${rep}-${i}`, name: rep ? `${name} ${rep + 1}` : name, trade: (trade + rep * 5) % TRADES.length, seed: i * 1.7 + rep * 0.9 + 0.3,
      totals: t, helpers: new Map(), done, startedAt: now - (400 - i * 20 - rep * 200) * MIN, cwd: CWDS[i],
      state, since: now - mins * MIN, question,
    };
    helpers.forEach(([desc, m], k) => c.helpers.set('h' + k, { id: 'h' + k, desc, out: 4000 + k * 9000, born: now - m * MIN, active: true, leaving: 0, actions: [] }));
    c.view = () => ({ state: c.state, since: c.since, question: c.question, note: '' });
    out.push(c);
  });
  return out;
}

// A little life for the demo: tokens tick up, actions change, helpers come and go.
// Made-up writing: each demo chat has its own pace (8 to 58 tokens a second), written in
// chunks, by the clock rather than per frame, so the frame rate doesn't change it.
export function demoTick(chats, now = Date.now()) {
  for (const c of chats) {
    if (c.state !== 'working') continue;
    const dt = Math.min(1, Math.max(0, (now - (c.tickAt ?? now)) / 1000)); c.tickAt = now;
    const hx = Math.sin(c.seed * 127.1 + 311.7) * 43758.5453, pace = 8 + (hx - Math.floor(hx)) * 50;
    c.owed = (c.owed || 0) + pace * dt;
    if (c.owed >= 150) {
      const n = Math.floor(c.owed), b = Math.floor(now / BUCKET_MS); c.owed -= n;
      c.totals.out += n; c.totals.hist.set(b, (c.totals.hist.get(b) || 0) + n);
      c.totals.ctx = Math.min(COMPACT_AT, c.totals.ctx + n / 4);
    }
    const chance = (perSecond) => Math.random() < perSecond * dt;
    if (chance(0.15)) { c.totals.actions.push({ t: now, text: ACTIONS[Math.floor(Math.random() * ACTIONS.length)] }); if (c.totals.actions.length > 8) c.totals.actions.shift(); }
    const active = [...c.helpers.values()].filter((h) => h.active);
    if (active.length < 3 && chance(0.036)) { const id = 'h' + now; c.helpers.set(id, { id, desc: ['Review diff', 'Research fonts', 'Fetch product feeds'][Math.floor(Math.random() * 3)], out: 0, born: now, active: true, leaving: 0, actions: [] }); }
    for (const h of active) { h.out += chance(0.6) ? 300 : 0; if (now - h.born > 40_000 && chance(0.024)) { h.active = false; h.leaving = now; c.done++; } }
  }
}

export function tradeChats() {
  return TRADES.map((tr, i) => {
    const c = { key: 'trade-' + i, name: tr.name, trade: i, seed: i * 0.37, totals: newTotals(), helpers: new Map(), done: 0, startedAt: i, cwd: '' };
    c.view = (now) => ({ state: 'working', since: now, question: '', note: '' });
    return c;
  });
}

// The animation lab: one character whose state you switch by hand.
export const LAB_KEYS = { w: 'working', q: 'quiet', d: 'done', i: 'idle', s: 'asleep', n: 'needs', e: 'stopped', x: 'stale' };
export function labChat() {
  const now = Date.now(), t = newTotals();
  Object.assign(t, { out: 420_000, ctx: 0.4 * COMPACT_AT, recap: "You're trying out animations. Next, judge the transitions.",
    actions: [{ t: now - 9000, text: 'reading anim.mjs' }, { t: now - 4000, text: 'editing view.mjs' }], lastAct: now });
  const c = { key: 'lab', name: 'Animation lab', trade: 0, seed: 1.3, totals: t, helpers: new Map(), done: 0, startedAt: now - 30 * MIN, cwd: '',
    state: 'idle', since: now, question: 'ok to push the branch?' };
  c.view = () => ({ state: c.state, since: c.since, question: c.question, note: '' });
  return c;
}
export function labKey(c, k, now = Date.now()) {
  if (LAB_KEYS[k]) { if (c.state !== LAB_KEYS[k]) { c.state = LAB_KEYS[k]; c.since = now; } return true; }
  if (k === 't') { c.trade = (c.trade + 1) % TRADES.length; return true; }
  if (k === 'T') { c.trade = (c.trade + TRADES.length - 1) % TRADES.length; return true; }
  if (k === 'h') { const id = 'h' + now; c.helpers.set(id, { id, desc: 'helper ' + (c.helpers.size + 1), out: 0, born: now, active: true, leaving: 0, actions: [] }); return true; }
  if (k === 'f') { const h = [...c.helpers.values()].find((x) => x.active); if (h) { h.active = false; h.leaving = now; c.done++; } return true; }
  const lab = (c.lab ||= {});
  if (k === 'l') { c.state = 'leaving'; c.since = now; return true; }
  if (k === 'a') { c.anim = null; c.arrivedAt = now; c.state = 'idle'; c.since = now; return true; }
  if (k === 'r') { if (c.anim) c.anim.forceRare = true; return true; }
  if (k === 'p') { if (c.anim) c.anim.poke(now); return true; }
  if (k === '[' || k === ']') { lab.tempo = Math.max(0.6, Math.min(1.8, (lab.tempo ?? 1) + (k === ']' ? 0.4 : -0.4))); return true; }
  if (k === '1') { lab.longRun = !lab.longRun; return true; }
  if (k === '2') { lab.tired = !lab.tired; return true; }
  if (k === 'm') { c.totals.out = (Math.floor(c.totals.out / 1e6) + 1) * 1e6 + 1; c.fireworkAt = now; return true; }
  if (k === 'c') { const order = [undefined, 'santa', 'party', 'witch', 'nightcap', null]; c.hat = order[(order.indexOf(c.hat) + 1) % order.length]; return true; }
  return false;
}

// made-up plan limits for the demo
export const demoLimits = (now) => ({ five_hour: { used: 48, resetsAt: now + 130 * 60_000 }, seven_day: { used: 21, resetsAt: now + 3 * 86_400_000 } });
