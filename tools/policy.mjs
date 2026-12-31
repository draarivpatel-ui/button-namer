// Learns when to speak, on the opened validation and version 1 test sites (never the sealed ones, never the sites the network was trained on). node tools/policy.mjs model.bin [out.json] [target]
// Three methods get the same treatment: words alone, drawing alone, both. Weights are learned on 4 of 5 groups of sites and
// score the fifth, so every control is judged by weights that never saw its site. Those scores pick each threshold.
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { load, right, strictly, wilson } from './real.mjs'; import { loadModel, run } from '../src/model.js'; import { SIDE } from '../src/mask.js'; import { candidates, FEATURES, sureOf } from '../src/decide.js';
export const openModel = f => { const b = fs.readFileSync(f); return loadModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
export const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '-';
/** Five groups of sites. Sites that end on the same page are one group, so no page is ever in two. */
export function foldsOf(R) {
  const up = {}, top = k => { while (up[k] !== undefined && up[k] !== k) k = up[k]; return k; };
  for (const r of R) { const a = top('s ' + r.site), b = top('p ' + (r.page || r.site)); if (a !== b) { const [x, y] = [a, b].sort(); up[y] = x; } }
  for (const r of R) { const names = top('s ' + r.site); r.g = hash(names); } return R;
}
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 5; };
export const METHODS = { 'words alone': (r, p) => candidates(r.clue, null, { ...r.job, tone: 0, size: 0 }), 'drawing alone': (r, p) => candidates(null, p, { ...r.job, mixed: false, joins: false }), 'both together': (r, p) => candidates(r.clue, p, r.job) };
export const score = sureOf;
export const pick = (cs, p) => cs.map(c => ({ ...c, s: score(c, p) })).sort((x, y) => y.s - x.s)[0] || null;
/** Small decision trees that correct the weighted sum (gradient boosting, 7 questions at most in each). */
export function grow(S, base, { trees = 40, rate = 0.12, depth = 3, least = 25, L2 = 6 } = {}) {
  const X = S.map(c => c.f), z0 = S.map(c => { const s = sureOf(c, base); return Math.log(s / (1 - s)); }), z = z0.slice(), out = [], F = [-1, ...FEATURES.keys()], val = (i, f) => f < 0 ? z0[i] : X[i][f];
  const cuts = F.map(f => { const v = [...new Set(S.map((_, i) => val(i, f)))].sort((a, b) => a - b); if (v.length < 2) return []; const q = []; const k = Math.min(16, v.length - 1); for (let j = 1; j <= k; j++) { const a = Math.floor(j * v.length / (k + 1)); q.push((v[Math.max(0, a - 1)] + v[a]) / 2); } return [...new Set(q)]; });
  const G = new Float64Array(S.length), H = new Float64Array(S.length);
  const node = (I, d) => {
    let g = 0, h = 0, w = 0; for (const i of I) { g += G[i]; h += H[i]; w += S[i].v; } const leaf = () => +(rate * g / (h + L2)).toFixed(4); if (!d || w < 2 * least) return leaf();
    let best = 0.4, bf = 0, bc = 0; const at = g * g / (h + L2);
    F.forEach((f, k) => { const C = cuts[k]; if (!C.length) return; const n = C.length + 1, a = new Float64Array(n), b = new Float64Array(n), e = new Float64Array(n); for (const i of I) { const v = val(i, f); let j = 0; while (j < C.length && v >= C[j]) j++; a[j] += G[i]; b[j] += H[i]; e[j] += S[i].v; }
      let x = 0, y = 0, u = 0; for (let j = 0; j < C.length; j++) { x += a[j]; y += b[j]; u += e[j]; if (u < least || w - u < least) continue; const q = x * x / (y + L2) + (g - x) * (g - x) / (h - y + L2) - at; if (q > best) { best = q; bf = f; bc = C[j]; } } });
    if (best <= 0.4) return leaf(); const lo = [], hi = []; for (const i of I) (val(i, bf) < bc ? lo : hi).push(i); return [bf, +bc.toFixed(5), node(lo, d - 1), node(hi, d - 1)];
  };
  const all = S.map((_, i) => i);
  for (let t = 0; t < trees; t++) { for (const i of all) { const p = 1 / (1 + Math.exp(-z[i])); G[i] = S[i].v * (S[i].y - p); H[i] = S[i].v * p * (1 - p); } const T = node(all, depth); if (typeof T === 'number') break; out.push(T); for (const i of all) { let q = T; while (typeof q !== 'number') q = val(i, q[0]) < q[1] ? q[2] : q[3]; z[i] += q; } }
  return { ...base, trees: out };
}
export const teach = S => grow(S, fit(S));
export function fit(S, L2 = 0.002, LA = 0.8) {
  const n = S.reduce((a, c) => a + c.v, 0), d = FEATURES.length - 5, w = new Float64Array(d), a = {}, gs = new Float64Array(d), ga = {};
  for (let t = 0; t < 400; t++) {
    const g = new Float64Array(d), da = {};
    for (const c of S) { const k = c.by + ':' + c.id; let z = a[k] || 0; for (let i = 0; i < d; i++) z += w[i] * c.f[i]; const e = c.v * (1 / (1 + Math.exp(-z)) - c.y); for (let i = 0; i < d; i++) g[i] += e * c.f[i]; da[k] = (da[k] || 0) + e; }
    for (let i = 0; i < d; i++) { const q = g[i] / n + L2 * w[i]; gs[i] += q * q; w[i] -= 0.5 * q / Math.sqrt(gs[i] + 1e-9); }
    for (const k in da) { const q = (da[k] + LA * (a[k] || 0)) / n; ga[k] = (ga[k] || 0) + q * q; a[k] = (a[k] || 0) - 0.2 * q / Math.sqrt(ga[k] + 1e-7); }
  }
  return { w: [...w].map(x => +x.toFixed(4)), a: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, +v.toFixed(3)])) };
}
export const line = (say, R) => { const ok = say.filter(x => x.b.y).length, ns = R.filter(r => r.clue?.id !== 'social').length, soc = say.filter(x => x.r.clue?.id !== 'social'), g = wilson(ok, say.length); return `speaks ${pct(say.length, R.length)} (${say.length} of ${R.length}), right ${pct(ok, say.length)} [${g.map(x => (100 * x).toFixed(1)).join(' to ')}]; without social links speaks ${pct(soc.length, ns)}, right ${pct(soc.filter(x => x.b.y).length, soc.length)}`; };
export function prepare(R, model) { for (const r of R) { if (r.ok && r.ink?.length !== SIDE * SIDE) throw new Error('a drawn control without its picture: ' + r.site); r.p = r.ok ? run(model, r.ink) : null; } return foldsOf(R); }
/** Lowest line where the names spoken reach the target, all together and without social links. Equal scores stand or fall together, and the number is kept exactly as the runtime compares it (score >= t). */
export function cutoff(rows, target, least = 40, leastPlain = 20) { // leastPlain 0: only all names together have to reach it
  for (const r of rows) if (!Number.isFinite(r.s)) throw new Error('a score is not a number');
  const q = rows.slice().sort((a, b) => b.s - a.s); let k = 0, ns = 0, ks = 0, t = 2, n = 0;
  q.forEach((r, i) => { k += r.y ? 1 : 0; if (!r.soc) { ns++; ks += r.y ? 1 : 0; } if (i + 1 < q.length && q[i + 1].s === r.s) return; if (i + 1 >= least && k >= target * (i + 1) - 1e-9 && (!leastPlain || ns >= leastPlain && ks >= target * ns - 1e-9)) { t = r.s; n = i + 1; } });
  const said = rows.filter(r => r.s >= t); if (said.length !== n) throw new Error('the count does not hold at runtime'); return { t, n };
}
export function learn(R, method, target, how = teach) {
  const C = R.map(r => ({ r, c: METHODS[method](r, r.p).map(c => ({ ...c, y: strictly(c, r) ? 1 : 0 })) }));   // learned on the strict reading
  const seen = {}; for (const x of C) for (const c of x.c) { const k = x.r.site + c.by + c.id; seen[k] = (seen[k] || 0) + 1; } // fifty equal buttons on one site must not teach fifty times
  for (const x of C) for (const c of x.c) c.v = 1 / Math.sqrt(seen[x.r.site + c.by + c.id]);
  const folds = [0, 1, 2, 3, 4].map(g => how(C.filter(x => x.r.g !== g).flatMap(x => x.c)));
  const all = C.map(x => ({ r: x.r, b: pick(x.c, folds[x.r.g]) })).filter(x => x.b).sort((x, y) => y.b.s - x.b.s);
  // Lowest threshold where all names together reach the target AND the names that are not social links reach it on their own.
  const S = all.map(x => ({ s: x.b.s, y: x.b.y, soc: x.r.clue?.id === 'social' })); let { t, n } = cutoff(S, target), loose = false;
  if (!n && method !== 'both together') { ({ t, n } = cutoff(S, target, 40, 0)); loose = n > 0; } // a single method that never gets there without social links is still shown, with that said
  return { policy: { ...how(C.flatMap(x => x.c)), t }, say: all.filter(x => x.b.s >= t), quiet: all.filter(x => x.b.s < t), all, loose };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , mf, out = '', target = '0.965'] = process.argv, parts = ['val', 'test'].map(p => load(p)), train = new Set(load('train').pages.map(p => p.page)), all = Object.assign(parts.flat(), { sites: parts.reduce((a, p) => a + p.sites, 0) }), fit0 = all.filter(r => r.en && (r.ok || r.clue)), R = prepare(fit0.filter(r => !train.has(r.page)), openModel(mf)); const P = {}, st = {};
  for (const p of parts) for (const k in p.stats) st[k] = (st[k] || 0) + p.stats[k]; console.log(`left out: ${fit0.length - R.length} controls on pages that training sites lead to as well; names the browser ignored ${st.ignoredNamed || 0}, did not tell ${(st.unavailable || 0) + (st.unavailableNamed || 0)}, unreadable records ${st.unreadable || 0}, not saved because a page had over 120 ${parts.flatMap(p => p.pages).reduce((a, p) => a + p.over, 0)}`);
  console.log(`validation: ${all.sites} sites opened, ${new Set(R.map(r => r.site)).size} with picture-only controls in English, ${R.length} controls, ${R.filter(r => !r.ok).length} could not be drawn. Threshold aims at ${target}`);
  for (const m in METHODS) {
    // each method gets the kind of rule that lets it speak more often at the same target
    const [L, kind] = [[learn(R, m, +target, fit), 'weights'], [learn(R, m, +target, teach), 'weights and trees']].sort((a, b) => b[0].say.length - a[0].say.length)[0]; P[m] = L.policy; console.log(kind + (L.loose ? ' (reaches the aim only with social links counted in)' : '')); console.log(`${m}: ${line(L.say, R)} (threshold ${L.policy.t})`); for (const [n, f] of [['phone size', x => x.r.mobile], ['desktop size', x => !x.r.mobile], ['no words in the code', x => !x.r.clue]]) console.log('   ' + n + ': ' + line(L.say.filter(f), R.filter(r => f({ r }))));
    if (process.env.WRONG && m === (process.env.WRONG === '1' ? 'both together' : process.env.WRONG)) { console.log(L.say.filter(x => !x.b.y).slice(0, 60).map(x => `  ${x.b.by} ${x.b.s.toFixed(2)} "${x.r.name.slice(0, 40)}" => ${x.b.say} | ${x.r.site} ${x.r.kinds} ${(x.r.clues.icon[0] || '').slice(0, 30)}`).join('\n')); console.log('quiet but right: ' + L.quiet.filter(x => x.b.y).slice(0, 40).map(x => `${x.b.by} ${x.b.s.toFixed(2)} "${x.r.name.slice(0, 30)}" => ${x.b.say}`).join('; ')); }
  }
  if (out) fs.writeFileSync(out, JSON.stringify(P));
}
