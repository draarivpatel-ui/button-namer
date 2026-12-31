// Buttons and links with NO name on test sites, against answers written down from the picture and link before any guess was seen.
// FROZEN2=1 node tools/unnamed.mjs [out.json]
import fs from 'node:fs'; import { load, wilson } from './real.mjs'; import { complete, report, frozen } from './goal.mjs'; frozen(); const done = report(true, process.argv[2]); import { METHODS, openModel, prepare, pick, pct } from './policy.mjs';
const W = JSON.parse(fs.readFileSync('docs/v2/unnamed-labels.json')); complete(new Set(W.map(x => x.key)).size, JSON.parse(fs.readFileSync('docs/v2/unnamed-sheet.json')).length, 'answers for the controls on the sheet');
const A = new Map(W.map(x => [x.key, x.ok])), R = load('sealed', { named: false }).filter(r => A.has(r.site + '|' + r.i)), P = JSON.parse(fs.readFileSync('docs/policies.json')); P['both together'] = JSON.parse(fs.readFileSync('src/policy.json')); prepare(R, openModel('src/model.bin'));
const seen = new Set(), U = R.filter(r => { const k = r.site + '|' + r.i; if (seen.has(k)) throw new Error('two controls with one key ' + k); seen.add(k); r.ok2 = A.get(k); return true; }), can = U.filter(r => r.ok2.length), out = { controls: U.length, sites: new Set(U.map(r => r.site)).size, withAnswer: can.length };
complete(U.length, A.size, 'hand read controls found again'); if (U.length < 200) throw new Error('fewer than 200 hand read controls');
console.log(`${U.length} unnamed controls on ${out.sites} sites read by hand; ${can.length} have a name we could give, the others are logos, photos or unclear and should stay silent`);
for (const m in METHODS) {
  const S = U.filter(r => !r.left).map(r => ({ r, b: pick(METHODS[m](r, r.p), P[m]) })).filter(x => x.b && x.b.s >= P[m].t), hit = x => x.b.id === 'social' ? x.r.ok2.includes(x.b.say.replace('Share on ', '')) : x.r.ok2.includes(x.b.id), k = S.filter(hit).length, w = wilson(k, S.length), soc = S.filter(x => x.b.id !== 'social');
  out[m] = { spoke: S.length, right: k, range95: w, named: k / can.length, withoutSocial: { spoke: soc.length, right: soc.filter(hit).length } };
  console.log(`${m}: spoke ${S.length}, right ${k} (${pct(k, S.length)}, range ${w.map(x => (100 * x).toFixed(1)).join(' to ')}), found ${pct(k, can.length)} of the ones with an answer; without social links ${soc.filter(hit).length} of ${soc.length}`);
  if (m === 'both together') console.log('  wrong: ' + S.filter(x => !hit(x)).map(x => `${x.b.say} (read as ${x.r.ok2.join('/') || 'nothing'})`).join('; '));
}
done(out);
