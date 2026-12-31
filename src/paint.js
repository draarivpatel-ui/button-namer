// Redraws what a control shows (SVG, sprite, icon font, picture, CSS shapes) on a small canvas and returns its ink map.
// Everything is drawn from the page's own data. Pictures are only read when the browser allows it.
import { inkMap, inkBox, fit, WORK, SIDE, PAD } from './mask.js';
import { clock } from './clock.js';
import { parseSvg, drawSvg, fitBox, mul } from './svgtext.js';

const NS = 'http://www.w3.org/2000/svg', XL = 'http://www.w3.org/1999/xlink', BIG = 160;
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const env = { Path2D: globalThis.Path2D, makeCanvas };
const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'fill-opacity', 'stroke-opacity', 'opacity', 'visibility', 'display'];
const SHAPES = /^(path|rect|circle|ellipse|line|polyline|polygon|use|g|a|svg|switch)$/;
const kids = el => el.shadowRoot ? [...el.shadowRoot.childNodes] : el.localName === 'slot' && el.assignedNodes().length ? el.assignedNodes() : [...el.childNodes];
const clear = c => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);

// ---- pictures, each address is loaded once ----
const cache = new Map(), texts = new Map();
const once = (m, k, f) => { let v = m.get(k); if (!v) { if (m.size > 400) m.clear(); m.set(k, v = f()); } return v; };
const wait = (p, ms, bad) => Promise.race([p, new Promise(r => setTimeout(r, ms, bad))]);
const readable = im => { try { const c = makeCanvas(1, 1), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); return true; } catch { return false; } };
const dataSvg = u => { const m = /^data:image\/svg\+xml([^,]*),([\s\S]*)$/i.exec(u); if (!m) return ''; try { return /;base64/i.test(m[1]) ? new TextDecoder().decode(Uint8Array.from(atob(decodeURIComponent(m[2])), c => c.charCodeAt(0))) : decodeURIComponent(m[2].replace(/%(?![0-9a-f]{2})/gi, '%25')); } catch { return ''; } };
// Only picture files the page itself is already showing are read. When the browser asks for a second read, it goes to the same address without cookies.
/** -> { svg: parsed } | { im } | null (not readable) */
function picture(url, el) {
  if (el && !el.complete) return null;
  return once(cache, url, async () => {
    const t = dataSvg(url); if (t) return { svg: parseSvg(t) };
    if (el && el.complete && el.naturalWidth && readable(el)) return { im: el };
    if (el && !el.complete) return null; // the page has not loaded it, so neither do we
    const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
    const ok = await wait(new Promise(r => { im.onload = () => r(true); im.onerror = () => r(false); im.src = url; }), 3000, false);
    return ok && im.naturalWidth && clock.time(() => readable(im)) ? { im } : null;
  });
}
const titles = new Map(); // sprite address -> its text, kept only when it has titles inside
/** The title a drawing in a sprite file carries, once that file has been read. */
export function spriteTitle(href) {
  const [u, id] = href.split('#'); let U; try { U = new URL(u, document.baseURI).href; } catch { return ''; }
  let d = titles.get(U); if (!d) return ''; if (typeof d === 'string') { d = new DOMParser().parseFromString(d, 'image/svg+xml'); titles.set(U, d); }
  return [...(d.getElementById(id)?.querySelectorAll('title,text') || [])].map(x => x.textContent).join(' ');
}
const sprite = url => once(texts, url, () => wait(fetch(url, { credentials: 'omit', cache: 'force-cache' }).then(r => r.ok ? r.text() : '').then(t => { if (!t) return null; if (/<(title|text)\b/.test(t)) { if (titles.size > 400) titles.clear(); titles.set(url, t); } return clock.time(() => parseSvg(t)); }).catch(() => null), 4000, null));

