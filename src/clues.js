// The simple baseline: guesses a name from words in class names, ids, file names and link targets. No picture needed.
// It never reads aria-label, title, alt, hidden text or tooltips.
import { ACTIONS, INDEX, norm } from './actions.js';

const SOCIAL = [['facebook.com', 'Facebook'], ['fb.com', 'Facebook'], ['fb.me', 'Facebook'], ['instagram.com', 'Instagram'], ['twitter.com', 'X (Twitter)'], ['x.com', 'X (Twitter)'], ['linkedin.com', 'LinkedIn'],
  ['youtube.com', 'YouTube'], ['youtu.be', 'YouTube'], ['tiktok.com', 'TikTok'], ['pinterest.com', 'Pinterest'], ['threads.net', 'Threads'], ['threads.com', 'Threads'], ['bsky.app', 'Bluesky'], ['whatsapp.com', 'WhatsApp'], ['wa.me', 'WhatsApp'],
  ['t.me', 'Telegram'], ['telegram.me', 'Telegram'], ['github.com', 'GitHub'], ['gitlab.com', 'GitLab'], ['discord.gg', 'Discord'], ['discord.com', 'Discord'], ['reddit.com', 'Reddit'], ['snapchat.com', 'Snapchat'], ['vimeo.com', 'Vimeo'],
  ['medium.com', 'Medium'], ['twitch.tv', 'Twitch'], ['spotify.com', 'Spotify'], ['apps.apple.com', 'App Store'], ['itunes.apple.com', 'App Store'], ['play.google.com', 'Google Play'], ['podcasts.apple.com', 'Apple Podcasts'], ['vk.com', 'VK'],
  ['weibo.com', 'Weibo'], ['line.me', 'LINE'], ['yelp.com', 'Yelp'], ['tripadvisor.com', 'Tripadvisor'], ['flickr.com', 'Flickr'], ['tumblr.com', 'Tumblr'], ['soundcloud.com', 'SoundCloud'], ['mastodon.social', 'Mastodon'], ['slack.com', 'Slack'],
  ['behance.net', 'Behance'], ['dribbble.com', 'Dribbble'], ['maps.app.goo.gl', '#location'], ['maps.google.com', '#location'], ['goo.gl/maps', '#location'], ['google.com/maps', '#location']];
const bare = h => (h || '').replace(/^(www|m|web|[a-z]{2})\./, ''), isSocial = h => { h = bare(h); return SOCIAL.some(([d, n]) => n[0] !== '#' && (h === d || h.endsWith('.' + d))); };
const SHARE = /sharer|\/share\b|share\?|sharearticle|intent\/(tweet|post)|pin\/create|submit\?url|share-offsite|send\?text|share\/url/i;

