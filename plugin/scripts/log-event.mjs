#!/usr/bin/env node
// tinyagents hook: appends one short line per Claude Code event to ~/.tinyagents/events.jsonl.
// It keeps no prompts, tool input or tool output: only the tool's short label and,
// when a chat needs you, the question it asks. It always exits 0 so it can never
// get in a chat's way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cut = (s, n) => (typeof s === 'string' && s ? (s.length > n ? s.slice(0, n - 1) + '…' : s) : undefined);

export function toEvent(h, now) {
  const ev = { t: now, event: h.hook_event_name, session_id: h.session_id };
  for (const k of ['agent_id', 'agent_type', 'tool_name', 'notification_type', 'error', 'reason', 'cwd', 'transcript_path']) {
    if (h[k] != null && typeof h[k] !== 'object') ev[k] = cut(String(h[k]), 300);
  }
  const input = h.tool_input || {};
  const label = cut(input.description, 80);
  if (label) ev.label = label;
  let question;
  if (h.tool_name === 'AskUserQuestion') question = input.questions?.[0]?.question || input.question;
  else if (h.tool_name === 'ExitPlanMode') question = 'wants you to approve a plan';
  else if (h.hook_event_name === 'Notification' || h.hook_event_name === 'Elicitation') question = h.message;
  if (cut(question, 160)) ev.question = cut(question, 160);
  return ev;
}

function main() {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf8'); } catch { return; }
  let h; try { h = JSON.parse(raw); } catch { return; }
  if (!h || typeof h !== 'object' || !h.hook_event_name) return;
  const dir = process.env.TINYAGENTS_HOME || path.join(os.homedir(), '.tinyagents');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'events.jsonl'), JSON.stringify(toEvent(h, Date.now())) + '\n');
  } catch {}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try { main(); } catch {}
  process.exit(0);
}
