// Turns labelled controls from TRAINING sites into extra training pictures. Output: data/real_train.bin (64x64) and .json (which actions the label allows).
import fs from 'node:fs'; import { load } from './real.mjs'; import { ACTIONS, INDEX, OTHER, labelActions } from '../src/actions.js';
const R = load('train').filter(r => r.ok && r.m64), X = [], M = []; let act = 0;
for (const r of R) {
  const ids = labelActions(r.name); let m;
  if (r.clue?.id === 'social') m = [OTHER]; else if (ids.size) { m = [...ids].map(i => INDEX.get(i)); act++; } else if (r.en) m = [OTHER]; else continue;
  X.push(Buffer.from(r.m64, 'base64')); M.push(m);
}
fs.writeFileSync('data/real_train.bin', Buffer.concat(X)); fs.writeFileSync('data/real_train.json', JSON.stringify(M)); console.log(R.sites ?? '', X.length, 'pictures,', act, 'with an action');
