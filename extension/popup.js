const $ = id => document.getElementById(id), ALL = ['http://*/*', 'https://*/*'];
let tab, on = false;
const ask = async what => { // adds up all frames of the page
  const ids = (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => !!globalThis.__buttonNamer })).filter(r => r.result).map(r => r.frameId);
  const all = (await Promise.all(ids.map(frameId => chrome.tabs.sendMessage(tab.id, { to: 'button-namer', do: what }, { frameId }).catch(() => null)))).filter(Boolean);
  return all.length ? all.reduce((a, b) => ({ on: a.on || b.on, idle: a.idle && b.idle, names: a.names.concat(b.names), unnamed: a.unnamed + b.unnamed, named: a.named + b.named, notSure: a.notSure + b.notSure, notSeen: a.notSeen + b.notSeen, frames: Math.max(a.frames, b.frames) })) : null;
};
function show(r) {
  on = !!r?.on; $('page').textContent = on ? 'Take the names back' : 'Name the buttons on this page'; $('page').classList.toggle('on', on); $('names').replaceChildren();
  if (!r || !on) { $('say').textContent = ''; return; }
  const left = r.notSure + r.notSeen;
  $('say').textContent = !r.idle ? 'Looking at the buttons' : r.unnamed ? `${r.named} of ${r.unnamed} unnamed buttons now have a name.` + (left ? ` ${left} left alone because it was not sure.` : '') : 'Every button here already has a name.';
  if (r.frames && !$('every').checked) $('say').textContent += r.frames === 1 ? ' 1 part of this page comes from another site and was not checked.' : ` ${r.frames} parts of this page come from another site and were not checked.`;
  const n = new Map(); for (const x of r.names) n.set(x, (n.get(x) || 0) + 1);
  for (const [k, c] of n) { const li = document.createElement('li'); li.textContent = c > 1 ? `${k} (${c})` : k; $('names').append(li); }
}
async function settle() { for (let i = 0; i < 25; i++) { const r = await ask('report').catch(() => null); show(r); if (r?.idle) return; await new Promise(f => setTimeout(f, 200)); } }
const cannot = () => { $('page').disabled = true; $('say').textContent = 'Chrome does not let extensions change this page.'; };
$('page').onclick = async () => {
  try { if (on) { show(await ask('stop')); return; } if (!(await ask('start'))) await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] }); await settle(); } catch { cannot(); }
};
$('every').onchange = async e => {
  const want = e.target.checked; chrome.storage.local.set({ every: want }); // not awaited: the permission question must follow the click directly
  if (want) { if (!(await chrome.permissions.request({ origins: ALL }))) { e.target.checked = false; await chrome.storage.local.set({ every: false }); } } else { await new Promise(r => setTimeout(r, 300)); await chrome.permissions.remove({ origins: ALL }); show(await ask('report').catch(() => null)); }
};
(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $('every').checked = (await chrome.storage.local.get('every')).every === true && await chrome.permissions.contains({ origins: ALL });
  try { const r = await ask('report'); show(r); if (r?.on) settle(); } catch { cannot(); }
})();
