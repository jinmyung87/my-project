/**
 * Squarified treemap (Bruls, Huizing & van Wijk 2000). Pure: no React, no clock.
 *
 * `squarify(values, width, height)` returns one rectangle per input value, IN INPUT ORDER, whose areas are
 * proportional to the values and which exactly tile the `width × height` box. Non-positive / non-finite values
 * get a zero-size rectangle at the origin so callers can keep their index mapping.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Item {
  index: number;
  area: number;
}

/** Worst aspect ratio of a row laid along a side of length `side` (smaller is better, 1 = square). */
function worst(row: Item[], side: number): number {
  if (!row.length || side <= 0) return Infinity;
  let sum = 0;
  let max = -Infinity;
  let min = Infinity;
  for (const r of row) {
    sum += r.area;
    if (r.area > max) max = r.area;
    if (r.area < min) min = r.area;
  }
  if (sum <= 0 || min <= 0) return Infinity;
  const s2 = side * side;
  const sum2 = sum * sum;
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

export function squarify(values: readonly number[], width: number, height: number): Rect[] {
  const out: Rect[] = values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  if (!(width > 0) || !(height > 0)) return out;
  const valid = values
    .map((v, index) => ({ index, v: Number.isFinite(v) && v > 0 ? v : 0 }))
    .filter((d) => d.v > 0);
  const total = valid.reduce((s, d) => s + d.v, 0);
  if (!(total > 0)) return out;

  const scale = (width * height) / total;
  const items: Item[] = valid.map((d) => ({ index: d.index, area: d.v * scale })).sort((a, b) => b.area - a.area || a.index - b.index);

  // free space
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  const layoutRow = (row: Item[]) => {
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (w >= h) {
      // column on the left, full free height
      const colW = h > 0 ? sum / h : 0;
      let cy = y;
      row.forEach((r, i) => {
        const rh = i === row.length - 1 ? y + h - cy : colW > 0 ? r.area / colW : 0;
        out[r.index] = { x, y: cy, w: colW, h: rh };
        cy += rh;
      });
      x += colW;
      w -= colW;
    } else {
      // row on top, full free width
      const rowH = w > 0 ? sum / w : 0;
      let cx = x;
      row.forEach((r, i) => {
        const rw = i === row.length - 1 ? x + w - cx : rowH > 0 ? r.area / rowH : 0;
        out[r.index] = { x: cx, y, w: rw, h: rowH };
        cx += rw;
      });
      y += rowH;
      h -= rowH;
    }
  };

  let row: Item[] = [];
  let i = 0;
  while (i < items.length) {
    const side = Math.min(w, h);
    const next = items[i];
    if (!row.length || worst([...row, next], side) <= worst(row, side)) {
      row.push(next);
      i++;
    } else {
      layoutRow(row);
      row = [];
    }
  }
  if (row.length) layoutRow(row);

  // The last strip absorbs floating-point drift so the box is tiled exactly.
  return out.map((r) => ({
    x: clamp(r.x, 0, width),
    y: clamp(r.y, 0, height),
    w: clamp(r.w, 0, width - clamp(r.x, 0, width)),
    h: clamp(r.h, 0, height - clamp(r.y, 0, height)),
  }));
}

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

/** Rect → percentages of the box (for absolutely positioned HTML tiles). Rounded to 0.001%. */
export function toPercent(r: Rect, width: number, height: number): Rect {
  const p = (n: number, d: number) => Math.round((n / d) * 100_000) / 1000;
  return { x: p(r.x, width), y: p(r.y, height), w: p(r.w, width), h: p(r.h, height) };
}
