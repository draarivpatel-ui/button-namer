// Draws SVG source text on a canvas with Path2D. No image loading, so page security rules (CSP) do not matter and it is instant.
// Used for data: pictures, fetched .svg files and, in Node, for every training icon.
// One pass, left to right, so odd or hostile text cannot make it hang.
const SPACE = c => c === 32 || c === 9 || c === 10 || c === 13 || c === 12;
function readTag(t, i) { // t[i] is just after "<"; -> { name, a, self, end } or null
  const n = t.length, s = i; let c;
  while (i < n && !SPACE(c = t.charCodeAt(i)) && c !== 62 && c !== 47 && c !== 60) i++;
  const name = t.slice(s, i), a = {}; if (!/^[a-z][\w:-]*$/i.test(name.slice(0, 60)) || name.length > 60) return null;
  for (;;) {
    while (i < n && (SPACE(c = t.charCodeAt(i)) || c === 47 && t.charCodeAt(i + 1) !== 62)) i++;
    if (i >= n || t.charCodeAt(i) === 60) return null;
    if (t.charCodeAt(i) === 62) return { name, a, self: false, end: i + 1 };
    if (t.charCodeAt(i) === 47) return { name, a, self: true, end: i + 2 };
    const k = i; while (i < n && !SPACE(c = t.charCodeAt(i)) && c !== 61 && c !== 62 && c !== 47) i++;
    const key = t.slice(k, i).toLowerCase(); while (i < n && SPACE(t.charCodeAt(i))) i++;
    if (t.charCodeAt(i) !== 61) { if (i === k) i++; continue; }
    i++; while (i < n && SPACE(t.charCodeAt(i))) i++;
    const q = t.charCodeAt(i); let v;
    if (q === 34 || q === 39) { const e = t.indexOf(q === 34 ? '"' : "'", i + 1); if (e < 0) return null; v = t.slice(i + 1, e); i = e + 1; } else { const e = i; while (i < n && !SPACE(c = t.charCodeAt(i)) && c !== 62) i++; v = t.slice(e, i); }
    if (!(key in a)) a[key] = v;
  }
}

