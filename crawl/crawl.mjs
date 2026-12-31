// Visits each home page once with a clean headless browser and saves its picture-only controls.
// node crawl.mjs sites.json outdir parts first last [workers=6]
import { chromium } from 'playwright'; import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path';
import { loadImage, createCanvas } from '@napi-rs/canvas';
const [, , list, dir, parts, first, last, nw = '6'] = process.argv, here = import.meta.dirname;
const all = JSON.parse(fs.readFileSync(list)).filter(s => parts.split(',').includes(s.part)).slice(+first, +last);
const code = fs.readFileSync(path.join(here, 'inpage.bundle.js'), 'utf8'); fs.mkdirSync(dir, { recursive: true });
const todo = all.filter(s => !fs.existsSync(`${dir}/${s.site}.json.gz`)); let at = 0, done = 0; const t0 = Date.now(), why = {};
const sleep = ms => new Promise(r => setTimeout(r, ms)), cap = (p, ms, w) => { let t; return Promise.race([p, new Promise((_, j) => t = setTimeout(() => j(new Error(w)), ms))]).finally(() => clearTimeout(t)); };
let browser; const open = () => chromium.launch({ headless: true, args: ['--mute-audio', '--disable-extensions', '--no-first-run'] }); browser = await open();
async function family(site) { // public filter for adult and harmful sites
  try { const r = await fetch(`https://family.cloudflare-dns.com/dns-query?type=A&name=${site}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) }); const j = await r.json(); const a = (j.Answer || []).filter(x => x.type === 1).map(x => x.data); return !a.length ? 'no-address' : a.includes('0.0.0.0') ? 'filtered' : ''; } catch { return 'no-address'; }
}
async function visit(s) {
  const rec = { site: s.site, part: s.part, mobile: s.mobile }; const f = await family(s.site); if (f) return { ...rec, fail: f };
  const ctx = await browser.newContext({ viewport: s.mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: s.mobile, hasTouch: s.mobile, locale: 'en-US', acceptDownloads: false, serviceWorkers: 'block' });
  try {
    ctx.on('page', p => { p.on('dialog', d => d.dismiss().catch(() => {})); }); const p = await ctx.newPage();
    await p.route('**/*', r => r.request().resourceType() === 'media' ? r.abort() : r.continue());
    let res; try { res = await p.goto('https://' + s.site + '/', { waitUntil: 'domcontentloaded', timeout: 25000 }); } catch (e) { return { ...rec, fail: /ERR_\w+/.exec(e.message)?.[0] || 'timeout' }; }
    rec.status = res?.status(); if (!(rec.status < 400)) return { ...rec, fail: 'http-' + rec.status };
    await p.waitForLoadState('load', { timeout: 9000 }).catch(() => {}); await sleep(1500);
    await p.mouse.wheel(0, 1500).catch(() => {}); await sleep(700); await p.evaluate(() => scrollTo(0, 0)).catch(() => {}); await sleep(500);
    await p.evaluate(code); Object.assign(rec, await cap(p.evaluate(() => globalThis.__namer.collect()), 25000, 'collect-timeout'));
    if (!rec.out.length) return rec;
    const cdp = await ctx.newCDPSession(p); // the browser's own idea of each name, to test ours
    await cap((async () => { for (const c of rec.out) { const { result } = await cdp.send('Runtime.evaluate', { expression: `globalThis.__els[${c.i}]` }); const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false }); if (nodes[0]) c.ax = nodes[0].ignored ? null : nodes[0].name?.value ?? ''; // no answer at all stays unset } })(), 12000, 'ax').catch(() => {});
    const bottom = Math.min(7000, Math.max(...rec.out.map(c => c.rect[1] + c.rect[3])) + 20), W = s.mobile ? 390 : 1280;
    const png = await p.screenshot({ fullPage: true, clip: { x: 0, y: 0, width: W, height: Math.max(50, bottom) }, type: 'jpeg', quality: 80, timeout: 12000, animations: 'allow' }).catch(() => null);
    if (png) { const im = await loadImage(png); for (const c of rec.out) { const [x, y, w, h] = c.rect; if (y + h > bottom || w > 400) continue; const m = Math.max(w, h, 24) * 1.25, cv = createCanvas(56, 56); cv.getContext('2d').drawImage(im, x + w / 2 - m / 2, y + h / 2 - m / 2, m, m, 0, 0, 56, 56); c.shot = cv.toBuffer('image/jpeg', 80).toString('base64'); } }
    return rec;
  } catch (e) { return { ...rec, out: undefined, fail: String(e.message).split('\n')[0].slice(0, 80) }; } finally { await cap(ctx.close(), 8000, 'close').catch(() => {}); }
}
async function worker() {
  while (at < todo.length) {
    const s = todo[at++]; let r = await cap(visit(s), 90000, 'site-timeout').catch(e => ({ ...s, fail: e.message }));
    const k = r.fail || 'ok'; why[k] = (why[k] || 0) + 1; r.when = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(`${dir}/${s.site}.json.gz`, zlib.gzipSync(JSON.stringify(r)));
    if (++done % 25 === 0) console.log(done, '/', todo.length, Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(why));
    if (!browser.isConnected()) browser = await open();
  }
}
await Promise.all(Array.from({ length: Math.min(6, +nw) }, worker)); await browser.close().catch(() => {});
console.log('finished', done, Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(why)); process.exit(0);
