# Changelog

All notable changes to this project are documented in this file.

## [2026.10] - 2026-10-12

- gigsignal is a public, MIT-licensed Chrome Manifest V3 extension by SkynetLabs that researches freelance-marketplace gigs in the browser, scores keyword opportunities and tracks trending keywords. No server, no account.
- State: extension v4.2.0 per `manifest.json`; install is manual 'load unpacked' from the repo ZIP, with an install guide on GitHub Pages. Latest feature work was June 2026.
- Reviewed October 2026: README, tree and history read; the install-guide Pages link, waseemnasir.com and skynetjoe.com all return 200. Extension code, manifest and keyword data were not modified.
- Known gaps: not on the Chrome Web Store, so updates mean re-downloading the ZIP; release history lives in AUDIT.md / PROGRESS.md / HANDOFF.md. `package.json` is deliberately left at 4.2.0 so it stays in sync with `manifest.json`.

## [2026.09] - 2026-09-16

- Maintenance review of gigsignal — a Chrome Manifest V3 extension by SkynetLabs that researches freelance-marketplace gigs locally in the browser, scores keyword opportunities 0-100, and tracks trending keywords. No server, no account.
- Status: public, MIT-licensed, extension version 4.2.0 (`manifest.json`). Install is manual "load unpacked" from a repo ZIP; the README links a GitHub Pages install guide at https://waseemnasir2k26.github.io/gigsignal/ served from `docs/`. Local test runner at `test/run-tests.js` (`npm test`), icon script in `scripts/`.
- Reviewed September 2026: docs refreshed, `## Status` line added to README, changelog started, versioned as v2026.09. Extension code, manifest and keyword data were not modified.
- Known gaps: no CHANGELOG existed before this release; the extension is not on the Chrome Web Store, so updates require re-downloading the ZIP and reloading the unpacked folder; release history has to be read out of AUDIT.md / PROGRESS.md / HANDOFF.md rather than a single changelog.
- Version note: `package.json` was deliberately left at 4.2.0 so it stays in sync with the `manifest.json` version, which this maintenance pass is not permitted to modify. The v2026.09 tag marks the review, not a new extension build.
