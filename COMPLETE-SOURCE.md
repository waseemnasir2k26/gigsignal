# Fiverr Scraper — COMPLETE SOURCE BUNDLE

Single-file dump of the entire Chrome MV3 extension. Every source file verbatim. Share this with any AI — it has the full code + the HANDOFF.md architecture doc.

Read `HANDOFF.md` (also in this folder) first for the architecture overview, then the source below.

---


## `manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Fiverr SERP + Detail Scraper v4.1",
  "version": "4.1.0",
  "description": "Single-CSV mode: accumulates all rows, drops one _ALL.csv + _SUMMARY.csv at end + crash-safe checkpoint every 20 kw.",
  "permissions": ["downloads", "clipboardWrite", "storage", "alarms", "scripting", "tabs", "offscreen"],
  "host_permissions": ["https://www.fiverr.com/*"],
  "background": {
    "service_worker": "background.js"
  },
  "content_scripts": [
    {
      "matches": ["https://www.fiverr.com/*"],
      "js": ["inject-main.js"],
      "run_at": "document_start",
      "world": "MAIN",
      "all_frames": false
    },
    {
      "matches": ["https://www.fiverr.com/search/gigs*", "https://www.fiverr.com/categories/*"],
      "js": ["content.js"],
      "css": ["panel.css"],
      "run_at": "document_idle"
    },
    {
      "matches": ["https://www.fiverr.com/*"],
      "exclude_matches": [
        "https://www.fiverr.com/search/*",
        "https://www.fiverr.com/categories/*",
        "https://www.fiverr.com/inbox/*",
        "https://www.fiverr.com/users/*",
        "https://www.fiverr.com/orders/*",
        "https://www.fiverr.com/login*",
        "https://www.fiverr.com/signup*",
        "https://www.fiverr.com/support*",
        "https://www.fiverr.com/help*",
        "https://www.fiverr.com/pro*",
        "https://www.fiverr.com/business*"
      ],
      "js": ["detail.js"],
      "css": ["panel.css"],
      "run_at": "document_idle"
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["keywords.json", "offscreen.html"],
      "matches": ["https://www.fiverr.com/*"]
    }
  ]
}
```


## `keywords.json`

```json
{
  "version": "2026-05-27-wave3-2pillar",
  "pages_per_keyword": 2,
  "notes": "Wave 3 sweep — 2-pillar SkynetLabs strategy. Pillar 1 = AI Automation Infra (Claude Code/MCP/RAG/Outbound/AEO whitespace). Pillar 2 = Premium AI Web Build (vibe-code adjacencies, portals, dashboards). Zero overlap with 24 active gigs. Goal: rank blue-ocean (low top_rated+pro count) to pick 6-8 new gig slots replacing dead niche-website gigs.",
  "keywords": [
    "aeo",
    "answer engine optimization",
    "ai citation audit",
    "ai brand monitoring",
    "llms.txt",
    "llms txt setup",
    "ai visibility audit",
    "generative engine optimization",
    "ai search optimization",
    "perplexity seo",
    "claude code",
    "claude code setup",
    "claude code training",
    "claude code agent",
    "claude code consultant",
    "anthropic api integration",
    "claude sonnet api",
    "mcp server development",
    "mcp server custom",
    "claude agent sdk",
    "langgraph agent",
    "multi agent system",
    "ai agent observability",
    "langfuse setup",
    "agentic workflow",
    "rag system custom",
    "rag pipeline",
    "vector database setup",
    "chatbot trained on documents",
    "retool dashboard custom",
    "internal tool ai",
    "clay ai workflow",
    "clay enrichment",
    "apollo ai automation",
    "ai sdr custom",
    "outbound ai system",
    "vibe code react app",
    "vibe code saas",
    "ai webapp custom",
    "ai portal custom",
    "ai dashboard custom",
    "nextjs ai website",
    "ai member portal",
    "ai client portal"
  ]
}
```


## `inject-main.js`

```javascript
// Runs in MAIN world at document_start — masks bot fingerprints before any page script runs.
(function () {
  try {
    if (navigator.webdriver) {
      Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
    } else {
      Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
    }
  } catch (e) {}

  try {
    if (!navigator.languages || navigator.languages.length === 0) {
      Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'], configurable: true });
    }
  } catch (e) {}

  try {
    if (navigator.plugins && navigator.plugins.length === 0) {
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: '' },
          { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: '' }
        ],
        configurable: true
      });
    }
  } catch (e) {}

  try {
    if (window.chrome && !window.chrome.runtime) {
      window.chrome.runtime = {};
    }
  } catch (e) {}
})();
```


## `offscreen.html`

```html
<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"></head>
  <body>
    <script src="offscreen.js"></script>
  </body>
</html>
```


## `offscreen.js`

```javascript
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
```


## `panel.css`

```css
#fvr-scraper-panel {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 2147483647;
  background: #0e1a3a;
  color: #efe9da;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 13px;
  padding: 14px 16px;
  border-radius: 10px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  width: 340px;
  border: 1px solid #c9a14a;
  user-select: none;
}
#fvr-scraper-panel strong { color: #c9a14a; font-size: 14px; letter-spacing: 0.3px; }
#fvr-scraper-panel hr.fvr-hr { border: 0; border-top: 1px solid rgba(201,161,74,0.25); margin: 10px 0; }
#fvr-scraper-panel .fvr-row {
  display: flex; gap: 6px; align-items: center; justify-content: space-between;
  margin-bottom: 8px; flex-wrap: wrap;
}
#fvr-scraper-panel .fvr-header { cursor: move; }
#fvr-scraper-panel button {
  background: #c9a14a; color: #0e1a3a; border: none;
  padding: 6px 10px; border-radius: 5px; cursor: pointer;
  font-weight: 600; font-size: 12px; flex: 1; min-width: 60px;
}
#fvr-scraper-panel button:disabled { background: #4a4a4a; color: #888; cursor: not-allowed; }
#fvr-scraper-panel button:hover:not(:disabled) { background: #d9b15a; }
#fvr-scraper-panel #fvr-close {
  flex: 0; background: transparent; color: #efe9da; font-size: 18px; padding: 0 6px;
}
#fvr-scraper-panel input[type=number] {
  background: #050a1f; color: #efe9da; border: 1px solid #c9a14a;
  border-radius: 4px; padding: 3px 6px; font-size: 12px;
}
#fvr-scraper-panel label { color: #cfc8b8; }
#fvr-scraper-panel .fvr-meta {
  font-size: 11px; color: #cfc8b8;
  padding: 6px 0;
  border-top: 1px solid rgba(201,161,74,0.18);
  border-bottom: 1px solid rgba(201,161,74,0.18);
  margin-bottom: 8px;
  word-break: break-word;
}
#fvr-scraper-panel details { margin-top: 8px; }
#fvr-scraper-panel summary { cursor: pointer; font-size: 11px; color: #c9a14a; }
#fvr-scraper-panel pre {
  max-height: 240px; overflow: auto; background: #050a1f;
  padding: 8px; border-radius: 5px; font-size: 10px; margin-top: 6px;
  white-space: pre-wrap; word-break: break-all;
}
```


## `background.js`

```javascript
// Background service worker — queue, downloads, watchdog, keepalive, auto-merge.

const STATE_KEY = 'fvr_state';
const NEXT_ALARM = 'FVR_NEXT';
const WATCHDOG_ALARM = 'FVR_WATCHDOG';
const KEEPALIVE_ALARM = 'FVR_KEEPALIVE';
const OFFSCREEN_URL = 'offscreen.html';

const DEFAULT_STATE = {
  active: false,
  paused: false,
  queue: [],              // [{keyword, page}]
  done: [],
  failed: [],
  retries: {},            // keyword -> count
  current: null,          // {keyword, page}
  currentKwRows: [],      // accumulating rows across pages of same keyword
  tabId: null,
  startedAt: null,
  delayMin: 22,
  delayMax: 48,
  scrollSteps: 8,
  scrollPauseMin: 700,
  scrollPauseMax: 1400,
  pagesPerKw: 1,
  maxRetries: 2,
  watchdogMs: 60000,
  allRows: [],
  lastError: null,
  // Detail mode (Phase 2)
  detailActive: false,
  detailPaused: false,
  detailQueue: [],        // [{url, label?}]
  detailDone: [],
  detailFailed: [],
  detailRetries: {},
  detailCurrent: null,    // {url}
  detailRows: [],
  detailTabId: null,
  detailDelayMin: 35,
  detailDelayMax: 75
};

async function getState() {
  const { [STATE_KEY]: s } = await chrome.storage.local.get(STATE_KEY);
  return { ...DEFAULT_STATE, ...(s || {}) };
}

async function setState(patch) {
  const s = await getState();
  const next = { ...s, ...patch };
  // Cap arrays to avoid unbounded growth
  if (next.done.length > 500) next.done = next.done.slice(-500);
  if (next.failed.length > 500) next.failed = next.failed.slice(-500);
  if (next.allRows.length > 50000) next.allRows = next.allRows.slice(-50000);
  await chrome.storage.local.set({ [STATE_KEY]: next });
  return next;
}

function rand(a, b) { return a + Math.random() * (b - a); }

