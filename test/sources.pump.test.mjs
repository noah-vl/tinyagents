import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pumpEvents } from '../src/sources.mjs';
import { createEventsReader } from '../src/events.mjs';
import { ChatStore } from '../src/chats.mjs';

test('events written just before a trim still reach the chat', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-p-'));
  const file = path.join(dir, 'events.jsonl');
  const store = new ChatStore({ tradesFile: path.join(dir, 't.json') });
  store.updateList([{ pid: 1, sessionId: 'a', kind: 'interactive', status: 'busy' }], 0);
  const reader = createEventsReader(file);
  let s = ''; for (let i = 0; i < 50; i++) s += JSON.stringify({ t: i, event: 'PreToolUse', tool_name: 'Read', session_id: 'x' }) + '\n';
  fs.writeFileSync(file, s);
  pumpEvents(store, reader, file, 0);
  fs.appendFileSync(file, JSON.stringify({ t: 99, event: 'Stop', session_id: 'a' }) + '\n');
  pumpEvents(store, reader, file, 1000);
  assert.equal(store.get('pid:1').hook.state, 'done');
});
