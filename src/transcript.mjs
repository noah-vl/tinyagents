// Reads Claude Code transcripts (.jsonl): totals, memory, recap and recent actions.
// Big files get a cheap regex pass for totals, then the last 1.5 MB is parsed properly.
import fs from 'node:fs';
import path from 'node:path';

export function newTotals() {
  return {
    out: 0, ctx: 0, compactAt: 0, compactions: 0, turns: 0, turnMs: 0,
    recap: '', model: '', branch: '', cwd: '', actions: [], lastAct: 0,
    pending: null, ids: new Set(), hist: new Map(),
  };
}

// tokens written per 5 minutes, keyed by bucket number (time / BUCKET_MS), for the usage graph
export const BUCKET_MS = 5 * 60_000;
const HIST_KEEP = 24 * 12; // a day of buckets

const lowerFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const base = (f) => (f ? path.basename(String(f)) : '');
export function describe(c) {
  const i = c.input || {}, n = c.name || '';
  switch (n) {
    case 'Bash': return i.description ? lowerFirst(i.description) : 'running ' + String(i.command || '').trim().split(/\s+/)[0];
    case 'Read': return 'reading ' + base(i.file_path);
    case 'Edit': case 'MultiEdit': return 'editing ' + base(i.file_path);
    case 'Write': return 'writing ' + base(i.file_path);
    case 'NotebookEdit': return 'editing a notebook';
    case 'Grep': case 'Glob': return 'searching files';
    case 'WebSearch': return 'searching the web';
    case 'WebFetch': return 'reading a web page';
    case 'Agent': case 'Task': return 'briefing a helper' + (i.description ? ': ' + lowerFirst(i.description) : '');
    case 'SendMessage': return 'messaging a helper';
    case 'Skill': return 'using ' + (i.skill || 'a skill');
    case 'ToolSearch': return 'loading tools';
    case 'TodoWrite': return 'updating the to-do list';
    case 'Monitor': case 'ScheduleWakeup': return 'waiting on something';
    case 'AskUserQuestion': return 'asking you something';
    case 'ExitPlanMode': return 'showing you a plan';
  }
  if (n.startsWith('mcp__claude-in-chrome')) return 'using Chrome';
  if (n.startsWith('mcp__')) return 'using ' + n.split('__')[1].replace(/^plugin_[^_]+_/, '').replace(/^claude_ai_/, '').replace(/_/g, ' ');
  return n;
}

// Message ids are kept as numbers: a regex capture is a slice of the 8 MB chunk it
// came from and would keep the whole chunk alive (this ran the spike out of memory).
export function idKey(str) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); }
  return (a >>> 0) * 2097152 + ((b >>> 0) & 0x1fffff);
}
const cleanRecap = (s) => String(s || '').replace(/\s*\(turn off recaps[^)]*\)\s*$/, '').trim();

function countOut(t, h, id, out, ts) {
  const key = idKey(id);
  if (t.ids.has(key)) return;
  t.ids.add(key); t.out += out;
  if (h) h.out += out;
  if (ts && out) {
    const b = Math.floor(ts / BUCKET_MS);
    t.hist.set(b, (t.hist.get(b) || 0) + out);
    if (t.hist.size > HIST_KEEP + 12) { const cut = Math.max(...t.hist.keys()) - HIST_KEEP; for (const k of t.hist.keys()) if (k < cut) t.hist.delete(k); }
  }
}

// totals only, without parsing every line
function scanLine(l, t, h) {
  if (l.includes('"type":"assistant"')) {
    const id = /"id":"(msg_[^"]+)"/.exec(l), o = /"usage":\{[^}]*?"output_tokens":(\d+)/.exec(l);
    const ts = /"timestamp":"([^"]+)"/.exec(l);
    if (id && o) countOut(t, h, id[1], +o[1], ts ? Date.parse(ts[1]) : 0);
  } else if (h) return;
  else if (l.includes('"subtype":"compact_boundary"')) { t.compactions++; const m = /"preTokens":(\d+)/.exec(l); if (m) t.compactAt = +m[1]; }
  else if (l.includes('"subtype":"turn_duration"')) { t.turns++; const m = /"durationMs":(\d+)/.exec(l); if (m) t.turnMs += +m[1]; }
}

function ingest(t, d, count, h) {
  const ts = d.timestamp ? Date.parse(d.timestamp) : 0;
  const who = h || t;
  if (ts) { who.lastAct = Math.max(who.lastAct || 0, ts); if (h) t.lastAct = Math.max(t.lastAct, ts); }
  if (!h) { if (d.gitBranch) t.branch = d.gitBranch; if (d.cwd) t.cwd = d.cwd; }
  if (d.type === 'system') {
    if (h) return;
    if (count && d.subtype === 'compact_boundary') { t.compactions++; if (d.compactMetadata?.preTokens) t.compactAt = d.compactMetadata.preTokens; }
    if (count && d.subtype === 'turn_duration') { t.turns++; t.turnMs += d.durationMs || 0; }
    if (d.subtype === 'away_summary') t.recap = cleanRecap(d.content);
    return;
  }
  const m = d.message;
  if (!m) return;
  if (d.type === 'user' && Array.isArray(m.content)) {
    for (const c of m.content) if (c?.type === 'tool_result' && who.pending?.id === c.tool_use_id) who.pending = null;
    return;
  }
  if (d.type !== 'assistant') return;
  if (m.model && !h && !m.model.startsWith('<')) t.model = m.model;
  if (m.usage && m.id) {
    const u = m.usage;
    if (!h) t.ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    if (count) countOut(t, h, m.id, u.output_tokens || 0, ts);
  }
  for (const c of m.content || []) {
    if (c?.type !== 'tool_use') continue;
    who.actions.push({ t: ts || Date.now(), text: describe(c), tool: c.name });
    if (who.actions.length > 8) who.actions.shift();
    who.pending = { id: c.id, tool: c.name, t: ts || Date.now() };
  }
}

