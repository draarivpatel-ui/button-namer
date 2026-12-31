// The copy and paste version: run it once and it names the page's unnamed buttons. buttonNamer.stop() takes everything back.
import { make } from './shared.js';
// Pasted into the console it works without the WebAssembly core: a strict page would refuse the core, and its browser would report that to the site's own server. (Reading a sprite or a CSS picture again, see paint.js, is the only thing that can still cause a request, to the address the page itself uses.)
if (!window.buttonNamer) { const n = make(undefined, !document.currentScript); window.buttonNamer = { start: () => n.start(), stop: () => n.stop(), stats: n.stats, idle: n.idle, list: () => [...n.named].map(([el, o]) => ({ el, name: o.say })) }; }
if (!document.currentScript?.hasAttribute('data-wait')) window.buttonNamer.start();
