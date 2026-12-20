import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findTab } from '../src/jump.mjs';

const tree = JSON.parse(fs.readFileSync(new URL('./fixtures/cmux-tree.json', import.meta.url), 'utf8'));

test('findTab finds the window, workspace and tab that own a tty', () => {
  assert.deepEqual(findTab(tree, 'ttys002'), { window: 'window:1', workspace: 'workspace:3', surface: 'surface:4' });
  assert.deepEqual(findTab(tree, 'ttys006'), { window: 'window:1', workspace: 'workspace:5', surface: 'surface:19' });
});

test('findTab returns null for an unknown tty or a broken tree', () => {
  assert.equal(findTab(tree, 'ttys099'), null);
  assert.equal(findTab({}, 'ttys002'), null);
  assert.equal(findTab(null, 'ttys002'), null);
});