function csvEscape(v) {
  const s = v == null ? '' : String(v).replace(/"/g, '""');
  return /[",\n\r]/.test(s) ? `"${s}"` : s;
}

function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\n');
}

function slugify(s) {
  return (s || 'unknown').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}${pad(d.getMinutes())}`
  };
}

// ---------------- Offscreen doc ----------------
let creatingOffscreen = null;
async function ensureOffscreen() {
  const has = await chrome.offscreen.hasDocument?.();
  if (has) return;
  if (creatingOffscreen) { await creatingOffscreen; return; }
  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['BLOBS'],
    justification: 'Convert CSV string to blob URL for downloads.'
  });
  try { await creatingOffscreen; } finally { creatingOffscreen = null; }
}

async function csvToBlobUrl(csv) {
  await ensureOffscreen();
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ target: 'offscreen', type: 'CSV_TO_BLOB_URL', csv }, (resp) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
      if (!resp || !resp.ok) return reject(new Error(resp?.error || 'blob-url-failed'));
      resolve(resp.url);
    });
  });
}

async function revokeBlobUrl(url) {
  try {
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'REVOKE_BLOB_URL', url });
  } catch (e) {}
}

// ---------------- Download ----------------
async function downloadCSV(filename, rows, conflictAction = 'uniquify') {
  const csv = toCSV(rows);
  if (!csv) return null;
  const url = await csvToBlobUrl(csv);
  return new Promise((resolve) => {
    chrome.downloads.download(
      { url, filename, conflictAction, saveAs: false },
      (id) => {
        // revoke blob URL after a delay (download must finish reading it first)
        setTimeout(() => revokeBlobUrl(url), 30000);
        resolve(id);
      }
    );
  });
}

// ---------------- URL builder ----------------
function buildFiverrUrl(keyword, page) {
  const q = encodeURIComponent(keyword);
  const p = page && page > 1 ? `&page=${page}` : '';
  return `https://www.fiverr.com/search/gigs?query=${q}&locale=en-US&currency=USD&source=auto-scraper${p}`;
}

// ---------------- Queue ----------------
function expandQueue(keywords, pagesPerKw) {
  const out = [];
  for (const kw of keywords) {
    for (let p = 1; p <= Math.max(1, pagesPerKw); p++) {
      out.push({ keyword: kw, page: p });
    }
  }
  return out;
}

async function flushCurrentKwRows() {
  const s = await getState();
  if (!s.currentKwRows || s.currentKwRows.length === 0) return;
  const kw = s.currentKwRows[0].keyword;
  // v3.1: no per-kw CSV dump. Accumulate into allRows only; final _ALL.csv at end.
  const done = [...s.done, { keyword: kw, count: s.currentKwRows.length, savedAt: Date.now() }];
  const allRows = [...s.allRows, ...s.currentKwRows];
  await setState({ done, allRows, currentKwRows: [] });
  // Checkpoint every 20 keywords (crash safety) — overwrites prior checkpoint.
  if (done.length > 0 && done.length % 20 === 0) {
    const { date } = stamp();
    await downloadCSV(`fiverr-scrape/${date}/_ALL-CHECKPOINT.csv`, allRows, 'overwrite');
  }
}

async function finalizeRun() {
  await flushCurrentKwRows();
  const s = await getState();
  if (s.allRows.length === 0) {
    await setState({ active: false, current: null });
    notifyDone();
    return;
  }
  const { date, time } = stamp();
  await downloadCSV(`fiverr-scrape/${date}/_ALL-${time}.csv`, s.allRows);
  // build summary
  const byKw = {};
  for (const r of s.allRows) {
    const k = r.keyword || 'unknown';
    if (!byKw[k]) byKw[k] = { keyword: k, gig_count: 0, prices: [], levels: {}, top_rated: 0, level_2: 0, level_1: 0, new_seller: 0, pro: 0, promoted: 0, top_seller: '', top_seller_url: '', top_seller_reviews: 0 };
    const bucket = byKw[k];
    bucket.gig_count++;
    const p = parseFloat(r.price_usd);
    if (!isNaN(p)) bucket.prices.push(p);
    const lvl = (r.level || '').toLowerCase();
    if (lvl.includes('top rated')) bucket.top_rated++;
    if (lvl.includes('level 2')) bucket.level_2++;
    else if (lvl.includes('level 1')) bucket.level_1++;
    if (lvl.includes('new')) bucket.new_seller++;
    if (lvl.includes('pro')) bucket.pro++;
    if (r.is_promoted == 1 || r.is_promoted === '1') bucket.promoted++;
    const rev = parseInt(String(r.reviews).replace(/[^\d]/g, ''), 10) || 0;
    if (rev > bucket.top_seller_reviews) {
      bucket.top_seller_reviews = rev;
      bucket.top_seller = r.seller_name || r.seller_handle || '';
      bucket.top_seller_url = r.gig_url || '';
    }
  }
  const summary = Object.values(byKw).map((b) => {
    const prices = b.prices.sort((a, b) => a - b);
    const avg = prices.length ? Math.round(prices.reduce((a, c) => a + c, 0) / prices.length) : '';
    const med = prices.length ? prices[Math.floor(prices.length / 2)] : '';
    const min = prices.length ? prices[0] : '';
    const max = prices.length ? prices[prices.length - 1] : '';
    const organic = b.gig_count - b.promoted;
    return {
      keyword: b.keyword,
      gig_count: b.gig_count,
      organic_count: organic,
      promoted_count: b.promoted,
      avg_price_usd: avg,
      median_price_usd: med,
      min_price_usd: min,
      max_price_usd: max,
      top_rated_count: b.top_rated,
      pro_count: b.pro,
      level_2_count: b.level_2,
      level_1_count: b.level_1,
      new_seller_count: b.new_seller,
      top_seller: b.top_seller,
      top_seller_reviews: b.top_seller_reviews,
      top_seller_url: b.top_seller_url
    };
  }).sort((a, b) => (a.top_rated_count + a.pro_count) - (b.top_rated_count + b.pro_count));
  await downloadCSV(`fiverr-scrape/${date}/_SUMMARY-${time}.csv`, summary);
  await setState({ active: false, current: null });
  notifyDone();
}

async function notifyDone() {
  const s = await getState();
  chrome.alarms.clear(NEXT_ALARM);
  chrome.alarms.clear(WATCHDOG_ALARM);
  chrome.alarms.clear(KEEPALIVE_ALARM);
  if (s.tabId != null) {
    try {
      chrome.tabs.sendMessage(s.tabId, { type: 'FVR_DONE', summary: { done: s.done, failed: s.failed, total_rows: s.allRows.length } });
    } catch (e) {}
  }
}

async function navigateToNext() {
  const s = await getState();
  if (!s.active || s.paused) return;
  if (s.queue.length === 0) {
    await finalizeRun();
    return;
  }
  const next = s.queue[0];
  const rest = s.queue.slice(1);

  // If keyword changed, flush previous kw rows first
  if (s.current && s.current.keyword !== next.keyword) {
    await flushCurrentKwRows();
  }

  await setState({ queue: rest, current: next });
  if (s.tabId == null) {
    await setState({ active: false, lastError: 'no-tab' });
    return;
  }
  try {
    await chrome.tabs.update(s.tabId, { url: buildFiverrUrl(next.keyword, next.page) });
    armWatchdog();
  } catch (e) {
    await setState({ active: false, lastError: 'tab-update-failed: ' + (e && e.message) });
  }
}

function scheduleNext(delaySec) {
  const when = Date.now() + Math.round(delaySec * 1000);
  chrome.alarms.create(NEXT_ALARM, { when });
}

function armWatchdog() {
  chrome.alarms.create(WATCHDOG_ALARM, { delayInMinutes: 1.0 }); // ~60s
}

function armKeepalive() {
  chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.5 }); // 30s heartbeat
}

async function handleWatchdog() {
  const s = await getState();
  if (!s.active || s.paused || !s.current) return;
  // Current page didn't report back in time — retry or fail
  const key = s.current.keyword + '|p' + s.current.page;
  const retries = { ...(s.retries || {}) };
  const n = (retries[key] || 0) + 1;
  retries[key] = n;
  if (n <= s.maxRetries) {
    // requeue at front w/ longer delay
    const queue = [s.current, ...s.queue];
    await setState({ retries, queue, current: null });
    scheduleNext(rand(s.delayMin * 1.5, s.delayMax * 1.8));
  } else {
    const failed = [...s.failed, { keyword: s.current.keyword, page: s.current.page, reason: 'watchdog-timeout' }];
    await setState({ retries, failed, current: null });
    scheduleNext(rand(s.delayMin, s.delayMax));
  }
}

// ---------------- Detail mode (Phase 2) ----------------
const DETAIL_NEXT_ALARM = 'FVR_DETAIL_NEXT';
const DETAIL_WATCHDOG_ALARM = 'FVR_DETAIL_WATCHDOG';

async function navigateToNextDetail() {
  const s = await getState();
  if (!s.detailActive || s.detailPaused) return;
  if (s.detailQueue.length === 0) {
    await finalizeDetailRun();
    return;
  }
  const next = s.detailQueue[0];
  const rest = s.detailQueue.slice(1);
  await setState({ detailQueue: rest, detailCurrent: next });
  if (s.detailTabId == null) {
    await setState({ detailActive: false, lastError: 'no-detail-tab' });
    return;
  }
  try {
    await chrome.tabs.update(s.detailTabId, { url: next.url });
    chrome.alarms.create(DETAIL_WATCHDOG_ALARM, { delayInMinutes: 1.5 }); // 90s watchdog (detail pages can be slower)
  } catch (e) {
    await setState({ detailActive: false, lastError: 'detail-tab-update-failed: ' + (e && e.message) });
  }
}

function scheduleNextDetail(delaySec) {
  chrome.alarms.create(DETAIL_NEXT_ALARM, { when: Date.now() + Math.round(delaySec * 1000) });
}

async function handleDetailWatchdog() {
  const s = await getState();
  if (!s.detailActive || s.detailPaused || !s.detailCurrent) return;
  const key = s.detailCurrent.url;
  const retries = { ...(s.detailRetries || {}) };
  const n = (retries[key] || 0) + 1;
  retries[key] = n;
  if (n <= s.maxRetries) {
    const queue = [s.detailCurrent, ...s.detailQueue];
    await setState({ detailRetries: retries, detailQueue: queue, detailCurrent: null });
    scheduleNextDetail(rand(s.detailDelayMin * 1.5, s.detailDelayMax * 1.8));
  } else {
    const failed = [...s.detailFailed, { url: s.detailCurrent.url, reason: 'detail-watchdog-timeout' }];
    await setState({ detailRetries: retries, detailFailed: failed, detailCurrent: null });
    scheduleNextDetail(rand(s.detailDelayMin, s.detailDelayMax));
  }
}

