// How much to take off the "not sure" score. Chosen once, on version 1's validation families (part 1), with the exported model file at offset 0.  node tools/offset.mjs model.bin
// Rule, written before looking: offsets 0 to 2 in steps of 0.25; icons that are none of our actions may get an action as best answer at most 5 points more often than at 0; among those the most action icons right, ties to the smaller offset.
import fs from 'node:fs'; import { createCanvas, Path2D } from '@napi-rs/canvas'; import { inkMap, inkBox, fit } from '../src/mask.js'; import { parseSvg, svgInk } from '../src/svgtext.js'; import { OTHER } from '../src/actions.js'; import { run } from '../src/model.js'; import { openModel, pct } from './policy.mjs';
export const STEPS = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2], ROOM = 0.05;
/** rows: { y, fam, l: 99 log scores }. */
export const at = (rows, d) => { let a = 0, n = 0, f = 0, m = 0; for (const r of rows) { let t = 0; for (let i = 1; i < OTHER; i++) if (r.l[i] > r.l[t]) t = i; if (r.l[OTHER] - d > r.l[t]) t = OTHER; if (r.y < OTHER) { n++; a += t === r.y; } else { m++; f += t < OTHER; } } return { d, right: a, actions: n, named: f, others: m }; };
export const choose = rows => { const z = at(rows, 0); return STEPS.map(d => at(rows, d)).filter(x => x.named / x.others <= z.named / z.others + ROOM + 1e-12).sort((x, y) => y.right - x.right || x.d - y.d)[0]; };
if (process.argv[1].endsWith('offset.mjs')) {
  const env = { Path2D, makeCanvas: createCanvas }, model = openModel(process.argv[2]), sp = JSON.parse(fs.readFileSync('docs/v2/split.json')), fam = new Map(sp.opened_families.flatMap(f => f.map(s => [s, f[0]]))), src = {}, rows = [];
  for (const [set, name, y, part, dup] of JSON.parse(fs.readFileSync('data/v2/heldout-val.json'))) {
    if (dup || part !== 1) continue; const d = src[set] ||= JSON.parse(fs.readFileSync(`data/iconify/json/${set}.json`)), ic = d.icons[name], g = k => ic[k] ?? d[k], ink = svgInk(parseSvg(ic.body), [g('left') ?? 0, g('top') ?? 0, g('width') ?? 16, g('height') ?? 16], { color: '#000' }, env, 96, inkMap, inkBox); if (!ink) throw new Error(set + ':' + name + ' could not be drawn');
    rows.push({ y, fam: fam.get(set), l: Array.from(run(model, fit(ink, 96, 96)), v => Math.log(v + 1e-30)) });
  }
  const show = x => `${pct(x.right, x.actions)} (${x.right} of ${x.actions}), others named ${pct(x.named, x.others)}`; for (const d of STEPS) console.log(`offset ${d}: ${show(at(rows, d))}`);
  const F = [...new Set(rows.map(r => r.fam))], out = F.map(f => { const c = choose(rows.filter(r => r.fam !== f)), t = rows.filter(r => r.fam === f); return { f, d: c.d, ...at(t, c.d), zero: at(t, 0) }; }), sum = k => out.reduce((a, x) => a + x[k], 0);
  console.log('chosen on five families, looked at on the sixth: ' + out.map(x => `${x.f} offset ${x.d} ${x.right}/${x.actions} (${x.zero.right} at 0)`).join(', ')); console.log(`  together ${pct(sum('right'), sum('actions'))}, at 0 ${pct(out.reduce((a, x) => a + x.zero.right, 0), sum('actions'))}`);
  const c = choose(rows); console.log(`CHOSEN ${c.d}: ${show(c)}`);
}