// ---- live SVG -> plain nodes for drawSvg ----
function toNode(el, live, parentCS, st) {
  if (el.nodeType !== 1 || ++st.n > 500) return null;
  const tag = el.localName.toLowerCase(); if (/^(title|desc|metadata|script|style|animate|animatetransform|set)$/.test(tag)) return null;
  const n = { tag, a: {}, kids: [] }, cs = getComputedStyle(el);
  for (const t of el.attributes) n.a[t.name.toLowerCase()] = t.value;
  delete n.a.style; delete n.a.class;
  for (const p of PROPS) {
    const v = cs.getPropertyValue(p);
    // not on screen (inside a sprite): keep only what the element sets itself, the rest comes from where it is used
    if (live || (n.a[p] === undefined && (p === 'opacity' || p === 'display' ? el.hasAttribute('style') || el.hasAttribute('class') : parentCS && v !== parentCS.getPropertyValue(p)))) n.a[p] = v;
  }
  if (!live && tag === 'symbol') delete n.a.display;
  if (tag === 'path' && !n.a.d) { const m = /path\("([^"]+)/.exec(cs.d || ''); if (m) n.a.d = m[1]; }
  if (live && SHAPES.test(tag)) { const m = el.getScreenCTM?.(); if (m) n.ctm = [m.a, m.b, m.c, m.d, m.e, m.f]; }
  if (tag === 'svg' && live) { n.a.viewbox = ''; }
  if (tag === 'use') {
    const h = el.getAttribute('href') || el.getAttributeNS(XL, 'href') || el.getAttribute('xlink:href') || '';
    if (h.startsWith('#')) { const t = st.root.getElementById?.(h.slice(1)) || document.getElementById(h.slice(1)); if (t && t !== el && !t.contains(el)) { n.target = toNode(t, false, t.parentElement && getComputedStyle(t.parentElement), st); } }
    else if (h.includes('#')) { n.external = h; st.ext.push(n); }
    else if (h) { n.external = h; st.ext.push(n); }
    if (!n.a.width || !n.a.height) { const s = el.ownerSVGElement, v = s?.viewBox?.baseVal; const w = v?.width || s?.clientWidth || 24, hh = v?.height || s?.clientHeight || 24; n.a.width ||= String(w); n.a.height ||= String(hh); }
    for (const k of ['width', 'height']) if (/%$/.test(n.a[k])) { const s = el.ownerSVGElement, v = s?.viewBox?.baseVal; n.a[k] = String(parseFloat(n.a[k]) / 100 * ((k === 'width' ? v?.width || s?.clientWidth : v?.height || s?.clientHeight) || 24)); }
    return n;
  }
  if (tag === 'image') st.image = true;
  const inner = live && !/^(defs|symbol|clippath|mask|pattern|marker|lineargradient|radialgradient)$/.test(tag);
  for (const k of el.children) { const c = toNode(k, inner, cs, st); if (c) n.kids.push(c); }
  return n;
}

// ---- find the parts ----
function boxOf(el, cs) {
  const r = el.getBoundingClientRect(); let L = [1, 0, 0, 1, 0, 0];
  for (let e = el, i = 0; e && i < 12; e = e.parentElement || e.getRootNode()?.host, i++) {
    const t = e === el ? cs.transform : getComputedStyle(e).transform;
    if (t && t !== 'none') { const m = t.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number); if (m?.length === 6) L = mul([m[0], m[1], m[2], m[3], 0, 0], L); }
  }
  const w = el.offsetWidth ?? r.width, h = el.offsetHeight ?? r.height;
  return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, w, h, L, x: r.x, y: r.y, rw: r.width, rh: r.height };
}
const px = (v, full = 0) => /%$/.test(v) ? parseFloat(v) / 100 * full : parseFloat(v) || 0;
const urlOf = v => { const m = /url\((?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)]*))\)/.exec(v || ''); return m ? (m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, '$1') : ''; };

