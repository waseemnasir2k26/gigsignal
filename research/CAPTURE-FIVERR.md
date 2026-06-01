# Fiverr endpoint capture — drop files here

Goal: let GigSignal target Fiverr's **own internal JSON** instead of (a) the Google-Autocomplete proxy for Trending and (b) brittle DOM selectors for scanning. Structured JSON = no more selector churn (AUDIT #7).

Do this in your **real logged-in Chrome**. F12 → **Network** → filter **Fetch/XHR**.

## Capture 3 things
1. **Autocomplete / suggest** — click Fiverr search box, type `logo` slowly. A request fires per keystroke (host likely `as.fiverr.com` or a path with `autocomplete` / `suggestions` / `predictions`). Right-click → **Copy as cURL (bash)** + **Copy response**.
2. **Search results JSON** — load `fiverr.com/search/gigs?query=logo design`. Either:
   - the XHR returning gig JSON (titles/prices/sellers/levels) → Copy as cURL + response; **or**
   - `Ctrl+U` → `Ctrl+F` for `gigs` / `listings` → copy the embedded `<script>` state blob (`window.__INITIAL...` / perseus).
3. **Trending / popular** (if present) — homepage or a category page, an XHR with `popular` / `trending` / `recommendations`.

## Easiest: one HAR
Network → tick **Preserve log** → do all 3 actions → right-click → **Save all as HAR with content** → save it in this folder.

## ⚠️ Security — redact before sharing
A HAR / Copy-as-cURL contains your **live session cookies + CSRF token = working account credentials**.
Redact the **values** of `Cookie:`, `authorization:`, and any `x-csrf` / `x-*-token` headers.
**Keep the header names** so we know which are required. We only need URLs, params, and response shapes.
