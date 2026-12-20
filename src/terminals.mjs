// Finding which terminal a chat runs in, and one small adapter per terminal that can
// switch to the chat's tab from outside. Every chat has a tty, whatever the terminal;
// the tty is the key each adapter matches on. Terminals with no such API fall back to
// bringing their app forward (see jump.mjs).
import path from 'node:path';

export const normTty = (t) => {
  const s = String(t || '').trim().replace(/^\/dev\//, '');
  return s && s !== '??' && s !== '?' ? s : null;
};
const SAFE_TTY = /^[\w/]+$/;

// `ps -A -o pid=,ppid=,tty=,comm=` into a Map of pid -> { pid, ppid, tty, comm }
export function parsePs(out) {
  const table = new Map();
  for (const line of String(out).split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*?)\s*$/.exec(line);
    if (m) table.set(+m[1], { pid: +m[1], ppid: +m[2], tty: normTty(m[3]), comm: m[4] });
  }
  return table;
}

export function chainOf(table, pid) {
  const chain = [];
  const seen = new Set();
  for (let p = table.get(pid); p && !seen.has(p.pid); p = table.get(p.ppid)) { seen.add(p.pid); chain.push(p); }
  return chain;
}

const appPath = (comm) => { const i = comm.indexOf('.app/'); return i >= 0 ? comm.slice(0, i + 4) : null; };
export const appName = (app) => path.basename(app, '.app');

const KINDS = [
  ['tmux', (c, b) => b === 'tmux' || b.startsWith('tmux:')],
  ['cmux', (c) => c.includes('/cmux.app/')],
  ['iterm', (c, b) => c.includes('/iTerm.app/') || b === 'iTerm2'],
  ['terminal', (c) => c.includes('/Terminal.app/')],
  ['wezterm', (c, b) => b === 'wezterm-gui' || c.includes('/WezTerm.app/')],
  ['kitty', (c, b) => b === 'kitty' || c.includes('/kitty.app/')],
];

// the nearest known terminal above the chat, or failing that the nearest app
export function detectHost(chain) {
  for (let i = 0; i < chain.length; i++) {
    const comm = chain[i].comm.replace(/^-/, '');
    const base = path.basename(comm);
    const app = appPath(comm);
    const kind = (KINDS.find(([, test]) => test(comm, base)) || [null])[0];
    if (kind) return { kind, app, windowPid: i > 0 ? chain[i - 1].pid : null };
    if (app) return { kind: null, app, windowPid: null };
  }
  return { kind: null, app: null, windowPid: null };
}

export function findTab(tree, tty) {
  for (const w of (tree && tree.windows) || []) {
    for (const ws of w.workspaces || []) {
      for (const p of ws.panes || []) {
        for (const s of p.surfaces || []) {
          if (normTty(s.tty) === tty) return { window: w.ref, workspace: ws.ref, surface: s.ref };
        }
      }
    }
  }
  return null;
}

// Adapters. Each gets { tty, pid, host, opt, open } and returns:
//   'done'   switched to the tab and raised the app
//   'raise'  switched to the tab; the caller raises the app
//   { fail, hint }   could not; the caller falls back to raising the app
//   { final }        a result to report as is
const osa = (lines) => lines.join('\n');

export const ADAPTERS = {
  async cmux({ tty, opt }) {
    const tab = findTab(JSON.parse(await opt.run(opt.cmuxBin, ['tree', '--all', '--json'])), tty);
    if (!tab) return { fail: true };
    await opt.run(opt.cmuxBin, ['focus-window', '--window', tab.window]);
    await opt.run(opt.cmuxBin, ['select-workspace', '--workspace', tab.workspace, '--window', tab.window]);
    await opt.run(opt.cmuxBin, ['focus-panel', '--panel', tab.surface, '--workspace', tab.workspace, '--window', tab.window]);
    return 'done';
  },

  async terminal({ tty, opt }) {
    if (!SAFE_TTY.test(tty)) return { fail: true };
    const out = await opt.run('osascript', ['-e', osa([
      'tell application "Terminal"',
      '  repeat with w in windows',
      '    repeat with t in tabs of w',
      `      if tty of t is "/dev/${tty}" then`,
      '        set selected of t to true',
      '        set index of w to 1',
      '        activate',
      '        return "ok"',
      '      end if',
      '    end repeat',
      '  end repeat',
      'end tell',
      'return "missing"',
    ])]);
    return out.trim() === 'ok' ? 'done' : { fail: true };
  },

  async iterm({ tty, opt }) {
    if (!SAFE_TTY.test(tty)) return { fail: true };
    const out = await opt.run('osascript', ['-e', osa([
      'tell application "iTerm2"',
      '  repeat with w in windows',
      '    repeat with t in tabs of w',
      '      repeat with s in sessions of t',
      `        if tty of s is "/dev/${tty}" then`,
      '          select w',
      '          tell t to select',
      '          tell s to select',
      '          activate',
      '          return "ok"',
      '        end if',
      '      end repeat',
      '    end repeat',
      '  end repeat',
      'end tell',
      'return "missing"',
    ])]);
    return out.trim() === 'ok' ? 'done' : { fail: true };
  },

  async wezterm({ tty, opt }) {
    const panes = JSON.parse(await opt.run('wezterm', ['cli', 'list', '--format', 'json']));
    const pane = panes.find((p) => normTty(p.tty_name) === tty);
    if (!pane) return { fail: true };
    await opt.run('wezterm', ['cli', 'activate-pane', '--pane-id', String(pane.pane_id)]);
    return 'raise';
  },

  async kitty({ host, opt }) {
    try { await opt.run('kitten', ['@', 'focus-window', '--match', 'pid:' + host.windowPid]); }
    catch { return { fail: true, hint: 'turn on allow_remote_control to switch tabs' }; }
    return 'raise';
  },

  // tmux sits inside some other terminal: switch tmux to the pane, then open the
  // tmux client's own tab in whatever terminal that client runs in
  async tmux({ tty, pid, opt, open }) {
    let env = opt.env && opt.env[pid];
    if (env == null) env = await opt.run('ps', ['eww', '-o', 'command=', '-p', String(pid)]).catch(() => '');
    const sock = /(?:^|\s)TMUX=([^,\s]+),/.exec(env || '');
    const S = sock ? ['-S', sock[1]] : [];
    // tmux 3.3 prints tabs in formats as '_', so fields are space-separated with the
    // session name (which may hold spaces) last
    const rows = (out, n) => String(out).split('\n').filter(Boolean).map((l) => {
      const parts = l.split(' ');
      return [...parts.slice(0, n - 1), parts.slice(n - 1).join(' ')];
    });
    const pane = rows(await opt.run('tmux', [...S, 'list-panes', '-a', '-F', '#{pane_tty} #{window_id} #{pane_id} #{session_name}']), 4)
      .find((r) => normTty(r[0]) === tty);
    if (!pane) return { fail: true };
    const [, win, paneId, session] = pane;
    const clients = rows(await opt.run('tmux', [...S, 'list-clients', '-F', '#{client_tty} #{client_pid} #{client_session}']), 3);
    if (!clients.length) return { final: { ok: false, text: "can't open: its tmux session is not attached" } };
    const client = clients.find((c) => c[2] === session) || clients[0];
    await opt.run('tmux', [...S, 'switch-client', '-c', client[0], '-t', session]);
    await opt.run('tmux', [...S, 'select-window', '-t', win]);
    await opt.run('tmux', [...S, 'select-pane', '-t', paneId]);
    const outer = await open(+client[1]);
    return outer.opened ? 'done' : { final: { ok: true, text: 'switched tmux to it' } };
  },
};