function boxParts(cs, b, alpha, parts, pseudo) {
  const bg = urlOf(cs.backgroundImage), mk = urlOf(cs.maskImage || cs.webkitMaskImage), col = clear(cs.backgroundColor) ? '' : cs.backgroundColor;
  if (mk) { parts.push({ k: 'pic', url: mk, b, alpha, cs: { size: cs.maskSize || cs.webkitMaskSize, pos: cs.maskPosition || cs.webkitMaskPosition }, tint: col || '#000' }); return; }
  if (bg) parts.push({ k: 'pic', url: bg, b, alpha, cs: { size: cs.backgroundSize, pos: cs.backgroundPosition } });
  if (col && b.w > 0 && b.h > 0) parts.push({ k: 'box', b, alpha, col, r: px(cs.borderTopLeftRadius, b.w), pseudo });
  const s = ['Top', 'Right', 'Bottom', 'Left'].map(d => cs['border' + d + 'Style'] === 'none' || clear(cs['border' + d + 'Color']) ? 0 : px(cs['border' + d + 'Width']));
  if (s.some(x => x > 0)) parts.push({ k: 'border', b, alpha, s, c: ['Top', 'Right', 'Bottom', 'Left'].map(d => cs['border' + d + 'Color']), w4: ['Top', 'Right', 'Bottom', 'Left'].map(d => px(cs['border' + d + 'Width'])), r: px(cs.borderTopLeftRadius, b.w), pseudo });
}
function pseudoPart(el, which, b, alpha, parts, st) {
  const cs = getComputedStyle(el, which), c = cs.content;
  if (!c || c === 'none' || c === 'normal' || cs.display === 'none' || cs.visibility === 'hidden') return;
  const a = alpha * parseFloat(cs.opacity); if (!(a > 0.05)) return;
  const w = px(cs.width, b.w) + (cs.boxSizing === 'border-box' ? 0 : px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.borderLeftWidth) + px(cs.borderRightWidth));
  const h = px(cs.height, b.h) + (cs.boxSizing === 'border-box' ? 0 : px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth));
  let host = b, x = 0, y = 0; // offset of the centre from the host centre
  if (cs.position === 'absolute' || cs.position === 'fixed') {
    let e = el; while (e && getComputedStyle(e).position === 'static' && getComputedStyle(e).transform === 'none' && e.parentElement) e = e.parentElement;
    if (e !== el && e) host = boxOf(e, getComputedStyle(e));
    if (cs.left !== 'auto') x = px(cs.left, host.w) + px(cs.marginLeft) + w / 2 - host.w / 2; if (cs.top !== 'auto') y = px(cs.top, host.h) + px(cs.marginTop) + h / 2 - host.h / 2;
  } else if (cs.position === 'relative') { x = px(cs.left); y = px(cs.top); }
  let L = host.L; const m = cs.transform !== 'none' && cs.transform.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number);
  if (m?.length === 6) {
    const o = cs.transformOrigin.split(' ').map(parseFloat), dx = o[0] - w / 2, dy = o[1] - h / 2; // turn around its own origin
    x += m[4] + dx - (m[0] * dx + m[2] * dy); y += m[5] + dy - (m[1] * dx + m[3] * dy); L = mul(L, [m[0], m[1], m[2], m[3], 0, 0]);
  }
  const cx = host.cx + host.L[0] * x + host.L[2] * y, cy = host.cy + host.L[1] * x + host.L[3] * y, pb = { cx, cy, w, h, L, x: cx - w / 2, y: cy - h / 2, rw: w, rh: h };
  const u = urlOf(c); if (u) { const sized = w >= 1 && h >= 1; parts.push({ k: 'pic', url: u, b: sized ? pb : b, alpha: a, cs: sized ? { size: '100% 100%', pos: '0% 0%' } : { size: 'contain', pos: '50% 50%' } }); return; } // inline, no size of its own: it fills the button
  let t = ''; for (const q of c.split(/"\s*\/\s*"/)[0].matchAll(/"((?:[^"\\]|\\.)*)"?/g)) t += q[1].replace(/\\(.)/g, '$1');
  if (t.trim()) glyph(t, cs, pb, a, parts, st, m ? L : host.L); else boxParts(cs, pb, a, parts, true);
}
const ICONFONT = /icon|awesome|glyph|symbol|fontello|icomoon|dashicon|feather|etmodules|elegant|linearicon|themify|swiper|slick|flaticon|remix|bootstrap-i|fa-|vjs/i;
function glyph(t, cs, b, alpha, parts, st, L) {
  t = t.trim(); const priv = /[\ue000-\uf8ff]|[\u{f0000}-\u{10fffd}]/u.test(t), fontish = ICONFONT.test(cs.fontFamily);
  const f = parseFloat(cs.fontSize);
  // words that an icon font turns into one picture ("shopping_cart"): the drawn word is about as wide as it is tall
  const lig = fontish && /^[a-z][a-z0-9_ ]{1,40}$/.test(t) && b.rw > 0 && b.rw <= f * 1.6;
  if (!priv && !lig && [...t].length > 2) { st.text += t; return; }
  if (!priv && !lig && /^[\p{L}\p{N}]+$/u.test(t) && !/^[x]$/i.test(t)) { st.text += t; return; }
  if (!(f > 2) || clear(cs.color)) return;
  if (priv && !/system-ui|sans-serif/.test(cs.fontFamily.split(',')[0]) && document.fonts?.check && !fontReady(cs, t)) st.font = true;
  if (!(b.rw >= 1 && b.rh >= 1)) b = { ...b, w: f, h: f, x: b.cx - f / 2, y: b.cy - f / 2, rw: f, rh: f }; // inline ::before has no size of its own
  parts.push({ k: 'text', t, b, alpha, font: `${cs.fontStyle} ${cs.fontWeight} FSpx ${cs.fontFamily}`, fs: f, col: cs.color, L });
}
const fontReady = (cs, t) => { try { return document.fonts.check(`${cs.fontWeight} 16px ${cs.fontFamily}`, t); } catch { return true; } };

