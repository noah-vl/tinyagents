import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pollAgents, sessionsFingerprint, shouldPollAgents } from '../src/sources.mjs';

function fakeBin(body) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-s-')), 'claude');
  fs.writeFileSync(f, '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  return f;
}

test('pollAgents returns null when the output is not JSON', async () => {
  assert.equal(await pollAgents(fakeBin('echo oops')), null);
});

test('pollAgents returns null when the command fails', async () => {
  assert.equal(await pollAgents(fakeBin('exit 3')), null);
});

test('pollAgents returns the rows', async () => {
  assert.deepEqual(await pollAgents(fakeBin(`echo '[{"pid":1,"sessionId":"a"}]'`)), [{ pid: 1, sessionId: 'a' }]);
});

test('pollAgents reports why it failed: a missing command, or a failing one, and clears it on success', async () => {
  let seen = 'unset';
  await pollAgents('/nonexistent/claude-xyz', (p) => { seen = p; });
  assert.equal(seen, 'missing');
  await pollAgents(fakeBin('exit 3'), (p) => { seen = p; });
  assert.equal(seen, 'failed');
  await pollAgents(fakeBin(`echo '[]'`), (p) => { seen = p; });
  assert.equal(seen, null);
});


test('the sessions fingerprint changes when a chat starts, ends or changes status, and only then', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-fp-'));
  fs.mkdirSync(path.join(dir, 'sessions')); fs.mkdirSync(path.join(dir, 'jobs', 'j1'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sessions', '1.json'), '{}');
  fs.writeFileSync(path.join(dir, 'jobs', 'j1', 'state.json'), '{}');
  const a = sessionsFingerprint(dir);
  assert.equal(sessionsFingerprint(dir), a);
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(path.join(dir, 'sessions', '1.json'), later, later);
  const b = sessionsFingerprint(dir);
  assert.notEqual(b, a);
  fs.writeFileSync(path.join(dir, 'sessions', '2.json'), '{}');
  assert.notEqual(sessionsFingerprint(dir), b);
  const c = sessionsFingerprint(dir);
  fs.utimesSync(path.join(dir, 'jobs', 'j1', 'state.json'), later, new Date(Date.now() + 9000));
  assert.notEqual(sessionsFingerprint(dir), c);
});

test('claude agents runs when the fingerprint changes, at most once a second, and every 15 s regardless', () => {
  assert.equal(shouldPollAgents({ fp: 'a', lastFp: 'a', now: 10_000, lastPoll: 5_000 }), false);
  assert.equal(shouldPollAgents({ fp: 'b', lastFp: 'a', now: 10_000, lastPoll: 5_000 }), true);
  assert.equal(shouldPollAgents({ fp: 'b', lastFp: 'a', now: 10_000, lastPoll: 9_500 }), false);
  assert.equal(shouldPollAgents({ fp: 'a', lastFp: 'a', now: 20_001, lastPoll: 5_000 }), true);
});

import { createAgentsPoller } from '../src/sources.mjs';

test('a change seen while claude agents is still running is polled once that run ends', async () => {
  let fp = 'a', now = 0, runs = 0, release;
  const poll = () => { runs++; return new Promise((r) => { release = r; }); };
  const p = createAgentsPoller({ fingerprint: () => fp, poll, clock: () => now });
  p.tick();                    // first run starts
  assert.equal(runs, 1);
  now = 2000; fp = 'b';        // a chat starts while it is still running
  p.tick();
  assert.equal(runs, 1);       // not a second run at the same time
  release([]); await new Promise((r) => setImmediate(r));
  now = 3000;
  p.tick();                    // the next tick sees the change it missed
  assert.equal(runs, 2);
});

import { pollHelpers } from '../src/sources.mjs';
import { newTotals, listHelpers } from '../src/transcript.mjs';

function chatWithHelper(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-hb-')), t = path.join(dir, 's.jsonl');
  fs.writeFileSync(t, '');
  fs.mkdirSync(path.join(dir, 's', 'subagents'), { recursive: true });
  const line = JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { id: 'msg_' + dir.slice(-6), usage: { output_tokens: 1 }, content: [] } }) + '\n';
  fs.writeFileSync(path.join(dir, 's', 'subagents', 'agent-h1.jsonl'), line + ' '.repeat(Math.max(0, bytes - line.length)) + '\n');
  return { transcript: t, totals: newTotals(), helpers: new Map(), done: 0 };
}

test('the helper read budget is shared by all chats in a tick, so startup never reads chats x 48 MB at once', () => {
  const a = chatWithHelper(300), b = chatWithHelper(300), budget = { left: 250 };
  pollHelpers(a, Date.now(), budget);
  pollHelpers(b, Date.now(), budget);
  assert.equal(a.helpers.size, 1);
  assert.equal(b.helpers.size, 0, 'the second chat waits for the next tick');
  pollHelpers(b, Date.now(), { left: 400 });
  assert.equal(b.helpers.size, 1);
});

test('listHelpers skips reading the details of helpers already known to be finished', () => {
  const c = chatWithHelper(10);
  const meta = path.join(path.dirname(c.transcript), 's', 'subagents', 'agent-h1.meta.json');
  fs.writeFileSync(meta, JSON.stringify({ description: 'Review diff' }));
  assert.equal(listHelpers(c.transcript)[0].desc, 'Review diff');
  assert.equal(listHelpers(c.transcript, (id) => id === 'h1')[0].desc, undefined);
});
