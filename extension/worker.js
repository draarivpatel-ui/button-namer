// Keeps "every site" in step with the permission the person gave, and answers the keyboard shortcut.
const ALL = ['http://*/*', 'https://*/*'];
let line = Promise.resolve();
const sync = () => line = line.then(async () => {
  const allowed = await chrome.permissions.contains({ origins: ALL }), { every } = await chrome.storage.local.get('every');
  const have = (await chrome.scripting.getRegisteredContentScripts({ ids: ['every'] })).length > 0;
  if (allowed && every && !have) await chrome.scripting.registerContentScripts([{ id: 'every', js: ['content.js'], matches: ALL, allFrames: true, matchOriginAsFallback: true, runAt: 'document_idle' }]);
  if (allowed && every && !have) for (const t of await chrome.tabs.query({})) chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['content.js'] }).then(() => chrome.tabs.sendMessage(t.id, { to: 'button-namer', do: 'start' })).catch(() => {}); // pages that are already open
  if (!(allowed && every) && have) for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { to: 'button-namer', do: 'stop' }).catch(() => {});
  if (!(allowed && every) && have) await chrome.scripting.unregisterContentScripts({ ids: ['every'] });
}).catch(e => console.warn(e));
chrome.permissions.onAdded.addListener(sync); chrome.permissions.onRemoved.addListener(sync); chrome.storage.onChanged.addListener(sync);
chrome.runtime.onInstalled.addListener(sync); chrome.runtime.onStartup.addListener(sync);
chrome.commands.onCommand.addListener(async (c, tab) => {
  if (c !== 'toggle' || !tab?.id) return;
  try { await chrome.tabs.sendMessage(tab.id, { to: 'button-namer', do: 'toggle' }); }
  catch { await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] }).catch(() => {}); }
});