function collect(el, root, alpha, parts, st, depth) {
  if (depth > 14 || ++st.n > 500) return;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' && !el.children.length) return;
  const a = alpha * parseFloat(cs.opacity || 1); if (!(a > 0.05)) return;
  const seen = cs.visibility !== 'hidden';
  if (el.namespaceURI === NS) {
    if (el.localName !== 'svg') return;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || !seen) return;
    const s2 = { n: 0, ext: [], root: el.getRootNode() }, node = toNode(el, true, null, s2);
    if (s2.n > 500) { st.complex = true; return; }
    if (node) { node.a.opacity = '1'; parts.push({ k: 'svg', node, ext: s2.ext, root: s2.root, alpha: a, col: cs.color, b: { cx: r.x + r.width / 2, cy: r.y + r.height / 2, x: r.x, y: r.y, rw: r.width, rh: r.height, w: r.width, h: r.height, L: [1, 0, 0, 1, 0, 0] }, clip: cs.overflow !== 'visible' }); if (s2.image) st.svgimage = true; }
    return;
  }
  const b = boxOf(el, cs);
  if (cs.position === 'absolute' && (b.w <= 1 || b.h <= 1) && (cs.clip !== 'auto' || cs.overflow === 'hidden')) return; // text for screen readers only
  if (el.localName === 'img' || el.localName === 'input' && el.type === 'image') { if (seen && b.rw > 1 && b.rh > 1) { if (el.localName === 'img' ? el.currentSrc || el.src : el.src) parts.push({ k: 'pic', url: el.currentSrc || el.src, el: el.localName === 'img' ? el : null, b, alpha: a, cs: { fit: cs.objectFit } }); } return; }
  if (/^(video|canvas|iframe|object|embed)$/.test(el.localName)) { if (b.rw > 1) st.media = true; return; }
  if (seen) { const n = parts.length; boxParts(cs, b, a, parts); if (el === root) for (let i = n; i < parts.length; i++) parts[i].own = true; }
  if (seen) pseudoPart(el, '::before', b, a, parts, st);
  for (const k of kids(el)) {
    if (k.nodeType === 1) collect(k, root, a, parts, st, depth + 1);
    else if (k.nodeType === 3 && seen && k.data.trim()) {
      const g = document.createRange(); g.selectNodeContents(k); const r = g.getBoundingClientRect();
      if (r.width > 0.5 && r.height > 0.5 && parseFloat(cs.fontSize) > 1 && parseFloat(cs.textIndent) > -200) glyph(k.data, cs, { cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height, x: r.x, y: r.y, rw: r.width, rh: r.height, L: b.L }, a, parts, st, b.L);
    }
  }
  if (seen) pseudoPart(el, '::after', b, a, parts, st);
}

