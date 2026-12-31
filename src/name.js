// Does this control already have a name? A short version of the browser's own naming rules (W3C accname 1.2).
// When in doubt it says "has a name", because a control that has one must never be touched.
import { spriteTitle } from './paint.js';
const clean = s => (s || '').replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
// Icon fonts put private characters in the page. Screen readers skip them, so they are not a name.
const isGlyph = s => !clean(s).replace(/[\ue000-\uf8ff]|[\u{f0000}-\u{10fffd}]/gu, '').trim();
export const real = s => { s = clean(s); return s && !isGlyph(s) ? s : ''; };

// <use> shows a drawing from elsewhere, and Chrome reads the title inside it as well.
const XL = 'http://www.w3.org/1999/xlink';
function useTitle(svg, depth = 0) {
  let out = '';
  for (const u of svg.localName === 'use' ? [svg] : svg.querySelectorAll('use')) {
    const h = u.getAttribute('href') || u.getAttributeNS(XL, 'href') || u.getAttribute('xlink:href') || ''; if (!h.includes('#')) continue;
    if (!h.startsWith('#')) { out += ' ' + spriteTitle(h); continue; }
    const t = u.getRootNode().getElementById?.(h.slice(1)) || document.getElementById(h.slice(1)); if (!t || t.contains(u)) continue;
    out += ' ' + [...t.querySelectorAll('title,text')].map(x => x.textContent).join(' '); if (depth < 3 && (t.localName === 'use' || t.querySelector('use'))) out += useTitle(t, depth + 1);
  }
  return out;
}

export function hidden(el, cs = getComputedStyle(el)) {
  return cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || el.getAttribute('aria-hidden') === 'true';
}
const pseudo = (el, w) => {
  const c = getComputedStyle(el, w).content.replace(/url\(("(?:[^"\\]|\\.)*"|[^)]*)\)/g, 'url()'); // an address is not text
  if (!c || c === 'none' || c === 'normal') return '';
  let out = '', alt = c.match(/^(.*?[")])\s*\/\s*(.*)$/); // content: "x" / "alt text"
  const src = alt ? alt[2] : c;
  for (const m of src.matchAll(/"((?:[^"\\]|\\.)*)"|attr\(\s*([\w-]+)[^)]*\)|(counters?)\(/g)) out += m[1] ?? (m[2] ? el.getAttribute(m[2]) || '' : '1');
  return isGlyph(out) ? '' : out;
};
const kids = el => el.shadowRoot ? el.shadowRoot.childNodes : el.localName === 'slot' && el.assignedNodes().length ? el.assignedNodes() : el.childNodes;

function text(el, seen, ref) {
  let out = '';
  if (el.nodeType === 3) return el.data;
  if (el.nodeType !== 1 || seen.has(el)) return '';
  seen.add(el);
  const tag = el.localName;
  if (/^(script|style|template|noscript)$/.test(tag)) return '';
  if (!ref && hidden(el)) return '';
  const own = ownName(el, seen); if (own) return ' ' + own + ' ';
  if (tag === 'svg') return '';
  if (tag === 'input' && /^(button|submit|reset)$/.test(el.type)) return el.value;
  if (tag === 'iframe' || tag === 'select' || tag === 'textarea' || tag === 'input') return '';
  out += pseudo(el, '::before');
  for (const k of kids(el)) out += text(k, seen, false);
  out += pseudo(el, '::after');
  const block = !/^inline/.test(getComputedStyle(el).display);
  const t = real(out) || real(el.getAttribute('title'));
  return block ? ' ' + t + ' ' : real(out) ? out : t;
}
function ownName(el, seen) {
  const ids = !seen.byId && el.getAttribute('aria-labelledby'); // followed one step only, so two controls that point at each other cannot loop
  if (ids) {
    const root = el.getRootNode(), t = ids.split(/\s+/).map(id => {
      const r = id && root.getElementById?.(id); if (!r) return '';
      const s = new Set(); s.byId = true; return text(r, s, true);
    }).join(' ');
    if (real(t)) return real(t);
  }
  const l = real(el.getAttribute('aria-label')); if (l) return l;
  const tag = el.localName;
  if (tag === 'img' || tag === 'area' || (tag === 'input' && el.type === 'image')) return real(el.getAttribute('alt')) || real(el.getAttribute('title'));
  if (tag === 'svg') { const t = [...el.children].find(c => c.localName === 'title'); return real(t?.textContent) || real(el.getAttribute('xlink:title')) || real([...el.querySelectorAll('title,text')].map(x => x.textContent).join(' ')) || real(useTitle(el)); }
  return '';
}
/** The control's current name, or "" when it has none. */
export function nameOf(el) {
  if (el.getElementsByTagName('*').length > 400) return '(too big to check)'; // that is a block of content, not an icon button
  const own = ownName(el, new Set()); if (own) return own;
  if (el.labels?.length) { const t = [...el.labels].map(l => text(l, new Set([el]), true)).join(' '); if (real(t)) return real(t); }
  if (el.localName === 'input') return real(el.value) || real(el.getAttribute('title')) || (/^(submit|reset|image)$/.test(el.type) ? 'Submit' : ''); // the browser's own default word
  let out = pseudo(el, '::before'); for (const k of kids(el)) out += text(k, new Set([el]), false); out += pseudo(el, '::after');
  return real(out) || real(el.getAttribute('title'));
}
