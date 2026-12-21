// Polls the outside world: `claude agents`, Claude Code's session and job files,
// transcripts, helper transcripts and the hook events file.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { CLAUDE_DIR, HOME_DIR } from './paths.mjs';
import { openTranscript, readNew, listHelpers } from './transcript.mjs';
import { createEventsReader, trimEvents } from './events.mjs';
import { agentsProblem } from './start.mjs';

// Lists chats with `claude agents --json`. onProblem hears why it failed ('missing',
// 'failed') or null once it works.
export function pollAgents(bin = 'claude', onProblem = () => {}) {
  return new Promise((resolve) => {
    execFile(bin, ['agents', '--json'], { timeout: 8000, maxBuffer: 8 << 20 }, (err, stdout) => {
      if (err) { onProblem(agentsProblem(err)); return resolve(null); }
      let rows = null;
      try { rows = JSON.parse(stdout); } catch {}
      onProblem(Array.isArray(rows) ? null : 'failed');
      resolve(Array.isArray(rows) ? rows : null);
    });
  });
}

// Running `claude agents` costs about 0.2 s of CPU, so it runs only when Claude Code's
// session or job files change (a chat starts, ends or changes status), and every 15 s
// in case those files ever move.
const AGENTS_MIN_GAP = 1000, AGENTS_MAX_GAP = 15_000;

export function sessionsFingerprint(claudeDir = CLAUDE_DIR) {
  const parts = [];
  const stamp = (f) => { try { const st = fs.statSync(f); parts.push(f.length, st.mtimeMs, st.size); } catch {} };
  for (const sub of ['sessions', 'jobs']) {
    const dir = path.join(claudeDir, sub);
    stamp(dir);
    let names = []; try { names = fs.readdirSync(dir); } catch {}
    for (const n of names) stamp(sub === 'sessions' ? path.join(dir, n) : path.join(dir, n, 'state.json'));
  }
  return parts.join(',');
}

export function shouldPollAgents({ fp, lastFp, now, lastPoll }) {
  if (now - lastPoll < AGENTS_MIN_GAP) return false;
  return fp !== lastFp || now - lastPoll >= AGENTS_MAX_GAP;
}

// Decides when to run `claude agents`. A run in progress blocks the next one, and the
// fingerprint is only recorded when a run starts, so a change seen meanwhile is not lost.
export function createAgentsPoller({ fingerprint, poll, clock = Date.now }) {
  let busy = false, lastFp = null, lastPoll = -Infinity;
  return {
    tick() {
      if (busy) return null;
      const fp = fingerprint(), now = clock();
      if (lastFp !== null && !shouldPollAgents({ fp, lastFp, now, lastPoll })) return null;
      lastFp = fp; lastPoll = now; busy = true;
      return Promise.resolve(poll()).finally(() => { busy = false; });
    },
  };
}

export function readSessionFile(pid) {
  try { return JSON.parse(fs.readFileSync(path.join(CLAUDE_DIR, 'sessions', pid + '.json'), 'utf8')); } catch { return null; }
}

export function readJobState(id) {
  try {
    const f = path.join(CLAUDE_DIR, 'jobs', id, 'state.json');
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    return { blocked: j.state === 'blocked', question: j.needs || '', since: fs.statSync(f).mtimeMs, tokens: +j.tokens || 0 };
  } catch { return null; }
}

let projectDirs = null;
export function findTranscript(sessionId, cwd) {
  const projects = path.join(CLAUDE_DIR, 'projects');
  const guess = path.join(projects, String(cwd || '').replace(/[^a-zA-Z0-9]/g, '-'), sessionId + '.jsonl');
  if (fs.existsSync(guess)) return guess;
  try { projectDirs = projectDirs || fs.readdirSync(projects); } catch { return null; }
  for (const d of projectDirs) { const p = path.join(projects, d, sessionId + '.jsonl'); if (fs.existsSync(p)) return p; }
  projectDirs = null; // a new project folder may appear later
  return null;
}