/** What a control shows. Quick and synchronous: { parts, text, ... } */
export function partsOf(el) {
  const parts = [], st = { n: 0, text: el.localName === 'input' && el.type !== 'image' ? el.value || '' : '' }; collect(el, el, 1, parts, st, 0);
  let use = parts.filter(p => p.k === 'svg' || p.k === 'text' || p.k === 'pic');
  if (use.some(p => !p.own)) use = use.filter(p => !p.own);
  if (!use.length) { // an icon built from CSS boxes: drop boxes that only frame the others
    use = parts.filter(p => !p.own || p.pseudo);
    use = use.filter(p => !(p.k === 'box' || p.k === 'border') || use.length === 1 || !use.every(q => q === p || q.b === p.b || q.b.w * q.b.h < p.b.w * p.b.h * 0.7 && Math.abs(q.b.cx - p.b.cx) + q.b.w / 2 <= p.b.w / 2 + 1 && Math.abs(q.b.cy - p.b.cy) + q.b.h / 2 <= p.b.h / 2 + 1));
  }
  return { parts: use, text: st.text, font: st.font, media: st.media, complex: st.complex, svgimage: st.svgimage };
}

const setM = (x, M) => x.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
function drawPic(x, p, pic, B) {
  const { b } = p, iw = pic.im ? pic.im.naturalWidth || pic.im.width : 0, ih = pic.im ? pic.im.naturalHeight || pic.im.height : 0;
  let vb = [0, 0, iw, ih], doc = pic.svg, svg = doc && doc.root.kids.find(k => k.tag === 'svg');
  if (doc) { if (!svg) return; const v = (svg.a.viewbox || '').trim().split(/[\s,]+/).map(Number); vb = v.length === 4 && v[2] > 0 ? v : [0, 0, parseFloat(svg.a.width) || 24, parseFloat(svg.a.height) || 24]; }
  let nw = (doc && parseFloat(svg.a.width)) || vb[2], nh = (doc && parseFloat(svg.a.height)) || vb[3]; if (doc && /%/.test(svg.a.width || '%')) { const s = Math.min(b.w / vb[2], b.h / vb[3]); nw = vb[2] * s; nh = vb[3] * s; }
  let w = b.w, h = b.h, ox = 0, oy = 0;
  if (p.cs.fit !== undefined) { if (p.cs.fit === 'contain' || p.cs.fit === 'scale-down' || doc) { const s = Math.min(b.w / vb[2], b.h / vb[3]); w = vb[2] * s; h = vb[3] * s; ox = (b.w - w) / 2; oy = (b.h - h) / 2; } else if (p.cs.fit === 'cover') { const s = Math.max(b.w / vb[2], b.h / vb[3]); w = vb[2] * s; h = vb[3] * s; ox = (b.w - w) / 2; oy = (b.h - h) / 2; } }
  else {
    const z = (p.cs.size || 'auto').split(',')[0].trim();
    if (z === 'contain' || z === 'cover') { const s = Math[z === 'contain' ? 'min' : 'max'](b.w / nw, b.h / nh); w = nw * s; h = nh * s; }
    else { const [A, C = 'auto'] = z.split(/\s+/); w = A === 'auto' ? null : px(A, b.w); h = C === 'auto' ? null : px(C, b.h); if (w === null && h === null) { w = nw; h = nh; } else if (w === null) w = h * nw / nh; else if (h === null) h = w * nh / nw; }
    const [X = '0%', Y = '0%'] = (p.cs.pos || '0% 0%').split(',')[0].trim().split(/\s+/), at = (v, full, own) => /calc\(/.test(v) ? 0 : /%$/.test(v) ? parseFloat(v) / 100 * (full - own) : parseFloat(v) || 0;
    ox = at(X, b.w, w); oy = at(Y, b.h, h);
  }
  const M = mul(mul(B, [b.L[0], b.L[1], b.L[2], b.L[3], b.cx, b.cy]), [1, 0, 0, 1, -b.w / 2, -b.h / 2]);
  const W = x.canvas.width, lay = makeCanvas(W, W).getContext('2d', { willReadFrequently: true });
  lay.save(); setM(lay, M); lay.beginPath(); lay.rect(0, 0, b.w, b.h); lay.clip();
  if (doc) drawSvg(lay, { root: { tag: '#root', a: {}, kids: svg.kids.length ? [{ ...svg, tag: 'g', a: { ...svg.a, transform: undefined } }] : [] }, ids: doc.ids, rules: doc.rules }, mul(M, [w / vb[2], 0, 0, h / vb[3], ox - vb[0] * w / vb[2], oy - vb[1] * h / vb[3]]), { color: '#000' }, env, vb);
  else { lay.imageSmoothingQuality = 'high'; lay.drawImage(pic.im, ox, oy, w, h); }
  lay.restore();
  if (p.tint) { lay.globalCompositeOperation = 'source-in'; lay.fillStyle = p.tint; lay.fillRect(0, 0, W, W); }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = p.alpha; x.drawImage(lay.canvas, 0, 0);
}
function draw(x, parts, pics, B) {
  for (const p of parts) {
    const { b } = p; x.save(); x.globalAlpha = p.alpha;
    if (p.k === 'svg') {
      let c = x, lay = null; if (p.alpha < 0.98) c = (lay = makeCanvas(x.canvas.width, x.canvas.height)).getContext('2d', { willReadFrequently: true });
      c.save(); if (p.clip) { setM(c, B); c.beginPath(); c.rect(b.x - 0.5, b.y - 0.5, b.rw + 1, b.rh + 1); c.clip(); }
      const st = { n: 0, ext: [], root: p.root }, ids = new Map();
      drawSvg(c, { root: { tag: '#root', a: {}, kids: [p.node] }, rules: new Map(), ids: { get: id => { if (!id) return; if (!ids.has(id)) { const e = p.root.getElementById?.(id) || document.getElementById(id); ids.set(id, e ? toNode(e, false, null, st) : undefined); } return ids.get(id); } } }, B, { color: p.col }, env, [0, 0, 24, 24]);
      c.restore(); if (lay) { x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(lay, 0, 0); }
    } else if (p.k === 'pic') { const q = pics.get(p.url); if (q) drawPic(x, p, q, B); }
    else {
      setM(x, mul(B, [b.L[0], b.L[1], b.L[2], b.L[3], b.cx, b.cy]));
      if (p.k === 'text') { x.font = p.font.replace('FS', p.fs); x.fillStyle = p.col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.t, 0, 0); }
      else if (p.k === 'box') { x.fillStyle = p.col; x.beginPath(); x.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, Math.min(p.r, b.w / 2, b.h / 2)); x.fill(); }
      else {
        const [t, r, bo, l] = p.w4, X = -b.w / 2, Y = -b.h / 2, W = b.w, H = b.h, q = [[X, Y, X + W, Y, X + W - r, Y + t, X + l, Y + t], [X + W, Y, X + W, Y + H, X + W - r, Y + H - bo, X + W - r, Y + t], [X, Y + H, X + W, Y + H, X + W - r, Y + H - bo, X + l, Y + H - bo], [X, Y, X, Y + H, X + l, Y + H - bo, X + l, Y + t]];
        if (p.r > 0) { x.beginPath(); x.roundRect(X, Y, W, H, Math.min(p.r, W / 2, H / 2)); x.clip(); }
        if (p.r > 0 && p.s.every(v => v > 0)) { x.beginPath(); x.roundRect(X, Y, W, H, Math.min(p.r, W / 2, H / 2)); x.strokeStyle = p.c[0]; x.lineWidth = 2 * t; x.stroke(); }
        else q.forEach((v, i) => { if (!p.s[i]) return; x.fillStyle = p.c[i]; x.beginPath(); x.moveTo(v[0], v[1]); x.lineTo(v[2], v[3]); x.lineTo(v[4], v[5]); x.lineTo(v[6], v[7]); x.closePath(); x.fill(); });
      }
    }
    x.restore();
  }
}

