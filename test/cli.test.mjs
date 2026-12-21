import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hookSource } from '../src/start.mjs';

const BIN = path.join(import.meta.dirname, '..', 'bin', 'tinyagents');
const REPO = path.resolve(import.meta.dirname, '..');

function fakeClaude() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-cli-'));
  const log = path.join(dir, 'calls.txt');
  fs.writeFileSync(path.join(dir, 'claude'), `#!/bin/sh\necho "$@" >> "${log}"\necho ok\n`, { mode: 0o755 });
  return { dir, log };
}

test('--help lists the commands', () => {
  const r = spawnSync(process.execPath, [BIN, '--help'], { timeout: 10000 });
  assert.equal(r.status, 0);
  assert.match(r.stdout.toString(), /install-hooks/);
  assert.match(r.stdout.toString(), /--demo/);
});

test('install-hooks adds the marketplace, then installs the plugin', () => {
  const { dir, log } = fakeClaude();
  const r = spawnSync(process.execPath, [BIN, 'install-hooks'], { env: { ...process.env, PATH: dir + ':' + process.env.PATH }, timeout: 10000 });
  assert.equal(r.status, 0);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), [`plugin marketplace add ${hookSource(REPO)}`, 'plugin install tinyagents@tinyagents']);
  assert.match(r.stdout.toString(), /reload-plugins/);
});

test('uninstall-hooks removes the plugin', () => {
  const { dir, log } = fakeClaude();
  const r = spawnSync(process.execPath, [BIN, 'uninstall-hooks'], { env: { ...process.env, PATH: dir + ':' + process.env.PATH }, timeout: 10000 });
  assert.equal(r.status, 0);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), ['plugin uninstall tinyagents']);
});

test('statusline saves the limits Claude Code sends and prints them, or runs your own status line instead', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'av-sl-'));
  const soon = Math.floor(Date.now() / 1000) + 3600;
  const input = JSON.stringify({ cwd: '/x', rate_limits: { five_hour: { used_percentage: 48, resets_at: soon }, seven_day: { used_percentage: 21.4, resets_at: soon + 86400 } } });
  const env = { ...process.env, TINYAGENTS_HOME: home };
  const r = spawnSync(process.execPath, [BIN, 'statusline'], { input, env, timeout: 10000 });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString().trim(), '5h 48% · week 21%');
  assert.ok(fs.existsSync(path.join(home, 'limits.json')));
  const own = spawnSync(process.execPath, [BIN, 'statusline', '--', 'cat'], { input, env, timeout: 10000 });
  assert.equal(own.stdout.toString(), input, 'your own command gets the same input and its output is printed as is');
  const none = spawnSync(process.execPath, [BIN, 'statusline'], { input: '{}', env, timeout: 10000 });
  assert.equal(none.status, 0);
});

test('statusline --quiet saves the limits but prints nothing', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'av-sq-'));
  const soon = Math.floor(Date.now() / 1000) + 3600;
  const input = JSON.stringify({ rate_limits: { five_hour: { used_percentage: 48, resets_at: soon } } });
  const r = spawnSync(process.execPath, [BIN, 'statusline', '--quiet'], { input, env: { ...process.env, TINYAGENTS_HOME: home }, timeout: 10000 });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString(), '');
  assert.ok(fs.existsSync(path.join(home, 'limits.json')));
});

function installedCopy() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'av-inst-'));
  for (const d of ['bin', 'src']) fs.cpSync(path.join(REPO, d), path.join(root, d), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'package.json'), path.join(root, 'package.json'));
  return root;
}

test('update reinstalls the package and refreshes the hooks plugin', () => {
  const { dir, log } = fakeClaude();
  fs.writeFileSync(path.join(dir, 'npm'), `#!/bin/sh\necho "npm $@" >> "${log}"\n`, { mode: 0o755 });
  const root = installedCopy();
  const r = spawnSync(process.execPath, [path.join(root, 'bin', 'tinyagents'), 'update'], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, timeout: 20000 });
  assert.equal(r.status, 0, r.stderr.toString());
  const calls = fs.readFileSync(log, 'utf8');
  assert.match(calls, /npm install -g @noah-vl\/tinyagents@latest/);
  assert.match(calls, /plugin marketplace update tinyagents/);
  assert.match(calls, /plugin update tinyagents@tinyagents/);
});

test('update in a git clone says to pull instead', () => {
  const r = spawnSync(process.execPath, [BIN, 'update'], { timeout: 10000 });
  assert.equal(r.status, 1);
  assert.match(r.stdout.toString() + r.stderr.toString(), /git pull/);
});

test('statusline -- runs your own command as given, even with spaces in its path', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av sp-'));
  const script = path.join(dir, 'my status.sh');
  fs.writeFileSync(script, '#!/bin/sh\necho "mine: $1"\n', { mode: 0o755 });
  const r = spawnSync(process.execPath, [BIN, 'statusline', '--', script, 'a b'], { input: '{}', env: { ...process.env, TINYAGENTS_HOME: dir }, timeout: 10000 });
  assert.equal(r.stdout.toString().trim(), 'mine: a b');
});

test('a failed update prints its error once', () => {
  const root = installedCopy(), bin = fs.mkdtempSync(path.join(os.tmpdir(), 'av-npm-'));
  fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\necho "boom failed" >&2\nexit 1\n', { mode: 0o755 });
  const r = spawnSync(process.execPath, [path.join(root, 'bin', 'tinyagents'), 'update'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(r.status, 1);
  assert.equal((r.stdout.toString() + r.stderr.toString()).split('boom failed').length - 1, 1);
});
