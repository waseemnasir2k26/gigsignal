# PROJECT STATE — GigSignal productization (was "GigScout")
LAST UPDATED: 2026-06-01 (renamed → GigSignal; Trending + Feedback tabs + footer shipped)
CURRENT PHASE: 5 — Reliability/tests (6 needs user decision)
DISTRIBUTION DECISION: undecided (blocks Phase 6)
BRAND NAME (LOCKED 2026-06-01): **GigSignal by SkynetLabs** — vetted clean across CWS / domain / trademark / social by 3 research agents. "GigScout" was a HARD-RED (live LLC gigscout.app + all domains). Also rejected as taken: RankGap (rankgap.io), NicheRadar (nicheradar.app), GigHunt/GigGap/GigRank/GigWell/GigRadar. GigSignal/GigLode/GigVein/GigSonar were the clean survivors; user picked GigSignal.

## Phase status
- [x] Phase 0 Audit          (AUDIT.md done; live selector check STILL BLOCKED on tooling — see Blockers)
- [x] Phase 1 Rebrand        (GigScout name+desc, popup, real PNG icons+generator, tokens.css — commit 04841e4)
- [x] Phase 2 Keyword input  (paste/CSV textarea, persisted gs_user_keywords, >25 guardrail — commit 04841e4)
- [~] Phase 3 Onboarding & UX (popup front-door + download-setting warning done; settings page still a stub)
- [x] Phase 4 Scoring engine  (composite 0-100 + labels + reasons + best-first sort + in-panel ranked report — commit 548b752)
- [~] Phase 5 Reliability/self-healing  (#16 DONE: pure logic → lib.js, 33 unit tests `npm test`. #7 remote selector health-check DEFERRED — adds a network fetch entangled w/ Phase 6 compliance)
- [ ] Phase 6 Compliance & safety       (NEEDS USER: public CWS vs unlisted → manifest/permissions/masking-toggle)
- [ ] Phase 7 Packaging & launch

## 2026-06-01 session — rebrand + Trending/Feedback tabs (v4.1.0 → v4.2.0)
- **Rename** GigScout → **GigSignal by SkynetLabs** across manifest, package.json, popup, panel title, docs. Storage keys kept (`gs_*`, `fvr_state`) to preserve user data.
- **Tabbed panel** (content.js): 🔍 Scan (all prior UI) / 🔥 Trending / 💬 Feedback + always-visible footer.
- **Trending tab**: SW handler `FVR_TRENDING` merges bundled `trending.json` (32 curated 2026 niches) with **live Google Autocomplete** (fetched in the service worker — `host_permissions` bypasses CORS, no key), diffs relevance vs `gs_trending_cache` → 📈 Rising / 🆕 New badges. Category chips + seed box + ＋-add-to-scan-list (wires Trending → Scan flow). **Pluggable**: swap `SUGGEST_URL`/`parseGoogleSuggest` to Fiverr's own suggest endpoint once captured (this also kills the brittle-selector dependency, AUDIT #7).
- **Feedback tab**: 1-5★ + note → `mailto:info@skynetjoe.com` prefilled (subject/body, version-stamped) + direct email link.
- **Footer**: "GigSignal by SkynetLabs · Built & designed by waseemnasir.com · skynetjoe.com" (panel + popup).
- manifest: +host_permissions (suggestqueries.google.com, www.google.com); trending.json added to web_accessible_resources.
- lib.js: +`normalizeKw`, `parseGoogleSuggest`, `mergeTrending`, `buildMailto` (pure). Tests: 33 → **55 green** (`npm test`). All JS `node --check` clean; all JSON valid.
- ⛔ STILL PENDING USER: (a) live selector check (AUDIT §5) — unchanged; (b) **Fiverr endpoint capture** (HAR / Copy-as-cURL of suggest + search-results JSON, tokens redacted) → swap live trending source to Fiverr's own + optionally replace DOM scrape with structured JSON.

## 2026-06-01 session (cont.) — 5 competitor-gap features (v4.2.0)
Closed the market-gap backlog surfaced by competitor research. All in the ranked report + _SUMMARY.csv:
- **Beatable %** — (new+L1)/gig_count = how attackable the field is.
- **Demand** — total reviews summed across page = order/demand proxy → High/Moderate/Thin label.
- **Market-size proxy** — total_reviews × median price (labelled rough lifetime proxy, NOT monthly — no-fake-claims).
- **Plain-English verdict** — "Strong entry — beatable field, strong demand." per keyword.
- **Demand-velocity** — `applyDeltas` diffs this run vs `gs_kw_history` snapshot → 📈 Heating up / ↗ Growing / ↘ Cooling. Honest: blank until ≥2 runs exist.
- **One-click ⬇ CSV export** of the ranked report straight from the panel.
- lib.js +beatablePct/estMarketUsd/demandLabel/buildVerdict/applyDeltas/historySnapshot (pure). Tests 55 → **77 green**.

## Decisions log
- 2026-05-31: Repo was NOT a git repo → `git init` + baseline commit `e220228` (engine as-is + handoff docs).
- 2026-05-31: AUDIT.md produced — 18 issues catalogued, 4 P0 / 7 P1 / rest P2; mapped to phases.
- 2026-05-31: Phases 1-4 built (commits 04841e4, 548b752). AUDIT #1,#2,#5,#8,#9,#10,#11,#17 + #3,#4 closed.
  Scoring uses only per-keyword AGGREGATES → independent of the unverified per-card selectors.
- 2026-05-31: Stale docs flag — HANDOFF.md / COMPLETE-SOURCE.md still list the dropped
  positive_reviews_pct column; sync when convenient (not code, low priority).
- 2026-05-31: Phase 5 #16 — extracted toCSV/csvEscape/scoreKeyword/buildSummary into lib.js
  (UMD; worker loads via importScripts, tests require it). 33 unit tests, `npm test` green.
  background.js refactored to call lib (no behaviour change; node --check clean). #7 deferred.

## Open questions for the user
- (Phase 6) Distribution path: public Chrome Web Store vs private/unlisted? Decides manifest/permissions/masking-toggle finalization.
- (Phase 1) Confirm brand name "GigScout" (verify not taken on CWS) or pick alt (NicheRadar / GigLens / RankGap).

## Blockers
- LIVE SELECTOR CHECK could not be automated: Playwright Chromium won't launch locally (browse
  server dead; `gstack/setup` failed at "Playwright Chromium could not be launched"), and WebFetch
  got HTTP 403 from Fiverr (server-side fetch blocked). Ground truth NOT obtained — not faked.
  Need user manual run (option A in AUDIT §5) or a Playwright repair (option B). Awaiting decision.

## Next action on resume
1. USER: 2-min live selector check (AUDIT §5 option A) — confirms scoring's field assumptions hold.
2. USER: Phase 6 distribution decision (public CWS vs unlisted) — unblocks final manifest/permissions.
3. Phase 5: add unit tests for scoreKeyword + CSV/summary aggregation (#16); optional remote
   selector config + health-check (#7).
4. Load unpacked in Chrome and smoke-test the full run → in-panel ranked report end-to-end
   (scoring verified by math only; not yet exercised against a live SERP).

## Reference docs in repo
- HANDOFF.md — architecture overview
- COMPLETE-SOURCE.md — full verbatim source dump
- AUDIT.md — this phase's deliverable
