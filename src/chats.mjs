// The chats on screen. A chat follows its terminal (pid, or job id for background
// chats), so /clear keeps the same character, trade and running totals.
import fs from 'node:fs';
import path from 'node:path';
import { newTotals } from './transcript.mjs';
import { newHookState, applyEvent, fallbackState, viewState } from './state.mjs';
import { pickTrade } from './trades.mjs';

const STATUS = (s) => (s === 'busy' || s === 'running' || s === 'working' || s === 'shell' ? 'working'
  : /block|wait|need|input|permission/.test(String(s || '')) ? 'needs' : 'idle');

export const chatKey = (r) => (r.kind === 'background' || !r.pid ? 'job:' + r.id : 'pid:' + r.pid);

function newChat(key, seed) {
  const c = {
    key, name: key, kind: 'interactive', sessionId: '', cwd: '', startedAt: 0, trade: 0, seed,
    status: 'idle', statusSince: 0, blocked: false, blockedSince: 0, question: '',
    totals: newTotals(), hook: newHookState(), helpers: new Map(), done: 0,
    transcript: null, tail: null, scanned: false,
  };
  c.view = (now) => viewState({
    hook: c.hook,
    fallback: fallbackState({
      kind: c.kind, status: c.status, statusSince: c.statusSince, blocked: c.blocked, blockedSince: c.blockedSince,
      question: c.question, pendingTool: c.totals.pending?.tool, pendingSince: c.totals.pending?.t,
    }, now),
    lastAct: c.totals.lastAct,
  }, now);
  return c;
}

export class ChatStore {
  // legacyTrades: session id -> trade, from the spike, so characters keep their trade
  constructor({ tradesFile, legacyTrades = {} }) {
    this.tradesFile = tradesFile;
    this.legacy = legacyTrades;
    this.chats = new Map();
    this.bySession = new Map();
    this.pending = []; // events whose chat is not listed yet: retried on the next lists, then dropped
    try { this.trades = JSON.parse(fs.readFileSync(tradesFile, 'utf8')); } catch { this.trades = {}; }
  }

  get(key) { return this.chats.get(key); }
  list() { return [...this.chats.values()]; }

  assignTrade(c) {
    if (this.trades[c.key] != null) { c.trade = this.trades[c.key]; return; }
    const used = new Set(this.list().filter((o) => o !== c).map((o) => o.trade));
    const old = this.legacy[c.sessionId];
    c.trade = this.trades[c.key] = old != null && !used.has(old) ? old : pickTrade(c.key, used);
    try { fs.mkdirSync(path.dirname(this.tradesFile), { recursive: true }); fs.writeFileSync(this.tradesFile, JSON.stringify(this.trades, null, 1)); } catch {}
  }

  // rows: the output of `claude agents --json`, or null when that failed
  updateList(rows, now) {
    if (!Array.isArray(rows)) return;
    const live = new Set();
    for (const r of rows) {
      const key = chatKey(r);
      live.add(key);
      let c = this.chats.get(key);
      let fresh = false;
      if (!c) { c = newChat(key, this.chats.size * 1.7 + 0.3); this.chats.set(key, c); fresh = true; }
      if (c.sessionId && r.sessionId && r.sessionId !== c.sessionId) {
        // same terminal, new session: keep the character and its totals, start the session's details afresh
        c.hook = newHookState();
        Object.assign(c.totals, { recap: '', actions: [], pending: null, lastAct: 0, ctx: 0, compactAt: 0 });
        for (const h of c.helpers.values()) if (h.active) { h.active = false; h.leaving = now; h.tail = null; c.done++; }
        c.transcript = null; c.tail = null; c.scanned = false;
      }
      c.sessionId = r.sessionId || c.sessionId;
      c.name = r.name || c.name;
      c.kind = r.kind === 'background' ? 'background' : 'interactive';
      c.cwd = r.cwd || c.cwd;
      c.startedAt = r.startedAt || c.startedAt || now;
      c.pid = r.pid; c.jobId = r.id;
      if (fresh) this.assignTrade(c);
      const raw = r.state && !['running', 'idle', 'done', 'completed'].includes(r.state) ? r.state : r.status || r.state;
      const status = STATUS(raw);
      if (status !== c.status || !c.statusSince) c.statusSince = now;
      c.status = status;
      c.blocked = c.kind === 'background' && raw === 'blocked';
    }
    for (const key of [...this.chats.keys()]) {
      if (live.has(key)) continue;
      const gone = this.chats.get(key), h = gone.totals.hist;
      if (h.size) (this.goneHists ||= []).push({ sessionId: gone.sessionId, hist: h });
      if (this.goneHists && this.goneHists.length > 50) this.goneHists.shift();
      this.chats.delete(key);
    }
    this.bySession = new Map(this.list().map((c) => [c.sessionId, c]));
    const retry = this.pending;
    this.pending = [];
    for (const p of retry) {
      const c = this.bySession.get(p.ev.session_id);
      if (c) c.hook = applyEvent(c.hook, p.ev);
      else if (p.tries < 2) this.pending.push({ ev: p.ev, tries: p.tries + 1 });
    }
  }

  // every chat's tokens-per-5-minutes, including chats closed while tinyagents ran
  // (a closed chat resumed in a new tab reads the same transcript again, so its old copy goes)
  usageHists() {
    const live = this.list(), ids = new Set(live.map((c) => c.sessionId).filter(Boolean));
    return [...live.map((c) => c.totals.hist), ...(this.goneHists || []).filter((g) => !ids.has(g.sessionId)).map((g) => g.hist)];
  }

  applyEvents(events) {
    for (const ev of events) {
      const c = this.bySession.get(ev.session_id);
      if (c) c.hook = applyEvent(c.hook, ev);
      else this.pending.push({ ev, tries: 0 });
    }
    // events for chats not listed yet wait; when too many, the oldest go, never the newest
    if (this.pending.length > 20000) this.pending.splice(0, this.pending.length - 20000);
  }
}