async function finalizeDetailRun() {
  const s = await getState();
  if (s.detailRows.length > 0) {
    const { date, time } = stamp();
    await downloadCSV(`fiverr-scrape/${date}/_DETAIL-${time}.csv`, s.detailRows);
  }
  await setState({ detailActive: false, detailPaused: false, detailCurrent: null });
  chrome.alarms.clear(DETAIL_NEXT_ALARM);
  chrome.alarms.clear(DETAIL_WATCHDOG_ALARM);
  chrome.alarms.clear(KEEPALIVE_ALARM);
  if (s.detailTabId != null) {
    try {
      chrome.tabs.sendMessage(s.detailTabId, { type: 'FVR_DETAIL_DONE', summary: { done: s.detailDone.length, failed: s.detailFailed.length, total_rows: s.detailRows.length } });
    } catch (e) {}
  }
}

// ---------------- Tab close detection ----------------
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const s = await getState();
  if (s.active && s.tabId === tabId) {
    await setState({ active: false, paused: true, lastError: 'scraper-tab-closed' });
    chrome.alarms.clear(NEXT_ALARM);
    chrome.alarms.clear(WATCHDOG_ALARM);
    chrome.alarms.clear(KEEPALIVE_ALARM);
  }
  if (s.detailActive && s.detailTabId === tabId) {
    await setState({ detailActive: false, detailPaused: true, lastError: 'detail-tab-closed' });
    chrome.alarms.clear(DETAIL_NEXT_ALARM);
    chrome.alarms.clear(DETAIL_WATCHDOG_ALARM);
    chrome.alarms.clear(KEEPALIVE_ALARM);
  }
});

// ---------------- Alarms ----------------
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === NEXT_ALARM) {
    await navigateToNext();
  } else if (alarm.name === WATCHDOG_ALARM) {
    await handleWatchdog();
  } else if (alarm.name === DETAIL_NEXT_ALARM) {
    await navigateToNextDetail();
  } else if (alarm.name === DETAIL_WATCHDOG_ALARM) {
    await handleDetailWatchdog();
  } else if (alarm.name === KEEPALIVE_ALARM) {
    const s = await getState();
    if (!s.active && !s.detailActive) chrome.alarms.clear(KEEPALIVE_ALARM);
  }
});

