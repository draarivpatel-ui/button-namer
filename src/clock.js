// Adds up the time this code really keeps the page busy. Waiting for a file is not counted, reading it is.
export const clock = { ms: 0, longest: 0, add(d) { clock.ms += d; if (d > clock.longest) clock.longest = d; }, time(f) { const t = performance.now(); try { return f(); } finally { clock.add(performance.now() - t); } } };
