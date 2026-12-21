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

test('text never sends control characters to the terminal', () => {
  const s = new Screen(); s.resize(30, 3);
  s.text(0, 0, 'a\nb\x1b]52;c;aGk=\x07z\x9b', [255, 255, 255]);
  const out = s.render();
  assert.doesNotMatch(out.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''), /[\x00-\x1f\x7f-\x9f]/);
  assert.doesNotMatch(out, /\x1b\]/, "no OSC escape reaches the terminal");
});

test('wide characters take two cells and keep the rest of the row in place', () => {
  const s = new Screen(); s.resize(12, 2);
  const w = s.text(0, 0, '名前😀ok', [255, 255, 255]);
  assert.equal(w, 8, 'returns the width in columns');
  assert.equal(s.tx[6][0], 'o');
  assert.equal(s.tx[7][0], 'k');
  s.text(0, 1, 'abcdefghij名', [255, 255, 255]);
  assert.notEqual(s.tx[1 * 12 + 11]?.[0], '名', 'a wide character that would cross the edge is not drawn');
  const out = s.render();
  assert.doesNotMatch(out, /\uFE0F|\u200D/);
});

test('a compact cell with three colours keeps the two that change the fewest pixels, and never invents pixels', () => {
  const s = new Screen(); s.setScale(2, 3); s.resize(1, 1);
  const O = [226, 142, 106], G = [44, 42, 39];
  s.put(0, 0, O);              // one foot pixel
  s.put(0, 1, G); s.put(1, 1, G); // the ground line
  const out = s.render();
  assert.doesNotMatch(out, /48;2;226;142;106/, 'orange must not fill the empty pixels as a background');
  assert.match(out, /38;2;44;42;39/, 'the ground stays');
});

import { drawClawd } from '../src/art.mjs';
import { SCALES } from '../src/layout.mjs';

test('compact pixels are stretched 4/3 sideways so characters keep their shape', () => {
  const s = new Screen(); s.setScale(SCALES.small.sx, SCALES.small.sy); s.resize(40, 10);
  drawClawd(s, 0, 3, {});
  const row = 3 + 1; // a body row: x 3..14 in the art
  const xs = []; for (let x = 0; x < s.W; x++) if (s.px[row * s.W + x]) xs.push(x);
  const body = xs.filter((x) => x >= 4 && x < 20);
  assert.equal(body.length, 16, `body covers ${body.length} screen pixels`);
  assert.equal(s.W, 80, 'two screen pixels per column');
});

import { hatFor, drawHat } from '../src/art.mjs';

test('the calendar picks a hat: santa at Christmas, a party hat at New Year, a witch at Halloween, a nightcap after midnight', () => {
  const d = (s) => new Date(s);
  assert.equal(hatFor(d('2026-12-24T15:00'), 'working'), 'santa');
  assert.equal(hatFor(d('2026-12-18T15:00'), 'idle'), 'santa');
  assert.equal(hatFor(d('2026-12-27T15:00'), 'idle'), null);
  assert.equal(hatFor(d('2026-12-31T15:00'), 'idle'), 'party');
  assert.equal(hatFor(d('2027-01-01T10:00'), 'idle'), 'party');
  assert.equal(hatFor(d('2026-10-31T10:00'), 'idle'), 'witch');
  assert.equal(hatFor(d('2026-06-03T02:00'), 'asleep'), 'nightcap');
  assert.equal(hatFor(d('2026-06-03T02:00'), 'working'), null, 'only sleepers wear a nightcap');
  assert.equal(hatFor(d('2026-06-03T14:00'), 'idle'), null);
});

test('every hat draws above the head without touching the body', () => {
  for (const kind of ['santa', 'party', 'witch', 'nightcap']) {
    const s = new Screen(); s.resize(30, 12);
    drawHat(s, 4, 10, kind);
    let n = 0;
    for (let y = 0; y < s.H; y++) for (let x = 0; x < s.W; x++) if (s.px[y * s.W + x]) { n++; assert.ok(y < 10, `${kind} reaches row ${y}`); }
    assert.ok(n > 6, `${kind} draws something`);
  }
});
