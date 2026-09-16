# Changelog

All notable changes to this project are documented in this file.

## [2026.09] - 2026-09-16

- Maintenance review of gigsignal — a Chrome Manifest V3 extension by SkynetLabs that researches freelance-marketplace gigs locally in the browser, scores keyword opportunities 0-100, and tracks trending keywords. No server, no account.
- Status: public, MIT-licensed, extension version 4.2.0 (`manifest.json`). Install is manual "load unpacked" from a repo ZIP; the README links a GitHub Pages install guide at https://waseemnasir2k26.github.io/gigsignal/ served from `docs/`. Local test runner at `test/run-tests.js` (`npm test`), icon script in `scripts/`.
- Reviewed September 2026: docs refreshed, `## Status` line added to README, changelog started, versioned as v2026.09. Extension code, manifest and keyword data were not modified.
- Known gaps: no CHANGELOG existed before this release; the extension is not on the Chrome Web Store, so updates require re-downloading the ZIP and reloading the unpacked folder; release history has to be read out of AUDIT.md / PROGRESS.md / HANDOFF.md rather than a single changelog.
- Version note: `package.json` was deliberately left at 4.2.0 so it stays in sync with the `manifest.json` version, which this maintenance pass is not permitted to modify. The v2026.09 tag marks the review, not a new extension build.
