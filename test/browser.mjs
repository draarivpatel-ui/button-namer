// Browser checks: painting and naming on a page of tricky controls. Run through tools/browser.sh.
import { chromium } from 'playwright'; import fs from 'node:fs'; import assert from 'node:assert/strict';
import { createCanvas, Path2D } from '@napi-rs/canvas'; import { parseSvg, svgInk } from '../src/svgtext.js'; import { inkMap, inkBox, fit } from '../src/mask.js';
const env = { Path2D, makeCanvas: createCanvas }, R = b => fit(svgInk(parseSvg(b), [0, 0, 24, 24], { color: '#000' }, env, 96, inkMap, inkBox), 96, 96);
const want = { search: R('<g fill="none" stroke="#000" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></g>'), menu: R('<path d="M2 4h24v3H2zM2 12h24v3H2zM2 20h24v3H2z"/>'), close: R('<path d="M5 5 19 19M19 5 5 19" stroke="#000" stroke-width="2"/>') };
const like = (a, b) => { let d = 0, p = 0, q = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; p += a[i] * a[i]; q += b[i] * b[i]; } return d / Math.sqrt(p * q); };
const dir = process.env.TMPDIR + '/bn-' + process.pid, b = await chromium.launch({ headless: true, args: ['--mute-audio'] });
try {
  const p = await (await b.newContext()).newPage(); p.on('pageerror', e => console.log('page error', e.message));
  await p.goto('file://' + process.cwd() + '/test/fixtures/controls.html'); await p.addScriptTag({ path: 'crawl/inpage.bundle.js' });
  const r = await p.evaluate(async () => { const N = globalThis.__namer, L = [], c = {}; N.scan(document, e => L.push(e), () => {}, c); const o = []; for (const e of new Set(L)) { const q = await N.paint(e); e.setAttribute('data-n', o.length); o.push({ html: e.outerHTML.slice(0, 90), want: e.dataset.want, name: e.dataset.name, got: N.nameOf(e), ok: q.ok, why: q.why, ink: q.ok ? [...q.ink] : null }); } return { o, c }; });
  let bad = 0;
  const cdp = await p.context().newCDPSession(p); await cdp.send('DOM.enable'); await cdp.send('Accessibility.enable'); const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const flat = []; (function f(n) { flat.push(n); for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) f(k); })(root);
  const ax = new Map(); for (const n of flat) { const i = n.attributes?.indexOf('data-n'); if (i >= 0) { const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { backendNodeId: n.backendNodeId, fetchRelatives: false }); ax.set(+n.attributes[i + 1], nodes[0]?.name?.value ?? ''); } }
  r.o.forEach((x, i) => {
    const s = x.want ? x.ok ? like(x.ink, want[x.want]) : 0 : 1, chrome = (ax.get(i) || '').trim(), okName = x.got === x.name;
    const okPaint = x.want ? s > (x.want === 'menu' ? .6 : .8) : !x.ok;
    if (!okPaint || !okName || chrome !== x.name) { bad++; console.log(okPaint ? '' : 'PAINT ' + s.toFixed(2) + ' ' + (x.why || ''), okName ? '' : `NAME got "${x.got}" want "${x.name}"`, chrome === x.name ? '' : `CHROME says "${chrome}"`, x.html); }
  });
  console.log(`${r.o.length} controls, ${bad} problems, closed shadow roots counted: ${r.c.closed}`); assert.equal(r.c.closed, 1); assert.equal(bad, 0);
} finally { await b.close(); }
