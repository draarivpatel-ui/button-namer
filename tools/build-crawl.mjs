import { build } from 'esbuild';
await build({ entryPoints: ['crawl/inpage.js'], bundle: true, format: 'iife', outfile: 'crawl/inpage.bundle.js', charset: 'ascii', logLevel: 'error' });