const HELPER_GONE_AFTER = 5 * 60_000;
const HELPER_BUDGET = 48 << 20; // bytes of new helper transcripts read per tick, so startup never freezes

// budget is shared by every chat in one tick: { left: bytes }
export function pollHelpers(c, now, budget = { left: HELPER_BUDGET }) {
  if (!c.transcript) return;
  const finished = (id) => { const h = c.helpers.get(id); return !!h && !h.active; };
  for (const info of listHelpers(c.transcript, finished)) {
    let h = c.helpers.get(info.id);
    if (!h) {
      if (budget.left <= 0) continue;
      budget.left -= info.size;
      h = { id: info.id, desc: info.desc, out: 0, actions: [], lastAct: 0, pending: null, born: 0, active: false, leaving: 0, tail: null };
      c.helpers.set(info.id, h);
      const gone = info.finished || now - info.mtime > HELPER_GONE_AFTER;
      h.tail = openTranscript(info.file, c.totals, h, { totalsOnly: gone });
      h.born = h.actions[0]?.t || info.mtime;
      if (gone) { c.done++; h.tail = null; continue; }
      h.active = true;
      continue;
    }
    if (!h.active) continue;
    if (h.tail) readNew(h.tail, c.totals);
    if (info.finished || now - info.mtime > HELPER_GONE_AFTER) { h.active = false; h.leaving = now; h.tail = null; h.actions = []; c.done++; }
  }
}

function refreshFiles(store, now) {
  for (const c of store.list()) {
    if (c.kind === 'background' && c.jobId) {
      const j = readJobState(c.jobId);
      if (j) { c.blockedSince = j.since; c.question = j.question; if (j.tokens && !c.totals.ctx) c.totals.ctx = j.tokens; }
    } else if (c.pid) {
      const s = readSessionFile(c.pid);
      if (s?.statusUpdatedAt) c.statusSince = s.statusUpdatedAt;
    }
    // a new chat's transcript appears with its first message; look again every 10 s, not every second
    if (!c.transcript && c.sessionId && !(now - (c.lookedAt || 0) < 10_000)) { c.lookedAt = now; c.transcript = findTranscript(c.sessionId, c.cwd); }
  }
  // the first read of a transcript can be 100+ MB, so do one per tick
  const pending = store.list().find((c) => !c.scanned && c.transcript);
  if (pending) { pending.tail = openTranscript(pending.transcript, pending.totals); pending.scanned = true; }
  for (const c of store.list()) if (c.scanned && c.tail) readNew(c.tail, c.totals);
  void now;
}

// Applies new hook events, then trims the file. Polling first means nothing written
// before the trim is lost.
export function pumpEvents(store, reader, file) {
  store.applyEvents(reader.poll());
  try { trimEvents(file); } catch {}
}

// Starts every poll. Returns a function that stops them.
export function startPolling(store, onChange = () => {}) {
  const eventsFile = path.join(HOME_DIR, 'events.jsonl');
  const events = createEventsReader(eventsFile);
  let tick = 0;
  const poller = createAgentsPoller({
    fingerprint: () => sessionsFingerprint(),
    poll: async () => {
      const rows = await pollAgents('claude', (p) => { store.problem = p; });
      store.updateList(rows, Date.now());
      onChange();
    },
  });
  const timers = [
    setInterval(() => poller.tick(), 1000),
    setInterval(() => {
      refreshFiles(store, Date.now());
      if (++tick % 2) return;
      const budget = { left: HELPER_BUDGET };
      for (const c of store.list()) if (c.scanned) pollHelpers(c, Date.now(), budget);
    }, 1000),
    setInterval(() => pumpEvents(store, events, eventsFile), 500),
  ];
  poller.tick().then(() => refreshFiles(store, Date.now()));
  return () => timers.forEach(clearInterval);
}
