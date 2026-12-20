// Opening a chat: find the terminal its process runs in, and switch to its tab there.
// The adapters live in terminals.mjs. A terminal without one gets its app brought
// forward on macOS, and every failure comes back as a short reason for the header.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { parsePs, chainOf, detectHost, appName, ADAPTERS } from './terminals.mjs';

export { findTab } from './terminals.mjs';

const CMUX_APP_BIN = '/Applications/cmux.app/Contents/Resources/bin/cmux';

export function cmuxBin(env = process.env) {
  if (env.CMUX_BUNDLED_CLI_PATH) return env.CMUX_BUNDLED_CLI_PATH;
  return fs.existsSync(CMUX_APP_BIN) ? CMUX_APP_BIN : 'cmux';
}

const runFile = (cmd, args) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout: 4000, maxBuffer: 8 << 20 }, (err, out) => (err ? reject(err) : resolve(String(out))));
});

const MAX_DEPTH = 3; // tmux inside tmux inside a terminal is as deep as we follow

// open the tab that owns this process: { opened: true } or { ok, text }.
// skipSelf: look for the terminal above the process (a tmux client is itself "tmux")
async function openProcess(pid, table, opt, depth, skipSelf = false) {
  const chain = chainOf(table, pid);
  const tty = chain.length ? chain[0].tty : null;
  if (!tty) return { ok: false, text: "can't open: this chat has no terminal tab" };
  const host = detectHost(skipSelf ? chain.slice(1) : chain);
  const raise = async (hint) => {
    if (opt.platform !== 'darwin' || !host.app) return { ok: false, text: "can't open: this terminal can't be switched from outside" };
    try { await opt.run('open', ['-a', host.app]); } catch { return { ok: false, text: "couldn't bring the terminal forward" }; }
    return { ok: true, text: `brought ${appName(host.app)} forward (${hint || "it can't switch tabs from outside"})` };
  };
  const adapter = host.kind && ADAPTERS[host.kind];
  if (!adapter) return raise();
  let res;
  try {
    res = await adapter({
      tty, pid, host, opt,
      open: (p) => (depth < MAX_DEPTH ? openProcess(p, table, opt, depth + 1, true) : Promise.resolve({ ok: false, text: '' })),
    });
  } catch { res = { fail: true }; }
  if (res === 'done') return { opened: true };
  if (res === 'raise') {
    if (opt.platform === 'darwin' && host.app) await opt.run('open', ['-a', host.app]).catch(() => {});
    return { opened: true };
  }
  if (res && res.final) return res.final;
  return raise(res && res.hint);
}

export async function jumpTo(chat, o = {}) {
  const opt = { run: runFile, platform: process.platform, env: null, cmuxBin: cmuxBin(), ...o };
  if (!chat.pid) return { ok: false, text: "can't open: background chats have no tab" };
  let table;
  try { table = parsePs(await opt.run('ps', ['-A', '-o', 'pid=,ppid=,tty=,comm='])); }
  catch { return { ok: false, text: "can't open: couldn't read the process list" }; }
  if (!table.has(chat.pid)) return { ok: false, text: "can't open: the chat is no longer running" };
  const r = await openProcess(chat.pid, table, opt, 0);
  return r.opened ? { ok: true, text: 'opened ' + (chat.name || 'chat') } : r;
}
