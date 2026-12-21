import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('TINYAGENTS_HOME and TINYAGENTS_CLAUDE override the default folders', () => {
  const out = execFileSync(process.execPath, ['-e', "import('./src/paths.mjs').then(p => console.log(p.HOME_DIR + '|' + p.CLAUDE_DIR))"], { env: { ...process.env, TINYAGENTS_HOME: '/tmp/av-x', TINYAGENTS_CLAUDE: '/tmp/cl-x' } }).toString().trim();
  assert.equal(out, '/tmp/av-x|/tmp/cl-x');
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrateHome } from '../src/paths.mjs';

test('migrateHome moves the old ~/.agentviz folder to the new one, keeping its files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-mig-'));
  const oldDir = path.join(root, '.agentviz'), newDir = path.join(root, '.tinyagents');
  fs.mkdirSync(oldDir); fs.writeFileSync(path.join(oldDir, 'trades.json'), '{"a":3}');
  assert.equal(migrateHome(oldDir, newDir), true);
  assert.equal(fs.readFileSync(path.join(newDir, 'trades.json'), 'utf8'), '{"a":3}');
  assert.equal(fs.existsSync(oldDir), false);
});

test('migrateHome does nothing when there is no old folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-mig-'));
  assert.equal(migrateHome(path.join(root, '.agentviz'), path.join(root, '.tinyagents')), false);
});

test('when hooks already made the new folder, migrateHome moves over the files it lacks and keeps its own', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-mig-'));
  const oldDir = path.join(root, '.agentviz'), newDir = path.join(root, '.tinyagents');
  fs.mkdirSync(oldDir); fs.mkdirSync(newDir);
  fs.writeFileSync(path.join(oldDir, 'trades.json'), '{"a":3}');
  fs.writeFileSync(path.join(oldDir, 'events.jsonl'), 'old\n');
  fs.writeFileSync(path.join(newDir, 'events.jsonl'), 'new\n');
  assert.equal(migrateHome(oldDir, newDir), true);
  assert.equal(fs.readFileSync(path.join(newDir, 'trades.json'), 'utf8'), '{"a":3}');
  assert.equal(fs.readFileSync(path.join(newDir, 'events.jsonl'), 'utf8'), 'new\n');
  assert.equal(fs.existsSync(path.join(oldDir, 'trades.json')), false);
});

test('ensureHome makes the data folder private, also when it already exists', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'av-eh-'));
  fs.chmodSync(home, 0o755);
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['-e', "import('" + path.join(import.meta.dirname, '..', 'src', 'paths.mjs') + "').then((m) => m.ensureHome())"], { env: { ...process.env, TINYAGENTS_HOME: home } });
  assert.equal(r.status, 0, r.stderr.toString());
  assert.equal(fs.statSync(home).mode & 0o777, 0o700);
});
