// Finds buttons and links, also inside open shadow roots.

export const CONTROL = 'a[href],button,summary,input[type=button],input[type=image],[role=button],[role=link],[role=menuitem],[role=tab],[role=switch]';
/** Shadow root of an element. The extension can also open closed ones (chrome.dom); a pasted script cannot. */
export const shadowOf = el => el.shadowRoot || globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) || null;

/** Calls found(control) for each control under root and shadow(root, host) for each shadow root. Counts what stays closed. bare(host) gets custom elements without a shadow root yet. */
export function scan(root, found, shadow, count, bare) {
  if (root.nodeType === 1 && root.matches(CONTROL)) found(root);
  if (root.nodeType === 1 && (root.localName.includes('-') || root.shadowRoot)) host(root, found, shadow, count, bare);
  for (const el of root.querySelectorAll?.(CONTROL) || []) found(el);
  for (const el of root.querySelectorAll?.('*') || []) if (String(el.localName).includes('-') || el.shadowRoot) host(el, found, shadow, count, bare);
}
function host(el, found, shadow, count, bare) {
  const s = shadowOf(el);
  if (s) { shadow(s, el); scan(s, found, shadow, count, bare); }
  else bare?.(el);
  if (!s && count && globalThis.customElements?.get(el.localName) && !el.firstElementChild && !el.textContent.trim()) { const r = el.getBoundingClientRect(); if (r.width > 4 && r.height > 4) count.closed = (count.closed || 0) + 1; }
}
/** Drawn on the page (or could be scrolled to). */
export function shown(el) {
  const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
  return !el.checkVisibility || el.checkVisibility({ checkVisibilityCSS: true });
}
/** Drawn, and offered to screen readers. */
export function reachable(el) {
  if (!shown(el) || /^(none|presentation)$/.test(el.getAttribute('role') || '')) return false;
  for (let e = el; e; e = e.parentElement || e.getRootNode().host) if (e.getAttribute?.('aria-hidden') === 'true' || e.inert) return false;
  return true;
}