let work = null;
/** Control -> { ok, ink (SIDE x SIDE bytes), kinds, w, h } or { ok:false, why }. `side` is only changed by the crawler. */
export async function paint(el, side = SIDE, pad = PAD, seen = partsOf(el), hold = p => p) {
  const kinds = [...new Set(seen.parts.map(p => p.k))].join('+'), no = why => ({ ok: false, why, kinds, text: seen.text });
  if (seen.media) return no('media');
  if (seen.complex) return no('complex');
  if (!seen.parts.length) return no(seen.text ? 'text' : seen.svgimage ? 'unreadable' : 'empty');
  if (seen.text && /[\p{L}]{2}/u.test(seen.text)) return no('text');
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const { b } of seen.parts) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.rw); y1 = Math.max(y1, b.y + b.rh); }
  const w = x1 - x0, h = y1 - y0;
  if (!(w >= 1 && h >= 1)) return no('empty');
  const pics = new Map(); let blocked = false;
  await hold(Promise.all(seen.parts.map(async p => {
    if (p.k === 'pic') { const r = p.b.rw > BIG || p.b.rh > BIG ? 0 : 1; if (!r && !p.cs.size) { blocked = 'big'; return; } const q = await picture(p.url, p.el); pics.set(p.url, q); if (!q) blocked ||= 'unreadable'; }
    if (p.k === 'svg') await Promise.all(p.ext.map(async n => { const [u, id] = n.external.split('#'); let U; try { U = new URL(u, document.baseURI).href; } catch { return; } const d = await sprite(U); if (d) { n.target = id ? d.ids.get(id) : d.root.kids[0]; n.rules = d.rules; } if (!n.target) blocked ||= 'unreadable'; }));
  })));
  if (blocked === 'big') return no('big');
  if (blocked && seen.parts.length === pics.size + seen.parts.filter(p => p.k === 'svg' && p.ext.length).length) return no('unreadable');
  const S = WORK; work ||= makeCanvas(S, S).getContext('2d', { willReadFrequently: true });
  const s = (S - 4) / Math.max(w, h); let B = [s, 0, 0, s, S / 2 - (x0 + w / 2) * s, S / 2 - (y0 + h / 2) * s], ink = null, size = 0;
  for (let pass = 0; pass < 3; pass++) {
    work.setTransform(1, 0, 0, 1, 0, 0); work.globalAlpha = 1; work.clearRect(0, 0, S, S);
    try { draw(work, seen.parts, pics, B); ink = inkMap(work.getImageData(0, 0, S, S).data, S, S); } catch (e) { return no('unreadable'); }
    const q = ink && inkBox(ink, S, S); if (!q) return no(blocked || 'empty');
    const big = Math.max(q[2] - q[0], q[3] - q[1]); size = big / B[0];
    if (big >= S * 0.6 || pass === 2) break;
    const z = (S - 6) / (big + 1); B = mul([z, 0, 0, z, S / 2 - (q[0] + q[2]) / 2 * z, S / 2 - (q[1] + q[3]) / 2 * z], B);
  }
  if (size > BIG) return no('big');
  return { ok: true, ink: fit(ink, S, S, side, pad), kinds, size: Math.round(size), text: seen.text };
}
