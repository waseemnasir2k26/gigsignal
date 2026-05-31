# PROJECT STATE — GigScout productization
LAST UPDATED: 2026-05-31T (Phases 1-4 landed; live-check still blocked)
CURRENT PHASE: 5 — Reliability/tests next (6 needs user decision)
DISTRIBUTION DECISION: undecided (blocks Phase 6)
BRAND NAME (confirmed): GigScout used in code; CWS-availability check still pending

## Phase status
- [x] Phase 0 Audit          (AUDIT.md done; live selector check STILL BLOCKED on tooling — see Blockers)
- [x] Phase 1 Rebrand        (GigScout name+desc, popup, real PNG icons+generator, tokens.css — commit 04841e4)
- [x] Phase 2 Keyword input  (paste/CSV textarea, persisted gs_user_keywords, >25 guardrail — commit 04841e4)
- [~] Phase 3 Onboarding & UX (popup front-door + download-setting warning done; settings page still a stub)
- [x] Phase 4 Scoring engine  (composite 0-100 + labels + reasons + best-first sort + in-panel ranked report — commit 548b752)
- [~] Phase 5 Reliability/self-healing  (#16 DONE: pure logic → lib.js, 33 unit tests `npm test`. #7 remote selector health-check DEFERRED — adds a network fetch entangled w/ Phase 6 compliance)
- [ ] Phase 6 Compliance & safety       (NEEDS USER: public CWS vs unlisted → manifest/permissions/masking-toggle)
- [ ] Phase 7 Packaging & launch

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
