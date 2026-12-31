// A note about pages in other languages, made after the one sealed run. Changes no score.
// node tools/other-languages.mjs          -> counts what the reading in docs/v2/other-languages.json found
// FROZEN2=1 node tools/other-languages.mjs list   -> needs the saved pages, which are not in this repository: draws the same names again (30 at random with the seed 30, then every one that came from the drawing)
import fs from 'node:fs';
if (process.argv[2] === 'list') {
  const { load, strictly } = await import('./real.mjs'), { METHODS, openModel, prepare, pick } = await import('./policy.mjs');
  const R = load('sealed').filter(r => !r.en && (r.ok || r.clue)); prepare(R, openModel('src/model.bin')); const P = JSON.parse(fs.readFileSync('src/policy.json')), S = R.map(r => ({ r, b: pick(METHODS['both together'](r, r.p), P) })).filter(x => x.b && x.b.s >= P.t);
  const mix = W => { let s = 30; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647; for (let i = W.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [W[i], W[j]] = [W[j], W[i]]; } return W; }, W = S.filter(x => !strictly(x.b, x.r)), show = L => L.forEach((x, i) => console.log(i + 1, '|', x.b.say, '|', x.b.by, '|', x.r.name));
  console.log(`${S.length} names given, ${W.length} wrong by the key`); show(mix([...W]).slice(0, 30)); const m = S.filter(x => x.b.by === 'model'); console.log(`${m.length} came from the drawing, ${m.filter(x => strictly(x.b, x.r)).length} right by the key`); show(mix(W.filter(x => x.b.by === 'model')));
} else {
  const d = JSON.parse(fs.readFileSync('docs/v2/other-languages.json')), n = L => `${L.filter(x => x.is === 'right').length} of ${L.length} are right although the key says no`;
  console.log(d.what); console.log('30 at random:', n(d.random)); console.log('all that came from the drawing:', n(d.drawing));
}
