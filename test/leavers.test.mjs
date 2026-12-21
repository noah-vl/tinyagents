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

import { reselect } from '../src/leavers.mjs';

test('the selection stays on its chat when an earlier one closes, and clears when its own chat is gone', () => {
  const a = { key: 'a' }, b = { key: 'b' }, c = { key: 'c' };
  assert.equal(reselect([a, b, c], [b, c], 2), 1, 'still c');
  assert.equal(reselect([a, b, c], [a, c], 1), -1, 'b closed: nothing selected, not c');
  assert.equal(reselect([a, b], [a, b, c], 1), 1);
  assert.equal(reselect([a, b], [a, b], -1), -1);
  const ghost = Object.create(b);
  assert.equal(reselect([a, b], [a, ghost], 1), 1, 'a leaving chat keeps the selection until it has gone');
});
