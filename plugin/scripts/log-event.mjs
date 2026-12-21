#!/usr/bin/env node
// tinyagents hook: appends one short line per Claude Code event to ~/.tinyagents/events.jsonl.
// It keeps only what tinyagents uses: the event, which chat (and helper) it came from, the
// tool's name, an error message, and the question when a chat asks you something. Never
// prompts, tool input, tool output, folders or file paths. The folder is private to you, the
// file caps itself at 20 MB, and the hook always exits 0 so it can never get in a chat's way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cut = (s, n) => (typeof s === 'string' && s ? (s.length > n ? s.slice(0, n - 1) + '…' : s) : undefined);

export function toEvent(h, now) {
  const ev = { t: now, event: h.hook_event_name, session_id: h.session_id };
  for (const k of ['agent_id', 'tool_name', 'notification_type', 'error']) {
    if (h[k] != null && typeof h[k] !== 'object') ev[k] = cut(String(h[k]), 300);
  }
  const input = h.tool_input || {};
  let question;
  if (h.tool_name === 'AskUserQuestion') question = input.questions?.[0]?.question || input.question;
  else if (h.tool_name === 'ExitPlanMode') question = 'wants you to approve a plan';
  else if (h.hook_event_name === 'Notification' || h.hook_event_name === 'Elicitation') question = h.message;
  if (cut(question, 160)) ev.question = cut(question, 160);
  return ev;
}

const MAX = 20 * 1024 * 1024, KEEP = 5 * 1024 * 1024;

// keep the newest whole lines once the file passes the cap (tinyagents itself also trims it)
export function trimIfLarge(file, max = MAX, keep = KEEP) {
  let size;
  try { size = fs.statSync(file).size; } catch { return; }
  if (size <= max) return;
  const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(keep);
  try { fs.readSync(fd, buf, 0, keep, size - keep); } finally { fs.closeSync(fd); }
  const tail = buf.subarray(buf.indexOf(10) + 1);
  const tmp = `${file}.${process.pid}.trim`;
  fs.writeFileSync(tmp, tail, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function main() {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf8'); } catch { return; }
  let h; try { h = JSON.parse(raw); } catch { return; }
  if (!h || typeof h !== 'object' || !h.hook_event_name) return;
  const dir = process.env.TINYAGENTS_HOME || path.join(os.homedir(), '.tinyagents');
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if ((fs.statSync(dir).mode & 0o077) !== 0) fs.chmodSync(dir, 0o700);
    const file = path.join(dir, 'events.jsonl');
    trimIfLarge(file);
    fs.appendFileSync(file, JSON.stringify(toEvent(h, Date.now())) + '\n', { mode: 0o600 });
  } catch {}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try { main(); } catch {}
  process.exit(0);
}
