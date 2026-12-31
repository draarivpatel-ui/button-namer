import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { ACTIONS, INDEX, OTHER, iconClass, labelActions } from '../src/actions.js'; import { inkMap, inkBox, fit, SIDE } from '../src/mask.js'; import { parseSvg, svgInk, matrix } from '../src/svgtext.js';
import { clueName } from '../src/clues.js'; import { candidates, decide, sureOf, FEATURES } from '../src/decide.js'; import { loadModel, run } from '../src/model.js';
const env = { Path2D, makeCanvas: createCanvas }, ID = n => { const i = iconClass(n); return i < 0 ? 'unclear' : i === OTHER ? 'other' : ACTIONS[i].id; };
const draw = (b, vb = [0, 0, 24, 24]) => fit(svgInk(parseSvg(b), vb, { color: '#000' }, env, 96, inkMap, inkBox), 96, 96);
const like = (a, b) => { let d = 0, p = 0, q = 0; a.forEach((v, i) => { d += v * b[i]; p += v * v; q += b[i] * b[i]; }); return d / Math.sqrt(p * q); };
const GLASS = '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', S = c => `<g fill="none" stroke="${c}" stroke-width="2">${GLASS}</g>`;

test('icon names', () => { for (const [n, w] of [['search', 'search'], ['magnifying-glass-bold', 'search'], ['x', 'close'], ['circle-x', 'close'], ['shopping-bag-2-line', 'cart'], ['bell-off', 'unclear'], ['box-search', 'unclear'], ['heart-broken', 'unclear'], ['letter-s', 'unclear'], ['pizza', 'other'], ['chevron-left-24-regular', 'previous'], ['rotate-ccw', 'undo']]) assert.equal(ID(n), w, n); });
test('every row is complete', () => { for (const a of ACTIONS) { assert.ok(a.say && a.icons.length && a.clues.length); for (const x of a.also) assert.ok(INDEX.has(x), x); } assert.equal(INDEX.size, ACTIONS.length); });
test('site labels', () => { assert.ok(labelActions('Open search bar').has('search')); assert.ok(labelActions('hamburgerButton').has('menu')); assert.equal(labelActions('Acme Industries').size, 0); assert.equal(labelActions('').size, 0); assert.ok(!labelActions('Research').has('search')); for (const [l, a] of [['Pause video', 'play'], ['Pause video', 'stop'], ['Hide password', 'show'], ['Show password', 'hide'], ['Delete item', 'close'], ['Switch to light mode', 'dark'], ['Unmute', 'mute'], ['Previous slide', 'next'], ['Sign out', 'login']]) assert.ok(!labelActions(l).has(a), l + ' is not ' + a); assert.ok(labelActions('Play/Pause').has('play') && labelActions('Play/Pause').has('pause')); });
test('colour, size, place and plate do not change the picture', () => {
  const a = draw(S('#000'));
  for (const [n, b, vb] of [['white', S('#fff')], ['faded', `<g opacity=".4">${S('#000')}</g>`], ['small in a big frame', `<g transform="translate(60 40)">${S('#c00')}</g>`, [0, 0, 120, 120]], ['on a disc', `<circle cx="12" cy="12" r="22" fill="#06c"/>${S('#fff')}`, [-12, -12, 48, 48]], ['on a gradient', `<linearGradient id="g"><stop stop-color="#024"/><stop offset="1" stop-color="#068"/></linearGradient><rect x="-10" y="-10" width="44" height="44" fill="url(#g)"/>${S('#fff')}`, [-10, -10, 44, 44]]]) assert.ok(like(a, draw(b, vb)) > 0.95, n + ' ' + like(a, draw(b, vb)));
});
test('direction is kept', () => assert.ok(like(draw('<path d="M9 4l8 8-8 8" fill="none" stroke="#000" stroke-width="2"/>'), draw('<path d="M15 4l-8 8 8 8" fill="none" stroke="#000" stroke-width="2"/>')) < 0.6));
test('svg parts: use, symbol, mask, clip, style rules, bad input', () => {
  const a = draw(S('#000'));
  assert.ok(like(a, draw(`<defs><g id="k">${S('#000')}</g></defs><use href="#k"/>`)) > 0.99); assert.ok(like(a, draw(`<symbol id="k" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2">${GLASS}</symbol><use xlink:href="#k" width="24" height="24"/>`)) > 0.99);
  assert.ok(like(a, draw(`<style>.k{fill:none;stroke:#000;stroke-width:2}</style><g class="k">${GLASS}</g>`)) > 0.99); assert.ok(like(a, draw(`<clipPath id="c"><rect width="24" height="24"/></clipPath><g clip-path="url(#c)">${S('#000')}</g>`)) > 0.99);
  assert.ok(like(draw('<path d="M2 2h9v20H2z"/>'), draw('<mask id="m"><path fill="#fff" d="M2 2h9v20H2z"/></mask><path mask="url(#m)" d="M0 0h24v24H0z"/>')) > 0.98);
  for (const bad of ['', '<', '<svg', '<path d="nonsense"/>', '<use href="#self" id="self"/>', '<g>'.repeat(5000), '<path d="M0 0" transform="rotate("/>']) assert.doesNotThrow(() => svgInk(parseSvg(bad), [0, 0, 24, 24], {}, env, 96, inkMap, inkBox), bad.slice(0, 20));
  const t = Date.now(); parseSvg('<svg><path ' + ' '.repeat(50000)); parseSvg('<svg ' + 'a="b" '.repeat(20000)); parseSvg('<'.repeat(100000)); parseSvg('<!--'.repeat(20000)); parseSvg('<style>' + '.a{'.repeat(20000)); parseSvg('<a ' + 'b '.repeat(20000)); parseSvg('<path ' + 'd="'.repeat(20000)); assert.ok(Date.now() - t < 500, 'odd text must not hang the parser: ' + (Date.now() - t)); assert.deepEqual(matrix('translate(3 4) scale(2)'), [2, 0, 0, 2, 3, 4]);
});
test('words around a control', () => {
  const c = o => clueName({ icon: [], self: [], near: [], href: '', type: '', form: false, ...o })?.say ?? null;
  assert.equal(c({ icon: ['fa fa-search'] }), 'Search'); assert.equal(c({ self: ['btn-close'] }), 'Close'); assert.equal(c({ icon: ['icon-zoom-in'] }), 'Zoom in'); assert.equal(c({ self: ['wp-image attachment-large size-large'] }), null);
  assert.equal(c({ href: 'tel:123' }), 'Call'); assert.equal(c({ href: 'https://www.facebook.com/x', host: 'www.facebook.com', full: 'https://www.facebook.com/x' }), 'Facebook'); assert.equal(c({ href: 'x', host: 'www.facebook.com', full: 'https://www.facebook.com/sharer.php?u=1' }), 'Share on Facebook');
  assert.equal(c({ href: 'x', host: 'netflix.com', full: 'https://netflix.com/' }), null, 'netflix.com is not x.com'); assert.equal(c({ href: '/', host: 'a.com', same: true, path: '/' }), 'Home'); assert.equal(c({ href: '#', host: 'a.com', same: true, path: '/', hash: '' }), null);
});
test('speaks only when sure', () => {
  const p = new Float32Array(OTHER + 1); p[INDEX.get('search')] = 1; const w = Array(FEATURES.length).fill(0); w[FEATURES.indexOf('model')] = 1;
  assert.equal(decide(null, p, { w, a: {}, t: 0.9 }).say, 'Search'); assert.equal(decide(null, null, { w, a: {}, t: 0.9 }), null); p.fill(1 / 99); assert.equal(decide(null, p, { w, a: {}, t: 0.9 }), null); for (const c of candidates({ id: 'social', say: 'X', from: 'link' }, p)) assert.equal(c.f.length, FEATURES.length);
});
test('the shipped model gives the same answers as the training code', () => {
  const b = fs.readFileSync(new URL('../src/model.bin', import.meta.url)), m = loadModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), d = JSON.parse(fs.readFileSync(new URL('./parity.json', import.meta.url))), top = a => a.indexOf(Math.max(...a));
  let far = 0; d.x.forEach((x, i) => { const p = run(m, Buffer.from(x, 'base64')); assert.equal(top([...p]), top(d.p[i]), 'picture ' + i); p.forEach((v, j) => { far = Math.max(far, Math.abs(v - d.p[i][j])); }); }); assert.equal(d.x.length, 48); assert.ok(far < 0.00001, 'largest difference ' + far); assert.ok(b.length <= 300000, 'model file is at most 300 KB');
});

