// What kind of code do the 210 real buttons without a name have? The made up shop on the demo page copies that mix.
// FROZEN2=1 node tools/demo-mix.mjs   -> needs the saved pages, which are not in this repository. Never runs the network and shows no guess.
// Rule, written before the page was changed and before anybody looked at what the tool says on it:
//   20 controls without a name, shared out like the four kinds below (largest remainder). For each one the code of a real control of that kind is drawn at random (seed 2027), one draw, no second.
//   As the shop has them, the third kind was drawn once each among real menu, search, previous and next controls, and the fourth among real buttons only. The first writing of this rule did not say so, a reviewer found it.
//   Buttons of the shop beyond these 20 get a proper name from the shop, as most buttons on real pages have. The page is not changed afterwards to get another count.
import fs from 'node:fs'; import { load } from './real.mjs'; import { ACTIONS, INDEX, norm } from '../src/actions.js';
const A = new Map(JSON.parse(fs.readFileSync('docs/v2/unnamed-labels.json')).map(x => [x.key, x.ok])), R = load('sealed', { named: false }).filter(r => A.has(r.site + '|' + r.i)), kinds = { 'link to a social site': [], 'logo, photo or unclear, no name to give': [], 'action, its word is in the code or the link': [], 'action, only other code': [] }, names = Object.keys(kinds), flat = s => ' ' + norm(s.replace(/([a-z0-9])([A-Z])/g, '$1 $2')) + ' ';
for (const r of R) {
  const ok = A.get(r.site + '|' + r.i), c = r.clues, code = [flat([...c.icon, ...c.self].join(' ')), flat(c.path || '')], own = ok.filter(o => INDEX.has(o)).flatMap(o => ACTIONS[INDEX.get(o)].clues.map(norm));
  kinds[names[!ok.length ? 1 : ok.every(o => !INDEX.has(o)) ? 0 : own.some(w => code.some(t => t.includes(' ' + w + ' '))) ? 2 : 3]].push({ ok, tag: r.tag, icon: c.icon, self: c.self, host: c.host || '', kinds: r.kinds });
}
const want = names.map(k => kinds[k].length / R.length * 20), n = want.map(Math.floor); for (const i of want.map((v, i) => [v - n[i], i]).sort((a, b) => b[0] - a[0]).slice(0, 20 - n.reduce((a, b) => a + b)).map(x => x[1])) n[i]++;
names.forEach((k, i) => console.log(`${kinds[k].length} of ${R.length}: ${k} -> ${n[i]} of 20`)); console.log(`${R.filter(r => r.clues.icon.length || r.clues.self.length).length} carry a class, id or file name, ${R.filter(r => r.clues.host).length} a link target`);
let s = 2027; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647, draw = (L, k) => { L = [...L]; const o = []; while (o.length < k) o.push(L.splice(Math.floor(rnd() * L.length), 1)[0]); return o; }, show = (t, x) => console.log(`${t} | ${x.ok.join('/') || 'nothing'} | ${x.tag} | picture ${JSON.stringify(x.icon)} | itself ${JSON.stringify(x.self)} | ${x.host} | ${x.kinds}`);
draw(kinds[names[0]], n[0]).forEach(x => show('social', x)); draw(kinds[names[1]], n[1]).forEach(x => show('cover', x));
for (const a of ['menu', 'search', 'previous', 'next']) show(a, draw(kinds[names[2]].filter(x => x.ok[0] === a), 1)[0]); draw(kinds[names[3]].filter(x => x.tag === 'button'), n[3]).forEach(x => show('button with other code', x));
