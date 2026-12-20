import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRADES, pickTrade } from '../src/trades.mjs';

test('there are twelve named trades in a fixed order', () => {
  assert.deepEqual(TRADES.map((t) => t.name), ['mining', 'painting', 'typing', 'reading', 'playing ball', 'gardening', 'fishing', 'smithing', 'cooking', 'knitting', 'sweeping', 'stargazing']);
  for (const t of TRADES) { assert.equal(typeof t.draw, 'function'); assert.equal(typeof t.pose, 'function'); }
});

test('pickTrade is stable for a key', () => {
  assert.equal(pickTrade('abc', new Set()), pickTrade('abc', new Set()));
});

test('pickTrade avoids trades in use', () => {
  const used = new Set([...Array(12).keys()].filter((i) => i !== 7));
  assert.equal(pickTrade('abc', used), 7);
});
