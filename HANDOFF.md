# Fiverr SERP + Detail Scraper — Technical Handoff

**Purpose:** Chrome MV3 extension that automates Fiverr market research. Two phases:
1. **SERP scrape** — walks a keyword bank through Fiverr search-results pages one-by-one with human-like throttling, scrapes every gig card, writes a merged `_ALL.csv` + a per-keyword `_SUMMARY.csv` ranked by blue-ocean signal (low Top-Rated + Pro saturation = easier to rank).
2. **Detail scrape (Phase 2)** — takes the gig URLs from Phase 1, visits each gig page, and extracts deep data: 3-tier packages, full seller profile, description, FAQ, reviews + star breakdown, gallery, tags, order/queue engagement.

End goal it was built for: rank low-competition premium keywords → pick 6-8 new Fiverr gig slots to replace dead niche gigs.

- **Version:** 4.1.0 (manifest). Panel header still shows "v4.0.0" (cosmetic drift).
- **Location:** `C:\Users\info\OneDrive\Desktop\GITHUB\fiverr-scraper-ext-2026-05-21\`
- **Status:** Built + audited. Anti-bot stack and offscreen-download path implemented. First full hands-off run validation still advised (Fiverr DOM rotates).
- **Target site:** `https://www.fiverr.com/*` only.

---

## File map

