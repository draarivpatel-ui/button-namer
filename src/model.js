// The whole model runner, no library. Two ways to the same scores: a small WebAssembly core (src/core.c), and plain typed arrays where a page or browser does not allow that.
import CORE from './core.js';
const Num = Float64Array; // twice the memory of 32 bit numbers, but nothing has to be converted on the way
/** The core with the model already in its memory, or null. */
function quick(head, buf) {
  try {
    const c = new WebAssembly.Instance(new WebAssembly.Module(CORE)).exports, up = x => (x + 15) & ~15; let at = c.base(); const file = at; at = up(at + buf.byteLength);
    for (const l of head.layers) { l.W = at; at = up(at + l.o * l.per * 4); }
    const room = up(4 * Math.max(...head.layers.map(l => l.t === 'head' ? 0 : l.o * l.n * l.n), head.side ** 2)), bufs = [at, at + room, at + 2 * room], end = at + 3 * room + 16384; c.memory.grow(Math.max(0, Math.ceil((end - c.memory.buffer.byteLength) / 65536)));
    new Uint8Array(c.memory.buffer).set(new Uint8Array(buf), file); for (const l of head.layers) c.unpack(file + l.q, file + l.s0, l.W, l.o, l.per, +l.b4);
    return { c, file, bufs, end };
  } catch { return null; }
}
function runQuick(model, ink) {
  const { c, file, bufs, end } = model.core, x0 = new Float32Array(c.memory.buffer, bufs[0], ink.length); for (let i = 0; i < ink.length; i++) x0[i] = ink[i] / 255;
  let n = model.side, C = 1, k = 0, skip = 0;
  for (const l of model.layers) {
    if (l.t === 'head') { const f = end - 16384; c.head(bufs[k], n, C, l.W, file + l.b0, l.o, f, f + 8192); return share(new Float32Array(c.memory.buffer, f + 8192, l.o)); }
    const to = (k + 1) % 3; c.layer(bufs[k], n, C, l.W, file + l.b0, l.o, l.k, l.s, +(l.t === 'dw'), l.t === 'pw' && l.r ? skip : 0, bufs[to], l.n); if (l.t === 'dw') skip = bufs[k]; k = to; n = l.n; C = l.o;
  }
}
/** Scores -> shares that add up to 1. */
const share = y => { let top = -1e9, sum = 0; const out = new Float32Array(y.length); for (const v of y) if (v > top) top = v; for (let o = 0; o < y.length; o++) sum += out[o] = Math.exp(y[o] - top); if (!Number.isFinite(sum)) throw new Error('the model gave no usable numbers'); for (let o = 0; o < y.length; o++) out[o] /= sum; return out; };
/** plain: never use the core (for tests). */
export function loadModel(buf, plain = false) {
  const v = new DataView(buf); if (v.getUint32(0, false) !== 0x424e4d31) throw new Error('not a model file');
  const n = v.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  let at = 8 + n, side = head.side;
  for (const l of head.layers) { // where everything lies in the file
    l.b4 = l.b === 4; l.per = l.i * l.k * l.k; l.n = side = Math.ceil(side / l.s); l.s0 = at; at += l.o * 4; l.b0 = at; at += l.o * 4; l.q = at; at += l.b4 ? (l.o * l.per + 1) >> 1 : l.o * l.per; at += (4 - (at & 3)) & 3;
  }
  if (at !== buf.byteLength) throw new Error('the model file is cut off');
  if (!Number.isInteger(head.side) || head.side < 1 || head.side > 256 || !head.layers.length) throw new Error('not a model this runner knows');
  let C = 1, before = 0; // only what both ways can run, and only layers that fit together: a drawing goes in, each pair of layers may add its own input, the head comes last
  head.layers.forEach((l, i) => {
    const last = i === head.layers.length - 1, twin = head.layers[i - 1]?.t === 'dw', wide = l.t === 'head' ? 2 * C : l.t === 'dw' ? 1 : C, room = l.t === 'head' ? 2048 : 4096;
    const ok = [l.o, l.i, l.k, l.s].every(v => Number.isInteger(v) && v > 0) && l.o <= 2048 && l.i === wide && (l.t === 'head') === last && (!last || l.o === 99) && (l.t === 'dw' ? l.o === C && (l.k === 3 || l.k === 5) : l.per <= room && l.k % 2 === 1) && (l.t !== 'pw' || l.s === 1 && (!l.r || twin && l.o === before && head.layers[i - 1].s === 1)) && ['stem', 'dw', 'pw', 'head'].includes(l.t);
    if (!ok) throw new Error('a layer this runner does not know, or that does not fit the one before'); before = C; C = l.o; for (const v of new Float32Array(buf, l.s0, l.o * 2)) if (!Number.isFinite(v)) throw new Error('the model file is broken');
  });
  if ((head.core = plain ? null : quick(head, buf))) return head;
  for (const l of head.layers) {
    const N = l.o * l.per, s = new Float32Array(buf, l.s0, l.o), q = new Int8Array(buf, l.q, l.b4 ? (N + 1) >> 1 : N); l.b = Num.from(new Float32Array(buf, l.b0, l.o)); l.w = new Num(N); // kept as [input][output], so one input reaches all outputs in a row
    for (let o = 0, i = 0; o < l.o; o++) for (let j = 0; j < l.per; j++, i++) l.w[j * l.o + o] = (l.b4 ? (i & 1 ? q[i >> 1] >> 4 : (q[i >> 1] << 28) >> 28) : q[i]) * s[o]; // two 4 bit weights share a byte
  }
  return head;
}
const val = new Num(4096), from = new Int32Array(4096); // the inputs of one point that are not zero, and where their weights begin
/** y[yo ..] += every input that is not zero times its row of weights, four inputs at a time. */
function mix(w, O, y, yo, c) {
  let k = 0;
  for (; k + 7 < c; k += 8) {
    const a = val[k], b = val[k + 1], d = val[k + 2], e = val[k + 3], f = val[k + 4], g = val[k + 5], h = val[k + 6], u = val[k + 7];
    const A = from[k] - yo, B = from[k + 1] - yo, D = from[k + 2] - yo, E = from[k + 3] - yo, F = from[k + 4] - yo, G = from[k + 5] - yo, H = from[k + 6] - yo, U = from[k + 7] - yo;
    for (let o = yo, z = yo + O; o < z; o++) y[o] += a * w[A + o] + b * w[B + o] + (d * w[D + o] + e * w[E + o]) + (f * w[F + o] + g * w[G + o] + (h * w[H + o] + u * w[U + o]));
  }
  for (; k < c; k++) { const a = val[k], A = from[k] - yo; for (let o = yo, z = yo + O; o < z; o++) y[o] += a * w[A + o]; }
}
/** One filter for each channel. */
function deep(x, n, w, k, st, C, y, m) {
  const p = k >> 1, rim = new Num(C * (n + 2 * p) * (n + 2 * p)), N = n + 2 * p; for (let r = 0; r < n; r++) rim.set(x.subarray(r * n * C, (r + 1) * n * C), ((r + p) * N + p) * C);
  for (let r = 0, yo = 0; r < m; r++) for (let q = 0; q < m; q++, yo += C) for (let ky = 0; ky < k; ky++) {
    const i = ((r * st + ky) * N + q * st) * C, j = ky * k * C, C2 = 2 * C;
    if (k === 3) for (let c = 0; c < C; c++) y[yo + c] += w[j + c] * rim[i + c] + w[j + C + c] * rim[i + C + c] + w[j + C2 + c] * rim[i + C2 + c];
    else { const C3 = 3 * C, C4 = 4 * C; for (let c = 0; c < C; c++) y[yo + c] += w[j + c] * rim[i + c] + w[j + C + c] * rim[i + C + c] + w[j + C2 + c] * rim[i + C2 + c] + (w[j + C3 + c] * rim[i + C3 + c] + w[j + C4 + c] * rim[i + C4 + c]); }
  }
}
/** side x side ink bytes -> 99 scores that add up to 1 (98 actions, then "not sure"). */
export function run(model, ink) {
  let n = model.side, C = 1, skip = null; if (ink.length !== n * n) throw new Error('the picture has the wrong size for this model'); if (model.core) return runQuick(model, ink);
  let x = new Num(n * n);
  for (let i = 0; i < x.length; i++) x[i] = ink[i] / 255;
  for (const l of model.layers) {
    const O = l.o, w = l.w;
    if (l.t === 'head') {
      const f = new Num(2 * C).fill(0, 0, C).fill(-1e9, C); for (let i = 0; i < x.length;) for (let c = 0; c < C; c++, i++) { f[c] += x[i]; if (x[i] > f[C + c]) f[C + c] = x[i]; }
      const y = Num.from(l.b); let c = 0; for (let j = 0; j < 2 * C; j++) { const v = j < C ? f[j] / (n * n) : f[j]; if (v !== 0) { val[c] = v; from[c++] = j * O; } } mix(w, O, y, 0, c);
      return share(y);
    }
    const m = Math.ceil(n / l.s), y = new Num(m * m * O); for (let i = 0; i < y.length; i += O) y.set(l.b, i);
    if (l.t === 'dw') { skip = x; deep(x, n, w, l.k, l.s, O, y, m); }
    else {
      const k = l.k, p = k >> 1;
      for (let r = 0, yo = 0; r < m; r++) for (let q = 0; q < m; q++, yo += O) {
        let c = 0; for (let ky = 0; ky < k; ky++) for (let kx = 0; kx < k; kx++) { const sy = r * l.s + ky - p, sx = q * l.s + kx - p; if (sy < 0 || sy >= n || sx < 0 || sx >= n) continue; const a = (sy * n + sx) * C, b = (ky * k + kx) * O; for (let j = 0; j < C; j++) { const v = x[a + j]; if (v !== 0) { val[c] = v; from[c++] = b + j * k * k * O; } } }
        mix(w, O, y, yo, c);
      }
    }
    for (let i = 0; i < y.length; i++) if (y[i] < 0) y[i] = 0;
    if (l.r && l.t === 'pw') for (let i = 0; i < y.length; i++) y[i] += skip[i];
    x = y; n = m; C = O;
  }
}
