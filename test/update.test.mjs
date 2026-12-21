import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isNewer, checkForUpdate, installKind, updateNotice } from '../src/update.mjs';

test('isNewer compares versions number by number', () => {
  assert.equal(isNewer('0.1.10', '0.1.9'), true);
  assert.equal(isNewer('0.2.0', '0.1.9'), true);
  assert.equal(isNewer('0.1.2', '0.1.2'), false);
  assert.equal(isNewer('0.1.1', '0.1.2'), false);
  assert.equal(isNewer('garbage', '0.1.2'), false);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'av-up-'));

test('checks npm at most once a day and remembers the answer', async () => {
  const dir = tmp(); let calls = 0;
  const fetchLatest = async () => { calls++; return '0.1.3'; };
  const day = 86_400_000;
  assert.equal(await checkForUpdate({ dir, current: '0.1.2', now: 1000, fetchLatest }), '0.1.3');
  assert.equal(await checkForUpdate({ dir, current: '0.1.2', now: 1000 + day / 2, fetchLatest }), '0.1.3');
  assert.equal(calls, 1, 'second check within a day uses the saved answer');
  await checkForUpdate({ dir, current: '0.1.2', now: 1000 + day + 1, fetchLatest });
  assert.equal(calls, 2);
  assert.equal(await checkForUpdate({ dir, current: '0.1.3', now: 1000 + day + 2, fetchLatest }), null, 'already up to date');
});

test('a failed or switched-off check stays silent', async () => {
  assert.equal(await checkForUpdate({ dir: tmp(), current: '0.1.2', now: 1, fetchLatest: async () => { throw new Error('offline'); } }), null);
  let called = false;
  assert.equal(await checkForUpdate({ dir: tmp(), current: '0.1.2', now: 1, off: true, fetchLatest: async () => { called = true; return '9.9.9'; } }), null);
  assert.equal(called, false);
});

test('the notice says how to update for each kind of install', () => {
  assert.equal(installKind('/home/u/.npm/_npx/abc/node_modules/@noah-vl/tinyagents'), 'npx');
  assert.equal(installKind('/usr/local/lib/node_modules/@noah-vl/tinyagents'), 'global');
  const repo = tmp(); fs.mkdirSync(path.join(repo, '.git'));
  assert.equal(installKind(repo), 'clone');
  assert.equal(updateNotice('0.1.3', 'global'), '0.1.3 available · run tinyagents update');
  assert.equal(updateNotice('0.1.3', 'npx'), '0.1.3 available · start it again to get it');
  assert.equal(updateNotice('0.1.3', 'clone'), null);
  assert.equal(updateNotice(null, 'global'), null);
});

test('pnpm dlx, bunx and yarn dlx count as one-off runs, like npx', () => {
  assert.equal(installKind('/home/u/.cache/pnpm/dlx/abc/node_modules/@noah-vl/tinyagents'), 'npx');
  assert.equal(installKind('/home/u/.bun/install/cache/@noah-vl/tinyagents@0.1.3'), 'npx');
  assert.equal(installKind('/tmp/xfs-1234/dlx-5678/node_modules/@noah-vl/tinyagents'), 'npx');
});

test('the hooks plugin carries the same version as the package, so claude plugin update picks up new hooks', () => {
  const root = path.join(import.meta.dirname, '..');
  const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'plugin', '.claude-plugin', 'plugin.json'), 'utf8')).version, v);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'marketplace.json'), 'utf8')).plugins[0].version, v);
});
