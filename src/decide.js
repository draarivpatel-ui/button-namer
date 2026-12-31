// Puts the two guesses together: the words in the code (clue) and the drawing (model). Numbers come from tools/policy.mjs.
import { ACTIONS, INDEX, OTHER } from './actions.js';
const FROM = ['link', 'icon', 'self', 'path', 'form', 'near'];
const lo = p => Math.log((p + 1e-4) / (1 - p + 1e-4));
/** Chance the model gives to an action, counting the drawings that do the same job. */
export function support(p, id) { const i = INDEX.get(id); if (i === undefined || !p) return 0; let s = p[i]; for (const a of ACTIONS[i].also) s += p[INDEX.get(a)] || 0; return Math.min(1, s); }
export const FEATURES = ['one', ...FROM.map(f => 'clue ' + f), 'social', 'seen', 'model agrees', 'model not sure', 'model says other thing', 'model', 'model over clue', 'no clue', 'clue agrees', 'arrow on a page link', 'other on a page link', 'opens and closes', 'arrow that opens and closes', 'both say the same', 'drawing says no', 'image file', 'large', 'lead over second', 'words name both sides', 'sign up words', 'size', 'photo tone', 'is a button', 'best chance', 'spread'];
const LINEAR = FEATURES.length - 5; // the last five only feed the trees
/** Weighted sum plus small decision trees -> how sure, 0 to 1. A tree is [fact, limit, below, above], a leaf is a number. */
export function sureOf(c, policy) {
  let z = policy.a[c.by + ':' + c.id] || 0; for (let i = 0; i < LINEAR; i++) z += c.f[i] * policy.w[i];
  const base = z; for (let t of policy.trees || []) { while (typeof t !== 'number') t = (t[0] < 0 ? base : c.f[t[0]]) < t[1] ? t[2] : t[3]; z += t; }
  return 1 / (1 + Math.exp(-z));
}
const ARROW = new Set(['next', 'previous', 'up', 'down', 'external', 'add', 'remove', 'play', 'tracknext', 'trackprev']);
/** What the control does (goes to another page, opens and closes something) and what its picture is (an image file, how big). */
const PAIRS = [['play', 'pause'], ['sun', 'moon'], ['mute', 'volume'], ['muted', 'volume'], ['mute', 'unmute'], ['light', 'dark'], ['open', 'close'], ['menu', 'close'], ['bars', 'xmark'], ['plus', 'minus'], ['prev', 'next'], ['left', 'right'], ['up', 'down'], ['expand', 'compress'], ['expand', 'collapse'], ['show', 'hide'], ['eye', 'slash']];
const wordsOf = c => ' ' + [...(c?.icon || []), ...(c?.self || [])].join(' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
export const jobOf = (tag, href, expanded, pic = {}, clues = null, w = wordsOf(clues)) => ({ button: tag === 'button', mixed: PAIRS.some(([a, b]) => w.includes(' ' + a + ' ') && w.includes(' ' + b + ' ')), joins: /newsletter|subscri|sign ?up|mailing/.test(w), link: tag === 'a' && !!href && !/^\s*(#|javascript:|tel:|mailto:|$)/i.test(href), opens: expanded !== null && expanded !== undefined, file: /pic/.test(pic.kinds || ''), size: pic.size || 0, tone: pic.ink ? toneOf(pic.ink) : 0, box: pic.box || 0 });
/** A photo or somebody's own logo that links to a page on a social site. The site's name would hide who it is, so nothing is said. */
export const isPerson = (clue, job) => clue?.id === 'social' && clue.from === 'link' && !/Store|Play|Podcasts/.test(clue.say) && (clue.face || !clue.word && !!job.file && (job.tone >= 0.5 || (job.size || job.box) > 38 || clue.many >= 3));
/** How much of the ink is neither full nor empty: drawings have little of it, photos a lot. */
export const toneOf = ink => { let a = 0, m = 0; for (const v of ink || []) { if (v > 20) a++; if (v > 50 && v < 205) m++; } return a ? m / a : 0; };
/** Candidates with their features: [{ id, say, by, f: number[] }] */
export function candidates(clue, p, job = {}) {
  if (isPerson(clue, job)) return [];
  const facts = id => { const w = ARROW.has(id), k = !!job.link, o = !!job.opens; return [+(w && k), +(!w && k), +(o && !w), +(o && w)]; };
  const two = id => [+!!job.mixed, +(!!job.joins && (id === 'next' || id === 'email' || id === 'send' || id === 'confirm'))], out = []; let top = 0; if (p) for (let i = 1; i < OTHER; i++) if (p[i] > p[top]) top = i;
  let second = 0; if (p) for (let i = 0; i < OTHER; i++) if (i !== top && !ACTIONS[top].also.includes(ACTIONS[i].id) && p[i] > second) second = p[i];
  let spread = 0; if (p) for (const v of p) if (v > 0) spread -= v * Math.log(v);
  const rest = [job.size || 0, job.tone || 0, +!!job.button, p ? p[top] : 0, spread];
  if (clue) {
    const s = support(p, clue.id), soc = clue.id === 'social';
    out.push({ id: clue.id, say: clue.say, by: 'clue', f: [1, ...FROM.map(x => +(x === clue.from)), +soc, +!!p, p && !soc ? lo(s) : 0, p ? p[OTHER] : 0, p && !soc ? Math.max(0, p[top] - s) : 0, 0, 0, 0, 0, ...facts(clue.id), +(!!p && !soc && s > 0.8), +(!!p && !soc && s < 0.1), 0, 0, 0, ...two(clue.id), ...rest] });
  }
  if (p && (!clue || clue.id !== 'social' && clue.id !== ACTIONS[top].id)) {
    const a = ACTIONS[top], agrees = clue && (a.also.includes(clue.id));
    out.push({ id: a.id, say: a.say, by: 'model', f: [1, ...FROM.map(() => 0), 0, 1, 0, p[OTHER], 0, lo(p[top]), +!!(clue && !agrees), +!clue, +!!agrees, ...facts(a.id), 0, 0, +!!job.file, +(job.size > 34), p[top] - second, ...two(a.id), ...rest] });
  }
  return out;
}
/** -> { id, say, by, sure } or null when not sure enough. policy: { w: weights, a: { action: bias }, trees, t: threshold } */
export function decide(clue, p, policy, job) {
  let best = null;
  for (const c of candidates(clue, p, job)) {
    const sure = sureOf(c, policy); if (!best || sure > best.sure) best = { id: c.id, say: c.say, by: c.by, sure };
  }
  return best && best.sure >= policy.t ? best : null;
}
