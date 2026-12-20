import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseKeys } from '../src/input.mjs';

test('glued key presses are split into single keys', () => {
  assert.deepEqual(parseKeys('\x1b[A\x1b[<64;10;5Mq'), ['\x1b[A', '\x1b[<64;10;5M', 'q']);
});

test('a lone escape stays a key', () => {
  assert.deepEqual(parseKeys('\x1b'), ['\x1b']);
});
