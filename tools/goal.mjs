// Guards around the one sealed run: the freeze record, whole-number goals, complete sets, no second run.
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import { format } from 'node:util';
export const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
/** A folder as one number: the hash of every name and file in it, folders inside included. */
export const shaDir = d => { const h = crypto.createHash('sha256'); for (const f of fs.readdirSync(d).sort()) { const x = path.join(d, f); h.update(`${fs.statSync(x).isDirectory() ? shaDir(x) : sha(x)}  ${f}\n`); } return h.digest('hex'); };
/** The fewest whole icons (or names) that reach a goal. Never decided on a rounded percentage. */
export const need = (n, goal) => Math.ceil(n * goal - 1e-9);
export const complete = (have, want, what) => { if (have !== want) throw new Error(`${have} of ${want} ${what}: a missing one is a failed run, not a smaller test`); };
/** Every file named in the record must be the frozen one. step 'read' = looking at labels by hand, 'score' = the one run, which also needs the record of what was read. */
export function frozen(step = 'score') {
  const F = process.env.FREEZE_FILE || 'docs/v2/FREEZE.txt', files = step === 'score' ? [F, F.replace(/FREEZE/, 'READ')] : [F]; let n = 0;
  if (process.env.FROZEN2 !== '1') throw new Error('sealed: needs the freeze record and FROZEN2=1');
  for (const f of files) {
    if (!fs.existsSync(f)) throw new Error('sealed: no freeze record ' + f);
    for (const [, h, p] of fs.readFileSync(f, 'utf8').matchAll(/^([0-9a-f]{64})  (\S+)$/gm)) { if (!fs.existsSync(p) || (p.endsWith('/') ? shaDir(p) : sha(p)) !== h) throw new Error(`sealed: ${p} is not the file in the freeze record`); n++; }
  }
  if (n < 10) throw new Error('sealed: the freeze record names too few files');
}
/** The result file may be written once. */
export const once = f => { if (!f) throw new Error('sealed: name the result file'); if (fs.existsSync(f)) throw new Error('sealed: ' + f + ' exists, there is no second run'); };
const RESULTS = 'docs/v2/results/';
/** Where a test puts its result. Sealed: not one line is shown before the result file and the printed text are both on disk, so a crash shows no score and may be repaired. Every start is noted. Returns the function that ends the test. */
export function report(sealed, file) {
  if (!sealed) { if (process.env.FROZEN2 === '1' || file && path.resolve(file).toLowerCase().includes('/' + RESULTS)) throw new Error('opened data does not go where the sealed results go'); return out => { if (file) fs.writeFileSync(file, JSON.stringify(out, null, 1)); }; }
  once(file); if (!/\.json$/.test(file)) throw new Error('sealed: the result file ends in .json'); const txt = file.replace(/\.json$/, '.txt'); once(txt); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(path.join(path.dirname(file), 'STARTS.txt'), `${new Date().toISOString()} ${path.basename(file)}\n`);
  const lines = [], show = console.log; console.log = (...a) => { lines.push(format(...a)); };
  return out => { const text = lines.join('\n'), save = (f, t) => { fs.writeFileSync(f + '.part', t); fs.renameSync(f + '.part', f); }; save(file, JSON.stringify({ ...out, text: lines }, null, 1)); save(txt, text + '\n'); console.log = show; console.log(text); }; // the first file holds everything, the text is only a copy
}