// Lines the totals pass cares about contain one of these. Every other line (most of the
// bytes: tool output) is skipped without being decoded.
const MARKS = [Buffer.from('"usage":{'), Buffer.from('"subtype":"compact_boundary"'), Buffer.from('"subtype":"turn_duration"')];

// Counts the whole lines in buf[0, end), in file order.
function scanBytes(buf, end, t, h) {
  const starts = [];
  for (let k = 0; k < (h ? 1 : MARKS.length); k++) {
    const m = MARKS[k];
    for (let p = buf.indexOf(m); p !== -1 && p < end; p = buf.indexOf(m, p + m.length)) starts.push(buf.lastIndexOf(10, p) + 1);
  }
  starts.sort((x, y) => x - y);
  let last = -1;
  for (const st of starts) {
    if (st === last) continue;
    last = st;
    const nl = buf.indexOf(10, st);
    scanLine(buf.toString('utf8', st, nl === -1 || nl > end ? end : nl), t, h);
  }
}

// Read a whole transcript once. h (optional) is a helper whose tokens also count to t.
// opts.totalsOnly skips the recent steps (for finished helpers); opts.chunk is for tests.
export function openTranscript(file, t, h = null, opts = {}) {
  let fd; try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return null;
    // one reusable buffer: the unfinished line moves to its front, the next chunk reads in behind it
    const size = st.size, CH = opts.chunk || 4 << 20;
    let work = Buffer.allocUnsafe(CH * 2), pos = 0, carry = 0;
    while (pos < size) {
      if (work.length - carry < CH) { const bigger = Buffer.allocUnsafe(carry + CH); work.copy(bigger, 0, 0, carry); work = bigger; }
      const len = fs.readSync(fd, work, carry, Math.min(CH, size - pos), pos);
      if (len <= 0) break;
      pos += len;
      const total = carry + len, buf = work.subarray(0, total);
      const lastNl = buf.lastIndexOf(10);
      if (lastNl === -1) { carry = total; continue; }
      scanBytes(buf, lastNl + 1, t, h);
      carry = total - lastNl - 1;
      if (carry) work.copy(work, 0, lastNl + 1, total);
    }
    const off = size - carry;
    if (!opts.totalsOnly) {
      const tailLen = Math.min(off, 1_500_000), tb = Buffer.allocUnsafe(tailLen);
      fs.readSync(fd, tb, 0, tailLen, off - tailLen);
      const lines = tb.toString('utf8').split('\n');
      if (tailLen < off) lines.shift();
      lines.pop();
      for (const l of lines) { try { ingest(t, JSON.parse(l), false, h); } catch {} }
    }
    return { file, off, rest: '', h };
  } catch { return null; } finally { fs.closeSync(fd); }
}

// Read what was appended since the last call.
export function readNew(tail, t) {
  let st; try { st = fs.statSync(tail.file); } catch { return; }
  if (!st.isFile()) return;
  if (st.size < tail.off) { tail.off = 0; tail.rest = ''; }
  if (st.size === tail.off) return;
  const len = Math.min(st.size - tail.off, 8 << 20), buf = Buffer.alloc(len);
  try { const fd = fs.openSync(tail.file, 'r'); try { fs.readSync(fd, buf, 0, len, tail.off); } finally { fs.closeSync(fd); } } catch { return; }
  tail.off += len;
  const lines = (tail.rest + buf.toString('utf8')).split('\n');
  tail.rest = lines.pop();
  for (const l of lines) { if (l[0] !== '{') continue; try { ingest(t, JSON.parse(l), true, tail.h); } catch {} }
}

// The helpers (subagents) a transcript has spawned.
// skip(id): true for helpers already known to be finished, whose files need no reading
export function listHelpers(transcriptFile, skip = () => false) {
  const dir = path.join(transcriptFile.replace(/\.jsonl$/, ''), 'subagents');
  let names; try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const n of names) {
    if (!n.startsWith('agent-') || !n.endsWith('.jsonl')) continue;
    const file = path.join(dir, n), id = n.slice(6, -6);
    if (skip(id)) { out.push({ id, file }); continue; }
    let meta = {}; try { meta = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')); } catch {}
    let mtime = 0, size = 0; try { const st = fs.statSync(file); mtime = st.mtimeMs; size = st.size; } catch {}
    out.push({ id, file, desc: meta.description || 'helper', finished: !!meta.finished, mtime, size });
  }
  return out;
}
