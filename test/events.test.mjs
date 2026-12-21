import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEventsReader, trimEvents } from '../src/events.mjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-e-')), 'events.jsonl');
const ev = (n) => JSON.stringify({ t: n, event: 'Stop', session_id: 's' + n }) + '\n';

test('a missing file gives no events', () => {
  assert.deepEqual(createEventsReader(tmp()).poll(), []);
});

test('an empty file gives no events', () => {
  const f = tmp(); fs.writeFileSync(f, '');
  assert.deepEqual(createEventsReader(f).poll(), []);
});

test('reads complete lines, then the rest of a half-written one', () => {
  const f = tmp(), r = createEventsReader(f);
  const half = ev(3);
  fs.writeFileSync(f, ev(1) + ev(2) + half.slice(0, 10));
  assert.deepEqual(r.poll().map((e) => e.t), [1, 2]);
  fs.appendFileSync(f, half.slice(10));
  assert.deepEqual(r.poll().map((e) => e.t), [3]);
});

test('a bad line is skipped', () => {
  const f = tmp(); fs.writeFileSync(f, ev(1) + '{nope\n' + ev(2));
  assert.deepEqual(createEventsReader(f).poll().map((e) => e.t), [1, 2]);
});

test('a replaced, shorter file is not replayed', () => {
  const f = tmp(), r = createEventsReader(f);
  fs.writeFileSync(f, ev(1) + ev(2) + ev(3));
  r.poll();
  const g = f + '.tmp'; fs.writeFileSync(g, ev(3)); fs.renameSync(g, f);
  assert.deepEqual(r.poll(), []);
  fs.appendFileSync(f, ev(4));
  assert.deepEqual(r.poll().map((e) => e.t), [4]);
});

test('trimEvents keeps the newest half at a line boundary', () => {
  const f = tmp();
  let s = ''; for (let i = 0; i < 40; i++) s += ev(1000 + i);
  fs.writeFileSync(f, s);
  assert.ok(s.length > 1000);
  assert.equal(trimEvents(f, 500), true);
  const out = fs.readFileSync(f, 'utf8');
  assert.ok(out.length < 600);
  assert.equal(out[0], '{');
  assert.ok(out.endsWith(ev(1039)));
  assert.equal(trimEvents(f, 500), false);
});

test('events written just before a trim are still read once, and nothing twice', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'av-race-')), 'events.jsonl');
  const ln = (t) => JSON.stringify({ t, event: 'Stop', session_id: 's' }) + '\n';
  fs.writeFileSync(file, ln(1) + ln(2));
  const r = createEventsReader(file);
  assert.deepEqual(r.poll().map((e) => e.t), [1, 2]);
  // the hook appends 3, then a trim replaces the file with its newest lines (2 and 3)
  const tmp = file + '.x';
  fs.writeFileSync(tmp, ln(2) + ln(3));
  fs.renameSync(tmp, file);
  assert.deepEqual(r.poll().map((e) => e.t), [3]);
  fs.appendFileSync(file, ln(4));
  assert.deepEqual(r.poll().map((e) => e.t), [4]);
});