export function parseSvg(text) {
  const root = { tag: '#root', a: {}, kids: [] }, stack = [root], ids = new Map(), rules = new Map();
  let i = 0, last = 0, style = '', nodes = 0; text = String(text).slice(0, 2e6);
  while ((i = text.indexOf('<', i)) >= 0) {
    const top = stack[stack.length - 1]; if (top.tag === 'style') style += text.slice(last, i);
    const skip = (open, close) => { if (!text.startsWith(open, i)) return false; const e = text.indexOf(close, i + open.length); if (open === '<![CDATA[' && top.tag === 'style') style += text.slice(i + 9, e < 0 ? text.length : e); i = last = e < 0 ? text.length : e + close.length; return true; };
    if (skip('<!--', '-->') || skip('<![CDATA[', ']]>') || skip('<?', '?>') || skip('<!', '>')) continue;
    if (text[i + 1] === '/') { const e = text.indexOf('>', i); if (e < 0) break; if (stack.length > 1 && top.tag === text.slice(i + 2, Math.min(e, i + 70)).trim().toLowerCase()) stack.pop(); i = last = e + 1; continue; }
    const m = readTag(text, i + 1); if (!m) { last = ++i; continue; }
    if (++nodes > 3000) break;
    const n = { tag: m.name.toLowerCase(), a: m.a, kids: [] }; if (n.a.id) ids.set(n.a.id, n);
    top.kids.push(n); if (!m.self) stack.push(n); i = last = m.end;
  }
  style = style.slice(0, 60000);
  for (const r of style.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]{1,2000})\{([^{}]*)\}/g))
    for (const s of r[1].split(',')) { const k = s.trim(); if (/^[.#]?[\w-]+$/.test(k)) rules.set(k, (rules.get(k) || '') + ';' + r[2]); }
  return { root, ids, rules };
}

const decl = (o, s) => { for (const p of s.split(';')) { const i = p.indexOf(':'); if (i > 0) o[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).replace('!important', '').trim(); } };
const INHERIT = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule', 'color', 'visibility', 'fill-opacity', 'stroke-opacity'];
const num = (v, d = 0) => { const f = parseFloat(v); return Number.isFinite(f) ? f : d; };
const len = (v, full, d = 0) => /%\s*$/.test(v || '') ? num(v) / 100 * full : num(v, d);

/** "translate(1 2) rotate(45)" -> [a,b,c,d,e,f] */
export function matrix(t) {
  let M = [1, 0, 0, 1, 0, 0];
  for (const m of (t || '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi)) {
    const v = (m[2].match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number), k = m[1].toLowerCase();
    const r = (v[0] || 0) * Math.PI / 180;
    let N = [1, 0, 0, 1, 0, 0];
    if (k === 'matrix' && v.length === 6) N = v;
    else if (k === 'translate') N = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
    else if (k === 'scale') N = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (k === 'rotate') { const c = Math.cos(r), s = Math.sin(r), x = v[1] || 0, y = v[2] || 0; N = [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; }
    else if (k === 'skewx') N = [1, 0, Math.tan(r), 1, 0, 0];
    else if (k === 'skewy') N = [1, Math.tan(r), 0, 1, 0, 0];
    M = mul(M, N);
  }
  return M;
}
export const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];

/** One shape's attributes -> Path2D (or null). P is the Path2D constructor, get(name) reads an attribute. */
export function shapePath(P, tag, get, vw = 24, vh = 24) {
  let p;
  const g = (k, d) => len(get(k), /^(y|cy|y1|y2|height|ry)$/.test(k) ? vh : vw, d);
  if (tag === 'path') { const d = get('d'); if (!d) return null; try { return new P(d); } catch { return null; } }
  if (tag === 'polygon' || tag === 'polyline') {
    const v = ((get('points') || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
    if (v.length < 4) return null;
    p = new P(); p.moveTo(v[0], v[1]);
    for (let i = 2; i + 1 < v.length; i += 2) p.lineTo(v[i], v[i + 1]);
    if (tag === 'polygon') p.closePath();
    return p;
  }
  p = new P();
  if (tag === 'line') { p.moveTo(g('x1', 0), g('y1', 0)); p.lineTo(g('x2', 0), g('y2', 0)); return p; }
  if (tag === 'circle') { const r = g('r', 0); if (!(r > 0)) return null; p.arc(g('cx', 0), g('cy', 0), r, 0, 7); return p; }
  if (tag === 'ellipse') { const a = g('rx', 0), b = g('ry', 0); if (!(a > 0 && b > 0)) return null; p.ellipse(g('cx', 0), g('cy', 0), a, b, 0, 0, 7); return p; }
  if (tag === 'rect') {
    const w = g('width', 0), h = g('height', 0); if (!(w > 0 && h > 0)) return null;
    const x = g('x', 0), y = g('y', 0);
    let rx = parseFloat(get('rx')), ry = parseFloat(get('ry'));
    if (!(rx >= 0)) rx = ry; if (!(ry >= 0)) ry = rx;
    if (rx > 0 && ry > 0) p.roundRect(x, y, w, h, [{ x: Math.min(rx, w / 2), y: Math.min(ry, h / 2) }]); else p.rect(x, y, w, h);
    return p;
  }
  return null;
}

const firstStop = (doc, ref) => { // a gradient counts as one flat colour, its middle stop
  let n = doc.ids.get(ref); for (let i = 0; n && i < 4; i++) {
    const s = n.kids.filter(k => k.tag === 'stop');
    if (s.length) { const o = { ...s[s.length >> 1].a }; if (o.style) decl(o, o.style); return o['stop-color'] || '#000'; }
    n = doc.ids.get((n.a['xlink:href'] || n.a.href || '').slice(1));
  } return '#777';
};

/**
 * Draws parsed SVG. env: { Path2D, makeCanvas(w,h) }. base: matrix from SVG units to canvas pixels.
 * inherit: starting colours, for example { color, fill, stroke } from the page.
 */
export function drawSvg(ctx, doc, base, inherit, env, vb = [0, 0, 24, 24]) {
  let budget = 4000;
  const paint = (v, S) => {
    if (!v || v === 'none' || v === 'transparent') return null;
    if (/^currentcolor$/i.test(v)) return S.color || '#000';
    if (v === 'context-fill' || v === 'context-stroke') return S.color || '#000';
    const u = /^url\(\s*['"]?#([^'")]+)/.exec(v); if (u) return firstStop(doc, u[1]);
    if (/^var\(/.test(v)) { const f = /,\s*(.+)\)$/.exec(v); return f ? paint(f[1], S) : S.color || '#000'; }
    return v;
  };
  const walk = (n, S0, M, C, depth) => {
    if (depth > 24 || --budget < 0) return;
    if (/^(defs|symbol|clippath|mask|style|title|desc|metadata|script|lineargradient|radialgradient|pattern|filter|foreignobject|marker)$/.test(n.tag) && !n.force) return;
    let own = n.a;
    if (own.style || own.class || doc.rules.size) {
      own = { ...n.a };
      const t = doc.rules.get(n.tag); if (t) decl(own, t);
      for (const c of (n.a.class || '').split(/\s+/)) { const r = c && doc.rules.get('.' + c); if (r) decl(own, r); }
      const r = n.a.id && doc.rules.get('#' + n.a.id); if (r) decl(own, r);
      if (n.a.style) decl(own, n.a.style);
    }
    if (own.display === 'none') return;
    const S = { ...S0 };
    for (const k of INHERIT) if (own[k] !== undefined && own[k] !== 'inherit') S[k] = k === 'color' && /^currentcolor$/i.test(own[k]) ? S0.color : own[k];
    const op = own.opacity === undefined ? 1 : len(own.opacity, 1, 1);
    if (op <= 0) return;
    if (n.ctm) M = mul(base, n.ctm); else if (own.transform && own.transform !== 'none') M = mul(M, matrix(own.transform));
    const url = v => (/^url\(\s*['"]?#([^'")]+)/.exec(v || '') || [])[1];
    const mask = doc.ids.get(url(own.mask)), clip = doc.ids.get(url(own['clip-path']));
    if ((mask || clip || op < 1 && n.kids.length) && depth < 20 && env.makeCanvas) {
      const W = C.canvas.width, H = C.canvas.height, lay = env.makeCanvas(W, H).getContext('2d', { willReadFrequently: true });
      const save = own; n = { ...n, a: { ...n.a } };
      body(n, save, S, M, lay, depth);
      if (clip || mask) {
        const mc = env.makeCanvas(W, H).getContext('2d', { willReadFrequently: true });
        if (mask) {
          for (const k of mask.kids) walk(k, { color: '#000', fill: '#000' }, M, mc, depth + 1);
          const im = mc.getImageData(0, 0, W, H), d = im.data;
          if ((mask.a['mask-type'] || /mask-type:\s*alpha/.test(mask.a.style || '')) !== 'alpha' && !/mask-type:\s*alpha/.test(mask.a.style || ''))
            for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i + 3] * (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          mc.putImageData(im, 0, 0);
        } else for (const k of clip.kids) walk(k, { color: '#000', fill: '#000' }, M, mc, depth + 1);
        lay.setTransform(1, 0, 0, 1, 0, 0); lay.globalAlpha = 1; lay.globalCompositeOperation = 'destination-in'; lay.drawImage(mc.canvas, 0, 0);
      }
      C.save(); C.setTransform(1, 0, 0, 1, 0, 0); C.globalAlpha = op; C.drawImage(lay.canvas, 0, 0); C.restore();
      return;
    }
    body(n, own, S, M, C, depth, op);
  };
  const body = (n, own, S, M, C, depth, op = 1) => {
    if (n.tag === 'use') {
      const t = n.target || doc.ids.get((n.a.href || n.a['xlink:href'] || '').replace(/^[^#]*#/, '')); if (!t) return;
      M = mul(M, [1, 0, 0, 1, num(n.a.x), num(n.a.y)]);
      if (t.tag === 'symbol' || t.tag === 'svg') { M = mul(M, fitBox(t.a.viewbox, num(n.a.width, vb[2]), num(n.a.height, vb[3]))); walk({ ...t, tag: 'g', a: { ...t.a, transform: undefined, display: undefined } }, S, M, C, depth + 1); }
      else walk(t, S, M, C, depth + 1);
      return;
    }
    if (n.tag === 'svg' && depth > 1 && n.a.viewbox) M = mul(mul(M, [1, 0, 0, 1, num(n.a.x), num(n.a.y)]), fitBox(n.a.viewbox, len(n.a.width || '100%', vb[2]), len(n.a.height || '100%', vb[3])));
    if (S.visibility !== 'hidden' && S.visibility !== 'collapse') {
      const p = shapePath(env.Path2D, n.tag, k => own[k], vb[2], vb[3]);
      if (p) {
        C.save(); C.setTransform(...M);
        const f = n.tag === 'line' ? null : paint(S.fill ?? '#000', S), s = paint(S.stroke, S), w = len(S['stroke-width'], vb[2], 1);
        if (f) { C.globalAlpha = op * len(S['fill-opacity'], 1, 1); C.fillStyle = '#000'; C.fillStyle = f; C.fill(p, S['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero'); }
        if (s && w > 0) {
          C.globalAlpha = op * len(S['stroke-opacity'], 1, 1); C.strokeStyle = '#000'; C.strokeStyle = s; C.lineWidth = w;
          C.lineCap = S['stroke-linecap'] || 'butt'; C.lineJoin = S['stroke-linejoin'] || 'miter'; C.miterLimit = 4; C.stroke(p);
        }
        C.restore();
      }
    }
    for (const k of n.kids) walk(k, S, M, C, depth + 1);
  };
  walk(doc.root, { fill: '#000', ...inherit }, base, ctx, 0);
}

/** Matrix that puts a viewBox into a w by h box, centred, shape kept. */
export function fitBox(viewBox, w, h) {
  const v = (viewBox || '').trim().split(/[\s,]+/).map(Number);
  if (v.length !== 4 || v.some(x => !Number.isFinite(x)) || !(v[2] > 0 && v[3] > 0)) return [1, 0, 0, 1, 0, 0];
  const s = Math.min(w / v[2], h / v[3]);
  return [s, 0, 0, s, (w - v[2] * s) / 2 - v[0] * s, (h - v[3] * s) / 2 - v[1] * s];
}

/** SVG text -> ink map, redrawn close up so a small symbol in a big frame stays sharp. */
export function svgInk(doc, vb, inherit, env, size, inkMap, inkBox) {
  const c = env.makeCanvas(size, size), ctx = c.getContext('2d', { willReadFrequently: true });
  const s = (size - 4) / Math.max(vb[2], vb[3]);
  let M = [s, 0, 0, s, size / 2 - (vb[0] + vb[2] / 2) * s, size / 2 - (vb[1] + vb[3] / 2) * s], ink = null;
  for (let pass = 0; pass < 2; pass++) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size, size);
    ctx.save(); ctx.beginPath(); ctx.rect(M[4] + vb[0] * M[0] - 1, M[5] + vb[1] * M[3] - 1, vb[2] * M[0] + 2, vb[3] * M[3] + 2); ctx.clip();
    drawSvg(ctx, doc, M, inherit, env, vb);
    ctx.restore();
    ink = inkMap(ctx.getImageData(0, 0, size, size).data, size, size);
    const b = ink && inkBox(ink, size, size); if (!b) return null;
    const big = Math.max(b[2] - b[0], b[3] - b[1]);
    if (pass || big >= size * 0.6) break;
    const z = (size - 6) / (big + 1), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    M = mul([z, 0, 0, z, size / 2 - cx * z, size / 2 - cy * z], M);
  }
  return ink;
}
