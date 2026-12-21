import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Leavers, LEAVE_MS } from '../src/leavers.mjs';

const chat = (key) => ({ key, name: key, view: () => ({ state: 'idle', since: 0 }) });

test('a chat that closes stays in its place for a moment as "leaving", then goes', () => {
  const L = new Leavers();
  const a = chat('a'), b = chat('b'), c = chat('c');
  assert.deepEqual(L.apply([a, b, c], 0).map((x) => x.key), ['a', 'b', 'c']);
  const mid = L.apply([a, c], 1000);
  assert.deepEqual(mid.map((x) => x.key), ['a', 'b', 'c'], 'b keeps its place');
  assert.equal(mid[1].view(1000).state, 'leaving');
  assert.equal(mid[1].name, 'b', 'still knows its name');
  assert.deepEqual(L.apply([a, c], 1000 + LEAVE_MS + 10).map((x) => x.key), ['a', 'c']);
});

test('a chat that comes back is not shown twice', () => {
  const L = new Leavers();
  const a = chat('a'), b = chat('b');
  L.apply([a, b], 0); L.apply([a], 100);
  assert.deepEqual(L.apply([a, b], 200).map((x) => x.key), ['a', 'b']);
});
