import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newTotals, openTranscript, readNew, listHelpers, describe, idKey } from '../src/transcript.mjs';

const FIX = path.join(import.meta.dirname, 'fixtures');
function copy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-t-'));
  fs.cpSync(FIX, dir, { recursive: true });
  return path.join(dir, 'session.jsonl');
}
const line = (o) => JSON.stringify(o) + '\n';
const asst = (id, out, content = []) => line({ type: 'assistant', timestamp: '2026-12-18T10:10:00Z', message: { id, usage: { output_tokens: out }, content } });

test('openTranscript reads totals, memory, recap and the latest action', () => {
  const t = newTotals();
  assert.ok(openTranscript(copy(), t));
  assert.equal(t.out, 150);
  assert.equal(t.ctx, 200000);
  assert.equal(t.compactAt, 340000);
  assert.equal(t.compactions, 1);
  assert.equal(t.turns, 2);
  assert.equal(t.turnMs, 4000);
  assert.equal(t.recap, 'Built the crawler. Next, add tests.');
  assert.equal(t.model, 'claude-opus-5-5');
  assert.equal(t.branch, 'main');
  assert.equal(t.actions.at(-1).text, 'editing crawler.ts');
  assert.equal(t.actions.at(-1).tool, 'Edit');
});

test('readNew counts only new messages', () => {
  const f = copy(), t = newTotals(), tail = openTranscript(f, t);
  fs.appendFileSync(f, asst('msg_2', 50) + asst('msg_3', 7));
  readNew(tail, t);
  assert.equal(t.out, 157);
});

test('a line written in two halves is counted once', () => {
  const f = copy(), t = newTotals(), tail = openTranscript(f, t);
  const l = asst('msg_4', 11);
  fs.appendFileSync(f, l.slice(0, 20)); readNew(tail, t);
  fs.appendFileSync(f, l.slice(20)); readNew(tail, t);
  assert.equal(t.out, 161);
});

test('a truncated and regrown file does not throw', () => {
  const f = copy(), t = newTotals(), tail = openTranscript(f, t);
  fs.writeFileSync(f, '');
  assert.doesNotThrow(() => readNew(tail, t));
  fs.appendFileSync(f, asst('msg_5', 3));
  assert.doesNotThrow(() => readNew(tail, t));
  assert.equal(t.out, 153);
});

test('a tool call stays pending until its result arrives', () => {
  const f = copy(), t = newTotals(), tail = openTranscript(f, t);
  assert.equal(t.pending?.tool, 'Edit');
  fs.appendFileSync(f, line({ type: 'user', timestamp: '2026-12-18T10:11:00Z', message: { content: [{ type: 'tool_result', tool_use_id: 'tu_1' }] } }));
  readNew(tail, t);
  assert.equal(t.pending, null);
});

test('listHelpers reads the subagent folder', () => {
  const hs = listHelpers(copy());
  assert.equal(hs.length, 1);
  assert.equal(hs[0].id, 'a1');
  assert.equal(hs[0].desc, 'fetch product feeds');
  assert.equal(hs[0].finished, false);
});

test('describe puts tool calls in plain words', () => {
  assert.equal(describe({ name: 'mcp__claude-in-chrome__navigate' }), 'using Chrome');
  assert.equal(describe({ name: 'Bash', input: { description: 'Run tests' } }), 'run tests');
});

test('idKey returns a number', () => {
  assert.equal(typeof idKey('msg_1'), 'number');
  assert.notEqual(idKey('msg_1'), idKey('msg_2'));
});

test('a transcript replaced by something unreadable does not throw', () => {
  const f = copy(), t = newTotals(), tail = openTranscript(f, t);
  fs.rmSync(f); fs.mkdirSync(f);
  assert.doesNotThrow(() => readNew(tail, t));
  assert.equal(openTranscript(f, newTotals()), null);
});