test('the other side of a switch is never right', async () => { const { right } = await import('../tools/real.mjs'), t = (name, id) => right({ id, say: '' }, { name, clues: {} }); for (const [n, id] of [['Switch to dark mode', 'light'], ['Switch to light mode', 'dark'], ['Enter full screen', 'exitfullscreen'], ['Exit full screen', 'fullscreen'], ['Exit full screen', 'zoomin'], ['Pause', 'play'], ['Next', 'previous']]) assert.equal(t(n, id), false, n + ' ' + id); assert.ok(t('Exit full screen', 'exitfullscreen') && t('Change theme', 'dark')); });

test('the learned rule has one weight for every fact', async () => { const fs = await import('node:fs'); assert.equal(JSON.parse(fs.readFileSync(new URL('../src/policy.json', import.meta.url))).w.length, FEATURES.length - 5); });
test('trees add to the weighted sum', () => { const f = Array(FEATURES.length).fill(0); f[2] = 1; const c = { by: 'clue', id: 'search', f }, w = Array(FEATURES.length - 5).fill(0); assert.equal(sureOf(c, { w, a: {}, trees: [[2, 0.5, -3, [-1, 1, 2, 9]]] }), 1 / (1 + Math.exp(-2))); });
test('the picture the product draws fits the shipped model, from drawing to answer', () => {
  const b = fs.readFileSync(new URL('../src/model.bin', import.meta.url)), m = loadModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), p = run(m, draw(S('#000'))); assert.equal(m.side, SIDE); assert.equal(p.length, OTHER + 1); assert.ok(Math.abs([...p].reduce((a, v) => a + v, 0) - 1) < 1e-4); assert.equal(ACTIONS[p.indexOf(Math.max(...p.subarray(0, OTHER)))].id, 'search');
});
