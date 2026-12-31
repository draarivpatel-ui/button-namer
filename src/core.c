// The same sums as in model.js, four numbers at a time. Built by tools/core.sh into src/core.js. Values lie as [row][column][channel], weights as [input][output].
#include <wasm_simd128.h>
extern unsigned char __heap_base;
__attribute__((export_name("base"))) int base(void) { return ((int)&__heap_base + 15) & ~15; }
static float val[4096]; static const float *from[4096]; // inputs of one point that are not zero, and their weights

/** Unpacks weights: q (4 or 8 bit, [output][input]) times the step of its output -> w ([input][output]). */
__attribute__((export_name("unpack"))) void unpack(const signed char *q, const float *s, float *w, int O, int per, int b4) {
  for (int o = 0, i = 0; o < O; o++) for (int j = 0; j < per; j++, i++) w[j * O + o] = (float)(b4 ? (i & 1 ? q[i >> 1] >> 4 : (signed char)(q[i >> 1] << 4) >> 4) : q[i]) * s[o];
}
static void mix(float *y, int O, int c) {
  int k = 0;
  for (; k + 3 < c; k += 4) {
    const v128_t a = wasm_f32x4_splat(val[k]), b = wasm_f32x4_splat(val[k + 1]), d = wasm_f32x4_splat(val[k + 2]), e = wasm_f32x4_splat(val[k + 3]); const float *A = from[k], *B = from[k + 1], *D = from[k + 2], *E = from[k + 3]; int o = 0;
    for (; o + 3 < O; o += 4) wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(y + o), wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(a, wasm_v128_load(A + o)), wasm_f32x4_mul(b, wasm_v128_load(B + o))), wasm_f32x4_add(wasm_f32x4_mul(d, wasm_v128_load(D + o)), wasm_f32x4_mul(e, wasm_v128_load(E + o))))));
    for (; o < O; o++) y[o] += val[k] * A[o] + val[k + 1] * B[o] + (val[k + 2] * D[o] + val[k + 3] * E[o]);
  }
  for (; k < c; k++) { const v128_t a = wasm_f32x4_splat(val[k]); const float *A = from[k]; int o = 0; for (; o + 3 < O; o += 4) wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(y + o), wasm_f32x4_mul(a, wasm_v128_load(A + o)))); for (; o < O; o++) y[o] += val[k] * A[o]; }
}
/** One layer: x (n x n x C) -> y (m x m x O), then nothing below zero, then + skip if there is one. one: a filter for each channel. */
__attribute__((export_name("layer"))) void layer(const float *x, int n, int C, const float *w, const float *b, int O, int k, int st, int one, const float *skip, float *y, int m) {
  const int p = k >> 1; const v128_t zero = wasm_f32x4_splat(0);
  for (int r = 0; r < m; r++) for (int q = 0; q < m; q++, y += O) {
    __builtin_memcpy(y, b, O * 4); int c = 0;
    for (int ky = 0; ky < k; ky++) for (int kx = 0; kx < k; kx++) {
      const int sy = r * st + ky - p, sx = q * st + kx - p; if (sy < 0 || sy >= n || sx < 0 || sx >= n) continue;
      const float *v = x + (sy * n + sx) * C, *u = w + (ky * k + kx) * O;
      if (one) { int o = 0; for (; o + 3 < O; o += 4) wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(y + o), wasm_f32x4_mul(wasm_v128_load(u + o), wasm_v128_load(v + o)))); for (; o < O; o++) y[o] += u[o] * v[o]; }
      else for (int j = 0; j < C; j++) if (v[j] != 0) { val[c] = v[j]; from[c++] = u + j * k * k * O; }
    }
    if (!one) mix(y, O, c);
    int o = 0; for (; o + 3 < O; o += 4) wasm_v128_store(y + o, wasm_f32x4_pmax(zero, wasm_v128_load(y + o))); for (; o < O; o++) if (!(y[o] > 0)) y[o] = 0;
    if (skip) { for (o = 0; o < O; o++) y[o] += skip[o]; skip += O; }
  }
}
/** Mean and largest value of each channel -> scores, before they are made to add up to 1. f: room for 2 C numbers. */
__attribute__((export_name("head"))) void head(const float *x, int n, int C, const float *w, const float *b, int O, float *f, float *y) {
  for (int j = 0; j < C; j++) { f[j] = 0; f[C + j] = -1e9f; }
  for (int i = 0; i < n * n; i++, x += C) for (int j = 0; j < C; j++) { f[j] += x[j]; if (x[j] > f[C + j]) f[C + j] = x[j]; }
  int c = 0; for (int j = 0; j < 2 * C; j++) { const float v = j < C ? f[j] / (n * n) : f[j]; if (v != 0) { val[c] = v; from[c++] = w + j * O; } }
  __builtin_memcpy(y, b, O * 4); mix(y, O, c);
}
