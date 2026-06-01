// Background service worker — queue, downloads, watchdog, keepalive, auto-merge.

// Pure, unit-tested logic (CSV, scoring, summary aggregation) lives in lib.js.
importScripts('lib.js'); // provides: toCSV, csvEscape, scoreKeyword, buildSummary, parseGoogleSuggest, mergeTrending, applyDeltas, historySnapshot

const STATE_KEY = 'fvr_state';
const NEXT_ALARM = 'FVR_NEXT';
const WATCHDOG_ALARM = 'FVR_WATCHDOG';
const KEEPALIVE_ALARM = 'FVR_KEEPALIVE';
const OFFSCREEN_URL = 'offscreen.html';
const TREND_CACHE_KEY = 'gs_trending_cache'; // {normKw: relevance} from last run → diff for 📈 Rising
const KW_HISTORY_KEY = 'gs_kw_history';       // {keyword:{total_reviews,gig_count}} → demand-velocity diff

// Live trending source. Google Autocomplete works from the SW (host_permissions
// bypasses CORS, no key). Swap SUGGEST_URL/parse to Fiverr's own suggest endpoint
// once captured — mergeTrending() stays the same.
const SUGGEST_URL = (q) => `https://suggestqueries.google.com/complete/search?client=chrome&hl=en&gl=us&q=${encodeURIComponent(q)}`;
const DEFAULT_TREND_SEEDS = ['fiverr ', 'i will ', 'ai ', 'video '];

async function fetchLiveSuggestions(seed) {
  const seeds = seed ? [seed, seed + ' '] : DEFAULT_TREND_SEEDS;
  let live = [];
  for (const s of seeds) {
    try {
      const r = await fetch(SUGGEST_URL(s));
      if (r.ok) live = live.concat(parseGoogleSuggest(await r.json()));
    } catch (e) { /* offline / rate-limited → fall back to bundled only */ }
  }
  return live;
}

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
  // scored, best-first per-keyword summary (pure logic in lib.js → unit-tested)
  let summary = buildSummary(s.allRows);
  // demand-velocity: diff vs last run's snapshot, then persist this run's snapshot
  const { [KW_HISTORY_KEY]: hist } = await chrome.storage.local.get(KW_HISTORY_KEY);
  summary = applyDeltas(summary, hist || {});
  await chrome.storage.local.set({ [KW_HISTORY_KEY]: historySnapshot(summary) });
  await downloadCSV(`fiverr-scrape/${date}/_SUMMARY-${time}.csv`, summary);
  const topOpps = summary.slice(0, 15).map((r) => ({
    keyword: r.keyword,
    opportunity_score: r.opportunity_score,
    opportunity_label: r.opportunity_label,
    verdict: r.verdict,
    score_reasons: r.score_reasons,
    gig_count: r.gig_count,
    beatable_pct: r.beatable_pct,
    total_reviews: r.total_reviews,
    demand_label: r.demand_label,
    est_market_usd: r.est_market_usd,
    median_price_usd: r.median_price_usd,
    velocity: r.velocity,
    reviews_delta: r.reviews_delta,
  }));
  await setState({ active: false, current: null });
  notifyDone(topOpps);
}

async function notifyDone(opportunities) {
  const s = await getState();
  chrome.alarms.clear(NEXT_ALARM);
  chrome.alarms.clear(WATCHDOG_ALARM);
  chrome.alarms.clear(KEEPALIVE_ALARM);
  if (s.tabId != null) {
    try {
      chrome.tabs.sendMessage(s.tabId, {
        type: 'FVR_DONE',
        summary: { done: s.done, failed: s.failed, total_rows: s.allRows.length },
        opportunities: Array.isArray(opportunities) ? opportunities : [],
      });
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
        const s = await getState();
        // Stop the engine first so no queued alarm can fire mid-finalize.
        chrome.alarms.clear(NEXT_ALARM);
        chrome.alarms.clear(WATCHDOG_ALARM);
        // Drain the queue but keep `active` true so finalizeRun runs its merge once.
        await setState({ paused: false, queue: [], current: null });
        // Guard against double-finalize: only finalize if a run was actually live.
        // finalizeRun() flushes currentKwRows, builds _ALL/_SUMMARY (skipping empty),
        // sets active=false and calls notifyDone() (which clears KEEPALIVE).
        if (s.active) {
          await finalizeRun();
        } else {
          await setState({ active: false });
          chrome.alarms.clear(KEEPALIVE_ALARM);
        }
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

      if (msg.type === 'FVR_TRENDING') {
        // 1) bundled curated list (instant, offline-safe)
        let bundled = [];
        try {
          const res = await fetch(chrome.runtime.getURL('trending.json'));
          const data = await res.json();
          bundled = Array.isArray(data.items) ? data.items : [];
        } catch (e) { /* bundled missing → live only */ }
        // 2) live enrichment (Google Autocomplete; swap to Fiverr suggest later)
        const live = await fetchLiveSuggestions((msg.seed || '').trim());
        // 3) diff vs last run for 📈 Rising / 🆕 New, persist new cache
        const { [TREND_CACHE_KEY]: prev } = await chrome.storage.local.get(TREND_CACHE_KEY);
        const { list, cache } = mergeTrending(bundled, live, prev || {});
        if (Object.keys(cache).length) await chrome.storage.local.set({ [TREND_CACHE_KEY]: cache });
        sendResponse({ ok: true, items: list, live_count: live.length });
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
