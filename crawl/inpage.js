// Runs inside a crawled page: finds picture-only controls and returns what the methods may read, plus the site's own name.
import { scan, reachable } from '../src/find.js';
import { nameOf } from '../src/name.js';
import { cluesOf } from '../src/clues.js';
import { paint, partsOf } from '../src/paint.js';
const b64 = u => btoa(String.fromCharCode(...u));
globalThis.__namer = {
  nameOf, cluesOf, paint, partsOf, scan, reachable,
  async collect(max = 120) {
    const all = [], count = { closed: 0 }, stats = {}, t0 = performance.now(), els = [];
    scan(document, el => all.push(el), () => {}, count);
    let visible = 0, unnamed = 0; const out = [];
    for (const el of new Set(all)) try {
      if (!reachable(el)) continue; visible++;
      const name = nameOf(el); if (!name) unnamed++;
      const seen = partsOf(el);
      if (/[\p{L}]{2}/u.test(seen.text) || (seen.text && /[\p{L}\p{N}]/u.test(seen.text) && name)) continue; // has visible words
      if (name && !seen.parts.length && !seen.media) { stats.nothing = (stats.nothing || 0) + 1; continue; } // a named link that shows no picture of its own
      if (out.length >= max) { stats.over = (stats.over || 0) + 1; continue; }
      const p = await paint(el, 64, 2, seen);
      const q = p.ok ? await paint(el, 32, 1, seen) : null;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      stats[p.ok ? 'ok' : p.why] = (stats[p.ok ? 'ok' : p.why] || 0) + 1;
      const src = !name ? '' : el.getAttribute('aria-label') ? 'aria-label' : el.getAttribute('aria-labelledby') ? 'labelledby' : el.getAttribute('title') === name ? 'title' : el.querySelector('img[alt]:not([alt=""])') ? 'alt' : el.querySelector('svg title') ? 'svg-title' : 'hidden-text';
      els.push(el);
      out.push({ i: out.length, tag: el.localName, role: el.getAttribute('role') || '', name: name.slice(0, 200), src, clues: cluesOf(el), ok: p.ok, why: p.why || '', kinds: p.kinds, size: p.size || 0, txt: (p.text || '').slice(0, 20), m64: p.ok ? b64(p.ink) : '', m32: q?.ok ? b64(q.ink) : '', rect: [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round), exp: el.getAttribute('aria-expanded') });
    } catch (e) { stats.error = (stats.error || 0) + 1; stats.stack = String(e.stack).slice(0, 400); }
    globalThis.__els = els;
    return { url: location.href, lang: document.documentElement.lang || '', title: document.title.slice(0, 120), all: all.length, visible, unnamed, closed: count.closed, frames: document.querySelectorAll('iframe').length, stats, ms: Math.round(performance.now() - t0), out };
  },
};
