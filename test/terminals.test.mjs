import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePs, chainOf, detectHost, normTty } from '../src/terminals.mjs';
import { jumpTo } from '../src/jump.mjs';

// a process table: pid ppid tty comm
const PS = [
  '    1     0 ??       /sbin/launchd',
  '  644     1 ??       /Applications/cmux.app/Contents/MacOS/cmux',
  '  948   644 ??       /usr/bin/login',
  '  977   948 ttys004  -/bin/zsh',
  ' 1181   977 ttys004  /Users/x/.local/bin/claude',
  '  500     1 ??       /System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal',
  '  501   500 ttys007  /usr/bin/login',
  '  502   501 ttys007  -zsh',
  '  503   502 ttys007  claude',
  '  600     1 ??       /Applications/iTerm.app/Contents/MacOS/iTerm2',
  '  601   600 ttys008  /usr/bin/login',
  '  602   601 ttys008  claude',
  '  700     1 ??       /Applications/WezTerm.app/Contents/MacOS/wezterm-gui',
  '  701   700 ttys009  -zsh',
  '  702   701 ttys009  claude',
  '  800     1 ??       /Applications/kitty.app/Contents/MacOS/kitty',
  '  801   800 ttys010  /bin/zsh',
  '  802   801 ttys010  claude',
  '  900     1 ??       tmux',
  '  901   900 ttys011  -zsh',
  '  902   901 ttys011  claude',
  '  910   502 ttys007  tmux',
  ' 1000     1 ??       /Applications/Cursor.app/Contents/Frameworks/Cursor Helper (Plugin).app/Contents/MacOS/Cursor Helper (Plugin)',
  ' 1001  1000 ttys012  /bin/zsh',
  ' 1002  1001 ttys012  claude',
  ' 1100     1 ??       /Applications/Ghostty.app/Contents/MacOS/ghostty',
  ' 1101  1100 ttys013  /usr/bin/login',
  ' 1102  1101 ttys013  claude',
  ' 1200     1 ??       node',
  ' 1201  1200 ??       claude',
  ' 1300     1 ??       /usr/bin/gnome-terminal-server',
  ' 1301  1300 pts/3    bash',
  ' 1302  1301 pts/3    claude',
].join('\n');
const table = parsePs(PS);

test('parsePs reads pid, parent, tty and command, with spaces in the path', () => {
  assert.deepEqual(table.get(1181), { pid: 1181, ppid: 977, tty: 'ttys004', comm: '/Users/x/.local/bin/claude' });
  assert.equal(table.get(1000).comm, '/Applications/Cursor.app/Contents/Frameworks/Cursor Helper (Plugin).app/Contents/MacOS/Cursor Helper (Plugin)');
  assert.equal(table.get(1201).tty, null);
});

test('chainOf walks from a process up to launchd', () => {
  assert.deepEqual(chainOf(table, 1181).map((p) => p.pid), [1181, 977, 948, 644, 1]);
  assert.deepEqual(chainOf(table, 4242), []);
});

test('normTty strips /dev/ so ps and tmux agree', () => {
  assert.equal(normTty('/dev/ttys004'), 'ttys004');
  assert.equal(normTty('/dev/pts/3'), 'pts/3');
  assert.equal(normTty('??'), null);
});

test('detectHost names the nearest terminal and the app that owns it', () => {
  const host = (pid) => { const h = detectHost(chainOf(table, pid)); return [h.kind, h.app]; };
  assert.deepEqual(host(1181), ['cmux', '/Applications/cmux.app']);
  assert.deepEqual(host(503), ['terminal', '/System/Applications/Utilities/Terminal.app']);
  assert.deepEqual(host(602), ['iterm', '/Applications/iTerm.app']);
  assert.deepEqual(host(702), ['wezterm', '/Applications/WezTerm.app']);
  assert.deepEqual(host(802), ['kitty', '/Applications/kitty.app']);
  assert.deepEqual(host(902), ['tmux', null]);
  assert.deepEqual(host(1002), [null, '/Applications/Cursor.app']);
  assert.deepEqual(host(1102), [null, '/Applications/Ghostty.app']);
  assert.deepEqual(host(1302), [null, null]);
});

test('detectHost gives kitty the pid of the window it launched', () => {
  assert.equal(detectHost(chainOf(table, 802)).windowPid, 801);
});

// fake runner: answers by command, records every call
function fake(answers = {}) {
  const calls = [];
  const run = async (cmd, args) => {
    const line = [cmd, ...args].join(' ');
    calls.push(line);
    if (cmd === 'ps' && args[0] === '-A') return PS;
    for (const [k, v] of Object.entries(answers)) {
      if (line.includes(k)) { if (v instanceof Error) throw v; return typeof v === 'function' ? v(line) : v; }
    }
    return '';
  };
  return { run, calls };
}
const opts = (f, extra = {}) => ({ run: f.run, platform: 'darwin', env: {}, cmuxBin: 'cmux', ...extra });

test('Terminal.app: AppleScript selects the tab whose tty matches, then raises it', async () => {
  const f = fake({ osascript: 'ok' });
  const r = await jumpTo({ pid: 503, name: 'Docs' }, opts(f));
  assert.deepEqual(r, { ok: true, text: 'opened Docs' });
  const script = f.calls.find((c) => c.startsWith('osascript'));
  assert.match(script, /tell application "Terminal"/);
  assert.match(script, /tty of t is "\/dev\/ttys007"/);
  assert.match(script, /set selected of t to true/);
  assert.match(script, /activate/);
});

