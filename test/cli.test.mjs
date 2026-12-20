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
