// Turns any small picture (RGBA pixels) into the one thing the model sees: a 64 by 64 map of "ink".
// Colour, size, padding and light on dark are all removed here, so the model never has to learn them.
export const SIDE = 64, PAD = 2, WORK = 96; // the picture the network gets, with an empty edge of PAD pixels

/** RGBA pixels -> Float32 ink map (w*h, 0 to 1). A coloured disc or square behind a symbol is removed. */
export function inkMap(px, w, h) {
  const n = w * h, ink = new Float32Array(n);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, solid = 0;
  const bins = new Map();
  for (let i = 0; i < n; i++) {
    const a = px[i * 4 + 3] / 255; ink[i] = a;
    if (a < 0.12) continue;
    const x = i % w, y = (i / w) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (a > 0.6) {
      solid++;
      const k = (px[i * 4] >> 4) << 8 | (px[i * 4 + 1] >> 4) << 4 | px[i * 4 + 2] >> 4;
      let b = bins.get(k); if (!b) bins.set(k, b = [0, 0, 0, 0]);
      b[0]++; b[1] += px[i * 4]; b[2] += px[i * 4 + 1]; b[3] += px[i * 4 + 2];
    }
  }
  if (x1 < 0) return null;
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  if (solid / area < 0.6 || bins.size < 2) return ink;
  // The colour that covers most of the outer rim is the plate.
  const rs = [0, 0, 0], rim = new Map(), note = i => {
    if (px[i * 4 + 3] < 153) return false;
    const k = (px[i * 4] >> 4) << 8 | (px[i * 4 + 1] >> 4) << 4 | px[i * 4 + 2] >> 4;
    rim.set(k, (rim.get(k) || 0) + 1); rs[0] += px[i * 4]; rs[1] += px[i * 4 + 1]; rs[2] += px[i * 4 + 2]; return true;
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) if (note(y * w + x)) break;
    for (let x = x1; x >= x0; x--) if (note(y * w + x)) break;
  }
  let best = -1, bk = 0, rimAll = 0;
  for (const [k, c] of rim) { rimAll += c; if (c > best) { best = c; bk = k; } }
  const b = bins.get(bk); if (!b) return ink;
  let R = b[1] / b[0], G = b[2] / b[0], B = b[3] / b[0];
  if (best / rimAll < 0.3) { R = rs[0] / rimAll; G = rs[1] / rimAll; B = rs[2] / rimAll; } // a gradient plate: its average
  let far = 0, max = 0, near = 0;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = px[i * 4 + 3] / 255; if (a < 0.12) continue;
    const v = Math.hypot(px[i * 4] - R, px[i * 4 + 1] - G, px[i * 4 + 2] - B) / 441.7;
    if (a > 0.6) { d[i] = v; if (v > max) max = v; if (v > 0.12) far++; else near++; }
  }
  // Pixels on the plate's own soft edge are not a symbol.
  if (max < (best / rimAll < 0.3 ? 0.3 : 0.15) || far / solid < 0.015 || near / solid < 0.25) return ink;
  for (let i = 0; i < n; i++) ink[i] = Math.min(1, d[i] / (max * 0.9));
  return ink;
}

/** Box of the ink: [x0, y0, x1, y1] in pixels (x1, y1 past the end) or null. */
export function inkBox(ink, w, h, min = 0.15) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (ink[i] >= min) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

/** Crop to the ink and scale it (area average) into a side by side square, keeping its shape. Returns bytes. */
export function fit(ink, w, h, side = SIDE, pad = PAD) {
  const b = inkBox(ink, w, h); if (!b) return null;
  const bw = b[2] - b[0], bh = b[3] - b[1], inner = side - 2 * pad, s = Math.max(bw, bh) / inner;
  const ox = b[0] + bw / 2 - side * s / 2, oy = b[1] + bh / 2 - side * s / 2;
  const out = new Uint8Array(side * side), acc = new Float32Array(side * side);
  let top = 0;
  const spans = o => { // for each output cell: first source pixel and the weights
    const r = [];
    for (let i = 0; i < side; i++) {
      let a = o + i * s, z = a + s;
      if (s < 1) { const m = (a + z) / 2; a = m - 0.5; z = m + 0.5; } // enlarging: straight line between pixels
      const f = Math.floor(a), ws = [];
      for (let k = f; k < z; k++) ws.push(Math.min(z, k + 1) - Math.max(a, k));
      r.push([f, ws, z - a]);
    }
    return r;
  };
  const xs = spans(ox), ys = spans(oy), row = new Float32Array(side * h);
  for (let y = 0; y < h; y++) for (let i = 0; i < side; i++) {
    const [f, ws, t] = xs[i]; let v = 0;
    for (let k = 0; k < ws.length; k++) { const x = f + k; if (x >= b[0] && x < b[2]) v += ws[k] * ink[y * w + x]; }
    row[y * side + i] = v / t;
  }
  for (let j = 0; j < side; j++) {
    const [f, ws, t] = ys[j];
    for (let i = 0; i < side; i++) {
      let v = 0;
      for (let k = 0; k < ws.length; k++) { const y = f + k; if (y >= b[1] && y < b[3]) v += ws[k] * row[y * side + i]; }
      acc[j * side + i] = v /= t; if (v > top) top = v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.round(255 * Math.min(1, acc[i] / top)); // a faded icon counts as a full one
  return out;
}
