// Shows the words a screen reader would say for each button and link in the little shop.
const $ = s => document.querySelector(s), shop = $('#shop'), list = $('#list'), now = $('#now'), namer = window.buttonNamer;
const controls = () => [...shop.querySelectorAll('button,a')].filter(e => e.getClientRects().length);
const name = e => (e.getAttribute('aria-label') || e.textContent).trim();
const kind = e => e.localName === 'a' ? 'link' : 'button';
const words = e => (name(e) ? name(e) + ', ' : '') + kind(e);
const tip = $('#tip'), head = $('.now');
let last = null, looked = false; // looked: the namer has been over the whole shop, so a button still without a name is one it was not sure about
/** The words, next to the button itself. A separate element, so the button is not changed by it. */
function place() {
  tip.hidden = !last?.isConnected || !last.getClientRects().length; if (tip.hidden) return;
  const w = words(last); tip.textContent = w[0].toUpperCase() + w.slice(1); tip.className = last.hasAttribute('data-button-namer') ? 'new' : '';
  const b = last.getBoundingClientRect(), t = tip.getBoundingClientRect(), low = getComputedStyle(head).position === 'sticky' ? head.getBoundingClientRect().bottom : 0, under = b.bottom + 12, y = under + t.height > innerHeight ? b.top - t.height - 12 : under;
  tip.hidden = y < low || b.bottom < low; tip.style.transform = `translate(${Math.round(Math.max(8, Math.min(document.documentElement.clientWidth - t.width - 8, b.left + b.width / 2 - t.width / 2)))}px,${Math.round(y)}px)`;
}
addEventListener('scroll', place, { passive: true }); addEventListener('resize', place);
function say(e, fromList) {
  last = e; const w = words(e); now.textContent = w[0].toUpperCase() + w.slice(1);
  for (const x of shop.querySelectorAll('.said')) if (x !== e) x.classList.remove('said'); if (!e.classList.contains('said')) e.classList.add('said');
  if (fromList) e.scrollIntoView({ block: 'nearest' }); place();
  for (const r of list.querySelectorAll('button')) r.classList.toggle('at', r._e === e);
  if ($('#aloud').checked && window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(w)); }
}
function draw() {
  const keep = document.activeElement?._e;
  list.replaceChildren(...controls().map(e => {
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b._e = e; const n = name(e);
    if (n) { const s = document.createElement('b'); s.textContent = n; b.append(s, ' '); } b.append(kind(e)); if (e.hasAttribute('data-button-namer')) li.className = 'new'; if (!n && looked) { const i = document.createElement('i'); i.textContent = 'not sure'; b.append(i); }
    b.onclick = () => say(e, true); b.classList.toggle('at', e === last); li.append(b); if (keep === e) queueMicrotask(() => b.focus()); return li;
  }));
  const all = controls(); const k = all.filter(name).length; $('#tally').textContent = looked && k < all.length ? `${all.filter(e => e.hasAttribute('data-button-namer')).length} named, ${all.length - k} not sure` : `${k} of ${all.length} have a name`;
  if (last) { const w = words(last); now.textContent = w[0].toUpperCase() + w.slice(1); place(); }
}
shop.addEventListener('focusin', e => { const c = e.target.closest('button,a'); if (c) say(c); });
shop.addEventListener('pointerover', e => { const c = e.pointerType === 'mouse' && e.target.closest('button,a'); if (c && c !== last) say(c); });
shop.addEventListener('click', e => { const c = e.target.closest('button,a'); if (!c) return; if (c.localName === 'a') e.preventDefault(); say(c); });
new MutationObserver(draw).observe(shop, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label', 'data-button-namer', 'hidden'] });
$('#on').onchange = e => { looked = false; if (!e.target.checked) { namer.stop(); draw(); return; } namer.start(); let still = 0; const t = setInterval(() => { if (!$('#on').checked) return clearInterval(t); still = namer.idle() ? still + 1 : 0; if (still > 2) { clearInterval(t); looked = true; draw(); } }, 40); };

// the shop itself
const [minus, plus] = shop.querySelectorAll('.q5'), n = $('#n'); minus.onclick = () => n.value = Math.max(1, n.value - 1); plus.onclick = () => n.value = +n.value + 1;
shop.querySelector('.q1').onclick = e => { e.currentTarget.parentElement.hidden = true; };
const pp = $('#pp'), shape = pp.querySelector('path'); let playing = 0, at = 22;
pp.onclick = () => { if (playing) { clearInterval(playing); playing = 0; } else playing = setInterval(() => { $('#bar').style.width = (at = (at + 0.5) % 100) + '%'; }, 400); pp.setAttribute('aria-label', playing ? 'Pause' : 'Play'); shape.parentElement.setAttribute('class', 'icon icon-' + (playing ? 'pause' : 'play')); shape.setAttribute('d', playing ? 'M6 4h4.500v16H6zM13.500 4H18v16h-4.500z' : 'M7 4l13 8-13 8z'); };
draw(); say($('.icn-search').closest('button')); document.fonts?.ready.then(place);
