import './driver.js';
import { library, editLibrary } from './workspace.js';
chrome.runtime.onStartup.addListener(async () => {
  const lib = await library();
  if (lib.active !== lib.preferred) await editLibrary('switch', lib.preferred);
});
async function syncMode() {
  const { pinned } = await chrome.storage.local.get('pinned');
  await chrome.action.setPopup({ popup: pinned && chrome.sidePanel?.open ? '' : 'popup.html' });
}
chrome.runtime.onStartup.addListener(syncMode);
chrome.runtime.onInstalled.addListener(syncMode);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.pinned) syncMode();
});
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => chrome.storage.local.set({ pinned: false }));
});
