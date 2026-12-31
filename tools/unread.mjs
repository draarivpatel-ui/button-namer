// Labels that fit no row of the table, for reading by hand. Shows the site's words only, never a guess.  node tools/unread.mjs val|test|sealed
// Which labels are shown depends on their own words only: no action of the table, no known site name, not read before.
import { load, needsReading } from './real.mjs'; import { norm } from '../src/actions.js';
const R = load(process.argv[2] || 'val', { step: 'read' }).filter(r => r.en), M = new Map(); let fits = 0;
for (const r of R) if (needsReading(r)) { const s = norm(r.name); M.set(s, (M.get(s) || 0) + 1); } else fits++;
console.log(`${R.length} controls, ${fits} labels fit the table, ${M.size} different labels do not`); console.log([...M.keys()].sort().map(s => s.slice(0, 200)).join(' | '));
