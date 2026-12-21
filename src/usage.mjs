// The graphs at the top: tokens written over time, and the plan's usage limits.
import fs from 'node:fs';
import path from 'node:path';
import { BUCKET_MS } from './transcript.mjs';

// tokens written per bucket across every chat, oldest first, ending with the current bucket
export function usageSeries(hists, now, n) {
  const last = Math.floor(now / BUCKET_MS), out = new Array(n).fill(0);
  for (const h of hists) for (const [b, v] of h) { const i = n - 1 - (last - b); if (i >= 0 && i < n) out[i] += v; }
  return out;
}

// Claude Code hands a status line command the plan's limits on stdin. Keep only those.
export function saveLimits(input, dir, now = Date.now()) {
  let d = input;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return false; } }
  const rl = d && d.rate_limits;
  if (!rl || typeof rl !== 'object') return false;
  const keep = {};
  for (const k of ['five_hour', 'seven_day']) {
    const w = rl[k];
    if (w && Number.isFinite(w.used_percentage) && Number.isFinite(w.resets_at)) keep[k] = { used: w.used_percentage, resetsAt: w.resets_at * 1000 };
  }
  if (!Object.keys(keep).length) return false;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // one shared name: Claude Code may stop a status line halfway, and leftovers must not pile up
  const file = path.join(dir, 'limits.json'), tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ t: now, ...keep }));
  fs.renameSync(tmp, file);
  return true;
}

export function readLimits(dir, now = Date.now()) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(dir, 'limits.json'), 'utf8')); } catch { return null; }
  const out = {};
  for (const k of ['five_hour', 'seven_day']) if (d[k] && d[k].resetsAt > now) out[k] = d[k];
  return Object.keys(out).length ? out : null;
}

const left = (ms) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.round(m / 1440)}d`;
};

export function limitsLine(L, now) {
  if (!L) return [];
  return [['five_hour', '5h'], ['seven_day', 'week']].filter(([k]) => L[k])
    .map(([k, label]) => ({ label, pct: Math.round(L[k].used), resets: left(L[k].resetsAt - now) }));
}

// what tinyagents' own status line prints
export const statusText = (L, now) => limitsLine(L, now).map((w) => `${w.label} ${w.pct}%`).join(' · ');
