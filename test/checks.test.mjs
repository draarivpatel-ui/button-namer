// The checks an outside review asked for before version 2's freeze. Each was written to fail on the code as it was.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process';
import { FEATURES } from '../src/decide.js'; import { INDEX, OTHER } from '../src/actions.js'; import { loadModel, run } from '../src/model.js';
const root = path.join(import.meta.dirname, '..'), real = await import('../tools/real.mjs'), pol = await import('../tools/policy.mjs'), icon = f => fs.readFileSync(path.join(root, f), 'utf8');
const py = path.join(root, '.venv/bin/python'), hasPy = fs.existsSync(py), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bn-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const row = (name, o = {}) => ({ name, clues: { icon: [], self: [], near: [], href: '', ...(o.clues || {}) }, clue: null, ...o });

test('export: a tiny network trained with 4 bits becomes a 4 bit file, anything else is refused', { skip: !hasPy }, () => {
  execFileSync(py, ['-c', `
import sys,torch; sys.path.insert(0,'train'); from net import Net
for b in (4,0): torch.save(dict(ema=Net(w=(20,44,92,176),deep=(1,3,2)).state_dict(),args=dict(w='20,44,92,176',deep='1,3,2',bits=b),hist=[]),sys.argv[1]+f'/b{b}.pt')`, tmp], { cwd: root });
  const out = path.join(tmp, 'm.bin'), r = spawnSync(py, ['train/export.py', path.join(tmp, 'b4.pt'), out], { cwd: root }); assert.equal(r.status, 0, String(r.stderr));
  const b = fs.readFileSync(out), m = loadModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); for (const l of m.layers) assert.equal(l.b4, l.t === 'pw' || l.t === 'head', l.t); assert.ok(b.length <= 300000, String(b.length));
  assert.notEqual(spawnSync(py, ['train/export.py', path.join(tmp, 'b0.pt'), out], { cwd: root }).status, 0, 'a network without 4 bit training must not be exported');
});
test('extras: a sealed set is never packed', { skip: !hasPy }, () => {
  const r = spawnSync(py, ['-c', "import sys; sys.path.insert(0,'tools'); from pack2 import check_sources; check_sources(['data/unclear/free.bin','data/unclear/shut.bin'],{'shut'})"], { cwd: root }); assert.notEqual(r.status, 0); assert.match(String(r.stderr), /1 sealed sets/);
});
test('threshold: ties stay together and the exact number is kept', () => {
  const rows = Array.from({ length: 42 }, (_, i) => ({ s: 0.970049, y: i === 10 || i === 41 ? 0 : 1, soc: false })); let c = pol.cutoff(rows, 0.965); assert.ok(c.t > 1, 'the whole tied group is 40 of 42, so nothing qualifies'); assert.equal(rows.filter(r => r.s >= c.t).length, 0);
  const more = [...Array.from({ length: 60 }, (_, i) => ({ s: 0.98000049 + i * 1e-9, y: 1, soc: false })), ...rows.map(r => ({ ...r, y: 0 }))]; c = pol.cutoff(more, 0.965); assert.equal(more.filter(r => r.s >= c.t).length, 60, 'runtime speaks on exactly the counted rows'); assert.equal(c.n, 60); assert.equal(JSON.parse(JSON.stringify(c)).t, c.t);
  assert.throws(() => pol.cutoff([{ s: NaN, y: 1 }], 0.9), /not a number/);
});
test('folds: sites that end on the same page stay together', () => {
  const R = [{ site: 'a.com', page: 'https://z.com/' }, { site: 'b.net', page: 'https://z.com/' }, { site: 'c.org', page: 'https://c.org/' }]; pol.foldsOf(R); assert.equal(R[0].g, R[1].g); assert.ok(R.every(r => r.g >= 0 && r.g < 5));
  assert.equal(real.pageOf('https://www.Z.com/en/?utm=1#top'), real.pageOf('https://z.com/en'));
});
test('site truth: what the browser ignored or did not tell is counted apart', () => {
  assert.deepEqual(real.truthOf({ ax: 'Open menu', name: 'x' }), { state: 'browser', name: 'Open menu' }); assert.deepEqual(real.truthOf({ ax: null, name: 'Menu' }), { state: 'ignored', name: '' }); assert.deepEqual(real.truthOf({ name: 'Menu' }), { state: 'unavailable', name: '' }); assert.deepEqual(real.truthOf({ ax: '', name: 'Menu' }), { state: 'browser', name: '' });
});
test('labels to read are chosen by their own words only', () => {
  assert.equal(real.needsReading(row('Online help', { clue: { id: 'social', say: 'LINE' } })), real.needsReading(row('Online help'))); assert.equal(real.needsReading(row('Zyxwv corp', { clue: { id: 'social', say: 'Facebook' } })), true); assert.equal(real.needsReading(row('Facebook')), false);
  assert.doesNotThrow(() => real.isRead('Constructor'));
});
test('strict reading takes wrong names away and never adds one', () => {
  const soc = say => ({ id: 'social', say }), bad = [[soc('LINE'), row('Online help')], [soc('App Store'), row('Apple Podcasts')], [soc('Share by email'), row('Share on Facebook')], [{ id: 'home', say: 'Home' }, row('Pricing', { clues: { same: true, path: '/', hash: '#pricing', href: '/#pricing' } })], [{ id: 'cart', say: 'Shopping cart' }, row('Quick view breathing wear sleeping bag')], [{ id: 'account', say: 'Account' }, row('Culver s customer story')], [{ id: 'close', say: 'Close' }, row('Find courses close to you')]];
  for (const [g, r] of bad) assert.equal(real.strictly(g, r), false, g.say + ' for ' + r.name);
  for (const [g, r] of [[soc('Facebook'), row('Follow us on Facebook')], [soc('Share by email'), row('Email this page')], [soc('Apple Podcasts'), row('Apple Podcasts')], [soc('X (Twitter)'), row('Twitter')], [{ id: 'home' }, row('Acme logo', { clues: { same: true, path: '/', hash: '', href: '/' } })], [{ id: 'search' }, row('Open search bar')], [{ id: 'cart' }, row('View cart')], [{ id: 'menu' }, row('Toggle navigation')]]) assert.equal(real.strictly(g, r), true, r.name);
  assert.equal(real.strictly({ id: 'search', say: 'Search' }, row('Close search')) && !real.right({ id: 'search', say: 'Search' }, row('Close search')), false);
});
test('single methods see only their own evidence', () => {
  const p = new Float32Array(OTHER + 1).fill(0.001); p[INDEX.get('next')] = 0.9; const f = job => pol.METHODS['drawing alone']({ clue: null, job }, p)[0].f, a = f({ joins: true, mixed: true }), b = f({}); assert.deepEqual(a, b); assert.equal(a.length, FEATURES.length);
});
test('icon goal is counted in whole icons and a missing icon is a failed run', async () => {
  const { need, complete } = await import('../tools/goal.mjs'); assert.equal(need(2087, 0.85), 1774); assert.equal(need(2000, 0.85), 1700); assert.throws(() => complete(2086, 2087, 'icons'), /2086 of 2087/); assert.doesNotThrow(() => complete(5, 5, 'icons'));
  assert.doesNotMatch(icon('tools/icon-test.mjs'), /if \(!ink\) continue/);
});
test('sealed parts need the freeze record, not only a word in the environment', () => {
  const env = { ...process.env, FROZEN2: '1', FREEZE_FILE: path.join(tmp, 'none.txt') }; for (const t of [['tools/icon-test.mjs', 'src/model.bin', 'sealed', path.join(tmp, 'y.json')], ['tools/final.mjs', path.join(tmp, 'x.json')], ['tools/unnamed.mjs', path.join(tmp, 'x.json')], ['tools/unread.mjs', 'sealed']]) { const r = spawnSync(process.execPath, t, { cwd: root, env }); assert.notEqual(r.status, 0, t[0]); assert.match(String(r.stderr), /freeze record/, t[0]); }
});
test('the "not sure" offset keeps to its limit', async () => {
  const { choose, at } = await import('../tools/offset.mjs'), l = (a, o) => { const v = Array(OTHER + 1).fill(-20); v[3] = a; v[OTHER] = o; return v; };
  const rows = [...Array.from({ length: 100 }, (_, i) => ({ y: 3, fam: 'a', l: l(-1, i < 40 ? -0.7 : -3) })), ...Array.from({ length: 100 }, (_, i) => ({ y: OTHER, fam: 'a', l: l(-1, i < 5 ? -0.7 : i < 30 ? -0.1 : 5) }))];
  assert.equal(choose(rows).d, 0.5); assert.equal(at(rows, 0.5).right, 100); assert.ok(at(rows, 1).named / 100 > 0.05);
});
test('the WebAssembly core and the plain way give the same scores, and a cut file is refused', () => {
  const b = fs.readFileSync('src/model.bin'), g = (n = b.length) => b.buffer.slice(b.byteOffset, b.byteOffset + n), A = loadModel(g()), B = loadModel(g(), true); assert.ok(A.core, 'no core'); assert.equal(B.core, null);
  let r = 7; for (let k = 0; k < 40; k++) { const x = Uint8Array.from({ length: A.side ** 2 }, () => { r = r * 48271 % 2147483647; return k < 2 ? k * 255 : r % 10 < k / 4 ? r % 256 : 0; }), p = run(A, x), q = run(B, x); assert.ok(p.every((v, i) => Math.abs(v - q[i]) < 1e-5), 'picture ' + k); assert.ok(Math.abs(p.reduce((a, v) => a + v) - 1) < 1e-4); }
  assert.throws(() => loadModel(g(b.length - 400)), /cut off/); assert.throws(() => run(A, new Uint8Array(9)), /wrong size/);
});
test('a model file the runner cannot run is refused by both ways, never answered wrongly', () => {
  const file = (L, bad) => { const parts = L.map(l => { const n = l.o * l.i * l.k * l.k, s = new Float32Array(l.o).fill(0.01), b = new Float32Array(l.o).fill(bad ? NaN : 0.1); return Buffer.concat([Buffer.from(s.buffer), Buffer.from(b.buffer), Buffer.alloc(n + 3 & ~3, 1)]); }); let h = JSON.stringify({ side: 4, layers: L }); h += ' '.repeat(-h.length & 3); const n = Buffer.alloc(8); n.write('BNM1'); n.writeUInt32LE(h.length, 4); const f = new Uint8Array(Buffer.concat([n, Buffer.from(h), ...parts])); return f.buffer.slice(0); };
  const net = (w, k) => [{ t: 'stem', s: 1, r: 0, o: w, i: 1, k: 3 }, { t: 'dw', s: 1, r: 0, o: w, i: 1, k }, { t: 'pw', s: 1, r: 1, o: w, i: w, k: 1 }, { t: 'head', s: 1, r: 0, o: 99, i: 2 * w, k: 1 }];
  for (const plain of [false, true]) {
    for (const w of [5, 8, 1024]) { const p = run(loadModel(file(net(w, 3)), plain), new Uint8Array(16).fill(255)); assert.ok(Math.abs(p.reduce((a, v) => a + v) - 1) < 1e-4, 'width ' + w); }
    assert.throws(() => loadModel(file(net(1025, 3)), plain), /does not know/); assert.throws(() => loadModel(file(net(8, 1)), plain), /does not know/); assert.throws(() => loadModel(file(net(8, 3), true), plain), /broken/);
    { const n = net(8, 3); n[2].o = 2050; assert.throws(() => loadModel(file(n), plain), /does not/); const q = net(8, 3); q[3].i = 8; assert.throws(() => loadModel(file(q), plain), /does not/); const h = net(8, 3); h[3].o = 98; assert.throws(() => loadModel(file(h), plain), /does not/); assert.throws(() => loadModel(file([]), plain), /not a model/); const t = net(8, 3); t.pop(); assert.throws(() => loadModel(file(t), plain), /does not/); }
  }
});
test('the network is chosen by the written rule', async () => {
  const { pick } = await import('../tools/choose.mjs'), N = (name, bytes, right, ms = 40) => ({ name, bytes, right, of: 1740, ms });
  assert.equal(pick([N('s', 98000, 1532), N('m', 178000, 1550), N('l', 296000, 1558)]).chosen, 'm'); // 8 icons behind: the smaller one
  assert.equal(pick([N('s', 98000, 1532), N('m', 178000, 1549), N('l', 296000, 1558)]).chosen, 'l'); // 9 icons behind is over half a point
  assert.deepEqual(pick([N('s', 98000, 1532), N('m', 178000, 1540), N('l', 296000, 1600, 50)]), { best: 'm', chosen: 's', out: ['l'] }); // too slow
  assert.equal(pick([N('s', 98000, 1500), N('x', 300001, 1700)]).chosen, 's'); assert.throws(() => pick([N('s', 98000, 1500, undefined)].map(x => ({ ...x, ms: undefined }))), /missing/);
  const { check, ALL } = await import('../tools/choose.mjs'), S = { machine: 'Apple M1', rounds: 20, loadBefore: 2, loadAfter: 3.9 }, L = () => Object.keys(ALL).map(name => ({ name, of: 1740, made: { ...ALL[name], name, bits: 4, at: ALL[name].steps } }));
  check(L(), S); for (const bad of [l => l.pop(), l => { l[1].made.steps = l[1].made.at = 5; }, l => l.push({ ...l[0], name: 'more' }), l => { l[3].of = 100; }, l => { l[4].made.seed = 1; }, l => { l[5].made.at = 90000; }, l => { l[4].made.w = '1,2,3,4'; }]) { const l = L(); bad(l); assert.throws(() => check(l, S)); }
  for (const s of [{ loadAfter: 4 }, { rounds: 8 }, { machine: 'Apple M5' }]) assert.throws(() => check(L(), { ...S, ...s }), /quiet M1/);
});
test('sealed: nothing is shown before the result is on disk, and a crash can be told from a result', () => {
  const d = fs.mkdtempSync(path.join(tmp, 'r-')), go = (code, env = {}) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { report } from ${JSON.stringify('file://' + path.join(root, 'tools/goal.mjs'))}; ${code}`], { cwd: d, encoding: 'utf8', env: { ...process.env, ...env } });
  let r = go(`const done = report(true, 'docs/v2/results/a.json'); console.log('SCORE 81'); throw new Error('stopped');`); assert.notEqual(r.status, 0); assert.ok(!r.stdout.includes('SCORE') && !fs.existsSync(d + '/docs/v2/results/a.json')); // the folder did not exist, the crash shows nothing
  r = go(`const done = report(true, 'docs/v2/results/a.json'); console.log('SCORE 81'); done({ x: 1 });`); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /SCORE 81/); assert.equal(fs.readFileSync(d + '/docs/v2/results/a.txt', 'utf8'), 'SCORE 81\n'); assert.equal(JSON.parse(fs.readFileSync(d + '/docs/v2/results/a.json')).x, 1);
  assert.equal(fs.readFileSync(d + '/docs/v2/results/STARTS.txt', 'utf8').trim().split('\n').length, 2); assert.match(go(`report(true, 'docs/v2/results/a.json')`).stderr, /no second run/); assert.match(go(`report(false, './docs/v2/results/b.json')`).stderr, /opened data/); assert.match(go(`report(false, 'b.json')`, { FROZEN2: '1' }).stderr, /opened data/);
});
test('the freeze covers folders and the opened pages, and notices a changed file in them', { skip: !fs.existsSync(path.join(root, '.git')) }, async () => {
  const { list } = await import('../tools/freeze.mjs'), { shaDir } = await import('../tools/goal.mjs'), L = list(), d = fs.mkdtempSync(path.join(tmp, 'f-')); for (const f of ['src/model.bin', 'src/model.js', 'src/policy.json', 'tools/real.mjs', 'tools/strict.mjs', 'tools/policy.mjs', 'docs/policies.json', 'docs/hand-labels.json', 'docs/v2/icon-line.json', 'data/v2/heldout-sealed.json', 'data/v2/out/', 'data/out/', 'data/crawl/sites.json', 'node_modules/@napi-rs/']) assert.ok(L.includes(f), f);
  assert.ok(!L.some(f => /README|hand-labels-sealed/.test(f))); fs.writeFileSync(d + '/a', '1'); const h = shaDir(d); fs.writeFileSync(d + '/a', '2'); assert.notEqual(shaDir(d), h); fs.writeFileSync(d + '/a', '1'); assert.equal(shaDir(d), h); fs.writeFileSync(d + '/b', ''); assert.notEqual(shaDir(d), h);
});
