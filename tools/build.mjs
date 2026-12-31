// Builds extension/content.js, dist/button-namer.js (copy and paste) and the zip-ready extension folder.
import { build } from 'esbuild'; import fs from 'node:fs'; import { createCanvas } from '@napi-rs/canvas';
const o = { bundle: true, format: 'iife', minify: true, charset: 'ascii', loader: { '.bin': 'binary' }, logLevel: 'error', target: 'chrome120', legalComments: 'none' };
fs.mkdirSync('dist', { recursive: true });
await build({ ...o, entryPoints: ['src/entry/content.js'], outfile: 'extension/content.js' });
await build({ ...o, entryPoints: ['src/entry/paste.js'], outfile: 'dist/button-namer.js' });
fs.copyFileSync('dist/button-namer.js', 'demo/button-namer.js');
for (const s of [16, 48, 128]) { // a speech bubble with a cursor-like bar: "a button that says its name"
  const c = createCanvas(s, s), x = c.getContext('2d'), u = s / 16; x.fillStyle = '#0b6b4f'; x.beginPath(); x.roundRect(0.5 * u, 1 * u, 15 * u, 11 * u, 3.4 * u); x.fill(); x.beginPath(); x.moveTo(4 * u, 11 * u); x.lineTo(4 * u, 15.4 * u); x.lineTo(9 * u, 11 * u); x.fill();
  x.strokeStyle = '#fbfaf6'; x.lineWidth = 1.7 * u; x.lineCap = 'round'; for (const [px, h] of [[4.4, 1.2], [8, 2.8], [11.6, 1.2]]) { x.beginPath(); x.moveTo(px * u, (6.5 - h) * u); x.lineTo(px * u, (6.5 + h) * u); x.stroke(); }
  fs.writeFileSync(`extension/icon${s}.png`, c.toBuffer('image/png'));
}
for (const f of ['src/model.bin', 'extension/content.js', 'dist/button-namer.js']) console.log(f, (fs.statSync(f).size / 1024).toFixed(1) + ' KB');
