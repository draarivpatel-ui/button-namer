import { make } from './shared.js';
if (!globalThis.__buttonNamer) {
  const n = make(); globalThis.__buttonNamer = n; let on = true; n.start();
  const report = () => ({ on, ...n.stats, idle: n.idle(), names: [...n.named.values()].map(o => o.say) });
  chrome.runtime.onMessage.addListener((m, _from, answer) => {
    if (m?.to !== 'button-namer') return;
    if (m.do === 'stop' && on) { on = false; n.stop(); }
    if (m.do === 'start' && !on) { on = true; n.start(); }
    if (m.do === 'toggle') { on = !on; if (on) n.start(); else n.stop(); }
    answer(report());
  });
}
