import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Screen, sextant } from '../src/screen.mjs';

test('sextant maps the special patterns and the first codepoint', () => {
  assert.equal(sextant(0), ' ');
  assert.equal(sextant(63), '█');
  assert.equal(sextant(21), '▌');
  assert.equal(sextant(42), '▐');
  assert.equal(sextant(1), '\u{1FB00}');
});

test('half-block render draws a top pixel and only redraws changes', () => {
  const s = new Screen();
  s.resize(4, 2);
  s.put(0, 0, [255, 0, 0]);
  const first = s.render();
  assert.ok(first.includes('▀'));
  assert.ok(first.includes('38;2;255;0;0'));
  const second = s.render();
  assert.ok(!second.includes('▀'));
  assert.ok(!second.includes('38;2;'));
});

test('clearCells empties text and pixels in a box', () => {
  const s = new Screen();
  s.resize(4, 2);
  s.put(0, 0, [1, 2, 3]); s.text(1, 0, 'x', [9, 9, 9]);
  s.clearCells(0, 1, 0, 2);
  assert.equal(s.px[0], null);
  assert.equal(s.tx[1], null);
});
