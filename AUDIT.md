# AUDIT.md — Phase 0 baseline

**Project:** GigScout (working title) — productizing the internal Fiverr SERP + Detail scraper.
**Audited build:** manifest `4.1.0`. **Auditor:** Claude (Opus 4.8). **Date:** 2026-05-31.
**Method:** full read of `manifest.json`, `background.js` (587 ln), `content.js` (681 ln), `detail.js` (447 ln), `inject-main.js`, `offscreen.js/html`, `panel.css`, `keywords.json` + `HANDOFF.md`/`COMPLETE-SOURCE.md`. Line cites are against the committed baseline `e220228`.

---

## 1. File roles (verified)

| File | Role | Notes |
|---|---|---|
| `manifest.json` | MV3 config. 3 content scripts (MAIN-world `inject-main.js` @ document_start; `content.js` on `/search/gigs*`+`/categories/*`; `detail.js` on `fiverr.com/*` minus a long exclude list). Perms: `downloads, clipboardWrite, storage, alarms, scripting, tabs, offscreen`. `web_accessible_resources`: `keywords.json`, `offscreen.html`. | **No `icons`. No `action`/popup. No `options_page`.** Name = "Fiverr SERP + Detail Scraper v4.1". |
| `background.js` | Service worker. Single state object in `chrome.storage.local["fvr_state"]`. Queue state machine, alarms (`FVR_NEXT`, `FVR_WATCHDOG` 60s, `FVR_KEEPALIVE` 30s, detail variants 90s), offscreen blob CSV download, auto-merge `_ALL`/`_SUMMARY`, both SERP + Detail modes. Message router. | Stateless between wakes; re-reads storage every handler. Sound. |
| `content.js` | SERP scraper + floating panel UI + auto-run handler + human scroll + bot-wall detection. | UI is the only user surface and it only exists on SERP pages. |
| `detail.js` | Gig-detail deep scraper (packages, seller profile, reviews+stars, description, FAQ, gallery, tags, engagement). | Heuristic/regex heavy; resilient to class churn but fragile on copy changes. |
| `inject-main.js` | MAIN-world fingerprint mask: `navigator.webdriver=false`, `languages`, `plugins`, `chrome.runtime`. | **Compliance/account risk — see §4.** |
| `offscreen.js`/`.html` | CSV string → blob URL (MV3 SW can't `createObjectURL`). Prepends UTF-8 BOM. | Correct MV3 pattern. Keep. |
| `panel.css` | Navy `#0e1a3a` + gold `#c9a14a` panel. | Brand seed — keep, formalize into tokens. |
| `keywords.json` | 44 keywords (`v2026-05-27-wave3-2pillar`, `pages_per_keyword: 2`). | **Hardcoded — #1 productization blocker.** |

---

## 2. Confirmed issues (seeded list — each verified against code + expanded)

### P0 — blocks the product thesis
1. **Keywords hardcoded; no end-user input path.** `keywords.json` is fetched via `chrome.runtime.getURL('keywords.json')` in `content.js:527` behind the "Load keywords" button. A non-technical user cannot supply their own keywords without editing a bundled JSON file. → Phase 2.
2. **No toolbar popup / no options page.** `manifest.json` has no `action` and no `options_page`. The *only* UI is the floating panel, which only injects on `fiverr.com/search/gigs*` / `/categories/*` (`manifest.json:19-24`). The user must already know to be on a Fiverr search page. → Phase 3.
3. **Output is CSV-file-only; no in-extension results view.** All value lands as downloaded CSVs (`background.js:176,226`). The user must open a spreadsheet to see anything. No ranked, readable report in-product. → Phase 4.
4. **No scoring beyond a single proxy.** "Opportunity" today = `_SUMMARY` sorted ascending by `(top_rated_count + pro_count)` (`background.js:225`). No demand proxy, no price-opportunity, no promoted-pressure, no composite, no labels, no explainability. → Phase 4.

### P1 — store-readiness / trust
5. **No icons, no store assets, name says "Scraper."** Manifest lacks `icons`. Name + the user-facing word "scraper" are CWS-rejection-flavored and off-brand. → Phase 1 + 6/7.
6. **Fingerprint spoofing + bot-wall evasion = store + account risk.** `inject-main.js` masks `navigator.webdriver` etc.; `content.js`/`detail.js` detect Cloudflare/PerimeterX and the whole design is built to evade. Fiverr ToS forbids automated access; CWS forbids deceptive/evasive behavior. → Phase 6 (compliance fork; default = mask behind off-by-default Power Mode + build flag).
7. **Brittle selectors, no remote-patch path.** `detectCards` (`content.js:50-134`) has a stable-selector list + a semantic-walk fallback, but if Fiverr rotates DOM the user can only wait for a reinstall. → Phase 5 (optional read-only remote selector config + health check).
8. **Download UX foot-gun.** Every CSV uses `chrome.downloads.download` (`background.js:118-132`). If "Ask where to save each file" is ON, the user gets a save dialog per file mid-run — fatal for a walk-away tool. No warning anywhere. → Phase 3/5.

### P2 — correctness / polish
9. **`positive_reviews_pct` is a dead column.** Declared in `detail.js` output (`extractEngagement` out object, `detail.js:355`) but **no code ever assigns it** — confirmed: only `queue_count` and `orders_in_last_30_days` get set (`detail.js:357-360`). Always blank. → Phase 4 (populate or remove).
10. **Panel version drift.** Panel header hardcodes `Fiverr Scraper v4.0.0` (`content.js:379`) while manifest is `4.1.0`. → Phase 1 (inject version from manifest at runtime).
11. **`Stop` skips the final merge.** `FVR_STOP` (`background.js:456-464`) calls `flushCurrentKwRows()` then clears queue/`active` — it does **not** call `finalizeRun()`, so no `_ALL`/`_SUMMARY` is built on a manual stop. README admits this. A user who stops early gets no report. → Phase 3/5 (Stop must always finalize).

### Additional issues found during audit (not in seed)
12. **Manual "Download CSV" button uses a `data:`-free blob but a different code path than the SW** (`content.js:508-519`) — fine, but it bypasses the offscreen path and the merge/scoring. Minor; consolidate in Phase 4.
13. **Array caps can silently truncate data.** `setState` caps `allRows` at 50,000 and `done`/`failed` at 500 (`background.js:53-55`). For 20-keyword runs this is irrelevant, but it's a silent cap — fine to keep, document.
14. **`scrollSteps`/`scrollPauseMin/Max` live in `DEFAULT_STATE` but are never set by `FVR_START`** (`background.js:407-433` omits them) — they fall back to defaults via `autoRun`'s `|| 8` (`content.js:601`). Harmless but dead-ish config. Tidy in Phase 3 settings.
15. **`is_pro` is derived only from the level badge** (`content.js:293`), so a Pro gig whose badge text doesn't contain "pro" is missed. Low impact; note for scoring.
16. **No tests anywhere.** CSV parse, scoring, summary aggregation are all untested. → Phase 5.
17. **Keyword count is unbounded.** No warning for huge lists; the run length + account risk scale linearly. → Phase 2 guardrails.
18. **`keywords.json` is in `web_accessible_resources`** — once runtime no longer fetches it, remove it from WAR to shrink the exposed surface. → Phase 2.

---

## 3. Prioritized fix list (maps to phases)

| # | Issue | Phase | Priority |
|---|---|---|---|
| 1 | User keyword input (paste/CSV/saved) | 2 | P0 |
| 2 | Toolbar popup + options page + "open Fiverr & start" | 3 | P0 |
| 3 | In-extension ranked results view | 4 | P0 |
| 4 | Opportunity scoring engine + labels + explainability | 4 | P0 |
| 11 | Stop always finalizes | 3/5 | P0 (data loss) |
| 5,10 | Rebrand, icons, kill "scraper" + version drift | 1 | P1 |
| 6 | Compliance fork (Power Mode off-by-default + build flag) | 6 | P1 |
| 7 | Remote selector config + health check | 5 | P1 |
| 8 | Download-setting detection + warning | 3/5 | P1 |
| 9 | Fix/remove `positive_reviews_pct` | 4 | P2 |
| 16 | Unit tests (parse/score/aggregate) | 5 | P2 |
| 12-18 | Misc tidy | various | P2 |

---

## 4. Compliance posture (preview of Phase 6 decision)

The current build is an **evasion tool by design** (fingerprint mask + challenge detection + human-pacing). Two independent risks:
- **CWS rejection:** deceptive/evasive behavior + multi-purpose framing + "scraper" naming.
- **User account risk:** Fiverr ToS forbids automated scraping; an aggressive run from a logged-in account risks suspension.

**Default plan (per master prompt §3):** ship a compliance-safe default (no masking, conservative pacing, logged-out recommended, in-product warning); move `inject-main.js` masking + evasion behind an **off-by-default, risk-acknowledged "Power Mode"**; add a **build flag** to exclude `inject-main.js` from the public store build. Distribution path (public CWS vs unlisted) to be **confirmed by user at start of Phase 6** before finalizing manifest/permissions.

**Permission justification (to trim in Phase 6):** `downloads` (save reports), `storage` (state + saved lists), `alarms` (queue pacing/keepalive), `tabs` (navigate the single research tab), `scripting` (—verify still needed; content scripts are declared statically, dynamic injection may be unused→droppable), `offscreen` (blob download), `clipboardWrite` (copy-CSV button — droppable if we drop that button). Host: `https://www.fiverr.com/*` only.

---

## 5. Live selector self-check (ground truth)

> Target: `https://www.fiverr.com/search/gigs?query=logo%20design&locale=en-US&currency=USD`
> Goal: confirm `detectCards()` returns ≥10 cards on the *current* DOM, which detection path fires (stable selectors vs semantic walk), and which fields are reliable vs flaky.

**Status: BLOCKED on tooling — could not be performed automatically. Needs a user-side manual run (2 min) OR a Playwright repair. NOT faked.**

Two automated paths were attempted; both failed for environmental reasons, not code reasons:

1. **Headless `browse` skill (Playwright Chromium):** every command returned only `[browse] Starting server...`, exit 0, no result. Ran the documented `gstack/setup` repair → it ended with `gstack setup failed: Playwright Chromium could not be launched`, and `bunx playwright install chromium` did not fix it. Chromium binaries exist in the Playwright cache (`chromium-1208`, `chromium-1217`) but the launch fails — a local tooling/version mismatch, unrelated to the extension or to Fiverr.
2. **WebFetch (server-side fetch):** `https://www.fiverr.com/search/gigs?query=logo%20design` returned **HTTP 403 Forbidden**. Fiverr blocks non-browser / datacenter requests outright.

**Findings from the attempts themselves:**
- The 403 confirms Fiverr actively rejects automated/server-side access — direct evidence for the §4 compliance/account-risk thesis. The extension's real-Chrome, human-paced, single-tab model exists precisely because of this; any "lighter" fetch-based approach is a non-starter.
- The true `detectCards()` ground truth (card count, which path fires, per-field reliability) **still needs a real browser session** and has NOT been obtained. It will not be asserted without an observed run.

**Recommended ways to get the ground truth (pick at CHECKPOINT 0):**
- **(A) Fastest — user manual run (~2 min):** load the unpacked extension in your real Chrome, open `fiverr.com/search/gigs?query=logo design`, click **Scan now**, report the "N gigs" count + open DevTools console for the `[FVR] scan1:` log (`{cards, rows}`). That's the exact ground truth, in the real environment the product runs in.
- **(B) I attempt a Playwright/Chromium repair** (pin a matching Chromium revision / reinstall via the working puppeteer cache). Risk: time sink; and a fresh *headless* profile will likely still hit Fiverr's bot-wall, so it's lower-fidelity than (A) anyway.

Until one of these is done, every downstream phase that depends on field reliability (esp. Phase 4 scoring) carries the assumption that the HANDOFF-documented selectors still fire — flagged here as an unverified dependency.

---

## 6. What NOT to touch (preserve)

Queue state machine, watchdog, keepalive, tab-close handling, offscreen blob download, semantic-walk card detection, single-tab model, human-pacing. The engine is sound — productization sits *on top*.
