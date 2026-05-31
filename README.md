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