test('iTerm2: AppleScript selects the session whose tty matches', async () => {
  const f = fake({ osascript: 'ok' });
  const r = await jumpTo({ pid: 602, name: 'Docs' }, opts(f));
  assert.equal(r.ok, true);
  const script = f.calls.find((c) => c.startsWith('osascript'));
  assert.match(script, /tell application "iTerm2"/);
  assert.match(script, /tty of s is "\/dev\/ttys008"/);
  assert.match(script, /tell s to select/);
});

test('an AppleScript terminal that cannot find the tab falls back to raising the app', async () => {
  const f = fake({ osascript: 'missing' });
  const r = await jumpTo({ pid: 503, name: 'Docs' }, opts(f));
  assert.equal(r.ok, true);
  assert.match(r.text, /brought Terminal forward/);
  assert.ok(f.calls.includes('open -a /System/Applications/Utilities/Terminal.app'));
});

test('WezTerm: finds the pane by tty, activates it and raises the app', async () => {
  const list = JSON.stringify([{ pane_id: 3, tty_name: '/dev/ttys001' }, { pane_id: 7, tty_name: '/dev/ttys009' }]);
  const f = fake({ 'cli list': list });
  const r = await jumpTo({ pid: 702, name: 'Docs' }, opts(f));
  assert.equal(r.ok, true);
  assert.ok(f.calls.includes('wezterm cli activate-pane --pane-id 7'));
  assert.ok(f.calls.includes('open -a /Applications/WezTerm.app'));
});

test('kitty: focuses the window by the pid it launched, and explains remote control when off', async () => {
  let f = fake();
  let r = await jumpTo({ pid: 802, name: 'Docs' }, opts(f));
  assert.equal(r.ok, true);
  assert.ok(f.calls.includes('kitten @ focus-window --match pid:801'));
  f = fake({ 'kitten @': new Error('remote control is disabled') });
  r = await jumpTo({ pid: 802, name: 'Docs' }, opts(f));
  assert.equal(r.ok, true);
  assert.match(r.text, /allow_remote_control/);
});

test('cmux: still matched by tty through cmux tree', async () => {
  const tree = JSON.stringify({ windows: [{ ref: 'window:1', workspaces: [{ ref: 'workspace:3', panes: [{ surfaces: [{ ref: 'surface:4', tty: 'ttys004' }] }] }] }] });
  const f = fake({ 'cmux tree': tree });
  const r = await jumpTo({ pid: 1181, name: 'Docs' }, opts(f));
  assert.equal(r.ok, true);
  assert.ok(f.calls.includes('cmux focus-panel --panel surface:4 --workspace workspace:3 --window window:1'));
});

// tmux 3.3 turns tabs in its output into '_', so fields are space-separated, session name last
test('tmux: selects the pane, switches the attached client, then opens the client in its own terminal', async () => {
  const f = fake({
    'list-panes': '/dev/ttys002 @1 %1 work\n/dev/ttys011 @4 %9 my docs\n',
    'list-clients': '/dev/ttys005 905 work\n/dev/ttys007 910 my docs\n',
    osascript: 'ok',
  });
  const r = await jumpTo({ pid: 902, name: 'Docs' }, opts(f, { env: { 902: 'TMUX=/private/tmp/tmux-501/default,900,0' } }));
  assert.equal(r.ok, true);
  assert.ok(f.calls.includes('tmux -S /private/tmp/tmux-501/default switch-client -c /dev/ttys007 -t my docs'));
  assert.ok(f.calls.includes('tmux -S /private/tmp/tmux-501/default select-window -t @4'));
  assert.ok(f.calls.includes('tmux -S /private/tmp/tmux-501/default select-pane -t %9'));
  // the client (pid 910) runs in Terminal.app on ttys007
  assert.ok(f.calls.some((c) => c.includes('tty of t is "/dev/ttys007"')));
});

test('tmux with no client attached says so', async () => {
  const f = fake({ 'list-panes': '/dev/ttys011 @4 %9 docs\n', 'list-clients': '' });
  const r = await jumpTo({ pid: 902, name: 'Docs' }, opts(f));
  assert.equal(r.ok, false);
  assert.match(r.text, /not attached/);
});

test('a terminal with no API gets its app brought forward', async () => {
  const f = fake();
  const r = await jumpTo({ pid: 1102, name: 'Docs' }, opts(f));
  assert.deepEqual(r, { ok: true, text: "brought Ghostty forward (it can't switch tabs from outside)" });
  assert.ok(f.calls.includes('open -a /Applications/Ghostty.app'));
});

test('off macOS, an unknown terminal gets a plain reason', async () => {
  const f = fake();
  const r = await jumpTo({ pid: 1302, name: 'Docs' }, opts(f, { platform: 'linux' }));
  assert.equal(r.ok, false);
  assert.match(r.text, /this terminal can't be switched from outside/);
});

test('chats with no terminal or no process explain themselves', async () => {
  let r = await jumpTo({ jobId: 'abc', name: 'bg' }, opts(fake()));
  assert.match(r.text, /background/);
  r = await jumpTo({ pid: 1201, name: 'sdk' }, opts(fake()));
  assert.match(r.text, /no terminal/);
  r = await jumpTo({ pid: 4242, name: 'gone' }, opts(fake()));
  assert.match(r.text, /no longer running/);
});
