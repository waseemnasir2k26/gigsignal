// Offscreen document — converts CSV string to blob URL (MV3 sw can't do this).
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target !== 'offscreen') return;
  if (msg.type === 'CSV_TO_BLOB_URL') {
    try {
      const bom = '﻿';
      const blob = new Blob([bom + (msg.csv || '')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      sendResponse({ ok: true, url });
    } catch (e) {
      sendResponse({ ok: false, error: e && e.message });
    }
    return true;
  }
  if (msg.type === 'REVOKE_BLOB_URL') {
    try { URL.revokeObjectURL(msg.url); } catch (e) {}
    sendResponse({ ok: true });
    return true;
  }
});
