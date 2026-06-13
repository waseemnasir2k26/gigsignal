# GigSignal — Freelance Gig Opportunity Finder

**Chrome MV3 extension by [SkynetLabs](https://skynetjoe.com).** Research freelance-marketplace gigs in your own browser, watch trending keywords, and score low-competition openings for your next offer — all on your machine. No server, no account, no data leaves your computer.

> **What it does:** you give it a list of keywords, it walks a single Fiverr search tab keyword-by-keyword with human-like pacing, reads each results page, and produces a ranked, in-panel **opportunity report** plus merged CSVs in your Downloads folder. Optional Phase-2 deep-scrape pulls full gig detail (packages, seller profile, reviews, FAQ).

---

## Highlights

- **Bring your own keywords** — paste one-per-line or comma-separated, or load a sample bank. Lists persist across sessions.
- **Opportunity scoring** — each keyword gets a 0-100 score plus a plain-English label (Strong opening to Saturated), with explainable reasons (crowding, beatable field, price health, ad pressure).
- **In-panel ranked report** — best opportunities first, right in the page. One-click CSV export. No spreadsheet required to see value.
- **Demand signals** — beatable %, demand label, rough market-size proxy, and run-over-run velocity (heating up / cooling) once you have two or more runs.
- **Trending tab** — curated plus live Google-Autocomplete keyword ideas with New / Rising badges; tap + to add to your scan list.
- **Hands-off auto-queue** — randomized inter-keyword delay, watchdog plus auto-retry, service-worker keepalive, tab-close auto-pause. Start it and walk away.
- **Bot-wall aware** — detects Cloudflare / PerimeterX / rate-limit pages and auto-pauses so you can solve and resume.
- **Phase-2 detail scrape** — feed gig URLs (or load them from the last run) to pull packages, seller profile, reviews plus star breakdown, description, FAQ, tags, gallery.

---

## Install (load unpacked)

1. Open `chrome://extensions`
2. Toggle **Developer mode** ON (top-right)
3. **Load unpacked** and select this folder
4. Pin the GigSignal icon, then click it and choose **Open Fiverr search & start**

Updating? Click the reload icon on the extension card, then reload your Fiverr tab.

---

## Use it

1. Open a Fiverr search page (the toolbar popup does this for you). The **GigSignal** panel docks bottom-right (drag the header to move it).
2. **Scan** tab, type your keywords in the box, click **Use these keywords** (or **Load sample keywords** to start from a template).
3. Set **delay min/max** and **pages per keyword**, then **Start**.
4. Walk away. The panel shows live progress; when done it renders the **Top Opportunities** report inline.
5. Files land in `Downloads/fiverr-scrape/<DATE>/`:
   - `_ALL-<HHMM>.csv` — every gig row scraped
   - `_SUMMARY-<HHMM>.csv` — scored, best-first per-keyword report
   - `_ALL-CHECKPOINT.csv` — crash-safety snapshot every 20 keywords

**Tip:** if Chrome's "Ask where to save each file before downloading" is ON (`chrome://settings/downloads`), turn it off for a true walk-away run.

ETA is roughly keywords x pages x 35s. 44 keywords x 1 page is about 35 min.

---

## Output columns

**`_ALL.csv` (per gig):**
`rank, keyword, page, title, seller_name, seller_handle, level, is_pro, is_promoted, rating, reviews, price_usd, price_raw, delivery_days, gig_url, image, scraped_at`

**`_SUMMARY.csv` (per keyword, scored):**
`keyword, opportunity_score, opportunity_label, verdict, score_reasons, gig_count, organic_count, promoted_count, beatable_pct, total_reviews, demand_label, est_market_usd, avg/median/min/max_price_usd, top_rated_count, pro_count, level_2_count, level_1_count, new_seller_count, top_seller, top_seller_reviews, top_seller_url`

> market = total reviews x median price — a rough lifetime-order proxy, **not** monthly revenue. Labelled as such in-product.

---

## How the score works

A composite 0-100 of four SERP-level signals (weights in `lib.js`):

| Signal | Weight | Reads |
|---|---|---|
| Competition | 0.40 | fewer Top-Rated / Pro / Level-2 incumbents = better |
| Beatability | 0.25 | more New / Level-1 sellers on page 1 = more beatable |
| Price health | 0.20 | healthier median price = more room |
| Ad pressure | 0.15 | fewer promoted gigs = less paid competition |

All four come from per-keyword aggregates (not fragile per-card fields), so the score survives Fiverr DOM churn.

---

## Controls

- **Pause** — halts the queue after the current page
- **Resume** — continues from the next queued keyword
- **Stop** — finalizes immediately: flushes accumulated rows, builds `_ALL` plus `_SUMMARY`, then stops

A 60s watchdog guards every page load: no result triggers a requeue with a longer delay (up to 2 retries), then marks failed and moves on.

---

## Files

| File | Role |
|---|---|
| `manifest.json` | MV3 config (v4.2.0) |
| `background.js` | Service worker: queue state machine, alarms, watchdog, keepalive, offscreen-blob download, auto-merge, trending fetch, detail mode |
| `content.js` | SERP scraper plus floating panel UI (Scan / Trending / Feedback tabs) plus auto-run plus bot-wall detection |
| `detail.js` | Phase-2 gig-detail deep scraper |
| `lib.js` | Pure, dependency-free logic (CSV, scoring, summary, trending merge) — unit-tested |
| `inject-main.js` | MAIN-world fingerprint normalization (`document_start`) |
| `offscreen.html` / `offscreen.js` | CSV string to blob URL (MV3 SW cannot `createObjectURL`) |
| `popup.html` / `popup.js` | Toolbar onboarding |
| `panel.css` / `popup.css` / `tokens.css` | Navy plus gold brand styling |
| `keywords.json` | Editable sample keyword bank |
| `test/run-tests.js` | 77 unit tests over `lib.js` |

---

## Develop

```bash
npm test       # run the 77-test suite over lib.js (no deps)
npm run icons  # regenerate PNG icons from icon.svg
```

`lib.js` holds all pure logic and is the only thing under test — keep new scoring/parse logic there (no `chrome.*` / DOM) so it stays testable.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Panel doesn't appear | Reload the Fiverr tab; confirm the extension is enabled |
| Scan returns 0 gigs | Wait a few seconds and retry; if persistent, Fiverr's DOM rotated — open an issue with the page HTML |
| Cloudflare / PerimeterX block | Solve it manually, then **Resume**. Bump delay to 45-90s |
| CSVs not downloading | Disable "Ask where to save each file" in Chrome download settings |
| Auto-queue stalls | Service worker slept past keepalive — reload the tab and **Resume** |

---

## Responsible use

GigSignal runs entirely in your own logged-in browser at human pace, on a single tab. It does not ship your data anywhere. Respect Fiverr's Terms of Service and use conservative delays — aggressive automated access against any marketplace can put your account at risk. You are responsible for how you use it.

---

## License

MIT — see [LICENSE](LICENSE).

Built & designed by [waseemnasir.com](https://waseemnasir.com) and [skynetjoe.com](https://skynetjoe.com)