// a transcript with every kind of line the totals pass cares about, plus a big tool result
function richTranscript() {
  const L = [];
  const asst = (id, out, extra = '') => JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T00:00:00Z', message: { id, model: 'm', content: [{ type: 'tool_use', id: 'tu_' + id, name: 'Read', input: { file_path: '/a/b.txt' } }], usage: { input_tokens: 5, cache_read_input_tokens: 100, output_tokens: out } }, extra });
  L.push(asst('msg_1', 10));
  L.push(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu_msg_1', content: 'x'.repeat(5000) + ' "output_tokens":999 ' }] } }));
  L.push(asst('msg_1', 10)); // the same message streamed twice counts once
  L.push(JSON.stringify({ type: 'system', subtype: 'compact_boundary', compactMetadata: { preTokens: 300000 } }));
  L.push(asst('msg_2', 20, 'é'.repeat(3000)));
  L.push(JSON.stringify({ type: 'system', subtype: 'turn_duration', durationMs: 4000 }));
  L.push(JSON.stringify({ type: 'system', subtype: 'compact_boundary', compactMetadata: { preTokens: 350000 } }));
  L.push(asst('msg_3', 30));
  L.push(JSON.stringify({ type: 'system', subtype: 'turn_duration', durationMs: 6000 }));
  return L.join('\n') + '\n';
}

test('the totals are the same whatever the chunk size, even when lines cross chunk edges', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tr-'));
  const f = path.join(dir, 's.jsonl');
  fs.writeFileSync(f, richTranscript());
  const pick = (t) => [t.out, t.compactions, t.compactAt, t.turns, t.turnMs, t.ctx];
  const want = [60, 2, 350000, 2, 10000, 105];
  for (const chunk of [7, 64, 333, 1000, 8 << 20]) {
    const t = newTotals();
    const tail = openTranscript(f, t, null, { chunk });
    assert.deepEqual(pick(t), want, 'chunk ' + chunk);
    assert.equal(tail.off, fs.statSync(f).size);
  }
});

test('a half-written last line is left for readNew, not counted early', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tr-'));
  const f = path.join(dir, 's.jsonl');
  const full = richTranscript(), cut = full.length - 20;
  fs.writeFileSync(f, full.slice(0, cut));
  const t = newTotals();
  const tail = openTranscript(f, t, null, { chunk: 100 });
  assert.equal(t.turns, 1);
  fs.appendFileSync(f, full.slice(cut));
  readNew(tail, t);
  assert.equal(t.turns, 2);
});

test('totalsOnly counts a finished helper without reading its recent steps', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tr-'));
  const f = path.join(dir, 'agent-x.jsonl');
  fs.writeFileSync(f, richTranscript());
  const t = newTotals(), h = { out: 0, actions: [] };
  openTranscript(f, t, h, { totalsOnly: true });
  assert.equal(h.out, 60);
  assert.equal(t.out, 60);
  assert.equal(h.actions.length, 0);
});

import { BUCKET_MS } from '../src/transcript.mjs';

test('tokens written land in 5-minute buckets by message time, from the first scan and from new lines', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-h-')), f = path.join(dir, 's.jsonl');
  const at = (id, out, ts) => line({ type: 'assistant', timestamp: ts, message: { id, usage: { output_tokens: out }, content: [] } });
  fs.writeFileSync(f, at('msg_a', 10, '2026-12-18T10:01:00Z') + at('msg_b', 20, '2026-12-18T10:04:00Z') + at('msg_a', 10, '2026-12-18T10:06:00Z') + at('msg_c', 5, '2026-12-18T10:06:00Z'));
  const t = newTotals(), tail = openTranscript(f, t, null, { chunk: 64 });
  const b = (iso) => Math.floor(Date.parse(iso) / BUCKET_MS);
  assert.equal(BUCKET_MS, 5 * 60_000);
  assert.equal(t.hist.get(b('2026-12-18T10:00:00Z')), 30);
  assert.equal(t.hist.get(b('2026-12-18T10:05:00Z')), 5);
  fs.appendFileSync(f, at('msg_d', 7, '2026-12-18T10:07:00Z'));
  readNew(tail, t);
  assert.equal(t.hist.get(b('2026-12-18T10:05:00Z')), 12);
});
