// Where every character goes. Characters never shrink: the width decides how many
// fit in a row, rows are balanced, and the view scrolls by whole rows.
export const SLOT_MAX = 46, ROW_GAP = 1, HEADER = 2;
export const slotMin = (scale) => (scale === 'small' ? 31 : 36);
export const SCALES = { big: { sx: 1, sy: 2 }, small: { sx: 1.5, sy: 3 } };
const HEAD_PX = 6, BODY_PX = 11, MINI_PX = 6, TEXT_LINES = 3;

// rows of the slot: headroom, the 10-pixel character and its ground, three lines of
// text (name, state, what it's doing), then its helpers if it has any
export function slotHeight(scale, s) {
  const sy = SCALES[scale].sy;
  let h = Math.ceil(HEAD_PX / sy) + Math.ceil(BODY_PX / sy) + TEXT_LINES;
  if (s.helpers) h += Math.ceil(MINI_PX / sy);
  return h;
}
export const headRows = (scale) => Math.ceil(HEAD_PX / SCALES[scale].sy);

function grid(n, cols, scale, slots, strip) {
  let perRow = strip ? 1 : Math.max(1, Math.min(n || 1, Math.floor((cols - 2) / slotMin(scale))));
  const nRows = Math.ceil(n / perRow);
  perRow = Math.max(1, Math.ceil(n / Math.max(1, nRows))); // balance: 6 make 3 + 3, not 4 + 2
  const slotW = Math.max(1, Math.min(strip ? cols - 2 : SLOT_MAX, Math.floor((cols - 2) / perRow)));
  const heights = [];
  slots.forEach((s, i) => { const r = Math.floor(i / perRow); heights[r] = Math.max(heights[r] || 0, slotHeight(scale, s)); });
  return { perRow, slotW, heights };
}

export function planLayout({ cols, rows, slots, cardHeight, selected, scrollRow = 0, zoom = 'auto', top: topRows = HEADER }) {
  const n = slots.length;
  const want = Math.min(3, Math.max(1, n));
  const top = topRows, bottom = rows - 1, avail = bottom - top;
  const tallest = (sc) => Math.max(0, ...slots.map((s) => slotHeight(sc, s)));
  // a strip down the side of the screen (taller than wide, too narrow for 3 big
  // characters) stacks one chat per row instead of squeezing columns
  const strip = cols < rows * 2 && cols - 2 < 3 * slotMin('big');
  // a strip uses compact pixels, so the text stays readable without zooming the terminal out
  let scale = zoom === 'big' || (zoom === 'auto' && !strip && cols - 2 >= want * slotMin('big')) ? 'big' : 'small';
  // a short window: compact pixels fit a whole character in fewer rows
  if (zoom === 'auto' && scale === 'big' && tallest('big') > avail && tallest('small') <= avail) scale = 'small';
  if (n && tallest(scale) > avail) {
    // not even one whole character fits: say so rather than cut one in half
    return { scale, ...SCALES[scale], tooSmall: true, perRow: 1, slotW: cols, gridCols: cols, gridW: cols, heights: [], minimap: null,
      slots: [], rowTop: [], scrollRow: 0, maxScroll: 0, visibleRows: [0, 0], cardTop: null, cardHeight: null, moreAbove: 0, moreBelow: n, top, bottom };
  }
  const sel = selected >= 0 && selected < n ? selected : -1;
  const cardFor = (w) => (sel >= 0 && cardHeight ? cardHeight(w) : 0);

  let gridCols = cols, g = grid(n, cols, scale, slots, strip);
  const need = (gg) => gg.heights.reduce((a, h, r) => a + h + (r ? ROW_GAP : 0), 0) + (sel >= 0 ? cardFor(Math.min(gg.perRow, n) * gg.slotW) + 1 : 0);
  let minimap = null;
  if (n > 1 && need(g) > avail) {
    // not everything fits: leave a gutter on the right for the mini-map
    const guess = grid(n, cols - 14, scale, slots, strip);
    gridCols = Math.max(slotMin(scale) + 2, cols - (guess.perRow * 3 + 5));
    g = grid(n, gridCols, scale, slots, strip);
    minimap = { col: cols - 2 - (g.perRow * 3 - 1), row: top, perRow: g.perRow };
  }
  const { perRow, slotW, heights } = g;
  const gridW = Math.min(perRow, n || 1) * slotW;
  const selRow = sel >= 0 ? Math.floor(sel / perRow) : -1;
  // the card shrinks to what is left under its row; with under 3 rows it stays closed
  let cardH = selRow >= 0 ? Math.min(cardFor(gridW), avail - heights[selRow] - 1) : 0;
  if (cardH < 3) cardH = 0;
  const nRows = heights.length;
  const H = (r) => heights[r] + (r === selRow && cardH ? cardH + 1 : 0);

  // how many whole rows fit from row r0 (always at least one)
  const fitFrom = (r0) => { let h = 0, k = 0; for (let r = r0; r < nRows; r++) { h += H(r) + (k ? ROW_GAP : 0); if (h > avail && k) break; k++; } return k; };
  let maxScroll = 0; while (maxScroll < nRows - 1 && fitFrom(maxScroll) < nRows - maxScroll) maxScroll++;
  let sr = scrollRow;
  if (selRow >= 0) { if (selRow < sr) sr = selRow; while (selRow >= sr + fitFrom(sr)) sr++; }
  sr = Math.max(0, Math.min(sr, maxScroll, Math.max(0, selRow >= 0 ? selRow : maxScroll)));
  const shown = Math.min(fitFrom(sr), nRows - sr);
  let used = 0; for (let r = sr; r < sr + shown; r++) used += H(r) + (r > sr ? ROW_GAP : 0);
  // a calm screen: when everything fits, sit a little above the middle
  let y = top + (sr === 0 && shown === nRows ? Math.floor(Math.max(0, avail - used) * 0.4) : 0);
  const rowTop = [];
  for (let r = sr; r < sr + shown; r++) { rowTop[r] = y; y += H(r) + ROW_GAP; }

  const placed = [];
  slots.forEach((s, i) => {
    const r = Math.floor(i / perRow);
    if (rowTop[r] == null) return;
    const inRow = Math.min(perRow, n - r * perRow);
    const left = Math.floor((gridCols - inRow * slotW) / 2);
    placed.push({ i, col: left + (i % perRow) * slotW, row: rowTop[r], w: slotW, h: heights[r] });
  });
  return {
    scale, ...SCALES[scale], perRow, slotW, gridCols, gridW, heights, minimap,
    slots: placed, rowTop, scrollRow: sr, maxScroll, visibleRows: [sr, sr + shown],
    cardTop: selRow >= 0 && cardH && rowTop[selRow] != null ? rowTop[selRow] + heights[selRow] : null,
    cardHeight: cardH || null,
    moreAbove: sr * perRow, moreBelow: Math.max(0, n - (sr + shown) * perRow),
    top, bottom, tooSmall: false,
  };
}
