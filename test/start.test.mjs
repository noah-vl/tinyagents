import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hookSource, checkNode, emptyMessage, agentsProblem, HOOKS_REPO } from '../src/start.mjs';

const BIN = path.join(import.meta.dirname, '..', 'bin', 'tinyagents');

test('hooks come from GitHub, unless tinyagents runs from a git clone', () => {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-clone-'));
  fs.mkdirSync(path.join(clone, '.git'));
  assert.equal(hookSource(clone), clone);
  const npmCopy = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-npm-'));
  assert.equal(hookSource(npmCopy), 'noah-vl/tinyagents');
  assert.equal(HOOKS_REPO, 'noah-vl/tinyagents');
});

test('Node older than 22 gets a plain message; 22 and up pass', () => {
  assert.match(checkNode('v20.11.1'), /Node 22 or newer/);
  assert.match(checkNode('v20.11.1'), /v20\.11\.1/);
  assert.equal(checkNode('v22.0.0'), null);
  assert.equal(checkNode('v24.3.0'), null);
});

test('why `claude agents` failed: missing command, or anything else', () => {
  assert.equal(agentsProblem({ code: 'ENOENT' }), 'missing');
  assert.equal(agentsProblem({ code: 1 }), 'failed');
  assert.equal(agentsProblem(null), null);
});

test('the empty screen says why it is empty', () => {
  assert.equal(emptyMessage(null), 'no Claude chats are running');
  assert.match(emptyMessage('missing'), /Claude Code isn't installed/);
  assert.match(emptyMessage('failed'), /claude update/);
});

test('run with its output piped, it says to use a terminal instead of drawing', () => {
  const r = spawnSync(process.execPath, [BIN], { timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(r.status, 1);
  assert.match(r.stderr.toString(), /terminal/);
});

import { hooksTip } from '../src/start.mjs';

test('the hooks tip names the command the user actually has', () => {
  assert.match(hooksTip('/Users/a/.npm/_npx/1f2e/node_modules/@noah-vl/tinyagents'), /npx @noah-vl\/tinyagents install-hooks/);
  assert.match(hooksTip('/usr/local/lib/node_modules/@noah-vl/tinyagents'), /run tinyagents install-hooks/);
});

test('package.json declares no engines: on old Node, npx would otherwise fall back to an older version instead of showing the Node message', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.engines, undefined);
  assert.equal(pkg.bin.tinyagents, 'bin/tinyagents');
});