// ---------------- Message router ----------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.target === 'offscreen') return; // ignore — handled by offscreen doc
  (async () => {
    try {
      if (msg.type === 'FVR_START') {
        const keywords = msg.keywords || [];
        const pagesPerKw = Math.max(1, msg.pagesPerKw || 1);
        const tabId = sender.tab ? sender.tab.id : msg.tabId;
        const queue = expandQueue(keywords, pagesPerKw);
        await setState({
          active: true,
          paused: false,
          queue: queue.slice(1),
          current: queue[0] || null,
          currentKwRows: [],
          done: [],
          failed: [],
          retries: {},
          allRows: [],
          tabId,
          startedAt: Date.now(),
          delayMin: msg.delayMin || DEFAULT_STATE.delayMin,
          delayMax: msg.delayMax || DEFAULT_STATE.delayMax,
          pagesPerKw,
          lastError: null
        });
        armKeepalive();
        if (queue[0]) {
          await chrome.tabs.update(tabId, { url: buildFiverrUrl(queue[0].keyword, queue[0].page) });
          armWatchdog();
        }
        sendResponse({ ok: true, total: queue.length });
        return;
      }

      if (msg.type === 'FVR_PAUSE') {
        await setState({ paused: true });
        chrome.alarms.clear(NEXT_ALARM);
        chrome.alarms.clear(WATCHDOG_ALARM);
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === 'FVR_RESUME') {
        const s = await setState({ paused: false, active: true });
        armKeepalive();
        if (s.queue.length > 0 || s.current) {
          scheduleNext(rand(s.delayMin, s.delayMax));
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === 'FVR_STOP') {
        await flushCurrentKwRows();
        await setState({ active: false, paused: false, queue: [], current: null });
        chrome.alarms.clear(NEXT_ALARM);
        chrome.alarms.clear(WATCHDOG_ALARM);
        chrome.alarms.clear(KEEPALIVE_ALARM);
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === 'FVR_PAGE_RESULT') {
        chrome.alarms.clear(WATCHDOG_ALARM);
        const s = await getState();
        const kw = msg.keyword || (s.current && s.current.keyword);
        const page = msg.page || (s.current && s.current.page) || 1;
        const rows = (msg.rows || []).map((r) => ({ ...r, keyword: kw, page }));
        if (rows.length > 0) {
          const accum = [...(s.currentKwRows || []), ...rows];
          await setState({ currentKwRows: accum });
        } else {
          const failed = [...s.failed, { keyword: kw, page, reason: msg.reason || 'no-rows' }];
          await setState({ failed });
        }
        if (s.active && !s.paused) {
          const nextS = await getState();
          if (nextS.queue.length > 0) {
            scheduleNext(rand(nextS.delayMin, nextS.delayMax));
          } else {
            await finalizeRun();
          }
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === 'FVR_BLOCKED') {
        const s = await getState();
        if (s.detailActive) {
          const detailFailed = [...s.detailFailed, { url: s.detailCurrent && s.detailCurrent.url, reason: msg.reason || 'blocked' }];
          await setState({ detailPaused: true, detailFailed, lastError: msg.reason || 'blocked' });
          chrome.alarms.clear(DETAIL_NEXT_ALARM);
          chrome.alarms.clear(DETAIL_WATCHDOG_ALARM);
        } else {
          const failed = [...s.failed, { keyword: s.current && s.current.keyword, page: s.current && s.current.page, reason: msg.reason || 'blocked' }];
          await setState({ paused: true, failed, lastError: msg.reason || 'blocked' });
          chrome.alarms.clear(NEXT_ALARM);
          chrome.alarms.clear(WATCHDOG_ALARM);
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg.type === 'FVR_GET_STATE') {
        sendResponse(await getState());
        return;
      }

      // -------- DETAIL MODE handlers --------
      if (msg.type === 'FVR_DETAIL_START') {
        const urls = (msg.urls || []).filter(Boolean);
        if (urls.length === 0) { sendResponse({ ok: false, error: 'no-urls' }); return; }
        const tabId = sender.tab ? sender.tab.id : msg.tabId;
        const queue = urls.map((url) => ({ url }));
        await setState({
          detailActive: true,
          detailPaused: false,
          detailQueue: queue.slice(1),
          detailCurrent: queue[0] || null,
          detailDone: [],
          detailFailed: [],
          detailRetries: {},
          detailRows: [],
          detailTabId: tabId,
          detailDelayMin: msg.delayMin || 35,
          detailDelayMax: msg.delayMax || 75,
          lastError: null
        });
        armKeepalive();
        if (queue[0]) {
          await chrome.tabs.update(tabId, { url: queue[0].url });
          chrome.alarms.create(DETAIL_WATCHDOG_ALARM, { delayInMinutes: 1.5 });
        }
        sendResponse({ ok: true, total: queue.length });
        return;
      }

      if (msg.type === 'FVR_DETAIL_PAUSE') {
        await setState({ detailPaused: true });
        chrome.alarms.clear(DETAIL_NEXT_ALARM);
        chrome.alarms.clear(DETAIL_WATCHDOG_ALARM);
        sendResponse({ ok: true }); return;
      }
      if (msg.type === 'FVR_DETAIL_RESUME') {
        const s = await setState({ detailPaused: false, detailActive: true });
        armKeepalive();
        if (s.detailQueue.length > 0 || s.detailCurrent) {
          scheduleNextDetail(rand(s.detailDelayMin, s.detailDelayMax));
        }
        sendResponse({ ok: true }); return;
      }
      if (msg.type === 'FVR_DETAIL_STOP') {
        await finalizeDetailRun();
        sendResponse({ ok: true }); return;
      }

      if (msg.type === 'FVR_DETAIL_RESULT') {
        chrome.alarms.clear(DETAIL_WATCHDOG_ALARM);
        const s = await getState();
        if (msg.row) {
          const detailRows = [...s.detailRows, msg.row];
          const detailDone = [...s.detailDone, { url: msg.url, savedAt: Date.now() }];
          await setState({ detailRows, detailDone });
        } else {
          const detailFailed = [...s.detailFailed, { url: msg.url, reason: msg.reason || 'no-row' }];
          await setState({ detailFailed });
        }
        if (s.detailActive && !s.detailPaused) {
          const nextS = await getState();
          if (nextS.detailQueue.length > 0) {
            scheduleNextDetail(rand(nextS.detailDelayMin, nextS.detailDelayMax));
          } else {
            await finalizeDetailRun();
          }
        }
        sendResponse({ ok: true }); return;
      }
    } catch (e) {
      sendResponse({ ok: false, error: e && e.message });
    }
  })();
  return true;
});
```


## `content.js`

```javascript
// Content script — Fiverr SERP scraper + floating UI + auto-queue handler.
(function () {
  if (window.__fiverrScraperLoaded) return;
  window.__fiverrScraperLoaded = true;

  // ---------------- Helpers ----------------
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

  function getKeyword() {
    const url = new URL(location.href);
    return url.searchParams.get('query') || url.pathname.split('/').pop() || 'unknown';
  }
  function getPage() {
    const url = new URL(location.href);
    const p = parseInt(url.searchParams.get('page') || '1', 10);
    return isNaN(p) ? 1 : p;
  }

  // ---------------- Bot-wall detection ----------------
  function isBlocked() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('just a moment') || t.includes('attention required') || t.includes('checking your browser') || t.includes('press & hold') || t.includes('access denied') || t.includes('too many requests')) return true;
    if (document.querySelector('#cf-challenge-stage, iframe[src*="challenges.cloudflare.com"], [data-translate="checking_browser"], iframe[src*="perimeterx"], #px-captcha, .px-block')) return true;
    const body = (document.body && document.body.innerText) || '';
    if (/please verify you are human|verify you are not a robot|press.*hold.*confirm/i.test(body.slice(0, 500))) return true;
    return false;
  }
  function blockedReason() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('press & hold')) return 'blocked-perimeterx';
    if (document.querySelector('iframe[src*="challenges.cloudflare.com"], #cf-challenge-stage')) return 'blocked-cloudflare';
    if (document.querySelector('#px-captcha, iframe[src*="perimeterx"]')) return 'blocked-perimeterx';
    if (t.includes('too many requests')) return 'blocked-rate-limit';
    return 'blocked-unknown';
  }

  // ---------------- Scraper ----------------
  function attr(el, sel, a) {
    const n = el && el.querySelector(sel);
    return n ? n.getAttribute(a) || '' : '';
  }
  function parsePrice(s) {
    if (!s) return '';
    const m = s.replace(/,/g, '').match(/[\d.]+/);
    return m ? m[0] : '';
  }

  function detectCards() {
    // 1. Try stable selectors first
    const candidates = [
      '[data-gig-id]',
      'article[role="article"]',
      '.gig-wrapper',
      '.gig-card-layout',
      'div[class*="GigCardLayout"]',
      'div[class*="basic-gig-card"]',
      'div[class*="BasicGigCard"]'
    ];
    let cards = [];
    for (const sel of candidates) {
      const found = document.querySelectorAll(sel);
      if (found.length > cards.length) cards = Array.from(found);
    }
    if (cards.length >= 3) return cards;

    // 2. Semantic walk — Fiverr obfuscates class names (fn33511gt etc)
    // Real gig URLs: /{seller}/{gig-slug} (NOT /gigs/). Filter to those + walk to card container.
    const skipPrefixes = ['users', 'gigs', 'categories', 'support', 'help', 'inbox', 'orders', 'login', 'signup', 'pro', 'business', 'enterprise', 'logo-maker', 'search'];
    function isGigAnchor(a) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') && !href.includes('fiverr.com/')) return false;
      let path;
      try { path = new URL(href, location.origin).pathname; } catch (e) { return false; }
      const segs = path.split('/').filter(Boolean);
      if (segs.length < 2) return false;
      if (skipPrefixes.includes(segs[0].toLowerCase())) return false;
      const slug = segs[1];
      return slug && (slug.length >= 12 || slug.includes('-'));
    }
    const anchors = Array.from(document.querySelectorAll('a[href]')).filter(isGigAnchor);
    const seen = new Set();
    const found = [];

    const priceRx = /(From\s+)?(US\s*\$|\$|€|£)\s*[\d,]+/i;
    const ratingRx = /[0-9]\.[0-9]\s*\([\d.,k]+\)/i;

    function isCardLike(el) {
      if (!el || el === document.body || el === document.documentElement) return false;
      if (el.querySelector && el.querySelector('img') == null) return false;
      const txt = (el.innerText || '');
      if (txt.length < 20 || txt.length > 1500) return false;
      const hasPrice = priceRx.test(txt);
      const hasSeller = !!el.querySelector('a[href*="/"][href*="users" i], img[alt][src*="profile" i], img[alt][src*="avatar" i]') || /Level\s*[12]|Top Rated|Pro|New Seller/i.test(txt);
      const hasRating = ratingRx.test(txt);
      return hasPrice && (hasSeller || hasRating);
    }

    for (const a of anchors) {
      // Skip header/footer/nav
      if (a.closest('header, footer, nav')) continue;

      let node = a;
      let card = null;
      for (let i = 0; i < 10; i++) {
        node = node.parentElement;
        if (!node) break;
        if (isCardLike(node)) {
          // prefer the SMALLEST card-like ancestor (more precise boundary)
          card = node;
          // climb one more level only if next parent has same img count = still same card
          const next = node.parentElement;
          if (next && next.querySelectorAll('img').length === node.querySelectorAll('img').length && next.innerText.length < node.innerText.length * 1.5) {
            // same card, don't expand
          }
          break;
        }
      }
      if (card && !seen.has(card)) {
        // dedupe: if card is ancestor or descendant of already-seen, skip
        let dup = false;
        for (const s of seen) {
          if (s.contains(card) || card.contains(s)) { dup = true; break; }
        }
        if (!dup) {
          seen.add(card);
          found.push(card);
        }
      }
    }

    return found;
  }

  function detectLevel(card) {
    let level = '';
    const patterns = /^(Top Rated Plus|Top Rated Seller|Top Rated|Level 2|Level 1|Pro Verified|Pro|Seller Plus|New Seller)$/i;
    card.querySelectorAll('span, div, p').forEach((n) => {
      if (level) return;
      const t = n.innerText && n.innerText.trim();
      if (!t || t.length > 25) return;
      if (patterns.test(t)) level = t;
    });
    return level;
  }

  function detectPrice(card) {
    // Prefer dedicated price elements
    const priceSelectors = ['[class*="price" i]', '[data-qa*="price" i]', '.starting-at-price', 'span[class*="Price"]'];
    for (const sel of priceSelectors) {
      const n = card.querySelector(sel);
      if (n) {
        const t = (n.innerText || '').trim();
        if (/(US\s*\$|\$|€|£)\s*[\d,]+/i.test(t)) return { raw: t, val: parsePrice(t) };
      }
    }
    // Fallback regex scan
    let priceText = '';
    card.querySelectorAll('span, p').forEach((n) => {
      if (priceText) return;
      const t = n.innerText && n.innerText.trim();
      if (!t || t.length > 40) return;
      if (/^(From\s+)?(US\s*\$|\$|€|£)\s*[\d,]+/i.test(t)) priceText = t;
    });
    return { raw: priceText, val: parsePrice(priceText) };
  }

  function isPromoted(card) {
    if (card.getAttribute('data-impression-type') === 'paid') return true;
    if (card.querySelector('[data-impression-type="paid"]')) return true;
    if (card.querySelector('[class*="promoted" i], [class*="Promoted" i], [class*="ad-badge" i]')) return true;
    const t = (card.innerText || '').toLowerCase();
    if (/^\s*(promoted|ad|sponsored)\s/m.test(t) || /\bpromoted\b/.test(t.slice(0, 60))) return true;
    return false;
  }

  function detectDeliveryDays(card) {
    const t = card.innerText || '';
    const m = t.match(/(\d+)\s*(day|days)\s+delivery/i);
    return m ? m[1] : '';
  }

  function extractTitle(card) {
    // Title preference order: h3, h2, longest /gigs/ anchor text, longest text node
    const h = card.querySelector('h3, h2');
    if (h && h.innerText.trim().length > 8) return h.innerText.trim().split('\n')[0].slice(0, 240);

    let best = '';
    card.querySelectorAll('a[href*="/gigs/"]').forEach((a) => {
      const t = (a.innerText || '').trim().split('\n')[0];
      if (t.length > best.length && t.length < 240) best = t;
    });
    if (best.length >= 8) return best;

    // Find element matching "I will ..." pattern
    const txt = card.innerText || '';
    const m = txt.match(/I will [^\n]{8,200}/i);
    if (m) return m[0].trim().slice(0, 240);
    return best.slice(0, 240);
  }

  function extractGigUrl(card) {
    // Fiverr gig URLs = `/{seller-handle}/{gig-slug}` (2 path segments, no /gigs/ prefix).
    // Filter out category/help/users/etc paths.
    const skipPrefixes = ['users', 'gigs', 'categories', 'support', 'help', 'inbox', 'orders', 'login', 'signup', 'pro', 'business', 'enterprise', 'logo-maker', 'search'];
    const anchors = card.querySelectorAll('a[href]');
    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') && !href.startsWith('http')) continue;
      let path;
      try { path = new URL(href, location.origin).pathname; } catch (e) { continue; }
      // Need exactly /seller/gig-slug (2 segments, no trailing path)
      const segs = path.split('/').filter(Boolean);
      if (segs.length < 2) continue;
      if (skipPrefixes.includes(segs[0].toLowerCase())) continue;
      // gig slugs are kebab-case w/ many hyphens — require slug has at least one hyphen OR length > 12
      const slug = segs[1];
      if (!slug || (slug.length < 12 && !slug.includes('-'))) continue;
      return new URL(href, location.origin).href.split('?')[0]; // strip query for dedup stability
    }
    return '';
  }

  function extractSeller(card) {
    // Try /users/ link first
    let link = card.querySelector('a[href*="/users/"]');
    let handle = '', name = '';
    if (link) {
      const href = link.getAttribute('href') || '';
      handle = href.split('/').filter(Boolean).pop();
      name = (link.innerText || '').trim();
    }
    // If no /users/ link, look for short anchor near avatar img
    if (!name) {
      const avatars = card.querySelectorAll('img');
      for (const img of avatars) {
        const w = img.width || parseInt(img.getAttribute('width') || '0', 10);
        if (w > 0 && w <= 64) {
          // likely avatar — check parent for nearby seller text
          const sib = img.closest('a, div');
          if (sib) {
            const txt = (sib.innerText || '').trim().split('\n')[0];
            if (txt.length > 1 && txt.length < 40 && !/\$/.test(txt)) {
              name = txt;
              break;
            }
          }
        }
      }
    }
    // Fallback: text node before "Ad" or before "Level" marker
    if (!name) {
      const txt = card.innerText || '';
      const m = txt.match(/^([A-Za-z][A-Za-z0-9_.\-]{2,30})\s+(Ad\s+)?(Level|Top Rated|Pro|New Seller|◆)/m);
      if (m) name = m[1].trim();
    }
    return { name, handle };
  }

  function extractPriceFromText(txt) {
    if (!txt) return { raw: '', val: '' };
    const m = txt.match(/(From\s+)?(US\s*\$|\$|€|£)\s*([\d,]+)/i);
    if (!m) return { raw: '', val: '' };
    return { raw: m[0].trim(), val: m[3].replace(/,/g, '') };
  }

  function scan(keyword, page) {
    const cards = detectCards();
    const rows = [];
    cards.forEach((card, i) => {
      const title = extractTitle(card);
      const gigUrl = extractGigUrl(card);
      const { name: sellerName, handle: sellerHandle } = extractSeller(card);
      const level = detectLevel(card);

      // Price — first try dedicated selector, fall back to container text regex
      let priceRaw = '', priceVal = '';
      const dp = detectPrice(card);
      if (dp.val) { priceRaw = dp.raw; priceVal = dp.val; }
      else {
        const pf = extractPriceFromText(card.innerText || '');
        priceRaw = pf.raw; priceVal = pf.val;
      }

      let rating = '', reviews = '';
      const txt = card.innerText || '';
      const ratingMatch = txt.match(/([0-9]\.[0-9])\s*\(([0-9.,k]+)\)/i);
      if (ratingMatch) { rating = ratingMatch[1]; reviews = ratingMatch[2]; }

      const img = attr(card, 'img', 'src') || attr(card, 'img', 'data-src');
      const promoted = isPromoted(card) || /\bAd\b/.test(txt.slice(0, 200)) ? 1 : 0;
      const isPro = /\bpro\b/i.test(level) ? 1 : 0;
      const deliveryDays = detectDeliveryDays(card);

      if (!title || title.length < 5) return;
      if (!priceVal && !gigUrl) return;

      rows.push({
        rank: i + 1,
        keyword,
        page,
        title,
        seller_name: sellerName,
        seller_handle: sellerHandle,
        level,
        is_pro: isPro,
        is_promoted: promoted,
        rating,
        reviews,
        price_usd: priceVal,
        price_raw: priceRaw,
        delivery_days: deliveryDays,
        gig_url: gigUrl,
        image: img,
        scraped_at: new Date().toISOString()
      });
    });

    // Dedupe — primary key gig_url, fallback composite (image+title+seller+price)
    const seenUrl = new Set();
    const seenComposite = new Set();
    const deduped = rows.filter((r) => {
      if (r.gig_url) {
        if (seenUrl.has(r.gig_url)) return false;
        seenUrl.add(r.gig_url);
      }
      const key = `${r.image || ''}|${r.title || ''}|${r.seller_name || ''}|${r.price_usd || ''}`;
      if (seenComposite.has(key)) return false;
      seenComposite.add(key);
      return true;
    });
    // Re-rank after dedup
    deduped.forEach((r, idx) => { r.rank = idx + 1; });
    return deduped;
  }

  // ---------------- Human-like scroll (randomized w/ backtrack) ----------------
  async function humanScroll(steps = 8, pauseMin = 700, pauseMax = 1400) {
    const docH = () => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    const realSteps = randInt(Math.max(6, steps - 2), steps + 2);
    const backtrackAt = randInt(2, realSteps - 2);
    const longPauseAt = randInt(2, realSteps - 1);
    let prevH = 0;
    for (let i = 1; i <= realSteps; i++) {
      const target = (docH() / realSteps) * i + rand(-40, 40);
      window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      await sleep(rand(pauseMin, pauseMax));
      if (i === backtrackAt) {
        // small backtrack
        window.scrollBy({ top: -rand(80, 220), behavior: 'smooth' });
        await sleep(rand(400, 900));
      }
      if (i === longPauseAt) {
        await sleep(rand(2200, 4800)); // "reading" pause
      }
      // mouse-move sim
      try {
        const ev = new MouseEvent('mousemove', {
          bubbles: true,
          clientX: randInt(50, window.innerWidth - 50),
          clientY: randInt(50, window.innerHeight - 50)
        });
        document.dispatchEvent(ev);
      } catch (e) {}
      const h = docH();
      if (h === prevH && i > 3) break;
      prevH = h;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    await sleep(400);
  }

  // ---------------- Floating panel ----------------
  const panel = document.createElement('div');
  panel.id = 'fvr-scraper-panel';
  panel.innerHTML = `
    <div class="fvr-row fvr-header" id="fvr-header">
      <strong>Fiverr Scraper v4.0.0</strong>
      <button id="fvr-close" title="Hide">×</button>
    </div>
    <div class="fvr-meta" id="fvr-meta">Ready.</div>
    <div class="fvr-row">
      <button id="fvr-scan">Scan now</button>
      <button id="fvr-csv" disabled>Copy CSV</button>
      <button id="fvr-dl" disabled>Download CSV</button>
    </div>
    <hr class="fvr-hr"/>
    <div class="fvr-row"><strong style="font-size:12px">Auto-Queue</strong></div>
    <div class="fvr-meta" id="fvr-q-meta">Idle.</div>
    <div class="fvr-row">
      <label style="font-size:11px;flex:1">Delay sec min/max</label>
      <input id="fvr-dmin" type="number" value="22" min="5" max="120" style="width:48px"/>
      <input id="fvr-dmax" type="number" value="48" min="5" max="180" style="width:48px"/>
    </div>
    <div class="fvr-row">
      <label style="font-size:11px;flex:1">Pages per keyword</label>
      <input id="fvr-pages" type="number" value="1" min="1" max="10" style="width:48px"/>
    </div>
    <div class="fvr-row">
      <button id="fvr-load-kw">Load keywords</button>
      <button id="fvr-start">Start</button>
    </div>
    <div class="fvr-row">
      <button id="fvr-pause">Pause</button>
      <button id="fvr-resume">Resume</button>
      <button id="fvr-stop">Stop</button>
    </div>
    <details class="fvr-preview">
      <summary>Progress</summary>
      <pre id="fvr-prev"></pre>
    </details>
    <hr class="fvr-hr"/>
    <div class="fvr-row"><strong style="font-size:12px">Phase 2 — Detail Scrape</strong></div>
    <div class="fvr-meta" id="fvr-d-meta">Idle.</div>
    <div class="fvr-row">
      <label style="font-size:11px;flex:1">Delay sec min/max</label>
      <input id="fvr-d-dmin" type="number" value="35" min="10" max="180" style="width:48px"/>
      <input id="fvr-d-dmax" type="number" value="75" min="10" max="300" style="width:48px"/>
    </div>
    <div class="fvr-row">
      <button id="fvr-d-load-last">Load URLs from last SERP</button>
    </div>
    <textarea id="fvr-d-urls" placeholder="Paste gig URLs, one per line (or click Load URLs above)" style="width:100%;height:80px;background:#050a1f;color:#efe9da;border:1px solid #c9a14a;border-radius:4px;padding:4px;font-size:11px;font-family:monospace"></textarea>
    <div class="fvr-row">
      <button id="fvr-d-start">Start Detail</button>
      <button id="fvr-d-pause">Pause</button>
      <button id="fvr-d-resume">Resume</button>
      <button id="fvr-d-stop">Stop</button>
    </div>
  `;
  document.body.appendChild(panel);

  // Drag panel by header
  (function makeDraggable() {
    const header = document.getElementById('fvr-header');
    let dragging = false, sx = 0, sy = 0, px = 0, py = 0;
    header.style.cursor = 'move';
    header.addEventListener('mousedown', (e) => {
      if (e.target.id === 'fvr-close') return;
      dragging = true;
      const r = panel.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; px = r.left; py = r.top;
      panel.style.right = 'auto'; panel.style.bottom = 'auto';
      panel.style.left = px + 'px'; panel.style.top = py + 'px';
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      panel.style.left = (px + e.clientX - sx) + 'px';
      panel.style.top = (py + e.clientY - sy) + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });
  })();

  let lastData = [];
  let lastKeyword = '';

  function setMeta(s) { const el = document.getElementById('fvr-meta'); if (el) el.textContent = s; }
  function setQMeta(s) { const el = document.getElementById('fvr-q-meta'); if (el) el.textContent = s; }
  function setPrev(o) { const el = document.getElementById('fvr-prev'); if (el) el.textContent = typeof o === 'string' ? o : JSON.stringify(o, null, 2); }

  function csvEscape(v) {
    const s = v == null ? '' : String(v).replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  }
  function toCSV(rows) {
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    return [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\n');
  }
  async function copy(s) {
    try { await navigator.clipboard.writeText(s); } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = s; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
  }

  // ---------------- Manual buttons ----------------
  document.getElementById('fvr-close').onclick = () => panel.style.display = 'none';

  document.getElementById('fvr-scan').onclick = async () => {
    if (isBlocked()) { setMeta('BLOCKED — ' + blockedReason() + '. Solve, then retry.'); return; }
    setMeta('Scrolling to load all cards...');
    await humanScroll(8, 700, 1400);
    lastKeyword = getKeyword();
    const cards1 = detectCards();
    lastData = scan(lastKeyword, getPage());
    console.log('[FVR] scan1:', { keyword: lastKeyword, cards: cards1.length, rows: lastData.length });
    if (lastData.length === 0) {
      await sleep(rand(1500, 2500));
      const cards2 = detectCards();
      lastData = scan(lastKeyword, getPage());
      console.log('[FVR] scan2:', { keyword: lastKeyword, cards: cards2.length, rows: lastData.length });
    }
    const ok = lastData.length > 0;
    document.getElementById('fvr-csv').disabled = !ok;
    document.getElementById('fvr-dl').disabled = !ok;
    setMeta(`"${lastKeyword}" — ${lastData.length} gigs.`);
    setPrev(lastData.slice(0, 3));
  };

  document.getElementById('fvr-csv').onclick = async () => {
    await copy(toCSV(lastData));
    setMeta(`Copied ${lastData.length} rows.`);
  };

  document.getElementById('fvr-dl').onclick = () => {
    const slug = lastKeyword.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const stamp = new Date().toISOString().slice(0, 10);
    const bom = '﻿';
    const blob = new Blob([bom + toCSV(lastData)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `fiverr-${slug}-${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMeta('Downloaded.');
  };

  // ---------------- Auto-queue ----------------
  let loadedKeywords = [];
  let loadedPagesPerKw = 1;

  document.getElementById('fvr-load-kw').onclick = async () => {
    try {
      const url = chrome.runtime.getURL('keywords.json');
      const res = await fetch(url);
      const data = await res.json();
      loadedKeywords = data.keywords || [];
      loadedPagesPerKw = data.pages_per_keyword || 1;
      const pagesInput = document.getElementById('fvr-pages');
      if (pagesInput && data.pages_per_keyword) pagesInput.value = String(data.pages_per_keyword);
      setQMeta(`Loaded ${loadedKeywords.length} keywords (v${data.version}). Click Start.`);
      setPrev(loadedKeywords);
    } catch (e) {
      setQMeta('Failed to load keywords.json: ' + e.message);
    }
  };

  document.getElementById('fvr-start').onclick = async () => {
    if (!loadedKeywords.length) { setQMeta('Click "Load keywords" first.'); return; }
    const dmin = parseInt(document.getElementById('fvr-dmin').value, 10) || 22;
    const dmax = parseInt(document.getElementById('fvr-dmax').value, 10) || 48;
    const pages = parseInt(document.getElementById('fvr-pages').value, 10) || loadedPagesPerKw || 1;
    const res = await chrome.runtime.sendMessage({
      type: 'FVR_START',
      keywords: loadedKeywords,
      delayMin: dmin,
      delayMax: dmax,
      pagesPerKw: pages
    });
    setQMeta(`Auto-run started. ${loadedKeywords.length} kw × ${pages} page(s) = ${res?.total || '?'} tasks.`);
  };

  document.getElementById('fvr-pause').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'FVR_PAUSE' });
    setQMeta('Paused.');
  };
  document.getElementById('fvr-resume').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'FVR_RESUME' });
    setQMeta('Resumed.');
  };
  document.getElementById('fvr-stop').onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'FVR_STOP' });
    setQMeta('Stopped.');
  };

  // ---------------- Auto-run handler on page load ----------------
  async function autoRun() {
    let state;
    try {
      state = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' });
    } catch (e) {
      setQMeta('SW message failed: ' + e.message);
      return;
    }
    if (!state || !state.active || state.paused) {
      if (state) setQMeta(`Idle. Done: ${state.done?.length || 0}, Failed: ${state.failed?.length || 0}, Queue: ${state.queue?.length || 0}.`);
      return;
    }
    const expected = state.current && state.current.keyword;
    const expectedPage = state.current && state.current.page;
    const here = getKeyword();
    const herePage = getPage();
    if (!expected || expected !== here || expectedPage !== herePage) {
      setQMeta(`Wrong page. Expected "${expected}" p${expectedPage}, got "${here}" p${herePage}. Skipping.`);
      return;
    }

    // Wait for SPA hydration (2s) then check block status
    await sleep(rand(1800, 2600));
    if (isBlocked()) {
      const reason = blockedReason();
      setQMeta(`BLOCKED on "${expected}" p${expectedPage} (${reason}). Solve → Resume.`);
      await chrome.runtime.sendMessage({ type: 'FVR_BLOCKED', reason });
      return;
    }

    setQMeta(`AUTO: scrolling "${expected}" p${expectedPage}...`);
    await humanScroll(state.scrollSteps || 8, state.scrollPauseMin || 700, state.scrollPauseMax || 1400);
    let rows = scan(expected, expectedPage);
    if (rows.length === 0) {
      // retry once after extra settle
      setQMeta(`AUTO: 0 rows on "${expected}" p${expectedPage}, retrying after settle...`);
      await sleep(rand(2500, 4500));
      await humanScroll(4, 600, 1100);
      rows = scan(expected, expectedPage);
    }
    setQMeta(`AUTO: "${expected}" p${expectedPage} → ${rows.length} gigs. Saving...`);
    await chrome.runtime.sendMessage({ type: 'FVR_PAGE_RESULT', keyword: expected, page: expectedPage, rows });
    const post = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' });
    setQMeta(`Done "${expected}" p${expectedPage}. Queue: ${post.queue.length}. Next in ${post.delayMin}-${post.delayMax}s.`);
    setPrev({ done: post.done.length, failed: post.failed.length, queue_left: post.queue.length, next: post.queue[0], total_rows: post.allRows.length });
  }

  // Storage-driven status refresh (event-driven, not polling)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.fvr_state) return;
    const s = changes.fvr_state.newValue;
    if (s && s.active) {
      const cur = s.current ? `${s.current.keyword} p${s.current.page}` : '(waiting)';
      const q = s.queue?.length || 0;
      const d = s.done?.length || 0;
      const f = s.failed?.length || 0;
      const r = s.allRows?.length || 0;
      setQMeta(`RUNNING — ${cur} — done:${d} failed:${f} queue:${q} rows:${r}`);
    }
  });

  // Listen for completion
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'FVR_DONE') {
      setQMeta(`✓ ALL DONE. Done: ${msg.summary.done.length}. Failed: ${msg.summary.failed.length}. Rows: ${msg.summary.total_rows}.`);
      setPrev(msg.summary);
    }
  });

  // ---------------- Detail Scrape UI ----------------
  function setDMeta(s) { const el = document.getElementById('fvr-d-meta'); if (el) el.textContent = s; }

  document.getElementById('fvr-d-load-last').onclick = async () => {
    const state = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' });
    const urls = (state.allRows || []).map((r) => r.gig_url).filter(Boolean);
    const unique = Array.from(new Set(urls));
    document.getElementById('fvr-d-urls').value = unique.join('\n');
    setDMeta(`Loaded ${unique.length} unique gig URLs from last SERP run.`);
  };

  document.getElementById('fvr-d-start').onclick = async () => {
    const raw = document.getElementById('fvr-d-urls').value;
    const urls = raw.split('\n').map((s) => s.trim()).filter((s) => s.startsWith('http'));
    if (urls.length === 0) { setDMeta('No URLs. Paste or load first.'); return; }
    const dmin = parseInt(document.getElementById('fvr-d-dmin').value, 10) || 35;
    const dmax = parseInt(document.getElementById('fvr-d-dmax').value, 10) || 75;
    const eta = Math.round(urls.length * ((dmin + dmax) / 2 + 8) / 60);
    if (!confirm(`Deep-scrape ${urls.length} gigs. ETA ~${eta} min. Continue?`)) return;
    const res = await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_START', urls, delayMin: dmin, delayMax: dmax });
    setDMeta(`Detail run started. ${urls.length} URLs queued.`);
  };
  document.getElementById('fvr-d-pause').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_PAUSE' }); setDMeta('Paused.'); };
  document.getElementById('fvr-d-resume').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_RESUME' }); setDMeta('Resumed.'); };
  document.getElementById('fvr-d-stop').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_STOP' }); setDMeta('Stopped (CSV saved).'); };

  // Storage-driven detail status
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.fvr_state) return;
    const s = changes.fvr_state.newValue;
    if (s && s.detailActive) {
      const cur = s.detailCurrent ? s.detailCurrent.url.slice(-60) : '(waiting)';
      const q = s.detailQueue?.length || 0;
      const d = s.detailDone?.length || 0;
      const f = s.detailFailed?.length || 0;
      const r = s.detailRows?.length || 0;
      setDMeta(`DETAIL — ...${cur} — done:${d} failed:${f} queue:${q} rows:${r}`);
    }
  });

  // Kick off auto-run after extra hydration delay (was 600ms, bump to 2000ms)
  setTimeout(autoRun, 2000);
})();
```


## `detail.js`

```javascript
// Content script — Fiverr gig DETAIL page scraper.
// Runs on /{seller}/{gig-slug} pages. Skips obvious non-gig paths via manifest exclude_matches.
(function () {
  if (window.__fiverrDetailLoaded) return;
  window.__fiverrDetailLoaded = true;

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

  // Confirm this is actually a gig detail page (not seller profile or other)
  function isGigDetailPage() {
    const path = location.pathname.split('/').filter(Boolean);
    if (path.length !== 2) return false;
    const slug = path[1];
    if (!slug.includes('-') && slug.length < 12) return false;
    // Must have an H1 and a price-like text
    if (!document.querySelector('h1')) return false;
    const body = document.body && document.body.innerText || '';
    if (!/(US\s*\$|\$|€|£)\s*\d/.test(body)) return false;
    return true;
  }

  function isBlocked() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('just a moment') || t.includes('attention required') || t.includes('press & hold') || t.includes('access denied') || t.includes('too many requests')) return true;
    if (document.querySelector('#cf-challenge-stage, iframe[src*="challenges.cloudflare.com"], iframe[src*="perimeterx"], #px-captcha')) return true;
    return false;
  }
  function blockedReason() {
    const t = (document.title || '').toLowerCase();
    if (t.includes('press & hold')) return 'blocked-perimeterx';
    if (document.querySelector('iframe[src*="challenges.cloudflare.com"]')) return 'blocked-cloudflare';
    if (document.querySelector('#px-captcha')) return 'blocked-perimeterx';
    if (t.includes('too many requests')) return 'blocked-rate-limit';
    return 'blocked-unknown';
  }

  function txtAll() { return (document.body && document.body.innerText) || ''; }

  // ---------------- Scraper ----------------
  function getGigId() {
    // Look for gig_id in meta, data-attrs, or URL hash
    const meta = document.querySelector('meta[name="gig-id"], meta[property*="gig:id"]');
    if (meta) return meta.getAttribute('content');
    const dataEl = document.querySelector('[data-gig-id]');
    if (dataEl) return dataEl.getAttribute('data-gig-id');
    const m = document.documentElement.innerHTML.match(/"gig(?:_)?[Ii]d"\s*:\s*"?(\d{6,})"?/);
    return m ? m[1] : '';
  }

  function getTitle() {
    const h1 = document.querySelector('h1');
    return h1 ? (h1.innerText || '').trim().slice(0, 300) : '';
  }

  function getSellerFromUrl() {
    const segs = location.pathname.split('/').filter(Boolean);
    return segs[0] || '';
  }

  function getSellerBlock() {
    // Section containing "About the seller" or "Meet" or seller card
    const headings = Array.from(document.querySelectorAll('h2, h3, h4'));
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('about the seller') || t.includes('about me') || t.startsWith('meet ')) {
        return h.closest('section, div[class*="seller" i], div') || h.parentElement;
      }
    }
    // Fallback: find element with "Member since" text
    const all = document.querySelectorAll('div, section');
    for (const el of all) {
      const t = (el.innerText || '');
      if (t.length > 60 && t.length < 2000 && /member since/i.test(t) && /from/i.test(t)) {
        return el;
      }
    }
    return null;
  }

  function extractSellerProfile() {
    const out = {
      seller_name: '',
      seller_level: '',
      seller_country: '',
      seller_languages: '',
      seller_response_time: '',
      seller_member_since: '',
      seller_last_delivery: '',
      seller_avg_rating: '',
      seller_total_reviews: ''
    };
    const block = getSellerBlock();
    const txt = block ? (block.innerText || '') : txtAll();

    // Name: h2/h3 inside block, or from URL slug
    if (block) {
      const nameEl = block.querySelector('h2, h3, h4, [class*="name" i] a, a[href^="/"]:not([href*="?"])');
      if (nameEl) out.seller_name = (nameEl.innerText || '').trim().split('\n')[0].slice(0, 80);
    }
    if (!out.seller_name) {
      const slug = getSellerFromUrl();
      out.seller_name = slug;
    }

    // Level
    const lvlMatch = txt.match(/(Top Rated Plus|Top Rated Seller|Top Rated|Level 2|Level 1|Pro Verified|Pro|Seller Plus|New Seller)/i);
    if (lvlMatch) out.seller_level = lvlMatch[1];

    // Country: "From X" or country emoji line
    const countryMatch = txt.match(/From\s+([A-Z][A-Za-z\s\.]{2,30})(?:\n|$)/);
    if (countryMatch) out.seller_country = countryMatch[1].trim();

    // Languages
    const langMatch = txt.match(/Languages?\s*[:\n]\s*([A-Za-z, ()]+?)(?:\n|Last|Avg|Member|Response)/i);
    if (langMatch) out.seller_languages = langMatch[1].trim().slice(0, 200);

    // Response time
    const respMatch = txt.match(/Avg\.?\s*response\s+time\s*[:\n]\s*([\w\s]+?)(?:\n|Last|Member)/i);
    if (respMatch) out.seller_response_time = respMatch[1].trim().slice(0, 60);

    // Member since
    const memMatch = txt.match(/Member since\s*[:\n]\s*([A-Za-z]{3,9}\s+\d{4})/i);
    if (memMatch) out.seller_member_since = memMatch[1];

    // Last delivery
    const lastMatch = txt.match(/Last delivery\s*[:\n]\s*([\w\s]+?)(?:\n|Avg|Response|Member)/i);
    if (lastMatch) out.seller_last_delivery = lastMatch[1].trim().slice(0, 60);

    // Seller rating (often near name)
    const sellerRating = txt.match(/^\s*([0-9]\.[0-9])\s*\(([0-9.,k]+)\)/m);
    if (sellerRating) {
      out.seller_avg_rating = sellerRating[1];
      out.seller_total_reviews = sellerRating[2];
    }

    return out;
  }

  function extractPackages() {
    // Fiverr shows 3 pricing tiers. Find by tab text "Basic" "Standard" "Premium"
    const out = {
      basic_name: '', basic_price_usd: '', basic_delivery_days: '', basic_revisions: '', basic_features: '',
      standard_name: '', standard_price_usd: '', standard_delivery_days: '', standard_revisions: '', standard_features: '',
      premium_name: '', premium_price_usd: '', premium_delivery_days: '', premium_revisions: '', premium_features: '',
      has_packages: 0
    };

    // Find package container — heading or button matching tier names
    const tierLabels = ['BASIC', 'STANDARD', 'PREMIUM'];
    const blocks = {};
    const allEls = document.querySelectorAll('button, h2, h3, h4, div, span');
    for (const el of allEls) {
      const t = (el.innerText || '').trim().toUpperCase().split('\n')[0];
      for (const tier of tierLabels) {
        if (t === tier || t.startsWith(tier + ' ')) {
          // climb to nearest container that has full tier panel
          let p = el;
          for (let i = 0; i < 8 && p; i++) {
            const txt = p.innerText || '';
            if (/(\$|€|£)\s*\d/.test(txt) && /(Day|Days)\s+Delivery/i.test(txt)) {
              if (!blocks[tier] || (p.innerText || '').length < (blocks[tier].innerText || '').length) {
                blocks[tier] = p;
              }
              break;
            }
            p = p.parentElement;
          }
        }
      }
    }

    function parseTier(el) {
      if (!el) return null;
      const txt = el.innerText || '';
      const out = {};
      const priceM = txt.match(/(US\s*\$|\$|€|£)\s*([\d,]+)/);
      if (priceM) out.price = priceM[2].replace(/,/g, '');
      const delM = txt.match(/(\d+)\s+(Day|Days)\s+Delivery/i);
      if (delM) out.delivery = delM[1];
      const revM = txt.match(/(\d+|Unlimited)\s+Revisions?/i);
      if (revM) out.revisions = revM[1];
      // Features = bullet text after delivery/revisions
      const lines = txt.split('\n').map((s) => s.trim()).filter(Boolean);
      const feats = lines.filter((l) => l.length > 3 && l.length < 120 && !/\$|delivery|revisions?|order now|continue|select/i.test(l));
      out.features = feats.slice(0, 15).join(' | ');
      return out;
    }

    const basic = parseTier(blocks.BASIC);
    const std = parseTier(blocks.STANDARD);
    const prem = parseTier(blocks.PREMIUM);
    if (basic) {
      out.basic_name = 'Basic'; out.basic_price_usd = basic.price || ''; out.basic_delivery_days = basic.delivery || ''; out.basic_revisions = basic.revisions || ''; out.basic_features = basic.features || '';
    }
    if (std) {
      out.standard_name = 'Standard'; out.standard_price_usd = std.price || ''; out.standard_delivery_days = std.delivery || ''; out.standard_revisions = std.revisions || ''; out.standard_features = std.features || '';
    }
    if (prem) {
      out.premium_name = 'Premium'; out.premium_price_usd = prem.price || ''; out.premium_delivery_days = prem.delivery || ''; out.premium_revisions = prem.revisions || ''; out.premium_features = prem.features || '';
    }
    out.has_packages = (basic || std || prem) ? 1 : 0;

    // Fallback: single-package gig — find "From $X" + delivery in main column
    if (!out.has_packages) {
      const body = txtAll();
      const pM = body.match(/(From\s+)?(US\s*\$|\$|€|£)\s*([\d,]+)/);
      const dM = body.match(/(\d+)\s+(Day|Days)\s+Delivery/i);
      const rM = body.match(/(\d+|Unlimited)\s+Revisions?/i);
      if (pM) out.basic_price_usd = pM[3].replace(/,/g, '');
      if (dM) out.basic_delivery_days = dM[1];
      if (rM) out.basic_revisions = rM[1];
    }

    return out;
  }

  function extractDescription() {
    // Look for heading "About this gig" or longest text block
    const headings = Array.from(document.querySelectorAll('h2, h3'));
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('about this gig') || t.includes('about the gig') || t === 'description') {
        const sib = h.nextElementSibling;
        if (sib) return (sib.innerText || '').trim().slice(0, 5000);
        const p = h.parentElement;
        if (p) {
          const idx = Array.from(p.children).indexOf(h);
          if (idx >= 0 && p.children[idx + 1]) return (p.children[idx + 1].innerText || '').trim().slice(0, 5000);
        }
      }
    }
    // Fallback: longest <p> or <div> with > 200 chars
    let best = '';
    document.querySelectorAll('p, div').forEach((el) => {
      const t = (el.innerText || '').trim();
      if (t.length > best.length && t.length > 200 && t.length < 8000 && el.children.length < 12) {
        best = t;
      }
    });
    return best.slice(0, 5000);
  }

  function extractFAQ() {
    const headings = Array.from(document.querySelectorAll('h2, h3, h4'));
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('faq') || t.includes('frequently asked')) {
        const block = h.parentElement || h.closest('section');
        if (block) {
          const txt = (block.innerText || '').trim();
          // strip the heading itself
          return txt.replace(/^.*?(FAQ|Frequently Asked Questions?)[:\n]?/i, '').slice(0, 3000);
        }
      }
    }
    return '';
  }

  function extractTags() {
    // Tags often appear as small chips with hrefs to /categories
    const tags = new Set();
    document.querySelectorAll('a[href*="/categories/"]').forEach((a) => {
      const t = (a.innerText || '').trim();
      if (t && t.length > 1 && t.length < 50) tags.add(t);
    });
    return Array.from(tags).slice(0, 30).join(', ');
  }

  function extractReviews() {
    const out = {
      rating: '',
      total_reviews: '',
      stars_5: '', stars_4: '', stars_3: '', stars_2: '', stars_1: '',
      recent_reviews: ''
    };
    const body = txtAll();
    // Top rating
    const mainRating = body.match(/(\d\.\d)\s*\(([0-9.,k]+)\)/);
    if (mainRating) {
      out.rating = mainRating[1];
      out.total_reviews = mainRating[2];
    }
    // Star breakdown — find "5 Stars" / "4 Stars" with number nearby
    const starM = body.match(/5 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?4 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?3 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?2 Stars?\s*\(?(\d[\d,]*)\)?[\s\S]{0,40}?1 Stars?\s*\(?(\d[\d,]*)\)?/i);
    if (starM) {
      out.stars_5 = starM[1]; out.stars_4 = starM[2]; out.stars_3 = starM[3]; out.stars_2 = starM[4]; out.stars_1 = starM[5];
    }

    // Recent reviews: find reviews block, grab first 3 review texts
    const headings = Array.from(document.querySelectorAll('h2, h3'));
    let reviewsBlock = null;
    for (const h of headings) {
      const t = (h.innerText || '').toLowerCase();
      if (t.includes('reviews') && !t.includes('seller')) {
        reviewsBlock = h.parentElement || h.closest('section');
        if (reviewsBlock) break;
      }
    }
    if (reviewsBlock) {
      const reviewTexts = [];
      // crude: find blocks containing date pattern + multi-word text
      const blocks = reviewsBlock.querySelectorAll('div, article, li');
      const seen = new Set();
      for (const b of blocks) {
        const t = (b.innerText || '').trim();
        if (t.length < 40 || t.length > 800) continue;
        if (seen.has(t)) continue;
        seen.add(t);
        if (/\b(month|months|year|years|week|weeks|day|days|hours?)\s+ago\b/i.test(t)) {
          reviewTexts.push(t.replace(/\s+/g, ' '));
          if (reviewTexts.length >= 3) break;
        }
      }
      out.recent_reviews = reviewTexts.join(' ||| ').slice(0, 3000);
    }
    return out;
  }

  function extractGallery() {
    const imgs = new Set();
    document.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
      if (!src) return;
      if (!/cloudinary|fiverr-res/.test(src)) return;
      if (/avatar|profile/i.test(src)) return;
      if (img.width && img.width < 80) return;
      imgs.add(src);
    });
    const videos = new Set();
    document.querySelectorAll('video, source').forEach((v) => {
      const src = v.getAttribute('src') || '';
      if (src) videos.add(src);
    });
    return {
      image_urls: Array.from(imgs).slice(0, 5).join(' | '),
      image_count: imgs.size,
      has_video: videos.size > 0 ? 1 : 0,
      video_url: Array.from(videos)[0] || ''
    };
  }

  function extractMeta() {
    const out = { category: '', subcategory: '' };
    // Breadcrumb structure
    const crumbs = Array.from(document.querySelectorAll('a[href*="/categories/"]')).map((a) => (a.innerText || '').trim()).filter(Boolean);
    if (crumbs.length >= 1) out.category = crumbs[0];
    if (crumbs.length >= 2) out.subcategory = crumbs[1];
    return out;
  }

  function extractEngagement() {
    const body = txtAll();
    const out = { queue_count: '', orders_in_last_30_days: '', positive_reviews_pct: '' };
    const qM = body.match(/(\d[\d,]*)\s+orders?\s+in\s+queue/i);
    if (qM) out.queue_count = qM[1].replace(/,/g, '');
    const lM = body.match(/(\d[\d,]*)\s+orders?\s+in\s+the\s+last\s+30/i);
    if (lM) out.orders_in_last_30_days = lM[1].replace(/,/g, '');
    return out;
  }

  function scrapeDetail() {
    const url = location.href.split('?')[0];
    const seller_handle = getSellerFromUrl();
    const title = getTitle();
    const gig_id = getGigId();
    const seller = extractSellerProfile();
    const pkgs = extractPackages();
    const description = extractDescription();
    const faq = extractFAQ();
    const tags = extractTags();
    const reviews = extractReviews();
    const gallery = extractGallery();
    const meta = extractMeta();
    const eng = extractEngagement();

    return {
      gig_url: url,
      gig_id,
      seller_handle,
      title,
      ...seller,
      ...pkgs,
      ...reviews,
      ...gallery,
      ...meta,
      ...eng,
      description: description.replace(/\s+/g, ' ').slice(0, 5000),
      faq: faq.replace(/\s+/g, ' ').slice(0, 3000),
      tags,
      scraped_at: new Date().toISOString()
    };
  }

  // ---------------- Scroll (lighter than SERP — detail page mostly above fold) ----------------
  async function gentleScroll() {
    const docH = () => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    const steps = randInt(5, 8);
    for (let i = 1; i <= steps; i++) {
      window.scrollTo({ top: (docH() / steps) * i + rand(-30, 30), behavior: 'smooth' });
      await sleep(rand(600, 1300));
      if (i === Math.floor(steps / 2)) await sleep(rand(1500, 3000)); // reading pause
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    await sleep(400);
  }

  // ---------------- Auto-run handler ----------------
  async function autoRun() {
    let state;
    try { state = await chrome.runtime.sendMessage({ type: 'FVR_GET_STATE' }); } catch (e) { return; }
    if (!state || !state.detailActive || state.detailPaused) return;

    const expected = state.detailCurrent && state.detailCurrent.url;
    if (!expected) return;
    const here = location.href.split('?')[0];
    const expClean = expected.split('?')[0];
    if (here !== expClean && !here.startsWith(expClean)) {
      console.log('[FVR-detail] URL mismatch', { expected: expClean, here });
      return;
    }

    await sleep(rand(2000, 3000));
    if (isBlocked()) {
      const reason = blockedReason();
      console.warn('[FVR-detail] blocked:', reason);
      await chrome.runtime.sendMessage({ type: 'FVR_BLOCKED', reason });
      return;
    }
    if (!isGigDetailPage()) {
      console.warn('[FVR-detail] not a gig page');
      await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_RESULT', url: expected, row: null, reason: 'not-gig-page' });
      return;
    }

    await gentleScroll();
    const row = scrapeDetail();
    console.log('[FVR-detail] scraped:', row.title);
    await chrome.runtime.sendMessage({ type: 'FVR_DETAIL_RESULT', url: expected, row });
  }

  // Expose for manual test from SERP panel
  window.__fiverrScrapeDetail = scrapeDetail;

  setTimeout(autoRun, 2200);
})();
```


## `README.md`

```markdown
# Fiverr SERP Scraper v3 — Auto Queue + Auto-Merge

Chrome MV3 extension. Loads premium-tier keyword bank, navigates Fiverr SERP keyword-by-keyword (multi-page optional) with human-like throttling, scrolls each page, saves per-keyword CSV + auto-merged `_ALL.csv` + `_SUMMARY.csv` to Downloads.

## What's new in v3 (2026-05-21)

**Critical fixes from v2 audit:**
- **Offscreen blob URL** — MV3-compliant CSV download (data: URL was blocked)
- **Watchdog** — 60s timeout per page, auto-retry up to 2x w/ longer delay, then fail
- **Keepalive heartbeat** — 30s alarm keeps service worker alive during long delays
- **Tab-close detection** — auto-pauses if user closes scraper tab
- **Bot fingerprint mask** — `navigator.webdriver`, plugins, languages spoofed in MAIN world
- **PerimeterX + rate-limit detection** — beyond Cloudflare-only check
- **Hydration settle** — bumped 600ms → 2000ms for Fiverr's React SPA
- **Retry-if-empty** — scan twice w/ extra settle if first scrape returns 0
- **Randomized scroll** — variable steps, mid-scroll backtrack, long reading pauses, mousemove sim
- **UTF-8 BOM** — Excel opens €/£/non-ASCII cleanly
- **Locale + currency pin** — `&locale=en-US&currency=USD` for consistent data

**New features:**
- **Multi-page** — configurable 1-10 pages per keyword (3x sample size)
- **Auto-merge** — `_ALL-<HHMM>.csv` (every gig) + `_SUMMARY-<HHMM>.csv` (per-kw stats)
- **Sponsored detection** — `is_promoted` column flags ads
- **More columns** — `is_pro`, `delivery_days`, `page`
- **Storage-driven UI** — replaced 3s polling w/ event-driven updates
- **Draggable panel** — drag by header
- **Updated level badges** — adds Top Rated Plus, Seller Plus, Pro Verified

## Install

1. `chrome://extensions` → Developer mode ON
2. Load unpacked → pick `Desktop\GITHUB\fiverr-scraper-ext-2026-05-21\`
3. If reloading from v2: click reload icon on extension card → reload Fiverr tab

## Run auto-queue

1. Open `fiverr.com/search/gigs?query=test`
2. Panel bottom-right (drag to move)
3. **Load keywords** → confirms count
4. Tweak: delay min/max, pages per keyword
5. **Start** → walk away
6. CSVs land in `Downloads/fiverr-scrape/<DATE>/`
   - `<slug>-<HHMM>.csv` per keyword
   - `_ALL-<HHMM>.csv` merged
   - `_SUMMARY-<HHMM>.csv` per-kw stats

ETA: 63 keywords × 1 page × 35s avg = ~37 min hands-off.
63 keywords × 3 pages × 35s = ~110 min for 3x data.

## CSV columns

**Per-keyword + `_ALL.csv`:**
`rank, keyword, page, title, seller_name, seller_handle, level, is_pro, is_promoted, rating, reviews, price_usd, price_raw, delivery_days, gig_url, image, scraped_at`

**`_SUMMARY.csv`:**
`keyword, gig_count, organic_count, promoted_count, avg_price_usd, median_price_usd, min_price_usd, max_price_usd, top_rated_count, pro_count, level_2_count, level_1_count, new_seller_count, top_seller, top_seller_reviews, top_seller_url`

Sorted ascending by (top_rated + pro) — blue-ocean candidates float to top.

## Anti-bot stack

- Random 22-48s inter-keyword delay (configurable)
- 1.8-2.6s hydration settle after navigation
- Randomized scroll (6-10 steps, mid-scroll backtrack, 2.2-4.8s reading pause)
- Mousemove event sim
- `navigator.webdriver=false`, plugins+languages spoof
- Single tab reuse, no parallel
- Cloudflare + PerimeterX + rate-limit detection → auto-pause

If still blocked: panel shows reason. Solve manually → **Resume**.

## Pause / Resume / Stop

- **Pause** — finishes current scrape, halts queue
- **Resume** — continues from next queued
- **Stop** — flushes current keyword's accumulated rows → CSV, clears queue, then finalizes (won't build `_ALL.csv` mid-run unless queue exhausted naturally)

## Watchdog behavior

Every page load triggers 60s watchdog. If no result by then:
- Retry 1: requeue same kw/page w/ 1.5-1.8x delay
- Retry 2: same
- After 2 retries: mark failed, move on

## Troubleshooting

| Symptom | Fix |
|---|---|
| Panel doesn't appear | Reload tab; verify ext enabled |
| Scan returns 0 gigs | Wait 2-3s more; if persistent, paste SERP HTML — DOM rotated |
| Cloudflare/PerimeterX blocks | Solve manually → Resume. Bump delay 45-90s |
| CSVs not downloading | Check `chrome://settings/downloads` — disable "Ask where to save" |
| Auto-queue stops mid-way | sw slept past keepalive. Reload tab, Resume |
| `_ALL.csv` missing | Run must complete naturally (queue empty). Stop button skips merge |

## Files

- `manifest.json` — MV3 v3.0.0
- `background.js` — sw: queue, watchdog, keepalive, offscreen download, auto-merge
- `content.js` — SERP scraper + UI + auto-run handler
- `inject-main.js` — MAIN-world bot fingerprint mask (runs document_start)
- `offscreen.html` + `offscreen.js` — blob URL converter for CSV downloads
- `panel.css` — navy/gold styling
- `keywords.json` — 63 premium-tier candidates + pages_per_keyword config

## Edit keywords

Open `keywords.json`. Edit `keywords` array. Set `pages_per_keyword` (1-10) for sample depth. Reload at `chrome://extensions` → reload Fiverr tab → **Load keywords**.
```

