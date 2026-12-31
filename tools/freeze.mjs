// The record of the frozen files.  node tools/freeze.mjs freeze "date line"   -> docs/v2/FREEZE.txt : everything that decides a number, and every sealed file as it is on disk (hashed, never opened, a folder as one number)
//                                  node tools/freeze.mjs read "date line"     -> docs/v2/READ.txt : the answers read by hand after the freeze, before any score
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { sha, shaDir } from './goal.mjs';
const LATER = /^(README\.md|\.gitignore|docs\/v2\/(FREEZE|READ)\.txt|docs\/v2\/results\/.*|docs\/v2\/(hand-labels-sealed|unnamed-labels|unnamed-sheet|label-check)\.json|docs\/REPEAT\.md|demo\/(index\.html|demo\.js|.*\.css))$/; // may change afterwards, none of them can change a score
export const list = () => {
  const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(f => f && !LATER.test(f)), sets = JSON.parse(fs.readFileSync('docs/v2/split.json')).sealed_families.flat().map(s => `data/iconify/json/${s}.json`);
  return [...tracked, 'data/v2/heldout-sealed.json', 'data/v2/sites.json', ...sets, 'data/v2/out/', 'data/crawl/sites.json', 'data/out/', 'node_modules/@napi-rs/']; // the opened pages count too: the line without repeated pages compares with them, and so does the library that draws the icons;
};
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , step, when] = process.argv, out = { freeze: 'docs/v2/FREEZE.txt', read: 'docs/v2/READ.txt' }[step]; if (!out || !when) throw new Error('freeze or read, and the date'); if (fs.existsSync(out)) throw new Error(out + ' exists');
  if (step === 'freeze' && execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()) throw new Error('commit everything first');
  const files = step === 'freeze' ? list() : ['docs/v2/FREEZE.txt', 'docs/v2/hand-labels-sealed.json', 'docs/v2/unnamed-sheet.json', 'docs/v2/unnamed-labels.json']; for (const f of files) if (/\s/.test(f)) throw new Error('a space in ' + f);
  if (step === 'read') { // nothing twice, nothing missing, nothing that was not on the sheet
    const raw = fs.readFileSync('docs/v2/hand-labels-sealed.json', 'utf8'), keys = Object.keys(JSON.parse(raw)).length, written = [...raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)].length; if (keys !== written) throw new Error(`${written} labels written, ${keys} different`);
    const K = f => JSON.parse(fs.readFileSync(f)).map(x => x.key), a = K('docs/v2/unnamed-sheet.json'), b = K('docs/v2/unnamed-labels.json'); if (new Set(b).size !== b.length || a.join('\n') !== b.join('\n')) throw new Error('the answers are not the controls on the sheet, one for one');
  }
  fs.writeFileSync(out, `${when}\n${files.map(f => `${(f.endsWith('/') ? shaDir : sha)(f)}  ${f}`).join('\n')}\n`); console.log(files.length, 'files in', out);
}
