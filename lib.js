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

  // ── Opportunity signals (derived, plain-English) ───────────────────────
  // % of page-1 sellers that are new/Level-1 = how beatable the field is.
  function beatablePct(b) {
    const n = b.gig_count || 0;
    if (!n) return 0;
    return Math.round(((b.new_seller || 0) + (b.level_1 || 0)) / n * 100);
  }
  // Review-weighted market-size proxy (NOT monthly revenue — total reviews are a
  // lifetime order proxy; labelled as a rough proxy in the UI per no-fake-claims).
  function estMarketUsd(totalReviews, price) {
    const p = Number(price) || 0;
    const r = Number(totalReviews) || 0;
    return Math.round(r * p);
  }
  function demandLabel(totalReviews) {
    const r = Number(totalReviews) || 0;
    if (r >= 2000) return 'High demand';
    if (r >= 500) return 'Moderate demand';
    return 'Thin / unproven';
  }
  // Plain-English one-liner from the composite score + field + demand.
  function buildVerdict(r) {
    const demand = r.total_reviews >= 2000 ? 'strong demand'
      : r.total_reviews >= 500 ? 'moderate demand' : 'thin/unproven demand';
    const field = r.beatable_pct >= 40 ? 'beatable field'
      : r.beatable_pct >= 20 ? 'mixed field' : 'tough field (strong incumbents)';
    let lead;
    if (r.opportunity_score >= 70) lead = 'Strong entry';
    else if (r.opportunity_score >= 55) lead = 'Worth a shot';
    else if (r.opportunity_score >= 40) lead = 'Contested';
    else lead = 'Skip — saturated';
    return `${lead} — ${field}, ${demand}.`;
  }

  // Demand-velocity: diff this run's summary vs the previous run's snapshot.
  // prev: {keyword: {total_reviews, gig_count}} → adds delta fields + a velocity
  // badge. No history → deltas null (honest: velocity needs ≥2 runs). Pure.
  function applyDeltas(summary, prev) {
    prev = prev || {};
    return (summary || []).map((r) => {
      const p = prev[r.keyword];
      if (!p) return { ...r, reviews_delta: null, gigs_delta: null, velocity: '' };
      const reviews_delta = r.total_reviews - (p.total_reviews || 0);
      const gigs_delta = r.gig_count - (p.gig_count || 0);
      // demand rising faster than supply = the sweet spot
      let velocity = '';
      if (reviews_delta > 0 && gigs_delta <= 0) velocity = '📈 Heating up';
      else if (reviews_delta > 0) velocity = '↗ Growing';
      else if (reviews_delta < 0) velocity = '↘ Cooling';
      return { ...r, reviews_delta, gigs_delta, velocity };
    });
  }
  // Build the {keyword:{total_reviews,gig_count}} snapshot to persist for next run.
  function historySnapshot(summary) {
    const out = {};
    for (const r of (summary || [])) out[r.keyword] = { total_reviews: r.total_reviews, gig_count: r.gig_count };
    return out;
  }

  // ── Per-keyword summary aggregation ────────────────────────────────────
  // Pure: allRows (raw SERP gig rows) -> scored, best-first summary array.
  function buildSummary(allRows) {
    const byKw = {};
    for (const r of allRows) {
      const k = r.keyword || 'unknown';
      if (!byKw[k]) byKw[k] = { keyword: k, gig_count: 0, prices: [], levels: {}, top_rated: 0, level_2: 0, level_1: 0, new_seller: 0, pro: 0, promoted: 0, top_seller: '', top_seller_url: '', top_seller_reviews: 0, total_reviews: 0 };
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
      bucket.total_reviews += rev;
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
      const beatable = beatablePct(b);
      const priceForMarket = (typeof med === 'number' && med) ? med : (typeof avg === 'number' && avg) ? avg : 0;
      const row = {
        keyword: b.keyword,
        opportunity_score: sc.opportunity_score,
        opportunity_label: sc.opportunity_label,
        verdict: '',
        score_reasons: sc.score_reasons,
        gig_count: b.gig_count,
        organic_count: organic,
        promoted_count: b.promoted,
        beatable_pct: beatable,
        total_reviews: b.total_reviews,
        demand_label: demandLabel(b.total_reviews),
        est_market_usd: estMarketUsd(b.total_reviews, priceForMarket),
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
      row.verdict = buildVerdict(row);
      return row;
    }).sort((a, b) => b.opportunity_score - a.opportunity_score);
  }

  // ── Trending keywords ──────────────────────────────────────────────────
  // Normalize a raw suggestion into a comparable Fiverr-style keyword: lower,
  // strip common seed/prefix noise ("fiverr ", "i will ", "best "), collapse ws.
  function normalizeKw(q) {
    return String(q == null ? '' : q).toLowerCase().trim()
      .replace(/^(fiverr|i will|i'll|need a?|find a?|best|top|cheap)\s+/i, '')
      .replace(/\s+/g, ' ').trim();
  }

  // Parse Google Autocomplete (client=chrome) JSON → [{q, rel}].
  // Shape: [term, [suggestions...], [descriptions?], [urls?], {meta}] — the meta
  // object's index varies, so scan for the first plain object (robust to shape drift).
  function parseGoogleSuggest(j) {
    if (!Array.isArray(j) || !Array.isArray(j[1])) return [];
    const sugg = j[1];
    let meta = {};
    for (let i = 2; i < j.length; i++) {
      if (j[i] && typeof j[i] === 'object' && !Array.isArray(j[i])) { meta = j[i]; break; }
    }
    const rels = Array.isArray(meta['google:suggestrelevance']) ? meta['google:suggestrelevance'] : [];
    return sugg.map((q, i) => ({ q: String(q), rel: Number(rels[i]) || 0 }));
  }

  // Merge bundled curated trending list + live suggestions, diffing against the
  // previous run's relevance cache to flag risers/new. Pure → unit-tested.
  // bundled: [{keyword, category, badge}]; live: [{q, rel}]; prev: {normKw: rel}
  // → { list: [{keyword, category, badge, score}], cache: {normKw: rel} }
  function mergeTrending(bundled, live, prev) {
    prev = prev || {};
    const map = new Map();
    for (const b of (bundled || [])) {
      const k = normalizeKw(b.keyword);
      if (!k) continue;
      map.set(k, { keyword: String(b.keyword).trim(), category: b.category || 'Trending', badge: b.badge || '🔥 Hot', score: 1000, curated: true });
    }
    const cache = {};
    for (const it of (live || [])) {
      const k = normalizeKw(it.q);
      if (!k || k.length < 3) continue;
      const rel = Number(it.rel) || 0;
      cache[k] = rel;
      let badge = '';
      if (!(k in prev)) badge = '🆕 New';
      else if (rel > prev[k] * 1.1) badge = '📈 Rising';
      if (map.has(k)) {
        const cur = map.get(k);
        if (badge) cur.badge = badge;          // live signal upgrades curated badge
        cur.score = Math.max(cur.score, rel);
      } else {
        map.set(k, { keyword: String(it.q).trim(), category: 'Live', badge: badge || 'Live', score: rel, curated: false });
      }
    }
    const order = { '📈 Rising': 0, '🆕 New': 1, '🔥 Hot': 2 };
    const list = Array.from(map.values())
      .map(({ curated, ...rest }) => rest)
      .sort((a, b) => {
        const oa = order[a.badge] != null ? order[a.badge] : 3;
        const ob = order[b.badge] != null ? order[b.badge] : 3;
        if (oa !== ob) return oa - ob;
        return b.score - a.score;
      });
    return { list, cache };
  }

  // ── Feedback mailto ────────────────────────────────────────────────────
  function buildMailto(to, subject, body) {
    return `mailto:${to}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
  }

  const api = { csvEscape, toCSV, clamp01, scoreKeyword, buildSummary, SCORE_WEIGHTS, SCORE_PRICE_FULL, normalizeKw, parseGoogleSuggest, mergeTrending, buildMailto, beatablePct, estMarketUsd, demandLabel, buildVerdict, applyDeltas, historySnapshot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis);
