import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLayout, slotHeight } from '../src/layout.mjs';

const slots = (n, o = {}) => Array.from({ length: n }, () => ({ helperLine: false, helpers: false, ...o }));
const plan = (o) => planLayout({ cols: 146, rows: 47, slots: slots(6), cardHeight: null, selected: -1, scrollRow: 0, zoom: 'auto', ...o });
const rowSizes = (L) => { const m = new Map(); for (const s of L.slots) m.set(s.row, (m.get(s.row) || 0) + 1); return [...m.values()]; };
const rowOf = (L, i) => Math.floor(i / L.perRow);

test('six chats at 146x47 sit 3 + 3 at big pixels', () => {
  const L = plan({});
  assert.equal(L.scale, 'big');
  assert.equal(L.perRow, 3);
  assert.deepEqual(rowSizes(L), [3, 3]);
  assert.ok(L.slotW >= 36 && L.slotW <= 46);
  assert.equal(L.minimap, null);
});

test('six chats at 100x40 switch to compact pixels, 3 per row', () => {
  const L = plan({ cols: 100, rows: 40 });
  assert.equal(L.scale, 'small');
  assert.equal(L.perRow, 3);
});

test('forcing big at 100 columns gives 2 per row', () => {
  assert.equal(plan({ cols: 100, rows: 40, zoom: 'big' }).perRow, 2);
});

test('rows fill the width, then balance', () => {
  assert.deepEqual(rowSizes(plan({ slots: slots(4) })), [4]);
  assert.deepEqual(rowSizes(plan({ slots: slots(5) })), [3, 2]);
  assert.deepEqual(rowSizes(plan({ slots: slots(6) })), [3, 3]);
  assert.deepEqual(rowSizes(plan({ slots: slots(7) })), [4, 3]);
});

test('the card opens under its row and pushes the next row down', () => {
  const open = plan({ selected: 1, cardHeight: () => 8 });
  assert.equal(open.cardTop, open.slots[0].row + open.heights[0]);
  assert.equal(open.cardHeight, 8);
  assert.ok(open.slots[3].row >= open.cardTop + 8 + 1);
});

test('24 chats get a mini-map, whole rows only, and scroll to the selection', () => {
  const L = plan({ slots: slots(24), selected: 20 });
  assert.ok(L.minimap);
  assert.ok(L.gridCols < 146);
  for (const s of L.slots) assert.ok(s.row >= 2 && s.row + s.h <= 46, `slot ${s.i} at ${s.row}+${s.h}`);
  assert.ok(L.slots.some((s) => s.i === 20));
  assert.ok(L.moreAbove > 0);
});

test('tiny and huge windows never break and keep the selection in view', () => {
  for (const [cols, rows] of [[40, 12], [300, 90]]) {
    const L = plan({ cols, rows, slots: slots(6, { helperLine: true, helpers: true }), selected: 5, cardHeight: () => 9 });
    assert.ok(L.perRow >= 1);
    if (L.tooSmall) continue;
    const s = L.slots.find((x) => x.i === 5);
    assert.ok(s, `${cols}x${rows}: selected slot drawn`);
    assert.ok(s.row >= 2 && s.row < rows, `${cols}x${rows}: selected top visible`);
  }
});

test('helpers make a slot taller', () => {
  assert.ok(slotHeight('big', { helperLine: true, helpers: true }) > slotHeight('big', { helperLine: false, helpers: false }));
});

test('every drawn slot and the card end on screen, or the window is too small', () => {
  for (const [cols, rows] of [[40, 12], [80, 20], [100, 30], [146, 47], [300, 90]]) for (const zoom of ['auto', 'big', 'small']) for (const selected of [-1, 0, 4]) {
    const L = plan({ cols, rows, zoom, slots: slots(6, { helperLine: true, helpers: true }), selected, cardHeight: () => 9 });
    if (L.tooSmall) { assert.equal(L.slots.length, 0); continue; }
    for (const s of L.slots) assert.ok(s.row + s.h <= rows - 1, `${cols}x${rows} ${zoom}: slot ${s.i} ends ${s.row + s.h}`);
    if (L.cardTop != null) assert.ok(L.cardTop + L.cardHeight <= rows - 1, `${cols}x${rows} ${zoom} sel ${selected}: card ends ${L.cardTop + L.cardHeight}`);
  }
});

test('40x10 is too small for a whole character', () => {
  assert.equal(plan({ cols: 40, rows: 10 }).tooSmall, true);
});

test('a strip (taller than wide, too narrow for 3) stacks one compact character per row, so text stays large at normal zoom', () => {
  for (const cols of [50, 73, 90]) {
    const L = plan({ cols, rows: 55, slots: slots(9) });
    assert.equal(L.scale, 'small', `scale at ${cols}`);
    assert.equal(L.perRow, 1, `perRow at ${cols}`);
    assert.ok(L.minimap, `minimap at ${cols}`);
  }
});

test('a strip stays one per row with big pixels too (+)', () => {
  const L = plan({ cols: 73, rows: 55, slots: slots(9), zoom: 'big' });
  assert.equal(L.scale, 'big');
  assert.equal(L.perRow, 1);
});

test('a short strip still falls back to compact pixels to fit a whole character', () => {
  const L = plan({ cols: 40, rows: 22, slots: slots(3) });
  assert.equal(L.perRow, 1);
  assert.equal(L.tooSmall, false);
});

test('in a strip the slot, and so the card, uses the whole width beside the mini-map', () => {
  const L = plan({ cols: 73, rows: 55, slots: slots(9) });
  assert.ok(L.slotW >= 60, `slotW ${L.slotW}`);
  assert.ok(L.slots[0].col + L.slotW <= L.minimap.col - 1, 'clear of the mini-map');
  assert.ok(plan({ cols: 146, rows: 47, slots: slots(6) }).slotW <= 46, 'wide windows keep the cap');
});

test('helpers sit right under the text, without a blank line between', () => {
  for (const sc of ['big', 'small']) {
    const sy = sc === 'big' ? 2 : 3;
    const gap = slotHeight(sc, { helpers: true }) - slotHeight(sc, { helpers: false });
    assert.equal(gap, Math.ceil(6 / sy), sc);
  }
});
