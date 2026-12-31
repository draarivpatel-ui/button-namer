// Applies the rule in docs/v2/RULES.md, "Which network ships". node tools/choose.mjs speed.json out.json   (reads what tools/candidate.sh made in tmp/cand)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
export const SIZE = 300000, MS = 50, GAP = 0.005;
/** L: [{ name, bytes, right, of, ms }] -> { best, chosen, out } */
export function pick(L) {
  for (const x of L) if (![x.bytes, x.right, x.of, x.ms].every(Number.isFinite) || x.of !== L[0].of) throw new Error(`${x.name}: a number is missing, or counted on other icons`);
  const inn = L.filter(x => x.bytes <= SIZE && x.ms < MS); if (!inn.length) throw new Error('no network is inside the limits');
  const best = inn.reduce((a, x) => x.right > a.right || x.right === a.right && x.bytes < a.bytes ? x : a), near = inn.filter(x => best.right - x.right < GAP * best.of - 1e-9), chosen = near.reduce((a, x) => x.bytes < a.bytes || x.bytes === a.bytes && x.right > a.right ? x : a);
  return { best: best.name, chosen: chosen.name, out: L.filter(x => !inn.includes(x)).map(x => x.name) };
}
/** Who takes part, and how each was made. */
export const ALL = { ...Object.fromEntries([['mac1', 26000, 32], ['cloud1', 120000, 64], ['cloud2act', 120000, 64]].map(([n, steps, side]) => [n, { w: '20,44,92,176', deep: '1,3,2', seed: 1, steps, side }])), ...Object.fromEntries([['tiny2', '20,44,92,176', '1,3,2'], ['big2', '32,64,128,256', '2,3,2'], ['big3', '40,88,176,344', '2,3,2']].map(([n, w, deep]) => [n, { w, deep, seed: 7, steps: 100000, side: 64 }])) };
/** Throws unless exactly the written networks are there, finished, made as written and counted on the 1,740 icons, with 20 quiet pages on the M1. */
export function check(L, S) {
  if (L.map(x => x.name).sort().join() !== Object.keys(ALL).sort().join()) throw new Error('not the networks of the rule: ' + L.map(x => x.name));
  if (S.machine !== 'Apple M1' || !(S.rounds >= 20) || !(Math.max(S.loadBefore, S.loadAfter) < 4)) throw new Error('the timing needs 20 pages on a quiet M1 laptop');
  for (const x of L) { if (x.of !== 1740) throw new Error(x.name + ' was not counted on the 1,740 icons'); for (const [k, v] of Object.entries({ ...ALL[x.name], name: x.name, bits: 4, at: x.made.steps })) if ((x.made[k] ?? (k === 'side' ? 32 : undefined /* the first one did not write it down */)) !== v) throw new Error(`${x.name}: ${k} is ${x.made[k]}, not ${v}`); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , speed, out] = process.argv, S = JSON.parse(fs.readFileSync(speed)), names = Object.keys(ALL);
  const L = names.map(n => { const C = path.join('tmp/cand', n), i = JSON.parse(fs.readFileSync(C + '-icons.json')), t = S.nets[n]?.['median, as a script']; return { name: n, bytes: fs.statSync(C + '.bin').size, offset: +/^CHOSEN ([\d.]+):/m.exec(fs.readFileSync(C + '-offset.txt', 'utf8'))[1], right: i.gate.right, of: i.gate.of, forced: i.forced98.right, ms: t?.work, made: JSON.parse(fs.readFileSync(C + '-made.json')) }; });
  check(L, S);
  const r = pick(L); fs.writeFileSync(out, JSON.stringify({ ...r, speed: S, networks: L }, null, 1));
  for (const x of L) console.log(`${x.name}: ${x.bytes} bytes, offset ${x.offset}, ${(100 * x.right / x.of).toFixed(1)}% (${x.right} of ${x.of}), forced ${(100 * x.forced / x.of).toFixed(1)}%, ${x.ms} ms`); console.log(`best score ${r.best}, chosen ${r.chosen}`);
}
