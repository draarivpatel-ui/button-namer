// Loads crawled controls and scores guesses against the site's own label (rules in docs/DEFINITIONS.md).
import fs from 'node:fs'; import zlib from 'node:zlib';
import { jobOf } from '../src/decide.js'; import { SIDE } from '../src/mask.js'; import { clueName } from '../src/clues.js'; import { ACTIONS, INDEX, OTHER, labelActions, ruledOut, norm } from '../src/actions.js'; import { strict } from './strict.mjs'; import { frozen, complete } from './goal.mjs';
const HAND = Object.assign({}, ...['docs/hand-labels.json', 'docs/v2/hand-labels-sealed.json'].filter(f => fs.existsSync(f)).map(f => JSON.parse(fs.readFileSync(f)))); // label words read by hand: { "text": ["action ids"] }, a text ending in * is a beginning
const STARTS = Object.keys(HAND).filter(k => k.endsWith('*')).map(k => [k.slice(0, -1), HAND[k]]);
const byHand = s => [...(Object.hasOwn(HAND, s) ? HAND[s] : []), ...STARTS.filter(([k]) => s.startsWith(k)).flatMap(x => x[1])];
const pic = c => { const m = SIDE === 64 ? c.m64 : c.m32; return m ? new Uint8Array(Buffer.from(m, 'base64')) : null; }; // the crawl kept both sizes, drawn by the product's own code
export const isRead = name => byHand(norm(name)).length > 0;
/** What the browser itself says about a name. ignored: hidden from screen readers. unavailable: the browser did not answer in time. Neither is ever filled from our own reading. */
export const truthOf = c => typeof c.ax === 'string' ? { state: 'browser', name: c.ax.replace(/[\ue000-\uf8ff\u200b-\u200f]/g, '').replace(/\s+/g, ' ').trim() } : { state: c.ax === null ? 'ignored' : 'unavailable', name: '' };
/** One page, however it was reached: no www, no query, no fragment, no last slash. */
export const pageOf = u => { try { const x = new URL(u); return x.protocol + '//' + x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, ''); } catch { return ''; } };
/** part: 'train' | 'val' | 'test' (version 1's parts, all opened by now) | 'sealed' (version 2's test). Opening 'sealed' needs FROZEN2=1 in the environment, set once after the freeze. */
export function load(part, { named = true, step = 'score', oldTruth = false } = {}) {
  const DIR = part === 'sealed' ? 'data/v2/out' : 'data/out'; if (part === 'sealed') frozen(step);
  const planned = JSON.parse(fs.readFileSync(part === 'sealed' ? 'data/v2/sites.json' : 'data/crawl/sites.json')).filter(s => s.part === part), list = new Map((part === 'sealed' ? planned.slice(0, 1300) : planned).map(s => [s.site, s])), out = []; let there = 0; out.sites = 0; out.tried = 0; out.fails = {}; out.stats = {}; out.pages = [];
  for (const f of fs.readdirSync(DIR)) {
    const s = list.get(f.slice(0, -8)); if (!s || s.part !== part) continue;
    let r; try { r = JSON.parse(zlib.gunzipSync(fs.readFileSync(`${DIR}/${f}`))); } catch { out.stats.unreadable = (out.stats.unreadable || 0) + 1; continue; } there++;
    if (r.fail === 'pilot') continue; out.tried++;
    if (!r.out) { out.fails[r.fail] = (out.fails[r.fail] || 0) + 1; continue; }
    out.sites++; out.pages.push({ site: r.site, all: r.all, visible: r.visible, unnamed: r.unnamed, closed: r.closed, frames: r.frames, ms: r.ms, mobile: s.mobile, page: pageOf(r.url), over: r.stats?.over || 0 });
    const seen = new Set();
    for (const c of r.out) {
      const T = truthOf(c); if (T.state !== 'browser' && !oldTruth) { if (c.name || T.state === 'unavailable') { const k = T.state + (c.name ? 'Named' : ''); out.stats[k] = (out.stats[k] || 0) + 1; } if (c.name || T.state === 'unavailable' || T.state === 'ignored') continue; }
      if (T.state === 'browser') { // the browser's own name is the truth
        const x = T.name; c.left = !!c.name; if (c.name && !x) out.stats.leftAlone = (out.stats.leftAlone || 0) + 1; if (!c.name && x) out.stats.missedName = (out.stats.missedName || 0) + 1; c.name = x; // left: our own reader saw a name, so the product does not touch it
      }
      if (!!c.name !== named) continue;
      if (c.why === 'big' || c.why === 'text' || c.why === 'media' || (c.ok && c.size > 100)) continue; // a photo, a banner or words, not a small picture
      const key = (c.m32 || JSON.stringify(c.clues.icon)) + '|' + norm(c.name); if (seen.has(key)) continue; seen.add(key);
      if (named && !/[\p{L}\p{N}]/u.test(c.name)) continue; // a label like "❮" says nothing we could check
      const en = (!r.lang || /^en/i.test(r.lang)) && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(c.name);
      out.push({ site: r.site, page: pageOf(r.url), i: c.i, mobile: s.mobile, en, left: !!c.left, name: c.name, src: c.src, ok: c.ok, why: c.why, kinds: c.kinds, size: c.size, clues: c.clues, clue: clueName(c.clues), ink: pic(c), m64: c.m64, shot: c.shot, rect: c.rect, tag: c.tag, job: jobOf(c.tag, c.clues.href, c.exp, { ...c, ink: pic(c), box: Math.min(c.rect[2], c.rect[3]) }, c.clues) });
    }
    // version 1's crawl did not count lists of people, so it is worked out from what it kept
    const L = {}; for (const c of r.out) if (c.clues.many === undefined && /pic/.test(c.kinds || '') && c.clues.host) (L[c.clues.host] ??= new Set()).add(c.m32 || c.clues.icon.join(' '));
    for (const o of out) if (o.site === r.site && o.clue?.from === 'link' && o.clues.many === undefined) o.clue.many = L[o.clues.host]?.size || 0;
  }
  if (part === 'sealed') { complete(there, 1300, 'sealed site records'); if (out.sites < 400) throw new Error('fewer than 400 sealed sites opened'); }
  return out;
}
const SITES = ['Instagram', 'Pinterest', 'Threads', 'Telegram', 'GitHub', 'GitLab', 'Discord', 'Reddit', 'Snapchat', 'Vimeo', 'Medium', 'Twitch', 'Spotify', 'VK', 'Weibo', 'Yelp', 'Flickr', 'Tumblr', 'SoundCloud', 'Mastodon', 'Slack', 'Behance', 'Dribbble', 'Viber', 'Flipboard'];
const BRAND = { 'X (Twitter)': /\b(x|twitter|tweet)\b/, YouTube: /you ?tube/, LinkedIn: /linked ?in/, TikTok: /tik ?tok/, WhatsApp: /whats ?app/, 'App Store': /app ?store|apple|ios|iphone/, 'Google Play': /google ?play|play ?store|android/, Facebook: /facebook|\bfb\b/, 'Apple Podcasts': /apple|podcast/, Bluesky: /blue ?sky|bsky/, Tripadvisor: /trip ?advisor/ };
export function right(g, r) {
  const s = norm(r.name);
  if (g.id === 'social') { if (/by email/.test(g.say)) return /mail|share/.test(s); const b = g.say.replace('Share on ', ''); return (BRAND[b] || new RegExp(norm(b))).test(s); }
  if (g.id === 'home' && r.clues.same && (r.clues.path === '/' || r.clues.path === '')) return true;
  const a = labelActions(r.name); for (const x of byHand(s)) a.add(x);
  if (ruledOut(r.name).has(g.id)) return false; // the other side of a switch is never right, not even through a row that shares its drawing
  return a.has(g.id) || ACTIONS[INDEX.get(g.id)].also.some(x => a.has(x));
}
/** The strict reading (tools/strict.mjs): the first rule says right AND the label says the very thing we said. This is the number for the public. */
export const strictly = (g, r) => right(g, r) && strict(g, r, byHand(norm(r.name)));
/** Labels a reader has to look at. Decided by the label's own words, never by a clue or a guess. */
export const needsReading = r => !isRead(r.name) && !labelActions(r.name).size && !Object.keys(BRAND).concat(SITES).some(b => right({ id: 'social', say: b }, { ...r, clues: { icon: [], self: [], near: [], href: '' } }));
/** Smallest share that is still believable (95% Wilson bounds). */
export const wilson = (k, n) => { if (!n) return [0, 1]; const z = 1.96, p = k / n, d = 1 + z * z / n, m = p + z * z / (2 * n), e = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(m - e) / d, (m + e) / d]; };
