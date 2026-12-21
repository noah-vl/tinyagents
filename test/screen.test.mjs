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

import { T } from '../src/screen.mjs';

// WCAG contrast ratio of two RGB colours
function contrast(a, b) {
  const lum = (c) => { const [r, g, bl] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('text colours read at least 4.5:1 on a dark terminal background', () => {
  const bg = [32, 32, 32];
  for (const k of ['name', 'dim', 'faint', 'work', 'needs', 'idle', 'done']) {
    assert.ok(contrast(T[k], bg) >= 4.5, `${k} is only ${contrast(T[k], bg).toFixed(2)}:1`);
  }
});