// clue phrases, longest first so "zoom in" wins over "in" and "search toggle" over "toggle"
const PHRASES = ACTIONS.flatMap((a, i) => a.clues.map(c => [' ' + norm(c) + ' ', i])).sort((x, y) => y[0].length - x[0].length);
const split = s => (s || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
const JUNK = /\b((ease|duration|delay|transition|animate) \w+|[a-z]+ homepage [a-z0-9 ]+|home (?!icon|link|page|button|btn|ico|svg|logo|outline|fill|line|solid)\w+|attachment [\w ]*|user account menu item|avatar \w+|mode clear|social account|chevron icon wrapper|size (thumbnail|medium|large|full)|menu item|no icon|icon menu item|sub menu item|list item|item menu|media object|text link|btn link|link text|nav link|navbar link|link button|close to|play store|google play|video js|vjs|share point|tag manager|user agent|site header|post tag|card body|card link|send beacon|has [a-z]+|is [a-z]+|not [a-z]+|js [a-z]+ trigger)\b/g;

// How many different picture files on this page link to the same social site. A list of people has many, a site's own links have one or two.
const lists = new WeakMap();
function many(doc, host) {
  let m = lists.get(doc); if (!m || performance.now() - m.at > 2000) {
    lists.set(doc, m = { at: performance.now(), n: new Map() }); let left = 3000;
    for (const a of doc.links) { if (!left--) break; const im = a.hostname !== location.hostname && isSocial(a.hostname) && a.querySelector('img'); if (!im) continue; let s = m.n.get(a.hostname); if (!s) m.n.set(a.hostname, s = new Set()); s.add(im.currentSrc || im.src); }
  }
  return m.n.get(host)?.size || 0;
}
/** Collects the readable words around a control, strongest place first. */
export function cluesOf(el) {
  const out = { icon: [], self: [], near: [], href: '', type: '', form: false };
  const cls = e => typeof e.className === 'string' ? e.className : e.getAttribute('class') || '';
  const file = u => { u = (u || '').trim(); if (!u || u.startsWith('data:')) return ''; const f = u.split(/[?#]/)[0].split('/').pop().replace(/\.\w+$/, ''); return (u.includes('#') ? u.split('#').pop() + ' ' : '') + (/^[\da-f_-]{16,}$/i.test(f) ? '' : f); };
  const inner = [...el.querySelectorAll('svg,use,i,span,img,path,g,symbol')].slice(0, 40);
  if (el.shadowRoot) inner.push(...[...el.shadowRoot.querySelectorAll('svg,use,i,span,img')].slice(0, 20));
  for (const e of inner) {
    if (e.localName === 'use') out.icon.push(file(e.getAttribute('href') || e.getAttribute('xlink:href')));
    else if (e.localName === 'img') out.icon.push(file(e.currentSrc || e.src), cls(e));
    else out.icon.push(cls(e), e.id, e.getAttribute('data-icon') || '', e.getAttribute('data-lucide') || '', e.getAttribute('data-feather') || '', String(e.localName).includes('-') ? e.localName + ' ' + (e.getAttribute('name') || '') : '');
  }
  for (const e of el.querySelectorAll('*')) if (String(e.localName).includes('-')) { out.icon.push(e.localName, e.getAttribute('name') || '', e.getAttribute('icon') || ''); break; }
  if (el.localName === 'input') out.icon.push(file(el.src));
  const bg = getComputedStyle(el).backgroundImage; if (bg && bg.includes('url(')) out.icon.push(file((/url\(["']?([^"')]+)/.exec(bg) || [])[1]));
  out.self.push(cls(el), el.id, el.getAttribute('name') || '', el.getAttribute('data-testid') || '', el.getAttribute('data-action') || '', el.getAttribute('data-toggle') || '', el.getAttribute('data-target') || '', el.getAttribute('data-bs-target') || '', el.getAttribute('data-bs-toggle') || '', el.getAttribute('aria-controls') || '', (el.getAttribute('onclick') || '').slice(0, 80));
  const p = el.parentElement; if (p && p.querySelectorAll('a[href],button,[role=button]').length === 1) out.near.push(cls(p), p.id);
  const href = el.localName === 'a' ? el.getAttribute('href') || '' : ''; out.href = href.slice(0, 300);
  if (href) try { const u = new URL(href, el.baseURI); out.host = u.hostname; out.path = u.pathname; out.same = u.hostname.replace(/^www\./, '') === location.hostname.replace(/^www\./, ''); out.full = u.href.slice(0, 300); out.hash = u.hash; if (!out.same && isSocial(u.hostname)) out.many = many(el.ownerDocument, u.hostname); } catch {}
  out.type = el.type || ''; const f = el.closest('form'); out.form = !!f && (/search/i.test((f.getAttribute('role') || '') + f.action + f.className + f.id) || !!f.querySelector('input[type=search],input[name=q],input[name=s]'));
  for (const k of ['icon', 'self', 'near']) out[k] = [...new Set(out[k].filter(Boolean).map(s => String(s).slice(0, 160)))].slice(0, 24);
  return out;
}

// a brand named in the class or sprite name, for share buttons that have no link
const BRANDS = [['facebook', 'Facebook'], ['twitter', 'X (Twitter)'], ['linkedin', 'LinkedIn'], ['linked in', 'LinkedIn'], ['pinterest', 'Pinterest'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['reddit', 'Reddit'], ['telegram', 'Telegram'], ['bluesky', 'Bluesky'], ['tumblr', 'Tumblr'], ['github', 'GitHub'], ['discord', 'Discord'], ['snapchat', 'Snapchat'], ['threads', 'Threads'], ['mastodon', 'Mastodon'], ['flipboard', 'Flipboard']];
const brand = list => {
  const t = ' ' + list.map(s => norm(split(s))).join(' ') + ' ', hit = BRANDS.filter(([w]) => t.includes(' ' + w + ' ') || t.includes(' ' + w + 'x ')), names = new Set(hit.map(h => h[1]));
  return names.size === 1 ? (/ (share|sharing|sharer) /.test(t) ? 'Share on ' : '') + hit[0][1] : '';
};

// Does the code itself use the site's name or a usual short form of it? Then the picture is its logo.
const SHORT = { 'X (Twitter)': 'x|tw|twitter|x twitter', Facebook: 'fb|facebook|f', LinkedIn: 'in|linkedin|linked in|linkdin', YouTube: 'yt|youtube|you tube', Instagram: 'ig|insta|instagram|ins', Pinterest: 'pin|pinterest', 'App Store': 'app store|appstore|apple|ios', 'Google Play': 'google play|googleplay|play store|playstore|android|gp', TikTok: 'tiktok|tik tok|tt', WhatsApp: 'whatsapp|wa' };
const saysBrand = (n, list) => new RegExp(`\\b(${SHORT[n] || norm(n)}|social\\w*)\\b`).test(norm(split(list.join(' '))));

const find = list => { // the most specific phrase in the first text that has one
  for (const s of list) {
    let t = ' ' + norm(split(s)).replace(JUNK, ' ') + ' '; t = t.replace(/ (\w+) \1 /g, ' $1 ');
    for (const [p, i] of PHRASES) if (t.includes(p)) return i;
  } return -1;
};
/** Clues -> { say, id, from } or null. `from` says how strong the evidence is: link, icon, self, path, form, near. */
export function clueName(c) {
  const h = bare(c.host), full = c.full || '';
  const act = (i, from) => ({ id: ACTIONS[i].id, say: ACTIONS[i].say, from });
  if (/^tel:/i.test(c.href)) return act(INDEX.get('phone'), 'link');
  if (/^mailto:/i.test(c.href)) return /[?&](body|subject)=/i.test(c.href) && /^mailto:\?/i.test(c.href) ? { id: 'social', say: 'Share by email', from: 'link' } : act(INDEX.get('email'), 'link');
  if (/^sms:/i.test(c.href)) return act(INDEX.get('chat'), 'link');
  if (/^(whatsapp|viber|tg):/i.test(c.href)) return { id: 'social', say: /^w/i.test(c.href) ? 'WhatsApp' : /^v/i.test(c.href) ? 'Viber' : 'Telegram', from: 'link' };
  if (h === 'x.com' && c.path?.startsWith('/i/')) return null; // tools on that site (its chat robot), not somebody's page
  if (/\bitunes\.apple\.com$/.test(c.host) && /\/podcast\//.test(c.path)) return { id: 'social', say: 'Apple Podcasts', from: 'link', word: /podcast/i.test(c.icon.join(' ')), face: false, many: c.many || 0 };
  if (c.host && !c.same) for (const [d, n] of SOCIAL) {
    const hit = d.includes('/') ? full.includes(d) : h === d || h.endsWith('.' + d);
    if (hit) return n[0] === '#' ? act(INDEX.get(n.slice(1)), 'link') : { id: 'social', say: SHARE.test(full) ? 'Share on ' + n : n, from: 'link', word: saysBrand(n, [...c.icon, ...c.self]), face: /\b(avatar|profile (pic|photo|image)|headshot|portrait|gravatar)\b/.test(norm(split(c.icon.join(' ')))), many: c.many || 0 };
  }
  const m = brand(!c.same || !c.path || c.href.startsWith('#') ? [...c.icon, ...c.self] : c.icon); if (m) return { id: 'social', say: m, from: 'icon' };
  const a = find(c.icon); if (a >= 0) return act(a, 'icon');
  const b = find(c.self); if (b >= 0) return act(b, 'self');
  if (c.same && c.path) {
    if (c.path === '/' && !c.hash && c.href !== '#' && !c.href.startsWith('#') && !/^javascript/i.test(c.href)) return act(INDEX.get('home'), 'path');
    const seg = c.path.split('/').filter(Boolean).slice(-2).reverse(); if (seg.length && seg.join('').length < 40) { const d = find(seg); if (d >= 0) return act(d, 'path'); }
  }
  if (c.form && /^(submit|image|button)$/.test(c.type)) return act(INDEX.get('search'), 'form');
  const e = find(c.near); if (e >= 0) return act(e, 'near');
  return null;
}
