// Finds unnamed buttons and links on a live page, names them when sure, watches for new ones, and can take it all back.
import { scan, reachable, CONTROL, shadowOf } from './find.js';
import { nameOf } from './name.js';
import { cluesOf, clueName } from './clues.js';
import { paint, partsOf } from './paint.js';
import { run } from './model.js';
import { decide, jobOf } from './decide.js';
import { clock } from './clock.js';

// Lets the page do its own work first. A message is quicker than a timer and is not slowed down in a tab behind another.
const turn = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

export const MARK = 'data-button-namer';
const WATCH = ['class', 'aria-label', 'aria-labelledby', 'title', 'alt', 'href', 'src', 'd', 'hidden', 'aria-hidden', 'inert', 'open', 'style', 'dir'];
// On a right-to-left page an arrow to the left means "next". The network learned the other way round, so neither word is said there.
const TURNED = new Set(['next', 'previous']), rtl = e => !!e && getComputedStyle(e).direction === 'rtl', pageRtl = () => rtl(document.documentElement) || rtl(document.body), leftward = el => rtl(el) || pageRtl();
const SLICE = 6; // most milliseconds of work before the page gets its turn

export function createNamer({ model, policy, onChange = () => {} }) {
  const ours = new Map(), roots = new Set(), queue = new Set();
  let waiting = new Set(), looked = 0, tries = new WeakMap(), state = new WeakMap(); // state: control -> 'named' | 'not sure' | 'not seen' | 'has a name'
  const stats = { controls: 0, unnamed: 0, named: 0, notSure: 0, notSeen: 0, closed: 0, frames: 0, get busyMs() { return clock.ms; }, get longestMs() { return clock.longest; } };
  let on = false, busy = false, timer = 0, dirty = false, t0 = 0;
  const set = (el, s) => { const o = state.get(el); if (o === s) return; const k = { 'named': 'named', 'not sure': 'notSure', 'not seen': 'notSeen' }; if (k[o]) stats[k[o]]--; if (k[s]) stats[k[s]]++; if (!o) stats.controls++; if ((o in k) !== (s in k)) stats.unnamed += s in k ? 1 : -1; state.set(el, s); dirty = true; };

  // Controls that are not shown yet wait here. They are looked at again when something on the page changes, or when they first get a size.
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); add(e.target); } }, { rootMargin: '1000000px' });
  const recheck = () => clock.time(() => { looked = 0; for (const el of waiting) if (!el.isConnected) waiting.delete(el); else if (reachable(el)) { waiting.delete(el); io.unobserve(el); add(el); } });
  const add = el => { if (on) { queue.add(el); kick(); } };
  const kick = () => { if (!busy && !timer) timer = setTimeout(work, 60); };
  const observe = root => mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: WATCH, characterData: true });
  const watch = root => { if (roots.has(root)) return; roots.add(root); observe(root); };
  // Shadow roots whose element left the page are let go. An observer can only forget all of them at once, so the others are added again.
  const prune = () => { let n = 0; for (const r of roots) if (r.host && !r.host.isConnected) { roots.delete(r); n++; } if (n) { const late = mo.takeRecords(); mo.disconnect(); roots.forEach(observe); changed(late); } };
  // Attaching a shadow root gives no signal, so custom elements without one are looked at again a few times, then left alone.
  let hosts = new Map(), hostTimer = 0;
  const bare = el => { if (!hosts.has(el) && hosts.size < 3000) hosts.set(el, 0); if (!hostTimer && on) hostTimer = setTimeout(lookAgain, 1000); };
  const lookAgain = () => clock.time(() => {
    hostTimer = 0; let left = false;
    for (const [el, n] of hosts) { if (!el.isConnected || n > 4) { hosts.delete(el); continue; } if (shadowOf(el)) { hosts.delete(el); fresh.add(el); } else { hosts.set(el, n + 1); left = true; } }
    if (fresh.size) kick(); if (left && on) hostTimer = setTimeout(lookAgain, 2500);
  });
  const find = root => scan(root, add, watch, null, bare);

  let turned = false; // direction of the page when it was last looked at
  const changed = ms => {
    let root = false; for (const m of ms) {
      if (m.type === 'characterData') { const c = m.target.parentElement?.closest(CONTROL); if (c) again(c); }
      else if (m.type === 'childList') {
        for (const n of m.addedNodes) if (n.nodeType === 1) fresh.add(n);
        const c = m.target.closest?.(CONTROL); if (c) again(c);
        for (const n of m.removedNodes) if (n.nodeType === 1) gone = true;
      } else {
        const t = m.target; if (ours.has(t) && m.attributeName === 'aria-label' && t.getAttribute('aria-label') === ours.get(t).say) continue;
        if (m.attributeName === 'dir') fresh.add(t); else if (t === document.documentElement || t === document.body) root = true; // arrows change their meaning with the direction
        const c = t.closest?.(CONTROL); if (c) again(c); else if (m.attributeName === 'class' && t.children?.length && t.children.length < 4 && t.querySelectorAll(CONTROL).length === 1) again(t.querySelector(CONTROL));
        if (!c && waiting.size && !looked) looked = setTimeout(recheck, 250);
      }
    }
    if (root) { const now = pageRtl(); if (now !== turned) { turned = now; fresh.add(document.documentElement); } }
    if (fresh.size || gone) kick();
  };
  const mo = new MutationObserver(ms => clock.time(() => changed(ms)));
  const loaded = e => { const c = e.target?.localName === 'img' && e.target.closest(CONTROL); if (c) again(c); }; // a picture that arrived late
  const fresh = new Set(); let gone = false;
  // A control that never stops changing (a spinner) is looked at 20 times in its ten seconds at most, and once more when they are over.
  const late = new Set(); let lateTimer = 0; const WINDOW = 10000;
  const mind = () => { if (lateTimer || !late.size) return; let first = Infinity; for (const x of late) first = Math.min(first, tries.get(x)?.t ?? 0); lateTimer = setTimeout(lateLook, Math.max(100, first + WINDOW - performance.now())); };
  const lateLook = () => { lateTimer = 0; const now = performance.now(); for (const x of late) if (now - (tries.get(x)?.t ?? 0) >= WINDOW - 5) { late.delete(x); tries.delete(x); add(x); } mind(); };
  const again = c => {
    let r = tries.get(c); const now = performance.now(); if (!r || now - r.t > WINDOW) tries.set(c, r = { n: 0, t: now });
    if (r.n < 20) add(c); else { late.add(c); mind(); }
  };

  function release(el) { // give the control back exactly as it was
    const o = ours.get(el); if (!o) return; ours.delete(el);
    if (el.getAttribute('aria-label') === o.say) { if (o.was === null) el.removeAttribute('aria-label'); else el.setAttribute('aria-label', o.was); }
    if (o.mark === null) el.removeAttribute(MARK); else el.setAttribute(MARK, o.mark);
  }
  async function one(el) {
    if (!el.isConnected) { release(el); return; }
    if (!reachable(el)) { if (!waiting.has(el)) { waiting.add(el); if (!el.getClientRects().length) io.observe(el); } return; }
    waiting.delete(el); const r = tries.get(el); if (r) r.n++; // looks count, not changes
    const mine = ours.get(el);
    if (mine && el.getAttribute('aria-label') !== mine.say) { if (mine.mark === null) el.removeAttribute(MARK); else el.setAttribute(MARK, mine.mark); ours.delete(el); } // the site gave it a name itself
    // our own label must not count as "it has a name" when the picture may have changed
    const held = ours.get(el);
    const bare = () => { if (!held) return nameOf(el); const v = el.getAttribute('aria-label'); el.removeAttribute('aria-label'); const n = nameOf(el); el.setAttribute('aria-label', v); return n; };
    if (bare()) { if (held) release(el); set(el, 'has a name'); return; }
    const seen = partsOf(el), words = cluesOf(el), clue = clueName(words); await rest();
    const pic = await paint(el, undefined, undefined, seen, hold); await rest();
    if (!on || !el.isConnected || ours.get(el) !== held) return;
    if (bare()) { if (held) release(el); set(el, 'has a name'); return; } // a sprite file can bring a title with it
    const d = decide(clue, pic.ok ? run(model, pic.ink) : null, policy, jobOf(el.localName, el.getAttribute('href'), el.getAttribute('aria-expanded'), { ...pic, box: Math.min(el.offsetWidth || 0, el.offsetHeight || 0) }, words));
    if (!d || TURNED.has(d.id) && leftward(el)) { release(el); set(el, pic.ok || clue ? 'not sure' : 'not seen'); return; }
    if (held?.say === d.say) return;
    release(el); if (nameOf(el)) { set(el, 'has a name'); return; }
    ours.set(el, { say: d.say, was: el.getAttribute('aria-label'), mark: el.getAttribute(MARK) }); el.setAttribute(MARK, d.id); el.setAttribute('aria-label', d.say); set(el, 'named');
  }
  let part = 0; // work already done since the page last had its turn
  const note = () => { clock.add(part + performance.now() - t0); part = 0; };
  const rest = async () => { if (part + performance.now() - t0 < SLICE) return; note(); await turn(); t0 = performance.now(); };
  const hold = async p => { part += performance.now() - t0; const t = performance.now(); const v = await p; if (performance.now() - t > 1) { t0 = performance.now(); note(); } t0 = performance.now(); return v; }; // waiting for a file is not work
  async function work() {
    timer = 0; if (!on || busy) return; busy = true; t0 = performance.now();
    try {
      for (const n of fresh) { fresh.delete(n); if (n.isConnected) find(n); await rest(); }
      while (queue.size && on) {
        const el = queue.values().next().value; queue.delete(el);
        try { await one(el); } catch { set(el, 'not seen'); }
        await rest();
      }
      if (gone) { gone = false; for (const el of [...ours.keys()]) if (!el.isConnected) release(el); prune(); for (const el of waiting) if (!el.isConnected) { waiting.delete(el); io.unobserve(el); } }
    } finally {
      note(); busy = false;
      if (dirty) { dirty = false; onChange(stats); }
      if (on && (queue.size || fresh.size)) kick();
    }
  }
  return {
    stats, named: ours, idle: () => !busy && !timer && !queue.size && !fresh.size,
    start(root = document) { if (on) return; on = true; clock.time(() => { turned = pageRtl(); document.addEventListener('load', loaded, true); const c = {}; watch(root); scan(root, add, watch, c, bare); stats.closed = c.closed || 0; stats.frames = [...document.querySelectorAll('iframe,frame')].filter(f => { try { return !f.contentDocument; } catch { return true; } }).length; }); kick(); },
    stop() { on = false; document.removeEventListener('load', loaded, true); mo.disconnect(); io.disconnect(); roots.clear(); queue.clear(); fresh.clear(); clearTimeout(timer); clearTimeout(looked); clearTimeout(hostTimer); clearTimeout(lateTimer); late.clear(); hostTimer = lateTimer = 0; hosts = new Map(); timer = looked = 0; for (const el of [...ours.keys()]) release(el); waiting = new Set(); tries = new WeakMap(); state = new WeakMap(); for (const k of ['controls', 'unnamed', 'named', 'notSure', 'notSeen']) stats[k] = 0; onChange(stats); },
  };
}
