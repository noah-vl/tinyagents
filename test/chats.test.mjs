import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ChatStore } from '../src/chats.mjs';

const tradesFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-c-')), 'trades.json');
const row = (pid, sessionId, extra = {}) => ({ pid, sessionId, kind: 'interactive', name: 'Chat ' + pid, status: 'idle', cwd: '/x', ...extra });

test('a terminal keeps its character across a new session id', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.updateList([row(1, 'a')], 0);
  const c = s.get('pid:1');
  c.totals.out = 500;
  const trade = c.trade, totals = c.totals;
  s.updateList([row(1, 'b')], 1);
  assert.equal(s.list().length, 1);
  assert.equal(s.get('pid:1').trade, trade);
  assert.equal(s.get('pid:1').totals, totals);
  assert.equal(s.get('pid:1').totals.out, 500);
  s.applyEvents([{ t: 2, event: 'Stop', session_id: 'a' }]);
  assert.equal(s.get('pid:1').hook.seen, false);
  s.applyEvents([{ t: 3, event: 'Stop', session_id: 'b' }]);
  assert.equal(s.get('pid:1').hook.state, 'done');
});

test('a new session resets that session\'s recap, actions and hook state', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.updateList([row(1, 'a')], 0);
  s.applyEvents([{ t: 1, event: 'Stop', session_id: 'a' }]);
  const c = s.get('pid:1');
  c.totals.recap = 'old'; c.totals.actions.push({ t: 1, text: 'x' });
  s.updateList([row(1, 'b')], 2);
  assert.equal(c.totals.recap, '');
  assert.equal(c.totals.actions.length, 0);
  assert.equal(c.hook.seen, false);
});

test('events for unknown sessions are ignored', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  assert.doesNotThrow(() => s.applyEvents([{ t: 1, event: 'Stop', session_id: 'zzz' }]));
});

test('a failed poll keeps the chats; a list without a chat removes it', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.updateList([row(1, 'a'), row(2, 'b')], 0);
  s.updateList(null, 1);
  assert.equal(s.list().length, 2);
  s.updateList([row(2, 'b')], 2);
  assert.deepEqual(s.list().map((c) => c.key), ['pid:2']);
});

test('background chats are keyed by job id and blocked ones need you', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.updateList([{ id: 'job1', sessionId: 'x', kind: 'background', name: 'Bg', state: 'blocked' }], 0);
  const c = s.get('job:job1');
  c.blockedSince = 0; c.question = 'restart?';
  assert.equal(c.view(1000).state, 'needs');
  assert.equal(c.view(1000).question, 'restart?');
});

test('trades are saved and differ between chats', () => {
  const f = tradesFile();
  const s = new ChatStore({ tradesFile: f });
  s.updateList([row(1, 'a'), row(2, 'b'), row(3, 'c')], 0);
  const t = s.list().map((c) => c.trade);
  assert.equal(new Set(t).size, 3);
  const s2 = new ChatStore({ tradesFile: f });
  s2.updateList([row(1, 'a'), row(2, 'b'), row(3, 'c')], 0);
  assert.deepEqual(s2.list().map((c) => c.trade), t);
});

test('a busy chat with a stuck Edit needs you via the fallback', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.updateList([row(1, 'a', { status: 'busy' })], 0);
  const c = s.get('pid:1');
  c.statusSince = 0; c.totals.pending = { id: 't', tool: 'Edit', t: 0 };
  assert.equal(c.view(8000).state, 'needs');
});

test('a chat whose session had a trade in the spike keeps it', () => {
  const s = new ChatStore({ tradesFile: tradesFile(), legacyTrades: { a: 9 } });
  s.updateList([row(1, 'a'), row(2, 'zz')], 0);
  assert.equal(s.get('pid:1').trade, 9);
  assert.notEqual(s.get('pid:2').trade, 9);
});

test('events that arrive before their chat is listed are applied once it is', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.applyEvents([{ t: 1, event: 'Stop', session_id: 'a' }]);
  s.updateList([row(1, 'a')], 2);
  assert.equal(s.get('pid:1').hook.state, 'done');
});

test('events for sessions that never show up are dropped after a few lists', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.applyEvents([{ t: 1, event: 'Stop', session_id: 'gone' }]);
  for (let i = 0; i < 3; i++) s.updateList([row(1, 'a')], i);
  assert.equal(s.pending.length, 0);
});

test('after /clear, old helpers finish and memory starts empty', () => {
  const s = new ChatStore({ tradesFile: tradesFile() });
  s.updateList([row(1, 'a')], 0);
  const c = s.get('pid:1');
  c.helpers.set('h', { id: 'h', active: true, leaving: 0, tail: {} });
  Object.assign(c.totals, { ctx: 300000, compactAt: 340000 });
  s.updateList([row(1, 'b')], 5);
  assert.equal(c.helpers.get('h').active, false);
  assert.equal(c.done, 1);
  assert.equal(c.totals.ctx, 0);
  assert.equal(c.totals.compactAt, 0);
});

test('a closed chat keeps its usage bars in the graph', () => {
  const s = new ChatStore({ tradesFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-u-')), 't.json') });
  s.updateList([{ sessionId: 'a', pid: 1, name: 'A', kind: 'interactive', status: 'idle' }], 1000);
  s.list()[0].totals.hist.set(7, 100);
  s.updateList([], 2000);
  assert.equal(s.list().length, 0);
  assert.deepEqual(s.usageHists().map((h) => h.get(7)), [100]);
});

test('events that arrive before the chat list keep the newest, so a chat waiting on you shows it', () => {
  const s = new ChatStore({ tradesFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-ev-')), 't.json') });
  const evs = Array.from({ length: 25000 }, (_, i) => ({ t: i, event: 'PreToolUse', tool_name: 'Read', session_id: 'a' }));
  evs.push({ t: 25000, event: 'PermissionRequest', tool_name: 'Bash', session_id: 'a' });
  s.applyEvents(evs);
  s.updateList([{ sessionId: 'a', pid: 1, name: 'A', kind: 'interactive', status: 'busy' }], 26000);
  assert.equal(s.list()[0].hook.state, 'needs');
});

test('a closed chat resumed in a new tab is not counted twice in the graph', () => {
  const s = new ChatStore({ tradesFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-rs-')), 't.json') });
  s.updateList([{ sessionId: 'a', pid: 1, name: 'A', kind: 'interactive', status: 'idle' }], 1000);
  s.list()[0].totals.hist.set(7, 100);
  s.updateList([], 2000);
  s.updateList([{ sessionId: 'a', pid: 2, name: 'A', kind: 'interactive', status: 'idle' }], 3000);
  s.list()[0].totals.hist.set(7, 100);
  assert.equal(s.usageHists().reduce((a, h) => a + (h.get(7) || 0), 0), 100);
});

test('only statuses that mean waiting show as needs you; a status Claude Code adds later shows as idle', () => {
  const s = new ChatStore({ tradesFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-st-')), 't.json') });
  const st = (status) => { s.updateList([{ sessionId: 'x', pid: 9, name: 'X', kind: 'interactive', status }], 1000); return s.list()[0].status; };
  assert.equal(st('blocked'), 'needs');
  assert.equal(st('waiting'), 'needs');
  assert.equal(st('needs_input'), 'needs');
  assert.equal(st('archived'), 'idle');
  assert.equal(st('busy'), 'working');
});
