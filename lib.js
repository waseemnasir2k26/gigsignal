// lib.js — pure, dependency-free logic shared by the service worker and tests.
// Loaded in the worker via importScripts('lib.js') (attaches to globalThis);
// required by test/run-tests.js via module.exports. NO chrome.* / DOM here —
// everything in this file must stay a pure function so it is unit-testable.
(function (root) {
  'use strict';

  // ── CSV ────────────────────────────────────────────────────────────────
  function csvEscape(v) {
    const s = v == null ? '' : String(v).replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  }
  function toCSV(rows) {
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    return [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\n');
  }

  // ── Opportunity scoring ────────────────────────────────────────────────
  // Composite 0-100 "how enterable is this keyword's market" score from the
  // per-keyword SERP aggregates (no per-card DOM fields → robust to selector
  // drift). Higher = better opening for a new seller. Weights tunable here.
  const SCORE_WEIGHTS = { competition: 0.40, beatability: 0.25, price: 0.20, adPressure: 0.15 };
  const SCORE_PRICE_FULL = 100; // median $ at which price-health maxes out

  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // b = raw per-keyword bucket; med = median price (number or '')
  function scoreKeyword(b, med) {
    const n = b.gig_count || 1;
    const strongFrac = clamp01((b.top_rated + b.pro + b.level_2) / n); // crowd you out
    const weakFrac = clamp01((b.new_seller + b.level_1) / n);          // beatable
    const adFrac = clamp01(b.promoted / n);                            // paid pressure
    const medNum = typeof med === 'number' && !isNaN(med) ? med : 0;
    const priceHealth = clamp01(medNum / SCORE_PRICE_FULL);

    const score01 =
      SCORE_WEIGHTS.competition * (1 - strongFrac) +
      SCORE_WEIGHTS.beatability * weakFrac +
      SCORE_WEIGHTS.price * priceHealth +
      SCORE_WEIGHTS.adPressure * (1 - adFrac);
    const score = Math.round(clamp01(score01) * 100);

    let label;
    if (score >= 70) label = 'Strong opening';
    else if (score >= 55) label = 'Worth a look';
    else if (score >= 40) label = 'Contested';
    else label = 'Saturated';

    const reasons = [];
    const pct = (x) => Math.round(x * 100) + '%';
    if (strongFrac >= 0.5) reasons.push(`crowded: ${pct(strongFrac)} top-rated/pro/L2`);
    else if (strongFrac <= 0.25) reasons.push(`few strong incumbents (${pct(strongFrac)})`);
    if (weakFrac >= 0.4) reasons.push(`beatable field: ${pct(weakFrac)} new/L1`);
    if (medNum >= 80) reasons.push(`healthy median $${medNum}`);
    else if (medNum && medNum <= 25) reasons.push(`price race: median $${medNum}`);
    if (adFrac >= 0.35) reasons.push(`ad-heavy: ${pct(adFrac)} promoted`);
    else if (adFrac <= 0.1 && b.gig_count >= 10) reasons.push(`light paid competition (${pct(adFrac)})`);
    if (!reasons.length) reasons.push('balanced market');

    return { opportunity_score: score, opportunity_label: label, score_reasons: reasons.join('; ') };
  }

  // ── Per-keyword summary aggregation ────────────────────────────────────
  // Pure: allRows (raw SERP gig rows) -> scored, best-first summary array.
  function buildSummary(allRows) {
    const byKw = {};
    for (const r of allRows) {
      const k = r.keyword || 'unknown';
      if (!byKw[k]) byKw[k] = { keyword: k, gig_count: 0, prices: [], levels: {}, top_rated: 0, level_2: 0, level_1: 0, new_seller: 0, pro: 0, promoted: 0, top_seller: '', top_seller_url: '', top_seller_reviews: 0 };
      const bucket = byKw[k];
      bucket.gig_count++;
      const p = parseFloat(r.price_usd);
      if (!isNaN(p)) bucket.prices.push(p);
      const lvl = (r.level || '').toLowerCase();
      if (lvl.includes('top rated')) bucket.top_rated++;
      if (lvl.includes('level 2')) bucket.level_2++;
      else if (lvl.includes('level 1')) bucket.level_1++;
      if (lvl.includes('new')) bucket.new_seller++;
      if (lvl.includes('pro')) bucket.pro++;
      if (r.is_promoted == 1 || r.is_promoted === '1') bucket.promoted++;
      const rev = parseInt(String(r.reviews).replace(/[^\d]/g, ''), 10) || 0;
      if (rev > bucket.top_seller_reviews) {
        bucket.top_seller_reviews = rev;
        bucket.top_seller = r.seller_name || r.seller_handle || '';
        bucket.top_seller_url = r.gig_url || '';
      }
    }
    return Object.values(byKw).map((b) => {
      const prices = b.prices.sort((a, b) => a - b);
      const avg = prices.length ? Math.round(prices.reduce((a, c) => a + c, 0) / prices.length) : '';
      const med = prices.length ? prices[Math.floor(prices.length / 2)] : '';
      const min = prices.length ? prices[0] : '';
      const max = prices.length ? prices[prices.length - 1] : '';
      const organic = b.gig_count - b.promoted;
      const sc = scoreKeyword(b, med);
      return {
        keyword: b.keyword,
        opportunity_score: sc.opportunity_score,
        opportunity_label: sc.opportunity_label,
        score_reasons: sc.score_reasons,
        gig_count: b.gig_count,
        organic_count: organic,
        promoted_count: b.promoted,
        avg_price_usd: avg,
        median_price_usd: med,
        min_price_usd: min,
        max_price_usd: max,
        top_rated_count: b.top_rated,
        pro_count: b.pro,
        level_2_count: b.level_2,
        level_1_count: b.level_1,
        new_seller_count: b.new_seller,
        top_seller: b.top_seller,
        top_seller_reviews: b.top_seller_reviews,
        top_seller_url: b.top_seller_url
      };
    }).sort((a, b) => b.opportunity_score - a.opportunity_score);
  }

  const api = { csvEscape, toCSV, clamp01, scoreKeyword, buildSummary, SCORE_WEIGHTS, SCORE_PRICE_FULL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis);
