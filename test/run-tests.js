// Zero-dependency unit tests for the pure logic in lib.js.
// Run: `node test/run-tests.js`  (exit 0 = pass, 1 = fail)
const { toCSV, csvEscape, scoreKeyword, buildSummary, normalizeKw, parseGoogleSuggest, mergeTrending, buildMailto, beatablePct, estMarketUsd, demandLabel, buildVerdict, applyDeltas, historySnapshot } = require('../lib.js');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.error('  ✗ ' + msg); } }
function eq(a, b, msg) { ok(a === b, `${msg} — expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function group(name, fn) { console.log('• ' + name); fn(); }

// helper: a per-keyword bucket with overridable fields
const bucket = (o) => Object.assign(
  { gig_count: 50, top_rated: 0, pro: 0, level_2: 0, level_1: 0, new_seller: 0, promoted: 0 }, o);

group('scoreKeyword — discrimination', () => {
  const open = scoreKeyword(bucket({ gig_count: 40, new_seller: 20, level_1: 12, top_rated: 2, pro: 1, level_2: 3, promoted: 2 }), 85);
  ok(open.opportunity_score >= 70, 'open market scores >= 70');
  eq(open.opportunity_label, 'Strong opening', 'open market label');

  const sat = scoreKeyword(bucket({ gig_count: 48, top_rated: 20, pro: 14, level_2: 10, new_seller: 1, level_1: 1, promoted: 22 }), 18);
  ok(sat.opportunity_score < 40, 'saturated market scores < 40');
  eq(sat.opportunity_label, 'Saturated', 'saturated label');

  ok(open.opportunity_score > sat.opportunity_score, 'open beats saturated');
});

group('scoreKeyword — label boundaries', () => {
  // all-neutral market: strongFrac 0, weakFrac 0, adFrac 0, price drives it
  eq(scoreKeyword(bucket({ top_rated: 0, pro: 0, level_2: 0, promoted: 0 }), 100).opportunity_label, 'Strong opening', '>=70 at full price+no competition');
  // a label always comes back as one of the four
  const labels = ['Strong opening', 'Worth a look', 'Contested', 'Saturated'];
  ok(labels.includes(scoreKeyword(bucket({}), 50).opportunity_label), 'label is one of the four');
});

group('scoreKeyword — edge cases (no NaN / no crash)', () => {
  const zero = scoreKeyword(bucket({ gig_count: 0 }), '');
  ok(Number.isFinite(zero.opportunity_score), 'gig_count 0 → finite score (no div-by-zero)');
  const noPrice = scoreKeyword(bucket({ gig_count: 10, new_seller: 5 }), '');
  ok(Number.isFinite(noPrice.opportunity_score), "median '' → finite score");
  ok(typeof zero.score_reasons === 'string' && zero.score_reasons.length > 0, 'reasons always a non-empty string');
});

group('buildSummary — aggregation', () => {
  const rows = [
    { keyword: 'logo design', price_usd: '50', level: 'Top Rated', is_promoted: '1', reviews: '1,200', seller_name: 'A', gig_url: 'u1' },
    { keyword: 'logo design', price_usd: '100', level: 'Level 2', is_promoted: 0, reviews: '300', seller_name: 'B', gig_url: 'u2' },
    { keyword: 'logo design', price_usd: '30', level: 'New Seller', is_promoted: 1, reviews: '5', seller_name: 'C', gig_url: 'u3' },
    { keyword: 'voiceover', price_usd: '20', level: 'Level 1', is_promoted: 0, reviews: '40', seller_name: 'D', gig_url: 'u4' },
  ];
  const sum = buildSummary(rows);
  eq(sum.length, 2, 'two keyword buckets');
  const logo = sum.find((r) => r.keyword === 'logo design');
  eq(logo.gig_count, 3, 'gig_count counts rows');
  eq(logo.top_rated_count, 1, 'top_rated counted');
  eq(logo.level_2_count, 1, 'level_2 counted');
  eq(logo.new_seller_count, 1, 'new_seller counted');
  eq(logo.promoted_count, 2, "is_promoted accepts both '1' and 1");
  eq(logo.organic_count, 1, 'organic = gig_count - promoted');
  eq(logo.median_price_usd, 50, 'median price of [30,50,100]');
  eq(logo.min_price_usd, 30, 'min price');
  eq(logo.max_price_usd, 100, 'max price');
  eq(logo.top_seller, 'A', 'top_seller = highest review count (1,200)');
  eq(logo.top_seller_reviews, 1200, 'review string parsed (commas stripped)');
  ok('opportunity_score' in logo && 'opportunity_label' in logo && 'score_reasons' in logo, 'score columns present');
});

group('buildSummary — sort + empties', () => {
  eq(buildSummary([]).length, 0, 'empty input → empty summary');
  const rows = [
    { keyword: 'easy', price_usd: '90', level: 'New Seller', is_promoted: 0, reviews: '1' },
    { keyword: 'easy', price_usd: '95', level: 'Level 1', is_promoted: 0, reviews: '1' },
    { keyword: 'hard', price_usd: '15', level: 'Top Rated', is_promoted: 1, reviews: '9000' },
    { keyword: 'hard', price_usd: '15', level: 'Pro', is_promoted: 1, reviews: '8000' },
  ];
  const sum = buildSummary(rows);
  eq(sum[0].keyword, 'easy', 'best opportunity sorts first');
  ok(sum[0].opportunity_score > sum[1].opportunity_score, 'descending by score');
});

group('toCSV / csvEscape', () => {
  eq(toCSV([]), '', 'empty rows → empty string');
  eq(toCSV([{ a: 1, b: 2 }]), 'a,b\n1,2', 'header from keys + one row');
  eq(csvEscape('hi, there'), '"hi, there"', 'comma triggers quoting');
  eq(csvEscape('say "hi"'), '"say ""hi"""', 'inner quotes doubled + wrapped');
  eq(csvEscape('line1\nline2'), '"line1\nline2"', 'newline triggers quoting');
  eq(csvEscape(null), '', 'null → empty');
  eq(toCSV([{ a: 'x,y', b: 'z' }]), 'a,b\n"x,y",z', 'row value with comma escaped in full CSV');
});

group('normalizeKw — prefix strip + collapse', () => {
  eq(normalizeKw('Fiverr Logo Design'), 'logo design', 'strips "fiverr " + lowercases');
  eq(normalizeKw('I will design a logo'), 'design a logo', 'strips "i will "');
  eq(normalizeKw('  best   ai   voice  '), 'ai voice', 'strips "best " + collapses whitespace');
  eq(normalizeKw(null), '', 'null → empty string');
});

group('parseGoogleSuggest — chrome client shape', () => {
  const j = ['ai ', ['ai logo', 'ai voice over', 'ai agent'], [], { 'google:suggestrelevance': [1250, 900, 600] }];
  const out = parseGoogleSuggest(j);
  eq(out.length, 3, 'three suggestions');
  eq(out[0].q, 'ai logo', 'first suggestion text');
  eq(out[0].rel, 1250, 'first relevance');
  eq(parseGoogleSuggest('garbage').length, 0, 'non-array → empty');
  eq(parseGoogleSuggest([]).length, 0, 'empty array → empty');
  eq(parseGoogleSuggest(['x', ['a']])[0].rel, 0, 'missing relevance meta → rel 0');
});

group('mergeTrending — badges, dedup, diff', () => {
  const bundled = [{ keyword: 'ai voice over', category: 'Audio', badge: '🔥 Hot' }];
  const live = [
    { q: 'fiverr ai voice over', rel: 1500 }, // dup of bundled (after normalize) + rising vs prev
    { q: 'i will edit video', rel: 800 },      // brand new (not in prev)
  ];
  const prev = { 'ai voice over': 1000 }; // previous relevance → live 1500 > 1000*1.1 → Rising
  const { list, cache } = mergeTrending(bundled, live, prev);
  const voice = list.find((i) => normalizeKw(i.keyword) === 'ai voice over');
  const vid = list.find((i) => normalizeKw(i.keyword) === 'edit video');
  ok(!!voice, 'bundled+live keyword merged once (deduped)');
  eq(voice.badge, '📈 Rising', 'rising relevance upgrades curated badge');
  ok(!!vid, 'new live keyword added');
  eq(vid.badge, '🆕 New', 'unseen keyword flagged New');
  eq(cache['ai voice over'], 1500, 'cache stores latest relevance for next diff');
  ok(!('curated' in voice), 'internal curated flag stripped from output');
  // ordering: Rising(0) before New(1)
  ok(list.indexOf(voice) < list.indexOf(vid), 'Rising sorts before New');
  // empties
  eq(mergeTrending([], [], {}).list.length, 0, 'all-empty → empty list');
  eq(mergeTrending(bundled, [], {}).list.length, 1, 'bundled-only still returns curated item');
});

group('buildMailto — encoding', () => {
  const m = buildMailto('info@skynetjoe.com', 'GigSignal feedback — 5★', 'line1\nline2 & more');
  ok(m.startsWith('mailto:info@skynetjoe.com?'), 'mailto target + query');
  ok(m.includes('subject=GigSignal%20feedback'), 'subject url-encoded');
  ok(m.includes('body=line1%0Aline2%20%26%20more'), 'body newline + ampersand encoded');
});

group('opportunity signals — beatable / market / demand / verdict', () => {
  eq(beatablePct(bucket({ gig_count: 40, new_seller: 20, level_1: 12 })), 80, '(new+L1)/n as %');
  eq(beatablePct(bucket({ gig_count: 0 })), 0, 'no gigs → 0 (no div-by-zero)');
  eq(estMarketUsd(1000, 50), 50000, 'market = reviews × price');
  eq(estMarketUsd(1000, ''), 0, "non-number price → 0");
  eq(demandLabel(3000), 'High demand', '>=2000 high');
  eq(demandLabel(800), 'Moderate demand', '>=500 moderate');
  eq(demandLabel(100), 'Thin / unproven', '<500 thin');
  const strong = buildVerdict({ opportunity_score: 75, beatable_pct: 50, total_reviews: 3000 });
  ok(strong.startsWith('Strong entry'), 'high score → Strong entry verdict');
  ok(strong.includes('beatable field') && strong.includes('strong demand'), 'verdict weaves field + demand');
  const skip = buildVerdict({ opportunity_score: 20, beatable_pct: 5, total_reviews: 50 });
  ok(skip.startsWith('Skip'), 'low score → Skip verdict');
});

group('buildSummary — new signal columns', () => {
  const rows = [
    { keyword: 'k', price_usd: '100', level: 'New Seller', is_promoted: 0, reviews: '1,000' },
    { keyword: 'k', price_usd: '100', level: 'Level 1', is_promoted: 0, reviews: '1,000' },
  ];
  const r = buildSummary(rows)[0];
  eq(r.total_reviews, 2000, 'reviews summed across gigs');
  eq(r.beatable_pct, 100, 'both new/L1 → 100% beatable');
  eq(r.est_market_usd, 200000, 'market = 2000 reviews × $100 median');
  eq(r.demand_label, 'High demand', 'demand label derived');
  ok(typeof r.verdict === 'string' && r.verdict.length > 0, 'verdict string present');
});

group('applyDeltas / historySnapshot — velocity', () => {
  const summary = [{ keyword: 'k', total_reviews: 1500, gig_count: 30, opportunity_score: 60 }];
  const cold = applyDeltas(summary, {});
  eq(cold[0].velocity, '', 'no history → no velocity (honest)');
  eq(cold[0].reviews_delta, null, 'no history → null delta');
  const hot = applyDeltas(summary, { k: { total_reviews: 1000, gig_count: 32 } });
  eq(hot[0].reviews_delta, 500, 'reviews delta computed');
  eq(hot[0].gigs_delta, -2, 'gigs delta computed');
  eq(hot[0].velocity, '📈 Heating up', 'demand up + supply down → heating up');
  const snap = historySnapshot(summary);
  eq(snap.k.total_reviews, 1500, 'snapshot stores reviews');
  eq(snap.k.gig_count, 30, 'snapshot stores gig_count');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