| File | Lines | Role |
|---|---|---|
| `manifest.json` | 51 | MV3 config. 3 content scripts, MAIN-world inject, offscreen perms. |
| `background.js` | 587 | Service worker. Queue state machine, alarms (next/watchdog/keepalive), offscreen CSV→blob download, auto-merge + summary, both SERP and Detail modes. |
| `content.js` | 681 | Runs on SERP + category pages. Floating draggable panel UI, manual scan, auto-queue handler, the SERP card scraper, human-scroll, bot-wall detection. |
| `detail.js` | 447 | Runs on gig-detail pages. Deep gig scraper (packages, seller, reviews, description, FAQ, gallery, tags, engagement). |
| `inject-main.js` | 34 | MAIN world @ `document_start`. Masks `navigator.webdriver`, `languages`, `plugins`, `chrome.runtime`. |
| `offscreen.html` + `offscreen.js` | 7 + 20 | Offscreen doc that turns a CSV string into a blob URL (MV3 service workers can't call `URL.createObjectURL`). Prepends UTF-8 BOM for Excel. |
| `panel.css` | 53 | Navy `#0e1a3a` + gold `#c9a14a` floating panel, bottom-right, `z-index 2147483647`. |
| `keywords.json` | 51 | Keyword bank + `pages_per_keyword` + version tag. Currently 44 keywords (wave3 "2-pillar" set). |

---

## manifest.json — content-script wiring (the important part)

Three content scripts, scoped by URL:

1. `inject-main.js` — `matches: fiverr.com/*`, `run_at: document_start`, `world: MAIN`. Runs before page JS so the fingerprint mask takes effect first.
2. `content.js` + `panel.css` — `matches: fiverr.com/search/gigs*` and `/categories/*`, `run_at: document_idle`. The SERP scraper + UI.
3. `detail.js` + `panel.css` — `matches: fiverr.com/*` but `exclude_matches` strips `/search/*`, `/categories/*`, `/inbox/*`, `/users/*`, `/orders/*`, `/login*`, `/signup*`, `/support*`, `/help*`, `/pro*`, `/business*`. So detail.js only fires on `/{seller}/{gig-slug}` pages.

Permissions: `downloads, clipboardWrite, storage, alarms, scripting, tabs, offscreen`. Host: `https://www.fiverr.com/*`. `web_accessible_resources`: `keywords.json`, `offscreen.html`.

---

## Architecture — SERP auto-queue flow

State lives entirely in `chrome.storage.local` under key `fvr_state` (single object, see `DEFAULT_STATE` in background.js). The service worker is stateless between wakeups — it always re-reads storage.

```
User opens fiverr.com/search/gigs?query=test
  → content.js injects floating panel
  → "Load keywords" → fetch chrome.runtime.getURL('keywords.json')
  → "Start" → sendMessage FVR_START {keywords, delayMin, delayMax, pagesPerKw}

background.js FVR_START:
  → expandQueue() → [{keyword, page}, ...]   (pagesPerKw expands each kw into N tasks)
  → store queue, set current = task[0]
  → armKeepalive()   (30s periodic alarm keeps SW alive)
  → chrome.tabs.update(tabId, buildFiverrUrl(kw, page))
  → armWatchdog()    (60s timeout alarm)

Page navigates → content.js runs autoRun() on load:
  → FVR_GET_STATE — am I active? is THIS page the expected keyword+page?
  → if wrong page: bail (prevents scraping a manually-opened tab)
  → sleep 1.8–2.6s (React SPA hydration settle)
  → isBlocked()? → FVR_BLOCKED → SW pauses, user solves captcha → Resume
  → humanScroll()  (randomized 6–10 steps, mid-scroll backtrack, reading pause, mousemove sim)
  → scan(keyword, page) → rows[]
  → if 0 rows: extra settle + light scroll + scan again (retry-if-empty)
  → FVR_PAGE_RESULT {keyword, page, rows}

background.js FVR_PAGE_RESULT:
  → clear watchdog
  → append rows to currentKwRows (accumulates across pages of same keyword)
  → if queue not empty: scheduleNext(random delayMin–delayMax)  → NEXT alarm
  → else: finalizeRun()

NEXT alarm fires → navigateToNext():
  → if keyword changed since last task: flushCurrentKwRows() (push into allRows, checkpoint every 20 kw)
  → tabs.update to next URL → armWatchdog → loop

Queue empty → finalizeRun():
  → flush last kw
  → downloadCSV _ALL-<HHMM>.csv  (every gig row)
  → build per-keyword summary, sort ascending by (top_rated + pro)
  → downloadCSV _SUMMARY-<HHMM>.csv
  → FVR_DONE message to tab
```

**Watchdog** (`handleWatchdog`): if a page doesn't report back within ~60s, requeue at front of queue with 1.5–1.8× delay; after `maxRetries` (2) mark failed and move on.

**Keepalive:** 30s periodic alarm. MV3 service workers sleep after ~30s idle; the alarm wakes it during the long inter-keyword delays. Self-clears when neither SERP nor detail mode is active.

**Tab-close detection:** `chrome.tabs.onRemoved` — if the scraper tab is closed mid-run, set paused + clear alarms (no orphaned loop).

**Crash safety:** every 20 completed keywords, `flushCurrentKwRows` writes `_ALL-CHECKPOINT.csv` with `conflictAction: 'overwrite'`.

---

## Architecture — Detail scrape flow (Phase 2)

Mirror of the SERP flow with its own state fields (`detail*`) and alarms (`FVR_DETAIL_NEXT`, `FVR_DETAIL_WATCHDOG`, 90s watchdog because detail pages are slower). Longer default delay (35–75s) since detail hits are more suspicious than SERP browsing.

```
SERP run finishes → panel Phase 2 section:
  → "Load URLs from last SERP" → pulls gig_url from state.allRows, dedupes
  → (or paste URLs manually, one per line)
  → "Start Detail" → confirm(count + ETA) → FVR_DETAIL_START {urls, delayMin, delayMax}

Each URL: tab navigates → detail.js autoRun():
  → confirm detailActive + URL matches expected
  → sleep 2–3s
  → isBlocked()? → FVR_BLOCKED
  → isGigDetailPage()? (path is 2 segments + has h1 + has price) else report not-gig-page
  → gentleScroll()  (lighter than SERP)
  → scrapeDetail() → one fat row
  → FVR_DETAIL_RESULT {url, row}

Queue empty → finalizeDetailRun() → downloadCSV _DETAIL-<HHMM>.csv
```

---

## SERP scraper logic (content.js)

**Card detection (`detectCards`)** — two strategies, Fiverr obfuscates class names (e.g. `fn33511gt`):
1. Try stable selectors: `[data-gig-id]`, `article[role="article"]`, `.gig-wrapper`, `.gig-card-layout`, `div[class*="GigCardLayout"]`, `div[class*="basic-gig-card"]`, `div[class*="BasicGigCard"]`. Use the selector that returns the most. If ≥3 cards, done.
2. Fallback **semantic walk:** collect all `<a href>` that look like gig links (path = `/{seller}/{gig-slug}`, slug has a hyphen or len ≥ 12, first segment not in a skip-list like `users/gigs/categories/...`). For each anchor, climb up to 10 parents to find the smallest "card-like" ancestor (has an `<img>`, innerText 20–1500 chars, contains a price AND (a seller marker OR a rating)). Dedupe by ancestor/descendant containment.

**Per-card extraction:**
- `title` — h3/h2 → else longest `/gigs/` anchor text → else regex `I will ...`.
- `gig_url` — first anchor whose path is `/{seller}/{gig-slug}` (2 segments, slug heuristic), query stripped for dedup stability.
- `seller_name` / `seller_handle` — `/users/` link → else short text near a small (≤64px) avatar img → else regex before a Level/Ad marker.
- `level` — exact-match regex against `Top Rated Plus|Top Rated Seller|Top Rated|Level 2|Level 1|Pro Verified|Pro|Seller Plus|New Seller`.
- `price_usd` + `price_raw` — dedicated price selector first (`[class*="price"]`, `[data-qa*="price"]`, `.starting-at-price`), else regex `(From )?(US$|$|€|£)\s*[\d,]+`.
- `rating` + `reviews` — regex `([0-9]\.[0-9])\s*\(([0-9.,k]+)\)`.
- `is_promoted` — `data-impression-type="paid"`, promoted/ad-badge class, or "Ad"/"Promoted"/"Sponsored" text near the top.
- `is_pro` — level contains "pro".
- `delivery_days` — regex `(\d+)\s*days? delivery`.
- `image`, `scraped_at` (ISO).

Drop a row if title < 5 chars, or if it has neither a price nor a gig_url. **Dedup** by `gig_url`, fallback composite key `image|title|seller|price`. Re-rank after dedup.

**humanScroll** — randomized 6–10 steps to document height, 700–1400ms per step, one mid-scroll backtrack, one long 2.2–4.8s "reading" pause, dispatches synthetic `mousemove` events, stops early if page height stops growing, scrolls back to top at end.

**Bot-wall detection (`isBlocked`)** — title check (`just a moment`, `attention required`, `checking your browser`, `press & hold`, `access denied`, `too many requests`) + selectors (`#cf-challenge-stage`, Cloudflare/PerimeterX iframes, `#px-captcha`, `.px-block`) + body-text regex. `blockedReason()` classifies cloudflare / perimeterx / rate-limit / unknown.

---

## Detail scraper logic (detail.js)

`scrapeDetail()` composes one wide row from these extractors (all heuristic, heading-anchored + regex, resilient to obfuscated classes):

- **`extractSellerProfile`** — finds the "About the seller" / "Member since" block, pulls `seller_name, seller_level, seller_country, seller_languages, seller_response_time, seller_member_since, seller_last_delivery, seller_avg_rating, seller_total_reviews`.
- **`extractPackages`** — finds BASIC/STANDARD/PREMIUM tier panels (climbs from the tier label to the nearest container that has both a price and "X Days Delivery"). Per tier: `price_usd, delivery_days, revisions, features` (pipe-joined bullet text). Falls back to a single-package "From $X" parse. `has_packages` flag.
- **`extractDescription`** — "About this gig" sibling, else longest `<p>/<div>` > 200 chars. Capped 5000.
- **`extractFAQ`** — FAQ heading's block. Capped 3000.
- **`extractTags`** — `a[href*="/categories/"]` chip text.
- **`extractReviews`** — main `rating` + `total_reviews`, 5→1 star breakdown regex, up to 3 recent review texts (blocks containing "… ago"), joined by `|||`.
- **`extractGallery`** — cloudinary/fiverr-res image URLs (skip avatars, skip <80px), up to 5; video presence + first video URL.
- **`extractMeta`** — category/subcategory from category-link breadcrumbs.
- **`extractEngagement`** — `orders in queue`, `orders in the last 30 days` regex.
- Plus `gig_url, gig_id` (from meta / `data-gig-id` / HTML regex `"gigId":"\d{6,}"`), `seller_handle` (URL seg 0), `title` (h1), `scraped_at`.

---

## CSV outputs

All land in `Downloads/fiverr-scrape/<YYYY-MM-DD>/`. UTF-8 BOM (Excel-safe). Time-stamped `-<HHMM>`.

**`_ALL-<HHMM>.csv`** (one row per gig from SERP):
```
rank, keyword, page, title, seller_name, seller_handle, level, is_pro, is_promoted,
rating, reviews, price_usd, price_raw, delivery_days, gig_url, image, scraped_at
```

**`_SUMMARY-<HHMM>.csv`** (one row per keyword, sorted ascending by top_rated+pro = blue-ocean first):
```
keyword, gig_count, organic_count, promoted_count, avg_price_usd, median_price_usd,
min_price_usd, max_price_usd, top_rated_count, pro_count, level_2_count, level_1_count,
new_seller_count, top_seller, top_seller_reviews, top_seller_url
```

**`_ALL-CHECKPOINT.csv`** — overwritten every 20 keywords (crash recovery).

**`_DETAIL-<HHMM>.csv`** (one row per gig page, Phase 2):
```
gig_url, gig_id, seller_handle, title,
seller_name, seller_level, seller_country, seller_languages, seller_response_time,
seller_member_since, seller_last_delivery, seller_avg_rating, seller_total_reviews,
basic_name, basic_price_usd, basic_delivery_days, basic_revisions, basic_features,
standard_name, standard_price_usd, standard_delivery_days, standard_revisions, standard_features,
premium_name, premium_price_usd, premium_delivery_days, premium_revisions, premium_features,
has_packages,
rating, total_reviews, stars_5, stars_4, stars_3, stars_2, stars_1, recent_reviews,
image_urls, image_count, has_video, video_url,
category, subcategory,
queue_count, orders_in_last_30_days, positive_reviews_pct,
description, faq, tags, scraped_at
```

---

## Anti-bot stack (summary)

- Random 22–48s inter-keyword delay (SERP), 35–75s (detail) — configurable in panel.
- 1.8–2.6s hydration settle after each navigation.
- Randomized human scroll (variable steps, backtrack, reading pause, mousemove sim).
- Single tab reuse, never parallel — real Chrome UA, no spoof.
- MAIN-world fingerprint mask: `navigator.webdriver=false`, plugins + languages.
- Cloudflare + PerimeterX + rate-limit detection → auto-pause → manual solve → Resume.
- URL pinned `&locale=en-US&currency=USD` for consistent prices.

---

## How to run

1. `chrome://extensions` → Developer mode ON → **Load unpacked** → pick the folder.
2. Open `https://www.fiverr.com/search/gigs?query=test`.
3. Panel appears bottom-right (drag by header to move).
4. **Phase 1:** Load keywords → set delay + pages/kw → **Start** → walk away. CSVs land in `Downloads/fiverr-scrape/<date>/`.
5. **Phase 2 (optional):** after Phase 1, click **Load URLs from last SERP** → **Start Detail**.

ETA: 44 kw × 2 pages × ~35s ≈ 50 min Phase 1.

---

## Known issues / things to verify first run

- **Fiverr DOM rotates.** If "Scan now" returns 0 gigs on a manual test, the selectors are stale — paste the SERP HTML to a dev and patch `detectCards`. The semantic-walk fallback is designed to survive class-name churn, but card boundary heuristics can still drift.
- **Panel version label** says "v4.0.0" while manifest is 4.1.0 — cosmetic only.
- **MV3 SW sleep** — keepalive alarm mitigates, but if a run stalls mid-queue, reload the tab and hit Resume.
- **Downloads prompt** — disable "Ask where to save each file before downloading" in `chrome://settings/downloads`, or every CSV prompts.
- **Detail extractors are heuristic.** Package/review/seller parsing leans on text patterns and headings; spot-check the first few `_DETAIL` rows before trusting at scale.
- **`positive_reviews_pct`** is declared in the detail output but not currently populated by any extractor (always blank).
- **Stop button** flushes the current keyword but skips the `_ALL.csv` merge — only a naturally-exhausted queue builds the final merge + summary.

---

## Current keyword bank (keywords.json, v2026-05-27-wave3-2pillar, pages_per_keyword: 2)

44 keywords across two pillars — Pillar 1: AI automation infra (AEO, Claude Code, MCP, RAG, agents, outbound). Pillar 2: premium AI web build (vibe-code, portals, dashboards). See file for the full list.
