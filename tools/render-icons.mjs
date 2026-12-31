// Draws every usable icon with the product's own drawing code. Output: data/icons/<set>.bin (64x64 bytes each) and <set>.json.
// usage: node tools/render-icons.mjs <worker> <workers>
import fs from 'node:fs';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { iconClass, OTHER } from '../src/actions.js';
import { inkMap, inkBox, fit } from '../src/mask.js';
import { parseSvg, svgInk } from '../src/svgtext.js';
const env = { Path2D, makeCanvas: createCanvas }, S = 64;
export const LICENCES = new Set(['MIT', 'Apache-2.0', 'ISC', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0']);
const NEG = new Set(['Logos', 'Emoji', 'Flags', 'Programming', 'Apps']);
const [w, W] = [+process.argv[2], +process.argv[3]];
const col = JSON.parse(fs.readFileSync('data/iconify/collections.json'));
const DIR = process.argv[5] || (process.argv[4] === 'unclear' ? 'data/unclear' : 'data/icons'); fs.mkdirSync(DIR, { recursive: true });
const HELD = new Set(JSON.parse(fs.readFileSync('docs/v2/split.json')).sealed_families.flat()); // version 2's sealed families
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
// the withicons-* picture sets are painted scenes, not button icons
const sets = Object.keys(col).filter(k => LICENCES.has(col[k].license.spdx) && !k.startsWith('withicons-')).sort((a, b) => col[b].total - col[a].total);
let t0 = Date.now(), n = 0, bad = 0;
for (const [i, set] of sets.entries()) {
  if (i % W !== w) continue;
  const onlyNeg = NEG.has(col[set].category), only = process.argv[4] === 'unclear'; if (only && (onlyNeg || HELD.has(set))) continue; // a sealed set is left before its file is opened
  const d = JSON.parse(fs.readFileSync(`data/iconify/json/${set}.json`)), pos = [], neg = [];
  for (const name in d.icons) { const y = onlyNeg ? OTHER : iconClass(name); if (only) { if (y === -1) neg.push([name, y]); } else if (y === OTHER) neg.push([name, y]); else if (y >= 0) pos.push([name, y]); }
  for (let k = neg.length - 1; k > 0; k--) { const j = (rnd() * (k + 1)) | 0;[neg[k], neg[j]] = [neg[j], neg[k]]; }
  const list = pos.concat(neg.slice(0, only ? 1500 : onlyNeg ? 500 : 1000)), out = [], meta = [];
  for (const [name, y] of list) {
    const ic = d.icons[name], g = k => ic[k] ?? d[k];
    const vb = [g('left') ?? 0, g('top') ?? 0, g('width') ?? 16, g('height') ?? 16];
    let m = null;
    try { const ink = svgInk(parseSvg(ic.body), vb, { color: '#000' }, env, 96, inkMap, inkBox); m = ink && fit(ink, 96, 96, S, 2); } catch (e) { if (bad < 3) console.error(set, name, e.message); }
    if (!m) { bad++; continue; }
    out.push(Buffer.from(m)); meta.push([name, y]); n++;
  }
  fs.writeFileSync(`${DIR}/${set}.bin`, Buffer.concat(out)); fs.writeFileSync(`${DIR}/${set}.json`, JSON.stringify(meta));
}
console.log(`worker ${w}: ${n} icons, ${bad} blank or broken, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
